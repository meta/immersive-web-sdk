/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { basis, gripRot } from "../builder.js";
import { lathe, rbox } from "../core.js";
import { extrude, roundShape, surface, sweep } from "../geo.js";
import { tint } from "../look.js";
import { hull } from "../parts/hull.js";
function paddleBlade(b, len, w, t, look, shape = "long", neck = t, o = {}) {
  const hw = w / 2;
  const n0 = Math.min(neck * 1.1, hw * 0.4);
  const curve = o.curve ?? 0;
  const pts = shape === "hatchet" ? [[-n0, 0], [n0, 0], [hw * 0.4, len * 0.1], [hw * 0.96, len * 0.32], [hw, len * 0.62], [hw * 0.94, len * 0.97], [hw * 0.55, len], [-hw * 0.5, len * 0.985], [-hw * 0.74, len * 0.9], [-hw * 0.72, len * 0.55], [-hw * 0.38, len * 0.2]] : shape === "leaf" ? [[-n0, 0], [n0, 0], [hw, len * 0.4], [hw * 0.9, len * 0.85], [0, len], [-hw * 0.9, len * 0.85], [-hw, len * 0.4]] : [[-n0, 0], [n0, 0], [hw * 0.8, len * 0.18], [hw, len * 0.4], [hw, len * 0.9], [hw * 0.8, len], [-hw * 0.8, len], [-hw, len * 0.9], [-hw, len * 0.4], [-hw * 0.8, len * 0.18]];
  const rad = shape === "long" ? [0, 0, w * 0.8, w * 0.4, w * 0.1, w * 0.12, w * 0.12, w * 0.1, w * 0.4, w * 0.8] : shape === "hatchet" ? [0, 0, w * 0.3, w * 0.25, w * 0.2, w * 0.08, w * 0.06, w * 0.08, w * 0.12, w * 0.25, w * 0.3] : [0, 0, w * 0.25, w * 0.25, w * 0.25, w * 0.25, w * 0.25];
  const bow = (y) => curve * Math.pow(Math.max(0, y) / len, 2);
  b.add(
    extrude(roundShape(pts, rad, 4), t, {
      bevel: t * 0.3,
      bevelSegs: 1,
      warp: (v) => {
        v.z *= 1 - 0.45 * Math.min(1, Math.pow(Math.abs(v.x) / hw, 2));
        v.z += bow(v.y);
      }
    }),
    look
  );
  const y0 = -Math.min(0.03, len * 0.05);
  const y1 = len * 0.65;
  const th = len * (o.throat ?? 0.18);
  const sp = o.spine ?? 1;
  const path = [];
  for (let i = 0; i <= 4; i++) {
    const y = y0 + (y1 - y0) * i / 4;
    path.push([0, y, bow(y)]);
  }
  b.add(
    sweep(path, (k) => {
      const y = y0 + (y1 - y0) * k;
      const a = Math.min(1, Math.max(0, y / th));
      const s = a * a * (3 - 2 * a);
      const taper = 1 - 0.5 * Math.max(0, y / y1);
      return [neck * 0.9 * (1 - s) + t * 1.1 * sp * taper * s, neck * 0.9 * (1 - s) + t * 0.85 * sp * taper * s];
    }, { seg: 12, radial: 10, caps: [true, "round"], up: [1, 0, 0] }),
    look
  );
}
const OARS = {
  gondola: { L: 4.2, r: 0.027, blade: 1.1, bw: 0.19, shape: "long" },
  rowing: { L: 2.9, r: 0.021, blade: 0.52, bw: 0.25, shape: "hatchet" },
  canoe: { L: 1.45, r: 0.016, blade: 0.6, bw: 0.2, shape: "leaf" },
  kayak: { L: 2.2, r: 0.016, blade: 0.46, bw: 0.17, shape: "leaf" }
};
function ferroShape() {
  const pts = [[0, 0], [-0.04, 0.2], [-0.06, 0.4], [-0.17, 0.435], [-0.175, 0.458], [-0.06, 0.475], [-0.075, 0.66], [-0.055, 0.84], [0, 0.94], [0.12, 0.99], [0.3, 0.995], [0.43, 0.945], [0.41, 0.885], [0.3, 0.87], [0.2, 0.86], [0.13, 0.82]];
  for (let i = 0; i < 6; i++) {
    const y = 0.74 - i * 0.07;
    pts.push([0.1, y + 0.022], [0.33, y + 8e-3], [0.335, y - 8e-3], [0.1, y - 0.022]);
  }
  pts.push([0.08, 0.3], [0.07, 0.12], [0.06, 0]);
  return pts;
}
function remo(b, shaft, blade, wrap, pommel = shaft) {
  const o = OARS.gondola;
  const sl = o.L - o.blade + 4e-3;
  const rOf = (y) => o.r * (0.86 + 0.18 * Math.sin(Math.PI * Math.min(1, y / sl * 1.1)));
  b.add(sweep([[0, 0.03, 0], [0, sl * 0.5, 0], [0, sl, 0]], (t) => rOf(0.03 + (sl - 0.03) * t), { seg: 12, radial: 12, caps: [true, true] }), shaft);
  b.add(lathe([[0, -0.01], [o.r * 1.1, -7e-3], [o.r * 1.42, 0.016], [o.r * 1.18, 0.048], [o.r * 0.9, 0.075], [0, 0.076]], 14, 50), pommel);
  b.add(sweep([[0, 1.16, 0], [0, 1.44, 0]], (t) => rOf(1.16 + 0.28 * t) * 1.12, { seg: 4, radial: 12, caps: "round" }), wrap);
  paddleBlade(b.at({ p: [0, o.L - o.blade, 0] }), o.blade, o.bw, 0.03, blade, "long", o.r * 0.86, { curve: 0.06, spine: 1.2, throat: 0.22 });
}
const boats = {
  gondola: {
    desc: "Venetian gondola, 10.8 m: asymmetric banana-curved black lacquered hull, tall steel ferro on the bow, decked ends, gondolier stern deck and platform, forcola oarlock with an oar, red velvet love seat with gold trim, thwarts, floorboards and carpet; bow +Z",
    category: "vehicles",
    tags: ["gondola", "boat", "venice", "canal", "ride", "gondolier", "italy"],
    slots: { hull: "lacquer.black", seat: "fabric.velvet", trim: "metal.gold", floor: "wood.mid", iron: "metal.chrome", wood: "wood.light" },
    anchors: ["seat0", "seat1", "standOn", "oarlock", "bow", "stern", "deck"],
    params: { oar: "show the oar resting in the forcola (default true)" },
    budget: "large",
    heroScale: 1,
    build(c) {
      const b = c.b;
      const L = 10.8;
      const hullLook = c.m("hull");
      const H = hull(b, {
        len: L,
        beam: 1.42,
        depth: 0.52,
        // the banana: a strong rocker so the keel sweeps up into both ends, a high stern for the gondolier
        sheerBow: 1.05,
        sheerStern: 1,
        rocker: 1.45,
        fullness: 0.62,
        flat: 0.75,
        asym: 0.15,
        look: hullLook,
        inside: hullLook,
        rim: hullLook,
        t: 0.035,
        res: [64, 16],
        anchors: false
      });
      const fy = H.keel(0.5) + 0.14;
      const floorY = (s) => Math.max(fy, H.keel(s) + 0.12);
      const s0 = 0.16;
      const s1 = 0.84;
      const floor = surface(
        24,
        6,
        (u, v) => {
          const s = s0 + (s1 - s0) * u;
          const side = v < 0.5 ? 1 : -1;
          const y = floorY(s);
          const w = H.halfWidth(s, side, y) * 0.96;
          return [H.centre(s) + side * w * Math.abs(2 * v - 1), y, H.z(s)];
        },
        { flip: true }
      );
      tint(floor, (x) => Math.abs(x * 8 % 1 + 1) % 1 < 0.08 ? 0.7 : 1);
      b.add(floor, c.m("floor"));
      const zs = H.z(0.44);
      const xs = H.centre(0.44);
      b.add(rbox(0.75, 0.012, 1.6, 4e-3), "fabric.velvet", { p: [xs, fy + 6e-3, zs + 0.7] });
      const seat = c.m("seat");
      const trim = c.m("trim");
      b.add(rbox(1, 0.22, 0.55, 0.05), hullLook, { p: [xs, fy + 0.11, zs] });
      b.add(rbox(0.96, 0.1, 0.52, 0.045), seat, { p: [xs, fy + 0.27, zs + 0.01] });
      b.add(rbox(0.98, 0.42, 0.12, 0.05), seat, { p: [xs, fy + 0.48, zs - 0.24], r: [-0.18, 0, 0] });
      b.add(sweep([[xs - 0.5, fy + 0.69, zs - 0.27], [xs, fy + 0.72, zs - 0.28], [xs + 0.5, fy + 0.69, zs - 0.27]], 0.018, { seg: 10, radial: 8, caps: "round" }), trim);
      for (const s of [-1, 1]) {
        b.add(rbox(0.08, 0.3, 0.5, 0.03), hullLook, { p: [xs + s * 0.52, fy + 0.4, zs - 0.02] });
        b.add(sweep([[xs + s * 0.52, fy + 0.56, zs - 0.27], [xs + s * 0.53, fy + 0.58, zs], [xs + s * 0.52, fy + 0.5, zs + 0.22]], 0.02, { seg: 8, radial: 8, caps: "round" }), trim);
      }
      b.mark("seat0", [xs - 0.24, fy + 0.32, zs + 0.02]);
      b.mark("seat1", [xs + 0.24, fy + 0.32, zs + 0.02]);
      for (const k of [0.56, 0.62]) {
        const z = H.z(k);
        const x = H.centre(k);
        b.add(rbox(0.42, 0.2, 0.36, 0.04), hullLook, { p: [x, fy + 0.1, z] });
        b.add(rbox(0.4, 0.07, 0.34, 0.03), seat, { p: [x, fy + 0.23, z] });
      }
      for (const side of [1, -1]) {
        const s = 0.47;
        const x = H.centre(s) + side * (H.halfWidth(s, side) - 0.02);
        const y = H.sheer(s);
        const z = H.z(s);
        b.add(rbox(0.05, 0.036, 0.12, 8e-3), trim, { p: [x, y + 0.016, z - 0.06] });
        const path = [[0, 0.03, -0.11], [0, 0.05, -0.08], [0, 0.12, -0.06], [0, 0.2, -0.04], [0, 0.25, 0.02], [0, 0.23, 0.08]];
        b.add(
          sweep(path.map(([, py, pz]) => [x, y + py, z + pz]), (t) => 0.01 + 0.018 * Math.sin(Math.PI * Math.min(1, t * 1.25)) + (t > 0.85 ? 0.012 * (t - 0.85) / 0.15 : 0), { seg: 20, radial: 8, caps: "round" }),
          trim
        );
      }
      const sb = 0.985;
      const fz = H.z(sb);
      b.add(extrude(roundShape(ferroShape(), 6e-3, 2), 0.014, { bevel: 4e-3, bevelSegs: 1 }), c.m("iron"), {
        p: [H.centre(sb), H.sheer(sb) - 0.16, fz - 0.16],
        r: basis([0, 0, 1], [0, 1, 0], [-1, 0, 0]),
        s: 1.25
      });
      const deck = (sa, sz, look) => {
        for (const flip of [true, false]) b.add(
          surface(
            10,
            6,
            (u, v) => {
              const st = sa + (sz - sa) * u;
              const side = v < 0.5 ? 1 : -1;
              const y = H.sheer(st) - 0.045 - (flip ? 0 : 6e-3);
              const w = Math.max(0, H.halfWidth(st, side, y) - 0.03);
              return [H.centre(st) + side * w * Math.abs(2 * v - 1), y + 0.02 * (1 - Math.abs(2 * v - 1)), H.z(st)];
            },
            { flip }
          ),
          look
        );
      };
      deck(0.86, 0.975, hullLook);
      deck(0.025, 0.07, c.m("floor"));
      for (const st of [0.3, 0.74]) {
        const y = H.sheer(st) - 0.09;
        const xl = H.centre(st) + H.halfWidth(st, 1, y) - 0.03;
        const xr = H.centre(st) - H.halfWidth(st, -1, y) + 0.03;
        b.add(rbox(xl - xr, 0.035, 0.14, 0.012), c.m("floor"), { p: [(xl + xr) / 2, y, H.z(st)] });
      }
      for (const side of [1, -1]) {
        const rail = [];
        for (let i = 0; i <= 12; i++) {
          const st = 0.33 + i / 12 * 0.32;
          rail.push([H.centre(st) + side * (H.halfWidth(st, side) + 6e-3), H.sheer(st) - 0.035, H.z(st)]);
        }
        b.add(sweep(rail, 0.011, { seg: 24, radial: 6, caps: "round" }), trim);
      }
      const ss = 0.015;
      b.add(
        extrude(roundShape([[0, 0], [-0.12, 0.08], [-0.2, 0.2], [-0.12, 0.28], [-0.04, 0.22], [-0.06, 0.12], [0.02, 0.06]], 0.02, 3), 0.014, { bevel: 3e-3 }),
        c.m("iron"),
        { p: [H.centre(ss), H.sheer(ss) - 0.04, H.z(ss) + 0.05], r: basis([0, 0, 1], [0, 1, 0], [-1, 0, 0]) }
      );
      const sp = 0.1;
      const yP = H.sheer(sp) - 0.1;
      const plat = [];
      for (const side of [1, -1]) {
        for (let i = 0; i <= 6; i++) {
          const st = sp + (side > 0 ? -1 : 1) * 0.032 * (1 - 2 * i / 6);
          plat.push([H.centre(st) + side * (H.halfWidth(st, side, yP) - 0.032), H.z(st)]);
        }
      }
      b.add(extrude(roundShape(plat, 6e-3, 1), 0.05, { bevel: 6e-3, bevelSegs: 1 }), c.m("floor"), { p: [0, yP, 0], r: [Math.PI / 2, 0, 0] });
      b.mark("standOn", [H.centre(sp), yP + 0.031, H.z(sp)]);
      const sf = 0.2;
      const fx = H.centre(sf) - (H.halfWidth(sf, -1) - 0.04);
      const fy2 = H.sheer(sf);
      const forc = roundShape(
        [
          [-0.07, 0],
          [0.07, 0],
          [0.05, 0.25],
          [0.11, 0.36],
          [0.09, 0.5],
          [0.02, 0.44],
          [0.03, 0.56],
          [0.1, 0.66],
          [-0.02, 0.7],
          [-0.08, 0.6],
          [-0.03, 0.5],
          [-0.09, 0.4],
          [-0.05, 0.25]
        ],
        0.02,
        3
      );
      b.add(extrude(forc, 0.07, { bevel: 0.01, bevelSegs: 2 }), c.m("wood"), { p: [fx, fy2 - 0.02, H.z(sf)], r: basis([0, 0, 1], [0, 1, 0], [-1, 0, 0]) });
      const lock = [fx, fy2 + 0.45, H.z(sf) + 0.05];
      b.mark("oarlock", lock);
      if (c.param("oar", true)) {
        const oar = b.part("oar", { p: lock, r: [0, -0.35, 0] });
        const shaft = oar.at({ r: [Math.PI / 2 + 0.38, 0, 0] });
        remo(shaft.at({ p: [0, -1.3, 0] }), c.m("wood"), c.m("wood"), "leather");
      }
      b.mark("bow", [H.centre(0.995), H.sheer(0.995), H.z(0.995)]);
      b.mark("stern", [H.centre(5e-3), H.sheer(5e-3), H.z(5e-3)]);
      b.mark("deck", [H.centre(0.5), fy, 0]);
    }
  },
  oar: {
    desc: "Oar / paddle (upright, blade up): 4.2 m gondola remo with a pommel, forcola wrap and long bowed blade, 2.9 m sculling oar with a hatchet blade, sleeve and button, canoe paddle with a T-grip, or a kayak double paddle",
    category: "vehicles",
    tags: ["oar", "paddle", "row", "gondola", "canoe", "kayak", "boat"],
    variants: ["gondola", "rowing", "canoe", "kayak"],
    slots: { shaft: "wood.light", blade: "wood.light", accent: "leather", grip: "wood.dark" },
    anchors: ["grip", "grip2", "tip"],
    tool: { shape: "stick", forward: [0, 1, 0], twoHanded: "grip2" },
    gallery: { rowing: { variant: "rowing" }, canoe: { variant: "canoe" }, kayak: { variant: "kayak" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const o = OARS[v] ?? OARS.gondola;
      const shaftLook = v === "rowing" ? c.m("shaft", "plastic.dark") : v === "kayak" ? c.m("shaft", "metal.dark") : c.m("shaft");
      const bladeLook = v === "rowing" ? c.m("blade", "paint.primary") : v === "kayak" ? c.m("blade", "plastic.primary") : c.m("blade");
      if (v === "kayak") {
        b.add(sweep([[0, o.blade - 4e-3, 0], [0, o.L - o.blade + 4e-3, 0]], o.r, { seg: 2, radial: 12, caps: true }), shaftLook);
        paddleBlade(b.at({ p: [0, o.L - o.blade, 0] }), o.blade, o.bw, 0.012, bladeLook, "leaf", o.r, { throat: 0.34, spine: 1.3, curve: 0.012 });
        paddleBlade(b.at({ p: [0, o.blade, 0], r: [0, Math.PI / 2, Math.PI] }), o.blade, o.bw, 0.012, bladeLook, "leaf", o.r, { throat: 0.34, spine: 1.3, curve: 0.012 });
        for (const y of [o.L * 0.38, o.L * 0.62]) b.add(sweep([[0, y - 0.07, 0], [0, y + 0.07, 0]], (t) => o.r * (1.12 + 0.06 * Math.sin(Math.PI * t)), { seg: 6, radial: 12, caps: "round" }), c.m("accent", "rubber.grip"));
        b.add(sweep([[0, o.L / 2 - 0.035, 0], [0, o.L / 2 + 0.035, 0]], o.r * 1.1, { seg: 2, radial: 12, caps: "round" }), "metal.steel");
        b.mark("grip", [0, o.L * 0.38, 0], gripRot([0, 1, 0], [0, 0, 1]));
        b.mark("grip2", [0, o.L * 0.62, 0], gripRot([0, 1, 0], [0, 0, 1]));
        b.mark("tip", [0, o.L, 0]);
        return;
      }
      if (v === "gondola") {
        remo(b, shaftLook, bladeLook, c.m("accent"), c.m("grip"));
      } else {
        const shaftLen = o.L - o.blade + 4e-3;
        b.add(sweep([[0, 0, 0], [0, shaftLen, 0]], (t) => o.r * (1.05 - 0.15 * t), { seg: 6, radial: 12, caps: v === "canoe" ? [true, true] : ["round", true] }), shaftLook);
        if (v === "canoe") {
          b.add(
            sweep([[-0.064, 0.012, 0], [-0.032, 4e-3, 0], [0, 0, 0], [0.032, 4e-3, 0], [0.064, 0.012, 0]], (t) => {
              const m = 1 - 0.3 * Math.pow(2 * t - 1, 2);
              return [0.016 * m, 0.026 * m];
            }, { seg: 12, radial: 10, caps: "round", up: [0, 1, 0] }),
            c.m("grip")
          );
          b.add(lathe([[o.r * 0.98, -0.06], [o.r * 1.2, -0.05], [o.r * 1.5, -0.01], [o.r * 1.4, 4e-3], [0, 6e-3]], 12, 50), c.m("grip"));
        } else {
          b.add(sweep([[0, 0, 0], [0, 0.26, 0]], (t) => o.r * (1.3 - 0.08 * t), { seg: 3, radial: 12, caps: "round" }), c.m("grip", "rubber.grip"));
          b.add(sweep([[0, 0.7, 0], [0, 0.98, 0]], o.r * 1.3, { seg: 2, radial: 12, caps: "round" }), c.m("accent", "paint.white"));
          b.add(lathe([[o.r * 1.25, 0.86], [o.r * 2.3, 0.865], [o.r * 2.35, 0.9], [o.r * 1.25, 0.905]], 14, 50), "plastic.primary");
          b.add(sweep([[0, shaftLen - 0.32, 0], [0, shaftLen - 0.02, 0]], (t) => o.r * (0.97 - 0.06 * t) * 1.03, { seg: 3, radial: 12, caps: true }), bladeLook);
        }
        paddleBlade(
          b.at({ p: [0, o.L - o.blade, 0] }),
          o.blade,
          o.bw,
          v === "rowing" ? 0.016 : 0.02,
          bladeLook,
          o.shape,
          o.r * 0.9,
          v === "rowing" ? { curve: 0.035, spine: 1.1, throat: 0.22 } : { spine: 1.6, throat: 0.2 }
        );
      }
      const g1 = v === "canoe" ? 0.02 : v === "rowing" ? 0.13 : 0.25;
      const g2 = v === "canoe" ? 0.45 : v === "rowing" ? 0.45 : 1.15;
      b.mark("grip", [0, g1, 0], gripRot([0, 1, 0], [0, 0, 1]));
      b.mark("grip2", [0, g2, 0], gripRot([0, 1, 0], [0, 0, 1]));
      b.mark("blade", [0, o.L - o.blade * 0.45, 0]);
      b.mark("tip", [0, o.L, 0]);
    }
  }
};
export {
  boats
};
