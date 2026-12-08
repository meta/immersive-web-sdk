/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { AssetType, defineAssets } from '@iwsdk/core';
import { blockAssets } from './blocks/assets.js';
import {
  createChairStage,
  createCounter,
  createDisplayTable,
  createHeroPlinth,
  createLoftSet,
  createLoungeSet,
  createLowPlinth,
  createWallShelving,
} from './scene-assets/fixtures.scene-asset.js';
import {
  createArmchair,
  createCableCoil,
  createHeadphones,
  createMugInk,
  createMugSage,
  createMugTerracotta,
  createPocketSpeaker,
  createSmartBulb,
  createSmartSpeaker,
  createTravelCase,
} from './scene-assets/products.scene-asset.js';
import { createCeiling, createLiftPlatform, createStoreShell } from './scene-assets/store.scene-asset.js';

// Stock models come from @iwsdk/example-assets; set VITE_IWSDK_EXAMPLE_ASSET_BASE_URL
// to a local mirror when the CDN is not reachable.
const DEFAULT_STOCK_ASSET_BASE = 'https://cdn.jsdelivr.net/npm/@iwsdk/example-assets@0.4.2/assets';
const stockAssetBase = (import.meta.env.VITE_IWSDK_EXAMPLE_ASSET_BASE_URL?.trim() || DEFAULT_STOCK_ASSET_BASE).replace(
  /\/+$/u,
  '',
);
const stockAssetUrl = (assetId: string, fileName: string) => `${stockAssetBase}/${assetId}/${fileName}`;

export default defineAssets({
  ...blockAssets,
  // Building and fixtures.
  'store-shell': createStoreShell(),
  'store-ceiling': createCeiling(),
  'lift-platform': createLiftPlatform(),
  'hero-plinth': createHeroPlinth(),
  'low-plinth': createLowPlinth(),
  'loft-plinth': createLowPlinth(0.9, 0.5),
  'display-table': createDisplayTable(),
  'chair-stage': createChairStage(),
  counter: createCounter(),
  'wall-shelving': createWallShelving(),
  'lounge-set': createLoungeSet(),
  'loft-set': createLoftSet(),
  // Products.
  headphones: createHeadphones(),
  'cable-coil': createCableCoil(),
  'travel-case': createTravelCase(),
  'mug-terracotta': createMugTerracotta(),
  'mug-sage': createMugSage(),
  'mug-ink': createMugInk(),
  'pocket-speaker': createPocketSpeaker(),
  armchair: createArmchair(),
  'smart-speaker': createSmartSpeaker(),
  'smart-bulb': createSmartBulb(),
  plant: {
    url: stockAssetUrl('plant-sansevieria', 'plantSansevieria.gltf'),
    type: AssetType.GLTF,
    name: 'Snake Plant',
  },
  robot: {
    url: stockAssetUrl('robot', 'robot.gltf'),
    type: AssetType.GLTF,
    name: 'Robot',
  },
});
