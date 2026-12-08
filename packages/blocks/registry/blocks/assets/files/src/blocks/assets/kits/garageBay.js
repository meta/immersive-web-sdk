/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BoxGeometry, CylinderGeometry } from "@iwsdk/core";
import { anchorPosition } from "../asset.js";
import { lathe, rbox } from "../core.js";
import { cyl, sweep, torus } from "../geo.js";
import { tileFloor } from "../kit-ctx.js";
import { colorMat } from "../look.js";
import { labelPlate } from "../parts/controls.js";
function at(base, ry, l) {
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  return [base[0] + l[0] * c + l[2] * s, base[1] + l[1], base[2] - l[0] * s + l[2] * c];
}
function part(k, g, look, base, ry, l) {
  k.geo(g, look, { p: at(base, ry, l), r: [0, ry, 0] });
}
function tyre(k, p, o = {}) {
  const r = o.r ?? 0.32;
  const hw = (o.w ?? 0.2) / 2;
  const seg = o.seg ?? 18;
  const pts = [
    [r * 0.6, -hw * 0.9],
    [r * 0.88, -hw],
    [r * 0.98, -hw * 0.8],
    [r, -hw * 0.35],
    [r, hw * 0.35],
    [r * 0.98, hw * 0.8],
    [r * 0.88, hw],
    [r * 0.6, hw * 0.9]
  ];
  const g = lathe(pts, seg, 35);
  const ry = o.ry ?? 0;
  if (!o.flat) {
    g.rotateZ(Math.PI / 2);
    g.rotateY(ry);
  } else g.rotateY(ry);
  k.geo(g, "rubber.black", { p });
  if (o.rim !== false) {
    const rim = new CylinderGeometry(r * 0.6, r * 0.6, hw * 1.2, seg);
    if (!o.flat) {
      rim.rotateZ(Math.PI / 2);
      rim.rotateY(ry);
    }
    k.geo(rim, o.rim ?? "metal.steel", { p });
  }
}
function toolChest(k, base, ry, body = 13115434) {
  const W = 1.05;
  const D = 0.5;
  part(k, rbox(W, 0.86, D, 0.02), body, base, ry, [0, 0.55, 0]);
  part(k, rbox(W - 0.02, 0.4, D - 0.04, 0.02), body, base, ry, [0, 1.19, -0.01]);
  part(k, rbox(W + 0.02, 0.035, D + 0.02, 0.012), "rubber.black", base, ry, [0, 1, 0]);
  part(k, rbox(W, 0.03, D - 0.02, 0.01), "metal.dark", base, ry, [0, 1.405, -0.01]);
  const rows = [0.16, 0.12, 0.12, 0.1, 0.1, 0.08];
  let y = 0.17;
  for (const h of rows) {
    part(k, new BoxGeometry(W - 0.06, 8e-3, 0.01), "metal.dark", base, ry, [0, y, D / 2 + 2e-3]);
    part(k, rbox(W * 0.7, 0.018, 0.022, 6e-3), "metal.chrome", base, ry, [0, y + h - 0.035, D / 2 + 0.012]);
    y += h;
  }
  for (const yy of [1.06, 1.16, 1.26]) {
    part(k, new BoxGeometry(W - 0.08, 8e-3, 0.01), "metal.dark", base, ry, [0, yy, D / 2 - 0.016]);
    part(k, rbox(W * 0.36, 0.016, 0.02, 6e-3), "metal.chrome", base, ry, [0, yy + 0.05, D / 2 - 5e-3]);
  }
  part(k, rbox(0.03, 0.03, 0.4, 0.01), "metal.chrome", base, ry, [W / 2 + 0.06, 0.85, 0]);
  for (const sz of [-1, 1]) part(k, rbox(0.06, 0.03, 0.03, 8e-3), "metal.chrome", base, ry, [W / 2 + 0.03, 0.85, sz * 0.19]);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) part(k, cyl(0.05, 0.04, 10).rotateZ(Math.PI / 2).translate(0, 0.05, 0), "rubber.black", base, ry, [sx * (W / 2 - 0.08), 0, sz * (D / 2 - 0.08)]);
}
function drum(k, p, look) {
  const r = 0.29;
  k.geo(cyl(r, 0.88, 18), look, { p });
  for (const y of [0.03, 0.3, 0.58, 0.86]) k.geo(torus(r, 0.012, 4, 18).rotateX(Math.PI / 2), look, { p: [p[0], p[1] + y, p[2]] });
  k.geo(cyl(0.035, 0.02, 8), "metal.steel", { p: [p[0] + 0.15, p[1] + 0.88, p[2] + 0.05] });
  k.geo(cyl(0.025, 0.02, 8), "metal.steel", { p: [p[0] - 0.16, p[1] + 0.88, p[2] - 0.04] });
}
function cone(k, p, ry = 0) {
  k.geo(rbox(0.36, 0.035, 0.36, 0.01), "rubber.black", { p: [p[0], p[1] + 0.018, p[2]], r: [0, ry, 0] });
  k.geo(lathe([[0.13, 0.035], [0.035, 0.68], [0, 0.7]], 14, 40), 16738836, { p });
  k.geo(lathe([[0.097, 0.3], [0.074, 0.42]], 14, 40), "paint.white", { p: [p[0], p[1] + 2e-3, p[2]] });
}
function hoseReel(k, base, ry, hoseLook = 15909424) {
  const disc = () => cyl(0.2, 0.012, 22).rotateX(Math.PI / 2);
  part(k, rbox(0.42, 0.42, 0.03, 0.01), "metal.dark", base, ry, [0, 0, 0.015]);
  part(k, disc(), 13707808, base, ry, [0, 0, 0.05]);
  part(k, disc(), 13707808, base, ry, [0, 0, 0.21]);
  for (let i = 0; i < 4; i++) part(k, torus(0.1 + i * 0.022, 0.013, 5, 22), hoseLook, base, ry, [0, 0, 0.09 + i % 2 * 0.05]);
  for (let i = 0; i < 3; i++) part(k, torus(0.12 + i * 0.022, 0.013, 5, 22), hoseLook, base, ry, [0, 0, 0.12 + i % 2 * 0.05]);
  const fl = [base[0], 0, base[2]];
  const s = at(base, ry, [0.15, -0.12, 0.14]);
  const f1 = at(fl, ry, [0.3, 0.03, 0.7]);
  const f2 = at(fl, ry, [0.75, 0.03, 1.05]);
  const f3 = at(fl, ry, [0.45, 0.03, 1.4]);
  const f4 = at(fl, ry, [0.1, 0.03, 1.1]);
  const mid = at(fl, ry, [0.25, 0.6, 0.35]);
  k.geo(sweep([s, mid, f1, f2, f3, f4], 0.012, { seg: 48, radial: 6 }), hoseLook);
  k.geo(rbox(0.03, 0.03, 0.09, 8e-3), "metal.brass", { p: f4, r: [0, ry + 0.8, 0] });
  return f4;
}
function tyreRack(k, base, ry, len, tiers) {
  const D = 0.55;
  const tops = [];
  const legs = Math.max(2, Math.round(len / 1) + 1);
  const hgt = 0.62 * tiers + 0.15;
  for (let i = 0; i < legs; i++) {
    const x = -len / 2 + i / (legs - 1) * len;
    for (const z of [0.04, D - 0.04]) part(k, new BoxGeometry(0.05, hgt, 0.05), 3108789, base, ry, [x, hgt / 2, z]);
  }
  for (let t = 0; t < tiers; t++) {
    const y = 0.12 + t * 0.62;
    for (const z of [0.12, D - 0.12]) part(k, new BoxGeometry(len, 0.05, 0.05), 15763996, base, ry, [0, y, z]);
    const n = Math.floor(len / 0.24);
    for (let j = 0; j < n; j++) {
      const x = -len / 2 + 0.14 + j * ((len - 0.28) / Math.max(1, n - 1));
      if (k.rnd() < 0.12) continue;
      const r = 0.27 + j % 3 * 0.012;
      tyre(k, at(base, ry, [x, y + r - 0.01, D / 2]), { r, w: 0.2, ry, rim: t === 0 && j % 2 ? "metal.chrome" : false });
      if (t === tiers - 1) tops.push(at(base, ry, [x, y + 2 * r, D / 2]));
    }
  }
  return tops;
}
function sign(k, p, ry, w, h, text, bg, fg) {
  labelPlate(k.b.at({ p, r: [0, ry, 0] }), { w, h, text, bg, fg, plate: "metal.dark", border: true, t: 0.012 });
}
function batten(k, p, len) {
  k.bgGeo(new BoxGeometry(0.18, 0.06, len), "metal.dark", { p });
  k.bgGeo(new BoxGeometry(0.14, 0.02, len - 0.04), colorMat(16054527, "glow"), { p: [p[0], p[1] - 0.035, p[2]] });
  for (const s of [-1, 1]) k.bgGeo(new CylinderGeometry(4e-3, 4e-3, 0.6, 4), "metal.dark", { p: [p[0], p[1] + 0.32, p[2] + s * len * 0.4] });
}
function extinguisher(k, p) {
  k.geo(cyl(0.08, 0.42, 14), 13115434, { p: [p[0], p[1] + 0.55, p[2]] });
  k.geo(lathe([[0.08, 0], [0.06, 0.05], [0.025, 0.07], [0.025, 0.1], [0, 0.1]], 14, 40), 13115434, { p: [p[0], p[1] + 0.97, p[2]] });
  k.geo(rbox(0.05, 0.05, 0.12, 0.01), "metal.dark", { p: [p[0], p[1] + 1.09, p[2]] });
  k.geo(rbox(0.03, 0.1, 0.16, 0.01), "metal.dark", { p: [p[0] - 0.09, p[1] + 0.9, p[2]] });
  k.geo(sweep([[p[0] + 0.02, p[1] + 1.08, p[2] + 0.05], [p[0] + 0.07, p[1] + 0.95, p[2] + 0.08], [p[0] + 0.085, p[1] + 0.65, p[2] + 0.04]], 0.01, { seg: 10, radial: 5 }), "rubber.black");
  k.geo(new BoxGeometry(4e-3, 0.16, 0.12), "paint.white", { p: [p[0] + 0.08, p[1] + 0.72, p[2]] });
}
function till(k, base, ry) {
  part(k, rbox(0.34, 0.1, 0.3, 0.02), "paint.dark", base, ry, [0, 0.05, 0]);
  part(k, rbox(0.3, 0.05, 0.14, 0.01), "metal.dark", base, ry, [0, 0.12, 0.06]);
  part(k, rbox(0.22, 0.14, 0.03, 0.01), "paint.dark", base, ry, [0, 0.2, -0.1]);
  part(k, new BoxGeometry(0.18, 0.09, 5e-3), colorMat(8188592, "glow"), base, ry, [0, 0.2, -0.083]);
}
function officeDoor(k, base, ry) {
  part(k, rbox(1.14, 2.22, 0.08, 0.01), "metal.dark", base, ry, [0, 1.11, 0]);
  part(k, rbox(0.98, 2.1, 0.05, 0.01), 7307146, base, ry, [0, 1.05, 0.03]);
  part(k, new BoxGeometry(0.3, 0.5, 0.01), colorMat(16771524, "glow"), base, ry, [0, 1.55, 0.058]);
  part(k, rbox(0.14, 0.025, 0.025, 8e-3), "metal.chrome", base, ry, [-0.36, 1.02, 0.08]);
  part(k, rbox(0.98, 0.25, 6e-3, 4e-3), "metal.steel", base, ry, [0, 0.15, 0.058]);
}
function balancer(k, base, ry, seg = 22) {
  part(k, rbox(0.7, 0.85, 0.55, 0.03), 3108789, base, ry, [0, 0.425, 0]);
  part(k, rbox(0.72, 0.04, 0.57, 0.01), "metal.dark", base, ry, [0, 0.87, 0]);
  k.geo(rbox(0.36, 0.22, 0.05, 0.02), "paint.dark", { p: at(base, ry, [0, 1.05, -0.22]), r: [-0.3, ry, 0] });
  k.geo(new BoxGeometry(0.3, 0.14, 0.01), colorMat(8188592, "glow"), { p: at(base, ry, [0, 1.05, -0.19]), r: [-0.3, ry, 0] });
  part(k, cyl(0.025, 0.35, 12).rotateZ(-Math.PI / 2), "metal.chrome", base, ry, [0.35, 0.65, 0.05]);
  const hub = at(base, ry, [0.62, 0.65, 0.05]);
  tyre(k, hub, { r: 0.32, w: 0.21, ry, rim: "metal.chrome", seg });
  part(k, rbox(0.45, 0.04, 0.3, 0.01), "metal.dark", base, ry, [0.62, 0.3, 0.05]);
  return hub;
}
function partsTrolley(k, tb, ry) {
  part(k, rbox(0.75, 0.03, 0.45, 0.01), "metal.dark", tb, ry, [0, 0.82, 0]);
  part(k, rbox(0.75, 0.03, 0.45, 0.01), "metal.dark", tb, ry, [0, 0.35, 0]);
  for (const [x, z] of [[-0.35, -0.2], [0.35, -0.2], [-0.35, 0.2], [0.35, 0.2]]) {
    part(k, new BoxGeometry(0.025, 0.8, 0.025), 13115434, tb, ry, [x, 0.46, z]);
    part(k, cyl(0.04, 0.04, 8).rotateZ(Math.PI / 2).translate(0, 0.04, 0), "rubber.black", tb, ry, [x, 0, z]);
  }
  part(k, rbox(0.3, 0.12, 0.2, 0.01), 13115434, tb, ry, [-0.15, 0.9, 0.02]);
  part(k, cyl(0.06, 0.2, 12), 3108789, tb, ry, [0.2, 0.84, 0.05]);
  part(k, rbox(0.26, 0.08, 0.2, 0.01), "metal.steel", tb, ry, [0.12, 0.4, 0]);
}
function hoseCoil(k, p, ry, look = 15909424) {
  for (let i = 0; i < 5; i++) k.geo(torus(0.2 + i % 3 * 0.018, 0.013, 5, 24).rotateX(Math.PI / 2), look, { p: [p[0] + i % 2 * 0.012, p[1] + 0.014 + i * 0.022, p[2]] });
  const e = at(p, ry, [0.55, 0.02, 0.35]);
  k.geo(sweep([at(p, ry, [0.2, 0.1, 0]), at(p, ry, [0.32, 0.03, 0.12]), at(p, ry, [0.45, 0.02, 0.3]), e], 0.013, { seg: 16, radial: 6 }), look);
  k.geo(rbox(0.03, 0.03, 0.09, 8e-3), "metal.brass", { p: e, r: [0, ry + 0.8, 0] });
  return e;
}
function creeper(k, base, ry) {
  part(k, rbox(0.46, 0.035, 1, 0.015), 13115434, base, ry, [0, 0.1, 0]);
  part(k, rbox(0.3, 0.05, 0.2, 0.02), "rubber.black", base, ry, [0, 0.14, -0.36]);
  for (const sz of [-0.42, 0, 0.42]) {
    part(k, rbox(0.5, 0.025, 0.04, 8e-3), "metal.dark", base, ry, [0, 0.07, sz]);
    for (const sx of [-0.2, 0.2]) part(k, cyl(0.035, 0.05, 8), "rubber.black", base, ry, [sx, 0.02, sz]);
  }
}
function v3(v, fb) {
  return v ? [v.x, v.y, v.z] : fb;
}
const garageBay = {
  garageBay: {
    desc: "Auto repair garage bay: car up on a red two-post lift under LED battens, half-open roller door onto a sunny forecourt, tyre rack, red tool chest, steel workbench and pegboard, oil drums on a spill pallet, air-hose reel, cones, reception counter and workshop signs (params.mode: service / wash / pit)",
    tags: ["garage", "mechanic", "car", "repair", "workshop", "tyre", "tire", "lift", "pit stop", "pit lane", "car wash", "racing", "auto", "indoor"],
    theme: "casual",
    size: [8, 10],
    params: {
      mode: "'service' (default: car raised on the two-post lift, hood open), 'wash' (car on the floor under a brush gantry, wet floor, buckets and sponge) or 'pit' (race car in a painted pit box, wheel guns, jack, tyre stacks, pit lane outside)",
      carColor: "car body colour (hex number), default blue (red race car in pit mode)"
    },
    spots: {
      player: "standing in front of the car, facing the engine bay / nose",
      work: "engine bay under the open hood (service) or the car nose (wash / pit)",
      customer: "customer at the reception counter on the right wall",
      queue: "customers waiting by the counter along the front wall",
      ui: "wall space left of the roller door, eye height (visible past the car)",
      car: "car centre on the floor (feet point under the car)",
      wheels: "wheel hub centres FL, FR, RL, RR (list)",
      lift: "lift control box on the right post (service), gantry controls (wash), front jack point (pit)",
      tools: "top of the red tool chest (1.42 m) on the left",
      bench: "workbench top on the left wall (0.9 m)",
      tyres: "tyre pick points on the floor stacks and the rack (list)",
      hose: "air-hose chuck on the floor (wash: pressure-washer lance)",
      door: "roller door opening on the floor (where cars drive in)",
      counter: "reception counter top (till)",
      drums: "top of the oil drums on the yellow spill pallet (right, back)",
      balancer: "wheel balancer shaft at the front left (tyre service)"
    },
    build(k) {
      const mode = String(k.param("mode", "service"));
      const carColor = Number(k.param("carColor", mode === "pit" ? 14165550 : 3108277));
      if (k.mr) {
        buildMr(k, mode);
        return;
      }
      const { w, d } = k;
      const H = 4.7;
      const back = -d / 2;
      const front = d / 2;
      const L = -w / 2;
      const R = w / 2;
      const doorW = 3.4;
      const doorH = 3.3;
      const doorOpen = 3.12;
      const stripe = 15909424;
      const floorGeo = tileFloor(w, d, { tile: 1.2, colors: [9277590, 8817296, 9672347, 9014417], grout: 6053732, gap: 6e-3, seed: k.seed });
      k.flatGround("vc.satin", w, d, floorGeo);
      k.floor(w + 6, d + 10, [0, -5]);
      k.ceiling(H);
      const wallLow = 4016981;
      const wallHigh = 14210510;
      const groove = 12170669;
      const dado = 1.25;
      const t = 0.2;
      const wall = (sx, sz, p) => {
        k.bgGeo(new BoxGeometry(sx, dado, sz), wallLow, { p: [p[0], dado / 2, p[1]] });
        k.bgGeo(new BoxGeometry(sx, H - dado, sz), wallHigh, { p: [p[0], dado + (H - dado) / 2, p[1]] });
        k.solid([sx, H, sz], [p[0], H / 2, p[1]]);
      };
      wall(t, d, [L - t / 2, 0]);
      wall(t, d, [R + t / 2, 0]);
      wall(w + 2 * t, t, [0, front + t / 2]);
      const sideW = (w - doorW) / 2;
      wall(sideW + t, t, [L - t + (sideW + t) / 2, back - t / 2]);
      wall(sideW + t, t, [R + t - (sideW + t) / 2, back - t / 2]);
      k.bgGeo(new BoxGeometry(doorW, H - doorH, t), wallHigh, { p: [0, doorH + (H - doorH) / 2, back - t / 2] });
      for (let y = dado + 0.2; y < H - 0.1; y += 0.2) {
        k.bgGeo(new BoxGeometry(4e-3, 0.012, d), groove, { p: [L + 2e-3, y, 0] });
        k.bgGeo(new BoxGeometry(4e-3, 0.012, d), groove, { p: [R - 2e-3, y, 0] });
        k.bgGeo(new BoxGeometry(w, 0.012, 4e-3), groove, { p: [0, y, front - 2e-3] });
        if (y > doorH) k.bgGeo(new BoxGeometry(w, 0.012, 4e-3), groove, { p: [0, y, back + 2e-3] });
        else for (const s of [-1, 1]) k.bgGeo(new BoxGeometry(sideW, 0.012, 4e-3), groove, { p: [s * (w / 2 - sideW / 2), y, back + 2e-3] });
      }
      k.bgGeo(new BoxGeometry(0.01, 0.07, d), stripe, { p: [L + 6e-3, dado + 0.02, 0] });
      k.bgGeo(new BoxGeometry(0.01, 0.07, d), stripe, { p: [R - 6e-3, dado + 0.02, 0] });
      k.bgGeo(new BoxGeometry(w, 0.07, 0.01), stripe, { p: [0, dado + 0.02, front - 6e-3] });
      for (const s of [-1, 1]) k.bgGeo(new BoxGeometry(sideW, 0.07, 0.01), stripe, { p: [s * (w / 2 - sideW / 2), dado + 0.02, back + 6e-3] });
      k.bgGeo(new BoxGeometry(w + 2 * t, 0.12, d + 2 * t), 10133670, { p: [0, H + 0.06, 0] });
      for (let z = back + 1; z < front - 1.2; z += 2) {
        k.bgGeo(new BoxGeometry(w, 0.3, 0.012), 5858155, { p: [0, H - 0.15, z] });
        k.bgGeo(new BoxGeometry(w, 0.015, 0.16), 5858155, { p: [0, H - 0.3, z] });
      }
      for (const x of [-1.9, 1.9]) for (let z = back + 1.6; z < front - 1.5; z += 2.4) batten(k, [x, H - 0.9, z], 1.5);
      for (let y = doorOpen; y < doorH; y += 0.1) {
        k.bgGeo(new BoxGeometry(doorW + 0.1, 0.085, 0.03), 12107460, { p: [0, y + 0.05, back - 0.06] });
        k.bgGeo(new BoxGeometry(doorW + 0.1, 0.014, 0.04), 9212826, { p: [0, y + 4e-3, back - 0.06] });
      }
      k.geo(rbox(doorW + 0.1, 0.07, 0.07, 0.01), "metal.dark", { p: [0, doorOpen - 0.02, back - 0.06] });
      for (const sx of [-1, 1]) k.geo(rbox(0.12, doorH, 0.12, 0.01), "metal.steel", { p: [sx * (doorW / 2 + 0.06), doorH / 2, back + 0.02] });
      k.geo(rbox(doorW + 0.5, 0.5, 0.5, 0.04), 9212826, { p: [0, doorH + 0.3, back + 0.2] });
      k.geo(rbox(0.22, 0.3, 0.2, 0.02), "paint.dark", { p: [doorW / 2 + 0.45, doorH + 0.25, back + 0.15] });
      for (let i = 0; i < 17; i++) k.geo(new BoxGeometry(0.2, 6e-3, 0.18), i % 2 ? "paint.dark" : stripe, { p: [-doorW / 2 + 0.1 + i * 0.2, 3e-3, back + 0.12] });
      k.geo(new BoxGeometry(doorW, 8e-3, 0.14), "metal.dark", { p: [0, 4e-3, back + 0.34] });
      for (let i = 0; i < 34; i++) k.geo(new BoxGeometry(0.015, 0.01, 0.12), "metal.steel", { p: [-doorW / 2 + 0.05 + i * 0.1, 6e-3, back + 0.34] });
      k.bgGeo(new BoxGeometry(40, 0.04, 26), mode === "pit" ? 4869458 : 5593180, { p: [0, -0.02, back - 13.1] });
      k.bgGeo(new BoxGeometry(80, 0.03, 80), 7305818, { p: [0, -0.07, 0] });
      if (mode === "pit") {
        k.bgGeo(new BoxGeometry(40, 6e-3, 0.12), "paint.white", { p: [0, 3e-3, back - 6] });
        k.bgGeo(new BoxGeometry(40, 6e-3, 0.12), stripe, { p: [0, 3e-3, back - 2] });
        k.bgGeo(new BoxGeometry(40, 1, 0.4), 15263976, { p: [0, 0.5, back - 9] });
        for (let x = -18; x <= 18; x += 3) k.bgGeo(new BoxGeometry(0.08, 3, 0.08), "metal.steel", { p: [x, 2.5, back - 9] });
        k.bgGeo(new BoxGeometry(40, 0.04, 0.04), "metal.steel", { p: [0, 4, back - 9] });
        k.bgGeo(new BoxGeometry(40, 0.3, 0.02), 14165550, { p: [0, 0.85, back - 8.79] });
      } else {
        for (let x = -11.7; x <= 12; x += 2.6) k.bgGeo(new BoxGeometry(0.1, 6e-3, 4.5), "paint.white", { p: [x, 3e-3, back - 8.5] });
        k.bgGeo(new BoxGeometry(40, 0.15, 0.3), 12104874, { p: [0, 0.07, back - 12.2] });
        k.bgGeo(new BoxGeometry(40, 2.2, 0.3), 11101002, { p: [0, 1.1, back - 15] });
        for (let x = -18; x <= 18; x += 4) k.bgGeo(new BoxGeometry(0.45, 2.4, 0.45), 9851965, { p: [x, 1.2, back - 15] });
      }
      k.backdrop("skyDome", { p: [0, 0, 0] }, { variant: "day" });
      k.backdrop("horizonRing", { p: [0, 0, 0] }, { variant: "city" });
      const liftZ = back + 2.95;
      let work = [0, 1.1, 0.8];
      let wheels = [];
      let liftSpot = [1.53, 1.39, liftZ + 0.25];
      const wheelSpots = (car, names, fb) => {
        if (!car) return [fb];
        car.updateMatrixWorld(true);
        return names.map((n) => v3(anchorPosition(car, n), fb));
      };
      const carWheels = ["wheelFL", "wheelFR", "wheelRL", "wheelRR"];
      if (mode === "service") {
        const raise = 0.5;
        const carY = raise * 1.8 + 0.1;
        k.asset("carLift", { p: [0, 0, liftZ] }, { variant: "twoPost", state: { lift: raise } });
        const car = k.asset("car", { p: [0, carY, liftZ] }, { variant: "sedan", color: carColor, state: { hood: 0.45 }, params: { wheels: "alloy" } });
        wheels = wheelSpots(car, carWheels, [0, 0.8, liftZ]);
        const hood = car ? anchorPosition(car, "hood") : null;
        if (hood) {
          const ha = 0.45;
          const hl = 0.42;
          const hp = [hood.x, hood.y + hl * Math.sin(ha) - 0.05 * Math.cos(ha), hood.z + hl * Math.cos(ha) + 0.05 * Math.sin(ha)];
          k.geo(rbox(0.9, 0.035, 0.05, 0.01), "metal.dark", { p: hp, r: [-ha, 0, 0] });
          k.geo(new BoxGeometry(0.84, 0.012, 0.03), colorMat(16054527, "glow"), { p: [hp[0], hp[1] - 0.02, hp[2]], r: [-ha, 0, 0] });
        }
        work = [0, carY + 0.1, liftZ + 1.55];
        k.geo(rbox(0.5, 0.12, 0.45, 0.03), "metal.dark", { p: [0, carY + 0.16, liftZ + 1.55] });
        k.geo(sweep([[0.25, carY + 0.2, liftZ + 1.4], [0.3, carY + 0.17, liftZ + 0.6], [0.3, carY + 0.17, liftZ - 0.8], [0.35, carY + 0.17, liftZ - 1.9]], 0.03, { seg: 16, radial: 8 }), "metal.steel");
        k.geo(cyl(0.1, 0.55, 12).rotateX(Math.PI / 2), "metal.steel", { p: [0.32, carY + 0.17, liftZ - 1.1] });
        k.geo(rbox(0.32, 0.1, 1.6, 0.03), "metal.dark", { p: [0, carY + 0.2, liftZ + 0.3] });
        k.geo(new CylinderGeometry(4e-3, 4e-3, 0.32, 4), "rubber.black", { p: [-0.32, carY - 0.02, liftZ + 1.3] });
        k.geo(cyl(0.03, 0.3, 10), colorMat(16054527, "glow"), { p: [-0.32, carY - 0.5, liftZ + 1.3] });
        k.geo(cyl(0.022, 0.12, 8), 15763996, { p: [-0.32, carY - 0.6, liftZ + 1.3] });
        k.geo(lathe([[0, 0], [0.3, 0], [0.36, 0.16], [0.385, 0.17], [0.385, 0.19], [0.34, 0.19], [0.28, 0.03], [0, 0.03]], 22, 40), stripe, { p: [0, 0, liftZ + 1.55] });
        k.geo(new CylinderGeometry(0.25, 0.25, 5e-3, 20), colorMat(4860946, "gloss"), { p: [0, 0.11, liftZ + 1.55] });
        k.geo(lathe([[0.02, 0], [0.09, 0], [0.04, 0.12], [0.012, 0.32], [0.012, 0.36], [0, 0.36]], 12, 40), stripe, { p: [0.2, 0.17, liftZ + 1.55] });
        k.asset("carLift", { p: [-1.75, 0, liftZ + 2.2], ry: Math.PI / 2 + 0.25 }, { variant: "trolleyJack" });
        k.geo(rbox(0.5, 0.04, 1, 0.02), 2830133, { p: [0.75, 0.1, liftZ - 0.6], r: [0, 0.2, 0] });
        for (const [dx, dz] of [[-0.2, -0.42], [0.2, -0.42], [-0.2, 0.42], [0.2, 0.42]]) k.geo(cyl(0.035, 0.05, 8), "rubber.black", { p: [0.75 + dx, 0.02, liftZ - 0.6 + dz] });
        tyre(k, [-1.9, 0.33, liftZ + 0.45], { r: 0.32, w: 0.21, ry: 0.3, rim: "metal.chrome" });
      } else if (mode === "wash") {
        k.asset("washStation", { p: [0, 0, liftZ - 0.6] }, { variant: "brush", state: { on: true } });
        const car = k.asset("car", { p: [0, 0, liftZ + 0.3] }, { variant: "sedan", color: carColor, state: { dirt: 0.8 } });
        wheels = wheelSpots(car, carWheels, [0, 0.33, liftZ]);
        work = [0, 0.95, liftZ + 0.3 + 2.15];
        liftSpot = [doorW / 2 - 0.2, 1.3, liftZ - 0.6];
        for (let i = 0; i < 9; i++) {
          const r = k.range(0.3, 0.8);
          k.geo(new CylinderGeometry(r, r, 4e-3, 18), colorMat(7109254, "water"), { p: [k.range(-2, 2), 4e-3, liftZ + k.range(-2.6, 2.6)], s: [1, 1, k.range(0.6, 1.4)] });
        }
        k.instances("bucket", [{ p: [1.7, 0, liftZ + 2.4], ry: 0.4 }, { p: [-1.6, 0, liftZ + 2.6], ry: 1.2 }], { variant: "plastic", state: { fill: 0.7 } });
        k.asset("sponge", { p: [1.72, 0.41, liftZ + 2.4], ry: 0.3 }, { variant: "carWash" });
      } else {
        const car = k.asset("raceCar", { p: [0, 0, liftZ + 0.2] }, { color: carColor });
        wheels = wheelSpots(car, ["wheel0", "wheel1", "wheel2", "wheel3"], [0, 0.33, liftZ]);
        if (car) liftSpot = v3(anchorPosition(car, "jackFront"), [0, 0.2, liftZ + 2.6]);
        work = [0, 0.5, liftZ + 0.2 + 2.3];
        for (const [sx, sz, lx, lz] of [[-1.6, 0, 0.1, 5.8], [1.6, 0, 0.1, 5.8], [0, -2.9, 3.3, 0.1], [0, 2.9, 3.3, 0.1]]) k.geo(new BoxGeometry(lx, 6e-3, lz), stripe, { p: [sx, 3e-3, liftZ + 0.2 + sz] });
        wheels.forEach((wp, i) => k.asset("wheelGun", { p: [wp[0] + (wp[0] > 0 ? 0.55 : -0.55), 0, wp[2] + 0.2], ry: wp[0] > 0 ? -Math.PI / 2 : Math.PI / 2 }, { variant: "pitStop", seed: i }));
        k.asset("carLift", { p: [0, 0, liftZ + 3.1], ry: Math.PI }, { variant: "trolleyJack" });
        k.asset("checkpointFlag", { p: [-2.6, 0, back + 0.8] }, { variant: "checkered" });
        for (const [x, z] of [[2.45, liftZ + 0.1], [2.45, liftZ + 0.85], [-2.45, liftZ + 0.6]]) for (let i = 0; i < 4; i++) tyre(k, [x, 0.1 + i * 0.205, z], { r: 0.33, w: 0.2, flat: true, rim: i === 3 ? 14165550 : false });
      }
      k.spot("car", [0, 0, liftZ]);
      k.spotList("wheels", wheels);
      k.spot("lift", liftSpot);
      k.spot("work", work);
      k.spot("player", [0, 0, Math.min(front - 1, work[2] + 2.5)], Math.PI);
      k.spot("door", [0, 0, back + 0.3]);
      if (mode !== "pit") for (const sx of [-1, 1]) k.geo(new BoxGeometry(0.1, 5e-3, 6.4), stripe, { p: [sx * 2.35, 25e-4, liftZ + 0.6] });
      const benchZ = 0.9;
      k.asset("workbench", { p: [L + 0.42, 0, benchZ], ry: Math.PI / 2 }, { variant: "steel", state: { vice: 0.2 } });
      k.spot("bench", [L + 0.42, 0.9, benchZ]);
      k.asset("oilCan", { p: [L + 0.35, 0.905, benchZ - 0.5], ry: 1.2 }, { variant: "jug" });
      toolChest(k, [L + 0.4, 0, -1], Math.PI / 2);
      k.spot("tools", [L + 0.4, 1.42, -1]);
      const hoseEnd = hoseReel(k, [L, 2.05, -0.05], Math.PI / 2);
      k.spot("hose", mode === "wash" ? [1.6, 0.03, liftZ + 2] : hoseEnd);
      if (mode === "wash") k.asset("nozzle", { p: [1.6, 0, liftZ + 2], ry: -2.5 }, { variant: "lance" });
      const rackTops = tyreRack(k, [L + 1.25, 0, back + 0.02], 0, 2.3, 3);
      const stacks = [];
      for (const [x, z, n] of [[L + 0.5, back + 1.15, 4], [L + 1.25, back + 1.3, 3]]) {
        for (let i = 0; i < n; i++) tyre(k, [x, 0.1 + i * 0.205, z], { r: 0.31, w: 0.2, flat: true, ry: i, rim: false });
        stacks.push([x, 0.2 + n * 0.205, z]);
      }
      extinguisher(k, [L + 0.16, 0, 2]);
      const pz = back + 1.75;
      k.geo(rbox(1.35, 0.15, 1.35, 0.02), stripe, { p: [R - 0.75, 0.075, pz] });
      k.geo(new BoxGeometry(1.25, 0.01, 1.25), "metal.dark", { p: [R - 0.75, 0.152, pz] });
      drum(k, [R - 0.45, 0.155, pz - 0.3], 3108789);
      drum(k, [R - 1.05, 0.155, pz - 0.3], 3108789);
      drum(k, [R - 0.45, 0.155, pz + 0.3], 13115434);
      drum(k, [R - 1.05, 0.155, pz + 0.3], 2830133);
      k.geo(rbox(0.3, 0.12, 0.2, 0.02), "metal.dark", { p: [R - 0.45, 1.1, pz + 0.3] });
      k.geo(new CylinderGeometry(0.02, 0.02, 0.9, 8), "metal.steel", { p: [R - 0.45, 0.8, pz + 0.3] });
      k.spot("drums", [R - 0.75, 1.04, pz]);
      k.asset("shelf", { p: [R - 0.2, 0, -1.85], ry: -Math.PI / 2 }, { variant: "rack", seed: k.seed });
      const odZ = 0.55;
      officeDoor(k, [R, 0, odZ], -Math.PI / 2);
      const cZ = 2.55;
      k.geo(rbox(0.7, 1.05, 1.6, 0.02), wallLow, { p: [R - 0.35, 0.525, cZ] });
      k.geo(rbox(0.8, 0.05, 1.7, 0.01), "wood.mid", { p: [R - 0.38, 1.075, cZ] });
      k.geo(new BoxGeometry(0.02, 0.9, 1.4), colorMat(16771524, "glow"), { p: [R - 5e-3, 1.75, cZ] });
      for (const s of [-1, 1]) k.geo(rbox(0.06, 1, 0.06, 0.01), "metal.dark", { p: [R - 0.03, 1.75, cZ + s * 0.73] });
      for (let y = 1.38; y < 2.2; y += 0.09) k.geo(new BoxGeometry(0.012, 0.025, 1.4), "metal.dark", { p: [R - 0.02, y, cZ] });
      k.geo(rbox(0.06, 0.06, 1.52, 0.01), "metal.dark", { p: [R - 0.03, 2.25, cZ] });
      till(k, [R - 0.3, 1.1, cZ - 0.35], -Math.PI / 2);
      k.spot("counter", [R - 0.4, 1.1, cZ]);
      k.solid([0.7, 1.05, 1.6], [R - 0.35, 0.525, cZ]);
      k.spot("customer", [R - 1.15, 0, cZ], -Math.PI / 2);
      k.spotList("queue", [[R - 1.2, 0, cZ + 0.9], [R - 1.9, 0, front - 0.5], [R - 2.6, 0, front - 0.5]]);
      k.asset("signboard", { p: [R - 0.03, 2.55, cZ], ry: -Math.PI / 2 }, { variant: "neon", params: { text: "OPEN" } });
      sign(k, [R - 0.03, 2.05, -0.95], -Math.PI / 2, 0.55, 0.75, "GRIP\nTYRES\nall-season", "#f08a1c", "#1e1f24");
      sign(k, [0, doorH + 0.86, back + 0.03], 0, 2.3, 0.4, mode === "pit" ? "RIVET RACING  PIT 7" : mode === "wash" ? "RIVET AUTO  WASH BAY" : "RIVET AUTO  BAY 1", "#c8202a", "#f4f1ea");
      sign(k, [L + 0.03, 3.3, 0.2], Math.PI / 2, 3.2, 0.55, mode === "pit" ? "RACE SERVICE" : "SERVICE  TYRES  BRAKES", "#1e3550", "#f4f1ea");
      sign(k, [R - 0.03, 1.75, odZ - 1.35], -Math.PI / 2, 0.36, 0.48, "NO\nSMOKING", "#f4f1ea", "#c8202a");
      k.spot("ui", [3.1, 1.95, back + 0.45]);
      sign(k, [-3.35, 2.75, back + 0.03], 0, 1, 0.36, "TYRES", "#f2c230", "#1e1f24");
      for (let i = 0; i < 6; i++) {
        const r = k.range(0.12, 0.35);
        k.geo(new CylinderGeometry(r, r, 3e-3, 14), colorMat(3816252, "satin"), { p: [k.range(-1.4, 1.4), 2e-3, liftZ + k.range(-2, 1.8)], s: [1, 1, k.range(0.5, 1.3)] });
      }
      if (mode !== "pit") for (const [x, z] of [[-1.35, back + 0.6], [1.35, back + 0.6], [doorW / 2 + 0.4, back + 1]]) cone(k, [x, 0, z], k.rnd());
      k.geo(new BoxGeometry(2.6, 8e-3, 0.22), "metal.dark", { p: [0, 4e-3, 0.75] });
      for (let i = 0; i < 24; i++) k.geo(new BoxGeometry(0.035, 0.012, 0.17), "metal.steel", { p: [-1.24 + i * 0.108, 6e-3, 0.75] });
      for (const [x, z, r] of [[-0.6, 1.4, 0.32], [0.9, 0.3, 0.22], [-1.6, 3, 0.28], [1.4, 2.4, 0.18], [0.3, 3.6, 0.25]]) k.geo(new CylinderGeometry(r, r, 3e-3, 14), colorMat(3816252, "satin"), { p: [x, 2e-3, z], s: [1, 1, 0.7] });
      if (mode !== "pit") creeper(k, [1.25, 0, 1.15], 0.5);
      const bal = balancer(k, [L + 1, 0, 3.4], Math.PI / 2);
      k.spot("balancer", bal);
      for (const [x, z, n] of [[L + 0.5, 4.4, 4], [2.25, 0.85, 3], [2, 1.55, 2]]) {
        for (let i = 0; i < n; i++) tyre(k, [x, 0.1 + i * 0.205, z], { r: 0.31, w: 0.2, flat: true, ry: i * 0.7, rim: false });
        stacks.push([x, 0.2 + n * 0.205, z]);
      }
      k.spotList("tyres", [...stacks, ...rackTops.slice(0, 4)]);
      if (mode !== "pit") for (const sx of [-0.78, 0.78]) k.geo(new BoxGeometry(0.2, 2e-3, 2.4), colorMat(3816252, "satin"), { p: [sx, 2e-3, back + 1.6] });
      if (mode === "service") {
        const tb = [1.95, 0, liftZ + 2.1];
        const ry = -0.35;
        partsTrolley(k, tb, ry);
        k.asset("wheelGun", { p: at(tb, ry, [-0.22, 0.365, 0]), ry: ry + 1.4 }, { variant: "garage" });
        tyre(k, [1.95, 0.33, liftZ + 0.75], { r: 0.32, w: 0.21, ry: -0.25, rim: "metal.chrome" });
      }
      k.env({ sky: 12572914, horizon: 15199989, ground: 6974576, background: 12572914, fog: null, ibl: 0.55 });
      k.hemi(15266047, 5920336, 0.75);
      k.sun(16773590, 2.2, [0.35, 0.75, -0.9], { span: 6, target: [0, 0, -1] });
      k.lamp(mode === "service" ? [0, 1.5, liftZ + 2.9] : [0, H - 1, liftZ + 1.6], 16054527, 9, 9, 1.6);
      k.lamp([L + 1.4, H - 1.2, 0.6], 16773852, 6, 7, 1.6);
      k.lamp([R - 1.4, H - 1.2, 1.6], 16773852, 5, 7, 1.6);
    }
  }
};
function buildMr(k, mode) {
  const bz = -0.3;
  const hub = balancer(k, [0, 0, bz], 0, 24);
  k.spot("work", hub);
  k.spot("counter", [-0.12, 0.89, bz + 0.12]);
  k.spot("player", [0.25, 0, bz + 2], Math.PI);
  toolChest(k, [-1, 0, bz - 0.1], 0.3);
  k.spot("tools", [-0.82, 1.42, bz - 0.12]);
  k.asset("wheelGun", { p: [-1.2, 1.42, bz - 0.02], ry: 0.9 }, { variant: mode === "pit" ? "pitStop" : "garage" });
  partsTrolley(k, [-1.15, 0, bz + 0.85], 0.4);
  k.spot("bench", [-1.1, 0.84, bz + 0.85]);
  const tops = tyreRack(k, [0.35, 0, bz - 0.9], 0, 1.3, 2);
  const stack = [1.45, 0, bz + 0.35];
  for (let i = 0; i < 3; i++) tyre(k, [stack[0], 0.1 + i * 0.205, stack[2]], { r: 0.31, w: 0.2, flat: true, rim: false, seg: 20 });
  k.spotList("tyres", [[stack[0], 0.72, stack[2]], ...tops.slice(0, 2)]);
  drum(k, [1.55, 0, bz - 0.45], 3108789);
  k.asset("carLift", { p: [-0.25, 0, bz + 1.05], ry: 2.5 }, { variant: "trolleyJack" });
  k.spot("lift", [-0.25, 0.12, bz + 1.05]);
  cone(k, [1.35, 0, bz + 1.15], 0.3);
  cone(k, [-1.75, 0, bz + 0.2], 0.8);
  if (mode === "wash") {
    k.asset("bucket", { p: [0.55, 0, bz + 0.75] }, { variant: "plastic", state: { fill: 0.7 } });
    k.spot("hose", [0.55, 0.3, bz + 0.75]);
  } else {
    k.asset("oilCan", { p: [0.15, 0.89, bz + 0.15], ry: 0.5 }, { variant: "jug" });
    k.spot("hose", hoseCoil(k, [0.75, 0, bz + 0.85], -0.4));
  }
  k.spotList("wheels", [hub]);
  k.spot("car", [0, 0, bz - 1.5]);
  k.spot("door", [0, 0, bz - 1.2]);
  k.spot("drums", [1.55, 0.9, bz - 0.45]);
  k.spot("balancer", hub);
  k.spot("customer", [1.5, 0, bz + 1.6], -2.2);
  k.spotList("queue", [[1.9, 0, bz + 2.2], [2.3, 0, bz + 2.8]]);
  k.spot("ui", [0.35, 1.7, bz - 0.7]);
  k.hemi(15659775, 6973024, 1);
  k.sun(16773590, 1.6, [0.4, 1, 0.6], { span: 3 });
}
export {
  garageBay
};
