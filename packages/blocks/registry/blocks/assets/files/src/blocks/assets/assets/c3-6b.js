/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  LinearFilter,
  Group,
  Mesh,
  MeshStandardMaterial,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace
} from "@iwsdk/core";
import { aim, basis, gripRot } from "../builder.js";
import { lathe, merge, polyShape, rbox, rod, TAU } from "../core.js";
import { cbox, cyl, disc, ellipsoid, extrude, faceted, roundShape, sphere, surface, sweep, torus } from "../geo.js";
import { M, tint } from "../look.js";
import { cloth } from "../parts/cloth.js";
import { button, dial, labelPlate, lamp, lever, screenFace } from "../parts/controls.js";
import { hull } from "../parts/hull.js";
import { wheel } from "../parts/mech.js";
import { rope } from "../parts/rope.js";
const PI = Math.PI;
const lerp = (a, b, t) => a + (b - a) * t;
const frac = (x) => (x % 1 + 1) % 1;
const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
function pathLen(pts, closed) {
  const P = closed ? [...pts, pts[0]] : pts;
  let L = 0;
  for (let i = 1; i < P.length; i++) L += dist(P[i - 1], P[i]);
  return L;
}
function pathAt(pts, t, closed) {
  const P = closed ? [...pts, pts[0]] : pts;
  const lens = [0];
  for (let i2 = 1; i2 < P.length; i2++) lens.push(lens[i2 - 1] + dist(P[i2 - 1], P[i2]));
  const L = lens[lens.length - 1];
  const s = (closed ? frac(t) : Math.min(1, Math.max(0, t))) * L;
  let i = 1;
  while (i < P.length - 1 && lens[i] < s) i++;
  const k = (s - lens[i - 1]) / Math.max(1e-9, lens[i] - lens[i - 1]);
  const a = P[i - 1];
  const c = P[i];
  const dl = dist(a, c) || 1;
  return { p: [lerp(a[0], c[0], k), lerp(a[1], c[1], k), lerp(a[2], c[2], k)], dir: [(c[0] - a[0]) / dl, (c[1] - a[1]) / dl, (c[2] - a[2]) / dl] };
}
function beltStrip(pts, w, closed, pitch, out = [0, 1, 0], side) {
  const P = closed ? [...pts, pts[0]] : pts;
  const n = P.length;
  const L = pathLen(pts, closed);
  const reps = Math.max(1, Math.round(L / pitch));
  const pos = new Float32Array(n * 6);
  const uv = new Float32Array(n * 4);
  let acc = 0;
  for (let i = 0; i < n; i++) {
    if (i > 0) acc += dist(P[i - 1], P[i]);
    let s;
    if (side) s = side(i % pts.length);
    else {
      const a = closed ? P[(i - 1 + n - 1) % (n - 1)] : P[Math.max(0, i - 1)];
      const c = closed ? P[(i + 1) % (n - 1)] : P[Math.min(n - 1, i + 1)];
      const tx = c[0] - a[0];
      const tz = c[2] - a[2];
      const l = Math.hypot(tx, tz) || 1;
      s = [-tz / l, 0, tx / l];
    }
    for (let k = 0; k < 2; k++) {
      const sg = k === 0 ? -1 : 1;
      const o = (i * 2 + k) * 3;
      pos[o] = P[i][0] + s[0] * sg * w * 0.5;
      pos[o + 1] = P[i][1] + s[1] * sg * w * 0.5;
      pos[o + 2] = P[i][2] + s[2] * sg * w * 0.5;
      uv[(i * 2 + k) * 2] = k;
      uv[(i * 2 + k) * 2 + 1] = acc / L * reps;
    }
  }
  const idx = [];
  for (let i = 0; i < n - 1; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(pos, 3));
  g.setAttribute("uv", new BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const nn = g.getAttribute("normal");
  if (nn.getX(0) * out[0] + nn.getY(0) * out[1] + nn.getZ(0) * out[2] < 0) {
    for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    g.setIndex(idx);
    g.computeVertexNormals();
  }
  return { geo: g, reps };
}
const BELT_MATS = /* @__PURE__ */ new Map();
function beltMat(kind) {
  let m = BELT_MATS.get(kind);
  if (m) return m;
  const W = 32;
  const H = 32;
  const data = new Uint8Array(W * H * 4);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const u = (i + 0.5) / W;
      const v = (j + 0.5) / H;
      let c;
      if (kind === "rubber") {
        const ch = frac(v + Math.abs(u - 0.5) * 0.7);
        const edge = u < 0.05 || u > 0.95;
        c = edge ? [0.16, 0.16, 0.17] : ch < 0.2 ? [0.52, 0.53, 0.56] : ch < 0.26 ? [0.14, 0.14, 0.15] : [0.25, 0.25, 0.26];
      } else {
        const cr = frac(v + 0.22 * (1 - Math.pow((u - 0.5) * 2, 2)));
        const edge = u < 0.06 || u > 0.94;
        c = edge ? [0.45, 0.47, 0.5] : cr < 0.08 ? [0.22, 0.23, 0.25] : [0.82, 0.84, 0.87];
      }
      const o = (j * W + i) * 4;
      data[o] = Math.round(c[0] * 255);
      data[o + 1] = Math.round(c[1] * 255);
      data[o + 2] = Math.round(c[2] * 255);
      data[o + 3] = 255;
    }
  const t = new DataTexture(data, W, H, RGBAFormat);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearFilter;
  t.needsUpdate = true;
  m = new MeshStandardMaterial({ color: 16777215, map: t, roughness: kind === "sushi" ? 0.35 : 0.85, metalness: kind === "sushi" ? 0.5 : 0 });
  BELT_MATS.set(kind, m);
  return m;
}
const OWN_BELT = /* @__PURE__ */ new WeakMap();
function setBeltScroll(obj, v) {
  const m = obj.getObjectByName("belt");
  if (!m || !m.isMesh) return;
  let mat = OWN_BELT.get(m);
  if (!mat) {
    const src = m.material;
    mat = src.clone();
    if (src.map) {
      mat.map = src.map.clone();
      mat.map.needsUpdate = true;
    }
    m.material = mat;
    OWN_BELT.set(m, mat);
  }
  if (mat.map) mat.map.offset.y = -frac(v) * (m.userData.beltRepeats ?? 1);
}
const SUSHI = { len: 3.6, wid: 1.5, h: 0.92, belt: 0.2 };
function stadium(halfLen, r, y, n = 14) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const a = -PI / 2 + i / n * PI;
    out.push([halfLen + r * Math.cos(a), y, r * Math.sin(a)]);
  }
  for (let i = 0; i <= n; i++) {
    const a = PI / 2 + i / n * PI;
    out.push([-halfLen + r * Math.cos(a), y, r * Math.sin(a)]);
  }
  return out;
}
const sushiR = () => SUSHI.wid / 2 - 0.25;
const sushiHalf = () => SUSHI.len / 2 - 0.25 - sushiR();
const sushiPath = () => stadium(sushiHalf(), sushiR(), SUSHI.h);
function placeSushiPlates(obj, v) {
  const path = sushiPath();
  for (let i = 0; i < 8; i++) {
    const p = obj.getObjectByName(`plate${i}`);
    if (!p) continue;
    const { p: q } = pathAt(path, i / 8 + v, true);
    p.position.set(q[0], q[1], q[2]);
  }
}
const DIMMED = /* @__PURE__ */ new WeakMap();
const UNDIMMED = /* @__PURE__ */ new WeakMap();
function setStatus(obj, on) {
  const g = obj.getObjectByName("lampOn");
  const r = obj.getObjectByName("lampOff");
  if (g) g.visible = on;
  if (r) r.visible = !on;
  obj.getObjectByName("stopButton")?.traverse((o) => {
    const m = o;
    if (!m.isMesh || Array.isArray(m.material)) return;
    const cur = m.material;
    if (on) {
      if (UNDIMMED.has(cur)) return;
      let d = DIMMED.get(cur);
      if (!d) {
        d = cur.clone();
        d.emissiveIntensity = 0;
        d.color.multiplyScalar(0.55);
        DIMMED.set(cur, d);
        UNDIMMED.set(d, cur);
      }
      m.material = d;
    } else {
      const base = UNDIMMED.get(cur);
      if (base) m.material = base;
    }
  });
}
function stackLight(b, at, r = 0.034, post = "metal.dark") {
  const h = r * 1.5;
  b.add(cyl(r * 0.45, 0.08, 10), post, { p: at });
  b.add(cyl(r * 1.1, 0.02, 16), "plastic.dark", { p: [at[0], at[1] + 0.08, at[2]] });
  const y0 = at[1] + 0.1;
  b.add(cyl(r, h, 16), M(5905948, "gloss"), { p: [at[0], y0, at[2]] });
  b.add(cyl(r, h, 16), M(1985062, "gloss"), { p: [at[0], y0 + h + 6e-3, at[2]] });
  b.add(cyl(r * 1.02, 6e-3, 16), "plastic.dark", { p: [at[0], y0 + h, at[2]] });
  b.add(cyl(r * 1.05, 0.016, 16, r * 0.75), "plastic.dark", { p: [at[0], y0 + 2 * h + 6e-3, at[2]] });
  b.part("lampOff", { p: [at[0], y0, at[2]] }).add(cyl(r * 1.04, h + 2e-3, 16), "glow.bad", { p: [0, -1e-3, 0] });
  b.part("lampOn", { p: [at[0], y0 + h + 6e-3, at[2]] }).add(cyl(r * 1.04, h + 2e-3, 16), "glow.ok", { p: [0, -1e-3, 0] });
}
function cannonModel(b, o) {
  const s = o.s ?? 1;
  const seg = o.lite ? 8 : 20;
  const cheek = roundShape([[-0.42, 0], [0.42, 0], [0.42, 0.2], [0.2, 0.22], [0.16, 0.34], [-0.1, 0.4], [-0.26, 0.3], [-0.42, 0.3]].map(([x, y]) => [x * s, y * s]), 0.02 * s, 2);
  for (const sx of [-1, 1]) {
    if (o.lite) b.add(rbox(0.07 * s, 0.3 * s, 0.84 * s, 0.015 * s), o.wood, { p: [sx * 0.17 * s, 0.22 * s, 0] });
    else b.add(extrude(cheek, 0.07 * s, { bevel: 8e-3 * s }), o.wood, { p: [sx * 0.17 * s, 0.07 * s, 0], r: [0, -PI / 2, 0] });
  }
  b.add(rbox(0.3 * s, 0.07 * s, 0.84 * s, 0.015 * s), o.wood, { p: [0, 0.1 * s, 0] });
  for (const z of [-0.3, 0.3]) {
    b.add(rod([-0.27 * s, 0.075 * s, z * s], [0.27 * s, 0.075 * s, z * s], 0.022 * s, 0.022 * s, 8), o.iron);
    for (const sx of [-1, 1]) b.add(cyl(0.075 * s, 0.05 * s, o.lite ? 8 : 14).rotateZ(PI / 2), o.wood, { p: [sx * 0.25 * s + sx * 0.025 * s, 0.075 * s, z * s] });
  }
  const barrel = b.part(o.name ?? "barrel", { p: [0, 0.42 * s, -0.02 * s] });
  const prof = [[0, -0.6], [0.05, -0.6], [0.07, -0.57], [0.05, -0.53], [0.15, -0.5], [0.165, -0.46], [0.15, -0.42], [0.145, -0.1], [0.155, -0.08], [0.13, -0.05], [0.115, 0.55], [0.13, 0.57], [0.12, 0.6], [0.14, 0.7], [0.135, 0.74], [0.07, 0.74], [0.07, 0.5], [0, 0.5]];
  barrel.add(lathe(prof.map(([r, y]) => [r * s, y * s]), seg, 40).rotateX(PI / 2), o.iron);
  barrel.add(rod([-0.2 * s, 0, 0], [0.2 * s, 0, 0], 0.035 * s, 0.035 * s, 10), o.iron);
  if (o.brass) barrel.add(torus(0.152 * s, 0.012 * s, 6, 22), o.brass, { p: [0, 0, -0.44 * s] });
  barrel.add(disc(0.07 * s, 16).rotateX(PI / 2), "ink", { p: [0, 0, 0.66 * s] });
  barrel.mark(o.muzzle ?? "muzzle", [0, 0, 0.745 * s]);
}
function axle(b, z, r, track, look, rim, name, width = r * 0.6, dual = false) {
  for (const sx of [-1, 1]) {
    const w = b.part(`${name}${sx > 0 ? "L" : "R"}`, { p: [sx * track * 0.5, r, z] });
    carWheel(w, { r, width, style: "car", look, rim, name: `${name}${sx > 0 ? "L" : "R"}Tyre`, at: [0, 0, 0] });
    if (dual) carWheel(w, { r, width, style: "car", look, rim, name: `${name}${sx > 0 ? "L" : "R"}Inner`, at: [-sx * width * 1.05, 0, 0] });
  }
}
function plateXZ(pts, t, radius = 0.02) {
  return extrude(roundShape(pts.map(([x, z]) => [x, -z]), radius, 3), t, { bevel: Math.min(t * 0.3, 0.01), bevelSegs: 1 }).rotateX(-PI / 2);
}
function latticeMast(b, a, y0, y1, look, r = 0.05) {
  const h = a;
  const n = Math.max(1, Math.round((y1 - y0) / h));
  const dy = (y1 - y0) / n;
  const c = [[-a / 2, -a / 2], [a / 2, -a / 2], [a / 2, a / 2], [-a / 2, a / 2]];
  for (const [x, z] of c) b.add(rbox(r * 2.2, y1 - y0, r * 2.2, r * 0.4), look, { p: [x, (y0 + y1) / 2, z] });
  for (let i = 0; i <= n; i++) {
    const y = y0 + i * dy;
    for (let k = 0; k < 4; k++) {
      const [x0, z0] = c[k];
      const [x1, z1] = c[(k + 1) % 4];
      b.add(rod([x0, y, z0], [x1, y, z1], r * 0.6, r * 0.6, 6), look);
      if (i < n) {
        const flip = (i + k) % 2 === 0;
        b.add(rod([x0, flip ? y : y + dy, z0], [x1, flip ? y + dy : y, z1], r * 0.5, r * 0.5, 6), look);
      }
    }
  }
}
function latticeJib(b, w, h, z0, z1, look, r = 0.045, taper = 0) {
  const n = Math.max(1, Math.round(Math.abs(z1 - z0) / (h * 1.1)));
  const hh = (z) => h * (1 - taper * Math.abs((z - z0) / (z1 - z0)));
  const pts = (z) => [[-w / 2, 0, z], [w / 2, 0, z], [0, hh(z), z]];
  const A = pts(z0);
  const Z = pts(z1);
  for (let k = 0; k < 3; k++) b.add(rod(A[k], Z[k], r, r, 6), look);
  for (let i = 0; i <= n; i++) {
    const z = lerp(z0, z1, i / n);
    const p = pts(z);
    b.add(rod(p[0], p[1], r * 0.6, r * 0.6, 5), look);
    if (i < n) {
      const q = pts(lerp(z0, z1, (i + 1) / n));
      const even = i % 2 === 0;
      b.add(rod(even ? p[0] : q[0], even ? q[2] : p[2], r * 0.55, r * 0.55, 5), look);
      b.add(rod(even ? p[1] : q[1], even ? q[2] : p[2], r * 0.55, r * 0.55, 5), look);
      b.add(rod(even ? p[0] : q[0], even ? q[1] : p[1], r * 0.5, r * 0.5, 5), look);
    }
  }
}
const CHARRED = /* @__PURE__ */ new WeakMap();
const UNCHARRED = /* @__PURE__ */ new WeakMap();
function charObject(root, on) {
  root.traverse((o) => {
    const m = o;
    if (!m.isMesh || Array.isArray(m.material)) return;
    const cur = m.material;
    if (on) {
      if (UNCHARRED.has(cur)) return;
      let ch = CHARRED.get(cur);
      if (!ch) {
        ch = cur.clone();
        ch.color.multiplyScalar(0.38);
        if (ch.emissive) ch.emissive.multiplyScalar(0.25);
        ch.roughness = Math.min(1, ch.roughness + 0.3);
        CHARRED.set(cur, ch);
        UNCHARRED.set(ch, cur);
      }
      m.material = ch;
    } else {
      const base = UNCHARRED.get(cur);
      if (base) m.material = base;
    }
  });
}
const WASHED = /* @__PURE__ */ new WeakMap();
const UNWASHED = /* @__PURE__ */ new WeakMap();
function redWash(root, on) {
  root.traverse((o) => {
    const m = o;
    if (!m.isMesh || !m.name.startsWith("wash") || Array.isArray(m.material)) return;
    const cur = m.material;
    if (on) {
      if (UNWASHED.has(cur)) return;
      let w = WASHED.get(cur);
      if (!w) {
        w = cur.clone();
        w.color.lerp(new cur.color.constructor(13774880), 0.55);
        w.emissive.setHex(5900294);
        w.emissiveIntensity = 1;
        WASHED.set(cur, w);
        UNWASHED.set(w, cur);
      }
      m.material = w;
    } else {
      const base = UNWASHED.get(cur);
      if (base) m.material = base;
    }
  });
}
function sectorGeo(r, a0, a1, n) {
  const pos = [0, 0, 0];
  for (let i = 0; i <= n; i++) {
    const a = lerp(a0, a1, i / n);
    pos.push(Math.cos(a) * r, Math.sin(a) * r, 0);
  }
  const idx = [];
  for (let i = 1; i <= n; i++) idx.push(0, i, i + 1);
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
const CRT = /* @__PURE__ */ new Map();
function crtMat(kind) {
  let m = CRT.get(kind);
  if (m) return m;
  const spec = { screen: [805404, 2071621, 1], trail: [1735226, 3129178, 0.9], line: [13303768, 10354616, 2.2], alarm: [13110284, 16713222, 0.9], redTrail: [9050640, 14168092, 1] }[kind];
  m = new MeshStandardMaterial({ color: spec[0], emissive: spec[1], emissiveIntensity: spec[2], roughness: 0.25, metalness: 0 });
  if (kind === "trail" || kind === "redTrail") {
    m.transparent = true;
    m.opacity = 0.7;
    m.depthWrite = false;
  }
  CRT.set(kind, m);
  return m;
}
function husky(b, o) {
  const f = (g) => faceted(g);
  const { coat, saddle, light, harness } = o;
  const body = b;
  b.add(f(ellipsoid(0.17, 0.17, 0.35, 10, 7)), coat, { p: [0, 0.49, -0.02] });
  b.add(f(ellipsoid(0.15, 0.085, 0.29, 9, 5)), saddle, { p: [0, 0.585, -0.06] });
  b.add(f(ellipsoid(0.13, 0.09, 0.27, 9, 5)), light, { p: [0, 0.4, 0] });
  b.add(f(ellipsoid(0.14, 0.16, 0.12, 9, 5)), light, { p: [0, 0.49, 0.25] });
  const hd = b.at({ p: [0, 0.6, 0.26], r: [o.head ?? 0, 0, 0] }).at({ p: [0, -0.6, -0.26] });
  b.add(f(rod([0, 0.55, 0.22], [0, 0.69, 0.38], 0.11, 0.08, 8)), coat);
  b = hd;
  b.add(f(ellipsoid(0.095, 0.088, 0.1, 8, 6)), coat, { p: [0, 0.73, 0.42] });
  b.add(f(ellipsoid(0.07, 0.055, 0.06, 8, 5)), light, { p: [0, 0.705, 0.475] });
  b.add(f(rod([0, 0.7, 0.48], [0, 0.682, 0.585], 0.042, 0.027, 7)), light);
  b.add(f(sphere(0.017, 6, 4)), "ink", { p: [0, 0.688, 0.592] });
  for (const sx of [-1, 1]) {
    b.add(f(sphere(0.012, 5, 4)), "ink", { p: [sx * 0.036, 0.742, 0.5] });
    b.add(f(cyl(0.038, 0.095, 4, 2e-3)), coat, { p: [sx * 0.05, 0.795, 0.4], r: [-0.15, PI / 4, -sx * 0.28] });
    b.add(f(cyl(0.022, 0.07, 4, 1e-3)), light, { p: [sx * 0.05, 0.8, 0.408], r: [-0.15, PI / 4, -sx * 0.28] });
  }
  b = body;
  const st = o.stride ?? 0;
  for (const [z, back] of [[0.2, false], [-0.24, true]]) {
    for (const sx of [-1, 1]) {
      const x = sx * 0.085;
      const sw = st * 0.1 * sx * (back ? -1 : 1);
      const knee = back ? [x, 0.26, z - 0.07 + sw * 0.5] : [x, 0.25, z + 0.01 + sw * 0.5];
      const foot = [x, 0.03 + Math.max(0, sw) * 0.25, z + sw];
      b.add(f(rod([x, 0.47, z], knee, back ? 0.07 : 0.058, 0.042, 7)), coat);
      b.add(f(rod(knee, foot, 0.04, 0.033, 6)), light);
      b.add(f(ellipsoid(0.04, 0.028, 0.052, 6, 4)), light, { p: [foot[0], foot[1] - 4e-3, foot[2] + 0.02] });
    }
  }
  b.add(f(sweep([[0, 0.55, -0.34], [0, 0.7, -0.46], [0, 0.79, -0.37], [0, 0.73, -0.26]], (t) => 0.06 + 0.02 * Math.sin(t * PI) - 0.02 * t, { seg: 8, radial: 6, caps: "round" })), coat);
  b.add(f(sphere(0.045, 6, 4)), light, { p: [0, 0.73, -0.27] });
  b.add(torus(0.16, 0.018, 5, 16), harness, { p: [0, 0.52, 0.2], r: [0.5, 0, 0] });
  b.add(torus(0.172, 0.018, 5, 16), harness, { p: [0, 0.49, 0.04] });
  b.add(sweep([[0, 0.672, 0.16], [0, 0.68, -0.1], [0, 0.64, -0.33]], () => [0.03, 8e-3], { seg: 8, radial: 4, caps: true, up: [0, 1, 0] }), harness);
  b.add(torus(0.02, 5e-3, 4, 10), "metal.steel", { p: [0, 0.62, -0.37], r: [0, PI / 2, 0] });
  return [0, 0.62, -0.38];
}
function xcyl(r, h, seg = 16) {
  return cyl(r, h, seg).translate(0, -h / 2, 0).rotateZ(PI / 2);
}
function hazardStripes(w, h, n) {
  const out = [];
  const span = w + h;
  const bw = span / (2 * n);
  const clip = (poly, keep, cut) => {
    const r = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      if (keep(a)) r.push(a);
      if (keep(a) !== keep(b)) r.push(cut(a, b));
    }
    return r;
  };
  const atX = (x) => (a, b) => [x, a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0])];
  const atY = (y) => (a, b) => [a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]), y];
  for (let i = 0; i < n; i++) {
    const c0 = -span / 2 + (2 * i + 0.5) * bw;
    let poly = [[c0 + h, -h], [c0 + bw + h, -h], [c0 + bw - h, h], [c0 - h, h]];
    poly = clip(poly, (p) => p[0] >= -w / 2, atX(-w / 2));
    poly = clip(poly, (p) => p[0] <= w / 2, atX(w / 2));
    poly = clip(poly, (p) => p[1] >= -h / 2, atY(-h / 2));
    poly = clip(poly, (p) => p[1] <= h / 2, atY(h / 2));
    if (poly.length < 3) continue;
    out.push(extrude(roundShape(poly, 2e-3, 1), 6e-3, { bevel: 1e-3, bevelSegs: 1 }));
  }
  return out;
}
function carWheel(b, o) {
  const w = b.part(o.name ?? "wheel", { p: o.at ?? [0, 0, 0] });
  const r = o.r;
  const width = o.width ?? r * 0.35;
  const car = (o.style ?? "car") === "car";
  const rim = o.rim ?? "metal.steel";
  const hw = width / 2;
  const tyre = lathe([[r * 0.62, -hw * 0.9], [r * 0.9, -hw], [r * 0.98, -hw * 0.82], [r, -hw * 0.4], [r, hw * 0.4], [r * 0.98, hw * 0.82], [r * 0.9, hw], [r * 0.62, hw * 0.9], [r * 0.6, 0], [r * 0.62, -hw * 0.9]], car ? 28 : 18, 35);
  w.add(tyre.rotateZ(PI / 2), o.look);
  const rimDisc = lathe([[0, -hw * 0.55], [r * 0.6, -hw * 0.55], [r * 0.64, -hw * 0.3], [r * 0.64, hw * 0.3], [r * 0.6, hw * 0.55], [0, hw * 0.55]], 20, 40);
  w.add(rimDisc.rotateZ(PI / 2), rim);
  if (car) {
    const n = o.spokes ?? 5;
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU;
      w.add(rbox(width * 0.18, r * 0.36, r * 0.12, r * 0.04), "metal.dark", { p: [hw * 0.56, Math.cos(a) * r * 0.36, Math.sin(a) * r * 0.36], r: [a, 0, 0] });
    }
    w.add(cyl(r * 0.16, width * 0.12, 12).rotateZ(-PI / 2), rim, { p: [hw * 0.55, 0, 0] });
  }
  return w;
}
function wreckSea(root) {
  const white = (g) => {
    const n = g.getAttribute("position").count;
    g.setAttribute("color", new BufferAttribute(new Float32Array(n * 3).fill(1), 3));
    return g;
  };
  const sea = new Group();
  sea.name = "sea";
  const deep = 2.9;
  sea.add(new Mesh(white(cyl(1, deep, 40).scale(6.2, 1, 11.5).translate(0, -deep, 0.4)), M("water.sea")));
  const foam = merge([torus(1, 0.05, 4, 40).rotateX(PI / 2).scale(3.1, 1, 8.6).translate(-0.3, 0.01, 0.3), torus(1, 0.035, 4, 40).rotateX(PI / 2).scale(3.9, 1, 9.6).translate(-0.4, 0.01, 0.3)], false);
  sea.add(new Mesh(white(foam), M("paint.white")));
  const junk = [];
  const spots = [[-4.4, 3.5, 0.4], [4.1, -2, 1.9], [-3.6, -6.8, 2.6], [3.4, 6.9, 0.9], [-4.8, -1.5, 1.2], [1.2, -8.9, 0.2]];
  spots.forEach(([x, z, a], i) => {
    if (i % 3 === 2) junk.push(lathe([[0, 0], [0.24, 0], [0.29, 0.2], [0.3, 0.4], [0.29, 0.6], [0.24, 0.8], [0, 0.8]], 10, 40).rotateZ(PI / 2).rotateY(a).translate(x, 0.12, z));
    else junk.push(rbox(1.4 + 0.3 * i, 0.08, 0.22, 0.02).rotateY(a).translate(x, 0.02, z));
  });
  sea.add(new Mesh(white(merge(junk, false)), M("wood.mid")));
  root.add(sea);
  return sea;
}
function shutterGeo(sx, n, p, w) {
  const pts = [[0, 0]];
  for (let k = 0; k < n; k++) {
    const y0 = k * p;
    pts.push([0.012, y0 + 4e-3], [0.026, y0 + 0.016], [0.03, y0 + p * 0.5], [0.026, y0 + p - 0.016], [0.012, y0 + p - 4e-3]);
  }
  pts.push([0, n * p]);
  const g = extrude(polyShape(pts.map(([x, y]) => [x * sx, y])), w, { bevel: 0, deg: 50 });
  return g;
}
const lib36b = {
  conveyorBelt: {
    desc: 'Conveyor belt: 3 m straight (0.6 m rubber belt with chevron cleats, rollers, steel frame, motor, stop button and status lamp), 90-degree curve, or a 3.6 m sushi loop counter with moving plates. Animate with setAssetState(obj, "scroll", (t * speed / beltLength) % 1) (obj.getObjectByName("belt").userData.beltLength). Anchors entry / exit / path (+Z = travel), path0..N along the belt',
    category: "vehicles",
    tags: ["conveyor", "belt", "factory", "assembly line", "sushi", "kaiten", "production", "robot"],
    variants: ["straight", "curved", "sushi"],
    slots: { frame: "metal.brushed", legs: "metal.steel", accent: "paint.accent", motor: "paint.secondary", counter: "wood.light", cabinet: "paint.white", plinth: "paint.dark" },
    anchors: ["entry", "exit", "path", "surface"],
    budget: "large",
    states: {
      scroll: {
        desc: "belt phase 0..1 (fraction of the belt length travelled)",
        default: 0,
        range: [0, 1],
        apply: (obj, v, api) => {
          setBeltScroll(obj, Number(v));
          if (api.variant === "sushi") placeSushiPlates(obj, Number(v));
        }
      },
      running: { desc: "stack light green (true) / red (false); the stop button cap glows when stopped", default: true, apply: (obj, v) => setStatus(obj, !!v) }
    },
    gallery: { curved: { variant: "curved" }, sushi: { variant: "sushi", state: { scroll: 0.3 } }, stopped: { state: { running: false, scroll: 0.5 } } },
    build(c) {
      const b = c.b;
      const frame = c.m("frame");
      const legs = c.m("legs");
      const accent = c.m("accent");
      if (c.variant === "sushi") {
        const { len, wid, h } = SUSHI;
        const r0 = sushiR();
        const half2 = sushiHalf();
        const path = sushiPath();
        const top = h - 0.03;
        const counter = c.m("counter");
        const kick = h * 0.15;
        b.add(rbox(len, 0.05, wid, 0.022), counter, { p: [0, top - 0.025, 0] });
        b.add(rbox(len - 0.04, top - 0.05 - kick, wid - 0.04, 0.025), c.m("cabinet"), { p: [0, kick + (top - 0.05 - kick) / 2, 0] });
        b.add(rbox(len - 0.14, kick, wid - 0.14, 0.015), c.m("plinth"), { p: [0, kick / 2, 0] });
        b.add(rbox(len + 0.012, 0.022, wid + 0.012, 0.01), "metal.chrome", { p: [0, top - 0.06, 0] });
        for (const sz of [-1, 1]) b.add(rbox(len - 0.1, 0.035, 0.012, 5e-3), accent, { p: [0, kick + 0.1, sz * (wid / 2 - 0.02 + 5e-3)] });
        for (const sx of [-1, 1]) b.add(rbox(0.012, 0.035, wid - 0.1, 5e-3), accent, { p: [sx * (len / 2 - 0.02 + 5e-3), kick + 0.1, 0] });
        b.add(sweep(stadium(half2, r0, top + 6e-3), () => [SUSHI.belt * 0.6, 8e-3], { closed: true, seg: 120, radial: 8 }), frame);
        const { geo: geo2, reps: reps2 } = beltStrip(path, SUSHI.belt, true, 0.085);
        const belt2 = b.mesh("belt", geo2, beltMat("sushi"), { p: [0, top + 0.016 - h, 0] });
        belt2.userData.beltRepeats = reps2;
        belt2.userData.beltLength = pathLen(path, true);
        for (const off of [-SUSHI.belt / 2 - 0.016, SUSHI.belt / 2 + 0.016]) {
          b.add(sweep(stadium(half2, r0 + off, top + 0.03), () => [6e-3, 0.028], { closed: true, seg: 120, radial: 6, up: [0, 1, 0] }), "metal.chrome");
          b.add(sweep(stadium(half2, r0 + off, top + 0.06), 9e-3, { closed: true, seg: 120, radial: 6 }), "metal.chrome");
        }
        const isl = r0 - SUSHI.belt / 2 - 0.04;
        b.add(rbox(half2 * 2 + isl * 1.6, 0.045, isl * 2, Math.min(0.06, isl * 0.8)), counter, { p: [0, top + 0.0225, 0] });
        b.add(rbox(half2 * 2 + isl, 0.012, 0.04, 5e-3), accent, { p: [0, top + 0.05, 0] });
        const colours = ["paint.primary", "ceramic.celadon", "paint.accent", "ceramic.glaze"];
        const fish = [15759954, 14169148, 15917760, 15964778];
        const lift = -0.013;
        const k = 1.45;
        for (let i = 0; i < 8; i++) {
          const pl = b.part(`plate${i}`, { p: path[0] });
          const prof = [[0, lift], [0.04, lift], [0.042, lift + 8e-3], [0.058, lift + 0.01], [0.074, lift + 0.02], [0.07, lift + 0.023], [0.055, lift + 0.016], [0, lift + 0.014]];
          pl.add(lathe(prof.map(([r, y]) => [r * k, y]), 24, 40), i % 2 ? colours[i % 4] : "ceramic.white");
          pl.add(torus(0.069 * k, 4e-3, 4, 24).rotateX(PI / 2), i % 2 ? "ceramic.white" : colours[i % 4], { p: [0, lift + 0.025, 0] });
          if (i % 3 === 2) {
            for (const [dx, dz] of [[-0.028, -0.02], [0.028, -0.02], [0, 0.03]]) {
              pl.add(cyl(0.024, 0.04, 12), "ink", { p: [dx, lift + 0.017, dz] });
              pl.add(disc(0.018, 12), "paper.white", { p: [dx, lift + 0.0575, dz] });
              pl.add(disc(8e-3, 8), fish[i % 4], { p: [dx, lift + 0.058, dz] });
            }
          } else {
            for (const dx of [-0.03, 0.03]) {
              pl.add(ellipsoid(0.024, 0.016, 0.044, 10, 6), "paper.white", { p: [dx, lift + 0.03, 0] });
              pl.add(ellipsoid(0.028, 8e-3, 0.05, 10, 6), fish[(i + (dx > 0 ? 1 : 0)) % 4], { p: [dx, lift + 0.045, 0] });
            }
          }
        }
        const at = (t, name) => {
          const q = pathAt(path, t, true);
          b.mark(name, [q.p[0], top + 0.03, q.p[2]], aim(q.dir));
        };
        at(0.06, "entry");
        at(0.94, "exit");
        at(0.25, "path");
        for (let i = 0; i < 12; i++) at(i / 12, `path${i}`);
        b.mark("surface", [0, top + 0.045, 0]);
        stackLight(b, [half2 + isl * 0.5, top + 0.045, 0], 0.034, "paint.dark");
        return;
      }
      if (c.variant === "curved") {
        const Rm = 1;
        const W2 = 0.6;
        const H2 = 0.82;
        const cx = -Rm;
        const arcPts = (r, y, n = 24) => {
          const o = [];
          for (let i = 0; i <= n; i++) {
            const a = i / n * (PI / 2);
            o.push([cx + r * Math.cos(a), y, r * Math.sin(a)]);
          }
          return o;
        };
        const path = arcPts(Rm, H2, 32);
        const { geo: geo2, reps: reps2 } = beltStrip(path, W2, false, 0.12);
        const belt2 = b.mesh("belt", geo2, beltMat("rubber"));
        belt2.userData.beltRepeats = reps2;
        belt2.userData.beltLength = pathLen(path, false);
        const pan = beltStrip(arcPts(Rm, H2 - 0.05, 24), W2 + 0.02, false, 1, [0, -1, 0]);
        b.add(pan.geo, legs);
        b.add(beltStrip(arcPts(Rm, H2 - 0.048, 24), W2 + 0.02, false, 1, [0, 1, 0]).geo, legs);
        for (const r of [Rm - W2 / 2 - 0.025, Rm + W2 / 2 + 0.025]) {
          b.add(sweep(arcPts(r, H2 - 0.03, 28), () => [0.02, 0.05], { seg: 32, radial: 8, up: [0, 1, 0] }), frame);
          b.add(sweep(arcPts(r, H2 + 0.075, 28), () => [0.022, 0.016], { seg: 32, radial: 8, up: [0, 1, 0] }), accent);
          for (const a of [0.15, PI / 4, PI / 2 - 0.15]) b.add(rod([cx + r * Math.cos(a), H2, r * Math.sin(a)], [cx + r * Math.cos(a), H2 + 0.07, r * Math.sin(a)], 8e-3, 8e-3, 6), frame);
        }
        for (const a of [0, PI / 2]) {
          const d = [Math.cos(a), 0, Math.sin(a)];
          b.add(rod([cx + (Rm - W2 / 2) * d[0], H2 - 0.03, (Rm - W2 / 2) * d[2]], [cx + (Rm + W2 / 2) * d[0], H2 - 0.03, (Rm + W2 / 2) * d[2]], 0.026, 0.034, 14), "metal.chrome");
        }
        for (const a of [0.07, PI / 4, PI / 2 - 0.07]) {
          for (const r of [Rm - W2 / 2 - 0.025, Rm + W2 / 2 + 0.025]) {
            const x = cx + r * Math.cos(a);
            const z = r * Math.sin(a);
            b.add(rbox(0.045, H2 - 0.07, 0.045, 8e-3), legs, { p: [x, (H2 - 0.07) / 2, z], r: [0, -a, 0] });
            b.add(rbox(0.09, 0.02, 0.09, 6e-3), "rubber.black", { p: [x, 0.01, z], r: [0, -a, 0] });
          }
          b.add(rod([cx + (Rm - W2 / 2) * Math.cos(a), 0.2, (Rm - W2 / 2) * Math.sin(a)], [cx + (Rm + W2 / 2) * Math.cos(a), 0.2, (Rm + W2 / 2) * Math.sin(a)], 0.02, 0.02, 8), legs);
        }
        const mzc = Rm;
        b.add(rbox(0.2, 0.012, 0.36, 4e-3), legs, { p: [cx + 0.17, H2 - 0.06, mzc] });
        for (const sz of [-1, 1]) b.add(rbox(0.012, 0.08, 0.06, 4e-3), legs, { p: [cx + 0.17, H2 - 0.1, mzc + sz * 0.14] });
        b.add(rbox(0.16, 0.16, 0.16, 0.025), c.m("motor"), { p: [cx + 0.17, H2 - 0.2, mzc + 0.12] });
        b.add(cyl(0.065, 0.22, 14).rotateX(PI / 2), c.m("motor"), { p: [cx + 0.17, H2 - 0.2, mzc + 0.04 - 0.22 + 0.11] });
        for (let i = 0; i < 3; i++) b.add(torus(0.067, 5e-3, 4, 16), "metal.dark", { p: [cx + 0.17, H2 - 0.2, mzc - 0.02 - i * 0.05] });
        const cbz2 = Math.sqrt((Rm + W2 / 2 + 0.045) ** 2 - 0.15 ** 2) + 0.05;
        b.add(rbox(0.12, 0.18, 0.1, 0.015), "paint.white", { p: [cx + 0.15, H2 - 0.1, cbz2] });
        stackLight(b, [cx + 0.15, H2 - 0.01, cbz2]);
        const at = (t, name) => {
          const q = pathAt(path, t, false);
          b.mark(name, [q.p[0], H2 + 5e-3, q.p[2]], aim(q.dir));
        };
        at(0.02, "entry");
        at(0.98, "exit");
        at(0.5, "path");
        at(0.5, "surface");
        for (let i = 0; i <= 8; i++) at(i / 8, `path${i}`);
        return;
      }
      const L = 3;
      const W = 0.6;
      const H = 0.85;
      const rr = 0.055;
      const yc = H - rr;
      const half = L / 2 - rr;
      const loop = [];
      const nSeg = 10;
      for (let i = 0; i < nSeg; i++) loop.push([0, H, -half + 2 * half * i / nSeg]);
      for (let i = 0; i < 12; i++) {
        const a = i / 12 * PI;
        loop.push([0, yc + rr * Math.cos(a), half + rr * Math.sin(a)]);
      }
      for (let i = 0; i < nSeg; i++) loop.push([0, H - 2 * rr, half - 2 * half * i / nSeg]);
      for (let i = 0; i < 12; i++) {
        const a = i / 12 * PI;
        loop.push([0, yc - rr * Math.cos(a), -half - rr * Math.sin(a)]);
      }
      const { geo, reps } = beltStrip(loop, W, true, 0.15, [0, 1, 0], () => [1, 0, 0]);
      const belt = b.mesh("belt", geo, beltMat("rubber"));
      belt.userData.beltRepeats = reps;
      belt.userData.beltLength = pathLen(loop, true);
      for (const z of [-half, half]) b.add(rod([-W / 2 - 0.012, yc, z], [W / 2 + 0.012, yc, z], rr - 5e-3, rr - 5e-3, 18), "metal.chrome");
      for (let i = 1; i < 6; i++) {
        const z = -half + 2 * half * i / 6;
        b.add(rod([-W / 2 + 0.01, H - 0.024, z], [W / 2 - 0.01, H - 0.024, z], 0.02, 0.02, 10), "metal.dark");
      }
      b.add(rbox(W + 0.024, 8e-3, 2 * half - 0.13, 3e-3), "metal.dark", { p: [0, H - 0.058, 0] });
      for (const sx of [-1, 1]) {
        b.add(rbox(0.04, 0.15, L + 0.03, 8e-3), frame, { p: [sx * (W / 2 + 0.03), yc, 0] });
        for (const z of [-half, half]) b.add(cyl(0.034, 0.012, 14).rotateZ(PI / 2), "metal.dark", { p: [sx * (W / 2 + 0.056), yc, z] });
        b.add(rbox(0.03, 0.045, L - 0.3, 0.01), accent, { p: [sx * (W / 2 + 0.03), H + 0.075, 0] });
        for (const z of [-L / 2 + 0.3, 0, L / 2 - 0.3]) b.add(rbox(0.02, 0.06, 0.02, 4e-3), frame, { p: [sx * (W / 2 + 0.03), H + 0.03, z] });
      }
      for (const z of [-L / 2 + 0.25, L / 2 - 0.25]) {
        for (const sx of [-1, 1]) {
          b.add(rbox(0.05, yc - 0.075, 0.05, 8e-3), legs, { p: [sx * (W / 2 + 0.03), (yc - 0.075) / 2, z] });
          b.add(rbox(0.1, 0.02, 0.1, 6e-3), "rubber.black", { p: [sx * (W / 2 + 0.03), 0.01, z] });
        }
        b.add(rbox(W + 0.01, 0.04, 0.04, 6e-3), legs, { p: [0, 0.2, z] });
      }
      for (const sx of [-1, 1]) {
        b.add(rbox(0.045, 0.045, L - 0.55, 6e-3), legs, { p: [sx * (W / 2 + 0.03), 0.2, 0] });
        for (const sz of [-1, 1]) {
          const z0 = sz * (L / 2 - 0.25);
          b.add(rod([sx * (W / 2 + 0.03), 0.24, z0], [sx * (W / 2 + 0.03), yc - 0.07, z0 - sz * 0.45], 0.017, 0.017, 8), legs);
        }
      }
      const mx = W / 2 + 0.17;
      b.add(rbox(0.2, 0.2, 0.24, 0.03), c.m("motor"), { p: [mx, yc - 0.05, half - 0.05] });
      b.add(cyl(0.075, 0.24, 16).rotateX(PI / 2), c.m("motor"), { p: [mx, yc - 0.07, half - 0.3] });
      for (let i = 0; i < 4; i++) b.add(torus(0.077, 6e-3, 4, 16), "metal.dark", { p: [mx, yc - 0.07, half - 0.285 + i * 0.03] });
      b.add(rbox(0.07, 0.07, 0.2, 0.012), "metal.dark", { p: [mx - 0.12, yc - 0.06, half - 0.05] });
      const cbx = -W / 2 - 0.12;
      const cbz = -half + 0.25;
      b.add(rbox(0.14, 0.22, 0.18, 0.018), "paint.white", { p: [cbx, H - 0.08, cbz] });
      b.add(rbox(0.02, 0.06, 0.06, 6e-3), legs, { p: [cbx + 0.075, H - 0.04, cbz] });
      button(b.at({ p: [cbx - 0.07, H - 0.12, cbz], r: [0, -PI / 2, 0] }), { r: 0.03, look: "glow.bad", ring: "paint.accent", name: "stopButton" });
      stackLight(b, [cbx, H + 0.03, cbz]);
      b.mark("entry", [0, H + 5e-3, -L / 2 + 0.15]);
      b.mark("exit", [0, H + 5e-3, L / 2 - 0.15]);
      b.mark("path", [0, H + 5e-3, 0]);
      b.mark("surface", [0, H + 5e-3, 0]);
      for (let i = 0; i <= 6; i++) b.mark(`path${i}`, [0, H + 5e-3, -L / 2 + 0.15 + (L - 0.3) * i / 6]);
    }
  },
  kayak: {
    desc: "Sit-in touring kayak, 4.3 m: plastic hull with rockered ends, a crowned deck with a contrasting sheer stripe, raised cockpit coaming over the seat, two rimmed hatch covers, deck bungee crosses fore and aft of the cockpit and bow/stern grab toggles; bow +Z. Anchors seat, eye (paddler eye), bow, stern",
    category: "vehicles",
    tags: ["kayak", "boat", "paddle", "river", "canoe", "lake", "sea kayak"],
    slots: { hull: "plastic.primary", deck: "plastic.primary", trim: "plastic.dark", seat: "plastic.grey", cord: "rubber.black", stripe: "fabric.accent", accent: "paint.accent" },
    anchors: ["seat", "eye", "bow", "stern"],
    build(c) {
      const b = c.b;
      const L = 4.2;
      const trim = c.m("trim");
      const H = hull(b, { len: L, beam: 0.62, depth: 0.3, sheerBow: 0.15, sheerStern: 0.12, rocker: 0.62, fullness: 0.42, flat: 0.25, look: c.m("hull"), inside: trim, rim: trim, t: 0.012, res: [40, 10], anchors: false });
      const cs = 0.465;
      const cl = 0.1;
      const cw = 0.6;
      const crown = (s) => 0.1 * Math.pow(Math.sin(PI * s), 0.7);
      const inHole = (s, v) => Math.pow((s - cs) / cl, 2) + Math.pow((2 * v - 1) / cw, 2) < 1;
      const nu = 56;
      const nv = 10;
      const S = (u) => 4e-3 + u * 0.992;
      const deckPt = (s, v) => {
        const hw = H.halfWidth(s, v < 0.5 ? -1 : 1);
        const a = 2 * v - 1;
        return [H.centre(s) + a * hw, H.sheer(s) + crown(s) * (1 - a * a), H.z(s)];
      };
      const onDeck = (sc, x, dz, dy) => {
        const s = sc + dz / L;
        const hw = H.halfWidth(s, x < 0 ? -1 : 1);
        const p = deckPt(s, 0.5 + 0.5 * Math.max(-1, Math.min(1, x / hw)));
        return [p[0], p[1] + dy, p[2]];
      };
      b.add(surface(nu, nv, (u, v) => deckPt(S(u), v), { keep: (i, j) => !inHole(S((i + 0.5) / nu), (j + 0.5) / nv) }), c.m("deck"));
      for (const side of [1, -1]) {
        const line = [];
        for (let i = 0; i <= 40; i++) {
          const s = 0.03 + i / 40 * 0.94;
          const y = H.sheer(s) - 0.012;
          line.push([H.centre(s) + side * (H.halfWidth(s, side, y) + 3e-3), y, H.z(s)]);
        }
        b.add(sweep(line, () => [6e-3, 0.02], { seg: 60, radial: 6, caps: "round", up: [0, 1, 0] }), c.m("stripe"));
      }
      const ring = (k, dy) => {
        const o = [];
        for (let i = 0; i < 40; i++) {
          const a = i / 40 * TAU;
          const p = deckPt(cs + Math.cos(a) * cl * k, 0.5 + Math.sin(a) * cw * 0.5 * k);
          o.push([p[0], p[1] + dy, p[2]]);
        }
        return o;
      };
      b.add(sweep(ring(1.08, 4e-3), () => [0.045, 0.01], { closed: true, seg: 64, radial: 8, up: [0, 1, 0] }), trim);
      b.add(sweep(ring(1, 0.02), () => [0.012, 0.024], { closed: true, seg: 64, radial: 8, up: [0, 1, 0] }), trim);
      b.add(sweep(ring(1.03, 0.045), 0.014, { closed: true, seg: 64, radial: 8 }), trim);
      const sy = H.keel(cs) + 0.035;
      const sz = H.z(cs) - 0.06;
      b.add(rbox(0.36, 0.04, 0.4, 0.015), c.m("seat"), { p: [0, sy + 0.02, sz] });
      b.add(rbox(0.34, 0.12, 0.03, 0.012), c.m("seat"), { p: [0, sy + 0.17, sz - 0.24], r: [-0.25, 0, 0] });
      b.mark("seat", [0, sy + 0.045, sz]);
      b.mark("eye", [0, sy + 0.78, sz + 0.05]);
      for (const s of [0.24, 0.72]) {
        const rx = 0.15;
        const rz = 0.21;
        b.add(surface(6, 28, (u, v) => onDeck(s, u * rx * Math.cos(v * TAU), u * rz * Math.sin(v * TAU), 0.012 + 6e-3 * (1 - u * u)), { flip: true }), trim);
        const edge = [];
        for (let i = 0; i < 32; i++) edge.push(onDeck(s, rx * Math.cos(i / 32 * TAU), rz * Math.sin(i / 32 * TAU), 8e-3));
        b.add(sweep(edge, 0.011, { closed: true, seg: 48, radial: 6 }), c.m("accent"));
      }
      const cord = c.m("cord");
      const cordLine = (s0, v0, s1, v1) => {
        const pts = [];
        for (let i = 0; i <= 8; i++) {
          const t = i / 8;
          const p = deckPt(lerp(s0, s1, t), lerp(v0, v1, t));
          pts.push([p[0], p[1] + 8e-3, p[2]]);
        }
        b.add(sweep(pts, 5e-3, { seg: 12, radial: 5, caps: "round" }), cord);
        for (const [s, v] of [[s0, v0], [s1, v1]]) {
          const p = deckPt(s, v);
          b.add(rbox(0.03, 0.012, 0.03, 5e-3), trim, { p: [p[0], p[1] + 4e-3, p[2]] });
        }
      };
      for (const [a0, a1] of [[0.56, 0.64], [0.33, 0.41]]) {
        cordLine(a0, 0.12, a1, 0.88);
        cordLine(a1, 0.12, a0, 0.88);
        cordLine(a0 - 0.012, 0.15, a0 - 0.012, 0.85);
      }
      for (const [s, dir] of [[0.993, 1], [7e-3, -1]]) {
        const p = [0, H.sheer(s), H.z(s)];
        const ty = p[1] - 0.06;
        const tz = p[2] + dir * 0.05;
        b.add(sweep([[0, p[1] - 0.012, p[2] - dir * 0.04], [-0.035, ty, tz], [0.035, ty, tz], [0, p[1] - 0.012, p[2] - dir * 0.04]], 4e-3, { seg: 16, radial: 4, caps: "round", curve: "catmullrom" }), cord);
        b.add(rod([-0.055, ty, tz], [0.055, ty, tz], 0.011, 0.011, 8), trim);
      }
      b.add(rbox(0.012, 0.08, 0.22, 5e-3), trim, { p: [0, H.keel(0.04) - 0.03, H.z(0.04) + 0.05] });
      for (const [s0, s1] of [[0.975, 1], [0.025, 0]]) {
        const z0 = H.z(s0);
        const z1 = H.z(s1);
        const zt = z1 + (z0 - z1) * 0.35;
        b.add(sweep([[0, lerp(H.keel(s0), H.sheer(s0), 0.55), z0], [0, H.keel(s1) + 0.02, zt], [0, H.sheer(s1) - 5e-3, zt], [0, H.sheer(s0) + 0.01, z0]], 0.03, { seg: 18, radial: 10, caps: "round", curve: "catmullrom" }), trim);
      }
      b.mark("bow", [0, H.sheer(0.995), H.z(0.995)]);
      b.mark("stern", [0, H.sheer(5e-3), H.z(5e-3)]);
    }
  },
  rowboat: {
    desc: 'Wooden rowboat / dinghy, 3.6 m: painted clinker hull with shadowed lap steps, white rub rail, varnished thwarts (stern, rowing and bow seats), floorboards, brass oarlocks with a pair of oars, bow ring and painter rope; bow +Z. Param oars: "stowed" (default, oars lying inside along the thwarts so the footprint is the hull, 1.42 x 3.6 m), "shipped" (out through the oarlocks, 4 m wide) or "none". Anchors seat (rowing thwart), seat0..2, oarlock0/1, bow, stern',
    category: "vehicles",
    tags: ["rowboat", "dinghy", "boat", "lake", "row", "fishing", "pond"],
    slots: { hull: "paint.secondary", inside: "wood.light", trim: "wood.mid", stripe: "paint.white", metal: "metal.brass", rope: "straw" },
    anchors: ["seat", "seat0", "seat1", "seat2", "oarlock0", "oarlock1", "bow", "stern"],
    params: { oars: '"stowed" (default, inside the hull), "shipped" (out through the oarlocks) or "none"' },
    ao: 0.5,
    gallery: { rowing: { params: { oars: "shipped" } } },
    build(c) {
      const b = c.b;
      const oarMode = String(c.param("oars", "stowed"));
      const H = hull(b, { len: 3.6, beam: 1.42, depth: 0.67, sheerBow: 0.2, sheerStern: 0.12, rocker: 0.22, fullness: 0.82, flat: 0.5, look: c.m("hull"), inside: c.m("inside"), rim: c.m("trim"), t: 0.022, res: [36, 12], anchors: false });
      for (const k of [0.22, 0.4, 0.58, 0.76]) {
        for (const side of [1, -1]) {
          const line = [];
          for (let i = 0; i <= 24; i++) {
            const s = 0.1 + i / 24 * 0.8;
            const y = lerp(H.keel(s), H.sheer(s), k);
            line.push([H.centre(s) + side * (H.halfWidth(s, side, y) + 5e-4), y, H.z(s)]);
          }
          const lap = sweep(line, (t) => [75e-4 * Math.min(1, Math.sin(PI * t) * 2.2), 0.022], { seg: 36, radial: 6, caps: "round", up: [0, 1, 0] });
          const y0 = lerp(H.keel(0.5), H.sheer(0.5), k);
          tint(lap, (_x, y) => y < y0 - 4e-3 ? 0.45 : 1);
          b.add(lap, c.m("hull"));
        }
      }
      for (const side of [1, -1]) {
        const line = [];
        for (let i = 0; i <= 30; i++) {
          const s = 0.02 + i / 30 * 0.96;
          const y = H.sheer(s) - 0.04;
          line.push([H.centre(s) + side * (H.halfWidth(s, side, y) + 0.01), y, H.z(s)]);
        }
        b.add(sweep(line, () => [0.018, 0.034], { seg: 44, radial: 6, caps: "round", up: [0, 1, 0] }), c.m("stripe"));
      }
      const fy = H.keel(0.5) + 0.06;
      for (let i = -2; i <= 2; i++) b.add(rbox(0.11, 0.018, 2, 6e-3), c.m("trim"), { p: [i * 0.13, fy, -0.05] });
      for (const z of [-0.8, 0, 0.8]) b.add(rbox(0.66, 0.03, 0.05, 8e-3), c.m("inside"), { p: [0, fy - 0.025, z] });
      const seats = [[0.18, 0.34], [0.5, 0.36], [0.8, 0.38]];
      seats.forEach(([s, h], i) => {
        const y = H.keel(s) + h;
        const w = 2 * Math.min(H.halfWidth(s, 1, y), H.halfWidth(s, -1, y)) - 0.03;
        const d = i === 0 ? 0.36 : 0.22;
        b.add(rbox(w, 0.03, d, 8e-3), c.m("trim"), { p: [H.centre(s), y, H.z(s)] });
        for (const side of [-1, 1]) b.add(rbox(0.05, 0.035, d * 0.9, 6e-3), c.m("inside"), { p: [H.centre(s) + side * (w / 2 - 0.03), y - 0.032, H.z(s)] });
        b.mark(`seat${i}`, [H.centre(s), y + 0.015, H.z(s)]);
      });
      b.mark("seat", [H.centre(0.5), H.keel(0.5) + 0.375, H.z(0.5)]);
      const so = 0.44;
      [1, -1].forEach((side, i) => {
        const y = H.sheer(so);
        const x = H.centre(so) + side * (H.halfWidth(so, side) - 0.01);
        const z = H.z(so);
        b.add(rbox(0.07, 0.03, 0.14, 8e-3), c.m("trim"), { p: [x, y + 0.012, z] });
        b.add(cyl(0.018, 0.018, 10), c.m("metal"), { p: [x, y + 0.027, z] });
        b.add(rod([x, y - 0.05, z], [x, y + 0.06, z], 9e-3, 9e-3, 8), c.m("metal"));
        b.add(sweep([[x, y + 0.12, z - 0.04], [x, y + 0.07, z - 0.042], [x, y + 0.055, z], [x, y + 0.07, z + 0.042], [x, y + 0.12, z + 0.04]], 8e-3, { seg: 14, radial: 6, caps: "round" }), c.m("metal"));
        b.mark(`oarlock${i}`, [x, y + 0.07, z]);
        if (oarMode === "shipped") {
          const out = [side * 0.84, -0.17, -0.5];
          const l = Math.hypot(...out);
          const d = [out[0] / l, out[1] / l, out[2] / l];
          const pin = [x, y + 0.075, z];
          const at = (k) => [pin[0] + d[0] * k, pin[1] + d[1] * k, pin[2] + d[2] * k];
          const p0 = at(-0.5);
          const p1 = at(1.05);
          oarModel(b, p0, p1, d);
        }
      });
      function oarModel(bb, p0, p1, d) {
        const at = (k) => [p0[0] + d[0] * k, p0[1] + d[1] * k, p0[2] + d[2] * k];
        const L0 = dist(p0, p1);
        bb.add(rod(p0, p1, 0.022, 0.02, 10), c.m("trim"));
        bb.add(rod(p0, at(0.16), 0.026, 0.026, 10), "leather");
        bb.add(rod(at(0.44), at(0.6), 0.027, 0.027, 10), "leather");
        bb.add(rbox(0.24, 0.016, 0.5, 6e-3), c.m("trim"), { p: at(L0 + 0.22), r: aim(d) });
        bb.add(rbox(0.245, 0.018, 0.08, 6e-3), c.m("stripe"), { p: at(L0 + 0.43), r: aim(d) });
      }
      if (oarMode === "stowed") {
        for (const sx of [-1, 1]) {
          const x = sx * 0.24;
          const yS = H.keel(0.5) + 0.36 + 0.015 + 0.024 + (sx > 0 ? 0 : 0);
          const p0 = [x, yS + 0.02, H.z(0.9)];
          const p1 = [x, yS, H.z(0.38)];
          const d = [0, (p1[1] - p0[1]) / dist(p0, p1), (p1[2] - p0[2]) / dist(p0, p1)];
          oarModel(b, p0, p1, d);
        }
      }
      {
        const s = 0.012;
        const pts = [];
        for (let k = 0; k <= 6; k++) {
          const yy = lerp(H.keel(s) + 0.05, H.sheer(s) + 0.02, k / 6);
          pts.push([H.halfWidth(s, 1, yy) + 0.025, yy]);
        }
        const shape = roundShape([...pts, ...pts.slice().reverse().map(([px, py]) => [-px, py])], 0.02, 2);
        b.add(extrude(shape, 0.035, { bevel: 8e-3, bevelSegs: 1 }), c.m("trim"), { p: [0, 0, H.z(s) - 0.012] });
        b.add(rbox(0.05, 0.05, 0.04, 0.01), c.m("metal"), { p: [0, H.sheer(s) - 0.06, H.z(s) - 0.04] });
        const keel = [];
        for (let k = 0; k <= 30; k++) {
          const ss = 0.02 + k / 30 * 0.96;
          keel.push([H.centre(ss), H.keel(ss) - 8e-3, H.z(ss)]);
        }
        b.add(sweep(keel, () => [0.03, 0.022], { seg: 40, radial: 6, caps: "round", up: [0, 1, 0] }), "wood.dark");
      }
      const bz = H.z(0.99);
      const ringY = H.sheer(0.99) - 0.1;
      b.add(torus(0.05, 0.011, 8, 20), c.m("metal"), { p: [0, ringY, bz + 0.02] });
      b.add(rbox(0.05, 0.07, 0.04, 0.012), c.m("metal"), { p: [0, ringY + 0.04, bz - 5e-3] });
      const bs = 0.8;
      const by = H.keel(bs) + 0.38 + 0.015;
      const cx0 = H.centre(bs) + 0.22;
      for (let i = 0; i < 3; i++) b.add(torus(0.1 - i * 0.022, 0.014, 6, 20).rotateX(PI / 2), c.m("rope"), { p: [cx0, by + 0.014 + i * 0.02, H.z(bs)] });
      rope(b, { pts: [[0, ringY - 0.05, bz + 0.03], [0.06, H.sheer(0.97) + 0.05, H.z(0.97)], [cx0 - 0.04, H.sheer(0.9) + 0.02, H.z(0.9)], [cx0 - 0.08, by + 0.06, H.z(bs) + 0.06]], r: 0.013, look: c.m("rope") });
      b.mark("bow", [0, H.sheer(0.995), H.z(0.995)]);
      b.mark("stern", [0, H.sheer(5e-3), H.z(5e-3)]);
    }
  },
  ziplineTrolley: {
    desc: "Zipline trolley, 0.67 m: a 22 x 13 cm bolted pulley housing (anodised side plates) with two exposed grooved steel sheaves riding a dark 16 mm cable stub (along Z), a 12 cm steel oval locking carabiner through the plate lug, a 2.5 cm blue webbing lanyard loop and a T-handle (45 cm crossbar with yellow foam grips) hanging below. Hold with both hands at grip / grip2; clip = carabiner (lanyard point), cable = where it rides the line",
    category: "vehicles",
    tags: ["zipline", "zip line", "trolley", "pulley", "adventure", "cable", "ropes course"],
    slots: { plate: "paint.primary", pulley: "metal.steel", bar: "metal.brushed", grip: "plastic.accent", strap: "fabric.denim", clip: "metal.steel", cable: "metal.dark" },
    anchors: ["grip", "grip2", "clip", "cable"],
    tool: { shape: "compact", forward: [0, 0, 1], twoHanded: "grip2" },
    params: { cable: "show a 1.4 m cable stub (default true)" },
    heroScale: 1.2,
    build(c) {
      const b = c.b;
      const cy = 0.672;
      const pr = 0.056;
      const py = cy - pr + 8e-3;
      const pz = 0.058;
      const px = 0.034;
      const plate = c.m("plate");
      const plateShape = roundShape([[-0.11, 0.53], [-0.035, 0.53], [-0.026, 0.47], [0.026, 0.47], [0.035, 0.53], [0.11, 0.53], [0.11, py + 0.012], [-0.11, py + 0.012]], [0.02, 0.01, 0.02, 0.02, 0.01, 0.02, 0.025, 0.025], 3);
      for (const sx of [-1, 1]) {
        b.add(extrude(plateShape, 0.01, { bevel: 3e-3, bevelSegs: 1 }), plate, { p: [sx * px - 5e-3, 0, 0], r: [0, PI / 2, 0] });
        for (const z of [-pz, pz]) b.add(xcyl(0.024, 8e-3, 14), "metal.dark", { p: [sx * (px + 4e-3), py, z] });
        b.add(torus(0.014, 4e-3, 5, 14).rotateY(PI / 2), "metal.dark", { p: [sx * (px + 6e-3), 0.49, 0] });
        b.add(rbox(4e-3, 0.012, 0.12, 2e-3), "paint.white", { p: [sx * (px + 7e-3), 0.555, 0] });
      }
      for (const [z, y] of [[-0.09, 0.545], [0.09, 0.545], [0, 0.52]]) {
        b.add(rod([-px - 8e-3, y, z], [px + 8e-3, y, z], 5e-3, 5e-3, 6), "metal.chrome");
        for (const sx of [-1, 1]) b.add(xcyl(9e-3, 6e-3, 6), "metal.chrome", { p: [sx * (px + 8e-3), y, z] });
      }
      for (const z of [-pz, pz]) {
        b.add(lathe([[0.012, -0.016], [pr - 4e-3, -0.016], [pr + 3e-3, -0.012], [pr - 0.012, 0], [pr + 3e-3, 0.012], [pr - 4e-3, 0.016], [0.012, 0.016]], 28, 30).rotateZ(PI / 2), c.m("pulley"), { p: [0, py, z] });
        b.add(xcyl(0.022, 0.036, 12), "metal.dark", { p: [0, py, z] });
        b.add(rod([-px - 0.012, py, z], [px + 0.012, py, z], 7e-3, 7e-3, 8), "metal.chrome");
        for (const sx of [-1, 1]) b.add(xcyl(0.012, 8e-3, 6), "metal.brass", { p: [sx * (px + 0.012), py, z] });
      }
      b.mark("cable", [0, cy, 0]);
      if (c.param("cable", true)) {
        b.add(rod([0, cy, -0.7], [0, cy, 0.7], 8e-3, 8e-3, 12), c.m("cable"));
        for (const z of [-0.7, 0.7]) b.add(rod([0, cy, z - Math.sign(z) * 0.04], [0, cy, z], 0.012, 0.012, 10), "metal.chrome");
      }
      const kx = 0.036;
      const ky = 0.058;
      const kc = 0.495 - ky + 6e-3;
      const loop = [];
      for (let i = 0; i < 28; i++) {
        const a = i / 28 * TAU;
        loop.push([Math.cos(a) * kx, kc + Math.sin(a) * ky, 0]);
      }
      b.add(sweep(loop, 8e-3, { closed: true, seg: 40, radial: 10 }), c.m("clip"));
      b.add(cyl(0.013, 0.045, 12), "metal.dark", { p: [-kx, kc - 0.03, 0] });
      for (const dy of [-0.028, 0.012]) b.add(torus(0.013, 3e-3, 4, 12).rotateX(PI / 2), "paint.accent", { p: [-kx, kc + dy, 0] });
      b.mark("clip", [0, kc - ky, 0]);
      const eyeY = kc - ky;
      const barY = 0.045;
      const strap = c.m("strap", 2056132);
      const legs = [[-0.03, barY + 0.03, 6e-3], [-0.022, 0.2, 4e-3], [-0.012, eyeY - 0.02, 0], [0, eyeY - 8e-3, 0], [0.012, eyeY - 0.02, 0], [0.022, 0.2, -4e-3], [0.03, barY + 0.03, -6e-3]];
      b.add(sweep(legs, () => [4e-3, 0.025], { seg: 40, radial: 4, caps: true, up: [0, 0, 1], curve: "catmullrom" }), strap);
      b.add(rbox(0.05, 0.05, 0.02, 6e-3), "fabric.dark", { p: [0, 0.27, 0] });
      b.add(rbox(0.052, 6e-3, 0.022, 2e-3), "paint.white", { p: [0, 0.27, 0] });
      b.add(xcyl(0.032, 0.09, 14), plate, { p: [0, barY, 0] });
      b.add(rod([-0.225, barY, 0], [0.225, barY, 0], 0.022, 0.022, 14), c.m("bar"));
      for (const sx of [-1, 1]) {
        b.add(rod([sx * 0.05, barY, 0], [sx * 0.215, barY, 0], 0.03, 0.03, 16), c.m("grip"));
        for (const x of [0.075, 0.105, 0.135, 0.165, 0.195]) b.add(torus(0.03, 25e-4, 4, 16).rotateY(PI / 2), c.m("grip"), { p: [sx * x, barY, 0] });
        b.add(xcyl(0.023, 8e-3, 14), "rubber.black", { p: [sx * 0.227, barY, 0] });
      }
      b.mark("grip", [-0.13, barY, 0], gripRot([1, 0, 0], [0, 0, 1]));
      b.mark("grip2", [0.13, barY, 0], gripRot([-1, 0, 0], [0, 0, 1]));
    }
  },
  carLift: {
    desc: "Workshop lifts: two-post car lift (3.9 m, red posts, swing arms with rubber pads, power unit, control button) or a hydraulic trolley jack (0.7 m, saddle, pump handle). State lift 0..1 raises the pads / saddle; anchors lift, top (on the pads, moving) and pivot",
    category: "vehicles",
    tags: ["car lift", "hoist", "jack", "garage", "mechanic", "pit stop", "workshop", "trolley jack"],
    variants: ["twoPost", "trolleyJack"],
    slots: { body: "paint.primary", arm: "paint.dark", accent: "paint.accent", pad: "rubber.black", metal: "metal.steel" },
    anchors: ["lift", "top", "pivot"],
    ao: 0.55,
    states: {
      lift: {
        desc: "lift height 0 (lowered) .. 1 (two-post: pads 1.8 m higher; jack: saddle 0.11 -> 0.48 m)",
        default: 0,
        range: [0, 1],
        apply: (obj, v, api) => {
          const t = Math.min(1, Math.max(0, Number(v)));
          if (api.variant === "trolleyJack") {
            const arm = obj.getObjectByName("jackArm");
            const sad = obj.getObjectByName("saddle");
            const a = -0.06 - t * 0.6;
            if (arm) arm.rotation.x = a;
            if (sad) sad.rotation.x = -a;
          } else {
            const car = obj.getObjectByName("carriage");
            if (car) car.position.y = t * 1.8;
          }
        }
      }
    },
    gallery: { raised: { state: { lift: 1 } }, trolleyJack: { variant: "trolleyJack" }, jackRaised: { variant: "trolleyJack", state: { lift: 1 } } },
    build(c) {
      const b = c.b;
      const body = c.m("body");
      const arm = c.m("arm");
      const accent = c.m("accent");
      const pad = c.m("pad");
      if (c.variant === "trolleyJack") {
        const side = roundShape([[-0.34, 0.05], [0.3, 0.04], [0.33, 0.07], [0.2, 0.12], [-0.3, 0.16], [-0.36, 0.13]], 0.015, 3);
        for (const sx of [-1, 1]) b.add(extrude(side, 8e-3, { bevel: 3e-3, bevelSegs: 1 }), body, { p: [sx * 0.11, 0, 0], r: [0, PI / 2, 0] });
        b.add(rbox(0.22, 0.012, 0.3, 4e-3), body, { p: [0, 0.06, -0.15] });
        for (const sx of [-1, 1]) {
          carWheel(b, { r: 0.04, width: 0.03, style: "caster", look: c.m("metal"), rim: "metal.dark", name: sx > 0 ? "wheelFL" : "wheelFR", at: [sx * 0.135, 0.04, 0.27] });
          b.add(rbox(0.04, 0.05, 0.06, 8e-3), "metal.dark", { p: [sx * 0.125, 0.1, -0.3] });
          carWheel(b, { r: 0.035, width: 0.025, style: "caster", look: pad, rim: "metal.dark", name: sx > 0 ? "wheelBL" : "wheelBR", at: [sx * 0.125, 0.035, -0.3] });
        }
        b.add(cyl(0.035, 0.12, 14).rotateX(PI / 2), "metal.chrome", { p: [0, 0.1, -0.22] });
        b.add(cyl(0.025, 0.2, 12).rotateX(-PI / 2 - 0.35), c.m("metal"), { p: [0, 0.09, -0.12] });
        b.add(rbox(0.07, 0.07, 0.07, 0.012), arm, { p: [0, 0.12, -0.31] });
        b.mark("pivot", [0, 0.1, -0.2]);
        const ja = b.part("jackArm", { p: [0, 0.1, -0.2] });
        ja.add(rbox(0.12, 0.04, 0.52, 0.01), arm, { p: [0, 0, 0.26] });
        ja.add(rbox(0.13, 0.012, 0.3, 4e-3), accent, { p: [0, 0.024, 0.24] });
        const sad = ja.part("saddle", { p: [0, 0.01, 0.5] });
        sad.add(lathe([[0, 0], [0.04, 0], [0.06, 0.03], [0.062, 0.042], [0.052, 0.042], [0.05, 0.034], [0, 0.034]], 20, 40), "metal.dark");
        sad.add(cyl(0.048, 6e-3, 18), pad, { p: [0, 0.033, 0] });
        for (let k = 0; k < 8; k++) {
          const a = k / 8 * TAU;
          sad.add(cbox(0.014, 0.012, 0.01, 3e-3), "metal.steel", { p: [Math.cos(a) * 0.057, 0.045, Math.sin(a) * 0.057], r: [0, -a, 0] });
        }
        sad.mark("lift", [0, 0.042, 0]);
        sad.mark("top", [0, 0.042, 0]);
        const hb = [0, 0.14, -0.33];
        const ht = [0, 0.66, -0.86];
        b.add(rbox(0.05, 0.05, 0.08, 0.01), "metal.dark", { p: hb });
        b.add(rod(hb, ht, 0.014, 0.014, 10), c.m("metal"));
        const d = [(ht[0] - hb[0]) / dist(hb, ht), (ht[1] - hb[1]) / dist(hb, ht), (ht[2] - hb[2]) / dist(hb, ht)];
        b.add(rod([ht[0] - d[0] * 0.18, ht[1] - d[1] * 0.18, ht[2] - d[2] * 0.18], [ht[0] + d[0] * 0.01, ht[1] + d[1] * 0.01, ht[2] + d[2] * 0.01], 0.019, 0.019, 12), c.m("pad"));
        b.mark("grip", [ht[0] - d[0] * 0.09, ht[1] - d[1] * 0.09, ht[2] - d[2] * 0.09], gripRot([-d[0], -d[1], -d[2]], [0, 1, 0]));
        return;
      }
      const px = 1.55;
      const ph = 3.75;
      for (const sx of [-1, 1]) {
        const ix = sx * (px - 0.16);
        b.add(rbox(0.6, 0.02, 0.5, 6e-3), "metal.dark", { p: [sx * px, 0.01, 0] });
        b.add(tint(rbox(0.32, ph, 0.36, 0.02), (_x, y) => {
          const h = y + ph / 2;
          return h < 0.6 ? 0.55 + 0.45 * (h / 0.6) : h > ph - 0.3 ? 1.08 : 1;
        }), body, { p: [sx * px, ph / 2 + 0.02, 0] });
        b.add(rbox(0.012, ph - 0.25, 0.2, 4e-3), "metal.dark", { p: [ix - sx * 2e-3, ph / 2 + 0.05, 0] });
        for (const sz of [-1, 1]) b.add(rbox(0.03, ph - 0.25, 0.03, 8e-3), body, { p: [ix - sx * 0.01, ph / 2 + 0.05, sz * 0.115] });
        b.add(rbox(0.018, ph - 0.5, 0.05, 4e-3), "metal.steel", { p: [ix - sx * 8e-3, ph / 2 + 0.1, 0] });
        for (let y = 0.45; y < ph - 0.2; y += 0.09) b.add(cbox(0.022, 0.025, 0.054), "ink", { p: [ix - sx * 0.01, y, 0] });
        for (const [dx, dz] of [[-0.22, -0.18], [0.22, -0.18], [-0.22, 0.18], [0.22, 0.18]]) b.add(cyl(0.018, 0.03, 6), "metal.steel", { p: [sx * px + dx, 0.02, dz] });
        for (let i = 0; i < 5; i++) b.add(rbox(0.33, 0.04, 0.37, 6e-3), accent, { p: [sx * px, 0.25 + i * 0.07, 0] });
        b.add(rbox(0.36, 0.06, 0.4, 0.012), arm, { p: [sx * px, ph + 0.05, 0] });
      }
      b.add(rbox(2 * px + 0.3, 0.2, 0.2, 0.02), body, { p: [0, ph + 0.15, 0] });
      const hz = b.at({ p: [0, ph + 0.15, 0.1] });
      hz.add(rbox(2, 0.15, 0.012, 4e-3), "ink", { p: [0, 0, 4e-3] });
      for (let i = 0; i < 16; i++) {
        const x0 = -0.95 + i * 0.12;
        if (Math.abs(x0 + 0.04) < 0.32) continue;
        hz.add(extrude(roundShape([[x0, -0.06], [x0 + 0.05, -0.06], [x0 + 0.1, 0.06], [x0 + 0.05, 0.06]], 3e-3, 1), 4e-3), accent, { p: [0, 0, 0.01] });
      }
      labelPlate(hz.at({ p: [0, 0, 0.012] }), { w: 0.56, h: 0.12, text: "MAX 4000 kg", bg: "paint.white", fg: "ink", plate: "ink" });
      b.add(rod([-px, ph + 0.04, 0.12], [px, ph + 0.04, 0.12], 8e-3, 8e-3, 6), "rubber.black");
      b.add(rbox(0.2, 0.32, 0.22, 0.02), arm, { p: [px + 0.255, 1.4, 0] });
      b.add(cyl(0.08, 0.32, 14), "plastic.white", { p: [px + 0.255, 1.56, 0] });
      b.add(cyl(0.07, 0.24, 14).rotateX(PI / 2), "metal.dark", { p: [px + 0.255, 1.3, 0.1] });
      const hcx = px;
      const hcz = -0.24;
      b.add(cyl(0.06, 1.7, 16), "metal.dark", { p: [hcx, 0.32, hcz] });
      b.add(cyl(0.035, 0.75, 14), "metal.chrome", { p: [hcx, 2.02, hcz] });
      b.add(cyl(0.07, 0.06, 16), "metal.steel", { p: [hcx, 0.32, hcz] });
      b.add(cyl(0.065, 0.05, 16), "metal.steel", { p: [hcx, 1.99, hcz] });
      b.add(rbox(0.14, 0.06, 0.08, 0.01), "metal.dark", { p: [hcx, 2.8, hcz + 0.02] });
      for (const y of [0.5, 1.2, 1.9]) b.add(rbox(0.1, 0.03, 0.08, 0.01), "metal.dark", { p: [hcx, y, hcz + 0.03] });
      b.add(sweep([[px + 0.255, 1.25, -0.08], [px + 0.25, 0.9, -0.2], [hcx + 0.1, 0.45, hcz - 0.03], [hcx + 0.05, 0.38, hcz]], 0.014, { seg: 16, radial: 6, caps: "round" }), "rubber.black");
      const cb = b.at({ p: [px - 0.02, 1.35, 0.19] });
      cb.add(rbox(0.16, 0.22, 0.06, 0.012), "paint.white", { p: [0, 0, 0.03] });
      button(cb.at({ p: [0, 0.04, 0.06] }), { r: 0.024, look: "glow.ok", name: "upButton" });
      button(cb.at({ p: [0, -0.05, 0.06] }), { r: 0.02, look: "paint.dark", name: "downButton" });
      b.mark("pivot", [0, 0, 0]);
      const car = b.part("carriage");
      for (const sx of [-1, 1]) {
        const cx = sx * (px - 0.2);
        car.add(rbox(0.12, 0.55, 0.3, 0.02), arm, { p: [cx, 0.38, 0] });
        for (const sz of [-1, 1]) {
          const p0 = [cx - sx * 0.04, 0.14, sz * 0.12];
          const p1 = [sx * 0.75, 0.14, sz * 0.95];
          const mid = [lerp(p0[0], p1[0], 0.45), 0.14, lerp(p0[2], p1[2], 0.45)];
          const d = [p1[0] - p0[0], 0, p1[2] - p0[2]];
          const l = Math.hypot(d[0], d[2]);
          car.add(rbox(0.22, 0.135, l * 0.62, 0.02), accent, { p: mid, r: aim(d) });
          car.add(rbox(0.16, 0.1, l * 0.5, 0.016), arm, { p: [lerp(p0[0], p1[0], 0.75), 0.14, lerp(p0[2], p1[2], 0.75)], r: aim(d) });
          for (const k of [0.25, 0.45, 0.65]) car.add(cyl(0.014, 0.01, 8), "metal.steel", { p: [lerp(p0[0], p1[0], k), 0.2075, lerp(p0[2], p1[2], k)] });
          car.add(cyl(0.05, 0.1, 12), "metal.dark", { p: [p0[0], 0.08, p0[2]] });
          car.add(cyl(0.07, 0.03, 16), "metal.dark", { p: [p1[0], 0.19, p1[2]] });
          car.add(cyl(0.025, 0.09, 10), "metal.steel", { p: [p1[0], 0.22, p1[2]] });
          car.add(cyl(0.095, 0.025, 20), "metal.dark", { p: [p1[0], 0.29, p1[2]] });
          car.add(cyl(0.085, 0.035, 20), pad, { p: [p1[0], 0.31, p1[2]] });
          for (let k = 0; k < 3; k++) car.add(rbox(0.15, 8e-3, 0.016, 3e-3), pad, { p: [p1[0], 0.347, p1[2] + (k - 1) * 0.04] });
        }
      }
      car.mark("lift", [0, 0.345, 0]);
      car.mark("top", [0, 0.345, 0]);
    }
  },
  bobsled: {
    desc: "Two-man bobsled, 2.7 m: one-colour fibreglass shell with a closed, domed nose cowl over the front 38 % (white race stripe down its centre line and a start-number plate on the nose), an open cockpit behind it and a tapered, open tail; two chrome runners standing 6 cm below the shell on struts with visible front (steering) and rear axle blocks, rubber nose bumper, 2 cm push bars with taped grips on both sides at the rear (0.85 m), steering rings (reins) and brake lever; nose +Z. Anchors seat, seat2, standOn (push-start spot behind), reins",
    category: "vehicles",
    tags: ["bobsled", "bobsleigh", "sled", "winter", "olympics", "ice", "track"],
    slots: { body: "paint.primary", stripe: "paint.white", trim: "paint.dark", inside: "plastic.grey", runner: "metal.chrome", axle: "metal.dark", grip: "rubber.black", tape: "paint.white", seat: "fabric.dark" },
    anchors: ["seat", "seat2", "standOn", "reins"],
    params: { number: 'start number on the nose plate (default "7")' },
    ao: 0.5,
    build(c) {
      const b = c.b;
      const L = 2.66;
      const z0 = -1.3;
      const trim = c.m("trim");
      const body = c.m("body");
      const zOf = (s) => z0 + s * L;
      const sOf = (z) => (z - z0) / L;
      const cowl0 = 0.62;
      const hw = (s) => {
        const base = 0.25 + 0.12 * Math.sin(Math.min(1, s / 0.6) * PI * 0.5);
        if (s < 0.72) return base;
        const k = (s - 0.72) / 0.28;
        return 0.37 * Math.sqrt(Math.max(4e-3, 1 - k * k)) * (1 - 0.25 * k * k);
      };
      const yb = (s) => 0.19 + 0.12 * Math.pow(Math.max(0, (s - 0.78) / 0.22), 2) + 0.05 * Math.pow(Math.max(0, (0.15 - s) / 0.15), 2);
      const D0 = 0.32;
      const Ds = (s) => D0 * (1 - 0.6 * Math.pow(Math.max(0, (s - 0.72) / 0.28), 1.4)) * (1 - 0.22 * Math.pow(Math.max(0, (0.25 - s) / 0.25), 1.2));
      const P = 0.4;
      const tub = (s, phi, inset = 0) => {
        const cx = Math.cos(phi);
        const sn = Math.sin(phi);
        const w = hw(s) - inset;
        const x = Math.sign(cx) * Math.pow(Math.abs(cx), P) * w;
        const y = yb(s) + inset + (Ds(s) - inset * 0.5) * (1 - Math.pow(Math.abs(sn), P));
        return [x, y, zOf(s)];
      };
      const wallX = (s, f) => {
        const sn = Math.pow(1 - f, 1 / P);
        return Math.pow(Math.sqrt(Math.max(0, 1 - sn * sn)), P) * hw(s);
      };
      b.add(surface(44, 14, (u, v) => tub(2e-3 + u * 0.996, PI + v * PI), { flip: true }), body);
      b.add(surface(30, 12, (u, v) => tub(2e-3 + u * (cowl0 - 2e-3), PI + v * PI, 0.014)), c.m("inside"));
      for (const side of [1, -1]) {
        const rim = [];
        for (let i = 0; i <= 18; i++) {
          const p = tub(2e-3 + i / 18 * (cowl0 - 2e-3), side > 0 ? TAU : PI, 7e-3);
          rim.push([p[0], p[1] + 4e-3, p[2]]);
        }
        b.add(sweep(rim, 0.016, { seg: 24, radial: 6, caps: "round" }), trim);
      }
      const back = [];
      for (let i = 0; i <= 16; i++) back.push(tub(2e-3, PI + i / 16 * PI, 7e-3));
      b.add(sweep(back, 0.016, { seg: 24, radial: 6, caps: "round" }), trim);
      const cowlPt = (s, v, lift = 0) => {
        const a = 2 * v - 1;
        const k = (s - cowl0) / (1 - cowl0);
        const bulge = 0.2 * Math.pow(Math.max(0, Math.sin(PI * (0.25 + 0.75 * k))), 0.6) * Math.pow(1 - k, 0.55);
        const w = hw(s);
        return [a * w, yb(s) + Ds(s) + bulge * Math.pow(1 - a * a, 0.8) + lift, zOf(s)];
      };
      b.add(surface(30, 16, (u, v) => cowlPt(lerp(cowl0, 0.998, u), v)), body);
      b.add(surface(16, 2, (u, t) => {
        const lo = tub(cowl0, PI + u * PI, 0.014);
        const w = hw(cowl0);
        const hi = cowlPt(cowl0, Math.min(1, Math.max(0, (lo[0] / w + 1) / 2)));
        return [lo[0], lerp(lo[1], hi[1], t), lo[2] + 4e-3];
      }, { flip: true }), c.m("inside"));
      const coam = [];
      for (let i = 0; i <= 16; i++) coam.push(cowlPt(cowl0, i / 16, 8e-3));
      b.add(sweep(coam, 0.022, { seg: 24, radial: 6, caps: "round" }), trim);
      b.add(surface(24, 2, (u, v) => cowlPt(lerp(cowl0 + 0.015, 0.985, u), 0.43 + v * 0.14, 4e-3)), c.m("stripe"));
      {
        const sN = 0.83;
        const p1 = cowlPt(sN - 0.02, 0.5);
        const p2 = cowlPt(sN + 0.02, 0.5);
        const beta = Math.atan2(-(p2[1] - p1[1]), p2[2] - p1[2]);
        const pN = cowlPt(sN, 0.5, 0.012);
        labelPlate(b.at({ p: pN, r: [-(PI / 2 - beta), 0, 0] }), { w: 0.2, h: 0.15, text: String(c.param("number", "7")), bg: "paint.white", fg: "ink", plate: trim });
      }
      b.add(ellipsoid(0.08, 0.055, 0.055, 14, 8), c.m("grip"), { p: [0, yb(0.99) + Ds(0.99) * 0.5, zOf(1) - 0.015] });
      const rx = 0.22;
      const zr0 = -1.22;
      const zr1 = 1.02;
      const axle2 = c.m("axle");
      for (const sx of [-1, 1]) {
        const x = sx * rx;
        b.add(sweep([[x, 0.024, zr0 - 0.03], [x, 0.026, zr0 + 0.05], [x, 0.024, 0], [x, 0.025, zr1 - 0.25], [x, 0.05, zr1], [x, 0.12, zr1 + 0.12], [x, 0.2, zr1 + 0.15]], () => [0.012, 0.024], { seg: 36, radial: 8, caps: "round", up: [0, 1, 0] }), c.m("runner"));
        b.add(sweep([[x, 0.064, zr0], [x, 0.064, zr1 - 0.25], [x, 0.082, zr1], [x, 0.13, zr1 + 0.08]], () => [0.022, 0.02], { seg: 24, radial: 6, caps: "round", up: [0, 1, 0] }), axle2);
        for (const z of [-0.62, -0.2, 0.25]) {
          const top = yb(sOf(z)) + 0.01;
          b.add(rbox(0.03, top - 0.07, 0.06, 8e-3), axle2, { p: [x * 0.95, (top + 0.07) / 2, z], r: [0, 0, sx * 0.08] });
          b.add(rbox(0.05, 0.03, 0.09, 8e-3), axle2, { p: [x, 0.085, z] });
        }
      }
      for (const [az, w] of [[0.72, 0.16], [-0.98, 0.14]]) {
        const yTop = yb(sOf(az));
        const hh = yTop - 0.07;
        b.add(rbox(rx * 2 + 0.06, 0.06, w, 0.015), axle2, { p: [0, 0.1, az] });
        for (const sx of [-1, 1]) {
          b.add(rbox(0.07, 0.1, w + 0.04, 0.015), axle2, { p: [sx * rx, 0.09, az] });
          b.add(xcyl(0.03, 0.02, 12), "metal.steel", { p: [sx * (rx + 0.045), 0.09, az] });
        }
        b.add(rbox(0.16, hh, w * 0.8, 0.012), axle2, { p: [0, 0.07 + hh / 2, az] });
        b.add(rbox(0.17, 0.02, w * 0.85, 5e-3), c.m("stripe"), { p: [0, 0.13, az] });
      }
      for (const side of [1, -1]) {
        const s = 0.08;
        const x0 = side * (wallX(s, 0.8) + 4e-3);
        const y0 = yb(s) + Ds(s) * 0.8;
        const z = zOf(s);
        const gx = side * 0.4;
        const gy = 0.85;
        b.add(xcyl(0.03, 0.035, 12), "metal.steel", { p: [x0 + side * 0.014, y0, z] });
        const top = [gx, gy, z + 0.05];
        b.add(sweep([[x0 + side * 0.02, y0, z], [side * 0.37, y0 + 0.1, z + 0.04], top], 0.02, { seg: 12, radial: 10, caps: "round" }), "metal.steel");
        b.add(rod(top, [gx, gy, z - 0.3], 0.02, 0.02, 10), "metal.steel");
        b.add(rod([gx, gy, z - 0.04], [gx, gy, z - 0.33], 0.028, 0.028, 12), c.m("grip"));
        for (const dz of [-0.07, -0.15, -0.23, -0.31]) b.add(torus(0.028, 6e-3, 5, 14), c.m("tape"), { p: [gx, gy, z + dz] });
        b.add(sphere(0.026, 10, 6), trim, { p: [gx, gy, z - 0.335] });
      }
      for (const side of [1, -1]) {
        const s = 0.8;
        const x0 = side * (wallX(s, 0.75) + 4e-3);
        const y0 = yb(s) + Ds(s) * 0.75;
        const z = zOf(s);
        b.add(xcyl(0.026, 0.03, 12), "metal.steel", { p: [x0 + side * 0.012, y0, z] });
        const g0 = [x0 + side * 0.11, y0 + 0.03, z];
        b.add(rod([x0 + side * 0.03, y0, z], g0, 0.016, 0.016, 8), "metal.steel");
        b.add(rod(g0, [g0[0], g0[1], z - 0.2], 0.022, 0.022, 10), c.m("grip"));
        b.add(sphere(0.022, 10, 6), trim, { p: [g0[0], g0[1], z - 0.205] });
      }
      const fy = yb(0.5) + 0.014;
      b.add(rbox(0.42, 0.06, 0.5, 0.02), c.m("seat"), { p: [0, fy + 0.03, 0.12] });
      b.add(rbox(0.4, 0.06, 0.5, 0.02), c.m("seat"), { p: [0, fy + 0.03, -0.55] });
      b.add(rbox(0.38, 0.2, 0.04, 0.015), c.m("seat"), { p: [0, fy + 0.16, -0.17], r: [-0.2, 0, 0] });
      b.mark("seat", [0, fy + 0.06, 0.12]);
      b.mark("seat2", [0, fy + 0.06, -0.55]);
      const rz2 = zOf(cowl0) - 0.04;
      const rY = yb(cowl0) + D0 - 0.06;
      for (const sx of [-1, 1]) {
        rope(b, { a: [sx * 0.2, rY + 0.06, rz2 + 0.12], b: [sx * 0.14, rY - 0.05, rz2 - 0.08], sag: 0.03, r: 9e-3, look: "rubber.black" });
        b.add(torus(0.045, 9e-3, 6, 16).rotateX(PI / 2 - 0.6), "metal.chrome", { p: [sx * 0.14, rY - 0.05, rz2 - 0.11] });
      }
      b.mark("reins", [0, rY - 0.05, rz2 - 0.11]);
      b.add(rod([0, fy + 0.02, -0.95], [0, fy + 0.3, -1], 0.014, 0.014, 8), "metal.dark");
      b.add(sphere(0.028, 10, 8), c.m("stripe"), { p: [0, fy + 0.31, -1] });
      b.mark("standOn", [0, 0, -1.7]);
    }
  },
  dogSled: {
    desc: "Basket dog sled, 2.6 m, with a 4-dog team (grey and white huskies with face masks, shoulder 0.58 m, darker saddle-marked coats, in bright orange harnesses on a 2.4 cm red gangline with tug and neck lines): ash runners with bright ribbed foot pads and a front brushbow, slatted bed with a sled bag, handlebar bow with a musher line to the gangline, claw brake; team pulls towards +Z. Anchors standOn (musher on the footboards), reins (handlebar), seat (in the basket)",
    category: "vehicles",
    tags: ["dog sled", "sled", "sleigh", "husky", "mushing", "snow", "winter", "race", "iditarod"],
    slots: { wood: "wood.light", runner: "wood.mid", bag: "fabric.primary", strap: "fabric.dark", gangline: "paint.primary", metal: "metal.dark", dog: "hair.grey", dogBelly: "paint.white", saddle: "hair.black", harness: "rubber.accent", pad: "paint.accent" },
    anchors: ["standOn", "reins", "seat"],
    heroScale: 1.2,
    params: { dogs: "number of dogs (0, 2, 4 or 6; default 4)" },
    budget: "large",
    ao: 0.6,
    gallery: { solo: { params: { dogs: 0 } } },
    build(c) {
      const b = c.b;
      const wood = c.m("wood");
      const run = c.m("runner");
      const rx = 0.27;
      for (const sx of [-1, 1]) {
        const x = sx * rx;
        b.add(sweep([[x, 0.02, -1.62], [x, 0.018, -0.6], [x, 0.02, 0.5], [x, 0.08, 0.86], [x, 0.3, 1], [x, 0.45, 0.92]], () => [0.016, 0.02], { seg: 40, radial: 6, caps: "round", up: [0, 1, 0] }), run);
        b.add(rbox(0.07, 0.016, 0.5, 6e-3), c.m("pad"), { p: [x, 0.046, -1.36] });
        for (let k = 0; k < 6; k++) b.add(rbox(0.066, 6e-3, 0.02, 2e-3), "rubber.black", { p: [x, 0.056, -1.56 + k * 0.08] });
        for (const z of [-1.18, -0.6, 0, 0.5]) b.add(rod([x, 0.03, z], [x * 0.98, 0.32, z], 0.016, 0.014, 8), wood);
        b.add(sweep([[x, 0.47, -1.18], [x, 0.47, 0], [x, 0.44, 0.6], [x * 0.9, 0.44, 0.92]], 0.014, { seg: 20, radial: 6, caps: "round" }), wood);
        for (const z of [-0.6, 0, 0.5]) b.add(rod([x * 0.98, 0.3, z], [x, 0.47, z], 0.012, 0.012, 6), wood);
      }
      b.add(sweep([[-rx, 0.45, 0.92], [-0.18, 0.5, 1.06], [0.18, 0.5, 1.06], [rx, 0.45, 0.92]], 0.016, { seg: 16, radial: 6, caps: "round" }), wood);
      b.add(sweep([[-rx, 0.06, 0.8], [-rx * 0.85, 0.16, 1.1], [-0.12, 0.22, 1.22], [0.12, 0.22, 1.22], [rx * 0.85, 0.16, 1.1], [rx, 0.06, 0.8]], 0.024, { seg: 30, radial: 8, caps: "round" }), "wood.dark");
      for (const sx of [-1, 1]) b.add(torus(0.03, 7e-3, 4, 10), c.m("strap"), { p: [sx * rx, 0.07, 0.82], r: [0, PI / 2, 0] });
      for (let i = 0; i < 12; i++) b.add(rbox(rx * 2 + 0.05, 0.016, 0.1, 5e-3), wood, { p: [0, 0.32, -1.12 + i * 0.145] });
      for (const z of [-1.18, -0.6, 0, 0.5]) b.add(rod([-rx, 0.12, z], [rx, 0.12, z], 0.012, 0.012, 6), wood);
      b.add(sweep([[-rx, 0.47, -1.18], [-rx, 0.8, -1.26], [-0.2, 1, -1.3], [0.2, 1, -1.3], [rx, 0.8, -1.26], [rx, 0.47, -1.18]], 0.022, { seg: 30, radial: 8, caps: "round" }), wood);
      b.add(sweep([[-0.16, 1, -1.3], [0.16, 1, -1.3]], 0.027, { seg: 4, radial: 10, caps: "round" }), "leather");
      b.mark("reins", [0, 1, -1.3]);
      const bz0 = -1.04;
      const bz1 = 0.14;
      b.add(rbox(0.5, 0.17, bz1 - bz0, 0.05), c.m("bag"), { p: [0, 0.33 + 0.085, (bz0 + bz1) / 2] });
      b.add(sweep([[0, 0.49, bz0 + 0.06], [0, 0.49, bz1 - 0.06]], () => [0.25, 0.11], { seg: 4, radial: 14, caps: "round", up: [0, 1, 0] }), c.m("bag"));
      for (const z of [-0.85, -0.45, -0.05]) {
        const arc = [[-0.2525, 0.34, z]];
        for (let i = 0; i <= 10; i++) {
          const a = PI - i / 10 * PI;
          arc.push([Math.cos(a) * 0.2525, 0.49 + Math.sin(a) * 0.1125, z]);
        }
        arc.push([0.2525, 0.34, z]);
        b.add(sweep(arc, () => [0.022, 4e-3], { seg: 24, radial: 4, curve: "linear" }), c.m("strap"));
        for (const sx of [-1, 1]) b.add(rbox(0.01, 0.04, 0.05, 4e-3), "metal.brass", { p: [sx * 0.257, 0.42, z] });
      }
      b.mark("seat", [0, 0.6, -0.3]);
      b.add(rod([-rx + 0.02, 0.1, -1.16], [rx - 0.02, 0.1, -1.16], 0.014, 0.014, 8), c.m("metal"));
      b.add(rbox(0.22, 0.03, 0.42, 0.01), c.m("metal"), { p: [0, 0.1, -1.38], r: [0.06, 0, 0] });
      b.add(rbox(0.18, 0.012, 0.16, 5e-3), "rubber.black", { p: [0, 0.12, -1.45], r: [0.06, 0, 0] });
      for (const sx of [-1, 1]) b.add(sweep([[sx * 0.08, 0.1, -1.52], [sx * 0.08, 0.06, -1.6], [sx * 0.08, 4e-3, -1.6]], (t) => 0.02 - 0.014 * t, { seg: 8, radial: 6, caps: "round" }), "metal.steel");
      b.add(sweep([[0, 0.11, -1.2], [0, 0.4, -1.24], [0, 0.47, -1.18]], 0.01, { seg: 8, radial: 5, caps: "round" }), "metal.steel");
      b.mark("standOn", [0, 0.05, -1.36]);
      const dogs = Math.max(0, Math.min(6, Math.round(c.param("dogs", 4) / 2) * 2));
      const gang = c.m("gangline", 13119530);
      const harness = c.m("harness", 16747036);
      if (dogs > 0) {
        const pairs = dogs / 2;
        const dx = 0.36;
        const z0 = 2.05;
        const pitch = 1.2;
        const front = z0 + (pairs - 1) * pitch + 0.75;
        const gy = 0.5;
        b.add(sweep([[-0.2, 0.42, 1.04], [0, 0.48, 1.42], [0.2, 0.42, 1.04]], 0.016, { seg: 12, radial: 6, caps: "round" }), gang);
        b.add(torus(0.025, 6e-3, 5, 12), "metal.steel", { p: [0, 0.48, 1.44], r: [0, PI / 2, 0] });
        rope(b, { a: [0, 0.48, 1.46], b: [0, gy, front], sag: 0.05, r: 0.022, look: gang, seg: 30 });
        rope(b, { a: [0.1, 0.99, -1.3], b: [0.02, 0.49, 1.42], sag: 0.06, r: 0.012, look: gang, seg: 24 });
        const gl = (zz) => {
          const t = (zz - 1.46) / (front - 1.46);
          return [0, lerp(0.48, gy, t) - 0.05 * 4 * t * (1 - t), zz];
        };
        const coats = [c.slot("dog"), 7037530, 9071180, 5591115, 8025198, 4603706];
        for (let p = 0; p < pairs; p++) {
          const z = z0 + p * pitch;
          for (const sx of [-1, 1]) {
            const i = p * 2 + (sx > 0 ? 0 : 1);
            const yaw = -sx * 0.06 + [0.05, -0.04, 0.09, -0.07, 0.02, -0.1][i % 6];
            const ds = [1, 0.93, 1.05, 0.96, 1.02, 0.9][i % 6];
            const tug0 = husky(b.at({ p: [sx * dx, 0, z], r: [0, yaw, 0], s: ds }), { coat: coats[i % coats.length], saddle: c.m("saddle", 3881270), light: c.m("dogBelly"), harness, stride: [0.9, -0.6, 0.3, -1, 0.7, -0.3][i % 6], head: [0, 0.18, -0.12, 0.1, -0.2, 0.06][i % 6] });
            const tug = [tug0[0] * ds, tug0[1] * ds, tug0[2] * ds];
            const tp = [sx * dx + tug[2] * Math.sin(yaw), tug[1], z + tug[2] * Math.cos(yaw)];
            b.add(sweep([tp, [sx * dx * 0.55, tug[1] - 0.04, z - 0.5], gl(z - 0.7)], 0.016, { seg: 10, radial: 6, caps: "round" }), gang);
            b.add(sweep([[sx * (dx - 0.06), 0.66 * ds, z + 0.3 * ds], gl(z + 0.42)], 0.013, { seg: 4, radial: 6, caps: "round" }), gang);
          }
        }
      }
    }
  },
  pirateShip: {
    desc: `Pirate ship (sloop), 16.5 m hull: planked hull with a gilded wale and gun ports, deck with six cannons, raised quarterdeck with the ship's wheel, two masts with square sails, bowsprit, rigging, stern gallery with lanterns and a flag; bow +Z. Variants player / enemy (dark hull, black sails, skull flag). State sink 0..1 lowers (2 m), rolls 15 degrees and pitches the bow down (part "ship"); above 0.3 the sails tear, the fore topmast breaks (part foreTop) and the ship chars. Anchors deck, standOn, muzzle (+ muzzle1..5, +Z = fire), aimWheel (wheel part, spins on rotation.z), sails (part), bow, stern`,
    category: "vehicles",
    tags: ["pirate ship", "ship", "galleon", "sailing", "boat", "cannon", "battle", "pirate", "sloop"],
    variants: ["player", "enemy"],
    slots: { hull: "wood.mid", deck: "wood.light", trim: "metal.gold", sail: "fabric.light", mast: "wood.dark", iron: "metal.iron", flag: "paint.primary", rope: "straw" },
    anchors: ["deck", "standOn", "muzzle", "aimWheel", "sails", "bow", "stern"],
    budget: "large",
    states: {
      sink: {
        desc: "sinking 0 (afloat) .. 1 (keel 3 m down, listing)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const s = obj.getObjectByName("ship");
          if (!s) return;
          const t = Math.min(1, Math.max(0, Number(v)));
          s.position.y = -2 * t;
          s.rotation.x = 0.12 * t;
          s.rotation.z = 0.26 * t;
          const wreck = t > 0.3;
          for (const n of ["sails", "foreSails", "foreStays"]) {
            const o = obj.getObjectByName(n);
            if (o) o.visible = !wreck;
          }
          for (const n of ["sailsTorn", "foreSailsTorn", "wetBand"]) {
            const o = obj.getObjectByName(n);
            if (o) o.visible = wreck;
          }
          const ft = obj.getObjectByName("foreTop");
          if (ft) {
            ft.rotation.z = wreck ? 1.95 : 0;
            ft.rotation.x = wreck ? -0.12 : 0;
          }
          charObject(s, wreck);
          const sea = obj.getObjectByName("sea") ?? (wreck ? wreckSea(obj) : void 0);
          if (sea) sea.visible = wreck;
        }
      }
    },
    gallery: { enemy: { variant: "enemy" }, sinking: { variant: "enemy", state: { sink: 1 } } },
    build(c) {
      const enemy = c.variant === "enemy";
      const ship = c.b.part("ship");
      const hullLook = c.m("hull", enemy ? 3812130 : "wood.mid");
      const deckLook = c.m("deck");
      const mast = c.m("mast");
      const trim = c.m("trim");
      const sail = c.m("sail", enemy ? "fabric.dark" : "fabric.light");
      const ropeL = c.m("rope");
      const H = hull(ship, { len: 16.5, beam: 4.2, depth: 2.6, sheerBow: 0.9, sheerStern: 1.4, rocker: 0.15, fullness: 0.8, flat: 0.35, look: hullLook, inside: deckLook, rim: trim, t: 0.09, res: [30, 10], anchors: false });
      const dy = 1.9;
      const hwAt = (s, y) => Math.min(H.halfWidth(s, 1, y), H.halfWidth(s, -1, y));
      const deck = surface(28, 4, (u, v) => {
        const s = 0.03 + u * 0.94;
        return [H.centre(s) + (2 * v - 1) * hwAt(s, dy) * 0.985, dy, H.z(s)];
      });
      tint(deck, (x) => frac(x * 3.2) < 0.06 ? 0.75 : 1);
      ship.add(deck, deckLook);
      const hullLine = (side, yy, off, s0 = 0.04, s1 = 0.96) => {
        const line = [];
        for (let i = 0; i <= 30; i++) {
          const s = s0 + i / 30 * (s1 - s0);
          line.push([side * (H.halfWidth(s, side, yy) + off), yy, H.z(s)]);
        }
        return line;
      };
      const portY = dy + 0.42;
      for (const side of [1, -1]) {
        ship.add(sweep(hullLine(side, portY, 0.045, 0.1, 0.9), () => [0.03, 0.3], { seg: 16, radial: 4, caps: "round", up: [0, 1, 0] }), "paint.dark");
        ship.add(sweep(hullLine(side, 1.6, 0.03, 0.06, 0.94), () => [0.03, 0.22], { seg: 16, radial: 4, caps: "round", up: [0, 1, 0] }), "paint.dark");
        for (const yy of [portY + 0.33, portY - 0.33]) ship.add(sweep(hullLine(side, yy, 0.06, 0.06, 0.94), () => [0.035, 0.04], { seg: 16, radial: 4, caps: "round", up: [0, 1, 0] }), "lacquer.red");
        ship.add(sweep(hullLine(side, 1.2, 0.01), 0.04, { seg: 16, radial: 5, caps: "round" }), trim);
      }
      {
        const wet = ship.part("wetBand");
        const wetLook = M(1320491, "gloss");
        const cz = Math.cos(0.26);
        const sz0 = Math.sin(0.26);
        const cx0 = Math.cos(0.12);
        const sx0 = Math.sin(0.12);
        for (const side of [1, -1]) {
          const line = [];
          for (let i = 0; i <= 24; i++) {
            const s = 0.04 + i / 24 * 0.92;
            const z = H.z(s);
            let y = 2;
            let x = 0;
            for (let it = 0; it < 3; it++) {
              x = side * (H.halfWidth(s, side, Math.min(y, H.sheer(s) - 0.1)) + 0.05);
              y = ((2 + z * sx0) / cx0 - x * sz0) / cz + 0.12;
            }
            line.push([x, Math.min(y, H.sheer(s) - 0.1), z]);
          }
          wet.add(sweep(line, () => [0.035, 0.26], { seg: 20, radial: 4, caps: "round", up: [0, 1, 0] }), wetLook);
        }
      }
      const qy = 2.75;
      const qs = 0.25;
      const qd = surface(12, 4, (u, v) => {
        const s = 0.025 + u * (qs - 0.025);
        return [(2 * v - 1) * hwAt(s, qy) * 0.98, qy, H.z(s)];
      });
      ship.add(qd, deckLook);
      const qw = hwAt(qs, qy) * 2;
      ship.add(rbox(qw, qy - dy, 0.12, 0.03), hullLook, { p: [0, (qy + dy) / 2, H.z(qs)] });
      ship.add(rbox(qw + 0.04, 0.08, 0.16, 0.02), trim, { p: [0, qy, H.z(qs)] });
      for (let i = 0; i <= 6; i++) ship.add(cbox(0.07, 0.75, 0.07), mast, { p: [-qw / 2 + i * qw / 6, qy + 0.375, H.z(qs) - 0.05] });
      ship.add(rbox(qw, 0.06, 0.1, 0.02), mast, { p: [0, qy + 0.78, H.z(qs) - 0.05] });
      ship.add(rbox(0.9, 0.06, 0.6, 0.02), mast, { p: [qw / 2 - 0.6, (qy + dy) / 2, H.z(qs) + 0.5], r: [0.9, 0, 0] });
      const sz = H.z(0.02);
      ship.add(rbox(2, 1.2, 0.5, 0.06), hullLook, { p: [0, qy + 0.1, sz + 0.25] });
      for (let i = -2; i <= 2; i++) {
        ship.add(rbox(0.28, 0.4, 0.04, 0.02), "glow.warm", { p: [i * 0.36, qy + 0.15, sz - 0.01] });
        ship.add(cbox(0.34, 0.46, 0.03), trim, { p: [i * 0.36, qy + 0.15, sz - 2e-3] });
        ship.add(cbox(0.02, 0.4, 0.05), "paint.dark", { p: [i * 0.36, qy + 0.15, sz - 0.015] });
      }
      ship.add(rbox(2.3, 0.07, 0.5, 0.02), mast, { p: [0, qy - 0.2, sz - 0.2] });
      ship.add(rbox(2.3, 0.06, 0.08, 0.02), "lacquer.red", { p: [0, qy + 0.12 - 0.08, sz - 0.42] });
      for (let i = 0; i <= 10; i++) ship.add(cbox(0.035, 0.19, 0.035), trim, { p: [-1.1 + i * 0.22, qy - 0.075, sz - 0.42] });
      for (const sx of [-1, 1]) ship.add(rbox(0.06, 0.3, 0.5, 0.02), mast, { p: [sx * 1.14, qy - 0.06, sz - 0.2] });
      ship.add(rbox(2.1, 0.08, 0.06, 0.02), trim, { p: [0, qy + 0.72, sz] });
      for (const sx of [-1, 1]) {
        ship.add(rod([sx * 0.9, qy + 0.7, sz + 0.1], [sx * 0.9, qy + 1.3, sz - 0.1], 0.03, 0.03, 6), c.m("iron"));
        ship.add(rbox(0.18, 0.26, 0.18, 0.04), "glow.warm", { p: [sx * 0.9, qy + 1.42, sz - 0.12] });
        ship.add(cyl(0.12, 0.08, 4, 0.02), c.m("iron"), { p: [sx * 0.9, qy + 1.55, sz - 0.12] });
      }
      ship.mark("stern", [0, qy, sz]);
      const wz = H.z(0.17);
      ship.add(rbox(0.28, 0.85, 0.3, 0.05), mast, { p: [0, qy + 0.425, wz] });
      wheel(ship.at({ p: [0, qy + 1.05, wz + 0.2], r: [0, PI / 2, 0] }), { r: 0.6, style: "ship", look: c.m("mast"), rim: trim, name: "aimWheel" });
      ship.mark("standOn", [0, qy, wz - 0.6]);
      ship.mark("deck", [0, dy, 0]);
      const cs = [0.38, 0.52, 0.66];
      let ci = 0;
      for (const side of [-1, 1]) {
        for (const s of cs) {
          const pz = H.z(s);
          const hw = H.halfWidth(s, side, dy + 0.4);
          ship.add(rbox(0.03, 0.56, 0.62, 0.012), "lacquer.red", { p: [side * (hw + 0.085), dy + 0.42, pz] });
          ship.add(cbox(0.03, 0.42, 0.48), "ink", { p: [side * (hw + 0.092), dy + 0.42, pz] });
          ship.add(rbox(0.04, 0.46, 0.52, 0.012), mast, { p: [side * (hw + 0.17), dy + 0.82, pz], r: [0, 0, side * 0.7] });
          cannonModel(ship.at({ p: [side * (hw - 0.7), dy, pz], r: [0, side * PI / 2, 0] }), { wood: c.m("mast"), iron: c.m("iron"), brass: trim, name: `barrel${ci}`, muzzle: ci === 0 ? "muzzle" : `muzzle${ci}`, s: 0.85, lite: true });
          ci++;
        }
      }
      const masts = [[0.5, 15.5, 1], [0.77, 13.5, 0.86]];
      const brk = 6;
      for (const [s, top, k] of masts) {
        const z = H.z(s);
        const fore = s !== 0.5;
        const ft = fore ? ship.part("foreTop", { p: [0, brk, z] }) : null;
        const up = ft ? ft.at({ p: [0, -brk, -z] }) : ship;
        const sl = ft ? ft.part("foreSails", { p: [0, -brk, -z] }) : ship.part("sails");
        const torn = ft ? ft.part("foreSailsTorn", { p: [0, -brk, -z] }) : ship.part("sailsTorn");
        if (fore) {
          ship.add(rod([0, dy - 0.2, z], [0, brk + 0.05, z], 0.2 * k, 0.2 * k - 0.09 * k * (brk - dy) / (top - dy), 12), mast);
          const r0 = 0.2 * k - 0.09 * k * (brk - dy) / (top - dy);
          up.add(rod([0, brk - 0.05, z], [0, top, z], r0, 0.11 * k, 12), mast);
          up.add(cyl(r0 + 0.04, 0.16, 12), "metal.iron", { p: [0, brk - 0.08, z] });
        } else ship.add(rod([0, dy - 0.2, z], [0, top, z], 0.2 * k, 0.11 * k, 12), mast);
        up.add(rbox(1.2 * k, 0.18, 1 * k, 0.04), mast, { p: [0, 9.6 * k + 0.6, z] });
        const yards = [[6.2 * k + 0.6, 5.9 * k, 2.8 * k], [10.1 * k + 0.7, 4.7 * k, 3.4 * k], [13.4 * k + 0.6, 3.3 * k, 2.6 * k]];
        for (const [y, w, h] of yards) {
          up.add(rod([-w / 2, y, z + 0.25], [w / 2, y, z + 0.25], 0.08 * k, 0.08 * k, 8), mast);
          cloth(sl.at({ p: [0, y - 0.08, z + 0.32], r: [-0.12, 0, 0] }), { w: w * 0.94, h, look: sail, billow: 0.5 * k + 0.1 * h, wave: 0.04, res: [10, 5], seed: Math.round(y) });
          cloth(torn.at({ p: [0, y - 0.08, z + 0.32], r: [-0.06, 0, 0] }), { w: w * 0.94, h: h * 0.62, look: sail, billow: 0.2 * k, wave: 0.12, waves: 3, scallops: 4, scallopDepth: h * 0.3, res: [12, 4], seed: Math.round(y) + 7 });
        }
        for (const side of [-1, 1]) {
          for (const ds of [-0.05, 0, 0.05]) {
            const ss = s + ds;
            up.add(rod([side * 0.25, 10 * k, z], [side * (H.halfWidth(ss, side) + 0.05), H.sheer(ss), H.z(ss)], 0.022, 0.022, 4), ropeL);
          }
        }
        up.mark(fore ? "foreMastTop" : "mainTop", [0, top, z]);
      }
      for (const s of [0.42, 0.61]) {
        const z = H.z(s);
        ship.add(rbox(1.3, 0.18, 1.1, 0.03), mast, { p: [0, dy + 0.09, z] });
        ship.add(rbox(1.14, 0.03, 0.94, 0.01), "ink", { p: [0, dy + 0.17, z] });
        for (let i = 0; i < 6; i++) ship.add(cbox(1.1, 0.04, 0.04), deckLook, { p: [0, dy + 0.19, z - 0.42 + i * 0.168] });
        for (let i = 0; i < 7; i++) ship.add(cbox(0.04, 0.035, 0.9), deckLook, { p: [-0.51 + i * 0.17, dy + 0.2, z] });
      }
      const cpz = H.z(0.3);
      ship.add(lathe([[0, 0], [0.42, 0], [0.42, 0.08], [0.3, 0.12], [0.26, 0.6], [0.34, 0.66], [0.34, 0.8], [0, 0.8]], 12, 40), mast, { p: [0, dy, cpz] });
      ship.add(torus(0.27, 0.025, 5, 16).rotateX(PI / 2), "metal.iron", { p: [0, dy + 0.35, cpz] });
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * TAU;
        ship.add(rod([Math.cos(a) * 0.3, dy + 0.72, cpz + Math.sin(a) * 0.3], [Math.cos(a) * 1, dy + 0.72, cpz + Math.sin(a) * 1], 0.03, 0.026, 6), deckLook);
      }
      const barrelProf = [[0, 0], [0.24, 0], [0.29, 0.2], [0.3, 0.4], [0.29, 0.6], [0.24, 0.8], [0, 0.8]];
      for (const [x, zz, yy] of [[-0.9, 0.86, 0], [-1.05, 0.83, 0], [0.95, 0.85, 0], [-0.97, 0.845, 0.8]]) {
        const pz = H.z(zz);
        ship.add(lathe(barrelProf, 10, 40), "wood.mid", { p: [x, dy + yy, pz] });
        for (const hy of [0.15, 0.65]) ship.add(torus(0.275, 0.014, 3, 10).rotateX(PI / 2), "metal.iron", { p: [x, dy + yy + hy, pz] });
      }
      const bs = 0.99;
      const bp = [0, H.sheer(bs) - 0.1, H.z(bs)];
      const tip = [0, bp[1] + 1.4, bp[2] + 4.2];
      ship.add(rod([0, H.sheer(0.9) - 0.2, H.z(0.9)], tip, 0.16, 0.08, 10), mast);
      const foreUp = ship.part("foreStays");
      foreUp.add(rod([0, 13.2, H.z(0.77)], tip, 0.022, 0.022, 4), ropeL);
      foreUp.add(rod([0, 15, H.z(0.5)], [0, 10.5, H.z(0.77)], 0.022, 0.022, 4), ropeL);
      ship.add(rod([0, 15, H.z(0.5)], [0, qy + 0.8, H.z(0.08)], 0.022, 0.022, 4), ropeL);
      ship.mark("bow", tip);
      ship.add(sweep([[0, H.sheer(0.97) - 0.6, H.z(0.97) + 0.1], [0, H.sheer(0.98) - 0.2, H.z(0.98) + 0.5], [0, H.sheer(0.99) + 0.1, H.z(0.99) + 0.75]], (t) => 0.12 - 0.05 * t, { seg: 10, radial: 8, caps: "round" }), trim);
      const fz = H.z(0.5);
      const flag = ship.at({ p: [0, 15.2, fz - 0.84], r: [0, PI / 2, 0] });
      cloth(flag, { w: 1.4, h: 0.9, look: enemy ? "paint.dark" : c.m("flag"), pin: "left", wave: enemy ? 0.03 : 0.08, waves: 2, res: [10, 6] });
      if (enemy) {
        for (const f of [1, -1]) {
          const fz2 = f * 0.07;
          flag.add(sphere(0.17, 10, 6).scale(1, 1.05, 0.18), "paint.white", { p: [0, -0.36, fz2] });
          flag.add(cbox(0.16, 0.1, 0.04), "paint.white", { p: [0, -0.5, fz2] });
          for (const ex of [-0.065, 0.065]) flag.add(sphere(0.042, 6, 4).scale(1, 1, 0.3), "ink", { p: [ex, -0.37, fz2 + f * 0.025] });
          flag.add(cbox(0.62, 0.065, 0.025), "paint.white", { p: [0, -0.66, fz2], r: [0, 0, 0.55] });
          flag.add(cbox(0.62, 0.065, 0.025), "paint.white", { p: [0, -0.66, fz2], r: [0, 0, -0.55] });
        }
      }
    }
  },
  shipCannon: {
    desc: "Ship's cannon, 1.3 m: cast-iron barrel with a brass ring on a wooden truck carriage with four wheels, plus a stack of cannonballs. State elevation 0..1 tilts the barrel (part barrel); anchor muzzle (+Z = fire direction)",
    category: "game",
    tags: ["cannon", "pirate", "ship", "artillery", "fire", "battle", "fort"],
    slots: { wood: "wood.mid", iron: "metal.iron", brass: "metal.brass" },
    anchors: ["muzzle", "grip"],
    heroScale: 1,
    states: {
      elevation: {
        desc: "barrel elevation 0 (level) .. 1 (about 20 degrees up)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const b = obj.getObjectByName("barrel");
          if (b) b.rotation.x = -0.35 * Math.min(1, Math.max(0, Number(v)));
        }
      }
    },
    gallery: { raised: { state: { elevation: 1 } } },
    build(c) {
      const b = c.b;
      cannonModel(b, { wood: c.m("wood"), iron: c.m("iron"), brass: c.m("brass") });
      b.add(rod([0.19, 0.05, -0.39], [0.23, 0.5, -0.72], 0.018, 0.018, 8), c.m("wood"));
      b.mark("grip", [0.222, 0.41, -0.654], gripRot([0, -0.81, 0.59], [0, 0.59, 0.81]));
      const bl = [[-0.5, 0.075, 0.3], [-0.5, 0.075, 0.15], [-0.64, 0.075, 0.225], [-0.55, 0.19, 0.225]];
      for (const [x, y, z] of bl) b.add(sphere(0.075, 14, 10), c.m("iron"), { p: [x, y, z] });
    }
  },
  spaceship: {
    desc: "Small spaceship: 9 m shuttle (white hull with gunmetal heat tiles, a cheat-line stripe and panel seams, delta wings, tail fin, three large glowing engines, dorsal docking collar) or 7 m fighter (black with white and orange panels, swept wings with wingtip cannons, glowing canopy rim, twin fins); on sturdy landing legs with foot pads, nose +Z; the shuttle has lofted 15 cm airfoil wings with grey leading edges and dark elevons, the docking collar a glow.interact rim, the plumes are a core cone plus three crossed flame planes. State thrust 0..1 scales the engine plumes. Anchors eye (pilot eye), seat, dockingPort (+Z = out), aim",
    category: "vehicles",
    tags: ["spaceship", "shuttle", "fighter", "space", "rocket", "starship", "docking", "sci-fi"],
    variants: ["shuttle", "fighter"],
    slots: { body: "paint.white", trim: "paint.dark", accent: "paint.primary", glass: "glass.tinted", engine: "metal.dark", glow: "glow.interact" },
    anchors: ["eye", "seat", "dockingPort", "aim"],
    budget: "large",
    states: {
      thrust: {
        desc: "engine plume length 0..1",
        default: 0.4,
        range: [0, 1],
        apply: (obj, v) => {
          const p = obj.getObjectByName("thrust");
          if (!p) return;
          const t = Math.min(1, Math.max(0, Number(v)));
          p.visible = t > 0.01;
          p.scale.set(1, 1, Math.max(0.01, t));
        }
      }
    },
    gallery: { fighter: { variant: "fighter", state: { thrust: 1 } } },
    build(c) {
      const b = c.b;
      const fighter = c.variant === "fighter";
      const body = c.m("body", fighter ? "paint.dark" : "paint.white");
      const trim = c.m("trim", fighter ? "metal.dark" : "paint.dark");
      const accent = c.m("accent", fighter ? "paint.accent" : "paint.primary");
      const glow = c.m("glow", fighter ? "glow.hot" : "glow.interact");
      const eng = c.m("engine");
      const z0 = fighter ? -3.2 : -4.2;
      const z1 = fighter ? 3.7 : 4.6;
      const rx = fighter ? 0.72 : 1.25;
      const ry = fighter ? 0.58 : 1.15;
      const cy = fighter ? 1.45 : 1.95;
      const noseStart = fighter ? 0.5 : 0.68;
      const sec = (t) => {
        const f = t < noseStart ? 1 : Math.sqrt(Math.max(0.015, 1 - Math.pow((t - noseStart) / (1 - noseStart), 2)));
        const tail = 0.86 + 0.14 * Math.min(1, t / 0.15);
        return [rx * f * tail, ry * f * tail];
      };
      b.add(sweep([[0, cy, z0], [0, cy, z1]], sec, { seg: 28, radial: 18, caps: [true, "round"], up: [0, 1, 0] }), body);
      for (const t of fighter ? [0.3] : []) {
        const [ax, ay] = sec(t);
        const z = lerp(z0, z1, t);
        const ring = [];
        for (let i = 0; i < 24; i++) ring.push([Math.cos(i / 24 * TAU) * (ax + 0.01), cy + Math.sin(i / 24 * TAU) * (ay + 0.01), z]);
        b.add(sweep(ring, () => [0.012, 0.12], { closed: true, seg: 24, radial: 4, up: [0, 0, 1] }), accent);
      }
      if (!fighter) {
        const tileLook = "metal.dark";
        const shell = (t0, t1, a0, a1, nu, nv) => surface(nu, nv, (u, v) => {
          const t = lerp(t0, t1, u);
          const [ax, ay] = sec(t);
          const a = lerp(a0, a1, v);
          return [Math.cos(a) * ay * 1.008, cy + Math.sin(a) * ax * 1.008, lerp(z0, z1, t)];
        }, { flip: true });
        const belly = shell(0.02, 0.9, PI + 0.42, TAU - 0.42, 24, 8);
        tint(belly, (x, _y, z) => frac(x * 2.2) < 0.07 || frac(z * 2.2) < 0.07 ? 0.65 : 1);
        b.add(belly, tileLook);
        b.add(shell(0.935, 0.997, 0, TAU, 6, 20), tileLook);
        for (const sx of [-1, 1]) for (const dz2 of [0, 0.22]) b.add(cbox(0.03, 0.06, 0.1), "ink", { p: [sx * sec(0.86)[1] * 0.97, cy + 0.15, lerp(z0, z1, 0.86) + dz2] });
        for (const sx of [-1, 1]) {
          const x = sx * 0.72;
          const y = cy + rx * Math.sqrt(1 - Math.pow(0.72 / ry, 2)) + 4e-3;
          b.add(rod([x, y, -3.3], [x, y, 1.7], 0.014, 0.014, 5), trim);
        }
        b.add(rod([-0.72, cy + rx * 0.985, 1.7], [0.72, cy + rx * 0.985, 1.7], 0.014, 0.014, 5), trim);
        for (const t of [0.12, 0.3, 0.48, 0.64]) {
          const [ax, ay] = sec(t);
          const zz = lerp(z0, z1, t);
          const ring = [];
          for (let k = 0; k <= 20; k++) {
            const a = 0.42 + k / 20 * (PI - 0.84);
            ring.push([Math.cos(a) * (ay + 6e-3), cy + Math.sin(a) * (ax + 6e-3), zz]);
          }
          b.add(sweep(ring, 0.012, { seg: 20, radial: 4 }), trim);
        }
        for (const sx of [-1, 1]) {
          const line = [];
          for (let k = 0; k <= 16; k++) {
            const t = 0.04 + k / 16 * 0.86;
            const [ax, ay] = sec(t);
            const a = 0.12;
            line.push([sx * Math.cos(a) * (ay + 0.01), cy + Math.sin(a) * (ax + 0.01), lerp(z0, z1, t)]);
          }
          b.add(sweep(line, () => [0.13, 0.025], { seg: 24, radial: 4, up: [0, 1, 0], caps: true }), accent);
        }
      } else {
        for (const [t0, t1, look] of [[0.83, 0.95, "paint.white"], [0.05, 0.27, 15759902]]) {
          b.add(surface(10, 6, (u, v) => {
            const t = lerp(t0, t1, u);
            const [ax, ay] = sec(t);
            const a = lerp(PI / 2 - 0.75, PI / 2 + 0.75, v);
            return [Math.cos(a) * ay * 1.012, cy + Math.sin(a) * ax * 1.012, lerp(z0, z1, t)];
          }, { flip: true }), look);
        }
        for (const sx of [-1, 1]) {
          const line = [];
          for (let k = 0; k <= 12; k++) {
            const t = 0.32 + k / 12 * 0.55;
            const [ax, ay] = sec(t);
            line.push([sx * Math.cos(0.15) * (ay + 0.01), cy + Math.sin(0.15) * (ax + 0.01), lerp(z0, z1, t)]);
          }
          b.add(sweep(line, () => [0.07, 0.02], { seg: 20, radial: 4, up: [0, 1, 0], caps: true }), "paint.white");
        }
      }
      const cz = fighter ? 1.3 : 2.7;
      const [, cyy] = sec((cz - z0) / (z1 - z0));
      b.add(ellipsoid(fighter ? 0.48 : 0.85, fighter ? 0.45 : 0.5, fighter ? 1.1 : 1.3, 18, 10), c.m("glass"), { p: [0, cy + cyy * 0.72, cz] });
      b.add(torus(1, fighter ? 0.05 : 0.04, 5, 28).rotateX(PI / 2).scale(fighter ? 0.5 : 0.87, 1, fighter ? 1.12 : 1.32), fighter ? "glow.interact" : trim, { p: [0, cy + cyy * 0.72, cz] });
      b.mark("eye", [0, cy + cyy * 0.72 + 0.15, cz - 0.1]);
      b.mark("seat", [0, cy + cyy * 0.72 - 0.55, cz - 0.4]);
      b.mark("aim", [0, cy, z1 + 0.05]);
      const wy = cy - ry * 0.35;
      const wing = fighter ? [[0.5, 0.4], [3.1, -1.4], [3.1, -2.1], [0.5, -2.7]] : [[1, 1.4], [4, -2.6], [4, -3.4], [1, -3.6]];
      for (const sx of [-1, 1]) {
        const pts = (sx > 0 ? wing : [...wing].reverse()).map(([x, z]) => [sx * x, z]);
        if (fighter) b.add(plateXZ(pts, 0.1, [0.05, 0.15, 0.15, 0.05]), body, { p: [0, wy, 0] });
        else {
          b.add(wingLoft(sx, [1, 1.4, -3.6], [4, -2.6, -3.4], 0.15, 0.05), body, { p: [0, wy, 0] });
        }
        const tx = sx * wing[1][0];
        b.add(rbox(0.06, 0.18, Math.abs(wing[1][1] - wing[2][1]) + 0.1, 0.03), accent, { p: [tx, wy, (wing[1][1] + wing[2][1]) / 2] });
        lamp(b, { r: 0.07, look: sx > 0 ? "glow.ok" : "glow.bad", name: sx > 0 ? "navL" : "navR", at: [tx + sx * 0.03, wy + 0.1, wing[1][1]] });
        if (fighter) {
          b.add(rod([tx, wy, -2.2], [tx, wy, 1], 0.07, 0.05, 10), trim);
          b.add(rbox(1.4, 0.012, 0.3, 6e-3), "paint.white", { p: [sx * 1.6, wy + 0.066, -1.2], r: [0, sx * 0.55, 0] });
          b.add(rbox(0.5, 0.012, 0.8, 6e-3), 15759902, { p: [sx * 2.75, wy + 0.066, -1.75] });
          b.add(rod([tx, wy, 1], [tx, wy, 1.5], 0.025, 0.025, 8), eng);
          const fin = roundShape([[-3, 0], [-1.8, 0], [-2.5, 1.2], [-3.1, 1.2]], 0.06, 2);
          b.add(extrude(fin, 0.08, { bevel: 0.02 }).rotateY(-PI / 2), body, { p: [sx * 0.42, cy + ry * 0.6, 0], r: [0, 0, -sx * 0.35] });
        }
      }
      if (!fighter) {
        const fin = roundShape([[-4.1, 0], [-2, 0], [-3.4, 1.9], [-4.3, 1.9]], [0.05, 0.1, 0.2, 0.1], 2);
        b.add(extrude(fin, 0.14, { bevel: 0.03 }).rotateY(-PI / 2), body, { p: [0, cy + ry * 0.75, 0] });
        b.add(rbox(0.16, 0.25, 0.9, 0.05), accent, { p: [0, cy + ry * 0.75 + 1.8, -3.85] });
      }
      function wingLoft(sx, root, tip, tr, tt) {
        const cs = [0, 0.012, 0.035, 0.08, 0.16, 0.3, 0.48, 0.6, 0.7, 0.71, 0.85, 1];
        const loop = [];
        for (let i = cs.length - 1; i >= 0; i--) loop.push([cs[i], 1]);
        for (let i = 1; i < cs.length; i++) loop.push([cs[i], -1]);
        const yt = (cc) => 5 * (0.2969 * Math.sqrt(cc) - 0.126 * cc - 0.3516 * cc * cc + 0.2843 * cc ** 3 - 0.1036 * cc ** 4);
        const nv = loop.length - 1;
        const g = surface(8, nv, (u, v) => {
          const [cc, sg] = loop[Math.round(v * nv)];
          const x = lerp(root[0], tip[0], u);
          const le = lerp(root[1], tip[1], u);
          const te = lerp(root[2], tip[2], u);
          const th = lerp(tr, tt, u) / 0.2;
          return [sx * x, sg * yt(cc) * th * 0.2 * 0.5 * 2, le + (te - le) * cc];
        }, { flip: sx > 0 });
        const pos = g.getAttribute("position");
        const cAt = [];
        for (let i = 0; i < pos.count; i++) {
          const x = Math.abs(pos.getX(i));
          const u = (x - root[0]) / (tip[0] - root[0]);
          const le = lerp(root[1], tip[1], u);
          const te = lerp(root[2], tip[2], u);
          cAt.push((pos.getZ(i) - le) / (te - le));
        }
        let k = 0;
        tint(g, (_x, y) => {
          const cc = cAt[k++];
          if (y < -2e-3) return 0.1;
          if (cc < 0.02) return 0.25;
          return cc >= 0.705 ? 0.12 : 1;
        });
        return g;
      }
      const nozzles = fighter ? [[-0.38, cy], [0.38, cy]] : [[-0.76, cy - 0.45], [0.76, cy - 0.45], [0, cy + 0.82]];
      const nr = fighter ? 0.3 : 0.68;
      const plume = b.part("thrust", { p: [0, 0, z0] });
      for (const [x, y] of nozzles) {
        b.add(lathe([[nr * 0.65, -0.05], [nr * 0.92, -0.6], [nr * 1.04, -0.6], [nr, -0.55], [nr * 0.75, 0], [nr * 0.7, 0.05]], 18, 40).rotateX(PI / 2), eng, { p: [x, y, z0 + 0.05] });
        if (fighter) b.add(disc(nr * 0.85, 18).rotateX(PI / 2).rotateY(PI), glow, { p: [x, y, z0 - 0.3] });
        else {
          b.add(disc(nr * 0.9, 24).rotateX(PI / 2).rotateY(PI), "glow.hot", { p: [x, y, z0 - 0.45] });
          b.add(torus(nr * 0.55, nr * 0.07, 6, 28), "glow.interact", { p: [x, y, z0 - 0.47] });
          b.add(disc(nr * 0.3, 18).rotateX(PI / 2).rotateY(PI), "glow.interact", { p: [x, y, z0 - 0.465] });
        }
        plume.add(lathe([[0, -1.9], [0.02, -1.9], [nr * 0.45, -0.8], [nr * 0.7, 0]], 14, 0).rotateX(PI / 2), glow, { p: [x, y, -0.55] });
        for (let k = 0; k < 3; k++) {
          const fl = (flip) => surface(10, 1, (u, v) => {
            const w = nr * 0.95 * Math.pow(1 - u, 0.8) * (1 + 0.25 * Math.sin(PI * u));
            return [(2 * v - 1) * w, flip ? 15e-4 : -15e-4, -u * 2.6];
          }, { flip }).rotateZ(k * PI / 3);
          plume.add(fl(false), glow, { p: [x, y, -0.55] });
          plume.add(fl(true), glow, { p: [x, y, -0.55] });
        }
      }
      const legs = fighter ? [[0, 2.2], [-1.2, -1.6], [1.2, -1.6]] : [[0, 3], [-1.6, -2.4], [1.6, -2.4]];
      for (const [x, z] of legs) {
        const topY = x === 0 ? cy - ry * 0.85 : wy - 0.05;
        b.add(rod([x, topY, z], [x * 1.08, 0.2, z], 0.17, 0.13, 12), trim);
        b.add(cyl(0.18, 0.22, 12), "metal.chrome", { p: [x * 1.06, 0.5, z] });
        b.add(rod([x, topY, z - 0.6], [x * 1.04, 0.55, z], 0.09, 0.09, 8), eng);
        b.add(sphere(0.15, 10, 8), eng, { p: [x * 1.08, 0.2, z] });
        b.add(cyl(0.42, 0.1, 18, 0.32), eng, { p: [x * 1.08, 0.03, z] });
        b.add(torus(0.42, 0.035, 5, 18).rotateX(PI / 2), "rubber.black", { p: [x * 1.08, 0.035, z] });
      }
      const dz = fighter ? -1.2 : -0.9;
      const top = cy + rx - 0.05;
      const dr = fighter ? 0.42 : 0.68;
      const ch = fighter ? 0.3 : 0.45;
      b.add(cyl(dr * 1.35, 0.12, 26, dr * 1.15), trim, { p: [0, top - 0.04, dz] });
      b.add(cyl(dr, ch, 26), "metal.steel", { p: [0, top, dz] });
      b.add(torus(dr + 0.01, 0.045, 6, 26).rotateX(PI / 2), accent, { p: [0, top + ch * 0.55, dz] });
      b.add(torus(dr, 0.06, 6, 26).rotateX(PI / 2), trim, { p: [0, top + ch, dz] });
      b.add(torus(dr * 0.86, 0.035, 6, 30).rotateX(PI / 2), "glow.interact", { p: [0, top + ch + 0.03, dz] });
      for (let k = 0; k < 12; k++) {
        const a = k / 12 * TAU;
        b.add(cyl(0.03, 0.04, 6).rotateX(PI / 2), "metal.dark", { p: [Math.cos(a) * dr, top + ch * 0.25, dz + Math.sin(a) * dr], r: [0, -a + PI / 2, 0] });
      }
      b.add(disc(dr * 0.8, 26), "metal.brushed", { p: [0, top + ch + 5e-3, dz] });
      b.add(rbox(dr * 1.5, 0.04, 0.1, 0.02), trim, { p: [0, top + ch + 0.02, dz] });
      b.mark("dockingPort", [0, top + ch + 0.04, dz], aim([0, 1, 0], [0, 0, 1]));
      b.add(rbox(0.5, 0.04, 1.4, 0.02), trim, { p: [0, cy + rx - 4e-3, dz - 1.2] });
    }
  },
  marsRover: {
    desc: 'Mars rover, 3.2 m: white panelled chassis (seams and bolts) on six wheels with visible rocker-bogie arms, contoured bucket seat with harness and a painted roll bar and dash screen, solar panel, a finned RTG power unit at the rear, high-gain dish, folded robot arm ending in a camera / drill turret, and a 1.3x mast camera head with glowing lenses (part mastHead, states pan and tilt; gallery "panned" turns it 68 degrees and tilts it 45 degrees down). Anchors seat, eye, camera (+Z = view), mast',
    category: "vehicles",
    tags: ["mars rover", "rover", "mars", "space", "buggy", "planet", "explore", "curiosity"],
    slots: { body: "paint.white", trim: "metal.dark", wheel: "metal.brushed", foil: "metal.gold", panel: "glass.tinted", seat: "paint.primary", glass: "glass.tinted" },
    anchors: ["seat", "eye", "camera", "mast"],
    budget: "large",
    ao: 0.6,
    states: {
      pan: {
        desc: "mast head pan (yaw) -1..1 (about +-90 degrees)",
        default: 0,
        range: [-1, 1],
        apply: (obj, v) => {
          const h = obj.getObjectByName("mastHead");
          if (h) h.rotation.y = Number(v) * PI / 2;
        }
      },
      tilt: {
        desc: "mast camera tilt -1..1 (-1 = 45 degrees down, 1 = 45 degrees up)",
        default: 0,
        range: [-1, 1],
        apply: (obj, v) => {
          const h = obj.getObjectByName("mastTilt");
          if (h) h.rotation.x = -Number(v) * PI / 4;
        }
      }
    },
    gallery: { panned: { state: { pan: 0.75, tilt: -1 } } },
    build(c) {
      const b = c.b;
      const body = c.m("body");
      const trim = c.m("trim");
      const foil = c.m("foil");
      const by = 0.95;
      b.add(rbox(1.5, 0.4, 2.3, 0.06), body, { p: [0, by, 0] });
      b.add(rbox(1.4, 0.12, 2.1, 0.03), foil, { p: [0, by - 0.24, 0] });
      b.add(rbox(1.6, 0.06, 0.12, 0.03), trim, { p: [0, by + 0.05, 1.17] });
      b.add(rbox(1.6, 0.06, 0.12, 0.03), trim, { p: [0, by + 0.05, -1.17] });
      for (const sx of [-1, 1]) b.add(rbox(0.012, 0.08, 2.2, 4e-3), trim, { p: [sx * 0.752, by - 0.08, 0] });
      const wr = 0.37;
      const wx = 1.02;
      const ax = 0.82;
      const zs = [1, 0, -1];
      const legTop = [0.66, 0.56, 0.56];
      zs.forEach((z, i) => {
        for (const sx of [-1, 1]) {
          carWheel(b, { r: wr, width: 0.3, style: "car", look: c.m("wheel"), rim: trim, spokes: 6, name: `wheel${i}${sx > 0 ? "L" : "R"}`, at: [sx * wx, wr, z] });
          for (let k = 0; k < 10; k++) {
            const a = k / 10 * TAU;
            b.add(cbox(0.3, 0.025, 0.04), trim, { p: [sx * wx, wr + Math.cos(a) * wr, z + Math.sin(a) * wr], r: [a, 0, 0] });
          }
          b.add(rbox(0.07, legTop[i] - wr + 0.04, 0.08, 0.015), body, { p: [sx * ax, (legTop[i] + wr) / 2, z] });
          b.add(rod([sx * ax, wr, z], [sx * 0.88, wr, z], 0.06, 0.06, 10), trim);
          b.add(cyl(0.05, 0.1, 10).rotateZ(PI / 2), trim, { p: [sx * ax, legTop[i], z] });
          const hx = sx * (wx + 0.15);
          b.add(xcyl(0.15, 0.03, 20), "metal.steel", { p: [hx + sx * 0.012, wr, z] });
          b.add(xcyl(0.06, 0.05, 14), trim, { p: [hx + sx * 0.035, wr, z] });
          for (let k = 0; k < 6; k++) {
            const a = k / 6 * TAU;
            b.add(xcyl(0.014, 0.016, 6), "metal.chrome", { p: [hx + sx * 0.03, wr + Math.cos(a) * 0.1, z + Math.sin(a) * 0.1] });
          }
        }
      });
      const beam = (p, q, w, h) => {
        const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
        const l = Math.hypot(d[0], d[1], d[2]);
        b.add(rbox(w, h, l + 0.06, 0.015), body, { p: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2], r: aim(d) });
      };
      for (const sx of [-1, 1]) {
        const x = sx * ax;
        const piv = [x, by + 0.02, 0.2];
        const bog = [x, 0.72, -0.5];
        beam(piv, [x, legTop[0], 1], 0.06, 0.1);
        beam(piv, bog, 0.06, 0.1);
        beam(bog, [x, legTop[1], 0], 0.055, 0.085);
        beam(bog, [x, legTop[2], -1], 0.055, 0.085);
        b.add(cyl(0.085, 0.09, 14).rotateZ(PI / 2), trim, { p: piv });
        b.add(cyl(0.05, 0.1, 12).rotateZ(PI / 2), foil, { p: [x + sx * 0.01, piv[1], piv[2]] });
        b.add(cyl(0.07, 0.09, 14).rotateZ(PI / 2), trim, { p: bog });
        b.add(rod([sx * 0.75, piv[1], piv[2]], piv, 0.04, 0.04, 8), trim);
      }
      const dy = by + 0.2;
      const seat = c.m("seat");
      const sb = b.at({ p: [0, dy, 0.28] });
      sb.add(rbox(0.5, 0.06, 0.46, 0.02), trim, { p: [0, 0.03, 0.02] });
      sb.add(rbox(0.4, 0.08, 0.44, 0.035), seat, { p: [0, 0.1, 0.04] });
      for (const sx of [-1, 1]) sb.add(rbox(0.07, 0.13, 0.44, 0.03), seat, { p: [sx * 0.23, 0.12, 0.04], r: [0, 0, sx * 0.12] });
      const back = sb.at({ p: [0, 0.1, -0.2], r: [-0.26, 0, 0] });
      back.add(rbox(0.4, 0.62, 0.09, 0.035), seat, { p: [0, 0.33, 0] });
      for (const sx of [-1, 1]) back.add(rbox(0.07, 0.56, 0.16, 0.03), seat, { p: [sx * 0.23, 0.3, 0.035], r: [0, -sx * 0.25, 0] });
      back.add(rbox(0.26, 0.17, 0.11, 0.04), seat, { p: [0, 0.76, 0] });
      back.add(rbox(0.46, 0.7, 0.04, 0.015), trim, { p: [0, 0.34, -0.065] });
      for (const sx of [-1, 1]) {
        back.add(sweep([[sx * 0.1, 0.66, 0.05], [sx * 0.09, 0.4, 0.075], [sx * 0.07, 0.04, 0.2]], () => [0.03, 5e-3], { seg: 8, radial: 4, caps: true, up: [0, 0, 1] }), "paint.dark");
        sb.add(sweep([[sx * 0.2, 0.15, -0.1], [sx * 0.1, 0.16, 0.08], [0, 0.16, 0.12]], () => [4e-3, 0.025], { seg: 8, radial: 4, caps: true, up: [0, 1, 0] }), "paint.dark");
      }
      sb.add(cyl(0.04, 0.012, 14).rotateX(PI / 2), "metal.chrome", { p: [0, 0.18, 0.135] });
      b.mark("seat", [0, dy + 0.1, 0.36]);
      b.mark("eye", [0, dy + 0.85, 0.36]);
      b.add(sweep([[-0.5, dy, -0.36], [-0.5, dy + 1.05, -0.38], [0.5, dy + 1.05, -0.38], [0.5, dy, -0.36]], 0.048, { seg: 24, radial: 10, caps: "round", curve: "catmullrom" }), "paint.accent");
      for (const sx of [-1, 1]) b.add(cyl(0.075, 0.03, 12), trim, { p: [sx * 0.5, dy, -0.36] });
      b.add(rbox(0.9, 0.4, 0.2, 0.04), body, { p: [0, dy + 0.2, 0.75], r: [-0.3, 0, 0] });
      screenFace(b.at({ p: [0, dy + 0.3, 0.65], r: [-0.3 + 0, PI, 0] }), { w: 0.4, h: 0.22, look: trim, name: "dashScreen" });
      lever(b.at({ p: [0.36, dy, 0.6] }), { len: 0.18, look: trim, knob: c.m("seat"), name: "stick" });
      const sy = dy + 0.1;
      b.add(rbox(1.5, 0.06, 0.8, 0.012), "metal.brushed", { p: [0, sy, -0.84] });
      b.add(rbox(1.42, 0.02, 0.72, 6e-3), c.m("panel", 1913200), { p: [0, sy + 0.031, -0.84] });
      b.add(rbox(0.02, 0.024, 0.72, 4e-3), "metal.steel", { p: [0, sy + 0.032, -0.84] });
      b.add(rbox(1.42, 0.024, 0.02, 4e-3), "metal.steel", { p: [0, sy + 0.032, -0.84] });
      for (const sx of [-1, 1]) for (const z of [-0.55, -1.12]) b.add(rbox(0.08, 0.08, 0.08, 0.01), trim, { p: [sx * 0.6, dy + 0.03, z] });
      const rz = -1.5;
      const ry2 = by + 0.02;
      b.add(xcyl(0.13, 0.9, 20), "metal.dark", { p: [0, ry2, rz] });
      for (let k = 0; k < 8; k++) {
        const a = k / 8 * TAU + PI / 8;
        if (Math.sin(a) > 0.8) continue;
        b.add(rbox(0.82, 0.012, 0.13, 4e-3), "metal.dark", { p: [0, ry2 + Math.sin(a) * 0.18, rz + Math.cos(a) * 0.18], r: [-a, 0, 0] });
      }
      for (const sx of [-1, 1]) {
        b.add(xcyl(0.15, 0.04, 20), foil, { p: [sx * 0.47, ry2, rz] });
        b.add(rbox(0.06, 0.08, 0.36, 0.01), foil, { p: [sx * 0.3, by - 0.05, -1.3] });
      }
      labelPlate(b.at({ p: [0, ry2 + 0.133, rz], r: [-PI / 2, 0, 0] }), { w: 0.26, h: 0.1, text: "RTG", bg: "paint.accent", fg: "ink", plate: trim });
      const dx = -0.6;
      const dz = -0.02;
      b.add(rbox(0.2, 0.03, 0.2, 8e-3), trim, { p: [dx, dy + 0.015, dz] });
      b.add(rod([dx, dy, dz], [dx, dy + 0.34, dz], 0.045, 0.035, 10), body);
      b.add(rbox(0.08, 0.05, 0.16, 0.01), trim, { p: [dx, dy + 0.35, dz] });
      for (const sz of [-1, 1]) b.add(rbox(0.06, 0.1, 0.02, 5e-3), trim, { p: [dx, dy + 0.4, dz + sz * 0.07] });
      const dish = b.at({ p: [dx, dy + 0.42, dz], r: [0, 0, 0.7] });
      dish.add(lathe([[0, -0.01], [0.12, 0], [0.24, 0.03], [0.265, 0.048], [0.24, 0.042], [0.12, 0.014], [0, 6e-3]], 20, 50), body);
      dish.add(cyl(0.035, 0.03, 10), trim, { p: [0, -0.03, 0] });
      dish.add(rod([0, 0.01, 0], [0, 0.16, 0], 0.012, 8e-3, 6), trim);
      dish.add(cyl(0.022, 0.03, 8), "metal.steel", { p: [0, 0.16, 0] });
      b.add(cyl(0.08, 0.1, 12), trim, { p: [-0.45, by + 0.2, 1.05] });
      b.add(rod([-0.45, by + 0.28, 1.05], [0.3, by + 0.32, 1.25], 0.045, 0.045, 8), body);
      b.add(rod([0.3, by + 0.32, 1.25], [0.42, by + 0.08, 1.3], 0.04, 0.04, 8), body);
      b.add(rbox(0.22, 0.18, 0.18, 0.03), trim, { p: [0.42, by - 0.02, 1.3] });
      b.add(rbox(0.2, 0.05, 0.16, 0.02), foil, { p: [0.42, by + 0.08, 1.3] });
      b.add(cyl(0.05, 0.03, 16).rotateX(PI / 2), "metal.steel", { p: [0.42, by - 0.02, 1.4] });
      b.add(torus(0.05, 8e-3, 5, 16), "metal.chrome", { p: [0.42, by - 0.02, 1.415] });
      b.add(disc(0.036, 16).rotateX(PI / 2), c.m("glass"), { p: [0.42, by - 0.02, 1.4155] });
      b.add(cyl(0.018, 0.1, 8, 4e-3), "metal.steel", { p: [0.42, by - 0.21, 1.3] });
      const mx = 0.42;
      const mz = 0.95;
      b.add(rod([mx, dy, mz], [mx, 2.2, mz], 0.05, 0.04, 10), body);
      b.add(cyl(0.08, 0.06, 12), trim, { p: [mx, dy, mz] });
      b.mark("mast", [mx, 2.2, mz]);
      const head = b.part("mastHead", { p: [mx, 2.2, mz], s: 1.3 });
      head.add(cyl(0.07, 0.08, 12), trim, { p: [0, 0, 0] });
      for (const sx of [-1, 1]) head.add(rbox(0.03, 0.16, 0.08, 0.01), trim, { p: [sx * 0.22, 0.1, 0] });
      const tl = head.part("mastTilt", { p: [0, 0.14, 0] });
      tl.add(rbox(0.4, 0.17, 0.26, 0.04), body, { p: [0, 0, 0.02] });
      tl.add(rbox(0.38, 0.022, 0.24, 8e-3), foil, { p: [0, 0.092, 0.02] });
      tl.add(rbox(0.12, 0.08, 0.12, 0.02), trim, { p: [0, 0.15, -0.03] });
      for (const sx of [-1, 1]) {
        tl.add(cyl(0.05, 0.18, 14).rotateX(PI / 2), trim, { p: [sx * 0.11, 0, 0.13] });
        tl.add(torus(0.05, 8e-3, 5, 14), "metal.chrome", { p: [sx * 0.11, 0, 0.31] });
        tl.add(disc(0.04, 14).rotateX(PI / 2), "glow.interact", { p: [sx * 0.11, 0, 0.311] });
      }
      tl.add(cyl(0.03, 0.05, 12).rotateX(PI / 2), trim, { p: [0, -0.04, 0.14] });
      lamp(tl, { r: 0.02, look: "glow.bad", name: "recLamp", at: [0, 0.05, 0.152] });
      tl.mark("camera", [0, 0, 0.32]);
    }
  },
  fireTruck: {
    desc: "Aerial ladder fire truck, 8.6 m: rounded red cab with a raked windshield, mirrors, chrome bumper and grille, a big emissive light bar with beacon domes, slatted roller-shutter lockers with a white stripe, a side-mounted yellow hose reel, dual rear axles, turntable with a two-section ladder (base + fly), rear hose reel with nozzle; nose +Z. States turn -1..1 (turntable), raise 0..1 (ladder elevation, up to ~70 degrees), extend 0..1 (fly section slides out 5.5 m). Anchors pivot, ladderTip, rung0..43, hoseReel, seat, eye",
    category: "vehicles",
    tags: ["fire truck", "fire engine", "ladder", "firefighter", "rescue", "emergency", "truck"],
    slots: { body: "paint.primary", trim: "paint.white", chrome: "metal.chrome", ladder: "metal.brushed", tyre: "rubber.black", hose: "paint.accent", door: "metal.brushed", glass: "glass.tinted" },
    anchors: ["pivot", "ladderTip", "rung0", "hoseReel", "seat", "eye"],
    budget: "large",
    states: {
      turn: { desc: "turntable rotation -1..1 (half turns)", default: 0, range: [-1, 1], apply: (obj, v) => {
        const t = obj.getObjectByName("turntable");
        if (t) t.rotation.y = Number(v) * PI;
      } },
      raise: {
        desc: "ladder elevation 0..1 (any elevation deploys the four outriggers)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const t = Math.min(1, Math.max(0, Number(v)));
          const l = obj.getObjectByName("ladder");
          if (l) l.rotation.x = -1.2 * t;
          const out = t > 0.02 ? 1 : 0;
          for (const [n, sx] of [["outriggerFL", 1], ["outriggerFR", -1], ["outriggerRL", 1], ["outriggerRR", -1]]) {
            const o = obj.getObjectByName(n);
            if (o) o.position.x = sx * (0.15 + 1.1 * out);
            const j = obj.getObjectByName(n + "Jack");
            if (j) j.position.y = -0.36 * out;
          }
        }
      },
      extend: { desc: "fly section extension 0..1", default: 0, range: [0, 1], apply: (obj, v) => {
        const f = obj.getObjectByName("fly");
        if (f) f.position.z = 5.4 * Math.min(1, Math.max(0, Number(v)));
      } }
    },
    gallery: { rescue: { state: { turn: 0.25, raise: 0.6, extend: 0.7 } } },
    build(c) {
      const b = c.b;
      const red = c.m("body", 13116701);
      const hose = c.m("hose", 15253568);
      const white = c.m("trim");
      const chrome = c.m("chrome");
      const tyre = c.m("tyre");
      b.add(rbox(1.1, 0.3, 8, 0.05), "metal.dark", { p: [0, 0.75, 0] });
      axle(b, 2.9, 0.5, 2, tyre, "metal.steel", "wheelF", 0.36);
      axle(b, -1.8, 0.5, 2, tyre, "metal.steel", "wheelM", 0.32);
      axle(b, -3, 0.5, 2, tyre, "metal.steel", "wheelR", 0.32);
      for (const [nm, sx, z] of [["outriggerFL", 1, 1.75], ["outriggerFR", -1, 1.75], ["outriggerRL", 1, -3.72], ["outriggerRR", -1, -3.72]]) {
        const o = b.part(nm, { p: [sx * 0.15, 0, z] });
        o.add(cbox(1.15, 0.2, 0.22, 0.03), red, { p: [sx * 0.5, 0.72, 0] });
        o.add(cbox(0.22, 0.26, 0.3, 0.04), "metal.dark", { p: [sx * 1.02, 0.74, 0] });
        o.add(cyl(0.075, 0.42, 10), "metal.dark", { p: [sx * 1.02, 0.2, 0] });
        const jk = o.part(nm + "Jack", { p: [sx * 1.02, 0, 0] });
        jk.add(cyl(0.055, 0.42, 10), "metal.steel", { p: [0, 0.06, 0] });
        jk.add(cbox(0.3, 0.05, 0.3, 0.012), "metal.steel", { p: [0, 0.385, 0] });
      }
      {
        const prof = [[2.2, 1.08], [4.3, 1.08], [4.3, 2], [4.19, 2.95], [4.05, 3.03], [2.2, 3.03]];
        b.add(extrude(roundShape(prof, [0.08, 0.14, 0.06, 0.14, 0.1, 0.1], 3), 2.4, { bevel: 0.05, bevelSegs: 2, curveSegs: 4 }).rotateY(-PI / 2), red, { p: [0, 0, 0] });
      }
      b.add(rbox(2.52, 0.2, 2.12, 0.04), white, { p: [0, 1.36, 3.25] });
      const glass = c.m("glass", 6058372);
      const ws = b.at({ p: [0, 2.475, 4.245 + 0.055], r: [-0.115, 0, 0] });
      ws.add(rbox(2.2, 0.82, 0.04, 0.02), glass, { p: [0, 0, 0] });
      ws.add(rbox(2.36, 0.08, 0.06, 0.02), "rubber.black", { p: [0, 0.43, 0.01] });
      ws.add(rbox(2.36, 0.08, 0.06, 0.02), "rubber.black", { p: [0, -0.43, 0.01] });
      ws.add(rbox(0.05, 0.84, 0.05, 0.015), "rubber.black", { p: [0, 0, 0.02] });
      for (const sx of [-1, 1]) ws.add(rbox(0.12, 0.94, 0.08, 0.03), "rubber.black", { p: [sx * 1.16, 0, 0] });
      for (const sx of [-1, 1]) {
        b.add(rod([sx * 1.27, 2.2, 3.95], [sx * 1.42, 2.35, 4.08], 0.02, 0.02, 6), chrome);
        b.add(rbox(0.05, 0.7, 0.8, 0.03), glass, { p: [sx * 1.25, 2.45, 3.6] });
        b.add(rbox(0.05, 0.7, 0.6, 0.03), glass, { p: [sx * 1.25, 2.45, 2.65] });
        b.add(rbox(0.06, 0.8, 0.07, 0.02), "rubber.black", { p: [sx * 1.252, 2.45, 3.1] });
        b.add(rbox(0.05, 0.03, 0.03, 0.01), "ink", { p: [sx * 1.26, 1.7, 3.1] });
        b.add(rbox(0.06, 0.06, 0.25, 0.02), chrome, { p: [sx * 1.27, 1.85, 3.5] });
        b.add(rbox(0.06, 0.3, 0.12, 0.03), "paint.dark", { p: [sx * 1.4, 2.5, 4.1] });
        b.add(rbox(0.5, 0.06, 0.25, 0.02), chrome, { p: [sx * 0.95, 0.95, 3.6] });
        for (const dx of [-0.18, 0.18]) b.add(cbox(0.05, 0.24, 0.12), "metal.dark", { p: [sx * 0.95 + dx, 1.06, 3.6] });
      }
      b.add(rbox(1.6, 0.5, 0.06, 0.03), chrome, { p: [0, 1.5, 4.3] });
      for (let i = 0; i < 5; i++) b.add(rbox(1.5, 0.03, 0.07, 0.01), "metal.dark", { p: [0, 1.32 + i * 0.09, 4.31] });
      b.add(rbox(2.5, 0.22, 0.2, 0.06), chrome, { p: [0, 0.95, 4.35] });
      for (const sx of [-1, 1]) {
        b.add(cyl(0.12, 0.05, 14).rotateX(PI / 2), "glow.warm", { p: [sx * 0.95, 1.55, 4.3] });
        lamp(b, { r: 0.09, look: "glow.bad", name: sx > 0 ? "beaconL" : "beaconR", at: [sx * 1.1, 1.95, 4.31] });
      }
      b.add(rbox(2.1, 0.2, 0.42, 0.08), "glow.bad", { p: [0, 3.13, 3.85] });
      b.add(rbox(0.55, 0.21, 0.43, 0.08), white, { p: [0, 3.13, 3.85] });
      b.add(rbox(2.14, 0.05, 0.46, 0.02), "metal.dark", { p: [0, 3.04, 3.85] });
      for (const sx of [-1, 1]) b.add(lathe([[0, 0], [0.13, 0], [0.13, 0.08], [0.1, 0.16], [0, 0.19]], 16, 50), "glow.bad", { p: [sx * 0.95, 3.23, 3.85] });
      b.mark("seat", [0.55, 1.75, 3.4]);
      b.mark("eye", [0.55, 2.55, 3.5]);
      b.add(rbox(2.5, 1.65, 5.55, 0.1), red, { p: [0, 1.92, -0.675] });
      for (const sx of [-1, 1]) b.add(rbox(0.14, 1.65, 0.85, 0.04), red, { p: [sx * 1.18, 1.92, -3.82] });
      b.add(rbox(2.5, 0.12, 0.85, 0.04), red, { p: [0, 2.685, -3.82] });
      b.add(rbox(2.24, 0.08, 0.82, 0.02), "metal.dark", { p: [0, 1.15, -3.84] });
      b.add(rbox(2.2, 1.4, 0.02, 0.01), "metal.dark", { p: [0, 1.9, -3.44] });
      b.add(rbox(2.54, 0.2, 6.37, 0.04), white, { p: [0, 1.33, -1.06] });
      for (const sx of [-1, 1]) b.add(rbox(0.02, 0.05, 6.3, 0.01), "glow.bad", { p: [sx * 1.272, 1.33, -1.06] });
      for (const sx of [-1, 1]) {
        for (const [z, w] of [[1.35, 1.2], [0, 1.2], [-2.4, 0.9], [-3.6, 0.9]]) {
          b.add(rbox(0.02, 1.15, w, 0.01), "metal.dark", { p: [sx * 1.252, 2.1, z] });
          b.add(shutterGeo(sx, 8, 0.137, w - 0.05), c.m("door"), { p: [sx * 1.255, 1.535, z] });
          b.add(rbox(0.06, 0.05, w - 0.1, 0.02), chrome, { p: [sx * 1.29, 1.56, z] });
        }
        b.add(rbox(0.3, 0.5, 2.9, 0.05), red, { p: [sx * 1.05, 0.95, 0.55] });
        b.add(rbox(0.05, 0.05, 6.2, 0.02), chrome, { p: [sx * 1.3, 2.71, -1.05] });
        for (const z of [-4, -2.95, -1, 0.7, 1.95]) b.add(cbox(0.1, 0.04, 0.04), chrome, { p: [sx * 1.26, 2.71, z] });
      }
      b.add(rbox(2.3, 0.06, 0.42, 0.015), "metal.brushed", { p: [0, 0.78, -4.2] });
      for (let i = 0; i < 9; i++) b.add(cbox(2.2, 0.012, 0.02), "metal.steel", { p: [0, 0.815, -4.37 + i * 0.042] });
      for (const sx of [-1, 1]) b.add(rbox(0.1, 0.16, 0.3, 0.02), "metal.dark", { p: [sx * 0.42, 0.7, -4.1] });
      b.add(rbox(2.5, 0.16, 0.12, 0.05), chrome, { p: [0, 0.89, -4.28] });
      for (const sx of [-1, 1]) {
        b.add(rbox(0.13, 0.32, 0.04, 0.015), "glow.bad", { p: [sx * 1.18, 1.55, -4.255] });
        b.add(rbox(0.13, 0.12, 0.04, 0.015), "glow.warm", { p: [sx * 1.18, 1.3, -4.255] });
      }
      const ry = 1.95;
      const rz = -3.85;
      b.add(rod([-1.11, ry, rz], [1.11, ry, rz], 0.045, 0.045, 10), "metal.dark");
      for (const sx of [-1, 1]) {
        b.add(cyl(0.34, 0.04, 22).rotateZ(PI / 2), red, { p: [sx * 0.64, ry, rz] });
        b.add(cyl(0.09, 0.04, 12).rotateZ(PI / 2), chrome, { p: [sx * 1.11, ry, rz] });
      }
      b.add(cyl(0.27, 1.2, 22).rotateZ(PI / 2), hose, { p: [0.6, ry, rz] });
      for (let k = 0; k < 4; k++) b.add(torus(0.27, 0.022, 4, 16).rotateY(PI / 2), hose, { p: [-0.45 + k * 0.3, ry, rz] });
      {
        const sx = 1;
        const zr = -1.27;
        const yr = 2.05;
        const x0 = 1.25;
        b.add(rbox(0.04, 1, 1.15, 0.02), "metal.dark", { p: [x0 + 0.01, yr, zr] });
        b.add(xcyl(0.08, 0.36, 12), "metal.dark", { p: [sx * (x0 + 0.18), yr, zr] });
        for (const dx of [0.05, 0.31]) b.add(xcyl(0.42, 0.03, 26), red, { p: [sx * (x0 + dx), yr, zr] });
        b.add(xcyl(0.3, 0.24, 24), hose, { p: [sx * (x0 + 0.18), yr, zr] });
        for (let k = 0; k < 5; k++) b.add(torus(0.3, 0.024, 4, 18).rotateY(PI / 2), hose, { p: [sx * (x0 + 0.08 + k * 0.05), yr, zr] });
        b.add(xcyl(0.1, 0.04, 14), chrome, { p: [sx * (x0 + 0.34), yr, zr] });
        b.add(sweep([[sx * (x0 + 0.2), yr - 0.3, zr + 0.05], [sx * (x0 + 0.24), yr - 0.5, zr + 0.25], [sx * (x0 + 0.22), 1.5, zr + 0.45]], 0.026, { seg: 10, radial: 8, caps: true }), hose);
        b.add(rod([sx * (x0 + 0.22), 1.5, zr + 0.45], [sx * (x0 + 0.22), 1.42, zr + 0.62], 0.035, 0.022, 10), chrome);
        b.mark("hoseReel", [sx * (x0 + 0.18), yr, zr]);
      }
      b.add(sweep([[0.25, ry - 0.28, rz], [0.32, 1.45, rz - 0.18], [0.42, 1.24, rz - 0.3]], 0.03, { seg: 12, radial: 8, caps: true }), hose);
      b.add(rod([0.42, 1.235, rz - 0.3], [0.8, 1.235, rz - 0.22], 0.04, 0.025, 10), chrome);
      const tt = b.part("turntable", { p: [0, 2.75, -3] });
      tt.add(cyl(0.85, 0.2, 24), "metal.dark");
      tt.add(rbox(0.9, 0.36, 1, 0.08), red, { p: [0, 0.38, -0.3] });
      tt.add(rbox(0.5, 0.3, 0.5, 0.05), "paint.dark", { p: [0.65, 0.35, 0.25] });
      tt.mark("pivot", [0, 0.55, -0.5]);
      const lad = tt.part("ladder", { p: [0, 0.55, -0.5] });
      const lk = c.m("ladder");
      const section = (pb, w, z0, z1, y, first) => {
        const tr = [];
        for (const sx of [-1, 1]) {
          tr.push(cbox(0.1, 0.2, z1 - z0, 0.025).translate(sx * w, y, (z0 + z1) / 2));
          tr.push(cbox(0.075, 0.075, z1 - z0, 0.02).translate(sx * w, y + 0.44, (z0 + z1) / 2));
          for (let z = z0 + 0.3; z < z1; z += 0.9) {
            tr.push(cbox(0.045, 0.44, 0.045, 0.01).translate(sx * w, y + 0.22, z));
            if (z + 0.9 < z1) tr.push(rod([sx * w, y + 0.08, z], [sx * w, y + 0.4, z + 0.9], 0.016, 0.016, 5));
          }
        }
        pb.add(merge(tr, false), lk);
        let n = first;
        for (let z = z0 + 0.15; z < z1 - 0.05; z += 0.3) {
          pb.add(rod([-w, y + 0.02, z], [w, y + 0.02, z], 0.026, 0.026, 6), lk);
          pb.mark(`rung${n++}`, [0, y + 0.04, z]);
        }
        return n;
      };
      lad.add(rbox(0.9, 0.25, 0.5, 0.06), red, { p: [0, 0, 0.1] });
      const n0 = section(lad, 0.36, 0, 6.6, 0.15, 0);
      lad.add(rbox(0.8, 0.06, 0.06, 0.02), white, { p: [0, 0.6, 6.55] });
      const fly = lad.part("fly");
      section(fly, 0.27, 0.6, 7, 0.3, n0);
      fly.add(rbox(0.62, 0.2, 0.25, 0.05), red, { p: [0, 0.38, 7.05] });
      fly.mark("ladderTip", [0, 0.4, 7.15]);
      b.add(rbox(0.12, 0.36, 0.12, 0.03), "metal.dark", { p: [0, 3.2, 2.7] });
      b.add(rbox(0.8, 0.05, 0.14, 0.02), "metal.dark", { p: [0, 3.36, 2.7] });
    }
  },
  iceCreamTruck: {
    desc: "Ice cream truck, 5.8 m (3.7 m to the top of the roof cone): pastel box van with a long rounded hood, framed curved windscreen, a 1.5 m lit serving window on the +X side (sill at 1.2 m, counter ledge, freezer with tubs), striped awning, a menu board beside the window, a big ICE CREAM sign, stripes, polka dots, cone decal and a cone on the front of the roof; nose +Z. Anchors window (+Z = out of the window, 1.3 m), top (counter ledge), ui (on the +X wall beside the window at 1.3 m, +Z out: put buttons here, not on the roof), queue0..2 (customer spots facing the window), seat, eye",
    category: "vehicles",
    tags: ["ice cream truck", "ice cream van", "food truck", "truck", "vendor", "summer", "shop"],
    slots: { body: "paint.white", trim: "paint.secondary", accent: "food.strawberry", accent2: "food.mint", chrome: "metal.chrome", tyre: "rubber.black", awning: "paint.white", glass: "glass.tinted" },
    anchors: ["window", "top", "queue0", "queue1", "queue2", "seat", "eye", "ui"],
    budget: "large",
    params: { text: 'menu board text (default "MENU  cone 2  cup 2  sundae 4")' },
    ao: 0.55,
    build(c) {
      const b = c.b;
      const body = c.m("body");
      const trim = c.m("trim");
      const accent = c.m("accent");
      const second = c.m("accent2");
      const chrome = c.m("chrome");
      const glass = c.m("glass");
      const y0 = 0.92;
      const y1 = 2.65;
      const zb = -2.8;
      const zf = 1;
      const wy0 = 1.2;
      const wy1 = 2.2;
      const wz0 = -1.68;
      const wz1 = -0.18;
      const wzc = (wz0 + wz1) / 2;
      const wr = 0.46;
      axle(b, 2.1, wr, 1.72, c.m("tyre"), "metal.steel", "wheelF", 0.29);
      axle(b, -1.95, wr, 1.72, c.m("tyre"), "metal.steel", "wheelR", 0.29);
      for (const z of [2.1, -1.95]) {
        for (const sx of [-1, 1]) {
          const arch = [];
          for (let i = 0; i <= 12; i++) {
            const a2 = PI * 0.08 + i / 12 * PI * 0.84;
            arch.push([sx * 1.03, wr + Math.sin(a2) * (wr + 0.07), z + Math.cos(a2) * (wr + 0.07)]);
          }
          b.add(sweep(arch, () => [0.05, 0.035], { seg: 16, radial: 6, caps: "round", up: [1, 0, 0] }), "plastic.dark");
        }
      }
      b.add(rbox(1.2, 0.22, 5, 0.04), "metal.dark", { p: [0, 0.78, -0.3] });
      const L = zf - zb;
      const H = y1 - y0;
      const yc = (y0 + y1) / 2;
      b.add(rbox(1.9, H, wz0 - zb, 0.08), body, { p: [-0.1, yc, (zb + wz0) / 2] });
      b.add(rbox(1.9, H, zf - wz1, 0.08), body, { p: [-0.1, yc, (wz1 + zf) / 2] });
      b.add(rbox(1.35, H, wz1 - wz0, 0.02), body, { p: [-0.375, yc, wzc] });
      b.add(rbox(0.56, wy0 - y0, wz1 - wz0, 0.02), body, { p: [0.575, (y0 + wy0) / 2, wzc] });
      b.add(rbox(0.56, y1 - wy1, wz1 - wz0, 0.02), body, { p: [0.575, (wy1 + y1) / 2, wzc] });
      const wall = (za, zc, ya, yc2) => b.add(rbox(0.25, yc2 - ya, zc - za, 0.04), body, { p: [0.925, (ya + yc2) / 2, (za + zc) / 2] });
      wall(zb, zf, y0, wy0);
      wall(zb, zf, wy1, y1);
      wall(zb, wz0, wy0 - 0.02, wy1 + 0.02);
      wall(wz1, zf, wy0 - 0.02, wy1 + 0.02);
      b.add(rbox(0.02, wy1 - wy0, wz1 - wz0, 5e-3), "food.vanilla", { p: [0.31, (wy0 + wy1) / 2, wzc] });
      const flav = ["food.vanilla", "food.chocolate", "food.strawberry", "food.mint", "food.lemon"];
      for (let i = 0; i < 5; i++) b.add(cyl(0.1, 6e-3, 14).rotateZ(PI / 2), flav[i], { p: [0.323, 1.85, wz0 + 0.25 + i * 0.25] });
      b.add(rbox(0.06, 0.03, wz1 - wz0 - 0.12, 0.01), "glow.warm", { p: [0.6, wy1 - 0.014, wzc] });
      b.add(rbox(0.42, 0.14, wz1 - wz0 - 0.04, 0.02), "metal.brushed", { p: [0.55, wy0 + 0.07, wzc] });
      b.add(rbox(0.38, 0.012, wz1 - wz0 - 0.1, 4e-3), "glass.clear", { p: [0.55, wy0 + 0.146, wzc] });
      for (let i = 0; i < 5; i++) b.add(cyl(0.07, 0.04, 14), flav[i], { p: [0.55, wy0 + 0.1, wz0 + 0.25 + i * 0.25] });
      for (let i = 0; i < 4; i++) b.add(lathe([[0, 0], [0.025, 0.11], [0.028, 0.12], [0, 0.12]], 10, 40), "food.waffle", { p: [0.35, wy0 + 0.42, wz0 + 0.12 + i * 0.07] });
      b.add(rbox(0.08, 0.014, 0.32, 4e-3), "metal.brushed", { p: [0.355, wy0 + 0.49, wz0 + 0.225] });
      b.add(sweep([[1.05, wy0, wz0], [1.05, wy1, wz0], [1.05, wy1, wz1], [1.05, wy0, wz1]], 0.03, { closed: true, curve: "linear", seg: 40, radial: 6 }), chrome);
      b.add(rbox(0.4, 0.06, wz1 - wz0 + 0.24, 0.02), accent, { p: [1.22, wy0 - 0.02, wzc] });
      b.add(rbox(0.03, 0.07, wz1 - wz0 + 0.25, 0.012), chrome, { p: [1.43, wy0 - 0.02, wzc] });
      for (const z of [wz0 + 0.06, wz1 - 0.06]) b.add(rod([1.06, wy0 - 0.32, z], [1.4, wy0 - 0.06, z], 0.014, 0.014, 6), chrome);
      b.mark("top", [1.22, wy0 + 0.012, wzc]);
      b.mark("window", [1.06, 1.3, wzc], aim([1, 0, 0]));
      const a = 0.3;
      const aw = 2;
      const ah = 0.72;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const ay = wy1 + 0.3;
      cloth(b.at({ p: [1.06, ay, wzc], r: basis([0, 0, -1], [-ca, sa, 0], [sa, ca, 0]) }), { w: aw, h: ah, look: c.m("awning"), look2: accent, stripes: 8, res: [16, 3] });
      cloth(b.at({ p: [1.06 + ah * ca, ay - ah * sa, wzc], r: basis([0, 0, -1], [0, 1, 0], [1, 0, 0]) }), { w: aw, h: 0.12, look: c.m("awning"), look2: accent, stripes: 8, scallops: 8, res: [32, 2] });
      b.add(rbox(0.1, 0.1, aw + 0.08, 0.03), trim, { p: [1.1, ay + 0.02, wzc] });
      b.add(rod([1.06 + ah * ca, ay - ah * sa - 0.01, wzc - aw / 2 - 0.01], [1.06 + ah * ca, ay - ah * sa - 0.01, wzc + aw / 2 + 0.01], 0.02, 0.02, 8), chrome);
      for (const z of [wzc - aw / 2 + 0.05, wzc + aw / 2 - 0.05]) {
        b.add(rbox(0.04, 0.12, 0.08, 0.01), chrome, { p: [1.07, ay - 0.32, z] });
        b.add(rod([1.08, ay - 0.32, z], [1.06 + ah * ca, ay - ah * sa - 0.02, z], 0.018, 0.018, 8), chrome);
      }
      const mz = 0.42;
      labelPlate(b.at({ p: [1.065, 1.78, mz], r: [0, PI / 2, 0] }), { w: 0.8, h: 0.8, text: c.param("text", "MENU\ncone 2\ncup 2\nsundae 4"), bg: "paint.dark", fg: "paint.white", plate: trim, border: true });
      b.mark("ui", [1.1, 1.3, mz], aim([1, 0, 0]));
      for (const sx of [-1, 1]) {
        const xs = sx * 1.052;
        b.add(rbox(0.012, 0.14, L - 0.1, 5e-3), trim, { p: [xs, 1.06, (zb + zf) / 2] });
        b.add(rbox(0.012, 0.05, L - 0.1, 5e-3), second, { p: [xs, 1.16, (zb + zf) / 2] });
        b.add(rbox(0.012, 0.14, L - 0.1, 5e-3), accent, { p: [xs, 2.5, (zb + zf) / 2] });
        b.add(rbox(0.014, 0.2, L - 0.1, 6e-3), second, { p: [xs + sx * 1e-3, 1, (zb + zf) / 2] });
        if (sx < 0) b.add(rbox(6e-3, 0.95, L - 0.5, 0.12), second, { p: [-1.053, 1.78, (zb + zf) / 2 - 0.05] });
        else b.add(rbox(6e-3, 1.3, wz0 - zb - 0.22, 0.12), second, { p: [1.053, 1.82, (zb + wz0) / 2 - 0.02] });
        const zs = Array.from({ length: 11 }, (_, i) => zb + 0.2 + i * 0.33).filter((z) => sx < 0 || z < wz0 - 0.1 || z > wz1 + 0.1);
        zs.forEach((z, i) => b.add(cyl(0.05, 6e-3, 14).rotateZ(PI / 2), i % 2 ? accent : "paint.white", { p: [sx > 0 ? 1.066 : -1.06, 0.98, z] }));
        labelPlate(b.at({ p: [sx * 1.065, 2.33, sx > 0 ? -2.24 : -0.9], r: [0, sx * PI / 2, 0] }), { w: sx > 0 ? 1 : 1.6, h: sx > 0 ? 0.25 : 0.4, text: "ICE CREAM", bg: "paint.white", fg: accent, plate: trim });
        const dz = sx > 0 ? -2.24 : -1.6;
        const dy0 = 1.3;
        const ds = sx > 0 ? 0.95 : 1.1;
        const xo = (k) => sx > 0 ? 1.058 + k * 4e-3 : -1.058 - k * 4e-3;
        const cone = extrude(roundShape([[0, 0], [0.17 * ds, 0.42 * ds], [-0.17 * ds, 0.42 * ds]], 0.02 * ds, 2), 6e-3);
        b.add(cone, "food.waffle", { p: [xo(sx > 0 ? 0 : 1.5), dy0, dz], r: [0, sx * PI / 2, 0] });
        b.add(cyl(0.16 * ds, 6e-3, 20).rotateZ(PI / 2), accent, { p: [xo(sx > 0 ? 1.5 : 0), dy0 + 0.5 * ds, dz] });
        b.add(cyl(0.13 * ds, 6e-3, 20).rotateZ(PI / 2), second, { p: [xo(sx > 0 ? 3 : 0), dy0 + 0.66 * ds, dz] });
        b.add(cyl(0.035 * ds, 6e-3, 10).rotateZ(PI / 2), "food.cherry", { p: [xo(sx > 0 ? 4.5 : 0), dy0 + 0.79 * ds, dz] });
      }
      b.add(rbox(2.05, 0.14, 0.012, 5e-3), trim, { p: [-0.05, 1.06, zb - 2e-3] });
      b.add(rbox(1.6, 0.8, 0.03, 0.02), glass, { p: [-0.1, 1.95, zb - 0.01] });
      for (const sx of [-1, 1]) b.add(rbox(0.2, 0.12, 0.04, 0.03), "glow.bad", { p: [sx * 0.8, 1.15, zb - 0.01] });
      b.add(rbox(2, 0.2, 0.2, 0.06), chrome, { p: [-0.05, 0.85, zb - 0.08] });
      const cz0 = zf;
      const cz1 = 2.82;
      const cw = 1.96;
      const wsB = [cz0 + 1.02, y0 + 0.88];
      const wsT = [cz0 + 0.66, y0 + 1.42];
      const prof = roundShape([[cz0 - 0.02, y0], [cz1, y0], [cz1, y0 + 0.8], [wsB[0], wsB[1]], [wsT[0], wsT[1]], [cz0 - 0.02, y0 + 1.42]], [0.04, 0.12, 0.2, 0.06, 0.12, 0.04], 4);
      b.add(extrude(prof, cw - 0.04, { bevel: 0.02, bevelSegs: 2 }).rotateY(-PI / 2), body, { p: [-0.05, 0, 0] });
      const sl = [wsT[0] - wsB[0], wsT[1] - wsB[1]];
      const sL = Math.hypot(sl[0], sl[1]);
      const nrm = [-sl[1] / sL, sl[0] / sL];
      if (nrm[0] < 0) {
        nrm[0] = -nrm[0];
        nrm[1] = -nrm[1];
      }
      const gx = 0.84;
      const wsPt = (u, v, off) => {
        const x = (2 * u - 1) * gx;
        const t = 0.08 + v * 0.84;
        const bow = off + 0.035 * (1 - Math.pow(x / gx, 2));
        return [-0.05 + x, wsB[1] + sl[1] * t + nrm[1] * bow, wsB[0] + sl[0] * t + nrm[0] * bow];
      };
      b.add(surface(12, 2, (u, v) => wsPt(u, v, 0.012)), glass);
      const fr = [];
      for (let i = 0; i <= 12; i++) fr.push(wsPt(i / 12, 0, 8e-3));
      for (let i = 1; i <= 4; i++) fr.push(wsPt(1, i / 4, 8e-3));
      for (let i = 11; i >= 0; i--) fr.push(wsPt(i / 12, 1, 8e-3));
      for (let i = 3; i >= 1; i--) fr.push(wsPt(0, i / 4, 8e-3));
      b.add(sweep(fr, 0.024, { closed: true, seg: 60, radial: 6 }), "rubber.black");
      for (const sx of [-1, 1]) {
        const xw = -0.05 + sx * (cw / 2 + 2e-3);
        const win = roundShape([[cz0 + 0.12, y0 + 0.92], [cz0 + 0.9, y0 + 0.92], [cz0 + 0.66, y0 + 1.33], [cz0 + 0.12, y0 + 1.33]], 0.04, 2);
        b.add(extrude(win, 0.012, { bevel: 3e-3, bevelSegs: 1 }).rotateY(-PI / 2), glass, { p: [xw + sx * 4e-3, 0, 0] });
        b.add(cbox(8e-3, 0.85, 0.012), "plastic.dark", { p: [xw + sx * 2e-3, y0 + 0.5, cz0 + 0.98] });
        b.add(rbox(0.03, 0.03, 0.12, 0.01), chrome, { p: [xw + sx * 0.01, y0 + 0.78, cz0 + 0.8] });
        b.add(rod([xw, y0 + 1, cz0 + 1.02], [xw + sx * 0.14, y0 + 1.05, cz0 + 1.02], 0.012, 0.012, 6), "plastic.dark");
        b.add(rbox(0.05, 0.22, 0.12, 0.02), "plastic.dark", { p: [xw + sx * 0.17, y0 + 1.05, cz0 + 1.02] });
        b.add(cyl(0.1, 0.04, 14).rotateX(PI / 2), "glow.warm", { p: [-0.05 + sx * 0.66, y0 + 0.55, cz1 + 0.02] });
        b.add(torus(0.1, 0.012, 5, 16), chrome, { p: [-0.05 + sx * 0.66, y0 + 0.55, cz1 + 0.04] });
      }
      b.add(rbox(0.9, 0.3, 0.04, 0.02), chrome, { p: [-0.05, y0 + 0.5, cz1 + 0.01] });
      for (let i = 0; i < 4; i++) b.add(cbox(0.84, 0.02, 0.02), "metal.dark", { p: [-0.05, y0 + 0.4 + i * 0.07, cz1 + 0.03] });
      b.add(rbox(2.05, 0.18, 0.2, 0.06), chrome, { p: [-0.05, y0 + 0.02, cz1 + 0.06] });
      for (const sx of [-1, 1]) b.add(rbox(0.012, 0.14, cz1 - cz0 - 0.1, 5e-3), trim, { p: [-0.05 + sx * (cw / 2 + 6e-3), 1.06, (cz0 + cz1) / 2] });
      b.mark("seat", [-0.5, y0 + 0.45, cz0 + 0.4]);
      b.mark("eye", [-0.5, y0 + 1.15, cz0 + 0.45]);
      const cs = b.at({ p: [-0.1, y1, 0.5], s: 1.65 });
      cs.add(cyl(0.12, 0.08, 14), trim);
      cs.add(lathe([[0, 0], [0.16, 0.42], [0.17, 0.44], [0, 0.44]], 16, 40), "food.waffle", { p: [0, 0.06, 0] });
      cs.add(sphere(0.17, 16, 12), accent, { p: [0, 0.58, 0] });
      cs.add(sphere(0.13, 14, 10), second, { p: [0, 0.78, 0] });
      cs.add(sphere(0.025, 8, 6), "food.cherry", { p: [0, 0.92, 0] });
      b.add(lathe([[0.03, 0], [0.12, 0.18], [0.13, 0.2], [0.04, 0.2]], 14, 40).rotateX(PI / 2), chrome, { p: [-0.1, y1 + 0.1, zf - 0.15] });
      for (let i = 0; i < 3; i++) b.mark(`queue${i}`, [1.85 + i * 0.8, 0, wzc], aim([-1, 0, 0]));
    }
  },
  towerCrane: {
    desc: "Tower crane, 24 m mast with a 22 m jib (30 m tall, 31 m long): yellow lattice mast with heavy chords on a 5 m concrete pad with stacked ballast and anchor bolts, slewing unit with a 2 m white operator cab with dark glass, tower head with pendant ties, counter jib with stacked concrete counterweights and winch, trolley and a 1.1 m yellow / black striped hook block on a hoist cable; jib +Z. States slew -1..1 (half turns, part slew), trolley 0..1 (along the jib), hook 0..1 (hook drop 2 -> 17 m). Anchors slew, trolley, hook, cab (operator eye), seat",
    category: "vehicles",
    tags: ["tower crane", "crane", "construction", "building site", "hoist", "hook", "lift"],
    slots: { steel: "paint.accent", trim: "paint.dark", cab: "paint.white", glass: "glass.tinted", weight: "stone.dark", base: "stone.light", cable: "metal.dark", hook: "paint.primary" },
    anchors: ["slew", "trolley", "hook", "cab", "seat"],
    budget: "large",
    states: {
      slew: { desc: "jib rotation -1..1 (half turns)", default: 0, range: [-1, 1], apply: (obj, v) => {
        const s = obj.getObjectByName("slew");
        if (s) s.rotation.y = Number(v) * PI;
      } },
      trolley: { desc: "trolley position along the jib 0 (mast) .. 1 (tip)", default: 0.5, range: [0, 1], apply: (obj, v) => {
        const t = obj.getObjectByName("trolley");
        if (t) t.position.z = lerp(3.2, 20.5, Math.min(1, Math.max(0, Number(v))));
      } },
      hook: {
        desc: "hook drop 0 (2 m under the jib) .. 1 (17 m)",
        default: 0.3,
        range: [0, 1],
        apply: (obj, v) => {
          const d = lerp(2, 17, Math.min(1, Math.max(0, Number(v))));
          const h = obj.getObjectByName("hook");
          const cbl = obj.getObjectByName("hoistCable");
          if (h) h.position.y = -d;
          if (cbl) cbl.scale.y = d - 0.35;
        }
      }
    },
    gallery: { working: { state: { slew: 0.25, trolley: 0.85, hook: 0.6 } } },
    build(c) {
      const b = c.b;
      const steel = c.m("steel");
      const trim = c.m("trim");
      const top = 24;
      b.add(rbox(5, 0.6, 5, 0.08), c.m("base"), { p: [0, 0.3, 0] });
      for (const sx of [-1, 1]) {
        for (let row = 0; row < 2; row++) {
          for (const zz of [-1.25, 0, 1.25]) b.add(rbox(0.95, 0.5, 1.2, 0.05), c.m("weight"), { p: [sx * 1.55, 0.85 + row * 0.5, zz] });
        }
        for (const zz of [-1.25, 0, 1.25]) b.add(torus(0.06, 0.015, 4, 10), "metal.dark", { p: [sx * 1.55, 1.6, zz] });
      }
      for (const [x, z] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) {
        b.add(rbox(0.5, 0.06, 0.5, 0.015), "metal.dark", { p: [x, 0.63, z] });
        for (const [dx, dz] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]]) {
          b.add(cyl(0.035, 0.08, 6), "metal.steel", { p: [x + dx, 0.66, z + dz] });
          b.add(cyl(0.018, 0.13, 6), "metal.steel", { p: [x + dx, 0.66, z + dz] });
        }
      }
      for (const sz of [-1, 1]) for (let k = 0; k < 7; k++) b.add(rbox(0.3, 0.12, 0.012, 4e-3), k % 2 ? c.m("steel") : trim, { p: [-1.8 + k * 0.6, 0.48, sz * 2.504] });
      latticeMast(b, 1.6, 0.6, top, steel, 0.13);
      b.add(rbox(0.05, top - 0.6, 0.05, 0.01), trim, { p: [0.2, (top + 0.6) / 2, 0.55] });
      b.add(rbox(0.05, top - 0.6, 0.05, 0.01), trim, { p: [-0.2, (top + 0.6) / 2, 0.55] });
      const sl = b.part("slew", { p: [0, top, 0] });
      sl.add(cyl(0.95, 0.4, 24), trim);
      sl.add(rbox(2, 0.3, 2.4, 0.05), steel, { p: [0, 0.55, 0] });
      const cab = sl.at({ p: [-1.8, 0.7, 0.75] });
      cab.add(rbox(1.9, 2.2, 2.1, 0.14), c.m("cab"), { p: [0, 1.1, 0] });
      cab.add(rbox(1.62, 1.36, 0.08, 0.05), trim, { p: [0, 1.28, 1.04] });
      cab.add(rbox(1.5, 1.24, 0.04, 0.03), c.m("glass"), { p: [0, 1.28, 1.08] });
      cab.add(rbox(0.06, 1.24, 0.06, 0.02), trim, { p: [0, 1.28, 1.1] });
      cab.add(rbox(0.08, 1.16, 1.6, 0.05), trim, { p: [-0.94, 1.32, 0.1] });
      cab.add(rbox(0.04, 1.04, 1.48, 0.03), c.m("glass"), { p: [-0.98, 1.32, 0.1] });
      cab.add(rbox(1.94, 0.14, 2.14, 0.05), trim, { p: [0, 0.07, 0] });
      cab.add(rbox(1.94, 0.1, 2.14, 0.04), trim, { p: [0, 2.15, 0] });
      for (let k = 0; k < 6; k++) cab.add(rbox(0.16, 0.12, 0.012, 4e-3), k % 2 ? steel : trim, { p: [-0.75 + k * 0.3, 0.42, 1.056] });
      sl.mark("cab", [-1.8, 0.7 + 1.5, 1]);
      sl.mark("seat", [-1.8, 0.7 + 0.65, 0.75]);
      const ap = [0, 6.2, 0];
      for (const [x, z] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) sl.add(rod([x, 0.7, z], ap, 0.07, 0.06, 6), steel);
      for (let k = 1; k <= 2; k++) {
        const t = k / 3;
        const s = 0.6 * (1 - t);
        const y = lerp(0.7, ap[1], t);
        sl.add(rod([-s, y, -s], [s, y, s], 0.04, 0.04, 5), steel);
        sl.add(rod([s, y, -s], [-s, y, s], 0.04, 0.04, 5), steel);
      }
      sl.add(sphere(0.18, 10, 8), c.m("hook"), { p: ap });
      lamp(sl, { r: 0.1, look: "glow.bad", name: "beacon", at: [0, ap[1] + 0.2, 0] });
      const jb = sl.at({ p: [0, 0.7, 0] });
      latticeJib(jb, 1.2, 1.4, 0.6, 22, steel, 0.12, 0.3);
      jb.add(rbox(0.25, 0.25, 0.4, 0.05), c.m("hook"), { p: [0, 0.6, 22.1] });
      for (const sx of [-1, 1]) {
        jb.add(rbox(0.16, 0.24, 8.6, 0.03), steel, { p: [sx * 0.65, 0, -4.6] });
        jb.add(rod([sx * 0.65, 0.9, -0.6], [sx * 0.65, 0.9, -8.6], 0.025, 0.025, 5), trim);
      }
      for (let z = -1; z > -9; z -= 1.2) jb.add(rbox(1.46, 0.12, 0.12, 0.02), steel, { p: [0, 0, z] });
      jb.add(rbox(1.1, 0.04, 7.6, 0.01), "metal.dark", { p: [0, 0.14, -4.6] });
      for (let i = 0; i < 4; i++) jb.add(rbox(2, 0.5, 1.4, 0.06), c.m("weight"), { p: [0, -1.25 + i * 0.5 + 0.25, -7.7] });
      for (const sx of [-1, 1]) jb.add(rbox(0.1, 2.3, 0.14, 0.02), trim, { p: [sx * 1.05, -0.1, -7.7] });
      for (let k = 0; k < 6; k++) jb.add(rbox(0.33, 0.14, 0.012, 4e-3), k % 2 ? steel : trim, { p: [-0.84 + k * 0.335, 0.5, -6.994] });
      jb.add(rbox(1, 0.8, 1.4, 0.06), trim, { p: [0, 0.55, -3] });
      jb.add(cyl(0.3, 0.9, 16).rotateZ(PI / 2), steel, { p: [0, 0.5, -4.3] });
      sl.add(rod(ap, [0, 0.7 + 1.4 * (1 - 0.3 * 14 / 21.4), 14], 0.03, 0.03, 4), trim);
      sl.add(rod(ap, [0, 0.7 + 1.4 * 0.9, 7], 0.03, 0.03, 4), trim);
      for (const sx of [-1, 1]) sl.add(rod(ap, [sx * 0.65, 0.82, -8.4], 0.03, 0.03, 4), trim);
      const tr = sl.part("trolley", { p: [0, 0.7, 12] });
      tr.add(rbox(1, 0.3, 0.9, 0.05), c.m("hook"), { p: [0, -0.2, 0] });
      for (const sx of [-1, 1]) for (const sz of [-0.3, 0.3]) tr.add(cyl(0.07, 0.06, 10).rotateZ(PI / 2), trim, { p: [sx * 0.55, 0.05, sz] });
      const cg = merge([cyl(0.015, 1, 6).translate(-0.12, -1, 0), cyl(0.015, 1, 6).translate(0.12, -1, 0)], false);
      tr.mesh("hoistCable", cg, c.m("cable"), { p: [0, -0.35, 0] });
      const hk = tr.part("hook", { p: [0, -6, 0], s: 1.8 });
      hk.add(rbox(0.62, 0.66, 0.36, 0.06), steel, { p: [0, 0, 0] });
      for (const sz of [-1, 1]) for (const g of hazardStripes(0.54, 0.5, 5)) hk.add(g, trim, { p: [0, 0, sz * 0.182], r: [0, sz > 0 ? 0 : PI, 0] });
      hk.add(xcyl(0.22, 0.66, 18), trim, { p: [0, 0.2, 0] });
      hk.add(cyl(0.07, 0.2, 10), "metal.steel", { p: [0, -0.53, 0] });
      hk.add(sweep([[0, -0.52, 0], [0, -0.78, 0], [0, -1, 0.06], [0, -1.05, 0.22], [0, -0.95, 0.33], [0, -0.82, 0.31]], (t) => 0.07 - 0.035 * t, { seg: 16, radial: 8, caps: "round" }), "metal.steel");
    }
  },
  submarineCockpit: {
    desc: "Submarine control room interior kit, 3.5 m wide U-shaped cockpit: light riveted grey-green bulkhead (corner-shaded) with side wings curving forward, arched ceiling ribs braced to the walls by knee brackets and a crown beam, a porthole, copper pipes and gauges, control console with a big centred 60 cm sonar CRT glowing green in a brass bezel (rotating sweep, blips), dive-plane wheel and valve wheel (1.3x), periscope tube with two handles and an eyepiece at 1.6 m, stool, big red alert lamp and a ceiling-wide alert band; plain hull plating outside (interior kit); operator faces -Z (stand at +Z). States sweep 0..1 (sonar sweep angle), alert (red lamp, red sonar sweep, red strip across the top and a red wash over the walls and floor). Anchors sonar (+Z = out of the screen), wheel0, wheel1 (parts, spin on rotation.z), periscope (eyepiece), seat, eye",
    category: "vehicles",
    tags: ["submarine", "sonar", "cockpit", "control room", "periscope", "navy", "underwater", "steampunk"],
    slots: { wall: "paint.secondary", trim: "metal.brass", pipe: "metal.copper", console: "paint.dark", floor: "metal.steel", screen: "glow.ok", hull: "metal.brushed" },
    anchors: ["sonar", "wheel0", "wheel1", "periscope", "seat", "eye"],
    budget: "large",
    ao: 0.2,
    states: {
      sweep: { desc: "sonar sweep angle 0..1 (one turn)", default: 0.15, range: [0, 1], apply: (obj, v) => {
        const s = obj.getObjectByName("sonarSweep");
        if (s) s.rotation.z = -Number(v) * TAU;
      } },
      alert: {
        desc: "red alert: lamp, sonar screen + sweep, and the ceiling-wide band turn red",
        default: false,
        apply: (obj, v) => {
          const on = !!v;
          for (const [n, vis] of [["alertLamp", on], ["alertOff", !on], ["alertStrip", on], ["alertStripOff", !on], ["sweepRed", on], ["sweepGreen", !on], ["screenAlert", on], ["screenOk", !on]]) {
            const o = obj.getObjectByName(n);
            if (o) o.visible = vis;
          }
          redWash(obj, on);
        }
      }
    },
    gallery: { alert: { state: { alert: true, sweep: 0.6 } } },
    build(c) {
      const b = c.b;
      const wallL = c.m("wall", 10466213);
      const trim = c.m("trim");
      const pipe = c.m("pipe");
      const con = c.m("console");
      const W = 3;
      const Hh = 2.4;
      const zw = (x) => -0.75 + 0.4 * Math.pow(x / (W / 2), 2);
      b.mesh("washFloor", rbox(W + 0.1, 0.06, 1.9, 0.02), c.m("floor"), { p: [0, 0.03, 0.05] });
      for (let i = -6; i <= 6; i++) b.add(rbox(W, 0.012, 0.02, 4e-3), "metal.dark", { p: [0, 0.062, i * 0.14] });
      const wallPt = (u, v) => {
        const x = (u - 0.5) * W;
        return [x, 0.06 + v * Hh, zw(x)];
      };
      const cornerAO = (g, xEdge) => tint(g, (x, y) => {
        const e = Math.min(1, Math.max(0, (xEdge - Math.abs(x)) / 0.35));
        const f = Math.min(1, Math.max(0, (y - 0.06) / 0.3)) * Math.min(1, Math.max(0, (Hh + 0.06 - y) / 0.25));
        return 0.45 + 0.55 * Math.min(1, 0.35 + 0.65 * e) * (0.55 + 0.45 * f);
      });
      b.mesh("washWall", cornerAO(surface(16, 6, wallPt), W / 2), wallL);
      b.add(surface(16, 4, (u, v) => {
        const p = wallPt(u, v);
        return [p[0], p[1], p[2] - 0.04];
      }, { flip: true }), c.m("hull"));
      b.add(sweep([[-W / 2, Hh + 0.06, zw(-W / 2) - 0.02], [-W / 4, Hh + 0.06, zw(-W / 4) - 0.02], [0, Hh + 0.06, zw(0) - 0.02], [W / 4, Hh + 0.06, zw(W / 4) - 0.02], [W / 2, Hh + 0.06, zw(W / 2) - 0.02]], () => [0.03, 0.05], { seg: 24, radial: 6, caps: true }), trim);
      for (const x of [-1.45, -0.55, 0.55, 1.45]) {
        b.add(rbox(0.1, Hh, 0.08, 0.02), wallL, { p: [x, 0.06 + Hh / 2, zw(x) + 0.04], r: [0, -Math.atan(0.8 * x / (W * W / 4)), 0] });
        for (let k = 0; k < 8; k++) b.add(sphere(0.012, 4, 2), trim, { p: [x, 0.3 + k * 0.28, zw(x) + 0.085] });
      }
      for (const sx of [-1, 1]) {
        const x = sx * (W / 2 - 0.02);
        b.add(rbox(0.1, Hh + 0.1, 0.2, 0.025), "metal.iron", { p: [x, 0.06 + (Hh + 0.1) / 2, zw(x) - 0.02], r: [0, -Math.atan(0.8 * x / (W * W / 4)), 0] });
      }
      const ph = [-1, 1.6, zw(-1) + 0.02];
      const pr = aim([-(0.8 * -1) / (W * W / 4), 0, 1]);
      b.add(torus(0.24, 0.05, 8, 24), trim, { p: ph, r: pr });
      b.add(disc(0.24, 24).rotateX(PI / 2), "water.sea", { p: ph, r: pr });
      for (let k = 0; k < 8; k++) b.add(sphere(0.02, 5, 3), trim, { p: [ph[0] + Math.cos(k / 8 * TAU) * 0.3, ph[1] + Math.sin(k / 8 * TAU) * 0.3, ph[2] + 0.03] });
      for (const [y, r] of [[2.2, 0.05], [2.05, 0.035]]) {
        const pts = [];
        for (let i = 0; i <= 10; i++) {
          const x = (i / 10 - 0.5) * (W - 0.1);
          pts.push([x, y, zw(x) + 0.16]);
        }
        b.add(sweep(pts, r, { seg: 16, radial: 6 }), pipe);
      }
      b.add(sweep([[1.3, 0.06, zw(1.3) + 0.25], [1.3, 1.95, zw(1.3) + 0.25], [1.2, 2.2, zw(1.2) + 0.18]], 0.04, { seg: 10, radial: 6 }), pipe);
      b.add(sweep([[-1.3, 0.06, zw(-1.3) + 0.25], [-1.3, 1.95, zw(-1.3) + 0.25], [-1.2, 2.05, zw(-1.2) + 0.18]], 0.035, { seg: 10, radial: 6 }), pipe);
      for (const x of [-0.9, 0.95]) {
        const gp = [x, 1.92, zw(x) + 0.2];
        b.add(cyl(0.11, 0.04, 18).rotateX(PI / 2), trim, { p: gp });
        b.add(disc(0.094, 18).rotateX(PI / 2), "paint.white", { p: [gp[0], gp[1], gp[2] + 0.0205] });
        b.add(torus(0.078, 4e-3, 3, 18), "ink", { p: [gp[0], gp[1], gp[2] + 0.021] });
        b.add(cbox(8e-3, 0.072, 4e-3), "paint.primary", { p: [gp[0] + 0.016, gp[1] + 0.026, gp[2] + 0.024], r: [0, 0, -0.6] });
        b.add(rod([x, 1.87, gp[2] - 0.02], [x, 1.84, gp[2] - 0.05], 0.012, 0.012, 6), trim);
      }
      wheel(b.at({ p: [-1.3, 1.15, zw(-1.3) + 0.38], r: [0, PI / 2, 0] }), { r: 0.31, style: "valve", look: "paint.primary", rim: trim, name: "wheel1" });
      b.add(rod([-1.3, 1.15, zw(-1.3) + 0.25], [-1.3, 1.15, zw(-1.3) + 0.38], 0.03, 0.03, 8), trim);
      b.add(cyl(0.06, 0.12, 12), trim, { p: [-1.3, 1.09, zw(-1.3) + 0.25] });
      const cz = -0.25;
      b.add(rbox(1.48, 0.12, 0.4, 0.02), "ink", { p: [0, 0.06 + 0.06, cz - 0.06] });
      b.add(rbox(1.6, 0.74, 0.5, 0.04), con, { p: [0, 0.18 + 0.37, cz] });
      for (const x of [-0.52, 0, 0.52]) {
        b.add(rbox(0.48, 0.6, 0.014, 6e-3), wallL, { p: [x, 0.55, cz + 0.252] });
        b.add(rbox(0.12, 0.025, 0.025, 8e-3), trim, { p: [x, 0.74, cz + 0.268] });
        for (const [dx, dy2] of [[-0.21, -0.27], [0.21, -0.27], [-0.21, 0.27], [0.21, 0.27]]) b.add(sphere(8e-3, 4, 3), trim, { p: [x + dx, 0.55 + dy2, cz + 0.26] });
      }
      b.add(rbox(1.62, 0.03, 0.03, 8e-3), trim, { p: [0, 0.195, cz + 0.25] });
      b.add(rbox(1.6, 0.06, 0.55, 0.03), trim, { p: [0, 0.92, cz + 0.02] });
      const panel = b.at({ p: [0, 1.32, cz - 0.08], r: [-0.3, 0, 0] });
      panel.add(rbox(1.6, 0.76, 0.12, 0.04), con, { p: [0, 0, -0.06] });
      const SR = 0.3;
      panel.add(torus(SR + 0.02, 0.045, 8, 32), trim, { p: [0, 0, 0.02] });
      for (let k = 0; k < 12; k++) panel.add(sphere(0.012, 4, 2), "metal.dark", { p: [Math.cos(k / 12 * TAU) * (SR + 0.02), Math.sin(k / 12 * TAU) * (SR + 0.02), 0.06] });
      panel.add(cyl(SR + 5e-3, 0.03, 32).rotateX(PI / 2), "ink", { p: [0, 0, -0.024] });
      panel.mesh("screenOk", disc(SR, 32).rotateX(PI / 2), crtMat("screen"), { p: [0, 0, 6e-3] });
      panel.mesh("screenAlert", disc(SR, 32).rotateX(PI / 2), M(2754054, "gloss"), { p: [0, 0, 6e-3] });
      for (const r of [0.1, 0.2]) panel.add(torus(r, 4e-3, 3, 36), crtMat("line"), { p: [0, 0, 8e-3] });
      panel.add(rbox(SR * 2 - 0.02, 5e-3, 2e-3, 1e-3), crtMat("trail"), { p: [0, 0, 8e-3] });
      panel.add(rbox(5e-3, SR * 2 - 0.02, 2e-3, 1e-3), crtMat("trail"), { p: [0, 0, 8e-3] });
      const sw = panel.part("sonarSweep", { p: [0, 0, 0.011] });
      const swG = sw.part("sweepGreen");
      swG.add(sectorGeo(SR - 0.01, PI / 2, PI / 2 + 0.8, 12), crtMat("trail"));
      swG.add(rbox(0.016, SR - 0.01, 2e-3, 1e-3), "glow.interact", { p: [0, (SR - 0.01) / 2, 1e-3] });
      swG.add(cyl(0.016, 3e-3, 10).rotateX(PI / 2), crtMat("line"));
      const swR = sw.part("sweepRed");
      swR.add(sectorGeo(SR - 0.01, PI / 2, PI / 2 + 0.8, 12), crtMat("redTrail"));
      swR.add(rbox(0.016, SR - 0.01, 2e-3, 1e-3), crtMat("alarm"), { p: [0, (SR - 0.01) / 2, 1e-3] });
      swR.add(cyl(0.016, 3e-3, 10).rotateX(PI / 2), crtMat("alarm"));
      for (const [x, y] of [[0.11, 0.08], [-0.15, -0.05], [0.04, -0.18]]) panel.add(sphere(0.011, 6, 4).scale(1, 1, 0.4), "glow.bad", { p: [x, y, 0.01] });
      panel.mark("sonar", [0, 0, 0.015]);
      for (const [x, y] of [[-0.58, 0.16], [-0.58, -0.08]]) dial(panel.at({ p: [x, y, 0] }), { r: 0.09, name: `dial${y > 0 ? -0.55 : -0.35}` });
      for (let i = 0; i < 4; i++) button(panel.at({ p: [0.5 + i % 2 * 0.14, 0.14 - Math.floor(i / 2) * 0.14, 0] }), { r: 0.034, look: i === 0 ? "glow.bad" : i === 1 ? "glow.ok" : "glow.interact", name: `btn${i}` });
      for (let i = 0; i < 3; i++) panel.add(rbox(0.05, 0.08, 0.03, 0.01), "metal.chrome", { p: [-0.67 + i * 0.12, -0.26, 0.02] });
      b.add(rbox(0.22, 1.1, 0.22, 0.03), con, { p: [1.05, 0.06 + 0.55, cz + 0.05] });
      wheel(b.at({ p: [1.05, 1.32, cz + 0.22], r: [0, PI / 2, 0] }), { r: 0.39, style: "ship", look: "wood.dark", rim: trim, name: "wheel0" });
      const wingPt = (side, u, v, off = 0) => {
        const P0 = [1.5, zw(1.5)];
        const P1 = [1.72, zw(1.5) + 0.117];
        const P2 = [1.74, 0.95];
        const t = u;
        const x = (1 - t) * (1 - t) * P0[0] + 2 * (1 - t) * t * P1[0] + t * t * P2[0];
        const z = (1 - t) * (1 - t) * P0[1] + 2 * (1 - t) * t * P1[1] + t * t * P2[1];
        return [side * (x + off), 0.06 + v * Hh, z];
      };
      for (const side of [-1, 1]) {
        b.add(surface(10, 3, (u, v) => wingPt(side, u, v, 0.04), { flip: side > 0 }), c.m("hull"));
        const wIn = surface(10, 4, (u, v) => wingPt(side, u, v), { flip: side < 0 });
        b.mesh(`washWing${side > 0 ? "L" : "R"}`, tint(wIn, (_x, y, z) => {
          const f = Math.min(1, Math.max(0, (y - 0.06) / 0.3)) * Math.min(1, Math.max(0, (Hh + 0.06 - y) / 0.25));
          const e = Math.min(1, Math.max(0, (z - zw(1.5)) / 0.35));
          return 0.45 + 0.55 * Math.min(1, 0.35 + 0.65 * e) * (0.55 + 0.45 * f);
        }), wallL);
        const top = [];
        for (let i = 0; i <= 10; i++) top.push(wingPt(side, i / 10, 1, 0.02));
        b.add(sweep(top.map(([x, y, z]) => [x, y, z]), () => [0.03, 0.05], { seg: 14, radial: 6, caps: true, up: [0, 1, 0] }), trim);
        for (const u of [0.45, 1]) {
          const end = u === 1;
          const p = wingPt(side, u, 0, end ? 0.02 : -0.03);
          const rw = end ? 0.11 : 0.06;
          b.add(rbox(rw, Hh, 0.1, 0.02), "metal.iron", { p: [p[0], 0.06 + Hh / 2, p[2] - (end ? 0.045 : 0)] });
          for (let k = 0; k < 7; k++) b.add(sphere(0.012, 4, 2), trim, { p: [p[0] - side * (rw / 2 + 2e-3), 0.35 + k * 0.3, p[2] - (end ? 0.045 : 0)] });
        }
        const pp = [];
        for (let i = 0; i <= 8; i++) pp.push(wingPt(side, i / 8, 0.62, -0.08));
        b.add(sweep(pp, 0.035, { seg: 12, radial: 6 }), pipe);
        const g = wingPt(side, 0.6, 0.55, -0.045);
        b.add(cyl(0.07, 0.03, 14).rotateZ(PI / 2), trim, { p: g });
        b.add(cyl(0.058, 4e-3, 14).rotateZ(PI / 2), "paint.white", { p: [g[0] - side * 0.016, g[1], g[2]] });
        b.add(cbox(4e-3, 0.05, 6e-3), "ink", { p: [g[0] - side * 0.019, g[1] + 0.015, g[2] + 0.01], r: [0.6, 0, 0] });
      }
      const archY = (x) => Hh + 0.06 + 0.32 * (1 - Math.pow(x / 1.74, 2));
      const archAt = (z, xw) => {
        const o = [];
        for (let i = 0; i <= 14; i++) {
          const x = (i / 14 - 0.5) * 2 * xw;
          o.push([x, archY(x), z]);
        }
        return o;
      };
      const pz = 0.55;
      for (const z of [pz, 0.92]) b.add(sweep(archAt(z, wingPt(1, z > 0.9 ? 0.985 : 0.82, 1)[0]), () => [0.05, 0.035], { seg: 20, radial: 4, up: [0, 0, 1] }), "metal.iron");
      for (const x of [-0.6, 0.6]) b.add(rod([x, archY(x) - 0.06, zw(x) + 0.1], [x, archY(x) - 0.06, 0.92], 0.035, 0.035, 6), pipe);
      for (const z of [pz, 0.92]) {
        const xw = wingPt(1, z > 0.9 ? 0.985 : 0.82, 1)[0];
        for (const sx of [-1, 1]) {
          const xi = sx * (xw - 0.42);
          b.add(rod([sx * (xw - 0.03), Hh - 0.35, z], [xi, archY(xi) - 0.02, z], 0.035, 0.035, 6), "metal.iron");
          b.add(rbox(0.1, 0.42, 0.08, 0.02), "metal.iron", { p: [sx * (xw - 0.04), Hh - 0.12, z] });
          for (const yy of [Hh - 0.3, Hh + 0]) b.add(sphere(0.016, 5, 3), trim, { p: [sx * (xw - 0.095), yy, z] });
        }
      }
      b.add(rbox(0.1, 0.07, 0.92 - zw(0) + 0.04, 0.02), "metal.iron", { p: [0, archY(0) + 0.01, (zw(0) + 0.92) / 2] });
      const px = -0.3;
      const ey = 1.6;
      const topY = archY(px) - 0.03;
      b.add(cyl(0.2, 0.06, 16), trim, { p: [px, topY - 0.03, pz] });
      b.add(cyl(0.1, topY - (ey + 0.12), 16), "metal.steel", { p: [px, ey + 0.12, pz] });
      for (const y of [ey + 0.3, ey + 0.55, ey + 0.8]) b.add(cyl(0.115, 0.035, 12), trim, { p: [px, y, pz] });
      b.add(rbox(0.3, 0.28, 0.28, 0.05), "paint.dark", { p: [px, ey, pz] });
      b.add(rbox(0.16, 0.1, 0.12, 0.03), "paint.dark", { p: [px, ey + 0.02, pz + 0.16] });
      b.add(cyl(0.045, 0.06, 12).rotateX(PI / 2), "rubber.black", { p: [px, ey + 0.02, pz + 0.215] });
      b.add(torus(0.045, 0.01, 5, 12), trim, { p: [px, ey + 0.02, pz + 0.255] });
      for (const sx of [-1, 1]) {
        b.add(rod([px + sx * 0.15, ey - 0.05, pz], [px + sx * 0.34, ey - 0.05, pz], 0.026, 0.026, 8), "metal.dark");
        b.add(rod([px + sx * 0.34, ey - 0.03, pz], [px + sx * 0.34, ey - 0.24, pz], 0.034, 0.034, 10), "rubber.black");
      }
      b.add(cyl(0.05, 0.12, 10), "metal.dark", { p: [px, ey - 0.25, pz] });
      b.mark("periscope", [px, ey + 0.02, pz + 0.28], aim([0, 0, 1]));
      b.add(cyl(0.03, 0.55, 10), "metal.steel", { p: [0.15, 0.06, 0.45] });
      b.add(cyl(0.2, 0.02, 16), "metal.dark", { p: [0.15, 0.06, 0.45] });
      b.add(cyl(0.18, 0.07, 18), "leather", { p: [0.15, 0.6, 0.45] });
      b.mark("seat", [0.15, 0.67, 0.45]);
      b.mark("eye", [0.15, 1.42, 0.4]);
      const al = [0, 2.2, zw(0) + 0.42];
      b.add(rod([0, 2.455, zw(0) + 0.01], [0, 2.455, al[2]], 0.022, 0.022, 8), "metal.iron");
      b.add(rod([0, 2.455, al[2]], [0, al[1] + 0.12, al[2]], 0.022, 0.022, 8), "metal.iron");
      b.add(cyl(0.08, 0.04, 14), trim, { p: [0, al[1] + 0.1, al[2]] });
      b.add(cyl(0.1, 0.03, 16), trim, { p: [0, al[1] - 0.135, al[2]] });
      b.mesh("alertLamp", sphere(0.12, 14, 10), crtMat("alarm"), { p: al });
      b.mesh("alertOff", sphere(0.119, 14, 10), 7171435, { p: al });
      for (let k = 0; k < 4; k++) b.add(torus(0.124, 6e-3, 3, 14).rotateY(k / 4 * PI), trim, { p: al });
      const strip = [];
      for (let i = 0; i <= 12; i++) {
        const x = (i / 12 - 0.5) * (W - 0.2);
        strip.push([x, 2.33, zw(x) + 0.12]);
      }
      const crown = [];
      for (let i = 0; i <= 8; i++) {
        const zz = lerp(zw(0.75) + 0.2, 0.86, i / 8);
        crown.push([0.75, archY(0.75) - 0.07, zz]);
      }
      const crown2 = crown.map(([x, y, zz]) => [-x, y, zz]);
      const sg = merge([
        sweep(strip, () => [0.07, 0.02], { seg: 20, radial: 4, caps: true, up: [0, 1, 0] }),
        sweep(crown, () => [0.015, 0.06], { seg: 10, radial: 4, caps: true, up: [0, 1, 0] }),
        sweep(crown2, () => [0.015, 0.06], { seg: 10, radial: 4, caps: true, up: [0, 1, 0] })
      ], false);
      b.mesh("alertStrip", sg, crtMat("alarm"));
      b.mesh("alertStripOff", sg.clone(), 3810338);
    }
  }
  // @@END
};
export {
  lib36b
};
