/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BoxGeometry, CircleGeometry, type ColorRepresentation, CylinderGeometry, Shape, SphereGeometry, TorusGeometry } from '@iwsdk/core';
import { ext, lathe, mat, mix, P, PAL, PI, petal, around, rbox, rod, TAU, xf, type V3 } from './core.js';
import type { Ctx, PropDef } from './ctx.js';

function wheel(parent: P, name: string, at: V3, radius: number, width: number, rim: ColorRepresentation): P {
  const w = parent.sub(name, { p: at });
  w.g.rotation.order = 'YXZ';
  const tire = mat(PAL.ink, 'rubber');
  const hw = width / 2;
  w.add(
    lathe(
      [
        [radius * 0.62, -hw],
        [radius * 0.9, -hw],
        [radius, -hw * 0.6],
        [radius, hw * 0.6],
        [radius * 0.9, hw],
        [radius * 0.62, hw],
        [radius * 0.62, -hw],
      ],
      16,
      50,
    ),
    tire,
    { r: [0, 0, PI / 2] },
  );
  w.add(
    lathe(
      [
        [0, -hw * 0.7],
        [radius * 0.63, -hw * 0.7],
        [radius * 0.63, hw * 0.75],
        [radius * 0.5, hw * 0.8],
        [radius * 0.2, hw * 0.85],
        [0, hw * 0.9],
      ],
      16,
      40,
    ),
    mat(rim, 'metal'),
    { r: [0, 0, at[0] > 0 ? -PI / 2 : PI / 2] },
  );
  return w;
}

/** Shape from a polyline with rounded joins (radius per corner). */
function roundPoly(pts: [number, number][], rad: number): Shape {
  const s = new Shape();
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const a = pts[(i - 1 + n) % n];
    const b = pts[(i + 1) % n];
    const da = Math.hypot(a[0] - p[0], a[1] - p[1]);
    const db = Math.hypot(b[0] - p[0], b[1] - p[1]);
    // nearly straight joins (e.g. traced arcs) are kept as plain vertices
    const turn = Math.abs(Math.atan2((a[0] - p[0]) * (b[1] - p[1]) - (a[1] - p[1]) * (b[0] - p[0]), (a[0] - p[0]) * (b[0] - p[0]) + (a[1] - p[1]) * (b[1] - p[1])));
    const k = PI - turn < 0.35 ? 0 : Math.min(rad, da / 2, db / 2);
    if (k === 0) {
      if (i === 0) s.moveTo(p[0], p[1]);
      else s.lineTo(p[0], p[1]);
      continue;
    }
    const p1: [number, number] = [p[0] + ((a[0] - p[0]) / da) * k, p[1] + ((a[1] - p[1]) / da) * k];
    const p2: [number, number] = [p[0] + ((b[0] - p[0]) / db) * k, p[1] + ((b[1] - p[1]) / db) * k];
    if (i === 0) s.moveTo(p1[0], p1[1]);
    else s.lineTo(p1[0], p1[1]);
    s.quadraticCurveTo(p[0], p[1], p2[0], p2[1]);
  }
  s.closePath();
  return s;
}

/** Window band derived from a 4-point cabin outline [front-bottom, front-top, rear-top, rear-bottom]. */
function glassFrom(c: [number, number][], off: number): [number, number][] {
  const [A, B, C, D] = c;
  const yb = Math.max(A[1], D[1]) + 0.06;
  const yt = Math.min(B[1], C[1]) - 0.07;
  const along = (P: [number, number], Q: [number, number], y: number): [number, number] => {
    const dx = Q[0] - P[0];
    const dy = Q[1] - P[1];
    const l = Math.hypot(dx, dy);
    // outward normal: (dy, -dx) for the front edge (A->B), (-dy, dx) for the rear edge (D->C)
    const sgn = P[0] > c[2][0] + 0.01 ? 1 : -1;
    const nx = (sgn * dy) / l;
    const ny = (-sgn * dx) / l;
    const px = P[0] + nx * off;
    const py = P[1] + ny * off;
    return [px + ((y - py) / dy) * dx, y];
  };
  return [along(A, B, yb), along(A, B, yt), along(D, C, yt), along(D, C, yb)];
}

