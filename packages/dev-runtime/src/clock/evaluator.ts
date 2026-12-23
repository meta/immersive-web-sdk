/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  ComponentRegistry,
  type Entity,
  Vector3,
  type World,
} from '@iwsdk/core';
import {
  captureEcsEntities,
  diffEcsEntities,
  type EntitySnapshot,
} from '../ecs-debug-tools.js';
import type {
  Clause,
  DistanceTo,
  EntityRef,
  Operator,
  State,
  TraceAst,
  UntilAst,
} from './grammar.js';
import { isEvent } from './grammar.js';
import {
  ClockFailure,
  CompiledQuery,
  applyOperator,
  checkOperator,
  closeness,
  entityInfo,
  isPresenting,
  jsonable,
  liveEntities,
  objectOf,
  resolveEntity,
  resolveField,
  type EntityTarget,
  type FieldAccessor,
  type FrameContext,
} from './resolve.js';
import type {
  ClockEcsChange,
  ClockEntityInfo,
  ClockFacts,
  ClockFinishResult,
  ClockFrameResult,
  Fired,
  TracePoint,
  TraceSummary,
  Unmet,
} from './types.js';

/** Everything one evaluation of one clause sees. */
interface Frame extends FrameContext {
  facts: ClockFacts;
  /** This is `start()` (the frozen frame): events can't hold. */
  atStart: boolean;
}

interface Outcome {
  holds: boolean;
  entities: ClockEntityInfo[];
  /** The measured value (for `closest`/`last`), when the clause has one. */
  value?: unknown;
  /** The value was defined this frame (entity, component and field exist). */
  defined: boolean;
  /** A built-in that needs XR doesn't exist this frame. */
  unavailable: boolean;
  /** Closeness of `value` to holding (lower is closer). */
  score?: number | null;
}

const NOT_DEFINED: Outcome = {
  holds: false,
  entities: [],
  defined: false,
  unavailable: false,
};
const UNAVAILABLE: Outcome = {
  holds: false,
  entities: [],
  defined: false,
  unavailable: true,
};

/** Thrown by `js` expressions; reported as a condition error. */
class ConditionError extends Error {}

// ---------------------------------------------------------------------------
// Measurements
// ---------------------------------------------------------------------------

const scratchA = new Vector3();
const scratchB = new Vector3();
const scratchForward = new Vector3();

function worldPosition(entity: Entity, target: Vector3): Vector3 | null {
  const object = objectOf(entity);
  return object ? target.setFromMatrixPosition(object.matrixWorld) : null;
}

/** Degrees between `a`'s −Z axis and the direction from `a` to `b`, or null. */
function facingAngle(a: Entity, to: Vector3): number | null {
  const object = objectOf(a);
  if (!object) {
    return null;
  }
  const e = object.matrixWorld.elements;
  scratchForward.set(-e[8], -e[9], -e[10]);
  const from = scratchA.setFromMatrixPosition(object.matrixWorld);
  const direction = scratchB.subVectors(to, from);
  if (scratchForward.lengthSq() === 0 || direction.lengthSq() === 0) {
    return null;
  }
  scratchForward.normalize();
  direction.normalize();
  const cos = Math.min(1, Math.max(-1, scratchForward.dot(direction)));
  return (Math.acos(cos) * 180) / Math.PI;
}

/** One entity from a single-entity target, or why there is none. */
function single(
  target: EntityTarget,
  frame: Frame,
): Entity | 'unavailable' | null {
  const resolved = target.resolve(frame);
  if (resolved.kind === 'unavailable') {
    return 'unavailable';
  }
  return resolved.entities[0] ?? null;
}

/** World-space speed from successive positions of one entity. */
class SpeedMeter {
  private previous: {
    entity: Entity;
    generation: number;
    position: Vector3;
    timeMs: number;
  } | null = null;

  constructor(private readonly target: EntityTarget) {}

  measure(frame: Frame): { value: number | null; unavailable: boolean } {
    const entity = single(this.target, frame);
    if (entity === 'unavailable' || entity === null) {
      this.previous = null;
      return { value: null, unavailable: entity === 'unavailable' };
    }
    const position = worldPosition(entity, new Vector3());
    if (!position) {
      this.previous = null;
      return { value: null, unavailable: false };
    }
    const previous = this.previous;
    this.previous = {
      entity,
      generation: entity.generation,
      position,
      timeMs: frame.timeMs,
    };
    if (
      !previous ||
      previous.entity !== entity ||
      previous.generation !== entity.generation
    ) {
      return { value: null, unavailable: false };
    }
    const dt = (frame.timeMs - previous.timeMs) / 1000;
    if (!(dt > 0)) {
      return { value: null, unavailable: false };
    }
    return {
      value: position.distanceTo(previous.position) / dt,
      unavailable: false,
    };
  }
}

