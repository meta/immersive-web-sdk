/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Nature parts (flat-shaded low-poly, as organic things should be):
 * foliage() leaf clusters, trunk() branching trunks, rockBlob(), fruit(),
 * terrain() heightfield patches with colour bands (returns surfaceAt), and
 * waterSurface() animated low-poly water (animateWater).
 */

import { type BufferAttribute, type BufferGeometry, Color, type Mesh, PlaneGeometry, Vector3 } from '@iwsdk/core';
import { lathe, noise3, paint, petal, rng, type V3 } from '../core.js';
import type { B } from '../builder.js';
import { blob, faceted, sweep } from '../geo.js';
import { type Look, tint, tokenColor } from '../look.js';

// ------------------------------------------------------------------ foliage

export type FoliageType = 'blob' | 'cluster' | 'cone' | 'frond' | 'petalRing' | 'leafy';

export interface FoliageOpts {
  type: FoliageType;
  /** Overall radius (cone: base radius). */
  r: number;
  look: Look;
  /** Height for cones / fronds (default per type). */
  h?: number;
  /** Lumps / tiers / fronds / petals. */
  count?: number;
  seed?: number;
  /** Mark `canopy` at the centre (name or false). Default 'canopy'. */
  anchor?: string | false;
}

/** Leaf masses centred on the origin (cone and frond: base at the origin, growing up). */
export function foliage(b: B, o: FoliageOpts): void {
  const seed = o.seed ?? 5;
  const rnd = rng(seed);
  const shade = (g: BufferGeometry) => tint(g, (x, y, z) => 0.82 + 0.18 * Math.min(1, Math.max(0, (y / o.r) * 0.5 + 0.5)) + 0.06 * (noise3(x * 9, y * 9, z * 9, seed) - 0.5));
  if (o.type === 'blob') {
    b.add(shade(blob(o.r, { seed, amp: 0.2, detail: 1 })), o.look);
  } else if (o.type === 'cluster' || o.type === 'leafy') {
    const n = o.count ?? 6;
    b.add(shade(blob(o.r * 0.62, { seed, amp: 0.2, detail: 1 })), o.look);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rnd();
      const el = (rnd() - 0.3) * 1.1;
      const d = o.r * (0.45 + rnd() * 0.15);
      const rr = o.r * (0.38 + rnd() * 0.18);
      b.add(shade(blob(rr, { seed: seed + i * 7, amp: 0.22, detail: 1 })), o.look, {
        p: [Math.cos(a) * Math.cos(el) * d, Math.sin(el) * d * 0.8, Math.sin(a) * Math.cos(el) * d],
      });
    }
  } else if (o.type === 'cone') {
    const tiers = o.count ?? 4;
    const h = o.h ?? o.r * 2.6;
    for (let i = 0; i < tiers; i++) {
      const t = i / tiers;
      const rr = o.r * (1 - t * 0.72);
      const y0 = h * t * 0.8;
      const th = (h / tiers) * 1.5;
      const g = lathe([[0, 0], [rr, 0], [rr * 0.92, th * 0.08], [0, th]], 9, 0);
      const p = g.getAttribute('position');
      for (let k = 0; k < p.count; k++) {
        const x = p.getX(k);
        const z = p.getZ(k);
        if (p.getY(k) < th * 0.1) p.setY(k, p.getY(k) - Math.abs(Math.sin(Math.atan2(z, x) * 4.5 + i)) * rr * 0.12);
      }
      b.add(shade(faceted(g)), o.look, { p: [0, y0, 0], r: [0, i * 0.7, 0] });
    }
  } else if (o.type === 'frond') {
    const n = o.count ?? 7;
    const len = o.h ?? o.r;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rnd() * 0.3;
      const g = petal(len, len * 0.28, { cup: 0.5, curl: -0.9 - rnd() * 0.3, segU: 6, segV: 4 });
      g.deleteAttribute('color');
      g.rotateX(Math.PI / 2 - 0.5);
      g.rotateY(-a + Math.PI / 2);
      b.add(g, o.look);
    }
  } else if (o.type === 'petalRing') {
    const n = o.count ?? 10;
    for (let i = 0; i < n; i++) {
      const g = petal(o.r, o.r * 0.45, { cup: 0.5, curl: 0.4, segU: 5, segV: 3, round: 0.6 });
      g.deleteAttribute('color');
      g.rotateX(-Math.PI / 2 + 0.35);
      g.rotateY((i / n) * Math.PI * 2);
      b.add(g, o.look);
    }
  }
  if (o.anchor !== false) b.mark(o.anchor ?? 'canopy', [0, 0, 0]);
}

