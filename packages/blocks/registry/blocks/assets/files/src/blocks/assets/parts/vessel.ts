/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * vessel(): lathed containers from named profiles (cup, chawan, kettleBody, flask...),
 * with real wall thickness, a lip, an optional foot ring and hand-made wobble.
 * liquid(): a fill volume that matches the vessel interior; setLiquidLevel() refills it.
 */

import { BufferAttribute, BufferGeometry, LatheGeometry, type Mesh, type Object3D, Vector2 } from '@iwsdk/core';
import { crease, noise3, TAU } from '../core.js';
import type { B } from '../builder.js';
import { smoothPath, type V2 } from '../geo.js';
import { type Look, M, tint } from '../look.js';

type ProfilePt = [number, number] | [number, number, 1];

/**
 * Outer silhouettes, normalised: [r / radius, y / height] from the base (y = 0)
 * to the rim (y = 1); a third value 1 marks a hard corner.
 */
export const VESSEL_PROFILES = {
  cup: [[0.74, 0], [0.78, 0.03], [0.88, 0.5], [1, 1]],
  mug: [[0.93, 0], [0.98, 0.025], [1, 0.1], [1, 0.97], [0.99, 1]],
  chawan: [[0.38, 0], [0.4, 0.015], [0.4, 0.1, 1], [0.36, 0.125, 1], [0.52, 0.16], [0.78, 0.28], [0.94, 0.48], [1, 0.72], [0.985, 1]],
  bowl: [[0.44, 0], [0.46, 0.05, 1], [0.43, 0.075, 1], [0.66, 0.22], [0.88, 0.55], [1, 1]],
  mixingBowl: [[0.5, 0], [0.53, 0.04], [0.78, 0.3], [0.95, 0.72], [1, 1]],
  pot: [[0.95, 0], [0.995, 0.04], [1, 0.12], [1, 1]],
  pan: [[0.8, 0], [0.85, 0.12], [0.93, 0.5], [1, 1]],
  wok: [[0.22, 0], [0.55, 0.18], [0.84, 0.55], [1, 1]],
  vase: [[0.52, 0], [0.56, 0.04], [0.92, 0.32], [0.86, 0.58], [0.46, 0.82], [0.42, 0.9], [0.52, 1]],
  jar: [[0.9, 0], [0.96, 0.025], [1, 0.14], [1, 0.8], [0.86, 0.88], [0.8, 0.9, 1], [0.8, 1]],
  bottle: [[0.92, 0], [0.99, 0.02], [1, 0.08], [1, 0.58], [0.9, 0.7], [0.42, 0.85], [0.36, 0.9], [0.36, 1]],
  wineBottle: [[0.95, 0], [1, 0.02], [1, 0.6], [0.86, 0.71], [0.34, 0.83], [0.3, 0.9], [0.33, 0.965, 1], [0.3, 1]],
  flask: [[0.12, 0], [0.62, 0.05], [0.95, 0.22], [1, 0.34], [0.9, 0.5], [0.34, 0.64], [0.27, 0.7], [0.27, 1]],
  erlenmeyer: [[0.95, 0], [1, 0.02, 1], [0.32, 0.62, 1], [0.3, 0.66], [0.3, 0.97], [0.34, 1]],
  beaker: [[0.97, 0], [1, 0.02], [1, 1]],
  testTube: [[0.05, 0], [0.62, 0.02], [0.93, 0.07], [1, 0.14], [1, 1]],
  bucket: [[0.76, 0], [0.79, 0.02], [1, 1]],
  barrel: [[0.82, 0], [0.86, 0.03], [0.97, 0.3], [1, 0.5], [0.97, 0.7], [0.86, 0.97], [0.82, 1]],
  cone: [[0.03, 0], [1, 1]],
  tub: [[0.84, 0], [0.88, 0.04], [1, 1]],
  pitcher: [[0.78, 0], [0.82, 0.03], [1, 0.32], [0.86, 0.8], [0.9, 1]],
  cauldron: [[0.4, 0], [0.74, 0.1], [0.96, 0.36], [1, 0.52], [0.92, 0.82], [0.82, 0.9, 1], [0.86, 1]],
  kettleBody: [[0.62, 0], [0.8, 0.035], [0.97, 0.26], [1, 0.42], [0.95, 0.66], [0.74, 0.88], [0.5, 0.98], [0.48, 1]],
  lampShade: [[1, 0], [0.62, 1]],
  bell: [[1, 0], [0.97, 0.06], [0.66, 0.3], [0.56, 0.62], [0.42, 0.88], [0.2, 0.98], [0.02, 1]],
  planter: [[0.74, 0], [0.77, 0.03], [0.98, 0.84, 1], [1.04, 0.86], [1.04, 1]],
} satisfies Record<string, ProfilePt[]>;