// ---------------------------------------------------------------------------
// Compiled clauses
// ---------------------------------------------------------------------------

interface CompiledClause {
  text: string;
  event: boolean;
  /** For events: whether the clause's underlying state already held at start. */
  trueAtStart(): boolean;
  evaluate(frame: Frame): Outcome;
}

interface Compiler {
  world: World;
  allowUnloaded: boolean;
  lastInput: string | null;
}

function entityTarget(
  c: Compiler,
  ref: EntityRef,
  singleForm: boolean,
): EntityTarget {
  return resolveEntity(c.world, ref, singleForm);
}

function compileState(c: Compiler, state: State): CompiledClause {
  const base = { text: state.text, event: false, trueAtStart: () => false };
  switch (state.kind) {
    case 'exists':
    case 'none':
    case 'count': {
      const query = new CompiledQuery(c.world, state.query, c.allowUnloaded);
      return {
        ...base,
        evaluate: (frame) => {
          const match = query.match(frame);
          if (match.unavailable) {
            return UNAVAILABLE;
          }
          if (!match.defined) {
            return NOT_DEFINED;
          }
          const count = match.entities.length;
          if (state.kind === 'count') {
            return {
              holds: applyOperator(state.op, count),
              entities: match.entities.map(entityInfo),
              value: count,
              defined: true,
              unavailable: false,
              score: closeness(state.op, count),
            };
          }
          return {
            holds: state.kind === 'exists' ? count > 0 : count === 0,
            entities:
              state.kind === 'exists' ? match.entities.map(entityInfo) : [],
            value: count,
            defined: true,
            unavailable: false,
          };
        },
      };
    }
    case 'field': {
      const accessor = resolveField(state.field, c.allowUnloaded);
      checkOperator(
        accessor,
        state.op,
        ComponentRegistry.getById(state.field.component),
        state.field.field,
      );
      const target = entityTarget(c, state.entity, true);
      return {
        ...base,
        evaluate: (frame) => fieldOutcome(accessor, state.op, target, frame),
      };
    }
    case 'distance': {
      const fromQuery =
        state.from.kind === 'any'
          ? new CompiledQuery(c.world, state.from.query, c.allowUnloaded)
          : null;
      const fromTarget =
        state.from.kind === 'entity'
          ? entityTarget(c, state.from.entity, true)
          : null;
      const to = compileDistanceTo(c, state.to);
      return {
        ...base,
        evaluate: (frame) => {
          const end = to(frame);
          if (end === 'unavailable') {
            return UNAVAILABLE;
          }
          let sources: Entity[];
          if (fromQuery) {
            const match = fromQuery.match(frame);
            if (match.unavailable) {
              return UNAVAILABLE;
            }
            sources = match.entities;
          } else {
            const entity = single(fromTarget!, frame);
            if (entity === 'unavailable') {
              return UNAVAILABLE;
            }
            sources = entity ? [entity] : [];
          }
          if (!end) {
            return NOT_DEFINED;
          }
          let best: { value: number; score: number | null } | null = null;
          const satisfied: Entity[] = [];
          for (const source of sources) {
            const position = worldPosition(source, scratchA);
            if (!position) {
              continue;
            }
            const distance = position.distanceTo(end);
            if (applyOperator(state.op, distance)) {
              satisfied.push(source);
            }
            const score = closeness(state.op, distance);
            if (
              best === null ||
              (score !== null && (best.score === null || score < best.score))
            ) {
              best = { value: distance, score };
            }
          }
          if (!best) {
            return NOT_DEFINED;
          }
          return {
            holds: satisfied.length > 0,
            entities: satisfied.map(entityInfo),
            value: best.value,
            defined: true,
            unavailable: false,
            score: best.score,
          };
        },
      };
    }
    case 'speed': {
      const target = entityTarget(c, state.entity, true);
      const meter = new SpeedMeter(target);
      return {
        ...base,
        evaluate: (frame) => {
          const { value, unavailable } = meter.measure(frame);
          if (unavailable) {
            return UNAVAILABLE;
          }
          if (value === null) {
            return NOT_DEFINED;
          }
          const entity = single(target, frame);
          return {
            holds: applyOperator(state.op, value),
            entities:
              entity && entity !== 'unavailable' ? [entityInfo(entity)] : [],
            value,
            defined: true,
            unavailable: false,
            score: closeness(state.op, value),
          };
        },
      };
    }
    case 'facing': {
      const from = entityTarget(c, state.from, true);
      const to = entityTarget(c, state.to, true);
      return {
        ...base,
        evaluate: (frame) => {
          const value = measureFacing(from, to, frame);
          if (value === 'unavailable') {
            return UNAVAILABLE;
          }
          if (value === null) {
            return NOT_DEFINED;
          }
          const entity = single(from, frame) as Entity;
          return {
            holds: applyOperator(state.op, value),
            entities: [entityInfo(entity)],
            value,
            defined: true,
            unavailable: false,
            score: closeness(state.op, value),
          };
        },
      };
    }
    case 'xr':
      return {
        ...base,
        evaluate: (frame) =>
          flag(frame.presenting === state.presenting, frame.presenting),
      };
    case 'ready':
      return { ...base, evaluate: (frame) => flag(frame.facts.ready) };
    case 'quiet':
      return { ...base, evaluate: (frame) => flag(frame.facts.quiet) };
    case 'inputsIdle':
      return {
        ...base,
        evaluate: (frame) =>
          flag(
            frame.facts.pendingInputs.length === 0,
            frame.facts.pendingInputs.length,
          ),
      };
    case 'inputDone': {
      const input = state.input ?? c.lastInput;
      if (input === null) {
        throw new ClockFailure(
          'clock_bad_condition',
          `"${state.text}": no input has been sent on this page yet; name one (input in-N done)`,
        );
      }
      return {
        ...base,
        text: state.input === null ? `input last done` : state.text,
        evaluate: (frame) => flag(frame.facts.inputsDone.includes(input)),
      };
    }
  }
}

