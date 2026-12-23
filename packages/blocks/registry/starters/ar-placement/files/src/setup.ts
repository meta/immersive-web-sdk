/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DepthSensingSystem, type World } from '@iwsdk/core';
import { PlacementSystem } from './game.js';

/** Registers the app's systems. Called once from src/index.ts. */
export function setupGame(world: World): void {
  // Depth occlusion: real furniture hides DepthOccludable products (no-op without depth sensing).
  world.registerSystem(DepthSensingSystem, {
    configData: {
      enableDepthTexture: true,
      enableOcclusion: true,
      useFloat32: true,
      blurRadius: 20,
    },
  });
  world.registerSystem(PlacementSystem);
}
