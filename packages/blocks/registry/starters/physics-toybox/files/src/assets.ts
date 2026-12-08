/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { defineAssets } from '@iwsdk/core';
import { blockAssets } from './blocks/assets.js';
import {
  createGallerySet,
  createSideboardSet,
} from './scene-assets/decor.scene-asset.js';
import {
  createBalloon,
  createLane,
  createMug,
  createPlank,
  createPottedPlant,
  createPullCube,
  createReturnCapsule,
  createRollBall,
  createShapeBall,
  createShapeBook,
  createShapeCan,
  createShapeCrate,
  createShapeGem,
  createSliderBlock,
  createSliderTrack,
  createWorkbench,
} from './scene-assets/stations.scene-asset.js';
import { createPlinth, createStudioFloor } from './scene-assets/studio.scene-asset.js';

export default defineAssets({
  ...blockAssets,
  'studio-floor': createStudioFloor(),
  plinth: createPlinth(),
  'gallery-set': createGallerySet(),
  'sideboard-set': createSideboardSet(),
  // Station furniture and props (src/scene-assets/stations.scene-asset.ts).
  workbench: createWorkbench(),
  lane: createLane(),
  'slider-track': createSliderTrack(),
  'shape-ball': createShapeBall(),
  'shape-crate': createShapeCrate(),
  'shape-can': createShapeCan(),
  'shape-book': createShapeBook(),
  'shape-gem': createShapeGem(),
  mug: createMug(),
  plank: createPlank(),
  'pull-cube': createPullCube(),
  'return-capsule': createReturnCapsule(),
  'slider-block': createSliderBlock(),
  'roll-ball-red': createRollBall(0xff6b6b),
  'roll-ball-grey': createRollBall(0x9aa0aa),
  balloon: createBalloon(),
  'potted-plant': createPottedPlant(),
});
