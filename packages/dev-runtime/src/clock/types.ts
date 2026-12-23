/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * The page side of agent-controlled time (`iwsdk clock`): the condition
 * evaluator the Node runtime's scheduler calls between frames, as
 * `FRAMEWORK_MCP_RUNTIME.clock`. Every argument and result is plain JSON;
 * user errors are returned (`{ ok: false, error }`), never thrown.
 */

export type ClockErrorCode =
  | 'clock_bad_condition'
  | 'clock_unknown_component'
  | 'clock_unknown_field'
  | 'clock_vector_needs_index'
  | 'clock_entity_not_found'
  | 'clock_entity_ambiguous';

export interface ClockError {
  code: ClockErrorCode;
  /** Actionable; names the offending text and lists indexes for ambiguous names. */
  message: string;
  /** Index into `until[]` when the error is in a condition. */
  until?: number;
  /** Index into `trace[]` when the error is in a trace. */
  trace?: number;
}

/** Host facts for the frame that just ran (for `start()`, the frozen frame). */
export interface ClockFacts {
  /** Page frame number. */
  frame: number;
  /** Page app time (performance.now()) of that frame, in ms. */
  timeMs: number;
  /** The page is ready (World.create done, or `load` without IWSDK). */
  ready: boolean;
  /** No loading operation started in this frame. */
  quiet: boolean;
  /** Ids of inputs finished on this page so far (`in-3`). */
  inputsDone: string[];
  /** Ids of inputs still running. */
  pendingInputs: string[];
  /** Web Audio sources started in this frame (runtime-node's audio record; absent elsewhere). */
  audioStarts?: number;
  /** Page errors raised in this frame (any realm). */
  errors: Array<{ name: string; message: string }>;
  /** Console lines in this frame. */
  logs: Array<{
    level: 'debug' | 'info' | 'log' | 'warn' | 'error';
    text: string;
  }>;
}

export interface ClockEntityInfo {
  index: number;
  name: string | null;
}

export interface Fired {
  until: number;
  condition: string;
  entities: ClockEntityInfo[];
  trueAtStart?: true;
}

/** CLI-HELP Part 2 "The report, every field": `unmet[]`. */
export interface Unmet {
  until: number;
  condition: string;
  /** It never held. */
  matched?: false;
  /** The frame whose measured value came closest to holding. */
  closest?: { frame: number; value: unknown };
  /** The value in the last evaluated frame. */
  last?: unknown;
  /** One entry per clause of an `&&` chain. */
  parts?: Unmet[];
  /** For `for`: the longest stretch it held, in ms of app time. */
  longestMs?: number;
  /** An event whose state was already true at the start. */
  trueAtStart?: true;
  /** The value was never defined (missing component, field or entity). */
  neverDefined?: true;
  /** A built-in (controller-*, hand-*) that stopped existing when XR ended. */
  unavailableFrom?: number;
}

export interface TracePoint {
  frame: number;
  timeMs: number;
  value: unknown;
}

export interface TraceSummary {
  expr: string;
  entity: ClockEntityInfo | null;
  start: TracePoint | null;
  end: TracePoint | null;
  firstChange: TracePoint | null;
  min: TracePoint | null;
  max: TracePoint | null;
}

export interface ClockPrepareRequest {
  until: string[];
  trace: string[];
  allowUnloaded: boolean;
  /** The id `input last` means (resolved at advance start), or null. */
  lastInput: string | null;
}

export type ClockPrepareResult =
  | { ok: true; handle: number }
  | { ok: false; error: ClockError };

export interface ClockFrameResult {
  /** Non-null when at least one `--until` holds in this frame. */
  stop: null | {
    fired: Fired[];
    /** An `error` condition fired (exit 5). */
    error: boolean;
  };
  /** A `js` condition or trace threw: stop with `condition_error`. */
  conditionError?: { until?: number; trace?: number; message: string };
  /** One value per trace (null when undefined this frame). */
  samples?: unknown[];
}

export interface ClockEcsChange {
  entity: number;
  name: string | null;
  component: string;
  /** `*` when the whole component was added (`from: null`) or removed (`to: null`). */
  field: string;
  from: unknown;
  to: unknown;
}

export interface ClockFinishResult {
  unmet: Unmet[];
  trace: TraceSummary[];
  ecs: { changes: ClockEcsChange[]; created: number; destroyed: number };
}

/**
 * `FRAMEWORK_MCP_RUNTIME.clock`. Methods are synchronous; they never advance
 * time, request frames or write app-visible state (except `js` conditions'
 * own side effects, and {@link IwsdkClockRuntime.afterCommand}).
 *
 * @category Runtime
 */
export interface IwsdkClockRuntime {
  readonly version: 1;
  /** Parse and resolve the conditions and traces of one advance. */
  prepare(req: ClockPrepareRequest): ClockPrepareResult;
  /** Evaluate once on the frozen frame (trueAtStart, `becomes`, enters/leaves baselines, trace start). */
  start(handle: number, facts: ClockFacts): void;
  /** Evaluate after each frame of the advance. */
  afterFrame(handle: number, facts: ClockFacts): ClockFrameResult;
  /** At the stop. `ecs.changes` is the full list (the host truncates it). */
  finish(handle: number): ClockFinishResult;
  release(handle: number): void;
  /** Deterministic digest of ECS component values and three.js world matrices: 8 lowercase hex chars. */
  digest(): string;
  /** After every state-changing command's settle: `world.scene.updateMatrixWorld(true)`. */
  afterCommand(): void;
  /**
   * Draw the frozen state as the render loop's draw step would, without
   * running systems, ticking time or counting a drawn frame. False when there
   * is no renderer yet; a throw from the draw propagates.
   */
  redraw(): boolean;
  /**
   * Rig-space position of `#index` or a built-in entity, for `xr` command positions and targets (resolved once,
   * when the command is sent).
   */
  rigPosition(
    text: string,
  ):
    | { ok: true; position: { x: number; y: number; z: number } }
    | { ok: false; error: ClockError };
}