// ------------------------------------------------------------------ trunk

export interface TrunkOpts {
  h: number;
  r: number;
  look: Look;
  /** Side branches (default 3) and a seed for their layout. */
  branches?: number;
  seed?: number;
  /** Lean of the top (m). */
  lean?: number;
}

/** Tapered trunk with side branches; marks branch0..N at the branch tips and `top`. Returns the tips. */
export function trunk(b: B, o: TrunkOpts): { top: V3; tips: V3[] } {
  const seed = o.seed ?? 3;
  const rnd = rng(seed);
  const lean = o.lean ?? o.h * 0.04;
  const pts: V3[] = [];
  for (let i = 0; i <= 5; i++) {
    const t = i / 5;
    pts.push([lean * t * t + (rnd() - 0.5) * o.r * 0.4 * t, o.h * t, (rnd() - 0.5) * o.r * 0.4 * t]);
  }
  const root = (t: number) => o.r * (1 + 0.5 * Math.exp(-t * 18)) * (1 - 0.55 * t);
  const g = sweep(pts, root, { seg: 14, radial: 9, caps: [false, true] });
  b.add(faceted(g), o.look);
  const tips: V3[] = [];
  const n = o.branches ?? 3;
  for (let i = 0; i < n; i++) {
    const t = 0.45 + (i / Math.max(1, n)) * 0.45;
    const base = pts[Math.round(t * 5)];
    const a = rnd() * Math.PI * 2;
    const len = o.h * (0.22 + rnd() * 0.12) * (1 - t * 0.4);
    const tip: V3 = [base[0] + Math.cos(a) * len, base[1] + len * 0.6, base[2] + Math.sin(a) * len];
    const mid: V3 = [base[0] + Math.cos(a) * len * 0.5, base[1] + len * 0.2, base[2] + Math.sin(a) * len * 0.5];
    b.add(faceted(sweep([base, mid, tip], (u) => root(t) * 0.45 * (1 - u * 0.6), { seg: 5, radial: 6, caps: [false, true] })), o.look);
    tips.push(tip);
    b.mark(`branch${i}`, tip);
  }
  const top = pts[pts.length - 1];
  b.mark('top', top);
  return { top, tips };
}

// ------------------------------------------------------------------ rocks and fruit

/** Faceted rock sitting on y = 0. */
export function rockBlob(b: B, o: { r: number; look: Look; seed?: number; amp?: number; flat?: number }): void {
  const flat = o.flat ?? 0.7;
  const g = blob([o.r, o.r * flat, o.r * (0.85 + ((o.seed ?? 1) % 3) * 0.05)], { seed: o.seed ?? 1, amp: o.amp ?? 0.22, detail: 1 });
  tint(g, (x, y, z) => 0.86 + 0.14 * (noise3(x * 12, y * 12, z * 12, o.seed ?? 1)) + (y > 0 ? 0.04 : -0.04));
  b.add(g, o.look, { p: [0, o.r * flat * 0.78, 0] });
}

export type FruitKind = 'apple' | 'appleGreen' | 'orange' | 'lemon' | 'lime' | 'tomato' | 'pear' | 'peach' | 'plum';

