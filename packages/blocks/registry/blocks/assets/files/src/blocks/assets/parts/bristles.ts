/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * bristles(): brush tufts. Canonical frame: the tuft base sits at the origin
 * and the bristles grow along +Y. Sets `tip` at the bristle ends (centre).
 */

import type { BufferGeometry } from '@iwsdk/core';
import { lathe, rng, type V3 } from '../core.js';
import type { B } from '../builder.js';
import { cyl, sweep } from '../geo.js';
import { type Look, tint } from '../look.js';

export type BristleType = 'paint' | 'flat' | 'dust' | 'broom' | 'pushBroom' | 'scrub' | 'tooth' | 'chasen';

export interface BristleOpts {
  type: BristleType;
  look: Look;
  /** Footprint width (x) and depth (z), bristle length (y). Defaults per type. */
  w?: number;
  d?: number;
  len?: number;
  /** Tip colour band (paint on a brush, dust) as a material for the last 30 %. */
  tipLook?: Look;
  /** Binding / ferrule / thread material. */
  accent?: Look;
  /** Spread at the ends (0..1). */
  splay?: number;
  /** Strand count for chasen / tufts. */
  count?: number;
  seed?: number;
  anchors?: boolean;
}

/** Vertex-colour streaks so a solid tuft reads as many strands. */
function streaks(g: ReturnType<typeof lathe>, seed: number, amount = 0.22) {
  return tint(g, (x, y, z) => {
    const a = Math.atan2(z, x);
    const s = Math.sin(a * 37 + seed) * 0.5 + Math.sin(a * 91 + seed * 3) * 0.5;
    return 1 - amount * (0.5 + 0.5 * s) * Math.min(1, y * 40 + 0.3);
  });
}

const TINE_SEG = 6;

/**
 * Close an open radial-3 chasen tine sweep with one triangle per end (on its own end-ring vertices), so each tine
 * is a watertight sliver that renders correctly with a single-sided material (2 tris per tine, not sweep's 6-tri fans).
 */
