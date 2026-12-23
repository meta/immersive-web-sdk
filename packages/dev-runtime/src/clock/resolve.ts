/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  type AnyComponent,
  ComponentRegistry,
  type Entity,
  type World,
} from '@iwsdk/core';
import { closestName, safeSerialize } from '../ecs-debug-tools.js';
import type {
  EntityRef,
  FieldRef,
  Operator,
  Value,
  WhereTerm,
  Query,
} from './grammar.js';
import { describeValue } from './grammar.js';
import type { ClockEntityInfo, ClockErrorCode } from './types.js';

/** A user error found while resolving; turned into `{ ok: false, error }`. */
export class ClockFailure extends Error {
  constructor(
    readonly code: ClockErrorCode,
    message: string,
  ) {
    super(message);
  }
}

type WithObject = Entity & {
  object3D?: import('@iwsdk/core').Object3D;
};

/** What a frame's evaluation needs from the page. */
export interface FrameContext {
  frame: number;
  timeMs: number;
  presenting: boolean;
}

/** Live entities in index order (ELICS' indexLookup is internal; see ecs-debug-tools). */
export function liveEntities(world: World): Entity[] {
  const lookup = (
    world.entityManager as unknown as { indexLookup: (Entity | null)[] }
  ).indexLookup;
  const result: Entity[] = [];
  for (const entity of lookup) {
    if (entity && entity.active) {
      result.push(entity);
    }
  }
  return result;
}

export function entityName(entity: Entity): string | null {
  return (entity as WithObject).object3D?.name || null;
}

/**
 * The live entity name a condition probably meant, as a suggestion only (the condition still fails): the same name
 * up to case, spaces, `-` and `_`; else the one name containing it; else the closest by edit distance.
 */
export function suggestEntityName(world: World, name: string): string | null {
  const names = [
    ...new Set(
      liveEntities(world)
        .map(entityName)
        .filter((entry): entry is string => entry !== null),
    ),
  ];
  const key = (value: string) => value.toLowerCase().replace(/[\s_-]+/gu, '');
  const wanted = key(name);
  const same = names.find((entry) => key(entry) === wanted);
  if (same) {
    return same;
  }
  const containing = names.filter((entry) => key(entry).includes(wanted));
  if (wanted.length > 0 && containing.length === 1) {
    return containing[0];
  }
  return closestName(name, names);
}

export function entityInfo(entity: Entity): ClockEntityInfo {
  return { index: entity.index, name: entityName(entity) };
}

export function objectOf(
  entity: Entity,
): import('@iwsdk/core').Object3D | undefined {
  return (entity as WithObject).object3D;
}

export function isPresenting(world: World): boolean {
  return (
    (world.renderer as { xr?: { isPresenting?: boolean } } | undefined)?.xr
      ?.isPresenting === true
  );
}

/** A reference to one entity that notices when its slot is reused. */
class Held {
  readonly generation: number;
  constructor(readonly entity: Entity) {
    this.generation = entity.generation;
  }
  get(): Entity | null {
    return this.entity.active && this.entity.generation === this.generation
      ? this.entity
      : null;
  }
}

/** Per-frame resolution of an entity reference. */
export type Resolved =
  | { kind: 'entities'; entities: Entity[] }
  | { kind: 'unavailable' };

export interface EntityTarget {
  text: string;
  /** The entity at prepare (for trace summaries). */
  initial: Entity | null;
  resolve(ctx: FrameContext): Resolved;
}

const NEEDS_XR = new Set([
  'controller-left',
  'controller-right',
  'hand-left',
  'hand-right',
]);

/**
 * Resolve an entity reference at prepare. `single`: the form needs exactly
 * one entity, so a shared name is `clock_entity_ambiguous`.
 */
