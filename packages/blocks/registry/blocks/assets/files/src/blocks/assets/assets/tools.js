/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Vector3 } from "@iwsdk/core";
import { aim, basis, gripRot } from "../builder.js";
import { crease, lathe, mix, noise3, polyShape, rbox } from "../core.js";
import { cbox, cyl, deform, extrude, grain, helix, roundShape, sphere, surface, sweep, torus } from "../geo.js";
import { colorMat, tint, tokenSpec } from "../look.js";
import { blade } from "../parts/blade.js";
import { handle } from "../parts/handle.js";
const AXES = {
  felling: { haft: 0.9, r: 0.0165, head: 0.165, edge: 0.128, t: 0.044, bend: 0.03 },
  hatchet: { haft: 0.38, r: 0.0145, head: 0.11, edge: 0.088, t: 0.03, bend: 0.012 },
  throwing: { haft: 0.42, r: 0.0135, head: 0.1, edge: 0.092, t: 0.022, bend: 5e-3 }
};
function clipX(pts, at, above) {
  const out = [];
  const inside = (p) => above ? p[0] >= at : p[0] <= at;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    if (inside(p)) out.push(p);
    if (inside(p) !== inside(q)) {
      const k = (at - p[0]) / (q[0] - p[0]);
      out.push([at, p[1] + (q[1] - p[1]) * k]);
    }
  }
  return out;
}
function recolor(obj, part, hex, finish) {
  obj.getObjectByName(part)?.traverse((o) => {
    const m = o;
    if (m.isMesh) m.material = colorMat(hex, finish);
  });
}
const tools = {
  axe: {
    desc: "Axe: hickory haft with a forged head and a polished bit; felling (two-handed), hatchet or throwing axe",
    category: "tools",
    tags: ["axe", "lumberjack", "chop", "throw", "wood", "hatchet"],
    variants: ["felling", "hatchet", "throwing"],
    slots: { haft: "wood.light", head: "metal.steel", grip: "leather", dip: "paint.primary" },
    anchors: ["grip", "edge", "tip"],
    tool: { shape: "stick", forward: [0, 1, 0], twoHanded: "grip2" },
    heroScale: 1,
    gallery: { hatchet: { variant: "hatchet" }, throwing: { variant: "throwing" } },
    build(c) {
      const a = AXES[c.variant] ?? AXES.felling;
      const b = c.b;
      const thrown = c.variant === "throwing";
      const L = a.haft;
      const zc = (y) => {
        const t = Math.min(1, Math.max(0, y / L));
        return a.bend * (0.9 * Math.pow(1 - t, 2.2) - 0.55 * Math.sin(Math.PI * Math.pow(t, 0.8)) * (1 - t) * 1.6) - a.r * 0.45 * Math.exp(-Math.pow(t / 0.05, 2));
      };
      const prof = (t) => {
        const k2 = (1 + 0.3 * Math.exp(-Math.pow(t / 0.055, 2))) * (1 + 0.07 * Math.sin(Math.PI * Math.min(1, t * 1.25))) * (1 - 0.14 * t);
        return [a.r * k2 * 0.74, a.r * k2];
      };
      const path = (t0, t1, n) => Array.from({ length: n + 1 }, (_, i) => {
        const y = L * (t0 + (t1 - t0) * i / n);
        return [0, y, zc(y)];
      });
      b.add(sweep(path(0, 1, 10), prof, { seg: 26, radial: 12, caps: ["round", true], up: [0, 0, 1] }), c.m("haft"));
      const sleeve = (t0, t1, grow, look, pitch) => {
        const turns = pitch ? Math.round((t1 - t0) * L / pitch) : 0;
        const g = sweep(path(t0, t1, 8), (t) => {
          const [x, z] = prof(t0 + (t1 - t0) * t);
          return [x * grow, z * grow];
        }, {
          seg: pitch ? turns * 4 : 10,
          radial: 12,
          caps: true,
          up: [0, 0, 1]
        });
        if (pitch) {
          const groove = (v) => {
            const z0 = zc(v.y);
            const ph = Math.atan2(v.z - z0, v.x) / (Math.PI * 2) + (v.y - t0 * L) / pitch;
            return Math.pow(Math.abs(Math.cos(Math.PI * ph)), 6);
          };
          tint(g, (x, y, z) => 1 - 0.45 * groove(new Vector3(x, y, z)));
          deform(g, (v) => {
            const s = 1 - 0.09 * groove(v);
            const z0 = zc(v.y);
            v.x *= s;
            v.z = z0 + (v.z - z0) * s;
          });
        }
        b.add(g, look);
      };
      if (c.variant === "felling") sleeve(0, 0.075, 1.05, c.m("dip"), 0);
      else if (thrown) {
        sleeve(0.05, 0.45, 1.13, c.m("grip"), a.r * 0.78);
        for (const t of [0.05, 0.45]) {
          const [x, z] = prof(t);
          b.add(sweep(path(t - 0.012, t + 0.012, 2), () => [x * 1.2, z * 1.2], { seg: 2, radial: 16, caps: true, up: [0, 0, 1] }), c.m("grip"));
        }
      } else sleeve(0, 0.36, 1.1, c.m("grip"), a.r * 0.9);
      b.mark("grip", [0, L * (thrown ? 0.3 : 0.12), zc(L * (thrown ? 0.3 : 0.12))], gripRot([0, 1, 0], [0, 0, 1]));
      if (c.variant === "felling") b.mark("grip2", [0, L * 0.62, zc(L * 0.62)], gripRot([0, 1, 0], [0, 0, 1]));
      const k = a.edge / 0.1;
      const eye = 0.026 * k;
      const eyeY = L - eye + 3e-3;
      const head = c.m("head");
      const hb = b.at({ p: [0, eyeY, 0], r: basis([0, 1, 0], [0, 0, 1], [1, 0, 0]) });
      const dark = 0.38;
      if (!thrown) {
        blade(hb, { shape: c.variant === "hatchet" ? "hatchet" : "axe", len: a.head, w: a.edge, t: a.t, look: head, body: 1 - dark });
      } else {
        const e = eye;
        const outline = roundShape(
          [
            [-0.03, -e],
            [-0.03, e],
            [0.02, e + 2e-3],
            [0.085, e + 3e-3],
            [0.112, e + 0.014],
            [0.12, e - 0.012],
            [0.122, -0.032],
            [0.112, -0.068],
            [0.094, -0.062],
            [0.058, -0.03],
            [0.028, -e + 1e-3],
            [0, -e - 2e-3]
          ],
          [4e-3, 4e-3, 0.01, 0.01, 2e-3, 0.03, 0.03, 2e-3, 0.012, 0.02, 0.01, 4e-3],
          3
        ).getPoints(4).map((v) => [v.x, v.y]);
        const thick = (x) => x < 0.014 ? 1 : Math.max(0.08, 1 - Math.pow((x - 0.014) / 0.108, 0.85));
        const piece = (poly, shade) => {
          const g = extrude(polyShape(poly), a.t, { bevel: 15e-4, bevelSegs: 1, curveSegs: 6, deg: 30, warp: (v) => {
            v.z *= thick(v.x);
          } });
          tint(g, () => shade);
          b.add(g.rotateY(-Math.PI / 2), head, { p: [0, eyeY, 0] });
        };
        piece(clipX(outline, 0.098, true), 1);
        piece(clipX(outline, 0.098, false), dark);
        hb.mark("edge", [0, 0.122, 0], aim([0, 1, 0]));
        hb.mark("tip", [e + 0.014, 0.112, 0]);
      }
      if (!thrown) {
        const back = -0.034 * k;
        const pl = c.variant === "felling" ? 0.03 : 0.022;
        const poll = extrude(roundShape([[back - pl, -eye * 1.04], [-0.012 * k, -eye * 1.04], [-0.012 * k, eye * 1.04], [back - pl, eye * 1.04]], [4e-3 * k, 0, 0, 4e-3 * k], 3), a.t * 1.04, { bevel: 2e-3, bevelSegs: 1 });
        tint(poll, () => dark * 1.1);
        b.add(poll.rotateY(-Math.PI / 2), head, { p: [0, eyeY, 0] });
      }
      b.add(rbox(a.t * 0.42, 4e-3, a.r * 1.5, 15e-4), head, { p: [0, eyeY + eye + 5e-4, 0] });
    }
  },
  drill: {
    desc: "Cordless drill / impact driver, 0.24 m: pistol grip with rubber overmold, trigger, battery pack with charge LEDs, clutch ring, keyless chuck and bit",
    category: "tools",
    tags: ["drill", "power tool", "screwdriver", "impact", "repair", "assembly", "driver"],
    variants: ["drill", "impact"],
    slots: { body: "paint.primary", trim: "plastic.dark", grip: "rubber.grip", metal: "metal.chrome" },
    anchors: ["grip", "tip", "aim", "trigger", "chuck"],
    tool: { shape: "nozzle", forward: [0, 0, 1] },
    heroScale: 1.2,
    states: {
      trigger: {
        desc: 'trigger pull 0..1 (spin the chuck yourself: getAnchor(drill, "chuck").rotation.z += speed * dt)',
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          var _a;
          const t = obj.getObjectByName("trigger");
          if (t) t.position.z = ((_a = t.userData).z0 ?? (_a.z0 = t.position.z)) - 7e-3 * Number(v);
        }
      },
      light: {
        desc: "LED work light on",
        default: false,
        apply: (obj, v) => {
          const l = obj.getObjectByName("led");
          if (l) l.visible = !!v;
        }
      }
    },
    gallery: { impact: { variant: "impact", state: { light: true, trigger: 1 } }, brightRetail: { theme: "brightRetail" } },
    build(c) {
      const b = c.b;
      const body = c.m("body");
      const trim = c.m("trim");
      const impact = c.variant === "impact";
      b.add(rbox(0.074, 0.06, 0.112, 0.012), trim, { p: [0, 0.03, -0.012] });
      b.add(rbox(0.074, 0.017, 0.112, 6e-3), body, { p: [0, 0.0645, -0.012] });
      b.add(rbox(0.03, 0.012, 6e-3, 28e-4), body, { p: [0, 0.048, 0.0445] });
      for (let i = 0; i < 3; i++) b.add(sphere(28e-4, 6, 4), "glow.ok", { p: [-0.012 + i * 0.012, 0.03, 0.044] });
      const gr = 0.0235;
      handle(b.at({ p: [0, 0.172, 4e-3] }), { type: "pistol", len: 0.106, r: gr, rake: 0.24, look: body, accent: c.m("grip"), at: 0.42 });
      const hy = 0.178;
      const z0 = impact ? 0.028 : 0.062;
      b.add(
        sweep(
          [
            [0, hy, -0.068],
            [0, hy, -0.02],
            [0, hy + 2e-3, impact ? 0 : 0.03],
            [0, hy, z0]
          ],
          (t) => {
            const r = 0.034 - 6e-3 * t + 4e-3 * Math.sin(Math.PI * t);
            return [r * 0.92, r];
          },
          { seg: 12, radial: 12, caps: [false, true], up: [1, 0, 0] }
        ),
        body
      );
      b.add(lathe([[0, -0.014], [0.026, -0.014], [0.034, -6e-3], [0.0345, 6e-3], [0.031, 0.012], [0, 0.012]], 16, 40).rotateX(-Math.PI / 2), trim, { p: [0, hy, -0.074], s: [0.94, 1, 1] });
      for (let i = 0; i < 3; i++) {
        for (const s of [-1, 1]) b.add(cbox(4e-3, 6e-3, 0.022, 15e-4), "ink", { p: [s * 0.0302, hy + 0.01 - i * 9e-3, -0.05] });
      }
      b.add(rbox(0.012, 4e-3, impact ? 0.06 : 0.09, 18e-4), trim, { p: [0, hy + 0.0335, impact ? -0.03 : -0.02] });
      b.add(rbox(0.05, 8e-3, 0.012, 3e-3), trim, { p: [0, hy - 0.03, 2e-3] });
      const gz = 4e-3 + gr * 1.25 * 0.92;
      const trig = b.part("trigger", { p: [0, hy - 0.046, gz] });
      const tshape = roundShape([[-6e-3, 0.012], [6e-3, 0.012], [9e-3, -4e-3], [4e-3, -0.016], [-6e-3, -0.012]], [2e-3, 3e-3, 6e-3, 4e-3, 3e-3], 4);
      trig.add(extrude(tshape, 0.012, { bevel: 2e-3, bevelSegs: 1 }).rotateY(-Math.PI / 2), trim);
      b.add(cyl(6e-3, 3e-3, 10).rotateX(Math.PI / 2), "metal.chrome", { p: [0, 0.064, 0.0315] });
      b.part("led", { p: [0, 0.064, 0.0345] }).add(sphere(45e-4, 10, 6).scale(1, 1, 0.5), "glow.warm");
      if (!impact) {
        const ring = lathe([[0, 0], [0.029, 0], [0.032, 2e-3], [0.032, 0.016], [0.029, 0.018], [0, 0.018]], 16, 30);
        tint(ring, (x, _y, z) => Math.cos(Math.atan2(z, x) * 8) > 0 ? 0.75 : 1);
        b.add(ring.rotateX(Math.PI / 2), trim, { p: [0, hy, z0] });
        b.add(rbox(6e-3, 4e-3, 4e-3, 15e-4), "paint.white", { p: [0, hy + 0.033, z0 + 9e-3] });
      } else {
        b.add(lathe([[0, 0], [0.031, 0], [0.03, 8e-3], [0.024, 0.02], [0.017, 0.026], [0, 0.026]], 18, 40).rotateX(Math.PI / 2), trim, { p: [0, hy, z0 - 2e-3] });
      }
      const chuck = b.part("chuck", { p: [0, hy, z0 + (impact ? 0.024 : 0.018)] });
      if (impact) {
        const collar = lathe([[0, 0], [0.0135, 0], [0.0142, 4e-3], [0.0142, 0.016], [0.0122, 0.021], [6e-3, 0.022], [0, 0.022]], 16, 40);
        tint(collar, (x, y, z) => y > 3e-3 && y < 0.017 && Math.sin(Math.atan2(z, x) * 12) > 0.2 ? 0.7 : 1);
        chuck.add(collar.rotateX(Math.PI / 2), c.m("metal"));
      } else {
        const sleeve = lathe([[0, 0], [0.024, 0], [0.025, 8e-3], [0.022, 0.034], [0.016, 0.04], [0, 0.04]], 20, 30);
        tint(sleeve, (x, _y, z) => Math.sin(Math.atan2(z, x) * 18) > 0 ? 0.8 : 1);
        chuck.add(sleeve.rotateX(Math.PI / 2), trim);
        chuck.add(lathe([[0, 0.038], [0.016, 0.038], [0.012, 0.052], [6e-3, 0.056], [0, 0.056]], 16, 40).rotateX(Math.PI / 2), c.m("metal"));
      }
      const bz = impact ? 0.021 : 0.055;
      const len = impact ? 0.028 : 0.08;
      if (impact) {
        chuck.add(cyl(37e-4, len, 6).rotateX(Math.PI / 2), "metal.steel", { p: [0, 0, bz - 4e-3] });
        chuck.add(lathe([[0, 0], [32e-4, 0], [28e-4, 4e-3], [1e-3, 8e-3], [0, 85e-4]], 8, 40).rotateX(Math.PI / 2), "metal.steel", { p: [0, 0, bz + len - 4e-3] });
      } else {
        chuck.add(cyl(32e-4, len * 0.85, 10).rotateX(Math.PI / 2), "metal.steel", { p: [0, 0, bz] });
        const flute = helix(33e-4, len * 0.75, 4, 20).map(([x, y, z]) => [x, z, bz + 4e-3 + y]);
        chuck.add(sweep(flute, 11e-4, { seg: 20, radial: 3 }), "metal.dark");
        chuck.add(lathe([[0, 0], [34e-4, 0], [0, 7e-3]], 10, 30).rotateX(Math.PI / 2), "metal.steel", { p: [0, 0, bz + len * 0.85] });
      }
      const tipZ = impact ? z0 + 0.024 + bz + len + 45e-4 : z0 + 0.018 + bz + len * 0.85 + 7e-3;
      b.mark("tip", [0, hy, tipZ]);
      b.mark("aim", [0, hy, tipZ]);
    }
  },
  crosscutSaw: {
    desc: "Saw: two-man crosscut saw (1.5 m, lance teeth, handles at both ends) or a hand saw with a closed wooden grip; blade along X, teeth down",
    category: "tools",
    tags: ["saw", "lumberjack", "crosscut", "wood", "cut", "tree", "carpentry"],
    variants: ["twoMan", "handSaw"],
    slots: { blade: "metal.steel", handle: "wood.mid", fittings: "metal.brass" },
    anchors: ["grip", "edge", "tip"],
    tool: { shape: "stick", forward: [1, 0, 0], twoHanded: "grip2" },
    gallery: { handSaw: { variant: "handSaw" } },
    build(c) {
      const b = c.b;
      const steel = c.m("blade");
      const fit = c.m("fittings");
      if (c.variant === "handSaw") {
        const L2 = 0.5;
        const W = 0.11;
        const th = Math.min(6e-3, L2 / Math.round(L2 / 8e-3) * 0.7);
        blade(b.at({ p: [0, th, 0], r: basis([0, -1, 0], [1, 0, 0], [0, 0, 1]) }), { shape: "saw", len: L2, w: W, t: 11e-4, look: steel, body: 0.12 });
        const shp = roundShape(
          [
            [0.062, th + 4e-3],
            [0.066, W * 0.98],
            [0.03, W * 1.24],
            [-0.03, W * 1.3],
            [-0.072, W * 1.16],
            [-0.128, W * 0.42],
            [-0.152, th + 4e-3]
          ],
          [6e-3, 0.014, 0.02, 0.03, 0.026, 0.03, 0.012],
          5
        );
        shp.holes.push(
          roundShape(
            [
              [0.022, W * 0.3],
              [0.024, W * 0.92],
              [-0.018, W * 1.06],
              [-0.06, W * 0.92],
              [-0.1, W * 0.3]
            ],
            [0.014, 0.018, 0.02, 0.02, 0.014],
            5
          )
        );
        const hg = extrude(shp, 0.02, { bevel: 45e-4, bevelSegs: 2, curveSegs: 8 });
        grain(hg, { axis: "x", scale: 60, strength: 0.14, seed: 7 });
        b.add(hg, c.m("handle"));
        for (const [x, y, r] of [[0.044, W * 0.86, 85e-4], [0.042, W * 0.2, 6e-3], [-0.065, W * 1.08, 6e-3]]) {
          for (const s of [-1, 1]) {
            b.add(lathe([[0, 0], [r, 0], [r, 8e-4], [r * 0.82, 16e-4], [0, 18e-4]], 14, 40).rotateX(s * Math.PI / 2), fit, { p: [x, y, s * 0.0143] });
            b.add(tint(rbox(r * 1.5, 9e-4, 8e-4, 3e-4), () => 0.3), fit, { p: [x, y, s * 0.0158], r: [0, 0, 0.6] });
            if (r > 7e-3) b.add(tint(torus(r * 0.55, 6e-4, 4, 14), () => 0.45), fit, { p: [x, y, s * 0.0157] });
          }
        }
        b.mark("grip", [-0.034, W * 0.62, 0], gripRot([0.45, 1, 0], [1, 0, 0]));
        return;
      }
      const L = 1.4;
      const top = 0.185;
      const t = 24e-4;
      const u2 = (x) => 1 - Math.pow(2 * x / L, 2);
      const yBack = (x) => top - 8e-3 * u2(x);
      const yBase = (x) => top - 0.075 - 0.085 * u2(x);
      const n = 28;
      const body = [];
      for (let i = 0; i <= n; i++) {
        const x = -L / 2 + L * i / n;
        body.push([x, yBack(x)]);
      }
      for (let i = n; i >= 0; i--) {
        const x = -L / 2 + L * i / n;
        body.push([x, yBase(x)]);
      }
      const rad = body.map((_, i) => i === 0 || i === n || i === n + 1 || i === 2 * n + 1 ? 0.012 : 0);
      const bg = extrude(roundShape(body, rad, 3), t, { bevel: 5e-4, bevelSegs: 1, curveSegs: 4 });
      tint(bg, () => 0.84);
      b.add(bg, steel);
      const m = 0.035;
      const groups = 22;
      const gp = (L - 2 * m) / groups;
      const teeth = [];
      const tp = (x, d) => teeth.push([x, yBase(x) - d]);
      for (let g = 0; g < groups; g++) {
        const x0 = -L / 2 + m + g * gp;
        const cw = gp * 0.15;
        for (let k = 0; k < 4; k++) {
          const xs = x0 + k * cw;
          tp(xs, 1e-3);
          tp(xs + cw * 0.5, 0.022);
        }
        tp(x0 + 0.6 * gp, 1e-3);
        tp(x0 + 0.66 * gp, 0);
        tp(x0 + 0.7 * gp, 0.017);
        tp(x0 + 0.75 * gp, 0.012);
        tp(x0 + 0.8 * gp, 0.017);
        tp(x0 + 0.84 * gp, 0);
      }
      tp(L / 2 - m, 1e-3);
      for (let i = n; i >= 0; i--) {
        const x = -L / 2 + m + (L - 2 * m) * i / n;
        teeth.push([x, yBase(x) + 4e-3]);
      }
      const tg = extrude(polyShape(teeth), t * 0.82, { bevel: 3e-4, bevelSegs: 1, curveSegs: 2 });
      b.add(tg, steel);
      b.mark("edge", [0, yBase(0) - 0.012, 0], aim([0, -1, 0], [1, 0, 0]));
      b.mark("tip", [L / 2 - m, yBase(L / 2 - m) - 0.02, 0]);
      for (const s of [-1, 1]) {
        const x = s * (L / 2 - 0.03);
        const yb = yBack(x);
        const plate = extrude(roundShape([[-0.026, -0.06], [0.026, -0.06], [0.02, 0.012], [-0.02, 0.012]], [6e-3, 6e-3, 8e-3, 8e-3], 3), 3e-3, { bevel: 8e-4, bevelSegs: 1 });
        for (const z of [-1, 1]) {
          b.add(plate.clone(), fit, { p: [x, yb, z * (t / 2 + 16e-4)] });
          for (const [dx, dy] of [[-0.012, -0.042], [0.012, -0.042], [0, -0.014]]) {
            b.add(lathe([[0, 0], [45e-4, 0], [42e-4, 12e-4], [24e-4, 24e-4], [0, 26e-4]], 10, 40).rotateX(z * Math.PI / 2), "metal.steel", { p: [x + dx, yb + dy, z * (t / 2 + 28e-4)] });
          }
        }
        b.add(lathe([[0, 0], [0.012, 0], [0.013, 8e-3], [0.011, 0.032], [95e-4, 0.036], [0, 0.036]], 14, 40), fit, { p: [x, yb + 4e-3, 0] });
        b.add(cyl(4e-3, 0.012, 8), "metal.steel", { p: [x, top + 0.3, 0] });
        b.add(rbox(0.026, 8e-3, 3e-3, 15e-4), "metal.steel", { p: [x, top + 0.304, 0] });
        handle(b.at({ p: [x, yb + 0.03, 0] }), {
          type: "straight",
          len: 0.27,
          r: 0.018,
          oval: 0.9,
          knob: true,
          look: c.m("handle"),
          accent: fit,
          ferrule: false,
          anchor: s < 0 ? "grip" : "grip2",
          forward: [-s, 0, 0],
          at: 0.55
        });
      }
    }
  },
  swab: {
    desc: "Conservation swab: 16 cm wooden stick with a cotton wad; dirty state shades the cotton with grime",
    category: "tools",
    tags: ["swab", "cotton", "clean", "restoration", "museum", "lab", "bud"],
    slots: { stick: "wood.raw", cotton: "cotton", band: "paint.secondary" },
    anchors: ["grip", "tip"],
    tool: { shape: "stick", forward: [0, 1, 0] },
    heroScale: 1.5,
    states: {
      dirty: {
        desc: "grime on the cotton 0..1",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const base = obj.getObjectByName("cotton")?.userData.base ?? 16513782;
          const d = Number(v);
          recolor(obj, "cotton", mix(base, 9073752, d * 0.3).getHex(), "cloth");
          recolor(obj, "grime", mix(base, 3877404, 0.3 + 0.65 * d).getHex(), "cloth");
          const g = obj.getObjectByName("grime");
          if (g) g.visible = d > 0.02;
        }
      }
    },
    gallery: { dirty: { state: { dirty: 0.7 } } },
    build(c) {
      const b = c.b;
      const L = 0.16;
      const stick = sweep([[0, 0, 0], [0, L, 0]], (t) => 19e-4 * (1 - 0.15 * t), { seg: 2, radial: 8, caps: ["round", false] });
      grain(stick, { axis: "y", scale: 400, strength: 0.12, seed: c.seed });
      b.add(stick, c.m("stick"));
      b.add(lathe([[205e-5, 0], [24e-4, 6e-4], [24e-4, 0.0114], [205e-5, 0.012]], 12, 50), c.m("band"), { p: [0, 6e-3, 0] });
      const prof = [[0, -62e-4], [21e-4, -6e-3], [33e-4, -35e-4], [52e-4, 15e-4], [64e-4, 7e-3], [68e-4, 0.0115], [63e-4, 0.0165], [49e-4, 0.0202], [26e-4, 0.0224], [0, 0.0231]];
      const rAt = (y) => {
        for (let i = 1; i < prof.length; i++) if (y <= prof[i][1]) return prof[i - 1][0] + (prof[i][0] - prof[i - 1][0]) * (y - prof[i - 1][1]) / (prof[i][1] - prof[i - 1][1]);
        return 0;
      };
      const seed = c.seed;
      const bump = (x, y, z) => {
        const a = Math.atan2(z, x);
        return 1 + 0.07 * (noise3(Math.cos(a) * 1.8 + 4, y * 260, Math.sin(a) * 1.8, seed) - 0.5) + 0.03 * (noise3(Math.cos(a) * 5, y * 700, Math.sin(a) * 5, seed + 3) - 0.5);
      };
      const lump = (v) => {
        const k = bump(v.x, v.y, v.z);
        v.x *= k;
        v.z *= k;
      };
      const cot = b.part("cotton", { p: [0, L - 4e-3, 0] });
      cot.p.g.userData.base = tokenSpec("cotton").c;
      const wad = crease(deform(lathe(prof, 20, 0), lump, true), 75);
      tint(wad, (x, y, z) => 0.92 + 0.08 * Math.sin(Math.atan2(z, x) * 3 + y * 1400));
      cot.add(wad, c.m("cotton"));
      const grime = b.part("grime", { p: [0, L - 4e-3, 0] });
      const apex = 0.0231;
      const shell = surface(
        28,
        7,
        (u, v) => {
          const a = u * Math.PI * 2;
          const edge = 0.0135 - 0.0105 * Math.max(0, Math.cos(a - 0.6)) + 22e-4 * (noise3(Math.cos(a) * 2.5, 1, Math.sin(a) * 2.5, seed + 9) - 0.5) * 2;
          const y = edge + (apex - edge) * Math.pow(v, 0.8);
          const r = rAt(y) * 1.035 + 12e-5;
          return [Math.cos(a) * r, y, Math.sin(a) * r];
        },
        { closedU: true, flip: true }
      );
      deform(shell, lump);
      tint(shell, (x, y, z) => 0.7 + 0.3 * noise3(x * 1500, y * 900, z * 1500, seed + 4) + 0.15 * Math.max(0, (y - 0.015) / 8e-3));
      grime.add(shell, c.m("cotton"));
      grime.p.g.visible = false;
      b.mark("grip", [0, 0.045, 0], gripRot([0, 1, 0], [0, 0, 1]));
      b.mark("tip", [0, L + 0.019, 0]);
    }
  },
  puttyKnife: {
    desc: "Putty knife / scraper, 0.2 m: flexible steel blade with a polished edge, ferrule, wooden or plastic handle with brass rivets",
    category: "tools",
    tags: ["putty", "filler", "spackle", "scraper", "restoration", "repair", "plaster"],
    variants: ["putty", "scraper"],
    slots: { blade: "metal.steel", handle: "wood.mid", ferrule: "metal.brass", putty: "paper.white" },
    anchors: ["grip", "edge", "tip"],
    tool: { shape: "stick", forward: [0, 1, 0] },
    heroScale: 1.3,
    states: {
      loaded: {
        desc: "a blob of putty on the blade",
        default: false,
        apply: (obj, v) => {
          const p = obj.getObjectByName("putty");
          if (p) p.visible = !!v;
        }
      }
    },
    gallery: { scraper: { variant: "scraper", state: { loaded: true } } },
    build(c) {
      const b = c.b;
      const scraper = c.variant === "scraper";
      const hl = 0.105;
      handle(b.at({ r: [0, Math.PI / 2, 0] }), {
        type: "straight",
        forward: [-1, 0, 0],
        len: hl,
        r: 0.0135,
        oval: 0.58,
        look: scraper ? c.m("handle", "plastic.primary") : c.m("handle"),
        knob: true,
        at: 0.45
      });
      b.add(lathe([[0, 0], [0.0125, 0], [0.0128, 0.012], [95e-4, 0.022], [0, 0.023]], 16, 40), c.m("ferrule"), { p: [0, hl - 4e-3, 0], s: [1, 1, 0.6] });
      for (const y of [0.035, 0.07]) {
        const t = y / hl;
        const zh = 0.0135 * 0.58 * (1 + 0.06 * Math.sin(Math.PI * Math.min(1, t * 1.2))) * (1 - 0.12 * t);
        for (const s of [-1, 1]) {
          b.add(lathe([[0, 0], [33e-4, 0], [3e-3, 5e-4], [18e-4, 9e-4], [0, 1e-3]], 12, 60).rotateX(s * Math.PI / 2), c.m("ferrule"), { p: [0, y, s * (zh - 4e-4)] });
        }
      }
      const L = scraper ? 0.07 : 0.085;
      const by = hl + 0.014;
      blade(b.at({ p: [0, by, 0] }), { shape: scraper ? "scraper" : "putty", len: L, w: scraper ? 0.085 : 0.052, t: scraper ? 24e-4 : 16e-4, look: c.m("blade"), body: 0.1 });
      const putty = b.part("putty", { p: [0, by + L * 0.7, 4e-4] });
      const dome = lathe([[0, 0], [1, 0], [0.97, 0.3], [0.8, 0.62], [0.45, 0.9], [0, 1]], 18, 70).scale(0.017, 58e-4, 0.0105);
      deform(dome, (v) => {
        const n = noise3(v.x * 260, v.z * 260, v.y * 200, 5);
        v.y *= 0.75 + 0.5 * n;
      }, true);
      putty.add(crease(dome.rotateX(Math.PI / 2), 70), c.m("putty"));
    }
  },
  glueBottle: {
    desc: "Glue bottle, 0.15 m: white school glue with an orange twist cap or yellow wood glue; label band; open state shows a drop",
    category: "tools",
    tags: ["glue", "adhesive", "craft", "school", "restoration", "repair", "pva"],
    variants: ["school", "wood"],
    slots: { body: "plastic.white", cap: "plastic.accent", label: "paint.secondary", glue: "liquid.glue" },
    anchors: ["grip", "tip", "spout"],
    tool: { shape: "stick", forward: [0, 1, 0] },
    heroScale: 1.3,
    states: {
      open: {
        desc: "nozzle twisted open with a drop at the tip",
        default: false,
        apply: (obj, v) => {
          var _a;
          const n = obj.getObjectByName("nozzle");
          if (n) n.position.y = ((_a = n.userData).y0 ?? (_a.y0 = n.position.y)) + (v ? 6e-3 : 0);
          const d = obj.getObjectByName("drop");
          if (d) d.visible = !!v;
        }
      }
    },
    gallery: { wood: { variant: "wood", state: { open: true } } },
    build(c) {
      const b = c.b;
      const wood = c.variant === "wood";
      const R = 0.024;
      const H = 0.112;
      const bodyLook = wood ? c.m("body", "paint.accent") : c.m("body");
      const seg = 36;
      const ring = (pts, look) => b.add(lathe(pts, seg, 50).scale(1, 1, 0.82), look);
      const labelLook = wood ? c.m("label", "paint.primary") : c.m("label");
      ring([[0, 0], [R * 0.9, 0], [R * 0.975, R * 0.05], [R, R * 0.16], [R, H * 0.2]], bodyLook);
      ring([[R, H * 0.2], [R, H * 0.36]], labelLook);
      ring([[R, H * 0.36], [R, H * 0.46]], "paint.white");
      ring([[R, H * 0.46], [R, H * 0.62]], labelLook);
      ring([[R, H * 0.62], [R, H * 0.72], [R * 0.985, H * 0.8], [R * 0.935, H * 0.87], [R * 0.82, H * 0.93], [R * 0.63, H * 0.975], [R * 0.48, H], [0, H]], bodyLook);
      const capLook = wood ? c.m("cap", "plastic.dark") : c.m("cap", "food.orange");
      const rc = 0.0125;
      const collar = lathe([[0, 0], [rc, 0], [rc + 6e-4, 18e-4], [rc + 6e-4, 0.0128], [rc - 8e-4, 0.0152], [92e-4, 0.0158], [0, 0.0158]], 48, 50);
      tint(collar, (x, y, z) => y > 2e-3 && y < 0.0125 && Math.cos(Math.atan2(z, x) * 24) > 0.3 ? 0.72 : 1);
      b.add(collar, capLook, { p: [0, H - 4e-3, 0] });
      const nz = b.part("nozzle", { p: [0, H + 0.0118, 0] });
      nz.add(lathe([[0, -4e-3], [88e-4, -4e-3], [9e-3, 15e-4], [79e-4, 38e-4], [62e-4, 56e-4], [44e-4, 0.015], [29e-4, 0.0235], [19e-4, 0.0268], [8e-4, 0.0281], [0, 0.0283]], 24, 50), capLook);
      nz.add(tint(torus(61e-4, 7e-4, 6, 24), () => 0.8), capLook, { p: [0, 58e-4, 0], r: [Math.PI / 2, 0, 0] });
      nz.mark("tip", [0, 0.0283, 0]);
      nz.mark("aim", [0, 0.0283, 0], [-Math.PI / 2, 0, 0]);
      nz.mark("spout", [0, 0.0283, 0], [-Math.PI / 2, 0, 0]);
      const drop = nz.part("drop", { p: [0, 0.0262, 0] });
      drop.add(lathe([[0, -12e-4], [24e-4, -12e-4], [3e-3, 6e-4], [27e-4, 26e-4], [15e-4, 42e-4], [0, 46e-4]], 14, 60), c.m("glue"));
      b.mark("grip", [0, H * 0.45, 0], gripRot([0, 1, 0], [0, 0, 1]));
    }
  }
};
export {
  tools
};
