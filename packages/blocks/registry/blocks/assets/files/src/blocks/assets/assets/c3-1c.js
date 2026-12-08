/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { aim, gripRot } from "../builder.js";
import { lathe, merge, mix, rbox, rod, starShape } from "../core.js";
import { blob, cbox, cyl, ellipsoid, extrude, helix, roundShape, sphere, surface, sweep, torus } from "../geo.js";
import { colorMat, M, tint } from "../look.js";
import { button, lamp, screenFace } from "../parts/controls.js";
import { handle } from "../parts/handle.js";
import { spout } from "../parts/nozzle.js";
import { liquid, setLiquidLevel, vessel } from "../parts/vessel.js";
const PI = Math.PI;
const TAU = PI * 2;
const GRIP = gripRot([0, 1, 0], [0, 0, 1]);
function zcyl(r, h, seg = 16, rTop = r) {
  return cyl(r, h, seg, rTop).translate(0, -h / 2, 0).rotateX(PI / 2);
}
function xcyl(r, h, seg = 16) {
  return cyl(r, h, seg).translate(0, -h / 2, 0).rotateZ(PI / 2);
}
function zlathe(pts, seg = 18, deg = 40) {
  return lathe(pts, seg, deg).rotateX(PI / 2);
}
function setPartMat(obj, part, look, finish) {
  obj.getObjectByName(part)?.traverse((o) => {
    const m = o;
    if (m.isMesh) m.material = M(look, finish);
  });
}
function show(obj, part, on) {
  const p = obj.getObjectByName(part);
  if (p) p.visible = on;
}
function keyBladeShape(L, w, cuts) {
  const pts = [
    [0, 0],
    [w, 0]
  ];
  const n = cuts.length;
  for (let i = 0; i < n; i++) {
    const y0 = L * 0.82 * (i + 0.5) / n + L * 0.04;
    pts.push([w * (1 - cuts[i]), y0 - L * 0.035], [w * (1 - cuts[i]), y0 + L * 5e-3]);
    pts.push([w, y0 + L * 0.04]);
  }
  pts.push([w * 0.55, L], [0, L * 0.92]);
  return pts;
}
function starSparkle(r) {
  return merge([sphere(r, 4, 2).scale(1, 1, 0.35), sphere(r, 4, 2).scale(0.35, 1, 1), sphere(r * 0.75, 4, 2).scale(1, 0.35, 1)], false);
}
const SABER = { blue: 675327, green: 51256, red: 16711696, purple: 6952191 };
const SABER_GLOW = { blue: 1.5, green: 1, red: 0.8, purple: 1.3 };
const SABER_CORE = { blue: 0.6, green: 0.55, red: 0.35, purple: 0.5 };
function saberBlade(obj, s) {
  const p = obj.getObjectByName("saberBlade");
  if (!p) return;
  if (s.on !== void 0) p.userData.on = s.on;
  if (s.ext !== void 0) p.userData.ext = s.ext;
  const on = p.userData.on !== false;
  const ext = Math.max(1e-3, Math.min(1, Number(p.userData.ext ?? 1)));
  p.visible = on;
  if (!on) {
    p.scale.setScalar(1e-4);
    return;
  }
  p.scale.setScalar(1);
  const shaft = obj.getObjectByName("saberShaft");
  const tip = obj.getObjectByName("saberTip");
  const L = Number(p.userData.len ?? 0.9);
  if (shaft) shaft.scale.set(1, ext, 1);
  if (tip) tip.position.y = L * ext;
  const flare = obj.getObjectByName("saberFlare");
  if (flare) flare.visible = ext < 0.999;
}
const BLASTER_SKIN = {
  laser: { body: "plastic.white", trim: "plastic.dark", accent: "paint.primary", glow: "glow.interact", r: 0.01 },
  toy: { body: "plastic.accent", trim: "plastic.secondary", accent: "food.orange", glow: "glow.ok", r: 0.018 },
  gold: { body: 16766556, trim: "plastic.dark", accent: "metal.chrome", glow: "glow.hot", r: 0.01 },
  zapper: { body: "metal.chrome", trim: "paint.primary", accent: "paint.accent", glow: "glow.ok", r: 0.01 }
};
const lib31c = {
  // ---------------------------------------------------------------- straight razor
  straightRazor: {
    desc: "Straight razor, 0.24 m open: 78 mm hollow-ground blade (4 mm honed spine, darker concave grind, polished edge band, slight smile, round toe) on a shank with a jimped thumb rest and tang tail, open about 172 deg on a brass pivot pin between two horn scales; open state folds the blade into the gap (the tang tail then pokes out above the scales)",
    category: "tools",
    tags: ["razor", "barber", "shave", "straight razor", "cut-throat", "blade"],
    slots: { blade: "metal.steel", scales: "wood.dark", pin: "metal.brass" },
    anchors: ["grip", "edge", "tip", "pivot"],
    tool: { shape: "stick", forward: [0, 1, 0] },
    heroScale: 1.5,
    states: {
      open: {
        desc: "blade open 0..1 (0 = folded into the scales, 1 = open at about 172 deg)",
        default: 1,
        range: [0, 1],
        apply: (obj, v) => {
          const p = obj.getObjectByName("blade");
          const t = Math.min(1, Math.max(0, Number(v)));
          if (p) p.rotation.x = 0.14 + (PI * 0.985 - 0.14) * (1 - t);
        }
      }
    },
    gallery: { folded: { state: { open: 0 } } },
    build(c) {
      const b = c.b;
      const HL = 0.135;
      const scales = c.overridden("scales") ? M(c.slot("scales"), "lacquer") : colorMat(11036730, "satin");
      const pin = c.m("pin");
      const steel = c.overridden("blade") ? c.m("blade") : colorMat(10792376, "gloss");
      const sh = roundShape(
        [
          [-0.012, 0],
          [5e-3, 0],
          [85e-4, HL * 0.5],
          [75e-4, HL],
          [-0.0145, HL],
          [-0.0165, HL * 0.5]
        ],
        [65e-4, 65e-4, 0.02, 8e-3, 8e-3, 0.02],
        5
      );
      const GX = 45e-4;
      const edgeHorn = c.overridden("scales") ? M(c.slot("scales"), "gloss") : colorMat(13142350, "lacquer");
      for (const s of [-1, 1]) {
        const g = extrude(sh, 12e-4, { bevel: 6e-4, bevelSegs: 1, curveSegs: 4 }).rotateY(-PI / 2);
        b.add(g, edgeHorn, { p: [s * GX, 0, 0] });
        const inset = extrude(sh, 6e-4, { bevel: 3e-4, bevelSegs: 1, curveSegs: 4 }).rotateY(-PI / 2);
        inset.translate(0, -HL / 2, 35e-4).scale(1, 0.92, 0.72).translate(0, HL / 2, -35e-4);
        tint(inset, (_x, y, z) => 0.78 + 0.22 * Math.abs(Math.sin(y * 140 + Math.sin(z * 420 + y * 50) * 1.8)));
        b.add(inset, scales, { p: [s * (GX + 13e-4), 0, 0] });
      }
      b.add(rbox(GX * 2 - 2e-4, 0.012, 9e-3, 15e-4), scales, { p: [0, 75e-4, -45e-4] });
      for (const [y, z] of [[0.01, -35e-4], [HL - 8e-3, 15e-4]]) {
        b.add(xcyl(12e-4, GX * 2 + 44e-4, 8), pin, { p: [0, y, z] });
        for (const s of [-1, 1]) b.add(xcyl(3e-3, 8e-4, 12), pin, { p: [s * (GX + 22e-4), y, z] });
      }
      const pv = [0, HL - 8e-3, 15e-4];
      b.mark("pivot", pv, [0, PI / 2, 0]);
      const bl = b.part("blade", { p: pv });
      const BL = 0.078;
      const Y0 = 0.03;
      const tang = roundShape(
        [
          [-12e-4, -0.019],
          [42e-4, -0.02],
          [62e-4, -0.012],
          [62e-4, -3e-3],
          [72e-4, 8e-3],
          [85e-4, Y0 - 8e-3],
          [0.0125, Y0 + 1e-3],
          [-21e-4, Y0 + 1e-3],
          [-24e-4, Y0 - 6e-3],
          [-8e-4, 0.016],
          [-16e-4, 8e-3],
          [-34e-4, 0],
          [-34e-4, -0.012]
        ],
        [2e-3, 3e-3, 3e-3, 2e-3, 4e-3, 4e-3, 1e-3, 0, 2e-3, 4e-3, 3e-3, 3e-3, 3e-3],
        3
      );
      bl.add(extrude(tang, 26e-4, { bevel: 6e-4, bevelSegs: 1, curveSegs: 4 }).rotateY(-PI / 2), steel);
      for (let i = 0; i < 5; i++) bl.add(cbox(34e-4, 11e-4, 14e-4, 3e-4), "metal.dark", { p: [0, 95e-4 + i * 26e-4, -14e-4 + 3e-4 * Math.sin(i * 0.9)] });
      const half = (u) => u < 0.1 ? 21e-4 : u > 0.985 ? 12e-5 : 28e-5 + 125e-5 * Math.pow(1 - (u - 0.1) / 0.9, 2.2);
      const sec = (a) => {
        const s = (a / TAU % 1 + 1) % 1;
        if (s <= 0.5) {
          const u2 = 1 - s * 2;
          return [u2, half(u2)];
        }
        const u = s * 2 - 1;
        return [u, -half(u)];
      };
      const wAt = (t) => {
        const base = 0.0135 + 45e-4 * Math.min(1, t / 0.12) + 8e-4 * Math.sin(PI * t);
        return t < 0.84 ? base : base * Math.max(0.22, Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.84) / 0.16, 2))));
      };
      const bladeG = sweep(
        [
          [0, Y0 - 1e-3, 0],
          [0, Y0 + BL * 0.5, -7e-4],
          [0, Y0 + BL, 0]
        ],
        (t) => [wAt(t), 1],
        { seg: 20, radial: 20, caps: true, up: [0, 0, 1], section: sec }
      );
      tint(bladeG, (_x, y, z) => {
        const u = z / Math.max(4e-3, wAt(Math.min(1, Math.max(0, (y - Y0) / BL))));
        return u > 0.84 ? [1.28, 1.3, 1.32] : u < 0.1 ? 0.95 : [0.5, 0.53, 0.58];
      });
      bl.add(bladeG, c.overridden("blade") ? c.m("blade") : colorMat(12765908, "gloss"));
      bl.mark("edge", [0, Y0 + BL * 0.5, 0.017]);
      bl.mark("tip", [0, Y0 + BL, 4e-3]);
      b.mark("grip", [0, HL * 0.42, -4e-3], GRIP);
    }
  },
  // ---------------------------------------------------------------- mortar and pestle
  mortarPestle: {
    desc: "Mortar and pestle, 0.16 m: heavy round mortar with a thick rim and a pestle resting inside; speckled granite or turned olive wood; ground-herbs fill state",
    category: "kitchen",
    tags: ["mortar", "pestle", "grind", "alchemy", "potion", "herbs", "spice", "apothecary"],
    variants: ["stone", "wood"],
    slots: { mortar: "stone.light", pestle: "stone.light", herbs: "foliage.dry" },
    anchors: ["grip", "strike", "inside", "surface"],
    tool: { shape: "compact", forward: [0, 1, 0] },
    heroScale: 1.4,
    states: {
      fill: { desc: "ground herbs / powder level 0..1", default: 0.3, range: [0, 1], apply: (obj, v) => setLiquidLevel(obj, Number(v)) }
    },
    gallery: { wood: { variant: "wood", state: { fill: 0.6 } } },
    build(c) {
      const b = c.b;
      const wood = c.variant === "wood";
      const look = wood ? c.m("mortar", "wood.mid") : M(c.slot("mortar"), "satin");
      const inner = wood ? look : c.overridden("mortar") ? look : colorMat(9407106, "satin");
      const pl = wood ? c.m("pestle", "wood.light") : c.overridden("pestle") ? M(c.slot("pestle"), "satin") : colorMat(14078666, "satin");
      const h = 0.082;
      const r = 0.07;
      const speck = (x, y, z) => {
        if (wood) return 0.95 + 0.05 * Math.sin(y * 380 + 0.4 * Math.sin(Math.atan2(z, x) * 2));
        const n = Math.sin(x * 2300 + y * 700) * Math.sin(y * 2600 + 1.3) * Math.sin(z * 2450 + x * 500 + 0.7);
        return 0.96 + 0.05 * n;
      };
      const v = vessel(b, {
        profile: [
          [0.78, 0],
          [0.84, 0.03],
          [0.97, 0.3],
          [1, 0.62],
          [0.99, 0.9],
          [0.95, 1]
        ],
        h,
        r,
        wall: 0.016,
        floor: 0.028,
        lip: "round",
        look,
        inner,
        tint: speck,
        seg: 30
      });
      b.add(lathe([[r * 0.995, h * 0.7], [r * 1.014, h * 0.72], [r * 1.014, h * 0.78], [r * 0.99, h * 0.8]], 30, 30), wood ? "wood.dark" : M("stone.dark", "satin"));
      liquid(b, v, { look: c.m("herbs"), level: 0.3, margin: 0.2 });
      const RH = 0.0175;
      const PL = 0.165;
      const prof = [[0, -RH]];
      for (let i = 1; i <= 4; i++) {
        const a = -PI / 2 + i / 4 * (PI / 2);
        prof.push([Math.cos(a) * RH, Math.sin(a) * RH]);
      }
      prof.push([RH * 0.97, 0.012], [0.0145, 0.03], [0.0112, 0.06], [98e-4, 0.1], [0.0102, PL - 0.025], [0.0112, PL - 0.012], [0.0108, PL - 4e-3], [7e-3, PL], [0, PL + 15e-4]);
      const P = b.part("pestle", { p: [-0.016, v.floorY + RH + 3e-4, 4e-3], r: [0.1, 0, -0.9] });
      P.add(lathe(prof, 18, 40), pl);
      P.add(lathe([[99e-4, PL - 0.036], [0.0108, PL - 0.034], [0.0113, PL - 0.03], [0.0108, PL - 0.026], [99e-4, PL - 0.024]], 18, 60), pl);
      for (const gy of [PL - 0.0375, PL - 0.0225]) P.add(lathe([[98e-4, gy - 12e-4], [0.01025, gy], [98e-4, gy + 12e-4]], 18, 60), wood ? "wood.dark" : M("stone.dark", "satin"));
      P.mark("grip", [0, PL - 0.04, 0], GRIP);
      P.mark("strike", [0, -RH, 0], [PI / 2, 0, 0]);
    }
  },
  // ---------------------------------------------------------------- magic wand / staff
  magicWand: {
    desc: "Magic wand (0.36 m, carved handle, glowing crystal tip) or wizard staff (1.75 m, 5 cm gnarled shaft, leather grip at 1.1-1.3 m, claws cradling a bright 12 cm orb); lit state toggles glow and a sparkle swirl",
    category: "game",
    tags: ["wand", "magic", "wizard", "spell", "staff", "sorcerer", "duel", "fantasy"],
    variants: ["wand", "staff"],
    slots: { wood: "wood.dark", trim: "metal.brass", gem: "glow.interact", wrap: "leather" },
    anchors: ["grip", "tip"],
    tool: { shape: "stick", forward: [0, 1, 0] },
    heroScale: 1.4,
    states: {
      lit: {
        desc: "crystal glowing with sparkles (true) or dim (false)",
        default: true,
        apply: (obj, v) => {
          const g = obj.getObjectByName("gem");
          if (!g) return;
          setPartMat(obj, "gem", g.userData.gemLook, v ? "glow" : "gem");
          const boost = Number(g.userData.boost ?? 1);
          if (v && boost !== 1)
            g.traverse((o) => {
              const m = o;
              if (!m.isMesh) return;
              const mm = m.material.clone();
              mm.emissiveIntensity *= boost;
              m.material = mm;
            });
          show(obj, "sparkle", !!v);
        }
      }
    },
    gallery: { staff: { variant: "staff" }, dim: { state: { lit: false } } },
    build(c) {
      const b = c.b;
      const wood = c.m("wood");
      const trim = c.m("trim");
      const gemLook = c.overridden("gem") ? c.slot("gem") : 10514687;
      if (c.variant === "staff") {
        const L2 = 1.6;
        const pts = [];
        for (let i = 0; i <= 10; i++) {
          const t = i / 10;
          pts.push([8e-3 * Math.sin(t * 9 + 1) * (0.4 + t), L2 * t, 7e-3 * Math.sin(t * 7 + 2) * (0.3 + t)]);
        }
        const rAt = (t) => (0.025 - 7e-3 * t) * (1 + 0.08 * Math.sin(t * 37) * Math.sin(t * 13));
        const shaft = sweep(pts, rAt, { seg: 48, radial: 12, caps: ["round", false] });
        tint(shaft, (x, y, z) => 0.8 + 0.2 * Math.sin(y * 60 + Math.atan2(z, x) * 2));
        b.add(shaft, wood);
        const at = (y) => {
          const t = Math.min(10, Math.max(0, y / L2 * 10));
          const i = Math.min(9, Math.floor(t));
          const f = t - i;
          return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, y, pts[i][2] + (pts[i + 1][2] - pts[i][2]) * f];
        };
        const knotLook = M(c.slot("wood"), "flat");
        for (const [y, a] of [[0.55, 0.6], [0.86, 3.4]]) {
          const p0 = at(y);
          const rr = rAt(y / L2);
          b.add(blob([0.014, 0.02, 0.014], { seed: Math.round(y * 10), amp: 0.15, detail: 1, smoothDeg: 0 }), knotLook, { p: [p0[0] + Math.cos(a) * rr * 0.75, y, p0[2] + Math.sin(a) * rr * 0.75] });
        }
        const top = pts[pts.length - 1];
        const kp = at(L2 - 0.1);
        b.add(blob([0.038, 0.06, 0.036], { seed: 7, amp: 0.22, detail: 1, smoothDeg: 0 }), knotLook, { p: [kp[0], L2 - 0.1, kp[2]] });
        b.add(blob([0.016, 0.022, 0.014], { seed: 11, amp: 0.25, detail: 1, smoothDeg: 0 }), knotLook, { p: [kp[0] + 0.024, L2 - 0.13, kp[2] + 0.01] });
        const R = 0.062;
        const orbY = L2 + 0.02 + R;
        for (let k = 0; k < 3; k++) {
          const a = k / 3 * TAU + 0.4;
          const cx = Math.cos(a);
          const cz = Math.sin(a);
          const claw = [
            [top[0] + cx * 8e-3, L2 - 0.04, top[2] + cz * 8e-3],
            [top[0] + cx * 0.04, L2 + 0.014, top[2] + cz * 0.04],
            [top[0] + cx * (R + 0.012), orbY - R * 0.45, top[2] + cz * (R + 0.012)],
            [top[0] + cx * (R + 8e-3), orbY + R * 0.1, top[2] + cz * (R + 8e-3)],
            [top[0] + cx * (R * 0.72), orbY + R * 0.62, top[2] + cz * (R * 0.72)]
          ];
          b.add(sweep(claw, (t) => 0.016 * (1 - 0.7 * t), { seg: 18, radial: 8, caps: ["round", "round"] }), wood);
        }
        b.add(torus(0.024, 6e-3, 6, 18), trim, { p: [top[0], L2 - 0.035, top[2]], r: [PI / 2, 0, 0] });
        const gy = 1.1;
        const gp = at(gy + 0.1);
        const gr = rAt((gy + 0.1) / L2) * 1.04;
        const wrapLook = c.overridden("wrap") ? c.m("wrap") : colorMat(12619872, "cloth");
        b.add(lathe([[gr + 6e-4, -0.1], [gr + 45e-4, -0.096], [gr + 45e-4, 0.096], [gr + 6e-4, 0.1]], 16, 40), wrapLook, { p: [gp[0], gy + 0.1, gp[2]] });
        b.add(sweep(helix(gr + 45e-4, 0.2, 7, 100).map(([x, y, z]) => [x + gp[0], y + gy, z + gp[2]]), 26e-4, { seg: 100, radial: 5, caps: true }), M("leather", "matte"));
        for (const y of [gy, gy + 0.2]) b.add(torus(gr + 5e-3, 45e-4, 6, 16), trim, { p: [gp[0], y, gp[2]], r: [PI / 2, 0, 0] });
        b.add(lathe([[0, 0], [0.018, 0], [0.026, 0.012], [0.0265, 0.05], [0.028, 0.054], [0.028, 0.062], [0.0245, 0.066]], 16, 40), "metal.iron");
        const g2 = b.part("gem", { p: [top[0], orbY, top[2]] });
        g2.p.g.userData.gemLook = gemLook;
        g2.p.g.userData.boost = 2.2;
        g2.add(sphere(R, 20, 14), M(gemLook, "glow"));
        const sp2 = b.part("sparkle", { p: [top[0], orbY, top[2]] });
        const swirl2 = [];
        for (let i = 0; i <= 24; i++) {
          const t = i / 24;
          const a = 0.4 + t * TAU * 1.25;
          const rr = R * 0.74 + t * 0.045;
          swirl2.push([Math.cos(a) * rr, R * 0.6 + t * 0.07 - 0.03 * Math.sin(t * PI), Math.sin(a) * rr]);
        }
        sp2.add(sweep(swirl2, (t) => 24e-4 * (1 - 0.6 * t), { seg: 60, radial: 6, caps: "round" }), M(gemLook, "glow"));
        for (let i = 0; i < 6; i++) sp2.add(starSparkle(0.017), M(gemLook, "glow"), { p: swirl2[4 + i * 4], r: [i * 0.7, i * 1.3, 0] });
        b.mark("grip", [gp[0], gy + 0.1, gp[2]], GRIP);
        b.mark("tip", [top[0], orbY + R, top[2]]);
        return;
      }
      const L = 0.3;
      const HL = 0.11;
      const prof = [
        [0, 0],
        [8e-3, 0],
        [0.0115, 6e-3],
        [0.0105, 0.014],
        [85e-4, 0.02]
      ];
      for (let i = 0; i <= 8; i++) prof.push([88e-4 + (i % 2 ? 12e-4 : 0) + i * 5e-5, 0.022 + i * 95e-4]);
      prof.push([95e-4, HL], [7e-3, HL + 4e-3], [0, HL + 4e-3]);
      b.add(lathe(prof, 14, 40), wood);
      b.add(lathe([[92e-4, HL - 0.012], [0.0104, HL - 0.01], [0.0104, HL - 2e-3], [88e-4, HL]], 14, 40), trim);
      b.add(sphere(62e-4, 10, 6), trim, { p: [0, 5e-4, 0] });
      b.add(sweep([[0, HL - 4e-3, 0], [0, (HL + L) / 2, 2e-3], [0, L, 0]], (t) => 68e-4 * (1 - 0.45 * t), { seg: 16, radial: 12, caps: true }), wood);
      b.add(lathe([[35e-4, -4e-3], [45e-4, 0], [75e-4, 6e-3], [0.0108, 0.011], [0.0112, 0.013], [92e-4, 0.013], [0, 0.0105]], 14, 40), trim, { p: [0, L - 3e-3, 0] });
      const g = b.part("gem", { p: [0, L + 0.014, 0] });
      g.p.g.userData.gemLook = gemLook;
      g.add(lathe([[0, -8e-3], [0.01, 0], [88e-4, 0.016], [0, 0.03]], 6, 0), M(gemLook, "glow"));
      const sp = b.part("sparkle", { p: [0, L, 0] });
      const swirl = [];
      for (let i = 0; i <= 20; i++) {
        const t = i / 20;
        const a = t * TAU * 1.5;
        const rr = 0.0108 + t * 0.02;
        swirl.push([Math.cos(a) * rr, 9e-3 + t * 0.05, Math.sin(a) * rr]);
      }
      sp.add(sweep(swirl, (t) => 11e-4 * (1 - 0.55 * t), { seg: 50, radial: 5, caps: "round" }), M(gemLook, "glow"));
      for (let i = 0; i < 5; i++) sp.add(starSparkle(55e-4), M(gemLook, "glow"), { p: swirl[4 + i * 4], r: [i * 0.9, i * 1.7, 0] });
      b.mark("grip", [0, HL * 0.5, 0], GRIP);
      b.mark("tip", [0, L + 0.044, 0]);
    }
  },
  // ---------------------------------------------------------------- conductor baton
  conductorBaton: {
    desc: "Conductor baton, 0.38 m: pear-shaped cork handle, brass collar and dark ferrule, glossy warm-ivory shaft tapering from 9 mm to 5 mm; ebony variant",
    category: "music",
    tags: ["baton", "conductor", "orchestra", "music", "conduct", "stick"],
    variants: ["white", "ebony"],
    slots: { shaft: "paint.white", handle: "paper.kraft", collar: "metal.brass", ferrule: "lacquer.black" },
    anchors: ["grip", "tip"],
    tool: { shape: "stick", forward: [0, 1, 0] },
    heroScale: 1.6,
    gallery: { ebony: { variant: "ebony" } },
    build(c) {
      const b = c.b;
      const L = 0.38;
      const ebony = c.variant === "ebony";
      const cork = lathe([[0, 0], [6e-3, 0], [0.0105, 6e-3], [0.0128, 0.02], [0.0118, 0.038], [85e-4, 0.056], [62e-4, 0.066], [0, 0.068]], 20, 50);
      tint(cork, (x, y, z) => 0.9 + 0.1 * Math.sin(x * 2200) * Math.sin(y * 1700 + z * 2100));
      b.add(cork, M(c.slot("handle"), "matte"));
      b.add(lathe([[62e-4, 0.064], [68e-4, 0.066], [68e-4, 0.074], [52e-4, 0.076]], 16, 40), c.m("collar"));
      b.add(lathe([[52e-4, 0.076], [58e-4, 0.078], [56e-4, 0.092], [47e-4, 0.095]], 16, 40), ebony ? c.m("collar") : c.m("ferrule"));
      const shaftLook = c.overridden("shaft") ? M(c.slot("shaft"), "gloss") : ebony ? colorMat(2759958, "lacquer") : colorMat(15521448, "gloss");
      b.add(sweep([[0, 0.086, 0], [0, L, 0]], (t) => 45e-4 * (1 - 0.44 * t), { seg: 24, radial: 18, caps: [true, "round"] }), shaftLook);
      b.mark("grip", [0, 0.03, 0], GRIP);
      b.mark("tip", [0, L, 0]);
    }
  },
  // ---------------------------------------------------------------- blaster
  blaster: {
    desc: "Sci-fi blaster pistol, 0.27 m: pistol grip, receiver with a glowing energy cell, finned barrel and emitter muzzle (+Z); laser, retro zapper, chunky toy or gold power-up skin; trigger and charge states",
    category: "game",
    tags: ["blaster", "laser", "gun", "pistol", "raygun", "zapper", "sci-fi", "shooter", "laser tag", "toy"],
    variants: ["laser", "zapper", "toy", "gold"],
    slots: { body: "plastic.white", trim: "plastic.dark", accent: "paint.primary", grip: "rubber.grip", glow: "glow.interact" },
    anchors: ["grip", "aim", "muzzle", "trigger"],
    tool: { shape: "nozzle", forward: [0, 0, 1] },
    heroScale: 1.3,
    states: {
      trigger: {
        desc: "trigger pull 0..1",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          var _a;
          const t = obj.getObjectByName("trigger");
          if (t) t.position.z = ((_a = t.userData).z0 ?? (_a.z0 = t.position.z)) - 8e-3 * Number(v);
        }
      },
      charge: {
        desc: "energy cell charge 0..1 (status lamp turns red below 0.2)",
        default: 1,
        range: [0, 1],
        apply: (obj, v) => {
          const cell = obj.getObjectByName("cell");
          if (cell) cell.scale.z = Math.max(0.04, Number(v));
          setPartMat(obj, "lamp", Number(v) < 0.2 ? "glow.bad" : "glow.ok");
        }
      }
    },
    gallery: { zapper: { variant: "zapper" }, toy: { variant: "toy" }, gold: { variant: "gold", state: { charge: 0.1, trigger: 1 } } },
    build(c) {
      const b = c.b;
      const skin = BLASTER_SKIN[c.variant] ?? BLASTER_SKIN.laser;
      const body = c.variant === "gold" && !c.overridden("body") ? colorMat(skin.body, "chrome") : c.m("body", skin.body);
      const trim = c.m("trim", skin.trim);
      const accent = c.m("accent", skin.accent);
      const glow = c.m("glow", skin.glow);
      const toy = c.variant === "toy";
      const zap = c.variant === "zapper";
      const hy = 0.135;
      handle(b.at({ p: [0, hy - 0.012, -0.02] }), { type: "pistol", len: 0.112, r: toy ? 0.019 : 0.017, rake: 0.24, look: zap ? accent : trim, accent: c.m("grip"), at: 0.45 });
      let muzzleZ;
      if (zap) {
        const egg = zlathe([[0, 0], [0.024, 8e-3], [0.036, 0.04], [0.036, 0.075], [0.026, 0.11], [0.014, 0.125], [0, 0.126]], 16, 40);
        b.add(egg, body, { p: [0, hy + 0.012, -0.08] });
        b.add(zlathe([[0.0145, 0], [0.0125, 0.1], [0.0105, 0.1]], 16, 40), body, { p: [0, hy + 0.012, 0.04] });
        for (let i = 0; i < 3; i++) {
          const rr = 0.031 - i * 45e-4;
          const th = 0.011 - i * 2e-3;
          b.add(zlathe([[0.0125, 0], [rr - 3e-3, th * 0.1], [rr, th * 0.5], [rr - 3e-3, th * 0.9], [0.0125, th]], 12, 60), accent, { p: [0, hy + 0.012, 0.05 + i * 0.024 - i * i * 3e-3] });
        }
        b.add(zlathe([[8e-3, 0], [0.024, 0.016], [0.022, 0.019], [6e-3, 6e-3]], 16, 40), body, { p: [0, hy + 0.012, 0.135] });
        b.add(sphere(8e-3, 12, 8), glow, { p: [0, hy + 0.012, 0.145] });
        const finShape = roundShape(
          [
            [0, 0.019],
            [-0.07, 0.016],
            [-0.1, 0.054],
            [-0.084, 0.059],
            [-0.022, 0.033]
          ],
          [4e-3, 4e-3, 6e-3, 5e-3, 0.01],
          2
        );
        for (let k = 0; k < 3; k++) {
          const a = PI / 2 + k / 3 * TAU;
          b.add(extrude(finShape, 4e-3, { bevel: 14e-4, bevelSegs: 1, curveSegs: 2 }).rotateY(-PI / 2).rotateZ(a - PI / 2), accent, { p: [0, hy + 0.012, 0] });
        }
        b.add(zcyl(0.0125, 0.06, 14), "glass.clear", { p: [0, hy + 0.05, -0.02] });
        b.part("cell", { p: [0, hy + 0.05, -0.048] }).add(zcyl(9e-3, 0.056, 12).translate(0, 0, 0.028), glow);
        for (const z of [-0.052, 0.012]) b.add(zcyl(0.014, 6e-3, 16), trim, { p: [0, hy + 0.05, z] });
        b.add(rbox(0.012, 0.012, 0.03, 4e-3), trim, { p: [0, hy + 0.04, -0.02] });
        muzzleZ = 0.15;
      } else {
        const R = skin.r;
        b.add(rbox(0.044, 0.056, 0.17, R), body, { p: [0, hy + 0.012, -5e-3] });
        b.add(rbox(0.036, 0.016, 0.12, 6e-3), trim, { p: [0, hy + 0.046, -0.02] });
        for (const s of [-1, 1]) b.add(cbox(4e-3, 0.026, 0.09, 15e-4), accent, { p: [s * 0.022, hy + 0.012, 0] });
        for (let i = 0; i < 3; i++) for (const s of [-1, 1]) b.add(cbox(2e-3, 4e-3, 0.018, 8e-4), trim, { p: [s * 0.0242, hy + 0.024 - i * 8e-3, -0.06] });
        b.add(zcyl(0.011, 0.07, 16), "glass.clear", { p: [0, hy + 0.064, -0.03] });
        b.part("cell", { p: [0, hy + 0.064, -0.064] }).add(zcyl(75e-4, 0.066, 12).translate(0, 0, 0.033), glow);
        for (const z of [-0.068, 8e-3]) b.add(zcyl(0.0135, 8e-3, 16), trim, { p: [0, hy + 0.064, z] });
        b.add(cbox(0.01, 8e-3, 8e-3, 2e-3), trim, { p: [0, hy + 0.057, 0.03] });
        const bz = 0.08;
        const br = toy ? 0.02 : 0.0145;
        b.add(zlathe([[0, -0.016], [br, -0.016], [br, 0.07], [br * 0.9, 0.075]], 18, 40), trim, { p: [0, hy + 0.016, bz] });
        for (let i = 0; i < 3; i++) b.add(zlathe([[br, 0], [br * 1.32, 2e-3], [br * 1.32, 8e-3], [br, 0.01]], 18, 40), accent, { p: [0, hy + 0.016, bz + 0.012 + i * 0.016] });
        const mz = bz + 0.07;
        b.add(zlathe([[br * 0.85, 0], [br * 1.35, 8e-3], [br * 1.4, 0.018], [br * 0.95, 0.02], [br * 0.6, 0.012]], 18, 40), toy ? accent : body, { p: [0, hy + 0.016, mz] });
        b.add(zcyl(br * 0.6, 2e-3, 14), glow, { p: [0, hy + 0.016, mz + 0.012] });
        muzzleZ = mz + 0.02;
      }
      const gw = toy ? [62e-4, 45e-4] : [52e-4, 36e-4];
      b.add(sweep([[0, hy - 0.012, 0.046], [0, hy - 0.04, 0.043], [0, hy - 0.052, 0.012], [0, hy - 0.045, -0.012], [0, hy - 0.036, -0.022]], () => gw, { seg: 20, radial: 10, caps: true, up: [1, 0, 0] }), zap ? trim : body);
      const trig = b.part("trigger", { p: [0, hy - 0.026, 0.018] });
      trig.add(sweep([[0, 0.01, 0], [0, -4e-3, 4e-3], [0, -0.016, 0]], (t) => [45e-4, 35e-4 * (1 - 0.3 * t)], { seg: 8, radial: 8, caps: true }), accent);
      trig.mark("trigger", [0, -4e-3, 6e-3]);
      lamp(b.at({ p: zap ? [0, hy + 0.012, -0.079] : [0, hy + 0.03, -0.091], r: [0, PI, 0] }), { r: 45e-4, look: "glow.ok", rim: trim, name: "lamp" });
      const aimP = [0, hy + (zap ? 0.012 : 0.016), muzzleZ];
      b.mark("muzzle", aimP);
      b.mark("aim", aimP);
    }
  },
  // ---------------------------------------------------------------- light saber
  lightSaber: {
    desc: "Light saber, 1.18 m lit (0.27 m hilt when off): machined chrome hilt (pommel, ribbed grip with two chrome bands, coloured activation button, emitter shroud) and a glowing blade in blue, green, red or purple; on / extend states",
    category: "game",
    tags: ["saber", "lightsaber", "laser sword", "sword", "sci-fi", "deflect", "slice", "rhythm", "jedi"],
    variants: ["blue", "green", "red", "purple"],
    slots: { hilt: "metal.chrome", grip: "rubber.black", trim: "metal.dark", button: "glow.bad" },
    anchors: ["grip", "blade", "tip"],
    tool: { shape: "stick", forward: [0, 1, 0] },
    heroScale: 1,
    budget: "medium",
    states: {
      on: { desc: "blade lit", default: true, apply: (obj, v) => saberBlade(obj, { on: !!v }) },
      extend: {
        desc: "blade extension 0..1 (animate ignition)",
        default: 1,
        range: [0, 1],
        apply: (obj, v) => saberBlade(obj, { ext: Number(v) })
      }
    },
    gallery: { green: { variant: "green" }, red: { variant: "red" }, purple: { variant: "purple" }, igniting: { state: { extend: 0.45 } }, off: { state: { on: false } } },
    build(c) {
      const b = c.b;
      const hilt = c.m("hilt");
      const trim = c.m("trim");
      const H = 0.27;
      const hb = b.at({ s: [1.1, 1, 1.1] });
      hb.add(lathe([[0, 0], [0.0165, 0], [0.0185, 6e-3], [0.0185, 0.022], [0.016, 0.026], [0.0155, 0.032]], 22, 40), hilt);
      hb.add(torus(0.0185, 25e-4, 6, 22), trim, { p: [0, 0.014, 0], r: [PI / 2, 0, 0] });
      const prof = [[0.0155, 0.032]];
      for (let i = 0; i < 9; i++) prof.push([0.0158, 0.036 + i * 0.012], [0.0172, 0.04 + i * 0.012], [0.0172, 0.044 + i * 0.012], [0.0158, 0.048 + i * 0.012]);
      prof.push([0.0155, 0.146]);
      hb.add(lathe(prof, 20, 30), c.m("grip"));
      for (const y of [0.07, 0.11]) hb.add(lathe([[0.0172, y - 5e-3], [0.0182, y - 4e-3], [0.0182, y + 4e-3], [0.0172, y + 5e-3]], 22, 40), M("metal.chrome"));
      hb.add(lathe([[0.0155, 0.146], [0.0165, 0.15], [0.0165, 0.215], [0.0175, 0.22]], 22, 40), hilt);
      hb.add(rbox(0.016, 0.04, 0.012, 4e-3), trim, { p: [0, 0.178, 0.017] });
      const hex = SABER[c.variant] ?? SABER.blue;
      button(hb.at({ p: [0, 0.188, 0.023] }), { r: 62e-4, look: c.overridden("button") ? c.m("button") : colorMat(hex, "glow"), base: hilt, ring: false, name: "switch" });
      hb.add(rbox(0.012, 0.013, 6e-3, 2e-3), trim, { p: [0, 0.1515, 0.0158] });
      for (let i = 0; i < 3; i++) hb.add(rbox(9e-3, 2e-3, 32e-4, 7e-4), "metal.brass", { p: [0, 0.1475 + i * 4e-3, 0.0188] });
      hb.add(lathe([[0.0175, 0.22], [0.019, 0.222], [0.021, 0.245], [0.0215, H], [0.0165, H], [0.0125, H - 6e-3], [0, H - 6e-3]], 22, 40), hilt);
      hb.add(cyl(0.0125, 16e-4, 18), trim, { p: [0, H - 64e-4, 0] });
      hb.add(lathe([[0, 0], [95e-4, 0], [8e-3, 22e-4], [45e-4, 38e-4], [0, 42e-4]], 18, 50), colorMat(mix(hex, 16777215, 0.25), "gem"), { p: [0, H - 49e-4, 0] });
      for (let k = 0; k < 6; k++) {
        const a = k / 6 * TAU;
        hb.add(rbox(6e-3, 0.012, 4e-3, 15e-4), trim, { p: [Math.cos(a) * 0.0215, H - 0.012, Math.sin(a) * 0.0215], r: [0, -a + PI / 2, 0] });
      }
      const L = 0.9;
      b.mark("blade", [0, H, 0], aim([0, 1, 0], [0, 0, 1]));
      const bl = b.part("saberBlade", { p: [0, H - 4e-3, 0] });
      bl.p.g.userData.len = L;
      const core = colorMat(mix(hex, 16777215, SABER_CORE[c.variant] ?? 0.6), "glow");
      const sheath = colorMat(hex, "tinted").clone();
      sheath.color.setHex(hex);
      sheath.emissive.setHex(hex);
      sheath.emissiveIntensity = SABER_GLOW[c.variant] ?? 1.5;
      sheath.opacity = 0.6;
      sheath.depthWrite = false;
      const halo = colorMat(hex, "glow").clone();
      halo.transparent = true;
      halo.opacity = 0.12;
      halo.emissiveIntensity = 0.6;
      halo.depthWrite = false;
      halo.blending = 2;
      const shells = [
        [6e-3, 0, 12, core],
        [0.014, -2e-3, 16, sheath],
        [0.026, -4e-3, 18, halo]
      ];
      const shaft = bl.part("saberShaft");
      const tipP = bl.part("saberTip", { p: [0, L, 0] });
      for (const [r, y0, n, m] of shells) {
        shaft.add(sweep([[0, y0, 0], [0, L, 0]], r, { seg: 4, radial: n, caps: ["round", false] }), m);
        const dome = Array.from({ length: 6 }, (_, i) => [Math.cos(i / 5 * (PI / 2)) * r, Math.sin(i / 5 * (PI / 2)) * r * 1.15]);
        dome[5][0] = 0;
        tipP.add(lathe(dome, n, 60), m);
      }
      const fl = tipP.part("saberFlare");
      fl.add(sphere(0.011, 12, 8), colorMat(mix(hex, 16777215, 0.8), "glow"), { p: [0, 4e-3, 0] });
      fl.add(sphere(0.03, 14, 10), halo, { p: [0, 6e-3, 0], s: [1, 1.3, 1] });
      fl.p.g.visible = false;
      tipP.mark("tip", [0, 0.0145, 0]);
      b.mark("grip", [0, 0.09, 0], GRIP);
    }
  },
  // ---------------------------------------------------------------- shield
  shield: {
    desc: "Shield standing on its rim, face +Z: 0.66 m round plank shield (2 cm dome, painted quarters, plank seams, nailed iron rim, 14 cm boss, back brace, grip and leather arm strap) or a 0.7 m hexagonal energy shield (emitter frame, honeycomb glow field); power state",
    category: "game",
    tags: ["shield", "block", "viking", "knight", "energy shield", "force field", "meteor", "defend"],
    variants: ["round", "energy"],
    slots: { face: "paint.primary", face2: "paint.white", wood: "wood.mid", metal: "metal.iron", strap: "leather", field: "glow.interact" },
    anchors: ["grip", "face"],
    tool: { shape: "shield", forward: [0, 0, 1] },
    heroScale: 1,
    states: {
      power: {
        desc: "energy field strength 0..1 (energy variant; 0 = off)",
        default: 1,
        range: [0, 1],
        apply: (obj, v) => {
          const f = obj.getObjectByName("field");
          if (!f) return;
          const k = Math.min(1, Math.max(0, Number(v)));
          f.visible = k > 0.01;
          const sc = Math.max(0.01, 0.4 + 0.6 * k);
          f.scale.setScalar(sc);
          const R = Number(f.userData.R ?? 0.34);
          for (let i = 0; i < 6; i++) {
            const t = obj.getObjectByName(`tether${i}`);
            if (!t) continue;
            t.visible = k > 0.01;
            t.scale.y = R * (1 - 0.94 * sc) + 0.014;
          }
          f.traverse((o) => {
            var _a, _b;
            const m = o;
            if (!m.isMesh) return;
            const m0 = (_a = m.userData).mat0 ?? (_a.mat0 = m.material);
            const mm = (_b = m.userData).matK ?? (_b.matK = m0.clone());
            mm.transparent = true;
            mm.opacity = m0.opacity * (0.25 + 0.75 * k);
            mm.emissiveIntensity = m0.emissiveIntensity * (0.2 + 0.8 * k);
            m.material = k >= 0.999 ? m0 : mm;
          });
        }
      }
    },
    gallery: { energy: { variant: "energy" }, energyLow: { variant: "energy", state: { power: 0.4 } } },
    build(c) {
      const b = c.b;
      const metal = c.m("metal");
      if (c.variant === "energy") {
        const R2 = 0.34;
        const cy2 = R2 * Math.cos(PI / 6) + 0.016;
        const corners = Array.from({ length: 6 }, (_, i) => [Math.cos(i * (PI / 3)) * R2, Math.sin(i * (PI / 3)) * R2, 0]);
        const F2 = b.at({ p: [0, cy2, 0] });
        for (let i = 0; i < 6; i++) {
          const a = corners[i];
          const d = corners[(i + 1) % 6];
          const mid = [(a[0] + d[0]) / 2, (a[1] + d[1]) / 2, 0];
          const ang = Math.atan2(d[1] - a[1], d[0] - a[0]);
          F2.add(rbox(R2, 0.032, 0.034, 8e-3), c.m("metal", "plastic.white"), { p: mid, r: [0, 0, ang] });
          F2.add(rbox(R2 * 0.5, 8e-3, 8e-3, 3e-3), c.m("face"), { p: [mid[0], mid[1], 0.018], r: [0, 0, ang] });
          for (const e of [-1, 1]) F2.add(rbox(0.026, 0.038, 0.04, 6e-3), "metal.dark", { p: [mid[0] + Math.cos(ang) * e * (R2 / 2 - 0.042), mid[1] + Math.sin(ang) * e * (R2 / 2 - 0.042), 0], r: [0, 0, ang] });
          F2.add(zlathe([[0, -0.026], [0.022, -0.026], [0.031, -0.018], [0.033, 0], [0.031, 0.018], [0.022, 0.026], [0, 0.026]], 16, 40), "metal.dark", { p: a });
          F2.add(zlathe([[0, 0], [0.011, 0], [9e-3, 4e-3], [0, 5e-3]], 12, 50), c.m("field"), { p: [a[0], a[1], 0.025] });
          const tz = Math.atan2(a[0], -a[1]);
          const tp = F2.part(`tether${i}`, { p: [a[0], a[1], 0], r: [0, 0, tz] });
          tp.add(cyl(45e-4, 1, 8), c.m("field"));
          tp.p.g.scale.y = R2 * 0.06 + 0.014;
        }
        F2.add(zlathe([[0, 0], [0.05, 0], [0.05, 0.012], [0.035, 0.024], [0, 0.026]], 24, 40), "metal.dark", { p: [0, 0, 4e-3] });
        F2.add(zcyl(0.02, 4e-3, 18), c.m("field"), { p: [0, 0, 0.03] });
        const back2 = b.at({ p: [0, cy2, 0] });
        back2.add(zlathe([[0, 0], [0.036, 0], [0.042, 0.01], [0.04, 0.016], [0, 0.016]], 20, 40), "metal.dark", { p: [0, 0, -0.028] });
        handle(back2.at({ p: [-0.06, 0, -0.074], r: [0, 0, -PI / 2] }), { type: "straight", len: 0.12, r: 0.014, oval: 0.85, look: c.m("strap", "rubber.grip"), knob: false, forward: [0, 0, 1], at: 0.5 });
        for (const s of [-1, 1]) {
          back2.add(rod([s * 0.05, 0, -0.012], [s * 0.066, 0, -0.074], 8e-3, 7e-3, 10), "metal.dark");
          back2.add(sphere(0.0105, 12, 8), "metal.dark", { p: [s * 0.066, 0, -0.074] });
        }
        back2.add(rbox(0.012, 0.11, 0.03, 4e-3), "metal.dark", { p: [0, 0.075, -0.026] });
        back2.add(rbox(0.12, 0.05, 0.016, 0.012), c.m("strap", "rubber.grip"), { p: [0, 0.13, -0.046] });
        const fld = F2.part("field");
        fld.p.g.userData.R = R2;
        const hs = roundShape(corners.map((p) => [p[0] * 0.94, p[1] * 0.94]), 0.01, 2);
        fld.add(extrude(hs, 3e-3, { bevel: 1e-3, bevelSegs: 1 }), colorMat(5625599, "tinted", true));
        const cell = 0.085;
        for (let q = -3; q <= 3; q++)
          for (let r = -3; r <= 3; r++) {
            const x = cell * 1.5 * q;
            const y = cell * Math.sqrt(3) * (r + q / 2);
            if (Math.hypot(x, y) > R2 * 0.7) continue;
            fld.add(torus(cell * 0.82, 3e-3, 3, 6), c.m("field"), { p: [x, y, 4e-3] });
          }
        b.mark("face", [0, cy2, 0.034]);
        return;
      }
      const R = 0.32;
      const T = 0.018;
      const cy = R + 0.012;
      const F = b.at({ p: [0, cy, 0], r: [-PI / 2, 0, 0] });
      const back = lathe([[R * 0.96, -T * 0.5], [R, -T * 0.4], [R, T * 0.5], [0, T * 0.5]], 40, 40);
      tint(back, (x) => 0.84 + 0.16 * (Math.floor((x + R) / 0.11) % 2));
      F.add(back, c.m("wood"));
      const RF = R * 0.965;
      const DOME = 0.02;
      const dome = (rho) => T * 0.5 + DOME * (1 - Math.pow(Math.min(1, rho / RF), 2));
      const dprof = Array.from({ length: 9 }, (_, i) => {
        const rho = RF * i / 8;
        return [rho, -dome(rho)];
      });
      for (let q = 0; q < 4; q++) F.add(lathe(dprof, 12, 40, q * PI / 2, PI / 2), q % 2 ? c.m("face2") : c.m("face"));
      const seamLook = M("wood.dark", "matte");
      for (let k = 1; k <= 6; k++) {
        const x = -RF + 2 * RF * k / 7;
        const hz = Math.sqrt(RF * RF - x * x) * 0.97;
        F.add(
          surface(2, 28, (u, v) => {
            const xx = x + (u - 0.5) * 36e-4;
            const z = -hz + 2 * hz * v;
            return [xx, -dome(Math.hypot(xx, z)) - 4e-4, z];
          }),
          seamLook
        );
      }
      F.add(torus(R, 0.011, 8, 56), metal, { r: [PI / 2, 0, 0], p: [0, -1e-3, 0] });
      const nail = M("metal.dark");
      for (let i = 0; i < 28; i++) {
        const a = i / 28 * TAU;
        F.add(sphere(4e-3, 6, 4), nail, { p: [Math.cos(a) * R, -0.0105, Math.sin(a) * R] });
      }
      const z0 = dome(0.07) - 3e-3;
      F.add(
        lathe([[0, -z0 - 0.057], [0.014, -z0 - 0.056], [0.034, -z0 - 0.05], [0.05, -z0 - 0.036], [0.056, -z0 - 0.02], [0.06, -z0 - 7e-3], [0.074, -z0 - 4e-3], [0.072, -z0]], 24, 50),
        metal
      );
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * TAU + 0.3;
        F.add(sphere(5e-3, 8, 5), nail, { p: [Math.cos(a) * 0.066, -z0 - 5e-3, Math.sin(a) * 0.066] });
      }
      const strap = c.overridden("strap") ? c.m("strap") : colorMat(8010270, "satin");
      b.add(rbox(0.5, 0.06, 0.012, 5e-3), c.m("wood"), { p: [0, cy - 0.15, -T * 0.5 - 55e-4] });
      for (const s of [-1, 0, 1]) b.add(sphere(45e-4, 6, 4), nail, { p: [s * 0.21, cy - 0.15, -T * 0.5 - 0.0115] });
      handle(b.at({ p: [-0.06, cy, -T * 0.5 - 0.03], r: [0, 0, -PI / 2] }), { type: "straight", len: 0.12, r: 0.014, oval: 0.9, look: strap, knob: false, forward: [0, 0, 1], at: 0.5 });
      for (const s of [-1, 1]) b.add(rbox(0.02, 0.03, 0.03, 6e-3), metal, { p: [s * 0.068, cy, -T * 0.5 - 0.016] });
      b.add(rbox(0.26, 0.045, 6e-3, 25e-4), strap, { p: [0, cy + 0.12, -T * 0.5 - 4e-3] });
      for (const s of [-1, 1]) b.add(rbox(0.016, 0.055, 0.012, 4e-3), metal, { p: [s * 0.13, cy + 0.12, -T * 0.5 - 6e-3] });
      b.mark("face", [0, cy, z0 + 0.057]);
    }
  },
  // ---------------------------------------------------------------- oil can
  oilCan: {
    desc: "Oil can: red thumb-pump oiler (0.22 m, long nozzle), brass lighthouse oil can with a long curved spout, or a 4 L plastic motor-oil jug with a moulded handle and label",
    category: "tools",
    tags: ["oil", "oil can", "oiler", "lubricant", "mechanic", "garage", "lighthouse", "jug", "motor oil"],
    variants: ["pump", "lighthouse", "jug"],
    slots: { body: "paint.primary", metal: "metal.brass", cap: "plastic.dark", label: "paint.accent" },
    anchors: ["grip", "spout", "inside"],
    tool: { shape: "compact", forward: [0, 0, 1] },
    heroScale: 1.2,
    gallery: { lighthouse: { variant: "lighthouse" }, jug: { variant: "jug" } },
    build(c) {
      const b = c.b;
      if (c.variant === "jug") {
        const body2 = c.m("body", "plastic.white");
        const W = 0.16;
        const H = 0.25;
        const D = 0.07;
        const shp = roundShape(
          [
            [-W / 2, 0],
            [W / 2, 0],
            [W / 2, H],
            [0, H],
            [-0.018, H - 0.024],
            [-W / 2, H - 0.024]
          ],
          [0.012, 0.012, 0.02, 0.014, 0.012, 0.016],
          5
        );
        shp.holes.push(
          roundShape(
            [
              [4e-3, H - 0.088],
              [W / 2 - 0.017, H - 0.088],
              [W / 2 - 0.017, H - 0.028],
              [0, H - 0.028]
            ],
            0.013,
            4
          )
        );
        b.add(extrude(shp, D + 0.012, { bevel: 6e-3, bevelSegs: 2, curveSegs: 6 }), body2, { p: [0, 6e-3, 0] });
        b.add(rbox(0.13, 0.11, 4e-3, 18e-4), c.m("label"), { p: [0, 0.075, D / 2 + 0.0115] });
        b.add(rbox(0.13, 0.02, 5e-3, 18e-4), "paint.dark", { p: [0, 0.1, D / 2 + 0.0118] });
        b.add(rbox(0.07, 0.02, 5e-3, 18e-4), "paint.white", { p: [0, 0.05, D / 2 + 0.0118] });
        const sx = W / 2 + 6e-3;
        b.add(rbox(3e-3, 0.15, 0.014, 12e-4), M("glass.tinted", "tinted"), { p: [sx + 5e-4, 0.1, 0] });
        for (let i = 0; i < 6; i++) b.add(rbox(16e-4, 15e-4, i % 2 ? 6e-3 : 0.01, 5e-4), "paint.dark", { p: [sx + 19e-4, 0.04 + i * 0.024, 9e-3 + (i % 2 ? 2e-3 : 0)] });
        for (const z of [-0.022, 0.022]) b.add(rbox(3e-3, 0.17, 6e-3, 14e-4), body2, { p: [-sx - 4e-4, 0.105, z] });
        b.add(rbox(0.13, 0.03, 4e-3, 18e-4), c.m("label"), { p: [0, 0.075, -(D / 2 + 0.0115)] });
        b.add(rbox(0.13, 8e-3, 5e-3, 18e-4), "paint.dark", { p: [0, 0.075, -(D / 2 + 0.0118)] });
        const nx = -0.05;
        const ny = H - 0.024 + 0.012 + 0.012;
        b.add(cyl(0.017, 0.012, 18), body2, { p: [nx, ny - 4e-3, 0] });
        const cap = lathe([[0, 0], [0.02, 0], [0.02, 0.022], [0.017, 0.025], [0, 0.025]], 22, 40);
        tint(cap, (x, _y, z) => Math.sin(Math.atan2(z, x) * 22) > 0 ? 0.8 : 1);
        b.add(cap, c.m("cap"), { p: [nx, ny + 6e-3, 0] });
        b.mark("spout", [nx, ny + 0.031, 0], [-PI / 2, 0, 0]);
        b.mark("grip", [0.04, H + 6e-3, 0], gripRot([1, 0, 0], [0, 0, 1]));
        b.mark("inside", [0, 0.1, 0]);
        return;
      }
      const lh = c.variant === "lighthouse";
      const metal = c.m("metal");
      const body = lh ? c.m("body", "metal.brass") : c.m("body");
      const h = lh ? 0.13 : 0.075;
      const r = lh ? 0.065 : 0.05;
      const prof = lh ? [
        [0.92, 0],
        [1, 0.04],
        [1, 0.62],
        [0.9, 0.78],
        [0.5, 0.94],
        [0.3, 1]
      ] : [
        [0.92, 0],
        [1, 0.05],
        [1, 0.32],
        [0.86, 0.55],
        [0.5, 0.86],
        [0.28, 1]
      ];
      vessel(b, { profile: prof, h, r, look: body, solid: true });
      const seam = lh ? M("metal.copper", "metal") : metal;
      b.add(lathe([[r * 1, 0], [r * 1.04, 2e-3], [r * 1.04, 8e-3], [r * 1, 0.01]], 28, 40), seam);
      if (lh) {
        for (const y of [0.04, 0.075]) b.add(lathe([[r * 1, y], [r * 1.02, y + 2e-3], [r * 1.02, y + 6e-3], [r * 1, y + 8e-3]], 28, 40), seam);
        b.add(torus(r * 0.995, 32e-4, 5, 28), "metal.dark", { p: [0, h * 0.62, 0], r: [PI / 2, 0, 0] });
      }
      const cr = r * 0.32;
      const collarP = [[cr, 0], [cr * 1.05, 4e-3], [cr * 1.05, 0.012], [cr * 0.6, 0.016]];
      if (!lh) collarP.push([0, 0.0165]);
      b.add(lathe(collarP, 18, 40), metal, { p: [0, h - 4e-3, 0] });
      const from = [0, h + 8e-3, 4e-3];
      const to = lh ? [0, h + 0.17, 0.27] : [0, h + 0.095, 0.115];
      spout(b, { from, to, r0: lh ? 9e-3 : 78e-4, r1: lh ? 42e-4 : 28e-4, look: metal, bend: lh ? [0, 0.05, -0.03] : void 0 });
      if (!lh) {
        b.add(cyl(65e-4, 0.022, 14), metal, { p: [0, h - 4e-3, -0.014] });
        b.add(rod([0, h + 0.02, -0.012], [0, h + 0.012, -0.07], 32e-4, 32e-4, 8), metal);
        b.add(sphere(4e-3, 10, 6), metal, { p: [0, h + 0.02, -0.012] });
        b.add(cyl(68e-4, 4e-3, 16), "rubber.black", { p: [0, h + 95e-4, -0.071], r: [-0.14, 0, 0] });
        b.add(xcyl(22e-4, 0.016, 8), "metal.dark", { p: [0, h + 0.016, -0.014] });
      } else {
        const coll = lathe([[0.017, -4e-3], [0.017, 0.016], [0.014, 0.02], [0, 0.0215]], 16, 40);
        tint(coll, (x, _y, z) => Math.sin(Math.atan2(z, x) * 20) > 0 ? 0.72 : 1);
        b.add(coll, "metal.dark", { p: [0, h, 0] });
        b.add(lathe([[0, 0], [0.011, 0], [0.011, 6e-3], [0, 6e-3]], 16, 40), metal, { p: [0.043, h * 0.85, -0.01], r: [0, 0, -0.8] });
        const capG = lathe([[0, 0], [0.0135, 0], [0.0135, 0.011], [0.011, 0.014], [0, 0.0145]], 12, 40);
        tint(capG, (x, _y, z) => Math.sin(Math.atan2(z, x) * 18) > 0 ? 0.7 : 1);
        b.add(capG, "metal.dark", { p: [0.0466, h * 0.85 + 35e-4, -0.01], r: [0, 0, -0.8] });
      }
      if (lh) {
        const hp = [
          [0, h * 0.86, -r * 0.6],
          [0, h * 0.97, -r * 0.62 - 0.026],
          [0, h * 0.84, -r - 0.048],
          [0, h * 0.5, -r - 0.054],
          [0, h * 0.24, -r - 0.034],
          [0, h * 0.16, -r + 2e-3]
        ];
        b.add(sweep(hp, () => [78e-4, 36e-4], { seg: 20, radial: 6, caps: true, up: [1, 0, 0] }), metal);
        b.add(cbox(0.022, 0.018, 4e-3, 12e-4), seam, { p: [0, hp[5][1] + 2e-3, -r + 4e-4] });
        b.add(cbox(0.022, 4e-3, 0.02, 12e-4), seam, { p: [0, h * 0.86 + 2e-3, -r * 0.62 - 2e-3], r: [-0.62, 0, 0] });
        for (const s of [-1, 1]) b.add(sphere(19e-4, 6, 4), "metal.dark", { p: [s * 75e-4, hp[5][1] + 2e-3, -r - 18e-4] });
        b.mark("grip", [0, h * 0.55, -r - 0.054], GRIP);
      } else {
        const hp = [
          [0, h * 0.74, -r * 0.62],
          [0, h * 0.9, -r * 0.86 - 0.018],
          [0, h * 0.62, -r - 0.04],
          [0, h * 0.3, -r - 0.034],
          [0, h * 0.16, -r - 0.012],
          [0, h * 0.2, -r * 0.88]
        ];
        b.add(sweep(hp, (t) => [48e-4 * (1 - 0.12 * Math.sin(PI * t)), 6e-3 * (1 - 0.1 * Math.sin(PI * t))], { seg: 26, radial: 10, caps: true, up: [1, 0, 0] }), metal);
        b.mark("grip", [0, h * 0.5, -r - 0.039], gripRot([0, 1, 0.2], [0, 0, 1]));
      }
      b.mark("inside", [0, h * 0.4, 0]);
    }
  },
  // ---------------------------------------------------------------- keys
  keys: {
    desc: "Keys, bow down / tip up: car key fob (symbol buttons, laser-track blade, ring on a corner lug), 12 cm iron skeleton key with a ribbon, two house keys (brass + chrome) on a split ring held up by a standing leather tag, or an access badge hanging from a clip and strap on its top edge",
    category: "tools",
    tags: ["key", "keys", "car key", "fob", "skeleton key", "escape room", "keycard", "access card", "unlock", "door"],
    variants: ["carFob", "iron", "brass", "keycard"],
    slots: { metal: "metal.chrome", body: "plastic.dark", accent: "paint.primary", tag: "leather" },
    anchors: ["grip", "tip"],
    tool: { shape: "compact", forward: [0, 1, 0] },
    heroScale: 2,
    gallery: { iron: { variant: "iron" }, brass: { variant: "brass" }, keycard: { variant: "keycard" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      if (v === "iron") {
        const iron = c.m("metal", "metal.iron");
        const worn = colorMat(9407362, "iron");
        b.add(torus(0.0148, 42e-4, 8, 30).scale(1, 1.18, 1), iron, { p: [0, 0.0226, 0] });
        b.add(cyl(45e-4, 0.08, 12), iron, { p: [0, 0.04, 0] });
        for (const y of [0.041, 0.047]) b.add(lathe([[45e-4, 0], [65e-4, 15e-4], [65e-4, 35e-4], [45e-4, 5e-3]], 12, 40), worn, { p: [0, y, 0] });
        b.add(sphere(48e-4, 10, 6), worn, { p: [0, 0.12, 0] });
        const rib = M(c.slot("accent"), "cloth");
        const wx = -0.0148;
        const wy = 0.026;
        b.add(torus(6e-3, 17e-4, 6, 16).scale(1, 1, 0.75), rib, { p: [wx, wy, 0], r: [PI / 2, 0, 0] });
        b.add(sphere(42e-4, 10, 8).scale(1.1, 0.9, 1), rib, { p: [wx - 62e-4, wy - 1e-3, 0] });
        const tail = (pts) => b.add(sweep(pts, (t) => [34e-4 * (1 + 0.25 * t), 7e-4], { seg: 18, radial: 6, caps: true, up: [1, 0, 1] }), rib);
        tail([[wx - 66e-4, wy - 2e-3, 1e-3], [wx - 0.011, wy - 0.012, 7e-3], [wx - 0.016, 6e-3, 0.013], [wx - 0.023, 12e-4, 0.019]]);
        tail([[wx - 62e-4, wy - 3e-3, -1e-3], [wx - 8e-3, wy - 0.013, -6e-3], [wx - 6e-3, 6e-3, -0.012], [wx - 5e-4, 12e-4, -0.019]]);
        const bit = roundShape(
          [
            [0, 0],
            [0.0195, 0],
            [0.0195, 42e-4],
            [0.0145, 42e-4],
            [0.0145, 68e-4],
            [0.0195, 68e-4],
            [0.0195, 92e-4],
            [9e-3, 92e-4],
            [9e-3, 0.0118],
            [0.0195, 0.0118],
            [0.0195, 0.0152],
            [0.0155, 0.0152],
            [0.0155, 0.0172],
            [0.0195, 0.0172],
            [0.0195, 0.0205],
            [0, 0.0205]
          ],
          6e-4,
          1
        );
        b.add(extrude(bit, 35e-4, { bevel: 6e-4, bevelSegs: 1 }), worn, { p: [2e-3, 0.0955, 0] });
        b.mark("grip", [0, 0.0226, 0], GRIP);
        b.mark("tip", [0, 0.124, 0]);
        return;
      }
      if (v === "keycard") {
        const W = 0.054;
        const H = 0.086;
        b.add(rbox(W, H, 22e-4, 1e-3), c.m("body", "plastic.white"), { p: [0, H / 2, 0] });
        b.add(rbox(W - 2e-3, 0.024, 8e-4, 3e-4), c.m("accent"), { p: [0, H - 0.019, 12e-4] });
        b.add(rbox(0.012, 28e-4, 6e-4, 2e-4), "paint.white", { p: [-0.012, H - 0.02, 18e-4] });
        b.add(rbox(0.02, 28e-4, 6e-4, 2e-4), "paint.white", { p: [6e-3, H - 0.02, 18e-4] });
        const py = H * 0.47;
        b.add(rbox(0.022, 0.027, 8e-4, 3e-4), colorMat(12375270, "matte"), { p: [-0.012, py, 12e-4] });
        b.add(sphere(82e-4, 14, 8).scale(1, 0.55, 0.12), "paint.dark", { p: [-0.012, py - 88e-4, 16e-4] });
        b.add(sphere(45e-4, 12, 8).scale(0.9, 1.1, 0.16), "skin.light", { p: [-0.012, py + 15e-4, 17e-4] });
        b.add(sphere(49e-4, 12, 8).scale(0.95, 0.62, 0.14), "hair.brown", { p: [-0.012, py + 52e-4, 18e-4] });
        for (let i = 0; i < 3; i++) b.add(rbox(i ? 0.014 : 0.018, 28e-4, 8e-4, 3e-4), "paint.dark", { p: [0.013 - (i ? 2e-3 : 0), py + 8e-3 - i * 7e-3, 12e-4] });
        b.add(rbox(0.011, 9e-3, 8e-4, 3e-4), "metal.gold", { p: [0.013, 0.014, 12e-4] });
        b.add(rbox(W - 2e-3, 9e-3, 8e-4, 3e-4), "paint.dark", { p: [0, 0.022, -12e-4] });
        b.add(rbox(0.014, 4e-3, 28e-4, 1e-3), c.m("metal"), { p: [0, H - 4e-3, 0] });
        b.add(rbox(6e-3, 0.012, 45e-4, 15e-4), c.m("metal"), { p: [0, H + 4e-3, 0] });
        b.add(rbox(0.012, 0.02, 4e-3, 18e-4), c.m("accent"), { p: [0, H + 0.017, 0] });
        b.add(sphere(26e-4, 8, 6), "glow.ok", { p: [0.021, H - 0.019, 18e-4] });
        b.mark("grip", [0, H * 0.35, 0], GRIP);
        b.mark("tip", [0, H, 0]);
        return;
      }
      const brass = v === "brass";
      const metal = brass ? c.m("metal", "metal.brass") : c.m("metal");
      if (brass) {
        const d = 0.014 + 0.034;
        const RR = 0.011;
        const RW = 18e-4;
        const ringY = 0.0305 + 0.034 + RW - RR;
        b.add(torus(RR, RW, 6, 28), "metal.chrome", { p: [0, ringY, 0], r: [0, PI / 2 - 0.5, 0] });
        const bowShape = (round) => {
          const s = round ? roundShape(
            [
              [-0.0125, 0.018],
              [0.0125, 0.018],
              [0.0135, 0.036],
              [4e-3, 0.044],
              [-4e-3, 0.044],
              [-0.0135, 0.036]
            ],
            [6e-3, 6e-3, 8e-3, 2e-3, 2e-3, 8e-3],
            5
          ) : roundShape(
            [
              [-0.012, 0.017],
              [0.012, 0.017],
              [0.012, 0.037],
              [5e-3, 0.044],
              [-5e-3, 0.044],
              [-0.012, 0.037]
            ],
            [4e-3, 4e-3, 3e-3, 2e-3, 2e-3, 3e-3],
            4
          );
          s.holes.push(roundShape([[-3e-3, 0.021], [3e-3, 0.021], [3e-3, 0.027], [-3e-3, 0.027]], 29e-4, 4));
          return s;
        };
        const key = (k, look, round, cuts, z) => {
          k.add(extrude(bowShape(round), 25e-4, { bevel: 7e-4, bevelSegs: 1 }), look, { p: [0, -45e-4 + d, z] });
          const bl = roundShape(keyBladeShape(0.036, 85e-4, cuts), 9e-4, 2);
          k.add(extrude(bl, 18e-4, { bevel: 3e-4, bevelSegs: 1 }), look, { p: [-35e-4, 0.039 + d, z] });
          for (const s of [-1, 1])
            k.add(
              surface(1, 8, (u, w) => [-23e-4 + (s > 0 ? u : 1 - u) * 14e-4, 0.042 + d + w * 0.026, z + s * 125e-5]),
              "metal.dark"
            );
        };
        key(b, metal, true, [0.35, 0.6, 0.25, 0.55, 0.4, 0.2], 22e-4);
        const hy = 0.024 - 45e-4 + d;
        key(b.at({ p: [0, hy, 0], r: [0, 0, -0.42] }).at({ p: [0, -hy, 0] }), "metal.chrome", false, [0.2, 0.5, 0.65, 0.3, 0.45, 0.6], -26e-4);
        const ey = ringY - RR;
        const tagH = ey + 5e-3 - 12e-4;
        b.add(rbox(0.022, tagH, 3e-3, 35e-4), c.m("tag"), { p: [0, ey + 5e-3 - tagH / 2, 0] });
        b.add(rbox(0.016, tagH - 0.014, 6e-4, 25e-4), M(c.slot("tag"), "matte"), { p: [0, ey + 5e-3 - tagH / 2 - 4e-3, 17e-4] });
        for (const z of [-16e-4, 16e-4]) b.add(torus(34e-4, 9e-4, 5, 12), "metal.brass", { p: [0, ey, z] });
        b.mark("grip", [0, 0.03 + d, 0], GRIP);
        b.mark("tip", [8e-4, 0.075 + d, 22e-4]);
        return;
      }
      const FY = 0.026;
      const fob = roundShape(
        [
          [-0.016, 0],
          [0.016, 0],
          [0.019, 0.04],
          [0.012, 0.058],
          [-0.012, 0.058],
          [-0.019, 0.04]
        ],
        [0.01, 0.01, 0.012, 8e-3, 8e-3, 0.012],
        5
      );
      b.add(extrude(fob, 0.011, { bevel: 35e-4, bevelSegs: 3, curveSegs: 6 }), c.m("body"), { p: [0, FY, 0] });
      const sym = M("plastic.grey", "matte");
      for (let i = 0; i < 3; i++) {
        const by = FY + 0.012 + i * 0.0115;
        b.add(zlathe([[0, 0], [45e-4, 0], [45e-4, 12e-4], [0, 22e-4]], 14, 50), "rubber.black", { p: [0, by, 9e-3] });
        const zs = 0.0111;
        if (i === 0) {
          b.add(cbox(5e-3, 13e-4, 7e-4, 2e-4), sym, { p: [0, by - 6e-4, zs] });
          b.add(cbox(3e-3, 12e-4, 7e-4, 2e-4), sym, { p: [-4e-4, by + 7e-4, zs] });
        } else {
          b.add(cbox(34e-4, 26e-4, 7e-4, 3e-4), sym, { p: [0, by - 8e-4, zs] });
          b.add(torus(11e-4, 35e-5, 4, 10, PI), sym, { p: [i === 1 ? 11e-4 : 0, by + 6e-4 + (i === 1 ? 4e-4 : 0), zs] });
        }
      }
      b.add(zcyl(42e-4, 12e-4, 16), "metal.chrome", { p: [0, FY + 0.048, 92e-4] });
      b.add(zcyl(16e-4, 1e-3, 8), c.m("accent"), { p: [0, FY + 0.048, 99e-4] });
      b.add(rbox(9e-3, 8e-3, 55e-4, 25e-4), c.m("body"), { p: [-0.0175, FY + 15e-4, 0] });
      b.add(torus(0.011, 18e-4, 6, 28), "metal.chrome", { p: [-0.0195, FY - 0.0105, 0], r: [0, PI / 2 - 0.65, 0] });
      b.add(rbox(0.012, 8e-3, 7e-3, 2e-3), "metal.chrome", { p: [0, FY + 0.061, 0] });
      const kb = roundShape(
        [
          [-4e-3, 0],
          [4e-3, 0],
          [4e-3, 0.044],
          [0, 0.05],
          [-4e-3, 0.046]
        ],
        8e-4,
        2
      );
      b.add(extrude(kb, 24e-4, { bevel: 4e-4, bevelSegs: 1 }), metal, { p: [0, FY + 0.064, 0] });
      const wave = (w) => 12e-4 * Math.sin(w * PI * 3);
      for (const s of [-1, 1])
        b.add(
          surface(1, 24, (u, w) => {
            const x = wave(w) + (s > 0 ? u - 0.5 : 0.5 - u) * 22e-4;
            return [x, FY + 0.068 + w * 0.036, s * 163e-5];
          }),
          "metal.dark"
        );
      b.mark("grip", [0, FY + 0.028, 0], GRIP);
      b.mark("tip", [0, FY + 0.114, 0]);
    }
  },
  // ---------------------------------------------------------------- pin cushion
  pinCushion: {
    desc: 'Tomato pin cushion, 0.1 m: lobed fabric cushion in a turned wooden cup with a felt leaf cap, colourful pin heads and one removable pin (part "pin" with grip / tip)',
    category: "tools",
    tags: ["pins", "pin cushion", "sewing", "tailor", "needle", "craft", "fitting"],
    slots: { cushion: "food.cherry", leaf: "food.greens", cup: "wood.light", pins: "metal.chrome", heads: "paint.accent" },
    anchors: ["tip", "grip", "top"],
    tool: { shape: "compact", forward: [0, 1, 0] },
    heroScale: 1.8,
    build(c) {
      const b = c.b;
      const cup = vessel(b, { profile: "bowl", h: 0.03, r: 0.046, look: c.m("cup"), wall: 5e-3 });
      const cy = cup.floorY;
      const R = 0.043;
      const cush = lathe(
        Array.from({ length: 11 }, (_, i) => {
          const a = -PI / 2 + i / 10 * PI;
          return [Math.max(0, Math.cos(a) * R), (Math.sin(a) * 0.5 + 0.5) * R * 1.25];
        }),
        24,
        60
      );
      const pos = cush.getAttribute("position");
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const z = pos.getZ(i);
        const k = 1 - 0.06 * Math.pow(Math.abs(Math.cos(Math.atan2(z, x) * 4)), 6);
        pos.setXYZ(i, x * k, pos.getY(i), z * k);
      }
      cush.computeVertexNormals();
      const cushLook = M(c.slot("cushion"), "cloth");
      b.add(cush, cushLook, { p: [0, cy - 4e-3, 0] });
      const topY = cy - 4e-3 + R * 1.25;
      for (let k = 0; k < 8; k++) {
        const a = k / 8 * TAU + PI / 8;
        const seam = [];
        for (let i = 0; i <= 6; i++) {
          const t = 0.15 + i / 6 * 0.55;
          const ang = PI / 2 - t * PI * 0.5;
          seam.push([Math.cos(a) * Math.cos(ang) * R * 0.955, cy - 4e-3 + (Math.sin(ang) * 0.5 + 0.5) * R * 1.25, Math.sin(a) * Math.cos(ang) * R * 0.955]);
        }
        b.add(sweep(seam, 12e-4, { seg: 6, radial: 3 }), cushLook);
      }
      const leaf = M(c.slot("leaf"), "cloth");
      const calyx = extrude(starShape(0.022, 7e-3, 6), 2e-3, { bevel: 8e-4, bevelSegs: 1, curveSegs: 2, steps: 1 }).rotateX(-PI / 2);
      const cp = calyx.getAttribute("position");
      for (let i = 0; i < cp.count; i++) {
        const rho = Math.min(R * 0.98, Math.hypot(cp.getX(i), cp.getZ(i)) * 1.04);
        cp.setY(i, cp.getY(i) - R * 0.625 * (1 - Math.sqrt(1 - Math.pow(rho / R, 2))));
      }
      calyx.computeVertexNormals();
      b.add(calyx, leaf, { p: [0, topY - 11e-4, 0] });
      b.add(cyl(28e-4, 0.012, 8, 22e-4), leaf, { p: [0, topY, 0] });
      const heads = [c.m("heads"), "paint.secondary", "paint.primary", "paint.white"];
      for (let i = 0; i < 9; i++) {
        const a = i * 2.39996;
        const el = 0.35 + i % 3 * 0.22;
        const n = [Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)];
        const sp = [n[0] * R * 0.72, cy - 4e-3 + R * 0.625 + n[1] * R * 0.46, n[2] * R * 0.72];
        const tilt = [n[0] * 0.9, n[1] + 0.25, n[2] * 0.9];
        const L = 0.026;
        const len = Math.hypot(tilt[0], tilt[1], tilt[2]);
        const e = [sp[0] + tilt[0] / len * L, sp[1] + tilt[1] / len * L, sp[2] + tilt[2] / len * L];
        b.add(rod(sp, e, 7e-4, 7e-4, 5), c.m("pins"));
        b.add(sphere(32e-4, 6, 4), heads[i % heads.length], { p: e });
      }
      const pin = b.part("pin", { p: [0.012, topY - 0.012, 6e-3] });
      pin.add(cyl(7e-4, 0.034, 6), c.m("pins"));
      pin.add(sphere(42e-4, 10, 8), "paint.primary", { p: [0, 0.034, 0] });
      pin.mark("grip", [0, 0.034, 0], GRIP);
      pin.mark("tip", [0, 0, 0], [PI / 2, 0, 0]);
      b.mark("top", [0, topY, 0]);
    }
  },
  // ---------------------------------------------------------------- dart / balloon pin
  dartPin: {
    desc: "Dart (0.12 m: long bright steel point, knurled tungsten barrel, shaft, four flights) or a balloon hat pin (0.12 m, 2.2 cm lilac pearl head in a gold filigree cap, slim 1.8 mm pin); point up",
    category: "game",
    tags: ["dart", "pin", "balloon", "pop", "throw", "darts", "hat pin", "needle"],
    variants: ["dart", "hatPin"],
    slots: { point: "metal.steel", barrel: "metal.brushed", shaft: "plastic.dark", flight: "plastic.primary", head: "paint.white" },
    anchors: ["grip", "tip"],
    tool: { shape: "stick", forward: [0, 1, 0] },
    heroScale: 2,
    gallery: { hatPin: { variant: "hatPin" } },
    build(c) {
      const b = c.b;
      if (c.variant === "hatPin") {
        const pr = 0.011;
        const pearl = sphere(pr, 18, 14);
        tint(pearl, (x, y, z) => 0.82 + 0.18 * Math.sin(y * 260 + Math.atan2(z, x) * 2));
        b.add(pearl, c.overridden("head") ? M(c.slot("head"), "gloss") : colorMat(14261224, "gloss"), { p: [0, pr, 0] });
        const capPts = [[(pr - 4e-4) * Math.sin(1.05), pr + (pr - 4e-4) * Math.cos(1.05)]];
        for (let i = 0; i <= 6; i++) {
          const th = 1.05 * (1 - i / 6);
          capPts.push([(pr + 7e-4) * Math.sin(th), pr + (pr + 7e-4) * Math.cos(th)]);
        }
        capPts[capPts.length - 1][0] = 0;
        b.add(lathe(capPts, 20, 50), "metal.gold");
        for (let k = 0; k < 8; k++) {
          const a = k / 8 * TAU;
          const rr = (pr + 6e-4) * Math.sin(1.05);
          b.add(sphere(11e-4, 6, 4), "metal.gold", { p: [Math.cos(a) * rr, pr + (pr + 6e-4) * Math.cos(1.05), Math.sin(a) * rr] });
        }
        const cy0 = pr * 2;
        b.add(lathe([[16e-4, -6e-4], [26e-4, 0], [28e-4, 25e-4], [18e-4, 4e-3], [9e-4, 42e-4]], 12, 40), "metal.gold", { p: [0, cy0, 0] });
        b.add(sweep([[0, cy0 + 2e-3, 0], [0, 0.115, 0]], (t) => 9e-4 * (1 - 0.8 * Math.pow(t, 10)), { seg: 24, radial: 10, caps: [true, "round"] }), "metal.chrome");
        b.mark("grip", [0, pr, 0], GRIP);
        b.mark("tip", [0, 0.116, 0]);
        return;
      }
      const fl = roundShape(
        [
          [12e-4, 0],
          [0.016, 6e-3],
          [0.017, 0.028],
          [12e-4, 0.042]
        ],
        [5e-4, 2e-3, 2e-3, 5e-4],
        2
      );
      for (let k = 0; k < 4; k++) {
        const F = b.at({ r: [0, k * PI / 2 + PI / 4, 0] });
        F.add(extrude(fl, 7e-4, { bevel: 15e-5, bevelSegs: 1, curveSegs: 2 }), c.m("flight"));
        F.add(rod([0.0161, 62e-4, 0], [0.0171, 0.0278, 0], 7e-4, 7e-4, 4), "paint.white");
      }
      b.add(cyl(26e-4, 0.046, 12), c.m("shaft"));
      b.add(lathe([[26e-4, 0], [36e-4, 6e-4], [36e-4, 34e-4], [26e-4, 4e-3]], 14, 40), "metal.chrome", { p: [0, 0.0395, 0] });
      b.add(lathe([[26e-4, 0], [31e-4, 5e-4], [31e-4, 25e-4], [29e-4, 3e-3]], 12, 40), c.m("shaft"), { p: [0, 0.0435, 0] });
      b.add(lathe([[23e-4, 0], [29e-4, 5e-4], [29e-4, 15e-4], [23e-4, 2e-3]], 12, 40), "metal.chrome", { p: [0, 5e-4, 0] });
      const bar = lathe([[28e-4, 0], [42e-4, 6e-3], [46e-4, 0.02], [44e-4, 0.036], [3e-3, 0.046], [16e-4, 0.05], [0, 0.0502]], 16, 40);
      b.add(bar, c.m("barrel"), { p: [0, 0.046, 0] });
      for (let i = 0; i < 6; i++) {
        const y = 0.058 + i * 42e-4;
        b.add(lathe([[4e-3, -12e-4], [49e-4, -6e-4], [49e-4, 6e-4], [4e-3, 12e-4]], 16, 30), "metal.dark", { p: [0, y, 0] });
      }
      b.add(lathe([[4e-3, 0], [47e-4, 1e-3], [47e-4, 5e-3], [31e-4, 6e-3]], 16, 30), c.m("flight"), { p: [0, 0.084, 0] });
      b.add(sweep([[0, 0.094, 0], [0, 0.12, 0]], (t) => 15e-4 * (1 - 0.88 * Math.pow(t, 4)), { seg: 10, radial: 10, caps: [false, "round"] }), "metal.chrome");
      b.mark("grip", [0, 0.07, 0], GRIP);
      b.mark("tip", [0, 0.121, 0]);
    }
  },
  // ---------------------------------------------------------------- fishing rod
  fishingRod: {
    desc: "Fishing rod standing upright, tip flexed towards +Z: 2.1 m spinning rod (cork grips, reel seat, oversized spinning reel with bail and crank, five big chrome guides) or a 2.4 m bamboo cane pole with dark node rings; 4 mm hi-vis line with a red-white bobber, split shot and barbed hook; line-length state",
    category: "sports",
    tags: ["fishing", "rod", "reel", "bobber", "angling", "pole", "fish", "line", "cast"],
    variants: ["spinning", "bamboo"],
    slots: { blank: "paint.dark", grip: "paper.kraft", reel: "metal.dark", accent: "paint.primary", bobber: "paint.primary", line: "paint.white" },
    anchors: ["grip", "grip2", "tip", "line", "bobber"],
    tool: { shape: "stick", forward: [0, 1, 0], twoHanded: "grip2" },
    budget: "medium",
    heroScale: 1.3,
    states: {
      line: {
        desc: "line out below the tip in metres (0.05..1.5)",
        default: 0.6,
        range: [0.05, 1.5],
        apply: (obj, v) => {
          const L = Number(v);
          const ln = obj.getObjectByName("fishLine");
          if (ln) ln.scale.y = L;
          const bob = obj.getObjectByName("bobber");
          if (bob && ln) bob.position.y = ln.position.y - L;
        }
      }
    },
    gallery: { bamboo: { variant: "bamboo", state: { line: 1.1 } } },
    build(c) {
      const b = c.b;
      const bamboo = c.variant === "bamboo";
      const L = bamboo ? 2.4 : 2.1;
      const y0 = bamboo ? 0.6 : 0.8;
      const bend = bamboo ? 0.2 : 0.16;
      const zAt = (y) => y <= y0 ? 0 : bend * Math.pow((y - y0) / (L - y0), 2);
      const path = [];
      for (let i = 0; i <= 12; i++) {
        const y = L * i / 12;
        path.push([0, y, zAt(y)]);
      }
      const tipP = [0, L, zAt(L)];
      const lineLook = c.overridden("line") ? c.m("line") : colorMat(15004986, "satin");
      if (bamboo) {
        const caneLook = c.m("blank", "bamboo");
        const cane = sweep(path, (t) => 0.0145 * (1 - 0.68 * t), { seg: 48, radial: 9, caps: ["round", "round"] });
        const NODE = 0.27;
        tint(cane, (_x, y) => {
          const f = y % NODE / NODE;
          return f < 0.05 || f > 0.95 ? 0.5 : 0.84 + 0.16 * f;
        });
        b.add(cane, caneLook);
        const nodeLook = c.overridden("blank") ? caneLook : colorMat(5125140, "satin");
        for (let y = NODE; y < L - 0.1; y += NODE) {
          const r = 0.0145 * (1 - 0.68 * (y / L));
          b.add(torus(r * 1.02, r * 0.4, 8, 16).scale(1, 1, 0.75), nodeLook, { p: [0, y, zAt(y)], r: [PI / 2, 0, 0] });
        }
        const tr0 = 0.0145 * 0.32;
        const tw = helix(tr0 + 8e-4, 0.05, 12, 80).map(([x, y, z]) => [x, y + L - 0.062, z + zAt(L - 0.03)]);
        b.add(sweep(tw, 13e-4, { seg: 80, radial: 6, caps: true }), c.m("accent", "fabric.accent"));
        b.add(sweep(helix(0.0158, 0.36, 22, 154).map(([x, y, z]) => [x, y + 0.06, z]), 23e-4, { seg: 154, radial: 6, caps: true }), c.m("accent", "fabric.accent"));
        b.add(rbox(8e-3, 0.012, 0.02, 3e-3), "wood.dark", { p: [0, 0.48, 0.016] });
        b.add(rbox(8e-3, 0.012, 0.02, 3e-3), "wood.dark", { p: [0, 0.62, 0.016] });
        b.add(rod([0, 0.48, 0.026], [0, 0.62, 0.026], 26e-4), lineLook);
        b.add(torus(45e-4, 15e-4, 6, 12), "metal.steel", { p: [0, L - 4e-3, zAt(L) + 45e-4], r: [0, PI / 2, 0] });
        b.mark("grip", [0, 0.2, 0], GRIP);
        b.mark("grip2", [0, 0.75, 0], GRIP);
      } else {
        const cork = c.overridden("grip") ? M(c.slot("grip"), "matte") : colorMat(14465934, "matte");
        const corkTint = (x, y, z) => 0.86 + 0.14 * Math.sin(x * 2100) * Math.sin(y * 1500 + z * 1900);
        b.add(lathe([[0, 0], [0.0135, 0], [0.015, 6e-3], [0.014, 0.022], [0.013, 0.026]], 16, 40), "rubber.black");
        const rear = lathe([[0.013, 0.026], [0.0132, 0.03], [0.0136, 0.17], [0.0124, 0.27], [0.0112, 0.28]], 24, 40);
        b.add(tint(rear, corkTint), cork);
        const reel = c.m("reel");
        b.add(lathe([[0.0112, 0.28], [0.012, 0.284], [0.012, 0.3], [0.0104, 0.304], [0.0104, 0.38], [0.0122, 0.385], [0.0122, 0.4], [0.011, 0.404]], 16, 40), reel);
        const fore = lathe([[0.011, 0.404], [0.0126, 0.414], [0.012, 0.48], [95e-4, 0.5], [86e-4, 0.5]], 24, 40);
        b.add(tint(fore, corkTint), cork);
        const tR = (y) => 95e-4 - 6e-3 * ((y - 0.48) / (L - 0.48));
        b.add(sweep(path.filter((p) => p[1] >= 0.48), (t) => 95e-4 - 6e-3 * t, { seg: 48, radial: 14, caps: [true, "round"] }), c.m("blank"));
        b.add(lathe([[86e-4, 0.49], [99e-4, 0.495], [99e-4, 0.53], [86e-4, 0.535]], 14, 30), c.m("accent"));
        const gys = [0.84, 1.18, 1.46, 1.7, 1.9];
        gys.forEach((gy, i) => {
          const r = 0.024 * (1 - i * 0.15);
          const z = zAt(gy);
          const tr = tR(gy);
          const so = tr + r + 6e-3;
          b.add(torus(r, 28e-4, 8, 18), "metal.chrome", { p: [0, gy, z + so] });
          b.add(rod([0, gy - 0.018, z + tr * 0.8], [0, gy, z + so - r], 2e-3, 2e-3, 6), "metal.chrome");
          b.add(rod([0, gy + 0.018, z + tr * 0.8], [0, gy, z + so - r], 2e-3, 2e-3, 6), "metal.chrome");
          b.add(cyl(tr * 1.3, 0.042, 12), c.m("accent"), { p: [0, gy - 0.021, z] });
        });
        b.add(torus(48e-4, 18e-4, 6, 12), "metal.chrome", { p: [0, L, zAt(L) + 6e-3] });
        const rb = b.at({ p: [0, 0.335, 0], s: [1.45, 1.45, 1.45] });
        const RY = 0;
        const RZ = 0.06;
        rb.add(rbox(7e-3, 0.05, 6e-3, 25e-4), reel, { p: [0, RY + 8e-3, 85e-4] });
        rb.add(rbox(9e-3, 0.012, 0.046, 4e-3), reel, { p: [0, RY - 0.01, 0.033], r: [0.15, 0, 0] });
        rb.add(ellipsoid(0.02, 0.024, 0.019, 16, 12), reel, { p: [0, RY - 0.028, RZ] });
        rb.add(lathe([[6e-3, -0.018], [0.024, -0.012], [0.028, 0], [0.026, 4e-3]], 24, 40), reel, { p: [0, RY - 2e-3, RZ] });
        const spool = lathe([[0.012, 0], [0.028, 2e-3], [0.03, 6e-3], [0.03, 8e-3], [0.026, 9e-3], [0.026, 0.026], [0.03, 0.028], [0.03, 0.031], [0.022, 0.035], [8e-3, 0.037], [0, 0.038]], 28, 40);
        rb.add(spool, c.overridden("reel") ? "metal.chrome" : "metal.gold", { p: [0, RY + 2e-3, RZ] });
        rb.add(lathe([[0.0259, 9e-3], [0.0285, 0.011], [0.0285, 0.025], [0.0259, 0.026]], 28, 30), lineLook, { p: [0, RY + 2e-3, RZ] });
        rb.add(cyl(6e-3, 6e-3, 12), c.m("accent"), { p: [0, RY + 0.039, RZ] });
        const bail = [];
        for (let i = 0; i <= 12; i++) {
          const a = PI * (i / 12);
          bail.push([Math.cos(a) * 0.034, RY + 6e-3 + Math.sin(a) * 0.012, RZ + Math.sin(a) * 0.036]);
        }
        rb.add(sweep(bail, 18e-4, { seg: 24, radial: 6 }), "metal.chrome");
        for (const sx of [-1, 1]) rb.add(rod([sx * 0.026, RY - 4e-3, RZ], [sx * 0.034, RY + 6e-3, RZ], 26e-4, 2e-3, 6), reel);
        const crank = rb.part("crank", { p: [0.02, RY - 0.028, RZ] });
        crank.add(xcyl(7e-3, 8e-3, 14), "metal.chrome", { p: [4e-3, 0, 0] });
        crank.add(rod([8e-3, 0, 0], [0.012, -0.046, 0], 3e-3, 25e-4, 6), "metal.chrome");
        crank.add(lathe([[0, 0], [6e-3, 0], [75e-4, 8e-3], [65e-4, 0.017], [0, 0.018]], 12, 40).rotateZ(-PI / 2), "plastic.dark", { p: [0.012, -0.046, 0] });
        crank.mark("grip2", [0.02, -0.046, 0], gripRot([1, 0, 0], [0, 1, 0]));
        b.mark("grip", [0, 0.18, 0], GRIP);
      }
      b.mark("tip", tipP);
      const lineTop = [0, L - 4e-3, zAt(L) + 6e-3];
      b.mark("line", lineTop);
      const ln = b.part("fishLine", { p: lineTop });
      ln.add(cyl(2e-3, 1, 8).translate(0, -1, 0), lineLook);
      const BR = 0.034;
      const bob = b.part("bobber", { p: [lineTop[0], lineTop[1] - 0.6, lineTop[2]] });
      bob.add(sphere(BR, 18, 12), c.m("bobber"), { p: [0, -BR - 0.012, 0] });
      bob.add(sphere(BR * 1.01, 18, 12), "paint.white", { s: [1, 0.55, 1], p: [0, -BR * 1.45 - 0.012, 0] });
      bob.add(cyl(32e-4, 0.014, 8), c.m("bobber"), { p: [0, -0.014, 0] });
      bob.add(cyl(14e-4, 0.094, 6), lineLook, { p: [0, -0.172, 0] });
      bob.add(sphere(65e-4, 10, 8), "metal.dark", { p: [0, -0.112, 0] });
      bob.add(torus(3e-3, 12e-4, 5, 10), "metal.steel", { p: [0, -0.174, 0], r: [0, PI / 2, 0] });
      bob.add(sweep([[0, -0.177, 0], [0, -0.2, 0], [6e-3, -0.212, 0], [0.015, -0.208, 0], [0.018, -0.196, 0], [0.016, -0.186, 0]], 17e-4, { seg: 16, radial: 6, caps: true }), "metal.steel");
      bob.add(rod([0.016, -0.186, 0], [0.0125, -0.192, 0], 16e-4, 3e-4, 6), "metal.steel");
      bob.mark("bobber", [0, -BR - 0.012, 0]);
    }
  },
  // ---------------------------------------------------------------- ski poles
  skiPoles: {
    desc: "Ski pole, 1.2 m, tip down (grip anchor +Y points down the shaft): aluminium shaft with a coloured graphic, moulded grip with a strap loop, powder basket and a carbide tip; single or a pair (grip2 / tip2)",
    category: "sports",
    tags: ["ski", "ski pole", "poles", "slalom", "snow", "winter", "trekking"],
    variants: ["single", "pair"],
    slots: { shaft: "metal.brushed", graphic: "paint.primary", grip: "rubber.black", strap: "fabric.accent", basket: "plastic.dark" },
    anchors: ["grip", "tip"],
    tool: { shape: "stick", forward: [0, -1, 0] },
    gallery: { pair: { variant: "pair" } },
    build(c) {
      const pole = (b, gripName, tipName) => {
        const L = 1.2;
        b.add(lathe([[0, 0], [25e-4, 4e-3], [4e-3, 0.02], [7e-3, 0.03], [72e-4, 0.07], [62e-4, 0.08]], 10, 40), "metal.steel");
        b.add(lathe([[4e-3, 0.018], [75e-4, 0.03], [78e-4, 0.075], [65e-4, 0.085]], 12, 40), c.m("basket"));
        b.add(lathe([[62e-4, 0.086], [0.016, 0.092], [0.018, 0.1], [8e-3, 0.106], [62e-4, 0.108]], 14, 40), c.m("basket"));
        b.add(torus(0.042, 45e-4, 6, 26), c.m("basket"), { p: [0, 0.095, 0], r: [PI / 2, 0, 0] });
        for (let k = 0; k < 4; k++) {
          const a = k / 4 * TAU + PI / 4;
          b.add(rod([Math.cos(a) * 0.016, 0.096, Math.sin(a) * 0.016], [Math.cos(a) * 0.04, 0.095, Math.sin(a) * 0.04], 25e-4, 22e-4, 5), c.m("basket"));
        }
        b.add(sweep([[0, 0.078, 0], [0, 0.5, 0], [0, 1.06, 0]], (t) => 65e-4 + 25e-4 * Math.min(1, t * 1.6), { seg: 24, radial: 14, caps: true }), c.m("shaft"));
        b.add(lathe([[905e-5, 0.62], [92e-4, 0.622], [92e-4, 0.92], [905e-5, 0.922]], 12, 30), c.m("graphic"));
        b.add(lathe([[92e-4, 0.78], [94e-4, 0.782], [94e-4, 0.8], [92e-4, 0.802]], 12, 30), "paint.white");
        const gp = [
          [92e-4, 1.04],
          [0.0145, 1.05],
          [0.016, 1.06]
        ];
        for (let i = 0; i < 4; i++) gp.push([0.0145, 1.075 + i * 0.022], [0.0162, 1.086 + i * 0.022]);
        gp.push([0.0172, 1.172], [0.019, 1.188], [0.016, 1.198], [0, L]);
        b.add(lathe(gp, 16, 40), c.m("grip"));
        b.add(
          sweep(
            [
              [0.012, 1.18, -4e-3],
              [0.03, 1.14, -0.012],
              [0.045, 1.06, -0.012],
              [0.03, 1, -8e-3],
              [0, 1, 0],
              [-0.025, 1.04, 0],
              [-0.012, 1.18, 0]
            ],
            () => [12e-4, 55e-4],
            { seg: 30, radial: 6, caps: true, up: [0, 0, 1] }
          ),
          M(c.slot("strap"), "cloth")
        );
        b.mark(gripName, [0, 1.12, 0], gripRot([0, -1, 0], [0, 0, 1]));
        b.mark(tipName, [0, 0, 0], aim([0, -1, 0]));
      };
      if (c.variant === "pair") {
        pole(c.b.at({ p: [-0.055, 0, 4e-3], r: [0.012, 0.35, 0.03] }), "grip", "tip");
        pole(c.b.at({ p: [0.055, 0, -4e-3], r: [-0.018, PI - 0.5, -0.026] }), "grip2", "tip2");
      } else pole(c.b, "grip", "tip");
    }
  },
  // ---------------------------------------------------------------- balance pole
  balancePole: {
    desc: 'Tightrope balance pole, 3.8 m along X, 5 cm thick, bowed with 11 cm dark-metal weighted end balls resting on the floor: red-white striped shaft, two 30 cm black tape-wrapped grip zones with brass ferrules; anchors grip / grip2 at the hands, endL / endR at the weights (the "ends")',
    category: "sports",
    tags: ["balance pole", "tightrope", "circus", "funambulist", "pole", "wire walk", "acrobat"],
    slots: { shaft: "paint.white", stripe: "paint.primary", grip: "rubber.black", ends: "metal.dark", collar: "metal.brass" },
    anchors: ["grip", "grip2", "endL", "endR"],
    tool: { shape: "stick", forward: [1, 0, 0], twoHanded: "grip2" },
    budget: "medium",
    heroScale: 1.2,
    build(c) {
      const b = c.b;
      const L = 3.6;
      const hx = L / 2;
      const er = 0.055;
      const sag = 0.13;
      const yAt = (x) => er + sag * (1 - Math.pow(x / hx, 2));
      const r = 0.026;
      const N = 18;
      const shaftM = c.m("shaft");
      const stripeM = c.m("stripe");
      const ratio = (k) => Math.min(4, stripeM.color[k] / Math.max(0.02, shaftM.color[k]));
      const red = [ratio("r"), ratio("g"), ratio("b")];
      const pts = [];
      for (let i = 0; i <= 36; i++) {
        const x = -hx + L * i / 36;
        pts.push([x, yAt(x), 0]);
      }
      const shaftG = sweep(pts, r, { seg: 120, radial: 16, caps: true });
      tint(shaftG, (x) => {
        if (Math.abs(x) < 0.03) return red;
        const i = Math.floor((x + hx) / (L / N));
        const mid = Math.abs(-hx + L * (i + 0.5) / N);
        return mid >= 0.55 && i % 2 ? red : 1;
      });
      b.add(shaftG, shaftM);
      const gripLook = M(c.slot("grip"), "matte");
      for (const s of [-1, 1]) {
        const gx = s * 0.36;
        const gpts = [];
        for (let k = 0; k <= 6; k++) {
          const x = gx - 0.15 + 0.3 * k / 6;
          gpts.push([x, yAt(x), 0]);
        }
        b.add(sweep(gpts, (t) => r * (1.12 + 0.05 * Math.max(0, Math.sin(t * PI * 22))), { seg: 44, radial: 12, caps: "round" }), gripLook);
        for (const e of [-1, 1]) {
          const fx = gx + e * 0.155;
          b.add(xcyl(r * 1.26, 0.014, 14), c.m("collar"), { p: [fx, yAt(fx), 0], r: [0, 0, Math.atan(-2 * sag * fx / (hx * hx))] });
        }
        const ex = s * hx;
        b.add(xcyl(r * 1.35, 0.04, 16), c.m("collar"), { p: [ex - s * 0.012, yAt(ex), 0], r: [0, 0, Math.atan(-2 * sag * ex / (hx * hx))] });
        b.add(sphere(er, 18, 12), c.m("ends"), { p: [ex + s * 0.045, er, 0] });
        b.add(torus(er * 0.72, 4e-3, 6, 22), c.m("collar"), { p: [ex + s * (0.045 + er * 0.69), er, 0], r: [0, PI / 2, 0] });
        b.mark(s < 0 ? "grip" : "grip2", [gx, yAt(gx), 0], gripRot([1, 0, 0], [0, 0, 1]));
        b.mark(s < 0 ? "endL" : "endR", [ex + s * 0.045, er, 0]);
      }
    }
  },
  // ---------------------------------------------------------------- climbing rope + carabiner
  climbingRope: {
    desc: 'Climbing rope coil (about 8 m of 11 mm kernmantle, 0.38 m across) with a whipped tail and a locking aluminium carabiner (anchor "clip")',
    category: "sports",
    tags: ["rope", "climbing", "carabiner", "harness", "clip", "zipline", "tree surgeon", "abseil", "coil"],
    slots: { rope: "fabric.accent", fleck: "fabric.dark", metal: "metal.brushed", gate: "paint.secondary" },
    anchors: ["grip", "clip"],
    tool: { shape: "compact", forward: [0, 0, 1] },
    budget: "medium",
    build(c) {
      const b = c.b;
      const rr = 58e-4;
      const rnd = c.rnd;
      const pts = [];
      const turns = 8;
      const per = 20;
      const loopP = Array.from({ length: turns + 2 }, (_, k) => ({
        R: 0.148 + (rnd() - 0.5) * 0.045 + (k === 2 || k === 6 ? 0.04 : 0),
        cx: (rnd() - 0.5) * 0.04,
        cz: (rnd() - 0.5) * 0.04,
        ov: 1.02 + rnd() * 0.12,
        lift: k === 2 || k === 6 ? 0 : 1
      }));
      let h = rr;
      for (let i = 0; i <= turns * per; i++) {
        const t = i / per;
        const k = Math.floor(t);
        const f = t - k;
        const sm = f * f * (3 - 2 * f);
        const A = loopP[k];
        const Bp = loopP[k + 1];
        const R = A.R + (Bp.R - A.R) * sm;
        const a = t * TAU + 0.15 * Math.sin(t * 1.7);
        const lift = A.lift + (Bp.lift - A.lift) * sm;
        h = Math.max(rr, Math.min(h + (lift > 0.5 ? rr * 1.15 : -rr * 0.6) / per, rr + 6 * rr * 1.15));
        pts.push([A.cx + (Bp.cx - A.cx) * sm + Math.cos(a) * R * (A.ov + (Bp.ov - A.ov) * sm), lift > 0.5 ? h : rr + (h - rr) * lift * 2, A.cz + (Bp.cz - A.cz) * sm + Math.sin(a) * R]);
      }
      const last = pts[pts.length - 1];
      pts.push([last[0] + 0.03, last[1] - 5e-3, last[2] + 0.06], [0.2, rr, 0.24], [0.145, rr, 0.29], [0.127, 0.0168, 0.313], [0.118, rr + 1e-3, 0.331]);
      const g = sweep(pts, rr, { seg: 300, radial: 7, caps: "round" });
      tint(g, (x, y, z) => Math.sin(x * 700 + z * 520 + y * 900) > 0.75 ? 0.55 : 1);
      b.add(g, M(c.slot("rope"), "cloth"));
      const kc = [0.17, 0, 0.268];
      const ka = Math.atan2(0.05, -0.055);
      const ks = 68e-4;
      const knot = [];
      for (let i = 0; i < 48; i++) {
        const t = i / 48 * TAU;
        const x = (Math.sin(t) + 2 * Math.sin(2 * t)) * ks * 0.85;
        const y = (Math.cos(t) - 2 * Math.cos(2 * t)) * ks * 0.6;
        const z = -Math.sin(3 * t) * ks * 0.75;
        knot.push([kc[0] + x * Math.cos(ka) - y * Math.sin(ka), rr + ks * 0.75 + z, kc[2] + x * Math.sin(ka) + y * Math.cos(ka)]);
      }
      const kg = sweep(knot, rr * 0.95, { seg: 96, radial: 7, closed: true });
      tint(kg, (x, y, z) => Math.sin(x * 700 + z * 520 + y * 900) > 0.75 ? 0.55 : 1);
      b.add(kg, M(c.slot("rope"), "cloth"));
      b.add(sweep([[0.121, rr + 12e-4, 0.326], [0.118, rr + 1e-3, 0.331]], rr * 1.12, { seg: 2, radial: 8, caps: true }), M(c.slot("fleck"), "cloth"));
      const C = b.at({ p: [0.1, 6e-3, 0.36], r: [0, -0.5, 0] });
      const d = [
        [-0.022, 0, -0.045],
        [0, 0, -0.054],
        [0.024, 0, -0.04],
        [0.028, 0, 0],
        [0.022, 0, 0.04],
        [0, 0, 0.054],
        [-0.022, 0, 0.042]
      ];
      C.add(sweep(d, 52e-4, { seg: 40, radial: 8, caps: "round" }), c.m("metal"));
      C.add(sweep([[-0.022, 0, 0.042], [-0.026, 0, 0], [-0.022, 0, -0.045]], 42e-4, { seg: 10, radial: 8, caps: "round" }), c.m("gate"));
      C.add(cyl(65e-4, 0.018, 12), c.m("gate"), { p: [-0.0245, 0, 0.012], r: [PI / 2, 0, 0] });
      C.mark("clip", [0, 0, 0]);
      b.mark("grip", [0.2, rr, 0.24], gripRot([-1, 0, 1], [0, 1, 0]));
    }
  },
  // ---------------------------------------------------------------- RC remote
  rcRemote: {
    desc: "RC transmitter facing +Z. sticks: 0.2 m two-handed box with grip horns, grey back shell, two gimbal sticks (parts / anchors stickL, stickR), screen, toggles, strap lug and antenna. wheel: 0.27 m pistol-grip car transmitter with an 8.6 cm side steering wheel (part wheel, anchor stickR), trigger throttle (part trigger, anchor stickL) and an antenna; throttle / steer states drive both",
    category: "game",
    tags: ["rc", "remote", "controller", "transmitter", "radio control", "drone", "rc car", "joystick", "steering wheel"],
    variants: ["sticks", "wheel"],
    slots: { body: "plastic.dark", face: "plastic.grey", accent: "paint.primary", grip: "rubber.grip", stick: "metal.chrome" },
    anchors: ["grip", "grip2", "stickL", "stickR"],
    tool: { shape: "compact", forward: [0, 0, 1], twoHanded: "grip2" },
    heroScale: 1.3,
    states: {
      throttle: {
        desc: "throttle -1..1 (sticks: left stick forward / back; wheel: trigger pull, negative = push for brake)",
        default: 0,
        range: [-1, 1],
        apply: (obj, v) => {
          var _a;
          const s = obj.getObjectByName("stickL");
          if (s) s.rotation.x = -0.44 * Number(v);
          const t = obj.getObjectByName("trigger");
          if (t) t.position.z = ((_a = t.userData).z0 ?? (_a.z0 = t.position.z)) - 0.012 * Number(v);
        }
      },
      steer: {
        desc: "steering -1..1 (sticks: right stick left / right; wheel: wheel turn)",
        default: 0,
        range: [-1, 1],
        apply: (obj, v) => {
          const s = obj.getObjectByName("stickR");
          if (s) s.rotation.y = 0.44 * Number(v);
          const w = obj.getObjectByName("wheel");
          if (w) w.rotation.x = 1.2 * Number(v);
        }
      }
    },
    gallery: { steering: { variant: "wheel", state: { throttle: 0.6, steer: -0.5 } }, flying: { state: { throttle: 0.8, steer: -0.7 } } },
    build(c) {
      const b = c.b;
      const body = c.overridden("body") ? c.m("body") : colorMat(4080202, "plastic");
      const face = c.m("face");
      const accent = c.m("accent");
      if (c.variant === "wheel") {
        const W = 0.044;
        const prof = roundShape(
          [
            [-0.062, 0.112],
            [0.082, 0.118],
            [0.088, 0.17],
            [0.05, 0.205],
            [-0.045, 0.21],
            [-0.072, 0.17]
          ],
          [0.012, 0.014, 0.016, 0.02, 0.016, 0.014],
          3
        );
        b.add(extrude(prof, W, { bevel: 7e-3, bevelSegs: 2, curveSegs: 2 }).rotateY(-PI / 2), body);
        const side = roundShape(
          [
            [-0.05, 0.122],
            [0.07, 0.127],
            [0.074, 0.165],
            [0.044, 0.195],
            [-0.04, 0.198],
            [-0.06, 0.168]
          ],
          [0.01, 0.01, 0.014, 0.016, 0.012, 0.01],
          3
        );
        for (const sx of [-1, 1]) b.add(extrude(side, 3e-3, { bevel: 12e-4, bevelSegs: 1, curveSegs: 3 }).rotateY(-PI / 2), face, { p: [sx * (W / 2 + 55e-4), 0, 0] });
        b.add(rbox(W + 0.019, 6e-3, 0.12, 2e-3), accent, { p: [0, 0.119, 0.01] });
        b.add(rbox(0.036, 0.13, 0.046, 0.016), body, { p: [0, 0.068, -0.028], r: [-0.22, 0, 0] });
        b.add(rbox(0.04, 0.09, 0.03, 0.012), c.m("grip"), { p: [0, 0.062, -0.042], r: [-0.22, 0, 0] });
        b.add(sweep([[0, 0.12, 0.06], [0, 0.084, 0.066], [0, 0.052, 0.04], [0, 0.042, 0.012], [0, 0.04, -8e-3]], () => [75e-4, 48e-4], { seg: 22, radial: 10, caps: true, up: [1, 0, 0] }), body);
        const tr = b.part("trigger", { p: [0, 0.098, 0.03] });
        tr.add(rbox(0.012, 0.034, 0.012, 45e-4), accent, { r: [0.25, 0, 0] });
        tr.add(rbox(0.014, 8e-3, 0.016, 3e-3), accent, { p: [0, 0.015, -2e-3] });
        tr.mark("stickL", [0, -5e-3, 7e-3], gripRot([0, -1, 0], [0, 0, 1]));
        const wh = b.part("wheel", { p: [W / 2 + 0.03, 0.16, 0.035] });
        wh.add(xcyl(9e-3, 0.036, 14), face, { p: [-0.014, 0, 0] });
        const tyre = torus(0.035, 85e-4, 6, 26).rotateY(PI / 2);
        tint(tyre, (_x, y, z) => Math.sin(Math.atan2(y, z) * 24) > 0 ? 0.82 : 1);
        wh.add(tyre, M("rubber.accent"));
        wh.add(xcyl(0.013, 0.01, 18), face);
        for (let k = 0; k < 3; k++) {
          const a = k / 3 * TAU;
          wh.add(rod([0, Math.sin(a) * 0.011, Math.cos(a) * 0.011], [0, Math.sin(a) * 0.03, Math.cos(a) * 0.03], 34e-4, 3e-3, 6), face);
        }
        wh.add(sphere(48e-4, 10, 6), accent, { p: [45e-4, 0.033, 0] });
        wh.mark("stickR", [6e-3, 0, 0], [0, PI / 2, 0]);
        wh.mark("grip2", [4e-3, 0.035, 0], gripRot([0, 0, 1], [1, 0, 0]));
        screenFace(b.at({ p: [0, 0.19, -0.066], r: [0, PI, 0] }).at({ r: [-0.55, 0, 0] }), { w: 0.03, h: 0.018, bezel: 3e-3, look: "plastic.dark", depth: 4e-3 });
        lamp(b.at({ p: [0, 0.214, 0.03], r: [-PI / 2, 0, 0] }), { r: 3e-3, look: "glow.ok", rim: "metal.dark", name: "power" });
        for (const z of [-0.012, 4e-3]) b.add(cyl(55e-4, 8e-3, 14), "metal.chrome", { p: [0, 0.21, z] });
        b.add(lathe([[0, 0], [65e-4, 0], [65e-4, 0.014], [45e-4, 0.017], [0, 0.017]], 12, 40), body, { p: [0, 0.205, 0.05] });
        b.add(rod([0, 0.22, 0.05], [0, 0.36, 0.044], 35e-4, 25e-4, 8), body);
        b.add(sphere(48e-4, 10, 6), accent, { p: [0, 0.36, 0.044] });
        b.mark("grip", [0, 0.07, -0.03], gripRot([0, 1, -0.22], [0, 0, 1]));
        return;
      }
      const D = 0.034;
      const shp = roundShape(
        [
          [-0.1, 0.17],
          [-0.104, 0.09],
          [-0.088, 0],
          [-0.052, 0],
          [-0.03, 0.05],
          [0.03, 0.05],
          [0.052, 0],
          [0.088, 0],
          [0.104, 0.09],
          [0.1, 0.17]
        ],
        [0.02, 0.03, 0.018, 0.018, 0.03, 0.03, 0.018, 0.018, 0.03, 0.02],
        2
      );
      b.add(extrude(shp, D, { bevel: 0.01, bevelSegs: 2, curveSegs: 2 }), body, { p: [0, 0.01, 0] });
      b.add(extrude(shp, 3e-3, { bevel: 15e-4, bevelSegs: 1, curveSegs: 2 }), face, { p: [0, 0.0185, -(D / 2 + 0.0105)], s: [0.9, 0.9, 1] });
      const fz = D / 2 + 0.01;
      b.add(cbox(0.17, 0.09, 4e-3, 15e-4), face, { p: [0, 0.128, fz + 1e-3] });
      for (const s of [-1, 1]) {
        b.add(cbox(0.18, 6e-3, 8e-3, 2e-3), body, { p: [0, 0.128 + s * 0.0475, fz + 2e-3] });
        b.add(cbox(6e-3, 0.101, 8e-3, 2e-3), body, { p: [s * 0.0875, 0.128, fz + 2e-3] });
      }
      b.add(cbox(0.17, 6e-3, 4e-3, 15e-4), accent, { p: [0, 0.079, fz + 1e-3] });
      for (const s of [-1, 1]) b.add(rbox(0.032, 0.05, 0.05, 0.012), c.m("grip"), { p: [s * 0.07, 0.04, 0], r: [0, 0, s * 0.25] });
      for (const s of [-1, 1]) {
        const gx = s * 0.052;
        const gy = 0.125;
        b.add(zlathe([[0, 0], [0.027, 0], [0.027, 3e-3], [0.024, 45e-4], [0, 45e-4]], 14, 40), "metal.dark", { p: [gx, gy, fz + 2e-3] });
        b.add(zlathe([[0.022, 0], [0.016, 6e-3], [8e-3, 0.011], [0, 0.012]], 14, 40), "rubber.black", { p: [gx, gy, fz + 55e-4] });
        const nm = s < 0 ? "stickL" : "stickR";
        const st = b.part(nm, { p: [gx, gy, fz + 0.012] });
        st.add(cyl(35e-4, 0.012, 8).rotateX(PI / 2), c.m("stick"));
        const capG = lathe([[0, 0], [62e-4, 0], [68e-4, 5e-3], [6e-3, 98e-4], [0, 0.011]], 12, 40).rotateX(PI / 2);
        tint(capG, (x, y) => Math.sin(Math.atan2(y, x) * 14) > 0 ? 0.7 : 1);
        st.add(capG, accent, { p: [0, 0, 95e-4] });
        st.mark(nm, [0, 0, 0.0205]);
      }
      screenFace(b.at({ p: [0, 0.157, fz + 4e-3] }), { w: 0.036, h: 0.016, bezel: 3e-3, look: "plastic.dark", depth: 4e-3 });
      lamp(b.at({ p: [0, 0.122, fz + 3e-3] }), { r: 3e-3, look: "glow.ok", rim: "metal.dark", name: "power" });
      for (let i = 0; i < 2; i++) {
        const bx = -9e-3 + i * 0.018;
        b.add(zcyl(55e-4, 2e-3, 12), "plastic.dark", { p: [bx, 0.1, fz + 4e-3] });
        const bt = b.part(`button${i}`, { p: [bx, 0.1, fz + 5e-3] });
        bt.add(zlathe([[0, 0], [42e-4, 0], [42e-4, 15e-4], [34e-4, 24e-4], [0, 26e-4]], 12, 45), accent);
        bt.mark("press", [0, 0, 26e-4]);
      }
      for (const s of [-1, 1]) b.add(cbox(4e-3, 0.026, 4e-3, 15e-4), "metal.dark", { p: [s * 0.088, 0.125, fz + 15e-4] });
      b.add(rbox(0.016, 0.01, 8e-3, 3e-3), "metal.dark", { p: [0, 0.064, fz] });
      b.add(torus(6e-3, 16e-4, 5, 12), "metal.chrome", { p: [0, 0.058, fz + 4e-3] });
      for (const s of [-1, 1]) {
        b.add(cbox(0.014, 4e-3, 0.022, 12e-4), "plastic.dark", { p: [s * 0.072, 0.1905, 0] });
        const sw = b.part(s < 0 ? "switchL" : "switchR", { p: [s * 0.072, 0.192, 0], r: [-0.4, 0, 0] });
        sw.add(rod([0, 0, 0], [0, 0.011, 0], 16e-4, 12e-4, 6), "metal.chrome");
        sw.add(sphere(19e-4, 8, 5), "metal.chrome", { p: [0, 0.011, 0] });
      }
      b.add(lathe([[0, 0], [6e-3, 0], [6e-3, 0.012], [4e-3, 0.014], [0, 0.014]], 12, 40), body, { p: [0.06, 0.183, -0.012] });
      b.add(rod([0.06, 0.195, -0.012], [0.09, 0.33, -0.03], 35e-4, 25e-4, 8), body);
      b.add(sphere(45e-4, 8, 5), accent, { p: [0.09, 0.33, -0.03] });
      b.mark("grip", [-0.07, 0.04, 0], GRIP);
      b.mark("grip2", [0.07, 0.04, 0], GRIP);
    }
  }
};
export {
  lib31c
};
