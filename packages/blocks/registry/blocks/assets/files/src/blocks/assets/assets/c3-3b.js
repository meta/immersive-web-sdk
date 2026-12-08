/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Shape } from "@iwsdk/core";
import { aim, gripRot } from "../builder.js";
import { box, heartShape, lathe, paint, rbox, rod, starShape } from "../core.js";
import { arc, blob, catenary, cbox, cyl, deform, ellipsoid, extrude, grain, rboxN, roundShape, sphere, surface, sweep, torus } from "../geo.js";
import { doubleSided, M, tint } from "../look.js";
import { cloth } from "../parts/cloth.js";
import { labelPlate } from "../parts/controls.js";
import { vessel } from "../parts/vessel.js";
const PI = Math.PI;
const faceZ = (g) => g.rotateX(PI / 2);
const faceX = (g) => g.rotateZ(-PI / 2);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;
function tab(pts, x) {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    if (x <= pts[i][0]) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
    }
  }
  return pts[pts.length - 1][1];
}
const spow = (x, p) => Math.sign(x) * Math.pow(Math.abs(x), p);
function bx(b, w, h, d, look, p, r = 5e-3, rot) {
  b.add(rbox(w, h, d, r), look, { p, r: rot });
}
function shell(outer, t, seg = 24, deg = 50) {
  const n = outer.length;
  const inner = outer.map((p, i) => {
    const a = outer[Math.max(0, i - 1)];
    const c = outer[Math.min(n - 1, i + 1)];
    let dr = c[0] - a[0];
    let dy = c[1] - a[1];
    const l = Math.hypot(dr, dy) || 1;
    dr /= l;
    dy /= l;
    return [Math.max(0, p[0] - t * dy), p[1] + t * dr];
  });
  inner[n - 1][0] = 0;
  return lathe([...outer, ...inner.reverse(), outer[0]], seg, deg);
}
const flatSec = (a) => [spow(Math.cos(a), 0.35), spow(Math.sin(a), 0.35)];
const solid = (g, hex) => paint(g, () => hex);
function gemGeo(r) {
  const g = lathe([[0, -r * 0.95], [r, 0], [r * 0.98, r * 0.1], [r * 0.62, r * 0.42], [0, r * 0.42]], 8, 0);
  const f = g.index ? g.toNonIndexed() : g;
  f.computeVertexNormals();
  return f;
}
function setLit(obj, v) {
  const on = obj.getObjectByName("lightOn");
  const off = obj.getObjectByName("lightOff");
  if (on) on.visible = !!v;
  if (off) off.visible = !v;
}
function buildSneaker(b, kind, L) {
  const len = 0.29;
  const high = kind === "highTop";
  const skate = kind === "skate";
  const z = (t) => -len / 2 + len * t;
  const hw = (t) => {
    const w = tab([[0, 0.034], [0.2, 0.036], [0.42, 0.034], [0.66, 0.047], [0.82, 0.046], [1, 0.034]], t) * (skate ? 1.06 : 1);
    let e = 1;
    if (t < 0.11) e = Math.sqrt(clamp(1 - ((0.11 - t) / 0.11) ** 2));
    if (t > 0.8) e = skate ? Math.pow(clamp(1 - ((t - 0.8) / 0.2) ** 4), 0.25) : Math.sqrt(clamp(1 - ((t - 0.8) / 0.2) ** 2));
    return w * Math.max(e, 1e-3);
  };
  const lift = (t) => 0.016 * clamp((t - 0.76) / 0.24) ** 2 * (skate ? 0.5 : 1) + 4e-3 * clamp((0.1 - t) / 0.1) ** 2;
  const soleH = (t) => kind === "runner" ? lerp(0.036, 0.019, t) : skate ? 0.039 : 0.03;
  const soleTop = (t) => lift(t) + soleH(t);
  const ss = (s) => 0.5 - 0.5 * Math.cos(PI * s);
  const soleFn = (u, v) => {
    const t = ss(v);
    const a = u * PI * 2;
    const x = spow(Math.cos(a), skate ? 0.14 : 0.35) * hw(t) * (skate ? 1.05 : 1.07);
    const h = soleH(t);
    const y = lift(t) + h / 2 + spow(Math.sin(a), skate ? 0.18 : 0.4) * (h / 2);
    return [x, y, z(t)];
  };
  const NU = 14;
  const NV = 15;
  const outsoleRow = (i) => Math.sin((i + 0.5) / NU * PI * 2) < -0.72;
  b.add(surface(NU, NV, soleFn, { closedU: true, keep: (i) => !outsoleRow(i) }), L.sole);
  b.add(tint(surface(NU, NV, soleFn, { closedU: true, keep: (i) => outsoleRow(i) }), (_x, _y, zz) => Math.sin(zz * 160) > 0.4 ? 0.8 : 1), L.out);
  const Hrun = [[0, 0.064], [0.12, 0.07], [0.3, 0.066], [0.44, 0.072], [0.6, 0.058], [0.78, 0.042], [0.9, 0.032], [1, 0.012]];
  const Hhigh = [[0, 0.13], [0.1, 0.136], [0.3, 0.135], [0.42, 0.125], [0.52, 0.085], [0.64, 0.06], [0.8, 0.042], [0.9, 0.032], [1, 0.012]];
  const Hsk = [[0, 0.062], [0.12, 0.068], [0.3, 0.064], [0.44, 0.07], [0.6, 0.055], [0.78, 0.04], [0.9, 0.03], [1, 0.012]];
  const H = (t) => tab(high ? Hhigh : skate ? Hsk : Hrun, t) * (t > 0.86 ? Math.sqrt(clamp(1 - ((t - 0.86) / 0.14) ** 2)) * 0.7 + 0.3 : 1);
  const tc = high ? 0.23 : 0.22;
  const rt = high ? 0.18 : 0.17;
  const rv = 0.27;
  const dOpen = (t, v) => Math.hypot((t - tc) / rt, (v - 0.5) / rv);
  const base = (t) => soleTop(t) - 4e-3;
  const rawUpper = (t, v) => {
    const phi = PI * v;
    const w = hw(t) * 0.985;
    return [w * spow(Math.cos(phi), 0.75), base(t) + H(t) * Math.pow(Math.sin(phi), 0.7), z(t)];
  };
  const upperAt = (t, u, off = 0) => {
    const p = [...rawUpper(t, u)];
    const d = dOpen(t, u);
    if (d < 1) {
      const k = smooth(0.62, 1, d);
      const floor = soleTop(t) + 8e-3;
      p[1] = lerp(floor, p[1], k * k);
      p[0] *= lerp(0.82, 1, k);
    }
    if (off) {
      const e = 4e-3;
      const pa = rawUpper(clamp(t + e), u);
      const pb = rawUpper(clamp(t - e), u);
      const pc = rawUpper(t, clamp(u + e));
      const pd = rawUpper(t, clamp(u - e));
      const tx = [pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2]];
      const vx = [pc[0] - pd[0], pc[1] - pd[1], pc[2] - pd[2]];
      let nx = tx[1] * vx[2] - tx[2] * vx[1];
      let ny = tx[2] * vx[0] - tx[0] * vx[2];
      let nz = tx[0] * vx[1] - tx[1] * vx[0];
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l;
      ny /= l;
      nz /= l;
      if (nx * p[0] + ny * (p[1] - base(t) - H(t) * 0.3) < 0) {
        nx = -nx;
        ny = -ny;
        nz = -nz;
      }
      p[0] += nx * off;
      p[1] += ny * off;
      p[2] += nz * off;
    }
    return p;
  };
  const UN = 12;
  const VN = 18;
  const inOpen = (i, j) => dOpen(ss((j + 0.5) / VN), (i + 0.5) / UN) < 0.86;
  b.add(surface(UN, VN, (u, v) => upperAt(ss(v), u), { keep: (i, j) => !inOpen(i, j) }), L.body);
  b.add(surface(UN, VN, (u, v) => upperAt(ss(v), u), { keep: (i, j) => inOpen(i, j) }), L.lining);
  const at = (t, v, off = 0) => upperAt(t, v, off);
  const ring = [];
  for (let k = 0; k < 20; k++) {
    const s = k / 20 * PI * 2;
    ring.push(at(tc + rt * 0.92 * Math.cos(s), 0.5 + rv * 0.92 * Math.sin(s), 2e-3));
  }
  b.add(sweep(ring, skate ? 0.012 : 75e-4, { closed: true, seg: 20, radial: skate ? 7 : 6 }), L.body);
  const collarFront = at(tc + rt * 0.92, 0.5, 0);
  const tongue = [at(0.52, 0.5, 3e-3), at(0.43, 0.5, 8e-3), [0, collarFront[1] + (high ? 6e-3 : 0.011), collarFront[2] + 6e-3]];
  b.add(sweep(tongue, (t) => [3e-3 + 2e-3 * t, 0.022 - 2e-3 * t], { seg: 8, radial: 8, section: flatSec, up: [1, 0, 0], caps: "round" }), L.body);
  b.add(rbox(0.018, 0.012, 3e-3, 12e-4), L.accent, { p: [tongue[2][0], tongue[2][1] - 7e-3, tongue[2][2] + 4e-3], r: [0.35, 0, 0] });
  const rows = high ? [0.385, 0.43, 0.48, 0.53, 0.58, 0.63] : [0.43, 0.48, 0.53, 0.58, 0.63];
  const vL = 0.36;
  const vR = 0.64;
  const eye = faceZ(cyl(34e-4, 12e-4, 6));
  for (const t of rows) {
    for (const v of [vL, vR]) {
      const p = at(t, v, 12e-4);
      const n = at(t, v, 0.01);
      b.add(eye.clone(), "metal.chrome", { p, r: aim([n[0] - p[0], n[1] - p[1], n[2] - p[2]]) });
    }
  }
  eye.dispose();
  const laceSeg = (a, c) => {
    const m = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2 + 3e-3, (a[2] + c[2]) / 2];
    b.add(sweep([a, m, c], 21e-4, { seg: 4, radial: 3, caps: false }), L.laces);
  };
  for (let k = 0; k < rows.length; k++) {
    const t = rows[k];
    if (k === 0) laceSeg(at(t, vL, 4e-3), at(t, vR, 4e-3));
    if (k < rows.length - 1) {
      laceSeg(at(t, vL, 4e-3), at(rows[k + 1], vR, 6e-3));
      laceSeg(at(t, vR, 4e-3), at(rows[k + 1], vL, 6e-3));
    }
  }
  const knot = at(rows[0] - 0.012, 0.5, 8e-3);
  for (const s of [-1, 1]) {
    b.add(torus(0.011, 2e-3, 3, 10).scale(1, 0.55, 1), L.laces, { p: [knot[0] + s * 0.012, knot[1] + 2e-3, knot[2] - 4e-3], r: [-1.2, s * 0.5, 0] });
    b.add(sweep([knot, [knot[0] + s * 0.012, knot[1] - 6e-3, knot[2] - 6e-3], [knot[0] + s * 0.03, knot[1] - 0.03, knot[2] - 4e-3]], 2e-3, { seg: 5, radial: 4 }), L.laces);
  }
  b.add(sphere(45e-4, 8, 6), L.laces, { p: knot });
  for (const side of [-1, 1]) {
    const vs = (v) => side > 0 ? v : 1 - v;
    if (kind === "runner") {
      const pts = [at(0.12, vs(0.24), 16e-4), at(0.32, vs(0.17), 16e-4), at(0.52, vs(0.13), 16e-4), at(0.7, vs(0.2), 16e-4)];
      b.add(sweep(pts, (t) => [14e-4, 3e-3 + 8e-3 * Math.sin(PI * Math.pow(t, 0.7))], { seg: 12, radial: 6, section: flatSec, up: [side, 0, 0] }), L.accent);
    } else if (skate) {
      const pts = [at(0.14, vs(0.2), 16e-4), at(0.3, vs(0.3), 16e-4), at(0.45, vs(0.18), 16e-4), at(0.62, vs(0.24), 16e-4)];
      b.add(sweep(pts, () => [14e-4, 55e-4], { seg: 12, radial: 6, section: flatSec, up: [side, 0, 0] }), L.accent);
    } else {
      const p = at(0.2, vs(0.28), 15e-4);
      const n = at(0.2, vs(0.28), 0.01);
      const dir = [n[0] - p[0], n[1] - p[1], n[2] - p[2]];
      b.add(faceZ(cyl(0.019, 16e-4, 18)), L.accent, { p, r: aim(dir) });
      b.add(faceZ(cyl(0.011, 18e-4, 14)), L.body, { p: [p[0] + dir[0] * 0.12, p[1] + dir[1] * 0.12, p[2] + dir[2] * 0.12], r: aim(dir) });
    }
  }
  if (kind === "runner") {
    const mgEdge = (t) => 0.2 + 0.3 * smooth(0.72, 0.95, t);
    for (const side of [0, 1]) {
      b.add(
        surface(4, 9, (sx, v) => {
          const t = Math.min(lerp(0.6, 1, v), 0.995);
          const u = sx * mgEdge(t);
          return at(t, side ? 1 - u : u, 12e-4);
        }, { flip: side === 1 }),
        L.accent
      );
    }
    const seam = [];
    for (let k = 0; k <= 8; k++) {
      const t = lerp(0.61, 0.95, k / 8);
      seam.push(at(t, Math.min(0.5, mgEdge(t) + 0.012), 22e-4));
    }
    const seamR = seam.map((p) => [-p[0], p[1], p[2]]).reverse();
    b.add(sweep([...seam, ...seamR.slice(1)], 12e-4, { seg: 30, radial: 3 }), L.laces);
  } else {
    b.add(surface(14, 5, (u, v) => at(Math.min(0.84 + 0.16 * v, 0.995), u, 13e-4), { keep: (i) => i <= 3 || i >= 10 }), L.sole);
  }
  const heelH = H(0.02);
  b.add(cbox(0.024, heelH * 0.55, 6e-3, 2e-3), L.accent, { p: [0, base(0.01) + heelH * 0.42, z(0) - 5e-4], r: [0.08, 0, 0] });
  b.add(rbox(0.022, 0.026, 4e-3, 18e-4), L.accent, { p: [0, base(0) + heelH - 5e-3, z(0) + 12e-4], r: [0.1, 0, 0] });
  return [0, soleTop(tc) + 0.01, z(tc)];
}
const HATS = ["fedora", "cap", "beanie", "topHat", "sunHat", "cowboy"];
const HAT_BODY = { fedora: 7233100, cap: "fabric.dark", beanie: "fabric.primary", topHat: 2302759, sunHat: "straw", cowboy: 10777928 };
const HAT_BAND = { fedora: "fabric.dark", cap: "fabric.primary", beanie: "fabric.light", topHat: "fabric.velvet", sunHat: "fabric.primary", cowboy: "leather" };
const HAT_FIT = { fedora: 0.085, cap: 0.068, beanie: 0.09, topHat: 0.085, sunHat: 0.075, cowboy: 0.085 };
const HAT_TOP = { fedora: 0.115, cap: 0.092, beanie: 0.22, topHat: 0.165, sunHat: 0.105, cowboy: 0.12 };
const HAT_RAD = { fedora: 0.15, cap: 0.11, beanie: 0.1, topHat: 0.13, sunHat: 0.21, cowboy: 0.18 };
function brimGeo(R, t, zs, lift, look, b) {
  const r0 = 0.084;
  const pt = (u, v, dy) => {
    const a = u * PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const r = lerp(r0, R, v);
    return [r * ca, dy + lift(ca, sa, v), r * sa * zs];
  };
  b.add(surface(40, 4, (u, v) => pt(u, v, t / 2), { closedU: true }), look);
  b.add(surface(40, 4, (u, v) => pt(u, v, -t / 2), { closedU: true, flip: true }), look);
  const rim = [];
  const hem = [];
  for (let k = 0; k < 40; k++) {
    rim.push(pt(k / 40, 1, 0));
    hem.push(pt(k / 40, 0, 0));
  }
  b.add(sweep(rim, t * 0.6, { closed: true, seg: 48, radial: 5 }), look);
  b.add(sweep(hem, t * 0.6, { closed: true, seg: 32, radial: 4 }), look);
}
function buildHat(b, kind, body, band, lining = "fabric.light") {
  const sz = 1.15;
  const dentCrown = (g, hTop, dent, pinch, from = 0.6) => deform(g, (v) => {
    const k = smooth(hTop * 0.6, hTop, v.y);
    v.y -= dent * k * Math.exp(-((v.x / 0.03) ** 2));
    const front = Math.max(0, v.z / 0.1);
    v.x *= 1 - pinch * front * smooth(hTop * from, hTop, v.y);
  }, true);
  const inner = (h, r = 0.081) => b.add(lathe([[0, h + 2e-3], [r * 0.6, h], [r * 0.95, h * 0.7], [r, 1e-3]], 20, 50).scale(1, 1, sz), lining);
  const bandRing = (r0, r1, y0, h) => b.add(lathe([[r0 + 25e-4, y0], [r1 + 25e-4, y0 + h]], 32, 0).scale(1, 1, sz), band);
  if (kind === "fedora" || kind === "cowboy") {
    const cow = kind === "cowboy";
    const hT = cow ? 0.13 : 0.12;
    const crown2 = shell([[0.088, 0], [0.088, 0.03], [0.085, 0.08], [0.078, hT - 8e-3], [0.05, hT], [0, hT - 6e-3]], 4e-3, 32);
    crown2.scale(1, 1, sz);
    b.add(dentCrown(crown2, hT, cow ? 0.022 : 0.016, cow ? 0.42 : 0.2, cow ? 0.3 : 0.6), body);
    if (cow) {
      brimGeo(0.19, 6e-3, 1.06, (ca, _sa, k) => k * k * (0.06 * ca ** 4 - 0.018 * (1 - ca * ca)) + 0.012 * Math.pow(k, 4) * ca * ca, body, b);
    } else {
      brimGeo(0.155, 6e-3, 1.06, (ca, sa, k) => k * k * (0.014 * ca * ca - 0.012 * Math.max(0, sa) ** 2 + 6e-3 * Math.max(0, -sa) ** 2), body, b);
    }
    bandRing(0.0875, 0.0868, 4e-3, cow ? 0.018 : 0.026);
    if (cow) {
      const bz = 0.0875 * sz + 35e-4;
      for (const sx of [-1, 1]) b.add(rbox(3e-3, 0.022, 25e-4, 1e-3), "metal.brass", { p: [sx * 95e-4, 0.013, bz] });
      for (const sy of [-1, 1]) b.add(rbox(0.022, 3e-3, 25e-4, 1e-3), "metal.brass", { p: [0, 0.013 + sy * 95e-4, bz] });
      b.add(rbox(0.012, 22e-4, 2e-3, 8e-4), "metal.brass", { p: [3e-3, 0.013, bz + 15e-4] });
      b.add(rbox(6e-3, 0.02, 2e-3, 8e-4), band, { p: [-0.016, 0.013, bz - 8e-4] });
    } else {
      b.add(rbox(0.012, 0.022, 6e-3, 2e-3), band, { p: [0.072, 0.016, 0.06], r: [0, 0.9, 0] });
    }
    inner(0.084);
    return;
  }
  if (kind === "topHat") {
    const crown2 = shell([[0.086, 0], [0.084, 0.06], [0.086, 0.13], [0.09, 0.158], [0.088, 0.162], [0.06, 0.1645], [0.03, 0.1652], [0, 0.1655]], 4e-3, 32);
    b.add(tint(crown2.scale(1, 1, sz), (x, y, zz) => y > 0.16 ? 0.86 + 0.14 * Math.cos(Math.hypot(x, zz / sz) * 120) : 1), body);
    brimGeo(0.14, 6e-3, 1.08, (ca, _sa, k) => k * k * (0.03 * ca * ca - 4e-3 * (1 - ca * ca)), body, b);
    bandRing(0.0862, 0.0848, 4e-3, 0.032);
    inner(0.15);
    return;
  }
  if (kind === "sunHat") {
    const crown2 = shell([[0.088, 0], [0.088, 0.03], [0.083, 0.075], [0.06, 0.098], [0, 0.104]], 4e-3, 28);
    b.add(tint(crown2.scale(1, 1, sz), (x, y, zz) => Math.sin(y * 260 + Math.atan2(zz, x) * 2) > 0.6 ? 0.88 : 1), body);
    const sb = b.at({});
    brimGeo(0.23, 5e-3, 1, (ca, sa, k) => -0.035 * k * k + 0.012 * k * Math.sin(Math.atan2(sa, ca) * 5), body, sb);
    bandRing(0.0882, 0.0875, 4e-3, 0.026);
    for (const s of [-1, 1]) b.add(sweep([[0.026 * s, 0.016, -0.1], [0.05 * s, 2e-3, -0.14], [0.07 * s, -0.04, -0.2], [0.085 * s, -0.085, -0.225]], (t) => [15e-4, 0.016 - 4e-3 * t], { seg: 12, radial: 8, section: flatSec, up: [0, 0, 1], caps: true }), band);
    b.add(sphere(0.012, 10, 8).scale(1.4, 1, 0.7), band, { p: [0, 0.016, -0.101] });
    inner(0.095);
    return;
  }
  if (kind === "cap") {
    const zs = 1.12;
    const prof = [[0.088, 0], [0.09, 0.024], [0.084, 0.054], [0.06, 0.079], [0.028, 0.088], [0, 0.09]];
    const crown2 = shell(prof, 3e-3, 36);
    crown2.scale(1, 1, zs);
    b.add(crown2, body);
    for (let k = 0; k < 6; k++) {
      const a = k / 6 * PI * 2 + PI / 6;
      const pts = prof.slice(0, 5).map(([r, y]) => [Math.cos(a) * (r + 12e-4), y + (y > 0.08 ? 6e-4 : 0), Math.sin(a) * (r + 12e-4) * zs]);
      b.add(sweep(pts, 13e-4, { seg: 10, radial: 4, caps: true }), band);
    }
    b.add(sphere(9e-3, 12, 8).scale(1, 0.55, 1), band, { p: [0, 0.089, 0] });
    const a0 = 1.05;
    const billPt = (u, v, dy) => {
      const a = (u - 0.5) * 2 * a0;
      const rc = 0.088 - 5e-3;
      const ro = 0.088 + 0.075 * Math.pow(Math.cos(a / a0 * (PI / 2)), 0.45);
      const r = lerp(rc, ro, v);
      const x = r * Math.sin(a);
      const zz = r * Math.cos(a) * zs;
      const fwd = Math.max(0, zz - 0.088 * zs);
      return [x, 4e-3 + dy - 1.1 * x * x * smooth(0, 0.03, fwd + 0.01) - 0.1 * fwd, zz];
    };
    b.add(surface(20, 5, (u, v) => billPt(u, v, 2e-3), { flip: true }), band);
    b.add(surface(20, 5, (u, v) => billPt(u, v, -2e-3)), band);
    const edge = [];
    for (let k = 0; k <= 20; k++) edge.push(billPt(k / 20, 1, 0));
    b.add(sweep(edge, 22e-4, { seg: 40, radial: 6, caps: "round" }), band);
    b.add(rbox(0.03, 0.012, 6e-3, 2e-3), "plastic.dark", { p: [0, 0.018, -0.097], r: [0.2, 0, 0] });
    inner(0.074);
    return;
  }
  const dome = [[0.087, 0.03], [0.09, 0.07]];
  for (let k = 1; k <= 8; k++) {
    const a = k / 8 * (PI / 2);
    dome.push([0.09 * Math.pow(Math.cos(a), 0.6), 0.07 + 0.095 * Math.sin(a)]);
  }
  dome[dome.length - 1][0] = 0;
  const crown = shell(dome, 4e-3, 28);
  b.add(tint(crown.scale(1, 1, 1.1), (x, _y, zz) => Math.sin(Math.atan2(zz, x) * 44) > 0 ? 0.88 : 1), body);
  const cuffP = [[0.084, 0], [0.093, 2e-3], [0.095, 0.02], [0.095, 0.038], [0.088, 0.042], [0.084, 0.04], [0.0832, 0.02], [0.084, 0]];
  b.add(
    surface(88, cuffP.length - 1, (u, v) => {
      const a = u * PI * 2;
      const i = Math.round(v * (cuffP.length - 1));
      const [r, y] = cuffP[i];
      const rib = i >= 1 && i <= 3 ? 1 - 0.035 * Math.max(0, Math.cos(a * 44)) ** 2 : 1;
      return [Math.cos(a) * r * rib, y, Math.sin(a) * r * rib * 1.1];
    }, { closedU: true, flip: true }),
    body
  );
  b.add(blob(0.034, { seed: 4, amp: 0.12, detail: 2, freq: 3, smoothDeg: 85 }), band, { p: [0, 0.188, 0] });
  b.add(rbox(0.04, 0.016, 14e-4, 6e-4), band, { p: [0, 0.02, 0.095 * 1.1 + 4e-4] });
  inner(0.15, 0.083);
}
function buildWatch(b, kind, L) {
  const sport = kind === "sport";
  const square = kind === "square";
  const R = sport ? 0.0205 : 0.019;
  const T = sport ? 95e-4 : 85e-4;
  const halfH = square ? 0.0195 : R;
  const strapW = square ? 0.0145 : sport ? 0.011 : 95e-4;
  const st = 17e-4;
  const ry = 0.033;
  const rz = 0.028;
  const zl = T * 0.42;
  const yl = halfH + 32e-4;
  const s0 = Math.min(0.95, yl / ry);
  const phi0 = Math.asin(s0);
  const zc = zl - rz * Math.cos(phi0);
  const cy = ry + st;
  const LP = (phi, off = 0) => [0, cy + (ry + off) * Math.sin(phi), zc + (rz + off) * Math.cos(phi)];
  const tangentAng = (phi) => Math.atan2(-rz * Math.sin(phi), ry * Math.cos(phi));
  const phiBuckle = 1.5 * PI - 0.22;
  const phiEndA = phiBuckle + 0.55;
  const sweepStrap = (pts, cap) => b.add(sweep(pts, () => [strapW, st], { seg: Math.max(8, pts.length), radial: 6, section: flatSec, up: [1, 0, 0], caps: cap }), L.strap);
  const ptsA = [];
  for (let k = 0; k <= 34; k++) {
    const phi = phi0 + (phiEndA - phi0) * k / 34;
    ptsA.push(LP(phi, 2.1 * st * smooth(phiBuckle - 0.35, phiBuckle - 0.05, phi)));
  }
  sweepStrap(ptsA, [true, "round"]);
  const ptsB = [];
  for (let k = 0; k <= 8; k++) ptsB.push(LP(2 * PI - phi0 - (2 * PI - phi0 - phiBuckle) * k / 8));
  sweepStrap(ptsB, [true, true]);
  const holes = sport ? 7 : 4;
  for (let k = 0; k < holes; k++) {
    const phi = sport ? phiBuckle - 0.2 - k * 0.24 + 0.75 : phiEndA - 0.12 - k * 0.11;
    if (phi > phiEndA - 0.08 || phi > phiBuckle - 0.08 && phi < phiBuckle + 0.12) continue;
    const off = phi > phiBuckle - 0.35 ? 2.1 * st * smooth(phiBuckle - 0.35, phiBuckle - 0.05, phi) : 0;
    b.add(faceZ(cyl(14e-4, 6e-4, 6)), "ink", { p: LP(phi, off + st + 1e-4), r: [-tangentAng(phi) - PI / 2, 0, 0] });
  }
  const frame = (phi, n0, n1, look, r) => {
    const X = strapW + 16e-4;
    const pts = [];
    for (const [x, n] of [[-X, n0], [X, n0], [X, n1], [-X, n1]]) {
      const q = LP(phi, n);
      pts.push([x, q[1], q[2]]);
    }
    b.add(sweep(pts, r, { closed: true, curve: "linear", seg: 12, radial: 4 }), look);
  };
  frame(phiBuckle, -st - 12e-4, 3.2 * st + 12e-4, "metal.chrome", 9e-4);
  b.add(rod(LP(phiBuckle, -st - 6e-4), LP(phiBuckle + 0.1, 3.3 * st), 6e-4, 6e-4, 4), "metal.chrome");
  frame(phiBuckle + 0.32, -st - 8e-4, 3.2 * st + 8e-4, L.strap, 11e-4);
  for (const sy of [-1, 1]) {
    for (const sx of [-1, 1]) {
      const x = sx * (strapW + 11e-4);
      b.add(sweep([[x, cy + sy * (halfH - 3e-3), T * 0.62], [x, cy + sy * (halfH + 2e-3), T * 0.56], [x, cy + sy * (yl + 4e-4), zl - 12e-4]], () => [11e-4, 16e-4], { seg: 6, radial: 6, section: flatSec, up: [1, 0, 0], caps: "round" }), L.case);
    }
  }
  const zf = T;
  if (square) {
    b.add(rbox(0.032, 0.039, T, 4e-3), L.case, { p: [0, cy, T / 2] });
    b.add(rbox(0.026, 0.032, 12e-4, 25e-4), L.dial, { p: [0, cy, zf - 3e-4] });
  } else {
    b.add(faceZ(lathe([[0, 0], [R - 2e-3, 0], [R, T * 0.2], [R + 8e-4, T * 0.6], [R - 1e-3, T], [0, T]], 32, 40)), L.case, { p: [0, cy, 0] });
    if (sport) {
      const bez = faceZ(lathe([[R - 4e-3, 0], [R + 6e-4, 0], [R + 6e-4, 16e-4], [R - 4e-3, 2e-3]], 30, 30));
      b.add(tint(bez, (x, y) => Math.cos(Math.atan2(y, x) * 30) > 0.8 ? 0.65 : 1), L.accent, { p: [0, cy, zf - 5e-4] });
    }
    b.add(faceZ(cyl(R - (sport ? 45e-4 : 18e-4), 12e-4, 32)), L.dial, { p: [0, cy, zf - 8e-4] });
  }
  const dz = zf + 4e-4;
  const mr = square ? 0.0125 : R - (sport ? 75e-4 : 45e-4);
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * PI * 2;
    const big = i % 3 === 0;
    const rr = square ? Math.min(0.0105 / Math.max(1e-3, Math.abs(Math.sin(a))), 0.0135 / Math.max(1e-3, Math.abs(Math.cos(a)))) : mr;
    b.add(box(big ? 18e-4 : 11e-4, big ? 4e-3 : 26e-4, 8e-4), sport ? "paint.white" : L.hands, { p: [Math.sin(a) * rr, cy + Math.cos(a) * rr, dz], r: [0, 0, -a] });
  }
  if (sport) for (const sx of [-1, 1]) b.add(torus(35e-4, 5e-4, 3, 16), "paint.white", { p: [sx * 68e-4, cy - 3e-3, dz] });
  const cx = (square ? 0.016 : R) + 12e-4;
  b.add(faceX(cyl(25e-4, 3e-3, 12)), L.case, { p: [cx, cy, T / 2] });
  if (sport) for (const sy of [-1, 1]) b.add(faceX(cyl(16e-4, 35e-4, 8)), L.case, { p: [Math.cos(0.6) * R, cy + sy * Math.sin(0.6) * R, T / 2], r: [0, 0, sy * 0.6] });
  const hz = dz + 6e-4;
  const hand = (name, len, w, look, z) => {
    const h = b.part(name, { p: [0, cy, z] });
    h.add(rbox(w, len, 5e-4, w * 0.45), look, { p: [0, len / 2 - 2e-3, 0] });
  };
  hand("hourHand", (square ? 9e-3 : mr * 0.62) + 2e-3, 22e-4, L.hands, hz);
  hand("minuteHand", (square ? 0.013 : mr * 0.95) + 2e-3, 15e-4, L.hands, hz + 6e-4);
  hand("secondHand", (square ? 0.013 : mr) + 4e-3, 5e-4, L.accent, hz + 12e-4);
  b.add(faceZ(cyl(12e-4, 2e-3, 10)), L.accent, { p: [0, cy, hz] });
  b.mark("pivot", [0, cy, hz]);
  return { cy, zc, ry, rz };
}
function setWatchTime(obj, h) {
  const set = (n, a) => {
    const o = obj.getObjectByName(n);
    if (o) o.rotation.z = -a;
  };
  set("hourHand", h % 12 / 12 * PI * 2);
  set("minuteHand", h % 1 * PI * 2);
  set("secondHand", h * 60 % 1 * PI * 2 + 1.1);
}
const TOYS = ["teddyBear", "robot", "rocket", "blocks", "ball", "doll", "train", "plush"];
function buildToy(b, kind, body, accent, rnd) {
  const E = (rx, ry, rz) => ellipsoid(rx, ry, rz, 10, 8);
  if (kind === "teddyBear") {
    const pad = M(15255964, "cloth");
    b.add(E(0.07, 0.085, 0.062), body, { p: [0, 0.085, 0] });
    b.add(E(0.045, 0.055, 0.02), pad, { p: [0, 0.08, 0.05] });
    b.add(E(0.062, 0.058, 0.058), body, { p: [0, 0.205, 4e-3] });
    b.add(E(0.03, 0.023, 0.024), pad, { p: [0, 0.19, 0.052] });
    b.add(E(0.011, 8e-3, 7e-3), "ink", { p: [0, 0.2, 0.075] });
    b.add(sweep([[0, 0.188, 0.075], [0, 0.18, 0.076]], 15e-4, { seg: 2, radial: 4 }), "ink");
    for (const s of [-1, 1]) {
      b.add(sphere(65e-4, 8, 6), "ink", { p: [s * 0.024, 0.222, 0.0535] });
      b.add(E(0.022, 0.022, 0.011), body, { p: [s * 0.045, 0.252, -4e-3], r: [0, 0, -s * 0.4] });
      b.add(E(0.013, 0.013, 6e-3), pad, { p: [s * 0.046, 0.25, 4e-3], r: [0, 0, -s * 0.4] });
      b.add(sweep([[s * 0.058, 0.13, 0], [s * 0.084, 0.092, 0.03], [s * 0.076, 0.058, 0.058]], 0.022, { seg: 6, radial: 7, caps: "round" }), body);
      b.add(sweep([[s * 0.038, 0.035, 0], [s * 0.05, 0.03, 0.06], [s * 0.055, 0.03, 0.098]], 0.028, { seg: 6, radial: 7, caps: "round" }), body);
      b.add(E(0.02, 0.023, 5e-3), pad, { p: [s * 0.055, 0.031, 0.124] });
      b.add(E(0.02, 0.011, 8e-3), accent, { p: [s * 0.019, 0.152, 0.052], r: [0, s * 0.3, s * 0.3] });
    }
    b.add(sphere(85e-4, 8, 6), accent, { p: [0, 0.152, 0.058] });
    return;
  }
  if (kind === "robot") {
    const metal = "metal.chrome";
    for (const s of [-1, 1]) {
      bx(b, 0.042, 0.022, 0.06, "plastic.dark", [s * 0.03, 0.011, 5e-3], 6e-3);
      bx(b, 0.028, 0.055, 0.028, metal, [s * 0.03, 0.045, 0], 5e-3);
      b.add(rod([s * 0.058, 0.15, 0], [s * 0.078, 0.095, 0.02], 0.011, 0.01, 10), metal);
      b.add(sphere(0.014, 10, 8), body, { p: [s * 0.058, 0.152, 0] });
      b.add(torus(0.011, 4e-3, 5, 10, PI * 1.4), accent, { p: [s * 0.08, 0.085, 0.025], r: [0, PI / 2, PI * 0.8] });
    }
    bx(b, 0.1, 0.092, 0.072, body, [0, 0.118, 0], 0.012);
    bx(b, 0.062, 0.05, 6e-3, metal, [0, 0.122, 0.036], 4e-3);
    const lights = ["glow.ok", "glow.bad", "glow.interact"];
    lights.forEach((l, i) => b.add(sphere(55e-4, 8, 6), l, { p: [-0.018 + i * 0.018, 0.134, 0.04] }));
    for (let i = 0; i < 3; i++) bx(b, 0.044, 4e-3, 3e-3, "plastic.dark", [0, 0.106 + i * 8e-3 - 4e-3, 0.0395], 15e-4);
    b.add(cyl(0.018, 0.014, 12), metal, { p: [0, 0.162, 0] });
    bx(b, 0.084, 0.066, 0.068, body, [0, 0.207, 0], 0.012);
    for (const s of [-1, 1]) {
      b.add(faceZ(cyl(0.011, 4e-3, 14)), metal, { p: [s * 0.02, 0.215, 0.033] });
      b.add(faceZ(cyl(75e-4, 3e-3, 12)), "glow.warm", { p: [s * 0.02, 0.215, 0.036] });
      b.add(faceX(cyl(0.01, 8e-3, 10)), accent, { p: [s * 0.042 - (s < 0 ? 8e-3 : 0), 0.207, 0] });
    }
    bx(b, 0.04, 0.01, 4e-3, "plastic.dark", [0, 0.188, 0.034], 2e-3);
    b.add(rod([0, 0.24, 0], [0, 0.275, 0], 2e-3, 2e-3, 6), metal);
    b.add(sphere(8e-3, 10, 8), accent, { p: [0, 0.278, 0] });
    return;
  }
  if (kind === "rocket") {
    b.add(lathe([[0.02, 6e-3], [0.028, 6e-3], [0.024, 0.032], [0, 0.032]], 18, 40), "metal.dark");
    b.add(lathe([[0, 0.03], [0.034, 0.03], [0.044, 0.07], [0.047, 0.13], [0.043, 0.19], [0, 0.19]], 24, 40), body);
    b.add(lathe([[0, 0.188], [0.0432, 0.188], [0.036, 0.23], [0.02, 0.27], [6e-3, 0.292], [0, 0.295]], 24, 40), accent);
    b.add(lathe([[0.0455, 0.085], [0.0485, 0.087], [0.0488, 0.1], [0.0458, 0.102]], 24, 30), accent);
    const fin = extrude(roundShape([[0.028, 0.02], [0.078, 0], [0.078, 0.022], [0.04, 0.105]], 4e-3), 6e-3, { bevel: 2e-3 });
    for (let i = 0; i < 3; i++) b.add(fin.clone(), accent, { r: [0, i / 3 * PI * 2 + PI / 2, 0] });
    fin.dispose();
    b.add(torus(0.013, 3e-3, 6, 18), "metal.chrome", { p: [0, 0.145, 0.0455] });
    b.add(faceZ(cyl(0.012, 3e-3, 16)), "glass.tinted", { p: [0, 0.145, 0.043] });
    for (let i = 0; i < 8; i++) b.add(sphere(18e-4, 6, 4), "metal.chrome", { p: [Math.sin(i / 8 * PI * 2) * 0.0418, 0.06, Math.cos(i / 8 * PI * 2) * 0.0418] });
    return;
  }
  if (kind === "blocks") {
    const s = 0.05;
    const cols = ["paint.primary", "paint.secondary", "paint.accent", body, "paint.secondary", "paint.primary"];
    const emb = [starShape(0.015, 65e-4), heartShape(0.028), roundShape([[-0.014, -0.012], [0.014, -0.012], [0, 0.014]], 2e-3), roundShape([[-0.013, -0.013], [0.013, -0.013], [0.013, 0.013], [-0.013, 0.013]], 3e-3)];
    const slots = [[-1, 0], [0, 0], [1, 0], [-0.5, 1], [0.5, 1], [0, 2]];
    slots.forEach(([x, row], i) => {
      const ry = (rnd() - 0.5) * 0.14;
      const f = b.at({ p: [x * (s + 4e-3), row * s, (rnd() - 0.5) * 8e-3], r: [0, ry, 0] });
      f.add(rbox(s, s, s, 5e-3), cols[i], { p: [0, s / 2, 0] });
      const sh = emb[i % emb.length];
      const g = extrude(sh, 3e-3, { bevel: 8e-4, bevelSegs: 1 });
      g.computeBoundingBox();
      const bb = g.boundingBox;
      g.translate(-(bb.min.x + bb.max.x) / 2, -(bb.min.y + bb.max.y) / 2, 0);
      f.add(g, "paint.white", { p: [0, s / 2, s / 2 + 12e-4] });
      f.add(rbox(s * 0.8, s * 0.8, 2e-3, 3e-3), "paint.white", { p: [s / 2 + 4e-4, s / 2, 0], r: [0, PI / 2, 0], s: [1, 1, 0.5] });
    });
    return;
  }
  if (kind === "ball") {
    const r = 0.11;
    const g = sphere(r, 36, 20).toNonIndexed();
    const cols = [14832191, 15986662, 3120864, 16107594, 15986662, 4173930];
    paint(g, (x, y, z) => Math.abs(y) > r * 0.9 ? 15986662 : cols[Math.floor((Math.atan2(z, x) / (PI * 2) + 1) % 1 * 6) % 6], true);
    const pa = g.getAttribute("position");
    const na = g.getAttribute("normal");
    for (let i = 0; i < pa.count; i++) {
      const l = Math.hypot(pa.getX(i), pa.getY(i), pa.getZ(i)) || 1;
      na.setXYZ(i, pa.getX(i) / l, pa.getY(i) / l, pa.getZ(i) / l);
    }
    na.needsUpdate = true;
    b.add(g, "vc.gloss", { p: [0, r, 0] });
    b.add(cyl(0.012, 3e-3, 12), "paint.white", { p: [0, 2 * r - 15e-4, 0] });
    b.add(cyl(4e-3, 6e-3, 8), "plastic.white", { p: [0, 2 * r, 0] });
    return;
  }
  if (kind === "doll") {
    const skin = "skin.light";
    const hair = "hair.auburn";
    for (const s of [-1, 1]) {
      b.add(E(0.014, 0.011, 0.022), "leather", { p: [s * 0.02, 0.011, 6e-3] });
      b.add(tint(cyl(95e-4, 0.08, 10), (_x, y) => Math.sin(y * 230) > 0 ? 0.55 : 1), "fabric.light", { p: [s * 0.02, 0.016, 0] });
      b.add(sweep([[s * 0.026, 0.165, 0], [s * 0.045, 0.13, 0.01], [s * 0.05, 0.1, 0.018]], 85e-4, { seg: 6, radial: 8, caps: "round" }), body);
      b.add(sphere(0.011, 8, 6), skin, { p: [s * 0.05, 0.093, 0.02] });
      b.add(faceZ(cyl(55e-4, 2e-3, 10)), "ink", { p: [s * 0.015, 0.218, 0.041] });
      b.add(faceZ(cyl(7e-3, 1e-3, 10)), "blush", { p: [s * 0.025, 0.205, 0.038] });
      b.add(sphere(0.016, 8, 6), hair, { p: [s * 0.05, 0.2, -0.01] });
      b.add(sweep([[s * 0.05, 0.19, -0.01], [s * 0.056, 0.16, -8e-3], [s * 0.054, 0.13, -4e-3]], 9e-3, { seg: 6, radial: 7, caps: "round" }), hair);
      b.add(E(0.012, 7e-3, 5e-3), accent, { p: [s * 0.05, 0.2, 8e-3], r: [0, 0, 0.6 * s] });
    }
    b.add(lathe([[0, 0.085], [0.058, 0.085], [0.062, 0.09], [0.042, 0.135], [0.026, 0.17], [0, 0.172]], 20, 40), body);
    b.add(tint(lathe([[0.0585, 0.087], [0.0605, 0.09], [0.0425, 0.13], [0.04, 0.132]], 20, 0), () => 1), "paint.white");
    b.add(torus(0.022, 5e-3, 6, 16).rotateX(PI / 2), "paint.white", { p: [0, 0.17, 0] });
    b.add(sphere(0.045, 12, 8), skin, { p: [0, 0.212, 0] });
    b.add(sphere(0.047, 12, 8).scale(1, 0.85, 1), hair, { p: [0, 0.226, -6e-3] });
    b.add(sweep([[-0.012, 0.197, 0.043], [0, 0.192, 0.045], [0.012, 0.197, 0.043]], 16e-4, { seg: 6, radial: 4 }), "mouth.dark");
    return;
  }
  if (kind === "train") {
    const wheel = (f, x, z) => {
      const s = Math.sign(x);
      f.add(faceX(cyl(0.02, 0.01, 16)), accent, { p: [s > 0 ? 0.032 : -0.042, 0.02, z] });
      f.add(faceX(cyl(7e-3, 6e-3, 8)), "paint.dark", { p: [s > 0 ? 0.041 : -0.047, 0.02, z] });
    };
    const eng = b.at({ p: [0, 0, 0.07] });
    bx(eng, 0.064, 0.022, 0.17, "wood.light", [0, 0.034, 0], 5e-3);
    eng.add(faceZ(cyl(0.031, 0.1, 18)), body, { p: [0, 0.075, -0.01] });
    eng.add(faceZ(cyl(0.033, 6e-3, 18)), "paint.dark", { p: [0, 0.075, 0.087] });
    bx(eng, 0.07, 0.07, 0.055, body, [0, 0.08, -0.055], 7e-3);
    bx(eng, 0.082, 0.01, 0.07, "paint.dark", [0, 0.118, -0.055], 4e-3);
    for (const s of [-1, 1]) bx(eng, 4e-3, 0.022, 0.028, "paint.dark", [s * 0.035, 0.092, -0.055], 2e-3);
    eng.add(cyl(0.011, 0.04, 12, 0.015), "paint.dark", { p: [0, 0.1, 0.055] });
    eng.add(sphere(0.014, 10, 8), "metal.brass", { p: [0, 0.106, 0.01] });
    eng.add(extrude(roundShape([[-0.032, 0], [0.032, 0], [0, 0.03]], 3e-3), 0.02, { bevel: 2e-3 }), "paint.dark", { p: [0, 0.016, 0.09], r: [-0.6, 0, 0] });
    for (const x of [-0.037, 0.037]) for (const z of [-0.05, 0.045]) wheel(eng, x, z);
    const wag = b.at({ p: [0, 0, -0.1] });
    bx(wag, 0.064, 0.022, 0.1, "wood.light", [0, 0.034, 0], 5e-3);
    for (const s of [-1, 1]) {
      bx(wag, 6e-3, 0.035, 0.1, "paint.secondary", [s * 0.029, 0.062, 0], 3e-3);
      bx(wag, 0.064, 0.035, 6e-3, "paint.secondary", [0, 0.062, s * 0.047], 3e-3);
    }
    const cc = ["paint.accent", "paint.primary", "paint.white"];
    cc.forEach((l, i) => bx(wag, 0.026, 0.026, 0.026, l, [(i - 1) * 0.014, 0.06 + (i === 1 ? 0.014 : 0), (i - 1) * 0.024], 4e-3, [0, i * 0.4, 0]));
    for (const x of [-0.037, 0.037]) for (const z of [-0.03, 0.03]) wheel(wag, x, z);
    b.add(rod([0, 0.034, -0.05], [0, 0.034, -0.02], 4e-3, 4e-3, 6), "paint.dark");
    return;
  }
  const pink = M(16033464, "cloth");
  b.add(E(0.072, 0.066, 0.062), body, { p: [0, 0.066, 0] });
  b.add(E(0.075, 0.064, 0.064), body, { p: [0, 0.17, 4e-3] });
  for (const s of [-1, 1]) {
    b.add(E(0.019, 0.062, 0.011), body, { p: [s * 0.032, 0.268, -6e-3], r: [0, 0, -s * 0.22] });
    b.add(E(0.011, 0.046, 4e-3), pink, { p: [s * 0.033, 0.264, 4e-3], r: [0, 0, -s * 0.22] });
    b.add(sphere(0.012, 10, 8), "ink", { p: [s * 0.028, 0.18, 0.058] });
    b.add(sphere(4e-3, 6, 4), "eye.white", { p: [s * 0.028 + 4e-3, 0.185, 0.069] });
    b.add(E(0.012, 8e-3, 3e-3), pink, { p: [s * 0.048, 0.162, 0.056], r: [0, s * 0.6, 0] });
    b.add(E(0.024, 0.016, 0.03), body, { p: [s * 0.035, 0.014, 0.05] });
    b.add(E(0.017, 0.028, 0.017), body, { p: [s * 0.062, 0.085, 0.03], r: [0.5, 0, s * 0.5] });
  }
  b.add(E(8e-3, 6e-3, 5e-3), pink, { p: [0, 0.166, 0.066] });
  const ht = extrude(heartShape(0.04), 4e-3, { bevel: 15e-4 });
  b.add(ht, accent, { p: [0, 0.05, 0.062] });
  b.add(blob(0.018, { seed: 3, amp: 0.15, detail: 1 }), "cotton", { p: [0, 0.05, -0.062] });
}
const NEON = {
  O: [{ pts: arc(0.5, 0.5, 0.5, PI / 2, PI / 2 + PI * 2, 20).map(([x, y]) => [0.5 + (x - 0.5) * 0.85, y]), curve: true }],
  P: [{ pts: [[0.1, 0], [0.1, 1], [0.55, 1], ...arc(0.55, 0.73, 0.27, PI / 2, -PI / 2, 8).slice(1), [0.1, 0.46]] }],
  E: [{ pts: [[0.88, 1], [0.12, 1], [0.12, 0], [0.88, 0]] }, { pts: [[0.12, 0.5], [0.7, 0.5]] }],
  N: [{ pts: [[0.1, 0], [0.1, 1], [0.9, 0], [0.9, 1]] }]
};
const SHOE_BODY = { runner: "fabric.light", highTop: "paint.primary", skate: "fabric.dark" };
const lib33b = {
  sneaker: {
    desc: "Sneaker (configurable), 29 cm: lofted upper with lined collar, tongue, eyelets and criss-cross laces with a bow, two-tone sole; runner (swoosh, foam heel), high-top (ankle patch, toe cap) or skate (cupsole, side stripe)",
    category: "shop",
    tags: ["shoe", "sneaker", "trainer", "footwear", "configurator", "shoe store", "product"],
    variants: ["runner", "highTop", "skate"],
    slots: { body: "fabric.light", sole: "paint.white", laces: "cotton", accent: "paint.primary", outsole: "rubber.black", lining: "fabric.dark" },
    anchors: ["grip", "inside", "top"],
    tool: { shape: "compact", forward: [0, 0, 1] },
    heroScale: 1.4,
    gallery: {
      highTop: { variant: "highTop" },
      skate: { variant: "skate", slots: { accent: "paint.white" } },
      custom: { slots: { body: "fabric.secondary", accent: "paint.accent", sole: "paint.dark", laces: "fabric.accent" } }
    },
    build(c) {
      const kind = c.variant;
      const collar = buildSneaker(c.b, kind, {
        body: c.m("body", SHOE_BODY[kind]),
        sole: c.m("sole"),
        out: c.m("outsole"),
        laces: c.m("laces"),
        accent: c.m("accent", kind === "highTop" ? "paint.white" : void 0),
        lining: c.m("lining")
      });
      c.b.mark("inside", collar);
      c.b.mark("grip", [0, 0.05, -0.02], gripRot([0, 0, 1], [0, 1, 0]));
      c.b.mark("top", [0, kind === "highTop" ? 0.15 : 0.09, -0.06]);
    }
  },
  hat: {
    desc: "Hat, head opening ~57 cm: fedora (pinched crown, band), baseball cap (6 panels, curved bill), beanie (ribbed, cuff, pompom), top hat, wide straw sun hat with ribbon, cowboy hat; align `head` with a character `hat` anchor",
    category: "shop",
    tags: ["hat", "cap", "fedora", "beanie", "top hat", "sun hat", "cowboy", "hat shop", "wearable", "costume"],
    variants: HATS,
    slots: { body: "fabric.dark", band: "fabric.primary", lining: "fabric.light" },
    anchors: ["head", "top", "grip"],
    tool: { shape: "compact", forward: [0, 0, 1] },
    heroScale: 1.3,
    gallery: Object.fromEntries(HATS.slice(1).map((k) => [k, { variant: k }])),
    build(c) {
      const k = c.variant;
      buildHat(c.b, k, c.m("body", HAT_BODY[k]), c.m("band", HAT_BAND[k]), c.m("lining"));
      c.b.mark("head", [0, HAT_FIT[k], 0]);
      c.b.mark("top", [0, HAT_TOP[k], 0]);
      c.b.mark("grip", [0, HAT_TOP[k] * 0.8, 0], gripRot([0, 1, 0], [0, 0, 1]));
    }
  },
  hatStand: {
    desc: "Hat stand / coat tree, 1.8 m (base 0.41 m; ~0.85 m across with hats): turned wooden post on a weighted round base with dark collars, six brass hooks with ball tips on two tiers (mount0..2 at 1.75 m, mount3..5 at 1.38 m, 60 deg apart) carrying near-upright hats whose brims never touch, a fedora on the finial; hats state shows 0..7 hats (hats that would collide are left off)",
    category: "shop",
    tags: ["hat stand", "coat rack", "hat rack", "hat shop", "hallway", "display"],
    slots: { wood: "wood.dark", hooks: "metal.brass", base: "wood.dark", collar: "lacquer.black" },
    anchors: ["top", "mount0", "mount1", "mount2", "mount3", "mount4", "mount5"],
    budget: "large",
    states: {
      hats: {
        desc: "number of hats shown (0..7: the finial hat first)",
        default: 5,
        range: [0, 7],
        apply: (obj, v) => {
          for (let i = 0; i < 7; i++) {
            const h = obj.getObjectByName(`hat${i}`);
            if (h) h.visible = i < Number(v);
          }
        }
      }
    },
    gallery: { empty: { state: { hats: 0 } }, full: { state: { hats: 7 } } },
    build(c) {
      const b = c.b;
      const wood = c.m("wood");
      const hook = c.m("hooks");
      const collar = c.m("collar");
      b.add(lathe([[0, 0], [0.2, 0], [0.205, 0.012], [0.19, 0.03], [0.12, 0.045], [0.06, 0.07], [0, 0.07]], 40, 45), c.m("base"));
      b.add(lathe([[0.2, 3e-3], [0.208, 6e-3], [0.208, 0.01], [0.2, 0.013]], 40, 30), hook);
      b.add(lathe([[0.045, 0.064], [0.047, 0.07], [0.046, 0.09], [0.034, 0.1], [0.03, 0.1]], 28, 45), collar);
      const post = [[0, 0.06], [0.028, 0.06], [0.03, 0.09], [0.022, 0.12], [0.02, 0.3], [0.026, 0.32], [0.026, 0.34], [0.019, 0.36], [0.018, 1.2], [0.024, 1.22], [0.024, 1.24], [0.019, 1.26], [0.018, 1.62], [0.025, 1.64], [0.028, 1.7], [0.022, 1.72], [0.03, 1.75], [0.026, 1.78], [0.01, 1.8], [0, 1.8]];
      b.add(grain(lathe(post, 18, 45), { axis: "y", strength: 0.1 }), wood);
      b.add(lathe([[0.018, 0.86], [0.027, 0.865], [0.029, 0.88], [0.029, 0.92], [0.027, 0.935], [0.018, 0.94]], 24, 45), collar);
      b.mark("top", [0, 1.8, 0]);
      const tilt = 0.18;
      const tips = [];
      for (let i = 0; i < 6; i++) {
        const upper = i < 3;
        const a = i % 3 * (PI * 2 / 3) + (upper ? PI / 2 : PI / 2 + PI / 3);
        const tipY = upper ? 1.75 : 1.38;
        const reach = upper ? 0.3 : 0.33;
        const y0 = tipY - 0.12;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const P = (r, y) => [ca * r, y, sa * r];
        const pts = [P(0.015, y0), P(reach * 0.38, y0 - 0.02), P(reach * 0.78, y0 + 0.02), P(reach, tipY)];
        b.add(sweep(pts, 95e-4, { seg: 16, radial: 10, caps: true }), hook);
        b.add(sphere(0.019, 12, 8), hook, { p: pts[3] });
        b.add(faceZ(cyl(0.02, 0.012, 14)), hook, { p: P(0.019, y0), r: [0, Math.atan2(ca, sa), 0] });
        b.mark(`mount${i}`, pts[3]);
        tips.push({ tip: pts[3], dir: [ca * Math.sin(tilt), Math.cos(tilt), sa * Math.sin(tilt)], out: [ca, 0, sa] });
      }
      const brimR = { fedora: 0.17, cap: 0.17, beanie: 0.105, topHat: 0.155, sunHat: 0.235, cowboy: 0.205 };
      const placed = [];
      const finialP = [0, 1.8 - HAT_FIT.fedora + 4e-3, 0];
      buildHat(b.part("hat0", { p: finialP }), "fedora", HAT_BODY.fedora, HAT_BAND.fedora);
      placed.push({ c: [0, finialP[1] + 0.02, 0], r: brimR.fedora });
      const prefer = [["beanie", "cap"], ["cap", "beanie"], ["beanie", "cap"], ["cowboy", "fedora", "topHat"], ["topHat", "cap", "beanie"], ["sunHat", "fedora", "cap"]];
      for (let i = 0; i < 6; i++) {
        const { tip, dir, out } = tips[i];
        for (const k of prefer[i]) {
          const fit = HAT_FIT[k] - 0.014;
          const p = [tip[0] - dir[0] * fit, tip[1] - dir[1] * fit, tip[2] - dir[2] * fit];
          const cc = [p[0] + dir[0] * 0.02, p[1] + dir[1] * 0.02, p[2] + dir[2] * 0.02];
          const r = brimR[k];
          const hits = placed.some((q) => Math.abs(q.c[1] - cc[1]) < 0.16 && Math.hypot(q.c[0] - cc[0], q.c[2] - cc[2]) < q.r + r + 0.01);
          const poleClear = Math.hypot(cc[0], cc[2]) - r * Math.cos(tilt) > -0.2 && Math.hypot(cc[0], cc[2]) > 0.2;
          if (hits || !poleClear) continue;
          placed.push({ c: cc, r });
          buildHat(b.part(`hat${i + 1}`, { p, r: gripRot(dir, out) }), k, i === 5 ? "fabric.secondary" : i === 2 ? "fabric.dark" : i === 1 && k === "beanie" ? "paint.accent" : HAT_BODY[k], HAT_BAND[k]);
          break;
        }
      }
    }
  },
  signboard: {
    desc: "Shop signboards with a text label: A-frame chalkboard (0.9 m), hanging blade sign on a scrolled wall bracket, 2.4 m shop fascia with gooseneck lamps, neon OPEN sign, pole banner on a weighted stand; lit state for lamps / neon",
    category: "shop",
    tags: ["sign", "signboard", "chalkboard", "a-frame", "shop sign", "neon", "banner", "fascia", "blade sign", "menu", "storefront"],
    variants: ["aFrame", "blade", "fascia", "neon", "banner"],
    slots: { frame: "wood.mid", board: "paint.secondary", text: "paint.white", metal: "metal.iron", neon: "glow.hot", neon2: "glow.interact" },
    anchors: ["label"],
    params: { text: "label text (default per variant)" },
    states: { lit: { desc: "lamps / neon on", default: true, apply: (obj, v) => setLit(obj, v) } },
    gallery: {
      blade: { variant: "blade" },
      fascia: { variant: "fascia" },
      neon: { variant: "neon" },
      neonOff: { variant: "neon", state: { lit: false } },
      banner: { variant: "banner" }
    },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const frame = c.m("frame");
      const metal = c.m("metal");
      const chalk = M(2569007, "matte");
      if (v === "aFrame") {
        const H = 0.92;
        const W = 0.6;
        const tilt = 0.19;
        const legH = H / Math.cos(tilt);
        for (const s of [1, -1]) {
          const side = b.at({ p: [0, H, 0], r: [0, s > 0 ? 0 : PI, 0] }).at({ r: [-tilt, 0, 0] });
          for (const x of [-1, 1]) bx(side, 0.045, legH, 0.028, frame, [x * (W / 2 - 0.0225), -legH / 2, 0], 6e-3);
          bx(side, W, 0.05, 0.028, frame, [0, -0.025, 0], 6e-3);
          bx(side, W, 0.05, 0.028, frame, [0, -legH + 0.13, 0], 6e-3);
          bx(side, W - 0.09, legH - 0.2, 0.012, chalk, [0, -0.05 - (legH - 0.2) / 2, 0], 4e-3);
          bx(side, W - 0.09, 0.012, 0.03, frame, [0, -legH + 0.16, 0.02], 4e-3);
          side.add(rbox(0.06, 9e-3, 9e-3, 4e-3), "paint.white", { p: [0.12, -legH + 0.171, 0.022] });
          if (s > 0) {
            labelPlate(side.at({ p: [0, -0.05 - (legH - 0.2) / 2 + 0.03, 62e-4] }), { w: W - 0.13, h: legH - 0.32, text: c.param("text", "TODAY'S\nSPECIALS"), bg: "#27332f", fg: "#f4f1ea", plate: false });
          }
        }
        for (const x of [-0.2, 0.2]) b.add(faceX(cyl(8e-3, 0.05, 10)), metal, { p: [x - 0.025, H - 6e-3, 0] });
        const ly = H - legH * 0.55 * Math.cos(tilt);
        const lz = legH * 0.55 * Math.sin(tilt);
        b.add(sweep(catenary([-0.24, ly, lz - 0.016], [-0.24, ly, -lz + 0.016], 0.04, 10), 3e-3, { seg: 10, radial: 4 }), metal);
        return;
      }
      if (v === "blade") {
        bx(b, 0.012, 0.42, 0.08, metal, [6e-3, 0.62, 0], 4e-3);
        for (const y of [0.45, 0.79]) b.add(sphere(8e-3, 8, 6), metal, { p: [0.014, y, 0] });
        b.add(rod([0.01, 0.8, 0], [0.74, 0.8, 0], 0.011, 0.011, 10), metal);
        b.add(sphere(0.02, 12, 8), metal, { p: [0.75, 0.8, 0] });
        const scroll = [];
        for (let k = 0; k <= 24; k++) {
          const t = k / 24;
          const a = t * PI * 1.6;
          const r = 0.13 * (1 - 0.6 * t);
          scroll.push([0.02 + 0.13 - Math.cos(a) * r, 0.66 + Math.sin(a) * r * 0.9, 0]);
        }
        b.add(sweep([[0.012, 0.47, 0], [0.14, 0.58, 0], [0.32, 0.72, 0], [0.5, 0.795, 0]], 7e-3, { seg: 16, radial: 6 }), metal);
        b.add(sweep(scroll, 6e-3, { seg: 30, radial: 6 }), metal);
        const sign = b.at({ p: [0.4, 0, 0] });
        for (const x of [-0.2, 0.2]) {
          sign.add(torus(0.02, 4e-3, 6, 14), metal, { p: [x, 0.78, 0] });
          sign.add(torus(0.018, 4e-3, 6, 14), metal, { p: [x, 0.745, 0], r: [0, PI / 2, 0] });
          bx(sign, 0.04, 0.03, 0.04, frame, [x, 0.73, 0], 8e-3);
        }
        bx(sign, 0.56, 0.44, 0.03, frame, [0, 0.5, 0], 0.012);
        bx(sign, 0.5, 0.38, 0.034, c.m("board"), [0, 0.5, 0], 8e-3);
        labelPlate(sign.at({ p: [0, 0.5, 0.0172] }), { w: 0.46, h: 0.3, text: c.param("text", "BAKERY"), bg: "#2f9e96", fg: "#fdf6e3", plate: false, border: true });
        return;
      }
      if (v === "fascia") {
        const W = 2.4;
        bx(b, W, 0.5, 0.06, c.m("board"), [0, 0.25, 0.03], 0.01);
        bx(b, W + 0.08, 0.06, 0.1, frame, [0, 0.03, 0.05], 0.012);
        bx(b, W + 0.14, 0.05, 0.14, frame, [0, 0.49, 0.07], 0.012);
        bx(b, W + 0.06, 0.03, 0.12, frame, [0, 0.455, 0.06], 0.01);
        for (const s of [-1, 1]) bx(b, 0.06, 0.4, 0.09, frame, [s * (W / 2 + 0.01), 0.25, 0.045], 0.01);
        labelPlate(b.at({ p: [0, 0.25, 0.071] }), { w: 2, h: 0.3, text: c.param("text", "GENERAL STORE"), bg: "#f3efe6", fg: "#2e3038", plate: frame, t: 0.01, border: true });
        const on = b.part("lightOn");
        const off = b.part("lightOff");
        for (const x of [-0.8, 0, 0.8]) {
          b.add(faceZ(cyl(0.03, 0.012, 12)), metal, { p: [x, 0.66, 4e-3] });
          const arm = [[x, 0.66, 0.012], [x, 0.76, 0.08], [x, 0.74, 0.24], [x, 0.69, 0.3]];
          b.add(sweep(arm, 9e-3, { seg: 14, radial: 7 }), metal);
          vessel(b.at({ p: [x, 0.705, 0.31], r: [PI - 0.6, 0, 0] }), { profile: "lampShade", h: 0.08, r: 0.075, look: "paint.dark", inner: "paint.white", anchors: false });
          on.add(sphere(0.022, 10, 8), "glow.warm", { p: [x, 0.655, 0.33] });
          off.add(sphere(0.022, 10, 8), "glass.clear", { p: [x, 0.655, 0.33] });
        }
        return;
      }
      if (v === "neon") {
        const W = 0.8;
        const Hh = 0.38;
        b.add(extrude(roundShape([[-W / 2, 0], [W / 2, 0], [W / 2, Hh], [-W / 2, Hh]], 0.05), 0.012, { bevel: 3e-3 }), "plastic.dark", { p: [0, 0, 0.025] });
        for (const x of [-W / 2 + 0.04, W / 2 - 0.04]) for (const y of [0.04, Hh - 0.04]) b.add(faceZ(cyl(8e-3, 0.025, 10)), "metal.chrome", { p: [x, y, 0] });
        const on = b.part("lightOn");
        const off = b.part("lightOff");
        const letters = "OPEN";
        const lw = 0.13;
        const lh = 0.18;
        const gap = 0.04;
        const x0 = -((lw + gap) * letters.length - gap) / 2;
        const zt = 0.045;
        const strokes = [];
        [...letters].forEach((ch, i) => {
          for (const s of NEON[ch]) strokes.push({ pts: s.pts.map(([x, y]) => [x0 + i * (lw + gap) + x * lw, 0.1 + y * lh, zt]), curve: !!s.curve });
        });
        const border = [[-W / 2 + 0.035, 0.035, zt], [W / 2 - 0.035, 0.035, zt], [W / 2 - 0.035, Hh - 0.035, zt], [-W / 2 + 0.035, Hh - 0.035, zt]];
        const sets = [[on, c.m("neon"), c.m("neon2")], [off, M(14263968, "glass"), M(10932185, "glass")]];
        for (const [part, l1, l2] of sets) {
          for (const s of strokes) part.add(sweep(s.pts, 55e-4, { seg: s.curve ? 36 : s.pts.length * 6, radial: 7, curve: s.curve ? "centripetal" : "linear", caps: "round" }), l1);
          part.add(sweep(border, 45e-4, { seg: 48, radial: 6, curve: "linear", closed: true }), l2);
        }
        for (const s of strokes) b.add(faceZ(cyl(4e-3, 0.014, 6)), "plastic.grey", { p: [s.pts[0][0], s.pts[0][1], 0.031] });
        b.mark("label", [0, 0.19, zt]);
        return;
      }
      b.add(lathe([[0, 0], [0.24, 0], [0.245, 0.01], [0.22, 0.04], [0.04, 0.06], [0, 0.06]], 32, 45), "plastic.dark");
      b.add(rod([0, 0.05, 0], [0, 2.02, 0], 0.014, 0.014, 12), metal);
      b.add(rod([-0.02, 1.98, 0], [0.66, 1.98, 0], 0.01, 0.01, 10), metal);
      b.add(sphere(0.016, 10, 8), metal, { p: [0, 2.03, 0] });
      b.add(sphere(0.012, 10, 8), metal, { p: [0.67, 1.98, 0] });
      const bw = 0.6;
      const bh = 1.3;
      cloth(b.at({ p: [0.34, 1.96, 0.016] }), { w: bw, h: bh, look: c.m("board"), scallops: 3, scallopDepth: 0.06, trim: c.m("text"), res: [12, 14] });
      for (let k = 0; k < 6; k++) b.add(torus(0.012, 25e-4, 4, 10), metal, { p: [0.34 - bw / 2 + 0.05 + k * ((bw - 0.1) / 5), 1.97, 8e-3], r: [0, PI / 2, 0] });
      labelPlate(b.at({ p: [0.34, 1.32, 0.02] }), { w: 0.5, h: 0.62, text: c.param("text", "GRAND\nOPENING"), bg: "#f5c84a", fg: "#2e3038", plate: false, border: true });
    }
  },
  bunting: {
    desc: "Festive string spanning 3 m between mount0 and mount1 (sag 0.3 m): triangular pennant bunting, festoon string lights with sockets, or paper lanterns; lit state for bulbs / lanterns",
    category: "shop",
    tags: ["bunting", "flags", "pennants", "string lights", "fairy lights", "festoon", "lanterns", "party", "carnival", "night market", "decoration"],
    variants: ["flags", "bulbs", "lanterns"],
    slots: { cord: "fabric.light", c1: "paint.primary", c2: "paint.accent", c3: "paint.secondary", c4: "food.orange" },
    anchors: ["mount0", "mount1"],
    params: { len: "span between the ends in metres (default 3)", sag: "sag at the middle in metres (default 0.3)" },
    budget: "medium",
    states: { lit: { desc: "bulbs / lanterns lit", default: true, apply: (obj, v) => setLit(obj, v) } },
    gallery: { bulbs: { variant: "bulbs" }, lanterns: { variant: "lanterns" }, lanternsOff: { variant: "lanterns", state: { lit: false } } },
    build(c) {
      const b = c.b;
      const len = c.param("len", 3);
      const sag = c.param("sag", 0.3);
      const v = c.variant;
      const drop = v === "flags" ? 0.22 : v === "bulbs" ? 0.13 : 0.3;
      const Y = sag + drop;
      const A = [-len / 2, Y, 0];
      const Bp = [len / 2, Y, 0];
      const cordLook = v === "bulbs" ? "rubber.black" : c.m("cord");
      b.add(sweep(catenary(A, Bp, sag, 32), 5e-3, { seg: 72, radial: 6, caps: true }), cordLook);
      b.mark("mount0", A);
      b.mark("mount1", Bp);
      for (const p of [A, Bp]) b.add(torus(0.026, 55e-4, 6, 16), cordLook, { p: [p[0] + Math.sign(p[0]) * 0.024, p[1], 0] });
      const at = (t) => {
        const x = A[0] + (Bp[0] - A[0]) * t;
        const y = Y - sag * 4 * t * (1 - t);
        const dy = -sag * 4 * (1 - 2 * t) / len;
        return { p: [x, y, 0], ang: Math.atan(dy) };
      };
      const cols = [c.m("c1"), c.m("c2"), c.m("c3"), c.m("c4")];
      if (v === "flags") {
        const n2 = Math.round(len / 0.25);
        const fw = 0.2;
        const fh = 0.19;
        for (let i = 0; i < n2; i++) {
          const { p, ang } = at((i + 0.5) / n2);
          const ph = i * 1.9;
          const flag = surface(6, 8, (u, w) => {
            const yy = -w * fh;
            const half = fw / 2 * (1 - w);
            const xx = (u - 0.5) * 2 * half;
            const zz = 0.01 * Math.sin(w * PI * 1.3 + ph) * w + 4e-3 * Math.sin(u * PI * 2 + ph) * w;
            return [xx, yy, zz];
          }, { flip: true });
          b.add(flag, doubleSided(cols[i % 4]), { p: [p[0], p[1] - 4e-3, 0], r: [0.06 * Math.sin(i * 1.7), 0.12 * Math.sin(i * 2.3), ang] });
          b.add(rbox(fw - 4e-3, 0.014, 0.012, 5e-3), c.m("cord"), { p: [p[0], p[1] - 2e-3, 0], r: [0, 0, ang] });
        }
        return;
      }
      const on = b.part("lightOn");
      const off = b.part("lightOff");
      if (v === "bulbs") {
        const n2 = Math.round(len / 0.25);
        const hot = M(16766314, "glow");
        const lit = hot.clone();
        lit.emissiveIntensity = 2.4;
        const bulb = lathe([[0, -0.064], [0.014, -0.061], [0.026, -0.051], [0.03, -0.036], [0.026, -0.02], [0.014, -6e-3], [9e-3, 0], [0, 0]], 16, 50);
        for (let i = 0; i < n2; i++) {
          const { p } = at((i + 0.5) / n2);
          b.add(rod(p, [p[0], p[1] - 0.03, 0], 4e-3, 4e-3, 6), "rubber.black");
          b.add(cyl(0.0105, 0.04, 12, 8e-3), "rubber.black", { p: [p[0], p[1] - 0.066, 0] });
          on.add(bulb.clone(), lit, { p: [p[0], p[1] - 0.06, 0] });
          off.add(bulb.clone(), "glass.clear", { p: [p[0], p[1] - 0.06, 0] });
          off.add(rod([p[0], p[1] - 0.068, 0], [p[0], p[1] - 0.1, 0], 15e-4, 15e-4, 4), "metal.brass");
        }
        bulb.dispose();
        return;
      }
      const n = Math.round(len / 0.5);
      const litCols = [16734780, 16757575, 16740241, 16765530];
      const grey = 12169896;
      const mixHex = (a, g, t) => {
        const ch = (sh) => Math.round((a >> sh & 255) * (1 - t) + (g >> sh & 255) * t) << sh;
        return ch(16) | ch(8) | ch(0);
      };
      const lanProf = (r, h) => [[r * 0.42, 0], [r * 0.8, h * 0.1], [r, h * 0.35], [r, h * 0.62], [r * 0.8, h * 0.9], [r * 0.42, h]];
      for (let i = 0; i < n; i++) {
        const { p } = at((i + 0.5) / n);
        const r = 0.075 + i % 2 * 0.012;
        const h = r * 2.1;
        const dropC = 0.03 + i % 3 * 0.01;
        const top = p[1] - dropC - 0.012;
        const y0 = top - h;
        b.add(rod(p, [p[0], top + 0.012, 0], 25e-4, 25e-4, 5), c.m("cord"));
        b.add(cyl(r * 0.58, 0.022, 18, r * 0.5), "lacquer.black", { p: [p[0], top - 8e-3, 0] });
        b.add(cyl(r * 0.5, 0.022, 18, r * 0.58), "lacquer.black", { p: [p[0], y0 - 0.014, 0] });
        const prof = lanProf(r + 2e-3, h);
        for (let k = 0; k < 8; k++) {
          const a = k / 8 * PI * 2;
          b.add(sweep(prof.map(([rr, yy]) => [p[0] + Math.cos(a) * rr, y0 + yy, Math.sin(a) * rr]), 26e-4, { seg: 8, radial: 4, caps: true }), "lacquer.black");
        }
        b.add(rod([p[0], y0 - 0.012, 0], [p[0], y0 - 0.075, 0], 4e-3, 2e-3, 6), cols[i % 4]);
        const body = lathe([[0, 0], ...lanProf(r, h), [0, h]], 20, 60);
        on.add(body.clone(), M(litCols[i % 4], "glow"), { p: [p[0], y0, 0] });
        off.add(body, M(mixHex(litCols[i % 4], grey, 0.25), "cloth"), { p: [p[0], y0, 0] });
      }
    }
  },
  guitarStand: {
    desc: "Guitar stand: folding A-frame tubular floor stand (0.85 m) on two splayed front legs and a back leg with rubber feet, a mast leaning back 12 degrees to a padded neck clamp (mount0), and a symmetric lower yoke at 30 cm (cross bar with two padded upturned forks, seat), dark-red foam; or a wall hook with a screwed wooden back plate and padded yoke",
    category: "shop",
    tags: ["guitar", "stand", "wall hook", "hanger", "music shop", "instrument", "display"],
    variants: ["floor", "wall"],
    slots: { frame: "paint.dark", pads: "rubber.black", foam: "lacquer.red", accent: "paint.primary", plate: "wood.mid" },
    anchors: ["seat", "mount0"],
    gallery: { wall: { variant: "wall" } },
    build(c) {
      const b = c.b;
      const fr = c.m("frame");
      const pad = c.m("pads");
      const foam = c.overridden("foam") ? M(c.slot("foam"), "rubber") : M(8003364, "rubber");
      const acc = c.m("accent");
      if (c.variant === "wall") {
        const tubeR2 = 95e-4;
        bx(b, 0.09, 0.15, 0.02, c.m("plate"), [0, 0.075, 0.01], 6e-3);
        b.add(tint(rbox(0.074, 0.134, 4e-3, 15e-4), () => 0.72), c.m("plate"), { p: [0, 0.075, 0.0192] });
        b.add(rbox(0.066, 0.126, 4e-3, 15e-4), c.m("plate"), { p: [0, 0.075, 0.0205] });
        b.add(rbox(0.04, 8e-3, 2e-3, 8e-4), "metal.chrome", { p: [0, 0.048, 0.0228] });
        for (const y of [0.022, 0.128]) {
          b.add(faceZ(cyl(62e-4, 25e-4, 14, 52e-4)), "metal.chrome", { p: [0, y, 0.0222] });
          b.add(box(75e-4, 12e-4, 12e-4), "ink", { p: [0, y, 0.0248], r: [0, 0, 0.6] });
        }
        b.add(faceZ(cyl(0.02, 0.012, 16)), acc, { p: [0, 0.075, 0.022] });
        b.add(rod([0, 0.075, 0.03], [0, 0.075, 0.1], 8e-3, 8e-3, 10), fr);
        b.add(faceX(cyl(8e-3, 0.012, 10)), fr, { p: [-6e-3, 0.075, 0.1] });
        for (const s of [-1, 1]) {
          const pts = [[0, 0.075, 0.1], [s * 0.03, 0.075, 0.105], [s * 0.035, 0.08, 0.14], [s * 0.035, 0.1, 0.16]];
          b.add(sweep(pts.slice(0, 2), tubeR2 * 0.56, { seg: 3, radial: 8, caps: true }), fr);
          b.add(sweep(pts.slice(1), tubeR2 * 1, { seg: 12, radial: 8, caps: "round" }), foam);
        }
        b.mark("seat", [0, 0.085, 0.13]);
        b.mark("mount0", [0, 0.085, 0.13]);
        return;
      }
      const tubeR = 0.011;
      const tube = (a, d, r = tubeR) => b.add(sweep([a, d], r, { seg: 1, radial: 12, caps: true, curve: "linear" }), fr);
      const hub = [0, 0.28, -0.02];
      const feet = [[-0.2, 0.016, 0.17], [0.2, 0.016, 0.17], [0, 0.016, -0.3]];
      for (const foot of feet) {
        tube([hub[0], hub[1] - 0.02, hub[2]], foot);
        b.add(sphere(0.02, 12, 8).scale(1, 0.8, 1), pad, { p: foot });
      }
      bx(b, 0.05, 0.07, 0.05, acc, hub, 0.01);
      const top = [0, 0.82, -0.13];
      tube(hub, top);
      bx(b, 0.036, 0.045, 0.036, acc, [top[0], top[1] - 0.02, top[2]], 8e-3);
      b.add(sweep([[-0.04, 0.89, -0.13], [-0.04, 0.84, -0.13], [-0.018, 0.818, -0.13], [0.018, 0.818, -0.13], [0.04, 0.84, -0.13], [0.04, 0.89, -0.13]], 0.016, { seg: 20, radial: 10, caps: "round" }), foam);
      b.add(rod([-0.047, 0.882, -0.13], [0.047, 0.882, -0.13], 5e-3, 5e-3, 8), acc);
      b.mark("mount0", [0, 0.84, -0.13]);
      const yz = 0.09;
      const yy = 0.3;
      tube([hub[0], yy, hub[2]], [0, yy, yz]);
      tube([-0.13, yy, yz], [0.13, yy, yz]);
      b.add(sphere(0.022, 12, 8), acc, { p: [0, yy, yz] });
      for (const sx of [-1, 1]) {
        const F = [[sx * 0.13, yy - 4e-3, yz - 0.01], [sx * 0.13, yy + 0.01, yz + 0.012], [sx * 0.13, yy + 0.05, yz + 0.03], [sx * 0.13, yy + 0.08, yz + 0.035]];
        b.add(sweep(F, (t) => 0.019 - 3e-3 * t, { seg: 10, radial: 12, caps: "round" }), foam);
      }
      b.mark("seat", [0, yy + 0.02, yz + 0.02]);
    }
  },
  recordCrate: {
    desc: "Record crate, 0.36 x 0.27 x 0.52 m: slatted wooden bin with a low front, ~26 LP sleeves with printed artwork, two genre divider tabs and a front label; slot0..2 = divider sections",
    category: "shop",
    tags: ["record", "vinyl", "lp", "crate", "record store", "music", "bin", "album"],
    slots: { wood: "wood.light", trim: "wood.dark", tab: "paper.white" },
    anchors: ["slot0", "slot1", "slot2", "label"],
    budget: "medium",
    build(c) {
      const b = c.b;
      const wood = c.m("wood");
      const trim = c.m("trim");
      const W = 0.36;
      const D = 0.52;
      const t = 0.014;
      const wb = (w, h, d, p, axis, seed) => {
        const len = axis === "x" ? w : axis === "y" ? h : d;
        const g = rboxN(w, h, d, 4e-3, axis === "x" ? 3 : 1, axis === "y" ? 3 : 1, axis === "z" ? 3 : 1);
        grain(g, { axis, strength: 0.12, seed, scale: 26, ends: [-len / 2, len / 2] });
        b.add(g, wood, { p });
      };
      wb(W, t, D, [0, t / 2, 0], "z", 1);
      for (const s of [-1, 1]) {
        wb(t, 0.1, D, [s * (W / 2 - t / 2), 0.065, 0], "z", 2 + s);
        wb(t, 0.08, D, [s * (W / 2 - t / 2), 0.21, 0], "z", 4 + s);
        for (const z of [-1, 1]) bx(b, 0.024, 0.27, 0.024, trim, [s * (W / 2 - 0.012), 0.135, z * (D / 2 - 0.012)], 5e-3);
      }
      wb(W - 0.03, 0.27, t, [0, 0.135, -D / 2 + t / 2], "x", 7);
      bx(b, 0.1, 0.028, 4e-3, "paint.dark", [0, 0.215, -D / 2 - 5e-4], 0.012);
      wb(W - 0.03, 0.12, t, [0, 0.06, D / 2 - t / 2], "x", 8);
      labelPlate(b.at({ p: [0, 0.065, D / 2 + 2e-3] }), { w: 0.2, h: 0.06, text: "VINYL", bg: "#f3efe6", fg: "#2e3038", plate: trim, border: true });
      const pal = [14832191, 3120790, 16107594, 2965352, 15986662, 9265362, 1974052, 15896890, 6990918, 13199423, 4161494, 15895985];
      const n = 26;
      const z0 = -D / 2 + 0.03;
      const z1 = D / 2 - 0.035;
      const S = 0.314;
      for (let i = 0; i < n; i++) {
        const front = i >= n - 2;
        const c1 = pal[(i * 7 + 3) % pal.length];
        const c2 = pal[(i * 5 + 1) % pal.length];
        const kind = front ? i % 2 ? 1 : 3 : i % 5;
        const seg = front ? 12 : 1;
        const g = rboxN(S, S, 4e-3, 15e-4, seg, seg, 1).toNonIndexed();
        paint(
          g,
          (x, y) => {
            if (!front) return y > S * 0.3 ? c2 : c1;
            const r = Math.hypot(x, y);
            const cell = (S - 3e-3) / 12;
            if (kind === 1) return Math.floor((y + S / 2) / (cell * 2)) % 2 ? c1 : c2;
            if (kind === 2) return x + y > 0 ? c1 : c2;
            if (kind === 3) return Math.abs(x) < cell * 3 && Math.abs(y) < cell * 3 ? c2 : c1;
            return r < 0.07 ? 15986662 : r < 0.12 ? c2 : c1;
          },
          true
        );
        g.computeVertexNormals();
        const z = z0 + (z1 - z0) * i / (n - 1);
        b.add(g, "vc.satin", { p: [0, t + S / 2 + 2e-3, z], r: [-0.07, 0, 0] });
      }
      const tab2 = c.m("tab");
      [8, 17].forEach((k, j) => {
        const z = z0 + (z1 - z0) * (k + 0.5) / (n - 1);
        b.add(rbox(S, S, 2e-3, 1e-3), tab2, { p: [0, t + S / 2 + 2e-3, z], r: [-0.07, 0, 0] });
        const tabF = b.at({ p: [-0.07 + j * 0.12, t + S + 0.025, z - 0.012], r: [-0.07, 0, 0] });
        tabF.add(rbox(0.1, 0.05, 2e-3, 4e-3), tab2);
        labelPlate(tabF.at({ p: [0, 2e-3, 12e-4] }), { w: 0.08, h: 0.035, text: j ? "JAZZ" : "ROCK", bg: "#f4f1ea", fg: "#c03a2b", plate: false, name: j ? "label2" : "label3" });
      });
      for (let k = 0; k < 3; k++) b.mark(`slot${k}`, [0, t + 0.01, z0 + (z1 - z0) * (k * 9 + 4) / (n - 1)]);
    }
  },
  bookshelf: {
    desc: "Bookshelf, 0.9 x 1.8 x 0.32 m: wooden bookcase with plinth and cornice, five shelves (shelf0..4) of seeded books (spine bands, labels, leaners, stacks) and a genre header label; mixed, classics, paperbacks or kids",
    category: "shop",
    tags: ["bookshelf", "bookcase", "books", "library", "bookstore", "study", "shelf"],
    variants: ["mixed", "classics", "paperbacks", "kids"],
    slots: { wood: "wood.mid", trim: "wood.dark", bands: "metal.gold", labels: "paper.white" },
    anchors: ["shelf0", "shelf1", "shelf2", "shelf3", "shelf4", "top", "label"],
    params: { title: "header label text (default per variant)" },
    gallery: { classics: { variant: "classics" }, paperbacks: { variant: "paperbacks" }, kids: { variant: "kids" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const wood = c.m("wood");
      const trim = c.m("trim");
      const W = 0.9;
      const H = 1.8;
      const D = 0.32;
      const t = 0.022;
      const wb = (w, h, d, p, axis, look = wood) => {
        const len = axis === "x" ? w : axis === "y" ? h : d;
        const g = rboxN(w, h, d, 5e-3, axis === "x" ? 6 : 1, axis === "y" ? 10 : 1, axis === "z" ? 2 : 1);
        grain(g, { axis, strength: 0.12, seed: Math.round(p[1] * 100), scale: 26, ends: [-len / 2, len / 2] });
        b.add(g, look, { p });
      };
      for (const s of [-1, 1]) {
        wb(t, H, D, [s * (W / 2 - t / 2), H / 2, 0], "y");
        bx(b, 8e-3, H - 0.26, D - 0.08, wood, [s * (W / 2 + 3e-3), H / 2 + 0.01, 0], 3e-3);
        bx(b, 4e-3, H - 0.24, D - 0.06, trim, [s * (W / 2 + 12e-4), H / 2 + 0.01, 0], 15e-4);
      }
      wb(W - 2 * t + 2e-3, H - 0.04, 0.01, [0, H / 2, -D / 2 + 5e-3], "y", trim);
      for (const y of [0.11, H - 0.1]) bx(b, W - 0.02, 0.06, 0.012, wood, [0, y, -D / 2 - 4e-3], 4e-3);
      bx(b, 0.06, H - 0.26, 0.012, wood, [0, H / 2, -D / 2 - 4e-3], 4e-3);
      bx(b, W + 0.02, 0.06, D + 0.014, trim, [0, 0.035, 2e-3], 6e-3);
      bx(b, W + 0.012, 0.012, D + 8e-3, wood, [0, 0.07, 2e-3], 4e-3);
      bx(b, W - 0.06, 0.014, 0.01, M(1906450, "matte"), [0, 8e-3, D / 2 + 4e-3], 3e-3);
      bx(b, W + 0.04, 0.04, D + 0.03, trim, [0, H - 0.02, 8e-3], 8e-3);
      bx(b, W + 0.01, 0.025, D + 0.01, wood, [0, H - 0.05, 4e-3], 6e-3);
      const levels = [0.08, 0.42, 0.76, 1.1, 1.44];
      levels.forEach((y, i) => {
        wb(W - 2 * t + 2e-3, t, D - 0.012, [0, y - t / 2 + (i === 0 ? 0 : 0), 4e-3], "x");
        b.mark(`shelf${i}`, [0, y, 0.02]);
      });
      b.mark("top", [0, H, 0]);
      bx(b, W - 2 * t + 2e-3, 0.075, 0.018, trim, [0, H - 0.1, D / 2 - 4e-3], 4e-3);
      bx(b, 0.5, 0.066, 6e-3, "metal.brass", [0, H - 0.1, D / 2 + 7e-3], 2e-3);
      labelPlate(b.at({ p: [0, H - 0.1, D / 2 + 0.0102] }), { w: 0.47, h: 0.052, text: c.param("title", { mixed: "FICTION", classics: "CLASSICS", paperbacks: "BESTSELLERS", kids: "KIDS" }[v] ?? "BOOKS"), bg: "#f3efe6", fg: "#2e3038", plate: false });
      const pals = {
        mixed: [11745838, 3108494, 14263361, 3955258, 15260864, 5913966, 3027e3, 13199423, 8035526],
        classics: [9321004, 5912613, 3103292, 2770032, 11039804, 13218954, 8006202, 4019558, 14207395],
        paperbacks: [15896890, 4161494, 15986662, 14832191, 3120790, 16107594, 9265362, 1974052],
        kids: [16107594, 14832191, 4173930, 4161494, 15895985, 15896890, 9265362]
      };
      const pal = pals[v] ?? pals.mixed;
      const rnd = c.rnd;
      const bands = c.m("bands");
      const labs = c.m("labels");
      const inner = W - 2 * t - 0.01;
      for (let si = 0; si < levels.length; si++) {
        const y0 = levels[si];
        const gapH = (si < levels.length - 1 ? levels[si + 1] - t : H - 0.14) - y0;
        let x = -inner / 2;
        let leanDone = false;
        let minNext = 0;
        const lim = inner / 2;
        while (x < lim - 0.012) {
          const r = rnd();
          if (r < 0.06 && x < inner / 2 - 0.25) {
            x += 0.04 + rnd() * 0.05;
            continue;
          }
          const kidsBook = v === "kids";
          let bw = kidsBook ? 0.012 + rnd() * 0.02 : v === "paperbacks" ? 0.016 + rnd() * 0.02 : 0.02 + rnd() * 0.03;
          bw = Math.min(bw, lim - x);
          if (bw < 0.01) break;
          let bh = kidsBook ? 0.2 + rnd() * 0.08 : v === "paperbacks" ? 0.17 + rnd() * 0.03 : 0.19 + rnd() * 0.1;
          bh = Math.min(Math.max(bh, minNext), gapH - 0.02);
          minNext = 0;
          const bd = kidsBook ? 0.2 + rnd() * 0.05 : v === "paperbacks" ? 0.11 + rnd() * 0.02 : 0.14 + rnd() * 0.07;
          const col = pal[Math.floor(rnd() * pal.length)];
          const zf = D / 2 - 0.02 - rnd() * 0.015;
          if (r > 0.93 && x < lim - 0.3) {
            const sw = 0.2 + rnd() * 0.04;
            let yy = y0;
            for (let k = 0; k < 3 + Math.floor(rnd() * 3); k++) {
              const th = 0.025 + rnd() * 0.02;
              const dd = 0.15 + rnd() * 0.05;
              b.add(solid(cbox(sw - k * 0.01, th, dd, 3e-3), pal[Math.floor(rnd() * pal.length)]), "vc.satin", { p: [x + sw / 2, yy + th / 2, zf - dd / 2], r: [0, (rnd() - 0.5) * 0.06, 0] });
              yy += th;
            }
            x += sw + 0.01;
            continue;
          }
          let rotZ = 0;
          let px = x + bw / 2;
          let py = y0 + bh / 2;
          if (!leanDone && r > 0.86 && x > -inner / 2 + 0.1 && x + bh * Math.sin(0.32) + bw < lim - 0.01) {
            rotZ = -0.32;
            minNext = bh * Math.cos(0.32) + 0.015;
            px = x + bw / 2 + Math.sin(-rotZ) * bh / 2;
            py = y0 + Math.cos(rotZ) * bh / 2 + Math.sin(-rotZ) * bw / 2;
            leanDone = true;
          }
          const bf = b.at({ p: [px, py, zf - bd / 2], r: [0, 0, rotZ] });
          bf.add(solid(cbox(bw, bh, bd, Math.min(3e-3, bw * 0.2)), col), "vc.satin");
          if (v !== "paperbacks" && bw > 0.022 && rnd() < 0.6) {
            for (const yy of [bh * 0.38, bh * 0.3, -bh * 0.38]) bf.add(box(bw * 0.92, 5e-3, 2e-3), bands, { p: [0, yy, bd / 2 + 4e-4] });
          } else if (rnd() < 0.7) {
            bf.add(box(bw * 0.7, bh * 0.22, 2e-3), labs, { p: [0, bh * 0.15, bd / 2 + 4e-4] });
          }
          x += (rotZ ? bh * Math.sin(-rotZ) + bw : bw) + 15e-4;
          if (x > lim - 0.01) break;
        }
      }
    }
  },
  book: {
    desc: "Book, 15.5 x 23.5 x 3.5 cm, standing with the front cover to +Z: hardcover (boards overhang the page block, gilt spine bands), paperback, or old leather tome with raised bands and brass corners; title label on the cover",
    category: "shop",
    tags: ["book", "novel", "hardcover", "paperback", "tome", "library", "bookstore", "read"],
    variants: ["hardcover", "paperback", "old"],
    slots: { cover: "paint.secondary", pages: "paper.white", accent: "metal.gold" },
    anchors: ["grip", "label"],
    params: { title: 'cover label text (default "ATLAS")' },
    tool: { shape: "compact", forward: [0, 0, 1] },
    heroScale: 1.5,
    gallery: { paperback: { variant: "paperback" }, old: { variant: "old" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const pb = v === "paperback";
      const old = v === "old";
      const cover = c.m("cover", old ? "leather" : pb ? "paint.primary" : void 0);
      const acc = c.m("accent", old ? "metal.brass" : void 0);
      const w = pb ? 0.11 : 0.155;
      const h = pb ? 0.178 : 0.235;
      const d = pb ? 0.024 : old ? 0.05 : 0.035;
      const bt = pb ? 16e-4 : old ? 45e-4 : 35e-4;
      const ov = pb ? 7e-4 : 3e-3;
      const px0 = -w / 2 + (pb ? 16e-4 : 5e-3);
      const px1 = w / 2 - ov;
      const pages = rboxN(px1 - px0, h - 2 * ov, d - 2 * bt - 4e-4, 12e-4, 1, 1, 6);
      b.add(tint(pages, (_x, _y, z) => Math.sin(z * 2200) > 0.6 ? 0.9 : 1), c.m("pages"), { p: [(px0 + px1) / 2, h / 2, 0] });
      for (const s of [-1, 1]) b.add(rbox(w, h, bt, Math.min(14e-4, bt * 0.4)), cover, { p: [0, h / 2, s * (d / 2 - bt / 2)] });
      if (pb) {
        b.add(rbox(18e-4, h, d, 7e-4), cover, { p: [-w / 2 + 9e-4, h / 2, 0] });
      } else {
        const sr = d / 2 + 1e-3;
        b.add(lathe([[0, 0], [d / 2, 0], [sr, h * 0.02], [sr, h * 0.98], [d / 2, h], [0, h]], 24, 40).scale(0.35, 1, 1), cover, { p: [-w / 2 + 2e-3, 0, 0] });
        b.add(box(56e-4, h - 1e-3, d - 2 * bt + 4e-4), cover, { p: [-w / 2 + 46e-4, h / 2, 0] });
        const out = old ? 18e-4 : 5e-4;
        const bw = old ? 4e-3 : 225e-5;
        const br = sr + 3e-4;
        const sx = (0.35 * sr + out) / br;
        for (const yy of old ? [0.05, 0.09, 0.13, 0.17] : [0.02, 0.03, h - 0.03, h - 0.02]) {
          b.add(lathe([[0, yy - bw], [br, yy - bw], [br, yy + bw], [0, yy + bw]], 20, 40).scale(sx, 1, 1), old ? cover : acc, { p: [-w / 2 + 2e-3, 0, 0] });
        }
      }
      if (old) {
        const tri = extrude(roundShape([[0, 0], [-0.028, 0], [0, -0.028]], 2e-3, 2), d + 12e-4, { bevel: 6e-4, bevelSegs: 1 });
        for (const sy of [0, 1]) b.add(tri.clone().rotateZ(sy ? 0 : -PI / 2), acc, { p: [w / 2 + 6e-4, sy ? h + 6e-4 : -6e-4, 0] });
        b.add(faceZ(lathe([[0, 0], [0.024, 0], [0.024, 15e-4], [0.019, 25e-4], [0.012, 28e-4], [0.011, 42e-4], [0, 48e-4]], 22, 40)), acc, { p: [0, h * 0.42, d / 2 - 4e-4] });
        b.add(faceZ(cyl(75e-4, 55e-4, 14)), cover, { p: [0, h * 0.42, d / 2 - 4e-4] });
        const sh = 0.026;
        b.add(rbox(0.05, sh, 3e-3, 1e-3), cover, { p: [w / 2 - 0.022, h * 0.5, -d / 2 - 1e-3] });
        b.add(rbox(4e-3, sh, d + 6e-3, 15e-4), cover, { p: [w / 2 + 2e-3, h * 0.5, 0] });
        b.add(rbox(0.045, sh, 3e-3, 1e-3), cover, { p: [w / 2 - 0.02, h * 0.5, d / 2 + 1e-3] });
        b.add(rbox(0.02, sh + 8e-3, 4e-3, 15e-4), acc, { p: [w / 2 - 0.04, h * 0.5, d / 2 + 22e-4] });
        b.add(faceZ(cyl(3e-3, 3e-3, 10)), acc, { p: [w / 2 - 0.04, h * 0.5, d / 2 + 4e-3] });
      } else {
        b.add(rbox(w * 0.8, 6e-3, 12e-4, 5e-4), acc, { p: [0, h * 0.25, d / 2 + 4e-4] });
      }
      labelPlate(b.at({ p: [2e-3, h * 0.68, d / 2 + 4e-4] }), { w: w * 0.72, h: h * 0.2, text: c.param("title", old ? "GRIMOIRE" : "ATLAS"), bg: old ? "#5a3825" : pb ? "#f5c84a" : "#f3efe6", fg: old ? "#e8c060" : "#2e3038", plate: false, border: !pb });
      b.mark("grip", [-w / 2, h / 2, 0], gripRot([0, 1, 0], [0, 0, 1]));
    }
  },
  toy: {
    desc: "Toy assortment (12-30 cm): teddy bear, tin robot (glowing eyes), tin rocket, stack of emblem blocks, beach ball, rag doll, wooden toy train with wagon, plush bunny prize",
    category: "shop",
    tags: ["toy", "teddy", "robot", "rocket", "blocks", "ball", "doll", "train", "plush", "prize", "toy store", "kids"],
    variants: TOYS,
    slots: { body: "paint.primary", accent: "paint.accent" },
    anchors: ["grip", "top"],
    tool: { shape: "compact", forward: [0, 0, 1] },
    heroScale: 1.4,
    gallery: Object.fromEntries(TOYS.slice(1).map((k) => [k, { variant: k }])),
    build(c) {
      const k = c.variant;
      const BODY = { teddyBear: 11696972, robot: "paint.secondary", rocket: "paint.white", blocks: "paint.accent", ball: "paint.white", doll: "fabric.secondary", train: "paint.primary", plush: [16176096, 13625590, 16510658, 14282964][c.seed % 4] };
      const ACC = { teddyBear: "fabric.primary", robot: "paint.primary", rocket: "paint.primary", blocks: "paint.accent", ball: "paint.accent", doll: "fabric.primary", train: "paint.accent", plush: "fabric.primary" };
      buildToy(c.b, k, c.m("body", k === "teddyBear" ? M(11696972, "cloth") : BODY[k]), c.m("accent", ACC[k]), c.rnd);
      const top = { teddyBear: 0.27, robot: 0.285, rocket: 0.295, blocks: 0.15, ball: 0.22, doll: 0.26, train: 0.12, plush: 0.32 }[k];
      c.b.mark("top", [0, top, 0]);
      c.b.mark("grip", [0, top * 0.55, 0], gripRot([0, 1, 0], [0, 0, 1]));
    }
  },
  watch: {
    desc: "Wrist watch (configurable), 4 cm case standing on its strap loop: round, square or sport (rotating bezel, pushers, rubber strap); hour / minute / second hands are pivot parts driven by the time state",
    category: "shop",
    tags: ["watch", "wristwatch", "clock", "jewellery", "configurator", "luxury", "time"],
    variants: ["round", "square", "sport"],
    slots: { case: "metal.steel", strap: "leather", dial: "paint.white", hands: "ink", accent: "paint.primary" },
    anchors: ["pivot", "hourHand", "minuteHand", "secondHand"],
    heroScale: 2,
    states: { time: { desc: "time in hours 0..12 (10.15 = 10:09)", default: 10.15, range: [0, 12], apply: (obj, v) => setWatchTime(obj, Number(v)) } },
    gallery: { square: { variant: "square", state: { time: 2.3 } }, sport: { variant: "sport" }, gold: { slots: { case: "metal.gold", strap: "fabric.dark", dial: "paint.dark", hands: "metal.gold" } } },
    build(c) {
      const sport = c.variant === "sport";
      buildWatch(c.b, c.variant, {
        case: c.m("case"),
        strap: c.m("strap", sport ? "rubber.black" : c.variant === "square" ? "fabric.dark" : void 0),
        dial: c.m("dial", sport ? "paint.dark" : void 0),
        hands: c.m("hands", sport ? "paint.white" : void 0),
        accent: c.m("accent", sport ? "paint.accent" : void 0)
      });
    }
  },
  jewelry: {
    desc: "Jewellery displays: gold ring with a brilliant gem in an open velvet ring box, watch on a velvet cushion, pendant necklace on a velvet bust, drop earrings on a T-bar stand",
    category: "shop",
    tags: ["jewellery", "jewelry", "ring", "necklace", "earrings", "watch", "gem", "diamond", "jewelry store", "display"],
    variants: ["ring", "watch", "necklace", "earrings"],
    slots: { metal: "metal.gold", velvet: "fabric.velvet", box: "lacquer.black", gem: "glass.clear" },
    anchors: ["top"],
    heroScale: 2,
    states: {
      open: { desc: "ring box lid open 0..1", default: 1, range: [0, 1], apply: (obj, v) => {
        const l = obj.getObjectByName("lid");
        if (l) l.rotation.x = -1.85 * Number(v);
      } },
      time: { desc: "watch time in hours", default: 10.15, range: [0, 12], apply: (obj, v) => setWatchTime(obj, Number(v)) }
    },
    gallery: { watch: { variant: "watch" }, necklace: { variant: "necklace" }, earrings: { variant: "earrings" }, sapphire: { slots: { gem: "glass.tinted", metal: "metal.chrome" } } },
    build(c) {
      const b = c.b;
      const metal = c.m("metal");
      const velvet = c.m("velvet");
      const gem = c.overridden("gem") ? M(c.slot("gem"), "gem") : M(13627135, "gem");
      const v = c.variant;
      if (v === "ring") {
        const box2 = M(c.slot("box"), "satin");
        bx(b, 0.056, 0.03, 0.052, box2, [0, 0.015, 0], 6e-3);
        const seam = [];
        for (let k = 0; k < 4; k++) {
          const [sx, sz] = [[1, 1], [1, -1], [-1, -1], [-1, 1]][k];
          for (let j = 0; j <= 4; j++) {
            const a = k * PI / 2 + j / 4 * (PI / 2);
            seam.push([sx * 0.0175 + Math.sin(a) * 6e-3, 0.0299, sz * 0.0155 + Math.cos(a) * 6e-3]);
          }
        }
        b.add(sweep(seam, 13e-4, { closed: true, curve: "linear", seg: 80, radial: 5 }), metal);
        bx(b, 0.048, 4e-3, 0.044, velvet, [0, 0.0295, 0], 15e-4);
        for (const sz of [-1, 1]) b.add(cyl(85e-4, 0.046, 16).rotateZ(PI / 2).translate(0.023, 0, 0), velvet, { p: [0, 0.0315, sz * 95e-4], s: [1, 0.75, 1] });
        bx(b, 0.044, 3e-3, 3e-3, M(1313810, "matte"), [0, 0.0318, 0], 1e-3);
        const lid = b.part("lid", { p: [0, 0.03, -0.026] });
        lid.add(rbox(0.056, 0.018, 0.052, 6e-3), box2, { p: [0, 9e-3, 0.026] });
        lid.add(rbox(0.048, 2e-3, 0.044, 8e-4), velvet, { p: [0, -5e-4, 0.026] });
        lid.mark("hinge");
        b.add(cyl(6e-3, 0.054, 14).rotateZ(PI / 2), metal, { p: [0.027, 0.03, -0.026] });
        const ring = b.at({ p: [0, 0.033 + 85e-4, 0] });
        ring.add(torus(85e-4, 14e-4, 8, 32), metal);
        ring.add(cyl(28e-4, 35e-4, 10, 38e-4), metal, { p: [0, 85e-4, 0] });
        for (let i = 0; i < 4; i++) ring.add(rod([0, 0.0105, 0], [Math.cos(i * PI / 2 + PI / 4) * 55e-4, 0.0158, Math.sin(i * PI / 2 + PI / 4) * 55e-4], 6e-4, 6e-4, 4), metal);
        ring.add(gemGeo(63e-4), gem, { p: [0, 0.0155, 0] });
        b.mark("top", [0, 0.06, 0]);
        return;
      }
      if (v === "watch") {
        const tray = c.m("box");
        bx(b, 0.074, 6e-3, 0.074, tray, [0, 3e-3, 0.012], 2e-3);
        for (const s2 of [-1, 1]) {
          b.add(cbox(0.074, 0.024, 6e-3, 15e-4), tray, { p: [0, 0.012, 0.012 + s2 * 0.034] });
          b.add(cbox(6e-3, 0.024, 0.062, 15e-4), tray, { p: [s2 * 0.034, 0.012, 0.012] });
        }
        b.add(cbox(0.062, 3e-3, 0.062, 1e-3), velvet, { p: [0, 75e-4, 0.012] });
        const lp = buildWatch(b.at({ p: [0, 6e-3, 0.012] }), "round", { case: metal, strap: "leather", dial: "paint.white", hands: "ink", accent: "paint.primary" });
        b.add(ellipsoid(0.017, lp.ry - 25e-4, lp.rz - 25e-4, 14, 8), velvet, { p: [0, 6e-3 + lp.cy, 0.012 + lp.zc] });
        b.mark("top", [0, 0.08, 0]);
        return;
      }
      if (v === "necklace") {
        const RX = [[0.02, 0.058], [0.06, 0.07], [0.12, 0.088], [0.155, 0.11], [0.172, 0.116], [0.185, 0.1], [0.197, 0.066], [0.207, 0.036], [0.215, 0.029], [0.27, 0.027]];
        const RZ = [[0.02, 0.04], [0.06, 0.046], [0.12, 0.052], [0.155, 0.048], [0.175, 0.042], [0.195, 0.034], [0.21, 0.028], [0.27, 0.026]];
        const rx = (y) => tab(RX, y);
        const rz = (y) => tab(RZ, y);
        b.add(lathe([[0, 0], [0.07, 0], [0.072, 8e-3], [0.06, 0.02], [0, 0.02]], 28, 40), c.m("box", "wood.dark"));
        const bustLook = M(2762545, "velvet");
        b.add(surface(24, 22, (u, w) => {
          const a = u * PI * 2;
          const y = 0.02 + w * 0.25;
          return [rx(y) * Math.sin(a), y, rz(y) * Math.cos(a)];
        }, { closedU: true }), bustLook);
        b.add(cyl(1, 3e-3, 24).scale(0.0275, 1, 0.0265), bustLook, { p: [0, 0.268, 0] });
        b.add(torus(1, 22e-4 / 0.027, 4, 24).rotateX(PI / 2).scale(0.0285, 0.027, 0.0275), M(6972532, "velvet"), { p: [0, 0.27, 0] });
        const P = (a, off) => {
          const f2 = (1 + Math.cos(a)) / 2;
          const y = 0.207 - 0.058 * f2 * f2;
          const k = 1 + off / Math.max(0.02, rz(y));
          return [rx(y) * Math.sin(a) * (1 + off / rx(y)), y, rz(y) * Math.cos(a) * k];
        };
        const pts2 = [];
        for (let k = 0; k < 40; k++) pts2.push(P(k / 40 * PI * 2, 16e-4));
        b.add(sweep(pts2, 15e-4, { closed: true, seg: 48, radial: 5 }), metal);
        const f = P(0, 4e-3);
        b.add(torus(3e-3, 11e-4, 5, 12), metal, { p: [f[0], f[1] - 4e-3, f[2]] });
        const gp = [f[0], f[1] - 0.014, f[2] + 15e-4];
        b.add(gemGeo(6e-3).rotateX(PI / 2), gem, { p: gp });
        b.add(torus(63e-4, 11e-4, 5, 20), metal, { p: [gp[0], gp[1], gp[2] - 5e-4] });
        const glint = M(16777215, "glow");
        for (const rz2 of [0, PI / 2]) b.add(rbox(75e-4, 9e-4, 5e-4, 3e-4), glint, { p: [gp[0] + 28e-4, gp[1] + 28e-4, gp[2] + 35e-4], r: [0, 0, rz2 + PI / 4] });
        b.mark("top", [0, 0.272, 0]);
        return;
      }
      bx(b, 0.07, 8e-3, 0.04, c.m("box"), [0, 4e-3, 0], 3e-3);
      b.add(cyl(45e-4, 0.082, 12, 35e-4), metal, { p: [0, 8e-3, 0] });
      b.add(cyl(8e-3, 4e-3, 14), metal, { p: [0, 8e-3, 0] });
      b.add(rod([-0.035, 0.09, 0], [0.035, 0.09, 0], 28e-4, 28e-4, 10), metal);
      for (const x of [-0.035, 0.035]) b.add(sphere(4e-3, 8, 6), metal, { p: [x, 0.09, 0] });
      b.add(sphere(4e-3, 8, 6), metal, { p: [0, 0.09, 0] });
      for (const s of [-1, 1]) {
        const x = s * 0.022;
        b.add(sweep([[x, 0.078, 2e-3], [x, 0.086, 35e-4], [x, 0.0915, 32e-4], [x, 0.0935, 0], [x, 0.0912, -34e-4], [x, 0.0855, -45e-4], [x, 0.082, -35e-4]], 8e-4, { seg: 14, radial: 5, caps: true }), metal);
        b.add(sphere(3e-3, 8, 6), "paint.white", { p: [x, 0.075, 2e-3] });
        b.add(rod([x, 0.072, 2e-3], [x, 0.062, 2e-3], 6e-4, 6e-4, 4), metal);
        b.add(gemGeo(55e-4).rotateX(PI), gem, { p: [x, 0.057, 2e-3] });
      }
      b.mark("top", [0, 0.095, 0]);
    }
  },
  headphones: {
    desc: "Headphones (configurable), 21 cm tall as worn: yokes with pivot pins, cushions and a logo ring, cable to a 3.5 mm jack; over-ear (deep domed cups, padded flat headband) or on-ear (flat grille pucks on an exposed steel spring band with a short pad)",
    category: "shop",
    tags: ["headphones", "headset", "audio", "music", "dj", "configurator", "electronics", "ar"],
    variants: ["overEar", "onEar"],
    slots: { band: "plastic.dark", cups: "plastic.white", cushions: "fabric.dark", accent: "metal.chrome" },
    anchors: ["grip", "top"],
    tool: { shape: "compact", forward: [0, 0, 1] },
    heroScale: 1.5,
    gallery: { onEar: { variant: "onEar", slots: { cups: "paint.primary", band: "plastic.white" } } },
    build(c) {
      const b = c.b;
      const over = c.variant === "overEar";
      const R = over ? 0.044 : 0.034;
      const dep = over ? 0.03 : 0.024;
      const ys = 1.15;
      const cy = R * ys + 2e-3;
      const xi = over ? 0.07 : 0.072;
      const cushR = over ? 0.012 : 9e-3;
      const cupsL = c.m("cups");
      const acc = c.m("accent");
      for (const s of [-1, 1]) {
        const cup = over ? lathe([[0, 0], [R, 0], [R * 1.03, dep * 0.35], [R * 0.9, dep], [0, dep]], 22, 40) : lathe([[0, 0], [R, 0], [R, dep * 0.75], [R * 0.93, dep], [R * 0.6, dep], [0, dep]], 24, 40);
        if (!over) tint(cup, (x, y, z) => y > dep * 0.98 && Math.hypot(x, z) < R * 0.6 && Math.sin(x * 900) * Math.sin(z * 900) > 0.3 ? 0.55 : 1);
        cup.rotateZ(-s * PI / 2).scale(1, ys, 1);
        b.add(cup, cupsL, { p: [s * xi, cy, 0] });
        const cush = torus(R - cushR * 0.9, cushR, 6, 16).rotateY(PI / 2).scale(1, ys, 1);
        b.add(cush, c.m("cushions"), { p: [s * (xi - cushR * 0.7), cy, 0] });
        b.add(faceX(cyl(R - cushR * 1.6, 4e-3, 20)).scale(1, ys, 1), "fabric.dark", { p: [s > 0 ? xi - 3e-3 : -xi - 1e-3, cy, 0] });
        b.add(torus(R * 0.55, 25e-4, 4, 16).rotateY(PI / 2), acc, { p: [s * (xi + dep - 12e-4), cy, 0] });
        const yR = R * ys + 8e-3;
        const zsc = R / (R * ys) + 0.2;
        b.add(torus(yR, 4e-3, 5, 14, PI).rotateY(PI / 2).scale(1, 1, zsc), c.m("band"), { p: [s * (xi + dep * 0.45), cy, 0] });
        for (const z of [-1, 1]) {
          b.add(faceX(cyl(52e-4, 0.01, 10)), acc, { p: [s * (xi + dep * 0.45) - 5e-3, cy, z * yR * zsc] });
          b.add(sphere(45e-4, 6, 4), c.m("band"), { p: [s * (xi + dep * 0.45), cy, z * yR * zsc] });
        }
        b.add(rod([s * (xi + dep * 0.45), cy + yR, 0], [s * (xi + dep * 0.45), cy + yR + 0.035, 0], 28e-4, 28e-4, 8), acc);
      }
      const bx0 = xi + dep * 0.45;
      const by0 = cy + R * ys + 8e-3 + 0.03;
      const arcPts = (rx, ry2, a0, a1, n) => {
        const out = [];
        for (let k = 0; k <= n; k++) {
          const a = a0 + (a1 - a0) * k / n;
          out.push([Math.cos(a) * rx, by0 + Math.sin(a) * ry2, 0]);
        }
        return out;
      };
      const ry = over ? 0.085 : 0.075;
      if (over) {
        b.add(sweep(arcPts(bx0, ry, 0, PI, 24), () => [0.016, 45e-4], { seg: 20, radial: 6, section: flatSec, up: [0, 0, 1], caps: true }), c.m("band"));
        b.add(sweep(arcPts(bx0 - 9e-3, ry - 9e-3, 0.45, PI - 0.45, 16), () => [0.013, 6e-3], { seg: 12, radial: 6, section: flatSec, up: [0, 0, 1], caps: "round" }), c.m("cushions"));
      } else {
        b.add(sweep(arcPts(bx0, ry, 0, PI, 24), () => [9e-3, 22e-4], { seg: 20, radial: 6, section: flatSec, up: [0, 0, 1], caps: true }), "metal.brushed");
        b.add(sweep(arcPts(bx0 - 6e-3, ry - 6e-3, 0.85, PI - 0.85, 12), () => [0.012, 5e-3], { seg: 10, radial: 6, section: flatSec, up: [0, 0, 1], caps: "round" }), c.m("band"));
      }
      const cx0 = -(xi + dep * 0.6);
      b.add(rod([cx0, cy - R * ys * 0.7, -0.01], [cx0 - 4e-3, cy - R * ys * 0.7 - 0.012, -0.016], 35e-4, 25e-4, 8), "rubber.black");
      b.add(sweep([[cx0 - 4e-3, cy - R * ys * 0.7 - 0.012, -0.016], [cx0 - 0.012, 6e-3, -0.04], [cx0 - 0.03, 25e-4, -0.09], [cx0 - 0.01, 25e-4, -0.15], [cx0 + 0.04, 25e-4, -0.17]], 18e-4, { seg: 18, radial: 5, caps: true }), "rubber.black");
      b.add(rod([cx0 + 0.04, 35e-4, -0.17], [cx0 + 0.058, 35e-4, -0.17], 38e-4, 38e-4, 10), c.m("band"));
      b.add(rod([cx0 + 0.058, 35e-4, -0.17], [cx0 + 0.074, 35e-4, -0.17], 18e-4, 18e-4, 8), acc);
      for (const s of [-1, 1]) b.add(rbox(0.012, 0.022, over ? 0.034 : 0.026, 4e-3), acc, { p: [s * bx0, by0 + 4e-3, 0] });
      b.mark("top", [0, by0 + ry + 5e-3, 0]);
      b.mark("grip", [0, by0 + ry, 0], gripRot([1, 0, 0], [0, 0, 1]));
    }
  },
  sunglasses: {
    desc: "Sunglasses (configurable), 14 cm wide, lenses facing +Z, temples folded open towards -Z: aviator (wire rims, double bridge, nose pads), wayfarer (thick acetate, rivets) or round metal",
    category: "shop",
    tags: ["sunglasses", "glasses", "shades", "eyewear", "configurator", "fashion", "optician", "beach"],
    variants: ["aviator", "wayfarer", "round"],
    slots: { frame: "plastic.dark", lens: "glass.tinted", accent: "metal.chrome" },
    anchors: ["grip", "eye"],
    tool: { shape: "compact", forward: [0, 0, 1] },
    heroScale: 2,
    gallery: { wayfarer: { variant: "wayfarer" }, round: { variant: "round", slots: { lens: "glass.amber" } } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const metal = v !== "wayfarer";
      const frame = c.m("frame", metal ? "metal.gold" : void 0);
      const lensL = c.m("lens");
      const lensPts = v === "wayfarer" ? [[-0.025, 0.019], [0.027, 0.022], [0.025, -0.01], [0.013, -0.021], [-0.019, -0.02], [-0.025, -6e-3]] : v === "aviator" ? [[-0.024, 0.019], [0.027, 0.02], [0.03, 2e-3], [0.02, -0.024], [-4e-3, -0.028], [-0.024, -8e-3]] : arc(0, 0, 0.023, 0, PI * 2, 24).slice(0, 24);
      const rr = v === "round" ? 0 : v === "aviator" ? 0.012 : 8e-3;
      const lx = 0.034;
      const ly = 0.03;
      for (const s of [-1, 1]) {
        const f = b.at({ p: [s * lx, ly, 0], r: [0, s * 0.08, 0] });
        const pts = s > 0 ? lensPts : lensPts.map(([x, y]) => [-x, y]).reverse();
        const lens = rr ? roundShape(pts, rr, 4) : (() => {
          const sh = new Shape();
          pts.forEach(([x, y], i) => i ? sh.lineTo(x, y) : sh.moveTo(x, y));
          sh.closePath();
          return sh;
        })();
        f.add(extrude(lens, 18e-4, { bevel: 6e-4, bevelSegs: 1 }), lensL);
        const pts2 = lens.getPoints(4);
        if (metal) {
          f.add(sweep(pts2.map((p) => [p.x, p.y, 0]), 13e-4, { closed: true, seg: 48, radial: 5 }), frame);
        } else {
          const outer = new Shape();
          const k = 1.28;
          pts2.forEach((p, i) => i ? outer.lineTo(p.x * k, p.y * k + 2e-3) : outer.moveTo(p.x * k, p.y * k + 2e-3));
          outer.closePath();
          const hole = new Shape();
          [...pts2].reverse().forEach((p, i) => i ? hole.lineTo(p.x, p.y) : hole.moveTo(p.x, p.y));
          hole.closePath();
          outer.holes.push(hole);
          f.add(extrude(outer, 5e-3, { bevel: 15e-4, bevelSegs: 1 }), frame);
          for (const dx of [0.026, 0.021]) f.add(faceZ(cyl(12e-4, 1e-3, 6)), c.m("accent"), { p: [dx * s, 0.022, 42e-4] });
        }
      }
      if (v === "wayfarer") {
        b.add(sweep([[-0.011, ly + 0.012, 1e-3], [0, ly + 8e-3, 2e-3], [0.011, ly + 0.012, 1e-3]], () => [4e-3, 35e-4], { seg: 8, radial: 8, section: flatSec, up: [0, 0, 1] }), frame);
      } else {
        b.add(sweep([[-0.01, ly + 0.012, 0], [0, ly + 0.016, 2e-3], [0.01, ly + 0.012, 0]], 11e-4, { seg: 8, radial: 5 }), frame);
        if (v === "aviator") b.add(sweep([[-0.027, ly + 0.0192, 5e-4], [0, ly + 0.0205, 1e-3], [0.027, ly + 0.0192, 5e-4]], 11e-4, { seg: 8, radial: 5 }), frame);
        for (const s of [-1, 1]) {
          b.add(ellipsoid(4e-3, 7e-3, 2e-3, 8, 6), "plastic.white", { p: [s * 0.011, ly - 4e-3, -8e-3], r: [0, s * 0.6, 0] });
          b.add(sweep([[s * 0.01, ly + 0.011, 0], [s * 0.011, ly + 4e-3, -5e-3], [s * 0.011, ly - 2e-3, -7e-3]], 7e-4, { seg: 6, radial: 4 }), frame);
        }
      }
      for (const s of [-1, 1]) {
        const hx = s * (lx + (v === "round" ? 0.0245 : 0.03));
        const pts = [[hx, ly + 0.012, -3e-3], [hx + s * 4e-3, ly + 0.012, -0.06], [hx + s * 5e-3, ly + 8e-3, -0.105], [hx + s * 3e-3, ly - 0.012, -0.135], [hx + s * 1e-3, 4e-3, -0.145]];
        if (metal) {
          b.add(sweep(pts.slice(0, 3), 12e-4, { seg: 10, radial: 5 }), frame);
          b.add(sweep(pts.slice(2), 22e-4, { seg: 10, radial: 6, caps: "round" }), "plastic.dark");
          b.add(rbox(4e-3, 8e-3, 6e-3, 15e-4), frame, { p: [hx - s * 1e-3, ly + 0.012, -2e-3] });
        } else {
          b.add(sweep(pts, (t) => [22e-4, 45e-4 - 18e-4 * t], { seg: 14, radial: 6, section: flatSec, up: [1, 0, 0], caps: "round" }), frame);
          b.add(rbox(6e-3, 0.012, 6e-3, 2e-3), frame, { p: [hx - s * 2e-3, ly + 0.012, -1e-3] });
        }
      }
      b.mark("eye", [0, ly, -0.02]);
      b.mark("grip", [lx + 0.03, ly + 0.012, -0.06], gripRot([0, 0, 1], [0, 1, 0]));
    }
  },
  helmet: {
    desc: "Helmet (configurable), ~28 cm: bike helmet (teardrop aero shell with recessed vent slots, side stripe, visor peak, EPS liner, tucked chin straps) or ski helmet (shell down over the ears, crown stripe, goggles on a strap with a rear clip, slim chin straps to a small buckle)",
    category: "shop",
    tags: ["helmet", "bike", "bicycle", "ski", "snowboard", "safety", "configurator", "sports shop", "wearable"],
    variants: ["bike", "ski"],
    slots: { shell: "paint.primary", visor: "plastic.dark", sticker: "paint.white", liner: "plastic.grey", straps: "fabric.dark" },
    anchors: ["head", "top", "grip"],
    tool: { shape: "compact", forward: [0, 0, 1] },
    heroScale: 1.3,
    gallery: { ski: { variant: "ski", slots: { shell: "paint.white", sticker: "paint.secondary" } } },
    build(c) {
      const b = c.b;
      const ski = c.variant === "ski";
      const rx = ski ? 0.104 : 0.1;
      const ry = ski ? 0.13 : 0.125;
      const rz = ski ? 0.124 : 0.128;
      const y0 = ski ? 0.045 : 0.03;
      const NU = ski ? 40 : 48;
      const NV = 12;
      const vs = 2 / NV;
      const flap = (th) => {
        const sn = Math.sin(th);
        const cs = Math.abs(Math.cos(th));
        return ski ? 0.04 * smooth(0.5, 0.92, cs) + 0.016 * Math.max(0, -sn) ** 2 : 0.016 * Math.max(0, -sn) ** 1.5;
      };
      const P = (u, v, off = 0) => {
        const th = u * PI * 2;
        const sn = Math.sin(th);
        let y;
        let cp;
        let sp;
        if (v < vs) {
          const k = v / vs;
          y = y0 - flap(th) * (1 - k);
          cp = 1;
          sp = 0;
        } else {
          const ph = (v - vs) / (1 - vs) * (PI / 2);
          cp = Math.cos(ph);
          sp = Math.sin(ph);
          y = y0;
        }
        let z = (rz + off) * cp * sn;
        if (!ski && sn < 0) z *= 1 + 0.3 * (-sn) ** 1.5 * Math.pow(1 - sp, 0.8);
        return [(rx + off) * cp * Math.cos(th), y + (ry + off) * sp, z];
      };
      const D = (u, d, off = 0) => P(u, vs + d * (1 - vs), off);
      const shellL = c.m("shell", ski ? "paint.white" : void 0);
      const sticker = c.m("sticker", ski ? "paint.secondary" : void 0);
      const slots = [];
      if (!ski) {
        for (const i of [6, 9, 12, 15, 18]) slots.push([i, 4, Math.abs(i - 12) > 4 ? 7 : 8]);
        for (const i of [30, 33, 36, 39, 42]) slots.push([i, 3, Math.abs(i - 36) > 4 ? 6 : 7]);
      }
      const isSlot = (i, j) => slots.some(([si, j0, j1]) => i === si && j >= j0 && j < j1);
      const isStripe = (i, j) => ski ? (i === 11 || i === 12 || i === 35 || i === 36) && j >= 7 : j === 2 && Math.abs(i - 12) > 5;
      b.add(surface(NU, NV, (u, v) => P(u, v), { closedU: true, flip: true, keep: (i, j) => !isSlot(i, j) && !isStripe(i, j) }), shellL);
      b.add(surface(NU, NV, (u, v) => P(u, v, 4e-4), { closedU: true, flip: true, keep: (i, j) => isStripe(i, j) }), sticker);
      const liner = c.m("liner");
      const depth = -0.019;
      for (const [i, j0, j1] of slots) {
        const u0 = i / NU;
        const u1 = (i + 1) / NU;
        const v0 = j0 / NV;
        const v1 = j1 / NV;
        b.add(surface(1, j1 - j0, (a, t) => P(lerp(u0, u1, a), lerp(v0, v1, t), depth), { flip: true }), M(855826, "matte"));
        b.add(surface(1, j1 - j0, (a, t) => P(u0, lerp(v0, v1, t), depth * a), { flip: true }), liner);
        b.add(surface(1, j1 - j0, (a, t) => P(u1, lerp(v0, v1, t), depth * a)), liner);
        b.add(surface(1, 1, (a, t) => P(lerp(u0, u1, a), v0, depth * t), { flip: true }), liner);
        b.add(surface(1, 1, (a, t) => P(lerp(u0, u1, a), v1, depth * t)), liner);
      }
      b.add(surface(NU, 3, (u, v) => P(u, v, -0.02), { closedU: true }), liner);
      b.add(surface(NU, 1, (u, v) => P(u, 0, -0.02 * v), { closedU: true }), liner);
      const straps = c.m("straps");
      const buckle = [0, ski ? 0.014 : 0.012, rz * 0.62];
      for (const s of [-1, 1]) {
        const fr = P(s > 0 ? 0.08 : 0.42, 0, -0.012);
        const bk = P(s > 0 ? -0.07 : 0.57, 0, -0.012);
        const sl = [s * (rx - 0.03), ski ? 0.02 : 0.016, 0.02];
        for (const a of [fr, bk]) b.add(sweep([a, sl], () => [75e-4, 16e-4], { seg: 2, radial: 4, curve: "linear", section: flatSec, up: [s, 0, 0] }), straps);
        b.add(rbox(6e-3, 0.014, 0.012, 2e-3), "plastic.dark", { p: sl });
        b.add(sweep([sl, [s * 0.045, buckle[1] + 2e-3, rz * 0.45], [s * 0.012, buckle[1], buckle[2]]], () => [75e-4, 16e-4], { seg: 8, radial: 4, section: flatSec, up: [0, 1, 0] }), straps);
      }
      b.add(rbox(0.024, 6e-3, 0.016, 25e-4), "plastic.dark", { p: buckle });
      if (!ski) {
        const vis = M(c.slot("visor"), "plastic");
        const VP = (u, v, dy) => {
          const p = D(0.25 - 0.1 + u * 0.2, 0.1, -3e-3);
          const r = Math.hypot(p[0], p[2]);
          const out = v * 0.04 * (0.55 + 0.45 * Math.sin(u * PI));
          return [p[0] * (1 + out / r), p[1] + dy - out * 0.27, p[2] * (1 + out / r)];
        };
        b.add(surface(10, 2, (u, v) => VP(u, v, 2e-3)), vis);
        b.add(surface(10, 2, (u, v) => VP(u, v, -2e-3), { flip: true }), vis);
        const edge = [];
        for (let k = 0; k <= 10; k++) edge.push(VP(k / 10, 1, 0));
        b.add(sweep(edge, 21e-4, { seg: 20, radial: 4, caps: "round" }), vis);
        for (const u of [0, 1]) {
          const side = [];
          for (let k = 0; k <= 2; k++) side.push(VP(u, k / 2, 0));
          b.add(sweep(side, 21e-4, { seg: 3, radial: 4, caps: "round" }), vis);
          b.add(sphere(5e-3, 6, 4), "plastic.dark", { p: VP(u, 0.15, 1e-3) });
        }
      } else {
        const ring = [];
        for (let k = 0; k < 32; k++) ring.push(D(k / 32, 0.3, 3e-3));
        b.add(sweep(ring, () => [0.016, 15e-4], { closed: true, seg: 36, radial: 4, section: flatSec, up: [0, 1, 0] }), "fabric.primary");
        const clipP = D(0.75, 0.3, 5e-3);
        b.add(rbox(0.03, 0.024, 8e-3, 3e-3), "plastic.dark", { p: clipP });
        b.add(rbox(0.012, 0.03, 4e-3, 15e-4), sticker, { p: [clipP[0], clipP[1], clipP[2] - 4e-3] });
        const gog = (u, v, off) => D(0.25 - 0.13 + u * 0.26, 0.17 + v * 0.27, off);
        const loop = [];
        const E = 10;
        for (let k = 0; k < E; k++) loop.push(gog(0.04 + 0.92 * k / E, 0.06, 75e-4));
        for (let k = 0; k < 3; k++) loop.push(gog(0.97, 0.12 + 0.76 * k / 3, 75e-4));
        for (let k = 0; k < E; k++) loop.push(gog(0.96 - 0.92 * k / E, 0.94, 75e-4));
        for (let k = 0; k < 3; k++) loop.push(gog(0.03, 0.88 - 0.76 * k / 3, 75e-4));
        b.add(sweep(loop, () => [8e-3, 6e-3], { closed: true, seg: 26, radial: 4, section: flatSec }), "plastic.dark");
        b.add(surface(12, 3, (u, v) => gog(0.05 + u * 0.9, 0.1 + v * 0.8, 0.0105), { flip: true }), c.m("visor", "metal.copper"));
        const vy = y0 + ry * Math.sqrt(1 - (0.03 / rx) ** 2 - (0.035 / rz) ** 2) + 8e-4;
        for (const s of [-1, 1]) b.add(rbox(0.02, 4e-3, 0.012, 2e-3), "plastic.dark", { p: [s * 0.03, vy, 0.035], r: [0.3, 0, 0] });
      }
      b.mark("head", [0, y0 + 0.07, 0]);
      b.mark("top", [0, y0 + ry, 0]);
      b.mark("grip", [0, y0 + ry * 0.6, 0], gripRot([0, 1, 0], [0, 0, 1]));
    }
  },
  backpack: {
    desc: "Backpack (configurable): padded body with a bulging front and rounded top, curved accent zip round the main compartment, front pocket(s) with zips and pull tabs, wrap-around mesh bottle pockets, top grab handle, curved shoulder straps on the back; small 38 cm (single pocket, buckled top flap, no side pockets), medium 45 cm, large 54 cm",
    category: "shop",
    tags: ["backpack", "bag", "rucksack", "school", "hiking", "travel", "configurator", "luggage"],
    variants: ["medium", "small", "large"],
    slots: { body: "fabric.secondary", pockets: "fabric.dark", straps: "fabric.dark", accent: "paint.accent" },
    anchors: ["grip", "inside", "top"],
    params: { pockets: "'front' (default), 'double' or 'none'" },
    budget: "medium",
    tool: { shape: "compact", forward: [0, 0, 1] },
    gallery: { small: { variant: "small" }, large: { variant: "large", params: { pockets: "double" }, slots: { body: "fabric.primary" } } },
    build(c) {
      const b = c.b;
      const small = c.variant === "small";
      const dims = { small: [0.26, 0.38, 0.14], medium: [0.3, 0.45, 0.17], large: [0.33, 0.54, 0.2] }[c.variant] ?? [0.3, 0.45, 0.17];
      const [w, h, d] = dims;
      const body = c.m("body");
      const pk = c.m("pockets");
      const st = c.m("straps");
      const acc = c.m("accent");
      const pw = 0.35;
      const Rt = Math.min(0.07, d / 2 - 0.012);
      const rb = 0.03;
      const hx = (y) => w / 2 * (1 - 0.1 * smooth(0.5 * h, h, y));
      const bulge = (y, xn) => 0.028 * Math.pow(Math.max(0, Math.sin(PI * clamp(y / h))), 0.8) * (1 - xn * xn);
      const eTop = (y) => y > h - Rt ? Rt * (1 - Math.cos(Math.asin(clamp((y - (h - Rt)) / Rt)))) : 0;
      const rows = [[0, 0, true]];
      for (let k = 0; k <= 3; k++) {
        const q = -PI / 2 + k / 3 * (PI / 2);
        rows.push([rb * (1 - Math.cos(q)), rb * (1 + Math.sin(q)), false]);
      }
      for (let k = 1; k <= 8; k++) rows.push([0, lerp(rb, h - Rt, k / 8), false]);
      for (let k = 1; k <= 6; k++) {
        const q = k / 6 * (PI / 2);
        rows.push([Rt * (1 - Math.cos(q)), h - Rt + Rt * Math.sin(q), false]);
      }
      rows.push([0, h, true]);
      const bodyPt = (a, e, y) => {
        const xn = spow(Math.cos(a), pw);
        const zn = spow(Math.sin(a), pw);
        const hxp = Math.max(0, hx(y) - e);
        const hz = (zn > 0 ? d / 2 + bulge(y, xn) : d / 2) - e;
        return [hxp * xn, y, Math.max(0, hz) * zn];
      };
      b.add(
        surface(36, rows.length - 1, (u, v) => {
          const [e, y, col] = rows[Math.round(v * (rows.length - 1))];
          return col ? [0, y, 0] : bodyPt(u * PI * 2, e, y);
        }, { closedU: true, flip: true }),
        body
      );
      const frontZ = (x, y) => {
        const e = eTop(y);
        const hxp = Math.max(1e-4, hx(y) - e);
        const xn = clamp(Math.abs(x) / hxp, 0, 0.999);
        const ca = Math.pow(xn, 1 / pw);
        const zn = Math.pow(Math.sqrt(1 - ca * ca), pw);
        return (d / 2 + bulge(y, xn) - e) * zn;
      };
      const sideX = (z, y) => {
        const zn = clamp(Math.abs(z) / (d / 2), 0, 0.999);
        const sa = Math.pow(zn, 1 / pw);
        return hx(y) * Math.pow(Math.sqrt(1 - sa * sa), pw);
      };
      bx(b, w * 0.94, 0.05, d * 0.94, pk, [0, 0.025, 0], 0.02);
      const pockets = small ? "front" : c.param("pockets", "front");
      const fz = d / 2 + 0.02;
      let zipStart = 0.06;
      if (pockets !== "none") {
        const pwid = w * (small ? 0.6 : 0.74);
        const ph = h * (small ? 0.3 : 0.36);
        zipStart = 0.04 + ph + 0.02;
        const pocket = (cy, pw2, ph2, dep, z0) => {
          b.add(deform(rboxN(pw2, ph2, dep, Math.min(0.025, dep * 0.45), 4, 4, 1), (q) => {
            if (q.z > 0) q.z += 8e-3 * Math.cos(q.x / pw2 * PI) * Math.cos(q.y / ph2 * PI);
          }), pk, { p: [0, cy, z0] });
          const rim = [];
          const rr = Math.min(0.024, dep * 0.45);
          for (let k = 0; k < 28; k++) {
            const t = k / 28 * PI * 2;
            const cx = Math.cos(t);
            const cyy = Math.sin(t);
            rim.push([Math.sign(cx) * (pw2 / 2 - rr) + cx * rr * 0.96, cy + Math.sign(cyy) * (ph2 / 2 - rr) + cyy * rr * 0.96, z0 + dep / 2 - 4e-3]);
          }
          b.add(sweep(rim, 38e-4, { closed: true, seg: 48, radial: 5 }), st);
          const zy = cy + ph2 / 2 - 0.016;
          const zz = z0 + dep / 2 + 65e-4 * 0.9;
          b.add(sweep([[-pw2 / 2 + 0.022, zy - 2e-3, zz - 2e-3], [0, zy + 2e-3, zz + 15e-4], [pw2 / 2 - 0.022, zy - 2e-3, zz - 2e-3]], () => [65e-4, 16e-4], { seg: 12, radial: 6, section: flatSec, up: [0, 0, 1], caps: true }), "plastic.dark");
          b.add(rbox(0.014, 0.01, 6e-3, 2e-3), "metal.chrome", { p: [pw2 / 2 - 0.05, zy, zz + 2e-3] });
          b.add(rbox(0.01, 0.028, 4e-3, 2e-3), acc, { p: [pw2 / 2 - 0.05, zy - 0.019, zz + 4e-3], r: [0.12, 0, 0] });
        };
        pocket(0.04 + ph / 2, pwid, ph, 0.06, fz - 0.01);
        b.add(rbox(0.05, 0.03, 4e-3, 4e-3), acc, { p: [0, 0.04 + ph * 0.42, fz + 0.026] });
        if (pockets === "double") {
          const qw = w * 0.56;
          const qh = h * 0.16;
          pocket(0.06 + ph + qh / 2, qw, qh, 0.04, fz - 8e-3);
          zipStart = 0.06 + ph + qh + 0.015;
        }
      }
      if (!small) {
        const ins = 0.03;
        const X = hx(h - Rt) - ins;
        const rr = Rt - ins;
        const zip2 = [];
        for (let k = 0; k <= 4; k++) zip2.push([-X, lerp(zipStart, h - Rt, k / 4)]);
        for (let k = 1; k <= 6; k++) {
          const a = PI - k / 6 * (PI / 2);
          zip2.push([-X + rr + Math.cos(a) * rr - (rr - rr), h - Rt + Math.sin(a) * rr]);
        }
        for (let k = 1; k <= 3; k++) zip2.push([lerp(-X + rr, X - rr, k / 3), h - ins]);
        for (let k = 1; k <= 6; k++) {
          const a = PI / 2 - k / 6 * (PI / 2);
          zip2.push([X - rr + Math.cos(a) * rr, h - Rt + Math.sin(a) * rr]);
        }
        for (let k = 1; k <= 4; k++) zip2.push([X, lerp(h - Rt, zipStart, k / 4)]);
        const zip3 = zip2.map(([x, y]) => [x, y, frontZ(x, y) + 25e-4]);
        b.add(sweep(zip3, () => [45e-4, 22e-4], { seg: 90, radial: 6, section: flatSec, up: [0, 0, 1] }), acc);
        for (const sx of [-1, 1]) {
          const x = sx * 0.035;
          const y = h - ins;
          b.add(rbox(8e-3, 0.026, 4e-3, 2e-3), "plastic.dark", { p: [x, y - 0.012, frontZ(x, y - 0.012) + 6e-3] });
        }
      } else {
        const fw = hx(h) - Rt + 0.02;
        const fp = (x0, sv) => {
          const lim = (y2) => Math.min(1, (hx(y2) - eTop(y2) + 6e-3) / fw);
          const yAt = (sv2) => {
            const zb2 = -d / 2 + 0.035;
            const L0b = d / 2 - Rt - zb2;
            const L1b = PI / 2 * (Rt + 5e-3);
            const s2 = sv2 * (L0b + L1b + 0.1);
            if (s2 <= L0b) return h;
            if (s2 <= L0b + L1b) return h - Rt + Math.cos((s2 - L0b) / L1b * (PI / 2)) * (Rt + 5e-3);
            return h - Rt - (s2 - L0b - L1b);
          };
          const x = x0 * lim(yAt(sv));
          const zb = -d / 2 + 0.035;
          const z1 = d / 2 - Rt;
          const L0 = z1 - zb;
          const L1 = PI / 2 * (Rt + 5e-3);
          const L2 = 0.1;
          const s0 = sv * (L0 + L1 + L2);
          if (s0 <= L0) return [x, h + 5e-3, zb + s0];
          if (s0 <= L0 + L1) {
            const a = (s0 - L0) / L1 * (PI / 2);
            const y2 = h - Rt + Math.cos(a) * (Rt + 5e-3);
            return [x, y2, Math.max(z1 + Math.sin(a) * (Rt + 5e-3), frontZ(x, y2) + 5e-3)];
          }
          const y = h - Rt - (s0 - L0 - L1);
          return [x, y, frontZ(x, y) + 5e-3];
        };
        b.add(surface(8, 14, (u, v) => fp(lerp(-fw, fw, u) * (1 - 0.15 * v * v), v), { flip: true }), doubleSided(pk));
        const hem = [];
        for (let k = 0; k <= 8; k++) hem.push(fp(lerp(-fw, fw, k / 8) * 0.85, 1));
        b.add(sweep(hem, 3e-3, { seg: 16, radial: 5 }), pk);
        const yb = h - Rt - 0.1;
        b.add(sweep([fp(0, 0.75), [0, yb - 0.02, frontZ(0, yb - 0.02) + 68e-4], [0, yb - 0.06, frontZ(0, yb - 0.06) + 22e-4]], () => [0.012, 18e-4], { seg: 10, radial: 6, section: flatSec, up: [0, 0, 1], caps: true }), acc);
        b.add(rbox(0.032, 0.02, 7e-3, 3e-3), "plastic.dark", { p: [0, yb - 0.025, frontZ(0, yb - 0.025) + 6e-3] });
      }
      if (!small) {
        const hp = h * 0.3;
        for (const sgn of [-1, 1]) {
          const mp = (u, v, out = 0) => {
            const z = lerp(-0.78, 0.78, u) * (d / 2);
            const y = 0.035 + v * hp;
            const bul = 0.022 * Math.sin(PI * u) * smooth(0, 0.3, v) * (1 - 0.7 * smooth(0.65, 1, v)) + 3e-3 + out;
            return [sgn * (sideX(z, y) + bul), y, z];
          };
          const knit = (_x, y) => 0.66 + 0.1 * Math.sin(y * 95);
          b.add(tint(surface(18, 10, (u, v) => mp(u, v), { flip: sgn > 0 }), knit), doubleSided(pk));
          const band = [];
          for (let k = 0; k <= 12; k++) band.push(mp(k / 12, 1, 0));
          b.add(sweep(band, 34e-4, { seg: 24, radial: 6, caps: true }), acc);
        }
      }
      const gh = [[-0.035, h - 8e-3, -d * 0.2], [-0.025, h + 0.03, -d * 0.2], [0.025, h + 0.03, -d * 0.2], [0.035, h - 8e-3, -d * 0.2]];
      b.add(sweep(gh, () => [0.012, 4e-3], { seg: 12, radial: 8, section: flatSec, up: [0, 0, 1] }), st);
      b.mark("grip", [0, h + 0.028, -d * 0.2], gripRot([1, 0, 0], [0, 0, 1]));
      const bz = -d / 2;
      for (const sgn of [-1, 1]) {
        const pts = [[sgn * 0.05, h - 0.035, bz + 0.01], [sgn * 0.07, h * 0.78, bz - 0.032], [sgn * 0.09, h * 0.42, bz - 0.036], [sgn * (w / 2 - 0.04), h * 0.14, bz - 0.012], [sgn * (w / 2 - 0.035), 0.05, bz + 4e-3]];
        b.add(sweep(pts, () => [0.011, 0.03], { seg: 14, radial: 8, section: flatSec, up: [0, 0, 1], caps: "round" }), st);
        b.add(rbox(0.035, 0.012, 0.012, 3e-3), "plastic.dark", { p: [sgn * (w / 2 - 0.038), h * 0.16, bz - 0.022] });
      }
      bx(b, w * 0.7, h * 0.6, 0.02, st, [0, h * 0.5, bz + 4e-3], 8e-3);
      b.mark("inside", [0, 0.06, 0]);
      b.mark("top", [0, h + 0.03, 0]);
    }
  },
  gamingChair: {
    desc: "Gaming chair (configurable), 1.35 m: racing-style backrest with accent stripes and harness slots, bolstered seat, five-star base with casters, gas lift; optional headrest / lumbar pillows and armrests; recline state",
    category: "furniture",
    tags: ["gaming chair", "chair", "office chair", "racing", "esports", "configurator", "desk", "seat"],
    slots: { body: "paint.dark", accent: "paint.primary", frame: "metal.dark" },
    anchors: ["seat"],
    params: { armrests: "show armrests (default true)", headrest: "show head + lumbar pillows (default true)" },
    states: { recline: { desc: "backrest recline 0..1", default: 0, range: [0, 1], apply: (obj, v) => {
      const p = obj.getObjectByName("back");
      if (p) p.rotation.x = -0.1 - 0.45 * Number(v);
    } } },
    gallery: { white: { slots: { body: "paint.white", accent: "paint.secondary" }, params: { headrest: false }, state: { recline: 0.6 } } },
    build(c) {
      const b = c.b;
      const body = c.m("body");
      const acc = c.m("accent");
      const fr = c.m("frame");
      b.add(lathe([[0, 0.07], [0.045, 0.07], [0.05, 0.1], [0.035, 0.12], [0, 0.12]], 20, 40), fr);
      for (let i = 0; i < 5; i++) {
        const a = i / 5 * PI * 2 + PI / 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        b.add(rbox(0.05, 0.034, 0.3, 0.012), fr, { p: [ca * 0.17, 0.088, sa * 0.17], r: [0, Math.atan2(ca, sa), 0] });
        const ex = ca * 0.32;
        const ez = sa * 0.32;
        b.add(rod([ex, 0.08, ez], [ex, 0.06, ez], 8e-3, 8e-3, 6), "metal.chrome");
        b.add(rbox(0.04, 0.02, 0.05, 8e-3), "plastic.dark", { p: [ex, 0.058, ez], r: [0, Math.atan2(ca, sa), 0] });
        for (const s of [-1, 1]) b.add(faceX(cyl(0.028, 0.014, 14)), "rubber.black", { p: [ex + s * 8e-3 * Math.cos(Math.atan2(ca, sa)) - (s > 0 ? 0.014 : 0) * Math.cos(Math.atan2(ca, sa)), 0.028, ez - s * 8e-3 * Math.sin(Math.atan2(ca, sa)) + (s > 0 ? 0.014 : 0) * Math.sin(Math.atan2(ca, sa))], r: [0, Math.atan2(ca, sa), 0] });
      }
      b.add(lathe([[0.03, 0.12], [0.032, 0.18], [0.026, 0.2], [0.026, 0.27], [0.022, 0.29], [0, 0.29]], 18, 40), "plastic.dark");
      b.add(cyl(0.015, 0.12, 12), "metal.chrome", { p: [0, 0.28, 0] });
      bx(b, 0.22, 0.04, 0.26, fr, [0, 0.41, 0], 8e-3);
      b.add(cbox(0.13, 0.01, 0.022, 3e-3), fr, { p: [0.17, 0.405, 0.07], r: [0, -0.35, -0.05] });
      b.add(rbox(0.045, 0.022, 0.03, 8e-3), "plastic.dark", { p: [0.24, 0.4, 0.095], r: [0, -0.35, 0] });
      b.add(cbox(0.36, 0.03, 0.12, 6e-3), fr, { p: [0, 0.415, -0.15] });
      for (const s of [-1, 1]) {
        b.add(cbox(0.02, 0.05, 0.16, 5e-3), fr, { p: [s * 0.2, 0.435, -0.15], r: [0.25, 0, 0] });
        b.add(faceX(cyl(0.03, 0.03, 14)), fr, { p: [s > 0 ? 0.195 : -0.225, 0.48, -0.22] });
        b.add(faceX(cyl(0.018, 0.02, 10)), "plastic.dark", { p: [s > 0 ? 0.225 : -0.245, 0.48, -0.22] });
      }
      b.add(rboxN(0.38, 0.08, 0.46, 0.03, 2, 1, 2), body, { p: [0, 0.47, 0.01] });
      for (const s of [-1, 1]) {
        b.add(sweep([[s * 0.2, 0.47, -0.2], [s * 0.205, 0.49, 0], [s * 0.2, 0.5, 0.2]], (t) => [0.042, 0.042 + 5e-3 * t], { seg: 12, radial: 12, caps: "round" }), body);
        b.add(sweep([[s * 0.168, 0.511, -0.2], [s * 0.168, 0.512, 0], [s * 0.168, 0.514, 0.2]], 6e-3, { seg: 8, radial: 6, caps: "round" }), acc);
      }
      b.mark("seat", [0, 0.515, 0.02]);
      const back = b.part("back", { p: [0, 0.48, -0.22], r: [-0.1, 0, 0] });
      const outline = [[-0.2, 0], [0.2, 0], [0.18, 0.25], [0.26, 0.56], [0.15, 0.7], [0.17, 0.84], [0.12, 0.9], [-0.12, 0.9], [-0.17, 0.84], [-0.15, 0.7], [-0.26, 0.56], [-0.18, 0.25]];
      back.add(extrude(roundShape(outline, 0.05, 5), 0.08, { bevel: 0.02, bevelSegs: 2 }), body, { p: [0, 0.02, 0] });
      back.add(rboxN(0.24, 0.5, 0.03, 0.012, 1, 3, 1), body, { p: [0, 0.32, 0.06] });
      for (const s of [-1, 1]) {
        back.add(rbox(0.035, 0.52, 4e-3, 18e-4), acc, { p: [s * 0.14, 0.33, 0.0615] });
        back.add(rbox(0.05, 0.022, 4e-3, 9e-3), "ink", { p: [s * 0.075, 0.69, 0.0615] });
        back.add(sweep([[s * 0.21, 0.42, 0.04], [s * 0.2, 0.55, 0.05], [s * 0.14, 0.66, 0.05]], 0.012, { seg: 10, radial: 6, caps: "round" }), acc);
      }
      back.add(rbox(0.1, 0.06, 4e-3, 0.012), acc, { p: [0, 0.8, 0.0615] });
      for (const s of [-1, 1]) back.add(cbox(0.022, 0.3, 0.045, 6e-3), fr, { p: [s * 0.21, 0.13, -0.02] });
      back.add(extrude(roundShape(outline.map(([x, y]) => [x * 0.88, 0.04 + y * 0.92]), 0.04, 4), 0.01, { bevel: 4e-3 }), "plastic.dark", { p: [0, 0.02, -0.065] });
      if (c.param("headrest", true)) {
        back.add(rboxN(0.2, 0.085, 0.06, 0.03, 2, 1, 1), body, { p: [0, 0.74, 0.09] });
        back.add(rbox(0.06, 0.03, 4e-3, 8e-3), acc, { p: [0, 0.74, 0.121] });
        back.add(rboxN(0.28, 0.12, 0.07, 0.035, 2, 1, 1), body, { p: [0, 0.2, 0.105] });
        back.add(rbox(0.07, 0.035, 4e-3, 0.01), acc, { p: [0, 0.2, 0.141] });
      }
      if (c.param("armrests", true)) {
        for (const s of [-1, 1]) {
          b.add(rod([s * 0.08, 0.42, -0.02], [s * 0.255, 0.42, -0.02], 0.012, 0.012, 8), fr);
          bx(b, 0.03, 0.2, 0.05, "plastic.dark", [s * 0.26, 0.52, -0.02], 8e-3);
          bx(b, 0.075, 0.03, 0.26, "rubber.grip", [s * 0.26, 0.635, 0], 0.012);
        }
      }
    }
  },
  standingDesk: {
    desc: "Standing desk (configurable), 1.4 x 0.7 m: wooden top on a dual-column lifting frame with feet, control panel (screen + up/down), grommets, cable tray; height state sit 0.72 m to stand 1.18 m; mount0/1 = back corners (monitor clamps), mount2 = cable tray",
    category: "furniture",
    tags: ["standing desk", "desk", "sit stand", "office", "workstation", "configurator", "table"],
    variants: ["medium", "small", "large"],
    slots: { top: "wood.light", frame: "paint.dark", accent: "paint.primary" },
    anchors: ["top", "mount0", "mount1", "mount2", "lift"],
    states: { height: { desc: "desk height 0 (sit, 0.72 m) .. 1 (stand, 1.18 m)", default: 0, range: [0, 1], apply: (obj, v) => {
      const l = obj.getObjectByName("lift");
      if (l) l.position.y = 0.46 * Number(v);
    } } },
    gallery: { standing: { state: { height: 1 } }, small: { variant: "small", slots: { top: "paint.white", frame: "paint.white" } }, large: { variant: "large", slots: { top: "wood.dark" } } },
    build(c) {
      const b = c.b;
      const [W, D] = { small: [1.2, 0.6], medium: [1.4, 0.7], large: [1.6, 0.8] }[c.variant] ?? [1.4, 0.7];
      const fr = c.m("frame");
      const xs = W / 2 - 0.14;
      for (const s of [-1, 1]) {
        bx(b, 0.07, 0.04, D - 0.06, fr, [s * xs, 0.028, 0], 0.012);
        for (const z of [-1, 1]) b.add(cyl(0.016, 0.01, 10), "rubber.black", { p: [s * xs, 0, z * (D / 2 - 0.06)] });
        bx(b, 0.085, 0.55, 0.065, fr, [s * xs, 0.045 + 0.275, 0], 8e-3);
      }
      const lift = b.part("lift");
      for (const s of [-1, 1]) {
        lift.add(rbox(0.07, 0.61, 0.05, 6e-3), "metal.brushed", { p: [s * xs, 0.365, 0] });
        lift.add(rbox(0.06, 0.03, D - 0.12, 6e-3), fr, { p: [s * xs, 0.68, 0] });
      }
      lift.add(rbox(W - 0.32, 0.04, 0.05, 8e-3), fr, { p: [0, 0.65, 0] });
      const tg = rboxN(W, 0.025, D, 8e-3, 8, 1, 3);
      grain(tg, { axis: "x", strength: 0.12, scale: 26, ends: [-W / 2, W / 2] });
      lift.add(tg, c.m("top"), { p: [0, 0.7075, 0] });
      lift.mark("top", [0, 0.72, 0]);
      const cp = lift.at({ p: [W / 2 - 0.22, 0.68, D / 2 - 0.035] });
      cp.add(rbox(0.13, 0.026, 0.05, 8e-3), "plastic.dark");
      cp.add(rbox(0.036, 0.012, 2e-3, 2e-3), "glow.screen", { p: [-0.03, 0, 0.0255] });
      for (const [i, dx] of [0.02, 0.045].entries()) cp.add(rbox(0.018, 0.012, 6e-3, 4e-3), i ? c.m("accent") : "plastic.grey", { p: [dx, 0, 0.025] });
      for (const s of [-1, 1]) {
        const p = [s * (W / 2 - 0.15), 0.72, -D / 2 + 0.07];
        lift.add(lathe([[0.022, 0], [0.03, 0], [0.03, 3e-3], [0.022, 3e-3]], 18, 30), "plastic.dark", { p });
        lift.add(cyl(0.022, 2e-3, 18), "ink", { p: [p[0], 0.7195, p[2]] });
        lift.mark(s < 0 ? "mount0" : "mount1", [s * (W / 2 - 0.3), 0.72, -D / 2 + 0.03]);
      }
      const tray = lift.at({ p: [0, 0.6, -D / 2 + 0.12] });
      tray.add(rbox(W * 0.6, 6e-3, 0.1, 2e-3), fr);
      tray.add(rbox(W * 0.6, 0.06, 6e-3, 2e-3), fr, { p: [0, 0.03, -0.05] });
      tray.add(rbox(W * 0.6, 0.03, 6e-3, 2e-3), fr, { p: [0, 0.015, 0.05] });
      for (const s of [-1, 1]) tray.add(rbox(0.02, 0.04, 6e-3, 2e-3), fr, { p: [s * W * 0.25, 0.06, -0.05] });
      tray.add(sweep([[-0.2, 0.012, 0], [0, 0.02, 0.01], [0.25, 0.01, -0.01]], 7e-3, { seg: 10, radial: 6 }), "rubber.black");
      lift.mark("mount2", [0, 0.61, -D / 2 + 0.12]);
    }
  },
  petPen: {
    desc: "Pet pen, 1.3 m octagonal wire playpen (0.64 m tall) with corner posts and ball caps, a hinged door panel with latch (open state), padded floor mat, pet bed, water bowl and a ball; inside = floor centre",
    category: "shop",
    tags: ["pet pen", "playpen", "dog", "puppy", "cat", "pet shop", "enclosure", "kennel"],
    slots: { frame: "paint.dark", floor: "fabric.secondary", accent: "paint.accent", bed: "fabric.primary" },
    anchors: ["inside"],
    budget: "large",
    states: { open: { desc: "door open 0..1", default: 0, range: [0, 1], apply: (obj, v) => {
      const d = obj.getObjectByName("door");
      if (d) d.rotation.y = -1.7 * Number(v);
    } } },
    gallery: { open: { state: { open: 1 } } },
    build(c) {
      const b = c.b;
      const fr = c.m("frame");
      const acc = c.m("accent");
      const R = 0.653;
      const H = 0.6;
      const corner = (k) => {
        const a = PI / 8 + k * PI / 4;
        return [Math.cos(a) * R, 0, Math.sin(a) * R];
      };
      const panel = (f, len) => {
        for (const y of [0.03, H]) f.add(rod([0.012, y, 0], [len - 0.012, y, 0], 8e-3, 8e-3, 8), fr);
        f.add(rod([0.012, H * 0.5, 0], [len - 0.012, H * 0.5, 0], 6e-3, 6e-3, 6), fr);
        const n = Math.round(len / 0.06);
        for (let i = 1; i < n; i++) {
          const x = len * i / n;
          f.add(rod([x, 0.03, 0], [x, H, 0], 45e-4, 45e-4, 6), fr);
        }
      };
      for (let k = 0; k < 8; k++) {
        const a = corner(k);
        const e = corner(k + 1);
        const len = Math.hypot(e[0] - a[0], e[2] - a[2]);
        const ang = -Math.atan2(e[2] - a[2], e[0] - a[0]);
        b.add(rod([a[0], 0, a[2]], [a[0], H + 0.03, a[2]], 0.01, 0.01, 8), fr);
        b.add(sphere(0.016, 10, 8), acc, { p: [a[0], H + 0.04, a[2]] });
        b.add(cyl(0.02, 8e-3, 10), "rubber.black", { p: [a[0], 0, a[2]] });
        if (k === 1) {
          const door = b.part("door", { p: [a[0], 0, a[2]], r: [0, ang, 0] });
          panel(door, len);
          door.add(rod([0.012, 0.03, 0], [0.012, H, 0], 6e-3, 6e-3, 6), fr);
          door.add(rod([len - 0.014, 0.03, 0], [len - 0.014, H, 0], 6e-3, 6e-3, 6), fr);
          door.add(rbox(0.03, 0.05, 0.03, 6e-3), acc, { p: [len - 0.03, H * 0.75, 0.01] });
          door.mark("hinge");
        } else {
          panel(b.at({ p: [a[0], 0, a[2]], r: [0, ang, 0] }), len);
        }
      }
      const oct = [];
      for (let k = 0; k < 8; k++) {
        const p = corner(k);
        oct.push([p[0] * 0.96, -p[2] * 0.96]);
      }
      b.add(extrude(roundShape(oct, 0.03), 0.014, { bevel: 4e-3 }).rotateX(-PI / 2), c.m("floor"), { p: [0, 0.011, 0] });
      const bed = b.at({ p: [-0.22, 0.018, -0.2] });
      bed.add(torus(0.17, 0.05, 8, 24).rotateX(PI / 2).scale(1, 1, 0.8), c.m("bed"), { p: [0, 0.05, 0] });
      bed.add(cyl(0.18, 0.04, 24), "fabric.light", { p: [0, 0, 0] });
      const bw = vessel(b.at({ p: [0.28, 0.018, -0.18] }), { profile: "bowl", h: 0.06, r: 0.09, look: "metal.steel", anchors: false });
      void bw;
      b.add(cyl(0.07, 2e-3, 20), "liquid.water", { p: [0.28, 0.06, -0.18] });
      b.add(sphere(0.035, 12, 8), acc, { p: [0.15, 0.053, 0.2] });
      b.add(torus(0.035, 4e-3, 4, 16).rotateX(0.4), "paint.white", { p: [0.15, 0.053, 0.2] });
      b.mark("inside", [0, 0.025, 0]);
    }
  }
};
export {
  buildSneaker,
  gemGeo,
  lib33b
};
