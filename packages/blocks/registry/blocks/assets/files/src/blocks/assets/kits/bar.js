/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Box3, BoxGeometry, CylinderGeometry, Matrix4, Mesh, Quaternion, SphereGeometry, TorusGeometry, Vector3 } from "@iwsdk/core";
import { anchorPosition, makeAsset } from "../asset.js";
import { lathe, rbox } from "../core.js";
import { tileFloor } from "../kit-ctx.js";
import { colorMat } from "../look.js";
import { windowFrame } from "../parts/arch.js";
const PI = Math.PI;
const TOP_H = 1.07;
const DARK = 1577488;
const TOP = colorMat(1970442, "gloss");
const LEATHER = colorMat(2758418, "satin");
const AMBER_GLOW = colorMat(16756832, "glow");
const NIGHT = colorMat(1780292, "glow");
const ICE = colorMat(15398911, "gloss");
const ICE_CUBE = colorMat(12575478, "glass");
const ICE_DEEP = colorMat(6262696, "gloss");
const CYAN_GLOW = colorMat(4186367, "glow");
const RUNNER = colorMat(2911612, "cloth");
const FRIDGE = colorMat(6266056, "glow");
const RUNNER_EDGE = colorMat(12095806, "satin");
const STEM = colorMat(15267576, "glass");
const COOL_GLOW = colorMat(14085375, "glow");
const PINK_GLOW = colorMat(16732064, "glow");
const PANEL = 4860956;
const BEER = colorMat(14721072, "gloss");
const PINK_DRINK = colorMat(15224954, "gloss");
const AMBER_DRINK = colorMat(13137962, "gloss");
const GLASS = [8011026, 3103274, 14280418, 10181146, 2244718, 5967646, 13213754, 6954826].map((c) => colorMat(c, "gloss"));
const LABELS = ["paper.white", "paper.kraft", DARK, "metal.gold"];
const CAPS = ["metal.gold", "rubber.black", "lacquer.red", "metal.steel"];
function frame(o, ry) {
  const s = Math.sin(ry);
  const c = Math.cos(ry);
  return (u, y, n) => [o[0] + u * c + n * s, o[1] + y, o[2] - u * s + n * c];
}
function bottle(k, p, style, glass, label, cap, ry = 0, seg = 8) {
  const g = GLASS[glass % GLASS.length];
  const lb = LABELS[label % LABELS.length];
  const cp = CAPS[cap % CAPS.length];
  const [x, y, z] = p;
  if (style === 1) {
    k.geo(rbox(0.08, 0.17, 0.08, 0.012), g, { p: [x, y + 0.085, z], r: [0, ry, 0] });
    k.geo(new CylinderGeometry(0.014, 0.03, 0.04, 8), g, { p: [x, y + 0.19, z] });
    k.geo(new CylinderGeometry(0.014, 0.014, 0.03, 8), g, { p: [x, y + 0.22, z] });
    k.geo(new BoxGeometry(0.06, 0.07, 4e-3), lb, { p: [x + Math.sin(ry) * 0.041, y + 0.08, z + Math.cos(ry) * 0.041], r: [0, ry, 0] });
    k.geo(new CylinderGeometry(0.018, 0.018, 0.025, 8), cp, { p: [x, y + 0.245, z] });
    return;
  }
  const prof = {
    0: [[0.036, 0], [0.038, 0.01], [0.038, 0.18], [0.03, 0.21], [0.013, 0.235], [0.012, 0.28]],
    2: [[0.036, 0], [0.037, 0.01], [0.037, 0.19], [0.024, 0.22], [0.012, 0.25], [0.012, 0.3]],
    3: [[0.05, 0], [0.052, 0.01], [0.052, 0.12], [0.04, 0.15], [0.016, 0.165], [0.015, 0.2]],
    4: [[0.028, 0], [0.03, 0.01], [0.03, 0.24], [0.016, 0.28], [0.01, 0.3], [0.01, 0.33]]
  };
  const pr = prof[style] ?? prof[0];
  const h = pr[pr.length - 1][1];
  const r = pr[2][0];
  const nr = pr[pr.length - 1][0];
  k.geo(lathe([...pr, [0, h]], seg), g, { p: [x, y, z] });
  k.geo(new CylinderGeometry(r + 2e-3, r + 2e-3, h * 0.28, seg, 1, true), lb, { p: [x, y + h * 0.36, z] });
  k.geo(new CylinderGeometry(nr + 3e-3, nr + 3e-3, 0.03, 6, 1, true), cp, { p: [x, y + h, z] });
}
function bottleRow(k, at, u0, u1, y, n, seg = 8) {
  let u = u0 + 0.05;
  while (u < u1 - 0.05) {
    const style = Math.floor(k.rnd() * 5);
    const bw = style === 3 ? 0.11 : style === 1 ? 0.1 : 0.085;
    if (u + bw / 2 > u1) break;
    if (!k.chance(0.08)) bottle(k, at(u, y, n + k.range(-0.02, 0.02)), style, Math.floor(k.rnd() * 8), Math.floor(k.rnd() * 4), Math.floor(k.rnd() * 4), 0, seg);
    u += bw + k.range(5e-3, 0.03);
  }
}
function stemware(k, p, kind, hang = false) {
  const prof = [
    [[0.035, 0], [0.036, 4e-3], [4e-3, 8e-3], [4e-3, 0.09], [0.012, 0.095], [0.05, 0.115], [0.052, 0.135], [0.047, 0.13], [0, 0.105]],
    [[0.035, 0], [0.036, 4e-3], [4e-3, 8e-3], [4e-3, 0.09], [8e-3, 0.095], [0.06, 0.16], [0.056, 0.16], [0, 0.1]],
    [[0, 0], [0.04, 0], [0.042, 4e-3], [0.042, 0.085], [0.039, 0.085], [0.038, 0.012], [0, 0.012]]
  ];
  k.geo(lathe(prof[kind % 3], hang ? 6 : 8), STEM, { p, r: hang ? [PI, 0, 0] : void 0 });
}
function drink(k, p, kind, liquid) {
  const [x, y, z] = p;
  if (kind === 3) {
    k.geo(new CylinderGeometry(0.036, 0.03, 0.12, 10), liquid, { p: [x, y + 0.062, z] });
    k.geo(new CylinderGeometry(0.037, 0.036, 0.02, 10), "paper.white", { p: [x, y + 0.132, z] });
    k.geo(new CylinderGeometry(0.04, 0.033, 0.15, 10, 1, true), STEM, { p: [x, y + 0.075, z] });
    return;
  }
  stemware(k, p, kind);
  if (kind === 0) k.geo(new CylinderGeometry(0.046, 0.014, 0.022, 10), liquid, { p: [x, y + 0.118, z] });
  else if (kind === 1) k.geo(new CylinderGeometry(0.05, 6e-3, 0.05, 10), liquid, { p: [x, y + 0.13, z] });
  else {
    k.geo(new CylinderGeometry(0.036, 0.036, 0.04, 10), liquid, { p: [x, y + 0.033, z] });
    k.geo(new BoxGeometry(0.04, 0.04, 0.04), ICE, { p: [x, y + 0.05, z], r: [0.3, 0.5, 0.2] });
  }
}
function till(k, p) {
  const [x, y, z] = p;
  k.geo(rbox(0.4, 0.1, 0.36, 0.01), "plastic.dark", { p: [x, y + 0.05, z] });
  k.geo(new CylinderGeometry(0.02, 0.03, 0.14, 8), "plastic.dark", { p: [x, y + 0.17, z + 0.02] });
  k.geo(rbox(0.32, 0.22, 0.03, 0.01), "plastic.dark", { p: [x, y + 0.3, z - 0], r: [0.35, 0, 0] });
  k.geo(new BoxGeometry(0.28, 0.18, 5e-3), "glow.screen", { p: [x, y + 0.3, z - 0.017], r: [0.35, 0, 0] });
  k.geo(rbox(0.07, 0.03, 0.12, 6e-3), "plastic.dark", { p: [x + 0.26, y + 0.015, z - 0.05] });
}
function railBottle(k, p, glass, label) {
  bottle(k, p, 0, glass, label, 3);
  k.geo(new CylinderGeometry(3e-3, 4e-3, 0.05, 5), "metal.steel", { p: [p[0], p[1] + 0.31, p[2] + 0.01], r: [0.5, 0, 0] });
}
function backBar(k, at, ry, len, H, fridgeU) {
  const r = [0, ry, 0];
  const dep = 0.55;
  k.geo(new BoxGeometry(len, 0.86, dep - 0.02), "wood.dark", { p: at(0, 0.47, dep / 2), r });
  k.geo(new BoxGeometry(len, 0.08, dep - 0.08), DARK, { p: at(0, 0.04, dep / 2 - 0.03), r });
  k.geo(rbox(len + 0.04, 0.04, dep + 0.03, 0.01), TOP, { p: at(0, 0.92, dep / 2), r });
  const doors = Math.max(2, Math.round(len / 0.6));
  const dw = len / doors;
  for (let i = 0; i < doors; i++) {
    const u = -len / 2 + (i + 0.5) * dw;
    if (fridgeU.some((f) => Math.abs(f - u) < dw / 2)) continue;
    k.geo(rbox(dw - 0.05, 0.66, 0.02, 6e-3), "wood.mid", { p: at(u, 0.47, dep), r });
    k.geo(new SphereGeometry(0.014, 6, 5), "metal.brass", { p: at(u + dw / 2 - 0.07, 0.62, dep + 0.015) });
  }
  for (const f of fridgeU) {
    const u = -len / 2 + (Math.floor((f + len / 2) / dw) + 0.5) * dw;
    const fw = dw - 0.04;
    k.geo(rbox(fw, 0.7, 0.03, 0.01), "metal.brushed", { p: at(u, 0.47, dep + 5e-3), r });
    k.geo(new BoxGeometry(fw - 0.06, 0.6, 0.012), FRIDGE, { p: at(u, 0.47, dep + 6e-3), r });
    for (const yy of [0.215, 0.455]) k.geo(new BoxGeometry(fw - 0.06, 0.012, 0.01), "metal.chrome", { p: at(u, yy, dep + 0.014), r });
    for (const yy of [0.22, 0.46]) {
      for (let j = 0; j < 5; j++) k.geo(new CylinderGeometry(0.018, 0.02, 0.15, 6), GLASS[j % 2], { p: at(u - fw / 2 + 0.07 + j * ((fw - 0.14) / 4), yy + 0.075, dep + 0.024) });
    }
    k.geo(new BoxGeometry(0.02, 0.3, 0.02), "metal.chrome", { p: at(u + fw / 2 - 0.05, 0.5, dep + 0.035), r });
  }
  const y0 = 1.02;
  const y1 = Math.min(H - 0.45, 2.7);
  k.bgGeo(new BoxGeometry(len, y1 - y0, 0.02), AMBER_GLOW, { p: at(0, (y0 + y1) / 2, 0.012), r });
  const bays = Math.max(2, Math.round(len / 1.2));
  for (let i = 0; i <= bays; i++) {
    k.geo(rbox(0.07, y1 - y0 + 0.1, 0.3, 0.01), "wood.dark", { p: at(-len / 2 + i * len / bays, (y0 + y1) / 2, 0.15), r });
  }
  const shelves = [1.3, 1.72, 2.14].filter((y) => y < y1 - 0.25);
  const pts = [];
  for (const y of shelves) {
    k.geo(new BoxGeometry(len, 0.03, 0.27), "wood.dark", { p: at(0, y, 0.15), r });
    k.geo(new BoxGeometry(len, 0.012, 0.01), "glow.warm", { p: at(0, y - 0.02, 0.28), r });
    for (let i = 0; i < bays; i++) {
      const a = -len / 2 + i * len / bays + 0.04;
      bottleRow(k, at, a, a + len / bays - 0.08, y + 0.015, 0.14, 6);
      pts.push(at(a + len / bays / 2, y + 0.015, 0.2));
    }
  }
  for (let i = 0; i < bays; i++) {
    const a = -len / 2 + i * len / bays + 0.15;
    bottleRow(k, at, a, a + len / bays * 0.45, 0.94, 0.12, 6);
  }
  k.geo(rbox(len + 0.1, 0.12, 0.36, 0.02), "wood.dark", { p: at(0, y1 + 0.06, 0.16), r });
  k.geo(new BoxGeometry(len + 0.14, 0.04, 0.4), "wood.mid", { p: at(0, y1 + 0.14, 0.18), r });
  k.geo(new BoxGeometry(len, 0.015, 0.012), "glow.warm", { p: at(0, y1 - 0.01, 0.3), r });
  return pts;
}
function barCounter(k, x0, x1, cz, dep) {
  const len = x1 - x0;
  const cx = (x0 + x1) / 2;
  const fz = cz - dep / 2;
  k.geo(new BoxGeometry(len, TOP_H - 0.06, dep - 0.1), "wood.dark", { p: [cx, (TOP_H - 0.06) / 2, cz + 0.03] });
  k.geo(rbox(len + 0.03, 0.05, dep + 0.04, 0.015), TOP, { p: [cx, TOP_H - 0.025, cz] });
  k.geo(new CylinderGeometry(0.04, 0.04, len, 10), LEATHER, { p: [cx, TOP_H - 0.02, fz - 0.01], r: [0, 0, PI / 2] });
  const n = Math.max(1, Math.round(len / 0.62));
  const pw = len / n;
  for (let i = 0; i <= n; i++) k.geo(rbox(0.06, TOP_H - 0.2, 0.03, 8e-3), "wood.mid", { p: [x0 + i * pw, 0.12 + (TOP_H - 0.2) / 2, fz + 0.035] });
  for (let i = 0; i < n; i++) k.geo(new BoxGeometry(pw - 0.12, TOP_H - 0.42, 0.012), PANEL, { p: [x0 + (i + 0.5) * pw, 0.22 + (TOP_H - 0.42) / 2, fz + 0.045] });
  k.geo(rbox(len, 0.06, 0.04, 0.01), "wood.mid", { p: [cx, TOP_H - 0.1, fz + 0.03] });
  k.geo(rbox(len, 0.06, 0.04, 0.01), "wood.mid", { p: [cx, 0.15, fz + 0.03] });
  k.geo(new BoxGeometry(len, 0.11, 0.02), DARK, { p: [cx, 0.055, fz + 0.06] });
  k.geo(new CylinderGeometry(0.025, 0.025, len - 0.1, 10), "metal.brass", { p: [cx, 0.22, fz - 0.2], r: [0, 0, PI / 2] });
  for (let x = x0 + 0.3; x < x1; x += 1) k.geo(new BoxGeometry(0.03, 0.03, 0.2), "metal.brass", { p: [x, 0.22, fz - 0.1] });
  const sz = cz + dep / 2;
  k.geo(new BoxGeometry(len - 0.06, TOP_H - 0.25, 0.01), DARK, { p: [cx, 0.12 + (TOP_H - 0.25) / 2, sz - 0.12] });
  for (const y of [0.18, 0.55]) k.geo(new BoxGeometry(len - 0.06, 0.02, 0.3), "metal.brushed", { p: [cx, y, sz - 0.18] });
  k.geo(new BoxGeometry(len, 0.1, 0.02), DARK, { p: [cx, 0.05, sz - 0.02] });
  k.solid([len, TOP_H, dep], [cx, TOP_H / 2, cz]);
}
function tapTower(k, x, z, n) {
  const y = TOP_H;
  const span = 0.13 * (n - 1) + 0.12;
  k.geo(new CylinderGeometry(0.045, 0.055, 0.04, 14), "metal.chrome", { p: [x, y + 0.02, z - 0.08] });
  k.geo(new CylinderGeometry(0.035, 0.035, 0.38, 12), "metal.chrome", { p: [x, y + 0.21, z - 0.08] });
  k.geo(new CylinderGeometry(0.038, 0.038, span, 12), "metal.chrome", { p: [x, y + 0.42, z - 0.08], r: [0, 0, PI / 2] });
  const handles = ["lacquer.black", GLASS[5], "wood.mid", GLASS[1], "metal.gold", "paper.white"];
  for (let i = 0; i < n; i++) {
    const tx = x - span / 2 + 0.06 + i * 0.13;
    k.geo(new CylinderGeometry(0.018, 0.018, 0.07, 8), "metal.chrome", { p: [tx, y + 0.42, z - 0.04], r: [PI / 2, 0, 0] });
    k.geo(new CylinderGeometry(9e-3, 0.012, 0.06, 8), "metal.chrome", { p: [tx, y + 0.38, z - 5e-3] });
    k.geo(new CylinderGeometry(0.016, 0.011, 0.17, 8), handles[i % handles.length], { p: [tx, y + 0.53, z - 0.035], r: [-0.2, 0, 0] });
    k.geo(new CylinderGeometry(0.02, 0.02, 0.03, 8), "metal.chrome", { p: [tx, y + 0.455, z - 0.045] });
    k.geo(new BoxGeometry(0.034, 0.05, 4e-3), i % 2 ? "paper.white" : "metal.gold", { p: [tx, y + 0.56, z - 0.015], r: [-0.2, 0, 0] });
  }
  k.geo(rbox(span + 0.08, 0.02, 0.16, 6e-3), "metal.brushed", { p: [x, y + 0.01, z + 0.02] });
  for (let i = 0; i < 8; i++) k.geo(new BoxGeometry(span + 0.02, 4e-3, 6e-3), DARK, { p: [x, y + 0.021, z - 0.04 + i * 0.016] });
  return { nozzle: [x - span / 2 + 0.06, y + 0.35, z - 5e-3], tray: [x - span / 2 + 0.06, y + 0.022, z + 0.02] };
}
function iceWell(k, x, z, w, d, y = TOP_H) {
  const h = 0.09;
  const t = 0.014;
  k.geo(new BoxGeometry(w, 0.01, d), "metal.brushed", { p: [x, y + 5e-3, z] });
  for (const s of [-1, 1]) {
    k.geo(new BoxGeometry(w, h, t), "metal.brushed", { p: [x, y + h / 2, z + s * (d / 2 - t / 2)] });
    k.geo(new BoxGeometry(t, h, d), "metal.brushed", { p: [x + s * (w / 2 - t / 2), y + h / 2, z] });
    k.geo(new CylinderGeometry(8e-3, 8e-3, w, 6), "metal.chrome", { p: [x, y + h, z + s * (d / 2 - 4e-3)], r: [0, 0, PI / 2] });
    k.geo(new CylinderGeometry(8e-3, 8e-3, d, 6), "metal.chrome", { p: [x + s * (w / 2 - 4e-3), y + h, z], r: [PI / 2, 0, 0] });
  }
  k.geo(new BoxGeometry(w - 2 * t, 0.012, d - 2 * t), ICE_DEEP, { p: [x, y + h - 0.045, z] });
  for (let i = 0; i < k.n(70, 24); i++) {
    const u = k.range(-1, 1);
    const v = k.range(-1, 1);
    const heap = 0.018 * (1 - Math.max(Math.abs(u), Math.abs(v)));
    k.geo(new BoxGeometry(0.024, 0.024, 0.024), i % 3 ? ICE_CUBE : ICE, { p: [x + u * (w / 2 - t - 0.014), y + h - 0.03 + heap + k.range(0, 6e-3), z + v * (d / 2 - t - 0.014)], r: [k.range(-0.6, 0.6), k.rnd() * 6, k.range(-0.6, 0.6)] });
  }
  k.geo(new CylinderGeometry(0.035, 0.03, 0.1, 10, 1, true), "metal.steel", { p: [x + w / 2 - 0.08, y + h + 0.02, z], r: [0, 0, PI / 2 - 0.25] });
  return [x, y + h + 0.01, z];
}
function garnishTray(k, x, z, y = TOP_H) {
  const w = 0.4;
  const d = 0.14;
  k.geo(rbox(w, 0.05, d, 8e-3), "metal.brushed", { p: [x, y + 0.025, z] });
  k.geo(new BoxGeometry(w - 0.02, 0.01, d - 0.02), DARK, { p: [x, y + 0.046, z] });
  for (let i = 1; i < 4; i++) k.geo(new BoxGeometry(6e-3, 0.05, d - 0.02), "metal.brushed", { p: [x - w / 2 + i * w / 4, y + 0.028, z] });
  for (let i = 0; i < 4; i++) {
    const cx = x - w / 2 + (i + 0.5) * (w / 4);
    for (let j = 0; j < 6; j++) {
      const p = [cx + k.range(-0.025, 0.025), y + 0.045 + j % 3 * 6e-3, z + k.range(-0.04, 0.04)];
      const ry = k.rnd() * 6;
      if (i === 0) k.geo(new CylinderGeometry(0.025, 0.025, 0.02, 8, 1, false, 0, PI / 2.5), "food.appleGreen", { p, r: [PI / 2, ry, 0] });
      else if (i === 1) k.geo(new CylinderGeometry(0.024, 0.024, 6e-3, 10), "food.lemon", { p, r: [k.range(-0.5, 0.5), ry, 0.4] });
      else if (i === 2) k.geo(new SphereGeometry(0.011, 8, 6), "food.cherry", { p });
      else k.geo(new SphereGeometry(0.018, 6, 4), "foliage.leaf", { p, s: [1, 0.25, 0.6], r: [0.3, ry, 0] });
    }
  }
  return [x, y + 0.05, z];
}
function barTools(k, x, z, y = TOP_H) {
  k.geo(new CylinderGeometry(0.022, 0.012, 0.04, 12, 1, true), "metal.steel", { p: [x, y + 0.06, z] });
  k.geo(new CylinderGeometry(0.012, 0.02, 0.03, 12, 1, true), "metal.steel", { p: [x, y + 0.025, z] });
  k.geo(new CylinderGeometry(3e-3, 3e-3, 0.3, 5), "metal.steel", { p: [x + 0.08, y + 6e-3, z + 0.02], r: [0, 0.3, PI / 2] });
  k.geo(new SphereGeometry(8e-3, 6, 4), "metal.steel", { p: [x + 0.225, y + 8e-3, z + 0.065] });
  k.geo(new CylinderGeometry(0.012, 0.016, 0.22, 8), "wood.light", { p: [x - 0.02, y + 0.016, z + 0.07], r: [0, -0.4, PI / 2] });
}
function pendant(k, x, z, ceiling, drop, shade = "metal.brass") {
  const y = ceiling - drop;
  k.geo(new CylinderGeometry(5e-3, 5e-3, drop, 5), DARK, { p: [x, ceiling - drop / 2, z] });
  k.geo(lathe([[0.015, 0.16], [0.03, 0.155], [0.12, 0.05], [0.15, 0], [0.145, 0], [0.11, 0.045], [0.025, 0.15], [0, 0.152]], 14), shade, { p: [x, y - 0.16, z] });
  k.geo(new SphereGeometry(0.045, 10, 8), "glow.warm", { p: [x, y - 0.15, z] });
}
function seated(k, seed, seats, expression) {
  if (!seats.length) return;
  let src;
  try {
    src = makeAsset("customer", { theme: k.theme, seed, variant: "adult", state: { pose: "sit", expression } });
  } catch (error) {
    console.warn(`[kit ${k.id}] customer failed:`, error.message);
    return;
  }
  src.updateMatrixWorld(true);
  const s = anchorPosition(src, "seat", new Vector3());
  const dy = s ? s.y : 0.45;
  const dz = s ? s.z : 0;
  const meshes = [];
  src.traverse((o) => {
    if (o.isMesh && o.visible) meshes.push(o);
  });
  const up = new Vector3(0, 1, 0);
  for (const q of seats) {
    const place = new Matrix4().compose(
      new Vector3(q.p[0] - Math.sin(q.yaw) * dz, q.p[1] + 0.01 - dy, q.p[2] - Math.cos(q.yaw) * dz),
      new Quaternion().setFromAxisAngle(up, q.yaw),
      new Vector3(1, 1, 1)
    );
    for (const me of meshes) {
      const m = new Matrix4().multiplyMatrices(place, me.matrixWorld);
      const mat = me.material;
      if (Array.isArray(me.material) || mat.map || me.isInstancedMesh) {
        const c = new Mesh(me.geometry, me.material);
        m.decompose(c.position, c.quaternion, c.scale);
        c.name = "bar:customer-part";
        k.add(c);
        continue;
      }
      k.geo(me.geometry.clone().applyMatrix4(m), mat);
    }
  }
}
function dartboardDisc(k, c) {
  const [x, y, z] = c;
  const RED = colorMat(12592682, "satin");
  const GREEN = colorMat(2062906, "satin");
  const CREAM = colorMat(15260856, "cloth");
  const BLACK = colorMat(1315344, "cloth");
  const face = (r, t, look, dz, a0 = 0, al = 2 * PI, seg = 2) => k.geo(new CylinderGeometry(r, r, t, seg, 1, false, a0, al), look, { p: [x, y, z + dz], r: [PI / 2, 0, 0] });
  k.geo(rbox(0.62, 0.62, 0.03, 0.01), "wood.dark", { p: [x, y, z + 0.015] });
  k.geo(new BoxGeometry(0.56, 0.56, 0.01), "paper.kraft", { p: [x, y, z + 0.032] });
  face(0.225, 0.04, BLACK, 0.05, 0, 2 * PI, 24);
  const wedge = 2 * PI / 20;
  const rings = [
    [0.17, RED, GREEN],
    [0.162, BLACK, CREAM],
    [0.107, RED, GREEN],
    [0.099, BLACK, CREAM]
  ];
  rings.forEach(([r, a, b], j) => {
    for (let i = 0; i < 20; i++) face(r, 4e-3, i % 2 ? b : a, 0.072 + j * 2e-3, -wedge / 2 + i * wedge, wedge);
  });
  face(0.016, 4e-3, GREEN, 0.081, 0, 2 * PI, 12);
  face(64e-4, 4e-3, RED, 0.083, 0, 2 * PI, 10);
  k.geo(new TorusGeometry(0.171, 15e-4, 4, 40), "metal.steel", { p: [x, y, z + 0.08] });
  k.geo(new TorusGeometry(0.2, 4e-3, 4, 40), "metal.steel", { p: [x, y, z + 0.072] });
  for (const [u, v] of [[0.03, 0.06], [-0.05, 0.11], [0.09, -0.02]]) {
    k.geo(new CylinderGeometry(4e-3, 3e-3, 0.09, 5), "metal.brass", { p: [x + u, y + v, z + 0.12], r: [PI / 2, 0, 0] });
    k.geo(new BoxGeometry(0.03, 2e-3, 0.03), RED, { p: [x + u, y + v, z + 0.17] });
    k.geo(new BoxGeometry(2e-3, 0.03, 0.03), RED, { p: [x + u, y + v, z + 0.17] });
  }
}
function speedRail(k, x0, x1, face) {
  const len = x1 - x0;
  const cx = (x0 + x1) / 2;
  const y = 0.74;
  k.geo(rbox(len, 0.07, 0.1, 8e-3), "metal.brushed", { p: [cx, y + 0.035, face + 0.05] });
  k.geo(new BoxGeometry(len - 0.02, 0.01, 0.08), DARK, { p: [cx, y + 0.071, face + 0.05] });
  for (const s of [x0 + 0.05, x1 - 0.05]) k.geo(new BoxGeometry(0.02, 0.2, 0.02), "metal.steel", { p: [s, y + 0.1, face + 5e-3] });
  const n = Math.floor(len / 0.1);
  for (let i = 0; i < n; i++) {
    if (k.chance(0.12)) continue;
    railBottle(k, [x0 + 0.05 + i * (len - 0.1) / Math.max(1, n - 1), y + 0.02, face + 0.05], Math.floor(k.rnd() * 8), i % 4);
  }
}
function dartLying(k, p, ry) {
  const [x, y, z] = p;
  const s = Math.sin(ry);
  const c = Math.cos(ry);
  const at = (t, h = 6e-3) => [x + s * t, y + h, z + c * t];
  k.geo(new CylinderGeometry(12e-4, 2e-3, 0.032, 5), "metal.steel", { p: at(0.075), r: [PI / 2, ry, 0] });
  k.geo(new CylinderGeometry(35e-4, 35e-4, 0.05, 8), "metal.brass", { p: at(0.035), r: [PI / 2, ry, 0] });
  k.geo(new CylinderGeometry(22e-4, 22e-4, 0.04, 6), "plastic.dark", { p: at(-0.01), r: [PI / 2, ry, 0] });
  k.geo(new BoxGeometry(0.03, 15e-4, 0.035), colorMat(12592682, "satin"), { p: at(-0.04, 6e-3), r: [0, ry, 0] });
  k.geo(new BoxGeometry(15e-4, 0.024, 0.035), colorMat(12592682, "satin"), { p: at(-0.04, 0.012), r: [0, ry, 0] });
}
function napkins(k, x, z) {
  k.geo(rbox(0.12, 0.13, 0.08, 8e-3), "metal.chrome", { p: [x, TOP_H + 0.065, z] });
  k.geo(new BoxGeometry(0.1, 0.1, 0.085), "paper.white", { p: [x, TOP_H + 0.075, z] });
}
function menuCard(k, x, z, ry) {
  k.geo(rbox(0.1, 0.02, 0.06, 5e-3), "wood.dark", { p: [x, TOP_H + 0.01, z], r: [0, ry, 0] });
  k.geo(new BoxGeometry(0.11, 0.17, 4e-3), "paper.kraft", { p: [x, TOP_H + 0.1, z], r: [-0.12, ry, 0] });
  k.geo(new BoxGeometry(0.08, 0.012, 5e-3), GLASS[5], { p: [x, TOP_H + 0.16, z], r: [-0.12, ry, 0] });
}
function coaster(k, x, z) {
  k.geo(new CylinderGeometry(0.048, 0.048, 4e-3, 12), "paper.kraft", { p: [x, TOP_H + 2e-3, z] });
}
function onBackWall(k, id, x, wallZ, anchor, ay, opts = {}) {
  const g = k.asset(id, { p: [x, 0, wallZ] }, opts);
  if (!g) return void 0;
  g.updateMatrixWorld(true);
  const box = new Box3().setFromObject(g);
  g.position.z += wallZ + 5e-3 - box.min.z;
  g.updateMatrixWorld(true);
  const a = anchorPosition(g, anchor, new Vector3());
  if (a) g.position.y += ay - a.y;
  g.updateMatrixWorld(true);
  const a2 = anchorPosition(g, anchor, new Vector3());
  return a2 ? [a2.x, a2.y, a2.z] : [x, ay, wallZ + 0.05];
}
function jukebox(k, x, z) {
  const body = GLASS[5];
  k.geo(rbox(0.8, 1.15, 0.55, 0.06), body, { p: [x, 0.575, z + 0.28] });
  k.geo(new CylinderGeometry(0.4, 0.4, 0.55, 20, 1, false, -PI / 2, PI), body, { p: [x, 1.15, z + 0.28], r: [PI / 2, 0, 0] });
  k.geo(new TorusGeometry(0.34, 0.04, 8, 24, PI), AMBER_GLOW, { p: [x, 1.15, z + 0.56] });
  k.geo(new TorusGeometry(0.25, 0.025, 6, 20, PI), PINK_GLOW, { p: [x, 1.15, z + 0.56] });
  k.geo(new BoxGeometry(0.5, 0.3, 0.02), "glow.warm", { p: [x, 0.92, z + 0.56] });
  for (const s of [-1, 1]) k.geo(new BoxGeometry(0.05, 0.75, 0.04), COOL_GLOW, { p: [x + s * 0.36, 0.55, z + 0.55] });
  k.geo(new BoxGeometry(0.56, 0.36, 0.02), DARK, { p: [x, 0.42, z + 0.56] });
  for (let i = 0; i < 6; i++) k.geo(new BoxGeometry(0.48, 0.012, 0.01), "metal.chrome", { p: [x, 0.28 + i * 0.05, z + 0.575] });
  k.solid([0.8, 1.4, 0.6], [x, 0.7, z + 0.3]);
}
const FONT = {
  A: [[[0, 0], [0.35, 1], [0.7, 0]], [[0.15, 0.42], [0.55, 0.42]]],
  B: [[[0, 0], [0, 1], [0.45, 1], [0.6, 0.88], [0.6, 0.64], [0.45, 0.52], [0, 0.52]], [[0.45, 0.52], [0.66, 0.4], [0.66, 0.12], [0.5, 0], [0, 0]]],
  C: [[[0.7, 0.85], [0.5, 1], [0.2, 1], [0, 0.75], [0, 0.25], [0.2, 0], [0.5, 0], [0.7, 0.15]]],
  D: [[[0, 0], [0, 1], [0.4, 1], [0.68, 0.75], [0.68, 0.25], [0.4, 0], [0, 0]]],
  E: [[[0.65, 1], [0, 1], [0, 0], [0.65, 0]], [[0, 0.5], [0.5, 0.5]]],
  H: [[[0, 0], [0, 1]], [[0.7, 0], [0.7, 1]], [[0, 0.5], [0.7, 0.5]]],
  I: [[[0.35, 0], [0.35, 1]]],
  K: [[[0, 0], [0, 1]], [[0.65, 1], [0, 0.4]], [[0.22, 0.6], [0.7, 0]]],
  L: [[[0, 1], [0, 0], [0.6, 0]]],
  N: [[[0, 0], [0, 1], [0.7, 0], [0.7, 1]]],
  O: [[[0.35, 1], [0.62, 0.85], [0.7, 0.5], [0.62, 0.15], [0.35, 0], [0.08, 0.15], [0, 0.5], [0.08, 0.85], [0.35, 1]]],
  P: [[[0, 0], [0, 1], [0.5, 1], [0.68, 0.85], [0.68, 0.62], [0.5, 0.48], [0, 0.48]]],
  R: [[[0, 0], [0, 1], [0.5, 1], [0.68, 0.85], [0.68, 0.62], [0.5, 0.48], [0, 0.48]], [[0.35, 0.48], [0.7, 0]]],
  S: [[[0.68, 0.85], [0.5, 1], [0.15, 1], [0, 0.82], [0.05, 0.6], [0.35, 0.5], [0.65, 0.4], [0.7, 0.18], [0.55, 0], [0.18, 0], [0, 0.15]]],
  T: [[[0, 1], [0.7, 1]], [[0.35, 1], [0.35, 0]]],
  U: [[[0, 1], [0, 0.25], [0.15, 0], [0.55, 0], [0.7, 0.25], [0.7, 1]]],
  Y: [[[0, 1], [0.35, 0.5], [0.7, 1]], [[0.35, 0.5], [0.35, 0]]]
};
function neonSign(k, text, at, ry, cy, lh, look = PINK_GLOW, icon = true) {
  const chars = [...text.toUpperCase()];
  const lw = lh * 0.7;
  const gap = lh * 0.28;
  const tw = chars.length * (lw + gap) - gap;
  const iw = icon ? lh * 1.1 + gap : 0;
  const W = tw + iw + gap + 0.2;
  const us = -W / 2 + 0.1;
  k.geo(rbox(W, lh + 0.2, 0.03, 0.02), DARK, { p: at(0, cy, 0.015), r: [0, ry, 0] });
  const n = 0.06;
  const P = (u, v) => at(u, v, n);
  const tube = (a, b, lk) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1e-4) return;
    k.geo(new CylinderGeometry(9e-3, 9e-3, len, 5), lk, { p: P((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), r: [0, ry, Math.atan2(b[1] - a[1], b[0] - a[0]) - PI / 2] });
    k.geo(new SphereGeometry(9e-3, 5, 3), lk, { p: P(b[0], b[1]) });
  };
  const v0 = cy - lh / 2;
  if (icon) {
    const isz = lh * 1.1;
    const iu = us + isz / 2;
    const g = (u, v) => [iu + u * isz, v0 + v * lh];
    const glassPts = [[-0.4, 1], [0.4, 1], [0, 0.45], [-0.4, 1]];
    for (let i = 0; i < glassPts.length - 1; i++) tube(g(...glassPts[i]), g(...glassPts[i + 1]), COOL_GLOW);
    tube(g(0, 0.45), g(0, 0.05), COOL_GLOW);
    tube(g(-0.22, 0.05), g(0.22, 0.05), COOL_GLOW);
    const o = g(0.12, 0.85);
    k.geo(new SphereGeometry(0.03, 8, 6), "food.appleGreen", { p: P(o[0], o[1]) });
  }
  chars.forEach((ch, i) => {
    const strokes = FONT[ch];
    if (!strokes) return;
    const u = us + iw + i * (lw + gap);
    for (const st of strokes) for (let j = 0; j < st.length - 1; j++) tube([u + st[j][0] * lh, v0 + st[j][1] * lh], [u + st[j + 1][0] * lh, v0 + st[j + 1][1] * lh], look);
  });
}
function print(k, at, ry, w, h, cols) {
  const r = [0, ry, 0];
  k.geo(new BoxGeometry(w, h, 0.03), "wood.dark", { p: at(0, 0, 0.015), r });
  k.geo(new BoxGeometry(w - 0.07, h - 0.07, 6e-3), "paper.kraft", { p: at(0, 0, 0.032), r });
  k.geo(new BoxGeometry(w - 0.18, h * 0.45, 6e-3), cols[0], { p: at(0, h * 0.08, 0.036), r });
  k.geo(new BoxGeometry(w * 0.3, w * 0.3, 6e-3), cols[1], { p: at(w * 0.08, h * 0.12, 0.04), r });
  k.geo(new BoxGeometry(w - 0.18, h * 0.06, 6e-3), cols[2], { p: at(0, -h * 0.28, 0.036), r });
}
const bar = {
  bar: {
    desc: "Cocktail bar / pub at night: dark panelled bar counter with brass foot rail, stools and seated regulars, beer tap tower, ice well, garnish tray, shakers and tools on a bar mat, amber-backlit back bar of bottles wrapping the corner, glass gantry with hanging stemware, dartboard with oche and chalk scoreboard, booth, jukebox and neon sign",
    tags: ["bar", "cocktail", "bartender", "pub", "tavern", "saloon", "drinks", "beer", "mixology", "darts", "night", "lounge", "indoor"],
    theme: "cozyWood",
    size: [9, 8],
    params: {
      style: "'cocktail' (default: coupes, cocktail tools, COCKTAILS neon) or 'pub' (six taps, pint glasses, PUB neon, red walls)",
      sign: "neon sign text (default per style)"
    },
    spots: {
      player: "bartender behind the counter, facing the customers",
      work: "bar mat on the counter in front of the bartender (mixing point, 1.07 m)",
      customer: "service point across the counter (standing customer, facing the bartender)",
      queue: "customers waiting behind the service point",
      ui: "free air above the bar, left of the work point, eye height",
      shaker: "cocktail shaker on the bar mat",
      iceWell: "ice surface in the ice well",
      garnish: "garnish tray centre (lime, lemon, cherries, mint)",
      bottles: "speed-rack bottle positions on the counter (list, bottle bases)",
      glasses: "clean glasses on the counter (list, glass bases)",
      taps: "beer tap nozzle (first tap)",
      pint: "drip tray under the first tap (pint glass base)",
      backBar: "back-bar shelf points behind the bartender (list)",
      stools: "bar stool seat tops on the customer side (list)",
      dartboard: "dartboard bullseye (face centre, 1.73 m)",
      oche: "darts throw line (feet, facing the board)",
      darts: "darts lying on the barrel table by the oche (list)",
      booth: "booth table top",
      door: "entrance doorway (feet)"
    },
    build(k) {
      const pub = k.param("style", "cocktail") === "pub";
      const sign = String(k.param("sign", pub ? "PUB" : "COCKTAILS"));
      const { w, d } = k;
      const H = 3.2;
      const left = -w / 2;
      const right = w / 2;
      const back = -d / 2;
      const front = d / 2;
      const cz = k.mr ? 0 : front - 2;
      const dep = 0.7;
      const x0 = k.mr ? -1.3 : Math.max(left + 2.4, -2.1);
      const x1 = k.mr ? 1.3 : right;
      const wz = cz + 0.16;
      k.shell({
        h: H,
        wall: pub ? 5905434 : 2046515,
        floor: "vc.satin",
        floorGeo: tileFloor(w, d, { tile: [1.2, 0.16], colors: [9075820, 8286306, 9865336, 7562839], grout: 2761758, stagger: true, gap: 4e-3, seed: k.seed }),
        ceiling: 1905937,
        skirting: "wood.dark",
        wainscot: { look: PANEL, h: 1.1 }
      });
      barCounter(k, x0, x1, cz, dep);
      if (!k.mr) {
        k.geo(new CylinderGeometry(dep / 2 + 0.02, dep / 2 + 0.02, 0.05, 20, 1, false, PI, PI), TOP, { p: [x0, TOP_H - 0.025, cz] });
        k.geo(new CylinderGeometry(dep / 2 - 0.05, dep / 2 - 0.05, TOP_H - 0.06, 16, 1, false, PI, PI), "wood.dark", { p: [x0, (TOP_H - 0.06) / 2, cz] });
        k.geo(new CylinderGeometry(0.04, 0.04, 0.02, 16, 1, false, PI, PI), LEATHER, { p: [x0, TOP_H - 0.02, cz] });
        k.solid([dep / 2, TOP_H, dep], [x0 - dep / 4, TOP_H / 2, cz]);
      }
      speedRail(k, -0.75, 0.75, cz + 0.33);
      k.geo(rbox(0.5, 0.012, 0.16, 6e-3), "rubber.black", { p: [0, TOP_H + 6e-3, wz] });
      for (let i = 0; i < 9; i++) k.geo(new BoxGeometry(0.47, 4e-3, 6e-3), "rubber.grip", { p: [0, TOP_H + 0.013, wz - 0.06 + i * 0.015] });
      k.spot("work", [0, TOP_H + 0.012, wz]);
      k.asset("cocktailShaker", { p: [0.17, TOP_H + 0.012, wz] }, { variant: "cobbler" });
      k.spot("shaker", [0.17, TOP_H + 0.012, wz]);
      if (!pub) k.asset("cocktailShaker", { p: [-0.18, TOP_H + 0.012, wz + 0.01], ry: 0.4 }, { variant: "boston" });
      barTools(k, 0.3, wz + 0.06);
      k.spot("player", [0, 0, cz + dep / 2 + 0.5], PI);
      k.spot("iceWell", iceWell(k, k.mr ? -0.5 : -0.58, wz + 0.04, 0.42, 0.24));
      k.spot("garnish", garnishTray(k, 0.6, wz + 0.06));
      const cbX = k.mr ? 0.28 : 0.62;
      const cbD = cbX - 0.62;
      k.asset("cuttingBoard", { p: [cbX, TOP_H, wz - 0.17], ry: 0.05 }, { variant: "wood" });
      for (const [lx, lz] of [[0.55, -0.19], [0.6, -0.13]]) {
        k.geo(new SphereGeometry(0.03, 10, 6, 0, PI * 2, 0, PI / 2), "food.lemon", { p: [lx + cbD, TOP_H + 0.04, wz + lz], r: [PI, 0, 0] });
        k.geo(new CylinderGeometry(0.028, 0.028, 4e-3, 10), "food.appleGreen", { p: [lx + cbD, TOP_H + 0.041, wz + lz] });
      }
      k.geo(new BoxGeometry(0.14, 3e-3, 0.03), "metal.chrome", { p: [0.66 + cbD, TOP_H + 0.043, wz - 0.1], r: [0, 0.25, 0] });
      k.geo(rbox(0.1, 0.018, 0.022, 6e-3), "lacquer.black", { p: [0.78 + cbD, TOP_H + 0.048, wz - 0.13], r: [0, 0.25, 0] });
      k.geo(rbox(0.26, 0.02, 0.14, 8e-3), "fabric.light", { p: [-0.1, TOP_H + 0.01, wz + 0.15], r: [0, 0.08, 0] });
      for (let i = 0; i < 3; i++) k.geo(new BoxGeometry(0.26, 4e-3, 6e-3), GLASS[5], { p: [-0.1, TOP_H + 0.021, wz + 0.11 + i * 0.04], r: [0, 0.08, 0] });
      k.geo(new CylinderGeometry(0.05, 0.05, 0.03, 12), "paper.white", { p: [-0.3, TOP_H + 0.015, wz - 0.26] });
      k.geo(new CylinderGeometry(0.03, 0.03, 0.1, 10, 1, true), "metal.steel", { p: [-0.05, TOP_H + 0.05, wz - 0.2] });
      for (let i = 0; i < 9; i++) k.geo(new CylinderGeometry(3e-3, 3e-3, 0.2, 4), i % 2 ? GLASS[5] : "paper.white", { p: [-0.05 + Math.cos(i * 0.7) * 0.015, TOP_H + 0.1, wz - 0.2 + Math.sin(i * 0.7) * 0.015], r: [Math.cos(i) * 0.12, 0, Math.sin(i) * 0.12] });
      const rackX = k.mr ? -1 : -1.12;
      k.geo(rbox(0.56, 0.08, 0.13, 8e-3), "metal.brushed", { p: [rackX, TOP_H + 0.04, wz + 0.06] });
      k.geo(new BoxGeometry(0.53, 0.01, 0.1), DARK, { p: [rackX, TOP_H + 0.081, wz + 0.06] });
      const bottlePts = [];
      [[0, 0], [2, 2], [3, 1], [1, 0], [5, 3]].forEach(([g, l], i) => {
        const p = [rackX - 0.22 + i * 0.11, TOP_H + 0.02, wz + 0.06];
        railBottle(k, p, g, l);
        bottlePts.push(p);
      });
      k.spotList("bottles", bottlePts);
      const tap = tapTower(k, k.mr ? pub ? 0.85 : 0.95 : pub ? 1.25 : 1.2, cz - 0.02, pub ? 6 : 4);
      k.spot("taps", tap.nozzle);
      k.spot("pint", tap.tray);
      const gx = k.mr ? -1 : -1.72;
      const gz = k.mr ? cz - 0.22 : wz + 0;
      k.geo(rbox(0.42, 0.01, 0.2, 5e-3), "rubber.grip", { p: [gx, TOP_H + 5e-3, gz] });
      const glassPts = [];
      for (let i = 0; i < 6; i++) glassPts.push([gx - 0.15 + i % 3 * 0.15, TOP_H + 0.01, gz - 0.05 + Math.floor(i / 3) * 0.1]);
      glassPts.forEach((p, i) => pub ? stemware(k, p, 2) : stemware(k, p, i < 3 ? 0 : i < 5 ? 1 : 2));
      k.spotList("glasses", glassPts);
      if (pub) drink(k, tap.tray, 3, BEER);
      if (k.mr) {
        k.geo(rbox(1.1, 0.08, 0.14, 0.01), "wood.dark", { p: [0, TOP_H + 0.04, cz - 0.24] });
        k.geo(new BoxGeometry(1.08, 6e-3, 6e-3), "glow.warm", { p: [0, TOP_H + 0.07, cz - 0.17] });
        bottleRow(k, frame([0, TOP_H + 0.08, cz - 0.24], 0), -0.52, 0.52, 0, 0);
        k.spotList("backBar", [[-0.35, TOP_H + 0.08, cz - 0.24], [0, TOP_H + 0.08, cz - 0.24], [0.35, TOP_H + 0.08, cz - 0.24]]);
        const st = [[-0.6, 0, cz - 0.8], [0.6, 0, cz - 0.8]];
        k.instances("stool", st.map((p) => ({ p })), { variant: "bar" });
        k.spotList("stools", st.map((p) => [p[0], 0.76, p[2]]));
        k.spot("customer", [0, 0, cz - 0.75], 0);
        k.spotList("queue", k.line([0.5, 0, cz - 1.5], [0.4, 0, -0.5], 3));
        k.spot("ui", [-0.9, 1.55, cz - 0.3]);
        const mrDarts = [0, 1, 2].map((i) => [1.02 + i * 0.05, TOP_H + 0.012, cz - 0.27]);
        mrDarts.forEach((p, i) => dartLying(k, p, 0.15 * i));
        k.spotList("darts", mrDarts);
        k.hemi(16770756, 5914154, 1);
        k.sun(16769200, 1.6, [0.4, 1, 0.5], { span: 2.5 });
        return;
      }
      const bbLen = right - 0.55 - x0;
      const bbX = x0 + bbLen / 2;
      const shelfPts = backBar(k, frame([bbX, 0, front], PI), PI, bbLen, H, [bbLen / 2 - 0.45, -bbLen / 2 + 1.6]);
      const wrapZ0 = cz + dep / 2 + 0.05;
      const wrapLen = front - wrapZ0;
      shelfPts.push(...backBar(k, frame([right, 0, wrapZ0 + wrapLen / 2], -PI / 2), -PI / 2, wrapLen, H, []));
      k.solid([bbLen, 1, 0.55], [bbX, 0.5, front - 0.275]);
      k.solid([0.55, 1, wrapLen], [right - 0.275, 0.5, wrapZ0 + wrapLen / 2]);
      k.spotList("backBar", shelfPts);
      till(k, [x0 + 0.45, 0.94, front - 0.3]);
      const gy = 2.15;
      const gx0 = x0 + 0.2;
      const gx1 = right - 0.6;
      for (const dz of [-0.17, 0.17]) k.geo(rbox(gx1 - gx0, 0.12, 0.08, 0.01), "wood.dark", { p: [(gx0 + gx1) / 2, gy + 0.06, cz + dz] });
      for (let x = gx0 + 0.2; x < gx1; x += 1.4) {
        k.geo(rbox(0.06, 0.04, 0.42, 8e-3), "wood.dark", { p: [x, gy + 0.1, cz] });
        for (const dz of [-0.17, 0.17]) k.geo(new CylinderGeometry(0.01, 0.01, H - gy - 0.12, 6), "metal.brass", { p: [x, (H + gy + 0.12) / 2, cz + dz] });
      }
      for (const dz of [-0.08, 0.08]) {
        k.geo(new CylinderGeometry(6e-3, 6e-3, gx1 - gx0, 6), "metal.brass", { p: [(gx0 + gx1) / 2, gy, cz + dz], r: [0, 0, PI / 2] });
        for (let x = gx0 + 0.15; x < gx1 - 0.1; x += 0.13) if (!k.chance(0.12)) stemware(k, [x, gy - 4e-3, cz + dz], dz < 0 ? 0 : 1, true);
      }
      for (let x = gx0 + 0.5; x < gx1; x += 0.9) for (const dz of [-0.17, 0.17]) k.geo(new CylinderGeometry(0.03, 0.03, 0.01, 10), "glow.warm", { p: [x, gy - 2e-3, cz + dz] });
      const stoolZ = cz - dep / 2 - 0.5;
      const stools = [];
      for (let x = -0.6; x > x0 + 0.25; x -= 0.6) stools.unshift([x, 0, stoolZ]);
      for (let x = 0.6; x < right - 0.45; x += 0.6) stools.push([x, 0, stoolZ]);
      k.instances("stool", stools.map((p, i) => ({ p, ry: i * 0.7 })), { variant: "bar" });
      const seatY = 0.76;
      k.spotList("stools", stools.map((p) => [p[0], seatY, p[2]]));
      const rx0 = x0 - 0.2;
      const rx1 = right - 0.7;
      const rl = rx1 - rx0;
      const rcx = (rx0 + rx1) / 2;
      const rz = stoolZ - 0.15;
      k.geo(new BoxGeometry(rl, 0.01, 1.3), RUNNER, { p: [rcx, 5e-3, rz] });
      for (const s of [-1, 1]) {
        k.geo(new BoxGeometry(rl - 0.12, 2e-3, 0.04), RUNNER_EDGE, { p: [rcx, 0.0105, rz + s * 0.57] });
        k.geo(new BoxGeometry(0.04, 2e-3, 1.14), RUNNER_EDGE, { p: [rcx + s * (rl / 2 - 0.06), 0.0105, rz] });
      }
      const near = (x) => stools.reduce((b, p, i) => Math.abs(p[0] - x) < Math.abs(stools[b][0] - x) ? i : b, 0);
      const regs = [.../* @__PURE__ */ new Set([near(1.8), near(3)])].filter((i) => stools.length > 0 && i >= 0);
      const looks = [["thinking", AMBER_DRINK, 2], ["happy", pub ? BEER : PINK_DRINK, pub ? 3 : 1], ["happy", BEER, 3]];
      regs.forEach((si, i) => {
        const [expr, liq, kind] = looks[i % looks.length];
        const yaw = [0.2, 0.12, -0.15][i % 3];
        seated(k, k.seed * 13 + i * 7, [{ p: [stools[si][0], seatY, stools[si][2]], yaw }], expr);
        coaster(k, stools[si][0] + 0.1, cz - 0.2);
        drink(k, [stools[si][0] + 0.1, TOP_H + 4e-3, cz - 0.2], kind, liq);
      });
      for (const x of [1.5, 3.3]) napkins(k, x, cz - 0.24);
      for (const [x, ry] of [[0.95, 0.2], [2.45, -0.15], [3.9, 0.1], [-1.5, 0.1]]) menuCard(k, x, cz - 0.24, ry);
      for (const x of [2.4, 3.6]) coaster(k, x, cz - 0.18);
      drink(k, [3.6, TOP_H + 4e-3, cz - 0.18], 0, AMBER_DRINK);
      k.spot("customer", [0, 0, stoolZ + 0.05], 0);
      k.spotList("queue", [[0.25, 0, stoolZ - 0.75], [0.55, 0, stoolZ - 1.4], [0.95, 0, stoolZ - 2]]);
      k.spot("ui", [-1.25, 1.62, cz - 0.15]);
      const dx = left + 1.6;
      dartboardDisc(k, [dx, 1.73, back + 5e-3]);
      const face = [dx, 1.73, back + 0.09];
      k.spot("dartboard", face);
      const ocheZ = face[2] + 2.37;
      k.geo(new BoxGeometry(0.9, 0.012, 0.05), "metal.brass", { p: [dx, 6e-3, ocheZ] });
      k.geo(new BoxGeometry(0.95, 6e-3, ocheZ - face[2] + 0.4), "rubber.black", { p: [dx, 3e-3, (ocheZ + face[2] + 0.4) / 2] });
      k.spot("oche", [dx, 0, ocheZ + 0.15], PI);
      onBackWall(k, "scoreboard", dx + 1.15, back, "display", 1.55, { variant: "chalk301" });
      const bx = dx + 1.25;
      const bz = ocheZ - 0.2;
      const brl = k.asset("barrel", { p: [bx, 0, bz] }, { variant: "wood" });
      brl?.updateMatrixWorld(true);
      const bt = brl ? anchorPosition(brl, "top", new Vector3()) : null;
      const by = bt ? bt.y : 0.88;
      const darts = [];
      for (let i = 0; i < 3; i++) darts.push([bx - 0.06 + i * 0.05, by + 0.012, bz + 0.05]);
      darts.forEach((p, i) => dartLying(k, p, 0.15 * i));
      k.spotList("darts", darts);
      drink(k, [bx + 0.12, by, bz - 0.1], 3, BEER);
      k.geo(new CylinderGeometry(0.012, 0.012, 0.35, 6), "metal.brass", { p: [dx, 2.38, back + 0.2], r: [PI / 2, 0, 0] });
      k.geo(new CylinderGeometry(0.05, 0.12, 0.14, 14, 1, true), "metal.brass", { p: [dx, 2.33, back + 0.38] });
      k.geo(new SphereGeometry(0.04, 8, 6), "glow.warm", { p: [dx, 2.29, back + 0.38] });
      k.lamp([dx, 2.2, back + 0.6], 16765600, 5, 5, 1.5);
      windowFrame(k.b.at({ p: [0.2, 0.95, back + 0.01] }), { w: 2.4, h: 1.25, look: "wood.dark", glass: NIGHT, sill: "wood.dark" });
      for (const sx of [-0.45, 0.45]) k.geo(new CylinderGeometry(3e-3, 3e-3, 0.55, 4), "metal.steel", { p: [0.2 + sx, 1.93, back + 0.04] });
      neonSign(k, sign, frame([0.2, 0, back + 0.03], 0), 0, 1.45, 0.2);
      jukebox(k, right - 2.25, back);
      const wb = k.b.at({ p: [right - 0.01, 1, back + 1], r: [0, -PI / 2, 0] });
      windowFrame(wb, { w: 1.1, h: 1.3, look: "wood.dark", glass: NIGHT, sill: "wood.dark" });
      const boothX = right - 0.8;
      const boothZ = back + 2.4;
      k.asset("sofa", { p: [boothX, 0, boothZ + 0.85], ry: PI }, { variant: "two", slots: { body: "#6e1f1b" } });
      k.asset("sofa", { p: [boothX, 0, boothZ - 0.85], ry: 0 }, { variant: "two", slots: { body: "#6e1f1b" } });
      const tb = k.asset("table", { p: [boothX, 0, boothZ], ry: PI / 2 }, { variant: "square" });
      tb?.updateMatrixWorld(true);
      const tt = tb ? anchorPosition(tb, "top", new Vector3()) : null;
      const ty = tt ? tt.y : 0.75;
      k.spot("booth", [boothX, ty, boothZ]);
      k.geo(new CylinderGeometry(0.05, 0.06, 0.015, 14), "metal.brass", { p: [boothX + 0.05, ty + 8e-3, boothZ - 0.05] });
      k.geo(new CylinderGeometry(8e-3, 8e-3, 0.2, 6), "metal.brass", { p: [boothX + 0.05, ty + 0.11, boothZ - 0.05] });
      k.geo(new CylinderGeometry(0.05, 0.08, 0.09, 14, 1, true), AMBER_GLOW, { p: [boothX + 0.05, ty + 0.24, boothZ - 0.05] });
      drink(k, [boothX - 0.15, ty, boothZ + 0.15], pub ? 3 : 0, pub ? BEER : AMBER_DRINK);
      drink(k, [boothX - 0.2, ty, boothZ - 0.12], 2, AMBER_DRINK);
      pendant(k, boothX, boothZ, H, 1.15);
      neonSign(k, "DRINKS", frame([right, 0, boothZ], -PI / 2), -PI / 2, 2.2, 0.16, CYAN_GLOW, false);
      k.solid([1.6, 1, 2.6], [boothX, 0.5, boothZ]);
      if (k.density > 0.5) seated(k, k.seed * 5 + 3, [{ p: [boothX - 0.3, 0.45, boothZ + 0.8], yaw: PI }], "happy");
      const tvAt = frame([left, 0, back + 3], PI / 2);
      k.geo(rbox(1.25, 0.72, 0.05, 0.01), "lacquer.black", { p: tvAt(0, 2, 0.04), r: [0, PI / 2, 0] });
      k.geo(new BoxGeometry(1.18, 0.65, 0.01), colorMat(4168266, "glow"), { p: tvAt(0, 2, 0.067), r: [0, PI / 2, 0] });
      k.geo(new BoxGeometry(1.18, 0.08, 0.012), COOL_GLOW, { p: tvAt(0, 1.72, 0.07), r: [0, PI / 2, 0] });
      k.geo(new BoxGeometry(4e-3, 0.65, 0.012), "paper.white", { p: tvAt(0, 2, 0.07), r: [0, PI / 2, 0] });
      print(k, frame([left, 1.65, back + 1.1], PI / 2), PI / 2, 0.6, 0.8, [GLASS[3], "metal.gold", GLASS[1]]);
      const doorZ = cz - dep / 2 - 1;
      k.asset("door", { p: [left + 0.02, 0, doorZ], ry: PI / 2 }, { variant: "wood" });
      k.spot("door", [left + 0.5, 0, doorZ]);
      k.asset("pottedPlant", { p: [left + 0.55, 0, doorZ - 1] }, { variant: "snake" });
      k.geo(new CylinderGeometry(0.17, 0.17, 0.04, 20), "wood.dark", { p: [x0 - 1.25, 2.45, front - 0.03], r: [PI / 2, 0, 0] });
      k.geo(new CylinderGeometry(0.15, 0.15, 0.01, 20), "paper.white", { p: [x0 - 1.25, 2.45, front - 0.052], r: [PI / 2, 0, 0] });
      k.geo(new BoxGeometry(0.012, 0.1, 5e-3), DARK, { p: [x0 - 1.252, 2.49, front - 0.06], r: [0, 0, -0.5] });
      k.geo(new BoxGeometry(0.01, 0.07, 5e-3), DARK, { p: [x0 - 1.28, 2.46, front - 0.06], r: [0, 0, 1.9] });
      k.geo(rbox(1.1, 2.2, 0.05, 0.01), "wood.dark", { p: [x0 - 1.25, 1.1, front - 0.01] });
      k.geo(new BoxGeometry(0.95, 2.1, 0.04), PANEL, { p: [x0 - 1.25, 1.05, front - 0.04] });
      k.geo(new CylinderGeometry(0.15, 0.15, 0.02, 16), NIGHT, { p: [x0 - 1.25, 1.55, front - 0.065], r: [PI / 2, 0, 0] });
      const sconce = (p, ry) => {
        const at = frame(p, ry);
        k.geo(new BoxGeometry(0.1, 0.16, 0.02), "metal.brass", { p: at(0, 0, 0.01), r: [0, ry, 0] });
        k.geo(new CylinderGeometry(0.05, 0.08, 0.14, 12, 1, true), AMBER_GLOW, { p: at(0, 0.08, 0.1) });
        k.geo(new CylinderGeometry(8e-3, 8e-3, 0.08, 5), "metal.brass", { p: at(0, 0.02, 0.05), r: [PI / 2, ry, 0] });
      };
      for (const z of [back + 0.9, back + 2]) sconce([left, 1.9, z], PI / 2);
      for (const z of [back + 0.3 + 2.4 - 1.3, back + 2.4 + 1.3]) sconce([right, 1.9, z], -PI / 2);
      for (let z = back + 1; z < front - 0.5; z += 1.6) k.bgGeo(rbox(w, 0.18, 0.16, 0.01), "wood.dark", { p: [0, H - 0.09, z] });
      if (k.density > 0.4) pendant(k, -0.2, back + 2.6, H, 1);
      k.env({ sky: 3811872, horizon: 2759958, ground: 1708557, background: 1182729, fog: null, ibl: 0.3 });
      k.hemi(16768184, 2763320, 0.85);
      k.sun(16767144, 1, [-0.3, 1, 0.5], { span: 5.5 });
      k.lamp([0, 2.05, cz - 0.1], 16761466, 8, 6.5, 1.4);
      k.lamp([right - 0.35, 2.4, boothZ], 5813503, 5, 4.5, 1.4);
    }
  }
};
export {
  bar
};
