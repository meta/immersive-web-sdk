/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BoxGeometry, CylinderGeometry, TorusGeometry } from "@iwsdk/core";
import { anchorPosition } from "../asset.js";
import { lathe, rbox, rod, tube } from "../core.js";
import { tileFloor } from "../kit-ctx.js";
import { colorMat } from "../look.js";
const HINOKI = [13148787, 12293222, 13675904, 11831900];
const PLASTER = 15129798;
const POST = 4862498;
const TATAMI = 13155204;
const HERI = 1977124;
function wallFrame(c, ry) {
  const [x, y0, z] = c;
  const cs = Math.cos(ry);
  const sn = Math.sin(ry);
  return (u, v, n) => [x + u * cs + n * sn, y0 + v, z - u * sn + n * cs];
}
function shoji(k, c, w, h, ry, paper) {
  const at = wallFrame(c, ry);
  const r = [0, ry, 0];
  k.bgGeo(new BoxGeometry(w, h, 0.012), paper, { p: at(0, h / 2, 0), r });
  const cols = Math.max(2, Math.round(w / 0.3));
  const rows = Math.max(3, Math.round(h / 0.3));
  for (let i = 0; i <= cols; i++) k.bgGeo(new BoxGeometry(i % cols ? 0.016 : 0.045, h, 0.028), "wood.light", { p: at(-w / 2 + w / cols * i, h / 2, 0.016), r });
  for (let j = 0; j <= rows; j++) k.bgGeo(new BoxGeometry(w, j % rows ? 0.016 : 0.05, 0.028), "wood.light", { p: at(0, h / rows * j, 0.016), r });
  k.bgGeo(new BoxGeometry(w - 0.04, 0.24, 0.02), "wood.mid", { p: at(0, 0.14, 0.018), r });
}
function shojiWall(k, c, L, ry, H, paper, solid = []) {
  const at = wallFrame(c, ry);
  const r = [0, ry, 0];
  const bays = Math.max(2, Math.round(L / 1.8));
  const bw = L / bays;
  const kamoi = 2.1;
  const post = colorMat(POST, "satin");
  for (let i = 0; i <= bays; i++) k.geo(new BoxGeometry(0.14, H, 0.14), post, { p: at(-L / 2 + bw * i, H / 2, 0.05), r });
  k.bgGeo(new BoxGeometry(L, 0.1, 0.1), post, { p: at(0, kamoi + 0.05, 0.04), r });
  k.bgGeo(new BoxGeometry(L, 0.08, 0.08), post, { p: at(0, 0.04, 0.04), r });
  k.bgGeo(new BoxGeometry(L, 0.14, 0.12), post, { p: at(0, H - 0.07, 0.05), r });
  for (let i = 0; i < bays; i++) {
    if (solid.includes(i)) continue;
    const u = -L / 2 + bw * (i + 0.5);
    const pw = (bw - 0.14) / 2;
    shoji(k, at(u - pw / 2, 0.08, 5e-3), pw + 0.01, kamoi - 0.08, ry, paper);
    shoji(k, at(u + pw / 2, 0.08, 0.02), pw + 0.01, kamoi - 0.08, ry, paper);
  }
}
function curvedRod(a, b, sag, r) {
  const pts = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + Math.sin(t * Math.PI) * sag, a[2] + (b[2] - a[2]) * t]);
  }
  return tube(pts, r, 12, 6);
}
function katana(k, at, ry, v, n, len, saya, wrap) {
  const hl = len * 0.26;
  const u0 = -len / 2;
  const ut = u0 + hl;
  const r = [0, ry, 0];
  k.geo(curvedRod(at(u0, v - 4e-3, n), at(ut, v, n), 2e-3, 0.016), wrap);
  k.geo(new CylinderGeometry(0.038, 0.038, 8e-3, 14).rotateZ(Math.PI / 2), "metal.gold", { p: at(ut + 4e-3, v, n), r });
  k.geo(curvedRod(at(ut + 8e-3, v, n), at(u0 + len, v - 0.01, n), 0.014, 0.017), saya);
  k.geo(new CylinderGeometry(0.019, 0.019, 0.02, 10).rotateZ(Math.PI / 2), "metal.gold", { p: at(u0 + 0.01, v - 4e-3, n), r });
}
function katanaRack(k, x, z, ry) {
  const at = wallFrame([x, 0, z], ry);
  const r = [0, ry, 0];
  const lac = colorMat(2758162, "lacquer");
  k.geo(rbox(1.2, 0.08, 0.36, 0.01), lac, { p: at(0, 0.04, 0.18), r });
  for (const u of [-0.42, 0.42]) {
    k.geo(rbox(0.06, 0.95, 0.28, 0.01), lac, { p: at(u, 0.55, 0.16), r });
    k.geo(rbox(0.07, 0.04, 0.3, 0.01), "metal.gold", { p: at(u, 1.04, 0.16), r });
  }
  const tiers = [
    [0.42, 0.75, "lacquer.black", "fabric.dark"],
    [0.66, 1, "lacquer.black", "fabric.dark"],
    [0.9, 1.02, "lacquer.red", "fabric.dark"]
  ];
  for (const [v, len, saya, wrap] of tiers) katana(k, at, ry, v, 0.2, len, saya, wrap);
  return at(0, 0.66, 0.2);
}
function standRack(k, x, z, ry, n) {
  const at = wallFrame([x, 0, z], ry);
  const r = [0, ry, 0];
  const W = 0.25 + n * 0.14;
  const frame = "wood.dark";
  k.geo(rbox(W, 0.12, 0.34, 0.012), frame, { p: at(0, 0.06, 0.2), r });
  k.geo(rbox(W, 0.06, 0.12, 0.01), frame, { p: at(0, 1.2, 0.08), r });
  k.geo(rbox(W, 0.05, 0.1, 0.01), frame, { p: at(0, 0.62, 0.08), r });
  for (const u of [-W / 2 + 0.03, W / 2 - 0.03]) k.geo(rbox(0.06, 1.25, 0.08, 0.01), frame, { p: at(u, 0.62, 0.05), r });
  const grabs = [];
  for (let i = 0; i < n; i++) {
    const u = -W / 2 + 0.2 + i * 0.14;
    const kind = i % 3;
    const top = kind === 1 ? 1.83 : kind === 2 ? 1.95 : 1.02;
    const foot = at(u, 0.1, 0.24);
    const head = at(u, top, 0.24 - 0.11 * (top / 1.2) + 0.02);
    if (kind === 0) {
      k.geo(rod(foot, head, 0.016, 0.012, 6), "wood.light");
      const t = 0.27 / top;
      k.geo(new CylinderGeometry(0.035, 0.035, 0.01, 12), "rubber.black", { p: [foot[0] + (head[0] - foot[0]) * t, foot[1] + (head[1] - foot[1]) * t, foot[2] + (head[2] - foot[2]) * t] });
    } else if (kind === 1) {
      k.geo(rod(foot, head, 0.016, 0.016, 8), colorMat(8014376, "satin"));
    } else {
      k.geo(rod(foot, head, 0.016, 0.016, 8), "lacquer.black");
      const tip = [head[0], head[1] + 0.42, head[2]];
      k.geo(rod(head, tip, 0.014, 4e-3, 6), "metal.chrome");
      k.geo(new CylinderGeometry(0.022, 0.022, 0.06, 10), "metal.gold", { p: head });
    }
    grabs.push(at(u, 1.1, 0.25));
  }
  return grabs;
}
function taiko(k, x, z, ry, s = 1) {
  const at0 = wallFrame([x, 0, z], ry);
  const at = (u, v, n) => at0(u * s, v * s, n * s);
  const r = [0, ry, 0];
  const cy = 0.72;
  const body = lathe([[0.3, -0.27], [0.34, -0.12], [0.355, 0], [0.34, 0.12], [0.3, 0.27]], 22);
  body.rotateX(Math.PI / 2).scale(s, s, s);
  k.geo(body, colorMat(7023130, "lacquer"), { p: at(0, cy, 0), r });
  for (const n of [-0.275, 0.275]) {
    k.geo(new CylinderGeometry(0.3 * s, 0.3 * s, 0.01 * s, 28).rotateX(Math.PI / 2), colorMat(15260084, "matte"), { p: at(0, cy, n), r });
    k.geo(new TorusGeometry(0.295 * s, 0.012 * s, 4, 28), "metal.dark", { p: at(0, cy, n * 0.97), r });
  }
  k.geo(new TorusGeometry(0.12 * s, 0.02 * s, 4, 24), "lacquer.red", { p: at(0, cy, 0.285), r });
  for (const sx of [-1, 1]) {
    k.geo(rbox(0.07 * s, 0.62 * s, 0.07 * s, 0.01 * s), "wood.dark", { p: at(sx * 0.3, 0.3, 0.12), r: [-0.25, ry, 0] });
    k.geo(rbox(0.07 * s, 0.62 * s, 0.07 * s, 0.01 * s), "wood.dark", { p: at(sx * 0.3, 0.3, -0.12), r: [0.25, ry, 0] });
  }
  for (const sx of [-1, 1]) k.geo(rbox(0.06 * s, 0.06 * s, 0.5 * s, 0.01 * s), "wood.dark", { p: at(sx * 0.3, 0.12, 0), r });
  k.geo(rod(at(0.38, 0.6, 0.18), at(0.5, 0.25, 0.3), 0.012 * s, 0.012 * s, 6), "wood.light");
  k.geo(rod(at(0.42, 0.6, 0.18), at(0.56, 0.26, 0.28), 0.012 * s, 0.012 * s, 6), "wood.light");
  return at(0, cy, 0.29);
}
function chochin(k, p, paper) {
  const [x, y, z] = p;
  const body = lathe([[0.085, 0], [0.12, 0.05], [0.138, 0.14], [0.14, 0.24], [0.134, 0.33], [0.112, 0.4], [0.085, 0.43]], 12);
  k.bgGeo(body, paper, { p: [x, y + 0.035, z] });
  k.bgGeo(new CylinderGeometry(0.09, 0.095, 0.04, 12), "lacquer.black", { p: [x, y + 0.02, z] });
  k.bgGeo(new CylinderGeometry(0.095, 0.09, 0.04, 12), "lacquer.black", { p: [x, y + 0.48, z] });
  k.bgGeo(new CylinderGeometry(3e-3, 3e-3, 0.08, 3), "lacquer.black", { p: [x, y - 0.04, z] });
}
function foil(k, p) {
  const [x, y, z] = p;
  k.geo(new CylinderGeometry(0.02, 0.026, 0.04, 8), "metal.chrome", { p: [x, y + 0.02, z] });
  k.geo(new CylinderGeometry(0.012, 0.014, 0.16, 6), "leather", { p: [x, y + 0.12, z] });
  k.geo(new CylinderGeometry(0.012, 0.05, 0.03, 14), "metal.chrome", { p: [x, y + 0.215, z] });
  k.geo(rod([x, y + 0.23, z], [x, y + 1.09, z], 5e-3, 25e-4, 4), "metal.steel");
  k.geo(new CylinderGeometry(6e-3, 6e-3, 0.014, 6), "glow.interact", { p: [x, y + 1.097, z] });
  return [x, y + 0.12, z];
}
function scuff(k, x, z, rx, rz, ry, tone) {
  k.bgGeo(new CylinderGeometry(1, 1, 1e-3, 14).scale(rx, 1, rz), colorMat(tone, "matte"), { p: [x, 15e-4, z], r: [0, ry, 0] });
}
function tatamiMat(k, x, z, rot = false) {
  const r = [0, rot ? Math.PI / 2 : 0, 0];
  const at = wallFrame([x, 0, z], r[1]);
  k.geo(new BoxGeometry(0.91, 0.02, 1.82), colorMat(TATAMI, "matte"), { p: [x, 0.01, z], r });
  for (const s of [-1, 1]) k.geo(new BoxGeometry(0.035, 0.022, 1.82), colorMat(HERI, "cloth"), { p: at(s * 0.44, 0.011, 0), r });
}
function throwStand(k, x, z) {
  const top = 1.05;
  k.geo(rbox(0.5, 0.04, 0.34, 0.01), "wood.dark", { p: [x, top - 0.02, z] });
  k.geo(rbox(0.5, 0.06, 0.08, 0.01), "wood.dark", { p: [x, 0.03, z] });
  k.geo(rbox(0.08, 0.06, 0.42, 0.01), "wood.dark", { p: [x, 0.03, z] });
  k.geo(rbox(0.09, top - 0.08, 0.09, 0.01), "wood.dark", { p: [x, top / 2, z] });
  k.geo(rbox(0.13, 0.05, 0.13, 0.01), "metal.dark", { p: [x, 0.085, z] });
  k.geo(rbox(0.13, 0.04, 0.13, 0.01), "metal.dark", { p: [x, top - 0.07, z] });
  k.geo(rbox(0.38, 0.025, 0.24, 8e-3), "lacquer.red", { p: [x, top + 0.0125, z] });
  k.geo(rbox(0.33, 6e-3, 0.19, 3e-3), "lacquer.black", { p: [x, top + 0.026, z] });
  return [x, top + 0.029, z];
}
function ensoScroll(k, x, yTop, z, s) {
  const W = 0.7 * s;
  const H = 1.7 * s;
  const y = yTop - H / 2;
  k.geo(new BoxGeometry(W, H, 0.01), colorMat(4082230, "cloth"), { p: [x, y, z] });
  k.geo(new BoxGeometry(W - 0.1 * s, H * 0.68, 8e-3), colorMat(15919830, "matte"), { p: [x, y + 0.03 * s, z + 6e-3] });
  const ink = colorMat(1380878, "matte");
  const R = 0.2 * s;
  const n = 26;
  const cy = y + 0.1 * s;
  for (let i = 0; i < n; i++) {
    const a0 = 1.2 + i / n * 5.6;
    const a1 = 1.2 + (i + 1) / n * 5.6;
    const w0 = 0.022 * s * (1 - i / n * 0.65);
    const w1 = 0.022 * s * (1 - (i + 1) / n * 0.65);
    k.geo(rod([x + Math.cos(a0) * R, cy + Math.sin(a0) * R, z + 0.012], [x + Math.cos(a1) * R, cy + Math.sin(a1) * R, z + 0.012], w0, w1, 6), ink);
  }
  k.geo(new BoxGeometry(0.04 * s, 0.04 * s, 4e-3), "lacquer.red", { p: [x + 0.2 * s, y - 0.32 * s, z + 0.012] });
  k.geo(new CylinderGeometry(0.016 * s, 0.016 * s, W + 0.08 * s, 8).rotateZ(Math.PI / 2), "wood.dark", { p: [x, y - H / 2, z + 0.012] });
  k.geo(new BoxGeometry(W, 0.02, 0.02), "wood.dark", { p: [x, yTop, z + 8e-3] });
}
function tatamiPanel(k, x, z, tilt) {
  const r = [-tilt, 0, 0];
  const y = 0.91 * Math.cos(tilt);
  k.geo(new BoxGeometry(0.91, 1.82, 0.055), colorMat(TATAMI, "matte"), { p: [x, y, z], r });
  for (const s of [-1, 1]) k.geo(new BoxGeometry(0.035, 1.82, 0.06), colorMat(HERI, "cloth"), { p: [x + s * 0.44, y, z + 2e-3], r });
}
const dojo = {
  dojo: {
    desc: "Japanese martial-arts dojo: hinoki plank floor, timber-framed glowing shoji walls, ceiling beams with hanging chochin lanterns, a shuriken range with three sliding log-round ninja targets on rails in front of a tatami backstop, a throwing stand with a tray of throwing stars, katana and bokken / bo / naginata weapon racks, a fencing strip with a padded target dummy and a foil rack, kamiza wall with enso scroll and kamidana shrine, taiko drum and gong",
    tags: ["dojo", "martial arts", "ninja", "shuriken", "throwing star", "karate", "kendo", "samurai", "katana", "sword", "fencing", "training", "japanese", "indoor"],
    theme: "cozyWood",
    size: [10, 9],
    spots: {
      player: "on the throwing line behind the shuriken stand (facing the targets)",
      work: "shuriken tray on the throwing stand (1.08 m): put throwing stars here",
      customer: "sensei standing beside the range, facing the player",
      queue: "students kneeling in seiza in a row between the range and the fencing strip, watching the throws (feet points)",
      ui: "eye-height space left of the throwing line, clear of props",
      targets: "ninja target face centres (log rounds on rails), near to far",
      targetRails: "rail centre (y = rail top) under each target; slide runs about +-1 m along X",
      stars: "throwing-star positions on the tray",
      throwLine: "centre of the painted throwing line on the floor",
      rack: "grab points of the standing weapon rack (bokken, bo, naginata)",
      katanaRack: "centre of the katana rack (middle sword)",
      foils: "fencing foil grip points on the foil rack",
      dummy: "fencing dummy feet (faces the fencing strip)",
      piste: "fencer start mark on the fencing strip (feet), facing the dummy",
      drum: "taiko drum front head centre",
      gong: "gong strike point"
    },
    build(k) {
      const { w, d } = k;
      const H = 3.4;
      const back = -d / 2;
      const front = d / 2;
      const left = -w / 2;
      const right = w / 2;
      const paper = colorMat(16774108, "glow");
      const mr = k.mr;
      const lineZ = mr ? 0.9 : 1.6;
      const standX = mr ? 0 : -1.4;
      const tray = throwStand(k, standX, lineZ - 0.15);
      k.spot("work", tray);
      k.spot("player", [standX, 0, lineZ + 0.9], Math.PI);
      k.spot("throwLine", [standX, 0, lineZ]);
      k.geo(new BoxGeometry(mr ? 1.2 : 2.4, 4e-3, 0.06), colorMat(15920608, "matte"), { p: [standX, 2e-3, lineZ] });
      const stars = [];
      for (let i = 0; i < 6; i++) stars.push([tray[0] - 0.12 + i % 3 * 0.12, tray[1] + 6e-3, tray[2] - 0.045 + Math.floor(i / 3) * 0.09]);
      k.spotList("stars", stars);
      k.instances("throwingStar", stars.map((p, i) => ({ p, ry: i * 0.7 })), { variant: "four" });
      const tgts = mr ? [[0, -1.7, 0.35]] : [[-2.5, -1, 0.3], [0.1, -2.3, 0.7], [-1.9, -3.6, 0.5]];
      const faces = [];
      const rails = [];
      for (const [x, z, slide] of tgts) {
        const t = k.asset("woodTarget", { p: [x, 0, z] }, { variant: "ninja", state: { slide } });
        t?.updateMatrixWorld(true);
        const f = t && anchorPosition(t, "face");
        faces.push(f ? [f.x, f.y, f.z] : [x, 1.33, z + 0.05]);
        rails.push([x, 0.94, z]);
      }
      k.spotList("targets", faces);
      k.spotList("targetRails", rails);
      if (mr) {
        for (const z of [1.55, -0.27]) tatamiMat(k, 0, z);
        const mat = tileFloor(2.6, 1.2, { tile: [1.3, 0.16], colors: HINOKI, grout: 5914150, stagger: true, gap: 3e-3, seed: k.seed });
        mat.rotateY(Math.PI / 2);
        k.geo(mat, "vc.satin", { p: [-1.4, 0.014, -0.2] });
        k.geo(rbox(1.26, 0.012, 2.66, 4e-3), "wood.dark", { p: [-1.4, 4e-3, -0.2] });
        const chalk2 = colorMat(15920608, "matte");
        k.geo(new BoxGeometry(0.7, 8e-3, 2.2), colorMat(4020814, "satin"), { p: [1.6, 4e-3, -0.55] });
        for (const z of [-1.5, 0.35]) k.geo(new BoxGeometry(0.7, 2e-3, 0.04), chalk2, { p: [1.6, 9e-3, z] });
        const ryRack2 = Math.PI / 2 - 0.35;
        k.spotList("rack", standRack(k, -1.75, -1.1, ryRack2, 2));
        k.spot("katanaRack", katanaRack(k, -1.8, 0.1, ryRack2));
        k.asset("fencingDummy", { p: [1.6, 8e-3, -1.25], ry: 0 });
        k.spot("dummy", [1.6, 0, -1.25], 0);
        k.spot("piste", [1.6, 0, 0.2], Math.PI);
        const fx = 2.2;
        const fzc = -1.25;
        k.geo(rbox(0.22, 0.08, 0.62, 0.01), "wood.dark", { p: [fx, 0.04, fzc] });
        k.geo(rbox(0.08, 0.05, 0.62, 0.01), "wood.dark", { p: [fx + 0.06, 1, fzc] });
        for (const s of [-1, 1]) k.geo(rbox(0.05, 1, 0.05, 8e-3), "wood.dark", { p: [fx + 0.06, 0.5, fzc + s * 0.29] });
        k.spotList("foils", [-0.16, 0, 0.16].map((dz) => foil(k, [fx, 0.08, fzc + dz])));
        k.spot("drum", taiko(k, 2.1, 0.85, k.yawTo([2.1, 0, 0.85], [0, 0, 1.8]), 0.62));
        k.geo(rbox(0.5, 0.42, 0.34, 0.012), "wood.dark", { p: [2.1, 0.21, 1.65] });
        k.geo(rbox(0.54, 0.03, 0.38, 0.01), "lacquer.black", { p: [2.1, 0.435, 1.65] });
        const g = k.asset("gong", { p: [2.1, 0.45, 1.65], ry: k.yawTo([2.1, 0, 1.65], [0, 0, 1.8]) }, { variant: "small" });
        g?.updateMatrixWorld(true);
        const gs2 = g && anchorPosition(g, "strike");
        k.spot("gong", gs2 ? [gs2.x, gs2.y, gs2.z] : [2, 0.75, 1.65]);
        k.spot("customer", [-0.75, 0, 1.35], k.yawTo([-0.75, 0, 1.35], [0, 0, 1.8]));
        k.spotList("queue", [[-1.55, 0, 1.75], [-1.55, 0, 2.35]]);
        k.spot("ui", [-0.75, 1.55, 0.3]);
        k.hemi(16773852, 7033400, 1);
        k.sun(16773334, 1.7, [-0.5, 1, 0.4], { span: 5 });
        return;
      }
      k.shell({
        h: H,
        wall: PLASTER,
        floor: "vc.satin",
        // planks run along Z with staggered butt joints (built along X, turned a quarter): no full-width seam bands
        floorGeo: tileFloor(d, w, { tile: [1.8, 0.16], colors: HINOKI, grout: 5914150, stagger: true, gap: 3e-3, seed: k.seed }).rotateY(Math.PI / 2),
        ceiling: 13481098,
        skirting: "wood.dark"
      });
      shojiWall(k, [left + 0.01, 0, 0], d, Math.PI / 2, H, paper, [1]);
      shojiWall(k, [right - 0.01, 0, 0], d, -Math.PI / 2, H, paper, [2]);
      shojiWall(k, [0, 0, front - 0.01], w, Math.PI, H, paper, [3]);
      const post = colorMat(POST, "satin");
      k.bgGeo(new BoxGeometry(w, 2.2, 0.04), colorMat(5913380, "satin"), { p: [0, 1.1, back + 0.02] });
      for (let x = left + 0.3; x < right; x += 0.3) k.geo(new BoxGeometry(0.012, 2.2, 0.012), "wood.dark", { p: [x, 1.1, back + 0.045] });
      k.bgGeo(new BoxGeometry(w, 0.12, 0.12), post, { p: [0, 2.26, back + 0.06] });
      for (const x of [left + 0.07, -1.7, 1.7, right - 0.07]) k.geo(new BoxGeometry(0.16, H, 0.16), post, { p: [x, H / 2, back + 0.08] });
      for (let z = back + 1; z < front; z += 2) k.bgGeo(rbox(w, 0.24, 0.18, 0.02), "wood.dark", { p: [0, H - 0.12, z] });
      for (const x of [-w / 4, w / 4]) k.bgGeo(rbox(0.2, 0.2, d, 0.02), "wood.dark", { p: [x, H - 0.34, 0] });
      ensoScroll(k, 0, 2.15, back + 0.05, 1);
      {
        const y = 2.55;
        k.geo(rbox(1.3, 0.05, 0.36, 0.01), "wood.light", { p: [0, y, back + 0.2] });
        for (const s of [-1, 1]) k.geo(new BoxGeometry(0.04, 0.2, 0.3), "wood.light", { p: [s * 0.55, y - 0.12, back + 0.18] });
        k.geo(rbox(0.36, 0.26, 0.22, 0.01), "wood.light", { p: [0, y + 0.155, back + 0.17] });
        k.geo(new BoxGeometry(0.2, 0.06, 0.32), "wood.raw", { p: [-0.1, y + 0.33, back + 0.17], r: [0, 0, 0.35] });
        k.geo(new BoxGeometry(0.2, 0.06, 0.32), "wood.raw", { p: [0.1, y + 0.33, back + 0.17], r: [0, 0, -0.35] });
        k.geo(new CylinderGeometry(0.05, 0.05, 4e-3, 16).rotateX(Math.PI / 2), "metal.gold", { p: [0, y + 0.16, back + 0.285] });
        for (const s of [-1, 1]) {
          k.geo(new CylinderGeometry(0.03, 0.025, 0.1, 10), "ceramic.white", { p: [s * 0.4, y + 0.075, back + 0.2] });
          k.geo(new CylinderGeometry(0.06, 0.02, 0.16, 7), "foliage.dark", { p: [s * 0.4, y + 0.2, back + 0.2] });
        }
        k.geo(tube([[-0.62, y - 0.04, back + 0.39], [-0.3, y - 0.14, back + 0.4], [0, y - 0.17, back + 0.4], [0.3, y - 0.14, back + 0.4], [0.62, y - 0.04, back + 0.39]], 0.025, 24, 8), "straw");
        for (const x of [-0.3, 0, 0.3]) k.geo(new BoxGeometry(0.06, 0.18, 4e-3), "paper.white", { p: [x, y - 0.27 + Math.abs(x) * 0.1, back + 0.41] });
      }
      const ink = colorMat(1380878, "matte");
      for (const s of [-1, 1]) {
        k.bgGeo(rbox(2.5, 0.66, 0.03, 6e-3), "wood.dark", { p: [s * 3.3, 2.75, back + 0.03] });
        for (let row = 0; row < 2; row++) {
          for (let i = 0; i < 20; i++) {
            const tx = s * 3.3 - 1.14 + i * 0.12;
            const ty = 2.6 + row * 0.3;
            k.geo(new BoxGeometry(0.085, 0.24, 0.012), "wood.light", { p: [tx, ty, back + 0.05] });
            const h = 0.08 + (i * 7 + row * 3) % 5 * 0.02;
            k.geo(new BoxGeometry(0.012, h, 3e-3), ink, { p: [tx, ty + 0.08 - h / 2, back + 0.057] });
          }
        }
      }
      for (const s of [-1, 1]) {
        const bx = s * 1.2;
        k.geo(new BoxGeometry(0.42, 1.5, 0.01), colorMat(9315360, "cloth"), { p: [bx, 1.55, back + 0.06] });
        k.geo(new CylinderGeometry(0.11, 0.11, 4e-3, 20).rotateX(Math.PI / 2), colorMat(15919830, "matte"), { p: [bx, 1.9, back + 0.068] });
        k.geo(new TorusGeometry(0.075, 0.012, 4, 20), colorMat(9315360, "cloth"), { p: [bx, 1.9, back + 0.072] });
        k.geo(new CylinderGeometry(0.012, 0.012, 0.52, 6).rotateZ(Math.PI / 2), "wood.dark", { p: [bx, 2.31, back + 0.07] });
      }
      for (const z of [-0.2, -1.6, -2.9]) k.geo(new BoxGeometry(0.5, 3e-3, 0.05), colorMat(10103330, "matte"), { p: [-3.85, 2e-3, z] });
      for (let i = 0; i < 6; i++) tatamiPanel(k, -4.4 + i * 0.93, back + 0.18, 0.08);
      k.geo(new BoxGeometry(1.6, 4e-3, 0.05), colorMat(10103330, "matte"), { p: [standX, 2e-3, 0.45] });
      for (const s of [-1, 1]) k.geo(new BoxGeometry(0.05, 4e-3, 0.22), colorMat(10103330, "matte"), { p: [standX + s * 0.8, 2e-3, 0.45] });
      const worn = 11569758;
      const dust = 13215612;
      scuff(k, standX + 0.05, lineZ + 0.35, 0.45, 0.28, 0.2, worn);
      scuff(k, standX - 0.3, 0.75, 0.35, 0.2, -0.4, worn);
      scuff(k, -2.3, -0.4, 0.55, 0.18, 0.6, dust);
      scuff(k, -0.6, -0.9, 0.45, 0.14, -0.3, dust);
      scuff(k, -1.1, -1.9, 0.6, 0.2, 0.1, worn);
      scuff(k, -2.9, 1, 0.3, 0.2, 0.9, worn);
      k.geo(rbox(0.36, 0.05, 1.5, 0.01), "wood.mid", { p: [-3.45, 0.38, -2.15] });
      for (const z of [-2.75, -1.55]) k.geo(rbox(0.3, 0.36, 0.06, 0.01), "wood.dark", { p: [-3.45, 0.18, z] });
      k.geo(rbox(0.3, 0.05, 0.24, 0.02), "cotton", { p: [-3.45, 0.43, -2.5] });
      for (const [z, ry] of [[-0.55, 0.1], [0.15, -0.08]]) {
        k.geo(rbox(0.52, 0.07, 0.56, 0.03), colorMat(2898524, "cloth"), { p: [-3.05, 0.035, z], r: [0, ry, 0] });
        k.geo(rbox(0.5, 4e-3, 0.54, 2e-3), colorMat(9315360, "cloth"), { p: [-3.05, 0.071, z], r: [0, ry, 0] });
      }
      k.instances("throwingStar", [[-3.3, -0.1, 0.3], [-1.9, -1.2, 1.4], [0.6, -2.6, 2.2], [-0.9, -3.4, 0.9]].map(([x, z, ry]) => ({ p: [x, 6e-3, z], ry })), { variant: "six" });
      const ryRack = Math.PI / 2 - 0.35;
      k.spot("katanaRack", katanaRack(k, left + 0.5, 1.15, ryRack));
      k.spotList("rack", standRack(k, left + 0.45, -0.95, ryRack, 9));
      k.geo(rbox(0.5, 0.08, 0.4, 0.01), "wood.dark", { p: [left + 0.3, 0.04, 2.2] });
      k.asset("bonsai", { p: [left + 0.3, 0.08, 2.2], ry: 1.2, s: 0.9 });
      const px = 3;
      const chalk = colorMat(15920608, "matte");
      k.geo(new BoxGeometry(1.5, 8e-3, 5.4), colorMat(4020814, "satin"), { p: [px, 4e-3, -0.4] });
      for (const z of [-3, -0.4, 2.2]) k.geo(new BoxGeometry(1.5, 2e-3, 0.05), chalk, { p: [px, 9e-3, z] });
      for (const z of [-1.6, 0.8]) k.geo(new BoxGeometry(1.5, 2e-3, 0.03), chalk, { p: [px, 9e-3, z] });
      k.asset("fencingDummy", { p: [px, 8e-3, -2.4] });
      k.spot("dummy", [px, 0, -2.4], 0);
      k.spot("piste", [px, 0, 0.3], Math.PI);
      const fz = 0.9;
      k.geo(rbox(0.12, 0.06, 1.3, 0.01), "wood.dark", { p: [right - 0.14, 1.05, fz] });
      k.geo(rbox(0.22, 0.1, 1.3, 0.01), "wood.dark", { p: [right - 0.18, 0.05, fz] });
      const foilGrips = [];
      for (let i = 0; i < 6; i++) foilGrips.push(foil(k, [right - 0.2, 0.1, fz - 0.5 + i * 0.2]));
      k.spotList("foils", foilGrips);
      k.asset("trainingDummy", { p: [right - 0.7, 0, -3.1], ry: -0.5 }, { variant: "fencing" });
      k.spot("drum", taiko(k, right - 0.75, -0.9, k.yawTo([right - 0.75, 0, -0.9], [standX, 0, lineZ + 0.9])));
      const gx = 2.25;
      const gong = k.asset("gong", { p: [gx, 0, back + 0.5], ry: -0.25 }, { variant: "medium" });
      gong?.updateMatrixWorld(true);
      const gs = gong && anchorPosition(gong, "strike");
      k.spot("gong", gs ? [gs.x, gs.y, gs.z] : [gx, 0.9, back + 0.55]);
      const queue = k.line([1.45, 0, 0.7], [0, 0, -0.75], 4);
      k.spotList("queue", queue);
      k.instances("kneelingGuest", queue.map((p) => ({ p, ry: -Math.PI / 2 })), { variant: "kimono", slots: { robe: 15921126, obi: 1710618 }, state: { pose: "seiza" } });
      k.geo(rbox(2, 0.06, 0.4, 0.01), "wood.mid", { p: [-3.5, 0.42, front - 0.32] });
      for (const x of [-4.35, -2.65]) k.geo(rbox(0.08, 0.42, 0.34, 0.01), "wood.dark", { p: [x, 0.21, front - 0.32] });
      k.geo(rbox(0.3, 0.06, 0.22, 0.02), "cotton", { p: [-4, 0.48, front - 0.32] });
      k.geo(rbox(0.3, 0.06, 0.22, 0.02), colorMat(3820138, "cloth"), { p: [-4, 0.54, front - 0.32] });
      k.geo(lathe([[0, 0], [0.07, 0], [0.08, 0.12], [0.05, 0.22], [0.04, 0.25], [0, 0.25]], 14), "ceramic.clay", { p: [-3.2, 0.45, front - 0.3] });
      k.spot("customer", [0.6, 0, 1.9], k.yawTo([0.6, 0, 1.9], [standX, 0, lineZ + 0.9]));
      k.spot("ui", [-3.3, 1.55, 1.2]);
      const lanterns = [];
      for (const x of [-w / 4, w / 4]) for (const z of [-2.6, -0.6, 1.4]) lanterns.push({ p: [x, 2.45, z] });
      const lanternPaper = colorMat(16768170, "glow");
      for (const l of lanterns) chochin(k, l.p, lanternPaper);
      for (const l of lanterns) k.geo(new CylinderGeometry(4e-3, 4e-3, H - 0.44 - 2.95, 4), "lacquer.black", { p: [l.p[0], (H - 0.44 + 2.95) / 2, l.p[2]] });
      k.env({ sky: 16771272, horizon: 16180420, ground: 8018490, background: 2760472, fog: null, ibl: 0.5 });
      k.hemi(16773336, 7031344, 0.65);
      k.sun(16773334, 1.3, [0.7, 1, 0.35], { span: 11 });
      k.lamp([-1.3, 2.4, -1.4], 16761466, 6, 7, 1.5);
      k.lamp([2.6, 2.4, -1], 16761466, 5, 7, 1.5);
      k.lamp([0, 2.4, 2.2], 16765594, 3, 6, 1.6);
    }
  }
};
export {
  dojo
};