export type VesselProfile = keyof typeof VESSEL_PROFILES;

/** Default inner floor height (fraction of h) for profiles with a foot or a thick base. */
const PROFILE_FLOOR: Partial<Record<VesselProfile, number>> = { chawan: 0.2, bowl: 0.1, vase: 0.06, cauldron: 0.08, planter: 0.06, wineBottle: 0.04, bell: 0.02 };

export interface VesselOpts {
  /** Named profile or custom normalised outline (see VESSEL_PROFILES). */
  profile: VesselProfile | ProfilePt[];
  /** Height in metres. */
  h: number;
  /** Max outer radius in metres. */
  r: number;
  /** Wall thickness (default 6 % of r, 2-12 mm). */
  wall?: number;
  /** Inner floor height (default: 1.3 x wall). */
  floor?: number;
  lip?: 'round' | 'flat' | 'roll';
  /** Foot ring: recessed underside like a chawan kodai. */
  foot?: 'flat' | 'ring';
  /** Outer and inner materials (inner defaults to the outer one). */
  look: Look;
  inner?: Look;
  /** Hand-made irregularity (0..0.05) and its seed. */
  wobble?: number;
  seed?: number;
  /** Radial segments (default from size). */
  seg?: number;
  /** Solid (no interior) for closed bottles you never see into. */
  solid?: boolean;
  /** Set the default anchors (inside, rim, base). Default true. */
  anchors?: boolean;
  /** Unglazed / differently finished foot: material below `footHeight` (m) on the outside. */
  footLook?: Look;
  footHeight?: number;
  /** Vertex-colour multiplier on the outside (glaze drips, bands, grime). */
  tint?: (x: number, y: number, z: number) => number | [number, number, number];
}

export interface VesselInfo {
  h: number;
  r: number;
  floorY: number;
  rimY: number;
  /** Inner profile [r, y] from the floor up to the rim. */
  inner: V2[];
  /** Outer profile [r, y] from the base up to the rim. */
  outer: V2[];
  /** Inner radius at height y (0 below the floor). */
  innerR(y: number): number;
  /** Outer radius at height y. */
  outerR(y: number): number;
}

function interp(pts: V2[], y: number): number {
  if (!pts.length) return 0;
  if (y <= pts[0][1]) return pts[0][0];
  for (let i = 1; i < pts.length; i++) {
    if (y <= pts[i][1]) {
      const [r0, y0] = pts[i - 1];
      const [r1, y1] = pts[i];
      return r0 + ((r1 - r0) * (y - y0)) / Math.max(1e-9, y1 - y0);
    }
  }
  return pts[pts.length - 1][0];
}

/** Lathe an outline with optional wobble, then crease. */
function latheWobble(pts: V2[], seg: number, wobble: number, seed: number, deg = 50): BufferGeometry {
  const g = new LatheGeometry(
    pts.map(([r, y]) => new Vector2(Math.max(0, r), y)),
    seg,
  );
  g.deleteAttribute('uv');
  if (wobble > 0) {
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      const a = Math.atan2(z, x);
      const n = noise3(Math.cos(a) * 1.6, y * 9, Math.sin(a) * 1.6, seed) * 2 - 1;
      const k = 1 + wobble * n;
      p.setXYZ(i, x * k, y + wobble * 0.3 * n * Math.hypot(x, z), z * k);
    }
  }
  return crease(g, deg);
}

