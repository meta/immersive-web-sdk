/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { World } from '../../ecs/world.js';
import {
  type BrowserLocomotionControls,
  LocomotionSystem,
  type TurningMethod,
} from '../../locomotion/index.js';
import { definedEntries } from './types.js';

export interface LocomotionFeatureOptions {
  useWorker?: boolean;
  initialPlayerPosition?: [number, number, number];
  comfortAssistLevel?: number;
  turningMethod?: TurningMethod;
  enableJumping?: boolean;
  browserControls?: BrowserLocomotionControls;
}

export function install(
  world: World,
  options: LocomotionFeatureOptions | undefined,
): void {
  world.registerSystem(LocomotionSystem, {
    priority: -5,
    configData: options
      ? definedEntries({
          useWorker: options.useWorker,
          initialPlayerPosition: options.initialPlayerPosition,
          comfortAssist: options.comfortAssistLevel,
          turningMethod: options.turningMethod,
          enableJumping: options.enableJumping,
          browserControls: options.browserControls,
        })
      : undefined,
  });
}