function flag(holds: boolean, value: unknown = holds): Outcome {
  return { holds, entities: [], value, defined: true, unavailable: false };
}

function fieldOutcome(
  accessor: FieldAccessor,
  op: Operator,
  target: EntityTarget,
  frame: Frame,
): Outcome {
  const entity = single(target, frame);
  if (entity === 'unavailable') {
    return UNAVAILABLE;
  }
  if (!entity) {
    return NOT_DEFINED;
  }
  const read = accessor.read(entity);
  if (!read.defined) {
    return NOT_DEFINED;
  }
  return {
    holds: applyOperator(op, read.value),
    entities: [entityInfo(entity)],
    value: read.value,
    defined: true,
    unavailable: false,
    score: closeness(op, read.value),
  };
}

function compileDistanceTo(
  c: Compiler,
  to: DistanceTo,
): (frame: Frame) => Vector3 | 'unavailable' | null {
  if (to.kind === 'point') {
    const point = new Vector3(...to.point);
    return () => point;
  }
  const target = entityTarget(c, to.entity, true);
  const position = new Vector3();
  return (frame) => {
    const entity = single(target, frame);
    if (entity === 'unavailable' || entity === null) {
      return entity;
    }
    return worldPosition(entity, position);
  };
}

function measureFacing(
  from: EntityTarget,
  to: EntityTarget,
  frame: Frame,
): number | 'unavailable' | null {
  const a = single(from, frame);
  const b = single(to, frame);
  if (a === 'unavailable' || b === 'unavailable') {
    return 'unavailable';
  }
  if (!a || !b) {
    return null;
  }
  const target = worldPosition(b, new Vector3());
  return target ? facingAngle(a, target) : null;
}

