/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { aim, gripRot } from "../builder.js";
import { lathe, rbox, rng, rod } from "../core.js";
import { blob, cbox, cyl, ellipsoid, extrude, roundShape, sphere, surface, sweep, torus } from "../geo.js";
import { doubleSided, M, tint } from "../look.js";
import { cloth } from "../parts/cloth.js";
import { button, dial, dialAngle, labelPlate, screenFace } from "../parts/controls.js";
import { glassShell } from "../parts/fx.js";
import { handle } from "../parts/handle.js";
import { drawer } from "../parts/mech.js";
import { foliage, fruit } from "../parts/nature.js";
import { cable, rope } from "../parts/rope.js";
import { panelInset, plank } from "../parts/structure.js";
import { vessel } from "../parts/vessel.js";
import { buildSneaker, gemGeo } from "./c3-3b.js";
const PI = Math.PI;
let fanMat = null;
const laserFan = () => {
  if (!fanMat) {
    fanMat = M(16726570, "tinted").clone();
    fanMat.emissive.setHex(16722458);
    fanMat.emissiveIntensity = 1.4;
    fanMat.opacity = 0.38;
    fanMat.depthWrite = false;
    fanMat.name = "look_laserFan";
  }
  return fanMat;
};
const slate = () => M(2897202, "matte");
const gem = () => M(12576511, "gem");
function shellGeo(w, d, h, wall, r) {
  const o = roundShape([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]], r, 4);
  const iw = w / 2 - wall;
  const id = d / 2 - wall;
  o.holes.push(roundShape([[-iw, -id], [iw, -id], [iw, id], [-iw, id]], Math.max(1e-3, r - wall), 4));
  const bev = Math.min(15e-4, wall * 0.3);
  return extrude(o, Math.max(1e-3, h - 2 * bev), { bevel: bev, bevelSegs: 1 }).rotateX(-PI / 2).translate(0, h / 2, 0);
}
function plate(outer, r, depth, hole, holeR = 0) {
  const s = roundShape(outer, r, 4);
  if (hole) s.holes.push(roundShape(hole, holeR, 4));
  return extrude(s, depth, { bevel: Math.min(3e-3, depth * 0.25), bevelSegs: 1 });
}
const rect = (w, h, cy = 0) => [[-w / 2, cy - h / 2], [w / 2, cy - h / 2], [w / 2, cy + h / 2], [-w / 2, cy + h / 2]];
const STOCK = ["paint.primary", "paint.secondary", "paint.accent", "plastic.white", "paper.kraft", "food.orange", "fabric.dark", "food.greens", "fabric.velvet"];
function stock(b, w, d, hMax, rnd) {
  const front = d / 2 - 0.02;
  let x = -w / 2 + 0.01 + rnd() * 0.02;
  let guard = 0;
  while (x < w / 2 - 0.06 && guard++ < 40) {
    const kind = rnd();
    const look = STOCK[Math.floor(rnd() * STOCK.length)];
    const pull = rnd() < 0.3 ? 0.012 + rnd() * 0.03 : rnd() * 6e-3;
    const tw = (rnd() - 0.5) * 0.08;
    if (kind < 0.45) {
      const bw = 0.06 + rnd() * 0.07;
      const bh = Math.min(hMax, 0.14 + rnd() * 0.14);
      const bd = Math.min(d * 0.3, 0.05 + rnd() * 0.04);
      if (x + bw > w / 2 - 0.01) break;
      const rows = Math.max(1, Math.floor((d - 0.03 - pull) / (bd + 4e-3)));
      const g = (k) => tint(cbox(bw, bh, bd, 4e-3), (_x, yy) => yy > bh / 2 - 2e-3 ? 0.78 + 0.06 * k : 1);
      for (let k = 0; k < rows; k++) b.add(g(k), look, { p: [x + bw / 2, bh / 2, front - pull - bd / 2 - k * (bd + 4e-3)], r: [0, k ? 0 : tw, 0] });
      const fz = front - pull + 15e-4;
      b.add(cbox(bw * 0.8, bh * 0.32, 3e-3, 1e-3), "paper.white", { p: [x + bw / 2 - Math.sin(tw) * 0, bh * 0.62, fz], r: [0, tw, 0] });
      b.add(cbox(bw * 0.5, bh * 0.08, 3e-3, 1e-3), STOCK[(STOCK.indexOf(look) + 3) % STOCK.length], { p: [x + bw / 2, bh * 0.85, fz + 2e-4], r: [0, tw, 0] });
      x += bw + 3e-3 + rnd() * 0.012;
    } else if (kind < 0.8) {
      const r = 0.03 + rnd() * 0.01;
      const ch = Math.min(hMax, 0.1 + rnd() * 0.04);
      const n = 2 + Math.floor(rnd() * 2);
      if (x + n * r * 2.1 > w / 2 - 0.01) break;
      const rows = Math.min(2, Math.max(1, Math.floor((d - 0.03 - pull) / (r * 2.05))));
      for (let i = 0; i < n; i++)
        for (let k = 0; k < rows; k++) {
          if (k === 0 && rnd() < 0.12) continue;
          const p = [x + r * 1.05 + i * r * 2.1 + (rnd() - 0.5) * 4e-3, 0, front - pull - r - k * r * 2.05];
          b.add(cyl(r, ch, 10), look, { p });
          if (k === 0) b.add(cyl(r * 0.92, 4e-3, 10), "metal.steel", { p: [p[0], ch, p[2]] });
        }
      x += n * r * 2.1 + 4e-3 + rnd() * 0.014;
    } else {
      const r = 0.032;
      const bh = Math.min(hMax, 0.2 + rnd() * 0.06);
      const n = 2 + Math.floor(rnd() * 2);
      if (x + n * r * 2.1 > w / 2 - 0.01) break;
      const g = () => lathe([[0, 0], [r, 0], [r, bh * 0.6], [r * 0.38, bh * 0.82], [r * 0.34, bh], [0, bh]], 8, 40);
      const glassLook = rnd() < 0.5 ? "glass.amber" : "glass.tinted";
      for (let i = 0; i < n; i++)
        for (let k = 0; k < 2; k++) {
          const p = [x + r * 1.05 + i * r * 2.1 + (rnd() - 0.5) * 4e-3, 0, front - pull - r - k * r * 2.1 - (rnd() < 0.3 ? 0.01 : 0)];
          b.add(g(), glassLook, { p });
          if (k === 0) b.add(cyl(r * 1.01, bh * 0.22, 8), "paper.white", { p: [p[0], bh * 0.25, p[2]] });
        }
      x += n * r * 2.1 + 4e-3 + rnd() * 0.014;
    }
  }
}
function binHeap(b, w, d, y0, rnd) {
  const bags = ["paint.primary", "paint.accent", "food.orange", "paint.secondary", "food.greens", "plastic.white"];
  let i = 0;
  for (let layer = 0; layer < 2; layer++)
    for (let gx = 0; gx < 5 - layer; gx++)
      for (let gz = 0; gz < 2; gz++) {
        const x = -w / 2 + 0.08 + (gx + layer * 0.5) * ((w - 0.16) / 4) + (rnd() - 0.5) * 0.03;
        const z = (gz - 0.5) * d * 0.45 + (rnd() - 0.5) * 0.02;
        const dome = 1 - Math.pow(x / (w / 2), 2);
        const f = b.at({ p: [x, y0 + 0.02 + layer * 0.04 + dome * 0.02, z], r: [(rnd() - 0.5) * 0.5, rnd() * PI, (rnd() - 0.5) * 0.6] });
        const look = bags[i++ % bags.length];
        f.add(tint(ellipsoid(0.07, 0.022, 0.05, 10, 6), (_x, yy) => yy > 0.01 ? 1 : 0.85), look);
        for (const s of [-1, 1]) f.add(cbox(0.012, 4e-3, 0.09, 15e-4), look, { p: [s * 0.068, 0, 0] });
        f.add(cbox(0.05, 1e-3, 0.03, 4e-4), "paper.white", { p: [0, 0.022, 0], r: [0.12, 0, 0] });
      }
}
function treats(b, w, d, kind, seed) {
  b.add(rbox(w, 0.012, d, 4e-3), "metal.steel", { p: [0, 6e-3, 0] });
  const rnd = rng(seed);
  const y = 0.012;
  const k = kind % 4;
  const step = k === 0 ? 0.13 : 0.085;
  const n = Math.max(1, Math.floor((w - 0.02) / step));
  const rows = d > 0.16 ? 2 : 1;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < rows; j++) {
      const x = -w / 2 + 0.01 + step * (i + 0.5) + (rnd() - 0.5) * 6e-3;
      const z = rows === 1 ? 0 : (j - 0.5) * d * 0.48;
      if (k === 0) {
        b.add(tint(ellipsoid(0.055, 0.035, 0.035, 12, 8), (_x, yy) => yy > 0.02 ? 0.85 : 1), "food.bread", { p: [x, y + 0.025, z], r: [0, 0.2 * (rnd() - 0.5), 0] });
        for (const s of [-0.025, 0, 0.025]) b.add(cbox(8e-3, 4e-3, 0.04, 1e-3), "food.waffle", { p: [x + s, y + 0.058, z], r: [0, 0.5, 0] });
      } else if (k === 1) {
        const pts = [];
        for (let t = 0; t <= 6; t++) {
          const a = -1.1 + t / 6 * 2.2;
          pts.push([x + Math.sin(a) * 0.035, y + 0.016, z + Math.cos(a) * 0.022 - 0.012]);
        }
        b.add(sweep(pts, (t) => 7e-3 + 0.011 * Math.sin(PI * t), { seg: 12, radial: 8, caps: "round" }), "food.bread");
      } else if (k === 2) {
        b.add(cyl(0.022, 0.03, 10, 0.028), j % 2 ? "paper.white" : "paint.accent", { p: [x, y, z] });
        b.add(blob(0.028, { seed: seed + i * 3 + j, amp: 0.1, squash: 0.75 }), (i + j) % 2 ? "food.strawberry" : "food.vanilla", { p: [x, y + 0.04, z] });
        b.add(sphere(7e-3, 8, 6), "food.cherry", { p: [x, y + 0.062, z] });
      } else {
        b.add(torus(0.024, 0.012, 8, 14).rotateX(PI / 2), "food.waffle", { p: [x, y + 0.012, z] });
        b.add(torus(0.024, 0.0105, 8, 14).rotateX(PI / 2), (i + j) % 2 ? "food.chocolate" : "food.strawberry", { p: [x, y + 0.017, z], s: [1, 0.7, 1] });
      }
    }
}
function crate(b, w, h, d, look, seed) {
  const t = 0.012;
  const shade = (g, k2) => tint(g, () => 0.86 + 0.14 * ((Math.sin(seed * 7.1 + k2 * 3.7) + 1) / 2));
  b.add(shade(cbox(w, t, d, 4e-3), 0), look, { p: [0, t / 2, 0] });
  const slat = h * 0.4;
  let k = 1;
  for (const y of [t + slat / 2, h - slat / 2]) {
    for (const s of [-1, 1]) {
      b.add(shade(cbox(w, slat, t, 4e-3), k++), look, { p: [0, y, s * (d - t) / 2] });
      b.add(shade(cbox(t, slat, d - 2 * t, 4e-3), k++), look, { p: [s * (w - t) / 2, y, 0] });
    }
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cbox(0.022, h, 0.022, 5e-3), look, { p: [sx * (w - 0.022) / 2, h / 2, sz * (d - 0.022) / 2] });
}
function fruitPile(b, kind, w, d, y0, seed) {
  const rnd = rng(seed);
  const fr = kind === "lemon" || kind === "lime" ? 0.036 : kind === "orange" ? 0.043 : 0.041;
  const nx = Math.max(2, Math.floor(w / (fr * 2.05)));
  const nz = Math.max(2, Math.floor(d / (fr * 2.05)));
  for (let layer = 0; layer < 2; layer++)
    for (let i = 0; i < nx - layer; i++)
      for (let j = 0; j < nz - layer; j++) {
        const x = -w / 2 + fr * 1.05 + (i + layer * 0.5) * ((w - fr * 2.1) / Math.max(1, nx - 1));
        const z = -d / 2 + fr * 1.05 + (j + layer * 0.5) * ((d - fr * 2.1) / Math.max(1, nz - 1));
        if (layer === 1 && (Math.abs(x) > w * 0.3 || Math.abs(z) > d * 0.25)) continue;
        fruit(b.at({ p: [x + (rnd() - 0.5) * fr * 0.3, y0 + layer * fr * 1.3, z + (rnd() - 0.5) * fr * 0.3], r: [(rnd() - 0.5) * 0.6, rnd() * 6.28, (rnd() - 0.5) * 0.6] }), {
          kind,
          r: fr * (0.92 + rnd() * 0.16),
          seed: seed + i * 13 + j * 7 + layer,
          seg: 7,
          detail: layer === 1
        });
      }
}
function caster(b, r, width, look, hub, at, name) {
  const w = b.part(name, { p: at });
  const hw = width / 2;
  const tyre = lathe([[r * 0.62, -hw * 0.9], [r * 0.9, -hw], [r * 0.98, -hw * 0.82], [r, -hw * 0.4], [r, hw * 0.4], [r * 0.98, hw * 0.82], [r * 0.9, hw], [r * 0.62, hw * 0.9]], 18, 35);
  w.add(tyre.rotateZ(PI / 2), look);
  const disc = lathe([[0, -hw * 0.55], [r * 0.6, -hw * 0.55], [r * 0.64, -hw * 0.3], [r * 0.64, hw * 0.3], [r * 0.6, hw * 0.55], [0, hw * 0.55]], 20, 40);
  w.add(disc.rotateZ(PI / 2), hub);
  w.mark("axle", [0, 0, 0]);
}
function foldedStack(b, w, d, n, looks) {
  const t = 0.026;
  for (let i = 0; i < n; i++) {
    const look = looks[i % looks.length];
    const y = i * t;
    const dx = (i * 37 % 5 - 2) * 2e-3;
    b.add(tint(cbox(w, t - 2e-3, d, 9e-3), (_x, yy, z) => yy < y + 6e-3 || Math.abs(z) > d / 2 - 4e-3 ? 0.82 : 1), look, { p: [dx, y + t / 2, 0] });
    if (i === n - 1) {
      b.add(tint(torus(0.035, 5e-3, 5, 14, PI), () => 0.8), look, { p: [dx, y + t - 1e-3, -d / 2 + 0.03], r: [-PI / 2, 0, 0] });
      b.add(cbox(0.03, 2e-3, 0.018, 8e-4), "paper.white", { p: [dx, y + t, d / 2 - 0.03] });
    }
  }
}
function handbag(b, look, trim) {
  const W = 0.26;
  const H = 0.17;
  const D = 0.11;
  const prof = [[-W / 2, 0], [W / 2, 0], [W / 2 - 0.025, H], [-W / 2 + 0.025, H]];
  b.add(extrude(roundShape(prof, 0.02, 4), D - 0.016, { bevel: 8e-3, bevelSegs: 2 }), look, { p: [0, 0, 0] });
  b.add(tint(extrude(roundShape([[-W / 2 + 0.03, H * 0.45], [W / 2 - 0.03, H * 0.45], [W / 2 - 0.026, H + 4e-3], [-W / 2 + 0.026, H + 4e-3]], 0.015, 3), 6e-3, { bevel: 2e-3 }), () => 0.8), look, { p: [0, 0, D / 2 - 4e-3] });
  b.add(torus(0.075, 7e-3, 6, 18, PI), trim, { p: [0, H + 4e-3, 0] });
  for (const s of [-1, 1]) b.add(cyl(0.011, 8e-3, 10), "metal.gold", { p: [s * 0.075, H, 0] });
  b.add(cbox(0.026, 0.02, 6e-3, 2e-3), "metal.gold", { p: [0, H * 0.5, D / 2 + 6e-3] });
}
function shoeBox(b, look, lid) {
  b.add(cbox(0.32, 0.11, 0.2, 3e-3), look, { p: [0, 0.055, 0] });
  b.add(cbox(0.326, 0.035, 0.206, 3e-3), lid, { p: [0, 0.1, 0] });
  b.add(cbox(0.08, 0.04, 2e-3, 1e-3), "paper.white", { p: [0.08, 0.05, 0.101] });
}
function showPart(obj, name, on) {
  const p = obj.getObjectByName(name);
  if (p) p.visible = on;
}
const uiDark = () => M(1317931, "screen");
const scanGlass = () => M(5902102, "lacquer");
const mirrorGlass = () => M(15003123, "lacquer");
function keyGrid(b, rows, cols, k, look, base) {
  const g = k * 0.35;
  const W = cols * k + (cols + 1) * g;
  const H = rows * k + (rows + 1) * g;
  b.add(cbox(W, H, k * 0.4, k * 0.12), base, { p: [0, 0, k * 0.2] });
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) b.add(cbox(k, k, k * 0.35, k * 0.15), r === rows - 1 && c === cols - 1 ? "glow.ok" : look, { p: [-W / 2 + g + k / 2 + c * (k + g), H / 2 - g - k / 2 - r * (k + g), k * 0.5] });
}
function cradleScanner(b, body, accent) {
  b.add(rbox(0.075, 0.022, 0.085, 8e-3), body, { p: [0, 0.011, 0] });
  b.add(rbox(0.06, 0.05, 0.02, 6e-3), body, { p: [0, 0.042, -0.03] });
  const g = b.at({ p: [0, 0.035, 0], r: [-0.95, 0, 0] });
  g.add(rbox(0.032, 0.09, 0.03, 0.01), body, { p: [0, 0.03, 0] });
  g.add(rbox(0.05, 0.05, 0.075, 0.014), body, { p: [0, 0.085, 0.018] });
  g.add(rbox(0.052, 8e-3, 0.06, 3e-3), accent, { p: [0, 0.111, 0.015] });
  g.add(rbox(0.042, 0.036, 4e-3, 3e-3), scanGlass(), { p: [0, 0.085, 0.0565] });
}
const SEG = { "0": "abcdef", "1": "bc", "2": "abged", "5": "afgcd", "9": "abcfgd" };
function digits(b, text, h, look, lift = () => 0) {
  const w = h * 0.55;
  const t = h * 0.14;
  const segs = {
    a: [0, -h / 2, true],
    g: [0, 0, true],
    d: [0, h / 2, true],
    f: [-w / 2, -h / 4, false],
    b: [w / 2, -h / 4, false],
    e: [-w / 2, h / 4, false],
    c: [w / 2, h / 4, false]
  };
  [...text].forEach((ch, i) => {
    const x0 = (i - (text.length - 1) / 2) * (w + t * 2.2);
    for (const s of SEG[ch] ?? "") {
      const [x, z, hor] = segs[s];
      const sw = hor ? w : t;
      const sd = hor ? t : h / 2;
      b.add(surface(2, 1, (u, v) => {
        const px = x0 + x + (u - 0.5) * sw;
        return [px, 1e-4 + lift(px), z + (0.5 - v) * sd];
      }), look);
    }
  });
}
function note(b, paper, ink, value, bend = 0, printed = true) {
  const L = 0.156;
  const Wn = 0.066;
  const yAt = (x) => bend * Math.pow(2 * x / L, 2);
  const sheet = (w, d, dy, cx = 0, nu = 8) => surface(nu, 2, (u, v) => {
    const x = cx + (u - 0.5) * w;
    return [x, yAt(x) + dy, (0.5 - v) * d];
  });
  b.add(tint(sheet(L, Wn, 1e-4), () => 0.62), doubleSided(paper));
  if (!printed) return;
  b.add(sheet(L - 8e-3, Wn - 8e-3, 25e-5), paper);
  const ox = -0.03;
  b.add(
    tint(
      surface(12, 1, (u, v) => {
        const a = u * PI * 2;
        const x = ox + Math.cos(a) * 0.022 * v;
        return [x, yAt(x) + 4e-4, -Math.sin(a) * 0.026 * v];
      }, { flip: true }),
      () => [0.86, 0.95, 0.84]
    ),
    "paper.white"
  );
  const strip = (cx, w, d, cz, f, look, dy = 3e-4) => b.add(tint(surface(4, 1, (u, v) => {
    const x = cx + (u - 0.5) * w;
    return [x, yAt(x) + dy, cz + (0.5 - v) * d];
  }), () => f), look);
  strip(0.012, 4e-3, Wn - 8e-3, 0, [0.55, 0.62, 0.6], "metal.chrome", 35e-5);
  strip(0.045, 0.06, 6e-3, -Wn / 2 + 0.012, [0.7, 0.85, 0.72], paper);
  strip(-0.03, 0.07, 3e-3, Wn / 2 - 9e-3, [0.7, 0.85, 0.72], paper);
  b.add(tint(surface(10, 1, (u, v) => {
    const a = u * PI * 2;
    const x = 0.06 + Math.cos(a) * 9e-3 * v;
    return [x, yAt(x) + 4e-4, 0.018 - Math.sin(a) * 9e-3 * v];
  }, { flip: true }), (x, _y, z) => Math.hypot(x - 0.06, z - 0.018) > 6e-3 ? [0.62, 0.78, 0.64] : [0.8, 0.9, 0.8]), paper);
  for (const [x, z, s] of [[0.042, 2e-3, 1], [-L / 2 + 0.016, -Wn / 2 + 0.011, 0.5], [L / 2 - 0.016, Wn / 2 - 0.011, 0.5], [L / 2 - 0.016, -Wn / 2 + 0.011, 0.5]]) {
    const f = b.at({ p: [x, yAt(x) + 4e-4, z] });
    digits(f, value, 0.02 * s, ink, (dx) => yAt(x + dx) - yAt(x));
  }
}
function coinStackGeo(r, n, h = 21e-4, seg = 10) {
  const e = 5e-4;
  const pts = [[0, 0]];
  for (let k = 0; k < n; k++) pts.push([r - e, k * h + 2e-4], [r, k * h + h * 0.5]);
  const t = n * h;
  pts.push([r - e, t], [r * 0.86, t], [r * 0.82, t - e * 0.6], [r * 0.66, t - e * 0.6], [r * 0.6, t + e * 0.5], [0, t + e * 0.5]);
  return lathe(pts, seg, 40);
}
function coinRoll(b, r, len, wrap, coin) {
  b.add(cyl(r, len, 12).rotateZ(PI / 2).translate(len / 2, r, 0), wrap);
  for (const s of [-1, 1]) b.add(cyl(r * 0.93, 4e-3, 12).rotateZ(PI / 2).translate(s > 0 ? len / 2 + 4e-3 : -len / 2, r, 0), coin);
}
function bundle(b, paper, ink, band, value, bh = 0.012) {
  b.add(tint(rbox(0.156, bh, 0.066, 15e-4), (_x, yy) => 0.78 + 0.1 * Math.sin(yy * 1800)), paper, { p: [0, bh / 2, 0] });
  note(b.at({ p: [0, bh, 0] }), paper, ink, value, 8e-4);
  b.add(rbox(0.024, bh + 16e-4, 0.0676, 8e-4), band, { p: [0.02, bh / 2 + 4e-4, 0] });
  b.add(cbox(0.024, 4e-4, 4e-3, 2e-4), "paint.primary", { p: [0.02, bh + 14e-4, -0.024] });
  b.add(cbox(0.024, 4e-4, 4e-3, 2e-4), "paint.primary", { p: [0.02, bh + 14e-4, 0.024] });
  const f = b.at({ p: [0.02, bh + 13e-4, 0], r: [0, PI / 2, 0] });
  digits(f, value === "20" ? "2000" : "1000", 9e-3, "ink");
}
function coinGeo(r, h, seg = 12, face = true) {
  const e = Math.min(5e-4, h * 0.25);
  const pts = face ? [[0, 0], [r - e, 0], [r, e], [r, h - e], [r - e, h], [r * 0.86, h], [r * 0.82, h - e * 0.6], [r * 0.66, h - e * 0.6], [r * 0.6, h + e * 0.5], [0, h + e * 0.5]] : [[0, 0], [r - e, 0], [r, e], [r, h - e], [r - e, h], [0, h]];
  return lathe(pts, seg, 40);
}
const partA = {
  shopCounter: {
    desc: "Shop counter, 0.95 m high, 0.62 m deep: framed front panels facing the customer (+Z), open shelves on the staff side (-Z), wood worktop, steel trim; short 1.2 m, long 2.4 m checkout with a conveyor belt (anchor belt), or glass-front bakery counter (shelf0). register: place a till there (anchor turned to face the staff side); staffSide / customerSide: stand points",
    category: "shop",
    tags: ["counter", "checkout", "till", "shop", "store", "bakery", "grocery", "service", "desk"],
    variants: ["short", "long", "glassFront"],
    slots: { body: "paint.secondary", panel: "paint.white", top: "wood.light", trim: "metal.brushed", kick: "paint.dark" },
    anchors: ["top", "staffSide", "customerSide", "register"],
    params: { length: "counter length in metres (default 1.2 short, 2.4 long, 1.5 glass front); front modules every ~0.6 m" },
    heroScale: 1,
    budget: "large",
    gallery: { long: { variant: "long" }, glassFront: { variant: "glassFront" } },
    build(c) {
      const b = c.b;
      const long = c.variant === "long";
      const glassF = c.variant === "glassFront";
      const L = c.param("length", long ? 2.4 : glassF ? 1.5 : 1.2);
      const H = 0.95;
      const D = 0.62;
      const T = 0.04;
      const hb = H - T;
      const body = c.m("body");
      const trim = c.m("trim");
      b.add(rbox(L - 0.06, 0.09, D - 0.1, 6e-3), c.m("kick"), { p: [0, 0.045, -0.01] });
      for (const s of [-1, 1]) b.add(rbox(0.03, hb, D, 8e-3), body, { p: [s * (L / 2 - 0.015), hb / 2, 0] });
      const n = Math.max(1, Math.round(L / 0.6));
      const mw = (L - 0.06) / n;
      b.add(rbox(L - 0.062, 0.02, D - 0.04, 5e-3), body, { p: [0, 0.1, -0.01] });
      for (let i = 1; i < n; i++) b.add(rbox(0.02, hb - 0.11, D - 0.05, 5e-3), body, { p: [-L / 2 + 0.03 + mw * i, 0.11 + (hb - 0.11) / 2, -0.015] });
      if (!glassF) {
        b.add(rbox(L - 0.062, 0.02, D - 0.08, 5e-3), c.m("top"), { p: [0, 0.48, -0.03] });
        for (let i = 0; i < n; i++) {
          panelInset(b.at({ p: [-L / 2 + 0.03 + mw * (i + 0.5), 0.09, D / 2 - 0.0125] }), { w: mw - 4e-3, h: hb - 0.09, t: 0.025, look: body, panel: c.m("panel"), style: "raised", face: false });
        }
        for (let i = 0; i < n; i++) {
          const x = -L / 2 + 0.03 + mw * (i + 0.5);
          for (let k = 0; k < 6; k++) b.add(rbox(0.24, 8e-3, 0.16, 3e-3), k % 2 ? "paper.kraft" : "cardboard", { p: [x - 0.08, 0.494 + k * 9e-3, -0.12] });
          b.add(cyl(0.05, 0.12, 14).rotateZ(PI / 2), "paper.white", { p: [x + 0.2, 0.54, -0.14] });
        }
      } else {
        for (let i = 0; i < n; i++) {
          panelInset(b.at({ p: [-L / 2 + 0.03 + mw * (i + 0.5), 0.09, D / 2 - 0.0125] }), { w: mw - 4e-3, h: 0.34, t: 0.025, look: body, panel: c.m("panel"), style: "raised", face: false });
        }
        const gy0 = 0.43;
        b.add(rbox(L - 0.062, 0.02, D - 0.04, 5e-3), c.m("panel"), { p: [0, gy0 + 0.01, -0.01] });
        b.add(rbox(L - 0.062, hb - gy0 - 0.02, 0.02, 5e-3), body, { p: [0, gy0 + (hb - gy0) / 2, -D / 2 + 0.03] });
        b.add(rbox(L - 0.07, hb - gy0 - 0.04, 6e-3, 2e-3), "glass.clear", { p: [0, gy0 + 0.02 + (hb - gy0 - 0.04) / 2, D / 2 - 0.01] });
        for (const y of [gy0 + 0.02, hb - 0.012]) b.add(rbox(L - 0.06, 0.022, 0.02, 5e-3), trim, { p: [0, y, D / 2 - 0.01] });
        for (let i = 0; i <= n; i++) b.add(rbox(0.018, hb - gy0 - 0.02, 0.02, 5e-3), trim, { p: [-L / 2 + 0.03 + mw * i, gy0 + (hb - gy0) / 2, D / 2 - 0.01] });
        b.add(rbox(L - 0.07, 0.12, 0.22, 0.01), c.m("panel"), { p: [0, gy0 + 0.08, -0.15] });
        for (let i = 0; i < n; i++) {
          const x = -L / 2 + 0.03 + mw * (i + 0.5);
          treats(b.at({ p: [x, gy0 + 0.02, 0.1] }), mw - 0.06, 0.2, i, 11 + i);
          treats(b.at({ p: [x, gy0 + 0.14, -0.15] }), mw - 0.06, 0.18, i + 2, 23 + i);
        }
        b.mark("shelf0", [0, gy0 + 0.02, 0.1]);
      }
      plank(b.at({ p: [0, hb, 0.01] }), { len: L + 0.04, w: D + 0.04, t: T, look: c.m("top"), r: 8e-3 });
      if (!glassF) b.add(rbox(L - 0.07, 0.024, 0.012, 4e-3), trim, { p: [0, hb - 0.03, D / 2 + 6e-3] });
      const regX = -L / 2 + 0.4;
      if (long) {
        const bl = Math.min(1.2, L - 1);
        const bx = L / 2 - 0.08 - bl / 2;
        b.add(rbox(bl, 0.014, 0.4, 6e-3), "rubber.black", { p: [bx, H + 7e-3, 0.02] });
        for (const s of [-1, 1]) b.add(rbox(bl + 0.02, 0.03, 0.022, 6e-3), trim, { p: [bx, H + 0.015, 0.02 + s * 0.211] });
        b.add(rbox(0.03, 0.04, 0.36, 8e-3), "plastic.accent", { p: [bx - bl * 0.15, H + 0.034, 0.02] });
        b.mark("belt", [bx, H + 0.014, 0.02]);
      }
      b.mark("top", [0, H, 0]);
      b.mark("register", [regX, H, -0.08], [0, PI, 0]);
      b.mark("staffSide", [regX, 0, -D / 2 - 0.35]);
      b.mark("customerSide", [regX, 0, D / 2 + 0.35], [0, PI, 0]);
    }
  },
  cashRegister: {
    desc: "Cash register / POS, 0.41 m wide: cash drawer base (open state) with coin cups and notes; modern POS with tilted touchscreen, card reader and a scanner in its cradle, brass retro till with round keys, pop-up display and crank, or tablet POS on a swivel stand. Front (+Z) faces the cashier",
    category: "shop",
    tags: ["cash register", "till", "pos", "checkout", "payment", "money", "shop", "store", "drawer"],
    variants: ["pos", "retro", "tablet"],
    slots: { body: "plastic.dark", base: "plastic.dark", tray: "plastic.grey", keys: "plastic.white", accent: "paint.primary", metal: "metal.brushed", notes: "paper.money" },
    anchors: ["display", "drawer", "scanner"],
    heroScale: 1.2,
    budget: "medium",
    states: {
      open: {
        desc: "cash drawer slid out 0..1",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          var _a;
          const d = obj.getObjectByName("drawer");
          if (d) d.position.z = ((_a = d.userData).z0 ?? (_a.z0 = d.position.z)) + 0.28 * Number(v);
        }
      }
    },
    gallery: { open: { state: { open: 1 } }, retro: { variant: "retro" }, tablet: { variant: "tablet", state: { open: 0.6 } } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const retro = v === "retro";
      const tablet = v === "tablet";
      const base = c.m("base", retro ? "wood.dark" : tablet ? "plastic.white" : void 0);
      const body = c.m("body", retro ? "metal.brass" : tablet ? "plastic.white" : void 0);
      const metal = c.m("metal");
      const W = 0.41;
      const Dd = 0.42;
      const Hd = 0.105;
      b.add(rbox(W, 0.014, Dd, 5e-3), base, { p: [0, 7e-3, 0] });
      for (const s of [-1, 1]) b.add(rbox(0.018, Hd, Dd, 6e-3), base, { p: [s * (W / 2 - 9e-3), Hd / 2, 0] });
      b.add(rbox(W, 0.02, Dd, 7e-3), base, { p: [0, Hd - 0.01, 0] });
      b.add(rbox(W - 0.03, Hd - 0.03, 0.012, 3e-3), base, { p: [0, Hd / 2, -Dd / 2 + 6e-3] });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cyl(0.012, 4e-3, 10), "rubber.black", { p: [sx * (W / 2 - 0.03), -3e-3, sz * (Dd / 2 - 0.03)] });
      const dd = Dd - 0.04;
      const dr = drawer(b, { w: W - 0.04, h: Hd - 0.04, d: dd, look: c.m("tray"), front: base, handleLook: metal, at: [0, 0.016, Dd / 2 + 3e-3], name: "drawer" });
      dr.add(cyl(7e-3, 6e-3, 12).rotateX(PI / 2), "metal.brass", { p: [0.13, (Hd - 0.04) * 0.5, 0] });
      dr.add(cbox(3e-3, 6e-3, 2e-3, 6e-4), "ink", { p: [0.13, (Hd - 0.04) * 0.5, 32e-4] });
      dr.add(rbox(0.06, 0.022, 3e-3, 1e-3), metal, { p: [-0.13, (Hd - 0.04) * 0.5, 15e-4] });
      dr.add(cbox(0.052, 0.015, 1e-3, 4e-4), "paper.white", { p: [-0.13, (Hd - 0.04) * 0.5, 32e-4] });
      b.add(cbox(W - 0.03, 4e-3, 2e-3, 8e-4), "ink", { p: [0, Hd - 0.022, Dd / 2 + 5e-4] });
      const tray = c.m("tray");
      const cw = (W - 0.08) / 5;
      for (let i = 0; i <= 5; i++) dr.add(cbox(6e-3, 0.03, 0.09, 2e-3), tray, { p: [-(W - 0.08) / 2 + i * cw, 0.031, -0.07] });
      dr.add(cbox(W - 0.074, 0.03, 6e-3, 2e-3), tray, { p: [0, 0.031, -0.118] });
      for (let i = 0; i < 5; i++) {
        const x = -(W - 0.08) / 2 + (i + 0.5) * cw;
        const n = 2 + i * 7 % 4;
        for (let k = 0; k < n; k++) dr.add(cyl(0.011 + i % 2 * 2e-3, 22e-4, 8), i % 2 ? "metal.brass" : "metal.steel", { p: [x, 0.017 + k * 24e-4, -0.07 + k % 2 * 4e-3] });
      }
      for (let i = 0; i < 4; i++) {
        const x = -(W - 0.08) / 2 + (i + 0.5) * ((W - 0.08) / 4);
        if (i > 0) dr.add(cbox(6e-3, 0.035, 0.2, 2e-3), tray, { p: [x - (W - 0.08) / 8, 0.033, -0.23] });
        for (let k = 0; k < 3; k++) dr.add(cbox(0.07, 3e-3, 0.15, 1e-3), c.m("notes"), { p: [x, 0.018 + k * 32e-4, -0.23], r: [0, (k - 1) * 0.04, 0] });
      }
      b.add(rbox(W - 0.012, 6e-3, Dd - 0.012, 3e-3), retro ? "metal.dark" : tray, { p: [0, Hd + 3e-3, 0] });
      dr.add(rbox(W - 0.1, 6e-3, 2e-3, 2e-3), c.m("accent", retro ? "metal.brass" : void 0), { p: [0, (Hd - 0.04) * 0.82, 35e-4] });
      const y0 = Hd + 6e-3;
      const ui = (sb, w, h) => {
        sb.add(rbox(w - 4e-3, h - 4e-3, 1e-3, 15e-4), uiDark(), { p: [0, 0, 12e-4] });
        const looks = ["glow.interact", "glow.hot", "paint.white", "glow.interact", "glow.warm", "glow.ok"];
        const tw = w * 0.2;
        const th = h * 0.22;
        for (let r = 0; r < 3; r++) for (let k = 0; k < 2; k++) sb.add(cbox(tw, th, 15e-4, 2e-3), looks[r * 2 + k], { p: [w * 0.08 + k * (tw + w * 0.04), h * 0.27 - r * (th + h * 0.04), 2e-3] });
        sb.add(cbox(w * 0.38, h * 0.8, 1e-3, 2e-3), M(2767442, "screen"), { p: [-w * 0.25, 0, 18e-4] });
        for (let i = 0; i < 5; i++) sb.add(cbox(w * 0.3, h * 0.035, 1e-3, 5e-4), "paint.white", { p: [-w * 0.27, h * 0.3 - i * h * 0.1, 25e-4] });
      };
      if (v === "pos") {
        b.add(cyl(0.05, 0.01, 20), metal, { p: [0, y0, -0.1] });
        b.add(cyl(0.016, 0.17, 12), metal, { p: [0, y0, -0.1] });
        b.add(rbox(0.06, 0.04, 0.04, 0.01), body, { p: [0, y0 + 0.18, -0.105] });
        const sb = b.at({ p: [0, y0 + 0.27, -0.07], r: [-0.32, 0, 0] });
        screenFace(sb, { w: 0.29, h: 0.19, bezel: 0.014, look: body, screen: "glow.screen", depth: 0.03, name: "display" });
        ui(sb, 0.29, 0.19);
        const cr = b.at({ p: [0.135, y0, 0.1], s: 1.4 });
        cr.add(rbox(0.075, 0.016, 0.065, 8e-3), body, { p: [0, 8e-3, 0] });
        cr.add(rbox(0.05, 4e-3, 0.04, 2e-3), tray, { p: [0, 0.017, 0] });
        const rd = cr.at({ p: [0, 0.065, -5e-3], r: [-0.45, 0, 0] });
        rd.add(rbox(0.07, 0.13, 0.025, 0.01), body);
        rd.add(rbox(0.05, 0.03, 2e-3, 3e-3), "glow.screen", { p: [0, 0.035, 0.0128] });
        rd.add(rbox(0.05, 6e-3, 0.01, 2e-3), tray, { p: [0, 0.066, -4e-3] });
        keyGrid(rd.at({ p: [0, -0.02, 0.0125] }), 4, 3, 0.011, c.m("keys"), body);
        const A = [0.13, y0 + 7e-3, 0.05];
        const Bp = [0.035, y0 + 7e-3, -0.085];
        const dx = Bp[0] - A[0];
        const dz = Bp[2] - A[2];
        const L = Math.hypot(dx, dz);
        const coil = [[0.135, y0 + 0.012, 0.062], A];
        for (let i = 1; i < 72; i++) {
          const t = i / 72;
          const a = t * PI * 2 * 12;
          const rr = 55e-4 * Math.min(1, t * 8, (1 - t) * 8);
          coil.push([A[0] + dx * t + -dz / L * Math.cos(a) * rr, A[1] + Math.sin(a) * rr, A[2] + dz * t + dx / L * Math.cos(a) * rr]);
        }
        coil.push(Bp, [0.012, y0 + 0.012, -0.095]);
        b.add(sweep(coil, 18e-4, { seg: 100, radial: 5, caps: true }), "rubber.black");
        cradleScanner(b.at({ p: [-0.14, y0, 0.11] }), body, c.m("accent"));
        b.mark("scanner", [-0.14, y0 + 0.03, 0.11]);
      } else if (retro) {
        const prof = [[-0.205, 0], [0.205, 0], [0.205, 0.06], [0, 0.21], [-0.205, 0.21]];
        const shape = roundShape(prof.map(([z, y]) => [-z, y]), 0.012, 3);
        b.add(extrude(shape, W - 0.01, { bevel: 4e-3 }).rotateY(PI / 2), body, { p: [0, y0, 0] });
        for (const s of [-1, 1]) b.add(rbox(6e-3, 0.012, 0.42, 3e-3), "metal.dark", { p: [s * (W / 2 - 2e-3), y0 + 0.01, 0] });
        const kf = b.at({ p: [0, y0 + 0.135, 0.1], r: [-0.968, 0, 0] });
        const keyGeo = () => lathe([[0, 0], [0.0125, 0], [0.0125, 3e-3], [8e-3, 6e-3], [0, 7e-3]], 8, 40).rotateX(PI / 2);
        let keyCap = keyGeo();
        for (let r = 0; r < 4; r++)
          for (let k = 0; k < 8; k++) {
            const x = -0.155 + k * 0.044;
            const y = -0.075 + r * 0.048;
            kf.add(cyl(6e-3, 0.014, 6).rotateX(PI / 2), "metal.dark", { p: [x, y, 0] });
            kf.add(keyCap, c.m("keys", "paint.white"), { p: [x, y, 9e-3] });
            keyCap = keyGeo();
          }
        const db = b.at({ p: [0, y0 + 0.21, -0.12] });
        db.add(rbox(0.22, 0.08, 0.08, 0.01), body, { p: [0, 0.04, 0] });
        screenFace(db.at({ p: [0, 0.042, 0.041] }), { w: 0.16, h: 0.04, bezel: 8e-3, look: "metal.dark", screen: "glow.ok", depth: 6e-3, name: "display" });
        db.add(torus(0.09, 8e-3, 6, 20, PI), body, { p: [0, 0.08, 0] });
        db.add(sphere(0.014, 10, 8), body, { p: [0, 0.17, 0] });
        const ck = b.at({ p: [W / 2 - 4e-3, y0 + 0.12, -0.08] });
        ck.add(cyl(0.022, 0.014, 16).rotateZ(-PI / 2), "metal.dark", { p: [-2e-3, 0, 0] });
        ck.add(cyl(0.01, 6e-3, 12).rotateZ(-PI / 2), body, { p: [0.011, 0, 0] });
        const arm = ck.at({ p: [0.016, 0, 0], r: [-0.5, 0, 0] });
        arm.add(rbox(8e-3, 0.085, 0.016, 35e-4), "metal.dark", { p: [0, 0.036, 0] });
        arm.add(cyl(9e-3, 0.034, 12).rotateZ(-PI / 2), "wood.dark", { p: [2e-3, 0.072, 0] });
        arm.add(sphere(95e-4, 10, 8), "wood.dark", { p: [0.036, 0.072, 0] });
        b.mark("scanner", [W / 2 + 0.12, 0, 0.05]);
      } else {
        b.add(cyl(0.06, 0.012, 20), metal, { p: [0, y0, -0.06] });
        b.add(rod([0, y0 + 0.01, -0.06], [0, y0 + 0.158, -0.024], 0.019, 0.015, 14), metal);
        b.add(cyl(0.024, 0.014, 16), metal, { p: [0, y0 + 8e-3, -0.06] });
        b.add(cyl(0.016, 0.05, 14).rotateZ(PI / 2), metal, { p: [0, y0 + 0.16, -0.022] });
        const sb = b.at({ p: [0, y0 + 0.18, -0.01], r: [-0.5, 0, 0] });
        sb.add(rbox(0.06, 0.05, 0.016, 5e-3), metal, { p: [0, -0.01, -0.019] });
        screenFace(sb, { w: 0.23, h: 0.155, bezel: 0.012, look: body, screen: "glow.screen", depth: 0.012, name: "display" });
        ui(sb, 0.23, 0.155);
        const tr = b.at({ p: [0.15, y0, 0.12] });
        tr.add(rbox(0.07, 0.016, 0.07, 0.012), body, { p: [0, 8e-3, 0] });
        tr.add(torus(0.018, 25e-4, 6, 20).rotateX(PI / 2), "glow.interact", { p: [0, 0.017, 0] });
        cradleScanner(b.at({ p: [-0.14, y0, 0.11] }), "plastic.dark", c.m("accent", "plastic.grey"));
        b.mark("scanner", [-0.14, y0 + 0.03, 0.11]);
      }
    }
  },
  barcodeScanner: {
    desc: "Barcode scanner: corded handheld pistol-grip gun (0.15 m head with a bezelled nose and inset red window, curved trigger, cord to a plug; laser reaches 5 cm ahead) or in-counter flatbed (36 x 30 cm low body, brushed steel top plate, large horizontal window, buttons, LED and speaker on the front lip); scanning state shows a translucent red laser fan / crossing scan bands. scanZone marks where to hold a barcode",
    category: "shop",
    tags: ["scanner", "barcode", "checkout", "pos", "laser", "shop", "grocery"],
    variants: ["handheld", "flatbed"],
    slots: { body: "plastic.dark", trim: "plastic.accent", window: "lacquer.black" },
    anchors: ["scanZone"],
    tool: { shape: "nozzle", forward: [0, 0, 1] },
    heroScale: 1.3,
    states: {
      scanning: { desc: "laser lines on", default: false, apply: (obj, v) => showPart(obj, "beam", !!v) },
      trigger: {
        desc: "trigger pull 0..1 (handheld)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          var _a;
          const t = obj.getObjectByName("trigger");
          if (t) t.position.z = ((_a = t.userData).z0 ?? (_a.z0 = t.position.z)) - 6e-3 * Number(v);
        }
      }
    },
    gallery: { scanning: { state: { scanning: true, trigger: 1 } }, flatbed: { variant: "flatbed", state: { scanning: true } } },
    build(c) {
      const b = c.b;
      const body = c.m("body");
      const trim = c.m("trim");
      const win = c.overridden("window") ? c.m("window") : scanGlass();
      if (c.variant === "flatbed") {
        const W = 0.36;
        const D = 0.3;
        const H = 0.075;
        b.add(rbox(W, H - 6e-3, D, 0.01), body, { p: [0, (H - 6e-3) / 2, 0] });
        b.add(rbox(W + 0.012, 6e-3, D + 0.012, 3e-3), "metal.brushed", { p: [0, H - 3e-3, 0] });
        b.add(rbox(W - 0.06, 3e-3, D - 0.1, 2e-3), body, { p: [0, H + 12e-4, -0.012] });
        b.add(rbox(W - 0.075, 3e-3, D - 0.115, 15e-4), win, { p: [0, H + 25e-4, -0.012] });
        const lip = b.at({ p: [0, H + 6e-4, D / 2 - 0.022] });
        lip.add(rbox(W - 0.06, 2e-3, 0.026, 2e-3), body, { p: [0, 0, 0] });
        for (const [x, look] of [[-0.12, "glow.ok"], [-0.095, "paint.primary"]]) {
          lip.add(cyl(65e-4, 4e-3, 14), "plastic.grey", { p: [x, 0, 0] });
          lip.add(cyl(5e-3, 45e-4, 14), look, { p: [x, 5e-4, 0] });
        }
        lip.add(sphere(3e-3, 8, 6), "glow.ok", { p: [-0.07, 1e-3, 0] });
        for (let i = 0; i < 5; i++) lip.add(cbox(3e-3, 15e-4, 0.014, 6e-4), "ink", { p: [0.06 + i * 7e-3, 12e-4, 0] });
        lip.add(rbox(0.05, 16e-4, 0.012, 2e-3), "metal.chrome", { p: [0.12, 12e-4, 0] });
        lip.add(cbox(0.032, 8e-4, 4e-3, 3e-4), trim, { p: [0.12, 22e-4, 0] });
        const beam2 = b.part("beam");
        beam2.add(rbox(W - 0.08, 1e-3, D - 0.12, 1e-3), laserFan(), { p: [0, H + 45e-4, -0.012] });
        for (const a of [-0.55, 0, 0.55, PI / 2]) beam2.add(cbox(7e-3, 8e-4, D - 0.13, 3e-4), laserFan(), { p: [0, H + 55e-4, -0.012], r: [0, a, 0] });
        b.mark("scanZone", [0, H + 0.08, -0.012], [-PI / 2, 0, 0]);
        return;
      }
      const hy = 0.137;
      handle(b.at({ p: [0, 0.12, -0.018] }), { type: "pistol", len: 0.1, r: 0.016, rake: 0.3, look: body, accent: trim, at: 0.45 });
      b.add(
        sweep([[0, hy - 4e-3, -0.08], [0, hy - 2e-3, -0.01], [0, hy, 0.05]], (t) => [0.021 + 0.01 * t, 0.021 + 8e-3 * t], { seg: 10, radial: 14, caps: ["round", true], up: [1, 0, 0] }),
        body
      );
      b.add(rbox(0.062, 0.054, 0.022, 9e-3), body, { p: [0, hy, 0.056] });
      b.add(rbox(0.066, 0.058, 8e-3, 35e-4), "rubber.black", { p: [0, hy, 0.065] });
      b.add(rbox(0.044, 0.028, 4e-3, 15e-4), win, { p: [0, hy, 0.0685] });
      b.add(rbox(0.05, 4e-3, 3e-3, 12e-4), trim, { p: [0, hy + 0.02, 0.0685] });
      b.add(rbox(0.05, 0.016, 0.07, 6e-3), trim, { p: [0, hy + 0.026, 0] });
      b.add(sphere(4e-3, 8, 6), "glow.ok", { p: [0, hy + 0.035, -0.04] });
      const trig = b.part("trigger", { p: [0, 0.114, 0.012] });
      trig.add(
        sweep([[0, 0.012, -4e-3], [0, 0, 4e-3], [0, -0.014, 0]], () => [65e-4, 45e-4], { seg: 8, radial: 8, caps: "round", up: [1, 0, 0] }),
        trim
      );
      const butt = [0, 0.016, -0.05];
      b.add(rod(butt, [0, 4e-3, -0.068], 6e-3, 45e-4, 10), "rubber.black");
      cable(b, { pts: [[0, 5e-3, -0.066], [4e-3, 35e-4, -0.09], [0.03, 35e-4, -0.13], [0.07, 35e-4, -0.15], [0.09, 35e-4, -0.19]], r: 32e-4, look: "rubber.black", seg: 24 });
      b.add(rbox(0.014, 8e-3, 0.02, 2e-3), "plastic.grey", { p: [0.093, 4e-3, -0.2], r: [0, 0.35, 0] });
      const beam = b.part("beam");
      beam.add(surface(2, 1, (u, v) => [(u - 0.5) * 0.05 * v + (u - 0.5) * 0.03 * (1 - v), hy, 0.072 + 0.055 * v], { flip: true }), laserFan());
      beam.add(cbox(0.052, 2e-3, 2e-3, 8e-4), laserFan(), { p: [0, hy, 0.127] });
      b.mark("aim", [0, hy, 0.072]);
      b.mark("scanZone", [0, hy, 0.12]);
    }
  },
  receiptPrinter: {
    desc: "Thermal receipt printer, 15 x 20 cm: dark body with a rounded paper cover, cutter slot, feed button and status lamp; printed receipt (label) comes out of the slot (printed 0..1)",
    category: "shop",
    tags: ["receipt", "printer", "pos", "checkout", "till", "paper", "shop"],
    slots: { body: "plastic.dark", cover: "plastic.grey", paper: "paper.white" },
    anchors: ["label", "slot"],
    params: { text: "receipt text (needs setDrawText)" },
    heroScale: 1.4,
    states: {
      printed: {
        desc: "receipt length out of the slot 0..1",
        default: 1,
        range: [0, 1],
        apply: (obj, v) => {
          const r = obj.getObjectByName("receipt");
          if (!r) return;
          r.scale.y = Math.max(0.02, Number(v));
          r.visible = Number(v) > 0.01;
        }
      }
    },
    gallery: { feeding: { state: { printed: 0.35 } } },
    build(c) {
      const b = c.b;
      const W = 0.145;
      const D = 0.195;
      const body = c.m("body");
      b.add(rbox(W, 0.09, D, 0.016), body, { p: [0, 0.045, 0] });
      b.add(rbox(W - 4e-3, 0.06, D * 0.72, 0.026), c.m("cover"), { p: [0, 0.088, -D * 0.13] });
      b.add(rbox(W * 0.82, 3e-3, 5e-3, 1e-3), "ink", { p: [0, 0.0905, 0.064] });
      button(b.at({ p: [0.04, 0.05, D / 2] }), { r: 7e-3, look: c.m("cover"), base: body, ring: false, name: "feed" });
      b.add(sphere(3e-3, 8, 6), "glow.ok", { p: [-0.045, 0.05, D / 2 + 1e-3] });
      b.add(rbox(0.05, 6e-3, 2e-3, 1e-3), c.m("cover"), { p: [-0.02, 0.07, D / 2 + 5e-4] });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cyl(8e-3, 3e-3, 10), "rubber.black", { p: [sx * (W / 2 - 0.02), -2e-3, sz * (D / 2 - 0.025)] });
      cable(b, { pts: [[0.03, 0.03, -D / 2], [0.03, 0.02, -D / 2 - 0.05], [0.05, 4e-3, -D / 2 - 0.12]], r: 3e-3, look: "rubber.black" });
      const rp = b.part("receipt", { p: [0, 0.091, 0.066] });
      const lb = rp.at({ p: [0, 0.0685, -0.0125], r: [-0.18, 0, 0] });
      labelPlate(lb, { w: 0.075, h: 0.14, text: c.param("text", "RECEIPT\n\nTOTAL 12.40\nTHANK YOU"), bg: "#f7f5ef", fg: "#2a2a2a", plate: c.m("paper"), t: 8e-4 });
      b.mark("slot", [0, 0.091, 0.066]);
    }
  },
  moneyStack: {
    desc: "Stacks of money on a change tray (30 x 20 cm, raised rim): tall grooved coin stacks (brass, silver, copper; struck top faces), banded bundles of 156 x 66 mm printed notes (security stripe, seal, corner values, printed band) piled crosswise and a curled fan of loose notes; coins-only (ten stacks, paper coin rolls, loose change), notes-only (pile of four bundles plus a fan) and trayless (loose) variants. For a lockable cash box use the cashTin asset",
    category: "shop",
    tags: ["money", "cash", "coins", "notes", "bills", "payment", "change", "till", "change tray"],
    variants: ["mixed", "coins", "notes", "loose"],
    slots: { mat: "plastic.grey", rim: "plastic.accent", notes: "paper.money", ink: "foliage.dark", band: "paper.white", gold: "metal.gold", silver: "metal.chrome", copper: "metal.copper" },
    anchors: ["top", "slot0"],
    heroScale: 1.5,
    budget: "medium",
    gallery: { coins: { variant: "coins" }, notes: { variant: "notes" }, loose: { variant: "loose" } },
    build(c) {
      const b = c.b;
      const rnd = c.rnd;
      const v = c.variant;
      const tray = v !== "loose";
      const TW = 0.3;
      const TD = 0.2;
      const y = tray ? 4e-3 : 0;
      if (tray) {
        b.add(rbox(TW, 4e-3, TD, 2e-3), c.m("mat"), { p: [0, 2e-3, 0] });
        b.add(shellGeo(TW + 6e-3, TD + 6e-3, 0.011, 6e-3, 0.03), c.m("rim"));
      }
      const paper = c.m("notes");
      const ink = c.m("ink");
      const band = c.m("band");
      const gold = c.m("gold");
      const silver = c.m("silver");
      const copper = c.m("copper");
      const looks = [gold, silver, copper, silver, gold, copper, silver, gold, copper, silver];
      const radii = [0.0125, 0.0115, 95e-4, 0.012, 0.013, 9e-3, 0.0105, 0.0125, 0.01, 0.0115];
      const stack = (i, x, z, n) => {
        const r = radii[i % radii.length];
        b.add(coinStackGeo(r, n), looks[i % looks.length], { p: [x, y, z], r: [(rnd() - 0.5) * 0.03, rnd() * 6, (rnd() - 0.5) * 0.03] });
        if (n > 5 && i % 3 === 0) b.add(coinGeo(r, 21e-4, 10), looks[i % looks.length], { p: [x + 3e-3, y + n * 21e-4 + 6e-4, z - 2e-3], r: [0.06, 0, 0.05] });
        if (i < 6) b.mark(`slot${i}`, [x, y, z]);
      };
      const loose = (i, x, z) => b.add(coinGeo(radii[i % radii.length], 2e-3, 10), looks[(i + 2) % looks.length], { p: [x, y, z], r: [0, rnd() * 6, 0] });
      const fan = (x, z, n, a0, values) => {
        for (let k = 0; k < n; k++) {
          const top = k >= n - 3;
          note(b.at({ p: [x + k * 7e-3, y + k * 7e-4, z - k * 3e-3], r: [0, a0 - k * 0.13, 0] }), paper, ink, values[k % values.length], top ? 2e-3 + (k - n + 3) * 15e-4 : 6e-4, top || k === 0);
        }
      };
      if (v === "mixed") {
        bundle(b.at({ p: [-0.062, y, -0.045] }), paper, ink, band, "20");
        bundle(b.at({ p: [-0.058, y + 0.012, -0.043], r: [0, 0.16, 0] }), paper, ink, band, "50");
        fan(-0.075, 0.045, 4, 0.22, ["10", "50"]);
        const spots = [[0.04, -0.07, 9], [0.068, -0.068, 12], [0.096, -0.071, 6], [0.124, -0.066, 10], [0.052, -0.04, 7], [0.08, -0.039, 11], [0.108, -0.04, 4]];
        spots.forEach(([x, z, n], i) => stack(i, x, z, n));
        for (let i = 0; i < 4; i++) loose(i, 0.06 + i * 0.022, 0.045 + i % 2 * 0.024);
        b.mark("notes", [-0.062, y + 0.024, -0.045]);
      } else if (v === "coins") {
        const ns = [8, 13, 6, 10, 15, 9, 5, 12, 7, 11];
        for (let i = 0; i < 10; i++) stack(i, -0.1 + i % 5 * 0.05 + Math.floor(i / 5) % 2 * 0.012, -0.03 + Math.floor(i / 5) * 0.045, ns[i]);
        coinRoll(b.at({ p: [-0.06, y, -0.072] }), 0.0125, 0.095, "paper.kraft", gold);
        coinRoll(b.at({ p: [0.055, y, -0.072] }), 0.0115, 0.09, "paint.primary", silver);
        for (let i = 0; i < 7; i++) loose(i, -0.11 + i * 0.035 + (rnd() - 0.5) * 8e-3, 0.068 + i % 2 * 0.016);
      } else if (v === "notes") {
        bundle(b.at({ p: [-0.055, y, -0.045], r: [0, 0.03, 0] }), paper, ink, band, "20");
        bundle(b.at({ p: [-0.055, y, 0.028], r: [0, -0.04, 0] }), paper, ink, band, "50");
        bundle(b.at({ p: [-0.06, y + 0.012, -0.01], r: [0, 0.12, 0] }), paper, ink, band, "10");
        bundle(b.at({ p: [-0.045, y + 0.024, -0.02], r: [0, -0.2, 0] }), paper, ink, band, "20");
        fan(0.04, 0, 5, 1.2, ["50", "20", "10"]);
        b.mark("slot0", [-0.045, y + 0.036, -0.02]);
      } else {
        bundle(b.at({ p: [-0.05, y, -0.03], r: [0, 0.12, 0] }), paper, ink, band, "20");
        bundle(b.at({ p: [-0.045, y + 0.012, -0.028], r: [0, -0.1, 0] }), paper, ink, band, "50");
        fan(0, 0.05, 4, 0.25, ["10", "50"]);
        const spots = [[0.09, -0.06, 8], [0.118, -0.055, 12], [0.1, -0.03, 5], [0.128, -0.026, 9], [0.075, -0.02, 6], [0.145, -0.05, 4]];
        spots.forEach(([x, z, n], i) => stack(i, x, z, n));
        for (let i = 0; i < 3; i++) loose(i, 0.1 + i * 0.02, 0.05 + i % 2 * 0.02);
        b.mark("notes", [-0.05, y + 0.024, -0.03]);
      }
      b.mark("top", [0, y, 0]);
    }
  }
};
const partB = {
  displayCase: {
    desc: "Glass display case: jewellery vitrine (1.2 m, counter height, velvet bed with rings, watches and a necklace bust), bakery case (1.3 m, sloped front glass, two levels of pastries) or tall 1.9 m glass cabinet with four glass shelves of goods; framed glass so it reads",
    category: "shop",
    tags: ["display case", "vitrine", "showcase", "glass", "jewellery", "bakery", "museum", "cabinet", "shop"],
    variants: ["vitrine", "bakery", "tall"],
    slots: { body: "wood.dark", frame: "metal.brass", glass: "glass.clear", bed: "fabric.velvet", light: "glow.warm" },
    anchors: ["shelf0", "shelf1", "inside"],
    heroScale: 1,
    budget: "large",
    gallery: { bakery: { variant: "bakery" }, tall: { variant: "tall" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const glass = c.m("glass");
      if (v === "vitrine") {
        const W2 = 1.2;
        const D2 = 0.55;
        const Hb = 0.82;
        const body2 = c.m("body");
        b.add(tint(rbox(W2 - 0.016, 0.08, D2 - 0.016, 6e-3), () => 0.45), body2, { p: [0, 0.04, 0] });
        b.add(rbox(W2 - 0.02, 8e-3, 4e-3, 2e-3), c.m("frame"), { p: [0, 0.075, D2 / 2 - 6e-3] });
        b.add(rbox(W2, Hb - 0.08, D2, 0.012), body2, { p: [0, 0.08 + (Hb - 0.08) / 2, 0] });
        panelInset(b.at({ p: [0, 0.14, D2 / 2 - 5e-3] }), { w: W2 - 0.12, h: Hb - 0.26, t: 0.02, look: body2, style: "raised", face: false });
        b.add(rbox(W2 + 0.02, 0.03, D2 + 0.02, 8e-3), c.m("frame"), { p: [0, Hb - 0.015, 0] });
        const gb = b.at({ p: [0, Hb, 0] });
        glassShell(gb, { w: W2 - 0.04, h: 0.3, d: D2 - 0.04, look: glass, frame: c.m("frame"), frameW: 0.014 });
        b.add(rbox(W2 - 0.08, 0.012, 0.01, 3e-3), c.m("light"), { p: [0, Hb + 0.29, D2 / 2 - 0.05] });
        const bed = c.m("bed");
        b.add(rbox(W2 - 0.08, 0.02, D2 - 0.08, 6e-3), bed, { p: [0, Hb + 0.01, 0] });
        b.add(rbox(W2 - 0.08, 0.06, 0.16, 0.01), bed, { p: [0, Hb + 0.05, -D2 / 2 + 0.12] });
        const gold = "metal.gold";
        const fy = Hb + 0.02;
        for (let i = 0; i < 4; i++) {
          const x = -0.45 + i * 0.12;
          const rb = b.at({ p: [x, fy, 0.1], r: [0, (i - 1.5) * 0.12, 0] });
          rb.add(rbox(0.07, 0.04, 0.07, 6e-3), i % 2 ? "paint.white" : "fabric.velvet", { p: [0, 0.02, 0] });
          rb.add(rbox(0.07, 0.05, 0.012, 5e-3), i % 2 ? "paint.white" : "fabric.velvet", { p: [0, 0.062, -0.04], r: [-0.25, 0, 0] });
          rb.add(rbox(0.058, 0.01, 0.05, 4e-3), "fabric.light", { p: [0, 0.04, 4e-3] });
          rb.add(torus(0.016, 35e-4, 8, 22), gold, { p: [0, 0.058, 4e-3] });
          rb.add(gemGeo(75e-4), gem(), { p: [0, 0.077, 4e-3] });
        }
        for (let i = 0; i < 2; i++) {
          const x = 0.08 + i * 0.13;
          const wb = b.at({ p: [x, fy, 0.09], r: [0, 0.15 - i * 0.3, 0] });
          wb.add(ellipsoid(0.04, 0.025, 0.03, 14, 8), "fabric.light", { p: [0, 0.012, 0] });
          wb.add(torus(0.032, 6e-3, 6, 20, PI * 1.4).rotateZ(-0.2 * PI), "leather", { p: [0, 0.02, 0], r: [0, PI / 2, 0], s: [1, 1, 1.25] });
          wb.add(cyl(0.022, 0.01, 22), i ? "metal.chrome" : gold, { p: [0, 0.045, 0], r: [0.25, 0, 0] });
          wb.add(cyl(0.018, 15e-4, 22), "paint.white", { p: [0, 0.0548, 26e-4], r: [0.25, 0, 0] });
          wb.add(cbox(15e-4, 12e-4, 0.013, 5e-4), "ink", { p: [4e-3, 0.0565, 4e-3], r: [0.25, 0.6, 0] });
        }
        const nx = 0.38;
        const ry = Hb + 0.08;
        const nz = -D2 / 2 + 0.12;
        b.add(lathe([[0, 0], [0.06, 0], [0.06, 0.012], [0.03, 0.03], [0.04, 0.09], [0.075, 0.13], [0.07, 0.16], [0.03, 0.175], [0.024, 0.23], [0, 0.235]], 20, 40), bed, { p: [nx, ry, nz], s: [1.2, 0.85, 0.65] });
        b.add(torus(0.04, 28e-4, 6, 28), gold, { p: [nx, ry + 0.15, nz + 6e-3], r: [1.25, 0, 0], s: [1.1, 1, 1] });
        b.add(gemGeo(0.01), gem(), { p: [nx, ry + 0.122, nz + 0.048] });
        b.add(cyl(0.025, 6e-3, 16), gold, { p: [0.27, fy, 0.1] });
        b.add(cyl(3e-3, 0.09, 8), gold, { p: [0.27, fy + 6e-3, 0.1] });
        b.add(cbox(0.08, 5e-3, 5e-3, 15e-4), gold, { p: [0.27, fy + 0.096, 0.1] });
        for (const s2 of [-1, 1]) {
          b.add(torus(6e-3, 12e-4, 5, 12), gold, { p: [0.27 + s2 * 0.03, fy + 0.088, 0.1] });
          b.add(gemGeo(6e-3), gem(), { p: [0.27 + s2 * 0.03, fy + 0.076, 0.1] });
        }
        b.mark("shelf0", [0, fy, 0.06]);
        b.mark("shelf1", [-0.1, Hb + 0.08, -D2 / 2 + 0.12]);
        b.mark("top", [0, Hb + 0.3, 0]);
        return;
      }
      if (v === "bakery") {
        const W2 = 1.3;
        const D2 = 0.75;
        const Hb = 0.78;
        const steel = "metal.brushed";
        const body2 = c.m("body", "paint.white");
        b.add(rbox(W2 - 0.06, 0.08, D2 - 0.08, 6e-3), "paint.dark", { p: [0, 0.04, 0] });
        b.add(rbox(W2, Hb - 0.08, D2, 0.012), body2, { p: [0, 0.08 + (Hb - 0.08) / 2, 0] });
        b.add(rbox(W2 - 0.04, 0.16, 0.012, 4e-3), "wood.light", { p: [0, Hb - 0.2, D2 / 2 + 3e-3] });
        b.add(rbox(W2 + 0.01, 0.025, D2 + 0.01, 6e-3), steel, { p: [0, Hb, 0] });
        const top = Hb + 0.5;
        const zf = D2 / 2 - 0.02;
        const zt = -D2 / 2 + 0.3;
        b.add(rbox(W2 - 0.05, 8e-3, D2 * 0.45 - 0.03, 3e-3), glass, { p: [0, top + 4e-3, -D2 / 2 + D2 * 0.225] });
        for (const s of [-1, 1]) b.add(rbox(0.025, 0.025, D2 * 0.45, 6e-3), steel, { p: [s * (W2 / 2 - 0.0275), top, -D2 / 2 + D2 * 0.225] });
        b.add(rbox(W2 - 0.03, 0.025, 0.03, 6e-3), steel, { p: [0, top, -D2 / 2 + 0.015] });
        const side = [[-zf, 0], [-zf, 0.08], [-zt, 0.5], [D2 / 2 - 0.02, 0.5], [D2 / 2 - 0.02, 0]];
        for (const s of [-1, 1]) {
          b.add(extrude(roundShape(side, 4e-3, 1), 6e-3, { bevel: 1e-3 }).rotateY(PI / 2), glass, { p: [s * (W2 / 2 - 0.016), Hb + 0.012, 0] });
          b.add(rbox(0.02, 0.5, 0.03, 6e-3), steel, { p: [s * (W2 / 2 - 0.012), Hb + 0.25, -D2 / 2 + 0.03] });
        }
        const len = Math.hypot(zf - zt, 0.42);
        const ang = Math.atan2(zf - zt, 0.42);
        b.add(rbox(W2 - 0.04, len, 8e-3, 3e-3), glass, { p: [0, Hb + 0.012 + 0.08 + 0.21, (zf + zt) / 2], r: [-ang, 0, 0] });
        b.add(rbox(W2 - 0.04, 0.08, 8e-3, 3e-3), glass, { p: [0, Hb + 0.052, zf] });
        b.add(rbox(W2 - 0.02, 0.02, 0.025, 6e-3), steel, { p: [0, Hb + 0.012 + 0.08, zf] });
        b.add(rbox(W2 - 0.02, 0.022, 0.03, 6e-3), steel, { p: [0, top - 0.01, zt] });
        b.add(rbox(W2 - 0.06, 0.01, 0.012, 3e-3), c.m("light"), { p: [0, top - 0.017, zt + 5e-3] });
        for (const s of [-1, 1]) {
          const dz = -D2 / 2 + 0.012 + (s > 0 ? 0.012 : 0);
          const dx = s * (W2 / 4 - 0.01);
          b.add(rbox(W2 / 2 - 0.02, 0.44, 6e-3, 2e-3), glass, { p: [dx, Hb + 0.245, dz] });
          for (const yy of [Hb + 0.02, Hb + 0.47]) b.add(rbox(W2 / 2 - 0.02, 0.018, 0.012, 4e-3), steel, { p: [dx, yy, dz] });
          for (const ex of [-1, 1]) b.add(rbox(0.016, 0.45, 0.012, 4e-3), steel, { p: [dx + ex * (W2 / 4 - 0.018), Hb + 0.245, dz] });
          b.add(rbox(0.012, 0.09, 0.016, 4e-3), "metal.chrome", { p: [dx - s * (W2 / 4 - 0.06), Hb + 0.25, dz - 8e-3] });
          b.add(rbox(W2 / 2 - 0.04, Hb - 0.2, 0.012, 4e-3), body2, { p: [s * (W2 / 4 - 5e-3), 0.08 + (Hb - 0.2) / 2 + 0.02, -D2 / 2 - 4e-3] });
          b.add(rbox(0.012, 0.12, 0.02, 4e-3), "metal.chrome", { p: [s * 0.04, 0.5, -D2 / 2 - 0.016] });
        }
        b.add(rbox(W2 - 0.04, 4e-3, 0.32, 15e-4), glass, { p: [0, Hb + 0.24, -D2 / 2 + 0.2] });
        for (const s of [-1, 1]) b.add(rbox(0.012, 0.23, 0.012, 3e-3), steel, { p: [s * (W2 / 2 - 0.05), Hb + 0.125, -D2 / 2 + 0.06] });
        for (let i = 0; i < 3; i++) {
          const x = -W2 / 2 + 0.03 + (W2 - 0.06) * ((i + 0.5) / 3);
          const k = 1.35;
          treats(b.at({ p: [x, Hb + 0.013, 0.1], s: k }), (W2 - 0.12) / 3 / k, 0.26 / k, i + 1, 31 + i);
          treats(b.at({ p: [x, Hb + 0.242, -D2 / 2 + 0.2], s: k }), (W2 - 0.12) / 3 / k, 0.2 / k, i === 1 ? 0 : i + 2, 41 + i);
        }
        b.mark("inside", [0, Hb + 0.013, 0]);
        b.mark("shelf0", [0, Hb + 0.013, 0.12]);
        b.mark("shelf1", [0, Hb + 0.242, -D2 / 2 + 0.2]);
        b.mark("top", [0, top + 0.012, -D2 / 2 + D2 * 0.225]);
        return;
      }
      const W = 0.8;
      const D = 0.45;
      const H = 1.9;
      const body = c.m("body");
      b.add(rbox(W, 0.14, D, 0.01), body, { p: [0, 0.07, 0] });
      b.add(rbox(W - 0.04, 0.03, 6e-3, 2e-3), c.m("frame"), { p: [0, 0.07, D / 2 + 2e-3] });
      b.add(rbox(W - 0.04, 0.01, D - 0.04, 3e-3), c.m("bed"), { p: [0, 0.145, 0] });
      glassShell(b.at({ p: [0, 0.14, 0] }), { w: W - 0.03, h: H - 0.24, d: D - 0.03, look: glass, frame: c.m("frame"), frameW: 0.016, open: true });
      b.add(rbox(W - 0.02, 0.1, D - 0.02, 0.01), body, { p: [0, H - 0.05, 0] });
      b.add(rbox(W - 0.06, 0.024, 6e-3, 2e-3), c.m("frame"), { p: [0, H - 0.05, D / 2 - 9e-3] });
      b.add(rbox(W - 0.1, 8e-3, D - 0.1, 3e-3), c.m("light"), { p: [0, H - 0.104, 0] });
      const rnd = c.rnd;
      const ys = [0.15, 0.55, 0.95, 1.35];
      ys.forEach((y, i) => {
        if (i > 0) {
          b.add(rbox(W - 0.05, 8e-3, D - 0.05, 2e-3), "glass.tinted", { p: [0, y - 4e-3, 0] });
          b.add(rbox(W - 0.05, 0.014, 6e-3, 2e-3), c.m("frame"), { p: [0, y - 5e-3, D / 2 - 0.028] });
          for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cyl(7e-3, 0.012, 8), c.m("frame"), { p: [sx * (W / 2 - 0.035), y - 0.02, sz * (D / 2 - 0.035)] });
        }
        b.mark(`shelf${i}`, [0, y, 0]);
        for (let k = 0; k < 3; k++) {
          const x = -0.24 + k * 0.24;
          const kind = (i + k) % 3;
          if (kind === 0) vessel(b.at({ p: [x, y, 0] }), { profile: "vase", h: 0.2 + rnd() * 0.08, r: 0.06, look: k % 2 ? "ceramic.celadon" : "ceramic.glaze", solid: true, anchors: false, seg: 28 });
          else if (kind === 1) {
            b.add(rbox(0.12, 0.1, 0.12, 8e-3), k % 2 ? "paint.primary" : "paint.white", { p: [x, y + 0.05, 0] });
            b.add(rbox(0.125, 0.015, 0.125, 4e-3), "metal.gold", { p: [x, y + 0.08, 0] });
          } else {
            b.add(rbox(0.06, 0.09, 0.04, 0.012), "glass.amber", { p: [x, y + 0.045, 0] });
            b.add(cyl(0.012, 0.03, 12), "metal.gold", { p: [x, y + 0.09, 0] });
          }
        }
      });
      b.mark("inside", [0, 0.15, 0]);
      b.mark("top", [0, H, 0]);
    }
  },
  aisleShelf: {
    desc: "Supermarket aisle shelving (gondola), 1.65 m: base deck, pegboard back, steel uprights, four shelves with yellow price-strip channels and stock (boxes, cans, bottles), header sign (label); single-sided, double-sided (back to back) or a narrower end cap with a SALE header",
    category: "shop",
    tags: ["shelf", "shelving", "aisle", "gondola", "supermarket", "grocery", "store", "retail", "rack", "products"],
    variants: ["single", "double", "endCap"],
    slots: { body: "paint.white", post: "metal.dark", strip: "paint.accent", header: "paint.primary", kick: "paint.dark" },
    anchors: ["shelf0", "shelf1", "shelf2", "shelf3", "label"],
    params: { stocked: "fill shelves with products (default true)", bays: "number of 1.25 m bays (default 1; end cap is always 0.9 m)", text: "header sign text" },
    heroScale: 1,
    budget: "large",
    gallery: { double: { variant: "double" }, endCap: { variant: "endCap" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const end = v === "endCap";
      const dbl = v === "double";
      const W = end ? 0.9 : 1.25 * Math.max(1, Math.round(c.param("bays", 1)));
      const H = 1.65;
      const sd = 0.45;
      const D = dbl ? sd * 2 + 0.04 : sd + 0.04;
      const body = c.m("body");
      const post = c.m("post");
      const stocked = c.param("stocked", true);
      const backZ = dbl ? 0 : -D / 2 + 0.02;
      b.add(tint(rbox(W - 0.04, H - 0.12, 0.02, 4e-3), (_x, y) => Math.sin(y * 120) > 0.92 ? 0.85 : 1), body, { p: [0, 0.12 + (H - 0.12) / 2, backZ] });
      for (const s of [-1, 1]) b.add(rbox(0.04, H, 0.05, 6e-3), post, { p: [s * (W / 2 - 0.02), H / 2, backZ] });
      if (W > 1.3) for (let i = 1; i < Math.round(W / 1.25); i++) b.add(rbox(0.04, H, 0.05, 6e-3), post, { p: [-W / 2 + i * 1.25, H / 2, backZ] });
      const sides = dbl ? [1, -1] : [1];
      const ys = [0.12, 0.5, 0.86, 1.22];
      const rnd = c.rnd;
      for (const side of sides) {
        const f = b.at({ p: [0, 0, backZ], r: [0, side > 0 ? 0 : PI, 0] });
        f.add(rbox(W - 0.04, 0.12, sd, 6e-3), c.m("kick"), { p: [0, 0.06, sd / 2 + 0.01] });
        ys.forEach((y, i) => {
          if (i > 0) {
            f.add(rbox(W - 0.06, 0.022, sd - 0.03, 5e-3), body, { p: [0, y - 0.011, sd / 2] });
            for (const s of [-1, 1]) f.add(rbox(0.012, 0.08, sd - 0.06, 4e-3), post, { p: [s * (W / 2 - 0.05), y - 0.05, sd / 2], r: [0, 0, 0] });
          }
          f.add(rbox(W - 0.06, 0.034, 0.012, 4e-3), c.m("strip"), { p: [0, y - 0.017, sd - 6e-3 + (i === 0 ? 0.02 : 0)] });
          for (let k = 0; k < Math.floor(W / 0.3); k++) f.add(rbox(0.06, 0.024, 3e-3, 1e-3), "paper.white", { p: [-W / 2 + 0.17 + k * 0.3, y - 0.017, sd + 15e-4 + (i === 0 ? 0.02 : 0)] });
          if (stocked) stock(f.at({ p: [0, y, sd / 2 + 5e-3] }), W - 0.08, sd - 0.04, i === 3 ? 0.3 : ys[i + 1] - y - 0.06, rnd);
          if (side > 0) b.mark(`shelf${i}`, [0, y, backZ + sd * 0.6]);
        });
      }
      const text = c.param("text", end ? "SALE" : "AISLE 4");
      b.add(rbox(0.03, 0.12, 0.03, 6e-3), post, { p: [0, H + 0.06, backZ] });
      labelPlate(b.at({ p: [0, H + 0.2, backZ + 0.012] }), { w: end ? 0.8 : 0.6, h: end ? 0.22 : 0.16, text, bg: c.slot("header"), fg: "#ffffff", plate: c.m("post"), t: 0.012 });
      if (end) {
        const z0 = backZ + sd + 0.01;
        const pd = 0.34;
        b.add(rbox(0.76, 0.07, pd, 6e-3), c.m("kick"), { p: [0, 0.035, z0 + pd / 2 - 5e-3] });
        const bin = b.at({ p: [0, 0.07, z0 + pd / 2 - 5e-3] });
        bin.add(shellGeo(0.7, 0.3, 0.28, 0.014, 0.03), c.m("header"));
        bin.add(rbox(0.68, 0.01, 0.28, 4e-3), body, { p: [0, 0.18, 0] });
        bin.add(shellGeo(0.712, 0.312, 0.018, 0.02, 0.034), "metal.brushed", { p: [0, 0.27, 0] });
        bin.add(rbox(0.36, 0.1, 4e-3, 15e-4), "paint.accent", { p: [0, 0.14, 0.152] });
        bin.add(rbox(0.3, 0.03, 2e-3, 8e-4), "paint.white", { p: [0, 0.14, 0.1545] });
        binHeap(bin, 0.66, 0.26, 0.185, rnd);
      }
    }
  },
  displayTable: {
    desc: "Retail display table / plinth, dressed with merchandise: low display table (1.4 x 0.7 m wood top on dark steel sled-frame legs; folded tees, a sneaker, a handbag and a price card on top, shoe boxes on the white lower shelf), riser set of three plinths on a shared deck (tier0..2 at 0.25 / 0.45 / 0.62 m with a shoe box, a sneaker and a handbag) or a round turntable plinth (0.9 m) whose top rotates (spin state) on a chrome bearing above a dark stepped base, with a glowing edge ring and a high-top sneaker on a small round riser beside its shoe box",
    category: "shop",
    tags: ["plinth", "display table", "riser", "pedestal", "turntable", "showroom", "retail", "sneaker", "configurator"],
    variants: ["table", "riser", "turntable"],
    slots: { body: "paint.white", top: "wood.light", base: "paint.dark", accent: "metal.brass", glow: "glow.interact", frame: "metal.dark", band: "paint.accent" },
    anchors: ["top"],
    heroScale: 1,
    budget: "medium",
    ao: 0.5,
    states: {
      spin: {
        desc: "turntable rotation in radians (turntable variant)",
        default: 0,
        range: [0, Math.PI * 2],
        apply: (obj, v) => {
          const t = obj.getObjectByName("turntable");
          if (t) t.rotation.y = Number(v);
        }
      }
    },
    // spin PI/2 keeps the axis-aligned bounds exact (any other angle inflates the box of the round top's square bounds)
    gallery: { riser: { variant: "riser" }, turntable: { variant: "turntable", state: { spin: Math.PI / 2 } } },
    build(c) {
      const b = c.b;
      const body = c.m("body");
      const sneaker = (f, kind) => buildSneaker(f, kind, { body: kind === "highTop" ? "fabric.dark" : "fabric.light", sole: "paint.white", out: "rubber.black", laces: "cotton", accent: c.m("band", "paint.primary"), lining: "fabric.dark" });
      if (c.variant === "riser") {
        const deck = 0.08;
        b.add(rbox(1.3, 0.02, 0.62, 6e-3), c.m("base"), { p: [0, 0.01, 0] });
        b.add(rbox(1.28, deck - 0.02, 0.6, 0.01), body, { p: [0, 0.02 + (deck - 0.02) / 2, 0] });
        b.add(rbox(1.284, 0.012, 0.604, 4e-3), c.m("top"), { p: [0, deck - 6e-3, 0] });
        const blocks = [
          [-0.43, 0.1, 0.36, 0.25],
          [0, -0.06, 0.4, 0.62],
          [0.41, 0.08, 0.34, 0.45]
        ];
        blocks.forEach(([x, z, w, h], i) => {
          const hb = h - deck;
          b.add(rbox(w - 0.02, 0.012, w - 0.02, 4e-3), c.m("base"), { p: [x, deck + 6e-3, z] });
          b.add(rbox(w, hb - 0.012 - 0.022, w, 0.012), body, { p: [x, deck + 0.012 + (hb - 0.034) / 2, z] });
          b.add(rbox(w + 0.01, 0.022, w + 0.01, 6e-3), c.m("top"), { p: [x, h - 0.011, z] });
          b.mark(`tier${i}`, [x, h, z]);
        });
        shoeBox(b.at({ p: [-0.43, 0.25, 0.1], r: [0, 0.25, 0], s: 0.95 }), "paint.accent", "paint.white");
        sneaker(b.at({ p: [0, 0.62, -0.06], r: [0, 0.7, 0], s: 0.95 }), "runner");
        handbag(b.at({ p: [0.41, 0.45, 0.08], r: [0, -0.35, 0] }), "leather", "leather");
        b.mark("top", [0, 0.62, -0.06]);
        return;
      }
      if (c.variant === "turntable") {
        const R = 0.45;
        const H2 = 0.42;
        const gap = 0.012;
        const base = c.m("base");
        b.add(lathe([[0, 0], [R + 0.03, 0], [R + 0.035, 8e-3], [R + 0.03, 0.035], [R - 0.01, 0.045], [0, 0.045]], 48, 40), "metal.dark");
        b.add(lathe([[0, 0.045], [R - 0.015, 0.045], [R - 0.015, H2 - 0.04], [R - 0.03, H2 - 0.03], [0, H2 - 0.03]], 48, 40), base);
        b.add(torus(R - 0.012, 5e-3, 6, 48).rotateX(PI / 2), c.m("accent"), { p: [0, 0.05, 0] });
        b.add(torus(R - 0.012, 5e-3, 6, 48).rotateX(PI / 2), c.m("accent"), { p: [0, H2 - 0.045, 0] });
        b.add(cyl(R - 0.08, gap + 2e-3, 40), "metal.chrome", { p: [0, H2 - 0.031, 0] });
        const t = b.part("turntable", { p: [0, H2 - 0.03 + gap, 0] });
        t.add(lathe([[0, 0], [R - 4e-3, 0], [R, 6e-3], [R, 0.022], [R - 4e-3, 0.028], [0, 0.028]], 48, 40), body);
        t.add(cyl(R - 0.02, 3e-3, 48), c.m("top"), { p: [0, 0.027, 0] });
        t.add(torus(R - 2e-3, 45e-4, 6, 48).rotateX(PI / 2), c.m("glow"), { p: [0, 0.03, 0] });
        t.add(cyl(0.2, 0.09, 40), "paint.white", { p: [0, 0.03, -0.04] });
        t.add(cyl(0.204, 6e-3, 40), c.m("accent"), { p: [0, 0.12, -0.04] });
        sneaker(t.at({ p: [0, 0.126, -0.04], r: [0, -0.6, 0], s: 1.3 }), "highTop");
        shoeBox(t.at({ p: [0.12, 0.03, 0.27], r: [0, 0.3, 0], s: 0.9 }), "paint.primary", "paint.white");
        t.mark("top", [0, 0.03, 0]);
        return;
      }
      const W = 1.4;
      const D = 0.7;
      const H = 0.76;
      const frame = c.m("frame");
      const s4 = 0.04;
      for (const s of [-1, 1]) {
        const x = s * (W / 2 - 0.16);
        const yTop = H - 0.05;
        for (const z of [-(D / 2 - 0.08), D / 2 - 0.08]) b.add(rbox(s4, yTop - s4, s4, 8e-3), frame, { p: [x, s4 / 2 + (yTop - s4) / 2, z] });
        b.add(rbox(s4, s4, D - 0.08, 8e-3), frame, { p: [x, s4 / 2, 0] });
        b.add(rbox(s4, s4 * 0.75, D - 0.12, 8e-3), frame, { p: [x, yTop - s4 * 0.375, 0] });
        for (const z of [-(D / 2 - 0.05), D / 2 - 0.05]) b.add(rbox(0.05, 8e-3, 0.03, 3e-3), "rubber.black", { p: [x, 4e-3, z] });
      }
      b.add(rbox(W - 0.32 - s4, 0.025, D - 0.13, 6e-3), body, { p: [0, 0.186, 0] });
      for (const z of [-(D / 2 - 0.08), D / 2 - 0.08]) b.add(rbox(W - 0.32 - s4, 0.03, 0.03, 8e-3), frame, { p: [0, 0.16, z] });
      plank(b.at({ p: [0, H - 0.05, 0] }), { len: W, w: D, t: 0.05, look: c.m("top"), r: 0.01 });
      b.add(rbox(W - 0.1, 8e-3, 4e-3, 2e-3), c.m("accent"), { p: [0, H - 0.025, D / 2 + 2e-3] });
      for (let i = 0; i < 3; i++) shoeBox(b.at({ p: [-0.36 + i * 0.36, 0.1985, 0.02 * (i - 1)], r: [0, 0.06 * (i - 1), 0] }), ["paint.primary", "paper.kraft", "paint.dark"][i], i === 1 ? "paint.white" : "paper.kraft");
      shoeBox(b.at({ p: [-0.36, 0.1985 + 0.12, 0], r: [0, 0.1, 0] }), "paint.secondary", "paint.white");
      foldedStack(b.at({ p: [-0.5, H, -0.08], r: [0, 0.05, 0] }), 0.24, 0.2, 4, ["fabric.primary", "fabric.light", "fabric.primary"]);
      foldedStack(b.at({ p: [-0.22, H, -0.1], r: [0, -0.08, 0] }), 0.24, 0.2, 3, ["fabric.dark", "fabric.secondary"]);
      foldedStack(b.at({ p: [-0.36, H, 0.16], r: [0, 0.02, 0] }), 0.24, 0.2, 2, ["fabric.accent"]);
      sneaker(b.at({ p: [0.12, H, 0.04], r: [0, 0.55, 0] }), "runner");
      handbag(b.at({ p: [0.48, H, -0.08], r: [0, -0.3, 0] }), "leather", "leather");
      b.add(cbox(0.1, 0.07, 4e-3, 1e-3), "paper.white", { p: [0.42, H + 0.035, 0.22], r: [-0.35, 0, 0] });
      b.add(cbox(0.06, 4e-3, 0.04, 1e-3), "metal.dark", { p: [0.42, H + 2e-3, 0.23] });
      b.mark("top", [0, H, 0]);
    }
  },
  priceTag: {
    desc: "Price tag / shelf label (label mesh, setLabel to change the price): hanging card tag on a string loop (8 cm), shelf-edge strip label in a plastic channel, round-cornered sticker, or chalkboard price card on a stake for produce",
    category: "shop",
    tags: ["price tag", "label", "price", "tag", "sign", "chalk", "sticker", "shelf label", "market"],
    variants: ["hanging", "shelfStrip", "sticker", "chalkCard"],
    slots: { card: "paper.kraft", string: "fabric.primary", channel: "plastic.accent", frame: "wood.mid", stake: "wood.raw", metal: "metal.brass" },
    anchors: ["label"],
    params: { text: "price text (default per variant)" },
    heroScale: 2,
    gallery: { shelfStrip: { variant: "shelfStrip" }, sticker: { variant: "sticker" }, chalkCard: { variant: "chalkCard" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      if (v === "hanging") {
        const w = 0.05;
        const h = 0.08;
        labelPlate(b.at({ p: [0, h / 2, 0] }), { w, h, text: c.param("text", "$4.99"), bg: "#f2e6cf", fg: "#2a1e14", plate: c.overridden("card") ? c.m("card") : M(14864294, "paper"), t: 1e-3 });
        for (const z of [9e-4, -19e-4]) b.add(torus(5e-3, 15e-4, 6, 14), c.m("metal"), { p: [0, h - 6e-3, z] });
        rope(b, { pts: [[0, h - 6e-3, 0], [-0.01, h + 0.02, 2e-3], [-0.012, h + 0.05, 0], [0, h + 0.065, -2e-3], [0.012, h + 0.05, 0], [0.01, h + 0.02, 2e-3], [0, h - 6e-3, 0]], r: 2e-3, look: c.m("string") });
        b.mark("hang", [0, h + 0.065, 0]);
      } else if (v === "shelfStrip") {
        b.add(rbox(0.11, 0.04, 0.01, 3e-3), c.m("channel"), { p: [0, 0.02, -5e-3] });
        b.add(rbox(0.11, 4e-3, 0.014, 15e-4), c.m("channel"), { p: [0, 0.038, -3e-3] });
        labelPlate(b.at({ p: [0, 0.019, 5e-4] }), { w: 0.09, h: 0.03, text: c.param("text", "2.49"), bg: "#fff4c2", fg: "#1e1f24", plate: false });
      } else if (v === "sticker") {
        const st = b.at({ p: [0, 6e-4, 0], r: [-PI / 2, 0, 0] });
        labelPlate(st, { w: 0.034, h: 0.034, text: c.param("text", "1.99"), bg: "#ff7a2a", fg: "#ffffff", plate: "paper.white", t: 6e-4 });
        const curl = b.at({ p: [0.019, 6e-4, -0.019], r: [0, -PI / 4, 0] });
        curl.add(surface(4, 1, (u, v2) => {
          const a = u * 1.4;
          return [(v2 - 0.5) * 0.012 * (1 - u * 0.6), 4e-3 * (1 - Math.cos(a)) / (1 - Math.cos(1.4)) * 1.2, -Math.sin(a) * 6e-3];
        }), doubleSided("paper.white"));
      } else {
        const sh = 0.2;
        const bt = 8e-3;
        const cy = sh + 0.045;
        b.add(extrude(roundShape([[-4e-3, 0], [4e-3, 0], [4e-3, 0.012], [4e-3, cy + 0.03], [-4e-3, cy + 0.03], [-4e-3, 0.012]].map(([x, y], i) => i < 2 ? [x * 0.2, y] : [x, y]), 1e-3, 1), 4e-3, { bevel: 8e-4 }), c.m("stake"), { p: [0, 0, -bt - 33e-4] });
        b.add(rbox(0.07, 0.014, 75e-4, 2e-3), c.m("stake"), { p: [0, cy - 0.015, -bt - 44e-4] });
        labelPlate(b.at({ p: [0, cy, 0] }), { w: 0.12, h: 0.08, text: c.param("text", "2.50 / kg"), bg: slate(), fg: "#f4f1ea", plate: c.m("frame"), t: bt, font: "italic bold %spx Georgia, serif" });
        b.add(rbox(0.12, 0.08, 12e-4, 5e-4), slate(), { p: [0, cy, -bt - 4e-4] });
      }
    }
  }
};
function cartRing(t) {
  const lerp = (a, b) => a + (b - a) * t;
  const y = lerp(0.48, 0.93);
  const bw = lerp(0.25, 0.275);
  const fw = lerp(0.21, 0.235);
  const bz = lerp(-0.36, -0.44);
  const fz = lerp(0.36, 0.47);
  return [[-bw, y, bz], [bw, y, bz], [fw, y, fz], [-fw, y, fz]];
}
const partC = {
  shoppingCart: {
    desc: "Shopping trolley, 1.0 m: tapered chrome wire basket, lower tray, chassis on four swivel casters, red plastic push handle (grip, grip2) at the back (-Z); pushes towards +Z",
    category: "shop",
    tags: ["shopping cart", "trolley", "supermarket", "grocery", "cart", "push", "store"],
    slots: { wire: "metal.chrome", handle: "plastic.primary", wheel: "rubber.black", hub: "plastic.grey", frame: "metal.steel" },
    anchors: ["inside", "grip", "grip2"],
    heroScale: 1,
    budget: "large",
    build(c) {
      const b = c.b;
      const wire = c.m("wire");
      const r = 32e-4;
      const L = (a, d, rr = r) => b.add(rod(a, d, rr, rr, 5), wire);
      const loops = [0, 0.2, 0.4, 0.6, 0.8, 1];
      for (const t of loops) {
        const q = cartRing(t);
        for (let i = 0; i < 4; i++) L(q[i], q[(i + 1) % 4], t === 1 ? 7e-3 : t === 0 ? 5e-3 : r);
      }
      const bot = cartRing(0);
      const top = cartRing(1);
      const mixV = (a, d, s) => [a[0] + (d[0] - a[0]) * s, a[1] + (d[1] - a[1]) * s, a[2] + (d[2] - a[2]) * s];
      const edges = [[0, 1, 9], [1, 2, 16], [2, 3, 8], [3, 0, 16]];
      for (const [i, j, n] of edges) for (let k = 0; k <= n; k++) L(mixV(bot[i], bot[j], k / n), mixV(top[i], top[j], k / n));
      for (let k = 1; k < 14; k++) L(mixV(bot[3], bot[2], k / 14), mixV(bot[0], bot[1], k / 14));
      for (let k = 1; k < 6; k++) L(mixV(bot[0], bot[3], k / 6), mixV(bot[1], bot[2], k / 6));
      const frame = c.m("frame");
      const yb = 0.14;
      for (const s of [-1, 1]) {
        b.add(rod([s * 0.27, 1, -0.5], [s * 0.25, yb, -0.34], 0.012, 0.012, 10), frame);
        b.add(rod([s * 0.25, yb, -0.34], [s * 0.18, yb, 0.4], 0.011, 0.011, 10), frame);
        b.add(rod([s * 0.255, 0.48, -0.36], [s * 0.2, yb, 0.3], 8e-3, 8e-3, 8), frame);
      }
      b.add(rod([-0.18, yb, 0.4], [0.18, yb, 0.4], 0.011, 0.011, 10), frame);
      b.add(rod([-0.25, yb, -0.34], [0.25, yb, -0.34], 0.011, 0.011, 10), frame);
      for (let k = 0; k <= 8; k++) {
        const x = -0.21 + k * (0.42 / 8);
        L([x, yb + 0.03, -0.3], [x * 0.82, yb + 0.03, 0.34]);
      }
      for (const s of [-1, 1]) L([s * 0.23, yb + 0.03, -0.3], [s * 0.18, yb + 0.03, 0.34], 5e-3);
      const wpos = [[-0.2, 0, 0.36], [0.2, 0, 0.36], [-0.24, 0, -0.32], [0.24, 0, -0.32]];
      wpos.forEach((p, i) => {
        b.add(rbox(0.05, 0.02, 0.05, 5e-3), frame, { p: [p[0], yb - 0.012, p[2]] });
        for (const s of [-1, 1]) b.add(rbox(6e-3, 0.07, 0.03, 2e-3), frame, { p: [p[0] + s * 0.024, 0.1, p[2] - 0.01] });
        caster(b, 0.062, 0.036, c.m("wheel"), c.m("hub"), [p[0], 0.062, p[2] - 0.012], `wheel${i}`);
      });
      b.add(rod([-0.3, 1, -0.5], [0.3, 1, -0.5], 0.01, 0.01, 10), frame);
      b.add(sweep([[-0.25, 1, -0.5], [0, 1, -0.5], [0.25, 1, -0.5]], 0.017, { seg: 4, radial: 14, caps: "round" }), c.m("handle"));
      for (const s of [-1, 1]) {
        b.add(rod([s * 0.275, 0.93, -0.44], [s * 0.28, 1, -0.5], 6e-3, 6e-3, 6), wire);
        b.add(rbox(0.05, 0.05, 0.05, 0.015), c.m("handle"), { p: [s * 0.235, 0.93, 0.47] });
      }
      b.mark("grip", [-0.12, 1, -0.5], gripRot([1, 0, 0], [0, 0, 1]));
      b.mark("grip2", [0.12, 1, -0.5], gripRot([1, 0, 0], [0, 0, 1]));
      b.mark("inside", [0, 0.49, 0]);
      b.mark("top", [0, 0.93, 0]);
    }
  },
  shoppingBasket: {
    desc: "Hand shopping basket, 0.43 m: slotted red plastic basket with two folding handles (grip, grip2) and a store label, or an oval wicker market basket with an arched handle, a gingham cloth, bread and apples",
    category: "shop",
    tags: ["basket", "shopping basket", "wicker", "grocery", "market", "carry", "picnic", "store"],
    variants: ["plastic", "wicker"],
    slots: { body: "plastic.primary", handle: "plastic.dark", label: "paint.white", wicker: "straw", cloth: "fabric.primary" },
    anchors: ["inside", "grip"],
    tool: { shape: "compact", forward: [0, 0, 1] },
    heroScale: 1.1,
    budget: "medium",
    gallery: { wicker: { variant: "wicker" } },
    build(c) {
      const b = c.b;
      if (c.variant === "wicker") {
        const H2 = 0.17;
        const R = 0.2;
        const sz = 0.68;
        const wk = c.m("wicker");
        const weave = (x, y, z) => {
          const a = Math.atan2(z, x);
          return (Math.floor(a / PI * 18) + Math.floor(y / 0.017)) % 2 === 0 ? 1 : 0.8;
        };
        const f = b.at({ s: [1, 1, sz] });
        vessel(f, { profile: "tub", h: H2, r: R, wall: 8e-3, look: wk, inner: wk, tint: weave, anchors: false });
        f.add(torus(R, 0.01, 8, 36).rotateX(PI / 2), wk, { p: [0, H2, 0] });
        handle(b.at({ p: [0, H2, 0] }), { type: "arch", span: R * 1.9, rise: 0.2, r: 9e-3, look: wk, accent: "wood.mid", forward: [0, 0, 1] });
        cloth(b.at({ p: [0.02, H2 + 4e-3, R * sz + 0.012], r: [0.15, 0, 0] }), { w: 0.18, h: 0.09, look: doubleSided(c.slot("cloth")), look2: doubleSided("fabric.light"), stripes: 6, sag: 5e-3, wave: 4e-3, res: [12, 5] });
        b.add(sweep([[-0.12, H2 - 0.02, -0.05], [0, H2 + 0.02, -0.02], [0.13, H2 + 0.07, 0.01]], (t) => 0.026 * (0.75 + 0.25 * Math.sin(PI * t)), { seg: 10, radial: 10, caps: "round" }), "food.bread");
        fruit(b.at({ p: [0.08, H2 - 0.045, 0.04] }), { kind: "apple", r: 0.038, seed: 3, seg: 8 });
        fruit(b.at({ p: [-0.05, H2 - 0.05, 0.05] }), { kind: "appleGreen", r: 0.036, seed: 5, seg: 8 });
        b.mark("inside", [0, 0.01, 0]);
        return;
      }
      const W = 0.43;
      const D = 0.29;
      const H = 0.22;
      const body = c.m("body");
      const taper = 0.03;
      const at = (y) => 1 - taper * 2 * (1 - y / H) / W;
      b.add(rbox(W - taper * 2, 8e-3, D - taper * 2, 4e-3), body, { p: [0, 4e-3, 0] });
      const bands = [[0, 0.05, 6e-3], [0.072, 0.014, 5e-3], [0.103, 0.014, 5e-3], [0.134, 0.014, 5e-3], [0.165, 0.014, 5e-3], [0.192, 0.028, 9e-3]];
      for (const [y, h, wl] of bands) {
        const k = at(y + h / 2);
        b.add(shellGeo(W * k, D - (W - W * k), h, wl, 0.035), body, { p: [0, y, 0] });
      }
      const ribs = [[-0.14, 1], [0, 1], [0.14, 1], [-0.14, -1], [0, -1], [0.14, -1]];
      for (const [x, s] of ribs) b.add(cbox(0.014, H, 7e-3, 2e-3), body, { p: [x * at(H / 2), H / 2, s * (D / 2 - taper / 2 - 2e-3)], r: [s * Math.atan(taper / H), 0, 0] });
      for (const s of [-1, 1]) {
        b.add(cbox(7e-3, H, 0.014, 2e-3), body, { p: [s * (W / 2 - taper / 2 - 2e-3), H / 2, -0.07], r: [0, 0, -s * Math.atan(taper / H)] });
        b.add(cbox(7e-3, H, 0.014, 2e-3), body, { p: [s * (W / 2 - taper / 2 - 2e-3), H / 2, 0.07], r: [0, 0, -s * Math.atan(taper / H)] });
      }
      labelPlate(b.at({ p: [0, 0.025, (D - taper * 0.3) / 2 + 5e-4], r: [-Math.atan(taper / H), 0, 0] }), { w: 0.14, h: 0.032, text: c.param("text", "MARKET"), bg: c.slot("label"), fg: "#c23a2a", plate: false });
      const hl = c.m("handle");
      for (const s of [1, -1]) {
        const hb = b.at({ p: [0, H - 0.01, s * (D / 2 - 4e-3)], r: [-s * 0.32, 0, 0] });
        handle(hb, { type: "arch", span: 0.3, rise: 0.16, r: 8e-3, look: hl, accent: hl, anchor: s > 0 ? "grip" : "grip2", forward: [0, 0, s] });
        for (const x of [-0.15, 0.15]) b.add(cyl(9e-3, 0.014, 10).rotateX(PI / 2), hl, { p: [x, H - 0.01, s * (D / 2 + 3e-3)] });
      }
      b.mark("inside", [0, 8e-3, 0]);
    }
  },
  shoppingBag: {
    desc: "Shopping bag (open top): kraft paper bag (0.36 m) with twisted paper handles, a baguette and greens, canvas tote with long straps and a printed band, or a net produce bag of oranges with a drawstring loop",
    category: "shop",
    tags: ["bag", "shopping bag", "paper bag", "tote", "net bag", "produce", "grocery", "market", "carry"],
    variants: ["paper", "tote", "mesh"],
    slots: { bag: "paper.kraft", handle: "paper.kraft", tote: "fabric.light", strap: "fabric.primary", print: "fabric.secondary", net: "fabric.secondary" },
    anchors: ["inside", "grip"],
    tool: { shape: "compact", forward: [0, 0, 1] },
    heroScale: 1.1,
    gallery: { tote: { variant: "tote" }, mesh: { variant: "mesh" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      if (v === "mesh") {
        const R = (y) => y > 0.212 ? 0.012 : 0.092 * Math.pow(Math.max(0.02, Math.sin(PI * (y + 4e-3) / 0.235)), 0.8);
        const oranges = [[0, 0.042, 0], [0.045, 0.1, 0], [-0.0225, 0.1, 0.039], [-0.0225, 0.1, -0.039], [0.012, 0.158, 0.02], [-0.016, 0.16, -0.016]];
        oranges.forEach((p, i) => fruit(b.at({ p: [p[0], p[1] - 0.038, p[2]], r: [0, i * 1.3, 0] }), { kind: i === 4 ? "lemon" : "orange", r: i === 4 ? 0.034 : 0.039, seed: 7 + i, seg: 7, detail: false }));
        const net = c.m("net");
        for (const dir of [1, -1])
          for (let k = 0; k < 7; k++) {
            const pts = [];
            for (let i = 0; i <= 14; i++) {
              const t = i / 14;
              const y = 4e-3 + t * 0.21;
              const a = k / 7 * PI * 2 + dir * t * PI * 0.9;
              const rr = R(y) + 3e-3;
              pts.push([Math.cos(a) * rr, y, Math.sin(a) * rr]);
            }
            b.add(sweep(pts, 14e-4, { seg: 18, radial: 3, caps: false }), net);
          }
        b.add(torus(0.014, 4e-3, 6, 14).rotateX(PI / 2), net, { p: [0, 0.214, 0] });
        rope(b, { pts: [[0, 0.216, 0], [-0.03, 0.26, 0], [-0.025, 0.31, 0], [0, 0.325, 0], [0.025, 0.31, 0], [0.03, 0.26, 0], [0, 0.216, 0]], r: 25e-4, look: net });
        b.add(sphere(7e-3, 8, 6), "paper.white", { p: [0.02, 0.21, 4e-3] });
        b.mark("grip", [0, 0.32, 0], gripRot([1, 0, 0], [0, 0, 1]));
        b.mark("inside", [0, 0.01, 0]);
        return;
      }
      const tote = v === "tote";
      const W = tote ? 0.38 : 0.32;
      const D = tote ? 0.11 : 0.17;
      const H = tote ? 0.4 : 0.36;
      const look = tote ? c.m("tote") : c.m("bag");
      let g = shellGeo(W, D, H, tote ? 4e-3 : 2e-3, tote ? 0.03 : 4e-3);
      if (tote) {
        const p = g.getAttribute("position");
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i);
          const y = p.getY(i);
          const u = Math.min(1, Math.abs(x) / (W / 2));
          p.setZ(i, p.getZ(i) * (1 + 0.35 * Math.sin(PI * Math.min(y, H) / H) * (1 - u * u)));
        }
        g.computeVertexNormals();
      } else {
        g = tint(g, (x, y) => Math.abs(Math.abs(x) - (W / 2 - 2e-3)) < 3e-3 || y < 0.012 ? 0.85 : 1);
      }
      b.add(g, look);
      b.add(rbox(W - 0.01, 4e-3, D - 0.01, 15e-4), look, { p: [0, 2e-3, 0] });
      if (!tote) {
        b.add(shellGeo(W + 3e-3, D + 3e-3, 0.045, 3e-3, 5e-3), M(c.slot("bag"), "matte"), { p: [0, H - 0.045, 0] });
        labelPlate(b.at({ p: [0, H * 0.48, D / 2 + 12e-4] }), { w: 0.2, h: 0.09, text: c.param("text", "FRESH\nMARKET"), bg: "#c49a6c", fg: "#3a2a1c", plate: false });
        for (const s of [1, -1]) {
          rope(b, { pts: [[-0.06, H - 0.03, s * (D / 2 + 6e-3)], [-0.065, H + 0.04, s * (D / 2 + 4e-3)], [0, H + 0.1, s * D * 0.2], [0.065, H + 0.04, s * (D / 2 + 4e-3)], [0.06, H - 0.03, s * (D / 2 + 6e-3)]], r: 4e-3, seg: 16, look: c.m("handle") });
          for (const x of [-0.06, 0.06]) b.add(rbox(0.03, 0.03, 2e-3, 8e-4), M(c.slot("bag"), "matte"), { p: [x, H - 0.03, s * (D / 2 + 18e-4)] });
        }
        b.add(sweep([[-0.05, 0.08, -0.03], [-0.02, 0.3, -0.02], [0.03, 0.47, 0]], 0.024, { seg: 10, radial: 10, caps: "round" }), "food.bread");
        {
          const p1 = [-0.02, 0.3, -0.02];
          const p2 = [0.03, 0.47, 0];
          const d = [p2[0] - p1[0], p2[1] - p1[1], p2[2] - p1[2]];
          const dl = Math.hypot(...d);
          const dn = [d[0] / dl, d[1] / dl, d[2] / dl];
          const n = [-dn[2] * dn[0], -dn[2] * dn[1], 1 - dn[2] * dn[2]];
          const nl = Math.hypot(...n);
          for (const t of [0.3, 0.55, 0.8]) {
            const q = [p1[0] + d[0] * t + n[0] / nl * 0.023, p1[1] + d[1] * t + n[1] / nl * 0.023, p1[2] + d[2] * t + n[2] / nl * 0.023];
            b.at({ p: q, r: aim([n[0] / nl, n[1] / nl, n[2] / nl], dn) }).add(cbox(8e-3, 0.03, 4e-3, 1e-3), "food.waffle", { r: [0, 0, 0.7] });
          }
        }
        foliage(b.at({ p: [0.07, H - 0.01, 0.01] }), { type: "leafy", r: 0.07, look: "food.greens", seed: 4, anchor: false });
        b.mark("grip", [0, H + 0.1, 0], gripRot([1, 0, 0], [0, 0, 1]));
      } else {
        const bulge = (x, y) => D / 2 * (1 + 0.35 * Math.sin(PI * Math.min(y, H) / H) * (1 - Math.min(1, Math.abs(x) / (W / 2)) ** 2));
        b.add(surface(16, 2, (u, vv) => {
          const x = (u - 0.5) * W * 0.8;
          const y = H * 0.45 + (vv - 0.5) * 0.07;
          return [x, y, bulge(x, y) + 15e-4];
        }), c.m("print"));
        for (const s of [1, -1]) {
          const z = s * (bulge(0.08, H - 0.05) + 3e-3);
          b.add(sweep([[-0.08, H - 0.05, z], [-0.09, H + 0.12, z * 0.8], [0, H + 0.28, 0], [0.09, H + 0.12, z * 0.8], [0.08, H - 0.05, z]], () => [0.014, 25e-4], { seg: 30, radial: 8, caps: true, up: [0, 0, 1] }), c.m("strap"));
          for (const x of [-0.08, 0.08]) b.add(rbox(0.035, 0.06, 3e-3, 1e-3), c.m("strap"), { p: [x, H - 0.04, z] });
        }
        b.mark("grip", [0, H + 0.28, 0], gripRot([1, 0, 0], [0, 0, 1]));
      }
      b.mark("inside", [0, 4e-3, 0]);
    }
  },
  benchScale: {
    desc: "Bench scale for produce: retro enamel spring scale (0.3 m) with a steel pan holding three apples (hidden at weight 0), dark plinth band and a chrome-bezelled front dial (needle pivot), or flat digital platform scale with an LCD readout (label) and buttons; weight state 0..1 of capacity moves the needle and dips the pan",
    category: "shop",
    tags: ["scale", "weighing", "balance", "kitchen", "market", "grocery", "produce", "weight", "lab"],
    variants: ["dial", "digital"],
    slots: { body: "paint.primary", pan: "metal.steel", face: "paint.white", trim: "metal.chrome", plate: "metal.brushed" },
    anchors: ["inside", "pivot"],
    heroScale: 1.3,
    budget: "medium",
    states: {
      weight: {
        desc: "load as a fraction of capacity 0..1 (dial needle, pan dip)",
        default: 0.35,
        range: [0, 1],
        apply: (obj, v) => {
          var _a;
          const n = obj.getObjectByName("needle");
          if (n) n.rotation.z = dialAngle(Number(v), n.userData.sweep ?? PI * 1.5);
          const p = obj.getObjectByName("pan");
          if (p) p.position.y = ((_a = p.userData).y0 ?? (_a.y0 = p.position.y)) - 6e-3 * Number(v);
          showPart(obj, "produce", Number(v) > 0.02);
        }
      }
    },
    gallery: { digital: { variant: "digital" }, empty: { state: { weight: 0 } } },
    build(c) {
      const b = c.b;
      const trim = c.m("trim");
      if (c.variant === "digital") {
        const body2 = c.m("body", "plastic.white");
        const yb = 0.01;
        const prof = [[-0.135, 0], [0.135, 0], [0.135, 0.016], [0.085, 0.05], [-0.135, 0.05]];
        b.add(extrude(roundShape(prof.map(([z, y]) => [-z, y]), [8e-3, 8e-3, 6e-3, 0.01, 0.01], 4), 0.29, { bevel: 5e-3, bevelSegs: 2 }).rotateY(PI / 2), body2, { p: [0, yb, 0] });
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cyl(0.016, yb + 2e-3, 14, 0.014), "rubber.black", { p: [sx * 0.12, 0, sz * 0.105] });
        const top = yb + 0.05 + 5e-3;
        b.add(rbox(0.24, 3e-3, 0.17, 15e-4), "plastic.dark", { p: [0, top + 15e-4, -0.03] });
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cyl(9e-3, 9e-3, 10), "metal.dark", { p: [sx * 0.09, top, -0.03 + sz * 0.06] });
        const pan2 = b.part("pan", { p: [0, top + 9e-3, -0.03] });
        pan2.add(rbox(0.27, 0.012, 0.205, 4e-3), c.m("plate"), { p: [0, 6e-3, 0] });
        pan2.add(rbox(0.25, 15e-4, 0.185, 7e-4), "metal.chrome", { p: [0, 0.0125, 0] });
        pan2.mark("inside", [0, 0.013, 0]);
        const con = b.at({ p: [0, yb + 0.034, 0.11], r: [-0.96, 0, 0] }).at({ p: [0, 0, 52e-4] });
        con.add(rbox(0.26, 0.05, 3e-3, 12e-4), "plastic.dark", { p: [0, 0, 5e-4] });
        labelPlate(con.at({ p: [-0.045, 0, 25e-4] }), { w: 0.11, h: 0.026, text: "1.250 kg", bg: "#26362a", fg: "#9cff7a", plate: "metal.dark", t: 2e-3 });
        ["tare", "zero", "unit"].forEach((n, i) => button(con.at({ p: [0.045 + i * 0.03, 0, 2e-3] }), { r: 65e-4, look: i === 0 ? "plastic.accent" : "plastic.grey", base: "plastic.dark", ring: false, square: true, name: n }));
        con.add(sphere(25e-4, 8, 6), "glow.ok", { p: [0.115, 0.012, 25e-4] });
        b.mark("pivot", [0, top + 9e-3, -0.03]);
        return;
      }
      const body = c.m("body");
      const hp = [[-0.11, 0.036], [0.11, 0.036], [0.11, 0.18], [-0.11, 0.18]];
      b.add(extrude(roundShape(hp, [4e-3, 4e-3, 0.04, 0.04], 8), 0.19, { bevel: 5e-3, bevelSegs: 2 }), body);
      b.add(rbox(0.226, 0.016, 0.206, 6e-3), trim, { p: [0, 8e-3, 0] });
      b.add(rbox(0.224, 0.022, 0.204, 8e-3), "paint.dark", { p: [0, 0.027, 0] });
      dial(b.at({ p: [0, 0.105, 0.1] }), { r: 0.056, look: c.m("face"), rim: trim, needle: "paint.primary", ticks: 10, zones: [[0.85, 1, "paint.primary"]] });
      b.add(torus(0.059, 68e-4, 8, 40), trim, { p: [0, 0.105, 0.1028] });
      b.mark("pivot", [0, 0.105, 0.1035]);
      b.add(cyl(0.034, 8e-3, 20), trim, { p: [0, 0.18, 0] });
      b.add(cyl(0.016, 0.012, 14), trim, { p: [0, 0.188, 0] });
      const pan = b.part("pan", { p: [0, 0.2, 0] });
      pan.add(cyl(0.014, 0.012, 12), trim);
      pan.add(cyl(0.03, 6e-3, 16), trim, { p: [0, 0.01, 0] });
      for (let i = 0; i < 4; i++) {
        const a = i * PI / 2 + PI / 4;
        pan.add(rod([Math.cos(a) * 0.02, 0.013, Math.sin(a) * 0.02], [Math.cos(a) * 0.075, 0.019, Math.sin(a) * 0.075], 5e-3, 4e-3, 6), trim);
      }
      const vi = vessel(pan.at({ p: [0, 0.018, 0] }), { profile: [[0.55, 0], [0.7, 0.2], [0.9, 0.6], [1, 1]], h: 0.045, r: 0.14, wall: 3e-3, look: c.m("pan"), lip: "roll", seg: 40 });
      for (const rr of [0.03, 0.055]) pan.add(torus(rr, 18e-4, 4, 32).rotateX(PI / 2), c.m("pan"), { p: [0, 0.018 + vi.floorY, 0] });
      pan.add(cyl(0.012, 1e-3, 16), "metal.dark", { p: [0, 0.018 + vi.floorY, 0] });
      const pr = pan.part("produce", { p: [0, 0.018 + vi.floorY, 0] });
      for (let i = 0; i < 3; i++) {
        const a = i / 3 * PI * 2 + 0.4;
        fruit(pr.at({ p: [Math.cos(a) * 0.038, 0, Math.sin(a) * 0.038], r: [0, a * 2, 0] }), { kind: i === 1 ? "appleGreen" : "apple", r: 0.036, seed: c.seed + i, seg: 18, detail: true });
      }
    }
  }
};
const TORSO = {
  v: [0, 0.18, 0.4, 0.62, 0.8, 0.9, 1],
  rx: [0.165, 0.18, 0.13, 0.165, 0.19, 0.125, 0.055],
  rz: [0.115, 0.125, 0.095, 0.115, 0.1, 0.075, 0.05]
};
function profAt(p, v) {
  const vv = Math.min(1, Math.max(0, v));
  let i = 0;
  while (i < p.v.length - 2 && vv > p.v[i + 1]) i++;
  const t = (vv - p.v[i]) / (p.v[i + 1] - p.v[i]);
  const s = t * t * (3 - 2 * t);
  return [p.rx[i] + (p.rx[i + 1] - p.rx[i]) * s, p.rz[i] + (p.rz[i + 1] - p.rz[i]) * s];
}
function torsoPt(a, v, y0, y1, off = 0) {
  const [rx, rz] = profAt(TORSO, v);
  const sa = Math.sin(a);
  const bust = 1 + (sa > 0 ? 0.2 * Math.exp(-Math.pow((v - 0.62) / 0.1, 2)) * sa * sa : 0);
  return [Math.cos(a) * (rx + off), y0 + v * (y1 - y0), sa * (rz * bust + off)];
}
function torsoGeo(y0, y1, v0 = 0, v1 = 1, off = 0) {
  return surface(28, 18, (u, v) => torsoPt(u * PI * 2, v0 + v * (v1 - v0), y0, y1, off), { closedU: true, flip: true });
}
const FLOWER_LOOKS = ["food.strawberry", "paint.primary", "paint.accent", "paper.white", "hair.dyed", "food.orange", "foliage.flower", "fabric.light", "food.vanilla"];
function bunch(b, kind, look, seed) {
  const rnd = rng(seed);
  const n = 7;
  for (let i = 0; i < n; i++) {
    const a = i / n * PI * 2 + rnd() * 0.5;
    const spread = i === 0 ? 0 : 0.035 + rnd() * 0.035;
    const h = 0.16 + rnd() * 0.12 - spread * 0.6;
    const tip = [Math.cos(a) * spread * 1.8, h, Math.sin(a) * spread * 1.8];
    b.add(rod([Math.cos(a) * spread * 0.4, -0.1, Math.sin(a) * spread * 0.4], tip, 42e-4, 34e-4, 5), "foliage.dark");
    b.add(sphere(65e-4, 6, 4), "foliage.dark", { p: tip });
    const k = kind % 4;
    if (k === 0) {
      b.add(lathe([[0, 0], [0.016, 8e-3], [0.019, 0.03], [0.012, 0.045], [0, 0.04]], 7, 40), look, { p: tip });
    } else if (k === 1) {
      b.add(blob(0.021, { seed: seed + i, amp: 0.18, detail: 1, smoothDeg: 0 }), look, { p: [tip[0], tip[1] + 0.015, tip[2]] });
    } else if (k === 2) {
      b.add(cyl(0.032, 6e-3, 10), look, { p: tip, r: [0.3 * Math.cos(a), 0, 0.3 * Math.sin(a)] });
      b.add(sphere(0.012, 8, 5), "food.chocolate", { p: [tip[0], tip[1] + 6e-3, tip[2]] });
    } else {
      b.add(ellipsoid(8e-3, 0.035, 8e-3, 6, 5), look, { p: [tip[0], tip[1] + 0.03, tip[2]] });
    }
  }
  foliage(b.at({ p: [0, 0.03, 0] }), { type: "cluster", r: 0.055, look: "foliage.leaf", count: 3, seed, anchor: false });
}
function mirrorPane(w, h, archH = 0) {
  const nu = 14;
  const nv = Math.max(14, Math.round(h / 0.04));
  const g = surface(nu, nv, (u, v) => {
    const x = (u - 0.5) * w;
    const top = archH > 0 ? h / 2 - archH + archH * Math.sqrt(Math.max(0, 1 - Math.pow(2 * x / w, 2))) : h / 2;
    return [x, -h / 2 + v * (top + h / 2), 0];
  });
  const k = Math.tan(PI / 6);
  tint(g, (x, y) => {
    const s = (x - y * k) * Math.cos(PI / 6);
    const band = (c0) => Math.exp(-Math.pow((s - c0) / 0.045, 4));
    const grad = 0.8 + 0.14 * ((y + h / 2) / h);
    return Math.min(1, grad + 0.2 * band(-0.08 * w / 0.5) + 0.14 * band(0.1 * w / 0.5));
  });
  return g;
}
let bulbOn;
let bulbHalo;
function bulbMats() {
  if (!bulbOn) {
    const m = M(16767120, "glow").clone();
    m.emissiveIntensity = 2;
    bulbOn = m;
    const h = M(16761690, "glow").clone();
    h.emissiveIntensity = 1.1;
    h.transparent = true;
    h.opacity = 0.7;
    h.depthWrite = false;
    bulbHalo = h;
  }
  return [bulbOn, bulbHalo];
}
const partD = {
  produceCrates: {
    desc: "Produce crate stack, 1 m wide: two slatted wooden crates with a third on top, heaped with apples, oranges or lettuce heads (or empty), printed crate label; inside = top crate floor",
    category: "shop",
    tags: ["crate", "produce", "fruit", "vegetables", "market", "grocery", "apple", "orange", "greens", "stall", "farm"],
    variants: ["apple", "orange", "greens", "empty"],
    slots: { wood: "wood.raw", label: "paper.kraft" },
    anchors: ["inside", "top"],
    heroScale: 1,
    budget: "large",
    gallery: { orange: { variant: "orange" }, greens: { variant: "greens" }, empty: { variant: "empty" } },
    build(c) {
      const b = c.b;
      const W = 0.5;
      const H = 0.24;
      const D = 0.34;
      const wood = c.m("wood");
      const spots = [[-0.26, 0, 0], [0.26, 0, 0], [0, H, -5e-3]];
      const fill = (f, i) => {
        const v = c.variant;
        if (v === "empty") return;
        if (v === "greens") {
          for (let ix = 0; ix < 3; ix++)
            for (let iz = 0; iz < 2; iz++) {
              const p = [-0.15 + ix * 0.15, 0.07, -0.075 + iz * 0.15];
              foliage(f.at({ p }), { type: "leafy", r: 0.075, look: (ix + iz + i) % 3 ? "food.greens" : "foliage.light", count: 5, seed: c.seed + i * 11 + ix * 3 + iz, anchor: false });
            }
          return;
        }
        fruitPile(f, v === "orange" ? "orange" : i === 1 ? "appleGreen" : "apple", W - 0.04, D - 0.04, 0.012 + 0.04, c.seed + i * 17);
      };
      spots.forEach((p, i) => {
        const f = b.at({ p, r: [0, i === 2 ? 0.04 : 0, 0] });
        crate(f, W, H, D, wood, c.seed + i * 5);
        fill(f, i);
      });
      const names = { apple: "APPLES", orange: "ORANGES", greens: "LETTUCE", empty: "FARM FRESH" };
      labelPlate(b.at({ p: [0, H + H - H * 0.2, D / 2 - 5e-3 + 0.0128], r: [0, 0.04, 0] }), { w: 0.2, h: 0.06, text: names[c.variant] ?? "FRESH", bg: c.slot("label"), fg: "#3a2a1c", plate: false });
      b.mark("inside", [0, H + 0.012, 0]);
      b.mark("top", [0, H * 2, 0]);
    }
  },
  flowerBucketStand: {
    desc: "Florist bucket stand, 1 m wide and 0.8 m high: three stepped painted tiers (tier0..2) of zinc buckets holding bunches of tulips, roses, daisies and lavender, slate price cards (label) on each step",
    category: "shop",
    tags: ["flowers", "florist", "bucket", "stand", "market", "tiered", "bouquet", "stall", "garden"],
    slots: { frame: "paint.secondary", board: "wood.light", bucket: "metal.brushed" },
    anchors: ["tier0", "tier1", "tier2"],
    heroScale: 1,
    budget: "large",
    build(c) {
      const b = c.b;
      const W = 1;
      const frame = c.m("frame");
      const tiers = [[0.3, 0.22], [0.55, 0], [0.8, -0.22]];
      const outline = [[0.33, 0], [0.33, 0.3], [0.11, 0.3], [0.11, 0.55], [-0.11, 0.55], [-0.11, 0.8], [-0.33, 0.8], [-0.33, 0], [-0.26, 0], [-0.22, 0.07], [0.22, 0.07], [0.26, 0]];
      const shape = roundShape(outline.map(([z, y]) => [-z, y]), 0.01, 2);
      for (const s of [-1, 1]) b.add(extrude(shape, 0.024, { bevel: 3e-3 }).rotateY(PI / 2), frame, { p: [s * (W / 2 - 0.015), 0, 0] });
      tiers.forEach(([y, z], i) => {
        plank(b.at({ p: [0, y - 0.025, z] }), { len: W - 0.054, w: 0.22, t: 0.025, look: c.m("board"), seed: i + 2 });
        b.add(rbox(W - 0.054, 0.25 - 0.03, 0.018, 4e-3), frame, { p: [0, y - 0.025 - (0.25 - 0.03) / 2, z + 0.1] });
        labelPlate(b.at({ p: [0.34, y - 0.07, z + 0.11 + 4e-3] }), { w: 0.1, h: 0.05, text: ["3.50", "5.00", "6.50"][i], bg: slate(), fg: "#f4f1ea", plate: "wood.mid", t: 4e-3 });
        b.mark(`tier${i}`, [0, y, z]);
        for (let k = 0; k < 3; k++) {
          const x = -0.3 + k * 0.3;
          const bf = b.at({ p: [x, y, z] });
          vessel(bf, { profile: "bucket", h: 0.2, r: 0.085, wall: 3e-3, look: c.m("bucket"), lip: "roll", anchors: false, seg: 16 });
          bf.add(torus(0.077, 3e-3, 4, 24).rotateX(PI / 2), c.m("bucket"), { p: [0, 0.07, 0] });
          for (const s of [-1, 1]) bf.add(rbox(8e-3, 0.018, 0.014, 3e-3), c.m("bucket"), { p: [s * 0.083, 0.17, 0] });
          bunch(bf.at({ p: [0, 0.2, 0], s: 1.35 }), i * 3 + k, FLOWER_LOOKS[(i * 3 + k * 4) % FLOWER_LOOKS.length], c.seed + i * 7 + k * 3);
        }
      });
      b.add(rbox(W - 0.054, 0.8 - 0.03, 0.018, 4e-3), frame, { p: [0, 0.4 - 0.015, -0.33 + 9e-3] });
    }
  },
  mannequin: {
    desc: "Mannequin: tailor's dress form (1.6 m, linen torso with a tape measure, wooden neck cap, brass pole on a tripod) or full 1.8 m retail mannequin (faceless white figure on a chrome base, dressed in a top and skirt). Anchors: hat (top of the head / cap), torso (chest, +Z)",
    category: "shop",
    tags: ["mannequin", "dress form", "tailor", "fashion", "clothes", "boutique", "shop", "fitting", "hat"],
    variants: ["dressForm", "full"],
    slots: { body: "fabric.light", skin: "plastic.white", wood: "wood.dark", metal: "metal.brass", tape: "paint.accent", top: "fabric.primary", skirt: "fabric.dark", base: "metal.chrome", belt: "leather" },
    anchors: ["hat", "torso"],
    heroScale: 1,
    budget: "medium",
    gallery: { full: { variant: "full" } },
    build(c) {
      const b = c.b;
      if (c.variant === "full") {
        const skin = c.m("skin");
        const base = c.m("base");
        const y02 = 0.86;
        const y12 = 1.5;
        const dark = (g) => tint(g, () => 0.8);
        b.add(cyl(0.24, 0.02, 36), base);
        b.add(cyl(0.012, 0.03, 10), "metal.chrome", { p: [0.1, 0.015, 0] });
        b.add(torsoGeo(y02, y12), skin);
        b.add(cyl(1, 4e-3, 28).scale(0.165, 1, 0.115), skin, { p: [0, y02 - 2e-3, 0] });
        b.add(cyl(1, 4e-3, 28).scale(0.057, 1, 0.052), skin, { p: [0, y12 - 3e-3, 0] });
        b.add(cyl(0.045, 0.12, 16, 0.04), skin, { p: [0, y12 - 0.03, 0] });
        b.add(ellipsoid(0.082, 0.11, 0.095, 16, 12), skin, { p: [0, 1.67, 5e-3] });
        b.add(torus(0.046, 5e-3, 6, 20).rotateX(PI / 2), base, { p: [0, y12 - 0.01, 0] });
        for (const s of [-1, 1]) {
          b.add(sweep([[s * 0.09, 0.95, 0], [s * 0.1, 0.52, 0.015], [s * 0.1, 0.09, 0]], (t) => t < 0.5 ? 0.075 - 0.06 * t : 0.045 - 0.03 * (t - 0.5), { seg: 14, radial: 14, caps: "round" }), skin);
          b.add(dark(ellipsoid(0.038, 0.03, 0.11, 12, 8)), skin, { p: [s * 0.1, 0.05, 0.045] });
          b.add(sphere(0.056, 10, 8), skin, { p: [s * 0.158, 1.415, 0] });
          b.add(sweep([[s * 0.165, 1.42, 0], [s * 0.2, 1.17, -0.02]], (t) => 0.05 - 8e-3 * t, { seg: 5, radial: 10, caps: "round" }), skin);
          b.add(sweep([[s * 0.2, 1.17, -0.02], [s * 0.232, 0.92, 0.045]], (t) => 0.041 - 0.011 * t, { seg: 5, radial: 10, caps: "round" }), skin);
          b.add(dark(ellipsoid(0.02, 0.065, 0.042, 10, 8)), skin, { p: [s * 0.24, 0.85, 0.058], r: [0.25, 0, s * 0.08] });
          b.add(dark(cyl(0.026, 0.016, 14)), skin, { p: [s * 0.235, 0.9, 0.05], r: [0.25, 0, 0] });
          b.add(torus(0.026, 4e-3, 6, 16).rotateX(PI / 2), base, { p: [s * 0.235, 0.912, 0.053], r: [0.25, 0, 0] });
        }
        const top = c.m("top");
        const vTop = (a) => 0.86 - 0.07 * Math.pow(Math.max(0, Math.sin(a)), 3);
        b.add(surface(28, 10, (u, v) => {
          const a = u * PI * 2;
          return torsoPt(a, 0.36 + v * (vTop(a) - 0.36), y02, y12, 4e-3);
        }, { closedU: true, flip: true }), doubleSided(c.slot("top")));
        const trimPts = [];
        for (let i = 0; i <= 28; i++) {
          const a = i / 28 * PI * 2;
          trimPts.push(torsoPt(a, vTop(a), y02, y12, 6e-3));
        }
        trimPts.pop();
        b.add(sweep(trimPts, 4e-3, { seg: 40, radial: 6, closed: true }), "paint.white");
        for (const s of [-1, 1]) {
          const pts = [[PI / 2 - 0.72, 0.84], [0.55, 0.92], [0.02, 0.975], [-0.55, 0.92], [-(PI / 2 - 0.72), 0.84]].map(([a, vv]) => {
            const p = torsoPt(a, vv, y02, y12, 7e-3);
            return [s * p[0], p[1], p[2]];
          });
          b.add(sweep(pts, () => [0.012, 3e-3], { seg: 14, radial: 6, caps: true }), top);
        }
        const sTop = y02 + 0.24;
        const sLen = 0.4;
        b.add(
          surface(40, 6, (u, v) => {
            const a = u * PI * 2;
            const r = v < 0.3 ? 0.15 + (0.2 - 0.15) * Math.sin(v / 0.3 * PI / 2) : 0.2 + (0.27 - 0.2) * ((v - 0.3) / 0.7);
            const pleat = 1 + (0.025 + 0.06 * v) * Math.cos(a * 8);
            return [Math.cos(a) * r * pleat, sTop - v * sLen, Math.sin(a) * r * 0.76 * pleat];
          }, { closedU: true }),
          doubleSided(c.slot("skirt"))
        );
        b.add(torus(0.152, 0.012, 6, 32).rotateX(PI / 2).scale(1, 1, 0.76), c.m("belt"), { p: [0, sTop - 4e-3, 0] });
        b.add(rbox(0.03, 0.022, 8e-3, 3e-3), "metal.brass", { p: [0, sTop - 4e-3, 0.152 * 0.76 + 8e-3] });
        b.mark("hat", [0, 1.78, 0]);
        b.mark("torso", [0, 1.3, 0.13]);
        return;
      }
      const y0 = 0.95;
      const y1 = 1.5;
      const metal = c.m("metal");
      const wood = c.m("wood");
      b.add(torsoGeo(y0, y1), c.m("body"));
      b.add(cyl(1, 6e-3, 28).scale(0.165, 1, 0.115), wood, { p: [0, y0 - 6e-3, 0] });
      for (const a of [PI / 2 - 0.5, PI / 2 + 0.5]) {
        const pts = [];
        for (let i = 0; i <= 10; i++) pts.push(torsoPt(a, 0.05 + i * 0.08, y0, y1, 15e-4));
        b.add(sweep(pts, 22e-4, { seg: 20, radial: 6, caps: true }), "fabric.dark");
      }
      b.add(cyl(0.058, 0.025, 18), wood, { p: [0, y1 - 4e-3, 0] });
      b.add(sphere(0.024, 12, 8), wood, { p: [0, y1 + 0.035, 0] });
      b.add(rod([0, 0.14, 0], [0, y0, 0], 0.012, 0.012, 13), metal);
      b.add(cyl(0.022, 0.05, 14), metal, { p: [0, 0.68, 0] });
      b.add(cyl(6e-3, 0.04, 8).rotateZ(PI / 2), metal, { p: [0.02, 0.705, 0] });
      b.add(cyl(0.045, 0.05, 16), wood, { p: [0, 0.11, 0] });
      for (let i = 0; i < 3; i++) {
        const a = i / 3 * PI * 2 + PI / 2;
        const f = [Math.cos(a) * 0.3, 0.02, Math.sin(a) * 0.3];
        b.add(sweep([[Math.cos(a) * 0.02, 0.14, Math.sin(a) * 0.02], [Math.cos(a) * 0.16, 0.09, Math.sin(a) * 0.16], f], (t) => [0.026 - 6e-3 * t, 0.02], { seg: 10, radial: 10, caps: "round", up: [0, 1, 0] }), wood);
        b.add(cyl(0.024, 0.022, 12), metal, { p: [f[0], 0, f[2]] });
      }
      const tape = c.m("tape");
      for (const s of [1, -1]) {
        const as = s > 0 ? [-PI / 2, -PI / 4, 0, 1.2, 1.2, 1.2] : [-PI / 2, -3 * PI / 4, -PI, -4.34, -4.34, -4.34];
        const vs = [0.985, 0.955, 0.91, 0.84, 0.72, 0.6];
        const pts = as.map((a, i) => torsoPt(a, vs[i], y0, y1, 5e-3));
        b.add(sweep(pts, () => [9e-3, 25e-4], { seg: 28, radial: 8, caps: true }), tape);
      }
      b.mark("hat", [0, y1 + 0.06, 0]);
      b.mark("torso", [0, y0 + 0.62 * (y1 - y0), 0.14]);
    }
  },
  shopMirror: {
    desc: "Shop mirror (face anchor at the glass, +Z): cheval standing mirror (1.6 m, arched wooden frame tilting between posts, tilt state), wall mirror (0.6 x 0.9 m, back on z = 0, bottom at y = 0) or barber / dressing-room mirror ringed with bulbs (lit state)",
    category: "shop",
    tags: ["mirror", "cheval", "wall mirror", "barber", "dressing room", "fitting", "hat shop", "salon", "vanity"],
    variants: ["standing", "wall", "barber"],
    slots: { frame: "wood.mid", glass: "glass.clear", accent: "metal.brass", bulb: "glow.warm", shelf: "stone.marble" },
    anchors: ["face"],
    heroScale: 1,
    budget: "medium",
    states: {
      tilt: {
        desc: "standing mirror tilt in radians (-0.35..0.35)",
        default: 0.08,
        range: [-0.35, 0.35],
        apply: (obj, v) => {
          const m = obj.getObjectByName("mirror");
          if (m) m.rotation.x = -Number(v);
        }
      },
      lit: {
        desc: "barber mirror bulbs on",
        default: true,
        apply: (obj, v) => {
          showPart(obj, "bulbsOn", !!v);
          showPart(obj, "bulbsOff", !v);
        }
      }
    },
    gallery: { wall: { variant: "wall" }, barber: { variant: "barber" }, barberOff: { variant: "barber", state: { lit: false } } },
    build(c) {
      const b = c.b;
      const frame = c.m("frame");
      const glass = c.overridden("glass") ? c.m("glass") : mirrorGlass();
      const accent = c.m("accent");
      if (c.variant === "standing") {
        const W2 = 0.5;
        const Hm = 1.3;
        const py = 0.92;
        for (const s of [-1, 1]) {
          const x = s * (W2 / 2 + 0.06);
          b.add(rbox(0.045, 1.25, 0.045, 0.01), frame, { p: [x, 0.625 + 0.03, 0] });
          b.add(sweep([[x, 0.035, -0.26], [x, 0.06, 0], [x, 0.035, 0.26]], () => [0.022, 0.03], { seg: 10, radial: 8, caps: "round", up: [0, 1, 0] }), frame);
          b.add(sphere(0.026, 12, 8), accent, { p: [x, 1.3, 0] });
          b.add(cyl(0.033, 0.03, 16).rotateZ(PI / 2), accent, { p: [x - s * 0.0375, py, 0] });
          b.add(sphere(0.03, 14, 10), accent, { p: [x + s * 0.03, py, 0] });
        }
        b.add(rod([-(W2 / 2 + 0.06), 0.2, 0], [W2 / 2 + 0.06, 0.2, 0], 0.012, 0.012, 10), frame);
        const m = b.part("mirror", { p: [0, py, 0] });
        const outer = [];
        const inner = [];
        const ah = 0.18;
        const ring = (w, h, out) => {
          out.push([-w / 2, -h / 2], [w / 2, -h / 2]);
          for (let i = 0; i <= 12; i++) {
            const a = i / 12 * PI;
            out.push([Math.cos(a) * (w / 2), h / 2 - ah + Math.sin(a) * ah]);
          }
        };
        ring(W2, Hm, outer);
        ring(W2 - 0.09, Hm - 0.09, inner);
        m.add(plate(outer, 0.01, 0.03, inner, 5e-3), frame);
        m.add(plate(inner, 5e-3, 8e-3), "metal.dark", { p: [0, 0, 2e-3] });
        m.add(mirrorPane(W2 - 0.09, Hm - 0.09, ah), glass, { p: [0, 0, 85e-4] });
        m.add(plate(outer, 0.01, 0.01), frame, { p: [0, 0, -0.015] });
        m.mark("face", [0, 0, 95e-4]);
        return;
      }
      if (c.variant === "wall") {
        const W2 = 0.6;
        const H2 = 0.9;
        const f2 = b.at({ p: [0, H2 / 2, 0.02] });
        f2.add(plate(rect(W2, H2), 0.012, 0.04, rect(W2 - 0.12, H2 - 0.12), 4e-3), frame);
        f2.add(plate(rect(W2 - 0.1, H2 - 0.1), 4e-3, 0.012, rect(W2 - 0.12, H2 - 0.12), 2e-3), accent, { p: [0, 0, 0.014] });
        f2.add(rbox(W2 - 0.1, H2 - 0.1, 6e-3, 2e-3), "metal.dark", { p: [0, 0, 6e-3] });
        f2.add(mirrorPane(W2 - 0.1, H2 - 0.1), glass, { p: [0, 0, 92e-4] });
        f2.add(rbox(W2 - 0.02, H2 - 0.02, 0.012, 4e-3), "cardboard", { p: [0, 0, -0.012] });
        for (const sx of [-1, 1]) for (const sy of [-1, 1]) f2.add(sphere(0.012, 10, 8), accent, { p: [sx * (W2 / 2 - 0.03), sy * (H2 / 2 - 0.03), 0.022] });
        b.mark("face", [0, H2 / 2, 0.032]);
        return;
      }
      const W = 1;
      const H = 0.8;
      const fy = 0.25;
      const fr = c.m("frame", "paint.dark");
      const f = b.at({ p: [0, fy + H / 2, 0.025] });
      f.add(plate(rect(W, H), 0.02, 0.05, rect(W - 0.16, H - 0.16), 6e-3), fr);
      f.add(rbox(W - 0.15, H - 0.15, 6e-3, 2e-3), "metal.dark", { p: [0, 0, 0] });
      f.add(mirrorPane(W - 0.15, H - 0.15), glass, { p: [0, 0, 32e-4] });
      f.add(plate(rect(W - 0.13, H - 0.13), 8e-3, 6e-3, rect(W - 0.16, H - 0.16), 4e-3), c.m("accent", "metal.chrome"), { p: [0, 0, 0.026] });
      const on = f.part("bulbsOn");
      const off = f.part("bulbsOff");
      const lit = c.overridden("bulb") ? [c.m("bulb"), c.m("bulb")] : bulbMats();
      const spots = [];
      for (let i = 0; i < 5; i++) spots.push([-W / 2 + 0.06 + i * ((W - 0.12) / 4), H / 2 - 0.04]);
      for (let i = 1; i < 4; i++) for (const s of [-1, 1]) spots.push([s * (W / 2 - 0.04), H / 2 - 0.04 - i * ((H - 0.08) / 4)]);
      for (const [x, y] of spots) {
        f.add(cyl(0.016, 0.012, 12).rotateX(PI / 2), "metal.chrome", { p: [x, y, 0.034] });
        on.add(sphere(0.026, 14, 10), lit[0], { p: [x, y, 0.06] });
        on.add(cyl(0.048, 1e-3, 20).rotateX(PI / 2), lit[1], { p: [x, y, 0.0292] });
        off.add(sphere(0.026, 14, 10), M(10131603, "gloss"), { p: [x, y, 0.06] });
      }
      b.add(rbox(W - 0.1, 0.03, 0.18, 8e-3), c.m("shelf"), { p: [0, fy - 0.08, 0.09] });
      for (const s of [-1, 1]) b.add(rbox(0.02, 0.06, 0.1, 4e-3), accent, { p: [s * (W / 2 - 0.12), fy - 0.06, 0.05] });
      b.add(lathe([[0, 0], [0.025, 0], [0.025, 0.12], [0.01, 0.14], [0.01, 0.17], [0, 0.17]], 12, 40), "glass.tinted", { p: [-0.3, fy - 0.065, 0.1] });
      b.add(cyl(0.035, 0.07, 14), "plastic.white", { p: [-0.2, fy - 0.065, 0.11] });
      b.add(rbox(0.045, 0.02, 0.15, 6e-3), "plastic.dark", { p: [0.25, fy - 0.055, 0.09], r: [0, 0.4, 0] });
      b.mark("face", [0, fy + H / 2, 0.03]);
    }
  }
};
const lib33a = { ...partA, ...partB, ...partC, ...partD };
export {
  lib33a
};
