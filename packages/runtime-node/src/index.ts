/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * @iwsdk/runtime-node: run an IWSDK app from its Vite dev server in a Node child process instead of a browser.
 *
 * The parent side lives here: {@link checkNodeRuntimeSupport} decides whether this host can run it (platform, Node
 * ABI, the @iwer/native-node addon), and {@link NodeRuntimeProcess} starts the child (child/main.ts), speaks the IPC
 * protocol (protocol.ts) and reports its events and exit. `@iwsdk/vite-plugin-dev` builds its managed runtime on
 * top of this.
 */
import { type ChildProcess, fork } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  type ChildMessage,
  type NativeArtifacts,
  RUNTIME_PROTOCOL_VERSION,
  type RuntimeErrorPayload,
  type RuntimeEventName,
  type RuntimeEvents,
  type RuntimeInitParams,
  type RuntimeInitResult,
  type RuntimeMethod,
  type RuntimeMethods,
  type RuntimeRequest,
} from './protocol.js';

export * from './protocol.js';
export * from './clock-protocol.js';
export * from './host/session.js';
export * from './host/journal.js';
export { oneLineError, exitCode, type ExitTable } from './host/report.js';

/** The controller and hand models of the default headset (scripts/copy-input-profiles.mjs). */
export const INPUT_PROFILES_DIR = fileURLToPath(
  new URL('./input-profiles', import.meta.url),
);

/** Node major versions the runtime supports (the addon is built per Node ABI). */
export const SUPPORTED_NODE_MAJORS = [24] as const;
/** The `<platform>-<arch>` hosts the Node runtime supports (where @iwer/native-node has prebuilds). */
export const SUPPORTED_HOSTS = [
  'linux-x64',
  'win32-x64',
  'darwin-arm64',
] as const;

/** What `@iwer/native-node` exports (its lib/index.d.ts); declared here so the dependency stays optional. */
interface NativeNodeModule {
  resolveNativeArtifacts(): NativeArtifacts;
  nativeSupport(): { supported: boolean; reason?: string };
}

export interface NodeRuntimeSupport {
  supported: boolean;
  /** Why not, in one actionable sentence (shown by `iwsdk dev status` and in `auto` fallbacks). */
  reason?: string;
  /**
   * Why not, as a stable code when @iwer/native-node gave one (`vc_runtime_missing`: Windows needs the Visual C++
   * Redistributable installed or updated), with `missingDlls`, `outdatedDlls` and `install`.
   */
  code?: string;
  details?: Record<string, unknown>;
  native?: NativeArtifacts;
}

/** The fields of a coded @iwer/native-node error (VcRuntimeMissingError) a host passes on. */
const NATIVE_ERROR_DETAILS = [
  'missingDlls',
  'outdatedDlls',
  'install',
  'addonPath',
] as const;

/** A failed support check from a native-node error: its message, and its `code` and structured fields when it has one. */
function unsupported(error: unknown): NodeRuntimeSupport {
  const reason = error instanceof Error ? error.message : String(error);
  const code = (error as { code?: unknown } | null)?.code;
  // native-node's own codes are snake_case; Node's (`ERR_DLOPEN_FAILED`) say nothing a host can act on.
  if (typeof code !== 'string' || !/^[a-z][a-z0-9_]*$/.test(code)) {
    return { supported: false, reason };
  }
  const details: Record<string, unknown> = {};
  for (const key of NATIVE_ERROR_DETAILS) {
    const value = (error as Record<string, unknown>)[key];
    if (value !== undefined) {
      details[key] = value;
    }
  }
  return { supported: false, reason, code, details };
}

/** Where to load @iwer/native-node from when it is not installed (a local build): its package directory. */
export const NATIVE_NODE_PATH_ENV = 'IWSDK_NATIVE_NODE_PATH';

/**
 * Finds @iwer/native-node: `$IWSDK_NATIVE_NODE_PATH` (a local build), else the app's own install (resolved from
 * `projectRoot`, so it works under npm and pnpm alike), else next to this package.
 */
