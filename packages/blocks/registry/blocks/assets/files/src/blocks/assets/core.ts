/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Base geometry layer shared with the props block: a verbatim copy of
 * props/core.ts (P builder, rbox, lathe, rod, tube, ext, crease, paint, petal,
 * noise), kept here so the assets block installs on its own. Keep the two in sync.
 * Deterministic and DOM-free.
 */

import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  type ColorRepresentation,
  CylinderGeometry,
  DoubleSide,
  Euler,
  ExtrudeGeometry,
  FrontSide,
  Group,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  Shape,
  TubeGeometry,
  Vector2,
  Vector3,
} from '@iwsdk/core';

export type V3 = readonly [number, number, number];
/** Position / rotation (radians, XYZ) / scale applied to a geometry or part. */
export interface Tf {
  p?: V3;
  r?: V3;
  s?: V3 | number;
}

export const PI = Math.PI;
export const TAU = Math.PI * 2;

/** The catalog palette: warm, slightly desaturated casual-game colours. */
export const PAL = {
  woodL: 0xdcb07c,
  wood: 0xb97c48,
  woodD: 0x7e5132,
  cream: 0xf3e7d0,
  white: 0xf6f3ec,
  ink: 0x2b2c33,
  char: 0x474852,
  grey: 0x9a9ea7,
  steel: 0xc6ccd4,
  red: 0xe2523f,
  coral: 0xef7a68,
  orange: 0xf2913a,
  yellow: 0xf5c84a,
  gold: 0xf1b43a,
  leaf: 0x6aac46,
  leafD: 0x3e7f3d,
  sage: 0x8fb59a,
  teal: 0x2f9e96,
  blue: 0x3f7fd6,
  sky: 0x86c8ea,
  navy: 0x2d3f68,
  purple: 0x8d60d2,
  pink: 0xf28db1,
  terracotta: 0xc9683f,
  sand: 0xe7d09c,
  brown: 0x6c4529,
  soil: 0x4b3425,
} as const;

// ------------------------------------------------------------------ materials

export type Finish =
  | 'matte'
  | 'satin'
  | 'gloss'
  | 'metal'
  | 'brushed'
  | 'gold'
  | 'glass'
  | 'tinted'
  | 'water'
  | 'glow'
  | 'lit'
  | 'screen'
  | 'flat'
  | 'gem'
  | 'leaf'
  | 'rubber'
  | 'cloth';

const FINISH: Record<Finish, [roughness: number, metalness: number]> = {
  matte: [0.85, 0],
  satin: [0.55, 0],
  gloss: [0.3, 0],
  metal: [0.32, 0.7],
  brushed: [0.42, 0.45],
  gold: [0.3, 0.65],
  glass: [0.05, 0],
  tinted: [0.12, 0],
  water: [0.1, 0],
  glow: [0.4, 0],
  lit: [0.6, 0],
  screen: [0.25, 0],
  flat: [0.88, 0],
  gem: [0.18, 0.1],
  leaf: [0.7, 0],
  rubber: [0.92, 0],
  cloth: [0.98, 0],
};

const MATS = new Map<string, MeshStandardMaterial>();

/**
 * One shared material per colour + finish (+ vertex colours). Never mutate a
 * returned material; clone it first if a prop instance needs its own.
 */