const FRUIT: Record<FruitKind, { look: Look; r: number; prof: [number, number][]; stem: boolean; leaf: boolean; peel?: boolean }> = {
  apple: { look: 'food.apple', r: 0.04, prof: [[0, 0.12], [0.55, 0.02], [0.9, 0.25], [1, 0.55], [0.86, 0.9], [0.4, 1.0], [0, 0.88]], stem: true, leaf: true },
  appleGreen: { look: 'food.appleGreen', r: 0.04, prof: [[0, 0.12], [0.55, 0.02], [0.9, 0.25], [1, 0.55], [0.86, 0.9], [0.4, 1.0], [0, 0.88]], stem: true, leaf: false },
  orange: { look: 'food.orange', r: 0.042, prof: [[0, 0], [0.6, 0.05], [0.95, 0.3], [1, 0.5], [0.95, 0.7], [0.6, 0.95], [0, 1]], stem: false, leaf: false, peel: true },
  lemon: { look: 'food.lemon', r: 0.032, prof: [[0, -0.18], [0.3, 0.02], [0.85, 0.25], [1, 0.5], [0.85, 0.75], [0.3, 0.98], [0, 1.18]], stem: false, leaf: false, peel: true },
  lime: { look: 'foliage.leaf', r: 0.028, prof: [[0, -0.08], [0.5, 0.05], [0.95, 0.3], [1, 0.5], [0.95, 0.7], [0.5, 0.95], [0, 1.08]], stem: false, leaf: false, peel: true },
  tomato: { look: 'food.apple', r: 0.035, prof: [[0, 0.08], [0.6, 0.0], [0.97, 0.22], [1, 0.48], [0.88, 0.8], [0.4, 0.92], [0, 0.86]], stem: true, leaf: true },
  pear: { look: 'food.appleGreen', r: 0.036, prof: [[0, 0.04], [0.6, 0], [0.98, 0.22], [0.92, 0.5], [0.58, 0.85], [0.42, 1.25], [0.18, 1.42], [0, 1.4]], stem: true, leaf: false },
  peach: { look: 'food.orange', r: 0.037, prof: [[0, 0.06], [0.6, 0], [0.97, 0.3], [1, 0.55], [0.82, 0.88], [0.3, 1.0], [0, 0.94]], stem: false, leaf: true },
  plum: { look: 'food.chocolate', r: 0.026, prof: [[0, 0.05], [0.6, 0], [0.97, 0.3], [1, 0.6], [0.8, 0.95], [0.3, 1.05], [0, 1.0]], stem: true, leaf: false },
};

/** A piece of fruit sitting on y = 0 (lathed, with stem / leaf / peel dimples). Returns its height. */
export function fruit(b: B, o: { kind: FruitKind; r?: number; look?: Look; seed?: number; stem?: Look; leaf?: Look; seg?: number; detail?: boolean }): number {
  const f = FRUIT[o.kind];
  const r = o.r ?? f.r;
  const seed = o.seed ?? 1;
  const g = lathe(
    f.prof.map(([x, y]) => [x * r, y * r * 2 * 0.92] as [number, number]),
    o.seg ?? 12,
    70,
  );
  const p = g.getAttribute('position');
  const v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = noise3(v.x * 40, v.y * 40, v.z * 40, seed) - 0.5;
    const k = 1 + n * 0.05;
    p.setXYZ(i, v.x * k, v.y, v.z * k);
  }
  g.computeVertexNormals();
  if (f.peel) tint(g, (x, y, z) => 0.93 + 0.07 * noise3(x * 300, y * 300, z * 300, seed));
  else tint(g, (x, y, z) => 0.88 + 0.12 * Math.min(1, Math.max(0, y / (r * 1.6))) + 0.05 * (noise3(x * 60, y * 20, z * 60, seed) - 0.5));
  const top = (f.prof[f.prof.length - 1][1] ?? 1) * r * 2 * 0.92;
  const minY = Math.min(...f.prof.map(([, y]) => y)) * r * 2 * 0.92;
  b.add(g, o.look ?? f.look, { p: [0, -minY, 0] });
  if (f.stem && o.detail !== false) b.add(sweep([[0, top - minY - r * 0.12, 0], [r * 0.05, top - minY + r * 0.15, 0], [r * 0.15, top - minY + r * 0.32, 0]], r * 0.055, { seg: 4, radial: 5 }), o.stem ?? 'wood.dark');
  if (f.leaf && o.detail !== false) {
    const lg = petal(r * 0.75, r * 0.4, { cup: 0.4, curl: 0.5, segU: 4, segV: 2 });
    lg.deleteAttribute('color');
    lg.rotateZ(-1.0);
    b.add(lg, o.leaf ?? 'foliage.leaf', { p: [r * 0.05, top - minY + r * 0.1, 0] });
  }
  return top - minY;
}

