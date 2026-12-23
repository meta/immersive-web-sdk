/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Test doubles for the Node runtime session: a fake agent-time child (the parts of `NodeRuntimeProcess` that
 * `NodeSession` uses: requests, pushed facts and events, markers, exit) and a session wired to a temp workspace that
 * launches them. No real child process.
 */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { vi } from 'vitest';
import {
  NodeSession,
  type AgentClockInit,
  type ClockAdvanceRequest,
  type ClockChildStatus,
  type ClockSegmentResult,
  type NodeSessionOptions,
  type PageCommandReply,
  type SessionChild,
  type SessionIO,
} from '../src/index.js';
import { OPERATIONS } from './operations-fixture.js';

export const SETUP =
  '--ai-mode agent --runtime node --clock agent --boot ready --screenshot-width 800 --screenshot-height 800';
export const DEVICE = 'metaQuest3';
export const VERSIONS = '@iwsdk/core 1.2.0, iwer 2.10.0, @iwsdk/cli 1.2.0';
export const APP_URL = 'http://127.0.0.1:5173/';

/** A segment result with every field, overridable. */
export function segment(
  overrides: Partial<ClockSegmentResult> & {
    stop?: Partial<ClockSegmentResult['stop']>;
  } = {},
): ClockSegmentResult {
  const { stop, ...rest } = overrides;
  return {
    from: { frame: 0, timeMs: 0 },
    to: { frame: 31, timeMs: 516.7 },
    frameRateHz: 60,
    ready: true,
    errors: [],
    logs: { counts: {}, entries: [] },
    inputs: [],
    pendingInputs: [],
    trace: [],
    ecs: null,
    capture: { files: [], width: 800, height: 800 },
    digest: 'd1g35700',
    cost: {
      wallMs: 12,
      frames: 31,
      drawnFrames: 1,
      framesPerWallSecond: 2583,
      maxFrameWallMs: 3,
      settleWaitMs: 0,
      deliveries: 4,
      workerRounds: 0,
    },
    notes: [],
    codeChanged: null,
    ...rest,
    stop: {
      reason: 'condition',
      frame: rest.to?.frame ?? 31,
      ...stop,
    } as ClockSegmentResult['stop'],
  };
}

let nextPid = 7000;

type Marker =
  | { kind: 'stalled'; stack: string; ranMs: number; frame: number }
  | { kind: 'busy'; frame: number; ranMs: number }
  | { kind: 'paused' }
  | { kind: 'resumed' };

/**
 * One agent-time child. `info.clock` is its boot segment. `clockAdvance` answers from `advance`, page commands from
 * `command`. Like the real child it acknowledges each request before handling it (`onDelivered`) and pushes
 * `clockFacts` before each reply. A child that dies keeps its channel open for `closeLagMs` (as a SIGKILLed process
 * does while the kernel tears it down): requests sent then are accepted but never read. When the channel closes,
 * what is pending is rejected (`runtime_exited`; `sent: false` if it was never acknowledged), and the exit follows
 * `exitLagMs` later. A stopped child (`stop()`, SIGSTOP) reads nothing and answers nothing until it is killed.
 */
