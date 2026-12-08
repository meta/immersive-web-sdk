/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Vector3 } from "@iwsdk/core";
import { anchorPosition } from "../asset.js";
function buntingBetween(k, a, b, variant, seed) {
  const dx = b[0] - a[0];
  const dz = b[2] - a[2];
  const len = Math.hypot(dx, dz);
  const g = k.asset("bunting", { p: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], ry: -Math.atan2(dz, dx) }, { variant, seed });
  if (g) g.scale.set(len / 3, 1, 1);
}
const marketStreet = {
  marketStreet: {
    desc: "Sunny market street: you run the centre stall (awning, produce, scale, cash tin) with neighbouring stalls, flower stand and crates, a row of stalls across a cobbled lane, shop fronts and houses on both sides, bunting overhead, street lamps, shoppers in the distance, city horizon and a blue sky",
    tags: ["market", "stall", "shop", "vendor", "farmers", "street", "food", "florist", "bazaar", "outdoor"],
    theme: "brightRetail",
    size: [16, 14],
    spots: {
      player: "behind the counter of the centre stall (vendor)",
      work: "counter top of the centre stall",
      customer: "shopper at the front of the stall, facing the vendor",
      queue: "shoppers queueing along the lane",
      ui: "above the counter, left of the awning post",
      scale: "hanging scale hook / bench scale on the counter",
      till: "cash tin on the counter",
      shoppers: "browsing spots along the lane (wandering NPCs)",
      stalls: "counter tops of the other stalls (list)",
      sign: "price board position beside the stall"
    },
    params: { sign: "awning sign text of the centre stall (default FRESH PRODUCE)" },
    build(k) {
      const { w, d } = k;
      if (!k.mr) {
        k.backdrop("skyDome", { p: [0, 0, 0] }, { variant: "day" });
        k.backdrop("horizonRing", { p: [0, 0, 0] }, { variant: "hills" });
        const g = k.asset("terrainPatch", { p: [0, 0, 0] }, { variant: "cobble", params: { size: Math.max(w, d) + 6, flatRadius: Math.max(w, d), amp: 0.05, skirt: 0.4 }, ao: false });
        if (g) g.traverse((o) => o.castShadow = false);
        k.floor(w + 4, d + 4);
      }
      const stall = k.asset("marketStall", { p: [0, 0, 0], ry: Math.PI }, { variant: "fruit", params: { sign: k.param("sign", "FRESH PRODUCE") } });
      stall?.updateMatrixWorld(true);
      const top = stall ? anchorPosition(stall, "top") : null;
      const work = top ? [top.x, top.y, top.z] : [0, 0.9, -0.2];
      k.spot("work", [work[0], work[1], work[2]]);
      k.spot("player", [0, 0, 1.4], Math.PI);
      k.spot("customer", [0, 0, -1.25], 0);
      k.spotList("queue", [[0.5, 0, -2.2], [1.1, 0, -2.9], [1.8, 0, -3.4], [2.6, 0, -3.7]]);
      k.spot("ui", [-1.45, 1.75, -0.35]);
      k.asset("cashTin", { p: [0.65, work[1], work[2] + 0.05], ry: Math.PI }, { state: { open: 0.4 } });
      k.spot("till", [0.65, work[1] + 0.1, work[2] + 0.05]);
      k.asset("benchScale", { p: [-0.6, work[1], work[2] + 0.02], ry: Math.PI }, { variant: "dial" });
      k.spot("scale", [-0.6, work[1] + 0.25, work[2]]);
      k.asset("paperBag", { p: [-0.25, work[1], work[2] + 0.15], ry: 2.8 }, { variant: "empty" });
      k.asset("produceCrates", { p: [-0.55, 0, 0.75], ry: Math.PI }, { variant: "greens" });
      k.asset("crate", { p: [0.7, 0, 0.8], ry: 0.2 }, { variant: "wood" });
      k.asset("signboard", { p: [1.5, 0, -0.8], ry: -0.4 }, { variant: "aFrame", params: { text: "APPLES 2" } });
      k.spot("sign", [1.5, 0.7, -0.8]);
      if (k.mr) {
        k.spotList("stalls", []);
        k.spotList("shoppers", [[0, 0, -2], [1, 0, -2.5]]);
        k.hemi(16774886, 9075302, 1);
        k.sun(16773592, 2, [0.5, 1, -0.3], { span: 3 });
        return;
      }
      const stalls = [];
      const neighbour = (x, z, ry, variant, seed, sign) => {
        const s = k.asset("marketStall", { p: [x, 0, z], ry }, { variant, seed, params: { sign } });
        s?.updateMatrixWorld(true);
        const t = s ? anchorPosition(s, "top", new Vector3()) : null;
        if (t) stalls.push([t.x, t.y, t.z]);
      };
      neighbour(-3.3, 0.2, Math.PI, "fruit", k.seed + 3, "ORCHARD");
      k.asset("flowerBucketStand", { p: [3.3, 0, -0.1], ry: Math.PI });
      neighbour(6.4, 0.2, Math.PI, "empty", k.seed + 5, "BAKERY");
      const across = -5.2;
      neighbour(-4.4, across, 0, "fruit", k.seed + 7, "VEGGIES");
      neighbour(-0.6, across, 0, "empty", k.seed + 8, "CHEESE");
      neighbour(3.2, across, 0, "fruit", k.seed + 9, "BERRIES");
      if (k.density > 1.2) neighbour(7, across, 0, "empty", k.seed + 10, "HONEY");
      k.spotList("stalls", stalls);
      const cr = Array.from({ length: k.n(6) }, (_, i) => ({ p: [-7 + i * 2.6 + k.range(-0.3, 0.3), 0, across - 0.9 + k.range(-0.1, 0.1)], ry: k.range(-0.4, 0.4) }));
      k.instances("crate", cr, { variant: "wood" });
      const pc = Array.from({ length: k.n(3) }, (_, i) => ({ p: [-5 + i * 4.6 + k.range(-0.4, 0.4), 0, across + 0.85], ry: k.range(-0.2, 0.2) }));
      k.instances("produceCrates", pc, { variant: "apple" });
      k.instances("barrel", [{ p: [-1.7, 0, 0.9], ry: 0.3 }, { p: [2.2, 0, 1], ry: 1 }, { p: [7.8, 0, across + 0.4] }], { variant: "wood" });
      k.row([{ id: "shopFront" }, { id: "house", variant: "brick" }, { id: "shopFront" }, { id: "house", variant: "yellow" }], { x0: -w / 2 - 5, x1: w / 2 + 5, front: across - 1.9, facing: 1 });
      if (k.density > 0.5) k.row([{ id: "house", variant: "sage" }, { id: "shopFront" }, { id: "house", variant: "blue" }], { x0: -w / 2 - 2, x1: w / 2 + 2, front: 3.6, facing: -1, seed: k.seed + 2 });
      const by = 3.4;
      for (let i = 0; i < 4; i++) {
        const x = -6 + i * 4;
        buntingBetween(k, [x, by, -0.6], [x + 1.2, by + 0.3, across + 0.7], i % 2 ? "flags" : "bulbs", k.seed + i);
      }
      for (const [x, z] of [[-7.6, -2.6], [7.6, -2.6]]) {
        k.asset("streetLamp", { p: [x, 0, z], ry: Math.PI / 2 }, { variant: "gas", state: { lit: false } });
      }
      const shoppers = [[-4.4, 0, -3.2], [2.8, 0, -3.6], [-1.3, 0, -3.9], [5.6, 0, -2.4], [-6.8, 0, -2.2], [6.8, 0, -3.6]];
      k.spotList("shoppers", shoppers);
      const nShop = Math.min(shoppers.length, k.n(4));
      for (let i = 0; i < nShop; i++) {
        const p = shoppers[i];
        k.asset("customer", { p, ry: k.yawTo(p, i % 2 ? [p[0], 0, across] : [p[0], 0, 0]) }, { seed: k.seed * 13 + i * 7, state: { pose: i === 2 ? "point" : "idle" } });
      }
      k.asset("bench", { p: [-7.5, 0, 1.5], ry: Math.PI }, { variant: "park" });
      k.asset("bin", { p: [-6.6, 0, 1.6] }, { variant: "recycling" });
      k.asset("tree", { p: [8.2, 0, 2.3] }, { variant: "round", seed: 4 });
      k.asset("pottedPlant", { p: [1.9, 0, 1.4] }, { variant: "leafy" });
      k.env({ sky: 8369898, horizon: 12572652, ground: 9075302, background: 12572652, fog: { color: 13229292, near: 35, far: 140 }, ibl: 0.7 });
      k.hemi(14478591, 9075302, 0.8);
      k.sun(16773334, 2.4, [0.55, 1, -0.35], { span: 12 });
    }
  }
};
export {
  marketStreet
};
