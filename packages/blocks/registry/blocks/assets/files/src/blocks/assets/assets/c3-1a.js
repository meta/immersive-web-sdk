/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Path } from "@iwsdk/core";
import { crease, lathe, rbox, rod } from "../core.js";
import { aim, basis, gripRot } from "../builder.js";
import { cyl, extrude, grain, roundShape, sphere, sweep, torus } from "../geo.js";
import { M, tint } from "../look.js";
import { blade } from "../parts/blade.js";
import { handle } from "../parts/handle.js";
import { head } from "../parts/head.js";
import { vessel } from "../parts/vessel.js";
const PI = Math.PI;
const TAU = PI * 2;
const GRIP = gripRot([0, 1, 0], [0, 0, 1]);
const ov = (a, b) => () => [a, b];
function zcyl(r, h, seg = 16, rTop = r) {
  return cyl(r, h, seg, rTop).translate(0, -h / 2, 0).rotateX(PI / 2);
}
function xcyl(r, h, seg = 16) {
  return cyl(r, h, seg).translate(0, -h / 2, 0).rotateZ(PI / 2);
}
function sleeve(b, y0, y1, r, look, ox = 1, ribs = 0) {
  const pts = [
    [0, y0],
    [r * 1.1, y0],
    [r * 1.2, y0 + r * 0.4],
    [r * 1.12, y0 + r * 1.3]
  ];
  const a = y0 + r * 1.8;
  const z = y1 - r * 1.2;
  const n = Math.max(2, ribs * 2);
  for (let i = 0; i <= n; i++) pts.push([r * (ribs && i % 2 ? 0.97 : 1.03), a + (z - a) * i / n]);
  pts.push([r * 1.07, y1 - r * 0.45], [r * 0.95, y1], [r * 0.8, y1 + 5e-4]);
  b.add(lathe(pts, 16, 40).scale(ox, 1, 1), look);
}
function band(b, y0, y1, r0, r1, look, ox = 1, seg = 24) {
  b.add(
    smoothLathe(
      [
        [r0 * 0.8, y0 + 1e-3],
        [r0 * 0.97, y0],
        [r0, y0 + 12e-4],
        [r1, y1 - 12e-4],
        [r1 * 0.97, y1],
        [r1 * 0.8, y1 - 1e-3]
      ],
      seg
    ).scale(ox, 1, 1),
    look
  );
}
function smoothLathe(pts, seg = 24) {
  const g = lathe(pts, seg, 0);
  g.deleteAttribute("uv");
  const out = g.toNonIndexed();
  g.dispose();
  return out;
}
function handleK(t, knob = true) {
  const swell = knob ? 1 + 0.22 * Math.exp(-Math.pow(t / 0.07, 2)) : 1;
  return swell * (1 + 0.06 * Math.sin(PI * Math.min(1, t * 1.2))) * (1 - 0.12 * t);
}
function buttCap(b, len, r, y1, look, ox, knob = true) {
  const k0 = handleK(0, knob);
  const k1 = handleK(y1 / len, knob);
  b.add(
    lathe(
      [
        [0, -r * 0.2],
        [r * k0 * 0.9, -r * 0.2],
        [r * k0 * 1.08, r * 0.15],
        [r * Math.max(k0, k1) * 1.07, y1 * 0.4],
        [r * k1 * 1.08, y1 - 12e-4],
        [r * k1 * 1.04, y1],
        [r * k1 * 0.8, y1 - 1e-3]
      ],
      24,
      40
    ).scale(1, 1, ox),
    look
  );
}
function hairTuft(type, w, d, len, splay, o = {}) {
  const r = w / 2;
  let prof = type === "paint" ? [[0, 0], [r, 0], [r * (1.03 + splay * 0.5), len * 0.2], [r * (1.06 + splay), len * 0.45], [r * 0.82, len * 0.7], [r * 0.55, len * 0.86], [r * 0.12, len * 0.98], [0, len]] : [[0, 0], [r, 0], [r * (1.02 + splay * 0.5), len * 0.25], [r * (1.04 + splay), len * 0.5], [r * (1 + splay * 1.3), len * 0.88], [r * (0.9 + splay), len * 0.96], [r * 0.6, len], [0, len]];
  if (o.coat) {
    const y0 = len * o.coat.from;
    const at = (y) => {
      for (let i = 2; i < prof.length; i++) {
        if (y <= prof[i][1]) {
          const [r0, ya] = prof[i - 1];
          const [r1, yb] = prof[i];
          return r0 + (r1 - r0) * (y - ya) / Math.max(1e-9, yb - ya);
        }
      }
      return 0;
    };
    const g0 = 1 + o.coat.grow;
    const pts = [[0, y0], [at(y0) * 0.97, y0]];
    for (let i = 1; i <= 6; i++) {
      const y = y0 + (len - y0) * i / 7;
      pts.push([at(y) * g0 + 2e-4, y]);
    }
    pts.push([r * (type === "paint" ? 0.08 : 0.5) * g0, len + 6e-4], [0, len + 8e-4]);
    prof = pts;
  }
  const seg = o.seg ?? 32;
  const g = lathe(prof, seg, 0);
  const n = o.ridges ?? 16;
  const amp = o.amp ?? 0.07;
  const sd = o.seed ?? 3;
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const y = p.getY(i);
    const a = Math.atan2(z, x);
    const k = Math.min(1, y / len);
    const rid = 0.5 + 0.35 * Math.sin(a * n + sd) + 0.15 * Math.sin(a * n * 2.7 + sd * 3);
    const f = 1 + amp * k * k * (rid - 0.5) * 2;
    let ny = y;
    if (k > 0.8) ny -= len * 0.05 * ((k - 0.8) / 0.2) * (0.5 + 0.5 * Math.sin(a * n * 1.5 + sd * 5));
    if (o.coat && y < len * (o.coat.from + 0.02) && Math.hypot(x, z) > 1e-6) ny -= len * 0.14 * Math.pow(Math.max(0, Math.sin(a * 5 + sd)), 3);
    if (o.slant) ny += x / r * o.slant * len * k;
    const zt = o.taperZ ? 1 - o.taperZ * k : 1;
    p.setXYZ(i, x * f, ny, z * f * zt);
  }
  if (type === "flat") g.scale(1, 1, d / w);
  const out = crease(g, 75);
  if (o.coat) return out;
  return tint(out, (x, y, z) => {
    const a = Math.atan2(z * (type === "flat" ? w / d : 1), x);
    const s = Math.sin(a * 37 + sd) * 0.5 + Math.sin(a * 91 + sd * 3) * 0.5;
    return (1 - 0.22 * (0.5 + 0.5 * s)) * (0.62 + 0.38 * Math.min(1, y / (len * 0.35)));
  });
}
function tuftMassZ(b, L, t, len, look) {
  const g = hairTuft("flat", L, t, len, 0.12, { ridges: 64, amp: 0.06, seed: 9, seg: 48, slant: 0.12 });
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) * (1 + 0.6 * Math.min(1, Math.max(0, p.getY(i) / len))));
  crease(g, 75);
  g.rotateY(PI / 2);
  b.add(g, look);
}
function bristleComb(b, o) {
  const nx = Math.max(2, Math.round(o.w / o.pitch));
  const nz = Math.max(1, Math.round(o.d / o.pitch));
  const px = o.w / nx;
  const pz = o.d / nz;
  const core = o.core ?? 0.55;
  const cg = rbox(o.w * 0.98, o.len * core, o.d * 0.96, Math.min(o.d, o.w) * 0.08);
  tint(cg, (_x, y) => 0.55 + 0.25 * Math.min(1, (y + o.len * core * 0.5) / (o.len * core)));
  b.add(cg, o.look, { p: [0, o.len * core / 2, 0] });
  let sd = (o.seed ?? 3) * 7919 + 13;
  const rnd = () => {
    sd = (sd * 9301 + 49297) % 233280;
    return sd / 233280;
  };
  const fan = o.fan ?? 0.08;
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nz; j++) {
      const u = nx > 1 ? i / (nx - 1) * 2 - 1 : 0;
      const v = nz > 1 ? j / (nz - 1) * 2 - 1 : 0;
      const x = -o.w / 2 + (i + 0.5) * px;
      const z = -o.d / 2 + (j + 0.5) * pz;
      const L = o.len * (0.95 + 0.05 * rnd());
      const g = cyl(Math.SQRT1_2 * 1.08, L, 4, Math.SQRT1_2 * 0.78).rotateY(PI / 4).scale(px, 1, pz);
      tint(g, (_x, y) => 0.6 + 0.4 * Math.min(1, y / (L * 0.6)) - 0.06 * ((i + j) % 2));
      b.add(g, o.look, { p: [x, 0, z], r: [v * fan * 0.5, 0, -u * fan] });
    }
}
function hammerHead(b, type, L, look, face) {
  const r = L * 0.15;
  const eye = lathe([[0, -r * 1.25], [r * 0.95, -r * 1.25], [r * 1.12, -r * 1.05], [r * 1.12, r * 1.05], [r * 0.95, r * 1.25], [0, r * 1.25]], 20, 40).scale(0.78, 1, 1);
  b.add(eye, look);
  const neck = lathe([[0, 0], [r * 1, 0], [r * 0.8, L * 0.12], [r * 0.78, L * 0.24], [r * 0.95, L * 0.38], [r * 1.04, L * 0.43], [r * 0.9, L * 0.45], [0, L * 0.45]], 22, 40).rotateX(PI / 2);
  b.add(neck, look, { p: [0, 0, r * 0.6] });
  const zf = r * 0.6 + L * 0.45;
  b.add(lathe([[0, 0], [r * 0.9, 0], [r * 0.9, 15e-4], [0, 25e-4]], 22, 40).rotateX(PI / 2), face, { p: [0, 0, zf - 5e-4] });
  if (type === "claw") {
    for (const s of [-1, 1]) {
      b.add(
        sweep(
          [
            [s * r * 0.2, r * 0.15, -r * 0.5],
            [s * r * 0.3, -r * 0.1, -L * 0.22],
            [s * r * 0.36, -r * 0.75, -L * 0.38],
            [s * r * 0.4, -r * 1.6, -L * 0.48]
          ],
          (u) => [r * 0.78 * (1 - u * 0.62), r * 0.36 * (1 - u * 0.3)],
          { seg: 14, radial: 10, caps: [true, "round"], up: [1, 0, 0] }
        ),
        look
      );
    }
  } else if (type === "ballPeen") {
    b.add(lathe([[0, 0], [r * 0.95, 0], [r * 0.66, L * 0.1], [r * 0.6, L * 0.17], [0, L * 0.17]], 22, 40).rotateX(-PI / 2), look, { p: [0, 0, -r * 0.6] });
    b.add(sphere(r * 0.86, 24, 16), look, { p: [0, 0, -r * 0.6 - L * 0.17 - r * 0.62] });
  } else {
    const z0 = -r * 0.5;
    const z1 = -r * 0.6 - L * 0.4;
    const wedge = plate(
      [
        [z0, -r * 1.15],
        [z0, r * 1.15],
        [z0 - L * 0.1, r * 1.05],
        [z1 + 3e-3, 45e-4],
        [z1 + 3e-3, -45e-4],
        [z0 - L * 0.1, -r * 1.05]
      ],
      r * 1.5,
      [2e-3, 2e-3, 4e-3, 1e-3, 1e-3, 4e-3],
      [],
      15e-4
    );
    b.add(wedge, look, { r: [0, -PI / 2, 0] });
    b.add(xcyl(52e-4, r * 1.46, 14), face, { p: [0, 0, z1 + 35e-4] });
  }
  return [0, 0, zf];
}
function endGrain(b, rh, zf, s, look) {
  const g = lathe([[0, -4e-4], [rh * 0.9, 0], [rh * 0.86, 6e-4], [0, 6e-4]], 28, 60).rotateX(s * PI / 2);
  tint(g, (x, y) => 0.86 + 0.14 * Math.sin(Math.hypot(x, y) * 900 + Math.sin(Math.atan2(y, x) * 3) * 1.5));
  b.add(g, look, { p: [0, 0, s * zf] });
}
function plate(pts, t, radius, holes = [], bevel = Math.min(15e-4, t * 0.25)) {
  const s = roundShape(pts, radius, 3);
  for (const h of holes) {
    const p = new Path();
    if (typeof h[0] === "number") {
      const [x, y, r] = h;
      p.absarc(x, y, r, 0, TAU, true);
    } else {
      const poly = h;
      p.moveTo(poly[0][0], poly[0][1]);
      for (let i = 1; i < poly.length; i++) p.lineTo(poly[i][0], poly[i][1]);
      p.closePath();
    }
    s.holes.push(p);
  }
  return extrude(s, t, { bevel, bevelSegs: 1, curveSegs: 8, deg: 35 });
}
function strip(pts, a, b, up, seg = 12) {
  return sweep(pts, ov(a, b), { seg, radial: 8, caps: true, up });
}
function sledgeHead(b, L, look, face, polish) {
  const r = L * 0.2;
  b.add(rbox(r * 1.6, r * 2.4, r * 2.2, r * 0.25), look);
  for (const s of [-1, 1]) {
    const neck = lathe([[0, 0], [r * 0.95, 0], [r * 0.72, L * 0.18], [r * 0.9, L * 0.38], [r * 1.02, L * 0.43], [r * 0.9, L * 0.45], [0, L * 0.45]], 16, 40).rotateX(s * PI / 2);
    b.add(neck, look, { p: [0, 0, s * r * 0.6] });
    const disc = lathe([[0, 0], [r * 0.98, 0], [r * 0.98, 2e-3], [0, 3e-3]], 16, 40).rotateX(s * PI / 2);
    b.add(disc, face, { p: [0, 0, s * (r * 0.6 + L * 0.45 - 5e-4)] });
    bevelRim(b, r * 0.6 + L * 0.45, r, s, polish);
  }
  b.mark("strike", [0, 0, r * 0.6 + L * 0.45]);
}
function bevelRim(b, zf, r, s, look) {
  const g = lathe([[r * 0.8, -4e-3], [r * 0.9, -0.011], [r * 1.035, -0.011], [r * 1.05, -6e-3], [r * 1, -15e-4], [r * 0.9, 6e-4], [r * 0.84, 12e-4], [r * 0.8, 12e-4], [r * 0.8, -4e-3]], 22, 35).rotateX(s * PI / 2);
  b.add(g, look, { p: [0, 0, s * zf] });
}
function curvedSaw(b, base, S, W0, body, edge) {
  const bend = 0.27;
  const n = 40;
  const C = [[base[0], base[1]]];
  const th = [0];
  for (let i = 1; i <= n; i++) {
    const s02 = S * (i - 0.5) / n;
    const a = bend * Math.pow(s02 / S, 1.25);
    const [pz, py] = C[i - 1];
    C.push([pz + Math.sin(a) * (S / n), py + Math.cos(a) * (S / n)]);
    th.push(bend * Math.pow(i / n, 1.25));
  }
  const at = (s) => {
    const f = Math.min(n, Math.max(0, s / S * n));
    const i = Math.min(n - 1, Math.floor(f));
    const k = f - i;
    const c = [C[i][0] + (C[i + 1][0] - C[i][0]) * k, C[i][1] + (C[i + 1][1] - C[i][1]) * k];
    const a = th[i] + (th[i + 1] - th[i]) * k;
    return { c, nz: Math.cos(a), ny: -Math.sin(a) };
  };
  const width = (s) => W0 * (1 - 0.42 * (s / S));
  const off = (s, d) => {
    const { c, nz, ny } = at(s);
    return [c[0] + nz * d, c[1] + ny * d];
  };
  const toothLine = (s) => width(s) * 0.55;
  const backPts = [];
  const sHook = S - 0.045;
  for (let i = 0; i <= 18; i++) {
    const s = sHook * i / 18;
    backPts.push(off(s, -width(s) * 0.45));
  }
  for (let i = 1; i <= 8; i++) {
    const u = i / 8;
    const s = sHook + (S - sHook) * Math.sin(u * PI / 2);
    const d = -width(s) * 0.45 * Math.cos(u * PI / 2) + (toothLine(s) + 5e-3) * (1 - Math.cos(u * PI / 2));
    backPts.push(off(s, d));
  }
  const hook = off(S - 6e-3, toothLine(S) + 5e-3);
  const pitch = 75e-4;
  const s0 = 0.012;
  const s1 = S - 0.022;
  const teeth = [];
  for (let s = s0; s < s1 - pitch; s += pitch) {
    teeth.push(off(s, toothLine(s)));
    teeth.push(off(s + pitch * 0.3, toothLine(s) + 6e-3));
  }
  teeth.push(off(s1, toothLine(s1)));
  const bandD = (s) => toothLine(s) - 95e-4;
  const bandPts = [];
  for (let i = 0; i <= 14; i++) {
    const s = s0 + (s1 - s0) * i / 14;
    bandPts.push(off(s, bandD(s)));
  }
  const bodyPts = [...backPts, hook, off(S - 0.014, toothLine(S - 0.014)), off(s1, toothLine(s1)), ...bandPts.slice().reverse(), off(s0, toothLine(s0)), off(0, toothLine(0))];
  const stripPts = [...bandPts, ...teeth.slice().reverse()];
  const R = [0, -PI / 2, 0];
  b.add(plate(bodyPts, 24e-4, 0, [], 5e-4), body, { r: R });
  b.add(plate(stripPts, 3e-3, 0, [], 6e-4), edge, { r: R });
  const sm = S * 0.5;
  const m = at(sm);
  const e = off(sm, toothLine(sm) + 3e-3);
  const tp = hook;
  return {
    edge: [0, e[1], e[0]],
    edgeDir: [0, m.ny, m.nz],
    tip: [0, tp[1], tp[0]],
    back: (s) => {
      const q = off(s, -width(s) * 0.45);
      return [0, q[1], q[0]];
    }
  };
}
function scissorBlade(len, w, t) {
  const pts = [
    [-w * 0.85, 0],
    [w * 0.18, 0],
    [w * 0.13, len * 0.25],
    [w * 0.06, len * 0.8],
    [w * 0.02, len],
    [-w * 0.3, len * 0.86],
    [-w * 0.78, len * 0.48],
    [-w * 0.9, len * 0.14]
  ];
  const g = extrude(roundShape(pts, [w * 0.1, w * 0.04, 0, 0, w * 0.03, w * 0.35, w * 0.45, w * 0.1], 3), t, {
    bevel: t * 0.2,
    bevelSegs: 1,
    curveSegs: 6,
    deg: 30,
    warp: (v) => {
      v.z *= 1 - 0.5 * (v.x + w * 0.9) / (w * 1.08);
    }
  });
  return tint(g, (x) => 0.78 + 0.22 * (x + w * 0.9) / (w * 1.08));
}
function strawBundle(b, w, d, len, look, cord, seed) {
  const n = 44;
  const g = lathe([[0, 0], [0.03, 0], [w * 0.2, len * 0.3], [w * 0.36, len * 0.65], [w * 0.46, len * 0.88], [w * 0.5, len], [w * 0.4, len * 0.985], [w * 0.22, len * 0.955], [0, len * 0.94]], n, 0);
  let sd = seed * 7919 + 13;
  const jag = Array.from({ length: n + 1 }, () => {
    sd = (sd * 9301 + 49297) % 233280;
    return sd / 233280;
  });
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const x = p.getX(i);
    const z = p.getZ(i);
    const a = Math.atan2(z, x);
    const k = Math.round((a + PI) / TAU * n) % n;
    const t = Math.min(1, y / len);
    let f = 1 + 0.07 * t * (Math.sin(a * 31 + seed) * 0.6 + Math.sin(a * 67 + seed * 2) * 0.4);
    let ny = y;
    if (y > len * 0.8) {
      const e = (y - len * 0.8) / (len * 0.2);
      ny = y + (k % 2 ? 0.06 : -0.03) * len * e + (jag[k] - 0.5) * len * 0.08 * e;
      f *= 1 + (k % 2 ? 0.07 : -0.02) * e;
    }
    p.setXYZ(i, x * f, ny, z * f);
  }
  g.scale(1, 1, d / w);
  const out = crease(g, 60);
  tint(out, (x, y, z) => 0.8 + 0.2 * Math.sin(Math.atan2(z * (w / d), x) * 29 + y * 23) * (0.6 + 0.4 * Math.sin(y * 71)));
  b.add(out, look);
  for (const y of [len * 0.07, len * 0.14, len * 0.21]) {
    const r = 0.03 + (w * 0.2 - 0.03) * (y / (len * 0.3));
    b.add(torus(r * 1.04, 45e-4, 6, 28).scale(1, d / w, 1), cord, { p: [0, y, 0], r: [PI / 2, 0, 0] });
  }
}
const setVisible = (obj, name, v) => {
  const o = obj.getObjectByName(name);
  if (o) o.visible = v;
};
const INKS = { black: 1974310, red: 13971498, blue: 2842576, green: 2792012, orange: 15698466, purple: 8080324 };
const SPRAY = {
  red: 14169132,
  orange: 15762468,
  yellow: 15909424,
  green: 3450963,
  blue: 2909398,
  purple: 9064392,
  black: 2763826,
  white: 15658730
};
const MALLETS = {
  wood: { len: 0.27, r: 0.013, H: 0.13 },
  rubber: { len: 0.27, r: 0.013, H: 0.12 },
  sledge: { len: 0.95, r: 0.026, H: 0.3 },
  gongBeater: { len: 0.32, r: 75e-4, H: 0.035 }
};
const SCISSORS = {
  craft: { L: 0.088, W: 0.011, a: [0.0148, -0.045, 0.0118, 0.017], b: [-0.0148, -0.045, 0.0118, 0.017], tube: 38e-4 },
  tailor: { L: 0.14, W: 0.016, a: [0.024, -0.064, 0.017, 0.03], b: [-0.02, -0.054, 0.0125, 0.016], tube: 45e-4 },
  barber: { L: 0.092, W: 9e-3, a: [0.015, -0.044, 0.0105, 0.0125], b: [-0.015, -0.044, 0.0105, 0.0125], tube: 32e-4 }
};
const lib31a = {
  hammer: {
    desc: "Hammer, 33 cm: claw hammer (hickory handle, split claw at the back) or ball-peen (fibreglass handle, rubber grip); strike face +Z, `claw` = claw / peen end",
    category: "tools",
    tags: ["hammer", "claw hammer", "ball peen", "nail", "carpentry", "workshop", "excavation", "tool"],
    variants: ["claw", "ballPeen"],
    slots: { handle: "wood.light", head: "metal.dark", face: "metal.steel", grip: "rubber.grip" },
    anchors: ["grip", "strike", "claw"],
    tool: { shape: "stick", forward: [0, 1, 0] },
    heroScale: 1.2,
    gallery: { ballPeen: { variant: "ballPeen" } },
    build(c) {
      const claw = c.variant !== "ballPeen";
      const len = 0.3;
      const r = 0.0135;
      const oval = 0.72;
      const hb = c.b.at({ p: [0, r * 1.25 * oval, 0] });
      handle(hb, { type: "straight", len, r, oval, look: claw ? c.m("handle") : c.m("handle", "paint.primary"), knob: claw, at: 0.28 });
      if (claw) buttCap(hb, len, r, len * 0.07, c.m("grip", "lacquer.black"), oval);
      else sleeve(hb, -r * 0.6, len * 0.46, r * 1.08, c.m("grip"), oval, 6);
      const H = 0.125;
      const hp = hb.at({ p: [0, len - 0.012, 0] });
      const st = hammerHead(hp, claw ? "claw" : "ballPeen", H, c.m("head"), c.m("face"));
      hp.mark("strike", st);
      if (claw) hp.mark("claw", [0, -H * 0.15 * 1.6, -H * 0.48]);
      else hb.mark("claw", [0, len - 0.012, -H * 0.15 * 0.6 - H * 0.17 - H * 0.15 * 1.48], aim([0, 0, -1]));
    }
  },
  smithHammer: {
    desc: "Blacksmith's hammer: cross-peen forging hammer (36 cm) or two-handed sledge (85 cm, grip2); forged black head, bright strike face +Z",
    category: "tools",
    tags: ["hammer", "blacksmith", "forge", "anvil", "sledgehammer", "cross peen", "medieval"],
    variants: ["crossPeen", "sledge"],
    slots: { handle: "wood.mid", head: "metal.iron", face: "metal.steel", polish: "metal.brushed", dip: "paint.accent" },
    anchors: ["grip", "strike"],
    tool: { shape: "stick", forward: [0, 1, 0], twoHanded: "grip2" },
    heroScale: 1.1,
    gallery: { sledge: { variant: "sledge" } },
    build(c) {
      const sl = c.variant === "sledge";
      const len = sl ? 0.8 : 0.34;
      const r = sl ? 0.0245 : 0.0145;
      const oval = 0.75;
      const H = sl ? 0.235 : 0.13;
      const hb = c.b.at({ p: [0, r * 1.25 * oval, 0] });
      handle(hb, { type: "straight", len, r, oval, look: c.m("handle"), at: sl ? 0.12 : 0.3 });
      buttCap(hb, len, r, len * 0.07, c.m("dip"), oval);
      const hy = len - (sl ? 0.036 : 0.016);
      if (sl) sledgeHead(hb.at({ p: [0, hy, 0] }), H, c.m("head"), c.m("face"), c.m("polish"));
      else {
        const hp = hb.at({ p: [0, hy, 0] });
        hp.mark("strike", hammerHead(hp, "crossPeen", H, c.m("head"), c.m("face")));
        const pr = H * 0.15;
        bevelRim(hp, pr * 0.6 + H * 0.45, pr, 1, c.m("polish"));
      }
      const ey = hy + H * (sl ? 0.2 * 1.2 : 0.15 * 1.25);
      hb.add(rbox(r * 0.42, 6e-3, r * 1.75, 15e-4), c.m("face"), { p: [0, ey, 0] });
      hb.add(rbox(r * 1, 5e-3, r * 0.28, 12e-4), c.m("face"), { p: [0, ey + 6e-4, 0] });
      if (sl) hb.mark("grip2", [0, len * 0.62, 0], GRIP);
    }
  },
  rockHammer: {
    desc: "Geologist's rock hammer, 33 cm: one-piece steel with a moulded grip, square strike face +Z and a pick (or chisel) at the back (`tip`); dig / excavation tool",
    category: "tools",
    tags: ["rock hammer", "pick", "geology", "excavation", "dinosaur", "fossil", "archaeology", "chisel"],
    variants: ["pick", "chisel"],
    slots: { steel: "metal.steel", shaft: "metal.dark", grip: "rubber.accent", face: "metal.chrome" },
    anchors: ["grip", "strike", "tip"],
    tool: { shape: "stick", forward: [0, 1, 0] },
    heroScale: 1.2,
    gallery: { chisel: { variant: "chisel" } },
    build(c) {
      const b = c.b;
      const len = 0.29;
      const r = 95e-4;
      const steel = c.m("steel");
      b.add(sweep([[0, 6e-3, 0], [0, len * 0.5, 0], [0, len, 0]], (t) => [r * 1.25 * (1 - 0.2 * t), r * 0.75 * (1 - 0.15 * t)], { seg: 6, radial: 10, caps: [true, false], up: [0, 0, 1] }), c.m("shaft"));
      sleeve(b, 1e-3, 0.14, r * 1.32, c.m("grip"), 0.7, 7);
      const y = len + 8e-3;
      b.add(lathe([[r * 0.95, len - 0.032], [r * 1.18, len - 0.027], [r * 1.22, len - 0.02], [r * 1.5, len - 0.012], [r * 1.5, len - 9e-3]], 12, 40).scale(0.7, 1, 1.1), steel);
      b.add(rbox(0.024, 0.038, 0.034, 6e-3), steel, { p: [0, y, 0] });
      b.add(rbox(0.026, 0.028, 0.04, 5e-3), steel, { p: [0, y, 0.03] });
      b.add(rbox(0.03, 0.03, 0.01, 4e-3), steel, { p: [0, y, 0.047] });
      b.add(rbox(0.027, 0.027, 4e-3, 15e-4), c.m("face"), { p: [0, y, 0.0515] });
      b.mark("strike", [0, y, 0.0535]);
      let tip;
      if (c.variant === "chisel") {
        const pts = [[0, y, -0.012], [0, y, -0.07], [0, y - 2e-3, -0.122]];
        b.add(sweep(pts, (t) => [0.0115 * (1 - 0.82 * t) + 1e-3, 0.0165 + 35e-4 * t], { seg: 10, radial: 12, caps: true, up: [1, 0, 0] }), steel);
        tip = [0, y - 2e-3, -0.123];
      } else {
        const pts = [[0, y, -0.01], [0, y, -0.06], [0, y - 6e-3, -0.11], [0, y - 0.016, -0.148]];
        b.add(sweep(pts, (t) => [0.0115 * (1 - t * 0.8) + 8e-4, 0.0155 * (1 - t * 0.8) + 8e-4], { seg: 14, radial: 12, caps: [true, "round"], up: [1, 0, 0] }), steel);
        tip = [0, y - 0.0165, -0.149];
      }
      b.mark("tip", tip, aim([0, -0.4, -1]));
      b.mark("grip", [0, 0.07, 0], GRIP);
    }
  },
  mallet: {
    desc: "Striking mallet: carpenter wood mallet (30 cm), rubber mallet, giant high-striker sledge mallet (1.1 m, two-handed) or padded gong / drum beater; strike face +Z",
    category: "tools",
    tags: ["mallet", "hammer", "high striker", "carnival", "gong", "drum", "beater", "whack"],
    variants: ["wood", "rubber", "sledge", "gongBeater"],
    slots: { handle: "wood.light", head: "wood.mid", face: "rubber.black", band: "paint.primary", trim: "metal.brass" },
    anchors: ["grip", "strike"],
    tool: { shape: "stick", forward: [0, 1, 0], twoHanded: "grip2" },
    heroScale: 1.2,
    gallery: { rubber: { variant: "rubber" }, sledge: { variant: "sledge" }, gongBeater: { variant: "gongBeater" } },
    build(c) {
      const v = c.variant in MALLETS ? c.variant : "wood";
      const { len, r, H } = MALLETS[v];
      const oval = v === "gongBeater" ? 1 : 0.8;
      const hb = c.b.at({ p: [0, r * 1.25 * oval, 0] });
      if (v === "rubber") {
        handle(hb, { type: "straight", len, r, oval, look: c.m("handle", "paint.primary"), knob: false, at: 0.3 });
        sleeve(hb, -r * 0.6, len * 0.45, r * 1.08, c.m("face"), oval, 5);
      } else if (v === "gongBeater") {
        handle(hb, { type: "straight", len, r, oval: 1, look: c.m("handle", "wood.dark"), knob: false, at: 0.35 });
        sleeve(hb, -r * 0.5, len * 0.4, r * 1.15, c.m("band"), 1, 4);
      } else {
        handle(hb, { type: "straight", len, r, oval, look: c.m("handle"), at: v === "sledge" ? 0.1 : 0.3 });
        buttCap(hb, len, r, len * (v === "sledge" ? 0.05 : 0.07), c.m("band", v === "sledge" ? "rubber.black" : "paint.primary"), oval);
      }
      if (v === "sledge") hb.mark("grip2", [0, len * 0.62, 0], GRIP);
      if (v === "gongBeater") {
        const gp = hb.at({ p: [0, len - 4e-3, 0] });
        gp.add(sphere(H, 26, 18).scale(1, 0.94, 1), c.m("band", "fabric.accent"), { p: [0, H * 0.7, 0] });
        gp.add(torus(H * 0.985, 16e-4, 6, 40), c.m("head"), { p: [0, H * 0.7, 0] });
        gp.mark("strike", [0, H * 0.7, H]);
        hb.add(lathe([[r * 0.8, len - 0.013], [r * 1, len - 0.012], [r * 1.35, len - 8e-3], [r * 1.35, len + 2e-3], [r * 1.1, len + 6e-3], [r * 0.8, len + 6e-3]], 16, 40), c.m("trim"));
        return;
      }
      const rh = H * 0.32;
      const hp = hb.at({ p: [0, len - rh * 0.4, 0] });
      if (v === "rubber") {
        const L2 = H / 2;
        const g = lathe(
          [
            [0, -L2],
            [rh * 0.78, -L2],
            [rh * 0.86, -L2 + 3e-3],
            [rh * 0.98, -L2 + 9e-3],
            [rh, -L2 + 0.016],
            [rh * 0.97, -L2 + 0.02],
            [rh * 0.97, -0.014],
            [rh * 1.035, -0.01],
            [rh * 1.035, 0.01],
            [rh * 0.97, 0.014],
            [rh * 0.97, L2 - 0.02],
            [rh, L2 - 0.016],
            [rh * 0.98, L2 - 9e-3],
            [rh * 0.86, L2 - 3e-3],
            [rh * 0.78, L2],
            [0, L2]
          ],
          28,
          35
        ).rotateX(PI / 2);
        hp.add(g, c.m("face"));
        for (const s of [-1, 1]) hp.add(lathe([[0, -5e-4], [rh * 0.66, 0], [rh * 0.6, 7e-4], [0, 7e-4]], 24, 60).rotateX(s * PI / 2), c.m("head", "rubber.accent"), { p: [0, 0, s * L2] });
        hp.mark("strike", [0, 0, L2 + 7e-4]);
        hp.add(lathe([[r * 1.02, -rh - 9e-3], [r * 1.3, -rh - 6e-3], [r * 1.42, -rh + 2e-3], [r * 1.42, -rh + 8e-3]], 12, 40).scale(oval, 1, 1), c.m("face"));
        return;
      }
      head(hp, { type: "mallet", size: H, look: c.m("head"), accent: c.m("face") });
      const sledge = v === "sledge";
      const hoop = c.m("trim", sledge ? "metal.iron" : "metal.brass");
      for (const s of [-1, 1]) {
        endGrain(hp, rh, H / 2, s, c.m("head"));
        const zc = s * H * (sledge ? 0.4 : 0.38);
        const hw = sledge ? 0.016 : 6e-3;
        hp.add(lathe([[rh * 0.97, -hw], [rh * 1.008, -hw + 1e-3], [rh * 1.008, hw - 1e-3], [rh * 0.97, hw]], 32, 40).rotateX(PI / 2), hoop, { p: [0, 0, zc] });
      }
      if (sledge) {
        hp.add(rbox(0.03, 6e-3, 0.07, 2e-3), hoop, { p: [0, rh + 5e-4, 0] });
        hp.add(lathe([[r * 0.95, -rh - 0.02], [r * 1.22, -rh - 0.016], [r * 1.25, -rh + 4e-3], [r * 0.9, -rh + 6e-3]], 16, 40).scale(oval, 1, 1), hoop);
      }
    }
  },
  wrench: {
    desc: "Wrench: chrome combination spanner (20 cm), adjustable wrench (26 cm, `open` state slides the jaw) or 4-way cross / lug wrench (40 cm, two-handed); `jaw` = jaw / socket opening",
    category: "tools",
    tags: ["wrench", "spanner", "adjustable", "lug wrench", "mechanic", "repair", "pit stop", "bolt"],
    variants: ["combination", "adjustable", "cross"],
    slots: { metal: "metal.chrome", panel: "metal.dark", grip: "rubber.accent", dark: "metal.dark", hub: "paint.accent" },
    anchors: ["grip", "jaw"],
    tool: { shape: "stick", forward: [0, 1, 0], twoHanded: "grip2" },
    heroScale: 1.3,
    states: {
      open: {
        desc: "adjustable jaw opening 0..1 (adjustable variant)",
        default: 0.35,
        range: [0, 1],
        apply: (obj, v) => {
          const j = obj.getObjectByName("jawSlide");
          if (j) j.position.x = 4e-3 + Number(v) * 0.022;
        }
      }
    },
    gallery: { adjustable: { variant: "adjustable" }, cross: { variant: "cross" } },
    build(c) {
      const b = c.b;
      const metal = c.m("metal");
      if (c.variant === "cross") {
        const C = [0, 0.2, 0];
        const arm = 0.163;
        const dirs = [[1, 0], [0, 1], [-1, 0], [0, -1]];
        dirs.forEach(([dx, dy], i) => {
          b.add(rod(C, [C[0] + dx * arm, C[1] + dy * arm, 0], 85e-4, 85e-4, 10), metal);
          const ro = (0.0125 + i * 12e-4) * 1.5;
          const sh = 0.044;
          const sk = lathe([[0, 0], [ro * 0.7, 0], [ro * 0.94, 3e-3], [ro, 8e-3], [ro, sh - 2e-3], [ro * 0.95, sh], [ro * 0.74, sh], [ro * 0.72, sh - 3e-3], [ro * 0.72, 0.014], [0, 0.014]], 6, 40);
          const fr = { p: [C[0] + dx * (arm - 4e-3), C[1] + dy * (arm - 4e-3), 0], r: basis([dy, -dx, 0], [dx, dy, 0], [0, 0, 1]) };
          b.add(sk, c.m("dark", "metal.steel"), fr);
          b.at(fr).add(cyl(ro * 0.69, 25e-4, 6), "rubber.black", { p: [0, 0.0145, 0] });
        });
        b.add(rbox(0.034, 0.034, 0.024, 7e-3), c.m("hub"), { p: C });
        b.mark("grip", [-0.1, C[1], 0], gripRot([-1, 0, 0], [0, 0, 1]));
        b.mark("grip2", [0.1, C[1], 0], gripRot([1, 0, 0], [0, 0, 1]));
        b.mark("jaw", [0, C[1] + arm + 0.04, 0], aim([0, 1, 0]));
        return;
      }
      if (c.variant === "adjustable") {
        const t2 = 75e-4;
        b.add(plate([[-0.0115, 0], [0.0115, 0], [95e-4, 0.19], [-95e-4, 0.19]], t2, [0.0105, 0.0105, 0, 0], [[0, 0.014, 48e-4]]), metal, { p: [0, 5e-4, 0] });
        b.add(rbox(0.0265, 0.11, 0.0125, 55e-4), c.m("grip"), { p: [0, 0.088, 0] });
        const headPts = [
          [-0.013, 0.178],
          [0.013, 0.178],
          [0.024, 0.2],
          [0.02, 0.216],
          [-0.0185, 0.216],
          [-0.0185, 0.254],
          [-0.03, 0.258],
          [-0.036, 0.232],
          [-0.03, 0.198]
        ];
        b.add(plate(headPts, t2 * 1.15, [4e-3, 4e-3, 8e-3, 3e-3, 15e-4, 2e-3, 4e-3, 8e-3, 6e-3], [[[-78e-4, 0.1985], [0.0118, 0.1985], [0.0118, 0.2115], [-78e-4, 0.2115]]]), metal);
        const worm = lathe([[0, -9e-3], [52e-4, -9e-3], [56e-4, -7e-3], [56e-4, 7e-3], [52e-4, 9e-3], [0, 9e-3]], 20, 30);
        const p = worm.getAttribute("position");
        for (let i = 0; i < p.count; i++) {
          const a = Math.atan2(p.getZ(i), p.getX(i));
          const y = p.getY(i);
          if (Math.abs(y) < 75e-4) {
            const f = 1 + 0.08 * Math.max(0, Math.cos(a * 10 + y * 900));
            p.setXYZ(i, p.getX(i) * f, y, p.getZ(i) * f);
          }
        }
        worm.computeVertexNormals();
        b.add(worm, c.m("dark", "metal.brass"), { p: [2e-3, 0.205, 0], r: [0, 0, PI / 2] });
        const jaw = b.part("jawSlide", { p: [4e-3 + 0.35 * 0.022, 0, 0] });
        jaw.add(plate([[-0.0185, 0.214], [4e-3, 0.214], [8e-3, 0.236], [-6e-3, 0.25], [-0.0185, 0.252]], t2 * 1.1, [1e-3, 4e-3, 6e-3, 4e-3, 1e-3]), metal);
        b.mark("jaw", [-0.012, 0.238, 0], aim([0, 1, 0]));
        b.mark("grip", [0, 0.08, 0], GRIP);
        return;
      }
      const t = 9e-3;
      const Ro = 0.0175;
      const y0 = Ro + 12e-4;
      const star = [];
      for (let i = 0; i < 24; i++) {
        const a = i / 24 * TAU;
        const rr = i % 2 ? 98e-4 : 0.0112;
        star.push([Math.cos(a) * rr, y0 + Math.sin(a) * rr]);
      }
      const ring = [];
      for (let i = 0; i < 28; i++) {
        const a = i / 28 * TAU;
        ring.push([Math.cos(a) * Ro, y0 + Math.sin(a) * Ro]);
      }
      b.add(plate(ring, t, 0, [star]), metal);
      const yj = 0.176;
      b.add(plate([[-68e-4, y0 + 0.012], [68e-4, y0 + 0.012], [58e-4, yj - 0.012], [-58e-4, yj - 0.012]], t * 0.6, 1e-3), metal);
      b.add(plate([[-44e-4, y0 + 0.021], [44e-4, y0 + 0.021], [36e-4, yj - 0.022], [-36e-4, yj - 0.022]], t * 0.95, 3e-3, [], 8e-4), c.m("panel"));
      const R = 0.0205;
      const w = 68e-4;
      const al = Math.asin((w + 52e-4) / R);
      const tilt = 0.26;
      const rot = ([x, y]) => [x * Math.cos(tilt) - y * Math.sin(tilt), yj + x * Math.sin(tilt) + y * Math.cos(tilt)];
      const jawPts = [];
      for (let i = 0; i <= 18; i++) {
        const a = PI / 2 + al + (TAU - 2 * al) * i / 18;
        jawPts.push([Math.cos(a) * R, Math.sin(a) * R]);
      }
      const yt = Math.cos(al) * R;
      jawPts.push([w, yt - 1e-3], [w, -4e-3], [-w, -4e-3], [-w, yt - 1e-3]);
      b.add(plate(jawPts.map(rot), t, jawPts.map((_, i) => i > 18 ? 16e-4 : 0)), metal);
      const [jx, jy] = rot([0, 4e-3]);
      b.mark("jaw", [jx, jy, 0], aim([-Math.sin(tilt), Math.cos(tilt), 0]));
      b.mark("grip", [0, 0.09, 0], GRIP);
    }
  },
  screwdriver: {
    desc: "Screwdriver: fluted handle with rubber grip and a chrome shaft; flat or phillips (22 cm) or precision (14 cm, swivel cap); `tip` at the bit",
    category: "tools",
    tags: ["screwdriver", "phillips", "flathead", "repair", "assembly", "furniture", "electronics"],
    variants: ["flat", "phillips", "precision"],
    slots: { handle: "plastic.primary", grip: "rubber.grip", shaft: "metal.chrome", band: "paint.accent", cap: "plastic.accent" },
    anchors: ["grip", "tip"],
    tool: { shape: "stick", forward: [0, 1, 0] },
    heroScale: 1.4,
    gallery: { phillips: { variant: "phillips" }, precision: { variant: "precision" } },
    build(c) {
      const b = c.b;
      const prec = c.variant === "precision";
      const hl = prec ? 0.075 : 0.112;
      const hr = prec ? 75e-4 : 0.0152;
      const sl = prec ? 0.058 : 0.105;
      const sr = prec ? 14e-4 : 32e-4;
      const y0 = prec ? 0.011 : 0;
      const prof = prec ? [[0, y0], [hr, y0], [hr, y0 + hl * 0.8], [hr * 0.7, y0 + hl * 0.95], [sr * 2.2, y0 + hl], [0, y0 + hl]] : [[0, 0], [hr * 0.85, 0], [hr, hl * 0.06], [hr * 1.02, hl * 0.3], [hr * 0.92, hl * 0.72], [hr * 0.95, hl * 0.84], [hr * 0.6, hl * 0.96], [sr * 2.4, hl], [0, hl]];
      const g = lathe(prof, 30, 0);
      const p = g.getAttribute("position");
      for (let i = 0; i < p.count; i++) {
        const a = Math.atan2(p.getZ(i), p.getX(i));
        const y = p.getY(i);
        if (y > y0 + 3e-3 && y < y0 + hl * 0.9) {
          const f = 1 - 0.07 * Math.max(0, Math.cos(a * 6));
          p.setXYZ(i, p.getX(i) * f, y, p.getZ(i) * f);
        }
      }
      b.add(crease(g, 40), c.m("handle"));
      const gripBand = (ya, yb, k) => {
        const gb = lathe([[hr * 0.8, ya + 1e-3], [hr * 0.97, ya], [hr * k, ya + 18e-4], [hr * k, yb - 18e-4], [hr * 0.97, yb], [hr * 0.8, yb - 1e-3]], 30, 0);
        const q = gb.getAttribute("position");
        for (let i = 0; i < q.count; i++) {
          const a = Math.atan2(q.getZ(i), q.getX(i));
          const f = 1 - 0.035 * Math.max(0, Math.cos(a * 6));
          q.setXYZ(i, q.getX(i) * f, q.getY(i), q.getZ(i) * f);
        }
        b.add(crease(gb, 40), c.m("grip"));
      };
      if (prec) {
        const cap = lathe([[0, 0], [hr * 0.7, 0], [hr * 0.92, 12e-4], [hr * 1, 3e-3], [hr * 1, y0 - 22e-4], [hr * 0.93, y0 - 16e-4], [hr * 0.85, y0 - 16e-4], [0, y0 - 16e-4]], 24, 0);
        const q = cap.getAttribute("position");
        for (let i = 0; i < q.count; i++) {
          const y = q.getY(i);
          if (y > 35e-4 && y < y0 - 28e-4) {
            const a = Math.atan2(q.getZ(i), q.getX(i));
            const f = 1 + 0.05 * Math.max(0, Math.cos(a * 12));
            q.setXYZ(i, q.getX(i) * f, y, q.getZ(i) * f);
          }
        }
        b.add(crease(cap, 40), c.m("cap"));
        b.add(lathe([[0, y0 - 18e-4], [hr * 0.86, y0 - 18e-4], [hr * 0.86, y0 + 4e-4], [0, y0 + 4e-4]], 20, 40), "rubber.black");
        gripBand(y0 + hl * 0.25, y0 + hl * 0.64, 1.07);
      } else gripBand(hl * 0.13, hl * 0.64, 1.08);
      const top = y0 + hl + sl;
      b.add(rod([0, y0 + hl - 0.01, 0], [0, top - 8e-3, 0], sr, sr, 12), c.m("shaft"));
      if (c.variant === "phillips") {
        band(b, hl * 0.7, hl * 0.82, hr * 1, hr * 1, c.m("band"), 1, 30);
        b.add(lathe([[sr, top - 0.016], [sr * 0.98, top - 0.012], [sr * 0.5, top - 1e-3], [0, top]], 12, 40), c.m("shaft"));
        for (const a of [PI / 4, -PI / 4]) {
          const fin = sweep([[0, top - 0.017, 0], [0, top - 8e-3, 0], [0, top - 5e-4, 0]], (t) => [sr * 1.75 * (1 - 0.8 * t * t), sr * 0.5 * (1 - 0.4 * t)], { seg: 6, radial: 8, caps: true, up: [1, 0, 0] });
          b.add(fin.rotateY(a), c.m("shaft"));
        }
      } else if (!prec) {
        b.add(sweep([[0, top - 0.02, 0], [0, top - 8e-3, 0], [0, top, 0]], (t) => [sr * (1 + 1 * t * (2 - t)), sr * (1 - 0.72 * t)], { seg: 8, radial: 12, caps: true, up: [1, 0, 0] }), c.m("shaft"));
      } else {
        b.add(sweep([[0, top - 9e-3, 0], [0, top - 4e-3, 0], [0, top, 0]], (t) => [sr * (1 + 0.45 * t), sr * (1 - 0.72 * t)], { seg: 4, radial: 12, caps: true, up: [1, 0, 0] }), c.m("shaft"));
      }
      b.mark("tip", [0, top, 0], aim([0, 1, 0]));
      b.mark("grip", [0, y0 + hl * 0.45, 0], GRIP);
    }
  },
  repairTool: {
    desc: "Sci-fi repair gun, 28 cm: pistol grip, armoured body with glowing status strips, top button and trigger; welder torch, sealant nozzle or multitool emitter; `active` state shows the beam / flame / bead",
    category: "tools",
    tags: ["repair", "welder", "sealant", "multitool", "sci-fi", "space station", "gun", "tool"],
    variants: ["welder", "sealant", "multitool"],
    slots: { body: "plastic.white", trim: "plastic.dark", accent: "paint.accent", metal: "metal.dark", glow: "glow.screen" },
    anchors: ["grip", "tip", "aim", "trigger"],
    tool: { shape: "nozzle", forward: [0, 0, 1] },
    heroScale: 1.3,
    states: {
      active: {
        desc: "trigger pulled: beam / flame / sealant bead visible",
        default: false,
        apply: (obj, v) => {
          setVisible(obj, "fx", !!v);
          const t = obj.getObjectByName("trigger");
          if (t) t.rotation.x = v ? 0.28 : 0;
        }
      }
    },
    gallery: { sealant: { variant: "sealant" }, multitool: { variant: "multitool", state: { active: true } }, welding: { variant: "welder", state: { active: true } } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const Gy = 0.117;
      handle(b.at({ p: [0, Gy, -0.035] }), { type: "pistol", len: 0.105, r: 0.018, rake: 0.3, look: c.m("trim"), accent: c.m("accent") });
      const body = c.m("body", v === "welder" ? "paint.secondary" : v === "multitool" ? "plastic.grey" : "plastic.white");
      const cy = Gy + 0.024;
      const R = 0.029;
      const z0 = -0.112;
      const z1 = 0.072;
      const barrel = lathe(
        [
          [0, z0],
          [R * 0.72, z0],
          [R * 0.95, z0 + 8e-3],
          [R, z0 + 0.022],
          [R * 1.02, -0.02],
          [R * 0.98, z1 - 0.022],
          [R * 0.9, z1 - 6e-3],
          [R * 0.78, z1],
          [0, z1]
        ],
        18,
        40
      ).rotateX(PI / 2);
      b.add(barrel, body, { p: [0, cy, 0] });
      const ring = (z, w, rr, look) => band(b.at({ p: [0, cy, 0], r: [PI / 2, 0, 0] }), z - w / 2, z + w / 2, rr, rr, look, 1, 16);
      ring(-0.083, 0.022, R * 1.035, c.m("trim"));
      ring(0.02, 0.014, R * 1.05, c.m("accent"));
      b.add(rbox(0.012, 4e-3, 0.05, 18e-4), c.m("glow"), { p: [0, cy + R * 1, -0.03] });
      b.add(zcyl(R * 0.72, 4e-3, 18), c.m("trim"), { p: [0, cy, z0 - 15e-4] });
      const by = cy + R * 0.98;
      b.add(cyl(98e-4, 4e-3, 12), c.m("trim"), { p: [0, by - 2e-3, -0.075] });
      b.add(torus(82e-4, 9e-4, 4, 12), "glow.interact", { p: [0, by + 2e-3, -0.075], r: [PI / 2, 0, 0] });
      const btn = b.part("button", { p: [0, by + 2e-3, -0.075] });
      btn.add(lathe([[0, 0], [72e-4, 0], [72e-4, 24e-4], [6e-3, 36e-4], [0, 38e-4]], 12, 45), c.m("accent"));
      btn.mark("press", [0, 38e-4, 0], [-PI / 2, 0, 0]);
      const gb = Gy - 0.105 * Math.cos(0.3);
      const gz = -0.035 - 0.105 * Math.sin(0.3);
      b.add(rbox(0.054, 0.03, 0.086, 8e-3), c.m("trim"), { p: [0, gb - 6e-3, gz + 0.012] });
      b.add(rbox(0.0545, 8e-3, 0.0865, 3e-3), c.m("accent"), { p: [0, gb + 6e-3, gz + 0.012] });
      const trig = b.part("trigger", { p: [0, Gy - 4e-3, 0.012] });
      trig.add(sweep([[0, 4e-3, 0], [0, -0.014, 4e-3], [0, -0.028, -3e-3]], ov(5e-3, 68e-4), { seg: 8, radial: 8, caps: "round", up: [1, 0, 0] }), c.m("accent"));
      trig.mark("trigger", [0, -0.016, 4e-3]);
      b.add(sweep([[0, Gy + 4e-3, 0.036], [0, Gy - 0.03, 0.036], [0, Gy - 0.046, 0.016], [0, Gy - 0.048, -0.012], [0, Gy - 0.044, -0.034]], ov(55e-4, 45e-4), { seg: 12, radial: 6, caps: true, up: [1, 0, 0] }), c.m("trim"));
      b.add(sphere(75e-4, 8, 6), c.m("trim"), { p: [0, Gy + 2e-3, 0.036] });
      const fz = z1;
      const fx = b.part("fx", { p: [0, cy, fz] });
      if (v === "sealant") {
        b.add(zcyl(0.017, 0.012, 18), c.m("metal"), { p: [0, cy, fz + 5e-3] });
        b.add(rbox(0.016, 6e-3, 0.07, 3e-3), "liquid.glue", { p: [0, cy + R * 0.98, 0.012] });
        const nz = lathe([[0, 0], [0.0135, 0], [0.0135, 8e-3], [0.0105, 0.01], [85e-4, 0.02], [35e-4, 0.056], [24e-4, 0.06], [0, 0.06]], 18, 40).rotateX(PI / 2);
        b.add(nz, c.m("trim", "plastic.white"), { p: [0, cy, fz + 0.01] });
        b.mark("tip", [0, cy, fz + 0.07]);
        b.mark("aim", [0, cy, fz + 0.07]);
        fx.add(sphere(5e-3, 10, 8), "liquid.glue", { p: [0, 0, 0.073] });
        fx.add(sweep([[0, 0, 0.073], [0, -0.012, 0.078], [0, -0.03, 0.078]], (t) => 42e-4 - 1e-3 * t, { seg: 8, radial: 8, caps: [false, "round"] }), "liquid.glue");
      } else if (v === "welder") {
        b.add(zcyl(0.018, 0.01, 18), c.m("metal"), { p: [0, cy, fz + 4e-3] });
        const torch = lathe([[0, 0], [0.0135, 0], [0.014, 0.012], [0.0105, 0.045], [8e-3, 0.052], [55e-4, 0.052], [55e-4, 0.046], [0, 0.046]], 18, 40).rotateX(PI / 2);
        b.add(torch, "metal.copper", { p: [0, cy, fz + 8e-3] });
        b.add(torus(68e-4, 14e-4, 4, 14), "glow.hot", { p: [0, cy, fz + 0.06] });
        b.mark("tip", [0, cy, fz + 0.061]);
        b.mark("aim", [0, cy, fz + 0.061]);
        const tongue = lathe([[0, 0], [62e-4, 2e-3], [72e-4, 0.012], [55e-4, 0.03], [28e-4, 0.046], [0, 0.056]], 12, 60).rotateX(PI / 2);
        const tp = tongue.getAttribute("position");
        for (let i = 0; i < tp.count; i++) {
          const z = tp.getZ(i);
          const a = Math.atan2(tp.getY(i), tp.getX(i));
          const f = 1 + 0.18 * Math.sin(a * 5 + z * 300) * Math.min(1, z / 0.02);
          tp.setXYZ(i, tp.getX(i) * f, tp.getY(i) * f, z);
        }
        fx.add(crease(tongue, 70), "glow.warm", { p: [0, 0, 0.06] });
        fx.add(lathe([[0, 0], [36e-4, 2e-3], [32e-4, 0.01], [0, 0.022]], 10, 60).rotateX(PI / 2), "glow.interact", { p: [0, 0, 0.058] });
      } else {
        b.add(rbox(0.042, 0.048, 0.02, 8e-3), c.m("metal"), { p: [0, cy, fz + 4e-3] });
        for (const s of [-1, 1]) b.add(rbox(8e-3, 0.014, 0.045, 3e-3), c.m("metal"), { p: [s * 0.013, cy, fz + 0.03] });
        b.add(sphere(78e-4, 10, 8), "glow.interact", { p: [0, cy, fz + 0.03] });
        b.mark("tip", [0, cy, fz + 0.053]);
        b.mark("aim", [0, cy, fz + 0.053]);
        fx.add(lathe([[0, 0], [68e-4, 3e-3], [58e-4, 0.016], [36e-4, 0.036], [0, 0.044]], 10, 60).rotateX(PI / 2), "glow.interact", { p: [0, 0, 0.026] });
      }
    }
  },
  pruningSaw: {
    desc: "Tree saw: pruning saw (47 cm, rubber grip, curved pull-cut blade with a hooked tip) or a 62 cm bow saw (orange tubular D-frame, rubber grip, bucksaw blade); teeth face +Z (`edge`), `grip2` = second hand",
    category: "tools",
    tags: ["saw", "pruning saw", "bow saw", "bucksaw", "tree surgeon", "lumberjack", "garden", "cut"],
    variants: ["pruning", "bowSaw"],
    slots: { blade: "metal.steel", edge: "metal.steel", frame: "paint.primary", grip: "rubber.black", fittings: "metal.dark" },
    anchors: ["grip", "grip2", "edge", "tip"],
    tool: { shape: "stick", forward: [0, 1, 0], twoHanded: "grip2" },
    heroScale: 1.1,
    gallery: { bowSaw: { variant: "bowSaw" } },
    build(c) {
      const b = c.b;
      const R = basis([0, 0, 1], [0, 1, 0], [-1, 0, 0]);
      if (c.variant === "bowSaw") {
        const b2 = c.b.at({ p: [0, -0.027, 0] });
        const W = 0.032;
        const H = [0, 0.075, 0];
        const L = 0.53;
        blade(b2.at({ p: [0, H[1], W * 0.5], r: R }), { shape: "saw", len: L, w: W, t: 22e-4, teeth: 80, look: c.m("blade"), body: 0.35 });
        const tr = 0.0105;
        const top = H[1] + L;
        const frame = [
          [0, H[1] - 4e-3, -0.012],
          [0, 0.05, -0.034],
          [0, 0.07, -0.13],
          [0, 0.17, -0.235],
          [0, 0.37, -0.265],
          [0, 0.53, -0.215],
          [0, top + 0.01, -0.105],
          [0, top + 0.014, -0.04],
          [0, top + 4e-3, -0.012]
        ];
        b2.add(sweep(frame, tr, { seg: 52, radial: 10, caps: true }), c.m("frame"));
        b2.add(sweep([[0, 0.044, -0.045], [0, 0.052, -0.09], [0, 0.074, -0.14]], ov(0.0165, 0.0165), { seg: 10, radial: 12, caps: "round" }), c.m("grip"));
        b2.add(rbox(0.02, 0.05, 0.014, 4e-3), c.m("fittings"), { p: [0, H[1] + 0.012, -0.018], r: [-0.5, 0, 0] });
        for (const [y, dy] of [[H[1] + 3e-3, -1], [top - 3e-3, 1]]) {
          b2.add(rbox(0.012, 0.03, 0.03, 4e-3), c.m("frame"), { p: [0, y + dy * 4e-3, -8e-3] });
          b2.add(rbox(45e-4, 0.022, 0.026, 15e-4), c.m("fittings"), { p: [0, y - dy * 6e-3, 6e-3] });
          b2.add(xcyl(42e-4, 0.016, 10), c.m("fittings"), { p: [0, y - dy * 8e-3, 0.01] });
        }
        b2.mark("grip", [0, 0.056, -0.095], gripRot([0, 0.35, -1], [0, 1, 0.35]));
        b2.mark("grip2", [0, 0.37, -0.265], GRIP);
        return;
      }
      const len = 0.16;
      const r = 0.0155;
      const oval = 0.68;
      const hb = b.at({ p: [0, 0.0115, 0] });
      handle(hb, { type: "straight", len, r, oval, look: c.m("frame"), knob: false, at: 0.4 });
      sleeve(hb, 0, len * 0.82, r * 1.06, c.m("grip"), oval, 6);
      hb.add(lathe([[r * 0.8, len - 0.02], [r * 1, len - 0.02], [r * 1.1, len - 0.016], [r * 1.1, len - 4e-3], [r * 0.85, len + 8e-3], [r * 0.5, len + 0.014], [r * 0.3, len + 0.014]], 16, 40).scale(oval, 1, 1), c.m("fittings"));
      const sw = curvedSaw(hb, [2e-3, len - 6e-3], 0.315, 0.04, c.overridden("blade") ? c.m("blade") : M(7567747, "satin"), c.overridden("edge") ? c.m("edge") : M(14673130, "gloss"));
      hb.mark("edge", sw.edge, aim(sw.edgeDir));
      hb.mark("tip", sw.tip, aim([0, 0.5, 1]));
      hb.mark("grip2", sw.back(0.12), GRIP);
    }
  },
  wheelGun: {
    desc: "Pneumatic impact wrench: pit-stop wheel gun (36 cm, top handle, big chrome socket, air hose) or a compact garage impact gun; socket faces +Z (`tip` / `aim`), `active` pulls the trigger and turns the socket",
    category: "tools",
    tags: ["wheel gun", "impact wrench", "pit stop", "racing", "mechanic", "tyre", "pneumatic", "garage"],
    variants: ["pitStop", "garage"],
    slots: { body: "paint.primary", trim: "plastic.dark", grip: "rubber.grip", socket: "metal.chrome", hose: "rubber.accent", accent: "paint.accent" },
    anchors: ["grip", "tip", "trigger", "aim"],
    tool: { shape: "nozzle", forward: [0, 0, 1], twoHanded: "grip2" },
    heroScale: 1.2,
    states: {
      active: {
        desc: "trigger pulled, socket turned",
        default: false,
        apply: (obj, v) => {
          const t = obj.getObjectByName("trigger");
          if (t) t.rotation.x = v ? 0.25 : 0;
          const s = obj.getObjectByName("socket");
          if (s) s.rotation.z = v ? 0.5 : 0;
        }
      }
    },
    gallery: { garage: { variant: "garage" } },
    build(c) {
      const b = c.b;
      const pit = c.variant !== "garage";
      const Gy = 0.13;
      const gz = pit ? -0.07 : -0.045;
      handle(b.at({ p: [0, Gy, gz] }), { type: "pistol", len: 0.105, r: 0.019, rake: 0.2, look: c.m("trim"), accent: c.m("grip") });
      const cy = Gy + 0.03;
      const R = pit ? 0.043 : 0.036;
      const z0 = pit ? -0.115 : -0.08;
      const z1 = pit ? 0.12 : 0.07;
      const body = lathe(
        [
          [0, z0],
          [R * 0.7, z0],
          [R * 0.95, z0 + 0.012],
          [R, z0 + 0.03],
          [R, z1 - 0.02],
          [R * 0.92, z1],
          [R * 0.7, z1 + 0.03],
          [R * 0.62, z1 + 0.045],
          [0, z1 + 0.045]
        ],
        20,
        40
      ).rotateX(PI / 2);
      b.add(body, c.m("body", pit ? "paint.primary" : "plastic.dark"), { p: [0, cy, 0] });
      band(b.at({ p: [0, cy, 0], r: [PI / 2, 0, 0] }), z0 + 0.04, z0 + 0.075, R * 1.03, R * 1.03, c.m("trim"));
      b.add(zcyl(R * 0.75, 0.01, 16), c.m("trim"), { p: [0, cy, z0 - 4e-3] });
      b.add(zcyl(7e-3, 0.012, 8), c.m("accent"), { p: [0.016, cy + 0.012, z0 - 0.012] });
      const sz = z1 + 0.045;
      b.add(rbox(0.014, 0.014, 0.02, 2e-3), c.m("socket", "metal.steel"), { p: [0, cy, sz + 8e-3] });
      const sock = b.part("socket", { p: [0, cy, sz + 4e-3] });
      const sr = pit ? 0.026 : 0.019;
      const sl = pit ? 0.078 : 0.058;
      sock.add(lathe([[0, 0], [sr * 0.7, 0], [sr * 0.78, 4e-3], [sr * 0.78, sl * 0.3], [sr * 0.95, sl * 0.36], [sr, sl * 0.4], [sr, sl - 2e-3], [sr * 0.94, sl], [sr * 0.76, sl], [sr * 0.74, sl - 3e-3], [sr * 0.74, sl * 0.55], [0, sl * 0.55]], 6, 40).rotateX(PI / 2), c.m("socket"));
      sock.add(zcyl(sr * 0.72, 3e-3, 6), "rubber.black", { p: [0, 0, sl * 0.55 + 16e-4] });
      sock.add(zcyl(sr * 0.81, 8e-3, 18), c.m("trim"), { p: [0, 0, sl * 0.17] });
      b.mark("tip", [0, cy, sz + 4e-3 + sl], aim([0, 0, 1]));
      b.mark("aim", [0, cy, sz + 4e-3 + sl], aim([0, 0, 1]));
      const trig = b.part("trigger", { p: [0, cy - R + 4e-3, gz + 0.038] });
      trig.add(sweep([[0, 0, 0], [0, -0.016, 4e-3], [0, -0.03, -2e-3]], ov(5e-3, 7e-3), { seg: 8, radial: 8, caps: "round", up: [1, 0, 0] }), c.m("accent"));
      trig.mark("trigger", [0, -0.016, 4e-3]);
      const by = Gy - 0.105 * Math.cos(0.2);
      const bz = gz - 0.105 * Math.sin(0.2);
      b.add(rod([0, by + 0.012, bz], [0, by - 8e-3, bz], 72e-4, 72e-4, 10), "metal.brass");
      b.add(cyl(0.0105, 7e-3, 6), "metal.brass", { p: [0, by - 6e-3, bz] });
      b.add(rod([0, by - 6e-3, bz], [0, by - 0.016, bz - 4e-3], 85e-4, 98e-4, 10), c.m("trim"));
      const h0 = [0, by - 0.014, bz - 3e-3];
      if (pit) {
        b.add(sweep([h0, [0, by - 0.022, bz - 0.012], [0, 0.012, bz - 0.05], [0, 0.0105, bz - 0.15], [0.02, 0.0105, bz - 0.25]], 95e-4, { seg: 20, radial: 10, caps: true }), c.m("hose"));
        b.add(sweep([[0, cy + R * 0.8, 0.07], [0, cy + R + 0.05, 0.05], [0, cy + R + 0.055, -0.02], [0, cy + R * 0.8, -0.05]], 0.011, { seg: 18, radial: 10, caps: true }), c.m("grip"));
        b.mark("grip2", [0, cy + R + 0.054, 0.015], gripRot([0, 0, 1], [0, 1, 0]));
      } else {
        b.add(sweep([h0, [0, by - 0.021, bz - 0.01], [0, 0.0105, bz - 0.045], [0, 0.0105, bz - 0.09]], 9e-3, { seg: 12, radial: 10, caps: true }), c.m("hose"));
      }
    }
  },
  scissors: {
    desc: "Scissors: craft scissors (17 cm, plastic loops), tailor shears (25 cm, black enamel bows) or barber scissors (16 cm, chrome, finger tang); `open` state spreads the blades about `pivot`",
    category: "tools",
    tags: ["scissors", "shears", "cut", "craft", "tailor", "barber", "hairdresser", "paper"],
    variants: ["craft", "tailor", "barber"],
    slots: { blade: "metal.steel", loops: "plastic.primary", screw: "metal.brass" },
    anchors: ["grip", "pivot", "tip"],
    tool: { shape: "compact", forward: [0, 1, 0] },
    heroScale: 1.5,
    states: {
      open: {
        desc: "blade opening 0 (closed) .. 1 (wide open)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const a = Number(v) * 0.42;
          const A = obj.getObjectByName("bladeA");
          const Bp = obj.getObjectByName("bladeB");
          if (A) A.rotation.z = a;
          if (Bp) Bp.rotation.z = -a;
        }
      }
    },
    gallery: { open: { state: { open: 0.75 } }, tailor: { variant: "tailor" }, barber: { variant: "barber", state: { open: 0.4 } } },
    build(c) {
      const v = c.variant in SCISSORS ? c.variant : "craft";
      const s = SCISSORS[v];
      const loopLook = c.m("loops", v === "tailor" ? "paint.dark" : v === "barber" ? "metal.chrome" : "plastic.primary");
      const bladeLook = c.m("blade", v === "barber" ? "metal.chrome" : "metal.steel");
      const lowest = Math.max(-s.a[1] + s.a[3], -s.b[1] + s.b[3]);
      const py = lowest + s.tube + 2e-3 + (v === "barber" ? 0.018 : 0);
      const t = 32e-4;
      const side = (name, loop, sign) => {
        const part = c.b.part(name, { p: [0, py, 0] });
        const z = sign * 17e-4;
        part.add(scissorBlade(s.L + 0.012, s.W, t), bladeLook, sign > 0 ? { p: [0, -0.012, z] } : { p: [0, -0.012, z], r: [0, PI, 0] });
        const [ox, oy, rx, ry] = loop;
        const lz = sign * 24e-4;
        part.add(sweep([[sign * 1e-3, -4e-3, lz], [ox * 0.45, oy * 0.45, lz], [ox * 0.85, oy + ry * 0.95, lz]], (u) => [26e-4, 55e-4 - 15e-4 * u], { seg: 10, radial: 8, caps: true, up: [0, 0, 1] }), loopLook);
        const ring = [];
        for (let i = 0; i < 20; i++) {
          const a = i / 20 * TAU;
          ring.push([ox + Math.cos(a) * rx, oy + Math.sin(a) * ry, lz]);
        }
        part.add(sweep(ring, ov(28e-4, s.tube), { seg: 36, radial: 8, closed: true, up: [0, 0, 1] }), loopLook);
        if (v === "barber" && sign < 0) {
          part.add(sweep([[ox - rx * 0.2, oy - ry * 0.85, lz], [ox - rx * 0.75, oy - ry - 6e-3, lz], [ox - rx * 0.6, oy - ry - 0.015, lz], [ox - rx * 0.05, oy - ry - 0.018, lz]], (u) => [28e-4, 36e-4 * (1 - u * 0.4)], { seg: 14, radial: 8, caps: "round", up: [0, 0, 1] }), loopLook);
        }
      };
      side("bladeA", s.a, 1);
      side("bladeB", s.b, -1);
      const sh = 2 * (17e-4 + t / 2) + 8e-4;
      c.b.add(zcyl(36e-4, sh, 16), c.m("screw", v === "barber" ? "metal.gold" : "metal.brass"), { p: [0, py, 0] });
      c.b.add(lathe([[0, 0], [36e-4, 0], [3e-3, 8e-4], [0, 11e-4]], 16, 40).rotateX(PI / 2), c.m("screw", "metal.brass"), { p: [0, py, sh / 2 - 2e-4] });
      c.b.mark("pivot", [0, py, 0]);
      c.b.mark("tip", [0, py + s.L, 0], aim([0, 1, 0]));
      c.b.mark("grip", [0, py + (s.a[1] + s.b[1]) / 2, 0], GRIP);
    }
  },
  tapeRoll: {
    desc: "Tape: packing-tape gun dispenser (22 cm, pistol grip, serrated cutter), masking tape roll or silver duct tape roll with a peeled tail (`tip`)",
    category: "tools",
    tags: ["tape", "duct tape", "masking tape", "packing", "dispenser", "cardboard", "box", "craft"],
    variants: ["packing", "masking", "duct"],
    slots: { tape: "paper.kraft", core: "cardboard", frame: "paint.primary", trim: "plastic.dark", metal: "metal.steel" },
    anchors: ["grip", "tip"],
    tool: { shape: "compact", forward: [0, 0, 1] },
    heroScale: 1.4,
    gallery: { masking: { variant: "masking" }, duct: { variant: "duct" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const tape = c.m("tape", v === "duct" ? 10396584 : v === "masking" ? 15128484 : "paper.kraft");
      const Ro = v === "masking" ? 0.048 : 0.055;
      const ri = 0.038;
      const w = v === "masking" ? 0.025 : 0.048;
      const rs = v === "packing" ? 22 : 40;
      const roll = (rb) => {
        rb.add(lathe([[ri - 4e-4, -w / 2], [Ro - 12e-4, -w / 2], [Ro, -w / 2 + 12e-4], [Ro, w / 2 - 12e-4], [Ro - 12e-4, w / 2], [ri - 4e-4, w / 2], [ri - 4e-4, -w / 2]], rs, 40), tape);
        rb.add(lathe([[ri - 35e-4, -w / 2 - 1e-3], [ri, -w / 2 - 1e-3], [ri, w / 2 + 1e-3], [ri - 35e-4, w / 2 + 1e-3], [ri - 35e-4, -w / 2 - 1e-3]], rs - 8, 40), c.m("core"));
      };
      if (v !== "packing") {
        roll(b.at({ p: [0, Ro, 0], r: [PI / 2, 0, 0] }));
        const tail = [[Ro + 5e-4, Ro, 0], [Ro + 7e-4, Ro * 0.55, 0], [Ro + 4e-3, 0.012, 0], [Ro + 0.016, 15e-4, 0], [Ro + 0.028, 1e-3, 0]];
        b.add(strip(tail, 5e-4, w / 2, [1, 0, 0], 16), tape);
        b.mark("tip", [Ro + 0.028, 1e-3, 0], aim([1, 0, 0]));
        b.mark("grip", [0, Ro * 2, 0], gripRot([0, 0, 1], [0, 1, 0]));
        return;
      }
      const Cy = 0.161;
      roll(b.at({ p: [0, Cy, 0], r: [0, 0, PI / 2] }));
      const px = -w / 2 - 75e-4;
      const platePts = [
        [-0.035, Cy + 0.022],
        [0, Cy + 0.036],
        [0.035, Cy + 0.016],
        [0.09, Cy - 0.06],
        [0.086, Cy - 0.088],
        [0.052, Cy - 0.092],
        [-0.03, Cy - 0.064],
        [-0.078, Cy - 0.064],
        [-0.084, Cy - 0.034],
        [-0.052, Cy - 2e-3]
      ];
      const plateR = [0.012, 0.03, 0.012, 0.01, 6e-3, 0.01, 0.01, 6e-3, 6e-3, 0.02];
      const SIDE = [0, -PI / 2, 0];
      b.add(plate(platePts, 3e-3, plateR), c.m("frame"), { p: [px - 1e-3, 0, 0], r: SIDE });
      const cz = platePts.reduce((a, q) => a + q[0], 0) / platePts.length;
      const cy0 = platePts.reduce((a, q) => a + q[1], 0) / platePts.length;
      const inset = (k) => platePts.map(([z, y]) => [cz + (z - cz) * k, cy0 + (y - cy0) * k]);
      b.add(plate(inset(0.97), 15e-4, plateR.map((q) => q * 0.97), [], 4e-4), c.m("trim"), { p: [px + 24e-4, 0, 0], r: SIDE });
      b.add(plate(platePts, 14e-4, plateR, [inset(0.74).reverse()], 4e-4), c.m("frame"), { p: [px - 42e-4, 0, 0], r: SIDE });
      b.add(rbox(16e-4, 6e-3, 0.07, 2e-3), c.m("frame"), { p: [px - 36e-4, cy0 - 4e-3, cz + 4e-3], r: [0.62, 0, 0] });
      b.add(xcyl(0.031, w + 8e-3, 16), c.m("trim"), { p: [1e-3, Cy, 0] });
      b.add(xcyl(0.012, 6e-3, 6), c.m("metal"), { p: [w / 2 + 6e-3, Cy, 0] });
      b.add(xcyl(85e-4, w + 0.01, 12), "rubber.black", { p: [0, Cy - 0.074, 0.064] });
      b.add(xcyl(3e-3, w + 0.022, 8), c.m("metal"), { p: [0, Cy - 0.074, 0.064] });
      b.add(rbox(w + 0.012, 4e-3, 0.012, 15e-4), c.m("metal"), { p: [0, Cy - 0.091, 0.08], r: [0.5, 0, 0] });
      for (let i = 0; i < 9; i++) {
        const x = -w / 2 + (i + 0.5) * (w / 9);
        b.add(rod([x, Cy - 0.095, 0.083], [x, Cy - 0.101, 0.087], 16e-4, 2e-4, 4), c.m("metal"));
      }
      const a0 = -0.95;
      const web = [
        [0, Cy + Math.sin(a0) * (Ro + 4e-4), Math.cos(a0) * (Ro + 4e-4)],
        [0, Cy - 0.064, 0.058],
        [0, Cy - 0.068, 0.0735],
        [0, Cy - 0.08, 0.074],
        [0, Cy - 0.093, 0.0742],
        [0, Cy - 0.106, 0.0746],
        [0, Cy - 0.114, 0.0795]
      ];
      b.add(strip(web, w / 2, 8e-4, [1, 0, 0], 12), tape);
      b.mark("tip", [0, Cy - 0.114, 0.08], aim([0, 0, 1]));
      b.add(rbox(w / 2 + 0.03, 0.024, 0.042, 6e-3), c.m("frame"), { p: [px / 2 + 6e-3, Cy - 0.051, -0.066] });
      handle(b.at({ p: [0, Cy - 0.045, -0.062] }), { type: "pistol", len: 0.1, r: 0.017, rake: 0.25, look: c.m("trim"), accent: c.m("frame") });
      b.add(cyl(1, 4e-3, 12).translate(0, -2e-3, -1.5 / 22.5).scale(0.0135, 1, 0.0225), c.m("trim"), { p: [0, Cy - 0.045, -0.062], r: [0.25, 0, 0] });
    }
  },
  marker: {
    desc: "Whiteboard / felt marker, 14 cm, white barrel with ink-coloured cap, label band and nib; `capped` state; six ink colours plus a chalk stick",
    category: "tools",
    tags: ["marker", "pen", "felt pen", "whiteboard", "stylus", "draw", "chalk", "office"],
    variants: ["black", "red", "blue", "green", "orange", "purple", "chalk"],
    slots: { ink: "ink", barrel: "plastic.white" },
    anchors: ["grip", "tip"],
    tool: { shape: "stick", forward: [0, 1, 0] },
    heroScale: 1.6,
    states: {
      capped: { desc: "cap on the nib (true) or off (false)", default: true, apply: (obj, v) => setVisible(obj, "cap", !!v) }
    },
    gallery: {
      red: { variant: "red", state: { capped: false } },
      blue: { variant: "blue" },
      green: { variant: "green", state: { capped: false } },
      orange: { variant: "orange" },
      purple: { variant: "purple" },
      chalk: { variant: "chalk" }
    },
    build(c) {
      const b = c.b;
      if (c.variant === "chalk") {
        const r2 = 56e-4;
        const L = 0.08;
        const ch = lathe([[0, 0], [r2 * 0.9, 0], [r2, 15e-4], [r2 * 1.02, L * 0.5], [r2, L * 0.84], [r2 * 0.96, L - 7e-3], [r2 * 0.82, L - 35e-4], [r2 * 0.55, L - 1e-3], [0, L]], 16, 0);
        const cp = ch.getAttribute("position");
        for (let i = 0; i < cp.count; i++) {
          const y = cp.getY(i);
          if (y > L * 0.8) cp.setY(i, y - Math.pow((cp.getX(i) + r2) / (2 * r2), 1.5) * 65e-4 * ((y - L * 0.8) / (L * 0.2)));
        }
        b.add(crease(ch, 50), c.m("ink", "paint.white"));
        b.add(lathe([[0, -5e-4], [r2 * 1.06, -5e-4], [r2 * 1.1, 15e-4], [r2 * 1.1, L * 0.55], [r2 * 1.04, L * 0.56], [r2 * 0.97, L * 0.56], [r2 * 0.97, 2e-3], [0, 2e-3]], 16, 40), c.m("barrel", "paper.kraft"));
        b.mark("tip", [0, L, 0], aim([0, 1, 0]));
        b.mark("grip", [0, L * 0.3, 0], GRIP);
        return;
      }
      const ink = c.m("ink", INKS[c.variant] ?? INKS.black);
      const r = 88e-4;
      b.add(smoothLathe([[0, 6e-3], [r * 0.85, 6e-3], [r * 0.97, 72e-4], [r, 9e-3], [r, 0.092], [r * 0.95, 0.1], [r * 0.8, 0.107], [56e-4, 0.1125], [48e-4, 0.1165], [0, 0.1165]], 24), c.m("barrel"));
      b.add(lathe([[0, 0], [r * 0.9, 0], [r * 1.04, 25e-4], [r * 1.04, 0.011], [r * 0.9, 0.012]], 24, 40), ink);
      band(b, 0.03, 0.066, r * 1.025, r * 1.025, ink, 1, 24);
      const nib = sweep([[0, 0.111, 0], [0, 0.122, 0], [0, 0.1315, 0]], (t) => [52e-4 * (1 - 0.08 * t), 36e-4 * (1 - 0.3 * t)], { seg: 4, radial: 12, caps: true, up: [1, 0, 0] });
      const np = nib.getAttribute("position");
      for (let i = 0; i < np.count; i++) {
        const y = np.getY(i);
        if (y > 0.124) np.setY(i, y - (np.getX(i) + 52e-4) / 0.0104 * 55e-4 * ((y - 0.124) / 75e-4));
      }
      nib.computeVertexNormals();
      b.add(nib, ink);
      const cap = b.part("cap", { p: [0, 0.072, 0] });
      cap.add(smoothLathe([[r * 0.98, 1e-3], [r * 1.1, 0], [r * 1.16, 3e-3], [r * 1.16, 45e-4], [r * 1.16, 0.053], [r * 1.12, 0.059], [r * 0.95, 0.063], [0, 0.065]], 24), ink);
      const cz = r * 1.16;
      cap.add(rbox(44e-4, 0.04, 34e-4, 14e-4), ink, { p: [0, 0.034, cz + 12e-4] });
      cap.add(rbox(48e-4, 0.01, 5e-3, 16e-4), ink, { p: [0, 0.05, cz + 12e-4] });
      cap.add(sphere(26e-4, 10, 8).scale(1, 1, 0.8), ink, { p: [0, 0.015, cz + 26e-4] });
      b.mark("tip", [0, 0.131, 0], aim([0, 1, 0]));
      b.mark("grip", [0, 0.055, 0], GRIP);
    }
  },
  sprayCan: {
    desc: "Spray paint can, 21 cm: painted steel can with a label band, domed top and actuator; `aim` (+Z) leaves the nozzle orifice; eight paint colours",
    category: "tools",
    tags: ["spray", "spray paint", "graffiti", "aerosol", "can", "paint", "wall painting"],
    variants: ["red", "orange", "yellow", "green", "blue", "purple", "black", "white"],
    slots: { paint: "paint.primary", can: "metal.brushed", label: "paper.white", cap: "plastic.white" },
    anchors: ["grip", "tip", "aim"],
    tool: { shape: "nozzle", forward: [0, 0, 1] },
    heroScale: 1.4,
    gallery: {
      orange: { variant: "orange" },
      yellow: { variant: "yellow" },
      green: { variant: "green" },
      blue: { variant: "blue" },
      purple: { variant: "purple" },
      black: { variant: "black" },
      white: { variant: "white" }
    },
    build(c) {
      const b = c.b;
      const paint = c.m("paint", SPRAY[c.variant] ?? SPRAY.red);
      const r = 0.033;
      const hb = 0.152;
      vessel(b, { profile: [[0.94, 0], [0.99, 0.012 / hb], [1, 0.05 / hb], [1, 1]], h: hb, r, look: paint, solid: true, footLook: c.m("can"), footHeight: 0.01, seg: 28, anchors: false });
      b.add(lathe([[0, hb - 1e-3], [r * 1, hb - 1e-3], [r * 1.012, hb + 15e-4], [r * 0.97, hb + 7e-3], [r * 0.84, hb + 0.016], [r * 0.62, hb + 0.023], [r * 0.44, hb + 0.0265], [r * 0.4, hb + 0.027], [0, hb + 0.027]], 28, 40), c.m("can"));
      const cupY = hb + 0.027;
      b.add(torus(r * 0.37, 22e-4, 5, 20), c.m("can", "metal.steel"), { p: [0, cupY, 0], r: [PI / 2, 0, 0] });
      b.add(lathe([[0, cupY - 1e-3], [r * 0.37, cupY - 1e-3], [r * 0.34, cupY + 18e-4], [0, cupY + 18e-4]], 20, 40), c.m("can", "metal.steel"));
      const base = SPRAY[c.variant] ?? SPRAY.red;
      const mix = (k, to) => {
        let out = 0;
        for (const sh of [16, 8, 0]) out |= Math.round((base >> sh & 255) * (1 - k) + (to >> sh & 255) * k) << sh;
        return out;
      };
      const white = c.variant === "white";
      const labelLook = c.overridden("label") ? c.m("label") : M(white ? 11843516 : mix(0.68, 16777215), "satin");
      const stripeLook = M(white ? 6053992 : mix(0.45, 0), "satin");
      band(b, 0.046, 0.128, r * 1.016, r * 1.016, labelLook, 1, 28);
      band(b, 0.1035, 0.11, r * 1.026, r * 1.026, stripeLook, 1, 28);
      b.add(torus(r * 0.975, 22e-4, 5, 28), c.m("can", "metal.steel"), { p: [0, 45e-4, 0], r: [PI / 2, 0, 0] });
      b.add(torus(r * 1, 19e-4, 5, 28), "metal.steel", { p: [0, hb + 4e-4, 0], r: [PI / 2, 0, 0] });
      const act = c.overridden("cap") ? c.m("cap") : c.variant === "black" ? M("plastic.grey") : paint;
      const ay = cupY + 15e-4;
      const ar = 0.0105;
      const ah = 0.014;
      b.add(lathe([[0, ay - 4e-3], [ar * 0.62, ay - 4e-3], [ar * 0.62, ay], [ar, ay], [ar, ay + ah - 3e-3], [ar * 0.9, ay + ah - 8e-4], [ar * 0.7, ay + ah], [0, ay + ah - 6e-4]], 20, 40), act);
      const oy = ay + ah * 0.6;
      b.add(zcyl(34e-4, 2e-3, 14), c.m("can", "metal.chrome"), { p: [0, oy, ar - 3e-4] });
      b.add(zcyl(21e-4, 16e-4, 10), "rubber.black", { p: [0, oy, ar + 6e-4] });
      b.mark("tip", [0, oy, ar + 18e-4]);
      b.mark("aim", [0, oy, ar + 18e-4]);
      b.mark("grip", [0, 0.085, 0], GRIP);
    }
  },
  paintbrush: {
    desc: "Paintbrush: artist round or flat (20 cm, lacquered handle, crimped chrome ferrule) or a 25 cm decorator brush; `loaded` state shows wet paint on the bristles",
    category: "tools",
    tags: ["paintbrush", "brush", "paint", "art", "craft", "pottery", "glaze", "decorator"],
    variants: ["round", "flat", "decorator"],
    slots: { handle: "lacquer.red", ferrule: "metal.steel", end: "paint.accent", bristle: "hair.brown", paint: "paint.secondary" },
    anchors: ["grip", "tip"],
    tool: { shape: "stick", forward: [0, 1, 0] },
    heroScale: 1.5,
    states: { loaded: { desc: "wet paint on the bristle tips", default: false, apply: (obj, v) => setVisible(obj, "paint", !!v) } },
    gallery: { loaded: { state: { loaded: true } }, flat: { variant: "flat" }, decorator: { variant: "decorator", state: { loaded: true } } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      if (v === "decorator") {
        const out = [
          [-0.017, 4e-3],
          [0.017, 4e-3],
          [0.019, 0.04],
          [0.0115, 0.075],
          [0.012, 0.1],
          [0.026, 0.132],
          [-0.026, 0.132],
          [-0.012, 0.1],
          [-0.0115, 0.075],
          [-0.019, 0.04]
        ];
        b.add(plate(out, 0.014, [0.012, 0.012, 0.03, 0.02, 0.02, 4e-3, 4e-3, 0.02, 0.02, 0.03], [[0, 0.022, 5e-3]], 3e-3), c.m("handle", "wood.light"));
        b.add(rbox(0.062, 0.036, 0.02, 5e-3), c.m("ferrule"), { p: [0, 0.147, 0] });
        b.add(rbox(0.0625, 4e-3, 0.0205, 15e-4), c.m("ferrule", "metal.brushed"), { p: [0, 0.137, 0] });
        const w2 = 0.057;
        const d2 = 0.0175;
        const len2 = 0.062;
        const tb2 = b.at({ p: [0, 0.161, 0] });
        const to2 = { ridges: 34, amp: 0.05, seed: 4, taperZ: 0.35 };
        tb2.add(hairTuft("flat", w2, d2, len2, 0.03, to2), c.m("bristle", "straw"));
        tb2.part("paint").add(hairTuft("flat", w2, d2, len2, 0.03, { ...to2, coat: { from: 0.66, grow: 0.035 } }), c.m("paint"));
        tb2.mark("tip", [0, len2, 0]);
        b.mark("grip", [0, 0.07, 0], GRIP);
        return;
      }
      const flat = v === "flat";
      const k = 1.22;
      const fy = 0.15;
      b.add(lathe([[0, 0], [24e-4 * k, 5e-4], [34e-4 * k, 8e-3], [49e-4 * k, 0.11], [46e-4 * k, 0.135], [41e-4 * k, fy], [38e-4 * k, fy + 6e-3]], 14, 40), c.m("handle"));
      if (c.overridden("end")) b.add(lathe([[0, 0], [25e-4 * k, 4e-4], [35e-4 * k, 8e-3], [385e-5 * k, 0.018], [36e-4 * k, 0.0186]], 14, 40), c.m("end"));
      const fl = 0.036;
      if (flat) {
        b.add(sweep([[0, fy, 0], [0, fy + fl * 0.5, 0], [0, fy + fl, 0]], (t) => [52e-4 + 46e-4 * t, 52e-4 - 24e-4 * t], { seg: 6, radial: 14, caps: true, up: [1, 0, 0] }), c.m("ferrule"));
      } else {
        b.add(lathe([[5e-3, fy], [54e-4, fy + 2e-3], [54e-4, fy + fl * 0.55], [48e-4, fy + fl * 0.62], [46e-4, fy + fl], [37e-4, fy + fl + 5e-4]], 14, 40), c.m("ferrule"));
      }
      b.add(torus(flat ? 62e-4 : 55e-4, 6e-4, 4, 18), c.m("ferrule"), { p: [0, fy + fl * 0.3, 0], r: [PI / 2, 0, 0], s: flat ? [1.12, 0.78, 1] : 1 });
      const tb = b.at({ p: [0, fy + fl - 2e-3, 0] });
      const w = flat ? 0.0182 : 88e-4;
      const d = flat ? 52e-4 : w;
      const len = flat ? 0.018 : 0.021;
      const type = flat ? "flat" : "paint";
      const splay = flat ? 0.02 : 0.08;
      const to = flat ? { ridges: 22, amp: 0.05, seed: 2, taperZ: 0.4 } : { ridges: 14, amp: 0.08, seed: 2 };
      tb.add(hairTuft(type, w, d, len, splay, to), c.m("bristle", flat ? "hair.auburn" : "hair.brown"));
      tb.part("paint").add(hairTuft(type, w, d, len, splay, { ...to, coat: { from: 0.6, grow: 0.04 } }), c.m("paint"));
      tb.mark("tip", [0, len, 0]);
      b.mark("grip", [0, 0.1, 0], GRIP);
    }
  },
  dustBrush: {
    desc: "Archaeology dust brush: soft flat brush (20 cm, wooden stock, brass ferrule) or a dustpan hand broom (33 cm, bristles facing +Z); `tip` = centre of the bristle line",
    category: "tools",
    tags: ["brush", "dust brush", "archaeology", "excavation", "fossil", "hand broom", "dustpan", "clean"],
    variants: ["soft", "handBroom"],
    slots: { wood: "wood.light", bristle: "straw", ferrule: "metal.brushed", block: "paint.primary" },
    anchors: ["grip", "tip"],
    tool: { shape: "stick", forward: [0, 1, 0] },
    heroScale: 1.3,
    gallery: { handBroom: { variant: "handBroom" } },
    build(c) {
      const b = c.b;
      if (c.variant === "handBroom") {
        const len2 = 0.13;
        const r2 = 0.014;
        const oval2 = 0.72;
        const hb2 = b.at({ p: [0, r2 * 1.25 * oval2, 0] });
        handle(hb2, { type: "straight", len: len2, r: r2, oval: oval2, look: c.m("wood"), at: 0.4 });
        const by = r2 * 1.25 * oval2 + len2 - 0.012;
        const bh = 0.19;
        const stock = plate(
          [
            [-0.012, 0],
            [0.012, 0],
            [0.022, 0.03],
            [0.024, bh - 0.012],
            [0.016, bh],
            [-0.012, bh],
            [-0.016, bh - 0.02],
            [-0.016, 0.03]
          ],
          0.026,
          [6e-3, 6e-3, 0.03, 0.01, 8e-3, 8e-3, 0.01, 0.03],
          [],
          4e-3
        );
        b.add(stock, c.m("block"), { p: [0, by, 0], r: [0, -PI / 2, 0] });
        band(b, by - 6e-3, by + 6e-3, r2 * 1.06, r2 * 1.1, c.m("block"), oval2);
        const bl = bh - 0.026;
        tuftMassZ(b.at({ p: [0, by + 0.013 + bl / 2, 0.016], r: [PI / 2, 0, 0] }), bl, 0.022, 0.075, c.m("bristle"));
        b.mark("tip", [0, by + bh / 2, 0.016 + 0.078], aim([0, 0, 1]));
        b.add(torus(8e-3, 22e-4, 6, 16), c.m("ferrule", "leather"), { p: [0, by + bh + 4e-3, -4e-3] });
        return;
      }
      const len = 0.115;
      const r = 0.0105;
      const oval = 0.7;
      const hb = b.at({ p: [0, r * 1.25 * oval, 0] });
      handle(hb, { type: "straight", len, r, oval, look: c.m("wood"), at: 0.4 });
      const sy = r * 1.25 * oval + len - 6e-3;
      b.add(lathe([[r * 0.8, sy - 0.012], [r * 0.95, sy - 0.012], [r * 1.02, sy - 6e-3], [r * 1.25, sy + 2e-3], [r * 1.25, sy + 6e-3], [r * 0.9, sy + 7e-3]], 16, 40).scale(oval * 1.25, 1, 1), c.m("ferrule"));
      b.add(rbox(0.048, 0.027, 0.0176, 5e-3), c.m("ferrule"), { p: [0, sy + 0.017, 0] });
      b.add(rbox(0.0492, 5e-3, 0.0188, 2e-3), c.m("ferrule", "metal.steel"), { p: [0, sy + 45e-4, 0] });
      const tb = b.at({ p: [0, sy + 0.027, 0] });
      tb.add(hairTuft("flat", 0.046, 0.0158, 0.05, 0.1, { ridges: 40, amp: 0.05, seed: 6, taperZ: 0.15 }), c.m("bristle"));
      b.mark("tip", [0, sy + 0.077, 0], aim([0, 1, 0]));
    }
  },
  broom: {
    desc: "Broom: curling brush (1.3 m, carbon shaft, fabric pad), 45 cm push broom (1.5 m, steel brace) or a witch broom with a gnarled shaft and straw bundle; head up, `grip` + `grip2` on the shaft",
    category: "tools",
    tags: ["broom", "curling", "sweep", "push broom", "witch", "halloween", "clean", "janitor"],
    variants: ["curling", "pushBroom", "witch"],
    slots: { shaft: "paint.dark", head: "paint.primary", pad: "fabric.dark", bristle: "plastic.dark", trim: "paint.accent" },
    anchors: ["grip", "grip2", "tip"],
    tool: { shape: "stick", forward: [0, 1, 0], twoHanded: "grip2" },
    heroScale: 1,
    gallery: { pushBroom: { variant: "pushBroom" }, witch: { variant: "witch" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      if (v === "witch") {
        const L2 = 1.12;
        const pts = [];
        for (let i = 0; i <= 8; i++) {
          const t = i / 8;
          pts.push([(c.rnd() - 0.5) * 0.026 * Math.sin(PI * t), 0.018 + L2 * t, (c.rnd() - 0.5) * 0.026 * Math.sin(PI * t)]);
        }
        pts[8] = [0, L2 + 0.012, 0];
        const shaft = sweep(pts, (t) => 0.015 * (1.15 - 0.3 * t) * (1 + 0.08 * Math.sin(t * 37)), { seg: 28, radial: 9, caps: ["round", true] });
        b.add(grain(crease(shaft, 60), { axis: "y", scale: 300, strength: 0.18, seed: 3 }), c.m("shaft", "wood.dark"));
        strawBundle(b.at({ p: [0, L2 - 0.1, 0] }), 0.26, 0.24, 0.44, c.m("bristle", "straw"), c.m("trim", "leather"), c.seed);
        b.mark("tip", [0, L2 - 0.1 + 0.44, 0], aim([0, 1, 0]));
        b.mark("grip", [0, 0.3, 0], GRIP);
        b.mark("grip2", [0, 0.7, 0], GRIP);
        return;
      }
      const push = v === "pushBroom";
      const L = push ? 1.4 : 1.2;
      const r = push ? 0.0145 : 0.016;
      const shaftLook = c.m("shaft", push ? "wood.light" : "metal.dark");
      b.add(sweep([[0, 0.0155, 0], [0, L / 2, 0], [0, L + 4e-3, 0]], r, { seg: 2, radial: 16, caps: ["round", true] }), shaftLook);
      b.add(lathe([[0, 0], [r * 1, 0], [r * 1.12, 5e-3], [r * 1.12, 0.04], [r * 0.95, 0.044], [r * 0.8, 0.044]], 16, 40), "rubber.black");
      if (!push) {
        band(b, 0.06, 0.34, r * 1.14, r * 1.14, "rubber.grip", 1, 16);
        const y = L;
        b.add(lathe([[r * 0.8, y - 0.03], [r * 0.98, y - 0.032], [r * 1.22, y - 0.028], [r * 1.22, y + 8e-3], [r * 0.9, y + 0.012], [r * 0.6, y + 0.012]], 16, 40), c.m("trim", "plastic.dark"));
        b.add(rbox(0.034, 8e-3, 0.026, 3e-3), "plastic.dark", { p: [0, y + 0.012, 0] });
        for (const s of [-1, 1]) b.add(rbox(5e-3, 0.03, 0.022, 2e-3), "plastic.dark", { p: [s * 0.0115, y + 0.03, 0] });
        b.add(rbox(0.012, 0.03, 0.018, 3e-3), c.m("head"), { p: [0, y + 0.036, 0] });
        b.add(xcyl(4e-3, 0.032, 10), "metal.steel", { p: [0, y + 0.03, 0] });
        const hw = 0.27;
        b.add(rbox(hw, 0.04, 0.07, 0.012), c.m("head"), { p: [0, y + 0.068, 0] });
        for (const s of [-1, 1]) b.add(rbox(0.014, 0.0405, 0.0705, 4e-3), "paint.white", { p: [s * 0.075, y + 0.068, 0] });
        bristleComb(b.at({ p: [0, y + 0.084, 0] }), { w: hw - 0.012, d: 0.058, len: 0.062, pitch: 0.0115, look: c.m("pad", "hair.black"), fan: 0.12, seed: 4, core: 0.6 });
        b.mark("tip", [0, y + 0.146, 0], aim([0, 1, 0]));
      } else {
        band(b, L - 0.06, L - 2e-3, r * 1.15, r * 1.15, "metal.steel", 1, 16);
        const y = L;
        b.add(rbox(0.45, 0.045, 0.07, 0.01), c.m("head", "wood.mid"), { p: [0, y + 0.0225, 0] });
        bristleComb(b.at({ p: [0, y + 0.04, 0] }), { w: 0.436, d: 0.058, len: 0.08, pitch: 0.0121, look: c.m("bristle"), fan: 0.05, seed: 2 });
        for (const s of [-1, 1]) {
          b.add(rod([0, y - 0.16, 0], [s * 0.11, y + 2e-3, 0], 65e-4, 65e-4, 10), "metal.steel");
          b.add(zcyl(9e-3, 0.074, 12), c.m("trim"), { p: [s * 0.11, y + 4e-3, 0] });
        }
        b.add(lathe([[r * 0.9, y - 0.178], [r * 1.05, y - 0.178], [r * 1.35, y - 0.172], [r * 1.35, y - 0.148], [r * 1.05, y - 0.142], [r * 0.9, y - 0.142]], 16, 40), "metal.steel");
        b.mark("tip", [0, y + 0.12, 0], aim([0, 1, 0]));
      }
      b.mark("grip", [0, L * 0.32, 0], GRIP);
      b.mark("grip2", [0, L * 0.72, 0], GRIP);
    }
  },
  rake: {
    desc: "Rake: wooden zen-garden rake (1.4 m, broad teeth), steel bow garden rake or a fan leaf rake; head up, tines point +Z, `tip` = centre of the tine line",
    category: "tools",
    tags: ["rake", "zen garden", "garden", "leaves", "sand", "yard", "farm"],
    variants: ["zen", "garden", "leaf"],
    slots: { shaft: "wood.light", head: "wood.mid", metal: "metal.steel", trim: "paint.primary", cord: "fabric.dark" },
    anchors: ["grip", "grip2", "tip"],
    tool: { shape: "stick", forward: [0, 1, 0], twoHanded: "grip2" },
    heroScale: 1,
    gallery: { garden: { variant: "garden" }, leaf: { variant: "leaf" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const L = v === "zen" ? 1.3 : v === "garden" ? 1.35 : 1.25;
      const r = 0.0148;
      b.add(sweep([[0, 0.0155, 0], [0, L / 2, 0], [0, L + 0.02, 0]], r, { seg: 2, radial: 16, caps: ["round", true] }), c.m("shaft"));
      b.add(lathe([[0, 0], [r * 1, 0], [r * 1.1, 4e-3], [r * 1.1, 0.034], [r * 0.95, 0.038], [r * 0.8, 0.038]], 16, 40), c.m("trim", "rubber.black"));
      b.mark("grip", [0, L * 0.3, 0], GRIP);
      b.mark("grip2", [0, L * 0.7, 0], GRIP);
      if (v === "zen") {
        const y = L + 0.04;
        b.add(rbox(0.54, 0.05, 0.034, 8e-3), c.m("head"), { p: [0, y, 0] });
        const n2 = 8;
        for (let i = 0; i < n2; i++) {
          const x = -0.24 + i * 0.48 / (n2 - 1);
          b.add(
            plate([[-0.014, 0], [0.014, 0], [0.011, 0.06], [5e-3, 0.092], [-5e-3, 0.092], [-0.011, 0.06]], 0.02, [2e-3, 2e-3, 0.01, 5e-3, 5e-3, 0.01], [], 3e-3),
            c.m("head"),
            { p: [x, y - 6e-3, 0.012], r: [PI / 2, 0, 0] }
          );
        }
        for (const s of [-1, 1]) b.add(rod([0, y - 0.22, 0], [s * 0.15, y - 0.02, 0], 95e-4, 95e-4, 10), c.m("shaft"));
        band(b, y - 0.07, y - 0.026, r * 1.25, r * 1.25, c.m("cord"), 1, 16);
        b.mark("tip", [0, y - 6e-3, 0.104], aim([0, 0, 1]));
        return;
      }
      if (v === "garden") {
        const y = L + 0.1;
        const hw = 0.42;
        b.add(lathe([[r * 0.9, L - 0.05], [r * 1, L - 0.05], [r * 1.12, L - 0.045], [r * 1.12, L + 0.02], [r * 0.6, L + 0.03], [0, L + 0.03]], 16, 40), c.m("metal"));
        b.add(rbox(hw, 0.022, 0.024, 6e-3), c.m("metal"), { p: [0, y, 0] });
        for (const s of [-1, 1]) {
          b.add(sweep([[0, L + 0.022, 0], [s * 0.06, L + 0.03, 0], [s * 0.15, L + 0.048, 0], [s * 0.2, L + 0.075, 0], [s * 0.199, y - 6e-3, 0]], ov(95e-4, 75e-4), { seg: 18, radial: 8, caps: true, up: [0, 0, 1] }), c.m("metal"));
        }
        const n2 = 16;
        for (let i = 0; i < n2; i++) {
          const x = -(hw / 2 - 0.012) + i * (hw - 0.024) / (n2 - 1);
          const q = [[x, y, 4e-3], [x, y - 2e-3, 0.04], [x, y - 0.011, 0.066], [x, y - 0.03, 0.084]];
          const rr = [48e-4, 44e-4, 36e-4, 16e-4];
          for (let k = 0; k < 3; k++) b.add(rod(q[k], q[k + 1], rr[k], rr[k + 1], 8), c.m("metal"));
          for (let k = 1; k < 3; k++) b.add(sphere(rr[k], 8, 6), c.m("metal"), { p: q[k] });
        }
        b.mark("tip", [0, y - 0.03, 0.084], aim([0, 0, 1]));
        return;
      }
      const n = 17;
      const metal = c.m("metal", 4168776);
      const fan = [];
      for (let i = 0; i <= 10; i++) {
        const a = -0.72 + 1.44 * i / 10;
        fan.push([Math.sin(a) * 0.1, Math.cos(a) * 0.1]);
      }
      fan.push([0.016, 0], [-0.016, 0]);
      b.add(plate(fan, 0.016, 4e-3, [], 3e-3), c.m("trim"), { p: [0, L - 4e-3, 0] });
      for (let i = 0; i < n; i++) {
        const a = -0.66 + 1.32 * i / (n - 1);
        const dx = Math.sin(a);
        const dy = Math.cos(a);
        const P = (k, z) => [dx * k, L + dy * k, z];
        b.add(strip([P(0.06, 0), P(0.2, 0), P(0.4, 4e-3), P(0.44, 0.03), P(0.445, 0.06)], 12e-4, 6e-3, [0, 0, 1], 10), metal);
      }
      const brace = [];
      for (let i = 0; i <= 12; i++) {
        const a = -0.7 + 1.4 * i / 12;
        brace.push([Math.sin(a) * 0.26, L + Math.cos(a) * 0.26, 26e-4]);
      }
      b.add(strip(brace, 18e-4, 55e-4, [0, 0, 1], 24), metal);
      b.mark("tip", [0, L + 0.445, 0.06], aim([0, 0, 1]));
    }
  }
};
export {
  lib31a
};
