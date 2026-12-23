/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { AnyComponent, Entity, Object3D, World } from '@iwsdk/core';
import { liveEntities } from './resolve.js';

/**
 * The agent-time determinism digest: 8 lowercase hex chars over
 *
 * 1. every live entity, in index order: its index and generation, then its
 *    components sorted by id, each with its schema fields sorted by name and
 *    their values;
 * 2. every Object3D under `world.scene`, in traversal order: its matrixWorld.
 *
 * Numbers are hashed as their raw float64 bits (NaN canonicalized), never as
 * formatted text; strings as UTF-8 with a length prefix; `Object` fields by a
 * bounded walk with sorted keys. Nothing iterates a Map or Set. Pixels, logs,
 * audio and the DOM are out of scope.
 */
export function computeDigest(world: World): string {
  const hash = new Hasher();
  hash.tag(0x45); // 'E'
  for (const entity of liveEntities(world)) {
    hashEntity(hash, entity);
  }
  hash.tag(0x4f); // 'O'
  const scene = world.scene as Object3D | undefined;
  if (scene) {
    hashObjectTree(hash, scene);
  }
  return hash.hex();
}

const VECTOR_TYPES = new Set(['Vec2', 'Vec3', 'Vec4', 'Color']);
const MAX_OBJECT_DEPTH = 4;
const MAX_OBJECT_KEYS = 64;
const MAX_ARRAY_ITEMS = 256;

function hashEntity(hash: Hasher, entity: Entity): void {
  hash.tag(0x01);
  hash.number(entity.index);
  hash.number(entity.generation);
  const components = [...entity.getComponents()].sort((a, b) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
  );
  hash.number(components.length);
  for (const component of components) {
    hashComponent(hash, entity, component);
  }
}

function hashComponent(
  hash: Hasher,
  entity: Entity,
  component: AnyComponent,
): void {
  hash.string(component.id);
  const schema = component.schema as Record<string, { type: string }>;
  const keys = Object.keys(schema).sort();
  hash.number(keys.length);
  const access = entity as unknown as {
    getVectorView(component: AnyComponent, key: string): ArrayLike<number>;
    getValue(component: AnyComponent, key: string): unknown;
  };
  for (const key of keys) {
    hash.string(key);
    const type = schema[key].type;
    if (VECTOR_TYPES.has(type)) {
      const view = access.getVectorView(component, key);
      hash.number(view.length);
      for (let i = 0; i < view.length; i++) {
        hash.number(view[i]);
      }
      continue;
    }
    const value = access.getValue(component, key);
    if (type === 'Entity') {
      const target = value as Entity | null;
      hash.tag(target ? 0x02 : 0x03);
      if (target) {
        hash.number(target.index);
        hash.number(target.generation);
      }
      continue;
    }
    hashValue(hash, value, 0, new Set());
  }
}

/** A bounded, order-stable walk over a field value. */
function hashValue(
  hash: Hasher,
  value: unknown,
  depth: number,
  seen: Set<object>,
): void {
  if (value === null) {
    hash.tag(0x10);
    return;
  }
  switch (typeof value) {
    case 'undefined':
      hash.tag(0x11);
      return;
    case 'boolean':
      hash.tag(value ? 0x12 : 0x13);
      return;
    case 'number':
      hash.tag(0x14);
      hash.number(value);
      return;
    case 'string':
      hash.tag(0x15);
      hash.string(value);
      return;
    case 'bigint':
      hash.tag(0x16);
      hash.string(value.toString());
      return;
    case 'function':
    case 'symbol':
      hash.tag(0x17);
      return;
    default:
      break;
  }
  const object = value as Record<string, unknown>;
  if (seen.has(object) || depth >= MAX_OBJECT_DEPTH) {
    hash.tag(0x18);
    return;
  }
  if (ArrayBuffer.isView(object)) {
    hash.tag(0x19);
    const view = object as unknown as ArrayLike<number | bigint>;
    const length = Math.min(view.length ?? 0, MAX_ARRAY_ITEMS);
    hash.number(view.length ?? 0);
    for (let i = 0; i < length; i++) {
      const item = view[i];
      if (typeof item === 'bigint') {
        hash.string(item.toString());
      } else {
        hash.number(item);
      }
    }
    return;
  }
  // three objects and other live handles: identify by kind, not contents.
  const live = object as {
    isObject3D?: boolean;
    isMaterial?: boolean;
    isTexture?: boolean;
    isBufferGeometry?: boolean;
    name?: unknown;
    type?: unknown;
  };
  if (
    live.isObject3D ||
    live.isMaterial ||
    live.isTexture ||
    live.isBufferGeometry
  ) {
    hash.tag(0x1a);
    hash.string(typeof live.type === 'string' ? live.type : '');
    hash.string(typeof live.name === 'string' ? live.name : '');
    return;
  }
  if (object instanceof Map || object instanceof Set) {
    // Insertion order is app-defined; only the size is hashed.
    hash.tag(0x1b);
    hash.number(object.size);
    return;
  }
  seen.add(object);
  if (Array.isArray(object)) {
    hash.tag(0x1c);
    hash.number(object.length);
    const length = Math.min(object.length, MAX_ARRAY_ITEMS);
    for (let i = 0; i < length; i++) {
      hashValue(hash, object[i], depth + 1, seen);
    }
  } else {
    hash.tag(0x1d);
    const keys = Object.keys(object).sort().slice(0, MAX_OBJECT_KEYS);
    hash.number(keys.length);
    for (const key of keys) {
      hash.string(key);
      hashValue(hash, object[key], depth + 1, seen);
    }
  }
  seen.delete(object);
}

function hashObjectTree(hash: Hasher, root: Object3D): void {
  // Iterative pre-order traversal, the same order as Object3D.traverse.
  const stack: Object3D[] = [root];
  while (stack.length > 0) {
    const object = stack.pop()!;
    hash.tag(0x20);
    const elements = object.matrixWorld.elements;
    for (let i = 0; i < 16; i++) {
      hash.number(elements[i]);
    }
    for (let i = object.children.length - 1; i >= 0; i--) {
      stack.push(object.children[i]);
    }
  }
}

/** FNV-1a (32-bit) over a byte stream, with a final mix. */
class Hasher {
  private h = 0x811c9dc5;
  private readonly view = new DataView(new ArrayBuffer(8));
  private readonly encoder = new TextEncoder();

  private byte(value: number): void {
    this.h ^= value & 0xff;
    this.h = Math.imul(this.h, 0x01000193) >>> 0;
  }

  tag(value: number): void {
    this.byte(value);
  }

  number(value: number): void {
    // Raw IEEE-754 bits, little-endian; one NaN pattern.
    this.view.setFloat64(0, Number.isNaN(value) ? NaN : value, true);
    for (let i = 0; i < 8; i++) {
      this.byte(this.view.getUint8(i));
    }
  }

  string(value: string): void {
    const bytes = this.encoder.encode(value);
    this.number(bytes.length);
    for (const b of bytes) {
      this.byte(b);
    }
  }

  hex(): string {
    // murmur3's finalizer, so nearby inputs spread over all eight digits.
    let h = this.h;
    h ^= h >>> 16;
    h = Math.imul(h, 0x85ebca6b);
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35);
    h ^= h >>> 16;
    return (h >>> 0).toString(16).padStart(8, '0');
  }
}
