/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Boxes and timber: slab (rounded box), plank (grain + darker ends), beam / post,
 * frameRail (tube or box frame along a polyline) and panelInset (framed panel).
 * Unless noted, a part sits on its frame's y = 0 and is centred in x / z.
 */

import { Vector3 } from '@iwsdk/core';
import { rbox, rod, type V3 } from '../core.js';
import { aim, type B } from '../builder.js';
import { cyl, grain, rboxN, sphere } from '../geo.js';
import { type Look, tint } from '../look.js';

/** Rounded box standing on y = 0 (r defaults to 18 % of the smallest side, 4 mm to 2.5 cm). */
export function slab(b: B, w: number, h: number, d: number, look: Look, r?: number): void {
  const rr = r ?? Math.min(0.025, Math.max(0.004, Math.min(w, h, d) * 0.18));
  b.add(rbox(w, h, d, Math.min(rr, Math.min(w, h, d) / 2 - 1e-4)), look, { p: [0, h / 2, 0] });
}

export interface PlankOpts {
  len: number;
  w: number;
  t: number;
  look: Look;
  /** Long axis (default 'x'). */
  axis?: 'x' | 'z';
  /** Grain streak strength (default 0.14) and seed. */
  grain?: number;
  seed?: number;
  /** Worn, slightly uneven top (0..1). */
  wear?: number;
  /** Mark a `top` anchor (name or false). Default false. */
  top?: string | false;
  /** Edge radius (default 30 % of t). */
  r?: number;
}

/** A board with vertex-colour grain and darker end grain, lying on y = 0. */
export function plank(b: B, o: PlankOpts): void {
  const axis = o.axis ?? 'x';
  const segs = Math.max(1, Math.min(16, Math.round(o.len / 0.16)));
  const g = axis === 'x' ? rboxN(o.len, o.t, o.w, o.r ?? o.t * 0.3, segs, 1, 2) : rboxN(o.w, o.t, o.len, o.r ?? o.t * 0.3, 2, 1, segs);
  grain(g, { axis, strength: o.grain ?? 0.14, seed: o.seed ?? 3, scale: 26, ends: [-o.len / 2, o.len / 2] });
  if (o.wear) {
    const s = o.seed ?? 3;
    tint(g, (x, y, z) => 1 - o.wear! * 0.12 * (Math.sin(x * 13 + s) * Math.sin(z * 17 + s * 2) * 0.5 + 0.5) * (y > 0 ? 1 : 0.4));
  }
  b.add(g, o.look, { p: [0, o.t / 2, 0] });
  if (o.top) b.mark(o.top, [0, o.t, 0]);
}

export interface BeamOpts {
  len: number;
  /** Square section [w, d] or a round radius. */
  section: [number, number] | number;
  look: Look;
  /** Vertical post (default) or a beam along 'x' / 'z' (then centred on the origin). */
  axis?: 'y' | 'x' | 'z';
  /** Bolt heads near both ends (material). */
  bolts?: Look;
  /** Cap blocks / finials at the top of a post (material). */
  cap?: Look;
  grain?: boolean;
  seed?: number;
}

/** Timber or steel member. A post stands on y = 0; x / z beams are centred. */
export function beam(b: B, o: BeamOpts): void {
  const axis = o.axis ?? 'y';
  const round = typeof o.section === 'number';
  const segs = Math.max(1, Math.min(16, Math.round(o.len / 0.12)));
  let g;
  if (round) {
    const r = o.section as number;
    g = cyl(r, o.len, 12);
    g.translate(0, -o.len / 2, 0);
  } else {
    const [w, d] = o.section as [number, number];
    g = rboxN(w, o.len, d, Math.min(w, d) * 0.12, 1, segs, 1);
  }
  if (o.grain !== false && !round) grain(g, { axis: 'y', strength: 0.12, seed: o.seed ?? 5, scale: 30, ends: [-o.len / 2, o.len / 2] });
  const r: V3 = axis === 'y' ? [0, 0, 0] : axis === 'x' ? [0, 0, Math.PI / 2] : [Math.PI / 2, 0, 0];
  const p: V3 = axis === 'y' ? [0, o.len / 2, 0] : [0, 0, 0];
  b.add(g, o.look, { p, r });
  const w = round ? (o.section as number) * 2 : (o.section as [number, number])[0];
  const d = round ? w : (o.section as [number, number])[1];
  if (o.bolts) {
    for (const t of [0.12, 0.88]) {
      const along = axis === 'y' ? t * o.len : (t - 0.5) * o.len;
      const at: V3 = axis === 'y' ? [0, along, d / 2] : axis === 'x' ? [along, 0, d / 2] : [0, d / 2, along];
      const facing: V3 = axis === 'z' ? [0, 1, 0] : [0, 0, 1];
      const bolt = cyl(Math.max(0.006, w * 0.09), 0.006, 6);
      bolt.rotateX(Math.PI / 2);
      b.add(bolt, o.bolts, { p: at, r: aim(facing) });
    }
  }
  if (o.cap && axis === 'y') {
    b.add(rbox(w * 1.25, Math.max(0.01, w * 0.25), d * 1.25, Math.max(0.003, w * 0.06)), o.cap, { p: [0, o.len + w * 0.12, 0] });
  }
}

