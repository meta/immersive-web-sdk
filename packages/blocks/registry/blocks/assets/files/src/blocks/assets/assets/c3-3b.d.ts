/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
/**
 * Shop and market (library chunk c3_3b): configurable sneaker, hats + hat stand, guitar stand / wall hook,
 * record crate with LP sleeves, bookshelf + books, toy assortment, jewellery displays, configurable watch,
 * headphones, sunglasses, helmet, backpack, gaming chair, standing desk, pet pen, signboards and bunting /
 * string lights.
 *
 * Conventions: metres, y = 0 at the base, +Z is the front. Wall-mounted pieces (wall hook, fascia, neon) have
 * their back on z = 0; the blade sign's wall is the x = 0 plane. Hanging strings (bunting) span X with their
 * ends at mount0 / mount1. Lights toggle through `lit` (parts lightOn / lightOff).
 */
import { type BufferGeometry } from '@iwsdk/core';
import type { AssetCatalog } from '../asset.js';
import { type B } from '../builder.js';
import { type V3 } from '../core.js';
import { type Look } from '../look.js';
/** Brilliant-cut gem (faceted), table up, centred on its girdle. */
export declare function gemGeo(r: number): BufferGeometry;
export type ShoeKind = 'runner' | 'highTop' | 'skate';
export interface ShoeLooks {
    body: Look;
    sole: Look;
    out: Look;
    laces: Look;
    accent: Look;
    lining: Look;
}
/** Sneaker, heel at -Z, toe at +Z, sole on y = 0. Returns the collar centre (for anchors). */
export declare function buildSneaker(b: B, kind: ShoeKind, L: ShoeLooks): V3;
export declare const lib33b: AssetCatalog;