// ------------------------------------------------------------------ terrain

export type TerrainPalette = 'grass' | 'sand' | 'snow' | 'soil' | 'mars' | 'cobble' | 'forest';

export interface TerrainOpts {
  /** Square size or [width, depth] in metres, centred on the origin. */
  size: number | [number, number];
  /** Grid cells across the larger side (default 48). */
  res?: number;
  /** Height function (m); default rolling noise hills of `amp`. */
  height?: (x: number, z: number) => number;
  amp?: number;
  palette?: TerrainPalette;
  /** Keep a flat play area of this radius around the origin (m). */
  flatRadius?: number;
  /** Edge dip: the patch curves down at its border by this much (hides seams against the backdrop). */
  edgeDip?: number;
  seed?: number;
}

function terrainColors(p: TerrainPalette): Color[] {
  const c = (t: Parameters<typeof tokenColor>[0]) => tokenColor(t);
  switch (p) {
    case 'grass':
      return [c('grass'), c('foliage.leaf'), c('foliage.dark'), c('soil').lerp(c('grass'), 0.35)];
    case 'forest':
      return [c('foliage.dark'), c('grass'), c('bark'), c('soil')];
    case 'sand':
      return [c('sand'), c('sand').multiplyScalar(0.92), c('sand').lerp(c('stone.light'), 0.3), c('sand').multiplyScalar(0.8)];
    case 'snow':
      return [c('snow'), new Color(0xdde8f2), new Color(0xc9d6e4), c('stone.light')];
    case 'soil':
      return [c('soil'), c('soil').multiplyScalar(1.25), c('wood.dark'), c('soil').multiplyScalar(0.8)];
    case 'mars':
      return [new Color(0xb5532e), new Color(0xc8673a), new Color(0x8f3f25), new Color(0xd9884e)];
    case 'cobble':
      return [c('stone.light'), c('stone.dark'), c('stone.light').multiplyScalar(0.9), c('soil').lerp(c('stone.dark'), 0.5)];
  }
}

