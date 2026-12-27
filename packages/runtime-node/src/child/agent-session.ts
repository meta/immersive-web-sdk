/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Agent time for the page: the scheduler that owns the page's virtual clock, and the segments the
 * parent asks for.
 *
 * Between requests the page is frozen at a frame boundary: no timer fires and no frame runs. A request runs as a
 * task at that boundary (a command from the bridge, an input, an evaluation) and is followed by a settle: the host
 * work it started is delivered, in order, before anything else happens. `advance` is the only thing that moves time.
 * One frame interval is: timer slices up to the next frame time (each slice fires the page timers due then
 * and settles, workers included), then the animation frame and a settle, then the frame's conditions.
 *
 * Every piece of page code runs inside {@link inTask}: a macrotask, so the microtask checkpoint after each delivery
 * really drains the page's microtasks (an `await` continuation is itself a microtask, inside which checkpoints are
 * no-ops).
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_XR_FRAME_RATE_HZ,
  DELIVERY_BUDGET,
  FLAT_FRAME_RATE_HZ,
  MAX_CAPTURES_PER_ADVANCE,
  MAX_LENGTH_MS,
  STALL_MS,
  type AgentClockInit,
  type ClockAdvanceRequest,
  type ClockAdvancing,
  type ClockChildStatus,
  type ClockAudioStart,
  type ClockError,
  type ClockFired,
  type ClockInputRecord,
  type ClockLogEntry,
  type ClockNavigationEvent,
  type ClockSegmentResult,
  type ClockStop,
  type ClockTraceSummary,
  type StopReason,
  firstLocation,
} from '../clock-protocol.js';
import type {
  HotUpdateRequest,
  HotUpdateResult,
  PageCommandReply,
} from '../protocol.js';
import { MessageCounters, type ThreadClock, inTask } from './agent-clock.js';
import { ClockStalledError } from './clock.js';
import { heldXrButtons } from './held-input.js';
import {
  type HostCondition,
  type HostFacts,
  evaluateHostCondition,
  hostConditionErrorFired,
  hostUnmet,
  parseHostCondition,
  startHostCondition,
} from './host-conditions.js';
import type { SocketHooks } from './natives.js';
import type { PageHost } from './page-host.js';
import { encodePng } from './png.js';
import { WatchdogSlots } from './watchdog.js';

/** How often the clock facts are pushed during an advance (wall ms). */
const FACTS_PUSH_MS = 250;

/** The structured fields of a page error the bridge forwarded (ws-client serializeMCPError). */
const STRUCTURED_ERROR_FIELDS = [
  'code',
  'details',
  'issues',
  'lifecycle',
  'recoverable',
  'retryAction',
] as const;

/** A page command's failure as the bridge sent it: `{error: {code, message, cause?, data?}}`. */
function pageError(error: unknown): PageCommandReply {
  const source =
    typeof error === 'object' && error !== null
      ? (error as Record<string, unknown>)
      : null;
  const data: Record<string, unknown> = {};
  for (const field of STRUCTURED_ERROR_FIELDS) {
    if (source != null && source[field] !== undefined) {
      data[field] = plain(source[field]);
    }
  }
  return {
    error: {
      code:
        typeof source?.code === 'number' && Number.isInteger(source.code)
          ? source.code
          : -32000,
      message:
        source != null && typeof source.message === 'string'
          ? source.message
          : String(error),
      ...(typeof source?.cause === 'string' ? { cause: source.cause } : {}),
      ...(Object.keys(data).length === 0 ? {} : { data }),
    },
  };
}

/** A page value as the bridge's JSON carried it (realm objects never cross the IPC channel as they are). */
function plain(value: unknown): unknown {
  if (value === undefined) {
    return undefined;
  }
  try {
    const text = JSON.stringify(value);
    return text === undefined ? undefined : JSON.parse(text);
  } catch {
    return String(value);
  }
}

/** Frames a boot runs after its entry module failed to load (it can't become ready without a code fix). */
const ENTRY_FAILED_BOOT_FRAMES = 10;

/** A `clock_*` error with a stable code (sent to the parent as the request's error). */
export class ClockRequestError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** The core clock runtime's surface (FRAMEWORK_MCP_RUNTIME.clock, @iwsdk/core). */
interface CoreClock {
  version: number;
  prepare(req: unknown): unknown;
  start(handle: number, facts: unknown): void;
  afterFrame(handle: number, facts: unknown): unknown;
  finish(handle: number): unknown;
  release(handle: number): void;
  digest(): string;
  afterCommand(): void;
  redraw?(): boolean;
}

interface Budget {
  left: number;
  exhausted: boolean;
}

/** A page command from the parent (IPC `pageCommand`) and how to answer it. */
interface PageRequest {
  method: string;
  /** Set once it got a synthetic reply (`queued`/`pending`): its real reply then goes into the next report. */
  input: ClockInputRecord | null;
  answer(reply: PageCommandReply): void;
}

/** The cancel flag's Int32 slot in the control buffer the watchdog shares (see watchdog.ts). */
export const CONTROL_CANCEL = WatchdogSlots.CANCEL;

const LOG_LEVELS = ['debug', 'info', 'log', 'warn', 'error'] as const;

/** A module URL of @iwsdk/core as Vite serves it (`/node_modules/@iwsdk/core/…` or the optimized `@iwsdk_core.js`). */
const IWSDK_CORE_MODULE = /[/_]@?iwsdk[/_]core[/.]/;

/** set-gamepad-state button index for an app-visible gamepad button index, and its name (CLI-HELP Part 2). */

export interface AgentSessionOptions {
  page: PageHost;
  clock: ThreadClock;
  counters: MessageCounters;
  init: AgentClockInit;
  /** The shared control flags (cancel), written by the watchdog thread and by IPC `clockCancel`. */
  control: Int32Array;
  /** The page asked to navigate outside an advance (after the command that caused it replied). */
  onNavigation(event: ClockNavigationEvent): void;
  /** The clock facts changed (pushed to the parent: see `clockFacts` in protocol.ts). */
  onFacts?(facts: ClockChildStatus): void;
}

export class AgentSession {
  readonly page: PageHost;
  readonly clock: ThreadClock;
  private readonly counters: MessageCounters;
  private readonly init: AgentClockInit;
  private readonly control: Int32Array;
  private readonly slots: Float64Array;
  private readonly onNavigation: (event: ClockNavigationEvent) => void;
  private readonly onFacts: ((facts: ClockChildStatus) => void) | null;
  /** When the facts were last pushed during an advance (performance.now()). */
  private factsPushedAt = 0;

  frame = 0;
  frameTimeMs = 0;
  frameRateHz = FLAT_FRAME_RATE_HZ;
  ready = false;
  loadFired = false;
  /** Frame 0 (the page load) has run. */
  loaded = false;
  /** The boot segment is running (Vite's full reload restarts it). */
  private booting = false;
  private scriptsRunner: (() => Promise<void>) | null = null;

  /** Serializes everything that runs page code at a boundary. */
  private lock: Promise<unknown> = Promise.resolve();
  private busyDepth = 0;
  /** A command's settle is running (pushed as `clock status.settling`). */
  settling = false;

  /** The running segment's cost counters (the report's `cost`). */
  private segmentCost = {
    drawnAtStart: 0,
    redraws: 0,
    maxFrameWallMs: 0,
    roundsAtStart: 0,
  };
  private frameErrors: ClockError[] = [];
  private frameLogs: ClockLogEntry[] = [];
  private frameAudio = 0;
  private segmentAudio: ClockAudioStart[] | null = null;
  /** Errors and logs of the running segment (report). */
  private segmentErrors: ClockError[] | null = null;
  /** Why the end-of-advance image is missing (its draw threw), for the current report only. */
  private drawNote: string | null = null;
  private segmentLogs: ClockLogEntry[] | null = null;
  private segmentLogCounts: Record<string, number> | null = null;

  private inputSeq = 0;
  private lastInputId: string | null = null;
  private readonly inputs = new Map<string, ClockInputRecord>();
  private readonly doneInputs: string[] = [];
  private finishedInputs: ClockInputRecord[] = [];
  /** The XR session presenting when the segment began, and the frame it ended at during the segment. */
  private segmentXr: { session: object; endedAt: number | null } | null = null;
  private readonly pageRequests = new Map<number, PageRequest>();
  private pageRequestSeq = 0;

