/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * The dev server's side of a Node runtime session: one actor that owns the run and the page's child process.
 *
 * - **One channel**: everything goes to the child over IPC; the child pushes its facts and events, and is never asked
 *   for status. **One owner**: only this class spawns, replaces or kills a child; events of an older child
 *   (generation) are dropped in `checkPage`. "No page" is a state; only `close()` is terminal.
 * - **One mailbox, one operation, one busy rule**: a request that touches the page is an operation, admitted only
 *   when nothing runs (`clock_busy` otherwise), answered once the session is idle again (after its page check). The
 *   child serializes nothing on its own. Reads (status, cancel) never touch the child.
 * - **One failure path**: every page loss (a crash, the watchdog's kill, the session's own kill) is the child's channel
 *   closing; it is in the mailbox before the failed requests are handled, so the page check after the operation
 *   relaunches once before the operation answers. A page that keeps dying with no command between ends as no page.
 * - **Two timers**: the child's watchdog stops page code that never returns (with its stack); the session's backstop
 *   asks it to (then kills) when the child said nothing for `backstopMs` while an operation waited on it.
 * - **Journal on delivery**: a command's line is written when the child acknowledges it (it acks each request before it
 *   runs it; a request written into a dying child's still-open channel is never acked: it answers not_executed and is
 *   not journaled); an advance's when it ends.
 */
import fs from 'node:fs';
import path from 'node:path';
import { encodePng } from '../child/png.js';
import {
  type AgentClockInit,
  type ClockAdvanceRequest,
  type ClockChildStatus,
  type ClockError,
  type ClockNavigationEvent,
  type ClockSegmentResult,
  firstLocation,
  RUN_EPOCH_MS,
} from '../clock-protocol.js';
import type { NodeRuntimeProcess } from '../index.js';
import type {
  CaptureResult,
  ConsoleEvent,
  DialogEvent,
  InputEvent,
  InputResult,
  HotUpdateRequest,
  PageCommandReply,
  PageErrorEvent,
  PopupEvent,
  RequestFailedEvent,
  RuntimeMethod,
  RuntimeMethods,
} from '../protocol.js';
import {
  formatBrowserRun,
  formatCommand,
  formatPageComment,
  formatScriptResult,
  formatUnrecorded,
  isJournaledMethod,
  type JournalOperations,
} from './journal.js';
import {
  advanceJournalLines,
  type AdvanceRequestParams,
  captureText,
  type ClockReport,
  type ContactSheetWriter,
  endsByFrameAt,
  type ExitTable,
  parseAdvanceParams,
  syntheticSegment,
  writeReport,
} from './report.js';
import {
  ClockHostError,
  errorBody,
  notDelivered,
  pageReplaced,
  prepareOutputDir,
  RunStore,
  type RunState,
} from './run.js';

export { ClockHostError, errorBody, prepareOutputDir } from './run.js';
export type { ClockReport, ContactSheetWriter } from './report.js';

/** `--boot ready`: real time across restarts and navigations before ready. */
const BOOT_WALL_BUDGET_MS = 120_000;
const BOOT_APP_BUDGET_MS = 30_000;
/** No word from a child for this long while an operation waits on it: it is killed (above the watchdog's 60 s). */
const DEFAULT_BACKSTOP_MS = 65_000;
/** `clock status.responsive` is false once the current frame has run this long. */
const STALLED_FRAME_MS = 5_000;
/** A page that dies again within this long of its relaunch, this many times in a row with no command between: no page. */
const CRASH_LOOP = { relaunches: 3, windowMs: 30_000 };
/** How long a runtime asked to shut down may take before it is killed (its exit flushes caches and storage). */
const SHUTDOWN_GRACE_MS = 3_000;
/** Heartbeat of long operations (MCP progress, CLI keep-alive). */
const PROGRESS_MS = 5_000;
/** After the backstop asked the watchdog for the stack: how long before it kills the child itself. */
const STALL_GRACE_MS = 5_000;
/** How long before a caller's deadline a request still running is answered (the reply must arrive in time). */
const DEADLINE_MARGIN_MS = 500;

/** The parts of a runtime child (`NodeRuntimeProcess`) the session uses. */
export type SessionChild = Pick<
  NodeRuntimeProcess,
  | 'pid'
  | 'info'
  | 'stallMarker'
  | 'request'
  | 'on'
  | 'onExit'
  | 'onClosed'
  | 'onMarker'
  | 'cancel'
  | 'kill'
  | 'close'
> &
  Partial<Pick<NodeRuntimeProcess, 'crashDetail' | 'stall'>>;

/** One page load's child, as the session asks for it. */
export interface PageLaunch {
  url: string;
  storageDir: string;
  clock: AgentClockInit;
  signal: AbortSignal;
}

/** Where the page's console, errors and runtime events go (the dev server's log buffer, `browser logs`). */
export interface SessionLog {
  console(event: ConsoleEvent): void;
  pageError(event: PageErrorEvent, url: string): void;
  requestFailed(event: RequestFailedEvent, url: string): void;
  navigation(url: string, text: string): void;
  dialog(event: DialogEvent, url: string): void;
  popup(event: PopupEvent): void;
  runtime(level: 'warn' | 'error', text: string, url?: string): void;
}

/** The current page, as a host page command (snapshot, interact, screenshot: the dev server's code) uses it. */
export interface SessionPage {
  /** The page number in the run (a page command's refs are valid on this page only). */
  readonly page: number;
  readonly url: string;
  /** Page code at the boundary (settled): `page.evaluate(fn, arg)` semantics; a string is a function's source. */
  evaluate<R, A = undefined>(
    fn: ((arg: A) => R | Promise<R>) | string,
    arg?: A,
  ): Promise<R>;
  /** A read with no side effects (no settle). */
  read<R, A = undefined>(fn: (arg: A) => R, arg?: A): Promise<R>;
  input(events: InputEvent[]): Promise<InputResult>;
  /** The image of the frame the page is frozen at, drawn again when the last one is older. */
  capture(): Promise<CaptureResult>;
  /** Whether a navigation the last step started was reported (the page is going away). */
  replaced(): Promise<boolean>;
  /**
   * A journal line for `method` (a step of a batch), written when the next page call (`input`/`evaluate`) reaches
   * the page: a step whose call never got there journals nothing.
   */
  journal(method: string, params: Record<string, unknown>): void;
  /** The last journaled step failed on the page: its result line (nothing if its line was never written). */
  journalFailure(error: string): void;
}

/** A page command the dev server implements on top of the page (`browser_snapshot`, `browser_interact`, `screenshot`). */
export type HostPageCommand = (
  page: SessionPage,
  params: Record<string, unknown>,
) => Promise<unknown>;

export interface NodeSessionOptions {
  url: string;
  workspaceRoot: string;
  boot: 'ready' | 'none';
  seed: number;
  /** The `dev up` flags of this session, defaults filled in (the journal's `# setup:`). */
  setup: string;
  /** The app's `iwer.device` setting (the journal's `# device:`). */
  device: string;
  /** Versions for the journal header. */
  versions(): string;
  /** The CLI's operations (`RUNTIME_OPERATIONS`): journal lines are written in CLI words. */
  operations: JournalOperations;
  /** Starts one page load's child (`NodeRuntimeProcess.launch`; a fake in tests). */
  launch(request: PageLaunch): Promise<SessionChild>;
  log: SessionLog;
  hostCommands?: Record<string, HostPageCommand>;
  contactSheet?: ContactSheetWriter;
  /**
   * The HTTP cache's scope (Vite's dependency optimizer hash): entries cached under another scope are not served, so
   * a re-optimization never meets modules that import its deleted chunks.
   */
  httpCacheScope?(): string | undefined;
  /** The described state changed (`dev status` republishes it). */
  onChange?(): void;
  /** Diagnostics for the dev server's console. */
  warn?(text: string): void;
  backstopMs?: number;
  /** After the backstop asked the watchdog for a stall, how long before the kill (default 5 s). */
  stallGraceMs?: number;
  crashLoop?: { relaunches: number; windowMs: number };
  bootBudget?: { appMs: number; wallMs: number };
  /** Advance exit codes (report, journal, `data.exit`): `classic` (default) or `v2` (the node-agent profile). */
  exitTable?: ExitTable;
}

/** How long `xr enter` (and a re-entry after a reload) may run frames until the session presents. */
const XR_ENTER_LENGTH = '2s';

/** A client request, as the dev server's WebSocket handler received it (credential already checked). */
export interface SessionRequest {
  id: string;
  method: string;
  /**
   * The caller's absolute deadline (ms since the epoch), when it has one: a request still running then is answered
   * `clock_still_running` (applied) and keeps running; the session stays busy until it returns or the watchdog stops
   * its page. Long operations (advance, reload) are heartbeat-timed and carry none.
   */
  deadline?: number;
  params?: Record<string, unknown>;
}

/** How a request is answered: every payload (`{id, result}`, `{id, error}`, `{id, progress}`) goes through `reply`. */
export interface SessionIO {
  reply(payload: Record<string, unknown>): void;
  /** Aborted when the caller's connection closes (a `browser run` lease ends with it). */
  closed?: AbortSignal;
}

