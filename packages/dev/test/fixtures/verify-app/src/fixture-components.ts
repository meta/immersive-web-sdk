/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createComponent, Types } from '@iwsdk/core';

/** A drum pad: lit for a moment when a controller touches it or selects it. */
export const Pad = createComponent('Pad', {
  lit: { type: Types.Boolean, default: false },
  timer: { type: Types.Float32, default: 0 },
});

/** The game phase: 'playing' and 'over' take turns every 0.75 s of app time. */
export const Game = createComponent('Game', {
  phase: { type: Types.String, default: 'playing' },
  clock: { type: Types.Float32, default: 0 },
});

/** A ball that bounces between two walls (x = ±0.6 m). */
export const Ball = createComponent('Ball', {
  vx: { type: Types.Float32, default: 0.8 },
});

/** The settings panel's state: the volume slider (0..1) and the mute button. */
export const Settings = createComponent('Settings', {
  volume: { type: Types.Float32, default: 0.5 },
  muted: { type: Types.Boolean, default: false },
});
