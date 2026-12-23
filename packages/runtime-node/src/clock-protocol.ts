/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Agent time: the parts of the parent ↔ child protocol that only agent-time sessions use, and the length grammar
 * both sides share. A child started with {@link AgentClockInit} owns a virtual clock: between requests its page is
 * frozen at a frame boundary, and only {@link ClockAdvanceRequest} moves time (see child/clock.ts).
 */

/** Frame length outside XR (the flat view). */
export const FLAT_FRAME_RATE_HZ = 60;
/** The XR rate when the session reports none (IWER's Quest devices start at 72 Hz). */
export const DEFAULT_XR_FRAME_RATE_HZ = 72;
/** The date a run starts at (D17: every run starts from the same instant). */
export const RUN_EPOCH_MS = Date.UTC(2026, 0, 1, 0, 0, 0);
/** Deliveries per frame interval and per command settle. */
export const DELIVERY_BUDGET = 10_000;
/** `@` targets and lengths may be at most this far ahead (app time). */
export const MAX_LENGTH_MS = 600_000;
/** A realm that makes no progress for this long while the scheduler waits on it is stalled. */
export const STALL_MS = 60_000;
/** Images per advance with `--capture every:N`. */
export const MAX_CAPTURES_PER_ADVANCE = 300;

export type ClockBoot = 'ready' | 'none';

/** What an agent-time child needs on top of {@link RuntimeInitParams}. */
export interface AgentClockInit {
  /** Run seed: Math.random and crypto streams derive from it. */
  seed: number;
  /** `Date.now()` = dateBaseMs + page app time (the run's app time before this page is folded in). */
  dateBaseMs: number;
  /** Page number within the run (p1, p2, …), for labels. */
  page: number;
  /** sessionStorage handed over from the previous page of the run (one browser tab). */
  sessionStore: Array<[string, string]>;
  /** Boot to ready (frames run until ready) or freeze before the page's scripts run. */
  boot: ClockBoot;
  /** The boot's budgets: app time and the real time left of the run's total boot budget. */
  bootBudget: { appMs: number; wallMs: number };
  /** Where boot captures go (`run-<k>/p<N>`). */
  captureDir: string;
  /** Whether fd 4 is the control pipe (cancel) the watchdog reads. */
  controlPipe: boolean;
  /**
   * The session's on-disk cache of dev-server responses, shared by its page loads (child/http-cache.ts). Absent: no
   * cache.
   */
  httpCacheDir?: string;
  /** Responses the dev server marked immutable, kept across sessions (`?v=` dependencies). */
  httpSharedCacheDir?: string;
}

/** A parsed `<length>`: relative (`2s`, `500ms`, `30f`) or absolute on this page (`@10s`, `@400f`). */
export interface ClockLength {
  text: string;
  unit: 'ms' | 'f';
  value: number;
  absolute: boolean;
}

export class ClockLengthError extends Error {
  readonly code = 'clock_bad_length';
}

/**
 * Parses a length: `<n>ms`, `<n>s`, `<n>f`, optionally prefixed with `@`. Decimals are allowed for `s` and `ms`;
 * frames are whole. Relative lengths are 1 frame to 600 s; `@` targets at most 600 s ahead (checked against the
 * page's position by the child).
 */
export function parseLength(text: string): ClockLength {
  const raw = String(text).trim();
  const m = /^(@)?(\d+(?:\.\d+)?)(ms|s|f)$/.exec(raw);
  if (!m) {
    throw new ClockLengthError(
      `"${text}" is not a length: use 2s, 500ms or 30f (from now), or @10s / @400f (on this page)`,
    );
  }
  const absolute = m[1] === '@';
  const n = Number(m[2]);
  const unit = m[3] === 'f' ? 'f' : 'ms';
  if (unit === 'f' && !Number.isInteger(n)) {
    throw new ClockLengthError(`"${text}": frames are whole numbers`);
  }
  const value = m[3] === 's' ? n * 1000 : n;
  if (!absolute && value <= 0) {
    throw new ClockLengthError(`"${text}": a length is at least 1f`);
  }
  if (unit === 'ms' && value > MAX_LENGTH_MS) {
    throw new ClockLengthError(`"${text}": lengths are at most 600s`);
  }
  if (unit === 'f' && value > (MAX_LENGTH_MS / 1000) * 120) {
    throw new ClockLengthError(`"${text}": lengths are at most 600s`);
  }
  return { text: raw, unit, value, absolute };
}

/** A wall budget (`120s`, `500ms`); frames are not real time. */
export function parseWallBudget(text: string): number {
  const length = parseLength(text);
  if (length.absolute || length.unit === 'f') {
    throw new ClockLengthError(
      `--wall-budget "${text}" is real time: use seconds or milliseconds, e.g. 120s`,
    );
  }
  return length.value;
}

export type CaptureMode =
  | { mode: 'last' }
  | { mode: 'none' }
  | { mode: 'every'; every: number };

export function parseCapture(text: string | undefined): CaptureMode {
  if (text == null || text === 'last') {
    return { mode: 'last' };
  }
  if (text === 'none') {
    return { mode: 'none' };
  }
  const m = /^every:(\d+)$/.exec(text);
  if (m && Number(m[1]) >= 1) {
    return { mode: 'every', every: Number(m[1]) };
  }
  throw Object.assign(
    new Error(`--capture "${text}": use last, none or every:<N>`),
    { code: 'invalid_params' },
  );
}

