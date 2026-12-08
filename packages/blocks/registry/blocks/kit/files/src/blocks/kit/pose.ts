/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Object3D, Vector3 } from '@iwsdk/core';

/** Standing eye height used until the headset reports a real pose (meters). */
export const DEFAULT_EYE_HEIGHT = 1.6;
/** Below this the head pose is not trustworthy yet (first frames, desktop preview). */
const MIN_VALID_HEAD_Y = 0.5;

/**
 * World position of the head, with a standing eye height substituted while
 * the pose is not valid yet. On the first frames (and in the desktop preview
 * before XR starts) the head reads at or near the floor, so anything placed
 * relative to it would land on the ground.
 */
export function headPosition(head: Object3D, out = new Vector3()): Vector3 {
  head.getWorldPosition(out);
  if (out.y < MIN_VALID_HEAD_Y) out.y = DEFAULT_EYE_HEIGHT;
  return out;
}

/** True once the head reports a plausible standing or seated pose. */
export function headPoseReady(head: Object3D): boolean {
  return head.getWorldPosition(probe).y >= MIN_VALID_HEAD_Y;
}

const probe = new Vector3();

/**
 * A point in front of the player's eyes (level, `distance` m ahead, `drop` m below eye height): where a win or result
 * banner is seen. v95: Muse round 2 haunted library s2 put "YOU ESCAPED" at a fixed spot in the room and the win
 * frame showed only the room; `fx.celebrate(inFront(world), 'YOU ESCAPED! 0:39')` shows it where the player looks.
 */
export function inFront(world: { camera: Object3D }, distance = 1.3, drop = 0.1, out = new Vector3()): Vector3 {
  headPosition(world.camera, out);
  world.camera.getWorldDirection(dir);
  dir.y = 0;
  if (dir.lengthSq() < 1e-6) dir.set(0, 0, -1);
  dir.normalize();
  return out.addScaledVector(dir, distance).setY(out.y - drop);
}

const dir = new Vector3();
