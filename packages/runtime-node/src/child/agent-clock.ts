/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * The virtual clock of one thread on agent time (the page thread, or one worker thread), and the cross-thread
 * message accounting the worker rounds rely on.
 *
 * A thread's realms read `timeMs` for `performance.now()`, their timers are {@link VirtualTimers}, their host work
 * goes through {@link AgentOps}, and randomness comes from per-realm seeded streams. Only the scheduler moves
 * `timeMs`: the page thread's agent session (agent-session.ts) at timer slices and frames, a worker thread when its
 * creator runs a round with a time.
 */
import { AgentOps, VirtualTimers, createRandomStream } from './clock.js';
import { DETERMINISM_SOURCE } from './determinism.js';
import type { RealmTime } from './realm.js';

/** Notes about nondeterminism the run can't control (reported in the advance's `determinism.notes`). */
export type ClockNotes = Set<string>;

export interface ThreadClockOptions {
  seed: number;
  /** Date of the page's time 0 (run epoch plus the run's earlier pages' app time). */
  dateBaseMs: number;
  /** Starting virtual time (a worker starts at its creation time). */
  startMs?: number;
  notes: ClockNotes;
  /** The child's shared message counters: `Atomics.notify` wake-ups are counted there (see {@link MessageCounters}). */
  counters?: MessageCounters;
}

/** Where a realm came from, for its notes: a worker's creating script (its own URL may be a blob:). */
export interface RealmOrigin {
  creator?: string;
}

export class ThreadClock {
  readonly ops: AgentOps;
  readonly timers = new VirtualTimers();
  timeMs: number;
  readonly dateBaseMs: number;
  readonly seed: number;
  readonly notes: ClockNotes;
  private readonly counters: MessageCounters | null;

  constructor(options: ThreadClockOptions) {
    this.seed = options.seed;
    this.dateBaseMs = options.dateBaseMs;
    this.timeMs = options.startMs ?? 0;
    this.notes = options.notes;
    this.counters = options.counters ?? null;
    this.ops = new AgentOps({ notes: options.notes });
  }

  /** The time source for one realm on this thread; `kind` and `index` name its random streams. */
  realmTime(
    kind: 'page' | 'worker',
    index: number,
    origin: RealmOrigin = {},
  ): RealmTime & {
    random(): number;
    note(kind: string, file?: string): void;
  } {
    const random = createRandomStream(this.seed, kind, index, 'math');
    const counters = this.counters;
    return {
      ops: this.ops,
      now: () => this.timeMs,
      timeOrigin: () => this.dateBaseMs,
      dateNow: () => this.dateBaseMs + this.timeMs,
      schedule: (delayMs, fire) =>
        this.timers.schedule(this.timeMs + Math.max(0, delayMs), fire),
      determinismSource: DETERMINISM_SOURCE,
      random,
      note: (what: string, file?: string) => {
        const where = gcObserverScript(file ?? '', origin.creator);
        if (where !== null) {
          this.notes.add(
            `The app created a ${what}${where ? ` (in ${where})` : ''}; when it fires depends on garbage collection, which a run does not control.`,
          );
        }
      },
      ...(counters
        ? {
            atomics: {
              notified: (count: number) => counters.notified(count),
              arrived: () => counters.arrived(),
              // A worker's synchronous wait with a timeout: nothing can wake it during its round (every other
              // thread waits for the round), so it times out at once; its virtual clock moves by the timeout.
              ...(kind === 'worker'
                ? {
                    sleep: (ms: number) => {
                      this.timeMs += ms;
                    },
                  }
                : {}),
            },
          }
        : {}),
    };
  }

  /** The realm's crypto stream (separate from Math.random's). */
  cryptoStream(kind: 'page' | 'worker', index: number): () => number {
    return createRandomStream(this.seed, kind, index, 'crypto');
  }
}

/**
 * Scripts whose GC observers are not worth a note: the runtime's preludes, dependencies (`/node_modules/`, Vite's
 * pre-bundled deps) and the framework's vendored files (`@iwsdk/core/dist/vendor/`, e.g. the Basis transcoder).
 */
const FRAMEWORK_SCRIPT =
  /^iwn-runtime:|\/node_modules\/|\/@iwsdk\/|\/dist\/vendor\//;

/**
 * The script a GC observer note names: `file` (the constructor's caller), or for a blob:/data: worker script the
 * script that created the worker. Null when the script is the framework's or a dependency's (no note); '' when
 * unknown.
 */
export function gcObserverScript(
  file: string,
  creator?: string,
): string | null {
  let url = file;
  if ((!url || /^(blob|data):/.test(url)) && creator) {
    url = creator;
  }
  if (FRAMEWORK_SCRIPT.test(url)) {
    return null;
  }
  if (/^(blob|data):/.test(url)) {
    return `a ${url.slice(0, url.indexOf(':'))}: script`;
  }
  try {
    return /^https?:/.test(url) ? new URL(url).pathname : url;
  } catch {
    return url;
  }
}

