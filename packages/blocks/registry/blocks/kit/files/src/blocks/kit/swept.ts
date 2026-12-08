/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Object3D, Vector3 } from '@iwsdk/core';

/**
 * Hits between a swung tool (putter, bat, paddle, saber tip, fist) and a
 * target. A per-frame distance check misses fast swings: at 30 fps a 3 m/s
 * swing moves 10 cm a frame, more than a golf ball, so the head jumps past
 * the target between frames. Test the segment the head swept since the last
 * frame instead.
 *
 * ```ts
 * const putter = new SweptPoint();
 * // in update():
 * const hit = putter.update(putterHead, delta);
 * if (hit.speed > 0.3 && putter.hitsSphere(ball.position, BALL_RADIUS + HEAD_RADIUS)) {
 *   ballVelocity.copy(hit.velocity); // push the ball along the swing
 * }
 * ```
 */
export class SweptPoint {
  /** Where the point was last frame (world space). */
  readonly previous = new Vector3();
  /** Where the point is this frame (world space). */
  readonly current = new Vector3();
  /** Smoothed world velocity (m/s). */
  readonly velocity = new Vector3();
  private valid = false;

  /** Sample `object`'s world position (or `offset` in its local space, e.g. the putter face). */
  update(object: Object3D, delta: number, offset?: Vector3): { velocity: Vector3; speed: number } {
    this.previous.copy(this.current);
    if (offset) this.current.copy(offset).applyMatrix4(object.matrixWorld);
    else object.getWorldPosition(this.current);
    if (!this.valid) {
      this.previous.copy(this.current);
      this.valid = true;
    } else if (delta > 0) {
      // Average over a couple of frames: single-frame deltas jitter with frame time.
      const raw = scratch.copy(this.current).sub(this.previous).divideScalar(delta);
      this.velocity.lerp(raw, 0.6);
    }
    return { velocity: this.velocity, speed: this.velocity.length() };
  }

  /** Forget the last sample (call after teleporting the tool, so the jump is not a swing). */
  reset(): void {
    this.valid = false;
    this.velocity.set(0, 0, 0);
  }

  /** True if the segment swept since last frame passes within `radius` of `center`. */
  hitsSphere(center: Vector3, radius: number): boolean {
    return segmentDistance(this.previous, this.current, center) <= radius;
  }
}

/** Distance from `point` to the segment a-b. */
export function segmentDistance(a: Vector3, b: Vector3, point: Vector3): number {
  const ab = scratch.copy(b).sub(a);
  const lengthSq = ab.lengthSq();
  const t = lengthSq > 0 ? Math.min(1, Math.max(0, scratch2.copy(point).sub(a).dot(ab) / lengthSq)) : 0;
  return scratch2.copy(a).addScaledVector(ab, t).distanceTo(point);
}

const scratch = new Vector3();
const scratch2 = new Vector3();
