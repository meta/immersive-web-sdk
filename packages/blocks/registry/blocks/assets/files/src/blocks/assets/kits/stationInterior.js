/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Box3, BoxGeometry, CylinderGeometry, Mesh, MeshBasicMaterial, SphereGeometry } from "@iwsdk/core";
import { anchorPosition } from "../asset.js";
import { ext, polyShape, rbox, rod, rrectShape, tube } from "../core.js";
import { tileFloor } from "../kit-ctx.js";
import { colorMat } from "../look.js";
const DECK = 1.05;
const WALL = 1.6;
const LOW = 0.45;
const HIGH = 2;
const CEIL_X = 1.1;
const H = 2.5;
const OCT = [
  [-DECK, 0],
  [DECK, 0],
  [WALL, LOW],
  [WALL, HIGH],
  [CEIL_X, H],
  [-CEIL_X, H],
  [-WALL, HIGH],
  [-WALL, LOW]
];
const LIGHT = colorMat(15135999, "glow");
const COVE = colorMat(11124178, "glow");
const VOID = colorMat(395018, "matte");
const GLASS = new MeshBasicMaterial({ color: 12376319, transparent: true, opacity: 0.07, depthWrite: false });
function anchor(obj, name, fallback) {
  if (!obj) return fallback;
  obj.updateMatrixWorld(true);
  const a = anchorPosition(obj, name);
  return a ? [a.x, a.y, a.z] : fallback;
}
function slab(k, a, b, z0, z1, t, look, o = {}) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l0 = Math.hypot(dx, dy);
  const len = l0 - 2 * (o.inset ?? 0);
  if (len <= 0.01) return;
  const ang = Math.atan2(dy, dx);
  let nx = dy / l0;
  let ny = -dx / l0;
  const mx = (a[0] + b[0]) / 2;
  const my = (a[1] + b[1]) / 2;
  if (nx * mx + ny * (my - H / 2) < 0) {
    nx = -nx;
    ny = -ny;
  }
  const off = t / 2 - (o.lift ?? 0);
  const g = new BoxGeometry(len, t, z1 - z0);
  const tf = { p: [mx + nx * off, my + ny * off, (z0 + z1) / 2], r: [0, 0, ang] };
  if (o.bg) k.bgGeo(g, look, tf);
  else k.geo(g, look, tf);
}
function lerp2(a, b, f) {
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
}
function bay(k, z0, z1, i) {
  const g = 0.025;
  const za = z0 + g;
  const zb = z1 - g;
  for (const s of [-1, 1]) {
    const lowA = [s * DECK, 0];
    const lowB = [s * WALL, LOW];
    const wallM = [s * WALL, 1.22];
    const wallB = [s * WALL, HIGH];
    const upB = [s * CEIL_X, H];
    for (const [a, b] of [[lowA, lowB], [lowB, wallB], [wallB, upB]]) slab(k, a, b, z0, z1, 0.04, "metal.dark", { bg: true });
    slab(k, lowA, lowB, za, zb, 0.03, "paint.dark", { inset: 0.03, lift: 0.03 });
    for (let v = 0; v < 4; v++) {
      const p = lerp2(lowA, lowB, 0.35 + v * 0.1);
      slab(k, p, [p[0] + s * 0.03, p[1] + 0.024], z0 + 0.35, z1 - 0.35, 0.01, "metal.iron", { lift: 0.04 });
    }
    slab(k, lowB, wallM, za, zb, 0.035, i % 2 ? "paint.white" : 14672872, { inset: 0.02, lift: 0.035 });
    slab(k, wallM, wallB, za, zb, 0.035, "paint.white", { inset: 0.02, lift: 0.035 });
    slab(k, [s * WALL, 1.3], [s * WALL, 1.34], za + 0.12, zb - 0.12, 0.012, 13225686, { lift: 0.047 });
    slab(k, wallB, upB, za, zb, 0.03, 11844549, { inset: 0.02, lift: 0.03 });
    slab(k, lerp2(wallB, upB, 0.35), lerp2(wallB, upB, 0.65), z0 + 0.12, z1 - 0.12, 0.012, COVE, { lift: 0.04 });
  }
  slab(k, [-CEIL_X, H], [-0.2, H], za, zb, 0.03, 12568014, { inset: 0.02, lift: 0.03 });
  slab(k, [0.2, H], [CEIL_X, H], za, zb, 0.03, 12568014, { inset: 0.02, lift: 0.03 });
  k.bgGeo(new BoxGeometry(2.4, 0.04, z1 - z0), "metal.dark", { p: [0, H + 0.02, (z0 + z1) / 2] });
}
function ringFrame(k, z) {
  for (let j = 1; j < OCT.length; j++) slab(k, OCT[j], OCT[(j + 1) % OCT.length], z - 0.06, z + 0.06, 0.07, "metal.dark", { lift: 0.08 });
  k.geo(new BoxGeometry(DECK * 2, 0.02, 0.14), "paint.accent", { p: [0, 0.01, z] });
}
function bulkhead(k, z, dir, holes) {
  const shape = polyShape(OCT.map(([x, y]) => [x * 1.03, y === 0 ? -0.02 : y === H ? H + 0.03 : y]));
  for (const h of holes) shape.holes.push(rrectShape(h.w, h.h, h.r, h.cx, h.cy));
  k.bgGeo(ext(shape, 0.1, 4e-3, 1, 12), 15330802, { p: [0, 0, z - dir * 0.05] });
}
function windowBezel(k, cx, cy, w, h, z, dir) {
  const outer = rrectShape(w + 0.18, h + 0.18, 0.2, cx, cy);
  outer.holes.push(rrectShape(w, h, 0.12, cx, cy));
  k.geo(ext(outer, 0.08, 0.012, 2, 14), "metal.dark", { p: [0, 0, z + dir * 0.04] });
  const lip = rrectShape(w + 0.3, h + 0.3, 0.26, cx, cy);
  lip.holes.push(rrectShape(w + 0.16, h + 0.16, 0.19, cx, cy));
  k.geo(ext(lip, 0.03, 6e-3, 1, 14), 13225686, { p: [0, 0, z + dir * 0.02] });
  k.mesh("window-glass", new BoxGeometry(w, h, 0.01), GLASS, { p: [cx, cy, z - dir * 0.03] });
}
function cables(k, pts, spread) {
  const looks = ["rubber.black", 3960752, 11552572];
  looks.forEach((look, i) => {
    const o = (i - 1) * spread;
    k.geo(tube(pts.map((p) => [p[0] + o, p[1] - Math.abs(o) * 0.4, p[2]]), 0.016, Math.max(12, pts.length * 6), 6), look);
  });
}
function wallGeo(k, base, ry, local, g, look, rx = 0) {
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  if (rx) g.rotateX(rx);
  k.geo(g, look, { p: [base[0] + local[0] * c + local[2] * s, base[1] + local[1], base[2] - local[0] * s + local[2] * c], r: [0, ry, 0] });
}
function rail(k, base, ry, len, vertical = false) {
  const half = len / 2 - 0.03;
  const at = (u, out) => vertical ? [0, u, out] : [u, 0, out];
  for (const u of [-half, half]) {
    wallGeo(k, base, ry, at(u, 6e-3), rbox(0.06, 0.06, 0.012, 0.01), "metal.dark");
    wallGeo(k, base, ry, at(u, 0.035), new CylinderGeometry(0.011, 0.014, 0.05, 8), "metal.brushed", Math.PI / 2);
  }
  const g = new CylinderGeometry(0.017, 0.017, len, 10);
  if (!vertical) g.rotateZ(Math.PI / 2);
  wallGeo(k, base, ry, at(0, 0.065), g, "paint.accent");
  const grip = new CylinderGeometry(0.021, 0.021, len * 0.45, 10);
  if (!vertical) grip.rotateZ(Math.PI / 2);
  wallGeo(k, base, ry, at(0, 0.065), grip, "rubber.grip");
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  return [base[0] + 0.065 * s, base[1], base[2] + 0.065 * c];
}
function hatch(k, base, ry, ok, w = 0.58, h = 0.76) {
  wallGeo(k, base, ry, [0, 0, 0.012], rbox(w + 0.06, h + 0.06, 0.024, 0.02), "metal.dark");
  wallGeo(k, base, ry, [0, 0, 0.03], rbox(w, h, 0.03, 0.02), 13883615);
  for (let i = 0; i < 5; i++) wallGeo(k, base, ry, [0, -0.12 + i * 0.045, 0.047], new BoxGeometry(w * 0.55, 0.018, 6e-3), "paint.dark");
  wallGeo(k, base, ry, [0, h / 2 - 0.12, 0.047], new BoxGeometry(w * 0.7, 0.045, 6e-3), "paint.accent");
  for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) wallGeo(k, base, ry, [x * (w / 2 - 0.035), y * (h / 2 - 0.035), 0.047], new CylinderGeometry(0.011, 0.011, 6e-3, 8), "metal.chrome", Math.PI / 2);
  wallGeo(k, base, ry, [-w / 2 + 0.14, h / 2 - 0.055, 0.047], new BoxGeometry(0.17, 0.04, 4e-3), "paper.white");
  wallGeo(k, base, ry, [w / 2 - 0.07, h / 2 - 0.055, 0.05], new SphereGeometry(0.016, 8, 6), ok ? "glow.ok" : "glow.bad");
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  return [base[0] + 0.05 * s, base[1], base[2] + 0.05 * c];
}
function board(k, p, ry) {
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  const at = (x, y, z) => [p[0] + x * c + z * s, p[1] + y, p[2] - x * s + z * c];
  k.geo(new BoxGeometry(0.16, 8e-3, 0.14), 2062906, { p: at(0, 4e-3, 0), r: [0, ry, 0] });
  for (const [x, z, w] of [[-0.04, -0.02, 0.04], [0.03, 0.02, 0.03], [0.04, -0.035, 0.02]]) k.geo(new BoxGeometry(w, 6e-3, w), "plastic.dark", { p: at(x, 0.011, z), r: [0, ry, 0] });
  k.geo(new BoxGeometry(0.12, 9e-3, 0.012), "metal.gold", { p: at(0, 45e-4, 0.066), r: [0, ry, 0] });
}
function display(k, base, ry) {
  wallGeo(k, base, ry, [0, 0, 0.02], rbox(0.74, 0.46, 0.04, 0.02), "plastic.dark");
  wallGeo(k, base, ry, [0, 0, 0.041], new BoxGeometry(0.66, 0.38, 4e-3), colorMat(997978, "glow"));
  for (let i = 0; i < 4; i++) wallGeo(k, base, ry, [-0.2 + i * 0.06, -0.08 + i % 3 * 0.04, 0.045], new BoxGeometry(0.035, 0.1 + i % 3 * 0.08, 3e-3), "glow.interact");
  wallGeo(k, base, ry, [0.15, 0.1, 0.045], new BoxGeometry(0.22, 0.02, 3e-3), "glow.ok");
  wallGeo(k, base, ry, [0.15, 0.05, 0.045], new BoxGeometry(0.16, 0.02, 3e-3), "glow.interact");
  wallGeo(k, base, ry, [0.15, 0, 0.045], new BoxGeometry(0.19, 0.02, 3e-3), "glow.hot");
}
function restOn(obj, y) {
  if (!obj) return;
  obj.updateMatrixWorld(true);
  const b = new Box3().setFromObject(obj);
  if (b.isEmpty()) return;
  obj.position.y += y - b.min.y;
  obj.updateMatrixWorld(true);
}
function chute(k, base, ry, w = 0.6, h = 0.46) {
  wallGeo(k, base, ry, [0, 0, 0.012], rbox(w + 0.16, h + 0.16, 0.024, 0.03), "metal.dark");
  wallGeo(k, base, ry, [0, 0, 0.03], rbox(w + 0.06, h + 0.06, 0.03, 0.025), "paint.accent");
  for (let i = 0; i < 6; i++) wallGeo(k, base, ry, [-w / 2 + 0.05 + i * ((w - 0.1) / 5), -h / 2 - 0.015, 0.047], new BoxGeometry(0.035, 0.02, 4e-3), "paint.dark");
  wallGeo(k, base, ry, [0, 0, 0.035], new BoxGeometry(w, h, 0.034), VOID);
  const flap = rbox(w - 0.05, h * 0.5, 0.012, 6e-3);
  flap.translate(0, -h * 0.25, 0);
  wallGeo(k, base, ry, [0, h / 2 - 0.02, 0.058], flap, 13225686, -0.55);
  wallGeo(k, base, ry, [0, -h / 2 + 0.03, 0.054], new BoxGeometry(w - 0.08, 0.014, 6e-3), "glow.interact");
  wallGeo(k, base, ry, [-0.06, h / 2 + 0.13, 0.03], new BoxGeometry(0.26, 0.06, 6e-3), "paper.white");
  for (let i = 0; i < 4; i++) wallGeo(k, base, ry, [-0.15 + i * 0.06, h / 2 + 0.13, 0.034], new BoxGeometry(0.04, 0.03, 3e-3), "paint.dark");
  wallGeo(k, base, ry, [0.16, h / 2 + 0.13, 0.04], new SphereGeometry(0.018, 8, 6), "glow.ok");
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  return [base[0] + 0.06 * s, base[1], base[2] + 0.06 * c];
}
function gantry(k, z) {
  for (const x of [-0.62, 0.62]) k.geo(rod([x, H - 0.04, z], [x, 2.2, z], 0.014, 0.014, 8), "metal.brushed");
  k.geo(rbox(1.5, 0.07, 0.14, 0.015), "metal.dark", { p: [0, 2.18, z] });
  k.geo(new BoxGeometry(1.3, 0.012, 0.07), LIGHT, { p: [0, 2.142, z] });
  for (const x of [-0.7, 0.7]) k.geo(new BoxGeometry(0.1, 0.075, 0.145), "paint.accent", { p: [x, 2.18, z] });
  for (const x of [-0.42, 0.42]) k.geo(new SphereGeometry(0.014, 8, 6), x < 0 ? "glow.ok" : "glow.hot", { p: [x, 2.215, z + 0.072] });
}
function porthole(k, c, r) {
  const outer = rrectShape(2 * r + 0.08, 2 * r + 0.08, r + 0.04, c[0], c[1]);
  outer.holes.push(rrectShape(2 * r, 2 * r, r, c[0], c[1]));
  k.geo(ext(outer, 0.09, 8e-3, 2, 24), "metal.dark", { p: [0, 0, c[2] + 0.045] });
  const disc = new CylinderGeometry(r, r, 0.01, 24);
  disc.rotateX(Math.PI / 2);
  k.geo(disc, colorMat(132108, "glow"), { p: [c[0], c[1], c[2] + 5e-3] });
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4 + 0.3;
    const d = r * (0.35 + i * 37 % 10 / 16);
    k.geo(new BoxGeometry(4e-3, 4e-3, 2e-3), "glow.ok", { p: [c[0] + Math.cos(a) * d, c[1] + Math.sin(a) * d, c[2] + 0.011] });
  }
  const pr = r * 0.42;
  const pc = [c[0] - r * 0.25, c[1] - r * 0.2, c[2] + 0.02 + pr];
  k.asset("planet", { p: [pc[0], pc[1] - pr, pc[2]] }, { variant: "earth", params: { r: pr }, state: { nameplate: false } });
  k.mesh("porthole-glass", new CylinderGeometry(r, r, 6e-3, 24).rotateX(Math.PI / 2), GLASS, { p: [c[0], c[1], c[2] + 0.085] });
  return pc;
}
function buildMr(k) {
  const W = 1.3;
  const fz = -0.14;
  k.geo(rbox(W + 0.1, 0.05, 0.5, 0.01), "metal.dark", { p: [0, 0.025, 0] });
  for (const x of [-W / 2, W / 2]) k.geo(rbox(0.06, 1.85, 0.06, 0.01), "metal.brushed", { p: [x, 0.95, -0.17] });
  k.geo(rbox(W - 0.06, 1.8, 0.04, 0.01), 15330802, { p: [0, 0.95, -0.16] });
  k.geo(rbox(W - 0.1, 1.7, 0.02, 0.01), 4870492, { p: [0, 0.95, -0.19] });
  for (let i = 0; i < 6; i++) k.geo(new BoxGeometry(W - 0.2, 0.03, 0.012), "metal.dark", { p: [0, 0.3 + i * 0.28, -0.205] });
  cables(k, [[-0.4, 1.7, -0.215], [-0.3, 1.2, -0.23], [-0.42, 0.6, -0.23], [-0.35, 0.1, -0.215]], 0.03);
  k.geo(new BoxGeometry(W - 0.2, 0.02, 0.012), LIGHT, { p: [0, 1.84, fz + 6e-3] });
  k.geo(new CylinderGeometry(0.02, 0.02, W, 8), "paint.accent", { p: [0, 1.9, -0.17], r: [0, 0, Math.PI / 2] });
  const work = k.asset("stationPanel", { p: [-0.22, 1.12, fz] }, { variant: "broken" });
  const slot = anchor(work, "boardSlot", [-0.22, 1.5, -0.08]);
  k.spot("work", slot);
  k.spot("boardSlot", slot);
  k.spotList("panels", [anchor(work, "face", [-0.22, 1.5, -0.05])]);
  const pc = porthole(k, [0.36, 1.64, fz], 0.14);
  k.spot("window", [0.36, 1.64, fz + 0.05]);
  k.spot("planet", pc);
  const vent = k.asset("airLeakVent", { p: [0.36, 1.06, fz] });
  k.spot("leak", anchor(vent, "leak", [0.36, 1.3, -0.05]));
  k.spotList("handrails", [rail(k, [0.36, 0.8, fz], 0, 0.22, true)]);
  const sy = 0.6;
  k.geo(rbox(W - 0.1, 0.03, 0.28, 8e-3), "metal.brushed", { p: [0, sy, 0] });
  k.geo(rbox(W - 0.1, 0.035, 0.012, 4e-3), "metal.dark", { p: [0, sy + 0.028, 0.138] });
  for (const x of [-0.5, 0.5]) k.geo(rod([x, sy - 0.01, 0.1], [x, sy - 0.25, fz], 0.012), "metal.dark");
  const top = sy + 0.015;
  restOn(k.asset("repairTool", { p: [-0.35, top, 0], ry: -1.3 }, { variant: "welder" }), top);
  restOn(k.asset("wrench", { p: [-0.05, top, 0.03], rx: -Math.PI / 2, ry: 1.2 }), top);
  board(k, [0.14, top, 0], 0.1);
  board(k, [0.17, top + 9e-3, 0.01], -0.15);
  k.spot("tools", [-0.2, top, 0]);
  k.spot("boards", [0.15, top + 0.02, 0]);
  const deb = [[0.42, top, 0.04], [0.52, top, -0.03]];
  restOn(k.asset("spaceDebris", { p: deb[0], ry: 0.7 }, { variant: "can", seed: k.seed }), top);
  restOn(k.asset("spaceDebris", { p: deb[1], ry: 2.1 }, { variant: "bolt", seed: k.seed + 1 }), top);
  k.spotList("debris", deb);
  k.spot("chute", chute(k, [-0.28, 0.3, fz], 0, 0.36, 0.26));
  k.spot("airlock", hatch(k, [0.3, 0.3, fz], 0, true, 0.36, 0.34));
  k.spot("player", [0, 0, 0.95], Math.PI);
  k.spot("customer", [-0.85, 0, 0.6], 2.2);
  k.spotList("queue", [[-1.3, 0, 1], [-1.6, 0, 1.6]]);
  k.spot("ui", [0.95, 1.45, 0.25]);
  k.hemi(15003391, 4211788, 1);
  k.sun(16185855, 1.6, [0.4, 1, 0.6], { span: 2 });
}
const stationInterior = {
  stationInterior: {
    desc: "Space-station corridor module: octagonal white panelled hull with gunmetal ring frames, glowing light coves, deck plates, handrails and handholds, service wall panels with hatches (one broken at the work bulkhead), tool tray with spare circuit boards, air-leak vent, trash chute, cargo crates, airlock hatch at the far end, floating junk, and an observation window onto Earth and the stars",
    tags: ["space", "station", "spaceship", "interior", "corridor", "sci-fi", "repair", "zero-g", "astronaut", "iss", "module", "indoor"],
    theme: "space",
    size: [3.2, 9],
    spots: {
      player: "standing on the deck facing the service bulkhead (1.2 m back)",
      work: "broken service panel on the end bulkhead (its board slot)",
      customer: "crewmate standing left of the player by the window",
      queue: "crew waiting down the corridor (feet on the deck)",
      ui: "left of the work panel in front of the side wall, eye height",
      panels: "face points of the service panels with working hatches (work panel first)",
      boardSlot: "card slot of the broken panel (+Z out of the wall)",
      tools: "tool tray top under the work panel",
      boards: "spare circuit boards on the tool tray",
      leak: "air leak on the right-wall vent",
      chute: "trash chute opening on the left wall",
      debris: "floating junk positions in the corridor air (list)",
      window: "centre of the observation window",
      planet: "centre of the planet seen through the window",
      airlock: "airlock hatch doorway at the far end of the corridor",
      handrails: "handrail / handhold grip points (list)"
    },
    build(k) {
      if (k.mr) {
        buildMr(k);
        return;
      }
      const D = k.d;
      const front = -D / 2;
      const rear = D / 2;
      const pz = front + 1.2;
      k.ceiling(H);
      k.flatGround("vc.satin", DECK * 2, D, tileFloor(DECK * 2, D, { tile: [0.7, 0.5], colors: [5922922, 6449267, 5659750], grout: 1974567, gap: 0.012, seed: k.seed }));
      for (const s of [-1, 1]) k.geo(new BoxGeometry(0.06, 0.015, D), "paint.accent", { p: [s * (DECK - 0.05), 8e-3, 0] });
      const nb = Math.max(4, Math.round(D / 1.5));
      const bl = D / nb;
      for (let i = 0; i < nb; i++) bay(k, front + i * bl, front + (i + 1) * bl, i);
      for (let i = 0; i <= nb; i++) ringFrame(k, front + i * bl + (i === 0 ? 0.08 : i === nb ? -0.08 : 0));
      k.solid([0.2, H, D], [-WALL - 0.1, H / 2, 0]);
      k.solid([0.2, H, D], [WALL + 0.1, H / 2, 0]);
      k.solid([WALL * 2, H, 0.2], [0, H / 2, front - 0.1]);
      k.solid([WALL * 2, H, 0.2], [0, H / 2, rear + 0.1]);
      k.solid([0.55, LOW, D], [-(DECK + WALL) / 2, LOW / 2, 0]);
      k.solid([0.55, LOW, D], [(DECK + WALL) / 2, LOW / 2, 0]);
      k.geo(rbox(0.36, 0.05, D - 0.1, 0.01), "metal.brushed", { p: [0, H - 0.05, 0] });
      for (let z = front + 0.4; z < rear; z += 0.8) k.geo(new BoxGeometry(0.4, 0.06, 0.03), "metal.dark", { p: [0, H - 0.07, z] });
      const sag = [];
      for (let i = 0; i <= 12; i++) {
        const z = front + 0.1 + (D - 0.2) * i / 12;
        sag.push([0, H - 0.1 - 0.02 * Math.sin(i * 1.3), z]);
      }
      cables(k, sag, 0.04);
      for (const s of [-1, 1]) k.geo(rod([s * (WALL - 0.06), HIGH + 0.02, front], [s * (WALL - 0.06), HIGH + 0.02, rear], 0.03, 0.03, 8), "metal.brushed");
      const win = { cx: -0.6, cy: 1.42, w: 0.9, h: 0.78 };
      bulkhead(k, front, 1, [{ w: win.w, h: win.h, r: 0.12, cx: win.cx, cy: win.cy }]);
      windowBezel(k, win.cx, win.cy, win.w, win.h, front, 1);
      k.spot("window", [win.cx, win.cy, front]);
      k.geo(rbox(2, 0.42, 0.04, 0.01), 5923438, { p: [0, 0.23, front + 0.03] });
      for (let i = 0; i < 5; i++) k.geo(new BoxGeometry(1.2, 0.02, 0.01), "metal.dark", { p: [0, 0.13 + i * 0.05, front + 0.055] });
      k.geo(rbox(1.6, 0.06, 0.05, 0.01), "metal.dark", { p: [0, 2.22, front + 0.03] });
      k.geo(new BoxGeometry(1.4, 0.03, 0.02), LIGHT, { p: [0, 2.22, front + 0.06] });
      const work = k.asset("stationPanel", { p: [0.32, 1, front + 0.02] }, { variant: "broken" });
      const slot = anchor(work, "boardSlot", [0.32, 1.4, front + 0.06]);
      k.spot("work", slot);
      k.spot("boardSlot", slot);
      const panels = [anchor(work, "face", [0.32, 1.4, front + 0.1])];
      panels.push(hatch(k, [1.12, 1.4, front + 0.02], 0, true, 0.56, 0.76));
      const trayY = 0.92;
      const trayZ = front + 0.17;
      k.geo(rbox(1.5, 0.03, 0.3, 8e-3), "metal.brushed", { p: [0.7, trayY, trayZ] });
      k.geo(rbox(1.5, 0.04, 0.015, 5e-3), "metal.dark", { p: [0.7, trayY + 0.03, trayZ + 0.15] });
      for (const x of [0.05, 1.35]) k.geo(rod([x, trayY - 0.01, trayZ + 0.12], [x, trayY - 0.28, front + 0.02], 0.012), "metal.dark");
      const trayTop = trayY + 0.015;
      restOn(k.asset("repairTool", { p: [0.36, trayTop, trayZ + 0.02], ry: -1.35 }, { variant: "welder" }), trayTop);
      restOn(k.asset("wrench", { p: [0.68, trayTop, trayZ + 0.04], rx: -Math.PI / 2, ry: 1.2 }, { variant: "adjustable" }), trayTop);
      board(k, [0.95, trayY + 0.015, trayZ - 0.01], 0.15);
      board(k, [1.17, trayY + 0.015, trayZ + 0.01], -0.2);
      board(k, [1.06, trayY + 0.024, trayZ + 0], 0.05);
      k.spot("tools", [0.5, trayY + 0.02, trayZ]);
      k.spot("boards", [1.06, trayY + 0.04, trayZ]);
      const grips = [];
      for (let i = 0; i < nb; i++) {
        const zc = front + (i + 0.5) * bl;
        for (const s of [-1, 1]) {
          if (i === 1 && s < 0) continue;
          const ry = -s * Math.PI / 2;
          if (i === 0 && s > 0) {
            grips.push(rail(k, [s * (WALL - 0.035), 1.62, zc + 0.35], ry, 0.24, true));
            continue;
          }
          grips.push(rail(k, [s * (WALL - 0.035), 1.02, zc], ry, 0.6));
        }
      }
      for (const [x, y] of [[-0.05, 1.98], [0.75, 1.98], [win.cx, win.cy - win.h / 2 - 0.22]]) grips.push(rail(k, [x, y, front + 0.01], 0, 0.26));
      grips.push(rail(k, [win.cx - win.w / 2 - 0.22, win.cy, front + 0.01], 0, 0.3, true));
      k.spotList("handrails", grips);
      for (const s of [-1, 1]) k.geo(new BoxGeometry(0.012, 0.05, D - 0.3), 3963080, { p: [s * (WALL - 0.04), 1.86, 0] });
      for (let i = 2; i < nb; i++) {
        const zc = front + (i + 0.5) * bl;
        const s = i % 2 === 0 ? 1 : -1;
        const hp = hatch(k, [s * (WALL - 0.035), 1.45, zc + s * 0.25], -s * Math.PI / 2, i !== 3, 0.5, 0.5);
        if (i <= 3) panels.push(hp);
      }
      k.spotList("panels", panels);
      wallGeo(k, [WALL - 0.035, 1.3, front + 0.85], -Math.PI / 2, [0, 0, 6e-3], rbox(0.52, 0.72, 0.012, 0.02), 3817545);
      const vent = k.asset("airLeakVent", { p: [WALL - 0.045, 1.22, front + 0.85], ry: -Math.PI / 2 });
      k.spot("leak", anchor(vent, "leak", [WALL - 0.15, 1.45, front + 0.85]));
      const chuteZ = front + 1.5 * bl;
      k.spot("chute", chute(k, [-WALL + 0.035, 1.05, chuteZ], Math.PI / 2));
      display(k, [WALL - 0.035, 1.4, front + 2.25], -Math.PI / 2);
      const bags = [[1, 0.78, front + 1.15, 0], [1, 0.74, front + 1.5, 1], [-1, 0.8, front + 3.2, 0], [1, 0.8, front + 5.9, 1]];
      if (k.density > 0.4) bags.push([-1, 0.76, front + 7.6, 1], [1, 0.78, front + 3.6, 0]);
      for (const [sx, y, z, v] of bags) {
        const x = sx * (WALL - 0.17);
        k.geo(rbox(0.26, 0.42, 0.34, 0.06), v ? 15262418 : 14278114, { p: [x, y, z], r: [0, 0, sx * 0.08] });
        k.geo(new BoxGeometry(0.27, 0.035, 0.35), v ? "paint.accent" : 3963080, { p: [x, y + 0.08, z], r: [0, 0, sx * 0.08] });
        k.geo(new BoxGeometry(0.18, 0.08, 4e-3), "paper.white", { p: [x - sx * 0.131, y - 0.08, z], r: [0, Math.PI / 2, 0] });
      }
      if (k.density > 0.4) {
        k.asset("scifiCrate", { p: [-DECK + 0.32, 0, front + 4.4], ry: Math.PI / 2 });
        for (const dz of [-0.2, 0.2]) k.geo(new BoxGeometry(0.66, 0.04, 0.012), "paint.accent", { p: [-DECK + 0.32, 0.6, front + 4.4 + dz] });
        display(k, [-WALL + 0.035, 1.4, front + 6.3], Math.PI / 2);
      }
      bulkhead(k, rear, -1, []);
      const lock = k.asset("airlockHatch", { p: [0, 0.35, rear - 0.16], ry: Math.PI }, { variant: "airlock" });
      k.spot("airlock", anchor(lock, "opening", [0, 1.1, rear - 0.2]));
      for (let i = 0; i < 8; i++) k.geo(new BoxGeometry(0.16, 0.06, 0.012), i % 2 ? "paint.dark" : "paint.accent", { p: [-0.56 + i * 0.16, 0.2, rear - 0.06], r: [0, 0, 0.5] });
      k.geo(new SphereGeometry(0.05, 10, 8), "glow.hot", { p: [0, 2.05, rear - 0.08] });
      const junk = [
        { v: "bolt", p: [0.85, 1.72, front + 0.75] },
        { v: "can", p: [0.45, 1.45, front + 2.9] },
        { v: "bolt", p: [-0.35, 1.68, front + 3.9] },
        { v: "panel", p: [0.05, 1.5, front + 5.6] },
        { v: "can", p: [-0.3, 1.32, front + 5.95] },
        { v: "satellite", p: [0.3, 1.62, front + 7.6] }
      ];
      if (k.density < 0.5) junk.splice(4, 1);
      const rot = junk.map(() => [k.range(-0.6, 0.6), k.range(0, Math.PI * 2)]);
      const objs = junk.map((j, i) => k.asset("spaceDebris", { p: j.p, rx: rot[i][0], ry: rot[i][1] }, { variant: j.v, seed: k.seed + i }));
      k.spotList("debris", junk.map((j) => j.p));
      k.animate((t) => {
        objs.forEach((o, i) => {
          if (!o) return;
          o.position.y = junk[i].p[1] + Math.sin(t * 0.6 + i * 1.9) * 0.05;
          o.rotation.x = rot[i][0] + t * 0.15 * (i % 2 ? 1 : -1);
        });
      });
      const g1 = front + 4.5;
      const g2 = front + 7;
      gantry(k, g1);
      gantry(k, g2);
      const droop = [];
      for (let i = 0; i <= 10; i++) {
        const f = i / 10;
        droop.push([0.25 + 0.15 * Math.sin(f * Math.PI), 2.17 - 0.2 * Math.sin(f * Math.PI), g1 + (g2 - g1) * f]);
      }
      cables(k, droop, 0.035);
      for (const f of [0.3, 0.7]) k.geo(new CylinderGeometry(0.06, 0.06, 0.03, 10), "paint.accent", { p: [0.25 + 0.15 * Math.sin(f * Math.PI), 2.17 - 0.2 * Math.sin(f * Math.PI), g1 + (g2 - g1) * f], r: [Math.PI / 2, 0, 0] });
      k.spot("player", [0.32, 0, pz], Math.PI);
      k.spot("customer", [-0.62, 0, pz + 0.35], k.yawTo([-0.62, 0, pz + 0.35], [0.32, 0, front]));
      k.spotList("queue", k.line([0, 0, pz + 1.5], [0.12, 0, 0.9], 3));
      k.spot("ui", [-1.2, 1.55, pz - 0.15]);
      const planetP = [-141, -232, front - 154];
      k.backdrop("planet", { p: planetP }, { variant: "earth", params: { r: 100 } });
      k.spot("planet", [planetP[0], planetP[1] + 100, planetP[2]]);
      k.stars(1800, 260, { size: 1.6 });
      k.sky(66056, 264732, 264732, 300);
      k.add(new Mesh(new SphereGeometry(4, 16, 12), new MeshBasicMaterial({ color: 16776176, fog: false })), { p: [-120, 30, front - 220] });
      k.env({ sky: 10467544, horizon: 4872816, ground: 2303532, background: 131850, fog: null, ibl: 0.4 });
      k.hemi(14214911, 9080986, 0.6);
      k.sun(16054527, 0.9, [0.25, 1, 0.35], { span: 5, target: [0, 0, front + 2] });
      k.lamp([0.1, 1.9, front + 1.1], 15398143, 0.9, 3.5, 1.8);
      k.lamp([win.cx, win.cy, front + 0.5], 7315711, 1.6, 3, 1.6);
      k.lamp([0, 1.75, g1 + 1.2], 16769212, 2, 5, 1.6);
    }
  }
};
export {
  stationInterior
};
