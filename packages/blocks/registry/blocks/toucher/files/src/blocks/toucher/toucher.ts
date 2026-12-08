/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createSystem, Types, Vector3 } from '@iwsdk/core';
import { game } from '../game-state/game-state.js';
import { pulse } from '../kit/haptics.js';
import { hitTarget, targetsNear } from '../targets/targets.js';

/**
 * Hit targets by touching them with a hand or controller: whack-a-mole,
 * punching, popping bubbles. Uses grip positions, so it works for tracked
 * hands and controllers alike.
 */
export class ToucherSystem extends createSystem(
  {},
  {
    /** Reach added around each hand, meters. */
    handRadius: { type: Types.Float32, default: 0.06 },
    /** Minimum hand speed (m/s) for a touch to count. 0 = any contact. */
    minSpeed: { type: Types.Float32, default: 0.25 },
  },
) {
  private last: Record<'left' | 'right', Vector3 | null> = { left: null, right: null };
  private position = new Vector3();

  update(delta: number): void {
    if (!game.playing || delta <= 0) return;
    for (const hand of ['left', 'right'] as const) {
      const space = this.player.gripSpaces[hand];
      if (!space) continue;
      space.getWorldPosition(this.position);
      const previous = this.last[hand];
      const speed = previous ? this.position.distanceTo(previous) / delta : 0;
      this.last[hand] = (previous ?? new Vector3()).copy(this.position);
      if (speed < this.config.minSpeed.value) continue;
      for (const target of targetsNear(this.position, this.config.handRadius.value)) {
        if (hitTarget(target, this.position.clone(), hand)) pulse(this.world, hand, 0.9, 60);
      }
    }
  }
}