async function importNativeNode(
  projectRoot: string | undefined,
): Promise<NativeNodeModule> {
  const override = process.env[NATIVE_NODE_PATH_ENV];
  if (override) {
    // The package directory: its package.json `main` names the entry.
    const entry = createRequire(import.meta.url).resolve(
      path.resolve(override),
    );
    return (await import(pathToFileURL(entry).href)) as NativeNodeModule;
  }
  const bases = [
    ...(projectRoot
      ? [path.join(path.resolve(projectRoot), 'package.json')]
      : []),
    import.meta.url,
  ];
  let lastError: unknown;
  for (const base of bases) {
    try {
      const resolved = createRequire(base).resolve('@iwer/native-node');
      return (await import(pathToFileURL(resolved).href)) as NativeNodeModule;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

/**
 * Whether this host can run the Node runtime: a supported host (SUPPORTED_HOSTS), a supported Node major, and a loadable
 * @iwer/native-node build for this Node ABI. Never throws.
 */
export async function checkNodeRuntimeSupport(
  options: { projectRoot?: string } = {},
): Promise<NodeRuntimeSupport> {
  const host = `${process.platform}-${process.arch}`;
  if (!(SUPPORTED_HOSTS as readonly string[]).includes(host)) {
    return {
      supported: false,
      reason: `the Node runtime supports ${SUPPORTED_HOSTS.join(' and ')} hosts; this is ${host}`,
    };
  }
  const major = Number(process.versions.node.split('.')[0]);
  if (!(SUPPORTED_NODE_MAJORS as readonly number[]).includes(major)) {
    return {
      supported: false,
      reason: `the Node runtime needs Node ${SUPPORTED_NODE_MAJORS.join(' or ')}; this is Node ${process.versions.node}`,
    };
  }
  let nativeNode: NativeNodeModule;
  try {
    nativeNode = await importNativeNode(options.projectRoot);
  } catch (error) {
    const detail =
      error instanceof Error ? error.message.split('\n')[0] : String(error);
    const override = process.env[NATIVE_NODE_PATH_ENV];
    return {
      supported: false,
      reason: override
        ? `${NATIVE_NODE_PATH_ENV}=${override} is not a loadable @iwer/native-node package directory (${detail}); point it at packages/native-node of an immersive-web-emulation-runtime checkout where \`pnpm --filter @iwer/native-node run build\` has run, or unset it to use the app's install`
        : `@iwer/native-node is not installed (${detail}); it is not on npm yet: install the tarball from an immersive-web-emulation-runtime checkout (\`scripts/build-tgz.sh --with-native-node\` packs iwer-native-<version>.tgz and iwer-native-node-<version>.tgz; add both to the app's devDependencies), or set ${NATIVE_NODE_PATH_ENV} to a local build`,
    };
  }
  const support = nativeNode.nativeSupport();
  if (!support.supported) {
    return { supported: false, reason: support.reason };
  }
  try {
    return { supported: true, native: nativeNode.resolveNativeArtifacts() };
  } catch (error) {
    return unsupported(error);
  }
}

export interface NodeRuntimeLaunchOptions
  extends Omit<RuntimeInitParams, 'protocolVersion' | 'native'> {
  native: NativeArtifacts;
  /** Extra environment for the child (merged over a loopback-safe copy of process.env). */
  env?: NodeJS.ProcessEnv;
  /** Abort the launch (kills the child). */
  signal?: AbortSignal;
  /** How long `init` (child start + the page's boot) may take. Default: the boot's wall budget + 60 s. */
  startupTimeoutMs?: number;
}

export class RuntimeRequestError extends Error {
  readonly code: string;
  constructor(payload: RuntimeErrorPayload) {
    super(payload.message);
    this.code = payload.code;
    if (payload.stack) {
      this.stack = payload.stack;
    }
  }
}

export interface NodeRuntimeExit {
  code: number | null;
  signal: NodeJS.Signals | null;
  /** True when the parent asked for it (close()). */
  expected: boolean;
  /** The child's last stderr lines (a crash report). */
  stderr: string;
}

type EventHandler<E extends RuntimeEventName> = (
  data: RuntimeEvents[E],
) => void;

const CHILD_ENTRY = fileURLToPath(new URL('./child/main.js', import.meta.url));
const STDERR_TAIL = 8 * 1024;
/** Events kept for subscribers that attach after launch (the page boots during it). */
const EARLY_EVENT_LIMIT = 1000;

/**
 * One runtime child process. Requests are queued on the IPC channel and answered in any order; events are
 * re-emitted under their protocol names (`console`, `pageerror`, ...); `onExit` fires once when the child ends.
 */
export class NodeRuntimeProcess {
  private closing = false;

  private constructor(
    private readonly channel: RuntimeChannel,
    readonly info: RuntimeInitResult,
  ) {}

  /** Starts the child and boots the page (agent time); resolves with the boot segment in `info.clock`. */
  static async launch(
    options: NodeRuntimeLaunchOptions,
  ): Promise<NodeRuntimeProcess> {
    const env: NodeJS.ProcessEnv = { ...process.env, ...options.env };
    // Loopback must never go through an HTTP proxy (the dev server, the inspector).
    const noProxy = [
      'localhost',
      '127.0.0.1',
      '::1',
      env.NO_PROXY,
      env.no_proxy,
    ]
      .filter(Boolean)
      .join(',');
    env.NO_PROXY = noProxy;
    env.no_proxy = noProxy;
    // The time zone and locale are part of the run (agent time).
    env.TZ = 'UTC';
    env.LC_ALL = 'en_US.UTF-8';
    const child = fork(CHILD_ENTRY, [], {
      execArgv: [
        '--experimental-vm-modules',
        '--disable-warning=ExperimentalWarning',
        // Chaos mode (a test aid, child/clock.ts) also forces garbage collections at random settles.
        ...(env.IWSDK_CLOCK_CHAOS ? ['--expose-gc'] : []),
      ],
      serialization: 'advanced',
      // fd 4 is the control pipe the child's watchdog reads (`cancel`), even while page code spins.
      stdio: ['ignore', 'inherit', 'pipe', 'ipc', 'pipe'],
      env,
      // Windows opens a console window for the child otherwise. fork() passes it on; its types leave it out.
      ...{ windowsHide: true },
    });
    const channel = new RuntimeChannel(child);
    const abort = () => child.kill('SIGKILL');
    options.signal?.addEventListener('abort', abort, { once: true });
    const {
      signal: _signal,
      env: _env,
      startupTimeoutMs,
      native,
      ...init
    } = options;
    try {
      const info = (await channel.request(
        'init',
        {
          ...init,
          native,
          protocolVersion: RUNTIME_PROTOCOL_VERSION,
          clock: { ...init.clock, controlPipe: true },
        },
        startupTimeoutMs ?? init.clock.bootBudget.wallMs + 60_000,
      )) as RuntimeInitResult;
      return new NodeRuntimeProcess(channel, info);
    } catch (error) {
      child.kill('SIGKILL');
      // Its stderr (a watchdog stall marker) is complete once it has exited.
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 2_000);
        channel.onExit(() => {
          clearTimeout(timer);
          resolve();
        });
      });
      const message = error instanceof Error ? error.message : String(error);
      // Lines that only repeat the error (the addon also logs it: "[iwn-gl] error: <message>") are dropped.
      const tail = withoutInspectorBanner(channel.stderrTail)
        .split('\n')
        .filter((line) => {
          const text = line.trim();
          if (MARKER.test(text)) {
            return false;
          }
          const body = text.replace(/^\[[\w-]+\]\s*(error|warn):\s*/, '');
          return !(body && message.includes(body));
        })
        .join('\n')
        .trim();
      throw Object.assign(
        new Error(
          `The Node runtime failed to start: ${message}${tail ? `\n${tail}` : ''}`,
        ),
        {
          code:
            error instanceof RuntimeRequestError
              ? error.code
              : 'runtime_start_failed',
          // Agent time: the watchdog stopped the boot (page code that never returned), with the stack.
          ...(channel.lastStall ? { stall: channel.lastStall } : {}),
        },
      );
    } finally {
      options.signal?.removeEventListener('abort', abort);
    }
  }

  get pid(): number | undefined {
    return this.channel.child.pid;
  }

  /** Agent time: the last `stalled` marker the watchdog wrote (a kill without one is a crash). */
  get stallMarker(): { stack: string; frame: number } | null {
    const marker = this.channel.lastStall;
    return marker && marker.kind === 'stalled'
      ? { stack: marker.stack, frame: marker.frame }
      : null;
  }

  get isClosed(): boolean {
    return this.channel.exited !== null || this.closing;
  }

  /** The number of the last advance sent (agent time); cancels name it. */
  private advanceSeq = 0;

  request<M extends RuntimeMethod>(
    method: M,
    params: RuntimeMethods[M]['params'],
    /** No timeout by default: a hang is the watchdog's (and the session's backstop's). */
    timeoutMs?: number,
    /** The child acknowledged the request: it started handling it (see {@link RuntimeChannel.request}). */
    onDelivered?: () => void,
  ): Promise<RuntimeMethods[M]['result']> {
    if (method === 'clockAdvance') {
      params = { ...(params as object), cancelSeq: ++this.advanceSeq } as never;
    } else if (method === 'clockCancel') {
      params = { ...(params as object), seq: this.advanceSeq } as never;
    }
    return this.channel.request(
      method,
      params,
      timeoutMs,
      onDelivered,
    ) as Promise<RuntimeMethods[M]['result']>;
  }

  /**
   * Subscribes to an event. Events the child sent before the first subscriber of that name (boot-time logs,
   * errors, workers: the page loads during launch) are delivered to it first, in order.
   */
  on<E extends RuntimeEventName>(event: E, handler: EventHandler<E>): void {
    this.channel.subscribe(event, handler as (data: unknown) => void);
  }

  onExit(handler: (exit: NodeRuntimeExit) => void): void {
    this.channel.onExit((exit) => handler({ ...exit, expected: this.closing }));
  }

  /**
   * Agent time: watchdog markers from the child's stderr (`stalled {json}`, `paused`, `resumed`), as they arrive.
   * Marker lines are not echoed.
   */
  onMarker(handler: (marker: RuntimeMarker) => void): void {
    this.channel.events.on('__marker', handler);
  }

  /**
   * The child can no longer be reached: its IPC channel closed (that comes before `exit`, by tens of ms) or it exited.
   * Called once, at once if that has happened already.
   */
  onClosed(handler: () => void): void {
    if (this.channel.disconnected) {
      handler();
    } else {
      this.channel.events.once('__closed', handler);
    }
  }

  /** Agent time: asks the watchdog to stop the main thread now, with its stack (a hang no watchdog entry covers). */
  stall(): boolean {
    return this.writeControl('stall');
  }

  /** Agent time: asks the child's watchdog to cancel the running advance (works while page code spins). */
  cancel(): boolean {
    return this.writeControl(`cancel ${this.advanceSeq}`);
  }

  private writeControl(line: string): boolean {
    const pipe = this.channel.child.stdio[4] as NodeJS.WritableStream | null;
    if (!pipe || this.channel.exited) {
      return false;
    }
    try {
      pipe.write(`${line}\n`);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * After the child exited on its own: how (signal or exit code) and the stderr line that says why (an
   * out-of-memory abort, say), for a `crashed` report's `stop.detail`. Null while it runs. Waits up to `waitMs`
   * for the rest of stderr, which can arrive after the exit.
   */
  async crashDetail(waitMs = 1000): Promise<string | null> {
    const exit = this.channel.exited;
    if (!exit) {
      return null;
    }
    const stderr = this.channel.child.stderr;
    if (stderr && !stderr.readableEnded && !stderr.destroyed) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, waitMs);
        const done = () => {
          clearTimeout(timer);
          resolve();
        };
        stderr.once('end', done);
        stderr.once('close', done);
      });
    }
    return describeExit(exit.code, exit.signal, this.channel.stderrTail);
  }

  /** Kills the child at once (a stall the watchdog could not end, a relaunch after a timeout). */
  kill(): void {
    this.closing = true;
    this.channel.child.kill('SIGKILL');
  }

  /**
   * Asks the child to shut down, then kills it if it has not exited after `graceMs`. Agent time: resolves with the
   * page's sessionStorage, which the child hands back before exiting (null if it couldn't).
   */
  async close(graceMs = 3000): Promise<Array<[string, string]> | null> {
    if (this.channel.exited) {
      return null;
    }
    this.closing = true;
    const done = new Promise<void>((resolve) =>
      this.channel.onExit(() => resolve()),
    );
    let store: Array<[string, string]> | null = null;
    this.request('shutdown', undefined, graceMs)
      .then((result) => {
        store = result?.sessionStore ?? null;
      })
      .catch(() => {});
    const timer = setTimeout(() => this.channel.child.kill('SIGKILL'), graceMs);
    await done;
    clearTimeout(timer);
    return store;
  }
}

