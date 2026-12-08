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
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  Mesh,
  RingGeometry,
  SphereGeometry
} from "@iwsdk/core";
import { anchorPosition } from "../asset.js";
import { noise3, rbox, rod } from "../core.js";
import { colorMat, doubleSided, tint } from "../look.js";
import { cloth } from "../parts/cloth.js";
import { labelPlate } from "../parts/controls.js";
const LANE_COLORS = [14170158, 3108816, 14723102, 3120730, 9064392, 14711334, 2795448];
const FLAG_COLORS = [16107594, 14832191];
function paintStrip(k, x, z, w, d, color = 16052970) {
  k.geo(new BoxGeometry(w, 4e-3, d), colorMat(color, "matte"), { p: [x, 0.013, z] });
}
function contactShadow(k, x, z, w, d, ry = 0, color = 4681520) {
  const g = new CircleGeometry(0.5, 14).rotateX(-Math.PI / 2).scale(w, 1, d);
  k.bgGeo(g, colorMat(color, "matte"), { p: [x, 0.0115, z], r: [0, ry, 0] });
}
function windFlag(k, x, z, h, color, size = [0.5, 0.32], foot = 0.07) {
  k.geo(new CylinderGeometry(foot, foot * 1.25, 0.05, 10), "metal.dark", { p: [x, 0.025, z] });
  k.geo(rod([x, 0.04, z], [x, h, z], 0.016, 0.012, 6), "paint.white");
  k.geo(new SphereGeometry(0.025, 8, 6), "metal.brass", { p: [x, h + 0.018, z] });
  cloth(k.b.at({ p: [x + size[0] / 2 + 0.012, h - 0.03, z] }), { w: size[0], h: size[1], look: color, pin: "left", wave: 0.06, waves: 1.6, res: [12, 5], seed: Math.abs(Math.round(x * 7 + z * 3)) + 1 });
  return [x, h, z];
}
function quiverStand(k, x, z, h = 0.62) {
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * Math.PI * 2 + 0.4;
    k.geo(rod([x + Math.cos(a) * 0.24, 0, z + Math.sin(a) * 0.24], [x + Math.cos(a) * 0.07, h, z + Math.sin(a) * 0.07], 0.014, 0.012, 6), "metal.dark");
  }
  k.geo(new CylinderGeometry(0.085, 0.085, 0.03, 16, 1, true), doubleSided("metal.dark"), { p: [x, h, z] });
  k.geo(new CylinderGeometry(0.12, 0.12, 0.02, 16, 1, true), doubleSided("metal.dark"), { p: [x, 0.22, z] });
  return [x, h, z];
}
function scoreBoard(k, x, z, ry, lanes, W = 3, H = 1.6, y0 = 0.75) {
  const g = k.b.at({ p: [x, 0, z], r: [0, ry, 0] });
  const legH = y0 + H + 0.2;
  const chalk = colorMat(15265766, "matte");
  g.add(rbox(0.1, legH, 0.1, 0.01), "wood.dark", { p: [-W / 2 - 0.04, legH / 2, -0.03] });
  g.add(rbox(0.1, legH, 0.1, 0.01), "wood.dark", { p: [W / 2 + 0.04, legH / 2, -0.03] });
  g.add(rbox(W + 0.16, H + 0.12, 0.06, 0.01), "wood.mid", { p: [0, y0 + H / 2, 0] });
  g.add(rbox(W + 0.34, 0.09, 0.16, 0.01), "wood.dark", { p: [0, y0 + H + 0.1, 0] });
  g.add(rbox(W + 0.1, 0.05, 0.14, 0.01), "wood.dark", { p: [0, y0 - 0.02, 0.05] });
  g.add(new BoxGeometry(W - 0.06, H - 0.06, 0.01), colorMat(2312758, "matte"), { p: [0, y0 + H / 2, 0.033] });
  const gy0 = y0 + 0.08;
  const gh = H - 0.46;
  const cw = (W - 0.6) / 6;
  for (let r = 0; r <= lanes; r++) g.add(new BoxGeometry(W - 0.16, 0.01, 4e-3), chalk, { p: [0, gy0 + gh * r / lanes, 0.04] });
  for (let c = 0; c < 6; c++) g.add(new BoxGeometry(0.01, gh, 4e-3), chalk, { p: [-W / 2 + 0.5 + c * cw, gy0 + gh / 2, 0.04] });
  for (let r = 0; r < lanes; r++) {
    const ry0 = gy0 + gh * (lanes - r - 0.5) / lanes;
    const filled = 1 + (r * 3 + 1) % 5;
    for (let c = 0; c < filled; c++) g.add(new BoxGeometry(cw * 0.45, 0.018, 4e-3), chalk, { p: [-W / 2 + 0.5 + (c + 0.5) * cw, ry0, 0.042], r: [0, 0, 0.3] });
    g.add(new BoxGeometry(0.22, Math.min(0.09, gh / lanes * 0.7), 4e-3), colorMat(LANE_COLORS[r % LANE_COLORS.length], "matte"), { p: [-W / 2 + 0.24, ry0, 0.042] });
  }
  const s = Math.sin(ry);
  const cz = Math.cos(ry);
  labelPlate(k.b.at({ p: [x + s * 0.042, y0 + H - 0.2, z + cz * 0.042], r: [0, ry, 0] }), { w: 1.6, h: 0.3, text: "SCORES", bg: 2312758, fg: 15986916, plate: false });
  return [x + s * 0.06, y0 + H / 2, z + cz * 0.06];
}
function windsock(k, x, z, h) {
  k.geo(rod([x, 0, z], [x, h, z], 0.05, 0.035, 8), "paint.white");
  for (let i = 0; i < 3; i++) k.geo(new CylinderGeometry(0.047, 0.047, 0.3, 8), colorMat(14832191, "satin"), { p: [x, 0.7 + i * 1.2, z] });
  k.geo(new CylinderGeometry(0.12, 0.15, 0.12, 8), "metal.dark", { p: [x, 0.06, z] });
  const sock = new Group();
  sock.name = "windsock";
  sock.add(new Mesh(new CylinderGeometry(0.2, 0.2, 0.03, 16, 1, true).rotateZ(Math.PI / 2).translate(0.2, 0, 0), doubleSided("metal.dark")));
  sock.add(new Mesh(new CylinderGeometry(0.012, 0.012, 0.2, 5).rotateZ(Math.PI / 2).translate(0.1, 0, 0), colorMat(3816514, "metal")));
  const seg = 5;
  const len = 1.5;
  for (let i = 0; i < seg; i++) {
    const r0 = 0.19 - i * 0.1 / seg;
    const r1 = 0.19 - (i + 1) * 0.1 / seg;
    const g = new CylinderGeometry(r1, r0, len / seg, 14, 1, true).rotateZ(Math.PI / 2).translate(0.2 + len / seg * (i + 0.5), -i * 0.025, 0);
    sock.add(new Mesh(g, doubleSided(i % 2 ? 16052970 : 15886875)));
  }
  sock.traverse((o) => {
    o.castShadow = true;
    if (o.isMesh) tint(o.geometry, () => 1);
  });
  k.add(sock, { p: [x, h - 0.15, z] });
  k.animate((t) => {
    sock.rotation.y = -0.3 + Math.sin(t * 0.7) * 0.12;
    sock.rotation.z = -0.06 + Math.sin(t * 1.9) * 0.04;
  });
  return [x + 0.2, h - 0.15, z];
}
function bowRack(k, x, z, bows) {
  const len = 0.5 + bows * 0.34;
  for (const s of [-1, 1]) {
    const ex = x + s * len / 2;
    k.geo(rod([ex, 0, z - 0.4], [ex, 1.25, z], 0.03, 0.03, 6), "wood.mid");
    k.geo(rod([ex, 0, z + 0.4], [ex, 1.25, z], 0.03, 0.03, 6), "wood.mid");
  }
  k.geo(rod([x - len / 2 - 0.06, 1.22, z], [x + len / 2 + 0.06, 1.22, z], 0.04, 0.04, 8), colorMat(2965352, "cloth"));
  k.geo(rbox(len, 0.06, 0.1, 0.01), "wood.dark", { p: [x, 0.05, z + 0.32] });
  k.geo(rbox(len, 0.06, 0.1, 0.01), "wood.dark", { p: [x, 0.05, z - 0.32] });
  const places = [];
  for (let i = 0; i < bows; i++) {
    const s = i % 2 ? -1 : 1;
    places.push({ p: [x - len / 2 + 0.42 + i * 0.34, 0.08, z + s * 0.33], ry: s > 0 ? Math.PI : 0, rx: 0.26 });
  }
  k.instances("bow", places, { variant: "recurve" });
  contactShadow(k, x, z, len + 0.4, 1);
  return [x, 1.22, z];
}
function hedgeRun(k, cx, cz, len, h, t, alongZ = false, bg = false, dark = 1) {
  const sx = Math.max(4, Math.round(len * 1.6));
  const sy = Math.max(3, Math.round(h * 3));
  const g = new BoxGeometry(len, h, t, sx, sy, 3);
  const pos = g.getAttribute("position");
  const seed = k.seed + 31;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n1 = noise3(x * 1.7, y * 1.7, z * 1.7, seed) - 0.5;
    const n2 = noise3(x * 5, y * 5, z * 5, seed + 3) - 0.5;
    const top = y > h / 2 - 0.01 ? 1 : 0;
    pos.setXYZ(i, x + n2 * 0.05, y + (n1 * 0.14 + n2 * 0.05) * (y > -h / 2 + 0.01 ? 1 : 0) + top * 0.02, z + (n1 * 0.18 + n2 * 0.07) * Math.sign(z || 1));
  }
  g.computeVertexNormals();
  g.translate(0, h / 2, 0);
  tint(g, (x, y, z) => {
    const v = 0.72 + 0.55 * noise3(x * 2.3, y * 2.3, z * 2.3, seed + 9);
    const lift = 0.55 + 0.6 * (y / h);
    return [0.17 * v * lift * dark, 0.36 * v * lift * dark, 0.13 * v * lift * dark];
  });
  const curb = new BoxGeometry(len + 0.1, 0.16, t + 0.12).translate(0, 0.08, 0);
  const tf = { p: [cx, 0, cz], r: [0, alongZ ? Math.PI / 2 : 0, 0] };
  if (bg) {
    k.bgGeo(g, "vc.leaf", tf);
    k.bgGeo(curb, colorMat(7033920, "matte"), tf);
  } else {
    k.geo(g, "vc.leaf", tf);
    k.geo(curb, colorMat(7033920, "matte"), tf);
  }
}
function hayBale(k, x, y, z, ry) {
  const tf = { p: [x, y, z], r: [0, ry, 0] };
  const g = rbox(1, 0.36, 0.46, 0.04).translate(0, 0.18, 0);
  const seed = Math.abs(Math.round(x * 13 + y * 7 + z * 5));
  tint(g, (px, py, pz) => {
    const v = 0.78 + 0.32 * noise3(px * 9 + x, py * 9 + y, pz * 9 + z, 7 + seed % 8);
    const shade = 0.82 + 0.18 * Math.min(1, (py + 0.02) / 0.36);
    return [0.86 * v * shade, 0.7 * v * shade, 0.36 * v * shade];
  });
  k.geo(g, "vc.matte", tf);
  k.geo(new BoxGeometry(0.03, 0.372, 0.472).translate(-0.25, 0.18, 0), colorMat(9071162, "matte"), tf);
  k.geo(new BoxGeometry(0.03, 0.372, 0.472).translate(0.25, 0.18, 0), colorMat(9071162, "matte"), tf);
}
function baleWall(k, x, z, cols, rows) {
  for (let r = 0; r < rows; r++) {
    const top = r === rows - 1;
    const off = top ? 0 : r % 2 ? 0.22 : -0.12;
    const cn = top ? cols - 1 : cols;
    for (let c = 0; c < cn; c++) {
      const bx = x + (c - (cn - 1) / 2) * 1 + off + (k.rnd() - 0.5) * 0.05;
      hayBale(k, bx, r * 0.36, z + (k.rnd() - 0.5) * 0.06, (k.rnd() - 0.5) * 0.05);
    }
  }
  contactShadow(k, x, z + 0.05, cols * 1 + 0.7, 1.2, 0, 4088618);
  return rows * 0.36;
}
function strawTarget(k, x, z, s = 1) {
  const tilt = -0.17;
  const R = 0.66;
  const cy = 1.28 * s;
  const L = (lx, ly, lz) => [x + lx * s, ly * s, z + lz * s];
  k.geo(rod(L(-0.62, 0, 0.28), L(-0.34, 2, -0.08), 0.032 * s, 0.026 * s, 6), "wood.mid");
  k.geo(rod(L(0.62, 0, 0.28), L(0.34, 2, -0.08), 0.032 * s, 0.026 * s, 6), "wood.mid");
  k.geo(rod(L(0, 0, -0.85), L(0, 1.9, -0.12), 0.032 * s, 0.026 * s, 6), "wood.mid");
  k.geo(rod(L(-0.6, 1.28 - R - 0.04, 0.12), L(0.6, 1.28 - R - 0.04, 0.12), 0.035 * s, 0.035 * s, 6), "wood.dark");
  const tf = { p: [x, cy, z], r: [tilt, 0, 0], s: [s, s, s] };
  const boss = new CylinderGeometry(R, R, 0.3, 22, 1).rotateX(Math.PI / 2);
  tint(boss, (px, py, pz) => {
    const ring = 0.5 + 0.5 * Math.sin(Math.hypot(px, py) * 38);
    const v = 0.78 + 0.16 * ring + 0.12 * noise3(px * 8 + x, py * 8, pz * 8 + z, 3);
    return [0.82 * v, 0.66 * v, 0.34 * v];
  });
  k.geo(boss, "vc.matte", tf);
  const rings = [
    [0, 0.122, 15910435],
    [0.122, 0.244, 14168618],
    [0.244, 0.366, 2783432],
    [0.366, 0.488, 2500395],
    [0.488, 0.61, 16052970]
  ];
  for (const [r0, r1, col] of rings) {
    const g = r0 === 0 ? new CircleGeometry(r1, 24) : new RingGeometry(r0, r1, 28, 1);
    const cr = (col >> 16 & 255) / 255;
    const cg = (col >> 8 & 255) / 255;
    const cb = (col & 255) / 255;
    tint(g, () => [cr, cg, cb]);
    g.translate(0, 0, 0.153);
    k.geo(g, "vc.matte", tf);
  }
  contactShadow(k, x, z - 0.15 * s, 1.6 * s, 1.4 * s);
  return [x, cy + 0.153 * s * Math.sin(-tilt), z + 0.153 * s * Math.cos(tilt)];
}
function cheapTree(k, x, y, z, s, broad, shade) {
  const trunk = new CylinderGeometry(0.12 * s, 0.18 * s, 1.4 * s, 5).translate(0, 0.7 * s, 0);
  tint(trunk, () => [0.42, 0.3, 0.2]);
  k.bgGeo(trunk, "vc.matte", { p: [x, y, z] });
  if (broad) {
    const g = new IcosahedronGeometry(1.6 * s, 1).scale(1, 0.9, 1).translate(0, 2.7 * s, 0);
    const pos = g.getAttribute("position");
    for (let i = 0; i < pos.count; i++) {
      const nz = noise3(pos.getX(i) * 0.8 + x, pos.getY(i) * 0.8, pos.getZ(i) * 0.8 + z, 17) - 0.5;
      pos.setXYZ(i, pos.getX(i) * (1 + nz * 0.3), pos.getY(i) + nz * 0.25 * s, pos.getZ(i) * (1 + nz * 0.3));
    }
    g.computeVertexNormals();
    tint(g, (_px, py) => {
      const l = 0.7 + 0.35 * Math.min(1, (py - 1.4 * s) / (2.8 * s));
      return [0.3 * l * shade, 0.5 * l * shade, 0.2 * l * shade];
    });
    k.bgGeo(g, "vc.leaf", { p: [x, y, z] });
    return;
  }
  for (let t = 0; t < 3; t++) {
    const r = (1.55 - t * 0.38) * s;
    const h = (2.3 - t * 0.35) * s;
    const base = (1.1 + t * 1.25) * s;
    const g = new ConeGeometry(r, h, 7, 1).translate(0, base + h / 2, 0).rotateY(t * 0.6 + x);
    const l = 0.75 + t * 0.12;
    tint(g, (_px, py) => {
      const f = 0.85 + 0.25 * ((py - base) / h);
      return [0.13 * l * f * shade, 0.32 * l * f * shade, 0.17 * l * f * shade];
    });
    k.bgGeo(g, "vc.leaf", { p: [x, y, z] });
  }
}
function hillRing(k, r, hMin, hMax, near, far, seed) {
  const N = 72;
  const pos = [];
  const col = [];
  const idx = [];
  const mid = near.map((v, j) => (v + far[j]) / 2);
  for (let i = 0; i <= N; i++) {
    const a = i / N * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const h = hMin + (hMax - hMin) * (0.55 * noise3(ca * 1.6, sa * 1.6, 0, seed) + 0.45 * noise3(ca * 4.5, sa * 4.5, 1, seed + 4));
    pos.push(ca * r, -3, sa * r, ca * r * 0.985, h * 0.55, sa * r * 0.985, ca * r * 0.97, h, sa * r * 0.97);
    col.push(...near, ...mid, ...far);
    if (i < N) {
      const b = i * 3;
      for (let j = 0; j < 2; j++) idx.push(b + j, b + j + 1, b + j + 3, b + j + 1, b + j + 4, b + j + 3);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  k.bgGeo(g, doubleSided("vc.matte"));
}
function lawnPatch(k, x, z, r, rgb, seed) {
  const g = new CircleGeometry(r, 11).rotateX(-Math.PI / 2);
  const pos = g.getAttribute("position");
  for (let i = 1; i < pos.count; i++) {
    const f = 0.7 + 0.6 * noise3(pos.getX(i) * 1.3 + x, 0, pos.getZ(i) * 1.3 + z, seed);
    pos.setXYZ(i, pos.getX(i) * f, 0, pos.getZ(i) * f * 1.4);
  }
  tint(g, () => rgb);
  k.bgGeo(g, "vc.matte", { p: [x, 0.0105, z] });
}
function bunting(k, a, b, sag, colors) {
  const pts = [];
  const N = 12;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]);
  }
  for (let i = 0; i < N; i++) k.geo(rod(pts[i], pts[i + 1], 6e-3, 6e-3, 4), colorMat(16052192, "matte"));
  const flags = 10;
  for (let f = 0; f < flags; f++) {
    const t0 = (f + 0.15) / flags;
    const t1 = (f + 0.85) / flags;
    const at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
    const p0 = at(t0);
    const p1 = at(t1);
    const tip = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2 - 0.24, (p0[2] + p1[2]) / 2 + 0.02];
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array([...p0, ...tip, ...p1]), 3));
    g.computeVertexNormals();
    k.geo(g, doubleSided(colors[f % colors.length]));
  }
}
function lanePost(k, x, z, num, color) {
  k.geo(rbox(0.07, 0.5, 0.07, 0.01), "paint.white", { p: [x, 0.25, z] });
  k.geo(rbox(0.076, 0.08, 0.076, 0.01), colorMat(14832191, "satin"), { p: [x, 0.4, z] });
  if (num !== null) labelPlate(k.b.at({ p: [x, 0.62, z + 0.02], r: [-0.35, 0, 0] }), { w: 0.26, h: 0.22, text: String(num), bg: color, fg: 16777215, plate: "wood.dark", t: 0.02 });
}
const archeryRange = {
  archeryRange: {
    desc: "Sunny outdoor archery range: mown grass field with painted lanes, numbered lane posts on the shooting line, straw targets on easels at stepped 8-24 m distances (far faces enlarged) in front of hay-bale stop walls, wind flags along the lane dividers, a tall clipped hedge backstop, a working station (equipment table, bow rack, big chalk scoreboard) right behind the archer, a rival archer, windsock, canopy, benches and bunting, trees and rolling hills",
    tags: ["archery", "bow", "arrow", "target", "range", "bullseye", "tournament", "hay bale", "medieval", "sport", "outdoor", "field"],
    theme: "nature",
    size: [22, 46],
    params: {
      distance: "metres from the shooting line to the player lane target (default 16, 5..40, limited by the depth); lanes step by 4 m from left (near) to right (far); faces beyond 10 m are scaled up (up to 1.6x) for readability",
      lanes: "number of lanes (default from the width: 5 at 22 m, 3..7)"
    },
    spots: {
      player: "on the shooting line in the centre lane, facing the targets",
      work: "centre of the player lane target face (gold)",
      customer: "rival archer two lanes to the right, on the shooting line (behind the line when there are only 3 lanes)",
      queue: "archers waiting behind the waiting line (feet)",
      ui: "left of the player lane, eye height, a couple of metres downrange",
      target: "player lane target face centre (same as work)",
      targets: "face centre of every lane target, lane 1 (left) first",
      lanes: "shooting position (feet) on the line for every lane, left first",
      distances: "not points: x = distance in metres of each lane target (y = z = 0)",
      quiver: "mouth of the quiver on its stand beside the player (arrows to pick up)",
      bowRack: "top rail of the bow rack (bows to pick up)",
      table: "equipment table top behind the player",
      scoreboard: "centre of the chalk scoreboard face (faces the shooting line)",
      wind: "windsock mouth (wind blows towards +X)",
      flags: "tips of the wind flag poles: one beside every lane target first, then the mid-range divider flags",
      seats: "spectator seat points on benches and hay bales",
      shootLine: "centre of the shooting line (ground)"
    },
    build(k) {
      const W = k.w;
      const D = k.d;
      const mr = k.mr;
      const n = mr ? 1 : Math.max(3, Math.min(7, Math.round(Number(k.param("lanes", Math.floor((W - 4) / 3.2))))));
      const laneW = 3.2;
      const c = Math.floor(n / 2);
      const laneX = (i) => (i - (n - 1) / 2) * laneW;
      const SL = mr ? 1.2 : D / 2 - 8;
      const maxDist = mr ? 4 : Math.max(10, Math.min(40, SL + D / 2 - 7));
      const pDist = mr ? 3.3 : Math.max(5, Math.min(maxDist, Number(k.param("distance", 16))));
      let step = 4;
      if (n - 1 - c > 0) step = Math.min(step, (maxDist - pDist) / (n - 1 - c));
      if (c > 0) step = Math.min(step, (pDist - 5) / c);
      step = Math.max(0, step);
      const dist = [];
      for (let i = 0; i < n; i++) dist.push(Math.round((pDist + (i - c) * step) * 10) / 10);
      const far = Math.max(...dist);
      const hedgeZ = SL - far - 2.9;
      const left = -(laneW * n) / 2;
      const right = laneW * n / 2;
      const px = laneX(c);
      if (!mr) {
        k.backdrop("skyDome", { p: [0, 0, 0] }, { variant: "day" });
        hillRing(k, 84, 10, 24, [0.5, 0.62, 0.62], [0.66, 0.76, 0.82], k.seed + 2);
        hillRing(k, 66, 4, 13, [0.3, 0.45, 0.25], [0.44, 0.56, 0.42], k.seed + 7);
        const hx = W / 2 + 4;
        const zf = D / 2 + 3;
        k.terrain({
          size: [Math.min(116, W + 80), Math.min(116, D + 64)],
          res: 40,
          palette: "grass",
          edgeDip: 0.5,
          seed: k.seed + 11,
          height: (x, z) => {
            const dx = Math.max(0, Math.abs(x) - hx);
            const dz = Math.max(0, z - zf, hedgeZ - 4 - z);
            const r = Math.hypot(dx, dz);
            if (r <= 0) return 0;
            const f = Math.min(1, r / 10);
            return f * f * (0.6 + 1.8 * noise3(x * 0.07, 0, z * 0.07, k.seed + 5));
          }
        });
        const fz0 = hedgeZ - 1;
        const fz1 = D / 2;
        const fd = fz1 - fz0;
        const sw0 = laneW / 2;
        const stripes = Math.ceil(W / sw0);
        for (let i = 0; i < stripes; i++) {
          const x0 = -W / 2 + i * sw0;
          const sw = Math.min(sw0, W / 2 - x0);
          k.geo(new BoxGeometry(sw, 0.01, fd), colorMat(i % 2 ? 6725699 : 8436053, "matte"), { p: [x0 + sw / 2, 4e-3, (fz0 + fz1) / 2] });
        }
        for (let i = 0; i < k.n(46); i++) {
          const x = k.range(left - 1, right + 1);
          const z = k.range(hedgeZ + 1, SL - 1.5);
          const dark = k.chance(0.75);
          lawnPatch(k, x, z, k.range(0.4, 1.1), dark ? [0.36, 0.56, 0.23] : [0.47, 0.65, 0.29], k.seed + i);
        }
        k.geo(new BoxGeometry(laneW * n - 0.4, 0.01, 2), colorMat(9678172, "matte"), { p: [0, 7e-3, SL + 0.9] });
        paintStrip(k, 0, SL, laneW * n + 1, 0.08);
        for (let x = left; x < right; x += 0.8) paintStrip(k, x + 0.25, SL + 4.2, 0.5, 0.06);
        for (let i = 0; i <= n; i++) {
          const x = laneX(i) - laneW / 2;
          paintStrip(k, x, (SL + hedgeZ + 1) / 2, 0.04, SL - hedgeZ - 1, 15132890);
          lanePost(k, x, SL, i < n ? i + 1 : null, LANE_COLORS[i % LANE_COLORS.length]);
        }
        for (let m = 10; m <= far + 0.1; m += 10) {
          const z = SL - m;
          for (let x = left; x < right; x += 0.6) paintStrip(k, x + 0.15, z, 0.3, 0.05, 15264991);
          const mx = left - 0.6;
          k.geo(rbox(0.07, 0.75, 0.07, 0.01), "paint.white", { p: [mx, 0.375, z] });
          labelPlate(k.b.at({ p: [mx, 0.62, z + 0.04] }), { w: 0.42, h: 0.22, text: `${m} m`, bg: 16315624, fg: 2763567, plate: "paint.white" });
        }
      } else {
        const tz = SL - pDist;
        k.geo(new BoxGeometry(1.8, 3e-3, 0.05), colorMat(16052970, "matte"), { p: [0, 15e-4, SL] });
        const l0 = SL - 0.05;
        const l1 = tz + 0.7;
        k.geo(new BoxGeometry(0.9, 4e-3, l0 - l1), colorMat(6265413, "matte"), { p: [px, 2e-3, (l0 + l1) / 2] });
        for (const s of [-1, 1]) k.geo(new BoxGeometry(0.04, 5e-3, l0 - l1), colorMat(16052970, "matte"), { p: [px + s * 0.47, 25e-4, (l0 + l1) / 2] });
        k.geo(new ConeGeometry(0.09, 0.26, 12), colorMat(14832191, "satin"), { p: [px - 0.62, 0.13, SL - 0.05] });
        labelPlate(k.b.at({ p: [px - 0.62, 0.3, SL - 0.03], r: [-0.4, 0, 0] }), { w: 0.18, h: 0.16, text: "1", bg: LANE_COLORS[0], fg: 16777215, plate: "wood.dark", t: 0.015 });
      }
      const targetPts = [];
      const flagPts = [];
      const laneSpots = [];
      const arrows = [];
      let faceOff = mr ? [0, 0.96, 0.26] : [0, 1.28, 0.18];
      for (let i = 0; i < n; i++) {
        const x = laneX(i);
        const z = SL - dist[i];
        laneSpots.push([x, 0, SL + 0.35]);
        let face;
        const ts = mr ? 1 : Math.min(1.6, Math.max(1, 1 + (dist[i] - 10) * 0.04));
        if (i === c) {
          let t;
          if (mr) {
            k.asset("hayBale", { p: [x, 0, z] }, { variant: "square" });
            t = k.asset("archeryTarget", { p: [x, 0.36, z] }, { variant: "hay" });
          } else {
            t = k.asset("archeryTarget", { p: [x, 0, z], s: ts }, { variant: "stand" });
            contactShadow(k, x, z - 0.15, 1.6 * ts, 1.4 * ts);
          }
          t?.updateMatrixWorld(true);
          const f = t && anchorPosition(t, "face");
          if (f) faceOff = [f.x - x, f.y, f.z - z];
          face = [x + faceOff[0], faceOff[1], z + faceOff[2]];
        } else face = strawTarget(k, x, z, ts);
        targetPts.push(face);
        if (mr) continue;
        if (i !== c) {
          const cnt = 2 + (i * 5 + k.seed) % 3;
          for (let a = 0; a < cnt; a++) {
            const ang = k.rnd() * Math.PI * 2;
            const rr = 0.05 + k.rnd() * 0.3;
            arrows.push({ p: [face[0] + Math.cos(ang) * rr, face[1] + Math.sin(ang) * rr, face[2] + 0.5], rx: -Math.PI / 2 + (k.rnd() - 0.5) * 0.12, ry: (k.rnd() - 0.5) * 0.12 });
          }
        }
        baleWall(k, x, z - 0.95 * ts, 3, 4);
        const topY = 2 * ts;
        k.geo(rbox(0.05, 0.3, 0.04, 8e-3), "wood.dark", { p: [x, topY + 0.1, z - 0.06] });
        labelPlate(k.b.at({ p: [x, topY + 0.26, z - 0.02] }), { w: 0.34, h: 0.34, text: String(i + 1), bg: LANE_COLORS[i % LANE_COLORS.length], fg: 16777215, plate: "wood.dark", t: 0.02 });
        flagPts.push(windFlag(k, x + 1 + 0.4 * ts, z - 0.45, 2.3, FLAG_COLORS[0]));
      }
      k.spotList("targets", targetPts);
      k.spotList("lanes", laneSpots);
      k.spotList("distances", dist.map((m) => [m, 0, 0]));
      k.spot("work", targetPts[c]);
      k.spot("target", targetPts[c]);
      k.spot("shootLine", [0, 0, SL]);
      const qx = px + 0.8;
      const qz = SL + 0.3;
      k.spot("player", [px, 0, SL + 0.35], Math.PI);
      const hoop = quiverStand(k, qx, qz);
      k.asset("quiver", { p: [qx, hoop[1] - 0.3, qz], ry: Math.PI }, { state: { arrows: 0 } });
      for (let a = 0; a < 5; a++) {
        const ang = a / 5 * Math.PI * 2;
        arrows.push({ p: [qx + Math.cos(ang) * 0.025, hoop[1] + 0.02 + a % 2 * 0.02, qz + Math.sin(ang) * 0.025], rx: Math.PI - Math.cos(ang) * 0.06, ry: ang });
      }
      k.spot("quiver", [qx, hoop[1], qz]);
      if (mr) {
        const tz = SL - pDist;
        k.instances("arrow", arrows, { variant: "target" });
        const wf = windFlag(k, px + 1.05, tz + 0.9, 1.25, FLAG_COLORS[0], [0.36, 0.24], 0.11);
        k.spotList("flags", [wf]);
        k.spot("wind", wf);
        k.asset("hayBale", { p: [px - 1.45, 0, SL - 1.95], ry: 0.25 }, { variant: "square" });
        k.asset("bow", { p: [px - 1.3, 0, SL - 1.8], rx: -0.22, ry: 0.25 }, { variant: "recurve" });
        k.spot("bowRack", [px - 1.3, 0.9, SL - 1.8]);
        k.spot("table", [px - 1.45, 0.37, SL - 1.95]);
        const pxr = px + 2.3;
        const pzr = SL - 1.6;
        const ry = k.yawTo([pxr, 0, pzr], [px, 0, SL + 0.35]);
        k.asset("hayBale", { p: [pxr, 0, pzr], ry }, { variant: "square" });
        k.asset("hayBale", { p: [pxr, 0.36, pzr], ry: ry + 0.06 }, { variant: "square" });
        k.asset("archeryTarget", { p: [pxr, 0.72, pzr], ry }, { variant: "hay" });
        k.spot("scoreboard", [px - 1.1, 1.2, SL - 0.4]);
        k.spot("customer", [px + 1.2, 0, SL + 0.4], Math.PI);
        k.spotList("queue", [[px + 1.6, 0, SL + 1], [px + 2.1, 0, SL + 1.4]]);
        k.spot("ui", [px - 0.9, 1.4, SL - 1.2]);
        k.spotList("seats", [[px - 1.45, 0.37, SL - 1.95]]);
        k.hemi(15398143, 9075290, 1);
        k.sun(16771272, 1.9, [-0.5, 0.75, 0.6], { span: 4 });
        return;
      }
      const flagZs = [SL - 6.5, SL - 16.5].filter((fz) => fz > hedgeZ + 3);
      flagZs.forEach((fz, j) => {
        for (let i = 0; i <= n; i++) flagPts.push(windFlag(k, laneX(i) - laneW / 2, fz, 1.6, FLAG_COLORS[(i + j) % 2], [0.44, 0.28]));
      });
      k.spotList("flags", flagPts);
      for (let i = 0; i < n; i++) if (i !== c) quiverStand(k, laneX(i) + 0.8, qz);
      const far2 = c + 2 < n;
      const rx = far2 ? laneX(c + 2) : laneX(Math.min(n - 1, c + 1)) + 0.4;
      const rz = far2 ? SL + 0.35 : SL + 2.2;
      k.spot("customer", [rx, 0, rz], Math.PI);
      if (k.density > 0.4) k.asset("knight", { p: [rx, 0, rz], ry: Math.PI / 2 }, { variant: "archer", state: { pose: "draw" } });
      const tbx = px - 2.3;
      const tbz = SL + 1.9;
      k.asset("table", { p: [tbx, 0, tbz] }, { variant: "dining" });
      contactShadow(k, tbx, tbz, 2, 1.2);
      k.spot("table", [tbx, 0.76, tbz]);
      k.asset("bow", { p: [tbx + 0.3, 0.79, tbz + 0.15], rx: -Math.PI / 2, ry: Math.PI / 2 - 0.3 }, { variant: "long" });
      for (let i = 0; i < 6; i++) arrows.push({ p: [tbx - 0.6 + i * 0.06, 0.775, tbz - 0.3 + i % 2 * 0.03], rx: -Math.PI / 2, ry: Math.PI / 2 + 0.04 * (i - 2) });
      k.instances("arrow", arrows, { variant: "target" });
      k.spot("bowRack", bowRack(k, px + 2.3, SL + 2, 3));
      k.spot("scoreboard", scoreBoard(k, px - 0.3, SL + 3.1, Math.PI, n));
      contactShadow(k, px - 0.3, SL + 3.1, 3.4, 0.7);
      const cz = SL + 5.4;
      k.asset("tent", { p: [left + 1.9, 0, cz] }, { variant: "canopy" });
      k.asset("crate", { p: [left + 1.6, 0, cz], ry: 0.3 }, { variant: "wood" });
      hayBale(k, left + 2.6, 0, cz - 0.4, -0.2);
      const seats = [];
      const benchZ = SL + 6.4;
      for (const bx of [-1.6, 1.6]) {
        k.asset("bench", { p: [bx, 0, benchZ], ry: Math.PI }, { variant: "plain" });
        seats.push([bx - 0.35, 0.45, benchZ], [bx + 0.35, 0.45, benchZ]);
      }
      const seatBales = [
        { p: [right - 2.8, 0, SL + 6.6], ry: 0.2 },
        { p: [right - 1.5, 0, SL + 6.9], ry: -0.3 },
        { p: [left + 4.6, 0, SL + 6.8], ry: -0.15 }
      ];
      k.instances("hayBale", seatBales, { variant: "square", seed: 6 });
      for (const sb of seatBales) seats.push([sb.p[0], 0.37, sb.p[2]]);
      k.spotList("seats", seats);
      k.spotList("queue", [
        [px - 1, 0, SL + 4.7],
        [px - 1.6, 0, SL + 5.3],
        [px - 0.8, 0, SL + 5.9]
      ]);
      k.spot("ui", [px - 1.9, 1.65, SL - 2.2]);
      k.spot("wind", windsock(k, right + 1.3, SL - 1.5, 4.6));
      k.asset("signboard", { p: [right + 0.8, 0, SL + 3.2], ry: -0.5 }, { variant: "banner", params: { text: "ARCHERY" } });
      const buntY = 2.6;
      const buntZ = SL + 4.6;
      for (let i = 0; i <= n; i++) {
        const x = laneX(i) - laneW / 2;
        k.geo(rod([x, 0, buntZ], [x, buntY + 0.1, buntZ], 0.035, 0.03, 6), "wood.mid");
      }
      for (let i = 0; i < n; i++) {
        const x0 = laneX(i) - laneW / 2;
        bunting(k, [x0, buntY, buntZ], [x0 + laneW, buntY, buntZ], 0.32, [14832191, 16107594, 3108816, 16052970]);
      }
      hedgeRun(k, 0, hedgeZ, W + 12, 2.9, 1.3, false, true, 0.85);
      contactShadow(k, 0, hedgeZ + 0.9, W + 12, 1.2, 0, 4088618);
      for (const sd of [-1, 1]) hedgeRun(k, sd * (W / 2 + 1.2), (hedgeZ + SL - 1) / 2, SL - 1 - hedgeZ, 1.5, 0.8, true);
      const backZ = D / 2 - 0.6;
      const gapX = right - 3.4;
      const gw = 2.2;
      const aL = -W / 2 - 1.2;
      const bR = W / 2 + 1.2;
      hedgeRun(k, (aL + gapX - gw / 2) / 2, backZ, gapX - gw / 2 - aL, 1.2, 0.7);
      hedgeRun(k, (gapX + gw / 2 + bR) / 2, backZ, bR - gapX - gw / 2, 1.2, 0.7);
      for (const gx of [gapX - gw / 2 - 0.1, gapX + gw / 2 + 0.1]) {
        k.geo(rbox(0.16, 1.5, 0.16, 0.02), "wood.dark", { p: [gx, 0.75, backZ] });
        k.geo(rbox(0.22, 0.06, 0.22, 0.01), "wood.dark", { p: [gx, 1.53, backZ] });
      }
      k.asset("hayBale", { p: [right + 0.6, 0, hedgeZ + 2.4], ry: -0.7 }, { variant: "round" });
      const want = k.n(40);
      for (let i = 0; i < want; i++) {
        const r = k.rnd();
        let x;
        let z;
        if (r < 0.55) {
          x = k.range(-W / 2 - 12, W / 2 + 12);
          z = hedgeZ - k.range(2.4, 12);
        } else {
          const sd = r < 0.78 ? -1 : 1;
          x = sd * (W / 2 + k.range(3.2, 11));
          z = k.range(hedgeZ - 2, SL + 9);
        }
        cheapTree(k, x, k.surfaceAt(x, z) - 0.05, z, 0.85 + k.rnd() * 0.55, k.chance(0.22), 0.85 + k.rnd() * 0.3);
      }
      const bushes = [];
      for (let i = 0; i < k.n(6); i++) {
        const sd = i % 2 ? 1 : -1;
        const z = k.range(SL - 8, D / 2);
        bushes.push({ p: [sd * (W / 2 + k.range(1.4, 2.8)), 0, z], ry: k.rnd() * 6, s: 0.8 + k.rnd() * 0.5 });
      }
      k.instances("bush", bushes, { variant: "green" });
      k.env({ sky: 7909606, horizon: 14872306, ground: 6191676, background: 13821682, fog: { color: 14214894, near: 45, far: 150 }, ibl: 0.6 });
      k.hemi(14084351, 5201712, 0.6);
      k.sun(16767398, 3, [-0.62, 0.5, 0.6], { span: 30, target: [0, 0, SL - far / 2] });
    }
  }
};
export {
  archeryRange
};
