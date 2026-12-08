/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Path } from "@iwsdk/core";
import { aim, basis, gripRot } from "../builder.js";
import { lathe, noise3, polyShape, rbox, rng, rod, rrectShape } from "../core.js";
import { blob, cbox, cyl, deform, ellipsoid, extrude, faceted, grain, helix, rboxN, roundShape, sphere, surface, sweep, torus } from "../geo.js";
import { tint } from "../look.js";
const PI = Math.PI;
const TAU = PI * 2;
const GRIP = gripRot([0, 1, 0], [0, 0, 1]);
const clamp01 = (v) => Math.min(1, Math.max(0, Number(v)));
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
function zcyl(r, h, seg = 16, rTop = r) {
  return cyl(r, h, seg, rTop).translate(0, -h / 2, 0).rotateX(PI / 2);
}
function xcyl(r, h, seg = 16, rTop = r) {
  return cyl(r, h, seg, rTop).translate(0, -h / 2, 0).rotateZ(-PI / 2);
}
function plate(pts, t, radii = 0, holes = [], bevel = 1e-3) {
  const s = radii ? roundShape(pts, radii, 3) : polyShape(pts);
  for (const h of holes) {
    const p = new Path();
    p.moveTo(h[0][0], h[0][1]);
    for (let i = 1; i < h.length; i++) p.lineTo(h[i][0], h[i][1]);
    p.closePath();
    s.holes.push(p);
  }
  return extrude(s, t, { bevel, bevelSegs: 1, curveSegs: 6 });
}
function plateX(pts, t, radii = 0, holes = [], bevel = 1e-3) {
  return plate(pts, t, radii, holes, bevel).rotateY(-PI / 2);
}
function plateY(pts, t, radii = 0, holes = [], bevel = 1e-3) {
  return plate(pts, t, radii, holes, bevel).rotateX(PI / 2);
}
function circlePts(cx, cy, r, n = 16) {
  return Array.from({ length: n }, (_, i) => [cx + Math.cos(i / n * TAU) * r, cy + Math.sin(i / n * TAU) * r]);
}
function wallRing(w, d, r, t, h, bevel = 1e-3) {
  const s = rrectShape(w, d, r);
  s.holes.push(rrectShape(w - 2 * t, d - 2 * t, Math.max(1e-3, r - t)));
  const g = extrude(s, h - 2 * bevel, { bevel, bevelSegs: 1, curveSegs: 4 });
  return g.rotateX(-PI / 2).translate(0, h / 2, 0);
}
const sq = (n = 0.35) => (a) => {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [Math.sign(c) * Math.pow(Math.abs(c), n), Math.sign(s) * Math.pow(Math.abs(s), n)];
};
function show(obj, name, on) {
  const p = obj.getObjectByName(name);
  if (p) p.visible = on;
}
function ribs(g, axis, pitch, depth = 0.25) {
  return tint(g, (x, y, z) => 1 - depth * Math.pow(Math.abs(Math.sin((axis === "x" ? x : axis === "y" ? y : z) / pitch * PI)), 8));
}
function wisp(b, o) {
  const p = b.part(o.name);
  const seed = o.seed ?? 3;
  const rnd = rng(seed);
  const ph = rnd() * TAU;
  const [lx, lz] = o.lean ?? [0, 0];
  const pts = Array.from({ length: 8 }, (_, i) => {
    const t = i / 7;
    return [Math.sin(ph + t * 5) * o.r * 0.9 * t + lx * t, t * o.rise, Math.cos(ph + t * 3.6) * o.r * 0.6 * t + lz * t];
  });
  const g = sweep(pts, (t) => o.r * (0.18 + 0.82 * Math.pow(t, 0.7)), { seg: 16, radial: 9, caps: ["round", "round"] });
  deform(g, (v) => {
    const k = o.r * 0.35;
    v.x += (noise3(v.x * 90 / o.r, v.y * 60 / o.r, v.z * 90 / o.r, seed) - 0.5) * k * (v.y / o.rise);
    v.z += (noise3(v.x * 90 / o.r + 7, v.y * 60 / o.r, v.z * 90 / o.r, seed + 1) - 0.5) * k * (v.y / o.rise);
  });
  p.add(g, o.look ?? "steam");
  const top = pts[pts.length - 1];
  p.add(blob(o.r * 1.15, { seed: seed + 2, amp: 0.25, detail: 2, smoothDeg: 80 }), o.look ?? "steam", { p: [top[0], top[1] - o.r * 0.2, top[2]] });
  p.add(blob(o.r * 0.8, { seed: seed + 3, amp: 0.25, detail: 2, smoothDeg: 80 }), o.look ?? "steam", { p: [top[0] + o.r * 0.8, top[1] - o.r * 0.9, top[2]] });
  return p;
}
function airBlast(b, o) {
  const p = b.part(o.name);
  const seed = o.seed ?? 2;
  const rnd = rng(seed);
  const core = sweep([[0, 0, 0], [0, o.len * 0.35, 0], [0, o.len * 0.7, 0], [0, o.len * 0.86, 0]], (t) => o.r * (0.3 + 1.05 * t), { seg: 14, radial: 12, caps: [true, "round"] });
  deform(core, (v) => {
    const k = 1 + 0.3 * (noise3(v.x * 40 / o.r, v.y * 12 / o.r, v.z * 40 / o.r, seed) - 0.5) * Math.min(1, v.y / (o.r * 2));
    v.x *= k;
    v.z *= k;
  });
  p.add(core, "steam");
  const n = 5;
  for (let i = 0; i < n; i++) {
    const t = (i + 1) / n;
    const rr = o.r * (0.45 + 0.75 * t);
    const a = rnd() * TAU;
    const y = t * o.len * 0.82;
    const off = o.r * (0.3 + 0.9 * t) * 0.7;
    p.add(blob([rr, rr * 1.3, rr], { seed: seed + i, amp: 0.2, detail: 2, smoothDeg: 80 }), "steam", { p: [Math.cos(a) * off, y, Math.sin(a) * off] });
  }
  return p;
}
const TB_TOP = 0.165;
const CANT = [
  { tz: 0.049, az: -0.024, pz: 0.084, py: -0.0955, R: 0.092, a0: -0.698, a1: 0.873, ax: 0.256 },
  { tz: -0.049, az: -62e-4, pz: 0.05, py: -0.086, R: 0.1215, a0: -1.047, a1: 0.122, ax: 0.262 }
];
function toolboxOpen(obj, v) {
  const lid = obj.getObjectByName("lid");
  if (obj.userData.variant === "plastic") {
    for (const n of ["claspL", "claspR"]) {
      const cl = obj.getObjectByName(n);
      if (cl) cl.rotation.x = 2.2 * smooth(0, 0.25, v);
    }
    if (lid) lid.rotation.x = -1.95 * smooth(0.15, 1, v);
    return;
  }
  if (lid) lid.rotation.x = -1.98 * smooth(0, 0.45, v);
  const tv = smooth(0.25, 1, v);
  CANT.forEach((k, i) => {
    const a = k.a0 + (k.a1 - k.a0) * tv;
    const arm = obj.getObjectByName(`arm${i}`);
    if (arm) arm.rotation.x = a;
    const tray = obj.getObjectByName(`tray${i}`);
    if (tray) {
      tray.position.z = k.tz + (Math.sin(a) - Math.sin(k.a0)) * k.R;
      tray.position.y = TB_TOP - 0.05 + (Math.cos(a) - Math.cos(k.a0)) * k.R;
    }
  });
}
const LEVELS = {
  level60: { L: 0.6, h: 0.054, w: 0.028 },
  level120: { L: 1.2, h: 0.064, w: 0.03 },
  torpedo: { L: 0.23, h: 0.042, w: 0.024 }
};
const TONGS = {
  blacksmith: { pivot: 0.355, open: 0.24, look: "metal.iron" },
  kitchen: { pivot: 0.018, open: 0.1, look: "metal.brushed" },
  crucible: { pivot: 0.15, open: 0.22, look: "metal.chrome" },
  ice: { pivot: 0.016, open: 0.22, look: "metal.chrome" }
};
const FORGE = { s: 2.4, T: 0.035, Y0: 0.45, zp: -0.52, Yp: 0.98, d: 0.37 };
const FORGE_K0 = 0.3;
function bellowsShear(obj, v) {
  const forge = obj.userData.variant === "forge";
  const k = forge ? FORGE_K0 - 0.25 * v : 0.36 - 0.3 * v;
  const zh = forge ? 0.12 * FORGE.s : 0.12;
  const top = obj.getObjectByName("top");
  if (top) {
    top.matrixAutoUpdate = false;
    top.matrix.set(1, 0, 0, 0, 0, 1, -k, k * zh, 0, 0, 1, 0, 0, 0, 0, 1);
    top.matrixWorldNeedsUpdate = true;
  }
  const pleats = obj.getObjectByName("pleats");
  if (pleats) pleats.scale.y = k;
  show(obj, "puff", v >= 0.5);
  if (forge) {
    const ze = FORGE.zp + FORGE.d;
    const sin = Math.max(-0.9, Math.min(0.9, (k - FORGE_K0) * (zh - ze) / FORGE.d));
    const th = Math.asin(sin);
    const lever = obj.getObjectByName("lever");
    if (lever) lever.rotation.x = -th;
    const link = obj.getObjectByName("link");
    if (link) link.position.set(0, FORGE.Yp + FORGE.d * sin, FORGE.zp + FORGE.d * Math.cos(th));
  }
}
const lib41 = {
  // ================================================================== toolbox
  toolbox: {
    desc: "Toolbox, 50 x 22 x 24 cm: red steel cantilever box (hinged lid, two trays that fan out on linkage arms, carry handle) or a black plastic case with yellow clasps and a lift-out tray; `open` 0..1",
    category: "tools",
    tags: ["toolbox", "tool box", "cantilever", "tool case", "repair", "mechanic", "garage", "bomb defusal", "storage"],
    variants: ["cantilever", "plastic"],
    slots: { body: "paint.primary", trim: "metal.steel", handle: "plastic.dark", clasp: "plastic.accent" },
    anchors: ["grip", "inside", "tray0", "tray1", "lid"],
    heroScale: 1.1,
    states: {
      open: {
        desc: "lid and trays 0..1 (lid swings up first, then the cantilever trays fan out to the front)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => toolboxOpen(obj, clamp01(v))
      }
    },
    gallery: { open: { state: { open: 1 } }, half: { state: { open: 0.6 } }, plastic: { variant: "plastic" }, plasticOpen: { variant: "plastic", state: { open: 1 } } },
    build(c) {
      const b = c.b;
      const W = 0.5;
      const D = 0.22;
      if (c.variant === "plastic") {
        const body2 = c.m("body", "plastic.dark");
        const grey = c.m("trim", "plastic.grey");
        const hb2 = 0.17;
        const t2 = 6e-3;
        b.add(rbox(W - 0.01, 0.012, D - 0.01, 5e-3), body2, { p: [0, 8e-3, 0] });
        b.add(wallRing(W, D, 0.03, t2, hb2 - 4e-3), body2, { p: [0, 4e-3, 0] });
        b.add(wallRing(W + 6e-3, D + 6e-3, 0.033, 9e-3, 0.014), body2, { p: [0, hb2 - 0.034, 0] });
        for (const x of [-0.17, 0.17]) b.add(rbox(0.05, 6e-3, D - 0.03, 2e-3), "rubber.black", { p: [x, 3e-3, 0] });
        for (const x of [-0.16, 0.16]) b.add(rbox(0.05, 0.034, 0.01, 3e-3), body2, { p: [x, hb2 - 0.028, D / 2 + 2e-3] });
        for (const z of [-1, 1]) {
          for (const x of [-0.07, 0, 0.07]) b.add(cbox(0.012, hb2 - 0.05, 6e-3), body2, { p: [x, (hb2 - 0.04) / 2 + 0.01, z * (D / 2 + 1e-3)] });
          b.add(cbox(W - 0.07, 8e-3, 5e-3), body2, { p: [0, 0.035, z * (D / 2 + 12e-4)] });
        }
        for (const x of [-1, 1]) for (const z of [-0.05, 0.05]) b.add(cbox(6e-3, hb2 - 0.05, 0.012), body2, { p: [x * (W / 2 + 1e-3), (hb2 - 0.04) / 2 + 0.01, z] });
        for (const [x, n] of [[-0.16, "claspL"], [0.16, "claspR"]]) {
          const cl = b.part(n, { p: [x, hb2 - 0.03, D / 2 + 8e-3] });
          cl.add(xcyl(4e-3, 0.044, 10), c.m("clasp"));
          cl.add(rbox(0.04, 0.046, 7e-3, 3e-3), c.m("clasp"), { p: [0, 0.021, 2e-3] });
          cl.add(rbox(0.03, 6e-3, 0.014, 2e-3), c.m("clasp"), { p: [0, 0.043, -4e-3] });
          cl.add(rbox(0.026, 4e-3, 3e-3, 1e-3), "plastic.dark", { p: [0, 0.012, 58e-4] });
        }
        const tr = b.part("tray0", { p: [0, hb2 - 0.045, 0] });
        tr.add(rbox(W - 0.026, 4e-3, D - 0.026, 15e-4), grey, { p: [0, 2e-3, 0] });
        tr.add(wallRing(W - 0.026, D - 0.026, 0.024, 3e-3, 0.04), grey);
        for (const x of [-0.12, 0.12]) tr.add(rbox(3e-3, 0.034, D - 0.03, 1e-3), grey, { p: [x, 0.019, 0] });
        tr.add(rbox(W - 0.03, 0.034, 3e-3, 1e-3), grey, { p: [0, 0.019, 0.02] });
        tr.add(rod([-0.05, 0.05, -0.035], [0.05, 0.05, -0.035], 6e-3, 6e-3, 10), c.m("handle"));
        for (const x of [-0.05, 0.05]) tr.add(rbox(8e-3, 0.05, 8e-3, 2e-3), c.m("handle"), { p: [x, 0.025, -0.035] });
        b.mark("inside", [0, 0.014, 0]);
        const lid2 = b.part("lid", { p: [0, hb2, -D / 2] });
        const lh = 0.055;
        lid2.add(wallRing(W, D, 0.03, t2, lh - 0.01), body2, { p: [0, 0, D / 2] });
        lid2.add(rbox(W, 0.014, D, 0.012), body2, { p: [0, lh - 0.012, D / 2] });
        lid2.add(wallRing(W + 6e-3, D + 6e-3, 0.033, 9e-3, 0.012), body2, { p: [0, 2e-3, D / 2] });
        for (const x of [-0.12, 0.12]) lid2.add(rbox(0.05, 0.016, 0.034, 7e-3), body2, { p: [x, lh, D / 2] });
        for (const z of [-0.07, 0.07]) lid2.add(cbox(W - 0.08, 5e-3, 0.01), body2, { p: [0, lh - 4e-3, D / 2 + z] });
        lid2.add(rod([-0.11, lh + 0.012, D / 2], [0.11, lh + 0.012, D / 2], 0.011, 0.011, 14), c.m("handle"));
        lid2.mark("grip", [0, lh + 0.012, D / 2], gripRot([1, 0, 0], [0, 0, 1]));
        lid2.mark("tray1", [0, lh - 0.02, D / 2], [PI, 0, 0]);
        for (const x of [-0.16, 0.16]) lid2.add(rbox(0.036, 8e-3, 8e-3, 2e-3), body2, { p: [x, 0.01, D + 6e-3] });
        for (const x of [-0.18, -0.06, 0.06, 0.18]) b.add(xcyl(6e-3, 0.05, 10), body2, { p: [x, hb2, -D / 2 - 3e-3] });
        return;
      }
      const body = c.m("body");
      const trim = c.m("trim");
      const hb = TB_TOP;
      const t = 8e-3;
      b.add(rbox(W - 4e-3, 8e-3, D - 4e-3, 3e-3), body, { p: [0, 0.01, 0] });
      b.add(wallRing(W, D, 8e-3, t, hb - 6e-3), body, { p: [0, 6e-3, 0] });
      b.add(wallRing(W + 4e-3, D + 4e-3, 9e-3, 6e-3, 8e-3), body, { p: [0, hb - 8e-3, 0] });
      for (const x of [-0.22, 0.22]) for (const z of [-0.085, 0.085]) b.add(cyl(0.012, 7e-3, 12), "rubber.black", { p: [x, 0, z] });
      for (const z of [-1, 1]) b.add(rbox(W - 0.08, 0.012, 4e-3, 18e-4), body, { p: [0, 0.06, z * (D / 2 + 5e-4)] });
      b.mark("inside", [0, 0.014, 0]);
      const tw = W - 2 * t - 0.012;
      const trays = [];
      CANT.forEach((k, i) => {
        const tray = b.part(`tray${i}`, { p: [0, hb - 0.05, k.tz] });
        trays.push(tray);
        tray.add(rbox(tw - 2e-3, 4e-3, 0.088, 15e-4), body, { p: [0, 2e-3, 0] });
        tray.add(wallRing(tw, 0.09, 4e-3, 4e-3, 0.05), body);
        for (const x of [-0.16, -0.05, 0.08]) tray.add(cbox(3e-3, 0.036, 0.084), body, { p: [x, 0.02, 0] });
        const pl = k.ax - tw / 2 + 2e-3;
        for (const s of [-1, 1]) tray.add(xcyl(4e-3, pl, 8), trim, { p: [s * (tw / 2 + pl / 2 - 1e-3), 0.025, k.az] });
        const arm = b.part(`arm${i}`, { p: [0, hb + k.py, k.pz] });
        for (const s of [-1, 1]) {
          arm.add(rbox(4e-3, k.R + 0.016, 0.014, 18e-4), trim, { p: [s * k.ax, k.R / 2, 0] });
          arm.add(xcyl(55e-4, 8e-3, 10), trim, { p: [s * (k.ax + 2e-3), 0, 0] });
          arm.add(xcyl(55e-4, 8e-3, 10), trim, { p: [s * (k.ax + 2e-3), k.R, 0] });
        }
        const bl = k.ax - W / 2 + 3e-3;
        for (const s of [-1, 1]) b.add(xcyl(6e-3, bl, 10), trim, { p: [s * (W / 2 + bl / 2 - 2e-3), hb + k.py, k.pz] });
      });
      const lid = b.part("lid", { p: [0, hb, -D / 2] });
      lid.add(rbox(W + 6e-3, 0.02, D + 6e-3, 4e-3), body, { p: [0, 0.01, D / 2] });
      lid.add(rbox(W - 0.06, 4e-3, D - 0.06, 18e-4), body, { p: [0, 0.021, D / 2] });
      for (const x of [-0.075, 0.075]) lid.add(rbox(0.022, 0.012, 0.03, 3e-3), trim, { p: [x, 0.025, D / 2] });
      lid.add(sweep([[-0.072, 0.024, D / 2], [-0.068, 0.048, D / 2], [-0.045, 0.056, D / 2], [0.045, 0.056, D / 2], [0.068, 0.048, D / 2], [0.072, 0.024, D / 2]], 55e-4, { seg: 22, radial: 8 }), trim);
      lid.add(rod([-0.045, 0.056, D / 2], [0.045, 0.056, D / 2], 0.0105, 0.0105, 14), c.m("handle"));
      lid.mark("grip", [0, 0.056, D / 2], gripRot([1, 0, 0], [0, 0, 1]));
      lid.add(rbox(0.04, 0.032, 4e-3, 15e-4), trim, { p: [0, -3e-3, D + 5e-3] });
      b.add(rbox(0.03, 0.02, 6e-3, 2e-3), trim, { p: [0, hb - 0.03, D / 2 + 3e-3] });
      for (const x of [-0.16, 0, 0.16]) b.add(xcyl(5e-3, 0.06, 10), trim, { p: [x, hb + 2e-3, -D / 2 - 4e-3] });
      b.add(rbox(W - 0.03, 0.018, 2e-3, 8e-4), trim, { p: [0, hb - 7e-3, -D / 2 - 12e-4] });
      for (const x of [-0.21, -0.08, 0.08, 0.21]) lid.add(xcyl(5e-3, x === -0.21 || x === 0.21 ? 0.06 : 0.096, 8), trim, { p: [x === -0.21 ? -0.215 : x === 0.21 ? 0.215 : x, 2e-3, -4e-3] });
      lid.add(rbox(W - 0.03, 2e-3, 0.016, 8e-4), trim, { p: [0, 5e-4, 6e-3] });
      const yel = c.m("clasp");
      const hdl = c.m("handle");
      const driver = (p, x, z, len, look) => {
        p.add(lathe([[0, 0], [65e-4, 2e-3], [7e-3, 0.03], [55e-4, 0.04], [0, 0.041]], 10, 40).rotateZ(-PI / 2), look, { p: [x, 0.0115, z] });
        p.add(rod([x + 0.04, 0.0115, z], [x + len, 0.0115, z], 22e-4, 22e-4, 6), trim);
      };
      const socket = (p, x, z, r, h) => {
        p.add(lathe([[r * 0.55, h], [r, h], [r, 0], [r * 0.7, 0], [r * 0.7, h * 0.15], [r * 0.55, h * 0.15], [r * 0.55, h]].reverse(), 8, 40), trim, { p: [x, 4e-3, z] });
      };
      const wrench = (p, x0, x1, z, y, w) => {
        p.add(rbox(x1 - x0 - w * 2, w * 0.35, w, w * 0.15), trim, { p: [(x0 + x1) / 2, y, z] });
        p.add(plate([[0, -w], [w * 0.9, -w * 0.9], [w * 1.2, -w * 0.3], [w * 0.5, -w * 0.25], [w * 0.5, w * 0.25], [w * 1.2, w * 0.3], [w * 0.9, w * 0.9], [0, w]], w * 0.45, 0, [], w * 0.08).rotateX(PI / 2), trim, { p: [x1 - w * 1.1, y, z] });
        p.add(torus(w * 0.7, w * 0.28, 5, 10).rotateX(PI / 2), trim, { p: [x0 + w * 0.6, y, z] });
      };
      CANT.forEach((_k, i) => {
        const tr = trays[i];
        if (i === 0) {
          driver(tr, 0.09, -0.02, 0.13, yel);
          driver(tr, 0.095, 0.018, 0.11, hdl);
          for (const [x, z, r, h] of [[-0.03, -0.02, 9e-3, 0.022], [0, -0.022, 0.011, 0.024], [0.03, -0.018, 0.0125, 0.026], [-0.02, 0.02, 8e-3, 0.02], [0.02, 0.02, 95e-4, 0.022]]) socket(tr, x, z, r, h);
          tr.add(rboxN(0.056, 0.026, 0.056, 0.01), yel, { p: [-0.105, 0.017, 0] });
          tr.add(cyl(0.016, 0.0275, 14), "rubber.black", { p: [-0.105, 4e-3, 0] });
          for (let j = 0; j < 6; j++) tr.add(cyl(35e-4, 0.018, 6), trim, { p: [-0.222 + j % 3 * 0.022, 4e-3, -0.02 + Math.floor(j / 3) * 0.04] });
        } else {
          wrench(tr, -0.155, -0.055, -0.015, 65e-4, 85e-4);
          wrench(tr, -0.15, -0.06, 0.022, 65e-4, 7e-3);
          driver(tr, -0.045, 0, 0.12, yel);
          for (const [x, z, r, h] of [[0.11, -0.02, 0.012, 0.03], [0.145, -0.02, 0.0135, 0.032], [0.185, -0.02, 0.015, 0.034], [0.12, 0.02, 0.01, 0.026], [0.16, 0.02, 0.011, 0.028], [0.2, 0.02, 0.0125, 0.03]]) socket(tr, x, z, r, h);
        }
      });
      b.add(rod([-0.21, 0.026, 0.02], [0.1, 0.026, 0.02], 0.011, 0.012, 10), "wood.mid");
      b.add(rboxN(0.03, 0.026, 0.1, 6e-3), trim, { p: [0.115, 0.027, 0] });
      b.add(cyl(0.014, 0.022, 12).rotateX(PI / 2), trim, { p: [0.115, 0.027, 0.045] });
      wrench(b, -0.22, 0.08, -0.06, 0.02, 0.016);
    }
  },
  // ================================================================== spirit level
  spiritLevel: {
    desc: "Spirit level: aluminium I-beam with a horizontal vial and two plumb vials; 60 cm, 120 cm (hand holes) or 23 cm torpedo (magnetic base). The `bubble` part slides with the `tilt` state; `face` is the contact edge (-Y)",
    category: "tools",
    tags: ["spirit level", "level", "bubble level", "torpedo", "carpentry", "picture hanging", "balance", "diy"],
    variants: ["level60", "level120", "torpedo"],
    slots: { frame: "metal.brushed", vial: "plastic.accent", cap: "plastic.primary", fluid: "liquid.tea" },
    anchors: ["grip", "face", "bubble"],
    tool: { shape: "stick", forward: [0, -1, 0], tip: "face" },
    heroScale: 1.3,
    states: {
      tilt: {
        desc: "tilt -1..1 (0 = level): moves the bubble along the horizontal vial",
        default: 0,
        range: [-1, 1],
        apply: (obj, v) => {
          const bub = obj.getObjectByName("bubble");
          if (bub) bub.position.x = Math.max(-1, Math.min(1, Number(v))) * (obj.userData.variant === "torpedo" ? 0.015 : 0.025);
        }
      }
    },
    gallery: { tilted: { state: { tilt: 1 } }, level120: { variant: "level120" }, torpedo: { variant: "torpedo" } },
    build(c) {
      const b = c.b;
      const v = LEVELS[c.variant] ?? LEVELS.level60;
      const torpedo = c.variant === "torpedo";
      const { L, h, w } = v;
      const frame = c.m("frame");
      const vial = c.m("vial");
      const ft = 45e-4;
      const wt = 32e-4;
      const topL = torpedo ? L - 0.05 : L - 4e-3;
      b.add(rbox(L - 4e-3, ft, w, 15e-4), frame, { p: [0, ft / 2, 0] });
      b.add(rbox(topL, ft, w, 15e-4), frame, { p: [0, h - ft / 2, 0] });
      const wy0 = ft - 1e-3;
      const wy1 = h - ft + 1e-3;
      const outline = torpedo ? [[-L / 2 + 3e-3, wy0], [L / 2 - 3e-3, wy0], [topL / 2, wy1], [-topL / 2, wy1]] : [[-L / 2 + 2e-3, wy0], [L / 2 - 2e-3, wy0], [L / 2 - 2e-3, wy1], [-L / 2 + 2e-3, wy1]];
      const win = torpedo ? 0.026 : 0.039;
      const vy = h / 2;
      const wh = torpedo ? 9e-3 : 0.0125;
      const holes = [[[-win, vy - wh], [win, vy - wh], [win, vy + wh], [-win, vy + wh]]];
      const px = torpedo ? L / 2 - 0.042 : L / 2 - 0.085;
      const pr = torpedo ? 0.01 : 0.015;
      for (const s of [-1, 1]) holes.push(circlePts(s * px, vy, pr, 20));
      if (c.variant === "level120")
        for (const s of [-1, 1]) {
          const hx = s * 0.3;
          const rr = 0.014;
          holes.push([
            ...Array.from({ length: 9 }, (_, i) => [hx + 0.045 + Math.cos(-PI / 2 + i / 8 * PI) * rr, vy + Math.sin(-PI / 2 + i / 8 * PI) * rr]),
            ...Array.from({ length: 9 }, (_, i) => [hx - 0.045 + Math.cos(PI / 2 + i / 8 * PI) * rr, vy + Math.sin(PI / 2 + i / 8 * PI) * rr])
          ]);
        }
      b.add(plate(outline, wt, 0, holes, 6e-4), frame);
      const wi = -6e-4;
      b.add(plate([[-win - 4e-3, vy - wh - 4e-3], [win + 4e-3, vy - wh - 4e-3], [win + 4e-3, vy + wh + 4e-3], [-win - 4e-3, vy + wh + 4e-3]], w * 0.6, 2e-3, [[[-win + wi, vy - wh + wi], [win - wi, vy - wh + wi], [win - wi, vy + wh - wi], [-win + wi, vy + wh - wi]]], 8e-4), vial);
      const vr = torpedo ? 58e-4 : 82e-4;
      const vl = win * 2 - 4e-3;
      b.add(xcyl(vr * 0.9, vl, 16), c.m("fluid"), { p: [0, vy, 0] });
      b.add(lathe([[0, -vl / 2 - 1e-3], [vr * 0.8, -vl / 2 - 1e-3], [vr, -vl / 2 + 2e-3], [vr, vl / 2 - 2e-3], [vr * 0.8, vl / 2 + 1e-3], [0, vl / 2 + 1e-3]], 16, 40).rotateZ(-PI / 2), "glass.clear", { p: [0, vy, 0] });
      for (const s of [-1, 1]) b.add(xcyl(vr * 0.96, 18e-4, 16), "ink", { p: [s * vr * 1.25, vy, 0] });
      for (const s of [-1, 1]) b.add(rbox(5e-3, wh * 2 + 2e-3, w * 0.5, 15e-4), vial, { p: [s * (vl / 2 + 5e-4), vy, 0] });
      const bub = b.part("bubble", { p: [0, vy + vr * 0.55, 0] });
      bub.add(ellipsoid(vr * 1.05, vr * 0.42, vr * 0.72, 14, 8), "paint.white");
      for (const s of [-1, 1]) {
        b.add(torus(pr + 16e-4, 28e-4, 6, 18).scale(1, 1, w * 0.3 / 28e-4), vial, { p: [s * px, vy, 0] });
        b.add(rod([s * px, vy - pr + 1e-3, 0], [s * px, vy + pr - 1e-3, 0], 42e-4, 42e-4, 12), c.m("fluid"));
        b.add(lathe([[0, -pr + 5e-4], [5e-3, -pr + 15e-4], [5e-3, pr - 15e-4], [0, pr - 5e-4]], 12, 40), "glass.clear", { p: [s * px, vy, 0] });
        b.add(ellipsoid(44e-4, 32e-4, 44e-4, 10, 6), "paint.white", { p: [s * px, vy + pr - 45e-4, 0] });
        for (const d of [-1, 1]) b.add(cyl(47e-4, 12e-4, 12), "ink", { p: [s * px, vy + d * 42e-4 - 6e-4, 0] });
      }
      if (torpedo) {
        b.add(rbox(L * 0.6, 3e-3, w * 0.5, 1e-3), "metal.dark", { p: [0, 12e-4, 0] });
        for (const s of [-1, 1])
          b.add(plateX([[-w / 2, 4e-4], [w / 2, 4e-4], [w / 2, h * 0.62], [-w / 2, h * 0.62]], 7e-3, [2e-3, 2e-3, 5e-3, 5e-3]), c.m("cap"), { p: [s * (L / 2 - 35e-4), 0, 0] });
      } else {
        for (const s of [-1, 1]) b.add(rbox(0.014, h + 2e-3, w + 3e-3, 4e-3), c.m("cap"), { p: [s * (L / 2 - 5e-3), h / 2, 0] });
        for (let i = 0; i < 9; i++) b.add(rbox(8e-4, 6e-4, 7e-3, 2e-4), "ink", { p: [-0.14 + i * 0.035, h + 1e-4, w / 2 - 5e-3] });
      }
      const gx = c.variant === "level120" ? 0.3 : torpedo ? 0 : 0.17;
      b.mark("grip", [gx, c.variant === "level120" ? h * 0.5 : h, 0], gripRot([1, 0, 0], [0, -1, 0]));
      b.mark("face", [0, 0, 0], aim([0, -1, 0]));
    }
  },
  // ================================================================== clamp
  clamp: {
    desc: "Clamp: F-clamp 30 cm (steel bar, sliding jaw, wooden screw handle), C-clamp 15 cm (cast frame, T-bar screw) or bench vise 25 cm (cast body bolted down, steel jaws, T-bar handle); `open` sets the jaw gap",
    category: "tools",
    tags: ["clamp", "f-clamp", "bar clamp", "c-clamp", "g-clamp", "vise", "vice", "woodwork", "workbench", "repair"],
    variants: ["fClamp", "cClamp", "vise"],
    slots: { body: "paint.primary", metal: "metal.steel", handle: "wood.mid", dark: "metal.dark" },
    anchors: ["jaw", "handle", "base"],
    heroScale: 1.2,
    states: {
      open: {
        desc: "jaw gap 0..1 (F-clamp 0.5-15 cm, C-clamp 0.3-9 cm, vise 0-12 cm)",
        default: 0.35,
        range: [0, 1],
        apply: (obj, v) => {
          const t = clamp01(v);
          const vt = obj.userData.variant;
          const s = obj.getObjectByName("slide");
          if (!s) return;
          if (vt === "vise") s.position.z = t * 0.12;
          else if (vt === "cClamp") s.position.y = 0.031 + t * 0.087;
          else s.position.y = 0.085 + t * 0.145;
        }
      }
    },
    gallery: { closed: { state: { open: 0 } }, cClamp: { variant: "cClamp" }, vise: { variant: "vise" }, viseOpen: { variant: "vise", state: { open: 1 } } },
    build(c) {
      const b = c.b;
      const metal = c.m("metal");
      const dark = c.m("dark");
      if (c.variant === "vise") {
        const body2 = c.m("body", "paint.secondary");
        b.add(rbox(0.16, 0.014, 0.13, 4e-3), body2, { p: [0, 7e-3, -0.05] });
        for (const x of [-0.065, 0.065])
          for (const z of [-0.1, 0]) {
            b.add(cyl(0.013, 0.016, 10), body2, { p: [x, 0, z] });
            b.add(cyl(0.0105, 16e-4, 10), metal, { p: [x, 0.0155, z] });
            b.add(lathe([[0, 0], [78e-4, 0], [78e-4, 45e-4], [68e-4, 58e-4], [0, 58e-4]], 6, 30), metal, { p: [x, 0.0168, z] });
          }
        b.add(cyl(0.062, 0.02, 22), body2, { p: [0, 0.012, -0.05] });
        b.add(cyl(0.063, 3e-3, 22), dark, { p: [0, 0.027, -0.05] });
        const fixedP = [[-0.013, 0.03], [-0.013, 0.14], [-0.034, 0.14], [-0.062, 0.127], [-0.152, 0.127], [-0.152, 0.104], [-0.112, 0.092], [-0.094, 0.03]];
        b.add(plateX(fixedP, 0.104, [2e-3, 4e-3, 0.01, 0.01, 4e-3, 6e-3, 0.012, 4e-3], [], 3e-3), body2);
        for (const s2 of [-1, 1]) b.add(plateX([[-0.02, 0.036], [-0.02, 0.128], [-0.05, 0.118], [-0.085, 0.04]], 0.012, 4e-3, [], 2e-3), body2, { p: [s2 * 0.052, 0, 0] });
        b.add(rbox(0.07, 6e-3, 0.05, 2e-3), metal, { p: [0, 0.129, -0.125] });
        b.add(ribs(rbox(0.12, 0.034, 8e-3, 15e-4), "x", 3e-3, 0.35), metal, { p: [0, 0.122, -9e-3] });
        const screw = (x, z, dir, part) => {
          part.add(lathe([[0, 0], [42e-4, 0], [36e-4, 8e-4], [0, 11e-4]], 8, 40).rotateX(dir * PI / 2), metal, { p: [x, 0.122, z] });
          part.add(cbox(62e-4, 9e-4, 8e-4), dark, { p: [x, 0.122, z + dir * 1e-3] });
        };
        for (const x of [-0.04, 0.04]) screw(x, -5e-3, 1, b);
        b.mark("jaw", [0, 0.125, -4e-3], aim([0, 0, 1]));
        b.mark("base", [0, 0, -0.05]);
        const sl2 = b.part("slide", { p: [0, 0, 0.35 * 0.12] });
        const moveP = [[5e-3, 0.046], [0.04, 0.05], [0.046, 0.1], [0.036, 0.14], [5e-3, 0.14]];
        sl2.add(plateX(moveP, 0.104, [3e-3, 8e-3, 0.012, 6e-3, 2e-3], [], 3e-3), body2);
        for (const s2 of [-1, 1]) sl2.add(plateX([[6e-3, 0.05], [6e-3, 0.128], [0.032, 0.122], [0.04, 0.054]], 0.012, 4e-3, [], 2e-3), body2, { p: [s2 * 0.052, 0, 0] });
        sl2.add(ribs(rbox(0.12, 0.034, 8e-3, 15e-4), "x", 3e-3, 0.35), metal, { p: [0, 0.122, 1e-3] });
        for (const x of [-0.04, 0.04]) screw(x, -3e-3, -1, sl2);
        sl2.add(rbox(0.052, 0.04, 0.22, 6e-3), body2, { p: [0, 0.066, -0.08] });
        sl2.add(zcyl(0.019, 0.024, 18), body2, { p: [0, 0.066, 0.05] });
        sl2.add(zcyl(7e-3, 0.03, 12), metal, { p: [0, 0.066, 0.06] });
        sl2.add(zcyl(0.014, 0.022, 16), dark, { p: [0, 0.066, 0.068] });
        sl2.add(xcyl(5e-3, 0.15, 10), metal, { p: [0, 0.066, 0.07] });
        for (const s of [-1, 1]) sl2.add(sphere(8e-3, 10, 8), metal, { p: [s * 0.078, 0.066, 0.07] });
        sl2.mark("handle", [0.05, 0.066, 0.07], gripRot([1, 0, 0], [0, 0, 1]));
        return;
      }
      if (c.variant === "cClamp") {
        const body2 = c.m("body");
        const C = [[-0.045, 0], [0.035, 0], [0.035, 0.022], [-0.02, 0.022], [-0.02, 0.128], [0.035, 0.128], [0.035, 0.15], [-0.045, 0.15]];
        const R = [0.014, 4e-3, 4e-3, 0.012, 0.012, 4e-3, 4e-3, 0.014];
        b.add(plate(C, 6e-3, R, [], 1e-3), body2);
        const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
        b.add(plate(rect(-0.045, 0, -0.02, 0.15), 0.014, [0.014, 2e-3, 2e-3, 0.014], [rect(-0.039, 65e-4, -0.026, 0.1435)], 12e-4), body2);
        for (const [y0, y1, rr] of [[0, 0.022, [0.014, 4e-3, 4e-3, 2e-3]], [0.128, 0.15, [2e-3, 4e-3, 4e-3, 0.014]]])
          b.add(plate(rect(-0.045, y0, 0.035, y1), 0.014, rr, [rect(-0.026, y0 + 65e-4, 0.029, y1 - 65e-4)], 12e-4), body2);
        b.add(cyl(0.011, 7e-3, 16), body2, { p: [0.025, 0.02, 0] });
        b.add(cyl(9e-3, 2e-3, 16), metal, { p: [0.025, 0.027, 0] });
        b.add(cyl(0.012, 0.024, 16), body2, { p: [0.025, 0.127, 0] });
        b.mark("jaw", [0.025, 0.029, 0], aim([0, 1, 0]));
        b.mark("base", [0, 0, 0]);
        const sl2 = b.part("slide", { p: [0, 0.031 + 0.35 * 0.087, 0] });
        sl2.add(cyl(48e-4, 0.135, 12), metal, { p: [0.025, 4e-3, 0] });
        sl2.add(sweep(helix(52e-4, 0.12, 30).map(([x, y, z]) => [x, y + 8e-3, z]), 9e-4, { seg: 180, radial: 4 }), metal, { p: [0.025, 0, 0] });
        sl2.add(lathe([[0, 0], [0.0125, 0], [0.0125, 25e-4], [0.011, 35e-4], [65e-4, 45e-4], [55e-4, 75e-4], [0, 75e-4]], 16, 40), metal, { p: [0.025, 0, 0] });
        sl2.add(cyl(7e-3, 0.012, 12), metal, { p: [0.025, 0.133, 0] });
        sl2.add(xcyl(32e-4, 0.075, 8), metal, { p: [0.025, 0.141, 0] });
        for (const s of [-1, 1]) sl2.add(sphere(52e-4, 8, 6), metal, { p: [0.025 + s * 0.038, 0.141, 0] });
        sl2.mark("handle", [0.055, 0.141, 0], gripRot([1, 0, 0], [0, 0, 1]));
        return;
      }
      const body = c.m("body");
      b.add(rbox(0.02, 0.3, 7e-3, 15e-4), metal, { p: [0, 0.155, 0] });
      for (let i = 0; i < 12; i++) b.add(cbox(0.0206, 12e-4, 76e-4), dark, { p: [0, 0.07 + i * 0.019, 0] });
      b.add(rboxN(0.026, 0.01, 0.013, 3e-3), metal, { p: [0, 0.299, 0] });
      for (const s2 of [-1, 1]) b.add(lathe([[0, 0], [32e-4, 0], [26e-4, 12e-4], [0, 16e-4]], 10, 40).rotateX(s2 * PI / 2), metal, { p: [0, 0.299, s2 * 65e-4] });
      const fixed = [[-0.018, 0], [0.098, 0], [0.104, 8e-3], [0.1, 0.03], [0.07, 0.03], [0.04, 0.022], [0.016, 0.036], [-0.018, 0.04]];
      b.add(plate(fixed, 8e-3, [4e-3, 4e-3, 3e-3, 4e-3, 0.01, 0.01, 6e-3, 4e-3], [], 15e-4), body);
      b.add(plate([[-0.016, 2e-3], [0.096, 2e-3], [0.1, 8e-3], [0.097, 0.028], [0.07, 0.028], [0.04, 0.02], [0.016, 0.034], [-0.016, 0.038]], 0.0135, [3e-3, 3e-3, 3e-3, 3e-3, 0.01, 0.01, 6e-3, 3e-3], [[[0.012, 8e-3], [0.088, 8e-3], [0.088, 0.022], [0.07, 0.022], [0.04, 0.015], [0.016, 0.027], [0.012, 0.027]]], 12e-4), body);
      b.add(cyl(0.012, 5e-3, 16), "plastic.dark", { p: [0.085, 0.03, 0] });
      b.mark("jaw", [0.085, 0.035, 0], aim([0, 1, 0]));
      b.mark("base", [0, 0, 0]);
      const sl = b.part("slide", { p: [0, 0.085 + 0.35 * 0.145, 0] });
      const armP = [[-0.018, -8e-3], [0.072, -6e-3], [0.098, -8e-3], [0.098, 0.014], [0.072, 0.016], [0.03, 0.026], [-0.018, 0.03]];
      sl.add(plate(armP, 8e-3, [4e-3, 0.01, 4e-3, 4e-3, 0.012, 8e-3, 4e-3], [], 15e-4), body);
      sl.add(plate(armP, 0.0135, [4e-3, 0.01, 4e-3, 4e-3, 0.012, 8e-3, 4e-3], [[[0.014, -1e-3], [0.064, 0], [0.064, 0.01], [0.03, 0.018], [0.014, 0.02]]], 12e-4), body);
      sl.add(rboxN(0.03, 0.044, 0.016, 4e-3), body, { p: [0, 0.01, 0] });
      sl.add(cyl(0.0105, 0.03, 16), body, { p: [0.085, -9e-3, 0] });
      sl.add(cyl(45e-4, 0.075, 12), metal, { p: [0.085, -0.045, 0] });
      sl.add(sweep(helix(48e-4, 0.036, 10).map(([x, y, z]) => [x, y - 0.047, z]), 8e-4, { seg: 64, radial: 4 }), metal, { p: [0.085, 0, 0] });
      sl.add(lathe([[0, 0], [0.012, 0], [0.012, 4e-3], [6e-3, 7e-3], [0, 7e-3]], 16, 40), "plastic.dark", { p: [0.085, -0.0512, 0] });
      const hp = [[0, 0.028], [7e-3, 0.028], [0.013, 0.036], [0.016, 0.06], [0.015, 0.09], [0.012, 0.11], [0, 0.112]];
      sl.add(grain(lathe(hp, 14, 40), { axis: "y", scale: 60, strength: 0.12 }), c.m("handle"), { p: [0.085, 0, 0] });
      sl.add(cyl(8e-3, 8e-3, 14), metal, { p: [0.085, 0.022, 0] });
      sl.mark("handle", [0.085, 0.07, 0], GRIP);
    }
  },
  // ================================================================== soldering iron
  solderingIron: {
    desc: "Soldering iron, 22 cm pen-style (foam grip, steel barrel, conical tip) resting in a coiled-wire stand with a sponge tray and a spool of solder wire; or the iron alone. `hot` makes the tip glow and smoke",
    category: "tools",
    tags: ["soldering iron", "solder", "electronics", "circuit", "repair", "bomb defusal", "robot", "workbench"],
    variants: ["stand", "iron"],
    slots: { grip: "rubber.grip", body: "plastic.primary", barrel: "metal.steel", base: "plastic.dark", sponge: "fabric.accent", spool: "plastic.primary" },
    anchors: ["grip", "tip", "stand"],
    tool: { shape: "stick", forward: [0, 0, 1] },
    heroScale: 1.4,
    // the default variant is a bench station (base, coil, sponge, reel, cord), not a hand-held object
    budget: "medium",
    states: {
      hot: {
        desc: "tip glows orange with a wisp of smoke",
        default: false,
        apply: (obj, v) => {
          show(obj, "glow", !!v);
          show(obj, "smoke", !!v);
        }
      }
    },
    gallery: { hot: { state: { hot: true } }, iron: { variant: "iron" } },
    build(c) {
      const b = c.b;
      const stand = c.variant !== "iron";
      const u = [0.876, 0.482, 0];
      const C0 = [-0.068, 0.052, -0.01];
      const T = stand ? [C0[0] + u[0] * 6e-3, C0[1] + u[1] * 6e-3, C0[2]] : [0, 0.0105, 0.11];
      const iron = b.part("iron", { p: T, r: stand ? aim([-u[0], -u[1], -u[2]]) : [0, 0, 0] });
      const L = (pts, seg = 16) => lathe(pts.map(([r, y]) => [r, -y]).reverse(), seg, 40).rotateX(PI / 2);
      iron.add(L([[0, 0], [12e-4, 3e-3], [24e-4, 0.012], [26e-4, 0.024], [0, 0.024]], 14), "metal.dark");
      iron.add(L([[0, 0.02], [36e-4, 0.02], [36e-4, 0.074], [0, 0.074]], 14), c.m("barrel"));
      iron.add(L([[0, 0.019], [48e-4, 0.019], [5e-3, 0.022], [5e-3, 0.03], [45e-4, 0.032], [0, 0.032]], 6), c.m("barrel"));
      iron.add(L([[0, 0.072], [58e-4, 0.072], [64e-4, 0.08], [64e-4, 0.084], [0, 0.084]], 16), c.m("body"));
      const grip = L([[0, 0.083], [85e-4, 0.084], [0.0105, 0.092], [0.0108, 0.13], [98e-4, 0.162], [85e-4, 0.168], [0, 0.168]], 18);
      iron.add(ribs(grip, "z", 6e-3, 0.18), c.m("grip"));
      iron.add(L([[0, 0.165], [82e-4, 0.166], [75e-4, 0.198], [5e-3, 0.206], [0, 0.206]], 16), c.m("body"));
      iron.add(L([[0, 0.204], [42e-4, 0.204], [32e-4, 0.222], [0, 0.222]], 10), "rubber.black");
      iron.mark("tip", [0, 0, 0]);
      iron.mark("grip", [0, 0, -0.12], gripRot([0, 0, 1], [0, 1, 0]));
      const glow = iron.part("glow");
      glow.add(L([[0, -4e-4], [15e-4, 3e-3], [29e-4, 0.012], [31e-4, 0.03], [0, 0.03]], 14), "glow.hot");
      const P = (s) => [T[0] + u[0] * s, T[1] + u[1] * s, T[2] + u[2] * s];
      if (!stand) {
        b.add(sweep([[0, 6e-3, -0.111], [0, 4e-3, -0.14], [0.012, 25e-4, -0.17], [0.04, 25e-4, -0.19], [0.075, 25e-4, -0.18], [0.095, 4e-3, -0.155]], 25e-4, { seg: 22, radial: 8 }), "rubber.black");
        const plug = b.at({ p: [0.1, 9e-3, -0.145], r: [0, 0.6, 0] });
        plug.add(cyl(4e-3, 0.012, 10, 26e-4).rotateX(-PI / 2), "rubber.black", { p: [0, 0, -0.024] });
        plug.add(rboxN(0.024, 0.016, 0.026, 5e-3), "plastic.dark", { p: [0, 0, 0] });
        for (const x of [-6e-3, 6e-3]) plug.add(rod([x, 0, 0.012], [x, 0, 0.03], 22e-4, 22e-4, 8), "metal.brass");
        wisp(b.at({ p: [0, 0.014, 0.112] }), { name: "smoke", r: 6e-3, rise: 0.08, seed: 4 });
        b.mark("stand", [0, 0, 0]);
        return;
      }
      const base = c.m("base");
      b.add(rboxN(0.18, 0.016, 0.11, 6e-3, 2, 1, 2), base, { p: [0, 0.01, 0] });
      for (const x of [-0.08, 0.08]) for (const z of [-0.045, 0.045]) b.add(cyl(7e-3, 3e-3, 10), "rubber.black", { p: [x, 0, z] });
      b.add(rboxN(0.07, 0.012, 0.024, 4e-3), base, { p: [-0.045, 0.022, 0.04] });
      b.add(lathe([[0, 0], [95e-4, 0], [95e-4, 8e-3], [8e-3, 0.01], [0, 0.0105]], 18, 40), c.m("body"), { p: [-0.06, 0.027, 0.04] });
      b.add(cbox(16e-4, 12e-4, 7e-3), "paint.white", { p: [-0.06, 0.0378, 0.044] });
      for (let i = 0; i < 5; i++) {
        const a = -PI * 0.75 + i / 4 * PI * 1.5;
        b.add(cbox(12e-4, 8e-4, 3e-3), "paint.white", { p: [-0.06 + Math.sin(a) * 0.0125, 0.0281, 0.04 + Math.cos(a) * 0.0125], r: [0, a, 0] });
      }
      b.add(rboxN(0.012, 6e-3, 0.014, 2e-3), "rubber.black", { p: [-0.03, 0.0305, 0.04], r: [0.25, 0, 0] });
      b.add(sphere(22e-4, 6, 4), "glow.ok", { p: [-0.018, 0.0285, 0.044] });
      b.mark("stand", [0, 0.018, 0]);
      const e2 = [u[1], -u[0], 0];
      const turns = 7;
      const n = turns * 12;
      const coil = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const s = t * 0.085;
        const r = 75e-4 + t * 0.011;
        const a = t * turns * TAU;
        coil.push([C0[0] + u[0] * s + e2[0] * Math.cos(a) * r, C0[1] + u[1] * s + e2[1] * Math.cos(a) * r, C0[2] + Math.sin(a) * r]);
      }
      const steel = c.m("barrel");
      b.add(sweep(coil, 16e-4, { seg: n, radial: 6 }), steel);
      b.add(torus(75e-4, 18e-4, 6, 18), steel, { p: C0, r: aim(u) });
      const low = [C0[0] + e2[0] * 75e-4, C0[1] + e2[1] * 75e-4, C0[2]];
      b.add(rod([low[0], 0.016, low[2]], low, 28e-4, 28e-4, 10), steel);
      b.add(rod([C0[0] + u[0] * 0.07 + e2[0] * 0.0165, 0.016, C0[2]], [C0[0] + u[0] * 0.07 + e2[0] * 0.0165, C0[1] + u[1] * 0.07 + e2[1] * 0.0165, C0[2]], 22e-4, 22e-4, 8), steel);
      b.add(cyl(8e-3, 4e-3, 12), base, { p: [low[0], 0.016, low[2]] });
      b.add(wallRing(0.066, 0.05, 6e-3, 3e-3, 0.014), base, { p: [0.045, 0.017, 0.022] });
      const sponge = rboxN(0.059, 0.011, 0.043, 3e-3, 4, 1, 4);
      deform(sponge, (p) => {
        p.y += (noise3(p.x * 300, 1, p.z * 300, 3) - 0.5) * 18e-4;
      });
      b.add(sponge, c.m("sponge"), { p: [0.045, 0.025, 0.022] });
      const sp = [0.055, 0.017, -0.03];
      b.add(lathe([[0, 0], [0.022, 0], [0.022, 2e-3], [9e-3, 25e-4], [9e-3, 0.0275], [0.022, 0.028], [0.022, 0.03], [0, 0.03]], 24, 50), c.m("spool"), { p: sp });
      b.add(ribs(lathe([[85e-4, 2e-3], [0.0185, 2e-3], [0.019, 4e-3], [0.019, 0.026], [0.0185, 0.028], [85e-4, 0.028]], 24, 0), "y", 12e-4, 0.3), "metal.steel", { p: sp });
      b.add(cyl(45e-4, 5e-4, 12), "rubber.black", { p: [sp[0], sp[1] + 0.03, sp[2]] });
      b.add(sweep([[sp[0] + 0.0175, sp[1] + 0.016, sp[2] - 8e-3], [sp[0] + 0.019, sp[1] + 0.014, sp[2] + 4e-3], [sp[0] + 0.02, sp[1] + 7e-3, sp[2] + 0.016], [sp[0] + 0.017, 0.0189, sp[2] + 0.03], [sp[0] + 6e-3, 0.0189, sp[2] + 0.042]], 8e-4, { seg: 16, radial: 5 }), "metal.steel");
      const R = P(0.222);
      const boot = [0.06, 0.012, -0.055];
      b.add(sweep([R, P(0.236), [R[0] + 0.024, R[1] - 0.02, R[2] - 0.016], [0.105, 0.075, -0.06], [0.085, 0.03, -0.075], [boot[0], boot[1], boot[2] - 0.024], [boot[0], boot[1], boot[2] - 8e-3]], 26e-4, { seg: 26, radial: 8 }), "rubber.black");
      b.add(cyl(58e-4, 0.016, 10, 34e-4).rotateX(-PI / 2), "rubber.black", { p: [boot[0], boot[1], boot[2] + 3e-3] });
      wisp(b.at({ p: [T[0], T[1] + 4e-3, T[2]] }), { name: "smoke", r: 6e-3, rise: 0.09, seed: 4 });
    }
  },
  // ================================================================== utility knife
  utilityKnife: {
    desc: "Utility knife / box cutter, 16 cm: ribbed yellow body with rubber grip, slide button and a trapezoid blade, or a slim snap-off cutter with a scored blade; `blade` 0..1 retracts / extends; `tip` at the point, +Z = cutting edge",
    category: "tools",
    tags: ["utility knife", "box cutter", "stanley knife", "snap-off", "cutter", "cardboard", "parcel", "craft", "carpet"],
    variants: ["trapezoid", "snapOff"],
    slots: { body: "plastic.accent", grip: "rubber.grip", blade: "metal.steel", trim: "metal.chrome" },
    anchors: ["grip", "tip", "edge"],
    tool: { shape: "stick", forward: [0, 1, 0] },
    heroScale: 1.5,
    states: {
      blade: {
        desc: "blade 0..1 (0 = retracted into the body, 1 = fully extended)",
        default: 1,
        range: [0, 1],
        apply: (obj, v) => {
          const t = clamp01(v);
          const snap = obj.userData.variant === "snapOff";
          const bl = obj.getObjectByName("blade");
          const sl = obj.getObjectByName("slider");
          if (bl) bl.position.y = snap ? 0.058 + t * 0.042 : 0.07 + t * 0.037;
          if (sl) sl.position.y = snap ? 0.09 + t * 0.042 : 0.098 + t * 0.03;
        }
      }
    },
    gallery: { retracted: { state: { blade: 0 } }, snapOff: { variant: "snapOff" } },
    build(c) {
      const b = c.b;
      const body = c.m("body");
      const grip = c.m("grip");
      const steel = c.m("blade");
      if (c.variant === "snapOff") {
        const t2 = 0.012;
        const out2 = [[-9e-3, 4e-3], [0, 0], [9e-3, 4e-3], [95e-4, 0.15], [85e-4, 0.163], [-85e-4, 0.165], [-95e-4, 0.15]];
        b.add(plateX(out2, t2, [4e-3, 6e-3, 4e-3, 2e-3, 2e-3, 2e-3, 2e-3], [], 12e-4), body);
        b.add(plateX([[-75e-4, 0.012], [75e-4, 0.012], [8e-3, 0.085], [-8e-3, 0.085]], t2 + 38e-4, 3e-3, [], 6e-4), grip);
        for (let i = 0; i < 10; i++) b.add(cbox(t2 + 56e-4, 16e-4, 0.014), grip, { p: [0, 0.018 + i * 68e-4, 0] });
        b.add(rbox(t2 + 2e-3, 0.012, 0.0195, 2e-3), c.m("trim"), { p: [0, 0.159, 0] });
        b.add(rbox(12e-4, 0.06, 7e-3, 5e-4), c.m("trim"), { p: [-t2 / 2 - 12e-4, 0.12, -2e-3] });
        b.add(rbox(3e-3, 6e-3, 7e-3, 1e-3), c.m("trim"), { p: [-t2 / 2 - 5e-4, 0.148, -2e-3] });
        b.add(rbox(4e-3, 0.06, 2e-3, 6e-4), "plastic.dark", { p: [0, 0.115, -95e-4] });
        const sl2 = b.part("slider", { p: [0, 0.132, 0] });
        sl2.add(rbox(9e-3, 0.016, 6e-3, 2e-3), "plastic.dark", { p: [0, 0, -0.011] });
        for (let i = 0; i < 4; i++) sl2.add(cbox(95e-4, 12e-4, 12e-4), "plastic.dark", { p: [0, -6e-3 + i * 4e-3, -0.0142] });
        const bl2 = b.part("blade", { p: [0, 0.1, 0] });
        const bg2 = plateX([[-45e-4, 0], [45e-4, 0], [45e-4, 0.1], [-45e-4, 0.092]], 7e-4, 0, [], 0);
        tint(bg2, (_x, _y, z) => z > 32e-4 ? 1.18 : 1);
        bl2.add(bg2, steel);
        for (let i = 1; i < 10; i++) {
          const y = 0.1 - i * 9e-3;
          for (const s of [-1, 1]) bl2.add(cbox(3e-4, 5e-4, 98e-4), "metal.dark", { p: [s * 4e-4, y - 4e-3, 0], r: [-Math.atan2(8e-3, 9e-3), 0, 0] });
        }
        bl2.mark("tip", [0, 0.1, 45e-4], aim([0, 0, 1]));
        bl2.mark("edge", [0, 0.09, 45e-4], aim([0, 0, 1]));
        b.mark("grip", [0, 0.06, 0], GRIP);
        return;
      }
      const t = 0.017;
      const out = [[-0.012, 4e-3], [0, 0], [0.013, 3e-3], [0.0165, 0.03], [0.0145, 0.118], [0.0125, 0.138], [-6e-3, 0.156], [-0.0125, 0.152], [-0.0135, 0.06]];
      const nose = (y) => 1 - 0.42 * smooth(0.1, 0.156, y);
      const shellG = plateX(out, t - 44e-4, [5e-3, 8e-3, 5e-3, 0.02, 0.01, 3e-3, 4e-3, 4e-3, 0.02], [], 22e-4);
      deform(shellG, (p) => {
        p.x *= nose(p.y);
      }, true);
      b.add(shellG, body);
      b.add(plateX([[-68e-4, 0.1515], [0.0118, 0.1365], [0.0136, 0.124], [0.0105, 0.124], [92e-4, 0.1335], [-68e-4, 0.146]], t * nose(0.14) + 22e-4, 1e-3, [], 5e-4), c.m("trim"));
      b.add(rboxN(t * 0.9, 6e-3, 0.022, 25e-4), grip, { p: [0, 45e-4, 5e-4] });
      b.add(plateX([[-9e-3, 0.012], [0.01, 0.01], [0.012, 0.04], [0.0105, 0.095], [-95e-4, 0.095], [-0.0105, 0.05]], t + 46e-4, 6e-3, [], 6e-4), grip);
      for (let i = 0; i < 11; i++) b.add(cbox(t + 64e-4, 18e-4, 0.017), grip, { p: [0, 0.02 + i * 68e-4, 5e-4] });
      for (const s of [-1, 1]) b.add(cyl(35e-4, 1e-3, 12).rotateZ(PI / 2), c.m("trim"), { p: [s * (t / 2 * nose(0.115) + 2e-4), 0.115, 2e-3] });
      b.add(rbox(5e-3, 0.05, 2e-3, 6e-4), "plastic.dark", { p: [0, 0.112, -0.0133] });
      const sl = b.part("slider", { p: [0, 0.128, 0] });
      sl.add(rbox(0.011, 0.016, 7e-3, 25e-4), "plastic.dark", { p: [0, 0, -0.0155] });
      for (let i = 0; i < 4; i++) sl.add(cbox(0.0115, 12e-4, 12e-4), "plastic.dark", { p: [0, -55e-4 + i * 37e-4, -0.0192] });
      const bl = b.part("blade", { p: [0, 0.107, 0] });
      const bg = plateX([[-6e-3, 0], [0.011, 0], [0.011, 0.058], [-6e-3, 0.043]], 8e-4, 0, [], 0);
      tint(bg, (_x, _y, z) => z > 8e-3 ? 1.18 : 1);
      bl.add(bg, steel);
      bl.mark("tip", [0, 0.058, 0.011], aim([0, 0, 1]));
      bl.mark("edge", [0, 0.05, 0.011], aim([0, 0, 1]));
      b.mark("grip", [0, 0.055, 0], GRIP);
    }
  },
  // ================================================================== fasteners
  fastener: {
    desc: "Hardware at real size: wood screw 4 cm, nail 6 cm, hex bolt 5 cm, hex nut, washer, lug nut 2.5 cm or pop rivet. Standing head up on the tip; `driven` 0..1 sinks screws, nails, bolts and rivets into the surface at y = 0",
    category: "tools",
    tags: ["screw", "nail", "bolt", "nut", "washer", "lug nut", "wheel nut", "rivet", "hardware", "fastener", "assembly", "flat-pack"],
    variants: ["woodScrew", "nail", "hexBolt", "hexNut", "washer", "lugNut", "rivet"],
    slots: { metal: "metal.steel", dark: "metal.dark" },
    anchors: ["head", "tip"],
    heroScale: 4,
    states: {
      driven: {
        desc: "how far it is driven in, 0..1 (1 = head flush with the surface)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const spec = FASTENER_LEN[obj.userData.variant];
          const p = obj.getObjectByName("body");
          const t = clamp01(v);
          if (spec && p) p.position.y = -t * (spec[0] - spec[1]);
          const bd = obj.getObjectByName("board");
          if (bd) {
            bd.visible = !!spec && t > 1e-3;
            bd.scale.setScalar(bd.visible ? 1 : 1e-4);
          }
        }
      }
    },
    gallery: { nail: { variant: "nail" }, hexBolt: { variant: "hexBolt" }, hexNut: { variant: "hexNut" }, washer: { variant: "washer" }, lugNut: { variant: "lugNut" }, rivet: { variant: "rivet" }, driven: { state: { driven: 0.7 } } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const body = b.part("body");
      const dark = c.m("dark");
      const thread = (r, y0, len, pitch, w, look, ramp = 0.12, k0 = 0.55, per = 12) => {
        const turns = len / pitch;
        const pts = helix(r, len, turns, Math.round(turns * per)).map(([x, y, z]) => {
          const k = k0 + (1 - k0) * smooth(0, ramp, y / len);
          return [x * k, y + y0, z * k];
        });
        body.add(sweep(pts, (t) => w * (0.35 + 0.65 * smooth(0, ramp, t)), { seg: Math.round(turns * per), radial: 5, caps: true }), look);
      };
      const sub = FASTENER_LEN[v];
      if (sub) {
        const bd = b.part("board");
        if (v === "rivet") {
          for (const y of [-15e-4, -45e-4]) bd.add(rbox(0.03, 28e-4, 0.022, 6e-4), "metal.brushed", { p: [4e-3, y, 0] });
        } else if (v === "hexBolt") {
          bd.add(rbox(0.036, 8e-3, 0.028, 1e-3), "paint.dark", { p: [0, -4e-3, 0] });
          bd.add(rbox(0.036, 8e-3, 0.028, 1e-3), "metal.dark", { p: [0, -0.0125, 0] });
        } else {
          const blk = rboxN(0.05, 0.03, 0.036, 15e-4, 4, 2, 3);
          grain(blk, { axis: "x", scale: 400, strength: 0.18 });
          bd.add(blk, "wood.raw", { p: [0, -0.015, 0] });
          bd.add(cyl(52e-4, 4e-4, 16), "wood.dark", { p: [0, -3e-4, 0] });
        }
      }
      if (v === "woodScrew") {
        const metal = c.m("metal", "metal.brass");
        const L = 0.04;
        const rt = 1e-3;
        body.add(lathe([[0, 0], [9e-4, 3e-3], [16e-4, 8e-3], [16e-4, L - 35e-4], [42e-4, L - 8e-4], [42e-4, L - rt], [0, L - rt]], 18, 40), metal);
        const arm = 26e-4;
        const hw = 48e-5;
        const cross = [[hw, hw], [arm, hw * 0.7], [arm, -hw * 0.7], [hw, -hw], [hw * 0.7, -arm], [-hw * 0.7, -arm], [-hw, -hw], [-arm, -hw * 0.7], [-arm, hw * 0.7], [-hw, hw], [-hw * 0.7, arm], [hw * 0.7, arm]];
        body.add(plateY(circlePts(0, 0, 42e-4, 28), rt, 0, [cross], 12e-5), metal, { p: [0, L - rt / 2, 0] });
        body.add(cyl(3e-3, 3e-4, 16), dark, { p: [0, L - rt - 25e-5, 0] });
        thread(185e-5, 12e-4, 0.033, 27e-4, 6e-4, metal, 0.18, 0.4);
        body.mark("head", [0, L, 0], aim([0, 1, 0]));
        body.mark("tip", [0, 0, 0], aim([0, -1, 0]));
        return;
      }
      if (v === "nail") {
        const metal = c.m("metal");
        const L = 0.06;
        const prof = [[0, 0], [15e-4, 45e-4]];
        for (let i = 0; i < 8; i++) prof.push([15e-4, L - 0.012 + i * 12e-4], [163e-5, L - 0.0114 + i * 12e-4]);
        prof.push([15e-4, L - 18e-4], [19e-4, L - 16e-4], [36e-4, L - 6e-4], [36e-4, L], [0, L]);
        body.add(lathe(prof, 14, 40), metal);
        body.mark("head", [0, L, 0], aim([0, 1, 0]));
        body.mark("tip", [0, 0, 0], aim([0, -1, 0]));
        return;
      }
      if (v === "hexBolt") {
        const metal = c.m("metal");
        const L = 0.05;
        const hh = 55e-4;
        body.add(lathe([[0, 0], [32e-4, 0], [39e-4, 8e-4], [39e-4, L - hh], [0, L - hh]], 16, 40), metal);
        thread(39e-4, 4e-4, 0.031, 125e-5, 4e-4, metal, 0.06, 0.82, 10);
        body.add(lathe([[0, L - hh - 2e-4], [72e-4, L - hh - 2e-4], [76e-4, L - hh + 6e-4], [76e-4, L - 8e-4], [68e-4, L], [0, L]], 6, 30), metal);
        body.add(lathe([[0, L - hh - 6e-4], [66e-4, L - hh - 6e-4], [66e-4, L - hh], [0, L - hh]], 24, 40), metal);
        body.mark("head", [0, L, 0], aim([0, 1, 0]));
        body.mark("tip", [0, 0, 0], aim([0, -1, 0]));
        return;
      }
      if (v === "hexNut") {
        const metal = c.m("metal");
        const H = 62e-4;
        const hex = Array.from({ length: 6 }, (_, i) => [Math.cos(i / 6 * TAU) * 74e-4, Math.sin(i / 6 * TAU) * 74e-4]);
        const g = plateY(hex, H, 0, [circlePts(0, 0, 43e-4, 24)], 6e-4);
        body.add(g, metal, { p: [0, H / 2, 0] });
        const turns = 4.5;
        const tp = helix(42e-4, H - 12e-4, turns, 54).map(([x, y, z]) => [x, y + 6e-4, z]);
        body.add(sweep(tp, 45e-5, { seg: 54, radial: 4, caps: true }), dark);
        body.mark("head", [0, H, 0], aim([0, 1, 0]));
        body.mark("tip", [0, 0, 0], aim([0, -1, 0]));
        return;
      }
      if (v === "washer") {
        body.add(lathe([[43e-4, 0], [85e-4, 0], [85e-4, 16e-4], [43e-4, 16e-4], [43e-4, 0]], 48, 40), c.m("metal"));
        body.mark("head", [0, 16e-4, 0], aim([0, 1, 0]));
        body.mark("tip", [0, 0, 0], aim([0, -1, 0]));
        return;
      }
      if (v === "lugNut") {
        const metal = c.m("metal", "metal.chrome");
        body.add(lathe([[0, 0], [68e-4, 0], [98e-4, 45e-4], [98e-4, 52e-4], [0, 52e-4]], 24, 40), metal);
        body.add(lathe([[0, 49e-4], [0.0105, 49e-4], [0.0112, 56e-4], [0.0112, 0.0164], [0.0104, 0.0172], [0, 0.0172]], 6, 30), metal);
        body.add(lathe([[0, 0.0168], [84e-4, 0.0168], [84e-4, 0.0176], [68e-4, 0.0181], [68e-4, 0.0198], [62e-4, 0.0222], [45e-4, 0.0242], [22e-4, 0.0252], [0, 0.0254]], 24, 50), metal);
        body.add(cyl(64e-4, 4e-4, 18), dark, { p: [0, -3e-4, 0] });
        body.mark("head", [0, 0.017, 0], aim([0, 1, 0]));
        body.mark("tip", [0, 0, 0], aim([0, -1, 0]));
        return;
      }
      const alu = c.m("metal", "metal.brushed");
      const steel = c.m("dark", "metal.steel");
      body.add(lathe([[0, 8e-4], [21e-4, 8e-4], [24e-4, 13e-4], [24e-4, 0.0107], [0, 0.0107]], 18, 40), alu);
      body.add(lathe([[0, 0.0104], [48e-4, 0.0104], [48e-4, 0.0109], [36e-4, 0.0121], [16e-4, 0.0126], [0, 0.0126]], 20, 50), alu);
      body.add(rod([0, 0.012, 0], [0, 0.036, 0], 13e-4, 13e-4, 10), steel);
      body.add(lathe([[0, 0.0356], [11e-4, 0.036], [11e-4, 0.0372], [0, 0.0376]], 10, 40), steel);
      body.add(lathe([[0, 0], [12e-4, 0], [19e-4, 4e-4], [19e-4, 1e-3], [0, 1e-3]], 14, 40), steel);
      body.mark("head", [0, 0.0126, 0], aim([0, 1, 0]));
      body.mark("tip", [0, 0, 0], aim([0, -1, 0]));
    }
  },
  // ================================================================== chainsaw
  chainsaw: {
    desc: "Chainsaw, 75 cm: orange engine housing, rear handle with trigger, wrap-around front handle, chain brake guard, 40 cm guide bar with chain and a pull-start cord; `running` blurs the chain and puffs exhaust, `cutting` throws sawdust",
    category: "tools",
    tags: ["chainsaw", "chain saw", "lumberjack", "logging", "tree surgeon", "wood", "cut", "power tool", "forest"],
    variants: ["standard"],
    slots: { body: "plastic.primary", trim: "plastic.dark", bar: "metal.steel", chain: "metal.dark", grip: "rubber.grip" },
    anchors: ["grip", "frontGrip", "grip2", "bar", "tip", "trigger"],
    tool: { shape: "compact", forward: [0, 0, 1], twoHanded: "frontGrip" },
    heroScale: 1,
    states: {
      running: {
        desc: "engine running: the chain blurs and the muffler puffs exhaust (pull the trigger part yourself)",
        default: false,
        apply: (obj, v) => {
          show(obj, "chain", !v);
          show(obj, "blur", !!v);
          show(obj, "exhaust", !!v);
          const t = obj.getObjectByName("trigger");
          if (t) t.rotation.x = v ? 0.25 : 0;
        }
      },
      cutting: {
        desc: "sawdust spray from the underside of the bar",
        default: false,
        apply: (obj, v) => show(obj, "chips", !!v)
      }
    },
    gallery: { running: { state: { running: true, cutting: true } } },
    build(c) {
      const b = c.b;
      const body = c.m("body");
      const trim = c.m("trim");
      b.add(rboxN(0.12, 0.034, 0.28, 0.012, 1, 1, 3), trim, { p: [0, 0.03, -0.07] });
      for (const x of [-0.05, 0.05]) b.add(rbox(0.016, 0.014, 0.26, 5e-3), trim, { p: [x, 7e-3, -0.07] });
      const shell = rboxN(0.15, 0.15, 0.28, 0.035, 2, 2, 4);
      deform(shell, (p) => {
        if (p.y > 0) p.y -= Math.max(0, p.z) * 0.2;
        if (p.y < -0.02) p.x *= 0.92;
      });
      b.add(shell, body, { p: [-5e-3, 0.115, -0.07] });
      b.add(rboxN(0.11, 0.032, 0.13, 0.012, 1, 1, 2), body, { p: [-5e-3, 0.19, -0.135] });
      for (let i = 0; i < 5; i++) b.add(cbox(0.075, 4e-3, 6e-3), trim, { p: [-5e-3, 0.206, -0.18 + i * 0.018] });
      b.add(cyl(0.012, 0.01, 12), trim, { p: [-5e-3, 0.2, -0.085] });
      b.add(rbox(0.152, 0.012, 0.18, 4e-3), "paint.white", { p: [-5e-3, 0.1, -0.08] });
      b.add(rboxN(0.03, 0.13, 0.16, 0.014, 1, 2, 2), body, { p: [-0.085, 0.11, -0.08] });
      b.add(cyl(0.048, 8e-3, 22).rotateZ(PI / 2), trim, { p: [-0.098, 0.11, -0.08] });
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * TAU;
        b.add(cbox(3e-3, 4e-3, 0.026), "rubber.black", { p: [-0.1025, 0.11 + Math.sin(a) * 0.028, -0.08 + Math.cos(a) * 0.028], r: [a, 0, 0] });
      }
      b.add(cyl(0.012, 6e-3, 12).rotateZ(PI / 2), body, { p: [-0.104, 0.11, -0.08] });
      b.add(cyl(6e-3, 6e-3, 10).rotateZ(PI / 2), trim, { p: [-0.1, 0.168, -0.035] });
      b.add(rod([-0.104, 0.168, -0.035], [-0.112, 0.175, -0.035], 18e-4, 18e-4, 6), "rubber.black");
      b.add(rboxN(0.018, 0.02, 0.062, 8e-3), trim, { p: [-0.119, 0.177, -0.035] });
      b.add(cyl(0.017, 0.014, 16).rotateZ(PI / 2), trim, { p: [-0.075, 0.05, -0.18] });
      b.add(cyl(0.013, 0.012, 16).rotateZ(-PI / 2), trim, { p: [0.068, 0.05, -0.16] });
      b.add(rboxN(0.04, 0.09, 0.16, 0.016, 1, 1, 2), trim, { p: [0.07, 0.08, 0] });
      for (const z of [0, 0.035]) b.add(cyl(7e-3, 6e-3, 6).rotateZ(-PI / 2), "metal.dark", { p: [0.09, 0.075, z] });
      b.add(plate([[-0.03, 0.03], [0.03, 0.03], [0.034, 0.06], [0.026, 0.07], [0.018, 0.06], [0.01, 0.075], [2e-3, 0.06], [-6e-3, 0.075], [-0.014, 0.06], [-0.022, 0.07], [-0.03, 0.06]], 4e-3), "metal.dark", { p: [0.04, 0, 0.082] });
      b.add(rboxN(0.07, 0.056, 0.026, 8e-3), "metal.dark", { p: [-0.025, 0.125, 0.07] });
      for (let i = 0; i < 4; i++) b.add(rbox(0.06, 35e-4, 4e-3, 1e-3), "rubber.black", { p: [-0.025, 0.106 + i * 0.012, 0.084] });
      b.add(rbox(8e-3, 0.03, 0.012, 2e-3), "rubber.black", { p: [-0.062, 0.128, 0.07] });
      wisp(b.at({ p: [-0.066, 0.13, 0.07] }), { name: "exhaust", r: 0.012, rise: 0.11, seed: 7, lean: [-0.03, 0.02] });
      const rear = [[0, 0.18, -0.17], [0, 0.21, -0.215], [0, 0.212, -0.28], [0, 0.19, -0.33], [0, 0.12, -0.345], [0, 0.06, -0.32], [0, 0.04, -0.22]];
      b.add(sweep(rear, () => [0.014, 0.012], { seg: 28, radial: 8, up: [1, 0, 0] }), body);
      b.add(sweep([[0, 0.2105, -0.225], [0, 0.2125, -0.25], [0, 0.212, -0.29]], () => [0.0155, 0.0135], { seg: 8, radial: 12, up: [1, 0, 0] }), c.m("grip"));
      b.add(rbox(0.012, 0.012, 0.03, 4e-3), trim, { p: [0, 0.225, -0.24] });
      const trig = b.part("trigger", { p: [0, 0.2, -0.23] });
      trig.add(sweep([[0, 2e-3, 0], [0, -0.014, -6e-3], [0, -0.022, -0.022]], 4e-3, { seg: 8, radial: 6 }), trim);
      b.mark("grip", [0, 0.211, -0.26], gripRot([0, 0, 1], [0, 1, 0]));
      b.mark("trigger", [0, 0.185, -0.24]);
      const fz = 0.015;
      const lean = (y) => fz + (y - 0.08) * 0.22;
      const wrap = [[-0.07, 0.075], [-0.1, 0.12], [-0.104, 0.22], [-0.075, 0.275], [0, 0.29], [0.04, 0.275], [0.05, 0.22], [0.045, 0.18]];
      b.add(sweep(wrap.map(([x, y]) => [x, y, lean(y) + (x < -0.09 ? -0.012 : 0)]), 0.0125, { seg: 32, radial: 8 }), trim);
      b.add(sweep([[-0.07, 0.281, lean(0.281)], [-0.035, 0.2885, lean(0.2885)], [0, 0.29, lean(0.29)], [0.02, 0.286, lean(0.286)]], 0.0142, { seg: 10, radial: 12 }), c.m("grip"));
      b.mark("frontGrip", [-0.03, 0.287, lean(0.287)], gripRot([1, 0, 0], [0, 1, 0]));
      b.mark("grip2", [-0.03, 0.287, lean(0.287)], gripRot([1, 0, 0], [0, 1, 0]));
      b.add(plate([[-0.075, 0.18], [0.045, 0.18], [0.045, 0.255], [0.02, 0.3], [-0.05, 0.3], [-0.075, 0.27]], 6e-3, [0.01, 0.01, 0.02, 0.012, 0.012, 0.02], [], 15e-4), trim, { p: [0, 0, 0.1], r: [-0.18, 0, 0] });
      for (const x of [-0.06, 0.03]) b.add(rod([x, 0.19, 0.068], [x, 0.19, 0.1], 5e-3, 5e-3, 8), trim);
      const xb = 0.05;
      const yb = 0.075;
      const z0 = 0.02;
      const zn = 0.408;
      const rn = 0.022;
      const hh = (z) => 0.034 + (rn - 0.034) * (z - z0) / (zn - z0);
      const outline = [];
      for (let i = 0; i <= 12; i++) {
        const z = z0 + (zn - z0) * i / 12;
        outline.push([z, yb - hh(z)]);
      }
      for (let i = 1; i < 12; i++) {
        const a = -PI / 2 + PI * i / 12;
        outline.push([zn + Math.cos(a) * rn, yb + Math.sin(a) * rn]);
      }
      for (let i = 12; i >= 0; i--) {
        const z = z0 + (zn - z0) * i / 12;
        outline.push([z, yb + hh(z)]);
      }
      const barG = plateX(outline, 65e-4, 0, [], 9e-4);
      tint(barG, (_x, y, z) => Math.abs(y - yb) > hh(Math.min(z, zn)) - 4e-3 ? 1.12 : 0.92);
      b.add(barG, c.m("bar"), { p: [xb, 0, 0] });
      b.add(cyl(0.012, 62e-4, 14).rotateZ(-PI / 2), "metal.dark", { p: [xb - 31e-4, yb, zn] });
      for (const z of [0.15, 0.27]) b.add(cyl(3e-3, 58e-4, 8).rotateZ(-PI / 2), "metal.dark", { p: [xb - 29e-4, yb, z] });
      const per = [];
      const off = 28e-4;
      for (let i = 0; i <= 26; i++) {
        const z = z0 + (zn - z0) * i / 26;
        per.push({ p: [z, yb - hh(z) - off], n: [0, -1] });
      }
      for (let i = 1; i < 14; i++) {
        const a = -PI / 2 + PI * i / 14;
        per.push({ p: [zn + Math.cos(a) * (rn + off), yb + Math.sin(a) * (rn + off)], n: [Math.cos(a), Math.sin(a)] });
      }
      for (let i = 26; i >= 0; i--) {
        const z = z0 + (zn - z0) * i / 26;
        per.push({ p: [z, yb + hh(z) + off], n: [0, 1] });
      }
      for (let i = 1; i < 8; i++) {
        const a = PI / 2 + PI * i / 8;
        per.push({ p: [z0 + Math.cos(a) * (0.034 + off), yb + Math.sin(a) * (0.034 + off)], n: [Math.cos(a), Math.sin(a)] });
      }
      const chainLook = c.m("chain");
      const ch = b.part("chain");
      ch.add(sweep(per.map(({ p }) => [xb, p[1], p[0]]), () => [48e-4, 26e-4], { seg: 96, radial: 6, closed: true, up: [1, 0, 0], curve: "linear" }), chainLook);
      per.forEach(({ p, n }, i) => {
        if (i % 2 || p[0] < 0.05) return;
        const tz = -n[1];
        const ty = n[0];
        const side = i / 2 % 2 ? 1 : -1;
        ch.add(cbox(4e-3, 42e-4, 8e-3), chainLook, { p: [xb + side * 22e-4, p[1] + n[1] * 3e-3, p[0] + n[0] * 3e-3], r: basisYZ([0, n[1], n[0]], [0, ty, tz]) });
      });
      const blur = b.part("blur");
      blur.add(sweep(per.map(({ p, n }) => [xb, p[1] + n[1] * 15e-4, p[0] + n[0] * 15e-4]), () => [62e-4, 42e-4], { seg: 96, radial: 6, closed: true, up: [1, 0, 0], curve: "linear" }), "metal.chrome");
      b.mark("bar", [xb, yb - hh(0.25) - 6e-3, 0.25], aim([0, -1, 0]));
      b.mark("tip", [xb, yb, zn + rn + 6e-3], aim([0, 0, 1]));
      const chips = b.part("chips");
      const S = [xb + 4e-3, yb - hh(0.2) - 6e-3, 0.2];
      const rc = rng(11);
      for (let j = 0; j < 4; j++) {
        const yaw = -0.3 + j / 3 * 0.75;
        const up = 0.15 + rc() * 0.35;
        for (let i = 0; i < 8; i++) {
          const dd = 0.012 + i * 0.011 + rc() * 4e-3;
          const y = Math.max(6e-3, S[1] + up * dd * 0.6 - 2.2 * dd * dd);
          chips.add(cbox(78e-4 - i * 4e-4, 26e-4, 52e-4), "wood.light", { p: [S[0] + Math.sin(yaw) * dd, y, S[2] - Math.cos(yaw) * dd], r: [rc() * PI, rc() * PI, 0] });
        }
      }
      chips.add(blob([0.012, 8e-3, 0.014], { seed: 5, amp: 0.3, detail: 1, smoothDeg: 60 }), "wood.light", { p: [S[0] + 4e-3, S[1] - 2e-3, S[2] - 0.012] });
    }
  },
  // ================================================================== crowbar
  crowbar: {
    desc: "Crowbar / pry bar: 60 cm red hex steel bar with a curved, split claw (gooseneck) at the top and a bent chisel wedge at the bottom, or a 30 cm flat pry bar with notched ends; `claw` and `wedge` are the pry tips",
    category: "tools",
    tags: ["crowbar", "pry bar", "wrecking bar", "gooseneck", "demolition", "crate", "escape room", "shipwreck", "nail puller"],
    variants: ["gooseneck", "flat"],
    slots: { body: "paint.primary", metal: "metal.steel" },
    anchors: ["grip", "claw", "wedge"],
    tool: { shape: "stick", forward: [0, 1, 0], tip: "claw" },
    heroScale: 1.2,
    gallery: { flat: { variant: "flat" } },
    build(c) {
      const b = c.b;
      const metal = c.m("metal");
      if (c.variant === "flat") {
        const body2 = c.m("body", "paint.secondary");
        const R2 = 0.022;
        const cy2 = 0.245;
        const arcPts2 = (a0, a1, n, dx = 0) => Array.from({ length: n + 1 }, (_, i) => {
          const a = a0 + (a1 - a0) * i / n;
          return [dx, cy2 + Math.sin(a) * R2, -R2 + Math.cos(a) * R2];
        });
        const sec = sq(0.25);
        const main2 = [[0, 0.036, 75e-4], [0, 0.05, 2e-3], [0, 0.08, 0], [0, 0.18, 0], [0, cy2, 0], ...arcPts2(0.25, 2.55, 9).slice(1)];
        b.add(sweep(main2, (t) => [0.0145, 28e-4 - 4e-4 * smooth(0.9, 1, t)], { seg: 60, radial: 14, section: sec, up: [1, 0, 0] }), body2);
        const endA = arcPts2(2.4, PI * 1.02, 5);
        const endB = [[0, 0.046, 35e-4], [0, 0.03, 98e-4], [0, 0.016, 0.0152], [0, 2e-3, 0.021]];
        const prong = (t) => [62e-4 * (1 - 0.28 * t), 28e-4 * (1 - 0.72 * smooth(0.2, 1, t))];
        for (const s of [-1, 1]) {
          b.add(sweep(endA.map(([, y, z]) => [s * 83e-4, y, z]), prong, { seg: 8, radial: 12, section: sec, up: [1, 0, 0] }), body2);
          b.add(sweep(endB.map(([, y, z]) => [s * 83e-4, y, z]), prong, { seg: 8, radial: 12, section: sec, up: [1, 0, 0] }), body2);
        }
        b.add(rbox(45e-4, 0.03, 62e-4, 15e-4), "ink", { p: [0, 0.205, 0] });
        const ea = endA[endA.length - 1];
        b.mark("claw", [0, ea[1], ea[2]], aim([0, -0.6, 0.8]));
        b.mark("wedge", [0, 2e-3, 0.021], aim([0, -0.7, 0.7]));
        b.mark("grip", [0, 0.14, 0], GRIP);
        return;
      }
      const body = c.m("body");
      const R = 0.045;
      const cy = 0.49;
      const arcPts = (a0, a1, n, dx = 0) => Array.from({ length: n + 1 }, (_, i) => {
        const a = a0 + (a1 - a0) * i / n;
        return [dx, cy + Math.sin(a) * R, -R + Math.cos(a) * R];
      });
      const main = [[0, 0.07, 2e-3], [0, 0.1, 0], [0, 0.3, 0], [0, cy, 0], ...arcPts(0, PI * 1, 10).slice(1)];
      b.add(faceted(sweep(main, (t) => [0.0105, 0.0105 * (1 - 0.35 * smooth(0.82, 1, t))], { seg: 70, radial: 6, up: [1, 0, 0], roll: PI / 6 })), body);
      const wedge = [[0, 2e-3, 0.036], [0, 0.03, 0.017], [0, 0.06, 4e-3], [0, 0.09, 0]];
      b.add(sweep(wedge, (t) => [0.0108 + 2e-3 * (1 - t), 16e-4 + 92e-4 * smooth(0, 0.8, t)], { seg: 14, radial: 6, up: [1, 0, 0], roll: PI / 6 }), metal);
      const claw = arcPts(PI * 0.93, PI * 1.24, 6);
      for (const s of [-1, 1]) b.add(sweep(claw.map(([, y, z]) => [s * 64e-4, y, z]), (t) => [46e-4 * (1 - 0.3 * t), 68e-4 * (1 - 0.78 * t)], { seg: 10, radial: 8, up: [1, 0, 0] }), metal);
      const ce = claw[claw.length - 1];
      b.mark("claw", [0, ce[1], ce[2]], aim([0, -Math.cos(PI * 0.24), Math.sin(PI * 0.24)]));
      b.mark("wedge", [0, 2e-3, 0.036], aim([0, -0.55, 0.83]));
      b.mark("grip", [0, 0.28, 0], GRIP);
    }
  },
  // ================================================================== anvil
  anvil: {
    desc: "Blacksmith anvil: 50 kg London pattern anvil (60 x 15 x 30 cm) with horn, step, flat face, hardy and pritchel holes, stapled to a banded log stump (80 cm overall); or a 12 cm jeweller's bench anvil on a rubber pad",
    category: "tools",
    tags: ["anvil", "blacksmith", "forge", "smithy", "stump", "medieval", "jeweller", "metalwork", "hammer"],
    variants: ["london", "bench"],
    slots: { body: "metal.iron", face: "metal.steel", stump: "bark", band: "metal.dark" },
    anchors: ["face", "horn", "base", "top"],
    heroScale: 1,
    budget: "medium",
    gallery: { bench: { variant: "bench" } },
    build(c) {
      const b = c.b;
      const bench = c.variant === "bench";
      const k = bench ? 0.2 : 1;
      const Y0 = bench ? 4e-3 : 0.5;
      const body = c.m("body", bench ? "metal.dark" : "metal.iron");
      const face = c.m("face");
      if (bench) {
        b.add(rboxN(0.078, 4e-3, 0.052, 16e-4, 2, 1, 2), "rubber.black", { p: [0, 2e-3, 0] });
        b.add(wallRing(0.078, 0.052, 6e-3, 3e-3, 55e-4), "rubber.black");
        for (const x of [-0.03, 0.03]) for (const z of [-0.018, 0.018]) {
          b.add(cyl(42e-4, 12e-4, 10), "metal.dark", { p: [x, 4e-3, z] });
          b.add(cbox(5e-3, 6e-4, 9e-4), "rubber.black", { p: [x, 53e-4, z] });
        }
      } else {
        const stump = lathe([[0, 0], [0.235, 0], [0.228, 0.025], [0.214, 0.08], [0.209, 0.25], [0.207, 0.42], [0.204, Y0 - 6e-3], [0, Y0 - 6e-3]], 40, 50);
        deform(stump, (p) => {
          const r = Math.hypot(p.x, p.z);
          if (r < 0.15 || p.y > Y0 - 8e-3) return;
          const a2 = Math.atan2(p.z, p.x);
          const lobe = 0.13 * Math.pow(Math.max(0, Math.cos(3 * a2 + 0.7 + 0.4 * Math.sin(5 * a2))), 2) * smooth(0.14, 0, p.y);
          const furrow = 0.022 * (Math.abs(Math.sin(a2 * 13 + noise3(Math.cos(a2) * 2, p.y * 5, Math.sin(a2) * 2, 5) * 3)) - 0.6);
          const f = 1 + lobe + furrow + 0.03 * (noise3(Math.cos(a2) * 3, p.y * 6, Math.sin(a2) * 3, 5) - 0.5);
          p.x *= f;
          p.z *= f;
        }, true);
        tint(stump, (x, y, z) => 0.78 + 0.34 * Math.abs(Math.sin(Math.atan2(z, x) * 13 + noise3(x * 20, y * 4, z * 20, 2) * 3)));
        b.add(stump, c.m("stump"));
        const top = cyl(0.203, 8e-3, 28);
        tint(top, (x, _y, z) => {
          const r = Math.hypot(x, z);
          return 0.88 + 0.12 * Math.sin(r * 160 + noise3(x * 30, 0, z * 30, 3) * 2);
        });
        b.add(top, "wood.raw", { p: [0, Y0 - 85e-4, 0] });
        b.add(lathe([[0.205, 0.4], [0.2215, 0.4], [0.2215, 0.44], [0.205, 0.44], [0.205, 0.4]], 32, 40), c.m("band"));
        for (const x of [-0.11, 0.11])
          for (const s of [-1, 1]) b.add(sweep([[x, Y0 - 0.03, s * 0.128], [x, Y0 + 0.03, s * 0.127], [x, Y0 + 0.04, s * 0.115], [x, Y0 + 0.039, s * 0.09]], () => [0.011, 45e-4], { seg: 12, radial: 8, section: sq(0.4), up: [1, 0, 0] }), c.m("band"));
      }
      const a = b.at({ p: [0, Y0, 0], s: k });
      a.add(rboxN(0.27, 0.035, 0.16, 0.01), body, { p: [0, 0.0175, 0] });
      for (const x of [-0.11, 0.11]) a.add(rboxN(0.085, 0.032, 0.21, 0.01), body, { p: [x, 0.016, 0] });
      const W = (t) => {
        const lo = smooth(0, 0.45, t);
        const hi = Math.pow(smooth(0.45, 1, t), 1.4);
        return t < 0.45 ? [0.125 - 0.06 * lo, 0.082 - 0.042 * lo] : [0.065 + 0.09 * hi, 0.04 + 0.031 * hi];
      };
      const sec = sq(0.4);
      a.add(surface(24, 18, (u, w) => {
        const [rx, rz] = W(w);
        const [sx, sz] = sec(-u * TAU);
        return [-0.045 * Math.pow(w, 1.5) + sx * rx, 0.02 + w * 0.255, sz * rz];
      }, { closedU: true }), body);
      a.add(rboxN(0.12, 0.05, 0.13, 0.012), body, { p: [-0.18, 0.252, 0] });
      a.add(rbox(0.37, 0.028, 0.15, 5e-3), face, { p: [-0.06, 0.286, 0] });
      a.add(rboxN(0.07, 0.04, 0.125, 8e-3), body, { p: [0.145, 0.257, 0] });
      a.add(sweep([[0.12, 0.232, 0], [0.2, 0.243, 0], [0.28, 0.256, 0], [0.36, 0.266, 0]], (t) => [0.036 * Math.pow(1 - t, 0.85) + 3e-3, 0.058 * Math.pow(1 - t, 1.25) + 3e-3], { seg: 18, radial: 14, caps: [true, "round"], up: [0, 1, 0] }), body);
      a.add(rbox(0.024, 2e-3, 0.024, 1e-3), "ink", { p: [-0.2, 0.2995, 0] });
      a.add(cyl(75e-4, 2e-3, 12), "ink", { p: [-0.158, 0.2985, 0] });
      b.mark("face", [-0.05 * k, Y0 + 0.3 * k, 0], aim([0, 1, 0]));
      b.mark("top", [-0.05 * k, Y0 + 0.3 * k, 0]);
      b.mark("horn", [0.363 * k, Y0 + 0.264 * k, 0], aim([1, 0, 0]));
      b.mark("base", [0, 0, 0]);
    }
  },
  // ================================================================== tongs
  tongs: {
    desc: "Tongs with an open / close state: riveted blacksmith tongs 50 cm (flat-bit jaws), stainless kitchen tongs 30 cm (silicone tips), lab crucible tongs 25 cm (bowed jaws) or ice tongs 18 cm (claws); `jaw` is where held items attach",
    category: "tools",
    tags: ["tongs", "blacksmith", "forge", "kitchen", "grill", "bbq", "crucible", "lab", "ice", "bar", "pliers"],
    variants: ["blacksmith", "kitchen", "crucible", "ice"],
    slots: { metal: "metal.iron", tip: "rubber.accent" },
    anchors: ["grip", "jaw"],
    tool: { shape: "stick", forward: [0, 1, 0], tip: "jaw" },
    heroScale: 1.3,
    states: {
      open: {
        desc: "jaw opening 0..1 (0 = jaws closed)",
        default: 0.2,
        range: [0, 1],
        apply: (obj, v) => {
          const s = TONGS[obj.userData.variant] ?? TONGS.blacksmith;
          const a = clamp01(v) * s.open;
          const A = obj.getObjectByName("armA");
          const B2 = obj.getObjectByName("armB");
          if (A) A.rotation.z = -a;
          if (B2) B2.rotation.z = a;
        }
      }
    },
    gallery: { open: { state: { open: 1 } }, kitchen: { variant: "kitchen" }, crucible: { variant: "crucible" }, ice: { variant: "ice", state: { open: 0.6 } } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const spec = TONGS[v] ?? TONGS.blacksmith;
      const metal = c.m("metal", spec.look);
      const geos = [];
      let jawY = 0;
      let gripY = 0;
      if (v === "kitchen") {
        geos.push([sweep([[3e-3, -4e-3, 0], [0.011, 0.05, 0], [0.016, 0.14, 0], [0.012, 0.21, 0], [6e-3, 0.236, 0]], () => [13e-4, 0.0105], { seg: 28, radial: 12, section: sq(0.3), up: [1, 0, 0] }), metal]);
        const head = rboxN(75e-4, 0.066, 0.026, 32e-4, 2, 12, 4);
        deform(head, (p) => {
          const wave = Math.max(0, Math.sin(p.y * 330));
          if (p.x < 0) p.x -= 24e-4 * wave;
          if (Math.abs(p.z) > 9e-3) p.z *= 1 + 0.12 * wave;
          if (p.y > 0.026) p.z *= 1 - (p.y - 0.026) * 9;
        });
        geos.push([head.translate(49e-4, 0.246, 0), c.m("tip")]);
        jawY = spec.pivot + 0.25;
        gripY = 0.09;
      } else if (v === "ice") {
        geos.push([sweep([[0, 0, 0], [6e-3, 4e-3, 0], [9e-3, 0.018, 0], [0.012, 0.08, 0], [0.01, 0.14, 0], [6e-3, 0.156, 0]], (t) => [16e-4, 62e-4 + 3e-3 * smooth(0.7, 1, t) + 12e-4 * Math.sin(t * PI)], { seg: 30, radial: 12, section: sq(0.3), up: [1, 0, 0] }), metal]);
        for (let i = 0; i < 6; i++) geos.push([cbox(12e-4, 2e-3, 0.0118).translate(0.0118 + i * 1e-4, 0.06 + i * 6e-3, 0), metal]);
        geos.push([sweep([[6e-3, 0.153, 0], [45e-4, 0.165, 0], [15e-4, 0.166, 0]], () => [2e-3, 95e-4], { seg: 6, radial: 10, section: sq(0.3), up: [0, 1, 0] }), metal]);
        for (const z of [-62e-4, 0, 62e-4]) geos.push([cyl(21e-4, 65e-4, 6, 0).rotateZ(PI / 2).translate(22e-4, 0.1645, z), metal]);
        jawY = spec.pivot + 0.16;
        gripY = 0.07;
      } else {
        const smith = v === "blacksmith";
        const zA = smith ? 46e-4 : 26e-4;
        const len = spec.pivot;
        const r0 = smith ? 68e-4 : 32e-4;
        const r1 = smith ? 46e-4 : 22e-4;
        geos.push([sweep([[smith ? -0.03 : -0.014, -len, zA], [smith ? -0.016 : -8e-3, -len * 0.5, zA], [-4e-3, -len * 0.1, zA], [0, 0, zA]], (t) => {
          const r = r1 + (r0 - r1) * t;
          return [r, r * 0.85];
        }, { seg: smith ? 24 : 18, radial: smith ? 10 : 8, caps: ["round", true], up: [1, 0, 0] }), metal]);
        const bR = smith ? 0.018 : 75e-4;
        geos.push([lathe([[0, 0], [bR - 15e-4, 0], [bR, 12e-4], [bR, zA * 2 - 12e-4], [bR - 15e-4, zA * 2], [0, zA * 2]], 22, 40).rotateX(PI / 2).translate(0, 0, zA * 2), metal]);
        if (smith) {
          geos.push([sweep([[2e-3, 4e-3, zA], [78e-4, 0.03, zA * 0.4], [68e-4, 0.07, 0], [56e-4, 0.118, 0]], (t) => [64e-4 - 18e-4 * t, 6e-3 + 42e-4 * smooth(0.2, 0.9, t)], { seg: 14, radial: 12, section: sq(0.45), up: [1, 0, 0] }), metal]);
          geos.push([rboxN(84e-4, 0.018, 0.02, 2e-3).translate(45e-4, 0.123, 0), metal]);
          geos.push([cbox(8e-4, 0.07, 3e-3).translate(18e-4, 0.085, 0), c.m("metal", "metal.dark")]);
          jawY = spec.pivot + 0.12;
          gripY = 0.12;
        } else {
          geos.push([sweep([[0, 2e-3, zA], [0.011, 0.03, zA * 0.4], [0.017, 0.06, 0], [0.012, 0.085, 0], [25e-4, 0.098, 0]], (t) => [28e-4, 28e-4 + 12e-4 * smooth(0.6, 1, t)], { seg: 20, radial: 10, caps: [true, "round"], up: [1, 0, 0] }), metal]);
          geos.push([lathe([[0, 0], [55e-4, 0], [6e-3, 12e-4], [45e-4, 14e-4], [0, 8e-4]], 14, 40).rotateZ(PI / 2).translate(28e-4, 0.096, 0), metal]);
          jawY = spec.pivot + 0.094;
          gripY = 0.05;
        }
      }
      const A = b.part("armA", { p: [0, spec.pivot, 0] });
      const Bp = b.part("armB", { p: [0, spec.pivot, 0] });
      for (const [g, look] of geos) {
        Bp.add(g.clone().rotateY(PI), look);
        A.add(g, look);
      }
      if (v === "kitchen") {
        b.add(zcyl(65e-4, 0.026, 14), metal, { p: [0, spec.pivot, 0] });
        b.add(torus(9e-3, 16e-4, 6, 18), metal, { p: [0, spec.pivot - 0.012, 0] });
      } else if (v === "ice") {
        b.add(zcyl(42e-4, 98e-4, 14), metal, { p: [0, spec.pivot, 0] });
        for (const s2 of [-1, 1]) b.add(lathe([[0, 0], [52e-4, 0], [45e-4, 12e-4], [0, 18e-4]], 14, 40).rotateX(s2 * PI / 2), metal, { p: [0, spec.pivot, s2 * 49e-4] });
      } else {
        const smith = v === "blacksmith";
        const zA = smith ? 46e-4 : 26e-4;
        const rr = smith ? 85e-4 : 38e-4;
        const hh = smith ? 32e-4 : 15e-4;
        b.add(zcyl(smith ? 5e-3 : 24e-4, zA * 4, 12), metal, { p: [0, spec.pivot, 0] });
        for (const s2 of [-1, 1]) b.add(lathe([[0, 0], [rr, 0], [rr * 0.9, hh * 0.45], [rr * 0.55, hh * 0.9], [0, hh]], 16, 50).rotateX(s2 * PI / 2), metal, { p: [0, spec.pivot, s2 * (zA * 2 - 3e-4)] });
      }
      b.mark("jaw", [0, jawY, 0], aim([0, 1, 0]));
      b.mark("grip", [0, gripY, 0], GRIP);
    }
  },
  // ================================================================== bellows
  bellows: {
    desc: "Bellows: 50 cm hand bellows (two carved wooden boards, leather pleats with brass tacks, brass nozzle) or a 1.3 m forge bellows on a timber stand, worked by a rocking lever on a post and feeding an iron tuyere; `pump` 0..1 compresses it and puffs air from the nozzle",
    category: "tools",
    tags: ["bellows", "forge", "blacksmith", "fireplace", "campfire", "air", "smithy", "medieval", "hearth"],
    variants: ["hand", "forge"],
    slots: { wood: "wood.mid", leather: "leather", brass: "metal.brass", frame: "wood.dark" },
    anchors: ["grip", "grip2", "nozzle"],
    heroScale: 1.1,
    states: {
      pump: {
        desc: "compression 0..1 (0 = open / filled, 1 = squeezed); shows a puff at the nozzle from 0.5",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => bellowsShear(obj, clamp01(v))
      }
    },
    gallery: { pumped: { state: { pump: 0.8 } }, forge: { variant: "forge" } },
    build(c) {
      const b = c.b;
      const forge = c.variant === "forge";
      const s = forge ? FORGE.s : 1;
      const T = forge ? FORGE.T : 0.012;
      const Y0 = forge ? FORGE.Y0 : 0;
      const zh = 0.12 * s;
      const wood = c.m("wood");
      const brass = c.m("brass");
      const bodyPts = [[0.028, 0.12], [0.09, 0.035], [0.11, -0.05], [0.095, -0.12], [0.045, -0.165]];
      const radii = [0.01, 0.06, 0.06, 0.05, 0.02];
      const side = (pts) => [...pts, ...pts.slice().reverse().map(([x, z]) => [-x, z])];
      const sideR = (r) => [...r, ...r.slice().reverse()];
      const handle = [[0.024, -0.178], [0.017, -0.205], [0.021, -0.25], [0.027, -0.285], [0.02, -0.318]];
      const outline = forge ? side(bodyPts.map(([x, z]) => [x * s, z * s])) : side([...bodyPts, ...handle]);
      const outR = forge ? sideR(radii.map((r) => r * s)) : sideR([...radii, 8e-3, 0.012, 0.03, 0.012, 0.012]);
      const board = (y) => {
        const g = plateY(outline, T, outR, [], 2e-3 * s);
        grain(g, { axis: "z", scale: 40 / s, strength: 0.12 });
        return g.translate(0, y, 0);
      };
      b.add(board(Y0 + T / 2), wood);
      const loopPts = roundShape(side(bodyPts.map(([x, z]) => [x * 0.9 * s, (z * 0.92 - 5e-3) * s])), sideR(radii.map((r) => r * 0.9 * s)), 4).getPoints(3).map((p) => [p.x, p.y]);
      const N = loopPts.length;
      const nrm = loopPts.map((_, i) => {
        const p0 = loopPts[(i - 1 + N) % N];
        const p1 = loopPts[(i + 1) % N];
        const tx = p1[0] - p0[0];
        const tz2 = p1[1] - p0[1];
        const l = Math.hypot(tx, tz2) || 1;
        return [tz2 / l, -tx / l];
      });
      const cz = loopPts.reduce((a, p) => a + p[1], 0) / N;
      const outward = loopPts[0][0] * nrm[0][0] + (loopPts[0][1] - cz) * nrm[0][1] > 0 ? 1 : -1;
      const zMin = Math.min(...loopPts.map((p) => p[1]));
      const pleats = b.part("pleats", { p: [0, Y0 + T, 0] });
      const nP = 4;
      const fold = (w) => 1 - Math.abs(2 * (w * nP % 1) - 1);
      const leatherG = surface(N, nP * 6, (u, w) => {
        const i = Math.round(u * N) % N;
        const [x, z] = loopPts[i];
        const env = Math.pow(Math.min(1, Math.max(0, (zh - z) / (zh - zMin))), 0.5);
        const bulge = (forge ? 0.03 : 0.012) * env * (fold(w) - 0.3);
        return [x + nrm[i][0] * outward * bulge, Math.max(0, zh - z) * w, z + nrm[i][1] * outward * bulge];
      }, { closedU: true, flip: outward > 0 });
      tint(leatherG, (_x, y, z) => {
        const h = Math.max(1e-4, zh - z);
        return 0.86 + 0.2 * fold(Math.min(1, y / h));
      });
      pleats.add(leatherG, c.m("leather"));
      const top = b.part("top");
      top.add(board(Y0 + T * 1.5), wood);
      top.add(cyl(0.024 * s, 3e-3 * s, 18), brass, { p: [0, Y0 + T * 2, -0.04 * s] });
      top.add(sphere(6e-3 * s, 10, 8), brass, { p: [0, Y0 + T * 2 + 3e-3 * s, -0.04 * s] });
      const tacks = loopPts.filter((_, i) => i % Math.max(1, Math.floor(N / 18)) === 0);
      for (const [x, z] of tacks) {
        const ex = x / 0.9;
        const ez = (z / s + 5e-3) / 0.92 * s;
        if (ez > zh - 0.01 * s) continue;
        top.add(sphere(3e-3 * s, 6, 4), brass, { p: [ex, Y0 + T * 1.5, ez] });
        b.add(sphere(3e-3 * s, 6, 4), brass, { p: [ex, Y0 + T * 0.5, ez] });
      }
      const ny = Y0 + T;
      b.add(rboxN(0.05 * s, T * 2.2, 0.04 * s, 6e-3 * s), wood, { p: [0, ny, zh + 0.012 * s] });
      if (!forge) {
        const noz = lathe([[0, 0], [0.0125, 0], [0.0125, 4e-3], [0.0115, 0.012], [85e-4, 0.045], [6e-3, 0.088], [72e-4, 0.092], [72e-4, 0.098], [45e-4, 0.1], [0, 0.1]], 16, 40).rotateX(PI / 2);
        const nz02 = zh + 0.028;
        b.add(noz, brass, { p: [0, ny, nz02 - 4e-3] });
        b.add(zcyl(0.0145, 8e-3, 16), brass, { p: [0, ny, nz02 - 2e-3] });
        const nozEnd2 = [0, ny, nz02 + 0.096];
        b.mark("nozzle", nozEnd2, aim([0, 0, 1]));
        airBlast(b.at({ p: nozEnd2, r: [PI / 2, 0, 0] }), { name: "puff", r: 0.011, len: 0.12, seed: 2 });
        b.add(zcyl(0.013, 0.012, 14), wood, { p: [0, T * 0.5, -0.322] });
        top.add(zcyl(0.013, 0.012, 14), wood, { p: [0, T * 1.5, -0.322] });
        top.mark("grip", [0, 2 * T + 0.01, -0.26], gripRot([0, 0, 1], [0, 1, 0]));
        b.mark("grip2", [0, -4e-3, -0.26], gripRot([0, 0, 1], [0, -1, 0]));
        b.add(rbox(0.05, 0.026, 4e-3, 15e-4), c.m("leather"), { p: [0, T, zh - 2e-3] });
        return;
      }
      const iron = "metal.iron";
      const nz0 = zh + 0.028 * s;
      b.add(lathe([[0, 0], [0.042, 0], [0.04, 0.02], [0.026, 0.11], [0, 0.11]], 16, 40).rotateX(PI / 2), iron, { p: [0, ny, nz0 - 4e-3] });
      b.add(rod([0, ny, nz0 + 0.1], [0, ny - 0.03, nz0 + 0.24], 0.024, 0.022, 14), iron);
      const tz = nz0 + 0.24;
      const ty = ny - 0.03;
      b.add(rboxN(0.13, 0.13, 0.04, 8e-3), iron, { p: [0, ty, tz + 0.02] });
      b.add(zcyl(0.03, 0.012, 16), iron, { p: [0, ty, tz + 0.04] });
      b.add(zcyl(0.018, 4e-3, 14), "rubber.black", { p: [0, ty, tz + 0.045] });
      for (const [x, y] of [[-0.045, -0.045], [0.045, -0.045], [-0.045, 0.045], [0.045, 0.045]]) b.add(cyl(7e-3, 6e-3, 6).rotateX(PI / 2), iron, { p: [x, ty + y, tz + 0.043] });
      const nozEnd = [0, ty, tz + 0.047];
      b.mark("nozzle", nozEnd, aim([0, 0, 1]));
      airBlast(b.at({ p: nozEnd, r: [PI / 2, 0, 0] }), { name: "puff", r: 0.024, len: 0.24, seed: 2 });
      const frame = c.m("frame");
      const lx = 0.19;
      const lz = [-0.3, 0.2];
      for (const x of [-lx, lx]) for (const z of lz) b.add(rboxN(0.06, Y0, 0.06, 6e-3), frame, { p: [x, Y0 / 2, z] });
      for (const y of [Y0 - 0.03, 0.1]) {
        for (const z of lz) b.add(rboxN(2 * lx + 0.06, 0.05, 0.05, 6e-3), frame, { p: [0, y, z] });
        for (const x of [-lx, lx]) b.add(rboxN(0.05, 0.05, lz[1] - lz[0] + 0.06, 6e-3), frame, { p: [x, y, (lz[0] + lz[1]) / 2] });
      }
      for (const x of [-lx, lx]) b.add(rod([x, 0.12, lz[0] + 0.03], [x, Y0 - 0.05, lz[1] - 0.03], 0.018, 0.018, 8), frame);
      const { zp, Yp, d } = FORGE;
      b.add(rboxN(0.2, 0.05, 0.16, 8e-3), frame, { p: [0, 0.025, zp] });
      b.add(rboxN(0.08, Yp - 0.03, 0.08, 8e-3), frame, { p: [0, (Yp - 0.03) / 2, zp] });
      b.add(rboxN(0.05, 0.05, lz[0] - zp, 6e-3), frame, { p: [0, Y0 - 0.03, (lz[0] + zp) / 2] });
      b.add(rod([0, 0.3, zp + 0.03], [0, Y0 - 0.05, lz[0]], 0.016, 0.016, 8), frame);
      for (const x of [-0.04, 0.04]) b.add(rboxN(0.016, 0.1, 0.08, 4e-3), frame, { p: [x, Yp, zp] });
      b.add(xcyl(0.011, 0.12, 10), iron, { p: [0, Yp + 0.015, zp] });
      const lever = b.part("lever", { p: [0, Yp + 0.015, zp] });
      lever.add(rboxN(0.05, 0.06, d + 0.3, 0.01, 1, 1, 4), frame, { p: [0, 0, (d - 0.3) / 2] });
      lever.add(rod([0, 0, -0.17], [0, 0, -0.29], 0.032, 0.032, 12), c.m("leather"));
      lever.add(torus(0.016, 5e-3, 6, 14).rotateY(PI / 2), iron, { p: [0, -0.03, d - 0.01] });
      lever.mark("grip", [0, 0, -0.25], gripRot([0, 0, -1], [0, 1, 0]));
      lever.mark("grip2", [0, 0, -0.19], gripRot([0, 0, -1], [0, 1, 0]));
      const ze = zp + d;
      const eyeY = Y0 + 2 * T + 0.03;
      const Lr = Yp + 0.015 - 0.045 - (eyeY + FORGE_K0 * (zh - ze));
      const link = b.part("link", { p: [0, Yp, ze] });
      link.add(torus(0.014, 4e-3, 6, 12).rotateY(PI / 2), iron, { p: [0, -0.03, 0] });
      link.add(rod([0, -0.04, 0], [0, -0.03 - Lr, 0], 6e-3, 6e-3, 8), iron);
      link.add(torus(0.014, 4e-3, 6, 12).rotateY(PI / 2), iron, { p: [0, -0.04 - Lr, 0] });
      top.add(torus(0.016, 5e-3, 6, 14).rotateY(PI / 2), iron, { p: [0, eyeY, ze] });
      top.add(cyl(0.022, 8e-3, 6), iron, { p: [0, Y0 + 2 * T, ze] });
      for (const z of [-0.2, 0.05]) top.add(rbox(0.11 * s * 2 * (z < 0 ? 0.92 : 0.85), 4e-3, 0.035, 15e-4), iron, { p: [0, Y0 + 2 * T + 2e-3, z] });
      b.add(rbox(0.12, 0.05, 8e-3, 2e-3), c.m("leather"), { p: [0, Y0 + T, zh - 3e-3] });
    }
  },
  // ================================================================== paint roller
  paintRoller: {
    desc: "Paint roller, 25 cm (wire frame, 18 cm nap sleeve that spins, plastic handle) resting in a ribbed 35 x 33 cm paint tray with a deep well; roller or tray alone as variants. `paint` slot colours the paint; `wet` loads the sleeve, `fill` fills the tray",
    category: "tools",
    tags: ["paint roller", "roller", "paint tray", "painting", "decorating", "mural", "renovation", "wall", "diy"],
    variants: ["set", "roller", "tray"],
    slots: { paint: "paint.secondary", handle: "plastic.accent", tray: "plastic.grey", nap: "fabric.light", wire: "metal.chrome" },
    anchors: ["grip", "roller"],
    tool: { shape: "stick", forward: [0, 1, 0], tip: "roller" },
    heroScale: 1.2,
    states: {
      wet: {
        desc: "paint loaded on the sleeve 0..1 (the coat spreads out from the middle)",
        default: 1,
        range: [0, 1],
        apply: (obj, v) => {
          const t = clamp01(v);
          const w = obj.getObjectByName("wet");
          if (w) {
            w.visible = t > 0.02;
            w.scale.x = Math.max(0.02, t);
          }
        }
      },
      fill: {
        desc: "paint level in the tray well 0..1",
        default: 0.6,
        range: [0, 1],
        apply: (obj, v) => {
          const t = clamp01(v);
          const f = obj.getObjectByName("fill");
          if (f) {
            f.visible = t > 0.02;
            f.scale.y = Math.max(0.02, t);
          }
        }
      },
      spin: {
        desc: "sleeve rotation in turns (0..1 = one full turn)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const s = obj.getObjectByName("sleeve");
          if (s) s.rotation.x = Number(v) * TAU;
        }
      }
    },
    gallery: { dry: { state: { wet: 0, fill: 0 } }, roller: { variant: "roller" }, tray: { variant: "tray", state: { fill: 1 } } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const paint = c.m("paint");
      if (v !== "roller") {
        const tray = c.m("tray");
        b.add(rbox(0.326, 4e-3, 0.346, 15e-4), tray, { p: [0, 2e-3, 0] });
        b.add(wallRing(0.33, 0.35, 0.02, 4e-3, 0.068), tray);
        b.add(wallRing(0.346, 0.366, 0.028, 0.012, 5e-3), tray, { p: [0, 0.064, 0] });
        for (const x of [-1, 1]) for (const z of [-0.11, 0, 0.11]) b.add(cbox(6e-3, 0.058, 5e-3), tray, { p: [x * 0.166, 0.034, z] });
        for (const x of [-0.11, 0.11]) {
          b.add(cbox(0.03, 4e-3, 0.022), tray, { p: [x, 0.067, -0.19] });
          b.add(cbox(0.03, 0.024, 4e-3), tray, { p: [x, 0.057, -0.2] });
        }
        const ang = Math.atan2(0.046, 0.231);
        const ramp = b.at({ p: [0, 0.0265, 0.0555], r: [-ang, 0, 0] });
        ramp.add(rbox(0.322, 5e-3, 0.236, 15e-4), tray);
        for (let i = 0; i < 9; i++) ramp.add(tint(cbox(0.29, 55e-4, 65e-4), (_x, y) => y > 1e-3 ? 1.05 : 0.7), tray, { p: [0, 45e-4, -0.09 + i * 0.022] });
        b.add(rbox(0.322, 4e-3, 6e-3, 15e-4), tray, { p: [0, 6e-3, -0.06] });
        const fill = b.part("fill", { p: [0, 4e-3, 0] });
        const pg = extrude(rrectShape(0.3234, 0.236, 0.0168), 0.024, { bevel: 0, bevelSegs: 1, curveSegs: 4 }).rotateX(-PI / 2).translate(0, 0.012, 0);
        fill.add(pg, paint, { p: [0, 0, -0.052] });
        b.mark("well", [0, 6e-3, -0.115], aim([0, 1, 0]));
        b.mark("inside", [0, 4e-3, -0.115]);
        if (v === "tray") {
          b.mark("grip", [0, 0.066, 0.18], gripRot([1, 0, 0], [0, 0, 1]));
          b.mark("roller", [0, 0.04, 0.09], aim([0, 1, 0]));
          return;
        }
      }
      const set = v === "set";
      const del = 0.205;
      const fr = b.part("frame", set ? { p: [0, 0.052 + 0.235 * Math.sin(del), 0.024 + 0.235 * Math.cos(del)], r: [-PI / 2 - del, 0, 0] } : {});
      const hp = [[0, 0], [0.012, 0], [0.0148, 8e-3], [0.0155, 0.05], [0.0138, 0.092], [0.011, 0.108], [72e-4, 0.118], [0, 0.12]];
      fr.add(ribs(lathe(hp, 18, 40), "y", 6e-3, 0.15), c.m("handle"));
      fr.add(cyl(58e-4, 0.016, 12), c.m("wire"), { p: [0, 0.114, 0] });
      fr.add(sweep([[0, 0.12, 0], [0, 0.155, 0], [0.012, 0.18, 0], [0.06, 0.197, 0], [0.1, 0.206, 0], [0.11, 0.216, 0], [0.111, 0.229, 0], [0.104, 0.235, 0], [0.092, 0.235, 0], [-0.08, 0.235, 0]], 28e-4, { seg: 32, radial: 6 }), c.m("wire"));
      fr.add(xcyl(55e-4, 8e-3, 12), c.m("wire"), { p: [0.097, 0.235, 0] });
      fr.mark("grip", [0, 0.06, 0], GRIP);
      fr.mark("roller", [0, 0.235, 0.025], aim([0, 0, 1]));
      const sl = fr.part("sleeve", { p: [0, 0.235, 0] });
      const nap = xcyl(0.024, 0.178, 28);
      deform(nap, (p) => {
        const r = Math.hypot(p.y, p.z);
        if (r < 0.02) return;
        const f = 1 + 0.035 * (noise3(p.x * 400, p.y * 400, p.z * 400, 9) - 0.5);
        p.y *= f;
        p.z *= f;
      });
      sl.add(nap, c.m("nap"));
      for (const s2 of [-1, 1])
        sl.add(lathe([[0, -3e-3], [0.0195, -3e-3], [0.0195, 5e-4], [0.014, 15e-4], [85e-4, 18e-4], [75e-4, 42e-4], [0, 42e-4]], 14, 40).rotateZ(-s2 * PI / 2), "plastic.dark", { p: [s2 * 0.09, 0, 0] });
      const wet = sl.part("wet");
      const coat = xcyl(0.0248, 0.176, 28);
      deform(coat, (p) => {
        const r = Math.hypot(p.y, p.z);
        if (r < 0.02) return;
        const f = 1 + 0.02 * (noise3(p.x * 300, p.y * 300, p.z * 300, 4) - 0.5);
        p.y *= f;
        p.z *= f;
      });
      wet.add(coat, paint);
    }
  }
};
function basisYZ(y, z) {
  const x = [y[1] * z[2] - y[2] * z[1], y[2] * z[0] - y[0] * z[2], y[0] * z[1] - y[1] * z[0]];
  return basis(x, y, z);
}
const FASTENER_LEN = {
  woodScrew: [0.04, 35e-4],
  nail: [0.06, 16e-4],
  hexBolt: [0.05, 55e-4],
  rivet: [0.0107, 2e-3]
};
export {
  lib41
};
