/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * hull(): a lofted boat hull with real shell thickness and a rounded gunwale
 * (gondola, kayak, rowboat, canoe, ship). Bow towards +Z, keel bottom at
 * y = 0, port (left, seen from the stern) on +X. Sets `deck`, `bow`, `stern`
 * and `seat` anchors; returns helpers to place fittings on the hull.
 */

import type { V3 } from '../core.js';
import type { B } from '../builder.js';
import { surface, sweep } from '../geo.js';
import type { Look } from '../look.js';

export interface HullOpts {
  len: number;
  beam: number;
  /** Gunwale height above the keel at midships. */
  depth: number;
  /** Rise of the sheer line at the bow / stern (m). */
  sheerBow?: number;
  sheerStern?: number;
  /** Rise of the keel towards the ends (0..1 of depth). */
  rocker?: number;
  /** Plan fullness (0.4 slim kayak .. 1 full barge). */
  fullness?: number;
  /** Section shape: 0 round bilge .. 1 flat bottom with upright sides. */
  flat?: number;
  /** Gondola asymmetry: port half wider by this fraction and the hull bends to starboard. */
  asym?: number;
  look: Look;
  inside?: Look;
  rim?: Look;
  /** Shell thickness (default 2.5 % of the beam). */
  t?: number;
  /** Grid resolution [along, around]. */
  res?: [number, number];
  /** Mark anchors (default true). */
  anchors?: boolean;
}

export interface HullInfo {
  /** Sheer (gunwale) height at a station s in [0 stern, 1 bow]. */
  sheer(s: number): number;
  /** Keel height at s. */
  keel(s: number): number;
  /** Outer half-width at s on a side (+1 port / -1 starboard) at height y. */
  halfWidth(s: number, side: 1 | -1, y?: number): number;
  /** Centre-line x offset at s (gondola bend). */
  centre(s: number): number;
  /** z of a station. */
  z(s: number): number;
}

/** Add a hull. */
export function hull(b: B, o: HullOpts): HullInfo {
  const { len, beam, depth } = o;
  const sb = o.sheerBow ?? depth * 0.3;
  const ss = o.sheerStern ?? depth * 0.2;
  const rocker = (o.rocker ?? 0.25) * depth;
  const full = o.fullness ?? 0.7;
  const n = 2 + (o.flat ?? 0.4) * 2.2;
  const asym = o.asym ?? 0;
  const t = o.t ?? beam * 0.025;
  const [nu, nv] = o.res ?? [56, 18];
  const hw0 = (s: number) => {
    const e = Math.abs(2 * s - 1);
    return (beam / 2) * Math.pow(Math.max(0, 1 - Math.pow(e, 2.0 + full * 2)), 0.45 + (1 - full) * 0.35);
  };
  const sheer = (s: number) => depth + sb * Math.pow(Math.max(0, 2 * s - 1), 2.6) + ss * Math.pow(Math.max(0, 1 - 2 * s), 2.6);
  const keel = (s: number) => rocker * Math.pow(Math.abs(2 * s - 1), 2.4) + Math.max(0, Math.pow(Math.abs(2 * s - 1), 9)) * (sheer(s) - rocker) * 0.85;
  const centre = (s: number) => -asym * beam * 0.55 * Math.sin(Math.PI * s);
  const sideW = (s: number, side: 1 | -1) => hw0(s) * (1 + side * asym);
  const zOf = (s: number) => (s - 0.5) * len;
  const sup = (x: number, e: number) => Math.sign(x) * Math.pow(Math.abs(x), e);
  const pt = (s: number, v: number, inset: number): V3 => {
    const side: 1 | -1 = v < 0.5 ? 1 : -1;
    const a = Math.abs(2 * v - 1);
    const th = a * (Math.PI / 2);
    const w = Math.max(0, sideW(s, side) - inset);
    const yk = keel(s) + inset;
    const ys = sheer(s);
    const x = centre(s) + side * w * sup(Math.sin(th), 2 / n);
    const y = yk + Math.max(0, ys - yk) * (1 - sup(Math.cos(th), 2 / n));
    return [x, y, zOf(s)];
  };
  const S = (u: number) => 0.004 + u * 0.992;
  b.add(surface(nu, nv, (u, v) => pt(S(u), v, 0)), o.look);
  b.add(surface(nu, nv, (u, v) => pt(S(u), v, t), { flip: true }), o.inside ?? o.look);
  // gunwale rails on both sides, and end caps where the shell meets the stems
  for (const side of [1, -1] as const) {
    const rail: V3[] = [];
    for (let i = 0; i <= nu; i++) {
      const s = S(i / nu);
      const v = side === 1 ? 0 : 1;
      const a = pt(s, v, 0);
      const c = pt(s, v, t);
      rail.push([(a[0] + c[0]) / 2, a[1] + t * 0.15, a[2]]);
    }
    b.add(sweep(rail, (u) => t * (0.95 + 0.35 * Math.sin(Math.PI * u)), { seg: nu, radial: 7, caps: 'round', curve: 'linear' }), o.rim ?? o.look);
  }
  for (const s of [S(0), S(1)]) {
    const ring: V3[] = [];
    for (let j = 0; j <= nv; j++) ring.push(pt(s, j / nv, t * 0.5));
    b.add(sweep(ring, t * 0.6, { seg: nv, radial: 6, caps: true, curve: 'linear' }), o.rim ?? o.look);
  }
  const info: HullInfo = {
    sheer,
    keel,
    centre,
    z: zOf,
    halfWidth: (s, side, y) => {
      const w = sideW(s, side);
      if (y === undefined) return w;
      const yk = keel(s);
      const ys = sheer(s);
      const k = Math.min(1, Math.max(0, (y - yk) / Math.max(1e-6, ys - yk)));
      // invert y = yk + (ys - yk) (1 - cos^(2/n)) -> cos = (1 - k)^(n / 2)
      const c = Math.pow(1 - k, n / 2);
      const sn = Math.sqrt(Math.max(0, 1 - c * c));
      return w * Math.pow(sn, 2 / n);
    },
  };
  if (o.anchors !== false) {
    b.mark('deck', [centre(0.5), depth, 0]);
    b.mark('bow', [centre(0.995), sheer(0.995), zOf(0.995)]);
    b.mark('stern', [centre(0.005), sheer(0.005), zOf(0.005)]);
    b.mark('seat', [centre(0.5), keel(0.5) + depth * 0.45, 0]);
  }
  return info;
}
