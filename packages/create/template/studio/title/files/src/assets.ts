/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { AssetType, defineAssets, studioEnvironmentAssets } from '@iwsdk/core';

const publicAssetUrl = (filePath: string): string =>
  `${import.meta.env.BASE_URL}${filePath.replace(/^\/+/u, '')}`;

// The asset catalog: scene JSON places these by id. Add your models (AssetType.GLTF), UIKitML panels,
// audio and procedural *.scene-asset.ts prototypes here.
export default defineAssets({
  // The environment: the studio floor and stage from @iwsdk/core (scene nodes "studio-floor" and "stage"). Theme it
  // here, e.g. studioEnvironmentAssets({ floorColor: '#1d2433', lineColor: '#3b4a66', stageColor: '#2a3142' }), with the
  // sky and lights in public/scenes/main.iwsdk.scene.json; or delete this line and those two nodes for your own set.
  ...studioEnvironmentAssets(),
  'title-panel': {
    url: publicAssetUrl('ui/title.uikitml'),
    type: AssetType.UIKitML,
    name: 'Title Panel',
  },
});
