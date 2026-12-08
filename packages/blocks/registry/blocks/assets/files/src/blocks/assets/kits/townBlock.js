/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BoxGeometry, BufferAttribute, BufferGeometry, CircleGeometry, ConeGeometry, CylinderGeometry, IcosahedronGeometry, MeshBasicMaterial, PlaneGeometry } from "@iwsdk/core";
import { anchorPosition } from "../asset.js";
import { box, noise3, paint, rbox, rod } from "../core.js";
import { cyl, sphere } from "../geo.js";
import { tileFloor } from "../kit-ctx.js";
import { colorMat } from "../look.js";
import { labelPlate } from "../parts/controls.js";
const PI = Math.PI;
const VC = "vc.matte";
function vbox(w, h, d, c) {
  return paint(box(w, h, d), () => c);
}
function flatPaint(g, c) {
  const n = g.index ? g.toNonIndexed() : g;
  n.deleteAttribute("uv");
  n.computeVertexNormals();
  return paint(n, () => c);
}
function gablePrism(w, d, h, c) {
  const x0 = -w / 2;
  const x1 = w / 2;
  const z0 = -d / 2;
  const z1 = d / 2;
  const t = (a, b, cc) => [...a, ...b, ...cc];
  const L0 = [x0, 0, z0], L1 = [x0, 0, z1], LA = [x0, h, 0];
  const R0 = [x1, 0, z0], R1 = [x1, 0, z1], RA = [x1, h, 0];
  const pos = [...t(L0, L1, LA), ...t(R0, RA, R1), ...t(L1, R1, RA), ...t(L1, RA, LA), ...t(L0, LA, RA), ...t(L0, RA, R0)];
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.computeVertexNormals();
  return paint(g, () => c);
}
function lawn(size) {
  const seg = 36;
  const g = new PlaneGeometry(size, size, seg, seg).rotateX(-PI / 2);
  g.deleteAttribute("uv");
  const p = g.getAttribute("position");
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const n = 0.86 + 0.14 * noise3(x * 0.12, 0, z * 0.12, 7) + 0.06 * noise3(x * 0.6, 1, z * 0.6, 3);
    col[i * 3] = 0.42 * n;
    col[i * 3 + 1] = 0.64 * n;
    col[i * 3 + 2] = 0.28 * n;
  }
  g.setAttribute("color", new BufferAttribute(col, 3));
  return g;
}
const WALLS = [15853263, 12176816, 12375014, 15914378, 13137754, 16052714, 15254712];
const ROOFS = [10242610, 5791851, 4152906, 7031354, 11754042];
const DOORS = [3108510, 12728882, 3112280, 15905597, 3882834];
const TRIM = 16250092;
const GLASS = colorMat(7312309, "gloss");
function townHouse(k, hb, s) {
  const { w: W, d: D } = s;
  const P = 0.4;
  const FH = 2.8;
  const H = s.floors * FH;
  const y0 = P + H;
  hb.add(vbox(W + 0.2, P, D + 0.2, 10130828), VC, { p: [0, P / 2, 0] });
  hb.add(vbox(W, H, D, s.wall), VC, { p: [0, P + H / 2, 0] });
  if (s.floors === 2) hb.add(vbox(W + 0.08, 0.14, D + 0.08, s.trim), VC, { p: [0, P + FH, 0] });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) hb.add(vbox(0.2, H, 0.2, s.trim), VC, { p: [sx * (W / 2 - 0.06), P + H / 2, sz * (D / 2 - 0.06)] });
  const faces = [
    [hb.at({ p: [0, P, D / 2] }), W, true],
    [hb.at({ p: [0, P, -D / 2], r: [0, PI, 0] }), W, false],
    [hb.at({ p: [W / 2, P, 0], r: [0, PI / 2, 0] }), D, false],
    [hb.at({ p: [-W / 2, P, 0], r: [0, -PI / 2, 0] }), D, false]
  ];
  for (const [f, fw, front] of faces) {
    const cols = fw > 7 ? 3 : 2;
    for (let fl = 0; fl < s.floors; fl++)
      for (let c = 0; c < cols; c++) {
        const x = -fw / 2 + fw / cols * (c + 0.5);
        if (front && fl === 0 && (cols === 3 ? c === 1 : c === 0)) continue;
        const y = fl * FH + 1.45;
        const ww = 1;
        const wh = 1.3;
        f.add(vbox(ww + 0.16, wh + 0.16, 0.08, s.trim), VC, { p: [x, y, 0.03] });
        f.add(box(ww, wh, 0.04), GLASS, { p: [x, y, 0.06] });
        f.add(vbox(0.06, wh, 0.05, s.trim), VC, { p: [x, y, 0.08] });
        f.add(vbox(ww, 0.06, 0.05, s.trim), VC, { p: [x, y + 0.15, 0.08] });
        f.add(vbox(ww + 0.3, 0.07, 0.16, s.trim), VC, { p: [x, y - wh / 2 - 0.1, 0.08] });
        if (s.shutter !== void 0) for (const e of [-1, 1]) f.add(vbox(0.42, wh + 0.1, 0.04, s.shutter), VC, { p: [x + e * (ww / 2 + 0.3), y, 0.04] });
      }
  }
  const dx = W > 7 ? 0 : -W / 4;
  const zf = D / 2;
  hb.add(vbox(1.3, 2.4, 0.1, s.trim), VC, { p: [dx, P + 1.2, zf + 0.03] });
  hb.add(vbox(1, 2.2, 0.06, s.door), VC, { p: [dx, P + 1.1, zf + 0.07] });
  hb.add(vbox(0.7, 0.35, 0.03, 14280944), VC, { p: [dx, P + 1.85, zf + 0.11] });
  hb.add(box(0.07, 0.07, 0.06), "metal.brass", { p: [dx + 0.36, P + 1.05, zf + 0.12] });
  hb.add(vbox(1.8, P, 0.9, 10130828), VC, { p: [dx, P / 2, zf + 0.45] });
  hb.add(vbox(1.8, P / 2, 0.45, 10130828), VC, { p: [dx, P / 4, zf + 1.1] });
  hb.add(vbox(1.8, 0.1, 1, s.roofC), VC, { p: [dx, P + 2.75, zf + 0.5], r: [0.18, 0, 0] });
  for (const e of [-1, 1]) hb.add(vbox(0.1, 2.6, 0.1, s.trim), VC, { p: [dx + e * 0.8, P + 1.3, zf + 0.92] });
  const o = 0.35;
  let pad;
  let flatTop = false;
  if (s.roof === "gable") {
    const rh = D * 0.36;
    hb.add(gablePrism(W, D, rh, s.wall), VC, { p: [0, y0, 0] });
    const a = Math.atan2(rh, D / 2);
    const run = D / 2 + o;
    const L = run / Math.cos(a);
    for (const sz of [-1, 1]) hb.add(vbox(W + 2 * o, 0.16, L, s.roofC), VC, { p: [0, y0 + rh - run / 2 * Math.tan(a) + 0.1, sz * (run / 2)], r: [sz * a, 0, 0] });
    hb.add(vbox(W + 2 * o + 0.04, 0.14, 0.3, s.roofC - 1052688), VC, { p: [0, y0 + rh + 0.13, 0] });
    pad = [0, y0 + rh + 0.42, 0];
  } else if (s.roof === "hip") {
    const rh = D * 0.3;
    const hx = W / 2 + o;
    const hz = D / 2 + o;
    const top = 1.15;
    const g = new CylinderGeometry(top * Math.SQRT2, Math.SQRT2, rh, 4, 1).rotateY(PI / 4);
    g.scale(hx, 1, hz);
    const pos = g.getAttribute("position");
    for (let i = 0; i < pos.count; i++) if (pos.getY(i) > 0) {
      pos.setX(i, Math.sign(pos.getX(i)) * top);
      pos.setZ(i, Math.sign(pos.getZ(i)) * top);
    }
    hb.add(flatPaint(g, s.roofC), VC, { p: [0, y0 + rh / 2 + 0.05, 0] });
    pad = [0, y0 + rh + 0.06, 0];
    flatTop = true;
  } else {
    hb.add(vbox(W + 0.3, 0.3, D + 0.3, s.roofC), VC, { p: [0, y0 + 0.15, 0] });
    for (const sz of [-1, 1]) hb.add(vbox(W + 0.3, 0.45, 0.15, s.trim), VC, { p: [0, y0 + 0.45, sz * (D / 2 + 0.08)] });
    for (const sx of [-1, 1]) hb.add(vbox(0.15, 0.45, D + 0.3, s.trim), VC, { p: [sx * (W / 2 + 0.08), y0 + 0.45, 0] });
    hb.add(vbox(1.2, 0.7, 0.9, 12107462), VC, { p: [-W / 2 + 1.1, y0 + 0.65, -D / 2 + 0.9] });
    pad = [0, y0 + 0.31, 0];
    flatTop = true;
  }
  if (s.chimney && s.roof !== "flat") {
    const cx = W / 2 - 1.2;
    hb.add(vbox(0.6, 3.4, 0.6, 11031870), VC, { p: [cx, y0 + 1.4, -D * 0.2] });
    hb.add(vbox(0.75, 0.12, 0.75, 7038560), VC, { p: [cx, y0 + 3.15, -D * 0.2] });
  }
  return { pad, door: [dx, P, zf + 0.6], flatTop };
}
function lowTree(k, x, z, s) {
  k.geo(paint(cyl(0.16 * s, 2.2 * s, 6, 0.1 * s), () => 7031346), VC, { p: [x, 0, z] });
  const greens = [6265414, 6989903, 5540926];
  const blobs = [[0, 3, 0, 1.45], [0.75, 2.6, 0.3, 1], [-0.6, 2.75, -0.35, 1.1]];
  blobs.forEach(([bx, by, bz, br], i) => {
    const g = new IcosahedronGeometry(br * s, 1);
    const p = g.getAttribute("position");
    for (let j = 0; j < p.count; j++) {
      const f = 1 + 0.12 * noise3(p.getX(j) * 1.7 + x, p.getY(j) * 1.7, p.getZ(j) * 1.7 + z, 11);
      p.setXYZ(j, p.getX(j) * f, p.getY(j) * f * 0.9, p.getZ(j) * f);
    }
    k.geo(flatPaint(g, greens[((i + Math.round(x)) % 3 + 3) % 3]), VC, { p: [x + bx * s, by * s, z + bz * s] });
  });
}
function farHouse(hb, w, d, h, wall, roofC) {
  hb.add(vbox(w, h, d, wall), VC, { p: [0, h / 2, 0] });
  const rh = d * 0.38;
  hb.add(gablePrism(w, d, rh, wall), VC, { p: [0, h, 0] });
  const a = Math.atan2(rh, d / 2);
  const run = d / 2 + 0.3;
  for (const sz of [-1, 1]) hb.add(vbox(w + 0.5, 0.14, run / Math.cos(a), roofC), VC, { p: [0, h + rh - run / 2 * Math.tan(a) + 0.08, sz * (run / 2)], r: [sz * a, 0, 0] });
  for (const e of [-1, 1]) for (const fl of [0, 1]) hb.add(box(1, 1.2, 0.04), GLASS, { p: [e * w * 0.25, 1.5 + fl * 2.8, d / 2 + 0.02] });
}
function deliveryVan(k, x, z, ry) {
  const vb = k.b.at({ p: [x, 0.05, z], r: [0, ry, 0] });
  const body = 16052714;
  vb.add(vbox(2, 2, 3.6, body), VC, { p: [0, 1.4, 0.7] });
  vb.add(vbox(2, 1.25, 1.5, body), VC, { p: [0, 1, -1.85] });
  vb.add(vbox(2, 0.6, 0.9, body), VC, { p: [0, 1.9, -1.55] });
  vb.add(vbox(2.02, 0.3, 5.1, 3120790), VC, { p: [0, 1.15, -0.05] });
  vb.add(vbox(2.04, 0.22, 0.25, 3816514), VC, { p: [0, 0.5, -2.55] });
  vb.add(vbox(2.04, 0.22, 0.2, 3816514), VC, { p: [0, 0.5, 2.5] });
  vb.add(box(1.8, 0.62, 0.05), GLASS, { p: [0, 1.92, -2.02], r: [-0.35, 0, 0] });
  for (const sx of [-1, 1]) vb.add(box(0.05, 0.6, 1), GLASS, { p: [sx * 1.005, 1.9, -1] });
  for (const sx of [-1, 1]) for (const zz of [-1.75, 1.6]) {
    vb.add(cyl(0.38, 0.28, 12).rotateZ(PI / 2), "rubber.black", { p: [sx * 0.88, 0.38, zz] });
    vb.add(cyl(0.2, 0.3, 8).rotateZ(PI / 2), "metal.steel", { p: [sx * 0.88, 0.38, zz] });
  }
  for (const sx of [-1, 1]) vb.add(box(0.3, 0.14, 0.04), "glow.warm", { p: [sx * 0.7, 0.85, -2.62] });
  for (const sx of [-1, 1]) vb.add(box(0.2, 0.3, 0.04), "glow.bad", { p: [sx * 0.85, 0.95, 2.62] });
}
function parkedCar(k, x, z, ry, c) {
  const cb = k.b.at({ p: [x, 0.06, z], r: [0, ry, 0] });
  cb.add(vbox(1.75, 0.7, 4, c), VC, { p: [0, 0.65, 0] });
  cb.add(vbox(1.55, 0.6, 2.2, c), VC, { p: [0, 1.28, -0.35] });
  cb.add(box(1.5, 0.48, 0.05), GLASS, { p: [0, 1.28, 0.78], r: [0.5, 0, 0] });
  cb.add(box(1.5, 0.46, 0.05), GLASS, { p: [0, 1.28, -1.47], r: [-0.4, 0, 0] });
  for (const sx of [-1, 1]) cb.add(box(0.04, 0.42, 1.9), GLASS, { p: [sx * 0.78, 1.3, -0.35] });
  cb.add(vbox(1.8, 0.16, 0.12, 3816514), VC, { p: [0, 0.42, 2] });
  cb.add(vbox(1.8, 0.16, 0.12, 3816514), VC, { p: [0, 0.42, -2] });
  for (const sx of [-1, 1]) for (const zz of [-1.3, 1.3]) cb.add(cyl(0.32, 0.22, 10).rotateZ(PI / 2), "rubber.black", { p: [sx * 0.8, 0.32, zz] });
  for (const sx of [-1, 1]) cb.add(box(0.28, 0.12, 0.04), "glow.warm", { p: [sx * 0.6, 0.75, 2.01] });
}
function roofPad(k, at, num, onRidge, face) {
  const [x, y, z] = at;
  const S = 1.9;
  if (onRidge) for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.geo(rod([x + sx * 0.75, y - 0.06, z + sz * 0.62], [x + sx * 0.75, y - 0.75, z + sz * 0.62], 0.035, 0.035, 6), "metal.dark");
  k.geo(box(S, 0.08, S), "metal.dark", { p: [x, y - 0.04, z] });
  k.geo(box(S - 0.08, 0.02, S - 0.08), "paint.dark", { p: [x, y + 0.01, z] });
  k.geo(cyl(0.78, 0.012, 24), colorMat(16747050, "satin"), { p: [x, y + 0.02, z] });
  k.geo(cyl(0.66, 0.014, 24), "paint.dark", { p: [x, y + 0.02, z] });
  labelPlate(k.b.at({ p: [x, y + 0.036, z], r: [-PI / 2, 0, 0] }), { w: 0.8, h: 0.8, text: String(num), bg: 3027e3, fg: 16777215, plate: false });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.geo(sphere(0.05, 6, 4), "glow.ok", { p: [x + sx * (S / 2 - 0.08), y + 0.04, z + sz * (S / 2 - 0.08)] });
  const mx = x + 1.15;
  const mz = z + 0.3;
  const yaw = Math.atan2(face[0] - mx, face[2] - mz);
  k.geo(cyl(0.045, 1.95, 6), "metal.steel", { p: [mx, y - 0.1, mz] });
  labelPlate(k.b.at({ p: [mx, y + 2.05, mz], r: [0, yaw, 0] }), { w: 1.25, h: 1.25, text: String(num), bg: 16747050, fg: 1974052, plate: "paint.dark", t: 0.04 });
  k.geo(sphere(0.08, 6, 4), "glow.bad", { p: [mx, y + 2.7, mz] });
}
const townBlock = {
  townBlock: {
    desc: "Sunny suburban town block for drone delivery and city planning: a drone depot yard (launch pad on a plinth, charging pads, parcel table and racks, depot shed, delivery van) at a T-junction, real-scale streets with sidewalks and crossings, varied numbered houses with numbered roof landing pads, fenced front gardens, empty building lots, street trees and lamps, a city skyline under a blue sky",
    tags: ["town", "city", "suburb", "street", "houses", "neighbourhood", "drone", "delivery", "depot", "roads", "city builder", "planner", "taxi", "cab", "traffic", "city streets", "outdoor"],
    theme: "casual",
    size: [60, 60],
    spots: {
      player: "in the depot yard behind the launch pad, facing the town",
      work: "launch pad touchdown point on its plinth (0.9 m)",
      customer: "resident on the doorstep of house 1, facing the street",
      queue: "neighbours waiting on the sidewalk in front of house 1",
      ui: "left of the launch pad, eye height",
      pads: "numbered roof landing pads (pads[i] = house number i + 1, deck surface)",
      doors: "front doorsteps (doors[i] = house number i + 1, feet)",
      houses: "house footprint centres on the ground (houses[i] = house number i + 1)",
      lots: "empty building lots (ground centre, about 8 x 7 m) for placing new buildings",
      roads: "road centre points: T-junction, back crossroads, then road ends",
      launch: "all depot pads (main pad first, then the charging pads)",
      parcel: "parcel table top beside the launch pad",
      depot: "depot shed roller-door centre (feet)",
      overlook: "bird's-eye camera point above the depot looking over the block (not a standing spot)"
    },
    build(k) {
      const padZ = 8.2;
      const plinthH = 0.45;
      k.geo(rbox(1.7, plinthH, 1.7, 0.03), "stone.light", { p: [0, plinthH / 2, padZ] });
      k.geo(box(1.9, 0.02, 1.9), colorMat(16107594, "satin"), { p: [0, k.mr ? 0.01 : 0.06, padZ] });
      k.geo(paint(new BoxGeometry(1.72, 0.14, 1.72, 14, 1, 14), (x, _y, z) => Math.floor((x + z) * 4 + 20) % 2 ? 3027e3 : 16107594, true), "vc.satin", { p: [0, plinthH - 0.1, padZ] });
      const pad = k.asset("helipad", { p: [0, plinthH, padZ], ry: PI }, { variant: "drone" });
      pad?.updateMatrixWorld(true);
      const lz = pad ? anchorPosition(pad, "landingZone") : null;
      const work = lz ? [lz.x, lz.y, lz.z] : [0, 0.92, padZ];
      k.spot("work", work);
      k.spot("player", [0, k.mr ? 0 : 0.05, padZ + (k.mr ? 2.2 : 3.1)], PI);
      const tx = 1.42;
      const tz = padZ + 0.1;
      k.geo(rbox(0.9, 0.04, 0.7, 0.01), "metal.steel", { p: [tx, 0.88, tz] });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.geo(cyl(0.02, 0.86, 6), "metal.dark", { p: [tx + sx * 0.4, 0, tz + sz * 0.3] });
      k.geo(box(0.86, 0.02, 0.66), "metal.dark", { p: [tx, 0.25, tz] });
      k.asset("parcel", { p: [tx - 0.24, 0.9, tz + 0.18], ry: 0.3 }, { variant: "smallParcel", params: { text: "No. 1" } });
      k.asset("parcel", { p: [tx + 0.08, 0.9, tz - 0.08], ry: 0 }, { variant: "bigParcel", params: { text: "No. 4" } });
      k.spot("parcel", [tx - 0.24, 0.92, tz + 0.18]);
      k.spot("ui", [-1.5, 1.6, padZ + 0.2]);
      if (k.mr) {
        k.spot("customer", [-1.3, 0, padZ - 0.9], k.yawTo([-1.3, 0, padZ - 0.9], work));
        k.spotList("queue", [[-1.8, 0, padZ - 1.5], [-2.3, 0, padZ - 2]]);
        k.spotList("pads", [work]);
        k.spotList("doors", [[-1.3, 0, padZ - 0.9]]);
        k.spotList("houses", []);
        k.spotList("lots", []);
        k.spotList("roads", []);
        k.spotList("launch", [work]);
        k.spot("depot", [0, 0, padZ + 1]);
        k.spot("overlook", [0, 2, padZ + 2]);
        const shadow = new MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.28, depthWrite: false });
        k.mesh("padShadow", new CircleGeometry(1.35, 32).rotateX(-PI / 2), shadow, { p: [0, 4e-3, padZ] });
        const ts = new CircleGeometry(0.5, 24).rotateX(-PI / 2).scale(1.15, 1, 0.95);
        k.mesh("tableShadow", ts, shadow, { p: [tx, 3e-3, tz] });
        k.hemi(15398143, 9076848, 1);
        k.sun(16773592, 2, [0.5, 1, 0.4], { span: 3 });
        return;
      }
      const half = Math.max(30, Math.max(k.w, k.d) / 2);
      const R = half + 30;
      k.backdrop("skyDome", { p: [0, 0, 0] }, { variant: "day" });
      k.backdrop("horizonRing", { p: [0, 0, 0] }, { variant: "hills" });
      k.flatGround("vc.flat", R * 2 + 4, R * 2 + 4, lawn(R * 2 + 4));
      const AS = 4869460;
      const LANE = 3.2;
      const SW = 2;
      const zA = 0;
      const zB = -38;
      const road = (cx, cz, lx, lz2) => k.geo(vbox(lx, 0.06, lz2, AS), VC, { p: [cx, 0.03, cz] });
      road(0, zA, R * 2, LANE * 2);
      road(0, zB, R * 2, LANE * 2);
      road(0, (zA + -R) / 2, LANE * 2, R);
      const walkX = (x0, x1, z) => {
        k.geo(vbox(x1 - x0, 0.13, SW, 9407364), VC, { p: [(x0 + x1) / 2, 0.065, z] });
        k.geo(tileFloor(x1 - x0, SW - 0.16, { tile: [2, (SW - 0.16) / 2], colors: [13223098, 12762547, 13617856], grout: 9407364, gap: 0.03, seed: Math.round(z * 7) }), VC, { p: [(x0 + x1) / 2, 0.14, z] });
      };
      const walkZ = (z0, z1, x) => {
        k.geo(vbox(SW, 0.13, z1 - z0, 9407364), VC, { p: [x, 0.065, (z0 + z1) / 2] });
        k.geo(tileFloor(SW - 0.16, z1 - z0, { tile: [(SW - 0.16) / 2, 2], colors: [13223098, 12762547, 13617856], grout: 9407364, gap: 0.03, seed: Math.round(x * 5 + 3) }), VC, { p: [x, 0.14, (z0 + z1) / 2] });
      };
      const e = LANE;
      const e2 = LANE + SW;
      walkX(-R, R, zA + LANE + SW / 2);
      walkX(-R, -e, zA - LANE - SW / 2);
      walkX(e, R, zA - LANE - SW / 2);
      walkX(-R, -e, zB + LANE + SW / 2);
      walkX(e, R, zB + LANE + SW / 2);
      walkX(-R, -e, zB - LANE - SW / 2);
      walkX(e, R, zB - LANE - SW / 2);
      for (const sx of [-1, 1]) {
        walkZ(zB + e2, zA - e2, sx * (LANE + SW / 2));
        walkZ(-R, zB - e2, sx * (LANE + SW / 2));
      }
      const dashes = (x0, x1, z, alongX) => {
        for (let t = x0; t < x1 - 1.5; t += 6) {
          if (alongX) k.geo(vbox(3, 0.012, 0.14, 15911244), VC, { p: [t + 1.5, 0.066, z] });
          else k.geo(vbox(0.14, 0.012, 3, 15911244), VC, { p: [z, 0.066, t + 1.5] });
        }
      };
      dashes(-R, -e2, zA, true);
      dashes(e2, R, zA, true);
      dashes(-R, -e2, zB, true);
      dashes(e2, R, zB, true);
      dashes(zB + e2, zA - e2, 0, false);
      dashes(-R, zB - e2, 0, false);
      const zebra = (cx, cz, alongX) => {
        for (let i = 0; i < 8; i++) {
          const o = -LANE + 0.4 + i * 0.8;
          if (alongX) k.geo(vbox(0.45, 0.012, 2.6, 16052714), VC, { p: [cx + o, 0.066, cz] });
          else k.geo(vbox(2.6, 0.012, 0.45, 16052714), VC, { p: [cx, 0.066, cz + o] });
        }
      };
      zebra(0, zA - e2 - 1.6, true);
      zebra(-e2 - 1.6, zA, false);
      zebra(e2 + 1.6, zA, false);
      zebra(0, zB + e2 + 1.6, true);
      k.geo(vbox(LANE - 0.2, 0.012, 0.3, 16052714), VC, { p: [-LANE / 2, 0.066, zA - e2 - 3.3] });
      k.spotList("roads", [[0, 0.06, zA], [0, 0.06, zB], [-R, 0.06, zA], [R, 0.06, zA], [-R, 0.06, zB], [R, 0.06, zB], [0, 0.06, -R]]);
      const xs = [10.5, -10.5, 20.5, -20.5, 30.5, -30.5];
      const lotAt = /* @__PURE__ */ new Set(["0:20.5", "1:-20.5"]);
      const pads = [];
      const doors = [];
      const houses = [];
      const lots = [];
      let num = 0;
      const roofs = ["gable", "hip", "gable", "flat", "gable", "hip"];
      for (const row of [0, 1]) {
        for (const x of xs) {
          const dir = row === 0 ? 1 : -1;
          const front = row === 0 ? zA - e2 - 2.6 : zB + e2 + 2.6;
          const cz = front - dir * 4;
          const fz = row === 0 ? zA - e2 - 0.15 : zB + e2 + 0.15;
          const hedge = k.chance(0.4);
          for (const s of [-1, 1]) {
            const a = x + s * 0.8;
            const b = x + s * 4.6;
            const cxm = (a + b) / 2;
            const len = Math.abs(b - a);
            if (hedge) k.geo(paint(rbox(len, 0.8, 0.5, 0.12), (_x, y) => y > 0.2 ? 5212732 : 4158256), VC, { p: [cxm, 0.4, fz - dir * 0.15] });
            else {
              for (const ry2 of [0.35, 0.75]) k.geo(vbox(len, 0.07, 0.04, TRIM), VC, { p: [cxm, ry2, fz] });
              for (let t = 0; t <= len; t += 0.2) k.geo(vbox(0.08, 0.95, 0.025, TRIM), VC, { p: [Math.min(a, b) + t, 0.475, fz + 0.03 * dir] });
            }
          }
          if (lotAt.has(`${row}:${x}`)) {
            lots.push([x, 0, cz]);
            continue;
          }
          num++;
          const i = num + k.seed * 3;
          const spec = {
            w: 7.2 + i * 37 % 10 * 0.12,
            d: 6.6 + i * 53 % 7 * 0.15,
            floors: i % 5 === 3 ? 1 : 2,
            roof: roofs[i * 7 % roofs.length],
            wall: WALLS[i * 3 % WALLS.length],
            roofC: ROOFS[i * 2 % ROOFS.length],
            trim: TRIM,
            door: DOORS[i % DOORS.length],
            shutter: i % 3 === 0 ? DOORS[(i + 2) % DOORS.length] : void 0,
            chimney: i % 2 === 0
          };
          const ry = dir > 0 ? 0 : PI;
          const hb = k.b.at({ p: [x, 0, cz], r: [0, ry, 0] });
          const r = townHouse(k, hb, spec);
          const toW = (p) => [x + (dir > 0 ? p[0] : -p[0]), p[1], cz + (dir > 0 ? p[2] : -p[2])];
          const pw = toW(r.pad);
          roofPad(k, pw, num, !r.flatTop, [0, pw[1], padZ + 3]);
          pads.push([pw[0], pw[1] + 0.03, pw[2]]);
          const dw = toW(r.door);
          doors.push(dw);
          houses.push([x, 0, cz]);
          const pz0 = fz;
          const pz1 = dw[2] + dir * 0.6;
          k.geo(vbox(1.2, 0.05, Math.abs(pz1 - pz0), 12104358), VC, { p: [dw[0], 0.025, (pz0 + pz1) / 2] });
          const mbx = dw[0] + 1;
          k.geo(vbox(0.08, 1, 0.08, 5916214), VC, { p: [mbx, 0.5, fz - dir * 0.35] });
          k.geo(vbox(0.26, 0.24, 0.42, spec.door), VC, { p: [mbx, 1.1, fz - dir * 0.35] });
          k.geo(vbox(0.03, 0.14, 0.04, 14832191), VC, { p: [mbx + 0.14, 1.22, fz - dir * 0.3] });
        }
      }
      k.spotList("pads", pads);
      k.spotList("doors", doors);
      k.spotList("houses", houses);
      k.spotList("lots", lots);
      for (const [lx, , lzz] of lots) {
        k.geo(paint(new PlaneGeometry(8, 7, 8, 7).rotateX(-PI / 2), (x, _y, z) => noise3(x * 0.8, 0, z * 0.8, 5) > 0.55 ? 8217670 : 9401170), VC, { p: [lx, 0.02, lzz] });
        for (const sx of [-1, 1])
          for (const sz of [-1, 1]) {
            k.geo(vbox(0.06, 0.7, 0.06, 14993820), VC, { p: [lx + sx * 3.8, 0.35, lzz + sz * 3.3] });
            k.geo(vbox(0.08, 0.1, 0.08, 16738848), VC, { p: [lx + sx * 3.8, 0.72, lzz + sz * 3.3] });
          }
        for (const sz of [-1, 1]) k.geo(vbox(7.6, 0.012, 0.012, 16738848), VC, { p: [lx, 0.6, lzz + sz * 3.3] });
        for (const sx of [-1, 1]) k.geo(vbox(0.012, 0.012, 6.6, 16738848), VC, { p: [lx + sx * 3.8, 0.6, lzz] });
        const fz = lzz > zB / 2 ? 1 : -1;
        k.asset("signboard", { p: [lx + 2.2, 0, lzz + fz * 3.1], ry: fz > 0 ? 0 : PI }, { variant: "banner", params: { text: "BUILD HERE" } });
        const sx0 = lx - 1.6;
        const sz0 = lzz + fz * 3;
        for (const e3 of [-1.1, 1.1]) k.geo(vbox(0.12, 2.9, 0.12, 16052714), VC, { p: [sx0 + e3, 1.45, sz0] });
        labelPlate(k.b.at({ p: [sx0, 2.15, sz0 + fz * 0.07], r: [0, fz > 0 ? 0 : PI, 0] }), { w: 2.6, h: 1.3, text: `FOR SALE  PLOT ${lots.indexOf(lots.find((l) => l[0] === lx && l[2] === lzz)) + 1}`, bg: 12728882, fg: 16777215, plate: "paint.white", t: 0.04 });
      }
      for (let i = 0; i < 10; i++) {
        const x = -45 + i * 10 + k.range(-1, 1);
        if (Math.abs(x) < 5) continue;
        const w = 7 + k.rnd() * 1.5;
        farHouse(k.bg.at({ p: [x, 0, zB - e2 - 7], r: [0, 0, 0] }), w, 6.5, k.chance(0.5) ? 5.6 : 2.9, k.pick(WALLS), k.pick(ROOFS));
      }
      const yz0 = zA + e2 + 0.3;
      const yz1 = yz0 + 13;
      k.geo(tileFloor(26, yz1 - yz0, { tile: 2.5, colors: [12105134, 11578790, 12434099], grout: 9078656, gap: 0.03, seed: k.seed, h: 0.05 }), VC, { p: [0, 0.05, (yz0 + yz1) / 2] });
      for (const sx of [-1, 1]) k.geo(vbox(0.12, 0.012, 3.6, 15911244), VC, { p: [sx * 5.2, 0.056, padZ + 0.3] });
      for (const sz of [-1, 1]) k.geo(vbox(10.4, 0.012, 0.12, 15911244), VC, { p: [0, 0.056, padZ + 0.3 + sz * 1.8] });
      const launch = [work];
      for (const sx of [-1, 1]) {
        const px = sx * 3.7;
        const cp = k.asset("helipad", { p: [px, 0.05, padZ + 0.3], ry: PI }, { variant: "drone" });
        cp?.updateMatrixWorld(true);
        const a = cp ? anchorPosition(cp, "landingZone") : null;
        const lp = a ? [a.x, a.y, a.z] : [px, 0.5, padZ];
        launch.push(lp);
        if (sx > 0) k.asset("drone", { p: lp, ry: PI + 0.4 }, { variant: "delivery", state: { cargo: true, lights: true } });
      }
      k.spotList("launch", launch);
      const dz0 = yz1 - 4.8;
      const DW = 14;
      const DD = 4.6;
      const DH = 4.4;
      const shedZ = dz0 + DD / 2;
      k.bg.add(vbox(DW, DH, DD, 14672870), VC, { p: [0, DH / 2, shedZ] });
      for (let x = -DW / 2 + 0.15; x < DW / 2; x += 0.3) k.geo(vbox(0.07, DH - 0.4, 0.04, 12962769), VC, { p: [x, DH / 2 - 0.2, dz0 - 0.02] });
      k.geo(vbox(DW + 0.3, 0.4, DD + 0.3, 3120790), VC, { p: [0, DH + 0.2, shedZ] });
      for (const dx of [-4, 4]) {
        k.geo(vbox(3.2, 3.2, 0.06, 5264733), VC, { p: [dx, 1.6, dz0 - 0.05] });
        for (let y = 0.12; y < 3.1; y += 0.16) k.geo(vbox(3, 0.07, 0.03, 11186617), VC, { p: [dx, y, dz0 - 0.09] });
        k.geo(vbox(3.4, 0.22, 0.24, 5264733), VC, { p: [dx, 3.3, dz0 - 0.12] });
        for (const s of [-1, 1]) k.geo(paint(box(0.24, 1, 0.24), (_x, y) => Math.floor((y + 0.5) * 5) % 2 ? 3027e3 : 16107594, true), VC, { p: [dx + s * 1.85, 0.5, dz0 - 0.25] });
      }
      k.spot("depot", [-4, 0.05, dz0 - 0.6]);
      k.geo(vbox(1, 2.2, 0.06, 3120790), VC, { p: [0, 1.1, dz0 - 0.04] });
      k.geo(box(0.8, 0.5, 0.03), GLASS, { p: [0, 1.6, dz0 - 0.08] });
      for (const dx of [-1.6, 1.6]) k.geo(box(1.2, 0.8, 0.03), GLASS, { p: [dx, 1.6, dz0 - 0.03] });
      labelPlate(k.b.at({ p: [0, DH - 0.6, dz0 - 0.07], r: [0, PI, 0] }), { w: 6, h: 0.75, text: "TOWN DRONE DEPOT", bg: 3120790, fg: 16777215, plate: "paint.white", t: 0.04 });
      for (const dx of [-4.5, 3]) k.geo(vbox(1.6, 0.9, 1.2, 12107462), VC, { p: [dx, DH + 0.85, shedZ + 0.6] });
      k.geo(cyl(0.06, 3.2, 8), "metal.steel", { p: [5.5, DH + 0.4, shedZ - 1.2] });
      k.geo(sphere(0.12, 8, 6), "glow.bad", { p: [5.5, DH + 3.65, shedZ - 1.2] });
      for (let i = 0; i < 4; i++) k.geo(cyl(0.2 - i * 0.03, 0.3, 10, 0.17 - i * 0.03).rotateZ(PI / 2 + 0.25), i % 2 ? "paint.white" : colorMat(16747050, "satin"), { p: [5.5 - 0.15 - i * 0.29, DH + 3.3 - i * 0.075, shedZ - 1.2] });
      k.asset("shelf", { p: [-6.6, 0.05, dz0 - 0.35], ry: PI }, { variant: "rack", seed: 3 });
      const parcelBox = (x, y, z, w, h, d, ry) => {
        k.geo(vbox(w, h, d, 13016173), VC, { p: [x, y + h / 2, z], r: [0, ry, 0] });
        k.geo(vbox(w + 4e-3, 0.01, 0.06, 14268810), VC, { p: [x, y + h + 2e-3, z], r: [0, ry, 0] });
      };
      for (const [px, pz] of [[-7.5, padZ + 1.2], [-6.2, padZ + 1.6]]) {
        k.geo(vbox(1.2, 0.14, 1, 14204302), VC, { p: [px, 0.12, pz] });
        for (let ix = 0; ix < 2; ix++) for (let iz = 0; iz < 2; iz++) for (let iy = 0; iy < 3; iy++) if (iy < 2 || k.chance(0.5)) parcelBox(px - 0.28 + ix * 0.56, 0.19 + iy * 0.4, pz - 0.24 + iz * 0.48, 0.52, 0.38, 0.44, k.range(-0.08, 0.08));
      }
      k.geo(vbox(1.6, 0.06, 0.8, 12155976), VC, { p: [6.2, 0.92, padZ + 1.6] });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.geo(cyl(0.03, 0.9, 6), "metal.dark", { p: [6.2 + sx * 0.72, 0.05, padZ + 1.6 + sz * 0.32] });
      parcelBox(5.8, 0.95, padZ + 1.55, 0.4, 0.3, 0.3, 0.2);
      parcelBox(6.5, 0.95, padZ + 1.7, 0.3, 0.22, 0.25, -0.3);
      deliveryVan(k, 9.9, padZ + 2, 0);
      const RAIL = 15911244;
      for (const [a, b] of [[-13, 5.5], [10.5, 13]]) {
        for (let x = a; x <= b + 0.01; x += 2) k.geo(vbox(0.08, 1.05, 0.08, 4014408), VC, { p: [Math.min(x, b), 0.575, yz0 + 0.1] });
        for (const y of [0.55, 1.05]) k.geo(vbox(b - a, 0.07, 0.07, RAIL), VC, { p: [(a + b) / 2, y, yz0 + 0.1] });
      }
      for (const sx of [-1, 1]) {
        for (let z = yz0 + 0.1; z < yz1; z += 0.33) k.geo(vbox(0.035, 1.4, 0.035, 5922664), VC, { p: [sx * 13, 0.75, z] });
        for (const y of [0.1, 1.45]) k.geo(vbox(0.06, 0.06, yz1 - yz0, 4014408), VC, { p: [sx * 13, y, (yz0 + yz1) / 2] });
      }
      const lampPts = [];
      for (const x of [-25.5, -15.5, 15.5, 25.5]) lampPts.push([x, zA - e2 + 0.35], [x, zB + e2 - 0.35]);
      for (const z of [-11, -27]) lampPts.push([e2 - 0.35, z], [-e2 + 0.35, z]);
      lampPts.push([-11, zA + e2 - 0.35], [11, zA + e2 - 0.35]);
      for (const [lx, lzz] of lampPts) {
        k.geo(cyl(0.12, 0.4, 8), "metal.dark", { p: [lx, 0.14, lzz] });
        k.geo(cyl(0.06, 4.4, 8, 0.045), "metal.dark", { p: [lx, 0.14, lzz] });
        k.geo(sphere(0.22, 8, 6), "paint.white", { p: [lx, 4.75, lzz] });
        k.geo(cyl(0.1, 0.1, 8), "metal.dark", { p: [lx, 4.5, lzz] });
      }
      const rounds = [];
      const pines = [];
      for (const x of [-15.5, 15.5, -25.5, 25.5]) rounds.push({ p: [x + 2.5, 0, zA - e2 - 1.2], s: 1.1 + k.rnd() * 0.2, ry: k.rnd() * 6 });
      for (const x of [-21, -6, 6, 21]) lowTree(k, x + k.range(-1.5, 1.5), (zA + zB) / 2 + k.range(-1, 1), 1.2 + k.rnd() * 0.4);
      for (const [x, z] of [[-17, 9], [18, 8], [-24, 13]]) lowTree(k, x + k.range(-1, 1), z + k.range(-1, 1), 1.1 + k.rnd() * 0.5);
      for (let i = 0; i < k.n(20); i++) {
        const a = k.rnd() * PI * 2;
        const r = 38 + k.rnd() * 18;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        if (Math.abs(x) < 6 || Math.abs(z - zA) < 6 || Math.abs(z - zB) < 6) continue;
        const sc = 1.1 + k.rnd() * 0.6;
        const g = k.rnd() < 0.5 ? 4156988 : 4880960;
        k.bgGeo(vbox(0.35 * sc, 1.4 * sc, 0.35 * sc, 7031346), VC, { p: [x, 0.7 * sc, z] });
        k.bgGeo(flatPaint(new ConeGeometry(2 * sc, 3.6 * sc, 7), g), VC, { p: [x, 3 * sc, z], r: [0, k.rnd() * 6, 0] });
        k.bgGeo(flatPaint(new ConeGeometry(1.45 * sc, 2.8 * sc, 7), g + 395780), VC, { p: [x, 4.9 * sc, z], r: [0, k.rnd() * 6, 0] });
      }
      for (const [x, z] of [[-16, 15], [17, 16], [-20, 6.5], [21, 18], [-25, 17], [26, 6]]) pines.push({ p: [x, 0, z], s: 0.9 + k.rnd() * 0.4, ry: k.rnd() * 6 });
      k.instances("tree", rounds.slice(0, k.n(11, 4)), { variant: "round", seed: 4 });
      k.instances("tree", pines, { variant: "pine", seed: 7 });
      const bushes = [];
      for (const h of houses.slice(0, 5)) bushes.push({ p: [h[0] + 3, 0, h[2] + 4.6], s: 0.8, ry: k.rnd() * 6 });
      k.instances("bush", bushes, { variant: "green", seed: 2 });
      const CARS = [12728882, 3108510, 15262938, 4152906, 15905597];
      [[26, zA - LANE + 1.1, 0], [-6.5, zA - LANE + 1.1, 0], [-21, zA + LANE - 1.1, PI], [LANE - 1.1, -16, PI / 2], [-LANE + 1.1, -29, -PI / 2], [25, zB + LANE - 1.1, 0]].forEach(([x, z, ry], i) => parkedCar(k, x, z, ry + PI / 2, CARS[(i + k.seed) % CARS.length]));
      k.instances("crowdMember", [{ p: [14, 0.15, zA - e2 + 1], ry: -PI / 2 }, { p: [-13.5, 0.15, zA - e2 + 0.9], ry: PI / 2 }, { p: [e2 - 1, 0.15, -17], ry: PI }, { p: [-4.6, 0.15, zA + e2 - 0.55], ry: PI / 2 }], { variant: "marketGoer", seed: 5 });
      const d0 = doors[0] ?? [10.5, 0.4, -9];
      k.spot("customer", [d0[0], d0[1], d0[2]], 0);
      k.spotList("queue", [[d0[0] + 1.2, 0.15, zA - e2 + 0.9], [d0[0] + 2, 0.15, zA - e2 + 0.9], [d0[0] + 2.8, 0.15, zA - e2 + 0.9]]);
      k.spot("overlook", [0, 18, yz1 + 6]);
      k.env({ sky: 9356799, horizon: 14478584, ground: 8034906, background: 13625079, fog: { color: 14215670, near: 45, far: 150 }, ibl: 0.75 });
      k.hemi(14479359, 8030810, 0.85);
      k.sun(16773590, 2.4, [-0.5, 0.9, 0.45], { span: 45 });
    }
  }
};
export {
  townBlock
};
