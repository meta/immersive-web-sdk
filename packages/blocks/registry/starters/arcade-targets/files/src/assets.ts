/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { defineAssets } from '@iwsdk/core';
import { blockAssets } from './blocks/assets.js';
import { tameFloor } from './blocks/kit/floor.js';
import {
  createPlinth,
  createStage,
  createStudioFloor,
} from './scene-assets/studio.scene-asset.js';

// The level starts as a neutral arena on purpose: theme it for the game
// (see the level brief) instead of keeping generic props.

export default defineAssets({
  ...blockAssets,
  // v96: the pale clay floor showed as a white plane under the starter lights (Muse round 2 castle archery s2:
  // "the floor is overexposed white"); tameFloor caps its albedo. setFloor(world, 'stone') paves it for the request.
  'studio-floor': tameFloor(createStudioFloor()),
  stage: tameFloor(createStage()),
  plinth: createPlinth(),
});
