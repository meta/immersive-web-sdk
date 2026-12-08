/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

export {
  ReferenceSpaceType,
  SessionMode,
  buildSessionInit,
  launchXR,
  normalizeReferenceSpec,
  resolveReferenceSpaceType,
  type DepthSensingFlag,
  type FeatureFlag,
  type ReferenceSpaceSpec,
  type XRFeatureOptions,
  type XROptions,
} from './xr.js';
export { initializeWorld, type WorldOptions } from './world-initializer.js';
export { InlineStereoRenderer } from './inline-stereo.js';