  private pendingNavigation: ClockNavigationEvent | null = null;
  codeChanged: Set<string> | null = null;
  /** Modules once updated in place. The dev server compares their content at every sync, so its notices add nothing. */
  private readonly hotModules = new Set<string>();
  private outdatedOptimizeSeen = false;

  private advancing:
    | (ClockAdvancing & {
        startedWall: number;
        frameStartWall: number;
        startFrame: number;
      })
    | null = null;
  private kept: {
    frame: number;
    width: number;
    height: number;
    rgba: Uint8Array;
    file: string;
  } | null = null;
  /** The image `browser screenshot` shows, and the frame and command count it was drawn at. */
  private shown: {
    frame: number;
    commands: number;
    width: number;
    height: number;
    rgba: Uint8Array;
  } | null = null;
  /** Commands that ran page code; each may have changed what the frozen frame looks like. */
  private commands = 0;
  private notes: Set<string>;

  constructor(options: AgentSessionOptions) {
    this.page = options.page;
    this.clock = options.clock;
    this.counters = options.counters;
    this.init = options.init;
    this.control = options.control;
    this.slots = new Float64Array(options.control.buffer);
    this.onNavigation = options.onNavigation;
    this.onFacts = options.onFacts ?? null;
    this.notes = options.clock.notes;
  }

  // --- hooks the page host calls ------------------------------------------------------------------------------

  /** The frame errors and logs belong to: during an interval, the frame that ends it. */
  private attributionFrame = 0;

  onLog(level: string, text: string, realm: string): void {
    const entry: ClockLogEntry = {
      frame: this.attributionFrame,
      realm,
      level,
      text,
    };
    this.frameLogs.push(entry);
    if (this.segmentLogs) {
      const lvl = level === 'trace' ? 'log' : level;
      this.segmentLogCounts![lvl] = (this.segmentLogCounts![lvl] ?? 0) + 1;
      this.segmentLogs.push(entry);
    }
  }

  onError(
    name: string,
    message: string,
    stack: string,
    realm: string,
  ): ClockError {
    const entry: ClockError = {
      frame: this.attributionFrame,
      realm,
      name,
      message,
      stack,
      at: firstLocation(stack),
    };
    this.frameErrors.push(entry);
    this.segmentErrors?.push(entry);
    return entry;
  }

  onAudioStart(node: string, contextTime: number, timeMs: number): void {
    this.frameAudio++;
    this.segmentAudio?.push({
      frame: this.attributionFrame,
      timeMs: round3(timeMs),
      node,
      contextTime: round3(contextTime),
    });
  }

  /** `location.reload()`, a navigation, or Vite's full reload before ready. */
  onNavigate(
    url: string,
    kind: ClockNavigationEvent['kind'],
    detail?: string,
  ): void {
    const why =
      detail ??
      (kind === 'reload'
        ? 'the app called location.reload()'
        : kind === 'navigate'
          ? `the app navigated to ${url}`
          : undefined);
    this.pendingNavigation ??= {
      url,
      kind,
      frame: this.frame,
      ...(why ? { detail: why } : {}),
    };
    if (!this.advancing && this.busyDepth === 0 && this.loaded) {
      // Outside every task (a script's own timer can't fire on agent time, so this is rare): report now.
      this.flushNavigation();
    }
  }

  /** A module or asset request answered 504 "Outdated Optimize Dep" (Vite's optimizer is about to reload). */
  onOutdatedOptimizeDep(): void {
    this.outdatedOptimizeSeen = true;
  }

  socketHooks(_url: URL, protocols: string[]): SocketHooks | null {
    if (protocols.includes('vite-hmr')) {
      return this.hmrHooks();
    }
    return null;
  }

  // --- segments -----------------------------------------------------------------------------------------------

  /**
   * The boot: `prepare` fetches the document and builds the realm (no page code); `runScripts` runs
   * frame 0, the page load. `--boot ready` then advances until ready within the budgets.
   */
  async boot(
    prepare: () => Promise<void>,
    runScripts: () => Promise<void>,
  ): Promise<ClockSegmentResult> {
    this.booting = true;
    return this.exclusive(async () => {
      const wallStart = performance.now();
      this.beginSegment();
      await this.drive(prepare());
      if (this.init.boot === 'none') {
        this.scriptsRunner = runScripts;
        return this.segmentResult({
          from: { frame: 0, timeMs: 0 },
          stop: { reason: 'duration', frame: 0 },
          wallStart,
          capture: { files: [], width: 0, height: 0 },
        });
      }
      let stop: ClockStop | null = await this.runFrameZero(runScripts);
      const deadlineWall = wallStart + this.init.bootBudget.wallMs;
      while (!stop) {
        if (this.ready) {
          stop = { reason: 'condition', frame: this.frame };
          break;
        }
        if (
          this.page.entryModuleFailed &&
          !this.outdatedOptimizeSeen &&
          this.frame >= ENTRY_FAILED_BOOT_FRAMES
        ) {
          // Nothing but a code fix makes this page ready: a few frames for what the failed load started, not the
          // whole budget. A load that failed on Vite's 504 "Outdated Optimize Dep" keeps booting: the optimizer's
          // reload restarts the boot.
          stop = {
            reason: 'duration',
            frame: this.frame,
            detail:
              "the app's entry module failed to load, so it can't become ready; fix the code, then `iwsdk browser reload`",
          };
          break;
        }
        if (
          this.frameTimeMs >= this.init.bootBudget.appMs ||
          performance.now() > deadlineWall
        ) {
          stop = {
            reason:
              performance.now() > deadlineWall ? 'wall_budget' : 'duration',
            frame: this.frame,
            detail: 'the app did not become ready within the boot budget',
          };
          break;
        }
        await this.interval({ left: DELIVERY_BUDGET, exhausted: false }, false);
        this.updateReady();
        stop = this.takeNavigationStop();
      }
      this.afterCommand();
      const capture = (stop.reason === 'navigation' || stop.reason === 'restart'
        ? null
        : await this.captureLast(this.init.captureDir, 'boot', true)) ?? {
        files: [],
        width: 0,
        height: 0,
      };
      return this.segmentResult({
        from: { frame: 0, timeMs: 0 },
        stop,
        wallStart,
        capture,
      });
    }).finally(() => {
      this.booting = false;
    });
  }

