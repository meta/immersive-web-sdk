/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { World } from '../../ecs/world.js';
import {
  SceneUnderstandingSystem,
  XRAnchor,
  XRMesh,
  XRPlane,
} from '../../scene-understanding/index.js';
import { definedEntries } from './types.js';

export function install(
  world: World,
  options: { showWireFrame?: boolean } | undefined,
): void {
  // Updates plane/mesh/anchor debug after input and physics.
  world
    .registerComponent(XRPlane)
    .registerComponent(XRMesh)
    .registerComponent(XRAnchor)
    .registerSystem(SceneUnderstandingSystem, {
      priority: -1,
      configData: options
        ? definedEntries({ showWireFrame: options.showWireFrame })
        : undefined,
    });
}
