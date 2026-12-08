/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { World } from '../../ecs/world.js';
import {
  type ColorScheme,
  Follower,
  FollowSystem,
  loadUIKitMLAsset,
  PanelUI,
  PanelUISystem,
  ScreenSpace,
  ScreenSpaceUISystem,
  type UIKitMLAsset,
  type UIKitMLComponentSet,
  type UIKitMLKit,
} from '../../ui/index.js';

export interface SpatialUIFeatureOptions {
  kit?: UIKitMLKit;
  componentSets?: UIKitMLComponentSet[];
  preferredColorScheme?: ColorScheme;
}

function loadOptions(options: SpatialUIFeatureOptions) {
  return {
    ...(options.kit ? { kit: options.kit } : {}),
    ...(options.componentSets ? { componentSets: options.componentSets } : {}),
    ...(options.preferredColorScheme !== undefined
      ? { preferredColorScheme: options.preferredColorScheme }
      : {}),
  };
}

export function install(world: World, options: SpatialUIFeatureOptions): void {
  world
    .registerComponent(PanelUI)
    .registerComponent(ScreenSpace)
    .registerComponent(Follower)
    .registerSystem(PanelUISystem, {
      // Keep UIKit document updates ahead of screen-space layout publishing.
      priority: -3.8,
      configData: loadOptions(options),
    })
    .registerSystem(ScreenSpaceUISystem, {
      // Publish camera-local UI descendants after PanelUISystem updates
      // documents and before CanvasPointerSystem forwards DOM pointer events.
      priority: -3.75,
    })
    .registerSystem(FollowSystem);
}

/** Instantiate a `.uikitml` asset from the world's asset registry. */
export async function instantiateUIKitML(
  assetId: string,
  options: SpatialUIFeatureOptions,
): Promise<UIKitMLAsset> {
  const asset = await loadUIKitMLAsset(assetId, loadOptions(options));
  asset.userData.iwsdkDisposeAsset = () => asset.dispose();
  return asset;
}