export class FakeChild implements SessionChild {
  readonly pid = nextPid++;
  readonly info: SessionChild['info'];
  readonly requests: Array<{ method: string; params: unknown }> = [];
  /** The requests it acknowledged (started handling), in order. */
  readonly delivered: Array<{ method: string; params: unknown }> = [];
  stallMarker: { stack: string; frame: number } | null = null;
  frame: number;
  timeMs: number;
  sessionStore: Array<[string, string]> = [];
  advance: (
    request: ClockAdvanceRequest,
  ) => ClockSegmentResult | Promise<ClockSegmentResult> = (request) =>
    segment({
      from: { frame: this.frame, timeMs: this.timeMs },
      to: { frame: this.frame + 60, timeMs: this.timeMs + 1000 },
      stop: {
        reason: request.until.length ? 'condition' : 'duration',
        frame: this.frame + 60,
      },
    });
  command: (
    method: string,
    params: Record<string, unknown>,
  ) => PageCommandReply | Promise<PageCommandReply> = () => ({ result: {} });
  /** What `evaluate` answers (a `browser run` call's page code). */
  evaluate: (params: { functionSource: string; arg?: unknown }) => unknown =
    () => 0;
  /** Pushes facts (false: a hung child sends nothing). */
  pushes = true;
  /** Its XR facts and queued inputs (pushed with every reply). */
  xr: ClockChildStatus['xr'] = { presenting: false, inputMode: null };
  pendingInputs: ClockChildStatus['pendingInputs'] = [];
  readonly cancel = vi.fn(() => !this.exited);
  readonly kill = vi.fn(() => {
    this.closing = true;
    this.terminate({ code: null, signal: 'SIGKILL' });
  });
  readonly close = vi.fn(async () => {
    if (this.closed) {
      return null;
    }
    this.closing = true;
    this.unread.length = 0;
    this.finish({ code: 0, signal: null });
    return this.sessionStore;
  });
  exitDetail = 'The Node runtime exited (signal SIGKILL)';
  readonly crashDetail = vi.fn(async () =>
    this.exited ? this.exitDetail : null,
  );
  /** Its IPC channel closed: requests are refused (never sent) and pending ones rejected. */
  closed = false;
  /** Its process exited: `exitLagMs` after the channel closed, as a real child's `exit` follows its `disconnect`. */
  exited = false;
  /** ms between the channel closing and the exit (real children: tens of ms). */
  exitLagMs = 5;
  /** ms between a death (kill, crash) and its channel closing (real children: 24-100 ms). */
  closeLagMs = 0;
  /** It was killed or crashed: its channel may still be open, but it reads and answers nothing. */
  dead = false;
  /** SIGSTOPped: it reads and answers nothing (its watchdog is stopped too: `stall` reaches nobody). */
  stopped = false;
  readonly stall = vi.fn(() => !this.exited);
  private readonly closedHandlers: Array<() => void> = [];
  private closing = false;
  private readonly pending = new Map<
    (error: Error) => void,
    { delivered: boolean }
  >();
  /** Requests written while it was stopped: read (acknowledged) by nobody. */
  private readonly unread: Array<() => void> = [];
  private readonly handlers = new Map<string, Array<(data: unknown) => void>>();
  private readonly exitHandlers: Array<Parameters<SessionChild['onExit']>[0]> =
    [];
  private readonly markerHandlers: Array<(marker: Marker) => void> = [];

  constructor(
    readonly init: AgentClockInit,
    readonly url: string,
    readonly storageDir: string,
    boot: ClockSegmentResult,
  ) {
    this.info = {
      protocolVersion: 3,
      pid: this.pid,
      nodeVersion: 'v24.0.0',
      v8Version: '13',
      addon: { path: '/fake/iwn.node', version: '0.0.0', nodeAbi: 137 },
      gl: { renderer: 'fake', version: '', vendor: '' },
      clock: boot,
    };
    this.frame = boot.to.frame;
    this.timeMs = boot.to.timeMs;
  }

  get isClosed(): boolean {
    return this.exited || this.closing;
  }

  facts(): ClockChildStatus {
    return {
      page: this.init.page,
      frame: this.frame,
      timeMs: this.timeMs,
      frameRateHz: 60,
      dateMs: this.init.dateBaseMs + this.timeMs,
      ready: true,
      settling: false,
      xr: { ...this.xr },
      pendingInputs: [...this.pendingInputs],
      held: { keys: [], pointer: [], xr: [] },
      lastCapture: null,
      codeChanged: null,
      advancing: null,
      lastInput: null,
    };
  }