/** A watchdog marker line from an agent-time child. */
export type RuntimeMarker =
  | { kind: 'stalled'; stack: string; ranMs: number; frame: number }
  /** The main thread has been inside page code for `ranMs` while computing `frame` (every second of a long entry). */
  | { kind: 'busy'; frame: number; ranMs: number }
  | { kind: 'paused' }
  | { kind: 'resumed' };

const MARKER = /^iwsdk-watchdog: (stalled|busy|paused|resumed)(?: (.*))?$/;

/** Parses a marker line (exported for tests). @internal */
export function parseMarker(line: string): RuntimeMarker | null {
  const m = MARKER.exec(line.trim());
  if (!m) {
    return null;
  }
  if (m[1] === 'stalled') {
    try {
      const record = JSON.parse(m[2] ?? '{}') as {
        stack?: string;
        ranMs?: number;
        frame?: number;
      };
      return {
        kind: 'stalled',
        stack: String(record.stack ?? ''),
        ranMs: Number(record.ranMs ?? 0),
        frame: Number(record.frame ?? 0),
      };
    } catch {
      return { kind: 'stalled', stack: '', ranMs: 0, frame: 0 };
    }
  }
  if (m[1] === 'busy') {
    try {
      const record = JSON.parse(m[2] ?? '{}') as {
        frame?: number;
        ranMs?: number;
      };
      return {
        kind: 'busy',
        frame: Number(record.frame ?? 0),
        ranMs: Number(record.ranMs ?? 0),
      };
    } catch {
      return { kind: 'busy', frame: 0, ranMs: 0 };
    }
  }
  return { kind: m[1] as 'paused' | 'resumed' };
}

