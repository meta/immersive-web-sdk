/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BoxGeometry, CylinderGeometry, SphereGeometry } from "@iwsdk/core";
import { lathe, rbox } from "../core.js";
import { tileFloor } from "../kit-ctx.js";
import { colorMat } from "../look.js";
import { windowFrame } from "../parts/arch.js";
import { plank } from "../parts/structure.js";
function pendant(k, x, z, ceiling, drop, light = true) {
  const y = ceiling - drop;
  k.geo(new CylinderGeometry(6e-3, 6e-3, drop, 5), "rubber.black", { p: [x, ceiling - drop / 2, z] });
  k.geo(lathe([[0.02, 0.2], [0.05, 0.19], [0.17, 0.04], [0.19, 0], [0.18, 0], [0.16, 0.03], [0.04, 0.17], [0, 0.18]], 20), "paint.secondary", { p: [x, y - 0.2, z] });
  k.geo(new SphereGeometry(0.05, 10, 8), "glow.warm", { p: [x, y - 0.2, z] });
  if (light) k.lamp([x, y - 0.3, z], 16761466, 6, 6, 1.6);
}
const cozyWorkshop = {
  cozyWorkshop: {
    desc: "Cozy timber workshop: plank floor, wood-panelled walls under warm plaster, ceiling beams, workbench with vice and tool rack, pegboard of tools, shelves of boxes and jars, lumber rack, sawhorse, window light and warm pendant lamps",
    tags: ["workshop", "workbench", "tools", "maker", "carpentry", "toy", "repair", "garage", "craft", "indoor"],
    theme: "cozyWood",
    size: [7, 6],
    spots: {
      player: "standing at the workbench (1 m back)",
      work: "workbench top centre (0.9 m)",
      vice: "bench vice jaws",
      customer: "by the half-door counter on the right wall",
      queue: "customers waiting by the door",
      ui: "wall space left of the bench, eye height",
      shelf: "shelf points on the right wall (place parts / products)",
      door: "doorway centre on the right wall",
      table: "assembly table top in the middle of the room (0.78 m)"
    },
    build(k) {
      const { w, d } = k;
      const H = 3;
      const back = -d / 2;
      k.shell({
        h: H,
        wall: 15785144,
        floor: "vc.satin",
        floorGeo: tileFloor(w, d, { tile: [1.4, 0.19], colors: [12157522, 11039039, 13079652, 10250814], grout: 4861984, stagger: true, gap: 4e-3, seed: k.seed }),
        ceiling: 15126438,
        skirting: "wood.dark",
        wainscot: { look: "wood.mid", h: 1.05 }
      });
      if (!k.mr) {
        for (let x = -w / 2 + 0.15; x < w / 2; x += 0.15) k.geo(new BoxGeometry(8e-3, 1, 0.012), "wood.dark", { p: [x, 0.52, back + 0.026] });
        for (let z = -d / 2 + 0.6; z < d / 2; z += 1.2) k.geo(rbox(w, 0.2, 0.16, 0.015), "wood.dark", { p: [0, H - 0.1, z] });
        k.geo(rbox(0.2, 0.2, d, 0.015), "wood.dark", { p: [-w / 4, H - 0.3, 0] });
        k.geo(rbox(0.2, 0.2, d, 0.015), "wood.dark", { p: [w / 4, H - 0.3, 0] });
        const wb = k.b.at({ p: [-w / 2 + 0.01, 1.1, -0.4], r: [0, Math.PI / 2, 0] });
        windowFrame(wb, { w: 1.4, h: 1.15, look: "wood.painted", glass: colorMat(13625599, "glow"), sill: "wood.mid" });
        k.lamp([-w / 2 + 0.9, 1.8, -0.4], 14675711, 5, 5, 1.5);
      }
      const benchZ = back + 0.42;
      const bench = k.asset("workbench", { p: [0, 0, benchZ] }, { variant: "wood", state: { vice: 0.35 } });
      k.spot("work", [0, 0.92, benchZ + 0.05]);
      k.spot("vice", [0.62, 0.92, benchZ + 0.42]);
      k.spot("player", [0, 0, benchZ + 1.35], Math.PI);
      if (bench) k.asset("drill", { p: [-0.45, 0.905, benchZ + 0.12], ry: 0.6 });
      k.asset("hammer", { p: [0.35, 0.905, benchZ + 0.15], ry: 1.3 });
      k.asset("tapeMeasure", { p: [-0.15, 0.905, benchZ + 0.2] });
      if (!k.mr) {
        k.asset("pegboard", { p: [-1.75, 1.15, back + 0.02] });
        k.asset("pegboard", { p: [1.75, 1.15, back + 0.02] });
        k.asset("wallClock", { p: [1.75, 2.25, back + 0.02] }, { variant: "kitchen" });
        pendant(k, 0, benchZ + 0.2, H, 0.85);
        pendant(k, -1.9, 0.7, H, 0.9, k.density > 0.5);
        k.asset("stool", { p: [1.25, 0, benchZ + 0.75], ry: 0.4 }, { variant: "bar" });
      } else {
        k.lamp([0, 1.8, benchZ + 0.6], 16761466, 3, 4);
      }
      const rx = w / 2;
      if (!k.mr) {
        const shelfPts = [];
        for (const [i, z] of [-1.7, -0.75].entries()) {
          const s = k.asset("shelf", { p: [rx - 0.2, 0, z], ry: -Math.PI / 2 }, { variant: i ? "rack" : "wall", seed: k.seed + i });
          if (s) for (let j = 0; j < 3; j++) shelfPts.push([rx - 0.2, 0.4 + j * 0.45, z]);
        }
        k.spotList("shelf", shelfPts);
        const dz = 1.25;
        k.geo(new BoxGeometry(0.06, 2.2, 1.1), 2891800, { p: [rx - 0.02, 1.1, dz] });
        k.geo(rbox(0.12, 2.3, 0.1, 0.01), "wood.dark", { p: [rx - 0.05, 1.15, dz - 0.6] });
        k.geo(rbox(0.12, 2.3, 0.1, 0.01), "wood.dark", { p: [rx - 0.05, 1.15, dz + 0.6] });
        k.geo(rbox(0.12, 0.12, 1.3, 0.01), "wood.dark", { p: [rx - 0.05, 2.3, dz] });
        k.geo(rbox(0.1, 1, 1.1, 0.01), "wood.mid", { p: [rx - 0.06, 0.5, dz] });
        k.geo(rbox(0.4, 0.05, 1.2, 0.01), "wood.light", { p: [rx - 0.15, 1.02, dz] });
        k.geo(new BoxGeometry(0.02, 1.1, 1), colorMat(12574975, "glow"), { p: [rx - 5e-3, 1.6, dz] });
        k.spot("door", [rx - 0.1, 0, dz]);
        k.spot("customer", [rx - 0.75, 0, dz], -Math.PI / 2);
        k.spotList("queue", [[rx - 1.4, 0, dz + 0.5], [rx - 1.9, 0, dz + 1], [rx - 2.4, 0, dz + 1.3]]);
        k.asset("signboard", { p: [rx - 0.5, 0, dz - 0.95], ry: -Math.PI / 2 - 0.3 }, { variant: "aFrame", params: { text: "OPEN" } });
      }
      if (!k.mr) {
        const lx = -w / 2;
        for (const z of [0.6, 1.6]) k.geo(rbox(0.35, 0.05, 0.05, 8e-3), "metal.dark", { p: [lx + 0.18, 1.5, z] });
        for (const z of [0.6, 1.6]) k.geo(rbox(0.35, 0.05, 0.05, 8e-3), "metal.dark", { p: [lx + 0.18, 1.9, z] });
        for (let i = 0; i < 4; i++) plank(k.b.at({ p: [lx + 0.1 + i * 0.07, 1.53, 1.1] }), { len: 2.2, w: 0.06, t: 0.025, look: "wood.light", axis: "z", seed: i });
        for (let i = 0; i < 3; i++) plank(k.b.at({ p: [lx + 0.1 + i * 0.09, 1.93, 1.1] }), { len: 2, w: 0.08, t: 0.03, look: "wood.mid", axis: "z", seed: i + 5 });
        for (let i = 0; i < 3; i++) k.geo(rbox(0.16, 1.9, 0.025, 5e-3), i % 2 ? "wood.light" : "wood.raw", { p: [lx + 0.12 + i * 0.03, 0.93, 2.35 + i * 0.18], r: [0, 0, -0.12] });
        k.asset("woodLog", { p: [lx + 1.1, 0, 1.8], ry: 1.2 }, { variant: "sawbuck" });
        k.asset("barrel", { p: [-w / 2 + 0.45, 0, back + 0.5] }, { variant: "wood" });
        k.asset("broom", { p: [-w / 2 + 0.9, 0, back + 0.15], ry: 0.1 });
        k.asset("rug", { p: [0, 2e-3, 0.6], ry: 0 }, { variant: "rect" });
      }
      if (!k.mr && k.density > 0.4) {
        k.asset("table", { p: [-0.9, 0, 0.65], ry: 0.15 }, { variant: "square" });
        k.spot("table", [-0.9, 0.78, 0.65]);
        k.asset("toy", { p: [-0.95, 0.76, 0.6], ry: 0.6 }, { variant: "train" });
        k.asset("paintbrush", { p: [-0.7, 0.76, 0.75], ry: 1.4 });
        k.asset("crate", { p: [1.1, 0, 0.1], ry: 0.3 }, { variant: "wood" });
        k.asset("cardboardBox", { p: [1.15, 0.35, 0.1], ry: -0.2 }, { variant: "small" });
        k.asset("bucket", { p: [-2.6, 0, back + 0.95] }, { variant: "steel" });
      } else k.spot("table", [0, 0.92, benchZ]);
      if (!k.mr) k.spot("ui", [-1.75, 1.65, back + 0.5]);
      else {
        k.spot("ui", [-0.9, 1.4, benchZ + 0.4]);
        k.spot("customer", [1.2, 0, benchZ + 0.6], -Math.PI / 2);
        k.spot("door", [1.5, 0, benchZ + 1]);
        k.spotList("shelf", [[0.6, 0.92, benchZ]]);
      }
      k.env({ sky: 16769712, horizon: 16045736, ground: 7031344, background: 2760472, fog: null, ibl: 0.45 });
      k.hemi(16770756, 5914154, 0.55);
      k.sun(16769200, 1.4, [-0.6, 1, 0.4], { span: 5 });
    }
  }
};
export {
  cozyWorkshop
};
