/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { World } from '@iwsdk/core';
import type { Hand } from './events.js';

/** Vibrate a controller. No-op for hands, the mouse, or outside XR. */
export function pulse(
  world: World,
  hand: Hand,
  intensity = 0.6,
  durationMs = 40,
): void {
  if (hand !== 'left' && hand !== 'right') return;
  const session = world.renderer.xr.getSession();
  if (!session) return;
  for (const source of session.inputSources) {
    if (source.handedness !== hand || !source.gamepad) continue;
    const actuator = (
      source.gamepad as Gamepad & {
        hapticActuators?: Array<{ pulse?: (v: number, ms: number) => void }>;
      }
    ).hapticActuators?.[0];
    actuator?.pulse?.(intensity, durationMs);
  }
}
