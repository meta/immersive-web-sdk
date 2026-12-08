/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Shape } from "@iwsdk/core";
import { aim, gripRot } from "../builder.js";
import { lathe, merge, noise3, polyShape, rbox, rod, TAU } from "../core.js";
import { blob, cbox, cyl, deform, extrude, faceted, grain, rboxN, roundShape, sphere, sweep, torus } from "../geo.js";
import { M, tint } from "../look.js";
import { windowFrame } from "../parts/arch.js";
import { labelPlate } from "../parts/controls.js";
import { puffs } from "../parts/fx.js";
import { foliage } from "../parts/nature.js";
import { nozzleTip } from "../parts/nozzle.js";
import { rope } from "../parts/rope.js";
import { plank } from "../parts/structure.js";
const PI = Math.PI;
function setMat(obj, part, look) {
  obj.getObjectByName(part)?.traverse((o) => {
    const m = o;
    if (m.isMesh) m.material = M(look);
  });
}
function flat(pts, h, bevel = 4e-3) {
  const bev = Math.min(bevel, h * 0.3);
  const g = extrude(polyShape(pts.map(([x, z]) => [x, -z])), Math.max(1e-3, h - bev * 2), { bevel: bev, bevelSegs: 1 });
  g.rotateX(-PI / 2);
  g.translate(0, h / 2, 0);
  return g;
}
function hedgeBox(w, h, d) {
  const s = 0.12;
  const g = rboxN(w, h, d, Math.min(0.14, d * 0.3), Math.max(3, Math.round(w / s)), Math.max(3, Math.round(h / s)), Math.max(3, Math.round(d / s)));
  return g.translate(0, h / 2, 0);
}
function hedgeSkin(g, h, seed, amp = 0.035) {
  deform(g, (v) => {
    const lift = Math.min(1, v.y / 0.08);
    const topK = v.y > h - 0.1 ? 0.45 : 1;
    const n = (ox, oy, k) => noise3(v.x * k + ox, v.y * k + oy, v.z * k, seed) * 2 - 1;
    const dx = amp * (n(0, 0, 4) * 0.65 + n(11, 3, 11) * 0.35) * lift;
    const dy = amp * 0.6 * (n(7, 0, 4) * 0.6 + n(2, 9, 11) * 0.4) * lift * topK;
    const dz = amp * (n(0, 3, 4) * 0.65 + n(5, 5, 11) * 0.35) * lift;
    v.x += dx;
    v.y = Math.max(0, v.y + dy);
    v.z += dz;
  });
  const f = faceted(g);
  tint(f, (x, y, z) => {
    const aoK = y < h * 0.15 ? 0.55 + 0.45 * (y / (h * 0.15)) : 1;
    return aoK * (0.82 + 0.18 * Math.min(1, y / (h * 0.7))) * (0.9 + 0.2 * noise3(x * 9, y * 9, z * 9, seed + 4));
  });
  return f;
}
let _lampGlow;
function lampGlow() {
  if (!_lampGlow) {
    _lampGlow = M(16757820, "glow").clone();
    _lampGlow.emissiveIntensity = 2.4;
    _lampGlow.name = "c39b_lampGlow";
  }
  return _lampGlow;
}
let _lampOff;
function lampOff() {
  if (!_lampOff) {
    _lampOff = M(3815474, "tinted").clone();
    _lampOff.opacity = 0.85;
    _lampOff.name = "c39b_lampOff";
  }
  return _lampOff;
}
let _sprayMat;
function sprayMat() {
  if (!_sprayMat) {
    _sprayMat = M(11066623, "tinted", true).clone();
    _sprayMat.opacity = 0.35;
    _sprayMat.emissive.set(3831968);
    _sprayMat.emissiveIntensity = 0.25;
    _sprayMat.name = "c39b_spray";
  }
  return _sprayMat;
}
function digits(b, text, dh, look, t = 6e-3) {
  const SEG = { "0": "abcdef", "1": "bc", "2": "abged", "3": "abgcd", "4": "fgbc", "5": "afgcd", "6": "afgedc", "7": "abc", "8": "abcdefg", "9": "abcdfg" };
  const dw = dh * 0.55;
  const th = dh * 0.14;
  const gap = dw * 0.45;
  const total = text.length * dw + (text.length - 1) * gap;
  [...text].forEach((ch, i) => {
    const cx = -total / 2 + dw / 2 + i * (dw + gap);
    const on = SEG[ch] ?? "";
    const hz = (y) => b.add(rbox(dw, th, t, t * 0.4), look, { p: [cx, y, 0] });
    const vt = (x, y) => b.add(rbox(th, dh / 2, t, t * 0.4), look, { p: [cx + x, y, 0] });
    if (on.includes("a")) hz(dh / 2 - th / 2);
    if (on.includes("g")) hz(0);
    if (on.includes("d")) hz(-dh / 2 + th / 2);
    if (on.includes("f")) vt(-dw / 2 + th / 2, dh / 4);
    if (on.includes("b")) vt(dw / 2 - th / 2, dh / 4);
    if (on.includes("e")) vt(-dw / 2 + th / 2, -dh / 4);
    if (on.includes("c")) vt(dw / 2 - th / 2, -dh / 4);
  });
}
function rollerBrush(b, len, r, a, c2, seed) {
  const bands = Math.max(4, Math.round(len / 0.25));
  const bl = len / bands;
  for (let i = 0; i < bands; i++) {
    const g = lathe([[0.04, 0], [r * 0.8, 0.012], [r * 0.86, bl * 0.5], [r * 0.8, bl - 0.012], [0.04, bl]], 18, 0);
    deform(g, (v) => {
      const rr = Math.hypot(v.x, v.z);
      if (rr > 0.06) {
        const k = 1 + 0.07 * (noise3(v.x * 14, v.y * 6 + i, v.z * 14, seed) * 2 - 1);
        v.x *= k;
        v.z *= k;
      }
    });
    b.add(faceted(g), i % 2 ? a : c2, { p: [0, i * bl, 0] });
  }
  const ns = 48;
  for (let k = 0; k < ns; k++) {
    const ang = k / ns * TAU + k % 2 * 0.03;
    const rr = r * 0.78 + r * 0.2 / 2;
    b.add(cbox(0.012, len - 0.04, r * 0.22), k % 4 === 0 ? c2 : a, { p: [Math.sin(ang) * rr, len / 2, Math.cos(ang) * rr], r: [0, ang, 0] });
  }
}
function hedgePlan(pts, rad, h, seed, amp = 0.035, bev = 0.09) {
  const n = pts.length;
  let area = 0;
  for (let i = 0; i < n; i++) area += pts[i][0] * pts[(i + 1) % n][1] - pts[(i + 1) % n][0] * pts[i][1];
  const sg = area > 0 ? -1 : 1;
  const inset = pts.map((p, i) => {
    const a = pts[(i - 1 + n) % n];
    const c = pts[(i + 1) % n];
    const e1 = [p[0] - a[0], p[1] - a[1]];
    const e2 = [c[0] - p[0], c[1] - p[1]];
    const l1 = Math.hypot(e1[0], e1[1]);
    const l2 = Math.hypot(e2[0], e2[1]);
    const n1 = [e1[1] / l1, -e1[0] / l1];
    const n2 = [e2[1] / l2, -e2[0] / l2];
    return [p[0] + sg * (n1[0] + n2[0]) * bev, p[1] + sg * (n1[1] + n2[1]) * bev];
  });
  const raw = roundShape(inset, rad.map((r) => Math.max(0, r - bev)), 4).getPoints();
  const dense = [];
  for (let i = 0; i < raw.length; i++) {
    const a = raw[i];
    const c = raw[(i + 1) % raw.length];
    const d = Math.hypot(c.x - a.x, c.y - a.y);
    if (d < 1e-6) continue;
    const k = Math.max(1, Math.round(d / 0.12));
    for (let j = 0; j < k; j++) dense.push([a.x + (c.x - a.x) * j / k, a.y + (c.y - a.y) * j / k]);
  }
  const depth = h - bev * 2;
  const g = extrude(polyShape(dense.map(([x, z]) => [x, -z])), depth, { bevel: bev, bevelSegs: 3, steps: Math.max(3, Math.round(depth / 0.12)), deg: 0 });
  g.rotateX(-PI / 2);
  g.translate(0, depth / 2 + bev, 0);
  return hedgeSkin(g, h, seed, amp);
}
function ladderGeo(b, o) {
  const z = o.z ?? 0;
  const halfAt = (y) => o.wb / 2 - (o.wb - o.wt) / 2 * (y / o.h);
  const tilt = Math.atan2((o.wb - o.wt) / 2, o.h);
  for (const s of [-1, 1]) {
    const len = o.h / Math.cos(tilt);
    b.add(rbox(o.rail[0], len, o.rail[1], Math.min(o.rail[0], o.rail[1]) * 0.25), o.railLook, { p: [s * halfAt(o.h / 2), o.h / 2, z], r: [0, 0, s * tilt] });
    if (o.feet) b.add(rbox(o.rail[0] * 1.3, 0.05, o.rail[1] * 1.4, 8e-3), o.feet, { p: [s * halfAt(0.02), 0.025, z] });
  }
  const ys = [];
  for (let y = o.first ?? o.pitch; y < o.h - 0.12; y += o.pitch) {
    const hw = halfAt(y) - o.rail[0] * 0.3;
    b.add(rod([-hw, y, z], [hw, y, z], o.rungR, o.rungR, 10), o.rungLook);
    if (o.marks !== false) b.mark(`rung${ys.length}`, [0, y, z + o.rungR], gripRot([1, 0, 0], [0, 0, 1]));
    ys.push(y);
  }
  return ys;
}
function lidBandShape(D, base, rise, e) {
  const pts = [[D + e, 0], [D + e, base]];
  for (let i = 1; i < 16; i++) {
    const a = i / 16 * PI;
    pts.push([D / 2 + Math.cos(a) * (D / 2 + e), base + Math.sin(a) * (rise + e)]);
  }
  pts.push([-e, base], [-e, 0], [0, 0], [0, base]);
  for (let i = 15; i >= 1; i--) {
    const a = i / 16 * PI;
    pts.push([D / 2 + Math.cos(a) * (D / 2), base + Math.sin(a) * rise]);
  }
  pts.push([D, base], [D, 0]);
  return polyShape(pts);
}
function lanternHead(b, bulb, frame, accent, s = 1) {
  const w0 = 0.16 * s;
  const w1 = 0.24 * s;
  const h = 0.36 * s;
  b.add(lathe([[0, 0], [0.07 * s, 0], [0.1 * s, 0.03 * s], [w0 * 0.75, 0.05 * s], [0, 0.05 * s]], 4, 30, PI / 4), frame);
  b.add(lathe([[w0 * 0.68, 0.05 * s], [w1 * 0.68, 0.05 * s + h]], 4, 0, PI / 4), "glass.clear");
  for (let i = 0; i < 4; i++) {
    const a = PI / 4 + i * PI / 2;
    b.add(rod([Math.sin(a) * w0 * 0.7, 0.05 * s, Math.cos(a) * w0 * 0.7], [Math.sin(a) * w1 * 0.7, 0.05 * s + h, Math.cos(a) * w1 * 0.7], 9e-3 * s, 9e-3 * s, 6), frame);
  }
  b.add(lathe([[w1 * 0.74, 0], [w1 * 0.74, 0.02 * s], [w1 * 0.1, 0.13 * s], [0, 0.14 * s]], 4, 30, PI / 4), frame, { p: [0, 0.05 * s + h, 0] });
  b.add(sphere(0.022 * s, 10, 8), accent, { p: [0, 0.05 * s + h + 0.15 * s, 0] });
  b.add(cyl(0.012 * s, 0.05 * s, 8), accent, { p: [0, 0.05 * s + h + 0.12 * s, 0] });
  const by = 0.05 * s + h * 0.45;
  bulb.add(lathe([[w0 * 0.6, 0.06 * s], [w1 * 0.6, 0.04 * s + h], [0, 0.04 * s + h]], 4, 0, PI / 4), lampGlow());
  bulb.add(lathe([[0, -0.07 * s], [0.035 * s, -0.04 * s], [0.045 * s, 0], [0.03 * s, 0.05 * s], [0, 0.08 * s]], 10, 60), lampGlow(), { p: [0, by, 0] });
  b.add(cyl(0.02 * s, 0.05 * s, 8), accent, { p: [0, 0.05 * s, 0] });
  return by;
}
function archGeo(w, h, depth, th) {
  const r = w / 2;
  const spring = h - r;
  const sh = new Shape();
  sh.moveTo(-r - th, 0);
  sh.lineTo(-r, 0);
  sh.lineTo(-r, spring);
  sh.absarc(0, spring, r, PI, 0, true);
  sh.lineTo(r, 0);
  sh.lineTo(r + th, 0);
  sh.lineTo(r + th, spring + r + th);
  sh.lineTo(-r - th, spring + r + th);
  sh.closePath();
  return extrude(sh, depth, { bevel: 0.015, curveSegs: 20 });
}
function spinParts(obj, names, axis, a) {
  for (const n of names) {
    const o = obj.getObjectByName(n);
    if (o) o.rotation[axis] = a;
  }
}
const lib39b = {
  treasureChest: {
    desc: "Pirate treasure chest, 0.8 x 0.5 m, 0.5 m tall: plank box with iron straps, brass lock plate and rivets, barrel lid hinged at the back (open state), red velvet lining and a heap of gold coins; lock marks the keyhole",
    category: "buildings",
    tags: ["chest", "treasure", "pirate", "loot", "escape room", "gold", "box", "lid"],
    slots: { wood: "wood.mid", iron: "metal.iron", brass: "metal.brass", lining: "fabric.velvet", gold: "metal.gold" },
    anchors: ["hinge", "inside", "lock", "top"],
    heroScale: 1,
    states: {
      open: {
        desc: "lid opening 0 (closed) .. 1 (open about 110 degrees); the lid part pivots on its back edge",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const l = obj.getObjectByName("lid");
          if (l) l.rotation.x = -1.92 * Number(v);
        }
      }
    },
    gallery: { open: { state: { open: 1 } } },
    build(c) {
      const b = c.b;
      const W = 0.8;
      const D = 0.5;
      const H = 0.32;
      const t = 0.03;
      const wood = c.m("wood");
      const iron = c.m("iron");
      const brass = c.m("brass");
      const ph = H / 4;
      for (let i = 0; i < 4; i++) {
        const y = ph * (i + 0.5);
        for (const s of [-1, 1]) {
          const fg = grain(rboxN(W, ph - 4e-3, t, 6e-3, 3, 1, 1), { axis: "x", strength: 0.14, seed: 3 + i * 2 + (s > 0 ? 0 : 1), ends: [-W / 2, W / 2] });
          b.add(fg, wood, { p: [0, y, s * (D / 2 - t / 2)] });
          const sg = grain(rboxN(t, ph - 4e-3, D - 2 * t, 6e-3, 1, 1, 2), { axis: "z", strength: 0.14, seed: 11 + i });
          b.add(sg, wood, { p: [s * (W / 2 - t / 2), y, 0] });
        }
      }
      b.add(rbox(W - 2 * t, 0.03, D - 2 * t, 4e-3), wood, { p: [0, 0.015, 0] });
      b.add(rbox(W - 2 * t - 0.01, 0.012, D - 2 * t - 0.01, 4e-3), c.m("lining"), { p: [0, 0.036, 0] });
      for (const sx of [-1, 1])
        for (const sz of [-1, 1]) {
          b.add(rbox(0.07, H + 4e-3, 8e-3, 3e-3), iron, { p: [sx * (W / 2 - 0.03), H / 2, sz * (D / 2 + 4e-3)] });
          b.add(rbox(8e-3, H + 4e-3, 0.07, 3e-3), iron, { p: [sx * (W / 2 + 4e-3), H / 2, sz * (D / 2 - 0.03)] });
          b.add(rbox(0.05, H + 4e-3, 8e-3, 3e-3), iron, { p: [sx * 0.24, H / 2, sz * (D / 2 + 4e-3)] });
          for (const y of [0.05, H / 2, H - 0.05]) b.add(sphere(7e-3, 6, 4), brass, { p: [sx * 0.24, y, sz * (D / 2 + 9e-3)] });
        }
      for (const sx of [-1, 1]) b.add(rbox(0.06, 0.02, D + 0.02, 6e-3), iron, { p: [sx * (W / 2 - 0.08), 0.01, 0] });
      b.add(rbox(0.1, 0.1, 0.012, 4e-3), brass, { p: [0, H - 0.07, D / 2 + 6e-3] });
      b.add(cyl(9e-3, 4e-3, 10).rotateX(PI / 2), "ink", { p: [0, H - 0.062, D / 2 + 0.012] });
      b.add(rbox(7e-3, 0.022, 4e-3, 2e-3), "ink", { p: [0, H - 0.078, D / 2 + 0.013] });
      b.mark("lock", [0, H - 0.07, D / 2 + 0.014]);
      const heap = blob([0.3, 0.1, 0.17], { seed: 4, amp: 0.25, detail: 1 });
      deform(heap, (v) => {
        v.y = Math.max(0, v.y);
      });
      b.add(faceted(heap), c.m("gold"), { p: [0, 0.04, 0] });
      const rnd = c.rnd;
      for (let i = 0; i < 9; i++) {
        const a = rnd() * TAU;
        const r = 0.08 + rnd() * 0.16;
        const x = Math.cos(a) * r * 1.3;
        const z = Math.sin(a) * r * 0.6;
        const top = 0.04 + 0.1 * Math.max(0, 1 - x * x / 0.09 - z * z / 0.029);
        b.add(cyl(0.02, 5e-3, 8), c.m("gold"), { p: [x, top + 4e-3, z], r: [rnd() * 0.6 - 0.3, 0, rnd() * 0.6 - 0.3] });
      }
      b.add(sphere(0.03, 6, 4), "lacquer.red", { p: [0.08, 0.135, 0.02] });
      b.add(sphere(0.024, 6, 4), "glow.interact", { p: [-0.12, 0.115, -0.03] });
      b.mark("inside", [0, 0.042, 0]);
      for (const sx of [-1, 1]) {
        b.add(cyl(0.012, 0.07, 10).rotateZ(PI / 2), iron, { p: [sx * 0.24 - 0.035, H, -D / 2 - 0.012] });
        b.add(rbox(0.05, 0.08, 6e-3, 2e-3), iron, { p: [sx * 0.24, H - 0.04, -D / 2 - 4e-3] });
      }
      const lid = b.part("lid", { p: [0, H, -D / 2] });
      const base = 0.05;
      const rise = 0.13;
      const prof = [[0, 0], [D, 0], [D, base]];
      for (let i = 1; i < 16; i++) {
        const a = i / 16 * PI;
        prof.push([D / 2 + Math.cos(a) * (D / 2), base + Math.sin(a) * rise]);
      }
      prof.push([0, base]);
      const lg = extrude(polyShape(prof), W - 0.012, { bevel: 6e-3, curveSegs: 16 });
      lg.rotateY(-PI / 2);
      tint(lg, (x) => 0.92 + 0.08 * Math.sin(x * 40));
      lid.add(lg, wood);
      const band = (x, w) => {
        const g = extrude(lidBandShape(D, base, rise, 8e-3), w, { bevel: 2e-3, bevelSegs: 1 });
        g.rotateY(-PI / 2);
        lid.add(g, iron, { p: [x, 0, 0] });
      };
      for (const sx of [-1, 1]) {
        band(sx * 0.24, 0.05);
        band(sx * (W / 2 - 0.025), 0.05);
        for (const a of [0.25, 0.5, 0.75]) lid.add(sphere(7e-3, 6, 4), brass, { p: [sx * 0.24, base + Math.sin(a * PI) * (rise + 0.012), D / 2 + Math.cos(a * PI) * (D / 2 + 0.012)] });
      }
      lid.add(rbox(0.05, 0.085, 0.01, 4e-3), brass, { p: [0, 0, D + 0.017] });
      lid.add(torus(0.012, 4e-3, 6, 12), brass, { p: [0, -0.03, D + 0.024] });
      lid.mark("hinge", [0, 0, 0]);
      lid.mark("top", [0, base + rise + 6e-3, D / 2]);
    }
  },
  safe: {
    desc: "Floor safe, 0.6 x 0.6 m, 0.76 m tall: armoured steel body on feet, hinged door (open state) with a combination dial (dial state 0..99), three-spoke handle and brass trim; shelf, gold bars and cash inside",
    category: "buildings",
    tags: ["safe", "vault", "heist", "combination", "lock", "bank", "safe cracker", "escape room"],
    slots: { body: "paint.dark", trim: "metal.brass", steel: "metal.steel", dial: "metal.chrome", gold: "metal.gold" },
    anchors: ["dial", "hinge", "inside", "handle", "top"],
    heroScale: 1,
    states: {
      open: {
        desc: "door swing 0 (shut) .. 1 (open about 100 degrees); the door part pivots on its left hinge edge",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const d = obj.getObjectByName("door");
          if (d) d.rotation.y = -1.75 * Number(v);
        }
      },
      dial: {
        desc: "combination dial number 0..99 under the index mark (rotates the dialKnob part)",
        default: 0,
        range: [0, 99],
        apply: (obj, v) => {
          const k = obj.getObjectByName("dialKnob");
          if (k) k.rotation.z = Number(v) / 100 * TAU;
        }
      }
    },
    gallery: { open: { state: { open: 1, dial: 37 } } },
    build(c) {
      const b = c.b;
      const W = 0.6;
      const D = 0.6;
      const y0 = 0.04;
      const Hb = 0.72;
      const t = 0.06;
      const body = c.m("body");
      const trim = c.m("trim");
      const steel = c.m("steel");
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cyl(0.03, y0, 12, 0.026), "rubber.black", { p: [sx * (W / 2 - 0.06), 0, sz * (D / 2 - 0.06)] });
      const r = 0.02;
      b.add(rbox(W, Hb, t, r), body, { p: [0, y0 + Hb / 2, -D / 2 + t / 2] });
      for (const s of [-1, 1]) b.add(rbox(t, Hb, D, r), body, { p: [s * (W / 2 - t / 2), y0 + Hb / 2, 0] });
      b.add(rbox(W, t, D, r), body, { p: [0, y0 + Hb - t / 2, 0] });
      b.add(rbox(W, t, D, r), body, { p: [0, y0 + t / 2, 0] });
      const iw = W - 2 * t;
      const ih = Hb - 2 * t;
      b.add(rbox(iw, ih, 6e-3, 2e-3), steel, { p: [0, y0 + Hb / 2, -D / 2 + t + 3e-3] });
      b.add(rbox(iw - 4e-3, 0.012, D - t - 0.1, 3e-3), steel, { p: [0, y0 + t + ih * 0.5, -0.02] });
      const bar = () => lathe([[0.04, 0], [0.032, 0.035], [0, 0.035]], 4, 0, PI / 4).scale(1.2, 1, 0.55);
      for (let i = 0; i < 3; i++) b.add(bar(), c.m("gold"), { p: [-0.1 + i * 0.1, y0 + t, 0] });
      b.add(bar(), c.m("gold"), { p: [-0.05, y0 + t + 0.035, 0] });
      for (let i = 0; i < 3; i++) {
        const p = [-0.07 + i * 0.07, y0 + t + ih * 0.5 + 0.026 + i * 2e-3, -0.06 + i % 2 * 0.02];
        b.add(rbox(0.15, 0.04, 0.07, 4e-3), "paper.money", { p, r: [0, i * 0.2 - 0.2, 0] });
        b.add(rbox(0.03, 0.042, 0.072, 2e-3), "paper.kraft", { p, r: [0, i * 0.2 - 0.2, 0] });
      }
      b.mark("inside", [0, y0 + t, 0]);
      b.add(rbox(W + 6e-3, 0.02, 0.012, 4e-3), trim, { p: [0, y0 + Hb - 0.01, D / 2 - 4e-3] });
      b.add(rbox(W + 0.012, 0.035, D + 0.012, 8e-3), trim, { p: [0, y0 + 0.0175, 0] });
      for (const s of [-1, 1]) b.add(rbox(4e-3, Hb - 0.12, D - 0.12, 2e-3), trim, { p: [s * (W / 2 + 1e-3), y0 + Hb / 2, 0] });
      for (const s of [-1, 1]) b.add(rbox(6e-3, Hb - 0.16, D - 0.16, 2e-3), body, { p: [s * (W / 2 + 2e-3), y0 + Hb / 2, 0] });
      b.add(rbox(W - 0.12, 4e-3, 6e-3, 2e-3), trim, { p: [0, y0 + Hb + 1e-3, D / 2 - 0.06] });
      const hx = -iw / 2;
      const hz = D / 2 + 0.012;
      for (const yy of [0.18, 0.62]) b.add(cyl(0.016, 0.1, 12), steel, { p: [hx - 6e-3, y0 + yy - 0.05, hz] });
      const door = b.part("door", { p: [hx, y0 + t + 3e-3, hz] });
      const dw = iw - 8e-3;
      const dh = ih - 6e-3;
      const dt = 0.075;
      door.add(rbox(dw, dh, dt, 0.012), body, { p: [dw / 2, dh / 2, -dt / 2 + 4e-3] });
      const fi = 0.035;
      for (const [w, h, x, y] of [
        [dw - fi * 2, 8e-3, dw / 2, fi],
        [dw - fi * 2, 8e-3, dw / 2, dh - fi],
        [8e-3, dh - fi * 2, fi, dh / 2],
        [8e-3, dh - fi * 2, dw - fi, dh / 2]
      ])
        door.add(rbox(w, h, 6e-3, 2e-3), trim, { p: [x, y, 5e-3] });
      const dc = [dw / 2, dh * 0.64, 6e-3];
      door.add(cyl(0.085, 0.01, 32).rotateX(PI / 2), steel, { p: dc });
      door.add(cbox(0.012, 0.022, 8e-3), trim, { p: [dc[0], dc[1] + 0.095, dc[2] + 4e-3] });
      const knob = door.part("dialKnob", { p: [dc[0], dc[1], dc[2] + 0.01] });
      knob.add(cyl(0.075, 0.014, 40).rotateX(PI / 2), c.m("dial"));
      for (let i = 0; i < 50; i++) {
        const a = PI / 2 + i / 50 * TAU;
        const L = i % 5 === 0 ? 0.018 : 9e-3;
        knob.add(cbox(3e-3, L, 3e-3), "ink", { p: [Math.cos(a) * (0.068 - L / 2), Math.sin(a) * (0.068 - L / 2), 0.015], r: [0, 0, a - PI / 2] });
      }
      knob.add(lathe([[0.042, 0], [0.042, 0.02], [0.036, 0.032], [0, 0.036]], 28, 40).rotateX(PI / 2), "paint.dark", { p: [0, 0, 0.014] });
      knob.add(cbox(6e-3, 0.03, 6e-3), trim, { p: [0, 0.02, 0.048] });
      knob.mark("dial", [0, 0, 0.05]);
      const hc = [dw / 2, dh * 0.3, 6e-3];
      door.add(cyl(0.03, 0.03, 16).rotateX(PI / 2), trim, { p: hc });
      for (let i = 0; i < 3; i++) {
        const a = PI / 2 + i / 3 * TAU;
        const e = [hc[0] + Math.cos(a) * 0.1, hc[1] + Math.sin(a) * 0.1, hc[2] + 0.03];
        door.add(rod([hc[0], hc[1], hc[2] + 0.03], e, 9e-3, 8e-3, 8), trim);
        door.add(sphere(0.018, 12, 8), trim, { p: e });
      }
      door.mark("handle", [hc[0], hc[1], hc[2] + 0.05]);
      for (const yy of [0.15, 0.5, 0.85]) door.add(cyl(0.012, 0.03, 10).rotateZ(-PI / 2), steel, { p: [dw - 5e-3, dh * yy, -0.03] });
      door.mark("hinge", [0, 0, 0]);
      b.mark("top", [0, y0 + Hb, 0]);
    }
  },
  fenceSegment: {
    desc: "Fence segment 2 m long (snap end to end with mount0 / mount1): white picket, velvet rope + brass stanchions, clipped hedge, wrought-iron railing or padded outfield (home-run) wall",
    category: "buildings",
    tags: ["fence", "picket", "rope barrier", "stanchion", "hedge", "railing", "outfield wall", "home run", "garden", "queue"],
    variants: ["picket", "rope", "hedge", "metal", "padded"],
    slots: { main: "paint.white", accent: "paint.primary", metal: "metal.iron", rope: "fabric.velvet", brass: "metal.brass", leaf: "foliage.dark" },
    anchors: ["mount0", "mount1", "top"],
    gallery: { rope: { variant: "rope" }, hedge: { variant: "hedge" }, metal: { variant: "metal" }, padded: { variant: "padded" } },
    build(c) {
      const b = c.b;
      const L = 2;
      let top = 0.9;
      if (c.variant === "rope") {
        const h = 0.95;
        top = h + 0.06;
        const brass = c.m("brass");
        for (const s of [-1, 1]) {
          const x = s * L / 2;
          b.add(lathe([[0, 0], [0.17, 0], [0.17, 0.02], [0.12, 0.04], [0.04, 0.06], [0, 0.06]], 24, 40), "metal.dark", { p: [x, 0, 0] });
          b.add(torus(0.165, 9e-3, 6, 32).rotateX(PI / 2), brass, { p: [x, 0.016, 0] });
          b.add(lathe([[0, 0], [0.05, 0], [0.05, 0.02], [0.034, 0.05], [0.028, 0.07], [0, 0.07]], 16, 40), brass, { p: [x, 0.05, 0] });
          b.add(cyl(0.026, h - 0.12, 14), brass, { p: [x, 0.12, 0] });
          b.add(lathe([[0, 0], [0.034, 0], [0.04, 0.02], [0, 0.02]], 16, 40), brass, { p: [x, h - 0.02, 0] });
          b.add(sphere(0.042, 16, 12), brass, { p: [x, h + 0.035, 0] });
          b.add(torus(0.018, 6e-3, 6, 12), brass, { p: [x - s * 0.05, h + 0.02, 0] });
          b.add(cyl(0.022, 0.05, 12).rotateZ(PI / 2), brass, { p: [x - s * 0.085, h + 0.02, 0] });
        }
        rope(b, { a: [-L / 2 + 0.11, h + 0.02, 0], b: [L / 2 - 0.11, h + 0.02, 0], sag: 0.22, r: 0.018, look: c.m("rope") });
        for (const s of [-1, 1]) b.add(torus(0.017, 55e-4, 6, 12).rotateX(PI / 2), brass, { p: [s * L / 2 - s * 0.066, h + 0.02, 0] });
      } else if (c.variant === "hedge") {
        top = 1.12;
        const hl = L / 2 - 0.01;
        b.at({ p: [0, 0.16, 0] }).add(hedgePlan([[-hl, -0.24], [hl, -0.24], [hl, 0.24], [-hl, 0.24]], [0, 0, 0, 0], 0.96, c.seed % 97, 0.03, 0.12), c.m("leaf"));
        b.add(rbox(L, 0.2, 0.62, 0.015), "wood.dark", { p: [0, 0.1, 0] });
        b.add(rbox(L + 0.03, 0.035, 0.66, 0.01), "wood.mid", { p: [0, 0.2, 0] });
        b.add(rbox(L - 0.06, 0.02, 0.54, 6e-3), "soil", { p: [0, 0.205, 0] });
        for (const x of [-L / 2 + 0.2, 0, L / 2 - 0.2]) for (const z of [-1, 1]) b.add(rbox(0.06, 0.16, 0.012, 3e-3), "wood.mid", { p: [x, 0.09, z * 0.312] });
        for (let i = 0; i < 7; i++) {
          const x = -L / 2 + 0.2 + c.rnd() * (L - 0.4);
          const z = (c.rnd() < 0.5 ? -1 : 1) * 0.235;
          b.add(blob(0.026, { seed: 9 + i, amp: 0.25, detail: 1 }), "foliage.flower", { p: [x, 0.5 + c.rnd() * 0.5, z] });
        }
      } else if (c.variant === "metal") {
        const h = 1.1;
        top = h;
        const metal = c.m("metal");
        const pw = 0.08;
        const inner = L - pw;
        for (const s of [-1, 1]) {
          b.add(rbox(pw, h + 0.12, pw, 0.01), metal, { p: [s * L / 2, (h + 0.12) / 2, 0] });
          b.add(rbox(0.11, 0.04, 0.11, 0.01), metal, { p: [s * L / 2, h + 0.14, 0] });
          b.add(sphere(0.05, 14, 10), c.m("brass"), { p: [s * L / 2, h + 0.2, 0] });
          b.add(rbox(0.14, 0.03, 0.14, 8e-3), metal, { p: [s * L / 2, 0.015, 0] });
        }
        const yb = 0.12;
        const ym = h * 0.66;
        const yt = h * 0.92;
        for (const y of [yb, ym, yt]) b.add(rbox(inner, 0.035, 0.024, 6e-3), metal, { p: [0, y, 0] });
        const n = 16;
        const bar = (L - pw) / n;
        const bars = [];
        const tips = [];
        for (let i = 1; i < n; i++) {
          const x = -inner / 2 + i * bar;
          bars.push(rbox(0.016, h - 0.04, 0.016, 3e-3).translate(x, 0.04 + (h - 0.04) / 2, 0));
          tips.push(lathe([[0, 0], [0.02, 0], [7e-3, 0.05], [0, 0.075]], 4, 0, PI / 4).translate(x, h, 0));
        }
        b.add(merge(bars, false), metal);
        b.add(merge(tips, false), c.m("brass"));
        const scrolls = [];
        const rr = bar * 0.36;
        const ky = ((yt - ym) / 2 - 0.012) / (2 * rr);
        for (let i = 0; i < n; i++) {
          const cx = -inner / 2 + (i + 0.5) * bar;
          const cy = (ym + yt) / 2;
          const up = [];
          for (let k = 0; k <= 16; k++) {
            const u = k / 16;
            const ang = -PI / 2 + u * 2.3 * PI;
            const r = rr * (1 - 0.7 * u);
            up.push([cx + Math.cos(ang) * r, cy + (rr + Math.sin(ang) * r) * ky, 0]);
          }
          const pts = [...up.slice(1).reverse().map(([x, y]) => [2 * cx - x, 2 * cy - y, 0]), ...up];
          scrolls.push(sweep(pts, 55e-4, { seg: 32, radial: 5 }));
        }
        b.add(merge(scrolls, false), metal);
      } else if (c.variant === "padded") {
        const h = 2.4;
        top = h;
        const pad = c.m("accent", "paint.secondary");
        const steel = c.m("metal", "metal.dark");
        b.add(rbox(L, h - 0.02, 0.04, 0.01), "wood.dark", { p: [0, (h - 0.02) / 2, -0.02] });
        const np = 5;
        const pw = L / np;
        for (let i = 0; i < np; i++) b.add(rboxN(pw - 0.012, h - 0.3, 0.1, 0.04, 2, 4, 1), pad, { p: [-L / 2 + pw * (i + 0.5), 0.1 + (h - 0.3) / 2, 0.05] });
        b.add(rbox(L, 0.18, 0.12, 0.03), "paint.accent", { p: [0, h - 0.11, 0.04] });
        b.add(rboxN(L + 0.02, 0.07, 0.2, 0.034, 4, 1, 1), "paint.accent", { p: [0, h - 5e-3, 0] });
        b.add(rbox(L + 0.02, 0.025, 0.13, 8e-3), "paint.white", { p: [0, h - 0.2 - 0.0125, 0.045] });
        b.add(rbox(L, 0.1, 0.11, 0.015), "paint.dark", { p: [0, 0.05, 0.045] });
        digits(b.at({ p: [0, 1.25, 0.103] }), "400", 0.5, "paint.white", 6e-3);
        for (const x of [-L / 2 + 0.08, 0, L / 2 - 0.08]) {
          b.add(rbox(0.08, h, 0.1, 8e-3), steel, { p: [x, h / 2, -0.09] });
          b.add(rbox(0.2, 0.012, 0.22, 4e-3), steel, { p: [x, 6e-3, -0.11] });
          b.add(rbox(0.07, 0.07, Math.hypot(h * 0.6, 0.62), 8e-3), steel, { p: [x, h * 0.3 + 0.02, -0.14 - 0.31], r: [Math.atan2(h * 0.6, 0.62), 0, 0] });
          b.add(rbox(0.06, 0.05, 0.62, 8e-3), steel, { p: [x, 0.04, -0.45] });
          b.add(rbox(0.24, 0.016, 0.24, 4e-3), steel, { p: [x, 8e-3, -0.74] });
          b.add(rbox(0.08, 0.1, 0.08, 8e-3), steel, { p: [x, 0.06, -0.74] });
        }
        for (const y of [0.5, h - 0.4]) b.add(rbox(L, 0.06, 0.04, 8e-3), steel, { p: [0, y, -0.06] });
      } else {
        const h = 0.9;
        top = h;
        const main = c.m("main");
        const pw = 0.09;
        const inner = L - pw;
        for (const s of [-1, 1]) {
          b.add(rbox(pw, h + 0.05, pw, 0.012), main, { p: [s * L / 2, (h + 0.05) / 2, 0] });
          b.add(rbox(0.11, 0.025, 0.11, 6e-3), main, { p: [s * L / 2, h + 0.0625, 0] });
          b.add(lathe([[0.05, 0], [0.05, 0.02], [0, 0.07]], 4, 0, PI / 4), "wood.mid", { p: [s * L / 2, h + 0.075, 0] });
        }
        for (const y of [h * 0.3, h * 0.75]) b.add(rbox(inner, 0.07, 0.03, 6e-3), main, { p: [0, y, -5e-3] });
        b.add(rbox(inner, 0.14, 0.03, 6e-3), "wood.dark", { p: [0, 0.07, -5e-3] });
        const n = 14;
        const sh = new Shape();
        sh.moveTo(-0.04, 0);
        sh.lineTo(0.04, 0);
        sh.lineTo(0.04, h - 0.2);
        sh.lineTo(0, h - 0.14);
        sh.lineTo(-0.04, h - 0.2);
        sh.closePath();
        const pk = [];
        for (let i = 0; i < n; i++) pk.push(extrude(sh, 0.018, { bevel: 3e-3 }).translate(-inner / 2 + (i + 0.5) * (inner / n), 0.14, 0.022));
        b.add(merge(pk, false), main);
      }
      b.mark("mount0", [-L / 2, 0, 0], [0, -PI / 2, 0]);
      b.mark("mount1", [L / 2, 0, 0], [0, PI / 2, 0]);
      b.mark("top", [0, top, 0]);
    }
  },
  hedgeWall: {
    desc: "Hedge-maze wall piece on a 2 m grid, 1.8 m tall, 0.6 m thick: clipped flat-shaded hedge on a soil and stone curb, straight, corner (arms +X and +Z) or T (arms -X, +X, +Z); snap with mountN at arm ends",
    category: "buildings",
    tags: ["hedge", "maze", "garden", "wall", "labyrinth", "boxwood", "topiary"],
    variants: ["straight", "corner", "T"],
    slots: { leaf: "foliage.dark", light: "foliage.leaf", curb: "stone.light", flower: "foliage.flower" },
    anchors: ["mount0", "mount1", "top"],
    gallery: { corner: { variant: "corner" }, T: { variant: "T" } },
    build(c) {
      const b = c.b;
      const H = 1.8;
      const T = 0.6;
      const half = 1;
      const w = T / 2;
      const plan = (o) => {
        const ww = w + o;
        if (c.variant === "corner")
          return { pts: [[-ww, -ww], [half, -ww], [half, ww], [ww, ww], [ww, half], [-ww, half]], rad: [0.16 + o, 0, 0, 0.05, 0, 0] };
        if (c.variant === "T")
          return { pts: [[-half, -ww], [half, -ww], [half, ww], [ww, ww], [ww, half], [-ww, half], [-ww, ww], [-half, ww]], rad: [0, 0, 0, 0.05, 0, 0, 0.05, 0] };
        return { pts: [[-half, -ww], [half, -ww], [half, ww], [-half, ww]], rad: [0, 0, 0, 0] };
      };
      const seed = c.seed % 97;
      const hh = H - 0.12;
      const hp = plan(-0.02);
      b.at({ p: [0, 0.12, 0] }).add(hedgePlan(hp.pts, hp.rad, hh, seed, 0.03, 0.1), c.m("leaf"));
      const cp = plan(0.1);
      b.add(flat(cp.pts, 0.14, 0.012), c.m("curb"));
      const sp = plan(0.035);
      b.add(flat(sp.pts, 0.15, 6e-3), "soil");
      const rnd = c.rnd;
      const spans = c.variant === "corner" ? [{ x0: -w, x1: half, axis: "x" }, { x0: w, x1: half, axis: "z" }] : c.variant === "T" ? [{ x0: -half, x1: half, axis: "x" }, { x0: w, x1: half, axis: "z" }] : [{ x0: -half, x1: half, axis: "x" }];
      for (const sp2 of spans) {
        const nf = Math.round((sp2.x1 - sp2.x0) * 3);
        for (let i = 0; i < nf; i++) {
          const u = sp2.x0 + 0.1 + rnd() * (sp2.x1 - sp2.x0 - 0.2);
          const side = sp2.axis === "x" ? c.variant === "straight" || !c.variant ? rnd() < 0.5 ? -1 : 1 : -1 : rnd() < 0.5 ? -1 : 1;
          const y = 0.5 + rnd() * (hh - 0.5);
          const off = w - 0.01;
          b.add(blob(0.028, { seed: seed + i, amp: 0.25, detail: 1 }), c.m("flower"), { p: sp2.axis === "x" ? [u, y, side * off] : [side * off, y, u] });
        }
      }
      const ends = c.variant === "corner" ? [[half, 0, 0], [0, 0, half]] : c.variant === "T" ? [[-half, 0, 0], [half, 0, 0], [0, 0, half]] : [[-half, 0, 0], [half, 0, 0]];
      ends.forEach((e, i) => b.mark(`mount${i}`, e, aim([Math.sign(e[0]), 0, Math.sign(e[2])])));
      b.mark("top", [0, H, 0]);
    }
  },
  stairsRailing: {
    desc: "Staircase with handrails: straight flight (10 steps, 1.8 m rise, painted risers, oak treads, iron balusters) or lighthouse spiral (one full turn, 3.2 m, iron treads on a central column, brass helix handrail); marks bottom and top",
    category: "buildings",
    tags: ["stairs", "staircase", "steps", "railing", "banister", "spiral", "lighthouse", "climb"],
    variants: ["straight", "spiral"],
    slots: { riser: "paint.white", tread: "wood.mid", rail: "wood.dark", metal: "metal.dark", brass: "metal.brass" },
    anchors: ["bottom", "top"],
    gallery: { spiral: { variant: "spiral" } },
    build(c) {
      const b = c.b;
      const metal = c.m("metal");
      if (c.variant === "spiral") {
        const N = 16;
        const rise2 = 0.2;
        const R = 0.95;
        const rc = 0.1;
        const da = TAU / N;
        const top = N * rise2;
        b.add(cyl(rc, top + 0.95, 16), metal);
        b.add(cyl(0.25, 0.04, 20), metal);
        b.add(sphere(rc * 1.3, 14, 10), c.m("brass"), { p: [0, top + 0.98, 0] });
        const rail = [];
        const span = da * 1.08;
        for (let i = 0; i < N; i++) {
          const a02 = i * da;
          const y = (i + 1) * rise2;
          const step = b.at({ p: [0, y - 0.05, 0], r: [0, a02, 0] });
          const pts = [];
          for (let k = 0; k <= 6; k++) {
            const a = k / 6 * span;
            pts.push([Math.sin(a) * R, Math.cos(a) * R]);
          }
          pts.push([Math.sin(span) * rc * 0.9, Math.cos(span) * rc * 0.9], [0, rc * 0.9]);
          const tg = flat(pts, 0.05, 6e-3);
          tint(tg, (x, _y, z) => 0.92 + 0.08 * Math.sin((x + z) * 60));
          step.add(tg, i === N - 1 ? c.m("tread") : metal);
          step.add(rod([Math.sin(span / 2) * rc, -0.12, Math.cos(span / 2) * rc], [Math.sin(span / 2) * R * 0.85, -5e-3, Math.cos(span / 2) * R * 0.85], 0.012, 0.01, 6), metal);
          const bx = Math.sin(span / 2) * (R - 0.05);
          const bz = Math.cos(span / 2) * (R - 0.05);
          step.add(rod([bx, 0.05, bz], [bx, 0.95, bz], 0.011, 0.011, 6), metal);
          const ang = a02 + span / 2;
          rail.push([Math.sin(ang) * (R - 0.05), y + 0.9, Math.cos(ang) * (R - 0.05)]);
        }
        const a0 = -0.15;
        const start = [Math.sin(a0) * (R - 0.05), 0, Math.cos(a0) * (R - 0.05)];
        rail.unshift([start[0], 0.95, start[2]]);
        b.add(sweep(rail, 0.024, { seg: 96, radial: 10, caps: "round" }), c.m("brass"));
        b.add(rod(start, rail[0], 0.022, 0.022, 10), metal);
        b.add(cyl(0.05, 0.02, 12), metal, { p: start });
        b.mark("bottom", [Math.sin(da / 2) * R * 0.55, 0, Math.cos(da / 2) * R * 0.55 + 0.25]);
        const la = (N - 1) * da + span / 2;
        b.mark("top", [Math.sin(la) * R * 0.55, top, Math.cos(la) * R * 0.55]);
        return;
      }
      const n = 10;
      const rise = 0.18;
      const run = 0.28;
      const w = 1;
      const z0 = n * run / 2;
      const sb = b.at({ p: [0, 0, z0] });
      for (let i = 0; i < n; i++) {
        const hgt = rise * (i + 1) - 0.03;
        sb.add(rboxN(w, hgt, run, 6e-3, 2, 1, 1), c.m("riser"), { p: [0, hgt / 2, -run * (i + 0.5)] });
        sb.add(rbox(w + 0.02, 0.03, run + 0.03, 8e-3), c.m("tread"), { p: [0, rise * (i + 1) - 0.015, -run * (i + 0.5) + 0.015] });
      }
      for (const s of [-1, 1]) {
        const sh = new Shape();
        sh.moveTo(0.03, 0);
        sh.lineTo(n * run, n * rise - 0.15);
        sh.lineTo(n * run, n * rise + 0.1);
        sh.lineTo(0.03, 0.25);
        sh.closePath();
        const g = extrude(sh, 0.05, { bevel: 6e-3 });
        g.rotateY(PI / 2);
        sb.add(g, c.m("rail"), { p: [s * (w / 2 + 0.035), 0, 0] });
      }
      const railH = 0.9;
      for (const s of [-1, 1]) {
        const x = s * (w / 2 + 0.035);
        for (let i = 0; i < n; i++) {
          const z = -run * (i + 0.5);
          sb.add(rod([x, rise * (i + 0.5) + 0.12, z], [x, rise * (i + 0.5) + railH, z], 0.011, 0.011, 6), metal);
        }
        sb.add(rbox(0.09, railH + 0.12, 0.09, 0.012), c.m("rail"), { p: [x, (railH + 0.12) / 2, -0.06] });
        sb.add(sphere(0.055, 12, 8), c.m("brass"), { p: [x, railH + 0.16, -0.06] });
        sb.add(rbox(0.09, railH + 0.12, 0.09, 0.012), c.m("rail"), { p: [x, n * rise + (railH + 0.12) / 2 - 0.05, -n * run + 0.05] });
        sb.add(sphere(0.055, 12, 8), c.m("brass"), { p: [x, n * rise + railH + 0.11, -n * run + 0.05] });
        sb.add(rod([x, railH * 0.95 + 0.05, -0.06], [x, n * rise + railH * 0.95 - 0.05, -n * run + 0.05], 0.028, 0.028, 12), c.m("rail"));
      }
      b.mark("bottom", [0, 0, z0 + 0.15]);
      b.mark("top", [0, n * rise, -z0 + run / 2]);
    }
  },
  portalDoorway: {
    desc: "Magic / sci-fi portal doorway, 2.75 m tall: ring of 14 tapered wedge voussoirs and a large keystone with glowing carved runes, socketed into a stepped plinth, glowing inner rim and a funnel vortex (active state; spin the swirl part with rotation.z); opening marks the portal plane (+Z out)",
    category: "buildings",
    tags: ["portal", "gate", "stargate", "vortex", "teleport", "doorway", "magic", "recycling portal", "mr portal"],
    slots: { stone: "stone.dark", trim: "stone.light", glow: "glow.interact", core: "paint.dark" },
    anchors: ["opening", "top", "standOn"],
    heroScale: 1,
    states: {
      active: {
        desc: "vortex on (swirl visible, runes and rim glowing) or off (empty opening, runes and rim dimmed)",
        default: true,
        apply: (obj, v) => {
          const s = obj.getObjectByName("swirl");
          if (s) s.visible = !!v;
          setMat(obj, "runes", v ? "glow.interact" : M(2906726, "lit"));
        }
      }
    },
    gallery: { off: { state: { active: false } } },
    build(c) {
      const b = c.b;
      const R = 0.85;
      const RW = 0.36;
      const Ro = R + RW;
      const cy = 0.3 + Ro - 0.1;
      const D = 0.42;
      const stone = c.m("stone");
      const trim = c.m("trim");
      const rnd = c.rnd;
      b.add(rbox(2.8, 0.15, 1.5, 0.03), trim, { p: [0, 0.075, 0] });
      b.add(rbox(2.5, 0.15, 1.1, 0.03), stone, { p: [0, 0.225, 0] });
      b.mark("standOn", [0, 0.3, 0.45]);
      for (const s of [-1, 1]) b.add(rbox(0.46, 0.34, 0.56, 0.03), trim, { p: [s * 0.62, 0.47, 0] });
      const n = 14;
      const step = TAU / n;
      const runes = b.part("runes");
      const wedge = (a0, a1, ri, ro, depth) => {
        const pts = [];
        const k = 6;
        for (let j = 0; j <= k; j++) {
          const t = a0 + (a1 - a0) * j / k;
          pts.push([Math.cos(t) * ro, Math.sin(t) * ro]);
        }
        for (let j = k; j >= 0; j--) {
          const t = a0 + (a1 - a0) * j / k;
          pts.push([Math.cos(t) * ri, Math.sin(t) * ri]);
        }
        return extrude(polyShape(pts), depth - 0.03, { bevel: 0.015, bevelSegs: 1 });
      };
      for (let i = 0; i < n; i++) {
        const a = PI / 2 + i * step;
        const key = i === 0;
        const half = key ? step * 0.62 : step / 2 - 0.012;
        const jit = key ? 0 : (rnd() - 0.5) * 0.06;
        const ro = key ? Ro + 0.14 : Ro * (1 + jit * 0.25);
        const dep = key ? D + 0.08 : D * (1 + jit * 0.5);
        const a0 = a - half + (i === 1 ? step * 0.12 + 4e-3 : 0);
        const a1 = a + half - (i === n - 1 ? step * 0.12 + 4e-3 : 0);
        b.add(wedge(a0, a1, R, ro, dep), key ? trim : i % 2 ? stone : trim, { p: [0, cy, 0] });
        const rm = (R + ro) / 2;
        const gp = [Math.cos(a) * rm, cy + Math.sin(a) * rm, dep / 2 - 4e-3];
        const gs = key ? 0.13 : 0.085;
        runes.add(cbox(gs * 0.22, gs, 0.016), c.m("glow"), { p: gp, r: [0, 0, a + i % 3 * 0.5] });
        runes.add(cbox(gs * 0.7, gs * 0.2, 0.016), c.m("glow"), { p: [gp[0], gp[1], gp[2] + 1e-3], r: [0, 0, a + (i % 2 ? 0.6 : -0.3)] });
      }
      b.add(rbox(0.8, 0.12, 0.5, 0.03), stone, { p: [0, 0.36, 0] });
      for (const z of [-0.12, 0.12]) runes.add(torus(R - 0.03, 0.03, 8, 64), c.m("glow"), { p: [0, cy, z] });
      const sw = b.part("swirl", { p: [0, cy, 0] });
      const fun = lathe([[0, -0.1], [0.25, -0.06], [0.6, -0.02], [R - 0.02, 0]], 48, 40);
      fun.rotateX(PI / 2);
      sw.add(fun, c.m("core"));
      const funF = lathe([[R - 0.02, 0], [0.6, -0.02], [0.25, -0.06], [0, -0.1]], 48, 40);
      funF.rotateX(PI / 2);
      sw.add(funF, c.m("core"), { p: [0, 0, 2e-3] });
      for (let k = 0; k < 6; k++) {
        const pts = [];
        for (let j = 0; j <= 20; j++) {
          const t = j / 20;
          const a = k / 6 * TAU + t * 3.2;
          const r = 0.06 + t * (R - 0.14);
          const zf = -0.1 + 0.1 * Math.min(1, r / (R - 0.02)) + 0.012;
          pts.push([Math.cos(a) * r, Math.sin(a) * r, zf]);
        }
        const g = sweep(pts, (t) => 0.012 + 0.03 * t, { seg: 32, radial: 6, caps: "round" });
        sw.add(g, k % 2 ? c.m("glow") : M(13073919, "glow"));
      }
      sw.add(sphere(0.07, 12, 8).scale(1, 1, 0.4), "glow.warm", { p: [0, 0, -0.08] });
      b.mark("opening", [0, cy, 0]);
      b.mark("top", [0, cy + Ro + 0.14, 0]);
    }
  },
  treePlatform: {
    desc: "Raised wooden platform, 2 x 2 m deck at 2.2 m on four posts with knee braces, rope railing on three sides and a ladder at the front (zipline / tightrope start); tree variant has a trunk through the deck and a canopy",
    category: "buildings",
    tags: ["platform", "tree house", "deck", "zipline", "tightrope", "lookout", "tower", "scaffold"],
    variants: ["posts", "tree"],
    slots: { deck: "wood.light", post: "wood.dark", rope: "straw", metal: "metal.iron", leaf: "foliage.leaf" },
    anchors: ["top", "edge", "standOn"],
    gallery: { tree: { variant: "tree" } },
    build(c) {
      const b = c.b;
      const S = 2;
      const Hd = 2.2;
      const post = c.m("post");
      const metal = c.m("metal");
      const h = S / 2 - 0.06;
      for (const sx of [-1, 1])
        for (const sz of [-1, 1]) {
          b.add(rboxN(0.12, Hd + 1.05, 0.12, 0.015, 1, 6, 1), post, { p: [sx * h, (Hd + 1.05) / 2, sz * h] });
          b.add(rbox(0.16, 0.05, 0.16, 0.012), post, { p: [sx * h, Hd + 1.075, sz * h] });
          b.add(rod([sx * h, Hd - 0.65, sz * h], [sx * (h - 0.5), Hd - 0.1, sz * h], 0.035, 0.035, 6), post);
          b.add(rod([sx * h, Hd - 0.65, sz * h], [sx * h, Hd - 0.1, sz * (h - 0.5)], 0.035, 0.035, 6), post);
          for (const y of [Hd - 0.18, Hd - 0.55]) b.add(cyl(0.014, 0.012, 8).rotateX(PI / 2), metal, { p: [sx * h, y, sz * (h + 0.06)] });
        }
      for (const sz of [-1, 1]) b.add(rbox(S, 0.16, 0.08, 0.012), post, { p: [0, Hd - 0.12, sz * (h - 0.1)] });
      for (const sx of [-1, 1]) b.add(rbox(0.08, 0.16, S, 0.012), post, { p: [sx * (h - 0.1), Hd - 0.12, 0] });
      const nb = 13;
      for (let i = 0; i < nb; i++) {
        const z = -S / 2 + S / nb * (i + 0.5);
        plank(b.at({ p: [0, Hd - 0.04, z] }), { len: S + 0.08, w: S / nb - 8e-3, t: 0.04, look: c.m("deck"), seed: i * 3 + 1, wear: 0.4 });
      }
      const yT = Hd + 0.95;
      const yM = Hd + 0.5;
      const sides = [
        [[-h, 0, -h], [h, 0, -h]],
        [[-h, 0, -h], [-h, 0, h]],
        [[h, 0, -h], [h, 0, h]]
      ];
      for (const [p, q] of sides) for (const y of [yT, yM]) rope(b, { a: [p[0], y, p[2]], b: [q[0], y, q[2]], sag: 0.12, r: 0.018, look: c.m("rope"), twist: 0, seg: 16 });
      const lb = b.at({ p: [0, 0, S / 2 + 0.3], r: [-0.12, 0, 0] });
      ladderGeo(lb, { h: Hd + 0.15, wb: 0.5, wt: 0.5, rail: [0.06, 0.05], railLook: post, rungLook: c.m("deck"), rungR: 0.018, pitch: 0.3, marks: false });
      if (c.variant === "tree") {
        const tr = sweep(
          [
            [0, 0, 0],
            [0.03, 1.2, 0.02],
            [-0.02, Hd + 0.5, 0],
            [0.08, Hd + 2, -0.03]
          ],
          (t) => 0.26 * (1 + 0.5 * Math.exp(-t * 18)) * (1 - 0.5 * t),
          { seg: 12, radial: 9, caps: [false, true] }
        );
        b.add(faceted(tr), "bark");
        for (const [dx, dz] of [[0.7, 0.2], [-0.6, 0.4], [0.1, -0.7]]) b.add(faceted(rod([0.02, Hd + 1.3, 0], [dx, Hd + 2.2, dz], 0.08, 0.04, 6)), "bark");
        foliage(b.at({ p: [0.05, Hd + 2.5, 0] }), { type: "cluster", r: 1.3, look: c.m("leaf"), count: 7, seed: 5, anchor: false });
      }
      b.mark("top", [0, Hd, 0]);
      b.mark("standOn", [0, Hd, -0.3]);
      b.mark("edge", [0, Hd, S / 2]);
    }
  },
  miniGolfWindmill: {
    desc: "Mini-golf windmill obstacle, 3 m tall: octagonal red tower on a stone base with a brick band and an arched 40 cm ball tunnel (front to back, dark lining, white arch trim), roof cap and four big lattice sails (2.3 m span) on a spinning hub low on the tower, so the sails sweep across the tunnel mouth (spin state, bladesPivot axle; tunnel marks the entrance). The sails carry collision boxes: kinematicColliders(world, mill) (dressSet does it) makes them block a mistimed ball",
    category: "buildings",
    tags: ["windmill", "mini golf", "putt putt", "obstacle", "dutch", "mill", "course"],
    slots: { wall: "paint.primary", trim: "paint.white", roof: "wood.dark", base: "stone.light", sail: "wood.light", cloth: "fabric.light", turf: "grass" },
    anchors: ["bladesPivot", "tunnel", "tunnelExit", "top"],
    heroScale: 1,
    states: {
      spin: {
        desc: 'sail angle in radians (animate: setAssetState(mill, "spin", t * 1.5))',
        default: 0.3,
        range: [0, TAU],
        apply: (obj, v) => spinParts(obj, ["blades"], "z", Number(v))
      }
    },
    build(c) {
      const b = c.b;
      const wall = c.m("wall");
      const trim = c.m("trim");
      const base = c.m("base");
      const B0 = 1.3;
      const bh = 0.48;
      const tw = 0.4;
      const ar = tw / 2;
      const spring = 0.16;
      const notch = (grow) => {
        const sh = new Shape();
        sh.moveTo(-ar - grow, 0);
        sh.lineTo(-ar - grow, spring);
        sh.absarc(0, spring, ar + grow, PI, 0, true);
        sh.lineTo(ar + grow, 0);
        return sh;
      };
      const bs = new Shape();
      bs.moveTo(-B0 / 2, 0);
      bs.lineTo(-ar, 0);
      bs.lineTo(-ar, spring);
      bs.absarc(0, spring, ar, PI, 0, true);
      bs.lineTo(ar, 0);
      bs.lineTo(B0 / 2, 0);
      bs.lineTo(B0 / 2, bh);
      bs.lineTo(-B0 / 2, bh);
      bs.closePath();
      b.add(extrude(bs, B0 - 0.03, { bevel: 0.015, bevelSegs: 1, curveSegs: 16 }), base);
      const liner = new Shape();
      liner.moveTo(-ar + 6e-3, 0);
      liner.lineTo(-ar + 6e-3, spring);
      liner.absarc(0, spring, ar - 6e-3, PI, 0, true);
      liner.lineTo(ar - 6e-3, 0);
      liner.lineTo(ar - 0.016, 0);
      liner.lineTo(ar - 0.016, spring);
      liner.absarc(0, spring, ar - 0.016, 0, PI, false);
      liner.lineTo(-ar + 0.016, 0);
      liner.closePath();
      b.add(extrude(liner, B0 - 0.04, { bevel: 0 }), "paint.dark");
      b.add(rbox(tw - 0.04, 0.012, B0 + 0.04, 4e-3), c.m("turf"), { p: [0, 6e-3, 0] });
      for (const sz of [-1, 1]) {
        const tr = notch(0.06);
        tr.lineTo(ar, 0);
        tr.lineTo(ar, spring);
        tr.absarc(0, spring, ar, 0, PI, false);
        tr.lineTo(-ar, 0);
        tr.closePath();
        b.add(extrude(tr, 0.03, { bevel: 6e-3, bevelSegs: 1, curveSegs: 16 }), trim, { p: [0, 0, sz * (B0 / 2 + 8e-3)] });
      }
      const brick = (w, d) => {
        const g = rboxN(w, 0.09, d, 0.01, Math.round(w / 0.1), 2, Math.round(d / 0.1));
        tint(g, (x, y, z) => Math.abs(y) < 4e-3 || Math.abs(Math.sin((x + z) / 0.2 * PI + (y > 0 ? 1.57 : 0))) < 0.08 ? 0.6 : 0.95 + 0.05 * noise3(x * 20, y * 20, z * 20, 2));
        return g;
      };
      b.add(brick(B0 + 0.03, B0 + 0.03), "stone.brick", { p: [0, bh - 0.055, 0] });
      b.add(rbox(B0 + 0.04, 0.05, B0 + 0.04, 0.015), trim, { p: [0, bh + 0.02, 0] });
      const ty = bh + 0.045;
      const tH = 1.55;
      const r0 = 0.6;
      const r1 = 0.42;
      const tower = lathe([[0, 0], [r0, 0], [r1, tH], [0, tH]], 8, 30, PI / 8);
      tint(tower, (_x, y) => 0.94 + 0.06 * Math.sin(y * 70));
      b.add(tower, wall, { p: [0, ty, 0] });
      for (let i = 0; i < 8; i++) {
        const a = PI / 8 + i * PI / 4;
        b.add(rod([Math.sin(a) * r0, ty, Math.cos(a) * r0], [Math.sin(a) * r1, ty + tH, Math.cos(a) * r1], 0.025, 0.025, 6), trim);
      }
      b.add(lathe([[0, 0], [r1 + 0.08, 0], [r1 + 0.08, 0.06], [0, 0.06]], 8, 30, PI / 8), trim, { p: [0, ty + tH, 0] });
      b.add(lathe([[0, 0], [r1 + 0.12, 0], [r1 + 0.02, 0.08], [0.06, 0.5], [0, 0.56]], 8, 35, PI / 8), c.m("roof"), { p: [0, ty + tH + 0.06, 0] });
      b.add(sphere(0.05, 10, 8), "metal.brass", { p: [0, ty + tH + 0.64, 0] });
      const flatAt = (y) => (r0 - (r0 - r1) * y / tH) * Math.cos(PI / 8);
      for (const s of [-1, 1]) {
        const y = 0.7;
        windowFrame(b.at({ p: [s * (flatAt(y + 0.15) + 0.02), ty + y, 0], r: [0, s * PI / 2, 0] }), { w: 0.22, h: 0.3, look: trim, glass: "glass.tinted", sill: trim });
      }
      b.add(rbox(0.3, 0.5, 0.04, 0.01), "wood.dark", { p: [0, ty + 0.25, -flatAt(0.25) - 5e-3] });
      b.add(rbox(0.36, 0.04, 0.05, 0.01), trim, { p: [0, ty + 0.52, -flatAt(0.52) - 5e-3] });
      // v94: the hub sits low on the tower so the sails sweep across the tunnel mouth (down to about 4 cm above the base,
      // a ball's height on a felt 2 cm up) and, with their collision boxes, block a badly timed ball; at ty + 1.2 they
      // cleared the base by 4 cm and could never touch a rolling ball. The axle keeps the sails 3 cm in front of the arch
      // trim, and the stocks reach 10 cm past the lattice (the lowest point of the sweep, like a real mill's whips).
      const HUB = 0.75;
      const hy = ty + HUB;
      const hz = flatAt(HUB) + 0.24;
      b.add(rod([0, hy, flatAt(HUB) - 0.05], [0, hy, hz], 0.045, 0.045, 10), "metal.dark");
      const bl = b.part("blades", { p: [0, hy, hz] });
      bl.add(lathe([[0, -0.05], [0.12, -0.05], [0.13, 0], [0.08, 0.07], [0, 0.08]], 14, 40).rotateX(PI / 2), "metal.dark");
      const sail = c.m("sail");
      const tipR = 1.16;
      const stockR = hy - 0.045;
      for (let i = 0; i < 4; i++) {
        const arm = bl.at({ r: [0, 0, i * PI / 2], p: [0, 0, 0.03] });
        arm.add(rbox(0.08, stockR - 0.04, 0.05, 0.012), sail, { p: [0, (stockR - 0.04) / 2 + 0.04, 0] });
        const y0 = 0.24;
        const y1 = tipR - 0.03;
        const sw = 0.44;
        // Collision boxes that turn with the sails (kinematicColliders / dressSet): the stock, then the lattice sail.
        arm.collider([0.08, stockR - 0.04, 0.05], [0, (stockR - 0.04) / 2 + 0.04, 0]);
        arm.collider([sw + 0.03, y1 - y0, 0.05], [0.055 + sw / 2, (y0 + y1) / 2, -5e-3]);
        for (const x of [0.07, sw + 0.04]) arm.add(rbox(0.03, y1 - y0, 0.03, 8e-3), sail, { p: [x, (y0 + y1) / 2, 0] });
        const nr = 8;
        for (let k = 0; k <= nr; k++) arm.add(rbox(sw - 0.02, 0.025, 0.025, 6e-3), sail, { p: [0.055 + sw / 2, y0 + 0.02 + k * (y1 - y0 - 0.04) / nr, 6e-3] });
        arm.add(rbox(sw - 0.04, y1 - y0 - 0.04, 8e-3, 3e-3), c.m("cloth"), { p: [0.055 + sw / 2, (y0 + y1) / 2, -0.02] });
      }
      bl.mark("bladesPivot", [0, 0, 0]);
      b.mark("tunnel", [0, 0, B0 / 2 + 0.02]);
      b.mark("tunnelExit", [0, 0, -B0 / 2 - 0.02], [0, PI, 0]);
      b.mark("top", [0, ty + tH + 0.7, 0]);
    }
  },
  ladder: {
    desc: "Ladder standing upright in the XY plane (climber on +Z): 2.4 m tapered wooden ladder with rubber feet, or 4 m fire-truck aluminium extension ladder (two sections, guide brackets, rung pawls, red / white reflective stripes); rungN marks each rung as a grip",
    category: "buildings",
    tags: ["ladder", "climb", "firefighter", "rescue", "tree surgeon", "extension ladder", "rungs"],
    variants: ["wood", "fireTruck"],
    slots: { rail: "wood.light", rung: "wood.mid", metal: "metal.brushed", accent: "paint.primary", feet: "rubber.black" },
    anchors: ["rung0", "rung1", "grip", "top"],
    gallery: { fireTruck: { variant: "fireTruck" } },
    build(c) {
      const b = c.b;
      if (c.variant === "fireTruck") {
        const metal = c.m("metal");
        const acc = c.m("accent");
        const H1 = 3;
        const fz = 0.115;
        const ys2 = ladderGeo(b, { h: H1, wb: 0.52, wt: 0.52, rail: [0.06, 0.09], railLook: metal, rungLook: metal, rungR: 0.017, pitch: 0.3, first: 0.3, feet: c.m("feet") });
        const F0 = 0.9;
        ladderGeo(b.at({ p: [0, F0, 0] }), { h: H1, wb: 0.4, wt: 0.4, rail: [0.055, 0.08], railLook: metal, rungLook: metal, rungR: 0.016, pitch: 0.3, first: 0.3, marks: false, z: fz });
        for (const s of [-1, 1]) {
          for (let k = 0; k < 9; k++) b.add(rbox(4e-3, 0.16, 0.05, 15e-4), k % 2 ? "paint.white" : acc, { p: [s * (0.26 + 0.031), 0.35 + k * 0.3, 0] });
          for (let k = 0; k < 9; k++) b.add(rbox(4e-3, 0.16, 0.045, 15e-4), k % 2 ? acc : "paint.white", { p: [s * (0.2 + 0.0295), F0 + 0.4 + k * 0.3, fz] });
          for (const y of [H1 - 0.12, F0 + 0.12]) {
            b.add(rbox(0.014, 0.1, 0.225, 4e-3), acc, { p: [s * 0.297, y, 0.058] });
            b.add(rbox(0.12, 0.1, 0.014, 4e-3), acc, { p: [s * 0.244, y, fz + 0.046] });
            b.add(rbox(0.06, 0.1, 0.014, 4e-3), acc, { p: [s * 0.27, y, -0.051] });
          }
          const py = F0 + 0.15 + 0.3 * 4;
          b.add(rbox(0.05, 0.12, 0.05, 8e-3), "metal.dark", { p: [s * 0.15, py + 0.02, fz - 0.06] });
          b.add(rod([s * 0.15, py - 0.04, fz - 0.06], [s * 0.15, py - 0.09, -5e-3], 0.012, 0.01, 6), "metal.dark");
          b.add(rbox(0.07, 0.06, 0.1, 0.01), acc, { p: [s * 0.26, H1 + 0.03, 0] });
          b.add(rbox(0.065, 0.06, 0.09, 0.01), acc, { p: [s * 0.2, F0 + H1 + 0.03, fz] });
        }
        b.add(cyl(0.035, 0.02, 14).rotateZ(PI / 2), "metal.dark", { p: [0.12, H1 - 0.2, fz - 0.06] });
        b.add(sweep([[0.12, 0.62, fz - 0.06], [0.12, H1 - 0.235, fz - 0.06]], 7e-3, { seg: 2, radial: 6, curve: "linear" }), "fabric.light");
        b.add(rbox(0.05, 0.02, 0.02, 5e-3), "metal.dark", { p: [0.12, 0.6, fz - 0.06] });
        b.mark("grip", [0, ys2[3], 0.02], gripRot([1, 0, 0], [0, 0, 1]));
        b.mark("top", [0, F0 + H1 + 0.06, fz]);
        return;
      }
      const H = 2.4;
      const rw = 0.05;
      const ys = ladderGeo(b, { h: H, wb: 0.54, wt: 0.42, rail: [rw, 0.07], railLook: c.m("rail"), rungLook: c.m("rung"), rungR: 0.019, pitch: 0.3, first: 0.28 });
      const halfAt = (y) => 0.27 - 0.06 * y / H;
      const tilt = Math.atan2(0.06, H);
      for (const s of [-1, 1]) {
        b.add(rbox(rw + 0.016, 0.09, 0.086, 0.01), c.m("feet"), { p: [s * halfAt(0.06), 0.06, 0], r: [0, 0, s * tilt] });
        b.add(rbox(rw + 0.04, 0.024, 0.11, 8e-3), c.m("feet"), { p: [s * halfAt(0.012), 0.012, 0] });
        for (let k = -1; k <= 1; k++) b.add(rbox(rw + 0.042, 6e-3, 0.012, 2e-3), "rubber.black", { p: [s * halfAt(0.012), 3e-3, k * 0.032] });
      }
      for (const y of ys) for (const s of [-1, 1]) b.add(cyl(0.012, 6e-3, 8).rotateZ(PI / 2), "metal.iron", { p: [s * (halfAt(y) + rw / 2 + 2e-3), y, 0] });
      b.mark("grip", [0, ys[3], 0.02], gripRot([1, 0, 0], [0, 0, 1]));
      b.mark("top", [0, H, 0]);
    }
  },
  helipad: {
    desc: "Landing pad: 6 m concrete helipad with yellow circle, white H, edge lights, deck label and a windsock; or a 1.4 m raised drone-delivery depot pad with corner lights; landingZone marks the touchdown point",
    category: "buildings",
    tags: ["helipad", "landing pad", "helicopter", "drone", "depot", "delivery", "rescue", "heliport"],
    variants: ["helipad", "drone"],
    slots: { slab: "stone.light", ring: "paint.accent", mark: "paint.white", edge: "stone.dark", light: "glow.ok", sock: "paint.primary" },
    anchors: ["landingZone", "top", "label"],
    gallery: { drone: { variant: "drone" } },
    build(c) {
      const b = c.b;
      const ringGeo = (ro, ri) => {
        const ring = new Shape();
        ring.absarc(0, 0, ro, 0, TAU, false);
        const hole = new Shape();
        hole.absarc(0, 0, ri, 0, TAU, true);
        ring.holes.push(hole);
        return extrude(ring, 6e-3, { bevel: 1e-3, bevelSegs: 1, curveSegs: 48 }).rotateX(-PI / 2);
      };
      if (c.variant === "drone") {
        const S2 = 1.4;
        const hgt = 0.45;
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(rod([sx * (S2 / 2 - 0.1), 0, sz * (S2 / 2 - 0.1)], [sx * (S2 / 2 - 0.12), hgt - 0.06, sz * (S2 / 2 - 0.12)], 0.035, 0.03, 10), "metal.dark");
        for (const sz of [-1, 1]) b.add(rbox(S2 - 0.18, 0.04, 0.06, 0.01), "metal.dark", { p: [0, 0.15, sz * (S2 / 2 - 0.1)] });
        for (const sx of [-1, 1]) b.add(rbox(0.06, 0.04, S2 - 0.18, 0.01), "metal.dark", { p: [sx * (S2 / 2 - 0.1), 0.19, 0] });
        b.add(rbox(S2, 0.08, S2, 0.02), "paint.secondary", { p: [0, hgt - 0.04, 0] });
        b.add(rbox(S2 - 0.12, 0.012, S2 - 0.12, 4e-3), "paint.dark", { p: [0, hgt + 6e-3, 0] });
        b.add(ringGeo(0.5, 0.44), c.m("mark"), { p: [0, hgt + 0.015, 0] });
        for (const r of [0, PI / 2]) b.add(rbox(0.5, 8e-3, 0.06, 2e-3), c.m("ring"), { p: [0, hgt + 0.016, 0], r: [0, r + PI / 4, 0] });
        for (const sx of [-1, 1])
          for (const sz of [-1, 1]) {
            b.add(cyl(0.03, 0.012, 10), "metal.dark", { p: [sx * (S2 / 2 - 0.05), hgt, sz * (S2 / 2 - 0.05)] });
            b.add(sphere(0.022, 10, 6).scale(1, 0.6, 1), c.m("light"), { p: [sx * (S2 / 2 - 0.05), hgt + 0.012, sz * (S2 / 2 - 0.05)] });
          }
        labelPlate(b.at({ p: [0, hgt - 0.04, S2 / 2 + 1e-3] }), { w: 0.6, h: 0.06, text: "DRONE DEPOT", bg: "#f4f1ea", fg: "#1e1f24", plate: false });
        b.mark("landingZone", [0, hgt + 0.02, 0]);
        b.mark("top", [0, hgt + 0.012, 0]);
        return;
      }
      const S = 6;
      const h = 0.15;
      const slab = rboxN(S, h, S, 0.03, 6, 1, 6);
      tint(slab, (x, _y, z) => 0.93 + 0.07 * noise3(x * 0.8, 0, z * 0.8, 3));
      b.add(slab, c.m("slab"), { p: [0, h / 2, 0] });
      b.add(rbox(S + 0.1, 0.08, S + 0.1, 0.02), c.m("edge"), { p: [0, 0.04, 0] });
      for (let i = 0; i < 4; i++) {
        const a = i * PI / 2;
        for (const u of [-1.6, 1.6]) b.add(rbox(2.5, 0.07, 0.12, 0.015), c.m("edge"), { p: [Math.cos(a) * u - Math.sin(a) * (S / 2 - 0.02), h + 0.03, Math.sin(a) * u + Math.cos(a) * (S / 2 - 0.02)], r: [0, -a, 0] });
      }
      const y = h - 2e-3;
      for (const r of [0, PI / 2, PI, -PI / 2]) b.add(rbox(S - 0.5, 8e-3, 0.12, 3e-3), c.m("mark"), { p: [Math.sin(r) * (S / 2 - 0.3), y + 4e-3, Math.cos(r) * (S / 2 - 0.3)], r: [0, r, 0] });
      b.add(ringGeo(2.3, 2.05), c.m("ring"), { p: [0, y + 4e-3, 0] });
      for (const s of [-1, 1]) b.add(rbox(0.32, 0.01, 1.7, 3e-3), c.m("mark"), { p: [s * 0.55, y + 5e-3, 0] });
      b.add(rbox(0.8, 0.01, 0.3, 3e-3), c.m("mark"), { p: [0, y + 5e-3, 0] });
      const light = c.m("light");
      for (let i = 0; i < 4; i++)
        for (let k = 0; k < 4; k++) {
          const a = i * PI / 2;
          const along = -S / 2 + 0.15 + k * (S - 0.3) / 4;
          const p = [Math.cos(a) * along - Math.sin(a) * (S / 2 - 0.2), h, Math.sin(a) * along + Math.cos(a) * (S / 2 - 0.2)];
          b.add(cyl(0.085, 0.05, 12), "metal.dark", { p });
          b.add(cyl(0.065, 0.06, 12, 0.05), light, { p: [p[0], h + 0.05, p[2]] });
        }
      labelPlate(b.at({ p: [0, y + 6e-3, 2.47], r: [-PI / 2, 0, 0] }), { w: 1.3, h: 0.22, text: "HELI 1", bg: "#2e3038", fg: "#f3efe6", plate: false });
      const wx = S / 2 - 0.25;
      const wz = -S / 2 + 0.25;
      b.add(rbox(0.36, 0.025, 0.36, 6e-3), "metal.dark", { p: [wx, h + 0.0125, wz] });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cyl(0.016, 0.02, 6), "metal.steel", { p: [wx + sx * 0.13, h + 0.025, wz + sz * 0.13] });
      b.add(cyl(0.1, 0.22, 12, 0.045), "metal.dark", { p: [wx, h + 0.025, wz] });
      b.add(cyl(0.035, 2.2, 10), "metal.steel", { p: [wx, h, wz] });
      b.add(torus(0.13, 0.012, 6, 18).rotateY(PI / 2), "metal.steel", { p: [wx - 0.02, h + 2.15, wz] });
      const droop = 0.25;
      for (let k = 0; k < 4; k++) {
        const x0 = 0.02 + k * 0.17;
        const r0 = 0.13 - k * 0.018;
        const r1 = 0.13 - (k + 1) * 0.018;
        const g = merge([lathe([[r0, 0], [r1, 0.17]], 14, 0), lathe([[r1 - 4e-3, 0.17], [r0 - 4e-3, 0]], 14, 0)], false).rotateZ(PI / 2 + droop);
        b.add(g, k % 2 ? "paint.white" : c.m("sock"), { p: [wx - 0.03 - x0 * Math.cos(droop), h + 2.15 - x0 * Math.sin(droop), wz] });
      }
      b.mark("landingZone", [0, h, 0]);
      b.mark("top", [0, h, 0]);
    }
  },
  roadTile: {
    desc: "Road / path tile 4 x 4 m for grid city builders: two-lane straight, 90 degree corner, four-way crossing with zebra crossings, or a park path with lawn and bushes; mount0..3 are edge sockets (+Z of each points outwards)",
    category: "buildings",
    tags: ["road", "street", "tile", "path", "city builder", "crossing", "intersection", "corner", "park", "sidewalk"],
    variants: ["straight", "corner", "crossing", "parkPath"],
    slots: { walk: "stone.light", curb: "stone.dark", line: "paint.white", center: "paint.accent", grass: "grass", gravel: "sand", bush: "foliage.leaf" },
    anchors: ["mount0", "mount1", "top"],
    gallery: { corner: { variant: "corner" }, crossing: { variant: "crossing" }, parkPath: { variant: "parkPath" } },
    build(c) {
      const b = c.b;
      const T = 4;
      const half = T / 2;
      const asphalt = M(4606287, "flat");
      const rh = 0.06;
      const sh = 0.15;
      const rw = 1.3;
      const walk = c.m("walk");
      const curb = c.m("curb");
      const line = c.m("line");
      const sockets = [];
      const seg = (x0, z0, x1, z1, y, hgt, w, look, extra = 0) => b.add(rbox(Math.hypot(x1 - x0, z1 - z0) + extra, hgt, w, Math.min(0.02, hgt * 0.4)), look, { p: [(x0 + x1) / 2, y, (z0 + z1) / 2], r: [0, -Math.atan2(z1 - z0, x1 - x0), 0] });
      const dash = (pts, look) => {
        for (let i = 0; i + 1 < pts.length; i += 2) seg(pts[i][0], pts[i][2], pts[i + 1][0], pts[i + 1][2], rh + 2e-3, 8e-3, 0.12, look);
      };
      if (c.variant === "parkPath") {
        const g = rboxN(T, 0.12, T, 0.02, 8, 1, 8);
        tint(g, (x, _y, z) => 0.88 + 0.12 * noise3(x * 1.3, 0, z * 1.3, 5));
        b.add(g, c.m("grass"), { p: [0, 0.06, 0] });
        const pathC = [];
        for (let i = 0; i <= 20; i++) {
          const x = -half + T * i / 20;
          pathC.push([x, 0.55 * Math.sin(x / half * PI)]);
        }
        const pw = 0.6;
        const Ls = [];
        const Rs = [];
        for (let i = 0; i < pathC.length; i++) {
          const p = pathC[i];
          const q = pathC[Math.min(pathC.length - 1, i + 1)];
          const o = pathC[Math.max(0, i - 1)];
          const dx = q[0] - o[0];
          const dz = q[1] - o[1];
          const l = Math.hypot(dx, dz);
          Ls.push([p[0] - dz / l * pw, p[1] + dx / l * pw]);
          Rs.push([p[0] + dz / l * pw, p[1] - dx / l * pw]);
        }
        for (const e of [Ls, Rs]) {
          for (const q of e) q[0] = Math.max(-half, Math.min(half, q[0]));
          e[0][0] = -half;
          e[e.length - 1][0] = half;
        }
        const pg = flat([...Ls, ...[...Rs].reverse()], 0.03, 4e-3);
        tint(pg, (x, _y, z) => 0.9 + 0.1 * noise3(x * 6, 1, z * 6, 2));
        b.add(pg, c.m("gravel"), { p: [0, 0.11, 0] });
        for (const edge of [Ls, Rs]) for (let i = 0; i + 1 < edge.length; i++) seg(edge[i][0], edge[i][1], edge[i + 1][0], edge[i + 1][1], 0.135, 0.05, 0.07, walk, 0.02);
        const rnd = c.rnd;
        for (const [x, z, r] of [[-1.1, 1.2, 0.36], [1.2, -1.2, 0.4], [0.8, 1.35, 0.3], [-1.35, -1.3, 0.3]]) foliage(b.at({ p: [x, 0.12 + r * 0.6, z] }), { type: "blob", r, look: c.m("bush"), seed: Math.floor(rnd() * 50), anchor: false });
        for (let i = 0; i < 7; i++) b.add(faceted(blob(0.05, { seed: i, detail: 0, amp: 0.2 })), "foliage.flower", { p: [-0.3 + rnd() * 0.8, 0.14, -1.3 - rnd() * 0.5] });
        sockets.push([-half, 0, 0], [half, 0, 0]);
      } else {
        b.add(rboxN(T, rh, T, 0.01, 4, 1, 4), asphalt, { p: [0, rh / 2, 0] });
        const paving = (g) => tint(g, (x, _y, z) => Math.abs((x + 8) % 0.5 - 0.25) > 0.235 || Math.abs((z + 8) % 0.5 - 0.25) > 0.235 ? 0.82 : 0.96 + 0.04 * noise3(x * 3, 0, z * 3, 7));
        const walkBlock = (pts, hgt = sh, look = walk) => b.add(paving(flat(pts, hgt, 0.01)), look);
        const curbH = sh + 5e-3;
        const curbSeg = (x0, z0, x1, z1) => seg(x0, z0, x1, z1, curbH / 2, curbH, 0.12, curb, 0.02);
        const arcPts = (cx, cz, r, a0, a1, n) => {
          const out = [];
          for (let i = 0; i <= n; i++) {
            const a = a0 + (a1 - a0) * i / n;
            out.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
          }
          return out;
        };
        const polyline = (pts, fn) => {
          for (let i = 0; i + 1 < pts.length; i++) fn(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
        };
        const lineSeg = (x0, z0, x1, z1) => seg(x0, z0, x1, z1, rh + 2e-3, 8e-3, 0.12, line, 0.01);
        if (c.variant === "straight") {
          for (const s of [-1, 1]) {
            walkBlock([[-half, s * rw], [half, s * rw], [half, s * half], [-half, s * half]]);
            b.add(rbox(T, curbH, 0.12, 0.02), curb, { p: [0, curbH / 2, s * (rw + 0.06)] });
            dash([[-half + 0.1, rh, s * (rw - 0.2)], [half - 0.1, rh, s * (rw - 0.2)]], line);
          }
          const pts = [];
          for (let i = 0; i < 4; i++) pts.push([-half + 0.25 + i, rh, 0], [-half + 0.75 + i, rh, 0]);
          dash(pts, c.m("center"));
          sockets.push([-half, 0, 0], [half, 0, 0]);
        } else if (c.variant === "corner") {
          const cx = -half;
          const cz = half;
          walkBlock([[cx, cz], ...arcPts(cx, cz, half - rw, -PI / 2, 0, 12)]);
          walkBlock([[half, half], ...arcPts(cx, cz, half + rw, 0, -PI / 2, 18), [-half, -half], [half, -half]]);
          polyline(arcPts(cx, cz, half - rw - 0.06, -PI / 2, 0, 10), curbSeg);
          polyline(arcPts(cx, cz, half + rw + 0.06, -PI / 2, 0, 20), curbSeg);
          const ri = half - rw + 0.2;
          const ro = half + rw - 0.2;
          polyline(arcPts(cx, cz, ri, -PI / 2 + 0.1 / ri, -0.1 / ri, 10), lineSeg);
          polyline(arcPts(cx, cz, ro, -PI / 2 + 0.1 / ro, -0.1 / ro, 24), lineSeg);
          const cl = [];
          for (let i = 0; i < 12; i++) {
            const a = -((i + 0.3) / 12) * (PI / 2);
            cl.push([cx + Math.cos(a) * half, rh, cz + Math.sin(a) * half]);
          }
          dash(cl, c.m("center"));
          const pcx = half - 0.06;
          const pcz = -half + 0.06;
          const pc = [[pcx, pcz], ...arcPts(pcx, pcz, 1, PI / 2, PI, 10)];
          walkBlock(pc, sh + 0.25, curb);
          b.add(flat([[pcx - 0.08, pcz + 0.08], ...arcPts(pcx - 0.08, pcz + 0.08, 0.82, PI / 2, PI, 10)], 0.02, 4e-3), "soil", { p: [0, sh + 0.25, 0] });
          foliage(b.at({ p: [half - 0.45, sh + 0.25 + 0.3, -half + 0.45] }), { type: "blob", r: 0.42, look: "foliage.leaf", seed: 4, anchor: false });
          sockets.push([-half, 0, 0], [0, 0, half]);
        } else {
          const fr = 0.55;
          for (const sx of [-1, 1])
            for (const sz of [-1, 1]) {
              const x0 = sx * rw;
              const z0 = sz * rw;
              const fil = [];
              for (let i = 1; i < 6; i++) {
                const a = i / 6 * (PI / 2);
                fil.push([x0 + sx * fr * (1 - Math.cos(a)), z0 + sz * fr * (1 - Math.sin(a))]);
              }
              walkBlock([[x0, sz * half], [x0, z0 + sz * fr], ...fil, [x0 + sx * fr, z0], [sx * half, z0], [sx * half, sz * half]]);
              const o = 0.06;
              const cpts = [[x0 + sx * o, sz * half], [x0 + sx * o, z0 + sz * fr]];
              for (let i = 1; i < 6; i++) {
                const a = i / 6 * (PI / 2);
                cpts.push([x0 + sx * o + sx * (fr - o) * (1 - Math.cos(a)), z0 + sz * o + sz * (fr - o) * (1 - Math.sin(a))]);
              }
              cpts.push([x0 + sx * fr, z0 + sz * o], [sx * half, z0 + sz * o]);
              polyline(cpts, curbSeg);
            }
          for (let r = 0; r < 4; r++) {
            const a = r * PI / 2;
            const P = (u, v) => [Math.cos(a) * u - Math.sin(a) * v, Math.sin(a) * u + Math.cos(a) * v];
            for (let k = 0; k < 5; k++) {
              const [x, z] = P(-rw + 0.3 + k * 0.5, rw + 0.3);
              b.add(rbox(0.28, 8e-3, 0.46, 3e-3), line, { p: [x, rh + 2e-3, z], r: [0, -a, 0] });
            }
          }
          sockets.push([-half, 0, 0], [half, 0, 0], [0, 0, half], [0, 0, -half]);
        }
      }
      sockets.forEach((s, i) => b.mark(`mount${i}`, s, aim([Math.sign(s[0]), 0, Math.sign(s[2])])));
      b.mark("top", [0, c.variant === "parkPath" ? 0.14 : rh, 0]);
    }
  },
  streetLamp: {
    desc: "Street lamp, 3.3-3.6 m: canal (cast-iron post with a scroll arm and hanging lantern), park (slim post with a white globe) or gas lamp (Victorian fluted post, ladder bar, four-pane lantern); lit state switches the bulb glow; light marks the bulb",
    category: "buildings",
    tags: ["street lamp", "lamp post", "lantern", "light", "gas lamp", "canal", "park", "night market", "streetlight"],
    variants: ["canal", "park", "gas"],
    slots: { post: "metal.iron", accent: "metal.brass", base: "stone.light" },
    anchors: ["light", "top"],
    states: {
      lit: {
        desc: "lamp on (lantern interior / globe glows hot yellow) or off (smoked glass / unlit opal globe)",
        default: true,
        apply: (obj, v, api) => setMat(obj, "bulb", v ? lampGlow() : api.variant === "park" ? M(14209732, "ceramic") : lampOff())
      }
    },
    gallery: { park: { variant: "park" }, gas: { variant: "gas" }, off: { variant: "gas", state: { lit: false } } },
    build(c) {
      const b = c.b;
      const post = c.m("post");
      const acc = c.m("accent");
      const bulb = b.part("bulb");
      if (c.variant === "park") {
        const H2 = 3.3;
        const fb = lathe([[0, 0], [0.17, 0], [0.17, 0.05], [0.13, 0.09], [0.11, 0.38], [0.085, 0.45], [0, 0.45]], 48, 40);
        deform(fb, (v) => {
          const r = Math.hypot(v.x, v.z);
          if (r > 0.05 && v.y > 0.09 && v.y < 0.4) {
            const k = 1 - 0.1 * Math.pow(Math.abs(Math.sin(Math.atan2(v.z, v.x) * 6)), 0.7);
            v.x *= k;
            v.z *= k;
          }
        });
        b.add(fb, post);
        b.add(cyl(0.05, H2 - 0.65, 12, 0.04), post, { p: [0, 0.45, 0] });
        b.add(torus(0.075, 0.012, 6, 16).rotateX(PI / 2), acc, { p: [0, 0.44, 0] });
        b.add(lathe([[0.05, 0], [0.065, 0.015], [0.065, 0.07], [0.05, 0.085]], 16, 40), acc, { p: [0, 1.6, 0] });
        b.add(lathe([[0, 0], [0.06, 0], [0.11, 0.06], [0.13, 0.1], [0.12, 0.12], [0, 0.12]], 16, 40), post, { p: [0, H2 - 0.25, 0] });
        for (let i = 0; i < 8; i++) {
          const a = i / 8 * TAU;
          b.at({ p: [Math.sin(a) * 0.12, H2 - 0.15, Math.cos(a) * 0.12], r: [0, a, 0] }).add(rbox(0.05, 0.012, 0.11, 5e-3), acc, { r: [-0.5, 0, 0] });
        }
        b.add(torus(0.125, 0.012, 6, 24).rotateX(PI / 2), acc, { p: [0, H2 - 0.135, 0] });
        bulb.add(sphere(0.2, 20, 14), lampGlow(), { p: [0, H2 + 0.05, 0] });
        b.add(lathe([[0, 0], [0.07, 0], [0.05, 0.03], [0, 0.07]], 12, 40), acc, { p: [0, H2 + 0.23, 0] });
        b.mark("light", [0, H2 + 0.05, 0]);
        b.mark("top", [0, H2 + 0.3, 0]);
        return;
      }
      if (c.variant === "gas") {
        const H2 = 2.85;
        b.add(lathe([[0, 0], [0.22, 0], [0.22, 0.06], [0.17, 0.1], [0.16, 0.55], [0.12, 0.62], [0.1, 0.7], [0, 0.7]], 8, 30, PI / 8), post);
        const col = lathe([[0, 0], [0.075, 0], [0.06, H2 - 0.75], [0, H2 - 0.75]], 32, 30);
        deform(col, (v) => {
          const r = Math.hypot(v.x, v.z);
          if (r > 0.01) {
            const k = 1 - 0.08 * Math.max(0, Math.cos(Math.atan2(v.z, v.x) * 8));
            v.x *= k;
            v.z *= k;
          }
        });
        b.add(col, post, { p: [0, 0.7, 0] });
        b.add(torus(0.08, 0.014, 6, 16).rotateX(PI / 2), acc, { p: [0, 0.75, 0] });
        b.add(lathe([[0.066, 0], [0.082, 0.015], [0.082, 0.08], [0.064, 0.095]], 16, 40), acc, { p: [0, 1.55, 0] });
        b.add(rod([-0.36, H2 - 0.35, 0], [0.36, H2 - 0.35, 0], 0.016, 0.016, 8), post);
        for (const s of [-1, 1]) b.add(sphere(0.03, 10, 8), acc, { p: [s * 0.37, H2 - 0.35, 0] });
        b.add(lathe([[0.07, 0], [0.12, 0.05], [0.12, 0.08], [0, 0.08]], 12, 40), post, { p: [0, H2 - 0.08, 0] });
        const by2 = lanternHead(b.at({ p: [0, H2, 0] }), bulb.at({ p: [0, H2, 0] }), post, acc, 1.15);
        b.mark("light", [0, H2 + by2, 0]);
        b.mark("top", [0, H2 + 0.7, 0]);
        return;
      }
      const H = 3;
      b.add(rbox(0.36, 0.25, 0.36, 0.03), c.m("base"), { p: [0, 0.125, 0] });
      b.add(lathe([[0, 0], [0.13, 0], [0.13, 0.05], [0.09, 0.12], [0.08, 0.5], [0, 0.5]], 16, 40), post, { p: [0, 0.25, 0] });
      b.add(cyl(0.055, H - 0.75, 12, 0.045), post, { p: [0, 0.75, 0] });
      for (const y of [0.78, H - 0.4]) b.add(torus(0.06, 0.012, 6, 16).rotateX(PI / 2), acc, { p: [0, y, 0] });
      b.add(lathe([[0.053, 0], [0.07, 0.015], [0.07, 0.08], [0.053, 0.095]], 16, 40), acc, { p: [0, 1.75, 0] });
      b.add(sphere(0.06, 12, 10), acc, { p: [0, H + 0.03, 0] });
      b.add(sweep([[0, H - 0.15, 0], [0, H, 0.12], [0, H + 0.02, 0.4], [0, H - 0.08, 0.62]], 0.022, { seg: 20, radial: 8, caps: true }), post);
      const scroll = [];
      for (let i = 0; i <= 18; i++) {
        const t = i / 18;
        const a = t * TAU * 1.1;
        const r = 0.12 * (1 - t * 0.7);
        scroll.push([0, H - 0.15 + Math.sin(a) * r * 0.9, 0.16 + Math.cos(a) * r + t * 0.05]);
      }
      b.add(sweep(scroll, 0.011, { seg: 30, radial: 6, caps: true }), post);
      b.add(rod([0, H - 0.08, 0.62], [0, H - 0.2, 0.62], 8e-3, 8e-3, 6), post);
      const by = lanternHead(b.at({ p: [0, H - 0.62, 0.62] }), bulb.at({ p: [0, H - 0.62, 0.62] }), post, acc, 1);
      b.mark("light", [0, H - 0.62 + by, 0.62]);
      b.mark("top", [0, H + 0.09, 0]);
    }
  },
  pillar: {
    desc: "Pillar / plinth / arch for halls and galleries: classical fluted marble column (3 m, Doric capital), modern square concrete column with steel plates, museum display plinth (1 m, brass plaque) or a stone round arch on pilasters; top marks where things go",
    category: "buildings",
    tags: ["pillar", "column", "plinth", "pedestal", "arch", "museum", "gallery", "classical", "greek", "roman", "display"],
    variants: ["classical", "modern", "plinth", "arch"],
    slots: { main: "stone.marble", trim: "stone.light", accent: "metal.gold", dark: "paint.dark", steel: "metal.brushed" },
    anchors: ["top"],
    gallery: { modern: { variant: "modern" }, plinth: { variant: "plinth" }, arch: { variant: "arch" } },
    build(c) {
      const b = c.b;
      const main = c.m("main");
      const trim = c.m("trim");
      if (c.variant === "modern") {
        const H2 = 3;
        const steel = c.m("steel");
        b.add(rbox(0.62, 0.03, 0.62, 6e-3), steel, { p: [0, 0.015, 0] });
        for (const sx of [-1, 1])
          for (const sz of [-1, 1]) {
            b.add(cyl(0.032, 6e-3, 14), "metal.dark", { p: [sx * 0.25, 0.03, sz * 0.25] });
            b.add(cyl(0.022, 0.022, 6), "metal.dark", { p: [sx * 0.25, 0.036, sz * 0.25] });
            b.add(cyl(0.01, 0.018, 8), steel, { p: [sx * 0.25, 0.058, sz * 0.25] });
          }
        const sh0 = 0.03;
        const sh1 = H2 - 0.14;
        const g = rbox(0.42, sh1 - sh0, 0.42, 0.025);
        tint(g, (x, y, z) => 0.9 + 0.1 * noise3(x * 6, y * 3, z * 6, 9));
        b.add(g, trim, { p: [0, (sh0 + sh1) / 2, 0] });
        const dark = c.m("dark");
        for (const yr of [1.1, 2.1]) {
          for (let k = 0; k < 4; k++) {
            const a = k * PI / 2;
            b.add(rbox(0.37, 0.014, 4e-3, 1e-3), dark, { p: [Math.sin(a) * 0.211, yr, Math.cos(a) * 0.211], r: [0, a, 0] });
          }
        }
        const ties = [];
        for (let k = 0; k < 4; k++) {
          const a = k * PI / 2;
          for (const y of [0.55, 1.6, 2.5])
            for (const u of [-0.11, 0.11]) {
              const t = cyl(0.014, 4e-3, 10).rotateX(PI / 2).translate(u, y, 0.211);
              t.rotateY(a);
              ties.push(t);
            }
        }
        b.add(merge(ties, false), "metal.dark");
        b.add(rbox(0.4, 0.02, 0.4, 4e-3), c.m("dark"), { p: [0, H2 - 0.13, 0] });
        b.add(rbox(0.5, 0.1, 0.5, 0.015), "stone.marble", { p: [0, H2 - 0.07, 0] });
        b.add(rbox(0.44, 0.02, 0.44, 4e-3), steel, { p: [0, H2 - 0.01, 0] });
        b.mark("top", [0, H2, 0]);
        return;
      }
      if (c.variant === "plinth") {
        const H2 = 1;
        b.add(rbox(0.54, 0.1, 0.54, 8e-3), "stone.dark", { p: [0, 0.05, 0] });
        b.add(rbox(0.5, H2 - 0.17, 0.5, 0.01), "paint.white", { p: [0, 0.1 + (H2 - 0.17) / 2, 0] });
        b.add(rbox(0.53, 0.025, 0.53, 0.01), main, { p: [0, H2 - 0.07 + 0.0125, 0] });
        b.add(rbox(0.56, 0.045, 0.56, 0.014), main, { p: [0, H2 - 0.0225, 0] });
        labelPlate(b.at({ p: [0, H2 - 0.24, 0.25 + 4e-3] }), { w: 0.2, h: 0.07, text: "No. 7", bg: "#d9a441", fg: "#2e3038", plate: c.m("accent"), t: 4e-3 });
        b.mark("top", [0, H2, 0]);
        return;
      }
      if (c.variant === "arch") {
        const w = 1.6;
        const h = 2.7;
        const th = 0.4;
        b.add(rbox(w + th * 2 + 0.16, 0.2, 0.56, 0.02), "stone.dark", { p: [0, 0.1, 0] });
        b.add(archGeo(w, h, 0.45, th), trim, { p: [0, 0.2, 0] });
        b.add(rbox(th * 0.55, th * 0.75, 0.49, 0.01), main, { p: [0, 0.2 + h + th * 0.3, 0] });
        for (const s of [-1, 1]) {
          b.add(rbox(th + 0.08, 0.08, 0.53, 0.015), main, { p: [s * (w / 2 + th / 2), 0.2 + h - w / 2, 0] });
          b.add(rbox(th + 0.1, 0.12, 0.55, 0.015), main, { p: [s * (w / 2 + th / 2), 0.26, 0] });
        }
        b.add(rbox(w + th * 2 + 0.14, 0.1, 0.55, 0.02), main, { p: [0, 0.2 + h + th + 0.05, 0] });
        b.add(sphere(0.03, 8, 6), c.m("accent"), { p: [0, 0.2 + h + th * 0.3, 0.25] });
        b.mark("top", [0, 0.2 + h + th + 0.1, 0]);
        return;
      }
      const H = 3;
      b.add(rbox(0.72, 0.14, 0.72, 0.012), trim, { p: [0, 0.07, 0] });
      b.add(lathe([[0, 0], [0.33, 0], [0.34, 0.03], [0.33, 0.07], [0.3, 0.09], [0.29, 0.12], [0.31, 0.15], [0.28, 0.18], [0, 0.18]], 40, 35), trim, { p: [0, 0.14, 0] });
      const shH = H - 0.14 - 0.18 - 0.36;
      const shaft = lathe([[0, 0], [0.27, 0], [0.272, shH * 0.33], [0.23, shH], [0, shH]], 160, 30);
      const nf = 20;
      deform(shaft, (v) => {
        const r = Math.hypot(v.x, v.z);
        if (r > 0.05 && v.y > 1e-3 && v.y < shH - 1e-3) {
          const f = (Math.atan2(v.z, v.x) / TAU * nf % 1 + 1) % 1;
          const groove = Math.sqrt(Math.max(0, 1 - (2 * f - 1) ** 2));
          const k = 1 - 0.016 / r * groove;
          v.x *= k;
          v.z *= k;
        }
      });
      b.add(shaft, main, { p: [0, 0.32, 0] });
      const cy = 0.32 + shH;
      b.add(torus(0.235, 0.018, 8, 40).rotateX(PI / 2), M(16316145, "satin"), { p: [0, cy - 0.04, 0] });
      b.add(lathe([[0, 0], [0.24, 0], [0.25, 0.04], [0.33, 0.16], [0.36, 0.24], [0, 0.24]], 40, 35), main, { p: [0, cy, 0] });
      b.add(rbox(0.78, 0.12, 0.78, 0.012), trim, { p: [0, cy + 0.3, 0] });
      b.mark("top", [0, cy + 0.36, 0]);
    }
  },
  washStation: {
    desc: "Car-wash tunnel gantry, 3.4 m wide x 2.9 m: brush station (two spinning side rollers + top roller, brushPivotN), sprayer arch (nozzles with sprayN anchors, spray shown when on) or dryer (blower hood and side blowers, aimN); status lamp red/green follows the on state; spin rotates brushes / fans",
    category: "buildings",
    tags: ["car wash", "brush", "sprayer", "dryer", "gantry", "tunnel", "tycoon", "station"],
    variants: ["brush", "sprayer", "dryer"],
    slots: { frame: "metal.brushed", body: "paint.primary", brushA: "plastic.secondary", brushB: "plastic.accent", pipe: "metal.steel", hazard: "paint.accent" },
    anchors: ["pivot", "top", "label"],
    states: {
      on: {
        desc: "station running: spray / air visible, status lamp green; off: same machine powered down (brushes / nozzles stay, no spray), lamp red",
        default: true,
        apply: (obj, v) => {
          const s = obj.getObjectByName("spray");
          if (s) {
            s.visible = !!v;
            s.traverse((o) => {
              o.castShadow = false;
            });
          }
          setMat(obj, "status", v ? "glow.ok" : "glow.bad");
        }
      },
      spin: {
        desc: 'brush / fan rotation in radians (animate yourself: setAssetState(st, "spin", t * 6))',
        default: 0,
        range: [0, TAU],
        apply: (obj, v) => {
          const a = Number(v);
          spinParts(obj, ["brushL"], "y", a);
          spinParts(obj, ["brushR"], "y", -a);
          spinParts(obj, ["brushTop", "fanL", "fanR"], "x", a);
        }
      }
    },
    gallery: { sprayer: { variant: "sprayer" }, dryer: { variant: "dryer" }, off: { variant: "sprayer", state: { on: false } } },
    build(c) {
      const b = c.b;
      const W = 3.4;
      const H = 2.9;
      const frame = c.m("frame");
      const body = c.m("body");
      const legX = W / 2 - 0.1;
      for (const s of [-1, 1]) {
        b.add(rboxN(0.18, H - 0.3, 0.22, 0.02, 1, 4, 1), frame, { p: [s * legX, (H - 0.3) / 2, 0] });
        b.add(rbox(0.34, 0.03, 0.5, 8e-3), "metal.dark", { p: [s * legX, 0.015, 0] });
        for (let k = 0; k < 5; k++) b.add(rbox(0.185, 0.08, 0.225, 4e-3), k % 2 ? "paint.dark" : c.m("hazard"), { p: [s * legX, 0.2 + k * 0.08, 0] });
        b.add(rbox(0.1, 0.12, 2, 0.02), c.m("hazard"), { p: [s * 1.05, 0.06, 0] });
        b.add(rbox(0.52, 0.012, 0.12, 4e-3), "metal.dark", { p: [s * 1.32, 6e-3, 0] });
      }
      b.add(rbox(W + 0.1, 0.42, 0.6, 0.04), body, { p: [0, H - 0.21, 0] });
      b.add(rbox(W + 0.12, 0.05, 0.62, 0.015), frame, { p: [0, H - 0.44, 0] });
      const text = c.variant === "sprayer" ? "RINSE" : c.variant === "dryer" ? "DRY" : "WASH";
      labelPlate(b.at({ p: [0, H - 0.21, 0.3 + 4e-3] }), { w: 1, h: 0.26, text, bg: "#f3efe6", fg: "#2e3038", plate: "paint.white", t: 4e-3 });
      const st = b.part("status", { p: [legX - 0.05, H + 0.03, 0.15] });
      st.add(cyl(0.12, 0.14, 18), "glow.ok");
      st.add(sphere(0.12, 18, 8).scale(1, 0.6, 1), "glow.ok", { p: [0, 0.14, 0] });
      b.add(cyl(0.145, 0.035, 18), "metal.dark", { p: [legX - 0.05, H, 0.15] });
      if (c.variant === "brush") {
        const bh = 1.95;
        const br = 0.35;
        for (const s of [-1, 1]) {
          const x = s * (legX - 0.6);
          b.add(rbox(0.56, 0.1, 0.12, 0.02), frame, { p: [s * (legX - 0.28), H - 0.5, 0] });
          b.add(cyl(0.05, 0.2, 10), "metal.dark", { p: [x, H - 0.7, 0] });
          const p = b.part(s < 0 ? "brushL" : "brushR", { p: [x, 0.25, 0] });
          p.add(cyl(0.045, bh + 0.25, 10), "metal.dark");
          rollerBrush(p.at({ p: [0, 0.05, 0] }), bh, br, c.m("brushA"), c.m("brushB"), 3 + s);
          p.add(cyl(0.12, 0.05, 14), frame, { p: [0, bh + 0.08, 0] });
          b.mark(`brushPivot${s < 0 ? 0 : 1}`, [x, 0.25, 0]);
        }
        const tb = b.part("brushTop", { p: [0, H - 0.8, 0] });
        tb.add(rod([-1, 0, 0], [1, 0, 0], 0.035, 0.035, 10), "metal.dark");
        rollerBrush(tb.at({ p: [-0.85, 0, 0], r: [0, 0, -PI / 2] }), 1.7, 0.24, c.m("brushB"), c.m("brushA"), 11);
        for (const s of [-1, 1]) b.add(rod([s * 1, H - 0.8, 0], [s * 1, H - 0.44, 0], 0.03, 0.03, 8), frame);
        b.mark("brushPivot2", [0, H - 0.8, 0]);
        b.mark("pivot", [-(legX - 0.6), 0.25, 0]);
      } else if (c.variant === "sprayer") {
        const px = legX - 0.2;
        const py = H - 0.58;
        const pipe = c.m("pipe");
        b.add(sweep([[-px, 0.25, 0], [-px, py, 0], [px, py, 0], [px, 0.25, 0]], 0.04, { seg: 48, radial: 10, curve: "linear", caps: true }), pipe);
        for (const s of [-1, 1]) b.add(rbox(0.16, 0.06, 0.08, 0.01), "metal.dark", { p: [s * (legX - 0.1), 0.9, 0] });
        b.add(rbox(0.16, 0.2, 0.14, 0.02), c.m("hazard"), { p: [-px, 0.35, 0] });
        const spray = b.part("spray");
        const noz = [];
        for (const s of [-1, 1]) for (const y of [0.55, 1, 1.45, 1.9]) noz.push([[s * px, y, 0], [-s, -0.2, 0]]);
        for (const x of [-0.9, -0.3, 0.3, 0.9]) noz.push([[x, py, 0], [0, -1, 0]]);
        noz.forEach(([p, d], i) => {
          const L = Math.hypot(d[0], d[1], d[2]);
          const dir = [d[0] / L, d[1] / L, d[2] / L];
          const f = b.at({ p, r: aim(dir) });
          f.add(cyl(0.055, 0.1, 10).rotateX(PI / 2), "metal.dark", { p: [0, 0, 0.01] });
          nozzleTip(f.at({ p: [0, 0, 0.06], r: [PI / 2, 0, 0] }), { type: "spray", look: "metal.brass", accent: "plastic.dark", size: 1.8, anchors: false });
          const tip = [p[0] + dir[0] * 0.15, p[1] + dir[1] * 0.15, p[2] + dir[2] * 0.15];
          b.mark(`spray${i}`, tip, aim(dir));
          const fan = lathe([[4e-3, 0], [0.05, 0.2], [0.13, 0.6], [0, 0.62]], 16, 0).scale(1, 1, 0.1);
          spray.at({ p: tip, r: aim(dir) }).at({ r: [PI / 2, 0, 0] }).add(fan, sprayMat());
        });
        b.mark("pivot", [0, py, 0]);
      } else {
        b.add(rbox(2.2, 0.32, 0.7, 0.06), body, { p: [0, H - 0.62, 0] });
        for (let k = 0; k < 9; k++) b.add(cbox(0.03, 0.03, 0.6), "paint.dark", { p: [-0.96 + k * 0.24, H - 0.79, 0] });
        for (const x of [-0.7, 0, 0.7]) b.add(lathe([[0.1, 0.01], [0.05, -0.115], [0.06, -0.12], [0.08, -0.12], [0.12, 0.01]], 14, 40), "metal.dark", { p: [x, H - 0.78, 0.22] });
        b.add(rbox(2.24, 0.04, 0.72, 0.012), frame, { p: [0, H - 0.46, 0] });
        const spray = b.part("spray");
        for (const s of [-1, 1]) {
          const x = s * (legX - 0.32);
          const tilt = s * 0.45;
          b.add(rbox(0.2, 0.4, 0.3, 0.03), frame, { p: [s * (legX - 0.12), 1.35, 0] });
          const pod = b.at({ p: [x, 1.35, 0], r: [0, 0, tilt] });
          pod.add(lathe([[0, -0.2], [0.26, -0.2], [0.3, 0], [0.26, 0.2], [0, 0.2]], 20, 40).rotateZ(PI / 2), body);
          pod.add(torus(0.24, 0.022, 6, 24).rotateY(PI / 2), "metal.chrome", { p: [-s * 0.2, 0, 0] });
          for (let k = -3; k <= 3; k++) {
            const zz = Math.sqrt(Math.max(0, 0.24 * 0.24 - (k * 0.06) ** 2)) * 0.96;
            pod.add(rbox(0.012, 0.022, zz * 2, 4e-3), "metal.chrome", { p: [-s * 0.205, k * 0.06, 0] });
          }
          pod.add(rbox(0.012, 0.46, 0.03, 4e-3), "metal.chrome", { p: [-s * 0.21, 0, 0] });
          const mount = b.part(s < 0 ? "fanLMount" : "fanRMount", { p: pod.point([-s * 0.15, 0, 0]), r: [0, 0, tilt] });
          const fan = mount.part(s < 0 ? "fanL" : "fanR");
          for (let k = 0; k < 5; k++) fan.add(rbox(0.01, 0.2, 0.08, 4e-3), "paint.dark", { p: [0, Math.cos(k / 5 * TAU) * 0.11, Math.sin(k / 5 * TAU) * 0.11], r: [-(k / 5) * TAU, 0, 0.4] });
          fan.add(sphere(0.05, 10, 8), "metal.chrome");
          const dir = [-s * Math.cos(0.45), -Math.sin(0.45), 0];
          b.mark(`aim${s < 0 ? 0 : 1}`, pod.point([-s * 0.22, 0, 0]), aim(dir));
          puffs(spray.at({ p: pod.point([-s * 0.36, 0, 0]), r: [0, 0, s * PI / 2 + tilt] }), { n: 4, r: 0.07, rise: 0.5, seed: 3 + s, name: s < 0 ? "airL" : "airR" });
        }
        puffs(spray.at({ p: [0, H - 0.92, 0.22], r: [PI, 0, 0] }), { n: 5, r: 0.09, rise: 0.6, seed: 9, name: "airTop" });
        b.mark("aim2", [0, H - 0.9, 0.22], aim([0, -1, 0]));
        b.mark("pivot", [-(legX - 0.32), 1.35, 0]);
      }
      b.mark("top", [0, H, 0]);
    }
  }
};
export {
  lib39b
};