/**
 * The script that called into the host (the first http(s)/blob/data frame of the current JS stack), e.g. the one
 * constructing a Worker. '' when there is none.
 */
export function callerScript(): string {
  const prepare = Error.prepareStackTrace;
  const limit = Error.stackTraceLimit;
  let sites: NodeJS.CallSite[] = [];
  try {
    Error.stackTraceLimit = 30;
    Error.prepareStackTrace = (_, s) => s;
    sites = new Error().stack as unknown as NodeJS.CallSite[];
  } finally {
    Error.prepareStackTrace = prepare;
    Error.stackTraceLimit = limit;
  }
  for (const site of Array.isArray(sites) ? sites : []) {
    const file = site.getFileName() ?? site.getScriptNameOrSourceURL() ?? '';
    if (/^(https?|blob|data):/.test(file)) {
      return file;
    }
  }
  return '';
}

/**
 * Messages between realms (page, workers, MessageChannels) travel over Node MessagePorts, which deliver them on the
 * receiving thread's event loop at a time no one controls. On agent time a received message is only buffered; the
 * scheduler delivers buffers in rounds, once nothing is in flight. These counters, shared by every thread of the
 * child, say whether anything is: `posted` counts sends, `received` counts arrivals in a buffer.
 */
export class MessageCounters {
  private readonly view: Int32Array;
  constructor(readonly buffer: SharedArrayBuffer = new SharedArrayBuffer(32)) {
    this.view = new Int32Array(buffer);
  }
  posted(): void {
    Atomics.add(this.view, 0, 1);
  }
  received(): void {
    Atomics.add(this.view, 1, 1);
  }
  get inFlight(): number {
    return (
      Atomics.load(this.view, 0) -
      Atomics.load(this.view, 1) -
      Atomics.load(this.view, 2)
    );
  }
  /** Messages sitting in ports nobody listens to (they will count as received if a listener starts). */
  park(count: number): void {
    Atomics.add(this.view, 2, count);
  }
  unpark(count: number): void {
    Atomics.sub(this.view, 2, Math.min(count, Atomics.load(this.view, 2)));
  }
  /**
   * Includes `Atomics.notify` wake-ups, so a worker woken while it sat between rounds gets a round to deliver its
   * wake-up in.
   */
  get totalPosted(): number {
    return Atomics.load(this.view, 0) + Atomics.load(this.view, 3);
  }

  /**
   * `Atomics.notify` in a realm woke `count` waiters. On agent time every waiter an app notify can wake is a pending
   * `Atomics.waitAsync` (a synchronous waiter sits in a worker round, while every other thread waits for that
   * round), whose host side counts its {@link arrived}.
   */
  notified(count: number): void {
    Atomics.add(this.view, 3, count);
  }
  /** A woken `Atomics.waitAsync` reached its thread, and its delivery is queued as an op there. */
  arrived(): void {
    Atomics.add(this.view, 4, 1);
  }
  /** Wake-ups notified and not yet queued in their thread. */
  get pendingWakes(): number {
    return Atomics.load(this.view, 3) - Atomics.load(this.view, 4);
  }

  /**
   * Waits until every posted message has arrived in a buffer. Messages still missing after `parkAfterMs` of an
   * otherwise idle wait are taken to sit in ports nobody started (a MessageChannel the app never listens to) and
   * are parked, with a note.
   */
  async settle(notes: ClockNotes, parkAfterMs = 100): Promise<void> {
    if (this.inFlight < 0) {
      // Parked messages arrived after all (their port started).
      this.unpark(-this.inFlight);
    }
    if (this.pendingWakes < 0) {
      // Wake-ups nobody counted (a Wasm `memory.atomic.notify`) arrived: they are not waited for.
      Atomics.add(this.view, 3, -this.pendingWakes);
    }
    if (this.inFlight <= 0 && this.pendingWakes <= 0) {
      return;
    }
    const started = performance.now();
    while (this.inFlight > 0 || this.pendingWakes > 0) {
      if (performance.now() - started > parkAfterMs) {
        if (this.inFlight > 0) {
          this.park(this.inFlight);
          notes.add(
            'A message was posted to a port that nothing listens to; it is delivered if a listener starts later.',
          );
        }
        if (this.pendingWakes > 0) {
          // A woken waiter whose thread is gone.
          Atomics.add(this.view, 4, this.pendingWakes);
        }
        return;
      }
      await new Promise((resolve) => setImmediate(resolve));
    }
  }
}

/** Runs `fn` as a macrotask, so the microtask checkpoints inside page deliveries really run (see agent-session). */
export function inTask<T>(fn: () => T): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    setImmediate(() => {
      try {
        resolve(fn());
      } catch (error) {
        reject(error);
      }
    });
  });
}
