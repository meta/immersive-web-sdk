/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Box3, BoxGeometry, BufferAttribute, BufferGeometry, CatmullRomCurve3, CylinderGeometry, PlaneGeometry, Vector3 } from "@iwsdk/core";
import { makeAsset } from "../asset.js";
import { lathe, noise3, rbox, rod } from "../core.js";
import { catenary, cyl, deform, extrude, roundShape, sphere, sweep } from "../geo.js";
import { tileFloor } from "../kit-ctx.js";
import { colorMat } from "../look.js";
import { cloth } from "../parts/cloth.js";
import { labelPlate } from "../parts/controls.js";
const PI = Math.PI;
const BODY = colorMat(16774372, "gloss");
const PINK = colorMat(15888796, "gloss");
const MINT = colorMat(8837567, "gloss");
const CREAM_WALL = colorMat(16774111, "satin");
const TINT = colorMat(1910323, "tinted");
const SKYGLOW = colorMat(13954303, "glow");
const STEEL = "metal.brushed";
const CHROME = "metal.chrome";
const FLAVOURS = ["vanilla", "chocolate", "strawberry", "mint", "pistachio", "mango"];
const FLAVOUR_RGB = {
  vanilla: 16181185,
  chocolate: 7028262,
  strawberry: 15967157,
  mint: 11069129,
  pistachio: 12177534,
  mango: 16167226
};
function tubTop(r, flavour, seed) {
  const prof = [[r, -4e-3]];
  for (let i = 0; i <= 5; i++) {
    const t = i / 5;
    const lip = i === 0 ? 8e-3 : 0;
    prof.push([r * (1 - t) * 0.97, 4e-3 + 0.012 * Math.sin(t * PI * 0.5) + lip]);
  }
  const g = lathe(prof, 18, 0);
  const dents = [[0.035, 0.02, 0.03], [-0.03, -0.03, 0.028]];
  deform(g, (p) => {
    let d = 0;
    for (const [x, z, rr] of dents) d += Math.max(0, 1 - ((p.x - x) ** 2 + (p.z - z) ** 2) / (rr * rr)) ** 1.5 * 0.012;
    if (Math.hypot(p.x, p.z) < r * 0.9) p.y += (noise3(p.x * 50, seed, p.z * 50, seed) - 0.5) * 6e-3 - d;
  });
  const base = FLAVOUR_RGB[flavour];
  const pos = g.getAttribute("position");
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const n = noise3(pos.getX(i) * 70, 2, pos.getZ(i) * 70, seed + 3);
    let c = [(base >> 16 & 255) / 255, (base >> 8 & 255) / 255, (base & 255) / 255].map((v) => v * (0.9 + n * 0.18));
    if (flavour === "mint" && n > 0.68) c = [0.25, 0.14, 0.09];
    if (flavour === "strawberry" && n > 0.72) c = [0.78, 0.18, 0.3];
    if (flavour === "chocolate" && n > 0.7) c = [0.3, 0.17, 0.1];
    col.set(c, i * 3);
  }
  g.setAttribute("color", new BufferAttribute(col, 3));
  return g;
}
function decimate(g, cell) {
  const src = g.index ? g.toNonIndexed() : g;
  const p = src.getAttribute("position");
  const n = src.getAttribute("normal");
  const c = src.getAttribute("color");
  const rep = /* @__PURE__ */ new Map();
  const key = (i) => {
    const kk = `${Math.round(p.getX(i) / cell)},${Math.round(p.getY(i) / cell)},${Math.round(p.getZ(i) / cell)}`;
    if (!rep.has(kk)) rep.set(kk, i);
    return kk;
  };
  const pos = [];
  const nor = [];
  const col = [];
  for (let t = 0; t + 2 < p.count; t += 3) {
    const k0 = key(t);
    const k1 = key(t + 1);
    const k2 = key(t + 2);
    if (k0 === k1 || k1 === k2 || k0 === k2) continue;
    for (const [i, kk] of [[t, k0], [t + 1, k1], [t + 2, k2]]) {
      const r = rep.get(kk);
      pos.push(p.getX(r), p.getY(r), p.getZ(r));
      if (n) nor.push(n.getX(i), n.getY(i), n.getZ(i));
      if (c) col.push(c.getX(i), c.getY(i), c.getZ(i));
    }
  }
  const out = new BufferGeometry();
  out.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  if (n) out.setAttribute("normal", new BufferAttribute(new Float32Array(nor), 3));
  else out.computeVertexNormals();
  if (c) out.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  return out;
}
function bakeAsset(k, id, pl, opts = {}, cell = 0) {
  let obj;
  try {
    obj = makeAsset(id, { theme: k.theme, ...opts });
  } catch (error) {
    console.warn(`[kit ${k.id}] asset "${id}" failed:`, error.message);
    return;
  }
  obj.position.set(pl.p[0], pl.p[1], pl.p[2]);
  obj.rotation.set(pl.rx ?? 0, pl.ry ?? 0, 0, "YXZ");
  if (pl.s !== void 0) obj.scale.multiplyScalar(pl.s);
  obj.updateMatrixWorld(true);
  obj.traverseVisible((o) => {
    const m = o;
    if (!m.isMesh || m.isInstancedMesh || Array.isArray(m.material)) return;
    let g = m.geometry.clone();
    g.applyMatrix4(m.matrixWorld);
    if (cell > 0) {
      g.computeBoundingBox();
      const bb = g.boundingBox;
      if (bb && bb.max.distanceTo(bb.min) > cell * 3) g = decimate(g, cell);
    }
    if (g.getAttribute("position").count) k.geo(g, m.material);
  });
}
function softServeMachine(k, x, y, z) {
  const W = 0.48;
  const H = 0.6;
  const D = 0.44;
  const fz = z + D / 2;
  k.geo(rbox(W, H, D, 0.03), STEEL, { p: [x, y + H / 2, z] });
  k.geo(rbox(W - 0.06, 0.16, 0.012, 0.01), "metal.dark", { p: [x, y + H - 0.12, fz + 2e-3] });
  k.geo(rbox(0.12, 0.04, 8e-3, 6e-3), "glow.screen", { p: [x - 0.11, y + H - 0.1, fz + 0.01] });
  for (const dx of [0.06, 0.13]) k.geo(cyl(0.012, 8e-3, 10).rotateX(PI / 2), PINK, { p: [x + dx, y + H - 0.11, fz + 0.01] });
  for (const dx of [-0.12, 0.12]) k.geo(cyl(0.085, 0.03, 16), CHROME, { p: [x + dx, y + H + 0.015, z + 0.03] });
  for (let i = 0; i < 3; i++) {
    const sx = x - 0.13 + i * 0.13;
    k.geo(rbox(0.08, 0.08, 0.06, 0.015), CHROME, { p: [sx, y + 0.31, fz + 0.03] });
    k.geo(lathe([[0.016, 0], [0.022, 0.025], [0.01, 0.055], [0, 0.055]], 10), CHROME, { p: [sx, y + 0.215, fz + 0.04], r: [PI, 0, 0], s: [1, 1, 1] });
    k.geo(rod([sx, y + 0.34, fz + 0.04], [sx, y + 0.4, fz + 0.075], 6e-3, 6e-3, 6), CHROME);
    k.geo(sphere(0.012, 8, 6), PINK, { p: [sx, y + 0.405, fz + 0.078] });
  }
  k.geo(rbox(W - 0.04, 0.02, 0.1, 5e-3), "metal.dark", { p: [x, y + 0.06, fz + 0.02] });
  k.geo(rbox(W - 0.06, 8e-3, 0.08, 4e-3), STEEL, { p: [x, y + 0.072, fz + 0.02] });
  return [x, y + 0.16, fz + 0.04];
}
function serveCounter(k, o) {
  const { x0, x1, z0, z1, fl } = o;
  const ct = fl + 0.92;
  const w = x1 - x0;
  const d = z1 - z0;
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  k.geo(rbox(w, 0.86, d - 0.04, 0.02), CREAM_WALL, { p: [cx, fl + 0.43, cz - 0.02] });
  k.geo(new BoxGeometry(w - 0.02, 0.1, 0.02), "metal.dark", { p: [cx, fl + 0.05, z1 - 0.04] });
  const panels = Math.max(2, Math.round(w / 0.62));
  const pw = w / panels;
  for (let i = 0; i < panels; i++) {
    const px = x0 + (i + 0.5) * pw;
    if (i === 1 && panels >= 4) {
      for (const sx of [-1, 1]) k.geo(new BoxGeometry(0.02, 0.68, 0.14), PINK, { p: [px + sx * (pw / 2 - 0.03), fl + 0.48, z1 + 0.05] });
      for (const y of [0.14, 0.47, 0.82]) k.geo(new BoxGeometry(pw - 0.04, 0.02, 0.14), PINK, { p: [px, fl + y, z1 + 0.05] });
      k.geo(new BoxGeometry(pw - 0.06, 0.66, 0.01), "metal.dark", { p: [px, fl + 0.48, z1 - 0.012] });
      for (let s = 0; s < 2; s++) {
        const sy = fl + (s ? 0.48 : 0.15);
        for (let c = 0; c < 3; c++) {
          const cxp = px - pw / 2 + 0.1 + c * 0.11;
          k.geo(lathe([[0.03, 0], [0.042, 0.24], [0.045, 0.25], [0, 0.25], [0, 0]], 10, 0), s ? c % 2 ? MINT : PINK : CREAM_WALL, { p: [cxp, sy, z1 + 0.05] });
          k.geo(new CylinderGeometry(0.046, 0.046, 0.015, 10), c % 2 ? PINK : MINT, { p: [cxp, sy + 0.22, z1 + 0.05] });
        }
        k.geo(rbox(0.16, s ? 0.12 : 0.2, 0.11, 8e-3), s ? CREAM_WALL : "cardboard", { p: [px + pw / 2 - 0.13, sy + (s ? 0.06 : 0.1), z1 + 0.05] });
      }
      continue;
    }
    if (i === panels - 2 && panels >= 4) {
      k.geo(rbox(pw - 0.04, 0.66, 0.025, 0.012), STEEL, { p: [px, fl + 0.48, z1 - 0.01] });
      k.geo(rod([px - pw / 2 + 0.08, fl + 0.72, z1 + 0.035], [px + pw / 2 - 0.08, fl + 0.72, z1 + 0.035], 0.01, 0.01, 6), CHROME);
      k.geo(rbox(0.09, 0.035, 8e-3, 4e-3), "glow.screen", { p: [px + pw / 2 - 0.1, fl + 0.6, z1 + 6e-3] });
      k.geo(new BoxGeometry(pw - 0.06, 0.012, 4e-3), "metal.dark", { p: [px, fl + 0.18, z1 + 4e-3] });
      continue;
    }
    k.geo(rbox(pw - 0.04, 0.66, 0.02, 0.012), MINT, { p: [px, fl + 0.48, z1 - 0.015] });
    k.geo(rbox(0.2, 0.022, 0.03, 0.01), STEEL, { p: [px, fl + 0.74, z1 + 5e-3] });
  }
  const cols = 3;
  const tubs = [];
  const sp = 0.235;
  const wx0 = o.tubX0;
  const wellW = cols * sp + 0.06;
  const wcx = wx0 + wellW / 2 - 0.03;
  const wl = wcx - wellW / 2;
  const wr = wcx + wellW / 2;
  k.geo(rbox(wl - x0 + 0.01, 0.04, d + 0.03, 0.012), STEEL, { p: [(x0 - 0.01 + wl) / 2, ct - 0.02, cz] });
  k.geo(rbox(x1 + 0.01 - wr, 0.04, d + 0.03, 0.012), STEEL, { p: [(wr + x1 + 0.01) / 2, ct - 0.02, cz] });
  for (const dz of [-(d + 0.03) / 2 + 0.03, (d + 0.03) / 2 - 0.03]) k.geo(new BoxGeometry(wellW, 0.04, 0.06), STEEL, { p: [wcx, ct - 0.02, cz + dz] });
  k.geo(new BoxGeometry(w, 0.03, 0.012), PINK, { p: [cx, ct - 0.065, z1 + 5e-3] });
  k.geo(new BoxGeometry(wellW - 0.02, 0.012, d - 0.12), "metal.dark", { p: [wcx, ct - 0.17, cz] });
  for (const dz of [-(d - 0.1) / 2, (d - 0.1) / 2]) k.geo(rbox(wellW, 0.05, 0.04, 0.01), STEEL, { p: [wcx, ct + 5e-3, cz + dz] });
  for (const dx of [-wellW / 2, wellW / 2]) k.geo(rbox(0.04, 0.05, d - 0.06, 0.01), STEEL, { p: [wcx + dx, ct + 5e-3, cz] });
  k.geo(new BoxGeometry(wellW, 0.24, 8e-3), "glass.clear", { p: [wcx, ct + 0.14, z0 + 0.04], r: [-0.25, 0, 0] });
  let f = 0;
  for (const rz of [cz - 0.125, cz + 0.125]) {
    for (let i = 0; i < cols; i++) {
      const x = wx0 + sp / 2 + i * sp;
      const fl6 = FLAVOURS[f % FLAVOURS.length];
      k.geo(new CylinderGeometry(0.1, 0.098, 0.1, 18, 1, true), "paper.white", { p: [x, ct - 0.04, rz] });
      k.geo(lathe([[0.1, 0], [0.104, 4e-3], [0.1, 0.012], [0.096, 8e-3]], 18, 0), "paper.white", { p: [x, ct + 0, rz] });
      k.geo(new CylinderGeometry(0.1015, 0.1005, 0.022, 18, 1, true), colorMat(FLAVOUR_RGB[fl6], "satin"), { p: [x, ct - 0.022, rz] });
      k.geo(tubTop(0.097, fl6, f * 7 + 1), "vc.satin", { p: [x, ct - 8e-3, rz] });
      tubs.push([x, ct + 0, rz]);
      f++;
    }
  }
  const dipX = wx0 + wellW + 0.14;
  k.geo(lathe([[0.05, 0], [0.065, 0.1], [0.07, 0.11], [0.06, 0.11], [0.055, 0.012], [0, 0.012]], 14), STEEL, { p: [dipX, ct, z1 - 0.16] });
  k.geo(cyl(0.058, 4e-3, 14), "glass.clear", { p: [dipX, ct + 0.085, z1 - 0.16] });
  k.asset("iceCreamScoop", { p: [dipX, ct + 0.02, z1 - 0.16], rx: 0.35, ry: 0.4 });
  const scoop = [dipX, ct + 0.14, z1 - 0.16];
  const work = [dipX + 0.05, ct, cz - 0.04];
  const cdx = dipX + 0.42;
  const cdz = z0 + 0.14;
  k.geo(rbox(0.3, 0.05, 0.14, 0.01), STEEL, { p: [cdx, ct + 0.025, cdz] });
  k.geo(rbox(0.3, 0.32, 0.02, 0.01), STEEL, { p: [cdx, ct + 0.2, cdz - 0.06] });
  for (let t = 0; t < 3; t++) {
    const tx = cdx - 0.09 + t * 0.09;
    k.geo(new CylinderGeometry(0.038, 0.038, 0.36, 12, 1, true), "glass.clear", { p: [tx, ct + 0.23, cdz + 0.01] });
    k.geo(cyl(0.041, 0.012, 12), CHROME, { p: [tx, ct + 0.41, cdz + 0.01] });
    for (let c = 0; c < 9; c++) k.geo(lathe([[4e-3, 0], [0.032, 0.105], [0.034, 0.115], [0, 0.115]], 8, 40), "food.waffle", { p: [tx, ct + 0.06 + c * 0.032, cdz + 0.01] });
  }
  const cones = [cdx, ct + 0.06, cdz + 0.06];
  const tpx = cdx + 0.36;
  k.geo(rbox(0.36, 0.03, 0.2, 0.01), STEEL, { p: [tpx, ct + 0.015, z1 - 0.18] });
  const top = [16230600, 13146722, 4860440, 13771322];
  for (let i = 0; i < 4; i++) {
    const g = new BoxGeometry(0.075, 0.03, 0.16, 3, 1, 5);
    sprinkle(g, top[i], i);
    k.geo(rbox(0.082, 0.05, 0.17, 6e-3), STEEL, { p: [tpx - 0.135 + i * 0.09, ct + 0.04, z1 - 0.18] });
    k.geo(g, "vc.satin", { p: [tpx - 0.135 + i * 0.09, ct + 0.06, z1 - 0.18] });
  }
  for (const [i, bx] of [tpx - 0.08, tpx + 0.06].entries()) {
    k.geo(lathe([[0.03, 0], [0.032, 0.14], [0.018, 0.19], [0.012, 0.2], [0, 0.2]], 10), i ? "food.cherry" : "food.chocolate", { p: [bx, ct, z0 + 0.12] });
    k.geo(lathe([[0.012, 0], [0.012, 0.03], [3e-3, 0.07], [0, 0.07]], 8), CREAM_WALL, { p: [bx, ct + 0.2, z0 + 0.12] });
  }
  k.geo(rbox(0.12, 0.08, 0.1, 0.01), STEEL, { p: [dipX + 0.18, ct + 0.04, z0 + 0.14] });
  k.asset("iceCreamCone", { p: [dipX + 0.18, ct + 0.04, z0 + 0.14] }, { variant: "waffle", state: { scoops: 2 } });
  const softServe = softServeMachine(k, x1 - 0.3, ct, z1 - 0.3);
  const tillX = x0 + 0.3;
  let till = [tillX, ct + 0.25, cz + 0.06];
  const reg = k.asset("cashRegister", { p: [tillX, ct, cz + 0.06], s: 0.65 }, { variant: "retro" });
  if (reg) {
    reg.updateMatrixWorld(true);
    const bb = new Box3().setFromObject(reg);
    reg.position.y += ct - bb.min.y;
    till = [tillX, ct + (bb.max.y - bb.min.y) * 0.8, cz + 0.06];
  }
  k.geo(rbox(0.14, 0.12, 0.1, 0.01), CHROME, { p: [tillX, ct + 0.06, z0 + 0.1] });
  k.geo(new BoxGeometry(0.12, 0.012, 0.08), CREAM_WALL, { p: [tillX, ct + 0.125, z0 + 0.1] });
  return { work, tubs, cones, scoop, till, softServe };
}
function stringLights(k, a, b, sag, n) {
  const pts = catenary(a, b, sag, 16);
  k.geo(sweep(pts, 4e-3, { seg: 16, radial: 4 }), "plastic.dark");
  const looks = [colorMat(16767392, "glow"), colorMat(16751810, "glow"), colorMat(11071704, "glow")];
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t) - 0.03, a[2] + (b[2] - a[2]) * t];
    k.geo(sphere(0.022, 6, 4).scale(1, 1.25, 1), looks[i % 3], { p });
  }
}
function conePoster(k, p, ry) {
  const b = k.b.at({ p, r: [0, ry, 0] });
  b.add(rbox(0.5, 0.66, 0.012, 4e-3), PINK, { p: [0, 0, -6e-3] });
  b.add(new BoxGeometry(0.46, 0.62, 4e-3), colorMat(16775146, "matte"), { p: [0, 0, 2e-3] });
  b.add(extrude(roundShape([[0, -0.26], [0.1, 0.02], [-0.1, 0.02]], 0.012, 2), 4e-3), "food.waffle", { p: [0, 0, 4e-3] });
  b.add(cyl(0.11, 4e-3, 18).rotateX(PI / 2), PINK, { p: [0, 0.1, 7e-3] });
  b.add(cyl(0.09, 4e-3, 18).rotateX(PI / 2), MINT, { p: [0, 0.22, 0.01] });
  b.add(cyl(0.025, 4e-3, 10).rotateX(PI / 2), "food.cherry", { p: [0.01, 0.31, 0.013] });
}
function hillRing(k, r, h, c0, c1, seed) {
  const n = 64;
  const pos = [];
  const col = [];
  const idx = [];
  const rgb = (c) => [(c >> 16 & 255) / 255, (c >> 8 & 255) / 255, (c & 255) / 255];
  const lo = rgb(c0);
  const hi = rgb(c1);
  for (let i = 0; i <= n; i++) {
    const a = i / n * PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const hh = h * (0.35 + 0.65 * noise3(ca * 2.5 + 7, seed, sa * 2.5 + 7, seed)) + h * 0.3 * noise3(ca * 7 + 3, seed + 1, sa * 7 + 3, seed);
    pos.push(ca * r, -1, sa * r, ca * (r + hh * 0.6), hh, sa * (r + hh * 0.6));
    col.push(...lo, ...hi);
    if (i < n) {
      const v = i * 2;
      idx.push(v, v + 2, v + 1, v + 1, v + 2, v + 3);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  k.bgGeo(g, "vc.matte");
}
function sprinkle(g, base, seed) {
  const p = g.getAttribute("position");
  const col = new Float32Array(p.count * 3);
  const r = (base >> 16 & 255) / 255;
  const gg = (base >> 8 & 255) / 255;
  const b = (base & 255) / 255;
  const confetti = [[1, 0.85, 0.3], [0.5, 0.8, 1], [0.6, 0.95, 0.6], [1, 1, 1]];
  for (let i = 0; i < p.count; i++) {
    const n = noise3(p.getX(i) * 60, p.getY(i) * 60, p.getZ(i) * 60, seed);
    const c = seed === 0 && n > 0.62 ? confetti[i % 4] : [r * (0.85 + n * 0.3), gg * (0.85 + n * 0.3), b * (0.85 + n * 0.3)];
    col.set(c, i * 3);
    if (p.getY(i) > 0) p.setY(i, p.getY(i) + (n - 0.5) * 0.01);
  }
  g.setAttribute("color", new BufferAttribute(col, 3));
  g.computeVertexNormals();
}
function pathRibbon(k, curve, width, y) {
  const n = 80;
  const pos = [];
  const col = [];
  const idx = [];
  const p = new Vector3();
  const t = new Vector3();
  for (let i = 0; i <= n; i++) {
    curve.getPointAt(i / n, p);
    curve.getTangentAt(i / n, t);
    const l = Math.hypot(t.x, t.z) || 1;
    const sx = -t.z / l;
    const sz = t.x / l;
    for (const s of [-1, -0.8, 0.8, 1]) {
      const x = p.x + sx * s * width * 0.5;
      const z = p.z + sz * s * width * 0.5;
      pos.push(x, y + (Math.abs(s) > 0.9 ? -0.01 : 0), z);
      const v = 0.92 + 0.08 * noise3(x * 3, 0, z * 3, 4);
      if (Math.abs(s) > 0.9) col.push(0.6 * v, 0.62 * v, 0.42 * v);
      else col.push(0.86 * v, 0.76 * v, 0.6 * v);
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
  k.bgGeo(g, "vc.matte");
}
function awning(k, cx, y, z, w, depth, slope, struts = true) {
  const a = PI / 2 - slope;
  k.geo(rbox(w + 0.08, 0.06, 0.06, 0.02), PINK, { p: [cx, y + 0.02, z - 0.02] });
  cloth(k.b.at({ p: [cx, y, z], r: [a, PI, 0] }), { w, h: depth, look: "paint.white", look2: PINK, stripes: 9, res: [18, 3] });
  const edgeZ = z - depth * Math.sin(a);
  const edgeY = y - depth * Math.cos(a);
  cloth(k.b.at({ p: [cx, edgeY + 5e-3, edgeZ], r: [0, PI, 0] }), { w, h: 0.14, look: "paint.white", look2: PINK, stripes: 9, scallops: 9, res: [36, 2] });
  if (struts) for (const sx of [-1, 1]) k.geo(rod([cx + sx * (w / 2 - 0.02), y - 0.45, z], [cx + sx * (w / 2 - 0.02), edgeY, edgeZ], 0.012, 0.012, 6), CHROME);
  return { edgeZ, edgeY };
}
function truck(k, T) {
  const { X0, X1, Z0, Z1, FL, RB, WX0, WX1, WY0, WY1 } = T;
  const L = X1 - X0;
  const cx = (X0 + X1) / 2;
  const t = 0.06;
  const yb = FL - 0.08;
  const RT = RB + 0.14;
  k.geo(new BoxGeometry(L + 1.6, 0.16, 1.3), "metal.dark", { p: [cx + 0.8, yb - 0.08, 0] });
  k.geo(new BoxGeometry(L, 0.08, Z1 - Z0), "metal.dark", { p: [cx, FL - 0.04, 0] });
  k.geo(tileFloor(L - 2 * t, Z1 - Z0 - 2 * t, { tile: 0.3, colors: [15986662, 3158588], grout: 10132122, gap: 3e-3, seed: 3 }), "vc.satin", { p: [cx, FL, 0] });
  const wall = (x0, x1, y0, y1, z, look = BODY) => k.geo(rbox(x1 - x0, y1 - y0, t, 0.015), look, { p: [(x0 + x1) / 2, (y0 + y1) / 2, z] });
  wall(X0, X1, yb, WY0, Z0 + t / 2);
  wall(X0, X1, WY1, RB, Z0 + t / 2);
  wall(X0, WX0, WY0, WY1, Z0 + t / 2);
  wall(WX1, X1, WY0, WY1, Z0 + t / 2);
  wall(X0, X1, yb, RB, Z1 - t / 2);
  k.geo(rbox(t, RB - yb, Z1 - Z0, 0.015), BODY, { p: [X0 + t / 2, (yb + RB) / 2, 0] });
  k.geo(rbox(t, RB - yb, Z1 - Z0, 0.015), BODY, { p: [X1 - t / 2, (yb + RB) / 2, 0] });
  k.geo(rbox(L + 0.06, 0.14, Z1 - Z0 + 0.06, 0.06), BODY, { p: [cx, RB + 0.07, 0] });
  k.geo(new PlaneGeometry(L - 2 * t, Z1 - Z0 - 2 * t).rotateX(PI / 2), "paint.white", { p: [cx, RB - 5e-3, 0] });
  k.geo(rbox(L - 0.6, 0.025, 0.12, 0.01), "glow.warm", { p: [cx, RB - 0.015, 0.15] });
  const iz1 = Z1 - t - 2e-3;
  k.geo(new BoxGeometry(L - 2 * t, 0.04, 5e-3), PINK, { p: [cx, FL + 1.1, iz1] });
  k.geo(new BoxGeometry(5e-3, 0.04, Z1 - Z0 - 2 * t), PINK, { p: [X0 + t + 2e-3, FL + 1.1, 0] });
  k.geo(new BoxGeometry(8e-3, RB - FL - 0.1, 0.012), "metal.dark", { p: [X0 + t + 4e-3, (FL + RB) / 2, 0] });
  for (const sz of [-1, 1]) {
    k.geo(rbox(0.012, 0.42, 0.55, 0.02), SKYGLOW, { p: [X0 + t / 2, FL + 1.55, sz * 0.48] });
    k.geo(rbox(0.04, 0.03, 0.14, 0.01), CHROME, { p: [X0 + t + 0.02, FL + 1, sz * 0.1] });
  }
  k.geo(rbox(0.012, 0.5, 0.9, 0.02), TINT, { p: [X1 - t / 2, FL + 1.6, 0.2] });
  const wy = (WY0 + WY1) / 2;
  const wz = Z0 - 2e-3;
  k.geo(sweep([[WX0, WY0, wz], [WX0, WY1, wz], [WX1, WY1, wz], [WX1, WY0, wz]], 0.025, { closed: true, curve: "linear", seg: 40, radial: 6 }), CHROME);
  k.geo(rbox(WX1 - WX0 + 0.24, 0.05, 0.36, 0.015), PINK, { p: [(WX0 + WX1) / 2, WY0 - 0.02, Z0 - 0.17] });
  k.geo(rbox(WX1 - WX0 + 0.25, 0.06, 0.025, 0.01), CHROME, { p: [(WX0 + WX1) / 2, WY0 - 0.02, Z0 - 0.35] });
  for (const x of [WX0 + 0.1, WX1 - 0.1]) k.geo(rod([x, WY0 - 0.32, Z0 - 0.01], [x, WY0 - 0.05, Z0 - 0.32], 0.013, 0.013, 6), CHROME);
  k.geo(new BoxGeometry(0.5, WY1 - WY0 - 0.06, 0.01), "glass.clear", { p: [WX0 + 0.27, wy, Z0 + t + 0.01] });
  k.geo(new BoxGeometry(0.02, WY1 - WY0 - 0.04, 0.02), CHROME, { p: [WX0 + 0.53, wy, Z0 + t + 0.012] });
  for (const [z, sgn] of [[Z0 - 3e-3, -1], [Z1 + 3e-3, 1]]) {
    k.geo(new BoxGeometry(L + 0.01, 0.13, 6e-3), PINK, { p: [cx, WY0 - 0.2, z] });
    k.geo(new BoxGeometry(L + 0.01, 0.2, 6e-3), MINT, { p: [cx, yb + 0.1, z] });
    k.geo(new BoxGeometry(L + 0.01, 0.1, 6e-3), MINT, { p: [cx, RB - 0.05, z] });
    for (let i = 0; i < 13; i++) {
      const x = X0 + 0.2 + i * ((L - 0.4) / 12);
      if (sgn < 0 && x > WX0 - 0.15 && x < WX1 + 0.15) continue;
      k.geo(cyl(0.045, 6e-3, 12).rotateX(PI / 2), i % 2 ? PINK : MINT, { p: [x, yb + 0.33, z + sgn * 2e-3] });
    }
  }
  const decal = (x, z, sgn, s) => {
    const ry = sgn > 0 ? 0 : PI;
    const zz = z + sgn * 6e-3;
    k.geo(extrude(roundShape([[0, 0], [0.18 * s, 0.46 * s], [-0.18 * s, 0.46 * s]], 0.02 * s, 2), 6e-3), "food.waffle", { p: [x, FL + 0.7, zz], r: [0, ry, 0] });
    k.geo(cyl(0.17 * s, 6e-3, 20).rotateX(PI / 2), PINK, { p: [x, FL + 0.7 + 0.54 * s, zz + sgn * 3e-3] });
    k.geo(cyl(0.14 * s, 6e-3, 20).rotateX(PI / 2), MINT, { p: [x, FL + 0.7 + 0.72 * s, zz + sgn * 6e-3] });
    k.geo(cyl(0.04 * s, 6e-3, 10).rotateX(PI / 2), "food.cherry", { p: [x, FL + 0.7 + 0.86 * s, zz + sgn * 9e-3] });
  };
  decal(X0 + 0.8, Z1, 1, 1.25);
  decal(X1 - 0.35, Z0, -1, 0.75);
  labelPlate(k.b.at({ p: [cx + 0.5, FL + 1.55, Z1 + 0.01] }), { w: 2.2, h: 0.5, text: "ICE CREAM", bg: 16774372, fg: 14697850, plate: MINT });
  labelPlate(k.b.at({ p: [X1 - 0.35, WY1 - 0.1, Z0 - 0.01], r: [0, PI, 0] }), { w: 0.62, h: 0.7, text: "MENU\ncone  2\ncup  2\nsundae  4\nshake  3", bg: 2829107, fg: 16777215, plate: PINK, border: true });
  for (const sz of [-1, 1]) k.geo(rbox(0.04, 0.14, 0.22, 0.03), "glow.bad", { p: [X0 - 0.01, yb + 0.25, sz * 0.88] });
  for (const sz of [-1, 1]) {
    k.geo(rbox(0.012, 0.42, 0.55, 0.02), TINT, { p: [X0 - 4e-3, FL + 1.55, sz * 0.48] });
    k.geo(rbox(0.03, 0.03, 0.14, 0.01), CHROME, { p: [X0 - 0.015, FL + 1, sz * 0.12] });
  }
  k.geo(new BoxGeometry(8e-3, RB - yb - 0.1, 0.012), "metal.dark", { p: [X0 - 4e-3, (yb + RB) / 2, 0] });
  k.geo(new BoxGeometry(6e-3, 0.13, Z1 - Z0 + 0.01), PINK, { p: [X0 - 4e-3, WY0 - 0.2, 0] });
  k.geo(new BoxGeometry(6e-3, 0.2, Z1 - Z0 + 0.01), MINT, { p: [X0 - 4e-3, yb + 0.1, 0] });
  k.geo(rbox(0.2, 0.18, Z1 - Z0 + 0.06, 0.06), CHROME, { p: [X0 - 0.08, yb + 0.02, 0] });
  for (const x of [cx - 1, cx + 0.6]) k.geo(rod([x, RT, 0], [x, RT + 0.3, 0], 0.025, 0.025, 8), CHROME);
  k.geo(rbox(2, 0.56, 0.08, 0.03), PINK, { p: [cx - 0.2, RT + 0.55, 0] });
  labelPlate(k.b.at({ p: [cx - 0.2, RT + 0.55, -0.045], r: [0, PI, 0] }), { w: 1.86, h: 0.44, text: "ICE CREAM", bg: 16774372, fg: 14697850, plate: false });
  labelPlate(k.b.at({ p: [cx - 0.2, RT + 0.55, 0.045] }), { w: 1.86, h: 0.44, text: "ICE CREAM", bg: 16774372, fg: 14697850, plate: false });
  const cs = k.b.at({ p: [X1 - 0.45, RT, 0], s: 1.5 });
  cs.add(cyl(0.12, 0.08, 14), PINK);
  cs.add(lathe([[0, 0], [0.16, 0.42], [0.17, 0.44], [0, 0.44]], 16, 40), "food.waffle", { p: [0, 0.06, 0] });
  cs.add(sphere(0.17, 16, 12), PINK, { p: [0, 0.58, 0] });
  cs.add(sphere(0.135, 14, 10), MINT, { p: [0, 0.78, 0] });
  cs.add(sphere(0.03, 8, 6), "food.cherry", { p: [0, 0.93, 0] });
  const c0 = X1;
  const c1 = X1 + 1.8;
  const prof = roundShape([[c0 - 0.02, yb], [c1, yb], [c1, yb + 0.85], [c0 + 1.15, yb + 1.02], [c0 + 0.62, RB - 0.05], [c0 - 0.02, RB - 0.05]], [0.04, 0.12, 0.22, 0.08, 0.14, 0.04], 4);
  k.geo(extrude(prof, Z1 - Z0 - 0.1, { bevel: 0.03, bevelSegs: 2 }), BODY);
  const ws = [c0 + 1.15, yb + 1.02, 0];
  const wt = [c0 + 0.62, RB - 0.05, 0];
  const len = Math.hypot(wt[0] - ws[0], wt[1] - ws[1]);
  const ang = Math.atan2(wt[1] - ws[1], wt[0] - ws[0]);
  k.geo(new BoxGeometry(len * 0.86, 0.02, Z1 - Z0 - 0.3), TINT, { p: [(ws[0] + wt[0]) / 2 + 0.025, (ws[1] + wt[1]) / 2 + 0.02, 0], r: [0, 0, ang] });
  for (const sz of [-1, 1]) {
    const win = roundShape([[c0 + 0.1, yb + 1.05], [c0 + 1, yb + 1.05], [c0 + 0.62, RB - 0.15], [c0 + 0.1, RB - 0.15]], 0.04, 2);
    k.geo(extrude(win, 0.01, { bevel: 3e-3, bevelSegs: 1 }), TINT, { p: [0, 0, sz * ((Z1 - Z0) / 2 - 0.02)] });
    k.geo(new BoxGeometry(L + 1.8, 0.13, 6e-3), PINK, { p: [cx + 0.9, WY0 - 0.2, sz * ((Z1 - Z0) / 2 - 0.03 + 3e-3)] });
    k.geo(cyl(0.11, 0.04, 16).rotateZ(PI / 2), "glow.warm", { p: [c1 + 0.01, yb + 0.6, sz * 0.72] });
    k.geo(rod([c0 + 0.9, yb + 1.1, sz * 1.03], [c0 + 0.9, yb + 1.15, sz * 1.18], 0.012, 0.012, 6), "plastic.dark");
    k.geo(rbox(0.12, 0.22, 0.05, 0.02), "plastic.dark", { p: [c0 + 0.9, yb + 1.15, sz * 1.21] });
  }
  k.geo(rbox(0.04, 0.3, 0.9, 0.02), CHROME, { p: [c1 + 0.01, yb + 0.48, 0] });
  for (let i = 0; i < 4; i++) k.geo(new BoxGeometry(0.02, 0.02, 0.84), "metal.dark", { p: [c1 + 0.035, yb + 0.38 + i * 0.07, 0] });
  k.geo(rbox(0.2, 0.18, Z1 - Z0 + 0.06, 0.06), CHROME, { p: [c1 + 0.06, yb + 0.02, 0] });
  for (const x of [X0 + 0.95, c0 + 1.15]) {
    for (const sz of [-1, 1]) {
      const z = sz * ((Z1 - Z0) / 2 - 0.1);
      k.geo(cyl(0.52, 0.02, 22).rotateX(PI / 2), "plastic.dark", { p: [x, 0.42, sz * ((Z1 - Z0) / 2 + 6e-3)] });
      k.geo(cyl(0.42, 0.28, 22).rotateX(PI / 2), "rubber.black", { p: [x, 0.42, z] });
      k.geo(cyl(0.22, 0.29, 16).rotateX(PI / 2), CHROME, { p: [x, 0.42, z] });
      k.geo(cyl(0.07, 0.3, 10).rotateX(PI / 2), "metal.dark", { p: [x, 0.42, z] });
    }
  }
  k.geo(rbox(0.3, 0.04, 0.8, 0.01), STEEL, { p: [X0 - 0.2, 0.32, 0] });
}
const iceCreamTruck = {
  iceCreamTruck: {
    desc: "Pastel ice cream truck parked at a sunny park: walk-in serving box with a striped awning over the window, dipping well of ice cream tubs, cone dispenser, toppings, soft-serve machine and till; kids queue on the sidewalk, park lawn with path, trees, benches, balloons and bunting",
    tags: ["ice cream", "ice cream truck", "food truck", "gelato", "dessert", "vendor", "summer", "park", "kids", "shop", "outdoor"],
    theme: "casual",
    size: [30, 30],
    spots: {
      player: "inside the truck behind the serving counter (truck floor, 0.4 m up)",
      work: "clear serving spot on the counter top between the tubs and the cone dispenser",
      customer: "first customer (a child on a little step) at the serving window, facing the truck",
      queue: "four kids lined up behind the customer along -Z (sidewalk onto the lawn)",
      ui: "hanging flavour menu board inside, left of the serving window over the till",
      window: "outside serving ledge of the window (hand the cone over here)",
      tubs: "ice cream tub surface points in the dipping well (list)",
      cones: "bottom of the cone dispenser (take a cone here)",
      scoop: "scoop handle in the dipper well",
      till: "cash register display (left end of the serving counter)",
      softServe: "soft-serve machine spout (right end of the serving counter)",
      bench: "park bench seat for kids who got their ice cream"
    },
    build(k) {
      if (k.mr) {
        const X0 = -1.45;
        const X1 = 1.6;
        const s2 = serveCounter(k, { x0: X0, x1: X1, z0: -0.35, z1: 0.25, fl: 0, tubX0: -0.85 });
        for (const x of [X0 - 0.04, X1 + 0.04]) {
          k.geo(rod([x, 0, -0.33], [x, 2.3, -0.33], 0.02, 0.02, 8), CHROME);
          k.geo(cyl(0.07, 0.02, 12), STEEL, { p: [x, 0.01, -0.33] });
        }
        k.geo(rod([X0 - 0.04, 2.3, -0.33], [X1 + 0.04, 2.3, -0.33], 0.018, 0.018, 8), CHROME);
        const aw2 = awning(k, (X0 + X1) / 2, 2.32, -0.33, X1 - X0 + 0.08, 0.5, 0.45, false);
        k.asset("bunting", { p: [(X0 + X1) / 2, aw2.edgeY - 0.4, aw2.edgeZ - 0.02], ry: PI }, { variant: "flags", params: { len: X1 - X0, sag: 0.14 } });
        labelPlate(k.b.at({ p: [s2.till[0], 0.55, -0.355], r: [0, PI, 0] }), { w: 0.5, h: 0.36, text: "ICE CREAM\ncone 2  cup 2", bg: 16774372, fg: 14697850, plate: PINK });
        k.spot("work", s2.work);
        k.spotList("tubs", s2.tubs);
        k.spot("cones", s2.cones);
        k.spot("scoop", s2.scoop);
        k.spot("till", s2.till);
        k.spot("softServe", s2.softServe);
        k.spot("player", [s2.work[0], 0, 1.05], PI);
        k.spot("window", [s2.work[0], 0.93, -0.42]);
        const cust2 = [s2.work[0] + 0.05, 0, -0.85];
        k.spot("customer", cust2, 0);
        const queue2 = [[s2.work[0] - 0.05, 0, -1.55], [s2.work[0] + 0.1, 0, -2.2]];
        k.spotList("queue", queue2);
        bakeAsset(k, "childCustomer", { p: cust2, ry: 0, s: 1.12 }, { variant: "casual", seed: 31, slots: { top: 15888796 }, state: { pose: "point", expression: "delighted" } });
        bakeAsset(k, "childCustomer", { p: queue2[0], ry: 0.15, s: 0.95 }, { variant: "party", seed: 12, slots: { top: 4168672 }, state: { pose: "wave", expression: "happy" } });
        bakeAsset(k, "childCustomer", { p: queue2[1], ry: -0.2, s: 1.05 }, { variant: "casual", seed: 47, slots: { top: 16368188 }, state: { pose: "idle", expression: "happy" } });
        k.spot("ui", [s2.till[0], 1.55, 0.05]);
        k.spot("bench", [X1 + 0.6, 0.45, -1]);
        k.hemi(16774376, 9075304, 1);
        k.sun(16773340, 1.6, [0.4, 1, 0.6], { span: 3.5 });
        return;
      }
      const FL = 0.4;
      const T = { X0: -2.4, X1: 1.5, Z0: -1.1, Z1: 1.1, FL, RB: FL + 2.1, WX0: -1.55, WX1: 0.95, WY0: FL + 0.96, WY1: FL + 1.9 };
      truck(k, T);
      const counterZ0 = T.Z0 + 0.06;
      const s = serveCounter(k, { x0: T.X0 + 0.06, x1: T.X1 - 0.06, z0: counterZ0, z1: counterZ0 + 0.62, fl: FL, tubX0: -1.3 });
      const ct = FL + 0.92;
      k.spot("work", s.work);
      k.spotList("tubs", s.tubs);
      k.spot("cones", s.cones);
      k.spot("scoop", s.scoop);
      k.spot("till", s.till);
      k.spot("softServe", s.softServe);
      k.spot("player", [s.work[0], FL, 0.05], PI);
      k.spot("window", [s.work[0], T.WY0 + 0.01, T.Z0 - 0.2]);
      k.solid([T.X1 - T.X0, FL, T.Z1 - T.Z0], [(T.X0 + T.X1) / 2, FL / 2, 0]);
      k.solid([T.X1 - T.X0, ct, 0.68], [(T.X0 + T.X1) / 2, ct / 2, T.Z0 + 0.34]);
      k.solid([T.X1 - T.X0, 2.7, 0.06], [(T.X0 + T.X1) / 2, 1.35, T.Z1 - 0.03]);
      k.solid([0.06, 2.7, T.Z1 - T.Z0], [T.X0 + 0.03, 1.35, 0]);
      k.solid([1.9, 2.5, T.Z1 - T.Z0], [T.X1 + 0.9, 1.25, 0]);
      k.solid([T.X1 - T.X0, 1.2, 0.06], [(T.X0 + T.X1) / 2, T.RB - 0.6, T.Z0 + 0.03], false);
      const bz = T.Z1 - 0.06 - 0.25;
      k.geo(rbox(2.4, 0.86, 0.5, 0.02), CREAM_WALL, { p: [-0.75, FL + 0.43, bz] });
      k.geo(rbox(2.4, 0.04, 0.52, 0.01), STEEL, { p: [-0.75, FL + 0.88, bz] });
      k.geo(new BoxGeometry(2.36, 0.08, 0.012), MINT, { p: [-0.75, FL + 0.6, bz - 0.255] });
      for (const x of [-1.6, -1.05]) k.geo(new BoxGeometry(0.52, 0.01, 0.44), "glass.clear", { p: [x, FL + 0.905, bz] });
      k.geo(rbox(0.5, 0.3, 0.36, 0.01), "cardboard", { p: [-0.25, FL + 1.05, bz + 0.02], r: [0, 0.12, 0] });
      k.geo(rbox(0.36, 0.22, 0.3, 0.01), "cardboard", { p: [-0.22, FL + 1.31, bz + 0.03], r: [0, -0.1, 0] });
      k.geo(new BoxGeometry(0.22, 0.08, 5e-3), PINK, { p: [-0.25, FL + 1.06, bz - 0.163], r: [0, 0.12, 0] });
      for (let i = 0; i < 7; i++) k.geo(lathe([[0.03, 0], [0.045, 0.1], [0.047, 0.105], [0, 0.105]], 10, 0), i % 2 ? CREAM_WALL : PINK, { p: [0.2, FL + 0.9 + i * 0.018, bz - 0.05] });
      k.geo(rbox(0.66, 1.6, 0.45, 0.03), CREAM_WALL, { p: [0.95, FL + 0.8, bz + 0.03] });
      k.geo(rbox(0.56, 1.2, 0.02, 0.02), SKYGLOW, { p: [0.95, FL + 0.9, bz - 0.2] });
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) k.geo(cyl(0.03, 0.11, 8), [PINK, MINT, "food.cherry", "food.waffle"][(r + c) % 4], { p: [0.78 + c * 0.11, FL + 0.48 + r * 0.38, bz - 0.22] });
      k.geo(rbox(0.56, 0.16, 0.025, 0.02), PINK, { p: [0.95, FL + 1.5, bz - 0.21] });
      k.geo(rbox(1.5, 0.03, 0.22, 0.01), PINK, { p: [-1.2, FL + 1.75, T.Z1 - 0.17] });
      for (let i = 0; i < 6; i++) {
        k.geo(cyl(0.05, 0.14, 10), "glass.clear", { p: [-1.85 + i * 0.25, FL + 1.835, T.Z1 - 0.17] });
        k.geo(cyl(0.045, 0.1, 10), [PINK, "food.chocolate", MINT, "food.waffle", "food.cherry", CREAM_WALL][i], { p: [-1.85 + i * 0.25, FL + 1.82, T.Z1 - 0.17] });
        k.geo(cyl(0.052, 0.025, 10), CHROME, { p: [-1.85 + i * 0.25, FL + 1.915, T.Z1 - 0.17] });
      }
      const ui = [-1.9, FL + 1.6, -0.6];
      for (const dx of [-0.3, 0.3]) k.geo(rod([ui[0] + dx, ui[1] + 0.25, ui[2] - 0.01], [ui[0] + dx, T.RB, ui[2] - 0.01], 4e-3, 4e-3, 4), CHROME);
      labelPlate(k.b.at({ p: ui }), {
        w: 0.72,
        h: 0.5,
        text: "FLAVOURS\nvanilla   chocolate\nstrawberry   mint\npistachio   mango\n1 scoop 2  .  2 scoops 3",
        bg: 2829107,
        fg: 16774372,
        plate: PINK,
        border: true
      });
      k.spot("ui", [ui[0], ui[1], ui[2] + 0.01]);
      labelPlate(k.b.at({ p: [T.X1 - 0.065, FL + 1.75, -0.45], r: [0, -PI / 2, 0] }), { w: 0.42, h: 0.52, text: "SPRINKLES\n+ 50c\n\nSAUCE\n+ 50c", bg: 16638956, fg: 2829107, plate: PINK });
      conePoster(k, [T.X1 - 0.07, FL + 1.72, 0.2], -PI / 2);
      stringLights(k, [T.X1 - 0.08, T.RB - 0.08, -0.95], [T.X1 - 0.08, T.RB - 0.08, 0.95], 0.12, 9);
      stringLights(k, [T.X0 + 0.1, T.RB - 0.06, T.Z0 + 0.1], [T.X1 - 0.1, T.RB - 0.06, T.Z0 + 0.1], 0.1, 16);
      k.lamp([s.work[0], T.RB - 0.45, 0], 16769724, 4, 6, 1.4);
      k.lamp([s.work[0], T.WY1 - 0.1, T.Z0 - 0.45], 16764822, 3, 4, 1.6);
      const S = Math.max(k.w, k.d);
      const flatZ = -4.2;
      k.backdrop("skyDome", { p: [0, 0, 0] }, { variant: "day" });
      k.terrain({
        size: S + 30,
        res: 40,
        palette: "grass",
        edgeDip: 0.5,
        seed: k.seed + 5,
        height: (x, z) => {
          const roll = 0.55 * noise3(x * 0.08, 0, z * 0.08, k.seed + 1) + 0.35 * noise3(x * 0.2, 1, z * 0.2, k.seed + 2) - 0.45;
          const far = Math.min(1, Math.max(0, (flatZ - 4 - z) / 6)) + Math.min(1, Math.max(0, (z - 9) / 6)) + Math.min(1, Math.max(0, (Math.abs(x) - 13) / 6));
          return -0.03 + Math.max(0, roll) * Math.min(1, far) * 1.4;
        }
      });
      hillRing(k, 62, 9, 7314002, 10273402, k.seed + 21);
      hillRing(k, 74, 15, 8363936, 11125960, k.seed + 22);
      const RW = S + 30;
      k.bgGeo(new BoxGeometry(RW, 0.02, 7.6), colorMat(4869461, "matte"), { p: [0, -5e-3, 2.2] });
      for (let x = -RW / 2 + 1; x < RW / 2; x += 3) k.bgGeo(new BoxGeometry(1.5, 4e-3, 0.12), "paint.white", { p: [x, 7e-3, 2.2] });
      k.bgGeo(new BoxGeometry(RW, 4e-3, 0.1), colorMat(15913034, "matte"), { p: [0, 7e-3, -1.35] });
      for (const z of [-1.62, 6.02]) k.bgGeo(rbox(RW, 0.12, 0.16, 0.02), "stone.light", { p: [0, 0.03, z] });
      const swZ = -2.5;
      k.bgGeo(new BoxGeometry(RW, 0.02, 1.6), colorMat(13814976, "matte"), { p: [0, 0, swZ] });
      k.bgGeo(tileFloor(26, 1.6, { tile: 0.4, colors: [14209734, 13485752, 14736336], grout: 10196362, gap: 6e-3, seed: 11 }), "vc.satin", { p: [0, 0.012, swZ] });
      k.bgGeo(new BoxGeometry(RW, 0.05, 0.1), "stone.light", { p: [0, 0.012, swZ - 0.85] });
      k.bgGeo(new BoxGeometry(RW, 0.03, 1.8), colorMat(13814976, "matte"), { p: [0, 0, 7] });
      const ctrl = [[-3.6, 0, -3.3], [-3.6, 0, -6.5], [-1.2, 0, -9.5], [3.5, 0, -12], [4.5, 0, -16], [1.5, 0, -21]];
      const curve = new CatmullRomCurve3(ctrl.map((p) => new Vector3(p[0], 0, p[2])));
      const nearPath = (x, z, r) => {
        for (let i = 0; i <= 40; i++) {
          const p = curve.getPointAt(i / 40);
          if (Math.hypot(p.x - x, p.z - z) < r) return true;
        }
        return false;
      };
      pathRibbon(k, curve, 1.6, 0.03);
      const wx = s.work[0];
      const stepH = 0.3;
      k.geo(rbox(0.55, stepH, 0.42, 0.03), PINK, { p: [wx, 0.012 + stepH / 2, -1.95] });
      k.geo(rbox(0.57, 0.025, 0.44, 0.01), MINT, { p: [wx, 0.012 + stepH + 0.012, -1.95] });
      const cust = [wx, 0.012 + stepH + 0.025, -1.95];
      k.spot("customer", cust, 0);
      const queue = [[wx - 0.42, 0.012, -2.7], [wx - 0.2, 0.012, -3.35], [wx - 0.6, 0.012, -4], [wx - 0.36, 0.012, -4.65]];
      k.spotList("queue", queue);
      bakeAsset(k, "childCustomer", { p: cust, ry: 0, s: 1.05 }, { variant: "casual", seed: 31, slots: { top: 15888796 }, state: { pose: "point", expression: "delighted" } }, 0.02);
      const kids = [
        { seed: 12, v: "party", top: 4168672, s: 0.92, pose: "wave", ex: "happy" },
        { seed: 47, v: "casual", top: 16368188, s: 1.08, pose: "idle", ex: "happy" },
        { seed: 5, v: "party", top: 7327594, s: 0.85, pose: "cheer", ex: "delighted" },
        { seed: 63, v: "casual", top: 10514656, s: 1, pose: "idle", ex: "surprised" }
      ];
      const nKids = Math.min(4, k.n(4, 2));
      queue.slice(0, nKids).forEach((q, i) => {
        const kd = kids[i];
        bakeAsset(k, "childCustomer", { p: q, ry: k.yawTo(q, [wx, 0, T.Z0]) + (i % 2 ? 0.2 : -0.15), s: kd.s }, { variant: kd.v, seed: kd.seed, slots: { top: kd.top }, state: { pose: kd.pose, expression: kd.ex } }, 0.02);
      });
      bakeAsset(k, "customer", { p: [wx + 0.85, 0.012, -2.95], ry: -0.4 }, { variant: "adult", seed: k.seed * 7 + 2, state: { pose: "idle", expression: "happy" } }, 0.02);
      const aw = awning(k, (T.WX0 + T.WX1) / 2, T.RB - 0.12, T.Z0 - 0.01, T.WX1 - T.WX0 + 0.5, 0.95, 0.35);
      k.asset("bunting", { p: [(T.WX0 + T.WX1) / 2, aw.edgeY - 0.47, aw.edgeZ - 0.02], ry: PI }, { variant: "flags", params: { len: T.WX1 - T.WX0 + 0.45, sag: 0.18 } });
      for (const [i, c] of ["red", "blue"].entries()) k.asset("partyBalloon", { p: [T.WX1 + 0.3 + i * 0.06, 1.25 + i * 0.12, T.Z0 - 0.42 - i % 2 * 0.05], ry: i }, { variant: c });
      k.geo(rod([T.WX1 + 0.3, 1.25, T.Z0 - 0.42], [T.WX1 + 0.22, T.WY0 - 0.02, T.Z0 - 0.3], 4e-3, 4e-3, 4), "paint.white");
      k.asset("signboard", { p: [-2.6, 0.012, -2.45], ry: PI - 0.25 }, { variant: "aFrame", params: { text: "ICE\nCREAM\ncones 2" } });
      k.asset("streetLamp", { p: [4.8, 0.012, -3.05] }, { variant: "park", state: { lit: false } });
      const shrubA = colorMat(5212730, "matte");
      const shrubB = colorMat(6989382, "matte");
      for (let x = -13; x <= 13; x += 2.3) {
        if (Math.abs(x) < 5.5 || !k.chance(0.8)) continue;
        const bx = x + k.range(-0.3, 0.3);
        const bz2 = -3.95 + k.range(-0.15, 0.15);
        const sc = 0.55 + k.rnd() * 0.3;
        k.geo(sphere(0.62 * sc, 8, 6), shrubA, { p: [bx, 0.42 * sc, bz2], s: [1.25, 0.85, 1] });
        k.geo(sphere(0.45 * sc, 7, 5), shrubB, { p: [bx + 0.45 * sc, 0.35 * sc, bz2 + 0.12], s: [1, 0.9, 1] });
        k.geo(sphere(0.4 * sc, 7, 5), shrubB, { p: [bx - 0.5 * sc, 0.3 * sc, bz2 - 0.1], s: [1, 0.85, 1] });
      }
      const tables = [{ p: k.onGround(2, -5.3), ry: 0.25 }];
      if (k.density > 0.6) tables.push({ p: k.onGround(4.6, -6.9), ry: -0.45 });
      k.instances("table", tables, { variant: "picnic" });
      const b1 = k.onGround(-4.9, -5.3);
      const b2 = k.onGround(-0.4, -10.6);
      k.instances("bench", [{ p: b1, ry: PI / 2 }, { p: b2, ry: -0.6 }], { variant: "plain" });
      k.spot("bench", [b1[0], b1[1] + 0.45, b1[2]]);
      const nearTrees = [[-6.2, -6.9, "round", 1.15], [6.6, -8.4, "cherry", 1.05]];
      for (const [x, z, v, sc] of nearTrees) k.instances("tree", [{ p: [x, k.surfaceAt(x, z) - 0.05, z], ry: x, s: sc }], { variant: v, seed: 4 });
      const leafA = colorMat(6265406, "matte");
      const leafB = colorMat(8368202, "matte");
      const farTree = (x, z, sc) => {
        const y = k.surfaceAt(x, z);
        k.bgGeo(cyl(0.12 * sc, 1.6 * sc, 6), "bark", { p: [x, y + 0.8 * sc, z] });
        k.bgGeo(sphere(1.25 * sc, 8, 6), k.chance(0.5) ? leafA : leafB, { p: [x, y + 2.3 * sc, z], s: [1, 1.15, 1] });
        k.bgGeo(sphere(0.85 * sc, 6, 5), leafB, { p: [x + 0.55 * sc, y + 1.9 * sc, z + 0.3 * sc] });
      };
      let placed = 0;
      for (let tries = 0; placed < k.n(22) && tries < 600; tries++) {
        const x = k.range(-S / 2 - 6, S / 2 + 6);
        const z = k.range(-S / 2 - 8, -10);
        if (nearPath(x, z, 2.2) || z > -13 && Math.abs(x) < 8) continue;
        farTree(x, z, 0.9 + k.rnd() * 0.6);
        placed++;
      }
      for (let x = -S / 2 - 4; x <= S / 2 + 4; x += k.range(3.5, 5)) farTree(x, 9.4 + k.range(-0.4, 0.8), 0.9 + k.rnd() * 0.4);
      k.bgGeo(rbox(RW, 0.9, 0.8, 0.25), leafA, { p: [0, 0.45, 8.3] });
      const speck = [colorMat(16774880, "matte"), colorMat(16368188, "matte")];
      for (let i = 0; i < k.n(90); i++) {
        const x = k.range(-14, 14);
        const z = k.range(-15, -3.8);
        if (nearPath(x, z, 1.1)) continue;
        k.bgGeo(sphere(0.035, 4, 3), speck[i % 2], { p: [x, k.surfaceAt(x, z) + 0.06, z] });
      }
      k.env({ sky: 9422064, horizon: 14478325, ground: 8034906, background: 12377330, fog: { color: 14084338, near: 30, far: 110 }, ibl: 0.8 });
      k.hemi(15135487, 11773572, 0.95);
      k.sun(16773336, 2.4, [0.5, 0.75, 0.55], { span: 16 });
    }
  }
};
export {
  iceCreamTruck
};
