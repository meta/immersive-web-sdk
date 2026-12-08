/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  CatmullRomCurve3,
  Color,
  DataTexture,
  DoubleSide,
  EquirectangularReflectionMapping,
  LinearFilter,
  MeshStandardMaterial,
  Path,
  PlaneGeometry,
  RepeatWrapping,
  RGBAFormat,
  Shape,
  ShapeGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector3
} from "@iwsdk/core";
import { aim, gripRot } from "../builder.js";
import { crease, hash3, lathe, merge, noise3, paint, polyShape, rbox, rod, rrectShape, starShape, tube } from "../core.js";
import { blob, cbox, cyl, deform, disc, ellipsoid, extrude, faceted, grain, rboxN, roundShape, smoothPath, sphere, surface, sweep, torus } from "../geo.js";
import { colorMat, doubleSided, M, shaderSafeName, tint } from "../look.js";
import { button, dial, keypad, labelPlate, screenFace } from "../parts/controls.js";
import { rope } from "../parts/rope.js";
import { vessel } from "../parts/vessel.js";
const PI = Math.PI;
const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
function bx(b, w, h, d, look, p, r = 5e-3, rot) {
  b.add(rbox(w, h, d, Math.min(r, Math.min(w, h, d) * 0.49)), look, { p, r: rot });
}
function faceZ(g) {
  g.rotateX(PI / 2);
  return g;
}
function alongX(g) {
  g.rotateZ(-PI / 2);
  return g;
}
function inward(g) {
  const ix = g.getIndex();
  if (ix) {
    const a = ix.array;
    for (let i = 0; i < a.length; i += 3) {
      const t = a[i + 1];
      a[i + 1] = a[i + 2];
      a[i + 2] = t;
    }
    ix.needsUpdate = true;
  }
  const n = g.getAttribute("normal");
  if (n) {
    for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
    n.needsUpdate = true;
  }
  return g;
}
function vis(obj, name, v) {
  obj.traverse((o) => {
    if (o.name === name) o.visible = v;
  });
}
function partLook(obj, name, look) {
  obj.getObjectByName(name)?.traverse((o) => {
    const m = o;
    if (m.isMesh) m.material = M(look);
  });
}
function lookKey(l) {
  return typeof l === "object" ? l.color.getHex() : l;
}
const HEAT_EMIT = [
  [0, 0],
  [0.14, 1704706],
  [0.3, 8001030],
  [0.5, 13777420],
  [0.7, 16742938],
  [0.88, 16760896],
  [1, 16773816]
];
function heatMat(h, coldHex) {
  const k = (u) => h * smooth(0.03, 0.235, u * 0.32);
  return rampMat(`heat${h}|${coldHex}`, (u) => mixRGB(hexRGB(coldHex), [0.16, 0.06, 0.03], smooth(0.12, 0.45, k(u))), (u) => rampRGB(HEAT_EMIT, k(u)), { e: 1.6, rough: 0.62, metal: 0.15 });
}
function forgeScale(g, amt, seed) {
  tint(g, (x, y, z) => {
    const n = noise3(x * 140, y * 140, z * 140, seed);
    const blot = noise3(x * 45 + 3, y * 45, z * 45, seed + 1) > 0.58 ? 0.5 : 1;
    return lerp(1, (0.6 + 0.32 * n) * blot, amt);
  });
  return g;
}
function mottle(g, amt, freq, seed) {
  tint(g, (x, y, z) => 1 - amt + amt * 2 * noise3(x * freq, y * freq, z * freq, seed));
  return g;
}
const hexRGB = (h) => [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255];
const mixRGB = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
function rampRGB(stops, x) {
  if (x <= stops[0][0]) return hexRGB(stops[0][1]);
  for (let i = 1; i < stops.length; i++) {
    if (x <= stops[i][0]) return mixRGB(hexRGB(stops[i - 1][1]), hexRGB(stops[i][1]), (x - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]));
  }
  return hexRGB(stops[stops.length - 1][1]);
}
const TEX = /* @__PURE__ */ new Map();
function fnTex(key, w, h, fn) {
  let t = TEX.get(key);
  if (t) return t;
  const data = new Uint8Array(w * h * 4);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const c = fn(w > 1 ? i / (w - 1) : 0.5, h > 1 ? j / (h - 1) : 0.5);
      const o = (j * w + i) * 4;
      data[o] = Math.round(clamp(c[0]) * 255);
      data[o + 1] = Math.round(clamp(c[1]) * 255);
      data[o + 2] = Math.round(clamp(c[2]) * 255);
      data[o + 3] = 255;
    }
  t = new DataTexture(data, w, h, RGBAFormat);
  t.colorSpace = SRGBColorSpace;
  t.magFilter = LinearFilter;
  t.minFilter = LinearFilter;
  t.needsUpdate = true;
  TEX.set(key, t);
  return t;
}
const RMAT = /* @__PURE__ */ new Map();
function rampMat(key, albedo, emissive, o = {}) {
  let m = RMAT.get(key);
  if (m) return m;
  m = new MeshStandardMaterial({ color: 16777215, map: fnTex(`${key}:a`, 64, 1, (u) => albedo(u)), roughness: o.rough ?? 0.5, metalness: o.metal ?? 0, vertexColors: true });
  if (emissive) {
    m.emissive = new Color(16777215);
    m.emissiveMap = fnTex(`${key}:e`, 64, 1, (u) => emissive(u));
    m.emissiveIntensity = o.e ?? 1.4;
  }
  m.name = shaderSafeName(`ramp_${key}`);
  RMAT.set(key, m);
  return m;
}
function rampUV(g, axis, lo, hi) {
  const p = g.getAttribute("position");
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const c = axis === 0 ? p.getX(i) : axis === 1 ? p.getY(i) : p.getZ(i);
    uv[i * 2] = clamp((c - lo) / (hi - lo));
    uv[i * 2 + 1] = 0.5;
  }
  g.setAttribute("uv", new BufferAttribute(uv, 2));
  return g;
}
const HOT_GLASS = [
  [0, 13649934],
  [0.12, 14702095],
  [0.3, 15754262],
  [0.6, 16749606],
  [1, 16767080]
];
function hotGlassMat() {
  return rampMat("hotGlass", (u) => mixRGB(rampRGB(HOT_GLASS, u), [0, 0, 0], 0.3), (u) => rampRGB(HOT_GLASS, u), { e: 0.95, rough: 0.2 });
}
let SKY = null;
function skyEnv() {
  if (SKY) return SKY;
  const t = fnTex(
    "skyEnv",
    64,
    32,
    (u, v) => v < 0.5 ? mixRGB([0.36, 0.33, 0.3], [0.92, 0.92, 0.9], smooth(0.1, 0.5, v)) : mixRGB([0.98, 0.98, 0.97], [0.55, 0.75, 0.95], smooth(0.5, 0.95, v))
  ).clone();
  t.mapping = EquirectangularReflectionMapping;
  t.needsUpdate = true;
  SKY = t;
  return t;
}
const MMAT = /* @__PURE__ */ new Map();
function polishedMat(color, rough) {
  const key = `${color}|${rough}`;
  let m = MMAT.get(key);
  if (m) return m;
  m = new MeshStandardMaterial({ color, metalness: 1, roughness: rough, envMap: skyEnv(), envMapIntensity: 1.25, vertexColors: true });
  m.name = shaderSafeName(`polished_${key}`);
  MMAT.set(key, m);
  return m;
}
let WSHEET = null;
function waterSheet() {
  if (!WSHEET) {
    WSHEET = new MeshStandardMaterial({ color: 9225944, roughness: 0.06, metalness: 0.2, transparent: true, opacity: 0.8, envMap: skyEnv(), envMapIntensity: 0.8 });
    WSHEET.name = "waterSheet";
  }
  return WSHEET;
}
let KINTSUGI = null;
function kintsugiMat() {
  if (!KINTSUGI) {
    KINTSUGI = new MeshStandardMaterial({ color: 16040524, metalness: 1, roughness: 0.22, envMap: skyEnv(), envMapIntensity: 1.4, emissive: 8016912, emissiveIntensity: 0.7 });
    KINTSUGI.name = "kintsugi";
  }
  return KINTSUGI;
}
const GMAT = /* @__PURE__ */ new Map();
function additiveGlow(color, opacity, e = 1.4) {
  const key = `${color}|${opacity}|${e}`;
  let m = GMAT.get(key);
  if (m) return m;
  m = new MeshStandardMaterial({ color: 0, emissive: color, emissiveIntensity: e, roughness: 1, metalness: 0, transparent: true, opacity, depthWrite: false, blending: AdditiveBlending });
  m.name = shaderSafeName(`addGlow_${key}`);
  GMAT.set(key, m);
  return m;
}
function tintGlow(color, opacity) {
  const key = `tint|${color}|${opacity}`;
  let m = GMAT.get(key);
  if (m) return m;
  m = new MeshStandardMaterial({ color: 0, emissive: color, emissiveIntensity: 1.1, roughness: 1, metalness: 0, transparent: true, opacity, depthWrite: false });
  m.name = shaderSafeName(`tintGlow_${key}`);
  GMAT.set(key, m);
  return m;
}
const SMAT = /* @__PURE__ */ new Map();
function halo(pb, name, color, size, p = [0, 0, 0]) {
  let m = SMAT.get(color);
  if (!m) {
    const tex = fnTex("halo", 32, 32, (u, v) => {
      const a = clamp(1 - Math.hypot(u - 0.5, v - 0.5) * 2) ** 2;
      return [a, a, a];
    });
    m = new SpriteMaterial({ map: tex, color, blending: AdditiveBlending, depthWrite: false, transparent: true });
    SMAT.set(color, m);
  }
  const s = new Sprite(m);
  s.name = name;
  s.position.set(p[0], p[1], p[2]);
  s.scale.setScalar(size);
  pb.p.g.add(s);
  return s;
}
function area2(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}
function holePath(pts) {
  const q = area2(pts) > 0 ? [...pts].reverse() : pts;
  const p = new Path();
  p.moveTo(q[0][0], q[0][1]);
  for (let i = 1; i < q.length; i++) p.lineTo(q[i][0], q[i][1]);
  p.closePath();
  return p;
}
function ccwShape(pts) {
  return polyShape(area2(pts) < 0 ? [...pts].reverse() : pts);
}
function gearGeo(n, R, t, o = {}) {
  const tooth = o.tooth ?? Math.min(R * 0.16, TAU * R / n * 0.42);
  const s = new Shape();
  const miss = new Set(o.missing ?? []);
  let first = true;
  for (let i = 0; i < n; i++) {
    const a0 = i / n * TAU;
    const da = TAU / n;
    const prof = miss.has(i) ? [
      [a0, R - tooth],
      [a0 + da * 0.5, R - tooth * 1.05]
    ] : [
      [a0 + da * 0.07, R - tooth],
      [a0 + da * 0.26, R],
      [a0 + da * 0.5, R],
      [a0 + da * 0.62, R - tooth]
    ];
    for (const [a, r] of prof) {
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (first) s.moveTo(x, y);
      else s.lineTo(x, y);
      first = false;
    }
  }
  s.closePath();
  const rimIn = R - tooth - R * 0.14;
  if (o.spokes && o.spokes > 1) {
    const hubR = Math.max(o.hole ?? 0, R * 0.1) + R * 0.16;
    const k = o.spokes;
    const gap = Math.max(0.12, R * 0.12 / rimIn);
    for (let i = 0; i < k; i++) {
      const a0 = i / k * TAU + gap;
      const a1 = (i + 1) / k * TAU - gap;
      const pts = [];
      for (let j = 0; j <= 4; j++) {
        const a = a1 - (a1 - a0) * j / 4;
        pts.push([Math.cos(a) * rimIn, Math.sin(a) * rimIn]);
      }
      const ga = gap * (rimIn / hubR) * 0.6;
      for (let j = 0; j <= 2; j++) {
        const a = a0 + ga + (a1 - a0 - 2 * ga) * j / 2;
        pts.push([Math.cos(a) * hubR, Math.sin(a) * hubR]);
      }
      s.holes.push(holePath(pts));
    }
  }
  if (o.hole) {
    const h = new Path();
    h.absarc(0, 0, o.hole, 0, TAU, true);
    s.holes.push(h);
  }
  return extrude(s, t, { bevel: t < 1e-3 ? 0 : Math.min(t * 0.18, R * 0.02), bevelSegs: 1, curveSegs: 4 });
}
function channel(path, r, wall, seg = 32, half = 8) {
  const curve = new CatmullRomCurve3(
    path.map((p) => new Vector3(...p)),
    false,
    "centripetal"
  );
  const sec = [];
  for (let i = 0; i <= half; i++) {
    const a = PI + i / half * PI;
    sec.push([Math.cos(a) * (r + wall), Math.sin(a) * (r + wall)]);
  }
  for (let i = half; i >= 0; i--) {
    const a = PI + i / half * PI;
    sec.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  const P = new Vector3();
  const T = new Vector3();
  const S = new Vector3();
  const N = new Vector3();
  const up = new Vector3(0, 1, 0);
  const g = surface(
    sec.length,
    seg + 2,
    (u, vv) => {
      const k = Math.round(u * sec.length) % sec.length;
      const j = Math.round(vv * (seg + 2));
      const cap = j === 0 || j === seg + 2;
      const v = cap ? j === 0 ? 0 : 1 : (j - 1) / seg;
      curve.getPointAt(v, P);
      curve.getTangentAt(v, T);
      S.crossVectors(T, up);
      if (S.lengthSq() < 1e-6) S.set(1, 0, 0);
      S.normalize();
      N.crossVectors(S, T).normalize();
      let [sx, sy] = sec[k];
      if (cap) {
        const l = Math.hypot(sx, sy) || 1;
        sx = sx / l * (r + wall / 2);
        sy = sy / l * (r + wall / 2);
      }
      return [P.x + S.x * sx + N.x * sy, P.y + S.y * sx + N.y * sy, P.z + S.z * sx + N.z * sy];
    },
    { closedU: true, flip: true }
  );
  return crease(dropDegen(g), 50);
}
function homeAway(pb, home, away) {
  pb.p.g.userData.home = home;
  pb.p.g.userData.away = away;
}
function placeParts(obj, prefix, k) {
  for (let i = 0; ; i++) {
    const o = obj.getObjectByName(`${prefix}${i}`);
    if (!o) break;
    const t = i < k ? o.userData.home : o.userData.away;
    if (!t) continue;
    o.position.set(t[0], t[1], t[2]);
    o.rotation.set(t[3] ?? 0, t[4] ?? 0, t[5] ?? 0);
  }
}
function deformFlame(g, h, seed) {
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) / h;
    p.setX(i, p.getX(i) + Math.sin(t * 5 + seed) * 0.012 * t);
    p.setZ(i, p.getZ(i) + Math.cos(t * 4 + seed * 2) * 0.01 * t);
  }
  g.computeVertexNormals();
}
function brickFace(b, o) {
  const bw = 0.215;
  const bh = 0.065;
  const j = 0.01;
  const rows = Math.floor(o.h / (bh + j));
  let s = o.seed;
  const rnd = () => {
    s = s * 16807 % 2147483647;
    return s / 2147483647;
  };
  for (let r = 0; r < rows; r++) {
    const y = o.y0 + j / 2 + bh / 2 + r * (bh + j);
    const off = r % 2 ? -(bw + j) / 2 : 0;
    for (let u = -o.w / 2 + off; u < o.w / 2; u += bw + j) {
      const u0 = Math.max(-o.w / 2, u);
      const u1 = Math.min(o.w / 2, u + bw);
      if (u1 - u0 < 0.03) continue;
      const cu = (u0 + u1) / 2;
      if (o.hole) {
        const du = Math.max(0, Math.abs(o.hole.u - cu) - (u1 - u0) / 2);
        const dy = Math.max(0, Math.abs(o.hole.y - y) - bh / 2);
        if (Math.hypot(du, dy) < o.hole.r) continue;
      }
      const g = cbox(o.along === "x" ? u1 - u0 : 0.03, bh, o.along === "x" ? 0.03 : u1 - u0, 6e-3);
      const f = 0.84 + rnd() * 0.24;
      tint(g, () => f);
      b.add(g, o.look, { p: o.along === "x" ? [cu, y, o.at] : [o.at, y, cu] });
    }
  }
}
function stoneFace(b, o) {
  let s = o.seed;
  const rnd = () => {
    s = s * 16807 % 2147483647;
    return s / 2147483647;
  };
  const j = 0.012;
  const rows = Math.max(1, Math.round(o.h / 0.15));
  const ch = o.h / rows;
  for (let r = 0; r < rows; r++) {
    const y = o.y0 + r * ch + ch / 2;
    let u = -o.w / 2;
    while (u < o.w / 2 - 0.02) {
      let bw = 0.17 + rnd() * 0.15;
      if (o.w / 2 - u - bw < 0.1) bw = o.w / 2 - u;
      const cu = u + bw / 2;
      const ww = bw - j;
      const hh = ch - j;
      const g = o.along === "x" ? rboxN(ww, hh, 0.034, 0.014, 2, 2, 1) : rboxN(0.034, hh, ww, 0.014, 1, 2, 2);
      const f = 0.72 + rnd() * 0.36;
      tint(g, () => f);
      mottle(g, 0.12, 14, o.seed + r * 7 + Math.round(u * 50));
      b.add(g, o.look, { p: o.along === "x" ? [cu, y, o.at] : [o.at, y, cu] });
      u += bw;
    }
  }
}
function hotGlassShapes() {
  const gather = blob([0.06, 0.07, 0.06], { seed: 6, amp: 0.06, detail: 2, smoothDeg: 70 }).translate(0, 0.064, 0);
  const ball = [[0, 0], [0.0105, 0], [0.013, 0.012], [0.017, 0.028], [0.025, 0.043]];
  const a0 = Math.acos(0.035 / 0.08);
  for (let i = 0; i <= 14; i++) {
    const a = -a0 + i / 14 * (PI / 2 + a0);
    ball.push([Math.max(0, 0.08 * Math.cos(a)), 0.125 + 0.08 * Math.sin(a)]);
  }
  const bubble = lathe(ball, 22, 70);
  const vase = lathe(
    [[0, 0], [0.011, 0], [0.026, 4e-3], [0.03, 0.012], [0.022, 0.026], [0.019, 0.05], [0.021, 0.075], [0.04, 0.095], [0.07, 0.12], [0.084, 0.16], [0.082, 0.205], [0.07, 0.245], [0.056, 0.268], [0.05, 0.28], [0.035, 0.285], [0, 0.285]],
    28,
    35
  );
  return [
    ["gather", rampUV(gather, 1, 0, 0.134)],
    ["bubble", rampUV(bubble, 1, 0, 0.205)],
    ["vase", rampUV(vase, 1, 0, 0.285)]
  ];
}
function bladeGeo(o) {
  const g0 = o.grind ?? 1;
  const us = [1, (1 + g0) / 2, g0, g0 / 2, 0];
  const ring = [...us.map((u) => [u, 1]), ...[...us].reverse().map((u) => [u, -1])];
  const NR = ring.length;
  const nv = o.nv ?? 24;
  const yOf = o.ys ?? ((s) => lerp(o.y0, o.y1, s));
  const sect = (s, k) => {
    const [u, side] = ring[k];
    const T = o.T(s) / 2;
    const e = Math.min(T, o.e(s));
    const h = u <= g0 ? T : lerp(T, e, (u - g0) / Math.max(1e-6, 1 - g0));
    return [side * h, yOf(s), lerp(o.zs(s), o.ze(s), u)];
  };
  const g = surface(NR, nv + 2, (u, v) => {
    const k = Math.round(u * NR) % NR;
    const j = Math.round(v * (nv + 2));
    if (j === 0) return [0, yOf(0), (o.zs(0) + o.ze(0)) / 2];
    if (j === nv + 2) return [0, yOf(1), (o.zs(1) + o.ze(1)) / 2];
    return sect((j - 1) / nv, k);
  }, { closedU: true });
  return crease(dropDegen(g), 35);
}
const crafts = {
  blacksmithForge: {
    desc: "Blacksmith forge, 2.5 m wide: brick (or rough stone, variant medieval) hearth with a glowing coal bed and tall flame, riveted iron hood glowing orange underneath and a chimney, tongs on a rail, anvil on a log stump (+X) and a plank quench trough (-X). Anchors fire (coal bed), anvilFace (anvil top), surface (quench water); state lit",
    category: "tools",
    tags: ["forge", "blacksmith", "anvil", "hearth", "quench", "smithy", "medieval", "craft"],
    variants: ["brick", "medieval"],
    slots: { brick: "stone.brick", stone: "stone.light", mortar: "stone.light", iron: "metal.iron", hood: "metal.dark", wood: "wood.mid", water: "liquid.water", steel: "metal.steel" },
    anchors: ["fire", "anvilFace", "surface"],
    heroScale: 1,
    budget: "large",
    states: {
      lit: {
        desc: "coal bed glowing, flame burning and the hood lit from below",
        default: true,
        apply: (obj, v) => {
          vis(obj, "flame", !!v);
          vis(obj, "hoodGlow", !!v);
          partLook(obj, "embers", v ? "glow.hot" : 2959398);
          partLook(obj, "emberPebbles", v ? M(14165006, "glow") : 3814192);
        }
      }
    },
    gallery: { cold: { state: { lit: false } }, medieval: { variant: "medieval", theme: "medieval" } },
    build(c) {
      const b = c.b;
      const med = c.variant === "medieval";
      const W = 1;
      const D = 0.7;
      const H = 0.76;
      const iron = c.m("iron");
      b.add(rboxN(med ? W - 0.04 : W - 0.034, H, med ? D - 0.04 : D - 0.034, 6e-3, 1, 1, 1), med ? M(7301730, "flat") : c.m("mortar"), { p: [0, H / 2, 0] });
      const face = med ? stoneFace : brickFace;
      const fl = med ? c.m("stone") : c.m("brick");
      face(b, { w: W, h: H, y0: 0, along: "x", at: D / 2 - 0.03, look: fl, seed: 11 });
      face(b, { w: W, h: H, y0: 0, along: "x", at: -D / 2 + 0.03, look: fl, seed: 23 });
      for (const sx of [-1, 1]) face(b, { w: D - 0.1, h: H, y0: 0, along: "z", at: sx * (W / 2 - 0.03), look: fl, seed: sx > 0 ? 37 : 41 });
      bx(b, W + 0.04, 0.03, D + 0.04, iron, [0, H + 0.015, 0], 8e-3);
      b.add(torus(0.21, 0.02, 8, 28).rotateX(PI / 2), iron, { p: [0, H + 0.032, 0.02] });
      const emb = b.part("embers");
      const bed = faceted(lathe([[0.2, 0], [0.2, 8e-3], [0.15, 0.03], [0.08, 0.046], [0, 0.05]], 18, 0));
      emb.add(bed, "glow.hot", { p: [0, H + 0.03, 0.02] });
      for (let i = 0; i < 26; i++) {
        const a = i * 2.39996 + c.rnd() * 0.5;
        const rr = Math.sqrt((i + 0.5) / 26) * 0.17;
        const sz = 0.024 + c.rnd() * 0.018;
        const lump = mottle(faceted(blob([sz, sz * 0.7, sz * 0.9], { seed: i + 40, amp: 0.32, detail: 0 })), 0.3, 40, i);
        emb.add(lump, "glow.hot", { p: [Math.cos(a) * rr, H + 0.03 + 0.05 * (1 - (rr / 0.2) ** 2) + sz * 0.25, 0.02 + Math.sin(a) * rr], r: [c.rnd(), c.rnd() * 3, c.rnd()] });
      }
      for (let i = 0; i < 14; i++) {
        const a = i / 14 * TAU + c.rnd() * 0.3;
        const rr = 0.13 + c.rnd() * 0.06;
        const s = 0.02 + c.rnd() * 0.016;
        b.add(blob(s, { seed: i + 3, amp: 0.3, detail: 0 }), 2828068, { p: [Math.cos(a) * rr, H + 0.04 + (0.2 - rr) * 0.25, 0.02 + Math.sin(a) * rr] });
      }
      const peb = b.part("emberPebbles");
      for (let i = 0; i < 22; i++) {
        const a = c.rnd() * TAU;
        const rr = 0.06 + Math.sqrt(c.rnd()) * 0.13;
        peb.add(blob(0.011 + c.rnd() * 8e-3, { seed: i + 70, amp: 0.35, detail: 0 }), M(14165006, "glow"), { p: [Math.cos(a) * rr, H + 0.035 + (0.2 - rr) * 0.22, 0.02 + Math.sin(a) * rr] });
      }
      const flm = b.part("flame", { p: [0, H + 0.05, 0.02] });
      const fmat = rampMat(
        "forgeFlame",
        (u) => rampRGB([[0, 16774336], [0.5, 16756800], [1, 16734736]], u),
        (u) => rampRGB([[0, 16769136], [0.22, 16752672], [0.55, 15751690], [1, 10492420]], u),
        { e: 1.25, rough: 1 }
      );
      const tongue = (r, h, x, z, lean, twist, seed) => {
        const g = lathe([[0, 0], [r * 0.8, h * 0.05], [r, h * 0.2], [r * 0.72, h * 0.5], [r * 0.32, h * 0.8], [0, h]], 10, 70);
        deformFlame(g, h, seed);
        g.rotateZ(lean).rotateY(twist).translate(x, 0, z);
        rampUV(g, 1, 0, 0.6);
        return g;
      };
      const tongues = [
        [0.14, 0.26, 0, 0, 0, 0],
        [0.1, 0.44, 0.012, 0.01, 0.05, 0.4],
        [0.07, 0.6, -0.012, 0, -0.06, 1.3],
        [0.06, 0.36, -0.1, 0.04, 0.34, 0.2],
        [0.055, 0.32, 0.11, -0.02, -0.32, 2.2]
      ];
      tongues.forEach(([r, h, x, z, lean, tw], i) => flm.mesh(`flameTongue${i}`, tongue(r, h, x, z, lean, tw, i + 1), fmat));
      halo(flm, "flameHalo", 11550736, 0.6, [0, 0.18, 0]);
      b.mark("fire", [0, H + 0.08, 0.02]);
      const hoodY = 1.28;
      const hz = -0.05;
      const hood = lathe([[0.57, 0], [0.15, 0.34], [0.135, 0.34], [0.55, 4e-3], [0.57, 0]], 4, 50, PI / 4);
      tint(hood, (x, y, z) => (1.25 - 0.85 * smooth(0.04, 0.34, y)) * (0.85 + 0.3 * noise3(x * 9, y * 9, z * 9, 5)));
      b.add(hood, c.m("hood"), { p: [0, hoodY, hz] });
      b.add(lathe([[0.578, -0.022], [0.578, 0.022], [0.566, 0.022], [0.566, -0.022]], 4, 50, PI / 4), iron, { p: [0, hoodY, hz] });
      const side = 0.578 * Math.SQRT1_2;
      for (let k = 0; k < 4; k++) {
        const ang = k * PI / 2;
        for (let i = 0; i < 7; i++) {
          const t = -0.34 + i * 0.68 / 6;
          const lx = side + 2e-3;
          const x = Math.cos(ang) * lx - Math.sin(ang) * t;
          const z = Math.sin(ang) * lx + Math.cos(ang) * t;
          b.add(sphere(65e-4, 6, 4), iron, { p: [x, hoodY, hz + z], s: [1, 1, 1] });
        }
      }
      if (med) {
        for (let k = 0; k < 4; k++) {
          const ang = k * PI / 2;
          const d0 = 0.566 * Math.SQRT1_2 + 6e-3;
          const d1 = 0.15 * Math.SQRT1_2 + 6e-3;
          for (const off of [-0.16, 0.16]) {
            const p0 = [Math.cos(ang) * d0 - Math.sin(ang) * off, hoodY + 0.02, hz + Math.sin(ang) * d0 + Math.cos(ang) * off];
            const f = 0.28;
            const p1 = [Math.cos(ang) * d1 - Math.sin(ang) * off * f, hoodY + 0.33, hz + Math.sin(ang) * d1 + Math.cos(ang) * off * f];
            b.add(rod(p0, p1, 8e-3, 8e-3, 6), iron);
          }
        }
        b.add(lathe([[0.37, -0.012], [0.37, 0.012], [0.355, 0.012], [0.355, -0.012]], 4, 50, PI / 4), iron, { p: [0, hoodY + 0.17, hz] });
      }
      const hg = b.part("hoodGlow");
      const glowG = rampUV(lathe([[0.13, 0.334], [0.542, 8e-3]], 4, 50, PI / 4), 1, 8e-3, 0.334);
      hg.mesh(
        "hoodGlowSheet",
        glowG,
        rampMat("forgeHood", () => [0.14, 0.13, 0.13], (u) => mixRGB([0.75, 0.24, 0.05], [0, 0, 0], smooth(0, 0.7, u)), { e: 0.9, rough: 0.7 }),
        { p: [0, hoodY - 4e-3, hz] }
      );
      for (const sx of [-1, 1])
        for (const sz of [-1, 1]) {
          const px = sx * 0.375;
          const pz = hz + sz * 0.375;
          b.add(cbox(0.034, hoodY + 0.02 - H - 0.03, 0.034, 6e-3), iron, { p: [px, (H + 0.03 + hoodY + 0.02) / 2, pz] });
          bx(b, 0.07, 0.012, 0.07, iron, [px, H + 0.036, pz], 3e-3);
        }
      const flue = cyl(0.095, 0.47, 16);
      tint(flue, (_x, y) => 0.55 + 0.45 * smooth(0, 0.5, y));
      b.add(flue, c.m("hood"), { p: [0, hoodY + 0.33, hz] });
      b.add(lathe([[0.097, 0], [0.112, 4e-3], [0.112, 0.056], [0.097, 0.06]], 20, 40), iron, { p: [0, hoodY + 0.322, hz] });
      for (let i = 0; i < 10; i++) {
        const a = i / 10 * TAU;
        b.add(sphere(6e-3, 6, 4), c.m("steel"), { p: [Math.cos(a) * 0.112, hoodY + 0.352, hz + Math.sin(a) * 0.112] });
      }
      b.add(lathe([[0.094, 0], [0.12, 0.02], [0.12, 0.05], [0.094, 0.05], [0.094, 0]], 16, 40), med ? iron : c.m("steel"), { p: [0, hoodY + 0.75, hz] });
      b.add(lathe([[0, 0.08], [0.15, -0.01], [0.17, 0], [0, 0.1]], 16, 40), iron, { p: [0, hoodY + 0.86, hz] });
      for (let i = 0; i < 3; i++) {
        const a = i / 3 * TAU;
        b.add(rod([Math.cos(a) * 0.112, hoodY + 0.79, hz + Math.sin(a) * 0.112], [Math.cos(a) * 0.12, hoodY + 0.875, hz + Math.sin(a) * 0.12], 5e-3, 5e-3, 5), iron);
      }
      const rz = D / 2 + 0.045;
      b.add(rod([-0.42, H - 0.04, rz], [0.42, H - 0.04, rz], 9e-3, 9e-3, 8), iron);
      for (const sx of [-1, 1]) b.add(rod([sx * 0.42, H - 0.04, rz], [sx * 0.42, H - 0.04, D / 2 - 0.015], 9e-3, 9e-3, 8), iron);
      for (const [x, len] of [[-0.2, 0.46], [0.16, 0.4]]) {
        const top = H - 0.04;
        const piv = [x, top - 0.07, rz + 0.012];
        for (const s2 of [-1, 1]) {
          b.add(sweep([[x + s2 * 4e-3, top - 0.07, rz + 0.012], [x + s2 * 0.018, top - 0.035, rz + 0.012], [x + s2 * 0.012, top + 6e-3, rz + 4e-3], [x - s2 * 4e-3, top + 0.012, rz - 4e-3]], 7e-3, { seg: 10, radial: 6 }), iron);
          b.add(sweep([piv, [x + s2 * 0.014, top - len * 0.5, rz + 0.016], [x + s2 * 0.03, top - len, rz + 0.02]], 75e-4, { seg: 10, radial: 6, caps: [true, "round"] }), iron);
        }
        b.add(cyl(0.011, 0.03, 8).rotateX(PI / 2), c.m("steel"), { p: [x, top - 0.07, rz - 3e-3] });
      }
      const ax = 1;
      const az = 0.04;
      const sy = 0.5;
      b.add(lathe([[0, 0], [0.2, 0], [0.19, 0.25], [0.185, sy - 0.01], [0, sy - 0.01]], 14, 30), "bark", { p: [ax, 0, az] });
      b.add(grain(cyl(0.178, 0.012, 18), { axis: "y", strength: 0.2, scale: 60 }), c.m("wood"), { p: [ax, sy - 0.014, az] });
      const aShape = roundShape(
        [
          [-0.15, 0],
          [0.13, 0],
          [0.13, 0.025],
          [0.07, 0.055],
          [0.06, 0.16],
          [0.1, 0.19],
          [0.1, 0.27],
          [-0.22, 0.27],
          [-0.22, 0.215],
          [-0.08, 0.175],
          [-0.07, 0.055],
          [-0.14, 0.025]
        ],
        [8e-3, 8e-3, 0.01, 0.02, 0.03, 0.01, 6e-3, 6e-3, 0.01, 0.03, 0.02, 0.01],
        3
      );
      const body = extrude(aShape, 0.12, {
        bevel: 4e-3,
        warp: (v) => {
          const t = clamp((v.y - 0.02) / 0.17);
          v.z *= 1 - 0.36 * Math.sin(t * PI);
        }
      });
      const an = b.at({ p: [ax, sy, az], s: 1.2 });
      an.add(body, iron);
      an.add(sweep([[0.08, 0.228, 0], [0.17, 0.226, 0], [0.26, 0.216, 0], [0.35, 0.198, 0]], (t) => [0.05 * (1 - t) ** 0.85 + 4e-3, 0.042 * (1 - t) ** 0.85 + 4e-3], { seg: 14, radial: 14, caps: [true, "round"], up: [0, 1, 0] }), iron);
      bx(an, 0.355, 7e-3, 0.112, c.m("steel"), [-0.04, 0.2735, 0], 2e-3);
      bx(an, 0.022, 4e-3, 0.022, "ink", [-0.18, 0.276, 0], 1e-3);
      b.mark("anvilFace", [ax - 0.048, sy + 0.277 * 1.2, az]);
      const tx = -0.97;
      const tr = 0.3;
      const th = 0.52;
      const wood = med ? c.m("wood", "wood.dark") : c.m("wood");
      const NST = 18;
      const tub = lathe([[0, 0], [tr - 0.035, 0], [tr - 0.012, th * 0.5], [tr, th], [tr - 0.032, th], [tr - 0.044, th * 0.5], [tr - 0.062, 0.04], [0, 0.04]], NST, 0);
      const staveK = [];
      for (let i = 0; i < NST; i++) staveK.push(0.8 + c.rnd() * 0.34);
      paint(tub, (x, y, z) => {
        const k = staveK[Math.floor((Math.atan2(z, x) / TAU + 1) % 1 * NST + 0.5) % NST] * (0.92 + 0.12 * noise3(x * 6, y * 30, z * 6, 3));
        return new Color(k, k, k);
      }, true);
      b.add(tub, wood, { p: [tx, 0, 0] });
      const band = M(2499359, "iron");
      for (const y of [0.09, th - 0.08]) {
        const r = lerp(tr - 0.035, tr - 0.012, y / (th * 0.5));
        const rr = y < th * 0.5 ? r : lerp(tr - 0.012, tr, (y - th * 0.5) / (th * 0.5));
        b.add(lathe([[rr - 4e-3, -0.022], [rr + 7e-3, -0.02], [rr + 7e-3, 0.02], [rr - 4e-3, 0.022]], NST, 40), band, { p: [tx, y, 0] });
      }
      const lvl = th - 0.05;
      b.add(cyl(tr - 0.05, lvl - 0.045, NST), M(1915460, "gloss"), { p: [tx, 0.04, 0] });
      b.mesh("waterSurface", disc(tr - 0.042, 36), waterSheet(), { p: [tx, lvl, 0] });
      b.mark("surface", [tx, lvl, 0]);
    }
  },
  forgingBar: {
    desc: "Forging stock that becomes a knife, 0.3 m upright with the edge towards +Z: stage 0 square bar, 1 drawn point, 2 rough blade + tang, 3 ground profile, 4 finished knife with wooden handle; heat 0..1 glows the steel. Anchors grip (tong end / handle), heat (hot zone), tip",
    category: "tools",
    tags: ["forge", "blacksmith", "bar", "billet", "blade", "knife", "stages", "smithing"],
    slots: { steel: "metal.brushed", polished: "metal.steel", handle: "wood.dark", bolster: "metal.brass" },
    anchors: ["grip", "heat", "tip"],
    tool: { shape: "stick", forward: [0, 1, 0] },
    heroScale: 1.5,
    states: {
      stage: {
        desc: "forging stage 0..4 (bar, drawn, rough blade, ground, finished knife)",
        default: 0,
        range: [0, 4],
        apply: (obj, v) => {
          const s = Math.round(clamp(Number(v), 0, 4));
          for (let i = 0; i < 5; i++) vis(obj, `stage${i}`, i === s);
        }
      },
      heat: {
        desc: "0 cold .. 1 white-hot: emissive gradient from the heat anchor (white-yellow) through orange and dull red to grey steel at the grip",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const h = Math.round(clamp(Number(v)) * 20) / 20;
          for (let i = 0; i < 5; i++) {
            const p = obj.getObjectByName(`steel${i}`);
            if (!p) continue;
            const cold = M(p.userData.cold);
            partLook(obj, `steel${i}`, h < 0.08 ? cold : heatMat(h, cold.color.getHex()));
          }
        }
      }
    },
    gallery: {
      drawn: { state: { stage: 1, heat: 0.8 } },
      rough: { state: { stage: 2, heat: 0.45 } },
      ground: { state: { stage: 3 } },
      knife: { state: { stage: 4 } },
      hot: { state: { stage: 0, heat: 1 } }
    },
    build(c) {
      const b = c.b;
      const toWorld = (g) => g.rotateY(-PI / 2);
      const steelPart = (i, slot) => {
        const st = b.part(`stage${i}`);
        const sp = st.part(`steel${i}`);
        sp.p.g.userData.cold = lookKey(c.slot(slot));
        return { st, sp, look: c.m(slot) };
      };
      const wrap = (st, w, d, cz) => {
        const sq = (a) => {
          const cs = Math.cos(a);
          const sn = Math.sin(a);
          return [Math.sign(cs) * Math.abs(cs) ** 0.55, Math.sign(sn) * Math.abs(sn) ** 0.55];
        };
        const lg = sweep([[0, 4e-3, cz], [0, 0.04, cz], [0, 0.077, cz]], () => [w / 2 + 28e-4, d / 2 + 28e-4], { seg: 30, radial: 16, section: sq, up: [1, 0, 0], caps: "round" });
        tint(lg, (x, y, z) => {
          const ph = (y * 70 + Math.atan2(z - cz, x) / TAU + 10) % 1;
          return (ph < 0.14 ? 0.55 : 0.92 + 0.12 * ph) * (0.9 + 0.2 * noise3(x * 300, y * 300, z * 300, 8));
        });
        st.add(lg, "leather");
      };
      const spl = (k) => (t) => {
        if (t <= k[0][0]) return k[0][1];
        let i = 0;
        while (i < k.length - 2 && t > k[i + 1][0]) i++;
        const p0 = k[Math.max(0, i - 1)][1];
        const p1 = k[i][1];
        const p2 = k[i + 1][1];
        const p3 = k[Math.min(k.length - 1, i + 2)][1];
        const u = clamp((t - k[i][0]) / (k[i + 1][0] - k[i][0]));
        return 0.5 * (2 * p1 + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (-p0 + 3 * p1 - 3 * p2 + p3) * u * u * u);
      };
      {
        const { st, sp, look } = steelPart(0, "steel");
        wrap(st, 0.014, 0.022, 0);
        const ch = (s) => 1 - 0.3 * smooth(0.94, 1, s) ** 2;
        const g = bladeGeo({ y0: 0, y1: 0.3, zs: (s) => -0.011 * ch(s), ze: (s) => 0.011 * ch(s), T: (s) => 0.014 * ch(s), e: () => 1, nv: 30 });
        forgeScale(g, 1, 3);
        mottle(g, 0.22, 55, 4);
        tint(g, (x, _y, z) => 1 - 0.3 * smooth(0.8, 1, Math.min(Math.abs(x) / 7e-3, Math.abs(z) / 0.011)));
        sp.mesh("steelMesh0", rampUV(g, 1, 0, 0.32), look);
      }
      {
        const { st, sp, look } = steelPart(1, "steel");
        wrap(st, 0.014, 0.022, 0);
        const wd = (s) => 0.011 * (1 - smooth(0.5, 1.02, s) ** 1.3) + 4e-4;
        const g = bladeGeo({ y0: 0, y1: 0.312, zs: (s) => -wd(s), ze: wd, T: (s) => 0.014 * (1 - 0.45 * smooth(0.5, 1, s)), e: () => 1, nv: 30 });
        sp.mesh("steelMesh1", rampUV(forgeScale(g, 1, 5), 1, 0, 0.32), look);
      }
      const tang = (rough, t) => {
        const w = rough ? 0.013 : 0.011;
        return rboxN(t, 0.094, w, Math.min(15e-4, t * 0.3), 1, 6, 1).translate(0, 0.047, -25e-4);
      };
      {
        const { st, sp, look } = steelPart(2, "steel");
        wrap(st, 0.01, 0.013, -25e-4);
        const g = bladeGeo({
          y0: 0.088,
          y1: 0.31,
          zs: spl([[0, -9e-3], [0.08, -0.013], [0.8, -0.013], [1, -4e-3]]),
          ze: spl([[0, 4e-3], [0.09, 0.018], [0.5, 0.02], [0.82, 0.012], [1, -4e-3]]),
          T: (s) => 0.01 * (1 - 0.35 * s),
          e: () => 18e-4,
          grind: 0.5
        });
        const g2 = merge([g, tang(true, 0.01)], false);
        sp.mesh("steelMesh2", rampUV(forgeScale(g2, 0.8, 7), 1, 0, 0.32), look);
      }
      for (const i of [3, 4]) {
        const { st, sp, look } = steelPart(i, i === 4 ? "polished" : "steel");
        const g = bladeGeo({
          y0: 0.09,
          y1: 0.312,
          zs: spl([[0, -8e-3], [0.07, -0.011], [0.72, -0.011], [1, -9e-3]]),
          ze: spl([[0, 3e-3], [0.07, 0.016], [0.36, 0.019], [0.7, 0.015], [0.9, 4e-3], [1, -9e-3]]),
          T: (s) => 6e-3 * (1 - 0.5 * s),
          e: () => 25e-5,
          grind: 0.42
        });
        const gi = merge([g, tang(false, 6e-3)], false);
        sp.mesh(`steelMesh${i}`, rampUV(i === 3 ? forgeScale(gi, 0.3, 9) : gi, 1, 0, 0.32), look);
        if (i === 3) wrap(st, 6e-3, 0.011, -25e-4);
        if (i === 4) {
          const hs = roundShape([[-0.013, 0], [8e-3, 0], [0.01, 0.05], [8e-3, 0.1], [-0.013, 0.1], [-0.015, 0.05]], [8e-3, 8e-3, 0.02, 3e-3, 3e-3, 0.02], 4);
          st.add(toWorld(extrude(hs, 0.017, { bevel: 3e-3, curveSegs: 6 })), c.m("handle"));
          bx(st, 0.021, 0.014, 0.025, c.m("bolster"), [0, 0.1, -25e-4], 3e-3);
          for (const y of [0.028, 0.072]) st.add(alongX(cyl(32e-4, 0.0232, 10)), c.m("bolster"), { p: [-0.0116, y, -25e-4] });
        }
      }
      b.mark("grip", [0, 0.05, 0], gripRot([0, 1, 0], [0, 0, 1]));
      b.mark("heat", [0, 0.24, 0]);
      b.mark("tip", [0, 0.31, 0]);
    }
  },
  glassFurnace: {
    desc: "Glassblowing glory-hole furnace: steel drum on a firebrick plinth with a brick face ring and a glowing mouth facing +Z, a thick polished steel marver slab on its own frame (+X), a blowpipe resting in a yoke with the hot glass hanging past the marver edge; 1.3 x 1.8 x 1.6 m. Anchors gloryHole (+Z out), tip (pipe nose), gather; state gather: gather (small) / bubble (16 cm ball) / vase (20 cm) / none",
    category: "tools",
    tags: ["glass", "glassblowing", "furnace", "glory hole", "marver", "blowpipe", "studio", "kiln", "craft"],
    slots: { shell: "metal.brushed", band: "paint.accent", frame: "metal.dark", brick: "stone.brick", refractory: "stone.light", table: "metal.chrome", wood: "wood.mid", pipe: "metal.steel" },
    anchors: ["gloryHole", "tip", "gather"],
    heroScale: 1,
    budget: "large",
    states: {
      gather: {
        desc: "molten glass on the pipe: gather (small blob), bubble (blown 16 cm ball), vase (20 cm shaped), none",
        default: "gather",
        values: ["gather", "bubble", "vase", "none"],
        apply: (obj, v) => {
          for (const k of ["gather", "bubble", "vase"]) vis(obj, `glob:${k}`, v === k);
        }
      }
    },
    gallery: { bubble: { state: { gather: "bubble" } }, vase: { state: { gather: "vase" } } },
    build(c) {
      const b = c.b;
      const fx = -0.45;
      const cy = 0.95;
      const R = 0.34;
      const L = 0.56;
      const z0 = -0.3;
      const shell = c.m("shell");
      const frame = c.m("frame");
      const brick = c.m("brick");
      const pw = 0.8;
      const pd = L + 0.06;
      const ph = cy - R - 0.025;
      const pz = z0 + L / 2;
      b.add(rboxN(pw - 0.04, ph, pd - 0.04, 6e-3, 1, 1, 1), c.m("refractory"), { p: [fx, ph / 2, pz] });
      brickFace(b.at({ p: [fx, 0, pz] }), { w: pw, h: ph, y0: 0, along: "x", at: pd / 2 - 0.03, look: brick, seed: 5 });
      brickFace(b.at({ p: [fx, 0, pz] }), { w: pw, h: ph, y0: 0, along: "x", at: -pd / 2 + 0.03, look: brick, seed: 9 });
      for (const sx of [-1, 1]) brickFace(b.at({ p: [fx, 0, pz] }), { w: pd - 0.1, h: ph, y0: 0, along: "z", at: sx * (pw / 2 - 0.03), look: brick, seed: sx > 0 ? 13 : 17 });
      bx(b, pw + 0.02, 0.02, pd + 0.02, frame, [fx, ph + 0.01, pz], 5e-3);
      for (const zz of [z0 + 0.1, z0 + L - 0.1]) {
        const sad = extrude(roundShape([[-0.26, 0], [0.26, 0], [0.26, 0.05], [0.2, 0.05], [0, 5e-3], [-0.2, 0.05], [-0.26, 0.05]], 6e-3, 2), 0.05, { bevel: 4e-3 });
        b.add(sad, frame, { p: [fx, ph + 0.02, zz] });
      }
      const drum = b.at({ p: [fx, cy, z0], r: [PI / 2, 0, 0] });
      drum.add(lathe([[0, 0], [R - 0.02, 0], [R, 0.015], [R, L], [R - 0.018, L + 0.012], [0.21, L + 0.012]], 32, 40), shell);
      for (const y of [0.06, L - 0.12]) drum.add(torus(R + 4e-3, 0.012, 6, 36).rotateX(PI / 2), c.m("band"), { p: [0, y, 0] });
      const fr0 = 0.135;
      const fr1 = fr0 + 0.085;
      const bzp = z0 + 0.3;
      const byp = cy - 0.08;
      b.add(rod([fx - R - 0.3, byp, bzp], [fx - R + 0.02, byp, bzp], 0.026, 0.026, 14), frame);
      b.add(alongX(cyl(0.05, 0.016, 18)), frame, { p: [fx - R - 5e-3, byp, bzp] });
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * TAU;
        b.add(sphere(6e-3, 6, 4), "metal.brass", { p: [fx - R - 0.016, byp + Math.cos(a) * 0.038, bzp + Math.sin(a) * 0.038] });
      }
      bx(b, 0.09, 0.08, 0.08, frame, [fx - R - 0.2, byp, bzp], 0.012);
      b.add(rod([fx - R - 0.2, byp + 0.04, bzp], [fx - R - 0.2, byp + 0.1, bzp], 8e-3, 8e-3, 8), "metal.brass");
      b.add(torus(0.045, 6e-3, 6, 20).rotateX(PI / 2), "paint.accent", { p: [fx - R - 0.2, byp + 0.1, bzp] });
      for (let i = 0; i < 3; i++) b.add(rod([fx - R - 0.2, byp + 0.1, bzp], [fx - R - 0.2 + Math.cos(i * TAU / 3) * 0.045, byp + 0.1, bzp + Math.sin(i * TAU / 3) * 0.045], 4e-3, 4e-3, 5), "paint.accent");
      b.add(rod([fx - R - 0.3, byp, bzp], [fx - R - 0.3, 0.02, bzp], 0.024, 0.024, 12), frame);
      b.add(sphere(0.03, 10, 8), frame, { p: [fx - R - 0.3, byp, bzp] });
      b.add(cyl(0.06, 0.02, 14), frame, { p: [fx - R - 0.3, 0, bzp] });
      drum.add(lathe([[fr0 - 5e-3, L - 0.02], [fr1 - 0.01, L - 0.02], [fr1 - 0.01, L + 0.035], [fr0 - 5e-3, L + 0.035], [fr0 - 5e-3, L - 0.02]], 32, 40), c.m("refractory"));
      const nb = 16;
      for (let i = 0; i < nb; i++) {
        const a0 = i / nb * TAU + 0.025;
        const a1 = a0 + TAU / nb - 0.05;
        const vs = new Shape();
        vs.moveTo(Math.cos(a0) * fr0, Math.sin(a0) * fr0);
        vs.absarc(0, 0, fr1, a0, a1, false);
        vs.absarc(0, 0, fr0, a1, a0, true);
        vs.closePath();
        const g = extrude(vs, 0.056, { bevel: 2e-3, bevelSegs: 1, curveSegs: 3, deg: 0 });
        const f = 0.82 + c.rnd() * 0.3;
        tint(g, (x, y) => f * (1 - 0.25 * smooth(fr0 + 0.07, fr0, Math.hypot(x, y))));
        b.add(g, brick, { p: [fx, cy, z0 + L + 0.02] });
      }
      const throat = rampUV(lathe([[0.112, L + 0.05], [0.112, L - 0.06]], 28, 0), 1, L - 0.06, L + 0.05);
      drum.mesh(
        "gloryThroat",
        throat,
        new MeshStandardMaterial({
          color: 16777215,
          map: fnTex("throatA", 32, 1, (u) => rampRGB([[0, 16771232], [0.5, 14180384], [1, 4854278]], u)),
          emissive: 16777215,
          emissiveMap: fnTex("throatE", 32, 1, (u) => rampRGB([[0, 16773296], [0.35, 16752688], [0.75, 13122058], [1, 5246980]], u)),
          emissiveIntensity: 1.5,
          roughness: 0.9
        })
      );
      drum.add(rampUV(lathe([[0.114, 0], [0.09, -0.025], [0.05, -0.04], [0, -0.045]], 20, 60), 1, -0.045, 0), rampMat("throatBack", (u) => rampRGB([[0, 14708776], [1, 12599312]], u), (u) => rampRGB([[0, 16751152], [0.5, 15755800], [1, 13123596]], u), { e: 1, rough: 0.9 }), { p: [0, L - 0.06, 0] });
      drum.add(lathe([[0.14, L + 0.056], [0.134, L + 0.064], [0.118, L + 0.064], [0.112, L + 0.058], [0.112, L + 0.05]], 28, 50), M(15391940, "matte"));
      b.mark("gloryHole", [fx, cy, z0 + L + 0.06]);
      b.add(rod([fx + 0.12, cy + 0.12, z0], [fx + 0.12, cy + 0.12, z0 - 0.2], 0.03, 0.03, 12), frame);
      b.add(lathe([[0, 0], [0.045, 0], [0.045, 0.05], [0.03, 0.06], [0, 0.06]], 14, 40).rotateX(-PI / 2), frame, { p: [fx + 0.12, cy + 0.12, z0 - 0.2] });
      b.add(rod([fx + 0.12, cy + 0.12, z0 - 0.12], [fx + 0.12, cy + 0.2, z0 - 0.12], 8e-3, 8e-3, 8), "metal.brass");
      b.add(torus(0.035, 5e-3, 6, 18).rotateX(PI / 2), "metal.brass", { p: [fx + 0.12, cy + 0.2, z0 - 0.12] });
      for (let i = 0; i < 3; i++) b.add(rod([fx + 0.12, cy + 0.2, z0 - 0.12], [fx + 0.12 + Math.cos(i * TAU / 3) * 0.035, cy + 0.2, z0 - 0.12 + Math.sin(i * TAU / 3) * 0.035], 3e-3, 3e-3, 5), "metal.brass");
      rope(b, { pts: [[fx + 0.12, cy + 0.12, z0 - 0.26], [fx + 0.13, cy - 0.25, z0 - 0.29], [fx + 0.14, 0.03, z0 - 0.3], [fx + 0.24, 0.012, z0 - 0.3], [fx + 0.42, 0.012, z0 - 0.3]], r: 9e-3, look: "rubber.black" });
      const mx = 0.5;
      const mw = 0.44;
      const md = 0.82;
      const ft = 0.82;
      for (const sx of [-1, 1])
        for (const sz of [-1, 1]) bx(b, 0.04, ft, 0.04, frame, [mx + sx * (mw / 2 - 0.04), ft / 2, sz * (md / 2 - 0.05)], 6e-3);
      for (const sz of [-1, 1]) bx(b, mw - 0.06, 0.04, 0.035, frame, [mx, ft - 0.02, sz * (md / 2 - 0.05)], 6e-3);
      for (const sx of [-1, 1]) bx(b, 0.035, 0.04, md - 0.1, frame, [mx + sx * (mw / 2 - 0.04), ft - 0.02, 0], 6e-3);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cyl(0.018, 0.012, 10), "rubber.black", { p: [mx + sx * (mw / 2 - 0.04), ft, sz * (md / 2 - 0.05)] });
      const st = 0.07;
      const sy0 = ft + 0.012;
      const slabLook = c.overridden("table") ? c.m("table") : polishedMat(9212310, 0.42);
      b.add(rboxN(mw + 0.04, st, md + 0.04, 8e-3, 1, 1, 1), slabLook, { p: [mx, sy0 + st / 2, 0] });
      const mh = sy0 + st;
      const sh = rboxN(mw - 0.05, 0.025, md - 0.08, 5e-3, 1, 1, 6);
      grain(sh, { axis: "z", strength: 0.15, scale: 30 });
      b.add(sh, c.m("wood"), { p: [mx, 0.22, 0] });
      for (let i = 0; i < 3; i++) b.add(cyl(0.035 - i * 4e-3, 0.13 + i * 0.03, 12), "wood.dark", { p: [mx - 0.1 + i * 0.1, 0.2325, 0.2 - i * 0.15] });
      const pipeY = mh + 0.05;
      const yz = -0.72;
      b.add(cyl(0.12, 0.03, 16), frame, { p: [mx, 0, yz] });
      b.add(rod([mx, 0.03, yz], [mx, pipeY - 0.025, yz], 0.016, 0.016, 10), frame);
      for (const sx of [-1, 1]) b.add(rod([mx, pipeY - 0.03, yz], [mx + sx * 0.04, pipeY + 0.01, yz], 8e-3, 8e-3, 8), frame);
      b.add(alongX(cyl(0.012, 0.05, 12)), "rubber.black", { p: [mx - 0.025, pipeY - 0.024, yz] });
      const gz = 0.47;
      const pipe = c.m("pipe");
      b.add(rod([mx, pipeY, gz - 1.2], [mx, pipeY, gz - 0.04], 0.012, 0.012, 12), pipe);
      b.add(rod([mx, pipeY, gz - 0.12], [mx, pipeY, gz - 0.03], 0.014, 0.017, 12), "metal.brushed");
      b.add(rod([mx, pipeY, gz - 1.21], [mx, pipeY, gz - 1.16], 0.015, 0.013, 12), "metal.brass");
      const grip = grain(rod([mx, pipeY, gz - 1.12], [mx, pipeY, gz - 0.66], 0.019, 0.019, 12), { axis: "z", strength: 0.18, scale: 40 });
      b.add(grip, c.m("wood"));
      for (const z of [gz - 1.125, gz - 0.655]) b.add(rod([mx, pipeY, z - 5e-3], [mx, pipeY, z + 5e-3], 0.021, 0.021, 12), "metal.brass");
      b.mark("tip", [mx, pipeY, gz - 0.03], aim([0, 0, 1]));
      const hot = hotGlassMat();
      for (const [k, g] of hotGlassShapes()) b.part(`glob:${k}`, { p: [mx, pipeY, gz - 0.03] }).mesh(`glob${k}`, g.rotateX(PI / 2), hot);
      b.mark("gather", [mx, pipeY, gz + 0.03]);
    }
  },
  blowpipe: {
    desc: "Glassblower blowpipe, 1.45 m held upright: brass mouthpiece at the bottom, a long wooden grip sleeve with brass collars, 2.4 cm steel pipe and glowing hot glass at the nose (+Y; dark-red neck, orange body, yellow-hot end). Anchors grip, grip2, tip, gather; state gather: gather / bubble / vase / none",
    category: "tools",
    tags: ["glass", "glassblowing", "blowpipe", "gather", "craft"],
    slots: { pipe: "metal.steel", grip: "wood.mid", mouth: "metal.brass", nose: "metal.brushed" },
    anchors: ["grip", "grip2", "tip", "gather"],
    tool: { shape: "stick", forward: [0, 1, 0], twoHanded: "grip2" },
    heroScale: 1,
    states: {
      gather: {
        desc: "molten glass at the nose: gather, bubble, vase, none",
        default: "gather",
        values: ["gather", "bubble", "vase", "none"],
        apply: (obj, v) => {
          for (const k of ["gather", "bubble", "vase"]) vis(obj, `glob:${k}`, v === k);
        }
      }
    },
    gallery: { bubble: { state: { gather: "bubble" } }, vase: { state: { gather: "vase" } }, bare: { state: { gather: "none" } } },
    build(c) {
      const b = c.b;
      const L = 1.2;
      const rp = 0.012;
      b.add(lathe([[0, 0], [0.014, 0], [0.016, 0.02], [0.015, 0.05], [0.013, 0.06], [0, 0.06]], 14, 40), c.m("mouth"));
      b.add(cyl(rp, L - 0.1, 16), c.m("pipe"), { p: [0, 0.055, 0] });
      const sl0 = 0.1;
      const sl1 = 0.66;
      b.add(grain(lathe([[0, 0], [0.019, 4e-3], [0.02, 0.28], [0.019, sl1 - sl0 - 4e-3], [0, sl1 - sl0]], 16, 40), { axis: "y", strength: 0.18, scale: 40 }), c.m("grip"), { p: [0, sl0, 0] });
      for (const y of [sl0 - 5e-3, sl1 - 5e-3]) b.add(lathe([[0, 0], [0.0215, 0], [0.0225, 2e-3], [0.0225, 8e-3], [0.0215, 0.01], [0, 0.01]], 16, 40), c.m("mouth"), { p: [0, y, 0] });
      b.add(lathe([[0, 0], [rp, 0], [0.0145, 0.01], [0.017, 0.08], [0.013, 0.1], [75e-4, 0.1], [55e-4, 0.097], [0, 0.096]], 14, 40), c.m("nose"), { p: [0, L - 0.05, 0] });
      b.mark("grip", [0, 0.24, 0], gripRot([0, 1, 0], [0, 0, 1]));
      b.add(lathe([[0, 0], [0.0198, 0], [0.024, 3e-3], [0.0245, 0.012], [0.024, 0.021], [0.0198, 0.024], [0, 0.024]], 16, 50), "leather", { p: [0, 0.6, 0] });
      b.mark("grip2", [0, 0.56, 0], gripRot([0, 1, 0], [0, 0, 1]));
      b.mark("tip", [0, L + 0.05, 0], aim([0, 1, 0], [0, 0, 1]));
      const top = L + 0.05;
      const hot = hotGlassMat();
      for (const [k, g] of hotGlassShapes()) b.part(`glob:${k}`, { p: [0, top - 4e-3, 0] }).mesh(`glob${k}`, g, hot);
      b.mark("gather", [0, top + 0.05, 0]);
    }
  },
  watchMovement: {
    desc: "Open mechanical watch movement, 4.4 cm (heroScale 4): polished steel case ring with crown (+X), dark grey perlage plate, brass wheel train under brushed steel bridge plates with 4 mm ruby jewels in gold chatons, balance wheel with hairspring under a steel cock, blued hands. Anchors gearSocket0..4, spring, hands; states worn (rust-brown, tilted third wheel missing teeth), gears (0..5 installed), time (hours)",
    category: "lab",
    tags: ["watch", "watchmaker", "movement", "gears", "clockwork", "repair", "horology"],
    slots: { plate: "metal.dark", gear: "metal.brass", case: "metal.chrome", bridge: "metal.steel" },
    anchors: ["gearSocket0", "gearSocket1", "gearSocket2", "gearSocket3", "gearSocket4", "spring", "hands"],
    heroScale: 4,
    // shown at heroScale 4 (about 18 cm) on a repair bench, so it gets the medium budget
    budget: "medium",
    states: {
      worn: {
        desc: "the third wheel (gear2) is rust-brown, tilted and missing teeth",
        default: false,
        apply: (obj, v) => {
          vis(obj, "gear2Good", !v);
          vis(obj, "gear2Worn", !!v);
        }
      },
      gears: {
        desc: "how many wheels are installed (0..5, in socket order)",
        default: 5,
        range: [0, 5],
        apply: (obj, v) => {
          const n = Math.round(Number(v));
          for (let i = 0; i < 5; i++) vis(obj, `gear${i}`, i < n);
        }
      },
      time: {
        desc: "hours on the hands (0..12, fractional)",
        default: 10.17,
        range: [0, 12],
        apply: (obj, v) => {
          const h = Number(v);
          const hh = obj.getObjectByName("hourHand");
          const mm = obj.getObjectByName("minuteHand");
          if (hh) hh.rotation.y = -(h / 12) * TAU;
          if (mm) mm.rotation.y = -(h % 1) * TAU;
        }
      }
    },
    gallery: { worn: { state: { worn: true } } },
    build(c) {
      const b = c.b;
      const flat = (g) => g.rotateX(-PI / 2);
      const plateTop = 35e-4;
      const gearM = c.m("gear");
      const bridgeM = c.overridden("bridge") ? c.m("bridge") : M(9344414, "brushed");
      const ruby = M(13636654, "gem");
      const blue = M(1714786, "metal");
      const chaton = M(14200904, "gold");
      b.add(lathe([[0.0185, 0], [0.0222, 8e-4], [0.0222, 58e-4], [0.0204, 68e-4], [0.0185, 6e-3], [0.0185, 0]], 16, 40), c.m("case"));
      b.add(alongX(cyl(12e-4, 35e-4, 8)), c.m("case"), { p: [0.0215, 34e-4, 0] });
      b.add(alongX(lathe([[0, 0], [28e-4, 0], [3e-3, 6e-4], [3e-3, 34e-4], [26e-4, 4e-3], [0, 4e-3]], 8, 40)), c.m("case"), { p: [0.0248, 34e-4, 0] });
      const plate = lathe([[0, 8e-4], [0.0184, 8e-4], [0.0185, plateTop - 3e-4], [0.0181, plateTop], [0, plateTop]], 20, 40);
      tint(plate, (x, _y, z) => 0.85 + 0.3 * Math.abs(Math.sin(Math.hypot(x - 4e-3, z) * 1600)));
      b.add(plate, c.m("plate"));
      const gears = [
        { x: -75e-4, z: -35e-4, r: 72e-4, n: 14, y: 3e-4, t: 16e-4, spokes: 0 },
        { x: 0, z: 0, r: 58e-4, n: 14, y: 24e-4, t: 4e-4, spokes: 3 },
        { x: 58e-4, z: 62e-4, r: 46e-4, n: 12, y: 12e-4, t: 4e-4, spokes: 4 },
        { x: 12e-4, z: 0.0118, r: 4e-3, n: 10, y: 5e-4, t: 4e-4, spokes: 0 },
        { x: 98e-4, z: 18e-4, r: 3e-3, n: 8, y: 5e-4, t: 3e-4, spokes: 0 }
      ];
      gears.forEach((g, i) => {
        b.mark(`gearSocket${i}`, [g.x, plateTop, g.z]);
        const part = b.part(`gear${i}`, { p: [g.x, plateTop, g.z] });
        part.add(cyl(5e-4, g.y + g.t + 8e-4, 6), bridgeM);
        if (i === 0) {
          part.add(flat(gearGeo(g.n, g.r, 5e-4, { tooth: 5e-4 })), gearM, { p: [0, g.y + 3e-4, 0] });
          part.add(cyl(g.r - 6e-4, g.t, 14), gearM, { p: [0, g.y, 0] });
          part.add(cyl(34e-4, 4e-4, 10), bridgeM, { p: [0, g.y + g.t, 0] });
          part.add(cbox(48e-4, 3e-4, 5e-4, 1e-4), "ink", { p: [0, g.y + g.t + 4e-4, 0] });
        } else {
          const good = i === 2 ? part.part("gear2Good") : part;
          good.add(flat(gearGeo(g.n, g.r, g.t, { spokes: g.spokes })), gearM, { p: [0, g.y + g.t / 2, 0] });
          part.add(cyl(g.r * 0.24, 12e-4, 6), bridgeM, { p: [0, g.y - 4e-4, 0] });
        }
        if (i === 2) {
          const w = part.part("gear2Worn", { p: [0, g.y + g.t / 2 + 5e-4, 0], r: [0.12, 0, 0.08] });
          const wg = flat(gearGeo(g.n, g.r, g.t, { spokes: g.spokes, missing: [2, 3, 7] }));
          mottle(wg, 0.35, 2600, 31);
          w.add(wg, M(7221782, "matte"));
        }
      });
      const bridgeY = plateTop + 34e-4;
      const bridge = (pts, w) => {
        for (let i = 1; i < pts.length; i++) {
          const [ax, az] = pts[i - 1];
          const [ex, ez] = pts[i];
          const len = Math.hypot(ex - ax, ez - az);
          const g = cbox(len + w, 7e-4, w, w * 0.48);
          tint(g, (x, _y, z) => 0.88 + 0.2 * Math.abs(Math.sin(Math.hypot(x, z) * 2200)));
          b.add(g, bridgeM, { p: [(ax + ex) / 2, bridgeY + i * 2e-5, (az + ez) / 2], r: [0, -Math.atan2(ez - az, ex - ax), 0] });
        }
      };
      bridge([[-0.0165, -75e-4], [-75e-4, -35e-4]], 62e-4);
      bridge([[-0.0165, 65e-4], [0, 0], [12e-4, 0.0118], [-6e-3, 0.0158]], 46e-4);
      bridge([[98e-4, 18e-4], [0.0165, 55e-4]], 36e-4);
      for (const [x, z] of [[-0.0165, -75e-4], [-0.0165, 65e-4], [-6e-3, 0.0158], [0.0165, 55e-4]]) {
        b.add(cyl(9e-4, bridgeY - plateTop, 6), bridgeM, { p: [x, plateTop, z] });
        b.add(cyl(12e-4, 4e-4, 10), blue, { p: [x, bridgeY + 4e-4, z] });
        b.add(cbox(18e-4, 2e-4, 3e-4, 1e-4), "ink", { p: [x, bridgeY + 8e-4, z] });
      }
      const jewel = (x, y, z, r) => {
        b.add(torus(r + 4e-4, 3e-4, 3, 12).rotateX(PI / 2), chaton, { p: [x, y + 2e-4, z] });
        b.add(sphere(r, 8, 4).scale(1, 0.45, 1), ruby, { p: [x, y + 2e-4, z] });
      };
      for (const i of [1, 3, 4]) jewel(gears[i].x, bridgeY + 35e-5, gears[i].z, 2e-3);
      jewel(-75e-4, bridgeY + 35e-5, -35e-4, 22e-4);
      const bxp = 85e-4;
      const bzp = -95e-4;
      const by = plateTop + 16e-4;
      b.add(torus(56e-4, 55e-5, 4, 20).rotateX(PI / 2), gearM, { p: [bxp, by, bzp] });
      for (let k = 0; k < 3; k++) b.add(cbox(0.011, 3e-4, 7e-4, 1e-4), gearM, { p: [bxp, by, bzp], r: [0, k * PI / 3, 0] });
      const spiral = [];
      for (let k = 0; k <= 20; k++) {
        const t = k / 20;
        const a = t * 4 * TAU;
        const r = 8e-4 + t * 34e-4;
        spiral.push([bxp + Math.cos(a) * r, by + 6e-4, bzp + Math.sin(a) * r]);
      }
      b.add(tube(spiral, 15e-5, 18, 3), blue);
      b.mark("spring", [bxp, by + 6e-4, bzp]);
      const cock = roundShape([[-14e-4, -2e-3], [14e-4, -2e-3], [95e-4, 45e-4], [72e-4, 72e-4], [-17e-4, 2e-3]], [8e-4, 8e-4, 2e-3, 2e-3, 8e-4], 2);
      b.add(flat(extrude(cock, 7e-4, { bevel: 0, curveSegs: 3 })), bridgeM, { p: [bxp, by + 16e-4, bzp] });
      b.add(rod([bxp + 72e-4, plateTop, bzp - 55e-4], [bxp + 72e-4, by + 13e-4, bzp - 55e-4], 12e-4, 12e-4, 8), bridgeM);
      b.add(cyl(12e-4, 4e-4, 6), blue, { p: [bxp + 72e-4, by + 2e-3, bzp - 55e-4] });
      b.add(cyl(12e-4, 3e-4, 6), ruby, { p: [bxp, by + 19e-4, bzp] });
      const hy = bridgeY + 22e-4;
      b.add(cyl(7e-4, hy - plateTop + 6e-4, 8), bridgeM, { p: [0, plateTop, 0] });
      const hh = b.part("hourHand", { p: [0, hy, 0] });
      hh.add(flat(extrude(roundShape([[-4e-4, -12e-4], [4e-4, -12e-4], [28e-5, 85e-4], [0, 95e-4], [-28e-5, 85e-4]], 15e-5, 1), 2e-4, { bevel: 0, curveSegs: 2 })), blue);
      const mm = b.part("minuteHand", { p: [0, hy + 4e-4, 0] });
      mm.add(flat(extrude(roundShape([[-3e-4, -15e-4], [3e-4, -15e-4], [18e-5, 0.0135], [0, 0.0145], [-18e-5, 0.0135]], 1e-4, 1), 2e-4, { bevel: 0, curveSegs: 2 })), blue);
      b.add(cyl(9e-4, 4e-4, 10), blue, { p: [0, hy + 7e-4, 0] });
      b.mark("hands", [0, hy + 11e-4, 0]);
    }
  }
};
const WIRE_COLOURS = [14168618, 3108824, 15909424, 4173386, 15921386];
const devices = {
  bombDevice: {
    desc: "Puzzle bomb in an open hard case, 0.44 x 0.36 x 0.36 m: dynamite bundle, five 8 mm coloured wires fanned over 15 cm (cut states snip them with a 1 cm gap), red LED timer (green --:-- when defused), keypad and dial on a sloped panel, armed LED. Anchors wire0..4, keypad, key0..11, dial, timer; states cut0..cut4, armed, open",
    category: "game",
    tags: ["bomb", "defuse", "escape room", "puzzle", "timer", "wires", "dynamite", "keypad"],
    slots: { case: "plastic.dark", foam: "rubber.black", panel: "metal.dark", stick: "paint.primary", keys: "plastic.grey", trim: "paint.accent" },
    anchors: ["wire0", "wire1", "wire2", "wire3", "wire4", "keypad", "key0", "dial", "timer"],
    heroScale: 1.3,
    budget: "medium",
    states: {
      ...Object.fromEntries(
        [0, 1, 2, 3, 4].map((i) => [
          `cut${i}`,
          {
            desc: `wire ${i} cut (${["red", "blue", "yellow", "green", "white"][i]})`,
            default: false,
            apply: (obj, v) => {
              vis(obj, `wire${i}`, !v);
              vis(obj, `wire${i}Cut`, !!v);
            }
          }
        ])
      ),
      armed: {
        desc: "armed: red LED and red 04:59 countdown; defused: green LED and a green --:-- readout",
        default: true,
        apply: (obj, v) => {
          partLook(obj, "led", v ? "glow.bad" : "glow.ok");
          vis(obj, "timer", !!v);
          vis(obj, "timerSafe", !v);
        }
      },
      open: {
        desc: "case lid open 0..1",
        default: 1,
        range: [0, 1],
        apply: (obj, v) => {
          const l = obj.getObjectByName("lid");
          if (l) l.rotation.x = -1.9 * clamp(Number(v));
        }
      }
    },
    gallery: { defused: { state: { cut1: true, cut3: true, armed: false } } },
    build(c) {
      const b = c.b;
      const W = 0.44;
      const D = 0.32;
      const H = 0.1;
      const cs = c.m("case");
      bx(b, W, 0.015, D, cs, [0, 75e-4, 0], 6e-3);
      for (const sz of [-1, 1]) bx(b, W, H, 0.015, cs, [0, H / 2, sz * (D / 2 - 75e-4)], 6e-3);
      for (const sx of [-1, 1]) bx(b, 0.015, H, D - 0.02, cs, [sx * (W / 2 - 75e-4), H / 2, 0], 6e-3);
      for (const sx of [-1, 1]) {
        bx(b, 0.05, 0.03, 0.012, c.m("trim"), [sx * 0.13, H - 0.025, D / 2 + 4e-3], 4e-3);
        bx(b, 0.012, 0.05, 0.012, c.m("trim"), [sx * 0.2, H - 0.03, D / 2 + 2e-3], 4e-3);
      }
      const foam = c.overridden("foam") ? c.m("foam") : M(7633022, "cloth");
      const tray = M(4080200, "matte");
      b.add(cbox(W - 0.03, 0.012, D - 0.03, 3e-3), tray, { p: [0, 0.021, 0] });
      for (const sz of [-1, 1]) b.add(cbox(W - 0.032, H - 0.03, 4e-3, 12e-4), tray, { p: [0, 0.027 + (H - 0.03) / 2, sz * (D / 2 - 0.017)] });
      for (const sx of [-1, 1]) b.add(cbox(4e-3, H - 0.03, D - 0.04, 12e-4), tray, { p: [sx * (W / 2 - 0.017), 0.027 + (H - 0.03) / 2, 0] });
      const fl = 0.027;
      const lid = b.part("lid", { p: [0, H, -D / 2] });
      lid.add(rboxN(W, 0.01, D, 4e-3, 1, 1, 1), cs, { p: [0, 0.035, D / 2] });
      for (const sz of [-1, 1]) lid.add(cbox(W, 0.031, 0.014, 4e-3), cs, { p: [0, 0.0155, D / 2 + sz * (D / 2 - 7e-3)] });
      for (const sx of [-1, 1]) lid.add(cbox(0.014, 0.031, D - 0.026, 4e-3), cs, { p: [sx * (W / 2 - 7e-3), 0.0155, D / 2] });
      {
        const fg = rboxN(W - 0.03, 0.012, D - 0.03, 3e-3, 9, 1, 6);
        deform(fg, (v) => {
          if (v.y < 0) v.y -= 7e-3 * (0.5 + 0.5 * Math.sin(v.x * 120) * Math.sin(v.z * 120));
        });
        tint(fg, (x, _y, z) => 0.6 + 0.4 * (0.5 + 0.5 * Math.sin(x * 120) * Math.sin(z * 120)));
        lid.add(fg, foam, { p: [0, 0.024, D / 2] });
        lid.add(cbox(0.15, 2e-3, 0.1, 6e-4), "paper.white", { p: [0.07, 0.0105, D / 2 + 0.02] });
        lid.add(cbox(0.15, 22e-4, 0.022, 6e-4), "paint.primary", { p: [0.07, 0.0103, D / 2 + 0.059] });
        for (let i = 0; i < 4; i++) lid.add(cbox(0.11 - i % 2 * 0.03, 24e-4, 6e-3, 6e-4), "ink", { p: [0.06, 0.0101, D / 2 + 0.035 - i * 0.017] });
      }
      lid.add(rbox(0.12, 0.02, 0.03, 8e-3), cs, { p: [0, 0.045, D - 0.03] });
      for (const sx of [-1, 1]) b.add(alongX(cyl(8e-3, 0.05, 10)), "metal.steel", { p: [sx * 0.15 - 0.025, H, -D / 2] });
      const sx0 = -0.1;
      for (const [dy, dz] of [[0, -0.034], [0, 0], [0, 0.034], [0.029, -0.017], [0.029, 0.017]]) {
        b.add(alongX(cyl(0.0165, 0.17, 12)), c.m("stick"), { p: [sx0 - 0.085, fl + 0.017 + dy, dz - 0.02] });
        b.add(alongX(cyl(0.0105, 4e-3, 10)), "paper.kraft", { p: [sx0 + 0.085, fl + 0.017 + dy, dz - 0.02] });
      }
      for (const x of [-0.06, 0.06]) b.add(lathe([[0.058, -0.01], [0.062, 0], [0.058, 0.01]], 6, 0).rotateZ(-PI / 2), "rubber.black", { p: [sx0 + x, fl + 0.028, -0.02], s: [1, 0.68, 1] });
      const px = 0.105;
      const pw = 0.19;
      const prof = roundShape([[-0.13, 0], [0.13, 0], [0.13, 0.025], [-0.13, 0.095]], 4e-3, 2);
      b.add(extrude(prof, pw, { bevel: 3e-3 }).rotateY(-PI / 2), c.m("panel"), { p: [px, fl, 0] });
      const slope = Math.atan2(0.07, 0.26);
      const face = (z, x) => b.at({ p: [px + x, fl + 0.025 + (0.13 - z) * 0.07 / 0.26 + 3e-3, z], r: [-PI / 2 + slope, 0, 0] });
      const tf = face(-0.075, -0.015);
      tf.add(rbox(0.13, 0.05, 0.01, 4e-3), "plastic.dark", { p: [0, 0, 2e-3] });
      labelPlate(tf.at({ p: [0, 0, 75e-4] }), { w: 0.11, h: 0.036, text: "04:59", bg: "#120606", fg: "#ff3b2f", plate: false, name: "timer" });
      labelPlate(tf.at({ p: [0, 0, 76e-4] }), { w: 0.11, h: 0.036, text: "--:--", bg: "#04140a", fg: "#3dff7a", plate: false, name: "timerSafe" });
      const kf = face(0.05, -0.04);
      keypad(kf, { rows: 4, cols: 3, key: 0.014, look: c.m("keys"), base: "plastic.dark" });
      b.mark("keypad", kf.point([0, 0, 0.01]));
      const df = face(0.05, 0.05);
      dial(df, { r: 0.028, zones: [[0.75, 1, "glow.bad"]], needle: "paint.primary", name: "dialNeedle" });
      b.mark("dial", df.point([0, 0, 4e-3]));
      const lf = face(-0.075, 0.075);
      lf.add(cyl(8e-3, 4e-3, 12).rotateX(PI / 2), "metal.steel");
      lf.part("led").add(sphere(6e-3, 12, 8), "glow.bad", { p: [0, 0, 4e-3] });
      const tx = px - pw / 2 + 0.012;
      b.add(rbox(0.022, 0.018, 0.2, 3e-3), "plastic.white", { p: [tx, fl + 0.06, 0] });
      for (let i = 0; i < 5; i++) {
        const z = -0.076 + i * 0.038;
        const a = [tx, fl + 0.07, z];
        const e = [sx0 + 0.04, fl + 0.05, -0.02 + (i - 2) * 0.016];
        b.add(cyl(5e-3, 6e-3, 8), "metal.brass", { p: [tx, fl + 0.066, z] });
        const mid = [(a[0] + e[0]) / 2, fl + 0.13 + i % 2 * 0.02, (a[2] + e[2]) / 2 + (i - 2) * 0.012];
        const look = M(WIRE_COLOURS[i], "plastic");
        const path = [a, [a[0] - 0.02, a[1] + 0.035, a[2]], mid, [e[0] + 0.03, e[1] + 0.04, e[2]], e];
        const w = b.part(`wire${i}`, { p: mid });
        w.add(tube(path, 4e-3, 18, 6), look, { p: [-mid[0], -mid[1], -mid[2]] });
        const cut = b.part(`wire${i}Cut`);
        const curve = new CatmullRomCurve3(path.map((q) => new Vector3(...q)));
        const half = (t0, t1, flip) => {
          const out = [];
          for (let k = 0; k <= 12; k++) {
            const t = t0 + (t1 - t0) * k / 12;
            const q = curve.getPointAt(t);
            const near = 1 - Math.min(1, Math.abs(t - 0.5) / 0.12);
            out.push([q.x, q.y + flip * 6e-3 * near, q.z + flip * 5e-3 * near]);
          }
          return out;
        };
        const h1 = half(0, 0.488, 1);
        const h2 = half(0.512, 1, -1);
        cut.add(tube(h1, 4e-3, 9, 6), look);
        cut.add(tube(h2, 4e-3, 9, 6), look);
        for (const p of [h1[12], h2[0]]) cut.add(sphere(28e-4, 6, 4), "metal.copper", { p });
      }
      b.mark("timer", face(-0.075, -0.015).point([0, 0, 9e-3]));
    }
  },
  keypadReader: {
    desc: "Wall keypad / keycard access reader, 0.1 x 0.18 x 0.04 m (back on z = 0, y = 0 at its lower edge): gunmetal back plate, status screen with text (ENTER CODE / ACCESS GRANTED / ACCESS DENIED), 12 keys with printed legends (red C clear, green OK enter), card slot with glowing lip and a status lamp. Anchors key0..11 (key caps), display, slot (+Z out), status; state status: idle / granted / denied",
    category: "game",
    tags: ["keypad", "keycard", "access", "door", "code", "escape room", "security", "lock"],
    slots: { body: "metal.brushed", face: "plastic.dark", keys: "plastic.grey", accent: "paint.accent" },
    anchors: ["key0", "key11", "display", "slot", "status"],
    heroScale: 1.5,
    budget: "medium",
    states: {
      status: {
        desc: "lamp and screen colour: idle (cyan), granted (green), denied (red)",
        default: "idle",
        values: ["idle", "granted", "denied"],
        apply: (obj, v) => {
          const look = v === "granted" ? "glow.ok" : v === "denied" ? "glow.bad" : "glow.interact";
          partLook(obj, "status", look);
          const d = obj.getObjectByName("display");
          if (d) d.material = M(v === "granted" ? 3129178 : v === "denied" ? 14170674 : 8378623, "screen");
          for (const k of ["idle", "granted", "denied"]) vis(obj, `screen:${k}`, v === k);
        }
      }
    },
    gallery: { granted: { state: { status: "granted" } }, denied: { state: { status: "denied" }, theme: "lab" } },
    build(c) {
      const b = c.b;
      const W = 0.1;
      const H = 0.18;
      const D = 0.03;
      const pt = 0.01;
      bx(b, W + 0.014, H + 0.014, pt, M(7041659, "brushed"), [0, (H + 0.014) / 2, pt / 2], 4e-3);
      const y0 = 7e-3;
      bx(b, W + 2e-3, 8e-3, D + 2e-3, c.m("accent"), [0, y0 + H - 0.01, pt + D / 2], 3e-3);
      bx(b, W, H, D, c.m("body"), [0, H / 2 + y0, pt + D / 2], 8e-3);
      const fz = pt + D;
      bx(b, W - 0.014, H - 0.014, 4e-3, c.m("face"), [0, H / 2 + y0, fz], 3e-3);
      const f = b.at({ p: [0, y0, fz + 2e-3] });
      screenFace(f.at({ p: [-4e-3, 0.152, 1e-3] }), { w: 0.062, h: 0.026, bezel: 4e-3, look: "plastic.dark", name: "display" });
      const scr = [
        ["idle", "ENTER CODE\n_ _ _ _", "#0d2f3c", "#8fe6ff"],
        ["granted", "ACCESS\nGRANTED", "#0b3a1a", "#7dff9e"],
        ["denied", "ACCESS\nDENIED", "#3d0b0b", "#ff8a80"]
      ];
      for (const [k2, text, bg, fg] of scr) labelPlate(f.at({ p: [-4e-3, 0.152, 22e-4] }), { w: 0.06, h: 0.024, text, bg, fg, plate: false, name: `screen:${k2}` });
      f.part("status", { p: [0.036, 0.152, 3e-3] }).add(sphere(45e-4, 12, 8), "glow.interact");
      b.mark("display", f.point([-4e-3, 0.152, 3e-3]));
      const k = 0.019;
      for (let r = 0; r < 4; r++)
        for (let col = 0; col < 3; col++) {
          const i = r * 3 + col;
          const look = i === 9 ? M(14168618, "plastic") : i === 11 ? M(3124810, "plastic") : c.m("keys");
          const cap = button(f.at({ p: [(col - 1) * (k + 5e-3), 0.118 - r * (k + 4e-3), 0] }), { r: k / 2.6, look, base: "plastic.dark", ring: false, square: true, name: `key${i}` });
          const legend = i < 9 ? String(i + 1) : i === 9 ? "C" : i === 10 ? "0" : "OK";
          labelPlate(cap.at({ p: [0, 0, k / 2.6 * 0.45 + 2e-4] }), { w: 0.011, h: 0.011, text: legend, bg: look, fg: i === 9 || i === 11 ? "#ffffff" : "#1e1f24", plate: false, name: `legend${i}` });
        }
      bx(f, 0.074, 0.018, 0.014, c.m("body"), [0, 0.02, 6e-3], 4e-3);
      bx(f, 0.058, 3e-3, 4e-3, "ink", [0, 0.022, 0.0115], 1e-3);
      bx(f, 0.06, 22e-4, 3e-3, "glow.interact", [0, 0.0145, 0.0128], 8e-4);
      b.mark("slot", f.point([0, 0.022, 0.013]));
    }
  },
  keycard: {
    desc: "Access keycard, 54 x 86 mm held upright, faces +Z: white card with coloured header band, photo, gold chip and magnetic stripe on the back. Anchors grip (lower half), tip (top edge, insert end)",
    category: "game",
    tags: ["keycard", "card", "access", "badge", "escape room", "security"],
    slots: { card: "plastic.white", band: "paint.primary", chip: "metal.gold" },
    anchors: ["grip", "tip"],
    tool: { shape: "compact", forward: [0, 1, 0] },
    heroScale: 1.6,
    gallery: { blue: { slots: { band: "paint.secondary" } } },
    build(c) {
      const b = c.b;
      const w = 0.054;
      const h = 0.0856;
      const t = 56e-5;
      const slot = () => {
        const sp = new Path();
        const sw = 65e-4;
        const sh = 16e-4;
        const sy = h - 58e-4;
        sp.moveTo(-sw, sy - sh);
        sp.lineTo(-sw, sy + sh);
        sp.lineTo(sw, sy + sh);
        sp.lineTo(sw, sy - sh);
        sp.closePath();
        return sp;
      };
      const cardS = rrectShape(w, h, 35e-4, 0, h / 2);
      cardS.holes.push(slot());
      b.add(extrude(cardS, t, { bevel: 1e-4, bevelSegs: 1, curveSegs: 6 }), c.m("card"));
      const fz = t / 2 + 1e-4 + 5e-5;
      const decal = (sh, look, x, y, z, back = false) => {
        const g = new ShapeGeometry(sh, 6);
        g.deleteAttribute("uv");
        if (back) g.rotateY(PI);
        b.add(g, look, { p: [x, y, z] });
      };
      const bandS = rrectShape(w, 0.018, 35e-4, 0, h - 9e-3);
      const bS = new Shape();
      const r0 = 35e-4;
      bS.moveTo(-w / 2, h - 0.018);
      bS.lineTo(w / 2, h - 0.018);
      bS.lineTo(w / 2, h - r0);
      bS.absarc(w / 2 - r0, h - r0, r0, 0, PI / 2, false);
      bS.lineTo(-w / 2 + r0, h);
      bS.absarc(-w / 2 + r0, h - r0, r0, PI / 2, PI, false);
      bS.closePath();
      bS.holes.push(slot());
      void bandS;
      decal(bS, c.m("band"), 0, 0, fz);
      decal(rrectShape(0.016, 0.02, 12e-4, 0, 0), "plastic.grey", -0.014, 0.05, fz);
      const face = new Shape();
      face.absellipse(0, 0, 45e-4, 58e-4, 0, TAU, false, 0);
      decal(face, "skin.tan", -0.014, 0.052, fz + 3e-5);
      const shoulders = new Shape();
      shoulders.absellipse(0, 0, 72e-4, 4e-3, 0, PI, false, 0);
      decal(shoulders, "paint.dark", -0.014, 0.0401, fz + 3e-5);
      for (let i = 0; i < 3; i++) decal(rrectShape(0.024 - i * 6e-3, 22e-4, 6e-4, 0, 0), "ink", 8e-3 - i * 3e-3, 0.056 - i * 6e-3, fz);
      decal(rrectShape(0.011, 9e-3, 12e-4, 0, 0), c.m("chip"), -0.014, 0.024, fz);
      for (const dx of [-18e-4, 18e-4]) decal(rrectShape(5e-4, 74e-4, 0, 0, 0), "metal.dark", -0.014 + dx, 0.024, fz + 3e-5);
      decal(rrectShape(w - 1e-4, 9e-3, 0, 0, 0), "paint.dark", 0, 0.066, -fz, true);
      b.mark("grip", [0, 0.025, 0], gripRot([0, 1, 0], [0, 0, 1]));
      b.mark("tip", [0, h, 0]);
    }
  },
  laserMirror: {
    desc: "Laser-puzzle mirror on a turntable, 0.16 x 0.2 m: weighted puck base with a glowing rotate ring and arrows, knurled pivot knob, fork holding a polished light-blue mirror (round disc in a ring frame, or square variant) with a dark backing plate (normal +Z at angle 0). Anchors reflect (mirror centre, +Z = normal), pivot; state angle (degrees about Y)",
    category: "game",
    tags: ["mirror", "laser", "light", "beam", "reflect", "puzzle", "optics"],
    variants: ["round", "square"],
    slots: { base: "metal.dark", frame: "paint.accent", mirror: "metal.chrome", grip: "rubber.grip", back: "plastic.dark" },
    anchors: ["reflect", "pivot"],
    heroScale: 1.4,
    states: {
      angle: {
        desc: "mirror rotation about Y in degrees",
        default: 30,
        range: [-180, 180],
        apply: (obj, v) => {
          const m = obj.getObjectByName("mirror");
          if (m) m.rotation.y = Number(v) * PI / 180;
        }
      }
    },
    gallery: { square: { variant: "square" } },
    build(c) {
      const b = c.b;
      const sq = c.variant === "square";
      const face = c.overridden("mirror") ? c.m("mirror") : polishedMat(14084342, 0.05);
      b.add(lathe([[0, 0], [0.075, 0], [0.08, 6e-3], [0.08, 0.02], [0.074, 0.026], [0, 0.026]], 32, 40), c.m("base"));
      b.add(torus(0.08, 6e-3, 6, 32).rotateX(PI / 2), c.m("grip"), { p: [0, 0.013, 0] });
      b.add(torus(0.064, 25e-4, 5, 32).rotateX(PI / 2), "glow.interact", { p: [0, 0.0265, 0] });
      for (const s of [0, PI]) {
        b.add(torus(0.054, 2e-3, 4, 10, 0.9).rotateX(PI / 2).rotateY(s + 0.5), "glow.interact", { p: [0, 0.027, 0] });
        const tipA = s + 0.5;
        b.add(extrude(polyShape([[-5e-3, 0], [5e-3, 0], [0, 8e-3]]), 15e-4, { bevel: 0 }).rotateX(-PI / 2), "glow.interact", { p: [Math.cos(tipA) * 0.054, 0.0275, -Math.sin(tipA) * 0.054], r: [0, tipA + PI, 0] });
      }
      b.mark("pivot", [0, 0.026, 0]);
      const m = b.part("mirror", { p: [0, 0.026, 0] });
      const knob = lathe([[0, 0], [0.03, 0], [0.032, 4e-3], [0.032, 0.012], [0.028, 0.016], [0, 0.016]], 20, 40);
      tint(knob, (x, _y, z) => Math.sin(Math.atan2(z, x) * 24) > 0 ? 1 : 0.7);
      m.add(knob, c.m("frame"));
      m.add(extrude(polyShape([[-6e-3, 0], [6e-3, 0], [0, 0.011]]), 15e-4, { bevel: 0 }).rotateX(-PI / 2), "paint.white", { p: [0, 0.0168, 0.016] });
      for (const sx of [-1, 1]) m.add(rbox(0.012, 0.1, 0.016, 4e-3), c.m("base"), { p: [sx * 0.072, 0.066, 0] });
      m.add(rbox(0.156, 0.012, 0.016, 4e-3), c.m("base"), { p: [0, 0.022, 0] });
      const mc = 0.1;
      if (sq) {
        m.add(rbox(0.13, 0.13, 8e-3, 5e-3), c.m("frame"), { p: [0, mc, 1e-3] });
        m.add(rbox(0.122, 0.122, 6e-3, 4e-3), c.m("back"), { p: [0, mc, -6e-3] });
        m.add(rbox(0.114, 0.114, 3e-3, 2e-3), face, { p: [0, mc, 55e-4] });
      } else {
        m.add(faceZ(torus(0.06, 55e-4, 6, 32).rotateX(PI / 2)), c.m("frame"), { p: [0, mc, 3e-3] });
        m.add(faceZ(cyl(0.062, 8e-3, 32)), c.m("back"), { p: [0, mc, -8e-3] });
        m.add(faceZ(cyl(0.057, 4e-3, 32)), face, { p: [0, mc, 2e-3] });
      }
      m.add(faceZ(cyl(0.022, 6e-3, 20)), c.m("base"), { p: [0, mc, -0.014] });
      for (let k = 0; k < 4; k++) m.add(faceZ(cyl(3e-3, 2e-3, 8)), "metal.steel", { p: [Math.cos(k * PI / 2 + PI / 4) * 0.034, mc + Math.sin(k * PI / 2 + PI / 4) * 0.034, -95e-4] });
      for (const sx of [-1, 1]) m.add(alongX(cyl(6e-3, 0.012, 10)), "metal.steel", { p: [sx > 0 ? 0.066 : -0.078, mc, 0] });
      m.mark("reflect", [0, mc, 6e-3]);
    }
  },
  laserEmitter: {
    desc: "Laser-puzzle emitter, 0.15 x 0.17 x 0.25 m (+ beam): lab-white housing over a dark base with a hazard-striped yellow band, swivel base, lens barrel facing +Z with a ring that glows when on, status LED and a saturated red beam (hot core inside additive glow sleeves, 0.8 m) with a glow sprite at the lens; LED green on / red off. Anchors aim (lens, +Z), pivot; state on",
    category: "game",
    tags: ["laser", "emitter", "beam", "light", "puzzle", "optics", "projector"],
    slots: { body: "plastic.white", lower: "plastic.dark", stripe: "paint.accent", barrel: "metal.brushed", base: "metal.dark" },
    anchors: ["aim", "pivot"],
    heroScale: 1.4,
    params: { beam: "beam length in metres (default 0.8)" },
    states: {
      on: {
        desc: "laser firing: beam visible, lens, lens ring and LED lit",
        default: true,
        apply: (obj, v) => {
          vis(obj, "beam", !!v);
          partLook(obj, "lens", v ? M(16724016, "glow") : 3805200);
          partLook(obj, "lensRing", v ? M(16722474, "glow") : 2763310);
          partLook(obj, "led", v ? "glow.ok" : "glow.bad");
        }
      }
    },
    gallery: { off: { state: { on: false } } },
    build(c) {
      const root = c.b;
      const k = 1.3;
      const b = root.at({ s: k });
      b.add(lathe([[0, 0], [0.055, 0], [0.058, 6e-3], [0.055, 0.016], [0.02, 0.022], [0.02, 0.04], [0, 0.04]], 28, 40), c.m("base"));
      root.mark("pivot", [0, 0.04 * k, 0]);
      const hy = 0.085;
      bx(b, 0.088, 0.044, 0.148, c.m("lower"), [0, hy - 0.023, -0.01], 0.01);
      bx(b, 0.09, 0.05, 0.15, c.m("body"), [0, hy + 0.02, -0.01], 0.012);
      bx(b, 0.092, 0.016, 0.152, M(15909424, "plastic"), [0, hy - 6e-3, -0.01], 4e-3);
      for (let i = 0; i < 5; i++) bx(b, 7e-3, 0.022, 2e-3, "ink", [-0.034 + i * 0.017, hy - 6e-3, 0.067], 8e-4, [0, 0, 0.7]);
      for (const sx of [-1, 1]) for (let i = 0; i < 7; i++) bx(b, 2e-3, 0.022, 7e-3, "ink", [sx * 0.047, hy - 6e-3, -0.07 + i * 0.022], 8e-4, [0.7 * sx, 0, 0]);
      const bar = lathe([[0, 0], [0.026, 0], [0.026, 0.012], [0.02, 0.016], [0.02, 0.04], [0.024, 0.044], [0.024, 0.055], [0.016, 0.055], [0.016, 0.05], [0, 0.05]], 24, 40);
      b.add(faceZ(bar), c.m("barrel"), { p: [0, hy, 0.065] });
      b.part("lensRing", { p: [0, hy, 0.12] }).add(faceZ(torus(0.02, 35e-4, 8, 28).rotateX(-PI / 2)), M(16722474, "glow"));
      b.part("lens", { p: [0, hy, 0.115] }).add(faceZ(cyl(0.016, 3e-3, 18)), M(16724016, "glow"));
      b.part("led", { p: [0.03, hy + 0.046, -0.06] }).add(sphere(6e-3, 10, 8), "glow.ok");
      for (let i = 0; i < 4; i++) bx(b, 0.06, 4e-3, 6e-3, "plastic.grey", [0, hy + 0.0455, -0.03 - i * 0.014], 1e-3);
      const len = c.param("beam", 0.8);
      const beam = root.part("beam", { p: [0, hy * k, 0.118 * k] });
      beam.add(rod([0, 0, 0], [0, 0, len], 25e-4, 25e-4, 10), M(16734784, "glow"));
      beam.add(rod([0, 0, 0], [0, 0, len], 65e-4, 65e-4, 14), tintGlow(16716808, 0.55));
      beam.add(rod([0, 0, 0], [0, 0, len], 0.013, 0.013, 14), tintGlow(13632516, 0.22));
      halo(beam, "lensGlow", 16724e3, 0.075, [0, 0, 4e-3]);
      root.mark("aim", [0, hy * k, 0.12 * k]);
    }
  },
  laserTarget: {
    desc: "Laser-puzzle target / receiver, 0.16 x 0.23 m: sturdy stand with a U bracket holding a round bevelled receptor facing +Z; concentric rings and a crystal centre glow dim red until hit, then bright green. Anchors target (centre, +Z), pivot; state lit",
    category: "game",
    tags: ["laser", "target", "receiver", "sensor", "beam", "puzzle", "optics"],
    slots: { body: "metal.dark", face: "paint.white", crystal: "glass.tinted" },
    anchors: ["target", "pivot"],
    heroScale: 1.4,
    states: {
      lit: {
        desc: "beam received: every ring and the crystal bright green; unlit they glow dim red",
        default: false,
        apply: (obj, v) => {
          partLook(obj, "rings", v ? M(1366090, "glow") : M(9050642, "lit"));
          partLook(obj, "crystal", v ? M(3207280, "glow") : M(8006180, "gem"));
        }
      }
    },
    gallery: { lit: { state: { lit: true } } },
    build(c) {
      const b = c.b;
      const body = c.m("body");
      b.add(lathe([[0, 0], [0.06, 0], [0.062, 8e-3], [0.056, 0.018], [0.02, 0.022], [0, 0.022]], 28, 40), body);
      b.mark("pivot", [0, 0.022, 0]);
      b.add(rod([0, 0.02, 0], [0, 0.07, 0], 0.0165, 0.0165, 14), body);
      b.add(rbox(0.17, 0.012, 0.022, 4e-3), body, { p: [0, 0.07, -0.016] });
      for (const sx of [-1, 1]) {
        b.add(rbox(0.012, 0.09, 0.022, 4e-3), body, { p: [sx * 0.085, 0.11, -0.016] });
        b.add(alongX(cyl(8e-3, 8e-3, 12)), "metal.steel", { p: [sx > 0 ? 0.0755 : -0.0835, 0.15, -0.012] });
      }
      const cy = 0.15;
      b.add(faceZ(lathe([[0, -0.026], [0.062, -0.026], [0.072, -0.02], [0.076, -0.01], [0.076, 4e-3], [0, 4e-3]], 28, 40)), body, { p: [0, cy, 0] });
      b.add(faceZ(torus(0.07, 4e-3, 5, 32).rotateX(-PI / 2)), "metal.steel", { p: [0, cy, -0.021] });
      b.add(faceZ(cyl(0.022, 6e-3, 20)), body, { p: [0, cy, -0.032] });
      b.add(faceZ(cyl(0.064, 4e-3, 28)), c.m("face"), { p: [0, cy, 4e-3] });
      const rings = b.part("rings", { p: [0, cy, 0] });
      for (const [r, w] of [[0.052, 7e-3], [0.034, 7e-3], [0.0715, 45e-4]]) rings.add(faceZ(torus(r, w * 0.5, 6, 28).rotateX(-PI / 2)), M(9050642, "lit"), { p: [0, 0, r > 0.07 ? 6e-3 : 85e-4] });
      b.part("crystal", { p: [0, cy, 8e-3] }).add(faceZ(lathe([[0, 0], [0.016, 4e-3], [0.016, 0.011], [0, 0.024]], 6, 20)), M(8006180, "gem"));
      b.mark("target", [0, cy, 0.03]);
    }
  }
};
function landscape(u, v) {
  const mixc = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  let col = mixc([0.98, 0.86, 0.62], [0.42, 0.62, 0.86], clamp((v - 0.45) / 0.5));
  const sd = Math.hypot(u - 0.72, (v - 0.78) * 0.8);
  if (sd < 0.07) col = [1, 0.9, 0.55];
  const far = 0.5 + 0.06 * Math.sin(u * 9 + 1) + 0.04 * Math.sin(u * 23);
  if (v < far) col = mixc([0.45, 0.58, 0.66], [0.55, 0.66, 0.72], (v - 0.4) / 0.2);
  const near = 0.4 + 0.08 * Math.sin(u * 5 + 2.2);
  if (v < near) col = mixc([0.3, 0.5, 0.22], [0.52, 0.66, 0.3], v / 0.45);
  const river = Math.abs(u - (0.45 + 0.18 * Math.sin(v * 8))) < 0.03 + (0.4 - v) * 0.1;
  if (v < near - 0.02 && river) col = [0.5, 0.68, 0.82];
  const tr = Math.hypot((u - 0.2) * 1.3, v - 0.5);
  if (tr < 0.11) col = [0.18, 0.34, 0.16];
  if (Math.abs(u - 0.2) < 0.012 && v < 0.42 && v > 0.28) col = [0.32, 0.2, 0.12];
  return col;
}
function coinFind(b, look, lite = false) {
  const top = 28e-4;
  const FY = 18e-4;
  const prof = lite ? [[0, 0], [0.0128, 0], [0.013, 6e-4], [0.013, 22e-4], [0.0124, top], [0.0113, top], [0.0107, FY], [0, FY]] : [[0, 0], [0.0128, 0], [0.013, 6e-4], [0.013, 22e-4], [0.0124, top], [0.0113, top], [0.0107, FY], [98e-4, FY], [88e-4, FY], [76e-4, FY], [62e-4, FY], [46e-4, FY], [3e-3, FY], [14e-4, FY], [0, FY]];
  const g = lathe(prof, lite ? 14 : 36, 40);
  mottle(g, 0.14, 400, 5);
  const verd = (x, z) => smooth(0.5, 0.66, noise3(x * 520, z * 520, 2, 9) * 0.7 + noise3(x * 1500, z * 1500, 4, 9) * 0.3);
  tint(g, (x, y, z) => {
    if (y > FY + 1e-4 || Math.hypot(x, z) > 0.0126) return 1.28;
    if (y < FY - 1e-4) return 0.9;
    const k = verd(x, z) * (0.55 + 0.45 * smooth(6e-3, 0.0105, Math.hypot(x, z)));
    return mixRGB([0.66, 0.6, 0.58], [0.42, 0.98, 0.78], k);
  });
  b.add(g, look);
  if (lite) {
    b.add(ellipsoid(5e-3, 6e-4, 6e-3, 8, 4), look, { p: [0, 19e-4, 0] });
    return top;
  }
  const head = [[-3e-3, -78e-4], [3e-3, -78e-4], [34e-4, -42e-4], [52e-4, -16e-4], [54e-4, -4e-4], [66e-4, 12e-4], [49e-4, 21e-4], [51e-4, 36e-4], [36e-4, 64e-4], [0, 76e-4], [-42e-4, 6e-3], [-6e-3, 22e-4], [-55e-4, -18e-4], [-31e-4, -42e-4]];
  const C = [12e-4, -4e-4];
  const rho = (th) => {
    const dx = Math.cos(th);
    const dy = Math.sin(th);
    let best = 0;
    for (let i = 0; i < head.length; i++) {
      const [ax, ay] = head[i];
      const [bx2, by2] = head[(i + 1) % head.length];
      const ex = bx2 - ax;
      const ey = by2 - ay;
      const den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-12) continue;
      const t = ((ax - C[0]) * ey - (ay - C[1]) * ex) / den;
      const s2 = ((ax - C[0]) * dy - (ay - C[1]) * dx) / den;
      if (t > 0 && s2 >= 0 && s2 <= 1) best = Math.max(best, t);
    }
    return best;
  };
  const H = 62e-5;
  const gauss = (x, y, cx, cy, rx, ry) => Math.exp(-(((x - cx) / rx) ** 2) - ((y - cy) / ry) ** 2);
  const height = (x, y, v) => {
    let h = H * Math.pow(Math.max(0, 1 - v ** 3), 0.55);
    const hair = smooth(28e-4, 12e-4, x) * smooth(-22e-4, -2e-4, y);
    const rr = Math.hypot(x + 12e-4, y - 18e-4);
    h += hair * 24e-5 * (0.5 + 0.5 * Math.sin(rr * 4200 + Math.atan2(y - 18e-4, x + 12e-4) * 4)) * (1 - v * v);
    const band = Math.abs(Math.hypot(x + 18e-4, y + 4e-4) - 52e-4);
    if (y > -12e-4) h += 2e-4 * smooth(7e-4, 2e-4, band) * (0.6 + 0.4 * Math.sin(Math.atan2(y + 4e-4, x + 18e-4) * 22));
    h += 18e-5 * gauss(x, y, 28e-4, -8e-4, 16e-4, 14e-4);
    h += 2e-4 * gauss(x, y, 55e-4, 11e-4, 9e-4, 6e-4);
    h -= 26e-5 * gauss(x, y, 39e-4, 17e-4, 8e-4, 5e-4);
    h += 2e-4 * gauss(x, y, 4e-3, 17e-4, 45e-5, 22e-5);
    const er = Math.hypot(x + 3e-4, y - 3e-4);
    h += 2e-4 * Math.exp(-(((er - 7e-4) / 18e-5) ** 2));
    h -= 2e-4 * smooth(-52e-4, -74e-4, y);
    return Math.max(0, h);
  };
  const NU = 56;
  const NV = 9;
  const relief = surface(NU, NV, (u, v) => {
    const th = u * TAU;
    const r = v * rho(th);
    const x = C[0] + Math.cos(th) * r;
    const y = C[1] + Math.sin(th) * r;
    return [x, FY - 6e-5 + height(x, y, v), -y];
  }, { closedU: true, flip: true });
  let vi = 0;
  tint(relief, (x, yy, z) => {
    const h = (yy - FY) / H;
    const vv = Math.floor(vi++ / NU) / NV;
    const dome = H * Math.pow(Math.max(0, 1 - Math.min(1, vv) ** 3), 0.55);
    const rel = clamp((yy - FY + 6e-5 - dome) / 2e-4, -1, 1);
    const k = verd(x, z) * smooth(0.45, 0.1, h);
    const l = (1.05 + 0.25 * smooth(0.5, 1, h)) * (1 + 0.28 * rel);
    return mixRGB([l, l, l], [0.5, 1, 0.8], k);
  });
  b.add(relief, look, { p: [-4e-4, 0, 0] });
  for (let i = 0; i < 30; i++) {
    const a = i / 30 * TAU + 0.6;
    if (Math.sin(a) > 0.94) continue;
    b.add(tint(sphere(5e-4, 6, 3), () => 1.3), look, { p: [Math.cos(a) * 95e-4, FY - 2e-4, Math.sin(a) * 95e-4] });
  }
  return top;
}
function dropDegen(g) {
  const ix = g.getIndex();
  if (!ix) return g;
  const p = g.getAttribute("position");
  const a = new Vector3();
  const bb = new Vector3();
  const cc = new Vector3();
  const keep = [];
  for (let i = 0; i < ix.count; i += 3) {
    const i0 = ix.getX(i);
    const i1 = ix.getX(i + 1);
    const i2 = ix.getX(i + 2);
    a.fromBufferAttribute(p, i0);
    bb.fromBufferAttribute(p, i1).sub(a);
    cc.fromBufferAttribute(p, i2).sub(a);
    if (bb.cross(cc).lengthSq() > 1e-22) keep.push(i0, i1, i2);
  }
  g.setIndex(keep);
  return g;
}
function potShardFind(b, look, seed, scale = 1, lite = false) {
  let s0 = seed * 7919 + 13;
  const rnd = () => {
    s0 = s0 * 16807 % 2147483647;
    return s0 / 2147483647;
  };
  const X = 0.044 * scale;
  const K = 8;
  const topK = [];
  const botK = [];
  for (let k = 0; k <= K; k++) {
    const env = Math.pow(Math.sin(PI * (0.06 + 0.88 * (k / K))), 0.6);
    topK.push((5e-3 + 0.027 * env + (k % 2 ? -4e-3 : 2e-3) + (rnd() - 0.5) * 7e-3) * scale);
    botK.push(-(5e-3 + 0.021 * env + (k % 2 ? 2e-3 : -3e-3) + (rnd() - 0.5) * 7e-3) * scale);
  }
  const pl = (arr, x) => {
    const f = clamp(x / X * 0.5 + 0.5) * K;
    const i = Math.min(K - 1, Math.floor(f));
    return lerp(arr[i], arr[i + 1], f - i);
  };
  const ZONES = [[-0.0135, -0.0108], [-65e-4, 35e-4], [48e-4, 88e-4], [0.0122, 0.0146]];
  const rows = [-1, 1];
  const nUni = lite ? 3 : 8;
  for (let k = 1; k < nUni; k++) rows.push(lerp(-0.03, 0.034, k / nUni) * scale);
  if (!lite) for (const [lo, hi] of ZONES) rows.push((lo - 12e-5) * scale, (lo + 12e-5) * scale, (hi - 12e-5) * scale, (hi + 12e-5) * scale);
  rows.sort((p, q) => p - q);
  const NR = rows.length - 1;
  const nu = lite ? 10 : 26;
  const jag = (y) => (noise3(y / scale * 160, 1, 2, seed) - 0.5) * 7e-3 * scale;
  const xy = (i, j) => {
    const xi = -X + 2 * X * i / nu;
    const y = clamp(rows[j], pl(botK, xi), pl(topK, xi));
    return [xi + Math.sign(xi) * Math.pow(Math.abs(xi) / X, 4) * jag(y), y];
  };
  const R = 0.12 * scale;
  const Rv = 0.3 * scale;
  const t = 58e-4 * scale;
  const P = (x, y, off) => {
    const z = -(x * x) / (2 * R) - y * y / (2 * Rv);
    const n = new Vector3(x / R, y / Rv, 1).normalize();
    return [x + n.x * off, y + n.y * off, z + n.z * off];
  };
  const ij = (u, v) => [Math.round(u * nu), Math.round(v * NR)];
  const face = (off, flip) => surface(nu, NR, (u, v) => {
    const [i, j] = ij(u, v);
    const [x, y] = xy(i, j);
    return P(x, y, off);
  }, { flip });
  const bandK = (x, y) => {
    const yy = y / scale;
    for (const [lo, hi] of ZONES) if (yy > lo && yy < hi) return 0.11 + 0.05 * noise3(x / scale * 90, yy * 90, 4, seed);
    return 0.86;
  };
  const outer = face(t / 2, false);
  const inner = face(-t / 2, true);
  for (const [g, isOut] of [[outer, true], [inner, false]]) {
    const col = new Float32Array((nu + 1) * (NR + 1) * 3);
    for (let j = 0; j <= NR; j++)
      for (let i = 0; i <= nu; i++) {
        const [x, y] = xy(i, j);
        const n = 0.93 + 0.1 * noise3(x / scale * 130, y / scale * 130, isOut ? 1 : 3, seed);
        const k = isOut ? (lite ? 0.82 : bandK(x, y)) * n : n;
        const o = (j * (nu + 1) + i) * 3;
        col.set(isOut ? [k, k, k] : [1.1 * k, 0.98 * k, 0.8 * k], o);
      }
    g.setAttribute("color", new BufferAttribute(col, 3));
    dropDegen(g);
  }
  const loop = [];
  const push = (p) => {
    const q = loop[loop.length - 1];
    if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-7) loop.push(p);
  };
  for (let i = 0; i <= nu; i++) push(xy(i, 0));
  for (let j = 1; j <= NR; j++) push(xy(nu, j));
  for (let i = nu - 1; i >= 0; i--) push(xy(i, NR));
  for (let j = NR - 1; j >= 1; j--) push(xy(0, j));
  if (Math.hypot(loop[0][0] - loop[loop.length - 1][0], loop[0][1] - loop[loop.length - 1][1]) < 1e-7) loop.pop();
  const nL = loop.length;
  const edge = surface(nL, 2, (u, w) => {
    const k = Math.round(u * nL) % nL;
    const [x, y] = loop[k];
    if (Math.abs(w - 0.5) > 0.01) return P(x, y, lerp(t / 2, -t / 2, w));
    const a = loop[(k + nL - 1) % nL];
    const c = loop[(k + 1) % nL];
    const dx = c[0] - a[0];
    const dy = c[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    const bulge = 7e-4 * scale;
    return P(x + dy / l * bulge, y - dx / l * bulge, 0);
  }, { closedU: true, flip: true });
  tint(edge, () => [1.16, 1.04, 0.9]);
  const all = [outer, inner, edge];
  let minY = Infinity;
  let maxY = -Infinity;
  for (const geo of all) {
    geo.rotateX(-PI / 2).rotateY(0.35);
    geo.computeBoundingBox();
    minY = Math.min(minY, geo.boundingBox.min.y);
    maxY = Math.max(maxY, geo.boundingBox.max.y);
  }
  for (const geo of all) b.add(geo.translate(0, -minY, 0), look);
  return maxY - minY;
}
function arrowheadFind(b, look) {
  const L = 0.05;
  const W = [[0, 36e-4], [0.14, 4e-3], [0.17, 26e-4], [0.21, 26e-4], [0.24, 0.0145], [0.32, 0.0158], [0.55, 0.0125], [0.8, 66e-4], [1, 0]];
  const w = (s) => {
    for (let i = 1; i < W.length; i++) if (s <= W[i][0]) return lerp(W[i - 1][1], W[i][1], (s - W[i - 1][0]) / (W[i][0] - W[i - 1][0]));
    return 0;
  };
  const T = 42e-4;
  const AX = 44e-4;
  let sd = 77;
  const rnd = () => {
    sd = sd * 16807 % 2147483647;
    return sd / 2147483647;
  };
  const NU = 8;
  const NS = 14;
  const jit = [];
  for (let i = 0; i <= (NU + 1) * (NS + 1) * 2; i++) jit.push(rnd() - 0.5);
  const pt = (u, s, sign) => {
    const v = u * 2 - 1;
    const iu = Math.round(u * NU);
    const is = Math.round(s * NS);
    const edge = Math.abs(v) > 0.99 || s > 0.99;
    const prof = Math.pow(1 - Math.abs(v), 0.8) * (1 - 0.6 * s * s);
    const th = edge ? 0 : Math.max(4e-4, (T * prof + jit[(iu * (NS + 1) + is) * 2 + (sign > 0 ? 0 : 1)] * 13e-4 * prof) * (s < 0.21 ? 0.55 : 1));
    return [v * w(s), s * L, sign * th];
  };
  const topS = faceted(surface(NU, NS, (u, s) => pt(u, s, 1)));
  const botS = faceted(surface(NU, NS, (u, s) => pt(u, s, -1), { flip: true }));
  for (const g of [topS, botS]) {
    tint(g, (x, y) => noise3(x * 140, y * 140, 5, 2) > 0.58 ? [0.82, 0.8, 0.78] : 1.05);
    b.add(g.rotateX(PI / 2).translate(0, AX, -0.016), look);
  }
  const R = 38e-4;
  const z0 = -8e-3;
  const z1 = -0.088;
  const NA = 12;
  const NL = 10;
  const splint = (u) => 7e-3 * (0.5 + 0.5 * Math.sin(u * TAU * 3 + 1.3)) * (0.6 + 0.8 * hash3(Math.round(u * NA), 3, 1, 9));
  const shaft = surface(NA, NL, (u, v) => {
    const a = u * TAU;
    const k = Math.round(v * NL);
    let r = R;
    let z = lerp(z0 - 3e-3, z1, (k - 2) / (NL - 4));
    if (k === 0) [r, z] = [0, z0];
    else if (k === 1) [r, z] = [R * 0.75, z0 - 6e-4];
    else if (k === NL - 1) [r, z] = [R * 0.45, z1 - splint(u)];
    else if (k === NL) [r, z] = [0, z1 - 3e-3];
    else if (k === NL - 2) z = z1 - splint(u) * 0.4;
    return [Math.cos(a) * r, AX + Math.sin(a) * r, z];
  }, { closedU: true, flip: true });
  grain(shaft, { axis: "z", strength: 0.2, scale: 80 });
  b.add(shaft, "wood.mid");
  const wrap = [[0, -72e-4]];
  for (let i = 0; i <= 40; i++) {
    const z = lerp(-75e-4, -0.0215, i / 40);
    wrap.push([R + 6e-4 + 25e-5 * Math.sin(i / 40 * 9 * PI) ** 2, z]);
  }
  wrap.push([0, -0.0218]);
  const wg = lathe(wrap.map(([r, z]) => [r, -z]), 14, 0);
  wg.rotateX(-PI / 2).translate(0, AX, 0);
  b.add(mottle(wg, 0.12, 900, 4), M(11901550, "matte"));
  return AX * 2;
}
let WIRE_TEX = null;
function wireGridTex() {
  if (WIRE_TEX) return WIRE_TEX;
  const n = 16;
  const data = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const wire = i < 2 || j < 2;
      const o = (j * n + i) * 4;
      const k = wire ? i < 2 && j < 2 ? 255 : 220 : 0;
      data.set([k, k, k, wire ? 255 : 0], o);
    }
  const t = new DataTexture(data, n, n, RGBAFormat);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearFilter;
  t.needsUpdate = true;
  WIRE_TEX = t;
  return t;
}
const RESTORE = {
  grimyPainting: {
    desc: "Restoration painting on a studio easel, 0.9 x 1.65 m: 70 x 56 cm landscape oil on linen canvas in a gilded frame, dark stretcher bars behind, tilted back 10 degrees; grime 0..1 lays a translucent blotchy brown varnish film over the intact picture (cleaning reveals it). Anchors surface (canvas centre, +Z out), frame; state grime",
    category: "lab",
    tags: ["painting", "restoration", "museum", "easel", "art", "canvas", "frame", "clean"],
    slots: { frame: "metal.gold", inner: "wood.dark", easel: "wood.mid", canvas: "vc.matte" },
    anchors: ["surface", "frame"],
    heroScale: 1,
    states: {
      grime: {
        desc: "dirt / old varnish over the picture 0 (clean) .. 1 (filthy): blotchy dark brown-amber, heavier at the edges and corners",
        default: 0.85,
        range: [0, 1],
        apply: (obj, v) => {
          const m = obj.getObjectByName("grime");
          if (!m) return;
          const col = m.geometry.getAttribute("color");
          const mask = m.geometry.getAttribute("mask");
          if (!col || !mask) return;
          const k = clamp(Number(v));
          for (let i = 0; i < col.count; i++) col.setW(i, clamp(k * 1.15 * mask.getX(i)) * 0.92);
          col.needsUpdate = true;
          m.visible = k > 0.01;
        }
      }
    },
    gallery: { clean: { state: { grime: 0 } } },
    build(c) {
      const b = c.b;
      const legZ = (y) => 0.17 - 0.175 * y;
      const easel = c.m("easel");
      for (const sx of [-1, 1]) b.add(rod([sx * 0.3, 0, legZ(0)], [sx * 0.05, 1.6, legZ(1.6)], 0.016, 0.014, 8), easel);
      b.add(rod([0, 0, -0.5], [0, 1.5, legZ(1.5) - 0.02], 0.015, 0.013, 8), easel);
      bx(b, 0.6, 0.03, 0.025, easel, [0, 0.45, legZ(0.45) - 5e-3], 5e-3);
      bx(b, 0.9, 0.025, 0.065, easel, [0, 0.8, legZ(0.8) + 0.028], 6e-3);
      bx(b, 0.9, 0.03, 0.01, easel, [0, 0.82, legZ(0.8) + 0.058], 3e-3);
      const W = 0.7;
      const H = 0.56;
      const fw = 0.075;
      const fcy = 0.8 + 0.0125 + H / 2 + fw;
      bx(b, 0.12, 0.04, 0.05, easel, [0, fcy + H / 2 + fw + 0.01, legZ(fcy + H / 2 + fw) + 0.012], 6e-3, [-0.17, 0, 0]);
      const F = b.at({ p: [0, fcy, legZ(fcy) + 0.035], r: [-0.1745, 0, 0] });
      const outer = rrectShape(W + fw * 2, H + fw * 2, 8e-3);
      outer.holes.push(holePath([[-W / 2, -H / 2], [W / 2, -H / 2], [W / 2, H / 2], [-W / 2, H / 2]]));
      F.add(mottle(extrude(outer, 0.03, { bevel: 7e-3, bevelSegs: 2 }), 0.12, 40, 3), c.m("frame"));
      const bead = rrectShape(W + 0.03, H + 0.03, 4e-3);
      bead.holes.push(holePath([[-W / 2, -H / 2], [W / 2, -H / 2], [W / 2, H / 2], [-W / 2, H / 2]]));
      F.add(extrude(bead, 0.012, { bevel: 3e-3 }), c.m("inner"), { p: [0, 0, 0.012] });
      for (const sx of [-1, 1])
        for (const sy of [-1, 1]) F.add(sphere(0.02, 12, 8), c.m("frame"), { p: [sx * (W / 2 + fw * 0.5), sy * (H / 2 + fw * 0.5), 0.022], s: [1, 1, 0.45] });
      {
        const lin = rboxN(W + 0.01, H + 0.01, 6e-3, 2e-3, 30, 24, 1);
        tint(lin, (x, y) => 0.9 + 0.06 * Math.sin(x * 900) * Math.sin(y * 900) + 0.05 * noise3(x * 30, y * 30, 2, 4));
        F.add(lin, M(13483416, "cloth"), { p: [0, 0, -2e-3] });
      }
      const sw = 0.034;
      const sd = 0.016;
      const sz = -8e-3 - sd / 2;
      const str = (w, h, p, axis) => F.add(grain(rboxN(w, h, sd, 3e-3, axis === "x" ? 6 : 1, axis === "y" ? 6 : 1, 1), { axis, strength: 0.18, scale: 40 }), M(7228462, "satin"), { p });
      for (const sy of [-1, 1]) str(W - 4e-3, sw, [0, sy * (H / 2 - sw / 2 - 2e-3), sz], "x");
      for (const sx of [-1, 1]) str(sw, H - 2 * sw - 6e-3, [sx * (W / 2 - sw / 2 - 2e-3), 0, sz], "y");
      str(W - 2 * sw - 6e-3, sw * 0.8, [0, 0, sz - 1e-3], "x");
      str(sw * 0.8, H - 2 * sw - 6e-3, [0, 0, sz - 2e-3], "y");
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) F.add(extrude(polyShape([[0, 0], [0.03, 0], [0, 0.03]]), 4e-3, { bevel: 8e-4 }), M(5124894, "satin"), { p: [sx * (W / 2 - sw - 4e-3), sy * (H / 2 - sw - 4e-3), sz - sd / 2 - 2e-3], r: [0, 0, sx > 0 ? sy > 0 ? PI : PI / 2 : sy > 0 ? -PI / 2 : 0] });
      const g = new PlaneGeometry(W + 6e-3, H + 6e-3, 64, 52);
      const pos = g.getAttribute("position");
      const col = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const u = pos.getX(i) / W + 0.5;
        const v = pos.getY(i) / H + 0.5;
        const [r0, g0, b0] = landscape(u, v);
        const lum = 0.3 * r0 + 0.59 * g0 + 0.11 * b0;
        const r = clamp(lum + (r0 - lum) * 1.45);
        const gg2 = clamp(lum + (g0 - lum) * 1.45);
        const bb = clamp(lum + (b0 - lum) * 1.45);
        const n = 0.94 + 0.06 * noise3(u * 60, v * 60, 1, 3);
        col[i * 3] = r * n;
        col[i * 3 + 1] = gg2 * n;
        col[i * 3 + 2] = bb * n;
      }
      g.setAttribute("color", new BufferAttribute(col, 3));
      F.mesh("canvas", g, c.m("canvas"), { p: [0, 0, 2e-3] });
      const gg = new PlaneGeometry(W + 6e-3, H + 6e-3, 64, 52);
      const gp = gg.getAttribute("position");
      const gcol = new Float32Array(gp.count * 4);
      const gmask = new Float32Array(gp.count);
      for (let i = 0; i < gp.count; i++) {
        const x = gp.getX(i);
        const y = gp.getY(i);
        const blot = noise3(x * 6 + 2, y * 6, 0.3, 7) * 0.55 + noise3(x * 22, y * 22, 1.7, 8) * 0.3 + noise3(x * 60, y * 60, 2.9, 9) * 0.15;
        const drip = smooth(0.82, 0.95, noise3(x * 40, y * 3, 4.1, 10)) * smooth(-0.1, 0.25, y);
        const edge = Math.max(Math.abs(x) / (W / 2), Math.abs(y) / (H / 2));
        const corner = Math.abs(x) / (W / 2) * (Math.abs(y) / (H / 2));
        const speck = hash3(Math.round(x * 300), Math.round(y * 300), 3, 11) > 0.965 ? 0.5 : 0;
        gmask[i] = clamp(0.28 + 0.7 * smooth(0.42, 0.62, blot) + 0.4 * drip + 0.4 * smooth(0.6, 1, edge) + 0.35 * corner + speck);
        const amber = mixRGB([0.42, 0.3, 0.1], [0.12, 0.07, 0.025], clamp(smooth(0.4, 0.66, blot) + drip + speck));
        gcol.set([amber[0], amber[1], amber[2], 0], i * 4);
      }
      gg.setAttribute("color", new BufferAttribute(gcol, 4));
      gg.setAttribute("mask", new BufferAttribute(gmask, 1));
      const gm = new MeshStandardMaterial({ color: 16777215, vertexColors: true, transparent: true, depthWrite: false, roughness: 0.35, metalness: 0 });
      gm.name = "grimeFilm";
      F.mesh("grime", gg, gm, { p: [0, 0, 32e-4] });
      F.mark("surface", [0, 0, 3e-3]);
      F.mark("frame", [0, -H / 2 - fw, 0]);
    }
  },
  crackedVase: {
    desc: "Cracked Greek amphora for restoration, 0.46 m: terracotta with black-figure bands and two handles, an unglazed pale foot ring, three dark 3 mm crack grooves spread round the pot and a chip missing under the rim; repaired turns the cracks into raised gold kintsugi seams. Anchors crack0..2 (seam midpoints, +Z out of the surface; seams are parts seam0..2), inside, rim; state repaired",
    category: "lab",
    tags: ["vase", "amphora", "restoration", "museum", "crack", "kintsugi", "pottery", "antique"],
    slots: { clay: "ceramic.terracotta", crack: "ink", gold: "metal.gold" },
    anchors: ["crack0", "crack1", "crack2", "inside", "rim"],
    heroScale: 1.2,
    budget: "medium",
    states: {
      repaired: {
        desc: "cracks filled with bright gold (kintsugi, 4 mm lines) instead of dark recessed seams, the rim chip filled with gold",
        default: false,
        apply: (obj, v) => {
          for (let i = 0; i < 3; i++) {
            partLook(obj, `seam${i}`, v ? kintsugiMat() : 722693);
            partLook(obj, `groove${i}`, v ? kintsugiMat() : 3019788);
          }
          partLook(obj, "chip", v ? kintsugiMat() : M(2758158, "matte"));
          partLook(obj, "chipLip", v ? kintsugiMat() : M(14856330, "matte"));
        }
      }
    },
    gallery: { repaired: { state: { repaired: true } } },
    build(c) {
      const b = c.b;
      const h = 0.46;
      const r = 0.15;
      const decor = (_x, y) => {
        const t = y / h;
        if (t > 0.82) return 0.2;
        if (t > 0.27 && t < 0.31) return 0.2;
        if (t < 0.05) return 1.4;
        if (t < 0.105) return 0.2;
        return 1;
      };
      const v = vessel(b, {
        profile: [[0.3, 0], [0.36, 0.03], [0.4, 0.06, 1], [0.5, 0.12], [0.86, 0.36], [1, 0.52], [0.92, 0.66], [0.52, 0.8], [0.3, 0.85], [0.26, 0.94], [0.34, 1]],
        h,
        r,
        wall: 8e-3,
        lip: "roll",
        look: c.m("clay"),
        tint: decor,
        seg: 20
      });
      const KEY = ["XXXXXX", "X.....", "X.XXX.", "X...X.", "XXXXX."];
      const per = 6;
      const nper = 14;
      const cols = per * nper;
      const rows = 9;
      const y0 = h * 0.625;
      const y1 = h * 0.715;
      const dark = (i, j) => {
        if (j === 0 || j === rows - 1) return true;
        if (j === 1 || j === rows - 2) return false;
        return KEY[j - 2][i % per] === "X";
      };
      b.add(
        surface(
          cols,
          rows,
          (u, w) => {
            const y = lerp(y0, y1, w);
            const rr = v.outerR(y) + 4e-4;
            const a = u * TAU;
            return [Math.sin(a) * rr, y, Math.cos(a) * rr];
          },
          { closedU: true, keep: dark }
        ),
        M(2234902, "ceramic")
      );
      for (const sx of [-1, 1]) {
        const y02 = h * 0.64;
        const y12 = h * 0.87;
        b.add(
          sweep(
            [
              [sx * (v.outerR(y02) - 6e-3), y02, 0],
              [sx * (v.outerR(y02) + 0.035), y02 + 0.05, 0],
              [sx * (v.outerR(y12) + 0.06), y12 + 0.02, 0],
              [sx * (v.outerR(y12) + 0.025), y12 + 0.03, 0],
              [sx * (v.outerR(y12) - 4e-3), y12 + 5e-3, 0]
            ],
            () => [0.011, 7e-3],
            { seg: 20, radial: 8, up: [0, 0, 1] }
          ),
          c.m("clay")
        );
      }
      const cracks = [
        [0.15, 0.2, 0.42, 0.6],
        [2.3, 0.14, 2.05, 0.5],
        [-2, 0.36, -2.4, 0.76]
      ];
      const crackPts = (a0, t0, a1, t1, n, ph) => {
        const pts = [];
        for (let k = 0; k <= n; k++) {
          const t = k / n;
          const a = lerp(a0, a1, t) + (k % 2 ? 0.045 : -0.045) * Math.sin(k * 2.1 + ph);
          const y = lerp(t0, t1, t) * h;
          const rr = v.outerR(y) + 2e-4;
          pts.push([Math.sin(a) * rr, y, Math.cos(a) * rr]);
        }
        return pts;
      };
      cracks.forEach(([a0, t0, a1, t1], i) => {
        const pts = crackPts(a0, t0, a1, t1, 9, i);
        const tb = lerp(t0, t1, 0.55);
        const ab = lerp(a0, a1, 0.55);
        const br = crackPts(ab, tb, ab + (i % 2 ? -0.28 : 0.28), tb + 0.1, 4, i + 3);
        const seam = b.part(`seam${i}`);
        seam.add(tube(pts, 16e-4, 22, 5), 722693);
        seam.add(tube(br, 12e-4, 10, 5), 722693);
        const groove = b.part(`groove${i}`);
        groove.add(tube(pts.map(([x, y, z]) => [x * 0.995, y, z * 0.995]), 27e-4, 22, 5), 3019788);
        groove.add(tube(br.map(([x, y, z]) => [x * 0.995, y, z * 0.995]), 2e-3, 10, 5), 3019788);
        const mid = pts[5];
        b.mark(`crack${i}`, mid, aim([mid[0], 0, mid[2]]));
      });
      {
        const ca = 0.55;
        const cy = h * 0.915;
        const rho = (al) => 0.014 + 4e-3 * Math.sin(al * 3 + 1) + 3e-3 * Math.sin(al * 7);
        const onPot = (al, rr, off) => {
          const y = cy + Math.sin(al) * rr * 0.8;
          const R0 = v.outerR(y);
          const a = ca + Math.cos(al) * rr / R0;
          return [Math.sin(a) * (R0 + off), y, Math.cos(a) * (R0 + off)];
        };
        const hole = surface(24, 3, (u, k) => onPot(u * TAU, k * rho(u * TAU), 12e-4 - 4e-4 * k), { closedU: true, flip: true });
        b.part("chip").add(faceted(hole), M(2758158, "matte"));
        const lip = surface(24, 1, (u, k) => onPot(u * TAU, rho(u * TAU) * (1 + 0.28 * k), 8e-4 + 4e-4 * k), { closedU: true, flip: true });
        b.part("chipLip").add(faceted(lip), M(14856330, "matte"));
      }
    }
  },
  brokenBust: {
    desc: "Broken marble bust for restoration, 0.7 m on a dark plinth: one sculpted chest-and-shoulders form (broad level shoulders, chest planes, collarbones) on a round socle with toga folds and a draped sash, tapered neck stump with a jagged break, classical head (brow ridge, ears, close curly hair, straight nose) knocked off and lying on the plinth beside chips, plus a loose nose; pieces snap back to their sockets. Anchors socket0 (neck), socket1 (nose, on the head), pivot; state assembled (0 broken, 1 head on, 2 head + nose)",
    category: "lab",
    tags: ["statue", "bust", "marble", "restoration", "museum", "sculpture", "classical", "broken"],
    slots: { marble: "stone.marble", plinth: "stone.dark", break: "stone.light", plaque: "metal.brass" },
    anchors: ["socket0", "socket1", "pivot"],
    heroScale: 1,
    ao: 0.5,
    states: {
      assembled: {
        desc: "restoration progress: 0 head and nose loose, 1 head on, 2 head and nose on",
        default: 0,
        range: [0, 2],
        apply: (obj, v) => placeParts(obj, "piece", Math.round(Number(v)))
      }
    },
    gallery: { restored: { state: { assembled: 2 } } },
    build(c) {
      const b = c.b;
      const marble = c.m("marble");
      const brk = c.overridden("break") ? c.m("break") : M(9734780, "flat");
      const warm = (g, seed = 1) => tint(g, (x, y, z) => {
        const n = noise3(x * 30, y * 30, z * 30, seed);
        const vein = Math.abs(Math.sin((x + y * 0.6) * 70 + n * 6)) < 0.06 ? 0.86 : 1;
        const f = (0.93 + 0.08 * n) * vein;
        return [f, f * 0.965, f * 0.9];
      });
      const PW = 0.46;
      const PD = 0.5;
      const PZ = 0.04;
      bx(b, PW - 0.02, 0.12, PD - 0.02, c.m("plinth"), [0, 0.06, PZ], 0.01);
      {
        const tp = rbox(PW, 0.02, PD, 6e-3);
        tint(tp, (_x, y) => y > 6e-3 ? 1.75 : 1);
        b.add(tp, c.m("plinth"), { p: [0, 0.13, PZ] });
      }
      labelPlate(b.at({ p: [0, 0.06, PZ + PD / 2 - 8e-3] }), { w: 0.12, h: 0.03, text: "AVGVSTVS", bg: "#c9a24a", fg: "#2a1e0e", plate: c.m("plaque"), t: 2e-3 });
      const top = 0.14;
      b.add(warm(lathe([[0, 0], [0.085, 0], [0.085, 0.015], [0.06, 0.03], [0.045, 0.06], [0.06, 0.075], [0, 0.075]], 28, 40)), marble, { p: [0, top, -0.02] });
      b.mark("pivot", [0, top, 0]);
      const ty = top + 0.075;
      const tz = -0.02;
      const ROWS = [
        [0, 0.05, 0.04],
        [6e-3, 0.11, 0.056],
        [0.04, 0.13, 0.068],
        [0.1, 0.148, 0.078],
        [0.16, 0.178, 0.08],
        [0.2, 0.205, 0.075],
        [0.222, 0.2, 0.068],
        [0.232, 0.17, 0.062],
        [0.239, 0.12, 0.056],
        [0.246, 0.075, 0.05],
        [0.256, 0.048, 0.044],
        [0.268, 2e-3, 2e-3]
      ];
      const row = (y) => {
        for (let i = 1; i < ROWS.length; i++) {
          if (y <= ROWS[i][0]) {
            const t = smooth(0, 1, (y - ROWS[i - 1][0]) / (ROWS[i][0] - ROWS[i - 1][0]));
            return [lerp(ROWS[i - 1][1], ROWS[i][1], t), lerp(ROWS[i - 1][2], ROWS[i][2], t)];
          }
        }
        return [ROWS[ROWS.length - 1][1], ROWS[ROWS.length - 1][2]];
      };
      const torsoPt = (th, y, off = 0) => {
        const [a, d] = row(y);
        const cs = Math.cos(th);
        const sn = Math.sin(th);
        const e = 2 / 2.7;
        let x = (a + off) * Math.sign(cs) * Math.abs(cs) ** e;
        let z = (d + off) * Math.sign(sn) * Math.abs(sn) ** e * (sn > 0 ? 1.08 : 0.86);
        if (sn > 0) {
          z += 0.014 * Math.exp(-(((Math.abs(x) - 0.065) / 0.045) ** 2)) * Math.exp(-(((y - 0.165) / 0.04) ** 2)) * sn;
          z -= 5e-3 * Math.exp(-((x / 0.012) ** 2)) * smooth(0.08, 0.2, y) * sn;
          z += 6e-3 * Math.exp(-(((y - (0.228 - Math.abs(x) * 0.08)) / 8e-3) ** 2)) * smooth(0.02, 0.05, Math.abs(x)) * smooth(0.14, 0.1, Math.abs(x)) * sn;
          if (x < -0.01 && y < 0.21) {
            const k = 1 + 0.035 * Math.sin(x * 95 + y * 55) * smooth(-0.01, -0.06, x);
            x *= k;
            z *= k;
          }
        }
        return [x * 0.8, ty + y, tz + z];
      };
      const torso = surface(32, 28, (u, v) => torsoPt(u * TAU, v * 0.268), { closedU: true, flip: true });
      b.add(warm(torso, 2), marble);
      const sash = surface(4, 26, (u, v) => {
        const w = (u - 0.5) * 2;
        const y = lerp(0.218, 0.04, v) + w * 0.02;
        const th = lerp(2.3, 0.62, v) + w * 0.1;
        return torsoPt(th, y, 4e-3 + 3e-3 * Math.abs(w) + 2e-3 * Math.sin(v * 9));
      }, { flip: true });
      b.add(warm(sash, 3), doubleSided(c.slot("marble")));
      const neckY = ty + 0.25;
      const jag = (u) => 5e-3 * Math.sin(u * TAU * 3 + 1) + 3e-3 * Math.sin(u * TAU * 7 + 2) + 15e-4 * Math.sin(u * TAU * 13);
      const nb = neckY - 0.012;
      const nTop = 0.045;
      const neckR = (t) => lerp(0.043, 0.032, smooth(0, 1, t));
      const stump = surface(24, 4, (u, k) => {
        const a = u * TAU;
        const y = k * (nTop + jag(u) * k);
        const r = neckR(y / 0.07);
        return [Math.sin(a) * r, nb + y, -0.02 + Math.cos(a) * r];
      }, { closedU: true });
      b.add(warm(stump), marble);
      const breakFace = (y0, rr, down, seed) => {
        const g = surface(24, 3, (u, k) => {
          const a = u * TAU;
          const r = rr * 0.97 * (1 - k * 0.999);
          return [Math.sin(a) * r, y0 + jag(u) * (1 - k * 0.6) + (down ? -1 : 1) * 2e-3 * k * noise3(u * 9, k * 3, 1, seed), -0.02 + Math.cos(a) * r];
        }, { closedU: true, flip: down });
        return faceted(g);
      };
      const rTop = neckR(nTop / 0.07);
      b.add(breakFace(nb + nTop - 4e-4, rTop, false, 3), brk);
      const sock = nb + nTop;
      b.mark("socket0", [0, sock, -0.02]);
      const hb = 0.02;
      const hp = b.part("piece0", { p: [0, sock - hb, 0] });
      homeAway(hp, [0, sock - hb, 0, 0, 0, 0], [0.03, top + 0.06, 0.155, 0, 0, PI / 2]);
      const hneck = surface(24, 3, (u, k) => {
        const a = u * TAU;
        const y0 = hb + jag(u);
        const y = lerp(y0, 0.06, k);
        const r = lerp(rTop, 0.031, k);
        return [Math.sin(a) * r, y, -0.02 + Math.cos(a) * r];
      }, { closedU: true });
      hp.add(warm(hneck), marble);
      hp.add(breakFace(hb + 4e-4, rTop, true, 5), brk);
      const H0 = [0, 0, -0.02];
      const HS = 1.16;
      const hadd = (g, look, p, s) => hp.add(g.scale(HS, HS, HS), look, { p: [p[0] * HS + H0[0], 0.06 + (p[1] - 0.06) * HS + H0[1], p[2] * HS + H0[2]], s });
      const hpt = (x, y, z) => [x * HS, 0.06 + (y - 0.06) * HS, z * HS];
      hadd(warm(ellipsoid(0.066, 0.085, 0.078, 18, 12)), marble, [0, 0.125, -5e-3]);
      hadd(warm(ellipsoid(0.05, 0.052, 0.056, 14, 10)), marble, [0, 0.085, 0.022]);
      hadd(warm(ellipsoid(0.02, 0.014, 0.014, 10, 8)), marble, [0, 0.052, 0.058]);
      hadd(warm(ellipsoid(0.047, 9e-3, 0.014, 14, 8)), marble, [0, 0.139, 0.063]);
      for (const sx of [-1, 1]) {
        hadd(warm(ellipsoid(0.0105, 55e-4, 6e-3, 10, 6)), marble, [sx * 0.024, 0.123, 0.068]);
        hadd(warm(ellipsoid(0.013, 35e-4, 65e-4, 10, 5)), marble, [sx * 0.024, 0.1285, 0.0695], [1, 1, 1]);
        hadd(warm(ellipsoid(0.016, 0.011, 0.01, 8, 6)), marble, [sx * 0.035, 0.104, 0.062]);
        hadd(warm(ellipsoid(0.011, 0.024, 0.017, 10, 8)), marble, [sx * 0.064, 0.113, 0]);
        hadd(ellipsoid(4e-3, 0.012, 6e-3, 6, 4), M(12103326, "satin"), [sx * 0.072, 0.113, 4e-3]);
      }
      hadd(warm(ellipsoid(0.014, 38e-4, 6e-3, 10, 6)), marble, [0, 0.0755, 0.074]);
      hadd(warm(ellipsoid(0.012, 45e-4, 65e-4, 10, 6)), marble, [0, 0.068, 0.072]);
      hadd(warm(ellipsoid(0.014, 0.011, 0.01, 10, 6)), marble, [0, 0.052, 0.066]);
      const minPh = (al) => lerp(-0.55, 0.62, smooth(-0.55, 0.55, Math.cos(al)));
      const cap = surface(48, 16, (u, v) => {
        const al = u * TAU;
        const ph = lerp(minPh(al) - 0.05, PI / 2, v);
        const bump = Math.sqrt(Math.abs(Math.sin(al * 19) * Math.sin(ph * 13 + al * 2)));
        const sc = 1.008 + (0.06 * bump + 0.01) * smooth(0, 0.05, v);
        return [Math.cos(ph) * Math.sin(al) * 0.066 * sc, 0.125 + Math.sin(ph) * 0.085 * sc, -5e-3 + Math.cos(ph) * Math.cos(al) * 0.078 * sc];
      }, { closedU: true });
      hadd(warm(faceted(cap), 4), marble, [0, 0, 0]);
      hadd(faceted(blob([8e-3, 0.013, 3e-3], { seed: 8, amp: 0.2, detail: 1 })), brk, [0, 0.112, 0.07]);
      const ns = hpt(0, 0.112, 0.072);
      hp.mark("socket1", [ns[0], ns[1], ns[2] - 0.02]);
      const nh = [0, sock - hb + ns[1], -0.02 + ns[2]];
      const np = b.part("piece1", { p: nh });
      homeAway(np, [...nh, 0, 0, 0], [0.16, top + 8e-3, 0.2, -PI / 2, 0.5, 0]);
      np.add(warm(sweep([[0, 0.022, -3e-3], [0, 6e-3, 4e-3], [0, -0.01, 0.012]].map(([x, y, z]) => [x * HS, y * HS, z * HS]), (k) => [45e-4 + 45e-4 * k, 55e-4 + 4e-3 * k], { seg: 8, radial: 10, caps: [true, "round"], up: [0, 0, 1] })), marble);
      for (const sx of [-1, 1]) np.add(warm(ellipsoid(55e-4, 45e-4, 55e-4, 8, 6)), marble, { p: [sx * 68e-4, -0.0115, 8e-3] });
      for (const [x, z, s] of [[0.12, 0.25, 0.012], [0.19, 0.1, 9e-3], [0.08, 0.13, 7e-3]]) {
        b.add(faceted(blob([s * 1.3, s * 0.6, s], { seed: Math.round(x * 100), amp: 0.35, detail: 0 })), marble, { p: [x, top + s * 0.45, z] });
      }
    }
  },
  artifact: {
    desc: "Archaeology finds (heroScale 2): potShard (curved terracotta sherd with jagged breaks, black-figure band outside, darker inside), coin (bronze, raised rim and stamped head; ancientCoin is the same at heroScale 3), arrowhead (bifacial knapped flint leaf point with notches and tang, hafted in a bound shaft stub), figurine (clay mother-goddess on a base: head, folded arms), bones (femur). Lie on y = 0. Anchors socket (where a find snaps into its display / pot), top",
    category: "lab",
    tags: ["archaeology", "dig", "artifact", "find", "museum", "shard", "coin", "arrowhead", "bone", "figurine"],
    variants: ["potShard", "coin", "arrowhead", "figurine", "bones"],
    slots: { material: "ceramic.terracotta" },
    anchors: ["socket", "top"],
    heroScale: 2,
    gallery: { coin: { variant: "coin" }, arrowhead: { variant: "arrowhead" }, figurine: { variant: "figurine" }, bones: { variant: "bones" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      if (v === "coin") {
        const top = coinFind(b, c.m("material", "metal.copper"));
        b.mark("top", [0, top, 0]);
        b.mark("socket", [0, 0, 0]);
      } else if (v === "arrowhead") {
        const top = arrowheadFind(b, c.overridden("material") ? c.slot("material") : M(8746854, "satin"));
        b.mark("top", [0, top, 0]);
        b.mark("socket", [0, 0, 0.01]);
      } else if (v === "figurine") {
        const m = c.m("material", "ceramic.clay");
        const clay = (g, seed) => mottle(g, 0.09, 220, seed);
        b.add(clay(lathe([[0, 0], [0.024, 0], [0.025, 2e-3], [0.025, 6e-3], [0.023, 8e-3], [0, 8e-3]], 16, 50), 11), m);
        const body = lathe([[0, 75e-4], [8e-3, 75e-4], [95e-4, 0.012], [0.0125, 0.018], [0.0175, 0.025], [0.0205, 0.031], [0.02, 0.038], [0.0165, 0.045], [0.0145, 0.05], [0.0155, 0.056], [0.0152, 0.062], [0.0125, 0.068], [72e-4, 0.0715], [5e-3, 0.074], [0, 0.0745]], 18, 0);
        body.scale(1.12, 1, 0.86);
        b.add(clay(body, 1), m);
        for (const sx of [-1, 1]) b.add(clay(ellipsoid(85e-4, 0.011, 8e-3, 10, 6), 2 + sx), m, { p: [sx * 68e-4, 0.017, 35e-4] });
        b.add(clay(ellipsoid(0.016, 0.0125, 0.0135, 14, 8), 3), m, { p: [0, 0.035, 45e-4] });
        for (const sx of [-1, 1]) {
          b.add(clay(ellipsoid(78e-4, 88e-4, 72e-4, 10, 7), 4 + sx), m, { p: [sx * 72e-4, 0.051, 85e-4] });
          b.add(clay(sweep([[sx * 0.0115, 0.067, -1e-3], [sx * 0.0175, 0.061, 1e-3], [sx * 0.0165, 0.054, 7e-3], [sx * 9e-3, 0.0575, 0.0135], [sx * 3e-3, 0.058, 0.0142]], (t) => 34e-4 - 11e-4 * t, { seg: 10, radial: 7, caps: "round" }), 7 + sx), m);
        }
        b.add(clay(ellipsoid(95e-4, 0.0108, 98e-4, 14, 10), 10), m, { p: [0, 0.0835, 6e-4] });
        const braid = (g) => tint(g, (x, _y, z) => 0.82 + 0.18 * Math.abs(Math.sin(Math.atan2(z, x) * 9)));
        for (const [yy, rr] of [[0.0925, 47e-4], [0.0898, 73e-4], [0.0868, 87e-4]]) b.add(clay(braid(torus(rr, 16e-4, 5, 18).rotateX(PI / 2)), 12), m, { p: [0, yy, 6e-4] });
        const back = [];
        for (let i = 0; i <= 10; i++) {
          const a = lerp(0.15 * PI, 0.85 * PI, i / 10) + PI;
          back.push([Math.cos(a) * 92e-4, 0.0836, 6e-4 + Math.sin(a) * 92e-4]);
        }
        b.add(clay(braid(sweep(back, 16e-4, { seg: 14, radial: 6, caps: "round" })), 13), m);
        b.mark("top", [0, 0.1, 0]);
        b.mark("socket", [0, 0, 0]);
      } else if (v === "bones") {
        const m = c.m("material", 14997951);
        const age = (g, seed) => {
          mottle(g, 0.07, 90, seed);
          tint(g, (x) => 1 - 0.16 * smooth(0.09, 0.19, Math.abs(x)));
          return g;
        };
        const path = [[-0.152, 0.021, 2e-3], [-0.08, 0.025, 1e-3], [0, 0.0265, 0], [0.08, 0.025, -1e-3], [0.148, 0.02, 0]];
        const rad = (t) => {
          const r = 0.0105 + 65e-4 * smooth(0.22, 0, t) + 95e-4 * smooth(0.7, 1, t);
          return [r * 1.08, r * (0.92 - 0.12 * smooth(0.7, 1, t))];
        };
        b.add(age(sweep(path, rad, { seg: 28, radial: 12, caps: "round", up: [0, 1, 0] }), 2), m);
        const lump = (r, p, seed, rot) => b.add(age(blob(r, { seed, amp: 0.06, detail: 2, smoothDeg: 80 }), seed), m, { p, r: rot });
        b.add(age(sweep([[-0.146, 0.021, 2e-3], [-0.162, 0.024, 0.016], [-0.172, 0.026, 0.03]], (t) => 0.0105 - 2e-3 * Math.sin(t * PI), { seg: 8, radial: 12 }), 3), m);
        b.add(age(sphere(0.0205, 18, 12), 4), m, { p: [-0.176, 0.0265, 0.036] });
        lump([0.017, 0.016, 0.015], [-0.158, 0.022, -0.012], 5);
        lump([0.01, 8e-3, 9e-3], [-0.131, 0.017, 8e-3], 6);
        lump([0.022, 0.017, 0.026], [0.142, 0.02, 0], 7);
        for (const sz of [-1, 1]) lump([0.019, 0.019, 0.0135], [0.161, 0.0195, sz * 0.0145], 8 + sz);
        b.mark("top", [0, 0.04, 0]);
        b.mark("socket", [0, 0, 0]);
      } else {
        const top = potShardFind(b, c.slot("material"), 3);
        b.mark("top", [0, top, 0]);
        b.mark("socket", [0, 6e-3, 0]);
      }
    }
  },
  ancientCoin: {
    desc: "Ancient bronze coin, 2.6 cm (heroScale 3, so it reads in VR): raised bright rim, 0.6 mm profile-head relief on a dark field and a ring of inscription dots, worn with verdigris; lies on y = 0. Anchors grip, top, socket",
    category: "lab",
    tags: ["coin", "archaeology", "artifact", "find", "museum", "bronze", "treasure", "money"],
    slots: { metal: "metal.copper" },
    anchors: ["grip", "top", "socket"],
    tool: { shape: "compact", forward: [0, 1, 0] },
    heroScale: 3,
    build(c) {
      const top = coinFind(c.b, c.m("metal"));
      c.b.mark("top", [0, top, 0]);
      c.b.mark("socket", [0, 0, 0]);
      c.b.mark("grip", [0, top / 2, 0], gripRot([0, 0, 1], [0, 1, 0]));
    }
  },
  digSieve: {
    desc: "Archaeology dig sieve, 0.56 x 0.14 x 0.44 m: wooden frame with rope handles and a steel mesh floor, loaded with a low-poly soil mound (mesh visible round it), pebbles and small finds (coin, sherd, bone, bead). Anchors inside (mesh centre), grip, grip2; state loaded",
    category: "lab",
    tags: ["sieve", "sifter", "dig", "archaeology", "tray", "screen", "soil"],
    slots: { wood: "wood.raw", mesh: "metal.steel", soil: "soil", rope: "straw" },
    anchors: ["inside", "grip", "grip2"],
    heroScale: 1,
    states: {
      loaded: { desc: "soil, pebbles and a find in the sieve", default: true, apply: (obj, v) => vis(obj, "load", !!v) }
    },
    gallery: { empty: { state: { loaded: false } } },
    build(c) {
      const b = c.b;
      const W = 0.5;
      const D = 0.4;
      const H = 0.12;
      const t = 0.022;
      const wood = c.m("wood");
      const board = (w, d, p, axis, seed) => {
        const g = rboxN(w, H, d, 5e-3, axis === "x" ? 6 : 1, 1, axis === "z" ? 6 : 1);
        grain(g, { axis, strength: 0.18, seed, scale: 30 });
        b.add(g, wood, { p });
      };
      for (const sz of [-1, 1]) board(W, t, [0, H / 2, sz * (D / 2 - t / 2)], "x", 3 + sz);
      for (const sx of [-1, 1]) board(t, D - 2 * t, [sx * (W / 2 - t / 2), H / 2, 0], "z", 6 + sx);
      for (const sx of [-1, 1])
        for (const sz of [-1, 1]) b.add(cyl(4e-3, 3e-3, 8).rotateX(PI / 2), "metal.dark", { p: [sx * (W / 2 - t / 2), H * 0.3, sz * (D / 2 + 5e-4)] });
      const my = 0.02;
      const mw = W - 2 * t;
      const md = D - 2 * t;
      const meshLook = M(c.m("mesh"));
      const screen = new MeshStandardMaterial({ color: meshLook.color, metalness: 0.6, roughness: 0.45, map: wireGridTex(), alphaTest: 0.5, side: DoubleSide });
      screen.name = "sieveScreen";
      const sg = new PlaneGeometry(mw + 4e-3, md + 4e-3).rotateX(-PI / 2);
      const suv = sg.getAttribute("uv");
      for (let i = 0; i < suv.count; i++) suv.setXY(i, suv.getX(i) * 22, suv.getY(i) * 17);
      b.mesh("screen", sg, screen, { p: [0, my + 1e-3, 0] });
      for (const sx of [-1, 1]) bx(b, 0.012, 0.012, md, wood, [sx * (mw / 2 - 6e-3), my - 8e-3, 0], 3e-3);
      b.mark("inside", [0, my + 3e-3, 0]);
      for (const sx of [-1, 1]) {
        const x = sx * (W / 2);
        rope(b, { pts: [[x - sx * 0.012, H * 0.75, -0.08], [x + sx * 0.012, H * 0.74, -0.078], [x + sx * 0.04, H * 0.6, -0.05], [x + sx * 0.05, H * 0.55, 0], [x + sx * 0.04, H * 0.6, 0.05], [x + sx * 0.012, H * 0.74, 0.078], [x - sx * 0.012, H * 0.75, 0.08]], r: 8e-3, look: c.m("rope"), twist: 18 });
        for (const sz of [-1, 1]) b.add(blob(0.011, { seed: 3 + sz, amp: 0.15, detail: 1, smoothDeg: 60 }), c.m("rope"), { p: [x + sx * 4e-3, H * 0.75, sz * 0.08] });
      }
      b.mark("grip", [W / 2 + 0.05, H * 0.55, 0], gripRot([0, 0, 1], [1, 0, 0]));
      b.mark("grip2", [-W / 2 - 0.05, H * 0.55, 0], gripRot([0, 0, 1], [-1, 0, 0]));
      const load = b.part("load");
      const mx0 = -0.015;
      const mz0 = -0.01;
      const rx = mw * 0.36;
      const rz = md * 0.36;
      const rimR = (al) => 1 + 0.14 * (noise3(Math.cos(al) * 2, Math.sin(al) * 2, 1, 7) - 0.5) * 2;
      const moundH = (u, v) => (0.062 * (1 - v * v) ** 1.1 + 0.014 * (noise3(u * 9, v * 4, 2, 3) - 0.3) * (1 - v * v)) * (1 + 0.35 * Math.sin(u * TAU * 2 + 1) * v);
      const mPt = (u, v, y) => {
        const al = u * TAU;
        const r = v * rimR(al);
        return [mx0 + Math.cos(al) * rx * r, y, mz0 + Math.sin(al) * rz * r];
      };
      const mound = faceted(surface(30, 7, (u, v) => mPt(u, v, my + 3e-3 + moundH(u, v)), { closedU: true }));
      tint(mound, (x, y, z) => {
        const n = noise3(x * 40, y * 40, z * 40, 5);
        return n > 0.62 ? [0.72, 0.66, 0.6] : n < 0.32 ? [1.18, 1.1, 1] : 0.95 + 0.1 * n;
      });
      load.add(mound, c.m("soil"));
      load.add(surface(30, 1, (u, v) => mPt(u, v, my + 3e-3), { closedU: true, flip: true }), c.m("soil"));
      const onMound = (x, z) => {
        const dx = (x - mx0) / rx;
        const dz = (z - mz0) / rz;
        const v = Math.min(1, Math.hypot(dx, dz));
        const u = (Math.atan2(dz, dx) / TAU + 1) % 1;
        return my + 3e-3 + (v < 1 ? moundH(u, v) : 0);
      };
      for (let i = 0; i < 16; i++) {
        const a = c.rnd() * TAU;
        const rr = 0.04 + c.rnd() * 0.15;
        const x = mx0 + Math.cos(a) * rr;
        const z = mz0 + Math.sin(a) * rr * 0.75;
        const sz = 6e-3 + c.rnd() * 0.011;
        load.add(faceted(blob([sz, sz * 0.7, sz * 0.9], { seed: i + 20, amp: 0.3, detail: 0 })), i % 3 === 0 ? "stone.dark" : i % 3 === 1 ? "stone.light" : M(10521196, "flat"), { p: [x, onMound(x, z) + sz * 0.3, z] });
      }
      coinFind(load.at({ p: [0.13, my + 3e-3, 0.09], r: [0.15, 0.4, 0.08], s: 0.9 }), "metal.copper", true);
      potShardFind(load.at({ p: [0.02, onMound(0.02, -0.03) - 4e-3, -0.03], r: [0.1, 0.6, 0.05] }), "ceramic.terracotta", 5, 0.55, true);
      load.add(rod([-0.13, my + 8e-3, 0.07], [-0.08, my + 0.012, 0.09], 6e-3, 5e-3, 8), M(14997951, "matte"));
      for (const p of [[-0.13, my + 8e-3, 0.07], [-0.08, my + 0.012, 0.09]]) load.add(sphere(8e-3, 8, 6), M(14997951, "matte"), { p });
      load.add(torus(6e-3, 35e-4, 6, 12).rotateX(PI / 2), M(3108824, "gem"), { p: [0.09, my + 6e-3, -0.12] });
    }
  }
};
function toyBrickGeo(b, nx, nz, look, p0, pitch, prefix, start = 0, seg = 14) {
  const k = pitch / 8e-3;
  const w = nx * pitch - 2e-4 * k;
  const d = nz * pitch - 2e-4 * k;
  const h = 96e-4 * k;
  const wall = 12e-4 * k;
  const r = 5e-4 * k;
  const [x0, y0, z0] = p0;
  const solid = seg <= 8;
  if (solid) b.add(rbox(w, h, d, r), look, { p: [x0, y0 + h / 2, z0] });
  else {
    b.add(rbox(w, wall + r, d, r), look, { p: [x0, y0 + h - (wall + r) / 2, z0] });
    for (const sz of [-1, 1]) b.add(rbox(w, h, wall, r * 0.8), look, { p: [x0, y0 + h / 2, z0 + sz * (d / 2 - wall / 2)] });
    for (const sx of [-1, 1]) b.add(rbox(wall, h, d - wall, r * 0.8), look, { p: [x0 + sx * (w / 2 - wall / 2), y0 + h / 2, z0] });
  }
  const stud = lathe([[24e-4 * k, 0], [24e-4 * k, 13e-4 * k], [21e-4 * k, 17e-4 * k], [0, 17e-4 * k]], seg, 40);
  let n = start;
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nz; j++) {
      const sx = x0 + (i - (nx - 1) / 2) * pitch;
      const sz = z0 + (j - (nz - 1) / 2) * pitch;
      b.add(stud.clone(), look, { p: [sx, y0 + h, sz] });
      if (prefix) b.mark(`${prefix}${n++}`, [sx, y0 + h + 17e-4 * k, sz]);
    }
  for (let i = 1; i < (solid ? 0 : nx); i++)
    for (let j = nz > 1 ? 1 : 0; j < Math.max(1, nz); j++) {
      const tx = x0 + (i - nx / 2) * pitch;
      const tz = nz > 1 ? z0 + (j - nz / 2) * pitch : z0;
      const ro = nz > 1 ? 325e-5 * k : 16e-4 * k;
      b.add(lathe(nz > 1 ? [[24e-4 * k, 0], [ro, 0], [ro, h - wall], [24e-4 * k, h - wall], [24e-4 * k, 0]] : [[0, 0], [ro, 0], [ro, h - wall], [0, h - wall]], Math.min(12, seg), 40), look, { p: [tx, y0, tz] });
    }
  stud.dispose();
  return n;
}
const BRICK_SIZES = { "2x4": [4, 2], "2x2": [2, 2], "1x2": [2, 1], "1x1": [1, 1] };
let PUZZLE_TEX = null;
function puzzleTex() {
  if (PUZZLE_TEX) return PUZZLE_TEX;
  const n = 128;
  const data = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const [r, g, bb] = landscape((i + 0.5) / n, (j + 0.5) / n);
      const o = (j * n + i) * 4;
      data[o] = Math.round(r * 255);
      data[o + 1] = Math.round(g * 255);
      data[o + 2] = Math.round(bb * 255);
      data[o + 3] = 255;
    }
  const t = new DataTexture(data, n, n, RGBAFormat);
  t.colorSpace = SRGBColorSpace;
  t.needsUpdate = true;
  PUZZLE_TEX = t;
  return t;
}
const TAB = smoothPath(
  [
    [0, 0],
    [0.35, 0, 1],
    [0.4, 0.05],
    [0.36, 0.15],
    [0.42, 0.25],
    [0.5, 0.27],
    [0.58, 0.25],
    [0.64, 0.15],
    [0.6, 0.05],
    [0.65, 0, 1],
    [1, 0]
  ],
  2
);
function tabEdge(p0, p1, k) {
  const dx = p1[0] - p0[0];
  const dy = p1[1] - p0[1];
  const len = Math.hypot(dx, dy);
  const nx = dy / len;
  const ny = -dx / len;
  if (!k) return [p0];
  return TAB.slice(0, -1).map(([t, o]) => [p0[0] + dx * t + nx * o * len * k, p0[1] + dy * t + ny * o * len * k]);
}
const TANGRAM = [
  { pts: [[0, 0], [1, 0], [0.5, 0.5]], col: 14832191 },
  { pts: [[0, 0], [0.5, 0.5], [0, 1]], col: 3120790 },
  { pts: [[1, 0.5], [1, 1], [0.5, 1]], col: 16107594 },
  { pts: [[1, 0], [1, 0.5], [0.75, 0.25]], col: 4881360 },
  { pts: [[0.5, 0.5], [0.75, 0.25], [1, 0.5], [0.75, 0.75]], col: 9067478 },
  { pts: [[0.25, 0.75], [0.5, 0.5], [0.75, 0.75]], col: 6012762 },
  { pts: [[0, 1], [0.25, 0.75], [0.75, 0.75], [0.5, 1]], col: 15764026 }
];
function sorterShape(i, grow = 0) {
  const g = 1 + grow;
  switch (i) {
    case 0: {
      const s = new Shape();
      s.absarc(0, 0, 0.021 * g, 0, TAU, false);
      return s;
    }
    case 1:
      return rrectShape(0.038 * g, 0.038 * g, 3e-3);
    case 2:
      return roundShape([[-0.025 * g, -0.019 * g], [0.025 * g, -0.019 * g], [0, 0.024 * g]], 3e-3, 2);
    case 3:
      return starShape(0.028 * g, 0.013 * g, 5);
    case 4: {
      const pts = [];
      for (let k = 0; k < 28; k++) {
        const t = k / 28 * TAU;
        const hx = 16 * Math.sin(t) ** 3;
        const hy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
        pts.push([hx * 16e-4 * g, (hy + 2) * 16e-4 * g]);
      }
      return ccwShape(pts);
    }
    default: {
      const pts = [];
      for (let k = 0; k < 6; k++) pts.push([Math.cos(k / 6 * TAU) * 0.024 * g, Math.sin(k / 6 * TAU) * 0.024 * g]);
      return polyShape(pts);
    }
  }
}
function lighten(hex, t) {
  const [r, g, b] = mixRGB(hexRGB(hex), [1, 1, 1], t);
  return Math.round(r * 255) << 16 | Math.round(g * 255) << 8 | Math.round(b * 255);
}
const SORTER_COLOURS = [14832191, 4030422, 16107594, 5026650, 9067478, 15764026];
const toys = {
  toyBrick: {
    desc: "Interlocking toy brick (8 mm stud pitch; params.pitch 0.016 for a Duplo-like size), long side along X: 2x4, 2x2, 1x2, 1x1; recolour slot body (red, blue, yellow, green, white, black in the gallery). Anchors stud0..N (stud tops), bottom (underside centre)",
    category: "game",
    tags: ["brick", "lego", "toy", "build", "block", "stud", "construction"],
    variants: ["2x4", "2x2", "1x2", "1x1"],
    slots: { body: "plastic.primary" },
    anchors: ["stud0", "bottom"],
    heroScale: 3,
    params: { pitch: "stud pitch in metres (default 0.008)" },
    gallery: {
      blue: { variant: "2x2", slots: { body: 2777801 } },
      yellow: { variant: "1x2", slots: { body: "plastic.accent" } },
      green: { variant: "1x1", slots: { body: 3841610 } },
      white: { slots: { body: "plastic.white" } },
      black: { variant: "2x2", slots: { body: "plastic.dark" } }
    },
    build(c) {
      const [nx, nz] = BRICK_SIZES[c.variant] ?? [4, 2];
      toyBrickGeo(c.b, nx, nz, c.m("body"), [0, 0, 0], c.param("pitch", 8e-3), "stud");
      c.b.mark("bottom", [0, 0, 0]);
    }
  },
  brickTray: {
    desc: "Toy-brick build tray, 0.13 m: 12 x 12 green studded baseplate in a white rounded tray rim, with a few starter bricks built on it. Anchors stud0..143 (baseplate stud tops, row-major from -X -Z), top; state bricks",
    category: "game",
    tags: ["brick", "lego", "baseplate", "tray", "build", "toy", "construction"],
    slots: { plate: "plastic.secondary", rim: "plastic.white" },
    anchors: ["stud0", "stud143", "top"],
    heroScale: 3,
    budget: "medium",
    states: { bricks: { desc: "starter bricks built on the plate", default: true, apply: (obj, v) => vis(obj, "bricks", !!v) } },
    gallery: { empty: { state: { bricks: false } } },
    build(c) {
      const b = c.b;
      const p = 8e-3;
      const n = 12;
      const S = n * p;
      const py = 6e-3;
      const plate = M(4168522, "plastic");
      b.add(rbox(S + 0.016, 6e-3, S + 0.016, 2e-3), c.m("rim"), { p: [0, 3e-3, 0] });
      const rimShape = rrectShape(S + 0.016, S + 0.016, 4e-3);
      rimShape.holes.push(rrectShape(S + 3e-3, S + 3e-3, 1e-3));
      b.add(extrude(rimShape, 6e-3, { bevel: 1e-3, bevelSegs: 2, curveSegs: 4 }).rotateX(-PI / 2), c.m("rim"), { p: [0, 75e-4, 0] });
      b.add(rbox(S, 32e-4, S, 6e-4), c.overridden("plate") ? c.m("plate") : plate, { p: [0, py + 16e-4 - 6e-4, 0] });
      const stud = lathe([[24e-4, -4e-4], [24e-4, 17e-4], [0, 17e-4]], 7, 40);
      let k = 0;
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const x = (i - (n - 1) / 2) * p;
          const z = (j - (n - 1) / 2) * p;
          b.add(stud.clone(), c.overridden("plate") ? c.m("plate") : plate, { p: [x, py + 26e-4, z] });
          b.mark(`stud${k++}`, [x, py + 43e-4, z]);
        }
      stud.dispose();
      b.mark("top", [0, py + 43e-4, 0]);
      const br = b.part("bricks");
      const y0 = py + 26e-4;
      const at = (i, j, nx, nz) => [(i + nx / 2 - n / 2) * p, 0, (j + nz / 2 - n / 2) * p];
      const put = (i, j, nx, nz, look, level) => {
        const q = at(i, j, nx, nz);
        toyBrickGeo(br, nx, nz, look, [q[0], y0 + level * 96e-4, q[2]], p, void 0, 0, 6);
      };
      put(2, 6, 4, 2, M(14168618, "plastic"), 0);
      put(3, 6, 2, 2, M(2777801, "plastic"), 1);
      put(7, 2, 2, 2, M(15909424, "plastic"), 0);
      put(7, 2, 1, 2, "plastic.white", 1);
      put(8, 8, 1, 1, M(2763568, "plastic"), 0);
    }
  },
  jigsawPuzzle: {
    desc: "Jigsaw puzzle on a wooden tray (0.36 m; 0.46 m for 5x5): 3x3, 4x4 or 5x5 cardboard pieces with real tabs and blanks, bevelled rims and dark seams, printing one landscape picture. Pieces are parts piece0..N (row-major from the bottom-left); sockets socket0..N mark their home spots; state placed (pieces in place, the rest laid out on a jittered grid to +X)",
    category: "game",
    tags: ["jigsaw", "puzzle", "pieces", "picture", "tray", "game"],
    variants: ["3x3", "4x4", "5x5"],
    slots: { tray: "wood.light", felt: "fabric.dark", board: "paper.white" },
    anchors: ["socket0", "piece0", "top"],
    heroScale: 1.2,
    budget: "medium",
    states: {
      placed: {
        desc: "number of pieces in their sockets (in index order); the rest lie scattered beside the tray",
        default: 25,
        range: [0, 25],
        apply: (obj, v) => placeParts(obj, "piece", Math.round(Number(v)))
      }
    },
    gallery: { scattered: { variant: "4x4", state: { placed: 5 } }, "5x5": { variant: "5x5", state: { placed: 18 } } },
    build(c) {
      const b = c.b;
      const n = c.variant === "5x5" ? 5 : c.variant === "4x4" ? 4 : 3;
      const S = n === 5 ? 0.4 : 0.3;
      const s = S / n;
      const tray = rboxN(S + 0.06, 0.012, S + 0.06, 4e-3, 2, 1, 2);
      grain(tray, { axis: "x", strength: 0.14, scale: 30 });
      b.add(tray, c.m("tray"), { p: [0, 6e-3, 0] });
      const rimS = rrectShape(S + 0.06, S + 0.06, 6e-3, 0, 0);
      const rimH = new Path();
      const ri = (S + 0.02) / 2;
      rimH.moveTo(-ri, -ri);
      rimH.lineTo(-ri, ri);
      rimH.lineTo(ri, ri);
      rimH.lineTo(ri, -ri);
      rimH.closePath();
      rimS.holes.push(rimH);
      const rim = extrude(rimS, 8e-3, { bevel: 15e-4, bevelSegs: 2, curveSegs: 4 }).rotateX(-PI / 2);
      grain(rim, { axis: "x", strength: 0.14, scale: 30, seed: 5 });
      b.add(rim, c.m("tray"), { p: [0, 0.012 + 55e-4, 0] });
      b.add(rbox(S + 0.02, 2e-3, S + 0.02, 8e-4), c.m("felt"), { p: [0, 0.0125, 0] });
      const guide = new PlaneGeometry(S, S).rotateX(-PI / 2);
      const guideMat = new MeshStandardMaterial({ map: puzzleTex(), color: 8815226, roughness: 0.9, metalness: 0 });
      b.mesh("guide", guide, guideMat, { p: [0, 0.0137, 0] });
      const py = 0.0135 + 22e-4;
      b.mark("top", [0, 0.0135, 0]);
      const hs = [];
      const vs = [];
      for (let r = 0; r < n; r++) {
        hs.push([]);
        vs.push([]);
        for (let q = 0; q < n; q++) {
          hs[r].push(c.rnd() < 0.5 ? 1 : -1);
          vs[r].push(c.rnd() < 0.5 ? 1 : -1);
        }
      }
      const pic = new MeshStandardMaterial({ map: puzzleTex(), roughness: 0.75, metalness: 0 });
      let idx = 0;
      for (let r = 0; r < n; r++)
        for (let q = 0; q < n; q++) {
          const cx = -S / 2 + (q + 0.5) * s;
          const cy = -S / 2 + (r + 0.5) * s;
          const h = s / 2;
          const kB = r > 0 ? -hs[r - 1][q] : 0;
          const kT = r < n - 1 ? hs[r][q] : 0;
          const kL = q > 0 ? -vs[r][q - 1] : 0;
          const kR = q < n - 1 ? vs[r][q] : 0;
          const outline = [
            ...tabEdge([-h, -h], [h, -h], kB),
            ...tabEdge([h, -h], [h, h], kR),
            ...tabEdge([h, h], [-h, h], kT),
            ...tabEdge([-h, h], [-h, -h], kL)
          ];
          const scaled = (k) => polyShape(outline.map(([x, y]) => [x * k, y * k]));
          const shape = scaled(1 - 8e-4 / h);
          const picShape = scaled(1 - 17e-4 / h);
          const home = [cx, py, -cy];
          const gx = idx % n;
          const gz = Math.floor(idx / n);
          const sp = s * 1.62;
          const away = [S / 2 + 0.05 + s * 0.8 + gx * sp + (c.rnd() - 0.5) * s * 0.12, 21e-4, -((n - 1) * sp) / 2 + gz * sp + (c.rnd() - 0.5) * s * 0.12, 0, Math.floor(c.rnd() * 4) * (PI / 2) + (c.rnd() - 0.5) * 0.3, 0];
          const pb = b.part(`piece${idx}`, { p: home });
          homeAway(pb, [...home, 0, 0, 0], away);
          pb.add(extrude(shape, 42e-4, { bevel: 0 }).rotateX(-PI / 2), c.m("board"));
          const top = new ShapeGeometry(picShape, 4);
          const uv = top.getAttribute("uv");
          const pos = top.getAttribute("position");
          for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + cx) / S + 0.5, (pos.getY(i) + cy) / S + 0.5);
          top.rotateX(-PI / 2);
          pb.mesh(`pic${idx}`, top, pic, { p: [0, 215e-5, 0] });
          b.mark(`socket${idx}`, [cx, 0.0135, -cy]);
          idx++;
        }
    }
  },
  tangram: {
    desc: "Tangram set, 0.24 m wooden tray (pale inlay lines show the solved square) with the 7 classic pieces (2 large, 1 medium, 2 small triangles, square, parallelogram) in bright colours. Pieces are parts piece0..6; socket0..6 mark their home spots; state placed (the rest lie flat on a ring round the tray)",
    category: "game",
    tags: ["tangram", "puzzle", "shapes", "geometry", "pieces", "toy"],
    slots: { tray: "wood.light", inset: "wood.dark" },
    anchors: ["socket0", "piece0", "top"],
    heroScale: 1.5,
    states: {
      placed: { desc: "pieces in the tray (index order), the rest scattered", default: 7, range: [0, 7], apply: (obj, v) => placeParts(obj, "piece", Math.round(Number(v))) }
    },
    gallery: { scattered: { state: { placed: 2 } } },
    build(c) {
      const b = c.b;
      const L = 0.2;
      const tray = rboxN(L + 0.04, 0.012, L + 0.04, 4e-3, 4, 1, 4);
      grain(tray, { axis: "x", strength: 0.14, scale: 30 });
      b.add(tray, c.m("tray"), { p: [0, 6e-3, 0] });
      for (const sd of [-1, 1]) {
        bx(b, L + 0.04, 8e-3, 0.016, c.m("tray"), [0, 0.016, sd * (L / 2 + 0.012)], 3e-3);
        bx(b, 0.016, 8e-3, L + 8e-3, c.m("tray"), [sd * (L / 2 + 0.012), 0.016, 0], 3e-3);
      }
      b.add(rbox(L + 6e-3, 15e-4, L + 6e-3, 6e-4), c.m("inset"), { p: [0, 0.0122, 0] });
      b.mark("top", [0, 0.013, 0]);
      {
        const line = M(15392708, "matte");
        const seen = /* @__PURE__ */ new Set();
        for (const pc of TANGRAM)
          for (let k = 0; k < pc.pts.length; k++) {
            const p0 = pc.pts[k];
            const p1 = pc.pts[(k + 1) % pc.pts.length];
            const key = [p0, p1].map((q) => q.join(",")).sort().join("|");
            if (seen.has(key)) continue;
            seen.add(key);
            const x0 = (p0[0] - 0.5) * L;
            const z0 = -(p0[1] - 0.5) * L;
            const x1 = (p1[0] - 0.5) * L;
            const z1 = -(p1[1] - 0.5) * L;
            const len = Math.hypot(x1 - x0, z1 - z0);
            b.add(cbox(len + 2e-3, 6e-4, 2e-3, 2e-4), line, { p: [(x0 + x1) / 2, 0.0132, (z0 + z1) / 2], r: [0, -Math.atan2(z1 - z0, x1 - x0), 0] });
          }
      }
      TANGRAM.forEach((pc, i) => {
        const pts = pc.pts.map(([u, v]) => [(u - 0.5) * L, (v - 0.5) * L]);
        const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length;
        const cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
        const loc = pts.map(([x, y]) => {
          const dx = x - cx;
          const dy = y - cy;
          const d = Math.hypot(dx, dy);
          const f = Math.max(0, d - 22e-4) / d;
          return [dx * f, dy * f];
        });
        const home = [cx, 0.013 + 4e-3, -cy];
        const pb = b.part(`piece${i}`, { p: home });
        const ra = i / 7 * TAU + 0.2 + (c.rnd() - 0.5) * 0.15;
        const rr = L / 2 + 0.11 + (i < 2 ? 0.035 : i === 6 ? 0.05 : 0);
        homeAway(pb, [...home, 0, 0, 0], [Math.cos(ra) * rr, 42e-4, Math.sin(ra) * rr, 0, -ra + (c.rnd() - 0.5) * 0.4, 0]);
        pb.add(extrude(ccwShape(loc), 6e-3, { bevel: 12e-4, bevelSegs: 2 }).rotateX(-PI / 2), M(pc.col, "lacquer"));
        b.mark(`socket${i}`, [cx, 0.013, -cy]);
      });
    }
  },
  shapeSorter: {
    desc: "Wooden shape-sorter box, 0.2 m cube: four side panels in different bright lacquer colours with white shape icons, natural corner posts, a white lid overhanging 1.2 cm with six holes (circle, square, triangle, star, heart, hexagon), each with a coloured bevel ring and a dark 8 mm sleeve, and six matching coloured blocks in two rows in front. Anchors hole0..5 (hole centres on the lid, +Y), shapes are parts shape0..5; state sorted (first N blocks dropped in; 6 = all inside, the gallery :sorted row)",
    category: "game",
    tags: ["shape sorter", "toy", "shapes", "kids", "puzzle", "wooden", "educational"],
    slots: { box: "wood.light", lid: "paint.white", post: "wood.light" },
    anchors: ["hole0", "hole5", "shape0"],
    heroScale: 1.2,
    budget: "medium",
    states: { sorted: { desc: "blocks already dropped into the box (index order)", default: 0, range: [0, 6], apply: (obj, v) => {
      const k = Math.round(Number(v));
      for (let i = 0; i < 6; i++) vis(obj, `shape${i}`, i >= k);
    } } },
    gallery: { sorted: { state: { sorted: 6 } } },
    build(c) {
      const b = c.b;
      const W = 0.18;
      const H = 0.17;
      const t = 0.012;
      const wall = (w, d, p, axis, seed, col) => {
        const g = rboxN(w, H, d, 4e-3, axis === "x" ? 4 : 1, 3, axis === "z" ? 4 : 1);
        grain(g, { axis, strength: 0.08, seed, scale: 34 });
        b.add(g, c.overridden("box") ? c.m("box") : M(col, "lacquer"), { p });
      };
      const sides = [
        [[0, 0, 1], 0, 0],
        [[1, 0, 0], 1, PI / 2],
        [[0, 0, -1], 2, PI],
        [[-1, 0, 0], 3, -PI / 2]
      ];
      for (const [n, k, ry] of sides) {
        const along = n[0] === 0 ? "x" : "z";
        wall(along === "x" ? W - 0.02 : t, along === "x" ? t : W - 0.02, along === "x" ? [0, H / 2, n[2] * (W / 2 - t / 2)] : [n[0] * (W / 2 - t / 2), H / 2, 0], along, 3 + k, SORTER_COLOURS[k]);
        const icon = extrude(sorterShape([4, 3, 5, 0][k], 0.5), 16e-4, { bevel: 0, curveSegs: 6 });
        b.add(icon, "paint.white", { p: [n[0] * (W / 2 + 4e-4), H * 0.48, n[2] * (W / 2 + 4e-4)], r: [0, ry, 0] });
      }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cyl(0.011, H, 14), c.m("post"), { p: [sx * (W / 2 - 6e-3), 0, sz * (W / 2 - 6e-3)] });
      const lid = rrectShape(W + 0.024, W + 0.024, 0.022);
      const pos = [[-0.052, 0.042], [0, 0.042], [0.052, 0.042], [-0.052, -0.042], [0, -0.042], [0.052, -0.042]];
      pos.forEach(([x, y], i) => {
        const pts = sorterShape(i, 0.12).getPoints(12).map((p) => [p.x + x, p.y + y]);
        lid.holes.push(holePath(pts));
        b.mark(`hole${i}`, [x, H + t, -y]);
      });
      const lg = extrude(lid, t - 4e-3, { bevel: 4e-3, bevelSegs: 3, curveSegs: 12 }).rotateX(-PI / 2);
      {
        const lp = lg.getAttribute("position");
        const ln = lg.getAttribute("normal");
        const col = new Float32Array(lp.count * 3).fill(1);
        for (let i = 0; i < lp.count; i++) {
          const inside = Math.abs(lp.getX(i)) < W / 2 - 6e-3 && Math.abs(lp.getZ(i)) < W / 2 - 6e-3;
          const wallish = Math.abs(ln.getY(i)) < 0.6;
          const f = inside && wallish ? 0.28 : inside && lp.getY(i) < 0 ? 0.4 : 1;
          col[i * 3] = f;
          col[i * 3 + 1] = f;
          col[i * 3 + 2] = f;
        }
        lg.setAttribute("color", new BufferAttribute(col, 3));
      }
      b.add(lg, c.m("lid"), { p: [0, H + t / 2 - 2e-3, 0] });
      pos.forEach(([x, y], i) => {
        const ring = sorterShape(i, 0.3);
        ring.holes.push(holePath(sorterShape(i, 0.12).getPoints(6).map((p) => [p.x, p.y])));
        b.add(extrude(ring, 12e-4, { bevel: 6e-4, bevelSegs: 1, curveSegs: 6 }).rotateX(-PI / 2), M(lighten(SORTER_COLOURS[i], 0.35), "lacquer"), { p: [x, H + t - 2e-3 + 12e-4, -y] });
        const sleeve = sorterShape(i, 0.2);
        sleeve.holes.push(holePath(sorterShape(i, 0.12).getPoints(6).map((p) => [p.x, p.y])));
        b.add(extrude(sleeve, 8e-3, { bevel: 0, curveSegs: 6 }).rotateX(-PI / 2), M(2367002, "matte"), { p: [x, H - 2e-3 - 4e-3, -y] });
      });
      b.add(rbox(W - 2 * t - 2e-3, 3e-3, W - 2 * t - 2e-3, 1e-3), M(2761760, "matte"), { p: [0, H - 0.016, 0] });
      for (let i = 0; i < 6; i++) {
        const x = (i % 3 - 1) * 0.07;
        const z = W / 2 + 0.048 + Math.floor(i / 3) * 0.07;
        const sp = b.part(`shape${i}`, { p: [x, 0, z] });
        sp.add(extrude(sorterShape(i), 0.034, { bevel: 3e-3, curveSegs: 8 }).rotateX(-PI / 2), M(SORTER_COLOURS[i], "lacquer"), { p: [0, 0.017 + 3e-3, 0], r: [0, (i - 2.5) * 0.12, 0] });
      }
    }
  }
};
const PIPE_ARMS = {
  straight: [[-1, 0], [1, 0]],
  elbow: [[-1, 0], [0, 1]],
  tee: [[-1, 0], [1, 0], [0, 1]],
  cross: [[-1, 0], [1, 0], [0, -1], [0, 1]],
  source: [[1, 0]],
  drain: [[-1, 0]]
};
let PIPE_GLASS = null;
function pipeGlass() {
  if (!PIPE_GLASS) {
    PIPE_GLASS = new MeshStandardMaterial({ color: 12577012, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.42, depthWrite: false, vertexColors: true });
    PIPE_GLASS.name = "pipeGlass";
  }
  return PIPE_GLASS;
}
const CLEAR = /* @__PURE__ */ new Map();
function clearTube(hex) {
  let m = CLEAR.get(hex);
  if (!m) {
    m = new MeshStandardMaterial({ color: lighten(hex, 0.12), roughness: 0.12, metalness: 0, transparent: true, opacity: 0.68, depthWrite: true });
    m.name = "clearTube";
    CLEAR.set(hex, m);
  }
  return m;
}
const runs = {
  marbleRun: {
    desc: "Modular marble-run piece on a snap base (0.1 m grid), rounded banded posts: ramp, curve (90 degrees), funnel (closed neck elbow into the exit chute), loop (clear single-sided tube), cup (catcher) and start tower with marbles and a gate. Anchors in / out (+Z = marble flow direction; cup: out = rest point, start: in = hopper); state gate (start tower)",
    category: "game",
    tags: ["marble run", "marble", "track", "ramp", "funnel", "loop", "toy", "physics", "builder"],
    variants: ["ramp", "curve", "funnel", "loop", "cup", "start"],
    slots: { track: "plastic.primary", support: "plastic.white", base: "plastic.secondary", accent: "plastic.accent" },
    anchors: ["in", "out"],
    heroScale: 1.5,
    budget: "medium",
    states: {
      gate: {
        desc: "start tower gate open (marbles released)",
        default: false,
        apply: (obj, v) => {
          const g = obj.getObjectByName("gate");
          if (g) g.rotation.z = v ? 1.2 : 0;
        }
      }
    },
    gallery: { curve: { variant: "curve" }, funnel: { variant: "funnel" }, loop: { variant: "loop" }, cup: { variant: "cup" }, start: { variant: "start" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const r = 0.011;
      const wl = 25e-4;
      const track = c.m("track");
      const sup = c.m("support");
      const acc = c.m("accent");
      const base = (w, d, cx = 0, cz = 0) => {
        b.add(rbox(w, 0.01, d, 4e-3), c.m("base"), { p: [cx, 5e-3, cz] });
        b.add(tint(rbox(w - 0.014, 3e-3, d - 0.014, 12e-4), () => 1.35), c.m("base"), { p: [cx, 0.0105, cz] });
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cyl(6e-3, 3e-3, 12), acc, { p: [cx + sx * (w / 2 - 0.016), 0.012, cz + sz * (d / 2 - 0.016)] });
      };
      const post = (x, z, top) => {
        const h = top - 0.012;
        b.add(rbox(0.022, h, 0.022, 95e-4), sup, { p: [x, 0.012 + h / 2, z] });
        b.add(rbox(0.025, 8e-3, 0.025, 4e-3), acc, { p: [x, 0.012 + h * 0.62, z] });
        b.add(rbox(0.03, 6e-3, 0.028, 28e-4), sup, { p: [x, top - 3e-3, z] });
        b.add(rbox(0.03, 4e-3, 0.03, 18e-4), acc, { p: [x, 0.014, z] });
      };
      const marble = (p, col = 3833816) => b.add(sphere(8e-3, 14, 10), M(col, "gem"), { p });
      const collar = (p, dir) => {
        const cb = b.at({ p, r: aim(dir, [0, -1, 0]) });
        cb.add(torus(r + wl + 12e-4, 18e-4, 6, 20, PI), acc);
        for (const sx of [-1, 1]) cb.add(sphere(18e-4, 8, 6), acc, { p: [sx * (r + wl + 12e-4), 0, 0] });
      };
      const ends = (inP, inD, outP, outD) => {
        b.mark("in", inP, aim(inD));
        b.mark("out", outP, aim(outD));
      };
      const bot = r + wl;
      if (v === "curve") {
        base(0.12, 0.12);
        const P = [];
        for (let i = 0; i <= 8; i++) {
          const a = i / 8 * (PI / 2);
          P.push([-0.06 + Math.sin(a) * 0.06, lerp(0.13, 0.105, i / 8), 0.06 - Math.cos(a) * 0.06 - 0.03]);
        }
        b.add(channel(P, r, wl, 24), track);
        post(-0.018, -0.01, lerp(0.13, 0.105, 0.5) - bot);
        marble([P[5][0], P[5][1] - r + 82e-4, P[5][2]], 15909424);
        collar(P[0], [1, 0, 0]);
        collar(P[8], [0, 0, 1]);
        ends(P[0], [1, 0, 0], P[8], [0, 0, 1]);
      } else if (v === "funnel") {
        base(0.12, 0.12);
        const fy = 0.115;
        b.add(lathe([[0.0118, 0], [0.0143, 0], [0.0169, 0.012], [0.039, 0.036], [0.065, 0.06], [0.0615, 0.06], [0.0355, 0.036], [0.0139, 0.012], [0.0118, 0]], 32, 40), track, { p: [0, fy, 0] });
        b.add(lathe([[0.0165, 0], [0.0165, 0.032], [0.0135, 0.032], [0.0135, 0]], 18, 40), track, { p: [0, fy - 0.03, 0] });
        const elbow = [[0, fy - 0.026, 0], [0, fy - 0.04, 0], [8e-3, fy - 0.05, 0], [0.022, fy - 0.054, 0], [0.034, fy - 0.056, 0]];
        b.add(tube(elbow, 0.015, 16, 14), track);
        b.add(inward(tube(elbow, 0.0128, 16, 14)), track);
        b.add(torus(0.0139, 13e-4, 6, 20), acc, { p: elbow[4], r: aim([1, -0.15, 0]) });
        b.add(torus(0.0165, 22e-4, 6, 20).rotateX(PI / 2), acc, { p: [0, fy - 0.03, 0] });
        for (const a of [PI / 3, PI, -PI / 3]) b.add(rod([Math.cos(a) * 0.05, 0.012, Math.sin(a) * 0.05], [Math.cos(a) * 0.02, fy + 4e-3, Math.sin(a) * 0.02], 6e-3, 6e-3, 8), sup);
        const P = [[0.03, fy - 0.0555, 0], [0.05, fy - 0.058, 0], [0.072, fy - 0.062, 0]];
        b.add(channel(P, r, wl, 12), track);
        b.add(torus(0.066, 3e-3, 6, 32).rotateX(PI / 2), acc, { p: [0, fy + 0.06, 0] });
        collar(P[2], [1, -0.2, 0]);
        ends([0, fy + 0.06, 0], [0, -1, 0], P[2], [1, -0.2, 0]);
      } else if (v === "loop") {
        base(0.24, 0.1);
        const P = [[-0.12, 0.17, -0.016], [-0.075, 0.1, -0.016], [-0.03, 0.054, -0.016]];
        const cx = 0.02;
        const cy = 0.1;
        const R = 0.046;
        for (let i = 0; i <= 16; i++) {
          const th = -PI / 2 + i / 16 * TAU;
          P.push([cx + Math.cos(th) * R, cy + Math.sin(th) * R, lerp(-0.016, 0.016, i / 16)]);
        }
        P.push([0.07, 0.052, 0.016], [0.12, 0.045, 0.016]);
        const ct = clearTube(M(c.slot("track")).color.getHex());
        b.add(tube(P, r + wl, 120, 12), ct);
        b.add(inward(tube(P, r + wl - 12e-4, 90, 10)), ct);
        post(-0.075, -0.016, 0.1 - bot);
        post(cx, 0, cy - R - bot);
        post(0.1, 0.016, 0.047 - bot);
        marble([cx, cy - R - (r + wl) + 85e-4, -0.016], 14168618);
        b.add(torus(r + wl + 1e-3, 2e-3, 6, 20), acc, { p: P[0], r: aim([1, -1.4, 0]) });
        b.add(torus(r + wl + 1e-3, 2e-3, 6, 20), acc, { p: P[P.length - 1], r: aim([1, 0, 0]) });
        ends(P[0], [1, -1.4, 0], P[P.length - 1], [1, 0, 0]);
      } else if (v === "cup") {
        base(0.1, 0.1);
        post(0, 0, 0.05);
        const cv = vessel(b.at({ p: [0, 0.05, 0] }), { profile: "bowl", h: 0.04, r: 0.05, wall: 3e-3, look: track, anchors: false });
        b.add(torus(0.05, 25e-4, 6, 28).rotateX(PI / 2), acc, { p: [0, 0.05 + 0.04, 0] });
        b.add(sphere(8e-3, 14, 10), M(3833816, "gem"), { p: [0.012, 0.05 + cv.floorY + 8e-3, 0.01] });
        ends([-0.05, 0.095, 0], [1, -0.4, 0], [0, 0.05 + cv.floorY, 0], [1, 0, 0]);
      } else if (v === "start") {
        base(0.2, 0.1);
        const ty = 0.22;
        b.add(rbox(0.024, ty - 0.012, 0.024, 0.0105), sup, { p: [-0.05, 0.012 + (ty - 0.012) / 2, 0] });
        for (const f of [0.35, 0.7]) b.add(rbox(0.027, 8e-3, 0.027, 45e-4), acc, { p: [-0.05, 0.012 + (ty - 0.012) * f, 0] });
        b.add(rbox(0.032, 4e-3, 0.032, 18e-4), acc, { p: [-0.05, 0.014, 0] });
        b.add(rbox(0.09, 8e-3, 0.08, 3e-3), track, { p: [-0.05, ty + 4e-3, 0] });
        for (const sz of [-1, 1]) b.add(rbox(0.09, 0.02, 6e-3, 2e-3), track, { p: [-0.05, ty + 0.014, sz * 0.037] });
        b.add(rbox(6e-3, 0.02, 0.08, 2e-3), track, { p: [-0.092, ty + 0.014, 0] });
        const cols = [3833816, 15909424, 4173386];
        cols.forEach((col, i) => b.add(sphere(8e-3, 14, 10), M(col, "gem"), { p: [-0.075 + i * 0.019, ty + 0.016, (i - 1) * 0.012] }));
        const gate = b.part("gate", { p: [-5e-3, ty + 8e-3, 0] });
        gate.add(rbox(4e-3, 0.026, 0.07, 15e-4), acc, { p: [0, 0.013, 0] });
        gate.add(rod([0, 0.026, 0.035], [0, 0.026, 0.05], 3e-3, 3e-3, 8), acc);
        gate.add(sphere(6e-3, 10, 8), acc, { p: [0, 0.026, 0.052] });
        const P = [[-2e-3, ty + 0.012, 0], [0.05, ty - 4e-3, 0], [0.1, ty - 0.02, 0]];
        b.add(channel(P, r, wl, 16), track);
        post(0.07, 0, ty - 0.015 - bot);
        collar(P[2], [1, -0.3, 0]);
        ends([-0.05, ty + 0.03, 0], [0, -1, 0], P[2], [1, -0.3, 0]);
      } else {
        base(0.2, 0.1);
        const P = [[-0.1, 0.15, 0], [0, 0.12, 0], [0.1, 0.09, 0]];
        b.add(channel(P, r, wl, 24), track);
        post(-0.065, 0, 0.1395 - bot);
        post(0.065, 0, 0.1005 - bot);
        marble([-0.025, 0.1275 - r + 82e-4, 0], 4173386);
        collar(P[0], [1, -0.3, 0]);
        collar(P[2], [1, -0.3, 0]);
        ends(P[0], [1, -0.3, 0], P[2], [1, -0.3, 0]);
      }
    }
  },
  pipeTile: {
    desc: "Pipe-puzzle tile, 0.2 m square: copper pipes with glass windows over a grey tile; straight, elbow (W-S, a quarter-torus bend), tee (W-E-S), cross, source (tank + valve, E port) and drain (grate, W port). One flange per port: blue = in, orange = out, with white flow arrows on the tile. Water fills arm by arm (visible in the windows). Anchors in, out, port0..N (open ends, +Z out of the pipe); state fill 0..1",
    category: "game",
    tags: ["pipe", "puzzle", "plumbing", "tile", "water", "flow", "connect"],
    variants: ["straight", "elbow", "tee", "cross", "source", "drain"],
    slots: { tile: "plastic.grey", pipe: "metal.copper", fitting: "metal.copper", accent: "paint.primary", tank: "metal.steel" },
    anchors: ["in", "out", "port0"],
    heroScale: 1.2,
    budget: "medium",
    states: {
      fill: {
        desc: "water fill 0..1 (arms fill in order: in first)",
        default: 1,
        range: [0, 1],
        apply: (obj, v) => {
          const n = Number(obj.getObjectByName("water0")?.parent?.userData.arms ?? 0);
          for (let i = 0; i < 4; i++) vis(obj, `water${i}`, n > 0 && Number(v) > i / Math.max(1, n) + 1e-3);
        }
      }
    },
    gallery: { elbow: { variant: "elbow", state: { fill: 0 } }, tee: { variant: "tee" }, cross: { variant: "cross", state: { fill: 0.4 } }, source: { variant: "source" }, drain: { variant: "drain" } },
    build(c) {
      const b = c.b;
      const T = 0.2;
      const R = 0.02;
      const py = 0.06;
      const variant = c.variant;
      const arms = PIPE_ARMS[variant] ?? PIPE_ARMS.straight;
      const cu = c.m("pipe");
      const fit = c.m("fitting");
      const water = M(3117016, "liquid");
      const glass = pipeGlass();
      const IN = M(3112928, "plastic");
      const OUT = M(15764010, "plastic");
      b.add(rboxN(T - 4e-3, 0.03, T - 4e-3, 8e-3, 2, 1, 2), c.m("tile"), { p: [0, 0.015, 0] });
      b.add(rbox(T - 0.03, 2e-3, T - 0.03, 1e-3), M(9080728, "plastic"), { p: [0, 0.0305, 0] });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cyl(6e-3, 3e-3, 10), "metal.steel", { p: [sx * 0.08, 0.03, sz * 0.08] });
      b.p.g.userData.arms = arms.length;
      const center = variant === "source" || variant === "drain";
      const elbow = variant === "elbow";
      const Rb = 0.045;
      const isIn = (i) => variant === "source" ? false : i === 0;
      arms.forEach(([dx, dz], i) => {
        const dir = [dx, 0, dz];
        const at = (d) => [dx * d, py, dz * d];
        const d0 = center ? 0.045 : elbow ? Rb : 0.022;
        const d1 = T / 2 - 4e-3;
        const w0 = lerp(d0, d1, 0.3);
        const w1 = lerp(d0, d1, 0.72);
        b.add(rod(at(d0), at(w0), R, R, 16), cu);
        b.add(rod(at(w1), at(d1), R, R, 16), cu);
        b.add(rod(at(w0), at(w1), R * 0.97, R * 0.97, 16), glass);
        for (const d of [w0, w1]) b.add(torus(R + 15e-4, 22e-4, 6, 18), fit, { p: at(d), r: aim(dir) });
        b.part(`water${i}`).add(rod(at(d0), at(d1 - 4e-3), R * 0.72, R * 0.72, 12), water);
        b.add(torus(R + 35e-4, 45e-4, 8, 20), isIn(i) ? IN : OUT, { p: at(T / 2 - 8e-3), r: aim(dir) });
        const inward2 = isIn(i);
        const ad = inward2 ? [-dx, 0, -dz] : [dx, 0, dz];
        const arrow = extrude(polyShape([[-9e-3, -7e-3], [9e-3, -7e-3], [0, 9e-3]]), 15e-4, { bevel: 0 }).rotateX(-PI / 2);
        b.add(arrow, "paint.white", { p: [dx * 0.07 + dz * 0.035, 0.032, dz * 0.07 + dx * 0.035], r: [0, Math.atan2(ad[0], ad[2]) + PI, 0] });
        b.add(rbox(dz ? 0.05 : 0.016, py - R - 0.03 + 4e-3, dz ? 0.016 : 0.05, 3e-3), c.m("accent"), { p: [dx * 0.075, 0.03 + (py - R - 0.03) / 2, dz * 0.075] });
        b.mark(`port${i}`, [dx * (T / 2), py, dz * (T / 2)], aim(dir));
      });
      const portPos = (i) => [arms[i][0] * (T / 2), py, arms[i][1] * (T / 2)];
      if (variant === "source") {
        b.add(cyl(0.05, 0.11, 24), c.m("tank"), { p: [0, 0.03, 0] });
        b.add(lathe([[0, 0], [0.052, 0], [0.052, 8e-3], [0.03, 0.02], [0, 0.022]], 24, 40), c.m("accent"), { p: [0, 0.14, 0] });
        b.add(rod([0, 0.16, 0], [0, 0.175, 0], 5e-3, 5e-3, 8), "metal.brass");
        b.add(torus(0.028, 4e-3, 6, 20).rotateX(PI / 2), c.m("accent"), { p: [0, 0.178, 0] });
        for (let k = 0; k < 4; k++) b.add(rbox(0.056, 4e-3, 4e-3, 15e-4), c.m("accent"), { p: [0, 0.178, 0], r: [0, k * PI / 4, 0] });
        b.add(rbox(0.012, 0.06, 4e-3, 2e-3), water, { p: [0, 0.085, 0.051] });
        b.mark("in", [0, 0.16, 0]);
        b.mark("out", portPos(0), aim([1, 0, 0]));
      } else if (variant === "drain") {
        b.add(lathe([[0, 0], [0.05, 0], [0.05, 6e-3], [0.045, 8e-3], [0, 8e-3]], 24, 40), "metal.dark", { p: [0, 0.03, 0] });
        for (let k = -2; k <= 2; k++) b.add(rbox(8e-3, 2e-3, 0.07 - Math.abs(k) * 0.012, 1e-3), "ink", { p: [k * 0.014, 0.0385, 0] });
        b.add(sweep([[-0.045, py, 0], [-0.016, py - 2e-3, 0], [-4e-3, py - 0.014, 0], [0, 0.04, 0]], R * 0.9, { seg: 10, radial: 16 }), cu);
        b.mark("in", portPos(0), aim([1, 0, 0]));
        b.mark("out", [0, 0.04, 0], aim([0, -1, 0]));
      } else {
        if (elbow) {
          const bend = torus(Rb, R, 12, 14, PI / 2).rotateX(PI / 2).rotateY(PI / 2);
          b.add(bend, cu, { p: [-Rb, py, Rb] });
          b.add(torus(R + 15e-4, 22e-4, 6, 18), fit, { p: [-Rb + Rb * Math.SQRT1_2, py, Rb - Rb * Math.SQRT1_2], r: aim([1, 0, 1]) });
        } else if (variant === "straight") {
          b.add(rod([-0.022, py, 0], [0.022, py, 0], R, R, 16), cu);
        } else {
          b.add(sphere(R + 4e-3, 16, 12), fit, { p: [0, py, 0] });
          for (const [dx, dz] of arms) b.add(rod([0, py, 0], [dx * 0.03, py, dz * 0.03], R + 3e-3, R + 3e-3, 16), fit);
        }
        b.mark("in", portPos(0), aim([-arms[0][0], 0, -arms[0][1]]));
        b.mark("out", portPos(1), aim([arms[1][0], 0, arms[1][1]]));
      }
    }
  }
};
function distPoly(px, py, pts) {
  let d = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1];
    const [bx2, by] = pts[i];
    const vx = bx2 - ax;
    const vy = by - ay;
    const t = clamp(((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy || 1));
    d = Math.min(d, Math.hypot(px - ax - vx * t, py - ay - vy * t));
  }
  return d;
}
let SEED_TEX = null;
function seedTex() {
  if (SEED_TEX) return SEED_TEX;
  SEED_TEX = fnTex("seedMix", 256, 192, (u, v) => {
    const gx = u * 40;
    const gy = v * 30 + Math.floor(gx) % 2 * 0.5;
    const cx = Math.floor(gx);
    const cy = Math.floor(gy);
    const h = hash3(cx, cy, 1, 7);
    const fx = gx - cx - 0.5;
    const fy = gy - cy - 0.5;
    const edge = Math.hypot(fx * 1.5, fy) * 2;
    if (edge > 0.95) return [0.36, 0.26, 0.15];
    const shade = 1 - 0.3 * edge * edge;
    let col = h < 0.14 ? [0.16, 0.14, 0.12] : h < 0.55 ? [0.84, 0.7, 0.48] : h < 0.8 ? [0.66, 0.48, 0.28] : [0.92, 0.84, 0.66];
    if (h < 0.14 && Math.abs(fx) < 0.08) col = [0.7, 0.66, 0.6];
    return [col[0] * shade, col[1] * shade, col[2] * shade];
  });
  return SEED_TEX;
}
const living = {
  antFarm: {
    desc: "Ant farm (formicarium), 0.48 x 0.36 x 0.1 m: glossy lacquered wooden frame, two glass panes, sand with dug tunnels and chambers, tunnels with pale rims and dark inner shadow (visible through both panes), a wide queen chamber and ten dark 2 cm ants (4x real size); brass vent and cork feeder on top. Anchors tunnel0..2 (tunnel entrances), queen (queen chamber), inside; the soil part keeps userData.tunnels (polylines in asset space)",
    category: "lab",
    tags: ["ant farm", "ants", "formicarium", "colony", "insects", "science", "terrarium"],
    slots: { frame: "wood.mid", glass: "glass.clear", sand: "sand", brass: "metal.brass" },
    anchors: ["tunnel0", "tunnel1", "tunnel2", "queen", "inside"],
    heroScale: 1.2,
    budget: "medium",
    build(c) {
      const b = c.b;
      const W = 0.38;
      const H = 0.27;
      const bs = 0.045;
      const fr = M(c.slot("frame"), "lacquer");
      b.add(rbox(W + 0.1, bs, 0.1, 8e-3), fr, { p: [0, bs / 2, 0] });
      b.add(rbox(W + 0.08, 8e-3, 0.08, 3e-3), fr, { p: [0, bs + 4e-3, 0] });
      for (const sx of [-1, 1]) b.add(rbox(0.034, H + 0.03, 0.072, 6e-3), fr, { p: [sx * (W / 2 + 0.015), bs + (H + 0.03) / 2, 0] });
      b.add(rbox(W + 0.07, 0.03, 0.072, 6e-3), fr, { p: [0, bs + H + 0.03 + 0.015, 0] });
      for (const sx of [-1, 1]) b.add(lathe([[0, 0], [0.018, 0], [0.016, 0.01], [0, 0.014]], 16, 40), c.m("brass"), { p: [sx * (W / 2 + 0.015), bs + H + 0.06, 0] });
      b.add(cyl(0.022, 3e-3, 20), c.m("brass"), { p: [-0.07, bs + H + 0.06, 0] });
      for (let i = 0; i < 7; i++) {
        const a = i / 6 * TAU;
        b.add(cyl(25e-4, 6e-4, 8), "ink", { p: [-0.07 + (i ? Math.cos(a) * 0.012 : 0), bs + H + 0.063, i ? Math.sin(a) * 0.012 : 0] });
      }
      b.add(cyl(0.013, 0.016, 14, 0.015), M(12884588, "matte"), { p: [0.08, bs + H + 0.06, 0] });
      for (const sz of [-1, 1]) b.add(rbox(W + 4e-3, H + 0.03, 3e-3, 1e-3), c.m("glass"), { p: [0, bs + 8e-3 + (H + 0.022) / 2, sz * 0.0135] });
      for (const [gx, gw] of [[-0.12, 0.05], [-0.05, 0.016], [0.14, 0.03]]) {
        const gg = new PlaneGeometry(gw, H * 0.95);
        gg.rotateZ(-0.5);
        b.add(gg, additiveGlow(16777215, 0.16, 1), { p: [gx, bs + 8e-3 + H * 0.5, 0.0152] });
      }
      const top = (x) => H * 0.82 + 8e-3 * Math.sin(x * 30 + 1) + 5e-3 * Math.sin(x * 71);
      const sb = bs + 8e-3;
      const outline = [[-W / 2, 0], [W / 2, 0]];
      for (let i = 24; i >= 0; i--) {
        const x = -W / 2 + i / 24 * W;
        outline.push([x, top(x)]);
      }
      const soil = b.part("soil", { p: [0, sb, 0] });
      soil.add(extrude(polyShape(outline), 0.0202, { bevel: 0 }), c.m("sand"));
      const tunnels = [
        [[-0.12, top(-0.12)], [-0.112, 0.17], [-0.06, 0.135], [-0.085, 0.075], [-0.01, 0.05], [0.08, 0.055]],
        [[0.07, top(0.07)], [0.078, 0.18], [0.125, 0.14], [0.11, 0.09], [0.08, 0.055]],
        [[0.15, top(0.15)], [0.155, 0.19], [0.03, 0.15], [-0.06, 0.135]]
      ];
      const chambers = [
        [0.08, 0.054, 0.062, 0.03],
        [-0.085, 0.075, 0.022, 0.012],
        [0.03, 0.15, 0.024, 0.012],
        [0.125, 0.14, 0.018, 0.01]
      ];
      const Ht = H * 0.82 + 0.014;
      const tex = fnTex("antFarmFace", 256, 192, (u, v) => {
        const x = -W / 2 + u * W;
        const y = v * Ht;
        let d = Infinity;
        for (const t of tunnels) d = Math.min(d, distPoly(x, y, t) - 85e-4);
        let floor = false;
        chambers.forEach(([cx, cy, rx, ry], k) => {
          const e = Math.hypot((x - cx) / rx, (y - cy) / ry);
          d = Math.min(d, (e - 1) * Math.min(rx, ry));
          if (e < 1 && y < cy - ry * (k === 0 ? 0.15 : 0.4)) floor = true;
        });
        if (d < 0) {
          const inner = mixRGB(hexRGB(1313541), hexRGB(floor ? 5914148 : 9069632), smooth(0, 8e-3, -d));
          return inner;
        }
        if (d < 22e-4) return mixRGB(hexRGB(15916724), hexRGB(14268282), d / 22e-4);
        const n = noise3(x * 90, y * 90, 1, 4);
        const band = 0.92 + 0.08 * Math.sin(y * 120 + n * 3);
        const base = hexRGB(y < 0.04 ? 12884578 : 14268282);
        const f = band * (0.9 + 0.2 * n) * (noise3(x * 400, y * 400, 3, 2) > 0.7 ? 0.82 : 1);
        return [base[0] * f, base[1] * f, base[2] * f];
      });
      const faceG = new ShapeGeometry(polyShape(outline), 1);
      {
        const fp = faceG.getAttribute("position");
        const uv = faceG.getAttribute("uv");
        for (let i = 0; i < fp.count; i++) uv.setXY(i, (fp.getX(i) + W / 2) / W, fp.getY(i) / Ht);
      }
      const faceMat = new MeshStandardMaterial({ map: tex, roughness: 0.92, metalness: 0 });
      soil.mesh("soilFace", faceG, faceMat, { p: [0, 0, 0.0108] });
      const backMat = faceMat.clone();
      backMat.side = BackSide;
      soil.mesh("soilBack", faceG.clone(), backMat, { p: [0, 0, -0.0108] });
      soil.p.g.userData.tunnels = tunnels.map((t) => t.map(([x, y]) => [x, y + sb, 0.0108]));
      tunnels.forEach((t, i) => b.mark(`tunnel${i}`, [t[0][0], sb + t[0][1], 0]));
      b.mark("queen", [0.08, sb + 0.052, 0]);
      b.mark("inside", [0, sb, 0]);
      const antM = M(1970700, "gloss");
      const ant = (bb, k = 1) => {
        bb.add(ellipsoid(58e-4 * k, 38e-4 * k, 38e-4 * k, 10, 6), antM, { p: [-62e-4 * k, 0, 0] });
        bb.add(ellipsoid(36e-4 * k, 24e-4 * k, 24e-4 * k, 8, 6), antM, { p: [0, 0, 0] });
        bb.add(ellipsoid(31e-4 * k, 29e-4 * k, 26e-4 * k, 8, 6), antM, { p: [58e-4 * k, 0, 0] });
        for (const sy of [-1, 1]) {
          for (const lx of [-22e-4, 0, 22e-4]) {
            const a = [lx * k, sy * 15e-4 * k, 0];
            const m = [(lx + lx * 0.8) * k, sy * 55e-4 * k, 0];
            const f = [(lx + lx * 2.2 - 12e-4) * k, sy * 9e-3 * k, 0];
            bb.add(rod(a, m, 65e-5 * k, 6e-4 * k, 4), antM);
            bb.add(rod(m, f, 6e-4 * k, 4e-4 * k, 4), antM);
          }
          bb.add(rod([78e-4 * k, sy * 12e-4 * k, 0], [0.011 * k, sy * 45e-4 * k, 0], 4e-4 * k, 3e-4 * k, 4), antM);
          bb.add(rod([0.011 * k, sy * 45e-4 * k, 0], [0.0135 * k, sy * 35e-4 * k, 0], 3e-4 * k, 3e-4 * k, 4), antM);
        }
      };
      const spots = [];
      tunnels.forEach((t) => {
        for (let i = 1; i < t.length; i++) {
          const [ax, ay] = t[i - 1];
          const [ex, ey] = t[i];
          if (Math.hypot(ex - ax, ey - ay) < 0.04) continue;
          spots.push([lerp(ax, ex, 0.5), lerp(ay, ey, 0.5), Math.atan2(ey - ay, ex - ax) + (i % 2 ? PI : 0)]);
        }
      });
      spots.slice(0, 8).forEach(([x, y, a]) => ant(b.at({ p: [x, sb + y, 0.0114], r: [0, 0, a], s: [1, 1, 0.22] }), 1.2));
      ant(b.at({ p: [0.08, sb + 0.048, 0.0114], r: [0, 0, 0.15], s: [1, 1, 0.16] }), 1.45);
      ant(b.at({ p: [-0.03, sb + top(-0.03) + 3e-3, 3e-3], r: [-PI / 2, 0, 0.4] }), 0.8);
      ant(b.at({ p: [0.03, sb + top(0.03) + 3e-3, -4e-3], r: [-PI / 2, 0, 2.6] }), 0.8);
    }
  },
  aquariumCare: {
    desc: "Home aquarium for care games, 0.62 x 0.42 x 0.32 m: dark-trimmed glass tank, pebble gravel, plants, a rock and castle, three fish, hang-on-back filter (+X back) and a lit hood; dirt 0..1 grows algae on the glass, murks the water and drops detritus. Anchors water (surface mesh), glass (front pane), surface, inside, filter; states dirt, light",
    category: "lab",
    tags: ["aquarium", "fish tank", "fish", "tank", "pet", "care", "clean", "algae", "water"],
    slots: { trim: "plastic.dark", glass: "glass.clear", water: "liquid.water", filter: "plastic.grey", plant: "foliage.dark", castle: "stone.light" },
    anchors: ["water", "glass", "surface", "inside", "filter"],
    heroScale: 1,
    states: {
      dirt: {
        desc: "tank dirtiness 0 (clean) .. 1 (algae, murky water, detritus)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const d = clamp(Number(v));
          for (let i = 0; i < 8; i++) vis(obj, `algae${i}`, i < Math.round(d * 8));
          vis(obj, "dirt", d > 0.3);
          partLook(obj, "glass", d > 0.6 ? colorMat(10467448, "glass") : d > 0.3 ? colorMat(13229248, "glass") : "glass.clear");
          const w = obj.getObjectByName("water");
          if (w) w.material = d > 0.5 ? colorMat(7311178, "water") : M("liquid.water");
        }
      },
      light: { desc: "hood light on", default: true, apply: (obj, v) => partLook(obj, "light", v ? "glow.warm" : "plastic.white") }
    },
    gallery: { dirty: { state: { dirt: 0.9, light: false } } },
    build(c) {
      const b = c.b;
      const W = 0.6;
      const D = 0.3;
      const H = 0.36;
      const trim = c.m("trim");
      b.add(rbox(W + 0.016, 0.03, D + 0.016, 6e-3), trim, { p: [0, 0.015, 0] });
      const gl = b.part("glass");
      const gh = H - 0.03;
      gl.add(rbox(W, gh, 5e-3, 15e-4), c.m("glass"), { p: [0, 0.03 + gh / 2, D / 2 - 3e-3] });
      gl.add(rbox(W, gh, 5e-3, 15e-4), c.m("glass"), { p: [0, 0.03 + gh / 2, -D / 2 + 3e-3] });
      for (const sx of [-1, 1]) gl.add(rbox(5e-3, gh, D - 0.012, 15e-4), c.m("glass"), { p: [sx * (W / 2 - 3e-3), 0.03 + gh / 2, 0] });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(rbox(0.012, gh, 0.012, 3e-3), trim, { p: [sx * (W / 2 - 2e-3), 0.03 + gh / 2, sz * (D / 2 - 2e-3)] });
      b.add(rbox(W + 0.02, 0.045, D + 0.02, 8e-3), trim, { p: [0, H + 0.0225, 0] });
      bx(b, 0.2, 6e-3, 0.13, c.m("filter"), [-0.12, H + 0.047, 0.03], 3e-3);
      bx(b, 0.2, 4e-3, 8e-3, "metal.dark", [-0.12, H + 0.047, -0.039], 15e-4);
      bx(b, 0.03, 8e-3, 0.014, c.m("filter"), [-0.12, H + 0.049, 0.1], 3e-3);
      bx(b, W - 0.12, 8e-3, 0.05, M(2895410, "satin"), [0, H + 0.048, -0.095], 4e-3);
      for (let i = 0; i < 7; i++) b.add(cbox(6e-3, 2e-3, 0.09, 1e-3), "ink", { p: [0.08 + i * 0.022, H + 0.0455, 0.04] });
      b.part("light").add(rbox(W - 0.08, 4e-3, 0.03, 15e-4), "glow.warm", { p: [0, H - 2e-3, 0] });
      b.mark("glass", [0, 0.03 + gh / 2, D / 2]);
      const gv = rboxN(W - 0.012, 0.04, D - 0.014, 4e-3, 24, 1, 12);
      deformTop(gv, 0.02, (x, z) => 0.012 * noise3(x * 8, z * 8, 2, 3) + 0.01 * (z < 0 ? -z / D : 0) * 2);
      const gf = faceted(gv);
      paint(gf, (x, y, z) => {
        const n = noise3(x * 260, y * 260 + z * 40, z * 260, 6) * 0.7 + hash3(Math.round(x * 900), Math.round(y * 900), Math.round(z * 900), 4) * 0.3;
        return n > 0.64 ? 9075304 : n > 0.54 ? 13812646 : n > 0.44 ? 11049092 : n > 0.34 ? 7037530 : 12035724;
      }, true);
      b.add(gf, "vc.flat", { p: [0, 0.05, 0] });
      const gy = 0.07;
      b.mark("inside", [0, gy, 0]);
      const wy = H - 0.035;
      b.mesh("water", rbox(W - 0.012, 6e-3, D - 0.014, 2e-3), c.m("water"), { p: [0, wy, 0] });
      b.mark("surface", [0, wy + 3e-3, 0]);
      for (let i = 0; i < 9; i++) {
        const x = -0.24 + i % 3 * 0.03 + (i > 5 ? 0.38 : 0) + c.rnd() * 0.01;
        const z = -0.08 - Math.floor(i / 3) * 0.02 + (i > 5 ? 0.04 : 0);
        const hh = 0.12 + c.rnd() * 0.1;
        const lean = (c.rnd() - 0.5) * 0.06;
        b.add(sweep([[x, gy - 5e-3, z], [x + lean * 0.4, gy + hh * 0.5, z], [x + lean, gy + hh, z + 0.01]], (t) => [8e-3 * (1 - t * 0.8), 18e-4], { seg: 8, radial: 6, up: [0, 0, 1] }), i % 2 ? c.m("plant") : "foliage.leaf");
      }
      b.add(faceted(blob([0.07, 0.045, 0.05], { seed: 4, amp: 0.25, detail: 1 })), "stone.dark", { p: [0.16, gy + 0.01, -0.04] });
      const cs = c.m("castle");
      b.add(cyl(0.032, 0.11, 16), cs, { p: [-0.1, gy - 5e-3, 0.02] });
      for (let k = 0; k < 6; k++) {
        const a = k / 6 * TAU;
        b.add(cbox(0.012, 0.014, 0.012, 2e-3), cs, { p: [-0.1 + Math.cos(a) * 0.027, gy + 0.11, 0.02 + Math.sin(a) * 0.027] });
      }
      b.add(lathe([[0, 0], [0.036, 0], [0, 0.05]], 16, 40), "paint.primary", { p: [-0.1, gy + 0.118, 0.02] });
      b.add(rbox(0.018, 0.03, 6e-3, 6e-3), "ink", { p: [-0.1, gy + 0.013, 0.051] });
      b.add(cyl(0.022, 0.06, 12), cs, { p: [-0.05, gy - 5e-3, 0.05] });
      const fishCols = [15764010, 15909424, 4030422];
      [[-0.02, 0.2, 0, 0], [0.12, 0.15, 0.06, PI], [-0.18, 0.24, 0.04, 0.3]].forEach(([x, y, z, a], i) => {
        const f = b.part(`fish${i}`, { p: [x, y, z], r: [0, a, 0] });
        const col = M(fishCols[i], "gloss");
        f.add(ellipsoid(0.026, 0.015, 8e-3, 14, 10), col);
        f.add(extrude(polyShape([[0, 0], [0.018, 0.012], [0.014, 0], [0.018, -0.012]]), 2e-3, { bevel: 0 }), col, { p: [0.022, 0, 0] });
        f.add(extrude(polyShape([[-8e-3, 0], [6e-3, 0], [4e-3, 9e-3]]), 15e-4, { bevel: 0 }), col, { p: [0, 0.012, 0] });
        for (const sz of [-1, 1]) f.add(sphere(28e-4, 8, 6), "ink", { p: [-0.017, 3e-3, sz * 6e-3] });
      });
      const fx2 = 0.18;
      const fz = -D / 2 - 0.036;
      b.add(rbox(0.13, 0.15, 0.06, 0.01), c.m("filter"), { p: [fx2, H - 0.06, fz] });
      b.add(rbox(0.135, 0.02, 0.065, 6e-3), trim, { p: [fx2, H + 0.02, fz] });
      b.add(rbox(0.06, 0.012, 0.06, 3e-3), c.m("filter"), { p: [fx2, H - 0.028, -D / 2 + 0.01] });
      b.add(rod([fx2 - 0.04, H - 0.03, -D / 2 + 0.03], [fx2 - 0.04, gy + 0.06, -D / 2 + 0.03], 8e-3, 8e-3, 10), c.m("filter"));
      b.add(cyl(0.012, 0.03, 10), trim, { p: [fx2 - 0.04, gy + 0.03, -D / 2 + 0.03] });
      b.mark("filter", [fx2, H - 0.06, fz]);
      const algaeMat = doubleSided(M(5077548, "matte"));
      const ALG = [
        // pane (0 front, 1 back, 2 left, 3 right), u along the pane, y, size
        [1, -0.25, 0.1, 1.2],
        [0, 0.21, 0.1, 1],
        [1, 0.06, 0.27, 0.9],
        [2, -0.1, 0.11, 1.1],
        [0, -0.25, 0.27, 0.8],
        [3, 0.05, 0.19, 1],
        [1, 0.24, 0.12, 1.1],
        [0, -0.04, 0.085, 1.3]
      ];
      ALG.forEach(([pane, u, y, sz], i) => {
        const spots = [];
        const n = 5 + i % 3;
        for (let k = 0; k < n; k++) {
          const r = (8e-3 + c.rnd() * 0.016) * sz;
          const pts = [];
          for (let q = 0; q < 9; q++) {
            const al = q / 9 * TAU;
            const rr = r * (0.7 + 0.5 * c.rnd());
            pts.push([Math.cos(al) * rr, Math.sin(al) * rr * 0.8]);
          }
          const g2 = new ShapeGeometry(ccwShape(pts), 1);
          g2.deleteAttribute("uv");
          const ox = (c.rnd() - 0.5) * 0.07 * sz;
          const oy = (c.rnd() - 0.5) * 0.045 * sz + (k === 0 ? 0 : -6e-3);
          g2.translate(ox, oy, k * 6e-5);
          const f = 0.75 + c.rnd() * 0.45;
          tint(g2, () => [f, f * (0.95 + 0.1 * c.rnd()), f * 0.8]);
          spots.push(g2);
        }
        const g = merge(spots, true);
        const inset = 58e-4;
        const t = pane === 0 ? { p: [u, y, D / 2 - inset], r: [0, 0, 0] } : pane === 1 ? { p: [u, y, -D / 2 + inset], r: [0, PI, 0] } : pane === 2 ? { p: [-W / 2 + inset, y, u], r: [0, -PI / 2, 0] } : { p: [W / 2 - inset, y, u], r: [0, PI / 2, 0] };
        b.part(`algae${i}`, t).add(g, algaeMat);
      });
      const dirt = b.part("dirt");
      for (let i = 0; i < 12; i++) dirt.add(faceted(blob([0.012 + c.rnd() * 0.01, 4e-3, 0.01], { seed: i + 50, amp: 0.3, detail: 0 })), M(5917232, "matte"), { p: [(c.rnd() - 0.5) * 0.5, gy + 4e-3, (c.rnd() - 0.3) * 0.2] });
    }
  },
  birdFeeder: {
    desc: "Hanging tube bird feeder, 0.36 m: clear seed tube with a fill level, green metal cap and seed tray, speckled seed mix with a lighter domed heap, brass port rings bent flush onto the tube, four short straight steel perches (paired, perpendicular to the tube), hanger loop. Anchors perch0..3 (perch ends), hang, inside, surface; state fill 0..1",
    category: "nature",
    tags: ["bird feeder", "birds", "seeds", "garden", "feeder", "hanging"],
    slots: { metal: "paint.secondary", tube: "glass.clear", seed: "food.bread", port: "metal.brass", perch: "metal.steel" },
    anchors: ["perch0", "perch1", "perch2", "perch3", "hang", "inside", "surface"],
    heroScale: 1.4,
    budget: "medium",
    states: {
      fill: {
        desc: "seed level 0..1",
        default: 0.7,
        range: [0, 1],
        apply: (obj, v) => {
          const l = clamp(Number(v));
          const fill = obj.getObjectByName("seedFill");
          const topP = obj.getObjectByName("seedTop");
          const d = fill?.userData.seed;
          if (!fill || !d) return;
          fill.scale.y = Math.max(1e-3, l);
          fill.visible = l > 0.01;
          if (topP) {
            topP.position.y = d.y0 + d.h * l;
            topP.visible = l > 0.01;
          }
          const s = obj.getObjectByName("surface");
          if (s) s.position.y = d.y0 + d.h * l;
        }
      }
    },
    gallery: { empty: { state: { fill: 0.1 } } },
    build(c) {
      const b = c.b;
      const met = c.m("metal");
      b.add(lathe([[0, 4e-3], [0.06, 4e-3], [0.075, 0.016], [0.078, 0.026], [0.072, 0.026], [0.062, 0.012], [0, 0.012]], 28, 40), met);
      b.add(lathe([[0, 0], [0.012, 0], [0.012, 6e-3], [0, 6e-3]], 12, 40), met);
      const ty = 0.012;
      const th = 0.22;
      b.add(lathe([[0.039, 0], [0.041, 2e-3], [0.041, 0.03], [0.036, 0.032], [0.036, 0.03]], 24, 40), met, { p: [0, ty, 0] });
      const tb = b.at({ p: [0, ty, 0] });
      const v = vessel(tb, { profile: "beaker", h: th, r: 0.036, wall: 2e-3, floor: 0.03, look: c.m("tube") });
      const sh = (v.rimY - v.floorY) * 0.96;
      const ri = 0.0336;
      const fillG = cyl(ri, sh, 28);
      {
        const fp = fillG.getAttribute("position");
        const uv = new Float32Array(fp.count * 2);
        for (let i = 0; i < fp.count; i++) {
          uv[i * 2] = (Math.atan2(fp.getX(i), fp.getZ(i)) / TAU + 1) % 1;
          uv[i * 2 + 1] = fp.getY(i) / sh;
        }
        fillG.setAttribute("uv", new BufferAttribute(uv, 2));
      }
      const fm = new MeshStandardMaterial({ map: seedTex(), roughness: 0.9, metalness: 0 });
      fm.name = "seedMix";
      const y0 = ty + v.floorY;
      const fillPart = b.part("seedFill", { p: [0, y0, 0] });
      fillPart.p.g.userData.seed = { y0, h: sh };
      fillPart.mesh("seedFillMesh", fillG, fm);
      const topP = b.part("seedTop", { p: [0, y0 + sh * 0.7, 0] });
      const dome = lathe([[0, -2e-3], [ri, -2e-3], [ri, 0], [0.024, 42e-4], [0.012, 75e-4], [0, 9e-3]], 24, 60);
      tint(dome, (x, y, z) => 0.92 + 0.16 * noise3(x * 500, y * 500, z * 500, 2));
      topP.add(dome, M(14467214, "matte"));
      b.mark("surface", [0, y0 + sh * 0.7, 0]);
      b.add(lathe([[0, 0.02], [0.038, 0], [0.038, -0.012], [0.05, -0.012], [0.05, 4e-3], [0.045, 0.02], [0.026, 0.042], [0, 0.05]], 28, 40), met, { p: [0, ty + th, 0] });
      b.add(sphere(8e-3, 10, 8), met, { p: [0, ty + th + 0.054, 0] });
      b.add(torus(0.013, 22e-4, 6, 20), c.m("perch"), { p: [0, ty + th + 0.073, 0] });
      b.mark("hang", [0, ty + th + 0.088, 0]);
      let k = 0;
      const R = 0.036;
      for (const [y, ax] of [[0.07, "x"], [0.15, "z"]]) {
        for (const sgn of [1, -1]) {
          const ang = ax === "x" ? sgn > 0 ? PI / 2 : -PI / 2 : sgn > 0 ? 0 : PI;
          const onTube = (du, dy, off) => {
            const a = ang + du / R;
            return [Math.sin(a) * (R + off), ty + y + 0.016 + dy, Math.cos(a) * (R + off)];
          };
          const SEC = [[72e-4, -4e-4], [72e-4, 24e-4], [0.0118, 24e-4], [0.0118, -4e-4]];
          const washer = surface(20, 4, (u, w) => {
            const [rr, off] = SEC[Math.round(w * 4) % 4];
            return onTube(Math.cos(u * TAU) * rr, Math.sin(u * TAU) * rr, off);
          }, { closedU: true, closedV: true, flip: true });
          b.add(washer, c.m("port"));
          const hole = surface(12, 1, (u, kk) => onTube(Math.cos(u * TAU) * 74e-4 * kk, Math.sin(u * TAU) * 74e-4 * kk, 16e-4), { closedU: true, flip: true });
          b.add(hole, M(1709584, "matte"));
          const dir = [Math.sin(ang), 0, Math.cos(ang)];
          const p0 = [dir[0] * (R - 2e-3), ty + y, dir[2] * (R - 2e-3)];
          const p1 = [dir[0] * 0.082, ty + y, dir[2] * 0.082];
          b.add(rod(p0, p1, 32e-4, 32e-4, 8), c.m("perch"));
          b.add(cyl(58e-4, 4e-3, 10).rotateX(PI / 2), c.m("port"), { p: [dir[0] * (R + 2e-3), ty + y, dir[2] * (R + 2e-3)], r: [0, ang, 0] });
          b.add(sphere(45e-4, 8, 6), c.m("port"), { p: [dir[0] * 0.083, ty + y, dir[2] * 0.083] });
          b.mark(`perch${k++}`, [dir[0] * 0.07, ty + y + 4e-3, dir[2] * 0.07]);
        }
      }
    }
  },
  fireflyJar: {
    desc: "Firefly jar, 0.24 m: glass mason jar with a threaded, punched brass lid, twine and a wire bail, grass inside and eight fireflies with warm yellow-green glowing abdomens and soft halos. Anchors inside, hang; states fireflies (0..8), lit",
    category: "nature",
    tags: ["firefly", "jar", "lantern", "glow", "night", "insects", "mason jar"],
    slots: { glass: "glass.clear", lid: "metal.brass", twine: "straw", grass: "foliage.leaf", glow: "glow.warm" },
    anchors: ["inside", "hang"],
    heroScale: 1.5,
    budget: "medium",
    states: {
      fireflies: { desc: "fireflies in the jar (0..8)", default: 8, range: [0, 8], apply: (obj, v) => {
        for (let i = 0; i < 8; i++) vis(obj, `firefly${i}`, i < Math.round(Number(v)));
      } },
      lit: {
        desc: "fireflies glowing (warm yellow-green lantern abdomens with soft halos)",
        default: true,
        apply: (obj, v) => {
          for (let i = 0; i < 8; i++) {
            partLook(obj, `glow${i}`, v ? M(12906554, "glow") : M(14274424, "satin"));
            vis(obj, `halo${i}`, !!v);
          }
        }
      }
    },
    gallery: { dim: { state: { lit: false, fireflies: 3 } } },
    build(c) {
      const b = c.b;
      const h = 0.16;
      const r = 0.05;
      vessel(b, { profile: "jar", h, r, wall: 3e-3, look: c.m("glass"), seg: 32 });
      const ny = h * 0.9;
      const band = [[0.0418, ny - 2e-3], [0.0445, ny - 15e-4]];
      for (let k = 0; k < 3; k++) band.push([0.0445, ny + 5e-4 + k * 4e-3], [0.0458, ny + 2e-3 + k * 4e-3], [0.0445, ny + 35e-4 + k * 4e-3]);
      band.push([0.0445, h + 7e-3], [0.0425, h + 85e-4], [0.0405, h + 85e-4], [0.0405, ny - 2e-3]);
      b.add(lathe(band, 28, 60), c.m("lid"));
      b.add(lathe([[0, h + 95e-4], [0.0405, h + 85e-4], [0.044, h + 85e-4], [0.0435, h + 0.0105], [0.04, h + 0.012], [0, h + 0.012]], 28, 40), c.m("lid"));
      for (let i = 0; i < 7; i++) {
        const a = i / 6 * TAU;
        b.add(cyl(25e-4, 6e-4, 8), "ink", { p: [i ? Math.cos(a) * 0.022 : 0, h + 0.012, i ? Math.sin(a) * 0.022 : 0] });
      }
      for (const dy of [0, 4e-3]) b.add(torus(0.0412, 21e-4, 6, 28).rotateX(PI / 2), c.m("twine"), { p: [0, ny - 6e-3 - dy, 0] });
      for (const sx of [-1, 1]) {
        b.add(torus(4e-3, 13e-4, 6, 12).rotateY(PI / 2), "metal.steel", { p: [sx * 0.0478, ny - 6e-3, 0] });
        b.add(rod([sx * 0.041, ny - 85e-4, 0], [sx * 0.0455, ny - 85e-4, 0], 13e-4, 13e-4, 6), "metal.steel");
      }
      b.add(sweep([[-0.0478, ny - 25e-4, 0], [-0.049, ny + 8e-3, 0], [-0.04, h + 0.06, 0], [0, h + 0.08, 0], [0.04, h + 0.06, 0], [0.049, ny + 8e-3, 0], [0.0478, ny - 25e-4, 0]], 18e-4, { seg: 28, radial: 6 }), "metal.steel");
      b.mark("hang", [0, h + 0.08, 0]);
      const fy = 7e-3;
      b.mark("inside", [0, fy, 0]);
      for (let i = 0; i < 10; i++) {
        const a = c.rnd() * TAU;
        const rr = c.rnd() * 0.025;
        const x = Math.cos(a) * rr;
        const z = Math.sin(a) * rr;
        const hh = 0.04 + c.rnd() * 0.05;
        const lx = (c.rnd() - 0.5) * 0.03;
        b.add(sweep([[x, fy, z], [x + lx * 0.4, fy + hh * 0.5, z], [x + lx, fy + hh, z + 4e-3]], (t) => [3e-3 * (1 - t * 0.85), 8e-4], { seg: 6, radial: 5, up: [0, 0, 1] }), c.m("grass"));
      }
      b.add(rod([-0.025, fy, 0.01], [0.02, 0.09, -0.012], 25e-4, 15e-4, 6), "wood.dark");
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * TAU + c.rnd() * 0.5;
        const rr = 0.014 + c.rnd() * 0.02;
        const p = [Math.cos(a) * rr, 0.035 + c.rnd() * 0.09, Math.sin(a) * rr];
        const f = b.part(`firefly${i}`, { p, r: [0, c.rnd() * TAU, 0] });
        f.part(`glow${i}`).add(ellipsoid(55e-4, 5e-3, 68e-4, 7, 5), M(12906554, "glow"), { p: [0, 0, -4e-3] });
        f.add(ellipsoid(3e-3, 28e-4, 42e-4, 6, 4), M(2760728, "satin"), { p: [0, 8e-4, 35e-4] });
        f.add(ellipsoid(34e-4, 14e-4, 28e-4, 6, 3), M(14181418, "satin"), { p: [0, 26e-4, 55e-4] });
        f.add(ellipsoid(12e-4, 6e-4, 11e-4, 4, 2), "ink", { p: [0, 39e-4, 56e-4] });
        f.add(sphere(22e-4, 6, 4), "ink", { p: [0, 6e-4, 75e-4] });
        for (const sx of [-1, 1]) f.add(ellipsoid(26e-4, 9e-4, 62e-4, 6, 3), M(3812380, "gloss"), { p: [sx * 22e-4, 42e-4, -5e-4], r: [0.12, sx * 0.18, 0] });
        halo(f, `halo${i}`, 12120128, 0.04, [0, 0, -4e-3]);
      }
    }
  }
};
function deformTop(g, half, fn) {
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) if (p.getY(i) > half - 1e-4) p.setY(i, p.getY(i) + fn(p.getX(i), p.getZ(i)));
  p.needsUpdate = true;
  g.computeVertexNormals();
}
const lib312b = { ...crafts, ...devices, ...RESTORE, ...toys, ...runs, ...living };
export {
  lib312b
};