/** One advance, as the parent asks the child to run it. */
export interface ClockAdvanceRequest {
  length: ClockLength;
  until: string[];
  trace: string[];
  allowUnloaded: boolean;
  capture: CaptureMode;
  /** Real time allowed (ms). */
  wallBudgetMs: number;
  /** Directory for images and trace files of this advance. */
  outputDir: string;
  /** File-name prefix for this advance's files (`advance-4`). */
  fileStem: string;
  /**
   * Whether the frames `capture` draws are also read back and written as images. False once the run's image budget
   * is spent (or for a caller that needs only the frames drawn): the same frames are drawn either way (drawing runs
   * app render callbacks, so it is part of the run), only the read-back, the PNG files and the image limit are
   * skipped.
   */
  writeCapture: boolean;
  /**
   * Set by NodeRuntimeProcess: this advance's number. A cancel names the advance it was sent for, so one sent
   * just before the advance began still applies, and a stale one (an earlier advance's) is dropped.
   */
  cancelSeq?: number;
}

export type StopReason =
  | 'condition'
  | 'duration'
  | 'cancelled'
  | 'wall_budget'
  | 'navigation'
  | 'stalled'
  | 'crashed'
  | 'condition_error'
  /** Before ready: Vite's optimizer reloaded; the parent restarts the same page load. */
  | 'restart';

export interface ClockFired {
  until: number;
  condition: string;
  entities: Array<{ index: number; name: string | null }>;
  trueAtStart?: true;
}

export interface ClockStop {
  reason: StopReason;
  frame: number;
  detail?: string;
  /** For navigations: where the app went. */
  url?: string;
  fired?: ClockFired[];
  unmet?: unknown[];
  stack?: string;
  /** A condition_error: which until/trace and why. */
  error?: { until?: number; trace?: number; message: string };
  /** An `error` condition fired (exit 5). */
  errorFired?: boolean;
}

export interface ClockFrameTime {
  frame: number;
  timeMs: number;
}

export interface ClockError {
  frame: number;
  realm: string;
  name: string;
  message: string;
  stack: string;
  /** The first app `file:line:col` of the stack (`firstLocation`), or null. */
  at: string | null;
}

/**
 * The first app `file:line:col` of a (source-mapped) stack: its message line, node_modules frames and the server
 * origin skipped (`https://localhost:8081/src/game.ts:3:9` → `src/game.ts:3:9`).
 */
export function firstLocation(stack: string): string | null {
  for (const line of stack.split('\n').slice(1)) {
    const m = /([^\s()]+:\d+:\d+)\)?\s*$/.exec(line.trim());
    if (m && !m[1]!.includes('node_modules')) {
      return m[1]!.replace(/^[a-z]+:\/\/[^/]+\//, '');
    }
  }
  return null;
}

export interface ClockLogEntry {
  frame: number;
  realm: string;
  level: string;
  text: string;
}

export interface ClockInputRecord {
  input: string;
  command: string;
  appliedAtFrame: number;
  doneAtFrame?: number;
  result?: unknown;
  error?: unknown;
}

export interface ClockTraceSummary {
  expr: string;
  entity: { index: number; name: string | null } | null;
  start: unknown;
  end: unknown;
  firstChange: unknown;
  min: unknown;
  max: unknown;
  /** The JSON-lines file with one `{frame, timeMs, value}` per frame (written by the child). */
  file?: string;
}

/** An audio source started (`node`: AudioBufferSourceNode, OscillatorNode, …; `contextTime`: its start time). */
export interface ClockAudioStart {
  frame: number;
  timeMs: number;
  node: string;
  contextTime: number;
}

/** What one segment (a boot, or an advance) produced. The parent turns it into the report and the journal line. */
export interface ClockSegmentResult {
  from: ClockFrameTime;
  to: ClockFrameTime;
  stop: ClockStop;
  frameRateHz: number;
  ready: boolean;
  errors: ClockError[];
  logs: { counts: Record<string, number>; entries: ClockLogEntry[] };
  inputs: ClockInputRecord[];
  pendingInputs: ClockInputRecord[];
  trace: ClockTraceSummary[];
  ecs: { changes: unknown[]; created: number; destroyed: number } | null;
  capture: { files: string[]; width: number; height: number };
  digest: string | null;
  cost: {
    wallMs: number;
    frames: number;
    drawnFrames: number;
    framesPerWallSecond: number;
    maxFrameWallMs: number;
    settleWaitMs: number;
    deliveries: number;
    workerRounds: number;
  };
  notes: string[];
  codeChanged: string[] | null;
  /** Audio sources started during the segment. */
  audio?: ClockAudioStart[];
  /** The XR session that was presenting when the segment began ended at this frame. */
  xrEnded?: { frame: number };
}

/** The child's view for `clock status` (the parent adds run, journal and last-advance fields). */
export interface ClockChildStatus {
  page: number;
  frame: number;
  timeMs: number;
  frameRateHz: number;
  dateMs: number;
  ready: boolean;
  settling: boolean;
  xr: { presenting: boolean; inputMode: string | null };
  pendingInputs: ClockInputRecord[];
  held: { keys: string[]; pointer: string[]; xr: unknown[] };
  lastCapture: { frame: number; file: string } | null;
  codeChanged: string[] | null;
  advancing: ClockAdvancing | null;
  lastInput: string | null;
}

export interface ClockAdvancing {
  frame: number;
  endsByFrame: number | null;
  wallMs: number;
  wallBudgetMs: number;
  framesPerWallSecond: number;
  currentFrameWallMs: number;
  unmet: unknown[];
}

/** Sent by the child when the page asked to navigate outside an advance (a command's click, a script). */
export interface ClockNavigationEvent {
  url: string;
  kind: 'reload' | 'navigate' | 'restart';
  detail?: string;
  frame: number;
}
