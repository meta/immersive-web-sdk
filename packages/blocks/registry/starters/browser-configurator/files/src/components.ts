/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createComponent, defineComponents, Types } from '@iwsdk/core';
import { blockComponents } from './blocks/index.js';

/** The product and what the player chose for it (src/game.ts). */
export const Configurator = createComponent('Configurator', {
  style: { type: Types.Int32, default: 0 },
  color: { type: Types.Int32, default: 0 },
  /** Status line on the panel. */
  message: { type: Types.String, default: '' },
  /** Frames until the sample's reset pose is applied once more. */
  resetFrames: { type: Types.Int32, default: 0 },
});

/** A colour button on the swatch board (src/game.ts). */
export const ColorSwatch = createComponent('ColorSwatch', {
  index: { type: Types.Int32, default: 0 },
});

/** Desktop camera settings, as passed to DesktopCameraSystem.configure() (src/mouselook.ts). */
export const CameraSettings = createComponent('CameraSettings', {
  mode: { type: Types.Enum, enum: { Orbit: 'orbit', Walk: 'walk' } as const, default: 'orbit' },
  target: { type: Types.Vec3, default: [0, 0, 0] },
  distance: { type: Types.Float64, default: 1 },
  minDistance: { type: Types.Float64, default: 1 },
  maxDistance: { type: Types.Float64, default: 1 },
  yawDeg: { type: Types.Float64, default: 0 },
  pitchDeg: { type: Types.Float64, default: 0 },
  minPitchDeg: { type: Types.Float64, default: 0 },
  maxPitchDeg: { type: Types.Float64, default: 0 },
  autoRotateDegPerSec: { type: Types.Float64, default: 0 },
  autoRotateAfterSec: { type: Types.Float64, default: 0 },
});

/** Where the player has turned and zoomed the desktop camera: goals and current values (src/mouselook.ts). */
export const CameraView = createComponent('CameraView', {
  yawGoal: { type: Types.Float64, default: 0 },
  pitchGoal: { type: Types.Float64, default: 0 },
  distanceGoal: { type: Types.Float64, default: 1 },
  yaw: { type: Types.Float64, default: 0 },
  pitch: { type: Types.Float64, default: 0 },
  distance: { type: Types.Float64, default: 1 },
  walkPitch: { type: Types.Float64, default: 0 },
  idleSeconds: { type: Types.Float64, default: 0 },
});

export default defineComponents([...blockComponents, Configurator, ColorSwatch, CameraSettings, CameraView]);
