/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { World } from '@iwsdk/core';
import { ConfiguratorSystem } from './game.js';
import { DesktopCameraSystem } from './mouselook.js';

/** Registers the configurator's systems. Called once from src/index.ts. */
export function setupGame(world: World): void {
  // The camera system first: ConfiguratorSystem configures it once the product exists.
  world.registerSystem(DesktopCameraSystem).registerSystem(ConfiguratorSystem);
}
