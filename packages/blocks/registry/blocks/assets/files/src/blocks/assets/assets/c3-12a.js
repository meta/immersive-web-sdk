/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Color, DataTexture, LinearFilter, MeshStandardMaterial, Path, PlaneGeometry, SRGBColorSpace, ShaderMaterial, Shape, SphereGeometry, Vector3 } from "@iwsdk/core";
import { aim, basis, gripRot } from "../builder.js";
import { lathe, merge, mix, noise3, rbox, rod, rrectShape } from "../core.js";
import { blob, cbox, cyl, ellipsoid, extrude, faceted, sphere, surface, sweep, torus } from "../geo.js";
import { colorMat, doubleSided, M, shaderSafeName, tint, tokenColor } from "../look.js";
import { knob, labelPlate, screenFace } from "../parts/controls.js";
import { flame, glassShell, puffs } from "../parts/fx.js";
import { handle } from "../parts/handle.js";
import { rockBlob } from "../parts/nature.js";
import { rope, chain } from "../parts/rope.js";
import { liquid, setLiquidLevel, vessel } from "../parts/vessel.js";
const PI = Math.PI;
const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
function bx(b, w, h, d, look, p, r = 5e-3, rot) {
  b.add(rbox(w, h, d, Math.min(r, Math.min(w, h, d) * 0.45)), look, { p, r: rot });
}
function faceZ(g) {
  g.rotateX(PI / 2);
  return g;
}
function alongX(g) {
  g.rotateZ(-PI / 2);
  return g;
}
function vis(obj, name, v) {
  obj.traverse((o) => {
    if (o.name === name) o.visible = v;
  });
}
function partLook(obj, name, look) {
  obj.traverse((o) => {
    if (o.name !== name) return;
    o.traverse((q) => {
      const m = q;
      if (m.isMesh) m.material = M(look);
    });
  });
}
const FX_MATS = /* @__PURE__ */ new Map();
function glowFx(hex, opacity = 0.6, strength = 1.6) {
  const key = `${hex}|${opacity}|${strength}`;
  let m = FX_MATS.get(key);
  if (!m) {
    m = colorMat(hex, "glow").clone();
    m.transparent = true;
    m.opacity = opacity;
    m.depthWrite = false;
    m.emissiveIntensity = strength;
    m.name = shaderSafeName(`fx_${hex.toString(16)}`);
    FX_MATS.set(key, m);
  }
  return m;
}
let NO_SHADOW;
function noShadow(me) {
  me.castShadow = false;
  me.customDepthMaterial = NO_SHADOW ?? (NO_SHADOW = new ShaderMaterial({
    vertexShader: "void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "void main() { discard; }"
  }));
  return me;
}
function fxMesh(b, name, geo, look, t) {
  return noShadow(b.mesh(name, geo, look, t));
}
const LIQ = {
  clear: 13625586,
  pink: 15883426,
  red: 14235198,
  orange: 15764004,
  yellow: 15912750,
  green: 4177762,
  blue: 3112934,
  purple: 8538326,
  amber: 12087326,
  black: 2762288
};
const LIQ_NAMES = Object.keys(LIQ);
function liqLooks(c, glow = false) {
  if (c === "clear") return ["liquid.water", "liquid.water"];
  const hex = LIQ[c] ?? LIQ.blue;
  const top = mix(hex, 16777215, glow ? 0.12 : 0.28).getHex();
  return [colorMat(hex, "liquid"), colorMat(top, glow ? "lit" : "liquid")];
}
function setLiquidColor(obj, c, glow = false, name) {
  const [body, top] = liqLooks(c, glow);
  obj.traverse((o) => {
    const m = o;
    if (!m.isMesh || !m.userData.liquid) return;
    if (name ? o.name !== name : !o.name.startsWith("liquid")) return;
    m.material = [M(body), M(top)];
  });
}
function setAllLiquid(obj, v) {
  const names = /* @__PURE__ */ new Set();
  obj.traverse((o) => {
    if (o.userData.liquid && o.name.startsWith("liquid")) names.add(o.name);
  });
  obj.traverse((o) => {
    if (o.userData.liquid && names.has(o.name) && o.parent) setLiquidLevel(o.parent, v, o.name);
  });
}
const vesselSeg = (r) => r < 0.04 ? 18 : r < 0.1 ? 24 : r < 0.4 ? 32 : 44;
function band(rAt, y0, y1, a0, a1, n = 2, off = 4e-4, vseg = 0) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const y = lerp(y0, y1, i / n);
    pts.push([rAt(y) + off, y]);
  }
  const seg = Math.max(2, Math.round((a1 - a0) / TAU * (vseg ? Math.max(36, vseg * 2) : 40)));
  const g = lathe(pts, seg, 0, a0, a1 - a0);
  if (vseg) {
    const step = TAU / vseg;
    const p = g.getAttribute("position");
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const z = p.getZ(i);
      const y = p.getY(i);
      const a = Math.atan2(x, z);
      const k = (a % step + step) % step - step / 2;
      const rr = rAt(y) * (Math.cos(step / 2) / Math.cos(k)) + off;
      p.setXYZ(i, Math.sin(a) * rr, y, Math.cos(a) * rr);
    }
    g.computeVertexNormals();
  }
  return g;
}
function gradTicks(b, info, y0, y1, n, look, major = 5, base = [0, 0, 0]) {
  const mat = doubleSided(look);
  const vs = vesselSeg(info.r);
  for (let i = 0; i <= n; i++) {
    const y = lerp(y0, y1, i / n);
    const w = i % major === 0 ? 0.32 : 0.16;
    b.add(band(info.outerR, y, y + 11e-4, -w / 2, w / 2, 1, 35e-5, vs), mat, { p: base });
  }
}
function simpleInner(info, inset) {
  const pts = [];
  for (const [r, y] of info.outer) {
    if (y <= info.floorY + 1e-4 || y > info.rimY - 1e-4) continue;
    if (pts.length && y <= pts[pts.length - 1][1] + 1e-5) continue;
    pts.push([Math.max(5e-4, r - inset), y]);
  }
  const fy = info.floorY + 1e-3;
  if (!pts.length || pts[0][1] > fy + 1e-5) pts.unshift([Math.max(5e-4, info.outerR(fy) - inset), fy]);
  pts.unshift([Math.max(5e-4, info.outerR(info.floorY) - inset), info.floorY]);
  pts.push([Math.max(5e-4, info.outerR(info.rimY) - inset), info.rimY]);
  const interp = (y) => {
    if (y <= pts[0][1]) return pts[0][0];
    for (let i = 1; i < pts.length; i++) if (y <= pts[i][1]) return lerp(pts[i - 1][0], pts[i][0], (y - pts[i - 1][1]) / Math.max(1e-9, pts[i][1] - pts[i - 1][1]));
    return pts[pts.length - 1][0];
  };
  return { ...info, inner: pts, innerR: (y) => y < info.floorY ? 0 : interp(y) };
}
function glassware(b, o) {
  const info = vessel(b, { profile: o.profile, h: o.h, r: o.r, wall: o.wall ?? Math.max(12e-4, o.r * 0.04), lip: "roll", look: o.glass ?? "glass.clear" });
  b.add(torus(info.outerR(o.h) - 6e-4, Math.max(12e-4, o.r * 0.035), 6, 32).rotateX(PI / 2), "glass.tinted", { p: [0, o.h - 8e-4, 0] });
  b.add(lathe([[0, 4e-4], [info.outerR(1e-3) * 0.98, 4e-4], [info.outerR(3e-3) + 3e-4, 3e-3], [info.outerR(3e-3) + 3e-4, 45e-4]], 28, 40), "glass.tinted");
  if (o.marks) gradTicks(b, info, o.h * 0.18, o.h * 0.72, o.marks, "paint.white", 2);
  if (o.patch) b.add(band(info.outerR, o.h * 0.22, o.h * 0.36, PI * 0.1, PI * 0.34, 3, 4e-4, vesselSeg(o.r)), doubleSided("paper.white"));
  return simpleInner(info, (o.wall ?? Math.max(12e-4, o.r * 0.04)) * 1.6);
}
function heatLook(v, cold) {
  if (v < 0.06) return cold;
  const q = Math.round(clamp(v) * 20) / 20;
  const c = q < 0.5 ? mix(5902854, 15026190, q * 2) : mix(15026190, 16765802, (q - 0.5) * 2);
  return colorMat(c.getHex(), "glow");
}
function rrectHole(w, h, r, cx = 0, cy = 0) {
  const p = new Path();
  const x0 = cx - w / 2;
  const y0 = cy - h / 2;
  p.moveTo(x0 + r, y0);
  p.absarc(x0 + r, y0 + r, r, -PI / 2, -PI, true);
  p.lineTo(x0, y0 + h - r);
  p.absarc(x0 + r, y0 + h - r, r, PI, PI / 2, true);
  p.lineTo(x0 + w - r, y0 + h);
  p.absarc(x0 + w - r, y0 + h - r, r, PI / 2, 0, true);
  p.lineTo(x0 + w, y0 + r);
  p.absarc(x0 + w - r, y0 + r, r, 0, -PI / 2, true);
  p.closePath();
  return p;
}
function circleHole(r, cx = 0, cy = 0) {
  const p = new Path();
  p.absarc(cx, cy, r, 0, TAU, true);
  return p;
}
function plate(shape, t, top, bevel = 3e-3, curveSegs = 12) {
  const g = extrude(shape, t - bevel * 2, { bevel, bevelSegs: curveSegs < 12 ? 1 : 2, curveSegs });
  g.rotateX(-PI / 2);
  g.translate(0, top - t / 2, 0);
  return g;
}
function cork(r, h) {
  return lathe([[0, 0], [r * 0.86, 0], [r, h * 0.8], [r * 0.97, h], [0, h * 1.03]], 14, 40);
}
function screwCap(r, h, inner = false) {
  const ri = r * 0.86;
  const g = lathe(inner ? [[0, h * 0.78], [ri, h * 0.78], [ri, 0], [r, 0], [r, h * 0.9], [r * 0.94, h], [0, h]] : [[r * 0.7, 0], [r, 0], [r, h * 0.9], [r * 0.94, h], [0, h]], 28, 40);
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (y > 5e-4 && y < h * 0.85 && Math.hypot(p.getX(i), p.getZ(i)) > r * 0.95) {
      const a = Math.atan2(p.getZ(i), p.getX(i));
      const f = 1 + 0.035 * Math.max(0, Math.cos(a * 14));
      p.setXYZ(i, p.getX(i) * f, y, p.getZ(i) * f);
    }
  }
  g.computeVertexNormals();
  return g;
}
function bottleLabel(b, info, y0, y1, o) {
  const off = o.off ?? 0;
  const r = info.outerR((y0 + y1) / 2) + off;
  const vs = vesselSeg(info.r);
  b.add(band(info.outerR, y0, y1, -PI * 0.42, PI * 0.42, 6, 5e-4 + off, vs), doubleSided("paper.white"));
  if (o.band) b.add(band(info.outerR, y1 - (y1 - y0) * 0.2, y1, -PI * 0.42, PI * 0.42, 2, 9e-4 + off, vs), doubleSided(o.band));
  const w = o.w ?? r * 0.95;
  const h = (y1 - y0) * 0.62;
  const yc = y0 + (y1 - y0) * 0.42;
  const m = labelPlate(b.at({ p: [0, yc, 0] }), { w, h, text: o.text, plate: false, name: o.name ?? "label" });
  const g = new PlaneGeometry(w, h, 8, 1);
  const pp = g.getAttribute("position");
  for (let i = 0; i < pp.count; i++) {
    const x = pp.getX(i);
    const y = pp.getY(i);
    const rr = info.outerR(yc + y) + off + 11e-4;
    const a = x / rr;
    pp.setXYZ(i, Math.sin(a) * rr, y, Math.cos(a) * rr - 7e-4);
  }
  g.computeVertexNormals();
  m.geometry.dispose();
  m.geometry = g;
}
const COLOR_STATE = (def, glow = false) => ({
  desc: `liquid colour (${LIQ_NAMES.join(" / ")}); titration: clear -> pink`,
  default: def,
  values: LIQ_NAMES,
  apply: (obj, v) => setLiquidColor(obj, String(v), glow)
});
const FILL_STATE = (def) => ({
  desc: "liquid level 0..1",
  default: def,
  range: [0, 1],
  apply: (obj, v) => setAllLiquid(obj, Number(v))
});
const GLASS_SIZES = {
  erlenmeyer: { medium: [0.135, 0.042], small: [0.08, 0.026], large: [0.18, 0.054] },
  beaker: { medium: [0.095, 0.036], small: [0.058, 0.023], large: [0.125, 0.046] }
};
const labA = {
  labBench: {
    desc: "Lab bench, 1.8 x 0.75 m, 0.9 m worktop: black epoxy top with a moulded sink and gooseneck tap, gas cock, drawers (drawer0..2), cupboards with panelled ends and back, reagent shelf (shelf0) with bottles behind a brass rail; lab variant: steel cabinet fronts, second gas tap and a glass splash screen",
    category: "lab",
    tags: ["lab", "bench", "chemistry", "science", "sink", "counter", "workbench", "school"],
    slots: { top: "lacquer.black", body: "paint.white", fronts: "paint.secondary", metal: "metal.steel" },
    anchors: ["top", "sink", "drawer0", "drawer1", "drawer2", "shelf0"],
    budget: "large",
    variants: ["school", "lab"],
    params: { shelf: "reagent shelf above the back edge (default true)" },
    states: {
      drawers: {
        desc: "drawers pulled out 0..1",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          var _a;
          for (let i = 0; i < 3; i++) {
            const d = obj.getObjectByName(`drawer${i}`);
            if (d) d.position.z = ((_a = d.userData).z0 ?? (_a.z0 = d.position.z)) + 0.3 * Number(v) * (i === 0 ? 1 : 0.6);
          }
        }
      },
      water: {
        desc: "water running from the tap",
        default: false,
        apply: (obj, v) => vis(obj, "water", !!v)
      }
    },
    gallery: { open: { state: { drawers: 1, water: true } }, lab: { variant: "lab", theme: "lab" } },
    build(c) {
      const b = c.b;
      const W = 1.8;
      const D = 0.75;
      const H = 0.9;
      const T = 0.03;
      const body = c.m("body");
      const labV = c.variant === "lab";
      const fronts = c.m("fronts", labV ? "metal.brushed" : void 0);
      const metal = c.m("metal");
      const top = c.m("top");
      const cabD = D - 0.05;
      const cz = -0.025 - 0;
      bx(b, W - 0.04, 0.1, cabD - 0.08, "plastic.dark", [0, 0.05, cz - 0.04], 6e-3);
      const xs = 0.26;
      const lw = xs + (W / 2 - 0.01);
      bx(b, lw, H - T - 0.1, cabD, body, [-(W / 2 - 0.01) + lw / 2, 0.1 + (H - T - 0.1) / 2, cz], 8e-3);
      const rw = W / 2 - 0.01 - xs;
      const sinkTop = H - T - 0.24;
      bx(b, rw, sinkTop - 0.1, cabD, body, [xs + rw / 2, 0.1 + (sinkTop - 0.1) / 2, cz], 8e-3);
      bx(b, 0.02, H - T - 0.1, cabD, body, [W / 2 - 0.02, 0.1 + (H - T - 0.1) / 2, cz], 6e-3);
      bx(b, rw, H - T - 0.1, 0.02, body, [xs + rw / 2, 0.1 + (H - T - 0.1) / 2, cz - cabD / 2 + 0.01], 6e-3);
      bx(b, rw, 0.06, 0.02, body, [xs + rw / 2, H - T - 0.03, cz + cabD / 2 - 0.01], 6e-3);
      const ch = H - T - 0.1;
      for (const sgn of [-1, 1]) {
        const ex = sgn > 0 ? W / 2 + 5e-3 : -(W / 2 - 5e-3);
        for (const zz of [cz - cabD / 2 + 0.03, cz + cabD / 2 - 0.03]) bx(b, 0.01, ch - 0.02, 0.05, body, [ex, 0.1 + ch / 2, zz], 4e-3);
        for (const yy of [0.1 + 0.03, H - T - 0.03]) bx(b, 0.01, 0.05, cabD - 0.02, body, [ex, yy, cz], 4e-3);
        b.add(rbox(4e-3, ch - 0.12, cabD - 0.12, 2e-3), "plastic.grey", { p: [ex - sgn * 2e-3, 0.1 + ch / 2, cz] });
        bx(b, 0.02, 0.1, cabD - 0.02, "plastic.dark", [sgn > 0 ? W / 2 - 0.01 : -(W / 2 - 0.02), 0.05, cz], 6e-3);
      }
      for (const x of [-0.45, 0, 0.45]) b.add(rbox(0.012, ch - 0.04, 4e-3, 2e-3), "plastic.grey", { p: [x, 0.1 + ch / 2, cz - cabD / 2 - 1e-3] });
      bx(b, W - 0.04, 0.03, 0.01, "plastic.grey", [0, 0.115, cz - cabD / 2 - 4e-3], 4e-3);
      const sx = 0.52;
      const sw = 0.42;
      const sd = 0.34;
      const s = rrectShape(W, D, 0.012);
      s.holes.push(rrectHole(sw, sd, 0.03, sx, 0.02));
      b.add(plate(s, T, H, 4e-3), top);
      const bd = 0.22;
      for (const [w, d, x, z] of [
        [sw + 0.02, 0.012, sx, -0.02 - sd / 2],
        [sw + 0.02, 0.012, sx, -0.02 + sd / 2],
        [0.012, sd, sx - sw / 2, -0.02],
        [0.012, sd, sx + sw / 2, -0.02]
      ])
        bx(b, w, bd, d, top, [x, H - T - bd / 2 + 0.01, z], 4e-3);
      bx(b, sw + 0.02, 0.012, sd + 0.02, top, [sx, H - T - bd + 6e-3, -0.02], 4e-3);
      b.add(cyl(0.03, 3e-3, 20), metal, { p: [sx, H - T - bd + 0.012, -0.02] });
      b.add(torus(0.03, 3e-3, 6, 20).rotateX(PI / 2), "metal.chrome", { p: [sx, H - T - bd + 0.015, -0.02] });
      b.mark("sink", [sx, H - T - bd + 0.012, -0.02]);
      bx(b, W, 0.09, 0.02, top, [0, H + 0.045, -D / 2 + 0.01], 6e-3);
      const tz = -D / 2 + 0.07;
      b.add(cyl(0.028, 0.012, 20), "metal.chrome", { p: [sx, H, tz] });
      b.add(
        sweep(
          [
            [sx, H, tz],
            [sx, H + 0.22, tz],
            [sx, H + 0.3, tz + 0.05],
            [sx, H + 0.26, tz + 0.14],
            [sx, H + 0.2, tz + 0.16]
          ],
          95e-4,
          { seg: 26, radial: 12, caps: true }
        ),
        "metal.chrome"
      );
      b.add(cyl(0.012, 0.02, 12, 9e-3), "metal.chrome", { p: [sx, H + 0.18, tz + 0.16] });
      for (const sgn of [-1, 1]) {
        b.add(cyl(0.016, 0.03, 14), "metal.chrome", { p: [sx + sgn * 0.09, H, tz] });
        b.add(rbox(0.09, 8e-3, 0.018, 4e-3), "metal.chrome", { p: [sx + sgn * 0.12, H + 0.04, tz], r: [0, 0, sgn * 0.15] });
        b.add(cyl(6e-3, 4e-3, 10), sgn < 0 ? "glow.bad" : "glow.interact", { p: [sx + sgn * 0.09, H + 0.03, tz] });
      }
      const wtr = b.part("water", { p: [sx, H + 0.178, tz + 0.16] });
      const wl = 0.178 + T + bd - 0.012;
      wtr.add(cyl(45e-4, wl, 10, 6e-3), "liquid.water", { p: [0, -wl, 0] });
      const gx = -0.3;
      b.add(cyl(0.02, 0.012, 16), metal, { p: [gx, H, tz] });
      b.add(cyl(0.011, 0.11, 12), "metal.brass", { p: [gx, H + 0.012, tz] });
      b.add(lathe([[0, 0], [0.018, 0], [0.018, 0.03], [0.012, 0.04], [0, 0.04]], 16, 40), "metal.brass", { p: [gx, H + 0.11, tz] });
      b.add(rod([gx, H + 0.135, tz], [gx, H + 0.135, tz + 0.07], 7e-3, 5e-3, 10), "metal.brass");
      b.add(rbox(0.06, 0.012, 0.016, 5e-3), "paint.accent", { p: [gx, H + 0.16, tz], r: [0, 0, 0] });
      for (const x of [-0.75, -0.62]) {
        bx(b, 0.08, 0.06, 0.012, "plastic.white", [x, H + 0.05, -D / 2 + 0.024], 4e-3);
        b.add(cyl(4e-3, 3e-3, 8).rotateX(PI / 2), "glow.ok", { p: [x + 0.025, H + 0.065, -D / 2 + 0.031] });
      }
      const fz = cz + cabD / 2;
      const y0 = 0.12;
      const y1 = H - T - 0.02;
      const dh = (y1 - y0) / 3;
      const pull = (bb, x, y, len) => {
        bb.add(rod([x - len / 2, y, 0.022], [x + len / 2, y, 0.022], 55e-4, 55e-4, 10), metal);
        for (const sgn of [-1, 1]) bb.add(rod([x + sgn * len / 2 - sgn * 4e-3, y, 4e-3], [x + sgn * len / 2 - sgn * 4e-3, y, 0.022], 5e-3, 5e-3, 8), metal);
      };
      for (let i = 0; i < 3; i++) {
        const yy = y1 - (i + 0.5) * dh;
        const dr = b.part(`drawer${i}`, { p: [-0.64, yy, fz] });
        bx(dr, 0.5, dh - 0.012, 0.022, fronts, [0, 0, 9e-3], 6e-3);
        pull(dr, 0, dh * 0.22, 0.16);
        bx(dr, 0.46, dh - 0.05, 0.012, body, [0, -8e-3, -0.45], 4e-3);
        for (const sgn of [-1, 1]) bx(dr, 0.012, dh - 0.05, 0.45, body, [sgn * 0.224, -8e-3, -0.225], 4e-3);
        bx(dr, 0.46, 0.01, 0.45, body, [0, -dh / 2 + 0.03, -0.225], 4e-3);
        bx(dr, 0.07, 0.03, 6e-3, "metal.brushed", [0, -dh * 0.12, 0.0215], 2e-3);
        bx(dr, 0.14, 0.05, 0.1, i === 1 ? "paint.accent" : "cardboard", [-0.12, -dh / 2 + 0.06, -0.12], 4e-3);
        bx(dr, 0.12, 0.035, 0.16, "plastic.white", [0.1, -dh / 2 + 0.053, -0.16], 4e-3);
        bx(dr, 0.09, 0.07, 0.07, "plastic.secondary", [0.12, -dh / 2 + 0.07, -0.34], 4e-3);
      }
      for (const [x0, x1] of [
        [-0.37, 0.25],
        [0.27, 0.88]
      ]) {
        const w = (x1 - x0) / 2 - 6e-3;
        for (let k = 0; k < 2; k++) {
          const x = x0 + w / 2 + k * (w + 0.012);
          bx(b, w, y1 - y0, 0.022, fronts, [x, (y0 + y1) / 2, fz + 9e-3], 6e-3);
          b.add(rbox(w - 0.06, y1 - y0 - 0.08, 6e-3, 3e-3), body, { p: [x, (y0 + y1) / 2, fz + 0.021] });
          const px = x + (k === 0 ? w / 2 - 0.04 : -w / 2 + 0.04);
          b.add(rod([px, y1 - 0.2, fz + 0.042], [px, y1 - 0.05, fz + 0.042], 55e-4, 55e-4, 10), metal);
          for (const yy of [y1 - 0.19, y1 - 0.06]) b.add(rod([px, yy, fz + 0.018], [px, yy, fz + 0.042], 5e-3, 5e-3, 8), metal);
        }
      }
      if (c.param("shelf", true)) {
        const sy = H + 0.42;
        for (const x of [-0.78, -0.02]) {
          b.add(rod([x, H, -D / 2 + 0.06], [x, sy + 0.12, -D / 2 + 0.06], 0.013, 0.013, 12), metal);
          b.add(cyl(0.024, 8e-3, 14), metal, { p: [x, H, -D / 2 + 0.06] });
        }
        bx(b, 0.88, 0.022, 0.19, body, [-0.4, sy, -D / 2 + 0.115], 6e-3);
        bx(b, 0.88, 0.02, 0.012, "paint.accent", [-0.4, sy + 1e-3, -D / 2 + 0.205], 4e-3);
        b.add(rod([-0.83, sy + 0.07, -D / 2 + 0.195], [0.03, sy + 0.07, -D / 2 + 0.195], 7e-3, 7e-3, 10), "metal.brass");
        for (const x of [-0.82, -0.4, 0.02]) b.add(rod([x, sy + 0.011, -D / 2 + 0.195], [x, sy + 0.07, -D / 2 + 0.195], 5e-3, 5e-3, 8), "metal.brass");
        const bottle = (x, h, r, look, cap) => {
          b.add(lathe([[0, 0], [r, 0], [r, h * 0.7], [r * 0.45, h * 0.85], [r * 0.4, h], [0, h]], 18, 40), look, { p: [x, sy + 0.011, -D / 2 + 0.1] });
          b.add(cyl(r * 0.5, h * 0.12, 14), cap, { p: [x, sy + 0.011 + h * 0.95, -D / 2 + 0.1] });
          b.add(band(() => r, h * 0.25, h * 0.55, -PI * 0.4, PI * 0.4, 1, 8e-4), doubleSided("paper.white"), { p: [x, sy + 0.011, -D / 2 + 0.1] });
        };
        bottle(-0.78, 0.17, 0.038, "glass.amber", "plastic.dark");
        bottle(-0.66, 0.14, 0.032, colorMat(6068950, "tinted"), "plastic.white");
        bottle(-0.55, 0.19, 0.04, "glass.amber", "plastic.primary");
        b.add(lathe([[0, 0], [0.045, 0], [0.045, 0.09], [0, 0.09]], 20, 40), "plastic.white", { p: [-0.2, sy + 0.011, -D / 2 + 0.1] });
        b.add(screwCap(0.047, 0.025), "plastic.secondary", { p: [-0.2, sy + 0.1, -D / 2 + 0.1] });
        b.mark("shelf0", [-0.05, sy + 0.011, -D / 2 + 0.1]);
      }
      if (labV) {
        const g2 = -0.62;
        b.add(cyl(0.02, 0.012, 16), metal, { p: [g2, H, tz] });
        b.add(cyl(0.011, 0.1, 12), "metal.brass", { p: [g2, H + 0.012, tz] });
        b.add(rod([g2, H + 0.09, tz], [g2, H + 0.09, tz + 0.07], 7e-3, 5e-3, 10), "metal.brass");
        b.add(rbox(0.06, 0.012, 0.016, 5e-3), "paint.accent", { p: [g2, H + 0.115, tz] });
        const gx0 = 0.14;
        const gx1 = 0.88;
        const gy0 = H + 0.09;
        const gy1 = H + 0.62;
        const gz = -D / 2 + 0.03;
        b.add(rbox(gx1 - gx0, gy1 - gy0, 6e-3, 2e-3), "glass.tinted", { p: [(gx0 + gx1) / 2, (gy0 + gy1) / 2, gz] });
        for (const x of [gx0, gx1]) {
          bx(b, 0.025, gy1 + 0.01 - H, 0.024, "metal.brushed", [x, (H + gy1 + 0.01) / 2, gz], 5e-3);
          bx(b, 0.06, 8e-3, 0.06, "metal.brushed", [x, H + 4e-3, gz + 0.012], 3e-3);
          b.add(cyl(5e-3, 3e-3, 8), "metal.dark", { p: [x + 0.018, H + 8e-3, gz + 0.03] });
        }
        bx(b, gx1 - gx0 + 0.025, 0.025, 0.024, "metal.brushed", [(gx0 + gx1) / 2, gy1, gz], 5e-3);
        bx(b, gx1 - gx0 + 0.025, 0.02, 0.024, "metal.brushed", [(gx0 + gx1) / 2, gy0, gz], 5e-3);
        labelPlate(b.at({ p: [(gx0 + gx1) / 2, gy1 - 0.06, gz + 4e-3] }), { w: 0.2, h: 0.05, text: "SAFETY\nGLASS", bg: "#f2c230", fg: "#1e1f24", plate: false, name: "sign" });
      }
      b.mark("top", [-0.3, H, 0.08]);
    }
  },
  erlenmeyerFlask: {
    desc: "Erlenmeyer (conical) flask, 50 / 250 / 500 ml (8-18 cm): clear glass, white graduations and marking patch, indicator liquid with colour and fill states",
    category: "lab",
    tags: ["flask", "erlenmeyer", "conical", "chemistry", "titration", "glassware", "potion", "lab"],
    variants: ["medium", "small", "large"],
    slots: { glass: "glass.clear" },
    anchors: ["inside", "spout", "surface", "grip"],
    tool: { shape: "compact", forward: [0, 1, 0] },
    heroScale: 1.4,
    states: { color: COLOR_STATE("clear"), fill: FILL_STATE(0.45) },
    gallery: { pink: { variant: "small", state: { color: "pink" } }, large: { variant: "large", state: { color: "blue", fill: 0.6 } } },
    build(c) {
      const [h, r] = GLASS_SIZES.erlenmeyer[c.variant] ?? GLASS_SIZES.erlenmeyer.medium;
      const info = glassware(c.b, { profile: "erlenmeyer", h, r, marks: 6, patch: true, glass: c.m("glass") });
      liquid(c.b, info, { level: 0.45, look: "liquid.water", margin: 0.45 });
      const rn = info.outerR(h);
      c.b.mark("spout", [0, h, rn], aim([0, 0.35, 1]));
      c.b.mark("grip", [0, h * 0.78, 0], gripRot([0, 1, 0], [0, 0, 1]));
    }
  },
  labBeaker: {
    desc: "Lab beaker, 50 / 250 / 600 ml (6-12.5 cm): clear glass with a pouring lip, white graduations and marking patch, liquid with colour and fill states",
    category: "lab",
    tags: ["beaker", "chemistry", "glassware", "lab", "measure", "titration", "potion"],
    variants: ["medium", "small", "large"],
    slots: { glass: "glass.clear" },
    anchors: ["inside", "spout", "surface", "grip"],
    tool: { shape: "compact", forward: [0, 1, 0] },
    heroScale: 1.4,
    states: { color: COLOR_STATE("blue"), fill: FILL_STATE(0.55) },
    gallery: { small: { variant: "small", state: { color: "green", fill: 0.7 } }, large: { variant: "large", state: { color: "clear" } } },
    build(c) {
      const [h, r] = GLASS_SIZES.beaker[c.variant] ?? GLASS_SIZES.beaker.medium;
      const info = glassware(c.b, { profile: "beaker", h, r, marks: 8, patch: true, glass: c.m("glass") });
      liquid(c.b, info, { level: 0.55, look: "liquid.water", margin: 0.15 });
      const lip = [];
      for (let i = 0; i <= 8; i++) {
        const a = -0.45 + i / 8 * 0.9;
        const bulge = Math.cos(a / 0.45 * (PI / 2));
        lip.push([Math.sin(a) * (r + 4e-3 * bulge), h + 25e-4 * bulge, Math.cos(a) * (r + 4e-3 * bulge)]);
      }
      c.b.add(sweep(lip, Math.max(14e-4, r * 0.04), { seg: 12, radial: 6, caps: "round" }), c.m("glass"));
      c.b.mark("spout", [0, h + 2e-3, r + 4e-3], aim([0, 0.3, 1]));
      c.b.mark("grip", [0, h * 0.5, 0], gripRot([0, 1, 0], [0, 0, 1]));
    }
  },
  testTubeRack: {
    desc: "Test-tube rack, 22 cm: white rack with six 15 cm glass tubes (slot0..5) holding coloured samples; fill and colour states (mixed = one colour per tube)",
    category: "lab",
    tags: ["test tube", "rack", "chemistry", "samples", "lab", "glassware", "potion"],
    slots: { rack: "plastic.white", accent: "plastic.primary" },
    anchors: ["inside", "spout", "surface", "slot0", "slot5"],
    budget: "medium",
    params: { colors: `six colours (${LIQ_NAMES.join(" / ")}), default seeded`, tubes: "number of tubes 1..6 (default 6)" },
    states: {
      color: {
        desc: `all tubes one colour, or 'mixed' (the colors param / seeded)`,
        default: "mixed",
        values: ["mixed", ...LIQ_NAMES],
        apply: (obj, v) => {
          for (let i = 0; i < 6; i++) {
            const m = obj.getObjectByName(`liquid${i}`);
            const col = v === "mixed" ? m?.userData.color0 : String(v);
            if (m) setLiquidColor(obj, col ?? "blue", false, `liquid${i}`);
          }
        }
      },
      fill: FILL_STATE(0.74)
    },
    gallery: { pink: { state: { color: "pink", fill: 0.8 } } },
    build(c) {
      const b = c.b;
      const n = 6;
      const nt = Math.max(1, Math.min(6, Math.round(c.param("tubes", 6))));
      const pitch = 0.032;
      const W = pitch * n + 0.02;
      const Dp = 0.05;
      const rack = c.m("rack");
      bx(b, W, 0.01, Dp, rack, [0, 5e-3, 0], 4e-3);
      for (const sgn of [-1, 1]) bx(b, 0.012, 0.067, Dp, rack, [sgn * (W / 2 - 6e-3), 0.0385, 0], 4e-3);
      const s = rrectShape(W, Dp, 6e-3);
      for (let i = 0; i < n; i++) s.holes.push(circleHole(98e-4, -((n - 1) * pitch) / 2 + i * pitch, 0));
      b.add(plate(s, 8e-3, 0.072, 2e-3, 7), rack);
      for (const sz of [-1, 1]) bx(b, W - 0.024, 0.012, 6e-3, c.m("accent"), [0, 0.016, sz * (Dp / 2 - 3e-3)], 25e-4);
      const rnd = c.rnd;
      const pal = ["pink", "blue", "green", "yellow", "purple", "orange", "red"];
      const cols = c.param("colors", Array.from({ length: n }, () => pal[Math.floor(rnd() * pal.length)]));
      for (let i = 0; i < nt; i++) {
        const x = -((n - 1) * pitch) / 2 + i * pitch;
        const t = b.part(`tube${i}`, { p: [x, 0.01, 0] });
        const tr = 85e-4;
        const tw = 9e-4;
        const th = 0.15;
        t.add(lathe([[0, 0], [tr * 0.72, 26e-4], [tr, 85e-4], [tr, th], [tr - tw, th], [tr - tw, 88e-4], [(tr - tw) * 0.7, 26e-4 + tw], [0, tw]], 12, 40), "glass.clear");
        const tin = [[(tr - tw) * 0.7, 36e-4], [tr - tw, 92e-4], [tr - tw, th]];
        const tip = (y) => y <= tin[0][1] ? tin[0][0] : y <= tin[1][1] ? lerp(tin[0][0], tin[1][0], (y - tin[0][1]) / (tin[1][1] - tin[0][1])) : tr - tw;
        const info = { h: th, r: tr, floorY: 2e-3, rimY: th, inner: tin, outer: [[tr * 0.72, 26e-4], [tr, 85e-4], [tr, th]], innerR: tip, outerR: () => tr };
        t.add(torus(85e-4, 1e-3, 5, 20).rotateX(PI / 2), "glass.tinted", { p: [0, 0.1495, 0] });
        const m = liquid(t, info, { level: 0.74, look: "liquid.water", margin: 0.2, name: `liquid${i}` });
        m.userData.color0 = cols[i] ?? "blue";
        b.mark(`slot${i}`, [x, 0.076, 0]);
        if (i === 0) {
          t.mark("inside", [0, info.floorY, 0]);
          t.mark("spout", [0, 0.15, 85e-4], aim([0, 0.3, 1]));
        }
      }
      for (let i = nt; i < n; i++) b.mark(`slot${i}`, [-((n - 1) * pitch) / 2 + i * pitch, 0.076, 0]);
    }
  },
  buretteStand: {
    desc: "Titration burette on a retort stand, 0.8 m: heavy base with a raised white tile, steel rod, large boss and double clamp with rubber jaws, 50 ml glass burette (r 7.5 mm) with bold graduations and tinted liquid, T-handle stopcock (tap part, quarter turn) and drip tip with a drop when open",
    category: "lab",
    tags: ["burette", "titration", "retort stand", "clamp", "chemistry", "lab", "stopcock"],
    slots: { base: "paint.dark", rod: "metal.chrome", clamp: "paint.primary", tap: "plastic.secondary" },
    anchors: ["tap", "tip", "inside", "surface", "top"],
    budget: "medium",
    states: {
      tap: {
        desc: "stopcock open 0..1 (T handle turns a quarter: crosswise = closed, in line with the tube = open); a drop hangs at the tip when open",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const t = obj.getObjectByName("tap");
          if (t) t.rotation.x = (1 - clamp(Number(v))) * (PI / 2);
          vis(obj, "drip", Number(v) > 0.1);
        }
      },
      level: FILL_STATE(0.7),
      color: {
        ...COLOR_STATE("blue"),
        apply: (obj, v) => {
          setLiquidColor(obj, String(v));
          partLook(obj, "drip", liqLooks(String(v))[0]);
        }
      }
    },
    gallery: { open: { state: { tap: 1, level: 0.4, color: "purple" } } },
    build(c) {
      const b = c.b;
      bx(b, 0.2, 0.016, 0.3, c.m("base"), [0, 8e-3, -0.02], 6e-3);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cyl(8e-3, 3e-3, 10), "rubber.black", { p: [sx * 0.085, -0, -0.02 + sz * 0.13] });
      bx(b, 0.12, 0.012, 0.12, "ceramic.white", [0, 0.022, 0.04], 4e-3);
      const rz = -0.09;
      b.add(cyl(0.014, 0.014, 14), c.m("rod"), { p: [0, 0.016, rz] });
      const rodPts = [[1e-3, 0.02]];
      for (let i = 0; i <= 13; i++) rodPts.push([7e-3, lerp(0.02, 0.796, i / 13)]);
      rodPts.push([55e-4, 0.8], [3e-3, 0.8025], [1e-3, 0.803]);
      b.add(lathe(rodPts, 16, 40), c.m("rod"), { p: [0, 0, rz] });
      const cy = 0.56;
      const clamp_ = c.m("clamp");
      bx(b, 0.05, 0.06, 0.05, clamp_, [0, cy, rz], 8e-3);
      b.add(rod([0.025, cy + 0.012, rz], [0.045, cy + 0.012, rz], 5e-3, 5e-3, 8), "metal.chrome");
      b.add(alongX(cyl(0.016, 0.014, 14)), "plastic.dark", { p: [0.045, cy + 0.012, rz] });
      b.add(rod([0.025, cy - 0.014, rz], [0.04, cy - 0.014, rz], 5e-3, 5e-3, 8), "metal.chrome");
      b.add(alongX(cyl(0.013, 0.012, 12)), "plastic.dark", { p: [0.04, cy - 0.014, rz] });
      b.add(rod([0, cy, rz + 0.02], [0, cy, -0.03], 95e-4, 95e-4, 12), "metal.chrome");
      bx(b, 0.07, 0.04, 0.022, clamp_, [0, cy, -0.034], 7e-3);
      b.add(rod([0.035, cy, -0.034], [0.05, cy, -0.034], 4e-3, 4e-3, 8), "metal.chrome");
      b.add(alongX(cyl(0.011, 0.01, 12)), "plastic.dark", { p: [0.05, cy, -0.034] });
      for (const sgn of [-1, 1]) {
        b.add(rod([sgn * 0.026, cy, -0.026], [sgn * 0.0175, cy, 0], 65e-4, 6e-3, 8), clamp_);
        b.add(cyl(6e-3, 0.032, 10), "rubber.black", { p: [sgn * 0.0136, cy - 0.016, 0] });
      }
      const R = 75e-4;
      const tb = b.at({ p: [0, 0.26, 0] });
      const info = vessel(tb, { profile: "beaker", h: 0.52, r: R, wall: 11e-4, lip: "roll", look: "glass.clear" });
      tb.add(torus(R + 4e-4, 13e-4, 5, 18).rotateX(PI / 2), "glass.tinted", { p: [0, 0.519, 0] });
      liquid(tb, info, { level: 0.7, look: "liquid.water", margin: 0.04 });
      const marks = 20;
      for (let i = 0; i <= marks; i++) {
        const y = 0.06 + i / marks * 0.42;
        const major = i % 5 === 0;
        tb.add(band(info.outerR, y, y + (major ? 4e-3 : 24e-4), major ? -0.62 : -0.32, major ? 0.62 : 0.32, 1, 4e-4, 18), doubleSided("ink"));
      }
      tb.add(band(info.outerR, 0.44, 0.47, PI * 0.35, PI * 0.75, 1, 5e-4, 18), doubleSided("paper.white"));
      const fl = b.at({ p: [0, 0.028, 0] });
      const finfo = simpleInner(vessel(fl, { profile: "erlenmeyer", h: 0.095, r: 0.034, wall: 14e-4, lip: "roll", look: "glass.clear", anchors: false }), 22e-4);
      const fy0 = finfo.floorY + 4e-4;
      const fy1 = fy0 + 0.022;
      fl.add(lathe([[5e-4, fy0], [finfo.innerR(fy0 + 1e-3), fy0], [finfo.innerR(fy0 + 0.011), fy0 + 0.011], [finfo.innerR(fy1), fy1], [5e-4, fy1]], 24, 40), colorMat(16172252, "liquid"));
      b.add(lathe([[35e-4, 0.226], [35e-4, 0.236], [R - 2e-4, 0.255], [R, 0.262]], 12, 40), "glass.clear");
      b.add(alongX(cyl(78e-4, 0.036, 14)), "glass.tinted", { p: [-0.018, 0.22, 0] });
      b.add(lathe([[1e-3, 0.15], [18e-4, 0.16], [34e-4, 0.2], [4e-3, 0.214]], 10, 40), "glass.clear");
      const tap = b.part("tap", { p: [-0.018, 0.22, 0] });
      tap.add(alongX(cyl(5e-3, 0.012, 10)), c.m("tap"), { p: [-0.012, 0, 0] });
      tap.add(rbox(0.012, 0.064, 0.014, 5e-3), c.m("tap"), { p: [-0.026, 0, 0] });
      tap.add(rbox(4e-3, 0.05, 4e-3, 15e-4), "paint.white", { p: [-0.033, 0, 0] });
      const drip = b.part("drip", { p: [0, 0.149, 0] });
      drip.add(cyl(11e-4, 0.03, 8, 16e-4), "liquid.water", { p: [0, -0.032, 0] });
      drip.add(sphere(26e-4, 10, 8).scale(1, 1.3, 1), "liquid.water", { p: [0, -0.034, 0] });
      b.mark("tip", [0, 0.15, 0], aim([0, -1, 0], [0, 0, 1]));
      b.mark("top", [0, 0.78, 0]);
    }
  },
  reagentBottle: {
    desc: "Reagent bottle, 15 cm: brown or clear glass with a screw cap, or a 9 cm dropper bottle with a rubber bulb; wrap label (setLabel), liquid with colour and fill states",
    category: "lab",
    tags: ["bottle", "reagent", "chemical", "chemistry", "dropper", "indicator", "acid", "lab"],
    variants: ["brown", "clear", "dropper"],
    slots: { cap: "plastic.dark", band: "paint.primary" },
    anchors: ["grip", "spout", "label", "inside", "surface"],
    tool: { shape: "compact", forward: [0, 1, 0] },
    params: { text: "label text (default per variant)" },
    states: { color: COLOR_STATE("amber"), fill: FILL_STATE(0.7) },
    gallery: {
      clear: { variant: "clear", state: { color: "blue" } },
      dropper: { variant: "dropper", state: { color: "pink" } },
      green: { variant: "clear", state: { color: "green", fill: 0.4 }, slots: { band: "paint.accent", cap: "plastic.primary" } }
    },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const drop = v === "dropper";
      const h = drop ? 0.075 : 0.13;
      const r = drop ? 0.021 : 0.034;
      const glass = v === "clear" ? "glass.clear" : "glass.amber";
      const info = vessel(b, { profile: "bottle", h, r, wall: 15e-4, lip: "roll", look: glass });
      b.add(lathe([[0, 6e-4], [r * 0.95, 6e-4], [r + 3e-4, 4e-3], [r + 3e-4, 7e-3]], 28, 40), "glass.tinted");
      liquid(b, info, { level: 0.7, look: "liquid.water", margin: 0.38 });
      bottleLabel(b, info, h * 0.16, h * 0.5, { text: c.param("text", drop ? "PHENOL-\nPHTHALEIN" : v === "clear" ? "NaOH 0.1 M" : "HCl 0.1 M"), band: c.m("band") });
      const rn = info.outerR(h);
      if (drop) {
        b.add(screwCap(rn * 1.35, 0.014), c.m("cap"), { p: [0, h - 8e-3, 0] });
        b.add(lathe([[0, 0], [rn * 0.9, 0], [rn * 1.05, 6e-3], [rn * 1.25, 0.018], [rn * 1.05, 0.028], [rn * 0.5, 0.034], [0, 0.035]], 18, 50), "rubber.black", { p: [0, h + 6e-3, 0] });
        b.mark("spout", [0, h + 0.03, 0], aim([0, 1, 0], [0, 0, 1]));
      } else {
        b.add(screwCap(rn * 1.32, 0.022), c.m("cap"), { p: [0, h - 0.014, 0] });
        b.mark("spout", [0, h, rn], aim([0, 0.4, 1]));
      }
      b.mark("grip", [0, h * 0.4, 0], gripRot([0, 1, 0], [0, 0, 1]));
    }
  },
  powderJar: {
    desc: "Wide-mouth powder jar, 11 cm: clear glass with a ribbed screw lid (lid part), hazard-band label and an opaque powder heap with a domed, uneven top (white salt, blue copper sulfate or yellow sulfur); open state sets the lid upside down beside the jar (footprint grows to 16 cm); fill scales the heap",
    category: "lab",
    tags: ["jar", "powder", "chemical", "reagent", "salt", "sulfur", "copper sulfate", "lab", "chemistry"],
    variants: ["white", "blue", "yellow"],
    slots: { lid: "plastic.dark", band: "paint.accent" },
    anchors: ["inside", "label", "surface", "grip"],
    tool: { shape: "compact", forward: [0, 1, 0] },
    params: { text: "label text (default per powder)" },
    states: {
      open: {
        desc: "lid off, set down upside down beside the jar (+X)",
        default: false,
        apply: (obj, v) => {
          var _a;
          const l = obj.getObjectByName("lid");
          if (!l) return;
          (_a = l.userData).p0 ?? (_a.p0 = l.position.clone());
          const p0 = l.userData.p0;
          if (v) {
            l.position.set(p0.x + 0.085, 0.02, p0.z + 0.01);
            l.rotation.set(PI, 0, 0);
          } else {
            l.position.copy(p0);
            l.rotation.set(0, 0, 0);
          }
        }
      },
      fill: {
        desc: "powder level 0..1 (scales the heap)",
        default: 0.65,
        range: [0, 1],
        apply: (obj, v) => {
          const m = obj.getObjectByName("powder");
          const s = obj.getObjectByName("surface");
          const n = clamp(Number(v));
          if (m) {
            m.visible = n > 0.02;
            m.scale.y = Math.max(0.01, n / 0.65);
            if (s) s.position.y = m.position.y + m.userData.top * m.scale.y;
          }
        }
      }
    },
    gallery: { blue: { variant: "blue" }, yellow: { variant: "yellow", state: { fill: 0.4 } }, open: { state: { open: true } } },
    build(c) {
      const b = c.b;
      const POW = { white: [16250351, "NaCl"], blue: [4164326, "CuSO4"], yellow: [15914572, "SULFUR"] };
      const [hex, text] = POW[c.variant] ?? POW.white;
      const h = 0.095;
      const r = 0.04;
      const info = vessel(b, { profile: "jar", h, r, wall: 2e-3, lip: "flat", look: "glass.clear" });
      b.add(lathe([[0, 6e-4], [r * 0.85, 6e-4], [r * 0.9 + 4e-4, 35e-4], [r * 0.93 + 4e-4, 6e-3]], 28, 40), "glass.tinted");
      const fy = info.floorY + 5e-4;
      const top = (info.rimY - info.floorY) * 0.65;
      const wallR = (y) => Math.max(2e-3, info.innerR(fy + y) - 9e-4);
      const prof = [[0, 0]];
      for (let i = 0; i <= 3; i++) prof.push([wallR(i / 3 * top), i / 3 * top]);
      const rt = wallR(top);
      for (let i = 1; i <= 4; i++) {
        const f = i / 4;
        prof.push([rt * (1 - f), top + 9e-3 * Math.sin(f * (PI / 2))]);
      }
      const g = lathe(prof, 24, 80);
      const pp = g.getAttribute("position");
      const seed = c.seed % 31;
      for (let i = 0; i < pp.count; i++) {
        const y = pp.getY(i);
        if (y > top - 5e-4) {
          const x = pp.getX(i);
          const z = pp.getZ(i);
          pp.setY(i, y + (noise3(x * 90, z * 90, 0.3, seed) - 0.5) * 6e-3 * Math.min(1, (rt - Math.hypot(x, z)) / 8e-3 + 0.2));
        }
      }
      g.computeVertexNormals();
      tint(g, (x, y, z) => 0.9 + 0.12 * noise3(x * 300, y * 300, z * 300, seed));
      const pw = b.mesh("powder", g, colorMat(hex, "matte"), { p: [0, fy, 0] });
      pw.userData.top = top + 6e-3;
      b.mark("surface", [0, fy + top + 6e-3, 0]);
      bottleLabel(b, info, h * 0.2, h * 0.62, { text: c.param("text", text), band: c.m("band"), off: 12e-4 });
      const lid = b.part("lid", { p: [0, h - 0.012, 0] });
      lid.add(screwCap(info.outerR(h) + 4e-3, 0.02, true), c.m("lid"));
      b.mark("grip", [0, h * 0.5, 0], gripRot([0, 1, 0], [0, 0, 1]));
    }
  },
  labScoop: {
    desc: "Lab scoopula / spatula, 18 cm, lying flat along Z (12 mm tall): stainless strip with a curved half-tube scoop at the +Z end, a flat rounded spatula at the -Z end and a rubber grip sleeve; tip / inside anchors at the scoop",
    category: "lab",
    tags: ["spatula", "scoop", "scoopula", "powder", "chemistry", "lab", "tool"],
    slots: { metal: "metal.brushed", grip: "rubber.accent" },
    anchors: ["grip", "tip", "inside"],
    tool: { shape: "stick", forward: [0, 0, 1] },
    heroScale: 1.6,
    build(c) {
      const b = c.b;
      const metal = c.m("metal");
      const sr = 62e-4;
      const yc = sr + 6e-4;
      const z0 = 0.048;
      const z1 = 0.088;
      b.add(rbox(9e-3, 18e-4, 0.128, 8e-4), metal, { p: [0, 9e-4, -0.012] });
      const th = 7e-4;
      b.add(surface(40, 12, (u, v) => {
        const j = Math.round(v * 12);
        let z;
        let sc;
        if (j === 0) {
          z = z0;
          sc = 0.05;
        } else if (j <= 8) {
          z = lerp(z0, z1, (j - 1) / 7);
          sc = 1;
        } else {
          const t = (j - 8) / 4 * (PI / 2);
          z = z1 + sr * 0.8 * Math.sin(t);
          sc = Math.max(0.05, Math.cos(t));
        }
        let a;
        let rr;
        if (u < 0.45) [a, rr] = [PI + u / 0.45 * PI, sr];
        else if (u < 0.5) [a, rr] = [TAU, lerp(sr, sr - th, (u - 0.45) / 0.05)];
        else if (u < 0.95) [a, rr] = [TAU - (u - 0.5) / 0.45 * PI, sr - th];
        else [a, rr] = [PI, lerp(sr - th, sr, (u - 0.95) / 0.05)];
        const inner = u < 0.45 ? 0 : u < 0.5 ? (u - 0.45) / 0.05 : u < 0.95 ? 1 : 1 - (u - 0.95) / 0.05;
        if (j <= 1) z += inner * th * 1.5;
        return [Math.cos(a) * rr * sc, yc + Math.sin(a) * rr * sc, z];
      }, { closedU: true }), metal);
      for (const sgn of [-1, 1]) b.add(rod([sgn * sr, yc, z0], [sgn * sr, yc, z1], 7e-4, 7e-4, 5), metal);
      b.add(rbox(9e-3, 16e-4, 0.012, 7e-4), metal, { p: [0, 18e-4, z0 - 2e-3], r: [-0.12, 0, 0] });
      const sp = rrectShape(0.015, 0.034, 7e-3);
      b.add(plate(sp, 12e-4, 12e-4, 4e-4, 8), metal, { p: [0, 0, -0.076] });
      b.add(sweep([[0, 34e-4, -0.05], [0, 34e-4, 0.012]], () => [34e-4, 68e-4], { seg: 2, radial: 14, caps: "round", up: [0, 1, 0] }), c.m("grip"));
      for (const z of [-0.04, -0.03, -0.02, -0.01, 0]) b.add(torus(68e-4, 11e-4, 5, 18).scale(1, 0.52, 1), c.m("grip"), { p: [0, 34e-4, z + 12e-4] });
      b.mark("grip", [0, 34e-4, -0.02], gripRot([0, 0, 1], [0, 1, 0]));
      b.mark("tip", [0, yc - sr * 0.4, z1 + sr * 0.8], aim([0, 0, 1]));
      b.mark("inside", [0, yc - sr * 0.8, (z0 + z1) / 2]);
      b.mark("tip2", [0, 12e-4, -0.093], aim([0, 0, -1]));
    }
  }
};
const labB = {
  labBalance: {
    desc: 'Digital lab balance, 22 x 32 cm: white housing, round steel pan, slanted LCD (`display` label mesh: setLabel(obj, "12.345 g", "display")), keys, level bubble; analytical variant adds a glass draft shield',
    category: "lab",
    tags: ["balance", "scale", "weigh", "lab", "chemistry", "digital", "analytical"],
    variants: ["precision", "analytical"],
    slots: { body: "plastic.white", trim: "plastic.grey", pan: "metal.brushed", keys: "plastic.primary" },
    anchors: ["pan", "display"],
    budget: "medium",
    params: { text: 'display text (default "0.000 g")' },
    states: {
      power: {
        desc: "display lit (true) or dark",
        default: true,
        apply: (obj, v) => {
          const d = obj.getObjectByName("display");
          if (d) d.visible = !!v;
          vis(obj, "displayOff", !v);
        }
      }
    },
    gallery: { analytical: { variant: "analytical" } },
    build(c) {
      const b = c.b;
      const body = c.m("body");
      const ana = c.variant === "analytical";
      const W = 0.22;
      const D = 0.32;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cyl(0.01, 8e-3, 12), "rubber.black", { p: [sx * (W / 2 - 0.025), 0, sz * (D / 2 - 0.03)] });
      bx(b, W, 0.07, D, body, [0, 0.043, 0], 0.012);
      bx(b, W - 0.01, 0.012, D - 0.01, c.m("trim"), [0, 0.0135, 0], 5e-3);
      const pz = D / 2 - 0.035;
      const pan = b.at({ p: [0, 0.084, pz - 5e-3], r: [0.3, 0, 0] });
      bx(pan, W - 0.02, 0.016, 0.065, c.m("trim"), [0, 0, 0], 5e-3);
      const disp = pan.at({ p: [0, 82e-4, -6e-3], r: [-PI / 2, 0, 0] });
      disp.add(rbox(0.11, 0.032, 4e-3, 15e-4), "plastic.dark", { p: [0, 0, -15e-4] });
      labelPlate(disp, { w: 0.1, h: 0.026, text: c.param("text", "0.000 g"), bg: "#bfe8c8", fg: "#14301c", plate: false, name: "display" });
      disp.part("displayOff").add(rbox(0.1, 0.026, 1e-3, 4e-4), "plastic.dark", { p: [0, 0, 12e-4] });
      for (let i = 0; i < 4; i++) pan.add(rbox(0.018, 6e-3, 0.012, 3e-3), i === 0 ? "glow.interact" : c.m("keys"), { p: [-0.072 + i * 0.048, 9e-3, 0.022] });
      b.add(cyl(0.012, 0.012, 12), "metal.dark", { p: [0, 0.078, -0.03] });
      b.add(lathe([[0, 0], [0.068, 0], [0.07, 3e-3], [0.07, 6e-3], [0.066, 7e-3], [0, 55e-4]], 36, 40), c.m("pan"), { p: [0, 0.09, -0.03] });
      b.add(torus(0.05, 6e-4, 4, 36).rotateX(PI / 2), "metal.dark", { p: [0, 0.0958, -0.03] });
      b.mark("pan", [0, 0.0955, -0.03]);
      b.add(cyl(9e-3, 4e-3, 14), "metal.chrome", { p: [0.08, 0.078, -0.13] });
      b.add(sphere(6e-3, 12, 6).scale(1, 0.35, 1), "glass.tinted", { p: [0.08, 0.082, -0.13] });
      b.add(sphere(18e-4, 6, 4), "glow.ok", { p: [0.08, 0.0828, -0.13] });
      if (ana) {
        const sh = b.at({ p: [0, 0.078, -0.035] });
        glassShell(sh, { w: 0.2, h: 0.2, d: 0.21, frame: "plastic.grey", frameW: 0.01 });
        bx(sh, 0.2, 0.01, 0.21, "plastic.white", [0, 0.205, 0], 4e-3);
        bx(sh, 0.05, 0.012, 0.02, c.m("trim"), [0, 0.215, 0.07], 4e-3);
      }
    }
  },
  bunsenBurner: {
    desc: "Bunsen burner, 16 cm (+ flame): weighted base, chrome barrel (r 6.5 mm) with a knurled brass air collar with holes (collar part), needle-valve knob and rubber gas hose; flame state off / safety (tall wavy yellow) / blue (slender cone with a bright core)",
    category: "lab",
    tags: ["bunsen", "burner", "flame", "gas", "heat", "chemistry", "lab"],
    slots: { base: "paint.dark", barrel: "metal.chrome", collar: "metal.brass", hose: "rubber.accent" },
    anchors: ["top", "knob"],
    states: {
      flame: {
        desc: "off, safety (tall yellow) or blue (roaring, air open)",
        default: "blue",
        values: ["off", "safety", "blue"],
        apply: (obj, v) => {
          vis(obj, "flameBlue", v === "blue");
          vis(obj, "flameSafety", v === "safety");
          const col = obj.getObjectByName("collar");
          if (col) col.rotation.y = v === "blue" ? 0 : PI / 6;
        }
      }
    },
    gallery: { safety: { state: { flame: "safety" } }, off: { state: { flame: "off" } } },
    build(c) {
      const b = c.b;
      const R = 65e-4;
      const top = 0.158;
      b.add(lathe([[0, 0], [0.045, 0], [0.046, 4e-3], [0.042, 0.014], [0.02, 0.022], [0.012, 0.026], [0, 0.026]], 32, 40), c.m("base"));
      b.add(cyl(0.011, 0.014, 16), c.m("collar"), { p: [0, 0.022, 0] });
      b.add(rod([0, 0.016, -5e-3], [0, 0.016, -0.06], 45e-4, 35e-4, 10), c.m("collar"));
      for (let i = 0; i < 3; i++) b.add(cyl(5e-3, 4e-3, 10, 35e-4).rotateX(-PI / 2), c.m("collar"), { p: [0, 0.016, -0.035 - i * 8e-3] });
      rope(b, { pts: [[0, 0.016, -0.055], [0, 0.01, -0.09], [0.03, 6e-3, -0.14], [0.09, 75e-4, -0.18], [0.15, 0.012, -0.19]], r: 58e-4, look: c.m("hose"), ends: false });
      const gx = 0.172;
      b.add(rod([0.146, 0.012, -0.19], [gx, 0.012, -0.19], 68e-4, 68e-4, 12), c.m("hose"));
      b.add(rod([0.15, 0.012, -0.19], [gx, 0.012, -0.19], 36e-4, 36e-4, 8), c.m("collar"));
      b.add(cyl(0.017, 6e-3, 18), c.m("base"), { p: [gx, 0, -0.19] });
      b.add(cyl(8e-3, 0.036, 14), c.m("collar"), { p: [gx, 5e-3, -0.19] });
      b.add(sphere(0.0105, 12, 8), c.m("collar"), { p: [gx, 0.03, -0.19] });
      b.add(rbox(7e-3, 6e-3, 0.034, 25e-4), "paint.accent", { p: [gx, 0.041, -0.19 + 8e-3] });
      const kp = b.at({ p: [0, 0.012, 0.036] });
      kp.add(rod([0, 0, -0.01], [0, 0, 4e-3], 3e-3, 3e-3, 8), "metal.chrome");
      knob(kp.at({ p: [0, 0, 4e-3] }), { r: 8e-3, look: "plastic.dark", pointer: "paint.white", name: "knobPart" });
      b.mark("knob", [0, 0.012, 0.045], aim([0, 0, 1]));
      b.add(lathe([[R, 0.034], [R, top - 4e-3], [R + 8e-4, top - 2e-3], [R + 6e-4, top], [R - 12e-4, top], [R - 12e-4, top - 0.01]], 20, 40), c.m("barrel"));
      b.add(cyl(R - 12e-4, 1e-3, 14), "ink", { p: [0, top - 0.011, 0] });
      const col = b.part("collar", { p: [0, 0.036, 0] });
      const cg = lathe([[R + 4e-4, 0], [R + 32e-4, 0], [R + 35e-4, 2e-3], [R + 35e-4, 0.018], [R + 32e-4, 0.02], [R + 4e-4, 0.02], [R + 4e-4, 0]], 32, 40);
      const cp = cg.getAttribute("position");
      for (let i = 0; i < cp.count; i++) {
        const y = cp.getY(i);
        const rr = Math.hypot(cp.getX(i), cp.getZ(i));
        if (y > 3e-3 && y < 0.017 && rr > R + 3e-3) {
          const a = Math.atan2(cp.getZ(i), cp.getX(i));
          const f = 1 + 0.06 * Math.max(0, Math.cos(a * 16));
          cp.setXYZ(i, cp.getX(i) * f, y, cp.getZ(i) * f);
        }
      }
      cg.computeVertexNormals();
      col.add(cg, c.m("collar"));
      for (const a of [0, PI]) col.add(faceZ(cyl(34e-4, 16e-4, 10)), doubleSided("ink"), { p: [Math.sin(a) * (R + 33e-4), 0.01, Math.cos(a) * (R + 33e-4)], r: [0, a, 0] });
      const cone = (r, h, wave = 0) => {
        const g = lathe([[0, 0], [r * 0.85, h * 0.03], [r, h * 0.12], [r * 0.82, h * 0.4], [r * 0.45, h * 0.72], [0, h]], 14, 70);
        if (wave) {
          const p = g.getAttribute("position");
          for (let i = 0; i < p.count; i++) {
            const y = p.getY(i);
            const t = y / h;
            p.setX(i, p.getX(i) + Math.sin(t * 9) * wave * t);
            p.setZ(i, p.getZ(i) + Math.cos(t * 7) * wave * 0.5 * t);
          }
          g.computeVertexNormals();
        }
        return g;
      };
      const fb = b.part("flameBlue", { p: [0, top, 0] });
      fxMesh(fb, "flameOuter", cone(8e-3, 0.06), glowFx(4156671, 0.6, 1.6));
      fxMesh(fb, "flameCore", cone(48e-4, 0.026), glowFx(10479871, 0.9, 2.4), { p: [0, 1e-3, 0] });
      const fs = b.part("flameSafety", { p: [0, top, 0] });
      fxMesh(fs, "flameOuter", cone(0.011, 0.09, 4e-3), glowFx(16751142, 0.6, 1.5));
      fxMesh(fs, "flameCore", cone(65e-4, 0.05, 2e-3), glowFx(16769658, 0.8, 2), { p: [0, 2e-3, 0] });
      fxMesh(fs, "flameBase", cone(45e-4, 0.012), glowFx(4880639, 0.6, 1.2));
      b.mark("top", [0, top, 0]);
    }
  },
  hotPlate: {
    desc: "Lab hot plate / stirrer, 20 x 30 cm: white body, bezel-framed glass-ceramic top (plateTop part) with heating rings that glow orange-red with heat, front panel with a temperature display, two knobs (knob part) and a large HOT lamp; heat state 0..1",
    category: "lab",
    tags: ["hot plate", "heater", "stirrer", "heat", "chemistry", "lab", "cooking"],
    slots: { body: "plastic.white", top: "ceramic.white", trim: "plastic.dark", knob: "plastic.primary" },
    anchors: ["top", "knob"],
    states: {
      heat: {
        desc: "plate heat 0..1 (the plate glows red -> orange, rings brighter, HOT lamp lights)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const n = Number(v);
          partLook(obj, "rings", heatLook(Math.min(1, n * 1.05), "plastic.grey"));
          const top = obj.getObjectByName("plateTop");
          const cold = top?.userData.cold ?? "ceramic.white";
          partLook(obj, "plateTop", n > 0.05 ? heatLook(0.15 + n * 0.45, cold) : cold);
          partLook(obj, "hotLamp", n > 0.05 ? glowFx(16726570, 1, 3) : "plastic.dark");
          const k = obj.getObjectByName("knob");
          if (k) k.rotation.z = -n * 4.4;
        }
      }
    },
    gallery: { hot: { state: { heat: 0.9 } } },
    build(c) {
      const b = c.b;
      const W = 0.2;
      const D = 0.3;
      bx(b, W, 0.09, D, c.m("body"), [0, 0.05, 0], 0.012);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cyl(9e-3, 6e-3, 10), "rubber.black", { p: [sx * 0.08, 0, sz * 0.12] });
      bx(b, 0.196, 8e-3, 0.196, c.m("trim"), [0, 0.096, -0.045], 4e-3);
      const pt = b.part("plateTop", { p: [0, 0.1, -0.045] });
      pt.p.g.userData.cold = c.slot("top");
      bx(pt, 0.18, 6e-3, 0.18, c.m("top"), [0, 0, 0], 3e-3);
      const rings = b.part("rings", { p: [0, 0.1032, -0.045] });
      for (const r of [0.03, 0.05, 0.07]) rings.add(torus(r, 26e-4, 4, 40).rotateX(PI / 2).scale(1, 0.55, 1), "plastic.grey");
      b.add(cbox(0.03, 8e-4, 0.012), "paint.accent", { p: [0.07, 0.1004, 0.035] });
      const fp = b.at({ p: [0, 0.048, D / 2] });
      bx(fp, W - 0.02, 0.064, 4e-3, c.m("trim"), [0, 0, 1e-3], 3e-3);
      knob(fp.at({ p: [-0.065, -4e-3, 3e-3] }), { r: 0.014, look: c.m("knob"), skirt: "metal.brushed", name: "knob" });
      knob(fp.at({ p: [0.065, -4e-3, 3e-3] }), { r: 0.014, look: c.m("knob"), skirt: "metal.brushed", name: "stirKnob" });
      bx(fp, 0.06, 0.026, 3e-3, "plastic.grey", [0, 0.013, 4e-3], 2e-3);
      for (const sy of [-1, 1]) fp.add(cbox(0.062, 5e-3, 6e-3, 0), "plastic.grey", { p: [0, 0.013 + sy * 0.0115, 6e-3] });
      for (const sx of [-1, 1]) fp.add(cbox(5e-3, 0.026, 6e-3, 0), "plastic.grey", { p: [sx * 0.0285, 0.013, 6e-3] });
      labelPlate(fp.at({ p: [0, 0.013, 58e-4] }), { w: 0.052, h: 0.019, text: "SET 250\xB0", bg: "#1a0f0c", fg: "#ff5a3a", plate: false, name: "display" });
      b.add(faceZ(cyl(0.0125, 3e-3, 18)), "metal.chrome", { p: [0, 0.03, D / 2 + 3e-3] });
      const hl = b.part("hotLamp", { p: [0, 0.03, D / 2 + 6e-3] });
      hl.add(sphere(95e-4, 14, 8).scale(1, 1, 0.5), "plastic.dark");
      b.mark("knob", [-0.065, 0.044, D / 2 + 0.02], aim([0, 0, 1]));
      b.mark("top", [0, 0.103, -0.045]);
    }
  },
  labMicroscope: {
    desc: "Compound microscope, 36 cm: white cast arm and base with a lamp, square stage with clips, focus knobs, 3-objective turret and an angled eyepiece tube",
    category: "lab",
    tags: ["microscope", "lab", "biology", "science", "lens", "school"],
    slots: { body: "paint.white", metal: "metal.dark", chrome: "metal.chrome", accent: "paint.accent" },
    anchors: ["eyepiece", "stage"],
    budget: "medium",
    states: {
      light: { desc: "illuminator on", default: true, apply: (obj, v) => partLook(obj, "lamp", v ? "glow.warm" : "glass.tinted") }
    },
    build(c) {
      const b = c.b;
      const body = c.m("body");
      const metal = c.m("metal");
      const chrome = c.m("chrome");
      bx(b, 0.15, 0.035, 0.2, body, [0, 0.0175, 0], 0.012);
      bx(b, 0.13, 6e-3, 0.18, metal, [0, 3e-3, 0], 3e-3);
      const s = new Shape();
      s.moveTo(-0.085, 0.03);
      s.lineTo(-0.035, 0.03);
      s.quadraticCurveTo(-0.025, 0.1, -0.03, 0.17);
      s.quadraticCurveTo(-0.02, 0.225, 0.03, 0.235);
      s.lineTo(0.045, 0.27);
      s.quadraticCurveTo(-0.04, 0.29, -0.06, 0.2);
      s.quadraticCurveTo(-0.075, 0.1, -0.085, 0.03);
      s.closePath();
      b.add(extrude(s, 0.034, { bevel: 4e-3, bevelSegs: 2, curveSegs: 10 }).rotateY(-PI / 2), body);
      for (const sgn of [-1, 1]) {
        b.add(alongX(cyl(0.022, 0.012, 20)), metal, { p: [sgn * 0.021 + (sgn > 0 ? 0 : -0.012), 0.1, -0.055] });
        b.add(alongX(cyl(0.012, 0.012, 16)), chrome, { p: [sgn * 0.033 + (sgn > 0 ? 0 : -0.012), 0.1, -0.055] });
      }
      bx(b, 0.04, 0.025, 0.05, body, [0, 0.12, -0.035], 6e-3);
      bx(b, 0.12, 0.01, 0.12, metal, [0, 0.135, 0.02], 4e-3);
      b.add(cyl(0.012, 6e-4, 16), "ink", { p: [0, 0.14, 0.02] });
      for (const sgn of [-1, 1]) b.add(rbox(8e-3, 3e-3, 0.04, 14e-4), chrome, { p: [sgn * 0.03, 0.1415, 0.03], r: [0, sgn * 0.25, 0] });
      bx(b, 0.075, 16e-4, 0.026, "glass.tinted", [0, 0.1408, 0.025], 7e-4);
      b.mark("stage", [0, 0.141, 0.02]);
      b.add(cyl(0.016, 0.02, 16), metal, { p: [0, 0.11, 0.02] });
      const lamp = b.part("lamp", { p: [0, 0.035, 0.02] });
      lamp.add(cyl(0.016, 4e-3, 16), "glow.warm");
      b.add(torus(0.017, 3e-3, 6, 18).rotateX(PI / 2), chrome, { p: [0, 0.037, 0.02] });
      const hy = 0.255;
      bx(b, 0.05, 0.05, 0.08, body, [0, hy, 0], 0.01);
      b.add(lathe([[0, 0], [0.03, 4e-3], [0.032, 0.012], [0.02, 0.018], [0, 0.018]], 24, 40).rotateX(PI), chrome, { p: [0, hy - 0.022, 0.02] });
      const OBJ = [
        [0.035, "paint.primary"],
        [0.042, "paint.accent"],
        [0.05, "paint.secondary"]
      ];
      OBJ.forEach(([len2, band2], i) => {
        const a = i / 3 * TAU + 0.6;
        const ox = Math.sin(a) * 0.016;
        const oz = 0.02 + Math.cos(a) * 0.016;
        const top = hy - 0.035;
        b.add(lathe([[75e-4, 0], [75e-4, len2 * 0.6], [55e-4, len2], [3e-3, len2], [0, len2]], 14, 40).rotateX(PI), chrome, { p: [ox, top, oz] });
        b.add(cyl(78e-4, 3e-3, 14), band2, { p: [ox, top - len2 * 0.45, oz] });
      });
      const ea = 0.6;
      const e0 = [0, hy + 0.02, -0.015];
      const len = 0.09;
      const e1 = [0, e0[1] + Math.cos(ea) * len, e0[2] + Math.sin(ea) * len];
      b.add(rod(e0, e1, 0.014, 0.012, 18), body);
      b.add(rod(e1, [e1[0], e1[1] + Math.cos(ea) * 0.03, e1[2] + Math.sin(ea) * 0.03], 95e-4, 95e-4, 16), metal);
      const eT = [e1[0], e1[1] + Math.cos(ea) * 0.03, e1[2] + Math.sin(ea) * 0.03];
      b.add(cyl(0.011, 6e-3, 16).rotateX(ea), "rubber.black", { p: eT });
      b.add(rod(e0, [e0[0], e0[1] + Math.cos(ea) * 0.03, e0[2] + Math.sin(ea) * 0.03], 0.017, 0.015, 18), c.m("accent"));
      b.mark("eyepiece", [eT[0], eT[1] + Math.cos(ea) * 6e-3, eT[2] + Math.sin(ea) * 6e-3], aim([0, Math.cos(ea), Math.sin(ea)]));
    }
  },
  safetyGoggles: {
    desc: "Safety goggles, 17 cm wide: wrap-around clear lens with a nose-bridge notch in a coloured vented frame, flat elastic strap (9 mm) looping round the back from one side vent to the other with a slide buckle",
    category: "lab",
    tags: ["goggles", "safety", "glasses", "ppe", "lab", "chemistry", "protection"],
    slots: { frame: "plastic.primary", strap: "fabric.dark", lens: "glass.tinted" },
    anchors: ["grip", "eye"],
    tool: { shape: "compact", forward: [0, 0, 1] },
    heroScale: 1.4,
    build(c) {
      const b = c.b;
      const R = 0.095;
      const cz = -0.035;
      const hgt = 0.055;
      const yc = 0.035;
      const a0 = 1.05;
      const yTop = (u) => yc + hgt / 2 - 2e-3 * Math.abs(u);
      const yBot = (u) => yc - hgt / 2 + (Math.abs(u) < 0.26 ? 0.019 * Math.cos(u / 0.26 * (PI / 2)) ** 1.5 : 0);
      const at = (u, y, dr = 0) => {
        const a = u * a0;
        return [Math.sin(a) * (R + dr), y, cz + Math.cos(a) * (R + dr)];
      };
      b.add(surface(24, 4, (u, v) => {
        const uu = u * 2 - 1;
        return at(uu, lerp(yBot(uu), yTop(uu), v));
      }), c.m("lens"));
      const path = [];
      const N = 36;
      for (let i = 0; i <= N; i++) path.push(at(-1 + 2 * i / N, yTop(-1 + 2 * i / N), -2e-3));
      for (let i = 0; i <= N; i++) path.push(at(1 - 2 * i / N, yBot(1 - 2 * i / N), -2e-3));
      b.add(sweep(path, () => [55e-4, 42e-4], { seg: 76, radial: 6, closed: true, curve: "centripetal" }), c.m("frame"));
      const sx = Math.sin(a0) * (R - 6e-3);
      const sz = cz + Math.cos(a0) * (R - 6e-3) - 0.012;
      for (const sgn of [-1, 1]) {
        bx(b, 8e-3, hgt * 0.82, 0.03, c.m("frame"), [sgn * sx, yc, sz], 4e-3);
        for (let i = 0; i < 3; i++) b.add(alongX(cyl(35e-4, 4e-3, 8)), "plastic.dark", { p: [sgn * (sx + 3e-3) - (sgn > 0 ? 0 : 4e-3), yc - 0.012 + i * 0.012, sz + 4e-3] });
        bx(b, 6e-3, 0.016, 8e-3, "plastic.dark", [sgn * (sx - 1e-3), yc, sz - 0.017], 2e-3);
      }
      const strap = [];
      const zb = sz - 0.017;
      const back = 0.118;
      strap.push([-(sx - 1e-3), yc, zb + 4e-3]);
      for (let i = 0; i <= 28; i++) {
        const th = PI - i / 28 * PI;
        strap.push([Math.cos(th) * (sx - 1e-3 + 15e-4 * Math.sin(th)), yc, zb - Math.sin(th) * back]);
      }
      strap.push([sx - 1e-3, yc, zb + 4e-3]);
      const sg = sweep(strap, () => [1e-3, 47e-4], { seg: 48, radial: 6, caps: true, up: [0, 1, 0] });
      tint(sg, (_x, y) => Math.abs(y - yc) > 36e-4 ? 0.75 : 1);
      b.add(sg, c.m("strap"));
      bx(b, 0.024, 0.014, 4e-3, "plastic.dark", [0, yc, zb - back - 8e-4], 15e-4);
      bx(b, 0.016, 35e-4, 5e-3, c.m("frame"), [0, yc, zb - back - 1e-3], 1e-3);
      b.mark("grip", [sx, yc, sz], gripRot([0, 0, 1], [1, 0, 0]));
      b.mark("eye", [0, yc, cz + 0.02]);
    }
  },
  labCoat: {
    desc: "White lab coat hanging on a wall hook rail, 1.1 m (y = 0 at the hem; mount the rail at about 1.85 m): collar, sleeves, pockets with a pen, buttons and a name badge",
    category: "lab",
    tags: ["lab coat", "coat", "doctor", "scientist", "hook", "clothing", "lab", "vet", "clinic"],
    slots: { coat: "cotton", rail: "wood.mid", hooks: "metal.chrome", badge: "paint.primary" },
    anchors: ["hang"],
    build(c) {
      const b = c.b;
      const coat = c.m("coat");
      const L = 1;
      const top = L;
      bx(b, 0.2, 0.09, 0.022, c.m("rail"), [0, top + 0.1, -0.075], 6e-3);
      for (const x of [-0.075, 0.075]) b.add(faceZ(cyl(6e-3, 3e-3, 10)), c.m("hooks"), { p: [x, top + 0.1, -0.064] });
      for (const x of [0]) {
        b.add(sweep([[x, top + 0.09, -0.064], [x, top + 0.075, -0.035], [x, top + 0.06, -0.025], [x, top + 0.075, -0.012]], 4e-3, { seg: 10, radial: 6, caps: "round" }), c.m("hooks"));
        b.add(faceZ(cyl(0.01, 6e-3, 10)), c.m("hooks"), { p: [x, top + 0.09, -0.064] });
      }
      const halfW = (v) => v < 0.13 ? lerp(0.05, 0.25, Math.sin(v / 0.13 * (PI / 2)) ** 0.8) : lerp(0.25, 0.3, (v - 0.13) / 0.87);
      const depth = (v) => v < 0.13 ? lerp(0.04, 0.095, Math.sin(v / 0.13 * (PI / 2))) : v < 0.35 ? 0.095 : lerp(0.095, 0.078, (v - 0.35) / 0.65);
      const zc = 6e-3;
      const yv = (v) => top + 0.04 - v * (L + 0.04);
      const vAt = (yy) => clamp((top + 0.04 - yy) / (L + 0.04));
      const frontZ = (yy, x = 0) => {
        const v = vAt(yy);
        const s = clamp(x / halfW(v), -0.99, 0.99);
        return zc + depth(v) * Math.sqrt(1 - s * s);
      };
      const shell = (k) => (u, v) => {
        const a = u * TAU;
        const fold = (1 + 0.03 * Math.sin(a * 6 + v * 3) * v) * k;
        const pinch = v < 0.1 ? 0.025 * (1 - v / 0.1) * Math.max(0, -Math.cos(a)) ** 2 : 0;
        return [Math.sin(a) * halfW(v) * fold, yv(v) + pinch, zc + Math.cos(a) * depth(v) * fold];
      };
      const g = surface(28, 20, shell(1), { closedU: true, flip: true });
      const lining = surface(28, 20, shell(0.975), { closedU: true });
      tint(lining, () => 0.8);
      b.add(lining, coat);
      tint(g, (x, yy, z) => {
        if (z > 0 && Math.abs(x) < 6e-3) return 0.72;
        if (z < 0 && Math.abs(x) < 6e-3) return yy < 0.32 ? 0.6 : 0.82;
        return z > 0 && yy > top - 0.35 && Math.abs(x) < 0.075 - (top - yy) * 0.12 ? 0.9 : 1;
      });
      b.add(g, coat);
      b.add(sphere(1, 16, 8).scale(0.052, 0.022, 0.037), coat, { p: [0, top + 0.042, zc] });
      b.add(rbox(4e-3, 0.3, 6e-3, 2e-3), coat, { p: [6e-3, 0.17, zc - depth(vAt(0.17)) - 1e-3] });
      for (const sgn of [-1, 1]) {
        b.add(
          sweep([[sgn * 0.045, top + 0.03, frontZ(top + 0.02) - 5e-3], [sgn * 0.075, top - 0.06, frontZ(top - 0.06, 0.075) + 6e-3], [sgn * 0.05, top - 0.28, frontZ(top - 0.28, 0.05) + 4e-3]], () => [0.022, 4e-3], { seg: 10, radial: 6, caps: true, up: [0, 0, 1] }),
          coat
        );
        b.add(
          sweep(
            [
              [sgn * 0.235, top - 0.08, 0],
              [sgn * 0.275, top - 0.3, 0.02],
              [sgn * 0.285, top - 0.55, 0.045],
              [sgn * 0.275, top - 0.66, 0.06]
            ],
            (t) => 0.058 - 0.014 * t,
            { seg: 16, radial: 12, caps: [true, true] }
          ),
          coat
        );
        b.add(torus(0.045, 6e-3, 5, 16).rotateX(PI / 2 - 0.1), coat, { p: [sgn * 0.275, top - 0.655, 0.06] });
        b.add(rbox(0.13, 0.13, 6e-3, 3e-3), coat, { p: [sgn * 0.15, 0.36, frontZ(0.36, 0.15) + 4e-3], r: [0.04, sgn * 0.5, 0] });
      }
      const bz = frontZ(top - 0.33, 0.13);
      b.add(rbox(0.09, 0.1, 6e-3, 3e-3), coat, { p: [-0.13, top - 0.33, bz + 3e-3], r: [0.05, -0.45, 0] });
      b.add(rod([-0.115, top - 0.32, bz + 0.012], [-0.115, top - 0.25, bz + 0.01], 45e-4, 45e-4, 8), "paint.accent");
      b.add(sphere(5e-3, 6, 4), "metal.chrome", { p: [-0.115, top - 0.25, bz + 0.01] });
      bx(b, 0.07, 0.03, 4e-3, c.m("badge"), [0.13, top - 0.3, bz + 4e-3], 2e-3, [0.05, 0.45, 0]);
      bx(b, 0.05, 0.012, 3e-3, "paper.white", [0.13, top - 0.3, bz + 7e-3], 12e-4, [0.05, 0.45, 0]);
      for (let i = 0; i < 4; i++) b.add(faceZ(cyl(7e-3, 3e-3, 10)), "plastic.white", { p: [0.012, top - 0.34 - i * 0.14, frontZ(top - 0.34 - i * 0.14, 0.012) + 1e-3] });
      b.mark("hang", [0, top + 0.075, -0.012]);
    }
  }
};
const POTION_SHAPES = {
  round: { profile: [[0.12, 0], [0.62, 0.05], [0.95, 0.22], [1, 0.36], [0.9, 0.52], [0.36, 0.66], [0.28, 0.72], [0.28, 0.97], [0.33, 1]], h: 0.13, r: 0.042, color: "red" },
  tall: { profile: [[0.9, 0], [1, 0.03], [1, 0.6], [0.92, 0.68], [0.42, 0.78], [0.36, 0.82], [0.36, 0.97], [0.42, 1]], h: 0.17, r: 0.026, color: "blue" },
  square: { profile: [[0.95, 0], [1, 0.03], [1, 0.66], [0.8, 0.74], [0.42, 0.8], [0.4, 0.97], [0.46, 1]], h: 0.12, r: 0.04, color: "green" },
  cone: { profile: [[0.95, 0], [1, 0.03, 1], [0.34, 0.68, 1], [0.3, 0.72], [0.3, 0.97], [0.36, 1]], h: 0.12, r: 0.042, color: "purple" },
  gourd: { profile: [[0.6, 0], [0.9, 0.08], [1, 0.25], [0.85, 0.42], [0.55, 0.5], [0.72, 0.6], [0.75, 0.7], [0.5, 0.82], [0.3, 0.86], [0.3, 0.97], [0.36, 1]], h: 0.14, r: 0.036, color: "orange" },
  vial: { profile: [[0.6, 0], [0.95, 0.03], [1, 0.1], [1, 0.9], [0.9, 0.94], [0.94, 1]], h: 0.09, r: 0.012, color: "pink" }
};
const CONTINENTS = [
  // North America, Greenland
  [52, -102, 15, 26],
  [38, -95, 10, 18],
  [63, -150, 7, 16],
  [22, -102, 7, 8],
  [14, -88, 5, 5],
  [70, -95, 7, 25],
  [58, -72, 8, 10],
  [30, -82, 5, 4],
  [74, -42, 9, 14],
  // South America
  [-4, -62, 13, 15],
  [-20, -55, 11, 10],
  [-38, -66, 11, 5],
  [7, -68, 5, 9],
  [-10, -40, 6, 5],
  // Africa
  [16, 8, 11, 20],
  [18, 28, 10, 12],
  [2, 22, 11, 12],
  [-16, 27, 11, 10],
  [-29, 24, 6, 7],
  [8, 43, 5, 6],
  [-19, 47, 5, 2.5],
  // Europe
  [50, 12, 7, 14],
  [56, 30, 8, 18],
  [41, -4, 4, 5],
  [43, 13, 3, 2.5],
  [63, 15, 7, 6],
  [54, -3, 4, 2.5],
  [65, 27, 5, 6],
  // Asia
  [55, 85, 13, 35],
  [64, 115, 10, 30],
  [42, 78, 10, 22],
  [32, 105, 11, 15],
  [21, 78, 8, 7],
  [15, 101, 7, 5],
  [36, 45, 7, 12],
  [24, 46, 8, 9],
  [68, 65, 7, 18],
  [37, 138, 5, 3],
  [60, 155, 8, 12],
  [48, 135, 6, 8],
  // Oceania, islands
  [-25, 134, 10, 15],
  [-6, 142, 3.5, 9],
  [0, 113, 4, 5],
  [-6, 106, 2, 6],
  [12, 122, 4, 3],
  [-42, 173, 4, 3]
];
function landField(lat, lon, seed = 3) {
  let f = 0;
  for (const [la, lo, rl, rn] of CONTINENTS) {
    let d = lon - lo;
    d = ((d + 180) % 360 + 360) % 360 - 180;
    const q = ((lat - la) / rl) ** 2 + (d / rn) ** 2;
    if (q < 6) f = Math.max(f, Math.exp(-q));
  }
  f += (noise3(lat * 0.08, lon * 0.08, 0.5, seed) - 0.5) * 0.35;
  if (lat < -68) f = Math.max(f, 0.6 + (noise3(lon * 0.05, 0, 3, seed) - 0.5) * 0.3 + (-68 - lat) * 0.05);
  return f;
}
const GLOBE_MATS = /* @__PURE__ */ new Map();
function globeMat(style, sea) {
  const key = `${style}|${sea}`;
  let m = GLOBE_MATS.get(key);
  if (m) return m;
  const w = 512;
  const h = 256;
  const data = new Uint8Array(w * h * 4);
  const C = (hex) => [hex >> 16 & 255, hex >> 8 & 255, hex & 255];
  const seaC = C(sea);
  const deep = C(mix(sea, 663104, 0.35).getHex());
  for (let j = 0; j < h; j++) {
    const lat = (j + 0.5) / h * 180 - 90;
    for (let i = 0; i < w; i++) {
      const lon = ((i + 0.5) / w * 360 - 90 + 540) % 360 - 180;
      const f = landField(lat, lon, 4);
      const k = (j * w + i) * 4;
      let c;
      let a = 255;
      const edge = clamp((f - 0.42) / 0.06);
      if (style === "clouds") {
        const band2 = Math.max(0, Math.cos((lat - 8) * PI / 22)) * 0.35 + Math.max(0, Math.cos((Math.abs(lat) - 55) * PI / 28)) * 0.45;
        const n = noise3(lat * 0.09, lon * 0.06, 1, 9);
        let cl = clamp((band2 + n * 0.8 - 0.62) * 3);
        const dl = lat - 18;
        const dn = (lon + 28) * Math.cos(18 * PI / 180);
        const rr = Math.hypot(dl, dn);
        if (rr < 16) {
          const ang = Math.atan2(dl, dn) + rr * 0.32;
          const arm = 0.5 + 0.5 * Math.cos(ang * 2);
          cl = Math.max(cl, clamp((arm * (1 - rr / 16) * 1.6 + (rr < 2.2 ? -1 : 0)) * 1.2));
        }
        c = [255, 255, 255];
        a = Math.round(cl * 235);
      } else if (style === "data") {
        const dot = Math.hypot((i % 6 - 2.5) / 2.5, (j % 6 - 2.5) / 2.5) < 0.75;
        c = edge > 0.5 ? dot ? [90, 235, 255] : [24, 70, 112] : Math.abs(lat % 15) < 0.6 || Math.abs(lon % 15) < 0.6 ? [28, 60, 104] : [10, 24, 50];
      } else {
        const ice = Math.abs(lat) > 72 + (noise3(lon * 0.05, 1, 2, 4) - 0.5) * 6;
        const s = ice ? [244, 248, 252] : Math.abs(lat) > 50 ? deep : seaC;
        const dry = Math.abs(Math.abs(lat) - 24) < 11 && noise3(lat * 0.1, lon * 0.1, 0, 2) > 0.42;
        const n = 0.9 + 0.2 * noise3(lat * 0.2, lon * 0.2, 1, 5);
        const land = lat < -66 || Math.abs(lat) > 76 ? [240, 244, 248] : dry ? [214, 182, 120] : [Math.round(92 * n), Math.round(150 * n), Math.round(76 * n)];
        c = [lerp(s[0], land[0], edge), lerp(s[1], land[1], edge), lerp(s[2], land[2], edge)];
        if (edge > 0.05 && edge < 0.6) c = [c[0] * 0.7, c[1] * 0.7, c[2] * 0.7];
      }
      data[k] = Math.round(c[0]);
      data[k + 1] = Math.round(c[1]);
      data[k + 2] = Math.round(c[2]);
      data[k + 3] = a;
    }
  }
  const tex = new DataTexture(data, w, h);
  tex.colorSpace = SRGBColorSpace;
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearFilter;
  tex.needsUpdate = true;
  m = new MeshStandardMaterial({ color: 16777215, map: tex, roughness: style === "data" ? 0.3 : 0.45, metalness: 0 });
  if (style === "clouds") {
    m.transparent = true;
    m.depthWrite = false;
    m.roughness = 0.9;
  }
  if (style === "data") {
    m.emissive = new Color(16777215);
    m.emissiveMap = tex;
    m.emissiveIntensity = 0.9;
  }
  m.name = shaderSafeName(`globe_${key}`);
  GLOBE_MATS.set(key, m);
  return m;
}
function latLon(lat, lon, r) {
  const la = lat * PI / 180;
  const lo = lon * PI / 180;
  return [r * Math.cos(la) * Math.sin(lo), r * Math.sin(la), r * Math.cos(la) * Math.cos(lo)];
}
function openBook(b, o) {
  const { w, d } = o;
  const thick = o.thick ?? 0.02;
  const bulge = o.bulge ?? 0.012;
  for (const sgn of [-1, 1]) bx(b, w + 8e-3, 4e-3, d + 0.01, o.cover, [sgn * (w / 2 + 2e-3), 2e-3, 0], 18e-4);
  if (!o.rings) b.add(sweep([[0, 1e-3, -d / 2 - 5e-3], [0, 1e-3, d / 2 + 5e-3]], () => [0.012, 4e-3], { seg: 2, radial: 10, caps: true, up: [0, 1, 0] }), o.cover);
  const ht = (s) => {
    const rise = Math.sin(Math.min(1, s * 2.2) * (PI / 2));
    return 4e-3 + thick * 0.4 + (thick * 0.6 + bulge) * rise - bulge * 0.6 * s * s;
  };
  for (const sgn of [-1, 1]) {
    const g = surface(16, 4, (u, v) => {
      const s = u;
      const x = sgn * (2e-3 + s * (w - 6e-3));
      const z = (v - 0.5) * (d - 6e-3);
      return [x, ht(s), z];
    }, { flip: sgn > 0 });
    tint(g, (x, _y, z) => {
      const s = Math.abs(x) / w;
      const line = Math.abs(Math.sin(z * 300)) > 0.86 && s > 0.12 && s < 0.88 && Math.abs(z) < d * 0.4 ? 0.62 : 1;
      return line;
    });
    b.add(g, o.page);
    const side = [];
    for (let i = 0; i <= 12; i++) {
      const s = i / 12;
      side.push([sgn * (2e-3 + s * (w - 6e-3)), ht(s)]);
    }
    for (const zs of [-1, 1]) {
      const shape = new Shape();
      shape.moveTo(side[0][0], 4e-3);
      for (const [x, y] of side) shape.lineTo(x, y);
      shape.lineTo(side[side.length - 1][0], 4e-3);
      shape.closePath();
      const sg = extrude(shape, 2e-3, { bevel: 0 });
      b.add(sg, o.page, { p: [0, 0, zs * (d / 2 - 4e-3)] });
    }
    b.add(rbox(4e-3, ht(1) - 4e-3, d - 8e-3, 15e-4), o.page, { p: [sgn * (w - 6e-3), (ht(1) + 4e-3) / 2, 0] });
  }
  if (o.rings) {
    for (let i = 0; i < 9; i++) b.add(torus(9e-3, 12e-4, 5, 14).rotateY(PI / 2), o.rings, { p: [0, 0.012, -d / 2 + 0.02 + i * (d - 0.04) / 8] });
  }
  const ls = o.labelScale ?? 1;
  const s0 = 0.55 - (ls - 1) * 0.15;
  const lw = w * 0.62 * ls;
  const lh = d * 0.24 * ls;
  const lx = s0 * (w - 6e-3);
  const lm = labelPlate(b.at({ p: [lx, 0, -d * 0.12], r: [-PI / 2, 0, 0] }), { w: lw, h: lh, text: o.text, bg: "#efe3c4", fg: "#3a2414", plate: false });
  const lg = new PlaneGeometry(lw, lh, 12, 1);
  const lp = lg.getAttribute("position");
  for (let i = 0; i < lp.count; i++) lp.setZ(i, ht(clamp((lx + lp.getX(i)) / (w - 6e-3))) + 12e-4 - 7e-4);
  lg.computeVertexNormals();
  lm.geometry.dispose();
  lm.geometry = lg;
  b.mark("label", [s0 * (w - 6e-3), ht(s0) + 2e-3, -d * 0.12], [-PI / 2, 0, 0]);
  const rib = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const x = -(6e-3 + t * 0.022);
    rib.push([x, ht(Math.abs(x) / (w - 6e-3)) + 11e-4, lerp(-d * 0.42, d / 2 - 6e-3, t)]);
  }
  rib.push([-0.03, ht(0.03 / (w - 6e-3)) * 0.5, d / 2 + 4e-3]);
  rib.push([-0.032, 8e-4, d / 2 + 0.03]);
  b.add(sweep(rib, () => [45e-4, 5e-4], { seg: 24, radial: 4, caps: true, up: [0, 1, 0] }), "fabric.primary");
}
const labC = {
  potionCauldron: {
    desc: "Alchemy cauldron over a campfire, 1.1 m: iron pot (52 cm) hanging on a chain from a lashed wooden tripod, bubbling coloured brew with steam; colour, fill, bubbling and fire states",
    category: "lab",
    tags: ["cauldron", "potion", "alchemy", "witch", "brew", "fire", "magic", "medieval"],
    slots: { pot: "metal.iron", poles: "wood.dark", rope: "straw", logs: "bark" },
    anchors: ["inside", "surface", "top"],
    budget: "large",
    states: {
      color: COLOR_STATE("green", true),
      fill: {
        desc: "brew level 0..1",
        default: 0.75,
        range: [0, 1],
        apply: (obj, v) => {
          setAllLiquid(obj, Number(v));
          const s = obj.getObjectByName("surface");
          const bub = obj.getObjectByName("bubbles");
          if (s && bub) bub.position.y = s.position.y;
          if (bub) bub.visible = Number(v) > 0.05 && bub.userData.on !== false;
        }
      },
      bubbling: {
        desc: "bubbles and steam rising from the brew",
        default: true,
        apply: (obj, v) => {
          const bub = obj.getObjectByName("bubbles");
          if (bub) {
            bub.userData.on = !!v;
            bub.visible = !!v;
          }
          vis(obj, "steam", !!v);
        }
      },
      fire: { desc: "campfire lit", default: true, apply: (obj, v) => vis(obj, "flame", !!v) }
    },
    gallery: { purple: { state: { color: "purple", fire: false, bubbling: false } } },
    build(c) {
      const b = c.b;
      const R = 0.26;
      const H = 0.38;
      const py = 0.22;
      const pot = b.at({ p: [0, py, 0] });
      const info = vessel(pot, { profile: "cauldron", h: H, r: R, wall: 0.012, lip: "roll", look: c.m("pot"), tint: (_x, y) => y < 0.06 ? 0.75 : 0.95 + 0.05 * Math.sin(y * 90) });
      pot.add(torus(R * 0.86, 0.012, 8, 40).rotateX(PI / 2), c.m("pot"), { p: [0, H, 0] });
      liquid(pot, info, { level: 0.75, look: "liquid.water", margin: 0.1 });
      for (let i = 0; i < 3; i++) {
        const a = i / 3 * TAU + PI / 6;
        pot.add(rod([Math.sin(a) * R * 0.38, 0.03, Math.cos(a) * R * 0.38], [Math.sin(a) * R * 0.46, -0.04, Math.cos(a) * R * 0.46], 0.016, 0.012, 8), c.m("pot"));
      }
      for (const sgn of [-1, 1]) pot.add(torus(0.022, 7e-3, 6, 12), c.m("pot"), { p: [sgn * R * 0.88, H - 0.02, 0] });
      const bail = [];
      for (let i = 0; i <= 16; i++) {
        const a = PI - i / 16 * PI;
        bail.push([Math.cos(a) * R * 0.88, H - 0.02 + Math.sin(a) * 0.2, 0]);
      }
      pot.add(sweep(bail, 65e-4, { seg: 24, radial: 6, caps: "round" }), "metal.dark");
      const bub = pot.part("bubbles", { p: [0, 0, 0] });
      const rnd = c.rnd;
      for (let i = 0; i < 9; i++) {
        const a = rnd() * TAU;
        const rr = Math.sqrt(rnd()) * R * 0.62;
        const s = 0.012 + rnd() * 0.022;
        bub.add(sphere(s, 10, 6).scale(1, 0.6, 1), colorMat(16777215, "glass", false), { p: [Math.cos(a) * rr, 2e-3, Math.sin(a) * rr] });
      }
      puffs(pot.at({ p: [0.02, H + 0.04, 0.02] }), { n: 4, r: 0.05, rise: 0.3, seed: c.seed, name: "steam" });
      const apex = [0, 1.12, 0];
      for (let i = 0; i < 3; i++) {
        const a = i / 3 * TAU + PI;
        const foot = [Math.sin(a) * 0.52, 0, Math.cos(a) * 0.52];
        const ext = [apex[0] + (apex[0] - foot[0]) * 0.08, apex[1] + (apex[1] - foot[1]) * 0.08, apex[2] + (apex[2] - foot[2]) * 0.08];
        b.add(rod(foot, ext, 0.024, 0.018, 8), c.m("poles"));
      }
      for (let i = 0; i < 4; i++) b.add(torus(0.032, 6e-3, 5, 14).rotateX(PI / 2 + (i - 1.5) * 0.25), c.m("rope"), { p: [0, apex[1] - 0.03 + i * 0.012, 0] });
      chain(b, { a: [0, apex[1] - 0.04, 0], b: [0, py + H + 0.2, 0], link: 0.03, wire: 4e-3, look: "metal.dark" });
      b.add(sweep([[0, py + H + 0.2, 0], [0.012, py + H + 0.185, 0], [0, py + H + 0.17, 0], [-0.01, py + H + 0.18, 0]], 4e-3, { seg: 8, radial: 6, caps: "round" }), "metal.dark");
      for (let i = 0; i < 15; i++) {
        const a = i / 15 * TAU;
        rockBlob(b.at({ p: [Math.sin(a) * 0.27, 0, Math.cos(a) * 0.27] }), { r: 0.056, look: "stone.dark", seed: c.seed + i });
      }
      for (let i = 0; i < 4; i++) {
        const a = i / 4 * TAU + 0.3;
        b.add(faceted(cyl(0.028, 0.34, 7, 0.022)).rotateX(PI / 2 - 0.5).rotateY(a), c.m("logs"), { p: [Math.sin(a) * -0.03, 0.035, Math.cos(a) * -0.03] });
      }
      b.add(cyl(0.12, 0.012, 14), colorMat(2759188, "flat"), { p: [0, 0, 0] });
      flame(b.at({ p: [0, 0.03, 0] }), { size: 0.17, name: "flame" });
      b.mark("top", [0, py + H, 0]);
    }
  },
  potionBottle: {
    desc: "Potion bottle, 9-17 cm: six glass shapes (round flask, tall, square, cone, gourd, vial) with a cork, twine wrap and a wax seal; glowing coloured potion with colour and fill states",
    category: "lab",
    tags: ["potion", "bottle", "alchemy", "magic", "elixir", "flask", "witch", "rpg"],
    variants: ["round", "tall", "square", "cone", "gourd", "vial"],
    slots: { glass: "glass.clear", cork: "wood.raw", seal: "lacquer.red", twine: "straw" },
    anchors: ["grip", "spout", "inside", "surface"],
    tool: { shape: "compact", forward: [0, 1, 0] },
    heroScale: 1.5,
    states: {
      color: { ...COLOR_STATE("red", true), default: "red" },
      fill: FILL_STATE(0.75),
      corked: { desc: "cork in the neck", default: true, apply: (obj, v) => vis(obj, "cork", !!v) }
    },
    gallery: {
      tall: { variant: "tall", state: { color: "blue" } },
      square: { variant: "square", state: { color: "green" } },
      cone: { variant: "cone", state: { color: "purple" } },
      gourd: { variant: "gourd", state: { color: "orange" } },
      vial: { variant: "vial", state: { color: "pink" } }
    },
    build(c) {
      const b = c.b;
      const v = c.variant in POTION_SHAPES ? c.variant : "round";
      const S = POTION_SHAPES[v];
      const vial = v === "vial";
      const sq = v === "square";
      const vb = sq ? b.at({ r: [0, PI / 4, 0] }) : b;
      const info0 = vessel(vb, { profile: S.profile, h: S.h, r: S.r, wall: vial ? 1e-3 : 18e-4, lip: "roll", look: c.m("glass"), seg: sq ? 4 : v === "gourd" ? 12 : 16 });
      const k = sq ? 0.66 : 1;
      const si = simpleInner(info0, 3e-3);
      const info = sq ? { ...si, inner: si.inner.map(([r, y]) => [r * k, y]), innerR: (y) => si.innerR(y) * k, outerR: (y) => info0.outerR(y) * 0.72 } : si;
      liquid(b, info, { level: 0.75, look: "liquid.water", margin: v === "round" || v === "cone" ? 0.42 : 0.3 });
      const rn = info.outerR(S.h);
      const cork_ = b.part("cork", { p: [0, S.h - S.h * 0.08, 0] });
      cork_.add(cork(rn * 1.05, S.h * 0.16), c.m("cork"));
      b.add(torus(info.outerR(S.h * 0.9) + 12e-4, 16e-4, 4, 16).rotateX(PI / 2), c.m("twine"), { p: [0, S.h * 0.9, 0] });
      b.add(torus(info.outerR(S.h * 0.88) + 12e-4, 16e-4, 4, 16).rotateX(PI / 2), c.m("twine"), { p: [0, S.h * 0.875, 0] });
      if (!vial) {
        b.add(sweep([[0, S.h * 0.88, info.outerR(S.h * 0.88) + 2e-3], [3e-3, S.h * 0.75, info.outerR(S.h * 0.75) + 6e-3], [0, S.h * 0.62, info.outerR(S.h * 0.62) + 3e-3]], 11e-4, { seg: 8, radial: 4 }), c.m("twine"));
        const wy = S.h * 0.62;
        b.add(faceZ(cyl(85e-4, 4e-3, 12)), c.m("seal"), { p: [0, wy, info.outerR(wy) + 1e-3] });
      } else {
        b.add(lathe([[0, 0], [0.022, 0], [0.022, 4e-3], [0.014, 6e-3], [0.014, 0.022], [0.0125, 0.022], [0.0125, 8e-3], [0, 8e-3]], 20, 40), "metal.brass", { p: [0, -0, 0] });
      }
      b.mark("spout", [0, S.h, rn], aim([0, 0.4, 1]));
      b.mark("grip", [0, S.h * 0.35, 0], gripRot([0, 1, 0], [0, 0, 1]));
    }
  },
  herbBundle: {
    desc: "Dried herb bundle, 15 cm, lying on its side along X: stems gathered to a tight waist with three twine wraps at 30 % length, dense leafy heads on the front 60 % (sage, rosemary) or lavender spikes, tiny flower accents; flat-shaded",
    category: "lab",
    tags: ["herb", "bundle", "sage", "lavender", "rosemary", "alchemy", "potion", "ingredient", "apothecary"],
    variants: ["sage", "lavender", "rosemary"],
    slots: { stem: "foliage.dry", twine: "straw" },
    anchors: ["grip"],
    tool: { shape: "stick", forward: [1, 0, 0] },
    gallery: { lavender: { variant: "lavender" }, rosemary: { variant: "rosemary" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const rnd = c.rnd;
      const sage = v === "sage";
      const lav = v === "lavender";
      const flowerLook = (hex) => colorMat(hex, "flat");
      const rose = v === "rosemary";
      const leafA = doubleSided(sage ? colorMat(9215106, "flat") : rose ? colorMat(3099178, "flat") : colorMat(7109978, "flat"));
      const leafB = doubleSided(sage ? colorMat(7768430, "flat") : rose ? colorMat(4153141, "flat") : colorMat(5794122, "flat"));
      const stemLook = rose ? colorMat(6969918, "flat") : c.m("stem");
      const yc = 0.024;
      const xb = -0.06;
      const xw = -0.015;
      const xt = 0.09;
      const n = 11;
      for (let i = 0; i < n; i++) {
        const a = i / n * TAU + rnd() * 0.5;
        const rb = 4e-3 + 9e-3 * Math.sqrt(rnd());
        const rw = 3e-3 + 55e-4 * Math.sqrt(rnd());
        const rt = 8e-3 + 0.012 * Math.sqrt(rnd());
        const pb = [xb + rnd() * 6e-3, yc + Math.sin(a) * rb, Math.cos(a) * rb];
        const pw = [xw, yc + Math.sin(a) * rw, Math.cos(a) * rw];
        const pt = [xt - rnd() * 0.02, yc + Math.sin(a) * rt, Math.cos(a) * rt * 1.2];
        b.add(rod(pb, pw, 24e-4, 22e-4, 5), stemLook);
        b.add(rod(pw, pt, 22e-4, 14e-4, 5), stemLook);
        b.add(sphere(27e-4, 6, 3).scale(0.3, 1, 1), colorMat(12101752, "flat"), { p: [pb[0] - 7e-4, pb[1], pb[2]] });
        const out = [0, Math.sin(a), Math.cos(a)];
        const dir = [pt[0] - pw[0], pt[1] - pw[1], pt[2] - pw[2]];
        const dl = Math.hypot(...dir);
        const du = [dir[0] / dl, dir[1] / dl, dir[2] / dl];
        if (lav) {
          const sc = [pt[0] + du[0] * 0.014, pt[1] + du[1] * 0.014, pt[2] + du[2] * 0.014];
          b.add(ellipsoid(3e-3, 3e-3, 0.017, 6, 4), flowerLook(8018112), { p: sc, r: aim(du) });
          for (let q = 0; q < 5; q++) {
            const t = 3e-3 + q * 58e-4;
            const ang = q * 2.1 + a;
            const rr = 24e-4 * (1 - q / 7);
            b.add(sphere(2e-3, 4, 3), flowerLook(q % 2 ? 9400278 : 6965424), {
              p: [pt[0] + du[0] * t, pt[1] + du[1] * t + Math.sin(ang) * rr, pt[2] + du[2] * t + Math.cos(ang) * rr]
            });
          }
          for (let j = 0; j < 3; j++) {
            const t = 0.25 + j * 0.2;
            const p = [lerp(pw[0], pt[0], t), lerp(pw[1], pt[1], t), lerp(pw[2], pt[2], t)];
            b.add(faceted(ellipsoid(0.012, 16e-4, 35e-4, 4, 2)), j % 2 ? leafA : leafB, { p: [p[0] + 55e-4, p[1] + out[1] * 25e-4, p[2] + out[2] * 25e-4], r: [a, 0.5 * (j % 2 ? 1 : -1), 0] });
          }
          continue;
        }
        if (rose) {
          const k2 = 20;
          for (let j = 0; j < k2; j++) {
            const t = 0.06 + j / (k2 - 1) * 0.94;
            const p = [lerp(pw[0], pt[0], t), lerp(pw[1], pt[1], t), lerp(pw[2], pt[2], t)];
            const ang = j * 2.4 + a;
            const nd = [1.1, Math.sin(ang), Math.cos(ang)];
            const len = 95e-4 - t * 25e-4;
            b.add(faceted(ellipsoid(14e-4, 7e-4, len, 3, 2)), j % 3 ? leafA : leafB, {
              p: [p[0] + nd[0] * len * 0.55, p[1] + nd[1] * len * 0.6, p[2] + nd[2] * len * 0.6],
              r: aim(nd)
            });
          }
          if (i % 4 === 1) for (let j = 0; j < 2; j++) {
            const t = 0.72 + j * 0.14;
            const p = [lerp(pw[0], pt[0], t), lerp(pw[1], pt[1], t), lerp(pw[2], pt[2], t)];
            b.add(sphere(18e-4, 6, 4).scale(1, 0.7, 1), flowerLook(11060462), { p: [p[0], p[1] + out[1] * 22e-4, p[2] + out[2] * 22e-4] });
          }
          continue;
        }
        const k = 7;
        for (let j = 0; j < k; j++) {
          const t = 0.12 + j / (k - 1) * 0.88;
          const p = [lerp(pw[0], pt[0], t), lerp(pw[1], pt[1], t), lerp(pw[2], pt[2], t)];
          const side = j % 2 ? 1 : -1;
          const sz = 0.019 - t * 4e-3;
          b.add(faceted(ellipsoid(sz, 16e-4, sz * 0.45, 5, 2)), j % 3 ? leafA : leafB, {
            p: [p[0] + sz * 0.5, p[1] + out[1] * 5e-3 + side * out[2] * 3e-3, p[2] + out[2] * 5e-3 - side * out[1] * 3e-3],
            r: [a + side * 0.6, side * (0.35 + rnd() * 0.35), (rnd() - 0.5) * 0.5]
          });
        }
      }
      for (let i = 0; i < 3; i++) b.add(torus(0.0105, 2e-3, 5, 18).rotateY(PI / 2), c.m("twine"), { p: [xw - 5e-3 + i * 5e-3, yc, 0] });
      b.add(sphere(34e-4, 6, 4), c.m("twine"), { p: [xw, yc - 0.0105, 2e-3] });
      b.add(sweep([[xw, yc - 0.011, 2e-3], [xw - 8e-3, yc - 0.017, 6e-3], [xw - 0.014, yc - 0.0215, 7e-3]], 14e-4, { seg: 6, radial: 4 }), c.m("twine"));
      b.add(sweep([[xw, yc - 0.011, 2e-3], [xw + 6e-3, yc - 0.018, -2e-3], [xw + 9e-3, yc - 0.0215, -5e-3]], 14e-4, { seg: 6, radial: 4 }), c.m("twine"));
      b.mark("grip", [xw - 0.02, yc, 0], gripRot([1, 0, 0], [0, 1, 0]));
    }
  },
  crystalCluster: {
    desc: "Crystal cluster, 14 cm: faceted hexagonal gem points of amethyst, quartz, citrine or emerald on a dark rock base (flat-shaded, gem finish)",
    category: "lab",
    tags: ["crystal", "gem", "amethyst", "quartz", "mineral", "alchemy", "magic", "geology"],
    variants: ["amethyst", "quartz", "citrine", "emerald"],
    slots: { rock: "stone.dark" },
    anchors: ["top"],
    gallery: { quartz: { variant: "quartz" }, citrine: { variant: "citrine" }, emerald: { variant: "emerald" } },
    build(c) {
      const b = c.b;
      const GEM = { amethyst: 10116064, quartz: 15135999, citrine: 15773744, emerald: 3129201 };
      const hex = GEM[c.variant] ?? GEM.amethyst;
      const quartz = c.variant === "quartz";
      const emerald = c.variant === "emerald";
      const gem = quartz ? colorMat(14479359, "tinted") : colorMat(hex, "gem");
      const gem2 = quartz ? colorMat(16055295, "tinted") : colorMat(mix(hex, 16777215, 0.35).getHex(), "gem");
      const rg = blob([0.06, 0.06 * 0.45, 0.06 * (0.85 + c.seed % 3 * 0.05)], { seed: c.seed, amp: 0.2, detail: 2, smoothDeg: 38 });
      tint(rg, (x, y, z) => 0.84 + 0.16 * noise3(x * 14, y * 14, z * 14, c.seed) + (y > 0 ? 0.04 : -0.04));
      b.add(rg, c.m("rock"), { p: [0, 0.06 * 0.45 * 0.78, 0] });
      const rnd = c.rnd;
      const pts = [
        [0, 0, 0.12, 0.016],
        [0.025, 0.015, 0.09, 0.012],
        [-0.028, 0.01, 0.085, 0.013],
        [0.01, -0.03, 0.075, 0.011],
        [-0.012, 0.03, 0.07, 0.01],
        [0.035, -0.012, 0.06, 9e-3],
        [-0.035, -0.02, 0.055, 9e-3]
      ];
      let topY = 0;
      pts.forEach(([x, z, h, r], i) => {
        const tipR = 3e-4;
        const prof = emerald ? [[tipR, 0], [r, 0], [r, h * 0.93], [r * 0.78, h], [tipR, h]] : [[tipR, 0], [r, 0], [r, h * 0.66], [r * 0.18, h * 0.97], [tipR, h]];
        const g = faceted(lathe(prof, 6, 10, rnd() * 0.5));
        const tilt = Math.hypot(x, z) > 1e-3 ? 0.45 + rnd() * 0.25 : 0.05;
        const dir = Math.atan2(x, z);
        b.add(g, i % 3 === 1 ? gem2 : gem, { p: [x * 0.85, 0.016, z * 0.85], r: [Math.cos(dir) * tilt, 0, -Math.sin(dir) * tilt] });
        topY = Math.max(topY, 0.016 + h * Math.cos(tilt));
      });
      b.mark("top", [0, topY, 0]);
    }
  },
  recipeBook: {
    desc: "Book: open leather recipe book / grimoire (36 cm open), closed field journal with a strap, or an open spiral-bound manual; page label (`label`, setLabel) and anchor",
    category: "lab",
    tags: ["book", "recipe", "grimoire", "spellbook", "journal", "manual", "alchemy", "notebook", "archaeology"],
    variants: ["open", "journal", "manual"],
    slots: { cover: "leather", page: "paper.white", accent: "metal.brass" },
    anchors: ["label", "grip"],
    tool: { shape: "compact", forward: [0, 1, 0] },
    params: { text: "page / cover text" },
    gallery: { journal: { variant: "journal" }, manual: { variant: "manual" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const parch = colorMat(15787204, "paper");
      if (v === "journal") {
        const W = 0.15;
        const Dd = 0.21;
        const T = 0.026;
        bx(b, W, 4e-3, Dd, c.m("cover"), [0, 2e-3, 0], 18e-4);
        bx(b, W, 4e-3, Dd, c.m("cover"), [0, T - 2e-3, 0], 18e-4);
        bx(b, 8e-3, T, Dd, c.m("cover"), [-W / 2 + 2e-3, T / 2, 0], 35e-4);
        bx(b, W - 8e-3, T - 8e-3, Dd - 8e-3, parch, [2e-3, T / 2, 0], 15e-4);
        b.add(rbox(0.012, T + 2e-3, Dd + 2e-3, 1e-3), "fabric.dark", { p: [W / 2 - 0.022, T / 2, 0], s: [1, 1, 1] });
        b.add(rbox(0.012, 15e-4, Dd + 2e-3, 6e-4), "fabric.dark", { p: [W / 2 - 0.022, T + 8e-4, 0] });
        b.add(sweep([[-0.03, 0.01, Dd / 2], [-0.03, 3e-3, Dd / 2 + 0.03], [-0.025, 1e-3, Dd / 2 + 0.05]], () => [4e-3, 6e-4], { seg: 8, radial: 4, caps: true, up: [0, 1, 0] }), "fabric.accent");
        labelPlate(b.at({ p: [-0.01, T + 8e-4, -0.03], r: [-PI / 2, 0, 0] }), { w: 0.08, h: 0.035, text: c.param("text", "FIELD\nJOURNAL"), bg: "#efe3c4", fg: "#3a2414", plate: c.m("accent"), t: 1e-3 });
        b.mark("label", [-0.01, T + 2e-3, -0.03], [-PI / 2, 0, 0]);
        b.mark("grip", [0, T / 2, 0], gripRot([0, 0, -1], [0, 1, 0]));
        return;
      }
      const manual = v === "manual";
      openBook(b, {
        w: manual ? 0.21 : 0.17,
        d: manual ? 0.28 : 0.24,
        cover: c.m("cover", manual ? "plastic.grey" : "leather"),
        page: manual ? c.m("page") : parch,
        text: c.param("text", manual ? "CUT THE\n3RD WIRE" : "ELIXIR OF\nVIGOUR"),
        labelScale: manual ? 1.3 : 1,
        rings: manual ? "metal.chrome" : void 0,
        bulge: manual ? 2e-3 : 0.012,
        thick: manual ? 8e-3 : 0.02
      });
      if (!manual) {
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(rbox(0.022, 55e-4, 0.022, 2e-3), c.m("accent"), { p: [sx * 0.165, 25e-4, sz * 0.118] });
      }
      b.mark("grip", [0.1, 0.01, 0], gripRot([0, 0, -1], [0, 1, 0]));
    }
  },
  bookLectern: {
    desc: "Wooden lectern, 1.15 m, with a large open recipe book / grimoire (45 cm open) on its sloped desk against a raised book-stop lip: plinth, turned column with two brass beads, brass trim; large page label (`label`) and anchor",
    category: "lab",
    tags: ["lectern", "book stand", "podium", "grimoire", "alchemy", "library", "recipe", "church"],
    slots: { wood: "wood.dark", trim: "wood.mid", cover: "leather", accent: "metal.brass" },
    anchors: ["top", "label"],
    params: { text: "page text" },
    build(c) {
      const b = c.b;
      const wood = c.m("wood");
      bx(b, 0.5, 0.06, 0.42, wood, [0, 0.03, 0], 0.012);
      bx(b, 0.42, 0.04, 0.34, c.m("trim"), [0, 0.08, 0], 0.01);
      b.add(lathe([[0.08, 0], [0.08, 0.03], [0.055, 0.06], [0.05, 0.3], [0.058, 0.33], [0.05, 0.36], [0.045, 0.7], [0.06, 0.74], [0.07, 0.78], [0, 0.78]], 8, 40), c.m("trim"), { p: [0, 0.1, 0] });
      b.add(torus(0.054, 6e-3, 6, 16).rotateX(PI / 2), c.m("accent"), { p: [0, 0.43, 0] });
      b.add(lathe([[0.046, 0], [0.062, 0.012], [0.062, 0.026], [0.046, 0.038]], 8, 40), c.m("trim"), { p: [0, 0.66, 0] });
      b.add(torus(0.05, 6e-3, 6, 16).rotateX(PI / 2), c.m("accent"), { p: [0, 0.715, 0] });
      const ang = 0.38;
      const desk = b.at({ p: [0, 1, 0], r: [ang, 0, 0] });
      bx(desk, 0.56, 0.04, 0.42, wood, [0, 0, 0], 0.01);
      bx(desk, 0.5, 0.012, 0.36, c.m("trim"), [0, 0.024, 0], 5e-3);
      bx(desk, 0.56, 0.065, 0.03, wood, [0, 0.045, 0.195], 8e-3);
      bx(desk, 0.52, 8e-3, 0.034, c.m("accent"), [0, 0.079, 0.195], 3e-3);
      const brk = lathe([[1e-3, 0.86], [0.078, 0.86], [0.09, 0.875], [0.19, 0.985], [1e-3, 0.985]], 4, 30, PI / 4);
      const bp = brk.getAttribute("position");
      for (let i = 0; i < bp.count; i++) if (bp.getY(i) > 0.95) bp.setY(i, 1 - 0.02 / Math.cos(ang) - bp.getZ(i) * Math.tan(ang) + 6e-3);
      brk.computeVertexNormals();
      b.add(brk, wood);
      const book = desk.at({ p: [0, 0.03, -0.025] });
      openBook(book, { w: 0.215, d: 0.3, cover: c.m("cover"), page: colorMat(15787204, "paper"), text: c.param("text", "ELIXIR\nOF VIGOUR"), labelScale: 1.35, bulge: 0.016, thick: 0.034 });
      b.mark("top", [0, 1.06, 0], [ang, 0, 0]);
    }
  },
  anatomyHeart: {
    desc: "Anatomical heart model, 33 cm on a stand: one tapered ventricle mass with the apex towards the heart's left (+X), darker right ventricle, atria, aorta and pulmonary trunk as separate parts part0..part5 (userData.explode vectors), coronary vessels, capped vessel ends, label0..5 anchors; explode state (numbered label plates on leader lines appear when exploded)",
    category: "lab",
    tags: ["heart", "anatomy", "model", "medical", "biology", "organ", "education", "school"],
    slots: { muscle: "food.cherry", base: "plastic.dark" },
    budget: "medium",
    anchors: ["part0", "part1", "part2", "part3", "part4", "part5", "label0", "label3"],
    states: {
      explode: {
        desc: "parts pulled apart along their explode vectors 0..1 (label guides show above 0.9)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          var _a;
          for (let i = 0; i < 6; i++) {
            const p = obj.getObjectByName(`part${i}`);
            if (!p) continue;
            const e = p.userData.explode;
            (_a = p.userData).p0 ?? (_a.p0 = p.position.toArray());
            const p0 = p.userData.p0;
            if (e) p.position.set(p0[0] + e[0] * Number(v), p0[1] + e[1] * Number(v), p0[2] + e[2] * Number(v));
          }
          const g = obj.getObjectByName("guides");
          if (g) {
            g.visible = Number(v) > 0.9;
            g.scale.setScalar(g.visible ? 1 : 1e-4);
          }
        }
      }
    },
    gallery: { exploded: { state: { explode: 1 } } },
    build(c) {
      const b = c.b;
      const red = colorMat(12071482, "gloss");
      const red2 = colorMat(13125710, "gloss");
      const rvLook = colorMat(9054794, "gloss");
      const art = colorMat(14697534, "gloss");
      const vein = colorMat(4482756, "gloss");
      const fat = colorMat(15255146, "gloss");
      const inner = colorMat(15773864, "satin");
      const innerV = colorMat(11057388, "satin");
      b.add(lathe([[0, 0], [0.07, 0], [0.072, 6e-3], [0.06, 0.018], [0, 0.02]], 28, 40), c.m("base"));
      b.add(rod([0, 0.02, 0], [0, 0.085, -0.01], 5e-3, 5e-3, 8), "metal.chrome");
      b.add(lathe([[1e-3, 0], [8e-3, 0], [8e-3, 6e-3], [0.016, 0.014], [0.0135, 0.0155], [1e-3, 9e-3]], 16, 40), "metal.chrome", { p: [0, 0.079, -9e-3] });
      b.add(torus(65e-4, 22e-4, 6, 14).rotateX(PI / 2), c.m("base"), { p: [0, 0.074, -9e-3] });
      const cy = 0.15;
      const parts = [];
      const P = (i, p, e) => {
        const pp = b.part(`part${i}`, { p });
        pp.p.g.userData.explode = e;
        parts[i] = { p, e, label: [0, 0, 0] };
        return pp;
      };
      const L = (pp, i, at) => {
        pp.mark(`label${i}`, at);
        parts[i].label = at;
      };
      const cap = (pp, p, dir, r, look, wall = look === inner ? art : vein) => {
        pp.add(faceZ(cyl(r * 1.04, 24e-4, 14)), wall, { p, r: aim(dir) });
        pp.add(faceZ(cyl(r * 0.7, 3e-3, 12)), look, { p, r: aim(dir) });
      };
      const tilt = 0.42;
      const prof = [[0, -0.078], [0.01, -0.072], [0.026, -0.052], [0.04, -0.025], [0.048, 0], [0.05, 0.02], [0.045, 0.036], [0.03, 0.048], [0, 0.052]];
      const rAt = (y) => {
        for (let i = 1; i < prof.length; i++) if (y <= prof[i][1]) return lerp(prof[i - 1][0], prof[i][0], (y - prof[i - 1][1]) / (prof[i][1] - prof[i - 1][1]));
        return 0;
      };
      const vm = lathe(prof, 28, 80);
      const vp = vm.getAttribute("position");
      for (let i = 0; i < vp.count; i++) {
        const x = vp.getX(i);
        const y = vp.getY(i);
        const z = vp.getZ(i);
        const n = 1 + (noise3(x * 30, y * 30, z * 30, 3) - 0.5) * 0.12;
        vp.setXYZ(i, x * n * 1.05, y, z * n * 0.85);
      }
      vm.computeVertexNormals();
      vm.rotateZ(tilt);
      tint(vm, (x, _y, z) => x < -8e-3 && z > -0.02 ? [0.78, 0.62, 0.86] : x < 0 && z > -0.02 ? [0.9, 0.82, 0.93] : 1);
      const surf = (y, a, off = 2e-3) => {
        const v = new Vector3(Math.sin(a) * (rAt(y) * 1.05 + off), y, Math.cos(a) * (rAt(y) * 0.85 + off));
        v.applyAxisAngle(new Vector3(0, 0, 1), tilt);
        return [v.x, v.y, v.z];
      };
      const lv = P(0, [8e-3, cy - 0.01, 0], [0.05, -0.04, 0]);
      lv.add(vm, red);
      L(lv, 0, [0.045, -0.03, 0.035]);
      const lad = [];
      for (let i = 0; i <= 8; i++) lad.push(surf(0.045 - i / 8 * 0.11, -0.25 + i / 8 * 0.25, 1e-3));
      lv.add(sweep(lad, (t) => 3e-3 * (1 - t * 0.5), { seg: 20, radial: 6, caps: true }), art);
      const cx = [];
      for (let i = 0; i <= 10; i++) cx.push(surf(0.034, -1.6 + i / 10 * 2.9, 1e-3));
      lv.add(sweep(cx, 3e-3, { seg: 24, radial: 6, caps: true }), art);
      lv.add(sweep(cx.slice(2, 8).map((p) => [p[0], p[1] + 4e-3, p[2]]), 35e-4, { seg: 14, radial: 5, caps: true }), fat);
      const br = [];
      for (let i = 0; i <= 6; i++) br.push(surf(0.03 - i / 6 * 0.07, 0.8 + i / 6 * 0.35, 1e-3));
      lv.add(sweep(br, (t) => 25e-4 * (1 - t * 0.5), { seg: 14, radial: 5, caps: true }), art);
      const rca = [];
      for (let i = 0; i <= 6; i++) rca.push(surf(0.03 - i / 6 * 0.06, -0.9 - i / 6 * 0.5, 1e-3));
      lv.add(sweep(rca, (t) => 25e-4 * (1 - t * 0.5), { seg: 14, radial: 5, caps: true }), vein);
      const rv = P(1, [-0.022, cy + 0, 0.02], [-0.05, -0.02, 0.05]);
      rv.add(blob([0.03, 0.04, 0.022], { amp: 0.05, detail: 2, smoothDeg: 70, seed: 5 }), rvLook, { r: [0, 0, 0.35] });
      L(rv, 1, [-0.03, -0.01, 0.025]);
      const la = P(2, [0.03, cy + 0.06, -0.015], [0.05, 0.03, -0.03]);
      la.add(blob([0.028, 0.024, 0.03], { amp: 0.06, detail: 2, smoothDeg: 70, seed: 7 }), red2);
      L(la, 2, [0.03, 0, 0]);
      const ra = P(3, [-0.035, cy + 0.055, 0], [-0.06, 0.03, 0]);
      ra.add(blob([0.03, 0.028, 0.03], { amp: 0.06, detail: 2, smoothDeg: 70, seed: 9 }), rvLook);
      ra.add(rod([0, 0.02, -5e-3], [0, 0.07, -0.01], 0.012, 0.011, 10), vein);
      cap(ra, [0, 0.0705, -0.01], [0, 1, 0], 0.011, innerV);
      ra.add(rod([0, -0.02, -5e-3], [0, -0.05, -0.01], 0.011, 0.01, 10), vein);
      cap(ra, [0, -0.0505, -0.01], [0, -1, 0], 0.01, innerV);
      L(ra, 3, [-0.03, 0, 0]);
      const ao = P(4, [0, cy + 0.06, 0], [0, 0.06, 0]);
      const arch = [[-5e-3, -0.01, 0.012], [-4e-3, 0.05, 8e-3], [0.02, 0.085, -5e-3], [0.045, 0.07, -0.02], [0.05, 0.02, -0.03]];
      ao.add(sweep(arch, 0.013, { seg: 24, radial: 12, caps: true }), art);
      cap(ao, [0.05, 0.019, -0.03], [0, -1, -0.2], 0.013, inner);
      for (const [x, z] of [
        [5e-3, 0],
        [0.02, -6e-3],
        [0.033, -0.012]
      ]) {
        ao.add(rod([x, 0.08, z], [x, 0.115, z], 45e-4, 4e-3, 8), art);
        cap(ao, [x, 0.1155, z], [0, 1, 0], 4e-3, inner);
      }
      L(ao, 4, [0.02, 0.09, 0]);
      const pu = P(5, [-8e-3, cy + 0.05, 0.03], [-0.01, 0.04, 0.06]);
      pu.add(sweep([[0, -0.02, 0], [4e-3, 0.025, 4e-3], [0.02, 0.045, -0.01], [0.045, 0.045, -0.025]], 0.011, { seg: 18, radial: 10, caps: true }), vein);
      cap(pu, [0.0455, 0.045, -0.0253], [1, 0, -0.6], 0.011, innerV);
      pu.add(sweep([[0.01, 0.04, -4e-3], [-0.02, 0.05, -0.02], [-0.045, 0.045, -0.03]], 8e-3, { seg: 12, radial: 8, caps: true }), vein);
      cap(pu, [-0.0455, 0.045, -0.0303], [-1, -0.15, -0.35], 8e-3, innerV);
      L(pu, 5, [0, 0.03, 0.01]);
      const gd = b.part("guides");
      const plateOff = [[0.07, -0.03, 0.03], [-0.07, -0.04, 0.03], [0.07, 0.03, 0.02], [-0.07, 0.02, 0.02], [0.06, 0.05, 0.02], [-0.06, 0.06, 0.03]];
      const leaders = [];
      const tiles = [];
      parts.forEach((pt, i) => {
        const a = [pt.p[0] + pt.e[0] + pt.label[0] * 0.5, pt.p[1] + pt.e[1] + pt.label[1] * 0.5, pt.p[2] + pt.e[2] + pt.label[2] * 0.5];
        const z = [pt.p[0] + pt.e[0] + pt.label[0] + plateOff[i][0], pt.p[1] + pt.e[1] + pt.label[1] + plateOff[i][1], pt.p[2] + pt.e[2] + pt.label[2] + plateOff[i][2]];
        leaders.push(rod(a, z, 16e-4, 16e-4, 6));
        leaders.push(sphere(28e-4, 8, 6).translate(z[0], z[1], z[2] - 4e-3));
        tiles.push(rbox(0.032, 0.032, 0.014, 3e-3).translate(z[0], z[1], z[2] - 5e-3));
        noShadow(labelPlate(gd.at({ p: [z[0], z[1], z[2] + 21e-4] }), { w: 0.026, h: 0.026, text: String(i + 1), bg: "#f4f1ea", fg: "#1e1f24", plate: false, name: `tag${i}` }));
      });
      fxMesh(gd, "leaders", merge(leaders, false), "ink");
      fxMesh(gd, "tiles", merge(tiles, false), "plastic.dark");
    }
  },
  worldGlobe: {
    desc: "Globe, 48 cm: desk globe (painted continents with polar caps, full brass meridian ring on a 23.5 deg tilted axis, wooden stand), data globe (dark sphere, glowing dot-matrix land, city spikes and arcs) or weather globe (cloud bands and a glowing storm); spin part, latLon anchors",
    category: "lab",
    tags: ["globe", "earth", "world", "map", "geography", "data", "weather", "planet", "school"],
    variants: ["desk", "data", "weather"],
    slots: { stand: "wood.dark", meridian: "metal.brass", ocean: "water.sea" },
    anchors: ["spin", "pivot", "top"],
    budget: "medium",
    params: { points: "data globe: [lat, lon, height 0..1][] spikes (default a few cities)" },
    states: {
      spin: {
        desc: "rotation about the tilted axis in radians (spin part rotation.y); a surface point is spin.localToWorld(latLon(lat, lon, userData.globeR)) with lon 0 facing +Z at spin 0",
        default: 0,
        range: [0, TAU],
        apply: (obj, v) => {
          const s = obj.getObjectByName("spin");
          if (s) s.rotation.y = Number(v);
        }
      }
    },
    gallery: { data: { variant: "data" }, weather: { variant: "weather" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const R = 0.15;
      const Rm = R + 0.015;
      const neck = 0.15;
      const cy = neck + Rm;
      const tilt = 23.5 * PI / 180;
      const data = v === "data";
      const brass = c.m("meridian");
      if (data) {
        b.add(lathe([[0, 0], [0.11, 0], [0.115, 8e-3], [0.1, 0.024], [0, 0.026]], 40, 40), "plastic.dark");
        b.add(torus(0.106, 3e-3, 6, 48).rotateX(PI / 2), "glow.interact", { p: [0, 0.016, 0] });
        b.add(rod([0, 0.02, 0], [0, cy - R - 4e-3, 0], 0.012, 8e-3, 14), "metal.chrome");
        b.add(cyl(0.02, 6e-3, 16), "metal.chrome", { p: [0, cy - R - 8e-3, 0] });
      } else {
        b.add(lathe([[0, 0], [0.11, 0], [0.112, 0.012], [0.095, 0.026], [0.032, 0.036], [0.022, 0.06], [0.03, 0.075], [0.018, 0.09], [0.016, 0.12], [0.026, 0.13], [0.016, 0.14], [0.012, neck], [0, neck]], 28, 40), c.m("stand"));
        b.add(torus(0.026, 4e-3, 6, 20).rotateX(PI / 2), brass, { p: [0, 0.13, 0] });
        b.add(lathe([[0, 0], [0.016, 0], [0.018, 0.012], [0, 0.014]], 16, 40), brass, { p: [0, neck - 2e-3, 0] });
      }
      const ax = b.at({ p: [0, cy, 0], r: [0, 0, -tilt] });
      if (!data) {
        ax.add(torus(Rm, 42e-4, 6, 72).scale(1, 1, 2), brass);
        for (let i = 0; i < 36; i++) {
          const a = i / 36 * TAU;
          ax.add(cbox(4e-3, 12e-4, 8e-4, 0), "ink", { p: [Math.cos(a) * Rm, Math.sin(a) * Rm, 87e-4], r: [0, 0, a] });
        }
      }
      for (const sgn of [-1, 1]) {
        ax.add(cyl(4e-3, data ? 0.012 : Rm - R + 8e-3, 8), brass, { p: [0, sgn > 0 ? R - 2e-3 : -(data ? R + 0.01 : Rm + 6e-3), 0] });
        ax.add(sphere(65e-4, 10, 6), brass, { p: [0, sgn * (data ? R + 8e-3 : Rm + 6e-3), 0] });
      }
      const spin = ax.part("spin");
      spin.p.g.userData.globeR = R;
      const sea = tokenColor("water.sea").getHex();
      spin.mesh("globe", new SphereGeometry(R, 40, 28), globeMat(data ? "data" : "desk", sea));
      if (data) {
        const pts = c.param("points", [
          [40.7, -74, 0.9],
          [51.5, -0.1, 0.7],
          [35.7, 139.7, 1],
          [-33.9, 151.2, 0.5],
          [37.8, -122.4, 0.8],
          [19.1, 72.9, 0.6],
          [-23.5, -46.6, 0.55],
          [30, 31.2, 0.4]
        ]);
        for (const [la, lo, hh] of pts) {
          const p0 = latLon(la, lo, R);
          const p1 = latLon(la, lo, R + 0.02 + 0.07 * hh);
          spin.add(rod(p0, p1, 35e-4, 2e-3, 6), "glow.interact");
          spin.add(sphere(8e-3, 10, 6), "glow.hot", { p: p1 });
          spin.add(torus(9e-3, 16e-4, 4, 16), "glow.hot", { p: latLon(la, lo, R + 1e-3), r: aim(p0) });
        }
        const arcs = [[0, 1], [1, 5], [4, 2], [2, 3], [0, 6], [1, 7]];
        for (const [i0, i1] of arcs) {
          const A = new Vector3(...latLon(pts[i0][0], pts[i0][1], 1));
          const Bv = new Vector3(...latLon(pts[i1][0], pts[i1][1], 1));
          const path = [];
          for (let k = 0; k <= 20; k++) {
            const t = k / 20;
            const q = A.clone().lerp(Bv, t).normalize().multiplyScalar(R + 4e-3 + Math.sin(t * PI) * 0.05 * A.distanceTo(Bv));
            path.push([q.x, q.y, q.z]);
          }
          spin.add(sweep(path, 22e-4, { seg: 16, radial: 4 }), glowFx(16756810, 0.9, 1.8));
        }
        b.add(torus(R + 0.04, 2e-3, 4, 64).rotateX(PI / 2 - 0.35), "glow.interact", { p: [0, cy, 0] });
      }
      if (v === "weather") {
        spin.mesh("clouds", new SphereGeometry(R + 4e-3, 32, 22), globeMat("clouds", sea));
        const sw = [];
        for (let i = 0; i <= 40; i++) {
          const t = i / 40;
          const ang = t * 3.4 * PI;
          const rr = 20 * (1 - t) + 2;
          sw.push(latLon(18 + Math.sin(ang) * rr, -28 + Math.cos(ang) * rr / Math.cos(18 * PI / 180), R + 8e-3));
        }
        spin.add(sweep(sw, (t) => 65e-4 * (1 - t * 0.5), { seg: 60, radial: 5 }), glowFx(16730730, 0.9, 2.2));
        spin.add(sphere(9e-3, 10, 6), "glow.bad", { p: latLon(18, -28, R + 5e-3) });
        const sw2 = [];
        for (let i = 0; i <= 30; i++) {
          const t = i / 30;
          const ang = -t * 3 * PI;
          const rr = 10 * (1 - t) + 1;
          sw2.push(latLon(-18 + Math.sin(ang) * rr, 160 + Math.cos(ang) * rr, R + 7e-3));
        }
        spin.add(sweep(sw2, (t) => 35e-4 * (1 - t * 0.5), { seg: 40, radial: 5 }), glowFx(10475775, 0.85, 1.4));
      }
      b.mark("pivot", [0, cy, 0], [0, 0, -tilt]);
      b.mark("top", [0, cy + Rm, 0]);
    }
  }
};
const labD = {
  stethoscope: {
    desc: "Stethoscope lying on a table, 42 cm: chrome-rimmed chest piece (r 2.2 cm, dark diaphragm with a ring, facing up), coloured 4.5 mm tubing with a smooth Y fork, chrome ear tubes with a spring bar and black ear tips",
    category: "lab",
    tags: ["stethoscope", "doctor", "vet", "medical", "clinic", "heart", "exam"],
    slots: { tube: "rubber.accent", metal: "metal.chrome", tips: "rubber.black", diaphragm: "plastic.dark" },
    anchors: ["grip", "tip"],
    tool: { shape: "compact", forward: [0, -1, 0] },
    heroScale: 1.3,
    build(c) {
      const b = c.b;
      const metal = c.m("metal");
      const tube = c.m("tube");
      const tr = 45e-4;
      const y = tr;
      const cp = [0.03, 0, 0.15];
      b.add(lathe([[0, 0], [0.012, 0], [0.016, 4e-3], [0.0215, 6e-3], [0.0225, 8e-3], [0.0225, 0.016], [0.0205, 0.0175], [0, 0.0175]], 24, 40), metal, { p: cp });
      b.add(cyl(0.0195, 12e-4, 28), c.m("diaphragm"), { p: [cp[0], 0.0172, cp[2]] });
      b.add(torus(0.0205, 15e-4, 6, 32).rotateX(PI / 2), metal, { p: [cp[0], 0.0178, cp[2]] });
      b.add(torus(0.011, 8e-4, 4, 24).rotateX(PI / 2), "metal.brushed", { p: [cp[0], 0.0186, cp[2]] });
      b.add(rod([cp[0], 0.011, cp[2] - 0.02], [cp[0], y, cp[2] - 0.045], 35e-4, 35e-4, 10), metal);
      b.add(cyl(tr + 8e-4, 0.012, 12).rotateX(PI / 2), tube, { p: [cp[0], y, cp[2] - 0.051] });
      const yoke = [-0.02, y, -0.075];
      rope(b, {
        pts: [
          [cp[0], y, cp[2] - 0.05],
          [cp[0] + 0.05, y, cp[2] - 0.08],
          [0.12, y, 0.02],
          [0.08, y, -0.03],
          [0, y, -0.04],
          [-0.02, y, -0.058],
          yoke
        ],
        r: tr,
        look: tube,
        ends: false
      });
      b.add(sphere(tr * 1.35, 12, 8).scale(1, 0.9, 1.5), tube, { p: yoke });
      const ear = [];
      for (const sgn of [-1, 1]) {
        const e0 = [-0.02 + sgn * 0.024, y, -0.15];
        b.add(sweep([yoke, [-0.02 + sgn * 3e-3, y, -0.088], [-0.02 + sgn * 0.012, y, -0.11], [-0.02 + sgn * 0.02, y, -0.132], e0], (t) => tr * (1 - 0.15 * t), { seg: 14, radial: 8, caps: true }), tube);
        const e1 = [-0.02 + sgn * 0.045, y, -0.205];
        const e2 = [-0.02 + sgn * 0.03, y, -0.245];
        b.add(sweep([[e0[0], y, e0[2] + 4e-3], [-0.02 + sgn * 0.034, y, -0.175], e1, e2], 24e-4, { seg: 16, radial: 8, caps: true }), metal);
        b.add(sphere(52e-4, 10, 6).scale(1.1, 1, 1.3), c.m("tips"), { p: [e2[0] - sgn * 2e-3, y, e2[2] - 5e-3] });
        ear.push(e0);
      }
      b.add(rod([ear[0][0] - 4e-3, y, -0.162], [ear[1][0] + 4e-3, y, -0.162], 18e-4, 18e-4, 6), metal);
      b.mark("grip", [cp[0], 0.02, cp[2]], gripRot([0, 0, -1], [0, -1, 0]));
      b.mark("tip", [cp[0], 0.018, cp[2]], aim([0, 1, 0], [0, 0, 1]));
    }
  },
  thermometer: {
    desc: 'Digital clinical thermometer, 13 cm, lying flat along X (probe +X): 2 cm wide tapered flat white body, light-grey LCD window with dark digits on top (`display` label: setLabel(obj, "38.5", "display")), coloured power button, steel probe with a coloured collar',
    category: "lab",
    tags: ["thermometer", "fever", "temperature", "medical", "vet", "clinic", "nurse"],
    slots: { body: "plastic.white", button: "rubber.accent", screen: "plastic.grey", collar: "plastic.secondary" },
    anchors: ["grip", "tip", "display"],
    tool: { shape: "stick", forward: [1, 0, 0] },
    heroScale: 1.6,
    params: { text: 'display text (default "37.2")' },
    build(c) {
      const b = c.b;
      const T = 0.012;
      const s = new Shape();
      s.moveTo(-0.056, -98e-4);
      s.lineTo(0.022, -62e-4);
      s.quadraticCurveTo(0.034, -58e-4, 0.034, 0);
      s.quadraticCurveTo(0.034, 58e-4, 0.022, 62e-4);
      s.lineTo(-0.056, 98e-4);
      s.absarc(-0.056, 0, 98e-4, PI / 2, 3 * PI / 2, false);
      b.add(plate(s, T, T, 35e-4, 10), c.m("body"));
      bx(b, 0.032, 14e-4, 0.0145, "plastic.dark", [-0.022, T + 3e-4, 0], 6e-4);
      bx(b, 0.029, 1e-3, 0.0118, c.m("screen"), [-0.022, T + 9e-4, 0], 4e-4);
      labelPlate(b.at({ p: [-0.022, T + 15e-4, 0], r: [-PI / 2, 0, 0] }), { w: 0.026, h: 0.0105, text: c.param("text", "37.2"), bg: "#d4dbd2", fg: "#15201a", plate: false, name: "display" });
      b.mark("display", [-0.022, T + 16e-4, 0], [-PI / 2, 0, 0]);
      b.add(cyl(48e-4, 24e-4, 16), c.m("button"), { p: [-0.05, T - 6e-4, 0] });
      b.add(torus(52e-4, 6e-4, 4, 16).rotateX(PI / 2), "plastic.grey", { p: [-0.05, T, 0] });
      const py = T / 2;
      b.add(rod([0.031, py, 0], [0.04, py, 0], 48e-4, 42e-4, 14), c.m("collar"));
      b.add(rod([0.04, py, 0], [0.068, py, 0], 24e-4, 22e-4, 10), "metal.chrome");
      b.add(sphere(26e-4, 10, 6).scale(1.4, 1, 1), "metal.chrome", { p: [0.068, py, 0] });
      b.mark("grip", [-0.03, py, 0], gripRot([1, 0, 0], [0, 1, 0]));
      b.mark("tip", [0.0716, py, 0], aim([1, 0, 0]));
    }
  },
  otoscope: {
    desc: "Otoscope, 16 cm: knurled chrome battery handle with a coloured rheostat ring, compact black head with a magnifier lens window at the back, light ring and a white speculum cone pointing +Z",
    category: "lab",
    tags: ["otoscope", "ear", "doctor", "vet", "medical", "clinic", "exam"],
    slots: { handle: "metal.brushed", head: "plastic.dark", speculum: "plastic.white", ring: "plastic.primary" },
    anchors: ["grip", "tip"],
    tool: { shape: "nozzle", forward: [0, 0, 1] },
    heroScale: 1.5,
    build(c) {
      const b = c.b;
      const knurl = (g, y0, y1, n, amt) => {
        const p = g.getAttribute("position");
        for (let i = 0; i < p.count; i++) {
          const y = p.getY(i);
          if (y > y0 && y < y1) {
            const a = Math.atan2(p.getZ(i), p.getX(i));
            const f = 1 + amt * Math.cos(a * n);
            p.setXYZ(i, p.getX(i) * f, y, p.getZ(i) * f);
          }
        }
        g.computeVertexNormals();
        return g;
      };
      const h = lathe([[0, 0], [0.0125, 0], [0.0138, 4e-3], [0.0138, 0.088], [0, 0.088]], 32, 40);
      b.add(knurl(h, 0.014, 0.078, 16, 0.035), c.m("handle"));
      b.add(cyl(0.0142, 6e-3, 24), "metal.chrome", { p: [0, 6e-3, 0] });
      b.add(cyl(0.0142, 4e-3, 24), "metal.chrome", { p: [0, 0.08, 0] });
      const ring = lathe([[0.0125, 0], [0.0158, 1e-3], [0.0158, 0.011], [0.0125, 0.012]], 32, 40);
      b.add(knurl(ring, 2e-3, 0.01, 20, 0.05), c.m("ring"), { p: [0, 0.088, 0] });
      b.add(rbox(2e-3, 7e-3, 16e-4, 6e-4), "paint.white", { p: [0, 0.094, 0.0162] });
      b.add(cyl(0.011, 0.012, 20), "metal.chrome", { p: [0, 0.1, 0] });
      const hy = 0.128;
      b.add(rbox(0.026, 0.032, 0.034, 0.01), c.m("head"), { p: [0, hy, 0] });
      b.add(faceZ(cyl(95e-4, 4e-3, 18)), "metal.chrome", { p: [0, hy + 3e-3, -0.019] });
      b.add(faceZ(cyl(78e-4, 16e-4, 18)), "glass.tinted", { p: [0, hy + 3e-3, -0.0205] });
      b.add(faceZ(cyl(95e-4, 6e-3, 18)), "metal.chrome", { p: [0, hy - 4e-3, 0.017] });
      b.add(torus(74e-4, 12e-4, 5, 18), "glow.warm", { p: [0, hy - 4e-3, 0.023] });
      b.add(faceZ(lathe([[82e-4, 0], [78e-4, 0.011], [32e-4, 0.036], [25e-4, 0.037], [21e-4, 0.0365]], 18, 40)), c.m("speculum"), { p: [0, hy - 4e-3, 0.0225] });
      b.mark("grip", [0, 0.045, 0], gripRot([0, 1, 0], [0, 0, 1]));
      b.mark("tip", [0, hy - 4e-3, 0.059], aim([0, 0, 1]));
    }
  },
  medicineBottle: {
    desc: "Medicine for 4 treatments: amber pill vial with a child-proof cap (+ two capsules), syrup bottle with a dosing cup, eye / ear drops bottle, or an ointment tube; label (setLabel)",
    category: "lab",
    tags: ["medicine", "pills", "bottle", "syrup", "drops", "ointment", "pharmacy", "vet", "clinic", "treatment"],
    variants: ["pills", "syrup", "drops", "ointment"],
    slots: { cap: "plastic.white", band: "paint.primary", pill: "paint.accent" },
    anchors: ["label", "grip"],
    tool: { shape: "compact", forward: [0, 1, 0] },
    params: { text: "label text (default per treatment)" },
    gallery: { syrup: { variant: "syrup" }, drops: { variant: "drops" }, ointment: { variant: "ointment" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      if (v === "ointment") {
        const L = 0.12;
        b.add(
          sweep([[0, 0.012, 0.03], [0, 0.012, -0.02], [0, 45e-4, -L + 0.04]], (t) => [0.014 + 4e-3 * t, 0.012 - 0.0102 * t * t], { seg: 14, radial: 18, caps: true, up: [0, 1, 0] }),
          "paint.white"
        );
        b.add(rbox(0.04, 5e-3, 0.012, 18e-4), "metal.brushed", { p: [0, 45e-4, -L + 0.035] });
        b.add(faceZ(cyl(0.012, 6e-3, 16)), c.m("band"), { p: [0, 0.012, 0.03] });
        b.add(faceZ(screwCap(85e-4, 0.018)), c.m("cap"), { p: [0, 0.012, 0.036] });
        bx(b, 0.024, 12e-4, 0.032, c.m("band"), [0, 0.0242, 4e-3], 5e-4);
        labelPlate(b.at({ p: [0, 0.0251, 4e-3], r: [-PI / 2, 0, PI / 2] }), { w: 0.029, h: 0.018, text: c.param("text", "OINTMENT"), plate: false });
        b.mark("grip", [0, 0.012, -0.02], gripRot([0, 0, 1], [0, 1, 0]));
        return;
      }
      const S = { pills: [0.075, 0.019], syrup: [0.115, 0.03], drops: [0.06, 0.016] };
      const [h, r] = S[v] ?? S.pills;
      const glass = v === "drops" ? "plastic.white" : "glass.amber";
      const info = vessel(b, { profile: v === "pills" ? "pot" : "bottle", h, r, wall: 16e-4, lip: "flat", look: glass, solid: v === "drops" });
      if (v === "pills") {
        const rnd = c.rnd;
        for (let i = 0; i < 7; i++) {
          const a = rnd() * TAU;
          b.add(sweep([[-6e-3, 0, 0], [6e-3, 0, 0]], 35e-4, { seg: 2, radial: 8, caps: "round" }), i % 2 ? c.m("pill") : "paint.white", { p: [Math.cos(a) * r * 0.45, 6e-3 + i * 45e-4, Math.sin(a) * r * 0.45], r: [0, a, rnd() * 0.5] });
        }
        for (let i = 0; i < 2; i++) {
          const pp = b.at({ p: [0.032 + i * 0.012, 35e-4, 0.02 - i * 0.012], r: [0, 0.6 + i, 0] });
          pp.add(sweep([[-6e-3, 0, 0], [0, 0, 0]], 35e-4, { seg: 2, radial: 8, caps: ["round", false] }), c.m("pill"));
          pp.add(sweep([[0, 0, 0], [6e-3, 0, 0]], 35e-4, { seg: 2, radial: 8, caps: [false, "round"] }), "paint.white");
        }
        b.add(screwCap(r * 1.12, 0.02), c.m("cap"), { p: [0, h - 8e-3, 0] });
        b.add(torus(r * 1.12, 15e-4, 5, 24).rotateX(PI / 2), c.m("cap"), { p: [0, h - 6e-3, 0] });
      } else if (v === "syrup") {
        const rn = info.outerR(h);
        b.add(screwCap(rn * 1.3, 0.016), c.m("cap"), { p: [0, h - 0.01, 0] });
        b.add(lathe([[0, 0.019], [rn * 1.45, 0.019], [rn * 1.7, 0], [rn * 1.8, 0], [rn * 1.55, 0.022], [0, 0.022]], 24, 40), "glass.tinted", { p: [0, h + 6e-3 - 0.019, 0] });
      } else {
        b.add(lathe([[0, 0], [0.012, 0], [0.012, 0.012], [8e-3, 0.016], [3e-3, 0.028], [0, 0.029]], 18, 40), c.m("band"), { p: [0, h - 6e-3, 0] });
      }
      bottleLabel(b, info, h * 0.14, h * (v === "pills" ? 0.72 : 0.52), { text: c.param("text", v === "pills" ? "AMOXICILLIN\n2x DAILY" : v === "syrup" ? "COUGH SYRUP" : "EYE DROPS"), band: c.m("band") });
      b.mark("grip", [0, h * 0.45, 0], gripRot([0, 1, 0], [0, 0, 1]));
    }
  },
  syringe: {
    desc: "Syringe, 16 cm, lying on its side along X (needle +X): clear graduated barrel, finger flange, plunger part with a rubber stopper, coloured hub, 1.5 mm steel needle; dose state draws the plunger back (0 = fully depressed, empty barrel)",
    category: "lab",
    tags: ["syringe", "injection", "needle", "vaccine", "medical", "vet", "clinic", "nurse"],
    slots: { barrel: "glass.clear", plunger: "plastic.white", hub: "plastic.primary", dose: "food.cherry" },
    anchors: ["grip", "tip"],
    tool: { shape: "stick", forward: [1, 0, 0] },
    heroScale: 1.6,
    states: {
      dose: {
        desc: "liquid drawn up 0..1 (plunger pulled down)",
        default: 0.6,
        range: [0, 1],
        apply: (obj, v) => {
          var _a;
          const n = clamp(Number(v));
          const pl = obj.getObjectByName("plunger");
          const lq = obj.getObjectByName("liquid");
          const travel = 0.055;
          if (pl) {
            (_a = pl.userData).p0 ?? (_a.p0 = pl.position.clone());
            pl.position.copy(pl.userData.p0);
            pl.translateY(-travel * n);
          }
          if (lq) {
            lq.visible = n > 0.01;
            lq.scale.y = Math.max(1e-3, n);
          }
        }
      }
    },
    gallery: { empty: { state: { dose: 0 } } },
    build(c) {
      const b = c.b.at({ p: [-0.08, 95e-4, 0], r: basis([0, 0, 1], [1, 0, 0], [0, 1, 0]) });
      const R = 75e-4;
      const y0 = 0.045;
      const H = 0.07;
      const info = vessel(b.at({ p: [0, y0, 0] }), { profile: "beaker", h: H, r: R, wall: 9e-4, look: c.m("barrel"), anchors: false });
      b.add(lathe([[R, y0 + H], [R * 0.95, y0 + H + 4e-3], [2e-3, y0 + H + 8e-3], [16e-4, y0 + H + 8e-3]], 18, 40), c.m("barrel"));
      gradTicks(b, info, 0.01, H - 6e-3, 10, "ink", 5, [0, y0, 0]);
      bx(b, 0.034, 3e-3, 0.014, c.m("plunger"), [0, y0 + 15e-4, 0], 13e-4);
      const lq = b.mesh("liquid", cyl(R - 12e-4, 1, 16).translate(0, -1, 0).scale(1, 0.055, 1), c.m("dose"), { p: [0, y0 + H, 0] });
      lq.castShadow = false;
      const pl = b.part("plunger", { p: [0, y0 + H - 35e-4, 0] });
      pl.add(cyl(R - 1e-3, 7e-3, 16), "rubber.black", { p: [0, -35e-4, 0] });
      pl.add(rbox(42e-4, 0.07, 42e-4, 12e-4), c.m("plunger"), { p: [0, -0.04, 0] });
      pl.add(rbox(11e-4, 0.07, 9e-3, 5e-4), c.m("plunger"), { p: [0, -0.04, 0] });
      pl.add(rbox(9e-3, 0.07, 11e-4, 5e-4), c.m("plunger"), { p: [0, -0.04, 0] });
      pl.add(cyl(9e-3, 2e-3, 18), c.m("plunger"), { p: [0, -0.077, 0] });
      b.add(lathe([[35e-4, 0], [35e-4, 8e-3], [22e-4, 0.012], [1e-3, 0.012]], 12, 40), c.m("hub"), { p: [0, y0 + H + 6e-3, 0] });
      b.add(rod([0, y0 + H + 0.016, 0], [0, y0 + H + 0.047, 0], 15e-4, 13e-4, 10), "metal.chrome");
      b.add(lathe([[13e-4, 0], [4e-4, 3e-3], [0, 32e-4]], 10, 40), "metal.chrome", { p: [0, y0 + H + 0.047, 0] });
      for (const yy of [y0 + 4e-3, y0 + H - 1e-3]) b.add(torus(R, 7e-4, 5, 20).rotateX(PI / 2), "glass.tinted", { p: [0, yy, 0] });
      b.mark("grip", [0, y0 + 0.01, 0], gripRot([0, 1, 0], [0, 0, 1]));
      b.mark("tip", [0, y0 + H + 0.05, 0], aim([0, 1, 0], [0, 0, 1]));
    }
  },
  bandageRoll: {
    desc: "Elastic crepe bandage roll, 7 cm wide x 6 cm across, lying on its side with a wavy tail unrolled along +Z held by two metal butterfly clips; beige crepe weave stripes, card core",
    category: "lab",
    tags: ["bandage", "gauze", "first aid", "medical", "vet", "clinic", "wound"],
    slots: { gauze: "fabric.light", clip: "metal.brushed" },
    anchors: ["grip", "top"],
    tool: { shape: "compact", forward: [0, 1, 0] },
    heroScale: 1.4,
    build(c) {
      const b = c.b;
      const R = 0.03;
      const W = 0.07;
      const ri = 0.011;
      const gauze = c.overridden("gauze") ? c.m("gauze") : colorMat(15128250, "cloth");
      const weave = (along, around) => {
        const f = (along / 65e-4 % 1 + 1) % 1;
        return (f < 0.3 ? 0.8 : 0.97) * (0.95 + 0.05 * Math.sin(around));
      };
      const prof = [[ri, -W / 2]];
      for (let i = 0; i <= 26; i++) {
        const y = -W / 2 + 15e-4 + i / 26 * (W - 3e-3);
        prof.push([R - (i === 0 || i === 26 ? 12e-4 : 0), y]);
      }
      prof.push([ri, W / 2]);
      const g = lathe(prof, 32, 40);
      tint(g, (x, y, z) => {
        const rr = Math.hypot(x, z);
        if (rr < R - 2e-3) return 0.86 + 0.08 * Math.sin(rr * 2600);
        return weave(y, Math.atan2(z, x) * 60);
      });
      b.add(alongX(g), gauze, { p: [0, R, 0] });
      b.add(alongX(lathe([[ri - 2e-3, -W / 2 - 5e-4], [ri, -W / 2 - 5e-4], [ri, W / 2 + 5e-4], [ri - 2e-3, W / 2 + 5e-4], [ri - 2e-3, -W / 2 - 5e-4]], 20, 40)), "cardboard", { p: [0, R, 0] });
      const L = 0.13;
      const Ro = R + 7e-4;
      const path = [];
      for (let i = 0; i <= 6; i++) {
        const a = lerp(-0.25, -PI / 2 + 0.22, i / 6);
        path.push([Math.cos(a) * Ro, R + Math.sin(a) * Ro]);
      }
      const z0 = path[path.length - 1][0] + 6e-3;
      const ty = (z) => 12e-4 + 16e-4 * (1 - Math.cos((z - z0) / L * TAU * 1.5)) * clamp((z - z0) / 0.02);
      for (let i = 0; i <= 14; i++) {
        const z = z0 + i / 14 * L;
        path.push([z, ty(z)]);
      }
      const tail = surface(10, path.length - 1, (u, v) => {
        const [z, y] = path[Math.round(v * (path.length - 1))];
        const x = (u - 0.5) * (W - 3e-3);
        return [x, y + 4e-4 * Math.sin(u * 9) * clamp((z - z0) / 0.01 + 1), z];
      }, { flip: true });
      tint(tail, (x, _y, z) => weave(x, z * 900));
      b.add(tail, doubleSided(gauze));
      const cz = z0 + L - 0.022;
      for (const sx of [-1, 1]) {
        const clip = b.at({ p: [sx * 0.016, 0, cz] });
        for (const sgn of [-1, 1]) {
          const zc = cz + sgn * 0.011;
          const slope = (ty(zc + 4e-3) - ty(zc - 4e-3)) / 8e-3;
          clip.add(cbox(0.018, 16e-4, 0.012, 6e-4), c.m("clip"), { p: [0, ty(zc) + 12e-4, sgn * 0.011], r: [-Math.atan(slope), 0, 0] });
        }
        clip.add(cbox(9e-3, 2e-3, 0.012, 6e-4), c.m("clip"), { p: [0, ty(cz) + 14e-4, 0] });
        for (const sgn of [-1, 1]) for (const tx of [-6e-3, 0, 6e-3]) clip.add(cbox(2e-3, 26e-4, 2e-3, 0), c.m("clip"), { p: [tx, ty(cz + sgn * 0.0165) + 2e-4, sgn * 0.0165] });
      }
      b.mark("grip", [0, R, 0], gripRot([1, 0, 0], [0, 0, 1]));
      b.mark("top", [0, R * 2, 0]);
    }
  },
  examTable: {
    desc: "Exam table: medical (1.9 m padded vinyl couch with raised headrest, paper roll, cabinet base with drawers and a step) or vet (1.2 m stainless top with a rubber mat on a hydraulic pedestal, foot pedal)",
    category: "lab",
    tags: ["exam table", "clinic", "doctor", "vet", "medical", "hospital", "couch", "bed"],
    variants: ["medical", "vet"],
    slots: { pad: "fabric.secondary", body: "paint.white", fronts: "paint.primary", metal: "metal.brushed", mat: "rubber.grip" },
    anchors: ["top"],
    budget: "large",
    gallery: { vet: { variant: "vet" } },
    build(c) {
      const b = c.b;
      const metal = c.m("metal");
      if (c.variant === "vet") {
        bx(b, 0.75, 0.04, 0.55, "plastic.grey", [0, 0.02, 0], 0.012);
        b.add(cyl(0.11, 0.06, 24, 0.09), "metal.dark", { p: [0, 0.04, 0] });
        b.add(cyl(0.075, 0.5, 24), metal, { p: [0, 0.1, 0] });
        b.add(cyl(0.065, 0.25, 24), "metal.chrome", { p: [0, 0.55, 0] });
        bx(b, 0.5, 0.05, 0.35, "metal.dark", [0, 0.815, 0], 0.01);
        const T = 0.04;
        const top2 = 0.88;
        bx(b, 1.2, T, 0.62, metal, [0, top2 - T / 2, 0], 0.01);
        const rimS = rrectShape(1.21, 0.63, 0.06);
        rimS.holes.push(rrectHole(1.15, 0.57, 0.035));
        b.add(plate(rimS, 0.02, top2 + 0.016, 4e-3, 8), metal);
        const mat = c.overridden("mat") ? c.m("mat") : colorMat(2916256, "rubber");
        bx(b, 1.04, 0.01, 0.5, mat, [0, top2 + 5e-3, 0], 4e-3);
        for (let i = 0; i < 9; i++) b.add(cbox(0.94, 2e-3, 0.01), colorMat(2055800, "rubber"), { p: [0, top2 + 0.0105, -0.2 + i * 0.05] });
        b.add(cyl(0.02, 3e-3, 16), "metal.dark", { p: [0.53, top2 - 0, 0.2] });
        b.add(rod([0.58, top2 - 0.02, -0.2], [0.632, top2 - 0.02, -0.2], 8e-3, 8e-3, 8), "metal.chrome");
        b.add(rod([0.632, top2 - 0.02, -0.208], [0.632, top2 - 0.02, 0.208], 8e-3, 8e-3, 8), "metal.chrome");
        b.add(rod([0.58, top2 - 0.02, 0.2], [0.632, top2 - 0.02, 0.2], 8e-3, 8e-3, 8), "metal.chrome");
        bx(b, 0.14, 0.024, 0.05, "metal.dark", [0, 0.051, 0.25], 6e-3);
        b.add(alongX(cyl(0.011, 0.15, 10)), "metal.chrome", { p: [-0.075, 0.058, 0.272] });
        bx(b, 0.12, 0.03, 0.17, c.m("fronts"), [0, 0.06, 0.355], 8e-3, [-0.17, 0, 0]);
        bx(b, 0.1, 6e-3, 0.12, "rubber.black", [0, 0.077, 0.362], 3e-3, [-0.17, 0, 0]);
        rope(b, { pts: [[0.06, 0.07, 0.07], [0.07, 0.05, 0.16], [0.05, 0.05, 0.22], [0.04, 0.055, 0.25]], r: 7e-3, look: "rubber.black", ends: false });
        b.mark("top", [0, top2 + 8e-3, 0]);
        return;
      }
      const body = c.m("body");
      bx(b, 1.2, 0.06, 0.56, "plastic.dark", [0.1, 0.03, 0], 8e-3);
      bx(b, 1.25, 0.46, 0.6, body, [0.1, 0.29, 0], 0.012);
      const pullBar = (a, z) => {
        b.add(rod(a, z, 6e-3, 6e-3, 8), metal);
        for (const q of [a, z]) b.add(rod([q[0], q[1], 0.314], [q[0], q[1], q[2]], 45e-4, 45e-4, 6), metal);
      };
      for (let i = 0; i < 2; i++) {
        bx(b, 0.36, 0.17, 0.022, c.m("fronts"), [0.48, 0.42 - i * 0.19, 0.309], 6e-3);
        pullBar([0.42, 0.46 - i * 0.19, 0.335], [0.54, 0.46 - i * 0.19, 0.335]);
      }
      bx(b, 0.5, 0.36, 0.022, c.m("fronts"), [-0.2, 0.33, 0.309], 6e-3);
      for (const x of [-0.22, 0.42]) {
        bx(b, 0.56, 0.34, 0.016, c.m("fronts"), [x, 0.3, -0.306], 6e-3);
        b.add(rbox(0.5, 0.28, 4e-3, 2e-3), body, { p: [x, 0.3, -0.315] });
        b.add(rod([x - 0.06, 0.42, -0.322], [x + 0.06, 0.42, -0.322], 5e-3, 5e-3, 8), metal);
      }
      for (const sx of [-1, 1]) {
        const ex = 0.1 + sx * 0.628;
        bx(b, 0.012, 0.36, 0.5, "plastic.grey", [ex, 0.3, 0], 5e-3);
        b.add(rbox(6e-3, 0.3, 0.44, 2e-3), body, { p: [ex + sx * 5e-3, 0.3, 0] });
      }
      pullBar([-0.03, 0.41, 0.335], [-0.03, 0.27, 0.335]);
      bx(b, 0.52, 0.05, 0.02, "plastic.dark", [-0.2, 0.12, 0.297], 4e-3);
      for (const sx of [-1, 1]) {
        bx(b, 0.03, 0.022, 0.2, "metal.chrome", [-0.2 + sx * 0.2, 0.12, 0.38], 4e-3);
        bx(b, 0.022, 0.016, 0.12, metal, [-0.2 + sx * 0.2, 0.12, 0.43], 3e-3);
      }
      bx(b, 0.5, 0.025, 0.22, metal, [-0.2, 0.143, 0.44], 8e-3);
      bx(b, 0.46, 6e-3, 0.18, "rubber.black", [-0.2, 0.158, 0.44], 3e-3);
      bx(b, 0.5, 0.05, 0.02, metal, [-0.2, 0.125, 0.545], 6e-3);
      const pad = c.m("pad");
      const top = 0.6;
      bx(b, 1.3, 0.035, 0.7, metal, [0.27, top - 0.075, 0], 8e-3);
      bx(b, 1.3, 0.08, 0.7, pad, [0.27, top - 0.04, 0], 0.025);
      const ha = 0.38;
      const hp = b.at({ p: [-0.38, top - 0.075, 0], r: [0, 0, -ha] });
      bx(hp, 0.56, 0.035, 0.7, metal, [-0.28, 0, 0], 8e-3);
      bx(hp, 0.56, 0.08, 0.7, pad, [-0.28, 0.035, 0], 0.025);
      b.add(rod([-0.55, top - 0.09, 0.25], [-0.38, top - 0.09, 0.25], 8e-3, 8e-3, 8), "metal.chrome");
      b.add(rod([-0.55, top - 0.09, -0.25], [-0.38, top - 0.09, -0.25], 8e-3, 8e-3, 8), "metal.chrome");
      bx(b, 1.3, 2e-3, 0.52, "paper.white", [0.27, top + 5e-4, 0], 9e-4);
      bx(hp, 0.56, 2e-3, 0.52, "paper.white", [-0.28, 0.0755, 0], 9e-4);
      const rollAt = hp.point([-0.6, 0.012, 0]);
      const brkAt = hp.point([-0.5, -4e-3, 0]);
      b.add(faceZ(cyl(0.045, 0.56, 24)), "paper.white", { p: [rollAt[0], rollAt[1], -0.28] });
      b.add(faceZ(cyl(0.012, 0.66, 10)), "metal.chrome", { p: [rollAt[0], rollAt[1], -0.33] });
      for (const sz of [-1, 1]) {
        b.add(rod([rollAt[0], rollAt[1], sz * 0.325], [brkAt[0], brkAt[1], sz * 0.325], 9e-3, 9e-3, 8), "metal.chrome");
        b.add(faceZ(cyl(0.018, 0.012, 12)), "metal.chrome", { p: [rollAt[0], rollAt[1], sz * 0.325 - 6e-3] });
      }
      b.mark("top", [0.3, top + 2e-3, 0]);
    }
  }
};
const CLAY_FORMS = {
  vase: [[0.055, 0], [0.07, 0.03], [0.09, 0.09], [0.085, 0.14], [0.05, 0.19], [0.042, 0.215], [0.05, 0.24]],
  bowl: [[0.05, 0], [0.07, 0.015], [0.1, 0.045], [0.12, 0.08], [0.128, 0.1]],
  cup: [[0.034, 0], [0.04, 6e-3], [0.047, 0.03], [0.05, 0.065], [0.047, 0.095], [0.049, 0.108], [0.051, 0.112]]
};
const CLAY_LUMP = [[0.08, 0], [0.085, 0.02], [0.078, 0.05], [0.06, 0.075], [0.03, 0.09], [5e-3, 0.095]];
function resample(pts, n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1) * (pts.length - 1);
    const k = Math.min(pts.length - 2, Math.floor(t));
    const f = t - k;
    out.push([lerp(pts[k][0], pts[k + 1][0], f), lerp(pts[k][1], pts[k + 1][1], f)]);
  }
  return out;
}
function clayOuter(d) {
  const n = 18;
  const a = resample(d.lump, n);
  const t = resample(d.target, n);
  const p = clamp(d.pull);
  return a.map(([r, y], i) => [lerp(r, t[i][0], p), lerp(y, t[i][1], p)]);
}
function clayGeo(d) {
  const outer = clayOuter(d);
  const p = clamp(d.pull);
  const top = outer[outer.length - 1][1];
  const floorY = Math.min(top - 2e-3, lerp(top, 0.014, p));
  const wall = d.wall;
  const pts = [[0, 0]];
  for (const [r, y] of outer) pts.push([r, y]);
  const rimR = outer[outer.length - 1][0];
  pts.push([Math.max(1e-3, rimR - wall * 0.5 * p), top + wall * 0.35 * p]);
  for (let i = outer.length - 1; i >= 1; i--) {
    const [r, y] = outer[i];
    const yy = lerp(top, y, p);
    if (yy < floorY) break;
    pts.push([Math.max(5e-4, (r - wall) * Math.pow(p, 0.3)), yy]);
  }
  pts.push([0, floorY]);
  const prof = pts.filter((q, i) => i === 0 || Math.hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1]) > 2e-4);
  const g = lathe(prof, 32, 60);
  const rnd = d.seed;
  const pa = g.getAttribute("position");
  for (let i = 0; i < pa.count; i++) {
    const x = pa.getX(i);
    const y = pa.getY(i);
    const z = pa.getZ(i);
    const rr = Math.hypot(x, z);
    if (rr < 1e-5 || y < 5e-4) continue;
    const lumpy = (1 - p) * (0.16 * (noise3(x * 22, y * 22, z * 22, rnd) - 0.5) + 0.05 * Math.sin(Math.atan2(z, x) * 3 + rnd));
    const f = 1 + lumpy;
    pa.setXYZ(i, x * f, y * (1 + (1 - p) * 0.1 * (noise3(x * 30, 3, z * 30, rnd) - 0.5)), z * f);
  }
  g.computeVertexNormals();
  tint(g, (x, y, z) => {
    const a = Math.atan2(z, x);
    const rings = 0.95 + 0.05 * Math.sin(y * 260 + Math.sin(a * 3 + rnd) * 0.6) * p;
    const lump = 1 - (1 - p) * 0.08 * noise3(x * 40, y * 40, z * 40, rnd);
    return (y < 3e-3 ? 0.9 : 1) * rings * lump;
  });
  return g;
}
function clayR(outer, y) {
  for (let i = 1; i < outer.length; i++) if (y <= outer[i][1]) return lerp(outer[i - 1][0], outer[i][0], (y - outer[i - 1][1]) / Math.max(1e-6, outer[i][1] - outer[i - 1][1]));
  return outer[outer.length - 1][0];
}
function wallRibbon(outer, path, w, lift) {
  return surface(2, path.length - 1, (u, v) => {
    const k = Math.round(v * (path.length - 1));
    const [y, a] = path[k];
    const r0 = clayR(outer, y);
    const da = (u - 0.5) * 2 * w(v) / Math.max(5e-3, r0);
    const r = r0 + lift(u);
    return [Math.sin(a + da) * r, y, Math.cos(a + da) * r];
  }, { flip: true });
}
function crackGeo(d, k) {
  const outer = clayOuter(d);
  const top = outer[outer.length - 1][1];
  const a0 = 0.35 + k * 2.4;
  const len = top * (0.6 - k * 0.15);
  const main = [];
  for (let i = 0; i <= 9; i++) main.push([top - 1e-3 - i / 9 * len, a0 + (i % 2 ? 0.06 : -0.04) * (i > 0 ? 1 : 0)]);
  const lift = () => 5e-4;
  const geos = [wallRibbon(outer, main, (t) => 21e-4 * (1 - t * 0.8), lift)];
  for (const [f, dir, l] of [[0.3, 1, 0.3], [0.55, -1, 0.25]]) {
    const y0 = top - len * f;
    const ab = a0 + (Math.round(f * 9) % 2 ? 0.06 : -0.04);
    const br = [];
    for (let i = 0; i <= 5; i++) br.push([y0 - i / 5 * len * l, ab + dir * (i / 5) * 0.32 + (i % 2 ? 0.025 : 0)]);
    geos.push(wallRibbon(outer, br, (t) => 14e-4 * (1 - t * 0.85), () => 55e-5));
  }
  return tint(merge(geos, false), () => 1);
}
function glazeGeo(d) {
  const outer = clayOuter(d);
  const top = outer[outer.length - 1][1];
  const geos = [];
  const yb = Math.min(top * 0.1, 0.012);
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * TAU + Math.sin(i * 3.1 + d.seed) * 0.3;
    const y0 = top * 0.55;
    const y1 = Math.max(yb + 8e-3, top * (0.14 + 0.12 * (i * 37 % 5) / 5));
    const path = [];
    for (let j = 0; j <= 6; j++) path.push([lerp(y0, y1, j / 6), a]);
    const w = (t) => t < 0.999 ? 22e-4 + 22e-4 * t * t : 12e-4;
    geos.push(wallRibbon(outer, path, w, (u) => 3e-4 + 14e-4 * Math.sin(u * PI)));
  }
  geos.push(torus(clayR(outer, yb) + 4e-4, 22e-4, 4, 40).rotateX(PI / 2).translate(0, yb, 0));
  return tint(merge(geos, false), () => 1);
}
function clayRebuild(obj) {
  const m = obj.getObjectByName("clay");
  const d = m?.userData.clay;
  if (!m || !d) return;
  m.geometry.dispose();
  m.geometry = clayGeo(d);
  for (let k = 0; k < 2; k++) {
    const cr = obj.getObjectByName(`cracks${k}`);
    if (!cr) continue;
    cr.geometry.dispose();
    cr.geometry = crackGeo(d, k);
    cr.visible = d.cracked && d.pull > 0.5;
  }
  const gz = obj.getObjectByName("glazeFx");
  if (gz) {
    gz.geometry.dispose();
    gz.geometry = glazeGeo(d);
    gz.visible = !!d.glazed && d.pull > 0.8;
  }
}
const FIRED = {
  wet: colorMat(10123876, "gloss"),
  leather: colorMat(11569772, "matte"),
  bisque: colorMat(16440518, "flat")
};
const labE = {
  pottersWheel: {
    desc: "Electric potter's wheel, 0.6 m: steel legs, painted body, splash pan with a rolled lip, clay smears and a slurry ring, aluminium wheel head (wheelHead part, spins rotation.y) with a centred clay lump (params.clay) on the mount (mount0), foot pedal with cable; pedal state shows motion-blur rings and a bright speed lamp",
    category: "lab",
    tags: ["pottery", "wheel", "clay", "ceramics", "studio", "craft", "turntable", "throwing"],
    slots: { body: "paint.secondary", pan: "plastic.grey", head: "metal.brushed", pedal: "plastic.dark" },
    anchors: ["wheelHead", "mount0", "top"],
    budget: "medium",
    params: { clay: "show a centred clay lump on the wheel head (default true)" },
    states: {
      spin: { desc: "wheel head angle (radians); animate rotation.y yourself for spinning", default: 0, range: [0, TAU], apply: (obj, v) => {
        const h = obj.getObjectByName("wheelHead");
        if (h) h.rotation.y = Number(v);
      } },
      pedal: {
        desc: "foot pedal pressed 0..1 (speed lamp lights)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const p = obj.getObjectByName("pedal");
          if (p) p.rotation.x = 0.18 * Number(v);
          partLook(obj, "speedLamp", Number(v) > 0.05 ? glowFx(7208842, 1, 3) : "plastic.dark");
          vis(obj, "spinBlur", Number(v) > 0.05);
        }
      }
    },
    gallery: { running: { state: { pedal: 1 } } },
    build(c) {
      const b = c.b;
      const body = c.m("body");
      for (const sx of [-1, 1])
        for (const sz of [-1, 1]) {
          b.add(rod([sx * 0.19, 0.02, sz * 0.22], [sx * 0.17, 0.14, sz * 0.2], 0.014, 0.014, 10), "metal.dark");
          b.add(cyl(0.022, 0.02, 12), "rubber.black", { p: [sx * 0.19, 0, sz * 0.22] });
        }
      bx(b, 0.46, 0.22, 0.54, body, [0, 0.25, 0], 0.03);
      bx(b, 0.47, 0.02, 0.55, "metal.dark", [0, 0.145, 0], 8e-3);
      bx(b, 0.12, 0.05, 0.012, "plastic.dark", [0.12, 0.27, 0.272], 4e-3);
      b.add(faceZ(cyl(0.012, 0.012, 12)), "paint.accent", { p: [0.1, 0.27, 0.276] });
      b.add(faceZ(cyl(0.012, 4e-3, 14)), "metal.chrome", { p: [0.145, 0.27, 0.276] });
      const sl = b.part("speedLamp", { p: [0.145, 0.27, 0.28] });
      sl.add(sphere(9e-3, 12, 8).scale(1, 1, 0.55), "plastic.dark");
      bx(b, 0.12, 0.03, 4e-3, "metal.brass", [-0.1, 0.27, 0.272], 15e-4);
      const pan = b.at({ p: [0, 0.36, 0] });
      vessel(pan, { profile: [[0.82, 0], [0.86, 0.03], [0.97, 0.75, 1], [1, 0.8], [1, 1]], h: 0.1, r: 0.25, wall: 6e-3, lip: "roll", look: c.m("pan"), anchors: false });
      pan.add(torus(0.251, 9e-3, 6, 44).rotateX(PI / 2), c.m("pan"), { p: [0, 0.1, 0] });
      const slurry = colorMat(9334360, "gloss");
      pan.add(torus(0.19, 0.022, 5, 36).rotateX(PI / 2).scale(1, 0.22, 1), slurry, { p: [0, 0.012, 0] });
      const rnd = c.rnd;
      for (let i = 0; i < 7; i++) {
        const a = i / 7 * TAU + rnd() * 0.4;
        const yy = 0.045 + rnd() * 0.03;
        pan.add(ellipsoid(0.03 + rnd() * 0.02, 0.012 + rnd() * 0.01, 4e-3, 6, 4), slurry, { p: [Math.sin(a) * 0.229, yy, Math.cos(a) * 0.229], r: [0, a, (rnd() - 0.5) * 0.6] });
      }
      b.add(cyl(0.03, 0.09, 16), "metal.dark", { p: [0, 0.37, 0] });
      const head = b.part("wheelHead", { p: [0, 0.458, 0] });
      head.add(lathe([[0, 0], [0.145, 0], [0.152, 6e-3], [0.152, 0.018], [0.148, 0.022], [0, 0.022]], 48, 40), c.m("head"));
      for (const r of [0.04, 0.08, 0.12]) head.add(torus(r, 9e-4, 3, 36).rotateX(PI / 2), "metal.dark", { p: [0, 0.0222, 0] });
      for (const a of [0, PI]) head.add(cyl(7e-3, 12e-4, 10), "metal.dark", { p: [Math.cos(a) * 0.1, 0.022, Math.sin(a) * 0.1] });
      if (c.param("clay", true)) {
        head.add(lathe(CLAY_LUMP.map(([r, y]) => [r * 0.85, y * 0.95]).concat([[0, 0.09]]), 20, 60), FIRED.wet, { p: [0, 0.022, 0] });
      }
      const blur = b.part("spinBlur", { p: [0, 0.481, 0] });
      for (const [r, w] of [[0.095, 0.014], [0.124, 0.011], [0.143, 6e-3]]) blur.add(torus(r, w, 3, 30).rotateX(PI / 2).scale(1, 0.15, 1), glowFx(7105652, 0.55, 0.05));
      for (const yy of [0.02, 0.045]) blur.add(torus(0.07 - yy * 0.4, 8e-3, 4, 24).rotateX(PI / 2).scale(1, 1.4, 1), glowFx(14205096, 0.5, 0.2), { p: [0, yy, 0] });
      b.mark("mount0", [0, 0.48, 0]);
      b.mark("top", [0, 0.48, 0]);
      const pdl = b.at({ p: [0.32, 0, 0.32] });
      bx(pdl, 0.14, 0.03, 0.22, c.m("pedal"), [0, 0.015, 0], 0.01);
      const pedal = pdl.part("pedal", { p: [0, 0.03, -0.09] });
      bx(pedal, 0.12, 0.022, 0.2, "rubber.grip", [0, 0.018, 0.09], 8e-3, [-0.12, 0, 0]);
      rope(b, { pts: [[0.32, 0.015, 0.21], [0.3, 8e-3, 0.16], [0.25, 8e-3, 0.12], [0.2, 0.06, 0.18], [0.2, 0.2, 0.26]], r: 4e-3, look: "rubber.black", ends: false });
    }
  },
  clayPot: {
    desc: "Thrown clay on a bat: lump -> pot via the pull state (lerps control points; params.profile overrides the target [r, y][]); forms vase (25 cm), bowl (11 cm) and cup (12 cm); wet (dark, shiny) / leather / bisque (pale salmon, matte) / glazed (glossy glaze slot with drips and a glaze roll above the foot) state; cracked state (branched dark cracks)",
    category: "lab",
    tags: ["clay", "pottery", "pot", "vase", "bowl", "ceramics", "sculpt", "wheel", "kiln", "craft"],
    variants: ["vase", "bowl", "cup"],
    slots: { glaze: "ceramic.celadon", bat: "wood.light" },
    anchors: ["inside", "top", "grip"],
    params: { profile: "target outer profile [r, y][] in metres from the base to the rim (default per form)" },
    states: {
      pull: {
        desc: "thrown 0..1: 0 = centred lump, 1 = finished form (rebuilds the clay mesh)",
        default: 1,
        range: [0, 1],
        apply: (obj, v) => {
          const m = obj.getObjectByName("clay");
          const d = m?.userData.clay;
          if (!d) return;
          d.pull = clamp(Number(v));
          clayRebuild(obj);
          const outer = clayOuter(d);
          const t = obj.getObjectByName("top");
          if (t) t.position.y = m.position.y + outer[outer.length - 1][1];
        }
      },
      fired: {
        desc: "wet (dark, shiny), leather (hard, dry), bisque (fired, pale) or glazed (glaze slot)",
        default: "wet",
        values: ["wet", "leather", "bisque", "glazed"],
        apply: (obj, v) => {
          const m = obj.getObjectByName("clay");
          if (!m) return;
          const glazed = v === "glazed";
          m.material = glazed ? M(m.userData.glaze, "lacquer") : M(FIRED[String(v)] ?? FIRED.wet);
          const d = m.userData.clay;
          d.glazed = glazed;
          const gz = obj.getObjectByName("glazeFx");
          if (gz) gz.visible = glazed && d.pull > 0.8;
        }
      },
      cracked: {
        desc: "drying / firing cracks down from the rim",
        default: false,
        apply: (obj, v) => {
          const m = obj.getObjectByName("clay");
          const d = m?.userData.clay;
          if (!d) return;
          d.cracked = !!v;
          for (const n of ["cracks0", "cracks1"]) vis(obj, n, d.cracked && d.pull > 0.5);
        }
      }
    },
    gallery: {
      lump: { state: { pull: 0 } },
      half: { variant: "bowl", state: { pull: 0.5 } },
      bisque: { variant: "bowl", state: { fired: "bisque" } },
      glazed: { variant: "cup", state: { fired: "glazed" } },
      cracked: { state: { fired: "leather", cracked: true } }
    },
    build(c) {
      const b = c.b;
      b.add(lathe([[0, 0], [0.14, 0], [0.142, 4e-3], [0.14, 0.012], [0, 0.012]], 40, 40), c.m("bat"));
      const target = c.param("profile", CLAY_FORMS[c.variant] ?? CLAY_FORMS.vase);
      const d = { target, lump: CLAY_LUMP, wall: 8e-3, pull: 1, cracked: false, seed: c.seed % 97 };
      const m = b.mesh("clay", clayGeo(d), FIRED.wet, { p: [0, 0.012, 0] });
      m.userData.clay = d;
      m.userData.glaze = c.slot("glaze");
      for (let k = 0; k < 2; k++) {
        const cr = b.mesh(`cracks${k}`, crackGeo(d, k), doubleSided(colorMat(2364428, "flat")), { p: [0, 0.012, 0] });
        cr.visible = false;
      }
      const gl = M(c.slot("glaze"));
      const gz = b.mesh("glazeFx", glazeGeo(d), doubleSided(colorMat(gl.color.clone().multiplyScalar(0.78).getHex(), "lacquer")), { p: [0, 0.012, 0] });
      gz.visible = false;
      b.mark("inside", [0, 0.012 + 0.014, 0]);
      b.mark("top", [0, 0.012 + target[target.length - 1][1], 0]);
      b.mark("grip", [0, 0.012 + target[target.length - 1][1] * 0.5, 0], gripRot([0, 1, 0], [0, 0, 1]));
    }
  },
  kiln: {
    desc: "Pottery kiln: electric front-loader (0.9 x 1.0 m, panelled steel shell, hinge column, top vent plug, side controller with display) or brick kiln (1.1 x 1.5 m, firebrick walls, large riveted iron door, glowing firebox slit, chimney); door part (rotation.y), inside anchor; heat state (default 0.5 = firing) glows the chamber, peep holes and firebox and turns the status lamp from green to orange",
    category: "lab",
    tags: ["kiln", "pottery", "furnace", "oven", "ceramics", "fire", "annealer", "studio", "craft"],
    variants: ["electric", "brick"],
    slots: { shell: "metal.brushed", brick: "stone.brick", iron: "metal.iron", panel: "plastic.dark" },
    anchors: ["door", "inside", "top"],
    budget: "large",
    states: {
      door: {
        desc: "door open 0..1 (swings out to the left)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const d = obj.getObjectByName("door");
          if (d) d.rotation.y = -1.9 * Number(v);
        }
      },
      heat: {
        desc: "firing heat 0..1: elements, chamber, peep holes and the firebox glow red -> orange -> yellow; status lamp green (cold) / orange (firing)",
        default: 0.5,
        range: [0, 1],
        apply: (obj, v) => {
          const n = Number(v);
          partLook(obj, "elements", heatLook(n, "metal.dark"));
          partLook(obj, "chamber", heatLook(n * 0.75, colorMat(15128764, "matte")));
          partLook(obj, "peep", heatLook(n > 0.05 ? Math.max(0.45, n) : 0, "metal.dark"));
          partLook(obj, "firebox", heatLook(n > 0.05 ? Math.max(0.4, n) : 0, colorMat(1380364, "flat")));
          partLook(obj, "heatLamp", n > 0.05 ? glowFx(16747050, 1, 2.6) : "glow.ok");
        }
      }
    },
    gallery: { open: { state: { door: 1, heat: 0.15 } }, cold: { state: { heat: 0 } }, brick: { variant: "brick", state: { heat: 0.5 } } },
    build(c) {
      const b = c.b;
      const brick = c.variant === "brick";
      const W = brick ? 1.1 : 0.72;
      const D = brick ? 1.1 : 0.72;
      const y0 = brick ? 0.12 : 0.26;
      const H = brick ? 1.05 : 0.74;
      const ow = brick ? 0.5 : 0.46;
      const oh = brick ? 0.55 : 0.5;
      const oy = y0 + (brick ? 0.2 : 0.12);
      const fz = D / 2;
      const shell = brick ? colorMat(12432294, "matte") : c.m("shell");
      const fire = colorMat(15128764, "matte");
      if (brick) bx(b, W + 0.08, y0, D + 0.08, "stone.dark", [0, y0 / 2, 0], 0.015);
      else {
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(rod([sx * (W / 2 - 0.05), 0, sz * (D / 2 - 0.05)], [sx * (W / 2 - 0.05), y0, sz * (D / 2 - 0.05)], 0.016, 0.016, 10), "metal.dark");
        bx(b, W - 0.04, 0.03, D - 0.04, "metal.dark", [0, y0 - 0.015, 0], 6e-3);
        for (const sz of [-1, 1]) bx(b, W - 0.1, 0.025, 0.025, "metal.dark", [0, 0.08, sz * (D / 2 - 0.05)], 6e-3);
      }
      const wt = (W - ow) / 2;
      bx(b, wt, H, D, shell, [-(W / 2 - wt / 2), y0 + H / 2, 0], 0.012);
      bx(b, wt, H, D, shell, [W / 2 - wt / 2, y0 + H / 2, 0], 0.012);
      bx(b, ow + 0.02, oy - y0, D, shell, [0, (y0 + oy) / 2, 0], 0.01);
      bx(b, ow + 0.02, y0 + H - (oy + oh), D, shell, [0, (oy + oh + y0 + H) / 2, 0], 0.01);
      bx(b, ow + 0.02, oh + 0.02, 0.08, shell, [0, oy + oh / 2, -D / 2 + 0.04], 0.01);
      const ch = b.part("chamber");
      const cd = D - 0.1;
      bx(ch, ow, 0.012, cd, fire, [0, oy + 6e-3, fz - cd / 2 - 0], 4e-3);
      bx(ch, ow, 0.012, cd, fire, [0, oy + oh - 6e-3, fz - cd / 2], 4e-3);
      for (const sgn of [-1, 1]) bx(ch, 0.012, oh, cd, fire, [sgn * (ow / 2 - 6e-3), oy + oh / 2, fz - cd / 2], 4e-3);
      bx(ch, ow, oh, 0.012, fire, [0, oy + oh / 2, fz - cd + 6e-3], 4e-3);
      const el = b.part("elements");
      for (let i = 0; i < 4; i++) {
        const yy = oy + 0.08 + i * ((oh - 0.16) / 3);
        for (const sgn of [-1, 1]) el.add(rod([sgn * (ow / 2 - 0.014), yy, fz - cd + 0.03], [sgn * (ow / 2 - 0.014), yy, fz - 0.04], 6e-3, 6e-3, 6), "metal.dark");
        el.add(rod([-(ow / 2 - 0.014), yy, fz - cd + 0.014], [ow / 2 - 0.014, yy, fz - cd + 0.014], 6e-3, 6e-3, 6), "metal.dark");
      }
      bx(b, ow - 0.06, 0.014, cd - 0.08, colorMat(14208440, "matte"), [0, oy + 0.12, fz - cd / 2], 4e-3);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cyl(0.012, 0.1, 8), colorMat(14208440, "matte"), { p: [sx * (ow / 2 - 0.07), oy + 0.012, fz - cd / 2 + sz * (cd / 2 - 0.08)] });
      b.mark("inside", [0, oy + 0.127, fz - cd / 2]);
      if (brick) {
        const rnd = c.rnd;
        const bw = 0.2;
        const bh = 0.065;
        const gap = 0.012;
        const brickLook = c.m("brick");
        const face = (axis, sgn, hole) => {
          const span = axis === "z" ? W : D;
          const rows = Math.floor(H / (bh + gap));
          for (let r = 0; r < rows; r++) {
            const yy = y0 + gap + r * (bh + gap) + bh / 2;
            const off = r % 2 ? (bw + gap) / 2 : 0;
            for (let x = -span / 2 - off; x < span / 2; x += bw + gap) {
              const a = Math.max(-span / 2 + 6e-3, x + gap / 2);
              const z2 = Math.min(span / 2 - 6e-3, x + bw + gap / 2);
              if (z2 - a < 0.04) continue;
              const cx = (a + z2) / 2;
              if (hole && Math.abs(cx) < ow / 2 + 0.07 && yy > oy - 0.02 && yy < oy + oh + 0.1) continue;
              const g = cbox(z2 - a, bh, 0.02, 6e-3);
              tint(g, () => 0.82 + rnd() * 0.3);
              if (axis === "z") b.add(g, brickLook, { p: [cx, yy, sgn * (D / 2 + 6e-3)] });
              else b.add(g, brickLook, { p: [sgn * (W / 2 + 6e-3), yy, cx], r: [0, PI / 2, 0] });
            }
          }
        };
        face("z", 1, true);
        face("z", -1, false);
        face("x", 1, false);
        face("x", -1, false);
        for (let i = 0; i < 9; i++) {
          const a = PI * (0.1 + 0.8 * i / 8);
          const rr = ow / 2 + 0.05;
          b.add(cbox(0.06, 0.1, 0.03, 6e-3), brickLook, { p: [Math.cos(a) * rr, oy + oh + 0 + Math.sin(a) * 0.06 + 0.04, fz + 0.01], r: [0, 0, a - PI / 2] });
        }
        for (const sgn of [-1, 1]) bx(b, 0.07, oh, 0.03, brickLook, [sgn * (ow / 2 + 0.04), oy + oh / 2, fz + 0.01], 6e-3);
        for (const sx of [-1, 1])
          for (const sz of [-1, 1]) {
            bx(b, 0.06, H + 0.04, 0.02, c.m("iron"), [sx * (W / 2 - 0), y0 + H / 2, sz * (D / 2 + 0.024)], 5e-3);
            bx(b, 0.02, H + 0.04, 0.06, c.m("iron"), [sx * (W / 2 + 0.024), y0 + H / 2, sz * (D / 2 - 0)], 5e-3);
          }
        for (const yy of [y0 + 0.15, y0 + H - 0.1]) for (const sz of [-1, 1]) b.add(rod([-W / 2 - 0.045, yy, sz * (D / 2 + 0.042)], [W / 2 + 0.045, yy, sz * (D / 2 + 0.042)], 0.012, 0.012, 8), c.m("iron"));
        for (const sx of [-1, 1])
          for (const sz of [-1, 1])
            for (const yy of [y0 + 0.15, y0 + H - 0.1]) {
              bx(b, 0.012, 0.07, 0.07, c.m("iron"), [sx * (W / 2 + 0.038), yy, sz * (D / 2 + 0.03)], 3e-3);
              b.add(alongX(cyl(0.021, 0.016, 6)), "metal.dark", { p: [sx * (W / 2 + 0.044) - (sx > 0 ? 0 : 0.016), yy, sz * (D / 2 + 0.042)] });
            }
        bx(b, W + 0.06, 0.06, D + 0.06, "stone.dark", [0, y0 + H + 0.03, 0], 0.012);
        const chz = -D / 2 + 0.25;
        bx(b, 0.26, 0.42, 0.26, brickLook, [0, y0 + H + 0.27, chz], 0.01);
        for (let r = 0; r < 5; r++) bx(b, 0.27, 8e-3, 0.27, shell, [0, y0 + H + 0.1 + r * 0.075, chz], 3e-3);
        bx(b, 0.3, 0.03, 0.3, "stone.dark", [0, y0 + H + 0.495, chz], 8e-3);
        b.add(cyl(0.08, 2e-3, 16), colorMat(1380364, "flat"), { p: [0, y0 + H + 0.511, chz] });
        bx(b, W + 0.02, 0.05, 0.022, c.m("iron"), [0, y0 + 0.025, fz + 0.02], 6e-3);
        bx(b, 0.42, 0.075, 0.03, c.m("iron"), [0, y0 + 0.1, fz + 0.022], 6e-3);
        const fbx = b.part("firebox", { p: [0, y0 + 0.1, fz + 0.039] });
        fbx.add(rbox(0.34, 0.035, 0.012, 4e-3), colorMat(1380364, "flat"));
        for (let i = 0; i < 5; i++) bx(b, 0.012, 0.045, 0.012, c.m("iron"), [-0.14 + i * 0.07, y0 + 0.1, fz + 0.046], 3e-3);
        const door2 = b.part("door", { p: [-(ow / 2 + 0.13), oy - 0.06, fz + 0.03] });
        const dw = ow + 0.26;
        const dh2 = oh + 0.18;
        bx(door2, dw, dh2, 0.03, c.m("iron"), [dw / 2, dh2 / 2, 0.015], 8e-3);
        bx(door2, ow - 0.02, oh - 0.02, 0.05, fire, [dw / 2, dh2 / 2, -0.02], 6e-3);
        for (let i = 0; i < 4; i++) for (const yy of [0.03, dh2 - 0.03]) door2.add(sphere(8e-3, 8, 6), "metal.dark", { p: [0.05 + i * ((dw - 0.1) / 3), yy, 0.03] });
        for (const yy of [0.12, dh2 - 0.12]) bx(door2, dw - 0.04, 0.04, 0.01, "metal.dark", [dw / 2, yy, 0.034], 3e-3);
        door2.add(rod([dw - 0.06, dh2 / 2 - 0.08, 0.06], [dw - 0.06, dh2 / 2 + 0.08, 0.06], 0.012, 0.012, 10), c.m("iron"));
        for (const yy of [dh2 / 2 - 0.08, dh2 / 2 + 0.08]) door2.add(rod([dw - 0.06, yy, 0.03], [dw - 0.06, yy, 0.06], 9e-3, 9e-3, 8), c.m("iron"));
        door2.add(faceZ(cyl(0.04, 0.012, 16)), "metal.dark", { p: [dw / 2, dh2 * 0.62, 0.03] });
        const pe2 = door2.part("peep", { p: [dw / 2, dh2 * 0.62, 0.042] });
        pe2.add(faceZ(cyl(0.024, 4e-3, 14)), "metal.dark");
        for (const yy of [0.2, dh2 - 0.2]) door2.add(rod([-0.012, yy, 0.015], [0.04, yy, 0.015], 0.012, 0.012, 8), "metal.dark");
        bx(b, 0.03, 0.03, 0.03, "metal.dark", [-(ow / 2 + 0.145), oy + 0.17, fz + 0.03], 4e-3);
        const lamp2 = b.part("heatLamp", { p: [W / 2 - 0.12, y0 + H - 0.06, fz + 0.022] });
        lamp2.add(sphere(0.016, 12, 8).scale(1, 1, 0.6), "glow.ok");
        b.mark("top", [0, y0 + H + 0.06, 0.1]);
        return;
      }
      for (const yy of [y0 + 0.04, y0 + H - 0.04]) bx(b, W + 0.012, 0.03, D + 0.012, "metal.dark", [0, yy, 0], 6e-3);
      bx(b, W - 0.06, 0.012, D - 0.06, "metal.dark", [0, y0 + H + 6e-3, 0], 4e-3);
      b.add(cyl(0.05, 0.016, 18), "metal.dark", { p: [0.05, y0 + H + 0.012, -0.05] });
      b.add(cyl(0.032, 0.03, 16), colorMat(15128764, "matte"), { p: [0.05, y0 + H + 0.02, -0.05] });
      b.add(sphere(0.022, 14, 8).scale(1, 0.7, 1), "paint.primary", { p: [0.05, y0 + H + 0.055, -0.05] });
      for (let i = 0; i < 2; i++) b.add(cyl(0.022, 0.016, 12), "metal.dark", { p: [-0.18 + i * 0.1, y0 + H + 0.012, 0.15] });
      for (const sgn of [-1, 1]) {
        bx(b, 8e-3, H - 0.2, D - 0.16, "metal.steel", [sgn * (W / 2 + 2e-3), y0 + H / 2, 0], 3e-3);
        for (const yy of [y0 + 0.25, y0 + H - 0.25]) bx(b, 0.016, 0.03, D - 0.2, "metal.dark", [sgn * (W / 2 + 6e-3), yy, 0], 5e-3);
      }
      bx(b, W - 0.16, H - 0.2, 8e-3, "metal.steel", [0, y0 + H / 2, -D / 2 - 2e-3], 3e-3);
      for (let i = 0; i < 6; i++) bx(b, 0.08, 8e-3, 0.012, "metal.dark", [0, y0 + 0.2 + i * 0.05, -D / 2 - 7e-3], 3e-3);
      b.add(rod([-W / 2 - 0.012, y0 + 0.07, fz + 0.03], [-W / 2 - 0.012, y0 + H - 0.07, fz + 0.03], 0.016, 0.016, 12), "metal.chrome");
      for (const yy of [y0 + 0.07, y0 + H / 2, y0 + H - 0.07]) b.add(cyl(0.02, 0.04, 12), "metal.dark", { p: [-W / 2 - 0.012, yy - 0.02, fz + 0.03] });
      const doorP = b.part("door", { p: [-W / 2 - 0.012, y0 + 0.06, fz + 0.03] });
      const door = doorP.at({ p: [0.012, 0, -0.03] });
      const dh = H - 0.12;
      bx(door, W, dh, 0.06, c.m("shell"), [W / 2, dh / 2, 0.03], 0.012);
      bx(door, W - 0.06, dh - 0.06, 6e-3, "metal.steel", [W / 2, dh / 2, 0.062], 3e-3);
      labelPlate(door.at({ p: [W / 2, dh * 0.82, 0.066] }), { w: 0.22, h: 0.05, text: "HOT  1300 C", bg: "#f2c230", fg: "#1e1f24", plate: false });
      bx(door, ow - 0.01, oh - 0.01, 0.07, fire, [W / 2, oy - y0 - 0.06 + oh / 2, -0.035], 6e-3);
      for (const yy of [0.1, dh - 0.1]) bx(door, 0.06, 0.08, 0.04, "metal.dark", [0.02, yy, 0.03], 6e-3);
      handle(door.at({ p: [W - 0.07, dh / 2 - 0.09, 0.066] }), { type: "straight", len: 0.18, r: 0.012, look: c.m("panel"), knob: false, anchor: false });
      for (const yy of [dh / 2 - 0.09, dh / 2 + 0.09]) door.add(rod([W - 0.07, yy, 0.06], [W - 0.07, yy, 0.075], 8e-3, 8e-3, 8), "metal.chrome");
      door.add(faceZ(cyl(0.034, 0.012, 16)), "metal.chrome", { p: [W / 2, dh * 0.6, 0.062] });
      const pe = door.part("peep", { p: [W / 2, dh * 0.6, 0.074] });
      pe.add(faceZ(cyl(0.022, 4e-3, 14)), "metal.dark");
      door.add(faceZ(cyl(0.022, 6e-3, 14)), "metal.chrome", { p: [W - 0.08, dh * 0.82, 0.062] });
      const dl = door.part("heatLamp", { p: [W - 0.08, dh * 0.82, 0.068] });
      dl.add(sphere(0.015, 12, 8).scale(1, 1, 0.6), "glow.ok");
      const cbx = b.at({ p: [W / 2 + 0.07, y0 + H * 0.7, 0.1] });
      bx(cbx, 0.12, 0.24, 0.3, c.m("panel"), [0, 0, 0], 0.012);
      bx(cbx, 0.012, 0.3, 0.22, "metal.dark", [-0.068, -0.01, 0], 3e-3);
      bx(cbx, 0.13, 0.01, 0.2, "metal.dark", [-4e-3, -0.125, 0], 3e-3);
      for (const zz of [-0.08, 0.08]) b.add(rod([W / 2 + 0.012, y0 + H * 0.7 - 0.25, 0.1 + zz], [W / 2 + 0.12, y0 + H * 0.7 - 0.128, 0.1 + zz], 6e-3, 6e-3, 6), "metal.dark");
      const pan = cbx.at({ p: [0, 0.03, 0.151] });
      screenFace(pan.at({ p: [0, 0.04, 4e-3] }), { w: 0.08, h: 0.04, bezel: 6e-3, screen: "glow.screen" });
      for (let i = 0; i < 6; i++) pan.add(rbox(0.022, 0.016, 8e-3, 3e-3), i === 5 ? "glow.interact" : "plastic.grey", { p: [-0.026 + i % 3 * 0.026, -0.02 - Math.floor(i / 3) * 0.022, 4e-3] });
      const lamp = cbx.part("heatLamp", { p: [0, -0.09, 0.152] });
      lamp.add(faceZ(cyl(0.01, 8e-3, 12)), "glow.ok");
      rope(b, { pts: [[W / 2 + 0.07, y0 + H * 0.7 - 0.12, 0], [W / 2 + 0.08, y0 + 0.2, -0.05], [W / 2 + 0.1, 0.01, -0.2], [W / 2 + 0.1, 0.01, -0.42]], r: 8e-3, look: "rubber.black", ends: false });
      bx(b, 0.05, 0.04, 0.07, "plastic.dark", [W / 2 + 0.1, 0.02, -0.45], 8e-3);
      for (const sx of [-1, 1]) b.add(rod([W / 2 + 0.1 + sx * 0.012, 0.02, -0.485], [W / 2 + 0.1 + sx * 0.012, 0.02, -0.5], 3e-3, 3e-3, 6), "metal.brass");
      b.mark("top", [0, y0 + H + 0.012, 0]);
    }
  }
};
const lib312a = { ...labA, ...labB, ...labC, ...labD, ...labE };
export {
  lib312a
};
