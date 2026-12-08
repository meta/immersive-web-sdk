/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BoxGeometry, CylinderGeometry, SphereGeometry, TorusGeometry } from "@iwsdk/core";
import { anchorPosition } from "../asset.js";
import { lathe, rbox } from "../core.js";
import { tileFloor } from "../kit-ctx.js";
import { colorMat } from "../look.js";
import { labelPlate } from "../parts/controls.js";
const PI = Math.PI;
const DARK = 1909537;
const GREEN = 3099198;
const CHAIR = "cafe";
function mug(k, p, look) {
  k.geo(lathe([[0.036, 0], [0.04, 4e-3], [0.042, 0.09], [0.038, 0.09], [0.035, 0.012], [0, 0.012]], 10), look, { p });
  k.geo(new TorusGeometry(0.025, 7e-3, 4, 8, PI), look, { p: [p[0] + 0.04, p[1] + 0.045, p[2]], r: [0, 0, -PI / 2] });
}
function saucerCup(k, p, r, look = "ceramic.white") {
  k.geo(new CylinderGeometry(r * 1.7, r * 1.3, 8e-3, 14), look, { p: [p[0], p[1] + 4e-3, p[2]] });
  k.geo(lathe([[r * 0.6, 0], [r, r * 0.9], [r * 0.92, r * 0.9], [r * 0.55, r * 0.12], [0, r * 0.12]], 12), look, { p: [p[0], p[1] + 8e-3, p[2]] });
  k.geo(new CylinderGeometry(r * 0.9, r * 0.9, 3e-3, 12), "liquid.coffee", { p: [p[0], p[1] + 8e-3 + r * 0.78, p[2]] });
  k.geo(new TorusGeometry(r * 0.38, r * 0.1, 4, 6, PI), look, { p: [p[0] + r * 0.95, p[1] + 8e-3 + r * 0.5, p[2]], r: [0, 0, -PI / 2] });
}
function beanJar(k, p, h) {
  k.geo(new CylinderGeometry(0.06, 0.06, h * 0.8, 12), "liquid.coffee", { p: [p[0], p[1] + h * 0.4, p[2]] });
  k.geo(new CylinderGeometry(0.066, 0.066, h, 12, 1, true), "glass.clear", { p: [p[0], p[1] + h / 2, p[2]] });
  k.geo(new CylinderGeometry(0.07, 0.07, 0.03, 12), "wood.mid", { p: [p[0], p[1] + h + 0.015, p[2]] });
}
function tipJar(k, p) {
  k.geo(new CylinderGeometry(0.055, 0.05, 0.14, 12, 1, true), "glass.clear", { p: [p[0], p[1] + 0.07, p[2]] });
  k.geo(new CylinderGeometry(0.05, 0.05, 4e-3, 12), "glass.clear", { p: [p[0], p[1] + 2e-3, p[2]] });
  k.geo(new BoxGeometry(0.06, 0.05, 0.03), GREEN, { p: [p[0], p[1] + 0.03, p[2]], r: [0.3, 0.5, 0] });
}
function artPrint(k, p, fw, fh, cols, side = 1) {
  k.geo(new BoxGeometry(0.03, fh, fw), "wood.dark", { p });
  k.geo(new BoxGeometry(6e-3, fh - 0.08, fw - 0.08), "ceramic.white", { p: [p[0] + side * 0.017, p[1], p[2]] });
  k.geo(new BoxGeometry(6e-3, fh * 0.45, fw * 0.6), cols[0], { p: [p[0] + side * 0.02, p[1] + fh * 0.1, p[2]] });
  k.geo(new CylinderGeometry(fw * 0.18, fw * 0.14, 6e-3, 16), cols[1], { p: [p[0] + side * 0.024, p[1] + fh * 0.05, p[2]], r: [0, 0, PI / 2] });
  k.geo(new BoxGeometry(6e-3, fh * 0.08, fw * 0.6), cols[2], { p: [p[0] + side * 0.02, p[1] - fh * 0.27, p[2]] });
}
function clock(k, p) {
  k.geo(new CylinderGeometry(0.17, 0.17, 0.04, 20), "wood.dark", { p, r: [PI / 2, 0, 0] });
  k.geo(new CylinderGeometry(0.15, 0.15, 0.01, 20), "ceramic.white", { p: [p[0], p[1], p[2] - 0.022], r: [PI / 2, 0, 0] });
  k.geo(new BoxGeometry(0.012, 0.1, 5e-3), DARK, { p: [p[0] + 0.02, p[1] + 0.04, p[2] - 0.03], r: [0, 0, -0.5] });
  k.geo(new BoxGeometry(0.01, 0.07, 5e-3), DARK, { p: [p[0] - 0.03, p[1] + 0.01, p[2] - 0.03], r: [0, 0, 1.9] });
}
function pendant(k, x, z, ceiling, drop) {
  const y = ceiling - drop;
  k.geo(new CylinderGeometry(5e-3, 5e-3, drop, 5), DARK, { p: [x, ceiling - drop / 2, z] });
  k.geo(lathe([[0.015, 0.16], [0.03, 0.155], [0.12, 0.05], [0.15, 0], [0.145, 0], [0.11, 0.045], [0.025, 0.15], [0, 0.152]], 14), "metal.brass", { p: [x, y - 0.16, z] });
  k.geo(new SphereGeometry(0.045, 10, 8), "glow.warm", { p: [x, y - 0.15, z] });
}
function cupStack(k, p, n, r, look) {
  const h = 0.11 + n * 0.012;
  k.geo(new CylinderGeometry(r, r * 0.72, h, 14), look, { p: [p[0], p[1] + h / 2, p[2]] });
  for (let i = 0; i < n; i += 3) k.geo(new CylinderGeometry(r + 3e-3, r + 3e-3, 4e-3, 14), look, { p: [p[0], p[1] + h - i * 0.012, p[2]] });
}
function barCounter(k, cx, cz, len, h = 0.95, dep = 0.66) {
  const fz = cz - dep / 2;
  k.geo(new BoxGeometry(len, h - 0.04, dep - 0.04), "wood.dark", { p: [cx, (h - 0.04) / 2, cz] });
  k.geo(rbox(len + 0.06, 0.04, dep + 0.06, 0.012), "stone.marble", { p: [cx, h - 0.02, cz - 0.02] });
  k.geo(new BoxGeometry(len - 0.02, 0.1, 0.02), DARK, { p: [cx, 0.05, fz - 5e-3] });
  for (let x = cx - len / 2 + 0.05; x < cx + len / 2 - 0.02; x += 0.07) k.geo(new BoxGeometry(0.05, h - 0.2, 0.02), "wood.mid", { p: [x, 0.1 + (h - 0.2) / 2, fz - 0.012] });
  k.geo(rbox(len, 0.05, 0.03, 8e-3), "wood.dark", { p: [cx, h - 0.09, fz - 0.02] });
  k.geo(new CylinderGeometry(0.022, 0.022, len - 0.1, 10), "metal.brass", { p: [cx, 0.22, fz - 0.17], r: [0, 0, PI / 2] });
  for (let x = cx - len / 2 + 0.15; x < cx + len / 2; x += 1.1) k.geo(new BoxGeometry(0.03, 0.03, 0.16), "metal.brass", { p: [x, 0.22, fz - 0.09] });
  const sz = cz + dep / 2;
  k.geo(new BoxGeometry(len - 0.08, h - 0.2, 0.01), DARK, { p: [cx, 0.1 + (h - 0.2) / 2, sz - 0.06] });
  for (const y of [0.12, 0.45]) k.geo(new BoxGeometry(len - 0.08, 0.025, 0.36), "wood.mid", { p: [cx, y, sz - 0.2] });
  k.solid([len, h, dep], [cx, h / 2, cz]);
}
function menuBoard(k, p, ry, w, h, title) {
  const s = Math.sin(ry);
  const c = Math.cos(ry);
  const at = (dx, dy, dz) => [p[0] + dx * c + dz * s, p[1] + dy, p[2] - dx * s + dz * c];
  const r = [0, ry, 0];
  k.geo(rbox(w + 0.08, h + 0.08, 0.04, 0.01), "wood.dark", { p: at(0, 0, 0.02), r });
  k.geo(new BoxGeometry(w, h, 0.01), DARK, { p: at(0, 0, 0.045), r });
  const titleH = Math.min(0.16, h * 0.18);
  const top = h / 2 - titleH - 0.06;
  const bottom = -h / 2 + 0.07;
  const cols = 2;
  const colW = (w - 0.16) / cols;
  const lh = Math.max(0.012, h * 0.022);
  for (let ci = 0; ci < cols; ci++) {
    const x0 = -w / 2 + 0.08 + ci * colW;
    k.geo(new BoxGeometry(colW * 0.45, lh * 1.8, 4e-3), "food.lemon", { p: at(x0 + colW * 0.25, top, 0.052), r });
    for (let i = 0; i < 5; i++) {
      const y = top - (i + 1) * ((top - bottom) / 5.3);
      const lw = colW * (0.38 + (i * 37 + ci * 11) % 7 * 0.045);
      k.geo(new BoxGeometry(lw, lh, 4e-3), "ceramic.white", { p: at(x0 + lw / 2, y, 0.052), r });
      k.geo(new BoxGeometry(colW * 0.12, lh, 4e-3), "ceramic.white", { p: at(x0 + colW * 0.82, y, 0.052), r });
    }
  }
  const lb = k.b.at({ p: at(0, h / 2 - titleH / 2 - 0.04, 0.052), r });
  labelPlate(lb, { w: w * 0.8, h: titleH, text: title, bg: "#1d2321", fg: "#f4efe2", plate: false });
}
function pastryBit(k, p, kind, ry = 0) {
  const [x, y, z] = p;
  switch (kind % 5) {
    case 0:
      k.geo(new TorusGeometry(0.04, 0.019, 5, 9, PI * 0.95), "food.bread", { p: [x, y + 0.017, z], r: [PI / 2, 0, ry] });
      break;
    case 1:
      k.geo(new CylinderGeometry(0.034, 0.027, 0.04, 9), "paper.kraft", { p: [x, y + 0.02, z] });
      k.geo(new SphereGeometry(0.041, 9, 5, 0, PI * 2, 0, PI / 2), "liquid.coffee", { p: [x, y + 0.038, z] });
      break;
    case 2:
      k.geo(new TorusGeometry(0.032, 0.016, 5, 10), "food.strawberry", { p: [x, y + 0.016, z], r: [PI / 2, 0, 0] });
      break;
    case 3:
      k.geo(new CylinderGeometry(0.04, 0.036, 0.022, 10), "food.bread", { p: [x, y + 0.011, z] });
      k.geo(new CylinderGeometry(0.033, 0.033, 8e-3, 10), "food.strawberry", { p: [x, y + 0.024, z] });
      break;
    default:
      k.geo(new CylinderGeometry(0.042, 0.042, 0.03, 10), "food.bread", { p: [x, y + 0.015, z] });
      k.geo(new CylinderGeometry(0.036, 0.036, 4e-3, 10), "ceramic.white", { p: [x, y + 0.031, z] });
  }
}
function pastryCase(k, cx, cz) {
  const W = 1.25;
  k.geo(rbox(W, 0.85, 0.6, 0.01), "wood.dark", { p: [cx, 0.425, cz] });
  k.geo(new BoxGeometry(W - 0.1, 0.62, 0.015), GREEN, { p: [cx, 0.46, cz - 0.305] });
  k.geo(new BoxGeometry(W - 0.02, 0.1, 0.015), DARK, { p: [cx, 0.05, cz - 0.305] });
  k.geo(rbox(W + 0.02, 0.03, 0.62, 8e-3), "stone.marble", { p: [cx, 0.865, cz] });
  k.geo(rbox(W + 0.02, 0.03, 0.3, 8e-3), "wood.dark", { p: [cx, 1.145, cz + 0.16] });
  const ang = Math.atan2(0.31, 0.25);
  k.geo(new BoxGeometry(W - 0.02, 0.4, 8e-3), "glass.clear", { p: [cx, 1.005, cz - 0.145], r: [ang, 0, 0] });
  for (const sx of [-1, 1]) k.geo(new BoxGeometry(8e-3, 0.25, 0.58), "glass.clear", { p: [cx + sx * (W / 2 - 0.01), 1, cz] });
  k.geo(new BoxGeometry(W - 0.02, 0.25, 8e-3), "glass.clear", { p: [cx, 1, cz + 0.29] });
  k.geo(new BoxGeometry(W - 0.06, 8e-3, 0.28), "glass.clear", { p: [cx, 1, cz + 0.13] });
  k.geo(new BoxGeometry(W, 0.02, 0.02), "metal.brass", { p: [cx, 0.89, cz - 0.3] });
  for (const sx of [-1, 1]) k.geo(new BoxGeometry(0.018, 0.27, 0.018), "metal.brass", { p: [cx + sx * (W / 2 - 0.01), 1, cz + 0.29] });
  k.geo(new BoxGeometry(W - 0.1, 0.012, 0.02), "glow.warm", { p: [cx, 1.125, cz + 0.03] });
  for (let i = 0; i < 8; i++) {
    const x = cx - W / 2 + 0.12 + i * ((W - 0.24) / 7);
    pastryBit(k, [x, 0.88, cz - 0.12 + i % 2 * 0.1], Math.floor(i / 2), i * 0.7);
    pastryBit(k, [x, 1.004, cz + 0.12 - i % 2 * 0.06], Math.floor(i / 2) + 2, i * 1.3);
  }
  return 1.16;
}
function knockBox(k, p) {
  k.geo(rbox(0.17, 0.11, 0.14, 0.015), "metal.brushed", { p: [p[0], p[1] + 0.055, p[2]] });
  k.geo(new BoxGeometry(0.15, 0.01, 0.12), "liquid.coffee", { p: [p[0], p[1] + 0.106, p[2]] });
  k.geo(new CylinderGeometry(0.014, 0.014, 0.17, 8), DARK, { p: [p[0], p[1] + 0.115, p[2]], r: [0, 0, PI / 2] });
}
function cloche(k, p) {
  k.geo(new CylinderGeometry(0.16, 0.16, 0.015, 18), "wood.mid", { p: [p[0], p[1] + 75e-4, p[2]] });
  for (let i = 0; i < 4; i++) pastryBit(k, [p[0] + Math.cos(i * 1.6) * 0.07, p[1] + 0.015, p[2] + Math.sin(i * 1.6) * 0.07], i, i);
  k.geo(new SphereGeometry(0.14, 14, 6, 0, PI * 2, 0, PI / 2), "glass.clear", { p: [p[0], p[1] + 0.015, p[2]], s: [1, 1.15, 1] });
  k.geo(new SphereGeometry(0.018, 8, 5), "metal.brass", { p: [p[0], p[1] + 0.18, p[2]] });
}
function syrup(k, p, look) {
  k.geo(lathe([[0.035, 0], [0.035, 0.17], [0.015, 0.21], [0.012, 0.23], [0, 0.23]], 8), look, { p });
  k.geo(new CylinderGeometry(0.036, 0.036, 0.06, 8), "ceramic.white", { p: [p[0], p[1] + 0.08, p[2]] });
  k.geo(new CylinderGeometry(5e-3, 5e-3, 0.07, 5), "metal.brushed", { p: [p[0], p[1] + 0.265, p[2]] });
  k.geo(new BoxGeometry(0.05, 0.012, 0.015), "metal.brushed", { p: [p[0] - 0.015, p[1] + 0.3, p[2]] });
}
function coffeeBag(k, p, label, ry) {
  k.geo(rbox(0.13, 0.2, 0.07, 0.015), "paper.kraft", { p: [p[0], p[1] + 0.1, p[2]], r: [0, ry, 0] });
  k.geo(new BoxGeometry(0.135, 0.025, 0.04), "paper.kraft", { p: [p[0], p[1] + 0.21, p[2]], r: [0, ry, 0] });
  k.geo(new BoxGeometry(0.08, 0.08, 4e-3), label, { p: [p[0] - Math.sin(ry) * 0.036, p[1] + 0.1, p[2] - Math.cos(ry) * 0.036], r: [0, ry, 0] });
}
function togo(k, p, look = "ceramic.white") {
  k.geo(lathe([[0.03, 0], [0.042, 0.13], [0, 0.13]], 10), look, { p });
  k.geo(new CylinderGeometry(0.04, 0.036, 0.045, 10, 1, true), "paper.kraft", { p: [p[0], p[1] + 0.07, p[2]] });
  k.geo(new CylinderGeometry(0.038, 0.045, 0.018, 10), DARK, { p: [p[0], p[1] + 0.139, p[2]] });
}
function cupRack(k, p, len) {
  for (const y of [0, 0.2]) k.geo(rbox(len, 0.02, 0.22, 5e-3), "wood.mid", { p: [p[0], p[1] + y + 0.01, p[2]] });
  for (const sx of [-1, 1]) k.geo(new BoxGeometry(0.02, 0.22, 0.22), "wood.mid", { p: [p[0] + sx * (len / 2 - 0.01), p[1] + 0.11, p[2]] });
  for (const y of [0.02, 0.22])
    for (let x = -len / 2 + 0.07; x < len / 2 - 0.04; x += 0.1)
      for (const dz of [-0.05, 0.05]) k.geo(lathe([[0.042, 0], [0.036, 0.08], [0, 0.08]], 9), dz < 0 ? "ceramic.white" : "ceramic.celadon", { p: [p[0] + x, p[1] + y, p[2] + dz] });
}
function pourOver(k, p) {
  k.geo(rbox(0.36, 0.02, 0.14, 5e-3), "wood.mid", { p: [p[0], p[1] + 0.2, p[2]] });
  for (const sx of [-0.17, 0.17]) k.geo(new BoxGeometry(0.02, 0.2, 0.12), "wood.mid", { p: [p[0] + sx, p[1] + 0.1, p[2]] });
  for (const sx of [-0.08, 0.08]) {
    k.geo(lathe([[0.05, 0], [0.055, 0.06], [0.03, 0.12], [0, 0.12]], 10), "glass.clear", { p: [p[0] + sx, p[1], p[2]] });
    k.geo(new CylinderGeometry(0.05, 0.05, 0.035, 10), "liquid.coffee", { p: [p[0] + sx, p[1] + 0.02, p[2]] });
    k.geo(lathe([[0.02, 0], [0.06, 0.08], [0.055, 0.08], [0, 0.01]], 10), "ceramic.white", { p: [p[0] + sx, p[1] + 0.21, p[2]] });
  }
}
const coffeeBar = {
  coffeeBar: {
    desc: "Neighbourhood espresso bar: marble-topped slatted counter with espresso machine, grinder and cup stacks, lit glass pastry case, hanging chalk menu, pickup ledge, stocked back bar with syrups, cup rack and retail beans, storefront windows, bistro tables, warm brass pendants",
    tags: ["coffee", "cafe", "espresso", "barista", "latte", "pastry", "bakery", "counter", "shop", "indoor"],
    theme: "cozyWood",
    size: [8, 7],
    spots: {
      player: "barista position behind the counter, facing the espresso machine (yaw toward customers)",
      work: "espresso machine cup spot on the drip tray",
      customer: "customer at the till, in front of the counter (on the ORDER HERE floor decal)",
      queue: "line from the till toward the front door (brass floor dots)",
      ui: "panel space above the counter, left of the machine, eye height",
      machine: "espresso machine group head (portafilter)",
      grinder: "coffee grinder chute",
      cups: "cup stack top surface on the counter (fresh cups come from here)",
      milk: "milk jug spot beside the machine",
      pickup: "pickup ledge top at the left end of the counter, under the PICK UP sign (finished drinks go here)",
      pastry: "pastry case top / serving point (staff side); in MR the glass cloche on the side cart",
      till: "cash register display",
      menu: "centre of the hanging double-sided chalk menu over the till (MR: panel point above the counter, left of the ui spot)",
      tables: "cafe table tops (seated customers, deliveries)",
      seats: "feet positions for seated customers (one per chair / stool)",
      door: "front door centre"
    },
    build(k) {
      const { w, d } = k;
      const H = 3.2;
      const front = -d / 2;
      const back = d / 2;
      const cz = k.mr ? 0 : 1.15;
      const counterTop = 0.95;
      const L = k.mr ? 2 : 4.6;
      const cx = k.mr ? 0 : -0.75;
      k.shell({
        h: H,
        wall: 15655628,
        floor: "vc.satin",
        floorGeo: tileFloor(w, d, { tile: 0.4, colors: [15327697, 14998731], grout: 10129796, gap: 4e-3, seed: k.seed }),
        ceiling: 15259320,
        skirting: "wood.dark",
        wainscot: { look: GREEN, h: 1.1 }
      });
      if (!k.mr) {
        const T = 0.4;
        for (let iz = 0; iz * T < d - 0.01; iz++)
          for (let ix = iz % 2; ix * T < w - 0.01; ix += 2) k.geo(new BoxGeometry(T - 6e-3, 2e-3, T - 6e-3), DARK, { p: [-w / 2 + ix * T + T / 2, 1e-3, -d / 2 + iz * T + T / 2] });
      }
      barCounter(k, cx, cz, L);
      const topZ = cz + 0.05;
      const machine = k.asset("espressoMachine", { p: [0, counterTop, topZ] }, { state: { brewing: true } });
      machine?.updateMatrixWorld(true);
      k.root.updateMatrixWorld(true);
      const cupP = machine && anchorPosition(machine, "cup");
      const groupP = machine && anchorPosition(machine, "group");
      k.spot("work", cupP ? [cupP.x, cupP.y, cupP.z] : [0, counterTop + 0.02, topZ + 0.15]);
      k.spot("machine", groupP ? [groupP.x, groupP.y, groupP.z] : [0, counterTop + 0.2, topZ + 0.1]);
      const grinder = k.asset("coffeeGrinder", { p: [-0.48, counterTop, topZ + 0.05], ry: PI });
      grinder?.updateMatrixWorld(true);
      const spout = grinder && anchorPosition(grinder, "spout");
      k.spot("grinder", spout ? [spout.x, spout.y, spout.z] : [-0.48, counterTop + 0.15, topZ + 0.1]);
      k.asset("milkJug", { p: [0.36, counterTop, topZ + 0.18], ry: 2.2 }, { state: { fill: 0.7 } });
      k.spot("milk", [0.36, counterTop, topZ + 0.18]);
      knockBox(k, [-0.22, counterTop, topZ + 0.15]);
      cupStack(k, [0.62, counterTop, topZ - 0.05], 12, 0.045, "ceramic.white");
      cupStack(k, [0.74, counterTop, topZ - 0.08], 9, 0.045, "paper.kraft");
      cupStack(k, [0.68, counterTop, topZ + 0.07], 7, 0.04, "ceramic.white");
      k.spot("cups", [0.62, counterTop + 0.26, topZ - 0.05]);
      if (!k.mr) for (let i = 0; i < 3; i++) saucerCup(k, [-0.85 + i * 0.13, counterTop, topZ + 0.15], 0.045, "ceramic.celadon");
      for (const x of [-0.1, 0.02, 0.14]) saucerCup(k, [x, counterTop + 0.46, topZ - 0.02], 0.032);
      if (k.mr) {
        k.asset("cashRegister", { p: [-0.72, counterTop, topZ + 0.05] }, { variant: "tablet" });
        k.spot("till", [-0.72, counterTop + 0.12, topZ + 0.05]);
        k.geo(rbox(0.36, 0.015, 0.22, 6e-3), "wood.light", { p: [-0.75, counterTop + 75e-4, topZ - 0.22] });
        k.geo(new BoxGeometry(0.2, 0.08, 6e-3), "wood.dark", { p: [-0.75, counterTop + 0.055, topZ - 0.32] });
        labelPlate(k.b.at({ p: [-0.75, counterTop + 0.055, topZ - 0.324], r: [0, PI, 0] }), { w: 0.18, h: 0.06, text: "PICK UP", bg: "#f2c66d", fg: "#2a1f18", plate: false });
        labelPlate(k.b.at({ p: [-0.75, counterTop + 0.055, topZ - 0.316] }), { w: 0.18, h: 0.06, text: "PICK UP", bg: "#f2c66d", fg: "#2a1f18", plate: false });
        k.spot("pickup", [-0.75, counterTop + 0.015, topZ - 0.22]);
        const sx = 1.3;
        const sz = cz + 0.45;
        k.geo(rbox(0.5, 0.86, 0.6, 0.01), "wood.dark", { p: [sx, 0.43, sz] });
        k.geo(rbox(0.54, 0.035, 0.64, 0.01), "stone.marble", { p: [sx, 0.88, sz] });
        for (let x = sx - 0.21; x < sx + 0.22; x += 0.07) k.geo(new BoxGeometry(0.05, 0.7, 0.02), "wood.mid", { p: [x - 0, 0.45, sz - 0.31] });
        cloche(k, [sx, 0.9, sz - 0.05]);
        k.spot("pastry", [sx, 0.92, sz - 0.05]);
        cupStack(k, [sx + 0.12, 0.9, sz + 0.2], 6, 0.04, "paper.kraft");
        syrup(k, [sx - 0.15, 0.9, sz + 0.2], "glass.amber");
        syrup(k, [sx - 0.06, 0.9, sz + 0.22], "food.strawberry");
        k.spot("player", [0, 0, cz + 0.75], PI);
        k.spot("customer", [0.3, 0, cz - 0.9], 0);
        k.spotList("queue", k.line([0.6, 0, cz - 1.6], [0.3, 0, -0.6], 3));
        k.spot("ui", [-0.55, 1.4, cz + 0.1]);
        k.spot("menu", [-1.05, 1.75, cz - 0.05]);
        k.spotList("tables", [[sx, 0.9, sz]]);
        k.spotList("seats", [[0.6, 0, cz - 0.9]]);
        k.spot("door", [0.5, 0, cz - 2.2]);
        k.hemi(16773856, 8413248, 1);
        k.sun(16773336, 1.5, [0.4, 1, 0.6], { span: 2.5 });
        return;
      }
      k.spot("player", [0, 0, cz + 0.95], PI);
      const px = cx - L / 2 + 0.45;
      k.geo(rbox(0.8, 0.035, 0.32, 0.01), "wood.light", { p: [px, 1.22, cz - 0.2] });
      for (const sx of [-0.35, 0.35]) k.geo(new CylinderGeometry(0.012, 0.012, 0.27, 8), "metal.brass", { p: [px + sx, 1.085, cz - 0.2] });
      for (const sx of [-0.2, 0.2]) k.geo(new CylinderGeometry(6e-3, 6e-3, 0.17, 5), "metal.brass", { p: [px + sx, 1.33, cz - 0.2] });
      k.geo(rbox(0.58, 0.18, 0.025, 6e-3), "wood.dark", { p: [px, 1.5, cz - 0.2] });
      labelPlate(k.b.at({ p: [px, 1.5, cz - 0.214], r: [0, PI, 0] }), { w: 0.54, h: 0.14, text: "PICK UP", bg: "#f2c66d", fg: "#2a1f18", plate: false });
      labelPlate(k.b.at({ p: [px, 1.5, cz - 0.186] }), { w: 0.54, h: 0.14, text: "PICK UP", bg: "#f2c66d", fg: "#2a1f18", plate: false });
      k.spot("pickup", [px, 1.24, cz - 0.2]);
      for (const [dx, dz] of [[-0.27, 0], [-0.15, 0.04], [0.05, -0.02], [0.24, 0.02]]) togo(k, [px + dx, 1.2375, cz - 0.2 + dz], dx > 0 ? "ceramic.white" : "paper.kraft");
      k.geo(rbox(0.42, 0.015, 0.3, 6e-3), "wood.mid", { p: [px, counterTop + 75e-4, topZ + 0.1] });
      saucerCup(k, [px - 0.08, counterTop + 0.015, topZ + 0.1], 0.045, "ceramic.celadon");
      saucerCup(k, [px + 0.1, counterTop + 0.015, topZ + 0.12], 0.032);
      k.geo(new CylinderGeometry(0.045, 0.045, 0.1, 10), "ceramic.white", { p: [px + 0.55, counterTop + 0.05, topZ - 0.22] });
      k.geo(rbox(0.12, 0.13, 0.09, 0.01), "metal.brushed", { p: [px + 0.72, counterTop + 0.065, topZ - 0.22] });
      k.geo(new BoxGeometry(0.1, 0.012, 0.07), "ceramic.white", { p: [px + 0.72, counterTop + 0.136, topZ - 0.22] });
      k.geo(rbox(0.9, 4e-3, 0.55, 0.02), GREEN, { p: [px, 3e-3, cz - 0.75] });
      labelPlate(k.b.at({ p: [px, 6e-3, cz - 0.75], r: [-PI / 2, 0, PI] }), { w: 0.7, h: 0.22, text: "PICK UP", bg: "#2f4a3e", fg: "#f2c66d", plate: false });
      const tx = 1.05;
      k.asset("cashRegister", { p: [tx, counterTop, topZ] }, { variant: "pos" });
      k.spot("till", [tx, counterTop + 0.3, topZ]);
      k.spot("customer", [tx, 0, cz - 0.75], 0);
      const queue = [[tx + 0.3, 0, cz - 1.5], [tx + 0.65, 0, cz - 2.2], [tx + 1, 0, cz - 2.9], [tx + 1.3, 0, cz - 3.6]];
      k.spotList("queue", queue);
      for (const q of queue) {
        k.geo(new CylinderGeometry(0.17, 0.17, 4e-3, 18), "metal.brass", { p: [q[0], 3e-3, q[2]] });
        k.geo(new CylinderGeometry(0.13, 0.13, 4e-3, 18), GREEN, { p: [q[0], 5e-3, q[2]] });
      }
      k.geo(rbox(0.8, 4e-3, 0.5, 0.02), "metal.brass", { p: [tx, 3e-3, cz - 0.75] });
      k.geo(rbox(0.74, 4e-3, 0.44, 0.02), GREEN, { p: [tx, 5e-3, cz - 0.75] });
      labelPlate(k.b.at({ p: [tx, 8e-3, cz - 0.75], r: [-PI / 2, 0, PI] }), { w: 0.62, h: 0.2, text: "ORDER HERE", bg: "#2f4a3e", fg: "#f2c66d", plate: false });
      tipJar(k, [tx - 0.38, counterTop, topZ - 0.18]);
      k.spot("ui", [-1.25, 1.7, cz - 0.15]);
      const mX = 1.2;
      const mY = 2.32;
      const mZ = cz - 0.1;
      menuBoard(k, [mX, mY, mZ], PI, 1.2, 0.7, "COFFEE  \xB7  TEA  \xB7  PASTRY");
      menuBoard(k, [mX, mY, mZ], 0, 1.2, 0.7, "COFFEE  \xB7  TEA  \xB7  PASTRY");
      for (const sx of [-0.5, 0.5]) k.geo(new CylinderGeometry(5e-3, 5e-3, H - mY - 0.39, 5), "metal.brass", { p: [mX + sx, (H + mY + 0.39) / 2, mZ] });
      for (const sz of [-1, 1]) {
        k.geo(new BoxGeometry(0.9, 0.03, 0.05), "metal.brass", { p: [mX, mY + 0.43, mZ + sz * 0.09] });
        k.geo(new BoxGeometry(0.86, 8e-3, 0.03), "glow.warm", { p: [mX, mY + 0.413, mZ + sz * 0.09] });
      }
      k.spot("menu", [mX, mY, mZ - 0.05]);
      const pcx = cx + L / 2 + 0.67;
      const pTopY = pastryCase(k, pcx, cz);
      k.spot("pastry", [pcx, pTopY, cz + 0.15]);
      k.solid([1.3, 1.15, 0.6], [pcx, 0.57, cz]);
      k.asset("cake", { p: [pcx + 0.35, pTopY, cz + 0.16] }, { variant: "one", state: { topping: "berries" } });
      cloche(k, [pcx - 0.3, pTopY, cz + 0.16]);
      const bz = back - 0.32;
      const bTop = 0.94;
      k.geo(new BoxGeometry(w - 1.8, 0.9, 0.6), "wood.dark", { p: [-0.6, 0.45, bz] });
      k.geo(rbox(w - 1.75, 0.04, 0.64, 0.01), "stone.marble", { p: [-0.6, 0.92, bz] });
      for (let x = -w / 2 + 0.4; x < w / 2 - 1.5; x += 0.62) k.geo(rbox(0.58, 0.78, 0.02, 8e-3), "wood.mid", { p: [x + 0.29, 0.44, bz - 0.31] });
      k.solid([w - 1.8, 0.9, 0.6], [-0.6, 0.45, bz]);
      const syrups = ["glass.amber", "food.strawberry", "ceramic.white", "glass.amber", "ceramic.celadon", "liquid.coffee"];
      syrups.forEach((lk, i) => syrup(k, [-3.3 + i * 0.1, bTop, bz + 0.05 - i % 2 * 0.04], lk));
      cupRack(k, [-2.15, bTop, bz + 0.02], 0.7);
      beanJar(k, [-1.4, bTop, bz + 0.05], 0.3);
      beanJar(k, [-1.22, bTop, bz + 0.1], 0.22);
      k.geo(new CylinderGeometry(0.03, 0.03, 0.12, 8), "metal.brushed", { p: [-1.28, bTop + 0.06, bz - 0.12], r: [0, 0, PI / 2] });
      for (let i = 0; i < 4; i++) coffeeBag(k, [0.75 + i * 0.16, bTop, bz - 0.05 + i % 2 * 0.05], i % 2 ? "ceramic.terracotta" : GREEN, PI + (i - 1.5) * 0.08);
      pourOver(k, [1.75, bTop, bz]);
      for (const [i, x] of [-0.55, -0.42].entries()) {
        k.geo(new BoxGeometry(0.09, 0.2, 0.09), "ceramic.white", { p: [x, bTop + 0.1, bz + 0.04 * i] });
        k.geo(new BoxGeometry(0.09, 0.05, 0.05), "ceramic.white", { p: [x, bTop + 0.215, bz + 0.04 * i], r: [PI / 4, 0, 0] });
        k.geo(new BoxGeometry(0.092, 0.06, 0.092), i ? GREEN : "ceramic.terracotta", { p: [x, bTop + 0.08, bz + 0.04 * i] });
      }
      for (const x of [-0.15, 0, 0.15]) k.geo(lathe([[0.035, 0], [0.04, 0.09], [0.033, 0.13], [0, 0.13]], 10), "metal.brushed", { p: [x, bTop, bz - 0.08] });
      for (const [i, x] of [0.32, 0.44, 0.56].entries()) k.geo(new CylinderGeometry(0.045, 0.045, 0.14 + i * 0.02, 10), ["ceramic.terracotta", GREEN, "metal.brass"][i], { p: [x, bTop + 0.07 + i * 0.01, bz + 0.08] });
      togo(k, [2.15, bTop, bz + 0.02], "paper.kraft");
      togo(k, [2.27, bTop, bz + 0.06]);
      k.bgGeo(tileFloor(w - 1.8, 1.15, { tile: [0.2, 0.1], colors: [16316144, 15789282], grout: 9077364, stagger: true, gap: 4e-3, seed: 4 }), "vc.gloss", { p: [-0.6, 1.52, back - 0.03], r: [-PI / 2, 0, 0] });
      for (const [si, y] of [1.45, 1.85].entries()) {
        k.geo(rbox(w - 2, 0.035, 0.24, 8e-3), "wood.light", { p: [-0.6, y, back - 0.13] });
        const mugLooks = ["ceramic.white", "ceramic.white", "ceramic.celadon", "ceramic.terracotta"];
        for (let x = -w / 2 + 0.3, i = 0; x < w / 2 - 1.7; x += si ? 0.34 : 0.17, i++) {
          if (si) beanJar(k, [x, y + 0.018, back - 0.13], 0.16 + i % 3 * 0.03);
          else mug(k, [x, y + 0.018, back - 0.13], mugLooks[i % mugLooks.length]);
        }
      }
      menuBoard(k, [-0.6, 2.5, back - 0.05], PI, 2.2, 0.8, "SINGLE ORIGIN  \xB7  SPECIALS");
      k.asset("fridge", { p: [w / 2 - 0.5, 0, back - 0.42], ry: PI }, { variant: "drinks" });
      k.solid([0.75, 1.85, 0.8], [w / 2 - 0.5, 0.92, back - 0.42]);
      clock(k, [1.2, 2.55, back - 0.03]);
      k.geo(new BoxGeometry(L - 0.4, 0.012, 0.7), DARK, { p: [cx, 6e-3, cz + 0.8] });
      const doorX = 2.7;
      const winY0 = 0.9;
      const winY1 = 2.7;
      const glass = colorMat(14216440, "glow");
      const panes = [[-3.75, -2.15], [-2.05, -0.45], [-0.35, 1.25]];
      for (const [x0, x1] of panes) {
        k.bgGeo(new BoxGeometry(x1 - x0, winY1 - winY0, 0.02), glass, { p: [(x0 + x1) / 2, (winY0 + winY1) / 2, front + 0.01] });
        k.geo(new BoxGeometry(x1 - x0, 0.05, 0.06), "wood.dark", { p: [(x0 + x1) / 2, 2.15, front + 0.04] });
      }
      for (const x of [-3.8, -2.1, -0.4, 1.3]) k.geo(rbox(0.1, winY1 - winY0 + 0.1, 0.1, 0.01), "wood.dark", { p: [x, (winY0 + winY1) / 2, front + 0.05] });
      k.geo(rbox(5.2, 0.08, 0.1, 0.01), "wood.dark", { p: [-1.25, winY1 + 0.04, front + 0.05] });
      k.geo(rbox(5.2, 0.05, 0.3, 0.01), "wood.dark", { p: [-1.25, winY0 - 0.02, front + 0.15] });
      k.geo(rbox(4.9, 0.04, 0.38, 0.01), "wood.light", { p: [-1.35, 1.05, front + 0.22] });
      for (const x of [-3.6, -1.35, 0.9]) k.geo(new BoxGeometry(0.04, 0.12, 0.25), DARK, { p: [x, 0.98, front + 0.15] });
      const stools = [];
      const seats = [];
      for (let i = 0; i < 4; i++) {
        const x = -3.3 + i * 1.1;
        stools.push({ p: [x, 0, front + 0.75], ry: k.range(0, 6) });
        seats.push([x, 0, front + 0.75]);
      }
      k.instances("stool", stools, { variant: "bar" });
      saucerCup(k, [-2.2, 1.07, front + 0.25], 0.045);
      saucerCup(k, [0, 1.07, front + 0.2], 0.032);
      k.geo(rbox(0.1, 2.3, 0.14, 0.01), "wood.dark", { p: [doorX - 0.55, 1.15, front + 0.05] });
      k.geo(rbox(0.1, 2.3, 0.14, 0.01), "wood.dark", { p: [doorX + 0.55, 1.15, front + 0.05] });
      k.geo(rbox(1.2, 0.1, 0.14, 0.01), "wood.dark", { p: [doorX, 2.3, front + 0.05] });
      k.geo(new BoxGeometry(1, 2.2, 0.03), GREEN, { p: [doorX, 1.1, front + 0.03] });
      k.bgGeo(new BoxGeometry(0.75, 1.5, 0.02), glass, { p: [doorX, 1.35, front + 0.05] });
      k.geo(new CylinderGeometry(0.015, 0.015, 0.6, 8), "metal.brass", { p: [doorX - 0.35, 1.05, front + 0.1] });
      k.spot("door", [doorX, 0, front + 0.3]);
      k.asset("signboard", { p: [-1.25, 1.6, front + 0.1], ry: 0 }, { variant: "neon", params: { text: "OPEN" } });
      k.asset("orderTicket", { p: [doorX - 1, 0, front + 0.6], ry: 0.4 }, { variant: "menuBoard" });
      k.asset("bunting", { p: [-1.25, 2.85, front + 0.25] }, { variant: "bulbs", state: { lit: true } });
      const tableSpots = [];
      const tables = [[-2.7, -0.55], [-0.9, -1.55], [3.05, -0.4]];
      const tablePl = [];
      const chairPl = [];
      const tableTop = 0.75;
      for (const [x, z] of tables) {
        tablePl.push({ p: [x, 0, z], ry: k.range(0, 1) });
        tableSpots.push([x, tableTop, z]);
        for (const a of x > 2 ? [0.3 + PI] : [0.3, 0.3 + PI]) {
          const sx = x + Math.sin(a) * 0.62;
          const sz = z + Math.cos(a) * 0.62;
          chairPl.push({ p: [sx, 0, sz], ry: a + PI });
          seats.push([sx, 0, sz]);
        }
      }
      k.instances("table", tablePl, { variant: "round" });
      k.instances("chair", chairPl, { variant: CHAIR });
      for (const [x, z] of tables) saucerCup(k, [x + 0.1, tableTop, z - 0.05], 0.045);
      k.spotList("tables", tableSpots);
      k.spotList("seats", seats);
      k.asset("housePlant", { p: [-w / 2 + 0.4, 0, front + 0.45] }, { variant: "fern" });
      k.asset("housePlant", { p: [w / 2 - 0.35, 0, front + 1.3] }, { variant: "snake" });
      artPrint(k, [-w / 2 + 0.03, 1.75, -0.6], 0.7, 0.9, ["ceramic.terracotta", "food.lemon", GREEN]);
      artPrint(k, [-w / 2 + 0.03, 1.65, -2], 0.5, 0.6, ["wood.mid", "paper.kraft", "ceramic.terracotta"]);
      artPrint(k, [w / 2 - 0.03, 1.75, 0.35], 0.9, 0.7, [GREEN, "food.lemon", "ceramic.terracotta"], -1);
      artPrint(k, [w / 2 - 0.03, 2.2, -0.75], 0.45, 0.55, ["ceramic.terracotta", "ceramic.white", "wood.mid"], -1);
      k.asset("bookshelf", { p: [w / 2 - 0.2, 0, -1.9], ry: -PI / 2 }, { variant: "paperbacks" });
      for (let z = front + 0.8; z < back; z += 1.6) k.bgGeo(new BoxGeometry(w, 0.16, 0.14), "wood.dark", { p: [0, H - 0.08, z] });
      for (let i = 0; i < 3; i++) pendant(k, cx - 1.65 + i * 1.1, cz - 0.05, H, 0.95);
      for (const [x, z] of tables) pendant(k, x, z, H, 1.1);
      k.env({ sky: 16769712, horizon: 16045736, ground: 5914154, background: 2760472, fog: null, ibl: 0.6 });
      k.hemi(16773340, 6966326, 0.8);
      k.sun(16773596, 1.6, [0.35, 0.8, -0.7], { span: 5 });
      k.lamp([cx + 0.3, 2.1, cz], 16761466, 5, 6, 1.5);
      k.lamp([-1.5, 2, -1.4], 16761466, 4, 6, 1.5);
      k.lamp([0, 2.2, back - 0.8], 16767392, 2.5, 5, 1.5);
    }
  }
};
export {
  coffeeBar
};
