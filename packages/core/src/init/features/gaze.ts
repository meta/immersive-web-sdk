/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { World } from '../../ecs/world.js';
import { GazeSystem } from '../../gaze/index.js';
import { definedEntries } from './types.js';

export function install(
  world: World,
  options: Record<string, number | boolean | undefined> | undefined,
): void {
  world.registerSystem(GazeSystem, {
    priority: -4,
    configData: options ? definedEntries(options) : undefined,
  });
}
