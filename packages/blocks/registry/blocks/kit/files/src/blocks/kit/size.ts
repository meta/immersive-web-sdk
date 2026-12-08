/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Minimum sizes for things the player has to find, pick, press or tell apart from 1-1.5 m in a headset.
 *
 *   minSize(pearl, 0.12);                 // scale it up until it reads as at least 12 cm (never down)
 *   readableSize(key);                    // the size a player sees: 0.069 for a 12 x 4 x 2 cm key
 *
 * Muse round 2: "keys are tiny and hard to spot", "pearls are tiny crystals", "the T1/T2 toppings are tiny". At 1.2 m
 * with a 90 degree field of view one centimetre is about 5 pixels of a 1200 pixel frame: a 2 cm gem is a speck.
 * pickable() and pressable() (held block) log one console warning for an object below these sizes.
 */

import { Box3, type Object3D, Vector3 } from '@iwsdk/core';

/** Readable sizes (metres) below which a thing is hard to see from 1-1.5 m. */
export const MIN_SIZE = {
  /** Things to find and collect (keys, pearls, gems, coins, eggs): spotted from 2-3 m. */
  collectible: 0.1,
  /** Toppings, ingredients and other pieces whose presence is the state (on a bowl, pizza, cake). */
  topping: 0.04,
  /** Anything picked up. */
  pickable: 0.03,
  /** Anything pressed (buttons, switches, keys): the kit's rule is at least 3 cm. */
  pressable: 0.03,
} as const;

export type SizeKind = keyof typeof MIN_SIZE;

/** Words that make a picked or pressed thing a collectible in its name (`pickable(world, k, { name: 'brass-key-1' })`). */
const COLLECTIBLE = /(^|[^a-z])(key|keys|coin|coins|gem|gems|jewel|pearl|crystal|shard|token|relic|artifact|artefact|treasure|orb|star|shell|egg|ticket|badge|medal|clue|page|rune|feather|collectible)s?([^a-z]|$)/i;

const box = new Box3();
const part = new Box3();
const size = new Vector3();

/** World-space bounding size of the visible meshes under `obj` (effects such as steam left out). */
export function objectSize(obj: Object3D, out = new Vector3()): Vector3 {
  obj.updateWorldMatrix(true, true);
  box.makeEmpty();
  obj.traverseVisible((o) => {
    const m = o as Object3D & { isMesh?: boolean; geometry?: { boundingBox: Box3 | null; computeBoundingBox(): void } };
    if (!m.isMesh || !m.geometry || /^(steam|stream|hit|drips)$/.test(m.name) || m.userData?.processPart) return;
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    if (!m.geometry.boundingBox) return;
    box.union(part.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld));
  });
  return box.isEmpty() ? out.set(0, 0, 0) : box.getSize(out);
}

/** The size a player sees: the geometric mean of the two largest sides (a 12 x 4 x 2 cm key reads as about 7 cm). */
export function readableSize(obj: Object3D): number {
  objectSize(obj, size);
  const s = [size.x, size.y, size.z].sort((a, b) => b - a);
  return Math.sqrt(s[0] * s[1]);
}

/**
 * Scale `obj` up uniformly so its readable size is at least `min` metres (a 12 cm default suits collectibles, 5 cm
 * toppings). Never scales down. Returns the factor applied (1 = it was big enough).
 */
export function minSize(obj: Object3D, min = 0.12): number {
  const r = readableSize(obj);
  if (r <= 0 || r >= min) return 1;
  const k = min / r;
  obj.scale.multiplyScalar(k);
  obj.updateMatrixWorld(true);
  return k;
}

const warned = new WeakSet<Object3D>();

/**
 * One console warning when `obj` reads smaller than the minimum for `kind` (a pickable or pressable named like a
 * collectible uses the collectible size). Returns true when it warned. Called by pickable() and pressable().
 */
export function warnIfTiny(obj: Object3D, kind: SizeKind, name = obj.name): boolean {
  if (warned.has(obj)) return false;
  const k: SizeKind = (kind === 'pickable' || kind === 'pressable') && COLLECTIBLE.test(name) ? 'collectible' : kind;
  const r = readableSize(obj);
  if (r <= 0 || r >= MIN_SIZE[k]) return false;
  warned.add(obj);
  const what = k === 'collectible' ? 'a thing to find' : k === 'topping' ? 'a topping or piece' : `a ${k}`;
  console.warn(
    `[blocks] "${name || 'object'}" reads ${(r * 100).toFixed(1)} cm across: too small for ${what} at 1-1.5 m (at least ${MIN_SIZE[k] * 100} cm; Muse round 2: "keys are tiny and hard to spot", "the toppings are tiny"). Scale it up with minSize(obj, ${k === 'collectible' ? '0.12' : (MIN_SIZE[k] + 0.01).toFixed(2)}) from ./blocks/kit/size.js, or use the asset's heroScale`,
  );
  return true;
}
