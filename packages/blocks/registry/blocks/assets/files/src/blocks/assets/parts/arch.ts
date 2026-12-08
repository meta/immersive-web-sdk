/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Architecture pieces. Walls and openings face +Z; things stand on y = 0 and
 * are centred in x unless noted.
 * roof() on top of walls (y = 0 = wall top), facadeBay() a wall bay with
 * windows / door, windowFrame(), stairs() rising towards -Z, railing() and fence()
 * along X, arch() a round arch opening.
 */

import { Shape } from '@iwsdk/core';
import { rbox, rod, type V3 } from '../core.js';
import type { B } from '../builder.js';
import { extrude, rboxN, sweep } from '../geo.js';
import { type Look, tint } from '../look.js';

export interface RoofOpts {
  type?: 'gable' | 'hip' | 'shed' | 'flat' | 'cone';
  /** Footprint (walls) and ridge height. */
  w: number;
  d: number;
  h: number;
  look: Look;
  /** Eave overhang (default 0.25 m) and fascia / trim material. */
  overhang?: number;
  trim?: Look;
  /** Tile rows as vertex-colour bands (default true). */
  tiles?: boolean;
}

/** Roof standing on y = 0 (the wall top); marks `top` at the ridge. */
export function roof(b: B, o: RoofOpts): void {
  const type = o.type ?? 'gable';
  const ov = o.overhang ?? 0.25;
  const W = o.w + ov * 2;
  const D = o.d + ov * 2;
  const t = 0.06;
  const rows = (g: ReturnType<typeof rboxN>) =>
    o.tiles === false ? g : tint(g, (x, y, z) => 0.9 + 0.1 * (Math.sin((y * 2 + Math.abs(z) + Math.abs(x)) * 28) > 0.4 ? 1 : 0.4));
  if (type === 'gable' || type === 'shed') {
    const slopeLen = type === 'gable' ? Math.hypot(D / 2, o.h) : Math.hypot(D, o.h);
    const ang = type === 'gable' ? Math.atan2(o.h, D / 2) : Math.atan2(o.h, D);
    const sides = type === 'gable' ? [1, -1] : [1];
    for (const s of sides) {
      const g = rows(rboxN(W, t, slopeLen, 0.01, 4, 1, 6));
      const zc = type === 'gable' ? (s * D) / 4 : 0;
      b.add(g, o.look, { p: [0, o.h / 2 + t / 2, zc], r: [s * ang, 0, 0] });
    }
    // gable end walls
    const tri = new Shape();
    tri.moveTo(-o.d / 2, 0);
    tri.lineTo(o.d / 2, 0);
    tri.lineTo(type === 'gable' ? 0 : -o.d / 2, o.h * (o.d / D));
    tri.closePath();
    for (const s of [-1, 1]) b.add(extrude(tri, 0.04, { bevel: 0.004 }).rotateY(Math.PI / 2), o.trim ?? o.look, { p: [(s * o.w) / 2, 0, 0] });
    if (type === 'gable') b.add(rbox(W + 0.04, 0.08, 0.12, 0.02), o.trim ?? o.look, { p: [0, o.h + t * 0.9, 0] });
  } else if (type === 'hip' || type === 'cone') {
    const seg = type === 'cone' ? 24 : 4;
    const R = type === 'cone' ? Math.max(W, D) / 2 : Math.hypot(W, D) / 2;
    const g = rboxN(1, 1, 1, 0.01);
    g.dispose();
    const cone = sweep(
      [
        [0, 0, 0],
        [0, o.h, 0],
      ],
      (u) => R * (1 - u) + 0.01,
      { seg: 6, radial: seg, caps: [true, false], roll: type === 'hip' ? Math.PI / 4 : 0, up: [1, 0, 0] },
    );
    if (type === 'hip') cone.scale(W / (R * Math.SQRT2), 1, D / (R * Math.SQRT2));
    b.add(cone, o.look);
  } else {
    b.add(rbox(W, 0.12, D, 0.02), o.look, { p: [0, 0.06, 0] });
    b.add(rbox(W + 0.06, 0.18, 0.06, 0.02), o.trim ?? o.look, { p: [0, 0.09, D / 2] });
  }
  if (o.trim && type !== 'flat') {
    b.add(rbox(W, 0.05, 0.05, 0.01), o.trim, { p: [0, 0.02, D / 2] });
    b.add(rbox(W, 0.05, 0.05, 0.01), o.trim, { p: [0, 0.02, -D / 2] });
  }
  b.mark('top', [0, o.h, 0]);
}

