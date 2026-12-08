/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { World } from '../../ecs/world.js';
import {
  XRCylinderLayer,
  XRLayerState,
  XRLayerSystem,
  XRQuadLayer,
} from '../../layers/index.js';

export function install(world: World): void {
  world
    .registerComponent(XRQuadLayer)
    .registerComponent(XRCylinderLayer)
    .registerComponent(XRLayerState)
    .registerSystem(XRLayerSystem, { priority: 1 });
}
