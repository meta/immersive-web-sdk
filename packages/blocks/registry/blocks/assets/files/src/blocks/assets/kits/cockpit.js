/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BoxGeometry, CylinderGeometry, DoubleSide, MeshStandardMaterial, SphereGeometry } from "@iwsdk/core";
import { anchorPosition } from "../asset.js";
import { rbox, rod, tube } from "../core.js";
import { surface } from "../geo.js";
import { tileFloor } from "../kit-ctx.js";
import { colorMat, doubleSided } from "../look.js";
const VEHICLES = ["helicopter", "plane", "submarine", "spaceship"];
const CFG = {
  helicopter: {
    sill: 0.6,
    roof: 2.15,
    zS: 0.05,
    noseD: 1.55,
    roofD: 0.55,
    sideWin: 1.05,
    rearZ: 2.7,
    posts: [Math.PI / 2 - 0.98, Math.PI / 2 + 0.98],
    bulge: 0.16,
    hull: 3949129,
    trim: 2303788,
    outer: 13120811,
    floor: [2895926, 3356735],
    seat: 3027771,
    strap: 14722082,
    glass: 13625074,
    outsideY: -0.85
  },
  plane: {
    sill: 1.02,
    roof: 2,
    zS: -0.15,
    noseD: 0.95,
    roofD: 0.3,
    sideWin: 1,
    rearZ: 2.2,
    posts: [Math.PI / 2 - 0.5, Math.PI / 2 + 0.5],
    bulge: 0.06,
    hull: 13616302,
    trim: 2828840,
    outer: 15921386,
    floor: [5917244, 6443330],
    seat: 7227954,
    strap: 2763306,
    glass: 14216436,
    outsideY: -1.55
  },
  spaceship: {
    sill: 0.82,
    roof: 2.35,
    zS: 0.15,
    noseD: 1.75,
    roofD: 0.7,
    sideWin: 0.95,
    rearZ: 2.6,
    posts: [Math.PI / 2 - 0.92, Math.PI / 2 + 0.92],
    bulge: 0.2,
    hull: 14080993,
    trim: 2896184,
    outer: 15264751,
    floor: [3817544, 4344147],
    seat: 3488581,
    strap: 16747050,
    glass: 12574975,
    outsideY: 0
  }
};
function ell(a, b, zS, y, th) {
  return [-a * Math.cos(th), y, zS - b * Math.sin(th)];
}
function canopyPt(c, a, th, v) {
  const s = ell(a, c.noseD, c.zS, c.sill, th);
  const r = ell(a - 0.12, c.roofD, c.zS, c.roof, th);
  let nx = -Math.cos(th) / a;
  let nz = -Math.sin(th) / c.noseD;
  const l = Math.hypot(nx, nz) || 1;
  nx /= l;
  nz /= l;
  const bu = Math.sin(Math.PI * v) * c.bulge;
  return [s[0] + (r[0] - s[0]) * v + nx * bu, s[1] + (r[1] - s[1]) * v + bu * 0.3, s[2] + (r[2] - s[2]) * v + nz * bu];
}
const GLASS = /* @__PURE__ */ new Map();
function glassMat(color, opacity) {
  const key = `${color}|${opacity}`;
  let m = GLASS.get(key);
  if (!m) {
    m = new MeshStandardMaterial({ color, roughness: 0.04, metalness: 0.1, transparent: true, opacity, side: DoubleSide, depthWrite: false });
    m.name = "cockpit_glass";
    GLASS.set(key, m);
  }
  return m;
}
function gauge(k, p, r, rot, face, needle = 0.6) {
  const tf = { p, r: rot };
  k.geo(new CylinderGeometry(r * 1.18, r * 1.25, 0.02, 20).rotateX(Math.PI / 2), "metal.dark", tf);
  k.geo(new CylinderGeometry(r, r, 4e-3, 24).rotateX(Math.PI / 2).translate(0, 0, 0.011), face, tf);
  for (let i = 0; i < 9; i++) {
    const an = Math.PI * 1.25 - i / 8 * Math.PI * 1.5;
    k.geo(new BoxGeometry(r * 0.2, r * 0.05, 2e-3).rotateZ(an).translate(Math.cos(an) * r * 0.76, Math.sin(an) * r * 0.76, 0.0135), "paint.white", tf);
  }
  const na = Math.PI * 1.25 - needle * Math.PI * 1.5;
  k.geo(new BoxGeometry(r * 0.8, r * 0.07, 2e-3).translate(r * 0.38, 0, 0).rotateZ(na).translate(0, 0, 0.016), colorMat(16753210, "glow"), tf);
}
function switchPanel(k, p, w, h, rot, plate, seed) {
  const tf = { p, r: rot };
  k.geo(rbox(w, h, 0.03, 8e-3), colorMat(plate, "satin"), tf);
  const cols = Math.max(2, Math.floor(w / 0.07));
  const rows = Math.max(1, Math.floor(h / 0.09));
  const pips = [colorMat(6022010, "glow"), colorMat(16757818, "glow"), colorMat(16730698, "glow"), colorMat(6281471, "glow")];
  let s = seed * 7919 % 233280;
  const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const x = -w / 2 + (i + 0.5) * (w / cols);
      const y = h / 2 - (j + 0.5) * (h / rows);
      if (rnd() < 0.55) {
        k.geo(new CylinderGeometry(4e-3, 5e-3, 0.03, 6).rotateX(Math.PI / 2 - 0.5).translate(x, y - 6e-3, 0.03), "metal.chrome", tf);
        k.geo(new BoxGeometry(0.03, 7e-3, 2e-3).translate(x, y + 0.025, 0.016), "paint.white", tf);
      } else k.geo(new BoxGeometry(0.022, 0.014, 8e-3).translate(x, y, 0.018), pips[Math.floor(rnd() * pips.length)], tf);
    }
}
function display(k, p, w, h, rot, glow, seed) {
  const tf = { p, r: rot };
  k.geo(rbox(w + 0.03, h + 0.03, 0.03, 8e-3), "plastic.dark", tf);
  k.geo(new BoxGeometry(w, h, 2e-3).translate(0, 0, 0.016), colorMat(glow, "screen"), tf);
  const bright = colorMat(glow, "glow");
  for (let i = 0; i < 4; i++) {
    const bw = w * (0.25 + (seed + i) * 0.618 % 1 * 0.5);
    k.geo(new BoxGeometry(bw, h * 0.06, 2e-3).translate(-w / 2 + 0.02 + bw / 2, h * 0.3 - i * h * 0.17, 0.0185), bright, tf);
  }
}
function seat(k, p, ry, c) {
  const at = (q, rx = 0, rz = 0) => ({
    p: [p[0] + q[0] * Math.cos(ry) + q[2] * Math.sin(ry), p[1] + q[1], p[2] - q[0] * Math.sin(ry) + q[2] * Math.cos(ry)],
    r: [rx, ry, rz]
  });
  const fab = colorMat(c.seat, "cloth");
  const metal = colorMat(c.trim, "metal");
  k.geo(rbox(0.36, 0.3, 0.4, 0.02), metal, at([0, 0.15, 0]));
  k.geo(rbox(0.52, 0.12, 0.52, 0.05), fab, at([0, 0.36, 0.02]));
  k.geo(rbox(0.52, 0.8, 0.13, 0.05), fab, at([0, 0.82, -0.24], -0.12));
  k.geo(rbox(0.34, 0.2, 0.12, 0.04), fab, at([0, 1.32, -0.3], -0.12));
  k.geo(rbox(0.07, 0.07, 0.48, 0.02), metal, at([0.3, 0.55, 0]));
  k.geo(rbox(0.07, 0.07, 0.48, 0.02), metal, at([-0.3, 0.55, 0]));
  const strap = colorMat(c.strap, "cloth");
  for (const s of [-1, 1]) k.geo(new BoxGeometry(0.05, 0.62, 0.012), strap, at([s * 0.12, 0.92, -0.165], -0.12, s * 0.12));
  k.geo(new CylinderGeometry(0.045, 0.045, 0.02, 14).rotateX(Math.PI / 2), "metal.chrome", at([0, 0.62, -0.15]));
}
function cabin(k, c, veh) {
  const a = k.w / 2;
  const hull = colorMat(c.hull, "satin");
  const hull2 = doubleSided(c.hull);
  const trim = colorMat(c.trim, "satin");
  const outer = doubleSided(c.outer);
  const fd = c.rearZ - c.zS;
  k.flatGround("vc.satin", k.w, fd, tileFloor(k.w, fd, { tile: [0.6, 0.3], colors: c.floor, grout: 1382170, gap: 0.01, seed: 3 }), [0, c.zS + fd / 2]);
  k.floor(k.w, fd + c.noseD, [0, (c.rearZ + c.zS - c.noseD) / 2]);
  k.geo(surface(20, 4, (u, v) => ell((a - 0.04) * v, (c.noseD - 0.08) * v, c.zS, -4e-3, u * Math.PI)), doubleSided(c.floor[0]));
  k.geo(
    surface(28, 3, (u, v) => {
      const f = ell(a - 0.04, c.noseD - 0.08, c.zS, 0, u * Math.PI);
      const s = ell(a, c.noseD, c.zS, c.sill, u * Math.PI);
      return [f[0] + (s[0] - f[0]) * v, f[1] + (s[1] - f[1]) * v, f[2] + (s[2] - f[2]) * v];
    }),
    hull2
  );
  k.mesh("cockpit-canopy", surface(28, 8, (u, v) => canopyPt(c, a, u * Math.PI, v)), glassMat(c.glass, veh === "spaceship" ? 0.1 : 0.14));
  const sillPts = [];
  const roofPts = [];
  for (let i = 0; i <= 24; i++) {
    sillPts.push(canopyPt(c, a, i / 24 * Math.PI, 0));
    roofPts.push(canopyPt(c, a, i / 24 * Math.PI, 1));
  }
  k.geo(tube(sillPts, 0.04, 48, 8), trim);
  k.geo(tube(roofPts, 0.05, 48, 8), trim);
  for (const th of [0, ...c.posts, Math.PI]) {
    const pts = [];
    for (let j = 0; j <= 8; j++) pts.push(canopyPt(c, a, th, j / 8));
    k.geo(tube(pts, th === 0 || th === Math.PI ? 0.035 : 0.022, 16, 6), trim);
  }
  const ra = a - 0.12;
  k.geo(surface(20, 3, (u, v) => ell(ra * v, c.roofD * v, c.zS, c.roof, u * Math.PI)), hull2);
  k.geo(new BoxGeometry(k.w, 0.06, c.rearZ - c.zS).translate(0, c.roof + 0.03, (c.rearZ + c.zS) / 2), hull);
  k.ceiling(c.roof);
  for (const s of [-1, 1]) {
    const x = s * a;
    k.geo(new BoxGeometry(0.06, c.sill, c.rearZ - c.zS).translate(x + s * 0.03, c.sill / 2, (c.rearZ + c.zS) / 2), hull);
    k.mesh("cockpit-sidewin", new BoxGeometry(0.01, c.roof - c.sill, c.sideWin).translate(x - s * 0.06, (c.roof + c.sill) / 2, c.zS + c.sideWin / 2), glassMat(c.glass, 0.14));
    k.geo(new BoxGeometry(0.08, c.roof - c.sill, 0.08).translate(x - s * 0.06, (c.roof + c.sill) / 2, c.zS + c.sideWin), trim);
    const z0 = c.zS + c.sideWin;
    k.geo(new BoxGeometry(0.06, c.roof - c.sill, c.rearZ - z0).translate(x + s * 0.03, (c.roof + c.sill) / 2, (c.rearZ + z0) / 2), hull);
    k.geo(new BoxGeometry(0.04, 0.05, c.rearZ - c.zS).translate(x - s * 0.04, c.sill, (c.rearZ + c.zS) / 2), trim);
    k.solid([0.1, c.roof, c.rearZ - c.zS], [x, c.roof / 2, (c.rearZ + c.zS) / 2]);
  }
  k.geo(new BoxGeometry(k.w, c.roof, 0.06).translate(0, c.roof / 2, c.rearZ + 0.03), hull);
  k.solid([k.w, c.roof, 0.1], [0, c.roof / 2, c.rearZ]);
  k.solid([k.w, c.sill, 0.2], [0, c.sill / 2, c.zS - c.noseD + 0.2]);
  k.geo(new BoxGeometry(k.w + 0.08, 0.04, c.rearZ - c.zS + 0.1).translate(0, c.roof + 0.08, (c.rearZ + c.zS) / 2), outer);
  return a;
}
function heliOutside(k, c) {
  const y0 = c.outsideY;
  const drop = -24;
  k.backdrop("skyDome", { p: [0, drop, 0] }, { variant: "day" });
  skyline(k, y0 - 24);
  const R = 15;
  k.bgGeo(tileFloor(2 * R, 2 * R, { tile: 1.5, colors: [9276036, 9868172, 8815485, 10328722], grout: 7105126, gap: 0.03, seed: 5 }), "vc.matte", { p: [0, y0 - 0.02, 0] });
  k.bgGeo(new BoxGeometry(2 * R, 24, 2 * R).translate(0, y0 - 12.05, 0), colorMat(12170410, "matte"));
  for (const [sx, sz, w, d] of [[0, -R, 2 * R, 0.3], [0, R, 2 * R, 0.3], [-R, 0, 0.3, 2 * R], [R, 0, 0.3, 2 * R]]) {
    k.bgGeo(new BoxGeometry(w, 1, d), colorMat(14209992, "matte"), { p: [sx, y0 + 0.5, sz] });
    k.bgGeo(new BoxGeometry(w + 0.1, 0.08, d + 0.1), colorMat(15657696, "satin"), { p: [sx, y0 + 1.04, sz] });
  }
  for (let f = 1; f < 7; f++)
    for (const [sx, sz, w, d] of [[0, -R - 0.01, 2 * R - 1, 0.02], [-R - 0.01, 0, 0.02, 2 * R - 1], [R + 0.01, 0, 0.02, 2 * R - 1]])
      k.bgGeo(new BoxGeometry(w, 1.2, d), colorMat(6059920, "gloss"), { p: [sx, y0 - f * 3.4 + 1.2, sz] });
  k.asset("helipad", { p: [0, y0, 0.4] }, { variant: "helipad" });
  k.geo(rbox(3.4, 3, 2.8, 0.05), colorMat(14999508, "matte"), { p: [-8.5, y0 + 1.5, -7.5] });
  k.geo(new BoxGeometry(3.6, 0.15, 3), colorMat(7172472, "satin"), { p: [-8.5, y0 + 3.07, -7.5] });
  k.geo(new BoxGeometry(1, 2.1, 0.06), colorMat(5204870, "satin"), { p: [-8, y0 + 1.05, -6.08] });
  const red = colorMat(15216682, "glow");
  k.geo(new BoxGeometry(1.2, 0.36, 0.05), red, { p: [-8.5, y0 + 2.2, -6.08] });
  k.geo(new BoxGeometry(0.36, 1.2, 0.05), red, { p: [-8.5, y0 + 2.2, -6.08] });
  for (const [x, z] of [[7.5, -8], [9.5, -8], [7.5, 6.5]]) {
    k.geo(rbox(1.6, 1.1, 1.2, 0.04), colorMat(13225168, "brushed"), { p: [x, y0 + 0.55, z] });
    k.geo(new CylinderGeometry(0.45, 0.45, 0.04, 20), "metal.dark", { p: [x, y0 + 1.12, z] });
  }
  k.geo(rod([10, y0, -11], [10, y0 + 7, -11], 0.08, 0.04, 8), "metal.steel");
  for (let i = 1; i < 5; i++) k.geo(rod([9.6, y0 + i * 1.4, -11], [10.4, y0 + i * 1.4, -11], 0.02, 0.02, 6), "metal.steel");
  k.geo(new SphereGeometry(0.14, 10, 8), red, { p: [10, y0 + 7.1, -11] });
  const top = c.roof + 0.1;
  k.geo(new CylinderGeometry(0.12, 0.16, 0.45, 12), "metal.dark", { p: [0, top + 0.22, 0.7] });
  k.geo(new CylinderGeometry(0.28, 0.28, 0.12, 14), "metal.dark", { p: [0, top + 0.48, 0.7] });
  for (let i = 0; i < 4; i++) {
    const ang = Math.PI / 4 + i * Math.PI / 2;
    k.geo(new BoxGeometry(0.34, 0.035, 5.2).translate(0, 0, 2.75).rotateX(0.035).rotateY(ang), colorMat(2500910, "satin"), { p: [0, top + 0.5, 0.7] });
  }
  const beacon = colorMat(16747050, "glow");
  k.geo(rod([0, y0, -9], [0, y0 + 2.6, -9], 0.04, 0.03, 6), "metal.steel");
  k.geo(tube(Array.from({ length: 20 }, (_, j) => [Math.cos(j / 20 * Math.PI * 2) * 0.35, 2 + Math.sin(j / 20 * Math.PI * 2) * 0.35, -9]), 0.03, 40, 6, true), beacon);
  k.spot("target", [0, 2, -9]);
}
function skyline(k, y) {
  const cols = [9279654, 11577756, 7569294, 13090221, 6318971, 10397616, 10850170];
  const facades = cols.map((c) => colorMat(c, "matte"));
  const glass = colorMat(4677754, "gloss");
  const lit = colorMat(16769696, "glow");
  k.bgGeo(new CylinderGeometry(95, 95, 0.2, 24), colorMat(8224640, "matte"), { p: [0, y - 0.1, 0] });
  const n = 84;
  for (let i = 0; i < n; i++) {
    const ang = i / n * Math.PI * 2 + k.range(-0.02, 0.02);
    const r = k.range(46, 74);
    const w = k.range(6, 12);
    const d = k.range(6, 11);
    const far = (r - 46) / 28;
    const h = k.range(14, 34) + far * 22 + (k.chance(0.12) ? 18 : 0);
    const x = Math.sin(ang) * r;
    const z = Math.cos(ang) * r;
    const tf = { p: [x, y, z], r: [0, ang, 0] };
    k.bgGeo(new BoxGeometry(w, h, d).translate(0, h / 2, 0), facades[i % facades.length], tf);
    const bands = 3;
    for (let b = 0; b < bands; b++) {
      const by = h * (0.3 + b * 0.22);
      k.bgGeo(new BoxGeometry(w * 0.84, h * 0.09, 0.1).translate(0, by, -d / 2 - 0.04), (i + b) % 7 === 0 ? lit : glass, tf);
    }
    if (k.chance(0.25)) k.bgGeo(new BoxGeometry(w * 0.4, 2.4, d * 0.4).translate(0, h + 1.2, 0), facades[(i + 3) % facades.length], tf);
  }
}
function wallExtinguisher(k, p, sd = 1) {
  const red = colorMat(13772318, "gloss");
  k.geo(new BoxGeometry(0.02, 0.36, 0.12), "metal.dark", { p: [p[0] + sd * 0.01, p[1] + 0.22, p[2]] });
  for (const dy of [0.1, 0.34]) k.geo(new BoxGeometry(0.15, 0.025, 0.15), "metal.dark", { p: [p[0] + sd * 0.08, p[1] + dy, p[2]] });
  k.geo(new CylinderGeometry(0.065, 0.065, 0.4, 12), red, { p: [p[0] + sd * 0.09, p[1] + 0.22, p[2]] });
  k.geo(new SphereGeometry(0.065, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2), red, { p: [p[0] + sd * 0.09, p[1] + 0.42, p[2]] });
  k.geo(new CylinderGeometry(0.02, 0.025, 0.07, 8), "metal.chrome", { p: [p[0] + sd * 0.09, p[1] + 0.5, p[2]] });
  k.geo(new BoxGeometry(0.03, 0.015, 0.13), "metal.dark", { p: [p[0] + sd * 0.09, p[1] + 0.545, p[2] + 0.03], r: [0.25, 0, 0] });
  k.geo(new BoxGeometry(0.1, 0.03, 2e-3), colorMat(16777215, "matte"), { p: [p[0] + sd * 0.155, p[1] + 0.26, p[2]], r: [0, sd * Math.PI / 2, 0] });
  k.geo(tube([[p[0] + sd * 0.09, p[1] + 0.5, p[2] - 0.02], [p[0] + sd * 0.12, p[1] + 0.46, p[2] - 0.08], [p[0] + sd * 0.14, p[1] + 0.2, p[2] - 0.08]], 0.011, 10, 5), "rubber.black");
}
function planeOutside(k, c) {
  const y0 = c.outsideY;
  k.backdrop("skyDome", { p: [0, y0, 0] }, { variant: "sunset" });
  k.backdrop("horizonRing", { p: [0, y0, 0] }, { variant: "mountains" });
  k.bgGeo(tileFloor(120, 120, { tile: 6, colors: [7309893, 8033360, 6717247, 8624725], grout: 6124600, gap: 0, seed: 8 }), "vc.matte", { p: [0, y0 - 0.05, 0] });
  const W = 24;
  const z0 = 18;
  const z1 = -58;
  k.bgGeo(new BoxGeometry(W, 0.04, z0 - z1).translate(0, y0 - 0.01, (z0 + z1) / 2), colorMat(3948098, "matte"));
  const white = colorMat(15790056, "matte");
  for (const s of [-1, 1]) k.bgGeo(new BoxGeometry(0.4, 0.01, z0 - z1).translate(s * (W / 2 - 0.6), y0 + 0.015, (z0 + z1) / 2), white);
  for (let z = -6; z > z1 + 2; z -= 7) k.bgGeo(new BoxGeometry(0.5, 0.01, 3.5).translate(0, y0 + 0.015, z), white);
  for (let i = 0; i < 8; i++) for (const s of [-1, 1]) k.bgGeo(new BoxGeometry(0.9, 0.01, 6).translate(s * (1.6 + i * 1.3), y0 + 0.015, 8), white);
  const edge = colorMat(16773568, "glow");
  for (let z = z0; z > z1; z -= 6) for (const s of [-1, 1]) k.geo(new SphereGeometry(0.1, 6, 4), edge, { p: [s * (W / 2 + 0.6), y0 + 0.15, z] });
  for (const [x, z] of [[-32, -10], [-32, 6]]) {
    k.bgGeo(new CylinderGeometry(6, 6, 14, 18, 1, false, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2).rotateY(Math.PI / 2), colorMat(12041410, "brushed"), { p: [x, y0, z] });
    k.bgGeo(new BoxGeometry(0.1, 4.5, 8), colorMat(3817544, "satin"), { p: [x + 6.95, y0 + 2.25, z] });
  }
  k.bgGeo(new BoxGeometry(2.4, 12, 2.4), colorMat(14867922, "matte"), { p: [28, y0 + 6, -26] });
  k.bgGeo(new CylinderGeometry(2.6, 2.2, 2.4, 8), colorMat(7311014, "gloss"), { p: [28, y0 + 13.2, -26] });
  k.bgGeo(new CylinderGeometry(3, 3, 0.3, 8), colorMat(3817286, "satin"), { p: [28, y0 + 14.5, -26] });
  k.geo(rod([16, y0, -14], [16, y0 + 4, -14], 0.05, 0.04, 6), "metal.steel");
  k.geo(new CylinderGeometry(0.3, 0.15, 1.6, 10, 1, true).rotateZ(Math.PI / 2 - 0.2), doubleSided(16738842), { p: [16.8, y0 + 3.85, -14] });
  const nz = c.zS - c.noseD;
  k.geo(
    surface(16, 6, (u, v) => {
      const th = u * Math.PI;
      const rr = 0.62 - v * 0.2;
      return [-Math.cos(th) * rr, 0.62 + Math.sin(th) * rr * 0.65, nz + 0.1 - v * 1.5];
    }),
    doubleSided(c.outer)
  );
  k.geo(new CylinderGeometry(0.15, 0.32, 0.35, 16).rotateX(-Math.PI / 2), colorMat(13777450, "gloss"), { p: [0, 0.75, nz - 1.55] });
  k.geo(new BoxGeometry(0.12, 1.8, 0.03).rotateZ(0.5), colorMat(1974050, "satin"), { p: [0, 0.75, nz - 1.42] });
  k.spot("target", [0, 1.5, -40]);
}
function spaceOutside(k) {
  k.stars(k.n(1400, 400), 160, { size: 2 });
  k.asset("planet", { p: [-55, -38, -120] }, { variant: "earth", params: { r: 45 } });
  k.asset("planet", { p: [70, 30, -140] }, { variant: "moon", params: { r: 6 } });
  const st = k.asset("spaceStation", { p: [1.5, -1, -20], ry: 0.35 });
  if (st) st.scale.setScalar(2.2);
  const ring = colorMat(6022010, "glow");
  for (let i = 0; i < 4; i++) {
    const z = -6 - i * 3.2;
    const x = 1.5 * (z + 3) / -17 + 0.1;
    const y = 1.4 - (z + 3) / -17 * 0.2;
    const r = 1.1 - i * 0.12;
    k.geo(tube(Array.from({ length: 24 }, (_, j) => [x + Math.cos(j / 24 * Math.PI * 2) * r, y + Math.sin(j / 24 * Math.PI * 2) * r, z]), 0.025, 48, 6, true), ring);
  }
  const rocks = [];
  for (let i = 0; i < k.n(14, 5); i++) rocks.push({ p: [k.range(-40, 40), k.range(-14, 18), k.range(-70, -16)], ry: k.rnd() * 6, s: 1.5 + k.rnd() * 3 });
  k.instances("asteroid", rocks.filter((r) => Math.abs(r.p[0] - 3) > 8 || Math.abs(r.p[1]) > 6), { variant: "large" });
  k.spot("target", [1.5, 1.2, -19]);
}
function mainConsole(k, z, plinth, trim) {
  if (plinth > 0) k.geo(rbox(1.12, plinth, 0.7, 0.02), colorMat(trim, "satin"), { p: [0, plinth / 2, z] });
  const con = k.asset("cockpitConsole", { p: [0, plinth, z] }, { state: { flying: 1, throttle: 0.35 } });
  con?.updateMatrixWorld(true);
  const sg = con && anchorPosition(con, "stickGrip");
  const tg = con && anchorPosition(con, "throttleGrip");
  const d1 = con && anchorPosition(con, "display");
  const d2 = con && anchorPosition(con, "display2");
  k.spot("stick", sg ? [sg.x, sg.y, sg.z] : [0, 1.07 + plinth, z + 0.2]);
  k.spot("throttle", tg ? [tg.x, tg.y, tg.z] : [0.36, 1.02 + plinth, z + 0.19]);
  k.spot("screen", d1 ? [d1.x, d1.y, d1.z] : [-0.24, 1.1 + plinth, z]);
  const dy = d1 && d2 ? (d1.y + d2.y) / 2 : 1.1 + plinth;
  const dz = d1 && d2 ? (d1.z + d2.z) / 2 : z;
  k.spot("work", [0, dy, dz + 0.02]);
}
function flightDeck(k, c, veh, a) {
  const consoleZ = veh === "helicopter" ? -0.62 : -0.55;
  mainConsole(k, consoleZ, 0, c.trim);
  if (!k.mr) k.solid([1, 1.1, 0.6], [0, 0.55, consoleZ]);
  for (const s of [-1, 1]) {
    const x = s * (a - 0.42);
    const z = consoleZ + 0.1;
    k.geo(rbox(0.62, 0.78, 0.62, 0.03), colorMat(c.trim, "satin"), { p: [x, 0.39, z] });
    k.geo(rbox(0.6, 0.05, 0.6, 0.02), colorMat(c.hull, "satin"), { p: [x, 0.8, z] });
    switchPanel(k, [x, 0.98, z - 0.18], 0.52, 0.3, [-0.55, 0, 0], 2764598, s + 4);
    display(k, [x - s * 0.02, 0.86, z + 0.12], 0.3, 0.2, [-1.2, 0, 0], s > 0 ? 6022010 : 6281471, s + 7);
    gauge(k, [x + 0.16, 1.21, z - 0.3], 0.045, [-0.35, 0, 0], "paint.dark", 0.4);
    gauge(k, [x - 0.16, 1.21, z - 0.3], 0.045, [-0.35, 0, 0], "paint.dark", 0.7);
    if (!k.mr) k.solid([0.62, 0.8, 0.62], [x, 0.4, z]);
  }
  if (k.mr) return;
  switchPanel(k, [0, c.roof - 0.12, c.zS + 0.1], 0.7, 0.5, [Math.PI / 2 + 0.25, 0, 0], 2764598, 11);
}
function helicopterInterior(k, c, a) {
  k.geo(rbox(0.12, 0.08, 0.3, 0.02), "metal.dark", { p: [-0.42, 0.04, 0.45] });
  k.geo(rod([-0.42, 0.06, 0.55], [-0.42, 0.78, 0.15], 0.022, 0.02, 8), "metal.dark");
  k.geo(rod([-0.42, 0.78, 0.15], [-0.42, 0.86, 0.06], 0.035, 0.035, 10), "rubber.black");
  k.geo(new BoxGeometry(0.06, 0.05, 0.05), colorMat(16730698, "glow"), { p: [-0.42, 0.9, 0.04] });
  if (k.mr) return;
  const rz = c.rearZ;
  k.geo(rbox(1.9, 0.08, 0.6, 0.02), colorMat(c.trim, "metal"), { p: [0.1, 0.42, rz - 0.6] });
  k.geo(rbox(1.75, 0.1, 0.52, 0.04), colorMat(15265522, "cloth"), { p: [0.1, 0.51, rz - 0.6] });
  k.geo(rbox(1, 0.06, 0.54, 0.03), colorMat(14839850, "cloth"), { p: [0.35, 0.58, rz - 0.6] });
  k.geo(rbox(0.32, 0.1, 0.4, 0.04), colorMat(16777215, "cloth"), { p: [-0.65, 0.6, rz - 0.6] });
  for (const x of [-0.8, 1]) k.geo(rod([x, 0, rz - 0.6], [x, 0.4, rz - 0.6], 0.025, 0.025, 6), "metal.steel");
  k.solid([1.9, 0.6, 0.6], [0.1, 0.3, rz - 0.6]);
  k.solid([0.5, 1.1, 1.1], [a - 0.27, 0.55, 1.45]);
  k.geo(rbox(0.45, 0.1, 1.1, 0.03), colorMat(c.seat, "cloth"), { p: [a - 0.3, 0.46, 1.45] });
  k.geo(rbox(0.1, 0.6, 1.1, 0.03), colorMat(c.seat, "cloth"), { p: [a - 0.1, 0.85, 1.45] });
  k.geo(rbox(0.36, 0.24, 0.26, 0.05), colorMat(14169130, "cloth"), { p: [a - 0.3, 0.63, 1.85] });
  k.geo(new BoxGeometry(5e-3, 0.05, 0.14), "paint.white", { p: [a - 0.481, 0.65, 1.85] });
  k.geo(new BoxGeometry(5e-3, 0.14, 0.05), "paint.white", { p: [a - 0.481, 0.65, 1.85] });
  wallExtinguisher(k, [-a, 0.45, rz - 0.25]);
  k.asset("headphones", { p: [a - 0.3, 0.52, 1.2], ry: -1.2 }, { variant: "overEar" });
  for (const z of [1.1, 1.8]) k.geo(tube([[-0.3, c.roof - 0.01, z], [-0.3, c.roof - 0.12, z + 0.06], [0.3, c.roof - 0.12, z + 0.06], [0.3, c.roof - 0.01, z]], 0.015, 16, 6), colorMat(14722082, "satin"));
  slidingDoor(k, -a, 1.7, 1, 1.85, c);
  k.geo(surface(28, 1, (u, v) => ell(a + 0.02, c.noseD + 0.02, c.zS, c.sill - 0.12 + v * 0.1, u * Math.PI)), doubleSided(c.outer));
}
function slidingDoor(k, wx, z, w, h, c) {
  const yel = colorMat(14722082, "satin");
  const x = wx + 0.02;
  for (const s of [-1, 1]) k.geo(new BoxGeometry(0.07, h + 0.06, 0.07), yel, { p: [x + 0.02, (h + 0.06) / 2, z + s * (w / 2 + 0.035)] });
  k.geo(new BoxGeometry(0.07, 0.07, w + 0.14), yel, { p: [x + 0.02, h + 0.06, z] });
  k.geo(new BoxGeometry(0.03, h, w), colorMat(5857901, "satin"), { p: [x, h / 2, z] });
  k.geo(new BoxGeometry(0.035, 0.55, w * 0.62), colorMat(c.glass, "glass"), { p: [x + 2e-3, h * 0.68, z] });
  k.geo(new BoxGeometry(0.04, 0.02, w * 0.66), colorMat(2764598, "satin"), { p: [x + 5e-3, h * 0.68 + 0.29, z] });
  k.geo(new BoxGeometry(0.04, 0.02, w * 0.66), colorMat(2764598, "satin"), { p: [x + 5e-3, h * 0.68 - 0.29, z] });
  k.geo(rod([x + 0.07, 0.85, z - w / 2 + 0.12], [x + 0.07, 1.25, z - w / 2 + 0.12], 0.016, 0.016, 8), "metal.chrome");
  for (const y of [0.85, 1.25]) k.geo(rod([x, y, z - w / 2 + 0.12], [x + 0.07, y, z - w / 2 + 0.12], 0.012, 0.012, 6), "metal.chrome");
  k.geo(new BoxGeometry(0.05, 0.05, w * 2.1), "metal.dark", { p: [x + 0.04, h + 0.14, z + w * 0.5] });
  k.geo(new BoxGeometry(0.02, 0.1, 0.3), colorMat(3997562, "glow"), { p: [x + 0.04, h + 0.16, z] });
  for (let i = 0; i < 5; i++) k.geo(new BoxGeometry(0.16, 6e-3, w / 5 - 0.02), i % 2 ? colorMat(1908514, "matte") : yel, { p: [wx + 0.1, 4e-3, z - w / 2 + (i + 0.5) * (w / 5)] });
  k.spot("door", [wx + 0.35, 0, z]);
}
function spaceInterior(k, c, a) {
  const rz = c.rearZ;
  k.asset("airlockHatch", { p: [0, 0.1, rz - 0.02], ry: Math.PI }, { variant: "airlock" });
  k.spot("door", [0, 0, rz - 0.4]);
  for (const s of [-1, 1]) {
    k.geo(rbox(0.5, 1.9, 0.45, 0.02), colorMat(12568270, "satin"), { p: [s * (a - 0.3), 0.95, rz - 0.3] });
    for (let j = 0; j < 3; j++) k.geo(new BoxGeometry(0.4, 0.03, 5e-3), colorMat(16747050, "glow"), { p: [s * (a - 0.3), 0.35 + j * 0.6, rz - 0.525] });
  }
  k.asset("spaceHelmet", { p: [a - 0.3, 0.8, 1.35], ry: -1 });
  k.asset("oxygenTank", { p: [-a + 0.25, 0, 1.4] });
  k.asset("scifiCrate", { p: [a - 0.5, 0, 1.4], ry: Math.PI / 2 });
  const strip = colorMat(6281471, "glow");
  for (const s of [-1, 1]) k.geo(new BoxGeometry(0.02, 0.02, c.rearZ - c.zS - c.sideWin), strip, { p: [s * (a - 0.02), c.roof - 0.2, (c.rearZ + c.zS + c.sideWin) / 2] });
  for (const s of [-1, 1]) k.geo(new BoxGeometry(0.02, 0.02, c.rearZ - c.zS), strip, { p: [s * (a - 0.04), 0.12, (c.rearZ + c.zS) / 2] });
  k.geo(new BoxGeometry(0.5, 0.02, 1.4), colorMat(15398143, "glow"), { p: [0, c.roof - 0.01, 1.6] });
  for (const z of [1, 1.6, 2.2]) for (const s of [-1, 1]) k.geo(rbox(0.08, c.roof - 0.2, 0.1, 0.02), colorMat(c.trim, "satin"), { p: [s * (a - 0.04), c.roof / 2, z] });
}
function planeInterior(k, c, a, pz) {
  const top = 1.24;
  const pw = 2 * a * 0.86;
  const rot = [-0.15, 0, 0];
  k.geo(rbox(pw, 0.5, 0.12, 0.02), colorMat(3092788, "satin"), { p: [0, top - 0.25, pz], r: rot });
  k.geo(rbox(pw + 0.04, 0.05, 0.3, 0.02), colorMat(1974049, "matte"), { p: [0, top + 0.02, pz - 0.08] });
  k.geo(rbox(pw, 0.8, 0.5, 0.02), colorMat(c.hull, "satin"), { p: [0, 0.4, pz - 0.2] });
  const fz = (y) => pz + 0.065 + (y - (top - 0.25)) * 0.15;
  for (let r = 0; r < 2; r++)
    for (let i = 0; i < 3; i++) {
      const y = top - 0.13 - r * 0.19;
      gauge(k, [-0.2 + i * 0.2, y, fz(y)], 0.075, rot, "paint.dark", 0.2 + 0.25 * i + r * 0.2);
    }
  for (let j = 0; j < 4; j++) display(k, [0.48, top - 0.08 - j * 0.085, fz(top - 0.08 - j * 0.085)], 0.24, 0.05, rot, j % 2 ? 6022010 : 16753210, j);
  for (let i = 0; i < 4; i++) {
    const y = top - 0.12 - Math.floor(i / 2) * 0.15;
    gauge(k, [0.78 + i % 2 * 0.14, y, fz(y)], 0.05, rot, "paint.dark", 0.5);
    const y2 = top - 0.12 - Math.floor(i / 2) * 0.17;
    gauge(k, [-0.6 - i % 2 * 0.16, y2, fz(y2)], 0.06, rot, "paint.dark", 0.6);
  }
  switchPanel(k, [-0.4, top - 0.45, fz(top - 0.45) + 0.01], 0.5, 0.1, rot, 3092788, 21);
  k.spot("screen", [0, top - 0.22, fz(top - 0.22)]);
  k.spot("work", [0, top - 0.2, fz(top - 0.2)]);
  const yz = pz + 0.38;
  const yy = 0.98;
  k.geo(rod([0, yy, pz], [0, yy, yz], 0.022, 0.022, 10), "metal.chrome");
  k.geo(rbox(0.08, 0.1, 0.06, 0.02), colorMat(2763306, "satin"), { p: [0, yy, yz] });
  k.geo(tube([[-0.17, yy + 0.07, yz + 0.01], [-0.12, yy - 0.04, yz + 0.01], [0, yy - 0.05, yz + 0.01], [0.12, yy - 0.04, yz + 0.01], [0.17, yy + 0.07, yz + 0.01]], 0.018, 24, 8), colorMat(2763306, "satin"));
  for (const s of [-1, 1]) k.geo(rod([s * 0.17, yy + 0.06, yz + 0.01], [s * 0.18, yy + 0.19, yz + 0.01], 0.024, 0.022, 10), "rubber.black");
  k.spot("stick", [0, yy, yz + 0.02]);
  k.geo(rbox(0.22, 0.1, 0.14, 0.02), colorMat(3092788, "satin"), { p: [0.32, 0.82, pz + 0.12] });
  for (const [i, col] of [1974049, 2777016, 13119530].entries()) {
    const x = 0.25 + i * 0.07;
    k.geo(rod([x, 0.85, pz + 0.14], [x, 0.85, pz + 0.26], 7e-3, 7e-3, 6), "metal.chrome");
    k.geo(new SphereGeometry(0.022, 10, 8), colorMat(col, "gloss"), { p: [x, 0.85, pz + 0.27] });
  }
  k.spot("throttle", [0.25, 0.85, pz + 0.27]);
  for (const s of [-1, 1]) k.geo(rbox(0.1, 0.18, 0.03, 0.01), "metal.dark", { p: [s * 0.14, 0.12, pz + 0.12], r: [-0.4, 0, 0] });
  if (k.mr) return;
  k.geo(rbox(k.w - 0.3, 0.14, 0.5, 0.05), colorMat(c.seat, "cloth"), { p: [0, 0.45, c.rearZ - 0.35] });
  k.geo(rbox(k.w - 0.3, 0.6, 0.14, 0.05), colorMat(c.seat, "cloth"), { p: [0, 0.82, c.rearZ - 0.1] });
  k.geo(new BoxGeometry(0.3, 0.4, 0.02), colorMat(15260864, "matte"), { p: [-0.3, 0.85, c.rearZ - 0.18], r: [0.1, 0, 0.1] });
  k.asset("headphones", { p: [0.4, 0.52, c.rearZ - 0.4], ry: 0.6 }, { variant: "overEar" });
  k.spot("door", [-a + 0.35, 0, c.zS + 0.6]);
  k.geo(new CylinderGeometry(0.08, 0.1, 0.03, 14), colorMat(16773328, "glow"), { p: [0, c.roof - 0.02, 1] });
  switchPanel(k, [0, c.roof - 0.1, c.zS + 0.25], 0.5, 0.3, [Math.PI / 2 + 0.2, 0, 0], 3092788, 13);
}
function submarine(k) {
  const W = Math.max(k.w, 3.7);
  const a = W / 2;
  const H = 2.75;
  const front = -0.6;
  const rearZ = 2.9;
  const sub = k.asset("submarineCockpit", { p: [0, 0, front] }, { state: { sweep: 0.3 } });
  sub?.updateMatrixWorld(true);
  const sn = sub && anchorPosition(sub, "sonar");
  const pe = sub && anchorPosition(sub, "periscope");
  const w0 = sub && anchorPosition(sub, "wheel0");
  k.spot("screen", sn ? [sn.x, sn.y, sn.z] : [0, 1.32, front - 0.32]);
  k.spot("work", sn ? [sn.x, sn.y - 0.12, sn.z + 0.1] : [0, 1.2, front - 0.2]);
  k.spot("stick", w0 ? [w0.x, w0.y, w0.z] : [1.05, 1.32, front - 0.03]);
  k.spot("throttle", pe ? [pe.x, pe.y, pe.z] : [-0.3, 1.62, front + 0.83]);
  k.spot("overhead", [0, H - 0.2, front + 1.2]);
  if (k.mr) return;
  const fz0 = front - 0.9;
  k.flatGround("vc.satin", W, rearZ - fz0, tileFloor(W, rearZ - fz0, { tile: [0.5, 0.25], colors: [4870732, 5462868, 4475718], grout: 1908766, gap: 0.012, seed: 2 }), [0, (rearZ + fz0) / 2]);
  const wall = colorMat(9346191, "satin");
  const rib = colorMat(7306352, "satin");
  const z0 = front - 0.4;
  for (const s of [-1, 1]) {
    k.bgGeo(new BoxGeometry(0.08, H, rearZ - z0), wall, { p: [s * (a + 0.04), H / 2, (rearZ + z0) / 2] });
    k.solid([0.1, H, rearZ - fz0], [s * a, H / 2, (rearZ + fz0) / 2]);
    for (let z = z0 + 0.3; z < rearZ; z += 0.7) k.geo(rbox(0.1, H, 0.12, 0.02), rib, { p: [s * (a - 0.03), H / 2, z] });
    for (const [y, col] of [[2.3, 12088115], [2.18, 12088115], [0.35, 6975348]]) k.geo(rod([s * (a - 0.12), y, z0], [s * (a - 0.12), y, rearZ], 0.035, 0.035, 10), colorMat(col, "metal"));
  }
  k.bgGeo(new BoxGeometry(W, 0.08, rearZ - z0), wall, { p: [0, H + 0.04, (rearZ + z0) / 2] });
  for (let z = z0 + 0.3; z < rearZ; z += 0.7) k.geo(rbox(W, 0.1, 0.12, 0.02), rib, { p: [0, H - 0.05, z] });
  k.geo(new BoxGeometry(W, H, 0.08), wall, { p: [0, H / 2, rearZ + 0.04] });
  k.solid([W, H, 0.1], [0, H / 2, rearZ]);
  k.geo(new CylinderGeometry(0.55, 0.55, 0.1, 28).rotateX(Math.PI / 2), colorMat(6253409, "metal"), { p: [0, 1.15, rearZ - 0.03] });
  k.geo(new CylinderGeometry(0.45, 0.45, 0.12, 28).rotateX(Math.PI / 2), colorMat(8095612, "satin"), { p: [0, 1.15, rearZ - 0.06] });
  k.geo(tube(Array.from({ length: 16 }, (_, i) => [Math.cos(i / 16 * Math.PI * 2) * 0.2, 1.15 + Math.sin(i / 16 * Math.PI * 2) * 0.2, rearZ - 0.16]), 0.02, 32, 6, true), colorMat(13119530, "satin"));
  k.spot("door", [0, 0, rearZ - 0.5]);
  k.asset("sonarConsole", { p: [a - 0.36, 0, 1.3], ry: -Math.PI / 2 }, { state: { sweep: 0.6, contacts: 1 } });
  k.geo(rbox(0.6, 0.06, 0.9, 0.02), "wood.mid", { p: [-a + 0.35, 0.92, 1.4] });
  k.geo(rbox(0.5, 0.86, 0.8, 0.02), colorMat(6253409, "satin"), { p: [-a + 0.33, 0.45, 1.4] });
  k.geo(new BoxGeometry(0.5, 5e-3, 0.7), colorMat(15260864, "matte"), { p: [-a + 0.35, 0.955, 1.4], r: [0, 0.1, 0] });
  k.asset("oxygenTank", { p: [-a + 0.25, 0, 2.4] });
  wallExtinguisher(k, [a, 0.45, 2.5], -1);
  for (const z of [0.9, 2.2]) {
    k.geo(new CylinderGeometry(0.09, 0.11, 0.08, 14), "metal.dark", { p: [0, H - 0.06, z] });
    k.geo(new SphereGeometry(0.08, 12, 8), colorMat(16734778, "glow"), { p: [0, H - 0.12, z] });
  }
  k.ceiling(H);
}
function mrDeck(k, c, a, z0, z1) {
  const w = 2 * a - 0.1;
  k.geo(rbox(w, 0.03, z1 - z0, 0.01), colorMat(c.floor[0], "satin"), { p: [0, 0.015, (z0 + z1) / 2] });
  const yel = colorMat(14722082, "satin");
  for (const s of [-1, 1]) {
    k.geo(new BoxGeometry(0.04, 0.034, z1 - z0), yel, { p: [s * (w / 2 - 0.03), 0.017, (z0 + z1) / 2] });
  }
  k.geo(new BoxGeometry(w, 0.034, 0.04), yel, { p: [0, 0.017, z1 - 0.03] });
}
function canopySpots(k, c, veh, a) {
  const playerZ = veh === "helicopter" ? 0.1 : 0.12;
  k.spot("player", [0, 0, playerZ], Math.PI);
  k.spot("seat", [-(a - 0.5), 0.42, 0.45]);
  k.spot("customer", [-(a - 0.5), 0, playerZ], Math.PI);
  k.spotList("queue", [[0.35, 0, 1.3], [-0.4, 0, 1.45], [0.1, 0, 0.8]]);
  k.spot("ui", [-(a - 0.55), 1.62, c.zS - 0.25]);
  k.spot("overhead", [0, c.roof - 0.12, c.zS + 0.15]);
  if (veh === "helicopter") {
    k.spot("door", [-a + 0.35, 0, 1.7]);
    k.spot("target", [0, 2, -9]);
  } else if (veh === "plane") {
    k.spot("door", [-a + 0.35, 0, c.zS + 0.6]);
    k.spot("target", [0, 1.5, -40]);
  } else {
    k.spot("door", [0, 0, c.rearZ - 0.4]);
    k.spot("target", [1.5, 1.2, -19]);
  }
}
function buildCockpit(k, veh) {
  if (veh === "submarine") {
    submarine(k);
    k.spot("player", [0.45, 0, 0.35], Math.PI + 0.35);
    k.spot("seat", [0.15, 0.67, -0.15]);
    k.spot("customer", [-1.05, 0, 0.45], Math.PI - 0.3);
    k.spotList("queue", [[-1.2, 0, 1.9], [0.8, 0, 2.1], [0, 0, 2.3]]);
    k.spot("ui", [-1.25, 1.65, -0.35]);
    k.spot("target", [0, 1.3, -6]);
    k.spot("door", [0, 0, 2.4]);
    if (k.mr) {
      k.hemi(14674144, 4212800, 1);
      k.sun(16773340, 1.4, [0.4, 1, 0.6], { span: 3 });
      return;
    }
    k.env({ sky: 5929594, horizon: 3821648, ground: 2107424, background: 791576, fog: null, ibl: 0.35 });
    k.hemi(13623512, 2764840, 0.55);
    k.sun(16770752, 0.9, [0.3, 1, 0.5], { span: 3.5, target: [0, 1, 0.6] });
    k.lamp([0, 2.3, 0.4], 16763024, 3.2, 5, 1.6);
    k.lamp([0, 1.5, -0.6], 7077786, 1.6, 2.6, 2);
    k.lamp([0, 2.3, 2.2], 16736320, 1.8, 4, 1.8);
    return;
  }
  const c = CFG[veh];
  const a = k.w / 2;
  if (k.mr) {
    if (veh === "plane") planeInterior(k, c, a, c.zS - c.noseD * 0.55);
    else {
      flightDeck(k, c, veh, a);
      if (veh === "helicopter") helicopterInterior(k, c, a);
    }
    seat(k, [-(a - 0.5), 0, 0.45], Math.PI, c);
    mrDeck(k, c, a, veh === "plane" ? c.zS - c.noseD * 0.55 - 0.5 : -0.95, 0.85);
    canopySpots(k, c, veh, a);
    k.hemi(15659775, 5264990, 1);
    k.sun(16774374, 1.6, [0.4, 1, 0.6], { span: 2.5 });
    return;
  }
  cabin(k, c, veh);
  if (veh === "plane") {
    planeInterior(k, c, a, c.zS - c.noseD * 0.55);
    planeOutside(k, c);
  } else {
    flightDeck(k, c, veh, a);
    if (veh === "helicopter") {
      helicopterInterior(k, c, a);
      heliOutside(k, c);
    } else {
      spaceInterior(k, c, a);
      spaceOutside(k);
    }
  }
  seat(k, [-(a - 0.5), 0, 0.45], Math.PI, c);
  canopySpots(k, c, veh, a);
  if (veh === "helicopter") {
    k.env({ sky: 8369384, horizon: 14214896, ground: 6974054, background: 12375790, fog: null, ibl: 0.7 });
    k.hemi(14675711, 5921888, 0.75);
    k.sun(16773596, 2.4, [-0.4, 0.8, -0.55], { span: 6 });
    k.lamp([0, c.roof - 0.25, 1.7], 15134975, 2.2, 4, 1.6);
    k.lamp([0, 1.35, -0.25], 9427199, 0.9, 1.8, 2);
  } else if (veh === "plane") {
    k.env({ sky: 7308984, horizon: 15905402, ground: 5922872, background: 15249532, fog: null, ibl: 0.65 });
    k.hemi(16767408, 5133876, 0.7);
    k.sun(16763024, 2.4, [0.5, 0.35, -0.8], { span: 6 });
    k.lamp([0, c.roof - 0.2, 1], 16769200, 1.8, 3.5, 1.6);
    k.lamp([0, 1.15, -0.35], 16756848, 0.6, 1.5, 2);
  } else {
    k.env({ sky: 658972, horizon: 1317420, ground: 329224, background: 131850, fog: null, ibl: 0.35 });
    k.hemi(12110079, 1053208, 0.45);
    k.sun(16774376, 2.6, [0.7, 0.45, -0.6], { span: 7, target: [0, 0, -4] });
    k.lamp([0, c.roof - 0.3, 1.5], 13625087, 2.4, 4.5, 1.6);
    k.lamp([0, 1.35, -0.2], 6281471, 1.2, 2, 2);
  }
}
const SPOTS = {
  player: "pilot standing at the controls (feet), facing the windshield / main console; stick, throttle and screens are within arm reach",
  work: "dashboard centre between the main screens (sonar scope on the submarine): put the flight / mission UI or object here",
  customer: "co-pilot standing at the left station (feet), in front of the co-pilot seat",
  queue: "crew / passenger places on the floor behind the pilot (feet)",
  ui: "upper left of the windshield / bulkhead at eye height, facing the player",
  seat: "co-pilot seat cushion on the left (sit point for an NPC crew member; the stool at the sonar on the submarine)",
  stick: "flight stick grip (yoke centre on the plane, dive-plane wheel on the submarine), about 1.1 m high",
  throttle: "throttle grip (periscope eyepiece on the submarine)",
  screen: "main display face (sonar CRT on the submarine)",
  overhead: "overhead switch panel centre",
  target: "outside point of interest above the horizon, visible through the windshield: hover beacon over the rescue landing zone, runway far end, docking port of the station, straight ahead of the bow (submarine)",
  door: "cabin exit (sliding side door, airlock or hatch), feet"
};
const TAGS = ["cockpit", "pilot", "vehicle", "simulator", "indoor"];
const cockpit = {
  cockpit: {
    desc: "Vehicle cockpit you stand in; default rescue helicopter on a hospital roof helipad over a city (bubble canopy, flight console, collective, side door, rescue stretcher). params.vehicle switches to the plane / submarine / spaceship variants (also listed as cockpitPlane, cockpitSubmarine, cockpitSpace)",
    tags: [...TAGS, "helicopter", "rescue", "helipad", "aircraft", "flight", "plane", "submarine", "spaceship"],
    theme: "casual",
    size: [2.6, 3.2],
    params: {
      vehicle: "'helicopter' (default) | 'plane' | 'submarine' | 'spaceship'"
    },
    spots: SPOTS,
    build(k) {
      const raw = k.param("vehicle", "helicopter");
      buildCockpit(k, VEHICLES.includes(raw) ? raw : "helicopter");
    }
  },
  cockpitPlane: {
    desc: "Small plane cockpit on a runway at sunset: yoke, six-pack gauges, throttle quadrant, propeller and cowling ahead, rear bench, hangars and tower (the cockpit kit with vehicle plane)",
    tags: [...TAGS, "plane", "aircraft", "airplane", "flight", "runway", "yoke", "pilot training"],
    theme: "casual",
    size: [2.6, 3.2],
    spots: SPOTS,
    build(k) {
      buildCockpit(k, "plane");
    }
  },
  cockpitSubmarine: {
    desc: "Submarine control room: dark riveted hull, porthole, big green sonar CRT, periscope, dive wheels, sonar console, chart table, red alert lamps (the cockpit kit with vehicle submarine)",
    tags: [...TAGS, "submarine", "sonar", "periscope", "underwater", "navy", "ocean"],
    theme: "casual",
    size: [3.7, 3.2],
    spots: SPOTS,
    build(k) {
      buildCockpit(k, "submarine");
    }
  },
  cockpitSpace: {
    desc: "Spaceship flight deck facing a space station to dock with: panoramic canopy, starfield, planet, asteroids, docking guide rings, airlock hatch (the cockpit kit with vehicle spaceship)",
    tags: [...TAGS, "spaceship", "space", "docking", "station", "stars", "sci-fi", "shuttle"],
    theme: "casual",
    size: [2.6, 3.2],
    spots: SPOTS,
    build(k) {
      buildCockpit(k, "spaceship");
    }
  }
};
export {
  cockpit
};
