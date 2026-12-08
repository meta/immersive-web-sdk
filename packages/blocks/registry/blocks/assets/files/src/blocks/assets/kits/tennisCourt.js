/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BoxGeometry, BufferAttribute, BufferGeometry, CircleGeometry, Color, ConeGeometry, CylinderGeometry, SphereGeometry } from "@iwsdk/core";
import { anchorPosition } from "../asset.js";
import { noise3, rbox, rod } from "../core.js";
import { colorMat } from "../look.js";
const SPEC = {
  tennis: { L: 23.77, W: 10.97, OL: 36.57, OW: 18.29 },
  badminton: { L: 13.4, W: 6.1, OL: 17.4, OW: 10.1 },
  volleyball: { L: 18, W: 9, OL: 24, OW: 15 },
  basketball: { L: 28, W: 15, OL: 32, OW: 19 }
};
const POST = 2046508;
const SCREEN = 3108430;
function anchor(obj, name, fb) {
  if (!obj) return fb;
  obj.updateMatrixWorld(true);
  const a = anchorPosition(obj, name);
  return a ? [a.x, a.y, a.z] : fb;
}
function fence(k, a, b, H, screen = true) {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const len = Math.hypot(dx, dz);
  if (len < 0.05) return;
  const alongX = Math.abs(dx) > Math.abs(dz);
  const cx = (a[0] + b[0]) / 2;
  const cz = (a[1] + b[1]) / 2;
  const box = (l, h, t) => alongX ? new BoxGeometry(l, h, t) : new BoxGeometry(t, h, l);
  const at = (u) => [a[0] + dx * u / len, a[1] + dz * u / len];
  const posts = Math.max(1, Math.round(len / 3));
  for (let i = 0; i <= posts; i++) {
    const [x, z] = at(len * i / posts);
    k.geo(new BoxGeometry(0.07, H, 0.07), POST, { p: [x, H / 2, z] });
    k.geo(new CylinderGeometry(0.05, 0.05, 0.03, 8), POST, { p: [x, H + 0.015, z] });
  }
  const ws = 2;
  if (screen) {
    k.geo(box(len, ws - 0.06, 0.012), colorMat(SCREEN, "matte"), { p: [cx, (ws - 0.06) / 2 + 0.04, cz] });
    k.geo(box(len, 0.1, 0.014), colorMat(15921898, "matte"), { p: [cx, ws - 0.25, cz] });
  }
  for (const y of [ws, H - 0.02]) k.geo(rod([a[0], y, a[1]], [b[0], y, b[1]], 0.022, 0.022, 6), POST);
  const wire = colorMat(10134430, "metal");
  const step = 0.16;
  const y0 = screen ? ws : 0.05;
  const hTop = H - y0;
  for (let u = step / 2; u < len; u += step) {
    const [x, z] = at(u);
    k.geo(new BoxGeometry(8e-3, hTop, 8e-3), wire, { p: [x, y0 + hTop / 2, z] });
  }
  for (let y = y0 + step; y < H - 0.05; y += step) k.geo(box(len, 8e-3, 8e-3), wire, { p: [cx, y, cz] });
  k.bgGeo(box(len, hTop, 4e-3), colorMat(6122084, "glass"), { p: [cx, y0 + hTop / 2, cz] });
  if (!screen) k.geo(rod([a[0], 0.06, a[1]], [b[0], 0.06, b[1]], 0.02, 0.02, 6), POST);
  k.solid(alongX ? [len, H, 0.1] : [0.1, H, len], [cx, H / 2, cz]);
}
function floodlight(k, x, z, H = 8) {
  k.bgGeo(rod([x, 0, z], [x, H, z], 0.09, 0.06, 10), "metal.steel");
  k.bgGeo(new CylinderGeometry(0.2, 0.22, 0.25, 10), "stone.light", { p: [x, 0.12, z] });
  const yaw = Math.atan2(-x, -z);
  const ox = Math.sin(yaw);
  const oz = Math.cos(yaw);
  const rx = Math.cos(yaw);
  const rz = -Math.sin(yaw);
  k.bgGeo(rod([x - rx * 0.7, H, z - rz * 0.7], [x + rx * 0.7, H, z + rz * 0.7], 0.03, 0.03, 6), "metal.dark");
  for (const s of [-0.45, 0.45]) {
    const hx = x + rx * s + ox * 0.15;
    const hz = z + rz * s + oz * 0.15;
    k.bgGeo(new BoxGeometry(0.6, 0.42, 0.18), "metal.dark", { p: [hx, H + 0.05, hz], r: [0.5, yaw, 0] });
    k.bgGeo(new BoxGeometry(0.5, 0.32, 0.02), colorMat(16774876, "glow"), { p: [hx + ox * 0.1, H, hz + oz * 0.1], r: [0.5, yaw, 0] });
  }
}
function umpireChair(k, x, z, ry) {
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  const P = (lx, y, lz) => [x + lx * c + lz * s, y, z - lx * s + lz * c];
  const frame = "paint.white";
  for (const lx of [-0.35, 0.35]) {
    k.geo(rod(P(lx, 0, -0.45), P(lx, 1.75, -0.15), 0.025, 0.025, 6), frame);
    k.geo(rod(P(lx, 0, 0.45), P(lx, 1.75, 0.15), 0.025, 0.025, 6), frame);
    k.geo(rod(P(lx, 1.75, -0.2), P(lx, 2.45, -0.2), 0.02, 0.02, 6), frame);
  }
  for (let i = 1; i <= 5; i++) {
    const y = i * 0.3;
    const lz = 0.45 - 0.3 * y / 1.75;
    k.geo(rod(P(-0.35, y, lz), P(0.35, y, lz), 0.018, 0.018, 6), frame);
  }
  k.geo(rbox(0.7, 0.05, 0.5, 0.01), "wood.mid", { p: P(0, 1.78, 0), r: [0, ry, 0] });
  k.geo(rbox(0.7, 0.45, 0.04, 0.01), "wood.mid", { p: P(0, 2.1, -0.22), r: [0, ry, 0] });
  k.geo(rbox(0.8, 0.035, 0.25, 0.01), "wood.mid", { p: P(0, 1.25, 0.55), r: [0, ry, 0] });
  k.geo(rbox(0.9, 0.04, 0.7, 0.01), "paint.primary", { p: P(0, 2.47, 0), r: [0, ry, 0] });
  return P(0, 1.8, 0);
}
function ballHopper(k, x, z) {
  const wire = "metal.chrome";
  const legs = "metal.dark";
  for (const [lx, lz] of [[-0.16, -0.16], [0.16, -0.16], [0.16, 0.16], [-0.16, 0.16]]) {
    k.geo(rod([x + lx * 1.3, 0.03, z + lz * 1.3], [x + lx, 0.5, z + lz], 0.014, 0.014, 6), legs);
    k.geo(new CylinderGeometry(0.03, 0.035, 0.03, 8), "rubber.black", { p: [x + lx * 1.3, 0.015, z + lz * 1.3] });
  }
  for (const s of [-1, 1]) {
    k.geo(new BoxGeometry(0.4, 0.014, 0.014), legs, { p: [x, 0.2, z + s * 0.198] });
    k.geo(new BoxGeometry(0.014, 0.014, 0.4), legs, { p: [x + s * 0.198, 0.2, z] });
  }
  for (const y of [0.5, 0.62, 0.74, 0.86]) {
    k.geo(new BoxGeometry(0.34, 8e-3, 8e-3), wire, { p: [x, y, z - 0.17] });
    k.geo(new BoxGeometry(0.34, 8e-3, 8e-3), wire, { p: [x, y, z + 0.17] });
    k.geo(new BoxGeometry(8e-3, 8e-3, 0.34), wire, { p: [x - 0.17, y, z] });
    k.geo(new BoxGeometry(8e-3, 8e-3, 0.34), wire, { p: [x + 0.17, y, z] });
  }
  k.geo(new BoxGeometry(0.34, 8e-3, 0.34), wire, { p: [x, 0.5, z] });
  for (const lx of [-0.17, 0.17]) k.geo(rod([x + lx, 0.86, z], [x + lx, 1.05, z], 8e-3, 8e-3, 5), wire);
  k.geo(new BoxGeometry(0.36, 0.012, 0.012), wire, { p: [x, 1.05, z] });
  const pts = [];
  for (let iy = 0; iy < 4; iy++) for (let ix = 0; ix < 4; ix++) for (let iz = 0; iz < 4; iz++) pts.push([x - 0.12 + ix * 0.075 + iy % 2 * 0.02, 0.54 + iy * 0.065, z - 0.12 + iz * 0.075 + iy % 2 * 0.02]);
  return pts;
}
function cheapBalls(k, pts) {
  const felt = colorMat(13952586, "matte");
  for (const p of pts) k.geo(new SphereGeometry(0.034, 6, 5), felt, { p });
}
function miniNet(k, z, width, top) {
  const hw = width / 2;
  const net = colorMat(1776930, "matte");
  for (const s of [-1, 1]) {
    k.geo(rod([s * hw, 0, z], [s * hw, top + 0.02, z], 0.015, 0.015, 8), "paint.dark");
    k.geo(rbox(0.06, 0.02, 0.45, 8e-3), "paint.dark", { p: [s * hw, 0.01, z] });
  }
  const bottom = Math.max(0.03, top - 0.75);
  for (let x = -hw + 0.08; x < hw; x += 0.08) k.geo(new BoxGeometry(4e-3, top - bottom, 4e-3), net, { p: [x, (top + bottom) / 2, z] });
  for (let y = bottom; y < top; y += 0.08) k.geo(new BoxGeometry(width, 4e-3, 4e-3), net, { p: [0, y, z] });
  k.geo(new BoxGeometry(width, 0.05, 0.012), "paint.white", { p: [0, top - 0.025, z] });
  return [0, top, z];
}
function tintedPlane(k, w, d, cx, cz, y, step, base, f) {
  const nx = Math.max(1, Math.round(w / step));
  const nz = Math.max(1, Math.round(d / step));
  const c = new Color(base);
  const { r, g, b } = c;
  const pos = [];
  const col = [];
  const idx = [];
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      const x = cx - w / 2 + w * i / nx;
      const z = cz - d / 2 + d * j / nz;
      pos.push(x, y, z);
      const t = f(x, z);
      col.push(r * t, g * t, b * t);
      if (i < nx && j < nz) {
        const a = j * (nx + 1) + i;
        idx.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2);
      }
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  k.geo(geo, "vc.matte");
}
function standX(k, x0, z0, z1) {
  const len = z1 - z0;
  const cz = (z0 + z1) / 2;
  const alu = "metal.steel";
  const plank = colorMat(13225168, "satin");
  const seats = [];
  for (let t = 0; t < 3; t++) {
    const fy = 0.25 + t * 0.4;
    const fx = x0 + 0.35 + t * 0.8;
    k.geo(new BoxGeometry(0.28, 0.035, len), plank, { p: [fx, fy, cz] });
    k.geo(new BoxGeometry(0.3, 0.045, len), plank, { p: [fx + 0.38, fy + 0.45, cz] });
    for (let z = z0 + 0.6; z < z1; z += 2.4) seats.push([fx + 0.38, fy + 0.47, z], [fx + 0.38, fy + 0.47, z + 1.2]);
  }
  for (let z = z0 + 0.15; z <= z1 - 0.1; z += Math.max(1, len / Math.round(len / 2.3))) {
    k.geo(rod([x0 + 0.2, 0, z], [x0 + 2.5, 1.55, z], 0.03, 0.03, 6), alu);
    for (const lx of [0.35, 1.15, 1.95, 2.5]) k.geo(new BoxGeometry(0.05, 0.25 + (lx - 0.35) * 0.62 + 0.4, 0.05), alu, { p: [x0 + lx, (0.25 + (lx - 0.35) * 0.62 + 0.4) / 2, z] });
  }
  k.geo(rod([x0 + 2.65, 1.2, z0], [x0 + 2.65, 1.2, z1], 0.025, 0.025, 6), alu);
  k.geo(rod([x0 + 2.65, 2.2, z0], [x0 + 2.65, 2.2, z1], 0.025, 0.025, 6), alu);
  for (let z = z0; z <= z1 + 0.01; z += len / 4) k.geo(rod([x0 + 2.65, 0, z], [x0 + 2.65, 2.2, z], 0.025, 0.025, 6), alu);
  k.solid([2.8, 1.6, len], [x0 + 1.4, 0.8, cz]);
  return seats;
}
function waterCooler(k, x, z) {
  k.geo(rbox(0.5, 0.03, 0.4, 0.01), "plastic.white", { p: [x, 0.72, z] });
  for (const [lx, lz] of [[-0.22, -0.17], [0.22, -0.17], [0.22, 0.17], [-0.22, 0.17]]) k.geo(rod([x + lx, 0, z + lz], [x + lx, 0.71, z + lz], 0.012, 0.012, 6), "metal.steel");
  k.geo(new CylinderGeometry(0.16, 0.16, 0.42, 16), colorMat(15759902, "gloss"), { p: [x - 0.05, 0.95, z] });
  k.geo(new CylinderGeometry(0.165, 0.165, 0.06, 16), "plastic.white", { p: [x - 0.05, 1.19, z] });
  k.geo(new BoxGeometry(0.42, 0.04, 0.02), "plastic.white", { p: [x - 0.05, 1.04, z] });
  k.geo(new BoxGeometry(0.05, 0.05, 0.06), "plastic.white", { p: [x - 0.05, 0.82, z - 0.17] });
  k.geo(new CylinderGeometry(0.035, 0.028, 0.2, 10), "plastic.white", { p: [x + 0.17, 0.84, z + 0.08] });
  return [x - 0.05, 1.22, z];
}
function towelRack(k, x, z) {
  const steel = "metal.chrome";
  for (const s of [-0.45, 0.45]) {
    k.geo(rod([x - 0.25, 0, z + s], [x, 1.1, z + s], 0.014, 0.014, 6), steel);
    k.geo(rod([x + 0.25, 0, z + s], [x, 1.1, z + s], 0.014, 0.014, 6), steel);
  }
  k.geo(rod([x, 1.1, z - 0.45], [x, 1.1, z + 0.45], 0.014, 0.014, 6), steel);
  const cols = [16052712, 3108776, 16052712, 14240570];
  cols.forEach((c, i) => {
    const tz = z - 0.32 + i * 0.21;
    k.geo(new BoxGeometry(0.02, 0.6, 0.18), colorMat(c, "matte"), { p: [x - 0.03, 0.82, tz], r: [0, 0, 0.08] });
    k.geo(new BoxGeometry(0.02, 0.6, 0.18), colorMat(c, "matte"), { p: [x + 0.03, 0.82, tz], r: [0, 0, -0.08] });
    k.geo(new BoxGeometry(0.022, 0.04, 0.182), colorMat(c === 16052712 ? 3108776 : 16052712, "matte"), { p: [x - 0.055, 0.6, tz], r: [0, 0, 0.08] });
  });
}
function banner(k, x, z, face, base, accent, w = 3.2) {
  const ox = x + face * 0.03;
  k.geo(new BoxGeometry(0.01, 0.8, w), colorMat(base, "matte"), { p: [ox, 1.2, z] });
  k.geo(new BoxGeometry(0.012, 0.12, w * 0.7), colorMat(accent, "matte"), { p: [ox + face * 2e-3, 1.05, z + w * 0.08] });
  k.geo(new BoxGeometry(0.012, 0.06, w * 0.5), colorMat(16777215, "matte"), { p: [ox + face * 2e-3, 1.32, z + w * 0.08] });
  k.geo(new CircleGeometry(0.24, 16).rotateY(face > 0 ? Math.PI / 2 : -Math.PI / 2), colorMat(13952586, "matte"), { p: [ox + face * 3e-3, 1.2, z - w * 0.34] });
}
const tennisCourt = {
  tennisCourt: {
    desc: "Outdoor park tennis court at golden hour: blue hard court with regulation lines on a green surround, net with centre strap, ball machine and wire ball hopper, player benches and an umpire chair, chain-link fence with green windscreens, floodlight masts, an aluminium spectator stand behind the open side fence, water cooler, towel rack and sponsor banners, trees and park paths; params.sport switches to badminton, volleyball or basketball",
    tags: ["tennis", "court", "sports", "racket", "ball machine", "badminton", "volleyball", "basketball", "net", "outdoor", "park", "practice"],
    theme: "casual",
    size: [44, 54],
    params: {
      sport: "'tennis' (default) | 'badminton' | 'volleyball' | 'basketball': court lines, net / hoops and launcher follow"
    },
    spots: {
      player: "behind the near baseline (tennis / volleyball serve), inside it for badminton, free-throw line for basketball",
      work: "net top centre (tennis / badminton / volleyball) or far rim centre (basketball)",
      customer: "opponent position on the far baseline, facing the player",
      queue: "player-bench seat points beside the net (list)",
      ui: "left of the court near the player, above the fence screen",
      net: "net top centre (rim for basketball)",
      machine: "ball machine muzzle on the far side (launches toward the player; rack top for basketball)",
      hopper: "top of the ball hopper beside the player (refill / grab point)",
      balls: "loose ball positions on the near side (list, ground)",
      targets: "aim targets on the far court: service boxes and deep corners (list, ground)",
      serve: "serve position behind the near baseline (feet)",
      court: "court centre at the net line (ground)",
      hoop: "basketball rim centre (far court hoop for basketball; the net top for net sports)",
      umpire: "umpire chair seat",
      bleachers: "spectator stand seat points behind the open right fence, facing the court (list)",
      cooler: "top of the courtside water cooler on the right apron"
    },
    build(k) {
      const req = k.param("sport", "tennis");
      const sport = req in SPEC ? req : "tennis";
      const sp = SPEC[sport];
      const hl = sp.L / 2;
      const hw = sp.W / 2;
      const ballVariant = sport === "basketball" ? "basketball" : sport === "volleyball" ? "volleyball" : "tennis";
      const machineVariant = sport === "badminton" ? "shuttle" : sport === "volleyball" ? "cannon" : "tennis";
      const racketVariant = sport === "badminton" ? "badminton" : "tennis";
      if (k.mr) {
        const lines = colorMat(16777215, "matte");
        const top = sport === "badminton" ? 1.55 : sport === "volleyball" ? 2 : 0.8;
        let work;
        if (sport === "basketball") {
          const h = k.asset("basketballHoop", { p: [0, 0, -1.6] }, { variant: "arcade" });
          work = anchor(h, "rim", [0, 1.6, -1.2]);
          k.spot("hoop", work);
          k.spot("machine", [0.9, 1, -0.6]);
        } else {
          const tape = [[-1.5, -2.2, 1.5, -2.2], [-1.5, 2.2, 1.5, 2.2], [-1.5, -2.2, -1.5, 2.2], [1.5, -2.2, 1.5, 2.2], [0, -1.2, 0, 1.2], [-1.5, 1.2, 1.5, 1.2], [-1.5, -1.2, 1.5, -1.2]];
          for (const [x0, z0, x1, z1] of tape) {
            const len = Math.hypot(x1 - x0, z1 - z0);
            k.geo(new BoxGeometry(x0 === x1 ? 0.05 : len, 3e-3, x0 === x1 ? len : 0.05), lines, { p: [(x0 + x1) / 2, 15e-4, (z0 + z1) / 2] });
          }
          work = miniNet(k, 0, 3, top);
          const m = k.asset("ballMachine", { p: [0.4, 0, -1.9] }, { variant: machineVariant, state: { on: true } });
          k.spot("machine", anchor(m, "muzzle", [0.4, 0.6, -1.7]));
          k.spot("hoop", work);
        }
        k.spot("work", work);
        k.spot("net", work);
        k.spot("player", [0, 0, 1.7], Math.PI);
        k.spot("serve", [0.4, 0, 2], Math.PI);
        k.spot("customer", [-0.4, 0, -1.8], 0);
        k.spot("court", [0, 0, 0]);
        k.spot("umpire", [-1.9, 1, 0]);
        k.spot("ui", [-1.3, 1.4, 0.6]);
        k.spotList("queue", [[1.9, 0, 1], [1.9, 0, 1.6]]);
        k.spotList("bleachers", [[1.9, 0.45, 1]]);
        const hop = ballHopper(k, 1.1, 2);
        k.spot("hopper", [1.1, 1.05, 2]);
        if (ballVariant === "tennis") cheapBalls(k, hop);
        const loose2 = [[-0.6, 0, 1.3], [0.3, 0, 0.8], [-1.1, 0, 0.5], [0.8, 0, 0.4]];
        if (ballVariant === "tennis") cheapBalls(k, loose2.map((p) => [p[0], 0.034, p[2]]));
        else k.instances("ball", loose2.map((p) => ({ p })), { variant: ballVariant });
        k.spotList("balls", loose2);
        k.spotList("targets", [[-0.75, 0, -0.6], [0.75, 0, -0.6], [-1.2, 0, -1.9], [1.2, 0, -1.9]]);
        if (sport !== "basketball") k.asset("racket", { p: [1.3, 0.02, 1.3], rx: -Math.PI / 2, ry: 0.4 }, { variant: racketVariant });
        k.hemi(15660287, 9083514, 1);
        k.sun(16773596, 1.7, [-0.5, 0.9, 0.4], { span: 4 });
        return;
      }
      const EW = Math.max(18.29, sp.OW + 0.6);
      const EL = Math.max(36.57, sp.OL + 0.6);
      const ex = EW / 2;
      const ez = EL / 2;
      k.backdrop("skyDome", { p: [0, 0, 0] }, { variant: "sunset" });
      k.backdrop("horizonRing", { p: [0, 0, 0] }, { variant: "hills" });
      k.terrain({ size: Math.max(k.w, k.d) + 40, res: 40, amp: 0.5, palette: "grass", flatRadius: Math.hypot(ex, ez) + 5, edgeDip: 0.6, seed: k.seed + 5 });
      k.geo(new BoxGeometry(EW, 0.016, EL), colorMat(4950618, "matte"), { p: [0, 8e-3, 0] });
      const pave = colorMat(12169634, "matte");
      k.bgGeo(new BoxGeometry(EW + 4, 0.01, 1.6), pave, { p: [0, 5e-3, ez + 0.9] });
      k.bgGeo(new BoxGeometry(EW + 4, 0.01, 1.6), pave, { p: [0, 5e-3, -ez - 0.9] });
      k.bgGeo(new BoxGeometry(1.6, 0.01, EL + 0.2), pave, { p: [ex + 0.9, 5e-3, 0] });
      k.bgGeo(new BoxGeometry(1.6, 0.01, EL + 0.2), pave, { p: [-ex - 0.9, 5e-3, 0] });
      k.asset("courtSurface", { p: [0, sport === "tennis" ? 2e-3 : 4e-3, 0] }, { variant: sport });
      if (sport === "tennis") {
        const sd = k.seed;
        tintedPlane(k, EW, EL, 0, 0, 0.0255, 0.9, 4950618, (x, z) => {
          const edge = Math.min(ex - Math.abs(x), ez - Math.abs(z));
          return (0.86 + 0.12 * noise3(x * 0.35, 0, z * 0.35, sd + 11) + 0.06 * noise3(x * 1.7, 2, z * 1.7, sd + 12)) * (0.8 + 0.2 * Math.min(1, edge / 1.5));
        });
        tintedPlane(k, sp.W, sp.L, 0, 0, 0.0335, 0.42, 3829413, (x, z) => {
          let t = 0.88 + 0.12 * noise3(x * 0.45, 0, z * 0.45, sd + 21) + 0.06 * noise3(x * 2.5, 1, z * 2.5, sd + 22);
          for (const s of [-1, 1]) {
            const dz = (Math.abs(z) - (hl - 0.6)) / 1.6;
            const wear = Math.exp(-(x * x) / 9 - dz * dz) * (Math.sign(z) === s ? 1 : 0);
            const tee = Math.exp(-(x * x) / 1.2 - (z - s * 6.4) * (z - s * 6.4) / 1);
            t += 0.16 * wear + 0.06 * tee;
          }
          return Math.min(1.2, t);
        });
      }
      let net;
      let rimFar;
      if (sport === "basketball") {
        const hoopAt = (zEnd, ry) => {
          const target = zEnd - Math.sign(zEnd) * 1.575;
          const h = k.asset("basketballHoop", { p: [0, 0, zEnd], ry }, { variant: "freestanding" });
          let r = anchor(h, "rim", [0, 3.05, target]);
          if (h) {
            h.position.z += target - r[2];
            r = anchor(h, "rim", r);
          }
          return r;
        };
        rimFar = hoopAt(-hl, 0);
        hoopAt(hl, Math.PI);
        net = rimFar;
      } else {
        const n = k.asset("sportsNet", { p: [0, 0.03, 0] }, { variant: sport });
        net = anchor(n, "top", [0, sport === "tennis" ? 0.94 : sport === "badminton" ? 1.55 : 2.43, 0]);
      }
      k.spot("net", net);
      k.spot("work", net);
      k.spot("court", [0, 0.03, 0]);
      const playerZ = sport === "tennis" ? hl + 0.7 : sport === "badminton" ? hl - 1.2 : sport === "volleyball" ? hl + 1 : -hl + 5.8 + 0.2;
      k.spot("player", [sport === "tennis" ? 0.6 : 0, 0, playerZ], Math.PI);
      k.spot("serve", [sport === "basketball" ? 0 : 0.8, 0, sport === "basketball" ? playerZ : hl + 0.3], Math.PI);
      k.spot("customer", sport === "basketball" ? [1.8, 0, -hl + 3] : [-0.8, 0, sport === "tennis" ? -hl - 0.6 : -hl + 0.8], 0);
      const sb = sport === "tennis" ? 6.4 : sport === "badminton" ? 1.98 : 3;
      const ty = 0.047;
      const targets = [[-hw / 2, ty, -sb / 2], [hw / 2, ty, -sb / 2], [-hw + 1.4, ty, -hl + 1.4], [hw - 1.4, ty, -hl + 1.4], [1.6, ty, -hl + 1.8]];
      k.spotList("targets", targets);
      if (sport !== "basketball") {
        const big = sport === "tennis" ? 1 : 0.7;
        targets.forEach((t, i) => {
          const r = (i < 2 ? 1.1 : 0.9) * big;
          const y = t[1];
          k.geo(new CircleGeometry(r, 32).rotateX(-Math.PI / 2), colorMat(16777215, "matte"), { p: [t[0], y, t[2]] });
          k.geo(new CircleGeometry(r * 0.82, 32).rotateX(-Math.PI / 2), colorMat(15217450, "matte"), { p: [t[0], y + 2e-3, t[2]] });
          k.geo(new CircleGeometry(r * 0.52, 28).rotateX(-Math.PI / 2), colorMat(16777215, "matte"), { p: [t[0], y + 4e-3, t[2]] });
          k.geo(new CircleGeometry(r * 0.3, 24).rotateX(-Math.PI / 2), colorMat(16176186, "matte"), { p: [t[0], y + 6e-3, t[2]] });
          k.geo(new ConeGeometry(0.2, 0.62, 14), colorMat(16738836, "satin"), { p: [t[0], y + 0.32, t[2]] });
          k.geo(new CylinderGeometry(0.1, 0.13, 0.1, 14), colorMat(16777215, "satin"), { p: [t[0], y + 0.36, t[2]] });
          k.geo(rod([t[0], y + 0.6, t[2]], [t[0], y + 1.7, t[2]], 0.015, 0.015, 6), "plastic.white");
          k.geo(new BoxGeometry(0.5, 0.32, 0.01), colorMat(i % 2 ? 16176186 : 16738836, "matte"), { p: [t[0] + 0.25, y + 1.52, t[2]] });
          k.geo(new BoxGeometry(0.36, 0.025, 0.36), colorMat(16738836, "satin"), { p: [t[0], y + 0.013, t[2]] });
        });
      }
      if (sport === "basketball") {
        const rack = k.asset("ballRack", { p: [hw + 1.2, 0.02, -hl + 6], ry: -Math.PI / 2 }, { variant: "basketball" });
        k.spot("machine", anchor(rack, "top", [hw + 1.2, 1.1, -hl + 6]));
      } else {
        const mz = sport === "tennis" ? -hl + 3.2 : -hl + 1;
        k.geo(rbox(1.5, 0.012, 1.5, 5e-3), colorMat(16176186, "matte"), { p: [-0.9, 0.047, mz] });
        k.geo(rbox(1.2, 0.012, 1.2, 5e-3), colorMat(1911354, "matte"), { p: [-0.9, 0.05, mz] });
        const m = k.asset("ballMachine", { p: [-0.9, 0.056, mz], ry: 0.04 }, { variant: machineVariant, state: { on: true } });
        k.spot("machine", anchor(m, "muzzle", [-0.9, 0.7, mz + 0.4]));
      }
      const hopX = sport === "tennis" ? -2.5 : -1.6;
      const hopZ = playerZ + 0.9;
      if (sport !== "basketball") {
        const hop = ballHopper(k, hopX, hopZ);
        k.spot("hopper", [hopX, 1.05, hopZ]);
        if (ballVariant === "tennis") cheapBalls(k, hop);
      } else k.spot("hopper", [hw + 1.2, 1.1, -hl + 6]);
      const loose = [];
      const nLoose = ballVariant === "tennis" ? k.n(22, 6) : k.n(3, 1);
      for (let i = 0; i < nLoose; i++) {
        const nearNet = i % 3 === 0;
        const x = k.range(-hw - 1, hw + 1);
        const z = nearNet ? k.range(0.4, 1.6) : k.range(2, hl + 2.5);
        if (Math.abs(x - 0.6) < 0.8 && Math.abs(z - playerZ) < 0.8) continue;
        loose.push([x, 0.041, z]);
      }
      for (let i = 0; i < (ballVariant === "tennis" ? k.n(10, 3) : 0); i++) loose.push([k.range(-4, 4), 0.041, -ez + 0.25 + k.range(0, 0.3)]);
      if (ballVariant === "tennis") cheapBalls(k, loose.map((p) => [p[0], p[1] + 0.034, p[2]]));
      else k.instances("ball", loose.map((p) => ({ p, ry: k.rnd() * 6 })), { variant: ballVariant });
      k.spotList("balls", loose.slice(0, 12));
      const benchX = Math.min(ex - 0.8, hw + 1.6);
      const seats = [];
      for (const z of [-2, 2]) {
        const b = k.asset("bench", { p: [benchX, 0.02, z], ry: -Math.PI / 2 }, { variant: "plain" });
        const st = anchor(b, "seat", [benchX, 0.45, z]);
        seats.push([st[0], st[1], st[2] - 0.35], [st[0], st[1], st[2] + 0.35]);
      }
      k.spotList("queue", seats);
      k.spot("umpire", umpireChair(k, -benchX, 0, Math.PI / 2));
      if (sport !== "basketball") {
        k.asset("racket", { p: [benchX - 0.1, 0.5, 2.3], rx: -Math.PI / 2, ry: 0.3 }, { variant: racketVariant });
      }
      k.geo(rbox(0.32, 0.03, 0.5, 0.012), colorMat(16052712, "matte"), { p: [benchX, 0.48, 1.55] });
      k.geo(new BoxGeometry(0.33, 0.032, 0.06), colorMat(3108776, "matte"), { p: [benchX, 0.48, 1.45] });
      k.geo(new CylinderGeometry(0.035, 0.035, 0.22, 10), colorMat(4174040, "gloss"), { p: [benchX - 0.1, 0.57, 1.15] });
      k.geo(new CylinderGeometry(0.02, 0.03, 0.04, 10), "plastic.white", { p: [benchX - 0.1, 0.7, 1.15] });
      k.asset("signboard", { p: [0, 1.95, -ez + 0.1], s: 1.8 }, { variant: "fascia", params: { text: sport === "tennis" ? "RIVERSIDE TENNIS CLUB" : "RIVERSIDE SPORTS CLUB" } });
      k.asset("scoreboard", { p: [-hw + 0.5, 0.02, -ez + 0.5] }, { variant: sport === "tennis" ? "tennis" : sport === "basketball" ? "arena" : "flip" });
      k.spot("ui", [-ex + 1.3, 2.1, playerZ - 4.5]);
      const ax = ex - 0.75;
      for (const z of [5.2, 7]) k.asset("bench", { p: [ax, 0.02, z], ry: -Math.PI / 2 }, { variant: "plain" });
      k.geo(rbox(0.36, 0.22, 0.6, 0.04), colorMat(1916267, "satin"), { p: [ax - 0.05, 0.58, 5] });
      k.geo(rbox(0.3, 0.03, 0.45, 0.012), colorMat(16052712, "matte"), { p: [ax, 0.48, 6.85] });
      k.spot("cooler", waterCooler(k, ax - 0.1, 8.7));
      towelRack(k, ax - 0.05, 3.7);
      k.asset("scoreboard", { p: [ax + 0.25, 0.02, 10.6], ry: -Math.PI / 2 }, { variant: "tennis" });
      banner(k, ex, 6, -1, 1916267, 16176186);
      banner(k, ex, 9.6, -1, 14240570, 1916267, 2.6);
      banner(k, -ex, 6, 1, 1916267, 14240570);
      banner(k, -ex, -6, 1, 16052712, 3108776);
      banner(k, ex, -9, -1, 16052712, 14240570);
      const FH = 3.2;
      const gz0 = ez - 4.2;
      const gz1 = ez - 3;
      fence(k, [-ex, -ez], [ex, -ez], FH);
      fence(k, [-ex, ez], [ex, ez], FH);
      fence(k, [-ex, -ez], [-ex, ez], FH);
      fence(k, [ex, -ez], [ex, -6.5], FH);
      fence(k, [ex, -6.5], [ex, 3.5], FH, false);
      fence(k, [ex, 3.5], [ex, gz0], FH);
      fence(k, [ex, gz1], [ex, ez], FH);
      k.geo(rod([ex, FH, gz0], [ex, FH, gz1], 0.03, 0.03, 6), POST);
      k.geo(rbox(0.04, 2, 1.1, 0.01), colorMat(10134430, "metal"), { p: [ex + 0.5, 1.02, gz0 + 0.05], r: [0, -1.2, 0] });
      const masts = [[-ex - 0.4, -ez + 6], [ex + 0.4, -ez + 6], [-ex - 0.4, ez - 6], [ex + 0.4, ez - 6], [-ex - 0.4, 0], [ex + 0.4, 0]];
      for (const [x, z] of masts) floodlight(k, x, z);
      const bseats = standX(k, ex + 0.5, -6.2, 3.2);
      k.spotList("bleachers", bseats);
      const crowd = [];
      for (const i of [0, 3, 6, 9, 13, 16]) {
        const p = bseats[i];
        if (p) crowd.push({ p: [p[0] + 0.05, p[1] - 0.47, p[2]], ry: -Math.PI / 2 + k.range(-0.25, 0.25) });
      }
      k.instances("crowdMember", crowd.slice(0, k.n(crowd.length, 2)), { variant: "audience", seed: k.seed + 4 });
      k.spot("hoop", rimFar ?? net);
      k.asset("bench", { p: [-ex + 4, 0, ez + 2.3], ry: Math.PI }, { variant: "plain" });
      k.asset("bench", { p: [ex - 6, 0, ez + 2.3], ry: Math.PI }, { variant: "plain" });
      for (const x of [-ex + 1, ex - 2]) k.asset("streetLamp", { p: [x, 0, ez + 2.2] }, { variant: "park" });
      const trees = [];
      const oaks = [];
      const bushes = [];
      const R0 = Math.hypot(ex, ez);
      for (let tries = 0; trees.length + oaks.length < k.n(18, 8) && tries < 1500; tries++) {
        const a = k.rnd() * Math.PI * 2;
        const r = R0 * 0.75 + 4 + k.rnd() * 18;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r * 1.05;
        if (Math.abs(x) < ex + 3.5 && Math.abs(z) < ez + 3.5) continue;
        const pl = { p: [x, k.surfaceAt(x, z) - 0.05, z], ry: k.rnd() * 6.28, s: 0.9 + k.rnd() * 0.6 };
        ((trees.length + oaks.length) % 10 === 0 ? oaks : trees).push(pl);
      }
      k.instances("tree", trees, { variant: "pine", seed: 2 });
      k.instances("tree", oaks, { variant: "round", seed: 6 });
      for (let x = -ex - 1; x < ex + 2; x += 6.5) if (Math.abs(x - (ex - 6)) > 1.2 && Math.abs(x - (-ex + 4)) > 1.2) bushes.push({ p: [x + k.range(-0.4, 0.4), 0, ez + 3.6], ry: k.rnd() * 6, s: 0.8 + k.rnd() * 0.4 });
      k.instances("bush", bushes, { variant: "green", seed: 3 });
      k.env({ sky: 9418982, horizon: 16177584, ground: 6257221, background: 15324086, fog: { color: 15390908, near: 60, far: 170 }, ibl: 0.45 });
      k.hemi(13622517, 5201984, 0.5);
      k.sun(16764822, 3, [-0.8, 0.42, -0.4], { span: 24 });
    }
  }
};
export {
  tennisCourt
};
