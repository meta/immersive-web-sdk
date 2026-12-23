/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * The agent-time watchdog: a worker thread of the runtime child that watches the main thread while it
 * runs page code, and acts when the main thread can't.
 *
 * - **Control pipe.** It reads fd 4, which the parent writes `cancel` to; it sets the shared cancel flag the
 *   scheduler checks at every frame boundary. It works while the main thread spins. `stall` (the parent's backstop:
 *   no word for 65 s while it waited) stops the main thread at once, as the stuck-frame rule would, with its stack.
 * - **The one stuck-frame rule.** While the main thread is inside page code (`depth > 0`), the entry is stopped at
 *   `max(trigger + 10 s, enteredAt + 15 s)` (paused time excluded), where the trigger is the earliest of the
 *   cancel's arrival, the wall budget's expiry and `enteredAt + 50 s`. It then pauses the main thread through the
 *   inspector for its stack, writes `iwsdk-watchdog: stalled {json}` to stderr, and SIGKILLs the child. A thread
 *   blocked in native code never pauses: "no JS stack: blocked in a native call".
 * - **Debugger pauses.** Every 3 s of a long entry it probes for a pause held by another client (DevTools): a
 *   paused main thread answers `Debugger.enable` with `Debugger.paused` at once. Paused time doesn't count, and
 *   `iwsdk-watchdog: paused` / `resumed` markers tell the parent to suspend its own fallback timer.
 * - **Progress during a long entry.** Every second past the first, `iwsdk-watchdog: busy {"frame":N,"ranMs":M}` names
 *   the frame being computed, so `clock status` shows where a hang is while the main thread can't answer.
 *
 * Shared slots (Float64Array over the control SharedArrayBuffer, see {@link WatchdogSlots}).
 */
import fs from 'node:fs';
import { Session } from 'node:inspector';
import net from 'node:net';
import { parentPort, workerData } from 'node:worker_threads';
import { SourceMapRegistry } from './source-maps.js';

/** Float64 slot indexes in the control buffer (the Int32 view's slot 0 is the cancel flag). */
export const WatchdogSlots = {
  /** Int32 index: cancel requested. */
  CANCEL: 0,
  /** Float64 indexes: */
  DEPTH: 1,
  ENTERED_AT: 2,
  WALL_DEADLINE: 3,
  CANCEL_AT: 4,
  PAUSED_MS: 5,
  /** The frame being computed (an advance's interval), reported with a stall. */
  FRAME: 6,
} as const;

export const CONTROL_BUFFER_BYTES = 8 * 8;

const STALL_FLOOR_MS = 15_000;
const STALL_AFTER_TRIGGER_MS = 10_000;
const STALL_CAP_MS = 50_000;
const PROBE_EVERY_MS = 3_000;
const BUSY_EVERY_MS = 1_000;
const PAUSE_STACK_TIMEOUT_MS = 5_000;
const TICK_MS = 100;

interface WatchdogData {
  control: SharedArrayBuffer;
  controlPipe: boolean;
}

