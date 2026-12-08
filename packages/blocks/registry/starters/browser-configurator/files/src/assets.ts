/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { defineAssets } from '@iwsdk/core';
import { blockAssets } from './blocks/assets.js';
import { createSampleCube, createSwatchBoard } from './scene-assets/showroom.scene-asset.js';
import { createPlinth, createStudioFloor } from './scene-assets/studio.scene-asset.js';

export default defineAssets({
  ...blockAssets,
  'studio-floor': createStudioFloor(),
  plinth: createPlinth(),
  'swatch-board': createSwatchBoard(),
  'material-sample': createSampleCube(),
});