  /** Runs one advance (CLI-HELP `clock advance`). */
  async advance(req: ClockAdvanceRequest): Promise<ClockSegmentResult> {
    return this.exclusive(async () => {
      const wallStart = performance.now();
      const pausedAtStart = this.slots[WatchdogSlots.PAUSED_MS]!;
      const from = { frame: this.frame, timeMs: this.frameTimeMs };
      this.assertCanAdvance();
      const { endFrame, endTimeMs } = this.target(req);
      this.checkCapturePlan(req, endFrame, endTimeMs);
      const noop =
        (endFrame !== null && endFrame <= this.frame && this.loaded) ||
        (endTimeMs !== null &&
          endTimeMs <= this.frameTimeMs + 1e-6 &&
          this.loaded);
      this.beginSegment();
      const conditions = this.prepareConditions(req);
      const traces: Array<
        Array<{ frame: number; timeMs: number; value: unknown }>
      > = req.trace.map(() => []);
      fs.mkdirSync(req.outputDir, { recursive: true });
      const captureFiles: string[] = [];
      // Armed only once the request is accepted: a refused advance must not leave a wall deadline for the
      // watchdog to apply to later commands (the finally below clears these).
      // A cancel sent for this advance before it began stays (it names this advance); any other is stale.
      const pendingCancel = Atomics.load(this.control, CONTROL_CANCEL);
      if (req.cancelSeq === undefined || pendingCancel !== req.cancelSeq) {
        Atomics.store(this.control, CONTROL_CANCEL, 0);
        this.slots[WatchdogSlots.CANCEL_AT] = 0;
      }
      this.slots[WatchdogSlots.WALL_DEADLINE] = wallStart + req.wallBudgetMs;
      let stop: ClockStop | null = noop
        ? { reason: 'duration', frame: this.frame }
        : null;
      this.advancing = {
        frame: this.frame,
        // A time length ends at a frame known now unless the frame rate changes (entering XR): an estimate then.
        endsByFrame:
          endFrame ??
          (endTimeMs === null
            ? null
            : this.frame +
              Math.max(
                0,
                Math.ceil(
                  ((endTimeMs - this.frameTimeMs) * this.frameRateHz) / 1000 -
                    1e-6,
                ),
              )),
        wallMs: 0,
        wallBudgetMs: req.wallBudgetMs,
        framesPerWallSecond: 0,
        currentFrameWallMs: 0,
        unmet: [],
        startedWall: wallStart,
        frameStartWall: wallStart,
        startFrame: this.frame,
      };
      const facts0 = this.facts(true);
      conditions.start(facts0);
      try {
        if (!stop && !this.loaded) {
          // --boot none: this advance runs the page load first (frame 0).
          stop = await this.runFrameZero(
            this.scriptsRunner ?? (async () => {}),
          );
          this.scriptsRunner = null;
          if (!stop) {
            stop = this.observe(conditions, traces, endFrame, endTimeMs);
          }
        }
        let budgetCaptures = 0;
        let capturesCapped = false;
        while (!stop) {
          if (Atomics.load(this.control, CONTROL_CANCEL) !== 0) {
            stop = { reason: 'cancelled', frame: this.frame };
            break;
          }
          if (this.wallUsed(wallStart, pausedAtStart) > req.wallBudgetMs) {
            stop = { reason: 'wall_budget', frame: this.frame };
            break;
          }
          const nextFrame = this.frame + 1;
          const every = req.capture.mode === 'every' ? req.capture.every : 0;
          // `every:N` draws its frames whether or not they are written (drawing is part of the run).
          const planned = every > 0 && (nextFrame - from.frame) % every === 0;
          let write = planned && req.writeCapture;
          if (write && budgetCaptures >= MAX_CAPTURES_PER_ADVANCE) {
            // Time has moved: the advance runs to its end and draws the same frames; only the
            // images past the limit are not written.
            write = false;
            if (!capturesCapped) {
              capturesCapped = true;
              this.notes.add(
                `--capture every:${every} reached the ${MAX_CAPTURES_PER_ADVANCE}-image limit at frame ${nextFrame} (the frame rate rose during the advance, e.g. entering XR); the remaining every:${every} frames were drawn but not written.`,
              );
            }
          }
          this.advancing.frameStartWall = performance.now();
          const pixels = await this.interval(
            { left: DELIVERY_BUDGET, exhausted: false },
            planned,
            write,
          );
          this.advancing.frame = this.frame;
          this.advancing.currentFrameWallMs =
            performance.now() - this.advancing.frameStartWall;
          if (performance.now() - this.factsPushedAt >= FACTS_PUSH_MS) {
            this.pushFacts();
          }
          this.segmentCost.maxFrameWallMs = Math.max(
            this.segmentCost.maxFrameWallMs,
            this.advancing.currentFrameWallMs,
          );
          if (pixels) {
            budgetCaptures++;
            const file = path.join(
              req.outputDir,
              `f${String(this.frame).padStart(6, '0')}.png`,
            );
            fs.writeFileSync(
              file,
              encodePng(pixels.width, pixels.height, pixels.rgba),
            );
            captureFiles.push(file);
            this.keep(pixels, file);
          }
          stop = this.observe(conditions, traces, endFrame, endTimeMs);
        }
      } catch (error) {
        if (error instanceof ClockStalledError) {
          stop = {
            reason: 'stalled',
            frame: this.frame,
            detail: error.message,
            stack: error.where ?? 'no JS stack: waiting on host work',
          };
        } else {
          throw error;
        }
      } finally {
        this.advancing = null;
        this.slots[WatchdogSlots.WALL_DEADLINE] = 0;
        this.slots[WatchdogSlots.CANCEL_AT] = 0;
      }
      const finished = conditions.finish(stop);
      this.afterCommand();
      // A navigation stop still has the old page's last frame (the new page loads in a fresh child).
      const last =
        stop.reason === 'stalled' || req.capture.mode === 'none'
          ? null
          : await this.captureLast(
              req.outputDir,
              req.fileStem,
              req.writeCapture,
            );
      const files = [...captureFiles];
      if (last && last.files.length && !files.includes(last.files[0]!)) {
        files.push(last.files[0]!);
      }
      const traceSummaries = this.writeTraces(req, finished.trace, traces);
      const result = await this.segmentResult({
        from,
        stop,
        wallStart,
        capture: {
          files,
          width: last?.width ?? this.kept?.width ?? 0,
          height: last?.height ?? this.kept?.height ?? 0,
        },
        trace: traceSummaries,
        ecs: finished.ecs,
      });
      return result;
    });
  }

  /**
   * A task at the boundary (an input, an evaluation, a selector click): run, settle, after-command hook. A task whose
   * result waits on app time (a promise only a timer or a frame would resolve) fails with `clock_owns_time`.
   */
  commandTask<T>(fn: () => T | Promise<T>): Promise<T> {
    return this.exclusive(async () => {
      this.commands++;
      let started!: Promise<T>;
      await this.run(() => {
        started = Promise.resolve(fn());
      });
      let settled = false;
      let value: T | undefined;
      let failure: unknown = null;
      started.then(
        (v) => {
          settled = true;
          value = v;
        },
        (e) => {
          settled = true;
          failure = e ?? new Error('failed');
        },
      );
      await this.settleCommand();
      // Host work may resolve the task only after a few microtask turns.
      for (let i = 0; i < 5 && !settled; i++) {
        await new Promise((resolve) => setImmediate(resolve));
        await this.settleCommand();
      }
      this.afterCommand();
      if (!settled) {
        throw new ClockRequestError(
          'clock_owns_time',
          'This did not finish at the boundary: it waits for app time (a timer or a frame, which only `iwsdk clock advance` moves) or for something that never happens. If it waits for time, run `iwsdk clock advance 1f` (or as long as it waits, e.g. `iwsdk clock advance 500ms`), then read the value.',
        );
      }
      if (failure != null) {
        throw failure;
      }
      return value as T;
    });
  }

  /**
   * Applies edited system files on the running page, between commands. Each file's footer hands its new classes to
   * the page's `hotSystems`, which says what became of them.
   */
  async hotUpdate(request: HotUpdateRequest): Promise<HotUpdateResult> {
    const realm = this.page.realm;
    const hotSystems = this.page.mcpRuntime()?.hotSystems;
    if (!realm || !hotSystems) {
      return { kind: 'reload', reason: 'the page has no hot systems' };
    }
    const systems: string[] = [];
    // The files before this one already run their new version: only a new page is all old or all new.
    const partial = (file: string, message: string): HotUpdateResult => ({
      kind: 'reload',
      reason: `${file} failed after other edited files were updated: ${message}`,
    });
    const { loaded, undo } = realm.forgetModules(request.stale);
    for (const [i, file] of request.files.entries()) {
      const url = loaded.get(request.urls[i]!);
      if (!url) {
        return { kind: 'reload', reason: `${file} is not loaded on this page` };
      }
      hotSystems.takeOutcome(file);
      try {
        await this.commandTask(() => realm.importModule(url));
      } catch (error) {
        undo();
        if (error instanceof ClockStalledError) {
          throw error;
        }
        const message = error instanceof Error ? error.message : String(error);
        return i > 0 ? partial(file, message) : { kind: 'error', message };
      }
      const outcome = hotSystems.takeOutcome(file) ?? {
        kind: 'reload' as const,
        reason: `${file} no longer exports systems`,
      };
      if (outcome.kind !== 'updated') {
        undo();
        return i > 0 && outcome.kind === 'error'
          ? partial(file, outcome.message)
          : outcome;
      }
      systems.push(...outcome.systems);
    }
    for (const url of request.stale) {
      this.hotModules.add(url);
      this.codeChanged?.delete(url);
    }
    if (this.codeChanged?.size === 0) {
      this.codeChanged = null;
    }
    this.pushFacts();
    return { kind: 'updated', systems };
  }

