/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type BufferGeometry, type ColorRepresentation, ConeGeometry, IcosahedronGeometry, Matrix4, Shape, SphereGeometry } from '@iwsdk/core';
import { around, ext, hash3, lathe, mat, mix, noise3, P, PAL, PI, paint, petal, rod, TAU, tube, xf, type V3 } from './core.js';
import type { Ctx, PropDef } from './ctx.js';

/** Lumpy low-poly blob (flat shaded), deterministic per seed. */
function blob(radius: number, seed: number, amp = 0.22, detail = 1): BufferGeometry {
  const g = new IcosahedronGeometry(1, detail);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const k = radius * (1 - amp / 2 + amp * noise3(x * 1.7 + 5, y * 1.7, z * 1.7, seed));
    p.setXYZ(i, x * k, y * k, z * k);
  }
  g.computeVertexNormals();
  return g;
}

const vcFlat = () => mat(0xffffff, 'flat', true);
const vcLeaf = () => mat(0xffffff, 'leaf', true);

// ------------------------------------------------------------------ flowers

interface Ring {
  n: number;
  len: number;
  wid: number;
  tilt: number;
  cup?: number;
  curl?: number;
  base: ColorRepresentation;
  tip: ColorRepresentation;
  off?: number;
  y?: number;
  round?: number;
}

function petals(head: P, rings: Ring[]): void {
  const m = vcLeaf();
  for (const ring of rings) {
    for (let i = 0; i < ring.n; i++) {
      const dense = ring.n <= 8;
      const g = petal(ring.len, ring.wid, { cup: ring.cup ?? 0.5, curl: ring.curl ?? 0, base: ring.base, tip: ring.tip, round: ring.round ?? 0, segU: dense ? 6 : 4, segV: dense ? 4 : 2 });
      // petal concave side faces -Z (towards the axis after the tilt)
      head.add(around(g, ring.tilt, (i / ring.n) * TAU + (ring.off ?? 0), [0, ring.y ?? 0, 0]), m);
    }
  }
}

function leafPair(r: P, h: number, size: number, rnd: () => number, col: ColorRepresentation): void {
  const m = vcLeaf();
  const dark = mix(col, 0x1f3d1f, 0.35);
  for (let i = 0; i < 2; i++) {
    const g = petal(size, size * 0.38, { cup: 0.5, curl: 0.9, base: dark, tip: col });
    r.add(around(g, 0.9, i * PI + rnd() * 0.6, [0, h * (0.25 + i * 0.2), 0]), m);
  }
}

