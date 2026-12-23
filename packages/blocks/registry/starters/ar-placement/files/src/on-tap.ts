/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Entity, Group } from '@iwsdk/core';

type TapHandler = (product: { group: Group; entity: Entity }) => void;
/** Called by PlacementSystem (src/game.ts). */
export const tapHandlers: TapHandler[] = [];

/**
 * Run `fn` when the player taps a placed product (a short trigger press without dragging it). Use it for
 * interactive products (show a fact, play a sound, animate). Holding the trigger still slides the product.
 */
export function onTap(fn: TapHandler): void {
  tapHandlers.push(fn);
}
