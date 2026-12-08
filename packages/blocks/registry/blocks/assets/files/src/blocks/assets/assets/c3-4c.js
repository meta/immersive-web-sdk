/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BufferAttribute, BufferGeometry, Color, Path, PlaneGeometry } from "@iwsdk/core";
import { aim, gripRot } from "../builder.js";
import { crease, ext, lathe, merge, noise3, paint, rbox, rng, rod, rrectShape, starShape } from "../core.js";
import { blob, cbox, cyl, deform, disc, ellipsoid, extrude, grain, rboxN, roundShape, sphere, surface, sweep, torus } from "../geo.js";
import { doubleSided, M, tint } from "../look.js";
import { cloth } from "../parts/cloth.js";
import { labelPlate } from "../parts/controls.js";
import { cable, rope } from "../parts/rope.js";
import { frameRail, plank } from "../parts/structure.js";
import { vessel } from "../parts/vessel.js";
const PI = Math.PI;
function setLook(obj, part, look) {
  obj.getObjectByName(part)?.traverse((o) => {
    const m = o;
    if (m.isMesh) m.material = M(look);
  });
}
function show(obj, name, on) {
  const o = obj.getObjectByName(name);
  if (o) o.visible = on;
}
const cylZ = (r, h, seg = 16, rTop = r) => cyl(r, h, seg, rTop).rotateX(PI / 2);
const cylX = (r, h, seg = 16, rTop = r) => cyl(r, h, seg, rTop).rotateZ(-PI / 2);
const boxy = (a) => {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [Math.sign(c) * Math.abs(c) ** 0.35, Math.sign(s) * Math.abs(s) ** 0.35];
};
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const dist3 = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
function truss(b, T, L, axis, look) {
  const h = T / 2 - 0.022;
  const P = (s, a, c) => axis === "y" ? [a, s, c] : [s, a, c];
  const corners = [[-h, -h], [h, -h], [h, h], [-h, h]];
  for (const [a, c] of corners) b.add(rod(P(0, a, c), P(L, a, c), 0.022, 0.022, 8), look);
  const n = Math.max(1, Math.round(L / (T * 1.15)));
  const bay = L / n;
  for (let i = 0; i <= n; i++) {
    for (let k = 0; k < 4; k++) {
      const [a0, c0] = corners[k];
      const [a1, c1] = corners[(k + 1) % 4];
      const s0 = i * bay;
      b.add(rod(P(s0, a0, c0), P(s0, a1, c1), 0.01, 0.01, 6), look);
      if (i === n) continue;
      const s1 = s0 + bay;
      const up = (i + k) % 2 === 0;
      b.add(rod(P(up ? s0 : s1, a0, c0), P(up ? s1 : s0, a1, c1), 9e-3, 9e-3, 6), look);
    }
  }
}
function skiGeo(L, wTip, wWaist, wTail, t, upF, upB, endB = 0.03, tipLen = 0.16 * L) {
  const n = 48;
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    let y = t / 2;
    const tf = tipLen / L;
    if (u > 1 - tf) y += upF * ((u - (1 - tf)) / tf) ** 2;
    if (u < 0.14 && upB) y += upB * ((0.14 - u) / 0.14) ** 2;
    pts.push([0, y, -L / 2 + u * L]);
  }
  const width = (u) => {
    const s = 2 * u - 1;
    let w = wWaist + (s > 0 ? wTip - wWaist : wTail - wWaist) * s * s;
    const eF = 0.05;
    if (u > 1 - eF) w *= Math.sqrt(Math.max(0.04, 1 - ((u - (1 - eF)) / eF) ** 2));
    if (u < endB) w *= Math.sqrt(Math.max(0.04, 1 - ((endB - u) / endB) ** 2));
    return w / 2;
  };
  return sweep(pts, (u) => [width(u), t / 2], { seg: n, radial: 12, up: [1, 0, 0], section: boxy, caps: true });
}
function speckle(g, seed) {
  return tint(g, (x, y, z) => {
    const cloud = noise3(x * 45, y * 45, z * 45, seed);
    const sand = noise3(x * 260, y * 260, z * 260, seed + 5);
    return 0.9 + 0.07 * cloud + 0.05 * sand;
  });
}
function holdGeo(kind, seed, s = 1, detail = 7, dimple = true) {
  if (kind === "crimps") return crimpGeo(seed, s, detail);
  const crimp = false;
  const sloper = kind === "slopers";
  const jug = !crimp && !sloper;
  const rx = (crimp ? 0.05 : sloper ? 0.07 : 0.055) * s;
  const ry = (crimp ? 0.024 : sloper ? 0.055 : 0.045) * s;
  const rz = (crimp ? 0.028 : sloper ? 0.038 : 0.045) * s;
  const by = jug ? -0.2 * ry : crimp ? -0.35 * ry : -0.1 * ry;
  const br = crimp ? 8e-3 : 0.012;
  const g = blob([rx, ry, rz], { seed, amp: sloper ? 0.05 : 0.07, freq: 1.2, detail });
  deform(
    g,
    (v) => {
      const ux = v.x / rx;
      const uy = v.y / ry;
      let z = Math.max(0, v.z);
      if (jug && uy > -0.15) z = Math.max(0, z - rz * 0.78 * Math.exp(-(ux * ux) / 0.32 - (uy - 0.48) ** 2 / 0.09));
      if (crimp) {
        if (v.y > ry * 0.3) v.y = ry * 0.3;
        z = uy > 0 ? z * 1.25 : z * (1 + 0.3 * uy);
      }
      if (sloper) z *= 1 - 0.28 * Math.max(0, uy);
      v.z = Math.max(0, z);
    },
    true
  );
  const p = g.getAttribute("position");
  let zb = 0;
  for (let i = 0; i < p.count; i++) if (Math.hypot(p.getX(i), p.getY(i) - by) < br + 4e-3) zb = Math.max(zb, p.getZ(i));
  if (zb <= 0) zb = rz * 0.8;
  if (dimple) deform(g, (v) => void (Math.hypot(v.x, v.y - by) < br * 0.75 + 15e-4 && (v.z = Math.min(v.z, zb - 45e-4))), true);
  g.computeBoundingBox();
  const h = -(g.boundingBox?.min.y ?? -ry);
  return { g: speckle(crease(g, 62), seed + 17), zb, by, br, h, ry };
}
function crimpGeo(seed, s, detail) {
  const prof = [
    [0, 0.013],
    [0.0155, 0.013],
    [0.019, 85e-4],
    [0.0165, -4e-3],
    [95e-4, -0.022],
    [35e-4, -0.032],
    [0, -0.0335],
    [0, -0.01]
  ];
  const pts = [];
  for (let i = 0; i < prof.length; i++) {
    const a = prof[i];
    const b = prof[(i + 1) % prof.length];
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / (detail >= 6 ? 3e-3 : 7e-3)));
    for (let k = 0; k < n; k++) pts.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
  }
  const W = 0.1;
  const yc = -0.01;
  const r = rng(seed);
  const wob = r() * 6;
  const nv = detail >= 6 ? 18 : 9;
  let g = surface(
    pts.length,
    nv,
    (u, v) => {
      const q = pts[Math.min(pts.length - 1, Math.round(u * pts.length)) % pts.length];
      const e = 2 * v - 1;
      const f = Math.pow(Math.max(0, 1 - e * e), 0.32);
      const bow = 1 + 0.12 * (1 - e * e) + 0.04 * Math.sin(e * 3 + wob);
      return [e * (W / 2) * s, (yc + (q[1] - yc) * f) * s, q[0] * f * bow * s];
    },
    { closedU: true }
  );
  g = crease(g, 38);
  const by = -0.016 * s;
  const fz = (y) => {
    for (let i = 2; i < 5; i++) {
      const [z0, y0] = prof[i];
      const [z1, y1] = prof[i + 1];
      if (y <= y0 && y >= y1) return z0 + (z1 - z0) * (y0 - y) / (y0 - y1);
    }
    return 0.01;
  };
  const zb = fz(by / s) * 1.17 * s;
  return { g: speckle(g, seed + 17), zb, by, br: 7e-3, h: 0.0335 * s, ry: 0.026 * s };
}
function holdBolt(b, info, dimple) {
  const z0 = dimple ? info.zb - 75e-4 : info.zb - 42e-4;
  const wr = info.br * 0.72;
  b.add(cylZ(wr, 3e-3, 16), "metal.steel", { p: [0, info.by, z0] });
  b.add(lathe([[0, 0], [wr * 0.62, 0], [wr * 0.62, 12e-4], [wr * 0.5, 2e-3], [0, 2e-3]], 16, 40).rotateX(PI / 2), "metal.chrome", { p: [0, info.by, z0 + 3e-3] });
  b.add(cylZ(wr * 0.26, 3e-4, 6), "metal.dark", { p: [0, info.by, z0 + 49e-4] });
}
function frills(b, a, z, rf, looks, band = 0.042, start = 0) {
  const n = Math.max(1, Math.round(dist3(a, z) / band));
  for (let i = 0; i < n; i++) {
    const t0 = i / n;
    const t1 = Math.min(1, (i + 1.3) / n);
    const r0 = Math.max(4e-3, rf(t0));
    const r1 = Math.max(4e-3, rf(Math.min(1, (i + 1) / n)));
    const ph = i * 1.7;
    b.add(
      sweep([lerp3(a, z, t0), lerp3(a, z, t1)], (t) => (r0 + (r1 - r0) * t) * (0.92 + 0.14 * t), {
        seg: 1,
        radial: 20,
        // every band is a closed shell (both ends capped): the flared rims overlap the neighbouring bands, and an open
        // end shows its inside wherever the wavy sections do not nest
        caps: true,
        section: (ang) => {
          const w = 1 + 0.07 * Math.sin(ang * 13 + ph);
          return [Math.cos(ang) * w, Math.sin(ang) * w];
        }
      }),
      looks[(i + start) % looks.length]
    );
  }
}
function tinCan(b, r, h, metal, label, stripe, dark = "paint.dark", seg = 32) {
  b.add(
    lathe(
      [
        [0, 1e-3],
        [r * 0.95, 0],
        [r, 4e-3],
        [r * 0.975, 9e-3],
        [r * 0.975, 0.0115],
        [r * 0.966, 0.012],
        [r * 0.966, h - 0.014],
        [r * 0.975, h - 0.0135],
        [r * 0.975, h - 0.012],
        [r * 0.945, h - 7e-3],
        [r * 0.9, h - 4e-3],
        [r * 0.918, h - 15e-4],
        [r * 0.9, h],
        [r * 0.86, h - 2e-3],
        [r * 0.845, h - 5e-3],
        [0, h - 5e-3]
      ],
      seg,
      40
    ),
    metal
  );
  const lr = r * 0.975;
  const band = (y0, y1, look) => b.add(lathe([[r * 0.966, y0], [lr, y0], [lr, y1], [r * 0.966, y1]], seg, 0), look);
  band(0.012, h * 0.56, label);
  band(h * 0.56, h * 0.575, dark);
  band(h * 0.575, h * 0.775, stripe);
  band(h * 0.775, h * 0.79, dark);
  band(h * 0.79, h - 0.014, label);
  const lr2 = lr + 6e-4;
  const star = ext(starShape(r * 0.5, r * 0.22, 5), 4e-4, 0, 1, 1, 0);
  b.add(deform(star, (v) => v.set((lr2 + v.z) * Math.sin(v.x / lr2), v.y, (lr2 + v.z) * Math.cos(v.x / lr2))), stripe, { p: [0, h * 0.33, 0] });
  const tr = r * 0.17;
  b.add(torus(tr, r * 0.045, 6, 16).rotateX(PI / 2).scale(1.7, 1, 1), metal, { p: [r * 0.3, h - 5e-3 + r * 0.05, 0] });
  b.add(cyl(r * 0.09, 12e-4, 10), metal, { p: [r * 0.02, h - 5e-3, 0] });
}
function woodBlock(len, t, w, seed, axis, dense, amp = 1) {
  const r = rng(seed);
  const tone = 0.86 + r() * 0.2;
  const warm = 0.96 + r() * 0.07;
  const g = dense ? rboxN(len, t, w, 12e-4, 3, 6, 12) : rboxN(len, t, w, 12e-4, 2, 1, 1);
  const ph = r() * 10;
  const k = (dense ? 520 : 300) + r() * 220;
  const tilt = 0.4 + r() * 0.8;
  const py = (r() - 0.5) * 0.06;
  const pz = (r() < 0.5 ? -1 : 1) * (0.02 + r() * 0.03);
  const kr = 900 + r() * 500;
  tint(g, (x, y, z) => {
    const end = Math.abs(x) > len / 2 - 4e-4;
    const streak = end ? 0.5 + 0.5 * Math.sin(Math.hypot(y - py, z - pz) * kr + ph) : 0.5 + 0.5 * Math.sin((z * tilt + y * (1.4 - tilt)) * k + Math.sin(x * 40 + ph) * 1.6 + ph);
    const f = tone * (1 - (dense ? 0.28 : 0.22) * amp * streak * streak) * (end ? 0.72 + 0.2 * (1 - amp) : 1);
    return [f * warm, f, f / warm];
  });
  const out = crease(g, 30);
  if (axis === "z") out.rotateY(PI / 2);
  return out;
}
const PIPS = [
  [],
  [[0, 0]],
  [[-1, 1], [1, -1]],
  [[-1, 1], [0, 0], [1, -1]],
  [[-1, 1], [1, 1], [-1, -1], [1, -1]],
  [[-1, 1], [1, 1], [0, 0], [-1, -1], [1, -1]],
  [[-1, 1], [1, 1], [-1, 0], [1, 0], [-1, -1], [1, -1]]
];
const SLING = { tipX: 0.046, tipY: 0.193, pouchY: 0.152, rest: 0.03, pull: 0.43 };
const HS = { y0: 0.45, y1: 2.5, x: -0.14 };
const HS_LAMP_OFF = 13218954;
function dummyPads(obj) {
  const t = Number(obj.userData.fdTarget ?? 0);
  const hit = !!obj.userData.fdHit;
  for (let i = 0; i < 5; i++) {
    setLook(obj, `padLight${i}`, i === t ? hit ? "glow.bad" : "glow.ok" : M(5662074, "satin"));
    setLook(obj, `padEdge${i}`, i === t ? hit ? "glow.bad" : "glow.ok" : "glow.interact");
  }
  show(obj, "hitFlash", hit && t >= 0);
  const fl = obj.getObjectByName("hitFlash");
  const pad = t >= 0 ? obj.getObjectByName(`pad${t}`) : void 0;
  if (fl && pad) {
    fl.position.copy(pad.position);
    fl.quaternion.copy(pad.quaternion);
  }
}
function bandGeo(s, zp) {
  const p0 = [s * SLING.tipX, SLING.tipY - 0.01, 4e-3];
  const p2 = [s * 0.019, SLING.pouchY, zp];
  const slack = Math.max(0, 1 - Math.abs(zp - SLING.rest) / 0.15);
  const m = lerp3(p0, p2, 0.5);
  const mid = [m[0], m[1] - 4e-3 * slack, m[2]];
  return tint(sweep([p0, mid, p2], 35e-4, { seg: 8, radial: 8, caps: "round" }), () => 1);
}
function pouchGeo() {
  return surface(10, 6, (u, v) => {
    const x = (u - 0.5) * 0.038;
    const y = (v - 0.5) * 0.024;
    const e = 2 * u - 1;
    const f = 2 * v - 1;
    return [x * (1 - 0.12 * f * f), y * (1 - 0.18 * e * e), -0.012 * (1 - e * e) * (1 - 0.5 * f * f)];
  });
}
const BALLOON = { red: "plastic.primary", blue: 3899360, yellow: "plastic.accent", green: 5031018 };
const WEIGHTS = {
  "1kg": { r: 0.03, h: 0.048, text: "1 kg", band: "paint.secondary" },
  "2kg": { r: 0.038, h: 0.06, text: "2 kg", band: "paint.accent" },
  "5kg": { r: 0.052, h: 0.08, text: "5 kg", band: "paint.primary" }
};
function wrapLabel(m, w, h, rl) {
  const g = new PlaneGeometry(w, h, 16, 1);
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const a = p.getX(i) / rl;
    p.setXYZ(i, rl * Math.sin(a), p.getY(i), rl * Math.cos(a) - rl);
  }
  g.computeVertexNormals();
  g.setAttribute("color", new BufferAttribute(new Float32Array(p.count * 3).fill(1), 3));
  m.geometry.dispose();
  m.geometry = g;
}
const lib34c = {
  // ============================================================ P0: race gates and arch
  slalomGate: {
    desc: "Race gate: ski slalom panel gate (1.8 m), kayak whitewater gate on a span wire (3.3 m), glowing drone-racing ring or big inflatable air-race ring; passPlane anchor at the gate centre, +Z = pass direction",
    category: "sports",
    tags: ["slalom", "gate", "ski", "kayak", "drone", "race", "ring", "checkpoint", "air race"],
    variants: ["ski", "kayak", "drone", "air"],
    slots: { pole: "plastic.primary", panel: "fabric.primary", trim: "paint.white", frame: "metal.steel", base: "rubber.black", glow: "glow.interact" },
    anchors: ["passPlane"],
    heroScale: 1,
    gallery: { kayak: { variant: "kayak" }, drone: { variant: "drone" }, air: { variant: "air" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      if (v === "kayak") {
        const W = 1.7;
        const H = 3.2;
        for (const s of [-1, 1]) {
          b.add(rbox(0.34, 0.06, 0.34, 0.026), c.m("base"), { p: [s * W, 0.03, 0] });
          b.add(cyl(0.06, 0.05, 16, 0.045), c.m("base"), { p: [s * W, 0.058, 0] });
          for (const bx of [-1, 1]) for (const bz of [-1, 1]) b.add(cyl(0.012, 8e-3, 6), "metal.chrome", { p: [s * W + bx * 0.12, 0.059, bz * 0.12] });
          b.add(cyl(0.035, H, 14), c.m("frame"), { p: [s * W, 0.06, 0] });
          b.add(sphere(0.042, 12, 8), c.m("pole"), { p: [s * W, H + 0.06, 0] });
        }
        const wy = H - 0.04;
        const sag = 0.12;
        cable(b, { a: [-W, wy, 0], b: [W, wy, 0], sag, r: 6e-3, look: "rubber.black" });
        const top = 2.05;
        const bot = 0.25;
        const pole = c.m("pole", "plastic.secondary");
        for (const s of [-1, 1]) {
          const gx = s * 0.6;
          const t = (gx + W) / (2 * W);
          const yc = wy - sag * 4 * t * (1 - t);
          cable(b, { a: [gx, yc, 0], b: [gx, top + 0.02, 0], r: 3e-3, look: "rubber.black" });
          const n = 8;
          const seg = (top - bot) / n;
          for (let i = 0; i < n; i++) b.add(cyl(0.038, seg, 14), i % 2 ? c.m("trim") : pole, { p: [gx, bot + i * seg, 0] });
          b.add(sphere(0.038, 14, 8).scale(1, 0.5, 1), pole, { p: [gx, bot, 0] });
          b.add(cyl(0.042, 0.04, 14), c.m("base"), { p: [gx, top - 0.015, 0] });
        }
        const plateY = 2.72;
        for (const s of [-1, 1]) cable(b, { a: [s * 0.12, wy - sag + 2e-3, 0], b: [s * 0.12, plateY + 0.15, 0], r: 25e-4, look: "rubber.black" });
        labelPlate(b.at({ p: [0, plateY, 0] }), { w: 0.32, h: 0.28, text: "7", bg: "paint.white", fg: "ink", plate: pole, t: 0.012 });
        b.mark("passPlane", [0, 0.8, 0]);
      } else if (v === "drone") {
        const R = 0.8;
        const cy = 1.55;
        b.add(torus(R, 0.055, 12, 56), c.m("frame", "plastic.dark"), { p: [0, cy, 0] });
        for (const z of [-1, 1]) b.add(torus(R - 0.012, 0.016, 8, 56), c.m("glow"), { p: [0, cy, z * 0.045] });
        b.add(rbox(0.7, 0.06, 0.5, 0.015), c.m("frame", "plastic.dark"), { p: [0, 0.03, 0] });
        for (let i = 0; i < 5; i++) b.add(cbox(0.06, 4e-3, 0.5, 2e-3), "paint.accent", { p: [-0.24 + i * 0.12, 0.061, 0] });
        b.add(cyl(0.032, cy - R - 0.03, 14), c.m("pole", "metal.steel"), { p: [0, 0.06, 0] });
        b.add(rbox(0.13, 0.06, 0.13, 0.01), c.m("base"), { p: [0, cy - R - 0.07, 0] });
        labelPlate(b.at({ p: [0, 0.42, 0.034] }), { w: 0.14, h: 0.1, text: "3", bg: "paint.white", fg: "ink", plate: c.m("panel") });
        b.mark("passPlane", [0, cy, 0]);
      } else if (v === "air") {
        const R = 1.5;
        const r = 0.24;
        const cy = 2.3;
        const n = 12;
        const tubeLook = c.m("panel", M(16738836, "satin"));
        b.add(torus(R, r, 16, 72), tubeLook, { p: [0, cy, 0] });
        for (let i = 0; i < 8; i++) b.add(torus(r + 4e-3, 6e-3, 4, 20).rotateX(PI / 2), M(12732940, "satin"), { p: [Math.cos(i * PI / 4 + PI / 8) * R, cy + Math.sin(i * PI / 4 + PI / 8) * R, 0], r: [0, 0, i * PI / 4 + PI / 8] });
        b.add(torus(R - r * 0.88, 0.05, 8, 72), c.m("glow"), { p: [0, cy, 0] });
        const bot = cy - R - r;
        b.add(rbox(1.4, 0.12, 1, 0.03), c.m("frame", "plastic.dark"), { p: [0, 0.06, 0] });
        for (let i = 0; i < 8; i++) b.add(cbox(0.09, 6e-3, 1, 2e-3), "paint.accent", { p: [-0.56 + i * 0.16, 0.121, 0] });
        b.add(cyl(0.14, bot - 0.16, 16, 0.09), c.m("pole", "metal.steel"), { p: [0, 0.12, 0] });
        b.add(cyl(0.16, 0.05, 16), c.m("base"), { p: [0, 0.12, 0] });
        const saddle = [];
        for (let i = 0; i <= 10; i++) {
          const a = -PI / 2 - 0.45 + i / 10 * 0.9;
          saddle.push([Math.cos(a) * (R + r * 0.55), cy + Math.sin(a) * (R + r * 0.55), 0]);
        }
        b.add(sweep(saddle, () => [0.06, r * 0.85], { seg: 14, radial: 12, up: [0, 0, 1], section: boxy }), c.m("base"));
        labelPlate(b.at({ p: [0, 0.75, 0.115] }), { w: 0.2, h: 0.24, text: "A", bg: "paint.white", fg: "ink", plate: tubeLook, t: 0.01 });
        b.mark("passPlane", [0, cy, 0]);
      } else {
        const half = 0.38;
        const H = 1.8;
        for (const s of [-1, 1]) {
          b.add(cyl(0.026, 0.09, 14), c.m("base"), { p: [s * half, 0, 0] });
          b.add(cyl(0.016, H - 0.09, 12), c.m("pole"), { p: [s * half, 0.09, 0] });
          b.add(cyl(0.022, 0.05, 14, 0.02), "rubber.black", { p: [s * half, H - 0.02, 0] });
          b.add(sphere(0.02, 12, 8).scale(1, 0.6, 1), "rubber.black", { p: [s * half, H + 0.03, 0] });
          for (const y of [1.585, 1.07]) b.add(torus(0.0185, 45e-4, 6, 14).rotateX(PI / 2), c.m("trim"), { p: [s * half, y, 0] });
        }
        cloth(b.at({ p: [0, 1.6, 0] }), { w: 2 * half - 0.024, h: 0.54, look: c.m("panel"), look2: c.m("trim"), stripes: 3, bands: true, wave: 8e-3, billow: 0.02, seed: c.seed, res: [12, 9] });
        b.add(rod([-half, 1.065, 0], [half, 1.065, 0], 7e-3, 7e-3, 8), c.m("trim"));
        b.mark("passPlane", [0, 0.9, 0]);
      }
    }
  },
  startArch: {
    desc: "Start / finish arch, 5.6 x 3.7 m: aluminium lattice truss legs and beam, banner with a FINISH label and chequered flags, chequered line on the ground (anchor line, +Z = race direction); params.text changes the banner",
    category: "sports",
    tags: ["start", "finish", "arch", "race", "banner", "truss", "kart", "line"],
    slots: { frame: "metal.brushed", banner: "fabric.primary", board: "paint.accent", base: "paint.dark", check: "ink", white: "paint.white" },
    anchors: ["line", "label"],
    params: { text: "banner text (default FINISH)" },
    heroScale: 1,
    build(c) {
      const b = c.b;
      const W = 5;
      const H = 3.7;
      const T = 0.32;
      const lx = W / 2 + T / 2;
      const frame = c.m("frame");
      for (const s of [-1, 1]) {
        b.add(rbox(0.62, 0.05, 0.62, 0.012), c.m("base"), { p: [s * lx, 0.025, 0] });
        for (const cx of [-1, 1]) for (const cz of [-1, 1]) b.add(cyl(0.014, 0.012, 8), "metal.chrome", { p: [s * lx + cx * 0.24, 0.05, cz * 0.24] });
        truss(b.at({ p: [s * lx, 0.05, 0] }), T, H - T - 0.05, "y", frame);
        b.add(rbox(0.36, 1.3, 0.025, 8e-3), c.m("board"), { p: [s * lx, 1.15, T / 2 + 0.014] });
        b.add(cbox(0.36, 0.08, 4e-3, 2e-3), c.m("white"), { p: [s * lx, 1.45, T / 2 + 0.028] });
        b.add(cbox(0.36, 0.08, 4e-3, 2e-3), c.m("white"), { p: [s * lx, 0.85, T / 2 + 0.028] });
      }
      truss(b.at({ p: [-lx - T / 2, H - T / 2, 0] }), T, 2 * lx + T, "x", frame);
      const bz = T / 2 + 0.012;
      const bw = W - 0.12;
      const bh = 0.95;
      cloth(b.at({ p: [0, H - 0.02, bz] }), { w: bw, h: bh, look: c.m("banner"), res: [20, 4], trim: c.m("white") });
      const ly = H - 0.02 - bh / 2;
      labelPlate(b.at({ p: [0, ly, bz + 2e-3] }), { w: 2.2, h: 0.5, text: c.param("text", "FINISH"), bg: "paint.white", fg: "ink", plate: false });
      b.mark("label", [0, ly, bz + 4e-3]);
      const sq = 0.12;
      for (const s of [-1, 1]) {
        const cx = s * 1.75;
        b.add(rbox(sq * 7 + 0.02, sq * 4 + 0.02, 4e-3, 18e-4), c.m("white"), { p: [cx, ly, bz + 2e-3] });
        for (let i = 0; i < 7; i++)
          for (let j = 0; j < 4; j++) if ((i + j) % 2 === 0) b.add(cbox(sq, sq, 3e-3, 12e-4), c.m("check"), { p: [cx + (i - 3) * sq, ly + (j - 1.5) * sq, bz + 55e-4] });
      }
      const gs = 0.1;
      b.add(rbox(W - 0.3, 4e-3, 0.2, 18e-4), c.m("white"), { p: [0, 2e-3, 0] });
      const ncol = Math.floor((W - 0.3) / gs);
      for (let i = 0; i < ncol; i++)
        for (let j = 0; j < 2; j++) if ((i + j) % 2 === 0) b.add(cbox(gs, 2e-3, gs, 8e-4), c.m("check"), { p: [-((ncol - 1) * gs) / 2 + i * gs, 5e-3, (j - 0.5) * gs] });
      b.mark("line", [0, 0, 0]);
    }
  },
  // ============================================================ P0: can knockdown
  can: {
    desc: "Tin can, 12 cm: steel with rolled rims, necked shoulder and pull tab, coloured label with stripes and a logo disc; knock-down target or shop stock",
    category: "game",
    tags: ["can", "tin", "target", "knockdown", "soup", "carnival", "soda"],
    variants: ["red", "blue", "yellow"],
    slots: { label: "paint.primary", metal: "metal.steel", stripe: "paint.white" },
    anchors: ["top", "grip"],
    tool: { shape: "compact", forward: [0, 1, 0] },
    heroScale: 1.4,
    gallery: { blue: { variant: "blue" }, yellow: { variant: "yellow" } },
    build(c) {
      const label = c.m("label", c.variant === "blue" ? "paint.secondary" : c.variant === "yellow" ? "paint.accent" : "paint.primary");
      tinCan(c.b, 0.034, 0.12, c.m("metal"), label, c.m("stripe"));
      c.b.mark("top", [0, 0.12, 0]);
      c.b.mark("grip", [0, 0.06, 0], gripRot([0, 1, 0], [0, 0, 1]));
    }
  },
  canPyramid: {
    desc: "Carnival can-knockdown stall, 1.0 x 2.15 m: solid striped counter with a 0.84 x 0.4 m shelf at 0.95 m, a solid framed backboard on stout striped posts braced by rear kickers, KNOCK DOWN sign front and back, and a big pyramid of 6 (or params.count 10) oversized 28 cm carnival tins filling the shelf; every can is a named part can0..N; anchors shelf, top, label",
    category: "game",
    tags: ["can", "pyramid", "knockdown", "carnival", "shelf", "slingshot", "target"],
    slots: { wood: "wood.mid", post: "paint.primary", board: "paint.secondary", stripe: "paint.white", label: "paint.primary", metal: "metal.steel" },
    anchors: ["shelf", "top", "label"],
    params: { count: "cans in the pyramid: 6 (3-2-1, default) or 10 (4-3-2-1)" },
    heroScale: 1,
    gallery: { ten: { params: { count: 10 } } },
    build(c) {
      const b = c.b;
      const sy = 0.95;
      const W = 0.84;
      const D = 0.4;
      const wood = c.m("wood");
      const post = c.m("post");
      const stripe = c.m("stripe");
      const ch = sy - 0.04;
      for (const s of [-1, 1]) {
        b.add(rbox(0.04, ch, D + 0.04, 0.01), post, { p: [s * (W / 2 - 0.02), ch / 2, 0] });
        b.add(rbox(0.044, 0.06, D + 0.044, 8e-3), "wood.dark", { p: [s * (W / 2 - 0.02), 0.03, 0] });
        for (const yy of [0.35, 0.7]) b.add(cbox(0.046, 0.05, D + 0.046, 4e-3), stripe, { p: [s * (W / 2 - 0.02), yy, 0] });
      }
      const nSk = 6;
      const skw = (W - 0.08) / nSk;
      for (let i = 0; i < nSk; i++) b.add(rbox(skw - 6e-3, ch - 0.1, 0.02, 6e-3), i % 2 ? stripe : c.m("board"), { p: [-(W - 0.08) / 2 + skw * (i + 0.5), 0.06 + (ch - 0.1) / 2, D / 2 + 5e-3] });
      b.add(rbox(W - 0.06, 0.05, 0.03, 8e-3), "wood.dark", { p: [0, 0.035, D / 2 + 5e-3] });
      b.add(rbox(W - 0.08, ch - 0.1, 0.015, 5e-3), c.m("board"), { p: [0, 0.06 + (ch - 0.1) / 2, -D / 2 + 0.01] });
      plank(b.at({ p: [0, ch, 0] }), { len: W + 0.04, w: D + 0.02, t: 0.04, look: wood, seed: c.seed });
      b.add(rbox(W + 0.04, 0.035, 0.03, 8e-3), post, { p: [0, sy + 0.0175, D / 2 + 0.015] });
      const pz = -D / 2 - 0.01;
      const px = W / 2 + 0.035;
      const ten = Number(c.param("count", 6)) >= 10;
      const ptop = ten ? 2.36 : 2.1;
      const pw = 0.085;
      for (const s of [-1, 1]) {
        const x = s * px;
        b.add(rbox(pw + 0.02, 0.04, 0.5, 0.01), "wood.dark", { p: [x, 0.02, pz - 0.12] });
        b.add(rbox(pw, ptop - 0.04, pw, 0.01), post, { p: [x, 0.04 + (ptop - 0.04) / 2, pz] });
        for (let i = 0; i < 7; i++) b.add(rbox(pw + 5e-3, 0.07, pw + 5e-3, 8e-3), stripe, { p: [x, 0.2 + i * 0.27, pz] });
        b.add(sphere(0.055, 14, 10), stripe, { p: [x, ptop + 0.05, pz] });
        frameRail(b, { pts: [[x, 1.25, pz - pw / 2], [x, 0.05, pz - 0.36]], box: [0.06, 0.05], look: "wood.dark" });
      }
      const bw = 2 * px - pw;
      const bh = ptop - sy - 0.34;
      const by = sy + 0.06 + bh / 2;
      b.add(rbox(bw, bh, 0.04, 8e-3), c.m("board"), { p: [0, by, pz] });
      for (let i = 0; i < 9; i++) {
        const ang = -PI / 2 + (i + 0.5) / 9 * PI;
        const rl = Math.min(bh * 0.92, (bw / 2 - 0.04) / Math.max(0.01, Math.abs(Math.sin(ang))));
        b.add(cbox(0.05, rl, 3e-3, 12e-4), stripe, { p: [Math.sin(ang) * rl * 0.5, by - bh / 2 + 0.05 + Math.cos(ang) * rl * 0.5, pz + 0.0215], r: [0, 0, -ang] });
      }
      for (const fz of [-1, 1]) {
        const z = pz + fz * 0.025;
        for (const yy of [by - bh / 2 + 0.03, by + bh / 2 - 0.03]) b.add(rbox(bw, 0.06, 0.014, 4e-3), post, { p: [0, yy, z] });
      }
      for (const yy of [0.25, sy - 0.1]) b.add(rbox(bw, 0.07, 0.04, 8e-3), "wood.dark", { p: [0, yy, pz - 0.06] });
      const sgy = ptop - 0.12;
      b.add(rbox(bw + 0.02, 0.24, 0.03, 0.01), post, { p: [0, sgy, pz] });
      labelPlate(b.at({ p: [0, sgy, pz + 0.0155] }), { w: bw - 0.06, h: 0.19, text: "KNOCK DOWN", bg: "paint.white", fg: "ink", plate: false });
      labelPlate(b.at({ p: [0, sgy, pz - 0.016], r: [0, PI, 0] }), { w: bw - 0.06, h: 0.19, text: "KNOCK DOWN", bg: "paint.white", fg: "ink", plate: false });
      b.mark("label", [0, sgy, pz + 0.02]);
      const S = 2.3;
      const r = 0.034 * S;
      const h = 0.12 * S;
      const rows = ten ? 4 : 3;
      let k = 0;
      const labels = ["paint.primary", "paint.accent", "paint.secondary"];
      const cz = 0.02;
      for (let row = 0; row < rows; row++) {
        const n = rows - row;
        for (let i = 0; i < n; i++) {
          const x = (i - (n - 1) / 2) * (2 * r + 6e-3);
          const can = b.part(`can${k}`, { p: [x, sy + row * (h + 1e-3), cz], r: [0, (c.rnd() - 0.5) * 0.6, 0] });
          tinCan(can.at({ s: S }), 0.034, 0.12, c.m("metal"), c.overridden("label") ? c.m("label") : labels[k % 3], stripe, "paint.dark", 24);
          k++;
        }
      }
      b.mark("shelf", [0, sy, cz]);
      b.mark("top", [0, sy, cz]);
    }
  },
  // ============================================================ P1: snow
  snowGear: {
    desc: "Snow gear on y = 0, front +Z: pair of skis (1.7 m) with bindings, snowboard (1.55 m) with strap bindings, wooden toboggan, two-man bobsled (2.6 m) or dog sled with handlebar and sled bag; anchors standOn, bindings (+ seat on sleds)",
    category: "sports",
    tags: ["ski", "skis", "snowboard", "sled", "sledge", "toboggan", "bobsled", "dog sled", "winter", "snow"],
    variants: ["skis", "snowboard", "toboggan", "bobsled", "dogSled"],
    slots: { base: "paint.primary", top: "paint.white", binding: "plastic.dark", accent: "plastic.accent", wood: "wood.light", metal: "metal.chrome", fabric: "fabric.secondary" },
    anchors: ["standOn", "bindings"],
    gallery: { snowboard: { variant: "snowboard" }, toboggan: { variant: "toboggan" }, bobsled: { variant: "bobsled" }, dogSled: { variant: "dogSled" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      if (v === "snowboard") {
        const t = 0.012;
        b.add(skiGeo(1.55, 0.29, 0.25, 0.29, t, 0.07, 0.07, 0.05), c.m("base"));
        b.add(rbox(0.14, 2e-3, 0.95, 1e-3), c.m("top"), { p: [0, t + 5e-4, 0] });
        b.add(rbox(0.05, 24e-4, 0.95, 1e-3), c.m("accent"), { p: [0, t + 8e-4, 0] });
        for (const s of [-1, 1]) {
          const bb = b.at({ p: [0, t + 2e-3, s * 0.26], r: [0, s * 0.26 + PI / 2, 0] });
          bb.add(rbox(0.25, 0.016, 0.13, 6e-3), c.m("binding"), { p: [0, 8e-3, 0] });
          const arc = [];
          for (let i = 0; i <= 8; i++) {
            const a = PI / 2 + i / 8 * PI;
            arc.push([Math.cos(a) * 0.065 - 0.05, 0.11, Math.sin(a) * 0.065]);
          }
          bb.add(sweep(arc, (q) => [0.085 - 0.02 * Math.abs(q - 0.5), 4e-3], { seg: 10, radial: 10, up: [0, 1, 0], section: boxy }), c.m("binding"), { r: [0, 0, -0.18] });
          for (const [sx, wd] of [[-0.01, 0.028], [0.085, 0.02]]) {
            const strap = [];
            for (let i = 0; i <= 8; i++) {
              const a = i / 8 * PI;
              strap.push([sx, 0.016 + Math.sin(a) * 0.06, Math.cos(a) * 0.066]);
            }
            bb.add(sweep(strap, () => [wd, 5e-3], { seg: 10, radial: 10, up: [1, 0, 0], section: boxy }), c.m("accent"));
          }
          b.mark(s > 0 ? "bindingF" : "bindingB", [0, t + 0.02, s * 0.26]);
        }
        b.mark("bindings", [0, t + 0.02, 0]);
        b.mark("standOn", [0, t + 0.02, 0]);
      } else if (v === "toboggan") {
        const L = 1.25;
        const R = 0.16;
        const z0 = -L / 2;
        const zc = L / 2 - R * 0.4;
        for (let i = 0; i < 4; i++) {
          const x = (i - 1.5) * 0.105;
          const pts = [[x, 6e-3, z0], [x, 6e-3, zc - 0.25]];
          for (let k = 0; k <= 10; k++) {
            const a = -PI / 2 + k / 10 * (PI * 1.3);
            pts.push([x, 6e-3 + R + Math.sin(a) * R, zc + Math.cos(a) * R]);
          }
          b.add(grain(tint(sweep(pts, () => [0.048, 7e-3], { seg: 30, radial: 10, up: [1, 0, 0], section: boxy, curve: "centripetal" }), () => i % 2 ? 0.9 : 1), { axis: "z", scale: 60, strength: 0.22, seed: c.seed + i }), c.m("wood"));
        }
        for (const z of [-0.56, 0.08, 0.3]) b.add(rbox(0.46, 0.022, 0.04, 6e-3), c.m("wood", "wood.dark"), { p: [0, 0.012 + 0.011, z] });
        const curlTop = [0, 6e-3 + 2 * R, zc];
        b.add(rbox(0.46, 0.03, 0.035, 8e-3), "wood.dark", { p: [0, curlTop[1] + 0.02, zc - 5e-3] });
        for (const s of [-1, 1]) {
          const x = s * 0.245;
          for (const z of [-0.56, -0.25, 0.08]) {
            b.add(cyl(0.011, 0.11, 8), c.m("wood", "wood.dark"), { p: [x, 0.012, z] });
            b.add(torus(0.014, 45e-4, 6, 12).rotateY(PI / 2), "metal.dark", { p: [x, 0.12, z] });
          }
          rope(b, { pts: [[x, 0.12, -0.6], [x, 0.12, -0.56], [x, 0.11, -0.4], [x, 0.12, -0.25], [x, 0.11, -0.08], [x, 0.12, 0.08], [x, 0.2, zc - 0.12], [s * 0.23, curlTop[1] + 0.035, zc]], r: 0.011, look: M(13081179, "cloth"), seg: 40 });
        }
        b.add(rbox(0.38, 0.045, 0.5, 0.018), c.m("fabric"), { p: [0, 0.012 + 0.0225, -0.25] });
        for (const z of [-0.45, -0.05]) b.add(cbox(0.39, 0.012, 0.025, 4e-3), c.m("accent"), { p: [0, 0.034, z] });
        b.mark("seat", [0, 0.06, -0.25]);
        b.mark("standOn", [0, 0.06, -0.25]);
        b.mark("bindings", [0, 0.14, 0.1]);
      } else if (v === "bobsled") {
        const L = 2.6;
        const cyB = 0.37;
        const prof = (vv) => vv > 0.62 ? Math.sqrt(Math.max(0, 1 - ((vv - 0.62) / 0.38) ** 2)) : 1;
        const fn = (u, vv) => {
          const a = u * 2 * PI;
          const f = prof(vv);
          const lift = (1 - f) * 0.07;
          return [Math.cos(a) * 0.34 * f, cyB + lift + Math.sin(a) * 0.24 * f, -L / 2 + vv * L];
        };
        const nu = 28;
        const nv = 26;
        const cut = (i, j) => i >= 2 && i <= 11 && j >= 3 && j <= 14;
        b.add(surface(nu, nv, fn, { closedU: true, keep: (i, j) => !cut(i, j) }), doubleSided(c.m("base")));
        b.add(disc(1, 28).rotateX(-PI / 2).scale(0.34, 0.24, 1), doubleSided(c.m("base")), { p: [0, cyB, -L / 2 + 1e-3] });
        const rim = [];
        for (let i = 2; i <= 12; i++) rim.push(fn(i / nu, 3 / nv));
        for (let j = 4; j <= 15; j++) rim.push(fn(12 / nu, j / nv));
        for (let i = 11; i >= 2; i--) rim.push(fn(i / nu, 15 / nv));
        for (let j = 14; j >= 4; j--) rim.push(fn(2 / nu, j / nv));
        b.add(sweep(rim, 0.024, { closed: true, seg: 60, radial: 8 }), "rubber.black");
        b.add(rbox(0.4, 0.02, 1.15, 8e-3), "plastic.dark", { p: [0, cyB - 0.14, -0.38] });
        for (const z of [-0.75, -0.2]) b.add(rbox(0.36, 0.05, 0.3, 0.02), c.m("fabric", "fabric.dark"), { p: [0, cyB - 0.105, z] });
        b.add(sweep([[-0.33, cyB + 0.02, 0.62], [0, cyB + 0.245, 0.62], [0.33, cyB + 0.02, 0.62]], 0.012, { seg: 16, radial: 6 }), c.m("accent"));
        labelPlate(b.at({ p: [0, cyB + 0.235, 0.42], r: [-PI / 2 + 0.08, 0, 0] }), { w: 0.14, h: 0.1, text: "7", bg: "paint.white", fg: "ink", plate: c.m("accent") });
        b.add(sphere(0.05, 12, 8).scale(1, 0.8, 0.6), c.m("metal"), { p: [0, cyB + 0.07, L / 2 - 5e-3] });
        for (const [za, zr0, zr1] of [[0.72, 0.42, 1.02], [-0.85, -1.15, -0.55]]) {
          b.add(rod([-0.27, 0.17, za], [0.27, 0.17, za], 0.02, 0.02, 10), "metal.dark");
          for (const s of [-1, 1]) {
            const x = s * 0.25;
            b.add(sweep([[x, 0.045, zr0], [x, 0.022, zr0 + 0.1], [x, 0.022, zr1 - 0.1], [x, 0.06, zr1]], () => [7e-3, 0.016], { seg: 16, radial: 8, up: [1, 0, 0], section: boxy }), c.m("metal"));
            for (const z of [za - 0.15, za + 0.15]) b.add(rod([x, 0.03, z], [x, 0.17, za], 0.012, 0.012, 8), "metal.dark");
          }
        }
        for (const s of [-1, 1]) {
          const x = s * 0.4;
          b.add(rod([s * 0.31, 0.4, -1.12], [x, 0.4, -1.12], 0.016, 0.016, 10), c.m("metal"));
          b.add(rod([s * 0.31, 0.4, -0.8], [x, 0.4, -0.8], 0.016, 0.016, 10), c.m("metal"));
          b.add(rod([x, 0.4, -1.12], [x, 0.62, -1.26], 0.018, 0.018, 10), c.m("metal"));
          b.add(rod([x, 0.4, -0.8], [x, 0.4, -1.12], 0.018, 0.018, 10), c.m("metal"));
          b.add(rod([x, 0.62, -1.26], [x - s * 0.02, 0.66, -1.38], 0.018, 0.018, 10), "rubber.grip");
          const a0 = s > 0 ? 0 : PI;
          b.add(
            surface(10, 10, (u, vv) => {
              const a = a0 + (u - 0.5) * 0.9 * s;
              return [Math.cos(a) * 0.344, cyB + Math.sin(a) * 0.244, -0.25 + (vv - 0.5) * 0.22];
            }, { keep: (i, j) => (i - 4.5) ** 2 + (j - 4.5) ** 2 < 24, flip: s < 0 }),
            "paint.white"
          );
          labelPlate(b.at({ p: [s * 0.346, cyB, -0.25], r: [0, s * PI / 2, 0] }), { w: 0.11, h: 0.11, text: "7", bg: "paint.white", fg: "ink", plate: false });
        }
        b.add(sweep([[-0.25, 0.5, -1.3], [-0.2, 0.6, -1.36], [0.2, 0.6, -1.36], [0.25, 0.5, -1.3]], 0.016, { seg: 16, radial: 8 }), c.m("metal"));
        b.mark("seat", [0, cyB - 0.08, -0.2]);
        b.mark("standOn", [0, cyB - 0.13, -0.75]);
        b.mark("bindings", [0.37, 0.43, -1.05]);
      } else if (v === "dogSled") {
        for (const s of [-1, 1]) {
          const x = s * 0.25;
          b.add(
            sweep([[x, 0.02, -1.05], [x, 0.02, 0.7], [x, 0.06, 0.92], [x, 0.2, 1.04], [x, 0.36, 1.02], [x, 0.45, 0.95]], () => [0.012, 0.022], {
              seg: 36,
              radial: 8,
              up: [1, 0, 0],
              section: boxy
            }),
            c.m("wood")
          );
          b.add(rbox(0.06, 6e-3, 0.28, 25e-4), "rubber.grip", { p: [x, 0.043, -0.88] });
          for (const z of [-0.7, -0.2, 0.3, 0.7]) b.add(rod([x, 0.03, z], [x, 0.2, z], 0.02, 0.02, 8), c.m("wood"));
          b.add(sweep([[x, 0.38, -0.75], [x, 0.38, 0.3], [x, 0.4, 0.8], [x, 0.44, 0.95]], 0.017, { seg: 20, radial: 8 }), c.m("wood", "wood.mid"));
          for (const z of [-0.2, 0.3]) b.add(rod([x, 0.2, z], [x, 0.38, z], 0.016, 0.016, 8), c.m("wood", "wood.mid"));
        }
        for (let i = 0; i < 6; i++) b.add(rbox(0.07, 0.014, 1.5, 5e-3), c.m("wood", "wood.mid"), { p: [(i - 2.5) * 0.085, 0.207, 0] });
        b.add(rod([-0.25, 0.43, 0.96], [0.25, 0.43, 0.96], 0.02, 0.02, 8), c.m("wood"));
        frameRail(b, { pts: [[-0.25, 0.2, -0.72], [-0.25, 0.92, -0.86], [0.25, 0.92, -0.86], [0.25, 0.2, -0.72]], look: c.m("wood"), r: 0.022 });
        b.add(cylX(0.027, 0.3, 10), "rubber.grip", { p: [-0.15, 0.92, -0.86] });
        b.add(rod([0, 0.2, -0.72], [0, 0.05, -1], 0.012, 0.012, 8), c.m("metal"));
        b.add(rbox(0.16, 0.018, 0.05, 6e-3), "metal.dark", { p: [0, 0.045, -1.01] });
        b.add(rbox(0.44, 0.24, 1, 0.05), c.m("fabric"), { p: [0, 0.214 + 0.12, 0.02] });
        for (const z of [-0.3, 0.1, 0.45]) b.add(rbox(0.452, 0.252, 0.035, 0.05), c.m("accent"), { p: [0, 0.214 + 0.12, z] });
        rope(b, { pts: [[0, 0.43, 0.96], [0, 0.22, 1.08], [0, 0.04, 1.2], [0, 6e-3, 1.32]], r: 6e-3, look: "fabric.primary", twist: 10 });
        b.mark("standOn", [0, 0.05, -0.9]);
        b.mark("bindings", [0, 0.92, -0.86]);
        b.mark("seat", [0, 0.46, 0.02]);
      } else {
        const t = 0.016;
        for (const s of [-1, 1]) {
          const x = s * 0.1;
          b.add(skiGeo(1.7, 0.115, 0.075, 0.1, t, 0.075, 0.015, 0.03, 0.17), c.m("base"), { p: [x, 0, 0] });
          b.add(rbox(0.045, 24e-4, 1.2, 1e-3), c.m("top"), { p: [x, t + 4e-4, -0.08] });
          for (let k = 0; k < 3; k++) {
            const z = 0.42 + k * 0.05;
            for (const q of [-1, 1]) b.add(cbox(0.034, 22e-4, 0.012, 8e-4), c.m("accent"), { p: [x + q * 0.014, t + 12e-4, z], r: [0, q * 0.7, 0] });
          }
          b.add(rbox(0.06, 24e-4, 0.03, 1e-3), "paint.dark", { p: [x, t + 4e-4, 0.6] });
          b.add(rbox(0.07, 0.035, 0.09, 0.01), c.m("binding"), { p: [x, t + 0.0175, 0.12] });
          b.add(rbox(0.05, 0.02, 0.05, 8e-3), c.m("accent"), { p: [x, t + 0.04, 0.1] });
          b.add(rbox(0.072, 0.05, 0.1, 0.012), c.m("binding"), { p: [x, t + 0.025, -0.22] });
          b.add(rbox(0.05, 0.02, 0.06, 8e-3), c.m("accent"), { p: [x, t + 0.055, -0.21] });
          b.add(rbox(0.06, 6e-3, 0.26, 3e-3), "metal.dark", { p: [x, t + 3e-3, -0.05] });
          b.mark(s < 0 ? "bindingL" : "bindingR", [x, t + 0.01, -0.05]);
        }
        if (c.param("poles", true) !== false) {
          for (const s of [-1, 1]) {
            const x = s * 0.24;
            const g0 = [x, 0.02, -0.62];
            const tip = [x, 0.045, 0.6];
            const bz = 0.5;
            const by = 0.02 + 0.025 * ((bz + 0.62) / 1.22);
            const lean = -Math.atan2(0.025, 1.22);
            b.add(rod(g0, tip, 9e-3, 6e-3, 8), c.m("metal"));
            b.add(sweep([[x, 0.02, -0.78], [x, 0.02, -0.6]], (q) => 0.017 + 3e-3 * Math.sin(PI * q), { seg: 6, radial: 10 }), c.m("binding"));
            b.add(sweep([[x - s * 0.012, 0.02, -0.77], [x - s * 0.05, 5e-3, -0.7], [x - s * 0.02, 6e-3, -0.6]], 5e-3, { seg: 8, radial: 5 }), c.m("accent"));
            b.add(torus(0.036, 6e-3, 6, 18), c.m("binding"), { p: [x, by, bz], r: [lean, 0, 0] });
            for (let k = 0; k < 4; k++) b.add(rod([x, by, bz], [x + Math.cos(k * PI / 2) * 0.036, by + Math.sin(k * PI / 2) * 0.036, bz], 3e-3, 3e-3, 4), c.m("binding"));
          }
        }
        b.mark("bindings", [0, t + 0.01, -0.05]);
        b.mark("standOn", [0, t + 0.01, -0.05]);
      }
    }
  },
  // ============================================================ P1: climbing
  climbingWall: {
    desc: "Bouldering wall, 2.6 x 3.7 m: plywood panels with dark seams and a T-nut grid, 27 big resin holds on three coloured routes (jugs, crimps or slopers, each with its own colour set) plus 2-3 large triangular volumes, top ledge, kick board and crash mat; back shows ribs, a sponsor board and stout raking struts on foot plates; anchors hold0..26 (grip, +Z out of the wall), ledge, top, standOn",
    category: "sports",
    tags: ["climbing", "wall", "boulder", "holds", "gym", "rock climbing"],
    variants: ["jugs", "crimps", "slopers"],
    slots: { panel: "wood.light", frame: "paint.dark", ledge: "paint.primary", mat: "fabric.dark", matTrim: "fabric.accent", sponsor: "paint.secondary", volume: "plastic.grey" },
    anchors: ["hold0", "ledge", "top", "standOn"],
    gallery: { crimps: { variant: "crimps" }, slopers: { variant: "slopers" } },
    build(c) {
      const b = c.b;
      const W = 2.4;
      const H = 3.6;
      const T = 0.04;
      const kind = c.variant;
      for (const sx2 of [-1, 1]) for (let j = 0; j < 3; j++) b.add(rbox(W / 2 - 6e-3, H / 3 - 6e-3, T, 4e-3), c.m("panel"), { p: [sx2 * W / 4, j * (H / 3) + H / 6, -T / 2] });
      const seam = M(1841688, "matte");
      b.add(rbox(0.012, H, T - 8e-3, 2e-3), seam, { p: [0, H / 2, -T / 2 - 2e-3] });
      for (const y of [H / 3, 2 * H / 3]) b.add(rbox(W, 0.012, T - 8e-3, 2e-3), seam, { p: [0, y, -T / 2 - 2e-3] });
      b.add(rbox(W, H, 0.02, 6e-3), "wood.mid", { p: [0, H / 2, -T - 0.01] });
      const bz = -T - 0.02;
      b.add(rbox(1.5, 0.66, 0.012, 5e-3), c.m("sponsor"), { p: [0, 1.35, bz - 6e-3] });
      labelPlate(b.at({ p: [0, 1.35, bz - 0.012], r: [0, PI, 0] }), { w: 1.3, h: 0.4, text: "BOULDER GYM", bg: "paint.white", fg: "ink", plate: false });
      for (const y of [0.9, 1.8, 2.7]) b.add(rbox(W, 0.09, 0.07, 8e-3), c.m("frame"), { p: [0, y, -T - 0.055] });
      const strut = (a, z, w) => {
        const d = [z[0] - a[0], z[1] - a[1], z[2] - a[2]];
        const L = Math.hypot(...d);
        b.add(rbox(w, w, L, 0.01), c.m("frame"), { p: lerp3(a, z, 0.5), r: aim([d[0] / L, d[1] / L, d[2] / L]) });
      };
      for (const s of [-1, 1]) {
        const x = s * (W / 2 + 0.045);
        b.add(rbox(0.09, H + 0.05, 0.09, 0.01), c.m("frame"), { p: [x, (H + 0.05) / 2, -0.05] });
        strut([x, H * 0.75, -0.13], [x, 0.08, -1.3], 0.14);
        strut([x, 0.06, -0.1], [x, 0.06, -1.3], 0.12);
        strut([x, 1.6, -0.12], [x, 0.08, -0.95], 0.1);
        for (const fz of [-0.05, -1.3]) {
          b.add(rbox(0.34, 0.016, 0.34, 5e-3), "metal.dark", { p: [x, 8e-3, fz] });
          for (const bx of [-1, 1]) for (const bzz of [-1, 1]) b.add(cyl(0.013, 0.01, 6), "metal.chrome", { p: [x + bx * 0.13, 0.016, fz + bzz * 0.13] });
        }
      }
      const sx = W / 2 + 0.045;
      const zr = (y) => -0.13 + (H * 0.75 - y) / (H * 0.75 - 0.08) * (-1.3 + 0.13);
      strut([-sx, 2.2, zr(2.2) - 0.08], [sx, 2.2, zr(2.2) - 0.08], 0.1);
      for (const s of [-1, 1]) strut([-sx * s, 2.1, zr(2.1) - 0.08], [sx * s, 0.25, zr(0.25) - 0.08], 0.09);
      b.add(rbox(W, 0.3, 0.03, 8e-3), c.m("frame"), { p: [0, 0.15, 0.015] });
      b.add(rbox(W + 0.1, 0.05, 0.16, 0.012), c.m("ledge"), { p: [0, H + 0.025, 0.02] });
      for (let i = 0; i < 12; i++) for (let j = 0; j < 16; j++) b.add(cylZ(6e-3, 15e-4, 6), "metal.dark", { p: [-1.1 + i * 0.2, 0.42 + j * 0.2, 0] });
      const vols = kind === "crimps" ? [{ x: -0.42, y: 1.35, R: 0.36, rot: 0.2 }, { x: 0.45, y: 2.25, R: 0.4, rot: -0.4 }, { x: -0.3, y: 3, R: 0.3, rot: 0.9 }] : kind === "slopers" ? [{ x: 0.4, y: 1.3, R: 0.48, rot: PI }, { x: -0.45, y: 2.55, R: 0.42, rot: 0.3 }] : [{ x: -0.4, y: 1.6, R: 0.4, rot: 0 }, { x: 0.42, y: 2.7, R: 0.36, rot: PI }];
      const VD = 0.2;
      const volLook = c.overridden("volume") ? c.m("volume") : M(3883080, "satin");
      for (const vv of vols) {
        const tri = [0, 1, 2].map((k2) => [Math.cos(vv.rot + PI / 2 + k2 * 2 * PI / 3) * vv.R, Math.sin(vv.rot + PI / 2 + k2 * 2 * PI / 3) * vv.R]);
        const g = extrude(roundShape(tri, vv.R * 0.18, 4), VD, { bevel: 0.01, bevelSegs: 2 });
        deform(g, (p) => {
          const t = Math.max(0, Math.min(1, p.z / VD + 0.5));
          const k2 = 1 - 0.55 * t;
          p.x *= k2;
          p.y *= k2;
          p.z = t * VD;
        });
        b.add(crease(g, 30), volLook, { p: [vv.x, vv.y, 0] });
        b.add(cylZ(0.012, 4e-3, 6), "metal.chrome", { p: [vv.x, vv.y, VD] });
      }
      const sets = {
        jugs: ["plastic.primary", "plastic.secondary", "plastic.accent"],
        crimps: [M(15222170, "satin"), M(2406568, "satin"), M(9067224, "satin")],
        slopers: [M(15895070, "satin"), M(2829619, "satin"), M(5686343, "satin")]
      };
      const routes = sets[kind] ?? sets.jugs;
      let k = 0;
      const phase = [0.3, 2.4, 4.4];
      const amp = [0.42, 0.5, 0.38];
      const base = [-0.6, 0.05, 0.62];
      const placed = [];
      for (let r = 0; r < 3; r++) {
        for (let j = 0; j < 9; j++) {
          const zig = (j % 2 ? 1 : -1) * 0.12;
          let x = Math.max(-1.05, Math.min(1.05, base[r] + amp[r] * Math.sin(j * 0.75 + phase[r]) + zig + (c.rnd() - 0.5) * 0.12));
          let y = 0.5 + j * 0.36 + (r - 1) * 0.11 + (c.rnd() - 0.5) * 0.14;
          for (let tries = 0; tries < 8 && placed.some(([px, py]) => Math.hypot(px - x, py - y) < 0.2); tries++) {
            x = Math.max(-1.05, Math.min(1.05, x + (tries % 2 ? -1 : 1) * 0.11 * (tries + 1)));
            if (tries >= 4) y += 0.05;
          }
          placed.push([x, y]);
          const rot = (c.rnd() - 0.5) * 0.9;
          const s = (kind === "crimps" ? 3.2 : 2.3) * (0.9 + c.rnd() * 0.3);
          let z = 0;
          for (const vv of vols) {
            const dx = x - vv.x;
            const dy = y - vv.y;
            if (Math.hypot(dx, dy) < vv.R * 0.95) {
              if (Math.hypot(dx, dy) < vv.R * 0.5) {
                x = vv.x + dx * 0.25;
                y = vv.y + dy * 0.25 - 0.06;
                z = VD;
              } else {
                x = vv.x + (dx >= 0 ? 1 : -1) * vv.R * 1.05;
              }
            }
          }
          const info = holdGeo(kind, c.seed + k * 7, z > 0 ? s * 0.6 : s, 3, false);
          const hb = b.at({ p: [x, y, z - 2e-3], r: [0, 0, rot] });
          hb.add(info.g, routes[r]);
          holdBolt(hb, info, false);
          const gy = info.ry * 0.5;
          b.mark(`hold${k}`, [x - Math.sin(rot) * gy, y + Math.cos(rot) * gy, z + info.zb]);
          k++;
        }
      }
      b.add(rbox(2.7, 0.25, 1.3, 0.05), c.m("mat"), { p: [0, 0.125, 0.04 + 0.65] });
      b.add(cbox(2.702, 0.04, 1.302, 0.01), c.m("matTrim"), { p: [0, 0.12, 0.69] });
      b.mark("ledge", [0, H + 0.05, 0.1]);
      b.mark("top", [0, H + 0.05, 0.1]);
      b.mark("standOn", [0, 0.25, 0.7]);
    }
  },
  climbingHold: {
    desc: "Single moulded resin climbing hold with a recessed bolt washer: jug (11 cm, deep incut pocket over a lip), crimp (thin flat-topped edge) or sloper (broad dome); flat back on z = 0 facing +Z, bolt it to any wall; anchor grip",
    category: "sports",
    tags: ["climbing", "hold", "boulder", "jug", "crimp", "sloper"],
    variants: ["jugs", "crimps", "slopers"],
    slots: { resin: "plastic.secondary" },
    anchors: ["grip"],
    heroScale: 1.3,
    gallery: { crimps: { variant: "crimps", color: "plastic.primary" }, slopers: { variant: "slopers", color: "plastic.accent" } },
    build(c) {
      const dimple = c.variant !== "crimps";
      const info = holdGeo(c.variant, c.seed, 1, 7, dimple);
      const hb = c.b.at({ p: [0, info.h, 0] });
      hb.add(info.g, c.m("resin"));
      holdBolt(hb, info, dimple);
      c.b.mark("grip", [0, info.h + info.ry * 0.5, info.zb]);
    }
  },
  // ============================================================ P1: fencing
  fencingFoil: {
    desc: "Fencing foil, 1.1 m: shallow 10 cm chrome bell guard with a dark open cup towards the hand, leather French grip, big chrome pommel with a coloured ring, square blade tapering 8 to 4 mm (hero-thickened), glowing button tip; stands upright, grip, tip",
    category: "sports",
    tags: ["fencing", "foil", "sword", "epee", "sabre", "duel"],
    slots: { metal: "metal.chrome", blade: "metal.steel", grip: "leather", accent: "plastic.accent", inner: "metal.dark" },
    anchors: ["grip", "tip"],
    tool: { shape: "stick", forward: [0, 1, 0] },
    heroScale: 1.35,
    build(c) {
      const b = c.b;
      b.add(lathe([[0, 0], [0.017, 1e-3], [0.026, 0.01], [0.027, 0.022], [0.02, 0.036], [0.011, 0.043], [0, 0.044]], 18, 40), c.m("metal"));
      b.add(lathe([[0.0272, 0.013], [0.0285, 0.0145], [0.0285, 0.0195], [0.0272, 0.021]], 18, 40), c.m("accent"));
      b.add(
        sweep([[0, 0.04, 0], [0, 0.1, 4e-3], [0, 0.155, 3e-3], [0, 0.205, 0]], (t) => [0.0125 + 25e-4 * Math.sin(PI * t), 0.0145 + 2e-3 * Math.sin(PI * t)], {
          seg: 12,
          radial: 12,
          up: [1, 0, 0]
        }),
        c.m("grip")
      );
      const outer = [];
      const inner = [];
      const R = 0.05;
      const yRim = 0.188;
      const yTop = 0.222;
      for (let i = 0; i <= 10; i++) {
        const t = i / 10;
        const r = R * Math.sin(t * PI / 2);
        const y = yRim + (yTop - yRim) * Math.cos(t * PI / 2);
        outer.unshift([Math.max(6e-3, r), y]);
        inner.push([Math.max(6e-3, r * 0.95), y - 3e-3]);
      }
      b.add(lathe(outer, 36, 50), c.m("metal"));
      b.add(lathe(inner, 36, 50), c.m("inner"));
      b.add(torus(R, 28e-4, 6, 40).rotateX(PI / 2), c.m("metal"), { p: [0, yRim, 0] });
      b.add(cyl(0.013, 0.02, 14), c.m("metal"), { p: [0, 0.2, 0] });
      b.add(rbox(0.012, 0.014, 0.018, 4e-3), c.m("accent"), { p: [0.03, 0.205, 0] });
      b.add(crease(rod([0, 0.215, 0], [0, 1.09, 0], 57e-4 * Math.SQRT2, 29e-4 * Math.SQRT2, 4), 30), c.m("blade"));
      b.add(crease(rod([0, 0.2, 0], [0, 0.245, 0], 72e-4 * Math.SQRT2, 62e-4 * Math.SQRT2, 4), 30), c.m("blade"));
      b.add(cyl(52e-4, 0.012, 10), "metal.dark", { p: [0, 1.088, 0] });
      b.add(lathe([[0, 0], [75e-4, 0], [85e-4, 6e-3], [6e-3, 0.013], [0, 0.014]], 14, 40), "glow.interact", { p: [0, 1.1, 0] });
      b.mark("grip", [0, 0.11, 0], gripRot([0, 1, 0], [0, 0, 1]));
      b.mark("tip", [0, 1.114, 0], aim([0, 1, 0], [0, 0, 1]));
    }
  },
  fencingDummy: {
    desc: "Fencing target dummy, 1.8 m: weighted base, steel post, full white padded torso to the hips with shoulder stubs and grey trim, metallic lame vest, grilled mesh mask and five big dark-framed wrap-around target pads with glowing edges (dim blue-grey idle, green = to hit, red = hit), clamp ring on the post and a bevelled base with a rubber bumper; anchors pad0..4 (+Z out), head, top; states target and hit",
    category: "sports",
    tags: ["fencing", "dummy", "target", "training", "mannequin"],
    slots: { base: "plastic.dark", metal: "metal.steel", jacket: "paint.white", trim: "plastic.grey", lame: "metal.brushed", mask: "ink", grille: "metal.chrome", padRim: "plastic.dark" },
    anchors: ["pad0", "pad1", "pad2", "pad3", "pad4", "head", "top"],
    heroScale: 1,
    states: {
      target: {
        desc: "index of the lit (to-hit, green) pad 0..4, -1 = all idle (dim blue-grey)",
        default: 0,
        range: [-1, 4],
        apply: (obj, v) => {
          obj.userData.fdTarget = Math.round(Number(v));
          dummyPads(obj);
        }
      },
      hit: {
        desc: "the target pad was hit: it turns red",
        default: false,
        apply: (obj, v) => {
          obj.userData.fdHit = !!v;
          dummyPads(obj);
        }
      }
    },
    gallery: { idle: { state: { target: -1 } }, hit: { state: { target: 2, hit: true } } },
    build(c) {
      const b = c.b;
      b.add(lathe([[0, 0.012], [0.25, 0.012], [0.262, 0.03], [0.258, 0.055], [0.235, 0.075], [0.2, 0.09], [0.09, 0.11], [0.05, 0.115], [0, 0.115]], 32, 35), c.m("base"));
      b.add(torus(0.262, 0.03, 10, 40).rotateX(PI / 2), "rubber.black", { p: [0, 0.032, 0] });
      b.add(lathe([[0.04, 0.11], [0.05, 0.11], [0.05, 0.16], [0.04, 0.165]], 18, 40), c.m("metal"));
      b.add(cyl(0.028, 0.6, 14), c.m("metal"), { p: [0, 0.16, 0] });
      b.add(cyl(0.05, 0.035, 16), "rubber.black", { p: [0, 0.725, 0] });
      b.add(torus(0.052, 9e-3, 8, 20).rotateX(PI / 2), c.m("metal"), { p: [0, 0.742, 0] });
      b.add(rbox(0.03, 0.025, 0.025, 5e-3), c.m("metal"), { p: [0.062, 0.742, 0] });
      b.add(cylX(5e-3, 0.03, 8), "metal.chrome", { p: [0.06, 0.742, 0] });
      const prof = [
        [0, 0.76],
        [0.1, 0.765],
        [0.148, 0.79],
        [0.158, 0.86],
        [0.148, 0.98],
        [0.16, 1.1],
        [0.185, 1.23],
        [0.2, 1.34],
        [0.208, 1.41],
        [0.19, 1.465],
        [0.12, 1.505],
        [0.06, 1.52],
        [0, 1.52]
      ];
      const ZS = 0.7;
      b.add(lathe(prof, 32, 40), c.m("jacket"), { s: [1, 1, ZS] });
      const rAt = (y) => {
        for (let i = 1; i < prof.length; i++)
          if (y <= prof[i][1]) {
            const t = (y - prof[i - 1][1]) / (prof[i][1] - prof[i - 1][1]);
            return prof[i - 1][0] + (prof[i][0] - prof[i - 1][0]) * t;
          }
        return 0;
      };
      const patch = (y0, y1, th, half, off, seg = 10, bulge = 0) => {
        const ys = [];
        for (let i = 0; i <= 6; i++) ys.push(y0 + (y1 - y0) * i / 6);
        const sink = 4e-3;
        const pts = [[rAt(y0) - sink, y0], ...ys.map((y, i) => [rAt(y) + off + bulge * Math.sin(PI * i / 6), y]), [rAt(y1) - sink, y1]];
        const skin = lathe(pts, seg, 40, th - half, 2 * half);
        const wall = (phi, dir) => {
          const sn = Math.sin(phi);
          const cs = Math.cos(phi);
          const v = [];
          for (let i = 0; i < 6; i++) {
            const q = [i, i + 1].flatMap((k) => [rAt(ys[k]) - sink, rAt(ys[k]) + off + bulge * Math.sin(PI * k / 6)].map((r) => [r * sn, ys[k], r * cs]));
            const [A, B, D, C] = q;
            const tri = dir > 0 ? [A, C, B, A, D, C] : [A, B, C, A, C, D];
            for (const t of tri) v.push(...t);
          }
          const g = new BufferGeometry();
          g.setAttribute("position", new BufferAttribute(new Float32Array(v), 3));
          g.computeVertexNormals();
          return g;
        };
        return merge([skin, wall(th - half, -1), wall(th + half, 1)], false);
      };
      b.add(patch(0.78, 0.83, 0, PI, 3e-3, 32), c.m("trim"), { s: [1, 1, ZS] });
      for (const th of [PI / 2, -PI / 2]) b.add(patch(0.84, 1.44, th, 0.06, 3e-3, 2), c.m("trim"), { s: [1, 1, ZS] });
      b.add(patch(0.9, 1.43, 0, 1.25, 4e-3, 40), c.m("lame"), { s: [1, 1, ZS] });
      for (const s of [-1, 1]) {
        b.add(ellipsoid(0.078, 0.07, 0.07, 18, 12), c.m("jacket"), { p: [s * 0.18, 1.4, 0], s: [1, 1, ZS * 1.25] });
        const sh = [s * 0.215, 1.39, 0];
        const el = [s * 0.262, 1.12, 0.02];
        const wr = [s * 0.235, 1, 0.24];
        b.add(sweep([sh, lerp3(sh, el, 0.5), el], (t) => 0.056 - 0.01 * t, { seg: 10, radial: 14, caps: "round" }), c.m("jacket"));
        b.add(sweep([el, lerp3(el, wr, 0.5), wr], (t) => 0.047 - 8e-3 * t, { seg: 10, radial: 14, caps: "round" }), c.m("jacket"));
        b.add(sphere(0.05, 14, 10).scale(0.9, 0.95, 1.1), c.m("jacket"), { p: el });
        const dir = [wr[0] - el[0], wr[1] - el[1], wr[2] - el[2]];
        const L = Math.hypot(...dir);
        const cuff = lerp3(el, wr, 1 - 0.03 / L);
        b.add(torus(0.041, 9e-3, 6, 18), c.m("trim"), { p: cuff, r: aim([dir[0] / L, dir[1] / L, dir[2] / L], [0, 1, 0]) });
        b.add(ellipsoid(0.048, 0.04, 0.06, 14, 10), c.m("trim"), { p: lerp3(el, wr, 1 + 0.045 / L) });
      }
      b.add(lathe([[0.075, 1.495], [0.062, 1.52], [0.056, 1.55], [0.058, 1.585], [0, 1.59]], 20, 50), c.m("jacket"));
      b.add(ellipsoid(0.115, 0.04, 0.1, 20, 8), c.m("jacket"), { p: [0, 1.545, 0.04] });
      const mc = [0, 1.68, 5e-3];
      const [mx, my, mz] = [0.105, 0.135, 0.115];
      b.add(ellipsoid(mx, my, mz, 20, 14), c.m("mask"), { p: mc });
      const onMask = (lat, lon) => [mc[0] + 1.03 * mx * Math.cos(lat) * Math.sin(lon), mc[1] + 1.03 * my * Math.sin(lat), mc[2] + 1.03 * mz * Math.cos(lat) * Math.cos(lon)];
      for (let i = 0; i < 7; i++) {
        const lat = -0.95 + i * 1.9 / 6;
        const pts = [];
        for (let k = 0; k <= 8; k++) pts.push(onMask(lat, -1.15 + k * 2.3 / 8));
        b.add(sweep(pts, 18e-4, { seg: 12, radial: 4 }), c.m("grille"));
      }
      for (let i = 0; i < 9; i++) {
        const lon = -1.15 + i * 2.3 / 8;
        const pts = [];
        for (let k = 0; k <= 6; k++) pts.push(onMask(-0.95 + k * 1.9 / 6, lon));
        b.add(sweep(pts, 18e-4, { seg: 10, radial: 4 }), c.m("grille"));
      }
      b.add(torus(0.1, 0.012, 8, 28).scale(1, 1.25, 1), c.m("trim"), { p: [0, 1.68, -0.035] });
      b.add(ellipsoid(0.095, 0.12, 0.08, 16, 10), c.m("jacket"), { p: [0, 1.68, -0.05] });
      const spots = [[0, 1.3], [-1, 1.31], [1, 1.31], [0, 1.03], [1.32, 1]];
      spots.forEach(([th, y], i) => {
        const hw = 0.08;
        const ha = 0.4;
        b.add(patch(y - hw - 9e-3, y + hw + 9e-3, th, ha + 0.045, 5e-3, 14), c.m("padRim"), { s: [1, 1, ZS] });
        b.part(`padEdge${i}`).add(patch(y - hw - 4e-3, y + hw + 4e-3, th, ha + 0.02, 7e-3, 14), "glow.interact", { s: [1, 1, ZS] });
        b.part(`padLight${i}`).add(patch(y - hw, y + hw, th, ha, 8e-3, 14, 0.012), M(5662074, "satin"), { s: [1, 1, ZS] });
        b.add(patch(y - 3e-3, y + 3e-3, th, ha - 0.03, 0.0195, 14), c.m("padRim"), { s: [1, 1, ZS] });
        const r = rAt(y) + 0.02;
        const pos = [r * Math.sin(th), y, r * ZS * Math.cos(th)];
        b.mark(`pad${i}`, pos, aim([Math.sin(th) / r, 0, Math.cos(th) / (ZS * r)]));
      });
      const flash = b.part("hitFlash");
      flash.add(ext(starShape(0.1, 0.04, 8), 4e-3, 1e-3, 1, 1, 0), "glow.warm", { p: [0, 0, 0.03] });
      flash.add(ext(starShape(0.05, 0.022, 8), 4e-3, 1e-3, 1, 1, 0), "glow.hot", { p: [0, 0, 0.034], r: [0, 0, PI / 8] });
      flash.p.g.visible = false;
      b.mark("head", [0, 1.68, 0.12]);
      b.mark("top", [0, 1.815, 0]);
    }
  },
  // ============================================================ P2: gym
  dumbbell: {
    desc: "Hex dumbbell, 10 kg, 30 cm: rubber hex heads with coloured hex end caps on both outer faces and a 10 KG mark on the faces, chrome collars and a long knurled chrome handle; lies on a flat, anchor grip",
    category: "sports",
    tags: ["dumbbell", "weight", "gym", "fitness", "lift"],
    slots: { head: "rubber.black", metal: "metal.chrome", plate: "paint.primary", knurl: "metal.dark" },
    anchors: ["grip"],
    tool: { shape: "compact", forward: [0, 1, 0] },
    heroScale: 1.2,
    build(c) {
      const b = c.b;
      const r = 0.07;
      const y = r * Math.cos(PI / 6);
      const hl = 0.068;
      const gi = 0.062;
      for (const s of [-1, 1]) {
        const x0 = s > 0 ? gi + 0.014 : -gi - 0.014 - hl;
        b.add(crease(cylX(r, hl, 6), 30), c.m("head"), { p: [x0, y, 0] });
        const xo = s > 0 ? x0 + hl : x0 - 4e-3;
        b.add(crease(cylX(r * 0.74, 4e-3, 6), 30), c.m("plate"), { p: [xo, y, 0] });
        b.add(cylX(0.016, 3e-3, 16), c.m("metal"), { p: [s > 0 ? xo + 4e-3 : xo - 3e-3, y, 0] });
        b.add(lathe([[0, 0], [0.024, 0], [0.026, 3e-3], [0.026, 0.011], [0.024, 0.014], [0, 0.014]], 18, 40).rotateZ(-PI / 2), c.m("metal"), { p: [s > 0 ? gi : -gi - 0.014, y, 0] });
        const ap = r * Math.cos(PI / 6) + 6e-4;
        for (const th of [PI / 2, PI / 6]) {
          labelPlate(b.at({ p: [x0 + hl / 2, y + ap * Math.sin(th), ap * Math.cos(th)], r: [-th, 0, 0] }), { w: 0.054, h: 0.03, text: "10 KG", bg: c.slot("head"), fg: "#cfcfcf", plate: false });
        }
      }
      b.add(cylX(0.0165, 2 * gi, 16), c.m("metal"), { p: [-gi, y, 0] });
      for (let i = 0; i < 6; i++) b.add(cylX(0.0171, 0.011, 16), c.m("knurl"), { p: [-0.0505 + i * 0.018, y, 0] });
      b.mark("grip", [0, y, 0], gripRot([1, 0, 0], [0, 1, 0]));
    }
  },
  kettlebell: {
    desc: "Cast-iron kettlebell, 16 kg, 30 cm: round ball body with a flat cast base, wide handle with horns rising from the shoulders and a painted weight band following the curve; anchor grip",
    category: "sports",
    tags: ["kettlebell", "weight", "gym", "fitness", "swing"],
    slots: { iron: "metal.iron", band: "paint.primary" },
    anchors: ["grip", "top"],
    tool: { shape: "compact", forward: [0, 1, 0] },
    heroScale: 1.2,
    build(c) {
      const b = c.b;
      const R = 0.106;
      const cy = 0.106 - 0.012;
      const ball = (a, off = 0) => [(R + off) * Math.cos(a), cy + (R + off) * Math.sin(a)];
      const a0 = -Math.asin((cy - 4e-3) / R);
      const prof = [[0, 0], [R * Math.cos(a0) - 8e-3, 0], [R * Math.cos(a0) - 2e-3, 2e-3]];
      for (let i = 0; i <= 16; i++) {
        const a = a0 + (PI / 2 - a0) * i / 16;
        const p = ball(a);
        if (i === 16) prof.push([0, p[1] - 4e-3]);
        else prof.push([p[0], i > 13 ? p[1] - 4e-3 * ((i - 13) / 3) : p[1]]);
      }
      b.add(lathe(prof, 32, 50), c.m("iron"));
      const band = [];
      const bA = -0.12;
      const bB = 0.22;
      band.push(ball(bA, -2e-3));
      for (let i = 0; i <= 6; i++) band.push(ball(bA + (bB - bA) * i / 6, 12e-4));
      band.push(ball(bB, -2e-3));
      b.add(lathe(band, 32, 50), c.m("band"));
      b.add(
        sweep(
          [
            [-0.074, 0.155, 0],
            [-0.088, 0.215, 0],
            [-0.072, 0.262, 0],
            [-0.035, 0.276, 0],
            [0, 0.278, 0],
            [0.035, 0.276, 0],
            [0.072, 0.262, 0],
            [0.088, 0.215, 0],
            [0.074, 0.155, 0]
          ],
          0.0175,
          { seg: 24, radial: 12 }
        ),
        c.m("iron")
      );
      b.mark("grip", [0, 0.278, 0], gripRot([1, 0, 0], [0, 0, 1]));
      b.mark("top", [0, 0.296, 0]);
    }
  },
  exerciseMat: {
    desc: "Yoga / exercise mat, 1.83 x 0.61 m, 7 mm: bevelled ribbed mat with a lighter underside, contrasting edge stripes, a stripe band and a big printed star logo, far end still rolled with a spiral end and two wide straps; anchors standOn, top",
    category: "sports",
    tags: ["yoga", "mat", "exercise", "gym", "fitness", "stretch"],
    slots: { mat: "rubber.accent", under: "plastic.white", stripe: "paint.white", strap: "fabric.dark", logo: "paint.dark" },
    anchors: ["standOn", "top"],
    build(c) {
      const b = c.b;
      const t = 7e-3;
      const tu = 25e-4;
      const L = 1.55;
      const z0 = 0.915 - L;
      const W = 0.61;
      b.add(rbox(W, tu, L, 12e-4), c.m("under"), { p: [0, tu / 2, z0 + L / 2] });
      const top = rboxN(W, t - tu, L, 32e-4, 6, 1, 72);
      tint(top, (x, y, z) => {
        const side = Math.abs(x) > W / 2 - 15e-4 || Math.abs(z) > L / 2 - 15e-4;
        if (side) return y > 0 ? 1 : 0.72;
        const rib = Math.round((z + L / 2 - 32e-4) / ((L - 64e-4) / 72)) % 2 ? 0.84 : 1;
        const rim = Math.min(Math.abs(Math.abs(x) - W / 2), Math.abs(Math.abs(z) - L / 2)) < 0.01 ? 1.1 : 1;
        return rib * rim;
      });
      b.add(top, c.m("mat"), { p: [0, tu + (t - tu) / 2, z0 + L / 2] });
      for (const s of [-1, 1]) b.add(cbox(0.014, 12e-4, L - 0.08, 5e-4), c.m("stripe"), { p: [s * (W / 2 - 0.03), t + 5e-4, z0 + L / 2 + 0.01] });
      b.add(cbox(W - 0.08, 12e-4, 0.05, 5e-4), c.m("stripe"), { p: [0, t + 5e-4, 0.83] });
      b.add(cbox(W - 0.08, 12e-4, 0.012, 5e-4), c.m("logo"), { p: [0, t + 5e-4, 0.785] });
      b.add(disc(0.085, 32), c.m("logo"), { p: [0, t + 12e-4, 0.62] });
      b.add(disc(0.06, 28), c.m("stripe"), { p: [0, t + 18e-4, 0.62] });
      b.add(ext(starShape(0.05, 0.022, 5), 6e-4, 0, 1, 1, 0).rotateX(-PI / 2), c.m("mat"), { p: [0, t + 24e-4, 0.62] });
      const R = 0.058;
      const rz = z0 - R + 0.012;
      b.add(cylX(R, W, 28), c.m("mat"), { p: [-W / 2, R, rz] });
      for (const s of [-1, 1]) {
        b.add(cylZ(R - 1e-3, 15e-4, 28).rotateY(PI / 2), c.m("under"), { p: [s > 0 ? W / 2 : -W / 2 - 15e-4, R, rz] });
        const N = 160;
        const turns = 4.6;
        const hw = 22e-4;
        const hgt = 16e-4;
        const v = [];
        const P = (k, d, x) => {
          const a = k / N * turns * 2 * PI;
          const rr = 8e-3 + (R - 0.012) * (k / N) + d;
          return [x, Math.sin(a) * rr, Math.cos(a) * rr];
        };
        const quad = (A, B, C, D, want) => {
          const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
          const w = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
          const nn = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
          if (nn[0] * want[0] + nn[1] * want[1] + nn[2] * want[2] >= 0) v.push(...A, ...B, ...C, ...A, ...C, ...D);
          else v.push(...A, ...C, ...B, ...A, ...D, ...C);
        };
        for (let k = 0; k < N; k++) {
          const m = P(k + 0.5, 0, 0);
          const out = [0, m[1], m[2]];
          quad(P(k, -hw, hgt), P(k, hw, hgt), P(k + 1, hw, hgt), P(k + 1, -hw, hgt), [1, 0, 0]);
          quad(P(k, hw, 0), P(k + 1, hw, 0), P(k + 1, hw, hgt), P(k, hw, hgt), out);
          quad(P(k, -hw, 0), P(k, -hw, hgt), P(k + 1, -hw, hgt), P(k + 1, -hw, 0), [0, -out[1], -out[2]]);
        }
        const rib = new BufferGeometry();
        rib.setAttribute("position", new BufferAttribute(new Float32Array(v), 3));
        rib.computeVertexNormals();
        if (s < 0) rib.rotateY(PI);
        b.add(rib, c.m("mat"), { p: [s * (W / 2 + 15e-4), R, rz] });
      }
      for (const x of [-0.18, 0.18]) {
        b.add(lathe([[R + 5e-4, -0.014], [R + 4e-3, -0.0125], [R + 4e-3, 0.0125], [R + 5e-4, 0.014]], 28, 40).rotateZ(PI / 2), c.m("strap"), { p: [x, R, rz] });
        b.add(rbox(0.032, 6e-3, 0.022, 2e-3), "metal.dark", { p: [x, 2 * R + 5e-3, rz] });
      }
      b.mark("standOn", [0, t, 0.1]);
      b.mark("top", [0, t, 0.1]);
    }
  },
  // ============================================================ P1: carnival games
  highStriker: {
    desc: 'High striker ("test your strength"), 3.5 m: timber base with a 40 cm rubber strike pad and red target ring, 0.8 m wide framed tower with a colour-ramped scale (big tier labels, lamps light cumulatively up to the reached tier), twin rails and a glowing sliding puck, 25 cm gold bell that flashes when rung, and a bulb-lit crown sign with a neon outline; anchors pad, track (+Y up the rails), bell; states height (puck 0..1) and ring',
    category: "game",
    tags: ["high striker", "strength", "carnival", "fair", "bell", "mallet", "midway"],
    slots: { base: "wood.dark", board: "paint.white", trim: "paint.primary", rail: "metal.steel", puck: "glow.hot", bell: "metal.gold", pad: "rubber.black", ring: "paint.primary", sign: "paint.secondary", bulb: "glow.warm" },
    anchors: ["pad", "track", "bell"],
    states: {
      height: {
        desc: "puck height along the rails 0..1 (1 = hits the bell); scale lamps light up to the reached tier",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const h = Math.min(1, Math.max(0, Number(v)));
          const p = obj.getObjectByName("puck");
          if (p) p.position.y = HS.y0 + h * (HS.y1 - HS.y0);
          const tier = h <= 0.02 ? -1 : Math.min(5, Math.floor(h * 6 - 1e-6));
          for (let i = 0; i < 6; i++) setLook(obj, `tierLamp${i}`, i <= tier ? "glow.hot" : HS_LAMP_OFF);
        }
      },
      ring: {
        desc: "bell rung: bell flash burst, crown bulbs and neon outline lit (true) or dark",
        default: false,
        apply: (obj, v) => {
          setLook(obj, "bulbs", v ? "glow.warm" : "plastic.dark");
          setLook(obj, "neon", v ? "glow.hot" : "plastic.dark");
          show(obj, "flash", !!v);
        }
      }
    },
    gallery: { mid: { state: { height: 0.55 } }, rung: { state: { height: 1, ring: true } } },
    build(c) {
      const b = c.b;
      b.add(rbox(1, 0.16, 0.9, 0.02), c.m("base"), { p: [0, 0.08, 0] });
      for (const z of [-0.3, 0, 0.3]) b.add(cbox(1.004, 0.012, 0.012, 4e-3), "wood.mid", { p: [0, 0.14, z] });
      b.add(rbox(0.44, 0.02, 0.44, 8e-3), c.m("trim"), { p: [0, 0.17, 0.2] });
      b.add(rbox(0.4, 0.06, 0.4, 0.02), c.m("pad"), { p: [0, 0.21, 0.2] });
      b.add(torus(0.12, 0.018, 6, 32).rotateX(PI / 2).scale(1, 0.4, 1), c.m("ring"), { p: [0, 0.24, 0.2] });
      b.add(disc(0.04, 20), c.m("ring"), { p: [0, 0.2405, 0.2] });
      b.mark("pad", [0, 0.24, 0.2]);
      const tz = -0.3;
      const tt = 0.07;
      const tw = 0.8;
      const y0 = 0.16;
      const y1 = 2.85;
      const fz = tz + tt / 2;
      const bkz = tz - tt / 2;
      const TX = HS.x;
      b.add(rbox(tw, y1 - y0, tt, 0.012), c.m("board"), { p: [0, (y0 + y1) / 2, tz] });
      for (const s of [-1, 1]) b.add(rbox(0.04, y1 - y0, tt + 0.016, 0.01), c.m("trim"), { p: [s * (tw / 2 + 0.016), (y0 + y1) / 2, tz] });
      b.add(rbox(tw - 0.06, y1 - y0 - 0.1, 6e-3, 2e-3), c.m("sign"), { p: [0, (y0 + y1) / 2, bkz - 3e-3] });
      for (let i = 0; i < 7; i++) b.add(cbox(tw - 0.08, 0.06, 4e-3, 15e-4), c.m("board"), { p: [0, 0.45 + i * 0.36, bkz - 7e-3] });
      for (const yy of [y0 + 0.03, y1 - 0.03]) b.add(rbox(tw, 0.06, 0.012, 4e-3), c.m("trim"), { p: [0, yy, bkz - 6e-3] });
      for (const s of [-1, 1]) b.add(rod([s * 0.42, 0.16, -0.44], [s * 0.2, 1.4, bkz - 0.01], 0.022, 0.022, 8), c.m("rail"));
      const ramp = [5031018, 10212170, 16109642, 16097338, 15755834, 14825791];
      const tiers = ["WEAK", "MEH", "OKAY", "GOOD", "STRONG", "HERO"];
      const ys = 0.4;
      const bh = (HS.y1 - 0.05 - ys) / 6;
      for (let i = 0; i < 6; i++) {
        const cy = ys + bh * (i + 0.5);
        b.add(rbox(tw - 0.04, bh - 0.03, 4e-3, 18e-4), M(ramp[i], "satin"), { p: [0, cy, fz + 2e-3] });
        labelPlate(b.at({ p: [0.2, cy, fz + 7e-3] }), { w: 0.38, h: 0.19, text: tiers[i], bg: "paint.white", fg: "ink", plate: "paint.dark", t: 4e-3 });
        b.add(cyl(0.06, 0.012, 18).rotateX(PI / 2), "metal.chrome", { p: [-0.31, cy, fz + 4e-3] });
        b.part(`tierLamp${i}`).add(sphere(0.05, 16, 10).scale(1, 1, 0.55), HS_LAMP_OFF, { p: [-0.31, cy, fz + 0.016] });
      }
      const rz = fz + 0.065;
      const rx = 0.035;
      for (const s of [-1, 1]) b.add(rod([TX + s * rx, 0.3, rz], [TX + s * rx, HS.y1 + 0.1, rz], 0.0105, 0.0105, 10), c.m("rail"));
      for (let y = 0.33; y < HS.y1 + 0.1; y += 0.3) {
        b.add(rbox(0.1, 0.022, 8e-3, 3e-3), "metal.dark", { p: [TX, y, fz + 4e-3] });
        for (const s of [-1, 1]) b.add(rbox(0.016, 0.022, rz - fz + 8e-3, 4e-3), "metal.dark", { p: [TX + s * rx, y, (fz + rz) / 2] });
      }
      b.mark("track", [TX, HS.y0, rz]);
      const pk = b.part("puck", { p: [TX, HS.y0, rz] });
      pk.add(rbox(0.22, 0.16, 0.09, 0.024), c.m("puck"), { p: [0, 0, 0.01] });
      pk.add(cbox(0.222, 0.026, 0.092, 4e-3), "paint.dark", { p: [0, 0, 0.01] });
      for (const s of [-1, 1]) pk.add(cyl(0.012, 0.12, 10), "metal.chrome", { p: [s * rx, -0.06, 0] });
      const bellY = HS.y1 + 0.08;
      b.add(rbox(0.07, 0.05, fz - rz + 0.02, 8e-3), "metal.dark", { p: [TX, bellY + 0.23, (fz + rz) / 2] });
      vessel(b.at({ p: [TX, bellY, rz + 0.01] }), { profile: "bell", h: 0.22, r: 0.125, look: c.m("bell"), anchors: false });
      b.add(sphere(0.025, 12, 8), c.m("bell"), { p: [TX, bellY + 0.225, rz + 0.01] });
      b.mark("bell", [TX, bellY, rz + 0.01]);
      const flash = b.part("flash", { p: [TX, bellY + 0.08, fz + 0.012] });
      flash.add(ext(starShape(0.3, 0.16, 12), 4e-3, 0, 1, 1, 0), "glow.warm");
      flash.add(ext(starShape(0.22, 0.12, 12), 4e-3, 0, 1, 1, 0), "glow.hot", { p: [0, 0, 5e-3], r: [0, 0, PI / 12] });
      const R = 0.62;
      const crownPts = [
        [-R, 0],
        [R, 0],
        [R, 0.12],
        [R * 0.6, 0.44],
        [0, 0.58],
        [-R * 0.6, 0.44],
        [-R, 0.12]
      ];
      const crown = roundShape(crownPts, [0.02, 0.02, 0.1, 0.25, 0.3, 0.25, 0.1], 6);
      const cyb = y1 + 0.08;
      b.add(extrude(crown, 0.06, { bevel: 8e-3 }), c.m("sign"), { p: [0, cyb, tz] });
      labelPlate(b.at({ p: [0, cyb + 0.135, tz + 0.042] }), { w: 1, h: 0.19, text: "STRENGTH", bg: "paint.white", fg: "ink", plate: c.m("trim"), t: 6e-3 });
      labelPlate(b.at({ p: [0, cyb + 0.33, tz + 0.042] }), { w: 0.56, h: 0.14, text: "TEST YOUR", bg: "paint.white", fg: "ink", plate: c.m("trim"), t: 6e-3 });
      const neon = [[-R + 0.02, 0.02, 0], [-R + 0.02, 0.12, 0], [-R * 0.6, 0.43, 0], [0, 0.56, 0], [R * 0.6, 0.43, 0], [R - 0.02, 0.12, 0], [R - 0.02, 0.02, 0]].map(([x, y]) => [x, cyb + y, tz + 0.04]);
      b.part("neon").add(sweep(neon, 0.01, { seg: 40, radial: 6 }), "plastic.dark");
      const bulbs = b.part("bulbs");
      const outline = [[-R + 0.06, 0.05], [-R + 0.06, 0.2], [-R * 0.62, 0.36], [-0.27, 0.47], [0.27, 0.47], [R * 0.62, 0.36], [R - 0.06, 0.2], [R - 0.06, 0.05]];
      for (const [x, y] of outline) bulbs.add(sphere(0.028, 10, 6), c.m("bulb"), { p: [x, cyb + y, tz + 0.045] });
      b.add(rbox(tw + 0.12, 0.1, tt + 0.03, 0.012), c.m("trim"), { p: [0, y1 + 0.03, tz] });
    }
  },
  carnivalMallet: {
    desc: "Carnival / high-striker mallet, 1.1 m: comically oversized 30 x 21 cm maul head (waisted cylinder with flared striking ends) with red-and-white target faces on both ends, steel end hoops and a painted centre band, 3.5 cm ash handle with a taped grip over the bottom 25 cm; two-handed (grip, grip2), strike",
    category: "game",
    tags: ["mallet", "hammer", "high striker", "carnival", "whack"],
    slots: { handle: "wood.light", head: "wood.mid", band: "metal.dark", grip: "paint.primary", face: "paint.primary", face2: "paint.white" },
    anchors: ["grip", "grip2", "strike"],
    tool: { shape: "stick", forward: [0, 1, 0], twoHanded: "grip2" },
    heroScale: 1,
    build(c) {
      const b = c.b;
      const hr = 0.0175;
      const hy = 0.95;
      const HR = 0.1;
      b.add(lathe([[0, 0], [0.022, 2e-3], [0.025, 0.012], [0.021, 0.026], [hr, 0.04], [hr * 1.06, 0.5], [hr, hy - HR + 0.01], [0, hy - HR + 0.01]], 16, 40), c.m("handle"));
      const gp = [[hr - 1e-3, 0.03], [hr + 22e-4, 0.03]];
      for (let i = 0; i < 10; i++) {
        const y0 = 0.035 + i * 0.0234;
        gp.push([hr + 18e-4, y0], [hr + 32e-4, y0 + 3e-3], [hr + 18e-4, y0 + 7e-3]);
      }
      gp.push([hr + 22e-4, 0.27], [hr - 1e-3, 0.27]);
      b.add(lathe(gp, 16, 40), c.m("grip"));
      b.mark("grip", [0, 0.14, 0], gripRot([0, 1, 0], [0, 0, 1]));
      b.mark("grip2", [0, 0.55, 0], gripRot([0, 1, 0], [0, 0, 1]));
      const L = 0.15;
      b.add(lathe([[0, -L], [HR * 0.9, -L], [HR * 1.04, -L + 6e-3], [HR * 1.04, -L + 0.026], [HR * 0.97, -L + 0.05], [HR * 0.95, 0], [HR * 0.97, L - 0.05], [HR * 1.04, L - 0.026], [HR * 1.04, L - 6e-3], [HR * 0.9, L], [0, L]], 32, 40).rotateX(PI / 2), c.m("head"), { p: [0, hy, 0] });
      for (const z of [-L + 0.016, L - 0.016]) b.add(lathe([[HR * 1.03, -0.011], [HR * 1.055, -0.01], [HR * 1.055, 0.01], [HR * 1.03, 0.011]], 32, 40).rotateX(PI / 2), c.m("band"), { p: [0, hy, z] });
      b.add(lathe([[HR * 0.945, -0.035], [HR * 0.962, -0.034], [HR * 0.962, 0.034], [HR * 0.945, 0.035]], 32, 40).rotateX(PI / 2), c.m("face"), { p: [0, hy, 0] });
      for (const z of [-0.04, 0.04]) b.add(lathe([[HR * 0.945, -4e-3], [HR * 0.962, -35e-4], [HR * 0.962, 35e-4], [HR * 0.945, 4e-3]], 32, 40).rotateX(PI / 2), c.m("face2"), { p: [0, hy, z] });
      for (const s of [-1, 1]) {
        const z = s * (L + 6e-4);
        const rot = [s * PI / 2, 0, 0];
        b.add(disc(HR * 0.88, 32), c.m("face"), { p: [0, hy, z], r: rot });
        b.add(disc(HR * 0.6, 28), c.m("face2"), { p: [0, hy, z + s * 6e-4], r: rot });
        b.add(disc(HR * 0.34, 24), c.m("face"), { p: [0, hy, z + s * 12e-4], r: rot });
      }
      b.add(cyl(hr * 1.6, 0.03, 12), c.m("band"), { p: [0, hy - HR - 0.012, 0] });
      b.mark("strike", [0, hy, L + 2e-3]);
    }
  },
  tossRing: {
    desc: "Ring-toss ring, 15 cm: chunky plastic hoop with white tape wraps, lying flat; red, yellow or blue; anchor grip",
    category: "game",
    tags: ["ring", "toss", "hoop", "carnival", "quoit"],
    variants: ["red", "yellow", "blue"],
    slots: { ring: "plastic.primary", tape: "paint.white" },
    anchors: ["grip"],
    tool: { shape: "compact", forward: [0, 0, 1] },
    heroScale: 1.5,
    gallery: { yellow: { variant: "yellow" }, blue: { variant: "blue" } },
    build(c) {
      const R = 0.072;
      const r = 8e-3;
      const look = c.m("ring", c.variant === "yellow" ? "plastic.accent" : c.variant === "blue" ? "plastic.secondary" : "plastic.primary");
      c.b.add(torus(R, r, 10, 40).rotateX(PI / 2), look, { p: [0, r, 0] });
      for (let i = 0; i < 4; i++) c.b.add(torus(R, r * 1.12, 10, 3, 0.14).rotateZ(i * PI / 2 + 0.4).rotateX(PI / 2), c.m("tape"), { p: [0, r, 0] });
      c.b.mark("grip", [R, r, 0], gripRot([0, 0, 1], [1, 0, 0]));
    }
  },
  ringTossBottles: {
    desc: "Ring-toss bottle field, 0.7 x 0.8 m: striped carnival table with a crate of 20 coloured glass bottles; anchors neck0..19 at each bottle mouth (ring target), top",
    category: "game",
    tags: ["ring toss", "bottles", "carnival", "midway", "booth", "target"],
    slots: { table: "wood.mid", crate: "wood.light", skirt: "fabric.primary", stripe: "paint.white" },
    anchors: ["neck0", "neck19", "top"],
    build(c) {
      const b = c.b;
      const ty = 0.5;
      b.add(rbox(0.72, 0.04, 0.6, 0.01), c.m("table"), { p: [0, ty + 0.02, 0] });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(rbox(0.04, ty, 0.04, 8e-3), c.m("table"), { p: [sx * 0.32, ty / 2, sz * 0.26] });
      cloth(b.at({ p: [0, ty, 0.302] }), { w: 0.72, h: 0.42, look: c.m("skirt"), look2: c.m("stripe"), stripes: 8, res: [24, 4] });
      const top = ty + 0.04;
      const cw = 0.6;
      const cd = 0.48;
      for (const s of [-1, 1]) {
        b.add(rbox(cw, 0.1, 0.016, 5e-3), c.m("crate"), { p: [0, top + 0.05, s * (cd / 2)] });
        b.add(rbox(0.016, 0.1, cd, 5e-3), c.m("crate"), { p: [s * (cw / 2), top + 0.05, 0] });
      }
      for (let i = 1; i < 5; i++) b.add(cbox(8e-3, 0.06, cd - 0.02, 2e-3), "wood.dark", { p: [-cw / 2 + i * (cw / 5), top + 0.03, 0] });
      const glass = [M(3108412, "gloss"), M(10115614, "gloss"), M(7317173, "gloss"), M(3108412, "gloss")];
      const rb = 0.032;
      const hb = 0.25;
      const bottle = lathe(
        [
          [0, 0],
          [rb * 0.92, 0],
          [rb, 8e-3],
          [rb, hb * 0.6],
          [rb * 0.86, hb * 0.68],
          [rb * 0.42, hb * 0.82],
          [rb * 0.36, hb * 0.96],
          [rb * 0.42, hb * 0.975],
          [rb * 0.4, hb],
          [0, hb]
        ],
        12,
        40
      );
      let k = 0;
      for (let j = 0; j < 4; j++)
        for (let i = 0; i < 5; i++) {
          const x = -cw / 2 + (i + 0.5) * (cw / 5);
          const z = -cd / 2 + (j + 0.5) * (cd / 4);
          b.add(bottle.clone(), glass[Math.floor(c.rnd() * glass.length)], { p: [x, top, z] });
          b.mark(`neck${k++}`, [x, top + hb, z]);
        }
      b.mark("top", [0, top, 0]);
    }
  },
  slingshot: {
    desc: "Slingshot, 20 cm: whittled round hardwood Y fork with a leather-wrapped handle, wrap rings at the tips, twin 7 mm round rubber tube bands running from each fork tip to a curved leather cup pouch hanging just below and in front at rest; state draw pulls the pouch back (-Z) and stretches the bands; anchors grip, pouch, aim (+Z)",
    category: "game",
    tags: ["slingshot", "catapult", "sling", "shoot", "cans", "toy"],
    slots: { wood: "wood.mid", wrap: "leather", band: "rubber.accent", pouch: "leather", ring: "fabric.dark" },
    anchors: ["grip", "pouch", "aim"],
    tool: { shape: "compact", forward: [0, 0, 1] },
    heroScale: 1.3,
    states: {
      draw: {
        desc: "band pull 0..1 (pouch moves back to about 0.43 m behind the fork)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const zp = SLING.rest - SLING.pull * Math.min(1, Math.max(0, Number(v)));
          const p = obj.getObjectByName("pouchPart");
          if (p) p.position.z = zp;
          for (const s of [-1, 1]) {
            const m = obj.getObjectByName(s < 0 ? "bandL" : "bandR");
            if (!m) continue;
            m.geometry.dispose();
            m.geometry = bandGeo(s, zp);
          }
        }
      }
    },
    gallery: { drawn: { state: { draw: 0.6 } } },
    build(c) {
      const b = c.b;
      const wood = c.m("wood");
      b.add(sweep([[0, 4e-3, 0], [0, 0.05, 1e-3], [0, 0.098, 0]], (t) => [0.0135 - 1e-3 * t, 0.012 - 8e-4 * t], { seg: 6, radial: 10, up: [0, 0, 1], caps: true }), wood);
      b.add(sphere(0.0135, 12, 8).scale(1, 0.5, 0.9), wood, { p: [0, 4e-3, 0] });
      b.add(ellipsoid(0.02, 0.02, 0.0125, 14, 10), wood, { p: [0, 0.102, 0] });
      for (const s of [-1, 1]) {
        const pts = [[s * 6e-3, 0.1, 0], [s * 0.026, 0.13, 0], [s * 0.04, 0.162, 0], [s * SLING.tipX, SLING.tipY, 0]];
        b.add(sweep(pts, (t) => 0.0112 - 22e-4 * t, { seg: 10, radial: 8, caps: true }), wood);
        b.add(sphere(9e-3, 10, 8), wood, { p: [s * SLING.tipX, SLING.tipY, 0] });
        const d = [s * 6e-3, 0.031, 0];
        const dl = Math.hypot(d[0], d[1]);
        for (const k of [8e-3, 0.016]) {
          const pos = [s * SLING.tipX - d[0] / dl * k, SLING.tipY - d[1] / dl * k, 0];
          b.add(torus(0.0102, 3e-3, 5, 12), c.m("ring"), { p: pos, r: aim([d[0] / dl, d[1] / dl, 0]) });
        }
      }
      b.add(sweep([[0, 0.014, 0], [0, 0.082, 0]], () => [0.0158, 0.0142], { seg: 4, radial: 14, up: [0, 0, 1] }), c.m("wrap"));
      for (const y of [0.014, 0.082]) b.add(torus(0.0152, 22e-4, 6, 16).rotateX(PI / 2), c.m("ring"), { p: [0, y, 0] });
      for (const s of [-1, 1]) b.mesh(s < 0 ? "bandL" : "bandR", bandGeo(s, SLING.rest), c.m("band"));
      const pouch = b.part("pouchPart", { p: [0, SLING.pouchY, SLING.rest] });
      pouch.add(pouchGeo(), doubleSided(c.m("pouch")));
      for (const s of [-1, 1]) pouch.add(torus(45e-4, 15e-4, 4, 10).rotateY(PI / 2), "metal.dark", { p: [s * 0.019, 0, 0] });
      pouch.mark("pouch", [0, 0, -6e-3]);
      b.mark("grip", [0, 0.048, 0], gripRot([0, 1, 0], [0, 0, 1]));
      b.mark("aim", [0, SLING.pouchY, 0.04]);
    }
  },
  waterBalloon: {
    desc: "Water balloon, 11 cm: smooth glossy sagging latex drop with a tied knot; red, blue, yellow or green; state splat swaps it for a 20 cm star-burst splash in the balloon colour with satellite droplets and torn latex shreds (hidden parts collapse so bounds stay tight)",
    category: "game",
    tags: ["water balloon", "balloon", "throw", "splash", "summer", "party"],
    variants: ["red", "blue", "yellow", "green"],
    slots: { latex: "plastic.primary" },
    anchors: ["top"],
    tool: { shape: "compact", forward: [0, 1, 0] },
    heroScale: 1.5,
    states: {
      splat: {
        desc: "burst: hide the balloon, show the splash decal",
        default: false,
        apply: (obj, v) => {
          for (const [name, on] of [["balloon", !v], ["splat", !!v]]) {
            const o = obj.getObjectByName(name);
            if (!o) continue;
            o.visible = on;
            o.scale.setScalar(on ? 1 : 1e-4);
          }
        }
      }
    },
    gallery: { blue: { variant: "blue" }, yellow: { variant: "yellow" }, green: { variant: "green" }, splat: { variant: "blue", state: { splat: true } }, splatRed: { state: { splat: true } } },
    build(c) {
      const latex = c.overridden("latex") ? c.m("latex") : M(BALLOON[c.variant] ?? "plastic.primary", "gloss");
      const bl = c.b.part("balloon");
      const prof = [];
      const n = 26;
      for (let i = 0; i <= n; i++) {
        const a = i / n * PI;
        const neck = Math.max(0, (a - 2.2) / (PI - 2.2));
        const R = 0.051 * (1 + 0.05 * Math.cos(a));
        const r = Math.max(45e-4, R * Math.sin(a) * (1 - 0.35 * neck * neck) + 45e-4 * neck);
        const y = 0.052 - 0.052 * Math.cos(a) * (a > PI / 2 ? 1.12 : 1);
        prof.push([i === 0 ? 0 : r, y]);
      }
      prof.push([45e-4, prof[n][1] + 3e-3]);
      const ytop = prof[n][1] + 3e-3;
      bl.add(lathe(prof, 36, 60), latex, { s: [1.03, 1, 0.97] });
      bl.add(torus(48e-4, 26e-4, 8, 12).rotateX(PI / 2), latex, { p: [0, ytop + 1e-3, 0] });
      bl.add(lathe([[0, 0], [4e-3, 2e-3], [3e-3, 8e-3], [48e-4, 0.012], [0, 0.0125]], 12, 50), latex, { p: [0, ytop - 1e-3, 0], r: [0.5, 0, 0.2] });
      c.b.mark("top", [0, ytop + 0.012, 0]);
      const sp = c.b.part("splat");
      const wet = M(latex).color.clone().lerp(new Color(16777215), 0.3);
      const wetLook = M(wet.getHex(), "gloss");
      const pts = [];
      const N = 28;
      for (let i = 0; i < N; i++) {
        const a = i / N * 2 * PI;
        const spike = i % 2 ? 0.55 + 0.15 * c.rnd() : 0.85 + 0.35 * c.rnd();
        const r = 0.1 * spike * (1 + 0.15 * Math.sin(a * 3 + c.seed));
        pts.push([Math.cos(a) * r, Math.sin(a) * r]);
      }
      sp.add(extrude(roundShape(pts, 8e-3, 3), 15e-4, { bevel: 5e-4, bevelSegs: 1 }).rotateX(-PI / 2), wetLook, { p: [0, 28e-4, 0] });
      for (let i = 0; i < 9; i++) {
        const a = c.rnd() * 2 * PI;
        const d = 0.13 + c.rnd() * 0.06;
        const rr = 6e-3 + c.rnd() * 0.01;
        sp.add(cyl(rr, 15e-4, 10).scale(1, 1, 0.8 + c.rnd() * 0.4), wetLook, { p: [Math.cos(a) * d, 2e-3, Math.sin(a) * d] });
      }
      for (let i = 0; i < 5; i++) {
        const a = i / 5 * 2 * PI + 0.4 + c.rnd() * 0.4;
        const d = 0.03 + c.rnd() * 0.04;
        const shred = [];
        const m = 7;
        for (let k = 0; k < m; k++) {
          const t = k / m * 2 * PI;
          const rr = (k % 2 ? 0.55 : 1) * (0.014 + c.rnd() * 8e-3);
          shred.push([Math.cos(t) * rr * 1.6, Math.sin(t) * rr]);
        }
        sp.add(extrude(roundShape(shred, 2e-3, 2), 12e-4, { bevel: 4e-4, bevelSegs: 1 }).rotateX(-PI / 2), latex, { p: [Math.cos(a) * d, 52e-4, Math.sin(a) * d], r: [0, a, 0] });
      }
      sp.add(torus(48e-4, 26e-4, 8, 12), latex, { p: [0.015, 68e-4, -0.01], r: [PI / 2, 0, 0] });
    }
  },
  throwPillow: {
    desc: "Throw pillow, 50 cm: plump square cushion with pinched corners, contrasting piping, bold tufted centre button and corner tassels rooted in the seam (plain, red/white striped carnival or teal); lies flat",
    category: "game",
    tags: ["pillow", "cushion", "pillow fight", "throw", "fort", "sofa"],
    variants: ["plain", "carnival", "teal"],
    slots: { fabric: "fabric.primary", stripe: "paint.white", piping: "fabric.accent", button: "fabric.dark" },
    anchors: ["grip", "top"],
    tool: { shape: "compact", forward: [0, 1, 0] },
    heroScale: 1.2,
    gallery: { carnival: { variant: "carnival" }, teal: { variant: "teal" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const S = 0.24;
      const bottom = 0.07;
      const fabric = c.m("fabric", v === "teal" ? "fabric.secondary" : v === "carnival" ? M(14165550, "matte") : "fabric.primary");
      const piping = c.m("piping", v === "teal" ? "paint.white" : v === "carnival" ? "metal.gold" : "fabric.accent");
      const button = c.m("button", v === "teal" ? "fabric.accent" : v === "carnival" ? "paint.secondary" : "fabric.dark");
      const stripes = v === "carnival";
      const drop = (x, z) => 0.063 * (1 - (1 - 0.6 * (x / S) ** 2) * (1 - 0.6 * (z / S) ** 2));
      let base = rboxN(0.48, 0.2, 0.48, 0.08, stripes ? 18 : 8, 2, 8);
      if (stripes) base = paint(base, (x) => Math.min(8, Math.max(0, Math.floor((x + 0.16) * 9 / 0.32))) % 2 ? 16183782 : 14165550, true);
      const g = deform(
        base,
        (p) => {
          const fx = 1 - 0.6 * (p.x / S) ** 2;
          const fz = 1 - 0.6 * (p.z / S) ** 2;
          const dy = drop(p.x, p.z);
          p.y *= fx * fz;
          if (p.y < 0) p.y *= 0.7;
          if (p.y > 0) p.y -= 0.022 * Math.exp(-(p.x * p.x + p.z * p.z) / 25e-4);
          p.y -= dy;
          const bulge = 1 + 0.03 * (1 - (p.x / S) ** 2) * (1 - (p.z / S) ** 2);
          p.x *= bulge;
          p.z *= bulge;
        },
        true
      );
      b.add(crease(g, 60), stripes ? "vc.matte" : fabric, { p: [0, bottom, 0] });
      const sx = (a) => Math.sign(a) * Math.abs(a) ** 0.3 * 0.236;
      const seamAt = (a) => {
        const x = sx(Math.cos(a));
        const z = sx(Math.sin(a));
        const bul = 1 + 0.03 * (1 - (x / S) ** 2) * (1 - (z / S) ** 2);
        return [x * bul, bottom - drop(x, z), z * bul];
      };
      const seam = [];
      for (let i = 0; i < 48; i++) seam.push(seamAt(i / 48 * 2 * PI));
      b.add(sweep(seam, 9e-3, { closed: true, seg: 72, radial: 6 }), piping);
      const by = bottom + 0.1 - 0.022;
      b.add(cyl(0.03, 6e-3, 20), button, { p: [0, by - 2e-3, 0] });
      b.add(ellipsoid(0.024, 9e-3, 0.024, 16, 8), button, { p: [0, by + 4e-3, 0] });
      b.add(torus(0.026, 4e-3, 6, 20).rotateX(PI / 2), piping, { p: [0, by + 2e-3, 0] });
      for (const qx of [-1, 1])
        for (const qz of [-1, 1]) {
          const corner = seamAt(Math.atan2(qz, qx));
          const p0 = [corner[0] * 0.97, corner[1] - 2e-3, corner[2] * 0.97];
          const p1 = [corner[0] + qx * 0.016, 0.013, corner[2] + qz * 0.016];
          b.add(rod(p0, p1, 4e-3, 4e-3, 6), piping);
          const d = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
          const dl = Math.hypot(...d);
          b.add(lathe([[0, 0], [6e-3, 2e-3], [0.011, 0.022], [9e-3, 0.026], [0, 0.026]], 10, 0).rotateX(PI / 2), piping, { p: p1, r: aim([d[0] / dl, d[1] / dl, d[2] / dl]) });
        }
      b.mark("grip", [0.22, bottom - 0.036, 0], gripRot([0, 0, 1], [1, 0, 0]));
      b.mark("top", [0, bottom + 0.06, 0]);
    }
  },
  pinata: {
    desc: "Pinata, 0.75 m + rope: crinkled tissue-frill donkey or a seven-point star with streamers, hung on a twisted rope (hang anchor at the top); state damage 0..1 adds cracks, a hole with candy, then knocks off the head / spikes",
    category: "game",
    tags: ["pinata", "party", "candy", "donkey", "star", "birthday", "fiesta"],
    variants: ["donkey", "star"],
    slots: { a: "fabric.primary", b: "fabric.accent", c: "fabric.secondary", d: "paper.white", rope: "fabric.light", eye: "ink" },
    anchors: ["hang"],
    heroScale: 1,
    states: {
      damage: {
        desc: "hits taken 0..1: >= 0.25 cracks, >= 0.6 hole with candy, 1 = broken (head / spikes fall off, candy spills)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const d = Number(v);
          show(obj, "cracks", d >= 0.25);
          show(obj, "hole", d >= 0.6);
          show(obj, "chunk", d < 1);
          show(obj, "candy", d >= 1);
        }
      }
    },
    gallery: { star: { variant: "star" }, broken: { state: { damage: 1 } }, cracked: { variant: "star", state: { damage: 0.7 } } },
    build(c) {
      const b = c.b;
      const looks = [c.m("a"), c.m("b"), c.m("c"), c.m("d"), M(11823840, "cloth")];
      const candyLooks = ["food.strawberry", "food.mint", "food.lemon", "food.chocolate", "food.orange"];
      const floorCandy = (bb, cx, cz) => {
        for (let i = 0; i < 14; i++) {
          const a = c.rnd() * 2 * PI;
          const d = 0.04 + c.rnd() * 0.06;
          const p = [cx + Math.cos(a) * d, 9e-3, cz + Math.sin(a) * d];
          const look = candyLooks[i % 5];
          const yaw = c.rnd() * PI;
          if (i % 3) {
            bb.add(ellipsoid(0.016, 9e-3, 0.011, 10, 6), look, { p, r: [0, yaw, 0] });
            for (const s of [-1, 1]) bb.add(cyl(15e-4, 0.012, 6, 8e-3).rotateZ(s * PI / 2), look, { p: [p[0] + Math.cos(yaw) * s * 0.022, 8e-3, p[2] - Math.sin(yaw) * s * 0.022], r: [0, yaw, 0] });
          } else bb.add(sphere(0.01, 8, 6).scale(1, 0.8, 1), look, { p: [p[0], 8e-3, p[2]] });
        }
      };
      const candyHeap = (bb, cx, cz) => {
        const layers = [[6, 0.026, 95e-4], [3, 0.012, 0.024], [1, 0, 0.037]];
        let i = 0;
        for (const [k, r, y] of layers) {
          for (let j = 0; j < k; j++) {
            const a = j / k * 2 * PI + y * 40;
            bb.add(sphere(0.012, 8, 6).scale(1.5, 0.8, 0.8), candyLooks[i++ % 5], { p: [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r], r: [0, a + PI / 2, 0] });
          }
        }
      };
      const crack = (bb, pts) => bb.add(sweep(pts, 65e-4, { seg: pts.length * 2, radial: 5, curve: "linear" }), "mouth.dark");
      const ropeLook = c.overridden("rope") ? c.m("rope") : M(8018486, "cloth");
      const hangRope = (a, top) => {
        rope(b, { a, b: top, r: 0.012, look: ropeLook, twist: 7 });
        b.add(blob(0.026, { seed: c.seed + 5, amp: 0.15, detail: 1 }), ropeLook, { p: [a[0], a[1] + 0.012, a[2]] });
        b.add(torus(0.045, 0.011, 6, 20), ropeLook, { p: [top[0], top[1] + 0.045, top[2]] });
        b.add(blob(0.02, { seed: c.seed + 9, amp: 0.15, detail: 1 }), ropeLook, { p: top });
        b.mark("hang", [top[0], top[1] + 0.09, top[2]]);
      };
      if (c.variant === "star") {
        const C = 0.5;
        const RB = 0.15;
        frills(b, [0, C, -RB], [0, C, RB], (t) => Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)) * RB + 0.01, looks, 0.06);
        const spikes = [];
        for (let k = 0; k < 5; k++) {
          const a = PI / 2 + k * 2 * PI / 5;
          spikes.push({ dir: [Math.cos(a), Math.sin(a), 0], len: 0.38 });
        }
        spikes.push({ dir: [0, 0, 1], len: 0.3 }, { dir: [0, 0, -1], len: 0.3 });
        const chunk = b.part("chunk");
        spikes.forEach((s, k) => {
          const bb = k === 1 || k === 2 ? chunk : b;
          const a = [s.dir[0] * RB * 0.6, C + s.dir[1] * RB * 0.6, s.dir[2] * RB * 0.6];
          const tip = [s.dir[0] * s.len, C + s.dir[1] * s.len, s.dir[2] * s.len];
          frills(bb, a, tip, (t) => 0.125 * (1 - t) + 0.014, [looks[k % 5], looks[(k + 3) % 5]], 0.075, k);
          bb.add(sphere(0.022, 10, 8), looks[(k + 2) % 5], { p: tip });
          for (let q = 0; q < 6; q++) {
            const L = 0.1 + 0.03 * ((q + k) % 3);
            const ang = q / 6 * 2 * PI;
            bb.add(cbox(0.014, L, 3e-3, 1e-3), looks[(q + k + 1) % 5], { p: [tip[0] + Math.cos(ang) * 0.012, tip[1] - 0.012 - L / 2, tip[2] + Math.sin(ang) * 0.012], r: [Math.sin(ang) * 0.12, ang, -Math.cos(ang) * 0.12] });
          }
        });
        hangRope([0, C + 0.4, 0], [0, C + 0.85, 0]);
        const onCone = (t, phi, off = 0.016) => {
          const r = 0.125 * (1 - t) + 0.014 + off;
          return [Math.cos(phi) * r, C + Math.sin(phi) * r, RB * 0.6 + t * (0.3 - RB * 0.6)];
        };
        const cr = b.part("cracks");
        crack(cr, [onCone(0.05, 0.9), onCone(0.2, 0.6), onCone(0.32, 0.85), onCone(0.48, 0.5), onCone(0.62, 0.75)]);
        crack(cr, [onCone(0.05, 2.5), onCone(0.18, 2.8), onCone(0.3, 2.45), onCone(0.45, 2.75)]);
        crack(cr, [onCone(0.1, 4), onCone(0.25, 4.3), onCone(0.4, 3.9)]);
        const hole = b.part("hole");
        const hc = onCone(0.22, -0.9, 0);
        hole.add(ellipsoid(0.055, 0.045, 0.02, 14, 8), "mouth.dark", { p: hc, r: [0, 0.5, -0.9] });
        for (let i = 0; i < 5; i++) hole.add(sphere(0.012, 8, 6).scale(1.3, 0.8, 1), candyLooks[i % 5], { p: [hc[0] - 0.02 + i % 3 * 0.02, hc[1] - 0.01 + Math.floor(i / 3) * 0.022, hc[2] + 0.014] });
        const fp = onCone(0.22, -1.3, 0.012);
        hole.add(cbox(0.07, 0.11, 4e-3, 1e-3), looks[0], { p: [fp[0] + 0.01, fp[1] - 0.06, fp[2] + 0.03], r: [0.5, 0.4, 0.25] });
        hole.add(cbox(0.068, 0.02, 45e-4, 1e-3), looks[3], { p: [fp[0] + 0.012, fp[1] - 0.1, fp[2] + 0.05], r: [0.5, 0.4, 0.25] });
        const candy = b.part("candy");
        candyHeap(candy, 0, 0.1);
        floorCandy(candy, 0, 0.1);
      } else {
        const by = 0.36;
        const br = 0.13;
        frills(b, [0, by, -0.22], [0, by, 0.2], (t) => br * Math.sqrt(Math.max(0.15, 1 - (2 * t - 1) ** 6)), looks, 0.063);
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) frills(b, [sx * 0.075, by - 0.05, sz * 0.13], [sx * 0.08, 0, sz * 0.14], () => 0.038, looks, 0.065, sx + sz + 4);
        const chunk = b.part("chunk");
        frills(chunk, [0, by + 0.04, 0.15], [0, by + 0.24, 0.25], (t) => 0.065 - 0.012 * t, looks, 0.063, 2);
        frills(chunk, [0, by + 0.27, 0.19], [0, by + 0.22, 0.4], (t) => 0.072 - 0.022 * t, looks, 0.06, 1);
        for (const s of [-1, 1]) {
          frills(chunk, [s * 0.035, by + 0.32, 0.22], [s * 0.06, by + 0.47, 0.19], (t) => 0.026 * (1 - t) + 6e-3, [looks[(s + 3) % 5], looks[3]], 0.05);
          chunk.add(sphere(0.012, 10, 6), c.m("d"), { p: [s * 0.05, by + 0.29, 0.31] });
          chunk.add(sphere(75e-4, 8, 6), c.m("eye"), { p: [s * 0.056, by + 0.293, 0.317] });
        }
        chunk.add(ellipsoid(0.04, 0.03, 0.012, 12, 6), "ink", { p: [0, by + 0.22, 0.405] });
        for (let i = 0; i < 5; i++) chunk.add(cbox(4e-3, 0.05, 0.03, 1e-3), looks[i % 5], { p: [0, by + 0.31 - i * 0.04, 0.16 + i * 0.012], r: [-0.5, 0, 0] });
        frills(b, [0, by + 0.04, -0.2], [0, by - 0.05, -0.27], (t) => 0.028 - 0.012 * t, [looks[2], looks[4]], 0.04, 3);
        b.add(sphere(0.019, 10, 8), looks[0], { p: [0, by - 0.06, -0.272] });
        for (let q = 0; q < 6; q++) {
          const L = 0.1 + 0.025 * (q % 3);
          const ang = q / 6 * 2 * PI;
          b.add(cbox(0.016, L, 4e-3, 12e-4), looks[q % 5], { p: [Math.cos(ang) * 0.01, by - 0.065 - L / 2, -0.272 + Math.sin(ang) * 0.01], r: [Math.sin(ang) * 0.15, ang, -Math.cos(ang) * 0.15] });
        }
        hangRope([0, by + br, -0.03], [0, by + 0.75, -0.03]);
        const X = br + 0.016;
        const cr = b.part("cracks");
        crack(cr, [[X, by + 0.06, -0.08], [X + 2e-3, by + 0.02, -0.04], [X + 2e-3, by + 0.03, 0], [X, by - 0.02, 0.05]]);
        crack(cr, [[X, by - 0.03, -0.1], [X + 2e-3, by - 0.06, -0.06], [X - 4e-3, by - 0.08, -0.02]]);
        const hole = b.part("hole");
        hole.add(sphere(0.06, 14, 8).scale(0.25, 0.8, 1), "mouth.dark", { p: [br + 4e-3, by, -0.02] });
        for (let i = 0; i < 6; i++) hole.add(sphere(0.012, 8, 6).scale(1.4, 0.8, 1), candyLooks[i % 5], { p: [br + 0.012, by - 0.03 + Math.floor(i / 3) * 0.035, -0.05 + i % 3 * 0.03] });
        const candy = b.part("candy");
        candyHeap(candy, 0.2, -0.02);
        floorCandy(candy, 0.2, -0.02);
      }
    }
  },
  // ============================================================ P1: tabletop
  domino: {
    desc: "Domino tile, 4.8 x 2.4 x 0.95 cm, standing on its short end, face +Z with pips and a brass spinner; ivory, black or red; params.value [top, bottom] 0..6 (default seeded)",
    category: "game",
    tags: ["domino", "dominoes", "tile", "topple", "run", "tabletop"],
    variants: ["ivory", "black", "red"],
    slots: { body: "ceramic.white", pip: "ink", spinner: "metal.brass" },
    anchors: ["top", "grip"],
    params: { value: "[top, bottom] pip counts 0..6" },
    tool: { shape: "compact", forward: [0, 1, 0] },
    heroScale: 2,
    gallery: { black: { variant: "black", params: { value: [6, 6] } }, red: { variant: "red", params: { value: [5, 2] } } },
    build(c) {
      const b = c.b;
      const w = 0.024;
      const h = 0.048;
      const d = 95e-4;
      const body = c.m("body", c.variant === "black" ? "lacquer.black" : c.variant === "red" ? "lacquer.red" : "ceramic.white");
      const pip = c.overridden("pip") ? c.m("pip") : c.variant === "ivory" ? M(723725, "matte") : c.m("pip", "paint.white");
      const val = c.param("value", null);
      const vals = val && val.length >= 2 ? [val[0], val[1]] : [Math.floor(c.rnd() * 7), Math.floor(c.rnd() * 7)];
      const rp = 21e-4;
      const deep = 12e-4;
      const fb = 5e-4;
      const face = rrectShape(w - 2 * fb - 5e-5, h - 2 * fb - 5e-5, 18e-4);
      const pipAt = [];
      vals.forEach((n, half) => {
        const yc = half === 0 ? h * 0.25 : -h * 0.25;
        for (const [px, py] of PIPS[Math.max(0, Math.min(6, Math.round(n)))]) pipAt.push([px * 66e-4, yc + py * 66e-4]);
      });
      for (const [x, y] of pipAt) face.holes.push(new Path().absarc(x, y, rp, 0, 2 * PI, true));
      const lw = w * 0.72;
      const lt = 7e-4;
      face.holes.push(new Path().moveTo(-lw / 2, -lt / 2).lineTo(-lw / 2, lt / 2).lineTo(lw / 2, lt / 2).lineTo(lw / 2, -lt / 2).lineTo(-lw / 2, -lt / 2));
      const fd = 4e-3;
      b.add(extrude(face, fd - 2 * fb, { bevel: fb, bevelSegs: 1, curveSegs: 6, deg: 35 }), body, { p: [0, h / 2, d / 2 - fd / 2] });
      const bb = 12e-4;
      const bd = d - deep;
      b.add(extrude(rrectShape(w - 2 * bb, h - 2 * bb, 18e-4 - (bb - fb)), bd - 2 * bb, { bevel: bb, bevelSegs: 2, curveSegs: 6, deg: 35 }), body, { p: [0, h / 2, -d / 2 + bd / 2] });
      for (const [x, y] of pipAt) b.add(cylZ(rp - 3e-4, 2e-4, 12), pip, { p: [x, h / 2 + y, d / 2 - deep] });
      b.add(cbox(lw, lt, 2e-4, 0), pip, { p: [0, h / 2, d / 2 - deep + 1e-4] });
      b.add(lathe([[0, -2e-4], [19e-4, -2e-4], [19e-4, 2e-4], [12e-4, 6e-4], [0, 7e-4]], 14, 40).rotateX(PI / 2), c.m("spinner"), { p: [0, h / 2, d / 2] });
      b.mark("top", [0, h, 0]);
      b.mark("grip", [0, h / 2, 0], gripRot([0, 1, 0], [0, 0, 1]));
    }
  },
  jengaBlock: {
    desc: "Wooden stacking-tower block, 7.5 x 1.5 x 2.5 cm, lying along X with end-grain and grain streaks; natural or painted (seeded colour)",
    category: "game",
    tags: ["jenga", "block", "tower", "stack", "wood", "tabletop"],
    variants: ["natural", "painted"],
    slots: { wood: "wood.light" },
    anchors: ["top", "grip"],
    tool: { shape: "compact", forward: [0, 1, 0] },
    heroScale: 2,
    gallery: { painted: { variant: "painted" } },
    build(c) {
      const paints = ["paint.primary", "paint.secondary", "paint.accent", 6982624];
      const look = c.variant === "painted" ? c.m("wood", paints[Math.floor(c.rnd() * paints.length)]) : c.m("wood");
      c.b.add(woodBlock(0.075, 0.015, 0.025, c.seed, "x", true, c.variant === "painted" ? 0.18 : 1), look, { p: [0, 75e-4, 0] });
      c.b.mark("top", [0, 0.015, 0]);
      c.b.mark("grip", [0, 75e-4, 0], gripRot([1, 0, 0], [0, 1, 0]));
    }
  },
  blockTower: {
    desc: "Stacking block tower, 18 levels of exactly 3 wooden blocks (27 cm), strict crosswise alternation with darker end grain on alternate layers and slight hand-stacked jitter; state pulled slides two blocks part-way out; merged dressing (spawn jengaBlock for physics); anchor top",
    category: "game",
    tags: ["jenga", "tower", "blocks", "stack", "wood", "tabletop"],
    slots: { wood: "wood.light" },
    anchors: ["top"],
    heroScale: 2,
    budget: "medium",
    states: {
      pulled: {
        desc: "two blocks (parts pull0, pull1) slid part-way out of the tower",
        default: false,
        apply: (obj, v) => {
          const a = obj.getObjectByName("pull0");
          const bb = obj.getObjectByName("pull1");
          if (a) {
            if (a.userData.x0 === void 0) a.userData.x0 = a.position.x;
            a.position.x = a.userData.x0 + (v ? 0.034 : 0);
          }
          if (bb) {
            if (bb.userData.z0 === void 0) bb.userData.z0 = bb.position.z;
            bb.position.z = bb.userData.z0 + (v ? 0.028 : 0);
          }
        }
      }
    },
    gallery: { pulled: { state: { pulled: true } } },
    build(c) {
      const b = c.b;
      const t = 0.015;
      const levels = 18;
      const pulls = { "6:1": "pull0", "11:1": "pull1" };
      for (let l = 0; l < levels; l++) {
        const alongX = l % 2 === 0;
        for (let i = 0; i < 3; i++) {
          const off = (i - 1) * 0.0253;
          const j1 = (c.rnd() - 0.5) * 2e-3;
          const j2 = (c.rnd() - 0.5) * 12e-4;
          const p = alongX ? [j1, l * t + t / 2, off + j2] : [off + j2, l * t + t / 2, j1];
          const g = woodBlock(0.075, 0.0149, 0.0248, c.seed + l * 3 + i, alongX ? "x" : "z", false);
          const name = pulls[`${l}:${i}`];
          if (name) {
            b.part(name, { p }).add(g, c.m("wood"));
          } else b.add(g, c.m("wood"), { p, r: [0, (c.rnd() - 0.5) * 0.01, 0] });
        }
      }
      b.mark("top", [0, levels * t, 0]);
    }
  },
  // ============================================================ P1: seesaw balance
  balanceWeight: {
    desc: "Knob-top calibration weight (OIML shape): cast-iron cylinder with chamfered edges, a colour band per mass, a turned steel neck and knob, and the mass stamped on wrapped front and back labels: 1 kg (6 cm), 2 kg or 5 kg (10.4 cm); anchors top, grip (knob), label",
    category: "game",
    tags: ["weight", "kg", "mass", "balance", "seesaw", "scale", "calibration"],
    variants: ["1kg", "2kg", "5kg"],
    slots: { iron: "metal.dark", handle: "metal.steel" },
    anchors: ["top", "grip", "label"],
    tool: { shape: "compact", forward: [0, 1, 0] },
    heroScale: 1.5,
    gallery: { "2kg": { variant: "2kg" }, "5kg": { variant: "5kg" } },
    build(c) {
      const b = c.b;
      const W = WEIGHTS[c.variant] ?? WEIGHTS["1kg"];
      const { r, h } = W;
      const ch = r * 0.08;
      b.add(
        lathe(
          [
            [0, ch * 0.5],
            [r * 0.8, ch * 0.5],
            [r * 0.84, 0],
            [r - ch, 0],
            [r, ch],
            [r, h - ch],
            [r - ch, h],
            [r * 0.5, h + r * 0.04],
            [r * 0.3, h + r * 0.06],
            [0, h + r * 0.06]
          ],
          48,
          30
        ),
        c.m("iron")
      );
      const br = r + 8e-4;
      b.add(lathe([[r - 2e-4, h * 0.12], [br, h * 0.12], [br, h * 0.24], [r - 2e-4, h * 0.24]], 48, 0), W.band);
      const nr = r * 0.26;
      const kr = r * 0.46;
      const ny = h + r * 0.05;
      const a0k = Math.acos(nr / kr);
      const kc = ny + r * 0.3 + Math.sin(a0k) * kr * 0.8;
      const knob = [[0, ny], [nr * 1.35, ny], [nr * 1.1, ny + r * 0.06], [nr, ny + r * 0.14], [nr, ny + r * 0.3]];
      const a0 = -a0k;
      for (let i = 0; i <= 10; i++) {
        const a = a0 + i / 10 * (PI / 2 - a0);
        knob.push([i === 10 ? 0 : Math.cos(a) * kr, kc + Math.sin(a) * kr * 0.8]);
      }
      b.add(lathe(knob, 32, 40), c.m("handle"));
      const ly = h * 0.6;
      const lw = r * 1.15;
      const lh = h * 0.42;
      for (const s of [1, -1]) {
        const m = labelPlate(b.at({ p: [0, ly, s * (r + 3e-4 - 7e-4)], r: [0, s > 0 ? 0 : PI, 0] }), { w: lw, h: lh, text: W.text, bg: "paint.white", fg: "ink", plate: false });
        wrapLabel(m, lw, lh, r + 3e-4);
      }
      const top = kc + kr * 0.8;
      b.mark("label", [0, ly, r + 1e-3]);
      b.mark("top", [0, top, 0]);
      b.mark("grip", [0, kc, 0], gripRot([1, 0, 0], [0, 0, 1]));
    }
  },
  seesaw: {
    desc: "Playground seesaw, 3.0 m: steel A-frame fulcrum with an axle, 6 cm wooden plank with painted edge trim on a pivot bracket, hub-capped axle, moulded seat shells with backs, chunky T-handles and half-tyre bumpers; part beam tilts (state tilt -1..1, +1 = right end down); anchors pivot, endL, endR (move with the beam)",
    category: "game",
    tags: ["seesaw", "teeter", "balance", "playground", "lever"],
    slots: { plank: "wood.light", frame: "paint.primary", seat: "plastic.secondary", grip: "rubber.accent", metal: "metal.steel" },
    anchors: ["pivot", "endL", "endR", "seat"],
    states: {
      tilt: {
        desc: "beam tilt -1..1 (+1 = endR on the ground)",
        default: 0,
        range: [-1, 1],
        apply: (obj, v) => {
          const beam = obj.getObjectByName("beam");
          if (beam) beam.rotation.z = -Math.max(-1, Math.min(1, Number(v))) * 0.405;
        }
      }
    },
    gallery: { tilted: { state: { tilt: 1 } } },
    build(c) {
      const b = c.b;
      const py = 0.6;
      const frame = c.m("frame");
      for (const sz of [-1, 1]) {
        frameRail(b, { pts: [[-0.38, 0.03, sz * 0.3], [0, py, sz * 0.17], [0.38, 0.03, sz * 0.3]], look: frame, r: 0.03 });
        b.add(rod([-0.42, 0.03, sz * 0.3], [0.42, 0.03, sz * 0.3], 0.028, 0.028, 10), frame);
      }
      for (const sx of [-1, 1]) {
        b.add(rod([sx * 0.4, 0.03, -0.3], [sx * 0.4, 0.03, 0.3], 0.025, 0.025, 10), frame);
        for (const sz of [-1, 1]) b.add(rbox(0.12, 0.012, 0.12, 4e-3), c.m("metal"), { p: [sx * 0.4, 6e-3, sz * 0.3] });
      }
      b.add(rod([0, py, -0.25], [0, py, 0.25], 0.035, 0.035, 14), c.m("metal"));
      for (const sz of [-1, 1]) {
        b.add(cylZ(0.05, 0.02, 16), "metal.dark", { p: [0, py, sz > 0 ? 0.2 : -0.22] });
        b.add(cylZ(0.03, 0.02, 6), "metal.chrome", { p: [0, py, sz > 0 ? 0.22 : -0.24] });
        b.add(sphere(0.022, 12, 6).scale(1, 1, 0.6), c.m("frame"), { p: [0, py, sz * 0.243] });
      }
      b.mark("pivot", [0, py, 0]);
      const beam = b.part("beam", { p: [0, py, 0] });
      beam.add(rbox(0.2, 0.05, 0.28, 0.01), "metal.dark", { p: [0, 0.04, 0] });
      const pt = 0.06;
      const py0 = 0.065;
      plank(beam.at({ p: [0, py0, 0] }), { len: 3, w: 0.25, t: pt, look: c.m("plank"), seed: c.seed, r: 0.012 });
      for (const sz of [-1, 1]) beam.add(rbox(2.9, 0.018, 0.012, 5e-3), c.m("frame"), { p: [0, py0 + pt * 0.5, sz * 0.13] });
      const top = py0 + pt;
      for (const s of [-1, 1]) {
        const x = s * 1.3;
        beam.add(rbox(0.05, pt + 0.012, 0.262, 0.012), c.m("frame"), { p: [s * 1.49, py0 + pt / 2, 0] });
        beam.add(rbox(0.34, 0.035, 0.3, 0.016), c.m("seat"), { p: [x, top + 0.0175, 0] });
        beam.add(rbox(0.3, 0.03, 0.26, 0.012), c.m("seat", "plastic.secondary"), { p: [x - s * 5e-3, top + 0.045, 0] });
        for (const sz of [-1, 1]) beam.add(rbox(0.3, 0.07, 0.03, 0.012), c.m("seat"), { p: [x, top + 0.06, sz * 0.14] });
        beam.add(rbox(0.04, 0.26, 0.3, 0.016), c.m("seat"), { p: [s * 1.455, top + 0.13, 0], r: [0, 0, -s * 0.18] });
        beam.add(torus(0.085, 0.04, 8, 16, PI).rotateZ(PI), "rubber.black", { p: [s * 1.36, py0, 0] });
        const hx = s * 1.04;
        beam.add(rbox(0.08, 0.012, 0.08, 4e-3), "metal.dark", { p: [hx, top + 6e-3, 0] });
        beam.add(rod([hx, top, 0], [hx, top + 0.33, 0], 0.02, 0.02, 12), c.m("metal"));
        beam.add(rod([hx, top + 0.33, -0.17], [hx, top + 0.33, 0.17], 0.0175, 0.0175, 12), c.m("metal"));
        for (const z of [-1, 1]) beam.add(cylZ(0.024, 0.1, 12), c.m("grip"), { p: [hx, top + 0.33, z > 0 ? 0.07 : -0.17] });
        beam.mark(s < 0 ? "endL" : "endR", [x, top + 0.035, 0]);
      }
      beam.mark("seat", [-1.3, 0.16, 0]);
    }
  }
};
export {
  lib34c
};
