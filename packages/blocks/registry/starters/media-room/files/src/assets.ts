/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { defineAssets } from '@iwsdk/core';
import { blockAssets } from './blocks/assets.js';
import { createRoomShell, createSpeaker } from './scene-assets/room.scene-asset.js';

export default defineAssets({
  ...blockAssets,
  'media-room-shell': createRoomShell(),
  speaker: createSpeaker(),
});