  /**
   * A runtime command from the parent (IPC `pageCommand`): the page's shared dispatcher (`__IWSDK_PAGE_DISPATCH`,
   * the browser bridge's) runs at the boundary, then the settle and the after-command hook. A command still
   * unanswered after its settle needs app time: it is answered `{queued|pending, input}` and its real reply goes into
   * the next report's `inputs`. Answers the JSON-RPC payload the bridge would have sent.
   */
  pageCommand(
    method: string,
    params: Record<string, unknown>,
  ): Promise<PageCommandReply> {
    return new Promise<PageCommandReply>((resolve) => {
      const request: PageRequest = { method, input: null, answer: resolve };
      const id = ++this.pageRequestSeq;
      void this.exclusive(async () => {
        const dispatch = (this.page.realm?.global as Record<string, any>)
          ?.__IWSDK_PAGE_DISPATCH as
          | ((m: string, p: Record<string, unknown>) => unknown)
          | undefined;
        if (typeof dispatch !== 'function') {
          resolve(
            pageError(
              new ClockRequestError(
                'clock_app_not_ready',
                "The page's dev runtime has not started (no command dispatcher yet): if the app is still loading, run `iwsdk clock advance 1f` first; otherwise read the startup report's errors.",
              ),
            ),
          );
          return;
        }
        this.pageRequests.set(id, request);
        let started: Promise<unknown> | null = null;
        await this.run(() => {
          try {
            started = Promise.resolve(dispatch(method, params));
          } catch (error) {
            started = Promise.reject(error);
          }
        });
        started!.then(
          (value) => this.pageRequestDone(id, { result: plain(value) }),
          (error) => this.pageRequestDone(id, pageError(error)),
        );
        await this.settleCommand();
        // Host work may resolve the dispatch only after a few microtask turns.
        for (let i = 0; i < 5 && this.pageRequests.has(id); i++) {
          await new Promise((r) => setImmediate(r));
        }
        this.afterCommand();
        this.answerOpenRequest(id);
      }).catch((error) => {
        this.pageRequests.delete(id);
        resolve(pageError(error));
      });
    });
  }

  /** A page command's dispatch settled: its answer, or (answered `queued`/`pending` already) its input's result. */
  private pageRequestDone(id: number, reply: PageCommandReply): void {
    const request = this.pageRequests.get(id);
    if (!request) {
      return;
    }
    this.pageRequests.delete(id);
    if (!request.input) {
      request.answer(reply);
      return;
    }
    const record = request.input;
    record.doneAtFrame = this.frame;
    if ('error' in reply) {
      record.error = reply.error;
    } else {
      record.result = reply.result;
    }
    this.inputs.delete(record.input);
    this.doneInputs.push(record.input);
    this.finishedInputs.push(record);
  }

  /** Pushes the clock facts to the parent (protocol `clockFacts`). */
  pushFacts(): void {
    if (!this.onFacts) {
      return;
    }
    this.factsPushedAt = performance.now();
    try {
      this.onFacts(this.status());
    } catch {
      // The realm is going away: the next push says it.
    }
  }

  /**
   * A page whose load failed (its entry module, or World.create) can't become ready without a code fix: an advance
   * there would only run a broken page, so it answers clock_app_not_ready. A page that is still starting (or frozen
   * by `--boot none`) advances.
   */
  private assertCanAdvance(): void {
    if (!this.loaded || this.ready) {
      return;
    }
    if (this.page.entryModuleFailed) {
      throw new ClockRequestError(
        'clock_app_not_ready',
        "The app's entry module failed to load, so the app can't start: read `.clock.errors` of the startup report (or the last report), fix the code, then run `iwsdk browser reload`.",
      );
    }
    const initError = this.page.mcpRuntime()?.initError;
    if (initError) {
      throw new ClockRequestError(
        'clock_app_not_ready',
        `The app's World failed to start (${initError}): read \`.clock.errors\` of the startup report (or the last report), fix it, then run \`iwsdk browser reload\`.`,
      );
    }
  }

  /** Reads that run no app code beyond the call itself (`status`, DOM snapshot): no settle. */
  read<T>(fn: () => T): T {
    return fn();
  }

  status(): ClockChildStatus {
    const realm = this.page.realm;
    const g = realm?.global as Record<string, any> | undefined;
    const device = g?.IWER_DEVICE;
    const session = device?.activeSession;
    return {
      page: this.init.page,
      frame: this.frame,
      timeMs: round3(this.frameTimeMs),
      // The rate the next frames run at (an XR session entered since the last frame already counts).
      frameRateHz: this.advancing
        ? this.frameRateHz
        : this.sessionFrameRateHz(),
      dateMs: this.clock.dateBaseMs + this.frameTimeMs,
      ready: this.ready,
      settling: this.settling,
      xr: {
        presenting: Boolean(session && !session.ended),
        inputMode: device
          ? String(device.primaryInputMode ?? '') || null
          : null,
      },
      pendingInputs: [...this.inputs.values()],
      held: this.held(),
      lastCapture: this.kept
        ? { frame: this.kept.frame, file: this.kept.file }
        : null,
      codeChanged: this.codeChanged ? [...this.codeChanged] : null,
      advancing: this.advancing
        ? {
            frame: this.advancing.frame,
            endsByFrame: this.advancing.endsByFrame,
            wallMs: Math.round(performance.now() - this.advancing.startedWall),
            wallBudgetMs: this.advancing.wallBudgetMs,
            framesPerWallSecond: round3(
              (this.advancing.frame - this.advancing.startFrame) /
                Math.max(
                  0.001,
                  (performance.now() - this.advancing.startedWall) / 1000,
                ),
            ),
            currentFrameWallMs: Math.round(
              performance.now() - this.advancing.frameStartWall,
            ),
            unmet: this.advancing.unmet,
          }
        : null,
      lastInput: this.lastInputId,
    };
  }

  /**
   * The image of the frame the page is frozen at (`browser screenshot`). No time moves: when the last image is older
   * (an advance with `--capture none`, or a command that changed the page since), the frozen frame is drawn again,
   * as at the end of an advance.
   */
  currentFrame(): Promise<{
    width: number;
    height: number;
    rgba: Uint8Array;
    frame: number;
  }> {
    return this.exclusive(async () => {
      if (
        this.shown?.frame === this.frame &&
        this.shown.commands === this.commands
      ) {
        return this.shown;
      }
      const { pixels } = this.frame
        ? await this.run(() => this.page.drawAndRead(this.frame))
        : { pixels: null };
      if (!pixels) {
        throw new ClockRequestError(
          'clock_no_frame',
          `Frame ${this.frame} could not be drawn; run \`iwsdk clock advance 1f\` to draw the next one.`,
        );
      }
      this.show(pixels);
      return this.shown!;
    });
  }

  /** A task, a boot or an advance is running. */
  get busy(): boolean {
    return this.busyDepth > 0;
  }

  // --- internals: scheduling ----------------------------------------------------------------------------------

  /** Runs page code as a macrotask (see the file comment), marked for the watchdog while it runs. */
  private run<T>(fn: () => T): Promise<T> {
    return inTask(() => this.watched(fn));
  }

  /**
   * Runs `fn` marked for the watchdog: a loop inside it (page code, or a `js` condition or trace evaluated between
   * frames) is stopped as `stalled`, with its stack.
   */
  private watched<T>(fn: () => T): T {
    const outer = this.slots[WatchdogSlots.DEPTH]!;
    if (outer === 0) {
      this.slots[WatchdogSlots.ENTERED_AT] = performance.now();
    }
    this.slots[WatchdogSlots.DEPTH] = outer + 1;
    try {
      return fn();
    } finally {
      this.slots[WatchdogSlots.DEPTH] = outer;
      if (outer === 0) {
        this.slots[WatchdogSlots.ENTERED_AT] = 0;
      }
    }
  }

  /**
   * When a worker round with no word from the worker since `since` is stalled: the watchdog's stuck-frame rule
   * applied to the worker, whose thread the watchdog doesn't watch. The later of 15 s after `since`
   * and 10 s after the trigger (the cancel, the wall budget's expiry, or 50 s after `since`): 60 s at most.
   */
  workerStallAt(since: number): number {
    const cancelAt = this.slots[WatchdogSlots.CANCEL_AT]!;
    const deadline = this.slots[WatchdogSlots.WALL_DEADLINE]!;
    const trigger = Math.min(
      cancelAt > 0 ? cancelAt : Infinity,
      deadline > 0 ? deadline : Infinity,
      since + STALL_MS - 10_000,
    );
    return Math.max(trigger + 10_000, since + 15_000);
  }