/** Windows exception codes a crashed child exits with (the analogue of a POSIX signal). */
const WINDOWS_CRASH_CODES: Record<number, string> = {
  0xc0000005: 'access violation',
  0xc000001d: 'illegal instruction',
  0xc0000094: 'integer divide by zero',
  0xc00000fd: 'stack overflow',
  0xc0000409: 'fast fail / abort',
  0xc0000374: 'heap corruption',
};

/** Lines of a crash's stderr that say why (preferred over the native stack trace that follows them). */
const CRASH_LINE =
  /FATAL ERROR|out of memory|Segmentation fault|Aborted|Assertion failed|Check failed|Fatal error|Error:/i;

/**
 * A crash's one-line summary: the exit signal or code, and the stderr tail's telling line (the last one that names
 * an error, else the last line). @internal
 */
export function describeExit(
  code: number | null,
  signal: NodeJS.Signals | null,
  stderr: string,
): string {
  const how = signal
    ? `signal ${signal}`
    : code != null && code >= 0xc0000000
      ? `exit code 0x${code.toString(16).toUpperCase()}${WINDOWS_CRASH_CODES[code] ? ` (${WINDOWS_CRASH_CODES[code]})` : ''}`
      : `exit code ${code}`;
  const lines = withoutInspectorBanner(stderr)
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !MARKER.test(line));
  const line =
    [...lines].reverse().find((l) => CRASH_LINE.test(l)) ?? lines.at(-1);
  return `The Node runtime exited (${how})${line ? `: ${line.slice(0, 300)}` : ''}`;
}

