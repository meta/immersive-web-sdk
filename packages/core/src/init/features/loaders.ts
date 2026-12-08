/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { FeatureModule } from './types.js';

/**
 * Optional IWSDK features. Each name matches its `WorldOptions.features` (or
 * `xr.features`) key and the name used by `iwsdkDev({ bundle: { exclude } })`.
 */
export const FEATURE_NAMES = [
  'audio',
  'camera',
  'environmentRaycast',
  'gaze',
  'grabbing',
  'layers',
  'locomotion',
  'physics',
  'sceneUnderstanding',
  'spatialUI',
] as const;

export type FeatureName = (typeof FEATURE_NAMES)[number];

/**
 * One dynamic import per feature. Keep every specifier a string literal: the
 * bundler splits each into its own chunk, and the vite plugin swaps a module
 * for a stub when the feature is excluded.
 */
export const FEATURE_LOADERS: {
  [Name in FeatureName]: () => Promise<FeatureModule<any>>;
} = {
  audio: () => import('./audio.js'),
  camera: () => import('./camera.js'),
  environmentRaycast: () => import('./environment-raycast.js'),
  gaze: () => import('./gaze.js'),
  grabbing: () => import('./grabbing.js'),
  layers: () => import('./layers.js'),
  locomotion: () => import('./locomotion.js'),
  physics: () => import('./physics.js'),
  sceneUnderstanding: () => import('./scene-understanding.js'),
  spatialUI: () => import('./spatial-ui.js'),
};

/** Thrown when an app enables a feature that the build excluded. */
export function excludedFeatureError(name: FeatureName): Error {
  return new Error(
    `[IWSDK] The "${name}" feature is enabled, but this build excludes it ` +
      `(iwsdkDev({ bundle: { exclude: ["${name}"] } })). Remove it from ` +
      `bundle.exclude or turn the feature off.`,
  );
}
