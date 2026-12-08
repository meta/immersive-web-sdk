/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BoxGeometry, CylinderGeometry, IcosahedronGeometry, PlaneGeometry, SphereGeometry } from "@iwsdk/core";
import { rbox, rod } from "../core.js";
import { tileFloor } from "../kit-ctx.js";
import { colorMat, doubleSided } from "../look.js";
const FY = 0.07;
const PLINTH_H = 0.05;
const RAIL_W = 0.07;
const RAIL_H = 0.1;
function railBox(k, len, p, ry, wood, round = true) {
  k.geo(round ? rbox(len, RAIL_H, RAIL_W, 0.012) : new BoxGeometry(len, RAIL_H, RAIL_W), colorMat(wood, "satin"), { p: [p[0], PLINTH_H + RAIL_H / 2, p[2]], r: [0, ry, 0] });
  k.geo(new BoxGeometry(len, 0.014, RAIL_W + 0.012), "rubber.black", { p: [p[0], PLINTH_H + RAIL_H + 7e-3, p[2]], r: [0, ry, 0] });
}
function lane(k, cx, cz, w, d, rails, felt, wood) {
  const m = RAIL_W;
  const ns = rails.n ? m : 0;
  const ss = rails.s ? m : 0;
  const ew = rails.e ? m : 0;
  const ww = rails.w ? m : 0;
  k.geo(new BoxGeometry(w + ew + ww + 0.12, PLINTH_H, d + ns + ss + 0.12), "stone.light", { p: [cx + (ew - ww) / 2, PLINTH_H / 2, cz + (ss - ns) / 2] });
  k.geo(new BoxGeometry(w, FY - PLINTH_H, d), colorMat(felt, "cloth"), { p: [cx, (FY + PLINTH_H) / 2, cz] });
  if (rails.w) railBox(k, d + ns + ss, [cx - w / 2 - m / 2, 0, cz + (ss - ns) / 2], Math.PI / 2, wood);
  if (rails.e) railBox(k, d + ns + ss, [cx + w / 2 + m / 2, 0, cz + (ss - ns) / 2], Math.PI / 2, wood);
  if (rails.n) railBox(k, w + ew + ww, [cx + (ew - ww) / 2, 0, cz - d / 2 - m / 2], 0, wood);
  if (rails.s) railBox(k, w + ew + ww, [cx + (ew - ww) / 2, 0, cz + d / 2 + m / 2], 0, wood);
  const posts = [];
  if (rails.s && rails.w) posts.push([cx - w / 2 - m / 2, 0, cz + d / 2 + m / 2]);
  if (rails.s && rails.e) posts.push([cx + w / 2 + m / 2, 0, cz + d / 2 + m / 2]);
  if (rails.n && rails.w) posts.push([cx - w / 2 - m / 2, 0, cz - d / 2 - m / 2]);
  if (rails.n && rails.e) posts.push([cx + w / 2 + m / 2, 0, cz - d / 2 - m / 2]);
  for (const p of posts) k.geo(new CylinderGeometry(0.05, 0.055, RAIL_H + 0.07, 10), "paint.white", { p: [p[0], PLINTH_H + (RAIL_H + 0.07) / 2, p[2]] });
}
function green(k, cx, cz, r, dir, mouth, felt, wood) {
  k.geo(new CylinderGeometry(r + RAIL_W + 0.06, r + RAIL_W + 0.08, PLINTH_H, 40), "stone.light", { p: [cx, PLINTH_H / 2, cz] });
  k.geo(new CylinderGeometry(r, r, FY - PLINTH_H, 40), colorMat(felt, "cloth"), { p: [cx, (FY + PLINTH_H) / 2, cz] });
  const R = r + RAIL_W / 2;
  const n = Math.max(16, Math.round(r * 24));
  const seg = Math.PI * 2 * R / n * 1.04;
  const dx = Math.sin(dir);
  const dz = Math.cos(dir);
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2;
    const ox = Math.sin(a) * R;
    const oz = Math.cos(a) * R;
    const along = ox * dx + oz * dz;
    const perp = Math.abs(ox * dz - oz * dx);
    if (along > 0 && perp < mouth + RAIL_W) continue;
    railBox(k, seg, [cx + ox, 0, cz + oz], a, wood, false);
  }
}
function cupAndFlag(k, x, z, flagColor, pinH = 1.05) {
  k.geo(new CylinderGeometry(0.06, 0.06, 4e-3, 20), "plastic.white", { p: [x, FY + 1e-3, z] });
  k.geo(new CylinderGeometry(0.053, 0.053, 6e-3, 20), 1053200, { p: [x, FY + 2e-3, z] });
  const bands = 6;
  for (let i = 0; i < bands; i++) {
    const y0 = FY + i / bands * pinH;
    k.geo(new CylinderGeometry(9e-3, 9e-3, pinH / bands, 6), i % 2 ? "paint.primary" : "paint.white", { p: [x, y0 + pinH / bands / 2, z] });
  }
  k.geo(new CylinderGeometry(0.016, 0.016, 0.02, 8), "metal.gold", { p: [x, FY + pinH + 0.01, z] });
  const fw = pinH * 0.36;
  const fh = pinH * 0.24;
  const flag = new PlaneGeometry(fw, fh, 8, 1);
  const pos = flag.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    const u = (pos.getX(i) + fw / 2) / fw;
    pos.setZ(i, Math.sin(u * 7) * 0.03 * u * pinH);
  }
  flag.computeVertexNormals();
  k.geo(flag, doubleSided(colorMat(flagColor, "cloth")), { p: [x + fw / 2 + 8e-3, FY + pinH - fh / 2 - 0.01, z] });
  return [x, FY + pinH, z];
}
function holePost(k, x, z, color, ry) {
  k.geo(rod([x, 0, z], [x, 0.95, z], 0.03, 0.03, 8), "paint.dark");
  k.geo(new CylinderGeometry(0.18, 0.18, 0.03, 24), colorMat(color, "satin"), { p: [x, 1.08, z], r: [Math.PI / 2, 0, ry] });
  k.geo(new CylinderGeometry(0.12, 0.12, 0.036, 24), "paint.white", { p: [x, 1.08, z], r: [Math.PI / 2, 0, ry] });
}
function teeMat(k, x, z, ry = 0) {
  k.geo(rbox(0.5, 0.012, 0.4, 4e-3), colorMat(1920810, "rubber"), { p: [x, FY + 6e-3, z], r: [0, ry, 0] });
  k.geo(new CylinderGeometry(0.03, 0.03, 4e-3, 14), "plastic.white", { p: [x, FY + 0.013, z] });
}
function clippedHedge(k, a, b, h = 1.1, t = 0.7) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const ry = -Math.atan2(b[1] - a[1], b[0] - a[0]);
  const n = Math.max(1, Math.round(len / 1.2));
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n;
    const x = a[0] + (b[0] - a[0]) * u;
    const z = a[1] + (b[1] - a[1]) * u;
    const hh = h + (k.rnd() - 0.5) * 0.08;
    k.geo(rbox(len / n + 0.06, hh, t + (k.rnd() - 0.5) * 0.06, 0.16), "foliage.dark", { p: [x, hh / 2 + 0.06, z], r: [0, ry, 0] });
  }
  k.bgGeo(new BoxGeometry(len + t, 0.08, t + 0.12), "soil", { p: [(a[0] + b[0]) / 2, 0.04, (a[1] + b[1]) / 2], r: [0, ry, 0] });
}
function ballBucket(k, x, z) {
  k.geo(new CylinderGeometry(0.15, 0.12, 0.26, 14, 1, true), doubleSided(colorMat(14832191, "plastic")), { p: [x, 0.13, z] });
  k.geo(new CylinderGeometry(0.12, 0.12, 0.01, 14), colorMat(14832191, "plastic"), { p: [x, 5e-3, z] });
  k.geo(new CylinderGeometry(0.158, 0.158, 0.02, 14, 1, true), doubleSided(colorMat(12730160, "plastic")), { p: [x, 0.25, z] });
  for (let i = 0; i < 16; i++) {
    const a = i * 2.4;
    const r = 0.035 + i % 4 * 0.028;
    k.geo(new SphereGeometry(0.021, 8, 6), "plastic.white", { p: [x + Math.cos(a) * r, 0.235 + i % 3 * 0.012 - r * 0.15, z + Math.sin(a) * r] });
  }
}
function flowerBed(k, cx, cz, w, d) {
  k.geo(rbox(w + 0.16, 0.12, d + 0.16, 0.03), "stone.light", { p: [cx, 0.06, cz] });
  k.geo(new BoxGeometry(w, 0.04, d), "soil", { p: [cx, 0.12, cz] });
  const blooms = [15881082, 16240710, 16777215, 11758306, 16747066];
  const n = Math.max(3, Math.round(w * d / 0.35));
  for (let i = 0; i < n; i++) {
    const x = cx + (k.rnd() - 0.5) * (w - 0.2);
    const z = cz + (k.rnd() - 0.5) * (d - 0.2);
    const r = 0.14 + k.rnd() * 0.08;
    k.geo(new IcosahedronGeometry(r, 0).scale(1, 0.7, 1), k.chance(0.5) ? "foliage.leaf" : "foliage.dark", { p: [x, 0.14 + r * 0.4, z] });
    const col = blooms[Math.floor(k.rnd() * blooms.length)];
    for (let j = 0; j < 4; j++) {
      const a = k.rnd() * Math.PI * 2;
      k.geo(new IcosahedronGeometry(0.035, 0), colorMat(col, "satin"), { p: [x + Math.cos(a) * r * 0.7, 0.14 + r * 0.75 + k.rnd() * 0.05, z + Math.sin(a) * r * 0.7] });
    }
  }
}
function part(o, name) {
  return o?.getObjectByName(name) ?? void 0;
}
const miniGolfHole = {
  miniGolfHole: {
    desc: "Outdoor mini-golf course in a park: hole 1 straight ahead (felt lane on a stone plinth with timber rails and rubber bumpers, tee mat with a ball, ramp and swinging-gate obstacles, round green with cup and flag), a red windmill hole (sails sweep the tunnel mouth and block the ball: kinematic colliders) and an L-shaped loop hole beside it, flagstone paths, hedges, flower beds, park lamps, putter rack, pond, trees, hills and sky. Sunny by default; time 'dusk' / 'night' re-lights it, params.carnival adds a striped MINI GOLF booth and bunting",
    tags: ["mini golf", "minigolf", "putt putt", "golf", "putting", "windmill", "course", "park", "outdoor", "summer", "sports"],
    theme: "casual",
    size: [16, 20],
    params: {
      carnival: "true adds the carnival dressing: a striped MINI GOLF booth at the far end and bunting over the paths. Only for carnival, fair or boardwalk requests (v94: it leaked a daytime carnival into a Japanese garden at dusk); default false"
    },
    spots: {
      player: "on the path behind the tee of hole 1, facing down the lane",
      work: "cup of hole 1 (target; felt height). The ball starts at spots.tee",
      tee: "ball start on the tee mat of hole 1 (felt height)",
      cup: "cup centre of hole 1 (felt height, same as work)",
      flag: "top of the flag pin of hole 1",
      lane: "hole 1 centre line from tee to cup (list, felt height)",
      obstacles: "obstacle centres on hole 1: ramp, swinging gate (list, felt height; MR: gate only)",
      bounds: "hole 1 felt extent: [-x, y, tee end z] and [+x, y, far end z] (two points)",
      tee2: "ball start of hole 2 (windmill)",
      cup2: "cup of hole 2",
      windmill: "windmill tunnel entrance on hole 2 (felt height)",
      tee3: "ball start of hole 3 (L-shaped, loop)",
      cup3: "cup of hole 3",
      clubs: "putter rack beside the tee (grab height 0.9 m)",
      customer: "playing partner waiting beside the tee",
      queue: "next group waiting on the front path",
      ui: "scorecard space left of hole 1, eye height"
    },
    build(k) {
      const mr = k.mr;
      const feltA = 3054150;
      const feltB = 3114696;
      const feltC = 12863291;
      const wood = 11827263;
      const W1 = mr ? 0.7 : 1;
      const teeZ = mr ? 0.85 : 2.75;
      const laneZ0 = mr ? 1.15 : 3.1;
      const gC = mr ? [0, 0, -0.65] : [0, 0, -2.75];
      const gR = mr ? 0.55 : 1.3;
      const laneZ1 = gC[2] + gR * 0.8;
      lane(k, 0, (laneZ0 + laneZ1) / 2, W1, laneZ0 - laneZ1, { s: true, e: true, w: true }, feltA, wood);
      green(k, gC[0], gC[2], gR, 0, W1 / 2, feltA, wood);
      teeMat(k, 0, teeZ);
      k.asset("ball", { p: [0, FY + 0.015, teeZ] }, { variant: "golf" });
      const cupP = mr ? [0.12, FY, -0.75] : [0.3, FY, -3.1];
      const flagTop = cupAndFlag(k, cupP[0], cupP[2], 16107594, mr ? 0.6 : 1.05);
      k.spot("work", cupP);
      k.spot("cup", cupP);
      k.spot("flag", flagTop);
      k.spot("tee", [0, FY + 0.015, teeZ]);
      const obs = mr ? [[0, FY, 0.2]] : [[0, FY, 1.35], [0, FY, -0.4]];
      if (!mr) k.asset("miniGolfObstacle", { p: obs[0] }, { variant: "ramp" });
      const gate = k.asset("miniGolfObstacle", { p: obs[obs.length - 1] }, { variant: "gate" });
      const gatePart = part(gate, "gate");
      if (gatePart) k.animate((t) => gatePart.rotation.z = Math.sin(t * 1.6) * 0.7);
      k.spotList("obstacles", obs);
      k.spotList("lane", k.line([0, FY, teeZ], [cupP[0] / 6, 0, (cupP[2] - teeZ) / 6], 7));
      k.spotList("bounds", [[-W1 / 2, FY, laneZ0], [W1 / 2, FY, gC[2] - gR]]);
      const rackX = mr ? 0.95 : 1.05;
      const rackZ = mr ? 1.25 : 3.6;
      for (const s of [-1, 1]) k.geo(rbox(0.06, 0.95, 0.06, 0.01), "wood.dark", { p: [rackX + s * 0.34, 0.475, rackZ] });
      k.geo(rbox(0.76, 0.05, 0.12, 0.01), "wood.mid", { p: [rackX, 0.9, rackZ] });
      k.geo(rbox(0.76, 0.04, 0.3, 0.01), "wood.mid", { p: [rackX, 0.02, rackZ + 0.06] });
      const putters = [];
      for (let i = 0; i < 4; i++) putters.push({ p: [rackX - 0.2 + i * 0.13, 0.04, rackZ + 0.08], ry: 0.25 * (i % 2) });
      k.instances("golfClub", putters, { variant: "putter" });
      k.spot("clubs", [rackX, 0.9, rackZ]);
      ballBucket(k, rackX + 0.62, rackZ + 0.05);
      if (mr) {
        k.spot("player", [0, 0, 1.75], Math.PI);
        k.spot("customer", [-0.75, 0, 1.35], Math.PI * 0.8);
        k.spotList("queue", [[-1.1, 0, 1.85], [-1.4, 0, 2.25]]);
        k.spot("ui", [-0.85, 1.3, 0.2]);
        for (const n of ["tee2", "tee3"]) k.spot(n, [0, FY + 0.015, teeZ]);
        for (const n of ["cup2", "cup3", "windmill"]) k.spot(n, cupP);
        k.hemi(15398143, 6978128, 1);
        k.sun(16773592, 1.8, [0.5, 0.9, 0.4], { span: 3 });
        return;
      }
      k.spot("player", [0, 0, 4.05], Math.PI);
      k.spot("customer", [-1.05, 0, 3.8], Math.PI * 0.85);
      k.spotList("queue", [[2.2, 0, 4.6], [2.8, 0, 5], [3.4, 0, 5.4]]);
      k.spot("ui", [-1.45, 1.6, 1.6]);
      holePost(k, -0.85, 3.35, feltA, 0.3);
      k.asset("signboard", { p: [-1.2, 0, 2.5], ry: 0.45 }, { variant: "aFrame", params: { text: "HOLE 1\nPAR 2" } });
      const x2 = -3.15;
      const W2 = 1.1;
      const millZ = -2.6;
      const zA = millZ + 0.6;
      const zB = millZ - 0.6;
      lane(k, x2, (2.2 + zA) / 2, W2, 2.2 - zA, { s: true, e: true, w: true }, feltB, wood);
      lane(k, x2, (zB - 5.8) / 2, W2, zB + 5.8, { e: true, w: true }, feltB, wood);
      green(k, x2, -6.6, 1.1, 0, W2 / 2, feltB, wood);
      const mill = k.asset("miniGolfWindmill", { p: [x2, PLINTH_H, millZ] });
      const blades = part(mill, "blades");
      if (blades) k.animate((t) => blades.rotation.z = 0.3 + t * 0.9);
      // v94: the windmill is a real obstacle: its sails carry kinematic collision boxes (dressSet adds them) and the
      // base walls and lintel around the 40 cm tunnel are solid, so the ball must pass through the tunnel between sails.
      for (const sx of [-1, 1]) k.solid([0.45, 0.5, 1.27], [x2 + sx * 0.425, PLINTH_H + 0.25, millZ]);
      k.solid([0.4, 0.14, 1.27], [x2, PLINTH_H + 0.43, millZ]);
      k.solid([1.2, 1.6, 1.2], [x2, PLINTH_H + 1.35, millZ]);
      teeMat(k, x2, 1.8);
      cupAndFlag(k, x2 - 0.3, -6.85, 14832191);
      k.spot("tee2", [x2, FY + 0.015, 1.8]);
      k.spot("cup2", [x2 - 0.3, FY, -6.85]);
      k.spot("windmill", [x2, FY, millZ + 0.72]);
      holePost(k, x2 - 0.9, 2.35, feltB, 0.2);
      const x3 = 3.6;
      const W3 = 1;
      const zc = -3.2 - W3 / 2;
      lane(k, x3, (2.4 - 3.2) / 2, W3, 2.4 + 3.2, { s: true, e: true, w: true }, feltC, wood);
      lane(k, x3, zc, W3, W3, { n: true, w: true }, feltC, wood);
      lane(k, x3 + W3 / 2 + 1, zc, 2, W3, { n: true, s: true }, feltC, wood);
      green(k, x3 + W3 / 2 + 2.6, zc, 0.9, -Math.PI / 2, W3 / 2, feltC, wood);
      k.asset("miniGolfObstacle", { p: [x3, FY, -0.6] }, { variant: "loop" });
      k.asset("miniGolfObstacle", { p: [x3 + W3 / 2 + 1, FY, zc], ry: Math.PI / 2 }, { variant: "bumper" });
      teeMat(k, x3, 2);
      cupAndFlag(k, x3 + W3 / 2 + 2.75, zc - 0.1, 3120790);
      k.spot("tee3", [x3, FY + 0.015, 2]);
      k.spot("cup3", [x3 + W3 / 2 + 2.75, FY, zc - 0.1]);
      holePost(k, x3 + 0.9, 2.55, feltC, -0.2);
      const S = Math.max(k.w, k.d);
      k.backdrop("skyDome", { p: [0, 0, 0] }, { variant: "day" });
      k.backdrop("horizonRing", { p: [0, 0, 0] }, { variant: "hills" });
      k.terrain({ size: S + 30, res: 44, amp: 0.7, palette: "grass", flatRadius: S / 2 + 1, edgeDip: 0.4, seed: k.seed + 5 });
      const slabs = [14273456, 13351316, 14866109, 12759182];
      const pave = (cx, cz, w, d, seed) => k.geo(tileFloor(w, d, { tile: [0.6, 0.6], colors: slabs, grout: 8227418, gap: 0.03, seed, h: 0.03 }), "vc.matte", { p: [cx, 0.03, cz] });
      pave(0, 4.85, 12.6, 2.3, 1);
      pave(-1.8, -0.9, 1.2, 9.2, 2);
      pave(1.8, -0.9, 1.2, 9.2, 3);
      pave(0, -6.6, 2.4, 1.2, 4);
      const carnival = !!k.param("carnival", false);
      if (carnival) {
        k.asset("carnivalBooth", { p: [0.4, 0, -8.2] }, { variant: "green", params: { sign: "MINI GOLF" } });
        k.solid([3, 2.5, 2.4], [0.4, 1.25, -8.2]);
      }
      const hz = -k.d / 2 + 0.6;
      const hx = k.w / 2 - 0.5;
      clippedHedge(k, [-hx, hz], [-1.6, hz]);
      clippedHedge(k, [2.4, hz], [hx, hz]);
      // Without the booth the far hedge runs through its gap.
      if (!carnival) clippedHedge(k, [-1.6, hz], [2.4, hz]);
      clippedHedge(k, [-hx, hz], [-hx, 2.6]);
      clippedHedge(k, [hx, hz], [hx, 2.6]);
      flowerBed(k, -6.3, -1.6, 1, 7);
      flowerBed(k, 6.3, 0.6, 1, 3.6);
      flowerBed(k, -1, 6.35, 2.6, 0.6);
      flowerBed(k, 1.6, -6.6, 0.7, 1);
      flowerBed(k, -1.6, -6.6, 0.7, 1);
      k.asset("bush", { p: [-6.2, 0, 4.4] }, { variant: "flowering" });
      flowerBed(k, 6.4, -6.9, 1, 1);
      const trees = [];
      for (let i = 0; i < k.n(6); i++) {
        const a = -Math.PI * 0.05 - i / 6 * Math.PI * 0.9 + (k.rnd() - 0.5) * 0.3;
        const r = S / 2 + 1 + k.rnd() * 6;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        trees.push({ p: [x, k.surfaceAt(x, z) - 0.05, z], ry: k.rnd() * 6, s: 0.9 + k.rnd() * 0.5 });
      }
      k.instances("tree", trees.filter((_, i) => i % 3 !== 0), { variant: "round" });
      k.instances("tree", trees.filter((_, i) => i % 3 === 0), { variant: "oak" });
      k.asset("waterBody", { p: [7.8, 0, 5.8], ry: 0.4 }, { variant: "pond" });
      k.instances("rock", [{ p: [5.6, 0, 1.3], ry: 1, s: 0.6 }, { p: [6.5, 0, -1], ry: 2, s: 0.45 }, { p: [-6.2, 0, -3], ry: 0.4, s: 0.5 }], { variant: "boulder" });
      for (const z of [0.1, -5]) {
        k.asset("streetLamp", { p: [-1.75, 0, z], ry: Math.PI / 2 }, { variant: "park", state: { lit: true } });
        k.asset("streetLamp", { p: [1.75, 0, z], ry: -Math.PI / 2 }, { variant: "park", state: { lit: true } });
        if (carnival) {
          const b = k.asset("bunting", { p: [0, 2.9, z] }, { variant: "flags" });
          if (b) b.scale.x = 3.5 / 3;
        }
      }
      k.asset("bench", { p: [-4.4, 0, 5.7], ry: Math.PI }, { variant: "park" });
      k.env({ sky: 9356784, horizon: 14478580, ground: 7248456, background: 13625076, fog: { color: 14084338, near: 30, far: 110 }, ibl: 0.75 });
      k.hemi(15135487, 6258496, 0.85);
      k.sun(16773334, 2.3, [0.55, 0.85, 0.45], { span: 14 });
    }
  }
};
export {
  miniGolfHole
};