function flower(o: Ctx): P {
  const r = new P();
  const v = o.variant;
  const stemCol = 0x4f8f3a;
  const green = mat(stemCol, 'satin');
  if (v === 'lavender') {
    const purple = o.c(0x8f6bd8);
    const spikes = r.sub('head');
    const stems = r.sub('stem');
    for (let s = 0; s < 5; s++) {
      const a = (s / 5) * TAU + o.rnd();
      const lean = 0.08 + o.rnd() * 0.12;
      const H = 0.32 + o.rnd() * 0.1;
      const top: V3 = [Math.cos(a) * H * lean, H, Math.sin(a) * H * lean];
      stems.add(rod([0, 0, 0], top, 0.0025, 0.002, 5), green);
      for (let k = 0; k < 8; k++) {
        const t = 0.7 + k * 0.042;
        const p: V3 = [top[0] * t, top[1] * t, top[2] * t];
        for (let j = 0; j < 2; j++) {
          const b = (j / 2) * TAU + k * 1.3;
          spikes.add(
            new IcosahedronGeometry(0.0065 - k * 0.0003, 0),
            mat(j % 2 ? purple : mix(purple, 0x5a3c9e, 0.4), 'flat'),
            { p: [p[0] + Math.cos(b) * 0.005, p[1], p[2] + Math.sin(b) * 0.005], s: [1, 1.4, 1] },
          );
        }
      }
    }
    leafPair(stems, 0.2, 0.08, o.rnd, 0x6aa04a);
    return r;
  }
  const H = v === 'sunflower' ? 0.85 : v === 'lily' ? 0.5 : 0.42;
  const lean = 0.04;
  const top: V3 = [0, H, lean];
  const stem = r.sub('stem');
  stem.add(tube([[0, 0, 0], [0.004, H * 0.4, 0.004], [0, H * 0.8, lean * 0.6], top], v === 'sunflower' ? 0.007 : 0.0035, 16, 6), green);
  leafPair(stem, H, v === 'sunflower' ? 0.16 : 0.09, o.rnd, 0x6aa04a);
  const tilt = v === 'sunflower' ? 1.0 : v === 'daisy' ? 0.5 : v === 'lily' ? 0.45 : 0.2;
  const head = r.sub('head', { p: top, r: [tilt, 0, 0] });
  const sepal = (n: number, len: number) => {
    petals(head, [{ n, len, wid: len * 0.45, tilt: 1.9, cup: 0.3, curl: 0.4, base: 0x3f7d33, tip: 0x5c9a3e, y: -0.004 }]);
    head.add(new SphereGeometry(len * 0.4, 8, 6), green, { p: [0, -0.006, 0] });
  };
  if (v === 'tulip') {
    const c = o.c(0xe8434f);
    const d = mix(c, 0x5a1020, 0.35);
    petals(head, [
      { n: 3, len: 0.07, wid: 0.04, tilt: 0.16, cup: 1.0, curl: -0.12, base: d, tip: c, round: 0.55 },
      { n: 3, len: 0.066, wid: 0.038, tilt: 0.08, cup: 1.0, curl: -0.16, base: d, tip: c, off: PI / 3, round: 0.55 },
    ]);
    head.add(new SphereGeometry(0.009, 8, 6), green, { p: [0, -0.003, 0] });
  } else if (v === 'daisy') {
    const c = o.c(PAL.white);
    petals(head, [{ n: 16, len: 0.032, wid: 0.009, tilt: 1.42, cup: 0.4, curl: 0.15, base: mix(c, 0xe8d8a0, 0.5), tip: c, round: 0.5 }]);
    head.add(new SphereGeometry(0.011, 14, 8), mat(PAL.yellow, 'satin'), { p: [0, 0.002, 0], s: [1, 0.55, 1] });
    sepal(8, 0.012);
  } else if (v === 'sunflower') {
    const c = o.c(0xf7c531);
    petals(head, [
      { n: 18, len: 0.07, wid: 0.024, tilt: 1.38, cup: 0.5, curl: 0.15, base: mix(c, 0xd9771e, 0.6), tip: c },
      { n: 18, len: 0.06, wid: 0.022, tilt: 1.25, cup: 0.5, curl: 0.2, base: mix(c, 0xd9771e, 0.6), tip: c, off: PI / 18, y: -0.003 },
    ]);
    head.add(
      paint(lathe([[0, -0.004], [0.052, -0.004], [0.056, 0.004], [0.04, 0.012], [0, 0.016]], 24, 40), (x, _y, z) =>
        Math.hypot(x, z) > 0.036 ? 0x6b3b1c : mix(0x3b2412, 0x5a3418, noise3(x * 300, 0, z * 300)),
      ),
      mat(0xffffff, 'matte', true),
    );
    sepal(14, 0.03);
  } else if (v === 'lily') {
    const c = o.c(0xf7a8c4);
    petals(head, [
      { n: 3, len: 0.075, wid: 0.03, tilt: 0.7, cup: 0.6, curl: 1.3, base: c, tip: PAL.white },
      { n: 3, len: 0.07, wid: 0.026, tilt: 0.62, cup: 0.6, curl: 1.2, base: c, tip: PAL.white, off: PI / 3 },
    ]);
    const fil = mat(0xe8f0c0, 'satin');
    const anther = mat(0xd9771e, 'matte');
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      const t: V3 = [Math.cos(a) * 0.016, 0.055, Math.sin(a) * 0.016];
      head.add(rod([0, 0, 0], t, 0.0012, 0.001, 4), fil);
      head.add(new SphereGeometry(0.003, 6, 4), anther, { p: t, s: [1, 1.8, 1] });
    }
    head.add(new SphereGeometry(0.008, 8, 6), green, { p: [0, -0.004, 0] });
  } else {
    // rose
    const c = o.c(0xd92f3f);
    const d = mix(c, 0x4a0a16, 0.4);
    petals(head, [
      { n: 3, len: 0.026, wid: 0.03, tilt: 0.08, cup: 1.6, curl: -0.5, base: d, tip: c, round: 1 },
      { n: 4, len: 0.03, wid: 0.034, tilt: 0.3, cup: 1.3, curl: -0.25, base: d, tip: c, off: 0.5, round: 1 },
      { n: 5, len: 0.034, wid: 0.038, tilt: 0.62, cup: 1.1, curl: 0.15, base: d, tip: c, off: 1.1, round: 1, y: -0.003 },
      { n: 6, len: 0.036, wid: 0.04, tilt: 1.0, cup: 0.9, curl: 0.45, base: d, tip: c, off: 1.7, round: 1, y: -0.006 },
    ]);
    head.add(new SphereGeometry(0.011, 10, 8), mat(c, 'satin'), { p: [0, 0.012, 0], s: [1, 1.3, 1] });
    sepal(5, 0.02);
  }
  return r;
}

// ------------------------------------------------------------------ fish