  request(
    method: string,
    params: unknown,
    _timeoutMs?: number,
    onDelivered?: () => void,
  ): Promise<never> {
    this.requests.push({ method, params });
    if (this.closed) {
      return Promise.reject(
        Object.assign(new Error('The Node runtime has exited.'), {
          code: 'runtime_exited',
          sent: false,
        }),
      );
    }
    let answer: () => unknown;
    switch (method) {
      case 'clockAdvance':
        answer = async () => {
          const result = await this.advance(params as ClockAdvanceRequest);
          this.frame = result.to.frame;
          this.timeMs = result.to.timeMs;
          return result;
        };
        break;
      case 'pageCommand': {
        const p = params as { method: string; params: Record<string, unknown> };
        answer = () => this.command(p.method, p.params);
        break;
      }
      case 'clockStatus':
        answer = () => (this.pushes ? this.facts() : new Promise(() => {}));
        break;
      case 'clockCancel':
        answer = () => ({ cancelled: true });
        break;
      case 'evaluate':
        answer = () =>
          this.evaluate(params as { functionSource: string; arg?: unknown });
        break;
      case 'input':
        answer = () => ({ dispatched: 1, targets: [] });
        break;
      case 'capture':
        answer = () => ({
          width: 2,
          height: 2,
          rgba: new Uint8Array(16),
          frame: this.frame,
          page: { generation: 1, url: this.url, title: '', state: 'complete' },
        });
        break;
      default:
        answer = () => {
          throw Object.assign(new Error(`no fake answer for ${method}`), {
            code: 'unknown_method',
          });
        };
    }
    return new Promise((resolve, reject) => {
      const entry = { delivered: false };
      this.pending.set(reject, entry);
      const live = () => !this.closed && !this.dead && !this.stopped;
      const handle = () => {
        if (!live()) {
          return;
        }
        // The ack, then the handler (the real child's order).
        entry.delivered = true;
        this.delivered.push({ method, params });
        onDelivered?.();
        Promise.resolve()
          .then(answer)
          .then(
            (value) => {
              if (live()) {
                this.pending.delete(reject);
                if (this.pushes) {
                  this.emit('clockFacts', this.facts());
                }
                resolve(value as never);
              }
            },
            (error) => {
              if (live()) {
                this.pending.delete(reject);
                reject(error);
              }
            },
          );
      };
      if (this.dead) {
        // Written into a dying child's open channel: never read.
        return;
      }
      if (this.stopped) {
        this.unread.push(handle);
        return;
      }
      queueMicrotask(handle);
    });
  }

  /** SIGSTOP: from now on it reads and answers nothing (until it is killed). */
  stop(): void {
    this.stopped = true;
    this.pushes = false;
  }

  on(event: string, handler: (data: never) => void): void {
    const list = this.handlers.get(event) ?? [];
    list.push(handler as (data: unknown) => void);
    this.handlers.set(event, list);
  }

  emit(event: string, data: unknown): void {
    for (const handler of this.handlers.get(event) ?? []) {
      handler(data);
    }
  }

  onExit(handler: Parameters<SessionChild['onExit']>[0]): void {
    if (this.exited) {
      handler({
        code: null,
        signal: 'SIGKILL',
        expected: this.closing,
        stderr: '',
      });
      return;
    }
    this.exitHandlers.push(handler);
  }

  onClosed(handler: () => void): void {
    if (this.closed) {
      handler();
    } else {
      this.closedHandlers.push(handler);
    }
  }

  onMarker(handler: (marker: Marker) => void): void {
    this.markerHandlers.push(handler);
  }

  marker(marker: Marker): void {
    if (marker.kind === 'stalled') {
      this.stallMarker = { stack: marker.stack, frame: marker.frame };
    }
    for (const handler of this.markerHandlers) {
      handler(marker);
    }
  }

  /** The child dies on its own (the watchdog's kill after its stall marker, a crash). */
  die(options: { marker?: Marker; signal?: NodeJS.Signals } = {}): void {
    if (this.dead || this.closed) {
      return;
    }
    if (options.marker) {
      this.marker(options.marker);
    }
    this.terminate({ code: null, signal: options.signal ?? 'SIGKILL' });
  }

  /** A death: it stops at once; its channel closes `closeLagMs` later. */
  private terminate(exit: {
    code: number | null;
    signal: NodeJS.Signals | null;
  }): void {
    if (this.dead || this.closed) {
      return;
    }
    this.dead = true;
    this.pushes = false;
    this.unread.length = 0;
    if (this.closeLagMs > 0) {
      setTimeout(() => this.finish(exit), this.closeLagMs);
    } else {
      this.finish(exit);
    }
  }

