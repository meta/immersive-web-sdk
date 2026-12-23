/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * `__iwn.workers` over worker_threads: the contract of @iwer/native's web/workers prelude (its `natives.ts`), which
 * installs `Worker`, `MessageChannel`/`MessagePort` and the worker global on top of it.
 *
 * Every Worker runs on its own worker_thread with its own realm (worker-main.ts). Every port id a realm sees maps to
 * a Node `MessagePort`, so messages and transferred ports cross threads through Node's own structured clone and
 * port transfer. Platform objects in a message (MessagePort, ImageBitmap, Blob, ...) go through the prelude's
 * hostWrite/hostRead hooks as plain descriptors; the receiving realm then clones the rest into its own objects with
 * its structuredClone, so `event.data` belongs to the receiving realm. ImageBitmap tokens name pixel stores in the
 * addon's process-wide image registry, so they are valid on every thread.
 */
import { MessageChannel, type MessagePort, Worker } from 'node:worker_threads';
import { type MessageCounters, callerScript } from './agent-clock.js';
import { ClockStalledError, type Op } from './clock.js';
import type { Realm } from './realm.js';

/** What a worker thread needs to build its realm (posted as workerData). */
export interface WorkerSpec {
  id: number;
  name: string;
  url: string;
  type: 'classic' | 'module';
  /** blob: workers: the script bytes the creator resolved in its own blob store. */
  source: string | null;
  label: string;
  /** The script that constructed the worker (its notes name it when the worker's own URL is a blob:). */
  creator?: string;
}

export interface WorkerThreadConfig {
  origin: string;
  addonPath: string;
  bootstrapPath: string;
  preludePaths: string[];
  sensitiveValues: string[];
  /** The worker's clock and the child's shared message counters (workers run on agent time only). */
  agent: WorkerAgentConfig;
}

export interface WorkerAgentConfig {
  seed: number;
  dateBaseMs: number;
  counters: SharedArrayBuffer;
  /** The creator's virtual time when the worker was created (the worker's clock starts there). */
  startMs?: number;
}

/** Control messages a worker thread posts to its creator (not page messages: those use the ports). */
export type WorkerControlMessage =
  | { kind: 'log'; level: number; text: string; label: string }
  | {
      kind: 'pageerror';
      name: string;
      message: string;
      stack: string;
      label: string;
      rejection: boolean;
    }
  | {
      kind: 'requestfailed';
      url: string;
      method: string;
      failure: string;
      label: string;
      type: 'fetch' | 'script' | 'websocket';
    }
  | {
      kind: 'error';
      message: string;
      filename: string;
      lineno: number;
      colno: number;
      label: string;
    }
  | { kind: 'loaderror'; message: string }
  | {
      kind: 'nested';
      event: 'started' | 'exited';
      id: number;
      url: string;
      name: string;
    }
  /** Agent time: the worker's script has run and its global port delivers (the boot op ends). */
  | { kind: 'booted' }
  /** Agent time: a round finished. */
  | {
      kind: 'roundDone';
      deliveries: number;
      nextDue: number | null;
      busy: boolean;
      /** Notes the worker (and its own children) made since its last round. */
      notes?: string[];
    };

/** Agent time: what a creator sends a worker thread (over the Worker object, not a page port). */
export type WorkerRoundMessage = { kind: 'round'; t: number; budget: number };

interface PortMessage {
  inter: unknown;
  ports: MessagePort[];
  tokens: number[];
  /** Agent time: [sender realm index, sender sequence], the delivery order of buffered messages. */
  stamp?: [number, number];
}

interface WorkersHooks {
  dispatch(kind: string, ...args: unknown[]): void;
  hostWrite(value: object): object;
  hostRead(descriptor: object, portIds: number[], tokens: number[]): object;
  hostPrototypes: object[];
}

export const MAX_WORKERS = 32;
const HARDWARE_CONCURRENCY_CAP = 4;

