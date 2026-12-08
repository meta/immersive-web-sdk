/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BoxGeometry, Color, CylinderGeometry, SphereGeometry, TorusGeometry } from "@iwsdk/core";
import { anchorPosition } from "../asset.js";
import { lathe, paint, rbox } from "../core.js";
import { tileFloor } from "../kit-ctx.js";
import { colorMat } from "../look.js";
import { windowFrame } from "../parts/arch.js";
const PI = Math.PI;
const WET_CLAY = colorMat(9202262, "satin");
const CANVAS = colorMat(14273972, "matte");
const SLIP = colorMat(11046780, "matte");
const DAYLIGHT = colorMat(15004159, "glow");
const CLAY_BAG = colorMat(6187636, "gloss");
const KILN_SHELF = colorMat(14208960, "matte");
const KILN_POST = colorMat(15195339, "matte");
const TERRACOTTA_BAND = colorMat(13208162, "matte");
const CHALK = colorMat(2831408, "matte");
const CHALK_INK = colorMat(15657696, "matte");
const TUB = colorMat(15657698, "satin");
const TAG = colorMat(16249574, "matte");
const TAG_STRING = colorMat(9071178, "matte");
const SKY_VIEW = colorMat(13624048, "lit");
const TREES_FAR = colorMat(10466714, "lit");
const TREES_NEAR = colorMat(7311198, "lit");
const LINEN = colorMat(15260868, "cloth", true);
const PALLET = colorMat(12098162, "matte");
const GLAZES = [4161440, 10469286, 13199423, 15327176, 3033692, 14263361, 8010542, 7311194];
const LEATHER = 11109995;
const BISQUE = 14990755;
const WET = 9202262;
const PROFILES = {
  vase: [[0, 0], [0.045, 0], [0.07, 0.05], [0.08, 0.11], [0.06, 0.18], [0.034, 0.22], [0.042, 0.25], [0.035, 0.25], [0.028, 0.225], [0, 0.2]],
  bowl: [[0, 0], [0.035, 0], [0.04, 0.012], [0.075, 0.04], [0.09, 0.07], [0.083, 0.072], [0.068, 0.046], [0, 0.022]],
  cup: [[0, 0], [0.035, 0], [0.04, 0.01], [0.042, 0.06], [0.046, 0.1], [0.04, 0.1], [0.036, 0.06], [0, 0.014]],
  jar: [[0, 0], [0.06, 0], [0.08, 0.06], [0.075, 0.15], [0.05, 0.18], [0.05, 0.2], [0.043, 0.2], [0, 0.18]],
  plate: [[0, 0], [0.08, 0], [0.12, 0.018], [0.13, 0.028], [0.12, 0.028], [0.08, 0.012], [0, 0.012]],
  bottle: [[0, 0], [0.05, 0], [0.065, 0.04], [0.06, 0.13], [0.025, 0.2], [0.02, 0.27], [0.026, 0.29], [0.019, 0.29], [0, 0.26]]
};
function ware(k, kind, p, o = {}) {
  const s = o.s ?? 1;
  const g = lathe(PROFILES[kind], 14, 40).scale(s, s, s);
  const clay = new Color(o.clay ?? BISQUE);
  const glaze = o.glaze == null ? null : new Color(o.glaze).multiplyScalar(0.92 + k.rnd() * 0.16);
  const foot = 0.018 * s;
  paint(g, (_x, y) => glaze && y > foot ? glaze : clay);
  k.geo(g, glaze ? o.gloss ? "vc.gloss" : "vc.satin" : "vc.matte", { p, r: [0, o.ry ?? 0, 0] });
}
function at(p, ry, dx, dy, dz) {
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  return [p[0] + dx * c + dz * s, p[1] + dy, p[2] - dx * s + dz * c];
}
function put(k, g, look, p, ry = 0) {
  k.geo(g, look, { p, r: [0, ry, 0] });
}
function pendant(k, x, z, ceiling, drop, light) {
  const y = ceiling - drop;
  k.bgGeo(new CylinderGeometry(6e-3, 6e-3, drop, 5), "rubber.black", { p: [x, ceiling - drop / 2, z] });
  k.bgGeo(lathe([[0.02, 0.22], [0.05, 0.21], [0.2, 0.03], [0.22, 0], [0.21, 0], [0.19, 0.03], [0.04, 0.19], [0, 0.2]], 20), "paint.dark", { p: [x, y - 0.22, z] });
  k.bgGeo(new SphereGeometry(0.055, 10, 8), "glow.warm", { p: [x, y - 0.21, z] });
  if (light) k.lamp([x, y - 0.35, z], 16764815, 5, 7, 1.5);
}
function wedgingTable(k, p, ry, w = 1.4, dep = 0.7) {
  const h = 0.82;
  put(k, rbox(w, 0.08, dep, 0.01), "wood.mid", at(p, ry, 0, h - 0.04, 0), ry);
  put(k, new BoxGeometry(w - 0.04, 0.012, dep - 0.04), CANVAS, at(p, ry, 0, h + 6e-3, 0), ry);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) put(k, rbox(0.08, h - 0.08, 0.08, 6e-3), "wood.dark", at(p, ry, sx * (w / 2 - 0.07), (h - 0.08) / 2, sz * (dep / 2 - 0.07)), ry);
  put(k, rbox(w - 0.1, 0.03, dep - 0.12, 4e-3), "wood.mid", at(p, ry, 0, 0.18, 0), ry);
  put(k, rbox(w - 0.1, 0.06, 0.04, 4e-3), "wood.dark", at(p, ry, 0, h - 0.14, dep / 2 - 0.06), ry);
  for (let i = 0; i < 3; i++) put(k, rbox(0.34, 0.16, 0.24, 0.05), CLAY_BAG, at(p, ry, -0.4 + i * 0.38, 0.28, 0), ry + (i - 1) * 0.1);
  const lumps = [[-0.38, 0.05, 0.13], [-0.1, -0.12, 0.1], [0.12, 0.08, 0.09], [0.32, -0.05, 0.08]];
  for (const [dx, dz, r] of lumps) {
    const g = new SphereGeometry(r, 12, 8);
    g.scale(1.25, 0.7, 1);
    put(k, g, WET_CLAY, at(p, ry, dx, h + 0.012 + r * 0.62, dz), ry + dx * 3);
  }
  put(k, new CylinderGeometry(0.012, 0.012, 0.08, 8).rotateZ(PI / 2), "wood.light", at(p, ry, 0.5, h + 0.025, 0.2), ry);
  put(k, new CylinderGeometry(0.012, 0.012, 0.08, 8).rotateZ(PI / 2), "wood.light", at(p, ry, 0.56, h + 0.025, -0.15), ry);
  put(k, new BoxGeometry(2e-3, 2e-3, 0.36).rotateY(-0.17), "metal.steel", at(p, ry, 0.53, h + 0.016, 0.02), ry);
  k.solid([w, h, dep], at(p, ry, 0, h / 2, 0));
  return at(p, ry, 0, h + 0.012, 0);
}
function dryingRack(k, p, ry, w) {
  const dep = 0.42;
  const h = 1.95;
  const pts = [];
  for (const sx of [-1, 1]) for (const sz of [0.03, dep - 0.03]) put(k, rbox(0.045, h, 0.045, 5e-3), "wood.light", at(p, ry, sx * (w / 2 - 0.03), h / 2, sz), ry);
  const ys = [0.12, 0.5, 0.88, 1.26, 1.64];
  ys.forEach((y, i) => {
    for (let s = 0; s < 5; s++) put(k, new BoxGeometry(w - 0.04, 0.018, 0.06), "wood.raw", at(p, ry, 0, y, 0.05 + s * 0.08), ry);
    for (const sx of [-1, 1]) put(k, new BoxGeometry(0.03, 0.03, dep), "wood.light", at(p, ry, sx * (w / 2 - 0.03), y - 0.02, dep / 2), ry);
    pts.push(at(p, ry, 0, y + 0.01, dep / 2));
    if (i === 0) return;
    const n = Math.max(3, Math.floor((w - 0.1) / 0.2));
    for (let j = 0; j < n; j++) {
      if (k.chance(0.15)) continue;
      const dx = -w / 2 + 0.1 + (j + 0.5) * ((w - 0.2) / n);
      const kind = k.pick(i > 2 ? ["bowl", "cup", "cup", "plate"] : ["vase", "jar", "bowl", "bottle"]);
      const pp = at(p, ry, dx + k.range(-0.02, 0.02), y + 0.01, dep / 2 + k.range(-0.06, 0.06));
      ware(k, kind, pp, { clay: i % 2 ? LEATHER : BISQUE, ry: k.rnd() * 6.28, s: k.range(0.85, 1.1) });
      if (kind === "plate" || kind === "bowl") ware(k, kind, [pp[0], pp[1] + (kind === "plate" ? 0.014 : 0.025), pp[2]], { clay: i % 2 ? LEATHER : BISQUE });
    }
  });
  return pts;
}
function displayShelf(k, rx, z, w, seed) {
  const ys = [0.42, 0.82, 1.22, 1.62];
  for (const s of [-1, 1]) k.geo(rbox(0.32, 1.95, 0.05, 8e-3), "wood.dark", { p: [rx - 0.17, 0.975, z + s * (w / 2 - 0.025)] });
  for (const y of ys) {
    k.geo(rbox(0.32, 0.035, w - 0.05, 6e-3), seed % 2 ? "wood.light" : "wood.mid", { p: [rx - 0.17, y - 0.018, z] });
    k.geo(new BoxGeometry(0.015, 0.03, w - 0.05), "wood.dark", { p: [rx - 0.325, y + 5e-3, z] });
  }
  k.geo(new BoxGeometry(0.01, 1.95, w - 0.05), TERRACOTTA_BAND, { p: [rx - 0.012, 0.975, z] });
  return ys;
}
function pail(k, p, body, fill, o = {}) {
  const h = o.h ?? 0.27;
  const r = o.r ?? 0.13;
  k.geo(lathe([[0, 0], [r * 0.82, 0], [r, h], [r * 1.04, h], [r * 1.02, h - 0.012], [r * 0.95, h - 0.01], [r * 0.78, 0.012], [0, 0.012]], 16), body, { p, r: [0, o.ry ?? 0, 0] });
  const bail = new TorusGeometry(r * 0.98, 4e-3, 4, 12, PI);
  k.geo(bail, "metal.steel", { p: [p[0], p[1] + h, p[2]], r: [-0.35, (o.ry ?? 0) + PI / 2, 0] });
  const top = [p[0], p[1] + h * 0.8, p[2]];
  if (fill != null) {
    const fr = r * (0.8 + 0.18 * 0.8);
    k.geo(paint(new CylinderGeometry(fr, fr, 6e-3, 16), () => new Color(fill)), "vc.satin", { p: top });
  }
  return top;
}
function glazeTub(k, p, color, s = 1, open = false) {
  const r = 0.065 * s;
  const h = 0.11 * s;
  k.geo(new CylinderGeometry(r, r * 0.92, h, 12), TUB, { p: [p[0], p[1] + h / 2, p[2]] });
  const c = new Color(color);
  if (open) k.geo(paint(new CylinderGeometry(r * 0.9, r * 0.9, 4e-3, 12), () => c), "vc.gloss", { p: [p[0], p[1] + h - 0.01, p[2]] });
  else k.geo(paint(new CylinderGeometry(r * 1.04, r * 1.04, 0.018, 12), () => c), "vc.satin", { p: [p[0], p[1] + h + 8e-3, p[2]] });
  k.geo(paint(new BoxGeometry(0.018 * s, h * 0.55, 4e-3), () => c), "vc.gloss", { p: [p[0] - r * 0.98, p[1] + h * 0.68, p[2]], r: [0, PI / 2, 0] });
}
function brushPot(k, p) {
  ware(k, "cup", p, { s: 1.15 });
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * 6.28 + 0.4;
    const tilt = 0.12 + i % 3 * 0.06;
    const len = 0.17 + i % 2 * 0.04;
    const dx = Math.cos(a) * 0.016;
    const dz = Math.sin(a) * 0.016;
    const rot = [Math.sin(a) * tilt, 0, -Math.cos(a) * tilt];
    k.geo(new CylinderGeometry(4e-3, 3e-3, len, 5), i % 2 ? "wood.light" : "paint.accent", { p: [p[0] + dx + Math.cos(a) * len * tilt * 0.5, p[1] + 0.04 + len / 2, p[2] + dz + Math.sin(a) * len * tilt * 0.5], r: rot });
    k.geo(new CylinderGeometry(6e-3, 2e-3, 0.03, 5), "wood.dark", { p: [p[0] + dx + Math.cos(a) * len * tilt, p[1] + 0.04 + len + 0.012, p[2] + dz + Math.sin(a) * len * tilt], r: rot });
  }
}
function priceTag(k, p, nx, nz) {
  const ry = Math.atan2(nx, nz);
  k.geo(new BoxGeometry(0.045, 0.028, 2e-3), TAG, { p: [p[0] + nx * 4e-3, p[1] - 0.02, p[2] + nz * 4e-3], r: [0, ry, 0.12] });
  k.geo(new BoxGeometry(15e-4, 0.024, 15e-4), TAG_STRING, { p: [p[0], p[1] - 2e-3, p[2]], r: [0, ry, 0] });
}
function glazeRack(k, p, ry, w, h = 1.6, dep = 0.38, stockTop = true) {
  const ys = h > 1 ? [0.06, 0.55, 0.98, 1.4] : [0.06, 0.46, 0.86];
  const pts = [];
  for (const sx of [-1, 1]) for (const sz of [0.025, dep - 0.025]) put(k, new BoxGeometry(0.035, h, 0.035), "metal.dark", at(p, ry, sx * (w / 2 - 0.02), h / 2, sz), ry);
  ys.forEach((y, i) => {
    put(k, rbox(w - 0.02, 0.03, dep, 4e-3), "wood.raw", at(p, ry, 0, y, dep / 2), ry);
    const top = y + 0.015;
    pts.push(at(p, ry, 0, top, dep / 2));
    if (i === ys.length - 1 && !stockTop) return;
    if (i === 0) {
      const n2 = Math.max(2, Math.floor(w / 0.3));
      for (let j = 0; j < n2; j++) pail(k, at(p, ry, -w / 2 + (j + 0.5) * (w / n2), top, dep / 2), TUB, GLAZES[(j * 3 + 1) % GLAZES.length], { h: 0.24, r: 0.11, ry: j });
      return;
    }
    const n = Math.max(3, Math.floor((w - 0.08) / 0.15));
    for (let j = 0; j < n; j++) {
      const dx = -w / 2 + 0.06 + (j + 0.5) * ((w - 0.12) / n);
      if (i === (stockTop ? ys.length - 1 : ys.length - 2) && j === 1) {
        brushPot(k, at(p, ry, dx, top, dep / 2));
        continue;
      }
      glazeTub(k, at(p, ry, dx, top, dep / 2 + 0.04), GLAZES[(j * 5 + i * 3) % GLAZES.length], i === 1 ? 1.25 : 1, i === 1 && j === n - 1);
      if (i === 2) glazeTub(k, at(p, ry, dx + 0.02, top, dep / 2 - 0.1), GLAZES[(j * 7 + 2) % GLAZES.length], 0.85);
    }
  });
  return pts;
}
function clayPallet(k, p, ry) {
  for (const sz of [-0.42, 0, 0.42]) put(k, new BoxGeometry(1, 0.09, 0.09), PALLET, at(p, ry, 0, 0.045, sz), ry);
  for (let i = 0; i < 7; i++) put(k, new BoxGeometry(0.12, 0.022, 0.95), PALLET, at(p, ry, -0.44 + i * 0.147, 0.1, 0), ry);
  let top = 0.11;
  const rows = 3;
  for (let r = 0; r < rows; r++) {
    const cross = r % 2 === 1;
    for (let i = 0; i < 3; i++) {
      if (r === rows - 1 && i === 2) continue;
      const off = -0.3 + i * 0.3;
      const jit = k.range(-0.04, 0.04);
      const dx = cross ? jit : off;
      const dz = cross ? off : jit;
      put(k, rbox(cross ? 0.85 : 0.29, 0.13, cross ? 0.29 : 0.85, 0.05), r === 1 ? CLAY_BAG : colorMat(7043202, "gloss"), at(p, ry, dx, top + 0.065, dz), ry + k.range(-0.04, 0.04));
    }
    top += 0.13;
  }
  k.solid([1, top, 1], at(p, ry, 0, top / 2, 0));
  return at(p, ry, -0.15, top, 0);
}
function bandingWheel(k, p) {
  k.geo(new CylinderGeometry(0.03, 0.05, 0.05, 12), "metal.iron", { p: [p[0], p[1] + 0.025, p[2]] });
  k.geo(new CylinderGeometry(0.09, 0.09, 0.015, 18), "metal.iron", { p: [p[0], p[1] + 0.057, p[2]] });
  const top = [p[0], p[1] + 0.065, p[2]];
  k.geo(new CylinderGeometry(0.03, 0.04, 0.06, 10), WET_CLAY, { p: [top[0], top[1] + 0.03, top[2]] });
  k.geo(new SphereGeometry(0.05, 12, 9).scale(0.85, 1.1, 1), WET_CLAY, { p: [top[0], top[1] + 0.11, top[2]] });
  return top;
}
function sculptStand(k, p, ry) {
  const h = 1;
  for (let i = 0; i < 3; i++) {
    const a = ry + i * 2 * PI / 3;
    const g = new CylinderGeometry(0.018, 0.022, h * 1.02, 6);
    g.rotateX(0.2);
    k.geo(g, "wood.dark", { p: [p[0] + Math.sin(a) * 0.1, h / 2, p[2] + Math.cos(a) * 0.1], r: [0, a, 0] });
  }
  k.geo(new CylinderGeometry(0.17, 0.17, 0.03, 20), "wood.mid", { p: [p[0], h, p[2]] });
  k.geo(new CylinderGeometry(0.14, 0.14, 0.03, 24), "metal.iron", { p: [p[0], h + 0.03, p[2]] });
  const top = [p[0], h + 0.045, p[2]];
  k.geo(rbox(0.16, 0.08, 0.14, 0.02), WET_CLAY, { p: [top[0], top[1] + 0.04, top[2]] });
  k.geo(new CylinderGeometry(0.045, 0.06, 0.12, 12), WET_CLAY, { p: [top[0], top[1] + 0.13, top[2]] });
  const head = new SphereGeometry(0.095, 16, 12);
  head.scale(0.85, 1.1, 1);
  k.geo(head, WET_CLAY, { p: [top[0], top[1] + 0.27, top[2]] });
  k.geo(new SphereGeometry(0.022, 8, 6).scale(0.8, 1, 1.4), WET_CLAY, { p: [top[0] + Math.sin(ry) * 0.085, top[1] + 0.26, top[2] + Math.cos(ry) * 0.085] });
  return top;
}
const potteryStudio = {
  potteryStudio: {
    desc: "Sunlit pottery studio and shop: concrete floor with clay splashes, whitewashed brick walls under timber beams, a big studio window behind the potter's wheel, wedging table and slatted drying rack of leather-hard pots, a utility glaze rack of tubs, pails and brushes, a firing brick kiln with its kiln-furniture cart, a pallet of clay bags, a sculpting stand, glossy price-tagged display shelves and a shop counter with a retro till by the door",
    tags: ["pottery", "ceramics", "clay", "wheel", "kiln", "glaze", "sculpt", "studio", "craft", "art", "shop", "indoor"],
    theme: "cozyWood",
    size: [8, 7],
    spots: {
      player: "standing at the potter's wheel (1 m back; sit on the stool to throw)",
      work: "clay on the potter's wheel head (mount point)",
      wheel: "wheel head centre (spin the asset part wheelHead)",
      wedging: "wedging table top (canvas, 0.83 m) with clay lumps",
      dryingRack: "drying-rack shelf points (place leather-hard pots)",
      glaze: "glaze station table top in front of the glaze shelves",
      glazeShelf: "glaze rack shelf points (glaze tubs, pails, brush pots)",
      kiln: "in front of the kiln door (load / unload stand point)",
      kilnInside: "inside the kiln chamber",
      brickKiln: "firing kiln door (glowing)",
      clay: "top of the clay-bag pallet (grab a fresh bag)",
      sculpt: "sculpting stand banding-wheel top (clay head in progress)",
      display: "display shelf points for finished glossy ware with price tags (list)",
      counter: "shop counter top",
      till: "retro cash register on the counter",
      customer: "shopper in front of the counter",
      queue: "customers waiting towards the door",
      door: "shop door on the front wall",
      ui: "wall space left of the window above the wedging table, eye height"
    },
    build(k) {
      const { w, d } = k;
      const H = 3.2;
      const back = -d / 2;
      const front = d / 2;
      const lx = -w / 2;
      const rx = w / 2;
      k.shell({
        h: H,
        wall: 15854044,
        floor: "vc.satin",
        floorGeo: tileFloor(w, d, { tile: [1.2, 1.2], colors: [11051674, 11643810, 10459280, 11314587], grout: 7301732, gap: 6e-3, seed: k.seed }),
        ceiling: 15326406,
        skirting: "wood.dark",
        wainscot: { look: TERRACOTTA_BAND, h: 0.9 }
      });
      if (!k.mr) {
        const bh = H - 0.92;
        const bricks = (len) => tileFloor(len, bh, { tile: [0.4, 0.1], colors: [15985888, 15459027, 16183784, 15129803], grout: 13616048, gap: 0.012, stagger: true, h: 0.014, seed: k.seed + len });
        k.bgGeo(bricks(w).rotateX(PI / 2), "vc.matte", { p: [0, 0.92 + bh / 2, back + 0.03] });
        k.bgGeo(bricks(d).rotateX(PI / 2).rotateY(PI / 2), "vc.matte", { p: [lx + 0.03, 0.92 + bh / 2, 0] });
        for (let x = lx + 1; x < rx; x += 2) k.bgGeo(rbox(0.18, 0.24, d, 0.015), "wood.dark", { p: [x, H - 0.12, 0] });
        k.bgGeo(rbox(w, 0.18, 0.18, 0.015), "wood.dark", { p: [0, H - 0.33, -0.6] });
        const wb = k.b.at({ p: [0, 0.95, back + 0.065] });
        windowFrame(wb, { w: 2.6, h: 1.85, look: "wood.painted", glass: DAYLIGHT, sill: "wood.mid" });
        k.geo(new BoxGeometry(0.05, 1.8, 0.03), "wood.painted", { p: [-0.43, 1.87, back + 0.06] });
        k.geo(new BoxGeometry(0.05, 1.8, 0.03), "wood.painted", { p: [0.43, 1.87, back + 0.06] });
        k.geo(new BoxGeometry(2.5, 0.05, 0.03), "wood.painted", { p: [0, 1.85, back + 0.06] });
        const vz = back + 0.047;
        k.bgGeo(new BoxGeometry(2.5, 1.75, 2e-3), SKY_VIEW, { p: [0, 0.95 + 0.925, vz] });
        for (let i = 0; i < 9; i++) {
          const r = 0.22 + i * 37 % 5 * 0.04;
          k.bgGeo(new CylinderGeometry(r, r, 2e-3, 10).rotateX(PI / 2).scale(1.3, 1, 1), TREES_FAR, { p: [-1.15 + i * 0.29, 1.32 + i * 53 % 3 * 0.05, vz + 1e-3] });
        }
        k.bgGeo(new BoxGeometry(2.5, 0.32, 2e-3), TREES_NEAR, { p: [0, 1.15, vz + 2e-3] });
        for (let i = 0; i < 12; i++) k.bgGeo(new CylinderGeometry(0.12, 0.12, 2e-3, 8).rotateX(PI / 2), TREES_NEAR, { p: [-1.18 + i * 0.215, 1.3, vz + 2e-3] });
        k.bgGeo(new CylinderGeometry(0.012, 0.012, 3.1, 6).rotateZ(PI / 2), "metal.dark", { p: [0, 2.9, back + 0.13] });
        for (const sx of [-1, 1]) {
          for (let f = 0; f < 4; f++) {
            const g = new CylinderGeometry(0.035, 0.03, 1.95, 6, 1, true, 0, PI);
            k.geo(g, LINEN, { p: [sx * (1.33 + f * 0.055), 1.93, back + 0.13 + f % 2 * 0.012], r: [0, PI, 0] });
          }
        }
        k.asset("pottedPlant", { p: [-0.9, 0.98, back + 0.12] }, { variant: "herb", seed: 2 });
        ware(k, "vase", [0.85, 0.98, back + 0.14], { glaze: GLAZES[0], s: 0.8 });
        ware(k, "bottle", [0.55, 0.98, back + 0.12], { glaze: GLAZES[1] });
        for (let i = 0; i < 9; i++) {
          const a = k.rnd() * 6.28;
          const r = 0.5 + k.rnd() * 0.9;
          const rad = 0.03 + k.rnd() * 0.09;
          const sp = new CylinderGeometry(rad, rad, 4e-3, 7).scale(1 + k.rnd() * 0.8, 1, 1);
          k.geo(sp, SLIP, { p: [Math.cos(a) * r, 6e-3, -1.3 + Math.sin(a) * r * 0.7], r: [0, k.rnd() * 3, 0] });
        }
      }
      const wheelZ = k.mr ? 0 : -1.35;
      const wheel = k.asset("pottersWheel", { p: [0, 0, wheelZ] }, { state: { pedal: 0 } });
      wheel?.updateMatrixWorld(true);
      const mount = wheel && anchorPosition(wheel, "mount0");
      const head = wheel && anchorPosition(wheel, "wheelHead");
      k.spot("work", mount ? [mount.x, mount.y, mount.z] : [0, 0.5, wheelZ]);
      k.spot("wheel", head ? [head.x, head.y, head.z] : [0, 0.48, wheelZ]);
      k.spot("player", [0, 0, wheelZ + 1], PI);
      if (!k.mr) k.geo(new BoxGeometry(1.3, 4e-3, 1.15), SLIP, { p: [0, 3e-3, wheelZ + 0.1] });
      k.asset("stool", { p: [0, 0, wheelZ + 0.55], ry: 0 }, { variant: "low" });
      pail(k, [0.55, 0, wheelZ + 0.15], colorMat(4157327, "plastic"), 10127992);
      const boardP = k.mr ? [0.85, 0, -0.15] : [0.75, 0, wheelZ - 1.15];
      k.asset("sponge", { p: at(boardP, -0.4, 0.36, 0.638, 0.08), ry: 0.7 }, { variant: "kitchen" });
      k.geo(rbox(0.85, 0.035, 0.3, 5e-3), "wood.raw", { p: [boardP[0], 0.62, boardP[2]], r: [0, -0.4, 0] });
      for (const s of [-1, 1]) k.geo(rbox(0.05, 0.6, 0.26, 5e-3), "wood.mid", { p: at(boardP, -0.4, s * 0.34, 0.3, 0), r: [0, -0.4, 0] });
      const fresh = [-0.3, -0.1, 0.1].map((t, i) => ({ p: at(boardP, -0.4, t, 0.638, 0), ry: i }));
      const sculptMini = k.mr ? bandingWheel(k, at(boardP, -0.4, 0.3, 0.638, -0.02)) : null;
      k.asset("clayPot", fresh[1], { variant: "bowl", state: { fired: "wet" } });
      ware(k, "cup", fresh[0].p, { clay: WET });
      ware(k, "cup", fresh[2].p, { clay: WET, s: 1.1 });
      if (k.mr) {
        const kilnP = [-1.15, 0, -0.35];
        const ek = k.asset("kiln", { p: kilnP, ry: 0.5 }, { variant: "electric", state: { heat: 0.2 } });
        ek?.updateMatrixWorld(true);
        const kin = ek && anchorPosition(ek, "inside");
        const kdoor = ek && anchorPosition(ek, "door");
        k.spot("kiln", [-0.75, 0, 0.25], k.yawTo([-0.75, 0, 0.25], kilnP));
        k.spot("kilnInside", kin ? [kin.x, kin.y, kin.z] : [-1.15, 0.55, -0.35]);
        k.spot("brickKiln", kdoor ? [kdoor.x, kdoor.y, kdoor.z] : [-0.9, 0.6, 0.05]);
        const wc = [-0.95, 0, 0.75];
        k.geo(rbox(0.5, 0.62, 0.4, 0.01), "wood.mid", { p: [wc[0], 0.31, wc[2]] });
        k.geo(new BoxGeometry(0.46, 0.012, 0.36), CANVAS, { p: [wc[0], 0.626, wc[2]] });
        k.geo(new SphereGeometry(0.08, 10, 7).scale(1.25, 0.7, 1), WET_CLAY, { p: [wc[0] + 0.05, 0.665, wc[2]] });
        k.spot("wedging", [wc[0] - 0.1, 0.632, wc[2]]);
        k.spotList("dryingRack", fresh.map((f) => f.p));
        k.spot("sculpt", sculptMini ?? [boardP[0] + 0.2, 0.7, boardP[2]]);
        const shP = [1.1, 0, -1.15];
        const shPts = glazeRack(k, shP, -0.25, 0.9, 0.88, 0.32, false);
        const topY = shPts[2][1];
        const disp2 = [-0.3, 0, 0.3].map((dx) => at(shP, -0.25, dx, 0, 0.16)).map((q) => [q[0], topY, q[2]]);
        disp2.forEach((q, i) => {
          ware(k, ["vase", "bowl", "bottle"][i], q, { glaze: GLAZES[(i * 3 + 2) % GLAZES.length], gloss: true, ry: i });
          const t = at(shP, -0.25, [-0.3, 0, 0.3][i], 0, 0.31);
          priceTag(k, [t[0], topY + 5e-3, t[2]], Math.sin(-0.25), Math.cos(-0.25));
        });
        k.spotList("display", disp2);
        k.spotList("glazeShelf", [shPts[1], shPts[0]]);
        const gp = pail(k, [1.6, 0, -0.2], TUB, GLAZES[0], { h: 0.3 });
        brushPot(k, [1.85, 0, -0.1]);
        k.spot("glaze", gp);
        const cc = [1.45, 0, 0.5];
        k.geo(rbox(0.6, 0.78, 0.42, 0.01), "wood.light", { p: [cc[0], 0.39, cc[2]] });
        k.geo(rbox(0.64, 0.025, 0.46, 5e-3), "wood.dark", { p: [cc[0], 0.79, cc[2]] });
        const tillP2 = [cc[0] + 0.15, 0.8, cc[2]];
        k.geo(rbox(0.22, 0.09, 0.18, 0.01), colorMat(3955272, "satin"), { p: [tillP2[0], tillP2[1] + 0.045, tillP2[2]] });
        k.geo(rbox(0.16, 0.07, 0.03, 6e-3), "plastic.dark", { p: [tillP2[0], tillP2[1] + 0.12, tillP2[2] - 0.05], r: [-0.4, 0, 0] });
        k.spot("till", tillP2);
        k.spot("counter", [cc[0] - 0.15, 0.8, cc[2]]);
        ware(k, "cup", [cc[0] - 0.18, 0.8, cc[2] + 0.05], { glaze: GLAZES[1], gloss: true });
        k.spot("customer", [cc[0], 0, cc[2] + 0.65], PI);
        k.spotList("queue", [[cc[0] + 0.25, 0, cc[2] + 1.15], [cc[0] + 0.45, 0, cc[2] + 1.6], [cc[0] + 0.65, 0, cc[2] + 2.05]]);
        k.spot("door", [cc[0] + 0.7, 0, cc[2] + 1]);
        k.spot("ui", [-0.8, 1.4, 0.4]);
        k.hemi(16773600, 8021072, 1);
        k.sun(16773340, 1.6, [0.4, 1, 0.5], { span: 3 });
        return;
      }
      const wedge = wedgingTable(k, [-2.35, 0, back + 0.42], 0);
      k.spot("wedging", wedge);
      const rackPts = dryingRack(k, [2.3, 0, back + 0.04], 0, 1.5);
      k.spotList("dryingRack", rackPts);
      k.solid([1.5, 1.95, 0.45], [2.3, 0.98, back + 0.25]);
      k.spot("ui", [-2.35, 1.75, back + 0.35]);
      k.geo(rbox(1.2, 0.06, 0.03, 5e-3), "wood.dark", { p: [-2.35, 1.35, back + 0.02] });
      for (let i = 0; i < 6; i++) {
        const x = -2.85 + i * 0.2;
        k.geo(new CylinderGeometry(4e-3, 4e-3, 0.06, 4), "metal.dark", { p: [x, 1.32, back + 0.05] });
        if (i % 2) k.geo(new TorusGeometry(0.045, 6e-3, 5, 12), "metal.steel", { p: [x, 1.24, back + 0.05] });
        else k.geo(rbox(0.08, 0.12, 6e-3, 0.01), "wood.light", { p: [x, 1.23, back + 0.05] });
      }
      const kz = -1.25;
      const brick = k.asset("kiln", { p: [lx + 0.75, 0, kz], ry: PI / 2 }, { variant: "brick", state: { heat: 0.75 } });
      brick?.updateMatrixWorld(true);
      const bdoor = brick && anchorPosition(brick, "door");
      const binside = brick && anchorPosition(brick, "inside");
      k.spot("brickKiln", bdoor ? [bdoor.x, bdoor.y, bdoor.z] : [lx + 1.5, 0.7, kz]);
      k.spot("kilnInside", binside ? [binside.x, binside.y, binside.z] : [lx + 0.75, 0.7, kz]);
      k.spot("kiln", [lx + 2, 0, kz], -PI / 2);
      k.lamp([lx + 1.7, 0.9, kz], 16747066, 4, 4.5, 1.6);
      k.solid([1.5, 1.6, 1.1], [lx + 0.75, 0.8, kz]);
      const cart = [lx + 0.4, 0, 0.75];
      k.geo(rbox(0.5, 0.03, 0.5, 4e-3), "metal.dark", { p: [cart[0], 0.15, cart[2]] });
      k.geo(rbox(0.5, 0.03, 0.5, 4e-3), "metal.dark", { p: [cart[0], 0.75, cart[2]] });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.geo(new CylinderGeometry(0.012, 0.012, 0.78, 6), "metal.dark", { p: [cart[0] + sx * 0.23, 0.42, cart[2] + sz * 0.23] });
      for (let i = 0; i < 6; i++) k.geo(rbox(0.44, 0.018, 0.44, 4e-3), KILN_SHELF, { p: [cart[0], 0.18 + i * 0.022, cart[2]] });
      for (let i = 0; i < 8; i++) k.geo(new CylinderGeometry(0.025, 0.025, 0.12, 8), KILN_POST, { p: [cart[0] - 0.15 + i % 4 * 0.1, 0.83, cart[2] - 0.08 + Math.floor(i / 4) * 0.16] });
      const gz = 1.9;
      const glazePts = glazeRack(k, [lx + 0.03, 0, gz + 0.1], PI / 2, 1.15);
      k.spotList("glazeShelf", glazePts);
      k.solid([0.4, 1.6, 1.15], [lx + 0.22, 0.8, gz + 0.1]);
      const gt = k.asset("table", { p: [lx + 1.15, 0, gz], ry: 0 }, { variant: "square" });
      gt?.updateMatrixWorld(true);
      const gtop = gt && anchorPosition(gt, "top");
      const gy = gtop ? gtop.y : 0.75;
      k.spot("glaze", [lx + 1.15, gy, gz]);
      for (let i = 0; i < 3; i++) pail(k, [lx + 0.85 + i % 2 * 0.36, 0, gz + 0.72 + Math.floor(i / 2) * 0.36], TUB, GLAZES[i], { ry: i });
      brushPot(k, [lx + 1.42, gy, gz + 0.05]);
      ware(k, "bowl", [lx + 1, gy, gz - 0.1], { s: 1.8, glaze: 15327176 });
      k.geo(paint(new CylinderGeometry(0.135, 0.135, 4e-3, 16), () => new Color(GLAZES[0])), "vc.gloss", { p: [lx + 1, gy + 0.1, gz - 0.1] });
      ware(k, "bowl", [lx + 1.32, gy, gz - 0.15]);
      glazeTub(k, [lx + 1.3, gy, gz + 0.2], GLAZES[0], 1.2, true);
      ware(k, "vase", [lx + 1.05, gy, gz + 0.22]);
      const sc = sculptStand(k, [1.75, 0, -1.25], -0.6);
      k.spot("sculpt", sc);
      const disp = [];
      [-0.95, 0.1].forEach((z, si) => {
        const ys = displayShelf(k, rx, z, 0.95, si);
        for (let j = 0; j < 4; j++) {
          const q = { x: rx - 0.17, y: ys[j], z };
          disp.push([q.x, q.y, q.z]);
          const kinds = j === 0 ? ["jar", "vase", "bottle"] : j === 3 ? ["vase", "bottle", "jar"] : ["bowl", "cup", "plate"];
          const n = j === 0 || j === 3 ? 3 : 5;
          for (let m = 0; m < n; m++) {
            const kind = kinds[(m + si) % kinds.length];
            const wz = q.z - 0.34 + m * 0.68 / (n - 1);
            ware(k, kind, [q.x + k.range(-0.03, 0.03), q.y, wz], { glaze: GLAZES[(m * 3 + j + si * 5) % GLAZES.length], ry: k.rnd() * 6, gloss: true, s: kind === "plate" ? 0.8 : 1 });
            if (m % 2 === 0 || n === 3) priceTag(k, [rx - 0.33, q.y + 0.01, wz], -1, 0);
          }
        }
      });
      k.spotList("display", disp.length ? disp : [[rx - 0.3, 1, -1]]);
      k.solid([0.4, 1.8, 2.1], [rx - 0.2, 0.9, -0.42]);
      k.geo(rbox(0.04, 0.3, 1.9, 0.01), TERRACOTTA_BAND, { p: [rx - 0.03, 2.2, -0.42] });
      for (let i = 0; i < 4; i++) k.geo(new BoxGeometry(6e-3, 0.12, 0.16), CHALK_INK, { p: [rx - 0.055, 2.2, -0.75 + i * 0.22] });
      const clayTop = clayPallet(k, [1.25, 0, 0.05], 0.15);
      k.spot("clay", clayTop);
      const cz = 1.15;
      const cX = 2.55;
      const counter = k.asset("shopCounter", { p: [cX, 0, cz], ry: 0 }, { variant: "short" });
      counter?.updateMatrixWorld(true);
      const ctop = counter && anchorPosition(counter, "top");
      const cy = ctop ? ctop.y : 0.95;
      k.spot("counter", [cX, cy, cz]);
      const reg = counter && anchorPosition(counter, "register");
      const tillP = reg ? [reg.x, reg.y, reg.z] : [cX + 0.35, cy, cz];
      k.asset("cashRegister", { p: tillP, ry: PI }, { variant: "retro" });
      k.spot("till", tillP);
      k.asset("paperBag", { p: [cX - 0.4, cy, cz + 0.05], ry: 0.3 }, { variant: "handles" });
      ware(k, "vase", [cX - 0.05, cy, cz + 0.1], { glaze: GLAZES[2] });
      ware(k, "cup", [cX + 0.05, cy, cz - 0.15], { glaze: GLAZES[1] });
      k.solid([1.24, 0.95, 0.66], [cX, 0.48, cz]);
      k.spot("customer", [cX, 0, cz + 0.85], PI);
      const doorX = 1.1;
      k.asset("door", { p: [doorX, 0, front - 0.02], ry: PI }, { variant: "wood" });
      k.spot("door", [doorX, 0, front - 0.4]);
      k.spotList("queue", [[cX - 0.6, 0, cz + 1.45], [doorX + 0.4, 0, front - 0.95], [doorX, 0, front - 0.5]]);
      k.asset("displayTable", { p: [0.2, 0, 2.1], ry: 0.2 }, { variant: "riser" });
      ware(k, "vase", [-0.05, 0.62, 2.05], { glaze: GLAZES[6], s: 1.3 });
      ware(k, "jar", [0.4, 0.45, 2.15], { glaze: GLAZES[5] });
      ware(k, "bowl", [0.65, 0.25, 2.25], { glaze: GLAZES[4] });
      k.geo(rbox(0.05, 0.75, 1, 0.01), "wood.mid", { p: [rx - 0.03, 1.65, cz + 0.2] });
      k.geo(new BoxGeometry(0.02, 0.65, 0.9), CHALK, { p: [rx - 0.06, 1.65, cz + 0.2] });
      k.geo(new BoxGeometry(4e-3, 0.05, 0.5), CHALK_INK, { p: [rx - 0.072, 1.88, cz + 0.2] });
      for (let i = 0; i < 5; i++) {
        k.geo(new BoxGeometry(4e-3, 0.022, 0.42 - i % 2 * 0.1), CHALK_INK, { p: [rx - 0.072, 1.76 - i * 0.09, cz + 0.06 + i % 2 * 0.05] });
        k.geo(new BoxGeometry(4e-3, 0.022, 0.1), CHALK_INK, { p: [rx - 0.072, 1.76 - i * 0.09, cz + 0.52] });
      }
      k.asset("housePlant", { p: [rx - 0.4, 0, front - 0.4] }, { variant: "snake" });
      k.geo(new CylinderGeometry(0.17, 0.17, 0.04, 24).rotateX(PI / 2), "wood.mid", { p: [1.6, 2.45, back + 0.05] });
      k.geo(new CylinderGeometry(0.15, 0.15, 0.01, 24).rotateX(PI / 2), "paint.white", { p: [1.6, 2.45, back + 0.07] });
      k.geo(new BoxGeometry(0.012, 0.1, 6e-3), "paint.dark", { p: [1.6 + 0.035, 2.45 + 0.035, back + 0.078], r: [0, 0, -0.8] });
      k.geo(new BoxGeometry(0.01, 0.13, 6e-3), "paint.dark", { p: [1.6 - 0.03, 2.45 + 0.055, back + 0.08], r: [0, 0, 0.5] });
      const tz = 0.75;
      k.geo(rbox(0.03, 0.55, 0.95, 6e-3), "wood.dark", { p: [lx + 0.045, 1.55, tz] });
      for (let r = 0; r < 5; r++) {
        for (let c = 0; c < 9; c++) {
          const tc = new Color(GLAZES[(r * 3 + c * 5) % GLAZES.length]).multiplyScalar(0.8 + (r + c) % 3 * 0.12);
          k.geo(paint(rbox(0.012, 0.075, 0.075, 4e-3), () => tc), "vc.satin", { p: [lx + 0.066, 1.36 + r * 0.095, tz - 0.38 + c * 0.095] });
        }
      }
      pendant(k, 0, wheelZ + 0.15, H, 1, true);
      pendant(k, -2.35, back + 0.45, H, 1.15, false);
      pendant(k, cX, cz, H, 1, false);
      pendant(k, 1.75, -1.25, H, 1.1, false);
      k.env({ sky: 16773340, horizon: 15917768, ground: 6969932, background: 2761244, fog: null, ibl: 0.5 });
      k.hemi(16773858, 6968388, 0.6);
      k.sun(16773336, 1.5, [0.2, 0.8, -0.9], { span: 6 });
      k.lamp([cX, 2, cz], 16766624, 3, 5, 1.6);
    }
  }
};
export {
  potteryStudio
};
