/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { HandleStore } from '@pmndrs/handle';
import { getPointerById } from '@pmndrs/pointer-events';
import type { Object3D } from '../runtime/index.js';

/**
 * Pure helpers backing {@link GrabSystem.forceRelease} and
 * {@link GrabSystem.getHolderHand}. Kept side-effect-free and dependency-light
 * so they can be unit-tested without spinning up the full ECS / xr-input import
 * chain.
 *
 * Not part of the public package API surface — `grab-system.ts` is the only
 * intended caller.
 */

/**
 * Cancel every active pointer on a grab `handle`. Safe to call when `handle`
 * is `undefined`, when the entity is not currently held, or when the
 * underlying `cancel()` throws (errors are swallowed to match the cleanup
 * semantics already used inside `GrabSystem` on Handle-component disqualify).
 */
export function cancelGrabHandle(
  handle: HandleStore<unknown> | undefined,
): void {
  if (!handle) {
    return;
  }
  try {
    handle.cancel();
  } catch {}
}

/**
 * Keep holding `root` after the mesh that was grabbed left it, because the app
 * replaced the mesh or a hot reload built it again. The pointer would go on
 * sending its events to the old mesh, so the object would neither follow the
 * hand nor be let go.
 */
export function keepGrabOn(root: Object3D, handle: HandleStore<unknown>): void {
  for (const [pointerId, grabbed] of handle.capturedObjects) {
    let object: Object3D | null = grabbed;
    while (object && object !== root) {
      object = object.parent;
    }
    if (object) {
      continue;
    }
    const pointer = getPointerById(pointerId);
    const intersection = pointer?.getIntersection();
    if (!pointer?.hasCaptured(grabbed) || !intersection) {
      // The hand let go before the grab could be moved.
      handle['releasePointer'](pointerId, grabbed, undefined);
      continue;
    }
    // The pointer uses its vectors again on every move, so keep copies.
    const point = intersection.point.clone();
    pointer.setIntersection({
      ...intersection,
      localPoint: root.worldToLocal(point.clone()),
      object: root,
      point,
      pointerPosition: intersection.pointerPosition.clone(),
      pointerQuaternion: intersection.pointerQuaternion.clone(),
    });
    pointer.setCapture(root);
    handle.capturedObjects.set(pointerId, root);
    // The old mesh got this frame's move.
    pointer.emitMove({ timeStamp: performance.now() });
  }
}

/**
 * Determine which controller is currently holding the entity backing
 * `handle`, given the candidate pointer IDs per hand.
 *
 * Each hand contributes the IDs of every pointer kind that can capture a
 * grab handle today — near grabs use the `grab` sub-pointer, distance grabs
 * use the `ray` sub-pointer (per `pointerEventsType` on the handle's
 * object). Passing both keeps `getHolderHand` correct across both grab
 * styles without leaking pointer-kind selection into callers.
 *
 * A capture from the gaze ray is attributed to the hand that initiated its
 * current select. Returns `'left'` / `'right'` for single-hand grabs, `'left'`
 * for two-hand grabs (deterministic), and `null` when the entity has no active
 * grabs or none of the candidate IDs match.
 */
export function findHolderHand(
  handle: HandleStore<unknown> | undefined,
  leftPointerIds: readonly number[],
  rightPointerIds: readonly number[],
  gazePointerId?: number,
  gazeHand?: 'left' | 'right' | null,
): 'left' | 'right' | null {
  if (!handle || handle.inputState.size === 0) {
    return null;
  }
  if (leftPointerIds.some((id) => handle.inputState.has(id))) {
    return 'left';
  }
  if (rightPointerIds.some((id) => handle.inputState.has(id))) {
    return 'right';
  }
  return gazeHand != null && gazePointerId != null
    ? handle.inputState.has(gazePointerId)
      ? gazeHand
      : null
    : null;
}

/**
 * Keeps a uniform two-hand scale inside its per-axis limits without changing its proportions: the whole scale is
 * divided by the largest overshoot (pmndrs/handle applies no limits to a uniform scale).
 */
export function clampUniformScale(
  scale: {
    x: number;
    y: number;
    z: number;
    multiplyScalar(s: number): unknown;
  },
  min: ArrayLike<number>,
  max: ArrayLike<number>,
): void {
  const axes = [scale.x, scale.y, scale.z];
  // Only positive, finite limits bound the scale (the defaults are ±Infinity: no limit).
  const ratio = (v: number, limit: number, none: number) =>
    limit > 0 && Number.isFinite(limit) ? Math.abs(v) / limit : none;
  const over = Math.max(...axes.map((v, i) => ratio(v, max[i]!, 0)));
  if (over > 1) {
    scale.multiplyScalar(1 / over);
    return;
  }
  const under = Math.min(...axes.map((v, i) => ratio(v, min[i]!, Infinity)));
  if (under > 0 && under < 1) {
    // An object whose proportions do not fit between the limits keeps to scaleMax.
    scale.multiplyScalar(Math.min(1 / under, over > 0 ? 1 / over : Infinity));
  }
}
