/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BoxGeometry, Color, ConeGeometry, CylinderGeometry, Group, Mesh, PlaneGeometry, SphereGeometry, TorusGeometry } from "@iwsdk/core";
import { anchorPosition, makeAsset } from "../asset.js";
import { merge, noise3, paint, rbox, rng, rod, xf } from "../core.js";
import { instanceObject, tileFloor } from "../kit-ctx.js";
import { colorMat } from "../look.js";
const STONE = [6448746, 5922402, 7106158, 6710882, 5790816, 7368810, 6186086];
function rubble(w, h, d, r) {
  const g = new BoxGeometry(w, h, d);
  const p = g.getAttribute("position");
  const off = /* @__PURE__ */ new Map();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    if (z < 0) continue;
    const key = `${Math.sign(x)}${Math.sign(y)}`;
    let o = off.get(key);
    if (!o) {
      const inset = 6e-3 + r() * 0.01;
      o = [-Math.sign(x) * (inset + r() * w * 0.08), -Math.sign(y) * (inset + r() * h * 0.12)];
      off.set(key, o);
    }
    p.setXYZ(i, x + o[0], y + o[1], z);
  }
  const idx = g.getIndex();
  if (idx) g.setIndex(Array.from(idx.array).slice(0, 30));
  g.deleteAttribute("uv");
  g.computeVertexNormals();
  return g;
}
function stoneWall(x0, x1, y0, y1, seed, o = {}) {
  const t = o.t ?? 0.4;
  const sc = o.scale ?? 1.45;
  const r = rng(seed * 97 + 13);
  const geos = [];
  const mortar = new Color(3420203);
  geos.push(paint(xf(new BoxGeometry(x1 - x0, y1 - y0, t - 0.02), { p: [(x0 + x1) / 2, (y0 + y1) / 2, -t / 2] }), () => mortar));
  const c = new Color();
  const tmp = new Color();
  let y = y0 + 8e-3;
  let row = 0;
  while (y < y1 - 0.04) {
    const ch = Math.min((0.1 + r() * 0.12) * sc, y1 - y - 8e-3);
    let x = x0 + 8e-3 - (row % 2 ? r() * 0.14 * sc : 0);
    while (x < x1 - 0.04) {
      const cw = (0.16 + r() * 0.2) * sc;
      const a = Math.max(x, x0 + 8e-3);
      const b = Math.min(x + cw, x1 - 8e-3);
      if (b - a > 0.04) {
        const sd = 0.04 + r() * 0.025;
        const g = rubble(b - a - 0.016, ch - 0.016 - r() * 0.02, sd, r);
        const cx = (a + b) / 2;
        const cy = y + ch / 2;
        xf(g, { p: [cx, cy, sd / 2 - 0.02 + r() * 0.01], r: [(r() - 0.5) * 0.04, (r() - 0.5) * 0.05, (r() - 0.5) * 0.04] });
        c.setHex(STONE[Math.floor(r() * STONE.length)]);
        c.multiplyScalar((0.84 + r() * 0.24) * (o.shade ? o.shade(cx, cy) : 1));
        const cc = c.clone();
        geos.push(paint(g, (px, py, pz) => tmp.copy(cc).multiplyScalar(0.92 + 0.12 * noise3(px * 7, py * 7, pz * 7, seed))));
      }
      x += cw;
    }
    y += ch;
    row++;
  }
  return merge(geos, true);
}
function vc(g, c) {
  const col = new Color(c);
  return paint(g, () => col);
}
const BREWS = [9064416, 4181866, 15765546, 3837168, 15752360];
function cheapBottle(k, p, kind, color, s = 1, dull = false) {
  const b = k.b.at({ p, s: [s, s, s] });
  const lit = colorMat(color, "lit");
  const body = (g, tf) => dull ? b.add(vc(g, color), "vc.satin", tf) : b.add(g, lit, tf);
  if (kind === 0) {
    body(new SphereGeometry(0.045, 9, 6), { p: [0, 0.045, 0] });
    b.add(new CylinderGeometry(0.012, 0.014, 0.05, 7), "glass.tinted", { p: [0, 0.105, 0] });
    b.add(new CylinderGeometry(0.011, 0.01, 0.018, 6), "wood.raw", { p: [0, 0.135, 0] });
  } else if (kind === 1) {
    body(new CylinderGeometry(0.028, 0.03, 0.13, 8), { p: [0, 0.065, 0] });
    b.add(new CylinderGeometry(0.01, 0.026, 0.04, 8), "glass.tinted", { p: [0, 0.15, 0] });
    b.add(new CylinderGeometry(0.01, 9e-3, 0.02, 6), "wood.raw", { p: [0, 0.18, 0] });
  } else if (kind === 2) {
    body(new CylinderGeometry(0.042, 0.042, 0.09, 9), { p: [0, 0.045, 0] });
    b.add(new CylinderGeometry(0.046, 0.046, 0.02, 9), "wood.dark", { p: [0, 0.1, 0] });
  } else {
    body(new CylinderGeometry(0.014, 0.012, 0.09, 6), { p: [0, 0.045, 0] });
    b.add(new CylinderGeometry(9e-3, 9e-3, 0.015, 5), "wood.raw", { p: [0, 0.098, 0] });
  }
}
function cheapCandle(k, p, h) {
  const b = k.b.at({ p });
  b.add(new CylinderGeometry(0.022, 0.025, h, 8), "food.vanilla", { p: [0, h / 2, 0] });
  b.add(new ConeGeometry(0.012, 0.045, 6), colorMat(16760928, "glow"), { p: [0, h + 0.03, 0] });
}
function cheapTaper(k, p, h = 0.22) {
  const b = k.b.at({ p });
  b.add(new CylinderGeometry(0.045, 0.04, 0.014, 10), "metal.brass", { p: [0, 7e-3, 0] });
  b.add(new CylinderGeometry(0.014, 0.016, 0.03, 7), "metal.brass", { p: [0, 0.028, 0] });
  b.add(new CylinderGeometry(9e-3, 0.011, h, 7), "food.vanilla", { p: [0, 0.04 + h / 2, 0] });
  b.add(new ConeGeometry(0.01, 0.04, 6), colorMat(16760928, "glow"), { p: [0, 0.04 + h + 0.025, 0] });
}
function logFire(k, p, s, light) {
  const b = k.b.at({ p, s: [s, s, s] });
  const bark = [3811870, 4863012, 3154970];
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * Math.PI + 0.35;
    const g = vc(new CylinderGeometry(0.034, 0.04, 0.6, 7), bark[i]).rotateZ(Math.PI / 2 - 0.32).rotateY(a);
    b.add(g, "vc.matte", { p: [0, 0.07, 0] });
    b.add(new SphereGeometry(0.03, 6, 4), colorMat(16734746, "glow"), { p: [Math.cos(a) * 0.03, 0.12, -Math.sin(a) * 0.03] });
  }
  b.add(new CylinderGeometry(0.2, 0.22, 0.02, 12), colorMat(13647898, "glow"), { p: [0, 0.01, 0] });
  const r = rng(k.seed + 77);
  const outer = [];
  const inner = [];
  for (let i = 0; i < 9; i++) {
    const a = i / 9 * Math.PI * 2 + r() * 0.4;
    const rr = 0.15 + r() * 0.1;
    const h = 0.26 + r() * 0.18;
    outer.push(xf(new ConeGeometry(0.05, h, 6), { p: [Math.cos(a) * rr, 0.07 + h / 2, Math.sin(a) * rr], r: [Math.sin(a) * 0.45, 0, -Math.cos(a) * 0.45] }));
  }
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2 + 0.5;
    const rr = 0.1 + r() * 0.1;
    const h = 0.13 + r() * 0.07;
    inner.push(xf(new ConeGeometry(0.032, h, 6), { p: [Math.cos(a) * rr, 0.07 + h / 2, Math.sin(a) * rr], r: [Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3] }));
  }
  const fl = new Group();
  fl.name = "alchemy-flames";
  const mo = new Mesh(vc(merge(outer, false), 16777215), colorMat(15222796, "glow"));
  const mi = new Mesh(vc(merge(inner, false), 16777215), colorMat(16765530, "glow"));
  for (const m of [mo, mi]) {
    m.castShadow = false;
    fl.add(m);
  }
  k.add(fl, { p, s });
  const base = light?.intensity ?? 0;
  k.animate((t) => {
    fl.scale.set(s * (1 + 0.04 * Math.sin(t * 9.1)), s * (1 + 0.12 * Math.sin(t * 13.3) + 0.07 * Math.sin(t * 23.9)), s);
    fl.rotation.y = 0.15 * Math.sin(t * 3.1);
    if (light) light.intensity = base * (0.88 + 0.08 * Math.sin(t * 11.7) + 0.05 * Math.sin(t * 19.3));
  });
}
function hangingHerbs(k, p, drop, leaf, r) {
  const b = k.b.at({ p, r: [0, r() * 6, 0] });
  b.add(new CylinderGeometry(4e-3, 4e-3, drop, 4), 13152392, { p: [0, -drop / 2, 0] });
  b.add(new CylinderGeometry(0.018, 0.012, 0.06, 6), 8022586, { p: [0, -drop - 0.03, 0] });
  b.add(new CylinderGeometry(0.02, 0.02, 0.012, 6), 12098138, { p: [0, -drop - 0.03, 0] });
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * Math.PI * 2;
    const len = 0.2 + r() * 0.08;
    b.add(vc(new ConeGeometry(0.045, len, 6), leaf), "vc.matte", { p: [Math.cos(a) * 0.02, -drop - 0.06 - len / 2, Math.sin(a) * 0.02], r: [Math.sin(a) * 0.15, 0, Math.cos(a) * 0.15] });
  }
  return [p[0], p[1] - drop - 0.18, p[2]];
}
function herbJarRack(k, p, w) {
  const b = k.b.at({ p });
  const hRail = 0.7;
  const shelfY = 0.2;
  for (const sx of [-1, 1]) {
    b.add(rbox(0.035, hRail, 0.035, 5e-3), "wood.dark", { p: [sx * w / 2, hRail / 2, 0] });
    b.add(rbox(0.05, 0.02, 0.16, 4e-3), "wood.dark", { p: [sx * w / 2, 0.01, 0] });
  }
  b.add(rbox(w + 0.05, 0.025, 0.14, 4e-3), 8018490, { p: [0, shelfY, 0] });
  b.add(new CylinderGeometry(0.012, 0.012, w + 0.08, 6).rotateZ(Math.PI / 2), "wood.dark", { p: [0, hRail, 0] });
  const r = rng(k.seed + 91);
  const jars = [];
  const n = Math.max(3, Math.floor(w / 0.09));
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + 0.06 + i * (w - 0.12) / (n - 1);
    const q = [p[0] + x, p[1] + shelfY + 0.0125, p[2]];
    if (i % 3 === 2) cheapBottle(k, q, 2, [9071162, 5929530, 13154448][i % 3], 0.85, true);
    else cheapBottle(k, q, i % 2 ? 1 : 0, BREWS[i % BREWS.length], 0.8);
    jars.push([q[0], q[1], q[2]]);
  }
  const herbs = [];
  const leaves = [6978112, 9075376, 10127952, 5925448];
  for (let i = 0; i < 4; i++) {
    const x = -w / 2 + 0.07 + i * (w - 0.14) / 3;
    herbs.push(hangingHerbs(k, [p[0] + x, p[1] + hRail - 0.01, p[2] + 0.04], 0.015, leaves[i], r));
  }
  return { jars, herbs };
}
function roundRug(k, p, r) {
  const rings = [[r, 6954018], [r * 0.9, 13146682], [r * 0.84, 8003624], [r * 0.6, 2763354], [r * 0.52, 13146682], [r * 0.46, 9054762], [r * 0.2, 14200912]];
  rings.forEach(([rr, c], i) => k.geo(vc(new CylinderGeometry(rr, rr, 6e-3, 40), c), "vc.matte", { p: [p[0], p[1] + i * 15e-4, p[2]] }));
}
function instancesRolled(k, id, places, opts, rz) {
  if (!places.length) return;
  let src;
  try {
    src = makeAsset(id, { theme: k.theme, ...opts });
  } catch (error) {
    console.warn(`[kit ${k.id}] asset "${id}" failed:`, error.message);
    return;
  }
  src.rotation.z = rz;
  const wrap = new Group();
  wrap.add(src);
  k.add(instanceObject(wrap, places, `inst:${id}`));
}
function heavyTable(k, p, ry, w, d, h) {
  const b = k.b.at({ p, r: [0, ry, 0] });
  b.add(rbox(w, 0.07, d, 0.012), 6965808, { p: [0, h - 0.035, 0] });
  b.add(rbox(w - 0.06, 0.05, d - 0.06, 0.01), "wood.dark", { p: [0, h - 0.095, 0] });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(rbox(0.08, h - 0.07, 0.08, 0.01), "wood.dark", { p: [sx * (w / 2 - 0.08), (h - 0.07) / 2, sz * (d / 2 - 0.08)] });
  b.add(rbox(w - 0.12, 0.03, d - 0.14, 6e-3), 5914408, { p: [0, 0.18, 0] });
}
function shelfUnit(k, p, ry, w, levels, depth = 0.3) {
  const b = k.b.at({ p, r: [0, ry, 0] });
  const top = levels[levels.length - 1] + 0.05;
  for (const sx of [-1, 1]) b.add(rbox(0.05, top, depth, 8e-3), "wood.dark", { p: [sx * (w / 2 - 0.025), top / 2, depth / 2] });
  for (const y of levels) b.add(rbox(w, 0.035, depth, 6e-3), 8018490, { p: [0, y - 0.0175, depth / 2] });
  b.add(new BoxGeometry(w - 0.1, top, 0.015), 3811868, { p: [0, top / 2, 8e-3] });
}
function chandelier(k, x, z, ceil, y) {
  const b = k.b.at({ p: [x, y, z] });
  b.add(new TorusGeometry(0.42, 0.018, 6, 28).rotateX(Math.PI / 2), "metal.iron");
  b.add(new TorusGeometry(0.2, 0.012, 6, 18).rotateX(Math.PI / 2), "metal.iron", { p: [0, -0.08, 0] });
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * Math.PI * 2 + 0.4;
    b.add(rod([Math.cos(a) * 0.42, 0, Math.sin(a) * 0.42], [0, ceil - y, 0], 5e-3, 5e-3, 4), "metal.dark");
  }
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2;
    const cx = Math.cos(a) * 0.42;
    const cz = Math.sin(a) * 0.42;
    b.add(new CylinderGeometry(0.035, 0.03, 0.025, 8), "metal.iron", { p: [cx, 0.02, cz] });
    b.add(new CylinderGeometry(0.02, 0.022, 0.09 + i % 3 * 0.02, 8), "food.vanilla", { p: [cx, 0.08, cz] });
    b.add(new ConeGeometry(0.014, 0.05, 6), colorMat(16760928, "glow"), { p: [cx, 0.16 + i % 3 * 0.01, cz] });
  }
}
const alchemyLab = {
  alchemyLab: {
    desc: "Alchemist's cellar lab: rubble-stone walls and flagstone floor under a sooty timber ceiling, a bubbling green cauldron over a log fire in a stone hearth with a hood, shelves of glowing potion bottles, jars and crystals, a heavy ingredients table with mortar and pestle and an open grimoire, a recipe lectern, bundles of herbs drying from the beams, candles everywhere, an iron candle chandelier, a moonlit window, barrels, a black cat and a plank door for customers",
    tags: ["alchemy", "potion", "cauldron", "witch", "wizard", "magic", "apothecary", "brew", "herbs", "medieval", "fantasy", "rpg", "indoor"],
    theme: "medieval",
    size: [6, 5],
    spots: {
      player: "standing in front of the cauldron (1.3 m back)",
      work: "cauldron brew surface",
      cauldron: "cauldron brew surface (same as work)",
      fire: "log fire under the cauldron",
      lectern: "recipe page on the lectern (right of the hearth)",
      table: "ingredients table top, left of the hearth (0.88 m)",
      mortar: "mortar and pestle on the ingredients table",
      ingredients: "free shelf points for ingredient jars / bottles (left wall, list)",
      herbs: "drying herb bundles under the beam (list, hang points)",
      customer: "customer at the serving counter by the door, facing it (-X)",
      counter: "serving counter top between the player and the customer",
      queue: "customers waiting towards the door (right wall)",
      ui: "above the ingredients table, eye height",
      door: "doorway centre on the right wall",
      window: "moonlit window on the back wall (right)"
    },
    build(k) {
      const { w, d } = k;
      const H = 3.1;
      const back = -d / 2;
      const left = -w / 2;
      const right = w / 2;
      const front = d / 2;
      const T = 0.4;
      const hz = back + 0.75;
      const cz = k.mr ? 0 : hz;
      const tableX = k.mr ? -0.95 : left + 1.05;
      const tableZ = k.mr ? 0 : back + 0.42;
      const ty = 0.88;
      const caul = k.asset("potionCauldron", { p: [0, k.mr ? 0 : 0.06, cz] }, { state: { color: "green", fire: true, bubbling: true, fill: 0.8 } });
      caul?.updateMatrixWorld(true);
      const surf = caul && anchorPosition(caul, "surface");
      const work = surf ? [surf.x, surf.y, surf.z] : [0, 0.62, cz];
      k.spot("work", work);
      k.spot("cauldron", work);
      k.spot("fire", [0, k.mr ? 0.15 : 0.22, cz]);
      k.spot("player", [0, 0, cz + (k.mr ? 1.3 : 1.65)], Math.PI);
      heavyTable(k, [tableX, 0, tableZ], 0, k.mr ? 0.9 : 1.5, 0.62, ty);
      const mx = tableX + (k.mr ? 0.2 : 0.5);
      k.asset("mortarPestle", { p: [mx, ty, tableZ + 0.12], ry: 0.5 }, { variant: "stone", state: { fill: 0.4 } });
      k.spot("mortar", [mx, ty + 0.05, tableZ + 0.12]);
      k.spot("table", [tableX, ty, tableZ + 0.1]);
      k.asset("recipeBook", { p: [tableX - (k.mr ? 0.2 : 0.1), ty, tableZ + 0.05], ry: 0.15 }, { variant: "open" });
      k.asset("crystalCluster", { p: [tableX + (k.mr ? 0.35 : 0.68), ty, tableZ - 0.18], ry: 0.8 }, { variant: "amethyst" });
      k.instances("herbBundle", [{ p: [tableX + 0.25, ty, tableZ - 0.15], ry: 0.4 }, { p: [tableX + 0.2, ty + 0.04, tableZ - 0.1], ry: 0.9 }], { variant: "lavender" });
      if (k.mr) {
        k.asset("potionBottle", { p: [tableX + 0.38, ty, tableZ + 0.17] }, { variant: "tall", state: { color: "blue" } });
        const rack = herbJarRack(k, [tableX - 0.05, ty, tableZ - 0.2], 0.6);
        k.asset("bookLectern", { p: [0.95, 0, 0.1], ry: -0.7 });
        k.spot("lectern", [0.95, 1.05, 0.1]);
        cheapCandle(k, [tableX - 0.38, ty, tableZ + 0.2], 0.1);
        cheapCandle(k, [tableX + 0.4, ty, tableZ - 0.2], 0.14);
        k.spot("customer", [1.1, 0, 1], k.yawTo([1.1, 0, 1], [0, 0, 1.3]));
        k.spot("counter", [0.95, 1.05, 0.1]);
        k.spotList("queue", [[1.6, 0, 1.5], [2, 0, 1.9]]);
        k.spot("ui", [-0.95, 1.45, 0.25]);
        k.spot("door", [1.6, 0, 1.2]);
        k.spot("window", [0, 1.6, -0.6]);
        k.spotList("ingredients", rack.jars);
        k.spotList("herbs", rack.herbs);
        k.hemi(16773340, 6967360, 1);
        k.sun(16770760, 1.5, [0.4, 1, 0.6], { span: 2.5 });
        logFire(k, [0, 5e-3, 0], 1.2, k.lamp([0, 0.3, 0.15], 16748608, 2.5, 3, 1.6));
        return;
      }
      k.flatGround("vc.satin", w, d, tileFloor(w, d, { tile: [0.55, 0.42], colors: [6183250, 5591114, 6775130, 5920336, 5196614], grout: 2235930, gap: 0.024, stagger: true, jitter: 0.012, seed: k.seed + 2 }).translate(0, 0.012, 0));
      k.ceiling(H);
      const soot = (x, y) => {
        const near = Math.max(0, 1 - Math.abs(x) / 1.4) * Math.min(1, Math.max(0, (y - 0.6) / 1.4));
        return (1 - 0.55 * near) * (y < 0.35 ? 0.85 : 1);
      };
      const damp = (_x, y) => (y < 0.35 ? 0.85 : 1) * (y > H - 0.4 ? 0.8 : 1);
      const wx0 = 1.55;
      const wx1 = 2.35;
      const wy0 = 1.25;
      const wy1 = 2.3;
      const bw = (x0, x1, y0, y1, s) => k.bgGeo(stoneWall(x0, x1, y0, y1, k.seed + s, { t: T, shade: soot }), "vc.matte", { p: [0, 0, back] });
      bw(left - T, wx0, 0, H, 1);
      bw(wx1, right + T, 0, H, 2);
      bw(wx0, wx1, 0, wy0, 3);
      bw(wx0, wx1, wy1, H, 4);
      k.solid([w + 2 * T, H, T], [0, H / 2, back - T / 2]);
      k.bgGeo(stoneWall(-d / 2, d / 2, 0, H, k.seed + 5, { t: T, shade: damp }), "vc.matte", { p: [left, 0, 0], r: [0, Math.PI / 2, 0] });
      k.solid([T, H, d], [left - T / 2, H / 2, 0]);
      const dz0 = 0.95;
      const dz1 = 1.95;
      const doorH = 2.15;
      const rw = (z0, z1, y0, y1, s) => k.bgGeo(stoneWall(z0, z1, y0, y1, k.seed + s, { t: T, shade: damp }), "vc.matte", { p: [right, 0, 0], r: [0, -Math.PI / 2, 0] });
      rw(-d / 2, dz0, 0, H, 6);
      rw(dz1, d / 2, 0, H, 7);
      rw(dz0, dz1, doorH, H, 8);
      k.solid([T, H, d], [right + T / 2, H / 2, 0]);
      k.bgGeo(stoneWall(-w / 2 - T, w / 2 + T, 0, H, k.seed + 9, { t: T, shade: damp }), "vc.matte", { p: [0, 0, front], r: [0, Math.PI, 0] });
      k.solid([w + 2 * T, H, T], [0, H / 2, front + T / 2]);
      k.bgGeo(tileFloor(d + 2 * T, w + 2 * T, { tile: [d + 2 * T, 0.22], colors: [8018496, 8675910, 7229496], grout: 2760210, gap: 0.01, seed: k.seed + 11 }).rotateX(Math.PI).rotateY(Math.PI / 2), "vc.matte", { p: [0, H + 0.02, 0] });
      const beamZ = [back + 1.25, 0.35, front - 0.6];
      for (const z of beamZ) k.bgGeo(rbox(w, 0.22, 0.2, 0.02), 8016948, { p: [0, H - 0.11, z] });
      const hw = 1.05;
      const hd = 0.55;
      k.geo(tileFloor(2 * hw + 0.5, 1.2, { tile: [0.4, 0.3], colors: [7235680, 6446165, 7827818], grout: 2762016, gap: 0.02, jitter: 8e-3, seed: k.seed + 21, h: 0.06 }), "vc.satin", { p: [0, 0.06, back + 0.6] });
      for (const s of [-1, 1]) {
        const px = s * (hw + 0.15);
        k.geo(stoneWall(-0.15, 0.15, 0, 1.95, k.seed + 30 + s, { t: hd, scale: 0.9 }), "vc.matte", { p: [px, 0.06, back + hd] });
        k.geo(stoneWall(-hd / 2, hd / 2, 0, 1.95, k.seed + 40 + s, { t: 0.05, scale: 0.85, shade: () => 0.55 }), "vc.matte", { p: [px - s * 0.15, 0.06, back + hd / 2], r: [0, -s * Math.PI / 2, 0] });
        k.solid([0.3, 2, hd], [px, 1, back + hd / 2]);
      }
      k.geo(rbox(2 * hw + 0.7, 0.2, 0.26, 0.02), 3877403, { p: [0, 2.1, back + hd - 0.05] });
      k.geo(stoneWall(-hw - 0.3, hw + 0.3, 2.2, H, k.seed + 50, { t: hd, scale: 1, shade: (_x, y) => 0.75 + 0.25 * Math.min(1, (y - 2.2) / 0.8) }), "vc.matte", { p: [0, 0, back + hd] });
      logFire(k, [0, 0.07, cz], 1.4, k.lamp([0, 0.75, cz + 0.15], 16747066, 6, 5, 1.6));
      for (let row = 0; row < 3; row++) {
        for (let j = 0; j < 3 - row; j++) {
          const lx = 0.72 + j * 0.11 + row * 0.055;
          const ly = 0.06 + 0.05 + row * 0.09;
          k.geo(vc(new CylinderGeometry(0.05, 0.05, 0.42, 7).rotateX(Math.PI / 2), k.pick([5914672, 6965812, 5126184])), "vc.matte", { p: [lx, ly, back + 0.32], r: [0, (k.rnd() - 0.5) * 0.15, 0] });
          k.geo(new CylinderGeometry(0.044, 0.044, 5e-3, 7).rotateX(Math.PI / 2), 11569758, { p: [lx, ly, back + 0.532] });
        }
      }
      const mantel = 2.2;
      k.asset("fossilBone", { p: [-0.55, mantel, back + hd - 0.05], ry: 0.4, s: 0.8 }, { variant: "skull" });
      cheapTaper(k, [-0.85, mantel, back + hd - 0.08], 0.2);
      cheapTaper(k, [0.75, mantel, back + hd - 0.06], 0.24);
      cheapTaper(k, [0.95, mantel, back + hd - 0.1], 0.18);
      cheapBottle(k, [tableX - 0.45, ty, tableZ - 0.18], 0, 14692410, 1.4);
      cheapBottle(k, [tableX + 0.05, ty, tableZ - 0.2], 1, 14692410, 1.3);
      cheapBottle(k, [tableX - 0.6, ty, tableZ - 0.15], 0, 9064416, 1.2);
      k.asset("potionBottle", { p: [tableX + 0.33, ty, tableZ + 0.18] }, { variant: "tall", state: { color: "blue" } });
      cheapCandle(k, [tableX - 0.62, ty, tableZ + 0.15], 0.14);
      cheapCandle(k, [tableX - 0.52, ty, tableZ + 0.2], 0.09);
      cheapCandle(k, [tableX + 0.7, ty, tableZ + 0.16], 0.12);
      k.instances("labelJar", [{ p: [tableX - 0.25, ty, tableZ - 0.22] }, { p: [tableX - 0.15, ty, tableZ - 0.24], ry: 0.5 }], { variant: "herbs" });
      k.lamp([tableX + 0.1, ty + 0.45, tableZ + 0.35], 16758112, 1.6, 3.5, 1.6);
      for (const [i, sy] of [1.42, 1.86].entries()) {
        const sx0 = left + 0.3;
        const sx1 = -hw - 0.42;
        k.geo(rbox(sx1 - sx0, 0.035, 0.24, 6e-3), 8018490, { p: [(sx0 + sx1) / 2, sy - 0.0175, back + 0.12] });
        for (const bx of [sx0 + 0.12, sx1 - 0.12]) k.geo(rbox(0.025, 0.16, 0.2, 4e-3), "metal.iron", { p: [bx, sy - 0.11, back + 0.1] });
        let x = sx0 + 0.06;
        while (x < sx1 - 0.08) {
          const roll = k.rnd();
          if (roll < 0.6) {
            const kind = Math.floor(k.rnd() * 4);
            cheapBottle(k, [x, sy, back + 0.11 + (k.rnd() - 0.5) * 0.06], kind, k.pick(BREWS), 0.95 + k.rnd() * 0.45);
            x += kind === 3 ? 0.06 : 0.1;
          } else if (roll < 0.85) {
            cheapBottle(k, [x + 0.02, sy, back + 0.12], 2, k.pick([9071162, 5929530, 13154448, 6961706]), 1.1 + k.rnd() * 0.3, true);
            x += 0.12;
          } else if (i === 1 && roll < 0.93) {
            cheapCandle(k, [x, sy, back + 0.12], 0.06 + k.rnd() * 0.06);
            x += 0.08;
          } else x += 0.07;
        }
      }
      for (const [j, mx2] of [-0.25, -0.12, 0.2, 0.42].entries()) cheapBottle(k, [mx2, 2.2, back + hd - 0.08], j % 4, BREWS[(j + 1) % BREWS.length], 1.2);
      k.spot("ui", [tableX + 0.1, 1.75, tableZ + 0.5]);
      k.asset("stool", { p: [tableX + 0.35, 0, tableZ + 0.55], ry: 0.3 }, { variant: "low" });
      const levels = [0.42, 0.86, 1.3, 1.74, 2.14];
      const shelfZ = [-1.35, -0.1];
      const crystals = [];
      const freePts = [];
      for (const z0 of shelfZ) {
        shelfUnit(k, [left + 0.01, 0, z0], Math.PI / 2, 1.15, levels, 0.3);
        for (const [li, y] of levels.entries()) {
          let z = z0 - 0.5;
          while (z < z0 + 0.5) {
            const x = left + 0.15 + (k.rnd() - 0.5) * 0.08;
            const roll = k.rnd();
            const ry = Math.PI / 2 + (k.rnd() - 0.5) * 0.6;
            if (li === 0 && roll < 0.55) {
              const bh = 0.2 + k.rnd() * 0.08;
              const bt = 0.03 + k.rnd() * 0.03;
              k.geo(vc(rbox(0.16 + k.rnd() * 0.06, bh, bt, 4e-3), k.pick([5909026, 2767450, 3820074, 6965802, 4860490])), "vc.matte", { p: [left + 0.13, y + bh / 2, z + bt / 2], r: [(k.rnd() - 0.5) * 0.08, 0, 0] });
              z += bt + 6e-3;
            } else if (roll < 0.05) {
              cheapBottle(k, [x, y, z], 1, k.pick(BREWS), 1.3);
              z += 0.1;
            } else if (roll < 0.56) {
              const kind = Math.floor(k.rnd() * 4);
              cheapBottle(k, [x, y, z], kind, k.pick(BREWS), 0.9 + k.rnd() * 0.4);
              z += kind === 3 ? 0.05 : 0.09 + k.rnd() * 0.03;
            } else if (roll < 0.66) {
              cheapBottle(k, [x, y, z], 2, k.pick([9071162, 5929530, 13154448, 6961706]), 1 + k.rnd() * 0.3, true);
              z += 0.12;
            } else if (roll < 0.72) {
              crystals.push({ p: [x, y, z], ry: k.rnd() * 6 });
              z += 0.14;
            } else if (roll < 0.76 && li > 0 && li < 4) {
              cheapCandle(k, [x + 0.02, y, z], 0.06 + k.rnd() * 0.08);
              z += 0.1;
            } else {
              if (freePts.length < 8 && li > 0 && li < 4) freePts.push([x, y, z + 0.06]);
              z += 0.12;
            }
          }
        }
      }
      k.instances("crystalCluster", crystals, { variant: "emerald" });
      k.spotList("ingredients", freePts.length ? freePts : [[left + 0.17, 1.3, -0.7]]);
      k.asset("bookshelf", { p: [left + 0.2, 0, 1.25], ry: Math.PI / 2 }, { variant: "classics" });
      const hangPts = [];
      const hb = beamZ[0];
      const leaves = [6978112, 9075376, 5925448, 10127952];
      for (let i = 0; i < 14; i++) {
        const x = -2.6 + i * 0.4 + (k.rnd() - 0.5) * 0.1;
        if (Math.abs(x) < 0.3) continue;
        hangPts.push(hangingHerbs(k, [x, H - 0.22, hb + 0.11], 0.12 + k.rnd() * 0.22, leaves[i % leaves.length], k.rnd));
      }
      for (let i = 0; i < 6; i++) hangingHerbs(k, [left + 0.45, H - 0.15, -1.8 + i * 0.32], 0.2 + k.rnd() * 0.2, leaves[(i + 1) % leaves.length], k.rnd);
      k.geo(rod([left + 0.45, H - 0.15, -1.95], [left + 0.45, H - 0.15, 0], 4e-3, 4e-3, 4), 13152392);
      k.spotList("herbs", hangPts);
      const wb = k.b.at({ p: [(wx0 + wx1) / 2, 0, back] });
      const dusk = [4859440, 2759738, 1578554, 790058];
      const bandH = (wy1 - wy0) / dusk.length;
      dusk.forEach((c, i) => wb.add(new BoxGeometry(wx1 - wx0, bandH, 0.02), colorMat(c, "glow"), { p: [0, wy0 + bandH * (i + 0.5), -T + 0.05] }));
      wb.add(new SphereGeometry(0.075, 14, 8).scale(1, 1, 0.1), colorMat(13160688, "glow"), { p: [-0.18, wy1 - 0.26, -T + 0.065] });
      for (let i = 0; i < 9; i++) wb.add(new SphereGeometry(6e-3, 4, 3), colorMat(14738687, "glow"), { p: [(k.rnd() - 0.5) * (wx1 - wx0 - 0.08), wy1 - 0.08 - k.rnd() * 0.45, -T + 0.065] });
      wb.add(rbox(wx1 - wx0 + 0.12, 0.08, 0.32, 0.01), 3877403, { p: [0, wy1 + 0.04, -0.12] });
      wb.add(rbox(wx1 - wx0 + 0.1, 0.06, 0.38, 0.01), "stone.dark", { p: [0, wy0 - 0.03, -0.12] });
      wb.add(rbox(0.04, wy1 - wy0, 0.04, 4e-3), "metal.iron", { p: [0, (wy0 + wy1) / 2, -T + 0.08] });
      wb.add(rbox(wx1 - wx0, 0.03, 0.04, 4e-3), "metal.iron", { p: [0, (wy0 + wy1) / 2, -T + 0.08] });
      for (const s of [-1, 1]) wb.add(new BoxGeometry(0.02, wy1 - wy0, T - 0.05), 2762274, { p: [s * (wx1 - wx0) / 2, (wy0 + wy1) / 2, -T / 2] });
      k.spot("window", [(wx0 + wx1) / 2, (wy0 + wy1) / 2, back]);
      cheapCandle(k, [(wx0 + wx1) / 2 - 0.22, wy0, back + 0.08], 0.12);
      {
        const sx = (wx0 + wx1) / 2;
        const sw = 1.05;
        const tiers = [0.32, 0.67, 1.02];
        shelfUnit(k, [sx, 0, back + 0.01], 0, sw, tiers, 0.28);
        const r = rng(k.seed + 55);
        for (const [ti, y] of tiers.entries()) {
          let x = sx - sw / 2 + 0.1;
          while (x < sx + sw / 2 - 0.08) {
            const roll = r();
            const z = back + 0.13 + (r() - 0.5) * 0.06;
            if (roll < 0.62) {
              const kind = ti === 0 ? 2 : Math.floor(r() * 4);
              cheapBottle(k, [x, y, z], kind, BREWS[Math.floor(r() * BREWS.length)], 1 + r() * 0.4);
              x += kind === 3 ? 0.065 : 0.1;
            } else if (roll < 0.9) {
              cheapBottle(k, [x + 0.01, y, z], 2, [9071162, 5929530, 13154448, 6961706][Math.floor(r() * 4)], 1.15 + r() * 0.25, true);
              x += 0.12;
            } else x += 0.08;
          }
        }
      }
      k.asset("crystalCluster", { p: [(wx0 + wx1) / 2 + 0.22, wy0, back + 0.06], ry: 0.4 }, { variant: "quartz" });
      const lect = [1.75, 0, back + 1.5];
      k.asset("bookLectern", { p: lect, ry: -0.75 });
      k.spot("lectern", [lect[0] - 0.05, 1.08, lect[2] + 0.05]);
      k.instances("barrel", [{ p: [right - 0.38, 0, -0.35], ry: 0.3 }, { p: [right - 0.4, 0, dz1 + 0.18], ry: 1.2 }, { p: [-1.2, 0, front - 0.4], ry: 0.4 }], { variant: "wood" });
      k.asset("magicWand", { p: [right - 0.18, 0, back + 0.85], ry: -0.4 }, { variant: "staff", state: { lit: true } });
      const db = k.b.at({ p: [right, 0, (dz0 + dz1) / 2] });
      db.add(rbox(0.06, doorH, dz1 - dz0, 0.01), 5125666, { p: [-0.25, doorH / 2, 0] });
      for (let i = 0; i < 6; i++) db.add(new BoxGeometry(8e-3, doorH - 0.02, 3e-3), 2759696, { p: [-0.282, doorH / 2, -0.5 + (i + 1) * (1 / 7)] });
      for (const y of [0.35, 1.75]) db.add(rbox(0.02, 0.06, dz1 - dz0 - 0.08, 5e-3), "metal.iron", { p: [-0.29, y, 0] });
      db.add(new TorusGeometry(0.05, 8e-3, 6, 14).rotateY(Math.PI / 2), "metal.iron", { p: [-0.3, 1.05, 0.35] });
      for (const s of [-1, 1]) db.add(rbox(0.12, doorH + 0.15, 0.12, 0.01), 3877403, { p: [-0.05, (doorH + 0.15) / 2, s * ((dz1 - dz0) / 2 + 0.06)] });
      db.add(rbox(0.14, 0.15, dz1 - dz0 + 0.3, 0.01), 3877403, { p: [-0.05, doorH + 0.07, 0] });
      const dm = (dz0 + dz1) / 2;
      k.spot("door", [right - 0.15, 0, dm]);
      const ctrX = 1.15;
      const ctrZ = 0.45;
      const ctrH = 0.95;
      heavyTable(k, [ctrX, 0, ctrZ], Math.PI / 2, 1.2, 0.5, ctrH);
      {
        const cb = k.b.at({ p: [ctrX + 0.21, 0, ctrZ] });
        cb.add(rbox(0.03, ctrH - 0.12, 1.12, 6e-3), 5914408, { p: [0, (ctrH - 0.12) / 2 + 0.02, 0] });
        for (let i = 0; i < 4; i++) cb.add(new BoxGeometry(6e-3, ctrH - 0.16, 4e-3), 2759696, { p: [0.017, (ctrH - 0.12) / 2 + 0.02, -0.42 + i * 0.28] });
      }
      cheapTaper(k, [ctrX - 0.05, ctrH, ctrZ - 0.45], 0.2);
      cheapTaper(k, [ctrX + 0.08, ctrH, ctrZ - 0.38], 0.15);
      cheapBottle(k, [ctrX - 0.05, ctrH, ctrZ + 0.05], 0, 4181866, 1.4);
      cheapBottle(k, [ctrX + 0.06, ctrH, ctrZ + 0.14], 3, 15752360, 1.3);
      cheapBottle(k, [ctrX - 0.08, ctrH, ctrZ + 0.2], 1, 15765546, 1.2);
      k.geo(new BoxGeometry(0.2, 3e-3, 0.28), 15128238, { p: [ctrX + 0.02, ctrH + 2e-3, ctrZ - 0.12], r: [0, 0.2, 0] });
      k.geo(new CylinderGeometry(0.014, 0.014, 0.22, 8).rotateZ(Math.PI / 2), 15128238, { p: [ctrX + 0.04, ctrH + 0.014, ctrZ + 0.02], r: [0, 0.2, 0] });
      for (let i = 0; i < 5; i++) k.geo(new CylinderGeometry(0.013, 0.013, 4e-3, 10), "metal.gold", { p: [ctrX + 0.12 + (i > 2 ? 0.03 : 0), ctrH + 2e-3 + i % 3 * 4e-3, ctrZ - 0.25 + (i > 2 ? 0.02 : 0)] });
      k.solid([0.5, ctrH, 1.2], [ctrX, ctrH / 2, ctrZ]);
      k.spot("counter", [ctrX, ctrH, ctrZ]);
      const cust = [ctrX + 0.65, 0, ctrZ + 0.05];
      k.spot("customer", cust, -Math.PI / 2);
      k.spotList("queue", [[2.2, 0, 1.2], [2.3, 0, 1.75], [1.85, 0, 2.15]]);
      k.asset("broom", { p: [right - 0.15, 0, dz0 - 0.35], ry: -Math.PI / 2 + 0.2 }, { variant: "witch" });
      roundRug(k, [0, 0.016, 0.45], 0.95);
      chandelier(k, 0, 0.45, H - 0.22, 2.35);
      k.asset("cat", { p: [-1.1, 0.06, back + 0.85], ry: 0.6 }, { variant: "black", state: { pose: "sit" } });
      k.instances("crate", [{ p: [-0.55, 0, front - 0.3], ry: 0.1 }, { p: [right - 0.38, 0.88, -0.35], ry: -0.2 }], { variant: "wood" });
      k.asset("table", { p: [0.7, 0, front - 0.6], ry: 0.2 }, { variant: "round" });
      k.asset("worldGlobe", { p: [0.7, 0.75, front - 0.6], ry: 0.8 }, { variant: "desk" });
      for (const [tz, tc] of [[-0.35, 4860506], [front - 0.9, 2767450]]) {
        k.geo(new PlaneGeometry(0.9, 1.4).rotateY(-Math.PI / 2), colorMat(tc), { p: [right - 0.06, 1.62, tz] });
        k.geo(new BoxGeometry(0.04, 0.04, 1), "wood.dark", { p: [right - 0.07, 2.34, tz] });
        k.geo(new SphereGeometry(0.15, 16, 10).scale(0.1, 1, 1), colorMat(13936442, "lit"), { p: [right - 0.065, 1.75, tz] });
        k.geo(new ConeGeometry(0.12, 0.22, 3).rotateZ(Math.PI).scale(0.1, 1, 1), colorMat(13936442, "lit"), { p: [right - 0.065, 1.32, tz] });
      }
      k.env({ sky: 2763338, horizon: 3811898, ground: 2760728, background: 920596, fog: null, ibl: 0.35 });
      k.hemi(9081024, 11041362, 1.05);
      k.sun(10137343, 0.75, [0.55, 0.85, -0.9], { span: 4 });
      k.lamp([0, 2.5, 0.45], 16767144, 3.6, 8, 1.2);
    }
  }
};
export {
  alchemyLab
};
