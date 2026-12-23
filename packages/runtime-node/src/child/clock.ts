/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Time and host work for a realm, in real time or agent time.
 *
 * Every asynchronous thing the host does for page code (an HTTP response, a module load, a socket event, a worker
 * message) is an {@link Op}: the host `push`es the callback that delivers it into the realm and `finish`es the op
 * when nothing more will arrive. In real time ({@link RealTimeOps}) a push is delivered at once, as before. In agent
 * time ({@link AgentOps}) pushes are queued, and the scheduler delivers them only at a settle: it waits until every
 * open op has finished (a zero-latency barrier), then delivers the queued callbacks in op creation order, in waves,
 * within a delivery budget. Op creation order is page order, so delivery order no longer depends on the network.
 *
 * Timers follow the same split: {@link VirtualTimers} fire only when the scheduler moves virtual time to them.
 */

/** What started an op: loading kinds count against `quiet`. */
export type OpKind =
  | 'http'
  | 'module'
  | 'document'
  | 'asset'
  | 'decode'
  | 'storage'
  | 'ws-connect'
  | 'ws-event'
  | 'worker-boot'
  | 'worker-event'
  | 'message'
  | 'other';

const LOADING_KINDS: ReadonlySet<OpKind> = new Set([
  'http',
  'module',
  'document',
  'asset',
  'decode',
  'storage',
  'ws-connect',
  'worker-boot',
]);

/** Unacknowledged body bytes beyond which a response's chunks wait for the page to read (web/net window). */
export const DELIVERY_WINDOW_BYTES = 4 * 1024 * 1024;

export interface Op {
  readonly id: number;
  readonly kind: OpKind;
  /** Queues a delivery (real time: delivers now). `bytes` counts against the op's delivery window. */
  push(deliver: () => void, bytes?: number): void;
  /** Nothing more will be pushed: the op stops holding the barrier. */
  finish(): void;
  /** The page read `bytes` of this op's body (frees window). */
  ack(bytes: number): void;
  /** Progress without a delivery (a body chunk buffered host-side): restarts the stall timer. */
  progress(): void;
  /** This op will not finish soon (a stream): stop holding the barrier, noted. */
  goExternal(note: string): void;
  /** Calls `fn` once the op runs in external mode (its host then delivers what it has as it arrives). */
  whenExternal(fn: () => void): void;
}

/** Where ops come from: one per thread (the page thread, each worker thread). */
export interface OpSink {
  begin(kind: OpKind, call: (fn: () => void) => void, label?: string): Op;
  /** True on agent time. */
  readonly agent: boolean;
}

/**
 * Chaos mode, a test aid (`IWSDK_CLOCK_CHAOS=<seed>[:<maxMs>]`): every host completion (a body chunk, a decode, a
 * storage answer, a module load, a worker boot) reaches its op after a seeded random real delay of up to `maxMs`
 * (default 25), and settles force a garbage collection now and then (the child runs with --expose-gc). A run's
 * results must not change: the chaos tests compare logs and digests with and without it.
 */
const CHAOS = parseChaos(process.env.IWSDK_CLOCK_CHAOS);

