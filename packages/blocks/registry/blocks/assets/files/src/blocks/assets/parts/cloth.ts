/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * cloth(): a sheet with sag, wind ripple, billow, scalloped hem and stripes
 * (flag, banner, bunting flag, awning, tablecloth, towel, curtain, apron, sail).
 * Canonical frame: the top (pinned) edge runs along X at y = 0, the sheet
 * hangs down to y = -h and faces +Z. Double-sided materials are used.
 */

import { noise3, type V3 } from '../core.js';
import type { B } from '../builder.js';
import { surface, sweep } from '../geo.js';
import { doubleSided, type Look } from '../look.js';

export interface ClothOpts {
  w: number;
  h: number;
  look: Look;
  /** Stripe colour and count (stripes run down the sheet, i.e. vertical). */
  look2?: Look;
  stripes?: number;
  /** Horizontal bands instead of vertical stripes. */
  bands?: boolean;
  /** How it hangs: pinned along the top (default), only at the top corners (sags between), or on the left edge (flag). */
  pin?: 'top' | 'corners' | 'left';
  /** Sag of the top edge between corner pins (m). */
  sag?: number;
  /** Wind ripple amplitude (m) and number of waves across the width. */
  wave?: number;
  waves?: number;
  /** Bulge towards +Z (m): canopies, sails. */
  billow?: number;
  /** Scalloped bottom hem: number of scallops and their depth (m). */
  scallops?: number;
  scallopDepth?: number;
  /** Hem trim along the bottom edge (cord / fringe material). */
  trim?: Look;
  /** Grid resolution [across, down]. */
  res?: [number, number];
  seed?: number;
  /** Mark `pins` (top centre) and `edge` (bottom centre). */
  anchors?: boolean;
}

/** Add a cloth sheet. Returns the bottom-edge points (for trims or fringes). */
export function cloth(b: B, o: ClothOpts): V3[] {
  const stripes = o.look2 ? Math.max(1, o.stripes ?? 8) : 1;
  const perStripe = Math.max(2, Math.ceil((o.res?.[0] ?? 24) / stripes));
  const nu = o.bands ? (o.res?.[0] ?? 24) : stripes * perStripe;
  const nv = o.res?.[1] ?? Math.max(4, Math.round((o.h / o.w) * nu * 0.6));
  const seed = o.seed ?? 2;
  const pin = o.pin ?? 'top';
  const sc = o.scallops ?? 0;
  const sd = o.scallopDepth ?? (sc ? (o.w / sc) * 0.35 : 0);
  const fn = (u: number, v: number): V3 => {
    const x = (u - 0.5) * o.w;
    let hem = o.h;
    if (sc) {
      const f = (u * sc) % 1;
      hem = o.h - sd + sd * Math.sin(Math.PI * f);
    }
    let y = -v * hem;
    let z = 0;
    if (pin === 'corners' && o.sag) y -= o.sag * Math.sin(Math.PI * u) * (1 - v * 0.3);
    const free = pin === 'left' ? u : v;
    if (o.wave) {
      const k = o.waves ?? 2;
      const n = noise3(u * 3, v * 3, seed, seed) - 0.5;
      z += o.wave * (Math.sin((pin === 'left' ? u : u) * k * Math.PI * 2 + seed + v * 1.3) + n * 0.6) * Math.pow(free, 0.8);
    }
    if (o.billow) z += o.billow * Math.sin(Math.PI * u) * Math.sin(Math.PI * Math.min(1, v * 1.05));
    return [x, y, z];
  };
  const mA = doubleSided(o.look);
  if (o.look2) {
    const mB = doubleSided(o.look2);
    const stripeOf = (i: number, j: number) => (o.bands ? Math.floor((j / nv) * stripes) : Math.floor(i / perStripe)) % 2;
    b.add(surface(nu, nv, fn, { flip: true, keep: (i, j) => stripeOf(i, j) === 0 }), mA);
    b.add(surface(nu, nv, fn, { flip: true, keep: (i, j) => stripeOf(i, j) === 1 }), mB);
  } else {
    b.add(surface(nu, nv, fn, { flip: true }), mA);
  }
  const hemPts: V3[] = [];
  const n = Math.max(nu, sc * 6);
  for (let i = 0; i <= n; i++) hemPts.push(fn(i / n, 1));
  if (o.trim) b.add(sweep(hemPts, Math.min(0.006, o.w * 0.004), { seg: n * 2, radial: 5, caps: true, curve: 'linear' }), o.trim);
  if (o.anchors) {
    b.mark('pins', fn(0.5, 0));
    b.mark('edge', fn(0.5, 1));
  }
  return hemPts;
}
