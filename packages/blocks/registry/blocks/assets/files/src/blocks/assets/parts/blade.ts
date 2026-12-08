/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * blade(): extruded steel plates with a tapered (ground) edge and a polished
 * edge band (vertex colours: the body is darkened, the band stays bright).
 *
 * Canonical frame: plate in XY, thickness along Z, attachment (tang, eye,
 * ferrule) at the origin, length towards +Y.
 * - Side-edge blades (knife, cleaver, sword, saw, crosscut, razor): the edge faces +X.
 * - End-edge blades (axe, hatchet, putty, scraper, spatula, trowel): the edge is the far +Y end.
 * The crosscut saw is centred on the origin (handles at y = +-len / 2), spine at x = 0.
 * Sets `edge` (+Z = cutting direction) and `tip` anchors unless anchors: false.
 */

import { Vector3 } from '@iwsdk/core';
import type { V3 } from '../core.js';
import { aim, type B } from '../builder.js';
import { polyShape } from '../core.js';
import { extrude, roundShape, type V2 } from '../geo.js';
import { type Look, tint } from '../look.js';

export type BladeShape = 'knife' | 'cleaver' | 'sword' | 'axe' | 'hatchet' | 'saw' | 'crosscut' | 'putty' | 'scraper' | 'spatula' | 'trowel' | 'razor';

export interface BladeOpts {
  shape: BladeShape;
  look: Look;
  /** Length along +Y (default per shape). */
  len?: number;
  /** Width (default per shape). */
  w?: number;
  /** Spine / eye thickness (default per shape). */
  t?: number;
  /** Tooth count for saws. */
  teeth?: number;
  /** Darkening of the unpolished body (0 = none, default 0.45). */
  body?: number;
  anchors?: boolean;
}

export interface BladeInfo {
  edge: V3;
  tip: V3;
  len: number;
  w: number;
}

const DEFAULTS: Record<BladeShape, [len: number, w: number, t: number]> = {
  knife: [0.2, 0.045, 0.0024],
  cleaver: [0.18, 0.09, 0.004],
  sword: [0.7, 0.045, 0.005],
  axe: [0.15, 0.1, 0.034],
  hatchet: [0.1, 0.075, 0.026],
  saw: [0.5, 0.11, 0.0012],
  crosscut: [1.3, 0.13, 0.0022],
  putty: [0.075, 0.05, 0.0016],
  scraper: [0.07, 0.09, 0.0022],
  spatula: [0.12, 0.075, 0.0018],
  trowel: [0.15, 0.075, 0.0025],
  razor: [0.08, 0.018, 0.003],
};