export interface WindowOpts {
  w: number;
  h: number;
  /** Frame, glass, shutter and sill materials. */
  look: Look;
  glass?: Look;
  shutters?: Look;
  sill?: Look;
  /** Round-topped (Venetian) window. */
  arch?: boolean;
  /** Mullion bars (cross). Default true. */
  bars?: boolean;
}

/** Window standing on its sill at y = 0, facing +Z (set into a wall front at z = 0). */
export function windowFrame(b: B, o: WindowOpts): void {
  const f = Math.min(0.07, o.w * 0.1);
  const glass = o.glass ?? 'glass.tinted';
  const d = 0.06;
  // dark recess behind the glass so the window reads from far away
  b.add(rbox(o.w - f, o.h - f, 0.01, 0.003), 'paint.dark', { p: [0, o.h / 2, -d * 0.8] });
  b.add(rbox(o.w - f, o.h - f, 0.006, 0.002), glass, { p: [0, o.h / 2, -d * 0.35] });
  const sides: [number, number, V3][] = [
    [f, o.h, [-(o.w - f) / 2, o.h / 2, 0]],
    [f, o.h, [(o.w - f) / 2, o.h / 2, 0]],
    [o.w, f, [0, f / 2, 0]],
    [o.w, f, [0, o.h - f / 2, 0]],
  ];
  for (const [w, h, p] of sides) b.add(rbox(w, h, d, 0.008), o.look, { p });
  if (o.bars !== false) {
    b.add(rbox(f * 0.45, o.h - f, d * 0.5, 0.004), o.look, { p: [0, o.h / 2, -d * 0.2] });
    b.add(rbox(o.w - f, f * 0.45, d * 0.5, 0.004), o.look, { p: [0, o.h * 0.55, -d * 0.2] });
  }
  if (o.arch) {
    const r = o.w / 2;
    const pts: V3[] = [];
    for (let i = 0; i <= 12; i++) {
      const a = Math.PI * (i / 12);
      pts.push([Math.cos(a) * (r - f / 2), o.h + Math.sin(a) * (r - f / 2), 0]);
    }
    b.add(sweep(pts, () => [f / 2, d / 2], { seg: 24, radial: 6, caps: true, up: [0, 0, 1] }), o.look);
    const fan = new Shape();
    fan.absarc(0, 0, r - f, 0, Math.PI, false);
    fan.closePath();
    b.add(extrude(fan, 0.01, { bevel: 0.002 }), 'paint.dark', { p: [0, o.h, -d * 0.8] });
    b.add(extrude(fan, 0.006, { bevel: 0.001 }), glass, { p: [0, o.h, -d * 0.35] });
  }
  if (o.sill) b.add(rbox(o.w + 0.08, 0.04, d + 0.06, 0.01), o.sill, { p: [0, -0.02, 0.03] });
  if (o.shutters) {
    for (const s of [-1, 1]) {
      const sw = o.w * 0.52;
      const g = rboxN(sw, o.h, 0.025, 0.006, 1, 8, 1);
      tint(g, (_x, y) => 0.85 + 0.15 * (Math.sin(y * 90) > 0 ? 1 : 0));
      b.add(g, o.shutters, { p: [s * (o.w / 2 + sw / 2 + 0.01), o.h / 2, 0.02] });
    }
  }
  b.mark('sill', [0, 0, d / 2]);
}

export interface FacadeOpts {
  w: number;
  h: number;
  /** Wall, trim, window frame materials. */
  look: Look;
  trim?: Look;
  frame?: Look;
  shutters?: Look;
  /** Storeys (rows of windows) and windows per storey. */
  floors?: number;
  cols?: number;
  /** Door in the middle of the ground floor. */
  door?: Look | false;
  style?: 'plain' | 'venetian' | 'shop';
  /** Wall thickness (default 0.25). */
  t?: number;
}