function closeTine(g: BufferGeometry): BufferGeometry {
  const last = TINE_SEG * 3;
  const idx = [...(g.getIndex()?.array ?? []), 2, 1, 0, last, last + 1, last + 2];
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Add a tuft / brush head. Returns the tip point. */
export function bristles(b: B, o: BristleOpts): V3 {
  const seed = o.seed ?? 7;
  const t = o.type;
  let tip: V3 = [0, 0, 0];
  if (t === 'paint' || t === 'flat' || t === 'dust') {
    const w = o.w ?? (t === 'dust' ? 0.05 : t === 'flat' ? 0.025 : 0.012);
    const len = o.len ?? (t === 'dust' ? 0.06 : t === 'flat' ? 0.035 : 0.03);
    const r = w / 2;
    const splay = o.splay ?? (t === 'dust' ? 0.35 : 0.08);
    const prof: [number, number][] =
      t === 'paint'
        ? [[0, 0], [r, 0], [r * (1.06 + splay), len * 0.45], [r * 0.55, len * 0.86], [r * 0.12, len * 0.98], [0, len]]
        : [[0, 0], [r, 0], [r * (1.04 + splay), len * 0.5], [r * (1 + splay * 1.3), len * 0.92], [r * 0.6, len], [0, len]];
    const g = streaks(lathe(prof, 20, 70), seed);
    if (t !== 'paint') g.scale(1, 1, (o.d ?? w * 0.36) / w);
    if (o.tipLook) {
      // split: the last 30 % in the tip colour
      const cut = len * 0.7;
      const lower = prof.filter(([, y]) => y < cut);
      const rCut = r * (1 + splay * 0.8);
      const upper: [number, number][] = [[0, cut], ...prof.filter(([, y]) => y >= cut)];
      upper.splice(1, 0, [rCut, cut]);
      const gl = streaks(lathe([...lower, [rCut, cut], [0, cut]], 20, 70), seed);
      const gu = streaks(lathe(upper, 20, 70), seed);
      if (t !== 'paint') {
        gl.scale(1, 1, (o.d ?? w * 0.36) / w);
        gu.scale(1, 1, (o.d ?? w * 0.36) / w);
      }
      b.add(gl, o.look);
      b.add(gu, o.tipLook);
      g.dispose();
    } else b.add(g, o.look);
    tip = [0, len, 0];
  } else if (t === 'broom') {
    // fanned straw: a flattened, flared cone with a ragged, streaky hem plus a few loose strands
    const w = o.w ?? 0.3;
    const len = o.len ?? 0.32;
    const d = o.d ?? w * 0.3;
    const g = lathe(
      [
        [0, 0],
        [0.03, 0],
        [w * 0.2, len * 0.3],
        [w * 0.42, len * 0.85],
        [w * 0.5, len],
        [0, len],
      ],
      28,
      80,
    );
    const rnd = rng(seed);
    const jag: number[] = Array.from({ length: 29 }, () => rnd());
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      if (y > len * 0.97) {
        const a = Math.atan2(p.getZ(i), p.getX(i));
        const k = Math.floor(((a + Math.PI) / (2 * Math.PI)) * 28);
        p.setY(i, y - jag[k] * len * 0.06);
      }
    }
    g.scale(1, 1, d / w);
    streaks(g, seed, 0.28);
    b.add(g, o.look);
    if (o.accent) for (const y of [len * 0.12, len * 0.24]) b.add(cyl(w * 0.16, 0.012, 16).scale(1.15, 1, (d / w) * 1.3), o.accent, { p: [0, y, 0] });
    tip = [0, len, 0];
  } else if (t === 'pushBroom' || t === 'scrub' || t === 'tooth') {
    const w = o.w ?? (t === 'pushBroom' ? 0.45 : t === 'scrub' ? 0.12 : 0.025);
    const d = o.d ?? (t === 'pushBroom' ? 0.06 : t === 'scrub' ? 0.05 : 0.01);
    const len = o.len ?? (t === 'pushBroom' ? 0.08 : t === 'scrub' ? 0.025 : 0.011);
    const nx = Math.max(3, Math.round(w / (t === 'tooth' ? 0.0035 : 0.012)));
    const nz = Math.max(2, Math.round(d / (t === 'tooth' ? 0.0035 : 0.012)));
    const tr = Math.min(w / nx, d / nz) * 0.42;
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++) {
        const x = -w / 2 + (i + 0.5) * (w / nx);
        const z = -d / 2 + (j + 0.5) * (d / nz);
        const g = cyl(tr, len * (0.92 + 0.08 * Math.sin(i * 3.1 + j)), 5, tr * 1.25);
        b.add(g, o.look, { p: [x, 0, z] });
      }
    tip = [0, len, 0];
  } else if (t === 'chasen') {
    // bamboo whisk: an outer ring of fine tines that bulge out and curl in, a straight inner core, a woven thread
    const n = o.count ?? 48;
    const r0 = o.w !== undefined ? o.w / 2 : 0.0105;
    const len = o.len ?? 0.062;
    const bulge = (o.splay ?? 1) * 0.031;
    const rnd = rng(seed);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + (rnd() - 0.5) * 0.04;
      const k = 0.94 + rnd() * 0.1;
      const prof: [number, number][] = [
        [r0 * 0.92, 0],
        [r0 + bulge * 0.35, len * 0.28],
        [bulge * 0.98 * k, len * 0.58],
        [bulge * 0.98 * k, len * 0.8],
        [bulge * 0.72 * k, len * 0.95],
        [bulge * 0.48 * k, len * 0.99 * k],
      ];
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const pts = prof.map(([r, y]) => [ca * r, y, sa * r] as V3);
      b.add(closeTine(sweep(pts, (u) => [0.00045, 0.0013 * (1 - u * 0.45)], { seg: TINE_SEG, radial: 3, caps: false, up: [ca, 0, sa] })), o.look);
    }
    // inner core of straight tines
    const core = streaks(
      lathe(
        [
          [0, 0],
          [r0 * 0.8, 0],
          [r0 * 0.75, len * 0.45],
          [r0 * 0.42, len * 0.8],
          [r0 * 0.15, len * 0.86],
          [0, len * 0.86],
        ],
        14,
        70,
      ),
      seed,
      0.35,
    );
    b.add(core, o.look);
    // woven thread around the base of the tines
    if (o.accent) {
      const ring: V3[] = [];
      for (let i = 0; i < 40; i++) {
        const a = (i / 40) * Math.PI * 2;
        const rr = r0 + bulge * 0.12 + 0.0012 * Math.sin(a * 24);
        ring.push([Math.cos(a) * rr, len * 0.1 + 0.0012 * Math.cos(a * 24), Math.sin(a) * rr]);
      }
      b.add(sweep(ring, 0.0009, { seg: 64, radial: 3, closed: true }), o.accent);
    }
    tip = [0, len, 0];
  }
  if (o.anchors !== false) b.mark('tip', tip);
  return tip;
}
