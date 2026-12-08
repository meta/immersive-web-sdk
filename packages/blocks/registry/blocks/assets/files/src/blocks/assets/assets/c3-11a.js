/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DataTexture,
  LinearFilter,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  RGBAFormat,
  SRGBColorSpace,
  Vector3
} from "@iwsdk/core";
import { lathe, noise3, paint, rbox } from "../core.js";
import { cbox, cyl, deform, disc, extrude, grain, rboxN, roundShape, sphere, sweep, torus } from "../geo.js";
import { M, shaderSafeName, tint } from "../look.js";
import { labelPlate } from "../parts/controls.js";
const PI = Math.PI;
function rod(a, b, ra, rb = ra, seg = 8) {
  const A = new Vector3(...a);
  const dir = new Vector3(...b).sub(A);
  const len = dir.length();
  const g = new CylinderGeometry(rb, ra, len, seg, Math.max(1, Math.min(10, Math.round(len / 0.1))));
  g.deleteAttribute("uv");
  g.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), dir.normalize()));
  g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  return g;
}
function bx(b, w, h, d, look, p, r = 6e-3, rot) {
  b.add(rbox(w, h, d, r), look, { p, r: rot });
}
function wbx(b, w, h, d, look, p, axis = "x", r = 6e-3, seed = 3) {
  const len = axis === "x" ? w : axis === "y" ? h : d;
  const n = Math.max(1, Math.min(12, Math.round(len / 0.15)));
  const g = rboxN(w, h, d, r, axis === "x" ? n : 1, axis === "y" ? n : 1, axis === "z" ? n : 1);
  grain(g, { axis, strength: 0.12, seed, scale: 26, ends: [-len / 2, len / 2] });
  b.add(g, look, { p });
}
function taper(wb, wt, h, r = 4e-3) {
  const g = rboxN(wb, h, wb, r, 1, 3, 1);
  return deform(
    g,
    (v) => {
      const t = v.y / h + 0.5;
      const s = (wb + (wt - wb) * t) / wb;
      v.x *= s;
      v.z *= s;
      v.y += h / 2;
    },
    true
  );
}
function rleg(r0, r1, h, seg = 12) {
  return lathe(
    [
      [0, 0],
      [r0 * 0.85, 0],
      [r0, 8e-3],
      [r1, h - 6e-3],
      [r1 * 0.85, h],
      [0, h]
    ],
    seg
  );
}
function cushion(w, h, d, r, puff = 0.015) {
  const g = rboxN(w, h, d, r, 4, 1, 4);
  return deform(
    g,
    (v) => {
      const k = Math.max(0, 1 - (2 * v.x / w) ** 2) * Math.max(0, 1 - (2 * v.z / d) ** 2);
      v.y += Math.sign(v.y) * puff * k;
    },
    true
  );
}
function tufted(w, h, d, r, grooves, puff = 0.012) {
  const g = rboxN(w, h, d, r, 4, 1, 14);
  return deform(g, (v) => {
    const k = Math.max(0, 1 - (2 * v.x / w) ** 2) * Math.max(0, 1 - (2 * v.z / d) ** 2);
    let dip = 0;
    for (const z of grooves) dip += Math.exp(-(((v.z - z) / 0.018) ** 2));
    v.y += v.y > 0 ? puff * k - 0.018 * Math.min(1, dip) * Math.min(1, k * 3) : -puff * k * 0.5;
  });
}
function pillow(w, h, d) {
  const g = rboxN(w, h, d, Math.min(h, d) * 0.45, 6, 1, 4);
  return deform(g, (v) => {
    const kx = Math.max(0, 1 - (2 * v.x / w) ** 2);
    const kz = Math.max(0, 1 - (2 * v.z / d) ** 2);
    v.y *= 0.22 + 0.78 * Math.sqrt(kx * kz);
    v.y -= 0.012 * (1 - kx) * (1 - kz) + (v.y > 0 ? 0.01 * Math.exp(-((v.x / (w * 0.25)) ** 2 + (v.z / (d * 0.3)) ** 2)) : 0);
  });
}
function ringShape(w, h, iw, ih, r, ir) {
  const s = roundShape(
    [
      [-w / 2, -h / 2],
      [w / 2, -h / 2],
      [w / 2, h / 2],
      [-w / 2, h / 2]
    ],
    r
  );
  const hole = roundShape(
    [
      [-iw / 2, -ih / 2],
      [-iw / 2, ih / 2],
      [iw / 2, ih / 2],
      [iw / 2, -ih / 2]
    ],
    ir
  );
  s.holes.push(hole);
  return s;
}
function slide(name, travel, desc) {
  return {
    desc,
    default: 0,
    range: [0, 1],
    apply: (obj, v) => {
      var _a;
      const p = obj.getObjectByName(name);
      if (p) p.position.z = ((_a = p.userData).z0 ?? (_a.z0 = p.position.z)) + travel * Number(v);
    }
  };
}
const doorsState = {
  desc: "doors open 0..1 (100 degrees at 1)",
  default: 0,
  range: [0, 1],
  apply: (obj, v) => {
    const a = 1.75 * Math.min(1, Math.max(0, Number(v)));
    obj.traverse((o) => {
      if (o.name !== "doorL" && o.name !== "door" && o.name !== "doorR") return;
      const s = o.userData.swing ?? (o.name === "doorR" ? 1 : -1);
      o.rotation.y = s * a;
    });
  }
};
function liftState(travel, desc, def = 0.3) {
  return {
    desc,
    default: def,
    range: [0, 1],
    apply: (obj, v) => {
      var _a;
      const p = obj.getObjectByName("lift");
      if (p) p.position.y = ((_a = p.userData).y0 ?? (_a.y0 = p.position.y)) + travel * Number(v);
    }
  };
}
function showState(part, desc, def = true) {
  return {
    desc,
    default: def,
    apply: (obj, v) => {
      const p = obj.getObjectByName(part);
      if (p) p.visible = !!v;
    }
  };
}
const BOOKS = ["paint.primary", "paint.secondary", "paint.accent", "fabric.dark", "paper.white", "fabric.denim", "leather", "wood.dark", "fabric.velvet"];
function books(b, x0, x1, y, zf, depth, maxH, rnd) {
  let x = x0;
  let n = 0;
  while (x < x1 - 0.025) {
    if (n > 3 && rnd() < 0.06) {
      x += 0.05 + rnd() * 0.07;
      n = 0;
      continue;
    }
    const t = 0.018 + rnd() * 0.028;
    if (x + t > x1) break;
    const h = maxH * (0.7 + rnd() * 0.3);
    const d = depth * (0.72 + rnd() * 0.25);
    b.add(cbox(t, h, d, 3e-3), BOOKS[Math.floor(rnd() * BOOKS.length)], { p: [x + t / 2, y + h / 2, zf - d / 2] });
    x += t + 15e-4;
    n++;
  }
  if (x1 - x > 0.06) {
    const h = maxH * 0.85;
    const a = 0.3;
    b.add(cbox(0.026, h, depth * 0.8, 3e-3), BOOKS[Math.floor(rnd() * BOOKS.length)], {
      p: [x + 0.014 + Math.sin(a) * h / 2, y + Math.cos(a) * h / 2 + 6e-3, zf - depth * 0.4],
      r: [0, 0, -a]
    });
  }
}
function jar(b, r, h, look, p, lidLook, seg = 14) {
  b.add(
    lathe(
      [
        [0, 0],
        [r * 0.8, 0],
        [r, h * 0.15],
        [r, h * 0.78],
        [r * 0.72, h * 0.9],
        [r * 0.72, h],
        [0, h]
      ],
      seg
    ),
    look,
    { p }
  );
  if (lidLook) b.add(cyl(r * 0.78, h * 0.08, seg), lidLook, { p: [p[0], p[1] + h, p[2]] });
}
const rect = (x0, y0, x1, y1) => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1]
];
const circ = (cx, cy, r, n = 10) => Array.from({ length: n }, (_, i) => [cx + Math.cos(i / n * PI * 2) * r, cy + Math.sin(i / n * PI * 2) * r]);
const TOOL_SIL = {
  hammer: {
    w: 0.12,
    pieces: [
      { pts: [[-0.06, 4e-3], [0.04, 4e-3], [0.062, 0.016], [0.04, 0.034], [-0.06, 0.034]], k: "metal", r: 4e-3 },
      { pts: [[-0.013, -0.27], [0.013, -0.27], [0.011, 4e-3], [-0.011, 4e-3]], k: "wood", r: 6e-3 }
    ],
    // oval hickory handle, forged head with a round striking face and a curved claw
    solid: (b, l) => {
      b.add(sweep([[0, -0.268, 0.014], [0, -0.13, 0.014], [0, 0.012, 0.014]], (t) => [0.0125 - t * 2e-3, 95e-4 - t * 15e-4], { seg: 8, radial: 8, up: [1, 0, 0] }), l.wood);
      b.add(cbox(0.07, 0.03, 0.026, 6e-3), l.metal, { p: [-0.012, 0.019, 0.014] });
      b.add(rod([-0.047, 0.019, 0.014], [-0.062, 0.019, 0.014], 0.0135, 0.015, 10), l.metal);
      b.add(sweep([[0.022, 0.024, 0.014], [0.045, 0.026, 0.014], [0.062, 0.012, 0.014]], (t) => [0.011 - t * 8e-3, 0.012 - t * 6e-3], { seg: 6, radial: 6, up: [0, 0, 1] }), l.metal);
    }
  },
  saw: {
    w: 0.15,
    pieces: [
      { pts: [[-0.045, -0.05], [0.055, -0.05], [0.03, -0.4], [-0.015, -0.4]], k: "metal", r: 4e-3, t: 4e-3 },
      { pts: [[-0.06, -0.05], [0.07, -0.05], [0.062, 0.04], [-0.052, 0.04]], k: "wood", r: 0.018 }
    ]
  },
  wrench: {
    w: 0.07,
    pieces: [
      { pts: rect(-9e-3, -0.17, 9e-3, -0.01), k: "metal", r: 3e-3, t: 8e-3 },
      { pts: [[-0.026, 0], [-0.012, -0.022], [0.012, -0.022], [0.026, 0], [0.024, 0.028], [8e-3, 0.028], [8e-3, 8e-3], [-8e-3, 8e-3], [-8e-3, 0.028], [-0.024, 0.028]], k: "metal", r: 4e-3 },
      { pts: circ(0, -0.18, 0.017), k: "metal" }
    ]
  },
  square: {
    w: 0.17,
    pieces: [{ pts: [[-0.016, -0.3], [0.014, -0.3], [0.014, -0.012], [0.15, -0.012], [0.15, 0.016], [-0.016, 0.016]], k: "metal", r: 3e-3, t: 5e-3 }]
  },
  pliers: {
    w: 0.08,
    pieces: [
      { pts: [[-0.034, -0.17], [-0.016, -0.17], [-2e-3, -0.025], [-0.014, -0.025]], k: "grip", r: 6e-3 },
      { pts: [[0.016, -0.17], [0.034, -0.17], [0.014, -0.025], [2e-3, -0.025]], k: "grip", r: 6e-3 },
      { pts: [[-0.014, -0.028], [0.014, -0.028], [8e-3, 0.05], [-8e-3, 0.05]], k: "metal", r: 4e-3 }
    ],
    // dipped round grips on the extruded jaws
    flat: [2],
    solid: (b, l) => {
      for (const s of [-1, 1]) b.add(sweep([[s * 8e-3, -0.03, 0.012], [s * 0.016, -0.09, 0.012], [s * 0.025, -0.168, 0.012]], (t) => 75e-4 + t * 15e-4, { seg: 6, radial: 8, caps: [true, "round"] }), l.grip);
    }
  },
  screwdriver: {
    w: 0.05,
    pieces: [
      { pts: rect(-0.016, 0, 0.016, 0.1), k: "grip", r: 0.01 },
      { pts: rect(-35e-4, -0.13, 35e-4, 2e-3), k: "metal", r: 1e-3, t: 7e-3 }
    ],
    // turned handle with a ferrule, round shank, flattened tip
    solid: (b, l) => {
      b.add(lathe([[0, 0], [0.011, 0], [0.016, 0.014], [0.016, 0.084], [0.012, 0.1], [0, 0.1]], 10), l.grip, { p: [0, 0, 0.017] });
      b.add(cyl(8e-3, 0.012, 10), l.metal, { p: [0, -8e-3, 0.017] });
      b.add(rod([0, -0.12, 0.017], [0, -6e-3, 0.017], 35e-4, 35e-4, 8), l.metal);
      b.add(cbox(9e-3, 0.014, 2e-3, 6e-4), l.metal, { p: [0, -0.126, 0.017] });
    }
  }
};
function grow(pts, d) {
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  return pts.map(([x, y]) => {
    const l = Math.hypot(x - cx, y - cy) || 1;
    return [cx + (x - cx) * (l + d) / l, cy + (y - cy) * (l + d) / l];
  });
}
function pegboard(b0, o) {
  const t = o.t ?? 0.012;
  const f = 0.03;
  const bz = o.battens ? 0.02 : 0;
  if (o.battens) {
    for (const y of [0.14, o.h - 0.14]) bx(b0, o.w - 0.1, 0.06, 0.0196, o.frame, [0, y, 98e-4], 4e-3);
  }
  const b = bz ? b0.at({ p: [0, 0, bz] }) : b0;
  bx(b, o.w - f * 2 + 4e-3, o.h - f * 2 + 4e-3, t, o.board, [0, o.h / 2, t / 2 + 4e-3], 2e-3);
  const ft = t + 0.016;
  bx(b, o.w, f, ft, o.frame, [0, f / 2, ft / 2], 5e-3);
  bx(b, o.w, f, ft, o.frame, [0, o.h - f / 2, ft / 2], 5e-3);
  bx(b, f, o.h - f * 2, ft, o.frame, [-o.w / 2 + f / 2, o.h / 2, ft / 2], 5e-3);
  bx(b, f, o.h - f * 2, ft, o.frame, [o.w / 2 - f / 2, o.h / 2, ft / 2], 5e-3);
  const tf = t + 4e-3;
  const s = 0.05;
  const nx = Math.floor((o.w - f * 2 - 0.02) / s);
  const ny = Math.floor((o.h - f * 2 - 0.02) / s);
  const x0 = -(nx * s) / 2;
  const y0 = o.h / 2 - ny * s / 2;
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) b.add(disc(38e-4, 5).rotateX(PI / 2), o.hole, { p: [x0 + i * s, y0 + j * s, tf + 6e-4] });
  const tools = b.part("tools");
  const look = { wood: o.wood, metal: o.metal, grip: o.grip };
  let n = 0;
  for (const [hy, names] of o.rows) {
    const total = names.reduce((a, k) => a + TOOL_SIL[k].w, 0);
    const gap = (o.w - f * 2 - total) / (names.length + 1);
    let x = -o.w / 2 + f + gap;
    for (const k of names) {
      const sil = TOOL_SIL[k];
      const hx = x0 + Math.round((x + sil.w / 2 - x0) / s) * s;
      const hyS = y0 + Math.round((hy - y0) / s) * s;
      for (const pc of sil.pieces) {
        const g = extrude(roundShape(grow(pc.pts, 6e-3), (pc.r ?? 0) + 4e-3, 2), 12e-4, { bevel: 0 });
        b.add(g, o.outline, { p: [hx, hyS, tf + 12e-4] });
        const pi = sil.pieces.indexOf(pc);
        if (!o.missing?.includes(k) && (!sil.solid || sil.flat?.includes(pi))) {
          const depth = pc.t ?? (pc.k === "metal" ? 0.015 : 0.018);
          tools.add(extrude(roundShape(pc.pts, pc.r ?? 0, 2), depth, { bevel: 15e-4, bevelSegs: 1 }), look[pc.k], { p: [hx, hyS, tf + 0.014] });
        }
      }
      if (sil.solid && !o.missing?.includes(k)) sil.solid(tools.at({ p: [hx, hyS, tf + 2e-3] }), look);
      const hz = tf + 0.055;
      b.add(rod([hx, hyS - 4e-3, tf], [hx, hyS - 4e-3, hz], 32e-4, 32e-4, 8), o.metal);
      b.add(rod([hx, hyS - 4e-3, hz], [hx, hyS + 0.016, hz + 5e-3], 32e-4, 32e-4, 8), o.metal);
      b.add(sphere(32e-4, 8, 4), o.metal, { p: [hx, hyS - 4e-3, hz] });
      b.mark(`peg${n++}`, [hx, hyS, hz]);
      x += sil.w + gap;
    }
  }
  return n;
}
const TABLE = {
  square: { w: 0.9, d: 0.9, h: 0.75 },
  round: { w: 1, d: 1, h: 0.75 },
  dining: { w: 1.8, d: 0.9, h: 0.76 },
  tea: { w: 1, d: 0.6, h: 0.38 },
  picnic: { w: 1.8, d: 0.75, h: 0.76 }
};
const groupA = {
  table: {
    desc: "Table, wooden top with apron and tapered / turned legs: square cafe 0.9 m, round pedestal 1 m, long dining 1.8 m, low tea table 0.38 m high, picnic table with attached benches (seat, seat2)",
    category: "furniture",
    tags: ["table", "dining", "cafe", "tea table", "picnic", "surface", "counter"],
    variants: ["square", "round", "dining", "tea", "picnic"],
    slots: { top: "wood.light", frame: "wood.mid", accent: "metal.brass" },
    anchors: ["top"],
    gallery: { round: { variant: "round" }, dining: { variant: "dining" }, tea: { variant: "tea" }, picnic: { variant: "picnic" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const { w, d, h } = TABLE[v] ?? TABLE.square;
      const top = c.m("top");
      const frame = c.m("frame");
      const acc = c.m("accent");
      if (v === "round") {
        const R = w / 2;
        b.add(
          lathe(
            [
              [0, -0.032],
              [R - 0.012, -0.032],
              [R, -0.02],
              [R, -6e-3],
              [R - 8e-3, 0],
              [0, 0]
            ],
            48
          ),
          top,
          { p: [0, h, 0] }
        );
        b.add(cyl(R * 0.42, 0.03, 24), frame, { p: [0, h - 0.062, 0] });
        b.add(
          lathe(
            [
              [0, 0.1],
              [0.07, 0.1],
              [0.075, 0.14],
              [0.05, 0.2],
              [0.045, 0.4],
              [0.06, 0.48],
              [0.045, 0.56],
              [0.045, h - 0.06],
              [0, h - 0.06]
            ],
            20
          ),
          frame
        );
        b.add(torus(0.064, 8e-3, 6, 24).rotateX(PI / 2), acc, { p: [0, 0.48, 0] });
        for (let i = 0; i < 4; i++) {
          const a = i / 4 * PI * 2 + PI / 4;
          const ex = Math.cos(a) * 0.34;
          const ez = Math.sin(a) * 0.34;
          b.add(rod([0, 0.12, 0], [ex, 0.03, ez], 0.032, 0.02, 10), frame);
          b.add(cyl(0.024, 0.03, 12), acc, { p: [ex, 0, ez] });
        }
      } else if (v === "picnic") {
        const n = 5;
        const sw = d / n;
        for (let i = 0; i < n; i++) wbx(b, w, 0.04, sw - 8e-3, top, [0, h - 0.02, -d / 2 + sw * (i + 0.5)], "x", 8e-3, [3, 5, 3, 5, 3][i]);
        const bz = 0.6;
        const sy = 0.44;
        for (const x of [-w * 0.36, w * 0.36]) {
          bx(b, 0.05, 0.08, d * 0.9, frame, [x, h - 0.08, 0], 8e-3);
          for (const s of [-1, 1]) b.add(rod([x, 0, s * 0.6], [x, h - 0.06, -s * 0.12], 0.026, 0.026, 8), frame);
          bx(b, 0.05, 0.08, bz * 2 + 0.3, frame, [x, sy - 0.08, 0], 8e-3);
          for (const z of [-0.18, 0.18]) b.add(cyl(9e-3, 6e-3, 8).rotateZ(PI / 2), acc, { p: [x + 0.028, h - 0.08, z] });
          for (const z of [-bz, bz]) b.add(cyl(9e-3, 6e-3, 8).rotateZ(PI / 2), acc, { p: [x + 0.028, sy - 0.08, z] });
        }
        for (const s of [-1, 1]) {
          for (let i = 0; i < 2; i++) wbx(b, w, 0.04, 0.13, top, [0, sy - 0.02, s * (bz - 0.07 + i * 0.14)], "x", 8e-3, 11 + i);
          b.mark(s > 0 ? "seat" : "seat2", [0, sy, s * bz], s > 0 ? [0, PI, 0] : [0, 0, 0]);
        }
      } else {
        const tea = v === "tea";
        const dining = v === "dining";
        const tt = tea ? 0.045 : 0.032;
        if (dining) {
          const be = 0.07;
          wbx(b, w - be * 2, tt, d, top, [0, h - tt / 2, 0], "x", 0.01);
          for (const s of [-1, 1]) {
            wbx(b, be, tt, d + 0.01, top, [s * (w / 2 - be / 2), h - tt / 2, 0], "z", 0.01, 7);
            b.add(cbox(4e-3, 2e-3, d - 0.02, 6e-4), frame, { p: [s * (w / 2 - be), h + 4e-4, 0] });
          }
        } else wbx(b, w, tt, d, top, [0, h - tt / 2, 0], "x", 0.01);
        const inset = tea ? 0.07 : 0.06;
        const lw = tea ? 0.055 : 0.05;
        const ah = tea ? 0.06 : 0.09;
        bx(b, w - inset * 2, ah, 0.022, frame, [0, h - tt - ah / 2, d / 2 - inset], 4e-3);
        bx(b, w - inset * 2, ah, 0.022, frame, [0, h - tt - ah / 2, -d / 2 + inset], 4e-3);
        bx(b, 0.022, ah, d - inset * 2, frame, [w / 2 - inset, h - tt - ah / 2, 0], 4e-3);
        bx(b, 0.022, ah, d - inset * 2, frame, [-w / 2 + inset, h - tt - ah / 2, 0], 4e-3);
        for (const sx of [-1, 1])
          for (const sz of [-1, 1]) {
            const x = sx * (w / 2 - inset);
            const z = sz * (d / 2 - inset);
            if (tea) {
              b.add(taper(lw, lw * 1.1, h - tt), frame, { p: [x, 0, z] });
              bx(b, 0.06, 5e-3, 0.06, acc, [sx * (w / 2 - 0.042), h + 22e-4, sz * (d / 2 - 0.042)], 2e-3);
            } else {
              b.add(taper(lw * 0.62, lw, h - tt - 0.02), frame, { p: [x, 0.02, z] });
              b.add(cyl(lw * 0.36, 0.02, 10), acc, { p: [x, 0, z] });
            }
          }
        if (tea) wbx(b, w - inset * 2 - lw, 0.016, d - inset * 2 - lw, top, [0, 0.08, 0], "x", 4e-3, 9);
        else {
          const sy = 0.16;
          const xl = w / 2 - inset;
          const zl = d / 2 - inset;
          for (const sx of [-1, 1]) bx(b, 0.026, 0.04, zl * 2, frame, [sx * xl, sy, 0], 5e-3);
          bx(b, xl * 2, 0.036, 0.024, frame, [0, sy, 0], 5e-3);
          if (dining) for (const sx of [-1, 1]) b.add(cyl(7e-3, 4e-3, 8).rotateZ(PI / 2), acc, { p: [sx * (xl + 0.015), sy, 0] });
        }
      }
      b.mark("top", [0, h, 0]);
    }
  },
  desk: {
    desc: "Office desk 1.4 x 0.7 m, 0.75 m high: wooden top with a dark edge band, three-drawer pedestal (drawer0 top .. drawer2) with 10 cm bar pulls, panel leg, recessed modesty panel, cable grommet",
    category: "furniture",
    tags: ["desk", "office", "study", "workstation", "drawers"],
    slots: { top: "wood.light", body: "paint.white", handle: "metal.dark", accent: "plastic.dark", edge: "wood.dark" },
    anchors: ["top", "drawer0", "drawer1", "drawer2"],
    ao: 0.55,
    states: {
      drawer0: slide("drawer0", 0.3, "top drawer open 0..1"),
      drawer1: slide("drawer1", 0.3, "middle drawer open 0..1"),
      drawer2: slide("drawer2", 0.3, "bottom drawer open 0..1")
    },
    gallery: { open: { state: { drawer0: 1 } } },
    build(c) {
      const b = c.b;
      const W = 1.4;
      const D = 0.7;
      const H = 0.75;
      const tt = 0.03;
      const body = c.m("body");
      const acc = c.m("accent");
      wbx(b, W - 8e-3, tt, D - 8e-3, c.m("top"), [0, H - tt / 2, 0], "x", 6e-3);
      bx(b, W, tt - 4e-3, D, c.m("edge"), [0, H - tt / 2, 0], 4e-3);
      const pw = 0.42;
      const px = -W / 2 + pw / 2 + 0.02;
      const pd = D - 0.06;
      const ph = H - tt - 0.04;
      const st = 0.018;
      for (const s of [-1, 1]) b.add(rboxN(st, ph, pd, 4e-3, 1, 6, 2), body, { p: [px + s * (pw / 2 - st / 2), 0.04 + ph / 2, 0] });
      sideFrame(b, px - pw / 2, -1, 0.04, ph, pd, body, 0.05);
      bx(b, pw, 0.04, pd - 0.03, acc, [px, 0.02, -0.01], 4e-3);
      bx(b, pw - st * 2, st, pd, body, [px, 0.04 + st / 2, 0], 3e-3);
      b.add(rboxN(pw - st * 2, ph, st, 3e-3, 2, 6, 1), body, { p: [px, 0.04 + ph / 2, -pd / 2 + st / 2] });
      const hs = [0.14, 0.2, 0.28];
      let y = H - tt - 4e-3;
      for (let i = 0; i < 3; i++) {
        y -= hs[i];
        sdrawer(b, { w: pw - st * 2 - 4e-3, h: hs[i] - 6e-3, d: pd - 0.04, look: body, front: body, handle: c.m("handle"), at: [px, y + 3e-3, pd / 2], name: `drawer${i}`, contents: i === 0 ? "desk" : void 0 });
      }
      const lh = H - tt - 0.03;
      b.add(rboxN(0.03, lh, D - 0.06, 6e-3, 1, 6, 3), body, { p: [W / 2 - 0.035, 0.03 + lh / 2, 0] });
      sideFrame(b, W / 2 - 0.02, 1, 0.03, lh, D - 0.06, body, 0.05);
      bx(b, 0.04, 0.03, D - 0.04, acc, [W / 2 - 0.035, 0.015, 0], 4e-3);
      const mx0 = px + pw / 2;
      const mx1 = W / 2 - 0.05;
      const mw = mx1 - mx0;
      b.add(rboxN(mw + 4e-3, 0.42, 0.018, 4e-3, 4, 4, 1), body, { p: [(mx0 + mx1) / 2, H - tt - 0.21, -D / 2 + 0.03 + 9e-3] });
      bx(b, mw - 0.04, 0.012, 4e-3, acc, [(mx0 + mx1) / 2, H - tt - 0.4, -D / 2 + 0.03 + 0.02], 2e-3);
      b.add(cyl(0.03, 3e-3, 16), acc, { p: [W / 2 - 0.2, H - 1e-3, -D / 2 + 0.08] });
      b.mark("top", [0.15, H, 0]);
    }
  },
  workbench: {
    desc: "Workbench 1.6 x 0.65 m, 0.9 m work height: butcher-block or steel-edged top, beam / box-section legs, lower shelf, pegboard back with tools (peg0..N hooks, part tools) and a front vice (anchor vice; part jaw slides +Z)",
    category: "furniture",
    tags: ["workbench", "workshop", "bench", "vice", "pegboard", "tools", "garage", "maker"],
    variants: ["wood", "steel"],
    slots: { top: "wood.light", frame: "wood.mid", board: "cardboard", vice: "paint.primary", metal: "metal.steel", accent: "paint.accent" },
    anchors: ["top", "peg0", "peg1", "peg2", "vice", "jaw"],
    states: {
      vice: {
        desc: "vice opening 0..1 (jaw slides out up to 12 cm)",
        default: 0.25,
        range: [0, 1],
        apply: (obj, v) => {
          var _a;
          const j = obj.getObjectByName("jaw");
          if (j) j.position.z = ((_a = j.userData).z0 ?? (_a.z0 = j.position.z)) + 0.12 * Number(v);
        }
      },
      tools: showState("tools", "tools hanging on the pegboard (false = only the painted outlines)")
    },
    gallery: { steel: { variant: "steel", state: { vice: 0.8 } } },
    build(c) {
      const b = c.b;
      const steel = c.variant === "steel";
      const W = 1.6;
      const D = 0.65;
      const H = 0.9;
      const tt = steel ? 0.04 : 0.06;
      const top = c.m("top", steel ? "wood.mid" : void 0);
      const frame = c.m("frame", steel ? "paint.dark" : void 0);
      const metal = c.m("metal");
      if (steel) {
        wbx(b, W - 0.01, tt - 0.012, D - 0.01, top, [0, H - tt / 2 - 6e-3, 0], "x", 6e-3);
        b.add(rboxN(W, 0.012, D, 4e-3, 10, 1, 4), metal, { p: [0, H - 6e-3, 0] });
      } else {
        const n = 7;
        const sw = D / n;
        for (let i = 0; i < n; i++) wbx(b, W, tt, sw - 2e-3, top, [0, H - tt / 2, -D / 2 + sw * (i + 0.5)], "x", 5e-3, 20 + i);
      }
      const lx = W / 2 - 0.08;
      const lz = D / 2 - 0.07;
      const leg = steel ? 0.05 : 0.08;
      for (const sx of [-1, 1])
        for (const sz of [-1, 1]) {
          if (steel) bx(b, leg, H - tt, leg, frame, [sx * lx, (H - tt) / 2, sz * lz], 6e-3);
          else wbx(b, leg, H - tt, leg, frame, [sx * lx, (H - tt) / 2, sz * lz], "y", 8e-3, 5 + sx + sz);
        }
      for (const sx of [-1, 1]) bx(b, leg * 0.7, 0.08, D - 0.14 - leg, frame, [sx * lx, 0.16, 0], 6e-3);
      bx(b, W - 0.16 - leg, 0.09, leg * 0.6, frame, [0, H - tt - 0.045, lz], 6e-3);
      bx(b, W - 0.16 - leg, 0.09, leg * 0.6, frame, [0, H - tt - 0.045, -lz], 6e-3);
      wbx(b, W - 0.16 - leg, 0.02, D - 0.14 - leg * 0.6, steel ? c.m("accent") : top, [0, 0.21, 0], "x", 5e-3, 31);
      if (steel) {
        bx(b, 0.5, 0.18, D - 0.18, frame, [0.42, H - tt - 0.09, 0], 6e-3);
        for (let i = 0; i < 2; i++) {
          bx(b, 0.46, 0.075, 0.012, c.m("accent"), [0.42, H - tt - 0.05 - i * 0.085, (D - 0.18) / 2 + 6e-3], 4e-3);
          bx(b, 0.14, 0.012, 0.016, metal, [0.42, H - tt - 0.04 - i * 0.085, (D - 0.18) / 2 + 0.018], 4e-3);
        }
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) bx(b, 0.08, 6e-3, 0.08, metal, [sx * lx, 3e-3, sz * lz], 2e-3);
      }
      const pbH = 0.72;
      const pbY = H + 0.06;
      for (const sx of [-1, 1]) bx(b, 0.05, pbH + 0.08, 0.04, frame, [sx * (W / 2 - 0.03), H + (pbH + 0.08) / 2, -D / 2 + 0.02], 6e-3);
      pegboard(b.at({ p: [0, pbY, -D / 2 + 0.04] }), {
        w: W - 0.12,
        h: pbH,
        board: c.m("board"),
        frame,
        hole: "paint.dark",
        outline: c.m("accent"),
        wood: "wood.light",
        metal,
        grip: c.m("vice"),
        rows: [[pbH - 0.17, ["hammer", "saw", "wrench", "square", "pliers", "screwdriver", "screwdriver"]]],
        missing: ["square"]
      });
      const vx = -W / 2 + 0.28;
      const vz = D / 2;
      const vice = c.m("vice");
      bx(b, 0.2, 0.06, 0.12, vice, [vx, H - tt - 0.03, vz - 0.04], 8e-3);
      bx(b, 0.16, 0.07, 0.04, vice, [vx, H + 0.025, vz - 0], 8e-3);
      bx(b, 0.15, 0.04, 6e-3, metal, [vx, H + 0.04, vz + 0.023], 2e-3);
      const jaw = b.part("jaw", { p: [vx, H, vz + 0.05] });
      bx(jaw, 0.16, 0.07, 0.04, vice, [0, 0.025, 0], 8e-3);
      bx(jaw, 0.15, 0.04, 6e-3, metal, [0, 0.04, -0.023], 2e-3);
      const sy = -(tt + 0.03);
      bx(jaw, 0.1, tt + 0.05, 0.05, vice, [0, -(tt + 0.05) / 2, 0.02], 8e-3);
      jaw.add(rod([0, sy, -0.2], [0, sy, 0.07], 0.011, 0.011, 10), metal);
      jaw.add(rod([-0.11, sy, 0.075], [0.11, sy, 0.075], 7e-3, 7e-3, 8), metal);
      for (const s of [-1, 1]) jaw.add(sphere(0.013, 10, 8), metal, { p: [s * 0.115, sy, 0.075] });
      b.mark("vice", [vx, H + 0.04, vz + 0.03]);
      b.mark("top", [0.2, H, 0.05]);
    }
  },
  pegboard: {
    desc: "Pegboard shadow board 1.2 x 0.9 m (wall-hung, back on z = 0): hole grid, wood edge frame, painted tool outlines, hooks peg0..N and hanging hammer / saw / wrench / square / pliers / screwdrivers (part tools)",
    category: "furniture",
    tags: ["pegboard", "shadow board", "tools", "workshop", "garage", "wall", "hooks", "marble run"],
    slots: { board: "paint.white", frame: "wood.mid", outline: "paint.accent", handle: "wood.light", metal: "metal.steel", grip: "plastic.primary" },
    anchors: ["peg0", "peg1", "peg2", "peg3", "peg4", "peg5", "tools"],
    states: { tools: showState("tools", "tools hanging on the board (false = only the painted outlines)") },
    gallery: { empty: { state: { tools: false } } },
    build(c) {
      pegboard(c.b, {
        w: 1.2,
        h: 0.9,
        board: c.m("board"),
        frame: c.m("frame"),
        hole: "paint.dark",
        outline: c.m("outline"),
        wood: c.m("handle"),
        metal: c.m("metal"),
        grip: c.m("grip"),
        rows: [
          [0.76, ["hammer", "saw", "square", "wrench"]],
          [0.3, ["screwdriver", "screwdriver", "pliers", "wrench", "screwdriver"]]
        ],
        missing: ["pliers"],
        battens: true
      });
    }
  },
  shelf: {
    desc: "Shelving: bookcase 0.9 x 1.8 m with books, wall shelf on rails and brackets, steel storage rack with boxes, glass-door medicine cabinet with bottles (part door), slatted pottery glaze shelf with jars. Anchors shelf0 (lowest) upwards (shelf3, shelf4 on the taller variants)",
    category: "furniture",
    tags: ["shelf", "bookcase", "books", "rack", "storage", "medicine", "pottery", "glaze", "library", "wall shelf"],
    variants: ["bookcase", "wall", "rack", "medicine", "glaze"],
    slots: { body: "wood.mid", back: "wood.dark", accent: "metal.brass" },
    anchors: ["shelf0", "shelf1", "shelf2"],
    states: { open: doorsState },
    gallery: { wall: { variant: "wall" }, rack: { variant: "rack" }, medicine: { variant: "medicine", state: { open: 0.5 } }, glaze: { variant: "glaze" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const rnd = c.rnd;
      if (v === "bookcase") {
        const W = 0.9;
        const H = 1.8;
        const D = 0.32;
        const t = 0.022;
        const body = c.m("body");
        for (const s of [-1, 1]) wbx(b, t, H, D, body, [s * (W / 2 - t / 2), H / 2, 0], "y", 5e-3, 4 + s);
        wbx(b, W + 0.03, 0.03, D + 0.02, body, [0, H + 0.015, 5e-3], "x", 8e-3, 9);
        bx(b, W - t * 2, 0.07, 0.02, c.m("back"), [0, 0.035, D / 2 - 0.02], 4e-3);
        bx(b, W - t * 2 + 2e-3, H - 2e-3, 8e-3, c.m("back"), [0, H / 2, -D / 2 + 6e-3], 2e-3);
        const ys = [0.07, 0.42, 0.77, 1.12, 1.47];
        ys.forEach((y, i) => {
          wbx(b, W - t * 2 + 2e-3, t, D - 0.012, body, [0, y + t / 2, 2e-3], "x", 4e-3, 12 + i);
          b.mark(`shelf${i}`, [0, y + t, 0.02]);
          if (i < 4) books(b, -W / 2 + t + 0.01, W / 2 - t - (i === 1 ? 0.25 : 0.03), y + t, D / 2 - 0.02, D - 0.06, 0.3, rnd);
        });
        jar(b, 0.06, 0.16, "ceramic.celadon", [W / 2 - 0.13, 0.42 + t, 0]);
        books(b, -0.2, 0.2, 1.47 + t, D / 2 - 0.02, D - 0.06, 0.25, rnd);
        bx(b, W - t * 2, 0.04, 0.02, body, [0, H - 0.02, D / 2 - 0.01], 4e-3);
        bx(b, 0.12, 0.025, 4e-3, c.m("accent"), [0, H - 0.02, D / 2 + 2e-3], 2e-3);
      } else if (v === "wall") {
        const W = 0.8;
        const D = 0.22;
        const rail = "metal.dark";
        for (const s of [-1, 1]) bx(b, 0.02, 0.765, 0.01, rail, [s * 0.28, 0.3825, -D / 2 + 5e-3], 3e-3);
        [0.05, 0.4, 0.75].forEach((y, i) => {
          for (const s of [-1, 1]) {
            bx(b, 0.012, 0.012, D - 0.02, rail, [s * 0.28, y - 6e-3, 0], 3e-3);
            b.add(rod([s * 0.28, y - 0.045, -D / 2 + 0.01], [s * 0.28, y - 0.01, D / 2 - 0.06], 4e-3, 4e-3, 6), rail);
          }
          wbx(b, W, 0.025, D, c.m("body"), [0, y + 0.0125, 0.01], "x", 6e-3, 30 + i);
          b.mark(`shelf${i}`, [0, y + 0.025, 0.01]);
        });
        books(b, -0.36, 0.05, 0.425, D / 2 - 0.01, 0.17, 0.24, rnd);
        jar(b, 0.05, 0.12, "ceramic.terracotta", [0.22, 0.425, 0]);
        b.add(cyl(0.037, 6e-3, 12), "soil", { p: [0.22, 0.538, 0] });
        for (let k = 0; k < 9; k++) {
          const a = k * 2.4;
          const lean = 0.35 + k % 3 * 0.25;
          const l = 0.11 + k % 4 * 0.02;
          const tip = [0.22 + Math.cos(a) * Math.sin(lean) * l, 0.54 + Math.cos(lean) * l, Math.sin(a) * Math.sin(lean) * l * 0.6];
          const mid = [0.22 + Math.cos(a) * Math.sin(lean) * l * 0.4, 0.54 + Math.cos(lean) * l * 0.75 + 0.02, Math.sin(a) * Math.sin(lean) * l * 0.25];
          b.add(sweep([[0.22, 0.54, 0], mid, tip], (t) => [9e-3 * Math.sin(PI * (0.15 + t * 0.85)) + 2e-3, 15e-4], { seg: 6, radial: 4, up: [0, 0, 1], caps: false }), k % 2 ? "foliage.leaf" : "foliage.dark");
        }
        jar(b, 0.04, 0.1, "ceramic.white", [-0.25, 0.775, 0], c.m("accent"));
        jar(b, 0.04, 0.12, "glass.amber", [-0.14, 0.775, 0], c.m("accent"));
        bx(b, 0.2, 0.14, 0.14, "cardboard", [0.18, 0.775 + 0.07, 0], 6e-3);
        bx(b, 0.14, 0.12, 0.14, "cardboard", [-0.05, 0.075 + 0.06, 0], 6e-3);
      } else if (v === "rack") {
        const W = 0.9;
        const H = 1.8;
        const D = 0.45;
        const steel = c.m("body", "metal.steel");
        for (const sx of [-1, 1])
          for (const sz of [-1, 1]) {
            bx(b, 0.035, H, 4e-3, steel, [sx * (W / 2 - 0.018), H / 2, sz * (D / 2 - 2e-3)], 15e-4);
            bx(b, 4e-3, H, 0.035, steel, [sx * (W / 2 - 2e-3), H / 2, sz * (D / 2 - 0.018)], 15e-4);
            bx(b, 0.05, 8e-3, 0.05, "rubber.black", [sx * (W / 2 - 0.02), 4e-3, sz * (D / 2 - 0.02)], 3e-3);
          }
        [0.12, 0.5, 0.88, 1.26, 1.64].forEach((y, i) => {
          bx(b, W - 0.012, 0.012, D - 0.012, c.m("back", "paint.secondary"), [0, y + 6e-3, 0], 3e-3);
          bx(b, W - 8e-3, 0.03, 6e-3, steel, [0, y, D / 2 - 4e-3], 2e-3);
          bx(b, W - 8e-3, 0.03, 6e-3, steel, [0, y, -D / 2 + 4e-3], 2e-3);
          b.mark(`shelf${i}`, [0, y + 0.012, 0]);
          const ys = y + 0.012;
          const n = i === 4 ? 2 : 2 + (i * 7 + c.seed) % 2;
          for (let k = 0; k < n; k++) {
            const x = -W / 2 + 0.16 + k * ((W - 0.32) / Math.max(1, n - 1)) * (n === 2 ? 0.55 : 1);
            const kind = (k + i) % 3;
            if (i === 4) {
              for (let j = 0; j < 3; j++) b.add(cbox(0.3 - j * 0.02, 0.06, 0.34 - j * 0.03, 4e-3), j % 2 ? "paper.kraft" : "cardboard", { p: [x + j * 8e-3, ys + 0.03 + j * 0.061, 0] });
            } else if (kind === 0) {
              const bh = 0.2 + rnd() * 0.06;
              b.add(rboxN(0.26, bh, 0.36, 0.012, 1, 1, 1), "plastic.primary", { p: [x, ys + bh / 2, 0] });
              b.add(cbox(0.275, 0.022, 0.375, 6e-3), "plastic.dark", { p: [x, ys + bh + 0.011, 0] });
              b.add(cbox(0.1, 0.012, 0.02, 4e-3), "plastic.dark", { p: [x, ys + bh - 0.02, 0.185] });
            } else {
              const bh = 0.16 + rnd() * 0.1;
              const bw = 0.24 + rnd() * 0.04;
              b.add(cbox(bw, bh, 0.32, 6e-3), "cardboard", { p: [x, ys + bh / 2, 0] });
              b.add(cbox(0.05, 3e-3, 0.322, 1e-3), "paper.kraft", { p: [x, ys + bh + 15e-4, 0] });
              b.add(cbox(bw * 0.55, 0.06, 2e-3, 1e-3), "paper.white", { p: [x, ys + bh * 0.55, 0.161] });
              b.add(cbox(bw * 0.3, 8e-3, 1e-3, 5e-4), "ink", { p: [x - bw * 0.08, ys + bh * 0.55 + 0.012, 0.1625] });
            }
          }
        });
      } else if (v === "medicine") {
        const W = 0.6;
        const H = 0.9;
        const D = 0.24;
        const t = 0.018;
        const body = c.m("body", "paint.white");
        for (const s of [-1, 1]) bx(b, t, H, D, body, [s * (W / 2 - t / 2), H / 2, 0], 4e-3);
        bx(b, W - t * 2, t, D, body, [0, t / 2, 0], 4e-3);
        bx(b, W - t * 2, t, D, body, [0, H - t / 2, 0], 4e-3);
        bx(b, W - t * 2, H - t * 2, 8e-3, c.m("back", "paint.secondary"), [0, H / 2, -D / 2 + 4e-3], 2e-3);
        [t, 0.3, 0.58].forEach((y, i) => {
          if (i > 0) bx(b, W - t * 2, 0.012, D - 0.03, "glass.tinted", [0, y + 6e-3, -0.01], 2e-3);
          const sy = y + (i > 0 ? 0.012 : 0);
          b.mark(`shelf${i}`, [0, sy, 0]);
          for (let k = 0; k < 5; k++) {
            const x = -W / 2 + 0.07 + k * 0.105;
            const kind = (k + i) % 3;
            if (kind === 0) jar(b, 0.03, 0.11, "glass.amber", [x, sy, -0.02], "paint.white");
            else if (kind === 1) jar(b, 0.025, 0.08, "plastic.white", [x, sy, -0.02], "paint.accent");
            else bx(b, 0.07, 0.1, 0.04, "paper.white", [x, sy + 0.05, -0.02], 4e-3);
          }
        });
        const dw = W - 4e-3;
        const dt = 0.018;
        const chrome = c.m("accent", "metal.chrome");
        const dr = b.part("door", { p: [-W / 2, 0, D / 2] });
        dr.add(extrude(ringShape(dw, H - 4e-3, dw - 0.09, H - 0.094, 4e-3, 2e-3), dt - 4e-3, { bevel: 2e-3 }), body, { p: [dw / 2 + 2e-3, H / 2, dt / 2] });
        dr.add(rbox(dw - 0.08, H - 0.084, 5e-3, 15e-4), "glass.clear", { p: [dw / 2 + 2e-3, H / 2, dt / 2 - 2e-3] });
        barPull(dr, [dw - 0.022, H * 0.5, dt], 0.09, chrome, true, 35e-4, 0.018);
        dr.mark("hinge");
        for (const y of [0.12, H - 0.12]) b.add(cyl(6e-3, 0.06, 10), chrome, { p: [-W / 2, y - 0.03, D / 2] });
        bx(b, 0.16, 0.16, 0.05, body, [0, H + 0.08, -D / 2 + 0.05], 8e-3);
        const cross = extrude(
          roundShape(
            [
              [-0.02, -0.06],
              [0.02, -0.06],
              [0.02, -0.02],
              [0.06, -0.02],
              [0.06, 0.02],
              [0.02, 0.02],
              [0.02, 0.06],
              [-0.02, 0.06],
              [-0.02, 0.02],
              [-0.06, 0.02],
              [-0.06, -0.02],
              [-0.02, -0.02]
            ],
            3e-3,
            1
          ),
          6e-3,
          { bevel: 15e-4, bevelSegs: 1 }
        );
        b.add(cross, "glow.bad", { p: [0, H + 0.08, -D / 2 + 0.078] });
      } else {
        const W = 1.2;
        const H = 1.398;
        const D = 0.4;
        const body = c.m("body", "wood.raw");
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) wbx(b, 0.045, H, 0.045, body, [sx * (W / 2 - 0.0225), H / 2, sz * (D / 2 - 0.0225)], "y", 5e-3, 3);
        const glazes = ["ceramic.celadon", "ceramic.terracotta", "ceramic.glaze", "ceramic.dark", "paint.accent", "ceramic.white", "paint.secondary"];
        [0.1, 0.42, 0.74, 1.06, 1.38].forEach((y, i) => {
          for (const sz of [-1, 1]) bx(b, W - 0.09, 0.035, 0.03, body, [0, y - 0.0175, sz * (D / 2 - 0.03)], 4e-3);
          for (let k = 0; k < 4; k++) wbx(b, W - 0.08, 0.018, 0.075, body, [0, y + 9e-3, -D / 2 + 0.06 + k * 0.093], "x", 4e-3, 40 + i * 4 + k);
          b.mark(`shelf${i}`, [0, y + 0.018, 0]);
          const n = i === 0 ? 3 : 6;
          for (let k = 0; k < n; k++) {
            const m0 = i === 0 ? 0.18 : 0.12;
            const x = -W / 2 + m0 + k * ((W - m0 * 2) / Math.max(1, n - 1));
            if (i === 0) jar(b, 0.12, 0.22, "plastic.white", [x, y + 0.018, 0], glazes[k % glazes.length]);
            else if (i === 4) jar(b, 0.05, 0.1 + rnd() * 0.06, "ceramic.clay", [x, y + 0.018, 0]);
            else jar(b, 0.045, 0.12, glazes[(k + i * 2) % glazes.length], [x, y + 0.018, 0.03], "plastic.dark");
          }
        });
      }
    }
  }
};
function hexOf(look) {
  return M(look).color.getHex();
}
const LAMP_MATS = /* @__PURE__ */ new Map();
function glowMat(hex, finish, emissive, k) {
  const key = `${hex}|${finish}|${emissive}|${k}`;
  let m = LAMP_MATS.get(key);
  if (!m) {
    m = M(hex, finish).clone();
    m.emissive = new Color(emissive);
    m.emissiveIntensity = k;
    LAMP_MATS.set(key, m);
  }
  return m;
}
function lampLight(obj) {
  var _a;
  const st = (_a = obj.userData).lamp ?? (_a.lamp = { on: true, warmth: 0.6 });
  const warm = new Color(14674431).lerp(new Color(16755021), st.warmth);
  const wh = warm.getHex();
  const bulb = obj.getObjectByName("bulb");
  if (bulb) bulb.material = st.on ? M(wh, "glow") : M(15921126, "ceramic");
  const shade = obj.getObjectByName("shade");
  if (shade) {
    const base = shade.userData.c;
    shade.material = st.on ? glowMat(base, "cloth", wh, 0.8) : M(new Color(base).multiplyScalar(0.8).getHex(), "cloth");
  }
  const lining = obj.getObjectByName("shadeIn");
  if (lining) {
    const base = lining.userData.c;
    lining.material = st.on ? glowMat(base, "satin", wh, 1.4) : M(new Color(base).multiplyScalar(0.6).getHex(), "cloth");
  }
}
const groupB = {
  stand: {
    desc: "Display stand: angled 3-row slanted display (1 m), tiered stepped retail risers (1.2 m, dark kick plinth, wood side panels), market trestle with tilted produce crates (price tags, hanging chalkboard). Angled carries packs and bottles lying against accent price rails, tiered stands goods upright; both have a two-sided header sign on two posts (label meshes `label`). Anchors top, label and tier0 (front / lowest) .. tier2; param goods (default true) dresses the tiers",
    category: "furniture",
    tags: ["stand", "display", "riser", "tiered", "market", "shop", "produce", "merchandise"],
    variants: ["angled", "tiered", "market"],
    slots: { body: "wood.mid", surface: "paint.white", accent: "paint.accent", trim: "metal.brass", side: "wood.dark", kick: "plastic.dark" },
    anchors: ["top", "tier0", "tier1", "tier2"],
    params: { goods: "angled / tiered: put example goods (jars, boxes, crates) on the tiers (default true)", sign: 'header sign text (default "FRESH DEALS")' },
    gallery: { tiered: { variant: "tiered" }, market: { variant: "market" }, empty: { params: { goods: false } } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const body = c.m("body");
      const goods = c.param("goods", true);
      const signText = c.param("sign", "FRESH DEALS");
      const priceRail = (bb, w, p) => {
        bx(bb, w, 0.03, 0.012, c.m("accent"), [p[0], p[1] + 0.015, p[2] + 6e-3], 4e-3);
        for (const x of [-w * 0.32, 0, w * 0.32]) bx(bb, 0.07, 0.022, 3e-3, "paper.white", [p[0] + x, p[1] + 0.015, p[2] + 0.0135], 1e-3);
      };
      const header = (w, y0, top, z) => {
        for (const s of [-1, 1]) {
          b.add(rod([s * (w / 2 - 0.04), y0, z], [s * (w / 2 - 0.04), top, z], 0.01, 0.01, 10), c.m("trim"));
          b.add(sphere(0.013, 10, 8), c.m("trim"), { p: [s * (w / 2 - 0.04), top, z] });
        }
        const sh = 0.15;
        labelPlate(b.at({ p: [0, top - sh / 2 - 0.03, z + 0.016] }), { w: w - 0.04, h: sh, text: signText, bg: "paint.white", fg: "ink", plate: c.m("accent"), t: 0.012 });
        labelPlate(b.at({ p: [0, top - sh / 2 - 0.03, z + 4e-3], r: [0, PI, 0] }), { w: w - 0.04, h: sh, text: signText, bg: "paint.white", fg: "ink", plate: false });
        b.mark("label", [0, top - sh / 2 - 0.03, z + 0.017]);
      };
      const goodsRow = (bb, kind, w) => {
        if (kind === 0) {
          const jl = ["glass.amber", "food.strawberry", "food.orange", "food.lemon", "food.cherry"];
          const ll = ["paint.white", "metal.gold", "paint.accent"];
          const n = 6;
          for (let r = 0; r < 2; r++)
            for (let k = 0; k < n; k++) {
              const x = -w / 2 + 0.08 + k * ((w - 0.16) / (n - 1)) + r * 0.04;
              jar(bb, 0.036, r ? 0.125 : 0.11, jl[(k + r * 2) % 5], [x, 0, r ? -0.1 : 0.03], ll[(k + r) % 3], 8);
            }
        } else if (kind === 1) {
          const bl = ["paint.primary", "paint.secondary", "paper.kraft", "paint.accent"];
          const n = 6;
          for (let k = 0; k < n; k++) {
            const x = -w / 2 + 0.09 + k * ((w - 0.18) / (n - 1));
            const tall = k % 2 === 0;
            const h = tall ? 0.17 : 0.13;
            const look = bl[k % 4];
            bb.add(cbox(0.12, h, 0.08, 4e-3), look, { p: [x, h / 2, 0.02] });
            bb.add(cbox(0.08, 0.05, 2e-3, 8e-4), "paper.white", { p: [x, h * 0.55, 0.061] });
            bb.add(cbox(0.12, h, 0.08, 4e-3), look, { p: [x, h / 2, -0.08] });
          }
        } else {
          for (const [x, food] of [
            [-w * 0.24, "food.apple"],
            [w * 0.24, "food.orange"]
          ]) {
            const cb = bb.at({ p: [x, 0, -0.02] });
            cb.add(cbox(0.3, 0.01, 0.2, 3e-3), "wood.raw", { p: [0, 5e-3, 0] });
            for (const s of [-1, 1]) {
              for (let k = 0; k < 2; k++) cb.add(cbox(0.3, 0.035, 0.01, 3e-3), "wood.raw", { p: [0, 0.03 + k * 0.05, s * 0.095] });
              cb.add(cbox(0.01, 0.1, 0.2, 3e-3), "wood.raw", { p: [s * 0.145, 0.05, 0] });
            }
            for (let k = 0; k < 9; k++) cb.add(sphere(0.04, 7, 5), food, { p: [-0.09 + k % 3 * 0.09, 0.05 + (k === 4 ? 0.04 : 0), -0.06 + Math.floor(k / 3) * 0.06] });
          }
        }
      };
      const slopeRow = (bb, kind, w, front) => {
        if (kind === 1) {
          const bl = ["glass.amber", "food.cherry", "glass.tinted", "food.lemon"];
          const n = 6;
          for (let k = 0; k < n; k++) {
            const x = -w / 2 + 0.08 + k * ((w - 0.16) / (n - 1));
            for (let r = 0; r < 2; r++) {
              const z = front - 0.033 - r * 0.066;
              bb.add(rod([x - 0.06, 0.033, z], [x + 0.03, 0.033, z], 0.032, 0.032, 10), bl[(k + r) % 4]);
              bb.add(rod([x + 0.03, 0.033, z], [x + 0.065, 0.033, z], 0.032, 0.012, 10), bl[(k + r) % 4]);
              bb.add(cyl(0.013, 0.02, 8).rotateZ(-PI / 2), "metal.gold", { p: [x + 0.065, 0.033, z] });
              bb.add(rod([x - 0.04, 0.033, z], [x + 0.01, 0.033, z], 0.0335, 0.0335, 10), "paper.white");
            }
          }
        } else {
          const bl = kind === 0 ? ["paint.primary", "paint.secondary", "paper.kraft", "paint.accent"] : ["paint.secondary", "paper.kraft", "paint.primary", "paper.white"];
          const n = 5;
          for (let k = 0; k < n; k++) {
            const x = -w / 2 + 0.09 + k * ((w - 0.18) / (n - 1));
            const pl = 0.17;
            for (let r = 0; r < 2; r++) {
              const z = front - pl / 2 - r * 0.1;
              bb.add(cbox(0.13, 0.04, pl, 5e-3), bl[(k + r) % 4], { p: [x, 0.02 + r * 0.04, z] });
              bb.add(cbox(0.08, 2e-3, 0.07, 8e-4), "paper.white", { p: [x, 0.041 + r * 0.04, z + 0.03] });
            }
          }
        }
      };
      if (v === "angled") {
        const W = 1;
        const side = roundShape(
          [
            [0.3, 0],
            [0.3, 0.42],
            [-0.3, 1.02],
            [-0.3, 0]
          ],
          [0.01, 0.03, 0.03, 0.01]
        );
        for (const s of [-1, 1]) b.add(extrude(side, 0.025, { bevel: 4e-3 }), body, { p: [s * (W / 2 - 0.0125), 0, 0], r: [0, -PI / 2, 0] });
        bx(b, W - 0.05, 0.06, 0.56, c.m("kick"), [0, 0.03, -0.01], 4e-3);
        const slope = Math.atan2(0.6, 0.6);
        for (let i = 0; i < 3; i++) {
          const zc = 0.2 - i * 0.2;
          const yc = 0.48 + i * 0.2;
          bx(b, W - 0.05, 0.016, 0.26, c.m("surface"), [0, yc, zc], 4e-3, [slope, 0, 0]);
          const lz = zc + Math.cos(slope) * 0.13;
          const ly = yc - Math.sin(slope) * 0.13;
          priceRail(b, W - 0.05, [0, ly - 0.012, lz]);
          const tb = b.at({ p: [0, yc + 8e-3 * Math.cos(slope), zc + 8e-3 * Math.sin(slope)], r: [slope, 0, 0] });
          if (goods) slopeRow(tb, i === 1 ? 1 : i === 2 ? 0 : 2, W - 0.12, 0.13 - 4e-3);
          b.mark(`tier${i}`, [0, yc + 8e-3, zc], [slope, 0, 0]);
        }
        bx(b, W - 0.05, 0.3, 0.016, body, [0, 0.21, 0.29], 4e-3);
        bx(b, W - 0.05, 0.02, 0.56, body, [0, 0.07, 0], 4e-3);
        bx(b, 0.3, 0.07, 6e-3, c.m("trim"), [0, 0.24, 0.301], 2e-3);
        header(W + 0.055, 0.98, 1.4, -0.285);
        b.mark("top", [0, 1.02, -0.27]);
      } else if (v === "tiered") {
        const W = 1.2;
        const sideT = 0.022;
        const iw = W - sideT * 2;
        const prof = roundShape(
          [
            [0.45, 0],
            [0.45, 0.3],
            [0.15, 0.3],
            [0.15, 0.6],
            [-0.15, 0.6],
            [-0.15, 0.9],
            [-0.45, 0.9],
            [-0.45, 0]
          ],
          [4e-3, 0.012, 4e-3, 0.012, 4e-3, 0.012, 0.012, 4e-3]
        );
        for (const s of [-1, 1]) b.add(extrude(prof, sideT - 4e-3, { bevel: 2e-3 }), c.m("side"), { p: [s * (W / 2 - sideT / 2), 0, 0], r: [0, -PI / 2, 0] });
        bx(b, iw, 0.06, 0.88, c.m("kick"), [0, 0.03, -0.01], 4e-3);
        for (let i = 0; i < 3; i++) {
          const h = 0.3 * (i + 1);
          const z = 0.3 - i * 0.3;
          const rh = h - 0.03 - 0.06;
          b.add(rboxN(iw, rh, 0.3, 6e-3, 2, 3, 1), c.m("surface"), { p: [0, 0.06 + rh / 2, z] });
          wbx(b, iw, 0.03, 0.3, body, [0, h - 0.015, z], "x", 6e-3, 7 + i);
          priceRail(b, iw - 0.01, [0, h - 0.032, z + 0.15]);
          if (goods) goodsRow(b.at({ p: [0, h, z] }), i, iw - 0.06);
          b.mark(`tier${i}`, [0, h, z]);
        }
        header(W - 0.1, 0.9, 1.28, -0.4);
        b.mark("top", [0, 0.9, -0.3]);
      } else {
        const W = 1.4;
        const D = 0.8;
        const H = 0.75;
        for (let i = 0; i < 4; i++) wbx(b, W, 0.025, D / 4 - 6e-3, body, [0, H - 0.0125, -D / 2 + D / 4 * (i + 0.5)], "x", 5e-3, 50 + i);
        for (const x of [-W * 0.36, W * 0.36]) {
          for (const s of [-1, 1]) b.add(rod([x, 0, s * 0.36], [x, H - 0.03, s * 0.24], 0.022, 0.022, 8), body);
          bx(b, 0.05, 0.05, D * 0.9, body, [x, H - 0.05, 0], 6e-3);
          bx(b, 0.04, 0.04, 0.62, body, [x, 0.25, 0], 6e-3);
        }
        const crate = c.m("surface", "wood.raw");
        const produce = ["food.apple", "food.orange", "food.greens"];
        const tilt = 0.2;
        for (let i = 0; i < 3; i++) {
          const raise = i === 1 ? 0.1 : 0;
          const x = (i - 1) * 0.44;
          const zc = 0.04 - (i === 1 ? 0.14 : 0);
          const cb = b.at({ p: [x, H + raise + 0.15 * Math.sin(tilt), zc], r: [tilt, 0, 0] });
          if (raise) wbx(b, 0.42, raise, 0.32, body, [x, H + raise / 2, zc], "x", 6e-3, 60);
          cb.add(cbox(0.38, 0.06, 0.04, 4e-3), body, { p: [0, -0.03, -0.125] });
          cb.add(cbox(0.4, 0.012, 0.3, 3e-3), crate, { p: [0, 6e-3, 0] });
          for (const s of [-1, 1]) {
            for (let k = 0; k < 2; k++) cb.add(cbox(0.4, 0.04, 0.012, 3e-3), crate, { p: [0, 0.03 + k * 0.06, s * 0.144] });
            cb.add(cbox(0.012, 0.12, 0.3, 3e-3), crate, { p: [s * 0.194, 0.06, 0] });
            for (const t of [-1, 1]) cb.add(cbox(0.024, 0.12, 0.024, 3e-3), crate, { p: [s * 0.182, 0.06, t * 0.132] });
          }
          for (let k = 0; k < 12; k++) cb.add(sphere(0.04, 8, 6), produce[i], { p: [-0.14 + k % 4 * 0.093, 0.05 + (k % 3 === 0 ? 0.02 : 0), -0.09 + Math.floor(k / 4) * 0.09] });
          for (let k = 0; k < 4; k++) cb.add(sphere(0.04, 8, 6), produce[i], { p: [-0.1 + k % 2 * 0.2 + (k > 1 ? 0.05 : 0), 0.11, -0.05 + (k > 1 ? 0.1 : 0)] });
          cb.add(cbox(0.1, 0.06, 4e-3, 2e-3), c.m("accent"), { p: [0.1, 0.075, 0.153] });
          cb.add(cbox(0.08, 0.04, 2e-3, 8e-4), "paper.white", { p: [0.1, 0.075, 0.156] });
          b.mark(`tier${i}`, cb.point([0, 0.012, 0]), [tilt, 0, 0]);
        }
        bx(b, 0.26, 0.15, 0.012, "lacquer.black", [0.4, H - 0.12, D / 2 + 0.012], 4e-3);
        bx(b, 0.28, 0.17, 8e-3, body, [0.4, H - 0.12, D / 2 + 4e-3], 4e-3);
        for (const dx of [-0.1, 0.1]) b.add(rod([0.4 + dx, H - 0.045, D / 2 + 0.01], [0.4 + dx, H - 5e-3, D / 2 - 4e-3], 3e-3, 3e-3, 6), "metal.dark");
        for (let k = 0; k < 3; k++) bx(b, 0.16 - k * 0.04, 0.012, 2e-3, "paper.white", [0.38, H - 0.08 - k * 0.035, D / 2 + 0.019], 1e-3);
        b.mark("top", [0, H, 0]);
      }
    }
  },
  chair: {
    desc: "Chair, seat 0.45 m (barber 0.56 m): wooden dining chair with slat back and seat pad, office swivel chair (5-star casters, gas lift), cafe bistro chair (bent tube, rattan seat), folding steel chair, barber chair (hydraulic lift, leather, headrest, footrest). Anchor seat",
    category: "furniture",
    tags: ["chair", "seat", "dining", "office", "cafe", "bistro", "folding", "barber", "salon"],
    variants: ["wood", "office", "cafe", "folding", "barber"],
    slots: { frame: "wood.mid", seat: "fabric.accent", metal: "metal.chrome", accent: "metal.brass" },
    anchors: ["seat"],
    states: { height: liftState(0.1, "office / barber seat height 0..1 (gas / hydraulic lift, +10 cm)") },
    gallery: { office: { variant: "office" }, cafe: { variant: "cafe" }, folding: { variant: "folding" }, barber: { variant: "barber", state: { height: 1 } } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const metal = c.m("metal");
      if (v === "wood") {
        const frame = c.m("frame");
        const S = 0.45;
        wbx(b, 0.44, 0.03, 0.42, frame, [0, S - 0.015, 0.01], "z", 8e-3);
        b.add(cushion(0.38, 0.03, 0.36, 0.012, 8e-3), c.m("seat"), { p: [0, S + 0.015, 0.02] });
        for (const s of [-1, 1]) {
          b.add(taper(0.03, 0.038, S - 0.03), frame, { p: [s * 0.19, 0, 0.19] });
          b.add(rod([s * 0.19, 0, -0.18], [s * 0.19, S, -0.19], 0.017, 0.019, 10), frame);
          b.add(rod([s * 0.19, S, -0.19], [s * 0.2, 0.92, -0.25], 0.019, 0.016, 10), frame);
          b.add(rod([s * 0.19, 0.15, 0.19], [s * 0.19, 0.15, -0.18], 9e-3, 9e-3, 8), frame);
          b.add(sphere(0.018, 10, 8), c.m("accent"), { p: [s * 0.2, 0.93, -0.25] });
        }
        b.add(rod([-0.19, 0.15, 0], [0.19, 0.15, 0], 9e-3, 9e-3, 8), frame);
        bx(b, 0.42, 0.06, 0.02, frame, [0, S - 0.06, 0.2], 4e-3);
        bx(b, 0.42, 0.08, 0.024, frame, [0, 0.86, -0.24], 8e-3, [-0.12, 0, 0]);
        bx(b, 0.42, 0.04, 0.02, frame, [0, 0.55, -0.205], 6e-3, [-0.12, 0, 0]);
        for (const x of [-0.1, 0, 0.1]) bx(b, 0.05, 0.27, 0.014, frame, [x, 0.7, -0.222], 5e-3, [-0.12, 0, 0]);
        b.mark("seat", [0, S + 0.03, 0.02]);
      } else if (v === "office") {
        const shell = c.m("frame", "plastic.dark");
        const fab = c.m("seat", "fabric.dark");
        b.add(cyl(0.045, 0.06, 16), shell, { p: [0, 0.07, 0] });
        for (let i = 0; i < 5; i++) {
          const a = i / 5 * PI * 2;
          const ex = Math.cos(a) * 0.3;
          const ez = Math.sin(a) * 0.3;
          b.add(rod([0, 0.1, 0], [ex, 0.075, ez], 0.022, 0.016, 8), shell);
          b.add(cyl(0.012, 0.02, 8), shell, { p: [ex, 0.055, ez] });
          b.add(cyl(0.025, 0.03, 12).rotateZ(PI / 2).translate(0.015, 0.025, 0), "rubber.black", { p: [ex, 0, ez], r: [0, -a, 0] });
        }
        b.add(cyl(0.024, 0.2, 14), metal, { p: [0, 0.1, 0] });
        const lift = b.part("lift");
        lift.add(cyl(0.019, 0.12, 12), metal, { p: [0, 0.28, 0] });
        bx(lift, 0.2, 0.04, 0.22, shell, [0, 0.41, 0], 0.01);
        lift.add(cushion(0.5, 0.08, 0.48, 0.03, 0.01), fab, { p: [0, 0.47, 0.02] });
        bx(lift, 0.48, 0.02, 0.46, shell, [0, 0.425, 0.02], 8e-3);
        bx(lift, 0.08, 0.03, 0.17, shell, [0, 0.405, -0.18], 6e-3);
        lift.add(sweep([[0, 0.41, -0.255], [0, 0.5, -0.285], [0, 0.66, -0.3], [0, 0.78, -0.315]], (t) => [0.04 - t * 8e-3, 0.011], { seg: 10, radial: 8, up: [1, 0, 0] }), shell);
        bx(lift, 0.3, 0.12, 0.02, shell, [0, 0.74, -0.318], 8e-3, [-0.12, 0, 0]);
        const back = deform(rboxN(0.44, 0.06, 0.52, 0.028, 6, 1, 8), (v2) => {
          const k = Math.max(0, 1 - (2 * v2.x / 0.44) ** 2) * Math.max(0, 1 - (2 * v2.z / 0.52) ** 2);
          if (v2.y > 0) v2.y += 0.012 * k;
          v2.y += 0.03 * (2 * v2.x / 0.44) ** 2 + 0.022 * Math.exp(-(((v2.z - 0.11) / 0.09) ** 2));
        });
        lift.add(back.rotateX(PI / 2 - 0.12), fab, { p: [0, 0.82, -0.29] });
        bx(lift, 0.26, 0.035, 8e-3, c.m("accent", "paint.accent"), [0, 1.03, -0.327], 4e-3, [-0.12, 0, 0]);
        lift.add(rod([0.09, 0.4, 0.03], [0.24, 0.395, 0.08], 5e-3, 5e-3, 6), shell);
        lift.add(sphere(0.011, 8, 6).scale(1.4, 1, 1), shell, { p: [0.25, 0.395, 0.083] });
        for (const s of [-1, 1]) {
          bx(lift, 0.03, 0.24, 0.05, shell, [s * 0.272, 0.52, -0.02], 8e-3);
          bx(lift, 0.18, 0.02, 0.05, shell, [s * 0.19, 0.405, -0.02], 6e-3);
          lift.add(cushion(0.075, 0.035, 0.25, 0.015, 4e-3), "rubber.black", { p: [s * 0.272, 0.655, 0] });
        }
        lift.mark("seat", [0, 0.51, 0.02]);
      } else if (v === "cafe") {
        const tubeL = c.m("frame", "metal.dark");
        const S = 0.45;
        for (const [sx, sz] of [
          [-1, 1],
          [1, 1],
          [-1, -1],
          [1, -1]
        ])
          b.add(rod([sx * 0.13, S - 0.02, sz * 0.13], [sx * 0.19, 0, sz * 0.19], 0.011, 0.011, 8), tubeL);
        b.add(torus(0.222, 8e-3, 6, 32).rotateX(PI / 2), tubeL, { p: [0, 0.2, 0] });
        b.add(torus(0.2, 0.012, 6, 36).rotateX(PI / 2), tubeL, { p: [0, S - 0.02, 0] });
        const seat = lathe(
          [
            [0, 0],
            [0.2, 0],
            [0.215, 0.015],
            [0.2, 0.035],
            [0, 0.035]
          ],
          32
        );
        paint(seat, (x, _y, z) => Math.sin(x * 160) * Math.sin(z * 160) > 0 ? 16777215 : 12099712);
        b.add(seat, c.m("seat", "straw"), { p: [0, S - 0.015, 0] });
        const hoop = (k) => [
          [-0.15 * k, S, -0.15],
          [-0.19 * k, 0.66, -0.2],
          [-0.14 * k, 0.82 - (1 - k) * 0.12, -0.235],
          [0, 0.86 - (1 - k) * 0.14, -0.25],
          [0.14 * k, 0.82 - (1 - k) * 0.12, -0.235],
          [0.19 * k, 0.66, -0.2],
          [0.15 * k, S, -0.15]
        ];
        b.add(sweep(hoop(1), 0.011, { seg: 40, radial: 8 }), tubeL);
        const inner = hoop(0.62).map(([x, y, z], i, a) => i === 0 || i === a.length - 1 ? [x, S - 5e-3, z + 0.02] : [x, y, z]);
        b.add(sweep(inner, 8e-3, { seg: 36, radial: 6 }), tubeL);
        for (const s of [-1, 1]) b.add(sphere(0.014, 8, 6), c.m("accent"), { p: [s * 0.19, 8e-3, s * 0.19] });
        for (const s of [-1, 1]) b.add(sphere(0.014, 8, 6), c.m("accent"), { p: [-s * 0.19, 8e-3, s * 0.19] });
        b.mark("seat", [0, S + 0.02, 0]);
      } else if (v === "folding") {
        const steel = c.m("frame", "paint.primary");
        const pan = c.m("seat", "wood.light");
        const S = 0.45;
        for (const s of [-1, 1]) {
          const x = s * 0.2;
          b.add(rod([x, 0, 0.21], [x, 0.86, -0.19], 0.012, 0.012, 8), steel);
          b.add(rod([x * 0.92, 0, -0.24], [x * 0.92, S - 0.02, 0.16], 0.011, 0.011, 8), steel);
          b.add(sphere(0.016, 8, 6), "rubber.black", { p: [x, 6e-3, 0.21] });
          b.add(sphere(0.015, 8, 6), "rubber.black", { p: [x * 0.92, 6e-3, -0.24] });
          b.add(rod([x * 0.92, 0.323, 0.06], [x + s * 0.012, 0.323, 0.06], 5e-3, 5e-3, 8), c.m("metal"));
          b.add(sphere(9e-3, 8, 4).scale(0.45, 1, 1), c.m("metal"), { p: [x + s * 0.012, 0.323, 0.06] });
          bx(b, 0.02, 0.025, 0.4, steel, [x * 0.92, S - 0.02, -0.02], 6e-3);
        }
        b.add(rod([-0.184, 0.06, -0.184], [0.184, 0.06, -0.184], 8e-3, 8e-3, 6), steel);
        for (let i = 0; i < 4; i++) wbx(b, 0.38, 0.02, 0.085, pan, [0, S, 0.14 - i * 0.095], "x", 8e-3, 60 + i);
        bx(b, 0.38, 0.14, 0.016, pan, [0, 0.76, -0.15], 6e-3, [-0.42, 0, 0]);
        bx(b, 0.2, 0.03, 4e-3, c.m("accent", "paint.white"), [0, 0.76, -0.14], 2e-3, [-0.42, 0, 0]);
        b.mark("seat", [0, S + 0.01, 0]);
      } else {
        const leather = c.m("seat", "leather");
        b.add(
          lathe(
            [
              [0, 0],
              [0.27, 0],
              [0.28, 0.012],
              [0.22, 0.05],
              [0.08, 0.06],
              [0, 0.06]
            ],
            32
          ),
          metal
        );
        b.add(cyl(0.065, 0.26, 20), metal, { p: [0, 0.05, 0] });
        b.add(rod([0.06, 0.12, 0], [0.24, 0.05, 0.1], 0.01, 0.01, 8), metal);
        bx(b, 0.1, 0.02, 0.06, "rubber.black", [0.26, 0.05, 0.11], 6e-3);
        const lift = b.part("lift");
        lift.add(cyl(0.055, 0.12, 20), metal, { p: [0, 0.26, 0] });
        bx(lift, 0.4, 0.06, 0.4, metal, [0, 0.39, 0], 0.012);
        lift.add(cushion(0.52, 0.12, 0.5, 0.04, 0.012), leather, { p: [0, 0.48, 0.02] });
        lift.add(tufted(0.5, 0.1, 0.6, 0.035, [-0.1, 0.1]).rotateX(PI / 2 - 0.2), leather, { p: [0, 0.85, -0.3] });
        bx(lift, 0.46, 0.58, 0.03, metal, [0, 0.84, -0.36], 0.01, [-0.2, 0, 0]);
        for (const s of [-1, 1]) lift.add(rod([s * 0.07, 1.08, -0.405], [s * 0.07, 1.2, -0.43], 0.01, 0.01, 8), metal);
        lift.add(tufted(0.3, 0.08, 0.14, 0.03, []).rotateX(PI / 2 - 0.2), leather, { p: [0, 1.25, -0.415] });
        for (const s of [-1, 1]) {
          lift.add(rod([s * 0.27, 0.45, -0.18], [s * 0.29, 0.68, -0.15], 0.012, 0.012, 8), metal);
          lift.add(rod([s * 0.29, 0.45, 0.2], [s * 0.29, 0.68, 0.2], 0.012, 0.012, 8), metal);
          lift.add(cushion(0.09, 0.06, 0.46, 0.025, 6e-3), leather, { p: [s * 0.29, 0.705, 0.03] });
          lift.add(rod([s * 0.18, 0.4, 0.2], [s * 0.18, 0.14 - 0, 0.4], 0.014, 0.014, 8), metal);
          for (const [z, px] of [
            [-0.18, 0.27],
            [0.2, 0.29]
          ]) {
            lift.add(rod([s * px, 0.45, z], [s * px, 0.4, z], 0.012, 0.012, 8), metal);
            lift.add(rod([s * 0.19, 0.4, z], [s * (px + 0.012), 0.4, z], 0.012, 0.012, 8), metal);
          }
          lift.add(rod([s * 0.12, 0.39, -0.15], [s * 0.12, 0.6, -0.283], 0.014, 0.014, 8), metal);
        }
        bx(lift, 0.44, 0.02, 0.14, metal, [0, 0.13, 0.42], 6e-3);
        lift.add(rod([-0.18, 0.27, 0.3], [0.18, 0.27, 0.3], 0.01, 0.01, 8), metal);
        for (let i = 0; i < 4; i++) bx(lift, 0.4, 4e-3, 0.012, "rubber.black", [0, 0.142, 0.37 + i * 0.03], 15e-4);
        lift.mark("seat", [0, 0.56, 0.03]);
      }
    }
  },
  stool: {
    desc: "Stool: bar stool 0.75 m (round wooden seat, splayed steel legs, brass foot ring) or low 3-legged wooden stool 0.45 m. Anchor seat",
    category: "furniture",
    tags: ["stool", "bar stool", "seat", "counter", "workshop", "milking"],
    variants: ["bar", "low"],
    slots: { seat: "wood.light", legs: "metal.dark", accent: "metal.brass" },
    anchors: ["seat"],
    gallery: { low: { variant: "low" } },
    build(c) {
      const b = c.b;
      const bar = c.variant !== "low";
      const S = bar ? 0.75 : 0.45;
      const R = bar ? 0.18 : 0.16;
      const legs = c.m("legs", bar ? void 0 : "wood.mid");
      const seat = lathe(
        [
          [0, 0],
          [R - 0.02, 0],
          [R, 0.015],
          [R, 0.03],
          [R - 0.012, 0.042],
          [0, 0.038]
        ],
        32
      );
      grain(seat, { axis: "x", strength: 0.12, seed: 4, scale: 26 });
      b.add(seat, c.m("seat"), { p: [0, S - 0.042, 0] });
      const n = bar ? 4 : 3;
      const top = bar ? 0.11 : 0.09;
      const foot = bar ? 0.22 : 0.2;
      const yAt = bar ? 0.28 : 0.18;
      for (let i = 0; i < n; i++) {
        const a = i / n * PI * 2 + PI / 4;
        b.add(rod([Math.cos(a) * foot, 0, Math.sin(a) * foot], [Math.cos(a) * top, S - 0.04, Math.sin(a) * top], bar ? 0.013 : 0.018, bar ? 0.013 : 0.016, 10), legs);
        b.add(cyl(bar ? 0.016 : 0.019, 0.01, 10), "rubber.black", { p: [Math.cos(a) * foot, 0, Math.sin(a) * foot] });
        if (!bar) {
          const k = yAt / (S - 0.04);
          const r = foot + (top - foot) * k;
          const a2 = a + PI * 2 / n;
          b.add(rod([Math.cos(a) * r, yAt, Math.sin(a) * r], [Math.cos(a2) * r, yAt, Math.sin(a2) * r], 9e-3, 9e-3, 8), legs);
        }
      }
      if (bar) {
        const k = yAt / (S - 0.04);
        b.add(torus(foot + (top - foot) * k, 0.01, 8, 32).rotateX(PI / 2), c.m("accent"), { p: [0, yAt, 0] });
        b.add(cyl(0.12, 0.012, 20), legs, { p: [0, S - 0.054, 0] });
      } else {
        for (let i = 0; i < n; i++) {
          const a = i / n * PI * 2 + PI / 4;
          const p = [Math.cos(a) * top, S - 25e-4, Math.sin(a) * top];
          b.add(tint(cyl(0.016, 3e-3, 12), () => 0.8), legs, { p });
          b.add(cbox(0.026, 35e-4, 4e-3, 1e-3).rotateY(-a), c.m("accent", "wood.dark"), { p: [p[0], p[1] + 5e-4, p[2]] });
        }
      }
      b.mark("seat", [0, S, 0]);
    }
  },
  sofa: {
    desc: "Configurable sofa 2 / 3 / 4 seats (0.62 m per seat, 0.92 m deep, seat 0.46 m): upholstered frame, puffed seat and back cushions, rolled arms, wooden legs, throw pillows. Slots fabric, cushion, legs, pillow; anchors seat (centre) and seat0..N-1; param seats overrides the variant",
    category: "furniture",
    tags: ["sofa", "couch", "settee", "living room", "configurator", "room planner", "lounge"],
    variants: ["three", "two", "four"],
    slots: { fabric: "fabric.primary", cushion: "fabric.primary", legs: "wood.dark", pillow: "fabric.accent" },
    anchors: ["seat", "seat0", "seat1"],
    params: { seats: "seat count 1..5 (default from the variant: two 2, three 3, four 4)" },
    gallery: { two: { variant: "two", slots: { fabric: "fabric.secondary", cushion: "fabric.secondary" } }, four: { variant: "four", slots: { fabric: "fabric.denim", cushion: "fabric.denim", pillow: "fabric.light" } } },
    build(c) {
      const b = c.b;
      const n = Math.max(1, Math.min(5, Math.round(c.param("seats", c.variant === "two" ? 2 : c.variant === "four" ? 4 : 3))));
      const sw = 0.62;
      const arm = 0.19;
      const W = n * sw + arm * 2;
      const D = 0.92;
      const fab = c.m("fabric");
      const cush = c.m("cushion");
      const legY = 0.12;
      bx(b, W - 0.04, 0.22, D - 0.04, fab, [0, legY + 0.11, 0], 0.03);
      bx(b, W - 0.02, 0.72, 0.2, fab, [0, legY + 0.36, -D / 2 + 0.1], 0.05);
      for (const s of [-1, 1]) {
        bx(b, arm, 0.42, D, fab, [s * (W / 2 - arm / 2), legY + 0.21, 0], 0.05);
        b.add(cyl(arm * 0.55, D - 0.02, 16).rotateX(PI / 2).translate(0, 0, -(D - 0.02) / 2), fab, { p: [s * (W / 2 - arm / 2), legY + 0.42, 0] });
      }
      const y0 = legY + 0.22;
      for (let i = 0; i < n; i++) {
        const x = -W / 2 + arm + sw * (i + 0.5);
        b.add(cushion(sw - 0.012, 0.13, D - 0.24, 0.04, 0.018), cush, { p: [x, y0 + 0.065, 0.08] });
        b.add(cushion(sw - 0.02, 0.15, 0.44, 0.05, 0.02).rotateX(PI / 2 + 0.18), cush, { p: [x, y0 + 0.13 + 0.2, -D / 2 + 0.25] });
        b.mark(`seat${i}`, [x, y0 + 0.13, 0.1]);
      }
      for (const s of [-1, 1]) b.add(pillow(0.4, 0.14, 0.4).rotateX(PI / 2 + 0.32).rotateY(-s * 0.12), c.m("pillow"), { p: [s * (W / 2 - arm - 0.27), y0 + 0.13 + 0.19, -D / 2 + 0.43] });
      const legs = c.m("legs");
      const xs = n >= 3 ? [-1, 0, 1] : [-1, 1];
      for (const sx of xs)
        for (const sz of [-1, 1]) {
          const x = sx * (W / 2 - 0.08);
          b.add(rleg(0.016, 0.024, legY, 10), legs, { p: [x, 0, sz * (D / 2 - 0.08)] });
        }
      b.mark("seat", [0, y0 + 0.13, 0.1]);
    }
  },
  bench: {
    desc: "Bench: park bench 1.5 m (cast-iron frame with armrests, wooden seat and back slats, bolts) or plain wooden bench 1.2 m (plank seat on shaped slab legs). Anchor seat",
    category: "furniture",
    tags: ["bench", "park bench", "seat", "garden", "waiting", "outdoor"],
    variants: ["park", "plain"],
    slots: { slats: "wood.mid", frame: "metal.iron", accent: "metal.brass" },
    anchors: ["seat"],
    gallery: { plain: { variant: "plain" } },
    build(c) {
      const b = c.b;
      if (c.variant === "plain") {
        const W2 = 1.2;
        const S2 = 0.45;
        const seat = c.m("slats", "wood.light");
        const leg = c.m("frame", "wood.mid");
        wbx(b, W2, 0.05, 0.32, seat, [0, S2 - 0.025, 0], "x", 0.012, 5);
        const side = roundShape(
          [
            [-0.15, 0],
            [-0.07, 0],
            [-0.05, 0.07],
            [0.05, 0.07],
            [0.07, 0],
            [0.15, 0],
            [0.13, S2 - 0.05],
            [-0.13, S2 - 0.05]
          ],
          [0.01, 0.01, 0.03, 0.03, 0.01, 0.01, 6e-3, 6e-3]
        );
        for (const s of [-1, 1]) {
          b.add(extrude(side, 0.045, { bevel: 5e-3 }), leg, { p: [s * 0.48, 0, 0], r: [0, -PI / 2, 0] });
          bx(b, 0.04, 4e-3, 0.05, c.m("accent", "wood.dark"), [s * 0.48, S2 + 1e-3, 0], 15e-4);
        }
        wbx(b, 0.96 + 0.045 + 0.04, 0.06, 0.03, leg, [0, 0.2, 0], "x", 8e-3, 6);
        for (const s of [-1, 1]) bx(b, 0.012, 0.075, 0.012, c.m("accent", "wood.dark"), [s * (0.48 + 0.0225 + 0.011), 0.2, 0], 2e-3);
        b.mark("seat", [0, S2, 0]);
        return;
      }
      const W = 1.5;
      const S = 0.44;
      const iron = c.m("frame");
      const wood = c.m("slats");
      const sides = [-W / 2 + 0.06, 0, W / 2 - 0.06];
      sides.forEach((x, i) => {
        const end = i !== 1;
        if (end) b.add(sweep([[x, 0.02, 0.27], [x, 0.2, 0.25], [x, S - 0.03, 0.22]], 0.017, { seg: 8, radial: 8 }), iron);
        b.add(
          sweep(
            end ? [
              [x, 0.02, -0.28],
              [x, 0.2, -0.24],
              [x, S - 0.03, -0.2],
              [x, 0.62, -0.24],
              [x, 0.86, -0.32]
            ] : [
              [x, S - 0.045, -0.2],
              [x, 0.62, -0.24],
              [x, 0.86, -0.32]
            ],
            0.017,
            { seg: end ? 16 : 10, radial: 8 }
          ),
          iron
        );
        bx(b, 0.03, 0.04, end ? 0.48 : 0.44, iron, [x, S - 0.045, end ? 0.01 : 0], 8e-3);
        if (end) {
          b.add(sweep([[x, S - 0.03, 0.22], [x, 0.56, 0.25], [x, 0.64, 0.24], [x, 0.66, 0.1], [x, 0.66, -0.12], [x, 0.66, -0.24]], 0.016, { seg: 24, radial: 8 }), iron);
          b.add(torus(0.025, 0.01, 6, 12).rotateY(PI / 2), iron, { p: [x, 0.62, 0.27] });
          for (const z of [0.27, -0.28]) b.add(sphere(0.026, 10, 8).scale(1, 0.5, 1.3), iron, { p: [x, 0.012, z] });
        }
      });
      const SL = W - 0.12 + 0.034;
      for (let i = 0; i < 5; i++) {
        const z = 0.21 - i * 0.095;
        wbx(b, SL, 0.03, 0.075, wood, [0, S - 0.01, z], "x", 8e-3, 70 + i);
        for (const x of [-W / 2 + 0.06, W / 2 - 0.06]) b.add(cyl(8e-3, 4e-3, 8), c.m("accent"), { p: [x, S + 5e-3, z] });
      }
      for (let i = 0; i < 3; i++) {
        const t = (i + 0.5) / 3;
        const y = S + 0.07 + t * 0.36;
        const z = -0.22 - t * 0.1;
        wbx(b, SL, 0.075, 0.03, wood, [0, y, z], "x", 8e-3, 80 + i);
      }
      b.mark("seat", [0, S + 5e-3, 0.05]);
    }
  },
  floorLamp: {
    desc: "Floor lamp 1.6 m: weighted disc base, pole with collar and pull chain, shade on a harp with fabric seam bands, bulb at 1.40 m showing under the rim (anchors shade, bulb), cord leaving the base through a strain relief. Finishes brass (tapered drum), black (straight drum), white (tall empire shade); slots base, shade, bulb; states on (shade glows from inside) and warmth (cool 0 .. warm 1)",
    category: "furniture",
    tags: ["lamp", "floor lamp", "light", "living room", "configurator", "standard lamp", "reading"],
    variants: ["brass", "black", "white"],
    slots: { base: "metal.brass", shade: "fabric.light", bulb: "glow.warm", accent: "rubber.black" },
    anchors: ["shade", "bulb"],
    states: {
      on: {
        desc: "light on (bulb glows, shade lit from inside)",
        default: true,
        apply: (obj, v) => {
          var _a;
          ((_a = obj.userData).lamp ?? (_a.lamp = { on: true, warmth: 0.6 })).on = !!v;
          lampLight(obj);
        }
      },
      warmth: {
        desc: "bulb colour temperature 0 (cool white) .. 1 (warm amber)",
        default: 0.6,
        range: [0, 1],
        apply: (obj, v) => {
          var _a;
          ((_a = obj.userData).lamp ?? (_a.lamp = { on: true, warmth: 0.6 })).warmth = Number(v);
          lampLight(obj);
        }
      }
    },
    gallery: { off: { state: { on: false } }, black: { variant: "black", state: { warmth: 0 } }, white: { variant: "white", state: { warmth: 1 } }, whiteOff: { variant: "white", state: { on: false } } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const base = c.m("base", v === "black" ? "metal.dark" : v === "white" ? "paint.white" : void 0);
      const trim = v === "white" ? c.m("accent", "metal.brass") : base;
      const shadeLook = c.m("shade", v === "black" ? "fabric.secondary" : v === "white" ? "cotton" : void 0);
      b.add(
        lathe(
          [
            [0, 0],
            [0.15, 0],
            [0.155, 8e-3],
            [0.14, 0.03],
            [0.04, 0.04],
            [0, 0.04]
          ],
          32
        ),
        base
      );
      b.add(rod([0, 0.04, 0], [0, 1.3, 0], 0.014, 0.013, 16), base);
      b.add(cyl(0.02, 0.04, 14), trim, { p: [0, 0.7, 0] });
      b.add(cyl(0.022, 0.03, 14), trim, { p: [0, 0.04, 0] });
      b.add(cyl(0.02, 0.055, 14, 0.017), trim, { p: [0, 1.3, 0] });
      const [r0, r1, sh] = v === "black" ? [0.21, 0.21, 0.28] : v === "white" ? [0.2, 0.12, 0.33] : [0.23, 0.18, 0.3];
      const sy = 1.3;
      const top = sy + sh;
      for (const a of [0, PI]) b.add(rod([Math.cos(a) * 0.018, 1.33, Math.sin(a) * 0.018], [Math.cos(a) * 0.08, top - 0.04, Math.sin(a) * 0.08], 3e-3, 3e-3, 6), trim);
      b.add(rod([-0.08, top - 0.04, 0], [0.08, top - 0.04, 0], 3e-3, 3e-3, 6), trim);
      b.add(sphere(0.012, 10, 8), trim, { p: [0, top - 0.025, 0] });
      b.add(rod([0.018, 1.33, 0], [0.03, 1.27, 0], 15e-4, 15e-4, 4), trim);
      b.add(sphere(7e-3, 8, 6), trim, { p: [0.03, 1.265, 0] });
      b.add(rod([0, 0.016, -0.128], [0, 9e-3, -0.165], 7e-3, 5e-3, 8), c.m("accent"));
      b.add(sweep([[0, 9e-3, -0.16], [4e-3, 45e-4, -0.2], [0.02, 45e-4, -0.27], [0.03, 45e-4, -0.31]], 45e-4, { seg: 10, radial: 6, caps: [true, "round"] }), c.m("accent"));
      b.mesh("bulb", sphere(0.034, 16, 12).scale(1, 1.2, 1), c.m("bulb"), { p: [0, 1.4, 0] });
      const prof = (o) => [
        [r0 + o, 0],
        [r0 + o + 6e-4, 0.01],
        [r1 + o + 6e-4, sh - 0.01],
        [r1 + o, sh]
      ];
      const skin = [[r0 - 21e-4, 0], ...prof(0), [r1 - 21e-4, sh]];
      const shade = b.mesh("shade", lathe(skin, 40, 30), shadeLook, { p: [0, sy, 0] });
      shade.userData.c = hexOf(shadeLook);
      const inner = lathe(prof(-2e-3).reverse(), 40, 30);
      const lining = b.mesh("shadeIn", inner, shadeLook, { p: [0, sy, 0] });
      lining.userData.c = hexOf(shadeLook);
      const band = (r, y) => {
        const g = lathe(
          [
            [r - 4e-4, 0],
            [r + 28e-4, 15e-4],
            [r + 28e-4, 85e-4],
            [r - 4e-4, 0.01]
          ],
          40
        );
        b.add(tint(g, () => 0.78), shadeLook, { p: [0, y, 0] });
      };
      band(r0, sy);
      band(r1 + (r0 - r1) * (0.01 / sh), top - 0.01);
      b.add(torus(r0, 3e-3, 6, 40).rotateX(PI / 2), trim, { p: [0, sy, 0] });
      b.add(torus(r1, 3e-3, 6, 40).rotateX(PI / 2), trim, { p: [0, top, 0] });
      b.mark("shade", [0, top, 0]);
      b.mark("bulb", [0, 1.4, 0]);
    }
  },
  sideTable: {
    desc: "Side / coffee table: round tripod side table (0.5 m, 0.55 high), square side table with lower shelf and drawer, glass-top coffee table on a brass frame (1.1 m), wooden coffee table with shelf. Anchor top",
    category: "furniture",
    tags: ["side table", "coffee table", "end table", "nightstand", "living room", "room planner", "lamp table"],
    variants: ["round", "square", "glass", "coffee"],
    slots: { top: "wood.mid", frame: "wood.dark", accent: "metal.brass" },
    anchors: ["top"],
    gallery: { square: { variant: "square" }, glass: { variant: "glass" }, coffee: { variant: "coffee" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const top = c.m("top");
      const frame = c.m("frame");
      const acc = c.m("accent");
      let H = 0.55;
      if (v === "round") {
        const R = 0.25;
        b.add(
          lathe(
            [
              [0, -0.028],
              [R - 0.01, -0.028],
              [R, -0.016],
              [R, -6e-3],
              [R - 6e-3, 0],
              [0, 0]
            ],
            40
          ),
          top,
          { p: [0, H, 0] }
        );
        b.add(cyl(0.09, 0.03, 20), frame, { p: [0, H - 0.058, 0] });
        for (let i = 0; i < 3; i++) {
          const a = i / 3 * PI * 2 + PI / 2;
          b.add(rod([Math.cos(a) * 0.2, 0, Math.sin(a) * 0.2], [Math.cos(a) * 0.07, H - 0.03, Math.sin(a) * 0.07], 0.012, 0.018, 10), frame);
          b.add(cyl(0.014, 0.03, 10), acc, { p: [Math.cos(a) * 0.2, 0, Math.sin(a) * 0.2] });
        }
        b.add(torus(0.135, 95e-4, 8, 32).rotateX(PI / 2), acc, { p: [0, 0.2, 0] });
      } else if (v === "square") {
        const W = 0.5;
        wbx(b, W, 0.03, W, top, [0, H - 0.015, 0], "x", 8e-3);
        bx(b, W - 0.08, 0.12, W - 0.08, frame, [0, H - 0.09, 0], 6e-3);
        bx(b, W - 0.12, 0.09, 0.012, top, [0, H - 0.09, W / 2 - 0.04 + 2e-3], 4e-3);
        b.add(sphere(0.012, 10, 8), acc, { p: [0, H - 0.09, W / 2 - 0.025] });
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(taper(0.028, 0.04, H - 0.03), frame, { p: [sx * (W / 2 - 0.04), 0, sz * (W / 2 - 0.04)] });
        wbx(b, W - 0.1, 0.018, W - 0.1, top, [0, 0.14, 0], "x", 4e-3, 8);
      } else if (v === "glass") {
        H = 0.42;
        const W = 1.1;
        const D = 0.6;
        const tube = 0.02;
        const rails = (y) => {
          bx(b, W, tube, tube, acc, [0, y, D / 2 - tube / 2], 5e-3);
          bx(b, W, tube, tube, acc, [0, y, -D / 2 + tube / 2], 5e-3);
          bx(b, tube, tube, D - tube * 2, acc, [W / 2 - tube / 2, y, 0], 5e-3);
          bx(b, tube, tube, D - tube * 2, acc, [-W / 2 + tube / 2, y, 0], 5e-3);
        };
        rails(H - 0.012 - tube / 2);
        rails(0.12);
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) bx(b, tube, H - 0.012, tube, acc, [sx * (W / 2 - tube / 2), (H - 0.012) / 2, sz * (D / 2 - tube / 2)], 5e-3);
        bx(b, W - 2e-3, 0.01, D - 2e-3, "glass.tinted", [0, H - 5e-3, 0], 3e-3);
        wbx(b, W - tube * 2, 0.02, D - tube * 2, top, [0, 0.12 + tube / 2 + 0.01, 0], "x", 4e-3, 6);
        jar(b, 0.06, 0.16, "ceramic.white", [0.3, H, 0.05]);
        bx(b, 0.22, 0.03, 0.28, "paint.secondary", [-0.2, H + 0.015, 0], 4e-3, [0, 0.3, 0]);
      } else {
        H = 0.42;
        const W = 1.1;
        const D = 0.55;
        wbx(b, W, 0.04, D, top, [0, H - 0.02, 0], "x", 0.012);
        bx(b, W - 0.12, 0.06, D - 0.12, frame, [0, H - 0.07, 0], 6e-3);
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(rleg(0.018, 0.026, H - 0.04, 12), frame, { p: [sx * (W / 2 - 0.06), 0, sz * (D / 2 - 0.06)] });
        wbx(b, W - 0.14, 0.02, D - 0.14, top, [0, 0.12, 0], "x", 4e-3, 12);
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cyl(0.02, 0.012, 10), acc, { p: [sx * (W / 2 - 0.06), 0, sz * (D / 2 - 0.06)] });
        for (const [x, n, yaw] of [
          [-0.28, 4, 0.12],
          [0.2, 3, -0.2]
        ]) {
          let y = 0.13;
          for (let k = 0; k < n; k++) {
            const bt = 0.025 + k * 3 % 4 * 6e-3;
            b.add(cbox(0.24 - k * 0.02, bt, 0.17 - k * 0.012, 3e-3).rotateY(yaw + (k % 2 ? 0.08 : -0.05)), BOOKS[(k * 2 + (x > 0 ? 3 : 0)) % BOOKS.length], { p: [x, y + bt / 2, 0.02] });
            y += bt + 1e-3;
          }
        }
      }
      b.mark("top", [0, H, 0]);
    }
  }
};
function carcass(b, w, h, d, look, back, y0, t = 0.018, r = 3e-3) {
  for (const s of [-1, 1]) b.add(rboxN(t, h, d, r, 1, 4, 1), look, { p: [s * (w / 2 - t / 2), y0 + h / 2, 0] });
  bx(b, w - t * 2, t, d, look, [0, y0 + t / 2, 0], 3e-3);
  bx(b, w - t * 2 + 2e-3, t, d, look, [0, y0 + h - t / 2, 0], 3e-3);
  bx(b, w - t * 2, h - t * 2, 8e-3, back, [0, y0 + h / 2, -d / 2 + 4e-3], 2e-3);
}
function sideFrame(b, x, sx, y0, h, d, look, f = 0.06, mid = false) {
  const px = x + sx * 4e-3;
  for (const z of [d / 2 - f / 2, -d / 2 + f / 2]) bx(b, 8e-3, h, f, look, [px, y0 + h / 2, z], 3e-3);
  const ys = [y0 + f / 2, y0 + h - f / 2];
  if (mid) ys.push(y0 + h / 2);
  for (const y of ys) bx(b, 8e-3, f, d - f * 2 + 2e-3, look, [px, y, 0], 3e-3);
  const fields = mid ? [[y0 + f, y0 + h / 2 - f / 2], [y0 + h / 2 + f / 2, y0 + h - f]] : [[y0 + f, y0 + h - f]];
  for (const [a, e] of fields) b.add(tint(rbox(2e-3, e - a + 2e-3, d - f * 2 + 2e-3, 8e-4), () => 0.82), look, { p: [x + sx * 1e-3, (a + e) / 2, 0] });
}
function barPull(b, p, len, look, vertical = false, r = 4e-3, stand = 0.024) {
  const [x, y, z] = p;
  const h = len / 2;
  const off = h - 0.014;
  const a = vertical ? [x, y - h, z + stand] : [x - h, y, z + stand];
  const e = vertical ? [x, y + h, z + stand] : [x + h, y, z + stand];
  b.add(rod(a, e, r, r, 8), look);
  for (const s of [-1, 1]) {
    const q = vertical ? [x, y + s * off, z] : [x + s * off, y, z];
    b.add(rod([q[0], q[1], z], [q[0], q[1], z + stand], r * 1.3, r * 0.8, 6), look);
  }
}
function frontFrame(b, w, h, look, f, mid = false) {
  for (const s of [-1, 1]) b.add(cbox(f, h, 8e-3, 3e-3), look, { p: [s * (w / 2 - f / 2), h / 2, 4e-3] });
  const ys = [f / 2, h - f / 2];
  if (mid) ys.push(h / 2);
  for (const y of ys) b.add(cbox(w - f * 2 + 2e-3, f, 8e-3, 3e-3), look, { p: [0, y, 4e-3] });
}
function garment(b0, kind, look, rail, yaw = 0) {
  const b = b0.at({ p: [rail[0], 0, rail[2]], r: [0, yaw, 0] });
  const x = 0;
  const z = 0;
  const ry = rail[1];
  const hy = ry - 0.055;
  b.add(torus(0.016, 25e-4, 4, 10, PI * 1.25).rotateY(PI / 2).rotateX(-PI * 0.12), "metal.chrome", { p: [x, ry, z] });
  b.add(rod([x, ry - 0.016, z], [x, hy + 0.01, z], 25e-4, 25e-4, 5), "metal.chrome");
  for (const s of [-1, 1]) b.add(rod([x, hy + 0.01, z], [x, hy - 0.02, z + s * 0.2], 6e-3, 5e-3, 6), "wood.light");
  const half = kind === "trousers" ? 0.16 : 0.2;
  const len = kind === "coat" ? 1 : kind === "dress" ? 1.08 : kind === "trousers" ? 0.6 : 0.74;
  const hem = kind === "dress" ? 0.27 : kind === "trousers" ? 0.15 : half - 0.01;
  const pts = kind === "trousers" ? [
    [-half, 0],
    [half, 0],
    [hem, -len],
    [0.01, -len],
    [0, -len + 0.08],
    [-0.01, -len],
    [-hem, -len]
  ] : [
    [-0.05, 5e-3],
    [0.05, 5e-3],
    [half, -0.035],
    [half + 0.012, -0.3],
    [hem, -len],
    [-hem, -len],
    [-half - 0.012, -0.3],
    [-half, -0.035]
  ];
  const th = kind === "coat" ? 0.07 : kind === "trousers" ? 0.035 : 0.045;
  const g = extrude(roundShape(pts, 0.012, 2), th - 0.02, { bevel: 0.01, bevelSegs: 2, curveSegs: 4 });
  deform(g, (v) => {
    v.z *= 1 + Math.min(1, -v.y / len) * 0.4;
  });
  b.add(g.rotateY(PI / 2), look, { p: [x, hy - (kind === "trousers" ? 0 : 0.02), z] });
  if (kind === "shirt" || kind === "coat") b.add(cbox(th * 0.6, 0.05, 0.08, 4e-3), look, { p: [x, hy - 0.035, z], r: [0, 0, 0] });
}
function sdrawer(b, o) {
  const dr = b.part(o.name, { p: o.at });
  dr.add(rbox(o.w, o.h, 0.02, 4e-3), o.front, { p: [0, o.h / 2, -0.01] });
  const raised = o.style === "raised";
  if (raised) frontFrame(dr, o.w, o.h, o.front, Math.min(0.04, o.h * 0.2, o.w * 0.15));
  const t = 0.012;
  dr.add(cbox(o.w - 0.02, 8e-3, o.d - 0.02, 2e-3), o.look, { p: [0, 0.012, -o.d / 2] });
  dr.add(cbox(o.w - 0.02 - t * 2, 2e-3, o.d - 0.04, 6e-4), "wood.raw", { p: [0, 0.017, -o.d / 2 - 4e-3] });
  for (const s of [-1, 1]) dr.add(cbox(t, o.h * 0.8, o.d - 0.02, 2e-3), o.look, { p: [s * (o.w / 2 - 0.01 - t / 2), o.h * 0.42, -o.d / 2] });
  dr.add(cbox(o.w - 0.02, o.h * 0.8, t, 2e-3), o.look, { p: [0, o.h * 0.42, -o.d + 0.016] });
  if (o.contents === "clothes") {
    const cl = ["fabric.light", "fabric.denim", "fabric.accent", "cotton"];
    const fw = (o.w - 0.06) / 2;
    for (const s of [-1, 1])
      for (let k = 0; k < 3; k++) {
        const fh = Math.min(0.035, o.h * 0.7 / 3.2);
        dr.add(cbox(fw - 0.01 - k * 6e-3, fh, Math.min(0.26, o.d * 0.6), fh * 0.4), cl[(k + (s > 0 ? 1 : 0)) % 4], { p: [s * (fw + 6e-3) / 2, 0.018 + fh * (k + 0.5), -0.03 - Math.min(0.13, o.d * 0.3)] });
      }
  } else if (o.contents === "desk") {
    dr.add(cbox(0.15, 0.012, 0.21, 2e-3), "paint.secondary", { p: [-o.w * 0.22, 0.024, -0.14] });
    dr.add(cbox(0.14, 2e-3, 0.2, 5e-4), "paper.white", { p: [-o.w * 0.22, 0.031, -0.14] });
    dr.add(cbox(0.08, 0.02, 0.22, 2e-3), "plastic.dark", { p: [o.w * 0.2, 0.028, -0.15] });
    const pens = ["paint.primary", "paint.accent", "ink"];
    pens.forEach((pl, k) => dr.add(rod([o.w * 0.2 - 0.02 + k * 0.02, 0.043, -0.24], [o.w * 0.2 - 0.02 + k * 0.02, 0.043, -0.07], 5e-3, 5e-3, 6), pl));
    dr.add(cbox(0.06, 0.03, 0.04, 3e-3), "paint.accent", { p: [o.w * 0.02, 0.033, -0.08] });
  }
  const py = o.label ? o.h * 0.42 : o.h * 0.5;
  barPull(dr, [0, py, 0], o.pull ?? 0.1, o.handle);
  dr.mark("handle", [0, py, 0.024]);
  if (o.label) {
    const ly = Math.min(o.h * 0.78, o.h - 0.035);
    dr.add(cbox(0.09, 0.04, 4e-3, 15e-4), o.label, { p: [0, ly, 2e-3] });
    dr.add(cbox(0.08, 0.03, 2e-3, 8e-4), "paper.white", { p: [0, ly, 45e-4] });
  }
  if (o.folders) {
    const tabs = ["paint.primary", "paint.secondary", "paint.accent", "paper.white"];
    const fh = o.h * 0.72;
    for (let i = 0; i < 4; i++) {
      const z = -0.07 - i * ((o.d - 0.12) / 4);
      dr.add(cbox(o.w - 0.036, 6e-3, 6e-3, 15e-4), "metal.dark", { p: [0, o.h * 0.8, z] });
      dr.add(cbox(o.w - 0.06, fh, 8e-3, 2e-3), "paper.kraft", { p: [0, o.h * 0.8 - fh / 2, z] });
      dr.add(cbox(0.07, 0.035, 4e-3, 12e-4), tabs[i], { p: [-o.w / 2 + 0.08 + i * ((o.w - 0.16) / 3), o.h * 0.8 + 0.017 + 3e-3, z] });
    }
  }
  dr.mark("inside", [0, 0.016, -o.d / 2]);
  return dr;
}
function drawerStack(b, o) {
  let y = o.yTop;
  const g = o.gap ?? 4e-3;
  o.hs.forEach((h, i) => {
    y -= h;
    sdrawer(b, { w: o.w - g, h: h - g, d: o.d, look: o.look, front: o.front, handle: o.handle, at: [o.x, y + g / 2, o.z], name: `drawer${o.start + i}`, style: o.style, label: o.label, folders: o.folders, contents: i === 0 ? o.contents : void 0 });
  });
}
function pdoor(b, o) {
  const t = o.t ?? 0.022;
  const sx = o.side === "left" ? 1 : -1;
  const d = b.part(o.name, { p: [o.at[0] - sx * o.w / 2, o.at[1], o.at[2]] });
  d.p.g.userData.swing = sx > 0 ? -1 : 1;
  const leaf = d.at({ p: [sx * o.w / 2, 0, 0] });
  const f = Math.min(0.075, o.w * 0.16);
  leaf.add(rboxN(o.w - 4e-3, o.h - 4e-3, t - 8e-3, 3e-3, 1, 2, 1), o.panel ?? o.look, { p: [0, o.h / 2, -4e-3] });
  for (const s of [-1, 1]) leaf.add(rboxN(f, o.h, t, 4e-3, 1, 2, 1), o.look, { p: [s * (o.w / 2 - f / 2), o.h / 2, 0] });
  const ys = [f / 2, o.h - f / 2];
  if (o.mid) ys.push(o.h * 0.5);
  for (const y of ys) leaf.add(rbox(o.w - f * 2 + 2e-3, f, t, 4e-3), o.look, { p: [0, y, 0] });
  if (o.inner) leaf.add(rbox(o.w - 0.012, o.h - 0.012, 2e-3, 1e-3), o.inner, { p: [0, o.h / 2, -t / 2 - 1e-3] });
  const hx = sx * (o.w / 2 - f / 2);
  const hy = Math.min(o.h * 0.5, 1);
  barPull(leaf, [hx, hy, t / 2], o.pull ?? 0.15, o.handle, true, o.pullR ?? 5e-3);
  leaf.mark("handle", [hx, hy, t / 2 + 0.024]);
  d.mark("hinge");
  return d;
}
function rugTop(b, looks, fn, w, d, round, y, inset = 6e-3) {
  const cell = 0.012;
  const buckets = looks.map(() => []);
  const quad = (pts, k) => {
    const [a, b2, c2, d2] = pts;
    const tri = (p, q, r) => {
      const cy = (q[1] - p[1]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[1] - p[1]);
      if (Math.abs(cy) < 1e-12) return;
      const list = cy >= 0 ? [p, q, r] : [p, r, q];
      for (const v of list) buckets[k].push(v[0], y, v[1]);
    };
    tri(a, b2, c2);
    tri(a, c2, d2);
  };
  if (!round) {
    const W = w - inset * 2;
    const Dd = d - inset * 2;
    const nu = Math.max(8, Math.round(W / cell));
    const nv = Math.max(8, Math.round(Dd / cell));
    const xs = (i) => -W / 2 + W * i / nu;
    for (let j = 0; j < nv; j++) {
      const z0 = -Dd / 2 + Dd * j / nv;
      const z1 = -Dd / 2 + Dd * (j + 1) / nv;
      const zm = (z0 + z1) / 2;
      let start = 0;
      let k0 = fn((xs(0) + xs(1)) / 2, zm);
      for (let i = 1; i <= nu; i++) {
        const k = i < nu ? fn((xs(i) + xs(i + 1)) / 2, zm) : -1;
        if (k === k0) continue;
        quad(
          [
            [xs(start), z0],
            [xs(start), z1],
            [xs(i), z1],
            [xs(i), z0]
          ],
          k0
        );
        start = i;
        k0 = k;
      }
    }
  } else {
    const R = w / 2 - inset;
    const nr = Math.max(8, Math.round(R / cell));
    for (let i = 0; i < nr; i++) {
      const r0 = R * i / nr;
      const r1 = R * (i + 1) / nr;
      const rm = (r0 + r1) / 2;
      const segs = r1 < R * 0.5 ? 48 : 96;
      const na = segs * Math.max(1, Math.ceil(PI * 2 * rm / cell / segs));
      const maxRun = na / segs;
      const ang = (j) => j / na * PI * 2;
      const kAt = (j) => fn(Math.cos(ang(j + 0.5)) * rm, Math.sin(ang(j + 0.5)) * rm);
      let start = 0;
      let k0 = kAt(0);
      for (let j = 1; j <= na; j++) {
        const k = j < na ? kAt(j) : -1;
        if (k === k0 && j - start < maxRun) continue;
        const a0 = ang(start);
        const a1 = ang(j);
        quad(
          [
            [Math.cos(a0) * r0, Math.sin(a0) * r0],
            [Math.cos(a1) * r0, Math.sin(a1) * r0],
            [Math.cos(a1) * r1, Math.sin(a1) * r1],
            [Math.cos(a0) * r1, Math.sin(a0) * r1]
          ],
          k0
        );
        start = j;
        k0 = k;
      }
    }
  }
  buckets.forEach((arr, k) => {
    if (!arr.length) return;
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(arr), 3));
    const n = new Float32Array(arr.length);
    for (let i = 1; i < n.length; i += 3) n[i] = 1;
    g.setAttribute("normal", new BufferAttribute(n, 3));
    b.add(g, looks[k]);
  });
}
const fr = (v) => (v % 1 + 1) % 1;
function rugPattern(kind, w, d, round) {
  const bw = 0.13 * Math.min(w, d);
  if (round) {
    const R = w / 2;
    return (x, z) => {
      const r = Math.hypot(x, z);
      const a = Math.atan2(z, x);
      const e = R - r;
      if (kind === "stripe") {
        if (e < 0.03) return 1;
        const bw2 = 0.06;
        const bi = Math.floor((e - 0.03) / bw2);
        const t = (e - 0.03) % bw2 / bw2;
        if (t < 0.1) return 1;
        const pairs = [
          [0, 3],
          [1, 0],
          [0, 2],
          [3, 0],
          [0, 1],
          [2, 3],
          [0, 3],
          [1, 2]
        ][bi % 8];
        const along = a * Math.max(r, 0.05) / 0.07 + bi % 2 * 0.5;
        return fr(along + Math.abs(t - 0.55) * 1.4) < 0.5 ? pairs[0] : pairs[1];
      }
      if (kind === "geometric") {
        if (e < 0.03) return 1;
        if (e < bw) return fr(a / (PI * 2) * 24) < 0.5 ? 2 : 3;
        const k = Math.floor(fr(a / (PI * 2)) * 12);
        if (r < R * 0.18) return 1;
        return (k + Math.floor(r / R * 4)) % 2 ? 0 : 1;
      }
      if (e < 0.025) return 1;
      if (e < bw) {
        const q = Math.abs(fr(a * R / 0.09) - 0.5) * 2 + Math.abs((e - (bw + 0.025) / 2) / ((bw - 0.025) / 2));
        return q < 0.75 ? 2 : 1;
      }
      if (e < bw + 0.02) return 3;
      const m = r / (R * 0.45 * (1 + 0.14 * Math.cos(8 * a)));
      if (m < 0.35) return 1;
      if (m < 0.6) return 3;
      if (m < 1) return 2;
      return fr(r / 0.08) < 0.12 ? 3 : 0;
    };
  }
  return (x, z) => {
    const ex = w / 2 - Math.abs(x);
    const ez = d / 2 - Math.abs(z);
    const e = Math.min(ex, ez);
    if (kind === "stripe") {
      if (ez < 0.03) return 1;
      const sw = w / 16;
      const i = Math.min(15, Math.floor((x + w / 2) / sw));
      const k = [0, 0, 3, 2, 3, 0, 0, 1, 1, 0, 0, 3, 2, 3, 0, 0][i];
      const lx = (x + w / 2 - (i + 0.5) * sw) / (sw / 2);
      if (k === 2 && Math.abs(lx) * 0.9 + Math.abs(fr(z / (sw * 0.9)) - 0.5) * 2 < 0.55) return 3;
      if (k === 0 && Math.abs(lx) < 0.12 && fr(z / 0.05) < 0.6) return 3;
      if (k === 1 && Math.abs(lx) < 0.15) return 2;
      return k;
    }
    if (kind === "geometric") {
      if (e < 0.03) return 1;
      if (e < 0.05) return 3;
      if (e < bw * 0.7) return 1;
      const fx = w / 2 - bw * 0.7;
      const fz = d / 2 - bw * 0.7;
      const u = (x + fx) / (2 * fx) * Math.max(1, Math.round(2 * fx / 0.2));
      const v = (z + fz) / (2 * fz) * Math.max(1, Math.round(2 * fz / 0.2));
      const q = Math.abs(fr(u) - 0.5) + Math.abs(fr(v) - 0.5);
      if (q < 0.16) return 2;
      if (q < 0.26) return 3;
      return (Math.floor(u) + Math.floor(v)) % 2 ? 0 : 1;
    }
    if (e < 0.025) return 1;
    if (e < bw) {
      const s = ex < ez ? z : x;
      const q = Math.abs(fr(s / 0.09) - 0.5) * 2 + Math.abs((e - (bw + 0.025) / 2) / ((bw - 0.025) / 2));
      return q < 0.75 ? 2 : 1;
    }
    if (e < bw + 0.02) return 3;
    const m = Math.abs(x) / (0.28 * w) + Math.abs(z) / (0.34 * d);
    if (m < 0.3) return 1;
    if (m < 0.55) return 3;
    if (m < 1) return 2;
    const cx = w / 2 - bw - 0.02 - Math.abs(x);
    const cz = d / 2 - bw - 0.02 - Math.abs(z);
    if (cx / (0.2 * w) + cz / (0.24 * d) < 1) return cx / (0.2 * w) + cz / (0.24 * d) < 0.6 ? 2 : 3;
    return fr(x / 0.1) < 0.18 && fr(z / 0.1) < 0.18 ? 3 : 0;
  };
}
const TEX_MATS = /* @__PURE__ */ new Map();
function texMat(key, w, h, fn, rough = 0.85, metal = 0) {
  let m = TEX_MATS.get(key);
  if (m) return m;
  const data = new Uint8Array(w * h * 4);
  const acc = new Color();
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      acc.setRGB(0, 0, 0);
      for (const [du, dv] of [
        [0.25, 0.25],
        [0.75, 0.25],
        [0.25, 0.75],
        [0.75, 0.75]
      ]) {
        const c = fn((i + du) / w, (j + dv) / h);
        acc.r += c.r / 4;
        acc.g += c.g / 4;
        acc.b += c.b / 4;
      }
      const o = (j * w + i) * 4;
      const srgb = acc.clone().convertLinearToSRGB();
      data[o] = Math.round(Math.min(1, Math.max(0, srgb.r)) * 255);
      data[o + 1] = Math.round(Math.min(1, Math.max(0, srgb.g)) * 255);
      data[o + 2] = Math.round(Math.min(1, Math.max(0, srgb.b)) * 255);
      data[o + 3] = 255;
    }
  const t = new DataTexture(data, w, h, RGBAFormat);
  t.colorSpace = SRGBColorSpace;
  t.magFilter = LinearFilter;
  t.minFilter = LinearFilter;
  t.needsUpdate = true;
  m = new MeshStandardMaterial({ color: 16777215, map: t, roughness: rough, metalness: metal });
  m.name = shaderSafeName(`tex_${key}`);
  TEX_MATS.set(key, m);
  return m;
}
function mondrian(u, v) {
  const k = 0.016;
  const bar = (a, x, s = 1) => Math.abs(x - a) < k * s;
  if (bar(0.3, u) || bar(0.74, u)) return new Color(1710618);
  if (bar(0.36, v, 0.7) || bar(0.7, v, 0.7) && u < 0.74 || bar(0.16, v, 0.7) && u > 0.3 && u < 0.74) return new Color(1710618);
  if (u < 0.3 && v > 0.7) return new Color(13119787);
  if (u > 0.74 && v < 0.36) return new Color(2051740);
  if (u > 0.3 && u < 0.74 && v < 0.16) return new Color(15909424);
  return new Color(15986662).multiplyScalar(0.97 + 0.03 * noise3(u * 40, v * 40, 0, 2));
}
function mirrorTex(mw, mh) {
  return (u, v) => {
    const x = (u - 0.5) * mw;
    const y = (v - 0.5) * mh;
    const base = new Color(10465464).lerp(new Color(14016226), v * 0.7);
    const d1 = Math.abs(x * 0.85 + y * 0.53 + 0.05);
    const d2 = Math.abs(x * 0.85 + y * 0.53 - 0.11);
    const hl = Math.exp(-((d1 / 0.045) ** 2)) * 0.75 + Math.exp(-((d2 / 0.018) ** 2)) * 0.45;
    const e = Math.min(mw / 2 - Math.abs(x), mh / 2 - Math.abs(y));
    const edge = e < 0.025 ? 0.18 : e < 0.028 ? -0.12 : 0;
    return base.lerp(new Color(16777215), Math.max(0, Math.min(1, hl + Math.max(0, edge)))).multiplyScalar(edge < 0 ? 0.85 : 1);
  };
}
function landscape(u, v, sunset, seed) {
  const sky = sunset ? new Color(4012651).lerp(new Color(15901534), Math.max(0, 1 - v) * 1.6) : new Color(6134742).lerp(new Color(14216437), Math.max(0, 1 - v) * 1.5);
  const sun = Math.hypot(u - 0.7, (v - 0.72) * 0.8);
  const mtn = 0.52 + 0.14 * noise3(u * 3.2, 1, 0, seed) + 0.05 * Math.sin(u * 11 + seed) + 0.015 * noise3(u * 18, 2, 0, seed);
  const hill = 0.33 + 0.05 * Math.sin(u * 5 + 1 + seed) + 0.04 * noise3(u * 6, 3, 0, seed);
  const shore = 0.16 + 0.015 * Math.sin(u * 9 + seed);
  const lakeHalf = 0.32 - (shore - v) * 0.8;
  if (v < shore && Math.abs(u - 0.42) < lakeHalf) {
    const rip = Math.sin(v * 160 + Math.sin(u * 30) * 1.5) > 0.82 ? 0.22 : 0;
    return new Color(sunset ? 5918592 : 4161461).lerp(new Color(16777215), rip + (v > shore - 0.02 ? 0.15 : 0));
  }
  if (v < hill) {
    const tuft = noise3(u * 40, v * 40, 1, seed) > 0.7 ? 0.25 : 0;
    return new Color(sunset ? 4020782 : 6987843).lerp(new Color(3099170), Math.min(1, (hill - v) * 2.2 + tuft));
  }
  if (v < mtn) {
    const rock = new Color(sunset ? 7031406 : 8096928).lerp(new Color(5068902), 0.3 * noise3(u * 14, v * 14, 4, seed));
    const snowLine = 0.6 + 0.02 * noise3(u * 30, 5, 0, seed);
    return v > snowLine && !sunset ? rock.lerp(new Color(16053492), 0.85) : rock;
  }
  if (sun < 0.07) return new Color(sunset ? 16765562 : 16774338);
  return sky.lerp(new Color(16777215), 0.25 * Math.max(0, noise3(u * 4, v * 10, 7, seed) - 0.6) * 2.5);
}
const FLAT_ORDER = ["bottom", "sideL", "sideR", "shelf", "top", "back"];
const CARTON_FLOOR = 6e-3;
const PILE_ORDER = ["back", "sideL", "sideR", "top", "shelf", "bottom"];
const groupC = {
  cabinet: {
    desc: "Cabinet: sideboard 1.2 m (2 drawers over 2 doors, tapered legs), tall dresser 0.9 m (3 drawers over 2 doors), kitchen base-unit run (param units, 0.6 m each: doors, drawer stack, sink with tap; countertop and backsplash). Parts doorL, doorR (and door), drawer0..; anchor top. Slots body, door, handle, top",
    category: "furniture",
    tags: ["cabinet", "sideboard", "dresser", "kitchen", "cupboard", "configurator", "drawers", "counter"],
    variants: ["doors", "drawers", "kitchen"],
    slots: { body: "wood.mid", door: "wood.light", handle: "metal.brass", top: "wood.dark" },
    anchors: ["top", "doorL", "doorR", "drawer0"],
    params: { units: "kitchen: number of 0.6 m base units 2..6 (default 3)" },
    states: { doors: doorsState, drawer0: slide("drawer0", 0.3, "top drawer open 0..1"), drawer1: slide("drawer1", 0.3, "second drawer open 0..1") },
    gallery: { open: { state: { doors: 0.6 } }, drawers: { variant: "drawers", state: { drawer0: 0.9 } }, kitchen: { variant: "kitchen", state: { doors: 0.5 } } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const kitchen = v === "kitchen";
      const body = c.m("body", kitchen ? "paint.white" : void 0);
      const front = c.m("door", kitchen ? "paint.secondary" : void 0);
      const handleL = c.m("handle", kitchen ? "metal.chrome" : void 0);
      const topL = c.m("top", kitchen ? "stone.marble" : void 0);
      const t = 0.018;
      if (!kitchen) {
        const W2 = v === "drawers" ? 0.9 : 1.2;
        const H = v === "drawers" ? 1.1 : 0.82;
        const D2 = 0.45;
        const legH = 0.12;
        const ch2 = H - legH;
        carcass(b, W2, ch2, D2, body, body, legH, t);
        for (const sx2 of [-1, 1]) sideFrame(b, sx2 * (W2 / 2), sx2, legH, ch2, D2, body, 0.06, v === "drawers");
        wbx(b, W2 + 0.03, 0.025, D2 + 0.02, c.m("top"), [0, H + 0.0125, 0.01], "x", 8e-3);
        for (const sx2 of [-1, 1]) for (const sz of [-1, 1]) b.add(taper(0.025, 0.04, legH), body, { p: [sx2 * (W2 / 2 - 0.04), 0, sz * (D2 / 2 - 0.04)] });
        const iw = W2 - t * 2;
        const top = legH + ch2 - t;
        const nd = v === "drawers" ? 3 : 1;
        const dh = v === "drawers" ? 0.18 : 0.16;
        if (v === "drawers") drawerStack(b, { x: 0, w: iw, yTop: top, hs: [dh, dh, dh], d: D2 - 0.05, z: D2 / 2, look: body, front, handle: handleL, start: 0, style: "raised", contents: "clothes" });
        else for (const s of [-1, 1]) drawerStack(b, { x: s * iw / 4, w: iw / 2, yTop: top, hs: [dh], d: D2 - 0.05, z: D2 / 2, look: body, front, handle: handleL, start: s < 0 ? 0 : 1, style: "raised" });
        const yD = top - dh * nd;
        bx(b, iw, t, D2 - 0.02, body, [0, yD - t / 2, 0], 3e-3);
        const doorH = yD - t - legH - t;
        const ys = legH + t + doorH * 0.5;
        bx(b, iw, t, D2 - 0.06, body, [0, ys, -0.02], 3e-3);
        const ware = "ceramic.white";
        for (let k = 0; k < 4; k++) b.add(lathe([[0, 0], [0.07, 0], [0.11, 0.012], [0.11, 0.016], [0, 8e-3]], 12), ware, { p: [-iw * 0.22, ys + t / 2 + k * 0.014, -0.04] });
        for (const x of [iw * 0.12, iw * 0.3]) b.add(lathe([[0, 0], [0.035, 0], [0.07, 0.05], [0.064, 0.052], [0, 8e-3]], 12), "ceramic.celadon", { p: [x, ys + t / 2, -0.05] });
        jar(b, 0.06, 0.17, "ceramic.terracotta", [iw * 0.18, legH + t, -0.06]);
        for (const side of ["left", "right"])
          pdoor(b, { w: iw / 2 - 4e-3, h: doorH - 4e-3, side, look: front, handle: handleL, inner: "wood.raw", pull: 0.12, pullR: 4e-3, name: side === "left" ? "doorL" : "doorR", at: [(side === "left" ? -1 : 1) * iw / 4, legH + t + 2e-3, D2 / 2 - 0.011] });
        b.mark("top", [0, H + 0.025, 0]);
        return;
      }
      const n = Math.max(2, Math.min(6, Math.round(c.param("units", 3))));
      const uw = 0.6;
      const W = n * uw;
      const D = 0.58;
      const plinth = 0.1;
      const ch = 0.76;
      bx(b, W - 0.01, plinth, 0.018, "plastic.dark", [0, plinth / 2, D / 2 - 0.06], 3e-3);
      for (const s of [-1, 1]) bx(b, 0.018, plinth, D - 0.08, "plastic.dark", [s * (W / 2 - 0.03), plinth / 2, -0.03], 3e-3);
      carcass(b, W, ch, D, body, body, plinth, t);
      for (const sx2 of [-1, 1]) sideFrame(b, sx2 * (W / 2), sx2, plinth, ch, D, body, 0.06);
      for (let i = 1; i < n; i++) bx(b, t, ch - t * 2, D - 0.01, body, [-W / 2 + i * uw, plinth + ch / 2, 0], 3e-3);
      const yTop = plinth + ch;
      for (let i = 0; i < n; i++) {
        const x = -W / 2 + uw * (i + 0.5);
        const ow = uw - t;
        if (i === 1) {
          drawerStack(b, { x, w: ow, yTop: yTop - t, hs: [0.18, 0.24, 0.3], d: D - 0.06, z: D / 2, look: body, front, handle: handleL, start: 0, style: "raised" });
          continue;
        }
        drawerStack(b, { x, w: ow, yTop: yTop - t, hs: [0.15], d: D - 0.06, z: D / 2, look: body, front, handle: handleL, start: i === 0 ? 3 : 3 + i, style: "raised" });
        const dh = ch - t * 2 - 0.15 - 4e-3;
        bx(b, ow, t, D - 0.08, body, [x, plinth + t + dh * 0.5, -0.03], 3e-3);
        if (i === 0) {
          for (const [dx, r] of [
            [-0.13, 0.1],
            [0.12, 0.085]
          ]) {
            b.add(lathe([[0, 0], [r - 0.01, 0], [r, 0.01], [r, 0.09], [r - 4e-3, 0.09], [r - 4e-3, 0.012], [0, 0.012]], 18), "metal.steel", { p: [x + dx, plinth + t + dh * 0.5 + t / 2, -0.04] });
          }
        }
        if (i === 0) {
          for (const side of ["left", "right"])
            pdoor(b, { w: ow / 2 - 4e-3, h: dh, side, look: front, handle: handleL, inner: "paint.white", pull: 0.12, pullR: 4e-3, t: 0.026, name: side === "left" ? "doorL" : "doorR", at: [x + (side === "left" ? -1 : 1) * ow / 4, plinth + t + 2e-3, D / 2 - 0.013] });
        } else {
          pdoor(b, { w: ow - 4e-3, h: dh, side: i % 2 ? "right" : "left", look: front, handle: handleL, inner: "paint.white", pull: 0.12, pullR: 4e-3, t: 0.026, name: "door", at: [x, plinth + t + 2e-3, D / 2 - 0.013] });
        }
      }
      bx(b, W + 0.02, 0.04, D + 0.04, topL, [0, yTop + 0.02, 0.01], 6e-3);
      bx(b, W + 0.02, 0.12, 0.015, topL, [0, yTop + 0.1, -D / 2 - 0], 4e-3);
      const sx = -W / 2 + uw * 2.5;
      bx(b, 0.46, 6e-3, 0.4, "metal.brushed", [sx, yTop + 0.043, 0.02], 3e-3);
      bx(b, 0.4, 4e-3, 0.34, "metal.dark", [sx, yTop + 0.0465, 0.02], 0.02);
      b.add(cyl(0.025, 0.04, 14), "metal.chrome", { p: [sx, yTop + 0.04, -0.21] });
      b.add(sweep([[sx, yTop + 0.08, -0.21], [sx, yTop + 0.3, -0.21], [sx, yTop + 0.34, -0.15], [sx, yTop + 0.28, -0.05]], 0.011, { seg: 16, radial: 8 }), "metal.chrome");
      bx(b, 0.012, 0.012, 0.08, "metal.chrome", [sx + 0.03, yTop + 0.11, -0.21], 4e-3, [0.3, 0, 0]);
      b.mark("top", [-W / 2 + uw * 0.5, yTop + 0.04, 0.02]);
    }
  },
  filingCabinet: {
    desc: "Filing cabinet 0.47 x 1.32 m (4 steel drawers with 8 x 3 cm card label holders, bar pulls, hanging folders inside, lock cylinder in the top rail) or lab drawer unit 0.9 m (2 x 3 drawers, dark slate epoxy top). Parts drawer0 (top) .. slide +Z; anchor inside (in each drawer)",
    category: "furniture",
    tags: ["filing cabinet", "drawers", "office", "lab", "escape room", "storage", "archive"],
    variants: ["filing", "lab"],
    slots: { body: "metal.steel", front: "metal.brushed", handle: "metal.chrome", label: "metal.brass", top: "paint.dark", seam: "paint.dark" },
    anchors: ["drawer0", "drawer1", "drawer2", "drawer3", "inside", "top"],
    states: {
      // full-extension runners: at 1 the drawer is out by 50 cm (of its 56 cm)
      drawer0: slide("drawer0", 0.5, "drawer 0 (top left) open 0..1"),
      drawer1: slide("drawer1", 0.5, "drawer 1 open 0..1"),
      drawer2: slide("drawer2", 0.5, "drawer 2 open 0..1"),
      drawer3: slide("drawer3", 0.5, "drawer 3 open 0..1")
    },
    gallery: { open: { state: { drawer1: 0.92 } }, lab: { variant: "lab", state: { drawer2: 0.6 } } },
    build(c) {
      const b = c.b;
      const lab = c.variant === "lab";
      const body = c.m("body", lab ? "paint.white" : void 0);
      const front = c.m("front", lab ? "paint.white" : void 0);
      const seam = c.m("seam");
      const W = lab ? 0.9 : 0.47;
      const H = lab ? 0.9 : 1.32;
      const D = lab ? 0.6 : 0.62;
      const plinth = lab ? 0.08 : 0.03;
      const t = 0.016;
      const ch = H - plinth - (lab ? 0.03 : 0);
      carcass(b, W, ch, D, body, body, plinth, t, 8e-3);
      if (!lab) b.add(rboxN(W, t + 4e-3, D, 8e-3, 2, 1, 2), body, { p: [0, H - (t + 4e-3) / 2 + 1e-3, 0] });
      bx(b, W - 0.03, plinth, D - 0.06, "plastic.dark", [0, plinth / 2, -0.02], 4e-3);
      for (const sx of [-1, 1]) sideFrame(b, sx * (W / 2), sx, plinth, ch, D, body, 0.045);
      const rail = lab ? 0 : 0.05;
      const yTop = plinth + ch - t - rail;
      const yBot = plinth + t;
      const rows = lab ? 3 : 4;
      const hs = Array.from({ length: rows }, () => (yTop - yBot) / rows);
      const seamLine = (x0, x1, y0, y1) => {
        for (const y of [y0, y1]) b.add(cbox(x1 - x0, 6e-3, 4e-3, 1e-3), seam, { p: [(x0 + x1) / 2, y, D / 2 - 4e-3] });
        for (const x of [x0, x1]) b.add(cbox(6e-3, y1 - y0, 4e-3, 1e-3), seam, { p: [x, (y0 + y1) / 2, D / 2 - 4e-3] });
      };
      const stack = (x, w, start) => {
        drawerStack(b, { x, w, yTop, hs, d: D - 0.06, z: D / 2, look: body, front, handle: c.m("handle"), start, label: c.m("label"), folders: !lab, gap: 4e-3 });
        let y = yTop;
        for (const h of hs) {
          seamLine(x - w / 2, x + w / 2, y - h, y);
          y -= h;
        }
      };
      if (lab) {
        const iw = (W - t * 3) / 2;
        bx(b, t, yTop - yBot, D - 0.01, body, [0, (yTop + yBot) / 2, 0], 3e-3);
        stack(-(iw + t) / 2, iw, 0);
        stack((iw + t) / 2, iw, 3);
        const slate = c.m("top", M(2830131, "satin"));
        b.add(rboxN(W + 0.024, 0.03, D + 0.024, 6e-3, 8, 1, 6), slate, { p: [0, H - 0.015, 0.012] });
        b.add(rboxN(W + 0.036, 0.022, D + 0.036, 5e-3, 8, 1, 6), M(7042172, "satin"), { p: [0, H - 0.015, 0.012] });
      } else {
        stack(0, W - t * 2, 0);
        const ly = yTop + rail / 2 + 2e-3;
        b.add(cyl(0.016, 6e-3, 16).rotateX(PI / 2), c.m("handle"), { p: [W / 2 - 0.06, ly, D / 2 + 3e-3] });
        b.add(cyl(0.011, 0.01, 16).rotateX(PI / 2), "metal.brass", { p: [W / 2 - 0.06, ly, D / 2 + 6e-3] });
        bx(b, 3e-3, 0.012, 3e-3, "paint.dark", [W / 2 - 0.06, ly, D / 2 + 0.0115], 1e-3);
        bx(b, 0.1, 0.022, 3e-3, c.m("label"), [-W / 2 + 0.09, ly, D / 2 + 15e-4], 1e-3);
        bx(b, W - t * 2, rail, 0.012, front, [0, yTop + rail / 2, D / 2 - 6e-3], 4e-3);
      }
      b.mark("top", [0, H, 0]);
    }
  },
  bed: {
    desc: "Bed, mattress 0.9 x 2.0 m (single) or 1.5 x 2.0 m (double), mattress top 0.52 m: wooden frame and legs, upholstered headboard, low panelled footboard, mattress, draped duvet with turned-back sheet, pillows. Anchor top (mattress top centre), pillow, seat (foot edge)",
    category: "furniture",
    tags: ["bed", "bedroom", "mattress", "duvet", "apartment", "hotel", "sleep"],
    variants: ["single", "double"],
    slots: { frame: "wood.mid", headboard: "fabric.secondary", duvet: "fabric.primary", sheet: "cotton", mattress: "fabric.light" },
    anchors: ["top", "pillow", "seat"],
    gallery: { double: { variant: "double" } },
    build(c) {
      const b = c.b;
      const dbl = c.variant === "double";
      const MW = dbl ? 1.5 : 0.9;
      const ML = 2;
      const frame = c.m("frame");
      const fw = MW + 0.06;
      const fl = ML + 0.06;
      for (const s of [-1, 1]) wbx(b, 0.03, 0.18, fl, frame, [s * (fw / 2 - 0.015), 0.23, 0], "z", 8e-3, 2 + s);
      wbx(b, fw, 0.36, 0.035, frame, [0, 0.27, fl / 2 - 0.0175], "x", 0.01, 6);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) wbx(b, 0.06, 0.16, 0.06, frame, [sx * (fw / 2 - 0.03), 0.08, sz * (fl / 2 - 0.03)], "y", 8e-3, 9);
      bx(b, MW, 0.03, ML - 0.02, "wood.light", [0, 0.285, 0], 6e-3);
      for (const s of [-1, 1]) wbx(b, 0.06, 1.05, 0.06, frame, [s * (fw / 2 - 0.03 + 0.03), 0.525, -fl / 2 - 0], "y", 0.01, 12);
      b.add(cushion(fw, 0.08, 0.6, 0.035, 0.015).rotateX(PI / 2), c.m("headboard"), { p: [0, 0.68, -fl / 2 + 0.01] });
      wbx(b, fw + 0.06, 0.04, 0.08, frame, [0, 1.07, -fl / 2], "x", 0.01, 14);
      const fz = fl / 2 + 0.02;
      for (const s of [-1, 1]) {
        wbx(b, 0.06, 0.64, 0.06, frame, [s * (fw / 2), 0.32, fz], "y", 0.01, 16);
        b.add(sphere(0.032, 10, 6).scale(1, 0.6, 1), frame, { p: [s * (fw / 2), 0.645, fz] });
      }
      wbx(b, fw - 0.06, 0.4, 0.024, frame, [0, 0.37, fz], "x", 6e-3, 17);
      wbx(b, fw - 0.04, 0.04, 0.05, frame, [0, 0.59, fz], "x", 8e-3, 18);
      const my = 0.3;
      const mt = 0.22;
      b.add(cushion(MW, mt, ML, 0.05, 0.01), c.m("mattress"), { p: [0, my + mt / 2, 0] });
      const top = my + mt;
      const dt = 0.05;
      const drop = 0.19;
      const drape = (wd, th, dr) => roundShape(
        [
          [-wd / 2, -dr],
          [-wd / 2 + th, -dr],
          [-wd / 2 + th, 0],
          [wd / 2 - th, 0],
          [wd / 2 - th, -dr],
          [wd / 2, -dr],
          [wd / 2, th],
          [-wd / 2, th]
        ],
        [0.01, 0.01, 0.04, 0.04, 0.01, 0.01, 0.06, 0.06]
      );
      const dl = ML * 0.72;
      const dz = ML / 2 - dl / 2 - 0.01;
      b.add(extrude(drape(MW + 0.06, dt, drop), dl, { bevel: 0.01 }), c.m("duvet"), { p: [0, top, dz] });
      bx(b, MW + 0.06, 0.06 + dt, dt * 0.8, c.m("duvet"), [0, top + dt - (0.06 + dt) / 2, ML / 2 - 0.01], 0.02);
      b.add(extrude(drape(MW + 0.085, dt * 0.8, 0.12), 0.24, { bevel: 8e-3 }), c.m("sheet"), { p: [0, top + 0.024, dz - dl / 2 + 0.12] });
      const np = dbl ? 2 : 1;
      for (let i = 0; i < np; i++) {
        const x = np === 1 ? 0 : (i - 0.5) * 0.68;
        b.add(pillow(0.62, 0.15, 0.4), c.m("sheet"), { p: [x, top + 0.07, -ML / 2 + 0.215], r: [0.25, 0, (i - 0.5) * 0.06] });
      }
      b.mark("top", [0, top + dt, 0.2]);
      b.mark("pillow", [0, top + 0.13, -ML / 2 + 0.215]);
      b.mark("seat", [0, top + dt, ML / 2 - 0.2]);
    }
  },
  wardrobe: {
    desc: "Wardrobe 1.0 x 2.0 x 0.6 m: two full-height frame-and-panel doors with mid rails and 15 cm pulls (doorL, doorR; pale wood inside) over a bottom drawer (drawer0), framed sides, crown moulding, plinth, pale interior with hanging rail and shirts, a dress, coats and trousers on swivel hangers (anchor inside)",
    category: "furniture",
    tags: ["wardrobe", "closet", "armoire", "bedroom", "apartment", "storage", "clothes"],
    slots: { body: "wood.mid", door: "wood.light", handle: "metal.brass", trim: "wood.dark", interior: "wood.raw" },
    anchors: ["doorL", "doorR", "drawer0", "inside", "top"],
    states: { doors: doorsState, drawer0: slide("drawer0", 0.35, "bottom drawer open 0..1") },
    gallery: { open: { state: { doors: 0.62 } } },
    build(c) {
      const b = c.b;
      const W = 1;
      const H = 2;
      const D = 0.6;
      const t = 0.02;
      const body = c.m("body");
      const front = c.m("door");
      const trim = c.m("trim");
      const plinth = 0.08;
      bx(b, W - 0.03, plinth, D - 0.04, trim, [0, plinth / 2, -0.01], 5e-3);
      carcass(b, W, H - plinth - 0.06, D, body, body, plinth, t);
      for (const sx of [-1, 1]) sideFrame(b, sx * (W / 2), sx, plinth, H - plinth - 0.06, D, body, 0.08, true);
      const inner = c.m("interior");
      bx(b, W - t * 2 - 2e-3, H - plinth - 0.06 - t * 2, 4e-3, inner, [0, plinth + (H - plinth - 0.06) / 2, -D / 2 + 0.01], 1e-3);
      for (const sx of [-1, 1]) bx(b, 3e-3, H - plinth - 0.06 - t * 2 - 0.3, D - 0.03, inner, [sx * (W / 2 - t - 15e-4), plinth + t + 0.3 + (H - plinth - 0.06 - t * 2 - 0.3) / 2, 0], 1e-3);
      bx(b, W + 0.02, 0.03, D + 0.02, trim, [0, H - 0.045, 0.01], 8e-3);
      bx(b, W + 0.06, 0.03, D + 0.04, trim, [0, H - 0.015, 0.02], 0.01);
      bx(b, W - t * 2, 0.03, D - 0.02, body, [0, H - 0.075, 0], 4e-3);
      const iw = W - t * 2;
      const yTop = H - 0.06 - t;
      drawerStack(b, { x: 0, w: iw, yTop: plinth + t + 0.25, hs: [0.25], d: D - 0.06, z: D / 2, look: body, front, handle: c.m("handle"), start: 0, style: "raised" });
      bx(b, iw, t, D - 0.02, body, [0, plinth + t + 0.25 + t / 2, 0], 3e-3);
      const y0 = plinth + t * 2 + 0.25;
      const dh = yTop - y0 - 4e-3;
      for (const side of ["left", "right"])
        pdoor(b, { w: iw / 2 - 4e-3, h: dh, side, look: front, inner, handle: c.m("handle"), mid: true, pull: 0.15, pullR: 5e-3, name: side === "left" ? "doorL" : "doorR", at: [(side === "left" ? -1 : 1) * iw / 4, y0 + 2e-3, D / 2 - 0.011] });
      const ry = yTop - 0.08;
      b.add(rod([-iw / 2, ry, -0.02], [iw / 2, ry, -0.02], 0.012, 0.012, 10), "metal.chrome");
      const clothes = ["fabric.denim", "fabric.accent", "fabric.light", "fabric.dark", "fabric.secondary", "cotton", "fabric.primary"];
      const kinds = ["coat", "shirt", "dress", "shirt", "trousers", "shirt", "coat"];
      for (let i = 0; i < 7; i++) {
        const x = -iw / 2 + 0.12 + i * ((iw - 0.24) / 6);
        garment(b, kinds[i], clothes[i], [x, ry, -0.02], 0.5);
      }
      b.mark("inside", [0, y0, 0]);
      b.mark("top", [0, H, 0]);
    }
  },
  flatPackShelf: {
    desc: "Flat-pack bookshelf kit 0.6 x 1.0 x 0.28 m: panels bottom, sideL, sideR, shelf, top, back (parts panel:<name>) with white edge banding, dowel and 1 cm cam holes (anchors mount0..N on the side panels), stacked in an opened shipping carton, with a box-lid tray holding the hardware bag (loose dowels, screws) + allen key and an instruction sheet with the step number (parts carton, kit, manual; hidden once built). State step 0 (all flat in the carton) .. 6 (assembled), panels join in that order",
    category: "furniture",
    tags: ["flat pack", "assembly", "bookshelf", "diy", "furniture assembly", "panels", "ikea"],
    slots: { panel: "wood.light", back: "paint.white", edge: "paint.white", hardware: "metal.steel", dowel: "wood.raw", box: "cardboard" },
    anchors: ["mount0", "mount1", "mount2", "mount3", "panel:bottom", "panel:back"],
    ao: false,
    states: {
      step: {
        desc: "assembly step 0..6: panels [bottom, sideL, sideR, shelf, top, back] before this index are assembled, the rest lie in the pile; the manual shows the next step number",
        default: 0,
        range: [0, 6],
        apply: (obj, v) => {
          var _a;
          const k = Math.max(0, Math.min(6, Math.round(Number(v))));
          let y = CARTON_FLOOR;
          for (const name of PILE_ORDER) {
            const p = obj.getObjectByName(`panel:${name}`);
            if (!p) continue;
            if (FLAT_ORDER.indexOf(name) < k) {
              const pa = p.userData.pa;
              p.position.set(...pa[0]);
              p.rotation.set(...pa[1]);
            } else {
              const pf = p.userData.pf;
              p.position.set(pf[0][0], y + pf[0][1], pf[0][2]);
              p.rotation.set(...pf[1]);
              y += p.userData.pt;
            }
          }
          const carton = obj.getObjectByName("carton");
          if (carton) {
            carton.visible = k < 6;
            carton.scale.setScalar(k < 6 ? 1 : 1e-3);
          }
          for (const n of ["kit", "manual"]) {
            const p = obj.getObjectByName(n);
            if (!p) continue;
            const home = (_a = p.userData).home ?? (_a.home = [p.position.x, p.position.z]);
            p.visible = k < 6;
            if (k < 6) p.position.set(home[0], y, home[1]);
            else p.position.set(0, 0.06, 0);
          }
          for (let i = 1; i <= 6; i++) {
            const d = obj.getObjectByName(`digit${i}`);
            if (d) d.visible = i === k + 1;
          }
        }
      }
    },
    gallery: { step3: { state: { step: 3 } }, built: { state: { step: 6 } } },
    build(c) {
      const b = c.b;
      const W = 0.6;
      const H = 1;
      const D = 0.28;
      const t = 0.018;
      const look = c.m("panel");
      const edge = c.m("edge");
      const hole = "paint.dark";
      const dowel = c.m("dowel");
      let mount = 0;
      const pileX = 0.85;
      const defs = {
        bottom: { s: [W - t * 2, t, D], p: [0, 0.04 + t / 2, 0] },
        sideL: { s: [t, H - t, D], p: [-(W / 2 - t / 2), (H - t) / 2, 0] },
        sideR: { s: [t, H - t, D], p: [W / 2 - t / 2, (H - t) / 2, 0] },
        shelf: { s: [W - t * 2, t, D - 0.01], p: [0, 0.52, -5e-3] },
        top: { s: [W, t, D], p: [0, H - t / 2, 0] },
        back: { s: [W - 4e-3, H - 6e-3, 4e-3], p: [0, (H - 6e-3) / 2 + 3e-3, -D / 2 - 2e-3] }
      };
      const flat = {};
      const thick = {};
      let pileY = CARTON_FLOOR;
      for (const name of PILE_ORDER) {
        const s = defs[name].s;
        if (name === "sideL" || name === "sideR") {
          flat[name] = [[pileX, t / 2, 0], [0, 0, PI / 2]];
          thick[name] = t + 1e-3;
        } else if (name === "back") {
          flat[name] = [[pileX, 2e-3, 0], [-PI / 2, 0, PI / 2]];
          thick[name] = 5e-3;
        } else {
          flat[name] = [[pileX, s[1] / 2, 0], [0, 0, 0]];
          thick[name] = s[1] + 1e-3;
        }
        pileY += thick[name];
      }
      for (const name of FLAT_ORDER) {
        const { s, p } = defs[name];
        const part = b.part(`panel:${name}`, { p });
        part.p.g.userData.pa = [p, [0, 0, 0]];
        part.p.g.userData.pf = flat[name];
        part.p.g.userData.pt = thick[name];
        if (name === "back") {
          part.add(rbox(s[0], s[1], s[2], 15e-4), c.m("back"));
          continue;
        }
        const g = rboxN(s[0], s[1], s[2], 3e-3, 3, 3, 2);
        grain(g, { axis: s[1] > s[0] ? "y" : "x", strength: 0.1, seed: name.length, scale: 26 });
        part.add(g, look);
        part.add(rbox(s[0] - 2e-3, s[1] - 2e-3, 2e-3, 8e-4), edge, { p: [0, 0, s[2] / 2 + 8e-4] });
        if (name === "sideL" || name === "sideR") {
          const inner = name === "sideL" ? 1 : -1;
          for (const yj of [0.04 + t / 2, 0.52, H - t - 4e-3]) {
            const ly = yj - (H - t) / 2;
            for (const zz of [-D / 2 + 0.04, D / 2 - 0.04]) {
              part.add(disc(5e-3, 10).rotateZ(-inner * PI / 2), hole, { p: [inner * t / 2 + inner * 6e-4, ly, zz] });
              if (mount < 12) part.mark(`mount${mount++}`, [inner * t / 2, ly, zz], [0, inner * PI / 2, 0]);
            }
          }
          part.add(rbox(s[0] - 2e-3, 2e-3, s[2] - 2e-3, 8e-4), edge, { p: [0, s[1] / 2 + 8e-4, 0] });
          for (const zz of [-D / 2 + 0.04, D / 2 - 0.04]) part.add(disc(4e-3, 8), hole, { p: [0, s[1] / 2 + 19e-4, zz] });
        } else {
          const under = name === "top";
          for (const sx of [-1, 1]) part.add(under ? disc(6e-3, 10).rotateX(PI) : disc(6e-3, 10), hole, { p: [sx * (s[0] / 2 - 0.03), under ? -t / 2 - 6e-4 : t / 2 + 6e-4, D / 2 - 0.04] });
        }
      }
      const carton = b.part("carton", { p: [pileX, 0, 0] });
      const cw = 1.04;
      const cd = 0.64;
      const ch = 0.07;
      const cb = c.m("box");
      carton.add(cbox(cw, CARTON_FLOOR, cd, 2e-3), cb, { p: [0, CARTON_FLOOR / 2, 0] });
      for (const s of [-1, 1]) {
        carton.add(cbox(cw, ch, 5e-3, 15e-4), cb, { p: [0, ch / 2, s * (cd / 2 - 25e-4)] });
        carton.add(cbox(5e-3, ch, cd - 0.01, 15e-4), cb, { p: [s * (cw / 2 - 25e-4), ch / 2, 0] });
        carton.add(cbox(cw - 0.01, 4e-3, 0.16, 15e-4), cb, { p: [0, 2e-3, s * (cd / 2 + 0.082)] });
        carton.add(cbox(cw * 0.5, 0.022, 15e-4, 5e-4), "paint.accent", { p: [-0.12, ch * 0.55, s * (cd / 2 + 4e-4)] });
      }
      for (const x of [0.28, 0.4]) carton.add(cbox(6e-3, 0.05, 15e-4, 4e-4), "ink", { p: [x, ch / 2, cd / 2 + 5e-4] });
      for (const y of [0.012, ch / 2, ch - 0.012]) carton.add(cbox(0.12, 5e-3, 15e-4, 4e-4), "ink", { p: [0.34, y, cd / 2 + 5e-4] });
      const kit = b.part("kit", { p: [pileX, pileY, 0] });
      const box = c.m("box");
      const tw = 0.24;
      const td = 0.18;
      kit.add(rbox(tw, 4e-3, td, 15e-4), box, { p: [0.05, 2e-3, -0.02] });
      for (const s of [-1, 1]) {
        kit.add(rbox(tw, 0.03, 4e-3, 15e-4), box, { p: [0.05, 0.015, -0.02 + s * (td / 2 - 2e-3)] });
        kit.add(rbox(4e-3, 0.03, td - 8e-3, 15e-4), box, { p: [0.05 + s * (tw / 2 - 2e-3), 0.015, -0.02] });
      }
      kit.add(rbox(tw * 0.7, 0.012, 2e-3, 8e-4), "paint.accent", { p: [0.05, 0.016, -0.02 + td / 2 + 8e-4] });
      kit.add(rbox(0.11, 0.014, 0.08, 5e-3), "glass.clear", { p: [0, 0.011, -0.03] });
      for (let i = 0; i < 4; i++) kit.add(cyl(4e-3, 0.03, 8).rotateZ(PI / 2), dowel, { p: [0, 9e-3, -0.055 + i * 0.016] });
      for (let i = 0; i < 3; i++) kit.add(cyl(5e-3, 4e-3, 8), c.m("hardware"), { p: [0.03, 6e-3, -0.05 + i * 0.02] });
      kit.add(sweep([[0.09, 9e-3, -0.08], [0.09, 9e-3, 0.02], [0.13, 9e-3, 0.02]], 35e-4, { seg: 6, radial: 6, curve: "linear" }), c.m("hardware"));
      const man = b.part("manual", { p: [pileX - 0.2, pileY, 0] });
      man.add(rbox(0.21, 2e-3, 0.27, 8e-4), "paper.white", { p: [0, 1e-3, 0] });
      const ink = "ink";
      man.add(rbox(0.12, 1e-3, 0.012, 4e-4), ink, { p: [0, 25e-4, -0.08] });
      for (const sx of [-1, 1]) man.add(rbox(0.012, 1e-3, 0.07, 4e-4), ink, { p: [sx * 0.054, 25e-4, -0.05] });
      man.add(rbox(8e-3, 1e-3, 0.05, 4e-4), "paint.accent", { p: [0, 25e-4, -0.035] });
      man.add(sweep([[-0.012, 25e-4, -0.04], [0, 25e-4, -0.06], [0.012, 25e-4, -0.04]], 3e-3, { seg: 3, radial: 4, curve: "linear" }), "paint.accent");
      const SEG = { a: [0, -0.045, true], b: [0.025, -0.0225, false], c: [0.025, 0.0225, false], d: [0, 0.045, true], e: [-0.025, 0.0225, false], f: [-0.025, -0.0225, false], g: [0, 0, true] };
      const DIG = ["", "bc", "abged", "abgcd", "fgbc", "afgcd", "afgedc"];
      for (let i = 1; i <= 6; i++) {
        const dp = man.part(`digit${i}`, { p: [0.02, 25e-4, 0.07] });
        for (const k of DIG[i]) {
          const [x, z, hz] = SEG[k];
          dp.add(rbox(hz ? 0.05 : 0.01, 1e-3, hz ? 0.01 : 0.05, 4e-4), ink, { p: [x, 0, z] });
        }
      }
      man.add(rbox(0.04, 1e-3, 0.012, 4e-4), ink, { p: [-0.06, 25e-4, 0.03] });
    }
  },
  rug: {
    desc: "Rug, 2.0 x 1.4 m rectangle with end fringes or 1.6 m round; patterns oriental (medallion, motif border), stripe, geometric (state pattern switches live). Slots field, border, accent, light; param size (metres: [w, d] or diameter)",
    category: "furniture",
    tags: ["rug", "carpet", "mat", "floor", "room planner", "oriental", "persian", "living room"],
    variants: ["rect", "round"],
    slots: { field: "fabric.primary", border: "fabric.dark", accent: "fabric.accent", light: "fabric.light", fringe: "cotton" },
    anchors: ["top"],
    params: { size: "rect: [width, depth] in metres (default [2, 1.4]); round: diameter (default 1.6)" },
    budget: "large",
    ao: false,
    states: {
      pattern: {
        desc: "pattern: oriental, stripe or geometric",
        default: "oriental",
        values: ["oriental", "stripe", "geometric"],
        apply: (obj, v) => {
          for (const k of ["oriental", "stripe", "geometric"]) {
            const p = obj.getObjectByName(`pattern:${k}`);
            if (p) p.visible = k === v;
          }
        }
      }
    },
    gallery: { stripe: { state: { pattern: "stripe" } }, geometric: { state: { pattern: "geometric" }, slots: { field: "fabric.secondary" } }, round: { variant: "round" }, roundStripe: { variant: "round", state: { pattern: "stripe" } } },
    build(c) {
      const b = c.b;
      const round = c.variant === "round";
      const sz = c.param("size", round ? 1.6 : [2, 1.4]);
      const w = Array.isArray(sz) ? sz[0] : Number(sz);
      const d = round ? w : Array.isArray(sz) ? sz[1] : w * 0.7;
      const t = 0.012;
      const looks = [c.m("field"), c.m("border"), c.m("accent"), c.m("light")];
      if (round) {
        const R = w / 2;
        b.add(
          lathe(
            [
              [0, 0],
              [R - 4e-3, 0],
              [R, 4e-3],
              [R, t - 5e-3],
              [R - 6e-3, t],
              [0, t]
            ],
            96,
            40
          ),
          looks[1]
        );
      } else b.add(rboxN(w, t, d, 5e-3, 1, 1, 1), looks[1], { p: [0, t / 2, 0] });
      for (const k of ["oriental", "stripe", "geometric"]) rugTop(b.part(`pattern:${k}`), looks, rugPattern(k, w, d, round), w, d, round, t + 4e-4, 6e-3);
      if (!round) {
        const fringe = c.m("fringe");
        const n = Math.round((d - 0.02) / 0.028);
        for (const s of [-1, 1]) {
          bx(b, 0.014, 9e-3, d - 0.01, fringe, [s * (w / 2 + 3e-3), 45e-4, 0], 3e-3);
          for (let i = 0; i < n; i++) {
            const z = -d / 2 + 0.01 + (d - 0.02) * (i + 0.5) / n;
            const x0 = s * (w / 2 + 0.016);
            b.add(tint(sphere(55e-4, 6, 4).scale(1.3, 0.8, 1), () => 0.86), fringe, { p: [x0, 4e-3, z] });
            for (const k of [-1, 1]) {
              const len = 0.04 + (i * 7 + k) % 3 * 4e-3;
              const g = rod([x0, 35e-4, z + k * 2e-3], [x0 + s * len, 32e-4, z + k * 65e-4 + (i % 3 - 1) * 2e-3], 35e-4, 3e-3, 5);
              b.add(k > 0 ? tint(g, () => 0.9) : g, fringe);
            }
          }
        }
      }
      b.mark("top", [0, t, 0]);
    }
  },
  frame: {
    desc: "Wall frame (back on z = 0, bottom edge y = 0): framed landscape painting with mat 0.8 x 0.6 m, plain thin black frame with abstract print, bevelled mirror in a stepped brushed frame, ornate carved gilt frame (stepped moulding, egg-and-dart, acanthus corners and crest). Anchor panel (picture surface, +Z out)",
    category: "furniture",
    tags: ["frame", "picture", "painting", "art", "mirror", "gallery", "museum", "wall art", "auction"],
    variants: ["art", "plain", "mirror", "ornate"],
    slots: { frame: "wood.mid", mat: "paper.white", accent: "metal.gold" },
    anchors: ["panel"],
    gallery: { plain: { variant: "plain" }, mirror: { variant: "mirror" }, ornate: { variant: "ornate" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const S = { art: [0.8, 0.6, 0.05], plain: [0.5, 0.7, 0.022], mirror: [0.6, 0.9, 0.06], ornate: [0.9, 0.72, 0.09] }[v] ?? [0.8, 0.6, 0.05];
      const [W, H, f] = S;
      const fd = v === "plain" ? 0.02 : v === "ornate" ? 0.03 : 0.03;
      const frameLook = c.m("frame", v === "plain" ? "paint.dark" : v === "mirror" ? "metal.brushed" : v === "ornate" ? "metal.gold" : void 0);
      const bev = v === "plain" ? 2e-3 : 6e-3;
      b.add(extrude(ringShape(W, H, W - f * 2, H - f * 2, 4e-3, 2e-3), fd, { bevel: bev, bevelSegs: 2 }), frameLook, { p: [0, H / 2, fd / 2 + bev] });
      const front = fd + bev * 2;
      const iw = W - f * 2 + 6e-3;
      const ih = H - f * 2 + 6e-3;
      bx(b, iw, ih, 6e-3, "cardboard", [0, H / 2, 6e-3], 2e-3);
      let pz = 0.012;
      if (v === "mirror") {
        const rw = 0.026;
        b.add(extrude(ringShape(W - f * 2 + rw * 2, H - f * 2 + rw * 2, W - f * 2, H - f * 2, 3e-3, 2e-3), 0.012, { bevel: 4e-3, bevelSegs: 2 }), frameLook, { p: [0, H / 2, front + 2e-3] });
        b.add(extrude(ringShape(W - f * 2 + 8e-3, H - f * 2 + 8e-3, W - f * 2 - 6e-3, H - f * 2 - 6e-3, 2e-3, 1e-3), 6e-3, { bevel: 2e-3, bevelSegs: 1 }), c.m("accent", "metal.brass"), { p: [0, H / 2, 0.022] });
        bx(b, iw - 4e-3, ih - 4e-3, 6e-3, "glass.clear", [0, H / 2, 0.012], 2e-3);
        const mw = iw - 0.012;
        const mh = ih - 0.012;
        b.mesh("mirror", new PlaneGeometry(mw, mh), texMat("frame:mirror", 96, 144, mirrorTex(mw, mh), 0.08, 0.35), { p: [0, H / 2, 0.0153] });
        pz = 0.016;
      } else {
        const mat = v === "art" || v === "plain";
        const mw = mat ? 0.06 : 0;
        if (mat) bx(b, iw, ih, 4e-3, c.m("mat"), [0, H / 2, 0.011], 15e-4);
        const aw = iw - mw * 2;
        const ah = ih - mw * 2;
        const az = mat ? 0.015 : 0.012;
        bx(b, aw, ah, 4e-3, mat ? "paper.white" : "cotton", [0, H / 2, az], 1e-3);
        const tex = v === "plain" ? texMat("frame:mondrian", 128, 180, (u, w) => mondrian(u, w)) : texMat(`frame:land:${v === "ornate" ? 1 : 0}:${c.seed % 7}`, 256, 192, (u, w) => landscape(u, w, v === "ornate", c.seed % 7));
        b.mesh("painting", new PlaneGeometry(aw, ah), tex, { p: [0, H / 2, az + 25e-4] });
        pz = az + 25e-4;
      }
      if (v === "ornate") {
        const gold = c.m("accent");
        const rw = 0.03;
        const rail = extrude(ringShape(W - 0.018, H - 0.018, W - 0.018 - rw * 2, H - 0.018 - rw * 2, 4e-3, 3e-3), 0.012, { bevel: 9e-3, bevelSegs: 3 });
        b.add(tint(rail, (x, y) => Math.min(W / 2 - 9e-3 - Math.abs(x), H / 2 - 9e-3 - Math.abs(y)) > rw * 0.5 ? 1.12 : 0.8), frameLook, { p: [0, H / 2, front + 4e-3] });
        const cove = extrude(ringShape(W - f * 2 + 0.03, H - f * 2 + 0.03, W - f * 2, H - f * 2, 2e-3, 1e-3), 0.016, { bevel: 6e-3, bevelSegs: 2 });
        b.add(tint(cove, () => 0.62), frameLook, { p: [0, H / 2, 0.012] });
        const ez = front + 4e-3;
        const mid = f - 0.012 - rw / 2;
        const eggRun = (x0, y0, x1, y1) => {
          const len = Math.hypot(x1 - x0, y1 - y0);
          const nb = Math.floor(len / 0.042);
          const across = Math.abs(x1 - x0) > Math.abs(y1 - y0) ? 0 : PI / 2;
          for (let i = 0; i < nb; i++) {
            const t = (i + 0.5) / nb;
            const p = [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, ez];
            b.add(sphere(1, 6, 4).scale(0.011, 0.0145, 6e-3).rotateZ(across), gold, { p });
            if (i) b.add(tint(cbox(4e-3, 0.02, 5e-3, 15e-4), () => 0.6).rotateZ(across), frameLook, { p: [x0 + (x1 - x0) * (i / nb), y0 + (y1 - y0) * (i / nb), ez - 5e-4] });
          }
        };
        const ex = W / 2 - f + mid * 0 + 3e-3;
        const eh = 3e-3;
        eggRun(-W / 2 + f + 0.03, eh + f - 9e-3, W / 2 - f - 0.03, eh + f - 9e-3);
        eggRun(-W / 2 + f + 0.03, H - f + 6e-3, W / 2 - f - 0.03, H - f + 6e-3);
        eggRun(-ex - 4e-3, f + 0.03, -ex - 4e-3, H - f - 0.03);
        eggRun(ex + 4e-3, f + 0.03, ex + 4e-3, H - f - 0.03);
        const leafFan = (p, dir, spread, n, size) => {
          for (let i = 0; i < n; i++) {
            const a = dir + (i / (n - 1) - 0.5) * spread;
            const l = size * (i === (n - 1) / 2 ? 1.15 : 0.9);
            const g = sphere(1, 6, 4).scale(l, size * 0.3, 9e-3);
            tint(g, (x) => x > l * 0.3 ? 1.1 : 0.75);
            g.translate(l * 0.75, 0, 0).rotateZ(a);
            b.add(g, gold, { p });
          }
          b.add(sphere(1, 8, 5).scale(size * 0.42, size * 0.42, 0.011), gold, { p });
          b.add(torus(size * 0.42, 3e-3, 4, 12), frameLook, { p: [p[0], p[1], p[2] - 1e-3] });
        };
        const m = f / 2;
        for (const sx of [-1, 1])
          for (const sy of [0, 1]) {
            const p = [sx * (W / 2 - m), sy ? H - m : m, front + 0.012];
            leafFan(p, Math.atan2(sy ? 1 : -1, sx), 2.4, 5, 0.046);
          }
        leafFan([0, H - m + 8e-3, front + 0.014], PI / 2, 2.9, 7, 0.05);
        leafFan([0, m * 0.5, front + 0.012], -PI / 2, 2.4, 5, 0.032);
        bx(b, 0.12, 0.022, 4e-3, "metal.brass", [0, f + 0.018, 0.016], 15e-4);
        pz = 0.0145;
      } else if (v === "art") {
        bx(b, 0.12, 0.022, 4e-3, c.m("accent", "metal.brass"), [0, f / 2, front + 2e-3], 15e-4);
      }
      b.mark("panel", [0, H / 2, pz]);
    }
  }
};
const lib311a = { ...groupA, ...groupB, ...groupC };
export {
  lib311a
};
