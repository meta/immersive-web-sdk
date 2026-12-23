/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { World } from '@iwsdk/core';
import { ElevatorSystem } from './elevator.js';
import { ProductInfoSystem } from './product-info.js';
import { RestockSystem } from './restock.js';
import { SettingsSystem } from './settings.js';
import { ShowroomSystem } from './showroom.js';

/** Registers the store's systems. Called once from src/index.ts. */
export function setupShowroom(world: World): void {
  world
    .registerSystem(SettingsSystem)
    .registerSystem(ProductInfoSystem)
    .registerSystem(ElevatorSystem)
    .registerSystem(RestockSystem)
    .registerSystem(ShowroomSystem);
}