/** Add a lathed vessel. Returns its interior description (for liquid()). */
export function vessel(b: B, o: VesselOpts): VesselInfo {
  const { h, r } = o;
  const raw = typeof o.profile === 'string' ? VESSEL_PROFILES[o.profile] : o.profile;
  const wall = o.wall ?? Math.min(0.012, Math.max(0.002, r * 0.06));
  const pf = typeof o.profile === 'string' ? PROFILE_FLOOR[o.profile] ?? 0 : 0;
  const floorY = o.floor ?? Math.min(h * 0.4, Math.max(wall * 1.3, pf * h));
  const seg = o.seg ?? (r < 0.04 ? 18 : r < 0.1 ? 24 : r < 0.4 ? 32 : 44);
  const outer = smoothPath(
    raw.map((p) => (p.length === 3 ? [p[0] * r, p[1] * h, 1] : [p[0] * r, p[1] * h])) as ProfilePt[],
    r < 0.1 ? 3 : 4,
  );
  // inner = outer offset inward along the 2D normal, kept above the floor and monotonic in y
  const inner: V2[] = [];
  for (let i = 0; i < outer.length; i++) {
    const a = outer[Math.max(0, i - 1)];
    const c = outer[Math.min(outer.length - 1, i + 1)];
    let tx = c[0] - a[0];
    let ty = c[1] - a[1];
    const l = Math.hypot(tx, ty) || 1;
    tx /= l;
    ty /= l;
    const nx = -ty;
    const ny = tx;
    const p: V2 = [Math.max(0, outer[i][0] + nx * wall), outer[i][1] + ny * wall];
    if (p[1] <= floorY + 1e-4) continue;
    if (inner.length && p[1] <= inner[inner.length - 1][1] + 1e-5) continue;
    inner.push(p);
  }
  // the inner wall ends a little below the rim so the lip can round over
  const rimY = outer[outer.length - 1][1];
  const rimR = outer[outer.length - 1][0];
  while (inner.length && inner[inner.length - 1][1] > rimY - 1e-4) inner.pop();
  const innerRim: V2 = [Math.max(0, rimR - wall), rimY];
  inner.push(innerRim);
  const floorR = inner.length ? interp(inner, floorY) : Math.max(0, rimR - wall);
  inner.unshift([floorR, floorY]);

  // bottom
  const bottom: V2[] = [[0, 0]];
  const r0 = outer[0][0];
  if (o.foot === 'ring') {
    const ri = r0 * 0.72;
    const fh = Math.min(floorY * 0.7, h * 0.05);
    bottom.length = 0;
    bottom.push([0, fh], [ri - wall * 0.3, fh], [ri, fh * 0.4], [ri + wall * 0.25, 0]);
  }
  // lip from the outer rim to the inner rim
  const lip: V2[] = [];
  const lipStyle = o.lip ?? 'round';
  if (lipStyle === 'round') {
    const cx = (rimR + innerRim[0]) / 2;
    const rr = (rimR - innerRim[0]) / 2;
    for (let k = 1; k < 6; k++) {
      const a = (k / 6) * Math.PI;
      lip.push([cx + Math.cos(a) * rr, rimY + Math.sin(a) * rr * 0.9]);
    }
  } else if (lipStyle === 'roll') {
    const rr = wall * 0.95;
    const cx = rimR + rr * 0.2;
    for (let k = 0; k <= 8; k++) {
      const a = -Math.PI / 2 + (k / 8) * Math.PI * 1.5;
      lip.push([cx + Math.cos(a) * rr, rimY + Math.sin(a) * rr]);
    }
  }
  let outerPart: V2[] = [...bottom, ...outer];
  const innerPart: V2[] = [...[...inner].reverse(), [0, floorY]];
  const wob = o.wobble ?? 0;
  const seed = o.seed ?? 1;
  const outerTint = (g: BufferGeometry) => (o.tint ? tint(g, o.tint) : g);
  if (o.footLook && o.footHeight) {
    const fh = o.footHeight;
    let k = bottom.length;
    while (k < outerPart.length && outerPart[k][1] < fh) k++;
    if (k > 0 && k < outerPart.length) {
      const [r0, y0] = outerPart[k - 1];
      const [r1, y1] = outerPart[k];
      const t = (fh - y0) / Math.max(1e-9, y1 - y0);
      const split: V2 = [r0 + (r1 - r0) * t, fh];
      b.add(latheWobble([...outerPart.slice(0, k), split], seg, wob, seed), o.footLook);
      outerPart = [split, ...outerPart.slice(k)];
    }
  }
  if (o.solid) {
    const top: V2[] = [[0, rimY]];
    b.add(outerTint(latheWobble([...outerPart, ...top], seg, wob, seed)), o.look);
  } else if (o.inner && o.inner !== o.look) {
    const half = Math.floor(lip.length / 2);
    b.add(outerTint(latheWobble([...outerPart, ...lip.slice(0, half + 1)], seg, wob, seed)), o.look);
    b.add(latheWobble([...lip.slice(half), ...innerPart], seg, wob, seed), o.inner);
  } else {
    b.add(outerTint(latheWobble([...outerPart, ...lip, ...innerPart], seg, wob, seed)), o.look);
  }
  if (o.anchors !== false) {
    b.mark('inside', [0, floorY, 0]);
    b.mark('rim', [0, rimY, 0]);
    b.mark('base', [0, 0, 0]);
  }
  return {
    h,
    r,
    floorY,
    rimY,
    inner,
    outer,
    innerR: (y) => (y < floorY ? 0 : interp(inner, y)),
    outerR: (y) => interp(outer, y),
  };
}

// ------------------------------------------------------------------ liquid

interface LiquidData {
  pts: V2[];
  floorY: number;
  maxY: number;
  seg: number;
  inset: number;
}

