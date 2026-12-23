/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createComponent, defineComponents, Types } from '@iwsdk/core';
import { blockComponents } from './blocks/index.js';

/** Panel choices for new placements; on the preview entity (src/game.ts). */
export const Placement = createComponent('Placement', {
  /** Index into CONFIG.variants. */
  variant: { type: Types.Int32, default: 0 },
  /** Index into CONFIG.occlusionModes. */
  occlusion: { type: Types.Int32, default: 0 },
});

/** A product standing in the room (src/game.ts). */
export const PlacedProduct = createComponent('PlacedProduct', {
  /** Index into CONFIG.variants. */
  variant: { type: Types.Int32, default: 0 },
  /** Height of the surface it stands on. */
  surfaceY: { type: Types.Float64, default: 0 },
  /** The product the panel rotates and recolors. */
  selected: { type: Types.Boolean, default: false },
});

export default defineComponents([...blockComponents, Placement, PlacedProduct]);
