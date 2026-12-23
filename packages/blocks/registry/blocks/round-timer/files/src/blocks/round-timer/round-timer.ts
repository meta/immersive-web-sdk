/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createComponent, createSystem, Types } from '@iwsdk/core';
import { game } from '../game-state/game-state.js';
import { on } from '../kit/events.js';
import { playCue } from '../kit/sfx.js';

/**
 * Countdown for timed rounds. Lives on the `game-state` entity. Rounds are
 * untimed until `configureTimer(seconds)` is called, so adding this block
 * never puts a clock on a game that did not ask for one.
 */
export const RoundTimer = createComponent(
  'RoundTimer',
  {
    duration: { type: Types.Float32, default: 0, min: 0, help: 'Seconds per round. 0 = untimed.' },
    remaining: { type: Types.Float32, default: 0 },
  },
  'Round countdown that ends the game at zero.',
);

let duration = 0;

/** Seconds per round; 0 makes rounds untimed. */
export function configureTimer(seconds: number): void {
  duration = seconds;
  const entity = game.entity;
  if (entity?.hasComponent(RoundTimer)) {
    entity.setValue(RoundTimer, 'duration', seconds);
    if (!game.playing) entity.setValue(RoundTimer, 'remaining', seconds);
  }
}

export function timeRemaining(): number {
  return game.entity?.getValue(RoundTimer, 'remaining') ?? 0;
}

/** Add (or with a negative value, remove) time during a round. */
export function addTime(seconds: number): void {
  const entity = game.entity;
  if (!entity?.hasComponent(RoundTimer)) return;
  entity.setValue(
    RoundTimer,
    'remaining',
    Math.max(0, (entity.getValue(RoundTimer, 'remaining') ?? 0) + seconds),
  );
}

export class RoundTimerSystem extends createSystem({}) {
  private lastWholeSecond = -1;

  init(): void {
    if (game.entity?.hasComponent(RoundTimer)) this.lastWholeSecond = Math.ceil(timeRemaining());
    this.cleanupFuncs.push(
      on('reset', () => {
        const entity = game.entity;
        if (!entity) return;
        if (!entity.hasComponent(RoundTimer)) {
          entity.addComponent(RoundTimer, { duration, remaining: duration });
        }
        entity.setValue(
          RoundTimer,
          'remaining',
          entity.getValue(RoundTimer, 'duration') ?? duration,
        );
      }),
    );
  }

  update(delta: number): void {
    const entity = game.entity;
    if (!entity) return;
    if (!entity.hasComponent(RoundTimer)) {
      entity.addComponent(RoundTimer, { duration, remaining: duration });
    }
    const total = entity.getValue(RoundTimer, 'duration') ?? 0;
    if (!game.playing || total <= 0) return;
    const remaining = Math.max(
      0,
      (entity.getValue(RoundTimer, 'remaining') ?? 0) - delta,
    );
    entity.setValue(RoundTimer, 'remaining', remaining);
    const whole = Math.ceil(remaining);
    if (whole !== this.lastWholeSecond && whole <= 5 && whole > 0) playCue('tick');
    this.lastWholeSecond = whole;
    if (remaining <= 0) game.end('time');
  }
}