export interface WorkersNativesOptions {
  realm: Realm;
  origin: string;
  /** Spawns the thread for a new worker (page host and worker hosts both can). */
  spawn(spec: WorkerSpec, insidePort: MessagePort): Worker;
  /** The creator was told about a worker's control message (logs, errors) from a thread it spawned. */
  onControl(spec: WorkerSpec, message: WorkerControlMessage): void;
  onLifecycle(phase: 'started' | 'exited', spec: WorkerSpec): void;
  /**
   * Agent time: messages are buffered on arrival and delivered by {@link WorkersNatives.deliverInbox}; workers run
   * only in rounds ({@link WorkersNatives.runRounds}); control messages and worker lifecycle are ops.
   */
  agent: {
    counters: MessageCounters;
    /** This realm's index for message stamps (page 0, workers by id). */
    realmIndex: number;
    /** The creator's current virtual time (new workers start their clocks there). */
    now(): number;
    /**
     * When a round that has had no word from its worker since `since` (real time) counts as stalled; absent: rounds
     * wait as long as they take (a nested creator: its own creator's round is timed).
     */
    stallAt?(since: number): number;
    /** Where the children's notes go (the creating thread's notes, reported with the advance). */
    notes?: Set<string>;
  };
  /** Worker realms: this worker's identity and the port behind its global postMessage. */
  self?: {
    spec: WorkerSpec;
    insidePort: MessagePort;
    readScript(url: string): string;
    closeSelf(): void;
    forwardError(
      message: string,
      filename: string,
      lineno: number,
      colno: number,
    ): void;
  };
}

/**
 * A worker stall's `stop.stack`: the page thread can't pause another thread for its stack, so it names the worker
 * (name and script URL) and the round it didn't finish.
 */
export function workerStallText(
  spec: Pick<WorkerSpec, 'id' | 'name' | 'url'>,
  round: number,
  t: number,
): string {
  const url =
    spec.url.startsWith('blob:') || spec.url.startsWith('data:')
      ? `${spec.url.slice(0, 48)}…`
      : spec.url;
  const name = spec.name ? ` '${spec.name}'` : '';
  return `no JS stack: worker ${spec.id}${name} (${url}) is still running round ${round}, started at app time ${Math.round(t)} ms (a loop, or a wait nothing can end; workers run one round at a time while the page waits)`;
}

/** Process-wide id counter so worker ids are unique across nested workers on different threads. */
let nextWorkerId = 1;
export function claimWorkerId(): number {
  return nextWorkerId++;
}

export interface WorkersNatives {
  natives: Record<string, unknown>;
  liveWorkers(): number;
  /** Worker realms: start delivering to the global's port, once the worker script has run (as the APK does). */
  startSelfPort(): void;
  /** Agent time: delivers buffered messages in stamp order, up to `budget`. */
  deliverInbox(budget: number): number;
  /** Agent time: messages buffered and not delivered yet. */
  inboxSize(): number;
  /**
   * Agent time: runs one round in every live child worker, in creation order, each to quiescence at virtual time
   * `t`. Returns the deliveries they made. Children with nothing to do are skipped.
   */
  runRounds(t: number, budget: number): Promise<number>;
  /** Agent time: the earliest timer due in any child (to skip idle rounds), or null. */
  childrenNextDue(): number | null;
  /** Agent time: rounds finished by the children so far. */
  roundCount(): number;
}