interface FishSpec {
  L: number;
  R: number;
  wx: number;
  hy: number;
  peak: number;
  ped: number;
  snout: number;
  body(x: number, y: number, z: number, L: number, R: number): ColorRepresentation;
  fin: ColorRepresentation;
  tail: 'round' | 'fork' | 'fan' | 'crescent';
  tailSize: number;
  dorsal: [number, number][];
  anal?: [number, number][];
  pect: number;
  eye: number;
  spikes?: boolean;
}

function fishSpec(o: Ctx): FishSpec {
  const v = o.variant;
  switch (v) {
    case 'tang': {
      const c = o.c(0x2a5fd8);
      return {
        L: 0.18, R: 0.05, wx: 0.32, hy: 1.25, peak: 0.55, ped: 0.13, snout: 0.6,
        body: (_x, y, z, L, R) => {
          const u = z / L; // -0.5 tail .. 0.5 head
          const yc = R * 1.25 * (0.38 - 1.4 * (u - 0.02) * (u - 0.02));
          if (u < -0.42) return 0xf6d23a;
          if (u > -0.3 && u < 0.3 && Math.abs(y - yc) < R * 0.2) return PAL.ink;
          if (u > -0.42 && u < -0.33 && y > -R * 0.2) return PAL.ink;
          return c;
        },
        fin: c, tail: 'fork', tailSize: 0.07,
        dorsal: [[-0.07, 0], [-0.06, 0.02], [0.03, 0.024], [0.06, 0]],
        anal: [[-0.065, 0], [-0.055, -0.016], [0.02, -0.018], [0.04, 0]],
        pect: 0.035, eye: 0.0075,
      };
    }
    case 'goldfish': {
      const c = o.c(0xf59a2a);
      return {
        L: 0.11, R: 0.034, wx: 0.6, hy: 1.1, peak: 0.6, ped: 0.18, snout: 0.75,
        body: (_x, y, _z, _L, R) => (y < -R * 0.4 ? mix(c, 0xfde3a7, 0.6) : c),
        fin: mix(c, 0xffd28a, 0.35), tail: 'fan', tailSize: 0.09,
        dorsal: [[-0.03, 0], [-0.025, 0.03], [0.015, 0.035], [0.025, 0]],
        anal: [[-0.035, 0], [-0.04, -0.02], [-0.015, -0.015], [-0.01, 0]],
        pect: 0.022, eye: 0.0075,
      };
    }
    case 'puffer': {
      const c = o.c(0xe3c26a);
      return {
        L: 0.13, R: 0.06, wx: 0.92, hy: 0.95, peak: 0.55, ped: 0.15, snout: 0.85,
        body: (x, y, z, _L, R) => {
          if (y < -R * 0.25) return mix(PAL.white, c, 0.15);
          return noise3(x * 90, y * 90, z * 90) > 0.62 ? 0x6b4a2b : c;
        },
        fin: mix(c, 0xffe9b0, 0.3), tail: 'round', tailSize: 0.035,
        dorsal: [[-0.035, 0], [-0.03, 0.018], [-0.012, 0.015], [-0.008, 0]],
        pect: 0.022, eye: 0.011, spikes: true,
      };
    }
    case 'angelfish': {
      const c = o.c(0xe6e3d8);
      return {
        L: 0.1, R: 0.04, wx: 0.28, hy: 1.35, peak: 0.6, ped: 0.15, snout: 0.7,
        body: (_x, _y, z, L) => {
          const u = z / L;
          return Math.abs(u - 0.22) < 0.05 || Math.abs(u + 0.05) < 0.06 || Math.abs(u + 0.33) < 0.04 ? PAL.ink : c;
        },
        fin: mix(c, 0xd0c8a8, 0.3), tail: 'fan', tailSize: 0.05,
        dorsal: [[-0.04, 0], [-0.075, 0.1], [-0.05, 0.1], [0.025, 0]],
        anal: [[-0.04, 0], [-0.075, -0.1], [-0.05, -0.1], [0.02, 0]],
        pect: 0.018, eye: 0.007,
      };
    }
    case 'shark': {
      const c = o.c(0x7d8a99);
      return {
        L: 1.6, R: 0.2, wx: 0.85, hy: 1.0, peak: 0.42, ped: 0.08, snout: 0.45,
        body: (_x, y, _z, _L, R) => (y < -R * 0.22 ? PAL.white : y < -R * 0.05 ? mix(c, PAL.white, 0.5) : c),
        fin: c, tail: 'crescent', tailSize: 0.55,
        dorsal: [[-0.18, 0], [-0.28, 0.32], [-0.2, 0.3], [0.12, 0]],
        anal: [[-0.5, 0], [-0.56, -0.07], [-0.46, -0.06], [-0.42, 0]],
        pect: 0.38, eye: 0.022,
      };
    }
    default: {
      const c = o.c(0xf7781e);
      return {
        L: 0.1, R: 0.026, wx: 0.55, hy: 1.08, peak: 0.55, ped: 0.22, snout: 0.85,
        body: (_x, _y, z, L) => {
          const u = z / L;
          const band = (cu: number, w: number) => Math.abs(u - cu) - w;
          const d = Math.min(band(0.24, 0.06), band(-0.02, 0.075), band(-0.34, 0.035));
          return d < 0 ? PAL.white : d < 0.018 ? PAL.ink : c;
        },
        fin: c, tail: 'round', tailSize: 0.03,
        dorsal: [[-0.032, 0], [-0.03, 0.012], [-0.01, 0.017], [0.0, 0.012], [0.02, 0.014], [0.03, 0]],
        anal: [[-0.03, 0], [-0.028, -0.012], [-0.01, -0.01], [-0.006, 0]],
        pect: 0.016, eye: 0.0055,
      };
    }
  }
}

