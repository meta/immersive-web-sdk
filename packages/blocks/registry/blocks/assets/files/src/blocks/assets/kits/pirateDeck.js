/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ShapeGeometry } from "@iwsdk/core";
import { B } from "../builder.js";
import { box, lathe, paint, polyShape, rbox, rod, tube } from "../core.js";
import { sphere, surface, sweep } from "../geo.js";
import { colorMat } from "../look.js";
import { railing, stairs } from "../parts/arch.js";
import { cloth } from "../parts/cloth.js";
import { wheel } from "../parts/mech.js";
import { animateWater, waterSurface } from "../parts/nature.js";
const WY = -2.2;
const RAIL = 1.05;
const QD_Y = 1.2;
const QD_RAIL = QD_Y + 0.95;
const HULL_TAR = colorMat(3811871, "matte");
const HULL_WOOD = colorMat(8015664, "satin");
const HULL_STRIPE = colorMat(12092975, "satin");
const HULL_RED = colorMat(9316898, "satin");
const HULL_UPPER = colorMat(5912612, "satin");
const BULWARK = colorMat(11551796, "satin");
const RAIL_CAP = colorMat(5913124, "satin");
const ROPE = colorMat(4864038, "matte");
const ROPE_LIGHT = colorMat(12098154, "matte");
const ROPE_COIL = colorMat(6176804, "matte");
const SAIL = colorMat(15655103, "cloth");
const MAST = colorMat(9067062, "satin");
const BARREL_WOOD = colorMat(9067058, "satin");
const LANTERN_GLOW = colorMat(16762730, "glow");
const IRON = "metal.iron";
const PLANKS = [12883299, 12093268, 13606763, 11435339, 12554077];
const EN_HULL = colorMat(5914412, "satin");
const EN_UPPER = colorMat(3877922, "satin");
const EN_STRIPE = colorMat(9185822, "satin");
const EN_INNER = colorMat(5908e3, "satin");
const EN_DECK = colorMat(7230006, "matte");
const EN_SAIL = colorMat(2828592, "cloth");
const EN_PORT = colorMat(789001, "matte");
function foamMat(color, emissive) {
  const m = colorMat(color, "matte", true).clone();
  m.emissive.set(emissive);
  return m;
}
function makeHull(L, Bm) {
  const xs = -L / 2;
  const xb = L / 2;
  const x1 = xb - L * 0.36;
  const hb = (x) => {
    if (x >= x1) {
      const t2 = Math.min(1, (x - x1) / (xb - x1));
      return Bm / 2 * Math.pow(Math.max(0, 1 - t2 * t2), 0.62);
    }
    const t = (x1 - x) / (x1 - xs);
    return Bm / 2 * (1 - 0.13 * t * t);
  };
  const qd = xs + 3.4;
  const top = (x) => {
    if (x <= qd - 0.6) return QD_RAIL;
    if (x >= qd) return RAIL;
    const t = (x - (qd - 0.6)) / 0.6;
    return QD_RAIL + (RAIL - QD_RAIL) * (t * t * (3 - 2 * t));
  };
  return { L, Bm, xs, xb, hb, top, qd };
}
function waterHb(h, x) {
  return h.hb(x) * (1 - 0.22 * Math.pow((-WY - 1.6) / 2.2, 2));
}
function shade(c, f) {
  const ch = (s) => Math.min(255, Math.round((c >> s & 255) * f));
  return ch(16) << 16 | ch(8) << 8 | ch(0);
}
function hullOutline(h, x0, x1, inset, n = 40) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const x = x0 + (x1 - x0) * i / n;
    pts.push([x, Math.max(0.01, h.hb(x) - inset)]);
  }
  for (let i = n; i >= 0; i--) {
    const x = x0 + (x1 - x0) * i / n;
    pts.push([x, -Math.max(0.01, h.hb(x) - inset)]);
  }
  const g = new ShapeGeometry(polyShape(pts));
  g.deleteAttribute("uv");
  g.rotateX(-Math.PI / 2);
  return g;
}
function deckPlanks(k, h, x0, x1, y, seed) {
  const pw = 0.17;
  const inset = 0.12;
  let row = 0;
  for (let z = -h.Bm / 2 + pw / 2; z < h.Bm / 2; z += pw, row++) {
    let xa = Infinity;
    let xe = -Infinity;
    for (let x2 = x0; x2 <= x1; x2 += 0.04) {
      if (h.hb(x2) - inset >= Math.abs(z) + pw * 0.3) {
        xa = Math.min(xa, x2);
        xe = Math.max(xe, x2);
      }
    }
    if (!(xe > xa)) continue;
    const segLen = 3.8;
    let x = xa - (row * 0.37 + seed) % 1 * segLen;
    while (x < xe) {
      const a = Math.max(x, xa);
      const b = Math.min(x + segLen, xe);
      if (b - a > 0.08) {
        const g = box(b - a - 0.012, 0.05, pw - 0.014);
        g.translate((a + b) / 2, y - 0.025, z);
        const c = shade(PLANKS[Math.floor(k.rnd() * PLANKS.length)], 0.92 + k.rnd() * 0.12);
        paint(g, () => c);
        k.geo(g, "vc.satin");
      }
      x += segLen;
    }
  }
  k.geo(hullOutline(h, x0, x1, inset * 0.5), colorMat(2759698, "matte"), { p: [0, y - 0.045, 0] });
}
function hullSide(h, side, yA, yB, inset, inward, nu, nv, keep) {
  const x0 = h.xs;
  const x1 = h.xb;
  const fn = (u, v) => {
    const x = x0 + (x1 - x0) * u;
    const y = yA(x) + (yB(x) - yA(x)) * v;
    let w = h.hb(x);
    if (y < 0) w *= 1 + 0.04 * Math.sin(Math.min(1, -y / 1.6) * Math.PI) - (y < -1.6 ? 0.22 * Math.pow((-y - 1.6) / 2.2, 2) : 0);
    w = Math.max(0, w - inset);
    return [x, y, side * w];
  };
  const flip = side === 1 === inward;
  return surface(nu, nv, fn, {
    flip,
    keep: keep ? (i, j) => {
      const x = x0 + (x1 - x0) * (i + 0.5) / nu;
      const y = yA(x) + (yB(x) - yA(x)) * ((j + 0.5) / nv);
      return keep(x, y);
    } : void 0
  });
}
function ropeCoil(r) {
  const tr = 0.03;
  const n = 20;
  const pts = [
    [r * 1.75, tr, -r * 0.55],
    [r * 1.3, tr, -r * 0.42]
  ];
  for (let i = 0; i <= n * 2; i++) {
    const a = i / n * Math.PI * 2 - 0.35;
    const rr = r - i / (n * 2) * tr * 4.2;
    pts.push([Math.cos(a) * rr, tr, Math.sin(a) * rr]);
  }
  for (let i = 1; i <= n; i++) {
    const a = i / n * Math.PI * 2 - 0.35;
    const rr = r - tr * 2.1 + i / n * tr * 0.4;
    pts.push([Math.cos(a) * rr, tr + tr * 1.75 * Math.min(1, i / (n * 0.3)), Math.sin(a) * rr]);
  }
  return tube(pts, tr, pts.length * 2, 5);
}
function barrelAt(k, tf) {
  const b = k.b.at(tf);
  b.add(lathe([[0, 0], [0.25, 0], [0.272, 0.16], [0.29, 0.44], [0.272, 0.72], [0.25, 0.88], [0.2, 0.885], [0, 0.875]], 12, 40), BARREL_WOOD);
  for (const [y, r] of [[0.1, 0.264], [0.44, 0.291], [0.78, 0.264]])
    b.add(lathe([[r - 4e-3, y - 0.032], [r + 9e-3, y - 0.03], [r + 9e-3, y + 0.03], [r - 4e-3, y + 0.032]], 12, 80), IRON);
}
function lanternAt(k, p, s = 1) {
  const b = k.b.at({ p, s });
  b.add(lathe([[0, 0], [0.09, 0], [0.09, 0.035], [0.06, 0.04]], 8, 80), IRON);
  b.add(lathe([[0.06, 0.035], [0.074, 0.08], [0.074, 0.2], [0.06, 0.245]], 8, 50), LANTERN_GLOW);
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + i * Math.PI / 2;
    b.add(box(0.014, 0.22, 0.014), IRON, { p: [Math.cos(a) * 0.08, 0.14, Math.sin(a) * 0.08] });
  }
  b.add(lathe([[0.095, 0.24], [0.095, 0.255], [0.03, 0.31], [0, 0.315]], 8, 80), IRON);
  b.add(tube([[-0.04, 0.3, 0], [-0.03, 0.35, 0], [0, 0.37, 0], [0.03, 0.35, 0], [0.04, 0.3, 0]], 7e-3, 8, 3), IRON);
}
function squareSail(sb, mx, y, w, hgt, brace, seed, look = SAIL, res = [14, 10]) {
  const fine = res[0] > 8;
  const b = sb.at({ p: [mx + 0.25, y, 0], r: [0, Math.PI * 1.5 + brace, 0] });
  b.add(rod([-w / 2 - 0.4, 0, 0], [w / 2 + 0.4, 0, 0], 0.07, 0.07, fine ? 8 : 5), MAST);
  cloth(b.at({ p: [0, -0.05, -0.08] }), { w, h: hgt, look, billow: -0.9, wave: 0.05, waves: 1, res, seed, trim: fine ? ROPE_LIGHT : void 0 });
}
function mast(k, sb, h, mx, height, sails, brace, nest) {
  k.geo(rod([mx, -0.2, 0], [mx, height * 0.62, 0], 0.22, 0.17, 12), MAST);
  k.geo(rod([mx, height * 0.6, 0], [mx, height, 0], 0.14, 0.08, 10), MAST);
  for (const y of [1.2, 3.2, 5.2]) k.geo(rod([mx, y, 0], [mx, y + 0.08, 0], 0.225, 0.225, 12), IRON);
  const ny = height * 0.6;
  k.geo(box(2, 0.14, 0.24), "wood.dark", { p: [mx, ny - 0.1, 0] });
  k.geo(box(0.24, 0.14, 2), "wood.dark", { p: [mx, ny - 0.1, 0] });
  if (nest) {
    k.geo(lathe([[0, 0], [0.82, 0], [0.86, 0.06], [0.9, 0.95], [0.84, 0.95], [0.8, 0.1], [0, 0.1]], 18, 40), colorMat(7226408, "satin"), { p: [mx, ny, 0] });
    for (const y of [0.3, 0.8]) k.geo(lathe([[0.875, y - 0.04], [0.905, y - 0.04], [0.92, y + 0.04], [0.89, y + 0.04]], 18, 80), IRON, { p: [mx, ny, 0] });
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2;
      k.geo(rod([mx + Math.cos(a) * 0.88, ny + 0.9, Math.sin(a) * 0.88], [mx + Math.cos(a) * 0.88, ny + 1.35, Math.sin(a) * 0.88], 0.025, 0.025, 4), "wood.dark");
    }
    const ring = [];
    for (let i = 0; i < 16; i++) ring.push([mx + Math.cos(i / 16 * Math.PI * 2) * 0.88, ny + 1.35, Math.sin(i / 16 * Math.PI * 2) * 0.88]);
    k.geo(sweep(ring, () => [0.035, 0.035], { closed: true, curve: "linear", seg: 16, radial: 5 }), RAIL_CAP);
  } else {
    k.geo(lathe([[0, 0], [0.75, 0], [0.8, 0.08], [0.8, 0.3], [0.74, 0.3], [0.72, 0.1], [0, 0.1]], 16, 40), MAST, { p: [mx, ny, 0] });
  }
  for (const [i, [y, w, hh]] of sails.entries()) squareSail(sb, mx, y, w, hh, brace, i + 3);
  for (const s of [1, -1]) {
    const top = [mx, ny - 0.05, s * 0.3];
    const feet = [-0.9, -0.3, 0.3].map((dx) => [mx + dx, RAIL - 0.05, s * (h.hb(mx + dx) + 0.08)]);
    for (const f of feet) k.geo(rod(f, top, 0.018, 0.016, 4), ROPE);
    for (let y = 1.5; y < ny - 0.8; y += 0.42) {
      const t = (y - (RAIL - 0.05)) / (top[1] - (RAIL - 0.05));
      const a = feet[0];
      const c = feet[2];
      k.geo(rod([a[0] + (top[0] - a[0]) * t, y, a[2] + (top[2] - a[2]) * t], [c[0] + (top[0] - c[0]) * t, y, c[2] + (top[2] - c[2]) * t], 0.01, 0.01, 3), ROPE);
    }
    k.geo(rbox(1.6, 0.08, 0.22, 0.02), HULL_TAR, { p: [mx - 0.3, RAIL - 0.12, s * (h.hb(mx) + 0.1)] });
  }
  for (const dz of [-0.55, 0.55]) {
    k.geo(rbox(1, 0.08, 0.12, 0.02), "wood.dark", { p: [mx, 0.72, dz] });
    for (const dx of [-0.42, 0.42]) k.geo(rbox(0.1, 0.72, 0.1, 0.02), "wood.dark", { p: [mx + dx, 0.36, dz] });
    for (let i = 0; i < 5; i++) k.geo(rod([mx - 0.32 + i * 0.16, 0.6, dz], [mx - 0.32 + i * 0.16, 0.9, dz], 0.016, 0.02, 5), "wood.light");
  }
  return ny + 0.1;
}
function gunPort(k, x, zFace, side, closed = false) {
  const y0 = 0.28;
  const y1 = 0.78;
  const w = 0.62;
  const z = zFace - side * 0.06;
  k.geo(box(w + 0.12, 0.06, 0.2), RAIL_CAP, { p: [x, y0 - 0.03, z] });
  k.geo(box(w + 0.12, 0.06, 0.2), RAIL_CAP, { p: [x, y1 + 0.03, z] });
  for (const s of [-1, 1]) k.geo(box(0.06, y1 - y0, 0.2), RAIL_CAP, { p: [x + s * (w + 0.06) / 2, (y0 + y1) / 2, z] });
  if (closed) {
    k.geo(box(w, y1 - y0, 0.04), RAIL_CAP, { p: [x, (y0 + y1) / 2, zFace - side * 0.1] });
    k.geo(box(w + 0.04, y1 - y0 + 0.04, 0.05), HULL_RED, { p: [x, (y0 + y1) / 2, zFace + side * 0.02] });
    for (const dx of [-0.18, 0.18]) k.geo(box(0.04, y1 - y0, 0.06), IRON, { p: [x + dx, (y0 + y1) / 2, zFace + side * 0.03] });
    return;
  }
  k.geo(box(w + 0.06, y1 - y0 + 0.04, 0.05), HULL_RED, { p: [x, y1 + 0.15, zFace + side * 0.25], r: [side * 1, 0, 0] });
}
function crate(k, x, y, z, ry) {
  const b = k.b.at({ p: [x, y, z], r: [0, ry, 0] });
  const w = 0.7;
  const hh = 0.46;
  const d = 0.5;
  b.add(rbox(w, hh, d, 0.01), "wood.light", { p: [0, hh / 2, 0] });
  for (const yy of [0.155, 0.31]) {
    b.add(box(w + 4e-3, 0.012, d + 4e-3), "wood.dark", { p: [0, yy, 0] });
  }
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) b.add(box(0.05, hh + 4e-3, 0.05), "wood.mid", { p: [sx * (w - 0.04) / 2, hh / 2, sz * (d - 0.04) / 2] });
  b.add(box(w + 0.01, 0.04, 0.05), "wood.mid", { p: [0, hh - 0.02, 0] });
}
function hatch(k, x, z, w, d, y = 0) {
  const hgt = 0.22;
  k.geo(rbox(w, hgt, 0.12, 0.02), "wood.dark", { p: [x, y + hgt / 2, z - d / 2] });
  k.geo(rbox(w, hgt, 0.12, 0.02), "wood.dark", { p: [x, y + hgt / 2, z + d / 2] });
  k.geo(rbox(0.12, hgt, d, 0.02), "wood.dark", { p: [x - w / 2, y + hgt / 2, z] });
  k.geo(rbox(0.12, hgt, d, 0.02), "wood.dark", { p: [x + w / 2, y + hgt / 2, z] });
  k.geo(box(w - 0.1, 0.02, d - 0.1), colorMat(1708556, "matte"), { p: [x, y + 0.08, z] });
  for (let i = 1; i < Math.round(w / 0.14); i++) k.geo(box(0.05, 0.05, d - 0.1), "wood.mid", { p: [x - w / 2 + i * 0.14, y + hgt - 0.03, z] });
  for (let i = 1; i < Math.round(d / 0.14); i++) k.geo(box(w - 0.1, 0.035, 0.05), "wood.mid", { p: [x, y + hgt - 0.045, z - d / 2 + i * 0.14] });
}
function cargoNet(k, x, y, z, w, d, hgt, ry) {
  const b = k.b.at({ p: [x, y, z], r: [0, ry, 0] });
  const ext = 0.28;
  const hAt = (px, pz) => {
    const ox = Math.max(0, Math.abs(px) - w / 2) / ext;
    const oz = Math.max(0, Math.abs(pz) - d / 2) / ext;
    const o = Math.min(1, Math.max(ox, oz));
    return 0.015 + (hgt + 0.02) * (1 - o * o * (3 - 2 * o)) * (1 - 0.04 * Math.sin(px * 9 + pz * 7));
  };
  const strand = (a, c) => {
    const n = 9;
    let prev = null;
    for (let i = 0; i <= n; i++) {
      const px = a[0] + (c[0] - a[0]) * i / n;
      const pz = a[1] + (c[1] - a[1]) * i / n;
      const p = [px, hAt(px, pz), pz];
      if (prev) b.add(rod(prev, p, 0.01, 0.01, 3), ROPE);
      prev = p;
    }
  };
  const X = w / 2 + ext;
  const Z = d / 2 + ext;
  for (let i = 0; i <= 5; i++) strand([-X, -Z + 2 * Z * i / 5], [X, -Z + 2 * Z * i / 5]);
  for (let i = 0; i <= 8; i++) strand([-X + 2 * X * i / 8, -Z], [-X + 2 * X * i / 8, Z]);
  for (const [px, pz] of [[-X, -Z * 0.4], [X * 0.3, Z], [X, Z * 0.2], [-X * 0.5, -Z]]) b.add(sphere(0.045, 6, 4), colorMat(13214826, "matte"), { p: [px, 0.045, pz] });
}
function shotPile(k, x, z, y = 0) {
  const r = 0.08;
  k.geo(rbox(0.62, 0.06, 0.62, 0.01), "wood.dark", { p: [x, y + 0.03, z] });
  for (let layer = 0; layer < 3; layer++) {
    const n = 3 - layer;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) k.geo(sphere(r, 8, 6), colorMat(2894376, "metal"), { p: [x + (i - (n - 1) / 2) * r * 2, y + 0.06 + r + layer * r * 1.42, z + (j - (n - 1) / 2) * r * 2] });
  }
  return [x, y + 0.06 + 2 * r * 1.42 + r, z];
}
function foamPatch(rnd, r, sx = 1) {
  const pts = [];
  const n = 9;
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2;
    const rr = r * (0.6 + rnd() * 0.5);
    pts.push([Math.cos(a) * rr * sx, Math.sin(a) * rr]);
  }
  const g = new ShapeGeometry(polyShape(pts));
  g.deleteAttribute("uv");
  g.rotateX(-Math.PI / 2);
  return g;
}
function waterlineFoam(h, seed, width = 0.45) {
  const out = [];
  for (const s of [1, -1]) {
    out.push(
      surface(70, 2, (u, v) => {
        const x = h.xs + (h.xb + 0.25 - h.xs) * u;
        const bow = Math.max(0, (u - 0.7) / 0.3);
        const wd = width * (0.55 + 0.45 * Math.sin(x * 2.3 + seed * 3 + s) * Math.sin(x * 0.9 + seed)) + bow * 0.7;
        return [x, 0, s * (Math.max(0, waterHb(h, Math.min(x, h.xb)) - 0.06) + v * Math.max(0.12, wd))];
      })
    );
  }
  const sw = waterHb(h, h.xs);
  out.push(surface(12, 2, (u, v) => [h.xs - v * (0.6 + 0.4 * Math.sin(u * 13 + seed)), 0, (u - 0.5) * 2 * sw]));
  return out;
}
function enemyShip(seed) {
  const h = makeHull(15, 4.6);
  const b = new B();
  const guns = [-3.2, -1.5, 0.2, 1.9, 3.5];
  for (const s of [1, -1]) {
    b.add(hullSide(h, s, () => WY - 0.5, () => WY + 0.25, 0, false, 24, 1), HULL_TAR);
    b.add(hullSide(h, s, () => WY + 0.25, () => -0.15, 0, false, 28, 3), EN_HULL);
    b.add(hullSide(h, s, () => -0.15, () => 0.12, -0.03, false, 28, 1), EN_STRIPE);
    b.add(hullSide(h, s, () => 0.12, (x) => h.top(x) - 0.04, 0, false, 36, 2), EN_UPPER);
    b.add(hullSide(h, s, (x) => x < h.qd ? QD_Y : 0, (x) => h.top(x) - 0.04, 0.12, true, 36, 1), EN_INNER);
    const cap = [];
    for (let i = 0; i <= 24; i++) {
      const x = h.xs + 0.05 + (h.xb - 0.15 - h.xs) * i / 24;
      cap.push([x, h.top(x), s * Math.max(0.02, h.hb(x) - 0.06)]);
    }
    b.add(sweep(cap, () => [0.1, 0.04], { seg: 30, radial: 4, curve: "linear" }), EN_STRIPE);
    for (const x of guns) {
      const w = h.hb(x);
      b.add(box(0.5, 0.4, 0.05), EN_PORT, { p: [x, 0.52, s * (w + 0.015)] });
      b.add(rod([x, 0.52, s * (w - 0.1)], [x, 0.5, s * (w + 0.5)], 0.1, 0.085, 6), IRON);
      b.add(box(0.54, 0.44, 0.04), EN_STRIPE, { p: [x, 0.88, s * (w + 0.2)], r: [s * 1, 0, 0] });
    }
  }
  b.add(hullOutline(h, h.qd, h.xb - 0.1, 0.1, 16), EN_DECK, { p: [0, -0.02, 0] });
  b.add(hullOutline(h, h.xs + 0.05, h.qd, 0.1, 8), EN_DECK, { p: [0, QD_Y - 0.02, 0] });
  const qhb = h.hb(h.qd) - 0.1;
  b.add(box(0.12, QD_Y, qhb * 2), EN_INNER, { p: [h.qd, QD_Y / 2, 0] });
  const sw = h.hb(h.xs);
  b.add(box(0.2, QD_RAIL - WY + 0.5, sw * 2), EN_HULL, { p: [h.xs - 0.02, (QD_RAIL + WY - 0.5) / 2, 0] });
  for (const z of [-0.8, 0, 0.8]) b.add(box(0.06, 0.45, 0.5), LANTERN_GLOW, { p: [h.xs - 0.13, -0.5, z] });
  b.add(box(0.12, 0.16, sw * 2 + 0.1), EN_STRIPE, { p: [h.xs - 0.1, 0.05, 0] });
  for (const z of [-sw + 0.2, sw - 0.2]) b.add(box(0.2, 0.32, 0.2), LANTERN_GLOW, { p: [h.xs + 0.15, QD_RAIL + 0.2, z] });
  b.add(rod([h.xb - 1.3, RAIL - 0.2, 0], [h.xb + 3.6, RAIL + 1.6, 0], 0.15, 0.07, 6), MAST);
  const sails = new B();
  for (const [mx, H, sl] of [
    [-1.4, 15, [[7.2, 6.4, 4.2], [11.6, 5, 3.4]]],
    [3.4, 12.5, [[6.4, 5.6, 3.6], [10, 4.4, 2.9]]]
  ]) {
    b.add(rod([mx, -0.2, 0], [mx, H, 0], 0.2, 0.08, 7), MAST);
    b.add(lathe([[0, 0], [0.62, 0], [0.66, 0.6], [0.6, 0.6], [0.58, 0.08], [0, 0.08]], 10, 40), EN_UPPER, { p: [mx, H * 0.6, 0] });
    for (const [i, [y, w, hh]] of sl.entries()) squareSail(sails, mx, y, w, hh, 0.25 + 0.05 * seed, seed * 7 + i, EN_SAIL, [6, 5]);
    for (const s of [1, -1])
      for (const dx of [-0.7, 0, 0.6]) b.add(rod([mx + dx, RAIL, s * (h.hb(mx + dx) + 0.04)], [mx, H * 0.6 - 0.05, s * 0.25], 0.02, 0.02, 3), ROPE);
  }
  b.add(rod([-1.4, 14.8, 0], [h.xb + 3.5, RAIL + 1.6, 0], 0.025, 0.025, 3), ROPE);
  {
    const head = [3.7, 11.4, 0];
    const tack = [h.xb + 3, RAIL + 1.4, 0];
    const clew = [5.6, 2.4, 0.7];
    sails.add(
      surface(4, 4, (u, v) => [
        head[0] + v * (tack[0] - head[0] + u * (clew[0] - tack[0])),
        head[1] + v * (tack[1] - head[1] + u * (clew[1] - tack[1])),
        head[2] + v * (tack[2] - head[2] + u * (clew[2] - tack[2])) + 0.5 * Math.sin(Math.PI * v) * Math.sin(Math.PI * Math.min(1, u * 0.8 + 0.2))
      ]),
      colorMat(2828592, "cloth", true)
    );
  }
  cloth(sails.at({ p: [-1.35, 14.9, 0], r: [0, 0.2, 0] }), { w: 1.5, h: 0.95, look: colorMat(1118228, "cloth"), pin: "left", wave: 0.1, waves: 2, res: [6, 3], seed: seed + 9 });
  sails.add(sphere(0.16, 6, 4), colorMat(15921126, "matte"), { p: [-0.65, 14.45, -0.08] });
  b.add(rod([-1.4, 14.95, 0], [-1.4, 15.9, 0], 0.03, 0.03, 4), MAST);
  const g = b.p.build({});
  g.add(sails.p.build({}));
  g.traverse((o) => {
    if (o.isMesh) o.castShadow = false;
  });
  g.name = "enemyShip";
  return g;
}
function wakeGeo(h, rnd) {
  const hard = waterlineFoam(h, rnd() * 10, 0.5);
  const soft = [];
  for (const s of [1, -1]) {
    hard.push(
      surface(18, 1, (u, v) => {
        const x = h.xb + 0.2 - u * (h.L * 0.85);
        const z = s * (waterHb(h, Math.max(h.xs, Math.min(h.xb, x))) + u * u * 3.5 + 0.1);
        const wd = (0.3 + u * 1.4) * (0.7 + 0.3 * Math.sin(u * 17 + s));
        return [x, 0.01, z + s * v * wd * (1 - u * 0.35)];
      })
    );
  }
  for (let i = 0; i < 14; i++) {
    const t = i / 13;
    const x = h.xs - 0.8 - t * 16;
    const z = (rnd() - 0.5) * (1.5 + t * 5);
    const g = foamPatch(rnd, 0.6 + t * 0.9, 1.8);
    g.translate(x, 5e-3, z);
    (t < 0.4 ? hard : soft).push(g);
  }
  return { hard, soft };
}
function cloudGeo(rnd, w) {
  const top = [];
  const base = [];
  const ell = (rx, ry, cx, cy, z, flatBottom) => {
    const pts = [];
    const n = 14;
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2;
      let y = Math.sin(a) * ry;
      if (flatBottom && y < 0) y *= 0.25;
      pts.push([cx + Math.cos(a) * rx, cy + y]);
    }
    const g = new ShapeGeometry(polyShape(pts));
    g.deleteAttribute("uv");
    g.translate(0, 0, z);
    return g;
  };
  base.push(ell(w * 0.5, w * 0.09, 0, 0, 0, true));
  const puffs = 4 + Math.floor(rnd() * 3);
  for (let i = 0; i < puffs; i++) {
    const t = puffs === 1 ? 0.5 : i / (puffs - 1);
    const cx = (t - 0.5) * w * 0.72 + (rnd() - 0.5) * w * 0.08;
    const r = w * (0.13 + 0.12 * Math.sin(Math.PI * t) + rnd() * 0.05);
    top.push(ell(r, r * (0.75 + rnd() * 0.2), cx, r * 0.55, 0.4 + i * 0.25 + rnd() * 0.2, true));
  }
  return { top, base };
}
const pirateDeck = {
  pirateDeck: {
    desc: "Pirate ship main deck at sea: planked deck inside red bulwarks with gun ports and a row of cannons along the rail, two masts with billowing square sails, shrouds, ratlines and a crow's nest, a raised quarterdeck with the ship's wheel, barrels, crates, cargo net, rope coils, cannonball piles and an open treasure chest; open sea with foam and clouds, two black-sailed enemy ships broadside on with bow waves",
    tags: ["pirate", "ship", "deck", "cannon", "sea", "ocean", "sail", "battle", "naval", "boat", "treasure", "outdoor"],
    theme: "cozyWood",
    size: [18, 6.6],
    spots: {
      player: "behind the main cannon on the port (-Z) side, facing the sea",
      work: "main cannon (top of the barrel at the breech, 0.6 m)",
      customer: "gunner standing beside the main cannon",
      queue: "crew stations along the deck behind the guns",
      ui: "above the rail to the right of the main cannon, eye height",
      muzzle: "main cannon muzzle (fire direction -Z)",
      cannons: "muzzles of the port-side cannons (list, fire towards -Z)",
      ammo: "top of the cannonball pile beside the main cannon",
      enemy: "nearest enemy ship, deck centre (target)",
      enemies: "enemy ships, deck centres (list, targets)",
      wheel: "ship's wheel hub on the quarterdeck",
      helm: "standing point at the ship's wheel",
      mast: "main mast foot",
      crowsNest: "crow's nest platform on the main mast (standing point; MR: lookout top of the mast stub)",
      chest: "treasure chest (open lid, coins)",
      sea: "open water 20 m off the port side (water surface)"
    },
    build(k) {
      const h = makeHull(Math.max(14, k.w), Math.max(5, k.d));
      const zPort = -(h.hb(0) - 0.12);
      const cz = zPort + 0.62;
      const gunX = [-4.75, -2.45, 0, 2.6].filter((x) => x - 0.8 > h.qd);
      if (k.mr) {
        const pw = 3;
        const pd = 1.9;
        const c0 = -0.35;
        const n = 12;
        for (let i = 0; i < n; i++) {
          const g = box(pw, 0.04, pd / n - 0.01);
          const c = shade(PLANKS[i % PLANKS.length], 1);
          paint(g, () => c);
          k.geo(g, "vc.satin", { p: [0, 0.02, c0 - 0.6 + (i + 0.5) * (pd / n)] });
        }
        const zf = c0 - 0.66;
        k.geo(box(pw, 0.28, 0.1), BULWARK, { p: [0, 0.18, zf] });
        k.geo(box(pw, 0.24, 0.1), BULWARK, { p: [0, 0.94, zf] });
        k.geo(box((pw - 0.62) / 2, 0.5, 0.1), BULWARK, { p: [-(pw + 0.62) / 4, 0.57, zf] });
        k.geo(box((pw - 0.62) / 2, 0.5, 0.1), BULWARK, { p: [(pw + 0.62) / 4, 0.57, zf] });
        k.geo(rbox(pw + 0.06, 0.07, 0.2, 0.02), RAIL_CAP, { p: [0, 1.09, zf] });
        for (const x of [-1, 1]) k.geo(box(0.09, 0.98, 0.08), RAIL_CAP, { p: [x, 0.55, zf + 0.09] });
        gunPort(k, 0, zf - 0.05, -1);
        k.asset("shipCannon", { p: [0, 0.04, c0], ry: Math.PI }, { state: { elevation: 0.15 } });
        k.spot("work", [0, 0.64, c0]);
        k.spot("muzzle", [0, 0.46, c0 - 0.72]);
        k.spotList("cannons", [[0, 0.46, c0 - 0.72]]);
        const top = shotPile(k, 0.62, c0 + 0.45, 0.04);
        k.spot("ammo", top);
        k.asset("barrel", { p: [-0.62, 0.04, c0 + 0.55], ry: 0.4 }, { variant: "wood" });
        k.asset("flashlight", { p: [-0.62, 0.92, c0 + 0.55] }, { variant: "lantern", state: { on: true } });
        const hx = 1.2;
        const hz = 0.32;
        k.geo(rbox(0.5, 0.82, 0.28, 0.03), "wood.dark", { p: [hx, 0.45, hz] });
        wheel(k.b.at({ p: [hx, 1, hz + 0.2] }), { r: 0.42, style: "ship", look: "wood.mid", rim: "metal.brass", spokes: 8, name: "helmWheel" });
        k.spot("wheel", [hx, 1, hz + 0.2]);
        k.spot("helm", [hx, 0, hz + 0.75], Math.PI);
        const mx = -1.22;
        const mz = 0.35;
        k.geo(rod([mx, 0.04, mz], [mx, 2.1, mz], 0.12, 0.1, 10), MAST);
        for (const y of [0.5, 1.2]) k.geo(rod([mx, y, mz], [mx, y + 0.06, mz], 0.125, 0.125, 10), IRON);
        k.geo(box(0.9, 0.06, 0.1), "wood.dark", { p: [mx, 1.62, mz] });
        k.geo(box(0.1, 0.06, 0.9), "wood.dark", { p: [mx, 1.62, mz] });
        k.geo(lathe([[0, 0], [0.3, 0], [0.33, 0.04], [0.34, 0.3], [0.3, 0.3], [0.28, 0.06], [0, 0.06]], 14, 40), colorMat(7226408, "satin"), { p: [mx, 1.65, mz] });
        k.geo(lathe([[0.33, 0.14], [0.35, 0.14], [0.355, 0.19], [0.335, 0.19]], 14, 80), IRON, { p: [mx, 1.65, mz] });
        for (const dx of [-0.16, 0.16]) k.geo(rod([mx + dx, 0.75, mz + 0.12], [mx + dx, 0.75, mz + 0.24], 0.018, 0.018, 5), "wood.light");
        k.geo(ropeCoil(0.2), ROPE_COIL, { p: [mx + 0.05, 0.04, mz - 0.62] });
        k.spot("mast", [mx, 0, mz]);
        k.spot("crowsNest", [mx, 1.71, mz]);
        k.asset("treasureChest", { p: [1.05, 0.04, c0 - 0.25] }, { state: { open: 1 } });
        k.spot("chest", [1.05, 0.56, c0 - 0.25]);
        k.spot("player", [0, 0, c0 + 1.25], Math.PI);
        k.spot("customer", [-0.75, 0, c0 - 0.15], Math.PI / 2);
        k.spotList("queue", [[-0.6, 0, c0 + 1.35], [-1.6, 0, c0 + 1.6]]);
        k.spot("ui", [0.95, 1.5, c0 - 0.5]);
        const en = [[-2.5, 0.6, -6], [2.8, 0.6, -8]];
        k.spot("enemy", en[0]);
        k.spotList("enemies", en);
        k.spot("sea", [0, 0, -4]);
        k.hemi(14675967, 6968384, 1);
        k.sun(16773592, 1.8, [0.5, 0.9, 0.6], { span: 3 });
        return;
      }
      k.backdrop("skyDome", { p: [0, WY, 0], ry: 1.77 }, { variant: "day" });
      k.backdrop("horizonRing", { p: [0, WY - 0.55, 0], ry: -0.9 }, { variant: "sea" });
      const water = waterSurface(new B(), { size: [130, 130], look: "water.sea", waves: 0.14, res: 64 });
      water.position.set(0, WY, 0);
      water.receiveShadow = true;
      k.root.add(water);
      k.animate((t) => animateWater(water, t));
      const FOAM = foamMat(16054779, 4871258);
      const FOAM_SOFT = foamMat(11129824, 1849926);
      for (let i = 0; i < k.n(34, 12); i++) {
        const a = k.rnd() * Math.PI * 2;
        const d = 9 + k.rnd() * 48;
        const x = Math.cos(a) * d;
        const z = Math.sin(a) * d;
        if (Math.abs(z) < 5 && Math.abs(x) < 12) continue;
        k.bgGeo(foamPatch(k.rnd, 0.35 + k.rnd() * 0.7, 2.2), FOAM_SOFT, { p: [x, WY + 0.15, z], r: [0, k.rnd() * 0.6 - 0.3, 0] });
      }
      const CLOUD = colorMat(16777215, "matte").clone();
      CLOUD.emissive.set(13161696);
      const CLOUD_BASE = colorMat(14476782, "matte").clone();
      CLOUD_BASE.emissive.set(10135734);
      for (const [az, el, w] of [
        [-1.95, 0.075, 30],
        [-1.45, 0.12, 22],
        [-0.85, 0.06, 34],
        [-0.35, 0.14, 20],
        [0.15, 0.08, 26],
        [0.75, 0.11, 30],
        [1.5, 0.07, 24],
        [2.3, 0.1, 28],
        [2.95, 0.06, 32],
        [-2.6, 0.13, 22]
      ]) {
        const R = 80;
        const x = Math.sin(az) * R;
        const z = -Math.cos(az) * R;
        const y = WY + 4 + Math.tan(el) * R;
        const c = cloudGeo(k.rnd, w);
        const tf = { p: [x, y, z], r: [0, Math.atan2(-x, -z), 0] };
        for (const g of c.top) k.bgGeo(g, CLOUD, tf);
        for (const g of c.base) k.bgGeo(g, CLOUD_BASE, tf);
      }
      const ports = (x, y, s) => s === 1 || !(y > 0.28 && y < 0.78 && gunX.some((g) => Math.abs(x - g) < 0.31));
      for (const s of [1, -1]) {
        k.bgGeo(hullSide(h, s, () => WY - 1.6, () => WY + 0.25, 0, false, 70, 4), HULL_TAR);
        k.geo(hullSide(h, s, () => WY + 0.25, () => -0.15, 0, false, 70, 5), HULL_WOOD);
        k.geo(hullSide(h, s, () => -0.15, () => 0.12, -0.03, false, 70, 1), HULL_STRIPE);
        k.geo(hullSide(h, s, () => 0.12, (x) => h.top(x) - 0.04, 0, false, 120, 10, (x, y) => ports(x, y, s)), HULL_UPPER);
        k.geo(hullSide(h, s, (x) => x < h.qd ? QD_Y : 0, (x) => h.top(x) - 0.04, 0.12, true, 120, 10, (x, y) => ports(x, y, s)), BULWARK);
        const cap = [];
        for (let i = 0; i <= 60; i++) {
          const x = h.xs + 0.05 + (h.xb - 0.15 - h.xs) * i / 60;
          cap.push([x, h.top(x), s * Math.max(0.02, h.hb(x) - 0.06)]);
        }
        k.geo(sweep(cap, () => [0.11, 0.045], { seg: 90, radial: 6, curve: "linear" }), RAIL_CAP);
        for (let x = h.xs + 0.6; x < h.xb - 1.6; x += 1.1) {
          if (gunX.some((g) => Math.abs(x - g) < 0.5)) continue;
          const y0 = x < h.qd ? QD_Y : 0;
          k.geo(box(0.09, h.top(x) - y0 - 0.06, 0.08), RAIL_CAP, { p: [x, (h.top(x) + y0) / 2 - 0.03, s * (h.hb(x) - 0.16)] });
        }
        for (const g of gunX) gunPort(k, g, s * h.hb(g), s, s === 1);
        k.solid([h.L - 2, 1.2, 0.3], [-1, 0.6, s * (h.Bm / 2 - 0.05)]);
      }
      for (const g of waterlineFoam(h, 2)) k.bgGeo(g, FOAM, { p: [0, WY + 0.13, 0] });
      const sw = h.hb(h.xs);
      k.geo(box(0.18, QD_RAIL - WY + 0.6, sw * 2), HULL_WOOD, { p: [h.xs - 0.02, (QD_RAIL + WY - 0.6) / 2, 0] });
      for (const z of [-1.1, 0, 1.1]) k.geo(box(0.06, 0.5, 0.6), LANTERN_GLOW, { p: [h.xs - 0.12, -0.6, z] });
      k.geo(box(0.1, 0.18, sw * 2 + 0.1), HULL_STRIPE, { p: [h.xs - 0.08, 0.05, 0] });
      k.geo(rod([h.xb - 1.5, RAIL - 0.2, 0], [h.xb + 4.2, RAIL + 1.8, 0], 0.17, 0.08, 10), MAST);
      k.geo(rod([h.xb - 0.2, WY + 0.2, 0], [h.xb + 0.7, RAIL + 0.2, 0], 0.16, 0.12, 8), HULL_WOOD);
      k.solid([1, 1.2, 1.2], [h.xb - 0.8, 0.6, 0]);
      k.floor(h.L - 1.6, h.Bm - 0.3, [0.4, 0]);
      deckPlanks(k, h, h.qd, h.xb - 0.1, 0, 0.3);
      deckPlanks(k, h, h.xs + 0.05, h.qd, QD_Y, 0.7);
      const qhb = h.hb(h.qd) - 0.12;
      k.geo(box(0.12, QD_Y, qhb * 2), "wood.mid", { p: [h.qd, QD_Y / 2, 0] });
      for (let z = -qhb + 0.35; z < qhb - 0.2; z += 0.7) k.geo(rbox(0.04, QD_Y - 0.3, 0.5, 0.01), "wood.dark", { p: [h.qd + 0.07, QD_Y / 2, z] });
      k.geo(rbox(0.08, 1.05, 0.7, 0.02), colorMat(4861468, "satin"), { p: [h.qd + 0.08, 0.53, -1.6] });
      k.geo(box(0.14, 0.05, qhb * 2 + 0.1), RAIL_CAP, { p: [h.qd + 0.02, QD_Y + 0.02, 0] });
      stairs(k.b.at({ p: [h.qd + 7 * 0.25 + 0.06, 0, 0.9], r: [0, Math.PI / 2, 0] }), { w: 0.85, steps: 7, rise: QD_Y / 7, run: 0.25, look: "wood.mid", side: "wood.dark" });
      const rl = qhb - 1.4 + qhb;
      railing(k.b.at({ p: [h.qd - 0.04, QD_Y, -qhb + rl / 2], r: [0, Math.PI / 2, 0] }), { len: rl, h: 0.9, look: "wood.dark", rail: RAIL_CAP, balusters: true });
      railing(k.b.at({ p: [h.qd - 0.04, QD_Y, qhb - 0.22], r: [0, Math.PI / 2, 0] }), { len: 0.4, h: 0.9, look: "wood.dark", rail: RAIL_CAP, balusters: true });
      k.solid([3.4, QD_Y, h.Bm], [h.qd - 1.7, QD_Y / 2, 0]);
      const wx = h.xs + 1.5;
      k.geo(rbox(0.3, 0.9, 0.5, 0.03), "wood.dark", { p: [wx, QD_Y + 0.45, 0] });
      wheel(k.b.at({ p: [wx + 0.22, QD_Y + 1.05, 0], r: [0, Math.PI / 2, 0] }), { r: 0.55, style: "ship", look: "wood.mid", rim: "metal.brass", spokes: 8, name: "helmWheel" });
      k.spot("wheel", [wx + 0.22, QD_Y + 1.05, 0]);
      k.spot("helm", [wx + 0.9, QD_Y, 0], -Math.PI / 2);
      for (const z of [-sw + 0.25, sw - 0.25]) lanternAt(k, [h.xs + 0.25, QD_RAIL + 0.02, z], 2);
      hatch(k, wx + 1.15, -1.55, 1, 0.84, QD_Y);
      crate(k, h.xs + 0.75, QD_Y, 1.75, 0.1);
      crate(k, h.xs + 0.78, QD_Y + 0.46, 1.72, -0.2);
      crate(k, h.xs + 1.55, QD_Y, 2, 1.45);
      k.geo(ropeCoil(0.26), ROPE_COIL, { p: [wx + 1.25, QD_Y, 1.55], r: [0, 2.1, 0] });
      barrelAt(k, { p: [h.xs + 0.7, QD_Y, -1.75], r: [0, 0.7, 0] });
      const mainX = -3.3;
      const foreX = Math.min(h.xb - 4.2, 4.6);
      const sb = new B();
      const nestY = mast(k, sb, h, mainX, 17, [[9.2, 7.4, 4.6], [15.6, 5.8, 3.9]], 0.3, true);
      mast(k, sb, h, foreX, 14.5, [[6.8, 6.4, 4], [11, 5, 3.4]], 0.22, false);
      k.geo(rod([mainX, 16.8, 0], [foreX, 3.2, 0], 0.03, 0.03, 5), ROPE);
      k.geo(rod([foreX, 14.3, 0], [h.xb + 4.1, RAIL + 1.8, 0], 0.03, 0.03, 5), ROPE);
      k.geo(rod([mainX, 16.8, 0], [h.xs + 0.3, QD_RAIL, 0], 0.025, 0.025, 5), ROPE);
      {
        const head = [foreX + 0.3, 13.2, 0];
        const tack = [h.xb + 3.6, RAIL + 1.6, 0];
        const clew = [foreX + 2.4, 2.6, 0.9];
        const tri = surface(10, 10, (u, v) => [
          head[0] + v * (tack[0] - head[0] + u * (clew[0] - tack[0])),
          head[1] + v * (tack[1] - head[1] + u * (clew[1] - tack[1])),
          head[2] + v * (tack[2] - head[2] + u * (clew[2] - tack[2])) + 0.6 * Math.sin(Math.PI * v) * Math.sin(Math.PI * Math.min(1, u * 0.8 + 0.2))
        ]);
        sb.add(tri, colorMat(15655103, "cloth", true));
      }
      k.geo(rod([mainX, 17, 0], [mainX, 18.1, 0], 0.03, 0.03, 5), MAST);
      cloth(sb.at({ p: [mainX + 0.05, 18, 0], r: [0, -0.3, 0] }), { w: 1.6, h: 1, look: colorMat(1447194, "cloth"), pin: "left", wave: 0.1, waves: 2, res: [12, 6], seed: 4 });
      const sails = sb.p.build({});
      sails.name = "sails";
      sails.traverse((o) => {
        if (o.isMesh) o.receiveShadow = false;
      });
      k.add(sails);
      k.spot("mast", [mainX, 0, 0]);
      k.spot("crowsNest", [mainX, nestY, 0]);
      const muzzles = gunX.map((x) => [x, 0.42, cz - 0.72]);
      k.asset("shipCannon", { p: [0, 0, cz], ry: Math.PI }, { state: { elevation: 0.15 } });
      k.instances("shipCannon", gunX.filter((x) => x !== 0).map((x) => ({ p: [x, 0, cz], ry: Math.PI })));
      k.spot("work", [0, 0.6, cz]);
      k.spot("muzzle", [0, 0.42, cz - 0.72]);
      k.spotList("cannons", muzzles);
      const ammoTop = shotPile(k, 0.9, cz + 0.5);
      k.spot("ammo", ammoTop);
      k.spot("player", [0, 0, cz + 1.85], Math.PI);
      k.spot("customer", [-0.85, 0, cz + 0.2], Math.PI / 2);
      k.spotList("queue", [[-1, 0, cz + 1.6], [-1.8, 0, cz + 2.1], [-1.6, 0, cz + 0.7], [-3.4, 0, cz + 1.4]]);
      k.spot("ui", [1.6, 1.75, cz - 0.35]);
      hatch(k, 1.3, 0.55, 1.9, 1.4);
      const cx = foreX - 1.7;
      k.geo(lathe([[0.32, 0], [0.32, 0.08], [0.22, 0.12], [0.2, 0.62], [0.36, 0.66], [0.36, 0.84], [0, 0.86]], 14, 40), "wood.dark", { p: [cx, 0, 0.2] });
      for (let i = 0; i < 4; i++) {
        const a = i / 4 * Math.PI;
        k.geo(rod([cx - Math.cos(a) * 0.9, 0.76, 0.2 - Math.sin(a) * 0.9], [cx + Math.cos(a) * 0.9, 0.76, 0.2 + Math.sin(a) * 0.9], 0.025, 0.025, 5), "wood.light");
      }
      const barrels = [
        { p: [-1, 0, cz + 0.45], ry: 0.8, s: 0.55 },
        { p: [h.qd + 0.45, 0, -2.25], ry: 0.3 },
        { p: [h.qd + 0.45, 0, -1.6], ry: 1.1 },
        { p: [mainX + 1.2, 0, 1.6], ry: 0.6 },
        { p: [mainX + 1.8, 0, 1.95], ry: 2.6 },
        { p: [foreX + 1, 0, -1.55], ry: 1.7 },
        { p: [h.qd + 1.05, 0, -2.4], ry: 2 }
      ];
      for (const bp of barrels.slice(0, k.n(7, 3))) barrelAt(k, { p: bp.p, r: [0, bp.ry ?? 0, 0], s: bp.s });
      barrelAt(k, { p: [h.qd + 1.2 + 0.44, 0.29, -1.75], r: [0, 0.5, Math.PI / 2] });
      lanternAt(k, [h.qd + 0.45, 0.885, -1.6]);
      for (const [x, y, z, ry] of [[foreX + 1.3, 0, 1.6, 0.2], [foreX + 1.33, 0.46, 1.6, -0.15], [foreX + 0.6, 0, 1.75, 1.4], [3.3, 0, -1.2, 0.5]]) crate(k, x, y, z, ry);
      crate(k, h.qd + 0.75, 0, 2.3, 0.05);
      crate(k, h.qd + 1.5, 0, 2.25, -0.05);
      crate(k, h.qd + 1.1, 0.46, 2.28, 0.1);
      cargoNet(k, h.qd + 1.12, 0, 2.27, 1.45, 0.5, 0.92, 0);
      const coil = ropeCoil(0.3);
      for (const [x, z] of [[mainX + 0.85, -1], [mainX - 0.6, 1.05], [foreX - 0.6, -1.15], [1.6, cz + 0.6], [h.qd + 0.75, 1]]) k.geo(coil.clone(), ROPE_COIL, { p: [x, 0, z], r: [0, k.rnd() * 6, 0] });
      k.asset("treasureChest", { p: [h.qd + 0.5, 0, 0], ry: Math.PI / 2 }, { state: { open: 1 } });
      k.spot("chest", [h.qd + 0.5, 0.52, 0]);
      const gulls = [
        { p: [3.4, RAIL + 0.04, -(h.hb(3.4) - 0.06)], ry: -2.4 },
        { p: [-4.6, h.top(-4.6) + 0.04, h.hb(-4.6) - 0.06], ry: 0.9 }
      ];
      k.instances("seagull", gulls.slice(0, k.n(2, 1)));
      const enemies = [
        { p: [-5, 0, -25], ry: -0.12 },
        { p: [21, 0, -47], ry: -Math.PI + 0.35 }
      ];
      const eh = makeHull(15, 4.6);
      const ships = [];
      for (const [i, e] of enemies.entries()) {
        ships.push(k.add(enemyShip(i + 1), { p: e.p, ry: e.ry }));
        const wk = wakeGeo(eh, k.rnd);
        const tf = { p: [e.p[0], WY + 0.14, e.p[2]], r: [0, e.ry, 0] };
        for (const g of wk.hard) k.bgGeo(g, FOAM, tf);
        for (const g of wk.soft) k.bgGeo(g, FOAM_SOFT, tf);
      }
      k.animate(
        (t) => ships.forEach((s, i) => {
          s.position.y = enemies[i].p[1] + 0.06 * Math.sin(t * 0.7 + i * 2);
          s.rotation.z = 0.02 * Math.sin(t * 0.55 + i);
        })
      );
      const ep = enemies.map((e) => [e.p[0], 0, e.p[2]]);
      k.spot("enemy", ep[0]);
      k.spotList("enemies", ep);
      k.spot("sea", [0, WY, cz - 20]);
      k.env({ sky: 6266848, horizon: 14085366, ground: 2775664, background: 12573934, fog: { color: 13493231, near: 45, far: 170 }, ibl: 0.75 });
      k.hemi(14216447, 4872794, 0.85);
      k.sun(16773334, 2.3, [-0.5, 0.75, 0.45], { span: 12 });
      k.lamp([h.xs + 0.6, QD_RAIL + 0.5, 0], 16757850, 3, 6, 1.6);
    }
  }
};
export {
  pirateDeck
};