export function mat(color: ColorRepresentation, finish: Finish = 'matte', vertexColors = false): MeshStandardMaterial {
  const c = new Color(color);
  const key = `${vertexColors ? 'vc' : c.getHexString()}|${finish}`;
  let m = MATS.get(key);
  if (m) return m;
  const [roughness, metalness] = FINISH[finish];
  m = new MeshStandardMaterial({
    color: vertexColors ? 0xffffff : c,
    roughness,
    metalness,
    vertexColors,
    flatShading: finish === 'flat' || finish === 'gem',
    side: finish === 'leaf' || finish === 'glass' || finish === 'water' || finish === 'tinted' ? DoubleSide : FrontSide,
  });
  if (finish === 'glass' || finish === 'water' || finish === 'tinted') {
    m.transparent = true;
    m.opacity = finish === 'glass' ? 0.2 : finish === 'water' ? 0.32 : 0.62;
    m.depthWrite = false;
  }
  if (finish === 'glow' || finish === 'lit' || finish === 'gold' || finish === 'gem') {
    m.emissive = c.clone();
    m.emissiveIntensity = finish === 'glow' ? 1.25 : finish === 'lit' ? 0.3 : 0.16;
  }
  if (finish === 'screen') {
    m.color = new Color(0x0e1622);
    m.emissive = c.clone();
    m.emissiveIntensity = 0.7;
  }
  // One GLSL identifier: three.js writes the name into `#define SHADER_NAME`, and Quest's compiler rejects
  // tokens such as `2ea05a` (see shaderSafeName in blocks/assets/look.ts).
  m.name = `prop_${key.replace(/[^A-Za-z0-9]+/g, '_')}`;
  MATS.set(key, m);
  return m;
}

// ------------------------------------------------------------------ transforms

const _m = new Matrix4();
const _q = new Quaternion();
const _e = new Euler();
const _p = new Vector3();
const _s = new Vector3();

export function tfMatrix(t: Tf): Matrix4 {
  const p = t.p ?? [0, 0, 0];
  const r = t.r ?? [0, 0, 0];
  _p.set(p[0], p[1], p[2]);
  _q.setFromEuler(_e.set(r[0], r[1], r[2]));
  const s = t.s ?? 1;
  if (typeof s === 'number') _s.setScalar(s);
  else _s.set(s[0], s[1], s[2]);
  return _m.compose(_p, _q, _s);
}

/** Bake a transform into a geometry (returns the same geometry). */
export function xf<T extends BufferGeometry>(g: T, t?: Tf): T {
  if (t) g.applyMatrix4(tfMatrix(t));
  return g;
}

function applyTf(o: Object3D, t?: Tf): void {
  if (t) tfMatrix(t).decompose(o.position, o.quaternion, o.scale);
}

// ------------------------------------------------------------------ part builder

/**
 * Collects geometry per material and merges it into one mesh per material on
 * build. Named sub-parts become their own Groups (pivot = the sub-part origin)
 * and are registered in `userData.parts`.
 */
export class P {
  readonly g = new Group();
  private items: { geo: BufferGeometry; m: MeshStandardMaterial }[] = [];
  private kids: P[] = [];
  private extras: Object3D[] = [];

  constructor(name = '') {
    this.g.name = name;
  }

  add(geo: BufferGeometry, m: MeshStandardMaterial, t?: Tf): this {
    this.items.push({ geo: xf(geo, t), m });
    return this;
  }

  /** A named, separately transformable child part. */
  sub(name: string, t?: Tf): P {
    const k = new P(name);
    applyTf(k.g, t);
    this.kids.push(k);
    return k;
  }

  /** An empty named marker (attach point, surface, spawn point...). */
  mark(name: string, p: V3, r?: V3): this {
    const o = new Object3D();
    o.name = name;
    applyTf(o, { p, r });
    this.extras.push(o);
    return this;
  }

  /**
   * An invisible collision box (centre `p`, full `size`, rotation `r`) that moves with this part. Unnamed, so it adds
   * no anchor. kinematicColliders(world, obj) / dressSet turn the boxes into kinematic physics bodies that follow the
   * part (windmill sails, swinging gates), so moving pieces block a ball instead of being visual only.
   */
  collider(size: V3, p: V3, r?: V3): this {
    const o = new Object3D();
    o.userData.collider = [size[0], size[1], size[2]];
    applyTf(o, { p, r });
    this.extras.push(o);
    return this;
  }

