/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { PointLight } from "@iwsdk/core";
import { aim, basis, gripRot } from "../builder.js";
import { crease, lathe, merge, rbox, rod, TAU } from "../core.js";
import { cbox, cyl, disc, ellipsoid, extrude, roundShape, sphere, surface, sweep, torus } from "../geo.js";
import { doubleSided, M, tint } from "../look.js";
import { wheel } from "../parts/mech.js";
import { labelPlate } from "../parts/controls.js";
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const sgnPow = (x, e) => Math.sign(x) * Math.pow(Math.abs(x), e);
function knots(pts, x) {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    if (x <= pts[i][0]) {
      const t = (x - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]);
      return lerp(pts[i - 1][1], pts[i][1], t * t * (3 - 2 * t));
    }
  }
  return pts[pts.length - 1][1];
}
function surfNormal(S, e, t, axis) {
  const h = 1e-3;
  const a = S(e - h, t);
  const b = S(e + h, t);
  const c = S(e, t - h);
  const d = S(e, t + h);
  const du = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const dv = [d[0] - c[0], d[1] - c[1], d[2] - c[2]];
  let n = [du[1] * dv[2] - du[2] * dv[1], du[2] * dv[0] - du[0] * dv[2], du[0] * dv[1] - du[1] * dv[0]];
  const l = Math.hypot(n[0], n[1], n[2]) || 1;
  n = [n[0] / l, n[1] / l, n[2] / l];
  const p = S(e, t);
  const o = axis(p);
  if ((p[0] - o[0]) * n[0] + (p[1] - o[1]) * n[1] + (p[2] - o[2]) * n[2] < 0) n = [-n[0], -n[1], -n[2]];
  return n;
}
function patch(S, axis, e0, e1, t0, t1, nu, nv, off, keep) {
  const g = surface(
    nu,
    nv,
    (u, v) => {
      const e = lerp(e0, e1, u);
      const t = lerp(t0, t1, v);
      const p = S(e, t);
      if (!off) return p;
      const n = surfNormal(S, e, t, axis);
      return [p[0] + n[0] * off, p[1] + n[1] * off, p[2] + n[2] * off];
    },
    { keep }
  );
  const em = (e0 + e1) / 2;
  const tm = (t0 + t1) / 2;
  const h = 1e-3;
  const pa = S(em, tm);
  const pu = S(em + h * Math.sign(e1 - e0 || 1), tm);
  const pv = S(em, tm + h * Math.sign(t1 - t0 || 1));
  const du = [pu[0] - pa[0], pu[1] - pa[1], pu[2] - pa[2]];
  const dv = [pv[0] - pa[0], pv[1] - pa[1], pv[2] - pa[2]];
  const cr = [du[1] * dv[2] - du[2] * dv[1], du[2] * dv[0] - du[0] * dv[2], du[0] * dv[1] - du[1] * dv[0]];
  const o = axis(pa);
  if ((pa[0] - o[0]) * cr[0] + (pa[1] - o[1]) * cr[1] + (pa[2] - o[2]) * cr[2] < 0) flipWinding(g);
  return g;
}
function flipWinding(g) {
  const idx = g.getIndex();
  if (!idx) return;
  const arr = idx.array;
  for (let i = 0; i < arr.length; i += 3) {
    const tmp = arr[i + 1];
    arr[i + 1] = arr[i + 2];
    arr[i + 2] = tmp;
  }
  idx.needsUpdate = true;
  g.computeVertexNormals();
}
function twoFace(g, gap = 15e-4) {
  const back = g.clone();
  if (!back.getIndex()) return g;
  flipWinding(back);
  const bp = back.getAttribute("position");
  const bn = back.getAttribute("normal");
  for (let i = 0; i < bp.count; i++) bp.setXYZ(i, bp.getX(i) + bn.getX(i) * gap, bp.getY(i) + bn.getY(i) * gap, bp.getZ(i) + bn.getZ(i) * gap);
  if (!g.getAttribute("normal")) g.computeVertexNormals();
  return merge([g, back], !!g.getAttribute("color"));
}
function patchFn(S, axis, nu, nv, map, off, inward = false) {
  const at = (u, v) => {
    const [e, t] = map(u, v);
    const p = S(e, t);
    if (!off) return p;
    const n = surfNormal(S, e, t, axis);
    return [p[0] + n[0] * off, p[1] + n[1] * off, p[2] + n[2] * off];
  };
  const g = surface(nu, nv, at);
  const h = 1e-3;
  const pa = at(0.5, 0.5);
  const pu = at(0.5 + h, 0.5);
  const pv = at(0.5, 0.5 + h);
  const du = [pu[0] - pa[0], pu[1] - pa[1], pu[2] - pa[2]];
  const dv = [pv[0] - pa[0], pv[1] - pa[1], pv[2] - pa[2]];
  const cr = [du[1] * dv[2] - du[2] * dv[1], du[2] * dv[0] - du[0] * dv[2], du[0] * dv[1] - du[1] * dv[0]];
  const o = axis(pa);
  const out = (pa[0] - o[0]) * cr[0] + (pa[1] - o[1]) * cr[1] + (pa[2] - o[2]) * cr[2] > 0;
  if (out === inward) flipWinding(g);
  return g;
}
function panelRim(S, axis, e0, e1, t0, t1, offA, offB, n = 40) {
  const per = (s) => {
    const q = s % 1 * 4;
    const f = q - Math.floor(q);
    if (q < 1) return [lerp(e0, e1, f), t0];
    if (q < 2) return [e1, lerp(t0, t1, f)];
    if (q < 3) return [lerp(e1, e0, f), t1];
    return [e0, lerp(t1, t0, f)];
  };
  return surface(n, 1, (u, v) => {
    const [e, t] = per(u);
    const p = S(e, t);
    const nn = surfNormal(S, e, t, axis);
    const off = lerp(offA, offB, v);
    return [p[0] + nn[0] * off, p[1] + nn[1] * off, p[2] + nn[2] * off];
  });
}
function crSpline(pts, x) {
  const n = pts.length;
  if (x <= pts[0][0]) return pts[0][1];
  if (x >= pts[n - 1][0]) return pts[n - 1][1];
  let i = 1;
  while (x > pts[i][0]) i++;
  const p0 = pts[Math.max(0, i - 2)];
  const p1 = pts[i - 1];
  const p2 = pts[i];
  const p3 = pts[Math.min(n - 1, i + 1)];
  const t = (x - p1[0]) / (p2[0] - p1[0]);
  const m1 = (p2[1] - p0[1]) / (p2[0] - p0[0] || 1) * (p2[0] - p1[0]);
  const m2 = (p3[1] - p1[1]) / (p3[0] - p1[0] || 1) * (p2[0] - p1[0]);
  const t2 = t * t;
  const t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * p1[1] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2[1] + (t3 - t2) * m2;
}
function plate(b, pts, t, top, bottom = top, edge = top) {
  const q = pts.length === 3 ? [pts[0], pts[1], pts[2], pts[2]] : pts;
  const sub = (a, c) => [a[0] - c[0], a[1] - c[1], a[2] - c[2]];
  const cross = (a, c) => [a[1] * c[2] - a[2] * c[1], a[2] * c[0] - a[0] * c[2], a[0] * c[1] - a[1] * c[0]];
  let n = cross(sub(q[1], q[0]), sub(q[2], q[0]));
  const l = Math.hypot(n[0], n[1], n[2]) || 1;
  n = [n[0] / l * t * 0.5, n[1] / l * t * 0.5, n[2] / l * t * 0.5];
  const up = q.map((p) => [p[0] + n[0], p[1] + n[1], p[2] + n[2]]);
  const dn = q.map((p) => [p[0] - n[0], p[1] - n[1], p[2] - n[2]]);
  const quad = (a, c, d, e, flip) => surface(1, 1, (u, v) => {
    const x0 = [lerp(a[0], c[0], u), lerp(a[1], c[1], u), lerp(a[2], c[2], u)];
    const x1 = [lerp(e[0], d[0], u), lerp(e[1], d[1], u), lerp(e[2], d[2], u)];
    return [lerp(x0[0], x1[0], v), lerp(x0[1], x1[1], v), lerp(x0[2], x1[2], v)];
  }, { flip });
  b.add(quad(up[0], up[1], up[2], up[3], false), top);
  b.add(quad(dn[0], dn[1], dn[2], dn[3], true), bottom);
  const cx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4;
  const cy = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4;
  const cz = (q[0][2] + q[1][2] + q[2][2] + q[3][2]) / 4;
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    if (Math.hypot(...sub(q[j], q[i])) < 1e-6) continue;
    const fn = cross(sub(up[j], up[i]), sub(dn[i], up[i]));
    const mid = [(q[i][0] + q[j][0]) / 2 - cx, (q[i][1] + q[j][1]) / 2 - cy, (q[i][2] + q[j][2]) / 2 - cz];
    b.add(quad(up[i], up[j], dn[j], dn[i], fn[0] * mid[0] + fn[1] * mid[1] + fn[2] * mid[2] < 0), edge);
  }
}
function carWheel(b, o) {
  const w = b.part(o.name, { p: o.at ?? [0, 0, 0] });
  const { r, width } = o;
  const hw = width / 2;
  const rx = (g) => g.rotateZ(Math.PI / 2);
  const prof = [
    [r * 0.62, -hw * 0.9],
    [r * 0.9, -hw],
    [r * 0.98, -hw * 0.82],
    [r, -hw * 0.4],
    [r, hw * 0.4],
    [r * 0.98, hw * 0.82],
    [r * 0.9, hw],
    [r * 0.62, hw * 0.9],
    // inner bead wall back to the start: a closed tyre, no open inside edge to see through the spokes
    [r * 0.6, hw * 0.88],
    [r * 0.6, -hw * 0.88],
    [r * 0.62, -hw * 0.9]
  ];
  w.add(rx(lathe(prof, o.caster ? 16 : 28, 35)), o.look);
  w.add(rx(lathe([[0, -hw * 0.55], [r * 0.6, -hw * 0.55], [r * 0.64, -hw * 0.3], [r * 0.64, hw * 0.3], [r * 0.6, hw * 0.55], [0, hw * 0.55]], 20, 40)), o.rim);
  if (!o.caster) {
    const n = o.spokes ?? 0;
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU;
      w.add(cbox(width * 0.18, r * 0.36, r * 0.12, r * 0.03), "metal.dark", { p: [hw * 0.56, Math.cos(a) * r * 0.36, Math.sin(a) * r * 0.36], r: [a, 0, 0] });
    }
    w.add(cyl(r * 0.16, width * 0.12, 12).rotateZ(-Math.PI / 2), o.rim, { p: [hw * 0.55, 0, 0] });
  }
  w.mark("axle", [0, 0, 0]);
  return w;
}
function morphParts(obj, names, v) {
  for (const n of names) {
    const m = obj.getObjectByName(n);
    if (m?.morphTargetInfluences) m.morphTargetInfluences[0] = v;
  }
}
function show(obj, name, on) {
  const o = obj.getObjectByName(name);
  if (o) o.visible = on;
}
function spinParts(obj, names, axis, a, alternate = true) {
  names.forEach((n, i) => {
    var _a;
    const o = obj.getObjectByName(n);
    if (!o) return;
    const r0 = (_a = o.userData).a0 ?? (_a.a0 = o.rotation[axis]);
    o.rotation[axis] = r0 + (alternate && i % 2 ? -a : a);
  });
}
function hingePart(obj, name, axis, angle) {
  var _a;
  const o = obj.getObjectByName(name);
  if (!o) return;
  const r0 = (_a = o.userData).r0 ?? (_a.r0 = o.rotation[axis]);
  o.rotation[axis] = r0 + angle;
}
function slidePart(obj, name, axis, d) {
  var _a;
  const o = obj.getObjectByName(name);
  if (!o) return;
  const key = `p0${axis}`;
  const p0 = (_a = o.userData)[key] ?? (_a[key] = o.position[axis]);
  o.position[axis] = p0 + d;
}
function foil(c, t, n = 10) {
  const yt = (x) => 0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4;
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const x = (1 - Math.cos(i / n * Math.PI)) / 2;
    pts.push([x * c, 5 * t * yt(x) * c]);
  }
  for (let i = n - 1; i > 0; i--) {
    const x = (1 - Math.cos(i / n * Math.PI)) / 2;
    pts.push([x * c, -3 * t * yt(x) * c]);
  }
  return pts;
}
function wing(b, look, o) {
  const side = o.side ?? 1;
  const sec = foil(1, o.thick ?? 0.12, 8);
  const tip = o.tip ?? o.chord;
  const g = surface(
    o.seg ?? 4,
    sec.length,
    (u, v) => {
      const kk = Math.round(v * sec.length) % sec.length;
      const c = lerp(o.chord, tip, u);
      const [sx, sy] = sec[kk];
      const x = u * o.span;
      return [side * x, sy * c + x * (o.dihedral ?? 0), -(sx * c) - x * (o.sweepBack ?? 0)];
    },
    { closedV: true, flip: side === -1 }
  );
  b.add(crease(g, 50), look, { p: o.at ?? [0, 0, 0] });
  const cap = surface(sec.length, 1, (u, v) => {
    const kk = Math.round(u * sec.length) % sec.length;
    const [sx, sy] = sec[kk];
    const yy = lerp(sy, 0, v);
    return [side * o.span, yy * tip + o.span * (o.dihedral ?? 0), -(sx * tip) - o.span * (o.sweepBack ?? 0)];
  }, { flip: side === 1 });
  b.add(cap, look, { p: o.at ?? [0, 0, 0] });
}
const CARS = {
  // three-box saloon: 4 doors, tall glasshouse, separate boot deck
  sedan: {
    L: 4.64,
    W: 1.8,
    wheelR: 0.32,
    wheelW: 0.22,
    wb: 2.75,
    front: 0.03,
    clr: 0.17,
    top: [[-1, 0.68], [-0.95, 0.9], [-0.8, 0.93], [-0.6, 0.93], [-0.2, 0.91], [0.4, 0.87], [0.86, 0.82], [1, 0.6]],
    p: 3.4,
    n: 4,
    zb: [-1.42, 1.14],
    zt: [-0.98, 0.36],
    hwB: 0.76,
    hwT: 0.63,
    roof: 1.45,
    pG: 5,
    nG: 5,
    door: [0, 1.04],
    door2: [-0.98, -0.03],
    hood: [1.2, 2.22],
    trunk: [-2.24, -1.48]
  },
  // low coupe: long hood, fastback
  sports: {
    L: 4.35,
    W: 1.9,
    wheelR: 0.33,
    wheelW: 0.26,
    wb: 2.5,
    front: 0.05,
    clr: 0.12,
    top: [[-1, 0.62], [-0.93, 0.82], [-0.55, 0.86], [-0.2, 0.84], [0.3, 0.8], [0.8, 0.7], [1, 0.48]],
    p: 3,
    n: 4.2,
    zb: [-1.85, 0.48],
    zt: [-0.95, -0.2],
    hwB: 0.74,
    hwT: 0.55,
    roof: 1.2,
    pG: 4,
    nG: 4.5,
    door: [-0.85, 0.46],
    hood: [0.56, 2.06],
    trunk: [-2.1, -1.9]
  },
  van: {
    L: 4.95,
    W: 1.96,
    wheelR: 0.34,
    wheelW: 0.22,
    wb: 3,
    front: 0.3,
    clr: 0.18,
    top: [[-1, 1], [-0.98, 1.32], [0.5, 1.32], [0.6, 1.08], [0.68, 0.98], [0.94, 0.94], [1, 0.72]],
    p: 12,
    n: 8,
    zb: [-2.42, 1.62],
    zt: [-2.4, 1.18],
    hwB: 0.93,
    hwT: 0.88,
    roof: 2.04,
    pG: 12,
    nG: 8,
    door: [0.42, 1.44],
    door2: [-1.3, 0.36],
    hood: [1.72, 2.4]
  },
  // boxy SUV: high square nose, more ride height
  suv: {
    L: 4.7,
    W: 1.92,
    wheelR: 0.37,
    wheelW: 0.25,
    wb: 2.82,
    front: 0.06,
    clr: 0.26,
    top: [[-1, 0.92], [-0.96, 1.16], [0.4, 1.18], [0.86, 1.17], [0.96, 1.12], [1, 0.98]],
    p: 7,
    n: 5.5,
    zb: [-2.2, 1],
    zt: [-2, 0.32],
    hwB: 0.85,
    hwT: 0.74,
    roof: 1.84,
    pG: 8,
    nG: 6,
    door: [-0.05, 0.98],
    door2: [-1.15, -0.06],
    hood: [1.06, 2.28],
    trunk: [-2.32, -2.06]
  }
};
CARS.race = { ...CARS.sports, W: 1.96, clr: 0.09, roof: 1.17, top: CARS.sports.top.map(([e, y]) => [e, y - 0.04]) };
const CAR_WHEELS = ["wheelFL", "wheelFR", "wheelRL", "wheelRR"];
function carBody(b, s, L, o) {
  const k = o.k ?? 1;
  const HL = s.L / 2 * k;
  const HW = s.W / 2 * k;
  const wR = s.wheelR * k * (o.wheelScale ?? 1);
  const wW = s.wheelW * k * (o.wheelWidth ?? 1);
  const archR = wR * 1.1;
  const axles = [s.wb / 2 + s.front, -s.wb / 2 + s.front].map((z) => z * k);
  const top = (z) => knots(s.top, z / HL) * k;
  const bot = (z) => {
    const e = Math.abs(z / HL);
    let y = s.clr * k + 0.16 * k * Math.pow(clamp01((e - 0.84) / 0.16), 2);
    for (const za of axles) {
      const dz = z - za;
      if (Math.abs(dz) < archR) y = Math.max(y, wR + Math.sqrt(archR * archR - dz * dz) * 0.98);
    }
    return Math.min(y, top(z) - 0.1 * k);
  };
  const hwAt = (e) => HW * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(e), s.p)), 1 / s.p);
  const S = (e, t) => {
    const z = e * HL;
    const hw = hwAt(e);
    const yt = top(z);
    const yb = bot(z);
    const yc = (yt + yb) / 2;
    const hh = (yt - yb) / 2;
    return [hw * sgnPow(Math.cos(t), 2 / s.n), yc + hh * sgnPow(Math.sin(t), 2 / s.n), z];
  };
  const axis = (p) => [0, (top(p[2]) + bot(p[2])) / 2, p[2]];
  const bodyTop = (z, x) => {
    const e = z / HL;
    const hw = hwAt(e);
    const yt = top(z);
    const yb = bot(z);
    const r = Math.min(0.999, Math.abs(x) / Math.max(1e-6, hw));
    return (yt + yb) / 2 + (yt - yb) / 2 * Math.pow(1 - Math.pow(r, s.n), 1 / s.n);
  };
  const zb0 = s.zb[0] * k;
  const zb1 = s.zb[1] * k;
  const zt0 = s.zt[0] * k;
  const zt1 = s.zt[1] * k;
  const wG = (e) => Math.pow(Math.max(0, 1 - Math.pow(Math.abs(e), s.pG)), 1 / s.pG);
  const G = (e, t) => {
    const ys = Math.pow(Math.abs(Math.sin(t)), 2 / s.nG);
    const xs = sgnPow(Math.cos(t), 2 / s.nG);
    const u = (e + 1) / 2;
    const z = lerp(lerp(zb0, zt0, ys), lerp(zb1, zt1, ys), u);
    const x = lerp(s.hwB, s.hwT, ys) * k * wG(e) * xs;
    const y0 = bodyTop(z, x) - 0.015 * k;
    return [x, lerp(y0, s.roof * k, ys), z];
  };
  const axisG = (p) => [0, top(p[2]) - 0.2 * k, p[2]];
  const eOfZb = (z) => (z - zb0) / (zb1 - zb0) * 2 - 1;
  const NU = o.lowRes ? 30 : 72;
  const NV = o.lowRes ? 16 : 40;
  const snapE = (z) => Math.round((z / HL + 1) / 2 * NU) / NU * 2 - 1;
  const tOf = (j) => -Math.PI / 2 + j / NV * TAU;
  const snapT = (t) => tOf(Math.round((t + Math.PI / 2) / TAU * NV));
  const tBelt = snapT(Math.PI * 0.36);
  const tSill = snapT(-Math.PI * 0.3);
  const opening = o.opening !== false;
  const panels = [];
  const dG0 = eOfZb(s.door[0] * k) + 0.035;
  const dG1 = Math.min(0.62, eOfZb(s.door[1] * k) - 0.02);
  const rear = opening && !!o.rearDoors && !!s.door2;
  const rG0 = s.door2 ? Math.max(-0.6, eOfZb(s.door2[0] * k) + 0.035) : 0;
  const rG1 = dG0 - 0.1;
  if (opening) {
    const d0 = snapE(s.door[0] * k);
    const d1 = snapE(s.door[1] * k);
    panels.push({ name: "doorL", e0: d0, e1: d1, t0: tSill, t1: tBelt, side: 1, g0: dG0, g1: dG1, mirror: true });
    panels.push({ name: "doorR", e0: d0, e1: d1, t0: Math.PI - tBelt, t1: Math.PI - tSill, side: -1, g0: dG0, g1: dG1, mirror: true });
    if (rear && s.door2) {
      const r0 = snapE(s.door2[0] * k);
      const r1 = snapE(s.door2[1] * k);
      panels.push({ name: "doorL2", e0: r0, e1: r1, t0: tSill, t1: tBelt, side: 1, g0: rG0, g1: rG1 });
      panels.push({ name: "doorR2", e0: r0, e1: r1, t0: Math.PI - tBelt, t1: Math.PI - tSill, side: -1, g0: rG0, g1: rG1 });
    }
    panels.push({ name: "hood", e0: snapE(s.hood[0] * k), e1: snapE(s.hood[1] * k), t0: snapT(Math.PI * 0.5 - 0.9), t1: snapT(Math.PI * 0.5 + 0.9), side: 0 });
    if (s.trunk) panels.push({ name: "trunk", e0: snapE(s.trunk[0] * k), e1: snapE(s.trunk[1] * k), t0: snapT(Math.PI * 0.5 - 0.9), t1: snapT(Math.PI * 0.5 + 0.9), side: 0 });
  }
  const inPanel = (e, t) => panels.some((p) => e > p.e0 && e < p.e1 && t > p.t0 && t < p.t1);
  const inCabin = (e, t) => {
    const p = S(e, t);
    if (p[1] < top(p[2]) - 0.12 * k) return false;
    const eg = eOfZb(p[2]);
    return Math.abs(eg) < 0.97 && Math.abs(p[0]) < s.hwB * k * wG(eg) * 0.93;
  };
  const keepBody = (i, j) => {
    const e = -1 + 2 * (i + 0.5) / NU;
    const t = tOf(j + 0.5);
    return !inPanel(e, t) && !inCabin(e, t);
  };
  const body = surface(NU, NV, (u, v) => S(-1 + 2 * u, -Math.PI / 2 + v * TAU), { closedV: true, flip: true, keep: keepBody });
  b.add(crease(body, 55), L.body);
  const IU = 32;
  const IV = 16;
  const keepInner = (i, j) => {
    const ea = -0.995 + 1.99 * i / IU;
    const eb = -0.995 + 1.99 * (i + 1) / IU;
    const ta = tOf(0) + j / IV * TAU;
    const tb = tOf(0) + (j + 1) / IV * TAU;
    if (panels.some((p) => eb > p.e0 && ea < p.e1 && tb > p.t0 && ta < p.t1)) return false;
    return !inCabin((ea + eb) / 2, (ta + tb) / 2) && !inCabin(ea, tb) && !inCabin(eb, tb) && !inCabin(ea, ta) && !inCabin(eb, ta);
  };
  const inner = surface(
    IU,
    IV,
    (u, v) => {
      const p = S(-0.995 + 1.99 * u, -Math.PI / 2 + v * TAU);
      const a = axis(p);
      return [p[0] * 0.965, a[1] + (p[1] - a[1]) * 0.96, p[2] * 0.995];
    },
    { closedV: true, keep: keepInner }
  );
  if (!o.lowRes) b.add(twoFace(inner, 3e-3 * k), L.dark);
  const floorY = bot(0) + 0.1 * k;
  for (const pnl of panels) {
    const de = (pnl.e1 - pnl.e0) * 0.012 + 4e-3;
    const dt = 0.025;
    const hinge = pnl.side === 0 ? pnl.name === "hood" ? pnl.e0 : pnl.e1 : pnl.e1;
    const tm = (pnl.t0 + pnl.t1) / 2;
    const pivot = S(hinge, pnl.side === 0 ? Math.PI / 2 : tm);
    const part = b.part(pnl.name, { p: pivot });
    const g = patch(S, axis, pnl.e0 + de, pnl.e1 - de, pnl.t0 + dt, pnl.t1 - dt, Math.max(2, Math.round((pnl.e1 - pnl.e0) / 2 * NU)), Math.max(2, Math.round((pnl.t1 - pnl.t0) / TAU * NV)), 4e-3 * k);
    g.translate(-pivot[0], -pivot[1], -pivot[2]);
    part.add(crease(g, 55), L.body);
    const pe0 = pnl.e0 + de;
    const pe1 = pnl.e1 - de;
    const pt0 = pnl.t0 + dt;
    const pt1 = pnl.t1 - dt;
    const nuP = Math.max(2, Math.round((pnl.e1 - pnl.e0) / 2 * NU * 0.5));
    const nvP = Math.max(2, Math.round((pnl.t1 - pnl.t0) / TAU * NV * 0.5));
    const thick = (pnl.side === 0 ? 0.03 : 0.05) * k;
    const gi = patchFn(S, axis, nuP, nvP, (u, v) => [lerp(pe0, pe1, u), lerp(pt0, pt1, v)], -thick, true);
    gi.translate(-pivot[0], -pivot[1], -pivot[2]);
    part.add(gi, L.card ?? "plastic.grey");
    if (pnl.side !== 0) {
      for (const hy of [0.16, -0.12]) part.add(cbox(0.06 * k, 0.07 * k, 0.08 * k, 0.01 * k), L.dark, { p: [-pnl.side * 0.05 * k, hy * k, -0.035 * k] });
    } else {
      const nr = 3;
      for (let i = 0; i < nr; i++) {
        const tr = lerp(pt0, pt1, (i + 1) / (nr + 1));
        const rib = patch(S, axis, pe0 + 0.01, pe1 - 0.01, tr - 0.02, tr + 0.02, Math.max(2, nuP), 1, -thick - 0.012 * k);
        flipWinding(rib);
        rib.translate(-pivot[0], -pivot[1], -pivot[2]);
        part.add(rib, L.dark);
      }
    }
    const rim = panelRim(S, axis, pe0, pe1, pt0, pt1, 4e-3 * k, -thick, 48);
    rim.translate(-pivot[0], -pivot[1], -pivot[2]);
    part.add(rim, doubleSided(L.body));
    if (pnl.side === 0 && opening && !o.lowRes) {
      const tub = patchFn(S, axis, 8, 12, (u, v) => [lerp(pnl.e0, pnl.e1, u), lerp(pnl.t1, pnl.t0 + TAU, v)], -0.025 * k);
      b.add(twoFace(tub, 3e-3 * k), L.dark);
      for (const ee of [pnl.e0, pnl.e1]) {
        const wall = surface(1, 12, (u, v) => {
          const t = lerp(pnl.t1, pnl.t0 + TAU, v);
          const p = S(ee, t);
          const nn = surfNormal(S, ee, t, axis);
          const off = -lerp(1e-3, 0.025, u) * k;
          return [p[0] + nn[0] * off, p[1] + nn[1] * off, p[2] + nn[2] * off];
        });
        b.add(twoFace(wall, 3e-3 * k), L.dark);
      }
    }
    const jamb = panelRim(S, axis, pnl.e0, pnl.e1, pnl.t0, pnl.t1, 1e-3 * k, pnl.side === 0 ? -0.14 * k : -thick * 1.3, 48);
    b.add(twoFace(jamb), L.body);
    if (pnl.side !== 0) {
      const ge0 = pnl.g0 ?? dG0;
      const ge1 = pnl.g1 ?? dG1;
      const gt0 = pnl.side === 1 ? 0 : Math.PI * 0.68;
      const gt1 = pnl.side === 1 ? Math.PI * 0.32 : Math.PI;
      if (ge1 > ge0) {
        const gl = patch(G, axisG, ge0, ge1, gt0, gt1, 6, 4, 2e-3 * k);
        gl.translate(-pivot[0], -pivot[1], -pivot[2]);
        part.add(gl, L.glass);
        const gb = patch(G, axisG, ge0, ge1, gt0, gt1, 6, 4, -4e-3 * k);
        flipWinding(gb);
        gb.translate(-pivot[0], -pivot[1], -pivot[2]);
        part.add(gb, L.glass);
        const [ba, bb] = pnl.side === 1 ? [0, 0.07] : [Math.PI - 0.07, Math.PI];
        const belt = patch(G, axisG, ge0 - 0.01, ge1 + 0.01, ba, bb, 6, 1, 7e-3 * k);
        belt.translate(-pivot[0], -pivot[1], -pivot[2]);
        part.add(belt, L.chrome);
        const [fa, fb] = pnl.side === 1 ? [gt1 - 0.05, gt1 + 0.02] : [gt0 - 0.02, gt0 + 0.05];
        const fr = patch(G, axisG, ge0 - 0.01, ge1 + 0.01, fa, fb, 6, 1, 6e-3 * k);
        fr.translate(-pivot[0], -pivot[1], -pivot[2]);
        part.add(fr, L.trim);
      }
      {
        const [ra, rb] = pnl.side === 1 ? [pt0, -Math.PI * 0.075] : [Math.PI + Math.PI * 0.075, pt1];
        const rk = patch(S, axis, pe0, pe1, ra, rb, Math.max(2, nuP), 2, 75e-4 * k);
        rk.translate(-pivot[0], -pivot[1], -pivot[2]);
        part.add(crease(rk, 50), L.trim);
      }
      const hp = S(lerp(pnl.e0, pnl.e1, 0.18), pnl.side === 1 ? tBelt - 0.18 : Math.PI - tBelt + 0.18);
      part.add(rbox(0.02 * k, 0.025 * k, 0.14 * k, 8e-3 * k), L.chrome, { p: [hp[0] - pivot[0] + pnl.side * 8e-3 * k, hp[1] - pivot[1], hp[2] - pivot[2]] });
      if (pnl.mirror) {
        const mp = S(pnl.e1 - 0.02, pnl.side === 1 ? tBelt : Math.PI - tBelt);
        const mb = part.at({ p: [mp[0] - pivot[0], mp[1] - pivot[1], mp[2] - pivot[2] - 0.06 * k] });
        mb.add(rod([0, 0, 0], [pnl.side * 0.12 * k, 0.05 * k, 0], 0.014 * k, 0.012 * k, 6), L.trim);
        mb.add(ellipsoid(0.07 * k, 0.05 * k, 0.04 * k, 10, 8), L.body, { p: [pnl.side * 0.16 * k, 0.07 * k, 0] });
        mb.add(disc(0.05 * k, 10).rotateX(-Math.PI / 2), "metal.chrome", { p: [pnl.side * 0.16 * k, 0.07 * k, -0.041 * k], s: [1.3, 1, 0.9] });
      }
    }
  }
  if (s.door2 && !rear) {
    for (const side of [1, -1]) {
      const ta = side === 1 ? tSill + 0.03 : Math.PI - tBelt + 0.03;
      const tb = side === 1 ? tBelt - 0.03 : Math.PI - tSill - 0.03;
      const e0 = snapE(s.door2[0] * k);
      const e1 = snapE(s.door2[1] * k);
      b.add(crease(patch(S, axis, e0, e1, ta, tb, 12, 8, 3e-3 * k), 55), L.body);
      const hp = S(e0 + 0.06, side === 1 ? tBelt - 0.18 : Math.PI - tBelt + 0.18);
      b.add(rbox(0.02 * k, 0.025 * k, 0.14 * k, 8e-3 * k), L.chrome, { p: [hp[0] + side * 8e-3 * k, hp[1], hp[2]] });
      const sw = 32e-4;
      for (const ee of [e0, e1]) b.add(patch(S, axis, ee - sw, ee + sw, ta - 0.02, tb + 0.02, 1, 8, 45e-4 * k), L.dark);
      const tl = side === 1 ? ta : tb;
      b.add(patch(S, axis, e0, e1, tl - 0.012, tl + 0.012, 10, 1, 45e-4 * k), L.dark);
    }
  }
  const GU = o.lowRes ? 16 : 32;
  const GV = o.lowRes ? 10 : 20;
  const keepG = (i, j) => {
    if (!opening) return true;
    const e = -1 + 2 * (i + 0.5) / GU;
    const t = (j + 0.5) / GV * Math.PI;
    const side = t < Math.PI * 0.32 || t > Math.PI * 0.68;
    if (rear && side && e > rG0 + 0.01 && e < rG1 - 0.01) return false;
    return !(side && e > dG0 + 0.01 && e < dG1 - 0.01);
  };
  b.add(surface(GU, GV, (u, v) => G(-1 + 2 * u, v * Math.PI), { flip: true, keep: keepG }), L.glass);
  b.add(crease(patch(G, axisG, -0.9, 0.86, Math.PI * 0.36, Math.PI * 0.64, 24, 6, 6e-3 * k), 50), L.body);
  const pillar = (e0, e1) => {
    b.add(crease(patch(G, axisG, e0, e1, 0, Math.PI * 0.4, 3, 8, 5e-3 * k), 50), L.body);
    b.add(crease(patch(G, axisG, e0, e1, Math.PI * 0.6, Math.PI, 3, 8, 5e-3 * k), 50), L.body);
  };
  pillar(0.7, 0.86);
  if (s.door2 && opening) {
    b.add(crease(patch(G, axisG, dG0 - 0.09, dG0 + 5e-3, 0, Math.PI * 0.4, 3, 8, 6e-3 * k), 50), L.trim);
    b.add(crease(patch(G, axisG, dG0 - 0.09, dG0 + 5e-3, Math.PI * 0.6, Math.PI, 3, 8, 6e-3 * k), 50), L.trim);
  } else pillar(dG0 - 0.05, dG0 + 0);
  if (o.quarter) pillar(-1, eOfZb(o.quarter * k));
  else pillar(-0.92, -0.62);
  for (const side of [1, -1]) {
    const rng = (a, c) => {
      const x = side === 1 ? a : Math.PI - a;
      const y = side === 1 ? c : Math.PI - c;
      return x < y ? [x, y] : [y, x];
    };
    const [ta, tb] = rng(0.08, 0.62);
    const lr = o.lowRes ? 3 : 8;
    b.add(twoFace(patch(S, axis, 0.935, 0.982, ta, tb, o.lowRes ? 2 : 5, lr, 3e-3 * k)), "glow.warm");
    const [ra, rb] = rng(0.15, 0.7);
    b.add(twoFace(patch(S, axis, -0.985, -0.93, ra, rb, o.lowRes ? 2 : 5, lr, 3e-3 * k)), "glow.bad");
    const [ba, bb] = rng(-1.45, -0.2);
    b.add(twoFace(crease(patch(S, axis, 0.84, 0.999, ba, bb, o.lowRes ? 3 : 6, o.lowRes ? 3 : 5, 6e-3 * k), 50)), L.trim);
    b.add(twoFace(crease(patch(S, axis, -0.999, -0.84, ba, bb, o.lowRes ? 3 : 6, o.lowRes ? 3 : 5, 6e-3 * k), 50)), L.trim);
    const [ga, gb] = rng(-0.38, 0.06);
    b.add(twoFace(patch(S, axis, 0.975, 0.9995, ga, gb, 2, 4, 8e-3 * k)), L.dark);
    const [sa, sb] = rng(-Math.PI * 0.44, tSill);
    b.add(crease(patch(S, axis, -0.845, 0.845, sa, sb, o.lowRes ? 14 : 40, o.lowRes ? 1 : 2, 6e-3 * k), 50), L.trim);
    const [sc, sd] = rng(tSill, -Math.PI * 0.075);
    const doorE = panels.filter((p) => p.side === side);
    const nb = o.lowRes ? 20 : 60;
    b.add(crease(patch(S, axis, -0.845, 0.845, sc, sd, nb, o.lowRes ? 1 : 2, 6e-3 * k, (i) => {
      const e = lerp(-0.845, 0.845, (i + 0.5) / nb);
      return !doorE.some((p) => e > p.e0 - 0.01 && e < p.e1 + 0.01);
    }), 50), L.trim);
    const [ga2, gb2] = side === 1 ? [0, 0.07] : [Math.PI - 0.07, Math.PI];
    const winE = panels.filter((p) => p.side === side && p.g0 !== void 0).map((p) => [p.g0 - 0.02, p.g1 + 0.02]);
    const ng = o.lowRes ? 14 : 40;
    b.add(patch(G, axisG, -0.93, 0.7, ga2, gb2, ng, 1, 6e-3 * k, (i) => {
      const e = lerp(-0.93, 0.7, (i + 0.5) / ng);
      return !winE.some(([a, z]) => e > a && e < z);
    }), L.chrome);
  }
  if (!o.lowRes) b.add(rbox(0.36 * k, 0.11 * k, 0.012 * k, 5e-3 * k), "paint.white", { p: [0, bot(HL * 0.99) + 0.14 * k, HL + 0.012 * k] });
  if (!o.lowRes) b.add(rbox(0.36 * k, 0.11 * k, 0.012 * k, 5e-3 * k), "paint.white", { p: [0, bot(-HL * 0.99) + 0.2 * k, -HL - 0.012 * k] });
  const wheels = [];
  const wx = HW - wW / 2 - 0.035 * k;
  const names = o.names ?? CAR_WHEELS;
  const style = o.wheelStyle ?? "alloy";
  let wi = 0;
  for (const za of o.noWheels ? [] : axles) {
    for (const side of [1, -1]) {
      const xIn = side * (wx - wW * 0.75);
      b.add(
        twoFace(surface(
          10,
          1,
          (u, v) => {
            const a = Math.PI * (0.05 + 0.9 * u);
            return [lerp(xIn, side * HW * 0.98, v), wR + Math.sin(a) * archR * 0.97, za + Math.cos(a) * archR * 0.97];
          },
          { flip: side === 1 }
        )),
        L.dark
      );
      b.add(twoFace(disc(archR, 16).rotateZ(side * Math.PI / 2)), L.dark, { p: [xIn, wR, za] });
      const wp = carWheel(b.at({ p: [side * wx, wR, za], r: [0, side === 1 ? 0 : Math.PI, 0] }), {
        r: wR,
        width: wW,
        look: L.tyre,
        rim: style === "steel" ? "metal.steel" : style === "sport" ? "metal.dark" : L.rim,
        spokes: 0,
        name: names[wi++]
      });
      rimFace(wp, wR, wW, style, L.rim);
      wheels.push([side * wx, wR, za]);
    }
  }
  return { S, G, axis, axisG, topAt: top, wheels, floorY };
}
function rimFace(w, r, width, style, rim) {
  const x = width * 0.28;
  const face = (g) => g.rotateZ(-Math.PI / 2);
  if (style === "steel") {
    w.add(face(cyl(r * 0.6, width * 0.06, 24)), "metal.steel", { p: [x, 0, 0] });
    w.add(face(torus(r * 0.48, r * 0.035, 6, 24).rotateX(Math.PI / 2)), "metal.brushed", { p: [x + width * 0.03, 0, 0] });
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * TAU;
      w.add(face(cyl(r * 0.07, width * 0.02, 10)), "plastic.dark", { p: [x + width * 0.031, Math.cos(a) * r * 0.36, Math.sin(a) * r * 0.36] });
    }
    w.add(lathe([[0, width * 0.08], [r * 0.2, width * 0.08], [r * 0.18, width * 0.14], [0, width * 0.17]], 16, 40).rotateZ(-Math.PI / 2), "metal.chrome", { p: [x, 0, 0] });
    return;
  }
  const sport = style === "sport";
  w.add(face(cyl(r * 0.6, width * 0.04, 24)), "plastic.dark", { p: [x - width * 0.02, 0, 0] });
  w.add(face(torus(r * 0.6, r * 0.035, 5, 24).rotateX(Math.PI / 2)), sport ? "metal.chrome" : rim, { p: [x + width * 0.02, 0, 0] });
  const n = sport ? 10 : 5;
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU;
    const wd = sport ? r * 0.05 : r * 0.13;
    w.add(cbox(width * 0.06, r * 0.46, wd, wd * 0.25), sport ? "metal.dark" : rim, { p: [x + width * 0.03, Math.cos(a) * r * 0.36, Math.sin(a) * r * 0.36], r: [a, 0, 0] });
  }
  w.add(face(cyl(r * 0.15, width * 0.1, 14)), sport ? "metal.chrome" : rim, { p: [x + width * 0.04, 0, 0] });
  w.add(face(cyl(r * 0.06, width * 0.11, 10)), sport ? "paint.primary" : "plastic.dark", { p: [x + width * 0.045, 0, 0] });
}
function carInterior(b, s, info, L, k = 1) {
  const zd = (s.door[0] + s.door[1]) / 2 * k;
  const fy = info.floorY;
  b.add(cbox(s.W * 0.8 * k, 0.03 * k, (s.zb[1] - s.zb[0]) * 0.9 * k, 0.01 * k), L.dark, { p: [0, fy, (s.zb[0] + s.zb[1]) * 0.5 * k] });
  const seatZ = zd - 0.2 * k;
  const sc = Math.min(1, (s.roof * k - fy - 0.12 * k) / (1.1 * k));
  for (const x of [0.38, -0.38]) {
    b.add(cbox(0.5 * k, 0.14 * k, 0.5 * k, 0.05 * k), L.seat, { p: [x * k, fy + 0.25 * k * sc, seatZ] });
    b.add(cbox(0.5 * k, 0.62 * k * sc, 0.14 * k, 0.05 * k), L.seat, { p: [x * k, fy + 0.6 * k * sc, seatZ - 0.27 * k], r: [-0.22, 0, 0] });
    b.add(cbox(0.26 * k, 0.16 * k, 0.1 * k, 0.04 * k), L.seat, { p: [x * k, fy + 1 * k * sc, seatZ - 0.37 * k], r: [-0.22, 0, 0] });
    b.add(cbox(0.2 * k, 0.18 * k, 0.4 * k, 0.03 * k), L.trim, { p: [x * k, fy + 0.1 * k, seatZ] });
  }
  if (s.door2) b.add(cbox(1.3 * k, 0.5 * k, 0.5 * k, 0.06 * k), L.seat, { p: [0, fy + 0.3 * k, seatZ - 0.95 * k] });
  const dz = s.zb[1] * k - 0.3 * k;
  const dy = Math.min(info.topAt(dz), info.topAt(s.zb[1] * k)) - 0.1 * k;
  b.add(cbox(s.W * 0.8 * k, 0.12 * k, 0.4 * k, 0.04 * k), L.dark, { p: [0, dy, dz] });
  const sw = b.at({ p: [0.38 * k, dy + 0.02 * k, dz - 0.32 * k], r: [-0.5, 0, 0] });
  sw.add(torus(0.18 * k, 0.018 * k, 8, 24), L.trim);
  sw.add(cyl(0.05 * k, 0.03 * k, 12).rotateX(Math.PI / 2), L.trim, { p: [0, 0, -0.02 * k] });
  sw.add(cbox(0.34 * k, 0.03 * k, 0.02 * k, 0.01 * k), L.trim);
  sw.add(rod([0, 0, -0.02 * k], [0, 0, 0.3 * k], 0.02 * k, 0.025 * k, 8), L.trim);
  return { seat: [0.38 * k, fy + 0.33 * k * sc, seatZ], eye: [0.38 * k, fy + 0.95 * k * sc, seatZ - 0.15 * k] };
}
function pod(o) {
  const rx = (z) => knots(o.rx, z);
  const ry = (z) => knots(o.ry, z);
  const yc = (z) => knots(o.yc, z);
  const S = (e, t) => {
    const z = lerp(o.z0, o.z1, (e + 1) / 2);
    return [rx(z) * sgnPow(Math.cos(t), 2 / o.n), yc(z) + ry(z) * sgnPow(Math.sin(t), 2 / o.n), z];
  };
  return { S, axis: (p) => [0, yc(p[2]), p[2]], eOf: (z) => (z - o.z0) / (o.z1 - o.z0) * 2 - 1, rx, ry, yc };
}
function podShell(b, P, look, dark, holes, NU = 72, NV = 32) {
  const snapE = (e) => Math.round((e + 1) / 2 * NU) / NU * 2 - 1;
  const snapT = (t) => -Math.PI / 2 + Math.round((t + Math.PI / 2) / TAU * NV) / NV * TAU;
  const R = holes.map((h) => ({ e0: snapE(h.e0), e1: snapE(h.e1), t0: snapT(h.t0), t1: snapT(h.t1) }));
  const keep = (i, j) => {
    const e = -1 + 2 * (i + 0.5) / NU;
    const t = -Math.PI / 2 + (j + 0.5) / NV * TAU;
    return !R.some((r) => e > r.e0 && e < r.e1 && t > r.t0 && t < r.t1);
  };
  b.add(crease(surface(NU, NV, (u, v) => P.S(-1 + 2 * u, -Math.PI / 2 + v * TAU), { closedV: true, flip: true, keep }), 55), look);
  if (R.length) {
    const IU = 36;
    const IV = 16;
    const keepIn = (i, j) => {
      const ea = -0.99 + 1.98 * i / IU;
      const eb = -0.99 + 1.98 * (i + 1) / IU;
      const ta = -Math.PI / 2 + j / IV * TAU;
      const tb = -Math.PI / 2 + (j + 1) / IV * TAU;
      return !R.some((r) => eb > r.e0 && ea < r.e1 && tb > r.t0 && ta < r.t1);
    };
    b.add(
      surface(
        IU,
        IV,
        (u, v) => {
          const p = P.S(-0.99 + 1.98 * u, -Math.PI / 2 + v * TAU);
          const a = P.axis(p);
          return [p[0] * 0.95, a[1] + (p[1] - a[1]) * 0.95, p[2]];
        },
        { closedV: true, keep: keepIn }
      ),
      dark
    );
  }
  return R;
}
const mirT = (t0, t1) => [Math.PI - t1, Math.PI - t0];
function bar(pts, w, h, curve = "centripetal", seg = 0) {
  return sweep(pts, () => [h / 2, w / 2], {
    seg: seg || Math.max(2, (pts.length - 1) * 6),
    radial: 16,
    up: [0, 1, 0],
    curve,
    section: (a) => [sgnPow(Math.cos(a), 0.25), sgnPow(Math.sin(a), 0.25)]
  });
}
function arcPts(c, r, a0, a1, n, y = 0) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const a = lerp(a0, a1, i / n);
    out.push([c[0] + Math.cos(a) * r, y, c[2] + Math.sin(a) * r]);
  }
  return out;
}
function propeller(b, r, look, hub, blades = 2, chord = r * 0.14) {
  for (let i = 0; i < blades; i++) {
    const a = i / blades * TAU;
    const sh = roundShape([[-chord * 0.35, r * 0.12], [chord * 0.5, r * 0.15], [chord * 0.55, r * 0.75], [chord * 0.3, r], [-chord * 0.3, r], [-chord * 0.45, r * 0.6]], chord * 0.25, 3);
    b.at({ r: [0, 0, a] }).add(extrude(sh, chord * 0.12, { bevel: chord * 0.04, bevelSegs: 1 }), look, { r: [0, 0.3, 0] });
  }
  b.add(lathe([[0, -r * 0.05], [r * 0.12, -r * 0.05], [r * 0.11, r * 0.08], [r * 0.06, r * 0.2], [0, r * 0.25]], 16, 50).rotateX(Math.PI / 2), hub);
}
function twistBlade(r0, r1, cRoot, cTip, pRoot, pTip, thick) {
  return surface(6, 10, (u, v) => {
    const x = lerp(r0, r1, u);
    const tipRound = u > 0.85 ? Math.sqrt(Math.max(0.05, 1 - ((u - 0.85) / 0.15) ** 2)) : 1;
    const ch = lerp(cRoot, cTip, u) * tipRound;
    const a = v * TAU;
    const cz = Math.cos(a) * ch / 2;
    const cy = Math.sin(a) * thick * (1 - 0.5 * u) * 0.5;
    const pt = lerp(pRoot, pTip, u);
    return [x, cy * Math.cos(pt) + cz * Math.sin(pt), -cy * Math.sin(pt) + cz * Math.cos(pt)];
  }, { closedV: true });
}
function stretchPart(obj, name, v) {
  const o = obj.getObjectByName(name);
  if (!o) return;
  const len = o.getObjectByName("len")?.position.z ?? 1;
  o.scale.z = (len + 0.6 * v) / len;
}
const lib36a = {
  car: {
    desc: "Configurable car, 4.3-4.9 m: lofted body with opening doors (doorL/doorR front, doorL2/doorR2 rear on the 4-door sedan and SUV; empty pivots on the coupe / van), hood and trunk, dark rocker band, chrome belt line, tinted greenhouse, seats, dash and steering wheel, 4 wheel pivots (spin rotation.x), lights, bumpers and a dirt layer; sedan, sports, van, SUV or race car; params.wheels alloy (5-spoke) / sport (10-spoke) / steel (pressed disc)",
    category: "vehicles",
    tags: ["car", "vehicle", "auto", "showroom", "configurator", "car wash", "mechanic", "garage", "drive", "race"],
    variants: ["sedan", "sports", "van", "suv", "race"],
    slots: { body: "paint.primary", glass: "glass.tinted", trim: "plastic.dark", rims: "metal.chrome", tyre: "rubber.black", seat: "fabric.dark", stripe: "paint.white" },
    anchors: ["body", "doorL", "doorR", "doorL2", "doorR2", "hood", "trunk", "wheelFL", "wheelFR", "wheelRL", "wheelRR", "seat", "eye", "dirt"],
    params: { wheels: "wheel style: 'alloy' (5 spokes), 'sport' (10 dark spokes) or 'steel' (white steel rim)" },
    budget: "large",
    states: {
      doorL: { desc: "left (+X, driver) door open 0..1", default: 0, range: [0, 1], apply: (obj, v) => hingePart(obj, "doorL", "y", -1.15 * Number(v)) },
      doorR: { desc: "right (-X) door open 0..1", default: 0, range: [0, 1], apply: (obj, v) => hingePart(obj, "doorR", "y", 1.15 * Number(v)) },
      doorL2: { desc: "left rear door open 0..1 (4-door variants)", default: 0, range: [0, 1], apply: (obj, v) => hingePart(obj, "doorL2", "y", -1.1 * Number(v)) },
      doorR2: { desc: "right rear door open 0..1 (4-door variants)", default: 0, range: [0, 1], apply: (obj, v) => hingePart(obj, "doorR2", "y", 1.1 * Number(v)) },
      hood: { desc: "hood open 0..1", default: 0, range: [0, 1], apply: (obj, v) => hingePart(obj, "hood", "x", -1 * Number(v)) },
      trunk: { desc: "trunk lid open 0..1 (van: none)", default: 0, range: [0, 1], apply: (obj, v) => hingePart(obj, "trunk", "x", 1.1 * Number(v)) },
      dirt: {
        desc: "mud and grime 0..1 (three layers; a car wash scrubs it back to 0)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const d = Number(v);
          show(obj, "dirt1", d > 0.01);
          show(obj, "dirt2", d > 0.4);
          show(obj, "dirt3", d > 0.75);
        }
      },
      wheelSpin: { desc: "wheel roll angle (radians)", default: 0, apply: (obj, v) => spinParts(obj, CAR_WHEELS, "x", Number(v), false) }
    },
    gallery: {
      sports: { variant: "sports", params: { wheels: "sport" } },
      van: { variant: "van", params: { wheels: "steel" } },
      suv: { variant: "suv", slots: { body: "paint.secondary" } },
      race: { variant: "race" },
      open: { state: { doorL: 1, doorR: 1, doorL2: 1, doorR2: 1, hood: 1, trunk: 1 } },
      dirty: { state: { dirt: 1 }, params: { wheels: "steel" } }
    },
    build(c) {
      const b = c.b;
      const v = c.variant in CARS ? c.variant : "sedan";
      const s = CARS[v];
      const bodyL = c.m("body", v === "van" ? "paint.accent" : void 0);
      const L = { body: bodyL, glass: c.m("glass"), trim: c.m("trim"), chrome: "metal.chrome", tyre: c.m("tyre"), rim: c.m("rims"), seat: c.m("seat"), dark: "plastic.dark", card: "plastic.grey" };
      const info = carBody(b, s, L, { wheelStyle: c.param("wheels", v === "van" ? "steel" : v === "sports" || v === "race" ? "sport" : "alloy"), quarter: v === "van" ? -1.32 : void 0, rearDoors: v === "sedan" || v === "suv" });
      if (!(v === "sedan" || v === "suv")) {
        const dz = s.door2 ? (s.door2[0] + s.door2[1]) / 2 : s.door[0] - 0.4;
        b.part("doorL2", { p: [s.W / 2, 0.7, dz] });
        b.part("doorR2", { p: [-s.W / 2, 0.7, dz] });
      }
      const ins = carInterior(b, s, info, L);
      b.mark("seat", ins.seat);
      b.mark("eye", ins.eye);
      b.mark("body", [0, info.topAt(0) * 0.6, 0]);
      const HL = s.L / 2;
      const hz = (s.hood[0] + s.hood[1]) / 2;
      const ey = info.topAt(hz);
      const eb = b.at({ p: [0, ey - 0.42, hz] });
      eb.add(rbox(0.62, 0.3, 0.5, 0.05), "metal.brushed");
      eb.add(rbox(0.5, 0.08, 0.42, 0.03), "plastic.grey", { p: [0, 0.18, 0] });
      for (let i = 0; i < 4; i++) eb.add(rbox(0.52, 0.015, 0.03, 6e-3), "metal.dark", { p: [0, 0.225, -0.15 + i * 0.1] });
      eb.add(cyl(0.16, 0.08, 20), "plastic.dark", { p: [-0.36, 0.2, -0.05] });
      eb.add(cyl(0.165, 0.02, 20), "metal.chrome", { p: [-0.36, 0.25, -0.05] });
      eb.add(rbox(0.22, 0.18, 0.16, 0.02), "plastic.dark", { p: [0.42, 0.1, 0.12] });
      eb.add(cyl(0.02, 0.025, 10), "paint.primary", { p: [0.36, 0.2, 0.12] });
      eb.add(cyl(0.02, 0.025, 10), "paint.dark", { p: [0.48, 0.2, 0.12] });
      eb.add(cyl(0.035, 0.03, 14), "paint.accent", { p: [0.1, 0.23, 0.1] });
      eb.add(cyl(0.03, 0.03, 14), M(3108822, "plastic"), { p: [0.42, 0.06, -0.2] });
      eb.add(rbox(0.16, 0.14, 0.14, 0.02), "plastic.white", { p: [0.42, -0.04, -0.2] });
      eb.add(cyl(0.028, 0.03, 14), "glow.bad", { p: [-0.12, 0.23, -0.14] });
      const dirtRoot = b.part("dirt");
      const dirtCols = [9400392, 6177830, 3811866];
      for (let layer = 1; layer <= 3; layer++) {
        const part = dirtRoot.part(`dirt${layer}`);
        const top = [0.12, 0.02, -0.08][layer - 1] * Math.PI;
        const look = M(dirtCols[layer - 1], "matte");
        for (const side of [1, -1]) {
          const sd = layer * 3.1 + side * 1.7;
          const tTop = (e) => top + 0.06 * Math.sin(e * 6 + sd) + 0.035 * Math.sin(e * 15.3 + sd * 2.3) + 0.015 * Math.sin(e * 33 + sd * 0.7);
          const g = patchFn(info.S, info.axis, 22, [6, 5, 4][layer - 1], (u, w) => {
            const e = lerp(-0.975, 0.975, u);
            const t = lerp(-Math.PI * 0.46, tTop(e), w);
            return [e, side === 1 ? t : Math.PI - t];
          }, 8e-3 + layer * 25e-4);
          tint(g, (x, y, z) => 0.82 + 0.18 * (0.5 + 0.5 * Math.sin(z * 9 + y * 23 + x * 3 + sd)));
          part.add(g, look);
        }
      }
      const roofPts = [];
      for (let i = 0; i <= 40; i++) for (let j = 0; j <= 24; j++) roofPts.push(info.G(-1 + 2 * i / 40, j / 24 * Math.PI));
      const roofY = (x, z) => {
        let best = 1e9;
        let y = s.roof;
        for (const p of roofPts) {
          const d = (p[0] - x) ** 2 + (p[2] - z) ** 2;
          if (d < best) {
            best = d;
            y = p[1];
          }
        }
        return y;
      };
      if (v === "van" || v === "suv") {
        const z0 = v === "van" ? -2 : -1.6;
        const z1 = v === "van" ? 0.6 : 0.1;
        const rx = s.hwT * 0.78;
        for (const x of [-rx, rx]) {
          const ry = Math.max(roofY(x, z0), roofY(x, z1), roofY(x, (z0 + z1) / 2)) + 0.07;
          b.add(sweep([[x, ry, z0 - 0.04], [x, ry, z1 + 0.04]], 0.0125, { seg: 2, radial: 10, caps: "round" }), "metal.dark");
          for (const z of [z0, (z0 + z1) / 2, z1]) {
            const fy = roofY(x, z) - 0.02;
            b.add(cbox(0.05, ry - fy + 0.01, 0.1, 0.01), "plastic.dark", { p: [x, (ry + fy) / 2, z] });
          }
        }
      }
      if (v === "race") {
        const stripe = c.m("stripe");
        b.add(crease(patch(info.S, info.axis, -0.97, 0.995, Math.PI * 0.5 - 0.14, Math.PI * 0.5 + 0.14, 40, 2, 9e-3), 50), stripe);
        b.add(crease(patch(info.G, info.axisG, -0.88, 0.84, Math.PI * 0.45, Math.PI * 0.55, 24, 2, 0.012), 50), stripe);
        const deck = info.topAt(-1.95);
        const wy = deck + 0.17;
        b.add(extrude(roundShape(foil(0.28, 0.12), 4e-3, 1), 1.44, { bevel: 6e-3 }), "paint.dark", { p: [0, wy, -1.84], r: basis([0, 0, -1], [0, 1, 0], [1, 0, 0]) });
        for (const x of [-0.72, 0.72]) b.add(cbox(0.012, 0.16, 0.32, 4e-3), "paint.dark", { p: [x, wy - 0.01, -1.98] });
        for (const x of [-0.36, 0.36]) b.add(cbox(0.05, wy - deck + 0.04, 0.12, 0.012), "paint.dark", { p: [x, (wy + deck) / 2 - 0.01, -1.97], r: [0.25, 0, 0] });
        for (const side of [1, -1]) {
          const tm = side === 1 ? 0.12 : Math.PI - 0.12;
          b.add(patch(info.S, info.axis, -0.08, 0.15, tm - 0.36, tm + 0.36, 6, 6, 8e-3), "paint.white");
          const p0 = info.S(0.035, tm);
          b.add(rbox(0.016, 0.24, 0.05, 6e-3), "ink", { p: [p0[0] + side * 6e-3, p0[1], p0[2]] });
        }
      }
      if (v === "van") {
        const zr = -s.L / 2 - 6e-3;
        const tg = b.part("trunk", { p: [0, 1.92, zr] });
        tg.add(rbox(1.2, 1.32, 0.03, 0.012), bodyL, { p: [0, -0.68, -0.012] });
        tg.add(rbox(1, 0.5, 0.02, 0.01), c.m("glass"), { p: [0, -0.34, -0.03] });
        tg.add(rbox(1.04, 0.54, 0.014, 0.01), c.m("trim"), { p: [0, -0.34, -0.024] });
        tg.add(rbox(0.22, 0.04, 0.03, 0.012), "metal.chrome", { p: [0, -0.86, -0.035] });
        tg.add(rbox(0.5, 0.012, 0.012, 4e-3), c.m("trim"), { p: [0.1, -0.56, -0.045], r: [0, 0, 0.5] });
        for (const side of [1, -1]) {
          const ta = side === 1 ? Math.PI * 0.27 : Math.PI * 0.7;
          b.add(patch(info.S, info.axis, -2.15 / HL, -1.2 / HL, ta, ta + Math.PI * 0.03, 12, 1, 6e-3), "plastic.dark");
        }
      }
      if (v === "suv") {
        b.add(cyl(0.36, 0.2, 18).rotateX(Math.PI / 2), c.m("tyre"), { p: [0, 0.8, -2.56] });
        b.add(cyl(0.22, 0.03, 14).rotateX(Math.PI / 2), c.m("rims"), { p: [0, 0.8, -2.575] });
        b.add(cbox(1, 0.28, 0.06, 0.012), "plastic.dark", { p: [0, 0.76, HL - 0.01] });
        for (const y of [0.625, 0.895]) b.add(cbox(1.06, 0.03, 0.03, 8e-3), "metal.chrome", { p: [0, y, HL + 0.02] });
        for (const x of [-0.515, 0.515]) b.add(cbox(0.03, 0.3, 0.03, 8e-3), "metal.chrome", { p: [x, 0.76, HL + 0.02] });
        for (const y of [0.68, 0.76, 0.84]) b.add(cbox(0.98, 0.018, 0.02, 6e-3), "metal.chrome", { p: [0, y, HL + 0.022] });
        for (let i = -5; i <= 5; i++) b.add(cbox(0.012, 0.25, 0.03, 4e-3), "metal.dark", { p: [i * 0.085, 0.76, HL + 0.01] });
        b.add(cyl(0.05, 0.012, 16).rotateX(Math.PI / 2), "metal.chrome", { p: [0, 0.76, HL + 0.04] });
        b.add(rbox(1.1, 0.04, 0.36, 0.015), "metal.brushed", { p: [0, 0.34, HL - 0.18], r: [-0.35, 0, 0] });
        for (const x of [-0.4, 0.4]) b.add(rbox(0.08, 0.06, 0.04, 0.012), "metal.dark", { p: [x, 0.47, HL + 0] });
      }
    }
  },
  raceCar: {
    desc: "Open-wheel race car (formula style), 5.0 m: carbon tub with raised nose, driver helmet in the cockpit, halo, sidepods, airbox, front and rear wings, exposed wheels wheel0..3 (FL, FR, RL, RR) on wishbones; jackFront / jackRear points and a fuelCap for pit-stop games",
    category: "vehicles",
    tags: ["race car", "formula", "f1", "pit stop", "racing", "open wheel", "grand prix"],
    slots: { body: "paint.primary", accent: "paint.white", carbon: "paint.dark", tyre: "rubber.black", helmet: "paint.accent" },
    anchors: ["wheel0", "wheel1", "wheel2", "wheel3", "jackFront", "jackRear", "fuelCap", "seat", "eye"],
    budget: "large",
    states: {
      wheelSpin: { desc: "wheel roll angle (radians)", default: 0, apply: (obj, v) => spinParts(obj, ["wheel0", "wheel1", "wheel2", "wheel3"], "x", Number(v), false) },
      steer: { desc: "front wheel steer -1..1 (left positive)", default: 0, range: [-1, 1], apply: (obj, v) => {
        hingePart(obj, "steerL", "y", 0.4 * Number(v));
        hingePart(obj, "steerR", "y", 0.4 * Number(v));
      } }
    },
    build(c) {
      const b = c.b;
      const body = c.m("body");
      const carbon = c.m("carbon");
      const accent = c.m("accent");
      const tub = sweep(
        [[0, 0.24, 2.42], [0, 0.3, 1.7], [0, 0.38, 0.9], [0, 0.4, 0.1], [0, 0.4, -0.8], [0, 0.36, -1.6], [0, 0.32, -2.05]],
        (t) => {
          const rx = knots([[0, 0.05], [0.18, 0.12], [0.4, 0.27], [0.62, 0.3], [0.85, 0.2], [1, 0.1]], t);
          const ry = knots([[0, 0.05], [0.18, 0.1], [0.4, 0.2], [0.62, 0.22], [0.85, 0.16], [1, 0.08]], t);
          return [rx, ry];
        },
        { seg: 40, radial: 18, caps: ["round", true] }
      );
      b.add(tub, body);
      b.add(sweep([[0, 0.33, 2.2], [0, 0.4, 1.4], [0, 0.5, 0.8]], (t) => [0.03 + 0.02 * t, 0.012], { seg: 10, radial: 8 }), accent);
      b.add(rbox(0.2, 0.012, 0.22, 0.04), accent, { p: [0, 0.505, 1.15], r: [0.1, 0, 0] });
      b.add(rbox(0.03, 6e-3, 0.14, 8e-3), "ink", { p: [0, 0.513, 1.15], r: [0.1, 0, 0] });
      b.add(ellipsoid(0.24, 0.05, 0.5, 18, 8), "plastic.dark", { p: [0, 0.6, 0.1] });
      b.add(sphere(0.13, 16, 12), c.m("helmet"), { p: [0, 0.72, -0.02] });
      b.add(ellipsoid(0.11, 0.04, 0.06, 12, 8), "glass.tinted", { p: [0, 0.73, 0.08] });
      const halo = [[-0.22, 0.6, -0.34], [-0.23, 0.79, -0.1], [-0.12, 0.85, 0.16], [0, 0.86, 0.24], [0.12, 0.85, 0.16], [0.23, 0.79, -0.1], [0.22, 0.6, -0.34]];
      b.add(sweep(halo, 0.024, { seg: 24, radial: 10 }), carbon);
      b.add(sweep([[0, 0.86, 0.24], [0, 0.72, 0.42], [0, 0.6, 0.5]], 0.022, { seg: 8, radial: 10 }), carbon);
      for (const s of [1, -1]) {
        b.add(sweep([[s * 0.48, 0.32, 0.55], [s * 0.5, 0.32, 0.1], [s * 0.45, 0.3, -0.6], [s * 0.28, 0.28, -1.3]], (t) => [0.2 * (1 - 0.5 * t), 0.16 * (1 - 0.45 * t)], { seg: 16, radial: 14, caps: true }), body);
        b.add(ellipsoid(0.17, 0.12, 0.03, 14, 8), "plastic.dark", { p: [s * 0.48, 0.33, 0.56] });
        b.add(sweep([[s * 0.66, 0.38, 0.4], [s * 0.7, 0.38, -0.4]], () => [0.01, 0.07], { seg: 2, radial: 8 }), carbon);
      }
      b.add(sweep([[0, 0.86, -0.28], [0, 0.82, -0.7], [0, 0.66, -1.3], [0, 0.46, -1.85]], (t) => [0.13 * (1 - 0.6 * t), 0.14 * (1 - 0.4 * t)], { seg: 16, radial: 14, caps: true }), body);
      b.add(ellipsoid(0.08, 0.09, 0.02, 12, 8), "plastic.dark", { p: [0, 0.87, -0.26] });
      b.add(rbox(0.012, 0.34, 0.8, 5e-3), accent, { p: [0, 0.82, -1.15] });
      b.add(rbox(1.3, 0.03, 2.9, 0.012), carbon, { p: [0, 0.07, -0.35] });
      b.add(rbox(0.3, 0.02, 2.7, 8e-3), "wood.mid", { p: [0, 0.045, -0.35] });
      const fw = b.at({ p: [0, 0.1, 2.62] });
      fw.add(extrude(roundShape(foil(0.42, 0.12), 4e-3, 1), 1.84, { bevel: 5e-3 }), carbon, { r: basis([0, 0, -1], [0, 1, 0], [1, 0, 0]) });
      fw.add(extrude(roundShape(foil(0.22, 0.12), 4e-3, 1), 1.7, { bevel: 5e-3 }), body, { p: [0, 0.07, -0.34], r: basis([0, -0.3, -1], [0, 1, -0.3], [1, 0, 0]) });
      for (const s of [1, -1]) fw.add(rbox(0.014, 0.2, 0.56, 6e-3), body, { p: [s * 0.93, 0.06, -0.26] });
      b.add(rod([0.12, 0.22, 2.25], [0.2, 0.12, 2.4], 0.015, 0.015, 6), carbon);
      b.add(rod([-0.12, 0.22, 2.25], [-0.2, 0.12, 2.4], 0.015, 0.015, 6), carbon);
      const rw = b.at({ p: [0, 0.86, -2] });
      rw.add(extrude(roundShape(foil(0.36, 0.14), 4e-3, 1), 1, { bevel: 5e-3 }), carbon, { r: basis([0, 0, -1], [0, 1, 0], [1, 0, 0]) });
      rw.add(extrude(roundShape(foil(0.2, 0.14), 4e-3, 1), 1, { bevel: 5e-3 }), body, { p: [0, 0.12, -0.24], r: basis([0, -0.5, -1], [0, 1, -0.5], [1, 0, 0]) });
      for (const s of [1, -1]) rw.add(rbox(0.016, 0.48, 0.62, 8e-3), body, { p: [s * 0.51, -0.06, -0.26] });
      b.add(rbox(0.04, 0.5, 0.12, 0.012), carbon, { p: [0, 0.6, -2.12] });
      b.add(rbox(0.14, 0.16, 0.2, 0.02), carbon, { p: [0, 0.27, -2.07] });
      b.add(rbox(0.08, 0.06, 0.03, 0.01), "glow.bad", { p: [0, 0.3, -2.175] });
      const tyre = c.m("tyre");
      const W = [
        ["wheel0", 0.79, 1.62, 0.34, 0.3],
        ["wheel1", -0.79, 1.62, 0.34, 0.3],
        ["wheel2", 0.77, -1.45, 0.36, 0.4],
        ["wheel3", -0.77, -1.45, 0.36, 0.4]
      ];
      for (const [name, x, z, r, w] of W) {
        const front = z > 0;
        const s = Math.sign(x);
        const host = front ? b.part(s > 0 ? "steerL" : "steerR", { p: [x, r, z] }) : b.at({ p: [x, r, z] });
        carWheel(host.at({ r: [0, s > 0 ? 0 : Math.PI, 0] }), { r, width: w, look: tyre, rim: "metal.dark", spokes: 8, name });
        host.add(torus(r * 0.8, 8e-3, 6, 32).rotateY(Math.PI / 2), "paint.accent", { p: [s * w * 0.48, 0, 0] });
        const hubX = x - s * w * 0.5;
        const ty = front ? 0.3 : 0.32;
        const inner = s * (front ? 0.14 : 0.22);
        b.add(rod([inner, ty + 0.1, z + 0.18], [hubX, r + 0.08, z], 0.014, 0.014, 6), carbon);
        b.add(rod([inner, ty + 0.1, z - 0.18], [hubX, r + 0.08, z], 0.014, 0.014, 6), carbon);
        b.add(rod([inner, ty - 0.08, z + 0.2], [hubX, r - 0.1, z], 0.014, 0.014, 6), carbon);
        b.add(rod([inner, ty - 0.08, z - 0.2], [hubX, r - 0.1, z], 0.014, 0.014, 6), carbon);
      }
      for (const s of [1, -1]) {
        b.add(rod([s * 0.22, 0.55, 0.55], [s * 0.42, 0.66, 0.5], 0.01, 0.01, 6), carbon);
        b.add(ellipsoid(0.07, 0.035, 0.03, 10, 6), body, { p: [s * 0.46, 0.67, 0.5] });
      }
      b.add(cyl(0.035, 0.012, 14).rotateZ(-Math.PI / 2), "metal.chrome", { p: [0.2, 0.6, -0.45] });
      b.mark("fuelCap", [0.215, 0.6, -0.45], [0, Math.PI / 2, 0]);
      b.mark("jackFront", [0, 0.2, 2.4]);
      b.mark("jackRear", [0, 0.22, -2.22]);
      b.add(rbox(0.1, 0.06, 0.08, 0.02), "metal.brushed", { p: [0, 0.22, -2.18] });
      b.mark("seat", [0, 0.32, -0.05]);
      b.mark("eye", [0, 0.74, 0]);
    }
  },
  kart: {
    desc: 'Go-kart, 1.8 m: chrome tube chassis, bucket seat, steering wheel on a column (part "steering", spin rotation.z), nose fairing with a number plate, side pods, rear bumper, engine with exhaust on the right, four slick wheels (wheelFL..RR)',
    category: "vehicles",
    tags: ["kart", "go kart", "karting", "race", "track", "drive"],
    slots: { body: "paint.primary", frame: "metal.chrome", seat: "plastic.dark", tyre: "rubber.black", accent: "paint.white" },
    anchors: ["seat", "steering", "eye", "wheelFL", "wheelFR", "wheelRL", "wheelRR"],
    states: {
      steer: { desc: "steering -1..1 (left positive)", default: 0, range: [-1, 1], apply: (obj, v) => {
        hingePart(obj, "steering", "z", -1.6 * Number(v));
        hingePart(obj, "steerL", "y", 0.45 * Number(v));
        hingePart(obj, "steerR", "y", 0.45 * Number(v));
      } },
      wheelSpin: { desc: "wheel roll angle (radians)", default: 0, apply: (obj, v) => spinParts(obj, CAR_WHEELS, "x", Number(v), false) }
    },
    build(c) {
      const b = c.b;
      const fr = c.m("frame");
      const body = c.m("body");
      const y0 = 0.075;
      const rail = [[0.3, y0, 0.78], [0.42, y0, 0.45], [0.42, y0, -0.5], [0.3, y0, -0.7], [-0.3, y0, -0.7], [-0.42, y0, -0.5], [-0.42, y0, 0.45], [-0.3, y0, 0.78]];
      b.add(sweep([...rail], 0.016, { seg: 40, radial: 8, closed: true, curve: "centripetal" }), fr);
      for (const z of [0.5, -0.1, -0.5]) b.add(rod([-0.42, y0, z], [0.42, y0, z], 0.014, 0.014, 8), fr);
      b.add(rbox(0.7, 0.012, 0.6, 6e-3), "plastic.dark", { p: [0, y0 - 0.01, 0.42] });
      b.add(rod([-0.62, 0.14, -0.5], [0.62, 0.14, -0.5], 0.02, 0.02, 10), "metal.dark");
      for (const x of [0.36, -0.36]) b.add(rbox(0.05, 0.08, 0.06, 0.01), "metal.brushed", { p: [x, 0.11, -0.5] });
      b.add(rod([-0.55, 0.12, 0.55], [0.55, 0.12, 0.55], 0.012, 0.012, 8), fr);
      const tyre = c.m("tyre");
      const wl = [
        ["wheelFL", 0.58, 0.55, 0.13, 0.13],
        ["wheelFR", -0.58, 0.55, 0.13, 0.13],
        ["wheelRL", 0.62, -0.5, 0.14, 0.2],
        ["wheelRR", -0.62, -0.5, 0.14, 0.2]
      ];
      for (const [name, x, z, r, w] of wl) {
        const s = Math.sign(x);
        const host = z > 0 ? b.part(s > 0 ? "steerL" : "steerR", { p: [x, r, z] }) : b.at({ p: [x, r, z] });
        carWheel(host.at({ r: [0, s > 0 ? 0 : Math.PI, 0] }), { r, width: w, look: tyre, rim: "metal.brushed", spokes: 6, name });
      }
      const seatL = c.m("seat");
      b.add(rbox(0.36, 0.07, 0.38, 0.03), seatL, { p: [0, 0.125, -0.22] });
      const sb = b.at({ p: [0, 0.1, -0.2], r: [-0.28, 0, 0] });
      const shell = bar(arcPts([0, 0, 0], 0.19, Math.PI * 0.05, -Math.PI * 1.05, 18).map((q) => [q[0], 0.17, q[2] * 1.05]), 0.03, 0.3, "centripetal", 24);
      const sp = shell.getAttribute("position");
      for (let i = 0; i < sp.count; i++) if (sp.getY(i) > 0.17) sp.setY(i, sp.getY(i) + Math.max(0, -sp.getZ(i)) * 0.9);
      shell.computeVertexNormals();
      sb.add(shell, seatL);
      sb.add(rbox(0.3, 0.04, 0.05, 0.02), c.m("accent"), { p: [0, 0.48, -0.19] });
      for (const x of [0.12, -0.12]) b.add(rod([x, y0, -0.25], [x, 0.1, -0.25], 0.012, 0.012, 6), fr);
      b.mark("seat", [0, 0.18, -0.22]);
      b.mark("eye", [0, 0.82, -0.12]);
      const flat = basis([1, 0, 0], [0, 0, 1], [0, -1, 0]);
      b.add(extrude(roundShape([[-0.47, 0.88], [-0.42, 0.98], [0.42, 0.98], [0.47, 0.88], [0.3, 0.64], [-0.3, 0.64]], 0.05, 3), 0.045, { bevel: 0.02 }), body, { p: [0, 0.135, 0], r: flat });
      b.add(extrude(roundShape([[-0.45, 0.88], [-0.4, 0.96], [0.4, 0.96], [0.45, 0.88], [0.29, 0.66], [-0.29, 0.66]], 0.04, 2), 0.02, { bevel: 6e-3 }), "plastic.dark", { p: [0, 0.098, 0], r: flat });
      b.add(ellipsoid(0.22, 0.075, 0.2, 16, 8), body, { p: [0, 0.165, 0.79] });
      b.add(rbox(0.26, 0.19, 0.016, 0.02), c.m("accent"), { p: [0, 0.2, 0.71], r: [-1.05, 0, 0] });
      b.add(rbox(0.035, 0.12, 0.018, 8e-3), "ink", { p: [0, 0.2045, 0.7115], r: [-1.05, 0, 0] });
      const side = basis([0, 0, 1], [0, 1, 0], [-1, 0, 0]);
      for (const s of [1, -1]) {
        b.add(extrude(roundShape([[0.33, 0.112], [0.24, 0.188], [-0.2, 0.195], [-0.32, 0.15], [-0.31, 0.108], [0.24, 0.1]], 0.03, 3), 0.13, { bevel: 0.02 }), body, { p: [s * 0.52, 0, 0], r: side });
        b.add(rbox(0.15, 0.025, 0.56, 0.01), "plastic.dark", { p: [s * 0.52, 0.098, 0] });
        b.add(rbox(8e-3, 0.03, 0.38, 4e-3), c.m("accent"), { p: [s * 0.607, 0.155, -0.01] });
        for (const z of [0.2, -0.2]) b.add(rod([s * 0.42, y0, z], [s * 0.47, 0.1, z], 0.01, 0.01, 6), fr);
      }
      b.add(rbox(1.16, 0.09, 0.08, 0.035), "plastic.dark", { p: [0, 0.15, -0.82] });
      for (const x of [0.26, -0.26]) {
        b.add(sweep([[x, y0, -0.68], [x, 0.11, -0.74], [x, 0.14, -0.78]], 0.014, { seg: 6, radial: 8 }), fr);
        b.add(cyl(0.018, 0.012, 10).rotateX(Math.PI / 2), "metal.brushed", { p: [x, 0.15, -0.865] });
      }
      const top = [0, 0.48, 0.2];
      b.add(rod([0, 0.1, 0.55], top, 0.022, 0.02, 10), "metal.dark");
      b.add(rod([0, 0.1, 0.55], [0, 0.3, 0.4], 0.032, 0.03, 10), c.m("accent"));
      b.add(rbox(0.08, 0.05, 0.06, 0.01), "metal.brushed", { p: [0, 0.1, 0.55] });
      b.add(rod([0, y0, 0.45], [0, 0.36, 0.33], 0.01, 0.01, 6), fr);
      const st = b.part("steering", { p: top, r: aim([0, 0.55, -0.6]) });
      st.add(torus(0.14, 0.017, 8, 24), "rubber.grip");
      st.add(cyl(0.035, 0.03, 12).rotateX(Math.PI / 2), c.m("accent"), { p: [0, 0, -0.01] });
      for (const a of [0, 2 * Math.PI / 3, 4 * Math.PI / 3]) st.add(rod([0, 0, 0], [Math.cos(a - Math.PI / 2) * 0.13, Math.sin(a - Math.PI / 2) * 0.13, 0], 0.01, 0.01, 6), "metal.dark");
      st.mark("grip", [0.13, 0, 0], gripRot([0, 1, 0], [0, 0, -1]));
      for (const s of [1, -1]) b.add(rbox(0.06, 0.1, 0.02, 8e-3), "metal.brushed", { p: [s * 0.08, 0.13, 0.62], r: [-0.4, 0, 0] });
      const eng = b.at({ p: [-0.34, 0, -0.38] });
      eng.add(rbox(0.22, 0.16, 0.24, 0.03), "metal.brushed", { p: [0, 0.17, 0] });
      eng.add(rbox(0.16, 0.14, 0.16, 0.025), "metal.dark", { p: [0, 0.32, 0.01] });
      for (let i = 0; i < 5; i++) eng.add(rbox(0.19, 8e-3, 0.19, 3e-3), "metal.brushed", { p: [0, 0.27 + i * 0.024, 0.01] });
      eng.add(cyl(0.085, 0.04, 18).rotateZ(Math.PI / 2), c.m("body"), { p: [-0.105, 0.18, 0] });
      eng.add(cyl(0.03, 0.03, 12).rotateZ(Math.PI / 2), "plastic.dark", { p: [-0.135, 0.18, 0] });
      eng.add(rbox(0.1, 0.12, 0.14, 0.03), "plastic.dark", { p: [0.15, 0.3, 0.06] });
      b.add(rbox(0.02, 0.06, 0.2, 0.01), "plastic.dark", { p: [-0.26, 0.15, -0.46] });
      b.add(sweep([[-0.36, 0.33, -0.3], [-0.42, 0.36, -0.2], [-0.5, 0.34, -0.32], [-0.48, 0.3, -0.62]], 0.022, { seg: 16, radial: 8 }), "metal.chrome");
      b.add(cyl(0.045, 0.2, 14).rotateX(Math.PI / 2), "metal.brushed", { p: [-0.48, 0.3, -0.78] });
      b.add(cyl(0.025, 0.02, 10).rotateX(Math.PI / 2), "plastic.dark", { p: [-0.48, 0.3, -0.795] });
      b.add(cyl(0.07, 0.12, 14).rotateX(Math.PI / 2), c.m("body"), { p: [0, 0.18, 0.32] });
    }
  },
  bicycle: {
    desc: "Configurable bicycle, 1.75 m: road (drop bars, bottle), city (step-through frame, riser bars, fenders, rack, basket, kickstand) or mountain (suspension fork, flat bars, knobby tyres, disc brakes); wheelF / wheelR spin rotation.x, crank part; params.bars drop/flat/riser",
    category: "vehicles",
    tags: ["bicycle", "bike", "cycle", "configurator", "road bike", "mountain bike", "city bike", "ride"],
    variants: ["road", "city", "mountain"],
    slots: { frame: "paint.primary", tyre: "rubber.black", saddle: "leather", grip: "rubber.grip", metal: "metal.brushed", accent: "paint.white" },
    anchors: ["seat", "grip", "grip2", "wheelF", "wheelR", "crank", "pedalL", "pedalR", "eye"],
    params: { bars: "handlebar: 'drop' (road), 'riser' (city, swept back) or 'flat' (mountain); default by variant" },
    states: {
      wheelSpin: { desc: "wheel roll angle (radians)", default: 0, apply: (obj, v) => spinParts(obj, ["wheelF", "wheelR"], "x", Number(v), false) },
      pedal: { desc: "crank angle (radians)", default: 0, apply: (obj, v) => spinParts(obj, ["crank"], "x", Number(v), false) }
    },
    gallery: { city: { variant: "city", slots: { frame: "paint.secondary" } }, mountain: { variant: "mountain", slots: { frame: "paint.dark", accent: "paint.accent" } } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const mtb = v === "mountain";
      const city = v === "city";
      const frame = c.m("frame");
      const metal = c.m("metal");
      const tyre = c.m("tyre");
      const r = mtb ? 0.36 : 0.34;
      const zr = mtb ? -0.56 : -0.5;
      const zf = mtb ? 0.6 : city ? 0.56 : 0.5;
      const bb = [0, mtb ? 0.33 : 0.28, -0.07];
      const st = [0, bb[1] + 0.5, bb[2] - 0.16];
      const ht = [0, mtb ? 0.86 : 0.84, zf - 0.17];
      const hb = [0, ht[1] - (mtb ? 0.13 : 0.15), ht[2] + 0.045];
      const tr = mtb ? 0.022 : 0.017;
      for (const [name, z] of [["wheelR", zr], ["wheelF", zf]]) {
        const w = wheel(b, { r, width: 0.03, style: "bike", look: tyre, rim: "metal.chrome", spokes: mtb ? 24 : 20, name, at: [0, r, z] });
        if (mtb) {
          w.add(torus(r * 0.955, 0.024, 6, 40).rotateY(Math.PI / 2), tyre);
          const nk = 40;
          for (let i = 0; i < nk; i++) {
            const a = i / nk * TAU;
            const rr = r * 0.955 + 0.022;
            const ca = Math.cos(a);
            const sa = Math.sin(a);
            if (i % 2) w.add(cbox(0.016, 0.012, 0.016, 3e-3), tyre, { p: [0, ca * (rr + 4e-3), sa * (rr + 4e-3)], r: [-a, 0, 0] });
            else for (const x of [0.017, -0.017]) w.add(cbox(0.012, 0.012, 0.014, 3e-3), tyre, { p: [x, ca * (rr - 4e-3), sa * (rr - 4e-3)], r: [-a, 0, 0] });
          }
        } else w.add(torus(r * 0.965, 0.014, 6, 40).rotateY(Math.PI / 2), tyre);
        if (mtb) w.add(cyl(0.08, 4e-3, 20).rotateZ(Math.PI / 2), "metal.steel", { p: [0.04, 0, 0] });
      }
      const tube = (a, c2, ra = tr, rb = ra) => b.add(rod(a, c2, ra, rb, 10), frame);
      tube(st, bb, tr * 1.05);
      tube(hb, bb, tr * 1.3, tr * 1.2);
      if (city) {
        b.add(sweep([[0, ht[1] - 0.06, ht[2] + 0.01], [0, 0.5, ht[2] - 0.2], [0, 0.42, -0], [0, bb[1] + 0.2, st[2] + 0.1]], tr, { seg: 16, radial: 10 }), frame);
      } else {
        tube([0, st[1] - 0.04, st[2] + 0.012], [0, ht[1] - 0.03, ht[2] - 0.01], tr);
      }
      tube(ht, hb, tr * 1.6);
      for (const s of [1, -1]) {
        tube([s * 0.03, bb[1], bb[2]], [s * 0.065, r, zr], tr * 0.65);
        tube([s * 0.022, st[1] - 0.06, st[2] + 0.02], [s * 0.065, r, zr], tr * 0.6);
      }
      for (const s of [1, -1]) {
        if (mtb) {
          const sA = [s * 0.06, hb[1] - 0.02, hb[2] + 0.02];
          const sB = [s * 0.062, hb[1] - 0.2, hb[2] + 0.068];
          b.add(rod(sA, sB, 0.017, 0.017, 12), "metal.chrome");
          b.add(rod([s * 0.062, hb[1] - 0.18, hb[2] + 0.063], [s * 0.065, r + 0.03, zf - 8e-3], 0.025, 0.021, 12), "metal.dark");
          b.add(cbox(0.02, 0.05, 0.035, 6e-3), "metal.dark", { p: [s * 0.065, r, zf] });
          b.add(cyl(0.027, 0.012, 12), c.m("accent"), { p: [s * 0.062, hb[1] - 0.19, hb[2] + 0.066], r: [0.25, 0, 0] });
        } else {
          b.add(sweep([[s * 0.03, hb[1], hb[2]], [s * 0.05, (hb[1] + r) / 2, (hb[2] + zf) / 2 - 0.01], [s * 0.065, r, zf]], (t) => tr * (1 - 0.35 * t), { seg: 10, radial: 8 }), frame);
        }
      }
      b.add(rbox(0.13, mtb ? 0.04 : 0.03, mtb ? 0.07 : 0.05, 0.012), mtb ? "metal.dark" : frame, { p: [0, hb[1] - 5e-3, hb[2] + (mtb ? 0.01 : 0)] });
      if (mtb) b.add(sweep([[0.062, hb[1] - 0.2, hb[2] + 0.1], [0, hb[1] - 0.16, hb[2] + 0.13], [-0.062, hb[1] - 0.2, hb[2] + 0.1]], 0.012, { seg: 10, radial: 8 }), "metal.dark");
      const sp = [0, st[1] + 0.16, st[2] - 0.05];
      b.add(rod(st, sp, 0.013, 0.013, 8), "metal.chrome");
      const sy = sp[1] + 0.03;
      const sw0 = city ? 0.095 : 0.062;
      b.add(sweep([[0, sy, sp[2] - 0.09], [0, sy + 5e-3, sp[2] + 0.03], [0, sy - 5e-3, sp[2] + 0.17]], (t) => {
        const k = Math.min(1, Math.max(0, (t - 0.25) / 0.45));
        return [lerp(sw0, 0.02, k * k * (3 - 2 * k)), city ? 0.026 : 0.02];
      }, { seg: 14, radial: 12, caps: "round" }), c.m("saddle"));
      b.mark("seat", [0, sy + 0.025, sp[2]]);
      b.mark("eye", [0, sy + 0.75, sp[2] + 0.2]);
      const bars = c.param("bars", city ? "riser" : mtb ? "flat" : "drop");
      const stemEnd = [0, ht[1] + 0.04, ht[2] + (city ? 0.02 : 0.11)];
      b.add(rod([0, ht[1], ht[2]], stemEnd, 0.016, 0.016, 8), "metal.dark");
      const grip = c.m("grip");
      let gx = 0.21;
      let gp = stemEnd;
      if (bars === "drop") {
        for (const s of [1, -1]) {
          b.add(sweep([[0, stemEnd[1], stemEnd[2]], [s * 0.2, stemEnd[1], stemEnd[2]], [s * 0.21, stemEnd[1] + 5e-3, stemEnd[2] + 0.07], [s * 0.21, stemEnd[1] - 0.08, stemEnd[2] + 0.1], [s * 0.21, stemEnd[1] - 0.14, stemEnd[2] + 0.03], [s * 0.21, stemEnd[1] - 0.13, stemEnd[2] - 0.04]], 0.012, { seg: 24, radial: 8 }), c.m("accent"));
          b.add(rbox(0.03, 0.05, 0.06, 0.012), "rubber.black", { p: [s * 0.21, stemEnd[1] + 0.025, stemEnd[2] + 0.07] });
        }
        gx = 0.21;
        gp = [0, stemEnd[1] - 0.12, stemEnd[2] + 0.06];
      } else if (bars === "riser") {
        b.add(sweep([[-0.26, stemEnd[1] + 0.06, stemEnd[2] - 0.14], [-0.16, stemEnd[1] + 0.03, stemEnd[2] - 0.04], [0, stemEnd[1], stemEnd[2]], [0.16, stemEnd[1] + 0.03, stemEnd[2] - 0.04], [0.26, stemEnd[1] + 0.06, stemEnd[2] - 0.14]], 0.012, { seg: 24, radial: 8 }), "metal.chrome");
        for (const s of [1, -1]) b.add(rod([s * 0.2, stemEnd[1] + 0.048, stemEnd[2] - 0.095], [s * 0.27, stemEnd[1] + 0.064, stemEnd[2] - 0.155], 0.017, 0.017, 10), grip);
        gx = 0.24;
        gp = [0, stemEnd[1] + 0.056, stemEnd[2] - 0.125];
        b.add(sphere(0.022, 10, 6).scale(1, 0.6, 1), "metal.chrome", { p: [0.12, stemEnd[1] + 0.035, stemEnd[2] - 0.02] });
      } else {
        b.add(sweep([[-0.36, stemEnd[1] + 0.02, stemEnd[2]], [0, stemEnd[1], stemEnd[2]], [0.36, stemEnd[1] + 0.02, stemEnd[2]]], 0.013, { seg: 12, radial: 8 }), "metal.dark");
        for (const s of [1, -1]) b.add(rod([s * 0.27, stemEnd[1] + 0.017, stemEnd[2]], [s * 0.37, stemEnd[1] + 0.02, stemEnd[2]], 0.018, 0.018, 10), grip);
        gx = 0.32;
        gp = [0, stemEnd[1] + 0.02, stemEnd[2]];
      }
      b.mark("grip", [gx, gp[1], gp[2]], gripRot([1, 0, 0], [0, 0, 1]));
      b.mark("grip2", [-gx, gp[1], gp[2]], gripRot([-1, 0, 0], [0, 0, 1]));
      const crank = b.part("crank", { p: bb });
      crank.add(torus(0.095, 6e-3, 6, 32).rotateY(Math.PI / 2), "metal.steel", { p: [-0.06, 0, 0] });
      crank.add(cyl(0.085, 4e-3, 24).rotateZ(Math.PI / 2), "metal.dark", { p: [-0.058, 0, 0] });
      for (const s of [1, -1]) {
        const dir = s;
        crank.add(rbox(0.016, 0.17, 0.03, 8e-3), "metal.chrome", { p: [s * 0.075, -dir * 0.085, 0] });
        const pedal = [s * 0.125, -dir * 0.17, 0];
        crank.add(rod([s * 0.08, -dir * 0.17, 0], [s * 0.165, -dir * 0.17, 0], 5e-3, 5e-3, 6), "metal.chrome");
        crank.add(cbox(0.075, 0.016, 0.06, 5e-3), "plastic.dark", { p: pedal });
        for (const zz of [0.032, -0.032]) crank.add(cbox(0.08, 0.02, 6e-3, 2e-3), "metal.brushed", { p: [pedal[0], pedal[1], zz] });
        crank.mark(s > 0 ? "pedalL" : "pedalR", pedal);
      }
      b.add(cyl(0.03, 0.12, 14).rotateZ(Math.PI / 2), "metal.dark", { p: [0.06, bb[1], bb[2]] });
      b.add(cyl(0.045, 0.03, 18).rotateZ(Math.PI / 2), "metal.steel", { p: [-0.035, r, zr] });
      const cx = -0.06;
      b.add(sweep([[cx, bb[1] + 0.095, bb[2]], [cx, r + 0.045, zr], [cx, r, zr - 0.046], [cx, r - 0.045, zr], [cx, bb[1] - 0.095, bb[2]], [cx, bb[1], bb[2] + 0.097]], 4e-3, { seg: 60, radial: 5, closed: true }), "metal.dark");
      if (v === "road") {
        b.add(rbox(0.04, 0.012, 0.04, 4e-3), "metal.dark", { p: [0, 0.6, 0.15], r: [0.95, 0, 0] });
        b.add(sweep([[0, 0.5, 0.09], [0, 0.65, 0.2]], 0.034, { seg: 4, radial: 14, caps: "round" }), c.m("accent"), { p: [0, 0, 0] });
      }
      if (city) {
        for (const z of [zr, zf]) {
          const pts = [];
          for (let i = 0; i <= 12; i++) {
            const a = z < 0 ? lerp(0.1, 2.2, i / 12) : lerp(0.6, 2.9, i / 12);
            pts.push([0, r + Math.sin(a) * (r + 0.03), z + Math.cos(a) * (r + 0.03)]);
          }
          b.add(sweep(pts, () => [0.035, 8e-3], { seg: 24, radial: 10, up: [1, 0, 0] }), c.m("accent"));
        }
        b.add(rbox(0.14, 0.012, 0.36, 5e-3), "metal.chrome", { p: [0, r * 2 + 0.06, zr + 0.02] });
        for (const s of [1, -1]) b.add(rod([s * 0.065, r, zr], [s * 0.065, r * 2 + 0.06, zr - 0.12], 6e-3, 6e-3, 6), "metal.chrome");
        const bz = zf + 0.05;
        const by = ht[1] - 0.06;
        const bw = 0.34;
        const bh = 0.22;
        const bd = 0.26;
        const bc = [0, by, bz + 0.1];
        b.add(cbox(bw - 0.01, 0.012, bd - 0.01, 3e-3), "straw", { p: [bc[0], by - bh / 2 + 6e-3, bc[2]] });
        const weave = (len, along, off) => {
          for (let k = 0; k < 7; k++) {
            const yy = by - bh / 2 + 0.02 + k * 0.028;
            const g = tint(cbox(along === "x" ? len : 0.012, 0.022, along === "x" ? 0.012 : len, 4e-3), (x, _y, z) => Math.sin((along === "x" ? x : z) * 90 + k * 1.6) > 0 ? 1 : 0.78);
            b.add(g, "straw", { p: along === "x" ? [bc[0], yy, bc[2] + off] : [bc[0] + off, yy, bc[2]] });
          }
        };
        weave(bw, "x", bd / 2);
        weave(bw, "x", -bd / 2);
        weave(bd, "z", bw / 2);
        weave(bd, "z", -bw / 2);
        for (let k = 0; k <= 6; k++) {
          const xx = lerp(-bw / 2, bw / 2, k / 6);
          for (const zz of [bd / 2 + 8e-3, -bd / 2 - 8e-3]) b.add(cbox(8e-3, bh, 6e-3, 2e-3), "wood.dark", { p: [xx, by, bc[2] + zz] });
        }
        for (let k = 1; k < 4; k++) {
          const zz = lerp(-bd / 2, bd / 2, k / 4);
          for (const xx of [bw / 2 + 8e-3, -bw / 2 - 8e-3]) b.add(cbox(6e-3, bh, 8e-3, 2e-3), "wood.dark", { p: [xx, by, bc[2] + zz] });
        }
        b.add(sweep([[-bw / 2, 0, -bd / 2], [bw / 2, 0, -bd / 2], [bw / 2, 0, bd / 2], [-bw / 2, 0, bd / 2]], 0.011, { seg: 24, radial: 6, closed: true, curve: "centripetal" }), "wood.dark", { p: [0, by + bh / 2, bc[2]] });
        b.add(rod([0, hb[1] - 0.02, hb[2] + 0.03], [0, by - 0.05, bz + 0.02], 7e-3, 7e-3, 6), "metal.chrome");
        b.add(rbox(0.012, 0.06, 0.5, 6e-3), c.m("accent"), { p: [-0.085, bb[1] + 0.02, (bb[2] + zr) / 2] });
        b.add(rod([-0.04, bb[1] - 0.02, bb[2] - 0.12], [-0.13, 0.01, bb[2] - 0.2], 8e-3, 7e-3, 6), "metal.dark");
        b.add(cyl(0.025, 0.04, 12).rotateX(Math.PI / 2), "metal.chrome", { p: [0, ht[1] - 0.02, ht[2] + 0.06] });
        b.add(disc(0.022, 12).rotateX(Math.PI / 2), "glow.warm", { p: [0, ht[1] - 0.02, ht[2] + 0.101] });
      }
      if (mtb) {
        b.add(rbox(0.05, 0.12, 0.05, 0.012), "metal.dark", { p: [0, (st[1] + bb[1]) / 2 + 0.05, (st[2] + bb[2]) / 2 + 0.12], r: [0.6, 0, 0] });
        for (const z of [zr, zf]) b.add(rbox(0.03, 0.05, 0.05, 0.01), "metal.dark", { p: [0.06, r + 0.06, z - 0.03] });
      }
    }
  },
  skateboard: {
    desc: "Skateboard, 0.8 m: maple popsicle deck with kicktails and concave (light ply edge band), grip tape with graphic-colour cut-out stripes and a logo on top, bottom graphic, metal trucks with bushings, four urethane wheels (wheel0..3); slots deck / graphic / grip / logo / wheels / trucks for a configurator (all visible from above); standOn on the deck",
    category: "vehicles",
    tags: ["skateboard", "skate", "board", "deck", "configurator", "ride", "trick"],
    slots: { deck: "wood.light", graphic: "paint.primary", grip: "rubber.grip", wheels: "plastic.accent", trucks: "metal.brushed", logo: "paint.white" },
    anchors: ["standOn", "top", "nose", "tail", "wheel0", "wheel1", "wheel2", "wheel3", "grip"],
    tool: { shape: "shield", forward: [0, 0, 1] },
    states: { wheelSpin: { desc: "wheel roll angle (radians)", default: 0, apply: (obj, v) => spinParts(obj, ["wheel0", "wheel1", "wheel2", "wheel3"], "x", Number(v), false) } },
    gallery: { custom: { slots: { deck: "paint.secondary", graphic: "paint.accent", grip: "fabric.dark", logo: "paint.primary", wheels: "plastic.white", trucks: "metal.dark" } } },
    build(c) {
      const b = c.b;
      const HL = 0.4;
      const HW = 0.105;
      const yDeck = 0.1;
      const lift = (ay) => 1.15 * Math.pow(Math.max(0, Math.abs(ay) - 0.26), 1.45);
      const shape = (hw, hl) => {
        const pts = [];
        const ys = hl - hw;
        for (let i = 0; i <= 24; i++) pts.push([hw, lerp(-ys, ys, i / 24)]);
        for (let i = 1; i < 12; i++) pts.push([Math.cos(i / 12 * Math.PI) * hw, ys + Math.sin(i / 12 * Math.PI) * hw]);
        for (let i = 0; i <= 24; i++) pts.push([-hw, lerp(ys, -ys, i / 24)]);
        for (let i = 1; i < 12; i++) pts.push([-Math.cos(i / 12 * Math.PI) * hw, -ys - Math.sin(i / 12 * Math.PI) * hw]);
        return roundShape(pts, 0, 1);
      };
      const T2 = 6e-3;
      const warpY = (x, z) => lift(-z) + 7e-3 * Math.pow(Math.min(1, Math.abs(x) / HW), 2);
      const deckY = (x, z, dy = 0) => yDeck + T2 + dy + warpY(x, z);
      const deckB = (x, z, dy = 0) => yDeck - T2 - dy + warpY(x, z);
      const halfW = (hw, hl) => (z) => {
        const ys = hl - hw;
        return Math.abs(z) <= ys ? hw : Math.sqrt(Math.max(0, hw * hw - (Math.abs(z) - ys) ** 2));
      };
      const sheet = (hw, hl, dy, under) => {
        const hf = halfW(hw, hl);
        return surface(6, 56, (u, v) => {
          const z = lerp(-hl, hl, v);
          const x = lerp(-1, 1, u) * hf(z);
          return [x, under ? deckB(x, z, dy) : deckY(x, z, dy), z];
        }, { flip: !under });
      };
      const onTop = (nu, nv, f, dy, flip = true) => surface(nu, nv, (u, v) => {
        const [x, z] = f(u, v);
        return [x, deckY(x, z, dy), z];
      }, { flip });
      b.add(sheet(HW, HL, 0, false), c.m("deck"));
      b.add(sheet(HW, HL, 0, true), c.m("deck"));
      const per = shape(HW, HL).getPoints(1).map((q) => [q.x, q.y]);
      const Np = per.length;
      b.add(surface(Np, 3, (u, v) => {
        const i = Math.round(u * Np) % Np;
        const [x, z] = per[i];
        const pa = per[(i + Np - 1) % Np];
        const pb = per[(i + 1) % Np];
        let nx = pb[1] - pa[1];
        let nz = -(pb[0] - pa[0]);
        const l = Math.hypot(nx, nz) || 1;
        nx /= l;
        nz /= l;
        if (nx * x + nz * z < 0) {
          nx = -nx;
          nz = -nz;
        }
        const bulge = 18e-4 * Math.sin(Math.PI * v);
        return [x + nx * bulge, lerp(deckB(x, z), deckY(x, z), v), z + nz * bulge];
      }, { closedU: true, flip: true }), c.m("deck"));
      b.add(sheet(HW - 6e-3, HL - 6e-3, 6e-4, true), c.m("graphic"));
      b.add(sheet(HW - 6e-3, HL - 6e-3, 6e-4, false), c.m("grip"));
      const gw = HW - 0.012;
      b.add(onTop(10, 1, (u, v) => [lerp(-gw, gw, u), lerp(-0.045, 0.045, v)], 12e-4), c.m("graphic"));
      for (const z of [0.06, -0.06]) b.add(onTop(10, 1, (u, v) => [lerp(-gw, gw, u), lerp(z - 6e-3, z + 6e-3, v)], 12e-4), c.m("graphic"));
      const lz = 0.27;
      b.add(onTop(20, 1, (u, v) => [Math.cos(u * TAU) * lerp(0.022, 0.032, v), lz + Math.sin(u * TAU) * lerp(0.022, 0.032, v)], 13e-4, false), c.m("logo"));
      b.add(onTop(20, 1, (u, v) => [Math.cos(u * TAU) * lerp(0, 0.012, v), lz + Math.sin(u * TAU) * lerp(0, 0.012, v)], 13e-4, false), c.m("logo"));
      b.add(surface(8, 2, (u, v) => [lerp(-0.08, 0.08, u), deckB(lerp(-0.08, 0.08, u), lerp(-0.03, 0.03, v), 12e-4), lerp(-0.03, 0.03, v)]), "paint.white");
      const trucks = c.m("trucks");
      const wr = 0.027;
      let wi = 0;
      for (const z of [0.215, -0.215]) {
        const s = Math.sign(z);
        b.add(rbox(0.055, 0.01, 0.085, 3e-3), trucks, { p: [0, yDeck - 0.011, z] });
        for (const bx of [-0.018, 0.018]) for (const bz of [-0.03, 0.03]) b.add(cyl(4e-3, 6e-3, 6), "metal.chrome", { p: [bx, yDeck + 6e-3, z + bz] });
        b.add(cyl(0.012, 0.014, 12), c.m("wheels", "plastic.accent"), { p: [0, yDeck - 0.03, z - s * 0.01] });
        b.add(rod([0, yDeck - 0.012, z - s * 0.012], [0, wr + 0.012, z - s * 0.012], 4e-3, 4e-3, 6), "metal.chrome");
        b.add(sweep([[-0.075, wr, z], [-0.03, wr + 0.012, z - s * 6e-3], [0, wr + 0.022, z - s * 0.012], [0.03, wr + 0.012, z - s * 6e-3], [0.075, wr, z]], (t) => 0.011 - 4e-3 * Math.abs(2 * t - 1), { seg: 16, radial: 10 }), trucks);
        b.add(rod([-0.105, wr, z], [0.105, wr, z], 4e-3, 4e-3, 8), "metal.steel");
        for (const x of [-0.09, 0.09]) {
          const w = b.part(`wheel${wi++}`, { p: [x, wr, z] });
          w.add(lathe([[6e-3, -0.016], [0.022, -0.016], [0.027, -0.01], [wr, 0], [0.027, 0.01], [0.022, 0.016], [6e-3, 0.016]], 20, 40).rotateZ(Math.PI / 2), c.m("wheels"));
          w.add(cyl(0.012, 0.034, 12).rotateZ(Math.PI / 2), "metal.chrome", { p: [0.017, 0, 0] });
          w.mark("axle");
        }
      }
      const top = yDeck + 0.016;
      b.mark("standOn", [0, top, 0]);
      b.mark("top", [0, top, 0]);
      b.mark("nose", [0, top + lift(HL), HL]);
      b.mark("tail", [0, top + lift(HL), -HL]);
      b.mark("grip", [HW, yDeck, 0], gripRot([0, 0, 1], [1, 0, 0]));
    }
  },
  rcCar: {
    desc: "RC buggy (1:10), 0.45 m: narrow lofted shell with windows, lights and a number decal on a raised chassis tub, outboard knobby wheels wheel0..3 on suspension arms with 4 exposed coil-over shocks on shock towers, front bumper, rear wing on 5 mm struts, 12 cm antenna; pairs with rcTrack tiles",
    category: "vehicles",
    tags: ["rc car", "remote control", "toy car", "buggy", "race", "toy"],
    slots: { body: "paint.primary", glass: "plastic.dark", chassis: "plastic.dark", tyre: "rubber.black", rims: "plastic.white", accent: "paint.accent" },
    anchors: ["wheel0", "wheel1", "wheel2", "wheel3", "antenna", "top", "grip"],
    budget: "medium",
    heroScale: 1.5,
    states: { wheelSpin: { desc: "wheel roll angle (radians)", default: 0, apply: (obj, v) => spinParts(obj, ["wheel0", "wheel1", "wheel2", "wheel3"], "x", Number(v), false) } },
    build(c) {
      const b = c.b;
      const k = 0.1;
      const s = { ...CARS.sports, W: 1.15, L: 2.9, clr: 0.72, wb: 2.6, front: 0, top: CARS.sports.top.map(([e, y]) => [e, y + 0.62]), roof: 1.76, zb: [-1.1, 0.38], zt: [-0.4, -0.22], wheelR: 0.55, wheelW: 0.45 };
      const L = { body: c.m("body"), glass: c.m("glass"), trim: c.m("chassis"), chrome: "metal.chrome", tyre: c.m("tyre"), rim: c.m("rims"), seat: "plastic.dark", dark: "plastic.dark" };
      const shell = { ...s, wheelR: 1e-3, wheelW: 1e-3 };
      const info = carBody(b, shell, L, { k, opening: false, noWheels: true, lowRes: true });
      const chassis = c.m("chassis");
      const accent = c.m("accent");
      b.add(rbox(0.13, 0.014, 0.42, 5e-3), chassis, { p: [0, 0.03, 0.01] });
      for (const x of [0.058, -0.058]) b.add(cbox(0.012, 0.03, 0.34), chassis, { p: [x, 0.05, 0] });
      b.add(cbox(0.1, 0.03, 0.06), "metal.brushed", { p: [0, 0.05, -0.12] });
      b.add(cbox(0.07, 0.03, 0.1), M(3108822, "plastic"), { p: [0, 0.052, 0.04] });
      const wr = s.wheelR * k;
      const ww = s.wheelW * k;
      const wx = 0.105;
      let i = 0;
      for (const z of [s.wb / 2 * k, -s.wb / 2 * k]) {
        const front = z > 0;
        b.add(cbox(0.15, 0.012, 0.016), "metal.dark", { p: [0, 0.11, z + Math.sign(z) * 0.012] });
        for (const x of [0.05, -0.05]) b.add(cbox(0.014, 0.065, 0.014), "metal.dark", { p: [x, 0.075, z + Math.sign(z) * 0.012] });
        for (const side of [1, -1]) {
          const w = carWheel(b.at({ p: [side * wx, wr, z], r: [0, side === 1 ? 0 : Math.PI, 0] }), { r: wr, width: ww, caster: true, look: L.tyre, rim: L.rim, name: `wheel${i++}` });
          for (let n = 0; n < 5; n++) {
            const a = n / 5 * TAU;
            w.add(cyl(5e-3, wr * 0.5, 4).translate(0, -wr * 0.25, 0), front ? "metal.chrome" : accent, { p: [ww * 0.3, Math.cos(a) * wr * 0.3, Math.sin(a) * wr * 0.3], r: [a, 0, 0] });
          }
          for (let n = 0; n < 7; n++) {
            const a = n / 7 * TAU;
            w.add(cyl(75e-4, ww * 0.9, 4).translate(0, -ww * 0.45, 0).rotateZ(Math.PI / 2), L.tyre, { p: [0, Math.cos(a) * wr * 0.99, Math.sin(a) * wr * 0.99], r: [a, 0, 0] });
          }
          const hub = [side * (wx - ww / 2), wr, z];
          b.add(rod([side * 0.06, 0.04, z + 0.018], hub, 5e-3, 5e-3, 6), chassis);
          b.add(rod([side * 0.06, 0.04, z - 0.018], hub, 5e-3, 5e-3, 6), chassis);
          b.add(rod([side * 0.05, 0.08, z], [hub[0], hub[1] + 0.018, z], 4e-3, 4e-3, 6), "metal.dark");
          b.add(cbox(0.014, 0.04, 0.02), "metal.dark", { p: [hub[0] + side * 4e-3, hub[1], z] });
          const sTop = [side * 0.066, 0.112, z + Math.sign(z) * 0.012];
          const sBot = [side * 0.074, 0.042, z + Math.sign(z) * 6e-3];
          b.add(rod(sTop, sBot, 45e-4, 45e-4, 6), "metal.chrome");
          const d = [sBot[0] - sTop[0], sBot[1] - sTop[1], sBot[2] - sTop[2]];
          const sl = Math.hypot(...d);
          const sp = b.at({ p: sTop, r: aim(d) });
          sp.add(cyl(8e-3, sl * 0.45, 8).rotateX(Math.PI / 2), "metal.brushed", { p: [0, 0, sl * 0.1] });
          for (let n = 0; n < 4; n++) sp.add(torus(85e-4, 18e-4, 3, 8), accent, { p: [0, 0, sl * (0.55 + n * 0.11)] });
        }
      }
      for (const side of [1, -1]) {
        const tm = side === 1 ? 0.1 : Math.PI - 0.1;
        b.add(patch(info.S, info.axis, -0.18, 0.12, tm - 0.4, tm + 0.4, 4, 4, 12e-4), "paint.white");
        const p0 = info.S(-0.03, tm);
        b.add(cbox(3e-3, 0.024, 6e-3), "ink", { p: [p0[0] + side * 18e-4, p0[1], p0[2] + 4e-3] });
        b.add(cbox(3e-3, 6e-3, 0.014), "ink", { p: [p0[0] + side * 18e-4, p0[1] - 9e-3, p0[2] - 3e-3] });
        b.add(patch(info.S, info.axis, -0.5, 0.5, tm + (side === 1 ? 0.42 : -0.5), tm + (side === 1 ? 0.5 : -0.42), 10, 1, 12e-4), accent);
      }
      b.add(crease(patch(info.S, info.axis, 0.55, 0.95, Math.PI * 0.5 - 0.12, Math.PI * 0.5 + 0.12, 8, 2, 12e-4), 50), accent);
      b.add(sweep(arcPts([0, 0, 0.17], 0.075, 0.35, Math.PI - 0.35, 8, 0.04), () => [0.01, 0.012], { seg: 12, radial: 8, caps: "round", up: [0, 1, 0] }), chassis);
      for (const x of [-0.035, 0.035]) b.add(rod([x, 0.04, 0.2], [x, 0.035, 0.235], 5e-3, 5e-3, 6), chassis);
      const wy = 0.205;
      const wingShape = roundShape([[-0.13, -0.035], [0.13, -0.035], [0.13, 0.035], [-0.13, 0.035]], 0.012, 3);
      b.add(extrude(wingShape, 4e-3, { bevel: 2e-3, bevelSegs: 1 }), accent, { p: [0, wy, -0.2], r: [Math.PI / 2 - 0.15, 0, 0] });
      for (const x of [-0.133, 0.133]) b.add(rbox(4e-3, 0.032, 0.07, 15e-4), chassis, { p: [x, wy - 4e-3, -0.2] });
      for (const x of [-0.05, 0.05]) b.add(cbox(6e-3, wy - 0.05, 0.014), chassis, { p: [x, (wy + 0.05) / 2 - 5e-3, -0.19] });
      b.add(cyl(5e-3, 0.016, 8), chassis, { p: [-0.05, 0.065, -0.1] });
      b.add(rod([-0.05, 0.072, -0.1], [-0.05, 0.19, -0.11], 15e-4, 12e-4, 5), "plastic.dark");
      b.add(cyl(3e-3, 8e-3, 8), accent, { p: [-0.05, 0.192, -0.11] });
      b.mark("antenna", [-0.05, 0.196, -0.11]);
      b.mark("top", [0, info.topAt(0), 0]);
      b.mark("grip", [0, 0.12, 0], gripRot([0, 0, 1], [0, 1, 0]));
    }
  },
  rcTrack: {
    desc: "RC race track tiles: straight (1 m) and 90-degree curve tiles of speckled asphalt (darker near the edges) with a 1 cm raised border, red / white kerbs 7 mm proud of the road and a dashed centre line, snap-together dovetail tabs (male at mount1, female socket at mount0); a barrier straight with a tyre wall and a steel guard rail; or a closed wooden plank jump ramp with the same kerb strip; mount0 / mount1 sockets at the ends (+Z out of the socket)",
    category: "vehicles",
    tags: ["rc track", "race track", "road tile", "ramp", "jump", "kerb", "toy"],
    variants: ["straight", "curve", "ramp", "barrier"],
    slots: { road: "plastic.dark", kerb: "paint.primary", kerb2: "paint.white", wood: "wood.light", accent: "paint.accent" },
    anchors: ["mount0", "mount1", "top"],
    gallery: { curve: { variant: "curve" }, ramp: { variant: "ramp" }, barrier: { variant: "barrier" } },
    build(c) {
      const b = c.b;
      const W = 0.6;
      const H = 0.02;
      const kerbA = c.m("kerb");
      const kerbB = c.m("kerb2");
      if (c.variant === "ramp") {
        const len = 0.8;
        const rise = 0.16;
        const ang = Math.atan2(rise, len);
        const wood = c.m("wood");
        const hyp = Math.hypot(len, rise);
        b.add(rbox(W - 0.04, 8e-3, hyp - 0.01, 3e-3), "wood.dark", { p: [0, rise / 2 - 4e-3, 0], r: [ang, 0, 0] });
        for (let i = 0; i < 5; i++) {
          const x = -W / 2 + W * (i + 0.5) / 5;
          const g = rbox(W / 5 - 6e-3, 0.016, hyp, 4e-3);
          tint(g, (_x, _y, z) => 0.9 + 0.1 * Math.sin(z * 30 + i * 2));
          b.add(g, wood, { p: [x, rise / 2 + 8e-3, 0], r: [ang, 0, 0] });
        }
        for (const s of [1, -1]) {
          b.add(extrude(roundShape([[-len / 2, 0], [len / 2, 0], [-len / 2, rise]], 4e-3, 1), 0.022, { bevel: 2e-3 }), "wood.dark", { p: [s * (W / 2 - 0.011), 0, 0], r: [0, -Math.PI / 2, 0] });
        }
        b.add(rbox(W, rise, 0.022, 4e-3), "wood.dark", { p: [0, rise / 2, -len / 2 + 0.011] });
        b.add(rbox(W - 0.05, 0.02, 0.03, 4e-3), "wood.dark", { p: [0, 0.01, -0.1] });
        b.add(rbox(0.02, rise * 0.55, 0.02, 4e-3), "wood.dark", { p: [0, rise * 0.28, -0.12] });
        const lip = -len / 2 + 0.035;
        for (let i = 0; i < 8; i++) b.add(rbox(W / 8 - 2e-3, 0.012, 0.05, 4e-3), i % 2 ? kerbA : kerbB, { p: [-W / 2 + W * (i + 0.5) / 8, rise - 0.035 * rise / len + 0.021, lip], r: [ang, 0, 0] });
        for (const sx of [1, -1]) {
          for (let i = 0; i < 6; i++) {
            const t = (i + 0.5) / 6;
            const z = lerp(len / 2 - 0.02, -len / 2 + 0.07, t);
            b.add(rbox(0.035, 0.01, (len - 0.09) / 6 - 2e-3, 3e-3), i % 2 ? kerbA : kerbB, { p: [sx * (W / 2 - 0.02), rise * (0.5 - z / len) + 0.02, z], r: [ang, 0, 0] });
          }
        }
        b.mark("mount0", [0, 0, len / 2]);
        b.mark("mount1", [0, rise, -len / 2], [0, Math.PI, 0]);
        b.mark("top", [0, rise + 0.02, -len / 2 + 0.05]);
        return;
      }
      const curve = c.variant === "curve";
      const R = 0.5;
      const C = [-R, 0, -0.5];
      const path = (off, n = 24) => curve ? arcPts([C[0], 0, C[2]], R + off, 0, Math.PI / 2, n, 0) : Array.from({ length: n + 1 }, (_, i) => [-off, 0, -0.5 + i / n]);
      b.add(bar((curve ? path(0) : path(0, 1)).map((p) => [p[0], (H - 1e-3) / 2, p[2]]), W, H - 1e-3, "linear", curve ? 32 : 2), c.m("road"));
      const top = surface(16, curve ? 40 : 30, (u, v) => {
        const off = lerp(-W / 2 + 4e-3, W / 2 - 4e-3, u);
        if (curve) {
          const a = v * (Math.PI / 2);
          return [C[0] + Math.cos(a) * (R + off), H, C[2] + Math.sin(a) * (R + off)];
        }
        return [-off, H, -0.5 + v];
      }, { flip: curve });
      tint(top, (x, _y, z) => {
        const d = curve ? Math.abs(Math.hypot(x - C[0], z - C[2]) - R) : Math.abs(x);
        const edge = clamp01((d - W * 0.3) / (W * 0.2 - 0.04));
        const n = Math.sin(x * 91 + z * 37) * Math.sin(x * 53 - z * 71) * 0.06 + Math.sin(x * 13 + z * 9) * 0.04;
        return 1.08 - 0.32 * edge * edge + n;
      });
      b.add(top, c.m("road"));
      const border = M(7040886, "plastic");
      for (const off of [W / 2 - 7e-3, -(W / 2 - 7e-3)]) b.add(bar(path(off, curve ? 32 : 1).map((p) => [p[0], (H + 0.01) / 2, p[2]]), 0.014, H + 0.01, "linear", curve ? 32 : 2), border);
      for (const off of [W / 2 - 0.038, -(W / 2 - 0.038)]) {
        const pts = path(off, 120);
        const segs = curve ? 12 + Math.round(off * 10) : 10;
        for (let s = 0; s < segs; s++) {
          const a = pts[Math.floor((s + 0.04) / segs * (pts.length - 1))];
          const z = pts[Math.floor((s + 0.96) / segs * (pts.length - 1))];
          b.add(bar([[a[0], H + 35e-4, a[2]], [z[0], H + 35e-4, z[2]]], 0.044, 8e-3, "linear", 1), s % 2 ? kerbA : kerbB);
        }
      }
      const dove = roundShape([[-0.025, 0], [0.025, 0], [0.04, 0.045], [-0.04, 0.045]], 6e-3, 2);
      const tabAt = (p, ry, male) => {
        const t = b.at({ p, r: [0, ry, 0] });
        if (male) t.add(extrude(dove, H - 4e-3, { bevel: 15e-4, bevelSegs: 1 }), border, { p: [0, (H - 4e-3) / 2 + 2e-3, -2e-3], r: [Math.PI / 2, 0, 0] });
        else {
          t.add(extrude(dove, 16e-4, { bevel: 4e-4, bevelSegs: 1 }), border, { p: [0, H + 8e-4, 1e-3], r: [-Math.PI / 2, 0, 0], s: [1.25, 1.18, 1] });
          t.add(extrude(dove, 16e-4, { bevel: 4e-4, bevelSegs: 1 }), "ink", { p: [0, H + 18e-4, 0], r: [-Math.PI / 2, 0, 0] });
        }
      };
      const m0 = [[0, H, -0.5], Math.PI];
      const m1 = curve ? [[-R, H, 0], -Math.PI / 2] : [[0, H, 0.5], 0];
      tabAt([m1[0][0], 0, m1[0][2]], m1[1], true);
      tabAt([m0[0][0], 0, m0[0][2]], m0[1], false);
      if (c.variant === "barrier") {
        for (let i = 0; i < 11; i++) {
          const z = -0.5 + (i + 0.5) / 11;
          for (let j = 0; j < 3; j++) {
            const tyre = torus(0.031, 0.014, 5, 10).rotateX(Math.PI / 2);
            b.add(tyre, (i + j) % 2 ? "rubber.black" : j === 1 ? kerbA : kerbB, { p: [W / 2 + 0.045, 0.013 + j * 0.026, z] });
          }
        }
        b.add(rbox(0.1, 4e-3, 1, 2e-3), border, { p: [W / 2 + 0.045, 2e-3, 0] });
        for (let i = 0; i < 6; i++) b.add(rbox(0.012, 0.075, 0.012, 3e-3), "metal.dark", { p: [-W / 2 - 0.02, 0.0375, -0.45 + i * 0.9 / 5] });
        for (const y of [0.05, 0.066]) b.add(rbox(8e-3, 0.016, 0.99, 4e-3), "metal.steel", { p: [-W / 2 - 0.03, y, 0] });
        b.add(rbox(0.06, 4e-3, 1, 2e-3), border, { p: [-W / 2 - 0.025, 2e-3, 0] });
      }
      const cp = path(0, 40);
      for (let s = 0; s < 8; s++) {
        const a = cp[Math.floor(s / 8 * 40 + 1)];
        const z = cp[Math.floor(s / 8 * 40 + 3)];
        b.add(bar([[a[0], H + 1e-3, a[2]], [z[0], H + 1e-3, z[2]]], 0.02, 2e-3, "linear", 1), "paint.white");
      }
      b.mark("mount0", m0[0], [0, m0[1], 0]);
      b.mark("mount1", m1[0], [0, m1[1], 0]);
      b.mark("top", curve ? [-0.15, H, -0.15] : [0, H, 0]);
    }
  },
  toyTrain: {
    desc: "Wooden toy train (1.5x classic toy scale): steam loco (0.2 m, boiler, chimney, cab, cowcatcher), passenger wagon or log cargo wagon; red wheels wheel0..3 sit in toyTrack grooves; magnet couplers couplerF / couplerR",
    category: "vehicles",
    tags: ["toy train", "train", "locomotive", "wagon", "wooden toy", "train set", "railway"],
    variants: ["loco", "wagon", "cargo"],
    slots: { body: "paint.secondary", trim: "paint.primary", wood: "wood.light", roof: "paint.dark", metal: "metal.dark", accent: "paint.accent" },
    anchors: ["couplerF", "couplerR", "wheel0", "wheel1", "wheel2", "wheel3", "top", "grip"],
    heroScale: 1.5,
    states: { wheelSpin: { desc: "wheel roll angle (radians)", default: 0, apply: (obj, v) => spinParts(obj, ["wheel0", "wheel1", "wheel2", "wheel3"], "x", Number(v), false) } },
    gallery: { wagon: { variant: "wagon", slots: { body: "paint.primary", trim: "paint.accent" } }, cargo: { variant: "cargo" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const wood = c.m("wood");
      const body = c.m("body");
      const trim = c.m("trim");
      const L = v === "loco" ? 0.2 : 0.17;
      const wr = 0.018;
      const cy = 0.034;
      b.add(rbox(0.06, 0.024, L, 6e-3), wood, { p: [0, cy, 0] });
      let i = 0;
      for (const z of [L * 0.3, -L * 0.3]) {
        for (const x of [0.021, -0.021]) {
          const w = b.part(`wheel${i++}`, { p: [x, wr, z] });
          w.add(cyl(wr, 5e-3, 18).rotateZ(Math.PI / 2), c.m("trim"), { p: [25e-4, 0, 0] });
          w.add(cyl(5e-3, 7e-3, 8).rotateZ(Math.PI / 2), "metal.chrome", { p: [35e-4 + Math.sign(x) * 4e-3, 0, 0] });
        }
      }
      for (const s of [1, -1]) {
        b.add(rod([0, cy - 4e-3, s * (L / 2 - 2e-3)], [0, cy - 4e-3, s * (L / 2 + 0.012)], 3e-3, 3e-3, 6), "metal.chrome");
        b.add(cyl(8e-3, 6e-3, 12).rotateX(Math.PI / 2), c.m("metal"), { p: [0, cy - 4e-3, s * (L / 2 + 0.012)] });
      }
      b.mark("couplerF", [0, cy - 4e-3, L / 2 + 0.018]);
      b.mark("couplerR", [0, cy - 4e-3, -L / 2 - 0.018], [0, Math.PI, 0]);
      const deck = cy + 0.012;
      if (v === "loco") {
        b.add(cyl(0.024, 0.11, 20).rotateX(Math.PI / 2), body, { p: [0, deck + 0.024, -0.06] });
        const sbx = lathe([[0.0235, 0], [0.026, 2e-3], [0.026, 0.03], [0.024, 0.036], [0.016, 0.0405], [6e-3, 0.0425], [0, 0.043]], 24, 35);
        b.add(sbx.rotateX(Math.PI / 2), c.m("roof"), { p: [0, deck + 0.024, 0.048] });
        b.add(cyl(0.0265, 6e-3, 24).rotateX(Math.PI / 2), trim, { p: [0, deck + 0.024, 0.05] });
        b.add(lathe([[0, 0], [0.011, 0], [0.01, 0.02], [0.016, 0.034], [0.016, 0.04], [0, 0.04]], 16, 40), c.m("roof"), { p: [0, deck + 0.042, 0.075] });
        b.add(sphere(0.012, 14, 8).scale(1, 0.8, 1), "metal.brass", { p: [0, deck + 0.048, 0.035] });
        b.add(rbox(0.064, 0.07, 0.06, 8e-3), trim, { p: [0, deck + 0.035, -0.07] });
        for (const s of [1, -1]) b.add(rbox(4e-3, 0.022, 0.024, 3e-3), "ink", { p: [s * 0.032, deck + 0.05, -0.07] });
        b.add(rbox(0.04, 0.022, 4e-3, 3e-3), "ink", { p: [0, deck + 0.05, -0.04] });
        b.add(rbox(0.076, 8e-3, 0.074, 4e-3), c.m("roof"), { p: [0, deck + 0.074, -0.07] });
        b.add(extrude(roundShape([[0, 0], [0.02, 0], [0, 0.024]], 35e-4, 2), 0.05, { bevel: 2e-3, bevelSegs: 2 }), c.m("roof"), { p: [0, 6e-3, L / 2 - 3e-3], r: [0, -Math.PI / 2, 0] });
        for (const x of [-0.014, 0, 0.014]) b.add(rbox(4e-3, 0.02, 4e-3, 15e-4), trim, { p: [x, 0.017, L / 2 + 6e-3], r: [0.7, 0, 0] });
        b.add(sphere(6e-3, 10, 6), "glow.warm", { p: [0, deck + 0.034, 0.089] });
      } else if (v === "wagon") {
        b.add(rbox(0.062, 0.06, L - 0.01, 8e-3), body, { p: [0, deck + 0.03, 0] });
        for (const s of [1, -1]) for (const z of [-0.05, 0, 0.05]) b.add(rbox(4e-3, 0.022, 0.032, 3e-3), "glass.tinted", { p: [s * 0.0315, deck + 0.036, z] });
        const arch = [];
        for (let i2 = 0; i2 <= 8; i2++) {
          const x = lerp(-0.037, 0.037, i2 / 8);
          arch.push([x, 6e-3 * (1 - (x / 0.037) ** 2)]);
        }
        for (let i2 = 8; i2 >= 0; i2--) {
          const x = lerp(-0.035, 0.035, i2 / 8);
          arch.push([x, 6e-3 * (1 - (x / 0.037) ** 2) - 6e-3]);
        }
        b.add(extrude(roundShape(arch, 15e-4, 1), L - 4e-3, { bevel: 2e-3, bevelSegs: 2 }), trim, { p: [0, deck + 0.066, 0] });
        b.add(rbox(0.064, 4e-3, L - 8e-3, 2e-3), c.m("accent"), { p: [0, deck + 0.012, 0] });
      } else {
        b.add(rbox(0.064, 8e-3, L, 4e-3), body, { p: [0, deck + 4e-3, 0] });
        for (const s of [1, -1]) for (const z of [-0.06, 0, 0.06]) b.add(rbox(6e-3, 0.04, 6e-3, 2e-3), trim, { p: [s * 0.03, deck + 0.026, z] });
        const logs = [[-0.013, 0.014], [0.013, 0.014], [0, 0.036]];
        for (const [x, y] of logs) {
          b.add(cyl(0.012, L - 0.02, 12).rotateX(Math.PI / 2), "bark", { p: [x, deck + 8e-3 + y, -(L - 0.02) / 2] });
          for (const s of [1, -1]) b.add(disc(0.011, 12).rotateX(s * Math.PI / 2), "wood.raw", { p: [x, deck + 8e-3 + y, s * ((L - 0.02) / 2 + 5e-4)] });
        }
      }
      b.mark("top", [0, deck + 0.08, 0]);
      b.mark("grip", [0, deck + 0.04, 0], gripRot([0, 0, 1], [0, 1, 0]));
    }
  },
  toyTrack: {
    desc: "Wooden toy train track pieces (60 mm wide, two wheel grooves, peg / hole connectors): straight (0.216 m), 45-degree curve, Y switch or a straight with a station platform, roof, bench and sign; mount0..2 track sockets (+Z points out of the piece)",
    category: "vehicles",
    tags: ["toy track", "train track", "wooden track", "train set", "switch", "station", "toy"],
    variants: ["straight", "curve", "switch", "station"],
    slots: { wood: "wood.light", groove: "wood.mid", roof: "paint.primary", platform: "paint.secondary", accent: "paint.accent" },
    anchors: ["mount0", "mount1", "top"],
    gallery: { curve: { variant: "curve" }, switch: { variant: "switch" }, station: { variant: "station" } },
    build(c) {
      const b = c.b;
      const wood = c.m("wood");
      const groove = c.m("groove");
      const len = 0.216;
      const R = 0.27;
      const H = 0.016;
      const piece = (pts, dy = 0, n = 2) => {
        b.add(bar(pts.map((p) => [p[0], H * 0.35 + dy, p[2]]), 0.06, H * 0.7, "linear", n), groove);
        for (const [o, w] of [[0, 0.036], [0.027, 6e-3], [-0.027, 6e-3]]) {
          const off = pts.map((p, i) => {
            const a = pts[Math.max(0, i - 1)];
            const c2 = pts[Math.min(pts.length - 1, i + 1)];
            const dx = c2[0] - a[0];
            const dz = c2[2] - a[2];
            const l = Math.hypot(dx, dz) || 1;
            return [p[0] + dz / l * o, H * 0.85 + dy, p[2] - dx / l * o];
          });
          b.add(bar(off, w, H * 0.3, "linear", n), wood);
        }
      };
      const straight = [[0, 0, -len / 2], [0, 0, len / 2]];
      const curvePts = arcPts([-R, 0, -len / 2], R, 0, Math.PI / 4, 10);
      const v = c.variant;
      if (v === "curve") piece(curvePts, 0, 10);
      else piece(straight);
      if (v === "switch") piece(curvePts, 8e-4, 10);
      const peg = (p, dir) => {
        b.add(rbox(8e-3, H * 0.7, 0.014, 2e-3), wood, { p: [p[0], H * 0.35, p[2] + Math.cos(dir) * 7e-3], r: [0, dir, 0] });
        b.add(cyl(9e-3, H * 0.7, 14), wood, { p: [p[0] + Math.sin(dir) * 0.018, 0, p[2] + Math.cos(dir) * 0.018] });
      };
      if (v === "curve") {
        const e = curvePts[curvePts.length - 1];
        peg(e, -Math.PI / 4);
      } else peg([0, 0, len / 2], 0);
      if (v === "switch") {
        const e = curvePts[curvePts.length - 1];
        peg(e, -Math.PI / 4);
      }
      b.add(cyl(95e-4, 1e-3, 14), "wood.dark", { p: [0, H + 4e-4, -len / 2 + 0.016] });
      b.mark("mount0", [0, 0, -len / 2], [0, Math.PI, 0]);
      if (v === "curve") {
        const e = curvePts[curvePts.length - 1];
        b.mark("mount1", [e[0], 0, e[2]], [0, -Math.PI / 4, 0]);
      } else b.mark("mount1", [0, 0, len / 2]);
      if (v === "switch") {
        const e = curvePts[curvePts.length - 1];
        b.mark("mount2", [e[0], 0, e[2]], [0, -Math.PI / 4, 0]);
        b.add(rbox(0.02, 0.012, 0.03, 4e-3), c.m("accent"), { p: [0.04, 6e-3, -0.06] });
        b.add(rod([0.04, 0.012, -0.06], [0.04, 0.035, -0.05], 3e-3, 3e-3, 6), "metal.dark");
        b.add(sphere(6e-3, 10, 6), "paint.primary", { p: [0.04, 0.036, -0.05] });
      }
      if (v === "station") {
        const px = 0.075;
        b.add(rbox(0.08, 0.035, len - 0.01, 6e-3), c.m("platform"), { p: [px, 0.0175, 0] });
        b.add(rbox(0.082, 6e-3, len - 8e-3, 3e-3), "paint.white", { p: [px, 0.036, 0] });
        for (const z of [-0.08, 0.08]) b.add(cyl(4e-3, 0.09, 8), "paint.white", { p: [px + 0.02, 0.038, z] });
        b.add(rbox(0.11, 8e-3, 0.2, 4e-3), c.m("roof"), { p: [px - 5e-3, 0.13, 0], r: [0, 0, 0.12] });
        b.add(rbox(0.04, 6e-3, 0.05, 2e-3), "wood.mid", { p: [px + 0.02, 0.06, 0] });
        for (const z of [-0.022, 0.022]) b.add(rbox(4e-3, 0.022, 4e-3, 1e-3), "wood.dark", { p: [px + 0.02, 0.049, z] });
        b.add(rbox(4e-3, 0.025, 0.08, 2e-3), "paint.white", { p: [px + 0.02, 0.105, 0] });
        b.add(rbox(5e-3, 0.018, 0.07, 2e-3), c.m("accent"), { p: [px + 0.0195, 0.105, 0] });
      }
      b.mark("top", [0, H, 0]);
    }
  },
  drone: {
    desc: "Quadcopter drone: camera drone (0.35 m, gimbal camera), enemy drone (0.5 m, dark armour, red eye, prop guards), delivery drone (0.9 m, tall skids, parcel on the cargoHook) or a spherical saber training drone with emitter ports; prop0..3 pivots spin rotation.y, aim = camera / eye forward",
    category: "vehicles",
    tags: ["drone", "quadcopter", "uav", "enemy", "delivery", "camera", "training", "saber", "flying"],
    variants: ["camera", "enemy", "delivery", "training"],
    slots: { body: "plastic.white", trim: "plastic.dark", accent: "paint.primary", props: "plastic.dark", metal: "metal.dark" },
    anchors: ["prop0", "prop1", "prop2", "prop3", "cargoHook", "aim", "top"],
    budget: "medium",
    heroScale: 1.4,
    states: {
      spin: { desc: "propeller angle (radians); neighbours counter-rotate", default: 0, apply: (obj, v) => spinParts(obj, ["prop0", "prop1", "prop2", "prop3"], "y", Number(v)) },
      flying: { desc: "props spinning: shows translucent blur discs (training drone: no discs, the fans are ducted)", default: false, apply: (obj, v) => {
        for (let i = 0; i < 4; i++) show(obj, `blur${i}`, !!v);
      } },
      lights: { desc: "navigation / eye lights on", default: true, apply: (obj, v) => show(obj, "leds", !!v) },
      cargo: { desc: "delivery drone carries its parcel", default: true, apply: (obj, v) => show(obj, "parcel", !!v) }
    },
    gallery: { enemy: { variant: "enemy" }, delivery: { variant: "delivery" }, training: { variant: "training" }, flying: { state: { flying: true } } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const enemy = v === "enemy";
      const deliv = v === "delivery";
      const train = v === "training";
      const sc = deliv ? 2.4 : enemy ? 1.45 : 1;
      const body = enemy ? c.m("body", "paint.dark") : c.m("body");
      const trim = c.m("trim");
      const accent = enemy ? "glow.bad" : c.m("accent");
      const y0 = deliv ? 0.16 : enemy ? 0.06 : 0.034;
      const leds = b.part("leds");
      if (train) {
        const R = 0.11;
        const cy2 = 0.16;
        b.add(sphere(R, 20, 14), c.m("metal", "metal.brushed"), { p: [0, cy2, 0] });
        b.add(cyl(R * 1.012, 0.03, 40), c.m("accent"), { p: [0, cy2 - 0.015, 0] });
        for (const yy of [0.016, -0.016]) b.add(torus(R * 1.012, 3e-3, 6, 40).rotateX(Math.PI / 2), trim, { p: [0, cy2 + yy, 0] });
        for (let i = 0; i < 8; i++) {
          const a = i / 8 * TAU;
          for (const el of [0.45, -0.45]) {
            const d = [Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)];
            b.add(rod([d[0] * R * 0.9, cy2 + d[1] * R * 0.9, d[2] * R * 0.9], [d[0] * R * 1.04, cy2 + d[1] * R * 1.04, d[2] * R * 1.04], 0.013, 0.011, 10), trim);
            leds.add(sphere(7e-3, 6, 4), "glow.interact", { p: [d[0] * R * 1.08, cy2 + d[1] * R * 1.08, d[2] * R * 1.08] });
          }
        }
        for (let i = 0; i < 4; i++) {
          const a = Math.PI / 4 + i / 4 * TAU;
          const p = [Math.cos(a) * 0.205, cy2 + 0.02, Math.sin(a) * 0.205];
          const pin = [Math.cos(a) * 0.153, cy2 + 0.017, Math.sin(a) * 0.153];
          b.add(rod([Math.cos(a) * R * 0.85, cy2, Math.sin(a) * R * 0.85], pin, 0.012, 9e-3, 10), trim);
          b.add(cyl(0.016, 0.012, 12).rotateZ(-Math.PI / 2).rotateY(-a), c.m("accent"), { p: [Math.cos(a) * R * 0.99, cy2 + 1e-3, Math.sin(a) * R * 0.99] });
          b.add(lathe([[0.044, -0.015], [0.052, -0.015], [0.054, -8e-3], [0.054, 0.012], [0.05, 0.016], [0.044, 0.015], [0.044, -0.015]], 22, 40), c.m("body"), { p });
          b.add(torus(0.047, 4e-3, 5, 22).rotateX(Math.PI / 2), trim, { p: [p[0], p[1] + 0.015, p[2]] });
          b.add(rbox(0.09, 4e-3, 6e-3, 2e-3), trim, { p: [p[0], p[1] - 0.012, p[2]], r: [0, -a, 0] });
          b.add(cyl(8e-3, 0.012, 12), trim, { p: [p[0], p[1] - 0.012, p[2]] });
          const pr = b.part(`prop${i}`, { p });
          for (let k = 0; k < 3; k++) pr.add(rbox(0.034, 25e-4, 0.012, 1e-3), c.m("props"), { p: [Math.cos(k * TAU / 3) * 0.022, 0, Math.sin(k * TAU / 3) * 0.022], r: [0.35, -(k * TAU) / 3, 0] });
        }
        b.add(cyl(0.03, 0.02, 20).rotateX(Math.PI / 2), trim, { p: [0, cy2, R * 0.97] });
        b.add(torus(0.026, 4e-3, 6, 20), "metal.chrome", { p: [0, cy2, R * 0.97 + 0.021] });
        leds.add(sphere(0.02, 16, 10).scale(1, 1, 0.5), "glow.bad", { p: [0, cy2, R * 0.97 + 0.02] });
        b.mark("aim", [0, cy2, R + 0.02]);
        b.mark("cargoHook", [0, cy2 - R, 0]);
        b.mark("top", [0, cy2 + R, 0]);
        return;
      }
      const hl = 0.1 * sc;
      const cy = y0 + 0.035 * sc;
      b.add(sweep([[0, cy, -hl], [0, cy + 4e-3 * sc, 0], [0, cy, hl]], (t) => [0.055 * sc * (1 - 0.35 * Math.pow(Math.abs(2 * t - 1), 2)), 0.03 * sc * (enemy ? 0.9 : 1)], { seg: 14, radial: 16, caps: "round" }), body);
      b.add(ellipsoid(0.04 * sc, 0.022 * sc, 0.07 * sc, 16, 10), enemy ? "metal.dark" : trim, { p: [0, cy + 0.02 * sc, (enemy ? -0.01 : 0.012) * sc] });
      if (v === "camera") {
        for (const s2 of [1, -1]) b.add(cbox(0.032, 4e-3, 8e-3, 2e-3), accent, { p: [s2 * 0.013, cy + 0.03, 0.072], r: [0, s2 * 0.5, 0] });
        b.add(rbox(0.05, 0.02, 0.05, 6e-3), "plastic.grey", { p: [0, cy + 0.026, -0.07] });
        for (let k = 0; k < 3; k++) b.add(cbox(0.052, 3e-3, 4e-3, 1e-3), trim, { p: [0, cy + 0.037, -0.085 + k * 0.012] });
      }
      if (deliv) b.add(rbox(0.012 * sc, 4e-3 * sc, 0.16 * sc, 2e-3 * sc), accent, { p: [0, cy + 0.04 * sc, 0] });
      const armLen = (deliv ? 0.2 : 0.155) * sc;
      for (let i = 0; i < 4; i++) {
        const a = Math.PI / 4 + i * Math.PI / 2;
        const mx = Math.cos(a) * armLen;
        const mz = Math.sin(a) * armLen;
        b.add(sweep([[Math.cos(a) * 0.03 * sc, cy, Math.sin(a) * 0.03 * sc], [mx, cy + 6e-3 * sc, mz]], (t) => [0.011 * sc * (1 - 0.3 * t), 8e-3 * sc], { seg: 4, radial: 8, up: [0, 1, 0] }), enemy ? body : trim);
        const my = cy + 6e-3 * sc;
        b.add(cyl(0.016 * sc, 0.022 * sc, 14), c.m("metal"), { p: [mx, my - 8e-3 * sc, mz] });
        b.add(cyl(0.012 * sc, 6e-3 * sc, 14), accent, { p: [mx, my + 0.014 * sc, mz] });
        const pr = b.part(`prop${i}`, { p: [mx, my + 0.022 * sc, mz] });
        const bl = 0.075 * sc;
        for (const s of [0, Math.PI]) pr.add(twistBlade(4e-3 * sc, bl, 0.017 * sc, 8e-3 * sc, 0.45, 0.14, 35e-4 * sc), c.m("props"), { r: [0, s, 0] });
        pr.add(cyl(7e-3 * sc, 8e-3 * sc, 10), c.m("metal"));
        b.part(`blur${i}`, { p: [mx, my + 0.022 * sc, mz] }).add(lathe([[bl * 0.5, -6e-4], [bl, -6e-4], [bl, 6e-4], [bl * 0.5, 6e-4], [bl * 0.5, -6e-4]], 32, 40), M(15265526, "glass"));
        if (enemy) {
          b.add(lathe([[bl * 1.06, -0.011], [bl * 1.06 + 0.012, -0.011], [bl * 1.06 + 0.014, -4e-3], [bl * 1.06 + 0.014, 4e-3], [bl * 1.06 + 0.012, 0.011], [bl * 1.06, 0.011], [bl * 1.06, -0.011]], 36, 40), "metal.dark", { p: [mx, my + 0.024 * sc, mz] });
          b.add(torus(bl * 1.06 + 0.014, 25e-4, 5, 36).rotateX(Math.PI / 2), "glow.bad", { p: [mx, my + 0.024 * sc, mz] });
          for (const da of [Math.PI * 0.75, -Math.PI * 0.75]) {
            const ga = a + da;
            b.add(rod([mx + Math.cos(a + Math.PI) * 0.03 * sc, my, mz + Math.sin(a + Math.PI) * 0.03 * sc], [mx + Math.cos(ga) * bl * 1.06, my + 0.024 * sc, mz + Math.sin(ga) * bl * 1.06], 4e-3, 4e-3, 6), "metal.dark");
          }
          b.add(sweep([[Math.cos(a) * 0.05 * sc, cy + 85e-4 * sc, Math.sin(a) * 0.05 * sc], [Math.cos(a) * armLen * 0.85, cy + 0.0125 * sc, Math.sin(a) * armLen * 0.85]], () => [4e-3 * sc, 18e-4 * sc], { seg: 2, radial: 8, up: [0, 1, 0] }), "glow.bad");
        }
        const front = Math.sin(a) > 0;
        leds.add(sphere(55e-4 * sc, 8, 6), enemy ? "glow.bad" : front ? "glow.ok" : "glow.bad", { p: [mx, my - 0.016 * sc, mz] });
        if (enemy) b.add(rod([mx * 0.85, my - 0.012 * sc, mz * 0.85], [mx * 0.9, 3e-3, mz * 0.9], 4e-3 * sc, 3e-3 * sc, 6), trim);
      }
      if (v === "camera") {
        for (const sx of [1, -1]) {
          b.add(sweep([[sx * 0.055, 6e-3, -0.075], [sx * 0.055, 6e-3, 0.05]], 45e-4, { seg: 2, radial: 8, caps: "round" }), trim);
          for (const z of [-0.05, 0.03]) b.add(rod([sx * 0.055, 6e-3, z], [sx * 0.03, cy - 0.022, z * 0.8], 4e-3, 35e-4, 6), trim);
        }
        const gz = hl + 0.012;
        b.add(rbox(0.026, 0.012, 0.02, 4e-3), trim, { p: [0, cy - 0.022, gz - 0.012] });
        b.add(rbox(0.058, 8e-3, 0.012, 3e-3), trim, { p: [0, cy - 0.03, gz] });
        for (const sx of [1, -1]) b.add(rbox(6e-3, 0.03, 0.012, 2e-3), trim, { p: [sx * 0.028, cy - 0.044, gz] });
        b.add(rbox(0.046, 0.034, 0.04, 0.01), "plastic.grey", { p: [0, cy - 0.046, gz + 6e-3] });
        b.add(cyl(0.013, 0.012, 18).rotateX(Math.PI / 2), "plastic.dark", { p: [0, cy - 0.046, gz + 0.03] });
        b.add(sphere(0.011, 14, 8).scale(1, 1, 0.45), M(1714746, "gloss"), { p: [0, cy - 0.046, gz + 0.036] });
        leds.add(torus(0.0135, 18e-4, 6, 20), "glow.interact", { p: [0, cy - 0.046, gz + 0.0365] });
        b.mark("aim", [0, cy - 0.046, gz + 0.04]);
      } else if (enemy) {
        const ez = hl + 0.04;
        b.add(cyl(0.03, 0.03, 20).rotateX(Math.PI / 2), "metal.dark", { p: [0, cy, ez - 0.03] });
        b.add(torus(0.026, 6e-3, 8, 24), "metal.dark", { p: [0, cy, ez] });
        leds.add(sphere(0.021, 18, 12).scale(1, 1, 0.7), "glow.bad", { p: [0, cy, ez + 2e-3] });
        for (const s of [1, -1]) {
          b.add(rbox(0.012, 0.03, 0.07, 4e-3), "metal.dark", { p: [s * 0.06, cy + 0.03, -0.02], r: [0.3, 0, s * 0.4] });
          b.add(rod([s * 0.05, cy - 0.03, 0.02], [s * 0.05, cy - 0.03, 0.14], 8e-3, 6e-3, 8), "metal.dark");
        }
        b.mark("aim", [0, cy, hl + 0.06]);
      } else {
        for (const s of [1, -1]) {
          b.add(sweep([[s * 0.11, 0.01, -0.16], [s * 0.11, 0.01, 0.16]], 8e-3, { seg: 2, radial: 8, caps: "round" }), trim);
          for (const z of [-0.09, 0.09]) b.add(rod([s * 0.11, 0.01, z], [s * 0.04, cy - 0.04, z * 0.6], 7e-3, 7e-3, 6), trim);
        }
        b.add(cyl(0.02, 0.02, 12), c.m("metal"), { p: [0, cy - 0.08, 0] });
        const parcel = b.part("parcel");
        parcel.add(rbox(0.2, 0.1, 0.17, 8e-3), "cardboard", { p: [0, 0.065, 0] });
        parcel.add(rbox(0.206, 0.104, 0.036, 6e-3), "paint.accent", { p: [0, 0.065, 0] });
        parcel.add(rbox(0.036, 0.104, 0.176, 6e-3), "paint.accent", { p: [0, 0.065, 0] });
        parcel.add(rbox(0.06, 0.045, 4e-3, 2e-3), "paper.white", { p: [0.06, 0.07, 0.086] });
        const ringY = cy - 0.112;
        parcel.add(torus(8e-3, 2e-3, 5, 12), "metal.chrome", { p: [0, ringY, 0] });
        for (const [sx2, sz2] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) parcel.add(rod([sx2 * 0.085, 0.116, sz2 * 0.07], [sx2 * 4e-3, ringY, sz2 * 4e-3], 22e-4, 22e-4, 5), "ink");
        b.add(rod([0, cy - 0.07, 0], [0, cy - 0.1, 0], 16e-4, 16e-4, 5), "ink");
        b.add(lathe([[0, 0], [0.012, 4e-3], [4e-3, 0.02], [0, 0.02]], 10, 40), "metal.chrome", { p: [0, cy - 0.1, 0] });
        b.add(cyl(0.01, 8e-3, 12).rotateX(Math.PI / 2), "glass.tinted", { p: [0, cy, hl] });
        b.mark("aim", [0, cy, hl + 0.01]);
      }
      b.mark("cargoHook", [0, deliv ? cy - 0.1 : cy - 0.03 * sc, 0]);
      b.mark("top", [0, cy + 0.04 * sc, 0]);
    }
  },
  helicopter: {
    desc: 'Rescue helicopter, 12 m incl. rotor (fuselage 10 m): lofted cabin and tail boom with a framed glazed nose, sliding side doors on both sides (state door slides them 1.3 m back along rails and swings the winch arm out), dark cabin with crew seats and stretcher, skids, 4-blade main rotor (part "rotor", spin rotation.y), tail rotor, stabilisers, RESCUE plates, rescue winch with hook (anchor winch), searchlight and beacon',
    category: "vehicles",
    tags: ["helicopter", "rescue", "chopper", "air ambulance", "winch", "flying", "rotor"],
    variants: ["rescue"],
    slots: { body: "paint.primary", stripe: "paint.white", glass: "glass.tinted", trim: "metal.dark", seat: "plastic.grey", blade: "paint.dark", cross: "paint.primary" },
    anchors: ["rotor", "tailRotor", "cabinSeat", "winch", "door", "eye", "seat"],
    budget: "large",
    states: {
      rotor: { desc: "rotor angle (radians); tail rotor turns 4x", default: 0.4, apply: (obj, v) => {
        spinParts(obj, ["rotor"], "y", Number(v));
        spinParts(obj, ["tailRotor"], "x", Number(v) * 4);
      } },
      door: {
        desc: "sliding side doors open 0..1 (both slide 1.3 m back; the winch arm swings out)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const d = Number(v);
          const out = 0.09 * Math.min(1, d * 5);
          slidePart(obj, "door", "z", -1.3 * d);
          slidePart(obj, "door", "x", out);
          slidePart(obj, "door2", "z", -1.3 * d);
          slidePart(obj, "door2", "x", -out);
          hingePart(obj, "winchArm", "y", -Math.PI / 2 * d);
          show(obj, "winchHook", d > 0.6);
        }
      }
    },
    gallery: { open: { state: { door: 1 } } },
    build(c) {
      const b = c.b;
      const bodyL = c.m("body");
      const glass = c.m("glass");
      const P = pod({
        z0: -6.3,
        z1: 2.75,
        rx: [[-6.3, 0.1], [-3.3, 0.26], [-2.3, 0.8], [-1.2, 0.88], [0.8, 0.88], [1.8, 0.76], [2.45, 0.42], [2.75, 0.02]],
        ry: [[-6.3, 0.14], [-3.3, 0.3], [-2.3, 0.88], [-1.2, 1], [0.8, 1], [1.8, 0.82], [2.45, 0.46], [2.75, 0.02]],
        yc: [[-6.3, 2.15], [-2.7, 1.95], [-1.7, 1.6], [-0.4, 1.47], [1.9, 1.37], [2.75, 1.3]],
        n: 2.6
      });
      const e = P.eOf;
      const canopy = { e0: e(1.15), e1: e(2.7), t0: -0.1, t1: Math.PI + 0.1 };
      const doorR = { e0: e(-0.95), e1: e(0.45), t0: -0.75, t1: 0.95 };
      const doorL = { e0: e(-0.95), e1: e(0.45), t0: mirT(-0.75, 0.95)[0], t1: mirT(-0.75, 0.95)[1] };
      const aftR = { e0: e(-1.75), e1: e(-1.12), t0: 0.15, t1: 0.8 };
      const aftL = { e0: e(-1.75), e1: e(-1.12), t0: mirT(0.15, 0.8)[0], t1: mirT(0.15, 0.8)[1] };
      const cabinGrey = M(3027254, "matte");
      const holes = podShell(b, P, bodyL, cabinGrey, [canopy, doorR, doorL, aftR, aftL], 80, 36);
      const canopyGlass = M(10274e3, "gloss");
      const cn = holes[0];
      b.add(patch(P.S, P.axis, cn.e0, cn.e1 + 2e-3, cn.t0, cn.t1, 10, 12, 4e-3), canopyGlass);
      const frame = c.m("trim");
      b.add(patch(P.S, P.axis, cn.e0, cn.e1, Math.PI / 2 - 0.05, Math.PI / 2 + 0.05, 8, 1, 0.012), frame);
      for (const tt of [0.55, Math.PI - 0.55, -0.02, Math.PI + 0.02]) b.add(patch(P.S, P.axis, cn.e0, cn.e1, tt - 0.035, tt + 0.035, 8, 1, 0.012), frame);
      for (const ee of [cn.e0 + 6e-3, lerp(cn.e0, cn.e1, 0.45)]) b.add(patch(P.S, P.axis, ee - 6e-3, ee + 6e-3, cn.t0, cn.t1, 1, 12, 0.012), frame);
      for (const i of [3, 4]) b.add(patch(P.S, P.axis, holes[i].e0, holes[i].e1, holes[i].t0, holes[i].t1, 6, 4, 2e-3), canopyGlass);
      const dr = holes[1];
      const stripe = c.m("stripe");
      const bandT = [-0.62, -0.12];
      const bE0 = e(-6);
      const bE1 = e(1.1);
      const bandNu = 70;
      for (const [t0, t1, side] of [[bandT[0], bandT[1], 1], [...mirT(bandT[0], bandT[1]), -1]]) {
        b.add(crease(patch(P.S, P.axis, bE0, bE1, t0, t1, bandNu, 3, 8e-3, (i) => {
          const ee = lerp(bE0, bE1, (i + 0.5) / bandNu);
          return ee < dr.e0 - 4e-3 || ee > dr.e1 + 4e-3;
        }), 50), stripe);
      }
      for (let k = 0; k < 6; k++) {
        for (let r = 0; r < 2; r++) {
          if ((k + r) % 2) continue;
          const z0 = lerp(-5.1, -4, k / 6);
          const z1 = lerp(-5.1, -4, (k + 1) / 6);
          const ta = lerp(-0.35, 0.45, r / 2);
          const tb = lerp(-0.35, 0.45, (r + 1) / 2);
          b.add(patch(P.S, P.axis, e(z0), e(z1), ta, tb, 2, 2, 0.01), stripe);
          b.add(patch(P.S, P.axis, e(z0), e(z1), ...mirT(ta, tb), 2, 2, 0.01), stripe);
        }
      }
      for (const side of [1, -1]) {
        const tr2 = (a0, a1) => side === 1 ? [a0, a1] : mirT(a0, a1);
        b.add(patch(P.S, P.axis, e(-2.62), e(-1.98), ...tr2(-0.55, 0.65), 4, 6, 0.012), stripe);
        b.add(patch(P.S, P.axis, e(-2.37), e(-2.23), ...tr2(-0.4, 0.5), 2, 4, 0.016), c.m("cross"));
        b.add(patch(P.S, P.axis, e(-2.52), e(-2.08), ...tr2(-0.03, 0.13), 3, 1, 0.016), c.m("cross"));
      }
      for (const side of [1, -1]) {
        const dd = holes[side === 1 ? 1 : 2];
        const tr2 = (a0, a1) => side === 1 ? [a0, a1] : mirT(a0, a1);
        const tm0 = side === 1 ? dd.t0 : Math.PI - dd.t1;
        const tm1 = side === 1 ? dd.t1 : Math.PI - dd.t0;
        const dPivot = P.S((dd.e0 + dd.e1) / 2, side === 1 ? 0 : Math.PI);
        const door = b.part(side === 1 ? "door" : "door2", { p: dPivot });
        const wkeep = (i, j) => !(i >= 2 && i <= 9 && (side === 1 ? j >= 4 && j <= 8 : j >= 1 && j <= 5));
        const add = (g, look) => {
          g.translate(-dPivot[0], -dPivot[1], -dPivot[2]);
          door.add(g, look);
        };
        add(crease(patch(P.S, P.axis, dd.e0 + 3e-3, dd.e1 - 3e-3, dd.t0 + 0.02, dd.t1 - 0.02, 12, 10, 0.03, wkeep), 55), bodyL);
        const [ga, gb] = tr2(lerp(tm0, tm1, 4 / 10), lerp(tm0, tm1, 9 / 10));
        add(patch(P.S, P.axis, lerp(dd.e0, dd.e1, 2 / 12), lerp(dd.e0, dd.e1, 10 / 12), ga, gb, 4, 3, 0.028), canopyGlass);
        const [sa, sb] = tr2(bandT[0], Math.min(bandT[1], lerp(tm0, tm1, 4 / 10) - 0.02));
        add(patch(P.S, P.axis, dd.e0 + 3e-3, dd.e1 - 3e-3, sa, sb, 10, 2, 0.036), stripe);
        add(patchFn(P.S, P.axis, 6, 6, (u, w) => [lerp(dd.e0 + 3e-3, dd.e1 - 3e-3, u), lerp(dd.t0 + 0.02, dd.t1 - 0.02, w)], 0, true), cabinGrey);
        door.add(rbox(0.03, 0.04, 0.25, 0.01), "metal.chrome", { p: [side * 0.035, 0.05, 0.45] });
        b.add(twoFace(panelRim(P.S, P.axis, dd.e0, dd.e1, dd.t0, dd.t1, 2e-3, -0.09, 40), 4e-3), cabinGrey);
        b.add(rbox(0.06, 0.06, 2.8, 0.015), "metal.brushed", { p: [side * 0.63, P.yc(-0.5) + 0.9, -0.9] });
      }
      const fy = P.yc(0) - P.ry(0) + 0.12;
      b.add(rbox(1.5, 0.04, 3.4, 0.02), "plastic.dark", { p: [0, fy, 0.3] });
      for (const x of [0.38, -0.38]) {
        b.add(rbox(0.45, 0.12, 0.45, 0.04), c.m("seat"), { p: [x, fy + 0.4, 1] });
        b.add(rbox(0.45, 0.6, 0.1, 0.04), c.m("seat"), { p: [x, fy + 0.76, 0.75], r: [-0.15, 0, 0] });
      }
      b.add(rbox(1.2, 0.3, 0.25, 0.06), "plastic.dark", { p: [0, fy + 0.75, 1.75], r: [0.4, 0, 0] });
      b.add(rbox(1.3, 0.12, 0.45, 0.04), c.m("seat"), { p: [0, fy + 0.4, -1.3] });
      b.add(rbox(1.3, 0.6, 0.1, 0.04), c.m("seat"), { p: [0, fy + 0.76, -1.55] });
      for (const x of [-0.45, 0, 0.45]) b.add(rbox(0.04, 0.4, 0.04, 0.01), "metal.dark", { p: [x, fy + 0.2, -1.3] });
      for (const x of [0.42, -0.42]) {
        b.add(cbox(0.42, 0.1, 0.42, 0.03), c.m("seat"), { p: [x, fy + 0.42, 0.15] });
        b.add(cbox(0.42, 0.62, 0.09, 0.03), c.m("seat"), { p: [x, fy + 0.78, 0.38], r: [0.12, 0, 0] });
        b.add(cbox(0.26, 0.16, 0.08, 0.02), "plastic.dark", { p: [x, fy + 1.16, 0.43], r: [0.12, 0, 0] });
        b.add(cbox(0.36, 0.36, 0.04, 0.01), "metal.dark", { p: [x, fy + 0.2, 0.32] });
        b.add(cbox(0.4, 0.04, 0.05, 0.015), "paint.accent", { p: [x, fy + 0.6, 0] });
      }
      b.add(cbox(0.3, 0.7, 0.9, 0.03), "paint.white", { p: [-0.62, fy + 0.6, -0.35] });
      for (const yy of [0.42, 0.62, 0.82]) b.add(cbox(0.02, 0.012, 0.8, 4e-3), "metal.dark", { p: [-0.46, fy + yy, -0.35] });
      b.add(cyl(0.08, 0.6, 12), "glow.ok", { p: [0.62, fy + 0.35, -0.35] });
      b.add(rbox(0.36, 0.5, 0.3, 0.04), "paint.accent", { p: [0.5, fy + 0.25, -0.9] });
      b.add(rbox(0.1, 0.03, 0.31, 0.01), "glow.ok", { p: [0.5, fy + 0.4, -0.9] });
      b.add(rbox(0.6, 0.45, 1.6, 0.06), "paint.white", { p: [-0.2, fy + 0.25, -0.5] });
      b.add(rbox(0.6, 0.08, 1.7, 0.03), "fabric.light", { p: [-0.2, fy + 0.5, -0.5] });
      b.mark("cabinSeat", [-0.2, fy + 0.55, -0.5]);
      b.mark("seat", [0.38, fy + 0.46, 1]);
      b.mark("eye", [0.38, fy + 1.25, 1.05]);
      const topY = P.yc(-0.2) + P.ry(-0.2);
      b.add(rbox(1, 0.5, 2.2, 0.2), bodyL, { p: [0, topY + 0.15, -0.5] });
      for (const s of [1, -1]) {
        b.add(rbox(0.02, 0.18, 0.5, 0.01), "plastic.dark", { p: [s * 0.5, topY + 0.18, -0.3] });
        b.add(cyl(0.1, 0.25, 12).rotateX(-Math.PI / 2 + 0.4), c.m("trim"), { p: [s * 0.32, topY + 0.25, -1.55] });
      }
      b.add(cyl(0.12, 0.45, 14), c.m("trim"), { p: [0, topY + 0.38, -0.2] });
      const rotor = b.part("rotor", { p: [0, topY + 0.85, -0.2] });
      rotor.add(cyl(0.28, 0.16, 18), c.m("trim"), { p: [0, -0.08, 0] });
      rotor.add(lathe([[0, 0], [0.16, 0], [0.1, 0.12], [0, 0.16]], 12, 40), c.m("trim"), { p: [0, 0.08, 0] });
      rotor.add(lathe([[0, 0], [0.2, 0], [0.17, 0.08], [0.08, 0.15], [0, 0.17]], 16, 40), "paint.accent", { p: [0, 0.2, 0] });
      for (let i = 0; i < 4; i++) {
        const a = i / 4 * TAU + Math.PI / 4;
        rotor.at({ r: [0, a, 0] }).add(rbox(0.5, 0.1, 0.22, 0.03), c.m("trim"), { p: [0.4, 0, 0] });
        rotor.at({ r: [0, a, 0] }).add(rbox(4.9, 0.07, 0.36, 0.03), c.m("blade"), { p: [2.8, 0, 0], r: [0.05, 0, 0] });
        rotor.at({ r: [0, a, 0] }).add(rbox(0.32, 0.072, 0.362, 0.03), "paint.accent", { p: [5.1, 0, 0], r: [0.05, 0, 0] });
      }
      for (const side of [1, -1]) {
        const z = -3.45;
        labelPlate(b.at({ p: [side * (P.rx(z) + 0.035), P.yc(z) + 0.02, z], r: [0, side * Math.PI / 2, 0] }), { w: 1.15, h: 0.34, text: "RESCUE", bg: "paint.white", fg: c.m("cross"), plate: c.m("trim"), t: 0.02 });
      }
      b.add(extrude(roundShape([[0, 0], [-0.9, 0], [-1.25, 1.25], [-0.9, 1.35], [-0.35, 0.4]], 0.06, 2), 0.1, { bevel: 0.02 }), bodyL, { p: [0.05, P.yc(-5.6) + 0.05, -5.3], r: [0, -Math.PI / 2, 0] });
      b.add(extrude(roundShape([[0, 0], [-0.7, 0], [-0.9, -0.55], [-0.4, -0.5]], 0.05, 2), 0.09, { bevel: 0.02 }), bodyL, { p: [0.045, P.yc(-5.8) - 0.08, -5.4], r: [0, -Math.PI / 2, 0] });
      b.add(rbox(2.2, 0.06, 0.45, 0.025), bodyL, { p: [0, P.yc(-4.6), -4.6] });
      for (const s of [1, -1]) b.add(rbox(0.04, 0.35, 0.4, 0.015), c.m("stripe"), { p: [s * 1.1, P.yc(-4.6) + 0.1, -4.62] });
      const tr = b.part("tailRotor", { p: [0.18, P.yc(-6) + 0.75, -6.25] });
      tr.add(cyl(0.08, 0.1, 10).rotateZ(-Math.PI / 2), c.m("trim"));
      for (let i = 0; i < 2; i++) tr.add(rbox(0.03, 1.5, 0.14, 0.01), c.m("blade"), { p: [0.06, 0, 0], r: [i * Math.PI / 2, 0, 0] });
      b.add(rod([0, P.yc(-6) + 0.75, -6.25], [0.19, P.yc(-6) + 0.75, -6.25], 0.05, 0.05, 8), c.m("trim"));
      b.add(sphere(0.07, 10, 8), "glow.bad", { p: [0, P.yc(-5.6) + 0.05 + 1.31, -6.37] });
      for (const s of [1, -1]) {
        b.add(sweep([[s * 1.05, 0.06, -1.7], [s * 1.05, 0.06, 1.3], [s * 1.05, 0.12, 1.75], [s * 1.05, 0.3, 1.95]], 0.05, { seg: 20, radial: 10, caps: "round" }), c.m("trim"));
      }
      for (const z of [-1.1, 0.95]) {
        const by = P.yc(z) - P.ry(z) + 0.08;
        b.add(sweep([[1.05, 0.06, z], [0.98, by * 0.7, z], [0.6, by, z], [-0.6, by, z], [-0.98, by * 0.7, z], [-1.05, 0.06, z]], 0.045, { seg: 24, radial: 8 }), c.m("trim"));
      }
      b.add(cyl(0.12, 0.12, 14).rotateX(Math.PI / 2 + 0.6), c.m("trim"), { p: [0, P.yc(1.8) - P.ry(1.8) + 0.05, 1.8] });
      b.add(disc(0.1, 14).rotateX(Math.PI / 2 + 0.6), "glow.warm", { p: [0, P.yc(1.8) - P.ry(1.8) - 0, 1.85] });
      const wy = P.yc(0.6) + 0.75;
      const wx0 = P.rx(0.6) - 0.15;
      b.add(rod([wx0, wy - 0.35, 0.6], [wx0, wy + 0.02, 0.6], 0.07, 0.06, 10), c.m("trim"));
      const arm = b.part("winchArm", { p: [wx0, wy, 0.6], r: [0, Math.PI / 2, 0] });
      arm.add(rod([0, 0, 0], [0.75, 0.05, 0], 0.1, 0.08, 12), c.m("trim"));
      arm.add(cyl(0.18, 0.36, 16).rotateZ(Math.PI / 2), "paint.accent", { p: [0.42, -0.12, 0] });
      const hook = arm.part("winchHook");
      hook.add(rod([0.75, -0.1, 0], [0.75, -0.6, 0], 0.014, 0.014, 6), "metal.steel");
      hook.add(lathe([[0, 0], [0.05, 0.02], [0.06, 0.1], [0.02, 0.18], [0, 0.18]], 10, 40), "paint.accent", { p: [0.75, -0.78, 0] });
      hook.add(torus(0.06, 0.012, 6, 14), "metal.steel", { p: [0.75, -0.84, 0] });
      arm.mark("winch", [0.75, -0.12, 0]);
    }
  },
  airplane: {
    desc: 'Small high-wing prop plane (Cessna style), 8 m long, 11 m span: lofted fuselage with windscreen, side windows, cheat-line stripes, registration plates and a darker belly; front-hinged cabin doors on both sides (state door swings them forward and out ~65 degrees, revealing the dark cabin and seats; for boarding and skydiving jumps), seats, wing struts, tail fin and stabiliser, spinner and 2-blade propeller (part "prop", spin rotation.z), tricycle gear with wheel pants; wing0 (left) / wing1 (right) anchors',
    category: "vehicles",
    tags: ["airplane", "plane", "aircraft", "cessna", "skydive", "parachute", "propeller", "flying"],
    variants: ["prop"],
    slots: { body: "paint.white", stripe: "paint.primary", stripe2: "paint.secondary", glass: "glass.tinted", trim: "metal.dark", seat: "leather", prop: "paint.dark" },
    anchors: ["door", "door2", "wing0", "wing1", "prop", "seat", "eye"],
    budget: "large",
    states: {
      door: { desc: "cabin doors open 0..1 (front-hinged, swing forward and out ~65 degrees)", default: 0, range: [0, 1], apply: (obj, v) => {
        hingePart(obj, "door", "y", -1.15 * Number(v));
        hingePart(obj, "door2", "y", 1.15 * Number(v));
      } },
      prop: { desc: "propeller angle (radians)", default: 0.3, apply: (obj, v) => spinParts(obj, ["prop"], "z", Number(v)) }
    },
    gallery: { open: { state: { door: 1 } } },
    build(c) {
      const b = c.b;
      const bodyL = c.m("body");
      const glass = c.m("glass");
      const stripe = c.m("stripe");
      const P = pod({
        z0: -4.4,
        z1: 3.55,
        rx: [[-4.4, 0.08], [-3.2, 0.2], [-2, 0.37], [-0.6, 0.57], [1, 0.58], [2.2, 0.5], [3.2, 0.38], [3.55, 0.2]],
        ry: [[-4.4, 0.13], [-3.2, 0.29], [-2, 0.51], [-0.6, 0.73], [1, 0.74], [2.2, 0.56], [3.2, 0.4], [3.55, 0.22]],
        yc: [[-4.4, 1.85], [-2, 1.6], [-0.6, 1.47], [1, 1.42], [2.2, 1.38], [3.55, 1.32]],
        n: 2.4
      });
      const e = P.eOf;
      const wind = { e0: e(1), e1: e(2.15), t0: 0.18, t1: Math.PI - 0.18 };
      const door = { e0: e(-0.05), e1: e(0.95), t0: -0.75, t1: 0.95 };
      const doorL = { e0: e(-0.05), e1: e(0.95), t0: mirT(-0.75, 0.95)[0], t1: mirT(-0.75, 0.95)[1] };
      const rear0 = { e0: e(-0.95), e1: e(-0.2), t0: 0.3, t1: 0.95 };
      const rear1 = { e0: e(-0.95), e1: e(-0.2), t0: mirT(0.3, 0.95)[0], t1: mirT(0.3, 0.95)[1] };
      const H = podShell(b, P, bodyL, M(2500652, "matte"), [wind, door, doorL, rear0, rear1], 80, 36);
      for (const i of [0, 3, 4]) b.add(patch(P.S, P.axis, H[i].e0, H[i].e1, H[i].t0, H[i].t1, 8, 4, 4e-3), glass);
      const frame = (r, fe, ft, dst = b, xf) => {
        for (const g of [
          patch(P.S, P.axis, r.e0 - fe, r.e0 + fe, r.t0 - ft, r.t1 + ft, 1, 8, 9e-3),
          patch(P.S, P.axis, r.e1 - fe, r.e1 + fe, r.t0 - ft, r.t1 + ft, 1, 8, 9e-3),
          patch(P.S, P.axis, r.e0, r.e1, r.t0 - ft, r.t0 + ft, 6, 1, 9e-3),
          patch(P.S, P.axis, r.e0, r.e1, r.t1 - ft, r.t1 + ft, 6, 1, 9e-3)
        ]) {
          xf?.(g);
          dst.add(g, c.m("trim"));
        }
      };
      for (const i of [0, 3, 4]) frame(H[i], 6e-3, 0.035);
      b.add(patch(P.S, P.axis, H[0].e0, H[0].e1, Math.PI / 2 - 0.025, Math.PI / 2 + 0.025, 6, 1, 9e-3), c.m("trim"));
      const stripe2 = c.m("stripe2");
      for (const [t0, t1, u0, u1] of [[-0.36, -0.08, -0.03, 0.03], [...mirT(-0.36, -0.08), ...mirT(-0.03, 0.03)]]) {
        b.add(crease(patch(P.S, P.axis, e(-4.2), e(-0.12), t0, t1, 40, 2, 8e-3), 50), stripe);
        b.add(crease(patch(P.S, P.axis, e(1), e(3.3), t0, t1, 24, 2, 8e-3), 50), stripe);
        b.add(patch(P.S, P.axis, e(-4), e(-0.12), u0, u1, 40, 1, 8e-3), stripe2);
        b.add(patch(P.S, P.axis, e(1), e(3.1), u0, u1, 24, 1, 8e-3), stripe2);
      }
      b.add(crease(patch(P.S, P.axis, e(-4.2), e(3.3), -Math.PI / 2 - 0.62, -Math.PI / 2 + 0.62, 50, 4, 6e-3), 50), M(11120051, "satin"));
      for (const side of [1, -1]) {
        const z = -2.1;
        const yy = P.yc(z) + 0.18;
        labelPlate(b.at({ p: [side * (P.rx(z) * 0.93 + 0.03), yy, z], r: [0, side * Math.PI / 2, 0] }), { w: 1.3, h: 0.3, text: "N172SK", bg: bodyL, fg: "ink", plate: false });
      }
      b.add(crease(patch(P.S, P.axis, e(2.9), e(3), -Math.PI / 2, 3 * Math.PI / 2, 2, 24, 6e-3), 50), c.m("trim"));
      for (const side of [1, -1]) {
        const d = H[side === 1 ? 1 : 2];
        const tr2 = (a0, a1) => side === 1 ? [a0, a1] : mirT(a0, a1);
        const pv = P.S(d.e1, (d.t0 + d.t1) / 2);
        const dpart = b.part(side === 1 ? "door" : "door2", { p: pv });
        const add = (g, look) => {
          g.translate(-pv[0], -pv[1], -pv[2]);
          dpart.add(g, look);
        };
        const keep = (i, j) => !(i >= 1 && i <= 8 && (side === 1 ? j >= 6 && j <= 8 : j >= 1 && j <= 3));
        add(crease(patch(P.S, P.axis, d.e0 + 4e-3, d.e1 - 4e-3, d.t0 + 0.02, d.t1 - 0.02, 10, 10, 6e-3, keep), 55), bodyL);
        const [wa, wb] = tr2(lerp(-0.75, 0.95, 0.6), lerp(-0.75, 0.95, 0.9));
        add(patch(P.S, P.axis, lerp(d.e0, d.e1, 0.1), lerp(d.e0, d.e1, 0.9), wa, wb, 4, 3, 5e-3), glass);
        frame({ e0: lerp(d.e0, d.e1, 0.1), e1: lerp(d.e0, d.e1, 0.9), t0: wa, t1: wb }, 5e-3, 0.03, dpart, (g) => g.translate(-pv[0], -pv[1], -pv[2]));
        const [sa, sb] = tr2(-0.36, -0.08);
        add(patch(P.S, P.axis, d.e0 + 4e-3, d.e1 - 4e-3, sa, sb, 8, 2, 0.011), stripe);
        add(patchFn(P.S, P.axis, 6, 6, (u, v) => [lerp(d.e0 + 4e-3, d.e1 - 4e-3, u), lerp(d.t0 + 0.02, d.t1 - 0.02, v)], -0.03, true), c.m("seat"));
        const drim = panelRim(P.S, P.axis, d.e0 + 4e-3, d.e1 - 4e-3, d.t0 + 0.02, d.t1 - 0.02, 6e-3, -0.03, 40);
        drim.translate(-pv[0], -pv[1], -pv[2]);
        dpart.add(drim, doubleSided(stripe));
        const hp = P.S(lerp(d.e0, d.e1, 0.2), side === 1 ? 0.05 : Math.PI - 0.05);
        dpart.add(rbox(0.03, 0.03, 0.16, 0.01), "metal.chrome", { p: [hp[0] - pv[0] + side * 0.012, hp[1] - pv[1], hp[2] - pv[2]] });
        b.add(twoFace(panelRim(P.S, P.axis, d.e0, d.e1, d.t0, d.t1, 2e-3, -0.07, 40), 4e-3), M(2500652, "matte"));
        const fw = 0.012;
        const ft = 0.05;
        b.add(patch(P.S, P.axis, d.e0 - fw, d.e0, d.t0 - ft, d.t1 + ft, 1, 6, 9e-3), stripe);
        b.add(patch(P.S, P.axis, d.e1, d.e1 + fw, d.t0 - ft, d.t1 + ft, 1, 6, 9e-3), stripe);
        b.add(patch(P.S, P.axis, d.e0, d.e1, d.t0 - ft, d.t0, 6, 1, 9e-3), stripe);
        b.add(patch(P.S, P.axis, d.e0, d.e1, d.t1, d.t1 + ft, 6, 1, 9e-3), stripe);
      }
      const fy = P.yc(0.4) - P.ry(0.4) + 0.15;
      b.add(rbox(1, 0.03, 2.4, 0.01), "plastic.dark", { p: [0, fy, 0.1] });
      for (const x of [0.26, -0.26]) {
        b.add(rbox(0.4, 0.1, 0.42, 0.04), c.m("seat"), { p: [x, fy + 0.3, 0.55] });
        b.add(rbox(0.4, 0.6, 0.1, 0.04), c.m("seat"), { p: [x, fy + 0.62, 0.32], r: [-0.18, 0, 0] });
      }
      b.add(rbox(1, 0.25, 0.25, 0.05), "plastic.dark", { p: [0, fy + 0.62, 1.3] });
      b.mark("seat", [0.26, fy + 0.36, 0.55]);
      b.mark("eye", [0.26, fy + 1.05, 0.6]);
      const wy = P.yc(0.6) + P.ry(0.6) - 0.02;
      for (const s of [1, -1]) {
        wing(b, bodyL, { span: 4.6, chord: 1.6, tip: 1.224, thick: 0.13, side: s, at: [0, wy, 1.05], dihedral: 0.02, sweepBack: 0.03, seg: 6 });
        wing(b, stripe, { span: 0.9, chord: 1.224, tip: 1.15, thick: 0.13, side: s, at: [s * 4.6, wy + 0.092, 1.05 - 0.138], dihedral: 0.02, sweepBack: 0.03, seg: 2 });
        b.add(rod([s * 0.5, P.yc(0.3) - 0.35, 0.4], [s * 2.6, wy + 0.03, 0.45], 0.06, 0.055, 10), bodyL);
        b.add(rbox(0.16, 0.08, 0.2, 0.03), c.m("trim"), { p: [s * 0.52, P.yc(0.3) - 0.36, 0.4] });
        b.add(sphere(0.06, 8, 6), "glow.bad", { p: [s * 5.52, wy + 0.13, 0.6] });
        b.mark(s > 0 ? "wing0" : "wing1", [s * 2.8, wy + 0.16, 0.3]);
      }
      b.add(extrude(roundShape([[0.4, 0], [-0.9, 0], [-1.05, 1.15], [-0.55, 1.18], [0, 0.25]], 0.08, 2), 0.09, { bevel: 0.025 }), bodyL, { p: [0, P.yc(-3.6) + 0.15, -3.45], r: [0, Math.PI / 2, 0] });
      b.add(extrude(roundShape([[-0.6, 0.6], [-0.95, 1.12], [-0.6, 1.15], [-0.3, 0.6]], 0.05, 1), 0.13, { bevel: 0.02 }), stripe, { p: [0, P.yc(-3.6) + 0.15, -3.45], r: [0, Math.PI / 2, 0] });
      for (const s of [1, -1]) wing(b, bodyL, { span: 1.75, chord: 0.95, tip: 0.65, thick: 0.14, side: s, at: [0, P.yc(-3.8) + P.ry(-3.8) * 0.35, -3.35], dihedral: 0.03, seg: 3 });
      const prop = b.part("prop", { p: [0, P.yc(3.55), 3.6] });
      propeller(prop, 0.95, c.m("prop"), "metal.chrome", 2, 0.16);
      prop.add(lathe([[0, -0.02], [0.2, -0.02], [0.19, 0.1], [0.13, 0.26], [0.05, 0.36], [0, 0.38]], 20, 50).rotateX(Math.PI / 2), stripe);
      prop.add(torus(0.2, 0.015, 6, 24), "metal.chrome", { p: [0, 0, 0] });
      for (let i = 0; i < 2; i++) prop.at({ r: [0, 0, Math.PI * i] }).add(rbox(0.13, 0.08, 0.03, 0.01), "paint.accent", { p: [0, 0.9, 0], r: [0, 0.3, 0] });
      for (const s of [1, -1]) {
        b.add(sweep([[s * 0.4, P.yc(0) - P.ry(0) + 0.1, 0], [s * 0.9, 0.5, -0.05], [s * 1.2, 0.24, -0.1]], () => [0.07, 0.035], { seg: 10, radial: 8 }), c.m("trim"));
        carWheel(b, { r: 0.21, width: 0.13, look: "rubber.black", rim: "metal.steel", name: s > 0 ? "wheelL" : "wheelR", at: [s * 1.25, 0.21, -0.1] });
        b.add(ellipsoid(0.11, 0.17, 0.42, 14, 10), stripe, { p: [s * 1.25, 0.28, -0.1] });
      }
      b.add(rod([0, P.yc(2.8) - P.ry(2.8) + 0.05, 2.75], [0, 0.2, 2.85], 0.055, 0.05, 10), "metal.chrome");
      carWheel(b, { r: 0.17, width: 0.1, look: "rubber.black", rim: "metal.steel", name: "wheelN", at: [0, 0.17, 2.85] });
      b.add(ellipsoid(0.07, 0.14, 0.3, 12, 8), stripe, { p: [0, 0.24, 2.85] });
    }
  },
  paperPlane: {
    desc: "Folded paper dart plane, 0.27 m long, 0.15 m span: two wings with 10 degree dihedral, each folded into an inner and an outer facet (white / off-white so the folds read under flat light), upturned printed edge flaps, a 3 cm V keel under the centre crease, 1 cm printed stripes; ruled variant is notebook paper (blue rules, red margin); real (0.8 mm) paper thickness; held by the keel (grip), flies nose-first (+Z); anchors nose / tip",
    category: "vehicles",
    tags: ["paper plane", "paper airplane", "dart", "throw", "origami", "toy", "glider", "notebook"],
    variants: ["plain", "ruled"],
    slots: { paper: "paper.white", print: "paint.primary" },
    anchors: ["nose", "tip", "grip"],
    tool: { shape: "compact", forward: [0, 0, 1] },
    heroScale: 1.6,
    ao: false,
    gallery: { ruled: { variant: "ruled" } },
    build(c) {
      const b = c.b;
      const ruled = c.variant === "ruled";
      const paper = c.m("paper");
      const print = ruled ? M(14173244, "paper") : c.m("print");
      const off = M(15328472, "paper");
      const shade = M(13223098, "matte");
      const keelL = M(14078406, "paper");
      const crease2 = M(11117721, "matte");
      const L2 = 0.135;
      const h = 0.036;
      const T = 8e-4;
      const keel = 0.03;
      const dih = Math.tan(10 * Math.PI / 180);
      const dih2 = Math.tan(17 * Math.PI / 180);
      const span = 0.066;
      const xf = span * 0.45;
      const wingY = (x) => {
        const a = Math.abs(x);
        return h + Math.min(a, xf) * dih + Math.max(0, a - xf) * dih2;
      };
      const cOut = xf * (dih2 - dih) / (2 * L2);
      const surfY = (x, z) => {
        const a = Math.abs(x);
        const fold = xf * (L2 - z) / (2 * L2);
        return a <= fold ? h + a * dih : h + a * dih2 - (L2 - z) * cOut;
      };
      const ruleL = M(8366040, "paper");
      for (const s of [1, -1]) {
        const nose = [0, h, L2];
        const root = [s * 1e-3, h, -L2];
        const mid = [s * xf, wingY(xf), -L2];
        const tipP = [s * span, wingY(span), -L2];
        const tri = (a, b2, c2, top) => plate(b, s === 1 ? [a, b2, c2] : [a, c2, b2], T, top, shade, top);
        tri(nose, mid, root, paper);
        tri(nose, tipP, mid, off);
        const flapTip = [s * (span + 6e-3), wingY(span) + 0.014, -L2];
        plate(b, [[s * 4e-3, h + 5e-4, L2 - 0.02], tipP, flapTip], T, print, shade, print);
        const kb = [s * 4e-3, h - keel, -L2 + 4e-3];
        const kn = [s * 12e-4, h - 5e-3, L2 - 0.03];
        plate(b, [[s * 6e-4, h - 6e-4, L2 - 4e-3], [s * 6e-4, h - 6e-4, -L2], kb, kn], T, keelL, paper, paper);
        b.add(rod([s * 45e-4, h - keel + 8e-4, -L2 + 6e-3], [s * 14e-4, h - 45e-4, L2 - 0.032], 6e-4, 6e-4, 4), crease2);
        const up = T * 0.5 + 4e-4;
        const xAt = (z) => s * Math.min(span, (L2 - z) / (2 * L2) * span) * 0.96;
        const strip = (z0, z1, look) => b.add(surface(6, 1, (u, v) => {
          const z = lerp(z0, z1, v);
          const x = lerp(s * 4e-3, xAt(z), u);
          return [x, surfY(x, z) + up, z];
        }, { flip: s === 1 }), look);
        if (ruled) {
          for (let k = 0; k < 9; k++) {
            const z = -L2 + 0.012 + k * 0.026;
            if (z > L2 - 0.03) break;
            strip(z, z + 12e-4, ruleL);
          }
        } else {
          strip(-L2 + 0.016, -L2 + 0.026, print);
        }
        b.add(rod([s * 4e-3, h + 12e-4, L2 - 0.02], [tipP[0], tipP[1] + 12e-4, tipP[2]], 5e-4, 5e-4, 4), crease2);
        b.add(rod([0, h + 9e-4, L2 - 4e-3], [mid[0], mid[1] + 9e-4, mid[2]], 5e-4, 5e-4, 4), crease2);
      }
      if (ruled) {
        b.add(surface(1, 8, (u, v) => {
          const z = lerp(-L2, L2 - 0.06, v);
          const x = -lerp(0.012, 0.0135, u) * ((L2 - z) / (2 * L2)) * 2;
          return [x, surfY(x, z) + T * 0.5 + 5e-4, z];
        }, { flip: false }), print);
      }
      b.add(rod([0, h + 6e-4, L2 - 4e-3], [0, h + 6e-4, -L2], 7e-4, 7e-4, 4), crease2);
      b.mark("nose", [0, h, L2]);
      b.mark("tip", [0, h, L2]);
      b.mark("grip", [0, h - keel * 0.5, -0.04], gripRot([0, 0, 1], [0, 1, 0]));
    }
  },
  hotAirBalloon: {
    desc: "Hot air balloon, 21 m tall (real scale: the basket is a true 1.4 m, do not scale it up; params.compact shrinks only the envelope to 0.6 for gameplay framing): 16-gore striped inverted-teardrop envelope with 6 cm load tapes in a darker panel tone, red crown vent ring and an open, glowing mouth, wicker basket (1.4 x 1.1 m) with dark wicker bands, padded leather rim and rope handles, gas tanks, big burner frame with twin coiled burners and twin 2 m flame jets with a warm point light and a glowing mouth skirt (state lit / burn), suspension cables and a red vent cord; standOn in the basket",
    category: "vehicles",
    tags: ["hot air balloon", "balloon", "basket", "burner", "flight", "sky", "festival"],
    slots: { gore1: "fabric.primary", gore2: "fabric.accent", gore3: "fabric.light", basket: "straw", rim: "leather", metal: "metal.steel", cord: "paint.primary" },
    anchors: ["burner", "ventCord", "standOn", "inside", "top"],
    budget: "large",
    heroScale: 1,
    params: { compact: "true: envelope (and its cables) at 0.6 scale, 14 m tall overall; basket and burner stay real size" },
    states: {
      lit: { desc: "burner flame on (flame + glow inside the mouth)", default: true, apply: (obj, v) => {
        show(obj, "flame", !!v);
        show(obj, "glow", !!v);
      } },
      burn: {
        desc: "flame size 0..1",
        default: 0.7,
        range: [0, 1],
        apply: (obj, v) => {
          const f = obj.getObjectByName("flame");
          if (f) f.scale.setScalar(0.45 + Number(v) * 0.8);
        }
      }
    },
    gallery: { unlit: { state: { lit: false } }, compact: { params: { compact: true } } },
    build(c) {
      const b = c.b;
      const ek = c.param("compact", false) ? 0.6 : 1;
      const bw = 1.4;
      const bd = 1.1;
      const bh = 1.1;
      const wick = (g) => tint(g, (x, y, z) => 0.85 + 0.15 * Math.sign(Math.sin((x + z) * 55) * Math.sin(y * 55)));
      const basket = c.m("basket");
      b.add(rbox(bw, 0.08, bd, 0.03), "wood.dark", { p: [0, 0.04, 0] });
      b.add(wick(rbox(bw, bh, 0.06, 0.025)), basket, { p: [0, bh / 2, bd / 2 - 0.03] });
      b.add(wick(rbox(bw, bh, 0.06, 0.025)), basket, { p: [0, bh / 2, -bd / 2 + 0.03] });
      b.add(wick(rbox(0.06, bh, bd - 0.1, 0.025)), basket, { p: [bw / 2 - 0.03, bh / 2, 0] });
      b.add(wick(rbox(0.06, bh, bd - 0.1, 0.025)), basket, { p: [-bw / 2 + 0.03, bh / 2, 0] });
      b.add(sweep([[-bw / 2 + 0.03, bh, -bd / 2 + 0.03], [bw / 2 - 0.03, bh, -bd / 2 + 0.03], [bw / 2 - 0.03, bh, bd / 2 - 0.03], [-bw / 2 + 0.03, bh, bd / 2 - 0.03]], 0.07, { seg: 48, radial: 10, closed: true, curve: "linear" }), c.m("rim"));
      const band = M(8018482, "matte");
      for (const y of [0.16, bh - 0.16]) {
        b.add(wick(rbox(bw + 0.016, 0.09, 0.02, 8e-3)), band, { p: [0, y, bd / 2 + 2e-3] });
        b.add(wick(rbox(bw + 0.016, 0.09, 0.02, 8e-3)), band, { p: [0, y, -bd / 2 - 2e-3] });
        b.add(wick(rbox(0.02, 0.09, bd, 8e-3)), band, { p: [bw / 2 + 2e-3, y, 0] });
        b.add(wick(rbox(0.02, 0.09, bd, 8e-3)), band, { p: [-bw / 2 - 2e-3, y, 0] });
      }
      for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) b.add(rbox(0.09, bh - 0.04, 0.09, 0.03), c.m("rim"), { p: [x * (bw / 2 - 0.02), bh / 2, z * (bd / 2 - 0.02)] });
      const ropeL = M(13214314, "matte");
      for (const [x, z, ry] of [[0.35, bd / 2, 0], [-0.35, bd / 2, 0], [0.35, -bd / 2, 0], [-0.35, -bd / 2, 0], [bw / 2, 0.25, Math.PI / 2], [bw / 2, -0.25, Math.PI / 2], [-bw / 2, 0.25, Math.PI / 2], [-bw / 2, -0.25, Math.PI / 2]]) {
        const out = Math.abs(x) === bw / 2 ? Math.sign(x) : 0;
        const outZ = out ? 0 : Math.sign(z);
        b.add(torus(0.09, 0.016, 6, 16, Math.PI), ropeL, { p: [x + out * 0.014, 0.68, z + outZ * 0.014], r: [0, ry, Math.PI] });
      }
      for (const [x, z] of [[0.48, 0.33], [-0.48, 0.33], [0.48, -0.33]]) {
        b.add(lathe([[0, 0], [0.15, 0], [0.16, 0.04], [0.16, 0.66], [0.12, 0.76], [0.04, 0.8], [0, 0.8]], 16, 40), "metal.brushed", { p: [x, 0.08, z] });
        b.add(cyl(0.162, 0.12, 16), "leather", { p: [x, 0.5, z] });
      }
      b.mark("standOn", [-0.2, 0.08, -0.1]);
      b.mark("inside", [0, 0.08, 0]);
      const fy = 2.35;
      const metal = c.m("metal");
      const corners = [[0.62, bh, 0.47], [-0.62, bh, 0.47], [-0.62, bh, -0.47], [0.62, bh, -0.47]];
      for (const p of corners) {
        b.add(rod(p, [p[0] * 0.45, fy, p[2] * 0.45], 0.022, 0.022, 8), metal);
        b.add(rod(p, [lerp(p[0], p[0] * 0.45, 0.6), lerp(bh, fy, 0.6), lerp(p[2], p[2] * 0.45, 0.6)], 0.04, 0.035, 10), "leather");
      }
      b.add(sweep(corners.map((p) => [p[0] * 0.45, fy, p[2] * 0.45]), 0.025, { seg: 32, radial: 8, closed: true, curve: "linear" }), metal);
      for (const x of [-0.19, 0.19]) {
        b.add(cyl(0.16, 0.42, 18), "metal.chrome", { p: [x, fy - 0.24, 0] });
        for (let i = 0; i < 6; i++) b.add(torus(0.175, 0.024, 6, 20).rotateX(Math.PI / 2), "metal.copper", { p: [x, fy - 0.17 + i * 0.055, 0] });
        b.add(lathe([[0.16, 0], [0.13, 0.06], [0.07, 0.1]], 18, 40), "metal.dark", { p: [x, fy + 0.18, 0] });
      }
      b.add(rbox(0.8, 0.05, 0.08, 0.02), metal, { p: [0, fy, 0] });
      b.add(rbox(0.06, 0.2, 0.06, 0.02), "paint.dark", { p: [0.42, fy - 0.12, 0] });
      b.mark("burner", [0, fy + 0.28, 0]);
      const fl = b.part("flame", { p: [0, fy + 0.26, 0] });
      const jet = (r, h) => lathe([[0, 0], [r * 0.6, h * 0.05], [r, h * 0.22], [r * 0.85, h * 0.5], [r * 0.45, h * 0.8], [r * 0.15, h * 0.95], [0, h]], 14, 70);
      for (const x of [-0.19, 0.19]) {
        const fc = fl.part("flameCore", { p: [x, 0, 0] });
        fc.add(jet(0.2, 2), "glow.hot");
        fc.add(jet(0.11, 1.3), "glow.warm", { p: [0, 0.04, 0] });
      }
      const lamp = fl.mesh("flameLight", sphere(0.06, 8, 6), "glow.warm", { p: [0, 0.5, 0] });
      const pl = new PointLight(16752704, 6, 9, 2);
      pl.castShadow = false;
      lamp.add(pl);
      const yM = 3.7;
      const yTop = yM + (20.6 - yM) * ek;
      const prof = [[3.7, 1.3], [5.5, 2.45], [7.5, 3.75], [9.5, 5], [11.5, 6.15], [13.2, 6.9], [14.4, 7.15], [15.6, 7.05], [17.2, 6.3], [18.6, 4.95], [19.6, 3.3], [20.25, 1.7], [20.6, 0.9]].map(([y, r], i) => [yM + (y - yM) * ek, i === 0 ? r : Math.max(1.3, r * ek)]);
      const rOf = (y) => crSpline(prof, y);
      const N = 16;
      const looks = [c.m("gore1"), c.m("gore2"), c.m("gore3")];
      const bulge = (u, y) => 1 + 0.03 * Math.sin(Math.PI * u) * Math.sin(Math.PI * clamp01((y - yM) / (yTop - yM - 0.6)));
      const glowR = b.part("glow");
      glowR.add(lathe([[1.33, 0], [1.33, 0.36]], 32, 50), M(16752704, "glow", true), { p: [0, 3.38, 0] });
      glowR.add(torus(1.3, 0.05, 6, 40).rotateX(Math.PI / 2), "glow.hot", { p: [0, 3.4, 0] });
      glowR.add(lathe(ek < 1 ? [[0.2, 0], [0.95, 0.2], [1.15, 0.6], [1.2, 1]] : [[0.2, 0], [1.1, 0.25], [1.7, 1.1], [1.95, 2]], 24, 50), M(16752704, "glow"), { p: [0, 3.9, 0] });
      for (let g = 0; g < N; g++) {
        const a0 = g / N * TAU;
        const a1 = (g + 1) / N * TAU;
        const look = looks[[0, 2, 1, 2][g % 4]];
        for (const [k, inward] of [[1, false], [0.95, true]]) {
          const geo = surface(4, 44, (u, v) => {
            const y = lerp(yM, yTop, v);
            const a = lerp(a0, a1, u);
            const r = rOf(y) * bulge(u, y) * k;
            return [Math.cos(a) * r, y, Math.sin(a) * r];
          }, { flip: !inward });
          b.add(geo, look);
        }
      }
      const tapeCol = M(c.slot("gore1")).color.clone().multiplyScalar(0.6).getHex();
      const tape = M(tapeCol, "cloth");
      for (let g = 0; g < N; g++) {
        const a = g / N * TAU;
        b.add(surface(1, 40, (u, v) => {
          const y = lerp(yM + 0.05, yTop - 0.15, v);
          const r = rOf(y) + 0.025;
          const aa = a + (u - 0.5) * 0.06 / Math.max(0.3, r);
          return [Math.cos(aa) * r, y, Math.sin(aa) * r];
        }, { flip: true }), tape);
      }
      const rCrown = rOf(yTop) + 0.05;
      b.add(lathe([[rCrown, 0], [rCrown * 0.74, 0.12], [0, 0.18]], 32, 50), "fabric.light", { p: [0, yTop - 0.02, 0] });
      b.add(torus(0.6, 0.04, 6, 32).rotateX(Math.PI / 2), c.m("cord"), { p: [0, yTop + 0.075, 0] });
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * TAU;
        b.add(rod([Math.cos(a) * 0.6, yTop + 0.08, Math.sin(a) * 0.6], [0, yTop + 0.16, 0], 0.015, 0.015, 4), c.m("cord"));
      }
      b.add(lathe([[1.25, 0], [1.31, 0.32]], 32, 50), doubleSided("fabric.dark"), { p: [0, 3.4, 0] });
      b.add(torus(1.26, 0.03, 6, 40).rotateX(Math.PI / 2), metal, { p: [0, 3.4, 0] });
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * TAU + Math.PI / 8;
        const top = [Math.cos(a) * 1.26, 3.4, Math.sin(a) * 1.26];
        const p = corners[Math.floor(i / 2)];
        b.add(rod([p[0] * 0.45, fy, p[2] * 0.45], top, 0.024, 0.024, 6), "metal.dark");
      }
      const cord = c.m("cord");
      b.add(rod([0, yTop, 0], [0.05, 4, 0.05], 0.015, 0.015, 5), cord);
      b.add(sweep([[0.05, 4, 0.05], [0.4, 2.6, 0.35], [0.55, 1.3, 0.38]], 0.018, { seg: 12, radial: 6 }), cord);
      b.add(rbox(0.04, 0.12, 0.04, 0.015), "paint.white", { p: [0.55, 1.25, 0.38] });
      b.mark("ventCord", [0.55, 1.22, 0.38]);
      b.mark("top", [0, yTop + 0.16, 0]);
    }
  },
  parachute: {
    desc: "Ram-air parachute, 7 m span: 9-cell arched canopy (alternating colours, open cell mouths with dark insides, ribs), 4 cascaded light-grey line groups per side to two risers, a slider, a sport harness with a bright container, leg straps and chest strap, and 12 cm brake toggles (parts toggleL / toggleR); states brakeL / brakeR pull the toggles 0.6 m down and deflect the rear 30 % of that half of the canopy 0.5-0.75 m (morph); harness point at y ~ 0.45",
    category: "vehicles",
    tags: ["parachute", "skydive", "canopy", "paraglider", "jump", "landing", "flying"],
    slots: { cell1: "fabric.primary", cell2: "fabric.light", accent: "fabric.accent", lines: "plastic.grey", riser: "fabric.dark", toggle: "paint.accent", container: "fabric.accent" },
    anchors: ["toggleL", "toggleR", "harness", "canopy"],
    budget: "large",
    states: {
      brakeL: { desc: "left (+X) toggle pull 0..1: toggle down 0.6 m, left trailing edge deflects down", default: 0, range: [0, 1], apply: (obj, v) => {
        slidePart(obj, "toggleL", "y", -0.6 * Number(v));
        stretchPart(obj, "brakeLineL", Number(v));
        morphParts(obj, ["canopyL0", "canopyL1", "ribsL"], Number(v));
      } },
      brakeR: { desc: "right (-X) toggle pull 0..1", default: 0, range: [0, 1], apply: (obj, v) => {
        slidePart(obj, "toggleR", "y", -0.6 * Number(v));
        stretchPart(obj, "brakeLineR", Number(v));
        morphParts(obj, ["canopyR0", "canopyR1", "ribsR"], Number(v));
      } }
    },
    gallery: { braking: { state: { brakeL: 1, brakeR: 1 } } },
    build(c) {
      const b = c.b;
      const span = 7;
      const chord = 2.6;
      const yTop = 6.4;
      const Ra = 5.2;
      const phiMax = span / 2 / Ra;
      const th = (v) => 0.85 * Math.sqrt(v) * (1 - v) + 0.02;
      const cp = (u, v, w) => {
        const phi = u * phiMax;
        const rr = Ra + w * th(v);
        const camber = 0.08 * Math.sin(Math.PI * v);
        return [Math.sin(phi) * rr, yTop - Ra + Math.cos(phi) * rr + camber - 0.12 * v, chord / 2 - v * chord];
      };
      const flare = (x, y, z) => {
        const v = clamp01((chord / 2 - z) / chord);
        const u = Math.min(1, Math.abs(Math.atan2(x, y - (yTop - Ra)) / phiMax));
        const k = clamp01((v - 0.7) / 0.3);
        return -Math.pow(k, 1.4) * (0.5 + 0.25 * u);
      };
      const looks = [doubleSided(c.slot("cell1")), doubleSided(c.slot("cell2"))];
      const accent = doubleSided(c.slot("accent"));
      const cells = 9;
      const bounds = Array.from({ length: cells + 1 }, (_, k) => -1 + 2 * k / cells);
      const vm = 0.045;
      for (const side of [1, -1]) {
        const tag = side === 1 ? "L" : "R";
        const geos = [[], []];
        const ribs = [];
        for (let k = 0; k < cells; k++) {
          let u0 = bounds[k];
          let u1 = bounds[k + 1];
          if (side === 1) u0 = Math.max(0, u0);
          else u1 = Math.min(0, u1);
          if (u1 <= u0) continue;
          const list = geos[k % 2];
          list.push(surface(3, 16, (sx, t) => cp(lerp(u0, u1, sx), t * t, 0.7)));
          list.push(surface(3, 12, (sx, t) => cp(lerp(u0, u1, sx), lerp(0.1, 1, t), -0.3), { flip: true }));
          const uc0 = bounds[k];
          const uc1 = bounds[k + 1];
          const mine = side === 1 ? k >= (cells - 1) / 2 : k < (cells - 1) / 2;
          if (mine) {
            list.push(surface(20, 2, (sx, t) => {
              const a = sx * TAU;
              const ca = Math.cos(a);
              const sa = Math.sin(a);
              const m = Math.max(Math.abs(ca), Math.abs(sa));
              const X = lerp(0.62 * ca, ca / m, t);
              const Y = lerp(0.5 * sa, sa / m, t);
              return cp(lerp(uc0, uc1, (X + 1) / 2), vm, lerp(-0.3, 0.7, (Y + 1) / 2));
            }, { closedU: true }));
          }
        }
        for (let k = 0; k <= cells; k++) {
          const u = bounds[k];
          if (side === 1 && u < 0 || side === -1 && u > 0) continue;
          ribs.push(surface(1, 12, (sx, t) => cp(u, lerp(k === 0 || k === cells ? 0 : 0.1, 1, t), lerp(-0.3, 0.7, sx)), { flip: side === 1 }));
        }
        const withFlare = (g) => {
          const pos = g.getAttribute("position");
          const tgt = pos.clone();
          for (let i = 0; i < tgt.count; i++) tgt.setY(i, pos.getY(i) + flare(pos.getX(i), pos.getY(i), pos.getZ(i)));
          g.morphAttributes.position = [tgt];
          return g;
        };
        geos.forEach((list, ci) => {
          const m = b.mesh(`canopy${tag}${ci}`, withFlare(merge(list, false)), looks[ci]);
          m.updateMorphTargets();
        });
        b.mesh(`ribs${tag}`, withFlare(merge(ribs, false)), accent).updateMorphTargets();
      }
      const inside = M(3811882, "cloth", true);
      for (let k = 0; k < cells; k++) b.add(surface(3, 2, (sx, t) => cp(lerp(bounds[k], bounds[k + 1], sx), 0.24, lerp(-0.28, 0.68, t))), inside);
      const lines = c.m("lines");
      const riserTop = (s) => [s * 0.24, 0.96, 0.02];
      const groups = [[1 / 9], [3 / 9], [5 / 9], [7 / 9]];
      for (const s of [1, -1]) {
        groups.forEach((g, gi) => {
          const att = [];
          for (const u of g) for (const v of [0.12, 0.42, 0.72]) att.push(cp(s * u, v, -0.3));
          const cx = att.reduce((a, p) => a + p[0], 0) / att.length;
          const cyy = att.reduce((a, p) => a + p[1], 0) / att.length;
          const cz = att.reduce((a, p) => a + p[2], 0) / att.length;
          const rt = riserTop(s);
          const cas = [lerp(cx, rt[0], 0.32), lerp(cyy, rt[1], 0.32), lerp(cz, rt[2], 0.32) - 0.05 * gi];
          for (const p of att) b.add(rod(p, cas, 5e-3, 5e-3, 5), lines);
          b.add(rod(cas, rt, 8e-3, 8e-3, 6), lines);
        });
      }
      for (const s of [1, -1]) {
        b.add(rbox(0.05, 0.56, 0.014, 5e-3), c.m("riser"), { p: [s * 0.23, 0.68, 0.02], r: [0, 0, s * -0.05] });
        b.add(torus(0.028, 7e-3, 6, 12), "metal.chrome", { p: [s * 0.24, 0.97, 0.02] });
      }
      const sy = 1.04;
      b.add(rbox(0.5, 0.01, 0.16, 4e-3), accent, { p: [0, sy, 0.02] });
      for (const s2 of [1, -1]) {
        b.add(torus(0.026, 7e-3, 6, 12).rotateX(Math.PI / 2), "metal.chrome", { p: [s2 * 0.243, sy + 6e-3, 0.02] });
        b.add(rbox(0.06, 0.08, 0.01, 4e-3), accent, { p: [s2 * 0.2, sy - 0.04, 0.1] });
      }
      const hz = c.m("riser");
      const cont = c.m("container");
      b.add(rbox(0.42, 0.56, 0.2, 0.06), cont, { p: [0, 0.6, -0.14] });
      b.add(rbox(0.34, 0.08, 0.205, 0.025), hz, { p: [0, 0.83, -0.14] });
      b.add(rbox(0.3, 0.2, 0.02, 0.02), hz, { p: [0, 0.52, -0.25] });
      b.add(cyl(0.035, 0.04, 12).rotateX(-Math.PI / 2), "paint.primary", { p: [0.16, 0.42, -0.26] });
      for (const s of [1, -1]) {
        b.add(sweep([[s * 0.13, 0.8, -0.06], [s * 0.2, 0.86, 0.04], [s * 0.17, 0.62, 0.1], [s * 0.15, 0.36, 0.08]], () => [0.024, 8e-3], { seg: 14, radial: 6, up: [0, 0, 1] }), hz);
        b.add(torus(0.11, 0.026, 6, 16).rotateX(Math.PI / 2), cont, { p: [s * 0.11, 0.3, 0], r: [0, 0, s * 0.25] });
        b.add(rbox(0.06, 0.03, 0.04, 0.01), "metal.chrome", { p: [s * 0.2, 0.36, 0.06] });
        b.add(rod([s * 0.23, 0.42, 0.02], [s * 0.17, 0.62, 0.09], 0.012, 0.012, 6), hz);
      }
      b.add(rbox(0.34, 0.035, 0.02, 8e-3), hz, { p: [0, 0.66, 0.11] });
      b.add(rbox(0.07, 0.05, 0.03, 0.01), "metal.chrome", { p: [0, 0.66, 0.12] });
      b.mark("harness", [0, 0.45, 0.02]);
      b.mark("canopy", [0, yTop, 0]);
      for (const s of [1, -1]) {
        const cas = [s * 0.9, 3.2, -0.6];
        for (const u of [0.55, 0.75, 0.95]) b.add(rod(cp(s * u, 1, 0), cas, 5e-3, 5e-3, 5), lines);
        const tg = [s * 0.27, 0.6, -0.04];
        const dir = [tg[0] - cas[0], tg[1] + 0.06 - cas[1], tg[2] - cas[2]];
        const len = Math.hypot(...dir);
        const bl = b.part(s > 0 ? "brakeLineL" : "brakeLineR", { p: cas, r: aim(dir) });
        bl.add(rod([0, 0, 0], [0, 0, len], 5e-3, 5e-3, 4), lines);
        bl.mark("len", [0, 0, len]);
        const tog = b.part(s > 0 ? "toggleL" : "toggleR", { p: tg });
        tog.add(rbox(0.036, 0.12, 0.036, 0.012), c.m("toggle"), { p: [0, 0, 0] });
        tog.add(torus(0.045, 0.011, 6, 16), c.m("toggle"), { p: [0, -0.1, 0] });
      }
    }
  }
};
export {
  lib36a
};