/** Add a blade (see the frame notes above). */
export function blade(b: B, o: BladeOpts): BladeInfo {
  const [dl, dw, dt] = DEFAULTS[o.shape];
  const L = o.len ?? dl;
  const W = o.w ?? dw;
  const t = o.t ?? dt;
  const bodyDark = 1 - (o.body ?? 0.45);
  let pts: V2[] = [];
  let radius: number | number[] = Math.min(W, L) * 0.04;
  // thickness factor and polish factor as functions of the canonical point
  let thick: (x: number, y: number) => number = () => 1;
  let polish: (x: number, y: number) => number = () => 0;
  let edge: V3 = [W, L / 2, 0];
  let edgeDir: V3 = [1, 0, 0];
  let tip: V3 = [0, L, 0];
  const s = o.shape;
  if (s === 'knife' || s === 'razor') {
    pts = [
      [0, 0],
      [W, 0],
      [W, L * 0.55],
      [W * 0.75, L * 0.86],
      [W * 0.06, L],
      [0, L * 0.86],
    ];
    if (s === 'razor') pts = [[0, 0], [W, 0], [W * 1.05, L * 0.7], [W * 0.9, L], [0, L * 0.95]];
    radius = [W * 0.05, W * 0.05, 0, W * 0.3, W * 0.03, W * 0.2];
    thick = (x) => Math.max(0.25, 1 - x / W);
    polish = (x) => (x > W * 0.72 ? 1 : 0);
    tip = [W * 0.06, L, 0];
  } else if (s === 'cleaver') {
    pts = [
      [0, 0],
      [W, 0],
      [W, L],
      [0, L],
    ];
    radius = [W * 0.03, W * 0.03, W * 0.12, W * 0.06];
    thick = (x) => Math.max(0.3, 1 - (x / W) * 0.8);
    polish = (x) => (x > W * 0.8 ? 1 : 0);
    tip = [W, L, 0];
  } else if (s === 'sword') {
    pts = [
      [-W / 2, 0],
      [W / 2, 0],
      [W * 0.42, L * 0.86],
      [0, L],
      [-W * 0.42, L * 0.86],
    ];
    radius = [0, 0, W * 0.2, 0, W * 0.2];
    thick = (x) => Math.max(0.2, 1 - Math.abs(x) / (W / 2));
    polish = (x) => (Math.abs(x) > W * 0.3 ? 1 : 0);
    edge = [W / 2, L * 0.5, 0];
  } else if (s === 'axe' || s === 'hatchet') {
    // eye around the origin (haft along X), bit at y = L, bearded bottom (x < 0)
    const k = W / 0.1;
    const eye = 0.026 * k;
    pts = [
      [eye, -0.034 * k],
      [eye * 1.05, 0.02 * k],
      [eye * 1.25, L * 0.45],
      [W * 0.52, L * 0.86],
      [W * 0.6, L],
      [W * 0.3, L + 0.01 * k],
      [-W * 0.05, L + 0.012 * k],
      [-W * 0.4, L + 0.005 * k],
      [-W * 0.62, L - 0.004 * k],
      [-eye * 1.45, L * 0.42],
      [-eye * 1.05, 0.02 * k],
      [-eye, -0.034 * k],
    ];
    radius = [0.006 * k, 0.004 * k, 0.03 * k, 0.03 * k, 0.004 * k, 0.04 * k, 0.04 * k, 0.03 * k, 0.004 * k, 0.03 * k, 0.004 * k, 0.006 * k];
    thick = (_x, y) => (y < 0.03 * k ? 1 : Math.max(0.07, 1 - Math.pow((y - 0.03 * k) / (L - 0.02 * k), 0.85)));
    polish = (_x, y) => (y > L - 0.022 * k ? 1 : 0);
    edge = [0, L + 0.012 * k, 0];
    edgeDir = [0, 1, 0];
    tip = [W * 0.6, L, 0];
  } else if (s === 'saw') {
    const n = o.teeth ?? Math.round(L / 0.008);
    const step = L / n;
    const th = Math.min(0.006, step * 0.7);
    pts = [[-W, 0]];
    for (let i = 0; i < n; i++) {
      pts.push([0, i * step + step * 0.05]);
      pts.push([th, i * step + step * 0.75]);
    }
    pts.push([0, L], [-W * 0.42, L]);
    radius = 0;
    thick = () => 1;
    polish = (x) => (x > -0.004 ? 1 : 0);
    edge = [th * 0.5, L / 2, 0];
    tip = [0, L, 0];
  } else if (s === 'crosscut') {
    const n = o.teeth ?? Math.round(L / 0.03);
    const step = L / n;
    const bulge = W * 0.4;
    const H = W - bulge;
    const ex = (y: number) => H + bulge * (1 - Math.pow((2 * y) / L, 2));
    pts = [[0, -L / 2]];
    for (let i = 0; i <= n; i++) {
      const y = -L / 2 + i * step;
      const e = ex(y);
      if (i < n) {
        pts.push([e - 0.004, y]);
        pts.push([e + 0.018, y + step * 0.25]);
        pts.push([e - 0.002, y + step * 0.5]);
        pts.push([e + 0.018, y + step * 0.75]);
      } else pts.push([e - 0.004, y]);
    }
    pts.push([0, L / 2]);
    radius = 0;
    thick = () => 1;
    polish = (x, y) => (x > ex(y) - 0.012 ? 1 : 0);
    edge = [ex(0) + 0.008, 0, 0];
    tip = [ex(L / 2), L / 2, 0];
  } else if (s === 'putty' || s === 'scraper') {
    const neck = s === 'putty' ? W * 0.5 : W * 0.38;
    pts = [
      [-neck / 2, 0],
      [neck / 2, 0],
      [W / 2, L * (s === 'putty' ? 0.55 : 0.4)],
      [W / 2, L],
      [-W / 2, L],
      [-W / 2, L * (s === 'putty' ? 0.55 : 0.4)],
    ];
    radius = [0, 0, W * 0.3, W * 0.03, W * 0.03, W * 0.3];
    thick = (_x, y) => 1 - 0.5 * (y / L);
    polish = (_x, y) => (y > L * 0.82 ? 1 : 0.15);
    edge = [0, L, 0];
    edgeDir = [0, 1, 0];
    tip = [0, L, 0];
  } else if (s === 'spatula') {
    pts = [
      [-W * 0.08, 0],
      [W * 0.08, 0],
      [W * 0.12, L * 0.35],
      [W / 2, L * 0.45],
      [W / 2, L],
      [-W / 2, L],
      [-W / 2, L * 0.45],
      [-W * 0.12, L * 0.35],
    ];
    radius = [0, 0, W * 0.15, W * 0.12, W * 0.08, W * 0.08, W * 0.12, W * 0.15];
    thick = (_x, y) => 1 - 0.4 * (y / L);
    polish = (_x, y) => (y > L * 0.88 ? 1 : 0.3);
    edge = [0, L, 0];
    edgeDir = [0, 1, 0];
    tip = [0, L, 0];
  } else if (s === 'trowel') {
    pts = [
      [-W * 0.12, 0],
      [W * 0.12, 0],
      [W / 2, L * 0.25],
      [W * 0.46, L * 0.65],
      [0, L],
      [-W * 0.46, L * 0.65],
      [-W / 2, L * 0.25],
    ];
    radius = [0, 0, W * 0.2, W * 0.3, W * 0.05, W * 0.3, W * 0.2];
    polish = (_x, y) => (y > L * 0.85 ? 1 : 0.2);
    edge = [0, L, 0];
    edgeDir = [0, 1, 0];
    tip = [0, L, 0];
  }
  // polished edge band: the outline is clipped into body and band pieces so the bright bevel has a crisp grind line
  const outline: V2[] = roundShape(pts, radius, 3)
    .getPoints(4)
    .map((v) => [v.x, v.y] as V2);
  const bands: { axis: 0 | 1; at: number; above: boolean }[] = [];
  if (s === 'knife' || s === 'razor') bands.push({ axis: 0, at: W * 0.7, above: true });
  else if (s === 'cleaver') bands.push({ axis: 0, at: W * 0.8, above: true });
  else if (s === 'sword') bands.push({ axis: 0, at: W * 0.3, above: true }, { axis: 0, at: -W * 0.3, above: false });
  else if (s === 'axe' || s === 'hatchet') bands.push({ axis: 1, at: L - (W / 0.1) * 0.026, above: true });
  else if (s === 'putty' || s === 'scraper' || s === 'spatula' || s === 'trowel') bands.push({ axis: 1, at: L * 0.8, above: true });
  const bevel = Math.min(t * 0.35, 0.0015);
  const scoop = s === 'trowel' ? W * 0.18 : 0;
  const piece = (poly: V2[], shade: number | ((x: number, y: number) => number)) => {
    if (poly.length < 3) return;
    const geo = extrude(polyShape(poly), t, {
      bevel,
      bevelSegs: 1,
      curveSegs: 6,
      deg: 30,
      warp: (v: Vector3) => {
        v.z *= thick(v.x, v.y);
        if (scoop) v.z += scoop * Math.pow((2 * v.x) / W, 2) * Math.min(1, v.y / (L * 0.2));
      },
    });
    tint(geo, (x, y) => (typeof shade === 'number' ? shade : shade(x, y)));
    b.add(geo, o.look);
  };
  if (!bands.length) {
    piece(outline, (x, y) => bodyDark + (1 - bodyDark) * polish(x, y));
  } else {
    let body = outline;
    for (const band of bands) {
      piece(clip(body, band.axis, band.at, band.above), 1);
      body = clip(body, band.axis, band.at, !band.above);
    }
    piece(body, bodyDark);
  }
  if (o.anchors !== false) {
    b.mark('edge', edge, aim(edgeDir));
    b.mark('tip', tip);
  }
  return { edge, tip, len: L, w: W };
}

/** Keep the part of a polygon on one side of the line axis = at (Sutherland-Hodgman, one plane). */
function clip(pts: V2[], axis: 0 | 1, at: number, above: boolean): V2[] {
  const out: V2[] = [];
  const inside = (p: V2) => (above ? p[axis] >= at : p[axis] <= at);
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const c = pts[(i + 1) % pts.length];
    const ia = inside(a);
    if (ia) out.push(a);
    if (ia !== inside(c)) {
      const k = (at - a[axis]) / (c[axis] - a[axis]);
      out.push([a[0] + (c[0] - a[0]) * k, a[1] + (c[1] - a[1]) * k]);
    }
  }
  return out;
}