  /** A standalone named mesh: not merged, keeps UVs, transform kept on the mesh. */
  mesh(name: string, geo: BufferGeometry, m: MeshStandardMaterial, t?: Tf): Mesh {
    const me = new Mesh(geo, m);
    me.name = name;
    applyTf(me, t);
    me.castShadow = !m.transparent;
    me.receiveShadow = !m.transparent;
    this.extras.push(me);
    return me;
  }

  build(parts: Record<string, Object3D>): Group {
    const by = new Map<MeshStandardMaterial, BufferGeometry[]>();
    for (const it of this.items) {
      const list = by.get(it.m);
      if (list) list.push(it.geo);
      else by.set(it.m, [it.geo]);
    }
    for (const [m, geos] of by) {
      const mesh = new Mesh(merge(geos, m.vertexColors), m);
      mesh.castShadow = !m.transparent;
      mesh.receiveShadow = !m.transparent;
      this.g.add(mesh);
      for (const g of geos) g.dispose();
    }
    for (const e of this.extras) {
      this.g.add(e);
      if (e.name) parts[e.name] = e;
    }
    for (const k of this.kids) this.g.add(k.build(parts));
    if (this.g.name) parts[this.g.name] = this.g;
    return this.g;
  }
}

/** Merge geometries into one indexed geometry with position + normal (+ color). */
export function merge(geos: BufferGeometry[], vc: boolean): BufferGeometry {
  let nv = 0;
  let ni = 0;
  for (const g of geos) {
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const c = g.getAttribute('position').count;
    nv += c;
    ni += g.index ? g.index.count : c;
  }
  const pos = new Float32Array(nv * 3);
  const nor = new Float32Array(nv * 3);
  const col = vc ? new Float32Array(nv * 3).fill(1) : null;
  const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let vo = 0;
  let io = 0;
  for (const g of geos) {
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const c = g.getAttribute('color');
    for (let i = 0; i < p.count; i++) {
      const o = (vo + i) * 3;
      pos[o] = p.getX(i);
      pos[o + 1] = p.getY(i);
      pos[o + 2] = p.getZ(i);
      nor[o] = n.getX(i);
      nor[o + 1] = n.getY(i);
      nor[o + 2] = n.getZ(i);
      if (col && c) {
        col[o] = c.getX(i);
        col[o + 1] = c.getY(i);
        col[o + 2] = c.getZ(i);
      }
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx[io + i] = g.index.getX(i) + vo;
    else for (let i = 0; i < p.count; i++) idx[io + i] = vo + i;
    io += g.index ? g.index.count : p.count;
    vo += p.count;
  }
  const out = new BufferGeometry();
  out.setAttribute('position', new BufferAttribute(pos, 3));
  out.setAttribute('normal', new BufferAttribute(nor, 3));
  if (col) out.setAttribute('color', new BufferAttribute(col, 3));
  out.setIndex(new BufferAttribute(idx, 1));
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

// ------------------------------------------------------------------ normals & paint

/**
 * Smooth normals across edges flatter than `deg`, hard edges elsewhere.
 * Returns a non-indexed geometry.
 */
export function crease(src: BufferGeometry, deg = 40): BufferGeometry {
  const g = src.index ? src.toNonIndexed() : src;
  if (g !== src) src.dispose();
  g.deleteAttribute('uv');
  const p = g.getAttribute('position');
  const n = p.count;
  const fn = new Float32Array(n);
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  for (let t = 0; t < n / 3; t++) {
    a.fromBufferAttribute(p, t * 3);
    b.fromBufferAttribute(p, t * 3 + 1);
    c.fromBufferAttribute(p, t * 3 + 2);
    c.sub(b);
    a.sub(b);
    c.cross(a);
    const l = c.length();
    if (l > 1e-12) c.multiplyScalar(1 / l);
    else c.set(0, 0, 0);
    fn[t * 3] = c.x;
    fn[t * 3 + 1] = c.y;
    fn[t * 3 + 2] = c.z;
  }
  const buckets = new Map<string, number[]>();
  const keys: string[] = new Array(n);
  for (let v = 0; v < n; v++) {
    const k = `${Math.round(p.getX(v) * 1e5)},${Math.round(p.getY(v) * 1e5)},${Math.round(p.getZ(v) * 1e5)}`;
    keys[v] = k;
    const list = buckets.get(k);
    if (list) list.push(Math.floor(v / 3));
    else buckets.set(k, [Math.floor(v / 3)]);
  }
  const cos = Math.cos((deg * PI) / 180);
  const out = new Float32Array(n * 3);
  for (let v = 0; v < n; v++) {
    const t = Math.floor(v / 3);
    const tx = fn[t * 3];
    const ty = fn[t * 3 + 1];
    const tz = fn[t * 3 + 2];
    let x = 0;
    let y = 0;
    let z = 0;
    for (const s of buckets.get(keys[v])!) {
      const sx = fn[s * 3];
      const sy = fn[s * 3 + 1];
      const sz = fn[s * 3 + 2];
      if (tx * sx + ty * sy + tz * sz >= cos) {
        x += sx;
        y += sy;
        z += sz;
      }
    }
    const l = Math.hypot(x, y, z);
    if (l < 1e-9) {
      out[v * 3] = tx;
      out[v * 3 + 1] = ty;
      out[v * 3 + 2] = tz;
    } else {
      out[v * 3] = x / l;
      out[v * 3 + 1] = y / l;
      out[v * 3 + 2] = z / l;
    }
  }
  g.setAttribute('normal', new BufferAttribute(out, 3));
  return g;
}

type PaintFn = (x: number, y: number, z: number) => ColorRepresentation;

/**
 * Write vertex colours from a position function. `perFace` colours each
 * triangle by its centroid for crisp pattern edges (geometry becomes non-indexed).
 */
export function paint(src: BufferGeometry, fn: PaintFn, perFace = false): BufferGeometry {
  const g = perFace && src.index ? src.toNonIndexed() : src;
  const p = g.getAttribute('position');
  const col = new Float32Array(p.count * 3);
  const c = new Color();
  if (perFace) {
    for (let t = 0; t < p.count; t += 3) {
      const x = (p.getX(t) + p.getX(t + 1) + p.getX(t + 2)) / 3;
      const y = (p.getY(t) + p.getY(t + 1) + p.getY(t + 2)) / 3;
      const z = (p.getZ(t) + p.getZ(t + 1) + p.getZ(t + 2)) / 3;
      c.set(fn(x, y, z));
      for (let k = 0; k < 3; k++) {
        col[(t + k) * 3] = c.r;
        col[(t + k) * 3 + 1] = c.g;
        col[(t + k) * 3 + 2] = c.b;
      }
    }
  } else {
    for (let i = 0; i < p.count; i++) {
      c.set(fn(p.getX(i), p.getY(i), p.getZ(i)));
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
    }
  }
  g.setAttribute('color', new BufferAttribute(col, 3));
  return g;
}

/** Linear blend of two hex colours. */
export function mix(a: ColorRepresentation, b: ColorRepresentation, t: number): Color {
  return new Color(a).lerp(new Color(b), Math.min(1, Math.max(0, t)));
}

// ------------------------------------------------------------------ primitives

/** Plain box without UVs (for tiny parts where bevels would be invisible). */
export function box(w: number, h: number, d: number): BufferGeometry {
  const g = new BoxGeometry(w, h, d);
  g.deleteAttribute('uv');
  return g;
}

/** Box with rounded edges and corners (radius r). Centered. */
export function rbox(w: number, h: number, d: number, r?: number): BufferGeometry {
  const R = Math.max(1e-4, Math.min(r ?? Math.min(w, h, d) * 0.18, Math.min(w, h, d) / 2 - 1e-4));
  const g = new BoxGeometry(1, 1, 1, 3, 3, 3);
  g.deleteAttribute('uv');
  const p = g.getAttribute('position');
  const n = g.getAttribute('normal');
  const hx = w / 2;
  const hy = h / 2;
  const hz = d / 2;
  const remap = (v: number, half: number) => (Math.abs(v) > 0.3 ? Math.sign(v) * half : Math.sign(v) * (half - R));
  const v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    const x = remap(p.getX(i), hx);
    const y = remap(p.getY(i), hy);
    const z = remap(p.getZ(i), hz);
    const cx = Math.max(-(hx - R), Math.min(hx - R, x));
    const cy = Math.max(-(hy - R), Math.min(hy - R, y));
    const cz = Math.max(-(hz - R), Math.min(hz - R, z));
    v.set(x - cx, y - cy, z - cz).normalize();
    p.setXYZ(i, cx + v.x * R, cy + v.y * R, cz + v.z * R);
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

/** Lathe around +Y from [radius, y] pairs (counter-clockwise outline for solids). */
export function lathe(pts: [number, number][], seg = 24, deg = 50, phiStart = 0, phiLength = TAU): BufferGeometry {
  const g = new LatheGeometry(
    pts.map(([r, y]) => new Vector2(Math.max(r, 0), y)),
    seg,
    phiStart,
    phiLength,
  );
  return deg > 0 ? crease(g, deg) : g;
}

/** Cylinder (or cone frustum) between two points. */
export function rod(a: V3, b: V3, ra: number, rb = ra, seg = 8): BufferGeometry {
  const A = new Vector3(...a);
  const B = new Vector3(...b);
  const dir = B.clone().sub(A);
  const len = dir.length();
  const g = new CylinderGeometry(rb, ra, len, seg, 1);
  g.deleteAttribute('uv');
  g.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), dir.normalize()));
  g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
  return g;
}