interface Operation {
  kind: 'boot' | 'advance' | 'reload' | 'command' | 'lease';
  /** What `clock_busy` names. */
  method: string;
  run(): Promise<Record<string, unknown>>;
  resolve(body: Record<string, unknown>): void;
  reject(error: unknown): void;
}

interface Child {
  gen: number;
  proc: SessionChild;
  url: string;
  /** Pushed facts (`clockFacts`), first from the boot segment. */
  facts: ClockChildStatus;
  /** When it last sent anything (Date.now()): a reply, an event, a marker. */
  heardAt: number;
  /** Requests in flight to it. */
  waiting: number;
  /** The watchdog's `busy` marker while the main thread is in page code. */
  busy: { frame: number; ranMs: number; at: number } | null;
  /** The planned end (app ms) of the advance running on it: a page lost inside it counts up to there. */
  advanceEndMs: number | null;
  /** It can't be reached any more (its IPC channel closed, before its `exit` by tens of ms): the page is lost. */
  lost: boolean;
  /** Resolves at its process exit. */
  exited: Promise<void>;
  /** When the backstop asked its watchdog for the stack (`stall`), if it did. */
  stallAskedAt: number;
  /** How it ended, once it has. */
  exit: {
    reason: string;
    stall: { stack: string; frame: number } | null;
  } | null;
  /** Why the session killed it (a stall the child reported, the backstop), if it did. */
  killedFor: string | null;
}

type MailboxEvent =
  | { kind: 'op'; op: Operation }
  | { kind: 'exited'; gen: number }
  | { kind: 'navigated'; gen: number; event: ClockNavigationEvent };

interface Lease {
  id: string;
  script: { path: string; sha256: string } | null;
  /** The script's line is written when its first call reaches the page (or at release if it started). */
  journaled: boolean;
  gen: number;
  end(outcome: { ok: boolean; started: boolean; error?: string }): void;
}

interface RequestContext {
  progress(payload: Record<string, unknown>): void;
  /** The request's final answer, before its operation ends (a lease's grant). */
  answer(body: Record<string, unknown>): void;
  closed?: AbortSignal;
}

const LEASE_LOST =
  'the runner ended without releasing its lease (its --timeout ran out, or it was stopped); the outcome is unknown';
const RUNTIME_LOST =
  "This agent-time session's runtime has shut down (dev down or a server restart).";

/** What entering XR did (`xr enter`, a re-entry after a reload). */
interface XrEntry {
  reply: PageCommandReply | null;
  presenting: boolean;
  frames?: number;
  error?: string;
  errors: Array<{ name: string; message: string; stack: string }>;
}

/** The strings of a list param (`changed`, `because`). */
function strings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((v): v is string => typeof v === 'string')
    : [];
}

/** `expectedTab` and `runtimeTarget` select a Chromium page; they never reach a Node page. */
function withoutTargeting(
  params: Record<string, unknown>,
): Record<string, unknown> {
  const { expectedTab: _t, runtimeTarget: _r, ...rest } = params;
  return rest;
}

export class NodeSession {
  private readonly o: NodeSessionOptions;
  private readonly runs: RunStore;

  private child: Child | null = null;
  private gen = 0;
  private url: string;
  private readonly mailbox: MailboxEvent[] = [];
  private wake: (() => void) | null = null;
  private running: Operation | null = null;
  /** The page check of an event that arrived while nothing ran. */
  private checking = false;
  /** Requests the child acknowledged (it started running them): a deadline answer says whether this one did. */
  private deliveries = 0;
  private stopped = false;
  private closing: Promise<void> | null = null;
  /** Answers of the requests not answered yet: close() sends them, so nothing answers after it. */
  private readonly open = new Set<(body: Record<string, unknown>) => void>();
  /** Re-evaluated on every change (`runtime_wait`). */
  private readonly waiters = new Set<() => void>();

  /** The page is gone and no load could replace it (a boot that never returned, a crash loop). */
  private noPage: { message: string; stack: string | null } | null = null;
  private startup: ClockReport | null = null;
  private bootReloads = 0;
  /** Relaunches in a row with no client operation between, and when the last one booted. */
  private relaunchStreak = 0;
  private lastRelaunchAt = 0;
  /** Notes for the next advance report (what happened while no advance ran). */
  private pendingNotes: string[] = [];
  /** A page load is under way (Date.now() of its start; 0: none). */
  private loadingSince = 0;
  private advancing: {
    since: number;
    wallBudgetMs: number;
    endsByFrame: number;
  } | null = null;
  private lease: Lease | null = null;
  /** Bumped on every described change (`runtime_wait`). */
  revision = 0;
  private readonly launching = new Set<AbortController>();
  private readonly backstopMs: number;
  private readonly stallGraceMs: number;
  private readonly crashLoop: { relaunches: number; windowMs: number };
  /** Page errors collected while XR is entered (re-entry failures are reported with them). */
  private pageErrors: PageErrorEvent[] | null = null;
  /** The last re-entry after a reload that failed, on that page: `xr_not_presenting` carries its errors. */
  private xrFailure: { page: number; errors: unknown[] } | null = null;

  constructor(options: NodeSessionOptions) {
    this.o = options;
    this.url = options.url;
    this.backstopMs = options.backstopMs ?? DEFAULT_BACKSTOP_MS;
    this.stallGraceMs = options.stallGraceMs ?? STALL_GRACE_MS;
    this.crashLoop = options.crashLoop ?? CRASH_LOOP;
    this.runs = new RunStore({
      workspaceRoot: options.workspaceRoot,
      setup: options.setup,
      device: options.device,
      versions: options.versions,
    });
    void this.loop();
  }

  // --- public surface -----------------------------------------------------------------------------------------

  /** Starts run 1 (or the next) and boots its first page; resolves with the startup report. */
  async start(): Promise<ClockReport> {
    const body = await this.enqueue({
      kind: 'boot',
      method: 'dev up',
      run: async () => {
        try {
          this.runs.newRun(this.o.seed);
          this.runs.pruneRuns();
        } catch (error) {
          this.noPage = {
            message: `The session's files could not be prepared (${error instanceof Error ? error.message : String(error)}). There is no page; fix the cause, then restart the dev server.`,
            stack: null,
          };
          throw error;
        }
        this.url = this.o.url;
        this.startup = await this.loadPage(this.url, this.o.boot, null);
        return { result: this.startup };
      },
    });
    return body.result as ClockReport;
  }

  get startupReport(): ClockReport | null {
    return this.startup;
  }

  /** The live child (tests). */
  get current(): SessionChild | null {
    return this.child?.proc ?? null;
  }

  /** Children alive or starting (at most one outside the instant of a handover). */
  get childCount(): number {
    return (this.child && !this.child.exit ? 1 : 0) + this.launching.size;
  }

  get busy(): boolean {
    return this.running != null || this.checking || this.mailbox.length > 0;
  }

  /** What `dev status` shows of the session (`session.browser.{runtime,clock}` are built from it). */
  describe() {
    const info = this.child?.proc.info;
    return {
      state: (this.stopped
        ? 'stopped'
        : this.noPage
          ? 'no_page'
          : !this.startup || this.loadingSince > 0
            ? 'booting'
            : 'running') as 'booting' | 'running' | 'no_page' | 'stopped',
      run: this.runs.run?.run ?? 0,
      page: this.runs.run?.page ?? 0,
      revision: this.revision,
      commandReady:
        !this.stopped &&
        !this.noPage &&
        this.startup != null &&
        this.loadingSince === 0 &&
        this.child?.lost === false &&
        this.child.facts.ready,
      startup: this.startup,
      noPage: this.noPage,
      child:
        info && this.child
          ? {
              pid: this.child.proc.pid ?? null,
              renderer: info.gl.renderer,
              nodeVersion: info.nodeVersion,
              addon: { path: info.addon.path, version: info.addon.version },
            }
          : null,
    };
  }

  /** Waits until `revision` passes `after`, `timeoutMs` or the signal (`runtime_wait`). */
  wait(after: number, timeoutMs: number, signal?: AbortSignal): Promise<void> {
    return this.waitUntil(() => this.revision > after, timeoutMs, signal);
  }