export function createWorkersNatives(
  options: WorkersNativesOptions,
): WorkersNatives {
  const { realm, origin } = options;
  const agent = options.agent;
  const inbox: Array<{ portId: number; message: PortMessage }> = [];
  let postSeq = 0;
  /** Agent time: rounds the children finished (the report's cost). */
  let rounds = 0;
  const g = realm.global;
  const ports = new Map<number, MessagePort>();
  const started = new Set<number>();
  const pending = new Map<
    number,
    { inter: unknown; transfer: ArrayBuffer[] }
  >();
  const children = new Map<
    number,
    {
      worker: Worker;
      outside: number;
      spec: WorkerSpec;
      /** Agent time: the boot op (ends at `booted`), round bookkeeping. */
      boot: Op | null;
      booted: boolean;
      nextDue: number | null;
      busy: boolean;
      postedAtLastRound: number;
      /** Real time of the worker's last word (a control message), for the round's stall timer. */
      lastHeard: number;
      /** Agent time: rounds this worker was sent (a stall names the one it didn't finish). */
      rounds: number;
      round:
        | ((done: WorkerControlMessage & { kind: 'roundDone' }) => void)
        | null;
    }
  >();
  let portSeq = 0;
  let pendingSeq = 0;
  let hooks: WorkersHooks | null = null;
  let posted = 0;
  let delivered = 0;

  const arr = <T>(items: T[]): T[] =>
    (g.Array as ArrayConstructor).from(items) as T[];
  const domException = (message: string, name: string) =>
    new (g.DOMException as typeof DOMException)(message, name);

  const register = (port: MessagePort): number => {
    const id = ++portSeq;
    ports.set(id, port);
    return id;
  };

  const dispatch = (kind: string, ...args: unknown[]) => {
    if (!hooks || realm.closed) {
      return;
    }
    const h = hooks;
    realm.callAndCheckpoint(() => h.dispatch(kind, ...args));
  };

  const isHost = (value: object): boolean => {
    const protos = hooks?.hostPrototypes ?? [];
    for (
      let p = Object.getPrototypeOf(value);
      p;
      p = Object.getPrototypeOf(p)
    ) {
      if (protos.includes(p)) {
        return true;
      }
    }
    return false;
  };

  /** Replaces platform objects with `{ __iwnHost: descriptor }` boxes; the glue's clone handles the rest. */
  const encode = (value: unknown): unknown => {
    const memo = new Map<unknown, unknown>();
    const walk = (v: unknown): unknown => {
      if (typeof v === 'function') {
        throw domException(
          `${String(v).slice(0, 40)} could not be cloned.`,
          'DataCloneError',
        );
      }
      if (typeof v === 'symbol') {
        throw domException('Symbol could not be cloned.', 'DataCloneError');
      }
      if (typeof v !== 'object' || v === null) {
        return v;
      }
      if (memo.has(v)) {
        return memo.get(v);
      }
      if (isHost(v)) {
        const box: Record<string, unknown> = {};
        memo.set(v, box);
        box.__iwnHost = walk(hooks!.hostWrite(v));
        return box;
      }
      if (Array.isArray(v)) {
        const out: unknown[] = [];
        memo.set(v, out);
        for (let i = 0; i < v.length; i++) {
          out[i] = walk(v[i]);
        }
        return out;
      }
      const tag = Object.prototype.toString.call(v);
      if (tag === '[object Map]') {
        const out = new Map();
        memo.set(v, out);
        for (const [k, x] of v as Map<unknown, unknown>) {
          out.set(walk(k), walk(x));
        }
        return out;
      }
      if (tag === '[object Set]') {
        const out = new Set();
        memo.set(v, out);
        for (const x of v as Set<unknown>) {
          out.add(walk(x));
        }
        return out;
      }
      if (tag === '[object Object]') {
        const out: Record<string, unknown> = {};
        memo.set(v, out);
        for (const k of Object.keys(v)) {
          out[k] = walk((v as Record<string, unknown>)[k]);
        }
        return out;
      }
      return v; // ArrayBuffer(View), Date, RegExp, Error, boxed primitives, SharedArrayBuffer, WebAssembly.Module
    };
    return walk(value);
  };

  /** Undoes {@link encode} in this realm, turning boxes back into platform objects with hostRead. */
  const revive = (
    value: unknown,
    portIds: number[],
    tokens: number[],
  ): unknown => {
    const memo = new Map<unknown, unknown>();
    const fix = (x: unknown): unknown => {
      if (typeof x !== 'object' || x === null) {
        return x;
      }
      if (memo.has(x)) {
        return memo.get(x);
      }
      if (
        Object.prototype.hasOwnProperty.call(x, '__iwnHost') &&
        Object.keys(x).length === 1
      ) {
        const desc = fix((x as Record<string, unknown>).__iwnHost) as object;
        const obj = hooks!.hostRead(desc, portIds, tokens);
        memo.set(x, obj);
        return obj;
      }
      memo.set(x, x);
      const tag = Object.prototype.toString.call(x);
      if (Array.isArray(x)) {
        for (let i = 0; i < x.length; i++) {
          x[i] = fix(x[i]);
        }
      } else if (tag === '[object Map]') {
        const map = x as Map<unknown, unknown>;
        const entries = [...map];
        map.clear();
        for (const [k, v] of entries) {
          map.set(fix(k), fix(v));
        }
      } else if (tag === '[object Set]') {
        const set = x as Set<unknown>;
        const items = [...set];
        set.clear();
        for (const item of items) {
          set.add(fix(item));
        }
      } else if (tag === '[object Object]') {
        for (const k of Object.keys(x)) {
          (x as Record<string, unknown>)[k] = fix(
            (x as Record<string, unknown>)[k],
          );
        }
      }
      return x;
    };
    return fix(value);
  };

  const deliver = (portId: number, message: PortMessage) => {
    if (realm.closed || !hooks) {
      return;
    }
    delivered++;
    const portIds = arr(message.ports.map((p) => register(p)));
    const tokens = arr(message.tokens);
    let value: unknown;
    try {
      const cloned = (g.structuredClone as (v: unknown) => unknown)(
        message.inter,
      );
      value = revive(cloned, portIds, tokens);
    } catch {
      dispatch('messageerror', portId, portIds, tokens);
      return;
    }
    dispatch('message', portId, value, portIds, tokens);
  };

  const startPort = (id: number) => {
    const port = ports.get(id);
    if (!port || started.has(id)) {
      return;
    }
    started.add(id);
    port.on('message', (message: PortMessage) => {
      agent.counters.received();
      inbox.push({ portId: id, message });
    });
  };

  const deliverInbox = (budget: number): number => {
    if (inbox.length === 0) {
      return 0;
    }
    // Arrival order across ports depends on thread timing; stamps don't. Same-sender messages keep their order.
    inbox.sort((a, b) => {
      const [af, as] = a.message.stamp ?? [0, 0];
      const [bf, bs] = b.message.stamp ?? [0, 0];
      return af - bf || as - bs;
    });
    let delivered = 0;
    while (inbox.length > 0 && delivered < budget) {
      const { portId, message } = inbox.shift()!;
      if (!ports.has(portId)) {
        continue; // closed or transferred since it arrived
      }
      delivered++;
      deliver(portId, message);
    }
    return delivered;
  };

  const closePort = (id: number) => {
    const port = ports.get(id);
    if (!port) {
      return;
    }
    ports.delete(id);
    started.delete(id);
    port.close();
  };

  realm.onClose(() => {
    for (const { worker } of children.values()) {
      void worker.terminate();
    }
    children.clear();
    for (const id of [...ports.keys()]) {
      closePort(id);
    }
    pending.clear();
  });

  const self = options.self;
  const insideId = self ? register(self.insidePort) : undefined;

  const natives: Record<string, unknown> = {
    setHooks(h: WorkersHooks) {
      hooks = h;
    },
    info() {
      return {
        isWorker: !!self,
        ...(self
          ? {
              id: self.spec.id,
              name: self.spec.name,
              url: self.spec.url,
              type: self.spec.type,
              insidePort: insideId,
              origin: self.spec.url.startsWith('data:') ? 'null' : origin,
            }
          : {}),
        maxWorkers: MAX_WORKERS,
        live: children.size,
        crossOriginIsolated: true,
        hardwareConcurrencyCap: HARDWARE_CONCURRENCY_CAP,
      };
    },
    create(
      url: string,
      type: 'classic' | 'module',
      name: string,
      source: Uint8Array | null,
    ) {
      let parsed: URL;
      try {
        parsed = new URL(url);
      } catch {
        throw domException(
          `Failed to construct 'Worker': The URL '${url}' is invalid.`,
          'SyntaxError',
        );
      }
      if (
        parsed.protocol !== 'data:' &&
        parsed.protocol !== 'blob:' &&
        parsed.origin !== origin
      ) {
        throw domException(
          `Script at '${url}' cannot be accessed from origin '${origin}'.`,
          'SecurityError',
        );
      }
      if (children.size >= MAX_WORKERS) {
        throw domException(
          `at most ${MAX_WORKERS} workers can run at once`,
          'NotSupportedError',
        );
      }
      const id = claimWorkerId();
      const shortUrl =
        url.startsWith('data:') || url.startsWith('blob:')
          ? `${url.slice(0, 32)}…`
          : url.replace(origin, '');
      // A worker made from a blob: inside a blob: worker keeps its creator's creator.
      const caller = callerScript();
      const creator =
        (!caller || /^(blob|data):/.test(caller)) && self?.spec.creator
          ? self.spec.creator
          : caller;
      const spec: WorkerSpec = {
        id,
        name,
        url,
        type,
        source: source ? Buffer.from(source).toString('utf8') : null,
        label: name ? `worker ${id} '${name}'` : `worker ${id} ${shortUrl}`,
        ...(creator ? { creator } : {}),
      };
      const { port1, port2 } = new MessageChannel();
      const outside = register(port1);
      startPort(outside);
      const worker = options.spawn(spec, port2);
      const child: Parameters<typeof children.set>[1] = {
        worker,
        outside,
        spec,
        boot: realm.beginOp('worker-boot') as ReturnType<
          typeof realm.beginOp
        > | null,
        booted: false,
        nextDue: null,
        busy: true,
        postedAtLastRound: -1,
        lastHeard: 0,
        rounds: 0,
        round: null,
      };
      children.set(id, child);
      options.onLifecycle('started', spec);
      /** Agent time: the worker's events reach the page when delivered, in order with everything else. */
      const gated = (fn: () => void) => {
        const op = realm.beginOp('worker-event');
        op.push(fn);
        op.finish();
      };
      const endBoot = () => {
        if (child.boot) {
          child.boot.finish();
          child.boot = null;
        }
        child.booted = true;
        const pending = child.round;
        child.round = null;
        pending?.({
          kind: 'roundDone',
          deliveries: 0,
          nextDue: null,
          busy: false,
        });
      };
      worker.on('message', (message: WorkerControlMessage) => {
        child.lastHeard = performance.now();
        if (message.kind === 'booted') {
          endBoot();
          return;
        }
        if (message.kind === 'roundDone') {
          child.nextDue = message.nextDue;
          child.busy = message.busy;
          rounds++;
          for (const note of message.notes ?? []) {
            agent.notes?.add(note);
          }
          const pending = child.round;
          child.round = null;
          pending?.(message);
          return;
        }
        gated(() => onControl(message));
      });
      worker.on('error', (error) => {
        // The thread's own host code failed (not page code, which reports through the realm).
        gated(() => dispatch('loaderror', id, error.message));
        endBoot();
      });
      worker.on('exit', () => {
        endBoot();
        gated(() => {
          if (!children.delete(id)) {
            return;
          }
          options.onLifecycle('exited', spec);
          dispatch('exit', id);
        });
      });
      return arr([id, outside]);

      function onControl(message: WorkerControlMessage): void {
        if (message.kind === 'error') {
          dispatch('error', id, {
            message: message.message,
            filename: message.filename,
            lineno: message.lineno,
            colno: message.colno,
            label: message.label,
          });
        } else if (message.kind === 'loaderror') {
          dispatch('loaderror', id, message.message);
        }
        options.onControl(spec, message);
      }
    },
    terminate(id: number) {
      const child = children.get(id);
      if (!child) {
        return;
      }
      children.delete(id);
      closePort(child.outside);
      void child.worker.terminate();
      options.onLifecycle('exited', child.spec);
    },
    channel() {
      const { port1, port2 } = new MessageChannel();
      return arr([register(port1), register(port2)]);
    },
    serialize(value: unknown, transfer: ArrayBuffer[]) {
      for (const buffer of transfer) {
        if ((buffer as ArrayBuffer & { detached?: boolean }).detached) {
          throw domException(
            'ArrayBuffer is already detached.',
            'DataCloneError',
          );
        }
      }
      const inter = encode(value);
      const id = ++pendingSeq;
      pending.set(id, { inter, transfer: [...transfer] });
      return id;
    },
    post(
      portId: number,
      pendingId: number,
      portIds: number[],
      tokens: number[],
    ) {
      const message = pending.get(pendingId);
      if (!message) {
        throw domException('unknown serialized message', 'InvalidStateError');
      }
      pending.delete(pendingId);
      const port = ports.get(portId);
      const moved: MessagePort[] = [];
      for (const id of portIds) {
        const p = ports.get(id);
        if (!p) {
          continue;
        }
        ports.delete(id);
        started.delete(id);
        p.removeAllListeners('message');
        moved.push(p);
      }
      if (!port) {
        return false;
      }
      posted++;
      const payload: PortMessage = {
        inter: message.inter,
        ports: moved,
        tokens: [...tokens],
        ...(agent
          ? { stamp: [agent.realmIndex, ++postSeq] as [number, number] }
          : {}),
      };
      agent.counters.posted();
      try {
        port.postMessage(payload, [...message.transfer, ...moved] as never);
      } catch (error) {
        throw domException(
          error instanceof Error ? error.message : String(error),
          'DataCloneError',
        );
      }
      return true;
    },
    discard(pendingId: number) {
      pending.delete(pendingId);
    },
    start(portId: number) {
      startPort(portId);
    },
    close(portId: number) {
      closePort(portId);
    },
    stats() {
      return { live: children.size, posted, delivered, ports: ports.size };
    },
  };

  if (self) {
    natives.readScript = (url: string) => self.readScript(url);
    natives.evalScript = (source: string, url: string) =>
      realm.runClassic(source, url);
    natives.closeSelf = () => self.closeSelf();
    natives.forwardError = (
      message: string,
      filename: string,
      lineno: number,
      colno: number,
    ) => self.forwardError(message, filename, lineno, colno);
  }

  const runRound = (
    child: NonNullable<ReturnType<typeof children.get>>,
    t: number,
    budget: number,
  ): Promise<number> =>
    new Promise<number>((resolve, reject) => {
      // A worker that never finishes its round (a spin, a wait that never ends) would hold the advance forever:
      // its stall timer ends the advance with `stalled`, naming the worker.
      const stallAt = agent.stallAt;
      child.lastHeard = performance.now();
      const round = ++child.rounds;
      let timer: NodeJS.Timeout | undefined;
      if (stallAt) {
        timer = setInterval(() => {
          if (performance.now() < stallAt(child.lastHeard)) {
            return;
          }
          clearInterval(timer);
          child.round = null;
          reject(
            new ClockStalledError(
              `${child.spec.label}: a round did not finish (round ${round}, started at app time ${Math.round(t)} ms; the worker is busy and sends nothing)`,
              child.spec.label,
              workerStallText(child.spec, round, t),
            ),
          );
        }, 100);
      }
      child.round = (done) => {
        clearInterval(timer);
        resolve(done.deliveries);
      };
      const message: WorkerRoundMessage = { kind: 'round', t, budget };
      try {
        child.worker.postMessage(message);
      } catch {
        clearInterval(timer);
        child.round = null;
        resolve(0);
      }
    });

  return {
    natives,
    liveWorkers: () => children.size,
    startSelfPort: () => {
      if (insideId !== undefined) {
        startPort(insideId);
      }
    },
    deliverInbox,
    inboxSize: () => inbox.length,
    async runRounds(t: number, budget: number): Promise<number> {
      let total = 0;
      const ordered = [...children.values()].sort(
        (a, b) => a.spec.id - b.spec.id,
      );
      for (const child of ordered) {
        if (!child.booted || !children.has(child.spec.id)) {
          continue;
        }
        // Idle children are skipped: nothing was posted since their last round, no timer is due, no work pending.
        const postedNow = agent.counters.totalPosted;
        if (
          !child.busy &&
          child.postedAtLastRound === postedNow &&
          (child.nextDue === null || child.nextDue > t)
        ) {
          continue;
        }
        await agent.counters.settle(new Set());
        child.postedAtLastRound = agent.counters.totalPosted;
        total += await runRound(child, t, budget);
        child.postedAtLastRound = agent.counters.totalPosted;
      }
      return total;
    },
    roundCount: () => rounds,
    childrenNextDue(): number | null {
      let next: number | null = null;
      for (const child of children.values()) {
        if (child.nextDue !== null && (next === null || child.nextDue < next)) {
          next = child.nextDue;
        }
      }
      return next;
    },
  };
}
