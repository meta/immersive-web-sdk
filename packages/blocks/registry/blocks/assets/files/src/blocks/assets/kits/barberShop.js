/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  DataTexture,
  EquirectangularReflectionMapping,
  LinearFilter,
  MeshStandardMaterial,
  PlaneGeometry,
  SphereGeometry,
  SRGBColorSpace
} from "@iwsdk/core";
import { anchorPosition } from "../asset.js";
import { lathe, merge, rbox, rod, tube } from "../core.js";
import { helix } from "../geo.js";
import { tileFloor } from "../kit-ctx.js";
import { colorMat, shaderSafeName } from "../look.js";
import { windowFrame } from "../parts/arch.js";
const PI = Math.PI;
const WALNUT = colorMat(4861470, "satin");
const WALNUT_FACE = colorMat(6175268, "satin");
const PRODUCTS = [9051682, 2046556, 13148746, 3103290, 15261900, 2763306, 6961698, 4094602, 12077610, 15789280];
function vc(g, hex, capShade = 1) {
  const n = g.getAttribute("normal");
  const cnt = g.getAttribute("position").count;
  const arr = new Float32Array(cnt * 3);
  const lin = (v) => Math.pow(v / 255, 2.2);
  const r = lin(hex >> 16 & 255);
  const gg = lin(hex >> 8 & 255);
  const b = lin(hex & 255);
  for (let i = 0; i < cnt; i++) {
    const f = n && Math.abs(n.getY(i)) > 0.7 ? capShade : 1;
    arr[i * 3] = r * f;
    arr[i * 3 + 1] = gg * f;
    arr[i * 3 + 2] = b * f;
  }
  g.setAttribute("color", new BufferAttribute(arr, 3));
  return g;
}
const rgb = (hex) => [hex >> 16 & 255, hex >> 8 & 255, hex & 255];
function dataTex(w, h, px, equirect = false) {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [r, g, b] = rgb(px((x + 0.5) / w, (y + 0.5) / h));
      const i = (y * w + x) * 4;
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 255;
    }
  const t = new DataTexture(data, w, h);
  t.colorSpace = SRGBColorSpace;
  t.magFilter = LinearFilter;
  t.minFilter = LinearFilter;
  if (equirect) t.mapping = EquirectangularReflectionMapping;
  t.needsUpdate = true;
  return t;
}
let MIRROR_MAT;
function mirrorMat() {
  if (MIRROR_MAT) return MIRROR_MAT;
  const env = dataTex(64, 32, (u, v) => {
    if (v > 0.8) return 15260868;
    if (v > 0.72) return 14273972;
    if (v > 0.5) return Math.abs(u * 6 % 1 - 0.5) < 0.08 ? 9079402 : 4090470;
    if (v > 0.38) return 13617856;
    return 4868166;
  }, true);
  MIRROR_MAT = new MeshStandardMaterial({ color: 10135718, metalness: 1, roughness: 0.2, envMap: env, envMapIntensity: 0.85 });
  MIRROR_MAT.name = "barberShop_mirror";
  return MIRROR_MAT;
}
const POSTER_MATS = /* @__PURE__ */ new Map();
function posterMat(style) {
  let m = POSTER_MATS.get(style);
  if (m) return m;
  const ink = style ? 2046556 : 9051682;
  const tex = dataTex(48, 64, (u, v) => {
    const e = Math.min(u, 1 - u, v * 0.75, (1 - v) * 0.75);
    if (e < 0.04) return 15722192;
    if (e < 0.09) return Math.floor((u + v) * 14) % 2 ? ink : 15722192;
    if (e < 0.1) return 2761760;
    if (v > 0.8 && v < 0.86 && Math.abs(u - 0.5) < 0.3) return 2761760;
    if (v > 0.15 && v < 0.19 && Math.abs(u - 0.5) < 0.22) return ink;
    if (v > 0.1 && v < 0.125 && Math.abs(u - 0.5) < 0.3) return 2761760;
    const hx = (u - 0.5) / 0.15;
    const hy = (v - 0.52) / 0.17;
    const head = hx * hx + hy * hy < 1;
    const hair = (u - 0.5 - 0.02) ** 2 / 0.028 + (v - 0.6) ** 2 / 0.012 < 1 && v > 0.57;
    const shoulders = v < 0.38 && v > 0.22 && Math.abs(u - 0.5) < 0.3 - (v - 0.22) * 0.9;
    if (hair) return 1709072;
    if (head || shoulders) return style ? 5917242 : 3812902;
    return v > 0.5 ? 15326400 : 14865074;
  });
  m = new MeshStandardMaterial({ color: 16777215, map: tex, roughness: 0.7, metalness: 0 });
  m.name = shaderSafeName(`barberShop_poster${style}`);
  POSTER_MATS.set(style, m);
  return m;
}
function framedPrint(k, p, ry, style, w = 0.42, h = 0.56) {
  const [x, y, z] = p;
  const s = Math.sin(ry);
  const c = Math.cos(ry);
  k.geo(rbox(w + 0.06, h + 0.06, 0.03, 6e-3), WALNUT, { p: [x + s * 0.015, y, z + c * 0.015], r: [0, ry, 0] });
  k.mesh("print", new PlaneGeometry(w, h), posterMat(style), { p: [x + s * 0.032, y, z + c * 0.032], ry });
}
function washBowl(k, x, y, bz) {
  const z = bz + 0.24;
  k.geo(lathe([[0.2, 0.15], [0.195, 0.1], [0.165, 0.03], [0.08, 0], [0, 0], [0, 0.02], [0.07, 0.025], [0.15, 0.05], [0.18, 0.15]], 28), "ceramic.white", { p: [x, y, z] });
  k.geo(new CylinderGeometry(0.03, 0.03, 6e-3, 14), "metal.chrome", { p: [x, y + 0.028, z] });
  const t0 = [x, y, bz + 0.03];
  k.geo(new CylinderGeometry(0.03, 0.035, 0.04, 14), "metal.chrome", { p: [t0[0], y + 0.02, t0[2]] });
  k.geo(tube([t0, [x, y + 0.34, bz + 0.03], [x, y + 0.4, bz + 0.1], [x, y + 0.36, bz + 0.2], [x, y + 0.3, bz + 0.21]], 0.013, 24, 8), "metal.chrome");
  k.geo(rod([x + 0.06, y + 0.1, bz + 0.04], [x + 0.13, y + 0.16, bz + 0.07], 8e-3, 0.012, 8), "metal.chrome");
  k.geo(new SphereGeometry(0.018, 10, 6), "metal.chrome", { p: [x + 0.06, y + 0.1, bz + 0.04] });
  k.geo(vc(rbox(0.06, 0.13, 0.05, 0.012), 15261900, 0.9), "vc.satin", { p: [x - 0.27, y + 0.065, bz + 0.1] });
  k.geo(vc(new CylinderGeometry(8e-3, 8e-3, 0.04, 6), 2763306), "vc.satin", { p: [x - 0.27, y + 0.15, bz + 0.1] });
  return [x, y + 0.03, z];
}
function ceilingFan(k, x, z, ceil) {
  k.geo(new CylinderGeometry(0.09, 0.11, 0.04, 18), "metal.brass", { p: [x, ceil - 0.02, z] });
  k.geo(new CylinderGeometry(0.12, 0.13, 0.1, 18), "metal.brass", { p: [x, ceil - 0.09, z] });
  k.geo(new SphereGeometry(0.07, 12, 6, 0, PI * 2, PI / 2, PI / 2), "glow.warm", { p: [x, ceil - 0.14, z] });
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * PI * 2 + 0.3;
    k.geo(rbox(0.55, 0.012, 0.13, 4e-3), WALNUT, { p: [x + Math.cos(a) * 0.42, ceil - 0.11, z - Math.sin(a) * 0.42], r: [0.06, a, 0] });
    k.geo(rbox(0.14, 0.02, 0.04, 4e-3), "metal.brass", { p: [x + Math.cos(a) * 0.16, ceil - 0.105, z - Math.sin(a) * 0.16], r: [0, a, 0] });
  }
}
function mirrorGlass(k, x, y, z) {
  k.geo(new PlaneGeometry(0.86, 0.66), mirrorMat(), { p: [x, y + 0.65, z + 0.035] });
}
function roundRug(k, x, z, r) {
  const rings = [6954524, 14207140, 2046556, 14207140, 6954524, 13148746, 6954524];
  rings.forEach((col, i) => {
    const rr = r * (1 - i / rings.length);
    k.geo(vc(new CylinderGeometry(rr, rr, 6e-3, 40), col), "vc.matte", { p: [x, 4e-3 + i * 15e-4, z] });
  });
}
function coatStand(k, x, z) {
  k.geo(new CylinderGeometry(0.2, 0.22, 0.04, 20), WALNUT, { p: [x, 0.02, z] });
  k.geo(new CylinderGeometry(0.022, 0.03, 1.75, 10), WALNUT, { p: [x, 0.9, z] });
  k.geo(new SphereGeometry(0.035, 10, 6), WALNUT, { p: [x, 1.8, z] });
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * PI * 2 + 0.4;
    const c = Math.cos(a);
    const s = Math.sin(a);
    k.geo(rod([x + c * 0.02, 1.6, z + s * 0.02], [x + c * 0.16, 1.7, z + s * 0.16], 8e-3, 0.01, 6), "metal.brass");
    k.geo(new SphereGeometry(0.014, 8, 5), "metal.brass", { p: [x + c * 0.16, 1.7, z + s * 0.16] });
  }
  const hc = colorMat(1972760, "satin");
  k.geo(new CylinderGeometry(0.13, 0.13, 0.01, 20), hc, { p: [x + 0.12, 1.7, z + 0.09] });
  k.geo(new SphereGeometry(0.085, 16, 8, 0, PI * 2, 0, PI / 2), hc, { p: [x + 0.12, 1.705, z + 0.09], s: [1, 1.1, 1] });
  k.geo(rbox(0.16, 0.6, 0.03, 0.012), colorMat(9051682, "matte"), { p: [x - 0.12, 1.36, z - 0.1], r: [0.05, 0.6, 0.06] });
}
function productRiser(k, x, y, z, len) {
  const pts = [];
  for (const [i, [dz, dh]] of [[0.06, 0.04], [-0.06, 0.14]].entries()) {
    k.geo(rbox(len, dh, 0.12, 6e-3), WALNUT, { p: [x, y + dh / 2, z + dz] });
    let px = x - len / 2 + 0.06;
    let j = i;
    while (px < x + len / 2 - 0.05) {
      const col = k.pick(PRODUCTS);
      const py = y + dh;
      pts.push([px, py, z + dz]);
      if (j % 2) {
        k.geo(vc(lathe([[0, 0], [0.028, 0], [0.028, 0.12], [0.012, 0.16], [0.01, 0.18], [0, 0.18]], 12), col, 0.9), "vc.gloss", { p: [px, py, z + dz] });
      } else {
        k.geo(vc(new CylinderGeometry(0.035, 0.035, 0.06, 12), col, 0.85), "vc.gloss", { p: [px, py + 0.03, z + dz] });
        k.geo(vc(new CylinderGeometry(0.037, 0.037, 0.018, 12), 13148746), "vc.gloss", { p: [px, py + 0.068, z + dz] });
      }
      px += 0.085;
      j++;
    }
  }
  return pts;
}
function tileBand(len, h, seed) {
  const tw = 0.2;
  const th = 0.1;
  const gap = 6e-3;
  const cols = [16052714, 15526110, 16316144, 15723748];
  const lin = (v) => Math.pow(v / 255, 2.2);
  const pos = [];
  const col = [];
  let s = Math.abs(Math.round(seed)) % 1e5 * 7919 + 13;
  const rnd = () => (s = s * 16807 % 2147483647) / 2147483647;
  const quad = (x0, y0, x1, y1, z, hex, f) => {
    pos.push(x0, y0, z, x1, y0, z, x1, y1, z, x0, y0, z, x1, y1, z, x0, y1, z);
    const c = [lin(hex >> 16 & 255) * f, lin(hex >> 8 & 255) * f, lin(hex & 255) * f];
    for (let i = 0; i < 6; i++) col.push(c[0], c[1], c[2]);
  };
  quad(-len / 2, 0, len / 2, h, 0, 11841186, 1);
  for (let row = 0; row * th < h - 0.01; row++) {
    const y0 = row * th;
    const y1 = Math.min(h, y0 + th);
    const off = row % 2 * tw * 0.5;
    for (let x = -len / 2 - off; x < len / 2; x += tw) {
      const a = Math.max(x, -len / 2);
      const b = Math.min(x + tw, len / 2);
      if (b - a < gap * 3) continue;
      quad(a + gap / 2, y0 + gap / 2, b - gap / 2, y1 - gap / 2, 4e-3, cols[Math.floor(rnd() * cols.length)], 0.95 + rnd() * 0.08);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  const nrm = new Float32Array(pos.length);
  for (let i = 2; i < nrm.length; i += 3) nrm[i] = 1;
  g.setAttribute("normal", new BufferAttribute(nrm, 3));
  return g;
}
function stationCounter(k, x, z, w, depth, h) {
  k.geo(rbox(w, h - 0.12, depth, 0.01), WALNUT, { p: [x, (h - 0.12) / 2 + 0.08, z] });
  k.geo(rbox(w - 0.04, 0.08, depth - 0.06, 5e-3), "rubber.black", { p: [x, 0.04, z - 0.02] });
  k.geo(rbox(w + 0.04, 0.04, depth + 0.04, 8e-3), "stone.marble", { p: [x, h - 0.02, z + 0.01] });
  const n = Math.max(2, Math.round(w / 0.4));
  const dw = (w - 0.06) / n;
  for (let i = 0; i < n; i++) {
    const dx = x - w / 2 + 0.03 + dw / 2 + i * dw;
    for (const [dy, dh] of [[h - 0.22, 0.14], [0.42, 0.44]]) {
      k.geo(rbox(dw - 0.03, dh, 0.02, 6e-3), WALNUT_FACE, { p: [dx, dy, z + depth / 2 + 5e-3] });
      k.geo(rbox(0.09, 0.015, 0.02, 5e-3), "metal.brass", { p: [dx, dy + dh / 2 - 0.04, z + depth / 2 + 0.02] });
    }
  }
  return [x, h, z + 0.05];
}
function barbicide(k, p) {
  const [x, y, z] = p;
  k.geo(new CylinderGeometry(0.055, 0.055, 0.2, 16), "glass.clear", { p: [x, y + 0.1, z] });
  k.geo(new CylinderGeometry(0.05, 0.05, 0.15, 14), colorMat(2785232, "gloss"), { p: [x, y + 0.08, z] });
  k.geo(new CylinderGeometry(0.058, 0.058, 0.025, 16), "metal.chrome", { p: [x, y + 0.212, z] });
  for (let i = 0; i < 4; i++) k.geo(new BoxGeometry(0.035, 0.18, 4e-3), "plastic.dark", { p: [x - 0.02 + i * 0.012, y + 0.14, z - 0.015 + i * 0.01], r: [0, i * 0.7, (i - 1.5) * 0.08] });
}
function towels(k, p, n, col = 15921128) {
  let y = p[1];
  for (let i = 0; i < n; i++) {
    const h = 0.045;
    k.geo(vc(rbox(0.3, h, 0.2, 0.018), i % 3 === 2 ? 2903918 : col, 0.95), "vc.matte", { p: [p[0] + k.range(-0.01, 0.01), y + h / 2, p[2]], r: [0, k.range(-0.06, 0.06), 0] });
    y += h;
  }
}
function barberPole(k, p, len, r, wallDir) {
  const [x, y, z] = p;
  const turns = len / 0.16;
  const parts = [vc(new CylinderGeometry(r * 0.98, r * 0.98, len, 20), 16184302)];
  for (const [off, col] of [[0, 13115434], [0.5, 1982362]]) {
    const a = off * 2 * PI;
    const pts = helix(r, len, turns, Math.round(turns * 18)).map(([hx, hy, hz]) => [hx * Math.cos(a) - hz * Math.sin(a), hy - len / 2, hx * Math.sin(a) + hz * Math.cos(a)]);
    parts.push(vc(tube(pts, r * 0.3, pts.length * 2, 5), col));
  }
  const m = k.mesh("barberPole", merge(parts, true), "vc.gloss", { p: [x, y + len / 2, z] });
  k.animate((t) => {
    m.rotation.y = -t * 1.6;
  });
  k.geo(new CylinderGeometry(r * 1.35, r * 1.35, len, 20, 1, true), "glass.clear", { p: [x, y + len / 2, z] });
  for (const [cy, s] of [[y - 0.03, 1], [y + len + 0.03, -1]]) {
    k.geo(new CylinderGeometry(r * 1.55, r * 1.55, 0.06, 20), "metal.chrome", { p: [x, cy, z] });
    k.geo(new CylinderGeometry(r * 1.7, r * 1.7, 0.015, 20), "metal.chrome", { p: [x, cy + s * 0.03, z] });
  }
  k.geo(new SphereGeometry(r * 1.4, 16, 8, 0, PI * 2, 0, PI / 2), "metal.chrome", { p: [x, y + len + 0.06, z] });
  k.geo(new SphereGeometry(r * 0.5, 10, 8), "metal.chrome", { p: [x, y + len + 0.06 + r * 1.45, z] });
  k.geo(new CylinderGeometry(r * 1.2, r * 0.6, 0.08, 14), "metal.chrome", { p: [x, y - 0.1, z] });
  if (wallDir) for (const by of [y + 0.05, y + len - 0.05]) k.geo(rbox(0.2, 0.03, 0.03, 6e-3), "metal.chrome", { p: [x + wallDir * 0.1, by, z] });
}
function pendant(k, x, z, ceil, drop) {
  const y = ceil - drop;
  k.geo(new CylinderGeometry(5e-3, 5e-3, drop, 5), "rubber.black", { p: [x, ceil - drop / 2, z] });
  k.geo(new CylinderGeometry(0.04, 0.06, 0.06, 14), "metal.brass", { p: [x, y - 0.03, z] });
  k.geo(lathe([[0.05, 0], [0.11, -0.06], [0.13, -0.15], [0.1, -0.25], [0.04, -0.29], [0, -0.3]], 18), "glow.warm", { p: [x, y - 0.06, z] });
}
function basin(k, x, z, ry) {
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  const at = (q) => [x + c * q[0] + s * q[2], q[1], z - s * q[0] + c * q[2]];
  k.geo(rbox(0.62, 0.72, 0.5, 0.02), "lacquer.black", { p: at([0, 0.36, 0]), r: [0, ry, 0] });
  k.geo(rbox(0.66, 0.04, 0.56, 0.01), "stone.marble", { p: at([0, 0.74, 0]), r: [0, ry, 0] });
  k.geo(lathe([[0.26, 0.12], [0.25, 0.06], [0.2, 0], [0.08, -0.03], [0, -0.03], [0, 0], [0.19, 0.03], [0.235, 0.12]], 28), "ceramic.white", { p: at([0, 0.76, 0.03]) });
  const t0 = at([0, 0.76, -0.24]);
  const t1 = at([0, 1.06, -0.16]);
  const t2 = at([0, 0.99, -0.07]);
  k.geo(tube([t0, [t0[0], t0[1] + 0.24, t0[2]], t1, t2], 0.012, 20, 8), "metal.chrome");
  for (const sx of [-0.12, 0.12]) k.geo(new CylinderGeometry(0.02, 0.025, 0.05, 10), "metal.chrome", { p: at([sx, 0.79, -0.22]) });
  k.geo(rod(at([0.22, 0.76, -0.2]), at([0.24, 0.92, -0.2]), 0.016, 0.02, 10), "metal.chrome");
  return at([0, 0.8, 0.04]);
}
function productShelf(k, x, z, len, ys, dir) {
  const pts = [];
  k.geo(rbox(0.02, ys[ys.length - 1] - ys[0] + 0.5, len + 0.1, 6e-3), "wood.dark", { p: [x + dir * 0.01, (ys[0] + ys[ys.length - 1]) / 2 + 0.1, z] });
  for (const y of ys) {
    k.geo(rbox(0.26, 0.018, len, 4e-3), "glass.tinted", { p: [x + dir * 0.15, y, z] });
    k.geo(rbox(0.26, 0.012, len, 3e-3), "wood.dark", { p: [x + dir * 0.15, y - 0.014, z] });
    for (const bz of [z - len / 2 + 0.08, z + len / 2 - 0.08]) k.geo(rbox(0.22, 0.04, 0.02, 4e-3), "metal.chrome", { p: [x + dir * 0.13, y - 0.035, bz] });
    let pz = z - len / 2 + 0.07;
    let i = 0;
    while (pz < z + len / 2 - 0.07) {
      const kind = (i + Math.round(y * 7)) % 4;
      const col = k.pick(PRODUCTS);
      const px = x + dir * k.range(0.13, 0.17);
      pts.push([px, y + 0.01, pz]);
      if (kind === 0) {
        for (let q = 0; q < 2; q++) k.geo(vc(new CylinderGeometry(0.04, 0.04, 0.035, 14), q ? col : 2763306, 0.85), "vc.satin", { p: [px, y + 0.027 + q * 0.036, pz] });
        pz += 0.1;
      } else if (kind === 1) {
        k.geo(vc(lathe([[0, 0], [0.032, 0], [0.032, 0.14], [0.014, 0.18], [0.012, 0.2], [0, 0.2]], 12), col, 0.9), "vc.gloss", { p: [px, y + 9e-3, pz] });
        k.geo(vc(new CylinderGeometry(0.014, 0.014, 0.025, 8), 1710618), "vc.gloss", { p: [px, y + 0.22, pz] });
        pz += 0.085;
      } else if (kind === 2) {
        k.geo(vc(rbox(0.07, 0.16, 0.05, 0.015), col, 0.9), "vc.satin", { p: [px, y + 0.089, pz] });
        k.geo(vc(new CylinderGeometry(8e-3, 8e-3, 0.05, 6), 1710618), "vc.satin", { p: [px, y + 0.19, pz] });
        k.geo(vc(rbox(0.035, 0.012, 0.012, 4e-3), 1710618), "vc.satin", { p: [px + dir * 0.01, y + 0.215, pz] });
        pz += 0.09;
      } else {
        k.geo(vc(new CylinderGeometry(0.035, 0.035, 0.07, 12), col, 0.85), "vc.gloss", { p: [px, y + 0.044, pz] });
        k.geo(vc(new CylinderGeometry(0.037, 0.037, 0.02, 12), 13148746), "vc.gloss", { p: [px, y + 0.088, pz] });
        pz += 0.085;
      }
      i++;
    }
  }
  return pts;
}
function waitingBench(k, x, z, len, dir) {
  const leather = colorMat(6954524, "satin");
  k.geo(rbox(0.5, 0.12, len, 0.04), leather, { p: [x, 0.42, z] });
  k.geo(rbox(0.12, 0.45, len, 0.04), leather, { p: [x - dir * 0.22, 0.72, z], r: [0, 0, dir * 0.12] });
  for (let i = 0; i < Math.round(len / 0.25); i++) for (const by of [0.62, 0.8]) k.geo(new SphereGeometry(0.012, 6, 4), "metal.brass", { p: [x - dir * (0.155 + (by - 0.62) * 0.12), by, z - len / 2 + 0.125 + i * 0.25] });
  for (const lz of [z - len / 2 + 0.08, z + len / 2 - 0.08]) {
    k.geo(rbox(0.46, 0.03, 0.04, 8e-3), "metal.chrome", { p: [x, 0.35, lz] });
    k.geo(rod([x + 0.18, 0.02, lz], [x + 0.18, 0.35, lz], 0.016, 0.016, 8), "metal.chrome");
    k.geo(rod([x - 0.18, 0.02, lz], [x - 0.18, 0.35, lz], 0.016, 0.016, 8), "metal.chrome");
  }
  const seats = [];
  const n = Math.max(2, Math.floor(len / 0.6));
  for (let i = 0; i < n; i++) seats.push([x + dir * 0.02, 0.48, z - len / 2 + len / n / 2 + i * (len / n)]);
  return seats;
}
function lowCabinet(k, x, z, len, depth, h) {
  k.geo(rbox(depth, h - 0.1, len, 0.01), WALNUT, { p: [x, (h - 0.1) / 2 + 0.06, z] });
  k.geo(rbox(depth - 0.05, 0.06, len - 0.04, 5e-3), "rubber.black", { p: [x - 0.02, 0.03, z] });
  k.geo(rbox(depth + 0.03, 0.04, len + 0.03, 8e-3), "stone.marble", { p: [x, h - 0.02, z] });
  for (let i = 0; i < 3; i++) {
    const y = 0.22 + i * 0.2;
    k.geo(rbox(0.02, 0.17, len - 0.06, 6e-3), WALNUT_FACE, { p: [x + depth / 2 + 5e-3, y, z] });
    for (const dz of [-len / 4, len / 4]) k.geo(rbox(0.02, 0.015, 0.09, 5e-3), "metal.brass", { p: [x + depth / 2 + 0.02, y + 0.04, z + dz] });
  }
}
function priceBoard(k, p) {
  const [x, y, z] = p;
  k.geo(rbox(1.1, 0.8, 0.03, 0.01), WALNUT, { p: [x, y, z] });
  k.geo(new BoxGeometry(1, 0.7, 0.01), colorMat(1975330, "matte"), { p: [x, y, z - 0.016] });
  const chalk = colorMat(15657696, "matte");
  k.geo(new BoxGeometry(0.5, 0.05, 4e-3), chalk, { p: [x, y + 0.27, z - 0.022] });
  for (let i = 0; i < 5; i++) {
    const ry = y + 0.14 - i * 0.1;
    k.geo(new BoxGeometry(0.42 - i % 2 * 0.08, 0.022, 4e-3), chalk, { p: [x + 0.2 - i % 2 * 0.04, ry, z - 0.022] });
    k.geo(new BoxGeometry(0.1, 0.022, 4e-3), colorMat(15253600, "matte"), { p: [x - 0.36, ry, z - 0.022] });
  }
}
function trolley(k, x, z, top = 0.85) {
  for (const sx of [-0.17, 0.17])
    for (const sz of [-0.13, 0.13]) {
      k.geo(rod([x + sx, 0.06, z + sz], [x + sx, top, z + sz], 0.01, 0.01, 6), "metal.chrome");
      k.geo(new SphereGeometry(0.025, 8, 6), "rubber.black", { p: [x + sx, 0.03, z + sz] });
    }
  for (const y of [0.2, top * 0.6, top]) {
    k.geo(rbox(0.42, 0.035, 0.34, 8e-3), "metal.chrome", { p: [x, y, z] });
    k.geo(rbox(0.39, 0.03, 0.31, 6e-3), "plastic.dark", { p: [x, y + 8e-3, z] });
  }
  return [x, top + 0.025, z];
}
function stationTools(k, top, full) {
  const [x, y, z] = top;
  k.asset("hairClippers", { p: [x - 0.32, y, z + 0.02], ry: 0.4 });
  k.asset("straightRazor", { p: [x + 0.05, y + 6e-3, z + 0.08], rx: -PI / 2, ry: 1.2 });
  k.asset("scissors", { p: [x - 0.1, y + 6e-3, z + 0.1], rx: -PI / 2, ry: 0.5 }, { variant: "barber", state: { open: 0.3 } });
  barbicide(k, [x + 0.3, y, z - 0.05]);
  if (full) {
    k.asset("sprayBottle", { p: [x + 0.15, y, z - 0.08], ry: -0.6 }, { variant: "window" });
    towels(k, [x - 0.5, y, z - 0.02], 3);
  }
}
const barberShop = {
  barberShop: {
    desc: "Classic barbershop: black-and-white checker floor, white subway-tile wainscot under deep teal walls, three barber stations with bulb-ringed mirrors, marble-topped cabinets and hydraulic leather chairs, clippers, razor, scissors and a Barbicide jar, vessel wash basin with gooseneck tap, glass product shelves, tufted oxblood waiting bench under the window, hat stand, round rug, coffered ceiling with a fan, spinning striped barber pole on the wall, counter with till, schoolhouse pendant lights",
    tags: ["barber", "barbershop", "haircut", "salon", "hairdresser", "shave", "grooming", "beauty", "tailor", "fitting", "mirror", "shop", "indoor", "retro"],
    theme: "cozyWood",
    size: [7, 6],
    spots: {
      player: "barber standing behind the main chair (facing the mirror)",
      work: "seated customer's head above the main chair (about 1.2 m)",
      chair: "seat point on the main barber chair (faces the mirror)",
      customer: "customer standing beside the main chair before sitting down",
      queue: "seat points on the waiting bench (right wall); customers face into the room",
      ui: "eye-height wall space right of the main mirror",
      mirror: "centre of the main mirror glass",
      tools: "main station counter top (clippers, razor, scissors)",
      shelf: "product points on the glass shelves (left wall near the back, eye height; MR: riser on the sink unit)",
      sink: "wash basin bowl on the left station (MR: shampoo sink unit right of the station)",
      pole: "spinning barber pole centre (right wall, back corner)",
      till: "cash register on the counter (front left)",
      bench: "waiting bench seat centre",
      door: "front door centre (right wall)"
    },
    build(k) {
      const { w, d } = k;
      const H = 3;
      const back = -d / 2;
      const front = d / 2;
      const L = -w / 2;
      const R = w / 2;
      const TILE_H = 1.15;
      k.shell({
        h: H,
        wall: 3103576,
        floor: "vc.satin",
        floorGeo: tileFloor(w, d, { tile: 0.3, colors: [15921128], grout: 10131084, gap: 4e-3, seed: k.seed }),
        ceiling: 15788248,
        skirting: "lacquer.black"
      });
      if (!k.mr) {
        for (let ix = 0; ix < Math.floor(w / 0.3); ix++)
          for (let iz = 0; iz < Math.floor(d / 0.3); iz++) {
            if ((ix + iz) % 2) continue;
            k.geo(vc(new BoxGeometry(0.296, 2e-3, 0.296), 1842206), "vc.satin", { p: [L + 0.15 + ix * 0.3, 1e-3, back + 0.15 + iz * 0.3] });
          }
        const bands = [
          [w, [0, 0, back + 0.02], 0],
          [w, [0, 0, front - 0.02], PI],
          [d, [L + 0.02, 0, 0], PI / 2],
          [d, [R - 0.02, 0, 0], -PI / 2]
        ];
        for (const [len, p, ry] of bands) {
          const g = tileBand(len - 0.04, TILE_H, k.seed + Math.round(ry * 10));
          g.rotateY(ry);
          k.bgGeo(g, "vc.satin", { p });
        }
        const cap = "lacquer.black";
        k.bgGeo(new BoxGeometry(w, 0.05, 0.05), cap, { p: [0, TILE_H + 0.02, back + 0.03] });
        k.bgGeo(new BoxGeometry(w, 0.05, 0.05), cap, { p: [0, TILE_H + 0.02, front - 0.03] });
        k.bgGeo(new BoxGeometry(0.05, 0.05, d), cap, { p: [L + 0.03, TILE_H + 0.02, 0] });
        k.bgGeo(new BoxGeometry(0.05, 0.05, d), cap, { p: [R - 0.03, TILE_H + 0.02, 0] });
        const crown = colorMat(15722194, "satin");
        k.bgGeo(new BoxGeometry(w, 0.14, 0.07), crown, { p: [0, H - 0.07, back + 0.035] });
        k.bgGeo(new BoxGeometry(w, 0.14, 0.07), crown, { p: [0, H - 0.07, front - 0.035] });
        k.bgGeo(new BoxGeometry(0.07, 0.14, d), crown, { p: [L + 0.035, H - 0.07, 0] });
        k.bgGeo(new BoxGeometry(0.07, 0.14, d), crown, { p: [R - 0.035, H - 0.07, 0] });
        const nx = Math.max(2, Math.round(w / 1));
        const nz = Math.max(2, Math.round(d / 1));
        const beam = colorMat(16051420, "satin");
        for (let i = 1; i < nx; i++) k.bgGeo(new BoxGeometry(0.1, 0.09, d), beam, { p: [L + i * w / nx, H - 0.045, 0] });
        for (let j = 1; j < nz; j++) k.bgGeo(new BoxGeometry(w, 0.09, 0.1), beam, { p: [0, H - 0.045, back + j * d / nz] });
        const panel = colorMat(14866108, "satin");
        for (let i = 0; i < nx; i++)
          for (let j = 0; j < nz; j++) {
            const px = L + (i + 0.5) * w / nx;
            const pz = back + (j + 0.5) * d / nz;
            k.bgGeo(new BoxGeometry(w / nx - 0.32, 0.012, d / nz - 0.32), panel, { p: [px, H - 6e-3, pz] });
          }
      }
      const SX = 0;
      const counterD = 0.46;
      const counterZ = k.mr ? -0.75 : back + counterD / 2 + 0.03;
      const chairZ = k.mr ? 0.05 : back + 1.35;
      const mainTop = stationCounter(k, SX, counterZ, k.mr ? 1 : 1.3, counterD, 0.82);
      const chair = k.asset("chair", { p: [SX, 0, chairZ], ry: PI }, { variant: "barber", state: { height: 0.4 } });
      chair?.updateMatrixWorld(true);
      const seatA = chair && anchorPosition(chair, "seat");
      const seat = seatA ? [seatA.x, seatA.y, seatA.z] : [SX, 0.6, chairZ - 0.03];
      k.spot("chair", seat, PI);
      k.spot("work", [SX, seat[1] + 0.66, chairZ + 0.26]);
      k.spot("player", k.mr ? [SX + 0.45, 0, chairZ + 1.1] : [SX + 0.6, 0, chairZ + 1.25], PI);
      k.spot("customer", [SX + 0.8, 0, chairZ + 0.25], -PI / 2);
      k.spot("tools", mainTop);
      stationTools(k, mainTop, !k.mr || k.density > 0.5);
      if (k.mr) {
        const mm = k.asset("shopMirror", { p: [SX, 0.82 - 0.17, counterZ - 0.2] }, { variant: "barber", state: { lit: 1 }, slots: { glass: mirrorMat() } });
        mm?.updateMatrixWorld(true);
        mirrorGlass(k, SX, 0.82 - 0.17, counterZ - 0.2);
        const mf2 = mm && anchorPosition(mm, "face");
        k.spot("mirror", mf2 ? [mf2.x, mf2.y, mf2.z] : [SX, 1.3, counterZ - 0.17]);
        const tt2 = trolley(k, SX - 0.75, chairZ + 0.05);
        towels(k, [tt2[0] + 0.05, tt2[1], tt2[2]], 2);
        const sinkP = basin(k, SX + 1.05, counterZ + 0.02, 0);
        k.spot("sink", sinkP);
        k.spotList("shelf", productRiser(k, SX + 1.05, 0.76, counterZ - 0.16, 0.5));
        const seatsMr = waitingBench(k, SX + 1.65, chairZ + 0.75, 1.2, -1);
        k.spotList("queue", seatsMr);
        k.spot("bench", [SX + 1.63, 0.48, chairZ + 0.75]);
        k.asset("sideTable", { p: [SX + 1.65, 0, chairZ - 0.2] }, { variant: "square" });
        k.asset("cashRegister", { p: [SX + 1.65, 0.55, chairZ - 0.2], ry: -PI / 2, s: 0.8 }, { variant: "retro" });
        k.spot("till", [SX + 1.65, 0.6, chairZ - 0.2]);
        barberPole(k, [SX - 0.9, 0.2, counterZ], 0.7, 0.06, 0);
        k.geo(new CylinderGeometry(0.16, 0.18, 0.03, 20), "metal.chrome", { p: [SX - 0.9, 0.015, counterZ] });
        k.geo(rod([SX - 0.9, 0.03, counterZ], [SX - 0.9, 0.14, counterZ], 0.025, 0.025, 10), "metal.chrome");
        k.spot("pole", [SX - 0.9, 0.55, counterZ]);
        k.spot("ui", [SX - 0.95, 1.45, chairZ - 0.2]);
        k.spot("door", [SX + 1.4, 0, chairZ + 1.7]);
        k.hemi(16773856, 6312010, 1);
        k.sun(16773336, 1.5, [0.4, 1, 0.6], { span: 3 });
        return;
      }
      const mirrorY = 0.86;
      const stationXs = [-2, SX, 2];
      const mainMirror = k.asset("shopMirror", { p: [SX, mirrorY, back + 0.02] }, { variant: "barber", state: { lit: 1 }, slots: { glass: mirrorMat() } });
      mainMirror?.updateMatrixWorld(true);
      const mf = mainMirror && anchorPosition(mainMirror, "face");
      k.spot("mirror", mf ? [mf.x, mf.y, mf.z] : [SX, mirrorY + 0.65, back + 0.05]);
      k.instances("shopMirror", [stationXs[0], stationXs[2]].map((x) => ({ p: [x, mirrorY, back + 0.02] })), { variant: "barber", state: { lit: 1 }, slots: { glass: mirrorMat() } });
      for (const sx of stationXs) mirrorGlass(k, sx, mirrorY, back + 0.02);
      k.instances("chair", [stationXs[0], stationXs[2]].map((x, i) => ({ p: [x, 0, chairZ + (i ? 0.05 : -0.05)], ry: PI + (i ? -0.35 : 0.25) })), { variant: "barber", state: { height: 0 } });
      for (const sx of [stationXs[0], stationXs[2]]) {
        const top = stationCounter(k, sx, counterZ, 1.3, counterD, 0.82);
        if (sx < 0) {
          k.spot("sink", washBowl(k, sx + 0.12, top[1], counterZ - counterD / 2));
          towels(k, [top[0] - 0.47, top[1], top[2] - 0.02], 3);
        } else {
          barbicide(k, [top[0] + 0.3, top[1], top[2] - 0.05]);
          towels(k, [top[0] - 0.45, top[1], top[2] - 0.02], 3);
        }
      }
      k.instances("hairClippers", [{ p: [stationXs[0] - 0.1, mainTop[1], counterZ + 0.07], ry: -0.5 }, { p: [stationXs[2] + 0.05, mainTop[1], counterZ + 0.07], ry: 0.8 }]);
      k.asset("signboard", { p: [SX, 2.42, back + 0.02] }, { variant: "fascia", params: { text: "GENTS BARBERS" }, state: { lit: 1 } });
      k.asset("wallClock", { p: [-1, 2.05, back + 0.02] }, { variant: "station", state: { time: 10.1 } });
      framedPrint(k, [1, 2, back + 0.02], 0, 0, 0.36, 0.48);
      k.spot("ui", [1, 1.6, back + 0.55]);
      const hairCols = [2759184, 4861466, 1709072, 6965802];
      for (let i = 0; i < k.n(90); i++) {
        const a = k.range(0, PI * 2);
        const r = k.range(0.25, 0.75);
        k.geo(vc(new BoxGeometry(k.range(0.015, 0.04), 2e-3, 3e-3), k.pick(hairCols)), "vc.matte", { p: [SX + Math.cos(a) * r, 4e-3, chairZ + Math.sin(a) * r * 0.8], r: [0, k.range(0, PI), 0] });
      }
      const tt = trolley(k, SX - 0.78, chairZ + 0.1, 0.8);
      k.asset("sprayBottle", { p: [tt[0] - 0.08, tt[1], tt[2]], ry: 0.5 }, { variant: "treatmentAmber" });
      towels(k, [tt[0] + 0.07, tt[1], tt[2]], 2, 16184558);
      for (const sx of stationXs) pendant(k, sx, chairZ - 0.2, H, 0.62);
      ceilingFan(k, -1.4, 0, H);
      const shelfPts = productShelf(k, L + 0.01, -1.45, 1.3, [1.3, 1.62, 1.94], 1);
      k.spotList("shelf", shelfPts);
      lowCabinet(k, L + 0.22, -1.45, 1.2, 0.4, 0.8);
      towels(k, [L + 0.22, 0.8, -1.8], 4);
      towels(k, [L + 0.22, 0.8, -1.45], 2, 2903918);
      barbicide(k, [L + 0.2, 0.8, -1.1]);
      k.asset("garment", { p: [L + 0.06, 1.25, -0.3], ry: PI / 2 }, { variant: "towel", slots: { cloth: 9051682 } });
      framedPrint(k, [L + 0.02, 1.6, 0.45], PI / 2, 1);
      const ctr = k.asset("shopCounter", { p: [L + 0.7, 0, 1.75], ry: PI / 2 }, { variant: "short" });
      ctr?.updateMatrixWorld(true);
      const reg = ctr && anchorPosition(ctr, "register");
      const regP = reg ? [reg.x, reg.y, reg.z] : [L + 0.7, 0.95, 1.6];
      k.asset("cashRegister", { p: regP, ry: -PI / 2 }, { variant: "retro" });
      k.spot("till", regP);
      k.geo(rbox(1, 0.1, 0.03, 0.01), WALNUT, { p: [-1.6, 1.75, front - 0.03] });
      for (let i = 0; i < 4; i++) k.geo(rod([-1.96 + i * 0.24, 1.75, front - 0.04], [-1.96 + i * 0.24, 1.8, front - 0.14], 8e-3, 0.012, 6), "metal.brass");
      k.asset("garment", { p: [-1.72, 1.78, front - 0.12], ry: PI }, { variant: "towel", slots: { cloth: 2903918 } });
      const wz = -0.8;
      const wb = k.b.at({ p: [R - 0.01, 0.95, wz], r: [0, -PI / 2, 0] });
      windowFrame(wb, { w: 2, h: 1.6, look: "lacquer.black", glass: colorMat(14216447, "glow"), sill: "wood.dark" });
      k.asset("signboard", { p: [R - 0.1, 1.45, wz - 0.45], ry: -PI / 2 }, { variant: "neon", scale: 0.6, params: { text: "OPEN" }, state: { lit: 1 } });
      const seats = waitingBench(k, R - 0.3, wz, 2, -1);
      k.spotList("queue", seats);
      k.spot("bench", [R - 0.32, 0.48, wz]);
      k.asset("sideTable", { p: [R - 0.32, 0, wz + 1.35] }, { variant: "round" });
      k.asset("paperStack", { p: [R - 0.32, 0.55, wz + 1.35], ry: 0.4 }, { variant: "stack" });
      k.asset("pottedPlant", { p: [R - 0.35, 0, back + 0.4] }, { variant: "snake" });
      coatStand(k, R - 0.35, wz + 1.9);
      roundRug(k, 1.3, 0.15, 0.8);
      const dz = 2;
      k.geo(new BoxGeometry(0.06, 2.15, 1), "wood.dark", { p: [R - 0.02, 1.075, dz] });
      k.geo(new BoxGeometry(0.02, 1.2, 0.75), colorMat(13624566, "glow"), { p: [R - 0.055, 1.35, dz] });
      for (const oz of [-0.55, 0.55]) k.geo(rbox(0.1, 2.3, 0.1, 0.01), "lacquer.black", { p: [R - 0.05, 1.15, dz + oz] });
      k.geo(rbox(0.1, 0.12, 1.2, 0.01), "lacquer.black", { p: [R - 0.05, 2.3, dz] });
      k.geo(rod([R - 0.1, 0.9, dz - 0.38], [R - 0.1, 1.2, dz - 0.38], 0.012, 0.012, 8), "metal.brass");
      k.spot("door", [R - 0.2, 0, dz]);
      barberPole(k, [R - 0.2, 1.3, -2.2], 0.85, 0.07, 1);
      k.spot("pole", [R - 0.2, 1.73, -2.2]);
      priceBoard(k, [0.4, 1.35, front - 0.03]);
      k.geo(vc(rbox(0.8, 0.012, 1.1, 4e-3), 3812902), "vc.matte", { p: [R - 0.7, 6e-3, dz] });
      k.geo(vc(rbox(0.66, 4e-3, 0.96, 2e-3), 6954524), "vc.matte", { p: [R - 0.7, 0.013, dz] });
      k.env({ sky: 16773336, horizon: 15786184, ground: 3815994, background: 1844772, fog: null, ibl: 0.5 });
      k.hemi(16773856, 9077364, 0.8);
      k.sun(16773340, 1.3, [0.5, 1, 0.45], { span: 5 });
      k.lamp([SX, 1.9, chairZ - 0.2], 16766624, 3.2, 4.5, 2);
      k.lamp([R - 0.9, 1.6, wz], 15003647, 2.6, 4, 2);
    }
  }
};
export {
  barberShop
};