  /** Real time an advance has used, debugger pauses excluded. */
  private wallUsed(start: number, pausedAtStart: number): number {
    return (
      performance.now() -
      start -
      (this.slots[WatchdogSlots.PAUSED_MS]! - pausedAtStart)
    );
  }

  private async exclusive<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.lock.then(async () => {
      this.busyDepth++;
      try {
        const value = await fn();
        // Before the reply: the parent's facts are current when it hears the answer, and a navigation the task
        // started is already in its mailbox (it loads the next page once the operation has answered).
        this.pushFacts();
        if (this.busyDepth === 1) {
          this.flushNavigation(true);
        }
        return value;
      } finally {
        this.busyDepth--;
        // A navigation that started after the task (a handler its settle ran later).
        setImmediate(() => this.flushNavigation());
      }
    });
    this.lock = run.catch(() => {});
    return run;
  }

  private flushNavigation(atTaskEnd = false): void {
    if (
      (this.busyDepth > 0 && !atTaskEnd) ||
      this.advancing ||
      !this.pendingNavigation ||
      !this.loaded
    ) {
      return;
    }
    const nav = this.pendingNavigation;
    this.pendingNavigation = null;
    this.onNavigation(nav);
  }

  /** Waits for `promise` while settling whatever host work it needs (no time moves). */
  private async drive<T>(promise: Promise<T>): Promise<T> {
    let done = false;
    let value: T | undefined;
    let failure: unknown = null;
    promise.then(
      (v) => {
        done = true;
        value = v;
      },
      (e) => {
        done = true;
        failure = e ?? new Error('failed');
      },
    );
    let idle = 0;
    while (!done) {
      const before = this.clock.ops.deliveries;
      await this.settle({ left: DELIVERY_BUDGET, exhausted: false });
      if (done) {
        break;
      }
      if (
        this.clock.ops.deliveries === before &&
        this.clock.ops.openCount === 0
      ) {
        await new Promise((resolve) => setImmediate(resolve));
        if (++idle > 200) {
          return Promise.reject(
            new Error(
              'the page load is waiting on something that never arrives',
            ),
          );
        }
      } else {
        idle = 0;
      }
    }
    if (failure) {
      throw failure;
    }
    return value as T;
  }

  /**
   * Frame 0: the document's scripts, DOMContentLoaded and load, with settles. If the load waits on time (a module
   * awaiting a timer), frames run until it finishes, as they would in a browser.
   */
  private async runFrameZero(
    runScripts: () => Promise<void>,
  ): Promise<ClockStop | null> {
    let done = false;
    let failure: unknown = null;
    void this.run(() => {
      runScripts().then(
        () => (done = true),
        (e) => {
          done = true;
          failure = e;
        },
      );
    });
    let idle = 0;
    while (!done) {
      const before = this.clock.ops.deliveries;
      await this.settle({ left: DELIVERY_BUDGET, exhausted: false });
      const nav = this.takeNavigationStop();
      if (nav) {
        return nav;
      }
      if (done) {
        break;
      }
      if (
        this.clock.ops.deliveries === before &&
        this.clock.ops.openCount === 0
      ) {
        await new Promise((resolve) => setImmediate(resolve));
        if (++idle > 20) {
          // The load waits on time: let frames run.
          await this.interval(
            { left: DELIVERY_BUDGET, exhausted: false },
            false,
          );
          idle = 0;
        }
      } else {
        idle = 0;
      }
    }
    this.loaded = true;
    this.loadFired = true;
    if (failure) {
      this.notes.add(
        `The page load failed: ${String((failure as Error)?.message ?? failure)}`,
      );
    }
    await this.settle({ left: DELIVERY_BUDGET, exhausted: false });
    this.updateReady();
    return this.takeNavigationStop();
  }

  /**
   * One frame interval. `draw`: the app is asked to draw the frame (`--capture every:N`); `read`: its pixels
   * are read inside the frame and returned (false when no images are written; the same frames are drawn).
   */
  private async interval(
    budget: Budget,
    draw: boolean,
    read = draw,
  ): Promise<{ width: number; height: number; rgba: Uint8Array } | null> {
    this.frameErrors = [];
    this.frameLogs = [];
    this.frameAudio = 0;
    this.clock.ops.loadingStarted = 0;
    this.attributionFrame = this.frame + 1;
    this.slots[WatchdogSlots.FRAME] = this.frame + 1;
    const period = 1000 / this.frameRateHz;
    const next = this.frameTimeMs + period;
    const workers = () => this.page.workersNatives;
    // 1. Timer slices up to the frame time.
    for (;;) {
      if (budget.left <= 0) {
        if (!budget.exhausted) {
          budget.exhausted = true;
          this.notes.add(
            `More than ${DELIVERY_BUDGET} timer callbacks and completions ran between two frames (a loop at one instant?); the rest ran in the next frame.`,
          );
        }
        break;
      }
      const pageDue = this.clock.timers.nextDue();
      const workerDue = workers()?.childrenNextDue() ?? null;
      const due = Math.min(pageDue ?? Infinity, workerDue ?? Infinity);
      if (!Number.isFinite(due) || due > next + 1e-9) {
        break;
      }
      this.clock.timeMs = Math.max(this.clock.timeMs, due);
      const fired = await this.run(() =>
        this.clock.timers.fireDue(this.clock.timeMs, budget.left),
      );
      budget.left -= fired;
      await this.settle(budget);
      if (
        fired === 0 &&
        pageDue !== undefined &&
        pageDue <= this.clock.timeMs
      ) {
        // Only cancelled entries were due.
        continue;
      }
      if (
        fired === 0 &&
        (pageDue === undefined || pageDue > this.clock.timeMs)
      ) {
        // A worker timer: its round ran in the settle. Make sure time moves past it.
        if ((workers()?.childrenNextDue() ?? Infinity) <= this.clock.timeMs) {
          break;
        }
      }
    }
    // 3. The frame.
    this.clock.timeMs = next;
    this.frameTimeMs = next;
    this.frame++;
    const mcp = this.page.mcpRuntime();
    if (draw && mcp?.requestRender) {
      this.page.realm?.call(() => void mcp.requestRender!(1));
    }
    const pixels = await this.run(() =>
      this.page.runAgentFrame(next, this.frame, draw && read),
    );
    await this.settle(budget);
    this.updateFrameRate();
    this.updateReady();
    return pixels;
  }

  /**
   * Delivers everything outstanding, workers included, until nothing is left (or the budget runs out). Host work
   * first (ops are waited for and delivered in waves), then messages (once nothing is in flight), then worker rounds.
   */
  private async settle(budget: Budget): Promise<void> {
    const workers = () => this.page.workersNatives;
    while (budget.left > 0) {
      await this.clock.ops.waitOpen();
      let n = await this.run(() => this.clock.ops.deliverWave(budget.left));
      budget.left -= n;
      if (n > 0) {
        continue;
      }
      await this.counters.settle(this.notes);
      if (this.clock.ops.openCount > 0 || this.clock.ops.hasDeliverable()) {
        // A woken Atomics.waitAsync became an op while messages settled: host work goes first, as always.
        continue;
      }
      n = await this.run(() => workers()?.deliverInbox(budget.left) ?? 0);
      budget.left -= n;
      if (n > 0) {
        continue;
      }
      const w = workers();
      if (w && w.liveWorkers() > 0) {
        n = await w.runRounds(this.clock.timeMs, Math.max(1, budget.left));
        budget.left -= n;
        await this.counters.settle(this.notes);
        const m = await this.run(() => w.deliverInbox(budget.left));
        budget.left -= m;
        if (n + m > 0) {
          continue;
        }
      }
      if (this.clock.ops.openCount === 0 && !this.clock.ops.hasDeliverable()) {
        break;
      }
    }
  }

  /** A command's settle. A long one (a dev-server compile) is heard by the parent: its facts each second. */
  private async settleCommand(): Promise<void> {
    this.settling = true;
    const heartbeat = setInterval(() => this.pushFacts(), 1000);
    try {
      await this.settle({ left: DELIVERY_BUDGET, exhausted: false });
    } finally {
      clearInterval(heartbeat);
      this.settling = false;
    }
  }

  private updateReady(): void {
    if (this.ready) {
      return;
    }
    const mcp = this.page.mcpRuntime();
    if (mcp) {
      // A World whose creation failed (initError: a level or asset that didn't load) is initialized but not ready.
      this.ready = mcp.initialized === true && !mcp.initError;
      return;
    }
    // Without a World yet: a page that loaded @iwsdk/core is ready only once its World starts (it may create it
    // after `load`); a page whose entry module failed (an import or compile error, often before core loads) is not
    // ready; any other page without IWSDK is ready at `load`.
    this.ready =
      this.loadFired &&
      !this.page.entryModuleFailed &&
      !(this.page.realm?.loadedModule(IWSDK_CORE_MODULE) ?? false);
  }

  private updateFrameRate(): void {
    this.frameRateHz = this.sessionFrameRateHz();
  }

  /** The rate the next frames run at: the XR session's while one is active, else the flat view's. */
  private sessionFrameRateHz(): number {
    const g = this.page.realm?.global as Record<string, any> | undefined;
    const session = g?.IWER_DEVICE?.activeSession;
    if (session && !session.ended) {
      const rate = Number(session.frameRate);
      return Number.isFinite(rate) && rate > 0
        ? rate
        : DEFAULT_XR_FRAME_RATE_HZ;
    }
    return FLAT_FRAME_RATE_HZ;
  }

  private takeNavigationStop(): ClockStop | null {
    const nav = this.pendingNavigation;
    if (!nav) {
      return null;
    }
    this.pendingNavigation = null;
    if (nav.kind === 'restart') {
      return {
        reason: 'restart',
        frame: this.frame,
        url: nav.url,
        detail: nav.detail ?? 'dependency optimizer reload',
      };
    }
    return {
      reason: 'navigation',
      frame: this.frame,
      url: nav.url,
      ...(nav.detail ? { detail: nav.detail } : {}),
    };
  }

  // --- internals: conditions ----------------------------------------------------------------------------------

  private target(req: ClockAdvanceRequest): {
    endFrame: number | null;
    endTimeMs: number | null;
  } {
    const { length } = req;
    if (length.unit === 'f') {
      const endFrame = length.absolute
        ? length.value
        : this.frame + length.value;
      if (length.absolute && endFrame < this.frame) {
        throw new ClockRequestError(
          'clock_bad_length',
          `@${length.value}f is in the past: this page is at frame ${this.frame}`,
        );
      }
      if (
        length.absolute &&
        (endFrame - this.frame) * (1000 / this.frameRateHz) > MAX_LENGTH_MS
      ) {
        throw new ClockRequestError(
          'clock_bad_length',
          `${length.text} is more than 600s ahead`,
        );
      }
      return { endFrame, endTimeMs: null };
    }
    const endTimeMs = length.absolute
      ? length.value
      : this.frameTimeMs + length.value;
    // Times round up to whole frames: a time after the previous frame's is the current frame (a no-op), so the
    // report's rounded `timeMs` names the frame it came from.
    const previousFrameMs =
      this.frame > 0 ? this.frameTimeMs - 1000 / this.frameRateHz : -Infinity;
    if (length.absolute && endTimeMs <= previousFrameMs + 1e-6) {
      throw new ClockRequestError(
        'clock_bad_length',
        `${length.text} is in the past: this page is at ${round3(this.frameTimeMs)} ms (frame ${this.frame})`,
      );
    }
    if (length.absolute && endTimeMs - this.frameTimeMs > MAX_LENGTH_MS) {
      throw new ClockRequestError(
        'clock_bad_length',
        `${length.text} is more than 600s ahead`,
      );
    }
    return { endFrame: null, endTimeMs };
  }

  /**
   * `--capture every:N` over the whole length must stay within the image limit; checked before any time moves, at
   * the rate the advance will run at (an XR session that started since the last frame already sets it). A rate
   * change during the advance is not refused: past the limit, frames are drawn but not written (see advance).
   */
  private checkCapturePlan(
    req: ClockAdvanceRequest,
    endFrame: number | null,
    endTimeMs: number | null,
  ): void {
    if (req.capture.mode !== 'every' || !req.writeCapture) {
      return;
    }
    const frames =
      endFrame !== null
        ? endFrame - this.frame
        : Math.ceil(
            (endTimeMs! - this.frameTimeMs) /
              (1000 / Math.max(this.frameRateHz, this.sessionFrameRateHz())) -
              1e-6,
          );
    const every = req.capture.every;
    if (Math.floor(Math.max(0, frames) / every) > MAX_CAPTURES_PER_ADVANCE) {
      throw new ClockRequestError(
        'clock_too_many_captures',
        `--capture every:${every} over ${req.length.text} would write more than ${MAX_CAPTURES_PER_ADVANCE} images; use a larger N or a shorter length`,
      );
    }
  }

  private coreClock(): CoreClock | null {
    const mcp = this.page.mcpRuntime() as { clock?: CoreClock } | null;
    const clock = mcp?.clock;
    return clock && typeof clock.prepare === 'function' ? clock : null;
  }

  /** Calls into the core clock with JSON in and out (no realm objects cross). */
  private coreCall<T>(
    fn: (clock: CoreClock, json: (v: unknown) => unknown) => unknown,
  ): T | null {
    const clock = this.coreClock();
    const realm = this.page.realm;
    if (!clock || !realm) {
      return null;
    }
    const RealmJSON = realm.global.JSON as JSON;
    const json = (v: unknown) => RealmJSON.parse(JSON.stringify(v));
    let text: string | undefined;
    let thrown: unknown = null;
    realm.call(() =>
      this.watched(() => {
        try {
          const out = fn(clock, json);
          text = out === undefined ? undefined : RealmJSON.stringify(out);
        } catch (error) {
          thrown = error;
        }
      }),
    );
    if (thrown) {
      throw new ClockRequestError(
        'clock_condition_failed',
        `the app's clock evaluator failed: ${String((thrown as Error)?.message ?? thrown)}`,
      );
    }
    return text === undefined ? null : (JSON.parse(text) as T);
  }

  private prepareConditions(req: ClockAdvanceRequest): ConditionSet {
    const frameMs = 1000 / this.frameRateHz;
    const host: HostCondition[] = [];
    const coreUntil: string[] = [];
    const coreIndex: number[] = [];
    req.until.forEach((text, index) => {
      if (/[\r\n]/.test(text)) {
        throw new ClockRequestError(
          'clock_bad_condition',
          `--until ${index + 1} spans several lines; a condition is one line`,
        );
      }
      const parsed = parseHostCondition(text, index, this.lastInputId, frameMs);
      if (parsed) {
        host.push(parsed);
      } else {
        coreUntil.push(text);
        coreIndex.push(index);
      }
    });
    let handle: number | null = null;
    if (coreUntil.length > 0 || req.trace.length > 0) {
      if (!this.coreClock()) {
        const mcp = this.page.mcpRuntime();
        throw new ClockRequestError(
          'clock_app_not_ready',
          mcp
            ? "this app's @iwsdk/core has no agent-time condition evaluator; update @iwsdk/core, or use --until error / log / ready / quiet / input conditions only"
            : this.page.entryModuleFailed
              ? "the app's entry module failed to load (see the errors of the startup report or the last report): ECS conditions and traces need a World. Fix the code, then `iwsdk browser reload`"
              : 'the app has not started yet (no IWSDK world): ECS conditions and traces need it. Run `iwsdk clock advance 30s --until ready` first',
        );
      }
      const prepared = this.coreCall<{
        ok: boolean;
        handle?: number;
        error?: {
          code: string;
          message: string;
          until?: number;
          trace?: number;
        };
      }>((clock, json) =>
        clock.prepare(
          json({
            until: coreUntil,
            trace: req.trace,
            allowUnloaded: req.allowUnloaded,
            lastInput: this.lastInputId,
          }),
        ),
      );
      if (!prepared?.ok || prepared.handle === undefined) {
        const error = prepared?.error;
        const where =
          error?.until !== undefined
            ? ` (--until ${coreIndex[error.until]!}: ${req.until[coreIndex[error.until]!]})`
            : error?.trace !== undefined
              ? ` (--trace ${error.trace}: ${req.trace[error.trace]})`
              : '';
        throw new ClockRequestError(
          error?.code ?? 'clock_bad_condition',
          `${error?.message ?? 'the condition could not be prepared'}${where}`,
        );
      }
      handle = prepared.handle;
    }
    return new ConditionSet(this, host, handle, coreIndex, req.trace.length);
  }

  /** @internal ConditionSet's access to the core clock. */
  callCore<T>(
    fn: (clock: CoreClock, json: (v: unknown) => unknown) => unknown,
  ): T | null {
    return this.coreCall<T>(fn);
  }

  facts(atStart = false): HostFacts {
    return {
      frame: this.frame,
      timeMs: this.frameTimeMs,
      ready: this.ready,
      quiet: atStart ? true : this.clock.ops.loadingStarted === 0,
      inputsDone: [...this.doneInputs],
      pendingInputs: [...this.inputs.keys()],
      audioStarts: atStart ? 0 : this.frameAudio,
      errors: atStart
        ? []
        : this.frameErrors.map((e) => ({ name: e.name, message: e.message })),
      logs: atStart
        ? []
        : this.frameLogs.map((l) => ({
            level: l.level === 'trace' ? 'log' : l.level,
            text: l.text,
          })),
    };
  }

  private observe(
    conditions: ConditionSet,
    traces: Array<Array<{ frame: number; timeMs: number; value: unknown }>>,
    endFrame: number | null,
    endTimeMs: number | null,
  ): ClockStop | null {
    const facts = this.facts();
    const outcome = conditions.afterFrame(facts);
    if (outcome.samples) {
      outcome.samples.forEach((value, i) =>
        traces[i]?.push({
          frame: this.frame,
          timeMs: round3(this.frameTimeMs),
          value,
        }),
      );
    }
    if (this.advancing) {
      this.advancing.unmet = conditions.liveUnmet();
    }
    const nav = this.takeNavigationStop();
    if (nav) {
      return nav;
    }
    if (outcome.conditionError) {
      return {
        reason: 'condition_error',
        frame: this.frame,
        error: outcome.conditionError,
      };
    }
    if (outcome.fired && outcome.fired.length > 0) {
      return {
        reason: 'condition',
        frame: this.frame,
        fired: outcome.fired,
        errorFired: outcome.errorFired,
      };
    }
    if (endFrame !== null && this.frame >= endFrame) {
      return { reason: 'duration', frame: this.frame };
    }
    if (endTimeMs !== null && this.frameTimeMs >= endTimeMs - 1e-6) {
      return { reason: 'duration', frame: this.frame };
    }
    return null;
  }

  // --- internals: results -------------------------------------------------------------------------------------

  private beginSegment(): void {
    this.watchXrSession();
    this.segmentErrors = [];
    this.segmentAudio = [];
    this.segmentLogs = [];
    this.segmentLogCounts = Object.fromEntries(LOG_LEVELS.map((l) => [l, 0]));
    this.finishedInputs = [];
    this.clock.ops.deliveries = 0;
    this.clock.ops.waitMs = 0;
    this.segmentCost = {
      drawnAtStart: Number(this.page.mcpRuntime()?.drawnFrames ?? 0),
      redraws: 0,
      maxFrameWallMs: 0,
      roundsAtStart: this.page.workersNatives?.roundCount() ?? 0,
    };
  }

  /** Frames the app drew in this segment (on-demand IWSDK draws only captured frames; other pages draw every one). */
  private drawnInSegment(frames: number): number {
    const mcp = this.page.mcpRuntime();
    if (!mcp || typeof mcp.drawnFrames !== 'number') {
      return frames;
    }
    return (
      mcp.drawnFrames - this.segmentCost.drawnAtStart + this.segmentCost.redraws
    );
  }

  private async segmentResult(args: {
    from: { frame: number; timeMs: number };
    stop: ClockStop;
    wallStart: number;
    capture: { files: string[]; width: number; height: number };
    trace?: ClockTraceSummary[];
    ecs?: ClockSegmentResult['ecs'];
  }): Promise<ClockSegmentResult> {
    const wallMs = performance.now() - args.wallStart;
    const frames = this.frame - args.from.frame;
    const digest = this.digest();
    const result: ClockSegmentResult = {
      from: { frame: args.from.frame, timeMs: round3(args.from.timeMs) },
      to: { frame: this.frame, timeMs: round3(this.frameTimeMs) },
      stop: args.stop,
      frameRateHz: this.frameRateHz,
      ready: this.ready,
      errors: this.segmentErrors ?? [],
      logs: {
        counts: this.segmentLogCounts ?? {},
        entries: this.segmentLogs ?? [],
      },
      inputs: this.finishedInputs,
      pendingInputs: [...this.inputs.values()],
      trace: args.trace ?? [],
      ecs: args.ecs ?? null,
      capture: args.capture,
      digest,
      cost: {
        wallMs: Math.round(wallMs),
        frames,
        drawnFrames: this.drawnInSegment(frames),
        framesPerWallSecond: round3(frames / Math.max(0.001, wallMs / 1000)),
        maxFrameWallMs: Math.round(this.segmentCost.maxFrameWallMs),
        settleWaitMs: Math.round(this.clock.ops.waitMs),
        deliveries: this.clock.ops.deliveries,
        workerRounds:
          (this.page.workersNatives?.roundCount() ?? 0) -
          this.segmentCost.roundsAtStart,
      },
      notes: this.drawNote ? [...this.notes, this.drawNote] : [...this.notes],
      codeChanged: this.codeChanged ? [...this.codeChanged] : null,
      audio: this.segmentAudio ?? [],
      ...(this.segmentXr?.endedAt != null
        ? { xrEnded: { frame: this.segmentXr.endedAt } }
        : {}),
    };
    this.segmentXr = null;
    this.segmentErrors = null;
    this.segmentAudio = null;
    this.drawNote = null;
    this.segmentLogs = null;
    this.segmentLogCounts = null;
    return result;
  }

  /** Notes the frame a presenting XR session ends at during this segment (an Exit button, session.end()). */
  private watchXrSession(): void {
    this.segmentXr = null;
    const g = this.page.realm?.global as Record<string, any> | undefined;
    const session = g?.IWER_DEVICE?.activeSession;
    if (!session || session.ended || !session.addEventListener) {
      return;
    }
    const watch = { session, endedAt: null as number | null };
    this.segmentXr = watch;
    session.addEventListener(
      'end',
      () => {
        if (this.segmentXr === watch) {
          watch.endedAt = this.attributionFrame || this.frame;
        }
      },
      { once: true },
    );
  }

  private digest(): string | null {
    try {
      return this.coreCall<string>((clock) => clock.digest());
    } catch {
      return null;
    }
  }

  private afterCommand(): void {
    try {
      this.coreCall((clock) => {
        clock.afterCommand();
        return undefined;
      });
    } catch {
      // A failing hook is the app's problem; the command already ran.
    }
  }

  /**
   * The end-of-advance image: the frozen frame is drawn (IWSDK's clock redraw, which runs the app's render
   * callbacks like any draw) and, with `write`, read back and written. Without `write` it is still drawn, so the run
   * is the same whether or not the image is kept.
   */
  private async captureLast(
    dir: string,
    stem: string,
    write: boolean,
  ): Promise<{ files: string[]; width: number; height: number } | null> {
    const errorsBefore = this.segmentErrors?.length ?? 0;
    const { drawn, pixels } = await this.run(() =>
      this.page.drawAndRead(this.frame, write),
    );
    if (drawn) {
      this.segmentCost.redraws++;
    } else if ((this.segmentErrors?.length ?? 0) > errorsBefore) {
      // The draw threw (a render callback): an app error of this advance, in errors[] like any other, and a note
      // in this report only (why there is no image).
      this.drawNote = `The end-of-advance draw of frame ${this.frame} threw (see errors[]), so it has no image.`;
    }
    if (!write || !pixels) {
      return { files: [], width: 0, height: 0 };
    }
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `f${String(this.frame).padStart(6, '0')}.png`);
    fs.writeFileSync(file, encodePng(pixels.width, pixels.height, pixels.rgba));
    this.keep(pixels, file);
    void stem;
    return { files: [file], width: pixels.width, height: pixels.height };
  }

  private keep(
    pixels: { width: number; height: number; rgba: Uint8Array },
    file: string,
  ): void {
    this.kept = {
      frame: this.frame,
      width: pixels.width,
      height: pixels.height,
      rgba: pixels.rgba,
      file,
    };
    this.show(pixels);
  }

  private show(pixels: {
    width: number;
    height: number;
    rgba: Uint8Array;
  }): void {
    this.shown = { ...pixels, frame: this.frame, commands: this.commands };
  }

  private writeTraces(
    req: ClockAdvanceRequest,
    summaries: ClockTraceSummary[],
    samples: Array<Array<{ frame: number; timeMs: number; value: unknown }>>,
  ): ClockTraceSummary[] {
    return summaries.map((summary, i) => {
      const file = path.join(req.outputDir, `${req.fileStem}-trace-${i}.jsonl`);
      fs.writeFileSync(
        file,
        (samples[i] ?? []).map((s) => JSON.stringify(s)).join('\n') + '\n',
      );
      return { ...summary, file };
    });
  }

  private held(): ClockChildStatus['held'] {
    const g = this.page.realm?.global as Record<string, any> | undefined;
    let xr: ClockChildStatus['held']['xr'] = [];
    try {
      xr = heldXrButtons(g?.IWER_DEVICE);
    } catch {
      // the device is going away
    }
    return { ...this.page.heldInput(), xr };
  }

  /**
   * A page command still unanswered after its settle gets an input id: `queued` for an input the emulator applies in
   * the coming frames, `pending` for anything else that needs app time (a framework method).
   */
  private answerOpenRequest(id: number): void {
    const request = this.pageRequests.get(id);
    if (!request || request.input) {
      return;
    }
    const mcp = this.page.mcpRuntime() as {
      handles?: (m: string) => boolean;
    } | null;
    const input = `in-${++this.inputSeq}`;
    const record: ClockInputRecord = {
      input,
      command: request.method,
      appliedAtFrame: this.frame + 1,
    };
    // The emulator runs queued inputs one after another, also across devices.
    const ahead = this.inputs.size;
    request.answer({
      result: {
        ...(mcp?.handles?.(request.method)
          ? { pending: true, input }
          : { queued: true, input }),
        ...(ahead > 0
          ? {
              runsAfter: ahead,
              note: `Runs after ${ahead} queued input(s): the emulator runs inputs one after another, also on different devices, so "input last done" needs an advance as long as all of them. Move two devices together with one xr animate-to and "moves": [...].`,
            }
          : {}),
      },
    });
    request.input = record;
    this.inputs.set(input, record);
    this.lastInputId = input;
  }

  // --- Vite's HMR socket ----------------------------------------------------------------------------------------

  private hmrHooks(): SocketHooks {
    return {
      incoming: (data, isBinary) => {
        if (isBinary) {
          return false;
        }
        let message: {
          type?: string;
          updates?: Array<{ path?: string }>;
          path?: string;
          triggeredBy?: string;
        } | null = null;
        try {
          message = JSON.parse(String(data));
        } catch {
          return false;
        }
        const type = message?.type;
        if (type === 'update' || type === 'prune') {
          // Code changes are held (D9): the run keeps its code until the next command's sync.
          for (const update of message?.updates ?? []) {
            if (update.path && !this.hotModules.has(update.path)) {
              (this.codeChanged ??= new Set()).add(update.path);
            }
          }
          // Said now (status shows it at once), not at the next advance's facts.
          this.pushFacts();
          return true;
        }
        if (type === 'full-reload') {
          const optimizer = this.outdatedOptimizeSeen || message?.path === '*';
          // Before ready, a reload restarts the boot while it runs, and the optimizer's reload (no file triggered
          // it) restarts it later too. A code edit after a boot that ended not ready (an entry module that failed) is
          // held like any other: fix the code, then `browser reload` (not an app navigation).
          const optimizerOnly =
            this.outdatedOptimizeSeen ||
            (message?.path === '*' && !message?.triggeredBy);
          if (
            !this.loaded ||
            (!this.ready && (this.booting || optimizerOnly))
          ) {
            this.onNavigate(
              this.page.currentUrl,
              'restart',
              'dependency optimizer reload',
            );
            return true;
          }
          if (optimizer && this.outdatedOptimizeSeen) {
            this.outdatedOptimizeSeen = false;
            this.onNavigate(
              this.page.currentUrl,
              'navigate',
              'dependency optimizer reload',
            );
            return true;
          }
          this.codeChanged ??= new Set();
          this.codeChanged.add(
            message?.triggeredBy ?? message?.path ?? '(full reload)',
          );
          this.pushFacts();
          return true;
        }
        return false;
      },
    };
  }
}