/** A vertical post on y = 0 (beam with axis 'y'). */
export function post(b: B, len: number, section: [number, number] | number, look: Look, cap?: Look): void {
  beam(b, { len, section, look, axis: 'y', cap });
}

export interface FrameRailOpts {
  pts: V3[];
  look: Look;
  /** Tube radius (default 0.012) or a box section [w, h]. */
  r?: number;
  box?: [number, number];
  closed?: boolean;
  /** Balls at the joints (tube frames). Default true for tubes. */
  joints?: boolean;
}

/** Tube or box-section frame along a polyline (stands, racks, rails, bike frames). */
export function frameRail(b: B, o: FrameRailOpts): void {
  const pts = o.closed ? [...o.pts, o.pts[0]] : o.pts;
  const r = o.r ?? 0.012;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const c = pts[i];
    if (o.box) {
      const A = new Vector3(...a);
      const C = new Vector3(...c);
      const len = A.distanceTo(C);
      const mid = A.clone().add(C).multiplyScalar(0.5);
      const dir = C.clone().sub(A).normalize();
      const up: V3 = Math.abs(dir.y) > 0.9 ? [0, 0, 1] : [0, 1, 0];
      b.add(rbox(o.box[0], o.box[1], len + o.box[0] * 0.98, Math.min(o.box[0], o.box[1]) * 0.15), o.look, { p: [mid.x, mid.y, mid.z], r: aim([dir.x, dir.y, dir.z], up) });
    } else {
      b.add(rod(a, c, r, r, 10), o.look);
    }
  }
  if (!o.box && o.joints !== false) {
    const js = o.closed ? o.pts : o.pts;
    for (const p of js) b.add(sphere(r * 1.08, 10, 8), o.look, { p });
  }
}

export interface PanelInsetOpts {
  w: number;
  h: number;
  /** Total thickness (default 0.03). */
  t?: number;
  /** Frame width (default 12 % of the smaller side). */
  frame?: number;
  look: Look;
  /** Centre panel material (default the frame's). */
  panel?: Look;
  style?: 'recessed' | 'raised' | 'flat';
  /** Mark the `face` anchor at the front centre (name or false). */
  face?: string | false;
}

/** Framed panel facing +Z, standing on y = 0 (doors, cabinet fronts, machine faces). */
export function panelInset(b: B, o: PanelInsetOpts): void {
  const t = o.t ?? 0.03;
  const f = o.frame ?? Math.min(o.w, o.h) * 0.12;
  const rr = Math.min(0.006, t * 0.25);
  // stiles and rails
  b.add(rbox(f, o.h, t, rr), o.look, { p: [-(o.w - f) / 2, o.h / 2, 0] });
  b.add(rbox(f, o.h, t, rr), o.look, { p: [(o.w - f) / 2, o.h / 2, 0] });
  b.add(rbox(o.w - f * 2 + 0.002, f, t, rr), o.look, { p: [0, f / 2, 0] });
  b.add(rbox(o.w - f * 2 + 0.002, f, t, rr), o.look, { p: [0, o.h - f / 2, 0] });
  const style = o.style ?? 'recessed';
  const pw = o.w - f * 2 + 0.004;
  const ph = o.h - f * 2 + 0.004;
  const pt = style === 'raised' ? t * 0.9 : t * 0.5;
  const pz = style === 'recessed' ? -t * 0.2 : style === 'raised' ? t * 0.05 : 0;
  b.add(rbox(pw, ph, pt, Math.min(rr, pt * 0.3)), o.panel ?? o.look, { p: [0, o.h / 2, pz] });
  if (style === 'raised') b.add(rbox(pw * 0.8, ph * 0.8, pt * 1.15, Math.min(0.01, pt * 0.4)), o.panel ?? o.look, { p: [0, o.h / 2, pz] });
  if (o.face !== false) b.mark(o.face ?? 'face', [0, o.h / 2, t / 2]);
}
