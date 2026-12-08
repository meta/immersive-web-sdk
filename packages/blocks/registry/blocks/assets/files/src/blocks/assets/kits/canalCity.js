/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BoxGeometry } from "@iwsdk/core";
import { anchorPosition } from "../asset.js";
import { B } from "../builder.js";
import { rbox } from "../core.js";
import { tileFloor } from "../kit-ctx.js";
import { tint } from "../look.js";
import { animateWater, waterSurface } from "../parts/nature.js";
const WATER_Y = -0.55;
const QUAY_EDGE = -1;
const FAR = -11;
const canalCity = {
  canalCity: {
    desc: "Venetian canal at golden hour: paved quay with lamps, caf\xE9 table and flower boxes, a stone landing with a moored gondola, rippling green canal water, palazzo facades with water gates and striped mooring poles across the canal, a humpback stone bridge, rowboat, pigeons, sunset sky",
    tags: ["venice", "canal", "gondola", "boat", "water", "city", "italy", "harbour", "dock", "romantic", "outdoor"],
    theme: "venetian",
    size: [24, 16],
    spots: {
      player: "on the quay, at the top of the landing",
      work: "landing platform top (board the boat here)",
      dock: "landing steps at the water",
      boat: "gondolier standing point on the moored gondola",
      seat: "passenger seat on the gondola",
      customer: "passenger waiting on the quay by the landing",
      queue: "people queueing along the quay",
      ui: "above the quay railing, left of the landing",
      route: "canal centre line from the landing towards the bridge (list, at water level)",
      bridge: "bridge deck top",
      docks: "mooring points (poles / rings) along the far facades (list)",
      cafe: "caf\xE9 table top on the quay"
    },
    build(k) {
      const { w } = k;
      const span = w + 24;
      const canalMid = (QUAY_EDGE + FAR) / 2;
      if (!k.mr) {
        k.backdrop("skyDome", { p: [0, 0, 0] }, { variant: "sunset" });
        k.backdrop("horizonRing", { p: [0, 0, 0] }, { variant: "hills" });
        const wb = new B();
        const water = waterSurface(wb, { size: [span, -FAR + QUAY_EDGE + 2], look: "water.canal", waves: 0.025, res: 48 });
        water.position.set(0, WATER_Y, canalMid);
        k.root.add(water);
        k.animate((t) => animateWater(water, t));
        k.bgGeo(new BoxGeometry(span, 0.1, -FAR + QUAY_EDGE + 2), 1915446, { p: [0, -1.4, canalMid] });
        const qd = 7;
        k.flatGround("vc.matte", span, qd, tileFloor(span, qd, { tile: [0.9, 0.6], colors: [13220256, 12365462, 13944494, 11904396], grout: 8023130, stagger: true, seed: k.seed }), [0, QUAY_EDGE + qd / 2]);
        const wall = tint(new BoxGeometry(span, 1.6, 0.4), (_x, y) => y < -0.25 ? [0.55, 0.66, 0.5] : [1, 0.96, 0.9]);
        k.bgGeo(wall, "stone.light", { p: [0, -0.8, QUAY_EDGE + 0.2] });
        k.geo(rbox(span, 0.12, 0.5, 0.02), "stone.marble", { p: [0, -0.04, QUAY_EDGE + 0.2] });
        k.solid([span, 1.2, 0.2], [0, 0.6, QUAY_EDGE - 0.2], false);
      }
      const dx = 2.4;
      const dock = k.asset("dock", { p: [dx, WATER_Y - 0.05, QUAY_EDGE - 1.75], ry: Math.PI }, { variant: "canal" });
      dock?.updateMatrixWorld(true);
      const top = dock ? anchorPosition(dock, "top") : null;
      const steps = dock ? anchorPosition(dock, "steps") : null;
      k.spot("work", top ? [top.x, top.y, top.z] : [dx, 0, QUAY_EDGE - 0.8]);
      k.spot("dock", steps ? [steps.x, steps.y, steps.z] : [dx, WATER_Y + 0.15, QUAY_EDGE - 2.8]);
      const gz = QUAY_EDGE - 4.6;
      const gondola = k.asset("gondola", { p: [dx + 1.5, WATER_Y - 0.12, gz], ry: Math.PI / 2 });
      gondola?.updateMatrixWorld(true);
      const so = gondola ? anchorPosition(gondola, "standOn") : null;
      const s0 = gondola ? anchorPosition(gondola, "seat0") : null;
      k.spot("boat", so ? [so.x, so.y, so.z] : [dx - 2.8, WATER_Y + 0.3, gz]);
      k.spot("seat", s0 ? [s0.x, s0.y, s0.z] : [dx + 0.9, WATER_Y + 0.3, gz]);
      k.spot("player", [dx - 0.4, 0, QUAY_EDGE + 2.1], Math.PI);
      k.spot("customer", [dx + 1.3, 0, QUAY_EDGE + 0.7], -Math.PI / 2);
      k.spotList("queue", [[dx + 2.1, 0, QUAY_EDGE + 0.9], [dx + 2.9, 0, QUAY_EDGE + 1], [dx + 3.7, 0, QUAY_EDGE + 1.1]]);
      k.spot("ui", [dx - 1.6, 1.6, QUAY_EDGE + 0.6]);
      const route = [];
      for (let i = 0; i <= 10; i++) route.push([dx + i * 1.8, WATER_Y, canalMid]);
      k.spotList("route", route);
      if (k.mr) {
        k.spot("bridge", [dx + 6, 0, gz]);
        k.spotList("docks", []);
        k.spot("cafe", [dx - 1.5, 0.75, 0]);
        k.hemi(16769732, 5925488, 1);
        k.sun(16763024, 1.8, [-0.7, 0.5, 0.3], { span: 6 });
        return;
      }
      const docks = [];
      const variants = ["ochre", "rose", "terracotta", "gothic"];
      const nf = k.density > 1.2 ? 5 : k.density > 0.5 ? 4 : 3;
      for (let i = 0; i < nf; i++) {
        const x = (i - (nf - 1) / 2) * 10.9 + 1.5;
        const f = k.asset("canalFacade", { p: [x, WATER_Y - 0.15, FAR] }, { variant: variants[(i + k.seed) % 4], seed: k.seed * 7 + i * 11, ao: 0.2 });
        f?.updateMatrixWorld(true);
        for (const m of ["moor0", "moor1"]) {
          const p = f ? anchorPosition(f, m) : null;
          if (p) docks.push([p.x, p.y, p.z]);
        }
      }
      k.spotList("docks", docks);
      const bx = dx + 11;
      const br = k.asset("bridge", { p: [bx, -0.3, canalMid], ry: Math.PI / 2, s: (QUAY_EDGE - FAR + 0.8) / 9.2 }, { variant: "stone" });
      br?.updateMatrixWorld(true);
      const deck = br ? anchorPosition(br, "deck") : null;
      k.spot("bridge", deck ? [deck.x, deck.y, deck.z] : [bx, 2, canalMid]);
      if (k.density > 0.5) {
        k.row([{ id: "canalFacade", variant: "rose" }, { id: "canalFacade", variant: "ochre" }, { id: "canalFacade", variant: "terracotta" }], { x0: -16, x1: 14, front: QUAY_EDGE + 6.6, facing: -1, y: -0.7, seed: k.seed + 5 });
      }
      for (const s of [-1, 1]) {
        const g = k.asset("canalFacade", { p: [s * (span / 2 - 4), WATER_Y - 0.15, canalMid + 2], ry: -s * Math.PI / 2 + s * 0.35 }, { variant: variants[(k.seed + (s > 0 ? 1 : 3)) % 4], seed: k.seed * 3 + s, ao: 0.2 });
        void g;
      }
      for (const x of [-7, 0, 7]) k.asset("streetLamp", { p: [x - 1.2, 0, QUAY_EDGE + 0.45], ry: Math.PI }, { variant: "canal", state: { lit: true } });
      k.lamp([dx - 1.2 + 1.2, 2.6, QUAY_EDGE + 0.1], 16761466, 3, 6, 1.6);
      k.asset("table", { p: [dx - 3.6, 0, QUAY_EDGE + 2.6] }, { variant: "tea" });
      k.spot("cafe", [dx - 3.6, 0.75, QUAY_EDGE + 2.6]);
      k.asset("chair", { p: [dx - 4.3, 0, QUAY_EDGE + 2.7], ry: Math.PI / 2 }, { variant: "cafe" });
      k.asset("chair", { p: [dx - 2.9, 0, QUAY_EDGE + 2.5], ry: -Math.PI / 2 }, { variant: "cafe" });
      k.asset("cup", { p: [dx - 3.5, 0.75, QUAY_EDGE + 2.55] });
      k.instances("pottedPlant", [{ p: [dx - 5.6, 0, QUAY_EDGE + 5.6] }, { p: [dx + 4.4, 0, QUAY_EDGE + 5.6] }, { p: [dx - 0.9, 0, QUAY_EDGE + 5.6] }], { variant: "leafy" });
      k.asset("rowboat", { p: [-5.5, WATER_Y - 0.1, QUAY_EDGE - 1.2], ry: Math.PI / 2 + 0.06 });
      k.instances("pigeon", [{ p: [dx - 1.8, 0, QUAY_EDGE + 1.6], ry: 1 }, { p: [dx - 2.2, 0, QUAY_EDGE + 1.9], ry: 2.5 }, { p: [dx + 3.6, 0, QUAY_EDGE + 2.6], ry: -0.4 }]);
      k.instances("barrel", [{ p: [-3.2, 0, QUAY_EDGE + 0.6] }, { p: [-3.8, 0, QUAY_EDGE + 0.8], ry: 1 }], { variant: "wood" });
      k.env({ sky: 8036568, horizon: 15910810, ground: 5925488, background: 1578e4, fog: { color: 15781806, near: 30, far: 120 }, ibl: 0.65 });
      k.hemi(16769732, 4872808, 0.75);
      k.sun(16763024, 2.6, [-0.75, 0.42, 0.35], { span: 16 });
    }
  }
};
export {
  canalCity
};