  /**
   * Handles one client request and answers it exactly once. Reads answer at once from the session's own state;
   * everything that touches the page is an operation. Resolves once the request has been answered and its operation
   * has ended.
   */
  async handle(request: SessionRequest, io: SessionIO): Promise<void> {
    let done = false;
    const answer = (body: Record<string, unknown>) => {
      if (!done) {
        done = true;
        this.open.delete(answer);
        io.reply({ id: request.id, ...body });
      }
    };
    this.open.add(answer);
    // The caller's deadline is not a kill signal: a request past it is answered, and keeps running.
    const deliveredBefore = this.deliveries;
    const deadline =
      typeof request.deadline === 'number' && Number.isFinite(request.deadline)
        ? setTimeout(
            () =>
              answer(
                errorBody(
                  this.deliveries > deliveredBefore
                    ? new ClockHostError(
                        'clock_still_running',
                        `${request.method} is still running on the page (its page code had not returned by your deadline). It reached the app and is journaled: don't retry it. Other commands answer clock_busy until it returns, or until the watchdog stops the page code and the page is relaunched in the same run (\`iwsdk clock status\` shows it).`,
                        { outcome: 'applied', retryable: false },
                      )
                    : new ClockHostError(
                        'clock_still_running',
                        `${request.method} has not reached the page by your deadline (the page is not reading: it may be stuck or stopped). It runs if the page reads it, and not at all if the page is lost first: don't retry it. Other commands answer clock_busy until then, or until the watchdog relaunches the page (\`iwsdk clock status\` shows it).`,
                        { outcome: 'outcome_unknown', retryable: false },
                      ),
                ),
              ),
            Math.max(0, request.deadline - Date.now() - DEADLINE_MARGIN_MS),
          )
        : null;
    try {
      answer(
        await this.dispatch(request, {
          progress: (progress) =>
            !done && io.reply({ id: request.id, progress }),
          answer,
          closed: io.closed,
        }),
      );
    } catch (error) {
      answer(errorBody(error));
    } finally {
      if (deadline) {
        clearTimeout(deadline);
      }
      this.open.delete(answer);
    }
  }

  /** dev down / server close: refuses everything from now on, answers what waits, ends the child. Idempotent. */
  close(): Promise<void> {
    this.closing ??= this.closeNow();
    return this.closing;
  }

  // --- requests -------------------------------------------------------------------------------------------------

  private async dispatch(
    req: SessionRequest,
    ctx: RequestContext,
  ): Promise<Record<string, unknown>> {
    switch (req.method) {
      case 'clock_status':
        return { result: this.status() };
      case 'clock_cancel':
        return { result: this.cancel() };
      case '__iwsdk_browser_lease_release':
      case '__iwsdk_browser_lease_call':
        return this.leaseMessage(req);
    }
    // The clock's methods are the session's own: any other `clock_*` (a removed one such as clock_replay, a typo, a
    // client of another version) never reaches the page, where it would sit as a queued input nobody answers.
    if (req.method.startsWith('clock_') && req.method !== 'clock_advance') {
      throw new ClockHostError(
        'unknown_method',
        `Unknown method ${req.method}: the clock's methods are clock_status, clock_advance and clock_cancel.`,
      );
    }
    if (this.stopped) {
      throw new ClockHostError('clock_runtime_lost', RUNTIME_LOST);
    }
    if (this.busy) {
      throw new ClockHostError('clock_busy', this.busyMessage(), {
        state: this.state,
      });
    }
    if (
      this.noPage &&
      req.method !== 'reload_page' &&
      req.method !== 'runtime_recover' &&
      req.method !== 'session_sync'
    ) {
      throw new ClockHostError(
        'clock_app_not_ready',
        this.noPage.message,
        this.noPage.stack
          ? { stop: { reason: 'stalled', stack: this.noPage.stack } }
          : undefined,
      );
    }
    const params = withoutTargeting(req.params ?? {});
    const op = (
      kind: Operation['kind'],
      run: () => Promise<Record<string, unknown>>,
    ) => this.enqueue({ kind, method: req.method, run });
    switch (req.method) {
      case 'clock_advance':
        return op('advance', () =>
          this.withProgress(ctx, async () => ({
            result: await this.advanceBody(params),
          })),
        );
      case 'session_sync':
        return op('reload', () =>
          this.withProgress(ctx, () => this.syncBody(params)),
        );
      case 'reload_page':
      case 'runtime_recover':
        return op('reload', () =>
          this.withProgress(ctx, async () => {
            const boot = params.boot === 'none' ? 'none' : 'ready';
            const old = this.liveFacts();
            const report = await this.reloadBody(boot);
            const changedFiles = strings(params.changed);
            return {
              result: {
                reloaded: await this.restore(old, report, changedFiles, boot),
                changedFiles,
                url: this.url,
                commandReady: report.ready === true,
                clock: report,
              },
            };
          }),
        );
      case '__iwsdk_browser_lease':
        return op('lease', () => this.leaseBody(req, ctx));
      default:
        return op('command', () => this.command(req.method, params));
    }
  }

  /** Posts an operation; resolves with its answer once it has run and the session is idle again. */
  private enqueue(
    op: Omit<Operation, 'resolve' | 'reject'>,
  ): Promise<Record<string, unknown>> {
    return new Promise((resolve, reject) =>
      this.post({ kind: 'op', op: { ...op, resolve, reject } }),
    );
  }

  /** Sends progress every 5 s while `run` is pending. */
  private async withProgress<T>(
    ctx: RequestContext,
    run: () => Promise<T>,
  ): Promise<T> {
    const timer = setInterval(() => ctx.progress(this.progress()), PROGRESS_MS);
    try {
      return await run();
    } finally {
      clearInterval(timer);
    }
  }

  // --- the mailbox ------------------------------------------------------------------------------------------------

  /** Queues an event. A page event of a child that is no longer the page (replaced, retired) is dropped here, once. */
  private post(event: MailboxEvent): void {
    if (event.kind !== 'op' && event.gen !== this.child?.gen) {
      return;
    }
    this.mailbox.push(event);
    const wake = this.wake;
    this.wake = null;
    wake?.();
    this.notify();
  }

  /** The one consumer: operations run one at a time, then the page check; a page event while idle is checked too. */
  private async loop(): Promise<void> {
    for (;;) {
      while (this.mailbox.length === 0) {
        await new Promise<void>((resolve) => {
          this.wake = resolve;
        });
      }
      const event = this.mailbox[0]!;
      if (event.kind !== 'op') {
        if (this.stopped) {
          this.mailbox.shift();
          continue;
        }
        this.checking = true;
        try {
          await this.checkPage();
        } finally {
          this.checking = false;
          this.changed();
        }
        continue;
      }
      this.mailbox.shift();
      const op = event.op;
      if (this.stopped) {
        op.reject(new ClockHostError('clock_runtime_lost', RUNTIME_LOST));
        continue;
      }
      this.running = op;
      this.relaunchStreak = 0;
      this.changed();
      let outcome: { body: Record<string, unknown> } | { error: unknown };
      try {
        outcome = { body: await op.run() };
      } catch (error) {
        outcome = { error };
      }
      try {
        await this.checkPage();
      } finally {
        this.running = null;
        this.changed();
      }
      if ('body' in outcome) {
        op.resolve(outcome.body);
      } else {
        op.reject(outcome.error);
      }
    }
  }