function tailShape(kind: FishSpec['tail'], s: number): Shape {
  const sh = new Shape();
  sh.moveTo(0, -s * 0.12);
  if (kind === 'fork') {
    sh.quadraticCurveTo(s * 0.5, -s * 0.3, s * 0.95, -s * 0.6);
    sh.quadraticCurveTo(s * 0.55, 0, s * 0.95, s * 0.6);
    sh.quadraticCurveTo(s * 0.5, s * 0.3, 0, s * 0.12);
  } else if (kind === 'crescent') {
    sh.quadraticCurveTo(s * 0.35, -s * 0.15, s * 0.6, -s * 0.45);
    sh.quadraticCurveTo(s * 0.45, -s * 0.05, s * 0.55, 0.05 * s);
    sh.quadraticCurveTo(s * 0.7, s * 0.4, s * 1.0, s * 0.8);
    sh.quadraticCurveTo(s * 0.4, s * 0.3, 0, s * 0.12);
  } else if (kind === 'fan') {
    sh.quadraticCurveTo(s * 0.6, -s * 0.5, s * 1.0, -s * 0.55);
    sh.quadraticCurveTo(s * 0.7, -s * 0.2, s * 0.85, 0);
    sh.quadraticCurveTo(s * 0.7, s * 0.2, s * 1.0, s * 0.55);
    sh.quadraticCurveTo(s * 0.6, s * 0.5, 0, s * 0.12);
  } else {
    sh.quadraticCurveTo(s * 0.6, -s * 0.6, s * 0.95, -s * 0.35);
    sh.quadraticCurveTo(s * 1.1, 0, s * 0.95, s * 0.35);
    sh.quadraticCurveTo(s * 0.6, s * 0.6, 0, s * 0.12);
  }
  sh.closePath();
  return sh;
}

function finShape(pts: [number, number][]): Shape {
  const sh = new Shape();
  sh.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length - 1; i++) {
    const [x, y] = pts[i];
    const [nx, ny] = pts[i + 1];
    sh.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
  }
  sh.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
  sh.closePath();
  return sh;
}