/** Node's own inspector banner lines (the runtime's inspector endpoint); noise in a crash report. */
const INSPECTOR_BANNER =
  /^(Debugger listening on ws:\/\/.*|For help, see: https:\/\/nodejs\.org\/(?:en\/docs\/inspector|learn\/getting-started\/debugging)|Debugger attached\.|Debugger ending on ws:\/\/.*|Waiting for the debugger to disconnect\.\.\.)$/;

/** A stderr tail without Node's inspector banner lines. @internal */
export function withoutInspectorBanner(text: string): string {
  return text
    .split('\n')
    .filter((line) => !INSPECTOR_BANNER.test(line.trim()))
    .join('\n');
}

/**
 * The child's IPC channel: request/response matching, events, stderr tail and exit.
 * @internal Exported for unit tests (driven by a fake child); use {@link NodeRuntimeProcess}.
 */
export class RuntimeChannel {
  readonly events = new EventEmitter();
  stderrTail = '';
  exited: Omit<NodeRuntimeExit, 'expected'> | null = null;
  private readonly pending = new Map<number, PendingRequest>();
  private seq = 0;
  private readonly early: Array<{ event: RuntimeEventName; data: unknown }> =
    [];
  private readonly subscribed = new Set<RuntimeEventName>();

  private lineBuffer = '';
  /** The last stall marker the watchdog wrote (a SIGKILL without one is a crash). */
  lastStall: RuntimeMarker | null = null;
  /** The IPC channel closed (it does before `exit`): requests are refused. */
  disconnected = false;

