/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  RingGeometry
} from "@iwsdk/core";
import { B } from "../builder.js";
import { box, lathe, noise3, rbox, rod, tube } from "../core.js";
import { blob, catenary, ellipsoid, smoothPath, sphere, torus } from "../geo.js";
import { tileFloor } from "../kit-ctx.js";
import { colorMat, doubleSided, shaderSafeName } from "../look.js";
const PI = Math.PI;
const TAU = PI * 2;
const RED = 14826035;
const CREAM = 16773590;
const GOLD = 15906358;
const NAVY = 2439802;
const TEAL = 3125688;
const TOYS = [RED, GOLD, 4165608, 16743080, 5818730, 16751150];
const toy = (i) => colorMat(TOYS[i % TOYS.length], "gloss");
const BULB_WARM = 16763215;
const BULB_PINK = 16740252;
const BULB_CYAN = 7332607;
const BRIGHT = /* @__PURE__ */ new Map();
const glow = (c) => {
  let m = BRIGHT.get(c);
  if (!m) {
    m = colorMat(c, "glow").clone();
    m.emissiveIntensity = 2.4;
    m.name = shaderSafeName(`fairground_bulb_${c.toString(16)}`);
    BRIGHT.set(c, m);
  }
  return m;
};
const bulb = (r) => sphere(r, 4, 3);
function ribbon(k, pts, width, lift, colors = {}) {
  const raw = smoothPath(pts, 8);
  const path = [raw[0]];
  for (let i = 1; i < raw.length; i++) {
    const [px, pz] = path[path.length - 1];
    const d = Math.hypot(raw[i][0] - px, raw[i][1] - pz);
    const steps = Math.ceil(d / 0.6);
    for (let j = 1; j <= steps; j++) path.push([px + (raw[i][0] - px) * j / steps, pz + (raw[i][1] - pz) * j / steps]);
  }
  const pos = [];
  const col = [];
  const idx = [];
  const across = [-1, -0.87, -0.86, -0.5, 0, 0.5, 0.86, 0.87, 1];
  const nc = across.length;
  const base = new Color(colors.base ?? 14271130);
  const edge = new Color(10259042);
  const kerb = new Color(colors.kerb ?? 9071180);
  for (let i = 0; i < path.length; i++) {
    const [x, z] = path[i];
    const a = path[Math.max(0, i - 1)];
    const b = path[Math.min(path.length - 1, i + 1)];
    let tx = b[0] - a[0];
    let tz = b[1] - a[1];
    const l = Math.hypot(tx, tz) || 1;
    tx /= l;
    tz /= l;
    for (const s of across) {
      const px = x - tz * s * width * 0.5;
      const pz = z + tx * s * width * 0.5;
      pos.push(px, k.surfaceAt(px, pz) + lift, pz);
      const n = 0.8 + 0.16 * noise3(px * 0.7, 1, pz * 0.7, 3) + 0.1 * noise3(px * 2.6, 3, pz * 2.6, 5);
      const c = Math.abs(s) > 0.865 ? kerb.clone() : base.clone().lerp(edge, Math.max(0, noise3(px * 0.5, 5, pz * 0.5, 7) - 0.55) + (Math.abs(s) > 0.6 ? 0.12 : 0));
      col.push(c.r * n, c.g * n, c.b * n);
    }
    if (i < path.length - 1) {
      const o = i * nc;
      for (let j = 0; j < nc - 1; j++) idx.push(o + j, o + j + 1, o + j + nc + 1, o + j, o + j + nc + 1, o + j + nc);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  k.bgGeo(g, "vc.matte");
}
function pad(k, cx, cz, r, lift) {
  const g = new RingGeometry(0.05, r, 40, 7);
  g.deleteAttribute("uv");
  g.rotateX(-PI / 2);
  g.translate(cx, lift, cz);
  const p = g.getAttribute("position");
  const col = new Float32Array(p.count * 3);
  const base = new Color(13612169);
  const edge = new Color(10129496);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const d = Math.hypot(x - cx, z - cz) / r;
    const c = base.clone().lerp(edge, d > 0.97 ? 0.6 : 0);
    const n = 0.8 + 0.16 * noise3(x * 0.7, 1, z * 0.7, 3) + 0.1 * noise3(x * 2.6, 3, z * 2.6, 5);
    col.set([c.r * n, c.g * n, c.b * n], i * 3);
  }
  g.setAttribute("color", new BufferAttribute(col, 3));
  k.bgGeo(g, "vc.matte");
}
function hills(k, r, h0, h1, low, high, seed) {
  const seg = 120;
  const pos = [];
  const col = [];
  const idx = [];
  const cl = new Color(low);
  const ch = new Color(high);
  for (let i = 0; i <= seg; i++) {
    const a = i / seg * TAU;
    const n = noise3(Math.cos(a) * 2.2, seed, Math.sin(a) * 2.2, seed) * 0.7 + noise3(Math.cos(a) * 6, seed + 1, Math.sin(a) * 6, seed) * 0.3;
    const top = h0 + (h1 - h0) * n;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    pos.push(x, -3, z, x, top, z);
    col.push(cl.r, cl.g, cl.b, ch.r, ch.g, ch.b);
    if (i < seg) {
      const o = i * 2;
      idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  k.bgGeo(g, doubleSided("vc.flat"));
}
function festoon(k, a, b, sag, cols = [BULB_WARM, BULB_WARM, BULB_PINK]) {
  const pts = catenary(a, b, sag, 14);
  k.geo(tube(pts, 8e-3, 28, 4), "rubber.black");
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const n = Math.max(3, Math.round(len / 0.5));
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
    k.geo(bulb(0.045), glow(cols[i % cols.length]), { p: [p[0], p[1] - 0.06, p[2]] });
  }
}
function lightPole(k, x, z, h) {
  const y0 = k.surfaceAt(x, z);
  const bands = 8;
  for (let i = 0; i < bands; i++) k.geo(rod([x, y0 + h * i / bands, z], [x, y0 + h * (i + 1) / bands, z], 0.06, 0.06, 8), i % 2 ? colorMat(CREAM, "satin") : colorMat(RED, "satin"));
  k.geo(new CylinderGeometry(0.12, 0.14, 0.12, 12), "metal.dark", { p: [x, y0 + 0.06, z] });
  k.geo(sphere(0.1, 10, 8), "metal.gold", { p: [x, y0 + h + 0.08, z] });
  return [x, y0 + h - 0.05, z];
}
const WHEEL = { R: 4.6, half: 0.85, n: 10 };
const GONDOLA_DROP = 1.695;
function gondolaGroup(shell) {
  const b = new B();
  const cream = colorMat(CREAM, "satin");
  b.add(rod([0, 0.04, 0], [0, -0.36, 0], 0.03, 0.03, 6), "metal.dark");
  b.add(rod([-0.2, -0.36, 0], [0.2, -0.36, 0], 0.025, 0.025, 6), "metal.dark");
  b.add(new CylinderGeometry(0.05, 0.94, 0.3, 4, 1).rotateY(PI / 4), shell, { p: [0, -0.5, 0] });
  b.add(sphere(0.06, 8, 6), "metal.gold", { p: [0, -0.33, 0] });
  b.add(box(1.4, 0.07, 1.3), cream, { p: [0, -0.68, 0] });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(rod([sx * 0.6, -0.7, sz * 0.55], [sx * 0.6, -1.02, sz * 0.55], 0.022, 0.022, 6), "metal.chrome");
  b.add(box(1.3, 0.05, 1.2), "metal.dark", { p: [0, -1.72, 0] });
  b.add(box(1.3, 0.7, 0.05), shell, { p: [0, -1.37, 0.575] });
  b.add(box(1.3, 0.7, 0.05), shell, { p: [0, -1.37, -0.575] });
  b.add(box(0.05, 0.7, 1.1), shell, { p: [0.625, -1.37, 0] });
  b.add(box(0.05, 0.7, 1.1), shell, { p: [-0.625, -1.37, 0] });
  b.add(box(1.38, 0.06, 0.09), cream, { p: [0, -1.02, 0.575] });
  b.add(box(1.38, 0.06, 0.09), cream, { p: [0, -1.02, -0.575] });
  b.add(box(0.09, 0.06, 1.2), cream, { p: [0.625, -1.02, 0] });
  b.add(box(0.09, 0.06, 1.2), cream, { p: [-0.625, -1.02, 0] });
  b.add(box(1.36, 0.1, 0.06), cream, { p: [0, -1.5, 0.585] });
  for (const sz of [-1, 1]) {
    b.add(box(1.1, 0.07, 0.34), "wood.mid", { p: [0, -1.36, sz * 0.36] });
    b.add(box(1.1, 0.4, 0.05), "wood.mid", { p: [0, -1.12, sz * 0.52] });
  }
  return b.p.build({});
}
function ferrisWheel(k, hub, hy, s = 1) {
  const { R, half, n } = WHEEL;
  const b = k.b.at({ p: hub, s });
  const legLook = colorMat(CREAM, "satin");
  const spread = 0.45 * hy;
  for (const sz of [-1, 1]) {
    const top = [0, 0, sz * (half + 0.42)];
    for (const sx of [-1, 1]) {
      const foot = [sx * spread, -hy, sz * (half + 1.2)];
      b.add(rod(foot, top, 0.17, 0.12, 8), legLook);
      b.add(box(0.7, 0.25, 0.7), legLook, { p: [foot[0], -hy + 0.12, foot[2]] });
    }
    for (const t of [0.35, 0.65]) {
      const y = -hy + hy * t;
      const w = spread * (1 - t);
      const z = sz * (half + 1.2 - 0.78 * t);
      b.add(rod([-w, y, z], [w, y, z], 0.07, 0.07, 6), legLook);
    }
  }
  b.add(new CylinderGeometry(0.28, 0.28, 2 * half + 1.1, 16).rotateX(PI / 2), "metal.dark");
  const sb = new B();
  const rimLook = colorMat(16052456, "gloss");
  const spokeLook = "metal.chrome";
  const spokes = 16;
  for (const sz of [-1, 1]) {
    const z = sz * half;
    sb.add(torus(R, 0.075, 6, 64), rimLook, { p: [0, 0, z] });
    sb.add(torus(R * 0.82, 0.04, 5, 56), rimLook, { p: [0, 0, z] });
    sb.add(torus(R * 0.4, 0.05, 5, 32), rimLook, { p: [0, 0, z] });
    sb.add(new CylinderGeometry(0.62, 0.62, 0.14, 20).rotateX(PI / 2), colorMat(RED, "satin"), { p: [0, 0, z] });
    sb.add(torus(0.55, 0.05, 6, 24), glow(BULB_WARM), { p: [0, 0, z + sz * 0.08] });
    for (let i = 0; i < spokes; i++) {
      const a = i / spokes * TAU;
      const a2 = (i + 0.5) / spokes * TAU;
      const c = Math.cos(a);
      const si = Math.sin(a);
      sb.add(rod([c * 0.5, si * 0.5, z], [c * R, si * R, z], 0.04, 0.04, 5), spokeLook);
      sb.add(rod([c * R * 0.4, si * R * 0.4, z], [Math.cos(a2) * R * 0.82, Math.sin(a2) * R * 0.82, z], 0.025, 0.025, 4), spokeLook);
      sb.add(rod([Math.cos(a2) * R * 0.82, Math.sin(a2) * R * 0.82, z], [Math.cos(a + TAU / spokes) * R * 0.4, Math.sin(a + TAU / spokes) * R * 0.4, z], 0.025, 0.025, 4), spokeLook);
      const bl = glow(i % 2 ? BULB_PINK : BULB_CYAN);
      for (let j = 1; j <= 5; j++) {
        const r = 0.7 + j / 5.5 * (R - 0.7);
        sb.add(bulb(0.055), bl, { p: [c * r, si * r, z + sz * 0.07] });
      }
    }
    const rb = Math.round(TAU * R / 0.42);
    for (let i = 0; i < rb; i++) {
      const a = i / rb * TAU;
      sb.add(bulb(0.06), glow(BULB_WARM), { p: [Math.cos(a) * (R + 0.02), Math.sin(a) * (R + 0.02), z + sz * 0.09] });
    }
  }
  for (let i = 0; i < spokes; i++) {
    const a = i / spokes * TAU;
    sb.add(rod([Math.cos(a) * R, Math.sin(a) * R, -half], [Math.cos(a) * R, Math.sin(a) * R, half], 0.035, 0.035, 5), spokeLook);
  }
  const angles = Array.from({ length: n }, (_, i) => -PI / 2 + i / n * TAU);
  for (const a of angles) sb.add(rod([Math.cos(a) * R, Math.sin(a) * R, -half], [Math.cos(a) * R, Math.sin(a) * R, half], 0.05, 0.05, 8), "metal.dark");
  const spin = sb.p.build({});
  spin.name = "wheelSpin";
  const shell = colorMat(16777215, "gloss");
  const tmpl = gondolaGroup(shell);
  const tints = [RED, GOLD, TEAL, 16743080, 4882400];
  const gond = new Group();
  gond.name = "gondolas";
  const ims = [];
  for (const c of tmpl.children) {
    const m = c;
    if (!m.isMesh) continue;
    const im = new InstancedMesh(m.geometry, m.material, n);
    im.castShadow = true;
    im.receiveShadow = true;
    im.frustumCulled = false;
    if (m.material === shell) for (let i = 0; i < n; i++) im.setColorAt(i, new Color(tints[i % tints.length]));
    gond.add(im);
    ims.push(im);
  }
  const wheel = new Group();
  wheel.name = "ferrisWheel";
  wheel.add(spin, gond);
  k.add(wheel, { p: hub, s });
  const mtx = new Matrix4();
  const set = (th) => {
    spin.rotation.z = th;
    angles.forEach((a, i) => {
      mtx.makeTranslation(Math.cos(a + th) * R, Math.sin(a + th) * R, 0);
      for (const im of ims) im.setMatrixAt(i, mtx);
    });
    for (const im of ims) im.instanceMatrix.needsUpdate = true;
  };
  set(0);
  const speed = k.param("wheelSpeed", 0);
  if (speed) k.animate((t) => set(t * speed));
}
function carouselHorse(b, body, saddle) {
  const coat = colorMat(body, "gloss");
  const gold = "metal.gold";
  b.add(ellipsoid(0.17, 0.17, 0.36, 8, 6), coat, { p: [0, 0, 0] });
  b.add(rod([0, 0.06, 0.24], [0, 0.36, 0.42], 0.1, 0.075, 8), coat);
  b.add(ellipsoid(0.075, 0.085, 0.17, 6, 5), coat, { p: [0, 0.42, 0.55], r: [0.55, 0, 0] });
  for (const sx of [-1, 1]) b.add(new CylinderGeometry(0, 0.025, 0.08, 4), coat, { p: [sx * 0.04, 0.53, 0.43] });
  b.add(box(0.035, 0.08, 0.34), gold, { p: [0, 0.32, 0.33], r: [-0.95, 0, 0] });
  for (const sx of [-1, 1]) {
    b.add(rod([sx * 0.08, -0.08, 0.22], [sx * 0.08, -0.22, 0.4], 0.04, 0.032, 6), coat);
    b.add(rod([sx * 0.08, -0.22, 0.4], [sx * 0.08, -0.36, 0.34], 0.032, 0.026, 6), coat);
    b.add(rod([sx * 0.08, -0.08, -0.24], [sx * 0.08, -0.36, -0.42], 0.045, 0.03, 6), coat);
    b.add(rod([sx * 0.08, -0.36, -0.42], [sx * 0.08, -0.5, -0.36], 0.03, 0.026, 6), coat);
    b.add(new CylinderGeometry(0.03, 0.035, 0.05, 6), gold, { p: [sx * 0.08, -0.38, 0.33] });
    b.add(new CylinderGeometry(0.03, 0.035, 0.05, 6), gold, { p: [sx * 0.08, -0.52, -0.35] });
  }
  b.add(rod([0, 0.06, -0.34], [0, -0.28, -0.52], 0.05, 0.02, 6), gold);
  b.add(box(0.36, 0.05, 0.26), colorMat(saddle, "gloss"), { p: [0, 0.165, -0.02] });
  b.add(box(0.37, 0.16, 0.3), colorMat(saddle, "gloss"), { p: [0, 0.08, -0.02] });
  b.add(box(0.05, 0.06, 0.08), gold, { p: [0, 0.21, 0.09] });
  b.add(torus(0.08, 0.012, 4, 10), colorMat(saddle, "gloss"), { p: [0, 0.41, 0.6], r: [0, PI / 2, 0.6] });
}
function carousel(k, c, R, s = 1) {
  const b = k.b.at({ p: c, s });
  b.add(new CylinderGeometry(R + 0.12, R + 0.22, 0.3, 40), colorMat(NAVY, "satin"), { p: [0, 0.15, 0] });
  b.add(torus(R + 0.14, 0.03, 4, 48).rotateX(PI / 2), "metal.gold", { p: [0, 0.29, 0] });
  for (let i = 0; i < 32; i++) {
    const a = i / 32 * TAU;
    b.add(bulb(0.05), glow(i % 2 ? BULB_PINK : BULB_WARM), { p: [Math.cos(a) * (R + 0.2), 0.16, Math.sin(a) * (R + 0.2)] });
  }
  const sb = new B();
  const H = 3.2;
  sb.add(new CylinderGeometry(R, R, 0.07, 40), "wood.light", { p: [0, 0.335, 0] });
  sb.add(new CylinderGeometry(0.75, 0.8, H - 0.3, 12), colorMat(RED, "satin"), { p: [0, 0.37 + (H - 0.3) / 2, 0] });
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * TAU + PI / 12;
    sb.add(rbox(0.3, 1.1, 0.03, 0.01), colorMat(16773320, "lit"), { p: [Math.cos(a) * 0.79, 1.85, Math.sin(a) * 0.79], r: [0, -a + PI / 2, 0] });
  }
  sb.add(torus(0.8, 0.04, 4, 24).rotateX(PI / 2), "metal.gold", { p: [0, 1.2, 0] });
  sb.add(torus(0.8, 0.04, 4, 24).rotateX(PI / 2), "metal.gold", { p: [0, 2.5, 0] });
  for (const y of [1.2, 2.5]) for (let i = 0; i < 12; i++) sb.add(bulb(0.045), glow(BULB_WARM), { p: [Math.cos(i / 12 * TAU) * 0.86, y, Math.sin(i / 12 * TAU) * 0.86] });
  sb.add(new CylinderGeometry(R + 0.3, R + 0.3, 0.05, 40), colorMat(NAVY, "satin"), { p: [0, H, 0] });
  const wedges = 16;
  for (let i = 0; i < wedges; i++) {
    sb.add(lathe([[R + 0.4, 0], [0.25, 1.35], [0, 1.36]], 3, 0, i / wedges * TAU, TAU / wedges), colorMat(i % 2 ? CREAM : RED, "satin"), { p: [0, H + 0.02, 0] });
  }
  sb.add(new CylinderGeometry(R + 0.42, R + 0.42, 0.4, 48, 1, true), doubleSided(GOLD), { p: [0, H - 0.05, 0] });
  for (let i = 0; i < 32; i++) {
    const a = i / 32 * TAU;
    const sc = new CircleGeometry(0.21, 8, PI, PI);
    sc.deleteAttribute("uv");
    sb.add(sc, doubleSided(i % 2 ? RED : CREAM), { p: [Math.cos(a) * (R + 0.43), H - 0.25, Math.sin(a) * (R + 0.43)], r: [0, -a + PI / 2, 0] });
    sb.add(bulb(0.06), glow(BULB_WARM), { p: [Math.cos(a + 0.098) * (R + 0.47), H - 0.05, Math.sin(a + 0.098) * (R + 0.47)] });
    sb.add(bulb(0.05), glow(i % 2 ? BULB_CYAN : BULB_PINK), { p: [Math.cos(a) * (R + 0.45), H - 0.27, Math.sin(a) * (R + 0.45)] });
  }
  for (let i = 0; i < wedges; i++) {
    const a = i / wedges * TAU;
    for (let j = 1; j <= 3; j++) {
      const t = j / 4;
      const r = (R + 0.4) * (1 - t) + 0.25 * t;
      sb.add(bulb(0.055), glow(i % 2 ? BULB_PINK : BULB_WARM), { p: [Math.cos(a) * r, H + 0.06 + 1.35 * t, Math.sin(a) * r] });
    }
  }
  sb.add(sphere(0.2, 12, 8), "metal.gold", { p: [0, H + 1.5, 0] });
  sb.add(rod([0, H + 1.6, 0], [0, H + 2.3, 0], 0.02), "metal.dark");
  sb.add(new CircleGeometry(0.25, 3).rotateZ(-PI / 2).translate(0.22, 0, 0), doubleSided(RED), { p: [0, H + 2.15, 0] });
  const saddles = [RED, TEAL, GOLD, 9064408, 4161504];
  const rings = s < 0.5 ? [[R - 0.75, 8, 0]] : [[R - 0.75, 10, 0], [R - 1.75, 7, 0.3]];
  rings.forEach(([r, cnt, off], ri) => {
    for (let i = 0; i < cnt; i++) {
      const a = (i + off) / cnt * TAU;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      sb.add(rod([x, 0.37, z], [x, H, z], 0.028, 0.028, 8), "metal.gold");
      for (const y of [0.9, 2.6]) sb.add(new CylinderGeometry(0.045, 0.045, 0.06, 8), "metal.gold", { p: [x, y, z] });
      const bob = (i % 2 ? 0.2 : 0) + ri * 0.06;
      const ry = Math.atan2(Math.sin(a), -Math.cos(a));
      carouselHorse(sb.at({ p: [x, 1.05 + bob, z], r: [0, ry, 0], s: 1.2 }), (i + ri) % 3 === 2 ? 14262374 : CREAM, saddles[(i + ri * 2) % saddles.length]);
    }
  });
  const spin = sb.p.build({});
  spin.name = "carouselSpin";
  const g = new Group();
  g.name = "carousel";
  g.add(spin);
  k.add(g, { p: c, s });
  const speed = k.param("carouselSpeed", 0.35);
  k.animate((t) => {
    spin.rotation.y = t * speed;
  });
}
function operatorConsole(k, x, z, ry) {
  const b = k.b.at({ p: [x, 0, z], r: [0, ry, 0] });
  b.add(rbox(0.62, 0.98, 0.46, 0.03), colorMat(RED, "satin"), { p: [0, 0.49, 0] });
  b.add(rbox(0.66, 0.06, 0.5, 0.02), colorMat(CREAM, "satin"), { p: [0, 0.03, 0] });
  b.add(rbox(0.66, 0.05, 0.52, 0.02), "metal.dark", { p: [0, 1, 0.02], r: [0.3, 0, 0] });
  b.add(rbox(0.5, 0.012, 0.36, 5e-3), "metal.dark", { p: [0, 1.03, 0.03], r: [0.3, 0, 0] });
  const panel = (px, pz) => [px, 1.04 - Math.sin(0.3) * pz, 0.03 + Math.cos(0.3) * pz];
  b.add(new CylinderGeometry(0.06, 0.065, 0.04, 16), glow(4185194), { p: panel(-0.13, 0.04), r: [0.3, 0, 0] });
  b.add(new CylinderGeometry(0.05, 0.055, 0.04, 16), glow(16726586), { p: panel(0.04, 0.06), r: [0.3, 0, 0] });
  b.add(sphere(0.025, 8, 6), glow(16756782), { p: panel(0.04, -0.09) });
  b.add(sphere(0.025, 8, 6), glow(4185194), { p: panel(-0.06, -0.09) });
  b.add(rbox(0.04, 0.02, 0.16, 5e-3), "metal.dark", { p: panel(0.18, 0.02), r: [0.3, 0, 0] });
  b.add(rod(panel(0.18, 0.02), [0.18, 1.22, -0.02], 0.012, 0.012, 6), "metal.chrome");
  b.add(sphere(0.035, 10, 8), "rubber.black", { p: [0.18, 1.23, -0.02] });
  k.solid([0.62, 1, 0.46], [x, 0.5, z], false);
  return b.point([0, 1.06, 0.02]);
}
function operatorHut(k, x, z, ry) {
  const b = k.b.at({ p: [x, 0, z], r: [0, ry, 0] });
  const w = 1.5;
  const h = 2.2;
  for (let i = 0; i < 6; i++) b.add(rbox(w / 6, h, w, 5e-3), colorMat(i % 2 ? CREAM : RED, "satin"), { p: [-w / 2 + (i + 0.5) * (w / 6), h / 2, 0] });
  b.add(rbox(1, 0.7, 0.04, 0.01), colorMat(12575743, "glow"), { p: [0, 1.45, w / 2 + 0.01] });
  b.add(rbox(1.1, 0.06, 0.2, 0.01), "wood.mid", { p: [0, 1.08, w / 2 + 0.08] });
  b.add(rbox(w + 0.25, 0.08, w + 0.25, 0.02), colorMat(NAVY, "satin"), { p: [0, h + 0.04, 0] });
  b.add(new CylinderGeometry(0.05, (w + 0.3) * 0.72, 0.7, 4).rotateY(PI / 4), colorMat(GOLD, "satin"), { p: [0, h + 0.43, 0] });
  b.add(sphere(0.09, 8, 6), "metal.gold", { p: [0, h + 0.82, 0] });
  k.solid([w, h, w], [x, h / 2, z]);
}
function popcornKiosk(k, x, z, ry, s = 1) {
  const b = k.b.at({ p: [x, 0, z], r: [0, ry, 0], s });
  for (let i = 0; i < 8; i++) b.add(rbox(1.8 / 8, 0.95, 1, 5e-3), colorMat(i % 2 ? CREAM : RED, "satin"), { p: [-0.9 + (i + 0.5) * (1.8 / 8), 0.55, 0] });
  b.add(rbox(1.9, 0.06, 1.1, 0.02), "wood.light", { p: [0, 1.05, 0] });
  for (const sx of [-1, 1]) b.add(new CylinderGeometry(0.24, 0.24, 0.06, 16).rotateZ(PI / 2), "rubber.black", { p: [sx * 0.6, 0.24, 0.53] });
  b.add(rbox(0.7, 0.6, 0.55, 0.01), colorMat(16774080, "lit"), { p: [-0.45, 1.38, -0.1] });
  b.add(rbox(0.74, 0.05, 0.6, 0.01), colorMat(RED, "satin"), { p: [-0.45, 1.7, -0.1] });
  b.add(lathe([[0.05, 0], [0.32, 0.03], [0.34, 0.2], [0.3, 0.2]], 18), "metal.chrome", { p: [0.5, 1.08, -0.05] });
  b.add(sphere(0.2, 10, 8), toy(3), { p: [0.5, 1.33, -0.05], s: [1, 0.7, 1] });
  for (const sx of [-1, 1]) b.add(rod([sx * 0.88, 1.08, -0.45], [sx * 0.88, 2.35, -0.45], 0.03, 0.03, 8), "metal.chrome");
  for (const sx of [-1, 1]) b.add(rod([sx * 0.88, 1.08, 0.45], [sx * 0.88, 2.2, 0.45], 0.03, 0.03, 8), "metal.chrome");
  for (let i = 0; i < 8; i++) b.add(rbox(2.1 / 8, 0.03, 1.3, 5e-3), colorMat(i % 2 ? CREAM : RED, "satin"), { p: [-1.05 + (i + 0.5) * (2.1 / 8), 2.3, 0.05], r: [-0.2, 0, 0] });
  for (let i = 0; i < 8; i++) {
    const sc = new CircleGeometry(0.13, 8, PI, PI);
    sc.deleteAttribute("uv");
    b.add(sc, doubleSided(i % 2 ? RED : CREAM), { p: [-1.05 + (i + 0.5) * (2.1 / 8), 2.17, 0.7] });
  }
  b.add(rbox(1.6, 0.36, 0.05, 0.01), colorMat(GOLD, "satin"), { p: [0, 2.6, -0.5] });
  for (let i = 0; i < 9; i++) b.add(bulb(0.04), glow(BULB_WARM), { p: [-0.72 + i * 0.18, 2.6, -0.47] });
  k.solid([1.9 * s, 1.1 * s, 1.1 * s], [x, 0.55 * s, z]);
  return b.point([0.1, 1.08, 0.3]);
}
function foodStand(k, x, z, ry) {
  const b = k.b.at({ p: [x, 0, z], r: [0, ry, 0] });
  const W = 3;
  const D = 2;
  const yellow = colorMat(GOLD, "satin");
  for (let i = 0; i < 12; i++) b.add(box(W / 12, 2.5, D), i % 2 ? colorMat(CREAM, "satin") : yellow, { p: [-W / 2 + (i + 0.5) * (W / 12), 1.25, 0] });
  b.add(box(2.2, 1, 0.04), colorMat(3811870, "satin"), { p: [0, 1.65, D / 2 + 0.01] });
  b.add(rbox(2.4, 0.07, 0.4, 0.02), "wood.light", { p: [0, 1.13, D / 2 + 0.15] });
  b.add(box(0.7, 0.5, 0.03), colorMat(3811870, "satin"), { p: [0.6, 1.8, D / 2 + 0.03] });
  for (let i = 0; i < 3; i++) b.add(box(0.5, 0.04, 0.01), colorMat(CREAM, "satin"), { p: [0.6, 1.92 - i * 0.12, D / 2 + 0.05] });
  for (let i = 0; i < 2; i++) b.add(new CylinderGeometry(0.11, 0.11, 0.3, 12), colorMat(16774080, "lit"), { p: [-0.8 + i * 0.3, 1.32, D / 2 + 0.15] });
  for (let i = 0; i < 4; i++) b.add(new CylinderGeometry(0.04, 0.03, 0.1, 8), colorMat(RED, "satin"), { p: [0.1 + i * 0.12, 1.21, D / 2 + 0.2] });
  for (let i = 0; i < 12; i++) b.add(box(W / 12 + 0.01, 0.03, 1), i % 2 ? colorMat(CREAM, "satin") : colorMat(RED, "satin"), { p: [-W / 2 + (i + 0.5) * (W / 12), 2.45, D / 2 + 0.4], r: [0.35, 0, 0] });
  b.add(box(W + 0.2, 0.12, D + 0.2), colorMat(NAVY, "satin"), { p: [0, 2.56, 0] });
  b.add(rbox(2.2, 0.55, 0.1, 0.03), colorMat(RED, "satin"), { p: [0, 2.95, D / 2 - 0.1] });
  for (let i = 0; i < 12; i++) b.add(bulb(0.045), glow(BULB_WARM), { p: [-1 + i * 2 / 11, 3.27, D / 2 - 0.08] });
  k.solid([W, 2.5, D], [x, 1.25, z]);
}
function heightBoard(k, x, z, ry) {
  const b = k.b.at({ p: [x, 0, z], r: [0, ry, 0] });
  b.add(box(0.36, 0.06, 0.3), "metal.dark", { p: [0, 0.03, 0] });
  for (let i = 0; i < 8; i++) b.add(box(0.2, 0.2, 0.06), colorMat(i % 2 ? CREAM : RED, "satin"), { p: [0, 0.16 + i * 0.2, 0] });
  b.add(rbox(0.5, 0.36, 0.05, 0.02), colorMat(GOLD, "satin"), { p: [0, 1.85, 0] });
  b.add(rbox(0.42, 0.26, 0.02, 0.01), colorMat(NAVY, "satin"), { p: [0, 1.85, 0.03] });
  b.add(box(0.42, 0.06, 0.04), colorMat(TEAL, "satin"), { p: [0.25, 1.2, 0.02] });
  b.add(sphere(0.06, 6, 5), colorMat(CREAM, "satin"), { p: [0.48, 1.2, 0.02] });
  for (let i = 0; i < 5; i++) b.add(bulb(0.035), glow(BULB_WARM), { p: [-0.18 + i * 0.09, 2.06, 0.03] });
}
function queueRails(k, segs, step = 1, h = 1) {
  const posts = /* @__PURE__ */ new Set();
  for (const [ax, az, bx, bz] of segs) {
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.round(len / step));
    for (let i = 0; i <= n; i++) posts.add(`${(ax + (bx - ax) * i / n).toFixed(3)},${(az + (bz - az) * i / n).toFixed(3)}`);
    for (const y of [h - 0.02, h * 0.55]) k.geo(rod([ax, y, az], [bx, y, bz], 0.022, 0.022, 6), "metal.chrome");
  }
  for (const key of posts) {
    const [x, z] = key.split(",").map(Number);
    k.geo(rod([x, 0, z], [x, h, z], 0.03, 0.03, 8), "metal.chrome");
    k.geo(sphere(0.04, 8, 5), "metal.chrome", { p: [x, h + 0.01, z] });
    k.geo(new CylinderGeometry(0.14, 0.16, 0.03, 14), "metal.dark", { p: [x, 0.015, z] });
  }
}
function entranceArch(k, z, w) {
  for (const sx of [-1, 1]) {
    const x = sx * w / 2;
    for (let i = 0; i < 9; i++) k.geo(box(0.5, 0.5, 0.5), colorMat(i % 2 ? CREAM : RED, "satin"), { p: [x, 0.25 + i * 0.5, z] });
    k.geo(sphere(0.35, 12, 8), colorMat(GOLD, "satin"), { p: [x, 4.85, z] });
  }
  const pts = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    pts.push([-w / 2 + w * t, 4.2 + Math.sin(t * PI) * 0.9, z]);
  }
  k.geo(tube(pts, 0.12, 32, 8), colorMat(NAVY, "satin"));
  k.geo(rbox(w - 0.8, 0.9, 0.12, 0.03), colorMat(NAVY, "satin"), { p: [0, 4.2, z] });
  for (let i = 1; i < 16; i++) k.geo(bulb(0.06), glow(i % 2 ? BULB_WARM : BULB_PINK), { p: [pts[i][0], pts[i][1] + 0.15, z] });
  for (let i = 0; i < 12; i++) k.geo(bulb(0.05), glow(BULB_WARM), { p: [-(w - 1) / 2 + i * (w - 1) / 11, 4.72, z + 0.07] });
}
function picketFence(k, a, b) {
  const white = colorMat(CREAM, "satin");
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const len = Math.hypot(dx, dz);
  const ry = Math.atan2(dx, dz) - PI / 2;
  const at = (t) => [a[0] + dx * t, a[1] + dz * t];
  for (const y of [0.3, 0.75]) {
    const [mx, mz] = at(0.5);
    k.geo(box(len, 0.07, 0.03), white, { p: [mx, k.surfaceAt(mx, mz) + y, mz], r: [0, ry, 0] });
  }
  const np = Math.round(len / 2);
  for (let i = 0; i <= np; i++) {
    const [x, z] = at(i / np);
    k.geo(box(0.1, 1.05, 0.1), white, { p: [x, k.surfaceAt(x, z) + 0.5, z], r: [0, ry, 0] });
  }
  const n = Math.round(len / 0.22);
  for (let i = 0; i < n; i++) {
    const [x, z] = at((i + 0.5) / n);
    const y = k.surfaceAt(x, z);
    k.geo(box(0.085, 0.85, 0.022), white, { p: [x, y + 0.45, z + 0.02 * Math.cos(ry)], r: [0, ry, 0] });
  }
}
function lowTree(k, x, z, s, kind, seed) {
  const y = k.surfaceAt(x, z) - 0.05;
  const bark = colorMat(8016438, "flat");
  const leaf = colorMat([6134332, 5147194, 7841861, 4160058][seed % 4], "flat");
  if (kind === 0) {
    k.bgGeo(rod([x, y, z], [x, y + 2.4 * s, z], 0.16 * s, 0.11 * s, 6), bark);
    k.bgGeo(blob(1.5 * s, { detail: 1, amp: 0.16, seed }), leaf, { p: [x, y + 3.2 * s, z] });
    k.bgGeo(blob(1 * s, { detail: 1, amp: 0.2, seed: seed + 3 }), leaf, { p: [x + 0.8 * s, y + 2.6 * s, z + 0.3 * s] });
  } else if (kind === 1) {
    k.bgGeo(rod([x, y, z], [x, y + 1.6 * s, z], 0.13 * s, 0.09 * s, 6), bark);
    k.bgGeo(blob([0.9 * s, 2.4 * s, 0.9 * s], { detail: 1, amp: 0.12, seed }), leaf, { p: [x, y + 3.4 * s, z] });
  } else {
    k.bgGeo(rod([x, y, z], [x, y + 1.2 * s, z], 0.14 * s, 0.1 * s, 6), bark);
    const pine = colorMat(3107653, "flat");
    for (let i = 0; i < 3; i++) k.bgGeo(new CylinderGeometry(0, (1.5 - i * 0.35) * s, 2 * s, 7), pine, { p: [x, y + (1.9 + i * 1.15) * s, z], r: [0, seed + i, 0] });
  }
}
function bench(k, x, z, ry) {
  const b = k.b.at({ p: [x, 0, z], r: [0, ry, 0] });
  for (let i = 0; i < 3; i++) b.add(box(1.5, 0.035, 0.1), "wood.mid", { p: [0, 0.45, -0.12 + i * 0.12] });
  for (let i = 0; i < 2; i++) b.add(box(1.5, 0.1, 0.03), "wood.mid", { p: [0, 0.62 + i * 0.14, -0.22], r: [-0.18, 0, 0] });
  for (const sx of [-0.68, 0.68]) {
    b.add(box(0.05, 0.45, 0.05), "metal.dark", { p: [sx, 0.22, 0.12] });
    b.add(box(0.05, 0.85, 0.05), "metal.dark", { p: [sx, 0.42, -0.2], r: [-0.18, 0, 0] });
    b.add(box(0.05, 0.05, 0.42), "metal.dark", { p: [sx, 0.42, -0.04] });
  }
}
function picnicTable(k, x, z, ry) {
  const b = k.b.at({ p: [x, 0, z], r: [0, ry, 0] });
  for (let i = 0; i < 4; i++) b.add(box(1.8, 0.04, 0.17), "wood.light", { p: [0, 0.75, -0.27 + i * 0.18] });
  for (const sz of [-1, 1]) b.add(box(1.8, 0.04, 0.26), "wood.light", { p: [0, 0.45, sz * 0.62] });
  for (const sx of [-0.7, 0.7]) {
    b.add(box(0.07, 0.07, 1.5), "wood.mid", { p: [sx, 0.4, 0] });
    for (const sz of [-1, 1]) b.add(box(0.07, 0.86, 0.07), "wood.mid", { p: [sx, 0.37, sz * 0.3], r: [sz * 0.5, 0, 0] });
  }
  k.solid([1.8, 0.75, 1.5], [x, 0.37, z], false);
}
function balloonBunch(k, x, z) {
  const cols = [0, 1, 2, 3, 4, 5, 0, 1, 2];
  k.geo(rod([x, 0, z], [x, 1.1, z], 0.03, 0.03, 6), "wood.mid");
  cols.forEach((c, i) => {
    const a = i * 2.4;
    const r = 0.15 + i % 3 * 0.12;
    const p = [x + Math.cos(a) * r, 1.9 + i % 4 * 0.16, z + Math.sin(a) * r];
    k.geo(rod([x, 1.1, z], [p[0], p[1] - 0.2, p[2]], 4e-3, 4e-3, 3), colorMat(CREAM, "satin"));
    k.geo(ellipsoid(0.15, 0.19, 0.15, 7, 5), toy(c), { p });
    k.geo(new CylinderGeometry(0.012, 0.025, 0.04, 5), toy(c), { p: [p[0], p[1] - 0.2, p[2]] });
  });
}
function dartBooth(k, x, z, ry, prizes = false) {
  const b = k.b.at({ p: [x, 0, z], r: [0, ry, 0] });
  const W = 2.6;
  const rings = prizes === "rings";
  const stripe = rings ? RED : prizes ? TEAL : 9064408;
  for (let i = 0; i < 10; i++) b.add(box(W / 10, 1, 0.08), colorMat(i % 2 ? CREAM : stripe, "satin"), { p: [-W / 2 + (i + 0.5) * (W / 10), 0.5, 0.55] });
  b.add(rbox(W + 0.1, 0.07, 0.4, 0.02), "wood.light", { p: [0, 1.03, 0.48] });
  b.add(box(W, 2.4, 0.08), colorMat(NAVY, "satin"), { p: [0, 1.2, -0.95] });
  for (const sx of [-1, 1]) b.add(box(0.08, 2.4, 1.6), colorMat(CREAM, "satin"), { p: [sx * W / 2, 1.2, -0.15] });
  b.add(box(W, 0.06, 1.6), "wood.mid", { p: [0, 0.02, -0.15] });
  if (rings) {
    for (let r = 0; r < 3; r++) {
      b.add(box(W - 0.3, 0.06, 0.28), "wood.light", { p: [0, 0.75 + r * 0.22, -0.2 - r * 0.25] });
      b.add(box(W - 0.3, 0.75 + r * 0.22, 0.04), colorMat(r % 2 ? CREAM : RED, "satin"), { p: [0, (0.75 + r * 0.22) / 2, -0.06 - r * 0.25] });
      for (let c = 0; c < 7; c++) {
        const px = -0.9 + c * 0.3 + r % 2 * 0.15;
        if (px > 1) continue;
        const py = 0.78 + r * 0.22;
        const glass = colorMat([4169578, 3125688, 9425231][(c + r) % 3], "gloss");
        b.add(new CylinderGeometry(0.045, 0.045, 0.16, 8), glass, { p: [px, py + 0.08, -0.2 - r * 0.25] });
        b.add(new CylinderGeometry(0.016, 0.04, 0.08, 6), glass, { p: [px, py + 0.2, -0.2 - r * 0.25] });
      }
    }
    for (let i = 0; i < 5; i++) b.add(torus(0.09, 0.012, 4, 14).rotateX(PI / 2), toy(i), { p: [0.75, 1.08 + i * 0.025, 0.48] });
    for (let c = 0; c < 5; c++) {
      const col = toy(c + 1);
      const px = -0.9 + c * 0.45;
      b.add(ellipsoid(0.12, 0.14, 0.1, 6, 5), col, { p: [px, 1.95, -0.8] });
      b.add(sphere(0.09, 6, 5), col, { p: [px, 2.16, -0.78] });
    }
    b.add(box(W - 0.2, 0.05, 0.3), "wood.light", { p: [0, 1.8, -0.78] });
  } else if (prizes) {
    for (let r = 0; r < 2; r++) {
      b.add(box(W - 0.2, 0.05, 0.36), "wood.light", { p: [0, 1.35 + r * 0.6, -0.75] });
      for (let c = 0; c < 6; c++) {
        const col = toy(c + r * 2);
        const px = -1 + c * 0.4;
        const py = 1.38 + r * 0.6;
        b.add(ellipsoid(0.11, 0.13, 0.09, 6, 5), col, { p: [px, py + 0.12, -0.72] });
        b.add(sphere(0.085, 6, 5), col, { p: [px, py + 0.32, -0.7] });
        for (const sx of [-1, 1]) b.add(sphere(0.035, 6, 4), col, { p: [px + sx * 0.07, py + 0.4, -0.71] });
      }
    }
    b.add(ellipsoid(0.22, 0.27, 0.18, 10, 8), toy(3), { p: [0.95, 2.05, -0.2] });
    b.add(sphere(0.17, 10, 8), toy(3), { p: [0.95, 2.45, -0.2] });
  }
  for (let r = 0; r < (prizes ? 0 : 4); r++) for (let c = 0; c < 7; c++) {
    if ((r * 7 + c) % 9 === 4) continue;
    b.add(ellipsoid(0.11, 0.14, 0.09, 7, 5), toy(r * 3 + c), { p: [-0.96 + c * 0.32 + r % 2 * 0.08, 1.15 + r * 0.33, -0.86] });
  }
  for (let i = 0; i < 10; i++) b.add(box(W / 10 + 0.01, 0.03, 1), colorMat(i % 2 ? CREAM : stripe, "satin"), { p: [-W / 2 + (i + 0.5) * (W / 10), 2.55, 0.35], r: [0.32, 0, 0] });
  for (let i = 0; i < 10; i++) {
    const sc = new CircleGeometry(0.13, 8, PI, PI);
    sc.deleteAttribute("uv");
    b.add(sc, doubleSided(i % 2 ? stripe : CREAM), { p: [-W / 2 + (i + 0.5) * (W / 10), 2.36, 0.83] });
  }
  for (let i = 0; i < 11; i++) b.add(bulb(0.04), glow(i % 2 ? BULB_PINK : BULB_WARM), { p: [-W / 2 + i * W / 10, 2.4, 0.86] });
  b.add(rbox(W * 0.8, 0.5, 0.08, 0.03), colorMat(GOLD, "satin"), { p: [0, 3, 0] });
  b.add(rbox(W * 0.6, 0.26, 0.02, 0.01), colorMat(RED, "satin"), { p: [0, 3, 0.05] });
  for (let i = 0; i < 12; i++) b.add(bulb(0.045), glow(BULB_WARM), { p: [-W * 0.38 + i * W * 0.76 / 11, 3.27, 0.03] });
  for (let i = 0; i < 3; i++) b.add(rod([-0.5 + i * 0.12, 1.07, 0.5], [-0.42 + i * 0.12, 1.07, 0.62], 6e-3, 6e-3, 4), "metal.chrome");
  k.solid([W, 2.4, 1.6], [x, 1.2, z]);
  return b.point([0, 1.07, 0.48]);
}
function pennants(k, a, b, sag, size = 0.16) {
  k.geo(tube(catenary(a, b, sag, 12), 6e-3, 24, 3), "rubber.black");
  const dx = b[0] - a[0];
  const dz = b[2] - a[2];
  const len = Math.hypot(dx, b[1] - a[1], dz);
  const ry = Math.atan2(-dz, dx);
  const n = Math.max(3, Math.round(len / (size * 1.6)));
  const cols = [RED, CREAM, GOLD, TEAL, 16743080, NAVY];
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const p = [a[0] + dx * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + dz * t];
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array([-size * 0.5, 0, 0, size * 0.5, 0, 0, 0, -size * 1.1, 0]), 3));
    g.setIndex([0, 2, 1]);
    g.computeVertexNormals();
    k.geo(g, doubleSided(cols[i % cols.length]), { p, r: [0, ry, 0] });
  }
}
function canStall(k, x, z, ry, s = 1) {
  const b = k.b.at({ p: [x, 0, z], r: [0, ry, 0], s });
  for (let i = 0; i < 6; i++) b.add(box(0.15, 1, 0.46), colorMat(i % 2 ? CREAM : RED, "satin"), { p: [-0.375 + i * 0.15, 0.5, 0] });
  b.add(rbox(0.98, 0.05, 0.2, 0.015), "wood.light", { p: [0, 1.025, 0.16] });
  b.add(box(0.84, 0.1, 0.26), colorMat(NAVY, "satin"), { p: [0, 1.05, -0.08] });
  b.add(box(0.86, 0.03, 0.28), "wood.mid", { p: [0, 1.115, -0.08] });
  for (const sx of [-1, 1]) for (let i = 0; i < 5; i++) b.add(box(0.06, 0.2, 0.06), colorMat(i % 2 ? CREAM : RED, "satin"), { p: [sx * 0.45, 1.1 + i * 0.2, -0.2] });
  b.add(box(0.84, 0.72, 0.03), colorMat(NAVY, "satin"), { p: [0, 1.5, -0.21] });
  b.add(box(0.86, 0.04, 0.05), colorMat(GOLD, "satin"), { p: [0, 1.87, -0.2] });
  b.add(rbox(1.02, 0.24, 0.06, 0.02), colorMat(RED, "satin"), { p: [0, 2.12, -0.2] });
  b.add(rbox(0.8, 0.12, 0.02, 0.01), colorMat(GOLD, "satin"), { p: [0, 2.12, -0.165] });
  for (let i = 0; i < 7; i++) b.add(bulb(0.035), glow(i % 2 ? BULB_PINK : BULB_WARM), { p: [-0.45 + i * 0.15, 2.27, -0.18] });
  const tins = [RED, TEAL, GOLD];
  let n = 0;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3 - r; c++) {
    const px = (c - (2 - r) / 2) * 0.14;
    const py = 1.13 + r * 0.19 + 0.09;
    b.add(new CylinderGeometry(0.065, 0.065, 0.18, 10, 1), colorMat(tins[n++ % 3], "gloss"), { p: [px, py, -0.06] });
    b.add(new CylinderGeometry(0.067, 0.067, 0.05, 10, 1, true), colorMat(CREAM, "satin"), { p: [px, py, -0.06] });
  }
  for (let i = 0; i < 3; i++) b.add(sphere(0.045, 8, 6), toy(i + 1), { p: [0.24 + i * 0.1, 1.095, 0.18] });
  k.solid([0.98 * s, 1 * s, 0.46 * s], [x, 0.5 * s, z], false);
  return { shelf: b.point([0, 1.13, -0.06]), ledge: b.point([0, 1.05, 0.16]) };
}
function highStriker(k, x, z, ry, h = 3.5) {
  const b = k.b.at({ p: [x, 0, z], r: [0, ry, 0] });
  b.add(box(0.95, 0.24, 0.8), "wood.mid", { p: [0, 0.12, 0.05] });
  b.add(new CylinderGeometry(0.2, 0.22, 0.1, 16), "rubber.black", { p: [0, 0.29, 0.22] });
  b.add(torus(0.2, 0.025, 4, 16).rotateX(PI / 2), colorMat(RED, "satin"), { p: [0, 0.34, 0.22] });
  const y0 = 0.4;
  const y1 = h - 0.75;
  const ramp = [4177754, 9425231, 15258944, 15901498, 15690544, RED, 12720219];
  const seg = (y1 - y0) / ramp.length;
  ramp.forEach((c, i) => b.add(box(0.5, seg - 0.03, 0.04), colorMat(c, "satin"), { p: [0, y0 + (i + 0.5) * seg, -0.16] }));
  b.add(box(0.62, y1 - y0 + 0.1, 0.03), colorMat(NAVY, "satin"), { p: [0, (y0 + y1) / 2, -0.19] });
  for (const sx of [-1, 1]) {
    b.add(box(0.07, h - 0.3, 0.07), colorMat(CREAM, "satin"), { p: [sx * 0.34, (h - 0.3) / 2 + 0.2, -0.17] });
    b.add(rod([sx * 0.06, y0, -0.08], [sx * 0.06, y1 + 0.1, -0.08], 0.012, 0.012, 6), "metal.chrome");
  }
  b.add(rbox(0.16, 0.08, 0.06, 0.02), glow(16734778), { p: [0, y0 + (y1 - y0) * 0.38, -0.07] });
  b.add(lathe([[0.02, 0], [0.13, 0.02], [0.12, 0.1], [0.07, 0.2], [0, 0.22]], 14), "metal.gold", { p: [0, y1 + 0.12, -0.1], r: [PI, 0, 0] });
  b.add(rbox(0.95, 0.42, 0.08, 0.03), colorMat(RED, "satin"), { p: [0, h - 0.25, -0.17] });
  b.add(rbox(0.75, 0.2, 0.02, 0.01), colorMat(GOLD, "satin"), { p: [0, h - 0.25, -0.12] });
  for (let i = 0; i < 9; i++) {
    const a = PI * (i / 8);
    b.add(bulb(0.04), glow(i % 2 ? BULB_PINK : BULB_WARM), { p: [-Math.cos(a) * 0.5, h - 0.25 + Math.sin(a) * 0.3, -0.12] });
  }
  b.add(rod([0.42, 0.24, 0.42], [0.36, 1.1, 0.3], 0.02, 0.02, 6), "wood.light");
  b.add(new CylinderGeometry(0.08, 0.08, 0.24, 10).rotateZ(PI / 2), "wood.mid", { p: [0.36, 1.12, 0.3] });
  k.solid([0.95, h, 0.8], [x, h / 2, z], false);
  return b.point([0, 0.34, 0.22]);
}
function flowerBed(k, x, z, len, seed) {
  const kerb = colorMat(10259576, "matte");
  for (const sx of [-1, 1]) k.geo(box(0.08, 0.14, len), kerb, { p: [x + sx * 0.36, 0.07, z] });
  for (const sz of [-1, 1]) k.geo(box(0.8, 0.14, 0.08), kerb, { p: [x, 0.07, z + sz * (len / 2 - 0.04)] });
  k.bgGeo(box(0.66, 0.1, len - 0.1), colorMat(5914154, "matte"), { p: [x, 0.06, z] });
  const n = Math.max(2, Math.round(len / 0.75));
  const leaf = colorMat([5147194, 6134332, 4160058][seed % 3], "flat");
  for (let i = 0; i < n; i++) {
    const pz = z - len / 2 + (i + 0.5) * len / n;
    k.geo(blob([0.32, 0.26, 0.34], { detail: 1, amp: 0.2, seed: seed + i }), leaf, { p: [x, 0.3, pz] });
    for (let j = 0; j < 4; j++) {
      const a = (seed + i * 4 + j) * 2.39;
      k.geo(sphere(0.05, 4, 3), toy(seed + i + j), { p: [x + Math.cos(a) * 0.22, 0.42 + j % 2 * 0.1, pz + Math.sin(a) * 0.24] });
    }
  }
}
function plaza(k, cx, cz, w, d) {
  const g = tileFloor(w, d, { tile: [0.8, 0.4], colors: [13214334, 12554344, 14070926, 11895907], grout: 8021584, stagger: true, seed: 5 });
  g.translate(cx, 0.06, cz);
  k.bgGeo(g, "vc.satin");
  for (const sz of [-1, 1]) k.bgGeo(box(w + 0.24, 0.08, 0.12), colorMat(10259576, "matte"), { p: [cx, 0.04, cz + sz * (d / 2 + 0.06)] });
  for (const sx of [-1, 1]) k.bgGeo(box(0.12, 0.08, d), colorMat(10259576, "matte"), { p: [cx + sx * (w / 2 + 0.06), 0.04, cz] });
}
function gondolaStand(k, x, z, pivotY) {
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 6; i++) k.geo(rod([x + sx * 0.95, pivotY * i / 6, z], [x + sx * 0.95, pivotY * (i + 1) / 6, z], 0.045, 0.045, 8), colorMat(i % 2 ? CREAM : RED, "satin"));
    k.geo(new CylinderGeometry(0.12, 0.14, 0.06, 12), "metal.dark", { p: [x + sx * 0.95, 0.03, z] });
  }
  k.geo(rod([x - 1, pivotY + 0.05, z], [x + 1, pivotY + 0.05, z], 0.05, 0.05, 8), "metal.dark");
  k.geo(rbox(1.5, 0.36, 0.06, 0.02), colorMat(NAVY, "satin"), { p: [x, pivotY + 0.35, z] });
  k.geo(rbox(1.2, 0.16, 0.02, 0.01), colorMat(GOLD, "satin"), { p: [x, pivotY + 0.35, z + 0.04] });
  for (let i = 0; i < 11; i++) {
    const t = i / 10;
    k.geo(bulb(0.035), glow(i % 2 ? BULB_PINK : BULB_WARM), { p: [x - 0.7 + 1.4 * t, pivotY + 0.56, z + 0.03] });
    k.geo(bulb(0.035), glow(i % 2 ? BULB_WARM : BULB_CYAN), { p: [x - 0.7 + 1.4 * t, pivotY + 0.14, z + 0.04] });
  }
}
const fairground = {
  fairground: {
    desc: "Sunny late-afternoon fairground: a 12 m ferris wheel (stopped, a gondola at the loading deck) with a boarding walkway, gate, operator console and a grid switchback of stainless queue rails on a paved plaza (you are the operator), a turning carousel with horses under a striped canopy, a row of carnival game booths with a can knockdown and high striker, a food truck and popcorn kiosk, festoon light strings on candy-striped poles, kerbed gravel paths, flowering bushes and pennant bunting over grass, picket fence, trees, rolling hills and a golden sky",
    tags: ["fairground", "funfair", "carnival", "ferris wheel", "carousel", "midway", "amusement park", "games", "booth", "ride", "operator", "outdoor"],
    theme: "carnival",
    size: [30, 30],
    params: { wheelSpeed: "ferris wheel turn speed in rad/s (default 0 = stopped with gondola 0 at the loading deck; try 0.05)", carouselSpeed: "carousel turn speed in rad/s (default 0.35)" },
    spots: {
      player: "ride operator spot behind the console, facing the boarding gate",
      work: "boarding gate latch at the top of the platform steps (the operator opens it)",
      customer: "next rider waiting at the foot of the steps",
      queue: "riders in the switchback queue rails (first = next to board)",
      ui: "left of the gate, eye height (ride panel / ticket count)",
      console: "operator console panel top (start / stop buttons, lever)",
      gondola: "floor of the gondola at the boarding position (wheel at rest)",
      platform: "boarding platform deck beside the gondola door",
      carousel: "carousel deck edge (boarding point)",
      booths: "game booth counter tops (list)",
      booth: "nearest game booth counter top (carnival games)",
      cans: "can-knockdown shelf",
      striker: "high striker pad",
      food: "food truck serving window / popcorn kiosk counter",
      entrance: "fairground entrance under the arch"
    },
    build(k) {
      const S = Math.max(k.w, k.d);
      const L = S / 2 - 0.5;
      const deckY = 0.6;
      const hy = deckY + 0.02 + GONDOLA_DROP + WHEEL.R;
      if (k.mr) {
        const player2 = [0, 0, 1.25];
        const gateZ2 = -0.5;
        k.spot("player", player2, k.yawTo(player2, [0, 0, gateZ2]));
        k.spot("console", operatorConsole(k, -0.78, 1, k.yawTo([-0.78, 0, 1], player2)));
        const deckH = 0.12;
        k.geo(rbox(1.7, deckH, 1.5, 0.02), colorMat(NAVY, "satin"), { p: [0, deckH / 2, gateZ2 - 0.78] });
        for (let i = 0; i < 8; i++) k.geo(box(0.2, 0.02, 1.46), i % 2 ? "wood.light" : "wood.mid", { p: [-0.7 + i * 0.2, deckH + 5e-3, gateZ2 - 0.78] });
        const gz = gateZ2 - 0.9;
        gondolaStand(k, 0, gz, deckH + GONDOLA_DROP);
        k.add(gondolaGroup(colorMat(RED, "gloss")), { p: [0, deckH + GONDOLA_DROP, gz] });
        for (const sx of [-1, 1]) {
          k.geo(rod([sx * 0.62, 0, gateZ2], [sx * 0.62, 1.1, gateZ2], 0.035, 0.035, 8), colorMat(GOLD, "satin"));
          k.geo(sphere(0.05, 8, 6), "metal.gold", { p: [sx * 0.62, 1.13, gateZ2] });
          for (let i = 0; i < 2; i++) k.geo(box(0.27, 0.07, 0.04), colorMat(i % 2 ? CREAM : RED, "satin"), { p: [sx * (0.46 - i * 0.28), 0.98, gateZ2] });
        }
        k.geo(box(0.1, 0.1, 0.08), "metal.dark", { p: [0, 0.98, gateZ2] });
        k.geo(sphere(0.025, 6, 4), glow(4185194), { p: [0, 1.05, gateZ2 + 0.03] });
        k.spot("work", [0, 0.98, gateZ2]);
        k.spot("gondola", [0, deckH + 0.02, gz]);
        k.spot("platform", [0.45, deckH, gz + 0.75]);
        queueRails(k, [[0.7, -0.4, 0.7, 0.5], [1.5, -0.4, 1.5, 0.5]], 0.45);
        k.spotList("queue", [[1.1, 0, -0.15], [1.1, 0, 0.35], [1.1, 0, 0.85]]);
        const cust2 = [0.35, 0, -0.05];
        k.spot("customer", cust2, k.yawTo(cust2, player2));
        k.spot("ui", [-0.85, 1.5, -0.35]);
        const cs2 = canStall(k, -1.45, -0.55, 0.9);
        k.spot("cans", cs2.shelf);
        k.spot("booth", cs2.ledge);
        const pad2 = highStriker(k, -1.35, -1.75, 0.45, 2.4);
        k.spot("striker", pad2);
        k.spotList("booths", [cs2.ledge, pad2]);
        k.spot("food", popcornKiosk(k, 1.95, -0.65, -PI / 2, 0.7));
        k.geo(new CylinderGeometry(0.42, 0.46, 0.7, 20), colorMat(RED, "satin"), { p: [1.35, 0.35, -1.95] });
        k.geo(new CylinderGeometry(0.48, 0.48, 0.04, 24), colorMat(CREAM, "satin"), { p: [1.35, 0.72, -1.95] });
        carousel(k, [1.35, 0.74, -1.95], 3.4, 0.11);
        k.spot("carousel", [1.35 - 0.37 * 0.7, 0.74 + 0.04, -1.95 + 0.37 * 0.7]);
        const pl = lightPole(k, -1.95, -2.35, 2.5);
        const pr = lightPole(k, 2.05, -2.55, 2.5);
        festoon(k, pl, pr, 0.3, [BULB_WARM, BULB_PINK, BULB_CYAN]);
        pennants(k, [pl[0], pl[1] - 0.35, pl[2]], [pr[0], pr[1] - 0.35, pr[2]], 0.25, 0.13);
        k.spot("entrance", [0, 0, 1.8]);
        k.hemi(16773340, 8022608, 1);
        k.sun(16769720, 1.8, [0.5, 0.8, 0.6], { span: 3 });
        return;
      }
      const hub = [0, hy, -14.2];
      const gateZ = -7.8;
      const player = [-0.2, 0, -3.1];
      k.sky(5209284, 16760454, 9414762, 160);
      hills(k, 68, 4, 11, 6261317, 8824922, 3);
      hills(k, 100, 9, 20, 9086648, 13158848, 8);
      k.terrain({ size: S + 34, res: 40, amp: 0.8, palette: "grass", flatRadius: S / 2 + 1, edgeDip: 0.6, seed: k.seed + 11 });
      plaza(k, 1.5, -4.9, 10.4, 6.2);
      ribbon(k, [[0, L + 2], [0, 8], [0, 2], [0, -1.6]], 3.2, 0.03);
      ribbon(k, [[5.4, -2.2], [4.7, 0.5], [4.6, 4], [4.6, 12.6]], 3, 0.035);
      ribbon(k, [[6.4, -5.2], [7.4, -5.6], [8, -5.9]], 2.4, 0.045);
      ribbon(k, [[-3.4, -4.6], [-4.8, -5.3], [-6, -5.9]], 2.4, 0.045);
      ribbon(k, [[0, 9.4], [-2.4, 9.6], [-4.6, 9.6]], 2.2, 0.04);
      ribbon(k, [[0, 4.6], [-2.4, 4.6], [-3.6, 4.6]], 2, 0.04);
      pad(k, 10, -7.6, 4.4, 0.05);
      pad(k, -7.2, -6.4, 3, 0.05);
      ferrisWheel(k, hub, hy);
      const deckBack = hub[2] - 1.6;
      const wideFront = hub[2] + 2.4;
      const deck = (w, z02, z1) => {
        const d = z02 - z1;
        const cz2 = (z02 + z1) / 2;
        k.geo(rbox(w, deckY, d, 0.03), colorMat(NAVY, "satin"), { p: [0, deckY / 2 - 0.02, cz2] });
        const n = Math.round(w / 0.2);
        for (let i = 0; i < n; i++) k.geo(box(0.19, 0.03, d - 0.04), i % 2 ? "wood.light" : "wood.mid", { p: [-w / 2 + 0.1 + i * 0.2, deckY, cz2] });
        k.solid([w, deckY, d], [0, deckY / 2, cz2]);
      };
      deck(5.2, wideFront, deckBack);
      deck(3, gateZ, wideFront);
      for (let i = 1; i <= 2; i++) {
        const y = deckY - i * 0.2;
        k.geo(rbox(2.4, y, 0.32, 0.02), "wood.mid", { p: [0, y / 2, gateZ + 0.15 + (i - 1) * 0.3] });
        k.geo(rbox(2.42, 0.03, 0.06, 5e-3), colorMat(GOLD, "satin"), { p: [0, y, gateZ + 0.28 + (i - 1) * 0.3] });
      }
      const deckRail = (a, b) => {
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const n = Math.max(1, Math.round(len / 1.1));
        for (let i = 0; i <= n; i++) {
          const x = a[0] + (b[0] - a[0]) * i / n;
          const z = a[1] + (b[1] - a[1]) * i / n;
          k.geo(rod([x, deckY, z], [x, deckY + 1.05, z], 0.03, 0.03, 8), "metal.chrome");
        }
        for (const y of [1.03, 0.55]) k.geo(rod([a[0], deckY + y, a[1]], [b[0], deckY + y, b[1]], 0.025, 0.025, 6), "metal.chrome");
      };
      for (const sx of [-1, 1]) {
        deckRail([sx * 1.45, gateZ - 0.05], [sx * 1.45, wideFront]);
        deckRail([sx * 1.45, wideFront], [sx * 2.55, wideFront]);
        deckRail([sx * 2.55, wideFront], [sx * 2.55, deckBack + 0.05]);
      }
      for (const sx of [-1, 1]) {
        k.geo(rod([sx * 1.2, deckY, gateZ - 0.05], [sx * 1.2, deckY + 1.15, gateZ - 0.05], 0.045, 0.045, 10), colorMat(GOLD, "satin"));
        k.geo(sphere(0.06, 8, 6), "metal.gold", { p: [sx * 1.2, deckY + 1.2, gateZ - 0.05] });
        for (let i = 0; i < 4; i++) k.geo(box(0.27, 0.08, 0.05), colorMat(i % 2 ? CREAM : RED, "satin"), { p: [sx * (1.04 - i * 0.28), deckY + 0.95, gateZ - 0.05] });
        k.geo(box(0.04, 0.5, 0.04), "metal.chrome", { p: [sx * 0.08, deckY + 0.7, gateZ - 0.05] });
        k.geo(box(0.04, 0.04, 1.02), "metal.chrome", { p: [sx * 0.62, deckY + 0.5, gateZ - 0.05], r: [0, PI / 2, 0] });
        k.geo(rod([sx * 1.45, deckY + 1.05, gateZ - 0.05], [sx * 1.2, deckY + 1.05, gateZ - 0.05], 0.025, 0.025, 6), "metal.chrome");
      }
      k.geo(box(0.14, 0.12, 0.1), "metal.dark", { p: [0, deckY + 0.95, gateZ - 0.05] });
      k.geo(sphere(0.03, 6, 4), glow(4185194), { p: [0, deckY + 1.03, gateZ - 0.01] });
      for (const sx of [-1, 1]) k.geo(rod([sx * 1.3, deckY, hub[2] + 1.15], [sx * 1.3, deckY + 2.5, hub[2] + 1.15], 0.05, 0.05, 8), colorMat(GOLD, "satin"));
      k.geo(rbox(2.8, 0.4, 0.08, 0.02), colorMat(RED, "satin"), { p: [0, deckY + 2.6, hub[2] + 1.15] });
      for (let i = 0; i < 13; i++) k.geo(bulb(0.045), glow(i % 2 ? BULB_PINK : BULB_WARM), { p: [-1.3 + i * 2.6 / 12, deckY + 2.85, hub[2] + 1.18] });
      k.spot("work", [0, deckY + 0.95, gateZ - 0.05]);
      k.spot("gondola", [0, deckY + 0.02, hub[2]]);
      k.spot("platform", [1, deckY, hub[2] + 1]);
      const face = k.yawTo(player, [0, 0, gateZ]);
      k.spot("player", player, face);
      const cx = player[0] + Math.sin(face + 1.4) * 0.75;
      const cz = player[2] + Math.cos(face + 1.4) * 0.75;
      k.spot("console", operatorConsole(k, cx, cz, k.yawTo([cx, 0, cz], player)));
      operatorHut(k, -3.9, -2.6, 0.6);
      k.spot("ui", [-1.9, 1.8, gateZ - 0.1]);
      heightBoard(k, -1.65, gateZ + 0.45, 0.2);
      const q0 = 1.6;
      const q1 = 5.6;
      const z0 = gateZ + 0.8;
      queueRails(k, [
        [q0, z0, q1, z0],
        [q0, z0 + 1, q1 - 1, z0 + 1],
        [q0 + 1, z0 + 2, q1, z0 + 2],
        [q0, z0 + 3, q1, z0 + 3],
        [q0, z0 + 1, q0, z0 + 3],
        [q1, z0, q1, z0 + 2]
      ]);
      const lane = (i) => z0 + 0.5 + i;
      const queue = [
        [q0 + 0.5, 0, lane(0)],
        [q0 + 1.5, 0, lane(0)],
        [q0 + 2.5, 0, lane(0)],
        [q0 + 3.5, 0, lane(0)],
        [q1 - 0.5, 0, lane(1)],
        [q1 - 1.5, 0, lane(1)],
        [q1 - 2.5, 0, lane(1)],
        [q1 - 3.5, 0, lane(1)],
        [q0 + 1, 0, lane(2)]
      ];
      k.spotList("queue", queue);
      const cust = [0.8, 0, gateZ + 1];
      k.spot("customer", cust, k.yawTo(cust, player));
      k.asset("signboard", { p: [q1 + 0.6, 0, z0 + 2.6], ry: -0.5 }, { variant: "aFrame", params: { text: "3 TICKETS" } });
      const cc = [10, 0, -7.6];
      carousel(k, cc, 3.4);
      k.solid([7, 3.2, 7], [cc[0], 1.6, cc[2]]);
      k.spot("carousel", [cc[0] - 2.9, 0.37, cc[2] + 1.7]);
      const booths = [];
      const bx = 7.1;
      booths.push(dartBooth(k, bx + 0.1, -1.2, -PI / 2, "rings"));
      booths.push(dartBooth(k, bx + 0.1, 2.1, -PI / 2));
      if (k.density > 0.5) booths.push(dartBooth(k, bx + 0.1, 5.4, -PI / 2, true));
      k.spotList("booths", booths);
      k.spot("booth", booths[0]);
      const cs = canStall(k, 6.7, 8.4, -PI / 2);
      k.spot("cans", cs.shelf);
      k.spot("striker", highStriker(k, 6.8, 11, -PI / 2));
      k.spot("food", popcornKiosk(k, -5.6, 9.6, PI / 2 + 0.25));
      foodStand(k, -8.4, -6.6, PI / 2);
      picnicTable(k, -6.2, -3.9, 0.25);
      picnicTable(k, -5, -8.8, -0.2);
      picnicTable(k, -5, 4.6, 0.1);
      for (const [z, len] of [[0.9, 2.2], [3.3, 1.6], [6.6, 2.4], [10.9, 2.4]]) for (const sx of [-1, 1]) flowerBed(k, sx * 2.1, z, len, Math.round(z * 3 + sx + 4));
      flowerBed(k, -3, -1, 1.6, 11);
      flowerBed(k, 6.95, -6.4, 1.6, 7);
      const poleZ = [12.5, 7.5, 2.5, -2.5];
      const west = poleZ.map((z) => lightPole(k, -4.3, z, 4.2));
      const east = poleZ.map((z) => lightPole(k, 5.5, z + 1.2, 4.2));
      for (let i = 0; i < poleZ.length; i++) {
        festoon(k, west[i], east[i], 0.55, i % 2 ? [BULB_WARM, BULB_PINK, BULB_CYAN] : [BULB_WARM, BULB_WARM, BULB_PINK]);
        if (i < poleZ.length - 1) {
          festoon(k, west[i], east[i + 1], 0.7);
          festoon(k, west[i], west[i + 1], 0.45);
          festoon(k, east[i], east[i + 1], 0.45);
        }
      }
      const pf1 = lightPole(k, -3.4, -8.9, 3.6);
      const pf2 = lightPole(k, 3.6, -9.2, 3.6);
      festoon(k, west[3], pf1, 0.5);
      festoon(k, east[3], pf2, 0.6);
      festoon(k, pf1, pf2, 0.6, [BULB_WARM, BULB_PINK, BULB_CYAN]);
      festoon(k, east[3], [cc[0] - 2.6, 3.15, cc[2] + 2.3], 0.5);
      festoon(k, west[3], [-7, 3.3, -5.8], 0.5);
      for (let i = 0; i < poleZ.length - 1; i++) pennants(k, [west[i + 1][0], west[i + 1][1] - 0.5, west[i + 1][2]], [east[i][0], east[i][1] - 0.5, east[i][2]], 0.6);
      entranceArch(k, L, 5.4);
      k.spot("entrance", [0, 0, L - 0.8]);
      picketFence(k, [-L, -L], [L, -L]);
      picketFence(k, [-L, -L], [-L, L]);
      picketFence(k, [L, -L], [L, L]);
      picketFence(k, [-L, L], [-3, L]);
      picketFence(k, [3, L], [L, L]);
      bench(k, -4.4, 10.6, PI / 2);
      bench(k, -4.5, -0.6, PI / 2);
      bench(k, -4.5, 7.6, PI / 2);
      k.asset("bin", { p: [-2.8, 0, -5.6], ry: 0.9 }, { variant: "trash" });
      k.instances("streetLamp", [{ p: [-3.6, 0, L - 1.2], ry: 0 }, { p: [3.6, 0, L - 1.2], ry: PI }], { variant: "gas" });
      balloonBunch(k, 2.9, L - 2.4);
      const crowd = (variant, seed, places) => k.instances("crowdMember", places.slice(0, k.n(places.length, 1)), { variant, seed });
      crowd("spectator", k.seed + 3, [{ p: [4.6, 0, -1], ry: PI / 2 }, { p: [6.6, 0, -3.6], ry: 2.2 }]);
      crowd("marketGoer", k.seed + 7, [{ p: [-1.6, 0, 6.5], ry: 0.4 }, { p: [1.2, 0, 2], ry: PI - 0.3 }]);
      crowd("spectator", k.seed + 19, [{ p: [4.4, 0, 2.4], ry: PI / 2 - 0.2 }, { p: [5.4, 0, 8.6], ry: PI / 2 }]);
      const qp = (i, yaw) => ({ p: queue[i], ry: yaw });
      crowd("spectator", k.seed + 23, [qp(5, -PI / 2), qp(7, -PI / 2), { p: [5.6, 0, 3], ry: PI / 2 }]);
      crowd("marketGoer", k.seed + 29, [qp(6, -PI / 2 + 0.3), qp(8, PI), { p: [5.7, 0, -0.6], ry: PI / 2 + 0.2 }]);
      for (let i = 0, tries = 0; i < k.n(30) && tries < 600; tries++) {
        const a = k.rnd() * TAU;
        const r = S / 2 + 2.5 + k.rnd() * 10;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        if (z > 0 && Math.abs(x) < 6) continue;
        lowTree(k, x, z, 0.9 + k.rnd() * 0.5, Math.floor(k.rnd() * 3), i);
        i++;
      }
      for (const [x, z] of [[-12.5, 12.5], [12.4, -12.6], [-12.6, -12.2], [11.8, 12.6]]) lowTree(k, x, z, 0.8, 0, Math.round(x + z + 20));
      k.env({ sky: 5932232, horizon: 16760454, ground: 6257980, background: 16105358, fog: { color: 15910042, near: 32, far: 115 }, ibl: 0.6 });
      k.hemi(12899058, 5926970, 0.8);
      k.sun(16763024, 2.3, [0.6, 0.38, 0.7], { span: 20, target: [0, 0, -2] });
      k.lamp([cc[0], 2.6, cc[2]], 16760944, 6, 9, 1.6);
      k.lamp([5.2, 3.2, 2.2], 16764810, 5, 10, 1.6);
      k.lamp([0, 2.8, gateZ + 0.8], 16767392, 4, 8, 1.6);
    }
  }
};
export {
  fairground
};
