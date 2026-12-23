/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * The centre of the play area: the spawn beacon (scene node with the tag `play_center`), and the spawns that stay
 * near it. src/play-area.ts moves the beacon and adds the virtual room around it.
 */

import { type Entity, type Object3D, Vector3 } from '@iwsdk/core';
import { firstTagged } from './blocks/kit/tags.js';
import { collectSpawnPoints, type SpawnPoint } from './blocks/spawner/spawner.js';

export interface PlayAreaOptions {
  /** Real-surface spawns prefer points within this many meters (horizontal) of the beacon. */
  radius: number;
  /** Radius of the virtual ring around the beacon used when no surfaces are scanned. */
  fallbackRadius: number;
  /** Seconds without scanned surfaces before the virtual ring kicks in. */
  fallbackAfter: number;
  /** Height band of virtual-ring spawns, meters above the floor. */
  height: [number, number];
}

/** Set with configurePlayArea(). */
export const playAreaOptions: PlayAreaOptions = {
  radius: 3,
  fallbackRadius: 1.3,
  fallbackAfter: 2.5,
  height: [0.8, 1.8],
};

export function configurePlayArea(next: Partial<PlayAreaOptions>): void {
  Object.assign(playAreaOptions, next);
}

const PLAY_CENTER_TAG = 'play_center';

/** The beacon entity, if the scene has one. */
export function beaconEntity(): Entity | undefined {
  return firstTagged(PLAY_CENTER_TAG);
}

/** World position of the beacon (the play area centre), or null without one. */
export function playAreaCenter(out = new Vector3()): Vector3 | null {
  const object = beaconEntity()?.object3D;
  if (!object) return null;
  return object.getWorldPosition(out);
}

const tmpHead = new Vector3();
const tmpForward = new Vector3();

function flatDistance(a: Vector3, b: Vector3): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

/**
 * Call from a prefab's setup(): when a real-surface spawn landed far from the
 * beacon, move it to a surface point near the beacon (in view when possible).
 */
export function rehomeSpawn(entity: Entity, point: SpawnPoint, head: Object3D): void {
  const object = entity.object3D;
  const center = playAreaCenter();
  if (!object || !center || point.surface === 'virtual') return;
  if (flatDistance(point.position, center) <= playAreaOptions.radius) return;
  const near = collectSpawnPoints().filter(
    (p) => p.surface !== 'virtual' && flatDistance(p.position, center) <= playAreaOptions.radius,
  );
  if (near.length === 0) return;
  let pool = near;
  head.getWorldPosition(tmpHead);
  head.getWorldDirection(tmpForward).negate();
  tmpForward.y = 0;
  tmpForward.normalize();
  const inView = near.filter((p) => {
    const to = p.position.clone().sub(tmpHead);
    to.y = 0;
    return to.lengthSq() > 0 && to.normalize().dot(tmpForward) > 0.34;
  });
  if (inView.length > 0) pool = inView;
  const chosen = pool[Math.floor(Math.random() * pool.length)];
  object.position.copy(chosen.position);
  if (chosen.quaternion) object.quaternion.copy(chosen.quaternion);
}
