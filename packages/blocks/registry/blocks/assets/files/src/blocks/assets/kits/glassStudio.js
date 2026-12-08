/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BoxGeometry, BufferAttribute, Color, CylinderGeometry, SphereGeometry } from "@iwsdk/core";
import { anchorPosition } from "../asset.js";
import { lathe, rbox, rod } from "../core.js";
import { tileFloor } from "../kit-ctx.js";
import { colorMat } from "../look.js";
function vcol(g, hex, jitter = 0, seed = 0) {
  const p = g.getAttribute("position");
  const a = new Float32Array(p.count * 3);
  const c = new Color(hex);
  for (let i = 0; i < p.count; i++) {
    const f = jitter ? 1 - jitter * (0.5 + 0.5 * Math.sin(i * 12.9898 + seed * 78.233)) : 1;
    a[i * 3] = c.r * f;
    a[i * 3 + 1] = c.g * f;
    a[i * 3 + 2] = c.b * f;
  }
  g.setAttribute("color", new BufferAttribute(a, 3));
  return g;
}
const FRIT = [14169132, 15759902, 15909424, 9225790, 2792796, 2073512, 2977744, 3882920, 9060280, 13650586, 15921382, 2237480, 9067051, 6279400];
const ART = [2985944, 15225898, 3650411, 15775274, 10112976, 2078128, 14170730, 6269183, 16747066];
const PROFILES = [
  [[0, 0], [0.05, 0], [0.07, 0.04], [0.075, 0.12], [0.05, 0.2], [0.03, 0.24], [0.04, 0.27], [0.036, 0.275]],
  [[0, 0], [0.04, 0], [0.09, 0.03], [0.11, 0.07], [0.115, 0.09], [0.105, 0.095]],
  [[0, 0], [0.035, 0], [0.06, 0.05], [0.065, 0.1], [0.04, 0.15], [0.015, 0.19], [0.016, 0.3], [0.022, 0.31]],
  [[0, 0], [0.045, 2e-3], [0.05, 0.03], [0.04, 0.065], [0, 0.07]],
  [[0, 0], [0.04, 0], [0.045, 0.06], [0.06, 0.16], [0.075, 0.2], [0.07, 0.205]]
];
function artGlass(k, p, kind, color, s = 1) {
  const g = lathe(PROFILES[kind % PROFILES.length].map(([r, y]) => [r * s, y * s]), 18, 40);
  k.geo(vcol(g, color), colorMat(16777215, "tinted"), { p });
}
function fritShelf(k, x0, z, rows, cols, ry = 0, y0 = 0.95) {
  const pts = [];
  const W = cols * 0.13 + 0.1;
  const cosr = Math.cos(ry);
  const sinr = Math.sin(ry);
  const P = (lx, y, lz) => [x0 + lx * cosr + lz * sinr, y, z - lx * sinr + lz * cosr];
  for (let r = 0; r < rows; r++) {
    const y = y0 + r * 0.32;
    k.geo(rbox(W, 0.03, 0.2, 6e-3), "wood.mid", { p: P(W / 2, y, 0.1), r: [0, ry, 0] });
    for (const bx of [0.08, W - 0.08]) k.geo(new BoxGeometry(0.02, 0.16, 0.18), "metal.dark", { p: P(bx, y - 0.09, 0.09), r: [0, ry, 0] });
    for (let c = 0; c < cols; c++) {
      const lx = 0.11 + c * 0.13;
      const pp = P(lx, y + 0.015, 0.1);
      const col = FRIT[(r * cols + c * 3 + r) % FRIT.length];
      const fill = 0.07 + (r * 7 + c * 5) % 5 * 0.018;
      k.geo(lathe([[0, 0], [0.048, 0], [0.05, 0.01], [0.05, 0.15], [0.04, 0.16]], 14, 40), "glass.clear", { p: pp });
      k.geo(vcol(new CylinderGeometry(0.044, 0.044, fill, 12), col, 0.12, r * 31 + c), "vc.matte", { p: [pp[0], pp[1] + fill / 2 + 4e-3, pp[2]] });
      k.geo(new CylinderGeometry(0.042, 0.042, 0.022, 12), "plastic.dark", { p: [pp[0], pp[1] + 0.17, pp[2]] });
      k.geo(vcol(new BoxGeometry(0.05, 0.035, 2e-3), 15985362), "vc.matte", { p: P(lx, y + 0.09, 0.1 + 0.052), r: [0, ry, 0] });
      pts.push([pp[0], pp[1], pp[2]]);
    }
  }
  return pts;
}
function gafferBench(k, p, ry) {
  const b = k.b.at({ p, r: [0, ry, 0] });
  b.add(rbox(1.5, 0.05, 0.36, 0.01), "wood.mid", { p: [0, 0.56, 0] });
  for (const sx of [-0.65, 0.65]) for (const sz of [-0.14, 0.14]) b.add(new BoxGeometry(0.05, 0.54, 0.05), "metal.dark", { p: [sx, 0.27, sz] });
  b.add(new BoxGeometry(1.3, 0.03, 0.03), "metal.dark", { p: [0, 0.12, 0] });
  for (const sz of [-0.3, 0.3]) {
    b.add(rbox(1.6, 0.04, 0.04, 6e-3), "metal.steel", { p: [0.05, 0.82, sz] });
    for (const sx of [-0.6, 0.6]) b.add(new BoxGeometry(0.035, 0.26, 0.035), "metal.dark", { p: [sx, 0.69, sz] });
  }
  for (const sx of [-0.6, 0.6]) b.add(new BoxGeometry(0.05, 0.03, 0.62), "metal.dark", { p: [sx, 0.57, 0] });
  for (const sz of [-0.3, 0.3]) b.add(new BoxGeometry(0.04, 0.06, 0.04), "metal.dark", { p: [0.83, 0.86, sz] });
  b.add(rbox(0.7, 0.03, 0.26, 5e-3), "metal.dark", { p: [-0.25, 0.62, -0.5] });
  b.add(new BoxGeometry(0.03, 0.6, 0.03), "metal.dark", { p: [-0.25, 0.3, -0.5] });
  b.add(new BoxGeometry(0.5, 0.025, 0.3), "metal.dark", { p: [-0.25, 0.012, -0.5] });
  for (let i = 0; i < 2; i++) {
    const zz = -0.56 + i * 0.12;
    b.add(rod([-0.5, 0.645, zz], [-0.18, 0.645, zz + 0.02], 6e-3, 6e-3, 6), "metal.steel");
    b.add(rod([-0.5, 0.645, zz + 0.02], [-0.18, 0.645, zz + 0.05], 6e-3, 6e-3, 6), "metal.steel");
    b.add(rod([-0.62, 0.645, zz + 0.03], [-0.5, 0.645, zz + 0.03], 0.012, 0.012, 8), "wood.dark");
  }
  b.add(new CylinderGeometry(0.035, 0.035, 0.22, 10).rotateZ(Math.PI / 2), "wood.dark", { p: [0, 0.67, -0.46] });
  b.add(lathe([[0, 0], [0.05, 0], [0.055, 0.04], [0.035, 0.06], [0, 0.062]], 12, 40), "wood.raw", { p: [-0.05, 0.635, -0.56] });
  b.add(rbox(0.22, 0.03, 0.2, 8e-3), "paper.white", { p: [0.4, 0.6, 0] });
  return [p[0], 0.84, p[2]];
}
function hood(k, x, z, y0, ceiling) {
  const hh = 0.55;
  k.bgGeo(new CylinderGeometry(0.32, 0.95, hh, 4, 1, true).rotateY(Math.PI / 4), colorMat(6975091, "metal", true), { p: [x, y0 + hh / 2, z] });
  k.bgGeo(new BoxGeometry(1.36, 0.12, 1.36), "metal.dark", { p: [x, y0 - 0.02, z] });
  k.bgGeo(new CylinderGeometry(0.22, 0.22, ceiling - y0 - hh, 16, 1, true), colorMat(8225416, "brushed", true), { p: [x, (ceiling + y0 + hh) / 2, z] });
  for (let y = y0 + hh + 0.3; y < ceiling - 0.1; y += 0.5) k.bgGeo(new CylinderGeometry(0.228, 0.228, 0.03, 16), "metal.dark", { p: [x, y, z] });
}
function off(p, lx, y, lz, ry) {
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  return [p[0] + lx * c + lz * s, y, p[2] - lx * s + lz * c];
}
function fritCart(k, p, ry, cols = 4) {
  const b = k.b.at({ p, r: [0, ry, 0] });
  const W = 0.62;
  const D = 0.4;
  b.add(rbox(W, 0.03, D, 6e-3), "metal.brushed", { p: [0, 0.8, 0] });
  b.add(rbox(W, 0.025, D, 6e-3), "metal.brushed", { p: [0, 0.25, 0] });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    b.add(new BoxGeometry(0.03, 0.78, 0.03), "metal.dark", { p: [sx * (W / 2 - 0.02), 0.43, sz * (D / 2 - 0.02)] });
    b.add(new CylinderGeometry(0.03, 0.03, 0.025, 10).rotateZ(Math.PI / 2), "rubber.black", { p: [sx * (W / 2 - 0.02), 0.03, sz * (D / 2 - 0.02)] });
  }
  for (const sz of [-1, 1]) b.add(new BoxGeometry(W, 0.04, 0.012), "metal.dark", { p: [0, 0.835, sz * (D / 2 - 6e-3)] });
  for (const sx of [-1, 1]) b.add(new BoxGeometry(0.012, 0.04, D), "metal.dark", { p: [sx * (W / 2 - 6e-3), 0.835, 0] });
  const pts = [];
  for (let r = 0; r < 2; r++)
    for (let c = 0; c < cols; c++) {
      const lx = -W / 2 + 0.1 + c * ((W - 0.2) / (cols - 1));
      const lz = -0.08 + r * 0.16;
      const pp = off(p, lx, 0.815, lz, ry);
      const col = FRIT[(r * 5 + c * 3 + 2) % FRIT.length];
      const fill = 0.06 + (r * 3 + c * 7) % 4 * 0.015;
      k.geo(lathe([[0, 0], [0.045, 0], [0.047, 0.01], [0.047, 0.12], [0.044, 0.125]], 14, 40), "glass.clear", { p: pp });
      k.geo(vcol(new CylinderGeometry(0.041, 0.041, fill, 12), col, 0.12, r * 13 + c), "vc.matte", { p: [pp[0], pp[1] + fill / 2 + 4e-3, pp[2]] });
      pts.push(pp);
    }
  b.add(rbox(0.3, 0.12, 0.24, 0.01), "plastic.dark", { p: [-0.12, 0.33, 0] });
  b.add(vcol(new BoxGeometry(0.26, 0.03, 0.2), 10475752, 0.3, 3), "vc.satin", { p: [-0.12, 0.38, 0] });
  b.add(rod([0.12, 0.29, 0.05], [0.25, 0.31, 0.1], 0.01, 0.01, 6), "metal.steel");
  return pts;
}
function toolStand(k, p, ry) {
  const b = k.b.at({ p, r: [0, ry, 0] });
  b.add(new CylinderGeometry(0.22, 0.24, 0.04, 16), "metal.dark", { p: [0, 0.02, 0] });
  b.add(new CylinderGeometry(0.022, 0.022, 1.45, 10), "metal.dark", { p: [0, 0.74, 0] });
  b.add(new BoxGeometry(0.7, 0.035, 0.035), "metal.dark", { p: [0, 1.42, 0] });
  for (let i = 0; i < 6; i++) {
    const x = -0.3 + i * 0.12;
    b.add(rod([x, 1.42, 0.02], [x, 1.36, 0.04], 4e-3, 4e-3, 5), "metal.steel");
    if (i % 3 === 0) {
      b.add(rod([x, 1.36, 0.04], [x, 1.2, 0.04], 0.014, 0.014, 8), "wood.dark");
      b.add(rod([x - 0.01, 1.2, 0.04], [x - 0.018, 0.86, 0.045], 5e-3, 4e-3, 5), "metal.steel");
      b.add(rod([x + 0.01, 1.2, 0.04], [x + 0.018, 0.86, 0.045], 5e-3, 4e-3, 5), "metal.steel");
    } else if (i % 3 === 1) {
      b.add(rod([x, 1.36, 0.04], [x, 1.12, 0.04], 0.012, 0.012, 8), "wood.raw");
      b.add(rbox(0.1, 0.24, 0.012, 4e-3), "wood.raw", { p: [x, 0.99, 0.04] });
    } else {
      b.add(rod([x - 0.01, 1.36, 0.04], [x - 4e-3, 1, 0.04], 4e-3, 4e-3, 5), "metal.steel");
      b.add(rod([x + 0.01, 1.36, 0.04], [x + 4e-3, 1, 0.04], 4e-3, 4e-3, 5), "metal.steel");
    }
  }
}
function heatShield(k, p, ry) {
  const b = k.b.at({ p, r: [0, ry, 0] });
  const tilt = -0.25;
  b.add(rbox(0.55, 0.62, 0.02, 6e-3).rotateX(tilt), "wood.mid", { p: [0, 0.33, 0] });
  b.add(new BoxGeometry(0.36, 0.035, 0.024).rotateX(tilt), "rubber.black", { p: [0, 0.44, 0.03] });
  b.add(rod([-0.12, 0.25, -0.06], [0.12, 0.25, -0.06], 0.012, 0.012, 8), "metal.dark");
  for (const sx of [-0.22, 0.22]) b.add(rod([sx, 0, -0.18], [sx, 0.55, -0.04], 0.01, 0.01, 6), "metal.dark");
  b.add(rbox(0.5, 0.05, 0.01, 3e-3).rotateX(tilt), 15909424, { p: [0, 0.6, 0.012] });
}
function galleryRun(k, p, ry, W) {
  const b = k.b.at({ p, r: [0, ry, 0] });
  b.add(rbox(W, 0.8, 0.45, 0.01), "paint.white", { p: [0, 0.4, 0.225] });
  b.add(new BoxGeometry(W - 0.04, 0.06, 0.02), "wood.dark", { p: [0, 0.03, 0.455] });
  b.add(new BoxGeometry(W, 2, 0.03), colorMat(15525596, "matte"), { p: [0, 1.6, 0.015] });
  b.add(new BoxGeometry(W + 0.06, 0.08, 0.2), "wood.dark", { p: [0, 2.62, 0.1] });
  b.add(new BoxGeometry(W - 0.1, 0.02, 0.03), "glow.warm", { p: [0, 2.57, 0.17] });
  const pts = [];
  const n = Math.max(3, Math.round(W / 0.32));
  const shelves = [1.2, 1.6, 2];
  shelves.forEach((y, i) => {
    b.add(new BoxGeometry(W - 0.08, 0.018, 0.28), "glass.clear", { p: [0, y, 0.17] });
    b.add(new BoxGeometry(W - 0.12, 0.012, 0.02), "glow.warm", { p: [0, y - 0.016, 0.26] });
    for (let j = 0; j < n; j++) {
      const lx = -W / 2 + 0.2 + j * ((W - 0.4) / (n - 1));
      const pp = off(p, lx, y + 9e-3, 0.17, ry);
      artGlass(k, pp, (i * 2 + j) % PROFILES.length, ART[(i * 3 + j * 2) % ART.length], 0.8 + (i + j) % 3 * 0.08);
      pts.push(pp);
    }
  });
  for (let j = 0; j < 4; j++) {
    const lx = -W / 2 + 0.25 + j * ((W - 0.5) / 3);
    const pp = off(p, lx, 0.8, 0.24, ry);
    artGlass(k, pp, [0, 2, 1, 4][j], ART[(j * 2 + 5) % ART.length], 1.35);
    pts.push(pp);
  }
  return pts;
}
function pendant(k, x, y, z, ceiling, shade = 3108714) {
  k.bgGeo(new CylinderGeometry(6e-3, 6e-3, ceiling - y - 0.2, 5), "rubber.black", { p: [x, (ceiling + y + 0.2) / 2, z] });
  k.bgGeo(lathe([[0.03, 0.22], [0.06, 0.2], [0.24, 0.03], [0.26, 0], [0.25, 0], [0.22, 0.03], [0.05, 0.19], [0, 0.2]], 20), colorMat(shade, "satin"), { p: [x, y, z] });
  k.bgGeo(new SphereGeometry(0.06, 10, 8), "glow.warm", { p: [x, y, z] });
}
const glassStudio = {
  glassStudio: {
    desc: "Hot-glass studio: glory-hole furnace under a steel extraction hood with a polished marver and blowpipe in its yoke, gaffer's bench with jacks and blocks, annealing oven, frit cart and wall shelves of rainbow frit jars, tool stand, heat shield and quench bucket, pipe rack and warmer; a lit gallery of finished glass with a sales counter and till behind a visitor rail; firebrick dado, pale panels, corrugated steel, warm furnace glow",
    tags: ["glass", "glassblowing", "glass blowing", "hot shop", "furnace", "glory hole", "marver", "blowpipe", "annealer", "frit", "gallery", "studio", "craft", "maker", "indoor"],
    theme: "casual",
    size: [9, 7],
    spots: {
      player: "standing at the gaffer's side of the marver, glory hole ahead-left (feet)",
      work: "hot glass gather at the end of the blowpipe over the marver (~0.98 m)",
      gloryHole: "glory hole mouth centre (heat the piece here)",
      marver: "polished steel marver top centre (roll the gather here)",
      bench: "gaffer's bench arm tops (roll the pipe here, shape with jacks)",
      seat: "gaffer's bench seat (sit point)",
      annealer: "annealing oven door front (put finished pieces in)",
      frit: "frit jar positions: the cart beside the marver first (bench height), then the wall shelf (list, jar bottoms)",
      gallery: "finished-piece slots on the lit gallery shelves and window shelves (list)",
      customer: "visitor at the viewing rail watching the furnace",
      queue: "visitors waiting along the rail towards the sales counter / door",
      ui: "open space above the frit cart, eye height",
      sales: "sales counter top next to the till"
    },
    build(k) {
      const { w, d } = k;
      const H = 4.2;
      const back = -d / 2;
      const left = -w / 2;
      const right = w / 2;
      const PI = Math.PI;
      k.shell({
        h: H,
        wall: 8225418,
        floor: "vc.satin",
        floorGeo: tileFloor(w, d, { tile: 1.5, colors: [9078656, 9670536, 8617849, 10065292], grout: 5591629, gap: 8e-3, seed: k.seed }),
        ceiling: 6975093,
        skirting: "metal.dark"
      });
      if (!k.mr) {
        const brick = (len) => tileFloor(len, 1.1, { tile: [0.23, 0.075], colors: [10110512, 11031098, 9058854, 11886655, 8271140], grout: 4864562, gap: 8e-3, stagger: true, h: 0.02, seed: k.seed + len }).rotateX(Math.PI / 2);
        k.bgGeo(brick(w).translate(0, 0.55, back), "vc.matte");
        k.bgGeo(brick(d).rotateY(Math.PI / 2).translate(left, 0.55, 0), "vc.matte");
        k.bgGeo(brick(d).rotateY(-Math.PI / 2).translate(right, 0.55, 0), "vc.matte");
        for (const [sx, sz, lx, lz] of [[0, back + 0.03, w, 0.06], [left + 0.03, 0, 0.06, d], [right - 0.03, 0, 0.06, d]]) k.bgGeo(new BoxGeometry(lx, 0.05, lz), "metal.dark", { p: [sx, 1.125, sz] });
        const panel = colorMat(14275268, "matte");
        k.bgGeo(new BoxGeometry(w, 1.3, 0.02), panel, { p: [0, 1.8, back + 0.035] });
        k.bgGeo(new BoxGeometry(0.02, 1.3, d), panel, { p: [right - 0.035, 1.8, 0] });
        k.bgGeo(new BoxGeometry(w, 0.05, 0.07), "metal.dark", { p: [0, 2.47, back + 0.04] });
        k.bgGeo(new BoxGeometry(0.07, 0.05, d), "metal.dark", { p: [right - 0.04, 2.47, 0] });
        for (let x = left + 1.5; x < right; x += 1.5) k.bgGeo(new BoxGeometry(0.03, 1.3, 0.03), 12103842, { p: [x, 1.8, back + 0.05] });
      }
      const fP = k.mr ? [-0.6, 0, -0.75] : [-0.3, 0, -1.9];
      const furnace = k.asset("glassFurnace", { p: fP }, { state: { gather: "gather" } });
      furnace?.updateMatrixWorld(true);
      const gh = furnace && anchorPosition(furnace, "gloryHole");
      const ga = furnace && anchorPosition(furnace, "gather");
      const gloryHole = gh ? [gh.x, gh.y, gh.z] : [fP[0] - 0.45, 0.95, fP[2] + 0.32];
      const gather = ga ? [ga.x, ga.y, ga.z] : [fP[0] + 0.5, 0.98, fP[2] + 0.5];
      const marver = [fP[0] + 0.5, 0.9, fP[2]];
      k.spot("work", gather);
      k.spot("gloryHole", gloryHole);
      k.spot("marver", marver);
      if (!k.mr) k.solid([1.9, 1.5, 1.5], [fP[0] - 0.1, 0.75, fP[2] - 0.15]);
      const player = [gather[0] + 0.9, 0, gather[2] + 1.05];
      k.spot("player", player, k.yawTo(player, gather));
      k.lamp([gloryHole[0], gloryHole[1], gloryHole[2] + 0.35], 16742954, k.mr ? 3 : 6, 5, 1.6);
      const cartP = k.mr ? [0.45, 0, -0.95] : [1, 0, -1.85];
      const cartRy = -0.25;
      const cartJars = fritCart(k, cartP, cartRy, 4);
      const benchP = k.mr ? [1.7, 0, -1.2] : [2.45, 0, -0.75];
      const benchRy = PI / 2 + 0.3;
      const arms = gafferBench(k, benchP, benchRy);
      k.spot("bench", arms);
      k.spot("seat", [benchP[0], 0.58, benchP[2]], benchRy);
      if (!k.mr) k.solid([0.9, 0.9, 1.7], [benchP[0], 0.45, benchP[2]]);
      k.asset("blowpipe", { p: off(benchP, 0.35, 0.86, -0.72, benchRy), rx: PI / 2, ry: benchRy }, { state: { gather: "bubble" } });
      const annP = k.mr ? [0.6, 0, -2.1] : [1.75, 0, -2.75];
      const annRy = k.yawTo(annP, player);
      k.asset("kiln", { p: annP, ry: annRy }, { variant: "electric", state: { heat: 0.25 } });
      k.spot("annealer", [annP[0] + Math.sin(annRy) * 0.7, 0.6, annP[2] + Math.cos(annRy) * 0.7]);
      if (!k.mr) k.solid([0.95, 1.1, 0.95], [annP[0], 0.55, annP[2]]);
      k.asset("bucket", { p: k.mr ? [1.3, 0, 0] : [2.75, 0, -2.2] }, { variant: "steel", state: { fill: 0.7 } });
      if (k.mr) {
        k.spotList("frit", cartJars);
        const g1 = off(cartP, 0.17, 0.265, 0, cartRy);
        artGlass(k, g1, 0, ART[0], 0.95);
        const g3 = off(benchP, 0.55, 0.585, 0, benchRy);
        artGlass(k, g3, 1, ART[1]);
        k.spotList("gallery", [g1, g3]);
        k.spot("customer", [-1.6, 0, 0.5], PI / 2);
        k.spotList("queue", [[-1.9, 0, 1], [-2.1, 0, 1.5]]);
        k.spot("ui", [cartP[0], 1.5, cartP[2] - 0.2]);
        k.spot("sales", [g3[0], g3[1], g3[2]]);
        k.hemi(16773344, 5917246, 1);
        k.sun(16773856, 1.4, [0.4, 1, 0.6], { span: 3 });
        return;
      }
      k.spotList("frit", [...cartJars, ...fritShelf(k, 0.55, back + 0.02, 3, 9, 0, 1.3)]);
      k.spot("ui", [1, 1.7, -2.1]);
      hood(k, fP[0] - 0.45, fP[2] - 0.05, 2.35, H);
      for (const z of [-2.6, -0.6, 1.4]) {
        k.bgGeo(new BoxGeometry(w, 0.08, 0.08), "metal.dark", { p: [0, H - 0.25, z] });
        k.bgGeo(new BoxGeometry(w, 0.06, 0.06), "metal.dark", { p: [0, H - 0.65, z] });
        for (let x = left + 0.5, i = 0; x < right; x += 1, i++) k.bgGeo(new BoxGeometry(0.04, 0.56, 0.04), "metal.dark", { p: [x, H - 0.45, z], r: [0, 0, (i % 2 ? 1 : -1) * 0.6] });
        for (const x of [-2.6, 1.6]) {
          k.bgGeo(new BoxGeometry(1.3, 0.04, 0.09), "metal.brushed", { p: [x, H - 0.75, z] });
          k.bgGeo(new BoxGeometry(1.26, 0.03, 0.06), "glow.warm", { p: [x, H - 0.785, z] });
        }
      }
      const ribY = 2.5 + (H - 2.5) / 2;
      const ribH = H - 2.5;
      for (let x = left + 0.08; x < right; x += 0.16) k.bgGeo(new BoxGeometry(0.05, ribH, 0.025), 9343899, { p: [x, ribY, back + 0.012] });
      for (let z = back + 0.08; z < d / 2; z += 0.16) k.bgGeo(new BoxGeometry(0.025, ribH, 0.05), 9343899, { p: [right - 0.012, ribY, z] });
      k.geo(rbox(3.2, 0.012, 2.6, 4e-3), "metal.dark", { p: [fP[0] + 0.1, 6e-3, fP[2] + 0.35] });
      for (const z of [-1.4, -0.3, 0.8]) {
        k.bgGeo(new BoxGeometry(0.04, 2.3, 0.95), colorMat(14478335, "glow"), { p: [left + 0.01, 2.45, z] });
        k.geo(new BoxGeometry(0.08, 2.4, 0.06), "metal.dark", { p: [left + 0.04, 2.45, z - 0.5] });
        k.geo(new BoxGeometry(0.08, 2.4, 0.06), "metal.dark", { p: [left + 0.04, 2.45, z + 0.5] });
        for (const y of [1.3, 2.05, 2.8, 3.6]) k.geo(new BoxGeometry(0.07, 0.05, 1), "metal.dark", { p: [left + 0.04, y, z] });
        k.geo(new BoxGeometry(0.06, 2.3, 0.03), "metal.dark", { p: [left + 0.04, 2.45, z] });
      }
      const gal = [];
      for (const [i, y] of [1.72, 2.12].entries()) {
        k.geo(new BoxGeometry(0.24, 0.02, 3.2), "glass.clear", { p: [left + 0.16, y, -0.3] });
        for (let j = 0; j < 6; j++) {
          const z = -1.6 + j * 0.55 + i % 2 * 0.14;
          artGlass(k, [left + 0.16, y + 0.01, z], (i * 3 + j * 2) % PROFILES.length, ART[(i * 4 + j) % ART.length], 0.9 + (i + j) % 3 * 0.12);
          gal.push([left + 0.16, y + 0.01, z]);
        }
      }
      for (const z of [-1.85, 1.25]) k.geo(new BoxGeometry(0.03, 0.5, 0.03), "metal.dark", { p: [left + 0.16, 1.95, z] });
      const runW = 1.9;
      const runP = [left + 0.1 + runW / 2, 0, back + 0.02];
      gal.unshift(...galleryRun(k, runP, 0, runW));
      const riserP = [left + 1, 0, back + 1.35];
      const riser = k.asset("displayTable", { p: riserP, ry: 0.35 }, { variant: "riser" });
      riser?.updateMatrixWorld(true);
      for (const [t, kind, col] of [["tier0", 1, ART[2]], ["tier1", 0, ART[6]], ["tier2", 2, ART[0]]]) {
        const a = riser && anchorPosition(riser, t);
        if (!a) continue;
        artGlass(k, [a.x, a.y, a.z], kind, col, 1.6);
        gal.unshift([a.x, a.y, a.z]);
      }
      k.spotList("gallery", gal);
      k.asset("signboard", { p: [runP[0], 2.75, back + 0.02] }, { variant: "blade", params: { text: "GALLERY" } });
      pendant(k, left + 1, 2.75, back + 1.3, H, 12092975);
      pendant(k, left + 1, 2.75, -0.1, H, 12092975);
      k.lamp([left + 1.2, 2.55, back + 1.6], 16766112, 6, 6.5, 1.4);
      const counterP = [left + 1, 0, -0.2];
      const counter = k.asset("shopCounter", { p: counterP, ry: PI / 2 }, { variant: "short" });
      counter?.updateMatrixWorld(true);
      const reg = counter && anchorPosition(counter, "register");
      const top = counter && anchorPosition(counter, "top");
      const regP = reg ? [reg.x, reg.y, reg.z] : [counterP[0], 0.95, counterP[2] - 0.35];
      k.asset("cashRegister", { p: regP, ry: -PI / 2 }, { variant: "retro" });
      const topP = top ? [top.x, top.y, top.z] : [counterP[0], 0.95, counterP[2]];
      k.spot("sales", [topP[0], topP[1], topP[2] + 0.25]);
      artGlass(k, [topP[0] + 0.05, topP[1], topP[2] + 0.3], 3, ART[3], 1.3);
      artGlass(k, [topP[0] - 0.08, topP[1], topP[2] + 0.45], 1, ART[7], 0.9);
      k.geo(rbox(0.2, 0.015, 0.14, 4e-3), "paper.white", { p: [topP[0], topP[1] + 8e-3, topP[2] + 0.05] });
      if (!k.mr) k.solid([0.7, 1, 1.3], [counterP[0], 0.5, counterP[2]], false);
      const railX = -2.1;
      for (const z of [-2.4, -1.4, -0.4, 0.6, 1.6]) {
        k.geo(new CylinderGeometry(0.03, 0.03, 1, 10), "metal.brass", { p: [railX, 0.5, z] });
        k.geo(new CylinderGeometry(0.12, 0.14, 0.04, 16), "metal.dark", { p: [railX, 0.02, z] });
      }
      k.geo(rod([railX, 1, -2.4], [railX, 1, 1.6], 0.025, 0.025, 10), "metal.brass");
      k.geo(rod([railX, 0.55, -2.4], [railX, 0.55, 1.6], 0.012, 0.012, 6), "metal.dark");
      k.solid([0.1, 1, 4], [railX, 0.5, -0.4], false);
      k.spot("customer", [railX - 0.45, 0, -1.5], PI / 2);
      k.spotList("queue", [[railX - 0.5, 0, 0.45], [railX - 0.55, 0, 1.1], [railX - 0.6, 0, 1.8], [railX - 1, 0, 2.5]]);
      k.asset("signboard", { p: [railX - 0.6, 0, 2.7], ry: 0.5 }, { variant: "aFrame", params: { text: "HOT GLASS" } });
      const rackX = fP[0] - 1.45;
      k.geo(rbox(0.8, 0.05, 0.08, 6e-3), "metal.dark", { p: [rackX, 1.25, back + 0.2] });
      k.geo(rbox(0.8, 0.04, 0.25, 6e-3), "metal.dark", { p: [rackX, 0.02, back + 0.35] });
      const pipes = [];
      for (let i = 0; i < 6; i++) pipes.push({ p: [rackX - 0.33 + i * 0.13, 0.04, back + 0.42], rx: -0.15 });
      k.instances("blowpipe", pipes, { state: { gather: "none" } });
      const pwX = fP[0] - 1.35;
      const pwZ = fP[2] + 0.75;
      k.geo(rbox(0.3, 0.5, 0.9, 0.01), "metal.dark", { p: [pwX, 0.6, pwZ] });
      k.geo(new BoxGeometry(0.06, 0.02, 0.8), "glow.hot", { p: [pwX, 0.855, pwZ] });
      for (const sz of [-0.38, 0.38]) k.geo(new BoxGeometry(0.04, 0.35, 0.04), "metal.dark", { p: [pwX, 0.175, pwZ + sz] });
      k.geo(rod([pwX - 0.05, 0.87, pwZ - 0.2], [pwX + 0.6, 0.95, pwZ - 0.2], 0.012, 0.012, 8), "metal.steel");
      k.geo(rod([pwX - 0.05, 0.87, pwZ + 0.15], [pwX + 0.55, 0.93, pwZ + 0.25], 0.012, 0.012, 8), "metal.steel");
      toolStand(k, [3.4, 0, -2.85], -0.5);
      heatShield(k, [3.3, 0, -1.7], -PI / 2 + 0.4);
      k.asset("barrel", { p: [right - 0.45, 0, back + 0.45] }, { variant: "drum" });
      k.asset("fireExtinguisher", { p: [right - 0.25, 0, 0] }, { variant: "co2" });
      k.asset("wallClock", { p: [-1, 2.9, back + 0.04] }, { variant: "station" });
      k.asset("signboard", { p: [rackX, 1.55, back + 0.02] }, { variant: "blade", params: { text: "HOT\nGLASS" } });
      k.asset("workbench", { p: [right - 0.42, 0, 1.9], ry: -PI / 2 }, { variant: "steel" });
      artGlass(k, [right - 0.5, 0.9, 1.75], 0, ART[4], 1.2);
      artGlass(k, [right - 0.45, 0.9, 2.15], 1, ART[5]);
      for (const x of [fP[0] - 1.25, fP[0] + 0.55]) {
        k.geo(new BoxGeometry(0.34, 0.44, 0.01), 15909424, { p: [x, 1.95, back + 0.05] });
        k.geo(new BoxGeometry(0.28, 0.08, 0.012), 1710618, { p: [x, 2.09, back + 0.05] });
        k.geo(new CylinderGeometry(0.1, 0.1, 0.012, 3).rotateX(PI / 2).rotateZ(PI), 1710618, { p: [x, 1.87, back + 0.053] });
      }
      for (const [sx, sz, lx, lz] of [[0, 0.95, 2.6, 0.05], [-1.3, 0.35, 0.05, 1.25], [1.3, 0.35, 0.05, 1.25]])
        k.geo(new BoxGeometry(lx, 4e-3, lz), 13148702, { p: [fP[0] + sx + 0.1, 0.014, fP[2] + sz] });
      pendant(k, 0.9, H - 1.42, -1.4, H);
      pendant(k, 2.4, H - 1.42, -0.9, H);
      k.lamp([1.4, H - 1.6, -1.2], 16765082, 6, 7.5, 1.4);
      k.env({ sky: 14213870, horizon: 15259324, ground: 6968646, background: 2763568, fog: null, ibl: 0.7 });
      k.hemi(15787736, 6967360, 1.05);
      k.sun(16773340, 1.3, [-0.8, 0.9, 0.3], { span: 6 });
    }
  }
};
export {
  glassStudio
};
