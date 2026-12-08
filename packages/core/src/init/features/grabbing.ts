/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { World } from '../../ecs/world.js';
import { GrabSystem } from '../../grab/index.js';
import { definedEntries } from './types.js';

export function install(
  world: World,
  options: { useHandPinchForGrab?: boolean } | undefined,
): void {
  world.registerSystem(GrabSystem, {
    priority: -3,
    configData: options
      ? definedEntries({ useHandPinchForGrab: options.useHandPinchForGrab })
      : undefined,
  });
}
