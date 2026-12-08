/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BufferAttribute, BufferGeometry, CatmullRomCurve3, Vector3 } from "@iwsdk/core";
import { noise3, rod } from "../core.js";
import { colorMat, doubleSided } from "../look.js";
function trailRibbon(k, curve, width) {
  const n = 120;
  const pos = [];
  const col = [];
  const idx = [];
  const t = new Vector3();
  const p = new Vector3();
  for (let i = 0; i <= n; i++) {
    curve.getPointAt(i / n, p);
    curve.getTangentAt(i / n, t);
    const sx = -t.z;
    const sz = t.x;
    const l = Math.hypot(sx, sz) || 1;
    const edge0 = (s) => Math.abs(s) > 0.5;
    for (const s of [-1, -0.35, 0.35, 1]) {
      const x = p.x + sx / l * s * width * 0.5;
      const z = p.z + sz / l * s * width * 0.5;
      pos.push(x, k.surfaceAt(x, z) + (edge0(s) ? 0.06 : 0.1), z);
      const edge = Math.abs(s) > 0.5;
      const v = 0.86 + 0.06 * noise3(x * 2, 0, z * 2, 5);
      const rut = noise3(x * 6, 1, z * 6, 9) > 0.62 ? 0.93 : 1;
      if (edge) col.push(v * 0.95, v * 0.97, v * 1.02);
      else col.push(v * 0.66 * rut, v * 0.73 * rut, v * 0.88 * rut);
    }
    if (i < n) {
      const a = i * 4;
      for (let j = 0; j < 3; j++) idx.push(a + j, a + j + 5, a + j + 1, a + j, a + j + 4, a + j + 5);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  k.bgGeo(g, doubleSided(11780822));
}
const snowForest = {
  snowForest: {
    desc: "Snowy pine forest clearing: rolling snow terrain, snow-laden pines in depth, a winding packed-snow trail (spots.trail), boulders and drifts, a campfire with log seats, a sled and a snowman, distant snowy mountains, pale winter sky with soft fog",
    tags: ["snow", "winter", "forest", "pine", "trail", "christmas", "ski", "hike", "snowball", "cold", "frozen", "frozen lake", "ice fishing", "sled", "sledding", "outdoor"],
    theme: "snow",
    size: [30, 30],
    spots: {
      player: "start of the trail at the clearing edge",
      work: "campfire centre in the clearing",
      customer: "friend standing by the fire",
      queue: "log seats around the fire (seat points)",
      ui: "beside the trail, eye height",
      trail: "trail centre line from the player into the forest (list, on the ground)",
      fire: "campfire flame point",
      sled: "sled on the trail",
      clearing: "open snow for games (snowball fights, building)"
    },
    build(k) {
      const S = Math.max(k.w, k.d);
      if (!k.mr) {
        k.backdrop("skyDome", { p: [0, 0, 0] }, { variant: "day" });
        k.backdrop("horizonRing", { p: [0, 0, 0] }, { variant: "mountains" });
        k.terrain({ size: S + 30, res: 72, amp: 0.9, palette: "snow", flatRadius: 6, edgeDip: 0.6, seed: k.seed + 3 });
      }
      const ctrl = [[0.4, 0, 6.5], [0, 0, 3.5], [-1.4, 0, 0.5], [-1, 0, -3.5], [1.6, 0, -7], [2.2, 0, -11], [0, 0, -15], [-3, 0, -19]];
      const curve = new CatmullRomCurve3(ctrl.map((p) => new Vector3(p[0], 0, p[2])));
      const trail = [];
      for (let i = 0; i <= 24; i++) {
        const p = curve.getPointAt(i / 24);
        trail.push([p.x, k.surfaceAt(p.x, p.z), p.z]);
      }
      k.spotList("trail", trail);
      if (!k.mr) trailRibbon(k, curve, 1.5);
      const nearTrail = (x, z, r) => {
        for (let i = 0; i <= 40; i++) {
          const p = curve.getPointAt(i / 40);
          if (Math.hypot(p.x - x, p.z - z) < r) return true;
        }
        return false;
      };
      const fire = k.mr ? [0, 0, 0] : k.onGround(1.9, 1);
      k.asset("campfire", { p: fire }, { variant: "campfire", state: { lit: true } });
      k.spot("work", [fire[0], fire[1] + 0.25, fire[2]]);
      k.spot("fire", [fire[0], fire[1] + 0.45, fire[2]]);
      k.lamp([fire[0], fire[1] + 0.7, fire[2]], 16747066, 5, 8, 1.6);
      const seats = [];
      [[-1.35, 0.15, 0.4], [0.25, -1.3, 1.9], [1.4, 0.35, 3]].forEach(([dx, dz, ry], i) => {
        const x = fire[0] + dx;
        const z = fire[2] + dz;
        k.asset("woodLog", { p: [x, k.surfaceAt(x, z), z], ry }, { variant: "log", seed: i + 2 });
        seats.push([x, k.surfaceAt(x, z) + 0.35, z]);
      });
      k.spotList("queue", seats);
      k.spot("customer", [fire[0] + 0.6, fire[1], fire[2] - 1], k.yawTo([fire[0] + 0.6, 0, fire[2] - 1], fire));
      k.spot("player", k.mr ? [0, 0, 1.8] : [trail[1][0], trail[1][1], trail[1][2]], Math.PI);
      k.spot("ui", k.mr ? [-0.8, 1.4, 1] : [-1.6, k.surfaceAt(-1.6, 3.4) + 1.6, 3.4]);
      k.spot("clearing", k.mr ? [0, 0, -1] : [-2.6, k.surfaceAt(-2.6, -1), -1]);
      const sp = curve.getPointAt(0.32);
      const sledYaw = Math.atan2(curve.getTangentAt(0.32).x, curve.getTangentAt(0.32).z);
      k.asset("snowGear", { p: k.mr ? [-0.7, 0, 0.6] : [sp.x + 0.5, k.surfaceAt(sp.x + 0.5, sp.z), sp.z], ry: sledYaw }, { variant: "toboggan" });
      k.spot("sled", k.mr ? [-0.7, 0, 0.6] : [sp.x + 0.5, k.surfaceAt(sp.x + 0.5, sp.z), sp.z]);
      if (k.mr) {
        k.hemi(15266047, 10135736, 1);
        k.sun(16774374, 1.8, [0.5, 0.8, 0.4], { span: 3 });
        return;
      }
      k.asset("snowPile", { p: k.onGround(-3.6, 1.6), ry: 0.4 }, { variant: "pile" });
      k.asset("snowPile", { p: k.onGround(4.6, -2.4), ry: 1.4 }, { variant: "drift" });
      k.asset("snowFort", { p: k.onGround(-4.8, -3.6), ry: 0.6 });
      const pines = [];
      const pinesSmall = [];
      const want = k.n(70);
      for (let tries = 0; pines.length + pinesSmall.length < want && tries < 2e3; tries++) {
        const r = 6 + Math.pow(k.rnd(), 0.8) * (S / 2 + 6);
        const a = k.rnd() * Math.PI * 2;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        if (nearTrail(x, z, 2.2)) continue;
        if (Math.hypot(x - fire[0], z - fire[2]) < 5) continue;
        const pl = { p: [x, k.surfaceAt(x, z) - 0.1, z], ry: k.rnd() * 6.28, s: 0.8 + k.rnd() * 0.7 };
        (k.chance(0.35) ? pinesSmall : pines).push(pl);
      }
      k.instances("tree", pines, { variant: "snowyPine", seed: 3 });
      k.instances("tree", pinesSmall.map((p) => ({ ...p, s: (p.s ?? 1) * 0.6 })), { variant: "snowyPine", seed: 8 });
      const dead = [];
      for (let i = 0; i < k.n(6); i++) {
        const a = k.rnd() * 6.28;
        const r = 8 + k.rnd() * 10;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        if (!nearTrail(x, z, 2)) dead.push({ p: [x, k.surfaceAt(x, z), z], ry: k.rnd() * 6, s: 0.9 });
      }
      k.instances("tree", dead, { variant: "dead" });
      const rocks = [];
      for (let i = 0; i < k.n(10); i++) {
        const a = k.rnd() * 6.28;
        const r = 4.5 + k.rnd() * 12;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        if (!nearTrail(x, z, 1.4)) rocks.push({ p: [x, k.surfaceAt(x, z) - 0.15, z], ry: k.rnd() * 6, s: 0.5 + k.rnd() * 0.7 });
      }
      k.instances("rock", rocks, { variant: "boulder" });
      for (let i = 2; i < trail.length - 1; i += 2) {
        const a = curve.getPointAt(i / 24);
        const t = curve.getTangentAt(i / 24);
        const s = i % 4 === 0 ? 1 : -1;
        const x = a.x - t.z * s * 1.05;
        const z = a.z + t.x * s * 1.05;
        const y = k.surfaceAt(x, z);
        k.geo(rod([x, y - 0.1, z], [x, y + 1, z], 0.025, 0.02, 6), "wood.dark");
        k.geo(rod([x, y + 1, z], [x, y + 1.25, z], 0.027, 0.027, 6), colorMat(16742954, "satin"));
      }
      for (const i of [11]) {
        const p = trail[i];
        k.asset("signboard", { p: [p[0] + 1.1, p[1], p[2]], ry: -0.3 }, { variant: "blade", params: { text: "TRAIL" } });
      }
      k.env({ sky: 12178671, horizon: 15003382, ground: 13161698, background: 14674419, fog: { color: 14543090, near: 14, far: 70 }, ibl: 0.7 });
      k.hemi(14674687, 9413308, 0.9);
      k.sun(16771532, 2.2, [-0.6, 0.55, -0.5], { span: 16 });
    }
  }
};
export {
  snowForest
};