/** Tube along a smooth curve through points. */
export function tube(pts: V3[], radius: number, seg = 24, radial = 8, closed = false): BufferGeometry {
  const curve = new CatmullRomCurve3(
    pts.map((p) => new Vector3(...p)),
    closed,
  );
  const g = new TubeGeometry(curve, seg, radius, radial, closed);
  g.deleteAttribute('uv');
  return g;
}

/** Extrude a shape along Z (centered on z=0) with a soft bevel. */
export function ext(shape: Shape, depth: number, bevel = 0.004, bevelSegs = 2, curveSegs = 10, deg = 40): BufferGeometry {
  const g = new ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: bevelSegs,
    curveSegments: curveSegs,
  });
  g.translate(0, 0, -depth / 2);
  return crease(g, deg);
}

export function polyShape(pts: [number, number][]): Shape {
  const s = new Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
  s.closePath();
  return s;
}

export function rrectShape(w: number, h: number, r: number, cx = 0, cy = 0): Shape {
  const s = new Shape();
  const x = cx - w / 2;
  const y = cy - h / 2;
  r = Math.min(r, w / 2, h / 2);
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

export function starShape(R: number, r: number, n = 5): Shape {
  const pts: [number, number][] = [];
  for (let i = 0; i < n * 2; i++) {
    const a = PI / 2 + (i * PI) / n;
    const rad = i % 2 === 0 ? R : r;
    pts.push([Math.cos(a) * rad, Math.sin(a) * rad]);
  }
  return polyShape(pts);
}

/** Heart with its bottom tip at (0, 0), height ~ s. */
export function heartShape(s: number): Shape {
  const h = new Shape();
  h.moveTo(0, 0);
  h.bezierCurveTo(-0.15 * s, 0.18 * s, -0.55 * s, 0.42 * s, -0.52 * s, 0.7 * s);
  h.bezierCurveTo(-0.5 * s, 0.95 * s, -0.18 * s, 1.08 * s, 0, 0.82 * s);
  h.bezierCurveTo(0.18 * s, 1.08 * s, 0.5 * s, 0.95 * s, 0.52 * s, 0.7 * s);
  h.bezierCurveTo(0.55 * s, 0.42 * s, 0.15 * s, 0.18 * s, 0, 0);
  return h;
}

/**
 * A curved petal / leaf / blade strip. Base at the origin, grows along +Y,
 * width along X, concave side towards -Z; `curl` bends the tip towards +Z.
 * Optional base/tip colours add vertex colours.
 */
export function petal(
  len: number,
  wid: number,
  opts: { cup?: number; curl?: number; tipPow?: number; segU?: number; segV?: number; base?: ColorRepresentation; tip?: ColorRepresentation; round?: number } = {},
): BufferGeometry {
  const { cup = 0.4, curl = 0, tipPow = 0.75, segU = 6, segV = 4, round = 0 } = opts;
  const verts: number[] = [];
  const cols: number[] = [];
  const index: number[] = [];
  const cb = new Color(opts.base ?? 0xffffff);
  const ct = new Color(opts.tip ?? opts.base ?? 0xffffff);
  const c = new Color();
  for (let i = 0; i <= segU; i++) {
    const u = i / segU;
    // width profile: narrow at the base, widest past the middle, pointed (or round) tip
    const pointed = Math.pow(Math.max(0, Math.sin(PI * Math.pow(u, tipPow))), 0.8);
    // rounded: grows from the base, then a semicircular tip
    const k = 0.45;
    const rounded = u < k ? Math.pow(Math.sin((PI / 2) * (u / k)), 0.6) : Math.sqrt(Math.max(0, 1 - ((u - k) / (1 - k)) ** 2));
    const w = wid * (pointed * (1 - round) + rounded * round);
    const a = curl * u;
    for (let j = 0; j <= segV; j++) {
      const v = (j / segV) * 2 - 1;
      const x = (v * w) / 2;
      const y0 = len * u;
      const z0 = -cup * v * v * (w / 2);
      const y = y0 * Math.cos(a) - z0 * Math.sin(a);
      const z = y0 * Math.sin(a) * 0.9 + z0 * Math.cos(a);
      verts.push(x, y, z);
      c.copy(cb).lerp(ct, u);
      cols.push(c.r, c.g, c.b);
    }
  }
  const row = segV + 1;
  for (let i = 0; i < segU; i++)
    for (let j = 0; j < segV; j++) {
      const a = i * row + j;
      index.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(verts), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(cols), 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Rotate a geometry: tilt about X, then spin about Y, then translate. */
export function around(g: BufferGeometry, tilt: number, spin: number, p: V3 = [0, 0, 0], roll = 0): BufferGeometry {
  if (roll) g.applyMatrix4(new Matrix4().makeRotationZ(roll));
  g.applyMatrix4(new Matrix4().makeRotationX(tilt));
  g.applyMatrix4(new Matrix4().makeRotationY(spin));
  g.translate(p[0], p[1], p[2]);
  return g;
}

/** Small deterministic PRNG. */
export function rng(seed: number): () => number {
  let s = Math.abs(Math.floor(seed)) % 2147483646 || 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** Deterministic 3D hash noise in [0, 1). */
export function hash3(x: number, y: number, z: number, seed = 0): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + seed * 19.19) * 43758.5453;
  return s - Math.floor(s);
}

/** Smooth-ish value noise built on hash3 (for rocks, foliage, marbling). */
export function noise3(x: number, y: number, z: number, seed = 0): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const xf_ = x - xi;
  const yf = y - yi;
  const zf = z - zi;
  const u = xf_ * xf_ * (3 - 2 * xf_);
  const v = yf * yf * (3 - 2 * yf);
  const w = zf * zf * (3 - 2 * zf);
  const h = (a: number, b: number, c: number) => hash3(xi + a, yi + b, zi + c, seed);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  return l(
    l(l(h(0, 0, 0), h(1, 0, 0), u), l(h(0, 1, 0), h(1, 1, 0), u), v),
    l(l(h(0, 0, 1), h(1, 0, 1), u), l(h(0, 1, 1), h(1, 1, 1), u), v),
    w,
  );
}
