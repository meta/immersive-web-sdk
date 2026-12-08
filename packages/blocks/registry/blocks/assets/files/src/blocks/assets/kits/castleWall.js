/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  CircleGeometry,
  DoubleSide,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Vector3
} from "@iwsdk/core";
import { box, lathe, noise3, rbox, rod } from "../core.js";
import { blob, cyl, torus } from "../geo.js";
import { colorMat, doubleSided, getTheme, setTheme, tint } from "../look.js";
import { cloth } from "../parts/cloth.js";
import { flame as fireFlame } from "../parts/fx.js";
const PI = Math.PI;
const BODY = 5;
const WALK = 5.04;
const SILL = BODY + 0.9;
const COPE = 0.06;
const MERLON = 0.5;
const FRONT = -1.1;
const hash = (a, b, s) => {
  const x = Math.sin(a * 127.1 + b * 311.7 + s * 74.7) * 43758.5453;
  return x - Math.floor(x);
};
const lin = (v) => Math.pow(Math.max(0, v), 2.2);
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
function baked(k, id, pl, opts = {}) {
  const obj = k.asset(id, pl, opts);
  if (!obj) return obj;
  k.root.updateMatrixWorld(true);
  const inv = new Matrix4().copy(k.root.matrixWorld).invert();
  const done = [];
  obj.traverseVisible((o) => {
    const m = o;
    if (!m.isMesh || m.isInstancedMesh || Array.isArray(m.material)) return;
    const mat = m.material;
    if (mat.map || !m.geometry.getAttribute("normal")) return;
    const g = m.geometry.clone().applyMatrix4(new Matrix4().multiplyMatrices(inv, m.matrixWorld));
    k.geo(g, mat);
    done.push(m);
  });
  for (const m of done) m.removeFromParent();
  return obj;
}
function ashlarBox(w, h, d, o = {}) {
  const seed = o.seed ?? 1;
  const bw = o.bw ?? 0.62;
  const bh = o.bh ?? 0.34;
  const amt = o.amt ?? 0.24;
  const j = o.joint ?? 0.03;
  const mortar = o.mortar ?? 0.6;
  const faces = o.faces ?? ["+x", "-x", "+y", "+z", "-z"];
  const pos = [];
  const nor = [];
  const col = [];
  const quad = (c, u, v, n, f) => {
    const a = c;
    const b = [c[0] + u[0], c[1] + u[1], c[2] + u[2]];
    const e = [b[0] + v[0], b[1] + v[1], b[2] + v[2]];
    const dd = [c[0] + v[0], c[1] + v[1], c[2] + v[2]];
    for (const p of [a, b, e, a, e, dd]) {
      pos.push(p[0], p[1], p[2]);
      nor.push(n[0], n[1], n[2]);
      col.push(lin(f[0]), lin(f[1]), lin(f[2]));
    }
  };
  const face = (ctr, U, V, n, lu, lv, fi, top) => {
    const at = (s, t, off) => [ctr[0] + U[0] * s + V[0] * t + n[0] * off, ctr[1] + U[1] * s + V[1] * t + n[1] * off, ctr[2] + U[2] * s + V[2] * t + n[2] * off];
    const sc = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
    quad(at(-lu / 2, -lv / 2, 0), sc(U, lu), sc(V, lv), n, [mortar, mortar, mortar * 0.95]);
    const ch = top ? bw * 0.8 : bh;
    const base = top ? -lv / 2 : (o.y0 ?? 0) - lv / 2;
    const r0 = Math.floor(base / ch);
    const r1 = Math.ceil((base + lv) / ch);
    for (let r = r0; r < r1; r++) {
      const t0 = Math.max(-lv / 2, r * ch - base - lv / 2);
      const t1 = Math.min(lv / 2, (r + 1) * ch - base - lv / 2);
      if (t1 - t0 < 0.03) continue;
      let s = -lu / 2 - (r & 1 ? bw * 0.5 : 0) - hash(r, fi, seed) * bw * 0.3;
      for (let bi = 0; s < lu / 2; bi++) {
        const wv = bw * (0.75 + 0.55 * hash(r, bi + fi * 31, seed + 5));
        const s0 = Math.max(-lu / 2, s);
        const s1 = Math.min(lu / 2, s + wv);
        s += wv;
        if (s1 - s0 < 0.04) continue;
        const f = 1 - amt * hash(r * 7 + fi, bi, seed);
        const warm = hash(bi + 3, r, seed + 9) - 0.5;
        quad(at(s0 + j / 2, t0 + j / 2, 8e-3), sc(U, s1 - s0 - j), sc(V, t1 - t0 - j), n, [f * (1 + 0.06 * warm), f, f * (1 - 0.08 * warm)]);
      }
    }
  };
  const W = w / 2;
  const H = h / 2;
  const D = d / 2;
  if (faces.includes("+z")) face([0, 0, D], [1, 0, 0], [0, 1, 0], [0, 0, 1], w, h, 1, false);
  if (faces.includes("-z")) face([0, 0, -D], [-1, 0, 0], [0, 1, 0], [0, 0, -1], w, h, 2, false);
  if (faces.includes("+x")) face([W, 0, 0], [0, 0, -1], [0, 1, 0], [1, 0, 0], d, h, 3, false);
  if (faces.includes("-x")) face([-W, 0, 0], [0, 0, 1], [0, 1, 0], [-1, 0, 0], d, h, 4, false);
  if (faces.includes("+y")) face([0, H, 0], [1, 0, 0], [0, 0, -1], [0, 1, 0], w, d, 5, true);
  if (faces.includes("-y")) face([0, -H, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], w, d, 6, true);
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("normal", new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  return g;
}
function ashlar(k, size, p, look, o = {}) {
  const g = ashlarBox(size[0], size[1], size[2], { y0: p[1], ...o });
  if ("geo" in k) k.geo(g, look, { p });
  else k.add(g, look, { p });
}
function glowDisc(pos, col, c, r, facing, rgb) {
  const seg = 16;
  for (let i = 0; i < seg; i++) {
    const a0 = i / seg * PI * 2;
    const a1 = (i + 1) / seg * PI * 2;
    const pts = [
      [[c[0], c[1], c[2]], rgb],
      [[c[0] + Math.cos(a0) * r * facing, c[1] + Math.sin(a0) * r, c[2]], [0, 0, 0]],
      [[c[0] + Math.cos(a1) * r * facing, c[1] + Math.sin(a1) * r, c[2]], [0, 0, 0]]
    ];
    for (const [p, q] of pts) {
      pos.push(p[0], p[1], p[2]);
      col.push(q[0], q[1], q[2]);
    }
  }
}
/** v96: the shared flickering flame with a glow halo (was two emissive teardrops merged into the wall: a pale blob). */
function flame(f, o) {
  fireFlame(f, { size: o.size, name: "torchFlame" });
}
function wallTorch(f, size = 0.2) {
  f.add(box(0.06, 0.26, 0.18), "metal.iron", { p: [0, 0, 0.09] });
  f.add(rod([0, -0.1, 0.18], [0, 0.3, 0.24], 0.035, 0.05, 6), "wood.dark");
  f.add(lathe([[0.02, -0.02], [0.07, 0.04], [0.065, 0.07]], 8, 40), "metal.iron", { p: [0, 0.28, 0.24] });
  flame(f.at({ p: [0, 0.31, 0.24] }), { size });
}
function curtain(k, cx, o) {
  const L = 6;
  const T = 2.2;
  const s = o.seed;
  const big = o.low ? { bw: 0.95, bh: 0.5 } : { bw: 0.62, bh: 0.34 };
  ashlar(k, [L, 1, T + 0.4], [cx, 0.5, 0], "stone.dark", { ...big, bh: 0.5, seed: s, faces: ["-z", "+z", "+y"], amt: 0.3 });
  k.geo(box(L, 0.1, T + 0.5), "stone.dark", { p: [cx, 1.03, 0] });
  ashlar(k, [L, BODY - 1.08, T], [cx, 1.08 + (BODY - 1.08) / 2, 0], "stone.light", { ...big, seed: s + 1, faces: ["-z", "+z"] });
  const pz = FRONT + 0.225;
  ashlar(k, [L, SILL - BODY, 0.45], [cx, (BODY + SILL) / 2, pz], "stone.light", { bw: 0.58, bh: 0.3, seed: s + 2, faces: ["-z", "+z"], amt: 0.3 });
  k.geo(box(L + 0.02, COPE, 0.53), "stone.dark", { p: [cx, SILL + COPE / 2, pz - 0.02] });
  if (!o.low) k.geo(box(L, 0.025, 0.5), colorMat(6248528, "matte"), { p: [cx, SILL - 0.0125, pz - 0.02] });
  const crenels = [];
  const top = SILL + COPE;
  for (const [a, b] of [[0.45, 1.25], [1.85, 2.7]]) {
    for (const sg of [-1, 1]) {
      const mx = cx + sg * (a + b) / 2;
      const mw = b - a;
      ashlar(k, [mw, MERLON, 0.45], [mx, top + MERLON / 2, pz], "stone.light", { bw: 0.42, bh: 0.25, seed: s + 3 + a * 10 + sg, faces: ["-z", "+z", "-x", "+x"], amt: 0.3 });
      k.geo(rbox(mw + 0.07, 0.08, 0.53, 0.015), "stone.dark", { p: [mx, top + MERLON + 0.04, pz - 0.02] });
    }
  }
  for (const x of [-1.55, 0, 1.55]) crenels.push([cx + x, top, FRONT]);
  ashlar(k, [L, 0.55, 0.3], [cx, BODY + 0.275, T / 2 - 0.15], "stone.light", { bw: 0.58, bh: 0.28, seed: s + 4, faces: ["-z", "+z"], amt: 0.3 });
  k.geo(box(L + 0.02, 0.06, 0.36), "stone.dark", { p: [cx, BODY + 0.58, T / 2 - 0.15] });
  const walkD = T - 0.45 - 0.3;
  const walkZ = FRONT + 0.45 + walkD / 2;
  const n = o.low ? 12 : 24;
  const pw = L / n;
  for (let i = 0; i < n; i++) {
    const f = 0.82 + 0.3 * hash(i, s, 2);
    const g = tint(box(pw - 0.012, 0.04, walkD - 0.02), (x, _y, z) => f * (0.94 + 0.06 * Math.sin(z * 9 + x * 40 + i)));
    k.geo(g, "wood.mid", { p: [cx - L / 2 + (i + 0.5) * pw, BODY + 0.02, walkZ] });
  }
  for (const x of [-1.8, 1.8]) {
    k.geo(box(0.42, 1.25, 0.04), "stone.dark", { p: [cx + x, 2.95, FRONT - 0.02] });
    k.geo(box(0.1, 1, 0.05), colorMat(1840916, "matte"), { p: [cx + x, 2.95, FRONT - 0.03] });
  }
  let torch;
  if (o.torch) {
    const tx = cx - 0.6;
    wallTorch(k.b.at({ p: [tx, 3.2, FRONT], r: [0, PI, 0] }));
    torch = [tx, 3.5, FRONT - 0.24];
  }
  return { crenels, torch };
}
function hillRing(k, r, seed) {
  const seg = 72;
  const pos = [];
  const col = [];
  const idx = [];
  const near = [0.46, 0.54, 0.34];
  const far = [0.66, 0.66, 0.6];
  for (let layer = 0; layer < 2; layer++) {
    const R = r * (layer ? 1 : 0.86);
    const c = layer ? far : near;
    const base = pos.length / 3;
    for (let i = 0; i <= seg; i++) {
      const a = i / seg * PI * 2;
      const x = Math.cos(a);
      const z = Math.sin(a);
      const hgt = (layer ? 9 : 5) + (layer ? 12 : 7) * noise3(x * 1.6 + layer * 3, 0.5, z * 1.6, seed + layer) + 3 * noise3(x * 5, 1, z * 5, seed + 4);
      pos.push(x * R, -3, z * R, x * R, hgt, z * R);
      col.push(lin(c[0] * 0.8), lin(c[1] * 0.8), lin(c[2] * 0.8), lin(c[0]), lin(c[1]), lin(c[2]));
      if (i < seg) {
        const v = base + i * 2;
        idx.push(v, v + 2, v + 1, v + 1, v + 2, v + 3);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  k.bgGeo(g, doubleSided(16777215));
}
function goldenSky(k, sunDir) {
  const R = 150;
  const l = Math.hypot(...sunDir);
  const sd = [sunDir[0] / l, sunDir[1] / l, sunDir[2] / l];
  const els = [-30, -8, -2, 0, 1.2, 2.4, 3.6, 4.8, 6, 7.2, 8.4, 9.6, 11, 12.5, 14, 16, 18, 20.5, 23, 26, 30, 35, 42, 52, 64, 77, 90].map((d) => d * PI / 180);
  const nAz = 80;
  const pos = [];
  const col = [];
  const idx = [];
  const zen = [0.2, 0.42, 0.74];
  const peach = [0.86, 0.6, 0.46];
  const gold = [1, 0.56, 0.2];
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  for (let i = 0; i < els.length; i++) {
    const el = els[i];
    for (let jx = 0; jx <= nAz; jx++) {
      const az = jx / nAz * PI * 2;
      const d = [Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)];
      pos.push(d[0] * R, d[1] * R, d[2] * R);
      const dot = Math.max(0, d[0] * sd[0] + d[1] * sd[1] + d[2] * sd[2]);
      const flat = Math.max(0, (d[0] * sd[0] + d[2] * sd[2]) / Math.max(1e-3, Math.hypot(d[0], d[2]) * Math.hypot(sd[0], sd[2])));
      const halo = Math.pow(flat, 2) * (1 - smooth(0, 0.7, el));
      const glow = Math.pow(dot, 10);
      let c;
      if (el >= 0) {
        const hz = mix(peach, gold, halo * 0.85);
        c = mix(hz, zen, Math.pow(el / (PI / 2), 0.45) * (1 - 0.3 * halo));
        const band = noise3(Math.sin(az) * 2.6, el * 26, Math.cos(az) * 2.6, 17) * 0.7 + noise3(Math.sin(az) * 7, el * 40, Math.cos(az) * 7, 23) * 0.3;
        const m = smooth(0.44, 0.62, band) * smooth(0.02, 0.07, el) * (1 - smooth(0.28, 0.42, el));
        const lit = mix([0.6, 0.44, 0.52], [1, 0.52, 0.3], Math.pow(flat, 1.2));
        c = mix(c, lit, m * 0.9);
        c = [c[0] + glow * 0.5, c[1] + glow * 0.38, c[2] + glow * 0.2];
      } else {
        c = mix(mix(peach, gold, halo * 0.6), [0.5, 0.44, 0.34], clamp01(-el * 5));
      }
      col.push(lin(Math.min(1, c[0])), lin(Math.min(1, c[1])), lin(Math.min(1, c[2])));
      if (i < els.length - 1 && jx < nAz) {
        const a = i * (nAz + 1) + jx;
        const b = a + nAz + 1;
        idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  g.setIndex(idx);
  const sky = new Mesh(g, new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, fog: false, depthWrite: false }));
  sky.name = "kit-sky";
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  sky.castShadow = false;
  sky.receiveShadow = false;
  k.add(sky);
  const sp = [sd[0] * (R - 6), sd[1] * (R - 6), sd[2] * (R - 6)];
  const hp = [];
  const hc = [];
  glowDisc(hp, hc, [0, 0, 0], 20, 1, [0.45, 0.26, 0.08]);
  const hg = new BufferGeometry();
  hg.setAttribute("position", new BufferAttribute(new Float32Array(hp), 3));
  hg.setAttribute("color", new BufferAttribute(new Float32Array(hc), 3));
  for (const [geo, mat, ro] of [
    [hg, new MeshBasicMaterial({ vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false, side: DoubleSide }), -9],
    [new CircleGeometry(2, 28), new MeshBasicMaterial({ color: 16773580, fog: false, depthWrite: false, side: DoubleSide }), -8]
  ]) {
    const m = new Mesh(geo, mat);
    m.name = "kit-sun";
    m.position.set(sp[0], sp[1], sp[2]);
    m.lookAt(0, 0, 0);
    m.renderOrder = ro;
    m.frustumCulled = false;
    m.castShadow = false;
    k.add(m);
  }
  k.env({ sky: 3826344, horizon: 14721136, background: 14459508 });
}
function keep(k, c, S, H) {
  const f = k.b.at({ p: c, r: [0, 0.05, 0] });
  f.add(ashlarBox(S + 0.6, 1.2, S + 0.6, { bw: 1, bh: 0.6, seed: 61, faces: ["+x", "-x", "+z", "-z", "+y"], y0: 0.6 }), "stone.dark", { p: [0, 0.6, 0] });
  f.add(ashlarBox(S, H - 1.2, S, { bw: 1, bh: 0.55, seed: 62, faces: ["+x", "-x", "+z", "-z"], y0: 1.2 + (H - 1.2) / 2 }), "stone.light", { p: [0, 1.2 + (H - 1.2) / 2, 0] });
  const dark = colorMat(1972759, "matte");
  for (let side = 0; side < 4; side++) {
    const fr = f.at({ r: [0, side * PI / 2, 0] });
    fr.add(box(S + 0.3, 0.25, 0.3), "stone.dark", { p: [0, H * 0.55, S / 2] });
    for (let i = 0; i < 9; i++) fr.add(box(0.3, 0.45, 0.35), "stone.dark", { p: [-S / 2 + 0.3 + i * (S - 0.6) / 8, H - 0.1, S / 2 + 0.17] });
    fr.add(ashlarBox(S + 0.7, 0.9, 0.4, { bw: 0.7, bh: 0.45, seed: 63 + side, faces: ["+z", "-z", "+y"], y0: H + 0.55 }), "stone.light", { p: [0, H + 0.55, S / 2 + 0.15] });
    for (let i = 0; i < 6; i++) {
      const x = -S / 2 - 0.05 + i * (S + 0.1) / 5;
      fr.add(box(0.8, 0.75, 0.42), "stone.light", { p: [x, H + 1.37, S / 2 + 0.15] });
      fr.add(box(0.86, 0.08, 0.48), "stone.dark", { p: [x, H + 1.78, S / 2 + 0.15] });
    }
    for (const [y, xs] of [[H * 0.35, [-1.8, 1.8]], [H * 0.72, [-2, 0, 2]]]) {
      for (const x of xs) {
        fr.add(box(0.95, 1.75, 0.08), "stone.dark", { p: [x, y, S / 2 + 0.03] });
        fr.add(box(0.6, 1.3, 0.1), dark, { p: [x, y - 0.1, S / 2 + 0.03] });
        fr.add(cyl(0.3, 0.1, 10).rotateX(PI / 2), dark, { p: [x, y + 0.55, S / 2 + 0.03] });
        fr.add(box(1, 0.1, 0.22), "stone.dark", { p: [x, y - 0.8, S / 2 + 0.08] });
      }
    }
  }
  const df = f.at({ r: [0, PI, 0] });
  df.add(box(1.9, 3, 0.12), "stone.dark", { p: [0, 2, S / 2 + 0.04] });
  df.add(box(1.4, 2.5, 0.12), "wood.dark", { p: [0, 1.95, S / 2 + 0.07] });
  for (let i = 0; i < 4; i++) df.add(box(2.4, 0.2, 0.4), "stone.dark", { p: [0, 0.1 + i * 0.2, S / 2 + 1.5 - i * 0.35] });
  f.add(cyl(1.2, 3.2, 12), "stone.light", { p: [S / 2 - 0.8, H + 1.6, S / 2 - 0.8] });
  f.add(lathe([[0, 0], [1.5, 0], [0, 2.6]], 12, 40), "paint.dark", { p: [S / 2 - 0.8, H + 3.2, S / 2 - 0.8] });
  f.add(rod([S / 2 - 0.8, H + 5.6, S / 2 - 0.8], [S / 2 - 0.8, H + 7, S / 2 - 0.8], 0.03, 0.03, 5), "metal.iron");
  cloth(f.at({ p: [S / 2 - 0.77, H + 6.95, S / 2 - 0.8] }), { w: 1.1, h: 0.6, look: "fabric.primary", look2: "fabric.accent", stripes: 2, bands: true, pin: "left", wave: 0.06, res: [8, 5] });
}
function crateBox(f, s) {
  f.add(rbox(s, s, s, 0.01), "wood.light", { p: [0, s / 2, 0] });
  for (const z of [-1, 1]) for (const y of [0.25, 0.75]) f.add(box(s + 0.02, 0.06, 0.02), "wood.dark", { p: [0, s * y, z * s / 2] });
}
function dirtRoad(k, curve, width) {
  const n = 110;
  const pos = [];
  const col = [];
  const idx = [];
  const t = new Vector3();
  const p = new Vector3();
  for (let i = 0; i <= n; i++) {
    curve.getPointAt(i / n, p);
    curve.getTangentAt(i / n, t);
    const l = Math.hypot(t.x, t.z) || 1;
    const sx = -t.z / l;
    const sz = t.x / l;
    const wv = width * (1 + 0.6 * Math.max(0, 1 - i / n * 8));
    for (const s of [-1, -0.4, 0.4, 1]) {
      const x = p.x + sx * s * wv * 0.5;
      const z = p.z + sz * s * wv * 0.5;
      const edge = Math.abs(s) > 0.5;
      pos.push(x, k.surfaceAt(x, z) + (edge ? 0.03 : 0.06), z);
      const v = 0.9 + 0.12 * noise3(x * 1.5, 0, z * 1.5, 7);
      const rut = noise3(x * 5, 1, z * 5, 11) > 0.6 ? 0.88 : 1;
      if (edge) col.push(0.52 * v, 0.5 * v, 0.32 * v);
      else col.push(0.6 * v * rut, 0.5 * v * rut, 0.38 * v * rut);
    }
    if (i < n) {
      const a = i * 4;
      for (let j = 0; j < 3; j++) idx.push(a + j, a + j + 5, a + j + 1, a + j, a + j + 4, a + j + 5);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  k.bgGeo(g, doubleSided(10519904));
}
function beam(f, a, b, r, look) {
  f.add(rod(a, b, r, r, 4), look);
}
function trebuchet(f, ammo = true) {
  const wood = "wood.mid";
  const dark = "wood.dark";
  const iron = "metal.iron";
  for (const x of [-1.25, 1.25]) f.add(box(0.32, 0.32, 6.4), dark, { p: [x, 0.16, 0] });
  for (const z of [-2.8, 0, 2.8]) f.add(box(3, 0.28, 0.3), dark, { p: [0, 0.3, z] });
  for (const x of [-1.25, 1.25]) {
    beam(f, [x, 0.3, 0], [x, 5.1, 0], 0.2, wood);
    beam(f, [x, 0.3, 2.5], [x, 4.9, 0.1], 0.16, wood);
    beam(f, [x, 0.3, -2.5], [x, 4.9, -0.1], 0.16, wood);
    beam(f, [x, 2.3, -1.6], [x, 2.3, 1.6], 0.1, dark);
    f.add(box(0.5, 0.5, 0.5), iron, { p: [x, 5.05, 0] });
  }
  beam(f, [-1.25, 4.6, 0], [1.25, 4.6, 0], 0.11, dark);
  f.add(rod([-1.6, 5.05, 0], [1.6, 5.05, 0], 0.13, 0.13, 10), iron);
  const piv = [0, 5.05, 0];
  const longEnd = [0, 0.9, -5.2];
  const dl = [longEnd[0] - piv[0], longEnd[1] - piv[1], longEnd[2] - piv[2]];
  const L = Math.hypot(...dl);
  const shortEnd = [piv[0] - dl[0] / L * 2.1, piv[1] - dl[1] / L * 2.1, piv[2] - dl[2] / L * 2.1];
  f.add(rod(shortEnd, longEnd, 0.22, 0.11, 8), wood);
  for (const u of [0.15, 0.45, 0.75]) {
    const q = [shortEnd[0] + (longEnd[0] - shortEnd[0]) * u, shortEnd[1] + (longEnd[1] - shortEnd[1]) * u, shortEnd[2] + (longEnd[2] - shortEnd[2]) * u];
    f.add(torus(0.2 - u * 0.08, 0.03, 6, 12), iron, { p: q, r: [Math.atan2(dl[2], dl[1]) + PI / 2, 0, 0] });
  }
  const cw = [shortEnd[0], shortEnd[1] - 1.25, shortEnd[2]];
  beam(f, shortEnd, [cw[0] - 0.55, cw[1] + 0.6, cw[2]], 0.05, iron);
  beam(f, shortEnd, [cw[0] + 0.55, cw[1] + 0.6, cw[2]], 0.05, iron);
  f.add(box(1.5, 1.2, 1.4), dark, { p: cw });
  for (const y of [-0.35, 0.35]) f.add(box(1.54, 0.08, 1.44), iron, { p: [cw[0], cw[1] + y, cw[2]] });
  beam(f, longEnd, [0, 0.3, -2.6], 0.025, "paper.kraft");
  f.add(lathe([[0, 0], [0.3, 0.06], [0.36, 0.2], [0.3, 0.22]], 10, 50), "fabric.dark", { p: [0, 0.3, -2.5] });
  if (ammo) f.add(blob(0.3, { seed: 4, amp: 0.15, detail: 1 }), "stone.dark", { p: [0, 0.55, -2.5] });
  f.add(rod([-1.5, 0.95, -2.8], [1.5, 0.95, -2.8], 0.12, 0.12, 8), dark);
  for (const x of [-1.55, 1.55]) {
    f.add(torus(0.62, 0.06, 6, 18), dark, { p: [x, 0.95, -2.8], r: [0, PI / 2, 0] });
    for (let i = 0; i < 4; i++) {
      const a = i / 4 * PI;
      beam(f, [x, 0.95 + Math.sin(a) * 0.6, -2.8 + Math.cos(a) * 0.6], [x, 0.95 - Math.sin(a) * 0.6, -2.8 - Math.cos(a) * 0.6], 0.035, dark);
    }
  }
  beam(f, [0, 0.95, -2.8], [0, 1.2, -4.4], 0.02, "paper.kraft");
}
function catapult(f) {
  const wood = "wood.mid";
  const dark = "wood.dark";
  const iron = "metal.iron";
  for (const x of [-0.75, 0.75]) f.add(box(0.22, 0.24, 3.8), dark, { p: [x, 0.62, 0] });
  for (const z of [-1.6, 0.4, 1.7]) f.add(box(1.7, 0.2, 0.2), dark, { p: [0, 0.62, z] });
  for (const x of [-0.98, 0.98]) {
    for (const z of [-1.25, 1.25]) {
      f.add(cyl(0.48, 0.14, 14), dark, { p: [x, 0.48, z], r: [0, 0, PI / 2] });
      f.add(torus(0.48, 0.035, 5, 16), iron, { p: [x, 0.48, z], r: [0, PI / 2, 0] });
    }
  }
  for (const z of [-1.25, 1.25]) f.add(rod([-1.05, 0.48, z], [1.05, 0.48, z], 0.06, 0.06, 6), iron);
  for (const x of [-0.75, 0.75]) {
    beam(f, [x, 0.7, 0.4], [x, 2.05, 0.4], 0.1, wood);
    beam(f, [x, 0.7, 1.4], [x, 1.9, 0.5], 0.07, wood);
  }
  f.add(box(1.75, 0.2, 0.22), wood, { p: [0, 2.05, 0.4] });
  f.add(cyl(0.16, 1.2, 10), "fabric.light", { p: [0, 1.9, 0.33], r: [0, 0, PI / 2] });
  f.add(cyl(0.22, 1.36, 10), "paper.kraft", { p: [0, 0.75, -0.7], r: [0, 0, PI / 2] });
  const tip = [0, 1.05, -2.6];
  f.add(rod([0, 0.75, -0.7], tip, 0.09, 0.07, 6), wood);
  f.add(lathe([[0, 0], [0.28, 0.04], [0.34, 0.2], [0.3, 0.2]], 10, 50), dark, { p: [tip[0], tip[1] - 0.05, tip[2]] });
  f.add(blob(0.24, { seed: 9, amp: 0.15, detail: 1 }), "stone.dark", { p: [tip[0], tip[1] + 0.18, tip[2]] });
  f.add(rod([-0.8, 0.85, -1.6], [0.8, 0.85, -1.6], 0.07, 0.07, 6), dark);
  for (const s of [-1, 1]) f.add(box(0.04, 0.5, 0.06), iron, { p: [s * 0.85, 0.85, -1.6], r: [0.6 * s, 0, 0] });
}
function pavilion(f, r, h, a, b, pennant) {
  const n = 12;
  for (let i = 0; i < n; i++) {
    const g = lathe([[r, 0], [r, h * 0.45], [0.15, h]], 1, 50, i / n * PI * 2, PI * 2 / n);
    f.add(g, i % 2 ? a : b);
  }
  f.add(lathe([[r + 0.04, h * 0.42], [r + 0.04, h * 0.5], [r * 0.85, h * 0.56]], n, 30), a);
  f.add(rod([0, 0, 0], [0, h + 1.2, 0], 0.04, 0.035, 6), "wood.dark");
  cloth(f.at({ p: [0.03, h + 1.15, 0] }), { w: 0.9, h: 0.35, look: pennant, pin: "left", wave: 0.05, res: [8, 4] });
  f.add(box(0.9, 1.5, 0.05), colorMat(2760214, "matte"), { p: [0, 0.75, r - 0.02] });
}
function brazier(f) {
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * PI * 2 + PI / 6;
    beam(f, [Math.cos(a) * 0.2, 0, Math.sin(a) * 0.2], [Math.cos(a) * 0.12, 0.72, Math.sin(a) * 0.12], 0.018, "metal.iron");
  }
  f.add(lathe([[0.04, 0.68], [0.2, 0.72], [0.25, 0.86], [0.235, 0.88]], 14, 40), "metal.iron");
  f.add(blob(0.16, { seed: 3, amp: 0.2, detail: 1 }), "glow.hot", { p: [0, 0.8, 0], s: [1, 0.35, 1] });
  flame(f.at({ p: [0, 0.82, 0] }), { size: 0.3 });
  flame(f.at({ p: [0.08, 0.82, 0.04] }), { size: 0.18 });
}
function parapetStub(f, len, h, seed) {
  const crenels = [];
  const mw = 0.55;
  const gap = 0.45;
  const n = Math.floor((len + gap) / (mw + gap));
  const span = n * mw + (n - 1) * gap;
  f.add(rbox(len, h, 0.4, 0.02), "stone.light", { p: [0, h / 2, 0] });
  f.add(rbox(len + 0.06, 0.06, 0.46, 0.015), "stone.dark", { p: [0, h + 0.03, 0] });
  for (let i = 0; i < n; i++) {
    const x = -span / 2 + mw / 2 + i * (mw + gap);
    const s = 0.94 + 0.06 * noise3(i, 0, seed, 3);
    f.add(rbox(mw, 0.45 * s, 0.4, 0.02), "stone.light", { p: [x, h + 0.06 + 0.225 * s, 0] });
    f.add(rbox(mw + 0.05, 0.05, 0.45, 0.012), "stone.dark", { p: [x, h + 0.06 + 0.45 * s + 0.025, 0] });
    if (i < n - 1) crenels.push([x + (mw + gap) / 2, h + 0.06, 0]);
  }
  return crenels;
}
function grassTufts(k, places) {
  const pos = [];
  const col = [];
  const nor = [];
  places.forEach((p, ti) => {
    const s = 0.7 + 0.6 * hash(ti, 1, 3);
    const dry = hash(ti, 2, 3) > 0.7;
    for (let b = 0; b < 5; b++) {
      const a = b / 5 * PI * 2 + hash(ti, b, 4) * 1.2;
      const lean = 0.08 + 0.12 * hash(ti, b, 5);
      const h = (0.22 + 0.22 * hash(ti, b, 6)) * s;
      const w = 0.035 * s;
      const cx = Math.cos(a);
      const cz = Math.sin(a);
      const root = [p[0] + cx * 0.03, p[1], p[2] + cz * 0.03];
      const tip = [p[0] + cx * lean, p[1] + h, p[2] + cz * lean];
      const l = [root[0] - cz * w, root[1], root[2] + cx * w];
      const r = [root[0] + cz * w, root[1], root[2] - cx * w];
      const rootC = dry ? [0.42, 0.4, 0.2] : [0.22, 0.32, 0.12];
      const tipC = dry ? [0.86, 0.78, 0.46] : [0.6, 0.68, 0.3];
      for (const [q, c] of [[l, rootC], [r, rootC], [tip, tipC]]) {
        pos.push(q[0], q[1], q[2]);
        col.push(lin(c[0]), lin(c[1]), lin(c[2]));
        nor.push(cx * 0.3, 0.95, cz * 0.3);
      }
    }
  });
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("normal", new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  k.geo(g, doubleSided("vc.matte"));
}
function stuckArrow(f, p, back, i) {
  const l = Math.hypot(...back);
  const d = [back[0] / l, back[1] / l, back[2] / l];
  const L = 0.62;
  const nock = [p[0] + d[0] * L, p[1] + d[1] * L, p[2] + d[2] * L];
  const add = (g, look) => "geo" in f ? f.geo(g, look) : f.add(g, look);
  add(rod(p, nock, 6e-3, 6e-3, 4), "wood.light");
  const f0 = [p[0] + d[0] * (L - 0.16), p[1] + d[1] * (L - 0.16), p[2] + d[2] * (L - 0.16)];
  const side = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [-d[2], 0, d[0]];
  const sl = Math.hypot(...side);
  const s1 = [side[0] / sl, side[1] / sl, side[2] / sl];
  const s2 = [d[1] * s1[2] - d[2] * s1[1], d[2] * s1[0] - d[0] * s1[2], d[0] * s1[1] - d[1] * s1[0]];
  for (const s of [s1, s2]) {
    const g = new BufferGeometry();
    const w = 0.03;
    const v = [
      f0,
      nock,
      [f0[0] + s[0] * w + d[0] * 0.05, f0[1] + s[1] * w + d[1] * 0.05, f0[2] + s[2] * w + d[2] * 0.05],
      f0,
      nock,
      [f0[0] - s[0] * w + d[0] * 0.05, f0[1] - s[1] * w + d[1] * 0.05, f0[2] - s[2] * w + d[2] * 0.05]
    ].flat();
    g.setAttribute("position", new BufferAttribute(new Float32Array(v), 3));
    g.computeVertexNormals();
    add(g, doubleSided(i % 3 ? "paint.white" : "fabric.primary"));
  }
}
function dirtPatch(k, cx, cz, r, seed, scorch = false) {
  const seg = 18;
  const pos = [];
  const col = [];
  const centre = [cx, k.surfaceAt(cx, cz) + 0.05, cz];
  const cIn = scorch ? [0.2, 0.17, 0.13] : [0.42, 0.34, 0.24];
  const cOut = scorch ? [0.42, 0.36, 0.25] : [0.5, 0.45, 0.3];
  const ring = [];
  for (let i = 0; i <= seg; i++) {
    const a = i / seg * PI * 2;
    const rr = r * (0.7 + 0.5 * noise3(Math.cos(a) * 1.5, seed, Math.sin(a) * 1.5, seed + 2));
    const x = cx + Math.cos(a) * rr;
    const z = cz + Math.sin(a) * rr;
    ring.push([x, k.surfaceAt(x, z) + 0.035, z]);
  }
  for (let i = 0; i < seg; i++) {
    for (const [p, c] of [[centre, cIn], [ring[i + 1], cOut], [ring[i], cOut]]) {
      pos.push(p[0], p[1], p[2]);
      col.push(lin(c[0]), lin(c[1]), lin(c[2]));
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  g.computeVertexNormals();
  k.bgGeo(g, doubleSided("vc.matte"));
}
function arrowRack(f, n) {
  for (const x of [-0.32, 0.32]) {
    f.add(rod([x, 0, -0.12], [x, 0.72, 0], 0.016, 0.016, 5), "wood.dark");
    f.add(rod([x, 0, 0.12], [x, 0.72, 0], 0.016, 0.016, 5), "wood.dark");
  }
  f.add(box(0.76, 0.05, 0.08), "wood.mid", { p: [0, 0.7, 0] });
  f.add(box(0.7, 0.04, 0.22), "wood.mid", { p: [0, 0.12, 0] });
  for (let i = 0; i < n; i++) {
    const x = -0.27 + i * 0.54 / Math.max(1, n - 1);
    stuckArrow(f, [x, 0.14, 0.04], [0.02 * Math.sin(i * 3), 1, -0.08], i);
  }
}
function buildCastle(k) {
  if (k.mr) {
    const f = k.b.at({ p: [0, 0, -0.55] });
    const cr = parapetStub(f, 2.6, 0.95, k.seed).map((c) => [c[0], c[1], c[2] - 0.55]);
    k.spotList("crenels", cr);
    const mid = cr[Math.floor(cr.length / 2)] ?? [0, 1, -0.55];
    k.spot("work", mid);
    k.spot("player", [mid[0], 0, 0.35], PI);
    k.spot("customer", [-1, 0, 0.1], PI);
    k.spotList("queue", [[0.6, 0, -3.6], [0.3, 0, -2.9], [0, 0, -2.2]]);
    k.spot("ui", [0.95, 1.4, -0.1]);
    k.spot("gate", [0, 0, -2]);
    k.spot("gateTop", [0.8, 0, 0]);
    k.spotList("path", [[0.6, 0, -3.6], [0.3, 0, -2.9], [0, 0, -2.2]]);
    k.spot("spawn", [0.6, 0, -3.6]);
    const field = [mid[0], 0, -2.6];
    k.spot("field", field);
    k.spot("trebuchet", [-1.2, 0, -3.2]);
    k.spot("siege", [-1.2, 0, -4], 0);
    k.spot("catapult", [1.3, 0, -3]);
    k.spot("wallTarget", [0, 0.5, -0.8]);
    k.spotList("towers", [[-1.3, 1, -0.55], [1.3, 1, -0.55]]);
    k.spot("ammo", [0.75, 0, -0.05]);
    k.spot("camp", [0, 0, -4]);
    baked(k, "quiver", { p: [0.75, 0, -0.1], ry: 0.3 });
    baked(k, "barrel", { p: [-0.95, 0, -0.1] }, { variant: "wood" });
    arrowRack(k.b.at({ p: [1.15, 0, 0.15], r: [0, -0.5, 0] }), 6);
    baked(k, "archeryTarget", { p: field }, { variant: "hay" });
    const ringG = new BufferGeometry();
    const rp = [];
    const seg = 32;
    for (let i = 0; i < seg; i++) {
      const a0 = i / seg * PI * 2;
      const a1 = (i + 1) / seg * PI * 2;
      for (const [r0, r1] of [[0.85, 0.95]]) {
        const q = (a, r) => [field[0] + Math.cos(a) * r, 6e-3, field[2] + Math.sin(a) * r];
        rp.push(...q(a0, r0), ...q(a1, r1), ...q(a1, r0), ...q(a0, r0), ...q(a0, r1), ...q(a1, r1));
      }
    }
    ringG.setAttribute("position", new BufferAttribute(new Float32Array(rp), 3));
    ringG.computeVertexNormals();
    k.geo(ringG, doubleSided(colorMat(14266442, "matte")));
    for (const [dx, dy] of [[0.12, 0.62], [-0.2, 0.75]]) stuckArrow(k, [field[0] + dx, dy, field[2] + 0.32], [0.04, 0.05, 1], 1);
    k.geo(rod([-1.45, 0, -0.55], [-1.45, 2.2, -0.55], 0.03, 0.03, 8), "metal.iron");
    cloth(k.b.at({ p: [-1.42, 2.15, -0.55] }), { w: 0.6, h: 0.9, look: "fabric.primary", look2: "fabric.accent", stripes: 3, wave: 0.03, res: [8, 8] });
    k.hemi(16773340, 6969928, 1);
    k.sun(16769720, 1.6, [0.5, 0.8, 0.5], { span: 3 });
    return;
  }
  const sunDir = [-0.84, 0.36, -0.4];
  goldenSky(k, sunDir);
  hillRing(k, 66, k.seed);
  const ground = k.terrain({ size: 116, res: 56, amp: 1.4, palette: "grass", flatRadius: 18, edgeDip: 0.8, seed: k.seed + 5 });
  if (ground) {
    const g = ground.geometry;
    const p = g.getAttribute("position");
    const c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const z = p.getZ(i);
      const n1 = noise3(x * 0.07, 0, z * 0.07, 41);
      const n2 = noise3(x * 0.33, 1, z * 0.33, 43);
      const lush = smooth(0.35, 0.75, n1);
      const dry = smooth(0.62, 0.85, n2) * 0.7;
      let r = 0.44 + (0.34 - 0.44) * lush;
      let gg = 0.56 + (0.5 - 0.56) * lush;
      let b = 0.25 + (0.2 - 0.25) * lush;
      r += (0.68 - r) * dry;
      gg += (0.62 - gg) * dry;
      b += (0.34 - b) * dry;
      const foot = z > -4 && z < 4 ? 0.85 : 1;
      const v = (0.92 + 0.12 * noise3(x * 1.1, 2, z * 1.1, 47)) * foot;
      c.set([lin(r * v), lin(gg * v), lin(b * v)], i * 3);
    }
    g.setAttribute("color", new BufferAttribute(c, 3));
  }
  const gateX = 7.7;
  const towerL = [-11.5, 0, 0];
  const towerR = [20.8, 0, 0];
  const main = curtain(k, 0, { seed: k.seed * 11, torch: true });
  const left = curtain(k, -6, { seed: k.seed * 11 + 20, torch: true });
  const right = curtain(k, 15.4, { seed: k.seed * 11 + 40, low: true, torch: true });
  baked(k, "castle", { p: [gateX, 0, 0], ry: PI }, { variant: "gatehouse", seed: k.seed + 4 });
  for (const [i, p] of [towerL, towerR].entries()) baked(k, "castle", { p, ry: PI + i }, { variant: "roundTower", seed: k.seed + 5 + i });
  const crenels = main.crenels;
  k.spotList("crenels", crenels);
  const work = crenels[1];
  k.spot("work", work);
  k.spot("player", [work[0], WALK, -0.15], PI);
  k.spot("customer", [work[0] - 2.4, WALK, -0.15], PI);
  k.spot("ui", [work[0] + 1.3, WALK + 1.55, -0.3]);
  k.spot("gateTop", [gateX, 6.4, 0.4]);
  k.spot("wallTarget", [-3, 3, FRONT - 0.05]);
  k.spotList("towers", [[towerL[0], 9, -1.55], [towerR[0], 9, -1.55]]);
  k.solid([12, WALK, 2.2], [-3, WALK / 2, 0]);
  k.solid([12, SILL - BODY + 0.06, 0.45], [-3, (BODY + SILL + 0.06) / 2, FRONT + 0.225]);
  k.solid([12, 0.6, 0.3], [-3, WALK + 0.3, 0.95]);
  k.solid([6, WALK, 2.2], [15.4, WALK / 2, 0]);
  k.solid([9.4, 8.2, 3.4], [gateX, 4.1, 0]);
  for (const t of [towerL, towerR]) k.solid([5.4, 9, 5.4], [t[0], 4.5, t[2]]);
  const ammo = [work[0] + 1, WALK, 0.3];
  k.spot("ammo", ammo);
  baked(k, "quiver", { p: [ammo[0] - 0.05, WALK, 0.55], ry: -0.4 });
  baked(k, "barrel", { p: [ammo[0] + 0.4, WALK, 0.5] }, { variant: "wood" });
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * PI * 2;
    const bx = ammo[0] + 0.4 + Math.cos(a) * 0.12;
    const bz = 0.5 + Math.sin(a) * 0.12;
    k.geo(rod([bx, WALK + 0.5, bz], [bx + Math.cos(a) * 0.05, WALK + 1.25, bz + Math.sin(a) * 0.05], 6e-3, 6e-3, 4), "wood.light");
    k.geo(box(0.012, 0.1, 0.04), i % 2 ? "fabric.primary" : "paint.white", { p: [bx + Math.cos(a) * 0.05, WALK + 1.2, bz + Math.sin(a) * 0.05] });
  }
  crateBox(k.b.at({ p: [work[0] - 3.6, WALK, 0.5], r: [0, 0.3, 0] }), 0.5);
  crateBox(k.b.at({ p: [work[0] - 3.55, WALK + 0.5, 0.5], r: [0, -0.2, 0] }), 0.4);
  const bzp = [work[0] + 2.15, WALK, 0.55];
  brazier(k.b.at({ p: bzp }));
  k.lamp([bzp[0], WALK + 1.4, bzp[2] - 0.2], 16751176, 3.5, 9, 1.6);
  for (const x of [-6.6, -1.6]) wallTorch(k.b.at({ p: [x, WALK + 0.45, 0.8], r: [0, PI, 0] }));
  const glowP = [];
  const glowC = [];
  for (const sg of [-1, 1]) {
    wallTorch(k.b.at({ p: [gateX + sg * 1.4, 3.2, -1.72], r: [0, PI, 0] }), 0.24);
    glowDisc(glowP, glowC, [gateX + sg * 1.4, 3.55, -1.735], 1.2, -1, [0.5, 0.26, 0.08]);
  }
  for (const t of [main.torch, left.torch, right.torch]) if (t) glowDisc(glowP, glowC, [t[0], t[1], FRONT - 0.015], 1.1, -1, [0.5, 0.26, 0.08]);
  {
    const gg = new BufferGeometry();
    gg.setAttribute("position", new BufferAttribute(new Float32Array(glowP), 3));
    gg.setAttribute("color", new BufferAttribute(new Float32Array(glowC), 3));
    const m = k.mesh("kit-sconce-glow", gg, new MeshBasicMaterial({ vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide }));
    m.castShadow = false;
    m.receiveShadow = false;
    m.renderOrder = 2;
  }
  k.lamp([gateX, 3.4, -3], 16751176, 3, 10, 1.6);
  {
    const dx = gateX - 4.5;
    const df = k.b.at({ p: [dx, WALK, 0.15], r: [0, -PI / 2, 0] });
    df.add(rbox(1.3, 2.45, 0.12, 0.02), "stone.dark", { p: [0, 1.2, 0] });
    df.add(rbox(1, 2.15, 0.08, 0.01), "wood.dark", { p: [0, 1.08, 0.05] });
    for (const y of [0.4, 1.1, 1.8]) df.add(box(1.02, 0.07, 0.02), "metal.iron", { p: [0, y, 0.1] });
    df.add(torus(0.07, 0.012, 6, 12), "metal.iron", { p: [0.3, 1.05, 0.11] });
    wallTorch(df.at({ p: [-0.95, 1.55, 0.02] }));
    const rf = k.b.at({ p: [work[0] - 4.6, WALK, 0.7] });
    rf.add(box(1.2, 0.08, 0.1), "wood.dark", { p: [0, 1.2, 0] });
    rf.add(box(1.2, 0.08, 0.25), "wood.dark", { p: [0, 0.2, 0] });
    for (const x of [-0.55, 0.55]) rf.add(box(0.08, 1.3, 0.08), "wood.dark", { p: [x, 0.65, 0] });
    for (let i = 0; i < 4; i++) {
      const x = -0.36 + i * 0.24;
      rf.add(rod([x, 0.2, 0], [x + 0.03, 2.3, -0.12], 0.018, 0.015, 5), "wood.mid");
      rf.add(lathe([[0, 0], [0.035, 0.03], [0, 0.22]], 4, 30), "metal.steel", { p: [x + 0.03, 2.3, -0.12] });
    }
    arrowRack(k.b.at({ p: [work[0] - 1.5, WALK, 0.6], r: [0, PI, 0] }), 5);
  }
  for (const x of [-4.5, -7.5, 13.9, 16.9]) {
    const bf = k.b.at({ p: [x, SILL - 0.1, FRONT - 0.02], r: [0, PI, 0] });
    bf.add(rod([-0.6, 0, 0], [0.6, 0, 0], 0.02, 0.02, 6), "metal.iron");
    cloth(bf.at({ p: [0, -0.02, 0.01] }), { w: 1, h: 2.6, look: "fabric.primary", look2: "fabric.accent", stripes: 3, scallops: 2, scallopDepth: 0.3, wave: 0.015, res: [10, 10] });
  }
  baked(k, "knight", { p: [gateX + 0.8, 6.4, -0.6], ry: PI + 0.15 }, { variant: "archer", seed: k.seed + 7 });
  const ctrl = [[gateX, 0, -2.2], [gateX + 1.2, 0, -10], [8, 0, -20], [5, 0, -30], [6.5, 0, -41], [3, 0, -54]];
  const curve = new CatmullRomCurve3(ctrl.map((p) => new Vector3(p[0], 0, p[2])));
  dirtRoad(k, curve, 3);
  const path = [];
  for (let i = 20; i >= 0; i--) {
    const p = curve.getPointAt(i / 20);
    path.push([p.x, k.surfaceAt(p.x, p.z), p.z]);
  }
  k.spotList("path", path);
  k.spot("spawn", path[0]);
  k.spotList("queue", [path[10], path[13], path[16]]);
  k.spot("gate", [gateX, 0, -2.2]);
  const nearRoad = (x, z, r) => {
    for (let i = 0; i <= 40; i++) {
      const p = curve.getPointAt(i / 40);
      if (Math.hypot(p.x - x, p.z - z) < r) return true;
    }
    return false;
  };
  k.spot("field", k.onGround(-4, -14));
  const tp = k.onGround(-3, -27);
  trebuchet(k.b.at({ p: [tp[0], tp[1], tp[2]], r: [0, 0.12, 0] }));
  k.spot("trebuchet", tp);
  k.spot("siege", k.onGround(-3.7, -33.2), 0.12);
  k.solid([3.2, 5, 6.6], [tp[0], tp[1] + 2.5, tp[2]]);
  const cp = k.onGround(16, -17);
  catapult(k.b.at({ p: [cp[0], cp[1], cp[2]], r: [0, -0.35, 0] }));
  k.spot("catapult", cp);
  const tp2 = k.onGround(-14, -40);
  trebuchet(k.b.at({ p: [tp2[0], tp2[1], tp2[2]], r: [0, 0.35, 0], s: 0.9 }), false);
  const stones = [];
  for (const [cx, cz, n] of [[tp[0] + 2.6, tp[2] - 2.5, 7], [cp[0] - 1.8, cp[2] - 1.6, 5]]) {
    for (let i = 0; i < n; i++) {
      const a = i * 2.4;
      const r = i === 0 ? 0 : 0.45 + i % 3 * 0.12;
      const x = cx + Math.cos(a) * r;
      const z = cz + Math.sin(a) * r;
      stones.push([x, k.surfaceAt(x, z) + (i === 0 ? 0.5 : 0.24), z]);
    }
  }
  stones.forEach((s, i) => k.geo(blob(0.26, { seed: i + 2, amp: 0.18, detail: 0 }), "stone.dark", { p: s }));
  for (const [x, z, ry] of [[-6.5, -21, 0.25], [1.2, -21.5, -0.15], [12.5, -13, -0.3]]) {
    const g = k.onGround(x, z);
    const mf = k.b.at({ p: g, r: [0, ry, 0] });
    for (let i = 0; i < 6; i++) mf.add(rbox(0.3, 1.9 + i % 2 * 0.1, 0.07, 0.01), i % 2 ? "wood.mid" : "wood.dark", { p: [-0.75 + i * 0.3, 0.95, 0], r: [-0.18, 0, 0] });
    mf.add(box(1.9, 0.1, 0.09), "wood.dark", { p: [0, 1.4, 0.06], r: [-0.18, 0, 0] });
    mf.add(rod([0, 0, -0.9], [0, 1.2, -0.2], 0.04, 0.04, 5), "wood.dark");
  }
  const camp = k.onGround(-2, -52);
  k.spot("camp", camp);
  const enemyA = colorMat(2894900, "matte");
  const enemyB = colorMat(14266442, "matte");
  const tents = [[-12, -50, 3, 4.2], [-6, -56, 2.6, 3.6], [8, -52, 3.2, 4.4], [13, -57, 2.4, 3.4], [-17, -57, 2.2, 3.2], [3, -60, 2.4, 3.4]];
  tents.forEach(([x, z, r, h], i) => {
    const g = k.onGround(x, z);
    pavilion(k.b.at({ p: g, r: [0, k.yawTo(g, [gateX, 0, 0]), 0] }), r, h, i % 2 ? enemyA : "fabric.light", i % 2 ? enemyB : enemyA, enemyB);
  });
  for (const [x, z] of [[2.4, -46], [10.2, -45]]) {
    const g = k.onGround(x, z);
    k.geo(rod(g, [g[0], g[1] + 5.5, g[2]], 0.06, 0.05, 6), "wood.dark");
    k.geo(rod([g[0] - 0.7, g[1] + 5.3, g[2]], [g[0] + 0.7, g[1] + 5.3, g[2]], 0.03, 0.03, 6), "wood.dark");
    cloth(k.b.at({ p: [g[0], g[1] + 5.28, g[2]], r: [0, k.yawTo(g, [gateX, 0, 0]) - PI, 0] }), { w: 1.3, h: 2.6, look: enemyA, look2: enemyB, stripes: 3, scallops: 3, scallopDepth: 0.25, wave: 0.03, res: [10, 10] });
  }
  k.instances("barrel", [
    { p: k.onGround(tp[0] - 2.6, tp[2] - 1.2) }
  ], { variant: "wood" });
  const pines = [];
  for (let tries = 0; pines.length < k.n(28) && tries < 2e3; tries++) {
    const x = k.range(-52, 52);
    const z = k.range(-56, 52);
    if (z > -6 && z < 24 && x > -22 && x < 25) continue;
    if (z < -6 && Math.abs(x) < 26 && z > -40) continue;
    if (nearRoad(x, z, 4)) continue;
    if (tents.some(([tx, tz]) => Math.hypot(tx - x, tz - z) < 5)) continue;
    const pl = { p: [x, k.surfaceAt(x, z) - 0.1, z], ry: k.rnd() * 6.28, s: 0.9 + k.rnd() * 0.6 };
    pines.push(pl);
  }
  k.instances("tree", pines, { variant: "pine", seed: 5 });
  const rocks = [];
  for (let i = 0; i < k.n(8); i++) {
    const x = k.range(-30, 30);
    const z = k.range(-44, -8);
    if (!nearRoad(x, z, 2.5)) rocks.push({ p: [x, k.surfaceAt(x, z) - 0.12, z], ry: k.rnd() * 6, s: 0.4 + k.rnd() * 0.6 });
  }
  k.instances("rock", rocks, { variant: "boulder" });
  for (let i = 0; i < 9; i++) {
    const x = k.range(-9, 2);
    k.geo(blob(0.2 + k.rnd() * 0.25, { seed: i + 30, amp: 0.25, detail: 0 }), "stone.light", { p: [x, 0.08, FRONT - 0.4 - k.rnd() * 1.2] });
  }
  for (const [x, z, r, sc] of [[-2.5, -9.5, 1.6, 1], [-7, -15, 1.3, 1], [2.5, -16, 1.1, 1], [4.6, -6.5, 2.4, 0]]) {
    dirtPatch(k, x, z, r, x * 3 + z, !!sc);
    if (sc) {
      k.geo(blob(0.28, { seed: Math.round(x * 5 + 40), amp: 0.18, detail: 0 }), "stone.dark", { p: [x + 0.3, k.surfaceAt(x, z) + 0.12, z - 0.2] });
      for (let i = 0; i < 4; i++) {
        const a = i * 1.7 + x;
        const rx = x + Math.cos(a) * r * 0.9;
        const rz = z + Math.sin(a) * r * 0.9;
        k.geo(blob(0.1 + 0.06 * (i % 2), { seed: i + 50, amp: 0.3, detail: 0 }), "soil", { p: [rx, k.surfaceAt(rx, rz) + 0.03, rz] });
      }
    }
  }
  for (let i = 0, tries = 0; i < k.n(22) && tries < 400; tries++) {
    const x = k.range(-10, 5);
    const z = k.range(-15, -3.5);
    if (nearRoad(x, z, 2.2)) continue;
    stuckArrow(k, [x, k.surfaceAt(x, z) - 0.05, z], [k.range(-0.25, 0.25), 0.75, k.range(0.45, 0.8)], i);
    i++;
  }
  const tufts = [];
  for (let tries = 0; tufts.length < k.n(420) && tries < 3e3; tries++) {
    const x = k.range(-20, 16);
    const z = k.range(-26, -2.2);
    if (nearRoad(x, z, 1.8)) continue;
    tufts.push([x, k.surfaceAt(x, z) - 0.02, z]);
  }
  grassTufts(k, tufts);
  const flats = [];
  for (let i = 0; i < k.n(10); i++) {
    const x = k.range(-12, 6);
    const z = k.range(-14, -3);
    if (!nearRoad(x, z, 2)) flats.push({ p: [x, k.surfaceAt(x, z) - 0.04, z], ry: k.rnd() * 6, s: 0.5 + k.rnd() * 0.5 });
  }
  k.instances("rock", flats, { variant: "flat" });
  k.instances("hayBale", [
    { p: k.onGround(cp[0] + 2.2, cp[2] + 0.6), ry: 0.4 },
    { p: k.onGround(gateX - 3.4, -4.2), ry: 0.25 },
    { p: k.onGround(gateX - 3.1, -5.4), ry: -0.5 }
  ], { variant: "square" });
  for (const [x, z, ry] of [[-8.5, -7, 0.05], [-4.6, -7.4, -0.04], [-0.7, -7.1, 0.08]]) {
    const sf = k.b.at({ p: k.onGround(x, z), r: [0, ry, 0] });
    sf.add(rod([-1.7, 0.45, 0], [1.7, 0.45, 0], 0.09, 0.09, 6), "wood.dark");
    for (let i = 0; i < 5; i++) {
      const sx = -1.4 + i * 0.7;
      const t = i % 2 ? 1 : -1;
      sf.add(rod([sx, 0, 0.55 * t], [sx, 1.05, -0.6 * t], 0.04, 0.012, 5), "wood.mid");
    }
  }
  keep(k, [-4, 0, 18], 8, 13);
  for (let i = 0; i < 17; i++) {
    const y = (i + 1) * (WALK / 17);
    k.geo(box(0.32, y, 1.2), i % 2 ? "stone.light" : "stone.dark", { p: [-8.6 + i * 0.32, y / 2, 1.7] });
  }
  for (const [x, z, ry, sz] of [[-8, 4.2, 0.2, 0.6], [-7.3, 4.5, -0.3, 0.5], [-7.6, 3.5, 0.6, 0.45], [4, 5.2, 0.1, 0.6]]) crateBox(k.b.at({ p: [x, 0, z], r: [0, ry, 0] }), sz);
  k.env({ ground: 5925434, fog: { color: 14462592, near: 40, far: 150 }, ibl: 0.7 });
  k.hemi(16507584, 5200436, 0.9);
  k.sun(16763274, 2.7, sunDir, { span: 40, target: [0, 0, -12] });
}
const castleWall = {
  castleWall: {
    desc: "Castle curtain wall at golden hour: the player stands on a crenellated wall walk between round towers and a gatehouse with a portcullis, looking out over a grass field where a dirt road winds from a besieging camp of striped pavilions past a trebuchet and a catapult to the gate; banners, a brazier, torches, an arrow barrel and a spear rack on the wall walk, an archer on the gatehouse, a keep and a stair in the bailey behind, rolling hills on the horizon",
    tags: ["castle", "medieval", "wall", "battlement", "siege", "trebuchet", "catapult", "archery", "defense", "tower defense", "gate", "knight", "fortress", "outdoor"],
    theme: "medieval",
    size: [60, 70],
    spots: {
      player: "on the wall walk behind the parapet (feet at 5 m), looking out over the field through the crenel",
      work: "crenel gap in front of the player (top of the parapet, shoot / aim from here)",
      customer: "ally archer position on the wall walk left of the player",
      queue: "enemy approach points along the road, far to near (feet on the ground)",
      ui: "eye-height panel point on the wall walk, right of the player",
      crenels: "crenel gaps along the player wall section (parapet top)",
      gate: "ground in front of the gatehouse portcullis (enemy goal / gate health bar)",
      gateTop: "gatehouse wall walk (6.4 m)",
      path: "road centre line from the enemy camp to the gate (list, on the ground)",
      spawn: "enemy spawn point at the far end of the road",
      field: "open field centre in front of the wall (targets, landing zone)",
      trebuchet: "trebuchet base centre (left of the road)",
      siege: "operator stance behind the trebuchet, facing the castle (attacker mode player start)",
      catapult: "catapult base centre (right of the road)",
      wallTarget: "point on the outer wall face for siege projectiles to hit (3 m up)",
      towers: "tower tops (stand-on points)",
      ammo: "basket of arrows beside the player on the wall walk",
      camp: "centre of the enemy camp"
    },
    build(k) {
      const prev = getTheme();
      setTheme(k.theme);
      try {
        buildCastle(k);
      } finally {
        setTheme(prev);
      }
    }
  }
};
export {
  castleWall
};