function compileEvent(c: Compiler, clause: Clause): CompiledClause {
  switch (clause.kind) {
    case 'enters':
    case 'leaves': {
      const query = new CompiledQuery(c.world, clause.query, c.allowUnloaded);
      let previous: Map<string, ClockEntityInfo> | null = null;
      let startCount: number | null = null;
      const leaves = clause.kind === 'leaves';
      return {
        text: clause.text,
        event: true,
        // enters: something already matched; leaves: nothing matched to leave.
        trueAtStart: () =>
          startCount !== null && (leaves ? startCount === 0 : startCount > 0),
        evaluate: (frame) => {
          const match = query.match(frame);
          const current = new Map<string, ClockEntityInfo>();
          for (const entity of match.entities) {
            current.set(
              `${entity.index}:${entity.generation}`,
              entityInfo(entity),
            );
          }
          const before = previous;
          previous = current;
          if (frame.atStart) {
            startCount = current.size;
          }
          if (match.unavailable) {
            return UNAVAILABLE;
          }
          if (!match.defined) {
            return NOT_DEFINED;
          }
          if (frame.atStart || before === null) {
            return {
              holds: false,
              entities: [],
              defined: true,
              unavailable: false,
            };
          }
          const changed: ClockEntityInfo[] = [];
          const [from, to] = leaves ? [current, before] : [before, current];
          for (const [key, info] of to) {
            if (!from.has(key)) {
              changed.push(info);
            }
          }
          return {
            holds: changed.length > 0,
            entities: changed,
            defined: true,
            unavailable: false,
          };
        },
      };
    }
    case 'becomes': {
      const inner = compileState(c, clause.state);
      let previous: boolean | null = null;
      let atStart = false;
      return {
        text: clause.text,
        event: true,
        trueAtStart: () => atStart,
        evaluate: (frame) => {
          const outcome = inner.evaluate(frame);
          const before = previous;
          previous = outcome.holds;
          if (frame.atStart) {
            atStart = outcome.holds;
          }
          return {
            ...outcome,
            holds: !frame.atStart && before === false && outcome.holds,
          };
        },
      };
    }
    case 'error':
      return {
        text: clause.text,
        event: true,
        trueAtStart: () => false,
        evaluate: (frame) => {
          if (frame.atStart) {
            return flag(false);
          }
          const regex = clause.regex;
          const hit = frame.facts.errors.some(
            (error) =>
              !regex ||
              regex.test(error.message) ||
              regex.test(`${error.name}: ${error.message}`),
          );
          return {
            holds: hit,
            entities: [],
            defined: true,
            unavailable: false,
          };
        },
      };
    case 'audio':
      // A Web Audio source started in this frame (the host's audio record, `facts.audioStarts`).
      return {
        text: clause.text,
        event: true,
        trueAtStart: () => false,
        evaluate: (frame) =>
          flag(!frame.atStart && (frame.facts.audioStarts ?? 0) > 0),
      };
    case 'log':
      return {
        text: clause.text,
        event: true,
        trueAtStart: () => false,
        evaluate: (frame) => {
          if (frame.atStart) {
            return flag(false);
          }
          const { level, regex } = clause;
          const hit = frame.facts.logs.some(
            (line) =>
              (level === null || line.level === level) &&
              (!regex || regex.test(line.text)),
          );
          return {
            holds: hit,
            entities: [],
            defined: true,
            unavailable: false,
          };
        },
      };
    default:
      return compileState(c, clause as State);
  }
}

// ---------------------------------------------------------------------------
// js
// ---------------------------------------------------------------------------

type JsFunction = (
  $world: World,
  $scene: unknown,
  $obj: (name: string) => unknown,
  $entity: (index: number) => unknown,
) => unknown;

function compileJs(source: string): JsFunction {
  try {
    return new Function(
      '$world',
      '$scene',
      '$obj',
      '$entity',
      `"use strict"; return (${source}\n);`,
    ) as JsFunction;
  } catch (error) {
    throw new ClockFailure(
      'clock_bad_condition',
      `js expression doesn't parse: ${(error as Error).message} in "${source}"`,
    );
  }
}

