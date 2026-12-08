/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BoxGeometry, Color, ConeGeometry, CylinderGeometry, PlaneGeometry, SphereGeometry } from "@iwsdk/core";
import { anchorPosition } from "../asset.js";
import { lathe, merge, noise3, paint, rbox, rng, rod, xf } from "../core.js";
import { blob } from "../geo.js";
import { tileFloor } from "../kit-ctx.js";
import { colorMat } from "../look.js";
import { chain } from "../parts/rope.js";
const STONE = [7828075, 7301989, 8222831, 7499110, 6973024, 8025196];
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
  const r = rng(seed * 97 + 13);
  const geos = [];
  const mortar = new Color(o.mortar ?? 4143668);
  geos.push(paint(xf(new BoxGeometry(x1 - x0, y1 - y0, t - 0.02), { p: [(x0 + x1) / 2, (y0 + y1) / 2, -t / 2] }), () => mortar));
  const c = new Color();
  for (const face of o.faces === 2 ? [1, -1] : [1]) {
    const sc = face > 0 ? o.scale ?? 1.12 : o.backScale ?? 1.7;
    let y = y0 + 8e-3;
    let row = 0;
    while (y < y1 - 0.04) {
      const ch = Math.min((0.1 + r() * 0.08) * sc, y1 - y - 8e-3);
      let x = x0 + 8e-3 - (row % 2 ? r() * 0.14 * sc : 0);
      while (x < x1 - 0.04) {
        const cw = (0.13 + r() * 0.22) * sc;
        const a = Math.max(x, x0 + 8e-3);
        const b = Math.min(x + cw, x1 - 8e-3);
        if (b - a > 0.04) {
          const sw = b - a - 0.016;
          const sh = ch - 0.016 - r() * 0.02;
          const sd = 0.04 + r() * 0.025;
          const g = rubble(sw, sh, sd, r);
          const cx = (a + b) / 2;
          const cy = y + ch / 2;
          if (face < 0) g.rotateY(Math.PI);
          const z = face > 0 ? sd / 2 - 0.02 + r() * 0.01 : -t - sd / 2 + 0.02 - r() * 0.01;
          xf(g, { p: [cx, cy, z], r: [(r() - 0.5) * 0.04, (r() - 0.5) * 0.05, (r() - 0.5) * 0.04] });
          c.setHex(STONE[Math.floor(r() * STONE.length)]);
          const v = 0.84 + r() * 0.22;
          const s = o.soot ? o.soot(cx, cy) : 1;
          c.multiplyScalar(v * s);
          const cc = c.clone();
          const tmp = new Color();
          geos.push(paint(g, (px, py, pz) => tmp.copy(cc).multiplyScalar(0.93 + 0.1 * noise3(px * 7, py * 7, pz * 7, seed))));
        }
        x += cw;
      }
      y += ch;
      row++;
    }
  }
  return merge(geos, true);
}
function plankBench(k, p, ry, w, d, h) {
  const b = k.b.at({ p, r: [0, ry, 0] });
  b.add(rbox(w, 0.08, d, 0.01), 7229496, { p: [0, h - 0.04, 0] });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(rbox(0.09, h - 0.08, 0.09, 0.01), "wood.dark", { p: [sx * (w / 2 - 0.1), (h - 0.08) / 2, sz * (d / 2 - 0.08)] });
  for (const sz of [-1, 1]) b.add(rbox(w - 0.2, 0.06, 0.05, 8e-3), "wood.dark", { p: [0, 0.2, sz * (d / 2 - 0.08)] });
  b.add(rbox(0.05, 0.06, d - 0.16, 8e-3), "wood.dark", { p: [-(w / 2 - 0.1), 0.2, 0] });
  b.add(rbox(0.05, 0.06, d - 0.16, 8e-3), "wood.dark", { p: [w / 2 - 0.1, 0.2, 0] });
}
function tongs(k, tf, open = 0.05) {
  const b = k.b.at(tf);
  for (const s of [-1, 1]) {
    b.add(rod([-0.25, 0, s * open], [0.1, 0, s * 6e-3], 7e-3, 6e-3, 6), "metal.iron");
    b.add(rod([0.1, 0, s * 6e-3], [0.2, 0, -s * 0.018], 9e-3, 8e-3, 6), "metal.iron");
    b.add(rod([0.2, 0, -s * 0.018], [0.24, 0, -s * 4e-3], 8e-3, 7e-3, 6), "metal.iron");
  }
  b.add(new CylinderGeometry(0.012, 0.012, 0.03, 8), "metal.dark", { p: [0.1, 0, 0] });
}
function sconce(k, tf) {
  const b = k.b.at(tf);
  b.add(rbox(0.08, 0.16, 0.02, 4e-3), "metal.iron", { p: [0, 0, 0.01] });
  b.add(rod([0, -0.04, 0.02], [0, 0.04, 0.16], 8e-3, 8e-3, 6), "metal.iron");
  b.add(lathe([[0.02, 0], [0.04, 0.05], [0.042, 0.06], [0, 0.06]], 10, 40), "metal.iron", { p: [0, 0.04, 0.17] });
  b.add(rod([0, -0.12, 0.13], [0, 0.1, 0.17], 0.016, 0.02, 7), "wood.dark");
  b.add(new CylinderGeometry(0.03, 0.026, 0.07, 8), 2759956, { p: [0, 0.12, 0.17] });
  b.add(new ConeGeometry(0.04, 0.16, 8), colorMat(16752698, "glow"), { p: [0, 0.23, 0.17] });
  b.add(new ConeGeometry(0.022, 0.1, 6), colorMat(16773296, "glow"), { p: [0, 0.2, 0.17] });
}
function bellows(k, p, ry) {
  const b = k.b.at({ p, r: [0, ry, 0] });
  const H = 0.62;
  for (const sx of [-0.35, 0.35]) for (const sz of [-0.28, 0.28]) b.add(rbox(0.08, H, 0.08, 0.01), "wood.dark", { p: [sx, H / 2, sz] });
  for (const sz of [-0.28, 0.28]) b.add(rbox(0.86, 0.07, 0.08, 0.01), "wood.dark", { p: [0, H - 0.03, sz] });
  const tear = (g) => {
    const pos = g.getAttribute("position");
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const sc = x > 0 ? 1 - 0.65 * Math.min(1, x / 0.34) : 1;
      pos.setZ(i, pos.getZ(i) * sc * 0.9);
      pos.setX(i, x * 1.3);
    }
    g.computeVertexNormals();
    return g;
  };
  const board = () => lathe([[0, 0], [0.34, 0], [0.34, 0.03], [0, 0.03]], 18, 40);
  b.add(tear(board()), "wood.mid", { p: [0, H + 0.02, 0] });
  b.add(tear(board()), "wood.mid", { p: [0, H + 0.24, 0], r: [0, 0, 0.05] });
  const leather = lathe([[0.33, 0], [0.3, 0.04], [0.33, 0.07], [0.3, 0.11], [0.33, 0.15], [0.3, 0.19], [0.33, 0.22]], 18, 40);
  b.add(tear(leather), 4861468, { p: [0, H + 0.04, 0] });
  b.add(rod([0.42, H + 0.08, 0], [0.62, H + 0.07, 0], 0.045, 0.03, 10), "metal.iron");
  b.add(rod([0.62, H + 0.07, 0], [1.28, H + 0.09, 0], 0.03, 0.026, 10), "metal.dark");
  b.add(rod([-0.42, H + 0.26, -0.18], [-0.42, H + 0.26, 0.18], 0.02, 0.02, 8), "wood.dark");
  b.add(rod([-0.3, H + 0.255, 0], [-0.44, H + 0.26, 0], 0.02, 0.02, 6), "wood.dark");
  b.add(rbox(0.1, 1.15, 0.1, 0.01), "wood.dark", { p: [-0.6, (H + 0.85) / 2 + 0.2, -0.32] });
  b.add(rod([-0.6, 1.62, -0.32], [0.25, 1.75, -0.32], 0.03, 0.03, 8), "wood.dark");
  b.add(rod([-0.6, 1.62, -0.32], [-1, 1.52, -0.32], 0.03, 0.03, 8), "wood.dark");
  chain(b, { a: [0.22, 1.74, -0.32], b: [0.1, H + 0.27, -0.05], link: 0.045, look: "metal.iron", sag: 0.01 });
  chain(b, { a: [-0.98, 1.52, -0.32], b: [-0.98, 1.05, -0.32], link: 0.045, look: "metal.iron", sag: 0.01 });
  b.add(rod([-0.98, 1.05, -0.42], [-0.98, 1.05, -0.22], 0.02, 0.02, 6), "wood.mid");
  return b.point([-0.42, H + 0.26, 0]);
}
function coalHeap(k, p, r, hgt, seed, lumps) {
  const g = new SphereGeometry(1, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2);
  const pos = g.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n = 0.82 + 0.22 * noise3(x * 3, y * 3, z * 3, seed) + 0.08 * noise3(x * 11, y * 11, z * 11, seed + 3);
    pos.setXYZ(i, x * r * n, Math.pow(Math.max(0, y), 1.4) * hgt * n, z * r * n);
  }
  g.computeVertexNormals();
  const tmp = new Color();
  const parts = [paint(g, (x, y, z) => tmp.setHex(2762533).multiplyScalar(0.55 + 1.1 * Math.abs(noise3(x * 24, y * 24, z * 24, seed + 1))), true)];
  const rr = rng(seed);
  for (let i = 0; i < lumps; i++) {
    const a = rr() * Math.PI * 2;
    const loose = i % 4 === 0;
    const u = loose ? 0.95 + rr() * 0.4 : Math.sqrt(rr()) * 0.92;
    const d = r * u;
    const s = 0.035 + rr() * 0.04;
    const yy = loose ? s * 0.4 : hgt * Math.pow(Math.max(0, 1 - u * u), 0.7) * 0.95;
    const lump = xf(blob(s, { seed: seed + i, amp: 0.4, detail: 0 }), { p: [Math.cos(a) * d, yy, Math.sin(a) * d], r: [rr() * 3, rr() * 3, 0] });
    const lc = new Color(2828326).multiplyScalar(0.7 + rr() * 0.9);
    parts.push(paint(lump, () => lc));
  }
  k.geo(merge(parts, true), "vc.satin", { p });
}
const WATER = () => colorMat(2316908, "glow");
function quenchTub(k, p, r = 0.3, h = 0.56) {
  const b = k.b.at({ p });
  const rAt = (y) => r * 0.88 + r * 0.12 * (y / h);
  b.add(lathe([[0, 0.03], [rAt(0) - 0.025, 0.03], [rAt(0.03) - 0.025, h - 5e-3], [rAt(h) - 3e-3, h], [rAt(h), h - 0.01], [rAt(0), 0], [0, 0]], 18, 30), 5913894);
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2;
    b.add(new BoxGeometry(6e-3, h - 0.04, 6e-3), 3022612, { p: [Math.cos(a) * (rAt(h / 2) + 1e-3), h / 2, Math.sin(a) * (rAt(h / 2) + 1e-3)], r: [0, -a, 0] });
  }
  for (const y of [0.1, h - 0.1]) {
    const rr = rAt(y) + 4e-3;
    b.add(lathe([[rr, -0.022], [rr + 6e-3, -0.02], [rr + 6e-3, 0.02], [rr, 0.022]], 18, 30), "metal.iron", { p: [0, y, 0] });
  }
  const wl = h - 0.07;
  b.add(new CylinderGeometry(rAt(wl) - 0.022, rAt(wl) - 0.022, 0.01, 18), WATER(), { p: [0, wl, 0] });
  return b.point([0, wl + 5e-3, 0]);
}
function shieldGeo(r, c1, c2) {
  const dome = lathe([[0, 0.03], [r * 0.5, 0.024], [r * 0.9, 0.01], [r, 0], [r, -0.012], [0, -0.012]], 20, 30).rotateX(Math.PI / 2);
  const a = new Color(c1);
  const b2 = new Color(c2);
  const tmp = new Color();
  const parts = [paint(dome, (x, y, z) => tmp.copy(x * y >= 0 ? a : b2).multiplyScalar(0.92 + 0.12 * noise3(x * 30, y * 4, z, 3)), true)];
  const iron = new Color(3881013);
  parts.push(paint(lathe([[r - 0.012, 4e-3], [r + 0.012, 4e-3], [r + 0.012, -0.016], [r - 0.012, -0.016]], 20, 30).rotateX(Math.PI / 2), () => iron));
  parts.push(paint(new SphereGeometry(0.07, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).translate(0, 0, 0.02), () => iron));
  for (let i = 0; i < 8; i++) {
    const t = i / 8 * Math.PI * 2;
    parts.push(paint(new SphereGeometry(0.01, 6, 3).translate(Math.cos(t) * (r - 0.03), Math.sin(t) * (r - 0.03), 0.012), () => iron));
  }
  return merge(parts, true);
}
function swordGeo(blank = false) {
  const steel = new Color(blank ? 4867908 : 12896978);
  const parts = [];
  const blade = new BoxGeometry(0.72, 6e-3, 0.05);
  const p = blade.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const u = (x + 0.36) / 0.72;
    const taper = u > 0.85 ? 1 - (u - 0.85) / 0.15 : 1 - u * 0.25;
    p.setZ(i, p.getZ(i) * Math.max(0.05, taper));
    if (Math.abs(p.getZ(i)) > 4e-3) p.setY(i, p.getY(i) * 0.4);
  }
  blade.computeVertexNormals();
  parts.push(paint(xf(blade, { p: [0.36, 0, 0] }), () => steel));
  const iron = new Color(2894376);
  if (blank) {
    parts.push(paint(xf(new BoxGeometry(0.14, 6e-3, 0.014), { p: [-0.07, 0, 0] }), () => steel));
  } else {
    const leather = new Color(4860954);
    parts.push(paint(xf(new BoxGeometry(0.03, 0.02, 0.2), { p: [-0.015, 0, 0] }), () => iron));
    parts.push(paint(xf(new CylinderGeometry(0.014, 0.016, 0.13, 8).rotateZ(Math.PI / 2), { p: [-0.095, 0, 0] }), () => leather));
    parts.push(paint(xf(new SphereGeometry(0.024, 8, 6), { p: [-0.17, 0, 0] }), () => iron));
  }
  return merge(parts, true);
}
function lantern(k, top, drop) {
  chain(k.b, { a: top, b: [top[0], top[1] - drop, top[2]], link: 0.05, look: "metal.iron", sag: 0 });
  const b = k.b.at({ p: [top[0], top[1] - drop, top[2]] });
  b.add(new ConeGeometry(0.13, 0.1, 4).rotateY(Math.PI / 4), "metal.iron", { p: [0, -0.07, 0] });
  b.add(new BoxGeometry(0.15, 0.2, 0.15), "glow.warm", { p: [0, -0.22, 0] });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(new BoxGeometry(0.016, 0.22, 0.016), "metal.iron", { p: [sx * 0.077, -0.22, sz * 0.077] });
  b.add(new BoxGeometry(0.18, 0.025, 0.18), "metal.iron", { p: [0, -0.33, 0] });
  b.add(new BoxGeometry(0.18, 0.02, 0.18), "metal.iron", { p: [0, -0.11, 0] });
}
function counter(k, p, len) {
  const b = k.b.at({ p });
  b.add(rbox(len + 0.08, 0.07, 0.62, 0.01), 8018494, { p: [0, 0.945, 0] });
  for (let x = -len / 2 + 0.06; x < len / 2; x += 0.16) b.add(rbox(0.15, 0.88, 0.035, 6e-3), Math.round(x * 10) % 2 ? 6177580 : 6703665, { p: [x + 0.07, 0.45, 0.25] });
  for (const sx of [-1, 1]) {
    b.add(rbox(0.09, 0.91, 0.09, 0.01), "wood.dark", { p: [sx * (len / 2 - 0.02), 0.455, 0.22] });
    b.add(rbox(0.09, 0.91, 0.09, 0.01), "wood.dark", { p: [sx * (len / 2 - 0.02), 0.455, -0.24] });
    b.add(rbox(0.04, 0.88, 0.5, 6e-3), 6177580, { p: [sx * (len / 2 - 0.02), 0.45, 0] });
  }
  b.add(rbox(len - 0.1, 0.04, 0.45, 6e-3), 7229496, { p: [0, 0.35, -0.02] });
  for (const y of [0.18, 0.78]) b.add(rbox(len, 0.05, 0.02, 4e-3), "metal.iron", { p: [0, y, 0.275] });
}
const forge = {
  forge: {
    desc: "Village blacksmith's smithy: rubble-stone walls, flagstone floor, sooty timber roof with tie beams and a hanging lantern, a free-standing glowing forge hearth with hood and flue, anvil on a stump with hammer and tongs, quench tub, big leather bellows on a rocker, coal heap, tool rack of hammers and tongs on a plank backboard, workbench of forging stages, plank sales counter, display table of swords and axes, shields on the wall, open doorway onto a cobbled yard",
    tags: ["forge", "blacksmith", "smithy", "anvil", "hearth", "medieval", "fantasy", "metal", "weapons", "crafting", "village", "indoor"],
    theme: "medieval",
    size: [8, 6.5],
    spots: {
      player: "standing at the anvil, hearth on the left (1.3 m back)",
      work: "anvil face (strike point, about 0.83 m)",
      anvil: "anvil face (same as work)",
      fire: "forge coal bed (heat the bar here)",
      quench: "quench tub water surface (right of the anvil)",
      bellows: "bellows handle (pump it to stoke the fire)",
      coal: "top of the coal heap",
      rack: "tool rack hooks on the back wall (list: hammers / tongs)",
      bench: "workbench top points for bars and finished blades (list)",
      display: "goods display points: display table and wall shields (list)",
      counter: "sales counter top (hand goods to the customer)",
      door: "open doorway centre (front wall)",
      customer: "customer at the sales counter, facing the smith",
      queue: "customers waiting from the counter out into the yard",
      ui: "wall space above the tool rack, eye height"
    },
    build(k) {
      const { w, d } = k;
      const H = 3.3;
      const back = -d / 2;
      const right = w / 2;
      const left = -w / 2;
      const front = d / 2;
      const forgeX = -0.85;
      const forgeZ = k.mr ? 0 : back + 1.45;
      const doorX0 = -0.2;
      const doorX1 = 2.4;
      const doorH = 2.5;
      const fg = k.asset("blacksmithForge", { p: [forgeX, 0, forgeZ] }, { variant: "medieval", state: { lit: true } });
      fg?.updateMatrixWorld(true);
      const ws = fg?.getObjectByName("waterSurface");
      if (ws) ws.material = WATER();
      const pick = (name, fb) => {
        const a = fg && anchorPosition(fg, name);
        return a ? [a.x, a.y, a.z] : fb;
      };
      const anvil = pick("anvilFace", [forgeX + 0.95, 0.83, forgeZ + 0.04]);
      const fire = pick("fire", [forgeX, 0.84, forgeZ + 0.02]);
      k.spot("work", anvil);
      k.spot("anvil", anvil);
      k.spot("fire", fire);
      k.spot("player", [anvil[0] - 0.25, 0, anvil[2] + 1.35], Math.PI);
      k.asset("smithHammer", { p: [anvil[0] - 0.12, anvil[1] + 0.02, anvil[2] + 0.02], rx: -Math.PI / 2, ry: Math.PI / 2 + 0.25 }, { variant: "crossPeen" });
      k.asset("forgingBar", { p: [anvil[0] + 0.06, anvil[1] + 0.012, anvil[2] - 0.01], rx: -Math.PI / 2, ry: -Math.PI / 2 }, { state: { stage: 2, heat: 0.85 } });
      tongs(k, { p: [anvil[0] + 0.33, anvil[1] - 5e-3, anvil[2] + 0.02], r: [0, Math.PI, -0.12] }, 0.04);
      const quench = quenchTub(k, [anvil[0] + 0.85, 0, anvil[2] - 0.15], k.mr ? 0.27 : 0.3, k.mr ? 0.5 : 0.56);
      k.spot("quench", quench);
      k.lamp([fire[0] + 0.1, fire[1] + 0.25, fire[2] + 0.5], 16747068, k.mr ? 4 : 6, k.mr ? 5 : 9, k.mr ? 1.6 : 1.2);
      if (k.mr) {
        coalHeap(k, [forgeX - 1.65, 0, forgeZ + 0.15], 0.3, 0.22, k.seed + 5, 30);
        k.spot("coal", [forgeX - 1.65, 0.22, forgeZ + 0.15]);
        const bx = anvil[0] + 0.55;
        const bz = anvil[2] - 0.62;
        plankBench(k, [bx, 0, bz], 0, 0.9, 0.4, 0.78);
        const bp = [];
        for (let i = 0; i < 3; i++) {
          k.asset("forgingBar", { p: [bx - 0.25 + i * 0.22, 0.79, bz + 0.03], rx: -Math.PI / 2, ry: 0.1 * (i - 1) }, { state: { stage: i * 2 } });
          bp.push([bx - 0.25 + i * 0.22, 0.78, bz + 0.03]);
        }
        k.spotList("bench", bp);
        k.spotList("rack", [[bx + 0.3, 0.78, bz - 0.1]]);
        k.spotList("display", [[bx, 0.78, bz - 0.1]]);
        k.spot("counter", [bx, 0.78, bz]);
        k.spot("bellows", [forgeX - 0.6, 0.8, forgeZ + 0.5]);
        k.spot("door", [anvil[0] + 1.3, 0, anvil[2] + 1.5]);
        const c = [anvil[0] + 1.15, 0, anvil[2] + 0.95];
        k.spot("customer", c, k.yawTo(c, anvil));
        k.spotList("queue", [[anvil[0] + 1.6, 0, anvil[2] + 1.5], [anvil[0] + 2, 0, anvil[2] + 2]]);
        k.spot("ui", [forgeX - 0.9, 1.4, forgeZ + 0.6]);
        k.hemi(16770764, 5916214, 0.9);
        k.sun(16773340, 1.5, [0.4, 1, 0.6], { span: 3 });
        return;
      }
      k.flatGround("vc.satin", w, d, tileFloor(w, d, { tile: [0.5, 0.38], colors: [7234907, 6445649, 7826786, 6840149, 5985099], grout: 2893344, gap: 0.022, stagger: true, jitter: 0.01, seed: k.seed + 2 }).translate(0, 0.012, 0));
      k.floor(w, d, [0, 0], { y: 0 });
      k.bgGeo(paint(new PlaneGeometry(60, 60, 30, 30).rotateX(-Math.PI / 2), (x, _y, z) => new Color(6253370).lerp(new Color(8022600), 0.5 + 0.5 * noise3(x * 0.15, 0, z * 0.15, 4))), "vc.matte", { p: [0, -5e-3, 0] });
      k.bgGeo(tileFloor(w + 2, 5, { tile: 0.28, colors: [9077625, 7827818, 9866882, 7235680], grout: 4866104, gap: 0.03, jitter: 0.01, seed: k.seed + 9 }), "vc.satin", { p: [0.6, 8e-3, front + 2.7] });
      const sootAt = (cx) => (x, y) => {
        const dx = Math.abs(x - cx);
        return 1 - 0.35 * Math.max(0, 1 - dx / 1.6) * Math.min(1, Math.max(0, (y - 1.2) / 1.4));
      };
      const T = 0.4;
      k.bgGeo(stoneWall(left - T, right + T, 0, H, k.seed + 1, { t: T, soot: sootAt(forgeX) }), "vc.matte", { p: [0, 0, back] });
      k.solid([w + 2 * T, H, T], [0, H / 2, back - T / 2]);
      k.bgGeo(stoneWall(-d / 2, d / 2, 0, H, k.seed + 2, { t: T }), "vc.matte", { p: [left, 0, 0], r: [0, Math.PI / 2, 0] });
      k.bgGeo(stoneWall(-d / 2, d / 2, 0, H, k.seed + 3, { t: T }), "vc.matte", { p: [right, 0, 0], r: [0, -Math.PI / 2, 0] });
      k.solid([T, H, d], [left - T / 2, H / 2, 0]);
      k.solid([T, H, d], [right + T / 2, H / 2, 0]);
      const fw = (x0, x1, y0, y1, s) => k.bgGeo(stoneWall(-x1, -x0, y0, y1, s, { t: T, faces: 2 }), "vc.matte", { p: [0, 0, front], r: [0, Math.PI, 0] });
      fw(left - T, doorX0, 0, H, k.seed + 4);
      fw(doorX1, right + T, 0, H, k.seed + 5);
      fw(doorX0, doorX1, doorH + 0.22, H, k.seed + 6);
      k.solid([doorX0 - left + T, H, T], [(left - T + doorX0) / 2, H / 2, front + T / 2]);
      k.solid([right + T - doorX1, H, T], [(doorX1 + right + T) / 2, H / 2, front + T / 2]);
      for (const x of [doorX0 + 0.08, doorX1 - 0.08]) k.geo(rbox(0.18, doorH + 0.1, 0.46, 0.015), "wood.dark", { p: [x, (doorH + 0.1) / 2, front] });
      k.geo(rbox(doorX1 - doorX0 + 0.4, 0.24, 0.5, 0.02), "wood.dark", { p: [(doorX0 + doorX1) / 2, doorH + 0.11, front] });
      k.geo(rod([forgeX, 1.98, forgeZ - 0.05], [forgeX, H + 0.1, forgeZ - 0.05], 0.105, 0.105, 14), "metal.dark");
      k.geo(new CylinderGeometry(0.19, 0.19, 0.08, 14), "metal.iron", { p: [forgeX, H - 0.04, forgeZ - 0.05] });
      k.solid([1, 0.8, 0.7], [forgeX, 0.4, forgeZ]);
      k.ceiling(H);
      k.bgGeo(tileFloor(d + 2 * T, w + 2 * T, { tile: [d + 2 * T, 0.24], colors: [4863526, 5586732, 4403234], grout: 1971469, gap: 0.01, seed: k.seed + 11 }).rotateX(Math.PI).rotateY(Math.PI / 2), "vc.matte", { p: [0, H + 0.02, 0] });
      for (let x = left + 0.75; x < right; x += 1.5) k.geo(rbox(0.2, 0.24, d + 0.2, 0.02), "wood.dark", { p: [x, H - 0.12, 0] });
      const ties = [back + 0.9, back + 2.4, back + 3.9, front - 0.3];
      for (const z of ties) k.geo(rbox(w + 0.4, 0.24, 0.22, 0.02), 5914410, { p: [0, H - 0.36, z] });
      lantern(k, [1.3, H - 0.48, ties[2]], 0.55);
      lantern(k, [2.3, H - 0.48, ties[0]], 0.5);
      chain(k.b, { a: [-2.6, H - 0.48, ties[1]], b: [-2.6, 2.15, ties[1]], link: 0.06, look: "metal.iron" });
      tongs(k, { p: [-2.6, 1.88, ties[1]], r: [0, 0, -Math.PI / 2] }, 0.03);
      chain(k.b, { a: [0.6, H - 0.48, ties[1]], b: [0.6, 2.35, ties[1]], link: 0.06, look: "metal.iron" });
      k.geo(new BoxGeometry(0.5, 0.03, 0.03), "metal.iron", { p: [0.6, 2.34, ties[1]] });
      const shoes = [];
      for (let i = 0; i < 3; i++) shoes.push({ p: [0.45 + i * 0.15, 2.24, ties[1]], rx: Math.PI, s: 1 });
      const handle = bellows(k, [forgeX - 1.95, 0, forgeZ - 0.15], 0);
      k.spot("bellows", handle);
      const coalP = [forgeX - 0.5, 0, back + 0.65];
      coalHeap(k, coalP, 0.5, 0.36, k.seed + 5, k.n(70));
      k.spot("coal", [coalP[0], 0.42, coalP[2]]);
      for (const [dx, dz, ry, len] of [[0, -0.55, 0, 1.6], [0.8, 0, Math.PI / 2, 1.1], [-0.8, 0, Math.PI / 2, 1.1]]) k.geo(rbox(len, 0.3, 0.05, 0.01), "wood.dark", { p: [coalP[0] + dx, 0.15, coalP[2] + dz], r: [0, ry, 0] });
      k.asset("spade", { p: [coalP[0] + 0.55, 0.3, coalP[2] + 0.2], rx: 0.3, ry: 0.6 }, { variant: "shovel" });
      k.asset("bucket", { p: [forgeX - 1.95, 0, forgeZ + 0.65] }, { variant: "steel", state: { fill: 0.7 } });
      const rackX0 = 1.1;
      const rackX1 = right - 0.35;
      const rackW = rackX1 - rackX0;
      const rackC = (rackX0 + rackX1) / 2;
      for (let x = rackX0; x < rackX1 - 0.05; x += 0.2) k.geo(rbox(0.19, 1.15, 0.025, 4e-3), Math.round(x * 5) % 2 ? 11569762 : 10780247, { p: [x + 0.1, 1.68, back + 0.035] });
      for (const y of [1.42, 1.98]) k.geo(rbox(rackW, 0.08, 0.05, 0.01), 8018494, { p: [rackC, y, back + 0.07] });
      const rackPts = [];
      const hammers = [];
      const nPeg = 6;
      for (let i = 0; i < nPeg; i++) {
        const x = rackX0 + 0.22 + i * (rackW - 0.44) / (nPeg - 1);
        k.geo(rod([x, 1.98, back + 0.09], [x, 2.01, back + 0.17], 0.01, 0.01, 6), "metal.iron");
        rackPts.push([x, 1.98, back + 0.15]);
        if (i % 2 === 0) hammers.push({ p: [x, 2, back + 0.13], rx: Math.PI, ry: 0, s: 1 });
        else tongs(k, { p: [x, 1.74, back + 0.12], r: [0, 0, -Math.PI / 2 + 0.06 * (i - 3)] }, 0.03);
      }
      k.instances("smithHammer", hammers, { variant: "crossPeen" });
      k.asset("smithHammer", { p: [rackX0 + 0.45, 1.46, back + 0.12], rx: Math.PI }, { variant: "sledge" });
      for (let i = 0; i < 3; i++) k.geo(rod([rackX0 + 1 + i * 0.22, 1.42, back + 0.09], [rackX0 + 1 + i * 0.22, 1.44, back + 0.16], 8e-3, 8e-3, 6), "metal.iron");
      for (let i = 0; i < 3; i++) shoes.push({ p: [rackX0 + 1 + i * 0.22, 1.43, back + 0.13], rx: -Math.PI / 2 + 0.05 });
      k.spotList("rack", rackPts);
      k.spot("ui", [rackC, 2.55, back + 0.3]);
      const benchZ = back + 0.42;
      const benchW = Math.min(1.9, rackW - 0.1);
      plankBench(k, [rackC, 0, benchZ], 0, benchW, 0.6, 0.86);
      k.solid([benchW, 0.86, 0.6], [rackC, 0.43, benchZ]);
      const benchPts = [];
      for (let i = 0; i < 4; i++) {
        const x = rackC - 0.75 + i * 0.24;
        k.asset("forgingBar", { p: [x, 0.88, benchZ + 0.1], rx: -Math.PI / 2, ry: 0.1 * (i - 2) }, { state: { stage: i + 1 } });
        benchPts.push([x, 0.86, benchZ + 0.1]);
      }
      k.geo(swordGeo(true), "vc.satin", { p: [rackC + 0.45, 0.885, benchZ + 0.05], r: [0, 0.15, 0] });
      benchPts.push([rackC + 0.45, 0.86, benchZ + 0.05]);
      k.spotList("bench", benchPts);
      for (let i = 0; i < 6; i++) k.geo(new BoxGeometry(0.025, 1.4, 0.025), "metal.dark", { p: [right - 0.12 - i * 0.03, 0.68, back + 1.2 + i % 3 * 0.03], r: [0, 0, 0.1] });
      const counterX = 1.45;
      const counterZ = 0.75;
      const counterL = 2.2;
      counter(k, [counterX, 0, counterZ], counterL);
      k.solid([counterL + 0.08, 0.98, 0.62], [counterX, 0.49, counterZ]);
      k.spot("counter", [counterX, 0.98, counterZ]);
      k.geo(swordGeo(), "vc.satin", { p: [counterX - 0.5, 0.995, counterZ + 0.05], r: [0, 0.3, 0] });
      k.asset("kitchenKnife", { p: [counterX + 0.4, 0.99, counterZ], rx: -Math.PI / 2, ry: 1.2 }, { variant: "chef" });
      const display = [];
      const shieldG = [shieldGeo(0.33, 9185826, 14207400), shieldGeo(0.33, 2902650, 14207400)];
      [-1.25, -0.1].forEach((z, i) => {
        k.geo(shieldG[i], "vc.satin", { p: [right - 0.08, 1.65, z], r: [0, -Math.PI / 2, 0] });
        display.push([right - 0.15, 1.65, z]);
      });
      k.asset("axe", { p: [right - 0.3, 0, -0.7], ry: -Math.PI / 2, rx: -0.2 }, { variant: "felling" });
      k.asset("axe", { p: [right - 0.22, 0, 1.6], ry: -Math.PI / 2 + 0.2, rx: -0.15 }, { variant: "felling", seed: 4 });
      k.asset("barrel", { p: [right - 0.45, 0, 2.5] }, { variant: "wood" });
      const tX = -2.3;
      const tZ = 1.1;
      plankBench(k, [tX, 0, tZ], 0.12, 1.6, 0.7, 0.8);
      k.solid([1.6, 0.8, 0.7], [tX, 0.4, tZ]);
      const sw = swordGeo();
      for (let i = 0; i < 3; i++) {
        k.geo(sw.clone(), "vc.satin", { p: [tX - 0.45 + i * 0.05, 0.815, tZ - 0.22 + i * 0.17], r: [0, 0.12 + (i - 1) * 0.04, 0] });
        display.push([tX - 0.1 + i * 0.05, 0.8, tZ - 0.22 + i * 0.17]);
      }
      k.asset("axe", { p: [tX + 0.5, 0.82, tZ - 0.1], rx: -Math.PI / 2, ry: 0.4 }, { variant: "hatchet" });
      shoes.push({ p: [tX + 0.55, 0.81, tZ + 0.2], ry: 0.5 }, { p: [tX + 0.4, 0.81, tZ + 0.25], ry: -0.3 });
      k.instances("horseshoe", shoes, { variant: "steel" });
      k.spotList("display", display);
      k.asset("woodLog", { p: [left + 0.6, 0, 2.5], ry: Math.PI / 2 }, { variant: "pile" });
      k.asset("barrel", { p: [left + 0.45, 0, -0.15] }, { variant: "wood" });
      k.asset("broom", { p: [left + 0.15, 0, 0.5], rx: -0.15, ry: Math.PI / 2 }, { variant: "witch" });
      sconce(k, { p: [left + 0.02, 1.85, 0.6], r: [0, Math.PI / 2, 0] });
      sconce(k, { p: [right - 0.02, 1.95, -0.7], r: [0, -Math.PI / 2, 0] });
      sconce(k, { p: [doorX0 - 0.5, 1.85, front - 0.02], r: [0, Math.PI, 0] });
      const doorC = [(doorX0 + doorX1) / 2, 0, front];
      k.spot("door", doorC);
      const cust = [counterX - 0.2, 0, counterZ + 0.75];
      k.spot("customer", cust, Math.PI);
      k.spotList("queue", [[doorC[0] + 0.1, 0, front - 0.7], [doorC[0] + 0.2, 0, front + 0.5], [doorC[0] + 0.6, 0, front + 1.5]]);
      k.asset("signboard", { p: [doorX1 + 0.45, 0, front + 0.6], ry: 0.3 }, { variant: "aFrame", params: { text: "SMITHY" } });
      if (k.density > 0.4) k.asset("hayBale", { p: [left + 1.2, 0, front + 1.2], ry: 0.2 }, { variant: "square" });
      k.backdrop("skyDome", { p: [0, 0, 0] }, { variant: "day" });
      k.env({ sky: 12375274, horizon: 15129800, ground: 4864556, background: 10467020, fog: null, ibl: 0.4 });
      k.hemi(14867924, 4865072, 0.75);
      k.sun(16773336, 1.6, [0.3, 0.6, 1], { span: 8 });
      k.lamp([-2.5, 1.6, forgeZ - 0.4], 16763024, 2.2, 4.5, 1.5);
      k.lamp([1.4, 2.2, 0.2], 16767144, 2.6, 7, 1.4);
    }
  }
};
export {
  forge
};
