/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, PlaneGeometry, Shape } from "@iwsdk/core";
import { noise3, paint, rbox, rod, starShape, tube } from "../core.js";
import { catenary, ellipsoid, extrude, sphere, torus } from "../geo.js";
import { colorMat, doubleSided, shaderSafeName } from "../look.js";
import { cloth } from "../parts/cloth.js";
import { labelPlate } from "../parts/controls.js";
const bulbLook = () => colorMat(16767351, "glow");
function atlas(p) {
  const orig = p.add.bind(p);
  const cache = /* @__PURE__ */ new Map();
  p.add = (geo, m, t) => {
    if (m.map || m.transparent || m.emissive.getHex() !== 0 || m.normalMap || m.alphaMap || m.opacity < 1) return orig(geo, m, t);
    const key = `${m.roughness.toFixed(2)}|${m.metalness.toFixed(2)}|${m.side}|${m.flatShading ? 1 : 0}`;
    let vm = cache.get(key);
    if (!vm) {
      vm = m.clone();
      vm.color.set(16777215);
      vm.vertexColors = true;
      vm.name = shaderSafeName(`carnival_atlas_${key}`);
      cache.set(key, vm);
    }
    const cnt = geo.getAttribute("position").count;
    const old = m.vertexColors ? geo.getAttribute("color") : void 0;
    const col = new Float32Array(cnt * 3);
    for (let i = 0; i < cnt; i++) {
      col[i * 3] = m.color.r * (old ? old.getX(i) : 1);
      col[i * 3 + 1] = m.color.g * (old ? old.getY(i) : 1);
      col[i * 3 + 2] = m.color.b * (old ? old.getZ(i) : 1);
    }
    geo.setAttribute("color", new BufferAttribute(col, 3));
    return orig(geo, vm, t);
  };
}
function stripedPole(k, x, z, y0, h, r, a, b, bands = 8) {
  const seg = h / bands;
  for (let i = 0; i < bands; i++) k.geo(new CylinderGeometry(r, r, seg, 10), i % 2 ? b : a, { p: [x, y0 + seg * (i + 0.5), z] });
}
function bulbs(b, pts, r = 0.032, seg = 4) {
  const look = bulbLook();
  for (const p of pts) b.add(sphere(r, seg, Math.max(2, seg - 2)), look, { p });
}
function plush(b, look, s = 1, face = true) {
  b.add(ellipsoid(0.075 * s, 0.085 * s, 0.065 * s, 6, 3), look, { p: [0, 0.08 * s, 0] });
  b.add(sphere(0.06 * s, 6, 4), look, { p: [0, 0.2 * s, 0.01 * s] });
  for (const e of [-1, 1]) b.add(sphere(0.024 * s, 4, 2), look, { p: [e * 0.045 * s, 0.255 * s, 0] });
  if (!face) return;
  b.add(sphere(0.025 * s, 4, 2), "fabric.light", { p: [0, 0.19 * s, 0.06 * s] });
  for (const e of [-1, 1]) b.add(new BoxGeometry(0.012 * s, 0.012 * s, 6e-3), "ink", { p: [e * 0.022 * s, 0.215 * s, 0.062 * s] });
}
const PLUSH = ["fabric.primary", "fabric.secondary", "fabric.accent", "foliage.flower", "fabric.light", 12159704];
function pennants(k, a, b, sag, n, looks) {
  const pts = catenary(a, b, sag, n * 2);
  k.bgGeo(tube(pts, 6e-3, pts.length * 2, 4), "rubber.black");
  for (let i = 0; i < n; i++) {
    const p0 = pts[i * 2];
    const p1 = pts[i * 2 + 2];
    const pm = pts[i * 2 + 1];
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array([...p0, ...p1, pm[0], pm[1] - 0.32, pm[2]]), 3));
    g.computeVertexNormals();
    k.bgGeo(g, doubleSided(looks[i % looks.length]));
  }
}
function festoon(k, a, b, sag, n) {
  const pts = catenary(a, b, sag, n);
  k.bgGeo(tube(pts, 7e-3, n * 2, 4), "rubber.black");
  bulbs(
    k.bg,
    pts.slice(1, -1).map((p) => [p[0], p[1] - 0.06, p[2]]),
    0.045,
    4
  );
}
function walkway(k, x0, x1, z0, z1) {
  const w = x1 - x0;
  const d = z1 - z0;
  const g = new PlaneGeometry(w, d, Math.round(w * 2), Math.round(d * 2)).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0.012, (z0 + z1) / 2);
  const pos = g.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    const edge = Math.min(pos.getX(i) - x0, x1 - pos.getX(i), pos.getZ(i) - z0, z1 - pos.getZ(i));
    if (edge < 0.05) pos.setY(i, -0.03);
  }
  paint(g, (x, _y, z) => {
    const n = noise3(x * 0.6, 0, z * 0.6, 11);
    const f = noise3(x * 3.1, 2, z * 3.1, 12);
    const r = 0.6 + n * 0.14 + (f > 0.68 ? 0.1 : 0);
    return new Color(Math.min(1, r * 0.95), r * 0.74, r * 0.5);
  });
  k.bgGeo(g, "vc.matte");
}
function ferrisWheel(k, c, R, ry) {
  const b = k.bg.at({ p: c, r: [0, ry, 0] });
  const hub = R + 1.6;
  const white = "paint.white";
  for (const z of [-0.55, 0.55]) {
    b.add(torus(R, 0.09, 5, 48), white, { p: [0, hub, z] });
    b.add(torus(R * 0.62, 0.05, 4, 32), "paint.accent", { p: [0, hub, z] });
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * Math.PI * 2;
      b.add(rod([0, hub, z], [Math.cos(a) * R, hub + Math.sin(a) * R, z], 0.035, 0.035, 5), white);
    }
    for (const s of [-1, 1]) b.add(rod([s * R * 0.55, 0, z * 2.4], [0, hub, z * 1.1], 0.16, 0.12, 6), "paint.primary");
  }
  b.add(new CylinderGeometry(0.35, 0.35, 1.6, 12).rotateX(Math.PI / 2), "metal.dark", { p: [0, hub, 0] });
  const gl = ["paint.primary", "paint.secondary", "paint.accent"];
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2 + 0.13;
    const x = Math.cos(a) * R;
    const y = hub + Math.sin(a) * R;
    b.add(rod([x, y, 0], [x, y - 0.6, 0], 0.03, 0.03, 4), "metal.dark");
    b.add(rbox(1, 0.75, 0.9, 0.12), gl[i % 3], { p: [x, y - 0.95, 0] });
    b.add(new CylinderGeometry(0.05, 0.62, 0.3, 6), white, { p: [x, y - 0.45, 0] });
  }
  const look = bulbLook();
  for (const z of [-0.62, 0.62])
    for (let i = 0; i < 40; i++) {
      const a = i / 40 * Math.PI * 2;
      b.add(sphere(0.11, 4, 3), look, { p: [Math.cos(a) * R, hub + Math.sin(a) * R, z] });
    }
  b.add(sphere(0.45, 10, 8), colorMat(16738954, "glow"), { p: [0, hub, 0.85] });
}
function bakedAsset(k, id, pl, opts = {}, bg = false) {
  const a = k.asset(id, pl, opts);
  if (!a) return;
  a.updateMatrixWorld(true);
  const drop = [];
  a.traverse((o) => {
    const m = o;
    if (!m.isMesh) return;
    let vis = m.name !== "hit";
    for (let p = m; p; p = p.parent) if (!p.visible) vis = false;
    const mat = m.material;
    if (!vis) {
      drop.push(m);
      return;
    }
    if (Array.isArray(m.material) || mat.map || mat.transparent || m.userData.label) return;
    if (bg) k.bgGeo(m.geometry.clone().applyMatrix4(m.matrixWorld), mat);
    else k.geo(m.geometry.clone().applyMatrix4(m.matrixWorld), mat);
    drop.push(m);
  });
  for (const m of drop) m.removeFromParent();
}
function rotY(p, q, ry) {
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  return [p[0] + q[0] * c + q[2] * s, p[1] + q[1], p[2] - q[0] * s + q[2] * c];
}
function ticketKiosk(k, p, ry) {
  const b = k.b.at({ p, r: [0, ry, 0] });
  const W = 1.6;
  const D = 1.4;
  const H = 2.2;
  b.add(rbox(W, H, D, 0.03), "paint.white", { p: [0, H / 2, 0] });
  for (let i = 0; i < 5; i++) b.add(new BoxGeometry(0.14, H - 0.3, 0.01), "paint.primary", { p: [-W / 2 + 0.2 + i * 0.3, H / 2, D / 2 + 5e-3] });
  b.add(rbox(1, 0.7, 0.04, 0.01), "paint.dark", { p: [0, 1.45, D / 2 + 0.02] });
  b.add(rbox(0.9, 0.6, 0.02, 5e-3), colorMat(16770984, "glow"), { p: [0, 1.45, D / 2 + 0.035] });
  b.add(rbox(1.2, 0.05, 0.3, 0.01), "wood.mid", { p: [0, 1.08, D / 2 + 0.13] });
  b.add(rbox(W + 0.1, 0.12, D + 0.1, 0.02), "paint.accent", { p: [0, H + 0.06, 0] });
  b.add(new CylinderGeometry(0.02, (W + 0.2) * 0.72, 0.9, 4, 1).rotateY(Math.PI / 4), "paint.primary", { p: [0, H + 0.57, 0] });
  b.add(sphere(0.09, 10, 8), "metal.gold", { p: [0, H + 1.05, 0] });
  labelPlate(b.at({ p: [0, H - 0.25, D / 2 + 0.03] }), { w: 1.3, h: 0.32, text: "TICKETS", bg: 16765498, fg: 9049104, plate: "paint.dark" });
  const bl = [];
  for (let i = 0; i < 9; i++) bl.push([-W / 2 + 0.1 + i * (W - 0.2) / 8, H + 0.06, D / 2 + 0.07]);
  bulbs(b, bl, 0.03);
  return rotY(p, [0, 1.11, D / 2 + 0.13], ry);
}
function simpleBooth(k, x, front, facing, main, sign) {
  const W = 2.5;
  const D = 1.6;
  const CH = 1.05;
  const H = 2.4;
  const ry = facing === 1 ? 0 : Math.PI;
  const b = k.b.at({ p: [x, 0, front - facing * (D / 2)], r: [0, ry, 0] });
  const white = "paint.white";
  const trim = "paint.accent";
  b.add(new BoxGeometry(W, CH, 0.08), main, { p: [0, CH / 2, D / 2 - 0.04] });
  for (let i = 1; i < 9; i += 2) b.add(new BoxGeometry(W / 9 - 0.012, CH - 0.24, 0.012), white, { p: [-W / 2 + (i + 0.5) * W / 9, CH / 2 + 0.02, D / 2 + 4e-3] });
  b.add(new BoxGeometry(W + 0.02, 0.1, 0.1), trim, { p: [0, 0.05, D / 2 - 0.03] });
  b.add(new BoxGeometry(W + 0.1, 0.05, 0.5), "wood.light", { p: [0, CH + 0.025, D / 2 - 0.2] });
  for (const s of [-1, 1]) {
    b.add(new BoxGeometry(0.06, H, D), main, { p: [s * (W / 2 - 0.03), H / 2, 0] });
    for (let i = 0; i < 3; i++) b.add(new BoxGeometry(0.012, H - 0.4, 0.16), white, { p: [s * (W / 2 + 2e-3), H / 2, -D / 2 + 0.3 + i * 0.5] });
    for (let i = 0; i < 6; i++) b.add(new CylinderGeometry(0.045, 0.045, (H - CH) / 6, 8), i % 2 ? main : white, { p: [s * (W / 2 - 0.08), CH + (H - CH) / 6 * (i + 0.5), D / 2 - 0.08] });
  }
  b.add(new BoxGeometry(W, H, 0.06), "fabric.light", { p: [0, H / 2, -D / 2 + 0.03] });
  b.add(new BoxGeometry(W + 0.12, 0.07, D + 0.08), main, { p: [0, H + 0.035, 0] });
  for (let j = 0; j < 2; j++) {
    const y = 1.35 + j * 0.45;
    b.add(new BoxGeometry(W - 0.25, 0.035, 0.26), "wood.light", { p: [0, y, -D / 2 + 0.19] });
    for (let i = 0; i < 4; i++) plush(b.at({ p: [-0.84 + i * 0.56, y + 0.018, -D / 2 + 0.2], r: [0, (k.rnd() - 0.5) * 0.5, 0] }), PLUSH[(i + j * 3 + Math.round(Math.abs(x))) % PLUSH.length], 1.2 + k.rnd() * 0.3, false);
  }
  const run = 0.5;
  const drop = 0.22;
  const tilt = -(Math.PI / 2 - Math.atan2(drop, run));
  const awn = main === "paint.primary" ? "fabric.primary" : main;
  cloth(b.at({ p: [0, H - 0.02, D / 2 + 0.05], r: [tilt, 0, 0] }), { w: W + 0.12, h: Math.hypot(run, drop), look: awn, look2: "fabric.light", stripes: 8, res: [24, 2] });
  cloth(b.at({ p: [0, H - 0.02 - drop, D / 2 + 0.05 + run] }), { w: W + 0.12, h: 0.18, look: awn, look2: "fabric.light", stripes: 8, scallops: 8, scallopDepth: 0.06, res: [40, 2], trim });
  b.add(new BoxGeometry(W + 0.2, 0.5, 0.07), main, { p: [0, H + 0.32, D / 2 - 0.05] });
  b.add(new BoxGeometry(W + 0.28, 0.58, 0.03), trim, { p: [0, H + 0.32, D / 2 - 0.1] });
  labelPlate(b.at({ p: [0, H + 0.32, D / 2 - 0.01] }), { w: W - 0.3, h: 0.32, text: sign, bg: 16314068, fg: 2759444, plate: false });
  const bl = [];
  for (let i = 0; i < 12; i++) {
    const u = -W / 2 - 0.05 + i * (W + 0.1) / 11;
    bl.push([u, H + 0.6, D / 2 - 0.02], [u, H + 0.04, D / 2 - 0.02]);
  }
  bulbs(b, bl, 0.03);
  k.solid([W, CH, D], [x, CH / 2, front - facing * (D / 2)]);
  return [x, CH + 0.05, front - facing * 0.2];
}
function hills(k, r0, r1, hMin, hMax, base, top, seg, seed) {
  const pos = [];
  const col = [];
  const cb = new Color(base);
  const ctop = new Color(top);
  const ring = (i) => {
    const a = i / seg * Math.PI * 2;
    const h = hMin + (hMax - hMin) * (0.55 * noise3(Math.cos(a) * 2, Math.sin(a) * 2, seed, seed) + 0.45 * noise3(Math.cos(a) * 5, Math.sin(a) * 5, seed + 3, seed));
    return [
      [Math.cos(a) * r0, -1, Math.sin(a) * r0],
      [Math.cos(a) * r1, h, Math.sin(a) * r1]
    ];
  };
  for (let i = 0; i < seg; i++) {
    const [a0, a1] = ring(i);
    const [b0, b1] = ring(i + 1);
    for (const p of [a0, a1, b0, b0, a1, b1]) {
      pos.push(...p);
      const c = cb.clone().lerp(ctop, Math.min(1, Math.max(0, p[1] / hMax)) * 0.75);
      col.push(c.r, c.g, c.b);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  g.computeVertexNormals();
  k.bgGeo(g, "vc.flat");
}
function canStall(k, p) {
  const b = k.b.at({ p });
  const W = 0.95;
  b.add(rbox(W, 1.05, 0.5, 0.015), "paint.white", { p: [0, 0.525, 0] });
  for (let i = 0; i < 4; i++) b.add(new BoxGeometry(0.11, 0.85, 0.01), "paint.primary", { p: [-W / 2 + 0.15 + i * 0.22, 0.52, 0.255] });
  b.add(rbox(W + 0.06, 0.05, 0.56, 0.01), "wood.light", { p: [0, 1.075, 0] });
  for (const s of [-1, 1]) stripedPole(k, p[0] + s * (W / 2 - 0.03), p[2] - 0.22, 1.1, 1, 0.03, "paint.white", "paint.primary", 6);
  b.add(rbox(W, 0.75, 0.03, 0.01), "paint.dark", { p: [0, 1.5, -0.24] });
  b.add(rbox(W - 0.08, 0.67, 0.01, 4e-3), colorMat(3825598, "matte"), { p: [0, 1.5, -0.22] });
  labelPlate(b.at({ p: [0, 2, -0.21] }), { w: W - 0.05, h: 0.2, text: "KNOCK EM DOWN", bg: 16765498, fg: 9049104, plate: "paint.dark" });
  const looks = ["metal.steel", colorMat(14169132, "metal"), colorMat(3043280, "metal")];
  let n = 0;
  for (let row = 0; row < 3; row++)
    for (let c = 0; c < 3 - row; c++) {
      const x = (c - (2 - row) / 2) * 0.115;
      const y = 1.1 + row * 0.165;
      b.add(new CylinderGeometry(0.05, 0.05, 0.16, 12), looks[n++ % looks.length], { p: [x, y + 0.08, -0.05] });
      b.add(new CylinderGeometry(0.051, 0.051, 0.02, 12), "paint.white", { p: [x, y + 0.08, -0.05] });
    }
  return [p[0], 1.1, p[2] - 0.05];
}
function heroBooth(k, o) {
  const { W, zf, depth, H, game } = o;
  const CH = 1;
  const CD = 0.5;
  const zb = zf - depth;
  const main = "paint.primary";
  const white = "paint.white";
  const trim = "paint.accent";
  k.geo(rbox(W, CH, 0.08, 0.015), main, { p: [0, CH / 2, zf - 0.04] });
  const ns = 11;
  for (let i = 1; i < ns; i += 2) k.geo(new BoxGeometry(W / ns - 0.012, CH - 0.26, 0.012), white, { p: [-W / 2 + (i + 0.5) * W / ns, CH / 2 + 0.02, zf + 4e-3] });
  k.geo(rbox(W + 0.02, 0.1, 0.1, 0.015), trim, { p: [0, 0.05, zf - 0.03] });
  k.geo(rbox(W, 0.05, 0.02, 6e-3), trim, { p: [0, CH - 0.07, zf + 8e-3] });
  k.geo(rbox(W + 0.1, 0.06, CD + 0.08, 0.015), "wood.light", { p: [0, CH + 0.03, zf - CD / 2 + 0.03] });
  k.geo(rbox(W - 0.1, CH, 0.04, 0.01), "wood.dark", { p: [0, CH / 2, zf - CD] });
  k.solid([W, CH + 0.06, CD], [0, (CH + 0.06) / 2, zf - CD / 2]);
  const deckD = zf - CD - zb;
  for (let i = 0; (i + 1) * 0.15 <= deckD + 0.01; i++) k.geo(new BoxGeometry(W - 0.1, 0.06, 0.14), i % 3 === 1 ? "wood.light" : "wood.mid", { p: [0, 0.07, zf - CD - 0.075 - i * 0.15] });
  k.geo(rbox(W - 0.1, 0.05, deckD, 0.01), "wood.dark", { p: [0, 0.02, zf - CD - deckD / 2] });
  for (const s of [-1, 1]) {
    const x = s * (W / 2 + 0.03);
    k.geo(rbox(0.06, H, depth, 0.012), main, { p: [x, H / 2, zf - depth / 2] });
    for (let i = 0; i < 6; i++) k.geo(new BoxGeometry(0.012, H - 0.4, 0.18), white, { p: [x + s * 0.032, H / 2, zf - 0.35 - i * ((depth - 0.7) / 5)] });
    k.geo(new BoxGeometry(0.012, 0.12, depth), trim, { p: [x + s * 0.034, 0.1, zf - depth / 2] });
    k.solid([0.08, H, depth], [x, H / 2, zf - depth / 2]);
    const lz = zf - CD - (depth - CD) / 2;
    const ld = depth - CD - 0.1;
    k.geo(rbox(0.02, H - 0.1, ld), colorMat(16248018, "matte"), { p: [s * (W / 2 - 0.012), H / 2, lz] });
    const nst = Math.floor(ld / 0.22);
    for (let i = 0; i < nst; i++) k.geo(new BoxGeometry(4e-3, H - 0.2, 0.07), colorMat(15317158, "matte"), { p: [s * (W / 2 - 0.024), H / 2, lz - ld / 2 + 0.11 + i * (ld - 0.22) / Math.max(1, nst - 1)] });
    for (const y of [0.95, H - 0.14]) k.geo(rbox(0.03, 0.07, ld, 8e-3), trim, { p: [s * (W / 2 - 0.03), y, lz] });
  }
  k.geo(rbox(W + 0.12, H, 0.04, 8e-3), colorMat(3100590, "satin"), { p: [0, H / 2, zb - 0.02] });
  k.geo(rbox(W + 0.12, H, 0.04, 8e-3), main, { p: [0, H / 2, zb - 0.06] });
  for (let i = 0; i < 6; i++) k.geo(new BoxGeometry(0.2, H - 0.4, 0.012), white, { p: [-W / 2 + 0.35 + i * ((W - 0.7) / 5), H / 2, zb - 0.085] });
  k.geo(new BoxGeometry(W + 0.12, 0.12, 0.012), trim, { p: [0, 0.1, zb - 0.088] });
  k.solid([W, H, 0.1], [0, H / 2, zb - 0.04]);
  const ns2 = 12;
  for (let i = 0; i < ns2; i++)
    k.geo(new PlaneGeometry((W + 0.12) / ns2, depth + 0.08).rotateX(Math.PI / 2), i % 2 ? "fabric.light" : "fabric.primary", { p: [-(W + 0.12) / 2 + (i + 0.5) * (W + 0.12) / ns2, H - 0.02, zf - depth / 2] });
  k.geo(rbox(W + 0.2, 0.14, 0.05, 0.01), trim, { p: [0, H + 0.03, zf + 0.02] });
  for (const s of [-1, 1]) k.geo(rbox(0.05, 0.14, depth + 0.08, 0.01), trim, { p: [s * (W / 2 + 0.08), H + 0.03, zf - depth / 2] });
  const aw = W + 0.1;
  if (k.mr) {
    cloth(k.b.at({ p: [0, H - 0.02, zf + 0.06] }), { w: aw, h: 0.24, look: "fabric.primary", look2: "fabric.light", stripes: 10, scallops: 10, scallopDepth: 0.07, res: [60, 3], trim });
  } else {
    const run = 0.55;
    const drop = 0.24;
    const tilt = -(Math.PI / 2 - Math.atan2(drop, run));
    cloth(k.b.at({ p: [0, H - 0.02, zf + 0.04], r: [tilt, 0, 0] }), { w: aw, h: Math.hypot(run, drop), look: "fabric.primary", look2: "fabric.light", stripes: 10, res: [40, 4] });
    cloth(k.b.at({ p: [0, H - 0.02 - drop, zf + 0.04 + run] }), { w: aw, h: 0.2, look: "fabric.primary", look2: "fabric.light", stripes: 10, scallops: 10, scallopDepth: 0.07, res: [60, 3], trim });
    for (const s of [-1, 1]) {
      const x = s * (aw / 2);
      const g = new BufferGeometry();
      g.setAttribute("position", new BufferAttribute(new Float32Array([x, H - 0.02, zf + 0.04, x, H - 0.02 - drop, zf + 0.04 + run, x, H - 0.2 - drop, zf + 0.04 + run, x, H - 0.02, zf + 0.04, x, H - 0.2 - drop, zf + 0.04 + run, x, H - 0.45, zf + 0.04]), 3));
      g.computeVertexNormals();
      k.geo(g, doubleSided("fabric.primary"));
      k.geo(rod([x, H - 0.45, zf + 0.04], [x, H - 0.2 - drop, zf + 0.04 + run], 6e-3, 6e-3, 4), trim);
    }
  }
  for (const s of [-1, 1]) stripedPole(k, s * (W / 2 - 0.06), zf - 0.06, CH + 0.06, H - CH - 0.08, 0.05, white, main, 9);
  const sw = W + 0.3;
  const shp = new Shape();
  shp.moveTo(-sw / 2, 0);
  shp.lineTo(sw / 2, 0);
  shp.lineTo(sw / 2, 0.5);
  for (let t = 1; t <= 20; t++) shp.lineTo(sw / 2 - t / 20 * sw, 0.5 + 0.32 * Math.sin(Math.PI * t / 20));
  shp.closePath();
  const sy = H + 0.08;
  const sz = zf - 0.03;
  k.geo(extrude(shp, 0.07, { bevel: 0.01 }), main, { p: [0, sy, sz] });
  k.geo(extrude(shp, 0.03, { bevel: 6e-3 }).scale(1.05, 1.12, 1), trim, { p: [0, sy - 0.03, sz - 0.035] });
  labelPlate(k.b.at({ p: [0, sy + 0.36, sz + 0.085] }), { w: Math.min(2.6, W - 0.3), h: 0.4, text: o.sign, bg: 16314068, fg: 11539994, plate: false });
  const bl = [];
  for (let t = 1; t < 18; t++) {
    const u = t / 18;
    bl.push([(sw / 2 - u * sw) * 0.94, sy + 0.5 + 0.32 * Math.sin(Math.PI * u) - 0.07, sz + 0.1]);
  }
  for (let t = 0; t < 13; t++) bl.push([-sw / 2 + 0.12 + t * (sw - 0.24) / 12, sy + 0.08, sz + 0.1]);
  for (const s of [-1, 1]) for (let t = 0; t < 7; t++) bl.push([s * (W / 2 - 0.06), CH + 0.25 + t * 0.22, zf]);
  bulbs(k.b, bl, 0.032);
  const prizes = [];
  const z0 = zf - CD - 0.3;
  const z1 = zb + 0.35;
  const nPer = Math.max(2, Math.round((z0 - z1) / 0.33));
  for (const s of [-1, 1]) {
    const x = s * (W / 2 - 0.17);
    for (let j = 0; j < 3; j++) {
      const y = 1.15 + j * 0.42;
      k.geo(rbox(0.3, 0.035, z0 - z1 + 0.3, 8e-3), "wood.light", { p: [x, y, (z0 + z1) / 2] });
      k.geo(rbox(0.3, 0.05, 0.02, 6e-3), trim, { p: [x, y - 0.03, z0 + 0.15] });
      for (let i = 0; i <= nPer; i++) {
        const z = z0 - i * (z0 - z1) / nPer;
        plush(k.b.at({ p: [x, y + 0.018, z], r: [0, -s * Math.PI / 2 + (k.rnd() - 0.5) * 0.5, 0] }), PLUSH[(i * 5 + j * 2 + (s > 0 ? 1 : 0)) % PLUSH.length], 1.05 + k.rnd() * 0.35);
        if (i % 2 === 0) prizes.push([x, y + 0.02, z]);
      }
    }
  }
  for (const s of k.mr ? [] : [-1, 1]) {
    const x = s * (W / 2 - 0.3);
    k.geo(rod([x, H, zf - 0.75], [x, H - 0.1, zf - 0.75], 6e-3, 6e-3, 4), "rubber.black");
    bakedAsset(k, "prizeAward", { p: [x, H - 0.95, zf - 0.75], ry: -s * 0.6 }, { variant: "giantPlush" });
  }
  let target = [0, 1.6, zb + 0.12];
  let targets = [0, 0.1, zb + 1.1];
  if (game === "balloons") {
    const bw = Math.min(W - 0.9, 2.6);
    k.geo(rbox(bw + 0.14, 1.66, 0.05, 0.012), "wood.mid", { p: [0, 1.62, zb + 0.03] });
    k.geo(rbox(bw, 1.52, 0.03, 6e-3), colorMat(13146722, "matte"), { p: [0, 1.62, zb + 0.06] });
    const looks = [15217198, 3051488, 16765498, 4177754, 11554776, 16747050].map((c) => colorMat(c, "gloss"));
    const cols = Math.round(bw / 0.24);
    for (let r = 0; r < 6; r++)
      for (let c = 0; c < cols; c++) {
        const x = -bw / 2 + 0.12 + c * ((bw - 0.24) / (cols - 1)) + (r % 2 ? 0.05 : -0.05);
        const y = 0.98 + r * 0.25;
        if (x > bw / 2 - 0.08 || x < -bw / 2 + 0.08) continue;
        const lk = looks[(c * 7 + r * 3) % looks.length];
        const sc = 0.9 + k.rnd() * 0.2;
        k.geo(ellipsoid(0.1 * sc, 0.12 * sc, 0.09 * sc, 7, 5), lk, { p: [x, y, zb + 0.16] });
        k.geo(new CylinderGeometry(0.012, 0.02, 0.03, 4, 1, true), lk, { p: [x, y - 0.13 * sc, zb + 0.15] });
      }
    target = [0, 1.62, zb + 0.16];
    targets = target;
  } else {
    k.geo(extrude(starShape(0.75, 0.32, 5), 0.03, { bevel: 5e-3 }), "paint.accent", { p: [0, 1.75, zb + 0.01] });
    for (const s of [-1, 1]) k.geo(extrude(starShape(0.28, 0.12, 5), 0.03, { bevel: 5e-3 }), "paint.white", { p: [s * 1, 2.15, zb + 0.01] });
    if (game === "rings") {
      k.geo(rbox(1.2, 0.4, 1.1, 0.02), "paint.dark", { p: [0, 0.3, zb + 1.2] });
      bakedAsset(k, "ringTossBottles", { p: [0, 0.5, zb + 1.2] });
      targets = [0, 1.15, zb + 1.2];
    } else if (game === "cans") {
      bakedAsset(k, "canPyramid", { p: [0, 0.1, zb + 0.6] }, { params: { count: 10 } });
      targets = [0, 1.22, zb + 0.6];
    } else if (game === "buckets") {
      const bp = [];
      [0.3, 0.6, 0.9].forEach((ty, i) => {
        const tz = zb + 0.5 + (2 - i) * 0.45;
        k.geo(rbox(W - 0.8, ty, 0.45, 0.02), i % 2 ? "paint.secondary" : "paint.white", { p: [0, ty / 2 + 0.1, tz] });
        for (let j = -1; j <= 1; j++) bp.push({ p: [j * 0.7 + i % 2 * 0.35 - 0.17, ty + 0.1, tz], ry: k.rnd() });
      });
      k.instances("bucket", bp, { variant: "plastic" });
      targets = [0, 0.75, zb + 0.95];
    }
    target = targets;
  }
  const ct = CH + 0.06;
  const cz = zf - 0.06;
  const tx = -0.2;
  k.geo(rbox(0.66, 0.035, 0.27, 8e-3), "wood.dark", { p: [tx, ct + 0.017, cz] });
  k.geo(rbox(0.6, 0.012, 0.21, 4e-3), colorMat(2779706, "cloth"), { p: [tx, ct + 0.036, cz] });
  const pb = k.b.at({ p: [0.42, ct, cz - 0.08], r: [-0.25, -0.2, 0] });
  pb.add(rbox(0.3, 0.21, 0.02, 6e-3), "wood.dark", { p: [0, 0.12, -0.012] });
  labelPlate(pb.at({ p: [0, 0.12, 1e-3] }), { w: 0.27, h: 0.18, text: game === "balloons" ? "3 DARTS $2" : game === "rings" ? "5 RINGS $2" : "3 THROWS $2", bg: 16765498, fg: 9049104, plate: false });
  const px = [-0.4, -0.3, -0.2, -0.1, 0].map((d) => d + tx + 0.2);
  if (game === "balloons") k.instances("dart", px.map((x, i) => ({ p: [x, ct + 0.06, cz + i % 2 * 0.04 - 0.02], rx: Math.PI / 2, ry: 0.12 * i - 0.2, s: 1.3 })), { variant: "carnival" });
  else if (game === "rings") k.instances("tossRing", [0, 1, 2, 3, 4].map((i) => ({ p: [tx, ct + 0.045 + i * 0.02, cz], ry: i, s: 1.15 })), { variant: "red" });
  else if (game === "cans") k.instances("ball", px.slice(0, 3).map((x) => ({ p: [x + 0.05, ct + 0.08, cz] })), { variant: "baseball" });
  else if (game === "buckets") k.instances("beanBag", px.slice(0, 3).map((x, i) => ({ p: [x + 0.05, ct + 0.04, cz], ry: i * 0.5 })), { variant: "primary" });
  bakedAsset(k, "popcornBox", { p: [W / 2 - 0.22, ct, cz - 0.1], ry: -0.3 });
  const vx = W / 2 - 0.55;
  {
    const cb = k.b.at({ p: [vx, ct, zf - CD + 0.18], r: [0, Math.PI - 0.25, 0] });
    const steel = colorMat(3111514, "metal");
    cb.add(rbox(0.28, 0.085, 0.2, 0.01), steel, { p: [0, 0.0425, 0] });
    cb.add(new BoxGeometry(0.26, 4e-3, 0.18), "rubber.black", { p: [0, 0.084, 0] });
    cb.add(rbox(0.28, 0.012, 0.2, 4e-3), steel, { p: [0, 0.085 + 0.095, -0.1 - 0.012], r: [-Math.PI / 2 - 0.25, 0, 0] });
    cb.add(new CylinderGeometry(4e-3, 4e-3, 0.2, 6).rotateZ(Math.PI / 2), "metal.steel", { p: [0, 0.088, -0.102] });
    for (let i = 0; i < 4; i++) cb.add(new CylinderGeometry(0.014, 0.014, 0.012 + i % 3 * 6e-3, 10), i % 2 ? "metal.brass" : "metal.steel", { p: [-0.09 + i * 0.045, 0.09, 0.05] });
    for (let i = 0; i < 3; i++) cb.add(new BoxGeometry(0.075, 6e-3 + i * 2e-3, 0.095), colorMat(9420666, "paper"), { p: [-0.075 + i * 0.075, 0.088, -0.035], r: [0, (i - 1) * 0.08, 0] });
    cb.add(new BoxGeometry(0.06, 0.012, 0.01), "metal.steel", { p: [0, 0.06, 0.103] });
  }
  const bx = W / 2 - 0.62;
  const bz = zf - 0.12;
  k.geo(new CylinderGeometry(0.055, 0.06, 0.018, 16), "wood.dark", { p: [bx, ct + 9e-3, bz] });
  k.geo(sphere(0.045, 14, 7).scale(1, 0.85, 1), "metal.gold", { p: [bx, ct + 0.022, bz] });
  k.geo(new CylinderGeometry(6e-3, 6e-3, 0.03, 6), "metal.gold", { p: [bx, ct + 0.07, bz] });
  k.geo(sphere(0.01, 8, 5), "metal.dark", { p: [bx, ct + 0.088, bz] });
  k.lamp([0, H - 0.35, zf - CD - 0.8], 16767392, 6, 6, 1.5);
  return { work: [tx, ct, cz], target, targets, prizes, vendor: [W / 2 - 0.5, 0.1, zf - CD - 0.5] };
}
const carnivalMidway = {
  carnivalMidway: {
    desc: "Carnival midway at golden hour: a hero game booth (striped counter, balloon target wall, prize shelves full of plush, marquee bulbs, arched sign) between more striped booths, a can knockdown stall and a high striker, ticket kiosk, festoon bulbs and pennant bunting over a sawdust walkway, Ferris wheel and big top behind",
    tags: ["carnival", "midway", "fair", "funfair", "booth", "prize", "plush", "balloon", "darts", "ring toss", "cans", "high striker", "bean bag", "water balloon", "outdoor"],
    theme: "carnival",
    size: [26, 18],
    spots: {
      player: "at the hero booth counter, on the walkway (0.7 m back)",
      work: "hero booth counter top (1.06 m): game pieces go here",
      customer: "another visitor at the counter, left of the player",
      queue: "visitors lining up along the walkway to the right",
      ui: "left of the hero booth opening, eye height",
      target: "centre of the hero booth target wall / target field (balloon board by default)",
      targets: "where targets go inside the hero booth (balloon wall centre, bottle field, can shelf, bucket tiers or the deck)",
      prizes: "prize shelf points on the hero booth side walls (list)",
      vendor: "booth attendant standing inside the hero booth",
      striker: "high striker strike pad",
      mallet: "where the high striker mallet leans",
      cans: "can knockdown stall shelf",
      rings: "ring toss bottle field (stall across the walkway)",
      buckets: "bean bag bucket toss area centre (ground)",
      lane: "open walkway in front of the booths for toss games (ground)",
      ticket: "ticket kiosk window ledge",
      booths: "counter tops of the other game booths (list)"
    },
    params: { game: "hero booth game: 'balloons' (default) | 'rings' | 'cans' | 'buckets' | 'none'", sign: "hero booth sign text" },
    build(k) {
      const game = k.param("game", "balloons");
      const signs = { balloons: "BALLOON POP", rings: "RING TOSS", cans: "KNOCK EM DOWN", buckets: "BEAN BAG TOSS", none: "WIN A PRIZE" };
      const sign = k.param("sign", signs[game] ?? "WIN A PRIZE");
      atlas(k.b.p);
      atlas(k.bg.p);
      if (k.mr) {
        const hero2 = heroBooth(k, { W: 2.6, zf: -0.5, depth: 2.2, H: 2.3, game, sign });
        k.spot("work", hero2.work);
        k.spot("target", hero2.target);
        k.spot("targets", hero2.targets);
        k.spotList("prizes", hero2.prizes);
        k.spot("vendor", hero2.vendor, 0);
        k.spot("player", [0, 0, 0.15], Math.PI);
        k.spot("customer", [-0.8, 0, 0.3], Math.PI);
        k.spotList("queue", k.line([1, 0, 0.5], [0.4, 0, 0.4], 3));
        k.spot("ui", [-1.6, 1.5, -0.3]);
        k.spot("striker", [1.8, 0.1, -0.2]);
        k.spot("mallet", [1.6, 0, 0]);
        k.spot("cans", [-0.6, 0.1, -1.8]);
        k.spot("rings", [0.6, 0.1, -1.8]);
        k.spot("buckets", [0, 0, 1.2]);
        k.spot("lane", [0, 0, 0.8]);
        k.spot("ticket", [1.5, 1, 0]);
        k.spotList("booths", [hero2.work]);
        k.hemi(16773340, 9071184, 1);
        k.sun(16770240, 1.6, [0.5, 1, 0.6], { span: 3 });
        return;
      }
      const S = Math.max(k.w, k.d);
      k.backdrop("skyDome", { p: [0, 0, 0] }, { variant: "sunset" });
      hills(k, 29, 37, 3, 7, 7313994, 12109722, 40, 1);
      hills(k, 44, 54, 7, 15, 8362634, 14076088, 48, 2);
      k.terrain({ size: S + 36, res: 30, amp: 0.7, palette: "grass", flatRadius: S * 0.55, edgeDip: 0.6, seed: k.seed + 5 });
      const zf = -0.9;
      const zr = 5.6;
      walkway(k, -k.w / 2, k.w / 2, zf - 0.6, zr + 0.6);
      const hero = heroBooth(k, { W: 3.6, zf, depth: 3.5, H: 2.7, game, sign });
      k.spot("work", hero.work);
      k.spot("target", hero.target);
      k.spot("targets", hero.targets);
      k.spotList("prizes", hero.prizes);
      k.spot("vendor", hero.vendor, 0);
      k.spot("player", [0, 0, zf + 0.7], Math.PI);
      k.spot("customer", [-1.05, 0, zf + 0.6], Math.PI + 0.2);
      k.spotList("queue", [[2.2, 0, zf + 1.5], [2.7, 0, zf + 2.2], [3.2, 0, zf + 2.9], [3.7, 0, zf + 3.6]]);
      k.spot("ui", [-1.25, 1.65, zf + 0.35]);
      k.spot("lane", [0, 0, zf + 2.6]);
      const booths = [];
      const kx = -3;
      k.spot("ticket", ticketKiosk(k, [kx, 0, zf - 0.7], 0));
      k.solid([1.6, 2.2, 1.4], [kx, 1.1, zf - 0.7]);
      booths.push(simpleBooth(k, -5.2, zf, 1, colorMat(3119706, "satin"), "RING TOSS"));
      booths.push(simpleBooth(k, -7.75, zf, 1, "paint.secondary", "DUCK POND"));
      booths.push(simpleBooth(k, -10.6, zf, 1, colorMat(9064400, "satin"), "HOOPS"));
      k.spot("cans", canStall(k, [2.55, 0, zf - 0.35]));
      k.solid([1, 1.1, 0.5], [2.55, 0.55, zf - 0.35]);
      bakedAsset(k, "highStriker", { p: [4.2, 0, zf - 0.4] }, { state: { height: 0.35 } });
      k.spot("striker", [4.2, 0.12, zf - 0.1]);
      bakedAsset(k, "carnivalMallet", { p: [4.95, 0, zf + 0.05], rx: -0.25, ry: -0.5 });
      k.spot("mallet", [4.95, 0, zf + 0.05]);
      booths.push(simpleBooth(k, 6.5, zf, 1, "paint.secondary", "WATER BALLOONS"));
      booths.push(simpleBooth(k, -4.75, zr, -1, "paint.primary", "PRIZES"));
      booths.push(simpleBooth(k, -2, zr, -1, "paint.secondary", "GUESS YOUR WEIGHT"));
      booths.push(simpleBooth(k, 6.2, zr, -1, colorMat(9064400, "satin"), "LUCKY DUCKS"));
      k.spotList("booths", booths);
      bakedAsset(k, "tent", { p: [0.95, 0, zr + 1.3], ry: Math.PI }, { variant: "canopy" });
      bakedAsset(k, "ringTossBottles", { p: [0.95, 0, zr + 1.2], ry: Math.PI });
      k.spot("rings", [0.95, 0.8, zr + 1.2]);
      const bx = 3.45;
      const bz = zr - 0.5;
      k.geo(rbox(2.2, 0.04, 1.3, 0.01), "fabric.secondary", { p: [bx, 0.02, bz] });
      [[-0.6, 0], [0, -0.3], [0.6, 0], [-0.3, 0.35], [0.3, 0.35]].forEach(([dx, dz], i) => {
        const lk = i % 2 ? "plastic.accent" : "plastic.primary";
        k.geo(new CylinderGeometry(0.16, 0.12, 0.3, 14, 1, true), lk, { p: [bx + dx, 0.19, bz + dz] });
        k.geo(new CylinderGeometry(0.12, 0.12, 0.01, 14), "plastic.dark", { p: [bx + dx, 0.05, bz + dz] });
        k.geo(torus(0.16, 0.012, 4, 16).rotateX(Math.PI / 2), "plastic.white", { p: [bx + dx, 0.34, bz + dz] });
      });
      [[-0.95, -0.85], [-0.75, -0.9], [-0.55, -0.82]].forEach(([dx, dz], i) => k.geo(rbox(0.15, 0.035, 0.15, 0.016), i % 2 ? "fabric.primary" : "fabric.accent", { p: [bx + dx, 0.06, bz + dz], r: [0, i * 0.7, 0] }));
      k.spot("buckets", [bx, 0, bz]);
      bakedAsset(k, "signboard", { p: [-1.75, 0, zf + 0.75], ry: 0.5 }, { variant: "aFrame", params: { text: "RIDES 3 TICKETS" } });
      const poles = [
        [-9.13, zf - 0.1],
        [-2, zf + 0.15],
        [5.25, zf - 0.1],
        [-6.4, zr + 0.2],
        [-0.62, zr + 0.2],
        [4.75, zr + 0.6],
        [10.2, zr - 1.5]
      ];
      for (const [x, z] of poles) {
        k.geo(new CylinderGeometry(0.06, 0.08, 4.6, 8), "wood.dark", { p: [x, 2.3, z] });
        k.geo(sphere(0.09, 8, 6), "paint.accent", { p: [x, 4.65, z] });
      }
      const top = (i) => [poles[i][0], 4.5, poles[i][1]];
      festoon(k, top(0), top(4), 0.8, 26);
      festoon(k, top(1), top(4), 0.7, 22);
      festoon(k, top(1), top(5), 0.8, 26);
      festoon(k, top(2), top(5), 0.7, 22);
      festoon(k, top(2), top(6), 0.8, 26);
      festoon(k, top(3), top(0), 0.7, 22);
      const pl = ["fabric.primary", "fabric.accent", "fabric.secondary", "fabric.light"];
      const pt = (i) => [poles[i][0], 4.2, poles[i][1]];
      pennants(k, pt(0), pt(1), 0.5, 14, pl);
      pennants(k, pt(1), pt(2), 0.5, 16, pl);
      pennants(k, pt(3), pt(5), 0.6, 20, pl);
      bakedAsset(k, "bin", { p: [8.4, 0, zf + 0.5], ry: -0.3 }, { variant: "trash" });
      const bal = [15217198, 3051488, 16765498, 4177754, 11554776, 16747050];
      bal.forEach((c, i) => {
        const a = i / bal.length * Math.PI * 2;
        const tip = [-2 + Math.cos(a) * 0.22, 2.25 + i % 2 * 0.2, zf + 0.15 + Math.sin(a) * 0.22];
        k.geo(ellipsoid(0.13, 0.16, 0.13, 8, 6), colorMat(c, "gloss"), { p: [tip[0], tip[1] + 0.16, tip[2]] });
        k.geo(rod([-2, 1.5, zf + 0.15], tip, 3e-3, 3e-3, 3), "paint.white");
      });
      ferrisWheel(k, [-7, 0, -17], 7.5, 0.35);
      bakedAsset(k, "tent", { p: [11, 0, -14], ry: -0.5 }, { variant: "bigTop", ao: false }, true);
      for (let i = 0, tries = 0; i < k.n(34) && tries < 400; tries++) {
        const a = k.rnd() * Math.PI * 2;
        const r = S * 0.6 + k.rnd() * 13;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        if (Math.hypot(x + 7, z + 17) < 9 || Math.hypot(x - 11, z + 14) < 9 || Math.abs(x) < 4 && z > 0 && z < 14) continue;
        i++;
        const y = k.surfaceAt(x, z) - 0.05;
        const h = 3.5 + k.rnd() * 3;
        k.bgGeo(new CylinderGeometry(0.12, 0.18, h * 0.35, 5), "bark", { p: [x, y + h * 0.17, z] });
        if (k.chance(0.5)) {
          k.bgGeo(new CylinderGeometry(0, h * 0.24, h * 0.55, 7), "foliage.dark", { p: [x, y + h * 0.55, z] });
          k.bgGeo(new CylinderGeometry(0, h * 0.18, h * 0.45, 7), "foliage.dark", { p: [x, y + h * 0.8, z] });
        } else k.bgGeo(sphere(h * 0.24, 7, 5), "foliage.leaf", { p: [x, y + h * 0.55, z] });
      }
      k.env({ sky: 8365784, horizon: 16763034, ground: 5925434, background: 15972746, fog: { color: 15909536, near: 28, far: 95 }, ibl: 0.6 });
      k.hemi(16769736, 6117946, 0.75);
      k.sun(16764826, 2, [0.7, 0.55, 0.9], { span: 14 });
      k.lamp([0, 3.6, zf + 2.4], 16763e3, 6, 10, 1.4);
    }
  }
};
export {
  carnivalMidway
};
