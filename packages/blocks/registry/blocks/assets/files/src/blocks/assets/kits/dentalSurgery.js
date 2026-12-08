/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BoxGeometry, CylinderGeometry, TorusGeometry } from "@iwsdk/core";
import { lathe, rbox, rod } from "../core.js";
import { ellipsoid } from "../geo.js";
import { tileFloor } from "../kit-ctx.js";
import { colorMat } from "../look.js";
import { windowFrame } from "../parts/arch.js";
function dentalChair(k, at) {
  const b = k.b.at({ p: at });
  const vinyl = "fabric.secondary";
  const white = "plastic.white";
  b.add(rbox(0.62, 0.06, 0.9, 0.02), white, { p: [0, 0.03, -0.1] });
  b.add(new CylinderGeometry(0.11, 0.14, 0.42, 16), "metal.brushed", { p: [0, 0.27, 0] });
  b.add(rbox(0.5, 0.1, 0.5, 0.03), white, { p: [0, 0.5, 0] });
  b.add(rbox(0.56, 0.11, 0.58, 0.05), vinyl, { p: [0, 0.6, 0] });
  b.add(rbox(0.54, 0.11, 0.78, 0.05), vinyl, { p: [0, 0.78, 0.6], r: [-0.48, 0, 0] });
  b.add(rbox(0.5, 0.05, 0.74, 0.03), white, { p: [0, 0.72, 0.62], r: [-0.48, 0, 0] });
  b.add(rbox(0.3, 0.09, 0.26, 0.04), vinyl, { p: [0, 1, 1.1], r: [-0.25, 0, 0] });
  b.add(rod([0, 0.95, 0.98], [0, 0.98, 1.06], 0.025), "metal.chrome");
  b.add(rbox(0.5, 0.1, 0.7, 0.05), vinyl, { p: [0, 0.5, -0.6], r: [-0.3, 0, 0] });
  b.add(rbox(0.46, 0.04, 0.66, 0.02), white, { p: [0, 0.44, -0.6], r: [-0.3, 0, 0] });
  for (const s of [-1, 1]) {
    b.add(rbox(0.07, 0.06, 0.38, 0.025), "rubber.grip", { p: [s * 0.31, 0.78, 0.08] });
    b.add(rod([s * 0.31, 0.62, 0.16], [s * 0.31, 0.76, 0.12], 0.015), "metal.chrome");
  }
  b.add(new CylinderGeometry(0.05, 0.07, 0.75, 12), white, { p: [0.5, 0.42, 0.45] });
  b.add(lathe([[0.02, 0], [0.1, 0.02], [0.13, 0.08], [0.12, 0.09], [0.09, 0.03], [0, 0.03]], 18), "ceramic.white", { p: [0.5, 0.8, 0.45] });
  b.add(new CylinderGeometry(0.075, 0.075, 0.01, 16), "liquid.water", { p: [0.5, 0.835, 0.45] });
  b.add(rod([0.48, 0.88, 0.42], [0.46, 0.93, 0.38], 8e-3), "metal.chrome");
  b.add(new CylinderGeometry(0.03, 0.025, 0.08, 10), "plastic.secondary", { p: [0.58, 0.9, 0.52] });
  b.add(new CylinderGeometry(0.09, 0.09, 0.05, 16), white, { p: [0.35, 2.77, 0.3] });
  b.add(new CylinderGeometry(0.025, 0.025, 0.6, 10), white, { p: [0.35, 2.47, 0.3] });
  b.add(rod([0.35, 2.17, 0.3], [0.12, 1.98, 0.55], 0.022), white);
  b.add(rod([0.12, 1.98, 0.55], [0.03, 1.84, 0.62], 0.018), white);
  b.add(ellipsoid(0.24, 0.07, 0.16, 18, 10), white, { p: [0, 1.78, 0.64], r: [0.35, 0, 0] });
  b.add(ellipsoid(0.2, 0.025, 0.12, 18, 8), colorMat(16774880, "glow"), { p: [0, 1.73, 0.62], r: [0.35, 0, 0] });
  b.add(new TorusGeometry(0.03, 8e-3, 6, 12), "metal.chrome", { p: [0.21, 1.8, 0.64], r: [Math.PI / 2, 0, 0] });
  b.add(new CylinderGeometry(0.03, 0.03, 1, 10), white, { p: [-0.52, 0.5, 0.15] });
  b.add(rod([-0.52, 0.98, 0.15], [-0.42, 1, 0.42], 0.02), white);
  b.add(rbox(0.46, 0.03, 0.32, 0.012), "metal.brushed", { p: [-0.42, 1, 0.45], r: [0, 0.3, 0] });
  b.add(rbox(0.44, 0.012, 0.3, 0.01), "paper.white", { p: [-0.42, 1.018, 0.45], r: [0, 0.3, 0] });
  for (let i = 0; i < 6; i++) {
    const x = -0.58 + i * 0.055;
    b.add(rod([x, 1.03, 0.36 + i * 0.016], [x + 0.03, 1.03, 0.52 + i * 0.016], 4e-3), "metal.chrome");
    b.add(new CylinderGeometry(7e-3, 7e-3, 0.05, 6), i % 2 ? "plastic.secondary" : "plastic.accent", { p: [x + 0.035, 1.03, 0.56 + i * 0.016], r: [Math.PI / 2, 0, 0.18] });
  }
  b.add(rbox(0.42, 0.78, 0.45, 0.02), white, { p: [-0.95, 0.47, 0.9] });
  for (let i = 0; i < 3; i++) b.add(rbox(0.38, 0.2, 0.02, 6e-3), i === 1 ? "paint.secondary" : "plastic.white", { p: [-0.95, 0.24 + i * 0.24, 1.13] });
  for (const sx of [-0.17, 0.17]) for (const sz of [0.72, 1.08]) b.add(new CylinderGeometry(0.03, 0.03, 0.04, 10), "rubber.black", { p: [-0.95 + sx, 0.03, sz], r: [0, 0, Math.PI / 2] });
  b.add(rbox(0.44, 0.03, 0.47, 0.01), "stone.marble", { p: [-0.95, 0.875, 0.9] });
  b.add(rbox(0.3, 0.06, 0.1, 0.02), "plastic.grey", { p: [-0.95, 0.92, 0.78] });
  for (let i = 0; i < 4; i++) {
    const x = -1.06 + i * 0.075;
    b.add(rod([x, 0.93, 0.78], [x + 0.01, 1.08, 0.8], 0.01), i === 2 ? "metal.chrome" : "plastic.white");
  }
  return { mouth: [at[0], at[1] + 1.02, at[2] + 0.95], seat: [at[0], at[1] + 0.66, at[2]], tray: [at[0] - 0.42, at[1] + 1.03, at[2] + 0.45], light: [at[0], at[1] + 1.7, at[2] + 0.6] };
}
function cabinetRun(k, z, x0, x1) {
  const len = x1 - x0;
  const n = Math.max(1, Math.round(len / 0.6));
  const cw = len / n;
  const b = k.b;
  for (let i = 0; i < n; i++) {
    const x = x0 + cw * (i + 0.5);
    b.add(rbox(cw - 0.01, 0.78, 0.55, 0.01), "plastic.white", { p: [x, 0.47, z + 0.29] });
    b.add(rbox(cw - 0.05, 0.7, 0.02, 8e-3), i % 3 === 1 ? "paint.secondary" : "plastic.white", { p: [x, 0.47, z + 0.57] });
    b.add(rbox(0.12, 0.015, 0.02, 6e-3), "metal.chrome", { p: [x, 0.76, z + 0.59] });
    b.add(rbox(cw - 0.01, 0.65, 0.33, 0.01), "plastic.white", { p: [x, 1.85, z + 0.18] });
    b.add(rbox(cw - 0.05, 0.6, 0.02, 8e-3), "glass.tinted", { p: [x, 1.85, z + 0.35] });
    b.add(rbox(0.015, 0.12, 0.02, 6e-3), "metal.chrome", { p: [x + cw / 2 - 0.06, 1.66, z + 0.37] });
  }
  b.add(new BoxGeometry(len, 0.08, 0.06), "rubber.black", { p: [(x0 + x1) / 2, 0.04, z + 0.27] });
  b.add(rbox(len + 0.04, 0.04, 0.62, 8e-3), "stone.marble", { p: [(x0 + x1) / 2, 0.88, z + 0.31] });
  b.add(rbox(len, 0.4, 0.015, 4e-3), "ceramic.white", { p: [(x0 + x1) / 2, 1.1, z + 8e-3] });
  const sx = x0 + cw * 0.5;
  b.add(rbox(0.42, 0.02, 0.34, 0.01), "metal.steel", { p: [sx, 0.905, z + 0.32] });
  b.add(rbox(0.36, 0.015, 0.28, 0.01), "metal.dark", { p: [sx, 0.91, z + 0.32] });
  b.add(rod([sx, 0.9, z + 0.1], [sx, 1.15, z + 0.1], 0.012), "metal.chrome");
  b.add(rod([sx, 1.15, z + 0.1], [sx, 1.12, z + 0.25], 0.01), "metal.chrome");
  return [(x0 + x1) / 2, 0.9, z + 0.31];
}
const dentalSurgery = {
  dentalSurgery: {
    desc: "Bright dental surgery: dental chair with operating light, spittoon and instrument tray, white cabinet run with sink and glass uppers, X-ray monitor, medicine cabinet, dentist stool, window with blinds, tiled floor, waiting chairs by the door",
    tags: ["dentist", "dental", "clinic", "doctor", "surgery", "medical", "hospital", "vet", "checkup", "indoor"],
    theme: "lab",
    size: [6, 5.5],
    spots: {
      player: "dentist position behind the patient head",
      work: "patient's mouth above the headrest (1.02 m)",
      chair: "patient seat point on the dental chair",
      customer: "patient standing by the chair before sitting down",
      queue: "waiting chairs by the door (seat points)",
      tray: "instrument tray top (put tools here)",
      light: "operating light head",
      counter: "cabinet countertop centre",
      monitor: "X-ray monitor screen centre",
      ui: "wall above the counter, eye height",
      door: "doorway on the right wall"
    },
    build(k) {
      const { w, d } = k;
      const H = 2.8;
      const back = -d / 2;
      k.shell({
        h: H,
        wall: 15332080,
        floor: "vc.satin",
        floorGeo: tileFloor(w, d, { tile: 0.6, colors: [14673126, 13949661, 15133419], grout: 10989748, seed: k.seed }),
        ceiling: 16185334,
        skirting: "paint.secondary",
        wainscot: { look: 13625058, h: 1.1 }
      });
      const chairZ = 0.1;
      const c = dentalChair(k, [0, 0, chairZ]);
      k.spot("work", c.mouth);
      k.spot("chair", c.seat, Math.PI);
      k.spot("tray", c.tray);
      k.spot("light", c.light);
      k.spot("player", [-0.25, 0, chairZ + 1.75], Math.PI);
      k.lamp([0, 1.55, chairZ + 0.6], 16774368, 3.5, 3, 2);
      k.asset("stool", { p: [-0.85, 0, chairZ + 1.2] }, { variant: "low", slots: { seat: "fabric.secondary" } });
      if (k.mr) {
        k.spot("customer", [0.9, 0, chairZ - 0.2], -Math.PI / 2);
        k.spot("counter", [0.9, 0.9, chairZ]);
        k.spot("monitor", [-0.9, 1.4, chairZ]);
        k.spot("ui", [0.9, 1.45, chairZ + 0.6]);
        k.spot("door", [1.6, 0, chairZ + 1]);
        k.spotList("queue", [[1.6, 0, chairZ + 1.5], [2.2, 0, chairZ + 1.5]]);
        k.env({ ibl: 0.8 });
        k.hemi(16777215, 12109e3, 1.1);
        k.sun(16777215, 1.6, [0.4, 1, 0.6], { span: 2.5 });
        return;
      }
      const counter = cabinetRun(k, back, -w / 2 + 0.05, 1.3);
      k.spot("counter", counter);
      k.asset("medicineBottle", { p: [counter[0] + 0.4, 0.9, counter[2] - 0.05] }, { variant: "pills" });
      k.asset("medicineBottle", { p: [counter[0] + 0.55, 0.9, counter[2] + 0.02] }, { variant: "syrup" });
      k.asset("cup", { p: [counter[0] - 0.1, 0.9, counter[2] + 0.05] });
      k.asset("labBeaker", { p: [counter[0] + 0.2, 0.9, counter[2] + 0.08] });
      k.asset("otoscope", { p: [counter[0] - 0.35, 0.9, counter[2] + 0.1] });
      const mon = k.asset("screen", { p: [2.05, 1.2, back + 0.05] }, { variant: "wall55", state: { on: true } });
      if (mon) mon.scale.setScalar(0.7);
      k.spot("monitor", [2.05, 1.5, back + 0.1]);
      const xb = k.b;
      const xray = colorMat(14282487, "glow");
      for (let i = 0; i < 12; i++) {
        const a = -1.1 + i / 11 * 2.2;
        xb.add(rbox(0.035, 0.07, 0.01, 6e-3), xray, { p: [2.05 + Math.sin(a) * 0.3, 1.38 + Math.cos(a) * 0.12, back + 0.12] });
        xb.add(rbox(0.035, 0.07, 0.01, 6e-3), xray, { p: [2.05 + Math.sin(a) * 0.3, 1.52 - Math.cos(a) * 0.08 + 0.1, back + 0.12] });
      }
      k.spot("ui", [-0.9, 1.6, back + 0.75]);
      const wb = k.b.at({ p: [-w / 2 + 0.01, 1, chairZ + 0.6], r: [0, Math.PI / 2, 0] });
      windowFrame(wb, { w: 1.6, h: 1.25, look: "plastic.white", glass: colorMat(13954303, "glow"), sill: "plastic.white", bars: false });
      for (let i = 0; i < 14; i++) k.geo(new BoxGeometry(0.03, 0.012, 1.55), "plastic.white", { p: [-w / 2 + 0.06, 1.05 + i * 0.085, chairZ + 0.6], r: [0, 0, 0.6] });
      k.lamp([-w / 2 + 1, 1.7, chairZ + 0.6], 15135487, 4, 5, 1.5);
      k.asset("shelf", { p: [-w / 2 + 0.2, 1, chairZ + 2], ry: Math.PI / 2 }, { variant: "medicine" });
      k.asset("housePlant", { p: [-w / 2 + 0.4, 0, back + 0.95] }, { variant: "snake" });
      const dz = 1.4;
      k.geo(new BoxGeometry(0.05, 2.15, 1), "paint.secondary", { p: [w / 2 - 0.02, 1.075, dz] });
      k.geo(rbox(0.03, 0.2, 0.04, 0.01), "metal.chrome", { p: [w / 2 - 0.06, 1, dz - 0.38] });
      k.geo(rbox(0.1, 2.25, 0.08, 0.01), "plastic.white", { p: [w / 2 - 0.04, 1.12, dz - 0.54] });
      k.geo(rbox(0.1, 2.25, 0.08, 0.01), "plastic.white", { p: [w / 2 - 0.04, 1.12, dz + 0.54] });
      k.geo(rbox(0.1, 0.1, 1.16, 0.01), "plastic.white", { p: [w / 2 - 0.04, 2.2, dz] });
      k.spot("door", [w / 2 - 0.3, 0, dz]);
      k.spot("customer", [1, 0, chairZ - 0.1], -Math.PI / 2);
      const seats = [];
      for (let i = 0; i < 2; i++) {
        const z = -1.5 + i * 0.6;
        k.asset("chair", { p: [w / 2 - 0.35, 0, z], ry: -Math.PI / 2 }, { variant: "cafe", slots: { seat: "fabric.secondary" } });
        seats.push([w / 2 - 0.4, 0.45, z]);
      }
      k.spotList("queue", seats);
      k.asset("frame", { p: [w / 2 - 0.02, 1.35, -0.45], ry: -Math.PI / 2 }, { variant: "art" });
      k.asset("frame", { p: [-1, 1.95, back + 0.02] }, { variant: "plain" });
      k.asset("bin", { p: [1.6, 0, back + 0.3] }, { variant: "office" });
      k.asset("wallClock", { p: [0.4, 2.2, back + 0.02] }, { variant: "office" });
      for (const [x, z] of [[-1.2, -1.2], [1.2, -1.2], [-1.2, 1.2], [1.2, 1.2]]) {
        k.geo(rbox(0.62, 0.03, 0.62, 0.01), "plastic.white", { p: [x, H - 0.015, z] });
        k.geo(new BoxGeometry(0.56, 0.01, 0.56), colorMat(16777215, "glow"), { p: [x, H - 0.035, z] });
      }
      k.lamp([0, H - 0.4, -0.8], 16777215, 4, 7, 1.4);
      k.env({ sky: 16777215, horizon: 15134962, ground: 12174534, background: 14674412, fog: null, ibl: 0.8 });
      k.hemi(16777215, 12109e3, 0.9);
      k.sun(16775406, 1.5, [-0.8, 1, 0.3], { span: 4.5 });
    }
  }
};
export {
  dentalSurgery
};