function liquidGeo(d: LiquidData, level: number): BufferGeometry {
  const y = d.floorY + (d.maxY - d.floorY) * Math.min(1, Math.max(0, level));
  const prof: V2[] = [[0, d.floorY + 0.0005]];
  for (const [r, py] of d.pts) {
    if (py >= y) break;
    if (py <= d.floorY) continue;
    prof.push([Math.max(0, r - d.inset), py]);
  }
  const top = Math.max(0, interp(d.pts, y) - d.inset);
  if (prof.length === 1) prof.push([Math.max(0, interp(d.pts, d.floorY + 0.0005) - d.inset), d.floorY + 0.0005]);
  prof.push([top, y]);
  // body: lathe the side (bottom centre -> up the wall), then a separate top disc so the surface can be lighter
  const side = new LatheGeometry(
    prof.map(([r, py]) => new Vector2(r, py)),
    d.seg,
  );
  side.deleteAttribute('uv');
  const body = crease(side, 60);
  const cap = new BufferGeometry();
  const pos: number[] = [];
  const meniscus = Math.min(0.003, top * 0.06);
  for (let i = 0; i < d.seg; i++) {
    const a0 = (i / d.seg) * TAU;
    const a1 = ((i + 1) / d.seg) * TAU;
    pos.push(0, y - meniscus * 0.5, 0, Math.cos(a1) * top, y, Math.sin(a1) * top, Math.cos(a0) * top, y, Math.sin(a0) * top);
  }
  cap.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  cap.computeVertexNormals();
  const nb = body.getAttribute('position').count;
  const nc = cap.getAttribute('position').count;
  const out = new BufferGeometry();
  const P = new Float32Array((nb + nc) * 3);
  const N = new Float32Array((nb + nc) * 3);
  const C = new Float32Array((nb + nc) * 3);
  P.set(body.getAttribute('position').array as Float32Array, 0);
  N.set(body.getAttribute('normal').array as Float32Array, 0);
  P.set(cap.getAttribute('position').array as Float32Array, nb * 3);
  N.set(cap.getAttribute('normal').array as Float32Array, nb * 3);
  for (let i = 0; i < nb; i++) C.set([0.82, 0.82, 0.82], i * 3);
  for (let i = 0; i < nc; i++) C.set([1, 1, 1], (nb + i) * 3);
  out.setAttribute('position', new BufferAttribute(P, 3));
  out.setAttribute('normal', new BufferAttribute(N, 3));
  out.setAttribute('color', new BufferAttribute(C, 3));
  out.addGroup(0, nb, 0);
  out.addGroup(nb, nc, 1);
  body.dispose();
  cap.dispose();
  return out;
}

export interface LiquidOpts {
  /** 0..1 of the usable height. */
  level?: number;
  look: Look;
  /** Surface material (foam, crema); default the liquid itself. */
  surface?: Look;
  /** Mesh name (default 'liquid'); the surface anchor is `surface`. */
  name?: string;
  /** Top margin below the rim (fraction of the interior height, default 0.1). */
  margin?: number;
}

/** A fill volume inside a vessel; a standalone mesh so setLiquidLevel() can regenerate it. */
export function liquid(b: B, v: VesselInfo, o: LiquidOpts): Mesh {
  const d: LiquidData = {
    pts: v.inner,
    floorY: v.floorY,
    maxY: v.floorY + (v.rimY - v.floorY) * (1 - (o.margin ?? 0.1)),
    seg: v.r < 0.05 ? 20 : 28,
    inset: Math.min(0.0015, v.r * 0.02),
  };
  const level = o.level ?? 0.7;
  const mesh = b.mesh(o.name ?? 'liquid', liquidGeo(d, level), o.look);
  mesh.material = [M(o.look), M(o.surface ?? o.look)];
  mesh.userData.liquid = d;
  mesh.userData.level = level;
  mesh.visible = level > 0.001;
  mesh.castShadow = false;
  b.mark('surface', [0, d.floorY + (d.maxY - d.floorY) * level, 0]);
  return mesh;
}

/** Refill a liquid() mesh (0..1) and move the `surface` anchor with it. */
export function setLiquidLevel(root: Object3D, level: number, name = 'liquid'): void {
  const mesh = root.getObjectByName(name) as Mesh | undefined;
  const d = mesh?.userData.liquid as LiquidData | undefined;
  if (!mesh || !d) return;
  const l = Math.min(1, Math.max(0, level));
  mesh.geometry.dispose();
  mesh.geometry = liquidGeo(d, l);
  mesh.userData.level = l;
  mesh.visible = l > 0.001;
  const s = mesh.parent?.getObjectByName('surface');
  if (s) s.position.y = mesh.position.y + d.floorY + (d.maxY - d.floorY) * l;
}
