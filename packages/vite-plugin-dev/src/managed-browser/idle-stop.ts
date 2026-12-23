/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Idle stop (DESIGN §4.9): a dev server the CLI started in the background (`IWSDK_DEV_IDLE`) stops itself after that
 * long without an operation. The timer starts when an operation ends, so a long advance is never cut; passive
 * requests (status, logs, a cancel with nothing running) don't reset it, and a person's page (a Vite WebSocket whose
 * user agent lacks `IWSDK-NodeRuntime`) keeps the server alive while it is connected.
 */
import { readFileSync, rmSync, writeFileSync, mkdirSync } from 'fs';
import path from 'path';

/** `15m`, `90s`, `1s`, `500ms`, `1h`, `never`/unset (null: never stops). */
export function parseIdle(value: string | undefined): number | null {
  const m = /^\s*(\d+(?:\.\d+)?)\s*(ms|s|m|h)\s*$/.exec(value ?? '');
  if (!m) {
    return null;
  }
  return Math.round(
    Number(m[1]) * { ms: 1, s: 1000, m: 60_000, h: 3_600_000 }[m[2] as 'ms'],
  );
}

const PASSIVE = new Set(['clock_status', 'get_console_logs']);

export class IdleStop {
  private active = 0;
  private people = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private at: number | null = null;
  private disposed = false;
  stopping = false;

  constructor(
    readonly idleMs: number | null,
    private readonly onIdle: () => void,
  ) {
    this.arm();
  }

  /** An operation request arrived; call the returned function when it has been answered. */
  begin(method: string): () => void {
    if (
      PASSIVE.has(method) ||
      (method === 'clock_cancel' && this.active === 0)
    ) {
      return () => {};
    }
    this.active++;
    this.clear();
    let ended = false;
    return () => {
      if (!ended) {
        ended = true;
        this.active--;
        this.arm();
      }
    };
  }

  /** A Vite WebSocket connected: a person's page (no `IWSDK-NodeRuntime` user agent) keeps the server alive. */
  connection(
    socket: { once(event: 'close', fn: () => void): unknown },
    userAgent: string | undefined,
  ): void {
    if (/IWSDK-NodeRuntime/.test(userAgent ?? '')) {
      return;
    }
    this.people++;
    this.clear();
    socket.once('close', () => {
      this.people--;
      this.arm();
    });
  }

  /** When the server will stop if nothing happens (ISO), or null. */
  idleStopAt(): string | null {
    return this.at == null ? null : new Date(this.at).toISOString();
  }

  dispose(): void {
    this.disposed = true;
    this.clear();
  }

  private arm(): void {
    this.clear();
    if (
      this.idleMs == null ||
      this.active > 0 ||
      this.people > 0 ||
      this.stopping ||
      this.disposed
    ) {
      return;
    }
    this.at = Date.now() + this.idleMs;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.at = null;
      this.stopping = true;
      this.onIdle();
    }, this.idleMs);
    this.timer.unref?.();
  }

  private clear(): void {
    if (this.timer) {
      clearTimeout(this.timer);
    }
    this.timer = null;
    this.at = null;
  }
}

export interface StopPhaseOptions {
  root: string;
  ended: 'idle' | 'stopped';
  run: number | null;
  port: number | null;
  /** Closes the NodeSession, then Vite (index.ts `closeServer`). */
  closeServer(): Promise<void>;
  /** Removes this generation's session and credential records. */
  unregister(): Promise<void>;
  graceMs?: number;
  exit?: (code: number) => void;
}

function readJson(file: string): Record<string, unknown> | null {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

/**
 * The stopping phase: close the server (bounded), write `last-session.json`, clear the launch, session and owner
 * records, and exit 0 after the grace period (Vite's close doesn't guarantee the process exits).
 */
export async function stopPhase(o: StopPhaseOptions): Promise<void> {
  const dir = path.join(o.root, '.iwsdk/runtime');
  const launch = readJson(path.join(dir, 'launch.json'));
  const grace = o.graceMs ?? 5000;
  const bounded = (p: Promise<unknown>) =>
    Promise.race([
      p.catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, grace).unref()),
    ]);
  await bounded(o.closeServer());
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    path.join(dir, 'last-session.json'),
    `${JSON.stringify(
      {
        ended: o.ended,
        at: new Date().toISOString(),
        run: o.run,
        port: o.port,
        serverLog: typeof launch?.logPath === 'string' ? launch.logPath : null,
      },
      null,
      2,
    )}\n`,
  );
  await bounded(o.unregister());
  // A `starting` launch record is another CLI's claim, not ours.
  if (launch && launch.phase !== 'starting') {
    rmSync(path.join(dir, 'launch.json'), { force: true });
  }
  if (readJson(path.join(dir, 'owner.json'))?.pid === process.pid) {
    rmSync(path.join(dir, 'owner.json'), { force: true });
  }
  setTimeout(() => (o.exit ?? process.exit)(0), grace).unref();
}

/** Plain `vite` meeting a live CLI-started session of the same root: the one line it prints before exiting 0. */
export function alreadyRunningLine(
  root: string,
  owner: { pid?: unknown; workspaceRoot?: unknown },
  isAlive: (pid: number) => boolean,
): string | null {
  const session = readJson(path.join(root, '.iwsdk/runtime/session.json'));
  if (
    !session ||
    session.startedBy !== 'agent' ||
    session.pid !== owner.pid ||
    typeof session.pid !== 'number' ||
    !isAlive(session.pid) ||
    path.resolve(String(owner.workspaceRoot)) !==
      path.resolve(String(session.workspaceRoot))
  ) {
    return null;
  }
  const idleMs = typeof session.idleMs === 'number' ? session.idleMs : null;
  const idle =
    idleMs == null
      ? ''
      : `it stops itself after ${idleMs >= 60_000 ? `${Math.round(idleMs / 60_000)} min` : `${Math.round(idleMs / 1000)} s`} unused; `;
  return `IWSDK: ${path.basename(root)} is already running at ${String(session.localUrl)} (started by npx @iwsdk/dev; ${idle}npx @iwsdk/dev stop frees it)`;
}