/** A wall bay with windows (and a door) facing +Z, standing on y = 0, front face at z = 0. */
export function facadeBay(b: B, o: FacadeOpts): void {
  const t = o.t ?? 0.25;
  const floors = o.floors ?? 2;
  const cols = o.cols ?? 2;
  const fh = o.h / floors;
  const wall = rboxN(o.w, o.h, t, 0.02, 4, 6, 1);
  tint(wall, (x, y) => 0.92 + 0.08 * Math.sin(x * 3.1 + y * 2.3) * Math.sin(y * 5.7));
  b.add(wall, o.look, { p: [0, o.h / 2, -t / 2] });
  // string courses between floors and a cornice
  for (let i = 1; i < floors; i++) b.add(rbox(o.w + 0.04, 0.07, 0.06, 0.012), o.trim ?? o.look, { p: [0, i * fh, 0.02] });
  b.add(rbox(o.w + 0.1, 0.14, 0.14, 0.02), o.trim ?? o.look, { p: [0, o.h - 0.07, 0.05] });
  const winW = Math.min(1.1, (o.w / cols) * 0.5);
  const winH = Math.min(fh * 0.55, winW * (o.style === 'venetian' ? 1.5 : 1.35));
  let k = 0;
  for (let f = 0; f < floors; f++)
    for (let c = 0; c < cols; c++) {
      const x = -o.w / 2 + (o.w / cols) * (c + 0.5);
      const y = f * fh + fh * 0.3;
      if (f === 0 && o.door !== false && c === Math.floor(cols / 2)) continue;
      windowFrame(b.at({ p: [x, y, 0.005] }), {
        w: winW,
        h: winH,
        look: o.frame ?? 'paint.white',
        shutters: o.shutters,
        sill: o.trim ?? o.look,
        arch: o.style === 'venetian',
      });
      b.mark(`window${k++}`, [x, y, 0.03]);
    }
  if (o.door !== false) {
    const dw = Math.min(1.1, o.w / cols * 0.6);
    const dh = Math.min(2.2, fh * 0.8);
    const x = -o.w / 2 + (o.w / cols) * (Math.floor(cols / 2) + 0.5);
    b.add(rbox(dw + 0.12, dh + 0.08, 0.06, 0.01), o.trim ?? o.look, { p: [x, dh / 2, 0.01] });
    b.add(rbox(dw, dh, 0.05, 0.008), o.door ?? 'wood.dark', { p: [x, dh / 2, 0.03] });
    b.mark('door', [x, 0, 0.06]);
  }
}

/** Straight stairs rising towards -Z from z = 0; marks `bottom` and `top`. */
export function stairs(b: B, o: { w: number; steps: number; rise?: number; run?: number; look: Look; side?: Look }): void {
  const rise = o.rise ?? 0.17;
  const run = o.run ?? 0.28;
  for (let i = 0; i < o.steps; i++) {
    const g = rboxN(o.w, rise * (i + 1), run, 0.008, 2, 1, 1);
    b.add(g, o.look, { p: [0, (rise * (i + 1)) / 2, -run * (i + 0.5)] });
  }
  if (o.side) {
    for (const s of [-1, 1]) {
      const sh = new Shape();
      sh.moveTo(0, 0);
      sh.lineTo(o.steps * run, o.steps * rise);
      sh.lineTo(o.steps * run, o.steps * rise + 0.12);
      sh.lineTo(0, 0.12);
      sh.closePath();
      b.add(extrude(sh, 0.05, { bevel: 0.006 }).rotateY(-Math.PI / 2), o.side, { p: [(s * (o.w + 0.05)) / 2, 0, 0] });
    }
  }
  b.mark('bottom', [0, 0, 0.1]);
  b.mark('top', [0, o.steps * rise, -o.steps * run]);
}

/** Railing along X from -len / 2 to len / 2: posts, top rail, mid rails or balusters. */
export function railing(b: B, o: { len: number; h?: number; look: Look; rail?: Look; posts?: number; balusters?: boolean }): void {
  const h = o.h ?? 1.0;
  const n = o.posts ?? Math.max(2, Math.round(o.len / 1.2) + 1);
  for (let i = 0; i < n; i++) {
    const x = -o.len / 2 + (o.len * i) / (n - 1);
    b.add(rbox(0.06, h, 0.06, 0.01), o.look, { p: [x, h / 2, 0] });
  }
  b.add(rbox(o.len + 0.08, 0.06, 0.08, 0.02), o.rail ?? o.look, { p: [0, h, 0] });
  if (o.balusters) {
    const m = Math.round(o.len / 0.12);
    for (let i = 0; i <= m; i++) {
      const x = -o.len / 2 + (o.len * i) / m;
      b.add(rod([x, 0.08, 0], [x, h - 0.02, 0], 0.012, 0.012, 6), o.look);
    }
    b.add(rbox(o.len, 0.04, 0.05, 0.01), o.look, { p: [0, 0.08, 0] });
  } else b.add(rbox(o.len, 0.04, 0.04, 0.01), o.rail ?? o.look, { p: [0, h * 0.5, 0] });
}