interface CarSpec {
  L: number;
  W: number;
  wheelR: number;
  wheelX: number;
  axle: number;
  lower: [number, number][];
  cabin: [number, number][];
  color: ColorRepresentation;
  spoiler?: boolean;
}

function carSpec(o: Ctx): CarSpec {
  if (o.variant === 'sports')
    return {
      L: 4.3, W: 1.85, wheelR: 0.34, wheelX: 1.38, axle: 0.34,
      lower: [[-2.15, 0.22], [2.1, 0.22], [2.18, 0.42], [2.0, 0.66], [0.45, 0.8], [-1.6, 0.86], [-2.15, 0.78]],
      cabin: [[0.5, 0.78], [-0.15, 1.18], [-0.95, 1.2], [-1.75, 0.84]],
      color: o.c(PAL.orange), spoiler: true,
    };
  if (o.variant === 'van')
    return {
      L: 4.6, W: 1.9, wheelR: 0.36, wheelX: 1.5, axle: 0.36,
      lower: [[-2.3, 0.28], [2.25, 0.28], [2.32, 0.55], [2.2, 0.95], [1.6, 1.05], [-2.3, 1.05]],
      cabin: [[1.62, 1.0], [1.05, 1.9], [-2.28, 1.92], [-2.3, 1.0]],
      color: o.c(PAL.sky),
    };
  return {
    L: 4.2, W: 1.78, wheelR: 0.33, wheelX: 1.35, axle: 0.33,
    lower: [[-2.1, 0.26], [2.08, 0.26], [2.14, 0.5], [2.02, 0.76], [0.95, 0.86], [-1.55, 0.9], [-2.1, 0.84], [-2.15, 0.55]],
    cabin: [[0.98, 0.84], [0.22, 1.37], [-1.0, 1.4], [-1.58, 0.88]],
    color: o.c(PAL.red),
  };
}

function car(o: Ctx): P {
  const s = carSpec(o);
  const r = new P();
  const body = r.sub('body');
  const paint = mat(s.color, 'gloss');
  const bev = 0.07;
  // lower body: side profile with the wheel arches traced into its bottom edge
  const ra = s.wheelR + 0.08;
  const yb = s.lower[0][1];
  const arch = (x: number): [number, number][] => {
    const pts: [number, number][] = [[x - ra, yb]];
    for (let i = 0; i <= 12; i++) {
      const t = PI - (i / 12) * PI;
      pts.push([x + ra * Math.cos(t), Math.max(yb, s.axle) + ra * Math.sin(t)]);
    }
    pts.push([x + ra, yb]);
    return pts;
  };
  const lower = roundPoly([s.lower[0], ...arch(-s.wheelX), ...arch(s.wheelX), ...s.lower.slice(1)], 0.18);
  const side = (sh: Shape, w: number, m: ReturnType<typeof mat>, b = bev) => body.add(ext(sh, w - 2 * b, b, 2, 6, 35), m, { r: [0, -PI / 2, 0] });
  side(lower, s.W, paint);
  side(roundPoly(s.cabin, 0.12), s.W * 0.84, paint, 0.05);
  side(roundPoly(glassFrom(s.cabin, 0.036), 0.05), s.W * 0.84 + 0.03, mat(0x26323f, 'gloss'), 0.02);
  // B pillar
  const gx = (s.cabin[1][0] + s.cabin[2][0]) / 2 - 0.1;
  const gy = (Math.max(s.cabin[0][1], s.cabin[3][1]) + Math.min(s.cabin[1][1], s.cabin[2][1])) / 2;
  body.add(rbox(s.W * 0.84 + 0.05, Math.min(s.cabin[1][1], s.cabin[2][1]) - Math.max(s.cabin[0][1], s.cabin[3][1]) - 0.02, 0.1, 0.02), paint, { p: [0, gy, gx] });
  // arch liners so the cut-outs read as wheel wells
  const dark = mat(PAL.ink, 'matte');
  for (const z of [-s.wheelX, s.wheelX]) body.add(new CylinderGeometry(s.wheelR + 0.075, s.wheelR + 0.075, s.W - 0.12, 20, 1, true, 0.15, PI - 0.3), mat(PAL.ink, 'leaf'), { p: [0, s.axle, z], r: [0, 0, PI / 2] });
  // lights, bumpers, grille, mirrors
  const front = s.lower[2][0];
  const rear = s.lower[0][0];
  const bumper = mat(PAL.char, 'satin');
  body.add(rbox(s.W - 0.04, 0.16, 0.16, 0.06), bumper, { p: [0, s.lower[0][1] + 0.12, front - 0.02] });
  body.add(rbox(s.W - 0.04, 0.16, 0.16, 0.06), bumper, { p: [0, s.lower[0][1] + 0.12, rear + 0.02] });
  const ly = s.lower[0][1] + 0.3;
  for (const x of [-1, 1]) {
    body.add(rbox(0.32, 0.12, 0.08, 0.04), mat(0xfff4d6, 'glow'), { p: [x * (s.W / 2 - 0.28), ly, front + 0.055] });
    body.add(rbox(0.3, 0.1, 0.08, 0.035), mat(0xff3b30, 'glow'), { p: [x * (s.W / 2 - 0.26), ly + 0.06, rear - 0.055] });
    body.add(rbox(0.06, 0.1, 0.16, 0.03), paint, { p: [x * (s.W * 0.42 + 0.06), s.cabin[0][1] + 0.1, s.cabin[0][0] - 0.2] });
  }
  body.add(rbox(s.W * 0.42, 0.12, 0.06, 0.03), dark, { p: [0, ly - 0.02, front + 0.06] });
  if (s.spoiler) {
    body.add(rbox(s.W - 0.1, 0.04, 0.3, 0.02), paint, { p: [0, 1.0, -1.95], r: [-0.12, 0, 0] });
    for (const x of [-0.6, 0.6]) body.add(rbox(0.05, 0.16, 0.08, 0.02), dark, { p: [x, 0.9, -1.92] });
  }
  const rimCol = PAL.steel;
  for (const [n, x, z] of [
    ['wheelFL', -1, 1],
    ['wheelFR', 1, 1],
    ['wheelRL', -1, -1],
    ['wheelRR', 1, -1],
  ] as const)
    wheel(r, n, [x * (s.W / 2 - 0.15), s.wheelR, z * s.wheelX], s.wheelR, 0.24, rimCol);
  return r;
}