/** The time `performance.now()` reads in another thread is comparable: both are the process's monotonic clock. */
function main(): void {
  const { control, controlPipe } = workerData as WatchdogData;
  const flags = new Int32Array(control);
  const slots = new Float64Array(control);
  if (controlPipe) {
    try {
      const pipe = new net.Socket({ fd: 4, readable: true, writable: false });
      let buffered = '';
      pipe.on('data', (chunk) => {
        buffered += chunk.toString();
        let newline: number;
        while ((newline = buffered.indexOf('\n')) >= 0) {
          const line = buffered.slice(0, newline).trim();
          buffered = buffered.slice(newline + 1);
          if (line === 'stall') {
            // The parent heard nothing for too long while it waited (page code outside any watched entry, such as an
            // XR session callback): stop the main thread now, with its stack.
            if (!firing) {
              void fire(performance.now());
            }
            continue;
          }
          const cancel = /^cancel(?: (\d+))?$/.exec(line);
          if (cancel) {
            // The advance it was sent for (-1: any; the advance start drops stale ones).
            Atomics.store(
              flags,
              WatchdogSlots.CANCEL,
              cancel[1] ? Number(cancel[1]) : -1,
            );
            if (!slots[WatchdogSlots.CANCEL_AT]) {
              slots[WatchdogSlots.CANCEL_AT] = performance.now();
            }
          }
        }
      });
      pipe.on('error', () => {});
    } catch {
      // No pipe (a test harness): IPC cancel still works between frames.
    }
  }
  let session: Session | null = null;
  let paused = false;
  let pausedSince = 0;
  let lastProbe = 0;
  let firing = false;

  const ensureSession = (): Session => {
    if (!session) {
      session = new Session();
      session.connectToMainThread();
      session.on('Debugger.paused', () => {
        if (!firing && !paused) {
          paused = true;
          pausedSince = performance.now();
          marker('paused');
        }
      });
      session.on('Debugger.resumed', () => {
        if (paused) {
          paused = false;
          slots[WatchdogSlots.PAUSED_MS]! += performance.now() - pausedSince;
          marker('resumed');
        }
      });
    }
    return session;
  };

  const post = (method: string, params?: object): Promise<unknown> =>
    new Promise((resolve, reject) => {
      ensureSession().post(method, params ?? {}, (error, result) =>
        error ? reject(error) : resolve(result),
      );
    });

  /** A pause held by another client shows as an immediate `Debugger.paused` on enable. */
  const probe = async () => {
    try {
      await withTimeout(post('Debugger.enable'), 1000);
      await post('Debugger.setSkipAllPauses', { skip: true }).catch(() => {});
      await new Promise((resolve) => setTimeout(resolve, 20));
      if (!paused) {
        await post('Debugger.disable').catch(() => {});
      }
    } catch {
      // A thread in native code never answers; that is not a pause.
    }
  };

  const fire = async (enteredAt: number) => {
    firing = true;
    let stack = 'no JS stack: blocked in a native call';
    try {
      const session = ensureSession();
      // Paused call frames carry a scriptId; `url` is empty for vm modules, so map ids to URLs from the
      // scriptParsed events that Debugger.enable replays.
      const urls = new Map<string, string>();
      const onScript = (message: { params?: unknown }) => {
        const p = message.params as { scriptId?: string; url?: string };
        if (p?.scriptId && p.url) {
          urls.set(p.scriptId, p.url);
        }
      };
      session.on('Debugger.scriptParsed', onScript);
      const scriptIds = new Map<string, string>();
      const pausedEvent = new Promise<string>((resolve) => {
        session.once('Debugger.paused', (message) => {
          const frames = (
            message.params as {
              callFrames: Array<{
                functionName: string;
                url: string;
                location: {
                  scriptId?: string;
                  lineNumber: number;
                  columnNumber: number;
                };
              }>;
            }
          ).callFrames;
          resolve(
            frames
              .slice(0, 20)
              .map((f) => {
                const url =
                  f.url || urls.get(f.location.scriptId ?? '') || '<unknown>';
                if (f.location.scriptId && url !== '<unknown>') {
                  scriptIds.set(url, f.location.scriptId);
                }
                return `    at ${f.functionName || '<anonymous>'} (${url}:${f.location.lineNumber + 1}:${f.location.columnNumber + 1})`;
              })
              .join('\n'),
          );
        });
      });
      await withTimeout(post('Debugger.enable'), PAUSE_STACK_TIMEOUT_MS).catch(
        () => {},
      );
      await post('Debugger.setSkipAllPauses', { skip: false }).catch(() => {});
      void post('Debugger.pause').catch(() => {});
      stack = await withTimeout(pausedEvent, PAUSE_STACK_TIMEOUT_MS).catch(
        () => stack,
      );
      // Source positions, as `browser logs` reports them: the served modules carry their (inline) source maps.
      stack = await withTimeout(
        sourceMapped(stack, scriptIds, post),
        PAUSE_STACK_TIMEOUT_MS,
      ).catch(() => stack);
      session.off('Debugger.scriptParsed', onScript);
    } catch {
      // keep the native-call stack text
    }
    const record = {
      stack,
      enteredAt,
      ranMs: Math.round(performance.now() - enteredAt),
      frame: slots[WatchdogSlots.FRAME] ?? 0,
    };
    marker(`stalled ${JSON.stringify(record)}`);
    process.kill(process.pid, 'SIGKILL');
  };

  // The paused total when the current entry began: only pauses since then count for it.
  let entry = 0;
  let lastBusy = 0;
  let pausedAtEntry = 0;
  // The dev server that forked this child: if it dies (even by SIGKILL, with no chance to kill its children) the
  // main thread may be spinning in page code where it never sees the IPC channel close. The watchdog thread ends the
  // process then, instead of letting it spin until its stall timer. POSIX reparents an orphan (its ppid changes);
  // Windows never does, so there the parent is probed directly.
  const parent = process.ppid;
  const parentGone = (): boolean => {
    if (process.platform !== 'win32') {
      return process.ppid !== parent;
    }
    try {
      process.kill(parent, 0);
      return false;
    } catch (error) {
      return (error as NodeJS.ErrnoException).code === 'ESRCH';
    }
  };
  setInterval(() => {
    if (parentGone()) {
      process.kill(process.pid, 'SIGKILL');
      return;
    }
    if (firing) {
      return;
    }
    const depth = slots[WatchdogSlots.DEPTH]!;
    const enteredAt = slots[WatchdogSlots.ENTERED_AT]!;
    if (depth <= 0 || !enteredAt) {
      return;
    }
    const now = performance.now();
    const pausedTotal =
      slots[WatchdogSlots.PAUSED_MS]! + (paused ? now - pausedSince : 0);
    if (enteredAt !== entry) {
      entry = enteredAt;
      // A pause that began before this entry counts only from the entry on.
      pausedAtEntry =
        slots[WatchdogSlots.PAUSED_MS]! +
        (paused ? Math.max(0, enteredAt - pausedSince) : 0);
    }
    const pausedMs = pausedTotal - pausedAtEntry;
    const ran = now - enteredAt - pausedMs;
    if (paused) {
      return;
    }
    if (ran > BUSY_EVERY_MS && now - lastBusy > BUSY_EVERY_MS) {
      lastBusy = now;
      marker(
        `busy ${JSON.stringify({ frame: slots[WatchdogSlots.FRAME] ?? 0, ranMs: Math.round(ran) })}`,
      );
    }
    if (ran > PROBE_EVERY_MS && now - lastProbe > PROBE_EVERY_MS) {
      lastProbe = now;
      void probe();
    }
    const cancelAt = slots[WatchdogSlots.CANCEL_AT]!;
    const wallDeadline = slots[WatchdogSlots.WALL_DEADLINE]!;
    const trigger = Math.min(
      cancelAt > 0 ? cancelAt : Infinity,
      wallDeadline > 0 ? wallDeadline + pausedMs : Infinity,
      enteredAt + STALL_CAP_MS + pausedMs,
    );
    const fireAt = Math.max(
      trigger + STALL_AFTER_TRIGGER_MS,
      enteredAt + STALL_FLOOR_MS + pausedMs,
    );
    if (now >= fireAt) {
      void fire(enteredAt);
    }
  }, TICK_MS);

  parentPort?.on('message', () => {});
}

/** Rewrites a stack's `url:line:col` frames to original source positions, reading each script through the inspector. */
async function sourceMapped(
  stack: string,
  scriptIds: Map<string, string>,
  post: (method: string, params?: object) => Promise<unknown>,
): Promise<string> {
  const registry = new SourceMapRegistry(async (url) => {
    const res = await fetch(url).catch(() => null);
    return res?.ok ? res.text() : null;
  });
  for (const [url, scriptId] of scriptIds) {
    const result = (await post('Debugger.getScriptSource', {
      scriptId,
    }).catch(() => null)) as { scriptSource?: string } | null;
    if (result?.scriptSource) {
      registry.register(url, result.scriptSource);
    }
  }
  await registry.prepare(stack);
  return registry.mapStack(stack);
}

function marker(text: string): void {
  // A worker's process.stderr is lost while the main thread spins; a direct write is not.
  try {
    fs.writeSync(2, `iwsdk-watchdog: ${text}\n`);
  } catch {
    // stderr closed
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

if (workerData && (workerData as WatchdogData).control) {
  main();
}