  /**
   * The single page check, after every operation: a page event of the current child (its exit,
   * a navigation it reported) is acted on, once. Events of older children are dropped.
   */
  private async checkPage(): Promise<void> {
    for (;;) {
      const index = this.mailbox.findIndex((e) => e.kind !== 'op');
      if (index < 0 || this.stopped) {
        return;
      }
      const event = this.mailbox.splice(index, 1)[0] as Exclude<
        MailboxEvent,
        { kind: 'op' }
      >;
      try {
        if (event.kind === 'exited') {
          await this.pageLost();
        } else {
          await this.follow(event.event);
        }
      } catch (error) {
        this.o.warn?.(
          `[IWSDK Dev] agent time: ${event.kind === 'exited' ? 'relaunch' : 'following a navigation'} failed: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
  }

  private waitUntil(
    done: () => boolean,
    timeoutMs: number,
    signal?: AbortSignal,
  ): Promise<void> {
    return new Promise((resolve) => {
      const finish = () => {
        clearTimeout(timer);
        this.waiters.delete(check);
        signal?.removeEventListener('abort', finish);
        resolve();
      };
      const check = () => {
        if (done() || signal?.aborted) {
          finish();
        }
      };
      const timer = setTimeout(finish, timeoutMs);
      signal?.addEventListener('abort', finish, { once: true });
      this.waiters.add(check);
      check();
    });
  }

  private notify(): void {
    for (const check of [...this.waiters]) {
      check();
    }
  }

  private changed(): void {
    this.revision++;
    this.o.onChange?.();
    this.notify();
  }

  // --- reads ------------------------------------------------------------------------------------------------------

  status(): Record<string, unknown> {
    const run = this.requireRun();
    const facts = this.child?.facts;
    const advancing = this.advancingStatus();
    const loadingMs =
      this.loadingSince > 0 ? Date.now() - this.loadingSince : 0;
    const hung =
      this.child?.busy != null ||
      (advancing != null && advancing.currentFrameWallMs > STALLED_FRAME_MS);
    return {
      run: run.run,
      seed: run.seed,
      page: run.page,
      frame: Math.max(facts?.frame ?? 0, advancing?.frame ?? 0),
      timeMs: facts?.timeMs ?? 0,
      frameRateHz: facts?.frameRateHz ?? 60,
      date: new Date(
        facts?.dateMs ?? RUN_EPOCH_MS + run.appMsBefore,
      ).toISOString(),
      // A lost page, or one still loading, is not ready (its last facts were).
      ready:
        facts?.ready === true && !this.child?.lost && this.loadingSince === 0,
      responsive: !hung && !(loadingMs > 2 * STALLED_FRAME_MS),
      settling: facts?.settling ?? false,
      xr: facts?.xr ?? { presenting: false, inputMode: null },
      pendingInputs: facts?.pendingInputs ?? [],
      held: facts?.held ?? { keys: [], pointer: [], xr: [] },
      lastCapture: facts?.lastCapture ?? null,
      codeChanged: facts?.codeChanged ?? null,
      journal: {
        file: run.journalFile,
        commands: run.commands,
        last: run.last.slice(-3),
      },
      lastAdvance: run.lastAdvance,
      advancing,
      loading: this.loadingSince > 0 ? { wallMs: loadingMs } : null,
      noPage: this.noPage,
      advance: advancing ? { advance: run.advance, ...advancing } : null,
    };
  }

  /** The heartbeat's payload (from the session's state; never asks the child). */
  progress(): Record<string, unknown> {
    return {
      state: this.state,
      page: this.runs.run?.page ?? null,
      responsive: this.child?.busy == null,
      advancing: this.advancingStatus(),
    };
  }

  get state(): 'idle' | 'booting' | 'advancing' {
    return this.loadingSince > 0
      ? 'booting'
      : this.advancing
        ? 'advancing'
        : 'idle';
  }

  busyMessage(): string {
    switch (this.state) {
      case 'advancing':
        return 'An advance is running; other commands answer clock_busy until it stops (`iwsdk clock status`, `iwsdk clock cancel`).';
      case 'booting':
        return 'A page is loading on agent time; retry when `iwsdk clock status` shows it ready.';
      default:
        return this.running?.kind === 'lease'
          ? 'A `browser run` script holds the page; other commands answer clock_busy until it ends.'
          : 'A command is still running on the page (page code it started may never return: the watchdog stops it, and the page is relaunched); retry when it has answered.';
    }
  }

  /** `clock status.advancing`, from the pushed facts, extended by the watchdog's `busy` marker inside a long frame. */
  private advancingStatus(): NonNullable<ClockChildStatus['advancing']> | null {
    const advancing = this.advancing;
    if (!advancing) {
      return null;
    }
    const now = Date.now();
    const child = this.child;
    const busy = child?.busy ?? null;
    const base = child?.facts.advancing ?? {
      frame: child?.facts.frame ?? 0,
      endsByFrame: advancing.endsByFrame,
      wallMs: 0,
      wallBudgetMs: advancing.wallBudgetMs,
      framesPerWallSecond: 0,
      currentFrameWallMs: 0,
      unmet: [],
    };
    return {
      ...base,
      wallMs: now - advancing.since,
      ...(busy
        ? {
            frame: Math.max(busy.frame - 1, base.frame),
            currentFrameWallMs: Math.round(busy.ranMs + now - busy.at),
          }
        : {
            currentFrameWallMs: Math.round(
              base.currentFrameWallMs + (child ? now - child.heardAt : 0),
            ),
          }),
    };
  }

  /** Cancels the running advance at the next frame boundary. Never waits on the child. */
  cancel(): { cancelled: boolean; advance: number | null } {
    const proc = this.child?.proc;
    if (!proc || !this.advancing) {
      return { cancelled: false, advance: null };
    }
    // The control pipe works while page code spins.
    proc.cancel();
    return { cancelled: true, advance: this.runs.run?.advance ?? null };
  }

  // --- the child --------------------------------------------------------------------------------------------------

  /** A request to the current child, counted for the backstop. Rejects `runtime_exited` if it dies first. */
  /** `onDelivered`: the child acknowledged the request (it started running it); journal lines are written then. */
  private async call<M extends RuntimeMethod>(
    method: M,
    params: RuntimeMethods[M]['params'],
    onDelivered?: () => void,
  ): Promise<RuntimeMethods[M]['result']> {
    const child = this.requireChild();
    child.waiting++;
    // The one parent-side timer: no word from the child for `backstopMs` while a request waits → kill.
    const backstop = setInterval(
      () => {
        if (child.lost || Date.now() - child.heardAt <= this.backstopMs) {
          return;
        }
        // First the watchdog, for the stack (page code outside any watched entry); then the kill.
        if (!child.stallAskedAt && child.proc.stall?.()) {
          child.stallAskedAt = Date.now();
        } else if (Date.now() - (child.stallAskedAt || 0) > this.stallGraceMs) {
          child.killedFor ??= `unresponsive (no word from the runtime for ${Math.round(this.backstopMs / 1000)} s)`;
          child.proc.kill();
        }
      },
      Math.min(1000, Math.max(10, Math.floor(this.backstopMs / 4))),
    );
    backstop.unref?.();
    try {
      return await child.proc.request(method, params, undefined, () => {
        child.heardAt = Date.now();
        this.deliveries++;
        onDelivered?.();
      });
    } finally {
      child.heardAt = Date.now();
      child.waiting--;
      clearInterval(backstop);
    }
  }

  /** Kills the current child for `why` (a page the session gave up on): its exit then goes the one failure path. */
  private killChild(why: string): void {
    const child = this.child;
    if (child && !child.lost) {
      child.killedFor ??= why;
      child.proc.kill();
    }
  }

  private attach(
    proc: SessionChild,
    url: string,
    facts: ClockChildStatus,
  ): Child {
    const child: Child = {
      gen: ++this.gen,
      proc,
      url,
      facts,
      heardAt: Date.now(),
      waiting: 0,
      busy: null,
      advanceEndMs: null,
      lost: false,
      exited: new Promise((resolve) => proc.onExit(() => resolve())),
      stallAskedAt: 0,
      exit: null,
      killedFor: null,
    };
    // The page from now on (its early events, delivered as they are subscribed, are the page's).
    this.child = child;
    const gen = child.gen;
    const live = () => this.child?.gen === gen;
    const heard = () => {
      child.heardAt = Date.now();
      child.stallAskedAt = 0; // it recovered: the next hang is asked for its stack again
      child.busy = null;
    };
    proc.on('clockFacts', (pushed) => {
      heard();
      child.facts = pushed;
    });
    proc.on('clockNavigation', (event) => {
      heard();
      this.post({ kind: 'navigated', gen, event });
    });
    proc.on('console', (e) => {
      heard();
      if (!live()) {
        return;
      }
      if (e.realm === 'runtime') {
        this.o.log.runtime(e.level === 'error' ? 'error' : 'warn', e.text);
      } else {
        this.o.log.console(e);
      }
    });
    proc.on('pageerror', (e) => {
      if (live()) {
        this.o.log.pageError(e, child.url);
        this.pageErrors?.push(e);
      }
    });
    proc.on(
      'requestfailed',
      (e) => live() && this.o.log.requestFailed(e, child.url),
    );
    proc.on('dialog', (e) => live() && this.o.log.dialog(e, child.url));
    proc.on('popup', (e) => live() && this.o.log.popup(e));
    proc.onMarker((marker) => {
      child.heardAt = Date.now();
      if (marker.kind === 'busy') {
        child.busy = {
          frame: marker.frame,
          ranMs: marker.ranMs,
          at: Date.now(),
        };
      }
    });
    proc.onExit((exit) => {
      const stall = proc.stallMarker;
      child.exit = {
        reason:
          child.killedFor ??
          (stall
            ? 'stalled'
            : `crashed (${exit.signal ?? `code ${exit.code}`})`),
        stall,
      };
      if (!exit.expected && live()) {
        const text = `The Node runtime exited unexpectedly (${exit.signal ?? `code ${exit.code}`}).${exit.stderr ? `\n${exit.stderr.trim().split('\n').slice(-20).join('\n')}` : ''}`;
        this.o.log.runtime('error', text, child.url);
      }
    });
    // The page is lost when the child can't be reached any more, not only at its exit: from then on nothing more is
    // sent to it, a lease holding it ends, and the loss is in the mailbox before the failures of its requests.
    proc.onClosed(() => {
      child.lost = true;
      // (A child retired on purpose is no longer the page: post() drops its loss.)
      if (this.lease?.gen === gen) {
        // Journaled only if one of its calls reached the page.
        this.lease.end({
          ok: false,
          started: this.lease.journaled,
          error: 'the page was lost (its runtime crashed or was killed)',
        });
      }
      this.post({ kind: 'exited', gen });
    });
    return child;
  }

  /** Starts a page load's child, abortable by close(). */
  private async spawn(
    launch: Omit<PageLaunch, 'signal'>,
  ): Promise<SessionChild> {
    const abort = new AbortController();
    this.launching.add(abort);
    let proc: SessionChild | null = null;
    try {
      if (!this.stopped) {
        proc = await this.o.launch({ ...launch, signal: abort.signal });
      }
    } finally {
      this.launching.delete(abort);
    }
    if (!proc || this.stopped) {
      proc?.kill();
      throw new ClockHostError('clock_runtime_lost', RUNTIME_LOST);
    }
    return proc;
  }

  /**
   * Retires the current child on purpose (a page load replaces it, a crash loop gives up): its app time counts for
   * the next page (a page lost inside an advance: up to the advance's planned end, so `Date.now()` never runs
   * backwards), and anything it sends from now on is an older generation's. Resolves with its sessionStorage, or
   * null when it could not say (no child, a lost or a killed one).
   */
  private async retire(
    how: 'close' | 'kill',
  ): Promise<Array<[string, string]> | null> {
    const child = this.child;
    if (!child) {
      return null;
    }
    this.child = null;
    this.gen++;
    // Its page events still queued are stale.
    for (let i = this.mailbox.length - 1; i >= 0; i--) {
      const event = this.mailbox[i]!;
      if (event.kind !== 'op' && event.gen === child.gen) {
        this.mailbox.splice(i, 1);
      }
    }
    const run = this.runs.run;
    if (run) {
      run.appMsBefore += Math.max(child.facts.timeMs, child.advanceEndMs ?? 0);
    }
    if (child.lost) {
      // A child whose channel closed without its process exiting (a pipe error) must not live on.
      if (!child.exit) {
        child.proc.kill();
      }
      return null;
    }
    if (how === 'kill') {
      child.proc.kill();
      return null;
    }
    return child.proc.close(SHUTDOWN_GRACE_MS).catch(() => null);
  }

  // --- page loads -------------------------------------------------------------------------------------------------

  /**
   * One page load in a fresh child. Follows Vite restarts and navigations before ready within the boot budget.
   * Returns the boot report (advance 0 of the page). The only place a child starts.
   */
  private async loadPage(
    url: string,
    boot: 'ready' | 'none',
    detail: string | null,
    comment?: string,
  ): Promise<ClockReport> {
    const run = this.requireRun();
    this.loadingSince = Date.now();
    this.changed();
    try {
      const budget = this.o.bootBudget ?? {
        appMs: BOOT_APP_BUDGET_MS,
        wallMs: BOOT_WALL_BUDGET_MS,
      };
      const wallStart = Date.now();
      let sessionStore: Array<[string, string]> = [];
      let target = url;
      let restarts = 0;
      let navComment = comment ?? null;
      /** This load counted a page number no child has booted yet (a failed boot gives it back). */
      let pageCounted = false;
      let retried = false;
      for (;;) {
        sessionStore = (await this.retire('close')) ?? sessionStore;
        if (!restarts) {
          run.page++;
          run.advance = 0;
          pageCounted = true;
        }
        const page = run.page;
        const captureDir = this.runs.pageDir(run, page);
        const dateBaseMs = RUN_EPOCH_MS + run.appMsBefore;
        let proc: SessionChild;
        try {
          fs.mkdirSync(captureDir, { recursive: true });
          this.runs.capHttpCache();
          // One cache directory per scope (Vite's optimizer hash): a re-optimization starts from an empty one.
          const scope = this.o.httpCacheScope?.()?.replace(/[^\w.-]/g, '_');
          const scoped = (dir: string | null) =>
            dir && scope ? path.join(dir, scope) : dir;
          const httpCacheDir = scoped(this.runs.httpCacheDir());
          const httpSharedCacheDir = scoped(this.runs.sharedHttpCacheDir());
          proc = await this.spawn({
            url: target,
            storageDir: run.storageDir,
            clock: {
              seed: run.seed,
              dateBaseMs,
              page,
              sessionStore,
              boot,
              bootBudget: {
                appMs: budget.appMs,
                wallMs: Math.max(
                  5_000,
                  budget.wallMs - (Date.now() - wallStart),
                ),
              },
              captureDir,
              controlPipe: true,
              ...(httpCacheDir ? { httpCacheDir } : {}),
              ...(httpSharedCacheDir ? { httpSharedCacheDir } : {}),
            },
          });
        } catch (error) {
          if (this.stopped) {
            throw new ClockHostError('clock_runtime_lost', RUNTIME_LOST);
          }
          // A child that died during its boot (killed, crashed) is loaded again once, as any lost page is relaunched
          // once; page code that never returns (the watchdog's stall) is the app's and isn't retried.
          if (
            !retried &&
            (error as { stall?: unknown } | null)?.stall == null
          ) {
            retried = true;
            restarts++;
            this.runs.append(
              formatPageComment(
                `page ${page}: the runtime died during boot (${(error instanceof Error ? error.message : String(error)).split('\n')[0]}); loading it again`,
              ),
            );
            continue;
          }
          throw this.bootFailed(error, run, page, target, pageCounted);
        }
        pageCounted = false;
        this.noPage = null;
        const segment = proc.info.clock;
        this.child = this.attach(proc, target, {
          page,
          frame: segment.to.frame,
          timeMs: segment.to.timeMs,
          frameRateHz: segment.frameRateHz,
          dateMs: dateBaseMs + segment.to.timeMs,
          ready: segment.ready,
          settling: false,
          xr: { presenting: false, inputMode: null },
          pendingInputs: segment.pendingInputs,
          held: { keys: [], pointer: [], xr: [] },
          lastCapture: null,
          codeChanged: segment.codeChanged,
          advancing: null,
          lastInput: null,
        });
        this.o.log.navigation(target, `Page loaded: ${target} (page ${page})`);
        if (navComment) {
          this.runs.append(
            formatPageComment(
              `page ${page}: ${navComment}; page ${page} booted at its frame ${segment.to.frame}`,
            ),
          );
          navComment = null;
        } else if (page > 1 && !restarts) {
          this.runs.append(formatPageComment(`page ${page}`));
        }
        const elapsed = Date.now() - wallStart;
        if (segment.stop.reason === 'restart' && elapsed < budget.wallMs) {
          restarts++;
          this.bootReloads++;
          continue;
        }
        if (
          segment.stop.reason === 'navigation' &&
          segment.stop.url &&
          elapsed < budget.wallMs
        ) {
          navComment = `the app navigated during boot at page-${page} frame ${segment.stop.frame}`;
          target = segment.stop.url;
          restarts = 0;
          continue;
        }
        this.url = target;
        return await writeReport({
          segment,
          page,
          advance: 0,
          until: [],
          outputDir: captureDir,
          boot: true,
          bootReloads: this.bootReloads,
          detail,
          contactSheet: this.o.contactSheet,
          exitTable: this.o.exitTable,
        });
      }
    } finally {
      this.loadingSince = 0;
      this.changed();
    }
  }

  /**
   * A page load whose child didn't start (usually the watchdog stopped page code that never returned during the
   * boot). There is no page: its number is given back, a comment says what happened, and commands answer
   * clock_app_not_ready with the stack until a reload boots a page.
   */
  private bootFailed(
    error: unknown,
    run: RunState,
    page: number,
    url: string,
    countedPage: boolean,
  ): ClockHostError {
    if (countedPage && run.page === page) {
      run.page--;
    }
    const stall = (error as { stall?: { stack?: string } } | null)?.stall;
    const stack = stall?.stack ? String(stall.stack) : null;
    const where = stack
      ?.split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 3)
      .join(' | ');
    const message = stack
      ? `The page's boot never finished: page code that never returns was stopped by the watchdog (stalled: ${where}). There is no page now; fix the code, then run \`iwsdk browser reload\`.`
      : `The page's runtime died or failed to start twice during its boot (${(error instanceof Error ? error.message : String(error)).split('\n')[0]}). There is no page now; run \`iwsdk browser reload\` (fix the code first if it is the app's).`;
    this.noPage = { message, stack };
    this.runs.append(
      formatPageComment(
        `no page: loading ${url} ${stack ? `stalled during boot: ${stack.split('\n')[0]?.trim()}` : 'failed to start'}`,
      ),
    );
    return new ClockHostError('clock_app_not_ready', message, {
      ...(stack ? { stop: { reason: 'stalled', stack } } : {}),
      outcome: 'applied',
    });
  }

  /** The page's child exited (any cause): relaunch it once in the same run, or give up after a crash loop. */
  private async pageLost(): Promise<void> {
    const child = this.child!;
    await this.whenExited(child);
    const reason = child.exit?.reason ?? 'crashed';
    const run = this.requireRun();
    const oldPage = run.page;
    const now = Date.now();
    this.relaunchStreak =
      this.lastRelaunchAt && now - this.lastRelaunchAt < this.crashLoop.windowMs
        ? this.relaunchStreak + 1
        : 1;
    if (this.relaunchStreak > this.crashLoop.relaunches) {
      await this.retire('kill');
      this.noPage = {
        message: `The page kept dying right after each relaunch (${this.crashLoop.relaunches} relaunches in a row, last: ${reason}); there is no page now. Read \`iwsdk browser logs\`, fix the cause, then run \`iwsdk browser reload\`.`,
        stack: child.exit?.stall?.stack ?? null,
      };
      this.runs.append(
        formatPageComment(
          `no page: ${reason} again after ${this.crashLoop.relaunches} relaunches`,
        ),
      );
      this.changed();
      return;
    }
    // A lease holding the page ends now (its runner is told), not at its own timeout.
    this.lease?.end({
      ok: false,
      started: this.lease.journaled,
      error: `the page was relaunched in the same run (${reason})`,
    });
    // Nothing else reported it when no operation ran: the next advance report says so (`browser logs` has the exit).
    const idle = this.running == null;
    await this.relaunch(reason);
    this.lastRelaunchAt = Date.now();
    if (idle) {
      this.pendingNotes.push(
        `Page ${oldPage} was relaunched while no advance ran (${reason}); this is page ${run.page}. Its state, XR session and queued inputs are gone (storage is kept).`,
      );
    }
  }

  /** Its exit (how it ended, its stall marker), which follows the loss by tens of ms; at most 3 s. */
  private whenExited(child: Child): Promise<unknown> {
    return Promise.race([
      child.exited,
      new Promise((resolve) => setTimeout(resolve, 3_000).unref?.()),
    ]);
  }

  /** A fresh page for the same run (logged as `# --- relaunched: … ---`, then the fresh page's comment). */
  private async relaunch(was: string): Promise<void> {
    const run = this.requireRun();
    this.runs.append(formatPageComment(`relaunched: ${was}`));
    await this.loadPage(this.url, 'ready', null);
    this.o.warn?.(
      `[IWSDK Dev] agent time: relaunched the runtime (${was}); same run ${run.run}, page p${run.page}`,
    );
  }

  /** The page navigated outside an advance (a command's click, Vite's optimizer): boot the new page. */
  private async follow(event: ClockNavigationEvent): Promise<void> {
    const run = this.requireRun();
    this.pendingNotes.length = 0;
    await this.loadPage(
      event.url,
      'ready',
      event.detail ?? null,
      event.kind === 'restart'
        ? `Vite reloaded the page (${event.detail ?? 'dependency optimizer reload'}) at page-${run.page} frame ${event.frame}`
        : `the app navigated at page-${run.page} frame ${event.frame}`,
    );
  }

  private requireRun(): RunState {
    const run = this.runs.run;
    if (!run) {
      throw new ClockHostError(
        'clock_app_not_ready',
        this.noPage?.message ?? 'The agent-time run has not started yet.',
      );
    }
    return run;
  }

  private requireChild(): Child {
    const child = this.child;
    if (!child || child.lost) {
      throw new ClockHostError(
        'clock_app_not_ready',
        this.noPage?.message ??
          'The runtime is (re)starting; retry in a moment.',
      );
    }
    return child;
  }

  // --- operations -------------------------------------------------------------------------------------------------

  /** `browser reload [--boot …]`: a fresh child loads the page again (same run, storage kept). */
  private async reloadBody(
    boot: 'ready' | 'none',
    journaled = true,
  ): Promise<ClockReport> {
    this.requireRun();
    this.pendingNotes.length = 0;
    if (journaled) {
      this.journal('reload_page', boot === 'ready' ? {} : { boot });
    }
    const report = await this.loadPage(this.url, boot, null);
    // A session whose app wasn't ready at startup (fixed, then reloaded) reports the page that now is.
    if (this.startup && this.startup.ready !== true && report.ready === true) {
      this.startup = report;
      this.changed();
    }
    return report;
  }

  /**
   * `session_sync` {changed, because} (DESIGN §4.3): nothing when the page is ready and nothing changed; otherwise
   * (also when the page is not ready, or there is none) a reload in place, then XR and the input mode restored.
   */
  private async syncBody(
    params: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const changed = strings(params.changed);
    if (changed.length === 0 && this.describe().commandReady) {
      return { result: {} };
    }
    const because = strings(params.because);
    const why = because.length
      ? because
      : changed.length
        ? changed
        : ['the page was not ready'];
    this.requireRun();
    const old = this.liveFacts();
    let notInPlace: string | null = null;
    if (params.hotUpdate && old?.ready) {
      const update = await this.call(
        'hotUpdate',
        params.hotUpdate as HotUpdateRequest,
      );
      if (update.kind === 'error') {
        throw new ClockHostError(
          'app_update_failed',
          `Your edit (${why.join(', ')}) failed: ${update.message}. The previous version still runs and the command did not run; fix the edit and run the same command again.`,
        );
      }
      if (update.kind === 'updated') {
        this.runs.append(
          `# session_sync: updated ${why.join(', ')} in place`.replace(
            /\s+/g,
            ' ',
          ),
        );
        return {
          result: {
            updated: {
              because: why,
              systems: update.systems,
              page: old.page,
              frame: old.frame,
            },
          },
        };
      }
      notInPlace = update.reason;
    }
    this.runs.append(
      `# session_sync: reloaded because ${why.join(', ')}`.replace(/\s+/g, ' '),
    );
    const report = await this.reloadBody('ready', false);
    if (report.ready !== true) {
      const errors = (report.errors ?? []) as ClockError[];
      const first = errors[0];
      const at = first?.at;
      throw new ClockHostError(
        'clock_app_not_ready',
        `${because.length || changed.length ? `Your edit (${why.join(', ')})` : 'The fresh page'} does not load${first?.message ? `: ${first.message}${at ? ` at ${at}` : ''}` : ''}${errors.length > 1 ? ` (+${errors.length - 1} more in details.errors)` : ''}. The command did not run; fix it and run the same command again.`,
        { outcome: 'applied', details: { errors } },
      );
    }
    const reloaded = await this.restore(old, report, why);
    return {
      result: { reloaded: notInPlace ? { ...reloaded, notInPlace } : reloaded },
    };
  }

  /** The current page's facts, if it is still reachable. */
  private liveFacts(): ClockChildStatus | null {
    return this.child && !this.child.lost ? this.child.facts : null;
  }

  /**
   * After a reload (DESIGN §4.7): re-enters XR if the old page was presenting and sets its input mode again; says what
   * the new page lost (queued inputs, device poses).
   */
  private async restore(
    old: ClockChildStatus | null,
    report: ClockReport,
    because: string[],
    boot: 'ready' | 'none' = 'ready',
  ): Promise<Record<string, unknown>> {
    const was = old?.xr ?? { presenting: false, inputMode: null };
    const reloaded: Record<string, unknown> = {
      because,
      page: report.page,
      readyFrame: (report.to as { frame: number } | undefined)?.frame ?? null,
      xr: null,
      inputMode: null,
      droppedInputs: (old?.pendingInputs ?? []).map(
        (i) => `${i.input} ${this.cliWords(i.command)}`,
      ),
      posesReset: was.presenting,
      // The page is up, but part of the app may not have started.
      ...((report.errors as ClockError[]).length > 0
        ? { loadErrors: report.errors, loadReport: report.file }
        : {}),
    };
    if (was.presenting && (boot === 'none' || report.ready !== true)) {
      reloaded.xr = 'not re-entered';
      reloaded.xrReason =
        boot === 'none'
          ? 'the page was reloaded with --boot none'
          : 'the page is not ready';
    } else if (was.presenting) {
      const entered = await this.enterXr().catch(
        (error: unknown): XrEntry => ({
          reply: null,
          presenting: false,
          error: error instanceof Error ? error.message : String(error),
          errors: [],
        }),
      );
      if (entered.presenting) {
        reloaded.xr = 're-entered';
        const mode = was.inputMode;
        if (mode && this.child?.facts.xr.inputMode !== mode) {
          await this.commandBody('set_input_mode', { mode });
        }
      } else if (
        entered.errors.length === 0 &&
        /offer/i.test(entered.error ?? '')
      ) {
        reloaded.xr = 'not re-entered';
        reloaded.xrReason = entered.error;
      } else {
        reloaded.xr = 're-enter failed';
        reloaded.xrErrors = entered.errors;
        if (entered.error) {
          reloaded.xrReason = entered.error;
        }
        this.xrFailure = { page: report.page, errors: entered.errors };
      }
    }
    reloaded.inputMode = this.liveFacts()?.xr.inputMode ?? null;
    return reloaded;
  }

  /**
   * `xr enter`: the accept request, then (only if the session isn't presenting yet) frames until it is, at most 2 s of
   * app time. Page errors thrown meanwhile (a session-start handler, the frames) are returned, source-mapped.
   */
  private async enterXr(): Promise<XrEntry> {
    const seen: PageErrorEvent[] = [];
    this.pageErrors = seen;
    const out = (rest: Omit<XrEntry, 'errors'>): XrEntry => {
      if (rest.presenting) {
        this.xrFailure = null;
      }
      return {
        ...rest,
        errors: seen.map((e) => ({
          name: e.name,
          message: e.message,
          stack: e.stack,
          at: firstLocation(e.stack),
        })),
      };
    };
    try {
      const reply = await this.commandBody('accept_session', {});
      if ('error' in reply) {
        return out({ reply, presenting: false, error: reply.error.message });
      }
      if (this.liveFacts()?.xr.presenting) {
        return out({ reply, presenting: true });
      }
      try {
        const report = await this.advanceBody({
          length: XR_ENTER_LENGTH,
          until: ['xr presenting'],
        });
        const frames =
          (report.to as { frame: number }).frame -
          (report.from as { frame: number }).frame;
        const presenting = this.liveFacts()?.xr.presenting === true;
        return out({
          reply,
          presenting,
          frames,
          ...(presenting
            ? {}
            : {
                error: `not presenting after ${frames} frames (${(report.stop as { reason: string }).reason})`,
              }),
        });
      } catch (error) {
        return out({
          reply,
          presenting: false,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    } finally {
      this.pageErrors = null;
    }
  }

  /** A ws method in CLI words (`select` → `xr select`), for messages. */
  private cliWords(method: string): string {
    return (
      this.o.operations.find((o) => o.wsMethod === method)?.cliPath.join(' ') ??
      method
    );
  }

  /** `xr_not_presenting` (DESIGN §4.7): an XR input on a page not in XR is refused, never queued. */
  private checkPresenting(method: string): void {
    const op = this.o.operations.find((o) => o.wsMethod === method);
    if (
      op?.requiresPresenting !== true ||
      this.requireChild().facts.xr.presenting
    ) {
      return;
    }
    const failure =
      this.xrFailure?.page === this.runs.run?.page ? this.xrFailure : null;
    throw new ClockHostError(
      'xr_not_presenting',
      `${this.cliWords(method)} needs an XR session, and the page is not presenting${failure ? ' (re-entering XR after the last reload failed; see details.xrErrors)' : ''}. Run \`iwsdk xr enter\` first, then the same command.`,
      {
        outcome: 'not_executed',
        details: {
          ...(method === 'press_ui' ? { was: 'press_ui_not_presenting' } : {}),
          ...(failure ? { xrErrors: failure.errors } : {}),
        },
      },
    );
  }

  /** A host page command, or a runtime command for the page's dispatcher. */
  private async command(
    method: string,
    params: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    this.checkPresenting(method);
    if (method === 'accept_session') {
      if (this.requireChild().facts.xr.presenting) {
        return {
          result: { success: true, presenting: true, alreadyPresenting: true },
        };
      }
      const entered = await this.enterXr();
      return entered.reply && 'error' in entered.reply
        ? entered.reply
        : {
            result: {
              success: true,
              presenting: entered.presenting,
              ...(entered.frames != null ? { frames: entered.frames } : {}),
            },
          };
    }
    const host = this.o.hostCommands?.[method];
    if (host) {
      return { result: await host(this.sessionPage(), params) };
    }
    return this.commandBody(method, params);
  }

  /**
   * A runtime command for the page's dispatcher: journaled when the child acknowledges it (it started running it; a
   * failure adds a result line), answered with the page's reply. A page lost before the acknowledgement answers
   * `clock_page_replaced` (not_executed, nothing journaled); one lost after it, `clock_page_replaced` (applied).
   */
  private async commandBody(
    method: string,
    params: Record<string, unknown>,
  ): Promise<PageCommandReply> {
    this.requireChild();
    const journaled = isJournaledMethod(method);
    let reply: PageCommandReply;
    try {
      reply = await this.call(
        'pageCommand',
        { method, params },
        journaled ? () => this.journal(method, params) : undefined,
      );
    } catch (error) {
      const refused = notDelivered(error);
      if (refused) {
        throw refused;
      }
      if ((error as { code?: string }).code === 'runtime_exited') {
        throw pageReplaced(
          "The page went away while this command ran (it crashed, or hung and was stopped). The command reached the app and is journaled; don't retry it (`iwsdk clock status` shows the page now).",
        );
      }
      if ((error as { code?: string }).code === 'clock_stalled') {
        // Host work it started never finished: the page is unusable, so it is relaunched (one failure path).
        this.killChild('stalled in a command (a worker stopped answering)');
      }
      throw error;
    }
    if (journaled && 'error' in reply) {
      this.runs.append(
        formatScriptResult({ ok: false, error: reply.error.message }),
      );
    }
    // A navigation the command started was reported before its reply (it is in the mailbox already).
    return reply;
  }

  /** A command line for the journal (one the CLI can't express is noted as unrecorded). */
  private journal(method: string, params: Record<string, unknown>): void {
    let line: string;
    try {
      line = formatCommand(this.o.operations, method, params);
    } catch (error) {
      this.runs.append(
        formatUnrecorded(
          `${method} (${error instanceof Error ? error.message : String(error)})`,
        ),
      );
      return;
    }
    this.runs.appendCommand(line);
  }

  /**
   * The page handle host commands and `browser run` calls get for one operation. Journal lines it is given
   * (`firstDelivery`, `journal`) are staged and written when the next page call reaches the page (the child
   * acknowledged it); a call lost before that drops them.
   */
  private sessionPage(firstDelivery?: () => void): SessionPage {
    const child = this.requireChild();
    const gen = child.gen;
    let staged: Array<() => void> = firstDelivery ? [firstDelivery] : [];
    let lastLineWritten = false;
    const delivered = () => {
      const writes = staged;
      staged = [];
      for (const write of writes) {
        write();
      }
    };
    const guard = async <T>(
      request: (onDelivered: () => void) => Promise<T>,
    ): Promise<T> => {
      if (this.child?.gen !== gen) {
        throw pageReplaced();
      }
      try {
        return await request(delivered);
      } catch (error) {
        const refused = notDelivered(error);
        if (refused) {
          staged = [];
        }
        throw (
          refused ??
          ((error as { code?: string }).code === 'runtime_exited'
            ? pageReplaced()
            : error)
        );
      }
    };
    const evaluate = (fn: unknown, arg: unknown, readOnly?: true) =>
      guard(
        (onDelivered) =>
          this.call(
            'evaluate',
            {
              functionSource: typeof fn === 'string' ? fn : String(fn),
              arg,
              ...(readOnly ? { readOnly } : {}),
            },
            onDelivered,
          ) as Promise<never>,
      );
    return {
      page: this.runs.run?.page ?? 0,
      url: child.url,
      evaluate: (fn, arg) => evaluate(fn, arg),
      read: (fn, arg) => evaluate(fn, arg, true),
      input: (events) =>
        guard((onDelivered) => this.call('input', { events }, onDelivered)),
      capture: () =>
        guard((onDelivered) =>
          this.call(
            'capture',
            { requestFrames: 1, timeoutMs: 15_000 },
            onDelivered,
          ),
        ),
      // The child reports a navigation a step started before the step's reply.
      replaced: async () =>
        this.child?.gen !== gen ||
        this.mailbox.some((e) => e.kind !== 'op' && e.gen === gen),
      journal: (method, params) => {
        lastLineWritten = false;
        staged.push(() => {
          lastLineWritten = true;
          this.journal(method, params);
        });
      },
      journalFailure: (error) => {
        if (lastLineWritten) {
          this.runs.append(formatScriptResult({ ok: false, error }));
        }
      },
    };
  }

  /**
   * One advance. A navigation inside it boots the new page within the advance; a page lost inside it (the watchdog's
   * kill, a crash, a stall the child reported) ends it with `stalled`/`crashed`, and the page check after the
   * operation relaunches.
   */
  private async advanceBody(
    raw: Record<string, unknown>,
  ): Promise<ClockReport> {
    const params = raw as AdvanceRequestParams;
    const { length, wallBudgetMs, capture } = parseAdvanceParams(params);
    const run = this.requireRun();
    const child = this.requireChild();
    const outputDir = params.outputDir
      ? prepareOutputDir(params.outputDir)
      : this.runs.pageDir(run, run.page);
    fs.mkdirSync(outputDir, { recursive: true });
    const before = child.facts;
    const from = { frame: before.frame, timeMs: before.timeMs };
    const endsByFrame = endsByFrameAt(length, before);
    child.advanceEndMs =
      before.timeMs +
      ((endsByFrame - before.frame) * 1000) / before.frameRateHz;
    this.advancing = { since: Date.now(), wallBudgetMs, endsByFrame };
    run.advance++;
    const page = run.page;
    const advanceNo = run.advance;
    const request: ClockAdvanceRequest = {
      length,
      until: params.until ?? [],
      trace: params.trace ?? [],
      allowUnloaded: params.allowUnloaded === true,
      // Past the run's image budget the frames are still drawn; only the images are no longer written.
      capture,
      wallBudgetMs,
      outputDir,
      fileStem: `advance-${advanceNo}`,
      writeCapture: !this.runs.imageBudgetExceeded(run),
    };
    const started = Date.now();
    let segment: ClockSegmentResult;
    let lost = false;
    try {
      segment = await this.call('clockAdvance', request);
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code !== 'runtime_exited' || notDelivered(error)) {
        run.advance--;
        child.advanceEndMs = null;
        throw (
          notDelivered(error) ??
          (code?.startsWith('clock_')
            ? new ClockHostError(
                code,
                error instanceof Error ? error.message : String(error),
              )
            : error)
        );
      }
      // The child died: the watchdog's kill after a stuck frame (its marker has the stack), a crash, the backstop.
      lost = true;
      await this.whenExited(child);
      const stall = child.proc.stallMarker;
      const detail =
        child.killedFor ?? (await child.proc.crashDetail?.()) ?? undefined;
      segment = syntheticSegment({
        reason: stall ? 'stalled' : 'crashed',
        frame: stall?.frame || child.facts.frame + 1,
        stack: stall?.stack,
        wallMs: Date.now() - started,
        detail: stall ? undefined : detail,
        from,
        facts: child.facts,
      });
    } finally {
      this.advancing = null;
    }
    // A stall the child detected itself (a worker or host work that never finished) leaves its page as stuck as one
    // the watchdog killed: it is ended the same way, and relaunched by the page check.
    if (
      !lost &&
      (segment.stop.reason === 'stalled' || segment.stop.reason === 'crashed')
    ) {
      lost = true;
      this.killChild(
        `${segment.stop.reason} at page-${page} frame ${segment.stop.frame}`,
      );
    }
    if (!lost) {
      child.advanceEndMs = null;
      if (segment.to.timeMs > child.facts.timeMs) {
        child.facts = {
          ...child.facts,
          frame: segment.to.frame,
          timeMs: segment.to.timeMs,
        };
      }
    }
    let fromPageFrame: number | undefined;
    let navigatedTo: ClockReport | null = null;
    const notes: string[] = [];
    // Inputs still queued on a page that is replaced are dropped with it: say so.
    const dropped = (segment.pendingInputs ?? []) as Array<{
      input?: string;
      command?: string;
    }>;
    if (dropped.length > 0 && (lost || segment.stop.reason === 'navigation')) {
      notes.push(
        `The ${lost ? 'relaunch' : 'navigation'} dropped the inputs still queued on page ${page} (${dropped.map((i) => `${i.input ?? '?'} ${i.command ?? ''}`.trim()).join(', ')}); the new page starts without them, so send them again there if you still want them.`,
      );
    }
    // The navigation's new page boots before the report is written (it reports both pages); its comment follows
    // the advance's own lines.
    const { held } = await this.runs.holding(async () => {
      if (segment.stop.reason !== 'navigation' || !segment.stop.url) {
        return;
      }
      fromPageFrame = segment.stop.frame;
      try {
        navigatedTo = await this.loadPage(
          segment.stop.url,
          'ready',
          segment.stop.detail ?? null,
          `the app navigated at page-${page} frame ${segment.stop.frame}`,
        );
      } catch (error) {
        if ((error as { code?: string }).code === 'clock_runtime_lost') {
          throw error;
        }
        notes.push(
          `The page the app navigated to did not boot: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    });
    const report = await writeReport({
      segment: {
        ...segment,
        notes: [
          ...this.pendingNotes.splice(0),
          ...(segment.notes ?? []),
          ...notes,
        ],
      },
      page,
      advance: advanceNo,
      until: request.until,
      outputDir,
      fromPageFrame,
      navigatedTo,
      contactSheet: this.o.contactSheet,
      exitTable: this.o.exitTable,
    });
    const [command, ...lines] = advanceJournalLines(
      this.o.operations,
      { ...params, capture: captureText(capture) },
      report,
      Date.now() - started,
    );
    this.runs.appendCommand(command!);
    lines.forEach((line) => this.runs.append(line));
    held.forEach((line) => this.runs.append(line));
    run.lastAdvance = {
      advance: advanceNo,
      stop: report.stop as { reason: string; page: number; frame: number },
      exit: report.exit,
      file: String(report.file),
    };
    return report;
  }

  // --- browser run ------------------------------------------------------------------------------------------------

  /**
   * A `browser run` script holds the page: an operation from its grant to its release (or its runner's loss). Its
   * page calls come over the same connection (`__iwsdk_browser_lease_call`) and run on this page; nothing else
   * runs meanwhile. Its line is written when its first call reaches the page (or at its release, if it ran
   * without one); a failure adds a result line.
   */
  private async leaseBody(
    req: SessionRequest,
    ctx: RequestContext,
  ): Promise<Record<string, unknown>> {
    const params = req.params ?? {};
    const timeoutMs = Number(params.timeoutMs ?? 65_000);
    if (
      !Number.isFinite(timeoutMs) ||
      timeoutMs < 1000 ||
      timeoutMs > 115_000
    ) {
      throw new ClockHostError(
        'invalid_params',
        'Browser lease timeout must be between 1000 and 115000 milliseconds.',
      );
    }
    const scriptParam = params.script as
      | { path?: unknown; sha256?: unknown }
      | undefined;
    const child = this.requireChild();
    const script =
      typeof scriptParam?.path === 'string' &&
      typeof scriptParam.sha256 === 'string'
        ? { path: scriptParam.path, sha256: scriptParam.sha256 }
        : null;
    let finish!: (outcome: {
      ok: boolean;
      started: boolean;
      error?: string;
    }) => void;
    const ended = new Promise<{
      ok: boolean;
      started: boolean;
      error?: string;
    }>((resolve) => {
      finish = resolve;
    });
    const lease: Lease = {
      id: req.id,
      script,
      journaled: false,
      gen: child.gen,
      end: (outcome) => {
        if (this.lease === lease) {
          this.lease = null;
        }
        finish(outcome);
      },
    };
    // A runner gone without a release: journaled only if one of its calls reached the page (the child acknowledged it).
    const onClose = () =>
      lease.end({ ok: false, started: lease.journaled, error: LEASE_LOST });
    ctx.closed?.addEventListener('abort', onClose, { once: true });
    const timer = setTimeout(onClose, timeoutMs);
    this.lease = lease;
    ctx.answer({ result: { leased: true } });
    const outcome = await ended.finally(() => {
      clearTimeout(timer);
      ctx.closed?.removeEventListener('abort', onClose);
    });
    if (script && (lease.journaled || outcome.started)) {
      if (!lease.journaled) {
        this.runs.appendCommand(formatBrowserRun(script.path, script.sha256));
      }
      if (!outcome.ok) {
        this.runs.append(
          formatScriptResult({
            ok: false,
            error: outcome.error ?? 'the script failed',
          }),
        );
      }
    }
    return {};
  }

  /** A lease's release, or one of its page calls (they arrive on the lease's own connection). */
  private async leaseMessage(
    req: SessionRequest,
  ): Promise<Record<string, unknown>> {
    const params = req.params ?? {};
    const lease = this.lease;
    const release = req.method === '__iwsdk_browser_lease_release';
    if (!lease || lease.id !== (release ? req.id : params.lease)) {
      if (release) {
        return { result: { released: false } };
      }
      throw pageReplaced(
        'This browser run no longer holds the page (it was relaunched, or the lease ended).',
        'not_executed',
      );
    }
    if (release) {
      const o = params.outcome as
        | { ok?: unknown; started?: unknown; error?: unknown }
        | undefined;
      lease.end({
        ok: o?.ok !== false,
        started: o?.started !== false,
        ...(typeof o?.error === 'string' ? { error: o.error } : {}),
      });
      return { result: { released: true } };
    }
    if (this.child?.gen !== lease.gen) {
      throw pageReplaced();
    }
    // The run's line is written when its first page call reaches the page.
    const script = lease.script;
    const page = this.sessionPage(
      script && !lease.journaled
        ? () => {
            if (!lease.journaled) {
              lease.journaled = true;
              this.runs.appendCommand(
                formatBrowserRun(script.path, script.sha256),
              );
            }
          }
        : undefined,
    );
    const args = (params.args ?? {}) as Record<string, unknown>;
    switch (params.call) {
      case 'evaluate':
        return {
          result: await page.evaluate(
            String(args.functionSource ?? ''),
            args.arg,
          ),
        };
      case 'input':
        return {
          result: await page.input((args.events ?? []) as InputEvent[]),
        };
      case 'screenshot': {
        const shot = await page.capture();
        return {
          result: {
            width: shot.width,
            height: shot.height,
            base64: encodePng(shot.width, shot.height, shot.rgba).toString(
              'base64',
            ),
          },
        };
      }
      case 'status':
        return { result: { url: page.url, page: this.runs.run?.page ?? 0 } };
      default:
        throw new ClockHostError(
          'invalid_params',
          `Unknown browser run call ${String(params.call)}`,
        );
    }
  }

  // --- close ------------------------------------------------------------------------------------------------------

  private async closeNow(): Promise<void> {
    this.stopped = true;
    this.lease?.end({
      ok: false,
      started: this.lease.journaled,
      error: 'the session shut down',
    });
    for (const abort of this.launching) {
      abort.abort();
    }
    const child = this.child;
    if (child && !child.exit) {
      this.gen++;
      void child.proc.close(SHUTDOWN_GRACE_MS).catch(() => child.proc.kill());
      await Promise.race([
        child.exited,
        new Promise((resolve) =>
          setTimeout(resolve, SHUTDOWN_GRACE_MS + 2_000).unref?.(),
        ),
      ]);
    }
    // What still waits (the running operation, its callers) is answered now; nothing answers after this.
    const lost = errorBody(
      new ClockHostError('clock_runtime_lost', RUNTIME_LOST, {
        outcome: 'outcome_unknown',
      }),
    );
    for (const answer of [...this.open]) {
      answer(lost);
    }
    this.runs.dropHttpCache();
    this.changed();
  }
}