function fish(o: Ctx): P {
  const f = fishSpec(o);
  const r = new P();
  const { L, R } = f;
  const H = R * f.hy;
  const body = r.sub('body', { p: [0, H, 0] });
  // profile along the lathe axis (+Y becomes +Z = head)
  const N = 28;
  const prof: [number, number][] = [[0, -L / 2]];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const bump = Math.pow(Math.sin(PI * Math.pow(t, Math.log(0.5) / Math.log(f.peak))), f.snout * 0.9 + 0.1);
    const rad = R * (f.ped * (1 - t) + (1 - f.ped * (1 - t)) * bump);
    prof.push([i === N ? 0 : rad, -L / 2 + t * L]);
  }
  const g = lathe(prof, 16, 60);
  xf(g, { s: [f.wx, 1, f.hy], r: [PI / 2, 0, 0] });
  body.add(
    paint(g, (x, y, z) => f.body(x, y, z, L, R)),
    mat(0xffffff, 'satin', true),
  );
  const fin = mat(f.fin, 'satin');
  const thin = Math.max(0.0015, L * 0.012);
  // fins: shapes drawn with x = backwards, y = up; rotated so x maps to -Z
  const finGeo = (s: Shape) => ext(s, thin, thin * 0.6, 1, 5, 60);
  const tail = body.sub('tail', { p: [0, 0, -L / 2 + L * 0.03] });
  tail.add(finGeo(tailShape(f.tail, f.tailSize)), mat(f.tail === 'fork' && o.variant === 'tang' ? o.custom ? f.fin : 0xf6d23a : f.fin, 'satin'), { r: [0, PI / 2, 0] });
  if (o.variant === 'goldfish') tail.add(finGeo(tailShape('fan', f.tailSize * 0.9)), fin, { r: [0.35, PI / 2, 0] });
  const flip = (pts: [number, number][]) => pts.map(([x, y]) => [-x, y] as [number, number]);
  body.add(finGeo(finShape(flip(f.dorsal))), fin, { p: [0, H * 0.82, 0], r: [0, PI / 2, 0] });
  if (f.anal) body.add(finGeo(finShape(flip(f.anal))), fin, { p: [0, -H * 0.78, 0], r: [0, PI / 2, 0] });
  for (const s of [-1, 1]) {
    const pg = finGeo(finShape([[0, 0], [f.pect * 0.6, f.pect * 0.35], [f.pect, f.pect * 0.15], [f.pect * 0.8, -f.pect * 0.12], [0, -f.pect * 0.12]]));
    const shark = o.variant === 'shark';
    body.add(pg, fin, { p: [s * R * f.wx * 0.8, -H * (shark ? 0.45 : 0.25), L * (shark ? 0.1 : 0.18)], r: [shark ? -0.55 : -0.3, s > 0 ? PI / 2 - 0.6 : PI / 2 + 0.6, 0] });
  }
  // eyes
  const eyeZ = L * 0.34;
  const eyeY = H * 0.22;
  for (const s of [-1, 1]) {
    const ex = s * R * f.wx * 0.78 * (o.variant === 'puffer' ? 1.05 : 1);
    body.add(new SphereGeometry(f.eye, 12, 8), mat(o.variant === 'shark' ? PAL.ink : PAL.white, 'gloss'), { p: [ex, eyeY, eyeZ] });
    if (o.variant !== 'shark') body.add(new SphereGeometry(f.eye * 0.6, 10, 6), mat(PAL.ink, 'gloss'), { p: [ex + s * f.eye * 0.55, eyeY, eyeZ + f.eye * 0.2] });
  }
  if (o.variant === 'shark') {
    for (let i = 0; i < 4; i++)
      for (const s of [-1, 1]) body.add(rod([s * R * 0.62, H * 0.15, L * 0.27 - i * 0.025], [s * R * 0.6, -H * 0.3, L * 0.25 - i * 0.025], 0.004, 0.004, 4), mat(0x55606c, 'matte'));
    body.add(finGeo(finShape([[0, 0], [-0.06, 0.08], [-0.03, 0.07], [0.04, 0]])), fin, { p: [0, H * 0.7, -L * 0.33], r: [0, PI / 2, 0] });
  }
  if (f.spikes) {
    const sp = mat(0x8a6a3a, 'satin');
    for (let i = 0; i < 40; i++) {
      const u = Math.acos(1 - 2 * ((i + 0.5) / 40));
      const a = i * 2.39996;
      const d: V3 = [Math.sin(u) * Math.cos(a), Math.cos(u), Math.sin(u) * Math.sin(a)];
      if (d[2] > 0.75 || d[2] < -0.85) continue;
      const pos: V3 = [d[0] * R * f.wx * 0.95, d[1] * H * 0.95, d[2] * L * 0.45];
      const tip: V3 = [pos[0] + d[0] * 0.012, pos[1] + d[1] * 0.012, pos[2] + d[2] * 0.012];
      body.add(rod(pos, tip, 0.0035, 0.0003, 4), sp);
    }
  }
  return r;
}

// ------------------------------------------------------------------ registry

