/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { World } from '../../ecs/world.js';
import {
  PhysicsBody,
  PhysicsManipulation,
  PhysicsShape,
  PhysicsSystem,
} from '../../physics/index.js';
import { definedEntries } from './types.js';

export interface PhysicsFeatureOptions {
  useWorker?: boolean;
  updateFrequency?: number;
  interpolation?: boolean;
  applyScale?: boolean;
}

export function install(
  world: World,
  options: PhysicsFeatureOptions | undefined,
): void {
  // Physics runs after Grab so it can respect Pressed overrides.
  world
    .registerComponent(PhysicsBody)
    .registerComponent(PhysicsShape)
    .registerComponent(PhysicsManipulation)
    .registerSystem(PhysicsSystem, {
      priority: -2,
      configData: options
        ? definedEntries({
            useWorker: options.useWorker,
            updateFrequency: options.updateFrequency,
            interpolation: options.interpolation,
            applyScale: options.applyScale,
          })
        : undefined,
    });
}
