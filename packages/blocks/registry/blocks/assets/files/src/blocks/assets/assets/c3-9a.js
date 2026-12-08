/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BufferAttribute, BufferGeometry, Shape } from "@iwsdk/core";
import { aim } from "../builder.js";
import { lathe, rbox, rod } from "../core.js";
import { blob, cbox, cyl, extrude, grain, rboxN, sphere, surface, sweep, torus } from "../geo.js";
import { doubleSided, M, tint } from "../look.js";
import { arch, railing, roof, stairs, windowFrame } from "../parts/arch.js";
import { cloth } from "../parts/cloth.js";
import { dial, keypad, labelPlate, screenFace } from "../parts/controls.js";
import { door as doorLeaf, wheel } from "../parts/mech.js";
import { foliage } from "../parts/nature.js";
import { rope } from "../parts/rope.js";
import { frameRail, panelInset } from "../parts/structure.js";
import { flame } from "../parts/fx.js";
const PI = Math.PI;
const TAU = PI * 2;
const hsh = (a, b, s) => {
  const x = Math.sin(a * 127.1 + b * 311.7 + s * 74.7) * 43758.5453;
  return x - Math.floor(x);
};
function blockShade(g, cell, seed, amt) {
  const n = g.index ? g.toNonIndexed() : g;
  const p = n.getAttribute("position");
  const old = n.getAttribute("color");
  const col = new Float32Array(p.count * 3);
  for (let t = 0; t + 2 < p.count; t += 3) {
    const ax = p.getX(t), ay = p.getY(t), az = p.getZ(t);
    const bx = p.getX(t + 1), by = p.getY(t + 1), bz = p.getZ(t + 1);
    const cx = p.getX(t + 2), cy = p.getY(t + 2), cz = p.getZ(t + 2);
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const [iu, iv] = cell((ax + bx + cx) / 3, (ay + by + cy) / 3, (az + bz + cz) / 3, Math.abs(nx), Math.abs(ny), Math.abs(nz));
    const blk = Math.floor((iu + (iv & 1)) / 2);
    const f = 1 - amt * hsh(iv, blk, seed);
    for (let k = 0; k < 3; k++) {
      const i = t + k;
      col[i * 3] = (old ? old.getX(i) : 1) * f;
      col[i * 3 + 1] = (old ? old.getY(i) : 1) * f;
      col[i * 3 + 2] = (old ? old.getZ(i) : 1) * f;
    }
  }
  n.setAttribute("color", new BufferAttribute(col, 3));
  return n;
}
function stoneBox(w, h, d, seed = 1, cell = 0.32, amt = 0.2) {
  const R = Math.min(0.03, Math.min(w, h, d) * 0.2);
  const nx = Math.max(1, Math.round(w / cell));
  const ny = Math.max(1, Math.round(h / (cell * 1.1)));
  const nz = Math.max(1, Math.round(d / cell));
  const cx = (w - 2 * R) / nx, cy = (h - 2 * R) / ny, cz = (d - 2 * R) / nz;
  return blockShade(
    rboxN(w, h, d, R, nx, ny, nz),
    (x, y, z, ax, ay, az) => {
      if (ay >= ax && ay >= az) return [Math.floor((x + w / 2 - R) / cx), Math.floor((z + d / 2 - R) / cz) + 977];
      const iy = Math.floor((y + h / 2 - R) / cy);
      return [az >= ax ? Math.floor((x + w / 2 - R) / cx) : Math.floor((z + d / 2 - R) / cz) + 313, iy];
    },
    seed,
    amt
  );
}
function stoneLathe(profile, seed = 1, seg = 28, ch = 0.36, phi0 = 0, amt = 0.2) {
  const pts = [];
  for (let i = 0; i < profile.length; i++) {
    const [r0, y0] = profile[i];
    pts.push([r0, y0]);
    if (i === profile.length - 1) break;
    const [r1, y1] = profile[i + 1];
    if (Math.abs(y1 - y0) < 1e-6) continue;
    const lo = Math.min(y0, y1), hi = Math.max(y0, y1);
    const ks = [];
    for (let k = Math.floor(lo / ch) + 1; k * ch < hi - 1e-4; k++) ks.push(k * ch);
    if (y1 < y0) ks.reverse();
    for (const y of ks) pts.push([r0 + (r1 - r0) * (y - y0) / (y1 - y0), y]);
  }
  const step = TAU / seg;
  return blockShade(
    lathe(pts, seg, 40, phi0),
    (x, y, z, ax, ay, az) => {
      const a = ((Math.atan2(x, z) - phi0) % TAU + TAU) % TAU;
      if (ay > ax + az) return [Math.floor(a / step), Math.floor(Math.hypot(x, z) / 0.4) + 500];
      return [Math.floor(a / step), Math.floor(y / ch)];
    },
    seed,
    amt
  );
}
function board(len, t, w, seed, axis = "x", segs = 3) {
  const g = axis === "x" ? rboxN(len, t, w, Math.min(0.012, t * 0.3), segs, 1, 1) : rboxN(w, t, len, Math.min(0.012, t * 0.3), 1, 1, segs);
  grain(g, { axis, strength: 0.12, seed, scale: 24 });
  const f = 0.86 + 0.14 * hsh(seed, 3, 9);
  return tint(g, () => f);
}
function slope(b, a, c, t, depth, look, ext = [0, 0], side = 1, tiles = true) {
  const dx = c[0] - a[0], dy = c[1] - a[1];
  const len = Math.hypot(dx, dy);
  const ux = dx / len, uy = dy / len;
  let nx = -uy, ny = ux;
  if (ny < 0) {
    nx = -nx;
    ny = -ny;
  }
  const L = len + ext[0] + ext[1];
  const mx = (a[0] + c[0]) / 2 + ux * (ext[1] - ext[0]) / 2 + side * nx * t / 2;
  const my = (a[1] + c[1]) / 2 + uy * (ext[1] - ext[0]) / 2 + side * ny * t / 2;
  const g = tiles ? tint(rboxN(L, t, depth, 0.01, Math.max(1, Math.round(L / 0.15)), 1, 1), (x) => Math.sin(x * TAU / 0.3) > 0.55 ? 0.84 : 1) : rbox(L, t, depth, Math.min(0.01, t * 0.3));
  b.add(g, look, { p: [mx, my, 0], r: [0, 0, Math.atan2(dy, dx)] });
}
function bandedPole(b, r, h, n, a, c, seg = 12) {
  for (let k = 0; k < n; k++) b.add(cyl(r, h / n, seg), k % 2 ? c : a, { p: [0, k * h / n, 0] });
}
function battlement(b, len, depth, look, cap, seed, idx, cr, mw0 = 0.7, gap = 0.55, mh = 0.8, xs, capOv = 0.06) {
  const n = Math.max(1, Math.round((len + gap) / (mw0 + gap)));
  const mw = (len - (n - 1) * gap) / n;
  for (let i = 0; i < n; i++) {
    const x = -len / 2 + mw / 2 + i * (mw + gap);
    const id = idx.n++;
    const m = b.part(`merlon${id}`, { p: [x, 0, 0] });
    m.add(stoneBox(mw, mh, depth, seed + i * 3, 0.24), look, { p: [0, mh / 2, 0] });
    m.add(rbox(mw + capOv, 0.07, depth + capOv, 0.015), cap, { p: [0, mh + 0.035, 0] });
    brokenStump(b.part(`stump${id}`, { p: [x, 0, 0] }), mw, mh, depth, look, seed + i * 5);
    xs?.push([id, x]);
    if (i < n - 1) b.mark(`crenel${cr.n++}`, [x + (mw + gap) / 2, 0, depth / 2]);
  }
}
function brokenStump(b, mw, mh, depth, look, seed) {
  const h0 = mh * 0.22;
  b.add(stoneBox(mw, h0, depth, seed, 0.24), look, { p: [0, h0 / 2, 0] });
  b.add(blob([mw * 0.3, mh * 0.2, depth * 0.48], { seed, amp: 0.35, detail: 0 }), look, { p: [-mw * 0.2, h0, 0] });
  b.add(blob([mw * 0.18, mh * 0.12, depth * 0.4], { seed: seed + 1, amp: 0.4, detail: 0 }), look, { p: [mw * 0.24, h0, depth * 0.05] });
  b.add(tint(blob([mw * 0.22, mh * 0.06, depth * 0.3], { seed: seed + 2, amp: 0.3, detail: 0 }), () => 0.6), look, { p: [mw * 0.05, h0 + 0.01, 0] });
}
function archShape(w, h) {
  const s = new Shape();
  const r = w / 2;
  s.moveTo(-r, 0);
  s.lineTo(r, 0);
  s.lineTo(r, h - r);
  s.absarc(0, h - r, r, 0, PI, false);
  s.closePath();
  return s;
}
function hingeState(desc, parts) {
  return {
    desc,
    default: 0,
    range: [0, 1],
    apply: (obj, v) => {
      for (const [name, a] of parts) {
        const p = obj.getObjectByName(name);
        if (p) p.rotation.y = a * Number(v);
      }
    }
  };
}
function parCan(b, p, dir, lens, body, name) {
  b.add(rod([p[0], p[1] + 0.3, p[2]], [p[0], p[1] + 0.1, p[2]], 0.014, 0.014, 6), body);
  b.add(rbox(0.07, 0.06, 0.09, 0.012), body, { p: [p[0], p[1] + 0.32, p[2]] });
  b.add(rbox(0.3, 0.025, 0.04, 8e-3), body, { p: [p[0], p[1] + 0.1, p[2]] });
  for (const s of [-1, 1]) b.add(rbox(0.022, 0.12, 0.035, 6e-3), body, { p: [p[0] + s * 0.14, p[1] + 0.04, p[2]] });
  const f = b.at({ p, r: aim(dir) });
  f.add(lathe([[0, -0.16], [0.1, -0.16], [0.115, -0.12], [0.115, 0.14], [0.125, 0.16], [0, 0.16]], 14, 40).rotateX(PI / 2), body);
  f.add(cyl(0.1, 0.01, 14).rotateX(PI / 2), lens, { p: [0, 0, 0.158] });
  f.mark(name, [0, 0, 0.17]);
}
function truss(b, len, s, look, bay = 0.5) {
  const h = s / 2;
  const C = [[-h, -h], [h, -h], [h, h], [-h, h]];
  for (const [x, z] of C) b.add(rod([x, 0, z], [x, len, z], 0.022, 0.022, 6), look);
  const n = Math.max(1, Math.round(len / bay));
  const st = len / n;
  for (let k = 0; k <= n; k++) {
    const y = k * st;
    for (let i = 0; i < 4; i++) {
      const [x0, z0] = C[i];
      const [x1, z1] = C[(i + 1) % 4];
      if (k % 2 === 0 || k === n) b.add(rod([x0, y, z0], [x1, y, z1], 0.011, 0.011, 5), look);
      if (k < n) {
        const up = (k + i) % 2 === 0;
        b.add(rod([x0, y + (up ? 0 : st), z0], [x1, y + (up ? st : 0), z1], 0.01, 0.01, 5), look);
      }
    }
  }
}
function bulb(b, p, look, r = 0.028) {
  b.add(sphere(r, 8, 6), look, { p });
  b.add(cyl(r * 0.6, r * 0.7, 6), "plastic.dark", { p: [p[0], p[1] + r * 0.6, p[2]] });
}
function strut(b, a, c, w, look, h = w) {
  const d = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const len = Math.hypot(d[0], d[1], d[2]);
  b.add(rbox(w, h, len, Math.min(0.012, w * 0.2)), look, { p: [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2], r: aim(d) });
}
function brickSkin(x0, x1, y0, y1, zf, sz, bw, bh, gap, inside, seed, amt = 0.3) {
  const pos = [];
  const col = [];
  const rows = Math.ceil((y1 - y0) / bh);
  for (let r = 0; r < rows; r++) {
    const ya = y0 + r * bh, yb = Math.min(y1, ya + bh);
    const off = r & 1 ? bw / 2 : 0;
    for (let x = x0 - off, k = 0; x < x1; x += bw, k++) {
      const xa = Math.max(x, x0), xb = Math.min(x + bw, x1);
      if (xb - xa < 0.05 || !inside(xa, ya, xb, yb)) continue;
      const f = 1 - amt * hsh(r, k, seed);
      const qa = xa + gap / 2, qb = xb - gap / 2, ra = ya + gap / 2, rb = yb - gap / 2;
      const quad = sz > 0 ? [[qa, ra], [qb, ra], [qb, rb], [qa, ra], [qb, rb], [qa, rb]] : [[qa, ra], [qb, rb], [qb, ra], [qa, ra], [qa, rb], [qb, rb]];
      for (const [x2, y2] of quad) {
        pos.push(x2, y2, zf);
        col.push(f, f * (0.97 + 0.03 * hsh(k, r, seed + 1)), f);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  g.computeVertexNormals();
  return g;
}
const HOUSE = {
  cottage: { wall: "paint.white", roof: "ceramic.terracotta", trim: "wood.dark", shut: "paint.secondary", type: "gable" },
  brick: { wall: "stone.brick", roof: "paint.dark", trim: "paint.white", shut: null, type: "gable" },
  sage: { wall: "ceramic.celadon", roof: "stone.dark", trim: "paint.white", shut: "paint.white", type: "hip" },
  yellow: { wall: "paint.accent", roof: "wood.dark", trim: "paint.white", shut: "paint.dark", type: "gable" },
  blue: { wall: 9417942, roof: "metal.dark", trim: "paint.white", shut: "paint.white", type: "hip" },
  modern: { wall: "paint.white", roof: "plastic.grey", trim: "metal.dark", shut: null, type: "flat" }
};
const DOOR_COLOURS = ["paint.primary", "paint.secondary", "wood.mid", "paint.dark", "paint.accent", 4157258];
const CANAL = {
  ochre: { walls: [14263642, 13199423, 15323044], trim: "stone.marble", balc: [0] },
  rose: { walls: [14258569, 15385256, 11884351], trim: "stone.marble", balc: [2] },
  terracotta: { walls: [12738620, 14462570, 10373688], trim: "stone.light", balc: [0, 2] },
  gothic: { walls: [15260875, 14262416, 13609066], trim: "stone.marble", balc: [0, 1, 2] }
};
const BOOTH = { red: "paint.primary", blue: 3108822, green: 3055706, purple: 8080582 };
function stairCheek(b, x, len, H, look, th = 0.14) {
  const sh = new Shape();
  sh.moveTo(0, 0);
  sh.lineTo(len, 0);
  sh.lineTo(len, H + 0.14);
  sh.lineTo(0, 0.14);
  sh.closePath();
  b.add(extrude(sh, th, { bevel: 0.01, bevelSegs: 1 }).rotateY(PI / 2), look, { p: [x, 0, 0] });
}
function archWindow(b, w, h, frame, sill, shut) {
  const sp = h - w / 2;
  b.add(extrude(archShape(w - 0.06, h - 0.03), 0.02, { bevel: 0, curveSegs: 6 }), "paint.dark", { p: [0, 0.015, 0.012] });
  b.add(extrude(archShape(w - 0.12, h - 0.08), 6e-3, { bevel: 0, curveSegs: 6 }), "glass.tinted", { p: [0, 0.045, 0.026] });
  const r = w / 2 - 0.03;
  const pts = [[-r, 0, 0.03], [-r, sp, 0.03]];
  for (let i = 1; i < 8; i++) {
    const a = PI - i / 8 * PI;
    pts.push([Math.cos(a) * r, sp + Math.sin(a) * r, 0.03]);
  }
  pts.push([r, sp, 0.03], [r, 0, 0.03]);
  b.add(sweep(pts, () => [0.035, 0.03], { seg: 8, radial: 4, curve: "linear" }), frame);
  b.add(cbox(0.03, sp, 0.02, 6e-3), frame, { p: [0, sp / 2, 0.032] });
  b.add(cbox(w - 0.08, 0.03, 0.02, 6e-3), frame, { p: [0, sp, 0.032] });
  b.add(cbox(w + 0.12, 0.05, 0.11, 0.012), sill, { p: [0, -0.025, 0.045] });
  if (shut) for (const s of [-1, 1]) b.add(tint(cbox(w * 0.5, sp + 0.05, 0.03, 8e-3), () => 0.9), shut, { p: [s * (w / 2 + w * 0.25 + 0.03), (sp + 0.05) / 2, 0.03] });
}
function pointedShape(w, h) {
  const r = w / 2;
  const R = w * 0.85;
  const th = Math.acos((R - r) / R);
  const sp = h - R * Math.sin(th) - w * 0.12;
  const s = new Shape();
  s.moveTo(-r, 0);
  s.lineTo(r, 0);
  s.lineTo(r, sp);
  const pts = [];
  for (let i = 1; i <= 6; i++) {
    const a = th * i / 6;
    pts.push([r - R + R * Math.cos(a), sp + R * Math.sin(a)]);
  }
  const apex = sp + R * Math.sin(th);
  pts[5] = [w * 0.05, apex - w * 0.01];
  for (const [x, y] of pts) s.lineTo(x, y);
  s.lineTo(0, apex + w * 0.12);
  for (let i = pts.length - 1; i >= 0; i--) s.lineTo(-pts[i][0], pts[i][1]);
  s.lineTo(-r, sp);
  s.closePath();
  return s;
}
function gothicWindow(b, w, h, frame, sill, withSill = true) {
  b.add(extrude(pointedShape(w, h), 0.03, { bevel: 0 }), frame, { p: [0, 0, 0.015] });
  b.add(extrude(pointedShape(w - 0.1, h - 0.08), 0.012, { bevel: 0 }), "paint.dark", { p: [0, 0.04, 0.034] });
  b.add(extrude(pointedShape(w - 0.16, h - 0.14), 4e-3, { bevel: 0 }), "glass.tinted", { p: [0, 0.07, 0.042] });
  b.add(cbox(0.025, h * 0.62, 0.02, 6e-3), frame, { p: [0, 0.07 + h * 0.31, 0.046] });
  if (withSill) b.add(cbox(w + 0.12, 0.05, 0.11, 0.012), sill, { p: [0, -0.025, 0.045] });
}
function quatrefoil(R) {
  const s = new Shape();
  const n = 16;
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU;
    const r = R * (0.62 + 0.38 * Math.abs(Math.cos(2 * a)));
    i ? s.lineTo(r * Math.cos(a), r * Math.sin(a)) : s.moveTo(r, 0);
  }
  return s;
}
function quatrefoilRail(b, len, h, look) {
  const n = Math.max(1, Math.round(len / 0.42));
  const pw = len / n;
  b.add(cbox(len + 0.06, 0.07, 0.14, 0.012), look, { p: [0, 0.035, 0] });
  b.add(cbox(len + 0.1, 0.07, 0.16, 0.012), look, { p: [0, h - 0.035, 0] });
  const qh = h - 0.14;
  for (let i = 0; i < n; i++) {
    const x = -len / 2 + pw * (i + 0.5);
    b.add(cbox(pw - 0.012, qh, 0.06, 8e-3), look, { p: [x, 0.07 + qh / 2, 0] });
    b.add(extrude(quatrefoil(Math.min(pw, qh) * 0.36), 0.066, { bevel: 0 }), "paint.dark", { p: [x, 0.07 + qh / 2, 0] });
    if (i > 0) b.add(cbox(0.05, qh, 0.09, 8e-3), look, { p: [x - pw / 2, 0.07 + qh / 2, 0] });
  }
}
function lightRail(b, len, h, look, pitch = 0.15) {
  b.add(cbox(len + 0.08, 0.06, 0.1, 0.012), look, { p: [0, h - 0.03, 0] });
  b.add(cbox(len, 0.05, 0.07, 0.01), look, { p: [0, 0.025, 0] });
  for (const e of [-1, 1]) b.add(cbox(0.08, h, 0.08, 0.012), look, { p: [e * (len / 2), h / 2, 0] });
  const n = Math.max(1, Math.round(len / pitch));
  for (let i = 1; i < n; i++) b.add(cbox(0.035, h - 0.11, 0.035, 8e-3), look, { p: [-len / 2 + len * i / n, h / 2 - 5e-3, 0] });
}
function plainWindow(b, w, h, sill, shut) {
  b.add(cbox(w, h, 0.03, 8e-3), "paint.dark", { p: [0, h / 2, 0.012] });
  b.add(cbox(w - 0.08, h - 0.08, 6e-3, 2e-3), "glass.tinted", { p: [0, h / 2, 0.03] });
  b.add(cbox(w + 0.12, 0.05, 0.09, 0.01), sill, { p: [0, -0.025, 0.04] });
  if (shut) for (const s of [-1, 1]) b.add(tint(cbox(w * 0.5, h, 0.03, 8e-3), () => 0.85), shut, { p: [s * (w * 0.75 + 0.02), h / 2, 0.022] });
}
function canalBay(b, o) {
  const t = 0.25;
  const fh = o.h / o.floors;
  const wall = rboxN(o.w, o.h, t, 0.02, 3, 8, 1);
  tint(wall, (x, y) => (0.92 + 0.08 * Math.sin(x * 3.1 + y * 2.3) * Math.sin(y * 5.7)) * (y < -o.h / 2 + 0.5 ? 0.82 : 1));
  b.add(wall, o.look, { p: [0, o.h / 2, -t / 2] });
  for (let i = 1; i < o.floors; i++) b.add(cbox(o.w + 0.04, 0.08, 0.07, 0.012), o.trim, { p: [0, i * fh, 0.02] });
  b.add(rbox(o.w + 0.12, 0.16, 0.16, 0.02), o.trim, { p: [0, o.h - 0.08, 0.05] });
  const ww = Math.min(0.85, o.w / o.cols * 0.45);
  const wh = Math.min(fh * 0.62, ww * 2);
  for (let f = 0; f < o.floors; f++) {
    if (o.polifora !== void 0 && f === o.polifora) {
      const n = 4, lw = 0.5, gap = 0.12, gw = n * lw + (n + 1) * gap;
      const y0 = f * fh + fh * 0.22, lh = Math.min(fh * 0.66, 2.1);
      b.add(rbox(gw + 0.16, lh + 0.36, 0.05, 0.012), o.trim, { p: [0, y0 + (lh + 0.2) / 2, 0.01] });
      b.add(rbox(gw - 0.04, lh + 0.2, 0.03, 8e-3), "paint.dark", { p: [0, y0 + (lh + 0.1) / 2, 0.03] });
      for (let k = 0; k < n; k++) {
        const x = -gw / 2 + gap + lw / 2 + k * (lw + gap);
        gothicWindow(b.at({ p: [x, y0, 0.03] }), lw, lh, o.frame, o.trim, false);
      }
      for (let k = 0; k <= n; k++) {
        const x = -gw / 2 + gap / 2 + k * (lw + gap);
        b.add(rod([x, y0, 0.09], [x, y0 + lh * 0.7, 0.09], 0.035, 0.035, 8), o.trim);
        b.add(cbox(0.1, 0.06, 0.1, 0.01), o.trim, { p: [x, y0 + lh * 0.7 + 0.03, 0.09] });
      }
      b.add(cbox(gw + 0.24, 0.07, 0.16, 0.012), o.trim, { p: [0, y0 - 0.035, 0.06] });
      continue;
    }
    for (let c = 0; c < o.cols; c++) {
      if (o.door && f === 0 && c === Math.floor(o.cols / 2)) continue;
      const x = -o.w / 2 + o.w / o.cols * (c + 0.5);
      const y = f * fh + fh * 0.28;
      if (o.gothic) gothicWindow(b.at({ p: [x, y, 0] }), ww, wh, o.frame, o.trim);
      else archWindow(b.at({ p: [x, y, 0] }), ww, wh, o.frame, o.trim, o.shut);
    }
  }
  if (o.door) {
    b.add(rbox(0.92, 2.28, 0.06, 0.01), o.trim, { p: [0, 1.14, 0.01] });
    b.add(rbox(0.8, 2.2, 0.05, 8e-3), "wood.dark", { p: [0, 1.1, 0.03] });
    b.mark("door", [0, 0, 0.06]);
  }
}
const lib39a = {
  house: {
    desc: "Small two-storey house, 7.9 x 8 x 7 m: stone plinth, four facades with framed windows (shutters), gable / hip / flat roof with chimney, front door that opens inwards onto a lit hall (state door), stoop, porch canopy with an address sign and a wall lantern; brick variant has coursed brickwork, modern variant a parapet roof terrace with decking, skylight and AC unit (anchor roofPad); six colour / roof combos, seeded door colour and flower boxes",
    category: "buildings",
    tags: ["house", "home", "cottage", "building", "town", "city", "street", "delivery", "neighbourhood"],
    variants: ["cottage", "brick", "sage", "yellow", "blue", "modern"],
    slots: { wall: "paint.white", roof: "ceramic.terracotta", trim: "wood.dark", frame: "paint.white", door: "paint.primary", base: "stone.dark" },
    anchors: ["roofPad", "door", "label", "handle"],
    params: { number: "address number text (default seeded)" },
    budget: "large",
    states: { door: hingeState("front door open 0..1 (swings inwards)", [["door", 1.5]]) },
    gallery: {
      brick: { variant: "brick" },
      sage: { variant: "sage" },
      yellow: { variant: "yellow" },
      blue: { variant: "blue" },
      modern: { variant: "modern" },
      open: { variant: "cottage", seed: 11, state: { door: 1 } }
    },
    build(c) {
      const b = c.b;
      const v = HOUSE[c.variant] ?? HOUSE.cottage;
      const brick = c.variant === "brick";
      const modern = v.type === "flat";
      const W = 7, D = 5.6, P = 0.35, WH = 5, H = P + WH, t = 0.25, FH = 2.5;
      const wall = c.m("wall", v.wall);
      const trim = c.m("trim", v.trim);
      const frame = c.m("frame", modern ? "metal.dark" : void 0);
      const base = c.m("base");
      const roofM = c.m("roof", brick ? "stone.dark" : v.roof);
      const doorM = c.m("door", DOOR_COLOURS[Math.floor(c.rnd() * DOOR_COLOURS.length)]);
      const zf = D / 2;
      const DW = 1, DH = 2.15;
      b.add(stoneBox(W + 0.12, P, D + 0.12, c.seed, 0.5), base, { p: [0, P / 2, 0] });
      const win = (f, w, h) => {
        const fw = Math.min(0.07, w * 0.1), d = 0.06;
        f.add(cbox(w - fw, h - fw, 0.01, 3e-3), "paint.dark", { p: [0, h / 2, -4e-3] });
        f.add(cbox(w - fw, h - fw, 6e-3, 2e-3), "glass.tinted", { p: [0, h / 2, 6e-3] });
        for (const s of [-1, 1]) f.add(cbox(fw, h, d, 8e-3), frame, { p: [s * (w - fw) / 2, h / 2, 0.02] });
        for (const y of [fw / 2, h - fw / 2]) f.add(cbox(w - 2 * fw + 4e-3, fw, d, 8e-3), frame, { p: [0, y, 0.02] });
        f.add(cbox(fw * 0.45, h - fw, d * 0.5, 4e-3), frame, { p: [0, h / 2, 0.016] });
        f.add(cbox(w - fw, fw * 0.45, d * 0.5, 4e-3), frame, { p: [0, h * 0.55, 0.016] });
        f.add(cbox(w + 0.1, 0.05, 0.12, 0.01), trim, { p: [0, -0.025, 0.05] });
      };
      const winW = 1.1, winH = 1.375;
      const faces = [
        [b.at({ p: [0, P, zf] }), W, 2, true],
        [b.at({ p: [0, P, -zf], r: [0, PI, 0] }), W, 2, false],
        [b.at({ p: [W / 2, P, 0], r: [0, PI / 2, 0] }), D - 2 * t, 1, false],
        [b.at({ p: [-W / 2, P, 0], r: [0, -PI / 2, 0] }), D - 2 * t, 1, false]
      ];
      const bodyL = brick ? "stone.light" : wall;
      for (const [f, w, cols, front] of faces) {
        const piece = (x0, x1, y0, y1) => {
          const g = rboxN(x1 - x0, y1 - y0, t, 0.02, Math.max(1, Math.round((x1 - x0) / 1.5)), Math.max(1, Math.round((y1 - y0) / 0.9)), 1);
          tint(g, (x, y) => 0.92 + 0.08 * Math.sin((x + (x0 + x1) / 2) * 3.1 + (y + (y0 + y1) / 2) * 2.3) * Math.sin((y + (y0 + y1) / 2) * 5.7));
          f.add(g, bodyL, { p: [(x0 + x1) / 2, (y0 + y1) / 2, -t / 2] });
        };
        if (front) {
          piece(-w / 2, -DW / 2, 0, WH);
          piece(DW / 2, w / 2, 0, WH);
          piece(-DW / 2, DW / 2, DH, WH);
        } else piece(-w / 2, w / 2, 0, WH);
        f.add(cbox(w + 0.04, 0.07, 0.06, 0.012), trim, { p: [0, FH, 0.02] });
        f.add(cbox(w + 0.1, 0.14, 0.14, 0.02), trim, { p: [0, WH - 0.07, 0.05] });
        const holes = [];
        for (let fl = 0; fl < 2; fl++)
          for (let k = 0; k < cols; k++) {
            const x = -w / 2 + w / cols * (k + 0.5);
            const y = fl * FH + 0.75;
            win(f.at({ p: [x, y, 5e-3] }), winW, winH);
            holes.push([x - winW / 2 - 0.05, y - 0.06, x + winW / 2 + 0.05, y + winH + 0.03]);
            if (v.shut) for (const s of [-1, 1]) f.add(tint(cbox(0.57, winH, 0.025, 6e-3), () => 0.92), v.shut, { p: [x + s * 0.845, y + winH / 2, 0.025] });
          }
        if (front) {
          holes.push([-0.62, -0.1, 0.62, DH + 0.12], [-0.45, FH + 0.69, 0.45, FH + 0.75 + winH + 0.03]);
          if (!modern) win(f.at({ p: [0, FH + 0.75, 5e-3] }), 0.8, winH);
        }
        if (brick) {
          const keep = (xa, ya, xb, yb) => !holes.some(([hx0, hy0, hx1, hy1]) => xb > hx0 && xa < hx1 && yb > hy0 && ya < hy1) && !(yb > FH - 0.04 && ya < FH + 0.04) && yb < WH - 0.14;
          f.add(brickSkin(-w / 2 + 0.01, w / 2 - 0.01, 0, WH, 6e-3, 1, 0.3, 0.1, 0.02, keep, c.seed + w, 0.3), wall);
        }
      }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cbox(0.26, WH, 0.26, 0.02), trim, { p: [sx * (W / 2 - 0.1), P + WH / 2, sz * (zf - 0.1)] });
      if (modern) {
        b.add(cbox(1.66, 2.26, 0.08, 0.01), "metal.dark", { p: [0, P + 3.65, zf + 0.02] });
        b.add(cbox(1.5, 2.1, 0.03, 8e-3), "paint.dark", { p: [0, P + 3.65, zf + 0.055] });
        for (let i = 0; i < 9; i++) b.add(cbox(0.13, 2.04, 0.05, 8e-3), "wood.mid", { p: [-0.67 + i * 0.1675, P + 3.65, zf + 0.08] });
      }
      for (const s of [-1, 1]) b.add(cbox(0.09, 2.25, 0.07, 0.01), trim, { p: [s * 0.545, P + 1.125, zf + 0.035] });
      for (const s of [-1, 1]) b.add(cbox(0.03, DH, t, 6e-3), trim, { p: [s * (DW / 2 - 0.015), P + DH / 2, zf - t / 2] });
      b.add(cbox(DW, 0.03, t, 6e-3), trim, { p: [0, P + DH - 0.015, zf - t / 2] });
      b.add(cbox(1.3, 0.12, 0.08, 0.012), trim, { p: [0, P + 2.31, zf + 0.04] });
      doorLeaf(b, { w: 0.98, h: 2.13, t: 0.045, look: doorM, handleLook: "metal.brass", name: "door", at: [0, P + 0.01, zf + 0.045] });
      b.add(stoneBox(1.7, P, 0.5, 3, 0.25), base, { p: [0, P / 2, zf + 0.31] });
      b.add(stoneBox(1.7, P / 2, 0.36, 4, 0.25), base, { p: [0, P / 4, zf + 0.74] });
      b.add(rbox(1.6, 0.07, 0.8, 0.015), roofM, { p: [0, P + 2.58, zf + 0.38], r: [0.22, 0, 0] });
      for (const s of [-1, 1]) b.add(rod([s * 0.7, P + 2.05, zf + 0.02], [s * 0.7, P + 2.47, zf + 0.68], 0.022, 0.022, 8), trim);
      for (const s of [-1, 1]) b.add(rod([s * 0.15, P + 2.46, zf + 0.72], [s * 0.15, P + 2.36, zf + 0.72], 6e-3, 6e-3, 6), "metal.dark");
      labelPlate(b.at({ p: [0, P + 2.27, zf + 0.73] }), { w: 0.36, h: 0.16, text: c.param("number", String(2 + Math.floor(c.rnd() * 97))), bg: "paint.white", fg: "ink", plate: trim, t: 0.015, border: true });
      {
        const lx = -0.85, ly = P + 1.85;
        b.add(cbox(0.1, 0.2, 0.025, 6e-3), "metal.dark", { p: [lx, ly, zf + 0.012] });
        b.add(rod([lx, ly, zf + 0.02], [lx, ly + 0.02, zf + 0.12], 0.012, 0.012, 6), "metal.dark");
        b.add(cbox(0.12, 0.025, 0.12, 6e-3), "metal.dark", { p: [lx, ly - 0.1, zf + 0.15] });
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cbox(0.014, 0.2, 0.014, 3e-3), "metal.dark", { p: [lx + sx * 0.05, ly, zf + 0.15 + sz * 0.05] });
        b.add(cbox(0.09, 0.18, 0.09, 0.01), "glass.amber", { p: [lx, ly, zf + 0.15] });
        b.add(sphere(0.035, 10, 8), "glow.warm", { p: [lx, ly - 0.01, zf + 0.15] });
        b.add(lathe([[0, 0], [0.095, 0], [0.095, 0.02], [0.01, 0.08], [0, 0.08]], 4, 40, PI / 4), "metal.dark", { p: [lx, ly + 0.1, zf + 0.15] });
      }
      {
        b.add(cbox(W - 2 * t, 0.04, D - 2 * t, 6e-3), "wood.mid", { p: [0, P + 0.02, 0] });
        b.add(cbox(W - 2 * t, 0.06, D - 2 * t, 6e-3), "paint.white", { p: [0, P + FH + 0.03, 0] });
        b.add(cbox(0.9, 0.012, 1.9, 4e-3), "fabric.primary", { p: [0, P + 0.046, zf - t - 1] });
        const zp = zf - t - 2.2, dx = -1.4, xi = W / 2 - t;
        b.add(cbox(dx - 0.45 + xi, FH, 0.12, 0.01), "paint.white", { p: [(-xi + dx - 0.45) / 2, P + FH / 2, zp] });
        b.add(cbox(xi - dx - 0.45, FH, 0.12, 0.01), "paint.white", { p: [(xi + dx + 0.45) / 2, P + FH / 2, zp] });
        b.add(cbox(0.9, FH - 2.05, 0.12, 0.01), "paint.white", { p: [dx, P + 2.05 + (FH - 2.05) / 2, zp] });
        b.add(cbox(0.9, 2.05, 0.02, 4e-3), "paint.dark", { p: [dx, P + 1.025, zp - 0.3] });
        for (const s of [-1, 1]) b.add(cbox(0.07, 2.1, 0.16, 0.01), trim, { p: [dx + s * 0.49, P + 1.05, zp] });
        b.add(cbox(1.05, 0.08, 0.16, 0.01), trim, { p: [dx, P + 2.1, zp] });
        b.add(cbox(1.1, 0.04, 0.38, 8e-3), "wood.dark", { p: [0, P + 0.8, zp + 0.25] });
        for (const e of [-1, 1]) b.add(cbox(0.04, 0.76, 0.34, 6e-3), "wood.dark", { p: [e * 0.5, P + 0.4, zp + 0.25] });
        b.add(cbox(1, 0.03, 0.3, 6e-3), "wood.dark", { p: [0, P + 0.2, zp + 0.25] });
        b.add(lathe([[0, 0], [0.07, 0], [0.05, 0.2], [0.02, 0.24], [0, 0.24]], 10, 40), "ceramic.glaze", { p: [0.3, P + 0.82, zp + 0.25] });
        foliage(b.at({ p: [0.3, P + 1.1, zp + 0.25] }), { type: "cluster", r: 0.1, look: "foliage.flower", seed: 3, anchor: false });
        b.add(cbox(0.7, 0.55, 0.03, 6e-3), "metal.brass", { p: [0, P + 1.5, zp + 0.075] });
        b.add(cbox(0.6, 0.45, 0.01, 3e-3), "paint.secondary", { p: [0, P + 1.5, zp + 0.09] });
        b.add(cbox(0.36, 0.08, 0.3, 0.01), "paper.kraft", { p: [-0.25, P + 0.86, zp + 0.25] });
        b.add(cyl(0.02, 1.7, 8), "wood.dark", { p: [1.5, P + 0.04, zf - t - 0.5] });
        b.add(cyl(0.16, 0.03, 12), "wood.dark", { p: [1.5, P + 0.04, zf - t - 0.5] });
        for (let k = 0; k < 4; k++) b.add(rod([1.5, P + 1.6, zf - t - 0.5], [1.5 + 0.14 * Math.cos(k * PI / 2), P + 1.7, zf - t - 0.5 + 0.14 * Math.sin(k * PI / 2)], 0.01, 0.01, 5), "wood.dark");
        b.add(sphere(0.16, 10, 8).scale(1, 1.6, 0.6), "fabric.denim", { p: [1.62, P + 1.42, zf - t - 0.5] });
        b.add(rod([0, P + FH, zf - t - 1], [0, P + FH - 0.3, zf - t - 1], 6e-3, 6e-3, 5), "metal.dark");
        b.add(sphere(0.08, 10, 8), "glow.warm", { p: [0, P + FH - 0.36, zf - t - 1] });
      }
      if (c.rnd() < 0.7) {
        for (const s of [-1, 1]) {
          const x = s * 1.75;
          b.add(cbox(1, 0.2, 0.22, 0.02), "wood.mid", { p: [x, P + 0.6, zf + 0.12] });
          for (let k = 0; k < 2; k++) foliage(b.at({ p: [x - 0.22 + k * 0.44, P + 0.76, zf + 0.13] }), { type: "cluster", r: 0.15, look: k === 1 ? "foliage.leaf" : "foliage.flower", seed: c.seed + k + s, anchor: false });
        }
      }
      if (modern) {
        const PH = 0.55, pt = 0.2;
        b.add(cbox(W, 0.14, D, 0.01), "stone.dark", { p: [0, H + 0.07, 0] });
        for (const s of [-1, 1]) {
          b.add(cbox(W + 0.06, PH, pt, 0.01), wall, { p: [0, H + PH / 2, s * (zf - pt / 2 + 0.03)] });
          b.add(cbox(pt, PH, D - 2 * pt + 0.06, 0.01), wall, { p: [s * (W / 2 - pt / 2 + 0.03), H + PH / 2, 0] });
          b.add(cbox(W + 0.12, 0.05, pt + 0.08, 0.01), "metal.dark", { p: [0, H + PH + 0.025, s * (zf - pt / 2 + 0.03)] });
          b.add(cbox(pt + 0.08, 0.05, D - 2 * pt + 0.06, 0.01), "metal.dark", { p: [s * (W / 2 - pt / 2 + 0.03), H + PH + 0.025, 0] });
        }
        for (let k = 0; k < 12; k++) b.add(board(3, 0.04, 0.2, c.seed + k, "x", 3), "wood.mid", { p: [-1.1, H + 0.2, -1.32 + k * 0.24] });
        for (const z of [-1.4, 1.4]) b.add(cbox(3.1, 0.06, 0.08, 8e-3), "wood.dark", { p: [-1.1, H + 0.16, z] });
        b.mark("roofPad", [-1.1, H + 0.22, 0]);
        b.add(cbox(1.1, 0.25, 1.6, 0.01), "metal.dark", { p: [1.9, H + 0.26, 0.6] });
        b.add(cbox(1, 0.03, 1.5, 6e-3), "glass.tinted", { p: [1.9, H + 0.39, 0.6], r: [0.08, 0, 0] });
        b.add(cbox(0.9, 0.7, 0.6, 0.02), "metal.brushed", { p: [1.9, H + 0.49, -1.6] });
        b.add(cyl(0.22, 0.02, 16), "metal.dark", { p: [1.9, H + 0.84, -1.6] });
        for (let k = 0; k < 6; k++) b.add(cbox(0.84, 0.012, 0.012, 2e-3), "metal.dark", { p: [1.9, H + 0.3 + k * 0.07, -1.29] });
        b.add(cbox(0.18, 0.1, 0.3, 0.01), "metal.dark", { p: [W / 2 + 0.12, H + 0.2, -1.2] });
        b.add(cyl(0.05, H - 0.1, 10), "metal.dark", { p: [W / 2 + 0.1, 0.05, -1.2] });
      } else {
        const rh = v.type === "hip" ? 2 : 2.4;
        const ove = 0.45, ovg = 0.5;
        const rt = 0.12;
        if (v.type === "gable") {
          const fr = b.at({ p: [0, H, 0], r: [0, PI / 2, 0] });
          const run = D / 2;
          const ext = ove * Math.hypot(run, rh) / run;
          for (const s of [-1, 1]) {
            slope(fr, [s * run, 0], [0, rh], rt, W + 2 * ovg, roofM, [ext, 0.02]);
            for (const e of [-1, 1]) slope(fr.at({ p: [0, 0, e * (W / 2 + ovg - 0.03)] }), [s * run, 0], [0, rh], 0.2, 0.05, trim, [ext, 0.02], -1, false);
            b.add(cbox(W + 2 * ovg, 0.18, 0.05, 0.01), trim, { p: [0, H - ove * rh / run - 0.03, s * (zf + ove - 0.02)] });
          }
          b.add(cbox(W + 2 * ovg + 0.04, 0.12, 0.2, 0.02), roofM, { p: [0, H + rh + rt * 0.9, 0] });
          const tri = new Shape();
          tri.moveTo(-zf, 0);
          tri.lineTo(zf, 0);
          tri.lineTo(0, rh);
          tri.closePath();
          for (const s of [-1, 1]) b.add(extrude(tri, t, { bevel: 4e-3 }).rotateY(PI / 2), bodyL, { p: [s * (W / 2 - t / 2), H, 0] });
          if (brick)
            for (const s of [-1, 1]) {
              const g = brickSkin(-zf + 0.05, zf - 0.05, 0, rh - 0.2, 4e-3, 1, 0.3, 0.1, 0.02, (xa, ya, xb, yb) => yb < rh * (1 - Math.max(Math.abs(xa), Math.abs(xb)) / zf) - 0.03, c.seed + 7, 0.3);
              b.add(g, wall, { p: [s * (W / 2), H, 0], r: [0, s * PI / 2, 0] });
            }
        } else {
          const RW = W / 2 + ove, RD = D / 2 + ove, r0 = RW - RD, rr = rh * (RD / (D / 2));
          const pos = [];
          const col = [];
          const tri3 = (a, bb, cc, f) => {
            pos.push(...a, ...bb, ...cc);
            for (let i = 0; i < 3; i++) col.push(f, f, f);
          };
          const lerp = (a, bb, u) => [a[0] + (bb[0] - a[0]) * u, a[1] + (bb[1] - a[1]) * u, a[2] + (bb[2] - a[2]) * u];
          const y0 = -(ove * rh) / (D / 2);
          const NR = 14;
          for (let s = 0; s < 4; s++) {
            const side = s % 2 === 1;
            const A = side ? [-RD, y0, RW] : [-RW, y0, RD];
            const Bv = side ? [RD, y0, RW] : [RW, y0, RD];
            const C = side ? [0, y0 + rr, r0] : [r0, y0 + rr, 0];
            const Dv = side ? [0, y0 + rr, r0] : [-r0, y0 + rr, 0];
            const map = (p) => s === 0 ? p : s === 1 ? [p[2], p[1], -p[0]] : s === 2 ? [-p[0], p[1], -p[2]] : [-p[2], p[1], p[0]];
            for (let k = 0; k < NR; k++) {
              const u0 = k / NR, u1 = (k + 1) / NR;
              const f = k % 2 ? 0.86 : 1;
              const a0 = map(lerp(A, Dv, u0)), b0 = map(lerp(Bv, C, u0)), a1 = map(lerp(A, Dv, u1)), b1 = map(lerp(Bv, C, u1));
              tri3(a0, b0, b1, f);
              if (!side || k < NR - 1) tri3(a0, b1, a1, f);
            }
          }
          tri3([-RW, y0, RD], [RW, y0, -RD], [RW, y0, RD], 0.7);
          tri3([-RW, y0, RD], [-RW, y0, -RD], [RW, y0, -RD], 0.7);
          const g = new BufferGeometry();
          g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
          g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
          g.computeVertexNormals();
          b.add(g, roofM, { p: [0, H, 0] });
          for (const s of [-1, 1]) {
            b.add(cbox(2 * RW + 0.04, 0.16, 0.05, 0.01), trim, { p: [0, H + y0 - 0.06, s * (RD + 0.01)] });
            b.add(cbox(0.05, 0.16, 2 * RD + 0.04, 0.01), trim, { p: [s * (RW + 0.01), H + y0 - 0.06, 0] });
          }
          b.add(cbox(2 * r0 + 0.1, 0.1, 0.14, 0.02), roofM, { p: [0, H + y0 + rr + 0.03, 0] });
        }
        const cx = (c.rnd() < 0.5 ? -1 : 1) * W * 0.27, cz = -D * 0.18;
        const ry = v.type === "hip" ? rh * Math.min(1 - Math.abs(cz) / (D / 2), 1 - (Math.abs(cx) - (W - D) / 2) / (D / 2)) : rh * (1 - Math.abs(cz) / (D / 2));
        b.add(stoneBox(0.62, 3.2, 0.62, 9, 0.16), "stone.brick", { p: [cx, H + 1.6, cz] });
        b.add(cbox(0.72, 0.08, 0.72, 0.01), "stone.dark", { p: [cx, H + 2.95, cz] });
        b.add(cbox(0.78, 0.12, 0.78, 0.02), "stone.dark", { p: [cx, H + 3.25, cz] });
        b.add(cbox(0.8, 0.14, 0.8, 0.01), "metal.dark", { p: [cx, H + ry + rt + 0.02, cz] });
        for (const s of [-1, 1]) b.add(lathe([[0, 0], [0.08, 0], [0.065, 0.24], [0.08, 0.28], [0, 0.28]], 10, 40), "ceramic.terracotta", { p: [cx + s * 0.15, H + 3.31, cz] });
        b.mark("roofPad", [0, H + rh + 0.15, 0]);
      }
    }
  },
  canalFacade: {
    desc: "Venetian canal facade row, about 10.2 x 13-17 x 5 m (to the chimney tops): three joined houses with arched windows, green shutters, marble string courses, balconies, Venetian funnel or square chimneys and tiled roofs (storeys, roof pitch and chimney type vary per seed), a water gate with steps down to the canal, striped mooring poles and an algae band at the waterline; side and back walls carry string courses and windows; y = 0 is the water line; styles ochre / rose / terracotta and gothic (pointed ogee windows, a central four-light polifora, quatrefoil balconies)",
    category: "buildings",
    tags: ["venice", "canal", "facade", "gondola", "palazzo", "italy", "waterfront", "town", "street"],
    variants: ["ochre", "rose", "terracotta", "gothic"],
    slots: { trim: "stone.marble", frame: "paint.white", shutter: "foliage.dark", roof: "ceramic.terracotta", base: "stone.light", pole: "paint.white", poleBand: "paint.secondary", cap: "metal.gold" },
    anchors: ["steps", "moor0", "moor1", "moor2", "door"],
    budget: "large",
    gallery: { rose: { variant: "rose", seed: 7 }, terracotta: { variant: "terracotta", seed: 23 }, gothic: { variant: "gothic", seed: 5 } },
    build(c) {
      const b = c.b;
      const v = CANAL[c.variant] ?? CANAL.ochre;
      const gothic = c.variant === "gothic";
      const BASE = 0.7, DD = 5;
      const trim = c.m("trim", v.trim);
      const frame = c.m("frame");
      const shut = c.m("shutter");
      const roofL = c.m("roof");
      const base = c.m("base");
      const widths = [3.2, 4, 3];
      const specs = widths.map((w, i) => {
        const floors = i === 1 ? c.rnd() < 0.6 ? 4 : 3 : c.rnd() < 0.3 ? 4 : 3;
        const fh = (i === 1 && gothic ? 3.15 : 2.75) + c.rnd() * 0.35;
        return { w, floors, h: floors * fh, cols: i === 1 ? 3 : 2, door: i === 1, roofH: 0.7 + c.rnd() * 0.8, chimney: c.rnd() < 0.55 ? "funnel" : "square" };
      });
      const lo = stoneBox(10.2, 0.4, DD, c.seed, 0.9);
      tint(lo, (_x, y) => y < 0 ? [0.36, 0.46, 0.33] : [0.5, 0.6, 0.46]);
      b.add(lo, base, { p: [0, 0.2, -DD / 2 + 0.04] });
      b.add(stoneBox(10.2, BASE - 0.4, DD, c.seed + 3, 0.9), base, { p: [0, 0.4 + (BASE - 0.4) / 2, -DD / 2 + 0.04] });
      b.add(cbox(10.26, 0.06, 0.12, 0.012), trim, { p: [0, BASE - 0.03, 0.06] });
      let x0 = -5.1;
      let xMid = 0;
      specs.forEach((s, i) => {
        const x = x0 + s.w / 2;
        x0 += s.w;
        const wallM = M(v.walls[i], "matte");
        const fh = s.h / s.floors;
        canalBay(b.at({ p: [x, BASE, 0] }), { w: s.w, h: s.h, floors: s.floors, look: wallM, trim, frame, shut: s.door || gothic ? void 0 : shut, cols: s.cols, door: s.door, gothic, polifora: gothic && s.door ? 1 : void 0 });
        const body = rboxN(s.w, s.h, DD - 0.25, 0.03, 1, 4, 2);
        tint(body, (_x, y) => y < -s.h / 2 + 0.6 ? 0.78 : 1);
        b.add(body, wallM, { p: [x, BASE + s.h / 2, -0.25 - (DD - 0.25) / 2] });
        roof(b.at({ p: [x, BASE + s.h, -DD / 2] }), { type: "gable", w: s.w, d: DD, h: s.roofH, look: roofL, trim: wallM, overhang: 0.3 });
        const bk = b.at({ p: [x, BASE, -DD], r: [0, PI, 0] });
        for (let f = 1; f < s.floors; f++) bk.add(cbox(s.w + 0.02, 0.07, 0.06, 0.01), trim, { p: [0, f * fh, 0.02] });
        bk.add(cbox(s.w + 0.06, 0.12, 0.12, 0.012), trim, { p: [0, s.h - 0.06, 0.04] });
        for (let f = 0; f < s.floors; f++) for (const e of [-1, 1]) plainWindow(bk.at({ p: [e * s.w * 0.24, f * fh + fh * 0.3, 0] }), 0.62, Math.min(1.3, fh * 0.45), trim, gothic ? void 0 : shut);
        for (const sx of [-1, 1]) {
          const j = i + sx;
          if (j < 0 || j > 2) continue;
          const nbTop = specs[j].h + specs[j].roofH;
          const sd = b.at({ p: [x + sx * (s.w / 2), BASE, -DD / 2 - 0.12], r: [0, sx * PI / 2, 0] });
          for (let f = 0; f < s.floors; f++) {
            if (f * fh + fh * 0.3 < nbTop + 0.15) continue;
            for (const zz of [-1, 1]) plainWindow(sd.at({ p: [zz, f * fh + fh * 0.3, 0] }), 0.55, Math.min(1.2, fh * 0.42), trim, gothic ? void 0 : shut);
          }
        }
        if (i !== 1) {
          const sx = i === 0 ? -1 : 1;
          const sd = b.at({ p: [x + sx * (s.w / 2), BASE, -DD / 2 - 0.12], r: [0, sx * PI / 2, 0] });
          for (let f = 1; f < s.floors; f++) sd.add(cbox(DD - 0.2, 0.07, 0.06, 0.01), trim, { p: [0, f * fh, 0.02] });
          sd.add(cbox(DD - 0.1, 0.12, 0.12, 0.012), trim, { p: [0, s.h - 0.06, 0.04] });
          for (let f = 0; f < s.floors; f++) for (const zz of [-1, 1]) plainWindow(sd.at({ p: [zz, f * fh + fh * 0.3, 0] }), 0.55, Math.min(1.2, fh * 0.42), trim, gothic ? void 0 : shut);
        }
        if (s.door) {
          xMid = x;
          arch(b.at({ p: [x, BASE, 0.06] }), { w: 1, h: 2.7, depth: 0.12, thick: 0.16, look: trim, keystone: trim });
          const fan = new Shape();
          fan.absarc(0, 0, 0.49, 0, PI, false);
          fan.closePath();
          b.add(extrude(fan, 0.01, { bevel: 2e-3 }), "paint.dark", { p: [x, BASE + 2.2, 8e-3] });
          for (let k = 1; k < 4; k++) {
            const a = k / 4 * PI;
            b.add(rod([x, BASE + 2.2, 0.016], [x + Math.cos(a) * 0.47, BASE + 2.2 + Math.sin(a) * 0.47, 0.016], 0.01, 0.01, 5), frame);
          }
        }
        {
          const cxp = x + s.w * 0.22 * (i === 0 ? -1 : 1);
          const y0 = BASE + s.h;
          const zc = -1.4;
          if (s.chimney === "funnel") {
            b.add(rbox(0.36, s.roofH + 0.9, 0.36, 0.02), wallM, { p: [cxp, y0 + (s.roofH + 0.9) / 2, zc] });
            b.add(lathe([[0, 0], [0.12, 0], [0.2, 0.05], [0.42, 0.55], [0.45, 0.62], [0.3, 0.66], [0, 0.66]], 14, 40), roofL, { p: [cxp, y0 + s.roofH + 0.9, zc] });
          } else {
            const ch = s.roofH + 0.75;
            b.add(rbox(0.5, ch, 0.42, 0.02), wallM, { p: [cxp, y0 + ch / 2, zc] });
            b.add(cbox(0.62, 0.08, 0.54, 0.012), trim, { p: [cxp, y0 + ch + 0.04, zc] });
            for (const e of [-1, 1]) b.add(cyl(0.07, 0.28, 10, 0.06), roofL, { p: [cxp + e * 0.12, y0 + ch + 0.08, zc] });
          }
        }
        if (v.balc.includes(i)) {
          const yb = BASE + fh * 1.22 - 0.045;
          const bw = s.door && gothic ? 3 : s.w * 0.8;
          b.add(rbox(bw, 0.14, 0.75, 0.02), trim, { p: [x, yb - 0.07, 0.375] });
          if (gothic) {
            quatrefoilRail(b.at({ p: [x, yb, 0.7] }), bw - 0.08, 0.9, trim);
            for (const sd of [-1, 1]) quatrefoilRail(b.at({ p: [x + sd * (bw / 2 - 0.06), yb, 0.36], r: [0, PI / 2, 0] }), 0.6, 0.9, trim);
          } else {
            lightRail(b.at({ p: [x, yb, 0.7] }), bw - 0.08, 0.95, trim);
            for (const sd of [-1, 1]) lightRail(b.at({ p: [x + sd * (bw / 2 - 0.04), yb, 0.36], r: [0, PI / 2, 0] }), 0.62, 0.95, trim);
          }
          for (const k of [-1, 0, 1]) b.add(cbox(0.14, 0.3, 0.55, 0.02), trim, { p: [x + k * bw * 0.4, yb - 0.29, 0.28] });
        }
      });
      stairs(b.at({ p: [xMid, 0, 1.25] }), { w: 1.5, steps: 4, rise: BASE / 4, run: 0.31, look: base });
      b.add(tint(cbox(1.52, 0.12, 0.33, 0.01), () => [0.45, 0.55, 0.42]), base, { p: [xMid, 0.06, 1.095] });
      for (const s of [-1, 1]) stairCheek(b.at({ p: [xMid, 0, 1.25] }), s * 0.82, 1.24, BASE, trim);
      b.mark("steps", [xMid, BASE / 4, 1.1]);
      const poles = [[xMid - 1.15, 1.8], [xMid + 1.15, 1.8], [-3.5, 1.3]];
      poles.forEach(([px, pz], i) => {
        const h = 3 + i * 0.25;
        bandedPole(b.at({ p: [px, 0, pz] }), 0.1, h, 9, c.m("pole"), c.m("poleBand"), 8);
        b.add(lathe([[0, 0], [0.13, 0], [0.13, 0.05], [0.06, 0.22], [0, 0.3]], 12, 40), c.m("cap"), { p: [px, h, pz] });
        b.mark(`moor${i}`, [px, 1, pz + 0.1]);
      });
    }
  },
  shopFront: {
    desc: "Shop front building, 4.8 x 7 x 4.1 m: glazed teal shopfront with a glass door, stall risers, window displays with goods, interior with shelves and pendant lights, wide fascia sign, striped scalloped awning, brick upper storey with three windows (trim sills and lintels), parapet with coping, roof hatch and vent, back door and windows. State open (false/true): door swung 70 deg, warm lit interior and an OPEN plate (else CLOSED); state door 0..1 swings the door on its own",
    category: "buildings",
    tags: ["shop", "store", "storefront", "kiosk", "boutique", "bakery", "cafe", "street", "town", "retail"],
    slots: { wall: "stone.brick", trim: "paint.secondary", frame: "paint.white", awning: "fabric.primary", stripe: "fabric.light", sign: "paint.white", floor: "wood.mid", coping: "stone.light", planter: "wood.mid" },
    anchors: ["label", "sign", "window", "door", "handle", "shelf0", "shelf1", "backDoor"],
    params: { sign: 'sign text (default "GENERAL STORE")' },
    budget: "large",
    states: {
      door: hingeState("shop door open 0..1 (swings inwards)", [["door", 1.4]]),
      open: {
        desc: "shop open: door swung 70 deg, warm lit interior, OPEN plate (false: closed, dim, CLOSED plate)",
        default: false,
        apply: (obj, v) => {
          const on = !!v;
          const d = obj.getObjectByName("door");
          if (d) d.rotation.y = on ? 1.22 : 0;
          for (const [n, vis] of [["interiorLit", on], ["interiorDim", !on], ["openSign", on], ["closedSign", !on]]) {
            const o = obj.getObjectByName(n);
            if (o) o.visible = vis;
          }
        }
      }
    },
    gallery: { open: { state: { open: true }, params: { sign: "BAKERY" }, theme: "cozyWood" } },
    build(c) {
      const b = c.b;
      const W = 4.6, D = 4, GH = 3.45, UH = 2.9, H = GH + UH, PH = 0.55;
      const trim = c.m("trim");
      const wall = c.m("wall");
      const frameW = c.m("frame");
      const coping = c.m("coping");
      const win = (f, w, h) => {
        f.add(cbox(w - 0.04, h - 0.04, 0.02, 5e-3), "paint.dark", { p: [0, h / 2, 0.01] });
        f.add(cbox(w - 0.1, h - 0.1, 6e-3, 2e-3), "glass.tinted", { p: [0, h / 2, 0.024] });
        for (const s of [-1, 1]) f.add(cbox(0.06, h, 0.05, 8e-3), frameW, { p: [s * (w / 2 - 0.03), h / 2, 0.025] });
        for (const y of [0.03, h - 0.03]) f.add(cbox(w - 0.1, 0.06, 0.05, 8e-3), frameW, { p: [0, y, 0.025] });
        f.add(cbox(0.035, h - 0.1, 0.035, 6e-3), frameW, { p: [0, h / 2, 0.03] });
        f.add(cbox(w - 0.1, 0.035, 0.035, 6e-3), frameW, { p: [0, h * 0.62, 0.03] });
        f.add(cbox(w + 0.16, 0.06, 0.12, 0.012), trim, { p: [0, -0.03, 0.06] });
        f.add(cbox(w + 0.16, 0.12, 0.06, 0.012), trim, { p: [0, h + 0.06, 0.03] });
      };
      const skin = (f, x0, x1, y0, y1, holes, seed) => {
        const keep = (xa, ya, xb, yb) => !holes.some(([hx0, hy0, hx1, hy1]) => xb > hx0 && xa < hx1 && yb > hy0 && ya < hy1);
        f.add(brickSkin(x0, x1, y0, y1, 4e-3, 1, 0.3, 0.1, 0.02, keep, seed, 0.3), wall);
      };
      const winHole = (x, y, w, h) => [x - w / 2 - 0.09, y - 0.07, x + w / 2 + 0.09, y + h + 0.13];
      const mortar = "stone.light";
      for (const s of [-1, 1]) {
        b.add(cbox(0.25, H + PH, D - 0.25, 0.01), mortar, { p: [s * (W / 2 - 0.125), (H + PH) / 2, -0.25 - (D - 0.25) / 2] });
        const sf = b.at({ p: [s * W / 2, 0, 0], r: [0, s * PI / 2, 0] });
        const xs = s > 0 ? [0.25, D] : [-D, -0.25];
        const wx = s * 2.1;
        win(sf.at({ p: [wx, GH + 0.75, 0] }), 0.8, 1.35);
        skin(sf, xs[0] + 0.02, xs[1] - 0.02, 0, H + PH, [winHole(wx, GH + 0.75, 0.8, 1.35)], 3 + s);
      }
      b.add(cbox(W - 0.5, H + PH, 0.25, 0.01), mortar, { p: [0, (H + PH) / 2, -D + 0.125] });
      b.add(rbox(W - 0.5, 0.03, D - 0.4, 8e-3), c.m("floor"), { p: [0, 0.015, -D / 2 + 0.05] });
      b.add(rbox(W - 0.5, 0.2, D - 0.3, 0.01), "paint.white", { p: [0, GH - 0.4, -D / 2 + 0.05] });
      b.add(cbox(W, UH + PH, 0.25, 0.01), mortar, { p: [0, GH + (UH + PH) / 2, -0.125] });
      b.add(rbox(W + 0.04, 0.1, 0.08, 0.015), trim, { p: [0, GH + 0.05, 0.02] });
      b.add(rbox(W + 0.12, 0.16, 0.16, 0.02), trim, { p: [0, H - 0.08, 0.05] });
      for (const x of [-1.45, 0, 1.45]) win(b.at({ p: [x, GH + 0.75, 0] }), 0.8, 1.35);
      skin(b, -W / 2 + 0.01, W / 2 - 0.01, GH + 0.1, H + PH, [...[-1.45, 0, 1.45].map((x) => winHole(x, GH + 0.75, 0.8, 1.35)), [-W, H - 0.17, W, H + 0.01]], 11);
      b.add(rbox(W + 0.1, 0.07, 0.35, 0.015), coping, { p: [0, H + PH + 0.035, -0.125] });
      b.add(rbox(W + 0.1, 0.07, 0.35, 0.015), coping, { p: [0, H + PH + 0.035, -D + 0.125] });
      for (const s of [-1, 1]) b.add(rbox(0.35, 0.07, D - 0.5, 0.015), coping, { p: [s * (W / 2 - 0.125), H + PH + 0.035, -D / 2] });
      b.add(rbox(W - 0.5, 0.06, D - 0.5, 0.01), "plastic.grey", { p: [0, H + 0.03, -D / 2] });
      b.add(rbox(0.8, 0.28, 0.8, 0.02), "paint.dark", { p: [0.9, H + 0.2, -2.6] });
      b.add(rbox(0.88, 0.05, 0.88, 0.015), "metal.brushed", { p: [0.9, H + 0.365, -2.6] });
      b.add(rbox(0.08, 0.03, 0.04, 8e-3), "metal.dark", { p: [0.9, H + 0.4, -2.17] });
      b.add(cyl(0.11, 0.55, 14), "metal.steel", { p: [-1.2, H + 0.06, -1.4] });
      b.add(lathe([[0, 0], [0.24, 0], [0.24, 0.03], [0.05, 0.14], [0, 0.15]], 14, 40), "metal.steel", { p: [-1.2, H + 0.66, -1.4] });
      for (let k = 0; k < 3; k++) b.add(rod([-1.2, H + 0.6, -1.4], [-1.2 + 0.2 * Math.cos(k * TAU / 3), H + 0.67, -1.4 + 0.2 * Math.sin(k * TAU / 3)], 6e-3, 6e-3, 4), "metal.steel");
      b.add(cbox(0.9, 0.2, 1.2, 0.01), "metal.dark", { p: [-0.6, H + 0.16, -2.9] });
      b.add(cbox(0.8, 0.03, 1.1, 6e-3), "glass.tinted", { p: [-0.6, H + 0.27, -2.9] });
      const bk = b.at({ p: [0, 0, -D], r: [0, PI, 0] });
      bk.add(rbox(1.06, 2.22, 0.06, 0.012), trim, { p: [1, 1.11, 0.01] });
      bk.add(rbox(0.9, 2.1, 0.05, 0.01), "wood.dark", { p: [1, 1.06, 0.035] });
      for (const y of [0.55, 1.5]) bk.add(rbox(0.66, 0.7, 0.012, 4e-3), "wood.mid", { p: [1, y, 0.064] });
      bk.add(sphere(0.03, 10, 6), "metal.brass", { p: [1.35, 1, 0.08] });
      bk.add(rbox(1.2, 0.12, 0.35, 0.015), coping, { p: [1, 0.06, 0.17] });
      bk.mark("backDoor", [1, 0, 0.1]);
      win(bk.at({ p: [-1, 1, 0] }), 0.9, 1.1);
      for (const x of [-1.2, 1.2]) win(bk.at({ p: [x, GH + 0.75, 0] }), 0.8, 1.35);
      skin(bk, -W / 2 + 0.26, W / 2 - 0.26, 0, H + PH, [[0.4, -1, 1.6, 2.3], winHole(-1, 1, 0.9, 1.1), ...[-1.2, 1.2].map((x) => winHole(x, GH + 0.75, 0.8, 1.35))], 17);
      for (const s of [-1, 1]) {
        b.add(rbox(0.32, GH - 0.5, 0.34, 0.02), trim, { p: [s * (W / 2 - 0.14), (GH - 0.5) / 2, -0.12] });
        b.add(rbox(0.4, 0.12, 0.4, 0.02), trim, { p: [s * (W / 2 - 0.14), GH - 0.56, -0.11] });
      }
      b.add(rbox(W + 0.06, 0.54, 0.16, 0.02), trim, { p: [0, GH - 0.26, -0.02] });
      labelPlate(b.at({ p: [0, GH - 0.26, 0.085] }), { w: 3.7, h: 0.46, text: c.param("sign", "GENERAL STORE"), bg: c.overridden("sign") ? c.slot("sign") : 16314846, fg: 1907223, plate: "metal.brass", t: 0.025, border: true });
      b.mark("sign", [0, GH - 0.26, 0.09]);
      for (const s of [-1, 1]) {
        const x = s * 1.275;
        panelInset(b.at({ p: [x, 0, -0.15] }), { w: 1.45, h: 0.6, t: 0.08, look: trim, style: "raised", face: false });
        b.add(rbox(1.5, 0.07, 0.22, 0.01), trim, { p: [x, 0.635, -0.13] });
        b.add(rbox(1.45, 0.08, 0.14, 0.01), trim, { p: [x, GH - 0.54, -0.15] });
        b.add(rbox(1.4, 0.05, 0.08, 8e-3), trim, { p: [x, 2.4, -0.15] });
        b.add(rbox(0.08, GH - 0.5, 0.14, 0.01), trim, { p: [s * 0.55, (GH - 0.5) / 2, -0.15] });
        b.add(rbox(1.4, GH - 1.2, 0.012, 4e-3), "glass.clear", { p: [x, 0.67 + (GH - 1.2) / 2, -0.15] });
        b.add(rbox(1.36, 0.62, 0.6, 0.01), "wood.light", { p: [x, 0.31, -0.52] });
        const goods = ["paint.primary", "paint.accent", "paper.kraft", "paint.secondary"];
        for (let k = 0; k < 4; k++) {
          const gw = 0.18 + c.rnd() * 0.12, gh = 0.15 + c.rnd() * 0.3;
          b.add(rbox(gw, gh, 0.2, 0.012), goods[(k + (s > 0 ? 2 : 0)) % 4], { p: [x - 0.48 + k * 0.32, 0.62 + gh / 2, -0.5 - k % 2 * 0.12] });
        }
        b.add(lathe([[0, 0], [0.08, 0], [0.11, 0.12], [0.06, 0.28], [0.05, 0.34], [0, 0.34]], 14, 40), "ceramic.glaze", { p: [x + 0.55, 0.62, -0.68] });
        b.add(rod([x, GH - 0.5, -0.9], [x, GH - 0.95, -0.9], 5e-3, 5e-3, 5), "metal.dark");
        b.add(lathe([[0.02, 0], [0.16, -0.12], [0.17, -0.14], [0, -0.14]], 14, 40), "metal.dark", { p: [x, GH - 0.95, -0.9] });
      }
      const lit = b.part("interiorLit");
      const dim = b.part("interiorDim");
      for (const s of [-1, 1]) {
        lit.add(sphere(0.06, 10, 8), "glow.warm", { p: [s * 1.275, GH - 1.06, -0.9] });
        dim.add(sphere(0.06, 10, 8), "ceramic.white", { p: [s * 1.275, GH - 1.06, -0.9] });
      }
      for (const z of [-1.6, -2.9]) lit.add(rbox(1.6, 0.03, 0.34, 8e-3), M(16769712, "glow"), { p: [0, GH - 0.515, z] });
      lit.add(rbox(W - 0.6, 0.7, 0.01, 3e-3), M(16764810, "lit"), { p: [0, 2.58, -D + 0.262] });
      dim.add(rbox(W - 0.6, 0.7, 0.01, 3e-3), "paint.white", { p: [0, 2.58, -D + 0.262] });
      b.mark("window", [-1.275, 0.62, -0.5]);
      b.mark("shelf0", [-1.275, 0.62, -0.5]);
      b.mark("shelf1", [1.275, 0.62, -0.5]);
      for (const [n, text, bg, fg] of [["openSign", "OPEN", 16774364, 12591132], ["closedSign", "CLOSED", 2763312, 15921126]]) {
        const sp = b.part(n, { p: [-1.05, 2.05, -0.2] });
        labelPlate(sp, { w: 0.56, h: 0.22, text, bg, fg, plate: "paint.primary", t: 0.012, border: true, name: `${n}Label` });
        for (const x of [-0.22, 0.22]) sp.add(rod([x, 0.11, -6e-3], [x, 0.33, -6e-3], 3e-3, 3e-3, 4), "metal.dark");
      }
      b.add(rbox(1, 0.05, 0.08, 8e-3), trim, { p: [0, 2.4, -0.15] });
      b.add(rbox(0.96, 0.5, 0.012, 4e-3), "glass.clear", { p: [0, 2.675, -0.15] });
      b.add(rbox(W - 0.9, 2.2, 0.35, 0.012), "wood.dark", { p: [0, 1.1, -D + 0.45] });
      for (let r = 0; r < 4; r++) {
        b.add(rbox(W - 1, 0.03, 0.3, 6e-3), "wood.light", { p: [0, 0.35 + r * 0.5, -D + 0.47] });
        for (let k = 0; k < 7; k++) b.add(cbox(0.2, 0.22, 0.18, 0.02), ["paint.primary", "paint.accent", "paint.secondary", "paper.kraft"][(k + r) % 4], { p: [-1.6 + k * 0.53, 0.37 + r * 0.5 + 0.11, -D + 0.5] });
      }
      b.add(rbox(1.5, 0.95, 0.55, 0.012), "wood.dark", { p: [1, 0.475, -2.3] });
      b.add(rbox(1.6, 0.05, 0.65, 0.012), "wood.light", { p: [1, 0.975, -2.3] });
      b.add(rbox(0.36, 0.14, 0.3, 0.02), "plastic.dark", { p: [1.3, 1.07, -2.3] });
      b.add(rbox(0.3, 0.16, 0.03, 6e-3), "plastic.grey", { p: [1.3, 1.22, -2.4], r: [-0.3, 0, 0] });
      b.add(lathe([[0, 0], [0.16, 0], [0.18, 0.14], [0, 0.14]], 10, 40), "straw", { p: [0.6, 1, -2.3] });
      for (let k = 0; k < 3; k++) b.add(sphere(0.06, 8, 6), "food.apple", { p: [0.56 + k * 0.05, 1.15, -2.3 + k % 2 * 0.05] });
      const dr = b.part("door", { p: [-0.48, 0.01, -0.15] });
      for (const x of [0.05, 0.91]) dr.add(rbox(0.1, 2.37, 0.05, 0.01), trim, { p: [x, 1.185, 0] });
      dr.add(rbox(0.96, 0.12, 0.05, 0.01), trim, { p: [0.48, 2.31, 0] });
      dr.add(rbox(0.96, 0.3, 0.05, 0.01), trim, { p: [0.48, 0.15, 0] });
      dr.add(rbox(0.78, 1.9, 0.01, 3e-3), "glass.clear", { p: [0.48, 1.25, 0] });
      dr.add(rod([0.2, 1.05, 0.065], [0.8, 1.05, 0.065], 0.014, 0.014, 8), "metal.brass");
      for (const x of [0.22, 0.78]) dr.add(rod([x, 1.05, 0.02], [x, 1.05, 0.065], 0.01, 0.01, 6), "metal.brass");
      dr.mark("handle", [0.75, 1.05, 0.07]);
      b.add(rbox(1.1, 0.04, 0.4, 0.01), "stone.light", { p: [0, 0.02, -0.02] });
      const run = 1.25, drop = 0.5;
      const len = Math.hypot(run, drop);
      const tilt = -(PI / 2 - Math.atan2(drop, run));
      cloth(b.at({ p: [0, GH - 0.55, 0.07], r: [tilt, 0, 0] }), { w: W - 0.3, h: len, look: c.m("awning"), look2: c.m("stripe"), stripes: 9, billow: -0.04, res: [36, 6] });
      cloth(b.at({ p: [0, GH - 0.55 - drop, 0.07 + run] }), { w: W - 0.3, h: 0.28, look: c.m("awning"), look2: c.m("stripe"), stripes: 9, scallops: 9, scallopDepth: 0.08, res: [54, 4] });
      b.add(rod([-(W - 0.3) / 2, GH - 1.06, 1.31], [(W - 0.3) / 2, GH - 1.06, 1.31], 0.026, 0.026, 8), "metal.dark");
      for (const s of [-1, 1]) {
        b.add(rod([s * (W / 2 - 0.2), GH - 1.73, 0.06], [s * (W / 2 - 0.2), GH - 1.07, 1.28], 0.024, 0.024, 8), "metal.dark");
        b.add(rbox(0.08, 0.16, 0.04, 0.01), "metal.dark", { p: [s * (W / 2 - 0.2), GH - 1.73, 0.04] });
        const ch = new Shape();
        ch.moveTo(-0.08, GH - 0.56);
        ch.lineTo(-(0.07 + run), GH - 0.56 - drop);
        ch.lineTo(-0.08, GH - 0.56 - drop);
        ch.closePath();
        b.add(extrude(ch, 0.012, { bevel: 2e-3 }).rotateY(PI / 2), c.m("awning"), { p: [s * ((W - 0.3) / 2 - 0.01), 0, 0] });
      }
      const pl = c.m("planter");
      for (const s of [-1, 1]) {
        const g = tint(rboxN(0.4, 0.42, 0.4, 0.015, 1, 5, 1), (_x, y) => Math.sin(y * 75) > 0.85 ? 0.72 : 1);
        b.add(g, pl, { p: [s * 0.8, 0.21, 0.36] });
        b.add(rbox(0.46, 0.045, 0.46, 0.012), "wood.dark", { p: [s * 0.8, 0.43, 0.36] });
        b.add(rbox(0.36, 0.02, 0.36, 6e-3), "soil", { p: [s * 0.8, 0.425, 0.36] });
        foliage(b.at({ p: [s * 0.8, 0.68, 0.36] }), { type: "blob", r: 0.24, look: "foliage.dark", seed: 4 + s, anchor: false });
      }
    }
  },
  castle: {
    desc: "Castle pieces in ashlar stone: curtain wall segment (7.1 x 8.2 x 3.8 m) on a battered plinth with two corbelled corner bartizans (cone roofs), front battlement, breast-high rear parapet, flagstone wall-walk, arrow slits, two torches and a banner; round tower with a cone-roofed turret; square keep tower; gatehouse with an iron portcullis (state gate); or a physics wall of loose blocks (parts block0..N, merlons and walk slabs on top). Merlons are parts merlonN, hidden as health drops (state health), leaving broken stumps (stumpN) and fallen stones (fallN); rubble and chipped cracks appear",
    category: "buildings",
    tags: ["castle", "wall", "tower", "gate", "medieval", "fort", "siege", "archery", "battlement", "keep", "catapult"],
    variants: ["wall", "roundTower", "squareTower", "gatehouse", "blocks"],
    slots: { stone: "stone.light", cap: "stone.dark", wood: "wood.dark", iron: "metal.iron", banner: "fabric.primary", trim: "fabric.accent", roof: "ceramic.glaze" },
    anchors: ["walkway", "standOn", "crenel0"],
    budget: "large",
    states: {
      health: {
        desc: "wall health 0..1: merlons drop out, rubble below 0.8, cracks below 0.5",
        default: 1,
        range: [0, 1],
        apply: (obj, v) => {
          const h = Math.max(0, Math.min(1, Number(v)));
          const ms = [];
          obj.traverse((o) => {
            if (/^merlon\d+$/.test(o.name)) ms.push(o);
          });
          const order = ms.map((m, i) => [hsh(Number(m.name.slice(6)), 5, 2), i]).sort((a, b) => a[0] - b[0]);
          const lost = Math.round((1 - h) * ms.length * 0.85);
          order.forEach(([, i], k) => {
            ms[i].visible = k >= lost;
            const id = ms[i].name.slice(6);
            for (const pre of ["stump", "fall"]) {
              const o = obj.getObjectByName(pre + id);
              if (o) o.visible = k < lost;
            }
          });
          const r = obj.getObjectByName("rubble");
          if (r) r.visible = h < 0.8;
          const cr = obj.getObjectByName("cracks");
          if (cr) cr.visible = h < 0.5;
        }
      },
      gate: {
        desc: 'gatehouse portcullis raised 0..1 (part "gate")',
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          var _a;
          const g = obj.getObjectByName("gate");
          if (g) g.position.y = ((_a = g.userData).y0 ?? (_a.y0 = g.position.y)) + 3.2 * Number(v);
        }
      }
    },
    gallery: {
      roundTower: { variant: "roundTower" },
      squareTower: { variant: "squareTower" },
      gatehouse: { variant: "gatehouse" },
      gateOpen: { variant: "gatehouse", state: { gate: 1 }, theme: "medieval" },
      blocks: { variant: "blocks" },
      damaged: { variant: "wall", state: { health: 0.3 } }
    },
    build(c) {
      const b = c.b;
      const st = c.m("stone");
      const cap = c.m("cap");
      const wood = c.m("wood");
      const iron = c.m("iron");
      const idx = { n: 0 };
      const cr = { n: 0 };
      const flat = (zf, zw, rx, spread, cracks, xr, ymin) => ({ foot: () => zf, rx, spread, face: () => zw, n: () => [0, 0, 1], cracks, xr, ymin });
      const wallXs = [];
      let dmg = flat(1.3, 1.1, [-1, 1], 0.8, [[-1.35, 3.5], [1.1, 3.6]], [-2.6, 2.6], 1.15);
      const slit = (f, x, y, z, a = 0) => {
        const g = f.at({ p: [x, y, z], r: [0, a, 0] });
        g.add(rbox(0.34, 1.1, 0.04, 0.01), cap, { p: [0, 0, 5e-3] });
        g.add(rbox(0.11, 0.85, 0.012, 4e-3), "paint.dark", { p: [0, 0, 0.03] });
      };
      const banner = (f, w, h) => {
        f.add(rod([-w / 2 - 0.1, 0, 0], [w / 2 + 0.1, 0, 0], 0.02, 0.02, 8), iron);
        cloth(f.at({ p: [0, -0.02, 0.01] }), { w, h, look: c.m("banner"), look2: c.m("trim"), stripes: 3, scallops: 2, scallopDepth: w * 0.3, wave: 0.015, res: [12, 10] });
      };
      const arched = (f, w, h, back = 0) => {
        arch(f.at({ p: [0, 0, 0] }), { w, h, depth: 0.5, thick: 0.25, look: cap, keystone: st });
        if (back > 0.2) f.add(stoneBox(w + 0.5, h + 0.25, back - 0.15, c.seed + 60, 0.3), st, { p: [0, (h + 0.25) / 2, -(back + 0.15) / 2] });
        const leaf = extrude(archShape(w, h), 0.08, { bevel: 0.01, curveSegs: 12 });
        f.add(tint(leaf, (x) => Math.sin(x * TAU / 0.16) > 0.85 ? 0.8 : 1), wood, { p: [0, 0, -0.05] });
        for (const y of [0.45, h - w / 2 - 0.2]) f.add(rbox(w - 0.04, 0.07, 0.02, 6e-3), iron, { p: [0, y, 0] });
        f.add(torus(0.07, 0.012, 6, 14), iron, { p: [w * 0.25, h * 0.45, 0.01] });
      };
      if (c.variant === "roundTower") {
        const R = 2.5, H = 9;
        b.add(stoneLathe([[R + 0.3, 0], [R, 1.4]], c.seed), st);
        b.add(stoneLathe([[R, 1.4], [R, H], [0, H]], c.seed + 1), st);
        b.add(lathe([[R - 0.05, H - 0.6], [R + 0.35, H - 0.1], [R + 0.35, H]], 28, 40), cap);
        b.add(stoneLathe([[R + 0.35, H], [R + 0.35, H + 0.9], [R - 0.1, H + 0.9], [R - 0.1, H]], c.seed + 2), st);
        const n = 12;
        for (let i = 0; i < n; i++) {
          const a = i / n * TAU;
          const id = idx.n++;
          const m = b.part(`merlon${id}`, { p: [Math.sin(a) * (R + 0.125), H + 0.9, Math.cos(a) * (R + 0.125)], r: [0, a, 0] });
          m.add(stoneBox(0.75, 0.8, 0.45, c.seed + i, 0.24), st, { p: [0, 0.4, 0] });
          m.add(rbox(0.81, 0.07, 0.51, 0.015), cap, { p: [0, 0.835, 0] });
          brokenStump(b.part(`stump${id}`, { p: [Math.sin(a) * (R + 0.125), H + 0.9, Math.cos(a) * (R + 0.125)], r: [0, a, 0] }), 0.75, 0.8, 0.45, st, c.seed + i * 5);
          const a2 = a + PI / n;
          b.mark(`crenel${cr.n++}`, [Math.sin(a2) * (R + 0.35), H + 0.9, Math.cos(a2) * (R + 0.35)], [0, a2, 0]);
        }
        b.add(stoneLathe([[0.95, H], [0.95, H + 2.4], [0, H + 2.4]], c.seed + 3, 16), st);
        b.add(lathe([[0, H + 2.35], [1.25, H + 2.35], [1.25, H + 2.45], [0, H + 4.7]], 20, 40), c.m("roof"));
        b.add(rod([0, H + 4.6, 0], [0, H + 5.8, 0], 0.025, 0.025, 6), iron);
        cloth(b.at({ p: [0.02, H + 5.75, 0] }), { w: 0.9, h: 0.55, look: c.m("banner"), look2: c.m("trim"), stripes: 2, bands: true, pin: "left", wave: 0.05, res: [10, 6] });
        b.add(extrude(archShape(0.6, 1.4), 0.06, { bevel: 8e-3 }), wood, { p: [0, H, 0.93] });
        arched(b.at({ p: [0, 0, R + 0.22] }), 1.2, 2.3, 0.5);
        b.mark("door", [0, 0, R + 0.3]);
        for (const [a, y] of [[0.9, 3.6], [-0.9, 3.6], [0, 6.2], [2.3, 5], [-2.3, 5], [PI, 3.6]]) slit(b, Math.sin(a) * R, y, Math.cos(a) * R, a);
        b.mark("walkway", [0, H, R * 0.62]);
        b.mark("standOn", [0, H, R * 0.62]);
        dmg = {
          foot: (x) => Math.sqrt(Math.max(0, (R + 0.27) ** 2 - x * x)),
          rx: [-1.6, 1.6],
          spread: 0.6,
          face: (x) => Math.sqrt(Math.max(0, R * R - x * x)),
          n: (x) => [x / R, 0, Math.sqrt(Math.max(0, R * R - x * x)) / R],
          cracks: [[-1.05, 4.3], [1, 4.5]],
          xr: [-1.7, 1.7],
          ymin: 1.5
        };
      } else if (c.variant === "squareTower" || c.variant === "gatehouse") {
        const tower = (x, S, H, sd) => {
          const f = b.at({ p: [x, 0, 0] });
          f.add(stoneBox(S + 0.4, 1.3, S + 0.4, sd), st, { p: [0, 0.65, 0] });
          f.add(stoneBox(S, H - 1.3, S, sd + 1, 0.38), st, { p: [0, 1.3 + (H - 1.3) / 2, 0] });
          f.add(rbox(S + 0.5, 0.1, S + 0.5, 0.03), cap, { p: [0, 1.3, 0] });
          f.add(rbox(S + 0.6, 0.35, S + 0.6, 0.04), cap, { p: [0, H - 0.2, 0] });
          const O = S + 0.6, pt = 0.45;
          for (const s of [-1, 1]) {
            f.add(stoneBox(O, 0.9, pt, sd + 2 + s), st, { p: [0, H + 0.45, s * (O / 2 - pt / 2)] });
            f.add(stoneBox(pt, 0.9, O - 2 * pt, sd + 4 + s), st, { p: [s * (O / 2 - pt / 2), H + 0.45, 0] });
          }
          for (const s of [-1, 1]) {
            battlement(f.at({ p: [0, H + 0.9, s * (O / 2 - pt / 2)], r: [0, s > 0 ? 0 : PI, 0] }), O, pt, st, cap, sd, idx, cr);
            battlement(f.at({ p: [s * (O / 2 - pt / 2), H + 0.9, 0], r: [0, s * PI / 2, 0] }), O - 2 * pt - 1.1, pt, st, cap, sd + 7, idx, cr);
          }
          return O;
        };
        if (c.variant === "squareTower") {
          const S = 4.6, H = 9;
          tower(0, S, H, c.seed);
          arched(b.at({ p: [0, 0, (S + 0.4) / 2 + 0.2] }), 1.2, 2.3, 0.45);
          b.mark("door", [0, 0, (S + 0.4) / 2 + 0.3]);
          windowFrame(b.at({ p: [0, 5.4, S / 2 + 0.05] }), { w: 0.6, h: 0.9, look: wood, arch: true, sill: cap });
          for (const s of [-1, 1]) {
            slit(b, s * 1.4, 3.8, S / 2);
            slit(b.at({ r: [0, s * PI / 2, 0] }), 0, 4.2, S / 2);
            slit(b.at({ r: [0, s * PI / 2, 0] }), 0, 7, S / 2);
          }
          banner(b.at({ p: [1.4, H - 0.4, S / 2 + 0.06] }), 0.9, 2.4);
          b.add(rod([0, H, 0], [0, H + 3.4, 0], 0.035, 0.03, 8), iron);
          cloth(b.at({ p: [0.03, H + 3.35, 0] }), { w: 1.2, h: 0.75, look: c.m("banner"), look2: c.m("trim"), stripes: 2, bands: true, pin: "left", wave: 0.06, res: [12, 6] });
          b.mark("walkway", [0, H, 0]);
          b.mark("standOn", [0, H, 0]);
          dmg = flat((S + 0.4) / 2, S / 2, [-1.6, 1.6], 0.6, [[-1.95, 4.6], [1.95, 3]], [-2.15, 2.15], 1.45);
        } else {
          const S = 3, TH = 8.2, X = 3, CH = 6.4;
          tower(-X, S, TH, c.seed);
          tower(X, S, TH, c.seed + 20);
          arch(b, { w: 2.2, h: 3.6, depth: S, thick: 0.4, look: st, keystone: cap });
          b.add(stoneBox(3, CH - 4, S, c.seed + 40), st, { p: [0, 4 + (CH - 4) / 2, 0] });
          b.add(stoneBox(3, 0.9, 0.45, c.seed + 41), st, { p: [0, CH + 0.45, S / 2 - 0.225] });
          battlement(b.at({ p: [0, CH + 0.9, S / 2 - 0.225] }), 3, 0.45, st, cap, c.seed + 42, idx, cr);
          b.add(stoneBox(3, 0.55, 0.3, c.seed + 43), st, { p: [0, CH + 0.275, -S / 2 + 0.15] });
          for (let k = 0; k < 5; k++) b.add(rbox(0.16, 0.35, 0.3, 0.02), cap, { p: [-1.2 + k * 0.6, CH - 0.35, S / 2 + 0.1] });
          b.add(rbox(3, 0.14, 0.32, 0.02), cap, { p: [0, CH - 0.12, S / 2 + 0.1] });
          const g = b.part("gate", { p: [0, 0, 0.9] });
          for (let k = 0; k < 7; k++) {
            const x = -0.96 + k * 0.32;
            g.add(cbox(0.1, 3.62, 0.1, 0.015), iron, { p: [x, 0.12 + 1.81, 0] });
            g.add(lathe([[0, 0], [0.05, 0.14], [0, 0.14]], 6, 30), iron, { p: [x, 0, 0] });
          }
          for (const y of [0.55, 1.3, 2.05, 2.8, 3.5]) g.add(cbox(2.2, 0.09, 0.08, 0.012), iron, { p: [0, y, 0.08] });
          for (const s of [-1, 1]) {
            const lf = b.at({ p: [s * 1.05, 0, -0.65], r: [0, -s * PI / 2, 0] });
            lf.add(tint(rboxN(1.08, 3, 0.09, 0.01, 6, 1, 1), (x) => Math.sin((x + 0.54) * TAU / 0.18) > 0.85 ? 0.78 : 1), wood, { p: [-s * 0.54, 1.5, 0] });
            for (const y of [0.5, 1.5, 2.5]) lf.add(cbox(1, 0.08, 0.03, 6e-3), iron, { p: [-s * 0.54, y, 0.06] });
          }
          for (const s of [-1, 1]) {
            slit(b, s * X, 4, S / 2);
            banner(b.at({ p: [s * X, TH - 0.4, S / 2 + 0.06] }), 0.9, 2.6);
          }
          b.add(rbox(3, 0.02, S, 0.01), "stone.dark", { p: [0, 0.01, 0] });
          b.mark("walkway", [0, CH, -0.4]);
          b.mark("standOn", [0, CH, -0.4]);
          dmg = flat((S + 0.4) / 2, S / 2, [-X, X], 0.9, [[-2.3, 3.4], [3.75, 3.4]], [-4.35, 4.35], 1.45);
        }
      } else if (c.variant === "blocks") {
        const L = 4.8, BW = 0.8, BH = 0.5, ROWS = 6, T = 1;
        let k = 0;
        for (let r = 0; r < ROWS; r++) {
          const widths = r % 2 ? [BW / 2, BW, BW, BW, BW, BW, BW / 2] : [BW, BW, BW, BW, BW, BW];
          let x = -L / 2;
          for (const w of widths) {
            const p = b.part(`block${k++}`, { p: [x + w / 2, r * BH + BH / 2, 0] });
            const f = 0.7 + 0.3 * c.rnd();
            const warm = (c.rnd() - 0.5) * 0.08;
            p.add(tint(rboxN(w - 2e-3, BH - 2e-3, T, 0.035, 2, 1, 2), () => [f * (1 + warm), f, f * (1 - warm)]), st);
            x += w;
          }
        }
        battlement(b.at({ p: [0, ROWS * BH, T / 4] }), L, T / 2, st, st, c.seed, idx, cr, 0.7, 0.5, 0.6, void 0, 0.02);
        for (let i = 0; i < 6; i++) {
          const p = b.part(`block${k++}`, { p: [-L / 2 + 0.4 + i * 0.8, ROWS * BH + 0.06, -T / 4] });
          const f = 0.75 + 0.2 * c.rnd();
          p.add(tint(rboxN(0.794, 0.12, T / 2 - 6e-3, 0.02, 2, 1, 1), () => f), st);
        }
        b.mark("walkway", [0, ROWS * BH + 0.12, -0.25]);
        b.mark("standOn", [0, ROWS * BH + 0.12, -0.25]);
        dmg = flat(T / 2, T / 2, [-1, 1], 0.8, [[-0.9, 2.6], [0.9, 2.6]], [-2.3, 2.3], 0.1);
      } else {
        const L = 6, H = 5, T = 2.2;
        const tal = new Shape();
        tal.moveTo(-(T / 2 + 0.35), 0);
        tal.lineTo(T / 2 + 0.35, 0);
        tal.lineTo(T / 2 + 0.03, 1);
        tal.lineTo(-(T / 2 + 0.03), 1);
        tal.closePath();
        const tg = blockShade(extrude(tal, L, { bevel: 0.01, bevelSegs: 1 }).rotateY(PI / 2), (x, y, z, ax, _ay, az) => [ax > az ? Math.floor(z / 0.5) + 313 : Math.floor(x / 0.45), Math.floor(y / 0.34)], c.seed + 5, 0.2);
        b.add(tg, st);
        b.add(rbox(L, 0.1, T + 0.14, 0.03), cap, { p: [0, 1, 0] });
        b.add(stoneBox(L, H - 1, T, c.seed + 1), st, { p: [0, 1 + (H - 1) / 2, 0] });
        b.add(stoneBox(L, 0.9, 0.45, c.seed + 2), st, { p: [0, H + 0.45, T / 2 - 0.225] });
        battlement(b.at({ p: [0, H + 0.9, T / 2 - 0.225] }), L - 1.3, 0.45, st, cap, c.seed, idx, cr, 0.7, 0.55, 0.8, wallXs);
        b.add(stoneBox(L, 1, 0.3, c.seed + 3), st, { p: [0, H + 0.5, -T / 2 + 0.15] });
        b.add(rbox(L, 0.07, 0.38, 0.02), cap, { p: [0, H + 1.035, -T / 2 + 0.15] });
        b.add(stoneBox(L, 0.08, T - 0.75, c.seed + 4, 0.55, 0.25), st, { p: [0, H + 0.04, -0.075] });
        for (const s of [-1, 1]) {
          const tw = b.at({ p: [s * (L / 2 - 0.05), 0, T / 2 - 0.05] });
          tw.add(stoneLathe([[0.12, H - 1.3], [0.26, H - 0.9], [0.46, H - 0.4], [0.46, H - 0.3]], c.seed + 30 + s, 16, 0.3), st);
          tw.add(stoneLathe([[0.46, H - 0.3], [0.46, H + 1.4], [0, H + 1.4]], c.seed + 32 + s, 16, 0.36), st);
          tw.add(lathe([[0, H + 1.36], [0.6, H + 1.36], [0.6, H + 1.44], [0, H + 2.6]], 16, 40), c.m("roof"));
          tw.add(rod([0, H + 2.55, 0], [0, H + 3, 0], 0.018, 0.018, 6), iron);
          tw.add(sphere(0.045, 8, 6), "metal.gold", { p: [0, H + 3.02, 0] });
          slit(tw, s * 0.24, H + 0.55, 0.4, s * 0.55);
        }
        for (const x of [-1.8, 1.8]) slit(b, x, 2.9, T / 2);
        banner(b.at({ p: [0, H + 0.82, T / 2 + 0.06] }), 1.2, 2.4);
        for (const s of [-1, 1]) {
          const x = s * 1.05, zf = T / 2;
          b.add(rbox(0.16, 0.42, 0.05, 0.01), iron, { p: [x, 3.1, zf + 0.025] });
          b.add(rod([x, 3, zf + 0.04], [x, 3.12, zf + 0.3], 0.018, 0.018, 6), iron);
          b.add(lathe([[0, 0], [0.05, 0], [0.09, 0.14], [0.08, 0.15], [0, 0.04]], 10, 40), iron, { p: [x, 3.08, zf + 0.32] });
          b.add(cyl(0.045, 0.5, 8, 0.055), wood, { p: [x, 3, zf + 0.32] });
          // v96: a flickering flame with a glow halo (was two emissive blobs: "the torch flame is a pale blob that does not glow")
          flame(b.at({ p: [x, 3.47, zf + 0.32] }), { size: 0.42, name: s < 0 ? "torchFlame0" : "torchFlame1" });
        }
        b.mark("walkway", [0, H + 0.08, -0.1]);
        b.mark("standOn", [0, H + 0.08, -0.1]);
        dmg = flat(1.45, 1.1, [-1, 1], 0.8, [[-1.35, 3.5], [1.1, 3.6]], [-2.6, 2.6], 1.15);
      }
      const rub = b.part("rubble");
      for (let i = 0; i < 10; i++) {
        const r = 0.14 + c.rnd() * 0.24;
        const x = dmg.rx[i % dmg.rx.length] + (c.rnd() - 0.5) * 2 * dmg.spread;
        rub.add(blob(r, { seed: c.seed + i, amp: 0.25, detail: 0 }), st, { p: [x, r * 0.55, dmg.foot(x) + r * 0.45] });
      }
      for (const [id, x] of wallXs) {
        const fl = b.part(`fall${id}`);
        for (let i = 0; i < 3; i++) {
          const r = 0.12 + hsh(id, i, 3) * 0.14;
          const xx = x + (hsh(id, i, 7) - 0.5) * 0.9;
          fl.add(blob(r, { seed: id * 3 + i, amp: 0.3, detail: 0 }), st, { p: [xx, r * 0.5, dmg.foot(xx) + 0.15 + r * 0.6 + i * 0.12] });
        }
        fl.add(stoneBox(0.5, 0.32, 0.4, id + 70, 0.24), st, { p: [x + 0.2, 0.16, dmg.foot(x) + 0.55], r: [0.1, 0.5 + id, 0.2] });
      }
      const ck = b.part("cracks");
      for (const [x0, y0] of dmg.cracks) {
        let x = x0, y = y0;
        for (let k = 0; k < 6 && y > dmg.ymin; k++) {
          const x1 = Math.min(dmg.xr[1], Math.max(dmg.xr[0], x + (c.rnd() - 0.5) * 0.5));
          const y1 = Math.max(dmg.ymin, y - 0.35 - c.rnd() * 0.2);
          const pa = [x, y, dmg.face(x)], pb = [x1, y1, dmg.face(x1)];
          const d = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]];
          const w = 0.045 * (1 - k * 0.12);
          const len = Math.hypot(d[0], d[1], d[2]) + w;
          ck.add(cbox(w * 1.6, 0.03, len, 4e-3), "paint.dark", { p: [(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2, (pa[2] + pb[2]) / 2], r: aim(d, dmg.n((x + x1) / 2)) });
          if (k % 2 === 0) {
            const nn = dmg.n(x);
            ck.add(tint(blob([0.13, 0.1, 0.035], { seed: k + Math.round(x0 * 10), amp: 0.35, detail: 0 }), () => 0.55), st, { p: [x + nn[0] * 0.012, y, pa[2] + nn[2] * 0.012], r: aim(nn) });
          }
          x = x1;
          y = y1;
        }
      }
    }
  },
  lighthouse: {
    desc: "Lighthouse, 6 x 15.3 x 6.3 m: octagonal stone plinth with steps, tapered red / white banded tower with windows, gallery deck with railing, glazed lamp room with a rotating lamp (part lampPivot, states lit and spin), domed red roof with vent and lightning rod, arched door",
    category: "buildings",
    tags: ["lighthouse", "coast", "harbour", "beacon", "sea", "keeper", "tower", "nautical"],
    slots: { tower: "paint.white", band: "paint.primary", base: "stone.light", metal: "paint.dark", glass: "glass.clear", door: "wood.dark" },
    anchors: ["lampPivot", "gallery", "door", "standOn"],
    budget: "large",
    states: {
      lit: {
        desc: "lamp on (glowing lens) or off",
        default: true,
        apply: (obj, v) => {
          const on = obj.getObjectByName("lens");
          const off = obj.getObjectByName("lensOff");
          if (on) on.visible = !!v;
          if (off) off.visible = !v;
        }
      },
      spin: {
        desc: 'lamp rotation 0..1 of a turn (animate: setAssetState(o, "spin", t % 1) or rotate lampPivot)',
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const p = obj.getObjectByName("lampPivot");
          if (p) p.rotation.y = Number(v) * TAU;
        }
      }
    },
    gallery: { off: { state: { lit: false, spin: 0.2 }, theme: "snow" } },
    build(c) {
      const b = c.b;
      const tower = c.m("tower");
      const band = c.m("band");
      const metal = c.m("metal");
      const base = c.m("base");
      const r = (y) => 2 - 0.065 * (y - 1);
      b.add(stoneLathe([[3, 0], [3, 0.85], [2.85, 1], [0, 1]], c.seed, 8, 0.3, PI / 8), base);
      for (let i = 0; i < 5; i++) {
        const y0 = 1 + i * 2;
        const pts = [];
        for (let k = 0; k <= 4; k++) pts.push([r(y0 + k * 0.5), y0 + k * 0.5]);
        b.add(lathe(pts, 32, 40), i % 2 ? band : tower);
      }
      b.add(lathe([[0, 10.85], [2.05, 10.85], [2.05, 11.1], [0, 11.1]], 32, 40), metal);
      for (let i = 0; i < 12; i++) {
        const a = i / 12 * TAU;
        b.add(rbox(0.1, 0.45, 0.5, 0.015), metal, { p: [Math.sin(a) * (r(10.6) + 0.22), 10.62, Math.cos(a) * (r(10.6) + 0.22)], r: [0, a, 0] });
      }
      for (let i = 0; i < 16; i++) {
        const a = i / 16 * TAU;
        b.add(rod([Math.sin(a) * 1.95, 11.1, Math.cos(a) * 1.95], [Math.sin(a) * 1.95, 12.05, Math.cos(a) * 1.95], 0.022, 0.022, 6), metal);
      }
      b.add(torus(1.95, 0.035, 6, 48).rotateX(PI / 2), metal, { p: [0, 12.05, 0] });
      b.add(torus(1.95, 0.018, 5, 48).rotateX(PI / 2), metal, { p: [0, 11.58, 0] });
      b.add(lathe([[1.22, 11.1], [1.22, 11.75], [1.12, 11.82], [0, 11.82]], 24, 40), tower);
      b.add(lathe([[1.1, 11.82], [1.1, 13.28]], 12, 0), c.m("glass"));
      for (let i = 0; i < 12; i++) {
        const a = i / 12 * TAU;
        b.add(rod([Math.sin(a) * 1.1, 11.82, Math.cos(a) * 1.1], [Math.sin(a) * 1.1, 13.28, Math.cos(a) * 1.1], 0.025, 0.025, 6), metal);
      }
      b.add(torus(1.1, 0.04, 6, 24).rotateX(PI / 2), metal, { p: [0, 13.28, 0] });
      const lp = b.part("lampPivot", { p: [0, 11.82, 0] });
      lp.add(cyl(0.16, 0.55, 12), "metal.brass");
      const lens = lathe([[0, 0], [0.3, 0.02], [0.4, 0.3], [0.3, 0.58], [0, 0.6]], 16, 40);
      lp.part("lens", { p: [0, 0.55, 0] }).add(lens, "glow.warm");
      lp.part("lensOff", { p: [0, 0.55, 0] }).add(tint(lens.clone(), (_x, y) => 0.75 + 0.5 * Math.abs(Math.sin(y * 18))), "glass.clear");
      for (const s of [-1, 1]) lp.add(torus(0.2, 0.025, 6, 16), "metal.brass", { p: [0, 0.85, s * 0.4] });
      for (const y of [0.62, 0.75, 0.95, 1.08]) lp.add(torus(0.33 + (y < 0.85 ? y - 0.55 : 1.15 - y) * 0.25, 0.012, 4, 24).rotateX(PI / 2), "metal.brass", { p: [0, y, 0] });
      lp.add(cyl(0.12, 0.04, 10), "metal.brass", { p: [0, 1.15, 0] });
      b.add(lathe([[0, 13.25], [1.42, 13.25], [1.42, 13.38], [1.1, 13.75], [0.55, 14.2], [0.15, 14.35], [0, 14.36]], 28, 40), band);
      b.add(sphere(0.18, 12, 8), metal, { p: [0, 14.48, 0] });
      b.add(rod([0, 14.6, 0], [0, 15.3, 0], 0.012, 0.012, 6), "metal.copper");
      arch(b.at({ p: [0, 1, r(1) - 0.1] }), { w: 0.9, h: 2, depth: 0.42, thick: 0.15, look: base, keystone: band });
      b.add(extrude(archShape(0.9, 2), 0.06, { bevel: 8e-3 }), c.m("door"), { p: [0, 1, r(1) - 0.02] });
      b.mark("door", [0, 1, r(1) + 0.12]);
      stairs(b.at({ p: [0, 0, 2.77 + 6 * 0.28] }), { w: 1.3, steps: 6, rise: 1 / 6, run: 0.28, look: base });
      for (const s of [-1, 1]) stairCheek(b.at({ p: [0, 0, 2.77 + 6 * 0.28] }), s * 0.72, 6 * 0.28 + 0.15, 1, "stone.dark");
      for (const [a, y] of [[0.35, 4.6], [-0.35, 7.3], [0.25, 9.6], [PI, 6]]) {
        const f = b.at({ p: [Math.sin(a) * (r(y) + 0.02), y, Math.cos(a) * (r(y) + 0.02)], r: [0, a, 0] });
        f.add(rbox(0.82, 1.18, 0.12, 0.02), base, { p: [0, 0.5, -0.02] });
        windowFrame(f.at({ p: [0, 0.05, 0.05] }), { w: 0.6, h: 0.9, look: metal, bars: true, sill: base });
      }
      b.mark("gallery", [0, 11.1, 1.65]);
      b.mark("standOn", [0, 11.1, 1.65]);
    }
  },
  tent: {
    desc: "Tent: museum / dig-site marquee (4 x 3.3 x 6 m, white canvas gable roof, closed back, open sides with rolled walls, scalloped valance, poles, guy ropes, a finds table); circus big top (13 m round, striped draped roof, sidewall with an entrance porch and sign, ring inside, flag); or a 3 x 3 m pop-up market canopy",
    category: "buildings",
    tags: ["tent", "marquee", "circus", "big top", "canopy", "gazebo", "party", "museum", "excavation", "festival", "market"],
    variants: ["museum", "bigTop", "canopy"],
    slots: { canvas: "fabric.light", stripe: "fabric.primary", accent: "fabric.accent", pole: "metal.brushed", rope: "paper.kraft", sign: "paint.white" },
    anchors: ["entrance", "inside"],
    params: { sign: 'big top sign text (default "BIG TOP")' },
    budget: "large",
    gallery: { bigTop: { variant: "bigTop", theme: "carnival" }, canopy: { variant: "canopy" } },
    build(c) {
      const b = c.b;
      const canvas = doubleSided(c.m("canvas"));
      const stripe = doubleSided(c.m("stripe"));
      const accent = doubleSided(c.m("accent"));
      const pole = c.m("pole");
      const ropeL = c.m("rope");
      const guy = (top, peg) => {
        b.add(rod(top, [peg[0], 0.2, peg[2]], 0.011, 0.011, 5), ropeL);
        b.add(rod([peg[0], 0, peg[2]], [peg[0], 0.26, peg[2]], 0.03, 0.022, 6), "wood.mid");
        b.add(cyl(0.04, 0.03, 8), "wood.dark", { p: [peg[0], 0.24, peg[2]] });
      };
      if (c.variant === "bigTop") {
        const R = 6, E = 2.8, TOP = 7.6, NP = 12, ST = 24;
        const fn = (u, v) => {
          const a = u * TAU;
          const rr = 0.4 + (R + 0.25 - 0.4) * v;
          const y = E + (TOP - E) * Math.pow(1 - v, 1.5) - 0.35 * Math.pow(v, 3) * Math.sin(PI * (u * NP % 1));
          return [Math.sin(a) * rr, y, Math.cos(a) * rr];
        };
        const nu = ST * 4;
        b.add(surface(nu, 12, fn, { closedU: true, flip: true, keep: (i) => Math.floor(i / 4) % 2 === 0 }), stripe);
        b.add(surface(nu, 12, fn, { closedU: true, flip: true, keep: (i) => Math.floor(i / 4) % 2 === 1 }), canvas);
        const val = (u, v) => {
          const a = u * TAU;
          const yt = E - 0.35 * Math.sin(PI * (u * NP % 1)) + 0.02;
          const dep = 0.1 + 0.2 * Math.sin(PI * (u * NP * 2 % 1));
          return [Math.sin(a) * (R + 0.27), yt - v * dep, Math.cos(a) * (R + 0.27)];
        };
        b.add(surface(NP * 12, 2, val, { closedU: true, flip: true }), accent);
        const nw = 64;
        const wall = (u, v) => [Math.sin(u * TAU) * R, E * (1 - v), Math.cos(u * TAU) * R];
        const gap = (i) => {
          const a = (i + 0.5) / nw * TAU;
          return a > 0.3 && a < TAU - 0.3;
        };
        b.add(surface(nw, 2, wall, { closedU: true, flip: true, keep: (i) => gap(i) && Math.floor(i / 2) % 2 === 0 }), stripe);
        b.add(surface(nw, 2, wall, { closedU: true, flip: true, keep: (i) => gap(i) && Math.floor(i / 2) % 2 === 1 }), canvas);
        b.add(cyl(0.12, TOP + 1.3, 12), pole);
        b.add(lathe([[0.45, TOP - 0.05], [0.42, TOP + 0.05], [0.14, TOP + 0.3]], 20, 40), stripe);
        cloth(b.at({ p: [0.12, TOP + 1.25, 0] }), { w: 1.1, h: 0.6, look: c.m("accent"), pin: "left", wave: 0.06, scallops: 1, scallopDepth: 0.2, res: [10, 6] });
        for (let i = 0; i < NP; i++) {
          const a = i / NP * TAU;
          const p = [Math.sin(a) * (R + 0.32), 0, Math.cos(a) * (R + 0.32)];
          if (Math.abs(Math.sin(a)) < 0.01 && Math.cos(a) > 0) continue;
          b.add(cyl(0.05, E + 0.15, 8), "metal.dark", { p });
          guy([p[0], E + 0.1, p[2]], [Math.sin(a) * (R + 1.5), 0, Math.cos(a) * (R + 1.5)]);
        }
        const run = 1.2, drop = 0.35;
        const len = Math.hypot(run, drop);
        const tilt = -(PI / 2 - Math.atan2(drop, run));
        cloth(b.at({ p: [0, E + 0.05, R - 0.1], r: [tilt, 0, 0] }), { w: 2.4, h: len, look: c.m("stripe"), look2: c.m("canvas"), stripes: 6, res: [24, 4] });
        cloth(b.at({ p: [0, E + 0.05 - drop, R - 0.1 + run] }), { w: 2.4, h: 0.25, look: c.m("accent"), scallops: 6, scallopDepth: 0.08, res: [36, 3] });
        for (const s of [-1, 1]) b.add(cyl(0.05, E - drop + 0.1, 8), "metal.dark", { p: [s * 1.15, 0, R - 0.1 + run] });
        labelPlate(b.at({ p: [0, E + 0.4, R - 0.1 + run * 0.6] }), { w: 1.6, h: 0.36, text: c.param("sign", "BIG TOP"), bg: c.slot("sign"), fg: "paint.primary", plate: "paint.accent", t: 0.03, border: true });
        b.add(cyl(R - 0.05, 0.01, 48), "sand");
        for (let k = 0; k < 16; k++) b.add(lathe([[2.8, 0], [3.1, 0], [3.1, 0.4], [2.8, 0.4]], 3, 30, k / 16 * TAU, TAU / 16), k % 2 ? "paint.white" : "paint.primary");
        b.mark("entrance", [0, 0, R]);
        b.mark("inside", [0, 0, 0]);
      } else if (c.variant === "canopy") {
        const S = 3, LH = 2.1, PK = 2.95, ov = 0.06;
        const per = (u) => {
          const h = S / 2 + ov;
          const k = Math.min(3, Math.floor(u * 4));
          const f = u * 4 - k;
          const s = -h + 2 * h * f;
          return k === 0 ? [s, h] : k === 1 ? [h, -s] : k === 2 ? [-s, -h] : [-h, s];
        };
        const fn = (u, v) => {
          const [x, z] = per(u);
          return [x * v, PK * (1 - v) + LH * v - 0.05 * Math.sin(PI * v), z * v];
        };
        b.add(surface(24, 6, fn, { closedU: true, flip: true, keep: (i) => Math.floor(i / 6) % 2 === 0 }), stripe);
        b.add(surface(24, 6, fn, { closedU: true, flip: true, keep: (i) => Math.floor(i / 6) % 2 === 1 }), canvas);
        for (let k = 0; k < 4; k++) {
          const a = k * PI / 2;
          cloth(b.at({ p: [Math.sin(a) * (S / 2 + ov), LH + 0.01, Math.cos(a) * (S / 2 + ov)], r: [0, a, 0] }), { w: S + 2 * ov, h: 0.26, look: k % 2 ? c.m("canvas") : c.m("stripe"), scallops: 6, scallopDepth: 0.06, res: [36, 3] });
        }
        b.add(sphere(0.06, 10, 8), "plastic.dark", { p: [0, PK + 0.02, 0] });
        for (const sx of [-1, 1])
          for (const sz of [-1, 1]) {
            const x = sx * S / 2, z = sz * S / 2;
            b.add(rbox(0.045, LH, 0.045, 8e-3), pole, { p: [x, LH / 2, z] });
            b.add(rbox(0.16, 0.012, 0.16, 4e-3), pole, { p: [x, 6e-3, z] });
            b.add(rbox(0.24, 0.14, 0.24, 0.04), "fabric.dark", { p: [x, 0.07, z] });
          }
        for (let k = 0; k < 4; k++) {
          const f = b.at({ r: [0, k * PI / 2, 0] });
          frameRail(f, { pts: [[-S / 2, LH - 0.02, S / 2], [S / 2, LH - 0.02, S / 2]], look: pole, box: [0.03, 0.03] });
          f.add(rod([-S / 2, LH - 0.02, S / 2], [S / 2, LH - 0.3, S / 2], 0.012, 0.012, 6), pole);
          f.add(rod([-S / 2, LH - 0.3, S / 2], [S / 2, LH - 0.02, S / 2], 0.012, 0.012, 6), pole);
        }
        b.mark("entrance", [0, 0, S / 2]);
        b.mark("inside", [0, 0, 0]);
      } else {
        const W = 4, L = 6, E = 2.2, RH = 3.3, ov = 0.12;
        for (const s of [-1, 1]) {
          const fn = (u, v) => {
            const x = s * (W / 2 + 0.1) * v;
            const sag = 0.07 * Math.sin(PI * (u * 2 % 1)) * Math.sin(PI * v);
            return [x, RH - (RH - E) * Math.abs(x) / (W / 2) - sag, (u - 0.5) * (L + 2 * ov)];
          };
          b.add(surface(24, 6, fn, { flip: s < 0 }), canvas);
          cloth(b.at({ p: [s * (W / 2 + 0.1), E - 0.06, 0], r: [0, s * PI / 2, 0] }), { w: L + 0.2, h: 0.3, look: c.m("canvas"), look2: c.m("stripe"), stripes: 12, scallops: 12, scallopDepth: 0.08, res: [72, 3] });
          b.add(rod([s * (W / 2 + 0.03), E - 0.42, -L / 2], [s * (W / 2 + 0.03), E - 0.42, L / 2], 0.08, 0.08, 10), canvas);
          cloth(b.at({ p: [s * (W / 2 - 0.3), E, L / 2 + 0.03] }), { w: 0.6, h: E, look: c.m("canvas"), wave: 0.04, waves: 1.5, res: [6, 10] });
        }
        const gable = (z, full) => surface(
          12,
          6,
          (u, v) => {
            const top = E + (RH - E) * (1 - Math.abs(2 * u - 1));
            return [(u - 0.5) * W, full ? v * top : E + v * (top - E), z];
          },
          { flip: z < 0 }
        );
        b.add(gable(-L / 2, true), canvas);
        b.add(gable(L / 2, false), canvas);
        for (const z of [-L / 2, 0, L / 2]) {
          for (const s of [-1, 1]) {
            b.add(rod([s * W / 2, 0, z], [s * W / 2, E, z], 0.035, 0.035, 8), pole);
            b.add(rbox(0.14, 0.012, 0.14, 4e-3), pole, { p: [s * W / 2, 6e-3, z] });
            b.add(rod([s * W / 2, E, z], [0, RH, z], 0.03, 0.03, 8), pole);
            guy([s * W / 2, E, z], [s * (W / 2 + 1), 0, z * 1.1]);
          }
          if (z < 0) b.add(rod([0, 0, z], [0, RH, z], 0.035, 0.035, 8), pole);
        }
        b.add(rod([0, RH, -L / 2], [0, RH, L / 2], 0.03, 0.03, 8), pole);
        for (const s of [-1, 1]) b.add(rod([s * W / 2, E, -L / 2], [s * W / 2, E, L / 2], 0.03, 0.03, 8), pole);
        b.add(rbox(1.8, 0.04, 0.7, 0.01), "wood.light", { p: [0, 0.76, -L / 2 + 0.8] });
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(rod([sx * 0.8, 0, -L / 2 + 0.8 + sz * 0.28], [sx * 0.8, 0.74, -L / 2 + 0.8 + sz * 0.28], 0.018, 0.018, 6), pole);
        for (let k = 0; k < 3; k++) {
          const x = -0.55 + k * 0.55;
          b.add(sweep([[x - 0.18, 0.8, -L / 2 + 0.75], [x, 0.81, -L / 2 + 0.8], [x + 0.18, 0.8, -L / 2 + 0.85]], 0.02, { seg: 8, radial: 6, caps: "round" }), "ceramic.white");
          for (const e of [-1, 1]) b.add(sphere(0.035, 8, 6), "ceramic.white", { p: [x + e * 0.19, 0.81, -L / 2 + 0.8 + e * 0.05] });
        }
        b.add(rbox(0.5, 0.18, 0.35, 0.01), "cardboard", { p: [0.6, 0.87, -L / 2 + 0.9] });
        b.mark("entrance", [0, 0, L / 2]);
        b.mark("inside", [0, 0, 0]);
      }
    }
  },
  greenhouse: {
    desc: "Greenhouse, 3 x 2.7 x 4 m: low brick base, white glazing-bar frame with a gable glass roof, glass door that opens (state door), two raised plank beds with soil and seeded vegetables / flowers, potting shelf with pots, stepping-stone path",
    category: "buildings",
    tags: ["greenhouse", "garden", "glasshouse", "grow", "plants", "allotment", "farm", "vegetables"],
    slots: { frame: "paint.white", glass: "glass.clear", base: "stone.brick", bed: "wood.mid", soil: "soil" },
    anchors: ["bed0", "bed1", "door", "inside"],
    budget: "large",
    states: { door: hingeState("door open 0..1 (swings out)", [["door", -1.5]]) },
    gallery: { open: { state: { door: 1 }, theme: "nature" } },
    build(c) {
      const b = c.b;
      const W = 3, D = 4, BH = 0.45, E = 1.95, RH = 2.65;
      const X = 1.42, Z = 1.92;
      const fr = c.m("frame");
      const glass = c.m("glass");
      const base = c.m("base");
      b.add(stoneBox(W, BH, 0.16, c.seed, 0.12), base, { p: [0, BH / 2, -D / 2 + 0.08] });
      for (const s of [-1, 1]) {
        b.add(stoneBox(0.16, BH, D - 0.32, c.seed + s, 0.12), base, { p: [s * (W / 2 - 0.08), BH / 2, 0] });
        b.add(stoneBox(1.05, BH, 0.16, c.seed + 2 * s, 0.12), base, { p: [s * 0.975, BH / 2, D / 2 - 0.08] });
      }
      const bar = (a, e) => frameRail(b, { pts: [a, e], look: fr, box: [0.065, 0.065] });
      const zs = [-Z, -0.96, 0, 0.96, Z];
      for (const s of [-1, 1]) {
        for (const z of zs) {
          bar([s * X, BH, z], [s * X, E, z]);
          bar([s * X, E, z], [0, RH, z]);
        }
        bar([s * X, E, -Z], [s * X, E, Z]);
        bar([s * X, BH, -Z], [s * X, BH, Z]);
        bar([s * X, 1.2, -Z], [s * X, 1.2, Z]);
        bar([s * 0.71, BH, -Z], [s * 0.71, E + (RH - E) * 0.5, -Z]);
        bar([s * 0.45, 0, Z], [s * 0.45, 1.9, Z]);
        bar([s * X, BH, Z], [s * 0.45, BH, Z]);
      }
      bar([0, RH, -Z], [0, RH, Z]);
      bar([-X, BH, -Z], [X, BH, -Z]);
      bar([-0.45, 1.9, Z], [0.45, 1.9, Z]);
      for (const z of [-Z, -0.96, 0, 0.96, Z]) {
        b.add(cyl(0.025, 0.08, 8), "metal.brass", { p: [0, RH + 0.02, z] });
        b.add(sphere(z === -Z || z === Z ? 0.06 : 0.04, 10, 8), "metal.brass", { p: [0, RH + 0.13, z] });
      }
      for (const s of [-1, 1]) {
        b.add(rbox(6e-3, E - BH, 2 * Z, 2e-3), glass, { p: [s * X, (E + BH) / 2, 0] });
        const len = Math.hypot(X, RH - E);
        b.add(rbox(len, 6e-3, 2 * Z + 0.06, 2e-3), glass, { p: [s * X / 2, (E + RH) / 2 + 0.02, 0], r: [0, 0, -s * Math.atan2(RH - E, X)] });
        b.add(rbox(X - 0.45, E - BH, 6e-3, 2e-3), glass, { p: [s * (X + 0.45) / 2, (E + BH) / 2, Z] });
      }
      b.add(rbox(2 * X, E - BH, 6e-3, 2e-3), glass, { p: [0, (E + BH) / 2, -Z] });
      const tri = new Shape();
      tri.moveTo(-X, E);
      tri.lineTo(X, E);
      tri.lineTo(0, RH);
      tri.closePath();
      for (const z of [-Z, Z]) b.add(extrude(tri, 6e-3, { bevel: 0 }), glass, { p: [0, 0, z] });
      const dr = b.part("door", { p: [-0.42, 0.02, Z + 0.04] });
      frameRail(dr, { pts: [[0.02, 0, 0], [0.82, 0, 0], [0.82, 1.84, 0], [0.02, 1.84, 0]], look: fr, box: [0.045, 0.03], closed: true });
      frameRail(dr, { pts: [[0.02, 0.9, 0], [0.82, 0.9, 0]], look: fr, box: [0.04, 0.03] });
      for (const y of [0.25, 1.6]) {
        dr.add(cyl(0.022, 0.14, 10), "metal.brass", { p: [-0.015, y - 0.07, 0] });
        dr.add(cbox(0.06, 0.1, 0.01, 3e-3), "metal.brass", { p: [0.02, y, 0.02] });
      }
      dr.add(rbox(0.78, 1.8, 5e-3, 2e-3), glass, { p: [0.42, 0.92, 0] });
      dr.add(cyl(0.012, 0.12, 8), "metal.brass", { p: [0.74, 0.86, 0.03] });
      dr.mark("handle", [0.74, 0.92, 0.04]);
      const plants = [
        { type: "leafy", r: 0.14, look: "food.greens", y: 0.1 },
        { type: "cluster", r: 0.17, look: "foliage.leaf", y: 0.2 },
        { type: "petalRing", r: 0.1, look: "foliage.flower", y: 0.12 },
        { type: "cone", r: 0.1, look: "foliage.dark", y: 0 }
      ];
      [-1, 1].forEach((s, bi) => {
        const x = s * 0.85;
        for (const e of [-1, 1]) b.add(board(3.4, 0.04, 0.4, c.seed + e + bi * 3, "z", 6).rotateZ(PI / 2), c.m("bed"), { p: [x + e * 0.405, 0.2, 0] });
        for (const e of [-1, 1]) b.add(board(0.85, 0.04, 0.4, c.seed + 7 + e, "x").rotateX(PI / 2), c.m("bed"), { p: [x, 0.2, e * 1.68] });
        b.add(rbox(0.77, 0.06, 3.32, 0.02), c.m("soil"), { p: [x, 0.35, 0] });
        for (let k = 0; k < 6; k++) {
          const pl = plants[Math.floor(c.rnd() * plants.length)];
          const z = -1.37 + k * 0.55;
          b.add(blob([0.12, 0.05, 0.12], { seed: k + bi, amp: 0.2, detail: 0 }), c.m("soil"), { p: [x, 0.38, z] });
          const px = x + (c.rnd() - 0.5) * 0.2;
          foliage(b.at({ p: [px, 0.38 + pl.y, z] }), { type: pl.type, r: pl.r, h: 0.35, look: pl.look, seed: c.seed + k * 7 + bi, anchor: false });
          if (pl.type === "petalRing") {
            b.add(rod([px, 0.4, z], [px, 0.38 + pl.y + 0.01, z], 8e-3, 6e-3, 5), "foliage.light");
            for (const e of [-1, 1]) b.add(sphere(0.03, 6, 4).scale(1.4, 0.35, 0.7), "foliage.light", { p: [px + e * 0.03, 0.45, z], r: [0, 0, e * 0.5] });
            b.add(tint(sphere(0.028, 8, 6).scale(1, 0.6, 1), () => 0.55), pl.look, { p: [px, 0.38 + pl.y + 0.01, z] });
          }
          if (pl.type === "cluster") for (let t = 0; t < 3; t++) b.add(sphere(0.035, 8, 6), "food.apple", { p: [x - 0.1 + t * 0.1, 0.52 + t % 2 * 0.08, z + 0.13] });
        }
        b.mark(`bed${bi}`, [x, 0.38, 0]);
      });
      b.add(board(0.8, 0.035, 0.3, 21), "wood.light", { p: [0, 0.8, -Z + 0.2] });
      for (const s of [-1, 1]) b.add(rbox(0.03, 0.8, 0.03, 6e-3), "wood.light", { p: [s * 0.36, 0.4, -Z + 0.2] });
      for (let k = 0; k < 3; k++) {
        b.add(lathe([[0, 0], [0.06, 0], [0.085, 0.14], [0.095, 0.15], [0, 0.15]], 12, 40), "ceramic.terracotta", { p: [-0.25 + k * 0.25, 0.82, -Z + 0.2] });
        foliage(b.at({ p: [-0.25 + k * 0.25, 1.02, -Z + 0.2] }), { type: "blob", r: 0.08, look: "foliage.light", seed: k, anchor: false });
      }
      for (let k = 0; k < 6; k++) b.add(rbox(0.45, 0.03, 0.4, 0.015), "stone.light", { p: [(c.rnd() - 0.5) * 0.06, 0.015, 1.6 - k * 0.6] });
      b.mark("inside", [0, 0, 0]);
    }
  },
  barn: {
    desc: "Red gambrel barn (6.2 x 7.2 x 8.6 m) with white trim, double X-braced doors that swing open (state door), hayloft door with a hoist beam, side windows, cupola with a weathervane; or a timber garden tool shed (2.4 x 2.4 x 1.9 m) with a sloped roof, plank door and a window box",
    category: "buildings",
    tags: ["barn", "farm", "shed", "garden", "stable", "countryside", "tool shed", "outbuilding"],
    variants: ["barn", "shed"],
    slots: { wall: "stone.brick", trim: "paint.white", roof: "stone.dark", wood: "wood.dark" },
    anchors: ["door", "handle"],
    budget: "large",
    states: { door: hingeState("doors open 0..1 (swing out)", [["door", -1.6], ["door2", 1.6]]) },
    gallery: { shed: { variant: "shed" }, open: { variant: "barn", state: { door: 0.8 } } },
    build(c) {
      const b = c.b;
      const trim = c.m("trim");
      if (c.variant === "shed") {
        const W2 = 2.2, D2 = 1.7, HF = 2.3, HB = 1.95;
        const wall2 = c.m("wall", "wood.mid");
        const sh2 = new Shape();
        sh2.moveTo(-D2 / 2, 0);
        sh2.lineTo(D2 / 2, 0);
        sh2.lineTo(D2 / 2, HB);
        sh2.lineTo(-D2 / 2, HF);
        sh2.closePath();
        b.add(extrude(sh2, W2, { bevel: 0.01 }).rotateY(PI / 2), wall2);
        const zF2 = D2 / 2 + 0.01;
        const top = (z) => HB + (HF - HB) * (z + D2 / 2) / D2;
        for (let k = 0; k < 14; k++) {
          const x = -W2 / 2 + 0.08 + k * ((W2 - 0.16) / 13);
          for (const s of [-1, 1]) {
            const h = s > 0 ? HF : HB;
            b.add(tint(cbox(0.035, h - 0.05, 0.02, 6e-3), () => 0.85), wall2, { p: [x, h / 2, s * (zF2 + 0.01)] });
          }
        }
        for (let k = 0; k < 10; k++) {
          const z = -D2 / 2 + 0.08 + k * ((D2 - 0.16) / 9);
          for (const s of [-1, 1]) b.add(tint(cbox(0.02, top(z) - 0.05, 0.035, 6e-3), () => 0.85), wall2, { p: [s * (W2 / 2 + 0.02), top(z) / 2, z] });
        }
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(rbox(0.08, top(sz * (D2 / 2 + 0.05)) + 0.02, 0.08, 0.01), trim, { p: [sx * (W2 / 2 + 0.01), (top(sz * (D2 / 2 + 0.05)) + 0.02) / 2, sz * (D2 / 2 + 0.01)] });
        const roofL = c.m("roof", "paint.dark");
        const fr = b.at({ r: [0, PI / 2, 0] });
        slope(fr, [-D2 / 2, HF], [D2 / 2, HB], 0.09, W2 + 0.36, roofL, [0.3, 0.35]);
        for (const e of [-1, 1]) slope(fr.at({ p: [0, 0, e * (W2 / 2 + 0.16)] }), [-D2 / 2, HF], [D2 / 2, HB], 0.14, 0.04, trim, [0.3, 0.35], -1, false);
        const sl = (HF - HB) / D2, cs = Math.cos(Math.atan(sl));
        for (const e of [-1, 1]) {
          const zz = e * (D2 / 2 + (e > 0 ? 0.3 : 0.35) * cs);
          b.add(rbox(W2 + 0.36, 0.14, 0.04, 8e-3), trim, { p: [0, top(zz) - 0.04, zz + e * 0.02] });
        }
        windowFrame(b.at({ p: [W2 / 2 + 0.05, 1, -0.1], r: [0, PI / 2, 0] }), { w: 0.5, h: 0.45, look: trim, sill: trim });
        b.add(rod([-W2 / 2 - 0.05, 0.3, 0.4], [-W2 / 2 - 0.05, 1.6, 0.3], 0.014, 0.014, 6), "wood.light");
        b.add(rbox(0.04, 0.04, 0.32, 8e-3), "metal.iron", { p: [-W2 / 2 - 0.06, 0.28, 0.4] });
        b.add(rbox(0.05, 0.05, 0.05, 0.01), "metal.iron", { p: [-W2 / 2 - 0.04, 1.6, 0.3] });
        const dr = b.part("door", { p: [-0.75, 0.02, zF2 + 0.04] });
        for (let k = 0; k < 5; k++) dr.add(board(1.85, 0.155, 0.03, c.seed + k, "x", 4).rotateZ(PI / 2), c.m("wood"), { p: [0.08 + k * 0.16, 0.925, 0] });
        for (const y of [0.25, 1.6]) dr.add(rbox(0.8, 0.1, 0.025, 6e-3), c.m("wood"), { p: [0.4, y, 0.025] });
        dr.add(rbox(0.1, 1.45, 0.025, 6e-3), c.m("wood"), { p: [0.4, 0.925, 0.027], r: [0, 0, -Math.atan2(0.75, 1.35)] });
        dr.add(rod([0.68, 1, 0.04], [0.68, 1, 0.1], 0.01, 0.01, 6), "metal.iron");
        dr.add(rbox(0.04, 0.16, 0.03, 0.01), "metal.iron", { p: [0.68, 1, 0.11] });
        for (const y of [0.3, 1.55]) dr.add(rbox(0.3, 0.04, 0.012, 4e-3), "metal.iron", { p: [0.13, y, 0.04] });
        dr.mark("handle", [0.68, 1, 0.12]);
        windowFrame(b.at({ p: [0.55, 1.05, zF2 + 0.065] }), { w: 0.55, h: 0.55, look: trim, sill: trim });
        b.add(rbox(0.65, 0.16, 0.18, 0.02), "paint.secondary", { p: [0.55, 0.93, zF2 + 0.15] });
        for (let k = 0; k < 3; k++) foliage(b.at({ p: [0.37 + k * 0.18, 1.06, zF2 + 0.16] }), { type: "cluster", r: 0.1, look: k === 1 ? "foliage.leaf" : "foliage.flower", seed: k + 3, anchor: false });
        return;
      }
      const W = 6, D = 8, h0 = 3.4, kx = 2.1, ky = 5, RH = 6.1;
      const wall = c.m("wall");
      const roofM = c.m("roof");
      const prof = [[-W / 2, 0], [W / 2, 0], [W / 2, h0], [kx, ky], [0, RH], [-kx, ky], [-W / 2, h0]];
      const sh = new Shape();
      prof.forEach(([x, y], i) => i ? sh.lineTo(x, y) : sh.moveTo(x, y));
      sh.closePath();
      const shF = new Shape();
      prof.forEach(([x, y], i) => i ? shF.lineTo(x, y) : shF.moveTo(x, y));
      shF.closePath();
      const hole = new Shape();
      hole.moveTo(-1.4, 0.25);
      hole.lineTo(-1.4, 3.2);
      hole.lineTo(1.4, 3.2);
      hole.lineTo(1.4, 0.25);
      hole.closePath();
      shF.holes.push(hole);
      b.add(extrude(shF, 0.2, { bevel: 0.02, bevelSegs: 1 }), wall, { p: [0, 0, D / 2 - 0.1] });
      b.add(extrude(sh, 0.2, { bevel: 0.02, bevelSegs: 1 }), wall, { p: [0, 0, -D / 2 + 0.1] });
      for (const s of [-1, 1]) b.add(rbox(0.2, h0 + 0.05, D - 0.4, 0.01), wall, { p: [s * (W / 2 - 0.1), (h0 + 0.05) / 2, 0] });
      b.add(rbox(W + 0.1, 0.25, D + 0.1, 0.02), "stone.light", { p: [0, 0.125, 0] });
      b.add(rbox(W - 0.4, 0.02, D - 0.4, 6e-3), "straw", { p: [0, 0.26, 0] });
      for (const s of [-1, 1])
        for (let k = 0; k < 3; k++) {
          const z = -D / 2 + 1.6 + k * 1.6;
          b.add(board(1.6, 0.06, 1.3, c.seed + k + s * 5, "x", 3).rotateX(PI / 2), "wood.mid", { p: [s * (W / 2 - 1), 0.95, z] });
          b.add(cbox(0.12, 1.5, 0.12, 0.01), c.m("wood"), { p: [s * (W / 2 - 1.8), 1, z] });
        }
      const loftY = h0 - 0.05;
      b.add(rbox(W - 0.4, 0.12, D * 0.45, 0.01), "wood.mid", { p: [0, loftY, -D / 2 + 0.2 + D * 0.225] });
      for (const x of [-1.2, 1.2]) b.add(cbox(0.16, loftY - 0.25, 0.16, 0.01), c.m("wood"), { p: [x, 0.25 + (loftY - 0.25) / 2, -D / 2 + 0.2 + D * 0.45 - 0.1] });
      const bale = (x, y, z, ry) => {
        const g = tint(rboxN(1, 0.42, 0.55, 0.06, 4, 2, 2), (xx, yy) => Math.abs(xx) > 0.3 && Math.abs(xx) < 0.34 ? 0.62 : 0.92 + 0.08 * Math.sin(xx * 40 + yy * 30));
        b.add(g, "straw", { p: [x, y + 0.21, z], r: [0, ry, 0] });
      };
      bale(-0.5, 0.27, -1.2, 0.1);
      bale(0.55, 0.27, -1, -0.2);
      bale(0, 0.69, -1.1, 0.05);
      for (let k = 0; k < 5; k++) bale(-1.8 + k * 0.9, loftY + 0.06, -D / 2 + 0.7, k % 2 * 0.1);
      for (let k = 0; k < 3; k++) bale(-0.9 + k * 0.9, loftY + 0.48, -D / 2 + 0.7, 0.05);
      for (const e of [-1, 1]) b.add(rod([0.6 + e * 0.22, 0.26, -D / 2 + 0.2 + D * 0.45 + 0.6], [0.6 + e * 0.22, loftY + 0.6, -D / 2 + 0.2 + D * 0.45 - 0.02], 0.025, 0.025, 6), "wood.mid");
      for (let k = 1; k < 9; k++) {
        const u = k / 9;
        const y = 0.26 + u * (loftY + 0.34), z = -D / 2 + 0.2 + D * 0.45 + 0.6 - u * 0.62;
        b.add(rod([0.38, y, z], [0.82, y, z], 0.018, 0.018, 5), "wood.mid");
      }
      b.add(rod([0, loftY - 0.06, 0.5], [0, loftY - 0.4, 0.5], 6e-3, 6e-3, 4), "metal.iron");
      b.add(sphere(0.07, 10, 8), "glow.warm", { p: [0, loftY - 0.47, 0.5] });
      const yTop = (x) => {
        const a = Math.abs(x);
        return a > kx ? h0 + (ky - h0) * (W / 2 - a) / (W / 2 - kx) : ky + (RH - ky) * (kx - a) / kx;
      };
      for (let k = 0; k < 15; k++) {
        const x = -W / 2 + 0.2 + k * 0.4;
        for (const s of [-1, 1]) {
          if (s > 0 && Math.abs(x) < 1.5) continue;
          const h = yTop(x) - 0.35;
          b.add(tint(cbox(0.06, h, 0.03, 8e-3), () => 0.82), wall, { p: [x, 0.25 + h / 2, s * (D / 2 + 0.035)] });
        }
      }
      for (let k = 0; k < 16; k++) for (const s of [-1, 1]) b.add(tint(cbox(0.03, h0 - 0.3, 0.06, 8e-3), () => 0.82), wall, { p: [s * (W / 2 + 0.035), 0.25 + (h0 - 0.3) / 2, -D / 2 + 0.25 + k * 0.5] });
      for (const s of [-1, 1]) {
        slope(b, [s * W / 2, h0], [s * kx, ky], 0.1, D + 0.9, roofM, [0.35, 0.06]);
        slope(b, [s * kx, ky], [0, RH], 0.1, D + 0.9, roofM, [0.04, 0.06]);
        b.add(cbox(D + 0.9, 0.2, 0.06, 0.01), trim, { p: [s * (W / 2 + 0.2), h0 - 0.33, 0], r: [0, PI / 2, 0] });
        for (const z of [-1, 1]) {
          slope(b.at({ p: [0, 0, z * (D / 2 + 0.41)] }), [s * W / 2, h0], [s * kx, ky], 0.22, 0.08, trim, [0.35, 0.04], -1, false);
          slope(b.at({ p: [0, 0, z * (D / 2 + 0.41)] }), [s * kx, ky], [0, RH], 0.22, 0.08, trim, [0.04, 0.04], -1, false);
          b.add(rbox(0.14, h0 - 0.25, 0.14, 0.01), trim, { p: [s * (W / 2 + 0.02), 0.25 + (h0 - 0.25) / 2, z * (D / 2 + 0.02)] });
        }
      }
      b.add(rbox(0.26, 0.1, D + 0.9, 0.02), roofM, { p: [0, RH + 0.1, 0] });
      const zF = D / 2 + 0.02;
      b.add(rbox(3.1, 0.14, 0.06, 0.01), trim, { p: [0, 3.27, zF + 0.04] });
      for (const s of [-1, 1]) {
        b.add(rbox(0.14, 2.95, 0.06, 0.01), trim, { p: [s * 1.47, 0.25 + 1.475, zF + 0.01] });
        b.add(rbox(0.02, 2.95, 0.2, 4e-3), trim, { p: [s * 1.39, 0.25 + 1.475, D / 2 - 0.1] });
        for (const y of [0.6, 2.9]) b.add(rbox(0.1, 0.08, 0.06, 0.01), "metal.iron", { p: [s * 1.47, 0.27 + y, zF + 0.06] });
      }
      for (const [nm, s] of [["door", -1], ["door2", 1]]) {
        const lf = b.part(nm, { p: [s * 1.4, 0.27, zF + 0.07] });
        const cx = -s * 0.7;
        lf.add(rbox(1.38, 2.92, 0.05, 0.01), wall, { p: [cx, 1.46, 0] });
        for (const e of [-1, 1]) lf.add(rbox(0.12, 2.92, 0.03, 8e-3), trim, { p: [cx + e * 0.63, 1.46, 0.035] });
        for (const y of [0.06, 2.86]) lf.add(rbox(1.38, 0.12, 0.03, 8e-3), trim, { p: [cx, y, 0.035] });
        const ang = Math.atan2(2.68, 1.14);
        lf.add(rbox(Math.hypot(2.68, 1.14), 0.12, 0.03, 8e-3), trim, { p: [cx, 1.46, 0.035], r: [0, 0, ang] });
        lf.add(rbox(Math.hypot(2.68, 1.14), 0.12, 0.03, 8e-3), trim, { p: [cx, 1.46, 0.037], r: [0, 0, -ang] });
        lf.add(rbox(0.04, 0.3, 0.04, 0.01), "metal.iron", { p: [-s * 1.28, 1.3, 0.07] });
        for (const y of [0.6, 2.9]) {
          lf.add(rbox(0.7, 0.06, 0.015, 4e-3), "metal.iron", { p: [-s * 0.35, y, 0.06] });
          lf.add(cyl(0.025, 0.14, 8), "metal.iron", { p: [0, y - 0.07, 0.02] });
        }
        if (s < 0) lf.mark("handle", [1.28, 1.3, 0.1]);
      }
      b.add(rbox(1.3, 1.1, 0.02, 5e-3), "paint.dark", { p: [0, 4.15, zF + 0.01] });
      b.add(rbox(1.2, 1, 0.04, 8e-3), wall, { p: [0, 4.15, zF + 0.04] });
      for (const e of [-1, 1]) {
        b.add(rbox(0.1, 1.1, 0.03, 6e-3), trim, { p: [e * 0.6, 4.15, zF + 0.07] });
        b.add(rbox(1.3, 0.1, 0.03, 6e-3), trim, { p: [0, 4.15 + e * 0.55, zF + 0.07] });
        b.add(rbox(Math.hypot(1.1, 0.9), 0.09, 0.03, 6e-3), trim, { p: [0, 4.15, zF + 0.072], r: [0, 0, e * Math.atan2(0.9, 1.1)] });
      }
      b.add(rbox(0.18, 0.18, 0.9, 0.02), c.m("wood"), { p: [0, 5.45, zF + 0.4] });
      strut(b, [0, 4.85, zF + 0.02], [0, 5.37, zF + 0.6], 0.1, c.m("wood"));
      for (const s of [-1, 1]) {
        slope(b.at({ p: [0, 0, zF + 0.42] }), [s * 0.55, 5.55], [0, 5.95], 0.06, 0.95, roofM, [0.04, 0.03]);
        slope(b.at({ p: [0, 0, zF + 0.88] }), [s * 0.55, 5.55], [0, 5.95], 0.1, 0.04, trim, [0.04, 0.02], -1, false);
      }
      b.add(rbox(0.1, 0.16, 0.06, 0.01), "metal.iron", { p: [0, 5.29, zF + 0.78] });
      b.add(cyl(0.07, 0.04, 12).rotateZ(PI / 2), "wood.light", { p: [0, 5.2, zF + 0.78] });
      b.add(rod([0.07, 5.2, zF + 0.78], [0.07, 4.4, zF + 0.78], 9e-3, 9e-3, 5), "paper.kraft");
      b.add(torus(0.04, 8e-3, 5, 10, PI * 1.4), "metal.iron", { p: [0.07, 4.36, zF + 0.78] });
      for (const s of [-1, 1]) for (const z of [-2.4, 0, 2.4]) windowFrame(b.at({ p: [s * (W / 2 + 0.08), 1.4, z], r: [0, s * PI / 2, 0] }), { w: 1, h: 1.1, look: trim, sill: trim });
      b.add(rbox(0.9, 0.75, 0.9, 0.02), trim, { p: [0, RH + 0.3, 0] });
      for (let k = 0; k < 4; k++) {
        const f = b.at({ r: [0, k * PI / 2, 0] });
        f.add(rbox(0.55, 0.4, 0.02, 5e-3), "paint.dark", { p: [0, RH + 0.35, 0.455] });
        for (let j = 0; j < 4; j++) f.add(cbox(0.55, 0.04, 0.03, 6e-3), trim, { p: [0, RH + 0.2 + j * 0.1, 0.47], r: [0.4, 0, 0] });
      }
      roof(b.at({ p: [0, RH + 0.675, 0] }), { type: "hip", w: 0.9, d: 0.9, h: 0.5, look: roofM, overhang: 0.12 });
      b.add(rod([0, RH + 1.1, 0], [0, RH + 1.9, 0], 0.012, 0.012, 6), "metal.iron");
      const arrow = new Shape();
      arrow.moveTo(-0.35, -0.03);
      arrow.lineTo(0.2, -0.03);
      arrow.lineTo(0.2, -0.08);
      arrow.lineTo(0.35, 0);
      arrow.lineTo(0.2, 0.08);
      arrow.lineTo(0.2, 0.03);
      arrow.lineTo(-0.35, 0.03);
      arrow.closePath();
      b.add(extrude(arrow, 0.01, { bevel: 2e-3 }), "metal.iron", { p: [0, RH + 1.75, 0] });
      b.add(rod([-0.2, RH + 1.55, 0], [0.2, RH + 1.55, 0], 6e-3, 6e-3, 4), "metal.iron");
      b.add(rod([0, RH + 1.55, -0.2], [0, RH + 1.55, 0.2], 6e-3, 6e-3, 4), "metal.iron");
    }
  },
  stage: {
    desc: 'Stage: concert stage (8 x 1.2 x 5 m deck, pleated skirt, side stairs, box-truss goalpost with par-can lights light0..5, speaker stacks, monitor wedges, LED screen "display", mic stand) or a small karaoke riser (3.2 x 0.4 x 2.2 m) with a little truss and three lights',
    category: "buildings",
    tags: ["stage", "concert", "truss", "karaoke", "band", "gig", "festival", "theatre", "podium", "lights"],
    variants: ["concert", "small"],
    slots: { deck: "wood.dark", skirt: "fabric.dark", accent: "paint.accent", metal: "metal.brushed", speaker: "plastic.dark" },
    anchors: ["frontEdge", "top", "standOn", "light0", "light1", "light2"],
    budget: "large",
    gallery: { small: { variant: "small", theme: "neonNight" } },
    build(c) {
      const b = c.b;
      const small = c.variant === "small";
      const W = small ? 3.2 : 8, D = small ? 2.2 : 5, H = small ? 0.4 : 1.2;
      const metal = c.m("metal");
      const spk = c.m("speaker");
      const deck = rboxN(W, 0.08, D, 0.015, Math.round(W / 0.2), 1, 1);
      tint(deck, (x) => Math.abs(Math.sin(x * PI / 0.2)) < 0.2 ? 0.75 : 1);
      b.add(deck, c.m("deck"), { p: [0, H - 0.04, 0] });
      b.add(rbox(W - 0.04, H - 0.08, D - 0.04, 0.02), "paint.dark", { p: [0, (H - 0.08) / 2, 0] });
      cloth(b.at({ p: [0, H - 0.09, D / 2 + 0.015] }), { w: W - 0.02, h: H - 0.1, look: c.m("skirt"), wave: 0.012, waves: W * 4.5, res: [Math.round(W * 18), 2] });
      for (const s of [-1, 1]) cloth(b.at({ p: [s * (W / 2 + 0.015), H - 0.09, 0], r: [0, s * PI / 2, 0] }), { w: D - 0.02, h: H - 0.1, look: c.m("skirt"), wave: 0.012, waves: D * 4.5, res: [Math.round(D * 18), 2] });
      b.add(rbox(W, 0.035, 0.035, 8e-3), c.m("accent"), { p: [0, H - 0.02, D / 2 + 8e-3] });
      for (let k = 0; k < 9; k++) b.add(sphere(0.018, 6, 4), "glow.warm", { p: [-W / 2 + (k + 0.5) * W / 9, H - 0.06, D / 2 + 0.03] });
      const n = small ? 3 : 6;
      const TH = small ? 2.6 : 6.5;
      const tx = W / 2 - (small ? 0.25 : 0.35);
      const tz = small ? -D / 2 + 0.35 : -0.6;
      for (const s of [-1, 1]) {
        truss(b.at({ p: [s * tx, H + 0.02, tz] }), TH - H - 0.02, 0.3, metal, small ? 0.4 : 0.5);
        b.add(rbox(0.5, 0.02, 0.5, 6e-3), "metal.dark", { p: [s * tx, H + 0.01, tz] });
        b.add(rbox(0.34, 0.34, 0.34, 0.03), metal, { p: [s * tx, TH + 0.15, tz] });
        b.add(rbox(0.3, 0.16, 0.3, 0.02), "plastic.dark", { p: [s * (tx - 0.42), H + 0.08, tz] });
      }
      truss(b.at({ p: [-tx - 0.17, TH + 0.15, tz], r: [0, 0, -PI / 2] }), 2 * tx + 0.34, 0.3, metal, small ? 0.4 : 0.5);
      const lens = ["glow.warm", "glow.interact", "glow.hot"];
      for (let i = 0; i < n; i++) {
        const x = (i - (n - 1) / 2) * (small ? 1 : 1.25);
        const p = [x, TH - 0.36, tz];
        const tgt = [x * 0.5, H + 0.6, D * 0.3];
        parCan(b, p, [tgt[0] - p[0], tgt[1] - p[1], tgt[2] - p[2]], lens[i % 3], "plastic.dark", `light${i}`);
      }
      const mz = D / 2 - (small ? 0.5 : 0.9);
      b.add(cyl(0.13, 0.02, 16), "metal.dark", { p: [0, H, mz] });
      b.add(rod([0, H, mz], [0, H + 1.45, mz], 0.011, 0.011, 6), "metal.dark");
      b.add(rod([0, H + 1.45, mz], [0, H + 1.52, mz + 0.12], 0.012, 0.016, 8), "plastic.dark");
      b.add(sphere(0.026, 10, 8), "metal.brushed", { p: [0, H + 1.54, mz + 0.15] });
      const wedge = new Shape();
      wedge.moveTo(-0.2, 0);
      wedge.lineTo(0.2, 0);
      wedge.lineTo(0.12, 0.3);
      wedge.lineTo(-0.2, 0.18);
      wedge.closePath();
      for (const s of [-1, 1]) {
        const x = s * (small ? 0.8 : 1.4);
        b.add(extrude(wedge, 0.5, { bevel: 0.015 }).rotateY(PI / 2), spk, { p: [x, H, D / 2 - 0.3] });
        b.add(cyl(0.09, 0.01, 16).rotateX(-1), "rubber.black", { p: [x, H + 0.18, D / 2 - 0.22] });
      }
      if (!small) {
        for (const s of [-1, 1]) {
          const x = s * (W / 2 - 0.5);
          for (let j = 0; j < 2; j++) {
            const y = H + 0.275 + j * 0.56;
            b.add(rbox(0.7, 0.55, 0.55, 0.02), spk, { p: [x, y, D / 2 - 0.55] });
            b.add(rbox(0.6, 0.45, 0.01, 0.01), "fabric.dark", { p: [x, y, D / 2 - 0.27] });
            b.add(cyl(0.17, 0.02, 20).rotateX(PI / 2), "rubber.black", { p: [x, y - 0.03, D / 2 - 0.27] });
            b.add(sphere(0.05, 10, 8).scale(1, 1, 0.5), "metal.dark", { p: [x, y - 0.03, D / 2 - 0.25] });
          }
        }
        stairs(b.at({ p: [W / 2 + 7 * 0.28, 0, D / 2 - 0.7], r: [0, PI / 2, 0] }), { w: 1, steps: 7, rise: H / 7, run: 0.28, look: c.m("deck") });
        for (const x of [-2.3, -0.8, 0.8, 2.3]) b.add(rbox(0.14, 1.25, 0.14, 0.012), "metal.dark", { p: [x, H + 0.625, -D / 2 + 0.2] });
        b.add(rbox(5.3, 3, 0.22, 0.02), "metal.dark", { p: [0, H + 1.2 + 1.45, -D / 2 + 0.2] });
        for (let k = 0; k < 6; k++) b.add(rbox(5.2, 0.03, 0.02, 6e-3), "plastic.dark", { p: [0, H + 1.4 + k * 0.5, -D / 2 + 0.08] });
        for (const x of [-2.3, 2.3]) strut(b, [x, H + 3.4, -D / 2 + 0.12], [x, H + 0.02, -D / 2 + 0.06], 0.06, "metal.dark");
        screenFace(b.at({ p: [0, H + 1.2 + 1.45, -D / 2 + 0.38] }), { w: 5.2, h: 2.9, bezel: 0.08, depth: 0.12 });
      } else {
        for (const s of [-1, 1]) {
          const x = s * (W / 2 + 0.42);
          for (let k = 0; k < 3; k++) {
            const a = k / 3 * TAU + PI / 6;
            b.add(rod([x + Math.sin(a) * 0.36, 0, 0.3 + Math.cos(a) * 0.36], [x, 0.6, 0.3], 0.017, 0.017, 6), "metal.dark");
            b.add(rod([x + Math.sin(a) * 0.18, 0.3, 0.3 + Math.cos(a) * 0.18], [x, 0.38, 0.3], 0.01, 0.01, 5), "metal.dark");
            b.add(sphere(0.025, 6, 4), "rubber.black", { p: [x + Math.sin(a) * 0.36, 0.015, 0.3 + Math.cos(a) * 0.36] });
          }
          b.add(cyl(0.035, 0.2, 10), "metal.dark", { p: [x, 0.5, 0.3] });
          b.add(rod([x, 0.6, 0.3], [x, 1.4, 0.3], 0.026, 0.026, 8), "metal.dark");
          b.add(rbox(0.36, 0.55, 0.3, 0.02), spk, { p: [x, 1.65, 0.3] });
          b.add(cyl(0.11, 0.015, 16).rotateX(PI / 2), "rubber.black", { p: [x, 1.6, 0.46] });
        }
      }
      b.mark("frontEdge", [0, H, D / 2]);
      b.mark("top", [0, H, 0]);
      b.mark("standOn", [0, H, 0]);
    }
  },
  bleachers: {
    desc: "Bleachers, 6 x 3.3 x 3.9 m: five tiers of paired grained seat boards with accent end caps, foot boards and closed riser planks, a central aisle stair with safety nosings, a 7 cm galvanised steel frame with side cross-bracing, a coloured closed back panel and a balustered guard rail; 50 seat anchors seat0..49 (row-major from the front, 10 per tier, facing +Z)",
    category: "buildings",
    tags: ["bleachers", "stands", "seating", "grandstand", "arena", "stadium", "circus", "spectators", "sports"],
    slots: { seat: "wood.light", foot: "wood.mid", frame: "metal.brushed", cap: "plastic.primary", panel: "paint.secondary", nosing: "paint.accent" },
    anchors: ["seat0", "seat49"],
    budget: "large",
    build(c) {
      const b = c.b;
      const N = 5, W = 6, rise = 0.42, run = 0.75, D = N * run, AW = 0.9;
      const fr = c.m("frame");
      const seatL = c.m("seat"), footL = c.m("foot"), cap = c.m("cap"), nose = c.m("nosing");
      const seatY = (i) => 0.45 + i * rise;
      const zRow = (i) => D / 2 - run * (i + 0.5);
      const half = (W - AW) / 2;
      const hx = [-(AW / 2 + half / 2), AW / 2 + half / 2];
      const xs = [-2.93, -AW / 2 - 0.06, AW / 2 + 0.06, 2.93];
      const U = 0.07;
      for (let i = 0; i < N; i++) {
        const y = seatY(i), z = zRow(i), zs = z - 0.12;
        const zr = z + 0.06;
        hx.forEach((x, h) => {
          for (const dz of [-0.08, 0.08]) b.add(board(half, 0.045, 0.14, c.seed + i * 7 + h * 3 + (dz > 0 ? 1 : 0), "x", 2), seatL, { p: [x, y - 0.0225, zs + dz] });
          for (const e of [-1, 1]) b.add(cbox(0.03, 0.06, 0.32, 8e-3), fr, { p: [x + e * (half / 2 + 0.015), y - 0.03, zs] });
          for (let k = 0; k < 5; k++) b.mark(`seat${i * 10 + h * 5 + k}`, [x - half / 2 + (k + 0.5) * half / 5, y, zs]);
        });
        const rh = y - 0.06 - (i > 0 ? seatY(i - 1) : 0);
        b.add(board(W, 0.025, rh, c.seed + 40 + i, "x", 3), footL, { p: [0, y - 0.06 - rh / 2, zr], r: [PI / 2, 0, 0] });
        if (i > 0) for (const dz of [0.1, 0.25]) b.add(board(W, 0.04, 0.13, c.seed + 20 + i * 2 + (dz > 0.2 ? 1 : 0), "x", 3), footL, { p: [0, seatY(i - 1) - 0.02, zr + dz] });
        const fy = i > 0 ? seatY(i - 1) : 0;
        b.add(rbox(AW - 0.04, rise / 2, 0.3, 0.01), footL, { p: [0, fy + rise / 4, zr + 0.17] });
        b.add(cbox(AW - 0.02, 0.025, 0.04, 6e-3), nose, { p: [0, fy + rise / 2 + 0.0125, zr + 0.31] });
        b.add(rbox(AW - 0.04, 0.045, run - 0.06, 0.01), footL, { p: [0, y - 0.0125, zr - run / 2 + 5e-3] });
        b.add(cbox(AW - 0.02, 0.025, 0.04, 6e-3), nose, { p: [0, y + 0.0225, zr - 0.035] });
        for (const x of xs) {
          frameRail(b, { pts: [[x, 0, zs], [x, y - 0.07, zs]], look: fr, box: [U, U] });
          frameRail(b, { pts: [[x, y - 0.08, zs - 0.18], [x, y - 0.08, zr - 0.02]], look: fr, box: [U, 0.05] });
          if (i > 0) frameRail(b, { pts: [[x, seatY(i - 1) - 0.065, zr + 0.02], [x, seatY(i - 1) - 0.065, zr + 0.34]], look: fr, box: [U, 0.05] });
          b.add(cbox(0.16, 0.012, 0.16, 4e-3), fr, { p: [x, 6e-3, zs] });
          if (i < N - 1 && Math.abs(x) > 2) {
            const zn = zRow(i + 1) - 0.12, yt = y - 0.12;
            frameRail(b, { pts: [[x, 0.12, zs - 0.04], [x, yt, zn + 0.04]], look: fr, box: [0.04, 0.04] });
            frameRail(b, { pts: [[x, yt, zs - 0.04], [x, 0.12, zn + 0.04]], look: fr, box: [0.04, 0.04] });
          }
        }
      }
      const zb = zRow(N - 1) - 0.34;
      const yTop = seatY(N - 1);
      for (const x of xs) {
        frameRail(b, { pts: [[x, 0, D / 2 - 0.05], [x, yTop - 0.09, zRow(N - 1) - 0.3]], look: fr, box: [U, 0.12] });
        frameRail(b, { pts: [[x, 0, zb], [x, yTop + 1, zb]], look: fr, box: [U, U] });
        b.add(rbox(0.16, 0.012, 0.16, 4e-3), fr, { p: [x, 6e-3, zb] });
        b.add(rbox(0.16, 0.012, 0.16, 4e-3), fr, { p: [x, 6e-3, D / 2 - 0.05] });
      }
      b.add(rbox(W + 0.06, yTop - 0.1, 0.03, 0.01), c.m("panel"), { p: [0, (yTop - 0.1) / 2 + 0.05, zb - U / 2 - 0.02] });
      b.add(rbox(W + 0.08, 0.12, 0.035, 0.01), cap, { p: [0, yTop - 0.2, zb - U / 2 - 0.025] });
      for (const e of [-1, 1]) frameRail(b, { pts: [[e * (AW / 2 - 0.01), 0.02, D / 2 - 0.02], [e * (AW / 2 - 0.01), yTop - 0.04, zRow(N - 1) - 0.3]], look: fr, box: [0.03, 0.16] });
      for (const e of [-1, 1]) {
        const xr = e * (W / 2 + 0.05);
        for (let i = 0; i < N; i++) {
          frameRail(b, { pts: [[xr, seatY(i) - 0.1, zRow(i) - 0.12], [xr, seatY(i) + 0.95, zRow(i) - 0.12]], look: fr, box: [0.05, 0.05] });
          b.add(cbox(0.08, 0.06, 0.08, 0.01), fr, { p: [xr - e * 0.04, seatY(i) - 0.1, zRow(i) - 0.12] });
        }
        for (const dy of [0.95, 0.5]) frameRail(b, { pts: [[xr, seatY(0) + dy, zRow(0) - 0.12], [xr, seatY(N - 1) + dy, zRow(N - 1) - 0.12], [xr, yTop + dy * 1.05, zb]], look: fr, box: [0.045, 0.045] });
      }
      railing(b.at({ p: [0, yTop, zb] }), { len: W - 0.2, h: 1, look: fr, posts: 6, balusters: true });
      for (const e of [-1, 1]) b.add(rbox(0.09, 0.09, 0.09, 0.02), cap, { p: [e * 2.93, yTop + 1.05, zb] });
    }
  },
  carnivalBooth: {
    desc: "Carnival game booth, 2.7 x 3.2 x 2 m: striped counter with a wooden top, candy-striped posts, braced arched sign board with marquee bulbs and a label, striped scalloped awning on an iron frame, back wall with prize shelves of plush toys, hanging big prizes, operator stool; each colourway has its own game: red milk-bottle pyramid, blue ring toss (bottle crate, rings), green balloon darts (balloon board, darts), purple high striker (4.5 m tower with bell, puck, pad and mallet beside the booth, 3.8 m wide overall)",
    category: "buildings",
    tags: ["carnival", "booth", "fair", "midway", "game", "ring toss", "balloon darts", "prize", "funfair", "stall"],
    variants: ["red", "blue", "green", "purple"],
    slots: { main: "paint.primary", stripe: "paint.white", trim: "paint.accent", wood: "wood.light", back: "paint.white", awning: "fabric.primary", awningStripe: "fabric.light", signBg: "paint.white" },
    anchors: ["top", "shelf0", "shelf1", "label"],
    params: { sign: 'sign text (default "WIN A PRIZE")' },
    budget: "large",
    gallery: { blue: { variant: "blue", params: { sign: "RING TOSS" } }, green: { variant: "green", params: { sign: "DARTS" } }, purple: { variant: "purple", params: { sign: "HIGH STRIKER" }, theme: "neonNight" } },
    build(c) {
      const b = c.b;
      const W = 2.4, D = 1.5, CH = 1.05, RH = 2.35;
      const hue = BOOTH[c.variant] ?? BOOTH.red;
      const main = c.m("main", hue);
      const stripe = c.m("stripe");
      const trim = c.m("trim");
      const wood = c.m("wood");
      const awning = c.m("awning", typeof hue === "number" ? M(hue, "cloth") : void 0);
      const purple = c.variant === "purple";
      const back = c.m("back", purple ? M(10125263, "matte") : void 0);
      const panelStripe = purple && !c.overridden("stripe") ? M(15655674, "satin") : stripe;
      const awnStripe = c.m("awningStripe", purple ? M(15655674, "cloth") : void 0);
      b.add(rbox(W, CH, 0.08, 0.015), main, { p: [0, CH / 2, D / 2 - 0.04] });
      const ns = 9;
      for (let k = 1; k < ns; k += 2) b.add(rbox(W / ns - 0.01, CH - 0.24, 0.012, 4e-3), panelStripe, { p: [-W / 2 + (k + 0.5) * W / ns, CH / 2 + 0.02, D / 2 + 4e-3] });
      b.add(rbox(W + 0.02, 0.1, 0.1, 0.015), trim, { p: [0, 0.05, D / 2 - 0.03] });
      b.add(rbox(W, 0.05, 0.02, 6e-3), trim, { p: [0, CH - 0.06, D / 2 + 6e-3] });
      b.add(rbox(W + 0.12, 0.05, 0.5, 0.015), wood, { p: [0, CH + 0.025, D / 2 - 0.17] });
      b.mark("top", [0, CH + 0.05, D / 2 - 0.15]);
      for (const s of [-1, 1]) {
        b.add(rbox(0.06, CH, D - 0.08, 0.012), main, { p: [s * (W / 2 - 0.03), CH / 2, -0.04] });
        b.add(rbox(0.05, RH - CH, D * 0.55, 0.012), main, { p: [s * (W / 2 - 0.025), CH + (RH - CH) / 2, -D / 2 + D * 0.275] });
        bandedPole(b.at({ p: [s * (W / 2 - 0.05), CH + 0.05, D / 2 - 0.06] }), 0.045, RH - CH - 0.05, 9, panelStripe, main);
        const xo = s * (W / 2 + 4e-3);
        for (let k = 0; k < 4; k++) b.add(rbox(0.012, CH - 0.26, 0.13, 4e-3), panelStripe, { p: [xo, CH / 2 + 0.02, -D / 2 + 0.2 + k * 0.34] });
        for (let k = 0; k < 2; k++) b.add(rbox(0.012, RH - CH - 0.2, 0.13, 4e-3), panelStripe, { p: [xo, CH + (RH - CH) / 2, -D / 2 + 0.2 + k * 0.32] });
        b.add(rbox(0.07, RH, 0.07, 0.012), trim, { p: [s * (W / 2 - 0.02), RH / 2, -D / 2 + 0.02] });
        b.add(rbox(0.07, RH - CH, 0.05, 0.012), trim, { p: [s * (W / 2 - 0.02), CH + (RH - CH) / 2, -D / 2 + D * 0.55 - 0.02] });
        b.add(rbox(0.065, 0.07, D - 0.06, 0.012), trim, { p: [s * (W / 2 - 0.02), CH - 0.035, -0.03] });
      }
      b.add(rbox(W, RH, 0.06, 0.015), back, { p: [0, RH / 2, -D / 2 + 0.03] });
      const zB = -D / 2 - 4e-3;
      for (const x of [-0.9, -0.55, 0.55, 0.9]) b.add(rbox(0.16, RH - 0.3, 0.012, 4e-3), panelStripe, { p: [x, RH / 2, zB] });
      b.add(rbox(0.82, 1.98, 0.03, 8e-3), trim, { p: [0, 0.99, -D / 2 - 0.012] });
      b.add(rbox(0.7, 1.9, 0.03, 8e-3), main, { p: [0, 0.95, -D / 2 - 0.03] });
      for (const y of [0.5, 1.4]) b.add(rbox(0.52, 0.6, 0.012, 4e-3), panelStripe, { p: [0, y, -D / 2 - 0.05] });
      b.add(sphere(0.03, 10, 6), "metal.brass", { p: [0.26, 1, -D / 2 - 0.07] });
      b.add(rbox(W + 0.02, 0.08, 0.03, 0.01), trim, { p: [0, RH - 0.04, -D / 2 - 0.015] });
      b.add(rbox(W + 0.12, 0.07, D + 0.08, 0.015), main, { p: [0, RH + 0.035, 0] });
      const plush = ["fabric.primary", "fabric.secondary", "fabric.accent", "foliage.flower", "fabric.light", "fabric.denim"];
      const game = c.variant;
      const toy = (x, y, z, s, lk) => {
        const f = b.at({ p: [x, y, z], s });
        f.add(sphere(0.07, 10, 7).scale(1, 1.1, 0.9), lk, { p: [0, 0.075, 0] });
        f.add(sphere(0.055, 10, 7), lk, { p: [0, 0.19, 0.01] });
        for (const e of [-1, 1]) f.add(sphere(0.022, 8, 6), lk, { p: [e * 0.04, 0.24, 0] });
        for (const e of [-1, 1]) f.add(sphere(0.026, 8, 6), lk, { p: [e * 0.075, 0.09, 0.03] });
        f.add(sphere(0.02, 8, 6), "fabric.light", { p: [0, 0.175, 0.06] });
        for (const e of [-1, 1]) f.add(sphere(9e-3, 6, 4), "ink", { p: [e * 0.022, 0.205, 0.058] });
      };
      for (let j = 0; j < 2; j++) {
        const y = game === "green" ? j ? 1.88 : 1.12 : 1.3 + j * 0.5;
        b.add(rbox(W - 0.2, 0.035, j === 0 && game === "green" ? 0.12 : 0.28, 8e-3), wood, { p: [0, y, -D / 2 + (j === 0 && game === "green" ? 0.12 : 0.2)] });
        b.mark(`shelf${j}`, [0, y + 0.018, -D / 2 + 0.2]);
        if (j === 0 && game === "green") continue;
        for (let k = 0; k < 5; k++) toy(-0.84 + k * 0.42, y + 0.018, -D / 2 + 0.2, 1.25 + c.rnd() * 0.3, plush[(k + j * 2) % plush.length]);
      }
      for (const x of [-0.8, 0.8]) {
        b.add(rod([x, RH - 0.02, D / 2 - 0.25], [x, RH - 0.2, D / 2 - 0.25], 4e-3, 4e-3, 4), "paper.kraft");
        toy(x, RH - 0.55, D / 2 - 0.25, 1.4, plush[x > 0 ? 2 : 0]);
      }
      if (game === "green") {
        b.add(rbox(W - 0.3, 0.62, 0.03, 0.01), "cardboard", { p: [0, 1.46, -D / 2 + 0.075] });
        const bl = ["fabric.primary", "paint.accent", "fabric.denim", "foliage.flower", "paint.secondary"];
        for (let r = 0; r < 3; r++)
          for (let k = 0; k < 8; k++) {
            const x = -0.92 + k * 0.263 + r % 2 * 0.13;
            if (x > 0.98) continue;
            b.add(sphere(0.085, 10, 8).scale(1, 1.2, 0.9), bl[(k + r * 2) % 5], { p: [x, 1.24 + r * 0.2, -D / 2 + 0.17] });
          }
        for (let k = 0; k < 3; k++) {
          const x = -0.3 + k * 0.12;
          b.add(rod([x, CH + 0.065, D / 2 - 0.2], [x + 0.02, CH + 0.065, D / 2 - 0.4], 6e-3, 6e-3, 5), "metal.steel");
          b.add(cbox(0.03, 2e-3, 0.05, 1e-3), plush[k], { p: [x + 0.02, CH + 0.07, D / 2 - 0.42] });
        }
      } else if (game === "blue") {
        b.add(rbox(W - 0.4, 0.06, 0.8, 0.01), wood, { p: [0, CH - 0.02, -0.25] });
        b.add(rbox(W - 0.4, CH - 0.05, 0.04, 0.01), wood, { p: [0, (CH - 0.05) / 2, 0.13] });
        const bottle = lathe([[0, 0], [0.035, 0], [0.037, 0.1], [0.03, 0.15], [0.012, 0.2], [0.012, 0.25], [0, 0.25]], 8, 40);
        const glassL = ["glass.tinted", "glass.amber", "glass.clear"];
        for (let r = 0; r < 4; r++) for (let k = 0; k < 9; k++) b.add(bottle.clone(), glassL[(k + r) % 3], { p: [-0.88 + k * 0.22 + r % 2 * 0.11, CH + 0.01, -0.55 + r * 0.18] });
        for (let k = 0; k < 5; k++) b.add(torus(0.07, 0.012, 6, 16).rotateX(PI / 2), k % 2 ? "paint.accent" : "fabric.primary", { p: [0.55, CH + 0.065 + k * 0.024, D / 2 - 0.18] });
      } else if (game === "purple") {
        const tx = W / 2 + 0.55, tz = 0.1;
        b.add(rbox(0.7, 0.18, 0.7, 0.02), wood, { p: [tx, 0.09, tz] });
        b.add(rbox(0.36, 0.1, 0.36, 0.02), "paint.dark", { p: [tx, 0.23, tz + 0.12] });
        b.add(rbox(0.26, 0.04, 0.26, 0.01), "fabric.primary", { p: [tx, 0.3, tz + 0.12] });
        b.add(rbox(0.22, 4.2, 0.12, 0.015), main, { p: [tx, 0.18 + 2.1, tz - 0.1] });
        for (let k = 0; k < 10; k++) b.add(rbox(0.18, 0.3, 8e-3, 3e-3), k % 3 === 0 ? trim : k % 3 === 1 ? panelStripe : "fabric.primary", { p: [tx, 0.55 + k * 0.38, tz - 0.036] });
        b.add(rod([tx, 0.35, tz + 0.05], [tx, 4.3, tz + 0.05], 8e-3, 8e-3, 6), "metal.steel");
        b.add(cyl(0.05, 0.12, 12), "paint.accent", { p: [tx, 1.6, tz + 0.05] });
        b.add(lathe([[0, 0], [0.16, 0], [0.15, 0.04], [0.12, 0.16], [0.06, 0.24], [0, 0.25]], 16, 40), "metal.gold", { p: [tx, 4.2, tz + 0.05] });
        b.add(rbox(0.1, 0.12, 0.2, 0.01), main, { p: [tx, 4.44, tz - 0.05] });
        for (const e of [-1, 1]) b.add(rod([tx, 0.5, tz - 0.16], [tx + e * 0.3, 0.18, tz - 0.45], 0.02, 0.02, 6), wood);
        for (let k = 0; k < 5; k++) bulb(b, [tx, 0.7 + k * 0.8, tz + 5e-3], M(16766314, "glow"), 0.028);
        b.add(rod([tx - 0.3, 0.02, tz + 0.5], [tx - 0.24, 1, tz + 0.42], 0.02, 0.02, 8), wood);
        b.add(rbox(0.32, 0.14, 0.14, 0.02), "wood.dark", { p: [tx - 0.24, 1.05, tz + 0.42], r: [0.08, 0, -0.06] });
      } else {
        for (const [x, y] of [[-0.2, 0], [0, 0], [0.2, 0], [-0.1, 0.17], [0.1, 0.17], [0, 0.34]]) b.add(lathe([[0, 0], [0.06, 0], [0.065, 0.1], [0.04, 0.15], [0.03, 0.17], [0, 0.17]], 10, 40), "ceramic.white", { p: [x + 0.3, CH + 0.05 + y, D / 2 - 0.2] });
        b.add(lathe([[0, 0], [0.1, 0], [0.13, 0.18], [0, 0.18]], 12, 40), "metal.brushed", { p: [-0.6, CH + 0.05, D / 2 - 0.2] });
        for (let k = 0; k < 4; k++) b.add(sphere(0.045, 8, 6), "paint.secondary", { p: [-0.6 + (k - 1.5) * 0.05, CH + 0.22, D / 2 - 0.2 + k % 2 * 0.03] });
      }
      b.add(cyl(0.16, 0.04, 12), wood, { p: [0.75, 0.62, -0.25] });
      for (let k = 0; k < 3; k++) b.add(rod([0.75, 0.62, -0.25], [0.75 + 0.15 * Math.cos(k * TAU / 3), 0.04, -0.25 + 0.15 * Math.sin(k * TAU / 3)], 0.012, 0.012, 5), "metal.dark");
      b.add(rbox(W - 0.1, 0.04, D - 0.1, 0.01), "wood.mid", { p: [0, 0.02, -0.02] });
      b.add(rbox(0.5, 0.35, 0.4, 0.015), "cardboard", { p: [-0.75, 0.215, -D / 2 + 0.26] });
      const sw = W + 0.3;
      const shp = new Shape();
      shp.moveTo(-sw / 2, 0);
      shp.lineTo(sw / 2, 0);
      shp.lineTo(sw / 2, 0.45);
      for (let t = 1; t <= 16; t++) shp.lineTo(sw / 2 - t / 16 * sw, 0.45 + 0.28 * Math.sin(PI * t / 16));
      shp.closePath();
      const sy = RH + 0.07, sz = D / 2 - 0.03;
      b.add(extrude(shp, 0.12, { bevel: 0.012 }), main, { p: [0, sy, sz - 0.06] });
      b.add(extrude(shp, 0.04, { bevel: 6e-3 }).scale(1.04, 1.1, 1), trim, { p: [0, sy - 0.02, sz - 0.1] });
      for (const x of [-0.8, -0.4, 0, 0.4, 0.8]) b.add(rbox(0.14, 0.4 + 0.25 * Math.cos(x / sw * PI), 0.012, 4e-3), panelStripe, { p: [x, sy + 0.25, sz - 0.106] });
      for (const e of [-1, 1]) strut(b, [e * 0.7, sy + 0.4, sz - 0.12], [e * 0.7, sy, sz - 0.62], 0.05, trim);
      labelPlate(b.at({ p: [0, sy + 0.3, sz + 0.042] }), { w: 1.9, h: 0.34, text: c.param("sign", "WIN A PRIZE"), bg: c.overridden("signBg") ? c.slot("signBg") : 16182482, fg: 2759444, plate: false });
      const bulbL = M(16766314, "glow");
      for (let t = 1; t < 14; t++) {
        const u = t / 14;
        bulb(b, [(sw / 2 - u * sw) * 0.93, sy + 0.45 + 0.28 * Math.sin(PI * u) - 0.065, sz + 0.07], bulbL, 0.032);
      }
      for (let t = 0; t < 10; t++) bulb(b, [-sw / 2 + 0.12 + t * (sw - 0.24) / 9, sy + 0.07, sz + 0.07], bulbL, 0.032);
      const run = 0.55, drop = 0.24;
      const len = Math.hypot(run, drop);
      const tilt = -(PI / 2 - Math.atan2(drop, run));
      cloth(b.at({ p: [0, RH - 0.02, D / 2 + 0.06], r: [tilt, 0, 0] }), { w: W + 0.14, h: len, look: awning, look2: awnStripe, stripes: 8, res: [32, 4] });
      cloth(b.at({ p: [0, RH - 0.02 - drop, D / 2 + 0.06 + run] }), { w: W + 0.14, h: 0.2, look: awning, look2: awnStripe, stripes: 8, scallops: 8, scallopDepth: 0.07, res: [48, 3], trim });
      b.add(rod([-(W + 0.14) / 2, RH - 0.03 - drop, D / 2 + 0.05 + run], [(W + 0.14) / 2, RH - 0.03 - drop, D / 2 + 0.05 + run], 0.014, 0.014, 6), "metal.dark");
      for (const e of [-1, 1]) {
        b.add(rod([e * (W / 2 - 0.05), RH - 0.55, D / 2 - 0.01], [e * (W / 2 + 0.05), RH - 0.04 - drop, D / 2 + 0.05 + run], 0.014, 0.014, 6), "metal.dark");
        b.add(rod([e * (W / 2 + 0.05), RH - 0.02, D / 2 + 0.05], [e * (W / 2 + 0.05), RH - 0.04 - drop, D / 2 + 0.05 + run], 0.012, 0.012, 6), "metal.dark");
      }
    }
  },
  dock: {
    desc: "Dock: lake pier (1.9 x 1.3 x 6.4 m, grained planks on stringers and wet posts, cleats moor0..3, end ladder, lifebuoy post) or a Venetian canal landing (stone platform with marble trim, steps into the water, striped mooring poles and a bollard); y = 0 is the water line",
    category: "buildings",
    tags: ["dock", "pier", "jetty", "landing", "lake", "canal", "fishing", "boat", "mooring", "harbour"],
    variants: ["lake", "canal"],
    slots: { deck: "wood.mid", post: "wood.dark", metal: "metal.iron", stone: "stone.light", trim: "stone.marble", pole: "paint.white", poleBand: "paint.secondary" },
    anchors: ["moor0", "moor1", "moor2", "moor3", "steps", "top"],
    budget: "large",
    gallery: { canal: { variant: "canal", theme: "venetian" } },
    build(c) {
      const b = c.b;
      const metal = c.m("metal");
      if (c.variant === "canal") {
        const stone = c.m("stone"), trimL = c.m("trim");
        const H = 0.6, SW = 3.4, PD = 1.8, RUN = 0.36, NS = 3;
        const wet = (g, h) => tint(g, (_x, y) => y + h / 2 < 0.18 ? [0.42, 0.52, 0.4] : y + h / 2 < 0.24 ? [0.72, 0.78, 0.68] : 1);
        const blk = (w, h, d, p, seed) => {
          const lo = Math.min(h, 0.24);
          b.add(wet(stoneBox(w, lo, d, seed, 0.3), lo), stone, { p: [p[0], lo / 2, p[2]] });
          if (h > lo + 0.01) b.add(stoneBox(w, h - lo, d, seed + 5, 0.3), stone, { p: [p[0], lo + (h - lo) / 2, p[2]] });
        };
        blk(SW, H, PD, [0, 0, -PD / 2], c.seed);
        b.add(rbox(SW + 0.04, 0.06, 0.2, 0.015), trimL, { p: [0, H + 0.03, -PD + 0.1] });
        for (const s of [-1, 1]) b.add(rbox(0.2, 0.06, PD - 0.2, 0.015), trimL, { p: [s * (SW / 2 - 0.08), H + 0.03, -PD / 2 - 0.1] });
        for (let k = 1; k <= NS; k++) {
          const h = H - k * (H / (NS + 1));
          blk(SW, h, RUN, [0, 0, (k - 0.5) * RUN], c.seed + k * 11);
          b.add(rbox(SW + 0.02, 0.045, 0.07, 0.012), trimL, { p: [0, h + 0.0225, k * RUN - 0.035] });
        }
        b.add(rbox(SW + 0.02, 0.045, 0.07, 0.012), trimL, { p: [0, H + 0.0225, -0.035] });
        b.mark("steps", [0, H / (NS + 1), NS * RUN - 0.15]);
        for (const sx of [-1, 1]) {
          const xf = sx * (SW / 2 + 4e-3);
          b.add(rbox(0.02, 0.1, 0.1, 8e-3), metal, { p: [xf, 0.42, -0.9] });
          b.add(rod([xf, 0.42, -0.9], [xf + sx * 0.04, 0.42, -0.9], 0.012, 0.012, 6), metal);
          b.add(torus(0.075, 0.012, 6, 16).rotateY(PI / 2), metal, { p: [xf + sx * 0.045, 0.35, -0.9] });
        }
        for (const x of [-1.2, 1.2]) {
          b.add(rbox(0.09, 0.08, 0.02, 8e-3), metal, { p: [x, H - 0.06, 4e-3] });
          b.add(torus(0.05, 0.01, 6, 14).rotateX(-0.9), metal, { p: [x, H - 0.1, 0.03] });
        }
        const poles = [[-1.3, 1.65], [0.25, 2.15], [1.45, 1.65]];
        poles.forEach(([px, pz], i) => {
          bandedPole(b.at({ p: [px, 0, pz] }), 0.1, 3, 9, c.m("pole"), c.m("poleBand"));
          b.add(lathe([[0, 0], [0.13, 0], [0.13, 0.05], [0.06, 0.22], [0, 0.3]], 12, 40), "metal.gold", { p: [px, 3, pz] });
          b.add(torus(0.105, 0.018, 6, 14).rotateX(PI / 2), "paper.kraft", { p: [px, 2.62, pz] });
          b.mark(`moor${i}`, [px, 0.9, pz + 0.1]);
        });
        for (let i = 0; i < 2; i++) {
          const [ax, az] = poles[i], [bx, bz] = poles[i + 1];
          const dl = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / dl, uz = (bz - az) / dl;
          rope(b, { a: [ax + ux * 0.11, 2.62, az + uz * 0.11], b: [bx - ux * 0.11, 2.62, bz - uz * 0.11], sag: 0.32, r: 0.022, look: "paper.kraft", twist: 3, seg: 18 });
        }
        b.add(lathe([[0, 0], [0.16, 0], [0.13, 0.28], [0.19, 0.4], [0.17, 0.47], [0, 0.5]], 14, 40), trimL, { p: [1.35, H, -0.8] });
        b.add(torus(0.155, 0.02, 6, 16).rotateX(PI / 2), "paper.kraft", { p: [1.35, H + 0.2, -0.8] });
        b.mark("moor3", [1.35, H + 0.35, -0.8]);
        b.mark("top", [0, H, -0.9]);
        return;
      }
      const L = 6, Wd = 1.8, DY = 0.55;
      const n = 30;
      const pitch = L / n;
      for (let k = 0; k < n; k++) {
        const r = c.rnd();
        const tf = r < 0.2 ? [0.82, 0.84, 0.86] : r < 0.4 ? [1.08, 0.98, 0.86] : r < 0.55 ? [0.78, 0.72, 0.66] : [0.95 + c.rnd() * 0.08, 0.95, 0.93];
        const g = tint(board(Wd + (c.rnd() - 0.5) * 0.04, 0.04, pitch - 0.018, c.seed + k, "x", 4), () => tf);
        b.add(g, c.m("deck"), { p: [(c.rnd() - 0.5) * 0.02, DY - 0.02, -L / 2 + (k + 0.5) * pitch] });
      }
      for (const s of [-1, 1]) b.add(rbox(0.08, 0.18, L, 0.012), c.m("post"), { p: [s * 0.7, DY - 0.13, 0] });
      const wetPost = (x, z, h) => {
        const g = lathe([[0.1, 0], [0.1, 0.18], [0.1, 0.3], [0.1, h], [0, h]], 10, 40);
        tint(g, (_x, y) => y < 0.25 ? [0.6, 0.72, 0.64] : 1);
        b.add(g, c.m("post"), { p: [x, 0, z] });
      };
      for (const z of [-L / 2 + 0.15, -1, 1, L / 2 - 0.15]) {
        for (const s of [-1, 1]) {
          const tall = z > 2.5 && s < 0;
          wetPost(s * 0.85, z, tall ? 1.3 : z > 2.5 ? 0.95 : DY - 0.04);
          if (z > 2.5 && !tall) b.add(rbox(0.24, 0.05, 0.24, 0.015), metal, { p: [s * 0.85, 0.975, z] });
        }
        b.add(rod([-0.85, 0.08, z + 0.1], [0.85, DY - 0.12, z + 0.1], 0.045, 0.045, 6), c.m("post"));
        b.add(rod([0.85, 0.08, z - 0.1], [-0.85, DY - 0.12, z - 0.1], 0.045, 0.045, 6), c.m("post"));
      }
      const zs = [-L / 2 + 0.15, -1, 1, L / 2 - 0.15];
      for (const s of [-1, 1])
        for (let i = 0; i < zs.length - 1; i++) {
          const x = s * 0.96;
          b.add(rod([x, 0.1, zs[i] + 0.1], [x, DY - 0.14, zs[i + 1] - 0.1], 0.042, 0.042, 6), c.m("post"));
          b.add(rod([x, DY - 0.14, zs[i] + 0.1], [x, 0.1, zs[i + 1] - 0.1], 0.042, 0.042, 6), c.m("post"));
        }
      [[0.82, -1], [-0.82, -1], [0.82, 2.4], [-0.82, 2.4]].forEach(([x, z], i) => {
        b.add(rbox(0.05, 0.03, 0.08, 8e-3), metal, { p: [x, DY + 0.015, z] });
        b.add(rbox(0.04, 0.035, 0.24, 0.015), metal, { p: [x, DY + 0.05, z] });
        b.mark(`moor${i}`, [x, DY + 0.06, z]);
      });
      const zE = L / 2 + 0.06;
      for (const s of [-1, 1]) {
        const x = 0.45 + s * 0.2;
        b.add(sweep([[x, 0, zE], [x, DY + 0.4, zE], [x, DY + 0.68, zE - 0.12], [x, DY, zE - 0.36]], 0.022, { seg: 20, radial: 8 }), "metal.steel");
      }
      for (let y = 0.1; y < DY; y += 0.22) b.add(rod([0.25, y, zE], [0.65, y, zE], 0.016, 0.016, 6), "metal.steel");
      b.mark("steps", [0.45, DY, L / 2 - 0.1]);
      for (let k = 0; k < 4; k++) {
        const g = torus(0.28, 0.065, 8, 10, PI / 2).rotateZ(k * PI / 2).rotateY(PI / 2);
        b.add(g, k % 2 ? "paint.primary" : "paint.white", { p: [-0.71, 0.92, L / 2 - 0.37] });
      }
      b.add(rod([-0.8, 1.22, L / 2 - 0.2], [-0.71, 1.24, L / 2 - 0.37], 0.014, 0.014, 5), metal);
      b.mark("top", [0, DY, 0]);
    }
  },
  bridge: {
    desc: "Bridge along X: rope bridge (8 m span, sagging plank deck, hand ropes and suspenders, log posts on rock abutments), Venetian stone canal bridge (9.2 m, brick-coursed spandrels and parapets, marble voussoir ring with a raised keystone, dark soffit, stepped deck with marble nosings) or a 10 m cambered timber beam bridge for a cliff gap (two stringers on rock abutments, knee braces, cross beams, braced timber rails)",
    category: "buildings",
    tags: ["bridge", "rope bridge", "canal", "venice", "crossing", "river", "gorge", "cliff", "zipline", "walkway"],
    variants: ["rope", "stone", "cliff"],
    slots: { wood: "wood.mid", post: "wood.dark", rope: "paper.kraft", stone: "stone.brick", trim: "stone.marble", rock: "stone.light" },
    anchors: ["deck", "standOn", "end0", "end1"],
    budget: "large",
    gallery: { stone: { variant: "stone", theme: "venetian" }, cliff: { variant: "cliff" } },
    build(c) {
      const b = c.b;
      const wood = c.m("wood");
      const post = c.m("post");
      const ropeL = c.m("rope");
      if (c.variant === "stone") {
        const L2 = 4.6, Wd2 = 2.8, AR = 2.6, AH = 1.5, CR = 2.3, N = 8;
        const run = (L2 - 0.6) / N, rise = (CR - 0.3) / N;
        const sh = new Shape();
        sh.moveTo(-L2, 0);
        sh.lineTo(-AR, 0);
        for (let i = 1; i < 24; i++) {
          const a = PI * (1 - i / 24);
          sh.lineTo(AR * Math.cos(a), AH * Math.sin(a));
        }
        sh.lineTo(AR, 0);
        sh.lineTo(L2, 0);
        sh.lineTo(L2, 0.3);
        for (let k = 1; k <= N; k++) {
          const x = L2 - k * run;
          sh.lineTo(x, 0.3 + (k - 1) * rise);
          sh.lineTo(x, 0.3 + k * rise);
        }
        for (let k = N; k >= 1; k--) {
          const x = -(L2 - k * run);
          sh.lineTo(x, 0.3 + k * rise);
          sh.lineTo(x, 0.3 + (k - 1) * rise);
        }
        sh.lineTo(-L2, 0.3);
        sh.closePath();
        b.add(extrude(sh, Wd2, { bevel: 0.015, bevelSegs: 1 }), c.m("rock"));
        const topY = (ax) => ax >= L2 ? 0.3 : ax < L2 - N * run ? CR : 0.3 + Math.floor((L2 - ax) / run + 1e-6) * rise;
        const outsideArch = (x, y) => (x / AR) ** 2 + (y / AH) ** 2 >= 1;
        const keep = (xa, ya, xb, yb) => outsideArch(xa, ya) && outsideArch(xb, ya) && outsideArch(xa, yb) && outsideArch(xb, yb) && yb <= Math.min(topY(Math.abs(xa)), topY(Math.abs(xb))) - 0.01;
        for (const sz of [-1, 1]) b.add(brickSkin(-L2 + 0.02, L2 - 0.02, 0.02, CR, sz * (Wd2 / 2 + 0.022), sz, 0.42, 0.15, 0.025, keep, c.seed + sz, 0.38), c.m("stone"));
        {
          const pos = [];
          const col = [];
          const NA = 24, NZ = 4;
          const P = (i, j) => {
            const a = PI * i / NA;
            const z = -Wd2 / 2 - 0.01 + (Wd2 + 0.02) * j / NZ;
            const f2 = 0.62 - 0.3 * Math.sin(a) * (1 - Math.abs(2 * j / NZ - 1) * 0.5);
            return [(AR - 6e-3) * Math.cos(a), (AH - 6e-3) * Math.sin(a), z, f2];
          };
          for (let i = 0; i < NA; i++)
            for (let j = 0; j < NZ; j++) {
              const q = [P(i, j), P(i + 1, j + 1), P(i + 1, j), P(i, j), P(i, j + 1), P(i + 1, j + 1)];
              for (const [x, y, z, f2] of q) {
                pos.push(x, y, z);
                col.push(f2, f2, f2);
              }
            }
          const g = new BufferGeometry();
          g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
          g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
          g.computeVertexNormals();
          b.add(g, c.m("stone"));
        }
        const NV = 15, RT2 = 0.3;
        for (let i = 0; i < NV; i++) {
          const key = i === (NV - 1) / 2;
          const a0 = PI * i / NV + 6e-3, a1 = PI * (i + 1) / NV - 6e-3;
          const ro = key ? RT2 + 0.26 : RT2;
          const vs = new Shape();
          vs.moveTo(AR * Math.cos(a0), AH * Math.sin(a0));
          for (let t = 1; t <= 3; t++) {
            const a = a0 + (a1 - a0) * t / 3;
            vs.lineTo(AR * Math.cos(a), AH * Math.sin(a));
          }
          const kx = key ? 0.05 : 0;
          vs.lineTo((AR + ro) * Math.cos(a1) - kx, (AH + ro) * Math.sin(a1));
          vs.lineTo((AR + ro) * Math.cos(a0) + kx, (AH + ro) * Math.sin(a0));
          vs.closePath();
          const sh2 = 0.88 + 0.12 * hsh(i, 2, c.seed);
          b.add(tint(extrude(vs, Wd2 + (key ? 0.16 : 0.04), { bevel: 0.012, bevelSegs: 1 }), () => sh2), c.m("trim"));
        }
        for (const e of [-1, 1]) b.add(rbox(0.5, 0.12, Wd2 + 0.06, 0.02), c.m("trim"), { p: [e * (AR + 0.15), 0.06, 0] });
        for (let k = 1; k <= N; k++) for (const s of [-1, 1]) b.add(rbox(0.07, 0.05, Wd2 - 0.5, 0.012), c.m("trim"), { p: [s * (L2 - k * run + 0.035), 0.3 + k * rise - 0.022, 0] });
        const f = (x) => Math.abs(x) < 0.6 ? CR : 0.3 + (L2 - Math.abs(x)) / (L2 - 0.6) * (CR - 0.3);
        const par = new Shape();
        const xsP = [];
        for (let i = 0; i <= 24; i++) xsP.push(-L2 + 0.35 + i / 24 * (2 * L2 - 0.7));
        xsP.forEach((x, i) => i ? par.lineTo(x, f(x) + 0.95) : par.moveTo(x, f(x) + 0.95));
        for (let i = xsP.length - 1; i >= 0; i--) par.lineTo(xsP[i], Math.max(0.02, f(xsP[i]) - 0.55));
        par.closePath();
        for (const s of [-1, 1]) {
          const zc = s * (Wd2 / 2 - 0.125 + 0.03);
          b.add(extrude(par, 0.25, { bevel: 0.01, bevelSegs: 1 }), c.m("rock"), { p: [0, 0, zc] });
          const xl = xsP[0], xr = xsP[xsP.length - 1];
          const keepP = (xa, ya, xb, yb) => xa > xl + 0.02 && xb < xr - 0.02 && ya >= Math.max(0.03, Math.max(f(xa), f(xb)) - 0.53) && yb <= Math.min(f(xa), f(xb)) + 0.93;
          for (const face of [1, -1]) b.add(brickSkin(xl, xr, 0, CR + 1, zc + face * s * 0.142, face * s, 0.42, 0.15, 0.025, keepP, c.seed + 9 + face, 0.38), c.m("stone"));
          b.add(sweep(xsP.map((x) => [x, f(x) + 0.98, zc]), () => [0.17, 0.05], { seg: 48, radial: 8 }), c.m("trim"));
          for (const e of [-1, 1]) {
            b.add(rbox(0.36, 1.35, 0.36, 0.03), c.m("trim"), { p: [e * (L2 - 0.2), 0.3 + 0.675, s * (Wd2 / 2 - 0.1)] });
            b.add(rbox(0.44, 0.08, 0.44, 0.02), c.m("trim"), { p: [e * (L2 - 0.2), 1.69, s * (Wd2 / 2 - 0.1)] });
            b.add(rbox(0.42, 0.1, 0.42, 0.02), c.m("trim"), { p: [e * (L2 - 0.2), 0.35, s * (Wd2 / 2 - 0.1)] });
            b.add(lathe([[0, 0], [0.13, 0], [0.13, 0.04], [0.06, 0.08], [0.11, 0.2], [0.04, 0.32], [0, 0.34]], 12, 40), c.m("trim"), { p: [e * (L2 - 0.2), 1.73, s * (Wd2 / 2 - 0.1)] });
          }
        }
        b.mark("deck", [0, CR, 0]);
        b.mark("standOn", [0, CR, 0]);
        b.mark("end0", [-L2 + 0.2, 0.3, 0]);
        b.mark("end1", [L2 - 0.2, 0.3, 0]);
        return;
      }
      if (c.variant === "cliff") {
        const S2 = 10, Wd2 = 1.3, AB = 1.3, BH = 0.3, C = 0.18;
        const yB = (x) => AB + 0.06 + BH + C * (1 - (x / (S2 / 2)) ** 2);
        const dyB = (x) => -2 * C * x / (S2 / 2) ** 2;
        const top = (x) => yB(x) + 0.05;
        const iron = c.m("metal.iron");
        for (const s of [-1, 1]) {
          b.add(stoneBox(1.5, AB, 2.2, c.seed + s, 0.3, 0.3), c.m("rock"), { p: [s * (S2 / 2 + 0.15), AB / 2, 0] });
          b.add(stoneBox(0.55, 0.42, 2, c.seed + 4 + s, 0.25, 0.3), c.m("rock"), { p: [s * (S2 / 2 - 0.85), 0.21, 0] });
          b.add(rbox(0.6, 0.06, 1.3, 0.015), "stone.dark", { p: [s * (S2 / 2 - 0.25), AB + 0.03, 0] });
          for (let k = 0; k < 4; k++) {
            const r = 0.22 + hsh(k, s, 4) * 0.2;
            b.add(blob(r, { seed: k * 2 + (s > 0 ? 9 : 1), amp: 0.3, detail: 1 }), c.m("rock"), { p: [s * (S2 / 2 + 0.15 + (k % 2 ? 0.45 : -0.2)), r * 0.6, (k < 2 ? 1 : -1) * (1.1 + r * 0.4)] });
          }
          b.add(blob([0.5, 0.25, 0.4], { seed: s > 0 ? 3 : 4, amp: 0.25, detail: 1 }), c.m("rock"), { p: [s * (S2 / 2 + 0.95), 0.2, 0.3] });
        }
        const NSeg = 10;
        for (const z of [-0.45, 0.45]) {
          for (let i = 0; i < NSeg; i++) {
            const xa = -S2 / 2 + i * S2 / NSeg, xb = xa + S2 / NSeg;
            strut(b, [xa - 0.01, yB(xa) - BH / 2, z], [xb + 0.01, yB(xb) - BH / 2, z], 0.16, post, BH);
          }
          for (const s of [-1, 1]) {
            const xc = s * (S2 / 2 - 0.85), xk = s * (S2 / 2 - 2.3);
            strut(b, [xc, 0.47, z], [xk, yB(xk) - BH - 0.02, z], 0.16, post);
            b.add(rbox(0.28, 0.05, 0.22, 0.01), iron, { p: [xc, 0.445, z] });
          }
        }
        for (const xk of [-(S2 / 2 - 2.3), S2 / 2 - 2.3]) b.add(rbox(0.18, 0.16, Wd2 + 0.1, 0.015), post, { p: [xk, yB(xk) - BH - 0.08, 0] });
        const n2 = 44;
        for (let k = 0; k < n2; k++) {
          const x = -S2 / 2 + 0.12 + k * (S2 - 0.24) / (n2 - 1);
          b.add(board(Wd2 + (c.rnd() - 0.5) * 0.1, 0.05, 0.2, c.seed + k, "z", 2), wood, { p: [x, top(x) - 0.025, 0], r: [0, (c.rnd() - 0.5) * 0.04, Math.atan(dyB(x))] });
        }
        for (const s of [-1, 1]) {
          const z = s * (Wd2 / 2 + 0.07);
          const px = [];
          for (let k = 0; k <= 5; k++) px.push(-S2 / 2 + 0.25 + k * (S2 - 0.5) / 5);
          for (const x of px) {
            b.add(rbox(0.15, 1.3, 0.15, 0.015), post, { p: [x, top(x) + 0.5, z] });
            b.add(rbox(0.17, 0.04, 0.17, 0.01), iron, { p: [x, top(x) + 1.17, z] });
          }
          for (let k = 0; k < 5; k++) {
            const xa = px[k], xb = px[k + 1];
            strut(b, [xa, top(xa) + 1.08, z], [xb, top(xb) + 1.08, z], 0.15, wood, 0.11);
            strut(b, [xa, top(xa) + 0.55, z], [xb, top(xb) + 0.55, z], 0.1, wood, 0.08);
            const up = k % 2 === 0;
            strut(b, [xa + 0.06, top(xa) + (up ? 0.08 : 0.5), z], [xb - 0.06, top(xb) + (up ? 0.5 : 0.08), z], 0.07, post, 0.08);
          }
        }
        b.mark("deck", [0, top(0), 0]);
        b.mark("standOn", [0, top(0), 0]);
        b.mark("end0", [-S2 / 2 + 0.3, top(S2 / 2 - 0.3), 0]);
        b.mark("end1", [S2 / 2 - 0.3, top(S2 / 2 - 0.3), 0]);
        return;
      }
      const S = 8, E = 1, SAG = 0.5, Wd = 1, RT = 2, RS = 0.45;
      const yD = (x) => E - SAG * (1 - (x / (S / 2)) ** 2);
      const yR = (x) => RT - RS * (1 - (x / (S / 2)) ** 2);
      for (const s of [-1, 1]) {
        b.add(stoneBox(0.9, 0.98, 1.8, c.seed + s, 0.3, 0.3), c.m("rock"), { p: [s * (S / 2 + 0.35), 0.49, 0] });
        for (let k = 0; k < 3; k++) {
          const r = 0.25 + hsh(k, s, 2) * 0.15;
          b.add(blob(r, { seed: k + (s > 0 ? 5 : 0), amp: 0.3, detail: 1 }), c.m("rock"), { p: [s * (S / 2 + 0.45 + (k - 1) * 0.25), r * 0.55, (k - 1) * 1.05] });
        }
        b.add(blob([0.45, 0.2, 0.7], { seed: s > 0 ? 8 : 9, amp: 0.25, detail: 1 }), c.m("rock"), { p: [s * (S / 2 + 0.35), 1, 0.1] });
        for (const z of [-0.6, 0.6]) {
          b.add(cyl(0.09, 2.2, 10), post, { p: [s * (S / 2 + 0.12), 0, z] });
          b.add(sphere(0.1, 10, 6).scale(1, 0.5, 1), post, { p: [s * (S / 2 + 0.12), 2.2, z] });
          const peg = [s * (S / 2 + 1.7), 0.22, z * 1.4];
          rope(b, { a: [s * (S / 2 + 0.12), RT + 0.05, z], b: peg, sag: 0.05, r: 0.016, look: ropeL, seg: 10 });
          b.add(rod([peg[0], 0, peg[2]], [peg[0] + s * 0.04, 0.3, peg[2]], 0.04, 0.03, 6), post);
          b.add(cyl(0.05, 0.04, 8), post, { p: [peg[0] + s * 0.04, 0.28, peg[2]] });
        }
        b.add(rod([s * (S / 2 + 0.12), 2.08, -0.6], [s * (S / 2 + 0.12), 2.08, 0.6], 0.07, 0.07, 8), post);
      }
      const n = 30;
      for (let k = 0; k < n; k++) {
        const x = -S / 2 + (k + 0.5) * S / n;
        const ang = Math.atan(2 * SAG * x / (S / 2) ** 2);
        b.add(board(Wd + (c.rnd() - 0.5) * 0.08, 0.04, 0.2, c.seed + k, "z", 2), wood, { p: [x, yD(x), 0], r: [0, 0, ang] });
        if (k % 2 === 0) for (const z of [-0.43, 0.43]) b.add(torus(0.035, 8e-3, 4, 8).rotateY(PI / 2), ropeL, { p: [x, yD(x) - 0.015, z] });
      }
      for (const z of [-0.43, 0.43]) {
        const pts = [];
        for (let i = 0; i <= 16; i++) {
          const x = -S / 2 - 0.1 + i / 16 * (S + 0.2);
          pts.push([x, yD(x) - 0.03, z]);
        }
        rope(b, { pts, r: 0.02, look: ropeL, seg: 48 });
      }
      for (const z of [-0.6, 0.6]) {
        const pts = [];
        for (let i = 0; i <= 16; i++) {
          const x = -S / 2 - 0.12 + i / 16 * (S + 0.24);
          pts.push([x, yR(x), z]);
        }
        rope(b, { pts, r: 0.022, look: ropeL, seg: 48 });
        for (let k = 1; k < 16; k++) {
          const x = -S / 2 + k * S / 16;
          b.add(rod([x, yD(x) - 0.03, z * 0.72], [x, yR(x), z], 8e-3, 8e-3, 4), ropeL);
        }
      }
      b.mark("deck", [0, yD(0) + 0.04, 0]);
      b.mark("standOn", [0, yD(0) + 0.04, 0]);
      b.mark("end0", [-S / 2, E + 0.02, 0]);
      b.mark("end1", [S / 2, E + 0.02, 0]);
    }
  },
  door: {
    desc: 'Interactive door in its frame (insert into a wall): panelled wood door with lever, keyhole plate and a red / green lock lamp on the casing, steel security door with keypad and a glazed vision panel, lab sliding door with keycard reader, glazed panel and hazard stripes, or a round bank-vault door in a gunmetal wall plate with bolts, chrome rims, spoked wheel and combination dial. Moving leaf is part "pivot" (hinge axis, or slider); states open and locked (lampLocked / lampOpen)',
    category: "buildings",
    tags: ["door", "escape room", "vault", "lab", "security", "lock", "gate", "heist", "haunted", "entrance"],
    variants: ["wood", "metal", "labSliding", "vault"],
    slots: { leaf: "wood.mid", frame: "paint.white", handle: "metal.brass", accent: "paint.accent" },
    anchors: ["pivot", "handle", "lock"],
    params: { sign: 'lab door sign text (default "LAB 01")' },
    budget: "large",
    states: {
      open: {
        desc: "open 0..1 (hinged doors swing away from the viewer, the vault swings out, the lab door slides left)",
        default: 0,
        range: [0, 1],
        apply: (obj, v, api) => {
          var _a;
          const p = obj.getObjectByName("pivot");
          if (!p) return;
          const t = Number(v);
          if (api.variant === "labSliding") p.position.x = ((_a = p.userData).x0 ?? (_a.x0 = p.position.x)) - t * 1.3;
          else p.rotation.y = (api.variant === "vault" ? 1.7 : 1.6) * t;
        }
      },
      locked: {
        desc: "locked: lock lamp red (true) or green (false)",
        default: true,
        apply: (obj, v) => {
          const a = obj.getObjectByName("lampLocked");
          const o = obj.getObjectByName("lampOpen");
          if (a) a.visible = !!v;
          if (o) o.visible = !v;
        }
      }
    },
    gallery: {
      metal: { variant: "metal" },
      labSliding: { variant: "labSliding", theme: "lab" },
      vault: { variant: "vault" },
      vaultOpen: { variant: "vault", state: { open: 0.75, locked: false } },
      woodOpen: { variant: "wood", state: { open: 0.6, locked: false } }
    },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const lamps = (f, p, r = 9e-3) => {
        f.part("lampLocked", { p }).add(sphere(r, 8, 6), "glow.bad");
        f.part("lampOpen", { p }).add(sphere(r, 8, 6), "glow.ok");
      };
      if (v === "vault") {
        const frame2 = c.m("frame", M(9081499, "satin"));
        const leaf2 = c.m("leaf", "metal.brushed");
        const hl2 = c.m("handle", "metal.chrome");
        const fs = new Shape();
        fs.moveTo(-1, 0);
        fs.lineTo(1, 0);
        fs.lineTo(1, 2.2);
        fs.lineTo(-1, 2.2);
        fs.closePath();
        const hole = new Shape();
        hole.absarc(0, 1.1, 0.78, 0, TAU, true);
        fs.holes.push(hole);
        b.add(extrude(fs, 0.12, { bevel: 0.02, curveSegs: 32 }), frame2, { p: [0, 0, 0.14] });
        const plate2 = new Shape();
        plate2.moveTo(-0.9, 0.06);
        plate2.lineTo(0.9, 0.06);
        plate2.lineTo(0.9, 2.14);
        plate2.lineTo(-0.9, 2.14);
        plate2.closePath();
        const hole2 = new Shape();
        hole2.absarc(0, 1.1, 0.8, 0, TAU, true);
        plate2.holes.push(hole2);
        b.add(tint(extrude(plate2, 0.03, { bevel: 6e-3, curveSegs: 32 }), () => 0.82), frame2, { p: [0, 0, 0.215] });
        b.add(torus(0.79, 0.025, 8, 48), hl2, { p: [0, 1.1, 0.222] });
        b.add(torus(0.98, 0.012, 6, 48), hl2, { p: [0, 1.1, 0.232] });
        for (let i = 0; i < 16; i++) {
          const a = i / 16 * TAU;
          b.add(cyl(0.025, 0.02, 8).rotateX(PI / 2), hl2, { p: [Math.cos(a) * 0.9, 1.1 + Math.sin(a) * 0.9, 0.235] });
        }
        for (const [x, y] of [[-0.94, 0.12], [0.94, 0.12], [-0.94, 2.08], [0.94, 2.08], [-0.94, 0.75], [0.94, 0.75], [-0.94, 1.45], [0.94, 1.45]])
          b.add(cyl(0.022, 0.02, 8).rotateX(PI / 2), hl2, { p: [x, y, 0.21] });
        const tun = lathe([[0.785, 0], [0.785, 0.37]], 32, 40).rotateX(PI / 2);
        b.add(tun, doubleSided(M(7304830, "satin")), { p: [0, 1.1, -0.23] });
        b.add(extrude(fs, 0.34, { bevel: 0.015, curveSegs: 32 }), frame2, { p: [0, 0, -0.1] });
        b.add(cyl(0.8, 0.02, 32).rotateX(PI / 2), M(9278362, "satin"), { p: [0, 1.1, -0.235] });
        for (let r = 0; r < 6; r++)
          for (let k = 0; k < 6; k++) {
            const x = -0.5 + k * 0.2, y = 1.1 - 0.5 + r * 0.2;
            if (Math.hypot(x, y - 1.1) > 0.66 || y < 0.72) continue;
            b.add(rbox(0.18, 0.18, 0.02, 4e-3), "metal.brushed", { p: [x, y, -0.215] });
            b.add(cyl(0.012, 0.01, 8).rotateX(PI / 2), "metal.brass", { p: [x, y, -0.2] });
          }
        b.add(rbox(1, 0.03, 0.3, 6e-3), "metal.dark", { p: [0, 0.62, -0.12] });
        for (let k = 0; k < 6; k++) {
          const row = k < 3 ? 0 : 1;
          const x = (k < 3 ? k - 1 : k - 3.5) * 0.24;
          b.add(rbox(0.2, 0.07, 0.1, 0.012), "metal.gold", { p: [x, 0.67 + row * 0.07, -0.12] });
        }
        b.add(rbox(0.12, 1, 0.06, 0.02), frame2, { p: [0.98, 1.1, 0.25] });
        lamps(b, [0, 2.05, 0.25], 0.025);
        const pv2 = b.part("pivot", { p: [0.95, 0, 0.24] });
        pv2.add(lathe([[0, 0], [0.86, 0], [0.86, 0.3], [0.8, 0.36], [0.6, 0.36], [0.56, 0.4], [0, 0.4]], 40, 40).rotateX(PI / 2), leaf2, { p: [-0.95, 1.1, 0] });
        pv2.add(torus(0.7, 0.02, 6, 40), hl2, { p: [-0.95, 1.1, 0.36] });
        for (let i = 0; i < 16; i++) {
          const a = (i + 0.5) / 16 * TAU;
          pv2.add(rod([-0.95 + Math.cos(a) * 0.7, 1.1 + Math.sin(a) * 0.7, -0.06], [-0.95 + Math.cos(a) * 0.97, 1.1 + Math.sin(a) * 0.97, -0.06], 0.042, 0.042, 10), hl2);
          pv2.add(sphere(0.042, 10, 6), hl2, { p: [-0.95 + Math.cos(a) * 0.97, 1.1 + Math.sin(a) * 0.97, -0.06] });
        }
        for (const y of [0.55, 1.65]) {
          pv2.add(cyl(0.085, 0.34, 16), frame2, { p: [0, y - 0.17, 0.1] });
          for (const e of [-1, 1]) pv2.add(sphere(0.085, 14, 6).scale(1, 0.35, 1), hl2, { p: [0, y + e * 0.17, 0.1] });
          pv2.add(rod([0, y + 0.17, 0.1], [0, y + 0.24, 0.1], 0.02, 0.02, 8), hl2);
          pv2.add(rbox(0.36, 0.18, 0.09, 0.02), frame2, { p: [-0.2, y, 0.2] });
          for (const x of [-0.12, -0.3]) for (const e of [-1, 1]) pv2.add(cyl(0.018, 0.02, 8).rotateX(PI / 2), hl2, { p: [x, y + e * 0.05, 0.25] });
        }
        wheel(pv2.at({ p: [-0.95, 1.1, 0.48], r: [0, PI / 2, 0] }), { r: 0.3, style: "valve", look: hl2, rim: hl2, spokes: 5 });
        pv2.add(cyl(0.05, 0.1, 12).rotateX(PI / 2), hl2, { p: [-0.95, 1.1, 0.38] });
        pv2.mark("handle", [-0.95, 1.1, 0.5]);
        dial(pv2.at({ p: [-0.95, 1.62, 0.41] }), { r: 0.08, look: "paint.dark", rim: hl2, needle: "paint.accent", ticks: 10 });
        pv2.mark("lock", [-0.95, 1.62, 0.43]);
        return;
      }
      if (v === "labSliding") {
        const frame2 = c.m("frame", "plastic.grey");
        const leaf2 = c.m("leaf", "plastic.white");
        const OW2 = 1.2, OH2 = 2.1;
        for (const s of [-1, 1]) b.add(rbox(0.15, OH2, 0.2, 0.015), frame2, { p: [s * (OW2 / 2 + 0.075), OH2 / 2, 0] });
        b.add(rbox(2.75, 0.3, 0.26, 0.02), frame2, { p: [-0.625, OH2 + 0.21, 0.07] });
        b.add(rbox(2.75, 0.04, 0.06, 8e-3), "metal.brushed", { p: [-0.625, OH2 + 0.06, 0.14] });
        b.add(rbox(2.75, 0.012, 0.05, 4e-3), "metal.brushed", { p: [-0.625, 6e-3, 0.14] });
        b.add(rbox(1.25, OH2, 0.1, 0.012), "plastic.white", { p: [-1.38, OH2 / 2, -0.02] });
        b.add(rbox(1.2, 0.3, 0.012, 4e-3), "metal.brushed", { p: [-1.38, 0.16, 0.036] });
        for (let k = 0; k < 10; k++) b.add(rbox(0.12, 0.05, 6e-3, 2e-3), k % 2 ? "paint.dark" : c.m("accent"), { p: [-1.92 + k * 0.12, 0.34, 0.034] });
        for (const y of [0.9, 1.75]) b.add(rbox(1.15, 0.012, 6e-3, 2e-3), "plastic.grey", { p: [-1.38, y, 0.032] });
        b.add(rbox(0.012, OH2 - 0.4, 6e-3, 2e-3), "plastic.grey", { p: [-1.38, 0.4 + (OH2 - 0.4) / 2, 0.032] });
        {
          const tri = new Shape();
          tri.moveTo(-0.17, 0);
          tri.lineTo(0.17, 0);
          tri.lineTo(0, 0.3);
          tri.closePath();
          b.add(extrude(tri, 8e-3, { bevel: 2e-3 }), c.m("accent"), { p: [-1.7, 1.35, 0.034] });
          b.add(extrude(tri, 4e-3, { bevel: 1e-3 }).scale(0.7, 0.7, 1), "paint.dark", { p: [-1.7, 1.395, 0.04] });
          b.add(rbox(0.04, 0.12, 6e-3, 2e-3), c.m("accent"), { p: [-1.7, 1.47, 0.044] });
        }
        b.add(rbox(0.14, 0.24, 0.05, 0.01), "plastic.white", { p: [-1.05, 1.25, 0.055] });
        b.add(rbox(0.12, 0.04, 0.03, 6e-3), "plastic.grey", { p: [-1.05, 1.1, 0.07] });
        b.add(rbox(0.1, 0.14, 0.025, 6e-3), "plastic.dark", { p: [-1.05, 1.55, 0.045] });
        b.add(cyl(0.02, 6e-3, 10).rotateX(PI / 2), "glow.interact", { p: [-1.05, 1.58, 0.06] });
        for (let k = 0; k < 8; k++) {
          const lk = k % 2 ? "paint.dark" : c.m("accent");
          for (const s of [-1, 1]) b.add(rbox(0.15, 0.075, 0.012, 4e-3), lk, { p: [s * (OW2 / 2 + 0.075), 0.0375 + k * 0.075, 0.106] });
          b.add(rbox(OW2 / 8, 0.01, 0.2, 3e-3), lk, { p: [-OW2 / 2 + (k + 0.5) * OW2 / 8, 5e-3, 0] });
        }
        labelPlate(b.at({ p: [0, OH2 + 0.21, 0.205] }), { w: 0.5, h: 0.14, text: c.param("sign", "LAB 01"), bg: "paint.white", fg: "ink", plate: "paint.secondary", t: 0.012 });
        b.add(rbox(0.08, 0.13, 0.03, 0.01), "plastic.dark", { p: [OW2 / 2 + 0.075, 1.25, 0.115] });
        b.add(rbox(0.05, 0.03, 5e-3, 2e-3), "glow.screen", { p: [OW2 / 2 + 0.075, 1.22, 0.132] });
        lamps(b, [OW2 / 2 + 0.075, 1.29, 0.132]);
        b.mark("lock", [OW2 / 2 + 0.075, 1.25, 0.135]);
        const pv2 = b.part("pivot", { p: [0, 0.012, 0.14] });
        {
          const LH2 = OH2 - 0.012;
          pv2.add(rbox(0.3, LH2, 0.05, 0.012), leaf2, { p: [-0.5, LH2 / 2, 0] });
          pv2.add(rbox(0.7, LH2, 0.05, 0.012), leaf2, { p: [0.3, LH2 / 2, 0] });
          pv2.add(rbox(0.32, 0.9, 0.05, 0.01), leaf2, { p: [-0.2, 0.45, 0] });
          pv2.add(rbox(0.32, LH2 - 1.9, 0.05, 0.01), leaf2, { p: [-0.2, 1.9 + (LH2 - 1.9) / 2, 0] });
          pv2.add(rbox(0.306, 1.006, 6e-3, 2e-3), "glass.tinted", { p: [-0.2, 1.4, 0] });
          for (const fz2 of [-1, 1])
            for (const e of [-1, 1]) {
              pv2.add(rbox(0.025, 1.04, 0.01, 3e-3), "paint.dark", { p: [-0.2 + e * 0.162, 1.4, fz2 * 0.028] });
              pv2.add(rbox(0.35, 0.025, 0.01, 3e-3), "paint.dark", { p: [-0.2, 1.4 + e * 0.512, fz2 * 0.028] });
            }
        }
        pv2.add(rbox(1.3, 0.1, 0.054, 6e-3), "paint.secondary", { p: [0, 0.75, 0] });
        for (const x of [-0.4, 0.4]) {
          pv2.add(rbox(0.1, 0.04, 0.03, 6e-3), "metal.dark", { p: [x, OH2 - 0.012 + 0.01, 0] });
          pv2.add(cyl(0.025, 0.02, 12).rotateX(PI / 2), "metal.dark", { p: [x, OH2 + 0.05, 0] });
        }
        pv2.add(rbox(0.04, 0.3, 0.056, 0.01), "paint.dark", { p: [0.55, 1, 0] });
        pv2.mark("handle", [0.55, 1, 0.03]);
        return;
      }
      const metal = v === "metal";
      const frame = c.m("frame", metal ? "metal.dark" : void 0);
      const leaf = c.m("leaf", metal ? "paint.secondary" : void 0);
      const hl = c.m("handle", metal ? "metal.steel" : void 0);
      const OW = 0.92, OH = 2.05, J = metal ? 0.08 : 0.07, FD = metal ? 0.16 : 0.14;
      for (const s of [-1, 1]) b.add(rbox(J, OH + J, FD, 0.01), frame, { p: [s * (OW / 2 + J / 2), (OH + J) / 2, 0] });
      b.add(rbox(OW + 2 * J, J, FD, 0.01), frame, { p: [0, OH + J / 2, 0] });
      if (!metal) {
        for (const s of [-1, 1]) b.add(rbox(0.11, OH + 0.1, 0.02, 6e-3), frame, { p: [s * (OW / 2 + 0.045), (OH + 0.1) / 2, FD / 2 + 0.01] });
        b.add(cbox(OW + 0.26, 0.16, 0.025, 6e-3), frame, { p: [0, OH + 0.08, FD / 2 + 0.012] });
        b.add(cbox(OW + 0.3, 0.03, 0.045, 6e-3), frame, { p: [0, OH + 0.175, FD / 2 + 0.02] });
        b.add(cbox(OW + 0.36, 0.045, 0.065, 8e-3), frame, { p: [0, OH + 0.21, FD / 2 + 0.03] });
      }
      b.add(cbox(OW + 0.04, metal ? 0.015 : 0.028, FD + 0.03, 6e-3), metal ? "metal.brushed" : "wood.dark", { p: [0, metal ? 75e-4 : 0.014, 0] });
      const LW = OW - 8e-3, LH = OH - 0.016;
      const pv = b.part("pivot", { p: [-OW / 2 + 2e-3, 0.014, 0] });
      if (metal) {
        const T = 0.05, ox = LW / 2, oy = 1.5, ow = 0.22, oh = 0.6;
        pv.add(rbox(ox - ow / 2, LH, T, 6e-3), leaf, { p: [(ox - ow / 2) / 2, LH / 2, 0] });
        pv.add(rbox(LW - ox - ow / 2, LH, T, 6e-3), leaf, { p: [ox + ow / 2 + (LW - ox - ow / 2) / 2, LH / 2, 0] });
        pv.add(rbox(ow + 0.02, oy - oh / 2, T, 6e-3), leaf, { p: [ox, (oy - oh / 2) / 2, 0] });
        pv.add(rbox(ow + 0.02, LH - oy - oh / 2, T, 6e-3), leaf, { p: [ox, oy + oh / 2 + (LH - oy - oh / 2) / 2, 0] });
      } else pv.add(rbox(LW, LH, 0.042, 6e-3), leaf, { p: [LW / 2, LH / 2, 0] });
      const fz = metal ? 0.025 : 0.021;
      for (const y of [0.25, 1, 1.75]) pv.add(cyl(9e-3, 0.1, 8), hl, { p: [0, y, -fz] });
      for (const e of [-1, 1]) {
        const z = e * fz;
        pv.add(cyl(0.028, 0.01, 14).rotateX(PI / 2), hl, { p: [LW - 0.08, 1, z + (e > 0 ? 0 : -0.01)] });
        pv.add(rod([LW - 0.08, 1, z], [LW - 0.08, 1, z + e * 0.05], 9e-3, 9e-3, 6), hl);
        pv.add(rbox(0.13, 0.02, 0.022, 8e-3), hl, { p: [LW - 0.13, 1, z + e * 0.055] });
        pv.add(rbox(LW - 0.1, 0.2, 4e-3, 2e-3), metal ? "metal.brushed" : "metal.brass", { p: [LW / 2, 0.12, z + e * 2e-3] });
      }
      pv.mark("handle", [LW - 0.13, 1, fz + 0.06]);
      if (metal) {
        pv.add(rbox(0.226, 0.606, 6e-3, 2e-3), "glass.tinted", { p: [LW / 2, 1.5, 0] });
        for (const e of [-1, 1])
          for (const fz2 of [-1, 1]) {
            pv.add(rbox(0.03, 0.66, 0.012, 4e-3), "metal.brushed", { p: [LW / 2 + e * 0.125, 1.5, fz2 * 0.03] });
            pv.add(rbox(0.28, 0.03, 0.012, 4e-3), "metal.brushed", { p: [LW / 2, 1.5 + e * 0.315, fz2 * 0.03] });
          }
        keypad(pv.at({ p: [LW - 0.12, 1.25, fz] }), { rows: 4, cols: 3, key: 0.016, look: "plastic.grey", base: "plastic.dark" });
        lamps(pv, [LW - 0.12, 1.33, fz + 0.012]);
        pv.mark("lock", [LW - 0.12, 1.25, fz + 0.02]);
        pv.add(rbox(0.28, 0.06, 0.06, 0.012), "metal.dark", { p: [0.3, LH - 0.07, fz + 0.03] });
        pv.add(cyl(0.02, 0.03, 10), "metal.dark", { p: [0.42, LH - 0.04, fz + 0.03] });
        b.add(rod([-OW / 2 + 0.42, OH - 0.02, fz + 0.045], [-OW / 2 + 0.3, OH - 0, FD / 2 + 0.05], 0.01, 0.01, 6), "metal.dark");
        b.add(rod([-OW / 2 + 0.3, OH - 0, FD / 2 + 0.05], [-OW / 2 + 0.12, OH + 0.03, FD / 2 + 0.02], 0.01, 0.01, 6), "metal.dark");
        b.add(rbox(0.07, 0.04, 0.03, 6e-3), "metal.dark", { p: [-OW / 2 + 0.12, OH + 0.04, FD / 2 + 0.012] });
      } else {
        const pw = (LW - 0.33) / 2;
        for (const e of [-1, 1])
          for (const [y, ph] of [[0.57, 0.7], [1.5, 0.76]])
            for (const xi of [0, 1]) {
              const x = 0.11 + pw / 2 + xi * (pw + 0.11);
              pv.add(tint(rbox(pw, ph, 0.012, 8e-3), () => 0.88), leaf, { p: [x, y, e * 0.024] });
              pv.add(rbox(pw - 0.06, ph - 0.06, 0.02, 8e-3), leaf, { p: [x, y, e * 0.026] });
            }
        pv.add(rbox(0.05, 0.13, 8e-3, 4e-3), hl, { p: [LW - 0.08, 0.84, fz + 4e-3] });
        pv.add(cyl(8e-3, 4e-3, 10).rotateX(PI / 2), "paint.dark", { p: [LW - 0.08, 0.855, fz + 8e-3] });
        pv.add(rbox(7e-3, 0.02, 4e-3, 1e-3), "paint.dark", { p: [LW - 0.08, 0.84, fz + 9e-3] });
        pv.mark("lock", [LW - 0.08, 0.85, fz + 0.01]);
        const lx = OW / 2 + 0.045, lz = FD / 2 + 0.02;
        b.add(cbox(0.034, 0.06, 8e-3, 3e-3), hl, { p: [lx, 1.28, lz + 4e-3] });
        b.add(cyl(0.011, 5e-3, 12).rotateX(PI / 2), "plastic.dark", { p: [lx, 1.28, lz + 9e-3] });
        lamps(b, [lx, 1.28, lz + 0.013], 9e-3);
      }
    }
  }
};
export {
  lib39a
};
