/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BoxGeometry, Color, CylinderGeometry, PlaneGeometry, TorusGeometry } from "@iwsdk/core";
import { noise3, paint, rbox, rod } from "../core.js";
import { blob, faceted, surface } from "../geo.js";
import { colorMat, doubleSided } from "../look.js";
import { terrain } from "../parts/nature.js";
const W = 3.8;
const H = 3.3;
function rockShell(k, z0, z1, seed) {
  const len = z0 - z1;
  const nu = 26;
  const nv = Math.round(len * 2.2);
  const g = surface(nu, nv, (u, v) => {
    const a = Math.PI * (1 - u);
    const z = z0 - v * len;
    const c = Math.cos(a);
    const s = Math.sin(a);
    let x = Math.sign(c) * Math.pow(Math.abs(c), 0.75) * (W / 2 + 0.25);
    let y = Math.pow(s, 0.6) * H;
    const n = noise3(x * 0.9 + 3, y * 0.9, z * 0.9, seed) - 0.5;
    const n2 = noise3(x * 2.7, y * 2.7 + 5, z * 2.7, seed + 1) - 0.5;
    const out = 0.55 * n + 0.18 * n2;
    const nx = c;
    const ny = s;
    x += nx * out;
    y += ny * out * 0.7;
    if (u < 0.02 || u > 0.98) y = Math.min(y, 0) - 0.05;
    return [x, y, z];
  }, { flip: true });
  const f = faceted(g);
  const base = [new Color(7035466), new Color(5917760), new Color(8022616), new Color(4866104)];
  paint(f, (x, y, z) => {
    const n = noise3(x * 0.6, y * 0.6, z * 0.6, seed + 7);
    const c = base[Math.floor(n * 3.99)].clone();
    const streak = noise3(x * 0.3, y * 4, z * 0.3, seed + 3);
    if (streak > 0.72) c.lerp(new Color(9075298), 0.5);
    return c.multiplyScalar(0.8 + 0.3 * noise3(x * 3, y * 3, z * 3, seed + 9));
  }, true);
  k.bgGeo(f, doubleSided("vc.flat"));
}
function timberSet(k, z, lagging) {
  const px = W / 2 - 0.25;
  for (const s of [-1, 1]) {
    k.geo(rbox(0.22, 2.75, 0.22, 0.02), "wood.dark", { p: [s * px, 1.37, z], r: [0, 0, s * 0.05] });
    k.geo(rbox(0.3, 0.1, 0.3, 0.02), "wood.mid", { p: [s * (px - 0.02), 0.05, z] });
  }
  k.geo(rbox(W - 0.1, 0.24, 0.24, 0.02), "wood.dark", { p: [0, 2.82, z] });
  for (const s of [-1, 1]) k.geo(rbox(0.12, 0.3, 0.12, 0.01), "wood.mid", { p: [s * (px - 0.18), 2.6, z], r: [0, 0, s * 0.8] });
  for (let i = 0; i < 5; i++) k.geo(rbox(0.2, 0.05, lagging, 0.01), i % 2 ? "wood.mid" : "wood.dark", { p: [-0.9 + i * 0.45, 2.97, z - lagging / 2] });
}
function lantern(k, p, light) {
  const [x, y, z] = p;
  k.geo(new CylinderGeometry(0.075, 0.075, 0.02, 10), "metal.iron", { p: [x, y + 0.13, z] });
  k.geo(new CylinderGeometry(0.06, 0.06, 0.16, 10), colorMat(16757845, "glow"), { p: [x, y + 0.04, z] });
  k.geo(new CylinderGeometry(0.08, 0.08, 0.025, 10), "metal.iron", { p: [x, y - 0.05, z] });
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * Math.PI * 2 + 0.4;
    k.geo(rod([x + Math.cos(a) * 0.072, y - 0.05, z + Math.sin(a) * 0.072], [x + Math.cos(a) * 0.072, y + 0.13, z + Math.sin(a) * 0.072], 6e-3), "metal.iron");
  }
  k.geo(new TorusGeometry(0.05, 6e-3, 5, 12, Math.PI), "metal.iron", { p: [x, y + 0.14, z] });
  k.geo(rod([x, y + 0.19, z], [x, 2.7, z], 4e-3), "metal.iron");
  if (light) k.lamp([x, y, z + 0.15], 16752714, 5.5, 7, 1.7);
}
function oreCart(k, z, loaded) {
  const b = k.b.at({ p: [0, 0, z] });
  const rust = colorMat(8014386, "iron");
  b.add(rbox(1, 0.55, 1.3, 0.04), rust, { p: [0, 0.62, 0] });
  b.add(rbox(1.08, 0.06, 1.38, 0.02), "metal.iron", { p: [0, 0.92, 0] });
  b.add(rbox(0.86, 0.06, 1.16, 0.02), "metal.iron", { p: [0, 0.34, 0] });
  for (const sx of [-1, 1]) b.add(rbox(0.04, 0.5, 1.32, 0.01), "metal.iron", { p: [sx * 0.5, 0.62, 0] });
  for (const sz of [-0.4, 0.4]) {
    b.add(rod([-0.46, 0.2, sz], [0.46, 0.2, sz], 0.025), "metal.dark");
    for (const sx of [-1, 1]) {
      b.add(new CylinderGeometry(0.17, 0.17, 0.06, 14), "metal.iron", { p: [sx * 0.45, 0.2, sz], r: [0, 0, Math.PI / 2] });
      b.add(new CylinderGeometry(0.19, 0.19, 0.02, 14), "metal.dark", { p: [sx * 0.42, 0.2, sz], r: [0, 0, Math.PI / 2] });
    }
  }
  b.add(rod([0, 0.45, 0.65], [0, 0.45, 0.85], 0.03), "metal.iron");
  if (loaded) {
    for (let i = 0; i < 9; i++) {
      const x = -0.32 + i % 3 * 0.32 + k.range(-0.05, 0.05);
      const zz = -0.4 + Math.floor(i / 3) * 0.4 + k.range(-0.05, 0.05);
      b.add(blob(0.2 + k.range(0, 0.06), { seed: i + 3, amp: 0.3 }), "stone.dark", { p: [x, 0.92 + k.range(0, 0.06), zz] });
    }
    for (let i = 0; i < 7; i++) b.add(blob(0.05, { seed: i + 30, amp: 0.3 }), "metal.gold", { p: [k.range(-0.35, 0.35), 1.05 + k.range(0, 0.08), k.range(-0.45, 0.45)] });
  }
  return [0, 1, z];
}
const mineTunnel = {
  mineTunnel: {
    desc: "Lantern-lit mine tunnel: rough rock walls, timber sets with lagging, rail track on sleepers running into the dark, a loaded ore cart, glowing crystal veins and gold flecks, crates, barrels, tools and a daylight portal behind the player; dark warm fog",
    tags: ["mine", "mining", "tunnel", "cave", "dwarf", "gold", "crystal", "underground", "rails", "cart", "dark"],
    theme: "medieval",
    size: [3.8, 24],
    spots: {
      player: "at the tunnel mouth end, between the rails",
      work: "ore cart load (top of the cart)",
      cart: "ore cart centre on the rails",
      customer: "miner NPC beside the cart",
      queue: "standing spots along the wall towards the dark end",
      ui: "left of the track at eye height, clear of the timbers",
      ore: "ore / crystal vein points on the walls to mine (list)",
      rails: "rail centre line points from the player into the tunnel (list)",
      lanterns: "lantern positions (list)",
      face: "rock face at the dark end of the tunnel"
    },
    build(k) {
      const z0 = 4;
      const len = k.d;
      const z1 = z0 - len;
      if (!k.mr) {
        k.ceiling(H - 0.4);
        rockShell(k, z0, z1, k.seed + 2);
        k.bgGeo(faceted(blob([W / 2 + 0.6, H + 0.4, 1.2], { seed: k.seed + 5, amp: 0.25, detail: 3 })), "stone.dark", { p: [0, 1.2, z1 - 0.3] });
        k.geo(new PlaneGeometry(W + 1, H + 1), colorMat(16771264, "glow"), { p: [0, H / 2, z0 + 0.4], r: [0, Math.PI, 0] });
        k.lamp([0, 2, z0 - 0.5], 16770752, 4, 7, 1.5);
        const tb = k.bg.at({ p: [0, 0, (z0 + z1) / 2] });
        terrain(tb, { size: [W + 0.4, len], res: 64, amp: 0.04, palette: "soil", seed: k.seed });
        k.floor(W, len, [0, (z0 + z1) / 2]);
        k.solid([0.3, 3, len], [-W / 2 + 0.05, 1.5, (z0 + z1) / 2]);
        k.solid([0.3, 3, len], [W / 2 - 0.05, 1.5, (z0 + z1) / 2]);
        k.solid([W, 3, 0.3], [0, 1.5, z1 + 0.2]);
      }
      const rails = [];
      const rz0 = k.mr ? 1.5 : z0 - 0.3;
      const rz1 = k.mr ? -1.5 : z1 + 1.5;
      for (let z = rz0; z > rz1; z -= 0.62) k.geo(rbox(1.3, 0.08, 0.18, 0.015), "wood.dark", { p: [0, 0.04, z + k.range(-0.03, 0.03)], r: [0, k.range(-0.04, 0.04), 0] });
      k.geo(new BoxGeometry(1.1, 0.05, rz0 - rz1), "stone.dark", { p: [0, 0.01, (rz0 + rz1) / 2] });
      for (const s of [-1, 1]) {
        k.geo(new BoxGeometry(0.05, 0.06, rz0 - rz1), "metal.dark", { p: [s * 0.45, 0.11, (rz0 + rz1) / 2] });
        k.geo(new BoxGeometry(0.09, 0.02, rz0 - rz1), "metal.iron", { p: [s * 0.45, 0.085, (rz0 + rz1) / 2] });
      }
      for (let z = 2.5; z > rz1; z -= 1.5) rails.push([0, 0.12, z]);
      k.spotList("rails", rails);
      const cartZ = k.mr ? -0.2 : 0.4;
      k.spot("work", oreCart(k, cartZ, true));
      k.spot("cart", [0, 0.12, cartZ]);
      k.spot("player", [0, 0, cartZ + 2.1], Math.PI);
      k.spot("customer", [1.15, 0, cartZ - 0.2], -Math.PI / 2);
      k.spot("ui", [-1, 1.6, cartZ + 0.7]);
      const lanterns = [];
      if (!k.mr) {
        let li = 0;
        for (let z = z0 - 0.6; z > z1 + 1; z -= 2.4) {
          timberSet(k, z, 2.4);
          if (Math.round((z0 - z) / 2.4) % 2 === 0) {
            const p = [0.75 * (li % 2 ? 1 : -1), 2.25, z + 0.18];
            lantern(k, p, li < 3);
            lanterns.push(p);
            li++;
          }
        }
      } else {
        const p = [-0.8, 1.2, cartZ];
        k.geo(rbox(0.3, 0.9, 0.3, 0.02), "wood.dark", { p: [-0.8, 0.45, cartZ] });
        lantern(k, [-0.8, 1, cartZ], true);
        lanterns.push(p);
      }
      k.spotList("lanterns", lanterns);
      const ore = [];
      const veinZ = k.mr ? [] : [-1.6, -4.4, -7.3, -10.5, -14];
      veinZ.forEach((z, i) => {
        const s = i % 2 ? 1 : -1;
        const x = s * (W / 2 - 0.05);
        const y = 0.9 + k.range(0, 0.9);
        const c = k.asset("crystalCluster", { p: [x, y, z], s: 2.2 + k.range(0, 0.8) }, { variant: i % 3 === 2 ? "emerald" : "amethyst", seed: k.seed + i });
        if (c) c.rotation.set(0, 0, -s * 1.25);
        for (let j = 0; j < 6; j++) k.geo(blob(0.035, { seed: i * 9 + j, amp: 0.4 }), "metal.gold", { p: [x - s * 0.03, y + k.range(-0.4, 0.4), z + k.range(-0.5, 0.5)] });
        ore.push([x - s * 0.15, y, z]);
        if (i < 1) k.lamp([x - s * 0.35, y, z], i % 3 === 2 ? 6291376 : 13011967, 1.2, 2.5, 2);
      });
      k.spotList("ore", ore);
      k.spot("face", [0, 1.2, z1 + 0.8]);
      k.spotList("queue", [[-1.2, 0, cartZ - 1.5], [-1.2, 0, cartZ - 2.4], [-1.2, 0, cartZ - 3.3]]);
      if (!k.mr) {
        k.instances("crate", [{ p: [-1.35, 0, 2.6], ry: 0.2 }, { p: [-1.3, 0.35, 2.55], ry: -0.3 }, { p: [1.4, 0, -5.8], ry: 0.5 }, { p: [1.38, 0, -12.2], ry: 0.1 }], { variant: "wood" });
        k.instances("barrel", [{ p: [1.35, 0, 2.2] }, { p: [-1.35, 0, -8.6], ry: 1 }], { variant: "wood" });
        k.asset("spade", { p: [1.55, 0.05, 1.4], ry: 0.3 });
        k.asset("rockHammer", { p: [-1.3, 0.7, 2.6], ry: 1.2 });
        k.asset("bucket", { p: [1.1, 0, 3] }, { variant: "steel" });
        k.asset("woodLog", { p: [-1.25, 0, -3.6], ry: Math.PI / 2 }, { variant: "pile" });
        for (let i = 0; i < k.n(8); i++) {
          const s = i % 2 ? 1 : -1;
          k.geo(faceted(blob(0.15 + k.range(0, 0.25), { seed: k.seed + i * 3, amp: 0.35 })), "stone.dark", { p: [s * (W / 2 - 0.35 - k.range(0, 0.2)), 0.05, 3 - i * 2.6 + k.range(-0.6, 0.6)] });
        }
      }
      k.env({ sky: 2760728, horizon: 1709071, ground: 920328, background: 722950, fog: k.mr ? null : { color: 1182985, near: 5, far: 19 }, ibl: 0.15 });
      k.hemi(9071178, 1708556, k.mr ? 0.8 : 0.35);
      k.sun(16767144, k.mr ? 1.2 : 0.35, [0.2, 1, 0.8], { span: 6, target: [0, 0, 0] });
    }
  }
};
export {
  mineTunnel
};