/** The `$obj` and `$entity` helpers of `js` conditions. */
function jsHelpers(world: World) {
  const $entity = (index: number): Entity | null => {
    const entity = world.entityManager.getEntityByIndex(Number(index));
    return entity && entity.active ? entity : null;
  };
  const $obj = (name: string): unknown => {
    const matches = liveEntities(world).filter(
      (entity) => objectOf(entity)?.name === name,
    );
    if (matches.length > 1) {
      throw new Error(
        `$obj("${name}"): ${matches.length} entities have that name (${matches
          .map((entity) => `#${entity.index}`)
          .join(', ')}); use $entity(index).object3D`,
      );
    }
    if (matches.length === 1) {
      return objectOf(matches[0]);
    }
    return world.scene?.getObjectByName(name);
  };
  return { $entity, $obj };
}

function runJs(fn: JsFunction, world: World): unknown {
  const { $entity, $obj } = jsHelpers(world);
  try {
    return fn(world, world.scene, $obj, $entity);
  } catch (error) {
    throw new ConditionError(
      error instanceof Error
        ? `${error.name}: ${error.message}`
        : `threw ${String(error)}`,
    );
  }
}

// ---------------------------------------------------------------------------
// Until trackers
// ---------------------------------------------------------------------------

/** Per-clause bookkeeping for `unmet`. */
class ClauseRecord {
  matched = false;
  defined = false;
  last: { value: unknown } | null = null;
  closest: { frame: number; value: unknown; score: number } | null = null;
  unavailableFrom: number | null = null;
  hasValue = false;

  record(outcome: Outcome, frame: Frame): void {
    if (outcome.holds) {
      this.matched = true;
    }
    if (outcome.unavailable) {
      this.unavailableFrom ??= frame.frame;
    }
    if (outcome.defined) {
      this.defined = true;
    }
    if ('value' in outcome) {
      this.hasValue = true;
      this.last = { value: jsonable(outcome.value) };
      const score = outcome.score;
      if (
        typeof score === 'number' &&
        (this.closest === null || score < this.closest.score)
      ) {
        this.closest = {
          frame: frame.frame,
          value: jsonable(outcome.value),
          score,
        };
      }
    } else if (outcome.unavailable || !outcome.defined) {
      // Keep `last` describing the last evaluated frame.
      if (this.hasValue) {
        this.last = { value: null };
      }
    }
  }

  details(clause: CompiledClause, ever: boolean): Partial<Unmet> {
    const details: Partial<Unmet> = {};
    if (!this.matched) {
      details.matched = false;
    }
    if (this.closest) {
      details.closest = {
        frame: this.closest.frame,
        value: this.closest.value,
      };
    }
    if (this.last && this.hasValue) {
      details.last = this.last.value;
    }
    if (clause.event && clause.trueAtStart() && !ever) {
      details.trueAtStart = true;
    }
    if (!this.defined && this.unavailableFrom === null) {
      details.neverDefined = true;
    }
    if (this.unavailableFrom !== null) {
      details.unavailableFrom = this.unavailableFrom;
    }
    return details;
  }
}

interface UntilTracker {
  index: number;
  text: string;
  hasError: boolean;
  start(frame: Frame): void;
  /** Whether it fires in this frame, and with which entities. */
  step(frame: Frame): {
    fires: boolean;
    entities: ClockEntityInfo[];
    trueAtStart: boolean;
  };
  unmet(): Unmet;
}

function dedupe(entities: ClockEntityInfo[]): ClockEntityInfo[] {
  const seen = new Set<number>();
  return entities.filter((entity) => {
    if (seen.has(entity.index)) {
      return false;
    }
    seen.add(entity.index);
    return true;
  });
}

class ChainTracker implements UntilTracker {
  readonly hasError: boolean;
  private readonly records: ClauseRecord[];
  private matched = false;
  private fired = false;
  private pendingTrueAtStart: ClockEntityInfo[] | null = null;
  private heldSince: { frame: number; timeMs: number } | null = null;
  private longestMs = 0;

  constructor(
    readonly index: number,
    readonly text: string,
    private readonly clauses: CompiledClause[],
    private readonly forLength: { unit: 'ms' | 'f'; amount: number } | null,
    hasErrorClause: boolean,
  ) {
    this.hasError = hasErrorClause;
    this.records = clauses.map(() => new ClauseRecord());
  }

  private evaluate(frame: Frame): {
    holds: boolean;
    entities: ClockEntityInfo[];
  } {
    let holds = true;
    const entities: ClockEntityInfo[] = [];
    // Every clause runs every frame, so event baselines and speeds stay current.
    this.clauses.forEach((clause, i) => {
      const outcome = clause.evaluate(frame);
      this.records[i].record(outcome, frame);
      if (!outcome.holds || outcome.unavailable) {
        holds = false;
      }
      entities.push(...outcome.entities);
    });
    if (holds) {
      this.matched = true;
    }
    return { holds, entities: dedupe(entities) };
  }

  private hold(holds: boolean, frame: Frame): boolean {
    if (!this.forLength) {
      return holds;
    }
    if (!holds) {
      this.heldSince = null;
      return false;
    }
    this.heldSince ??= { frame: frame.frame, timeMs: frame.timeMs };
    const heldMs = frame.timeMs - this.heldSince.timeMs;
    this.longestMs = Math.max(this.longestMs, heldMs);
    return this.forLength.unit === 'ms'
      ? heldMs >= this.forLength.amount
      : frame.frame - this.heldSince.frame >= this.forLength.amount;
  }

  start(frame: Frame): void {
    const { holds, entities } = this.evaluate(frame);
    const allStates = this.clauses.every((clause) => !clause.event);
    if (this.forLength) {
      this.hold(holds, frame);
    } else if (holds && allStates) {
      this.pendingTrueAtStart = entities;
    }
  }

  step(frame: Frame) {
    const { holds, entities } = this.evaluate(frame);
    const pending = this.pendingTrueAtStart;
    this.pendingTrueAtStart = null;
    if (pending) {
      this.fired = true;
      return {
        fires: true,
        entities: holds ? entities : pending,
        trueAtStart: true,
      };
    }
    const fires = this.hold(holds, frame);
    if (fires) {
      this.fired = true;
    }
    return { fires, entities, trueAtStart: false };
  }

  unmet(): Unmet {
    const entry: Unmet = { until: this.index, condition: this.text };
    if (this.clauses.length === 1) {
      Object.assign(
        entry,
        this.records[0].details(this.clauses[0], this.fired),
      );
    } else {
      if (!this.matched) {
        entry.matched = false;
      }
      entry.parts = this.clauses.map((clause, i) => ({
        until: this.index,
        condition: clause.text,
        ...this.records[i].details(clause, this.fired),
      }));
    }
    if (this.forLength) {
      entry.longestMs = this.longestMs;
      if (this.clauses.length === 1 && this.matched) {
        delete entry.matched;
      }
    }
    return entry;
  }
}

class JsTracker implements UntilTracker {
  readonly hasError = false;
  private matched = false;
  private last: { value: unknown } | null = null;
  private pendingTrueAtStart = false;

  constructor(
    readonly index: number,
    readonly text: string,
    private readonly fn: JsFunction,
    private readonly world: World,
  ) {}

  private evaluate(): boolean {
    const value = runJs(this.fn, this.world);
    this.last = { value: jsonable(value) };
    if (value) {
      this.matched = true;
    }
    return !!value;
  }

  start(): void {
    this.pendingTrueAtStart = this.evaluate();
  }

  step() {
    const holds = this.evaluate();
    if (this.pendingTrueAtStart) {
      this.pendingTrueAtStart = false;
      return { fires: true, entities: [], trueAtStart: true };
    }
    return { fires: holds, entities: [], trueAtStart: false };
  }

  unmet(): Unmet {
    const entry: Unmet = { until: this.index, condition: this.text };
    if (!this.matched) {
      entry.matched = false;
    }
    if (this.last) {
      entry.last = this.last.value;
    }
    return entry;
  }
}

// ---------------------------------------------------------------------------
// Traces
// ---------------------------------------------------------------------------

interface TraceSampler {
  expr: string;
  entity: ClockEntityInfo | null;
  sample(frame: Frame): unknown;
}

function compileTrace(c: Compiler, trace: TraceAst): TraceSampler {
  switch (trace.kind) {
    case 'field': {
      const accessor = resolveField(trace.field, c.allowUnloaded);
      const target = entityTarget(c, trace.entity, true);
      return {
        expr: trace.text,
        entity: target.initial ? entityInfo(target.initial) : null,
        sample: (frame) => {
          const entity = single(target, frame);
          if (!entity || entity === 'unavailable') {
            return null;
          }
          const read = accessor.read(entity);
          return read.defined ? jsonable(read.value) : null;
        },
      };
    }
    case 'speed': {
      const target = entityTarget(c, trace.entity, true);
      const meter = new SpeedMeter(target);
      return {
        expr: trace.text,
        entity: target.initial ? entityInfo(target.initial) : null,
        sample: (frame) => meter.measure(frame).value,
      };
    }
    case 'distance': {
      const from = entityTarget(c, trace.from, true);
      const to = entityTarget(c, trace.to, true);
      return {
        expr: trace.text,
        entity: from.initial ? entityInfo(from.initial) : null,
        sample: (frame) => {
          const a = single(from, frame);
          const b = single(to, frame);
          if (!a || !b || a === 'unavailable' || b === 'unavailable') {
            return null;
          }
          const pa = worldPosition(a, new Vector3());
          const pb = worldPosition(b, new Vector3());
          return pa && pb ? pa.distanceTo(pb) : null;
        },
      };
    }
    case 'facing': {
      const from = entityTarget(c, trace.from, true);
      const to = entityTarget(c, trace.to, true);
      return {
        expr: trace.text,
        entity: from.initial ? entityInfo(from.initial) : null,
        sample: (frame) => {
          const value = measureFacing(from, to, frame);
          return typeof value === 'number' ? value : null;
        },
      };
    }
    case 'js': {
      const fn = compileJs(trace.source);
      return {
        expr: trace.text,
        entity: null,
        sample: () => jsonable(runJs(fn, c.world)),
      };
    }
  }
}

/** Numbers closer than this, relative to their size (and absolute below 1), are the same value for `firstChange`. */
const CHANGE_EPSILON = 1e-6;

/** Whether two trace values differ beyond float noise (numbers, and numbers inside arrays and objects). */
export function traceValueChanged(a: unknown, b: unknown): boolean {
  if (typeof a === 'number' && typeof b === 'number') {
    if (Number.isNaN(a) || Number.isNaN(b)) {
      return Number.isNaN(a) !== Number.isNaN(b);
    }
    if (a === b) {
      return false;
    }
    return (
      Math.abs(a - b) > CHANGE_EPSILON * Math.max(1, Math.abs(a), Math.abs(b))
    );
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    return (
      a.length !== b.length || a.some((v, i) => traceValueChanged(v, b[i]))
    );
  }
  if (
    a !== null &&
    b !== null &&
    typeof a === 'object' &&
    typeof b === 'object' &&
    !Array.isArray(a) &&
    !Array.isArray(b)
  ) {
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    return (
      ka.length !== kb.length ||
      ka.some(
        (k) =>
          !Object.prototype.hasOwnProperty.call(b, k) ||
          traceValueChanged(
            (a as Record<string, unknown>)[k],
            (b as Record<string, unknown>)[k],
          ),
      )
    );
  }
  return JSON.stringify(a) !== JSON.stringify(b);
}

class TraceRecord {
  start: TracePoint | null = null;
  end: TracePoint | null = null;
  firstChange: TracePoint | null = null;
  min: TracePoint | null = null;
  max: TracePoint | null = null;

  add(point: TracePoint, isStart: boolean): void {
    if (isStart || this.start === null) {
      this.start = point;
    } else if (
      this.firstChange === null &&
      traceValueChanged(point.value, this.start.value)
    ) {
      this.firstChange = point;
    }
    this.end = point;
    if (typeof point.value === 'number') {
      if (this.min === null || point.value < (this.min.value as number)) {
        this.min = point;
      }
      if (this.max === null || point.value > (this.max.value as number)) {
        this.max = point;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Session
// ---------------------------------------------------------------------------

export interface PrepareInput {
  until: string[];
  trace: string[];
  allowUnloaded: boolean;
  lastInput: string | null;
}

/** One advance's conditions and traces, from prepare to release. */
export class ClockSession {
  private started = false;
  private pendingError: ClockFrameResult['conditionError'] | null = null;
  private ecsStart: EntitySnapshot[] | null = null;
  private readonly traceRecords: TraceRecord[];
  private firedUntils = new Set<number>();

  private constructor(
    private readonly world: World,
    private readonly untils: UntilTracker[],
    private readonly traces: TraceSampler[],
  ) {
    this.traceRecords = traces.map(() => new TraceRecord());
  }

  /** Parse results are compiled here; ClockFailure carries the error code. */
  static compile(
    world: World,
    input: PrepareInput,
    untilAsts: UntilAst[],
    traceAsts: TraceAst[],
  ): ClockSession {
    const c: Compiler = {
      world,
      allowUnloaded: input.allowUnloaded,
      lastInput: input.lastInput,
    };
    const untils = untilAsts.map((ast, index): UntilTracker => {
      try {
        if (ast.kind === 'js') {
          return new JsTracker(index, ast.text, compileJs(ast.source), world);
        }
        const clauses = ast.clauses.map((clause) =>
          isEvent(clause) ? compileEvent(c, clause) : compileState(c, clause),
        );
        return new ChainTracker(
          index,
          ast.text,
          clauses,
          ast.forLength,
          ast.clauses.some((clause) => clause.kind === 'error'),
        );
      } catch (error) {
        if (error instanceof ClockFailure) {
          (error as ClockFailure & { until?: number }).until = index;
        }
        throw error;
      }
    });
    const traces = traceAsts.map((ast, index) => {
      try {
        return compileTrace(c, ast);
      } catch (error) {
        if (error instanceof ClockFailure) {
          (error as ClockFailure & { trace?: number }).trace = index;
        }
        throw error;
      }
    });
    return new ClockSession(world, untils, traces);
  }

  private frame(facts: ClockFacts, atStart: boolean): Frame {
    return {
      facts,
      atStart,
      frame: facts.frame,
      timeMs: facts.timeMs,
      presenting: isPresenting(this.world),
    };
  }

  start(facts: ClockFacts): void {
    this.started = true;
    this.ecsStart = captureEcsEntities(this.world);
    const frame = this.frame(facts, true);
    try {
      for (const until of this.untils) {
        try {
          until.start(frame);
        } catch (error) {
          if (error instanceof ConditionError) {
            this.pendingError ??= {
              until: until.index,
              message: error.message,
            };
          } else {
            throw error;
          }
        }
      }
      this.sampleTraces(frame, true);
    } catch (error) {
      this.pendingError ??= this.asConditionError(error);
    }
  }

  private asConditionError(
    error: unknown,
  ): NonNullable<ClockFrameResult['conditionError']> {
    if (error instanceof TraceThrew) {
      return { trace: error.trace, message: error.message };
    }
    return {
      message: `clock evaluator failed: ${
        error instanceof Error ? error.message : String(error)
      }`,
    };
  }

  private sampleTraces(frame: Frame, isStart: boolean): unknown[] {
    return this.traces.map((trace, index) => {
      let value: unknown;
      try {
        value = trace.sample(frame);
      } catch (error) {
        if (error instanceof ConditionError) {
          throw new TraceThrew(index, error.message);
        }
        throw error;
      }
      const sample = value === undefined ? null : value;
      this.traceRecords[index].add(
        { frame: frame.frame, timeMs: frame.timeMs, value: sample },
        isStart,
      );
      return sample;
    });
  }

  afterFrame(facts: ClockFacts): ClockFrameResult {
    if (!this.started) {
      this.start(facts);
      return { stop: null };
    }
    if (this.pendingError) {
      const conditionError = this.pendingError;
      this.pendingError = null;
      return { stop: null, conditionError };
    }
    const frame = this.frame(facts, false);
    const fired: Fired[] = [];
    let error = false;
    let conditionError: ClockFrameResult['conditionError'] | undefined;
    for (const until of this.untils) {
      let result;
      try {
        result = until.step(frame);
      } catch (thrown) {
        if (thrown instanceof ConditionError) {
          conditionError ??= { until: until.index, message: thrown.message };
          continue;
        }
        conditionError ??= this.asConditionError(thrown);
        continue;
      }
      if (result.fires) {
        this.firedUntils.add(until.index);
        if (until.hasError) {
          error = true;
        }
        fired.push({
          until: until.index,
          condition: until.text,
          entities: result.entities,
          ...(result.trueAtStart ? { trueAtStart: true as const } : {}),
        });
      }
    }
    let samples: unknown[] | undefined;
    try {
      samples = this.sampleTraces(frame, false);
    } catch (thrown) {
      conditionError ??= this.asConditionError(thrown);
    }
    const result: ClockFrameResult = { stop: null };
    if (this.traces.length > 0 && samples) {
      result.samples = samples;
    }
    // An `error` condition wins (exit 5); otherwise a thrown js condition
    // stops the advance as condition_error before anything else fires.
    if (fired.length > 0 && (error || !conditionError)) {
      result.stop = { fired, error };
    } else if (conditionError) {
      result.conditionError = conditionError;
    }
    return result;
  }

  finish(): ClockFinishResult {
    const unmet = this.untils
      .filter((until) => !this.firedUntils.has(until.index))
      .map((until) => until.unmet());
    const trace: TraceSummary[] = this.traces.map((sampler, index) => {
      const record = this.traceRecords[index];
      return {
        expr: sampler.expr,
        entity: sampler.entity,
        start: record.start,
        end: record.end,
        firstChange: record.firstChange,
        min: record.min,
        max: record.max,
      };
    });
    return { unmet, trace, ecs: this.ecsChanges() };
  }

  private ecsChanges(): ClockFinishResult['ecs'] {
    if (!this.ecsStart) {
      return { changes: [], created: 0, destroyed: 0 };
    }
    const end = captureEcsEntities(this.world);
    const { entities, summary } = diffEcsEntities(this.ecsStart, end);
    const startByIndex = new Map(
      this.ecsStart.map((entity) => [entity.entityIndex, entity]),
    );
    const endByIndex = new Map(
      end.map((entity) => [entity.entityIndex, entity]),
    );
    const changes: ClockEcsChange[] = [];
    for (const diff of entities) {
      if (diff.status !== 'changed') {
        continue;
      }
      const name = diff.name ?? null;
      for (const component of diff.components ?? []) {
        if (component.status === 'changed') {
          for (const field of component.fields ?? []) {
            changes.push({
              entity: diff.entityIndex,
              name,
              component: component.componentId,
              field: field.field,
              from: field.from ?? null,
              to: field.to ?? null,
            });
          }
        } else {
          const added = component.status === 'added';
          const values = (added ? endByIndex : startByIndex).get(
            diff.entityIndex,
          )?.components[component.componentId];
          changes.push({
            entity: diff.entityIndex,
            name,
            component: component.componentId,
            field: '*',
            from: added ? null : (values ?? {}),
            to: added ? (values ?? {}) : null,
          });
        }
      }
    }
    return { changes, created: summary.added, destroyed: summary.removed };
  }
}

class TraceThrew extends Error {
  constructor(
    readonly trace: number,
    message: string,
  ) {
    super(message);
  }
}