/**
 * The conditions of one advance: host-evaluable ones here, the rest in the page's core clock. OR across `--until`;
 * an `error` condition wins (exit 5).
 */
class ConditionSet {
  constructor(
    private readonly session: AgentSession,
    private readonly host: HostCondition[],
    private readonly handle: number | null,
    private readonly coreIndex: number[],
    private readonly traceCount: number,
  ) {}

  start(facts: HostFacts): void {
    for (const c of this.host) {
      startHostCondition(c, facts);
    }
    if (this.handle !== null) {
      const handle = this.handle;
      this.session.callCore((clock, json) => {
        clock.start(handle, json(facts));
        return undefined;
      });
    }
  }

  afterFrame(facts: HostFacts): {
    fired?: ClockFired[];
    errorFired?: boolean;
    conditionError?: { until?: number; trace?: number; message: string };
    samples?: unknown[];
  } {
    const fired: ClockFired[] = [];
    let errorFired = false;
    for (const c of this.host) {
      if (evaluateHostCondition(c, facts)) {
        fired.push({
          until: c.until,
          condition: c.text,
          entities: [],
          ...(c.trueAtStart ? { trueAtStart: true as const } : {}),
        });
        if (hostConditionErrorFired(c)) {
          errorFired = true;
        }
      }
    }
    let samples: unknown[] | undefined;
    if (this.handle !== null) {
      const handle = this.handle;
      const out = this.session.callCore<{
        stop: null | { fired: ClockFired[]; error: boolean };
        conditionError?: { until?: number; trace?: number; message: string };
        samples?: unknown[];
      }>((clock, json) => clock.afterFrame(handle, json(facts)));
      if (out?.conditionError) {
        const e = out.conditionError;
        return {
          conditionError: {
            ...(e.until !== undefined
              ? { until: this.coreIndex[e.until] }
              : {}),
            ...(e.trace !== undefined ? { trace: e.trace } : {}),
            message: e.message,
          },
        };
      }
      samples = out?.samples;
      for (const f of out?.stop?.fired ?? []) {
        fired.push({ ...f, until: this.coreIndex[f.until] ?? f.until });
      }
      if (out?.stop?.error) {
        errorFired = true;
      }
    }
    fired.sort((a, b) => a.until - b.until);
    return { fired, errorFired, ...(samples ? { samples } : {}) };
  }