export const machines: Record<string, PropDef> = {
  car: {
    desc: 'Toy-styled car at real scale, front towards +Z: sedan (4.2 m), sports or van. Wheels spin on rotation.x, steer on rotation.y.',
    variants: ['sedan', 'sports', 'van'],
    parts: ['body', 'wheelFL', 'wheelFR', 'wheelRL', 'wheelRR'],
    build: car,
  },

  kart: {
    desc: 'Go-kart (1.6 m) facing +Z with seat, steering wheel and fat tyres.',
    parts: ['body', 'steering', 'wheelFL', 'wheelFR', 'wheelRL', 'wheelRR'],
    build(o) {
      const r = new P();
      const body = r.sub('body');
      const c = mat(o.c(PAL.red), 'gloss');
      const dark = mat(PAL.ink, 'satin');
      const steel = mat(PAL.steel, 'metal');
      body.add(rbox(0.62, 0.04, 1.35, 0.015), dark, { p: [0, 0.1, 0] });
      body.add(rbox(0.7, 0.16, 0.3, 0.07), c, { p: [0, 0.18, 0.68], r: [-0.15, 0, 0] });
      body.add(rbox(0.9, 0.08, 0.12, 0.04), c, { p: [0, 0.16, 0.85] });
      for (const s of [-1, 1]) body.add(rbox(0.16, 0.14, 0.62, 0.06), c, { p: [s * 0.4, 0.17, -0.02] });
      body.add(rbox(0.42, 0.06, 0.4, 0.03), dark, { p: [0, 0.18, -0.25] });
      body.add(rbox(0.42, 0.42, 0.08, 0.04), dark, { p: [0, 0.38, -0.48], r: [-0.25, 0, 0] });
      body.add(rbox(0.22, 0.2, 0.004, 0.002), mat(PAL.white, 'satin'), { p: [0, 0.27, 0.77], r: [-0.55, 0, 0] });
      body.add(new CircleGeometry(0.06, 20), mat(PAL.ink, 'matte'), { p: [0, 0.272, 0.775], r: [-0.55, 0, 0] });
      body.add(rbox(0.26, 0.2, 0.22, 0.04), mat(PAL.char, 'metal'), { p: [0.18, 0.24, -0.62] });
      body.add(rod([0.3, 0.26, -0.65], [0.36, 0.33, -0.8], 0.025, 0.025, 10), steel);
      body.add(rod([-0.42, 0.18, -0.78], [0.42, 0.18, -0.78], 0.02, 0.02, 8), steel);
      body.add(rod([0, 0.12, 0.25], [0, 0.42, 0.1], 0.016, 0.016, 8), steel);
      const st = r.sub('steering', { p: [0, 0.44, 0.08], r: [-0.95, 0, 0] });
      st.add(new TorusGeometry(0.13, 0.015, 8, 28), dark);
      st.add(rbox(0.24, 0.03, 0.025, 0.01), dark);
      st.add(new CylinderGeometry(0.035, 0.035, 0.04, 14), mat(o.c(PAL.red), 'gloss'), { r: [PI / 2, 0, 0] });
      for (const [n, x, z, rad, w] of [
        ['wheelFL', -0.46, 0.55, 0.13, 0.14],
        ['wheelFR', 0.46, 0.55, 0.13, 0.14],
        ['wheelRL', -0.5, -0.5, 0.145, 0.2],
        ['wheelRR', 0.5, -0.5, 0.145, 0.2],
      ] as const)
        wheel(r, n, [x, rad, z], rad, w, PAL.yellow);
      return r;
    },
  },

  fan: {
    desc: 'Electric fan blowing towards +Z: pedestal (1.25 m) or desk (0.4 m). Spin `parts.blades` (rotation.z), sweep `parts.head` (rotation.y).',
    variants: ['pedestal', 'desk'],
    parts: ['head', 'blades'],
    build(o) {
      const r = new P();
      const desk = o.variant === 'desk';
      const k = desk ? 0.62 : 1;
      const body = mat(PAL.cream, 'satin');
      const dark = mat(PAL.char, 'satin');
      const steel = mat(PAL.steel, 'metal');
      const baseR = desk ? 0.11 : 0.17;
      r.add(lathe([[0, 0], [baseR, 0], [baseR + 0.006, 0.012], [baseR * 0.85, 0.035], [0.03, 0.045], [0, 0.05]], 28), body);
      const hy = desk ? 0.26 : 1.12;
      r.add(rod([0, 0.04, 0], [0, hy * 0.6, 0], 0.016, 0.016, 10), steel);
      r.add(rod([0, hy * 0.6, 0], [0, hy - 0.06 * k, 0], 0.011, 0.011, 10), steel);
      r.add(new CylinderGeometry(0.02, 0.02, 0.03, 10), dark, { p: [0, hy * 0.6, 0] });
      const head = r.sub('head', { p: [0, hy, 0] });
      head.add(rbox(0.05 * k, 0.08 * k, 0.05 * k, 0.015), body, { p: [0, -0.05 * k, -0.02 * k] });
      head.add(
        lathe(
          [
            [0, -0.09],
            [0.045, -0.085],
            [0.065, -0.04],
            [0.068, 0.02],
            [0.05, 0.055],
            [0, 0.06],
          ],
          20,
          40,
        ),
        body,
        { r: [PI / 2, 0, 0], s: k, p: [0, 0, -0.06 * k] },
      );
      const cR = 0.2 * k;
      const cz = 0.06 * k;
      const cage = mat(PAL.grey, 'metal');
      head.add(new TorusGeometry(cR, 0.006, 5, 32), cage, { p: [0, 0, cz] });
      for (const [rr, dz] of [
        [cR * 0.66, 0.03 * k],
        [cR * 0.33, 0.045 * k],
      ])
        head.add(new TorusGeometry(rr, 0.0025, 4, 32), cage, { p: [0, 0, cz + dz] });
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * TAU;
        const rim: V3 = [Math.cos(a) * cR, Math.sin(a) * cR, cz];
        head.add(rod(rim, [Math.cos(a) * cR * 0.5, Math.sin(a) * cR * 0.5, cz + 0.04 * k], 0.0022, 0.0022, 3), cage);
        head.add(rod([Math.cos(a) * cR * 0.5, Math.sin(a) * cR * 0.5, cz + 0.04 * k], [0, 0, cz + 0.05 * k], 0.0022, 0.0022, 3), cage);
        head.add(rod(rim, [Math.cos(a) * cR * 0.4, Math.sin(a) * cR * 0.4, cz - 0.07 * k], 0.0022, 0.0022, 3), cage);
      }
      head.add(new CylinderGeometry(0.03 * k, 0.03 * k, 0.01, 18), mat(o.c(PAL.teal), 'gloss'), { p: [0, 0, cz + 0.053 * k], r: [PI / 2, 0, 0] });
      const bl = head.sub('blades', { p: [0, 0, cz - 0.015 * k] });
      const bm = mat(o.c(PAL.teal), 'satin');
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * TAU;
        bl.add(xf(new SphereGeometry(1, 10, 6), { s: [0.085 * k, 0.05 * k, 0.006], r: [0.45, 0, 0] }), bm, { p: [Math.cos(a) * 0.1 * k, Math.sin(a) * 0.1 * k, 0], r: [0, 0, a] });
      }
      bl.add(new SphereGeometry(0.03 * k, 12, 8, 0, TAU, 0, PI / 2), body, { r: [PI / 2, 0, 0], s: [1, 0.6, 1] });
      return r;
    },
  },

  catapult: {
    desc: 'Wooden catapult (1.1 m) firing towards +Z. Rotate `parts.arm` on X from ~0.1 (rest) to ~1.4 (fired); load into `parts.cup`.',
    parts: ['arm', 'cup'],
    build(o) {
      const r = new P();
      const wood = mat(o.c(PAL.wood), 'satin');
      const dark = mat(PAL.woodD, 'satin');
      const iron = mat(PAL.char, 'metal');
      for (const x of [-0.3, 0.3]) r.add(rbox(0.08, 0.08, 1.1, 0.012), wood, { p: [x, 0.2, 0] });
      for (const z of [-0.48, 0.0, 0.48]) r.add(rbox(0.7, 0.07, 0.07, 0.012), wood, { p: [0, 0.2, z] });
      for (const x of [-0.37, 0.37])
        for (const z of [-0.38, 0.38]) {
          r.add(new CylinderGeometry(0.14, 0.14, 0.05, 16), dark, { p: [x, 0.14, z], r: [0, 0, PI / 2] });
          r.add(new CylinderGeometry(0.035, 0.035, 0.07, 10), iron, { p: [x, 0.14, z], r: [0, 0, PI / 2] });
          r.add(new TorusGeometry(0.14, 0.012, 5, 20), iron, { p: [x, 0.14, z], r: [0, PI / 2, 0] });
        }
      for (const x of [-0.3, 0.3]) {
        r.add(rod([x, 0.22, -0.2], [x, 0.82, 0.12], 0.035, 0.03, 8), wood);
        r.add(rod([x, 0.22, 0.42], [x, 0.82, 0.12], 0.035, 0.03, 8), wood);
      }
      r.add(rbox(0.72, 0.08, 0.08, 0.015), wood, { p: [0, 0.82, 0.12] });
      r.add(rbox(0.3, 0.06, 0.1, 0.02), mat(PAL.cream, 'cloth'), { p: [0, 0.82, 0.08] });
      // axle with a rope torsion bundle
      r.add(rod([-0.34, 0.3, -0.05], [0.34, 0.3, -0.05], 0.025, 0.025, 10), iron);
      r.add(new CylinderGeometry(0.06, 0.06, 0.22, 14), mat(0xc9a66b, 'cloth'), { p: [0, 0.3, -0.05], r: [0, 0, PI / 2] });
      const arm = r.sub('arm', { p: [0, 0.3, -0.05], r: [0.12, 0, 0] });
      arm.add(rbox(0.07, 0.06, 0.9, 0.015), wood, { p: [0, 0, -0.42] });
      const cup = arm.sub('cup', { p: [0, 0.04, -0.82] });
      cup.add(
        lathe(
          [
            [0, -0.03],
            [0.08, -0.03],
            [0.12, 0.05],
            [0.11, 0.055],
            [0.07, 0],
            [0, -0.005],
          ],
          16,
          40,
        ),
        dark,
      );
      return r;
    },
  },

  tank: {
    desc: 'Aquarium (0.9 x 0.5 x 0.4 m) with glass, sand, plants and a water volume (`parts.water`, centred box), optional cabinet stand.',
    variants: ['tank', 'stand'],
    parts: ['glass', 'water', 'sand'],
    build(o) {
      const r = new P();
      const W = 0.9;
      const H = 0.5;
      const D = 0.4;
      const y0 = o.variant === 'stand' ? 0.72 : 0;
      if (y0) {
        const cab = mat(PAL.ink, 'satin');
        r.add(rbox(W + 0.04, y0 - 0.02, D + 0.04, 0.015), cab, { p: [0, (y0 - 0.02) / 2, 0] });
        for (const s of [-1, 1]) r.add(rbox(W / 2 - 0.02, y0 - 0.12, 0.01, 0.004), mat(PAL.char, 'satin'), { p: [s * (W / 4 + 0.005), y0 / 2, D / 2 + 0.02] });
        r.add(rbox(W + 0.06, 0.02, D + 0.06, 0.006), mat(PAL.woodD, 'satin'), { p: [0, y0 - 0.01, 0] });
      }
      const frame = mat(o.c(PAL.ink), 'satin');
      r.add(rbox(W + 0.02, 0.03, D + 0.02, 0.006), frame, { p: [0, y0 + 0.015, 0] });
      for (const s of [-1, 1]) {
        r.add(rbox(W + 0.02, 0.02, 0.02, 0.005), frame, { p: [0, y0 + H, s * (D / 2)] });
        r.add(rbox(0.02, 0.02, D + 0.02, 0.005), frame, { p: [s * (W / 2), y0 + H, 0] });
      }
      const gm = mat(0xcfeaf2, 'glass');
      const gGeo = new BoxGeometry(W, H - 0.03, D);
      // drop the top face (indices 8..11 of the box groups are +Y)
      const idx = gGeo.index!;
      const keep: number[] = [];
      for (const grp of gGeo.groups) if (grp.materialIndex !== 2) for (let i = grp.start; i < grp.start + grp.count; i++) keep.push(idx.getX(i));
      gGeo.setIndex(keep);
      gGeo.clearGroups();
      r.mesh('glass', gGeo, gm, { p: [0, y0 + 0.03 + (H - 0.03) / 2, 0] });
      const sandH = 0.05;
      const sand = r.sub('sand', { p: [0, y0 + 0.03, 0] });
      const sm = mat(PAL.sand, 'matte');
      sand.add(rbox(W - 0.012, sandH, D - 0.012, 0.01), sm, { p: [0, sandH / 2, 0] });
      for (let i = 0; i < 5; i++) sand.add(new SphereGeometry(1, 12, 6, 0, TAU, 0, PI / 2), sm, { p: [-0.35 + i * 0.17 + o.rnd() * 0.04, sandH - 0.004, (o.rnd() - 0.5) * 0.2], s: [0.09, 0.02, 0.07] });
      const rock = mat(0x8b8580, 'flat');
      sand.add(new SphereGeometry(1, 7, 5), rock, { p: [0.25, sandH + 0.01, -0.08], s: [0.07, 0.05, 0.05] });
      sand.add(new SphereGeometry(1, 6, 4), rock, { p: [0.31, sandH, 0.0], s: [0.04, 0.03, 0.035] });
      const leaf = mat(0xffffff, 'leaf', true);
      const plant = (x: number, z: number, n: number, h: number) => {
        for (let i = 0; i < n; i++) {
          const g = petal(h * (0.7 + o.rnd() * 0.4), 0.03, { cup: 0.3, curl: (o.rnd() - 0.5) * 0.8, segU: 8, segV: 2, base: 0x2f7a3a, tip: mix(0x6fbf4a, 0x9ed36a, o.rnd()) });
          sand.add(around(g, 0.1 + o.rnd() * 0.2, o.rnd() * TAU, [x + (o.rnd() - 0.5) * 0.04, sandH - 0.005, z + (o.rnd() - 0.5) * 0.04]), leaf);
        }
      };
      plant(-0.32, -0.1, 7, 0.32);
      plant(-0.18, -0.13, 5, 0.22);
      plant(0.34, 0.05, 6, 0.26);
      const wh = (H - 0.03 - sandH) * 0.88;
      r.mesh('water', new BoxGeometry(W - 0.014, wh, D - 0.014), mat(0x5fb4e0, 'water'), { p: [0, y0 + 0.03 + sandH + wh / 2, 0] });
      return r;
    },
  },
};