export const nature: Record<string, PropDef> = {
  tree: {
    desc: 'Stylised tree: round deciduous (2.8 m), pine (3 m) or palm (3.4 m).',
    variants: ['round', 'pine', 'palm'],
    parts: ['trunk', 'canopy'],
    build(o) {
      const r = new P();
      const bark = mat(PAL.woodD, 'matte');
      const trunk = r.sub('trunk');
      if (o.variant === 'palm') {
        const pts: V3[] = [];
        for (let i = 0; i <= 8; i++) {
          const t = i / 8;
          pts.push([0.35 * t * t, t * 3.2, 0]);
        }
        for (let i = 0; i < 8; i++) {
          const a = pts[i];
          const b = pts[i + 1];
          trunk.add(rod(a, [b[0], b[1] + 0.02, b[2]], 0.13 - i * 0.008, 0.11 - i * 0.008, 9), mat(i % 2 ? 0x9a7048 : 0x8a6240, 'flat'));
        }
        const top = pts[8];
        const can = r.sub('canopy', { p: top });
        const m = vcLeaf();
        for (let i = 0; i < 8; i++) {
          const g = petal(1.5, 0.42, { cup: 0.6, curl: 2.2, segU: 8, segV: 4, base: 0x3f8a3a, tip: 0x7cc152 });
          can.add(around(g, 0.6 + (i % 2) * 0.25, (i / 8) * TAU + o.rnd() * 0.3), m);
        }
        for (let i = 0; i < 3; i++) can.add(new SphereGeometry(0.08, 10, 8), mat(0x6b4a2a, 'satin'), { p: [Math.cos(i * 2.1) * 0.1, -0.12, Math.sin(i * 2.1) * 0.1] });
        return r;
      }
      if (o.variant === 'pine') {
        trunk.add(lathe([[0, 0], [0.14, 0], [0.1, 0.12], [0.07, 0.9], [0, 1.0]], 8, 30), bark);
        const can = r.sub('canopy');
        const tiers = 4;
        for (let i = 0; i < tiers; i++) {
          const rad = 0.95 - i * 0.2;
          const y0 = 0.55 + i * 0.52;
          const h = 1.0 - i * 0.12;
          can.add(
            lathe(
              [
                [0, y0 + 0.02],
                [rad * 0.6, y0 + 0.02],
                [rad, y0 - 0.06],
                [rad * 0.94, y0 + 0.04],
                [0, y0 + h],
              ],
              9,
              0,
            ),
            mat(i % 2 ? o.c(0x3b7a45) : mix(o.c(0x3b7a45), 0x1e4a2a, 0.25), 'flat'),
            { r: [0, i * 0.7, 0] },
          );
        }
        return r;
      }
      trunk.add(lathe([[0, 0], [0.16, 0], [0.11, 0.15], [0.085, 1.0], [0.07, 1.5], [0, 1.6]], 9, 30), bark);
      trunk.add(rod([0, 1.1, 0], [0.38, 1.6, 0.1], 0.05, 0.03, 6), bark);
      trunk.add(rod([0, 1.25, 0], [-0.3, 1.75, -0.15], 0.045, 0.03, 6), bark);
      const can = r.sub('canopy');
      const base = o.c(PAL.leaf);
      const blobs: [number, number, number, number][] = [
        [0, 2.05, 0, 0.72],
        [0.45, 1.8, 0.15, 0.5],
        [-0.42, 1.85, -0.1, 0.52],
        [0.05, 1.75, 0.45, 0.48],
        [-0.1, 2.45, -0.15, 0.48],
        [0.1, 1.8, -0.42, 0.45],
      ];
      blobs.forEach(([x, y, z, s], i) => {
        const g = paint(blob(s, o.seed + i * 7), (_x, yy) => mix(base, 0x2f6a35, 0.35 - yy / s / 3 + (i % 2) * 0.15), true);
        can.add(g, vcFlat(), { p: [x, y, z] });
      });
      return r;
    },
  },

  rock: {
    desc: 'Low-poly rock: boulder (0.7 m), pebble cluster, or a flat stepping stone.',
    variants: ['boulder', 'pebbles', 'flat'],
    build(o) {
      const r = new P();
      const base = o.c(0x9a9590);
      const one = (rad: number, sx: number, sy: number, sz: number, seed: number, at: V3, rot = 0) => {
        const g = blob(1, seed, 0.45, 1);
        const p = g.getAttribute('position');
        for (let i = 0; i < p.count; i++) p.setY(i, Math.max(p.getY(i), -0.35));
        g.computeVertexNormals();
        xf(g, { s: [rad * sx, rad * sy, rad * sz], r: [0, rot, 0] });
        g.translate(at[0], at[1] + 0.35 * rad * sy, at[2]);
        r.add(
          paint(g, (x, y, z) => {
            const n = noise3(x * 8, y * 8, z * 8, seed);
            return mix(base, y > rad * sy * 0.9 ? 0x6f8a55 : 0x6e6a66, n * 0.45);
          }, true),
          vcFlat(),
        );
      };
      if (o.variant === 'pebbles') {
        for (let i = 0; i < 6; i++) {
          const a = o.rnd() * TAU;
          const d = o.rnd() * 0.18;
          one(0.05 + o.rnd() * 0.05, 1, 0.6, 0.8, o.seed + i * 13, [Math.cos(a) * d, 0, Math.sin(a) * d], o.rnd() * 3);
        }
        return r;
      }
      if (o.variant === 'flat') {
        one(0.3, 1.2, 0.18, 1, o.seed, [0, 0, 0]);
        return r;
      }
      one(0.38, 1.1, 0.75, 0.9, o.seed, [0, 0, 0]);
      one(0.16, 1, 0.7, 0.9, o.seed + 5, [0.36, 0, 0.18], 1);
      return r;
    },
  },

  bush: {
    desc: 'Rounded low-poly bush (0.9 m wide), optionally flowering.',
    variants: ['green', 'flowering'],
    build(o) {
      const r = new P();
      const base = o.c(0x5d9e44);
      const spots: [number, number, number, number][] = [
        [0, 0.32, 0, 0.36],
        [0.28, 0.24, 0.08, 0.27],
        [-0.26, 0.25, -0.05, 0.28],
        [0.05, 0.24, 0.26, 0.25],
        [-0.05, 0.25, -0.26, 0.25],
      ];
      spots.forEach(([x, y, z, s], i) => {
        const g = blob(s, o.seed + i * 3);
        const p = g.getAttribute('position');
        for (let k = 0; k < p.count; k++) p.setY(k, Math.max(p.getY(k), -y + 0.01));
        g.computeVertexNormals();
        r.add(paint(g, (_x, yy) => mix(base, 0x2e6a33, 0.4 - (yy / s) * 0.3 + (i % 2) * 0.12), true), vcFlat(), { p: [x, y, z] });
      });
      if (o.variant === 'flowering') {
        const cols = [PAL.pink, PAL.white, 0xf5d0e0];
        for (let i = 0; i < 26; i++) {
          const u = Math.acos(1 - (i + 0.5) / 26);
          const a = i * 2.39996;
          const p: V3 = [Math.sin(u) * Math.cos(a) * 0.46, 0.06 + Math.cos(u) * 0.62, Math.sin(u) * Math.sin(a) * 0.46];
          r.add(new IcosahedronGeometry(0.03, 0), mat(cols[i % 3], 'flat'), { p });
        }
      }
      return r;
    },
  },

  flower: {
    desc: 'Single flower on a stem with leaves (0.4-0.85 m); `parts.head` faces up and slightly to +Z.',
    variants: ['rose', 'tulip', 'daisy', 'sunflower', 'lavender', 'lily'],
    parts: ['head', 'stem'],
    build: flower,
  },

  grass: {
    desc: 'Grass: a 0.6 m round patch or a small tuft.',
    variants: ['patch', 'tuft'],
    build(o) {
      const r = new P();
      const tuft = o.variant === 'tuft';
      const base = o.c(0x6aae45);
      const R = tuft ? 0.07 : 0.3;
      const n = tuft ? 18 : 70;
      if (!tuft) r.add(lathe([[0, 0], [R + 0.02, 0], [R, 0.012], [0, 0.02]], 20, 30), mat(mix(base, 0x2f5a25, 0.45), 'matte'));
      const m = vcLeaf();
      for (let i = 0; i < n; i++) {
        const a = o.rnd() * TAU;
        const d = Math.sqrt(o.rnd()) * R;
        const len = (tuft ? 0.14 : 0.12) + o.rnd() * 0.1;
        const g = petal(len, 0.014, { cup: 0.3, curl: 0.5 + o.rnd() * 0.6, segU: 3, segV: 1, base: mix(base, 0x2a5420, 0.5), tip: mix(base, 0xd8e070, o.rnd() * 0.4) });
        r.add(around(g, 0.12 + o.rnd() * 0.25, o.rnd() * TAU, [Math.cos(a) * d, 0, Math.sin(a) * d]), m);
      }
      return r;
    },
  },

  fish: {
    desc: 'Fish swimming towards +Z: clownfish, tang, goldfish, puffer, angelfish (10-18 cm) or shark (1.6 m). Wiggle `parts.tail` (rotate Y).',
    variants: ['clownfish', 'tang', 'goldfish', 'puffer', 'angelfish', 'shark'],
    parts: ['body', 'tail'],
    build: fish,
  },

  bird: {
    desc: 'Songbird (0.16 m) perched on its feet, or flying; flap `parts.wingL` / `wingR` (rotate Z).',
    variants: ['perched', 'flying'],
    parts: ['body', 'wingL', 'wingR', 'head'],
    build(o) {
      const r = new P();
      const flying = o.variant === 'flying';
      const c = o.c(0x3f7fd6);
      const breast = 0xf08a4b;
      const by = flying ? 0.06 : 0.085;
      const body = r.sub('body', { p: [0, by, 0] });
      body.add(
        paint(xf(new SphereGeometry(1, 18, 14), { s: [0.042, 0.045, 0.066], r: [flying ? 0 : -0.35, 0, 0] }), (_x, y, z) => (y < 0.005 && z > -0.03 ? mix(breast, 0xfff1dc, -y * 30) : c)),
        mat(0xffffff, 'satin', true),
      );
      const head = body.sub('head', { p: [0, flying ? 0.03 : 0.045, 0.05] });
      head.add(paint(new SphereGeometry(0.032, 16, 12), (_x, y, z) => (y < -0.008 && z > 0 ? breast : c)), mat(0xffffff, 'satin', true));
      head.add(new ConeGeometry(0.01, 0.026, 8), mat(PAL.orange, 'satin'), { p: [0, -0.004, 0.04], r: [PI / 2, 0, 0] });
      for (const s of [-1, 1]) {
        head.add(new SphereGeometry(0.0065, 8, 6), mat(PAL.ink, 'gloss'), { p: [s * 0.024, 0.006, 0.018] });
        head.add(new SphereGeometry(0.002, 4, 3), mat(PAL.white, 'glow'), { p: [s * 0.0295, 0.008, 0.021] });
      }
      const wingShape = finShape([[0, 0.02], [0.03, 0.03], [0.09, 0.0], [0.11, -0.03], [0.05, -0.02], [0, -0.02]]);
      const wingCol = mat(mix(c, 0x1a2a50, 0.3), 'satin');
      for (const s of [-1, 1]) {
        const w = body.sub(s < 0 ? 'wingL' : 'wingR', { p: [s * 0.036, 0.012, 0.015], r: flying ? [0, 0, 0] : [1.15, 0, s * -1.42] });
        w.add(ext(wingShape, 0.004, 0.002, 1, 6), wingCol, { r: [PI / 2, s < 0 ? PI : 0, 0] });
      }
      body.add(ext(finShape([[0, 0.015], [0.07, 0.03], [0.075, -0.03], [0, -0.015]]), 0.004, 0.002, 1, 6), wingCol, {
        p: [0, flying ? 0 : -0.02, -0.055],
        r: [flying ? -PI / 2 : -PI / 2 - 0.4, 0, PI / 2],
      });
      if (!flying) {
        const leg = mat(PAL.orange, 'satin');
        for (const s of [-1, 1]) {
          r.add(rod([s * 0.015, 0.05, 0], [s * 0.016, 0.004, 0.005], 0.0025, 0.002, 5), leg);
          for (const a of [-0.5, 0, 0.5]) r.add(rod([s * 0.016, 0.003, 0.005], [s * 0.016 + Math.sin(a) * 0.018, 0.002, 0.005 + Math.cos(a) * 0.018], 0.0018, 0.0015, 4), leg);
        }
      }
      return r;
    },
  },

  butterfly: {
    desc: 'Butterfly (10 cm span), wings in a V; flap `parts.wingL` / `wingR` (rotate Z).',
    variants: ['monarch', 'morpho', 'lemon'],
    parts: ['body', 'wingL', 'wingR'],
    build(o) {
      const r = new P();
      const v = o.variant;
      const base = o.c(v === 'morpho' ? 0x2f86e8 : v === 'lemon' ? 0xf4d84a : 0xf08a24);
      const edge = v === 'lemon' ? 0x8a6a1e : PAL.ink;
      const body = r.sub('body', { p: [0, 0.02, 0] });
      body.add(rod([0, 0, -0.022], [0, 0, 0.016], 0.003, 0.0035, 6), mat(PAL.ink, 'satin'));
      body.add(new SphereGeometry(0.0045, 8, 6), mat(PAL.ink, 'satin'), { p: [0, 0, 0.019] });
      for (const s of [-1, 1]) {
        body.add(rod([s * 0.002, 0.002, 0.021], [s * 0.012, 0.012, 0.04], 0.0005, 0.0005, 3), mat(PAL.ink, 'matte'));
        body.add(new SphereGeometry(0.0012, 5, 4), mat(PAL.ink, 'matte'), { p: [s * 0.012, 0.012, 0.04] });
      }
      const wingGeo = (len: number, wid: number, yaw: number, seed: number) => {
        const g = petal(len, wid, { cup: 0.15, round: 1, segU: 10, segV: 8 });
        paint(g, (x, y) => {
          const e = (x / (wid / 2)) ** 2 + ((y - len * 0.55) / (len * 0.55)) ** 2;
          if (e > 0.62) return e > 0.78 && v !== 'lemon' && hash3(Math.round(x * 900), Math.round(y * 900), seed) > 0.55 ? PAL.white : edge;
          if (v === 'monarch' && (Math.abs(x) < 0.0012 || Math.abs(x - y * 0.25) < 0.001 || Math.abs(x + y * 0.25) < 0.001)) return PAL.ink;
          return mix(base, v === 'morpho' ? 0x9fd8ff : 0xffe0a0, Math.max(0, 0.45 - e) * 0.6);
        });
        g.applyMatrix4(new Matrix4().makeRotationX(-PI / 2));
        g.applyMatrix4(new Matrix4().makeRotationY(yaw));
        return g;
      };
      const wm = mat(0xffffff, 'leaf', true);
      for (const s of [-1, 1]) {
        const w = body.sub(s < 0 ? 'wingL' : 'wingR', { r: [0, 0, s * 0.45] });
        w.add(wingGeo(0.05, 0.036, s > 0 ? -PI / 2 - 0.45 : PI / 2 + 0.45, 1), wm, { p: [0, 0, 0.004] });
        w.add(wingGeo(0.038, 0.03, s > 0 ? -PI / 2 + 0.65 : PI / 2 - 0.65, 2), wm, { p: [0, -0.001, -0.004] });
      }
      return r;
    },
  },
};
