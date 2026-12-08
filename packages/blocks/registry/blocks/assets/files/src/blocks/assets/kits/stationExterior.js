/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BoxGeometry, CylinderGeometry, Mesh, MeshBasicMaterial, SphereGeometry } from "@iwsdk/core";
import { rbox, rod } from "../core.js";
import { colorMat } from "../look.js";
const HULL_R = 2.2;
function hullModule(k, z0, z1) {
  const len = z1 - z0;
  const cz = (z0 + z1) / 2;
  const cy = -HULL_R;
  k.geo(new CylinderGeometry(HULL_R, HULL_R, len, 40, 1, false), "paint.white", { p: [0, cy, cz], r: [Math.PI / 2, 0, 0] });
  for (let z = z0 + 0.9; z < z1; z += 1.8) k.geo(new CylinderGeometry(HULL_R + 0.012, HULL_R + 0.012, 0.05, 40, 1, true), "metal.dark", { p: [0, cy, z], r: [Math.PI / 2, 0, 0] });
  for (const a of [-0.9, -0.45, 0.45, 0.9]) {
    k.geo(new BoxGeometry(0.04, 0.03, len), "metal.brushed", { p: [Math.sin(a) * (HULL_R + 0.01), cy + Math.cos(a) * (HULL_R + 0.01), cz], r: [0, 0, -a] });
  }
  for (let z = z0 + 0.5; z < z1 - 0.6; z += 1.8) {
    for (const s of [-1, 1]) {
      const a = s * (0.65 + k.range(-0.05, 0.05));
      const gold = k.chance(0.3);
      k.geo(rbox(0.9, 0.035, 1.2, 0.03), gold ? "metal.gold" : "fabric.light", { p: [Math.sin(a) * (HULL_R + 0.02), cy + Math.cos(a) * (HULL_R + 0.02), z + 0.45], r: [0, 0, -a] });
    }
  }
  k.geo(new CylinderGeometry(HULL_R * 0.98, HULL_R, 0.3, 40), "metal.brushed", { p: [0, cy, z0], r: [Math.PI / 2, 0, 0] });
  k.geo(new CylinderGeometry(HULL_R, HULL_R * 0.98, 0.3, 40), "metal.brushed", { p: [0, cy, z1], r: [Math.PI / 2, 0, 0] });
}
function solarWing(k, s, y, z, n) {
  const len = 3.2 * n + 1;
  k.geo(new BoxGeometry(len, 0.18, 0.18), "metal.brushed", { p: [s * (HULL_R + len / 2), y, z] });
  for (let i = 0; i < Math.floor(len / 0.6); i++) {
    const x = s * (HULL_R + 0.3 + i * 0.6);
    k.geo(rod([x, y - 0.09, z - 0.09], [x + s * 0.6, y + 0.09, z + 0.09], 0.012), "metal.dark");
  }
  const cell = colorMat(1916810, "gloss");
  const cell2 = colorMat(2774704, "gloss");
  for (let i = 0; i < n; i++) {
    const x = s * (HULL_R + 1.2 + i * 3.2 + 1.5);
    for (const side of [-1, 1]) {
      const pz = z + side * 2.1;
      k.geo(rbox(3, 0.03, 3.6, 0.01), "metal.gold", { p: [x, y, pz] });
      for (let a = 0; a < 5; a++)
        for (let b2 = 0; b2 < 6; b2++) {
          k.geo(new BoxGeometry(0.56, 0.012, 0.56), (a + b2) % 2 ? cell : cell2, { p: [x - 1.2 + a * 0.6, y + 0.022, pz - 1.5 + b2 * 0.6] });
        }
      k.geo(new BoxGeometry(3, 0.05, 0.06), "metal.brushed", { p: [x, y, z + side * 0.3] });
    }
  }
}
const stationExterior = {
  stationExterior: {
    desc: "Spacewalk on a space station hull: white module with seams and blanket patches, a walkway of handrails leading to an airlock hatch, service panel, solar array wings and radiators, a docked capsule, Earth below with a starfield and the sun; floats (no physics floor; locomotion walkway only)",
    tags: ["space", "spacewalk", "eva", "station", "orbit", "astronaut", "iss", "repair", "airlock", "zero-g"],
    theme: "space",
    size: [6, 16],
    floating: true,
    spots: {
      player: "on the hull walkway, start of the handrail path",
      work: "service panel on the hull ahead (repair point)",
      airlock: "airlock hatch opening at the end of the walkway",
      customer: "crewmate position next to the work panel",
      queue: "tether points along the walkway",
      path: "walkway centre line from the player to the airlock (list)",
      handrails: "handrail grip points along both sides (list)",
      ui: "floating panel position left of the path, eye height",
      solar: "solar array root (for repair tasks)",
      planet: "centre of the planet backdrop"
    },
    build(k) {
      const z0 = -9;
      const z1 = 6;
      if (!k.mr) {
        hullModule(k, z0, z1);
        k.geo(new SphereGeometry(2.5, 32, 20), "paint.white", { p: [0, -HULL_R, z0 - 1.6] });
        k.geo(new CylinderGeometry(1, 1, 0.9, 28), "metal.brushed", { p: [0, -0.2, z0 - 0.4], r: [Math.PI / 2, 0, 0] });
        k.geo(new CylinderGeometry(1.08, 1.08, 0.2, 28), "paint.primary", { p: [0, -0.2, z0 + 0.05], r: [Math.PI / 2, 0, 0] });
      }
      if (!k.mr) k.asset("airlockHatch", { p: [0, -0.95, z0 + 0.18] }, { variant: "airlock", state: { open: 0.15 } });
      k.spot("airlock", [0, -0.2, z0 + 0.7]);
      const path = [];
      for (let z = 4.5; z >= z0 + 1.2; z -= 1) path.push([0, 0.02, z]);
      k.spotList("path", path);
      const grips = [];
      if (!k.mr) {
        for (let z = z1 - 0.6; z > z0 + 0.6; z -= 0.62) k.geo(rbox(1, 0.04, 0.58, 0.01), "metal.brushed", { p: [0, 0.02, z] });
        for (let z = z1 - 0.6; z > z0 + 0.6; z -= 0.62) k.geo(new BoxGeometry(1, 5e-3, 0.04), "paint.accent", { p: [0, 0.045, z - 0.27] });
        for (let z = 4.6; z > z0 + 1; z -= 1.1) {
          for (const s of [-1, 1]) {
            const x = s * 0.72;
            k.geo(rod([x, 0.14, z - 0.32], [x, 0.14, z + 0.32], 0.017, 0.017, 8), "paint.accent");
            for (const dz of [-0.26, 0.26]) {
              k.geo(rod([x, 0.02, z + dz], [x, 0.14, z + dz], 0.014, 0.012, 6), "metal.brushed");
              k.geo(rbox(0.07, 0.015, 0.07, 6e-3), "metal.dark", { p: [x, 0.025, z + dz] });
            }
            k.geo(rod([x, 0.14, z - 0.1], [x, 0.14, z + 0.1], 0.021, 0.021, 8), "rubber.grip");
            grips.push([x, 0.14, z]);
          }
        }
      }
      k.spotList("handrails", grips);
      k.spotList("queue", path.filter((_, i) => i % 3 === 1).map((p) => [0.45, 0.05, p[2]]));
      k.asset("stationPanel", { p: [0.95, 0.08, 0.2] }, { variant: "broken" });
      k.spot("work", [0.95, 0.45, 0.25]);
      k.spot("customer", [1.6, 0.02, 0.9], -Math.PI / 2);
      k.asset("scifiCrate", { p: [-0.9, 0.04, -3.2], ry: 0.3 });
      k.asset("oxygenTank", { p: [-0.75, 0.04, 1.6], ry: 0.2 });
      k.asset("repairTool", { p: [0.55, 0.06, 1], ry: 0.8 });
      k.spot("player", [0, 0.04, 3.6], Math.PI);
      k.spot("ui", [-1.1, 1.5, 2.2]);
      k.spot("planet", [-55, -25, -150]);
      k.spot("solar", [HULL_R + 1, -0.5, -4.2]);
      if (!k.mr) {
        k.geo(rod([1.2, -0.4, -5], [1.6, 1.6, -5], 0.025), "metal.brushed");
        k.geo(new SphereGeometry(0.05, 8, 6), "glow.bad", { p: [1.6, 1.62, -5] });
        k.geo(rod([-1.3, -0.5, 4.5], [-1.8, 1, 4.5], 0.02), "metal.brushed");
        k.geo(new CylinderGeometry(0.35, 0.05, 0.2, 16), "paint.white", { p: [-1.85, 1.1, 4.5], r: [0.4, 0, 0.5] });
        for (const z of [3.5, -1.5, -6.5]) {
          k.geo(new SphereGeometry(0.06, 8, 6), "glow.ok", { p: [0.75, 0.1, z] });
          k.geo(new SphereGeometry(0.06, 8, 6), "glow.bad", { p: [-0.75, 0.1, z] });
        }
        const tz = -4.2;
        k.geo(new BoxGeometry(HULL_R * 2 + 0.6, 0.5, 0.5), "metal.brushed", { p: [0, -0.5, tz] });
        for (let i = -4; i <= 4; i++) k.geo(rod([i * 0.6, -0.75, tz - 0.25], [i * 0.6 + 0.6, -0.25, tz + 0.25], 0.015), "metal.dark");
        solarWing(k, 1, -0.5, tz, k.density > 0.5 ? 3 : 2);
        solarWing(k, -1, -0.5, tz, k.density > 0.5 ? 3 : 2);
        for (const s of [-1, 1]) {
          for (let i = 0; i < 3; i++) k.geo(rbox(1.6, 0.04, 2.4, 0.01), "paint.white", { p: [s * 3.2, -2.6 - i * 0.05, 1.5 + i * 2.5], r: [0.1, 0, s * 0.5] });
        }
        k.geo(new CylinderGeometry(0.6, 0.6, 0.8, 20), "metal.brushed", { p: [-HULL_R - 0.3, -HULL_R, 2], r: [0, 0, Math.PI / 2] });
        k.geo(new CylinderGeometry(1, 1.7, 2.2, 24), "paint.white", { p: [-HULL_R - 1.8, -HULL_R, 2], r: [0, 0, Math.PI / 2] });
        k.geo(new CylinderGeometry(1.72, 1.72, 0.3, 24), "metal.dark", { p: [-HULL_R - 3, -HULL_R, 2], r: [0, 0, Math.PI / 2] });
        for (let i = 0; i < 4; i++) k.geo(rbox(0.25, 0.2, 0.02, 0.02), "glass.tinted", { p: [-HULL_R - 1.5, -HULL_R + 0.8, 2 + (i - 1.5) * 0.35], r: [0, 0, 0.7] });
        k.backdrop("planet", { p: [-55, -120, -150] }, { variant: "earth", params: { r: 95 } });
        k.backdrop("planet", { p: [90, 45, -170] }, { variant: "moon", params: { r: 6 } });
        k.backdrop("spaceship", { p: [-13, 3.5, -24], ry: 0.9 }, { variant: "shuttle" });
        k.stars(2600, 230, { size: 1.6 });
        const sd = 240;
        const sv = [0.7 * sd * 0.78, 0.8 * sd * 0.78, 0.45 * sd * 0.78];
        k.add(new Mesh(new SphereGeometry(5, 16, 12), new MeshBasicMaterial({ color: 16776176, fog: false })), { p: sv });
        for (const [r, o] of [[10, 0.25], [18, 0.1]]) {
          k.add(new Mesh(new SphereGeometry(r, 16, 12), new MeshBasicMaterial({ color: 16771512, transparent: true, opacity: o, depthWrite: false, fog: false })), { p: sv });
        }
        k.sky(197643, 660528, 660528, 260);
        k.floor(1.6, z1 - z0, [0, (z0 + z1) / 2]);
      }
      k.env({ sky: 725024, horizon: 2375790, ground: 1053724, background: 131850, fog: null, ibl: 0.25 });
      k.hemi(5929912, 1053464, 0.35);
      k.sun(16774888, 3.2, [0.7, 0.8, 0.45], { span: 9, target: [0, -1, -2] });
      k.lamp([-30, -40, -60], 7317759, 400, 0, 0);
    }
  }
};
export {
  stationExterior
};