  liveUnmet(): unknown[] {
    return this.host.filter((c) => !c.everHeld).map((c) => hostUnmet(c));
  }

  finish(stop: ClockStop): {
    trace: ClockTraceSummary[];
    ecs: ClockSegmentResult['ecs'];
  } {
    const firedUntil = new Set((stop.fired ?? []).map((f) => f.until));
    const unmet: unknown[] = this.host
      .filter((c) => !firedUntil.has(c.until))
      .map((c) => hostUnmet(c));
    let trace: ClockTraceSummary[] = [];
    let ecs: ClockSegmentResult['ecs'] = null;
    if (this.handle !== null) {
      const handle = this.handle;
      const out = this.session.callCore<{
        unmet: Array<{ until: number }>;
        trace: ClockTraceSummary[];
        ecs: ClockSegmentResult['ecs'];
      }>((clock) => clock.finish(handle));
      for (const u of out?.unmet ?? []) {
        const until = this.coreIndex[u.until] ?? u.until;
        if (!firedUntil.has(until)) {
          unmet.push({ ...u, until });
        }
      }
      trace = out?.trace ?? [];
      ecs = out?.ecs ?? null;
      this.session.callCore((clock) => {
        clock.release(handle);
        return undefined;
      });
    }
    void this.traceCount;
    unmet.sort(
      (a, b) => (a as { until: number }).until - (b as { until: number }).until,
    );
    stop.unmet = unmet;
    return { trace, ecs };
  }
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

export type { StopReason };
