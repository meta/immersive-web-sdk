/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { defineAssets } from '@iwsdk/core';
import { blockAssets } from './blocks/assets.js';
import { createBeacon } from './beacon.js';

export default defineAssets({
  ...blockAssets,
  // Procedural prototype; the scene's spawn-beacon node instantiates it.
  'spawn-beacon': createBeacon(),
});