export function resolveEntity(
  world: World,
  ref: EntityRef,
  single: boolean,
): EntityTarget {
  if (ref.kind === 'index') {
    const entity = world.entityManager.getEntityByIndex(ref.index);
    if (!entity || !entity.active) {
      throw new ClockFailure(
        'clock_entity_not_found',
        `no entity ${ref.text}; list entities with: iwsdk ecs find --input-json '{}'`,
      );
    }
    const held = new Held(entity);
    return {
      text: ref.text,
      initial: entity,
      resolve: () => {
        const live = held.get();
        return { kind: 'entities', entities: live ? [live] : [] };
      },
    };
  }
  if (ref.kind === 'name') {
    const matches = liveEntities(world).filter(
      (entity) => entityName(entity) === ref.name,
    );
    if (matches.length === 0) {
      const guess = suggestEntityName(world, ref.name);
      throw new ClockFailure(
        'clock_entity_not_found',
        `no entity is named ${ref.text}${guess ? `. Did you mean '${guess}'? (names match exactly)` : ''}; find names with: iwsdk ecs find --input-json '{"namePattern":"${ref.name.replace(/["\\]/g, '').replaceAll("'", "'\\''")}"}'`,
      );
    }
    if (single && matches.length > 1) {
      throw new ClockFailure(
        'clock_entity_ambiguous',
        `${matches.length} entities are named ${ref.text}: ${matches
          .map((entity) => `#${entity.index}`)
          .join(', ')}; name one by index`,
      );
    }
    const held = matches.map((entity) => new Held(entity));
    return {
      text: ref.text,
      initial: matches[0],
      resolve: () => ({
        kind: 'entities',
        entities: held
          .map((entry) => entry.get())
          .filter((entity): entity is Entity => entity !== null),
      }),
    };
  }
  // Built-ins: IWSDK's persistent rig entities.
  const name = ref.name;
  const presentingNow = isPresenting(world);
  if (name === 'player') {
    const player = world.playerEntity;
    if (!player) {
      throw new ClockFailure(
        'clock_entity_not_found',
        'player: this World has no player rig',
      );
    }
    return {
      text: ref.text,
      initial: player,
      resolve: () => ({
        kind: 'entities',
        entities: world.playerEntity?.active ? [world.playerEntity] : [],
      }),
    };
  }
  if (name === 'headset') {
    const pick = (presenting: boolean): Entity | undefined =>
      presenting ? world.playerHeadEntity : world.cameraEntity;
    const initial = pick(presentingNow);
    if (!initial) {
      throw new ClockFailure(
        'clock_entity_not_found',
        `${ref.text}: this World has no ${presentingNow ? 'head' : 'camera'} entity`,
      );
    }
    return {
      text: ref.text,
      initial,
      resolve: (ctx) => {
        const entity = pick(ctx.presenting);
        return {
          kind: 'entities',
          entities: entity?.active ? [entity] : [],
        };
      },
    };
  }
  if (NEEDS_XR.has(name)) {
    const side = name.endsWith('left') ? 'left' : 'right';
    if (!presentingNow) {
      throw new ClockFailure(
        'clock_entity_not_found',
        `${ref.text} needs XR presenting (enter XR first: iwsdk xr enter && iwsdk clock advance 2s --until "xr presenting")`,
      );
    }
    const grip = () => world.playerSpaceEntities?.gripSpaces?.[side];
    const initial = grip();
    if (!initial) {
      throw new ClockFailure(
        'clock_entity_not_found',
        `${ref.text}: this World has no ${side} grip space entity`,
      );
    }
    return {
      text: ref.text,
      initial,
      resolve: (ctx) => {
        if (!ctx.presenting) {
          return { kind: 'unavailable' };
        }
        const entity = grip();
        return {
          kind: 'entities',
          entities: entity?.active ? [entity] : [],
        };
      },
    };
  }
  throw new ClockFailure('clock_bad_condition', `unknown entity ${ref.text}`);
}

// ---------------------------------------------------------------------------
// Components and fields
// ---------------------------------------------------------------------------

const NUMERIC = new Set(['Int8', 'Int16', 'Int32', 'Float32', 'Float64']);
const VECTOR_LENGTH: Record<string, number> = {
  Vec2: 2,
  Vec3: 3,
  Vec4: 4,
  Color: 4,
};

export type FieldKind =
  | 'number'
  | 'boolean'
  | 'text'
  | 'enum'
  | 'entity'
  | 'object'
  | 'unknown';

/** A component looked up by id, now or (with allowUnloaded) once it registers. */
export class ComponentSlot {
  private component: AnyComponent | undefined;
  constructor(readonly id: string) {
    this.component = ComponentRegistry.getById(id);
  }
  get(): AnyComponent | undefined {
    if (!this.component) {
      this.component = ComponentRegistry.getById(this.id);
    }
    return this.component;
  }
}

export function componentSlot(
  name: string,
  allowUnloaded: boolean,
): ComponentSlot {
  const slot = new ComponentSlot(name);
  if (!slot.get() && !allowUnloaded) {
    throw new ClockFailure(
      'clock_unknown_component',
      `unknown component ${name}; list them with: iwsdk ecs components (or pass --allow-unloaded if it registers later)`,
    );
  }
  return slot;
}

export type ReadResult = { defined: true; value: unknown } | { defined: false };
const UNDEFINED: ReadResult = { defined: false };

export interface FieldAccessor {
  text: string;
  /** Known at prepare, or 'unknown' for a component that isn't loaded yet. */
  kind: FieldKind;
  read(entity: Entity): ReadResult;
}

function worldVisible(object: import('@iwsdk/core').Object3D) {
  for (
    let current: import('@iwsdk/core').Object3D | null = object;
    current;
    current = current.parent
  ) {
    if (!current.visible) {
      return false;
    }
  }
  return true;
}

function object3DField(ref: FieldRef): FieldAccessor {
  if (ref.field === 'worldPosition') {
    if (ref.index === null) {
      throw new ClockFailure(
        'clock_vector_needs_index',
        `${ref.text} is a vector; pick a component: ${ref.text}[0], [1] or [2] (x, y, z)`,
      );
    }
    if (ref.index > 2) {
      throw new ClockFailure(
        'clock_bad_condition',
        `${ref.text}: worldPosition has indexes 0-2 (x, y, z)`,
      );
    }
    const index = ref.index;
    return {
      text: ref.text,
      kind: 'number',
      read: (entity) => {
        const object = objectOf(entity);
        return object
          ? { defined: true, value: object.matrixWorld.elements[12 + index] }
          : UNDEFINED;
      },
    };
  }
  if (ref.field === 'visible' || ref.field === 'worldVisible') {
    if (ref.index !== null) {
      throw new ClockFailure(
        'clock_bad_condition',
        `${ref.text}: Object3D.${ref.field} is not a vector; drop [${ref.index}]`,
      );
    }
    const world = ref.field === 'worldVisible';
    return {
      text: ref.text,
      kind: 'boolean',
      read: (entity) => {
        const object = objectOf(entity);
        if (!object) {
          return UNDEFINED;
        }
        return {
          defined: true,
          value: world ? worldVisible(object) : object.visible,
        };
      },
    };
  }
  throw new ClockFailure(
    'clock_unknown_field',
    `unknown field ${ref.text}; Object3D has worldPosition[i], visible and worldVisible`,
  );
}

interface SchemaField {
  type: string;
  enum?: Record<string, string>;
}

function kindOf(field: SchemaField, index: number | null): FieldKind {
  if (index !== null) {
    return 'number';
  }
  if (NUMERIC.has(field.type)) {
    return 'number';
  }
  switch (field.type) {
    case 'Boolean':
      return 'boolean';
    case 'String':
    case 'FilePath':
      return 'text';
    case 'Enum':
      return 'enum';
    case 'Entity':
      return 'entity';
    default:
      return 'object';
  }
}

/** Check a field reference against a component's schema. */
function checkSchemaField(
  component: AnyComponent,
  ref: FieldRef,
): { field: SchemaField; kind: FieldKind } {
  const field = (component.schema as Record<string, SchemaField>)[ref.field];
  if (!field) {
    throw new ClockFailure(
      'clock_unknown_field',
      `unknown field ${ref.text}; ${component.id} has ${
        Object.keys(component.schema).join(', ') || 'no fields'
      }`,
    );
  }
  const length = VECTOR_LENGTH[field.type];
  if (length !== undefined && ref.index === null) {
    throw new ClockFailure(
      'clock_vector_needs_index',
      `${ref.text} is a ${field.type}; pick a component: ${ref.text}[0] … [${length - 1}]`,
    );
  }
  if (ref.index !== null) {
    if (length === undefined) {
      throw new ClockFailure(
        'clock_bad_condition',
        `${ref.component}.${ref.field} is not a vector (${field.type}); drop [${ref.index}]`,
      );
    }
    if (ref.index >= length) {
      throw new ClockFailure(
        'clock_bad_condition',
        `${ref.text}: a ${field.type} has indexes 0-${length - 1}`,
      );
    }
  }
  return { field, kind: kindOf(field, ref.index) };
}

function readSchemaField(
  entity: Entity,
  component: AnyComponent,
  ref: FieldRef,
  field: SchemaField,
): ReadResult {
  if (!entity.hasComponent(component)) {
    return UNDEFINED;
  }
  const accessor = entity as unknown as {
    getVectorView(component: AnyComponent, key: string): ArrayLike<number>;
    getValue(component: AnyComponent, key: string): unknown;
  };
  if (ref.index !== null) {
    return {
      defined: true,
      value: accessor.getVectorView(component, ref.field)[ref.index],
    };
  }
  const value = accessor.getValue(component, ref.field);
  if (field.type === 'Entity') {
    const target = value as Entity | null;
    return { defined: true, value: target ? entityInfo(target) : null };
  }
  return { defined: true, value };
}

/** Resolve `Component.field[i]` (or an Object3D field) at prepare. */
export function resolveField(
  ref: FieldRef,
  allowUnloaded: boolean,
): FieldAccessor {
  if (ref.component === 'Object3D' && !ComponentRegistry.getById('Object3D')) {
    return object3DField(ref);
  }
  const slot = componentSlot(ref.component, allowUnloaded);
  const component = slot.get();
  if (component) {
    const { field, kind } = checkSchemaField(component, ref);
    return {
      text: ref.text,
      kind,
      read: (entity) => readSchemaField(entity, component, ref, field),
    };
  }
  // Not loaded yet: check the field once the component registers.
  let checked: SchemaField | null | undefined;
  return {
    text: ref.text,
    kind: 'unknown',
    read: (entity) => {
      const loaded = slot.get();
      if (!loaded) {
        return UNDEFINED;
      }
      if (checked === undefined) {
        try {
          checked = checkSchemaField(loaded, ref).field;
        } catch {
          checked = null;
        }
      }
      return checked
        ? readSchemaField(entity, loaded, ref, checked)
        : UNDEFINED;
    },
  };
}

// ---------------------------------------------------------------------------
// Operators
// ---------------------------------------------------------------------------

/** Check an operator's values against a field kind at prepare. */
export function checkOperator(
  accessor: FieldAccessor,
  op: Operator,
  component: AnyComponent | undefined,
  fieldName: string,
): void {
  const values = op.kind === 'compare' ? [op.value] : op.values;
  const kind = accessor.kind;
  if (kind === 'unknown' || kind === 'object') {
    return;
  }
  for (const value of values) {
    const ok =
      (kind === 'number' && value.kind === 'number') ||
      (kind === 'boolean' && value.kind === 'boolean') ||
      ((kind === 'text' || kind === 'enum') && value.kind === 'text') ||
      (kind === 'entity' && value.kind === 'entity');
    if (!ok) {
      const expected =
        kind === 'number'
          ? 'a number'
          : kind === 'boolean'
            ? 'true or false'
            : kind === 'entity'
              ? 'an entity (#index)'
              : "text ('…')";
      throw new ClockFailure(
        'clock_bad_condition',
        `${accessor.text} takes ${expected}; got ${describeValue(value)}`,
      );
    }
    if (kind === 'enum' && component) {
      const field = (component.schema as Record<string, SchemaField>)[
        fieldName
      ];
      const allowed = Object.values(field?.enum ?? {});
      if (
        allowed.length > 0 &&
        !allowed.includes((value as { value: string }).value)
      ) {
        throw new ClockFailure(
          'clock_bad_condition',
          `${accessor.text} is one of ${allowed
            .map((entry) => `'${entry}'`)
            .join(', ')}; got ${describeValue(value)}`,
        );
      }
    }
  }
}

function valueEquals(actual: unknown, expected: Value): boolean {
  switch (expected.kind) {
    case 'number':
    case 'boolean':
    case 'text':
      return actual === expected.value;
    case 'entity':
      return (
        actual !== null &&
        typeof actual === 'object' &&
        (actual as { index?: unknown }).index === expected.index
      );
  }
}

export function applyOperator(op: Operator, actual: unknown): boolean {
  if (op.kind === 'in') {
    const found = op.values.some((value) => valueEquals(actual, value));
    return op.negated ? !found : found;
  }
  if (op.op === '==') {
    return valueEquals(actual, op.value);
  }
  if (op.op === '!=') {
    return !valueEquals(actual, op.value);
  }
  if (typeof actual !== 'number' || op.value.kind !== 'number') {
    return false;
  }
  const target = op.value.value;
  switch (op.op) {
    case '<':
      return actual < target;
    case '<=':
      return actual <= target;
    case '>':
      return actual > target;
    case '>=':
      return actual >= target;
  }
}

/**
 * How far a numeric value is from satisfying `op` (lower is closer), or null
 * when closeness doesn't apply (`!=`, `not in`, non-numbers).
 */
export function closeness(op: Operator, actual: unknown): number | null {
  if (typeof actual !== 'number' || !Number.isFinite(actual)) {
    return null;
  }
  if (op.kind === 'in') {
    if (op.negated) {
      return null;
    }
    let best: number | null = null;
    for (const value of op.values) {
      if (value.kind === 'number') {
        const distance = Math.abs(actual - value.value);
        best = best === null ? distance : Math.min(best, distance);
      }
    }
    return best;
  }
  if (op.value.kind !== 'number') {
    return null;
  }
  const target = op.value.value;
  switch (op.op) {
    case '<':
    case '<=':
      return actual - target;
    case '>':
    case '>=':
      return target - actual;
    case '==':
      return Math.abs(actual - target);
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export interface QueryMatch {
  entities: Entity[];
  /** Every required component is registered (always true without allowUnloaded). */
  defined: boolean;
  /** The `on` built-in doesn't exist this frame (XR ended). */
  unavailable: boolean;
}

export class CompiledQuery {
  private readonly components: ComponentSlot[];
  private readonly without: ComponentSlot[];
  private readonly where: Array<{ accessor: FieldAccessor; op: Operator }>;
  private readonly on: EntityTarget | null;
  readonly needsXr: boolean;

  constructor(
    private readonly world: World,
    query: Query,
    allowUnloaded: boolean,
  ) {
    this.components = query.components.map((name) =>
      componentSlot(name, allowUnloaded),
    );
    this.without = query.without.map((name) =>
      componentSlot(name, allowUnloaded),
    );
    this.where = query.where.map((term: WhereTerm) => {
      const accessor = resolveField(term.field, allowUnloaded);
      checkOperator(
        accessor,
        term.op,
        ComponentRegistry.getById(term.field.component),
        term.field.field,
      );
      return { accessor, op: term.op };
    });
    this.on = query.on ? resolveEntity(world, query.on, false) : null;
    this.needsXr = query.on?.kind === 'builtin' && NEEDS_XR.has(query.on.name);
  }

  match(ctx: FrameContext): QueryMatch {
    let candidates: Entity[];
    if (this.on) {
      const resolved = this.on.resolve(ctx);
      if (resolved.kind === 'unavailable') {
        return { entities: [], defined: true, unavailable: true };
      }
      candidates = resolved.entities;
    } else {
      candidates = liveEntities(this.world);
    }
    const required: AnyComponent[] = [];
    for (const slot of this.components) {
      const component = slot.get();
      if (!component) {
        return { entities: [], defined: false, unavailable: false };
      }
      required.push(component);
    }
    const excluded = this.without
      .map((slot) => slot.get())
      .filter((component): component is AnyComponent => !!component);
    const entities = candidates.filter((entity) => {
      for (const component of required) {
        if (!entity.hasComponent(component)) {
          return false;
        }
      }
      for (const component of excluded) {
        if (entity.hasComponent(component)) {
          return false;
        }
      }
      for (const term of this.where) {
        const read = term.accessor.read(entity);
        if (!read.defined || !applyOperator(term.op, read.value)) {
          return false;
        }
      }
      return true;
    });
    return { entities, defined: true, unavailable: false };
  }
}

/** A JSON-able copy of a measured value for reports. */
export function jsonable(value: unknown): unknown {
  if (value === undefined) {
    return null;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (
    value !== null &&
    typeof value === 'object' &&
    typeof (value as { index?: unknown }).index === 'number' &&
    typeof (value as { generation?: unknown }).generation === 'number' &&
    typeof (value as { hasComponent?: unknown }).hasComponent === 'function'
  ) {
    return entityInfo(value as Entity);
  }
  const copy = safeSerialize(value);
  return copy === undefined ? null : copy;
}