  private finish(exit: { code: number | null; signal: NodeJS.Signals | null }) {
    if (this.closed) {
      return;
    }
    this.dead = true;
    this.closed = true;
    for (const handler of this.closedHandlers) {
      handler();
    }
    for (const [reject, { delivered }] of this.pending) {
      reject(
        Object.assign(
          new Error(
            `The Node runtime's IPC channel closed (disconnect) before answering.`,
          ),
          delivered
            ? { code: 'runtime_exited' }
            : { code: 'runtime_exited', sent: false },
        ),
      );
    }
    this.pending.clear();
    const exited = () => {
      this.exited = true;
      for (const handler of this.exitHandlers) {
        handler({ ...exit, expected: this.closing, stderr: '' });
      }
    };
    if (this.exitLagMs > 0) {
      setTimeout(exited, this.exitLagMs);
    } else {
      exited();
    }
  }
}

export interface SessionHarness {
  root: string;
  session: NodeSession;
  children: FakeChild[];
  /** Boot segments for the next launches, in order; afterwards a ready boot at frame 31. */
  boots: ClockSegmentResult[];
  onLaunch?: (child: FakeChild) => void;
  gate: Promise<void> | null;
  launchError?: (init: AgentClockInit, url: string) => unknown;
  launchDelay?: () => number;
  /** ms between a child's channel closing and its exit (default 5). */
  exitLagMs?: () => number;
  /** ms between a child's death and its channel closing (default 0). */
  closeLagMs?: () => number;
  logs: string[];
  clockRoot: string;
  journal(n?: number): string;
  child(): FakeChild;
  /** Sends a request and resolves with its final reply (progress frames are collected in `progress`). */
  send(
    method: string,
    params?: Record<string, unknown>,
    io?: Partial<SessionIO>,
  ): Promise<Record<string, unknown>>;
  progress: Array<Record<string, unknown>>;
  cleanup(): void;
}

let seq = 0;

/** A session on a temp workspace (not a git checkout) whose launches create {@link FakeChild}ren. */
export function createSessionHarness(
  overrides: Partial<NodeSessionOptions> = {},
): SessionHarness {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'iwsdk-node-session-'));
  const clockRoot = path.join(root, '.iwsdk', 'runtime', 'clock');
  const harness: SessionHarness = {
    root,
    clockRoot,
    children: [],
    boots: [],
    gate: null,
    logs: [],
    progress: [],
    session: null as unknown as NodeSession,
    journal: (n = 1) =>
      fs.readFileSync(path.join(clockRoot, `run-${n}`, 'journal.log'), 'utf8'),
    child: () => harness.children[harness.children.length - 1]!,
    send: (method, params = {}, io = {}) =>
      new Promise((resolve) => {
        const id = `t${++seq}`;
        void harness.session.handle(
          { id, method, params },
          {
            reply: (payload) => {
              if (payload.progress !== undefined) {
                harness.progress.push(payload);
                return;
              }
              io.reply?.(payload);
              resolve(payload);
            },
            ...(io.closed ? { closed: io.closed } : {}),
          },
        );
      }),
    cleanup: () => fs.rmSync(root, { recursive: true, force: true }),
  };
  harness.session = new NodeSession({
    url: APP_URL,
    workspaceRoot: root,
    boot: 'ready',
    seed: 1,
    setup: SETUP,
    device: DEVICE,
    versions: () => VERSIONS,
    operations: OPERATIONS,
    launch: async ({ clock, url, storageDir }) => {
      if (harness.gate) {
        await harness.gate;
      }
      const delay = harness.launchDelay?.() ?? 0;
      if (delay > 0) {
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
      const failure = harness.launchError?.(clock, url);
      if (failure) {
        throw failure;
      }
      const boot = harness.boots.shift();
      const child = new FakeChild(clock, url, storageDir, boot ?? segment());
      child.exitLagMs = harness.exitLagMs?.() ?? 5;
      child.closeLagMs = harness.closeLagMs?.() ?? 0;
      harness.children.push(child);
      harness.onLaunch?.(child);
      return child;
    },
    log: {
      console: () => {},
      pageError: () => {},
      requestFailed: () => {},
      navigation: () => {},
      dialog: () => {},
      popup: () => {},
      runtime: (_level, text) => harness.logs.push(text),
    },
    warn: (text) => harness.logs.push(text),
    ...overrides,
  });
  return harness;
}

/** The journal's lines after the 6 header lines. */
export function body(journal: string): string[] {
  return journal.trimEnd().split('\n').slice(6);
}
