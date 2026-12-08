/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BoxGeometry, CircleGeometry, CylinderGeometry, MeshStandardMaterial } from "@iwsdk/core";
import { anchorPosition } from "../asset.js";
import { lathe, rbox, rod } from "../core.js";
import { tileFloor } from "../kit-ctx.js";
import { colorMat, shaderSafeName } from "../look.js";
import { windowFrame } from "../parts/arch.js";
import { labelPlate } from "../parts/controls.js";
const RED = 12071466;
const NAVY = 2569818;
const CANVAS = 13218954;
const STEEL = "metal.brushed";
function loc(x, z, ry, lx, ly, lz) {
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  return [x + lx * c + lz * s, ly, z - lx * s + lz * c];
}
function casters(b, w, d, r = 0.05) {
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const x = sx * w / 2;
      const z = sz * d / 2;
      b.add(new BoxGeometry(0.05, 0.04, 0.05), "metal.dark", { p: [x, r * 2 + 0.02, z] });
      b.add(new CylinderGeometry(r, r, 0.035, 12), "rubber.black", { p: [x, r, z + 0.02], r: [0, 0, Math.PI / 2] });
    }
  }
}
function mailCart(k, x, z, ry) {
  const b = k.b.at({ p: [x, 0, z], r: [0, ry, 0] });
  const W = 0.95;
  const D = 0.62;
  const y0 = 0.16;
  const H = 0.9;
  casters(b, W - 0.08, D - 0.08);
  b.add(rbox(W, 0.03, D, 0.01), "metal.dark", { p: [0, y0, 0] });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(new CylinderGeometry(0.013, 0.013, H - y0, 8), STEEL, { p: [sx * W / 2, (H + y0) / 2, sz * D / 2] });
  const cv = colorMat(CANVAS, "cloth");
  const cvDark = colorMat(11048042, "matte");
  const h = H - y0 - 0.05;
  b.add(new BoxGeometry(W - 0.04, h, 0.012), cv, { p: [0, y0 + 0.02 + h / 2, D / 2 - 0.03], r: [0.03, 0, 0] });
  b.add(new BoxGeometry(W - 0.04, h, 0.012), cv, { p: [0, y0 + 0.02 + h / 2, -D / 2 + 0.03], r: [-0.03, 0, 0] });
  b.add(new BoxGeometry(0.012, h, D - 0.06), cv, { p: [W / 2 - 0.03, y0 + 0.02 + h / 2, 0], r: [0, 0, -0.03] });
  b.add(new BoxGeometry(0.012, h, D - 0.06), cv, { p: [-W / 2 + 0.03, y0 + 0.02 + h / 2, 0], r: [0, 0, 0.03] });
  b.add(new BoxGeometry(W - 0.08, 0.012, D - 0.1), cvDark, { p: [0, y0 + 0.03, 0] });
  b.add(rbox(W + 0.03, 0.045, 0.03, 0.012), cvDark, { p: [0, H - 0.01, D / 2] });
  b.add(rbox(W + 0.03, 0.045, 0.03, 0.012), cvDark, { p: [0, H - 0.01, -D / 2] });
  b.add(rbox(0.03, 0.045, D, 0.012), cvDark, { p: [W / 2, H - 0.01, 0] });
  b.add(rbox(0.03, 0.045, D, 0.012), cvDark, { p: [-W / 2, H - 0.01, 0] });
  for (const sz of [-1, 1]) b.add(new BoxGeometry(W - 0.06, 0.07, 4e-3), RED, { p: [0, H - 0.14, sz * (D / 2 - 0.018)], r: [sz * 0.03, 0, 0] });
  b.add(rbox(0.22, 0.12, 6e-3, 4e-3), NAVY, { p: [0.2, H - 0.32, D / 2 - 0.02] });
  b.add(rod([-W / 2 - 0.02, H, -0.2], [-W / 2 - 0.16, H + 0.08, -0.2], 0.014), STEEL);
  b.add(rod([-W / 2 - 0.02, H, 0.2], [-W / 2 - 0.16, H + 0.08, 0.2], 0.014), STEEL);
  b.add(rod([-W / 2 - 0.16, H + 0.08, -0.22], [-W / 2 - 0.16, H + 0.08, 0.22], 0.018), "rubber.black");
  return y0 + 0.04;
}
function rollCage(k, x, z, ry, color, label) {
  const b = k.b.at({ p: [x, 0, z], r: [0, ry, 0] });
  const W = 0.72;
  const D = 0.62;
  const H = 1.15;
  casters(b, W - 0.06, D - 0.06, 0.045);
  b.add(rbox(W, 0.04, D, 8e-3), "metal.dark", { p: [0, 0.15, 0] });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(new BoxGeometry(0.025, H - 0.15, 0.025), STEEL, { p: [sx * W / 2, (H + 0.15) / 2, sz * D / 2] });
  for (let i = 1; i < 7; i++) b.add(new BoxGeometry(8e-3, H - 0.17, 8e-3), STEEL, { p: [-W / 2 + i * W / 7, (H + 0.17) / 2, -D / 2] });
  for (let i = 1; i < 6; i++) for (const sx of [-1, 1]) b.add(new BoxGeometry(8e-3, H - 0.17, 8e-3), STEEL, { p: [sx * W / 2, (H + 0.17) / 2, -D / 2 + i * D / 6] });
  for (let j = 1; j <= 5; j++) {
    const y = 0.15 + j * (H - 0.15) / 5;
    b.add(new BoxGeometry(W, 0.012, 0.012), STEEL, { p: [0, y, -D / 2] });
    for (const sx of [-1, 1]) b.add(new BoxGeometry(0.012, 0.012, D), STEEL, { p: [sx * W / 2, y, 0] });
  }
  b.add(new BoxGeometry(W, 0.03, 6e-3), color, { p: [0, 0.55, D / 2] });
  b.add(new BoxGeometry(W, 0.03, 6e-3), color, { p: [0, 0.85, D / 2] });
  labelPlate(b.at({ p: [0, H + 0.11, -D / 2 + 0.01] }), { w: 0.62, h: 0.18, text: label, bg: color, fg: "#ffffff", plate: "metal.dark", t: 0.01 });
}
function sackTruck(k, x, z, ry) {
  const root = k.b.at({ p: [x, 0, z], r: [0, ry, 0] });
  for (const sx of [-1, 1]) root.add(new CylinderGeometry(0.11, 0.11, 0.06, 16), "rubber.black", { p: [sx * 0.25, 0.11, -0.08], r: [0, 0, Math.PI / 2] });
  root.add(new CylinderGeometry(0.012, 0.012, 0.56, 6), "metal.dark", { p: [0, 0.11, -0.08], r: [0, 0, Math.PI / 2] });
  const b = root.at({ p: [0, 0.02, 0], r: [-0.12, 0, 0] });
  b.add(rbox(0.42, 0.012, 0.22, 4e-3), "metal.dark", { p: [0, 0, 0.1] });
  for (const sx of [-1, 1]) b.add(new CylinderGeometry(0.014, 0.014, 1.15, 8), RED, { p: [sx * 0.19, 0.57, -0.02] });
  for (let i = 0; i < 4; i++) b.add(new CylinderGeometry(9e-3, 9e-3, 0.38, 6), RED, { p: [0, 0.2 + i * 0.25, -0.02], r: [0, 0, Math.PI / 2] });
  b.add(rod([-0.19, 1.14, -0.02], [-0.12, 1.24, -0.06], 0.014), RED);
  b.add(rod([0.19, 1.14, -0.02], [0.12, 1.24, -0.06], 0.014), RED);
  b.add(rod([-0.13, 1.24, -0.06], [0.13, 1.24, -0.06], 0.017), "rubber.black");
}
function platformTrolley(k, x, z, ry) {
  const b = k.b.at({ p: [x, 0, z], r: [0, ry, 0] });
  casters(b, 0.86, 0.48, 0.045);
  b.add(rbox(1, 0.04, 0.6, 0.01), "metal.dark", { p: [0, 0.16, 0] });
  b.add(rbox(0.96, 6e-3, 0.56, 3e-3), "rubber.black", { p: [0, 0.183, 0] });
  b.add(rod([-0.48, 0.18, -0.26], [-0.5, 1, -0.26], 0.014), NAVY);
  b.add(rod([-0.48, 0.18, 0.26], [-0.5, 1, 0.26], 0.014), NAVY);
  b.add(rod([-0.5, 1, -0.27], [-0.5, 1, 0.27], 0.016), NAVY);
  return 0.186;
}
function sortingCounter(k, x, z, W, D) {
  const b = k.b.at({ p: [x, 0, z] });
  const top = 0.92;
  b.add(rbox(W, 0.04, D, 8e-3), "wood.mid", { p: [0, top - 0.02, 0] });
  b.add(rbox(W + 0.01, 0.012, D + 0.01, 4e-3), "metal.dark", { p: [0, top - 0.046, 0] });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(new BoxGeometry(0.04, top - 0.05, 0.04), "metal.dark", { p: [sx * (W / 2 - 0.05), (top - 0.05) / 2, sz * (D / 2 - 0.05)] });
  b.add(rbox(W - 0.06, 0.025, D - 0.06, 6e-3), "wood.dark", { p: [0, 0.18, 0] });
  b.add(new BoxGeometry(W - 0.1, 0.06, 0.02), "metal.dark", { p: [0, top - 0.09, D / 2 - 0.05] });
  b.add(new BoxGeometry(W - 0.1, 0.55, 0.012), NAVY, { p: [0, 0.5, -D / 2 + 0.06] });
  return top;
}
function stamp(b) {
  b.add(rbox(0.11, 0.015, 0.07, 4e-3), "metal.dark", { p: [0, 75e-4, 0] });
  b.add(new BoxGeometry(0.09, 4e-3, 0.05), NAVY, { p: [0, 0.017, 0] });
  b.add(rbox(0.05, 0.02, 0.035, 3e-3), "wood.mid", { p: [0.13, 0.012, 0.01] });
  b.add(new CylinderGeometry(8e-3, 0.01, 0.06, 8), "wood.dark", { p: [0.13, 0.05, 0.01] });
  b.add(new CylinderGeometry(0.018, 0.018, 0.025, 12), RED, { p: [0.13, 0.09, 0.01] });
}
function looseLetters(k, places) {
  const papers = ["paper.white", colorMat(12884588, "paper"), colorMat(10468320, "paper")];
  places.forEach((pl, i) => {
    const w = i % 4 === 0 ? 0.25 : 0.22;
    k.geo(rbox(w, 4e-3, w / 2, 15e-4), papers[i % 3], { p: pl.p, r: [pl.rx ?? 0, pl.ry ?? 0, 0] });
  });
}
function kraftParcels(k, places) {
  const kraft = colorMat(12884588, "paper");
  const twine = "paper.white";
  places.forEach((pl, i) => {
    const s = pl.s ?? 1;
    const w = (0.26 + i % 3 * 0.04) * s;
    const h = (0.1 + i % 2 * 0.04) * s;
    const dd = 0.18 * s;
    const b = k.b.at({ p: pl.p, r: [pl.rx ?? 0, pl.ry ?? 0, 0] });
    b.add(rbox(w, h, dd, 6e-3), kraft, { p: [0, h / 2, 0] });
    b.add(new BoxGeometry(w + 4e-3, h + 4e-3, 0.012), twine, { p: [0, h / 2, 0] });
    b.add(new BoxGeometry(0.012, h + 4e-3, dd + 4e-3), twine, { p: [0, h / 2, 0] });
  });
}
function shelfBoxes(k, places) {
  const tops = [];
  const cards = [colorMat(12884588, "paper"), colorMat(11567444, "paper"), colorMat(14203791, "paper"), colorMat(15131094, "paper")];
  const tapeBrown = colorMat(10254922, "gloss");
  const tapeClear = colorMat(14271642, "gloss");
  const fragile = colorMat(12728878, "matte");
  const priority = colorMat(3037864, "matte");
  places.forEach((pl) => {
    const s = (pl.s ?? 1) * k.range(0.72, 1.15);
    const w = k.range(0.26, 0.42) * s;
    const h = k.range(0.14, 0.3) * s;
    const dd = k.range(0.22, 0.3) * s;
    const card = k.pick(cards);
    const b = k.b.at({ p: pl.p, r: [0, (pl.ry ?? 0) + k.range(-0.22, 0.22), 0] });
    b.add(rbox(w, h, dd, 8e-3), card, { p: [0, h / 2, 0] });
    const tape = card === cards[3] ? tapeBrown : k.pick([tapeBrown, tapeClear]);
    const style = k.rnd();
    b.add(new BoxGeometry(0.05, 3e-3, dd + 4e-3), tape, { p: [0, h + 1e-3, 0] });
    b.add(new BoxGeometry(0.05, h * 0.35, 3e-3), tape, { p: [0, h * 0.82, dd / 2 + 2e-3] });
    if (style < 0.3) b.add(new BoxGeometry(w + 4e-3, 3e-3, 0.05), tape, { p: [0, h + 15e-4, 0] });
    if (style > 0.78) b.add(new BoxGeometry(w + 4e-3, 0.035, dd + 4e-3), fragile, { p: [0, h * 0.42, 0] });
    if (style < 0.75) b.add(new BoxGeometry(0.1 * Math.min(1, s), 0.06 * Math.min(1, s), 3e-3), "paper.white", { p: [w * k.range(-0.22, 0.22), h * 0.42, dd / 2 + 2e-3] });
    if (style > 0.55 && style < 0.78) b.add(new BoxGeometry(0.05, 0.05, 3e-3), priority, { p: [-w * 0.32, h * 0.68, dd / 2 + 3e-3] });
    tops.push(pl.p[1] + h);
  });
  return tops;
}
const BLOBS = /* @__PURE__ */ new Map();
function blobShadow(k, x, z, w, d, strength = 0.12, ry = 0) {
  let m = BLOBS.get(strength);
  if (!m) {
    m = new MeshStandardMaterial({ color: 1381391, roughness: 1, metalness: 0, transparent: true, opacity: strength, depthWrite: false });
    m.name = shaderSafeName(`mailRoom_blob${strength}`);
    BLOBS.set(strength, m);
  }
  for (const [i, f] of [1, 0.82, 0.64, 0.46].entries()) {
    const g = new CircleGeometry(0.5, 28).rotateX(-Math.PI / 2).scale(w * f, 1, d * f);
    k.bgGeo(g, m, { p: [x, 4e-3 + i * 8e-4, z], r: [0, ry, 0] });
  }
}
function aoStrip(k, p, size, axis, shift, m) {
  for (const f of [1, 0.6, 0.3]) {
    const s = [size[0], size[1], size[2]];
    s[axis] *= f;
    const q = [p[0], p[1], p[2]];
    q[axis] += shift * (size[axis] - s[axis]) / 2;
    k.bgGeo(new BoxGeometry(s[0], s[1], s[2]), m, { p: [q[0], q[1], q[2]] });
  }
}
function serviceBell(b) {
  b.add(new CylinderGeometry(0.048, 0.052, 0.018, 20), "paint.dark", { p: [0, 9e-3, 0] });
  b.add(lathe([[0.045, 0], [0.043, 0.012], [0.036, 0.028], [0.022, 0.04], [0, 0.044]], 20), "metal.brass", { p: [0, 0.018, 0] });
  b.add(new CylinderGeometry(4e-3, 4e-3, 0.016, 6), "metal.chrome", { p: [0, 0.07, 0] });
  b.add(new CylinderGeometry(9e-3, 9e-3, 6e-3, 10), "metal.chrome", { p: [0, 0.08, 0] });
}
function doorMat(b) {
  b.add(rbox(1, 0.014, 0.65, 5e-3), "rubber.black", { p: [0, 7e-3, 0] });
  b.add(rbox(0.9, 6e-3, 0.55, 2e-3), colorMat(11567444, "paper"), { p: [0, 0.015, 0] });
  for (const x of [-0.3, 0, 0.3]) b.add(new BoxGeometry(0.2, 2e-3, 0.36), colorMat(12884588, "paper"), { p: [x, 0.019, 0] });
}
function pillarBox(k, x, z) {
  const red = colorMat(RED, "gloss");
  k.geo(new CylinderGeometry(0.27, 0.29, 0.1, 24), "metal.iron", { p: [x, 0.05, z] });
  k.geo(new CylinderGeometry(0.23, 0.25, 1.15, 24), red, { p: [x, 0.675, z] });
  k.geo(new CylinderGeometry(0.27, 0.25, 0.08, 24), red, { p: [x, 1.29, z] });
  k.geo(lathe([[0.27, 0], [0.24, 0.07], [0.16, 0.14], [0.05, 0.18], [0, 0.185]], 24), red, { p: [x, 1.33, z] });
  k.geo(new CylinderGeometry(0.03, 0.03, 0.04, 10), red, { p: [x, 1.53, z] });
  k.geo(rbox(0.04, 0.035, 0.22, 8e-3), "paint.dark", { p: [x - 0.235, 1.12, z] });
  k.geo(rbox(0.01, 0.15, 0.13, 4e-3), "paint.white", { p: [x - 0.245, 0.88, z] });
  k.geo(rbox(8e-3, 0.07, 0.09, 3e-3), "metal.brass", { p: [x - 0.245, 0.62, z] });
}
const mailRoom = {
  mailRoom: {
    desc: "Post-office mail room: green-and-cream walls, lino floor with yellow aisle lines, sorting counter under a big wall of labelled pigeonholes, brass mail chute dropping into a canvas hamper, colour-coded parcel roll cages, sack truck and platform trolleys, parcel racks, service counter with a queue rope and door, fluorescent tube lights",
    tags: ["mail", "post", "post office", "mailroom", "sorting", "letters", "parcels", "delivery", "pigeonholes", "courier", "warehouse", "indoor"],
    theme: "casual",
    size: [8, 7],
    spots: {
      player: "standing at the sorting counter, facing the pigeonholes",
      work: "sorting counter work strip in front of the pigeonholes (0.92 m)",
      customer: "customer at the service counter on the right",
      queue: "customers queueing from the service counter towards the door",
      ui: "wall space left of the mail chute, eye height",
      slots: "pigeonhole slot floors (list, row-major from top-left)",
      tray: "incoming letter tray on the sorting counter",
      chute: "mouth of the mail chute (letters slide out here)",
      hamper: "inside the canvas mail hamper under the chute",
      bins: "parcel roll cages, drop point inside each (list: LOCAL, NATIONAL, INTERNATIONAL)",
      trolley: "deck of the platform trolley (parcels to load)",
      counter: "service counter top",
      door: "customer doorway on the right wall"
    },
    build(k) {
      const { w, d } = k;
      const H = 3.2;
      const back = -d / 2;
      const right = w / 2;
      const left = -w / 2;
      k.shell({
        h: H,
        wall: 15722191,
        floor: "vc.satin",
        floorGeo: tileFloor(w, d, { tile: 0.4, colors: [10134935, 9345420, 10661023], grout: 7305069, gap: 3e-3, seed: k.seed }),
        ceiling: colorMat(15130834, "matte"),
        skirting: "wood.dark",
        wainscot: { look: 4156245, h: 1.2 }
      });
      if (!k.mr) {
        const z0 = back + 1.95;
        const z1 = d / 2 - 1.1;
        for (const z of [z0, z1]) k.bgGeo(new BoxGeometry(w - 1.2, 4e-3, 0.06), "paint.accent", { p: [0, 3e-3, z] });
        for (const x of [-w / 4, w / 4]) k.bgGeo(new BoxGeometry(0.22, 0.24, d), colorMat(14998986, "lit"), { p: [x, H - 0.12, 0] });
        const tube = colorMat(16054527, "glow");
        for (const x of [-1.9, 0, 1.9]) {
          for (const z of [back + 1.2, 0.6]) {
            k.bgGeo(rbox(0.26, 0.06, 1.3, 0.01), "paint.white", { p: [x, H - 0.38, z] });
            k.bgGeo(new CylinderGeometry(0.018, 0.018, 1.2, 8), tube, { p: [x - 0.06, H - 0.42, z], r: [Math.PI / 2, 0, 0] });
            k.bgGeo(new CylinderGeometry(0.018, 0.018, 1.2, 8), tube, { p: [x + 0.06, H - 0.42, z], r: [Math.PI / 2, 0, 0] });
            for (const s of [-0.5, 0.5]) k.bgGeo(new CylinderGeometry(4e-3, 4e-3, 0.33, 4), "metal.dark", { p: [x, H - 0.18, z + s] });
          }
        }
        for (const z of [-1.7, 0.3, 2.1]) {
          windowFrame(k.b.at({ p: [left + 0.01, 2, z], r: [0, Math.PI / 2, 0] }), { w: 1.2, h: 0.85, look: "paint.white", glass: colorMat(14216447, "glow"), sill: "wood.mid" });
        }
      }
      const cW = k.mr ? 1.9 : 2.3;
      const cD = 0.7;
      const cZ = k.mr ? 0 : back + cD / 2 + 0.03;
      const top = sortingCounter(k, 0, cZ, cW, cD);
      const cols = k.mr ? 6 : 8;
      const rows = k.mr ? 3 : 5;
      const labels = [];
      const streets = ["ELM", "OAK", "ASH", "BAY", "MILL", "HILL", "PARK", "KING", "MAIN"];
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) labels.push(`${streets[c % streets.length]} ${r + 1}`);
      const rackZ = cZ - cD / 2 + 0.18;
      const rack = k.asset("pigeonholes", { p: [0, top, rackZ] }, { params: { cols, rows, labels }, state: { filled: true }, seed: k.seed });
      rack?.updateMatrixWorld(true);
      const slots = [];
      for (let i = 0; i < cols * rows; i++) {
        const a = rack && anchorPosition(rack, `slot${i}`);
        if (a) slots.push([a.x, a.y, a.z]);
      }
      k.spotList("slots", slots.length ? slots : [[0, top + 0.3, rackZ]]);
      const rackTop = rack ? anchorPosition(rack, "top") : null;
      const rackH = rackTop ? rackTop.y - top : 0.95;
      const workZ = cZ + cD / 2 - 0.16;
      k.spot("work", [0, top, workZ]);
      k.spot("player", [0, 0, cZ + cD / 2 + (k.mr ? 0.6 : 0.95)], Math.PI);
      const trayX = -cW / 2 + 0.3;
      k.asset("paperStack", { p: [trayX, top, workZ - 0.02], ry: 0.08 }, { variant: "tray" });
      k.spot("tray", [trayX, top + 0.09, workZ - 0.02]);
      const stack = [];
      for (let i = 0; i < 9; i++) stack.push({ p: [-0.3 + k.range(-0.06, 0.06), top + 3e-3 + i * 45e-4, workZ + k.range(-0.03, 0.03)], ry: Math.PI / 2 + k.range(-0.4, 0.4) });
      looseLetters(k, stack);
      const letters = [];
      for (let i = 0; i < 4; i++) letters.push({ p: [0.2 + k.range(-0.2, 0.2), top + 3e-3, workZ + k.range(-0.05, 0.06)], ry: k.range(-1.2, 1.2) });
      k.instances("parcel", letters, { variant: "letter" });
      stamp(k.b.at({ p: [cW / 2 - 0.78, top, workZ + 0.02], r: [0, -0.3, 0] }));
      k.asset("benchScale", { p: [cW / 2 - 0.44, top, workZ - 0.04], ry: -0.2 }, { variant: "digital" });
      const pZ = cZ + cD / 2 + (k.mr ? 0.6 : 0.95);
      k.geo(rbox(1.3, 0.014, 0.75, 6e-3), "rubber.black", { p: [0, 7e-3, pZ - 0.12] });
      for (let i = 0; i < 9; i++) k.geo(new BoxGeometry(1.22, 4e-3, 0.012), "metal.dark", { p: [0, 0.015, pZ - 0.44 + i * 0.08] });
      if (!k.mr) {
        k.asset("tableLamp", { p: [cW / 2 - 0.13, top, cZ + 0.06], ry: -2.4 }, { variant: "desk", state: { on: true } });
        k.asset("stool", { p: [-cW / 2 - 0.3, 0, cZ - 0.02], ry: 0.5 }, { variant: "bar" });
        labelPlate(k.b.at({ p: [-0.15, top + rackH + 0.2, back + 0.02] }), { w: 0.95, h: 0.2, text: "SORTING", bg: RED, fg: "#ffffff", plate: "metal.brass", t: 0.012 });
        k.asset("wallClock", { p: [cW / 2 + 0.45, 2.25, back + 0.01] }, { variant: "station", state: { time: 9.3 } });
      }
      k.solid([cW, top, cD], [0, top / 2, cZ]);
      const chX = k.mr ? -cW / 2 - 0.55 : -cW / 2 - 0.85;
      const chZ = k.mr ? cZ - 0.25 : back + 0.27;
      const mouthY = 1.3;
      const tilt = 0.5;
      const chuteY = colorMat(15775772, "gloss");
      const DW = 0.66;
      if (!k.mr) {
        const dz = back + 0.16;
        k.geo(rbox(DW, H - 1.15, 0.3, 0.025), chuteY, { p: [chX, 1.15 + (H - 1.15) / 2, dz] });
        for (let y = 1.75; y < H; y += 0.45) k.geo(rbox(DW + 0.04, 0.035, 0.33, 8e-3), "metal.dark", { p: [chX, y, dz] });
        k.geo(rbox(0.4, 0.28, 0.01, 6e-3), "metal.dark", { p: [chX, 2.55, dz + 0.155] });
        k.geo(rbox(0.36, 0.24, 0.012, 6e-3), chuteY, { p: [chX, 2.55, dz + 0.158] });
        labelPlate(k.b.at({ p: [chX, 1.95, dz + 0.152] }), { w: 0.56, h: 0.2, text: "MAIL IN", bg: NAVY, fg: "#ffffff", plate: "metal.dark", t: 0.01 });
        for (let i = 0; i < 6; i++) k.geo(new BoxGeometry(0.055, 0.06, 4e-3), "paint.dark", { p: [chX - DW / 2 + 0.08 + i * 0.1, 1.3, dz + 0.152], r: [0, 0, 0.6] });
      } else {
        k.geo(new CylinderGeometry(0.03, 0.035, mouthY + 0.15, 10), "metal.dark", { p: [chX, (mouthY + 0.15) / 2, chZ - 0.08] });
        k.geo(new CylinderGeometry(0.2, 0.22, 0.03, 16), "metal.dark", { p: [chX, 0.015, chZ - 0.08] });
        k.geo(rbox(DW, 0.36, 0.3, 0.025), chuteY, { p: [chX, mouthY + 0.22, chZ - 0.08] });
        labelPlate(k.b.at({ p: [chX, mouthY + 0.24, chZ + 0.075] }), { w: 0.5, h: 0.16, text: "MAIL IN", bg: NAVY, fg: "#ffffff", plate: "metal.dark", t: 8e-3 });
      }
      const TL = 0.62;
      const tb = k.b.at({ p: [chX, mouthY, chZ], r: [tilt, 0, 0] });
      tb.add(new BoxGeometry(DW - 0.06, 0.014, TL), chuteY, { p: [0, 0, TL / 2] });
      for (const sx of [-1, 1]) {
        tb.add(new BoxGeometry(0.014, 0.16, TL), chuteY, { p: [sx * (DW - 0.06) / 2, 0.08, TL / 2] });
        tb.add(new BoxGeometry(0.03, 0.02, TL), "metal.dark", { p: [sx * (DW - 0.06) / 2, 0.165, TL / 2] });
      }
      tb.add(new BoxGeometry(DW - 0.02, 0.014, 0.1), "metal.dark", { p: [0, -0.02, TL + 0.04], r: [0.5, 0, 0] });
      const mouth = [chX, mouthY - Math.sin(tilt) * TL, chZ + Math.cos(tilt) * TL];
      k.spot("chute", mouth);
      const hampX = chX;
      const hampZ = mouth[2] + 0.1;
      const floorY = mailCart(k, hampX, hampZ, Math.PI / 2);
      k.spot("hamper", [hampX, floorY + 0.15, hampZ]);
      const heap = [];
      for (let i = 0; i < k.n(18, 6); i++) heap.push({ p: [hampX + k.range(-0.2, 0.2), floorY + 0.3 + k.range(0, 0.3), hampZ + k.range(-0.33, 0.33)], ry: k.range(0, Math.PI), rx: k.range(-0.4, 0.4) });
      looseLetters(k, heap);
      const heapP = [];
      for (let i = 0; i < k.n(5, 2); i++) heapP.push({ p: [hampX + k.range(-0.13, 0.13), floorY + k.range(0.2, 0.4), hampZ + k.range(-0.26, 0.26)], ry: k.range(0, Math.PI) });
      kraftParcels(k, heapP);
      const cages = [
        [RED, "LOCAL"],
        [3037864, "NATIONAL"],
        [14721578, "INTERNATIONAL"]
      ];
      const bins = [];
      const cageZ = k.mr ? cZ - 0.15 : back + 0.42;
      const cageX0 = k.mr ? cW / 2 + 0.85 : cW / 2 + 0.6;
      const nCages = k.mr ? 1 : 3;
      const cageParcels = [];
      const cageBig = [];
      for (let i = 0; i < nCages; i++) {
        const x = cageX0 + i * 0.8;
        rollCage(k, x, cageZ, 0, cages[i][0], cages[i][1]);
        bins.push([x, 0.75, cageZ + 0.05]);
        const nn = k.n(4 - i, 1);
        for (let j = 0; j < nn; j++) cageParcels.push({ p: [x + k.range(-0.18, 0.18), 0.19 + j % 2 * 0.13, cageZ + 0.12 + k.range(-0.06, 0.1)], ry: k.range(-0.4, 0.4) });
        if (i !== 1) cageBig.push({ p: [x + k.range(-0.06, 0.06), 0.19, cageZ - 0.08], ry: k.range(-0.2, 0.2) });
      }
      k.spotList("bins", bins);
      kraftParcels(k, cageParcels);
      const tX = k.mr ? cW / 2 + 1 : 2;
      const tZ = k.mr ? cZ + 1.3 : back + 1.6;
      const tRy = k.mr ? Math.PI / 2 : 0.25;
      const deck = platformTrolley(k, tX, tZ, tRy);
      k.spot("trolley", [tX, deck, tZ]);
      const smallBoxes = [
        { p: loc(tX, tZ, tRy, 0.18, deck, 0), ry: tRy, s: 1.45 },
        { p: loc(tX, tZ, tRy, -0.22, deck, -0.04), ry: tRy + 0.12, s: 1.3 },
        { p: loc(tX, tZ, tRy, 0.15, deck + 0.44, 0.02), ry: tRy - 0.1 }
      ];
      if (!k.mr) {
        sackTruck(k, -1.4, 0.4, 0.6);
        smallBoxes.push({ p: loc(-1.4, 0.4, 0.6, 0, 0.03, 0.1), ry: 0.6 }, { p: loc(-1.4, 0.4, 0.6, 0, 0.33, 0.07), ry: 0.65 });
        mailCart(k, -0.9, -0.7, -0.35);
        const heap2 = [];
        for (let i = 0; i < k.n(8, 3); i++) heap2.push({ p: loc(-0.9, -0.7, -0.35, k.range(-0.3, 0.3), 0.4 + k.range(0, 0.25), k.range(-0.18, 0.18)), ry: k.range(0, Math.PI) });
        kraftParcels(k, heap2);
        const probe = k.asset("shelf", { p: [left + 0.2, 0, 0.7], ry: Math.PI / 2 }, { variant: "rack" });
        const shelfY = [];
        if (probe) {
          probe.updateMatrixWorld(true);
          for (let s = 0; s < 5; s++) {
            const a = anchorPosition(probe, `shelf${s}`);
            if (a) shelfY.push(a.y);
          }
        }
        const rackZs = [-1.2, -0.25, 0.7];
        k.instances("shelf", rackZs.slice(0, 2).map((z) => ({ p: [left + 0.2, 0, z], ry: Math.PI / 2 })), { variant: "rack" });
        const boxes = [];
        for (const z of rackZs) {
          for (const y of shelfY.length ? shelfY : [0.1, 0.7, 1.3]) {
            for (let j = 0; j < 2; j++) if (k.chance(0.75)) boxes.push({ p: [left + 0.22, y, z + (j - 0.5) * 0.42 + k.range(-0.03, 0.03)], ry: Math.PI / 2 + k.range(-0.15, 0.15) });
          }
        }
        shelfBoxes(k, boxes);
        const floorTops = shelfBoxes(k, [
          { p: [left + 0.42, 0, 1.55], ry: 0.4, s: 1.5 },
          { p: [left + 0.4, 0, 2.2], ry: -0.3, s: 1.4 },
          { p: [left + 0.95, 0, 2.05], ry: 0.9, s: 1.1 }
        ]);
        shelfBoxes(k, [{ p: [left + 0.45, floorTops[0], 1.58], ry: 0.2, s: 1 }]);
        cageBig.push({ p: [left + 0.45, 0, 2.75], ry: 0.15 });
        k.asset("bin", { p: [left + 0.35, 0, back + 0.35] }, { variant: "paper" });
        const scX = right - 1.35;
        const scZ = 0.5;
        k.instances("shopCounter", [{ p: [scX, 0, scZ], ry: Math.PI / 2 }, { p: [scX, 0, scZ - 1.24], ry: Math.PI / 2 }], { variant: "short" });
        k.solid([0.66, 0.95, 2.48], [scX, 0.475, scZ - 0.62]);
        const sTopY = 0.95;
        const fx = scX + 0.345;
        k.geo(rbox(0.02, 0.24, 2.46, 6e-3), NAVY, { p: [fx, sTopY - 0.17, scZ - 0.62] });
        labelPlate(k.b.at({ p: [fx + 0.012, sTopY - 0.17, scZ - 0.62], r: [0, Math.PI / 2, 0] }), { w: 1.3, h: 0.17, text: "POST OFFICE", bg: NAVY, fg: "#f3e2b0", plate: false });
        k.geo(new BoxGeometry(0.012, 0.05, 2.46), RED, { p: [fx + 5e-3, 0.12, scZ - 0.62] });
        const gx = scX + 0.05;
        const gH = 0.72;
        const glass = "glass.clear";
        const zA = scZ - 1.85;
        const zB = scZ + 0.6;
        const h0 = scZ - 0.28;
        const h1 = scZ + 0.28;
        const hatchH = 0.3;
        k.geo(rbox(0.05, 0.04, zB - zA, 8e-3), "wood.dark", { p: [gx, sTopY + 0.02, (zA + zB) / 2] });
        k.geo(rbox(0.05, 0.04, zB - zA, 8e-3), "wood.dark", { p: [gx, sTopY + gH, (zA + zB) / 2] });
        for (const z of [zA, scZ - 1.24, h0, h1, zB]) k.geo(rbox(0.05, gH, 0.04, 8e-3), "wood.dark", { p: [gx, sTopY + gH / 2, z] });
        for (const [z0, z1] of [[zA, scZ - 1.24], [scZ - 1.24, h0], [h1, zB]]) k.geo(new BoxGeometry(8e-3, gH - 0.04, z1 - z0 - 0.04), glass, { p: [gx, sTopY + gH / 2 + 0.01, (z0 + z1) / 2] });
        k.geo(new BoxGeometry(8e-3, gH - hatchH - 0.04, h1 - h0 - 0.04), glass, { p: [gx, sTopY + hatchH + (gH - hatchH) / 2, scZ] });
        k.geo(rbox(0.06, 0.035, h1 - h0, 8e-3), "metal.brass", { p: [gx, sTopY + hatchH, scZ] });
        k.geo(new CylinderGeometry(0.06, 0.06, 0.012, 16), "metal.chrome", { p: [gx + 6e-3, sTopY + 0.45, scZ], r: [0, 0, Math.PI / 2] });
        k.geo(rbox(0.3, 0.02, 0.36, 6e-3), "metal.brass", { p: [gx + 0.05, sTopY + 0.01, scZ] });
        serviceBell(k.b.at({ p: [scX + 0.24, sTopY, scZ + 0.42] }));
        k.asset("parcel", { p: [scX + 0.22, sTopY, scZ - 0.75], ry: 1.4 }, { variant: "smallParcel" });
        k.spot("counter", [scX + 0.22, sTopY, scZ]);
        k.geo(rbox(0.04, 0.05, 1.3, 0.01), "metal.brass", { p: [scX + 0.12, 2.05, scZ] });
        for (const s of [-0.6, 0.6]) k.geo(new CylinderGeometry(6e-3, 6e-3, H - 2.05, 4), "metal.dark", { p: [scX + 0.12, (H + 2.05) / 2, scZ + s] });
        labelPlate(k.b.at({ p: [scX + 0.14, 2.3, scZ], r: [0, Math.PI / 2, 0] }), { w: 1, h: 0.22, text: "COUNTER", bg: NAVY, fg: "#f3e2b0", plate: "metal.brass", t: 0.012 });
        labelPlate(k.b.at({ p: [scX + 0.1, 2.3, scZ], r: [0, -Math.PI / 2, 0] }), { w: 1, h: 0.22, text: "COUNTER", bg: NAVY, fg: "#f3e2b0", plate: false });
        k.spot("customer", [scX + 0.75, 0, scZ], -Math.PI / 2);
        const qX = scX + 0.8;
        k.spotList("queue", [[qX, 0, scZ + 0.75], [qX, 0, scZ + 1.4], [qX + 0.05, 0, scZ + 2.05]]);
        const posts = [[qX - 0.42, 0, scZ + 0.45], [qX - 0.42, 0, scZ + 1.2], [qX - 0.42, 0, scZ + 1.95], [qX + 0.42, 0, scZ + 1.2], [qX + 0.42, 0, scZ + 1.95]];
        for (const p of posts) {
          k.geo(new CylinderGeometry(0.15, 0.17, 0.03, 16), "metal.brass", { p: [p[0], 0.015, p[2]] });
          k.geo(new CylinderGeometry(0.024, 0.024, 0.92, 10), "metal.brass", { p: [p[0], 0.49, p[2]] });
          k.geo(lathe([[0.03, 0], [0.04, 0.03], [0.028, 0.07], [0, 0.08]], 12), "metal.brass", { p: [p[0], 0.94, p[2]] });
        }
        const ropeLook = RED;
        for (const [a, c] of [[0, 1], [1, 2], [3, 4]]) {
          const pa = posts[a];
          const pc = posts[c];
          const mid = [(pa[0] + pc[0]) / 2, 0.76, (pa[2] + pc[2]) / 2];
          k.geo(rod([pa[0], 0.9, pa[2]], mid, 0.016), ropeLook);
          k.geo(rod(mid, [pc[0], 0.9, pc[2]], 0.016), ropeLook);
        }
        const dZ = d / 2 - 0.9;
        k.asset("door", { p: [right - 0.02, 0, dZ], ry: -Math.PI / 2 }, { variant: "wood" });
        k.spot("door", [right - 0.3, 0, dZ]);
        doorMat(k.b.at({ p: [right - 0.62, 0, dZ], r: [0, Math.PI / 2, 0] }));
        k.asset("frame", { p: [right - 0.01, 1.55, -0.75], ry: -Math.PI / 2 }, { variant: "art" });
        pillarBox(k, right - 0.42, -2.05);
        k.asset("housePlant", { p: [right - 0.4, 0, d / 2 - 0.35] }, { variant: "snake" });
        k.asset("bench", { p: [1, 0, d / 2 - 0.35], ry: Math.PI }, { variant: "plain" });
        k.spot("ui", [left + 0.9, 1.75, back + 0.5]);
        blobShadow(k, scX, scZ - 0.62, 1.1, 2.9, 0.1);
        blobShadow(k, 0, cZ, cW + 0.5, cD + 0.5, 0.1);
        blobShadow(k, cageX0 + 0.8, cageZ, 2.6, 0.95, 0.1);
      } else {
        k.spot("customer", [cW / 2 + 1.75, 0, cZ + 0.2], -Math.PI / 2);
        k.spotList("queue", [[cW / 2 + 2.15, 0, cZ + 0.65], [cW / 2 + 2.5, 0, cZ + 1.15]]);
        k.spot("counter", [cW / 2 - 0.12, top, workZ + 0.04]);
        k.spot("door", [cW / 2 + 2.6, 0, cZ + 1.8]);
        k.spot("ui", [-cW / 2 - 0.1, 1.55, cZ + 0.35]);
        blobShadow(k, 0.3, cZ + 0.45, cW + 3.6, 2.6, 0.09);
        blobShadow(k, 0, cZ, cW + 0.35, cD + 0.35, 0.12);
        blobShadow(k, cageX0, cageZ, 0.95, 0.85, 0.12);
        blobShadow(k, tX, tZ, 0.8, 1.15, 0.12);
        blobShadow(k, chX, hampZ - 0.05, 0.85, 1.15, 0.12);
      }
      shelfBoxes(k, cageBig.map((pl) => ({ ...pl, s: 1.45 })));
      k.instances("cardboardBox", smallBoxes, { variant: "small" });
      if (k.mr) {
        k.hemi(16774888, 6972504, 1);
        k.sun(16774368, 1.4, [0.4, 1, 0.6], { span: 3 });
        return;
      }
      const ao = new MeshStandardMaterial({ color: 1908761, roughness: 1, metalness: 0, transparent: true, opacity: 0.09, depthWrite: false });
      ao.name = "mailRoom_ao";
      const aw = 0.5;
      aoStrip(k, [0, 6e-3, back + 0.06 + aw / 2], [w - 0.1, 2e-3, aw], 2, -1, ao);
      aoStrip(k, [0, 6e-3, d / 2 - 0.06 - aw / 2], [w - 0.1, 2e-3, aw], 2, 1, ao);
      aoStrip(k, [left + 0.06 + aw / 2, 65e-4, 0], [aw, 2e-3, d - 0.1], 0, -1, ao);
      aoStrip(k, [right - 0.06 - aw / 2, 65e-4, 0], [aw, 2e-3, d - 0.1], 0, 1, ao);
      const cw = 0.7;
      aoStrip(k, [0, H - cw / 2, back + 0.015], [w, cw, 4e-3], 1, 1, ao);
      aoStrip(k, [left + 0.015, H - cw / 2, 0], [4e-3, cw, d], 1, 1, ao);
      aoStrip(k, [right - 0.015, H - cw / 2, 0], [4e-3, cw, d], 1, 1, ao);
      for (const sx of [-1, 1]) {
        aoStrip(k, [sx * (w / 2 - 0.25), H / 2, back + 0.016], [0.5, H, 4e-3], 0, sx, ao);
        aoStrip(k, [sx * (w / 2 - 0.016), H / 2, back + 0.25], [4e-3, H, 0.5], 2, -1, ao);
      }
      k.env({ sky: 16051416, horizon: 15260864, ground: 7305069, background: 2829866, fog: null, ibl: 0.38 });
      k.hemi(16183263, 5200460, 0.34);
      k.sun(15659775, 0.8, [-0.7, 1, 0.35], { span: 6 });
      k.lamp([0, H - 0.55, back + 1.2], 16772300, 9, 5.2, 2);
      k.lamp([1.9, H - 0.55, 0.6], 16772300, 7, 5, 2);
      k.lamp([-1.9, H - 0.55, 0.6], 16770752, 5, 4.5, 2);
    }
  }
};
export {
  mailRoom
};
