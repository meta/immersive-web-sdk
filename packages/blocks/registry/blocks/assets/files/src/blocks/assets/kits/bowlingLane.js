/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BoxGeometry, Color, CylinderGeometry, MeshStandardMaterial, PlaneGeometry, SphereGeometry, TorusGeometry } from "@iwsdk/core";
import { anchorPosition } from "../asset.js";
import { lathe, paint, rbox, rod, tube } from "../core.js";
import { tileFloor } from "../kit-ctx.js";
import { colorMat, shaderSafeName } from "../look.js";
const NAVY = 1777480;
const DEEP = 1119024;
const MAGENTA = 15222155;
const TEAL = 3065014;
const ORANGE = 16752412;
const YELLOW = 16765503;
const VIOLET = 9067775;
const BED_W = 1.066;
const GUTTER_W = 0.235;
const CAP_W = 0.08;
const LANE_HALF = BED_W / 2 + GUTTER_W + CAP_W;
const LANE_TOP = 0.14;
const APPROACH = 4.5;
const HEAD_PIN = 18.29;
const LANE_END = 18.29 + 0.9 + 0.3;
const RETURN_GAP = 0.32;
const PAIR_GAP = 0.06;
const glow = (c) => colorMat(c, "glow");
const DIM = /* @__PURE__ */ new Map();
function dim(c) {
  let m = DIM.get(c);
  if (!m) {
    m = new MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 1.2, roughness: 1, metalness: 0 });
    m.name = shaderSafeName(`bowlingLane_dim_${c.toString(16)}`);
    DIM.set(c, m);
  }
  return m;
}
function mixHex(a, b, t) {
  return new Color(a).lerp(new Color(b), Math.max(0, Math.min(1, t)));
}
const PIN_PROFILE = [[0, 0], [0.026, 0], [0.045, 0.04], [0.06, 0.11], [0.053, 0.18], [0.031, 0.245], [0.024, 0.27], [0.029, 0.31], [0.032, 0.34], [0.022, 0.37], [0, 0.381]];
function lowPin(k, p, s = 1) {
  k.geo(lathe(PIN_PROFILE, 7, 50), "plastic.white", { p, s });
  k.geo(new CylinderGeometry(0.0285, 0.0275, 0.022, 7, 1, true), "lacquer.red", { p: [p[0], p[1] + 0.26 * s, p[2]], s });
}
function lowBall(k, p, c) {
  k.geo(new SphereGeometry(0.108, 10, 6), colorMat(c, "gloss"), { p: [p[0], p[1] + 0.108, p[2]] });
}
function lowLane(k, x, zF) {
  const W = BED_W;
  const gw = GUTTER_W;
  const top = LANE_TOP;
  const total = HEAD_PIN + 0.9;
  const pool = (d) => 0.62 + 0.42 * Math.exp(-(((d - 1.2) / 3) ** 2)) + 0.5 * Math.exp(-(((d - 18.7) / 1.4) ** 2));
  const bed = paint(
    new PlaneGeometry(W, total, 13, 18).rotateX(-Math.PI / 2),
    (bx, _y, bz) => {
      const i = Math.floor((bx + W / 2) / W * 13);
      return mixHex(14464382, 12159573, 0.2 + i * 7 % 5 * 0.08 + i % 2 * 0.06).multiplyScalar(pool(total / 2 - bz));
    },
    true
  );
  k.geo(bed, "vc.gloss", { p: [x, top, zF - total / 2] });
  const apW = W + 2 * gw;
  const appr = paint(
    new PlaneGeometry(apW, APPROACH, 13, 6).rotateX(-Math.PI / 2),
    (bx, _y, bz) => {
      const i = Math.floor((bx + apW / 2) / apW * 13);
      return mixHex(15783588, 14268034, 0.25 + i % 3 * 0.12).multiplyScalar(0.7 + 0.35 * Math.exp(-(((bz + APPROACH / 2 - 1.4) / 2.2) ** 2)));
    },
    true
  );
  k.geo(appr, "vc.gloss", { p: [x, top + 1e-3, zF + APPROACH / 2] });
  const gr = gw / 2 - 4e-3;
  const gutter = new CylinderGeometry(gr, gr, total, 8, 1, true, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2);
  const kx = W / 2 + gw + CAP_W;
  for (const s of [-1, 1]) {
    k.geo(gutter.clone(), colorMat(4869718, "satin", true), { p: [x + s * (W / 2 + gw / 2), top, zF - total / 2] });
    k.geo(new BoxGeometry(CAP_W, top + 0.03, total), colorMat(TEAL, "satin"), { p: [x + s * (W / 2 + gw + CAP_W / 2), (top + 0.03) / 2, zF - total / 2] });
    k.geo(new BoxGeometry(CAP_W * 0.5, 4e-3, total), "paint.white", { p: [x + s * (W / 2 + gw + CAP_W / 2), top + 0.032, zF - total / 2] });
    const kz0 = zF - (HEAD_PIN - 1.2);
    const kz1 = zF - LANE_END;
    k.geo(new BoxGeometry(0.06, 0.95, kz0 - kz1), colorMat(MAGENTA, "satin"), { p: [x + s * (kx - 0.03), top + 0.03 + 0.475, (kz0 + kz1) / 2] });
    k.geo(new BoxGeometry(4e-3, 0.08, (kz0 - kz1) * 0.9), "glow.interact", { p: [x + s * (kx - 0.062), top + 0.7, (kz0 + kz1) / 2] });
  }
  k.geo(new BoxGeometry(2 * kx, 0.9, 0.03), colorMat(789526, "matte"), { p: [x, top + 0.48, zF - LANE_END + 0.015] });
  const mz = zF - (HEAD_PIN + 0.35);
  const mw = 2 * (kx - 0.062);
  k.geo(new BoxGeometry(mw, 0.62, 0.14), colorMat(MAGENTA, "satin"), { p: [x, 1.07, mz] });
  for (const yy of [1.35, 0.79]) k.geo(new BoxGeometry(mw - 0.04, 0.025, 0.02), "glow.interact", { p: [x, yy, mz + 0.07] });
  k.geo(new BoxGeometry(mw - 0.3, 0.44, 0.012), colorMat(1844288, "satin"), { p: [x, 1.07, mz + 0.072] });
  k.geo(new BoxGeometry(W, 2e-3, 0.012), "ink", { p: [x, top + 2e-3, zF] });
  for (let i = 0; i < 7; i++) {
    const bx = x - W / 2 + (5 + i * 5 - 0.5) / 39 * W;
    const z = zF - (4.5 + (3 - Math.abs(i - 3)) * 0.1);
    for (const s of [-1, 1]) k.geo(new BoxGeometry(0.012, 2e-3, 0.09).rotateY(s * 0.28), colorMat(2759188, "satin"), { p: [bx + s * 0.012, top + 2e-3, z + 0.04] });
  }
}
function segDigit(k, n, p, h, look, bg = false) {
  const on = { 0: "abcdef", 1: "bc", 2: "abged", 3: "abgcd", 4: "fgbc", 5: "afgcd", 6: "afgedc", 7: "abc", 8: "abcdefg", 9: "abcdfg" };
  const u = h / 2;
  const t = h * 0.12;
  const seg = { a: [0, u, true], g: [0, 0, true], d: [0, -u, true], b: [u * 0.5, u / 2, false], c: [u * 0.5, -u / 2, false], e: [-u * 0.5, -u / 2, false], f: [-u * 0.5, u / 2, false] };
  for (const ch of on[n % 10]) {
    const [sx, sy, hor] = seg[ch];
    const g = hor ? new BoxGeometry(u * 0.9, t, 6e-3) : new BoxGeometry(t, u * 0.9, 6e-3);
    if (bg) k.bgGeo(g, look, { p: [p[0] + sx, p[1] + sy, p[2]] });
    else k.geo(g, look, { p: [p[0] + sx, p[1] + sy, p[2]] });
  }
}
function pinHood(k, x, zF, n, accent) {
  const kx = LANE_HALF;
  const zFront = zF - HEAD_PIN - 0.12;
  const zBack = zF - LANE_END;
  const dz = zFront - zBack;
  const y0 = 1.38;
  const h = 0.62;
  k.bgGeo(new BoxGeometry(2 * kx + 0.02, h, dz), colorMat(1316410, "satin"), { p: [x, y0 + h / 2, (zFront + zBack) / 2] });
  k.bgGeo(new BoxGeometry(2 * kx - 0.1, h - 0.16, 0.01), glow(2042488), { p: [x, y0 + h / 2 + 0.02, zFront + 5e-3] });
  k.bgGeo(new BoxGeometry(2 * kx + 0.02, 0.05, 0.02), glow(accent), { p: [x, y0 + h - 0.025, zFront + 0.01] });
  k.bgGeo(new BoxGeometry(2 * kx - 0.04, 0.035, 0.05), glow(15922431), { p: [x, y0 + 0.02, zFront + 0.02] });
  k.bgGeo(new BoxGeometry(2 * kx - 0.2, 0.01, dz - 0.2), glow(12174591), { p: [x, y0 - 5e-3, (zFront + zBack) / 2] });
  segDigit(k, n, [x, y0 + h / 2 + 0.02, zFront + 0.012], 0.3, glow(16777215), true);
  for (const sx of [-1, 1]) {
    k.bgGeo(new SphereGeometry(0.05, 8, 5).scale(1, 1.5, 0.2), glow(accent), { p: [x + sx * 0.45, y0 + 0.24, zFront + 0.012] });
    k.bgGeo(new SphereGeometry(0.03, 8, 5).scale(1, 1.3, 0.2), glow(accent), { p: [x + sx * 0.45, y0 + 0.39, zFront + 0.012] });
  }
  const bz = zBack + 0.035;
  k.bgGeo(new BoxGeometry(2 * kx - 0.14, 0.62, 0.01), glow(3812506), { p: [x, LANE_TOP + 0.31, bz] });
  k.bgGeo(new BoxGeometry(2 * kx - 0.14, 0.2, 0.012), glow(5916376), { p: [x, LANE_TOP + 0.52, bz] });
  for (const yy of [0.2, 0.36]) k.bgGeo(new BoxGeometry(2 * kx - 0.14, 0.012, 0.014), glow(TEAL), { p: [x, LANE_TOP + yy, bz] });
}
function ballReturn(k, x, z0, y0 = 0, s = 1) {
  const L = 1.25 * s;
  const top = y0 + 0.5 * s;
  k.geo(rbox(0.56 * s, 0.5 * s, L, 0.05 * s), NAVY, { p: [x, y0 + 0.25 * s, z0 + L / 2] });
  k.geo(rbox(0.575 * s, 0.05 * s, L + 0.015 * s, 0.01 * s), colorMat(MAGENTA, "gloss"), { p: [x, y0 + 0.4 * s, z0 + L / 2] });
  k.geo(new BoxGeometry(0.58 * s, 0.012 * s, L * 0.9), glow(TEAL), { p: [x, y0 + 0.33 * s, z0 + L / 2] });
  const rz0 = z0 + 0.38 * s;
  const rz1 = z0 + L - 0.12 * s;
  const ry = top + 0.05 * s;
  const loop = [];
  for (let i = 0; i <= 10; i++) {
    const a = i / 10 * Math.PI;
    loop.push([x - Math.cos(a) * 0.09 * s, ry, rz1 + Math.sin(a) * 0.09 * s]);
  }
  k.geo(tube([[x - 0.09 * s, ry, rz0], ...loop, [x + 0.09 * s, ry, rz0]], 0.012 * s, 40, 6), "metal.chrome");
  for (const sx of [-1, 1]) for (const zz of [rz0 + 0.1 * s, rz1 - 0.1 * s]) k.geo(rod([x + sx * 0.09 * s, top, zz], [x + sx * 0.09 * s, ry, zz], 0.01 * s, 0.01 * s, 6), "metal.chrome");
  const half = (r, len) => new CylinderGeometry(r, r, len, 20, 1, false, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2);
  k.geo(half(0.29 * s, 0.4 * s), colorMat(TEAL, "gloss"), { p: [x, top, z0 + 0.2 * s] });
  k.geo(half(0.2 * s, 0.01 * s), "ink", { p: [x, top, z0 + 0.402 * s] });
  k.geo(new TorusGeometry(0.29 * s, 0.014 * s, 6, 20, Math.PI), glow(YELLOW), { p: [x, top, z0 + 0.4 * s] });
  k.geo(rbox(0.16 * s, 0.05 * s, 0.12 * s, 0.01 * s), "metal.dark", { p: [x, top + 0.29 * s, z0 + 0.2 * s] });
  return [x, ry, z0];
}
function ballOnRails(ry, r, s = 1) {
  const rr = r + 0.012 * s;
  return ry + Math.sqrt(Math.max(0, rr * rr - (0.09 * s) ** 2)) - r;
}
function scoreMonitor(k, x, y, z, postTo, s = 1, tilt = 0.2) {
  const tf = { p: [x, y, z], r: [tilt, 0, 0], s };
  const add = (g, look, lx, ly, lz) => k.geo(g.translate(lx, ly, lz), look, tf);
  add(rbox(1.62, 0.94, 0.09, 0.02), "plastic.dark", 0, 0, 0);
  add(new BoxGeometry(1.5, 0.84, 4e-3), glow(727620), 0, 0, 0.046);
  add(new BoxGeometry(1.5, 0.1, 4e-3), glow(MAGENTA), 0, 0.37, 0.049);
  const marks = ["X", "9", "X", "7", "X", "X", "8", "9", "X", "-"];
  for (let row = 0; row < 2; row++) {
    const ry = 0.16 - row * 0.27;
    add(new BoxGeometry(0.22, 0.2, 4e-3), glow(row ? TEAL : ORANGE), -0.62, ry, 0.049);
    for (let i = 0; i < 10; i++) {
      const cx = -0.45 + i * 0.1 + 0.05;
      add(new BoxGeometry(0.09, 0.2, 4e-3), glow(2377626), cx, ry, 0.049);
      add(new BoxGeometry(0.04, 0.07, 4e-3), glow(3826888), cx + 0.022, ry + 0.06, 0.051);
      if (i >= 7) continue;
      if (marks[(i + row * 3) % 10] === "X") {
        add(new BoxGeometry(0.05, 8e-3, 3e-3).rotateZ(0.8), glow(16777215), cx + 0.022, ry + 0.06, 0.054);
        add(new BoxGeometry(0.05, 8e-3, 3e-3).rotateZ(-0.8), glow(16777215), cx + 0.022, ry + 0.06, 0.054);
      } else add(new BoxGeometry(8e-3, 0.04, 3e-3), glow(16777215), cx + 0.022, ry + 0.06, 0.054);
      add(new BoxGeometry(0.05, 0.012, 3e-3), glow(14674175), cx, ry - 0.05, 0.052);
    }
    add(new BoxGeometry(0.12, 0.2, 4e-3), glow(YELLOW), 0.65, ry, 0.049);
  }
  add(new BoxGeometry(1.5, 0.05, 4e-3), glow(TEAL), 0, -0.36, 0.049);
  const up = postTo > y;
  for (const sx of [-0.55, 0.55]) k.geo(rod([x + sx * s, y + (up ? 0.42 : -0.42) * s, z - 0.06 * s], [x + sx * s, postTo, z - 0.06 * s], 0.015 * Math.max(s, 0.5), 0.015 * Math.max(s, 0.5), 6), "metal.dark");
}
function neonPin(k, x, y, z, h, look, facing) {
  const prof = [[0, 0], [0.18, 0.02], [0.3, 0.2], [0.33, 0.35], [0.28, 0.52], [0.14, 0.68], [0.12, 0.76], [0.17, 0.88], [0.15, 0.97], [0, 1]];
  const side = [...prof.map(([r, t]) => [-r, t]), ...prof.slice(1, -1).reverse()];
  const at = (u, t) => facing === "x" ? [x, y + t * h, z + u * h * 0.6] : [x + u * h * 0.6, y + t * h, z];
  k.bgGeo(tube(side.map(([u, t]) => at(u, t)), 0.018, 40, 4, true), look);
  for (const t of [0.7, 0.75]) k.bgGeo(rod(at(-0.12, t), at(0.12, t), 0.014, 0.014, 5), glow(MAGENTA));
}
function scoreConsole(k, x, z, accent) {
  k.geo(rbox(1.3, 0.72, 0.5, 0.04), NAVY, { p: [x, 0.36, z] });
  k.geo(new BoxGeometry(1.32, 0.04, 0.52), colorMat(2830186, "gloss"), { p: [x, 0.74, z] });
  k.geo(new BoxGeometry(1.31, 0.03, 0.505), glow(accent), { p: [x, 0.08, z] });
  k.geo(rod([x, 0.76, z - 0.08], [x, 0.98, z - 0.08], 0.03, 0.03, 8), "metal.dark");
  const tf = { p: [x, 1.06, z - 0.06], r: [-0.45, 0, 0] };
  k.geo(rbox(0.5, 0.34, 0.04, 0.012), "plastic.dark", tf);
  k.geo(new BoxGeometry(0.44, 0.28, 4e-3).translate(0, 0, 0.022), glow(1915530), tf);
  k.geo(new BoxGeometry(0.44, 0.05, 4e-3).translate(0, 0.11, 0.024), glow(accent), tf);
}
function settee(k, x, z, w, color) {
  k.geo(new BoxGeometry(w - 0.1, 0.12, 0.5), colorMat(1316410, "satin"), { p: [x, 0.06, z] });
  k.geo(rbox(w, 0.3, 0.56, 0.06), colorMat(color, "satin"), { p: [x, 0.3, z] });
  k.geo(rbox(w, 0.62, 0.16, 0.06), colorMat(color, "satin"), { p: [x, 0.62, z + 0.3], r: [-0.12, 0, 0] });
  k.geo(new BoxGeometry(w + 0.01, 0.025, 0.02), glow(YELLOW), { p: [x, 0.47, z - 0.28] });
  for (const sx of [-1, 1]) k.geo(rbox(0.1, 0.62, 0.62, 0.04), colorMat(1316410, "satin"), { p: [x + sx * (w / 2 + 0.05), 0.31, z + 0.02] });
  return [-1, 0, 1].map((i) => [x + i * w / 3, 0.46, z - 0.02]);
}
const bowlingLane = {
  bowlingLane: {
    desc: "Retro cosmic bowling alley: six regulation lanes in pairs (maple beds, gutters, chevron arrows, pins under lit pin-deck hoods with glowing pinsetter backdrops), ball returns on the approach between the lanes, overhead score monitors, scorer consoles and settees, ball rack and snack tables on a neon-confetti carpet, acoustic ceiling with strip lights; MR: two mini tabletop lanes with a ball return, pin hood and an upright scoreboard",
    tags: ["bowling", "alley", "lane", "pins", "tenpin", "strike", "ball", "arcade", "retro", "sports", "indoor", "tabletop"],
    theme: "casual",
    size: [13, 29],
    params: { mrTableY: "MR only: height of the mini tabletop lanes (default 0.76 m = a typical table; use 0 when dressSet({ at }) already points at a table top)" },
    spots: {
      player: "bowler stance on the approach of the player lane (feet on the 14 cm approach, 3.4 m behind the foul line)",
      work: "head pin spot (pin 1) on the player lane, lane surface",
      customer: "bowling friend standing beside the settees behind the next lane pair, facing the lanes",
      queue: "bowlers waiting their turn behind the settees (feet)",
      ui: "beside the approach, left of the player at eye height",
      pins: "the 10 pin spots on the player lane (surface points, pin 1 first)",
      foulLine: "foul line centre of the player lane (lane surface)",
      approach: "approach centre where the ball is released (surface)",
      ballReturn: "first house ball on the ball return beside the player (ball bottom)",
      balls: "house balls on the ball-return rails (ball bottoms)",
      lanes: "foul-line centre of every lane (left to right, surface)",
      gutterL: "left gutter of the player lane at the arrows",
      gutterR: "right gutter of the player lane at the arrows",
      rack: "ball rack top on the concourse wall behind the settees",
      scoreboard: "centre of the overhead score monitor above the player lane",
      seats: "settee seat points behind the player lane pair",
      table: "snack table top on the concourse",
      console: "scorer console screen behind the player lane pair"
    },
    build(k) {
      if (k.mr) {
        buildMr(k);
        return;
      }
      const W = Math.max(k.w, 5);
      const D = Math.max(k.d, 28.6);
      const H = 3.7;
      const zF = -D / 2 + LANE_END + 0.2;
      const zA = zF + APPROACH;
      const back = D / 2;
      k.shell({
        h: H,
        w: W,
        d: D,
        wall: NAVY,
        floor: colorMat(1382202, "matte"),
        ceiling: dim(987440),
        skirting: "paint.dark",
        wainscot: { look: colorMat(2501219, "satin"), h: 1.1 }
      });
      const cd = back - zA;
      k.geo(tileFloor(W, cd, { tile: 0.6, colors: [1843018, 1843018, 2238042, 1711168, 5907312, 1923686, 6969882], grout: 1316410, gap: 0.01, seed: k.seed }), "vc.matte", { p: [0, 0.013, zA + cd / 2] });
      const pairW = 4 * LANE_HALF + RETURN_GAP;
      const pairs = Math.max(1, Math.min(4, Math.floor((W - 1.2) / (pairW + PAIR_GAP))));
      const span = pairs * pairW + (pairs - 1) * PAIR_GAP;
      const pairX = [];
      const laneX = [];
      for (let p = 0; p < pairs; p++) {
        const px2 = -span / 2 + pairW / 2 + p * (pairW + PAIR_GAP);
        pairX.push(px2);
        laneX.push(px2 - LANE_HALF - RETURN_GAP / 2, px2 + LANE_HALF + RETURN_GAP / 2);
      }
      const pi = Math.floor((pairs - 1) / 2);
      const li = pi * 2;
      const lx = laneX[li];
      const lane = k.asset("bowlingLane", { p: [lx, 0, zF] }, { variant: "full", slots: { frame: 2761792, cap: TEAL, kick: MAGENTA, curtain: 789526, accent: MAGENTA } });
      for (const x of laneX) if (x !== lx) lowLane(k, x, zF);
      lane?.updateMatrixWorld(true);
      const anchor = (name, fb) => {
        const v = lane && anchorPosition(lane, name);
        return v ? [v.x, v.y, v.z] : fb;
      };
      const pinsP = [];
      for (let i = 0; i < 10; i++) pinsP.push(anchor(`slot${i}`, [lx, LANE_TOP, zF - HEAD_PIN]));
      k.spotList("pins", pinsP);
      k.spot("work", pinsP[0]);
      k.spot("foulLine", [lx, LANE_TOP, zF]);
      k.spot("approach", [lx, LANE_TOP, zF + 2.2]);
      k.spot("player", [lx, LANE_TOP, zF + 3.4], Math.PI);
      k.spot("gutterL", [lx - BED_W / 2 - 0.118, LANE_TOP - 0.05, zF - 4.6]);
      k.spot("gutterR", [lx + BED_W / 2 + 0.118, LANE_TOP - 0.05, zF - 4.6]);
      k.spotList("lanes", laneX.map((x) => [x, LANE_TOP, zF]));
      k.instances("bowlingPin", pinsP.map((p) => ({ p, ry: k.rnd() * 6.28 })));
      for (const x of laneX) if (x !== lx) for (const p of pinsP) lowPin(k, [p[0] - lx + x, p[1], p[2]]);
      const hoodCols = [MAGENTA, TEAL, ORANGE, VIOLET];
      laneX.forEach((x, i) => pinHood(k, x, zF, i + 1, hoodCols[Math.floor(i / 2) % hoodCols.length]));
      k.geo(new BoxGeometry(span + 0.2, LANE_TOP - 4e-3, APPROACH + 0.05), DEEP, { p: [0, (LANE_TOP - 4e-3) / 2, zF + APPROACH / 2] });
      k.geo(new BoxGeometry(span + 0.2, 0.03, 0.06), "metal.brushed", { p: [0, LANE_TOP - 0.01, zA + 0.03] });
      k.geo(new BoxGeometry(span + 0.2, 0.015, 0.01), glow(TEAL), { p: [0, LANE_TOP * 0.45, zA + 0.031] });
      k.solid([span + 0.2, LANE_TOP, APPROACH], [0, LANE_TOP / 2, zF + APPROACH / 2]);
      for (const x of laneX) k.solid([BED_W, LANE_TOP, HEAD_PIN + 0.9], [x, LANE_TOP / 2, zF - (HEAD_PIN + 0.9) / 2]);
      for (const px2 of pairX) {
        k.geo(new BoxGeometry(RETURN_GAP, LANE_TOP + 0.08, LANE_END - 0.3), 1974600, { p: [px2, (LANE_TOP + 0.08) / 2, zF - (LANE_END - 0.3) / 2] });
        k.geo(new BoxGeometry(0.04, 0.012, LANE_END - 0.3), glow(MAGENTA), { p: [px2, LANE_TOP + 0.08, zF - (LANE_END - 0.3) / 2] });
      }
      for (let p = 0; p < pairs - 1; p++) {
        const gx = pairX[p] + pairW / 2 + PAIR_GAP / 2;
        k.geo(new BoxGeometry(PAIR_GAP, LANE_TOP + 0.03, LANE_END), DEEP, { p: [gx, (LANE_TOP + 0.03) / 2, zF - LANE_END / 2] });
      }
      const ballSpots = [];
      const ballCols = [1929184, MAGENTA, ORANGE, 8010456, TEAL];
      const balls = ballCols.map(() => []);
      let seats = [];
      const z0 = zF + 2.55;
      pairX.forEach((px2, p) => {
        const [rx, ry, rz] = ballReturn(k, px2, z0, LANE_TOP);
        const by = ballOnRails(ry, 0.108);
        for (let i = 0; i < 3; i++) {
          const bp = [rx, by, rz + 0.62 + i * 0.235];
          if (p === pi) {
            balls[i].push({ p: bp, ry: k.rnd() * 6 });
            ballSpots.push(bp);
          } else if (i < 2) lowBall(k, bp, ballCols[(p + i + 2) % ballCols.length]);
        }
        scoreConsole(k, px2, zA + 0.55, hoodCols[p % hoodCols.length]);
        const s = settee(k, px2, zA + 1.75, 2.3, p % 2 ? TEAL : MAGENTA);
        if (p === pi) seats = s;
        scoreMonitor(k, px2, 2.75, zF + 0.35, H);
      });
      ballCols.forEach((c, i) => k.instances("ball", balls[i], { variant: "bowling", color: c, seed: i }));
      const px = pairX[pi];
      k.spot("ballReturn", ballSpots[0]);
      k.spotList("balls", ballSpots);
      k.spotList("seats", seats);
      k.spot("console", [px, 1.06, zA + 0.5]);
      k.spot("scoreboard", [px, 2.75, zF + 0.4]);
      const cx = Math.min(px + 2, W / 2 - 1);
      k.spot("customer", [cx, 0, zA + 2], Math.PI);
      k.spotList("queue", [[cx + 0.6, 0, zA + 3], [cx + 1.25, 0, zA + 3.15], [cx + 1.9, 0, zA + 3.3]].map(([x, y, z]) => [Math.min(x, W / 2 - 0.4), y, Math.min(z, back - 0.5)]));
      k.spot("ui", [lx - 1.15, LANE_TOP + 1.55, zF + 2.4]);
      const rackX = W > 9 ? -W / 2 + 1.6 : 0;
      const rack = k.asset("ballRack", { p: [rackX, 0, back - 0.32], ry: Math.PI }, { variant: "bowling", state: { filled: false } });
      rack?.updateMatrixWorld(true);
      for (let i = 0; i < 10; i++) {
        const v = rack && anchorPosition(rack, `slot${i}`);
        if (v) lowBall(k, [v.x, v.y - 0.108, v.z], ballCols[i * 3 % ballCols.length]);
      }
      const rt = rack && anchorPosition(rack, "top");
      k.spot("rack", rt ? [rt.x, rt.y, rt.z] : [rackX, 1.1, back - 0.32]);
      const tz = Math.min(zA + 3.7, back - 1);
      const tables = [];
      for (const x of [-2.6, -0.3]) if (Math.abs(x) < W / 2 - 1) tables.push({ p: [x, 0, tz] });
      k.spot("table", [tables[0]?.p[0] ?? 0, 0.755, tz]);
      if (k.density > 0.4) {
        k.instances("table", tables, { variant: "round" });
        const stools = [];
        for (const t of tables) for (const a of [0.9, 3.6]) stools.push({ p: [t.p[0] + Math.cos(a) * 0.75, 0, tz + Math.sin(a) * 0.75], ry: a });
        k.instances("stool", stools, { variant: "bar" });
        if (tables[0]) {
          k.asset("pizza", { p: [tables[0].p[0], 0.755, tz] }, { variant: "pepperoni", state: { baked: true } });
          k.instances("can", [{ p: [tables[0].p[0] + 0.25, 0.755, tz + 0.15] }, { p: [tables[0].p[0] - 0.22, 0.755, tz - 0.2] }, { p: [(tables[1]?.p[0] ?? 0) + 0.1, 0.755, tz] }, { p: [px + 0.45, 0.76, zA + 0.62] }, { p: [px - 0.5, 0.76, zA + 0.5] }], { variant: "red" });
        }
        k.asset("bin", { p: [W / 2 - 0.4, 0, zA + 0.6] }, { variant: "trash" });
        k.asset("pottedPlant", { p: [-W / 2 + 0.4, 0, zA + 0.6] }, { variant: "snake" });
        const crowd = [];
        pairX.forEach((x, p) => {
          if (p === pi) return;
          if (p < pi) crowd.push({ p: [laneX[p * 2] + 0.15, LANE_TOP, zF + 3.1], ry: Math.PI + 0.2 });
          else crowd.push({ p: [x - 0.45, 0, zA + 1.05], ry: Math.PI + k.range(-0.4, 0.4) });
          if (p === pi + 1) crowd.push({ p: [laneX[p * 2] + 0.2, LANE_TOP, zF + 2.9], ry: Math.PI + 0.3 });
        });
        crowd.push({ p: [rackX + 0.3, 0, back - 1], ry: 2.6 });
        k.instances("crowdMember", crowd, { variant: "spectator", seed: k.seed + 4 });
      }
      const SOFFIT = 0.42;
      for (const sx of [-1, 1]) {
        const wx = sx * (W / 2 - 0.02);
        k.bgGeo(new BoxGeometry(0.02, 0.05, D * 0.98), glow(sx < 0 ? MAGENTA : TEAL), { p: [wx, 1.14, 0] });
        k.bgGeo(new BoxGeometry(0.02, 1.06, D * 0.98), dim(1316668), { p: [wx - sx * 4e-3, 1.71, 0] });
        k.bgGeo(new BoxGeometry(0.02, 0.22, D * 0.98), colorMat(ORANGE, "satin"), { p: [wx, 2.35, 0] });
        k.bgGeo(new BoxGeometry(0.02, 0.1, D * 0.98), colorMat(MAGENTA, "satin"), { p: [wx, 2.6, 0] });
        k.bgGeo(new BoxGeometry(0.02, 0.05, D * 0.98), glow(YELLOW), { p: [wx, 2.75, 0] });
        k.bgGeo(new BoxGeometry(0.02, H - SOFFIT - 2.78, D * 0.98), dim(1645638), { p: [wx - sx * 5e-3, (2.78 + H - SOFFIT) / 2, 0] });
        k.bgGeo(new BoxGeometry(0.5, SOFFIT, D), colorMat(1711434, "satin"), { p: [sx * (W / 2 - 0.25), H - SOFFIT / 2, 0] });
        k.bgGeo(new BoxGeometry(0.02, SOFFIT - 0.06, D), dim(2238044), { p: [sx * (W / 2 - 0.51), H - SOFFIT / 2, 0] });
        k.bgGeo(new BoxGeometry(0.04, 0.04, D), glow(sx < 0 ? MAGENTA : TEAL), { p: [sx * (W / 2 - 0.52), H - SOFFIT + 0.02, 0] });
        let n = 0;
        for (let z = zF - 2; z > -D / 2 + 3; z -= 5.5) neonPin(k, wx - sx * 0.02, 1.3, z, 0.85, glow(n++ % 2 ? TEAL : 16777215), "x");
      }
      const fz = -D / 2 + 0.02;
      for (let i = 0; i < k.n(70); i++) {
        const sz = k.range(0.02, 0.05);
        k.bgGeo(new BoxGeometry(sz, sz, 5e-3), glow(16777215), { p: [k.range(-W / 2, W / 2), k.range(2.05, H - SOFFIT - 0.05), fz], r: [0, 0, k.rnd() * 3] });
      }
      for (const [x, y, r, c] of [[-W * 0.3, 2.65, 0.4, ORANGE], [W * 0.22, 2.85, 0.3, TEAL], [W * 0.4, 2.4, 0.2, MAGENTA], [-W * 0.05, 3, 0.16, YELLOW]]) {
        k.bgGeo(new CylinderGeometry(r, r, 0.02, 24).rotateX(Math.PI / 2), glow(c), { p: [x, y, fz + 0.01] });
        k.bgGeo(new TorusGeometry(r * 1.5, 0.02, 4, 32).rotateX(1.2), glow(16777215), { p: [x, y, fz + 0.05] });
      }
      k.bgGeo(new BoxGeometry(W, SOFFIT, 0.5), colorMat(1711434, "satin"), { p: [0, H - SOFFIT / 2, -D / 2 + 0.25] });
      k.bgGeo(new BoxGeometry(W - 1, 0.04, 0.04), glow(VIOLET), { p: [0, H - SOFFIT + 0.02, -D / 2 + 0.52] });
      neonPin(k, -1.4, 1.6, back - 0.03, 1.2, glow(16777215), "z");
      k.bgGeo(new TorusGeometry(0.34, 0.02, 6, 32), glow(TEAL), { p: [-0.5, 2, back - 0.03] });
      for (const [dx, dy] of [[-0.1, 0.12], [0.05, 0.14], [-0.03, -0.02]]) k.bgGeo(new SphereGeometry(0.045, 8, 6), glow(TEAL), { p: [-0.5 + dx, 2 + dy, back - 0.03] });
      k.bgGeo(new BoxGeometry(W * 0.98, 0.05, 0.02), glow(MAGENTA), { p: [0, 1.14, back - 0.02] });
      k.bgGeo(new BoxGeometry(W * 0.98, 0.22, 0.02), colorMat(ORANGE, "satin"), { p: [0, 2.85, back - 0.02] });
      k.bgGeo(new BoxGeometry(W * 0.98, 0.1, 0.02), colorMat(MAGENTA, "satin"), { p: [0, 3.1, back - 0.02] });
      k.bgGeo(new BoxGeometry(W * 0.98, 0.05, 0.02), glow(YELLOW), { p: [0, 3.25, back - 0.02] });
      for (const [x, y, r] of [[0.6, 2.2, 0.16], [1.1, 1.8, 0.1], [1.5, 2.3, 0.12]]) {
        const pts = [];
        for (let i = 0; i < 10; i++) {
          const a = Math.PI / 2 + i * Math.PI / 5;
          const rr = i % 2 ? r * 0.45 : r;
          pts.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr, back - 0.03]);
        }
        k.bgGeo(tube(pts, 0.012, 30, 4, true), glow(YELLOW));
      }
      const laneLen = LANE_END + APPROACH;
      const zMid = zF + APPROACH - laneLen / 2;
      const panelLen = 2.9;
      for (const ppx of pairX) {
        for (let z = zF + APPROACH - panelLen / 2 - 0.05; z > -D / 2 + 1; z -= panelLen + 0.1) {
          k.bgGeo(new BoxGeometry(pairW - 0.12, 0.05, panelLen), dim(1711690), { p: [ppx, H - 0.025, z] });
        }
      }
      for (const x of laneX) {
        k.bgGeo(new BoxGeometry(0.16, 0.06, laneLen - 0.6), colorMat(657944, "matte"), { p: [x, H - 0.06, zMid] });
        k.bgGeo(new BoxGeometry(0.1, 0.012, laneLen - 0.7), glow(14147071), { p: [x, H - 0.095, zMid] });
        for (const dz of [1, 3]) {
          k.bgGeo(new CylinderGeometry(0.17, 0.17, 0.05, 12, 1, true), "metal.dark", { p: [x + 0.4, H - 0.05, zF + dz] });
          k.bgGeo(new CylinderGeometry(0.13, 0.13, 0.01, 12), glow(16773592), { p: [x + 0.4, H - 0.07, zF + dz] });
        }
      }
      for (let z = zF - 3; z > -D / 2 + 2; z -= 4.5) {
        k.bgGeo(new BoxGeometry(span, 0.12, 0.3), 657944, { p: [0, H - 0.08, z] });
        k.bgGeo(new BoxGeometry(span - 0.1, 0.02, 0.18), glow(13154559), { p: [0, H - 0.145, z] });
      }
      for (let p = 0; p <= pairs; p++) k.bgGeo(new BoxGeometry(0.05, 0.02, laneLen), glow(VIOLET), { p: [-span / 2 + p * (pairW + PAIR_GAP) - PAIR_GAP / 2, H - 0.06, zMid] });
      for (const x of pairX) {
        for (const dx of [-0.9, 0, 0.9]) {
          k.bgGeo(new CylinderGeometry(0.2, 0.2, 0.04, 12, 1, true), "metal.dark", { p: [x + dx, H - 0.02, zA + 1.5] });
          k.bgGeo(new CylinderGeometry(0.15, 0.15, 0.01, 12), glow(16767400), { p: [x + dx, H - 0.045, zA + 1.5] });
        }
      }
      const starCols = [16777215, 16777215, TEAL, YELLOW, 16747216];
      for (let i = 0; i < k.n(110); i++) {
        const sz = k.range(0.02, 0.05);
        k.bgGeo(new BoxGeometry(sz, 5e-3, sz), glow(starCols[i % starCols.length]), { p: [k.range(-W / 2 + 0.55, W / 2 - 0.55), H - 0.054, k.range(-D / 2 + 0.6, D / 2)], r: [0, k.rnd() * 3, 0] });
      }
      k.env({ sky: 3027568, horizon: 2235972, ground: 1117986, background: 723998, fog: null, ibl: 0.35 });
      k.hemi(10133759, 2760776, 0.42);
      k.sun(15131391, 0.5, [0.25, 1, 0.45], { span: 16, target: [0, 0, zF - 6] });
      k.lamp([lx + 0.4, 2.7, zF + 2], 16773340, 6, 6, 1.6);
      k.lamp([lx + 1.2, 1.25, zF - HEAD_PIN + 1.6], 16777215, 9, 8, 1.3);
      k.lamp([0, 2.5, zA + 1.8], 16758904, 3.5, 7, 1.6);
    }
  }
};
function buildMr(k) {
  const Y = Number(k.param("mrTableY", 0.76));
  const zF = 0.3;
  const S = 0.2 / 1.066;
  const X2 = 0.5;
  const laneSlots = { cap: TEAL, kick: MAGENTA, accent: MAGENTA };
  const lane = k.asset("bowlingLane", { p: [0, Y, zF] }, { variant: "tabletop", slots: laneSlots });
  k.asset("bowlingLane", { p: [X2, Y, zF] }, { variant: "tabletop", slots: laneSlots });
  lane?.updateMatrixWorld(true);
  const pins = [];
  for (let i = 0; i < 10; i++) {
    const v = lane && anchorPosition(lane, `slot${i}`);
    pins.push(v ? [v.x, v.y, v.z] : [0, Y + 0.05, zF - 0.95]);
  }
  const top = pins[0][1];
  k.instances("bowlingPin", pins.map((p) => ({ p, s: S })));
  for (const p of pins) lowPin(k, [p[0] + X2, p[1], p[2]], S);
  k.spotList("pins", pins);
  k.spot("work", pins[0]);
  k.spot("foulLine", [0, top, zF]);
  k.spot("approach", [0, top, zF + 0.08]);
  k.spot("player", [0, 0, zF + 0.75], Math.PI);
  k.spotList("lanes", [[0, top, zF], [X2, top, zF]]);
  k.spot("gutterL", [-0.12, top - 0.01, zF - 0.3]);
  k.spot("gutterR", [0.12, top - 0.01, zF - 0.3]);
  const kx = 0.165;
  const xL = -kx - 0.02;
  const xR = X2 + kx + 0.02;
  const cxm = (xL + xR) / 2;
  const wAll = xR - xL;
  const zB = zF - 1.08;
  k.geo(rbox(wAll, 0.24, 0.1, 0.01), colorMat(1316410, "satin"), { p: [cxm, Y + 0.12, zB - 0.05] });
  k.geo(rbox(wAll, 0.06, 0.2, 0.01), colorMat(1316410, "satin"), { p: [cxm, Y + 0.2, zB + 0.04] });
  k.geo(new BoxGeometry(wAll - 0.02, 0.012, 8e-3), glow(TEAL), { p: [cxm, Y + 0.06, zB - 0.102] });
  k.geo(new BoxGeometry(wAll - 0.02, 0.012, 8e-3), glow(MAGENTA), { p: [cxm, Y + 0.225, zB + 0.142] });
  k.geo(new BoxGeometry(wAll - 0.04, 8e-3, 0.01), glow(15922431), { p: [cxm, Y + 0.172, zB + 0.13] });
  for (const [x, n] of [[0, 1], [X2, 2]]) {
    k.geo(new BoxGeometry(0.26, 0.1, 4e-3), glow(3812506), { p: [x, top + 0.05, zB + 4e-3] });
    k.geo(new BoxGeometry(0.26, 4e-3, 6e-3), glow(TEAL), { p: [x, top + 0.08, zB + 6e-3] });
    segDigit(k, n, [x, Y + 0.2, zB + 0.142], 0.04, glow(16777215));
  }
  const [rx, ry, rz] = ballReturn(k, X2 / 2, zF - 0.12, Y, 0.22);
  const by = ballOnRails(ry, 0.108 * 0.2, 0.22);
  const cols = [1929184, MAGENTA, ORANGE];
  const balls = cols.map((_, i) => [rx, by, rz + (0.62 + i * 0.235) * 0.22]);
  cols.forEach((c, i) => k.asset("ball", { p: balls[i] }, { variant: "bowling", scale: 0.2, color: c }));
  k.spot("ballReturn", balls[0]);
  k.spotList("balls", balls);
  const sy = Y + 0.42;
  scoreMonitor(k, cxm, sy, zB - 0.08, Y + 0.24, 0.36, -0.22);
  k.spot("scoreboard", [cxm, sy, zB - 0.06]);
  k.spot("console", [cxm, sy, zB - 0.06]);
  k.spot("rack", [rx, ry, rz + 0.2]);
  k.spot("table", [X2 + 0.35, Y, zF + 0.25]);
  k.spotList("seats", [[0.9, 0.45, zF + 0.7]]);
  k.spot("customer", [0.95, 0, zF + 0.2], -Math.PI / 2);
  k.spotList("queue", [[1, 0, zF + 0.8], [1.3, 0, zF + 1.1], [1.6, 0, zF + 1.4]]);
  k.spot("ui", [-0.5, Y + 0.6, zF + 0.1]);
  k.hemi(15265023, 4208714, 1);
  k.sun(16773856, 1.6, [0.4, 1, 0.5], { span: 2 });
  k.lamp([X2 / 2, Y + 0.5, zF - 0.7], 16777215, 1.2, 2, 1.5);
}
export {
  bowlingLane
};