function parseChaos(
  value: string | undefined,
): { maxMs: number; next(): number } | null {
  if (!value) {
    return null;
  }
  const [seed, max] = value.split(':');
  let state = Number(seed) >>> 0 || 1;
  return {
    maxMs: Number(max) > 0 ? Number(max) : 25,
    next() {
      // mulberry32
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
  };
}

function chaosGc(): void {
  const gc = (globalThis as { gc?: () => void }).gc;
  if (CHAOS && gc && CHAOS.next() < 0.2) {
    gc();
  }
}

interface QueuedPart {
  deliver: () => void;
  bytes: number;
}

class AgentOp implements Op {
  done = false;
  external = false;
  readonly parts: QueuedPart[] = [];
  unacked = 0;
  lastProgress = performance.now();
  constructor(
    readonly id: number,
    readonly kind: OpKind,
    readonly call: (fn: () => void) => void,
    readonly label: string,
    private readonly owner: AgentOps,
  ) {}
  push(deliver: () => void, bytes = 0): void {
    this.chaos(() => {
      this.parts.push({ deliver, bytes });
      this.lastProgress = performance.now();
      this.owner.changed(this);
    });
  }
  finish(): void {
    this.chaos(() => {
      if (!this.done) {
        this.done = true;
        this.owner.changed(this);
      }
    });
  }
  private chaosChain: Promise<void> | null = null;
  /** Runs `fn` now, or in chaos mode after a random delay (an op's parts and its finish keep their order). */
  private chaos(fn: () => void): void {
    if (!CHAOS) {
      fn();
      return;
    }
    const ms = CHAOS.next() * CHAOS.maxMs;
    this.chaosChain = (this.chaosChain ?? Promise.resolve())
      .then(() => new Promise<void>((resolve) => setTimeout(resolve, ms)))
      .then(fn);
  }
  ack(bytes: number): void {
    this.unacked = Math.max(0, this.unacked - bytes);
    if (this.parts.length > 0) {
      this.owner.changed(this);
    }
  }
  progress(): void {
    this.lastProgress = performance.now();
    this.owner.changed(this);
  }
  private onExternal: Array<() => void> = [];
  goExternal(note: string): void {
    if (!this.external) {
      this.external = true;
      this.owner.noteOnce(note);
      this.owner.changed(this);
      for (const fn of this.onExternal.splice(0)) {
        fn();
      }
    }
  }
  whenExternal(fn: () => void): void {
    if (this.external) {
      fn();
    } else {
      this.onExternal.push(fn);
    }
  }
  /** The next part may be delivered now (window permitting). */
  nextDeliverable(): QueuedPart | null {
    const part = this.parts[0];
    if (!part) {
      return null;
    }
    if (
      part.bytes > 0 &&
      this.unacked > 0 &&
      this.unacked + part.bytes > DELIVERY_WINDOW_BYTES
    ) {
      return null;
    }
    return part;
  }
}

export class ClockStalledError extends Error {
  readonly code = 'clock_stalled';
  constructor(
    message: string,
    readonly label: string,
    /** The report's `stop.stack` text when there is no JS stack to show (what was stuck, and where). */
    readonly where?: string,
  ) {
    super(message);
  }
}

export class ClockCancelledError extends Error {
  readonly code = 'clock_cancelled';
}

export interface AgentOpsOptions {
  /** A realm making no progress this long while waited on is stalled (ms). */
  stallMs: number;
  /** Real time a dev-server body may go without a byte (after its head) before it runs in external mode (ms). */
  streamPatienceMs: number;
}

/**
 * Agent time: queued deliveries, the barrier, waves. One instance per thread; `started` counts loading ops for
 * `quiet`.
 */
export class AgentOps implements OpSink {
  readonly agent = true;
  private seq = 0;
  private readonly open = new Set<AgentOp>();
  private readonly queued = new Set<AgentOp>();
  private wake: (() => void) | null = null;
  /** Loading ops started since the counter was last reset (the frame's `quiet`). */
  loadingStarted = 0;
  /** Deliveries made, total. */
  deliveries = 0;
  /** Real time spent waiting at barriers. */
  waitMs = 0;
  /** Notes for the report (external mode); the thread's notes when given, so they reach the advance's report. */
  readonly notes: Set<string>;
  /** Set while ops of these kinds may be in flight but are handled outside the barrier (external mode). */
  private readonly patience: AgentOpsOptions;
  /** External ops (and their parts): delivered at the next wave in arrival order. */
  constructor(
    options: Partial<AgentOpsOptions> & { notes?: Set<string> } = {},
  ) {
    this.notes = options.notes ?? new Set();
    this.patience = {
      stallMs: options.stallMs ?? 60_000,
      streamPatienceMs: options.streamPatienceMs ?? 3_000,
    };
  }

  begin(kind: OpKind, call: (fn: () => void) => void, label = 'page'): AgentOp {
    const op = new AgentOp(++this.seq, kind, call, label, this);
    this.open.add(op);
    if (LOADING_KINDS.has(kind)) {
      this.loadingStarted++;
    }
    return op;
  }

  changed(op: AgentOp): void {
    if (op.done || op.external) {
      this.open.delete(op);
    }
    if (op.parts.length > 0) {
      this.queued.add(op);
    } else {
      this.queued.delete(op);
    }
    const wake = this.wake;
    if (wake) {
      this.wake = null;
      wake();
    }
  }

  noteOnce(note: string): void {
    this.notes.add(note);
  }

  /** Ops holding the barrier (not finished, not external). */
  get openCount(): number {
    return this.open.size;
  }

  /** Whether anything is queued for delivery that the window allows now. */
  hasDeliverable(): boolean {
    for (const op of this.queued) {
      if (op.nextDeliverable()) {
        return true;
      }
    }
    return false;
  }

  /**
   * Waits until no op holds the barrier. Ops to other origins that take longer than the patience go external
   * (noted), as does a dev-server body that streams without ending; a wait with no progress for `stallMs` throws
   * {@link ClockStalledError}. A cancel never abandons the wait: the stop still happens at a
   * boundary.
   */
  async waitOpen(): Promise<void> {
    chaosGc();
    if (this.open.size === 0) {
      return;
    }
    const started = performance.now();
    try {
      while (this.open.size > 0) {
        const now = performance.now();
        let oldestProgress = Infinity;
        for (const op of [...this.open]) {
          if (
            op.kind === 'http' &&
            op.parts.length > 0 &&
            now - op.lastProgress > this.patience.streamPatienceMs
          ) {
            op.goExternal(
              'A dev-server response kept streaming without finishing (an event stream?) and ran in external mode.',
            );
            continue;
          }
          oldestProgress = Math.min(oldestProgress, op.lastProgress);
        }
        if (this.open.size === 0) {
          break;
        }
        if (now - oldestProgress > this.patience.stallMs) {
          const stuck = [...this.open].sort(
            (a, b) => a.lastProgress - b.lastProgress,
          )[0]!;
          throw new ClockStalledError(
            `${stuck.label}: a ${stuck.kind} operation made no progress for ${Math.round(this.patience.stallMs / 1000)} s`,
            stuck.label,
          );
        }
        await new Promise<void>((resolve) => {
          const timer = setTimeout(() => {
            this.wake = null;
            resolve();
          }, 50);
          this.wake = () => {
            clearTimeout(timer);
            resolve();
          };
        });
      }
    } finally {
      this.waitMs += performance.now() - started;
    }
  }

  /**
   * Delivers every queued part (window permitting), ops in creation order, each op's parts in order. Synchronous.
   * Returns the number delivered; stops at `budget`.
   */
  deliverWave(budget: number): number {
    if (this.queued.size === 0 || budget <= 0) {
      return 0;
    }
    let delivered = 0;
    const ops = [...this.queued].sort((a, b) => a.id - b.id);
    for (const op of ops) {
      for (;;) {
        if (delivered >= budget) {
          return delivered;
        }
        const part = op.nextDeliverable();
        if (!part) {
          break;
        }
        op.parts.shift();
        op.unacked += part.bytes;
        delivered++;
        this.deliveries++;
        op.call(part.deliver);
      }
      if (op.parts.length === 0) {
        this.queued.delete(op);
      }
    }
    return delivered;
  }

  /** Drops everything (the realm is closing). */
  clear(): void {
    this.open.clear();
    this.queued.clear();
  }
}

/** Virtual timers: fire only when the scheduler runs them at a virtual time. Ties fire in creation order. */
export class VirtualTimers {
  private entries: Array<{
    due: number;
    seq: number;
    fire: () => void;
    live: boolean;
  }> = [];
  private seq = 0;

  schedule(due: number, fire: () => void): { cancel(): void } {
    const entry = { due, seq: ++this.seq, fire, live: true };
    // Insertion keeps (due, seq) order; timers are few, so a sorted array beats a heap here.
    let i = this.entries.length;
    while (i > 0 && this.entries[i - 1]!.due > due) {
      i--;
    }
    this.entries.splice(i, 0, entry);
    return {
      cancel: () => {
        entry.live = false;
      },
    };
  }

  /** The earliest live due time, or undefined. */
  nextDue(): number | undefined {
    while (this.entries.length > 0 && !this.entries[0]!.live) {
      this.entries.shift();
    }
    return this.entries[0]?.due;
  }

  /**
   * Fires the timers due at or before `t` that existed when the call started, in (due, creation) order, up to
   * `budget`. Timers they schedule wait for the next slice. Returns the number fired.
   */
  fireDue(t: number, budget: number): number {
    const due: typeof this.entries = [];
    for (const entry of this.entries) {
      if (entry.due > t) {
        break;
      }
      if (entry.live) {
        due.push(entry);
      }
    }
    let fired = 0;
    for (const entry of due) {
      if (fired >= budget) {
        break;
      }
      if (!entry.live) {
        continue;
      }
      entry.live = false;
      fired++;
      entry.fire();
    }
    this.entries = this.entries.filter((e) => e.live);
    return fired;
  }

  get size(): number {
    return this.entries.filter((e) => e.live).length;
  }

  clear(): void {
    this.entries = [];
  }
}

/**
 * sfc32: a small, fast, seedable PRNG with good statistical quality (PractRand-clean to 2^40). Streams are seeded
 * from (run seed, realm kind, creation index) through a string hash, so every realm gets its own stream.
 */
export function createRandomStream(
  ...parts: Array<string | number>
): () => number {
  let h = 1779033703 ^ parts.join('|').length;
  const key = parts.join('|');
  for (let i = 0; i < key.length; i++) {
    h = Math.imul(h ^ key.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  const next = () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  };
  let a = next();
  let b = next();
  let c = next();
  let d = next();
  const step = () => {
    a >>>= 0;
    b >>>= 0;
    c >>>= 0;
    d >>>= 0;
    let t = (a + b) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0;
    t = (t + d) | 0;
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
  for (let i = 0; i < 15; i++) {
    step();
  }
  return step;
}
