/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BoxGeometry, BufferAttribute, CircleGeometry, Color, CylinderGeometry, ExtrudeGeometry, MeshBasicMaterial, PlaneGeometry, RingGeometry, ShadowMaterial, Shape, SphereGeometry } from "@iwsdk/core";
import { anchorPosition } from "../asset.js";
import { lathe, rbox } from "../core.js";
import { tileFloor } from "../kit-ctx.js";
import { colorMat } from "../look.js";
import { windowFrame } from "../parts/arch.js";
const MAT_W = 0.8;
const MAT_D = 0.52;
const PIECE_COLORS = [14173487, 3112912, 15909424, 4103762];
function meepleGeo() {
  const s = new Shape();
  s.moveTo(-0.011, 0);
  s.lineTo(-4e-3, 0);
  s.lineTo(0, 6e-3);
  s.lineTo(4e-3, 0);
  s.lineTo(0.011, 0);
  s.lineTo(7e-3, 0.012);
  s.lineTo(0.012, 0.015);
  s.quadraticCurveTo(0.013, 0.018, 9e-3, 0.018);
  s.lineTo(5e-3, 0.0175);
  s.quadraticCurveTo(75e-4, 0.025, 0, 0.025);
  s.quadraticCurveTo(-75e-4, 0.025, -5e-3, 0.0175);
  s.lineTo(-9e-3, 0.018);
  s.quadraticCurveTo(-0.013, 0.018, -0.012, 0.015);
  s.lineTo(-7e-3, 0.012);
  s.closePath();
  const g = new ExtrudeGeometry(s, { depth: 8e-3, bevelEnabled: true, bevelThickness: 1e-3, bevelSize: 8e-4, bevelSegments: 1, curveSegments: 4 });
  g.deleteAttribute("uv");
  g.translate(0, 8e-4, -4e-3);
  return g;
}
function die(k, p, ry, face, body, pip) {
  const s = 0.016;
  k.geo(rbox(s, s, s, 25e-4), colorMat(body, "gloss"), { p: [p[0], p[1] + s / 2, p[2]], r: [0, ry, 0] });
  const o = 42e-4;
  const layouts = {
    1: [[0, 0]],
    2: [[-o, -o], [o, o]],
    3: [[-o, -o], [0, 0], [o, o]],
    4: [[-o, -o], [o, o], [-o, o], [o, -o]],
    5: [[-o, -o], [o, o], [-o, o], [o, -o], [0, 0]],
    6: [[-o, -o], [o, o], [-o, o], [o, -o], [-o, 0], [o, 0]]
  };
  const c = Math.cos(ry);
  const sn = Math.sin(ry);
  for (const [x, z] of layouts[face] ?? layouts[1]) {
    k.geo(new CylinderGeometry(16e-4, 16e-4, 8e-4, 6), colorMat(pip, "matte"), { p: [p[0] + x * c + z * sn, p[1] + s + 1e-4, p[2] - x * sn + z * c] });
  }
}
function playMat(k, cx, y, cz) {
  const t = 6e-3;
  k.geo(rbox(MAT_W + 0.04, t, MAT_D + 0.04, 19e-4), colorMat(1714732, "matte"), { p: [cx, y + t / 2, cz] });
  const felt = tileFloor(MAT_W, MAT_D, { tile: MAT_D / 8, colors: [3109993, 2845537, 3308143], grout: 1522486, gap: 4e-3, h: 6e-3, seed: k.seed + 11 });
  const top = y + t + 6e-3;
  k.geo(felt, "vc.matte", { p: [cx, top, cz] });
  const stitch = colorMat(15260080, "matte");
  const bw = 6e-3;
  const sy = top + 6e-4;
  const inset = 0.022;
  k.geo(new BoxGeometry(MAT_W - inset * 2, 1e-3, bw), stitch, { p: [cx, sy, cz - MAT_D / 2 + inset] });
  k.geo(new BoxGeometry(MAT_W - inset * 2, 1e-3, bw), stitch, { p: [cx, sy, cz + MAT_D / 2 - inset] });
  k.geo(new BoxGeometry(bw, 1e-3, MAT_D - inset * 2), stitch, { p: [cx - MAT_W / 2 + inset, sy, cz] });
  k.geo(new BoxGeometry(bw, 1e-3, MAT_D - inset * 2), stitch, { p: [cx + MAT_W / 2 - inset, sy, cz] });
  const zs = MAT_D / 8 * 1.7;
  PIECE_COLORS.forEach((col, i) => {
    const zx = (i % 2 ? 1 : -1) * (MAT_W / 2 - inset - zs / 2 - 8e-3);
    const zz = (i < 2 ? -1 : 1) * (MAT_D / 2 - inset - zs / 2 - 8e-3);
    k.geo(new BoxGeometry(zs, 8e-4, zs), colorMat(new Color(col).lerp(new Color(3109993), 0.35).getHex(), "matte"), { p: [cx + zx, sy, cz + zz] });
  });
  const gold = colorMat(14267482, "satin");
  k.geo(new RingGeometry(0.075, 0.082, 40), gold, { p: [cx, sy, cz], r: [-Math.PI / 2, 0, 0] });
  k.geo(new RingGeometry(0.03, 0.034, 28), gold, { p: [cx, sy, cz], r: [-Math.PI / 2, 0, 0] });
  return top;
}
function tabletopSet(k, cx, y, cz, extras) {
  const top = playMat(k, cx, y, cz);
  const tx = cx + MAT_W / 2 + 0.21;
  const tz = cz + 0.02;
  const tray = k.asset("plate", { p: [tx, y, tz], ry: Math.PI / 2 - 0.12 }, { variant: "tray" });
  tray?.updateMatrixWorld(true);
  const ta = tray && anchorPosition(tray, "top");
  const ty = ta ? ta.y : y + 0.015;
  const mg = meepleGeo();
  PIECE_COLORS.forEach((col, i) => {
    for (let j = 0; j < 3; j++) k.geo(mg.clone(), colorMat(col, "satin"), { p: [tx - 0.07 + j * 0.028, ty, tz - 0.15 + i * 0.04], r: [0, 0.2 * (j - 1), 0] });
  });
  die(k, [tx + 0.06, ty, tz - 0.12], 0.3, 5, 16052196, 2105376);
  die(k, [tx + 0.085, ty, tz - 0.09], -0.5, 3, 13119530, 16777215);
  die(k, [tx + 0.055, ty, tz - 0.075], 0.9, 6, 16052196, 2105376);
  const back = colorMat(8006202, "satin");
  k.geo(rbox(0.064, 0.016, 0.09, 3e-3), "paper.white", { p: [tx + 0.03, ty + 8e-3, tz + 0.08], r: [0, 0.15, 0] });
  k.geo(rbox(0.064, 12e-4, 0.09, 6e-4), back, { p: [tx + 0.03, ty + 0.0166, tz + 0.08], r: [0, 0.15, 0] });
  k.geo(rbox(0.064, 12e-4, 0.09, 6e-4), back, { p: [tx - 0.05, ty + 1e-3, tz + 0.1], r: [0, -0.35, 0] });
  const cell = MAT_D / 8;
  const pieces = [];
  for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) pieces.push([cx + (c - 1.5) * cell * 2.5, top, cz + (r ? 1 : -1) * cell * 2.5]);
  [[0, 0], [1, 2], [2, 5], [3, 7]].forEach(([ci, pi]) => {
    const p = pieces[pi];
    k.geo(mg.clone(), colorMat(PIECE_COLORS[ci], "satin"), { p: [p[0], top, p[2]], r: [0, 0.4 * ci - 0.5, 0] });
  });
  die(k, [cx + 0.05, top, cz + 0.02], 0.6, 4, 16052196, 2105376);
  die(k, [cx - 0.03, top, cz + 0.05], -0.2, 2, 13119530, 16777215);
  const lx = cx - MAT_W / 2 - 0.1;
  const lz = cz - 0.25;
  const lamp = k.asset("tableLamp", { p: [lx, y, lz], ry: 0.7 }, { variant: "desk", state: { on: 1 } });
  lamp?.updateMatrixWorld(true);
  const bulb = lamp && anchorPosition(lamp, "bulb");
  const lampP = bulb ? [bulb.x, bulb.y, bulb.z] : [lx + 0.15, y + 0.4, lz + 0.15];
  if (extras) k.asset("cup", { p: [cx - MAT_W / 2 - 0.15, y, cz + 0.15], ry: 2.2 }, { variant: "mug", state: { fill: 0.7 } });
  return { mat: [cx, top, cz], tray: [tx, ty, tz], lamp: lampP, pieces, edge: [cx, top, cz + MAT_D / 2] };
}
function flatRug(k, x, z, w, d) {
  const y = 2e-3;
  k.bgGeo(new BoxGeometry(w, 4e-3, d), colorMat(10771004, "matte"), { p: [x, y, z] });
  const band = (inset, bw, col, h) => {
    const m = colorMat(col, "matte");
    k.bgGeo(new BoxGeometry(w - inset * 2, 2e-3, bw), m, { p: [x, y + h, z - d / 2 + inset + bw / 2] });
    k.bgGeo(new BoxGeometry(w - inset * 2, 2e-3, bw), m, { p: [x, y + h, z + d / 2 - inset - bw / 2] });
    k.bgGeo(new BoxGeometry(bw, 2e-3, d - inset * 2 - bw * 2), m, { p: [x - w / 2 + inset + bw / 2, y + h, z] });
    k.bgGeo(new BoxGeometry(bw, 2e-3, d - inset * 2 - bw * 2), m, { p: [x + w / 2 - inset - bw / 2, y + h, z] });
  };
  band(0.06, 0.16, 3811874, 26e-4);
  band(0.28, 0.05, 14264648, 26e-4);
  const dia = (r, col, h, sx = 1) => k.bgGeo(new CircleGeometry(r, 4), colorMat(col, "matte"), { p: [x, y + h, z], r: [-Math.PI / 2, 0, 0], s: [sx, 1, 1] });
  dia(0.62, 14264648, 34e-4, 1.4);
  dia(0.44, 15523004, 4e-3, 1.4);
  dia(0.18, 3811874, 46e-4, 1.4);
  for (const sx of [-1, 1]) k.bgGeo(new CircleGeometry(0.14, 4), colorMat(15523004, "matte"), { p: [x + sx * (w / 2 - 0.55), y + 34e-4, z], r: [-Math.PI / 2, 0, 0] });
}
function pendant(k, x, z, ceiling, drop) {
  const y = ceiling - drop;
  k.geo(new CylinderGeometry(5e-3, 5e-3, drop, 5), "rubber.black", { p: [x, ceiling - drop / 2, z] });
  k.geo(new CylinderGeometry(0.04, 0.04, 0.03, 12), "metal.brass", { p: [x, ceiling - 0.015, z] });
  k.geo(lathe([[0.015, 0.16], [0.04, 0.15], [0.2, 0.02], [0.22, 0], [0.21, 0], [0.19, 0.02], [0.035, 0.14], [0, 0.145]], 24), colorMat(14263361, "gloss"), { p: [x, y - 0.16, z] });
  k.geo(new SphereGeometry(0.045, 10, 8), "glow.warm", { p: [x, y - 0.15, z] });
  k.lamp([x, y - 0.25, z], 16761984, 4.5, 5, 1.6);
}
const mrTabletop = {
  mrTabletop: {
    desc: "Tabletop play set for MR / AR board-and-miniature games: felt play mat with a grid and centre ring, wooden tray of meeples, dice and cards, small desk lamp. MR builds only that footprint at table height; full mode puts it on a dining table in a cosy dusk living room (window, bookshelf, sideboard, sofa, rug, pendant light)",
    tags: ["mr", "ar", "tabletop", "table", "board game", "miniature", "mat", "tray", "dice", "cards", "puzzle", "passthrough", "living room", "indoor"],
    theme: "cozyWood",
    size: [5, 4.4],
    spots: {
      player: "standing at the near (+Z) edge of the table",
      work: "play mat centre (surface)",
      customer: "opponent seat across the table (feet, facing the player)",
      queue: "other seats around the table (feet)",
      ui: "panel point above the far side of the table, eye height",
      mat: "play mat centre (surface, same as work)",
      edge: "near edge of the play mat (surface)",
      tray: "tray top (pieces / cards to pick up)",
      lamp: "desk lamp bulb",
      pieces: "eight start squares on the mat (surface, two rows of four)",
      table: "table top centre (surface)"
    },
    params: { mrTableY: "MR only: height of the table surface the set sits on (default 0.74 m = a typical table; use 0 when dressSet({ at }) already points at a table top)" },
    build(k) {
      if (k.mr) {
        const Y = Number(k.param("mrTableY", 0.74));
        const s2 = tabletopSet(k, 0, Y, 0, true);
        k.spot("work", s2.mat);
        k.spot("mat", s2.mat);
        k.spot("edge", s2.edge);
        k.spot("tray", s2.tray);
        k.spot("lamp", s2.lamp);
        k.spotList("pieces", s2.pieces);
        k.spot("table", [0, Y, 0]);
        k.spot("player", [0, 0, 0.62], Math.PI);
        k.spot("customer", [0, 0, -0.75], 0);
        k.spotList("queue", [[-0.85, 0, -0.1], [0.95, 0, -0.1]]);
        k.spot("ui", [0, Y + 0.5, -0.6]);
        k.mesh("shadow-catcher", new PlaneGeometry(1.6, 0.8), new ShadowMaterial({ opacity: 0.3, transparent: true, depthWrite: false }), { p: [0.04, Y + 5e-4, 0], rx: -Math.PI / 2 });
        k.hemi(16773856, 6969928, 1);
        k.sun(16773336, 1.6, [0.4, 1, 0.5], { span: 1, target: [0, Y, 0] });
        k.lamp([s2.lamp[0], s2.lamp[1] - 0.02, s2.lamp[2]], 16761466, 0.8, 0.9, 1.2);
        return;
      }
      const { w, d } = k;
      const H = 2.6;
      const back = -d / 2;
      const rx = w / 2;
      k.shell({
        h: H,
        wall: 15129798,
        floor: "vc.satin",
        floorGeo: tileFloor(w, d, { tile: [1.2, 0.16], colors: [11041358, 10120515, 11831130, 9397312], grout: 4074010, stagger: true, gap: 3e-3, seed: k.seed }),
        ceiling: 15853784,
        skirting: "paint.white",
        wainscot: { look: colorMat(7309944, "satin"), h: 0.95 }
      });
      for (let x = -w / 2 + 0.55; x < w / 2 - 0.3; x += 0.7) k.bgGeo(new BoxGeometry(0.5, 0.6, 0.012), colorMat(8099459, "satin"), { p: [x, 0.5, back + 0.026] });
      const wy = 0.95;
      const wb = k.b.at({ p: [0, wy, back + 0.04] });
      windowFrame(wb, { w: 1.5, h: 1.3, look: "paint.white", glass: "paint.dark", sill: "paint.white" });
      const vz = back + 0.024;
      const vw = 1.43;
      const vh = 1.23;
      const sky = new PlaneGeometry(vw, vh, 1, 6);
      const pos = sky.getAttribute("position");
      const col = new Float32Array(pos.count * 3);
      const stops = [new Color(16757866), new Color(15764106), new Color(10119848), new Color(4016774)];
      const c = new Color();
      for (let i = 0; i < pos.count; i++) {
        const t = Math.min(0.999, Math.max(0, pos.getY(i) / vh + 0.5)) * (stops.length - 1);
        const j = Math.floor(t);
        c.copy(stops[j]).lerp(stops[j + 1], t - j);
        col.set([c.r, c.g, c.b], i * 3);
      }
      sky.setAttribute("color", new BufferAttribute(col, 3));
      k.mesh("window-view", sky, new MeshBasicMaterial({ vertexColors: true, fog: false }), { p: [0, wy + 0.035 + vh / 2, vz] });
      k.mesh("window-sun", new CircleGeometry(0.11, 24), new MeshBasicMaterial({ color: 16769696, fog: false }), { p: [0.28, wy + 0.3, vz + 2e-3] });
      const roofs = [[-0.56, 0.3, 0.3], [-0.26, 0.2, 0.34], [0.02, 0.38, 0.26], [0.32, 0.18, 0.4], [0.6, 0.32, 0.22]];
      const dark = colorMat(2761270, "matte");
      const lit = colorMat(16765562, "glow");
      for (const [x, h, ww] of roofs) {
        k.bgGeo(new BoxGeometry(ww, h, 4e-3), dark, { p: [x, wy + 0.035 + h / 2, vz + 4e-3] });
        k.bgGeo(new BoxGeometry(ww * 0.6, 0.06, 4e-3), dark, { p: [x, wy + 0.035 + h + 0.03, vz + 4e-3], r: [0, 0, 0] });
        if (h > 0.2) k.bgGeo(new BoxGeometry(0.035, 0.045, 2e-3), lit, { p: [x - ww * 0.2, wy + 0.035 + h * 0.6, vz + 7e-3] });
        if (h > 0.28) k.bgGeo(new BoxGeometry(0.035, 0.045, 2e-3), lit, { p: [x + ww * 0.2, wy + 0.035 + h * 0.3, vz + 7e-3] });
      }
      k.asset("curtains", { p: [0, 0.2, back + 0.12] }, { variant: "window", state: { open: 1 } });
      k.asset("frame", { p: [1.65, 1.45, back + 0.02] }, { variant: "art" });
      const tz = -0.35;
      const table = k.asset("table", { p: [0, 0, tz] }, { variant: "dining" });
      table?.updateMatrixWorld(true);
      const ta = table && anchorPosition(table, "top");
      const topY = ta ? ta.y : 0.75;
      k.solid([1.8, topY, 0.9], [0, topY / 2, tz]);
      k.spot("table", [0, topY, tz]);
      const s = tabletopSet(k, 0, topY, tz + 0.08, true);
      k.spot("work", s.mat);
      k.spot("mat", s.mat);
      k.spot("edge", s.edge);
      k.spot("tray", s.tray);
      k.spot("lamp", s.lamp);
      k.spotList("pieces", s.pieces);
      k.spot("player", [0, 0, tz + 1.05], Math.PI);
      k.geo(rbox(0.3, 0.07, 0.3, 6e-3), colorMat(3104670, "satin"), { p: [-0.72, topY + 0.035, tz + 0.14], r: [0, 0.25, 0] });
      k.geo(rbox(0.305, 0.012, 0.305, 4e-3), colorMat(15909424, "satin"), { p: [-0.72, topY + 0.064, tz + 0.14], r: [0, 0.25, 0] });
      const seat = 0.62;
      k.instances("chair", [{ p: [0, 0, tz - seat], ry: 0 }, { p: [-1.12, 0, tz], ry: Math.PI / 2 }, { p: [1.12, 0, tz], ry: -Math.PI / 2 }], { variant: "wood" });
      k.spot("customer", [0, 0, tz - seat], 0);
      k.spotList("queue", [[-1.12, 0, tz], [1.12, 0, tz], [-0.55, 0, tz + 0.95]]);
      k.spot("ui", [0, 1.55, tz - 0.75]);
      flatRug(k, 0, tz + 0.1, 2.8, 2);
      pendant(k, 0, tz, H, 0.75);
      k.asset("bookshelf", { p: [-1.75, 0, back + 0.2] }, { variant: "mixed" });
      const side = k.asset("cabinet", { p: [1.7, 0, back + 0.24] }, { variant: "doors" });
      side?.updateMatrixWorld(true);
      const st = side && anchorPosition(side, "top");
      const sy = st ? st.y : 0.85;
      k.asset("candle", { p: [1.35, sy, back + 0.26] }, { variant: "pillar", state: { lit: true } });
      k.asset("floorLamp", { p: [rx - 0.35, 0, 0.3] }, { variant: "brass", state: { on: 1, warmth: 1 } });
      k.asset("housePlant", { p: [-w / 2 + 0.4, 0, back + 0.9] }, { variant: "leafy" });
      const prints = [[-1.45, 14173487, 15909424], [-0.75, 15909424, 14173487], [-0.05, 3112912, 16052196]];
      for (const [z, c1, c2] of prints) {
        k.geo(rbox(0.03, 0.56, 0.42, 6e-3), "paint.dark", { p: [rx - 0.015, 1.65, z] });
        k.geo(new BoxGeometry(6e-3, 0.5, 0.36), "paper.white", { p: [rx - 0.032, 1.65, z] });
        k.geo(new BoxGeometry(4e-3, 0.38, 0.26), colorMat(c1, "matte"), { p: [rx - 0.037, 1.67, z] });
        k.geo(new CylinderGeometry(0.07, 0.07, 4e-3, 24), colorMat(c2, "matte"), { p: [rx - 0.04, 1.7, z], r: [0, 0, Math.PI / 2] });
      }
      k.asset("sofa", { p: [-w / 2 + 0.55, 0, 1.4], ry: Math.PI / 2 }, { variant: "two" });
      k.asset("sideTable", { p: [rx - 0.45, 0, 1.2] }, { variant: "round" });
      k.env({ sky: 16763034, horizon: 15251600, ground: 5914672, background: 2760744, fog: null, ibl: 0.4 });
      k.hemi(16769732, 4864560, 0.6);
      k.sun(16759168, 1.1, [0.2, 0.7, -1], { span: 5, target: [0, topY, tz] });
      k.lamp([rx - 0.35, 1.45, 0.3], 16760698, 2.5, 4, 1.6);
    }
  }
};
export {
  mrTabletop
};
