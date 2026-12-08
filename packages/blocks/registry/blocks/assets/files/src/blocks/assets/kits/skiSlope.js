/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BoxGeometry, BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry, Group, CatmullRomCurve3, IcosahedronGeometry, Mesh, MeshBasicMaterial, Vector3 } from "@iwsdk/core";
import { box, merge, noise3, paint, rbox, rod } from "../core.js";
import { instanceObject, tileFloor } from "../kit-ctx.js";
import { M } from "../look.js";
import { colorMat, doubleSided } from "../look.js";
import { roof } from "../parts/arch.js";
import { labelPlate } from "../parts/controls.js";
const COURSES = ["slalom", "halfpipe", "jump", "bobsled"];
const clamp01 = (t) => Math.max(0, Math.min(1, t));
const sm = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
function grade(course, s) {
  if (s < 0) return 0.15 * sm(7, 20, -s);
  if (course === "jump") return 0.36 * sm(1, 4, s) * (1 - sm(17, 23, s)) + 0.6 * sm(19, 27, s) * (1 - sm(58, 70, s));
  return (0.36 * sm(0.4, 3.5, s) - 0.1 * sm(6, 16, s)) * (1 - sm(54, 66, s));
}
function profile(course) {
  const S0 = -140;
  const S1 = 180;
  const step = 0.25;
  const n = Math.round((S1 - S0) / step);
  const ys = new Float32Array(n + 1);
  const i0 = Math.round(-S0 / step);
  ys[i0] = 0;
  for (let i = i0 + 1; i <= n; i++) ys[i] = ys[i - 1] - grade(course, S0 + (i - 0.5) * step) * step;
  for (let i = i0 - 1; i >= 0; i--) ys[i] = ys[i + 1] + grade(course, S0 + (i + 0.5) * step) * step;
  return (s) => {
    const f = Math.max(0, Math.min(n - 1e-6, (s - S0) / step));
    const i = Math.floor(f);
    return ys[i] + (ys[i + 1] - ys[i]) * (f - i);
  };
}
function gridGeo(rows, color, flat = false) {
  const nr = rows.length;
  const nc = rows[0].length;
  const pos = [];
  const col = [];
  const idx = [];
  for (let i = 0; i < nr; i++)
    for (let j = 0; j < nc; j++) {
      const p = rows[i][j];
      pos.push(p[0], p[1], p[2]);
      const c = color ? color(i, j) : [1, 1, 1];
      col.push(c[0], c[1], c[2]);
    }
  for (let i = 0; i < nr - 1; i++)
    for (let j = 0; j < nc - 1; j++) {
      const a = i * nc + j;
      const b = a + nc;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  let g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  g.setIndex(idx);
  if (flat) g = g.toNonIndexed();
  g.computeVertexNormals();
  return g;
}
function walkable(k, g, name) {
  const m = new Mesh(g, new MeshBasicMaterial({ visible: false }));
  m.name = name;
  k.colliders.add(m);
}
const RED = 14165550;
const BLUE = 2056144;
const NET = 16737304;
const hex = (c) => `#${c.toString(16).padStart(6, "0")}`;
const YELLOW = 16765466;
const STEEL = 10134445;
const DARK = 2303531;
function pc(k, g, c, tf, bg = false) {
  const gg = paint(g, () => c);
  if (bg) k.bgGeo(gg, "vc.satin", tf);
  else k.geo(gg, "vc.satin", tf);
}
function sign(k, p, ry, w, h, text, bg, fg = "#ffffff", both = false) {
  const t = 0.05;
  pc(k, box(w + 0.12, h + 0.12, t), bg === 16777215 ? 15265008 : bg, { p, r: [0, ry, 0] });
  const off = (d) => [p[0] + Math.sin(ry) * d, p[1], p[2] + Math.cos(ry) * d];
  labelPlate(k.b.at({ p: off(t / 2 + 2e-3), r: [0, ry, 0] }), { w, h, text, bg: hex(bg), fg, plate: false });
  if (both) labelPlate(k.b.at({ p: off(-t / 2 - 2e-3), r: [0, ry + Math.PI, 0] }), { w, h, text, bg: hex(bg), fg, plate: false });
}
function gate(k, p, ry, c, s = 1) {
  const tf = (q) => ({ p: [p[0] + (Math.cos(ry) * q[0] + Math.sin(ry) * q[2]) * s, p[1] + q[1] * s, p[2] + (-Math.sin(ry) * q[0] + Math.cos(ry) * q[2]) * s], r: [0, ry, 0] });
  for (const sx of [-0.38, 0.38]) pc(k, new CylinderGeometry(0.016 * s, 0.018 * s, 1.85 * s, 6, 1), c, tf([sx, 0.9, 0]));
  pc(k, box(0.76 * s, 0.5 * s, 0.012 * s), c, tf([0, 1.42, 0]));
  pc(k, box(0.76 * s, 0.09 * s, 0.016 * s), 16777215, tf([0, 1.42, 0]));
}
const CROWD_LOOKS = [
  [RED, 15908884, 2830138, "down"],
  [BLUE, 16777215, 1842982, "up"],
  [2269290, RED, 3817292, "down"],
  [15908884, BLUE, 2303531, "down"],
  [15265010, RED, 2830138, "up"]
];
function lowCrowd(k, places) {
  const groups = CROWD_LOOKS.map(() => []);
  places.forEach((p, i) => groups[(i * 7 + Math.floor(i / 5)) % groups.length].push(p));
  groups.forEach((g, i) => {
    if (g.length) k.add(instanceObject(lowPerson(...CROWD_LOOKS[i]), g, "inst:lowCrowd"));
  });
}
function lowPerson(jacket, hat, pants, arms) {
  const parts = [];
  const add = (g, c, p, rz = 0) => {
    const gg = g.index ? g.toNonIndexed() : g;
    if (rz) gg.rotateZ(rz);
    gg.translate(p[0], p[1], p[2]);
    parts.push(paint(gg, () => c));
  };
  for (const sx of [-0.1, 0.1]) add(new BoxGeometry(0.15, 0.82, 0.18), pants, [sx, 0.41, 0]);
  for (const sx of [-0.1, 0.1]) add(new BoxGeometry(0.16, 0.1, 0.26), 2763310, [sx, 0.05, 0.04]);
  add(new BoxGeometry(0.44, 0.62, 0.26), jacket, [0, 1.13, 0]);
  add(new BoxGeometry(0.2, 0.08, 0.2), jacket, [0, 1.46, 0]);
  if (arms === "up") {
    add(new BoxGeometry(0.11, 0.6, 0.12), jacket, [-0.28, 1.48, 0], -0.35);
    add(new BoxGeometry(0.11, 0.6, 0.12), jacket, [0.28, 1.48, 0], 0.35);
  } else {
    add(new BoxGeometry(0.11, 0.58, 0.12), jacket, [-0.28, 1.12, 0], -0.08);
    add(new BoxGeometry(0.11, 0.58, 0.12), jacket, [0.28, 1.12, 0], 0.08);
  }
  add(new IcosahedronGeometry(0.12, 0), 15251606, [0, 1.6, 0]);
  add(new CylinderGeometry(0.105, 0.125, 0.12, 6, 1), hat, [0, 1.7, 0]);
  for (const g of parts) g.computeVertexNormals();
  const mesh = new Mesh(merge(parts, true), M("vc.matte"));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const grp = new Group();
  grp.add(mesh);
  return grp;
}
function startGate(k, x, y, z) {
  for (const sx of [-1, 1]) {
    const px = x + sx * 0.72;
    pc(k, rbox(0.16, 1.05, 0.16, 0.02), DARK, { p: [px, y + 0.525, z] });
    pc(k, rbox(0.2, 0.16, 0.2, 0.02), RED, { p: [px, y + 1.12, z] });
    k.geo(rbox(0.06, 0.04, 0.01, 5e-3), "glow.ok", { p: [px, y + 1.12, z + 0.105] });
    pc(k, rbox(0.34, 0.04, 0.34, 0.01), 1381653, { p: [px, y + 0.02, z] });
  }
  pc(k, rod([x - 0.66, y + 0.55, z], [x + 0.66, y + 0.55, z], 0.016, 0.016, 8), YELLOW);
}
function banner(k, x, y, z, w, text, bg, h = 3.2) {
  for (const sx of [-1, 1]) {
    pc(k, rod([x + sx * w / 2, y - 0.3, z], [x + sx * w / 2, y + h + 0.35, z], 0.06, 0.05, 10), STEEL);
    pc(k, box(0.36, 0.1, 0.36), DARK, { p: [x + sx * w / 2, y - 0.02, z] });
  }
  pc(k, rbox(w + 0.12, 0.09, 0.09, 0.02), STEEL, { p: [x, y + h + 0.36, z] });
  sign(k, [x, y + h, z], 0, w - 0.3, 0.62, text, bg, "#ffffff", true);
}
function startHut(k, x, y, z) {
  const W = 3;
  const D = 3.4;
  const H = 2.5;
  const b = k.b.at({ p: [x, y, z] });
  b.add(rbox(W + 0.3, 0.3, D + 0.3, 0.04), "stone.dark", { p: [0, 0.05, 0] });
  b.add(rbox(W, H, D, 0.05), "wood.mid", { p: [0, H / 2 + 0.2, 0] });
  for (let yy = 0.45; yy < H + 0.1; yy += 0.3) {
    b.add(box(W + 0.06, 0.05, 0.05), "wood.dark", { p: [0, yy, D / 2 + 0.015] });
    b.add(box(W + 0.06, 0.05, 0.05), "wood.dark", { p: [0, yy, -D / 2 - 0.015] });
    b.add(box(0.05, 0.05, D + 0.06), "wood.dark", { p: [W / 2 + 0.015, yy, 0] });
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(rbox(0.16, H + 0.1, 0.16, 0.03), "wood.dark", { p: [sx * W / 2, H / 2 + 0.2, sz * D / 2] });
  b.add(rbox(0.06, 0.9, 1.6, 0.02), "wood.painted", { p: [W / 2 + 0.03, 1.55, 0] });
  b.add(rbox(0.04, 0.74, 1.44, 0.01), "glow.warm", { p: [W / 2 + 0.05, 1.55, 0] });
  b.add(rbox(0.05, 0.74, 0.05, 0.01), "wood.painted", { p: [W / 2 + 0.08, 1.55, 0] });
  b.add(rbox(0.36, 0.06, 1.7, 0.02), "wood.dark", { p: [W / 2 + 0.18, 1.08, 0] });
  b.add(rbox(0.95, 2, 0.06, 0.02), colorMat(11022888, "satin"), { p: [0.5, 1.2, D / 2 + 0.04] });
  b.add(rbox(0.04, 0.04, 0.06, 0.01), "metal.brass", { p: [0.15, 1.2, D / 2 + 0.09] });
  const ov = 0.35;
  const rh = 1.2;
  const rb = b.at({ p: [0, H + 0.2, 0] });
  roof(rb, { type: "gable", w: W, d: D, h: rh, look: "wood.dark", overhang: ov, trim: "wood.mid" });
  const DD = D + ov * 2;
  const ang = Math.atan2(rh, DD / 2);
  const len = Math.hypot(DD / 2, rh);
  for (const s of [1, -1]) {
    rb.add(rbox(W + ov * 2 + 0.06, 0.16, len + 0.04, 0.07), "snow", { p: [0, rh / 2 + 0.03 + Math.cos(ang) * 0.1, s * DD / 4 + s * Math.sin(ang) * 0.1], r: [s * ang, 0, 0] });
  }
  rb.add(rbox(0.4, 1.3, 0.4, 0.03), "stone.dark", { p: [-0.8, 0.8, -0.6] });
  rb.add(rbox(0.5, 0.12, 0.5, 0.05), "snow", { p: [-0.8, 1.48, -0.6] });
  labelPlate(b.at({ p: [W / 2 + 0.08, 2.35, 0], r: [0, Math.PI / 2, 0] }), { w: 1.5, h: 0.32, text: "RACE OFFICE", bg: "#f4efe4", fg: "#7a2016", plate: "wood.dark", t: 0.03 });
  k.solid([W + 0.3, H + 1.4, D + 0.3], [x, y + 1.4, z]);
  return [x + 0.5, y, z + D / 2 + 0.5];
}
function bNet(k, pts, h, color = NET) {
  const rows = pts.map((p) => [[p[0], p[1] + 0.05, p[2]], [p[0], p[1] + h, p[2]]]);
  k.bgGeo(gridGeo(rows), doubleSided(colorMat(color, "cloth")));
  pts.forEach((p, i) => {
    if (i % 2 === 0) k.geo(rod([p[0], p[1] - 0.1, p[2]], [p[0], p[1] + h + 0.08, p[2]], 0.025, 0.022, 6), "plastic.dark");
  });
}
function piste(k, prof, s0, s1, half, lift = 0.09) {
  const rows = [];
  const nc = 28;
  for (let s = s0; s <= s1 + 1e-6; s += 1) {
    const row = [];
    for (let j = 0; j <= nc; j++) {
      const x = -half + 2 * half * j / nc;
      const edge = j === 0 || j === nc ? -0.06 : 0;
      row.push([x, prof(s) + lift + edge, -s]);
    }
    rows.push(row);
  }
  k.bgGeo(
    gridGeo(rows, (i, j) => {
      const x = -half + 2 * half * j / nc;
      const pass = Math.floor((x + half) / 2.9) % 2 === 0 ? 1 : 0.955;
      const v = pass * (0.985 + 0.02 * noise3(x * 0.12, 0, i * 0.08, 11));
      return [0.9 * v, 0.94 * v, Math.min(1, 1 * v * 1.03)];
    }),
    "vc.satin"
  );
}
function halfpipe(k, prof, s0, s1, dim = { F: 4, R: 4.6, deck: 3, step: 1.5 }) {
  const { F, R, deck, step } = dim;
  const lipH = R * 1.055;
  const half = [[0, 0, 0], [F * 0.5, 0, 0], [F, 0, 0]];
  for (let i = 1; i <= 10; i++) {
    const a = i / 10 * (Math.PI / 2);
    half.push([F + R * Math.sin(a), R * (1 - Math.cos(a)), i > 8 ? 2 : 1]);
  }
  half.push([F + R, lipH, 3], [F + R + R * 0.055, lipH, 3], [F + R + deck, lipH, 4], [F + R + deck + lipH * 1.7, -0.13 * R, 4]);
  const sec = [...half.slice(1).reverse().map(([x, y, t]) => [-x, y, t]), ...half];
  const rows = [];
  const ss = [];
  for (let s = s0; s <= s1 + 1e-6; s += step) {
    const y0 = prof(s) + 0.06;
    ss.push(s);
    rows.push(sec.map(([x, y]) => [x, y0 + y, -s]));
  }
  const g = gridGeo(rows, (i, j) => {
    const t = sec[j][2];
    const n = 0.96 + 0.05 * noise3(sec[j][0] * 0.5, 0, i * 0.4, 5);
    if (t === 2) return [0.2 * n, 0.42 * n, 0.85 * n];
    if (t === 0) return [0.86 * n, 0.9 * n, 0.97 * n];
    if (t === 1) return [0.92 * n, 0.95 * n, 1 * n];
    return [0.97 * n, 0.98 * n, 1 * n];
  });
  k.geo(g, "vc.satin");
  walkable(k, g, "kit-walk-halfpipe");
  for (const s of [ss[0], ss[ss.length - 1]]) {
    const y0 = prof(s) + 0.06;
    const cap = [sec.map(([x, y]) => [x, y0 + Math.max(0, y), -s]), sec.map(([x]) => [x, y0 - 0.05, -s])];
    k.geo(gridGeo(cap, () => [0.93, 0.95, 1]), doubleSided("vc.satin"));
  }
  const lips = [];
  for (let s = s0 + 6, i = 0; s < s1 - 3; s += 8, i++) lips.push([(i % 2 ? 1 : -1) * (F + R), prof(s) + 0.06 + lipH, -s]);
  return lips;
}
function lowPine(seed, far = false) {
  const parts = [];
  const col = (g, c) => paint(g.toNonIndexed(), () => new Color(c));
  const seg = far ? 5 : 7;
  const trunk = new CylinderGeometry(0.12, 0.18, 1.4, far ? 4 : 5, 1, true);
  trunk.translate(0, 0.7, 0);
  parts.push(col(trunk, 5913896));
  const greens = [2381372, 2909254, 2051382];
  const tiers = far ? [[1, 1.75, 2.6], [2.5, 1.2, 2.3]] : [[1, 1.7, 2.1], [2, 1.35, 1.7], [2.9, 1, 1.4]];
  tiers.forEach(([y, r, h], i) => {
    const c = new ConeGeometry(r, h, seg, 1, far);
    c.rotateY(seed * 0.7 + i);
    c.translate(0, y + h / 2, 0);
    parts.push(col(c, greens[(seed + i) % 3]));
    const sn = new ConeGeometry(r * 0.72, h * 0.62, seg, 1, true);
    sn.rotateY(seed * 0.7 + i + 0.2);
    sn.translate(0, y + h * 0.69, 0);
    parts.push(col(sn, 15922939));
  });
  for (const g of parts) g.computeVertexNormals();
  const mesh = new Mesh(merge(parts, true), M("vc.flat"));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const grp = new Group();
  grp.add(mesh);
  return grp;
}
function pennants(k, a, b) {
  const n = Math.max(3, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 0.4));
  const cols = [RED, BLUE, 15908884];
  pc(k, rod(a, b, 6e-3, 6e-3, 4), 1381653);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 0.02, a[2] + (b[2] - a[2]) * t];
    const tri = new ConeGeometry(0.13, 0.26, 3, 1);
    tri.rotateX(Math.PI);
    tri.scale(1, 1, 0.08);
    pc(k, tri, cols[i % 3], { p: [p[0], p[1] - 0.13, p[2]], r: [0, Math.atan2(b[0] - a[0], b[2] - a[2]) + Math.PI / 2, 0] });
  }
}
function skiRack(k, places, boards) {
  const cols = [RED, BLUE, 15908884, 2269290, 2238513];
  places.forEach((pl, i) => {
    const c = cols[i % cols.length];
    const [x, y0, z] = pl.p;
    const lean = 0.22;
    for (const dz of boards ? [0] : [-0.06, 0.06]) {
      const w = boards ? 0.27 : 0.08;
      pc(k, rbox(0.025, 1.6, w, 0.01), c, { p: [x + Math.sin(lean) * 0.8, y0 - 0.02, z + dz], r: [0, 0, lean] });
    }
  });
}
function snowmobile(k, p, ry) {
  const b = k.b.at({ p, r: [0, ry, 0] });
  const add = (g, c, q, r = [0, 0, 0]) => b.add(paint(g, () => c), "vc.satin", { p: q, r });
  add(rbox(0.62, 0.4, 1.7, 0.08), DARK, [0, 0.32, -0.45]);
  add(rbox(0.86, 0.42, 1.25, 0.14), RED, [0, 0.5, 0.75]);
  add(rbox(0.8, 0.3, 0.7, 0.12), RED, [0, 0.72, 0.65], [-0.35, 0, 0]);
  add(rbox(0.58, 0.18, 1, 0.07), 1382171, [0, 0.62, -0.45]);
  add(box(0.66, 0.32, 0.03), 10406120, [0, 0.98, 0.36], [-0.55, 0, 0]);
  add(rod([-0.38, 0.92, 0.2], [0.38, 0.92, 0.2], 0.018, 0.018, 6), DARK, [0, 0, 0]);
  add(box(0.5, 0.06, 0.1), 15921906, [0, 0.47, 1.38]);
  for (const sx of [-1, 1]) {
    add(box(0.13, 0.04, 1.1), DARK, [sx * 0.42, 0.04, 0.95]);
    add(box(0.13, 0.04, 0.22), DARK, [sx * 0.42, 0.1, 1.55], [0.5, 0, 0]);
    add(box(0.05, 0.3, 0.05), DARK, [sx * 0.42, 0.2, 0.95]);
  }
  for (let i = 0; i < 3; i++) add(new CylinderGeometry(0.12, 0.12, 0.5, 8, 1), DARK, [0, 0.13, -0.95 + i * 0.45], [0, 0, Math.PI / 2]);
}
function startSide(k, height) {
  const at = (x, z, lift = 0) => [x, height(x, z) + lift, z];
  snowmobile(k, at(5.4, 3.4), -2.4);
  for (const [x, z, sx, sz, h, ry] of [[8.6, -1.2, 2.6, 1.3, 0.55, 0.5], [4.6, 8.6, 1.8, 1, 0.4, -0.4], [10.6, 7.2, 3, 1.5, 0.7, 0.9], [7.2, 11.5, 2.2, 1.2, 0.5, 0.2], [3.6, -3.4, 1.6, 0.9, 0.35, -0.7]]) {
    const g = new IcosahedronGeometry(1, 1);
    g.scale(sx, h, sz);
    paint(g, (_x, y) => y < 0.1 * h ? 12899560 : 16054525);
    k.geo(g, "vc.satin", { p: at(x, z, -0.12 * h), r: [0, ry, 0] });
  }
  k.asset("snowPile", { p: at(3.9, -0.4, -0.05), ry: 0.9, s: 0.8 }, { variant: "pile" });
  for (let i = 0; i < 5; i++) {
    const x = 6.6 + i * 0.16;
    const z = 5.9 + i % 2 * 0.12;
    const c = i % 2 ? BLUE : RED;
    const lean = (i - 2) * 0.05;
    pc(k, new CylinderGeometry(0.016, 0.018, 1.8, 6, 1), c, { p: [x + lean * 0.9, height(x, z) + 0.82, z], r: [0, 0, -lean] });
  }
  pc(k, rbox(0.9, 0.32, 0.36, 0.1), 2303531, { p: at(7.3, 6.6, 0.12), r: [0, 0.4, 0] });
  for (let i = 0; i < 6; i++) {
    const x = 4.2 + i * 0.9;
    const z = -2.2 - i * 0.7;
    const y = height(x, z);
    pc(k, new CylinderGeometry(0.02, 0.022, 1.5, 5, 1), 14271098, { p: [x, y + 0.65, z] });
    pc(k, box(0.06, 0.3, 0.06), NET, { p: [x, y + 1.3, z] });
  }
}
const skiSlope = {
  skiSlope: {
    desc: "Alpine race slope: start plateau with a timber race office, start wand and START banner, a groomed piste down a pine valley with red / blue slalom gates and orange B-nets, chairlift, finish arch with crowd, fences and timing board, snowy peaks; params.course swaps in a halfpipe, a ski jump (inrun tower + landing hill) or a banked bobsled track",
    tags: ["ski", "slope", "slalom", "snowboard", "halfpipe", "ski jump", "bobsled", "winter", "snow", "alpine", "race", "mountain", "olympics", "outdoor"],
    theme: "snow",
    size: [26, 90],
    params: {
      course: "'slalom' (default) | 'halfpipe' | 'jump' | 'bobsled': which run is built down the slope"
    },
    spots: {
      player: "racer in the start area facing down the course (jump: on the inrun start platform; bobsled: behind the sled)",
      work: "the start: start wand centre (slalom), drop-in (halfpipe), takeoff lip (jump), the sled (bobsled)",
      customer: "starter / coach standing beside the start, facing the racer",
      queue: "racers waiting their turn behind the start (feet)",
      ui: "panel point beside the start, eye height, clear of the course",
      start: "start line centre on the snow",
      finish: "finish line centre under the arch",
      course: "run centre line from the start to the finish (list, on the snow / track floor)",
      gates: "slalom gate pass points (halfpipe: wall lips; jump: takeoff + K-point; bobsled: curve apexes)",
      hut: "race office door (feet)",
      takeoff: "jump takeoff lip (other courses: a steep mid-course point)",
      landing: "jump K-point on the landing hill (other courses: the finish run-out)",
      spectators: "crowd standing spots along the finish fences (feet)"
    },
    build(k) {
      const raw = String(k.param("course", "slalom"));
      const course = COURSES.includes(raw) ? raw : "slalom";
      if (k.mr) {
        buildMr(k, course);
        return;
      }
      const prof = profile(course);
      const W = course === "halfpipe" ? 21 : 13;
      const finishS = course === "jump" ? 80 : 74;
      const runoutS = finishS + 6;
      const fy = prof(finishS);
      const fz = -finishS;
      const height = (x, z) => {
        const s = -z;
        const ax = Math.abs(x);
        const e = Math.max(0, ax - W);
        const bank = 0.32 * Math.pow(e, 1.12);
        const wild = Math.max(sm(W - 1, W + 7, ax), sm(16, 30, -s));
        const n = ((noise3(x * 0.07, 0, z * 0.07, k.seed + 2) - 0.5) * 2.6 + (noise3(x * 0.25, 1, z * 0.25, k.seed + 5) - 0.5) * 0.7) * wild;
        return prof(s) + bank + n;
      };
      k.terrain({ size: [140, 280], res: 88, height, palette: "snow", seed: k.seed + 3 });
      const yLow = Math.min(fy, prof(170)) - 4;
      k.backdrop("skyDome", { p: [0, yLow, -50], s: 2.6 }, { variant: "day" });
      k.backdrop("horizonRing", { p: [0, yLow - 1, -50], s: 2.1 }, { variant: "mountains" });
      const course0 = [];
      const gates = [];
      let takeoff = [0, prof(40), -40];
      let landing = [0, prof(finishS + 4), -(finishS + 4)];
      let playerP = [0, 0.05, 2.5];
      let work = [0, 0.6, 0];
      let customerP = [1.95, 0.05, -0.2];
      let queue = k.line([1, 0.05, 4.4], [0.15, 0, 1.1], 3);
      let ui = [-2.1, 1.75, -0.6];
      let hutP = [-5.4, 0, 1.6];
      let startY = 0.05;
      let startS = 0;
      const forbid = [];
      if (course === "slalom" || course === "halfpipe") {
        const z0 = -0.5;
        const z1 = 7.4;
        const dw = 4.6;
        k.geo(tileFloor(dw, z1 - z0, { tile: [0.18, z1 - z0], colors: [10185280, 9067059, 11040586], grout: 3810840, gap: 0.01, seed: 4 }), "vc.satin", { p: [0, 0.05, (z0 + z1) / 2] });
        k.geo(rbox(dw + 0.2, 0.25, z1 - z0 + 0.2, 0.03), "wood.dark", { p: [0, -0.1, (z0 + z1) / 2] });
        for (const sx of [-1, 1]) {
          const x = sx * dw / 2;
          for (let z = z0 + 0.6; z <= z1 - 0.2; z += 1.6) k.geo(box(0.09, 1.05, 0.09), "wood.dark", { p: [x, 0.55, z] });
          k.geo(rbox(0.1, 0.07, z1 - z0 - 0.6, 0.02), "wood.mid", { p: [x, 1.08, (z0 + z1) / 2 + 0.2] });
          k.geo(rbox(0.06, 0.05, z1 - z0 - 0.6, 0.015), "wood.mid", { p: [x, 0.6, (z0 + z1) / 2 + 0.2] });
        }
        startGate(k, 0, 0.05, 0);
        banner(k, 0, prof(5), -5, 7.4, "START", RED, 3.6);
        for (const sx of [-1, 1]) pennants(k, [sx * dw / 2, 1.12, z0 + 0.6], [sx * dw / 2, 1.12, z1 - 0.3]);
        if (course === "slalom") {
          piste(k, prof, 0.5, runoutS + 10, 9.6);
          let i = 0;
          for (let s = 8; s < finishS - 9; s += 6.8, i++) {
            const x = (i % 2 ? 1 : -1) * (2.4 + k.range(0, 0.9));
            const p = [x, prof(s) + 0.05, -s];
            gate(k, p, k.range(-0.15, 0.15), i % 2 ? BLUE : RED);
            gates.push([x, p[1] + 0.9, p[2]]);
          }
          for (const sx of [-1, 1]) {
            const pts = [];
            for (let s = 6; s <= finishS - 6; s += 3) pts.push([sx * 10.4, prof(s), -s]);
            bNet(k, pts, 1.35);
          }
          for (let s = 20, j = 0; s < finishS - 12; s += 20, j++) {
            for (const sx of [-1, 1]) {
              const y = prof(s);
              pc(k, box(2.4, 0.7, 0.06), j % 2 ? BLUE : RED, { p: [sx * 11.2, y + 0.45, -s], r: [0, sx * 1.2, 0] });
              pc(k, box(2, 0.16, 0.065), 16777215, { p: [sx * 11.2, y + 0.5, -s], r: [0, sx * 1.2, 0] });
            }
          }
        } else {
          const lips = halfpipe(k, prof, 10, 62);
          gates.push(...lips);
          piste(k, prof, 0.5, 10.5, 7.5);
          piste(k, prof, 61, runoutS + 10, 9.6);
          work = [0, prof(10) + 0.1, -10];
          takeoff = lips[2] ?? takeoff;
          forbid.push((x) => Math.abs(x) < 21);
          const fans = [];
          for (let s = 16; s < 60; s += 4.5)
            for (const sx of [-1, 1]) {
              if (k.chance(0.5)) continue;
              const x = sx * k.range(10.2, 11.4);
              fans.push({ p: [x, prof(s) + 0.06 + 4.6 * 1.055, -s], ry: -sx * (Math.PI / 2) + k.range(-0.3, 0.3) });
            }
          lowCrowd(k, fans);
          for (const sx of [-1, 1])
            for (let s = 14, j = 0; s < 62; s += 6, j++)
              pc(k, box(0.05, 0.7, 2.4), j % 2 ? RED : BLUE, { p: [sx * 11.65, prof(s) + 0.06 + 4.6 * 1.055 + 0.35, -s] });
        }
        for (let s = -2; s <= finishS + 2; s += 6) course0.push([0, prof(s) + 0.09, -s]);
        hutP = [-5.2, 0, 1.4];
      } else if (course === "jump") {
        const H0 = 6;
        const inrunEnd = 22;
        const gi = (s) => 0.66 * sm(1.6, 3.6, s) - (0.66 - 0.17) * sm(12, 20, s);
        const yIn = [];
        const ds = 0.5;
        let yy = H0;
        for (let s = 0; s <= inrunEnd + 1; s += ds) {
          yIn.push(yy);
          yy -= gi(s + ds / 2) * ds;
        }
        const inY = (s) => {
          const f = Math.max(0, Math.min(yIn.length - 1.001, s / ds));
          const i = Math.floor(f);
          return yIn[i] + (yIn[i + 1] - yIn[i]) * (f - i);
        };
        const half = 1.3;
        const rows = [];
        const cols = [-half, -0.62, -0.51, -0.31, -0.2, 0.2, 0.31, 0.51, 0.62, half];
        for (let s = 1.2; s <= inrunEnd + 1e-6; s += 0.5) rows.push(cols.map((x) => [x, inY(s) + 0.03, -s]));
        const deckG = gridGeo(rows, (_i, j) => Math.abs(Math.abs(cols[j]) - 0.41) < 0.12 ? [0.55, 0.72, 0.9] : [0.95, 0.97, 1]);
        k.geo(deckG, "vc.gloss");
        walkable(k, deckG, "kit-walk-inrun");
        for (let s = 1.2; s < inrunEnd; s += 1) {
          const y0 = inY(s);
          const y1 = inY(s + 1);
          const pitch = Math.atan2(y0 - y1, 1);
          const my = (y0 + y1) / 2;
          const mz = -(s + 0.5);
          k.geo(box(2 * half + 0.1, 0.35, 1.02), "wood.mid", { p: [0, my - 0.17, mz], r: [-pitch, 0, 0] });
          for (const sx of [-1, 1]) k.geo(box(0.08, 0.55, 1.02), colorMat(BLUE, "satin"), { p: [sx * (half + 0.02), my + 0.22, mz], r: [-pitch, 0, 0] });
        }
        for (let s = 3; s < inrunEnd; s += 2.2) {
          const top = inY(s) - 0.36;
          for (const sx of [-1, 1]) {
            const x = sx * 1.1;
            const g2 = height(x, -s);
            if (top - g2 > 0.3) k.geo(box(0.2, top - g2 + 0.3, 0.2), "wood.dark", { p: [x, (top + g2) / 2 - 0.15, -s] });
          }
          const g = height(0, -s);
          if (top - g > 1.5) {
            k.geo(box(2.3, 0.14, 0.14), "wood.dark", { p: [0, (top + g) / 2, -s] });
            k.geo(box(Math.hypot(2.2, top - g), 0.1, 0.1), "wood.dark", { p: [0, (top + g) / 2, -s + 0.1], r: [0, 0, Math.atan2(top - g, 2.2)] });
          }
        }
        const lipY = inY(inrunEnd);
        k.geo(rbox(2 * half + 0.3, 0.6, 0.3, 0.04), "wood.dark", { p: [0, lipY - 0.3, -inrunEnd - 0.1] });
        k.geo(rbox(2 * half + 0.32, 0.06, 0.32, 0.02), colorMat(RED, "satin"), { p: [0, lipY + 0.01, -inrunEnd - 0.1] });
        takeoff = [0, lipY, -inrunEnd];
        work = [0, lipY, -inrunEnd];
        const pz0 = -1.2;
        const pz1 = 4;
        const pw = 4.2;
        const pzc = (pz0 + pz1) / 2;
        k.geo(tileFloor(pw, pz1 - pz0, { tile: [0.18, pz1 - pz0], colors: [10185280, 9067059, 11040586], grout: 3810840, gap: 0.01, seed: 7 }), "vc.satin", { p: [0, H0 + 0.02, pzc] });
        k.geo(rbox(pw + 0.2, 0.3, pz1 - pz0 + 0.2, 0.03), "wood.dark", { p: [0, H0 - 0.15, pzc] });
        walkable(k, new BoxGeometry(pw, 0.1, pz1 - pz0).translate(0, H0 - 0.03, pzc), "kit-walk-platform");
        k.solid([pw, 0.3, pz1 - pz0], [0, H0 - 0.15, pzc]);
        for (const sx of [-1, 1])
          for (const z of [pz0 + 0.2, pzc, pz1 - 0.2]) {
            const x = sx * (pw / 2 - 0.2);
            const g = height(x, z);
            k.geo(rbox(0.26, H0 - g + 0.2, 0.26, 0.03), "wood.dark", { p: [x, (H0 + g) / 2 - 0.2, z] });
          }
        for (const yb of [1.6, 3.6]) {
          k.geo(rbox(pw, 0.14, 0.14, 0.02), "wood.dark", { p: [0, yb, pz1 - 0.2] });
          for (const sx of [-1, 1]) k.geo(rbox(0.14, 0.14, pz1 - pz0, 0.02), "wood.dark", { p: [sx * (pw / 2 - 0.2), yb, pzc] });
        }
        for (const sx of [-1, 1]) {
          for (let z = pz0 + 0.3; z <= pz1; z += 1.2) k.geo(box(0.08, 1.05, 0.08), "wood.dark", { p: [sx * pw * 0.5, H0 + 0.55, z] });
          k.geo(rbox(0.1, 0.07, pz1 - pz0, 0.02), "wood.mid", { p: [sx * pw * 0.5, H0 + 1.08, pzc] });
        }
        k.geo(rbox(pw, 0.07, 0.1, 0.02), "wood.mid", { p: [0, H0 + 1.08, pz1] });
        for (let i = 0; i < 20; i++) k.geo(box(1, 0.06, 0.3), "wood.mid", { p: [pw / 2 + 0.6, H0 - (i + 1) * (H0 / 20), pz0 + 0.3 + i * 0.27] });
        k.geo(rod([pw / 2 + 1.1, H0 + 0.9, pz0 + 0.3], [pw / 2 + 1.1, 0.9, pz0 + 0.3 + 19 * 0.27], 0.03, 0.03, 6), "wood.dark");
        k.geo(rod([-1.1, H0 + 0.5, -1.2], [1.1, H0 + 0.5, -1.2], 0.025, 0.025, 8), colorMat(16765466, "plastic"));
        banner(k, 0, H0, -1.3, 4, "START", BLUE, 3.2);
        piste(k, prof, 18, runoutS + 12, 11);
        const lineAt = (s, color) => {
          const r = [];
          for (const s2 of [s - 0.18, s + 0.18]) {
            const row = [];
            for (let j = 0; j <= 10; j++) row.push([-10 + j * 2, prof(s2) + 0.13, -s2]);
            r.push(row);
          }
          k.bgGeo(gridGeo(r, () => [(color >> 16 & 255) / 255, (color >> 8 & 255) / 255, (color & 255) / 255]), "vc.satin");
        };
        lineAt(44, BLUE);
        lineAt(54, RED);
        lineAt(62, 2795594);
        for (let s = 34, j = 0; s <= 66; s += 8, j++) {
          for (const sx of [-1, 1]) {
            const y = prof(s);
            labelPlate(k.b.at({ p: [sx * 10.9, y + 0.7, -s], r: [0, -sx * Math.PI * 0.42, 0] }), { w: 0.7, h: 0.45, text: String(60 + j * 10), bg: "#ffffff", fg: "#13305e", plate: colorMat(BLUE, "satin"), t: 0.03 });
            k.geo(rod([sx * 10.9, y - 0.1, -s], [sx * 10.9, y + 0.5, -s], 0.03, 0.03, 6), "metal.brushed");
          }
        }
        for (const sx of [-1, 1]) {
          const pts = [];
          for (let s = 22; s <= finishS - 4; s += 3) pts.push([sx * 11.6, prof(s), -s]);
          bNet(k, pts, 1.2, 2781136);
        }
        landing = [0, prof(54), -54];
        gates.push(takeoff, landing);
        for (let s = 0; s <= inrunEnd; s += 4) course0.push([0, inY(s) + 0.03, -s]);
        for (let s = 30; s <= finishS + 2; s += 8) course0.push([0, prof(s) + 0.1, -s]);
        playerP = [0, H0 + 0.02, 0.1];
        customerP = [1.45, H0 + 0.02, -0.5];
        queue = k.line([-1.2, H0 + 0.02, 1.6], [0.45, 0, 0.75], 3);
        ui = [-2.4, H0 + 1.75, -0.4];
        hutP = [-5.4, 0, 3.5];
        startY = H0 + 0.02;
        startS = 1.2;
      } else {
        const ctrl = [[0, 6], [0, -3], [-2, -10], [-6, -17], [-6.5, -26], [-1, -33], [5.5, -40], [6.5, -49], [1, -56], [-4, -63], [-2, -70], [0, -77], [0, -88]];
        const curve = new CatmullRomCurve3(ctrl.map(([x, z]) => new Vector3(x, 0, z)));
        const N = 260;
        const pts = [];
        const tans = [];
        for (let i = 0; i <= N; i++) {
          const p = curve.getPointAt(i / N);
          p.y = prof(-p.z) + 0.05;
          pts.push(p);
          tans.push(curve.getTangentAt(i / N));
        }
        const bank = pts.map((_, i) => {
          const a = tans[Math.max(0, i - 3)];
          const b = tans[Math.min(N, i + 3)];
          return Math.max(-0.95, Math.min(0.95, (a.x * b.z - a.z * b.x) * 2.4));
        });
        const bankS = bank.map((_, i) => {
          let t = 0;
          let n = 0;
          for (let j = Math.max(0, i - 6); j <= Math.min(N, i + 6); j++, n++) t += bank[j];
          return t / n;
        });
        const sec = [
          [-1.05, -0.7, 0],
          [-1.05, 1.1, 0],
          [-0.82, 1.1, 1],
          [-0.82, 0.32, 2],
          [-0.72, 0.12, 2],
          [-0.45, 0.02, 2],
          [0, 0, 3],
          [0.45, 0.02, 2],
          [0.72, 0.12, 2],
          [0.82, 0.32, 2],
          [0.82, 1.1, 1],
          [1.05, 1.1, 0],
          [1.05, -0.7, 0]
        ];
        const rows = [];
        const up = new Vector3(0, 1, 0);
        for (let i = 0; i <= N; i++) {
          const T = tans[i];
          const side = new Vector3(-T.z, 0, T.x).normalize();
          const b = bankS[i];
          const sideB = side.clone().multiplyScalar(Math.cos(b)).addScaledVector(up, Math.sin(b));
          const upB = up.clone().multiplyScalar(Math.cos(b)).addScaledVector(side, -Math.sin(b));
          const p = pts[i];
          rows.push(
            sec.map(([u, v]) => {
              const vv = v + (u * b < 0 && v > 0.5 ? Math.abs(b) * 1.3 : 0);
              const raise = v >= 0 ? Math.abs(b) * 0.55 : 0;
              return [p.x + sideB.x * u + upB.x * vv, p.y + sideB.y * u + upB.y * vv + raise, p.z + sideB.z * u + upB.z * vv];
            })
          );
        }
        const g = gridGeo(
          rows,
          (i, j) => {
            const t = sec[j][2];
            const n = 0.97 + 0.04 * noise3(i * 0.2, j, 0, 3);
            if (t === 0) return [0.9 * n, 0.91 * n, 0.93 * n];
            if (t === 1) return j < 6 ? [0.85, 0.16, 0.18] : [0.12, 0.36, 0.8];
            if (t === 3) return [0.72 * n, 0.85 * n, 0.95 * n];
            return [0.84 * n, 0.92 * n, 0.98 * n];
          },
          true
        );
        k.geo(g, "vc.gloss");
        walkable(k, g, "kit-walk-track");
        for (let i = 0; i <= N; i += 20) course0.push([pts[i].x, pts[i].y + 0.02, pts[i].z]);
        for (let i = 10; i < N - 10; i++) {
          const a = Math.abs(bankS[i]);
          if (a > 0.35 && a >= Math.abs(bankS[i - 1]) && a >= Math.abs(bankS[i + 1])) gates.push([pts[i].x, pts[i].y + 0.1, pts[i].z]);
        }
        const steep = Math.round(N * 0.45);
        takeoff = [pts[steep].x, pts[steep].y, pts[steep].z];
        k.asset("bobsled", { p: [0, 0.05, 0.6], ry: Math.PI });
        work = [0, 0.6, 0.6];
        playerP = [0, 0.05, 3.4];
        customerP = [1.75, 0.05, 0.4];
        queue = k.line([2.1, 0.05, 5.2], [0.1, 0, 1.1], 3);
        ui = [-2.2, 1.75, 0.4];
        for (const sx of [-1, 1]) for (const z of [-1.2, 5.2]) k.geo(rod([sx * 1.7, -0.2, z], [sx * 1.7, 3, z], 0.07, 0.06, 10), "wood.dark");
        k.geo(rbox(4.2, 0.12, 7.4, 0.03), "wood.dark", { p: [0, 3.05, 2], r: [0.04, 0, 0] });
        k.geo(rbox(4.4, 0.16, 7.6, 0.08), "snow", { p: [0, 3.18, 2], r: [0.04, 0, 0] });
        labelPlate(k.b.at({ p: [0, 2.6, -1.25] }), { w: 2.6, h: 0.5, text: "START", bg: hex(RED), fg: "#ffffff", plate: colorMat(RED, "satin"), t: 0.04 });
        labelPlate(k.b.at({ p: [0, 2.6, -1.33], r: [0, Math.PI, 0] }), { w: 2.6, h: 0.5, text: "START", bg: hex(RED), fg: "#ffffff", plate: false });
        k.geo(tileFloor(1.2, 7, { tile: [0.18, 7], colors: [10185280, 9067059], grout: 3810840, gap: 0.01 }), "vc.satin", { p: [2, 0.05, 2.5] });
        hutP = [-5.2, 0, 2.2];
        startS = -0.6;
        forbid.push((x, z) => {
          for (let i = 0; i <= N; i += 4) if (Math.hypot(pts[i].x - x, pts[i].z - z) < 4.5) return true;
          return false;
        });
        piste(k, prof, 92, runoutS + 12, 8);
      }
      const door = startHut(k, hutP[0], hutP[1], hutP[2]);
      k.lamp([hutP[0] + 2.4, 2.2, hutP[2]], 16757866, 4, 7, 1.6);
      const skiPlaces = [];
      for (let i = 0; i < 4; i++) skiPlaces.push({ p: [hutP[0] + 1.75, 0.82, hutP[2] - 1 + i * 0.6], rx: -Math.PI / 2 + 0.22, ry: Math.PI / 2 });
      k.geo(rbox(0.1, 0.1, 2.6, 0.02), "wood.dark", { p: [hutP[0] + 2, 1.25, hutP[2] - 0.1] });
      for (const dz of [-1.3, 1.1]) k.geo(rbox(0.1, 1.3, 0.1, 0.02), "wood.dark", { p: [hutP[0] + 2, 0.6, hutP[2] + dz] });
      skiRack(k, skiPlaces, course === "halfpipe");
      k.asset("snowPile", { p: [hutP[0] - 1.6, height(hutP[0] - 1.6, hutP[2] + 3.4), hutP[2] + 3.4], ry: 0.6 }, { variant: "pile" });
      k.asset("snowman", { p: [hutP[0] + 0.6, 0, hutP[2] + 3.6], ry: 0.5 }, { variant: "scarf" });
      k.asset("guideCoach", { p: customerP, ry: k.yawTo(customerP, playerP) }, { variant: "fitnessCoach", state: { pose: "idle" } });
      if (course !== "jump") startSide(k, height);
      k.instances("crowdMember", queue.map((q) => ({ p: q, ry: Math.PI })), { variant: "spectator", seed: 21 });
      if (course !== "jump") k.asset("signboard", { p: [2.9, 0, 1.6], ry: -Math.PI / 2 }, { variant: "aFrame", params: { text: course === "bobsled" ? "TRACK OPEN" : "RACE DAY" } });
      const fx = course === "bobsled" ? 4.5 : 9;
      const aw = Math.min(fx - 1.2, 6.6);
      const ah = course === "bobsled" ? 4.6 : 6.4;
      const ay = fy + 0.06;
      for (const sx of [-1, 1]) {
        const lx = sx * aw;
        pc(k, box(0.8, ah, 0.8), STEEL, { p: [lx, ay + ah / 2 - 0.2, fz] });
        pc(k, box(0.86, 2.4, 0.86), RED, { p: [lx, ay + 1.7, fz] });
        pc(k, box(0.88, 0.2, 0.88), 16777215, { p: [lx, ay + 3, fz] });
        pc(k, box(1.3, 0.24, 1.3), DARK, { p: [lx, ay + 0.06, fz] });
        pc(k, box(0.1, 1, 0.1), DARK, { p: [sx * (aw - 0.7), ay + 0.5, fz] });
        pc(k, box(0.18, 0.14, 0.18), YELLOW, { p: [sx * (aw - 0.7), ay + 1.05, fz] });
      }
      pc(k, box(2 * aw + 0.8, 1.2, 0.8), STEEL, { p: [0, ay + ah - 0.2, fz] });
      sign(k, [0, ay + ah - 0.2, fz + 0.43], 0, 2 * aw - 1.6, 1, "FINISH", RED, "#ffffff");
      sign(k, [0, ay + ah - 0.2, fz - 0.43], Math.PI, 2 * aw - 1.6, 1, "FINISH", RED, "#ffffff");
      for (const sx of [-1, 1]) pc(k, box(0.12, 0.7, 0.12), DARK, { p: [sx * 1.4, ay + ah + 0.65, fz] });
      sign(k, [0, ay + ah + 1.35, fz + 0.03], 0, 3.4, 0.95, "0:47.32", 1118999, "#ffb020");
      for (let r = 0; r < 2; r++)
        for (let x = -aw + 0.25 + r * 0.5; x < aw; x += 1) pc(k, box(0.5, 0.02, 0.5), 1382171, { p: [x, fy + 0.11, fz - 0.25 + r * 0.5] });
      const fence = [];
      const people = [];
      const spect = [];
      const front = [[], []];
      for (const sx of [-1, 1]) {
        for (let s = finishS - 10; s <= finishS + 12; s += 2) {
          fence.push([[sx * fx, prof(s), -s], 0]);
          for (let r = 0; r < 3; r++) {
            if (k.chance(r === 0 ? 0.15 : 0.45)) continue;
            const x = sx * (fx + 0.75 + r * 0.75 + k.range(0, 0.25));
            const z = -s + k.range(-0.5, 0.5);
            const p = [x, height(x, z), z];
            people.push({ p, ry: -sx * Math.PI / 2 + k.range(-0.4, 0.4), s: k.range(0.94, 1.06) });
            if (r === 0 && s > finishS - 6) front[sx < 0 ? 0 : 1].push(p);
          }
        }
      }
      for (let i = 0; i < 4; i++) for (const f of front) if (f[i * 2]) spect.push(f[i * 2]);
      for (let x = -fx + 1; x < fx; x += 2) {
        const s = finishS + 13;
        fence.push([[x, prof(s), -s], Math.PI / 2]);
        if (Math.abs(x) > 2 && k.chance(0.7)) {
          const z = -s - 0.8 - k.range(0, 0.4);
          people.push({ p: [x, height(x, z), z], ry: k.range(-0.3, 0.3), s: k.range(0.94, 1.06) });
        }
      }
      fence.forEach(([p, ry]) => {
        pc(k, box(0.05, 1.1, 0.05), STEEL, { p: [p[0], p[1] + 0.45, p[2]] });
        pc(k, box(0.04, 0.04, 2), STEEL, { p: [p[0], p[1] + 1, p[2]], r: [0, ry, 0] });
      });
      for (const sx of [-1, 1])
        for (let s = finishS - 9, j = 0; s < finishS + 12; s += 2, j++)
          pc(k, box(0.03, 0.6, 1.9), j % 3 === 0 ? 16777215 : j % 3 === 1 ? RED : BLUE, { p: [sx * (fx - 0.05), prof(s + 1) + 0.55, -s - 1] });
      for (let x = -fx + 2, j = 0; x < fx; x += 2, j++) pc(k, box(1.9, 0.6, 0.03), j % 2 ? BLUE : RED, { p: [x, prof(finishS + 13) + 0.55, -finishS - 12.95] });
      lowCrowd(k, people);
      k.asset("scoreboard", { p: [fx + 4.5, prof(finishS + 4), fz - 4], ry: -0.5, s: 1.5 }, { variant: "arena", state: { clock: 47.32 } });
      forbid.push((x, z) => Math.abs(x) < fx + 14 && -z > finishS - 12 && -z < finishS + 20);
      const LX = 25;
      const towers = [];
      for (let z = 24; z >= -120; z -= 18) towers.push([LX, height(LX, z), z]);
      towers.forEach(([x, y, z]) => {
        pc(k, rod([x, y - 0.5, z], [x, y + 9, z], 0.32, 0.24, 10), STEEL);
        pc(k, box(5, 0.3, 0.4), STEEL, { p: [x, y + 9.1, z] });
        for (const sx of [-1, 1]) pc(k, box(0.5, 0.5, 1.4), DARK, { p: [x + sx * 2.2, y + 8.9, z] });
      });
      for (const sx of [-1, 1]) {
        for (let i = 0; i < towers.length - 1; i++) {
          const a = towers[i];
          const b = towers[i + 1];
          const A = [a[0] + sx * 2.2, a[1] + 8.65, a[2]];
          const B2 = [b[0] + sx * 2.2, b[1] + 8.65, b[2]];
          pc(k, rod(A, B2, 0.03, 0.03, 4), DARK, void 0, true);
          for (const t of [0.33, 0.8]) {
            const c = [A[0], A[1] + (B2[1] - A[1]) * t - 0.25, A[2] + (B2[2] - A[2]) * t];
            pc(k, rod(c, [c[0], c[1] - 2, c[2]], 0.03, 0.03, 5), DARK);
            pc(k, box(1.7, 0.08, 0.5), 2838428, { p: [c[0], c[1] - 2.3, c[2]] });
            pc(k, box(1.7, 0.55, 0.06), 2838428, { p: [c[0], c[1] - 2, c[2] + sx * 0.25] });
            pc(k, box(1.8, 0.06, 0.06), DARK, { p: [c[0], c[1] - 1.75, c[2] - sx * 0.25] });
          }
        }
      }
      forbid.push((x) => Math.abs(x - LX) < 5);
      const hero = [];
      const near = [[], []];
      const far = [[], []];
      const want = k.n(210);
      const blocked = (x, z) => Math.abs(x) < W + 0.5 || forbid.some((f) => f(x, z)) || Math.hypot(x - hutP[0], z - hutP[2]) < 6;
      let placed = 0;
      for (let tries = 0; placed < want && tries < 8e3; tries++) {
        const side = k.chance(0.5) ? 1 : -1;
        const x = side * (W + 1 + Math.pow(k.rnd(), 1.3) * 54);
        const z = k.range(-135, 60);
        if (blocked(x, z)) continue;
        const pl = { p: [x, height(x, z) - 0.15, z], ry: k.rnd() * 6.28, s: 0.9 + k.rnd() * 0.9 };
        if (hero.length < k.n(11) && Math.hypot(x, z) < 34) hero.push(pl);
        else k.pick(Math.hypot(x, z) < 48 ? near : far).push({ ...pl, s: (pl.s ?? 1) * 1.15 });
        placed++;
      }
      for (let i = 0; i < k.n(24); i++) {
        const x = k.range(-16, 16);
        const z = k.range(11, 40);
        if (Math.abs(x) < 4 && z < 16) continue;
        k.pick(near).push({ p: [x, height(x, z) - 0.1, z], ry: k.rnd() * 6, s: 0.8 + k.rnd() * 0.6 });
      }
      k.instances("tree", hero, { variant: "snowyPine", seed: 3 });
      near.forEach((pl, i) => {
        if (pl.length) k.add(instanceObject(lowPine(i), pl, "inst:lowPine"));
      });
      far.forEach((pl, i) => {
        if (pl.length) k.add(instanceObject(lowPine(i + 2, true), pl, "inst:lowPineFar"));
      });
      const rocks = [];
      if (course !== "jump")
        for (const [x, z, sc] of [[8.2, 2.6, 0.9], [9.6, -3.2, 1.3], [6.4, 8.8, 0.7], [11, 5.5, 1.1]]) rocks.push({ p: [x, height(x, z) - 0.35, z], ry: x * 1.7, s: sc });
      for (let i = 0; i < k.n(8); i++) {
        const x = (k.chance(0.5) ? 1 : -1) * k.range(W + 2, W + 18);
        const z = k.range(-110, 20);
        if (!blocked(x, z)) rocks.push({ p: [x, height(x, z) - 0.3, z], ry: k.rnd() * 6, s: 0.8 + k.rnd() * 1.2 });
      }
      k.instances("rock", rocks, { variant: "boulder" });
      k.spot("player", playerP, Math.PI);
      k.spot("work", work);
      k.spot("customer", customerP, k.yawTo(customerP, playerP));
      k.spotList("queue", queue);
      k.spot("ui", ui);
      k.spot("start", [0, startY, -startS]);
      k.spot("finish", [0, fy + 0.06, fz]);
      k.spotList("course", course0);
      k.spotList("gates", gates);
      k.spot("hut", door);
      k.spot("takeoff", takeoff);
      k.spot("landing", landing);
      k.spotList("spectators", spect);
      k.env({ sky: 6266592, horizon: 14412021, ground: 14082284, background: 13623538, fog: { color: 14411763, near: 45, far: 260 }, ibl: 0.75 });
      k.hemi(14674687, 10465480, 0.85);
      k.sun(16773596, 2.4, [0.55, 0.75, 0.35], { span: 28, target: [0, -6, -18] });
    }
  }
};
function buildMr(k, course) {
  startGate(k, 0, 0, -0.2);
  const player = [0, 0, 1.6];
  const customer = [1.4, 0, -0.5];
  k.asset("guideCoach", { p: customer, ry: k.yawTo(customer, player) }, { variant: "fitnessCoach", state: { pose: "idle" } });
  const gates = [];
  let takeoff = [0, 0, -1.6];
  let work = [0, 0.55, -0.2];
  if (course === "slalom") {
    for (let i = 0; i < 4; i++) {
      const p = [(i % 2 ? 1 : -1) * 0.5, 0.012, -1.6 - i * (2.8 / 3)];
      gate(k, p, 0, i % 2 ? BLUE : RED, 0.7);
      gates.push([p[0], 0.65, p[2]]);
    }
  } else if (course === "jump") {
    const rows = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      rows.push([[-0.5, 0.45 * t * t, -1.2 - t], [0.5, 0.45 * t * t, -1.2 - t]]);
    }
    k.geo(gridGeo(rows, () => [0.95, 0.97, 1]), "vc.satin");
    k.geo(rbox(1, 0.45, 0.1, 0.03), "snow", { p: [0, 0.225, -2.22] });
    takeoff = [0, 0.45, -2.2];
    gates.push(takeoff);
    work = takeoff;
  } else if (course === "bobsled") {
    k.asset("bobsled", { p: [0, 0, -0.9], ry: Math.PI });
    work = [0, 0.55, -0.9];
    gates.push([0, 0.1, -2.2]);
  } else {
    halfpipe(k, () => -0.06, 1, 3.2, { F: 0.45, R: 0.5, deck: 0.25, step: 0.2 });
    gates.push([-0.95, 0.53, -2], [0.95, 0.53, -2.6]);
    work = [0, 0.02, -1.2];
  }
  if (course === "slalom" || course === "jump") {
    const mat = [];
    for (let z = 0.3; z >= -4.9; z -= 0.4) mat.push([-1, -0.6, 0.6, 1].map((x) => [x, Math.abs(x) > 0.9 ? 2e-3 : 0.01, z]));
    k.geo(gridGeo(mat, (i, j) => j === 1 && i % 3 === 0 ? [0.3, 0.5, 0.9] : [0.93, 0.95, 1]), "vc.satin");
  }
  const rx = -1.35;
  pc(k, box(0.06, 0.06, 0.9), 7031342, { p: [rx, 0.95, -0.5] });
  for (const dz of [-0.9, -0.1]) pc(k, box(0.06, 1, 0.06), 7031342, { p: [rx, 0.5, dz] });
  for (const dz of [-0.9, -0.1]) pc(k, box(0.3, 0.03, 0.08), 7031342, { p: [rx, 0.015, dz] });
  skiRack(k, [{ p: [rx + 0.05, 0.82, -0.75] }, { p: [rx + 0.05, 0.82, -0.42] }], course === "halfpipe");
  k.asset("skiPoles", { p: [rx + 0.1, 0, -0.2], rx: -0.12, ry: 0.3 }, { variant: "pair" });
  k.spot("player", player, Math.PI);
  k.spot("work", work);
  k.spot("customer", customer, k.yawTo(customer, player));
  k.spotList("queue", k.line([0.8, 0, 1.6], [0, 0, 0.8], 3));
  k.spot("ui", [-1, 1.4, -0.5]);
  k.spot("start", [0, 0, -0.2]);
  k.spot("finish", [0, 0, -4.4]);
  k.spotList("course", k.line([0, 0, -0.2], [0, 0, -0.7], 7));
  k.spotList("gates", gates);
  k.spot("hut", [-1.8, 0, 0.4]);
  k.spot("takeoff", takeoff);
  k.spot("landing", [0, 0, -4]);
  k.spotList("spectators", k.line([1.6, 0, -1], [0, 0, -0.8], 4));
  k.hemi(15266047, 10135736, 1);
  k.sun(16774374, 1.8, [0.5, 0.8, 0.4], { span: 3.5 });
}
export {
  skiSlope
};