/** Fence segment along X (picket, rail, rope or metal), standing on y = 0. */
export function fence(b: B, o: { len: number; h?: number; type?: 'picket' | 'rail' | 'rope' | 'metal'; look: Look; accent?: Look }): void {
  const h = o.h ?? 0.9;
  const type = o.type ?? 'picket';
  const posts = Math.max(2, Math.round(o.len / 1.8) + 1);
  for (let i = 0; i < posts; i++) {
    const x = -o.len / 2 + (o.len * i) / (posts - 1);
    if (type === 'rope' || type === 'metal') b.add(rod([x, 0, 0], [x, h, 0], 0.025, 0.025, 10), o.look);
    else b.add(rbox(0.08, h + 0.05, 0.08, 0.012), o.look, { p: [x, (h + 0.05) / 2, 0] });
  }
  if (type === 'picket') {
    for (const y of [h * 0.25, h * 0.75]) b.add(rbox(o.len, 0.07, 0.025, 0.008), o.look, { p: [0, y, 0.05] });
    const n = Math.round(o.len / 0.13);
    const sh = new Shape();
    sh.moveTo(-0.04, 0);
    sh.lineTo(0.04, 0);
    sh.lineTo(0.04, h - 0.06);
    sh.lineTo(0, h);
    sh.lineTo(-0.04, h - 0.06);
    sh.closePath();
    const proto = extrude(sh, 0.02, { bevel: 0.004 });
    for (let i = 0; i < n; i++) b.add(proto.clone(), o.accent ?? o.look, { p: [-o.len / 2 + (i + 0.5) * (o.len / n), 0.02, 0.07] });
    proto.dispose();
  } else if (type === 'rail') {
    for (const y of [h * 0.35, h * 0.68, h]) b.add(rbox(o.len, 0.09, 0.04, 0.012), o.accent ?? o.look, { p: [0, y, 0.05] });
  } else if (type === 'rope') {
    for (let i = 0; i < posts - 1; i++) {
      const x0 = -o.len / 2 + (o.len * i) / (posts - 1);
      const x1 = -o.len / 2 + (o.len * (i + 1)) / (posts - 1);
      const pts: V3[] = [];
      for (let k = 0; k <= 10; k++) {
        const t = k / 10;
        pts.push([x0 + (x1 - x0) * t, h * 0.85 - 0.12 * 4 * t * (1 - t), 0]);
      }
      b.add(sweep(pts, 0.012, { seg: 16, radial: 6 }), o.accent ?? 'fabric.velvet');
    }
  } else {
    b.add(rod([-o.len / 2, h * 0.92, 0], [o.len / 2, h * 0.92, 0], 0.015, 0.015, 8), o.look);
    b.add(rod([-o.len / 2, h * 0.12, 0], [o.len / 2, h * 0.12, 0], 0.015, 0.015, 8), o.look);
    const n = Math.round(o.len / 0.12);
    for (let i = 0; i <= n; i++) {
      const x = -o.len / 2 + (o.len * i) / n;
      b.add(rod([x, 0.04, 0], [x, h, 0], 0.008, 0.008, 6), o.look);
    }
  }
}

/** Round arch (opening w x h, the arch starts at h - w / 2) facing +Z, standing on y = 0. */
export function arch(b: B, o: { w: number; h: number; depth?: number; thick?: number; look: Look; keystone?: Look }): void {
  const d = o.depth ?? 0.4;
  const th = o.thick ?? 0.35;
  const r = o.w / 2;
  const spring = o.h - r;
  const sh = new Shape();
  sh.moveTo(-r - th, 0);
  sh.lineTo(-r, 0);
  sh.lineTo(-r, spring);
  sh.absarc(0, spring, r, Math.PI, 0, true);
  sh.lineTo(r, 0);
  sh.lineTo(r + th, 0);
  sh.lineTo(r + th, spring + r + th);
  sh.lineTo(-r - th, spring + r + th);
  sh.closePath();
  b.add(extrude(sh, d, { bevel: 0.015, curveSegs: 16 }), o.look);
  if (o.keystone) b.add(rbox(th * 0.55, th * 0.75, d + 0.04, 0.01), o.keystone, { p: [0, spring + r + th * 0.3, 0] });
  b.mark('top', [0, spring + r + th, 0]);
}