  constructor(readonly child: ChildProcess) {
    // A child killed with bytes it never read on a pipe (a `stall` or `cancel` on fd 4 to a stopped or hung child)
    // resets that pipe: the error is the child's death, already reported by `disconnect`/`exit`, never the dev
    // server's (an unhandled stream error would crash it).
    for (const stream of child.stdio ?? []) {
      (stream as NodeJS.EventEmitter | null)?.on?.('error', () => {});
    }
    child.stderr?.on('data', (chunk: Buffer) => {
      this.stderrTail = (this.stderrTail + chunk.toString()).slice(
        -STDERR_TAIL,
      );
      // Line-scan for watchdog markers; everything else is echoed as it was.
      this.lineBuffer += chunk.toString();
      let newline: number;
      let echo = '';
      while ((newline = this.lineBuffer.indexOf('\n')) >= 0) {
        const line = this.lineBuffer.slice(0, newline + 1);
        this.lineBuffer = this.lineBuffer.slice(newline + 1);
        const marker = parseMarker(line);
        if (marker) {
          if (marker.kind === 'stalled') {
            this.lastStall = marker;
          }
          this.events.emit('__marker', marker);
        } else {
          echo += line;
        }
      }
      if (echo) {
        process.stderr.write(echo);
      }
    });
    child.on('message', (message: ChildMessage) => {
      if (message.kind === 'ack') {
        const waiter = this.pending.get(message.id);
        if (waiter && !waiter.delivered) {
          waiter.delivered = true;
          waiter.onDelivered?.();
        }
      } else if (message.kind === 'response') {
        const waiter = this.pending.get(message.id);
        if (!waiter) {
          return;
        }
        this.pending.delete(message.id);
        // A reply is proof of delivery too (the ack comes first; this only covers a child that sends none).
        if (!waiter.delivered) {
          waiter.delivered = true;
          waiter.onDelivered?.();
        }
        if (message.ok) {
          waiter.resolve(message.result);
        } else {
          waiter.reject(new RuntimeRequestError(message.error));
        }
      } else if (message.kind === 'event') {
        if (
          this.events.listenerCount(message.event) === 0 &&
          !this.subscribed.has(message.event)
        ) {
          this.early.push(message);
          if (this.early.length > EARLY_EVENT_LIMIT) {
            this.early.shift();
          }
        } else {
          this.events.emit(message.event, message.data);
        }
      }
    });
    // The IPC channel closes before `exit` (the child's shutdown flushes storage and joins threads first): from then
    // on nothing can be sent, and requests still waiting can't be answered.
    const channelClosed = (why: string) => {
      if (this.disconnected) {
        return;
      }
      this.disconnected = true;
      // The page is lost from now on: said before the waiting requests are rejected, so whoever owns the child acts on
      // the loss before it handles their failures.
      this.events.emit('__closed');
      rejectPending(
        this.pending,
        `The Node runtime's IPC channel closed (${why}) before answering.`,
      );
    };
    child.on('disconnect', () => channelClosed('disconnect'));
    child.on('error', (error) =>
      channelClosed(error instanceof Error ? error.message : String(error)),
    );
    child.on('exit', (code, signal) => {
      if (!this.disconnected) {
        this.disconnected = true;
        this.events.emit('__closed');
      }
      this.exited = {
        code,
        signal,
        stderr: withoutInspectorBanner(this.stderrTail),
      };
      rejectPending(
        this.pending,
        `The Node runtime exited (${signal ?? `code ${code}`}) before answering.`,
      );
      this.events.emit('__exit', this.exited);
    });
  }

