/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createComponent, defineComponents, Types } from '@iwsdk/core';
import { blockComponents } from './blocks/index.js';

/** The "Show room scan" toggle; on the `game-state` entity, added by RoomScanSystem. */
export const RoomScan = createComponent('RoomScan', {
  shown: { type: Types.Boolean, default: false },
});

export default defineComponents([...blockComponents, RoomScan]);