/** Heightfield patch with low-poly colour patches. Returns surfaceAt(x, z) in the part frame. */
export function terrain(b: B, o: TerrainOpts): { surfaceAt: (x: number, z: number) => number } {
  const [W, D] = typeof o.size === 'number' ? [o.size, o.size] : o.size;
  const res = o.res ?? 48;
  const nx = W >= D ? res : Math.max(2, Math.round((res * W) / D));
  const nz = D >= W ? res : Math.max(2, Math.round((res * D) / W));
  const seed = o.seed ?? 4;
  const amp = o.amp ?? Math.min(W, D) * 0.03;
  const flatR = o.flatRadius ?? 0;
  const dip = o.edgeDip ?? 0;
  const base =
    o.height ??
    ((x: number, z: number) => (noise3(x * 0.08, 0, z * 0.08, seed) - 0.5) * 2 * amp + (noise3(x * 0.3, 1, z * 0.3, seed + 1) - 0.5) * amp * 0.35);
  const h = (x: number, z: number) => {
    let y = base(x, z);
    if (flatR > 0) {
      const d = Math.hypot(x, z);
      const k = Math.min(1, Math.max(0, (d - flatR) / Math.max(0.5, flatR * 0.6)));
      y *= k * k * (3 - 2 * k);
    }
    if (dip > 0) {
      const e = Math.max(Math.abs(x) / (W / 2), Math.abs(z) / (D / 2));
      if (e > 0.85) y -= dip * Math.pow((e - 0.85) / 0.15, 2);
    }
    return y;
  };
  const g = new PlaneGeometry(W, D, nx, nz);
  g.deleteAttribute('uv');
  g.rotateX(-Math.PI / 2);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setY(i, h(p.getX(i), p.getZ(i)));
  const flat = faceted(g);
  const cols = terrainColors(o.palette ?? 'grass');
  paint(
    flat,
    (x, y, z) => {
      const n = noise3(x * 0.35, 0, z * 0.35, seed + 9);
      const m = noise3(x * 1.7, y, z * 1.7, seed + 3);
      let c = cols[0].clone();
      if (n > 0.62) c = cols[1].clone();
      if (n < 0.3) c.lerp(cols[2], 0.5);
      if (m > 0.78) c.lerp(cols[3], 0.6);
      return c.multiplyScalar(0.94 + 0.12 * m);
    },
    true,
  );
  b.add(flat, 'vc.flat');
  return { surfaceAt: (x, z) => h(x, z) };
}

// ------------------------------------------------------------------ water

export interface WaterOpts {
  /** [width, depth] in metres, centred on the origin, facing +Y at y = 0. */
  size: [number, number];
  look?: Look;
  /** Wave height (m). */
  waves?: number;
  /** Foam band along the edges (material). */
  foam?: Look;
  /** Grid cells across the larger side. */
  res?: number;
  name?: string;
}

/** Low-poly water surface (standalone mesh `water`; call animateWater(mesh, seconds) per frame). */
export function waterSurface(b: B, o: WaterOpts): Mesh {
  const [W, D] = o.size;
  const res = o.res ?? 32;
  const nx = W >= D ? res : Math.max(2, Math.round((res * W) / D));
  const nz = D >= W ? res : Math.max(2, Math.round((res * D) / W));
  const g = new PlaneGeometry(W, D, nx, nz);
  g.deleteAttribute('uv');
  g.rotateX(-Math.PI / 2);
  const flat = faceted(g);
  const mesh = b.mesh(o.name ?? 'water', flat, o.look ?? 'water.sea');
  mesh.userData.water = { base: Float32Array.from(flat.getAttribute('position').array as Float32Array), amp: o.waves ?? 0.03 };
  mesh.castShadow = false;
  animateWater(mesh, 0);
  if (o.foam) {
    const t = Math.min(W, D) * 0.03;
    const ring: V3[] = [
      [-W / 2, 0.004, -D / 2],
      [W / 2, 0.004, -D / 2],
      [W / 2, 0.004, D / 2],
      [-W / 2, 0.004, D / 2],
    ];
    b.add(sweep(ring, () => [t, 0.006], { closed: true, curve: 'linear', seg: 4 * 8, radial: 6 }), o.foam);
  }
  b.mark('surface', [0, 0, 0]);
  return mesh;
}

/** Move the waves of a waterSurface() mesh to time t (seconds). */
export function animateWater(mesh: Mesh, t: number): void {
  const d = mesh.userData.water as { base: Float32Array; amp: number } | undefined;
  if (!d) return;
  const p = mesh.geometry.getAttribute('position') as BufferAttribute;
  const a = p.array as Float32Array;
  for (let i = 0; i < a.length; i += 3) {
    const x = d.base[i];
    const z = d.base[i + 2];
    a[i + 1] = d.amp * (Math.sin(x * 1.7 + t * 1.3) * 0.6 + Math.sin(z * 2.3 - t * 1.1) * 0.4 + Math.sin((x + z) * 4.1 + t * 2.2) * 0.2);
  }
  p.needsUpdate = true;
  mesh.geometry.computeVertexNormals();
}

