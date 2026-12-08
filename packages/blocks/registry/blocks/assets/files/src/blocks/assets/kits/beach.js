/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BoxGeometry, BufferAttribute, BufferGeometry, Color, Matrix4, PlaneGeometry } from "@iwsdk/core";
import { B } from "../builder.js";
import { ext, lathe, noise3, paint, polyShape, rbox, rod } from "../core.js";
import { blob, cyl, disc, faceted, sweep, torus } from "../geo.js";
import { doubleSided, tint } from "../look.js";
import { animateWater, waterSurface } from "../parts/nature.js";
const SLOPE = 0.045;
const LOW = -0.32;
const HIGH = -0.035;
const edgeZ = (x) => -2 + 0.55 * Math.sin(x * 0.21 + 0.5) + 0.3 * Math.sin(x * 0.53 + 1.3);
const shoreZ = (x, level) => edgeZ(x) + level / SLOPE;
const tideLevel = (v) => LOW + (HIGH - LOW) * Math.min(1, Math.max(0, v));
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
function sandHeight(x, z, seed, rip = true) {
  const e = edgeZ(x);
  const ripple = rip ? 0.012 * (noise3(x * 1.1, 0, z * 1.1, seed) - 0.5) : 0;
  if (z < e) {
    const d = e - z;
    return Math.max(-1.25, -d * SLOPE - Math.max(0, d - 14) * 0.05) + ripple;
  }
  const play = 1 - smooth(5, 9, Math.hypot(x * 0.8, z + 1));
  const lumps = (noise3(x * 0.16, 1, z * 0.16, seed + 4) - 0.5) * 0.35 * (1 - play) * smooth(0, 2.5, z - e);
  const dunes = smooth(5, 16, z) * (0.9 + 0.7 * noise3(x * 0.09, 2, z * 0.09, seed + 7)) + smooth(16, 30, z) * 1.2;
  return Math.max(0, lumps + dunes) + ripple + 0.02 * (noise3(x * 0.5, 3, z * 0.5, seed + 2) - 0.5) * (1 - play);
}
const STRIPES = [
  [15222842, 16446694],
  [2864064, 16446694],
  [16171331, 3047352],
  [16747100, 2792847]
];
function umbrella(k, p, cols, tilt = 0, yaw = 0, s = 1) {
  const tb = k.b.at({ p, r: [tilt, yaw, 0], s });
  tb.add(rod([0, -0.25, 0], [0, 2.2, 0], 0.022, 0.018, 8), "paint.white");
  const ca = new Color(cols[0]);
  const cb = new Color(cols[1]);
  const seg = 8;
  const canopy = faceted(lathe([[0.03, 0.42], [0.62, 0.22], [1.15, 0], [1.16, -0.05]], seg, 0));
  paint(canopy, (x, _y, z) => Math.floor((Math.atan2(x, z) + Math.PI) / (Math.PI * 2) * seg) % 2 ? ca : cb, true);
  tb.add(canopy, doubleSided("vc.matte"), { p: [0, 1.85, 0] });
  tb.add(lathe([[0, 0], [0.035, 0.02], [0.02, 0.07], [0, 0.08]], 8, 0), "wood.mid", { p: [0, 2.27, 0] });
  k.geo(lathe([[0, 0.06], [0.12, 0.04], [0.22, 0]], 9, 0), "sand", { p: [p[0], p[1] - 0.01 * s, p[2]], s });
}
function towel(k, p, yaw, cols, s = 1) {
  const g = new BoxGeometry(0.85, 0.012, 1.7, 1, 1, 10);
  g.deleteAttribute("uv");
  const ca = new Color(cols[0]);
  const cb = new Color(cols[1]);
  k.geo(paint(g, (_x, _y, z) => Math.floor((z + 0.85) / 0.17) % 2 ? ca : cb, true), "vc.matte", { p: [p[0], p[1] + 8e-3 * s, p[2]], r: [0, yaw, 0], s });
}
function deckChair(k, p, yaw, cols) {
  const b = k.b.at({ p, r: [0, yaw, 0] });
  for (const s of [-1, 1]) {
    const x = s * 0.29;
    b.add(rod([x, 0, 0.45], [x, 0.95, -0.15], 0.018), "wood.light");
    b.add(rod([x, 0, -0.35], [x, 0.42, 0.25], 0.018), "wood.light");
    b.add(rod([x, 0.42, -0.45], [x, 0.42, 0.2], 0.016), "wood.light");
  }
  b.add(rod([-0.29, 0.95, -0.15], [0.29, 0.95, -0.15], 0.018), "wood.light");
  b.add(rod([-0.29, 0.3, -0.42], [0.29, 0.3, -0.42], 0.018), "wood.light");
  const n = 8;
  const pos = [];
  const idx = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const y = 0.95 - t * 0.65 - Math.sin(t * Math.PI) * 0.06;
    const z = -0.15 + t * 0 - Math.sin(t * Math.PI) * 0.18 - t * 0.27;
    for (let j = 0; j <= 4; j++) pos.push(-0.27 + j * 0.135, y, z);
  }
  for (let i = 0; i < n; i++)
    for (let j = 0; j < 4; j++) {
      const a = i * 5 + j;
      idx.push(a, a + 1, a + 6, a, a + 6, a + 5);
    }
  const sling = new BufferGeometry();
  sling.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  sling.setIndex(idx);
  const ca = new Color(cols[0]);
  const cb = new Color(cols[1]);
  const flat = paint(faceted(sling.toNonIndexed()), (x) => Math.floor((x + 0.27) / 0.135) % 2 ? ca : cb, true);
  b.add(flat, doubleSided("vc.matte"));
}
function coolBox(k, p, yaw, look) {
  const b = k.b.at({ p, r: [0, yaw, 0] });
  b.add(rbox(0.5, 0.3, 0.34, 0.03), look, { p: [0, 0.15, 0] });
  b.add(rbox(0.52, 0.06, 0.36, 0.025), "plastic.white", { p: [0, 0.32, 0] });
  b.add(rbox(0.26, 0.03, 0.05, 0.012), "plastic.white", { p: [0, 0.365, 0] });
}
function lifeguardTower(k, p, yaw, s = 1) {
  const b = k.b.at({ p, r: [0, yaw, 0], s });
  const H = 1.9;
  for (const x of [-0.8, 0.8]) {
    for (const z of [-0.7, 0.7]) b.add(rod([x * 1.15, -0.2, z * 1.15], [x, H, z], 0.06, 0.05, 6), "wood.mid");
    b.add(rod([x * 1.1, 0.4, -0.78], [x * 1.05, 1.5, 0.75], 0.03, 0.03, 5), "wood.dark");
  }
  b.add(rod([-0.9, 0.9, -0.75], [0.9, 0.9, -0.75], 0.03, 0.03, 5), "wood.dark");
  b.add(rbox(2, 0.1, 1.9, 0.02), "wood.light", { p: [0, H + 0.05, 0] });
  const hut = new BoxGeometry(1.5, 1.2, 1.3, 6, 1, 1);
  hut.deleteAttribute("uv");
  const red = new Color(14695473);
  const white = new Color(16183780);
  b.add(paint(hut, (x) => Math.floor((x + 0.75) / 0.25) % 2 ? white : red, true), "vc.satin", { p: [0, H + 0.7, 0.15] });
  b.add(new BoxGeometry(1.1, 0.5, 0.02), 2832966, { p: [0, H + 0.95, -0.51] });
  b.add(ext(polyShape([[-0.95, 0], [0.95, 0], [0, 0.55]]), 1.6, 0.01, 1), 2789296, { p: [0, H + 1.3, 0.15] });
  b.add(rod([-0.95, H + 0.6, -0.92], [0.95, H + 0.6, -0.92], 0.025), "paint.white");
  for (const x of [-0.95, 0, 0.95]) b.add(rod([x, H + 0.1, -0.92], [x, H + 0.6, -0.92], 0.025), "paint.white");
  const rl = Math.hypot(H, 2.8);
  b.add(rbox(0.7, 0.05, rl, 0.01), "wood.light", { p: [0.55, H / 2, 0.95 + 1.4], r: [Math.atan2(H, 2.8), 0, 0] });
  for (let i = 0; i < 8; i++) {
    const t = (i + 0.5) / 8;
    b.add(new BoxGeometry(0.7, 0.025, 0.04), "wood.dark", { p: [0.55, H * (1 - t) + 0.04, 0.95 + 2.8 * t] });
  }
  b.add(torus(0.22, 0.06, 6, 16), 15883306, { p: [-0.5, H + 0.75, -0.53] });
  b.add(rod([0.75, H + 1.3, 0.8], [0.75, H + 3, 0.8], 0.02), "metal.steel");
  const flag = new BufferGeometry();
  flag.setAttribute("position", new BufferAttribute(new Float32Array([0.75, H + 2.95, 0.8, 0.75, H + 2.5, 0.8, 1.45, H + 2.72, 0.7]), 3));
  flag.computeVertexNormals();
  b.add(flag, doubleSided(15222842));
  return [p[0], p[1] + (H + 0.1) * s, p[2]];
}
function beachHut(k, p, yaw, wall) {
  const b = k.bg.at({ p, r: [0, yaw, 0] });
  const body = new BoxGeometry(1.8, 2, 1.7, 9, 1, 1);
  body.deleteAttribute("uv");
  const cw = new Color(wall);
  const cw2 = new Color(wall).multiplyScalar(0.88);
  b.add(paint(body, (x) => Math.floor((x + 0.9) / 0.2) % 2 ? cw : cw2, true), "vc.satin", { p: [0, 1.25, 0] });
  b.add(new BoxGeometry(2, 0.25, 1.9), "wood.mid", { p: [0, 0.12, 0] });
  b.add(ext(polyShape([[-1.05, 0], [1.05, 0], [0, 0.75]]), 1.9, 0.01, 1), "paint.white", { p: [0, 2.25, 0] });
  b.add(new BoxGeometry(0.75, 1.5, 0.04), "paint.white", { p: [0, 1, -0.86] });
  b.add(new BoxGeometry(0.62, 1.36, 0.02), 3817290, { p: [0, 1, -0.885] });
}
function sailboat(k, p, yaw, s, sail) {
  const b = k.bg.at({ p, r: [0, yaw, 0], s });
  b.add(faceted(lathe([[0, -0.4], [0.6, -0.3], [0.7, 0.35], [0, 0.4]], 8, 0)), "paint.white", { s: [1, 1, 3.2] });
  b.add(rod([0, 0.3, 0.3], [0, 6.5, 0.3], 0.06, 0.05, 5), "wood.dark");
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array([0, 0.8, 0.45, 0, 6.3, 0.4, 0, 0.8, -2, 0, 0.8, 0.15, 0, 5.6, 0.15, 0, 0.8, 2.4]), 3));
  g.computeVertexNormals();
  b.add(g, doubleSided(sail));
}
function foamStrip(o0, o1, x0, x1, gaps, seed) {
  const pos = [];
  const idx = [];
  let n = 0;
  for (let x = x0; x <= x1 + 1e-6; x += 0.5) {
    const wob = 0.12 * Math.sin(x * 1.9) + 0.08 * Math.sin(x * 4.3 + 1);
    const thin = gaps > 0 ? Math.max(0, noise3(x * 0.25, 0, 0, seed + 11) - gaps) / (1 - gaps) : 1;
    const e = edgeZ(x);
    pos.push(x, 0, e + o1 + (o0 - o1) * thin + wob, x, 0, e + o1 + wob);
    if (n > 0) idx.push((n - 1) * 2, (n - 1) * 2 + 1, n * 2 + 1, (n - 1) * 2, n * 2 + 1, n * 2);
    n++;
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
function rockGeo(r, seed, detail = 1) {
  const g = faceted(blob(r, { seed, amp: 0.26, detail, squash: 0.55 }));
  const top = new Color(10130054);
  const mid = new Color(7433058);
  const wet = new Color(3948868);
  const alg = new Color(5073459);
  return paint(
    g,
    (x, y, z) => {
      const n = noise3(x * 2.5 + 3, y * 2.5, z * 2.5, seed);
      const t = y / r[1] + 0.5;
      if (t < 0.5 + 0.2 * n) return n > 0.6 ? alg : wet;
      return t < 1 ? mid.clone().lerp(top, n * 0.6) : top.clone().multiplyScalar(0.94 + 0.12 * n);
    },
    true
  );
}
function driftLog(len, r, bury, seed) {
  const pts = [];
  for (let i = 0; i <= 4; i++) {
    const t = i / 4;
    pts.push([t * len - len / 2, r * 0.75 - bury * t * r * 1.6, 0.08 * len * Math.sin(t * Math.PI) + 0.02 * Math.sin(t * 9 + seed)]);
  }
  const pale = new Color(13222064);
  const grey = new Color(9734778);
  const col = (x, y, z) => pale.clone().lerp(grey, Math.min(1, Math.max(0, noise3(x * 1.2, y * 25, z * 25, seed) * 1.3 - 0.2)));
  const out = [paint(sweep(pts, (t) => r * (1 - 0.5 * t), { seg: 8, radial: 7 }), col)];
  out.push(paint(faceted(blob([r * 1.5, r * 1.1, r * 1.4], { seed, amp: 0.3, detail: 0 })).translate(-len / 2, r * 0.7, 0), col));
  const f0 = pts[2];
  out.push(paint(sweep([f0, [f0[0] + len * 0.14, f0[1] + r * 0.4, f0[2] + len * 0.2], [f0[0] + len * 0.24, f0[1] - r * 0.1, f0[2] + len * 0.3]], (t) => r * 0.45 * (1 - 0.6 * t), { seg: 4, radial: 5 }), col));
  return out;
}
function shellGeo(kind, s, col) {
  const a = new Color(col);
  const b = new Color(col).lerp(new Color(16777215), 0.5);
  if (kind === 0) {
    const g2 = faceted(lathe([[0, s * 0.32], [s * 0.6, s * 0.22], [s, 4e-3], [s * 1.03, 0]], 10, 0, -Math.PI * 0.42, Math.PI * 0.84));
    return paint(g2, (x, _y, z) => Math.floor((Math.atan2(x, z) + Math.PI) / (Math.PI * 0.084)) % 2 ? a : b, true);
  }
  if (kind === 1) {
    const g2 = faceted(lathe([[0, 0], [s * 0.4, s * 0.12], [s * 0.3, s * 0.6], [s * 0.14, s * 0.95], [0, s * 1.3]], 6, 0));
    g2.rotateZ(Math.PI / 2).translate(s * 0.6, s * 0.3, 0);
    return paint(g2, (x) => Math.floor(x / (s * 0.2) + 50) % 2 ? a : b, true);
  }
  const g = faceted(blob([s * 0.7, s * 0.36, s * 0.48], { seed: 3, amp: 0.06, detail: 1, squash: 0.15 }));
  return paint(g, (_x, y) => y > s * 0.24 ? b : a, true);
}
function weedClump(s, rnd) {
  const cols = [new Color(5982756), new Color(8022576), new Color(9404984), new Color(4868642)];
  const out = [];
  const n = 5 + Math.floor(rnd() * 4);
  for (let i = 0; i < n; i++) {
    const a = (rnd() - 0.5) * 0.9 + (rnd() < 0.5 ? 0 : Math.PI);
    const L = (0.35 + rnd() * 0.45) * s;
    const ox = (rnd() - 0.5) * 0.3 * s;
    const oz = (rnd() - 0.5) * 0.14 * s;
    const pts = [];
    for (let j = 0; j < 5; j++) {
      const t = j / 4 - 0.5;
      pts.push([ox + Math.cos(a) * L * t, 6e-3 + 6e-3 * Math.abs(Math.sin(j * 1.7 + i)), oz + Math.sin(a) * L * t + 0.04 * s * Math.sin(j * 2.1 + i)]);
    }
    const c = cols[Math.floor(rnd() * cols.length)];
    const w = (0.02 + rnd() * 0.02) * s;
    const g = sweep(pts, (t) => [4e-3, w * (1 - 0.6 * Math.abs(t - 0.5))], { seg: 8, radial: 4, up: [0, 1, 0] });
    out.push(paint(g, () => c));
  }
  return out;
}
function farPalm(k, p, s, yaw) {
  const b = k.bg.at({ p, r: [0, yaw, 0], s });
  b.add(paint(sweep([[0, 0, 0], [0.4, 2.5, 0], [1.1, 5, 0]], (t) => 0.2 - 0.08 * t, { seg: 4, radial: 5 }), () => 9072202), "vc.matte");
  const pos = [];
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    for (let j = 0; j < 3; j++) {
      const t0 = j / 3;
      const t1 = (j + 1) / 3;
      const y0 = 5 + 0.6 * t0 - 2 * t0 * t0;
      const y1 = 5 + 0.6 * t1 - 2 * t1 * t1;
      const w0 = 0.45 * Math.sin(Math.PI * Math.min(1, t0 + 0.15));
      const w1 = 0.45 * Math.sin(Math.PI * Math.min(1, t1 + 0.15)) * (j === 2 ? 0.1 : 1);
      const P = (r, y, w) => [1.1 + ca * r - sa * w, y, ca * w + sa * r];
      const A = P(t0 * 2.6, y0, -w0);
      const B2 = P(t0 * 2.6, y0, w0);
      const C = P(t1 * 2.6, y1, w1);
      const D = P(t1 * 2.6, y1, -w1);
      pos.push(...A, ...B2, ...C, ...A, ...C, ...D);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.computeVertexNormals();
  b.add(paint(g, (_x, y) => y > 4.6 ? 5212730 : 3960366, true), doubleSided("vc.matte"));
}
function rippleGeo(n, len, gap, hgt, light, dark) {
  const pos = [];
  const cols = [];
  const cl = new Color(light);
  const cd = new Color(dark);
  const idx = [];
  let v = 0;
  for (let r = 0; r < n; r++) {
    const z0 = (r - (n - 1) / 2) * gap;
    const segs = 12;
    const L = len * (0.75 + 0.25 * Math.sin(r * 2.3));
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const x = (t - 0.5) * L;
      const z = z0 + 0.05 * Math.sin(x * 2.6 + r) + 0.03 * Math.sin(x * 6.1 + r * 0.7);
      const hh = hgt * Math.sin(Math.PI * t) ** 0.5;
      pos.push(x, 0, z - gap * 0.32, x, hh, z, x, 0, z + gap * 0.22);
      cols.push(cd.r, cd.g, cd.b, cl.r, cl.g, cl.b, cd.r, cd.g, cd.b);
      if (i > 0) {
        const a = v - 3;
        idx.push(a, a + 1, v + 1, a, v + 1, v, a + 1, a + 2, v + 2, a + 1, v + 2, v + 1);
      }
      v += 3;
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(cols), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
const beach = {
  beach: {
    desc: "Sunny sandy beach: sand sloping into an animated turquoise sea with a moving foam / tide line and wet-sand band, a smoothed sandcastle plot with bucket and spade, wrack line of seaweed, shells, starfish and driftwood, striped umbrellas, towels and deck chairs, litter with beach bins and a litter picker, lifeguard tower, coastal rocks, palms, dunes, pastel beach huts, headlands and sailboats on the horizon",
    tags: ["beach", "sand", "sea", "ocean", "tide", "sandcastle", "shells", "coast", "summer", "cleanup", "litter", "palm", "tropical", "outdoor"],
    theme: "beach",
    size: [30, 30],
    spots: {
      player: "on the dry sand behind the sandcastle plot, facing the sea",
      work: "sandcastle plot centre (smoothed damp sand, surface point)",
      customer: "kid / helper spot beside the plot, facing it",
      queue: "visitors standing along the upper beach (feet)",
      ui: "left of the plot, eye height, clear of props",
      tide: "waterline straight ahead of the plot at the initial tide (surface point)",
      tideHigh: "high-tide waterline in front of the plot (tide = 1 reaches the plot)",
      tideLine: "waterline points along the beach at the initial tide (list, at water level)",
      sea: "open water 7 m beyond the waterline (surface point)",
      bucket: "bucket and spade beside the plot",
      litter: "litter lying on the sand to pick up (list, ground points)",
      bins: "beach bins: trash, recycling (list, feet in front of each bin)",
      picker: "litter picker standing by the bins",
      umbrella: "big umbrella pole base (shade spot)",
      towel: "towel centre under the umbrella",
      tower: "lifeguard tower deck",
      rocks: "coastal rocks at the water (rock-pooling spot)"
    },
    params: {
      tide: "initial tide 0 (low) .. 1 (high: the water reaches the sandcastle plot); default 0.3",
      tideCycle: "seconds per low-high-low tide cycle while set.update runs (default 0 = tide stays put). Apps can also call set.root.userData.beach.setTide(v) and read .level() / .shoreZ(x); .hideLitter(i) hides litter i (spots.litter order) once it is picked up"
    },
    build(k) {
      const seed = k.seed;
      const tide0 = Number(k.param("tide", 0.3));
      const cycle = Number(k.param("tideCycle", 0));
      const h = (x, z) => k.mr ? 0 : sandHeight(x, z, seed);
      const at = (x, z, lift = 0) => [x, h(x, z) + lift, z];
      const surf = (x, z, lift = 0) => k.mr ? [x, 6e-3 + lift, z] : at(x, z, 0.022 + lift);
      const WZ = k.mr ? 0 : -3.5;
      const WX = 0;
      const plotY = k.mr ? 0.03 : h(WX, WZ) + 0.045;
      const plot = cyl(0.72, 0.075, 28);
      tint(paint(plot, () => 13217144), (x, _y, z) => 0.94 + 0.08 * noise3(x * 6, 0, z * 6, seed));
      k.geo(plot, "vc.matte", { p: [WX, plotY - 0.075, WZ] });
      k.geo(torus(0.82, 0.05, 5, 32), 11046238, { p: [WX, plotY - 0.03, WZ], r: [Math.PI / 2, 0, 0], s: [1, 1, 0.5] });
      if (k.mr) {
        const mat = faceted(disc(1.3, 28));
        paint(mat, (x, _y, z) => new Color(14928789).multiplyScalar(0.93 + 0.1 * noise3(x * 3, 0, z * 3, 5)));
        k.geo(mat, "vc.flat", { p: [0, 4e-3, 0] });
        k.geo(lathe([[1.3, 6e-3], [1.38, 0]], 28, 0), 14204808);
      }
      k.spot("work", [WX, plotY, WZ]);
      const bucketP = k.mr ? [-0.72, 5e-3, 0.78] : at(0.95, WZ + 0.3);
      k.asset("sandBucket", { p: bucketP, ry: 0.4 }, { variant: "bucket" });
      k.asset("sandBucket", { p: [WX - 0.45, plotY, WZ - 0.25], ry: 0.2 }, { variant: "tower" });
      k.asset("spade", { p: [bucketP[0] + 0.25, bucketP[1] + 0.02, bucketP[2] + 0.18], rx: -Math.PI / 2 + 0.08, ry: 2.2 }, { variant: "beach" });
      k.spot("bucket", bucketP);
      k.spot("player", k.mr ? [0, 0, 1.4] : at(0.15, WZ + 2.9), Math.PI);
      const cust = k.mr ? [-1, 0, 0.05] : at(-1.1, WZ + 0.35);
      k.spot("customer", cust, k.yawTo(cust, [WX, 0, WZ]));
      k.spot("ui", k.mr ? [-1.1, 1.35, 0.6] : [-1.7, h(-1.7, WZ + 1) + 1.5, WZ + 1]);
      const l0 = tideLevel(tide0);
      const LS = 1.4;
      const tlz = (x) => shoreZ(x, l0) + 0.45;
      const litterXZ = k.mr ? [[-1.12, 0.38], [0.1, 1], [-0.5, -1.05], [0.85, -0.45], [-1.2, -0.3]] : [[-2.3, -2.2], [1.6, -1.7], [-4, tlz(-4)], [3.9, -4.3], [-1.7, -5.4], [2, tlz(2)], [5.5, -2.7], [-5.8, -1], [6, tlz(6)], [-3.3, 0.9]];
      const kinds = [
        { id: "bottle", variant: "water", r: 0.035, rx: Math.PI / 2 },
        { id: "can", variant: "red", r: 0.035, rx: Math.PI / 2 },
        { id: "cup", variant: "paper", r: 0.04, rx: Math.PI / 2 },
        { id: "groceryItems", variant: "chips", r: 0.012, rx: -Math.PI / 2 },
        { id: "cup", variant: "party", r: 0.045, rx: Math.PI / 2 }
      ];
      const litter = [];
      const byKind = kinds.map(() => []);
      const litterRef = [];
      litterXZ.forEach(([x, z], i) => {
        const ki = i % kinds.length;
        const kd = kinds[ki];
        const g = surf(x, z);
        litter.push(g);
        litterRef.push([ki, byKind[ki].length]);
        byKind[ki].push({ p: [g[0], g[1] + kd.r * LS * 0.85, g[2]], rx: kd.rx, ry: k.rnd() * Math.PI * 2, s: LS });
      });
      const litterSets = kinds.map((kd, i) => k.instances(kd.id, byKind[i], { variant: kd.variant, seed: seed + i }));
      k.spotList("litter", litter);
      const zero = new Matrix4().makeScale(0, 0, 0);
      const hideLitter = (i) => {
        const ref = litterRef[i];
        const set = ref && litterSets[ref[0]];
        set?.traverse((o) => {
          const im = o;
          if (!im.isInstancedMesh) return;
          im.setMatrixAt(ref[1], zero);
          im.instanceMatrix.needsUpdate = true;
        });
      };
      const binXZ = k.mr ? [[0.98, 0.6], [1.2, 0.02]] : [[-4.6, 1.6], [-3.98, 1.6]];
      const bins = [];
      ["trash", "recycling"].forEach((variant, i) => {
        const [bx, bz] = binXZ[i];
        const by = h(bx, bz);
        const ry = k.mr ? Math.atan2(-bx, -bz) : 0.15;
        k.asset("bin", { p: [bx, by, bz], ry }, { variant });
        bins.push(k.mr ? [bx + Math.sin(ry) * 0.45, 0, bz + Math.cos(ry) * 0.45] : [bx, by, bz - 0.5]);
      });
      k.spotList("bins", bins);
      const pick = k.mr ? [0.62, 0, 1] : at(-3.4, 1.65);
      k.asset("grabber", { p: pick, ry: -0.3 });
      k.spot("picker", pick);
      const shellCols = [15226687, 15896496, 8214704, 3095130, 15899194, 4034472];
      const near = k.mr ? [[-0.8, 0.5], [0.35, 0.88], [-0.32, -0.9], [-1.2, 0.05]] : [[0.6, WZ - 0.6], [-0.55, WZ + 0.65], [0.85, WZ - 0.1], [-0.9, WZ - 0.2]];
      near.forEach(([x, z], i) => k.geo(shellGeo(i % 3, 0.075, shellCols[i % shellCols.length]), "vc.satin", { p: surf(x, z), r: [0, i * 2.1, 0] }));
      k.asset("starfish", { p: k.mr ? [0.1, 6e-3, -0.95] : surf(-0.75, WZ - 0.55), ry: 0.7 }, { variant: "orange" });
      if (k.mr) {
        umbrella(k, [-0.85, 0, -0.72], STRIPES[0], 0.06, 0.3, 0.45);
        towel(k, [-0.72, 4e-3, -0.65], 0.15, [2864064, 16446694], 0.45);
        k.spot("umbrella", [-0.85, 0, -0.72]);
        k.spot("towel", [-0.72, 0.01, -0.65]);
        k.spot("tower", lifeguardTower(k, [0.38, 0, -1.08], 1.2, 0.26));
        for (const [x, z, r, sd] of [[-0.15, -1.18, 0.16, 1], [0.08, -1.25, 0.1, 2], [-0.32, -1.1, 0.08, 3]]) k.geo(rockGeo([r * 1.2, r * 0.8, r], sd, 1), "vc.matte", { p: [x, r * 0.35, z] });
        k.spot("rocks", [-0.15, 0, -1.18]);
        k.spot("tide", [0, 5e-3, -1.2]);
        k.spot("tideHigh", [0, 5e-3, -0.75]);
        k.spotList("tideLine", [-1, -0.5, 0, 0.5, 1].map((x) => [x, 5e-3, -1.2]));
        k.spot("sea", [0, 0, -2]);
        k.spotList("queue", [[1.75, 0, 0.9], [2.2, 0, 1.3], [2.65, 0, 1.7]]);
        k.root.userData.beach = { hideLitter };
        k.hemi(16774364, 10127978, 1);
        k.sun(16773328, 1.9, [0.45, 0.85, 0.35], { span: 3 });
        return;
      }
      k.backdrop("skyDome", { p: [0, 0, 0] }, { variant: "day" });
      const ground = k.terrain({ size: [76, 76], res: 64, palette: "sand", height: (x, z) => sandHeight(x, z, seed), seed: seed + 3 });
      k.floor(40, 30, [0, 13], { y: 0 });
      for (let i = 0; i < 5; i++) {
        const z1 = -1.5 - i * 1.6;
        const top = Math.min(0, (z1 - 1.6 + 2.85) * SLOPE);
        k.solid([40, 0.3, 1.6], [0, top - 0.15, z1 - 0.8]);
      }
      const gcol = ground?.geometry.getAttribute("color");
      const gpos = ground?.geometry.getAttribute("position");
      const base = gcol ? Float32Array.from(gcol.array) : null;
      const seabed = (level2) => {
        if (!gcol || !gpos || !base) return;
        for (let t = 0; t < gpos.count; t += 3) {
          const y = (gpos.getY(t) + gpos.getY(t + 1) + gpos.getY(t + 2)) / 3;
          const a = y - level2;
          let f = [1, 1, 1];
          if (a < -0.02) {
            const deep = smooth(0, 0.7, -a);
            f = [0.66 - 0.3 * deep, 0.7 - 0.15 * deep, 0.66 + 0.04 * deep];
          }
          for (let j = 0; j < 3; j++) {
            const i = (t + j) * 3;
            gcol.setXYZ(t + j, base[i] * f[0], base[i + 1] * f[1], base[i + 2] * f[2]);
          }
        }
        gcol.needsUpdate = true;
      };
      const NX = 153;
      const NR = 8;
      const dpos = new Float32Array(NX * NR * 3);
      const dcol = new Float32Array(NX * NR * 3);
      const didx = [];
      const wetC = new Color(9205075);
      const dampC = new Color(12757111);
      for (let i = 0; i < NX; i++)
        for (let j = 0; j < NR; j++) {
          const u = j / (NR - 1);
          const c = wetC.clone().lerp(dampC, smooth(0.05, 1, u)).multiplyScalar(0.96 + 0.07 * noise3(i * 0.31, j * 0.7, 0, seed + 9));
          dcol.set([c.r, c.g, c.b], (i * NR + j) * 3);
          if (i > 0 && j > 0) {
            const a = (i - 1) * NR + j - 1;
            const b = i * NR + j - 1;
            didx.push(a, a + 1, b + 1, a, b + 1, b);
          }
        }
      const dampG = new BufferGeometry();
      dampG.setAttribute("position", new BufferAttribute(dpos, 3));
      dampG.setAttribute("color", new BufferAttribute(dcol, 3));
      dampG.setIndex(didx);
      const damp = k.mesh("beach-damp-sand", dampG, "vc.matte");
      damp.castShadow = false;
      const layDamp = (lv) => {
        for (let i = 0; i < NX; i++) {
          const x = -38 + i * 0.5;
          const s0 = shoreZ(x, lv) - 0.4;
          const s1 = Math.min(edgeZ(x) + 0.3, Math.max(shoreZ(x, HIGH) + 0.3 + 0.25 * noise3(x * 0.45, 5, 0, seed), shoreZ(x, lv) + 1.3));
          for (let j = 0; j < NR; j++) {
            const u = j / (NR - 1);
            const z = s0 + (s1 - s0) * u + (j === NR - 1 ? 0.08 * Math.sin(x * 3.1) : 0);
            dpos.set([x, sandHeight(x, z, seed, false) + 0.018, z], (i * NR + j) * 3);
          }
        }
        dampG.getAttribute("position").needsUpdate = true;
        dampG.computeVertexNormals();
        dampG.computeBoundingSphere();
      };
      const water = waterSurface(new B(), { size: [90, 46], look: "water.sea", waves: 0.022, res: 72 });
      k.root.add(water);
      const farG = new PlaneGeometry(220, 120, 1, 1).rotateX(-Math.PI / 2);
      farG.deleteAttribute("uv");
      const far = k.mesh("beach-far-sea", paint(farG, () => 2789296), "vc.satin", { p: [0, 0, -100] });
      far.receiveShadow = false;
      const foam = k.mesh("beach-foam", paint(foamStrip(-0.55, 0.08, -38, 38, 0, seed), () => 16055291), "vc.satin");
      const lace = k.mesh("beach-foam-lace", paint(foamStrip(-0.3, 0, -38, 38, 0.4, seed), () => 14676978), "vc.satin");
      const breaker = k.mesh("beach-breaker", paint(foamStrip(-0.4, 0, -38, 38, 0.45, seed + 3), () => 15136501), "vc.satin");
      for (const m of [foam, lace, breaker]) {
        m.castShadow = false;
        m.receiveShadow = false;
      }
      let level = l0;
      let colouredAt = Number.NaN;
      const place = (lv, t) => {
        level = lv;
        water.position.set(0, lv, -23 + 0.5);
        far.position.y = lv - 0.03;
        const dz = lv / SLOPE;
        const swash = 0.35 * Math.sin(t * 0.8) + 0.12 * Math.sin(t * 1.7 + 1);
        foam.position.set(0, lv + 0.024, dz + swash);
        lace.position.set(0, lv + 0.026, dz + 0.35 * Math.sin(t * 0.8 - 0.9) - 0.8);
        breaker.position.set(0, lv + 0.03, dz - 3.2 + t * 0.12 % 1 * 1.6);
        if (!(Math.abs(lv - colouredAt) < 8e-3)) {
          seabed(lv);
          layDamp(lv);
          colouredAt = lv;
        }
      };
      place(level, 0);
      k.animate((t) => {
        animateWater(water, t);
        const lv = cycle > 0 ? tideLevel(tide0 + (0.5 - 0.5 * Math.cos(t / cycle * Math.PI * 2)) * (1 - tide0)) : level;
        place(lv, t);
      });
      k.root.userData.beach = {
        setTide: (v) => place(tideLevel(v), 0),
        level: () => level,
        shoreZ: (x, v) => shoreZ(x, v === void 0 ? level : tideLevel(v)),
        hideLitter
      };
      k.spot("tide", [WX, l0, shoreZ(WX, l0)]);
      k.spot("tideHigh", [WX, HIGH, shoreZ(WX, HIGH)]);
      const tl = [];
      for (let x = -10; x <= 10; x += 2) tl.push([x, l0, shoreZ(x, l0)]);
      k.spotList("tideLine", tl);
      k.spot("sea", [WX, l0, shoreZ(WX, l0) - 7]);
      const wrackZ = (x) => shoreZ(x, HIGH) + 0.3 + 0.3 * Math.sin(x * 0.7);
      const clump = (x, z, s) => {
        const p = surf(x, z, -6e-3);
        const ry = (k.rnd() - 0.5) * 0.7;
        for (const g of weedClump(s, k.rnd)) k.geo(g, "vc.matte", { p, r: [0, ry, 0] });
      };
      for (let x = -16; x < 16; x += 1 + k.rnd() * 0.9) {
        if (Math.abs(x - WX) < 1.4 || k.chance(0.2)) continue;
        clump(x, wrackZ(x) + (k.rnd() - 0.5) * 0.5, 0.8 + k.rnd() * 0.6);
      }
      for (const x of [-7, -3, 1.2, 4.4, 8]) clump(x, tlz(x) + 0.35, 1.1 + k.rnd() * 0.4);
      for (let i = 0; i < k.n(30); i++) {
        const x = (k.rnd() - 0.5) * 26;
        const z = wrackZ(x) + (k.rnd() - 0.7) * 2.4;
        if (Math.hypot(x - WX, z - WZ) < 1.1) continue;
        k.geo(shellGeo(i % 3, 0.05 + k.rnd() * 0.035, k.pick(shellCols)), "vc.satin", { p: surf(x, z), r: [0, k.rnd() * 6.28, 0] });
      }
      k.instances("starfish", [surf(3.1, shoreZ(3.1, HIGH) - 0.6)].map((p, i) => ({ p, ry: i * 2.3 })), { variant: "purple" });
      const logs = [
        [-5.6, 0.3, 1.9, 0.085, 0.6],
        [-1.9, -0.25, 1.3, 0.065, 0.9],
        [2.7, 2.6, 1.6, 0.075, 0.5],
        [7.2, -0.4, 2.2, 0.095, 0.7],
        [-9, 1.2, 1.4, 0.07, 0.8]
      ];
      logs.forEach(([x, ry, len, r, bury], i) => {
        const z = wrackZ(x) + 0.35;
        const p = at(x, z, -r * 0.35);
        for (const g of driftLog(len, r, bury, seed + i)) k.geo(g, "vc.matte", { p, r: [0, ry, (i % 2 ? 1 : -1) * 0.04] });
      });
      k.instances("crab", [{ p: surf(-2.6, shoreZ(-2.6, l0) + 1.2), ry: 0.6 }], { variant: "red" });
      {
        const print = disc(0.06, 8).scale(1, 1, 2.1);
        const dryC = new Color(14205331);
        const wetPC = new Color(10849896);
        const trail = (pt, n) => {
          for (let i = 0; i < n; i++) {
            const t = i / (n - 1);
            const [cx, cz] = pt(t);
            const [nx, nz] = pt(Math.min(1, t + 0.01));
            const yaw = Math.atan2(nx - cx, nz - cz);
            const side = i % 2 ? 1 : -1;
            const x = cx + Math.cos(yaw) * 0.1 * side;
            const z = cz - Math.sin(yaw) * 0.1 * side;
            if (z < shoreZ(x, l0) + 0.25) continue;
            const wet = z < shoreZ(x, HIGH) + 0.3;
            k.geo(paint(print.clone(), () => wet ? wetPC : dryC), "vc.matte", { p: [x, sandHeight(x, z, seed, false) + 0.026, z], r: [0, yaw, 0] });
          }
        };
        trail((t) => [-0.7 - 1.3 * t + 0.3 * Math.sin(t * 3), 0.4 - 6.2 * t], 34);
        trail((t) => [0.9 + 2.9 * t, -0.2 - 0.85 * t + 0.25 * Math.sin(t * 3.4)], 14);
      }
      k.geo(rippleGeo(7, 1.9, 0.16, 0.016, 15653288, 13612418), "vc.matte", { p: at(2, -1, 4e-3), r: [0, 0.35, 0] });
      k.geo(rippleGeo(5, 1.4, 0.14, 0.014, 15653288, 13612418), "vc.matte", { p: at(-2.6, 0.2, 4e-3), r: [0, -0.5, 0] });
      k.geo(rippleGeo(8, 2, 0.13, 0.012, 13217920, 10783846), "vc.matte", { p: [2.1, sandHeight(2.1, -2.9, seed, false) + 0.022, -2.9], r: [0, 0.12, 0] });
      for (const [x, z, r, sd] of [[-4.3, -2.3, 0.32, 11], [-3.7, -1.85, 0.18, 12], [-4.75, -2, 0.14, 13]]) k.geo(rockGeo([r * 1.3, r * 0.75, r], sd, 1), "vc.matte", { p: at(x, z, r * 0.2), r: [0, sd, 0] });
      {
        const c = at(-2.6, WZ - 1.3);
        const sc = k.b.at({ p: [c[0], c[1] - 5e-3, c[2]], r: [0, 0.4, 0] });
        const sandC = 13611130;
        sc.add(faceted(lathe([[0.42, 0], [0.36, 0.08], [0.3, 0.1], [0, 0.1]], 10, 0)), sandC);
        sc.add(faceted(cyl(0.16, 0.2, 8, 0.13)), sandC, { p: [0, 0.1, 0] });
        for (let i = 0; i < 6; i++) {
          const a = i / 6 * Math.PI * 2;
          sc.add(new BoxGeometry(0.04, 0.04, 0.04), sandC, { p: [Math.cos(a) * 0.12, 0.31, Math.sin(a) * 0.12], r: [0, -a, 0] });
        }
        for (const [x, z, hh] of [[0.26, 0.1, 0.14], [-0.22, 0.14, 0.11], [0.05, -0.27, 0.09]]) sc.add(faceted(cyl(0.07, hh, 7, 0.055)), sandC, { p: [x, 0.06, z] });
        sc.add(rod([0, 0.3, 0], [0, 0.48, 0], 4e-3), "wood.light");
        const fl = new BufferGeometry();
        fl.setAttribute("position", new BufferAttribute(new Float32Array([0, 0.48, 0, 0, 0.42, 0, 0.09, 0.45, 0]), 3));
        fl.computeVertexNormals();
        sc.add(fl, doubleSided(15222842));
      }
      const uA = at(4.6, -1.6);
      umbrella(k, uA, STRIPES[0], 0.08, 0.3);
      k.spot("umbrella", uA);
      towel(k, at(4.5, -1.45), 0.15, [2864064, 16446694]);
      k.spot("towel", at(4.5, -1.45, 0.02));
      deckChair(k, at(5.8, -1), 0.25, STRIPES[0]);
      coolBox(k, at(3.4, -0.3), 0.5, 2864064);
      k.asset("ball", { p: at(2.3, -2.1), ry: 0.4 }, { variant: "beach" });
      k.asset("sunglasses", { p: at(4.2, -1.85, 0.02), ry: 2.7 }, { variant: "wayfarer" });
      umbrella(k, at(-6.2, -0.4), STRIPES[1], -0.06, 1.1);
      towel(k, at(-6, -0.2), -0.35, [16171331, 15222842]);
      towel(k, at(-7, 0.1), -0.25, [3047352, 16446694]);
      deckChair(k, at(-5, 0.6), -0.3, STRIPES[1]);
      umbrella(k, at(11.5, -2.2), STRIPES[2], 0.05, 2);
      towel(k, at(11.4, -2.1), 0.4, [16747100, 16446694]);
      umbrella(k, at(-13.5, 1.5), STRIPES[3], 0.07, 0.5);
      deckChair(k, at(-12.6, 1.9), -0.5, STRIPES[3]);
      k.spotList("queue", [at(6, 0.6), at(6.7, 1.3), at(7.4, 2)]);
      k.instances("seagull", [{ p: at(5.2, -4.4), ry: 2.2 }]);
      k.spot("tower", lifeguardTower(k, at(9.6, 3.2), -0.35));
      k.solid([2.2, 2.2, 2], [9.6, 1.1, 3.2]);
      const rockSet = [
        [-11, -3.4, [1.5, 1, 1.2], 21],
        [-12.6, -5.6, [1.9, 1.3, 1.5], 22],
        [-9.8, -6.1, [1, 0.65, 0.85], 23],
        [-10.1, -4.3, [0.45, 0.3, 0.4], 24],
        [-12, -2.6, [0.5, 0.32, 0.42], 25],
        [-9.3, -5, [0.3, 0.2, 0.28], 26],
        [-13.8, -4.2, [0.9, 0.7, 0.8], 27]
      ];
      for (const [x, z, r, sd] of rockSet) k.geo(rockGeo(r, sd, r[0] > 0.8 ? 2 : 1), "vc.matte", { p: at(x, z, r[1] * 0.15), r: [0, sd * 1.7, 0] });
      k.spot("rocks", at(-10, -4.6));
      for (let i = 0; i < 18; i++) {
        const t = i / 17;
        const x = -4.2 + t * 1 + Math.sin(t * 2) * 0.1;
        const z = 2.4 + t * 5.4;
        k.geo(rbox(1.3, 0.04, 0.26, 8e-3), i % 3 ? "wood.light" : "wood.mid", { p: [x, h(x, z) + 0.06, z], r: [0, 0.18, 0] });
      }
      k.asset("signboard", { p: at(-2.9, 2.4), ry: -0.25 }, { variant: "aFrame", params: { text: "KEEP IT CLEAN" } });
      [16037552, 11066848, 16310156, 12575416, 13222895].forEach((wall, i) => {
        const x = -9 + i * 2.6;
        const z = 9.6 + Math.abs(i - 2) * 0.35;
        beachHut(k, at(x, z, -0.25), (i - 2) * 0.05, wall);
      });
      k.solid([13, 3, 2.6], [-3.8, h(-3.8, 9.6) + 1.2, 10]);
      const palmSpots = [[-8.2, 3.8, 1.1, 0.1], [-10.5, 5.2, 1.3, -0.08], [6.6, 7.4, 1.2, 0.08], [11.8, 4.4, 1, -0.12], [14.6, 7.8, 1.25, 0.05], [1.2, 12.5, 1.3, 0]];
      k.instances("tree", palmSpots.map(([x, z, s, lean]) => ({ p: at(x, z, -0.1), ry: k.rnd() * 6.28, rx: lean, s })), { variant: "palm" });
      farPalm(k, at(-17.5, 5.5, -0.1), 1.2, 0.4);
      farPalm(k, at(17.5, 1.5, -0.1), 1.1, 2.6);
      const land = (p, r, sd) => {
        const g = blob(r, { seed: sd, amp: 0.22, detail: 2, squash: 0.15 });
        const sandC = new Color(14271631);
        const rockC = new Color(9076848);
        const greenC = new Color(5212746).lerp(new Color(10205096), 0.35);
        k.bgGeo(paint(g, (_x, y) => y < r[1] * 0.12 ? sandC : y < r[1] * 0.3 ? rockC : greenC, true), "vc.flat", { p });
      };
      land([-62, -0.6, -48], [26, 11, 18], 3);
      land([-48, -0.6, -78], [16, 7, 10], 4);
      land([66, -0.6, -60], [30, 15, 20], 5);
      land([12, -0.6, -82], [8, 3.5, 5], 6);
      farPalm(k, [10, 2.2, -82], 1.6, 0.3);
      farPalm(k, [13.5, 2, -81], 1.4, 2);
      land([0, -1.5, 75], [70, 10, 14], 7);
      sailboat(k, [-18, -0.25, -46], 0.6, 1, 16447214);
      sailboat(k, [24, -0.25, -58], -0.4, 1.2, 16747100);
      sailboat(k, [-4, -0.25, -70], 1.8, 1.1, 16447214);
      k.env({ sky: 6271210, horizon: 13625845, ground: 15258788, background: 13625845, fog: { color: 14085364, near: 45, far: 170 }, ibl: 0.8 });
      k.hemi(14676479, 14862486, 1.2);
      k.sun(16773590, 2.6, [0.45, 0.8, 0.5], { span: 18 });
    }
  }
};
export {
  beach
};