  /**
   * Sends one request. `onDelivered` runs when the child acknowledges it (it started handling it); a request the
   * channel loses before that rejects with `sent: false`, like one that was never written.
   */
  request(
    method: RuntimeMethod,
    params: unknown,
    timeoutMs?: number,
    onDelivered?: () => void,
  ): Promise<unknown> {
    if (this.exited) {
      return Promise.reject(
        Object.assign(new Error('The Node runtime has exited.'), {
          code: 'runtime_exited',
          sent: false,
        }),
      );
    }
    if (this.disconnected) {
      return Promise.reject(
        Object.assign(
          new Error('The Node runtime has exited (its IPC channel closed).'),
          { code: 'runtime_exited', sent: false },
        ),
      );
    }
    return sendRequest(
      this.child,
      this.pending,
      ++this.seq,
      method,
      params,
      timeoutMs,
      onDelivered,
    );
  }

  onExit(handler: (exit: Omit<NodeRuntimeExit, 'expected'>) => void): void {
    if (this.exited) {
      handler(this.exited);
    } else {
      this.events.once('__exit', handler);
    }
  }

  subscribe(event: RuntimeEventName, handler: (data: unknown) => void): void {
    this.events.on(event, handler);
    if (this.subscribed.has(event)) {
      return;
    }
    this.subscribed.add(event);
    for (let i = 0; i < this.early.length; ) {
      const message = this.early[i]!;
      if (message.event === event) {
        this.early.splice(i, 1);
        handler(message.data);
      } else {
        i++;
      }
    }
  }
}

interface PendingRequest {
  resolve(v: unknown): void;
  reject(e: Error): void;
  /** The child acknowledged it: it started handling it. */
  delivered: boolean;
  onDelivered?: () => void;
}

/** The channel is gone: a request the child never acknowledged never ran (`sent: false`); the others may have. */
function rejectPending(
  pending: Map<number, PendingRequest>,
  message: string,
): void {
  for (const waiter of pending.values()) {
    waiter.reject(
      Object.assign(
        new Error(message),
        waiter.delivered
          ? { code: 'runtime_exited' }
          : { code: 'runtime_exited', sent: false },
      ),
    );
  }
  pending.clear();
}

function sendRequest(
  child: ChildProcess,
  pending: Map<number, PendingRequest>,
  id: number,
  method: RuntimeMethod,
  params: unknown,
  timeoutMs: number | undefined,
  onDelivered: (() => void) | undefined,
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const timer =
      timeoutMs === undefined
        ? undefined
        : setTimeout(() => {
            if (!pending.delete(id)) {
              return;
            }
            reject(
              Object.assign(
                new Error(
                  `Node runtime request ${method} timed out after ${timeoutMs} ms`,
                ),
                { code: 'timeout' },
              ),
            );
          }, timeoutMs);
    pending.set(id, {
      delivered: false,
      onDelivered,
      resolve: (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      reject: (e) => {
        clearTimeout(timer);
        reject(e);
      },
    });
    const request: RuntimeRequest = {
      kind: 'request',
      id,
      method,
      params: params as never,
    };
    const fail = (error: unknown, closed: boolean) => {
      if (!pending.delete(id)) {
        return;
      }
      clearTimeout(timer);
      const failure = error instanceof Error ? error : new Error(String(error));
      // Only a channel that closed means the runtime is gone; a synchronous throw is the request's own problem (its
      // params didn't serialize) and keeps its message.
      // Either way it never reached the child.
      reject(
        Object.assign(
          failure,
          closed ? { code: 'runtime_exited', sent: false } : { sent: false },
        ),
      );
    };
    try {
      // With a callback a send on a channel that has just closed reports to it, instead of emitting an `error`
      // event on the ChildProcess that nothing may be listening to (an uncaught ERR_IPC_CHANNEL_CLOSED).
      child.send(request, (error) => {
        if (error) {
          fail(error, true);
        }
      });
    } catch (error) {
      fail(error, false);
    }
  });
}
