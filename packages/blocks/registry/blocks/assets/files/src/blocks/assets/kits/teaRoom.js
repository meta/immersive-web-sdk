/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BoxGeometry, CircleGeometry, CylinderGeometry, PlaneGeometry, TorusGeometry } from "@iwsdk/core";
import { anchorPosition } from "../asset.js";
import { lathe, merge, rbox, rod } from "../core.js";
import { ellipsoid } from "../geo.js";
import { tileFloor } from "../kit-ctx.js";
import { colorMat } from "../look.js";
const TATAMI = [13484170, 13023101, 13878930, 12760186];
const RUSH_GROUT = 10654300;
const HERI = 1977124;
const PLASTER = 13217156;
const CEILING = 13481098;
function tatamiGeo(cx, cz, alongX, seed) {
  const L = 1.82;
  const S = 0.91;
  const g = alongX ? tileFloor(L - 8e-3, S - 8e-3, { tile: [L, 0.03], colors: TATAMI, grout: RUSH_GROUT, gap: 2e-3, seed, h: 0.03 }) : tileFloor(S - 8e-3, L - 8e-3, { tile: [0.03, L], colors: TATAMI, grout: RUSH_GROUT, gap: 2e-3, seed, h: 0.03 });
  g.translate(cx, 0, cz);
  return g;
}
function wallFrame(c, ry) {
  const [x, y0, z] = c;
  const cs = Math.cos(ry);
  const sn = Math.sin(ry);
  return (u, v, n) => [x + u * cs + n * sn, y0 + v, z - u * sn + n * cs];
}
function shoji(k, c, w, h, ry, paper, kick = true) {
  const at = wallFrame(c, ry);
  k.bgGeo(new BoxGeometry(w, h, 0.012), paper, { p: at(0, h / 2, 0), r: [0, ry, 0] });
  const cols = Math.max(2, Math.round(w / 0.24));
  const rows = Math.max(3, Math.round(h / 0.27));
  for (let i = 0; i <= cols; i++) k.geo(new BoxGeometry(i % cols ? 0.014 : 0.04, h, 0.026), "wood.light", { p: at(-w / 2 + w / cols * i, h / 2, 0.014), r: [0, ry, 0] });
  for (let j = 0; j <= rows; j++) k.geo(new BoxGeometry(w, j % rows ? 0.014 : 0.05, 0.026), "wood.light", { p: at(0, h / rows * j, 0.014), r: [0, ry, 0] });
  if (kick) k.geo(new BoxGeometry(w - 0.04, 0.22, 0.02), "wood.mid", { p: at(0, 0.13, 0.012), r: [0, ry, 0] });
}
function fusuma(k, c, w, h, ry, pull, wash) {
  const at = wallFrame(c, ry);
  const cream = colorMat(15655620, "matte");
  k.bgGeo(new BoxGeometry(w, h, 0.02), cream, { p: at(0, h / 2, 0), r: [0, ry, 0] });
  k.geo(new BoxGeometry(0.03, h, 0.03), "lacquer.black", { p: at(-w / 2 + 0.015, h / 2, 0.012), r: [0, ry, 0] });
  k.geo(new BoxGeometry(0.03, h, 0.03), "lacquer.black", { p: at(w / 2 - 0.015, h / 2, 0.012), r: [0, ry, 0] });
  k.geo(new BoxGeometry(w, 0.03, 0.03), "lacquer.black", { p: at(0, h - 0.015, 0.012), r: [0, ry, 0] });
  k.geo(new BoxGeometry(w, 0.03, 0.03), "lacquer.black", { p: at(0, 0.015, 0.012), r: [0, ry, 0] });
  k.geo(new CylinderGeometry(0.032, 0.032, 0.012, 14), "metal.brass", { p: at(pull * (w / 2 - 0.09), 0.85, 0.012), r: [Math.PI / 2, 0, 0] });
  if (wash) {
    const hills = [[-0.15, 1.15, 0.5, 12172723], [0.2, 1.05, 0.42, 10726047], [0, 0.92, 0.32, 8818566]];
    hills.forEach(([u, v, s, col], i) => {
      k.geo(new BoxGeometry(s, s, 4e-3), colorMat(col, "matte"), { p: at(u * w, v - s * 0.2, 0.012 + i * 2e-3), r: [0, ry, Math.PI / 4] });
    });
    k.geo(new BoxGeometry(w - 0.06, 0.62, 6e-3), cream, { p: at(0, 0.36 + 0.31 - 0.05, 0.02), r: [0, ry, 0] });
  }
}
const ICHIGO_ICHIE = [
  // 一
  [[-0.44, 0.02, 0.44, 0.06, 1.2]],
  // 期: 其 on the left, 月 on the right
  [
    [-0.36, 0.42, -0.36, -0.12, 0.9],
    [-0.12, 0.42, -0.12, -0.12, 0.9],
    [-0.48, 0.28, -0.02, 0.31, 0.9],
    [-0.36, 0.11, -0.12, 0.12, 0.7],
    [-0.36, -0.02, -0.12, -0.01, 0.7],
    [-0.5, -0.17, 0, -0.13, 1],
    [-0.32, -0.27, -0.45, -0.43, 0.9],
    [-0.16, -0.27, -0.04, -0.42, 0.9],
    [0.13, 0.42, 0.13, -0.12, 0.9],
    [0.13, -0.12, 0.03, -0.46, 0.8],
    [0.13, 0.42, 0.45, 0.42, 0.8],
    [0.45, 0.42, 0.45, -0.42, 0.95],
    [0.45, -0.42, 0.36, -0.34, 0.8],
    [0.13, 0.15, 0.45, 0.15, 0.7],
    [0.13, -0.08, 0.45, -0.08, 0.7]
  ],
  // 一
  [[-0.44, 0, 0.44, 0.05, 1.2]],
  // 会
  [
    [0, 0.5, -0.47, 0.1, 1],
    [0, 0.5, 0.47, 0.1, 1.1],
    [-0.2, 0.2, 0.2, 0.21, 0.8],
    [-0.42, 0.01, 0.42, 0.03, 1],
    [0.02, 0, -0.3, -0.38, 0.95],
    [-0.34, -0.38, 0.32, -0.32, 1],
    [0.12, -0.13, 0.32, -0.3, 0.9]
  ]
];
function scroll(k, x, yTop, z, s = 1) {
  const W = 0.46 * s;
  const H = 1.24 * s;
  const y = yTop - H / 2;
  k.geo(new BoxGeometry(W, H, 8e-3), colorMat(5991247, "cloth"), { p: [x, y, z] });
  k.geo(new BoxGeometry(W - 0.08 * s, H * 0.62, 6e-3), colorMat(15853776, "matte"), { p: [x, y + 0.02 * s, z + 6e-3] });
  k.geo(new BoxGeometry(W, 0.03 * s, 6e-3), colorMat(10124092, "satin"), { p: [x, y + H * 0.33, z + 7e-3] });
  k.geo(new BoxGeometry(W, 0.03 * s, 6e-3), colorMat(10124092, "satin"), { p: [x, y - H * 0.29, z + 7e-3] });
  const ink = colorMat(1380878, "matte");
  const cell = 0.12 * s;
  const step = 0.142 * s;
  const sw = 0.017 * s;
  const zi = z + 95e-4;
  ICHIGO_ICHIE.forEach((strokes, ci) => {
    const cy = y + 0.02 * s + 0.21 * s - ci * step;
    for (const [u0, v0, u1, v1, wk] of strokes) {
      const a = [x + u0 * cell, cy + v0 * cell, zi];
      const b = [x + u1 * cell, cy + v1 * cell, zi];
      k.geo(rod(a, b, sw * wk * 0.55, sw * wk * 0.32, 6).scale(1, 1, 0.12).translate(0, 0, zi * 0.88), ink);
      k.geo(new CircleGeometry(sw * wk * 0.6, 8), ink, { p: [a[0], a[1], zi + 6e-4] });
    }
  });
  k.geo(new BoxGeometry(0.024 * s, 0.024 * s, 3e-3), "lacquer.red", { p: [x + 0.07 * s, y - 0.25 * s, z + 0.01] });
  k.geo(new BoxGeometry(0.018 * s, 0.018 * s, 3e-3), "lacquer.red", { p: [x + 0.07 * s, y - 0.285 * s, z + 0.01] });
  k.geo(new CylinderGeometry(0.012 * s, 0.012 * s, W + 0.06 * s, 8), "wood.dark", { p: [x, y - H / 2, z + 0.01], r: [0, 0, Math.PI / 2] });
  k.geo(new BoxGeometry(W, 0.015, 0.015), "wood.dark", { p: [x, yTop, z + 5e-3] });
  k.geo(new CylinderGeometry(2e-3, 2e-3, 0.3 * s, 4), "lacquer.black", { p: [x, yTop + 0.15 * s, z + 5e-3] });
}
function stoneLantern(k, x, y, z, s, glow, st) {
  const p = (dy) => [x, y + dy * s, z];
  k.geo(new CylinderGeometry(0.28 * s, 0.32 * s, 0.12 * s, 6), st, { p: p(0.06) });
  k.geo(new CylinderGeometry(0.09 * s, 0.11 * s, 0.6 * s, 8), st, { p: p(0.42) });
  k.geo(new CylinderGeometry(0.24 * s, 0.14 * s, 0.1 * s, 6), st, { p: p(0.77) });
  k.geo(new BoxGeometry(0.3 * s, 0.26 * s, 0.3 * s), st, { p: p(0.95) });
  k.geo(new BoxGeometry(0.16 * s, 0.14 * s, 0.32 * s), glow, { p: p(0.96) });
  k.geo(new BoxGeometry(0.32 * s, 0.14 * s, 0.16 * s), glow, { p: p(0.96) });
  k.geo(new CylinderGeometry(0.08 * s, 0.42 * s, 0.2 * s, 6), st, { p: p(1.18) });
  k.geo(ellipsoid(0.07 * s, 0.09 * s, 0.07 * s, 8, 6), st, { p: p(1.33) });
}
function zabuton(k, x, z, ry, look, trim) {
  const r = [0, ry, 0];
  k.geo(rbox(0.55, 0.075, 0.59, 0.035), look, { p: [x, 0.0375, z], r });
  k.geo(ellipsoid(0.25, 0.022, 0.27, 16, 6), look, { p: [x, 0.07, z], r });
  k.geo(rbox(0.562, 0.012, 0.602, 6e-3), trim, { p: [x, 0.04, z], r });
  k.geo(new BoxGeometry(0.07, 6e-3, 0.012), trim, { p: [x, 0.093, z], r: [0, ry + Math.PI / 4, 0] });
  k.geo(new BoxGeometry(0.07, 6e-3, 0.012), trim, { p: [x, 0.093, z], r: [0, ry - Math.PI / 4, 0] });
}
function vessel(k, p, prof, look, seg = 20) {
  k.geo(lathe(prof, seg), look, { p });
}
const teaRoom = {
  teaRoom: {
    desc: "Japanese tea room (chashitsu): woven tatami with dark heri borders, low tea table with a tray of chawan, chasen, chashaku and natsume, sunken hearth with a steaming tetsubin kettle, glowing shoji wall slid open onto a moss garden with a stone lantern and cherry trees, tokonoma alcove with hanging scroll and ikebana, fusuma doors, kneeling guests in seiza on zabuton, paper andon lanterns",
    tags: ["tea", "tea ceremony", "matcha", "japanese", "chashitsu", "tatami", "shoji", "zen", "kimono", "ryokan", "calm", "indoor"],
    theme: "cozyWood",
    size: [5.46, 4.55],
    spots: {
      player: "host place behind the low tea table (standing, facing the guest)",
      work: "tea table top centre (0.38 m): prepare matcha here",
      customer: "main guest kneeling in seiza across the table (faces the host)",
      queue: "further guest places on zabuton along the fusuma side (kneeling points, the first is occupied)",
      ui: "eye-height space in front of the fusuma wall, right of the table",
      tray: "tea utensil tray on the table (bowl, whisk, scoop, caddy)",
      bowl: "tea bowl (chawan) on the tray",
      bowlSpot: "mat point in front of the main guest knees where the bowl is offered",
      hearth: "sunken hearth (ro) centre, coal bed level",
      kettle: "tetsubin kettle spout point over the hearth",
      water: "fresh-water jar (mizusashi) beside the hearth, rim",
      tokonoma: "tokonoma alcove dais top (place ikebana / incense)",
      scroll: "hanging scroll centre in the tokonoma",
      garden: "garden view through the open shoji (ground level outside)",
      door: "entrance (sadoguchi) in the fusuma wall"
    },
    build(k) {
      const { w, d } = k;
      const H = 2.45;
      const back = -d / 2;
      const front = d / 2;
      const left = -w / 2;
      const right = w / 2;
      const paper = colorMat(16773590, "glow");
      const lampGlow = colorMat(16765066, "glow");
      const ember = colorMat(16738858, "glow");
      const cushionA = colorMat(8007736, "cloth");
      const cushionB = colorMat(5926806, "cloth");
      const trimA = colorMat(10124092, "satin");
      const trimB = colorMat(15655620, "matte");
      const bamboo = colorMat(11115100, "satin");
      const ash = colorMat(10130570, "matte");
      const ashDeep = colorMat(1709844, "matte");
      const lacquerWood = colorMat(4072216, "lacquer");
      const SEAT = 0.05;
      const tableZ = k.mr ? 0 : -0.15;
      const table = k.asset("table", { p: [0, 0, tableZ] }, { variant: "tea", slots: { top: lacquerWood, frame: lacquerWood, accent: lacquerWood } });
      table?.updateMatrixWorld(true);
      const tt = table && anchorPosition(table, "top");
      const topY = tt ? tt.y : 0.38;
      k.spot("work", [0, topY, tableZ]);
      const tray = k.asset("plate", { p: [0.08, topY, tableZ + 0.02], ry: 0.04 }, { variant: "tray" });
      tray?.updateMatrixWorld(true);
      const trT = tray && anchorPosition(tray, "top");
      const trayY = trT ? trT.y : topY + 0.02;
      k.spot("tray", [0.08, trayY, tableZ + 0.02]);
      k.asset("teaBowl", { p: [0, trayY, tableZ + 0.04], ry: 0.4 }, { variant: "raku", state: { fill: 0.7, whisked: true } });
      k.spot("bowl", [0, trayY + 0.04, tableZ + 0.04]);
      k.asset("chasen", { p: [0.2, trayY, tableZ + 0.08] });
      k.asset("natsume", { p: [0.2, trayY, tableZ - 0.07] }, { variant: "black" });
      k.asset("chashaku", { p: [0.02, trayY + 6e-3, tableZ - 0.08], rx: -Math.PI / 2, ry: Math.PI / 2 - 0.15 });
      k.geo(rbox(0.1, 0.012, 0.09, 4e-3), colorMat(11680314, "cloth"), { p: [-0.32, topY + 6e-3, tableZ + 0.06], r: [0, 0.2, 0] });
      const guestZ = tableZ - 0.3 - 0.46;
      k.asset("kneelingGuest", { p: [0, SEAT, guestZ], ry: 0 }, { variant: "kimono", seed: k.seed + 1, state: { pose: "seiza", expression: "happy" } });
      zabuton(k, 0, guestZ - 0.05, 0, cushionA, trimA);
      k.spot("customer", [0, 0, guestZ], 0);
      k.spot("bowlSpot", [0, 5e-3, guestZ + 0.56]);
      {
        const kx = 0.62;
        const kz = guestZ + 0.24;
        k.geo(rbox(0.15, 0.014, 0.15, 0.01), "lacquer.black", { p: [kx, 7e-3, kz], r: [0, 0.15, 0] });
        k.geo(ellipsoid(0.03, 0.02, 0.03, 10, 6), colorMat(15910607, "satin"), { p: [kx - 0.02, 0.03, kz + 0.01] });
        k.geo(ellipsoid(0.028, 0.019, 0.028, 10, 6), colorMat(15910607, "satin"), { p: [kx + 0.035, 0.03, kz - 0.02] });
        k.geo(new CylinderGeometry(2e-3, 2e-3, 0.13, 4), bamboo, { p: [kx, 0.018, kz + 0.05], r: [0, 0, Math.PI / 2] });
      }
      const hx = k.mr ? -0.72 : -0.95;
      const hz = k.mr ? 0.3 : 0.45;
      const R = 0.21;
      for (const [sx, sz, sw, sd] of [[0, -R, 2 * R + 0.08, 0.04], [0, R, 2 * R + 0.08, 0.04], [-R, 0, 0.04, 2 * R], [R, 0, 0.04, 2 * R]]) {
        k.geo(new BoxGeometry(sw, 0.012, sd), "lacquer.black", { p: [hx + sx, 0, hz + sz] });
      }
      k.geo(new BoxGeometry(2 * R - 0.04, 4e-3, 2 * R - 0.04), ashDeep, { p: [hx, 0, hz] });
      k.geo(new BoxGeometry(2 * R - 0.11, 4e-3, 2 * R - 0.11), ash, { p: [hx, 12e-4, hz] });
      for (let i = 0; i < 5; i++) {
        const a = i / 5 * Math.PI * 2;
        k.geo(new CylinderGeometry(0.02, 0.02, 0.08, 6), i % 2 ? ember : colorMat(1709844, "matte"), { p: [hx + Math.cos(a) * 0.05, 8e-3, hz + Math.sin(a) * 0.05], r: [Math.PI / 2, 0, a] });
      }
      k.geo(new TorusGeometry(0.11, 8e-3, 5, 16), "metal.iron", { p: [hx, 0.06, hz], r: [Math.PI / 2, 0, 0] });
      for (let i = 0; i < 3; i++) {
        const a = i / 3 * Math.PI * 2 + 0.5;
        k.geo(new BoxGeometry(0.012, 0.06, 0.012), "metal.iron", { p: [hx + Math.cos(a) * 0.11, 0.03, hz + Math.sin(a) * 0.11] });
      }
      const kettle = k.asset("kettle", { p: [hx, 0.065, hz], ry: Math.PI / 2 + 0.3 }, { variant: "tetsubin", state: { steam: true } });
      kettle?.updateMatrixWorld(true);
      const sp = kettle && anchorPosition(kettle, "spout");
      k.spot("hearth", [hx, 0, hz]);
      k.spot("kettle", sp ? [sp.x, sp.y, sp.z] : [hx, 0.3, hz]);
      const wx = hx + 0.05;
      const wz = hz - 0.52;
      vessel(k, [wx, 0, wz], [[0, 0], [0.07, 0], [0.078, 0.01], [0.092, 0.06], [0.094, 0.13], [0.086, 0.175], [0.08, 0.18], [0, 0.18]], "ceramic.celadon", 22);
      vessel(k, [wx, 0.178, wz], [[0, 0.016], [0.06, 0.014], [0.084, 6e-3], [0.084, 0], [0, 0]], "lacquer.black", 22);
      k.geo(ellipsoid(0.014, 0.01, 0.014, 8, 5), "lacquer.black", { p: [wx, 0.198, wz] });
      k.spot("water", [wx, 0.18, wz]);
      const ksx = k.mr ? -0.44 : -0.46;
      const ksz = k.mr ? 0.78 : 0.86;
      vessel(k, [ksx, 0, ksz], [[0, 0], [0.05, 0], [0.058, 8e-3], [0.072, 0.05], [0.074, 0.085], [0.066, 0.088], [0.062, 0.02], [0, 0.02]], "metal.brass", 20);
      const ftx = ksx + 0.02;
      const ftz = ksz - 0.24;
      k.geo(new CylinderGeometry(0.024, 0.024, 0.055, 12), bamboo, { p: [ftx, 0.0275, ftz] });
      k.geo(new CylinderGeometry(0.02, 0.02, 4e-3, 12), bamboo, { p: [ftx, 0.0555, ftz] });
      k.geo(new CylinderGeometry(0.03, 0.028, 0.045, 12, 1, true), bamboo, { p: [ftx, 0.075, ftz] });
      k.geo(new CylinderGeometry(0.028, 0.028, 4e-3, 12), bamboo, { p: [ftx, 0.054, ftz] });
      k.geo(rod([ftx - 0.03, 0.07, ftz], [ftx - 0.26, 8e-3, ftz - 0.03], 6e-3, 5e-3, 6), bamboo);
      if (k.mr) {
        zabuton(k, 0, 0.75, 0, cushionB, trimB);
        k.spot("player", [0, 0, 0.8], Math.PI);
        const mq = [[0.95, 0, -0.35], [1, 0, 0.35]];
        k.spotList("queue", mq);
        k.spot("ui", [0.85, 1.35, 0]);
        const tkx = 0.62;
        const tkz = -0.85;
        k.geo(rbox(0.5, 0.04, 0.3, 8e-3), lacquerWood, { p: [tkx, 0.02, tkz] });
        k.asset("vase", { p: [tkx + 0.14, 0.04, tkz + 0.02], s: 0.7 }, { variant: "bud", state: { flowers: true } });
        k.spot("tokonoma", [tkx, 0.04, tkz]);
        const stTop = 1.42;
        for (const sx of [-1, 1]) {
          k.geo(new BoxGeometry(0.03, stTop + 0.04, 0.03), lacquerWood, { p: [tkx - 0.08 + sx * 0.25, (stTop + 0.04) / 2, tkz - 0.1] });
          k.geo(new BoxGeometry(0.04, 0.03, 0.3), lacquerWood, { p: [tkx - 0.08 + sx * 0.25, 0.015, tkz - 0.1] });
        }
        k.geo(new BoxGeometry(0.56, 0.03, 0.03), lacquerWood, { p: [tkx - 0.08, stTop + 0.04, tkz - 0.1] });
        scroll(k, tkx - 0.08, stTop - 0.02, tkz - 0.08, 0.78);
        k.spot("scroll", [tkx - 0.08, stTop - 0.02 - 0.62 * 0.78 + 0.02, tkz - 0.06]);
        k.spot("garden", [-1.2, 0, -1]);
        k.spot("door", [1.2, 0, 0.6]);
        k.hemi(16774112, 8021064, 1);
        k.sun(16773336, 1.5, [-0.5, 1, 0.4], { span: 2.5 });
        k.lamp([hx, 0.35, hz], 16747072, 0.8, 1.5);
        return;
      }
      const U = 0.91;
      const gx = (i) => left + i * U;
      const gz = (j) => back + j * U;
      const mats = [];
      for (let i = 0; i < 6; i += 2) mats.push([gx(i + 1), gz(0.5), true]);
      for (const i of [0, 1]) mats.push([gx(i + 0.5), gz(2), false]);
      for (const j of [1, 2]) for (const i of [2, 4]) mats.push([gx(i + 1), gz(j + 0.5), true]);
      for (const j of [3, 4]) mats.push([gx(1), gz(j + 0.5), true]);
      for (const i of [2, 3, 4, 5]) mats.push([gx(i + 0.5), gz(4), false]);
      const tatami = merge(mats.map(([x, z, ax], i) => tatamiGeo(x, z, ax, k.seed + i * 7)), true);
      k.flatGround("vc.matte", w, d, tatami);
      const heri = colorMat(HERI, "cloth");
      for (const [x, z, ax] of mats) {
        for (const s of [-1, 1]) {
          if (ax) k.geo(new BoxGeometry(1.8, 4e-3, 0.035), heri, { p: [x, 1e-3, z + s * (U / 2 - 0.022)] });
          else k.geo(new BoxGeometry(0.035, 4e-3, 1.8), heri, { p: [x + s * (U / 2 - 0.022), 1e-3, z] });
        }
      }
      const T = 0.12;
      const plaster = colorMat(PLASTER, "matte");
      const wallBox = (size, p) => k.bgGeo(new BoxGeometry(size[0], size[1], size[2]), plaster, { p });
      const kamoi = 1.8;
      wallBox([w + 2 * T, H, T], [0, H / 2, back - T / 2]);
      wallBox([w + 2 * T, H, T], [0, H / 2, front + T / 2]);
      wallBox([T, H - kamoi, d], [right + T / 2, (H + kamoi) / 2, 0]);
      wallBox([T, H - kamoi, d], [left - T / 2, (H + kamoi) / 2, 0]);
      k.solid([w + 2 * T, H, T], [0, H / 2, back - T / 2]);
      k.solid([w + 2 * T, H, T], [0, H / 2, front + T / 2]);
      k.solid([T, H, d], [right + T / 2, H / 2, 0]);
      k.solid([T, H, d], [left - T / 2, H / 2, 0]);
      k.ceiling(H);
      k.bgGeo(new BoxGeometry(w + 2 * T, 0.04, d + 2 * T), colorMat(CEILING, "matte"), { p: [0, H + 0.02, 0] });
      for (let x = left + 0.45; x < right; x += 0.45) k.bgGeo(new BoxGeometry(0.025, 0.03, d), "wood.mid", { p: [x, H - 0.017, 0] });
      k.bgGeo(new BoxGeometry(w, 0.05, 0.05), "wood.mid", { p: [0, H - 0.025, 0] });
      const post = (x, z) => k.geo(rbox(0.11, H, 0.11, 8e-3), "wood.mid", { p: [x, H / 2, z] });
      for (const [x, z] of [[left + 0.05, back + 0.05], [right - 0.05, back + 0.05], [left + 0.05, front - 0.05], [right - 0.05, front - 0.05], [0.6, back + 0.05], [-0.2, front - 0.05]]) post(x, z);
      for (const [size, p] of [
        [[w, 0.09, 0.06], [0, kamoi + 0.045, back + 0.03]],
        [[w, 0.09, 0.06], [0, kamoi + 0.045, front - 0.03]],
        [[0.06, 0.09, d], [left + 0.03, kamoi + 0.045, 0]],
        [[0.06, 0.09, d], [right - 0.03, kamoi + 0.045, 0]],
        [[w, 0.04, 0.03], [0, 0.02, back + 0.015]],
        [[w, 0.04, 0.03], [0, 0.02, front - 0.015]]
      ]) k.geo(new BoxGeometry(size[0], size[1], size[2]), "wood.mid", { p });
      k.geo(new BoxGeometry(0.1, 0.012, d), "wood.light", { p: [left + 0.05, 6e-3, 0] });
      k.geo(new BoxGeometry(0.1, 0.012, d), "wood.light", { p: [right - 0.05, 6e-3, 0] });
      const panelW = d / 6;
      for (let i = 0; i < 6; i++) {
        if (i === 2 || i === 3) continue;
        shoji(k, [right + 0.02 - i % 2 * 0.03, 0, back + panelW * (i + 0.5)], panelW, kamoi, -Math.PI / 2, paper);
      }
      shoji(k, [right + 0.06, 0, back + panelW * 1.5 - 0.05], panelW, kamoi, -Math.PI / 2, paper);
      shoji(k, [right + 0.06, 0, back + panelW * 4.5 + 0.05], panelW, kamoi, -Math.PI / 2, paper);
      const gapZ = back + panelW * 3;
      k.spot("garden", [right + 3.2, -0.46, gapZ]);
      const ex = right + T;
      const gX = (dx) => right + dx;
      for (let i = 0; i < 6; i++) k.geo(new BoxGeometry(0.15, 0.04, d + 1.2), i % 2 ? "wood.mid" : "wood.light", { p: [ex + 0.08 + i * 0.155, -0.02, 0] });
      for (const z of [back - 0.5, front + 0.5]) {
        k.geo(new BoxGeometry(0.1, 0.45, 0.1), "wood.dark", { p: [ex + 0.9, -0.24, z] });
        k.geo(new BoxGeometry(0.12, 2.65, 0.12), "wood.dark", { p: [ex + 0.9, 1.3, z] });
      }
      const roofTile = colorMat(4012600, "satin");
      k.bgGeo(new BoxGeometry(1.6, 0.06, d + 1.6), roofTile, { p: [ex + 0.55, 2.62, 0], r: [0, 0, -0.28] });
      k.bgGeo(new BoxGeometry(0.12, 0.12, d + 1.4), "wood.dark", { p: [ex + 0.9, 2.55, 0] });
      const stone = colorMat(8355188, "matte");
      k.bgGeo(new BoxGeometry(w + 0.4, 0.5, d + 0.4), stone, { p: [0, -0.27, 0] });
      k.bgGeo(new PlaneGeometry(40, 40).rotateX(-Math.PI / 2), colorMat(5596986, "matte"), { p: [0, -0.46, 0] });
      const gcx = gX(4.2);
      const gcz = gapZ - 1.4;
      k.bgGeo(new CircleGeometry(2.3, 24).rotateX(-Math.PI / 2), colorMat(14275264, "matte"), { p: [gcx, -0.455, gcz] });
      for (let r = 0.6; r < 2.3; r += 0.2) k.bgGeo(new TorusGeometry(r, 0.012, 3, 40).rotateX(Math.PI / 2), colorMat(12103836, "matte"), { p: [gcx, -0.452, gcz] });
      k.asset("rock", { p: [gcx, -0.48, gcz], s: 0.55, ry: 0.6 }, { variant: "boulder" });
      k.asset("rock", { p: [gcx - 0.8, -0.47, gcz - 0.7], s: 0.35, ry: 2 }, { variant: "boulder", seed: 5 });
      k.instances("rock", [[1.15, 0.2], [1.9, 0.5], [2.6, 0.95], [3.2, 1.5]].map(([dx, dz], i) => ({ p: [gX(dx), -0.46, gapZ + dz], ry: i, s: 0.8 })), { variant: "flat" });
      stoneLantern(k, gX(2.5), -0.46, gapZ - 0.55, 1.05, lampGlow, stone);
      k.geo(new CylinderGeometry(0.28, 0.32, 0.36, 9), stone, { p: [gX(1.55), -0.28, gapZ - 1.25] });
      k.geo(new CircleGeometry(0.2, 14).rotateX(-Math.PI / 2), "water.canal", { p: [gX(1.55), -0.095, gapZ - 1.25] });
      k.geo(new CylinderGeometry(0.03, 0.03, 0.9, 6), colorMat(9085530, "satin"), { p: [gX(1.55), 0, gapZ - 1.6], r: [1.2, 0, 0] });
      k.asset("tree", { p: [gX(5.4), -0.46, gapZ + 1.2], ry: 0.8, s: 1.05 }, { variant: "cherry" });
      k.asset("tree", { p: [gX(4.4), -0.46, gapZ - 4.2], ry: 2.1, s: 0.85 }, { variant: "cherry", seed: 9 });
      k.instances("bush", [[2, -2, 0.7], [1.5, -3.3, 0.6], [3.4, -0.4, 0.55], [6.4, -1.2, 0.9], [2.4, 3.8, 0.8], [5.8, 4.2, 1]].map(([dx, dz, s], i) => ({ p: [gX(dx), -0.46, gapZ + dz], ry: i * 1.3, s })), { variant: "green" });
      const fx = gX(7.6);
      for (let z = -6; z <= 6; z += 0.09) k.bgGeo(new CylinderGeometry(0.035, 0.035, 1.9, 6), bamboo, { p: [fx, 0.5, z] });
      for (const y of [0.2, 0.9, 1.3]) k.bgGeo(new CylinderGeometry(0.03, 0.03, 12, 6), "wood.dark", { p: [fx - 0.06, y, 0], r: [Math.PI / 2, 0, 0] });
      k.instances("tree", [-6, -3.5, -1, 1.5, 4, 6.5, -8.5, 8.5].map((z, i) => ({ p: [fx + 1.4 + i % 2 * 1.2, -0.46, z], ry: i, s: 0.9 + i % 3 * 0.15 })), { variant: "pine" });
      for (const zs of [-1, 1]) {
        k.bgGeo(new BoxGeometry(7.6, 1.9, 0.18), colorMat(14208436, "matte"), { p: [gX(T + 3.8), 0.5, zs * 6] });
        k.bgGeo(new BoxGeometry(7.8, 0.1, 0.4), roofTile, { p: [gX(T + 3.8), 1.48, zs * 6] });
      }
      k.sky(9418974, 15264991, 5596986, 120);
      const tkW = 1.82;
      const tkX = left + tkW / 2;
      const tkD = 0.72;
      const tkZ = back + tkD / 2;
      k.geo(new BoxGeometry(tkW, 0.12, tkD), "wood.light", { p: [tkX, 0.06, tkZ] });
      k.geo(new BoxGeometry(tkW, 0.13, 0.06), "lacquer.black", { p: [tkX, 0.065, back + tkD - 0.03] });
      k.bgGeo(new BoxGeometry(tkW, H, 0.02), colorMat(12558455, "matte"), { p: [tkX, H / 2, back + 0.012] });
      k.geo(new BoxGeometry(tkW, H - kamoi - 0.15, 0.05), plaster, { p: [tkX, (H + kamoi + 0.15) / 2, back + tkD - 0.025] });
      k.geo(new BoxGeometry(tkW, 0.05, 0.07), "wood.dark", { p: [tkX, kamoi + 0.13, back + tkD - 0.035] });
      k.geo(new CylinderGeometry(0.055, 0.065, H, 10), colorMat(9071176, "satin"), { p: [left + tkW, H / 2, back + tkD - 0.04] });
      k.bgGeo(new BoxGeometry(0.04, H, tkD), plaster, { p: [left + tkW + 0.02, H / 2, tkZ] });
      scroll(k, tkX, 1.9, back + 0.03);
      k.spot("scroll", [tkX, 1.3, back + 0.04]);
      k.asset("vase", { p: [tkX + 0.45, 0.12, tkZ + 0.08], s: 0.75 }, { variant: "bud", state: { flowers: true } });
      k.asset("bonsai", { p: [tkX - 0.5, 0.12, tkZ + 0.1], ry: 0.3, s: 0.8 });
      k.geo(new CylinderGeometry(0.05, 0.045, 0.06, 12), "metal.brass", { p: [tkX + 0.05, 0.15, tkZ + 0.18] });
      k.geo(new CylinderGeometry(2e-3, 2e-3, 0.12, 3), ember, { p: [tkX + 0.05, 0.24, tkZ + 0.18] });
      k.spot("tokonoma", [tkX, 0.12, tkZ + 0.1]);
      k.lamp([tkX, 1.75, tkZ + 0.5], 16767392, 1.6, 2.6, 2);
      const shX = 1.55;
      k.geo(rbox(1.1, 0.4, 0.38, 0.01), "wood.mid", { p: [shX, 0.2, back + 0.2] });
      k.geo(new BoxGeometry(0.52, 0.32, 0.01), 15326396, { p: [shX - 0.27, 0.21, back + 0.395] });
      k.geo(new BoxGeometry(0.52, 0.32, 0.01), 15326396, { p: [shX + 0.27, 0.21, back + 0.395] });
      k.geo(new BoxGeometry(0.6, 0.03, 0.3), "wood.dark", { p: [shX - 0.22, 1.02, back + 0.15] });
      k.geo(new BoxGeometry(0.6, 0.03, 0.3), "wood.dark", { p: [shX + 0.24, 1.24, back + 0.15] });
      k.geo(new BoxGeometry(0.02, 0.22, 0.03), "wood.dark", { p: [shX + 0.04, 1.13, back + 0.22] });
      k.geo(rbox(0.22, 0.08, 0.16, 0.01), "lacquer.red", { p: [shX - 0.32, 1.075, back + 0.15] });
      k.geo(new BoxGeometry(0.225, 6e-3, 0.165), "metal.gold", { p: [shX - 0.32, 1.1, back + 0.15] });
      k.geo(ellipsoid(0.05, 0.045, 0.05, 12, 8), "ceramic.celadon", { p: [shX + 0.32, 1.295, back + 0.15] });
      k.geo(new CylinderGeometry(0.045, 0.05, 0.12, 12), "ceramic.white", { p: [shX + 0.25, 0.46, back + 0.2] });
      k.geo(ellipsoid(0.03, 0.02, 0.03, 8, 6), "ceramic.white", { p: [shX + 0.25, 0.53, back + 0.2] });
      shoji(k, [shX, 1.45, back + 0.015], 1, 0.32, 0, paper, false);
      const fw = (d - 0.72) / 4;
      k.bgGeo(new BoxGeometry(0.04, H, 0.72), plaster, { p: [left - 0.02, H / 2, back + 0.36] });
      for (let i = 0; i < 4; i++) {
        const z = back + 0.72 + fw * (i + 0.5) + (i === 3 ? -0.25 : 0);
        fusuma(k, [left - 0.02 + i % 2 * 0.03, 0, z], fw, kamoi, Math.PI / 2, i % 2 ? -1 : 1, i === 1 || i === 2);
      }
      k.bgGeo(new BoxGeometry(0.02, kamoi, 0.25), colorMat(2761760, "matte"), { p: [left - 0.05, kamoi / 2, front - 0.13] });
      k.spot("door", [left + 0.3, 0, front - 0.45]);
      const queue = [[left + 0.75, 0, -0.95], [left + 0.75, 0, -0.2], [left + 0.75, 0, 1.3]];
      k.spotList("queue", queue);
      queue.forEach((q, i) => {
        const yaw = k.yawTo(q, [0, 0, tableZ]);
        zabuton(k, q[0] - Math.sin(yaw) * 0.05, q[2] - Math.cos(yaw) * 0.05, yaw, i === 1 ? cushionA : cushionB, i === 1 ? trimA : trimB);
      });
      k.asset("kneelingGuest", { p: [queue[0][0], SEAT, queue[0][2]], ry: k.yawTo(queue[0], [0, 0, tableZ]) }, { variant: "kimono", seed: k.seed + 23, slots: { robe: 6123086, obi: 13146698 }, state: { pose: "seiza" } });
      k.spot("ui", [1.25, 1.5, -0.95]);
      k.geo(new CircleGeometry(0.42, 28), paper, { p: [1.3, 1.25, front - 5e-3], r: [0, Math.PI, 0] });
      k.geo(new TorusGeometry(0.43, 0.03, 6, 28), "wood.dark", { p: [1.3, 1.25, front - 0.02] });
      for (let i = -3; i <= 3; i++) {
        const half = Math.sqrt(Math.max(0, 0.42 * 0.42 - (i * 0.11) ** 2));
        k.geo(new BoxGeometry(0.012, 2 * half, 0.012), colorMat(7035450, "satin"), { p: [1.3 + i * 0.11, 1.25, front - 0.02] });
      }
      {
        const ax = right - 0.38;
        const az = front - 0.38;
        k.geo(new BoxGeometry(0.26, 0.5, 0.26), lampGlow, { p: [ax, 0.42, az] });
        for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.geo(new BoxGeometry(0.025, 0.72, 0.025), "wood.dark", { p: [ax + sx * 0.14, 0.36, az + sz * 0.14] });
        for (const y of [0.16, 0.67]) {
          k.geo(new BoxGeometry(0.3, 0.025, 0.025), "wood.dark", { p: [ax, y, az - 0.14] });
          k.geo(new BoxGeometry(0.3, 0.025, 0.025), "wood.dark", { p: [ax, y, az + 0.14] });
          k.geo(new BoxGeometry(0.025, 0.025, 0.3), "wood.dark", { p: [ax - 0.14, y, az] });
          k.geo(new BoxGeometry(0.025, 0.025, 0.3), "wood.dark", { p: [ax + 0.14, y, az] });
        }
      }
      {
        const tx = 0.95;
        const tz = k.d / 2 - 0.24;
        const tw = 0.6;
        const td = 0.36;
        for (const y of [0.02, 0.32, 0.62]) k.geo(rbox(tw, 0.025, td, 6e-3), lacquerWood, { p: [tx, y, tz] });
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.geo(new BoxGeometry(0.025, 0.62, 0.025), lacquerWood, { p: [tx + sx * (tw / 2 - 0.02), 0.32, tz + sz * (td / 2 - 0.02)] });
        vessel(k, [tx - 0.12, 0.3325, tz], [[0, 0], [0.035, 0], [0.06, 0.03], [0.065, 0.075], [0.06, 0.078], [0, 0.03]], "ceramic.celadon", 16);
        vessel(k, [tx + 0.14, 0.3325, tz], [[0, 0], [0.065, 0], [0.08, 0.06], [0.08, 0.15], [0.07, 0.16], [0, 0.16]], "ceramic.white", 16);
        k.geo(rbox(0.16, 0.06, 0.16, 0.012), "lacquer.red", { p: [tx - 0.08, 0.6625, tz] });
        k.geo(new CylinderGeometry(0.03, 0.034, 0.08, 12), "lacquer.black", { p: [tx + 0.15, 0.6725, tz] });
        for (let i = 0; i < 3; i++) {
          const zx = 1.75 + i % 2 * 0.03;
          const zz = 1.5 - i % 2 * 0.02;
          const cm = i % 2 ? cushionA : cushionB;
          k.geo(rbox(0.55, 0.075, 0.59, 0.035), cm, { p: [zx, 0.0375 + i * 0.08, zz], r: [0, 0.08 * (i - 1), 0] });
          k.geo(rbox(0.562, 0.012, 0.602, 6e-3), i % 2 ? trimA : trimB, { p: [zx, 0.04 + i * 0.08, zz], r: [0, 0.08 * (i - 1), 0] });
        }
      }
      zabuton(k, 0, 0.75, 0, cushionB, trimB);
      k.asset("paperLantern", { p: [0, 1.75, tableZ] }, { variant: "square", state: { lit: true } });
      k.geo(new CylinderGeometry(4e-3, 4e-3, H - 2.25, 4), "lacquer.black", { p: [0, (H + 2.25) / 2, tableZ] });
      k.spot("player", [0, 0, 0.85], Math.PI);
      k.env({ sky: 9418974, horizon: 15264991, ground: 7035456, background: 15264991, fog: null, ibl: 0.5 });
      k.hemi(16773852, 7033400, 0.6);
      k.sun(16773334, 1.6, [-1, 0.85, 0.25], { span: 6 });
      k.lamp([0, 1.85, tableZ], 16761466, 4, 4.5, 1.6);
      k.lamp([hx, 0.35, hz], 16742960, 0.5, 1.4, 2);
    }
  }
};
export {
  teaRoom
};
