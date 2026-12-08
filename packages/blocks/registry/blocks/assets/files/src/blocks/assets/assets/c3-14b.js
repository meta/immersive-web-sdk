/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { AdditiveBlending, BoxGeometry, Color, DoubleSide, MeshStandardMaterial, PlaneGeometry, ShaderMaterial, Shape, ShapeGeometry, SphereGeometry } from "@iwsdk/core";
import { aim, gripRot } from "../builder.js";
import { ext, heartShape, lathe, noise3, paint, PI, polyShape, rbox, rod, TAU } from "../core.js";
import { blob, cyl, deform, disc, ellipsoid, extrude, faceted, sphere, surface, sweep, torus } from "../geo.js";
import { doubleSided, M, shaderSafeName, tint, tokenColor } from "../look.js";
import { labelPlate } from "../parts/controls.js";
import { gear } from "../parts/mech.js";
import { rockBlob } from "../parts/nature.js";
import { vessel } from "../parts/vessel.js";
const faceZ = (g) => {
  g.rotateX(PI / 2);
  return g;
};
const lay = (g) => {
  g.rotateX(-PI / 2);
  return g;
};
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
function rb(b, w, h, d, look, p, r, rot) {
  b.add(rbox(w, h, d, r ?? Math.min(6e-3, Math.min(w, h, d) * 0.3)), look, { p, r: rot });
}
function partLook(obj, name, look) {
  obj.getObjectByName(name)?.traverse((o) => {
    const m = o;
    if (m.isMesh) m.material = M(look);
  });
}
function vis(obj, name, v) {
  const o = obj.getObjectByName(name);
  if (o) o.visible = v;
}
function tag(pb, data) {
  Object.assign(pb.p.g.userData, data);
}
const XM = /* @__PURE__ */ new Map();
function fxMat(key, make) {
  let m = XM.get(key);
  if (!m) {
    m = make();
    m.name = shaderSafeName(`c314b_${key}`);
    XM.set(key, m);
  }
  return m;
}
let NO_SHADOW;
function noShadow(obj) {
  obj?.traverse((o) => {
    const m = o;
    if (!m.isMesh) return;
    m.castShadow = false;
    m.customDepthMaterial = NO_SHADOW ?? (NO_SHADOW = new ShaderMaterial({ vertexShader: "void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }", fragmentShader: "void main() { discard; }" }));
  });
}
const glowMat = (color, intensity = 0.8, opacity = 1, additive = false) => fxMat(`glow${color}|${intensity}|${opacity}|${additive}`, () => {
  const m = new MeshStandardMaterial({ color: new Color(color).multiplyScalar(0.12), emissive: color, emissiveIntensity: intensity, roughness: 0.4, metalness: 0 });
  if (opacity < 1 || additive) {
    m.transparent = true;
    m.opacity = opacity;
    m.depthWrite = false;
    if (additive) m.blending = AdditiveBlending;
    m.side = DoubleSide;
  }
  m.userData.fx = { color, intensity, opacity, additive };
  return m;
});
function partGlow(obj, name, color) {
  obj.getObjectByName(name)?.traverse((o) => {
    const m = o;
    const fx = m.isMesh ? m.material.userData.fx : void 0;
    if (fx) m.material = glowMat(color, fx.intensity, fx.opacity, fx.additive);
  });
}
const bubbleMat = () => fxMat("bubble", () => {
  const m = new MeshStandardMaterial({ color: 16777215, vertexColors: true, transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.1, depthWrite: false, emissive: 1381660 });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      "#include <dithering_fragment>",
      "#include <dithering_fragment>\n  float fr = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 2.2);\n  gl_FragColor.rgb += vColor.rgb * fr * 0.45;\n  gl_FragColor.a = clamp(opacity + fr * 0.75, 0.0, 1.0);"
    );
  };
  m.customProgramCacheKey = () => "c314b-bubble";
  return m;
});
const bubbleShardMat = () => fxMat("bubbleShard", () => {
  const m = new MeshStandardMaterial({ color: 16777215, vertexColors: true, transparent: true, opacity: 0.45, roughness: 0.05, metalness: 0.1, depthWrite: false, emissive: 2105384, side: DoubleSide });
  return m;
});
const grimeMat = (col, base, edge, fade) => fxMat(`grime${col}|${base}|${edge}|${fade}`, () => {
  const m = new MeshStandardMaterial({ color: col, roughness: 0.92, metalness: 0, transparent: true, opacity: base * (edge ? 0.55 : 1) * fade, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: edge ? -2 : -4, polygonOffsetUnits: edge ? -2 : -4 });
  m.userData.grime = { col, base, edge, fade };
  return m;
});
function smoothBlot(rx, ry, seed, amp = 0.18, n = 56, mirror = false) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU;
    const k = 1 + amp * (2 * noise3(Math.cos(a) * 1.1 + seed, Math.sin(a) * 1.1, seed * 0.31, 7) - 1) + amp * 0.45 * Math.sin(a * 3 + seed) + amp * 0.2 * Math.sin(a * 5 + seed * 2);
    pts.push([Math.cos(a) * rx * k, Math.sin(a) * ry * k * (mirror ? -1 : 1)]);
  }
  const g = new ShapeGeometry(polyShape(pts), 1);
  g.deleteAttribute("uv");
  return g;
}
function dripGeo(w, len) {
  const pts = [];
  const n = 10;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push([w / 2 * (1 - 0.55 * t) * (1 + 0.6 * Math.pow(1 - t, 4)), -t * (len - w * 0.4)]);
  }
  const br = w * 0.4;
  for (let i = 1; i < 9; i++) {
    const a = -(i / 9) * PI;
    pts.push([Math.cos(a) * br, -(len - br) + Math.sin(a) * br]);
  }
  for (let i = n; i >= 0; i--) {
    const t = i / n;
    pts.push([-(w / 2) * (1 - 0.55 * t) * (1 + 0.6 * Math.pow(1 - t, 4)), -t * (len - w * 0.4)]);
  }
  const g = new ShapeGeometry(polyShape(pts), 1);
  g.deleteAttribute("uv");
  return g;
}
function tongue(h, r, ph) {
  const g = lathe(
    [
      [0, 0],
      [r * 0.7, h * 0.05],
      [r, h * 0.22],
      [r * 0.85, h * 0.45],
      [r * 0.45, h * 0.72],
      [r * 0.12, h * 0.93],
      [0, h]
    ],
    9,
    80
  );
  return deform(
    g,
    (v) => {
      const t = v.y / h;
      v.x += Math.sin(t * 4 + ph) * r * 0.45 * t;
      v.z += Math.cos(t * 3.3 + ph) * r * 0.3 * t;
    },
    true
  );
}
function flames(b, o) {
  const f = b.part(o.name ?? "flames", { p: o.at ?? [0, 0, 0] });
  let s = o.seed * 97 + 13;
  const rnd = () => {
    s = s * 16807 % 2147483647;
    return s / 2147483647;
  };
  const red = glowMat(15214602, 0.9);
  const orange = glowMat(16740368, 1);
  const yellow = glowMat(16762928, 1.1);
  const white = glowMat(16773304, 1.3);
  for (let i = 0; i < o.n; i++) {
    const a = rnd() * TAU;
    const rr = i === 0 ? 0 : Math.sqrt(rnd());
    const x = Math.cos(a) * rr * o.rx;
    const z = Math.sin(a) * rr * o.rz;
    const h = o.H * (0.45 + 0.55 * (1 - rr * 0.8)) * (0.8 + 0.3 * rnd());
    const r = o.H * 0.13 * (0.8 + 0.4 * rnd());
    const ph = rnd() * TAU;
    f.add(tongue(h, r, ph), red, { p: [x, 0, z] });
    f.add(tongue(h * 0.74, r * 1.16, ph + 0.6), orange, { p: [x, 0, z] });
    f.add(tongue(h * 0.48, r * 1.26, ph + 1.1), yellow, { p: [x, 0, z] });
    if (i < Math.ceil(o.n / 2)) f.add(tongue(h * 0.26, r * 1.3, ph + 1.6), white, { p: [x, 0, z] });
  }
  return f;
}
const smokeMat = (lvl, op) => fxMat(`smoke${lvl}|${op}`, () => {
  const m = new MeshStandardMaterial({ color: new Color(4078135).lerp(new Color(12433843), lvl / 3), roughness: 1, metalness: 0, transparent: true, opacity: op, depthWrite: false });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      "#include <dithering_fragment>",
      "#include <dithering_fragment>\n  float fc = abs(dot(normalize(vViewPosition), normal));\n  gl_FragColor.a *= smoothstep(0.05, 0.85, fc);"
    );
  };
  m.customProgramCacheKey = () => "c314b-smoke";
  return m;
});
function smokePlume(b, o) {
  const sm = b.part("smoke", { p: o.at });
  for (let i = 0; i < o.n; i++) {
    const t = i / Math.max(1, o.n - 1);
    const lvl = Math.round(t * 3);
    const m = smokeMat(lvl, 0.5 - 0.08 * lvl);
    const r = o.r * (0.9 + 1.6 * t);
    const wob = Math.sin(i * 2.3 + o.seed) * o.r * 0.35;
    sm.add(blob([r * 1.2, r * 0.8, r * 1.05], { seed: i + o.seed, amp: 0.1, detail: 3, smoothDeg: 180 }), m, { p: [o.lean[0] * t * t + wob, t * o.rise, o.lean[1] * t * t + Math.cos(i * 1.7) * o.r * 0.2] });
  }
  return sm;
}
function wisps(b, o) {
  const w = b.part("out", { p: o.at });
  const m = smokeMat(2, 0.55);
  for (let k = 0; k < o.n; k++) {
    const a0 = k / o.n * TAU + o.seed;
    const x0 = Math.cos(a0) * o.spread * 0.5;
    const z0 = Math.sin(a0) * o.spread * 0.5;
    const pts = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      pts.push([x0 + Math.sin(t * 7 + k * 2) * o.h * 0.05 * t + t * o.h * 0.12, t * o.h * (0.75 + 0.25 * (k * 37 % 5) / 5), z0 + Math.cos(t * 6 + k) * o.h * 0.04 * t]);
    }
    w.add(sweep(pts, (t) => o.h * 0.03 * (0.35 + 1.2 * t) * (1 - t * t * t) + 2e-3, { seg: 40, radial: 8, caps: "round" }), m);
  }
  return w;
}
const CHESS_PROFILES = {
  P: [[0.17, 0.17], [0.12, 0.42], [0.22, 0.47], [0.12, 0.52], [0.2, 0.6], [0.22, 0.7], [0.18, 0.8], [0.09, 0.88], [0, 0.9]],
  R: [[0.26, 0.16], [0.22, 0.66], [0.33, 0.72], [0.33, 0.95], [0.25, 0.95], [0.25, 0.86], [0, 0.86]],
  N: [[0.27, 0.16], [0.26, 0.24], [0, 0.24]],
  B: [[0.18, 0.16], [0.12, 0.5], [0.25, 0.55], [0.13, 0.6], [0.21, 0.7], [0.23, 0.78], [0.13, 0.9], [0.05, 0.93], [0.08, 0.97], [0, 1]],
  Q: [[0.22, 0.16], [0.13, 0.58], [0.27, 0.63], [0.15, 0.68], [0.27, 0.88], [0.21, 0.9], [0.1, 0.92], [0, 0.94]],
  K: [[0.23, 0.16], [0.14, 0.6], [0.28, 0.65], [0.16, 0.7], [0.26, 0.86], [0.2, 0.88], [0, 0.9]]
};
const CHESS_H = { P: 0.045, R: 0.05, N: 0.056, B: 0.06, Q: 0.07, K: 0.078 };
function chessPiece(pb, kind, look, face) {
  const H = CHESS_H[kind];
  const base = [[0, 0], [0.42, 0], [0.42, 0.06], [0.3, 0.11]];
  const S = 0.043;
  pb.add(lathe([...base, ...CHESS_PROFILES[kind]].map(([r, y]) => [r * S, y * H]), 8, 50), look);
  if (kind === "R") for (let i = 0; i < 4; i++) {
    const a = i / 4 * TAU + PI / 4;
    pb.add(new BoxGeometry(75e-4, 75e-4, 45e-4), look, { p: [Math.cos(a) * 0.29 * S, H * 0.95 + 34e-4, Math.sin(a) * 0.29 * S], r: [0, PI / 2 - a, 0] });
  }
  if (kind === "Q") pb.add(sphere(38e-4, 10, 6), look, { p: [0, H * 0.94 + 3e-3, 0] });
  if (kind === "K") {
    pb.add(new BoxGeometry(45e-4, 0.014, 45e-4), look, { p: [0, H * 0.9 + 6e-3, 0] });
    pb.add(new BoxGeometry(0.012, 45e-4, 45e-4), look, { p: [0, H * 0.9 + 8e-3, 0] });
  }
  if (kind === "N") {
    const head = polyShape(
      [
        [-0.26, 0.2],
        [0.24, 0.2],
        [0.2, 0.42],
        [0.1, 0.52],
        [0.4, 0.62],
        [0.46, 0.72],
        [0.36, 0.8],
        [0.1, 0.93],
        [0.02, 1],
        [-0.06, 0.9],
        [-0.22, 0.84],
        [-0.32, 0.6]
      ].map(([x, y]) => [x * 0.043, y * H])
    );
    pb.add(ext(head, 0.01, 2e-3, 2, 6, 40), look, { p: [face > 0 ? 5e-3 : -5e-3, 0, 0], r: [0, face > 0 ? -PI / 2 : PI / 2, 0] });
  }
}
const LUDO = { R: 14170415, G: 3843669, Y: 15909424, B: 3110088, W: 16183782, W2: 15327696 };
function ludoCell(i, j) {
  const home = (i < 6 || i > 8) && (j < 6 || j > 8);
  if (home) {
    const col = i < 6 ? j < 6 ? LUDO.R : LUDO.B : j < 6 ? LUDO.G : LUDO.Y;
    const li = i < 6 ? i : i - 9;
    const lj = j < 6 ? j : j - 9;
    return li >= 1 && li <= 4 && lj >= 1 && lj <= 4 ? LUDO.W : col;
  }
  if (j === 7 && i >= 1 && i <= 5 || j === 6 && i === 1) return LUDO.R;
  if (i === 7 && j >= 1 && j <= 5 || j === 1 && i === 8) return LUDO.G;
  if (j === 7 && i >= 9 && i <= 13 || j === 8 && i === 13) return LUDO.Y;
  if (i === 7 && j >= 9 && j <= 13 || j === 13 && i === 6) return LUDO.B;
  return (i + j) % 2 ? LUDO.W2 : LUDO.W;
}
function ludoTrack() {
  const out = [];
  const run = (fixed, k, from, to) => {
    const st = to >= from ? 1 : -1;
    for (let v = from; v !== to + st; v += st) out.push(fixed === "row" ? [v, k] : [k, v]);
  };
  run("row", 6, 1, 5);
  run("col", 6, 5, 0);
  run("row", 0, 7, 8);
  run("col", 8, 1, 5);
  run("row", 6, 9, 14);
  run("col", 14, 7, 8);
  run("row", 8, 13, 9);
  run("col", 8, 9, 14);
  run("row", 14, 7, 6);
  run("col", 6, 13, 9);
  run("row", 8, 5, 0);
  run("col", 0, 7, 6);
  return out;
}
function octTier(b, r, y0, h, look, band) {
  b.add(lathe([[0, y0], [r + 4e-3, y0], [r + 4e-3, y0 + 7e-3], [r, y0 + 0.011], [r - 2e-3, y0 + h], [0, y0 + h]], 8, 30, PI / 8), look);
  b.add(lathe([[r - 3e-3, y0 + h - 6e-3], [r + 3e-3, y0 + h - 6e-3], [r + 3e-3, y0 + h + 4e-3], [r - 3e-3, y0 + h + 4e-3]], 8, 30, PI / 8), band);
}
const BALLOON = { red: 15216687, blue: 3108832, yellow: 16238127, green: 4177743, purple: 9195480, orange: 16088866, heart: 15217743, animal: 4634864 };
const NOTE = { yellow: 16770155, pink: 16752584, blue: 9425151, green: 12054410, orange: 16757596 };
const HB = { gate: { w: 0.9, h: 0.13 }, city: { w: 1.2, h: 0.14 }, base: { w: 0.7, h: 0.12 }, boss: { w: 1.5, h: 0.22 } };
const HB_FILL = { ok: 1900362, mid: 16761856, low: 16718876 };
const ORB_PHASE = { inhale: 1104127, hold: 3828991, exhale: 10109183, rest: 16752688 };
const ORB_Y = 0.25;
const ORB_R = 0.1;
const ORB_BASE = 0.052;
const GOAL_GLOW = { idle: 53503, ok: 1638220, bad: 16719406 };
const hex = (n) => `#${n.toString(16).padStart(6, "0")}`;
const lib314b = {
  // ================================================================ P0
  goalZone: {
    desc: "Goal / drop-zone marker: floor ring (0.6 m, 2 cm rubber pad with a rounded edge, a glowing ring, faint glowing inner field, target dot, dashed ring and inward chevrons; a red X replaces the dot when bad), bin (0.42 x 0.36 m open drop bin: grey panels with a light trim band, glowing rim and inner lip, glowing floor, corner bumpers and down arrows on every side) or socket (0.2 m bolted plate with a keyed collar (key tab inside, printed pointer) and glowing cup). Anchor zone (+ inside on the bin, mount0 on the socket); state status idle / ok / bad recolours the glow",
    category: "game",
    tags: ["goal", "target", "drop zone", "socket", "marker", "bin", "sorter", "snap", "checkpoint"],
    variants: ["floor", "bin", "socket"],
    slots: { base: "rubber.black", body: "plastic.dark", trim: "metal.brushed", mark: "paint.accent", glow: "glow.interact" },
    anchors: ["zone"],
    budget: "medium",
    heroScale: 1,
    states: {
      status: {
        desc: "glow colour: idle (cyan, or the glow slot colour), ok (green, accepted), bad (red, wrong item)",
        default: "idle",
        values: ["idle", "ok", "bad"],
        apply: (obj, v) => {
          const g = obj.getObjectByName("glow");
          const idle = Number(g?.userData.idle ?? GOAL_GLOW.idle);
          partGlow(obj, "glow", v === "ok" ? GOAL_GLOW.ok : v === "bad" ? GOAL_GLOW.bad : idle);
          noShadow(obj.getObjectByName("glow"));
          vis(obj, "iconBad", v === "bad");
          vis(obj, "iconOk", v !== "bad");
          vis(obj, "chev", v !== "bad");
          vis(obj, "chevBad", v === "bad");
        }
      }
    },
    gallery: { bin: { variant: "bin" }, binOk: { variant: "bin", state: { status: "ok" } }, socket: { variant: "socket", state: { status: "ok" } }, floorBad: { state: { status: "bad" } } },
    build(c) {
      const b = c.b;
      const g = b.part("glow");
      const idleCol = c.overridden("glow") ? new Color(M(c.slot("glow")).color).getHex() : GOAL_GLOW.idle;
      tag(g, { idle: idleCol });
      const glow = glowMat(idleCol);
      if (c.variant === "bin") {
        const W = 0.42;
        const H = 0.36;
        const t = 0.022;
        const panel = c.m("body", M(5002078, "plastic"));
        const band = c.m("trim", M(12107978, "plastic"));
        rb(b, W, 0.03, W, panel, [0, 0.015, 0], 8e-3);
        for (const s of [-1, 1]) {
          rb(b, t, H - 0.024, W - 0.03, panel, [s * (W - t) / 2, 0.012 + (H - 0.024) / 2, 0], 7e-3);
          rb(b, W - 0.03, H - 0.024, t, panel, [0, 0.012 + (H - 0.024) / 2, s * (W - t) / 2], 7e-3);
          rb(b, W - 0.026, 0.04, t + 8e-3, band, [0, H * 0.3, s * (W - t) / 2], 6e-3);
          rb(b, t + 8e-3, 0.04, W - 0.026, band, [s * (W - t) / 2, H * 0.3, 0], 6e-3);
          rb(b, W - 0.026, 0.018, t + 6e-3, band, [0, H - 0.024, s * (W - t) / 2], 6e-3);
          rb(b, t + 6e-3, 0.018, W - 0.026, band, [s * (W - t) / 2, H - 0.024, 0], 6e-3);
        }
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(rbox(0.04, H - 0.01, 0.04, 0.014), c.m("base"), { p: [sx * (W - 0.03) / 2, (H - 0.01) / 2, sz * (W - 0.03) / 2] });
        const rimY = H - 0.012;
        const lipY = H - 0.034;
        const inner = W - 2 * t;
        for (const s of [-1, 1]) {
          rb(g, W - 0.05, 0.012, t * 0.7, glow, [0, rimY + 6e-3, s * (W - t) / 2], 4e-3);
          rb(g, t * 0.7, 0.012, W - 0.05, glow, [s * (W - t) / 2, rimY + 6e-3, 0], 4e-3);
          rb(g, inner, 0.012, 0.01, glow, [0, lipY, s * (inner / 2 - 4e-3)], 4e-3);
          rb(g, 0.01, 0.012, inner - 0.02, glow, [s * (inner / 2 - 4e-3), lipY, 0], 4e-3);
        }
        g.add(cyl(0.12, 3e-3, 32), glow, { p: [0, 0.03, 0] });
        g.add(lay(torus(0.15, 4e-3, 6, 40)), glow, { p: [0, 0.032, 0] });
        const arrow = polyShape([[-0.032, 0.06], [0.032, 0.06], [0.032, 5e-3], [0.07, 5e-3], [0, -0.065], [-0.07, 5e-3], [-0.032, 5e-3]]);
        for (let i = 0; i < 4; i++) {
          const a = i * PI / 2;
          g.add(ext(arrow, 3e-3, 1e-3, 1, 4, 40), glow, { p: [Math.sin(a) * (W / 2 + 4e-3), H * 0.62, Math.cos(a) * (W / 2 + 4e-3)], r: [0, a, 0] });
        }
        b.mark("zone", [0, 0.033, 0]);
        b.mark("inside", [0, 0.033, 0]);
      } else if (c.variant === "socket") {
        rb(b, 0.2, 0.02, 0.2, c.m("body"), [0, 0.01, 0], 6e-3);
        rb(b, 0.17, 4e-3, 0.17, c.m("trim"), [0, 0.0205, 0], 3e-3);
        b.add(lathe([[0.045, 0.022], [0.064, 0.022], [0.067, 0.032], [0.062, 0.047], [0.05, 0.049], [0.045, 0.042], [0.045, 0.022]], 36, 40), c.m("trim"));
        rb(b, 0.012, 0.022, 0.012, c.m("trim"), [0, 0.034, 0.047], 3e-3);
        b.add(lay(ext(polyShape([[-0.012, -8e-3], [0.012, -8e-3], [0, 8e-3]]), 12e-4, 0, 1, 1, 40)), c.m("mark"), { p: [0, 0.0225, 0.077], r: [0, PI, 0] });
        b.add(cyl(0.045, 2e-3, 28), c.m("base"), { p: [0, 0.0215, 0] });
        g.add(cyl(0.03, 15e-4, 28), glowMat(idleCol, 1, 0.35), { p: [0, 0.0236, 0] });
        g.add(lay(torus(0.038, 45e-4, 6, 36)), glow, { p: [0, 0.0245, 0] });
        g.add(lay(torus(0.0565, 26e-4, 5, 40)), glow, { p: [0, 0.0485, 0] });
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(sphere(8e-3, 10, 6).scale(1, 0.5, 1), "metal.steel", { p: [sx * 0.078, 0.0225, sz * 0.078] });
        b.mark("zone", [0, 0.024, 0]);
        b.mark("mount0", [0, 0.024, 0]);
      } else {
        const R = 0.3;
        const T = 0.02;
        const edge = [];
        for (let i = 0; i <= 6; i++) {
          const a = -PI / 2 + i / 6 * PI;
          edge.push([R - 8e-3 + Math.cos(a) * 8e-3, T / 2 + Math.sin(a) * (T / 2)]);
        }
        b.add(lathe([[0, 0], ...edge, [R - 0.016, T], [0, T]], 64, 40), c.m("base"));
        g.add(lay(torus(R - 0.032, 8e-3, 6, 64)), glow, { p: [0, T, 0] });
        g.add(lay(torus(0.075, 6e-3, 6, 40)), glow, { p: [0, T, 0] });
        const field = g.part("field");
        field.add(lathe([[0.07, 0], [R - 0.04, 0]], 64, 10).rotateX(PI), glowMat(idleCol, 1.2, 0.25), { p: [0, T + 12e-4, 0] });
        field.add(disc(0.068, 40), glowMat(idleCol, 1.2, 0.4), { p: [0, T + 12e-4, 0] });
        const ok = g.part("iconOk");
        ok.add(lay(torus(0.045, 35e-4, 6, 40)), glow, { p: [0, T + 2e-3, 0] });
        ok.add(cyl(0.02, 4e-3, 28), glow, { p: [0, T, 0] });
        const bad = b.part("iconBad");
        for (const a of [PI / 4, -PI / 4]) rb(bad, 0.1, 5e-3, 0.018, glowMat(GOAL_GLOW.bad, 1.2), [0, T + 25e-4, 0], 2e-3, [0, a, 0]);
        bad.p.g.visible = false;
        for (let i = 0; i < 18; i++) {
          const a = i / 18 * TAU;
          rb(b, 0.045, 3e-3, 0.012, "paint.white", [Math.cos(a) * 0.215, T + 5e-4, Math.sin(a) * 0.215], 15e-4, [0, PI / 2 - a, 0]);
        }
        const chev = polyShape([[-0.045, -0.015], [0, 0.02], [0.045, -0.015], [0.045, 6e-3], [0, 0.041], [-0.045, 6e-3]]);
        const chv = b.part("chev");
        const chvBad = b.part("chevBad");
        for (let i = 0; i < 4; i++) {
          const a = i / 4 * TAU + PI / 4;
          const at = { p: [Math.cos(a) * 0.15, T + 8e-4, Math.sin(a) * 0.15], r: [0, PI / 2 - a, 0] };
          chv.add(lay(ext(chev, 2e-3, 8e-4, 1, 4, 40)), c.m("mark"), at);
          chvBad.add(lay(ext(chev, 2e-3, 8e-4, 1, 4, 40)), "paint.white", at);
        }
        chvBad.p.g.visible = false;
        b.mark("zone", [0, T, 0]);
      }
    }
  },
  healthBar: {
    desc: "In-world 3D health bar, readable from both sides: framed track (light grey when drained) with a deep glowing fill that shrinks from the right and shifts green > yellow > red, segment notches and an emblem badge on the left: gate (0.9 m, riveted dark-wood and iron frame, shield + portcullis), city (1.2 m, steel-blue frame, skyline), base (0.7 m, dark metal and brass, flag) or boss (1.5 m x 0.3 m, thick black frame with red trim, gold spikes and a horned skull plate). Origin at the bottom centre: hang it above the target. Anchor fill (pivot at the empty end); state value 0..1",
    category: "game",
    tags: ["health", "hp", "bar", "life", "ui", "hud", "gate", "boss", "progress", "meter", "tower defense"],
    variants: ["gate", "city", "base", "boss"],
    slots: { frame: "metal.dark", trim: "metal.brass", badge: "paint.white", emblem: "paint.secondary" },
    anchors: ["fill"],
    heroScale: 1,
    states: {
      value: {
        desc: "health 0..1: fill length and colour green (> 0.5) > yellow (0.25..0.5) > red (< 0.25)",
        default: 0.75,
        range: [0, 1],
        apply: (obj, v) => {
          const n = clamp(Number(v));
          const f = obj.getObjectByName("fill");
          if (f) {
            f.scale.x = Math.max(1e-3, n);
            f.visible = n > 1e-3;
          }
          partGlow(obj, "fill", n > 0.5 ? HB_FILL.ok : n > 0.25 ? HB_FILL.mid : HB_FILL.low);
        }
      }
    },
    gallery: { low: { state: { value: 0.2 } }, city: { variant: "city", state: { value: 0.45 } }, base: { variant: "base" }, boss: { variant: "boss", state: { value: 0.9 } } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const boss = v === "boss";
      const { w, h: FH } = HB[v] ?? HB.gate;
      const frame = c.m("frame", v === "gate" ? "wood.dark" : v === "city" ? M(4025247, "metal") : boss ? "lacquer.black" : void 0);
      const trim = c.m("trim", v === "gate" ? "metal.iron" : v === "city" ? "metal.chrome" : boss ? M(13833756, "lacquer") : void 0);
      const br = FH * (boss ? 0.74 : 0.76);
      const cy = br + 4e-3;
      const D = boss ? 0.07 : 0.05;
      const rail = FH * 0.13;
      const fillH = FH * 0.68;
      for (const s of [-1, 1]) rb(b, w + 0.05, rail, D, frame, [5e-3, cy + s * (FH / 2 - rail / 2), 0], Math.min(0.012, rail * 0.45));
      rb(b, 0.045, FH, D, frame, [w / 2 + 0.025, cy, 0], 0.018);
      for (const zs of [-1, 1]) {
        rb(b, 0.032, FH * 0.72, 4e-3, trim, [w / 2 + 0.025, cy, zs * (D / 2 + 15e-4)], 18e-4);
        for (const sy of [-1, 1]) b.add(sphere(45e-4, 8, 5).scale(1, 1, 0.6), "metal.steel", { p: [w / 2 + 0.025, cy + sy * FH * 0.24, zs * (D / 2 + 35e-4)] });
      }
      rb(b, w, FH - 2 * rail + 6e-3, 0.01, M(9080984, "satin"), [0, cy, 0], 3e-3);
      const f = b.part("fill", { p: [-w / 2 + 4e-3, cy, 0] });
      f.add(rbox(w - 8e-3, fillH, 0.03, 5e-3), glowMat(HB_FILL.ok), { p: [(w - 8e-3) / 2, 0, 0] });
      const n = boss ? 20 : 10;
      for (let i = 1; i < n; i++) rb(b, 6e-3, FH - 2 * rail - 1e-3, 0.034, M(2303532, "satin"), [-w / 2 + w * i / n, cy, 0], 1e-3);
      if (v === "gate") {
        for (const s of [-1, 1])
          for (const zs of [-1, 1]) {
            for (let i = 0; i <= 8; i++) b.add(sphere(55e-4, 8, 5).scale(1, 1, 0.6), trim, { p: [-w / 2 + i * w / 8, cy + s * (FH / 2 - rail / 2), zs * D / 2] });
            rb(b, 0.05, rail + 4e-3, 4e-3, trim, [w / 2 - 0.01, cy + s * (FH / 2 - rail / 2), zs * (D + 4e-3) / 2], 15e-4);
          }
      } else if (v === "city" || v === "base") {
        for (const s of [-1, 1])
          for (const zs of [-1, 1]) {
            rb(b, w + 0.02, rail * 0.42, 3e-3, trim, [0, cy + s * (FH / 2 - rail / 2), zs * D / 2 + zs * 12e-4], 1e-3);
            for (let i = 0; i <= 8; i++) b.add(sphere(32e-4, 6, 4).scale(1, 1, 0.6), "metal.steel", { p: [-w / 2 + 0.01 + i * (w - 0.02) / 8, cy + s * (FH / 2 - rail / 2), zs * D / 2 + zs * 3e-3] });
          }
      } else {
        for (const s of [-1, 1]) for (const zs of [-1, 1]) rb(b, w + 0.04, rail * 0.32, 4e-3, trim, [5e-3, cy + s * (FH / 2 - rail / 2), zs * D / 2], 15e-4);
        for (let i = 0; i < 9; i++) {
          const x = -w / 2 + 0.12 + i * (w - 0.2) / 8;
          const hh = i % 2 ? 0.065 : 0.1;
          b.add(lathe([[0, 0], [0.026, 0], [0.02, hh * 0.15], [0, hh]], 8, 30), "metal.gold", { p: [x, cy + FH / 2 - 4e-3, 0] });
          if (i % 2 === 0) b.add(lathe([[0, 0], [0.02, 0], [0.015, 8e-3], [0, 0.05]], 8, 30).rotateX(PI), "metal.gold", { p: [x, cy - FH / 2 + 4e-3, 0] });
        }
      }
      const bx = -w / 2 - 0.012;
      const Db = D - 0.018;
      b.add(faceZ(cyl(br, Db, 32)), frame, { p: [bx, cy, -Db / 2] });
      const em = c.m("emblem");
      const k = br * 0.85;
      for (const zs of [1, -1]) {
        const z = zs * Db / 2;
        b.add(torus(br, 8e-3, 6, 36), trim, { p: [bx, cy, z] });
        const e = b.at({ p: [bx, cy, z], r: [0, zs > 0 ? 0 : PI, 0] });
        e.add(faceZ(cyl(br - 6e-3, 4e-3, 32)), c.m("badge", boss ? "lacquer.red" : void 0));
        const ee = e.at({ p: [0, 0, 4e-3] });
        if (v === "gate") {
          const sh = polyShape([[-0.55 * k, 0.55 * k], [0.55 * k, 0.55 * k], [0.55 * k, -0.05 * k], [0, -0.7 * k], [-0.55 * k, -0.05 * k]]);
          ee.add(ext(sh, 4e-3, 15e-4, 1, 4, 40), em);
          for (const x of [-0.25, 0, 0.25]) rb(ee, 7e-3, k * 0.9, 4e-3, "metal.dark", [x * k, 0.02 * k, 4e-3], 15e-4);
          rb(ee, k * 0.9, 7e-3, 4e-3, "metal.dark", [0, 0.18 * k, 45e-4], 15e-4);
        } else if (v === "city") {
          const sky = c.m("emblem", M(1912650, "satin"));
          const blds = [[-0.5, 0.2, 0.55], [-0.26, 0.24, 0.85], [0, 0.26, 1.2], [0.26, 0.22, 0.7], [0.5, 0.2, 0.45]];
          rb(ee, 1.25 * k, 0.1 * k, 5e-3, sky, [0, -0.6 * k, 0], 2e-3);
          for (const [x, bw, bh] of blds) {
            rb(ee, bw * k, bh * k, 5e-3, sky, [x * k, -0.55 * k + bh * k / 2, 0], 15e-4);
            ee.add(new PlaneGeometry(bw * k * 0.45, bh * k * 0.7), glowMat(16762976, 0.9), { p: [x * k, -0.55 * k + bh * k * 0.52, 27e-4] });
          }
          ee.add(lathe([[0, 0], [0.04 * k, 0], [0, 0.3 * k]], 6, 30), sky, { p: [0, 0.65 * k, 0] });
        } else if (v === "base") {
          ee.add(rod([-0.3 * k, -0.6 * k, 0], [-0.3 * k, 0.65 * k, 0], 4e-3, 4e-3, 8), "metal.steel");
          ee.add(ext(polyShape([[-0.28 * k, 0.62 * k], [0.55 * k, 0.4 * k], [-0.28 * k, 0.12 * k]]), 3e-3, 1e-3, 1, 4, 40), c.m("emblem", "paint.primary"));
          rb(ee, 0.6 * k, 0.12 * k, 5e-3, em, [-0.3 * k, -0.6 * k, 0], 2e-3);
        } else {
          ee.add(ellipsoid(0.46 * k, 0.42 * k, 0.1 * k, 16, 10), "ceramic.white", { p: [0, 0.1 * k, 3e-3] });
          rb(ee, 0.44 * k, 0.24 * k, 0.08 * k, "ceramic.white", [0, -0.3 * k, 3e-3], 4e-3);
          for (const x of [-0.13, 0, 0.13]) rb(ee, 0.05 * k, 0.12 * k, 0.01, "ink", [x * k, -0.36 * k, 3e-3 + 0.04 * k], 2e-3);
          b.add(sphere(0.06 * k, 8, 6).scale(1, 0.7, 0.4), "ink", { p: [bx, cy - 0.06 * k, z + zs * (0.1 * k + 6e-3)] });
          for (const s of [-1, 1]) {
            ee.add(sphere(0.11 * k, 10, 6).scale(1, 0.9, 0.3), glowMat(16719888, 1.4), { p: [s * 0.18 * k, 0.08 * k, 3e-3 + 0.08 * k] });
            ee.add(sweep([[s * 0.36 * k, 0.28 * k, 0], [s * 0.66 * k, 0.5 * k, 0], [s * 0.62 * k, 0.86 * k, 0]], (t) => 0.11 * k * (1 - t) + 3e-3, { seg: 10, radial: 8 }), "ceramic.clay");
          }
        }
      }
    }
  },
  partyBalloon: {
    desc: "Party balloon on a curly string (1.2 m overall: 0.31 m glossy latex teardrop with a narrow neck and tied knot, 0.85 m string curling down to a small foil-wrapped weight); 6 colours, a foil heart, or a twisted balloon dog (0.3 m, stands on its legs). Anchors knot (balloon neck / dog tail) and grip (ribbon end / dog back)",
    category: "game",
    tags: ["balloon", "party", "birthday", "pop", "darts", "heart", "balloon animal", "festival"],
    variants: ["red", "blue", "yellow", "green", "purple", "orange", "heart", "animal"],
    slots: { body: "plastic.primary", ribbon: "paper.white" },
    anchors: ["knot", "grip"],
    tool: { shape: "stick", forward: [0, 1, 0] },
    budget: "medium",
    heroScale: 1.2,
    gallery: {
      blue: { variant: "blue" },
      yellow: { variant: "yellow" },
      green: { variant: "green" },
      purple: { variant: "purple" },
      orange: { variant: "orange" },
      heart: { variant: "heart" },
      animal: { variant: "animal" }
    },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const col = c.m("body", M(BALLOON[v] ?? BALLOON.red, v === "heart" ? "metal" : "gloss"));
      if (v === "animal") {
        const r = 0.022;
        const sau = (a, e, rr = r) => {
          const len = Math.hypot(e[0] - a[0], e[1] - a[1], e[2] - a[2]);
          const q = Math.min(0.45, 0.01 / len);
          b.add(
            sweep([a, [(a[0] + e[0]) / 2, (a[1] + e[1]) / 2, (a[2] + e[2]) / 2], e], (t) => {
              const d = Math.min(t, 1 - t);
              const k = d < q ? 0.6 + 0.4 * Math.sin(d / q * PI / 2) : 1;
              return rr * k * (1 - 0.06 * Math.pow(2 * t - 1, 2));
            }, { seg: 14, radial: 12, caps: "round" }),
            col
          );
        };
        const pinch = (p, rr = r) => b.add(sphere(rr * 0.6, 10, 8), col, { p });
        const hipY = 0.1;
        for (const sx of [-1, 1]) {
          sau([sx * 0.03, r * 0.62, 0.06], [sx * 0.012, hipY - 6e-3, 0.055]);
          sau([sx * 0.03, r * 0.62, -0.065], [sx * 0.012, hipY - 6e-3, -0.06]);
        }
        pinch([0, hipY, 0.058]);
        pinch([0, hipY, -0.063]);
        sau([0, hipY + 4e-3, 0.05], [0, hipY + 4e-3, -0.055], 0.024);
        sau([0, hipY + 0.01, 0.07], [0, 0.17, 0.09]);
        pinch([0, 0.178, 0.095]);
        b.add(sphere(0.028, 16, 12).scale(1, 0.95, 1.05), col, { p: [0, 0.195, 0.1] });
        sau([0, 0.192, 0.118], [0, 0.183, 0.19], 0.02);
        b.add(sphere(65e-4, 10, 8), M(1052690, "gloss"), { p: [0, 0.184, 0.205] });
        for (const sx of [-1, 1]) {
          pinch([sx * 0.016, 0.215, 0.095], 0.02);
          sau([sx * 0.018, 0.218, 0.093], [sx * 0.058, 0.252, 0.05], 0.016);
          b.add(sphere(45e-4, 10, 8), M(1052690, "gloss"), { p: [sx * 0.016, 0.205, 0.122] });
        }
        sau([0, hipY + 8e-3, -0.072], [0, 0.17, -0.1], 0.016);
        b.add(lathe([[0, 0], [4e-3, 1e-3], [65e-4, 5e-3], [4e-3, 9e-3], [6e-3, 0.012], [0, 0.013]], 12, 50), col, { p: [0, 0.172, -0.102], r: [-0.4, 0, 0] });
        b.mark("knot", [0, 0.184, -0.106]);
        b.mark("grip", [0, hipY + 0.03, -0.01], gripRot([0, 1, 0], [0, 0, 1]));
        return;
      }
      const L = 0.85;
      const pts = [];
      const curlTop = 0.2;
      const cr = 0.015;
      for (let i = 0; i <= 16; i++) {
        const t = i / 16;
        const y = L - 8e-3 - t * (L - 8e-3 - curlTop);
        pts.push([Math.sin(t * 3) * 0.012 * t, y, Math.sin(t * 2.2) * 6e-3]);
      }
      const x0 = pts[pts.length - 1][0];
      const z0 = pts[pts.length - 1][2];
      for (let i = 1; i <= 48; i++) {
        const t = i / 48;
        const a = t * 3 * TAU;
        const k = Math.min(1, t * 6) * Math.min(1, (1 - t) * 6);
        pts.push([x0 * (1 - t) + Math.sin(a) * cr * k, curlTop - t * (curlTop - 0.044), z0 * (1 - t) + (Math.cos(a) - 1) * cr * k]);
      }
      b.add(sweep(pts, 11e-4, { seg: 110, radial: 5 }), c.m("ribbon"));
      const wt = lathe([[0, 0], [0.022, 0], [0.025, 6e-3], [0.024, 0.026], [0.02, 0.034], [8e-3, 0.039], [9e-3, 0.044], [0, 0.046]], 12, 30);
      b.add(deform(wt, (q) => {
        const k = 1 + 0.06 * Math.sin(Math.atan2(q.z, q.x) * 6 + q.y * 300);
        q.x *= k;
        q.z *= k;
      }), M(new Color(BALLOON[v] ?? BALLOON.red).lerp(new Color(16777215), 0.25).getHex(), "metal"));
      b.add(lathe([[0, -9e-3], [45e-4, -85e-4], [8e-3, -5e-3], [95e-4, -1e-3], [85e-4, 3e-3], [6e-3, 5e-3], [48e-4, 7e-3], [46e-4, 0.013], [0, 0.0135]], 16, 60), col, { p: [0, L, 0] });
      if (v === "heart") {
        const g = extrude(heartShape(0.25), 0.016, { bevel: 0.016, bevelSegs: 6, curveSegs: 20, deg: 70 });
        b.add(g, col, { p: [0, L + 0.034, -8e-3] });
        b.add(rbox(0.016, 0.034, 4e-3, 15e-4), col, { p: [0, L + 0.024, 0] });
        b.add(rbox(0.02, 6e-3, 6e-3, 2e-3), col, { p: [0, L + 0.01, 0] });
      } else {
        const prof = [[0, 4e-3], [48e-4, 4e-3], [52e-4, 0.01]];
        for (let i = 1; i <= 26; i++) {
          const th = 0.1 + i / 26 * (PI - 0.1);
          const u = (1 - Math.cos(th)) / 2;
          const rr = i === 26 ? 0 : Math.max(55e-4, 0.158 * Math.sin(th) * (0.55 + 0.45 * u));
          prof.push([rr, 0.01 + 0.302 * u]);
        }
        const g = lathe(prof, 40, 85);
        tint(g, (x, y, z) => 1 + 0.12 * clamp(y / 0.31 * 1.2 - 0.3) * clamp(0.5 - x * 4 + z * 3));
        b.add(g, col, { p: [0, L + 6e-3, 0] });
      }
      b.mark("knot", [0, L, 0]);
      b.mark("grip", [0, 0.03, 0], gripRot([0, 1, 0], [0, 0, 1]));
    }
  },
  grimeSplat: {
    desc: "Flat two-sided grime / dirt decal facing +Z (layers stacked 0.5 / 1.1 / 1.6 mm off z = 0, bottom edge on y = 0): wall grime (0.6 x 0.45 m clustered soft green-brown blotches with dark cores, lobed translucent rims and short sagging runs), car dirt (0.5 x 0.2 m brown-grey road spatter: one long smear plus many small dots) or window grime (0.5 x 0.5 m translucent wiped smears). Blotches are parts grime0..N; state clean 0..1 erodes their edges, shrinks and fades them until gone",
    category: "game",
    tags: ["dirt", "grime", "mud", "stain", "decal", "clean", "wash", "scrub", "car wash", "window"],
    variants: ["wall", "car", "window"],
    slots: { dirt: "soil" },
    anchors: ["grime0"],
    states: {
      clean: {
        desc: "0 = fully dirty, 1 = spotless (rims fade first, then cores shrink and fade, staggered per blotch)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const n = clamp(Number(v));
          obj.traverse((o) => {
            if (!/^grime\d+$/.test(o.name)) return;
            const off = Number(o.userData.t ?? 0);
            const p = clamp((n - off) / 0.65);
            o.visible = p < 0.999;
            const s = 1 - 0.4 * p;
            o.scale.set(s, s, 1);
            o.traverse((m) => {
              const me = m;
              const gd = me.isMesh ? me.material.userData.grime : void 0;
              if (!gd) return;
              const fade = gd.edge ? clamp(1 - p * 1.8) : clamp(1 - p * 0.9);
              me.visible = fade > 0.04;
              me.material = grimeMat(gd.col, gd.base, gd.edge, Math.round(fade * 10) / 10);
            });
          });
          noShadow(obj);
        }
      }
    },
    gallery: { half: { state: { clean: 0.5 } }, car: { variant: "car" }, window: { variant: "window" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const tint0 = c.overridden("dirt") ? new Color(M(c.slot("dirt")).color).getHex() : 0;
      const cfg = v === "car" ? { w: 0.5, h: 0.3, n: 4, size: 0.04, core: 4865845, rim: 8746854, op: 0.92, drips: 0, dots: 70 } : v === "window" ? { w: 0.5, h: 0.5, n: 7, size: 0.075, core: 6248266, rim: 10129791, op: 0.55, drips: 0, dots: 8 } : { w: 0.6, h: 0.45, n: 8, size: 0.075, core: 4079657, rim: 8419418, op: 0.9, drips: 3, dots: 16 };
      const core = tint0 || cfg.core;
      const rim = tint0 ? new Color(tint0).lerp(new Color(16777215), 0.35).getHex() : cfg.rim;
      const coreM = grimeMat(core, cfg.op, false, 1);
      const rimM = grimeMat(rim, cfg.op, true, 1);
      const centres = [];
      for (let i = 0; i < cfg.n; i++) {
        const big = i === 0;
        let x = big ? 0 : (c.rnd() - 0.5) * (cfg.w - cfg.size * 2.4);
        let y = big ? cfg.h * 0.55 : cfg.size * 1.2 + c.rnd() * (cfg.h - cfg.size * 2.4);
        let r = cfg.size * (big ? 1.4 : 0.5 + 0.55 * c.rnd());
        let sx = 1.15;
        let sy = 1;
        if (v === "car") {
          sx = big ? 3.2 : 1.1;
          sy = big ? 0.75 : 1;
          if (big) {
            x = -0.02;
            y = cfg.h * 0.42;
            r = 0.055;
          }
        } else if (v === "window") {
          sx = 1.6;
          sy = 0.8;
        }
        if (!big && v !== "car") {
          const q = centres.reduce((a2, c2) => Math.hypot(c2.x - x, c2.y - y) < Math.hypot(a2.x - x, a2.y - y) ? c2 : a2, centres[0]);
          const d = Math.hypot(x - q.x, (y - q.y) * (q.hx / q.hy));
          const lim = q.hx + r * sx * 0.85;
          if (d > lim) {
            x = q.x + (x - q.x) * lim / d;
            y = q.y + (y - q.y) * lim / d;
          }
        }
        const part = b.part(`grime${i}`, { p: [x, y, 0] });
        tag(part, { t: 0.35 * (i * 5 % cfg.n) / cfg.n });
        const seed = i * 3.1 + c.seed;
        const dz = i * 4e-5;
        part.add(smoothBlot(r * sx * 1.18, r * sy * 1.18, seed, 0.2), rimM, { p: [0, 0, 5e-4 + dz] });
        if (v !== "car" || !big)
          for (const sd of [-1, 1]) part.add(smoothBlot(r * sx * 0.62, r * sy * 0.55, seed + sd * 1.7, 0.22, 36), rimM, { p: [sd * r * sx * 0.62, sd * r * sy * 0.28 * Math.sin(seed), 5e-4 + dz], r: [0, 0, sd * 0.5] });
        part.add(smoothBlot(r * sx * 0.82, r * sy * 0.82, seed + 0.7, 0.24), coreM, { p: [0, 0, 11e-4 + dz] });
        if (v === "car" && big) for (let k = 0; k < 5; k++) part.add(smoothBlot(r * 0.5, r * 0.09, seed + k, 0.1), coreM, { p: [-r * 1.6 + k * 0.03, (k - 2) * r * 0.22, 14e-4 + dz], r: [0, 0, 0.05 * (k - 2)] });
        centres.push({ x, y, r: r * sy, hx: r * sx * 1.18 * 0.82, hy: r * sy * 1.18 * 0.82, part });
      }
      for (let k = 0; k < cfg.drips; k++) {
        const q = centres[v === "window" ? k % Math.min(3, centres.length) : 0];
        const dx = (k / Math.max(1, cfg.drips - 1) - 0.5) * q.hx * 1.1 + (c.rnd() - 0.5) * q.hx * 0.2;
        const top = -q.r * 0.2;
        const len = Math.min(q.y - q.r * 0.2 - 4e-3, q.r * 0.9 + c.rnd() * q.r * 1.1);
        if (len < 0.02) continue;
        const wd = Math.min(q.r * (0.42 + 0.2 * c.rnd()), len * 0.55);
        q.part.add(dripGeo(wd, len), k % 2 ? rimM : coreM, { p: [dx, top, k % 2 ? 7e-4 : 12e-4] });
      }
      const kept = [];
      const near = (x, y, rr) => centres.some((q) => Math.abs(x - q.x) - rr < q.hx + 7e-3 && Math.abs(y - q.y) - rr < q.hy + 7e-3) || kept.some((d) => Math.hypot(d.x - x, d.y - y) - d.r * 1.3 - rr * 1.3 < 7e-3);
      for (let k = 0; k < cfg.dots * 3 && kept.length < cfg.dots; k++) {
        let x;
        let y;
        if (v === "car") {
          const a = (c.rnd() - 0.5) * 2.2;
          const d = 0.03 + Math.pow(c.rnd(), 0.7) * 0.24;
          x = clamp(0.02 + Math.cos(a) * d * (c.rnd() < 0.3 ? -0.8 : 1), -cfg.w / 2 + 0.01, cfg.w / 2 - 0.01);
          y = clamp(cfg.h * 0.42 + Math.sin(a) * d * 0.55, 0.01, cfg.h - 0.01);
        } else {
          const a = c.rnd() * TAU;
          const d = cfg.size * (1.3 + c.rnd() * 2);
          x = clamp(Math.cos(a) * d * 1.4, -cfg.w / 2 + 0.01, cfg.w / 2 - 0.01);
          y = clamp(cfg.h * 0.55 + Math.sin(a) * d * 0.8, 0.01, cfg.h - 0.01);
        }
        const rr = 25e-4 + Math.pow(c.rnd(), 2) * 8e-3;
        if (!near(x, y, rr)) continue;
        kept.push({ x, y, r: rr });
        const q = centres.reduce((a2, c2) => Math.hypot(c2.x - x, c2.y - y) < Math.hypot(a2.x - x, a2.y - y) ? c2 : a2, centres[0]);
        q.part.add(smoothBlot(rr * 1.3, rr, k * 7.7, 0.12, 14), k % 3 ? coreM : rimM, { p: [x - q.x, y - q.y, 16e-4], r: [0, 0, c.rnd() * PI] });
      }
    }
  },
  fire: {
    desc: "Extinguishable fire: layered flame tongues (yellow-white core, orange body, red tips) with soft leaning smoke that grows paler as it rises. small (0.36 m flames on crossed charred logs over an ash mound in a stone ring), room (1.6 x 1.1 m burning room corner: scorched floor boards, soot-blackened walls with a charred hole, burning armchair, crate and fallen beams, flames to 1.25 m, smoke to 1.9 m) or pan (kitchen pan fire: frying pan with a rubber-grip handle and flames rising 0.26 m from the oil). Parts flames, smoke, embers, out (thin grey wisps shown at 0); anchor top; state size 0..1 (0 = extinguished: flames and smoke hidden, embers still glowing, wisps rising)",
    category: "game",
    tags: ["fire", "flame", "flames", "burning", "extinguish", "firefighter", "hazard", "smoke", "pan fire", "campfire"],
    variants: ["small", "room", "pan"],
    slots: { char: "wood.dark", pan: "metal.dark" },
    anchors: ["top"],
    heroScale: 1,
    states: {
      size: {
        desc: "fire intensity 0..1: scales flames and smoke; 0 hides them, dims the embers and shows thin smoke wisps",
        default: 1,
        range: [0, 1],
        apply: (obj, v) => {
          const n = clamp(Number(v));
          const on = n > 0.02;
          const f = obj.getObjectByName("flames");
          if (f) {
            f.visible = on;
            f.scale.setScalar(Math.max(0.05, n));
          }
          const s = obj.getObjectByName("smoke");
          if (s) {
            s.visible = on;
            s.scale.setScalar(0.4 + 0.6 * n);
          }
          vis(obj, "out", !on);
          partLook(obj, "embers", on ? glowMat(16738832, 1.2) : glowMat(16726536, 0.75));
          noShadow(s);
          noShadow(obj.getObjectByName("out"));
        }
      }
    },
    gallery: { room: { variant: "room" }, pan: { variant: "pan" }, out: { state: { size: 0 } } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const ch = c.m("char", M(3024416, "flat"));
      const embers = b.part("embers");
      const emberM = glowMat(16738832, 1.2);
      if (v === "pan") {
        vessel(b, { profile: "pan", h: 0.05, r: 0.13, look: c.m("pan"), inner: "metal.iron" });
        const hl = c.m("pan");
        const sh0 = [-0.118, 0.04, 0];
        const sh1 = [-0.2, 0.062, 0];
        b.add(sweep([sh0, [-0.16, 0.05, 0], sh1], () => [7e-3, 4e-3], { seg: 8, radial: 10 }), hl);
        for (const z of [-0.012, 0.012]) b.add(sphere(35e-4, 8, 6), "metal.steel", { p: [-0.123, 0.038, z] });
        rb(b, 0.03, 0.022, 0.034, hl, [-0.126, 0.036, 0], 6e-3, [0, 0, 0.18]);
        const gp = [[-0.19, 0.06, 0], [-0.26, 0.075, 0], [-0.33, 0.09, 0]];
        b.add(sweep(gp, (t) => [0.0125 + 2e-3 * Math.sin(t * PI), 95e-4], { seg: 12, radial: 14, caps: "round" }), "rubber.black");
        b.add(faceZ(torus(7e-3, 25e-4, 6, 18)).rotateX(PI / 2).rotateZ(0.2), "metal.steel", { p: [-0.318, 0.088, 0] });
        b.mark("grip", [-0.27, 0.077, 0], gripRot([-1, 0.2, 0], [0, 1, 0]));
        b.add(cyl(0.112, 3e-3, 32), M(10118168, "liquid"), { p: [0, 0.01, 0] });
        embers.add(cyl(0.07, 15e-4, 24), emberM, { p: [0, 0.0128, 0] });
        flames(b, { rx: 0.075, rz: 0.075, H: 0.26, n: 7, seed: 3, at: [0, 0.013, 0] });
        smokePlume(b, { at: [0.02, 0.26, 0], n: 4, r: 0.038, rise: 0.28, lean: [0.08, -0.03], seed: 7 });
        wisps(b, { at: [0, 0.015, 0], n: 3, h: 0.3, spread: 0.05, seed: 2 });
        b.mark("top", [0, 0.28, 0]);
        return;
      }
      const room = v === "room";
      if (room) {
        const W = 1.6;
        const D = 1.1;
        const WH = 1.5;
        const fl = new PlaneGeometry(W, D, 8, 1);
        fl.rotateX(-PI / 2);
        b.add(paint(fl, (x) => new Color(8018492).multiplyScalar(0.85 + 0.15 * (Math.floor(x / (W / 8) + 4) % 2)), true), "vc.satin", { p: [0, 2e-3, 0] });
        b.add(fl.clone().rotateX(PI), M(3812384, "flat"), { p: [0, 15e-4, 0] });
        b.add(smoothBlot(0.68, 0.42, 3, 0.12).rotateX(-PI / 2), M(3877406, "flat"), { p: [0.02, 4e-3, 0.02] });
        b.add(smoothBlot(0.55, 0.34, 5, 0.14).rotateX(-PI / 2), M(1381138, "flat"), { p: [0.02, 6e-3, 0.02] });
        const soot = (x, y, k) => new Color(14275268).lerp(new Color(1315344), clamp(clamp(1.4 - (Math.abs(x) - 0.1 - 0.32 * y) * 4.5) * clamp(0.35 + y * 0.9) + clamp((y - 1.15) * 2.2) * 0.7 + 0.1 * Math.sin(x * 11 + y * 5 + k)));
        const wallB = new PlaneGeometry(W, WH, 24, 16);
        wallB.translate(0, WH / 2, 0);
        b.add(paint(wallB, (x, y) => soot(x + 0.35, y, 1)), "vc.satin", { p: [0, 0, -D / 2] });
        b.add(rbox(W + 0.06, WH, 0.04, 6e-3), M(9077880, "satin"), { p: [0, WH / 2, -D / 2 - 0.021] });
        const wallL = new PlaneGeometry(D, WH, 16, 16);
        wallL.translate(0, WH / 2, 0);
        b.add(paint(wallL, (x, y) => soot(-x - 0.2, y, 2)), "vc.satin", { p: [-W / 2, 0, 0], r: [0, PI / 2, 0] });
        b.add(rbox(0.04, WH, D, 6e-3), M(9077880, "satin"), { p: [-W / 2 - 0.021, WH / 2, 0] });
        rb(b, W, 0.08, 0.016, ch, [0, 0.04, -D / 2 + 8e-3], 4e-3);
        rb(b, 0.016, 0.08, D - 0.02, ch, [-W / 2 + 8e-3, 0.04, 0.01], 4e-3);
        b.add(smoothBlot(0.3, 0.38, 8, 0.32, 40), glowMat(16730636, 0.9), { p: [-0.25, 0.75, -D / 2 + 1e-3] });
        b.add(smoothBlot(0.27, 0.35, 8.4, 0.34, 40), M(920587, "flat"), { p: [-0.25, 0.75, -D / 2 + 2e-3] });
        for (const x of [-0.4, -0.15, 0.08]) rb(b, 0.045, 0.62, 0.03, ch, [x, 0.75, -D / 2 + 0.017], 4e-3);
        rb(b, 0.56, 0.045, 0.03, ch, [-0.17, 1.03, -D / 2 + 0.017], 4e-3);
        rb(b, 0.34, 0.28, 0.32, ch, [-0.42, 0.145, -0.12], 0.012, [0, 0.4, 0]);
        rb(b, 0.36, 0.05, 0.3, ch, [-0.4, 0.31, -0.1], 0.01, [0.16, 0.4, 0.1]);
        const beams = [[[0, 0.03, 0.22], [0.5, 0.03, 0.08], 0.03], [[-0.15, 0.03, -0.25], [0.32, 0.12, -0.3], 0.035], [[0.28, 0.025, 0.3], [0.6, 0.025, -0.05], 0.025], [[-0.55, 0.03, 0.3], [-0.1, 0.04, 0.36], 0.028]];
        beams.forEach(([p0, p1, r], i) => {
          b.add(faceted(rod(p0, p1, r, r * 0.85, 7)), ch);
          for (const t of [0.3, 0.55, 0.8]) {
            const q = [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t, p0[2] + (p1[2] - p0[2]) * t];
            embers.add(rod([q[0] - (p1[0] - p0[0]) * 0.05, q[1], q[2] - (p1[2] - p0[2]) * 0.05], [q[0] + (p1[0] - p0[0]) * 0.05, q[1], q[2] + (p1[2] - p0[2]) * 0.05], r * 1.04, r * 0.9, 7), emberM);
          }
          if (i === 1) embers.add(sphere(r * 0.9, 8, 6), emberM, { p: p1 });
        });
        for (const [x, z] of [[0.3, 0], [0.48, 0], [0.3, -0.16], [0.48, -0.16]]) b.add(rod([x, 4e-3, z], [x, 0.22, z], 0.014, 0.012, 7), ch);
        rb(b, 0.22, 0.03, 0.2, ch, [0.39, 0.225, -0.08], 6e-3, [0, 0, 0.1]);
        rb(b, 0.22, 0.2, 0.03, ch, [0.39, 0.33, -0.18], 6e-3, [-0.15, 0, 0.1]);
        for (let i = 0; i < 16; i++) embers.add(sphere(0.01 + 0.012 * c.rnd(), 7, 5).scale(1, 0.55, 1), emberM, { p: [(c.rnd() - 0.5) * 0.9, 8e-3, (c.rnd() - 0.5) * 0.5] });
        const F = b.part("flames");
        flames(F, { rx: 0.18, rz: 0.15, H: 1.25, n: 9, seed: 5, at: [-0.36, 0.02, -0.12], name: "flameL" });
        flames(F, { rx: 0.13, rz: 0.1, H: 0.7, n: 6, seed: 9, at: [0.1, 0.03, 0.12], name: "flameM" });
        flames(F, { rx: 0.09, rz: 0.08, H: 0.5, n: 4, seed: 13, at: [0.39, 0.24, -0.08], name: "flameR" });
        smokePlume(b, { at: [-0.3, 1.15, -0.25], n: 5, r: 0.13, rise: 0.45, lean: [0.35, 0.05], seed: 11 });
        wisps(b, { at: [-0.3, 0.03, -0.05], n: 5, h: 0.9, spread: 0.35, seed: 5 });
        b.mark("top", [-0.36, 1.25, -0.12]);
      } else {
        const ash = lathe([[0.175, 0], [0.165, 3e-3], [0.12, 9e-3], [0.06, 0.014], [0, 0.016]], 28, 60);
        tint(ash, (x, _y, z) => 0.55 + 0.45 * clamp(Math.hypot(x, z) / 0.15) * (0.85 + 0.3 * noise3(x * 30, 0, z * 30, 2)));
        b.add(ash, M(9077886, "flat"), { p: [0, 2e-3, 0] });
        b.add(disc(0.175, 28).rotateX(PI), M(7235683, "flat"), { p: [0, 19e-4, 0] });
        for (let i = 0; i < 9; i++) {
          const a = i / 9 * TAU;
          b.add(blob([0.04, 0.03, 0.035], { seed: i + 3, amp: 0.2, detail: 1 }), i % 2 ? "stone.dark" : "stone.light", { p: [Math.cos(a) * 0.21, 0.018, Math.sin(a) * 0.21], r: [0, -a, 0] });
        }
        for (let i = 0; i < 4; i++) {
          const a = i / 4 * TAU + 0.4;
          const p0 = [Math.cos(a) * 0.2, 0.026, Math.sin(a) * 0.2];
          const p1 = [Math.cos(a) * -0.03, 0.1, Math.sin(a) * -0.03];
          b.add(faceted(rod(p0, p1, 0.03, 0.024, 8)), ch);
          b.add(faceZ(cyl(0.0305, 4e-3, 8)), M(9071178, "flat"), { p: p0, r: aim([p0[0] - p1[0], p0[1] - p1[1], p0[2] - p1[2]]) });
          for (const t of [0.3, 0.55, 0.78]) {
            const q = [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t + 0.024, p0[2] + (p1[2] - p0[2]) * t];
            embers.add(sphere(75e-4, 8, 5).scale(1.6, 0.5, 1), emberM, { p: q, r: [0, -a, 0] });
          }
        }
        for (let i = 0; i < 10; i++) {
          const a = c.rnd() * TAU;
          const d = 0.03 + c.rnd() * 0.1;
          embers.add(sphere(7e-3 + c.rnd() * 8e-3, 7, 5).scale(1, 0.6, 1), emberM, { p: [Math.cos(a) * d, 6e-3 + 0.016 * (1 - d / 0.15), Math.sin(a) * d] });
        }
        flames(b, { rx: 0.08, rz: 0.08, H: 0.36, n: 7, seed: 2, at: [0, 0.05, 0] });
        smokePlume(b, { at: [0.02, 0.36, 0], n: 4, r: 0.055, rise: 0.32, lean: [0.1, -0.04], seed: 4 });
        wisps(b, { at: [0, 0.07, 0], n: 4, h: 0.36, spread: 0.06, seed: 3 });
        b.mark("top", [0, 0.41, 0]);
      }
    }
  },
  // ================================================================ P1
  boardGame: {
    desc: "Table-top board game sets: chess (0.41 m inlaid board in a moulded frame, 32 turned pieces, crenellated rooks), checkers (green/buff board in a moulded frame, 24 crowned discs with knurled rims), ludo (0.42 m cross board with cell lines, 16 tokens and a die resting in the red yard) or tic-tac-toe (0.3 m board, lap-jointed grid, X and O pieces). Every piece is its own part pieceN (move it); anchors squareN on the playing squares (chess/checkers: rank * 8 + file from the front-left; ludo: the 52 track squares from red's start; tic-tac-toe: row * 3 + col from the back-left), plus die (ludo)",
    category: "game",
    tags: ["board game", "chess", "checkers", "draughts", "ludo", "tic tac toe", "noughts", "table", "pieces", "dice"],
    variants: ["chess", "checkers", "ludo", "ticTacToe"],
    slots: { frame: "wood.mid", light: "ceramic.white", dark: "lacquer.black", x: "paint.primary", o: "paint.secondary" },
    anchors: ["square0", "piece0"],
    budget: "medium",
    heroScale: 1.2,
    gallery: { checkers: { variant: "checkers" }, ludo: { variant: "ludo" }, ticTacToe: { variant: "ticTacToe" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const top = 0.0205;
      if (v === "chess" || v === "checkers") {
        const s = 0.045;
        const N = 8;
        const chess = v === "chess";
        const fr = c.m("frame", chess ? "wood.dark" : "wood.mid");
        rb(b, N * s + 0.05, 0.02, N * s + 0.05, fr, [0, 0.01, 0], 6e-3);
        const B0 = N * s + 0.05;
        for (const sd of [-1, 1]) {
          rb(b, B0, 6e-3, 0.012, fr, [0, 0.022, sd * (B0 - 0.012) / 2], 28e-4);
          rb(b, 0.012, 6e-3, B0 - 0.024, fr, [sd * (B0 - 0.012) / 2, 0.022, 0], 28e-4);
        }
        rb(b, B0 + 0.01, 6e-3, B0 + 0.01, fr, [0, 3e-3, 0], 28e-4);
        const light = chess ? tokenColor("wood.light") : new Color(15391152);
        const dark = chess ? tokenColor("wood.mid").multiplyScalar(0.7) : new Color(3959626);
        const pf = new PlaneGeometry(N * s, N * s, N, N);
        pf.rotateX(-PI / 2);
        b.add(paint(pf, (x, _y, z) => (Math.floor(x / s + N / 2) + Math.floor(z / s + N / 2)) % 2 === 1 ? dark : light, true), "vc.satin", { p: [0, 0.0202, 0] });
        const L = N * s + 0.012;
        for (const sd of [-1, 1]) {
          rb(b, L, 12e-4, 3e-3, "metal.brass", [0, 0.0202, sd * (N * s + 6e-3) / 2], 5e-4);
          rb(b, 3e-3, 12e-4, L, "metal.brass", [sd * (N * s + 6e-3) / 2, 0.0202, 0], 5e-4);
        }
        for (let rank = 0; rank < N; rank++) for (let file = 0; file < N; file++) b.mark(`square${rank * 8 + file}`, [(file - 3.5) * s, top, (3.5 - rank) * s]);
        let n = 0;
        const W = c.m("light", chess ? void 0 : M(13120042, "plastic"));
        const K = c.m("dark", chess ? void 0 : M(2500138, "plastic"));
        if (chess) {
          const back = ["R", "N", "B", "Q", "K", "B", "N", "R"];
          const rows = [
            [0, back, W, -1],
            [1, Array(8).fill("P"), W, -1],
            [7, back, K, 1],
            [6, Array(8).fill("P"), K, 1]
          ];
          for (const [rank, kinds, look, face] of rows) {
            for (let file = 0; file < 8; file++) chessPiece(b.part(`piece${n++}`, { p: [(file - 3.5) * s, top, (3.5 - rank) * s] }), kinds[file], look, face);
          }
        } else {
          const prof = [[0, 0], [0.0165, 0], [0.018, 12e-4], [0.018, 65e-4], [0.0166, 84e-4], [0.0138, 84e-4], [0.0128, 72e-4], [98e-4, 72e-4], [0, 86e-4]];
          const disc0 = deform(lathe(prof, 16, 45), (q) => {
            const rr = Math.hypot(q.x, q.z);
            if (rr > 0.0175 && q.y > 12e-4 && q.y < 68e-4) {
              const k = 1 + 0.05 * Math.cos(Math.atan2(q.z, q.x) * 8);
              q.x *= k;
              q.z *= k;
            }
          });
          const sides = [
            [[0, 1, 2], W],
            [[5, 6, 7], K]
          ];
          for (const [ranks, look] of sides) {
            for (const rank of ranks)
              for (let file = 0; file < 8; file++) {
                if ((file + (7 - rank)) % 2 !== 1) continue;
                b.part(`piece${n++}`, { p: [(file - 3.5) * s, top, (3.5 - rank) * s] }).add(disc0.clone(), look);
              }
          }
        }
      } else if (v === "ludo") {
        const s = 0.026;
        rb(b, 15 * s + 0.03, 0.02, 15 * s + 0.03, c.m("frame"), [0, 0.01, 0], 6e-3);
        const pf = new PlaneGeometry(15 * s, 15 * s, 15, 15);
        pf.rotateX(-PI / 2);
        b.add(paint(pf, (x, _y, z) => ludoCell(Math.floor(x / s + 7.5), Math.floor(z / s + 7.5)), true), "vc.satin", { p: [0, 0.0202, 0] });
        const h = 1.5 * s;
        const tri = (pts, col) => b.add(lay(ext(polyShape(pts.map(([x, z]) => [x, -z])), 12e-4, 0, 1, 1, 40)), M(col, "satin"), { p: [0, 0.0212, 0] });
        tri([[-h, -h], [-h, h], [0, 0]], LUDO.R);
        tri([[-h, -h], [0, 0], [h, -h]], LUDO.G);
        tri([[h, -h], [0, 0], [h, h]], LUDO.Y);
        tri([[-h, h], [h, h], [0, 0]], LUDO.B);
        const lineM = M(4866104, "satin");
        const lw = 9e-4;
        const y0 = 0.0203;
        for (const sgn of [-1, 1]) {
          for (let q = 0; q <= 6; q++) {
            const d = sgn * (1.5 + q) * s;
            b.add(new PlaneGeometry(3 * s, lw).rotateX(-PI / 2), lineM, { p: [0, y0, d] });
            b.add(new PlaneGeometry(lw, 3 * s).rotateX(-PI / 2), lineM, { p: [d, y0, 0] });
          }
          for (const q of [-1.5, -0.5, 0.5, 1.5]) {
            b.add(new PlaneGeometry(lw, 6 * s).rotateX(-PI / 2), lineM, { p: [q * s, y0, sgn * 4.5 * s] });
            b.add(new PlaneGeometry(6 * s, lw).rotateX(-PI / 2), lineM, { p: [sgn * 4.5 * s, y0, q * s] });
          }
        }
        ludoTrack().forEach(([i, j], k) => b.mark(`square${k}`, [(i - 7) * s, top, (j - 7) * s]));
        const homes = [[2.5, 2.5, LUDO.R], [11.5, 2.5, LUDO.G], [11.5, 11.5, LUDO.Y], [2.5, 11.5, LUDO.B]];
        const pawn = lathe(
          [[0, 0], [0.4, 0], [0.42, 0.06], [0.3, 0.12], [0.17, 0.5], [0.12, 0.62], [0.2, 0.7], [0.22, 0.82], [0.15, 0.95], [0, 1]].map(([r, y]) => [r * 0.034, y * 0.044]),
          14,
          45
        );
        let n = 0;
        for (const [ci, cj, col] of homes) {
          for (const [ox, oz] of [[-0.75, -0.75], [0.75, -0.75], [-0.75, 0.75], [0.75, 0.75]]) {
            const x = (ci + ox - 7) * s;
            const z = (cj + oz - 7) * s;
            b.add(cyl(0.0155, 12e-4, 18), M(col, "satin"), { p: [x, 0.0201, z] });
            b.part(`piece${n++}`, { p: [x, top + 1e-3, z] }).add(pawn.clone(), M(col, "plastic"));
          }
        }
        const die = b.part("die", { p: [(2.5 - 7) * s, top + 2e-4, (2.5 - 7) * s], r: [0, 0.35, 0] });
        const ds = 0.016;
        die.add(rbox(ds, ds, ds, 4e-3), "paint.white", { p: [0, ds / 2, 0] });
        const pip = (p, axis) => die.add(sphere(18e-4, 8, 5).scale(axis === "x" ? 0.4 : 1, axis === "y" ? 0.4 : 1, axis === "z" ? 0.4 : 1), "ink", { p });
        const o = ds * 0.26;
        for (const [x, z] of [[-o, -o], [o, -o], [-o, o], [o, o], [0, 0]]) pip([x, ds, z], "y");
        for (const [x, y] of [[-o, ds / 2 + o], [0, ds / 2], [o, ds / 2 - o]]) pip([x, y, ds / 2], "z");
        pip([ds / 2, ds / 2, 0], "x");
      } else {
        const S = 0.3;
        const cell = 0.087;
        const fr = c.m("frame", "wood.light");
        rb(b, S, 0.02, S, fr, [0, 0.01, 0], 8e-3);
        for (const sd of [-1, 1]) {
          rb(b, S - 0.026, 8e-4, 3e-3, "wood.dark", [0, 0.0202, sd * (S - 0.026) / 2], 3e-4);
          rb(b, 3e-3, 8e-4, S - 0.026, "wood.dark", [sd * (S - 0.026) / 2, 0.0202, 0], 3e-4);
        }
        rb(b, S + 0.01, 6e-3, S + 0.01, fr, [0, 3e-3, 0], 28e-4);
        const GL = S - 0.04;
        const gw = 8e-3;
        for (const sd of [-1, 1]) rb(b, GL, 7e-3, gw, "wood.dark", [0, 0.0235, sd * cell / 2], 25e-4);
        for (const sd of [-1, 1])
          for (const [z0, z1] of [[-GL / 2, -cell / 2 - gw / 2], [-cell / 2 + gw / 2, cell / 2 - gw / 2], [cell / 2 + gw / 2, GL / 2]])
            rb(b, gw, 7e-3, z1 - z0, "wood.dark", [sd * cell / 2, 0.0235, (z0 + z1) / 2], 25e-4);
        for (let r = 0; r < 3; r++) for (let col = 0; col < 3; col++) b.mark(`square${r * 3 + col}`, [(col - 1) * cell, 0.02, (r - 1) * cell]);
        const placed = [[0, "x"], [4, "o"], [8, "x"], [2, "o"], [6, "x"]];
        placed.forEach(([sq, kind], n) => {
          const p = b.part(`piece${n}`, { p: [(sq % 3 - 1) * cell, 0.02, (Math.floor(sq / 3) - 1) * cell] });
          if (kind === "x") {
            p.add(rbox(0.06, 9e-3, 0.013, 42e-4), c.m("x"), { p: [0, 45e-4, 0], r: [0, PI / 4, 0] });
            for (const sd of [-1, 1]) p.add(rbox(0.024, 9e-3, 0.013, 42e-4), c.m("x"), { p: [sd * 0.0106, 45e-4, sd * 0.0106], r: [0, -PI / 4, 0] });
          } else p.add(lay(torus(0.021, 62e-4, 10, 32)), c.m("o"), { p: [0, 62e-4, 0] });
        });
      }
    }
  },
  tdTower: {
    desc: "Tower-defense tower miniature (0.11 m octagonal stone footprint, 0.13-0.22 m tall): cannon, arrow (ballista) or laser turret on a rotating turret part with a brass gear; state level 1..3 adds stone tiers, an iron band and a gold crenellated crown and enlarges the turret. Parts turret (rotate .y to aim), lv2, lv3; anchors pivot, aim (muzzle, +Z), top",
    category: "game",
    tags: ["tower defense", "tower", "turret", "cannon", "ballista", "arrow", "laser", "strategy", "miniature", "upgrade"],
    variants: ["cannon", "arrow", "laser"],
    slots: { stone: "stone.light", band: "wood.dark", metal: "metal.iron", accent: "metal.brass", glow: "glow.interact" },
    anchors: ["pivot", "aim", "top"],
    budget: "medium",
    heroScale: 1.6,
    states: {
      level: {
        desc: "upgrade level 1..3 (tiers, crown and turret size)",
        default: 1,
        range: [1, 3],
        apply: (obj, v) => {
          const L = Math.round(clamp(Number(v), 1, 3));
          vis(obj, "lv2", L >= 2);
          vis(obj, "lv3", L >= 3);
          const t = obj.getObjectByName("turret");
          if (t) {
            const ys = t.userData.ys ?? [0.066, 0.111, 0.152];
            t.position.y = ys[L - 1];
            t.scale.setScalar([1, 1.12, 1.14][L - 1]);
          }
          const tp = obj.getObjectByName("top");
          if (tp) tp.position.y = [0.12, 0.17, 0.215][L - 1];
        }
      }
    },
    gallery: { arrow: { variant: "arrow", state: { level: 2 } }, laser: { variant: "laser", state: { level: 3 } }, cannon3: { variant: "cannon", state: { level: 3 } } },
    build(c) {
      const b = c.b;
      const stone = c.m("stone");
      const band = c.m("band");
      octTier(b, 0.05, 0, 0.06, stone, band);
      rb(b, 0.022, 0.032, 8e-3, "wood.dark", [0, 0.018, 0.047], 4e-3);
      b.add(faceZ(cyl(0.011, 8e-3, 12)), "wood.dark", { p: [0, 0.034, 0.043] });
      for (const a of [PI / 2, -PI / 2, PI]) rb(b, 5e-3, 0.016, 4e-3, "ink", [Math.sin(a) * 0.047, 0.04, Math.cos(a) * 0.047], 15e-4, [0, a, 0]);
      const l2 = b.part("lv2");
      octTier(l2, 0.044, 0.066, 0.045, stone, c.m("metal"));
      for (let i = 0; i < 4; i++) {
        const a = i / 4 * TAU + PI / 4;
        rb(l2, 5e-3, 0.018, 4e-3, "ink", [Math.sin(a) * 0.042, 0.09, Math.cos(a) * 0.042], 15e-4, [0, a, 0]);
      }
      const l3 = b.part("lv3");
      octTier(l3, 0.04, 0.111, 0.035, stone, "metal.gold");
      l3.add(lathe([[0, 0.138], [0.036, 0.138], [0.058, 0.147], [0.058, 0.152], [0, 0.152]], 8, 30, PI / 8), "metal.gold");
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * TAU;
        rb(l3, 0.014, 0.014, 7e-3, "metal.gold", [Math.sin(a) * 0.0495, 0.1585, Math.cos(a) * 0.0495], 2e-3, [0, a, 0]);
      }
      const t = b.part("turret", { p: [0, 0.066, 0] });
      tag(t, { ys: [0.066, 0.111, 0.152] });
      t.mark("pivot", [0, 0, 0]);
      t.add(lathe([[0, 0], [0.038, 0], [0.04, 4e-3], [0.036, 0.01], [0, 0.01]], 20, 40), "metal.dark");
      const v = c.variant;
      if (v === "arrow") gear(t.at({ p: [6e-3, 0.019, 0], r: [0, PI / 2, 0] }), { teeth: 9, r: 9e-3, thickness: 4e-3, look: c.m("accent"), hole: 22e-4 });
      else gear(t.at({ p: [v === "laser" ? 0.0262 : 0.0252, 0.026, -0.012], r: [0, PI / 2, 0] }), { teeth: 10, r: 0.011, thickness: 4e-3, look: c.m("accent"), hole: 25e-4 });
      if (v === "arrow") {
        rb(t, 0.012, 0.022, 0.016, "wood.dark", [0, 0.02, 0], 3e-3);
        rb(t, 0.014, 0.011, 0.085, "wood.mid", [0, 0.035, 8e-3], 3e-3);
        const arm = [[-0.052, 0.035, 0.024], [-0.026, 0.035, 0.041], [0, 0.035, 0.046], [0.026, 0.035, 0.041], [0.052, 0.035, 0.024]];
        t.add(sweep(arm, (s) => 42e-4 - 18e-4 * Math.abs(s - 0.5) * 2, { seg: 16, radial: 8 }), "wood.dark");
        for (const sx of [-1, 1]) t.add(rod([sx * 0.052, 0.035, 0.024], [0, 0.037, -0.03], 9e-4, 9e-4, 5), "cotton");
        t.add(rod([0, 0.042, -0.03], [0, 0.042, 0.055], 22e-4, 22e-4, 6), "wood.light");
        t.add(lathe([[0, 0], [45e-4, 0], [0, 0.014]], 6, 30), c.m("metal"), { p: [0, 0.042, 0.055], r: [PI / 2, 0, 0] });
        t.add(ext(polyShape([[0, 0], [7e-3, -8e-3], [0, -4e-3], [-7e-3, -8e-3]]), 8e-4, 0, 1, 1, 40), "paint.primary", { p: [0, 0.042, -0.024], r: [PI / 2, 0, 0] });
        t.mark("aim", [0, 0.042, 0.07]);
      } else if (v === "laser") {
        t.add(lathe([[0, 0], [0.032, 0], [0.03, 0.012], [0.022, 0.026], [0.01, 0.032], [0, 0.033]], 20, 50), "plastic.white", { p: [0, 8e-3, 0] });
        t.add(faceZ(cyl(0.011, 0.055, 16)), "metal.dark", { p: [0, 0.03, -5e-3] });
        for (const z of [0.022, 0.036]) t.add(torus(0.0125, 22e-4, 6, 18), c.m("glow"), { p: [0, 0.03, z] });
        t.add(faceZ(cyl(8e-3, 4e-3, 14)), M(16726634, "glow"), { p: [0, 0.03, 0.05] });
        for (const sx of [-1, 1]) rb(t, 4e-3, 0.02, 0.03, "plastic.white", [sx * 0.016, 0.03, 0], 15e-4);
        t.mark("aim", [0, 0.03, 0.055]);
      } else {
        for (const sx of [-1, 1]) rb(t, 8e-3, 0.032, 0.03, "wood.dark", [sx * 0.021, 0.026, 0], 3e-3);
        const tilt = -0.15;
        const barrel = faceZ(lathe([[0, -0.03], [0.016, -0.03], [0.018, -0.022], [0.014, -0.016], [0.012, 0.04], [0.015, 0.044], [0.015, 0.052], [8e-3, 0.052], [8e-3, 0.04], [0, 0.04]], 16, 40));
        t.add(barrel, c.m("metal"), { p: [0, 0.035, 0], r: [tilt, 0, 0] });
        t.add(torus(0.0128, 2e-3, 6, 16), c.m("accent"), { p: [0, 0.035 + 0.02 * Math.sin(-tilt), 0.02 * Math.cos(tilt)], r: [tilt, 0, 0] });
        t.add(rod([-0.025, 0.035, 0], [0.025, 0.035, 0], 4e-3, 4e-3, 8), c.m("accent"));
        t.mark("aim", [0, 0.035 + 0.053 * Math.sin(-tilt), 0.053 * Math.cos(tilt)], [tilt, 0, 0]);
      }
      b.mark("top", [0, 0.12, 0]);
    }
  },
  tdPathTile: {
    desc: "Tower-defense board tile, 0.15 m square x 3 cm: grass top over earth sides; straight path, corner path (from the back edge to the right edge), pad (round stone tower-build pad with a glowing ring) or spawn (path out of a stone portal with a violet glow). Anchors top, plus path0 / path1 (path entry / exit, on path tiles) and slot0 (tower slot, on the pad)",
    category: "game",
    tags: ["tower defense", "tile", "path", "board", "map", "road", "build pad", "spawn", "portal"],
    variants: ["straight", "corner", "pad", "spawn"],
    slots: { ground: "grass", side: "soil", path: "sand", stone: "stone.light", glow: "glow.interact" },
    anchors: ["top"],
    heroScale: 1.6,
    gallery: { corner: { variant: "corner" }, pad: { variant: "pad" }, spawn: { variant: "spawn" } },
    build(c) {
      const b = c.b;
      const S = 0.15;
      const T = 0.03;
      rb(b, S, 0.024, S, c.m("side"), [0, 0.012, 0], 5e-3);
      rb(b, S, 9e-3, S, c.m("ground"), [0, 0.0255, 0], 4e-3);
      const path = c.m("path");
      const pebble = (x, z, k) => b.add(blob(45e-4 + 2e-3 * (k * 7 % 3), { seed: k + 1, amp: 0.25, detail: 0 }).scale(1, 0.5, 1), c.m("stone"), { p: [x, T + 5e-4, z] });
      const v = c.variant;
      if (v === "straight" || v === "spawn") {
        rb(b, 0.07, 4e-3, S, path, [0, T - 5e-4, 0], 15e-4);
        for (let i = 0; i < 6; i++)
          for (const sx of [-1, 1]) {
            const z = -S / 2 + 0.012 + i * 0.023 + (sx > 0 ? 8e-3 : 0);
            if (v === "spawn" && z < -0.04) continue;
            pebble(sx * 0.04, z, i * 2 + (sx > 0 ? 1 : 0));
          }
        b.mark("path0", [0, T, -S / 2]);
        b.mark("path1", [0, T, S / 2]);
        if (v === "spawn") {
          const st = c.m("stone");
          for (const sx of [-1, 1]) rb(b, 0.022, 0.085, 0.024, st, [sx * 0.05, T + 0.042, -0.055], 4e-3);
          rb(b, 0.13, 0.022, 0.028, st, [0, T + 0.094, -0.055], 5e-3);
          rb(b, 0.078, 0.084, 6e-3, M(8011007, "glow"), [0, T + 0.042, -0.056], 3e-3);
        }
      } else if (v === "corner") {
        const sh = new Shape();
        const cx = S / 2;
        const cy = S / 2;
        sh.absarc(cx, cy, 0.11, PI, PI * 1.5, false);
        sh.absarc(cx, cy, 0.04, PI * 1.5, PI, true);
        sh.closePath();
        b.add(lay(ext(sh, 3e-3, 8e-4, 1, 16, 40)), path, { p: [0, T - 7e-4, 0] });
        for (let i = 0; i <= 6; i++) {
          const a = PI + (i + 0.6) / 7.2 * (PI / 2);
          pebble(cx + Math.cos(a) * 0.118, -(cy + Math.sin(a) * 0.118), i);
          if (i % 2 === 0) pebble(cx + Math.cos(a) * 0.032, -(cy + Math.sin(a) * 0.032), i + 9);
        }
        b.mark("path0", [0, T, -S / 2]);
        b.mark("path1", [S / 2, T, 0]);
      } else {
        b.add(lathe([[0, 0], [0.05, 0], [0.052, 3e-3], [0.049, 6e-3], [0, 6e-3]], 10, 30, PI / 10), c.m("stone"), { p: [0, T - 1e-3, 0] });
        const g = b.part("glow");
        g.add(lay(torus(0.056, 3e-3, 6, 36)), c.m("glow"), { p: [0, T + 1e-3, 0] });
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(blob(0.012, { seed: sx + sz * 3 + 5, amp: 0.25, detail: 1 }), "foliage.leaf", { p: [sx * 0.057, T + 7e-3, sz * 0.057] });
        b.mark("slot0", [0, T + 5e-3, 0]);
      }
      b.mark("top", [0, T, 0]);
    }
  },
  tdBase: {
    desc: "Tower-defense home base / castle to defend, 0.32 m square x 0.36 m: crenellated stone curtain walls, four round corner towers with red cone roofs, wooden gate at the front, central keep with a flag and a glowing core crystal. Anchors path0 (gate, +Z), top (keep roof), overhead (health-bar mount)",
    category: "game",
    tags: ["tower defense", "base", "castle", "keep", "fortress", "home", "defend", "strategy", "miniature"],
    slots: { stone: "stone.light", roof: "paint.primary", wood: "wood.dark", flag: "fabric.primary", glow: "glow.interact" },
    anchors: ["path0", "top", "overhead"],
    budget: "medium",
    heroScale: 1.4,
    build(c) {
      const b = c.b;
      const st = c.m("stone");
      const S = 0.3;
      rb(b, S + 0.02, 0.012, S + 0.02, "grass", [0, 6e-3, 0], 4e-3);
      const wh = 0.1;
      const E = S / 2 - 0.035;
      for (const s of [-1, 1]) {
        rb(b, 2 * E - 0.01, wh, 0.02, st, [0, 0.012 + wh / 2, s * E], 4e-3);
        rb(b, 0.02, wh, 2 * E - 0.01, st, [s * E, 0.012 + wh / 2, 0], 4e-3);
        for (let i = -1; i <= 1; i++) {
          if (!(s > 0 && i === 0)) rb(b, 0.025, 0.016, 0.024, st, [i * 0.065, 0.012 + wh + 8e-3, s * E], 3e-3);
          rb(b, 0.024, 0.016, 0.025, st, [s * E, 0.012 + wh + 8e-3, i * 0.065], 3e-3);
        }
      }
      for (const sx of [-1, 1])
        for (const sz of [-1, 1]) {
          const p = [sx * E, 0.012, sz * E];
          b.add(lathe([[0, 0], [0.036, 0], [0.034, 0.15], [0.039, 0.155], [0.039, 0.165], [0, 0.165]], 16, 40), st, { p });
          b.add(lathe([[0, 0], [0.044, 0], [0, 0.07]], 16, 40), c.m("roof"), { p: [p[0], 0.177, p[2]] });
          rb(b, 6e-3, 0.014, 4e-3, "ink", [p[0] + sx * 0.0245, 0.12, p[2] + sz * 0.0245], 15e-4, [0, Math.atan2(sx, sz), 0]);
        }
      rb(b, 0.07, 0.12, 0.034, st, [0, 0.012 + 0.06, E], 4e-3);
      rb(b, 0.044, 0.06, 6e-3, c.m("wood"), [0, 0.012 + 0.03, E + 0.018], 3e-3);
      for (const x of [-0.011, 0, 0.011]) rb(b, 3e-3, 0.058, 3e-3, "metal.iron", [x, 0.042, E + 0.0215], 1e-3);
      rb(b, 0.12, 0.17, 0.12, st, [0, 0.012 + 0.085, -0.02], 6e-3);
      rb(b, 0.13, 0.014, 0.13, c.m("wood"), [0, 0.19, -0.02], 4e-3);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) rb(b, 0.026, 0.02, 0.026, st, [sx * 0.05, 0.205, -0.02 + sz * 0.05], 3e-3);
      for (const s of [-1, 1]) rb(b, 8e-3, 0.024, 4e-3, "glow.warm", [s * 0.025, 0.15, 0.04], 2e-3);
      b.add(rod([0.012, 0.196, -0.068], [0.012, 0.32, -0.068], 25e-4, 25e-4, 6), "metal.steel");
      b.add(ext(polyShape([[0, 0], [0.07, -0.015], [0, -0.035]]), 2e-3, 8e-4, 1, 4, 40), c.m("flag"), { p: [0.012, 0.318, -0.068] });
      b.add(lathe([[0, 0], [0.018, 0.02], [0, 0.05]], 6, 20), c.m("glow"), { p: [0, 0.198, -0.02] });
      b.mark("path0", [0, 0.012, E + 0.04]);
      b.mark("top", [0, 0.2, -0.02]);
      b.mark("overhead", [0, 0.36, 0]);
    }
  },
  tdEnemy: {
    desc: "Tower-defense enemy miniatures, flat-shaded: grunt (7 cm green goblin with big eyes, an iron helmet, loincloth, two legs and a club), runner (5 cm red beetle on six sturdy legs) or tank (9 cm rock golem with fitted iron shoulder armour and glowing red eyes). Face +Z; anchor top (health-bar mount); heroScale 1.5 for AR tables",
    category: "game",
    tags: ["tower defense", "enemy", "creep", "minion", "monster", "goblin", "beetle", "golem", "miniature"],
    variants: ["grunt", "runner", "tank"],
    slots: { skin: "foliage.leaf", shell: "paint.primary", rock: "stone.dark", metal: "metal.iron" },
    anchors: ["top"],
    heroScale: 1.5,
    gallery: { runner: { variant: "runner" }, tank: { variant: "tank" } },
    build(c) {
      const b = c.b;
      const fs = (r, sx, sy, sz) => faceted(sphere(r, 8, 6).scale(sx, sy, sz));
      const v = c.variant;
      if (v === "runner") {
        const shell = c.m("shell");
        b.add(fs(0.016, 1, 0.7, 1.4), shell, { p: [0, 0.017, -3e-3] });
        b.add(rbox(15e-4, 2e-3, 0.04, 6e-4), "ink", { p: [0, 0.0282, -4e-3] });
        b.add(fs(9e-3, 1, 0.85, 1), "ink", { p: [0, 0.015, 0.022] });
        for (const s of [-1, 1]) {
          b.add(sphere(32e-4, 8, 6), "eye.white", { p: [s * 55e-4, 0.018, 0.028] });
          b.add(sphere(15e-4, 6, 4), "ink", { p: [s * 58e-4, 0.018, 0.031] });
          b.add(rod([s * 4e-3, 0.021, 0.028], [s * 0.012, 0.031, 0.04], 1e-3, 7e-4, 4), "ink");
          for (const z of [-0.012, 0, 0.012]) b.add(sweep([[s * 0.012, 0.013, z], [s * 0.024, 0.015, z + 2e-3], [s * 0.028, 12e-4, z + 4e-3]], (t) => 2e-3 * (1 - 0.3 * t), { seg: 6, radial: 6, caps: "round" }), "ink");
        }
        b.mark("top", [0, 0.042, 0]);
      } else if (v === "tank") {
        const rock = c.m("rock");
        const metal = c.m("metal", M(7567488, "iron"));
        b.add(blob([0.035, 0.03, 0.03], { seed: 4, amp: 0.15, detail: 1 }), rock, { p: [0, 0.042, 0] });
        b.add(blob([0.02, 0.017, 0.018], { seed: 6, amp: 0.15, detail: 1 }), rock, { p: [0, 0.064, 0.022] });
        for (const s of [-1, 1]) {
          b.add(blob([0.013, 0.02, 0.013], { seed: 7 + s, amp: 0.15, detail: 1 }), rock, { p: [s * 0.022, 0.016, 0] });
          b.add(blob([0.012, 0.022, 0.012], { seed: 9 + s, amp: 0.15, detail: 1 }), rock, { p: [s * 0.042, 0.035, 0.01] });
          b.add(sphere(48e-4, 8, 6).scale(1.2, 0.75, 0.6), glowMat(16720912, 1.3), { p: [s * 85e-4, 0.068, 0.039] });
          rb(b, 0.012, 3e-3, 4e-3, "ink", [s * 85e-4, 0.0735, 0.038], 1e-3, [0, 0, s * 0.3]);
          b.add(sphere(0.017, 12, 8).scale(1, 0.55, 1.15), metal, { p: [s * 0.031, 0.06, 4e-3], r: [0, 0, -s * 0.5] });
          b.add(sphere(22e-4, 6, 4), "metal.brass", { p: [s * 0.037, 0.0665, 0.012] });
        }
        b.add(torus(0.034, 45e-4, 6, 24, PI).scale(1, 1, 2.6), metal, { p: [0, 0.042, -6e-3] });
        for (const a of [0.5, PI / 2, PI - 0.5]) b.add(sphere(24e-4, 6, 4), "metal.brass", { p: [Math.cos(a) * 0.0385, 0.042 + Math.sin(a) * 0.0385, 4e-3] });
        b.mark("top", [0, 0.09, 0]);
      } else {
        const skin = c.m("skin");
        const belly = M(new Color(tokenColor("foliage.leaf")).lerp(new Color(15788192), 0.45).getHex(), "flat");
        b.add(fs(0.012, 1, 1.15, 0.9), skin, { p: [0, 0.03, 0] });
        b.add(fs(85e-4, 1, 1.1, 0.5), belly, { p: [0, 0.029, 68e-4] });
        rb(b, 0.026, 6e-3, 0.021, "leather", [0, 0.02, 0], 2e-3);
        b.add(ext(polyShape([[-7e-3, 0], [7e-3, 0], [5e-3, -0.012], [-5e-3, -0.012]]), 15e-4, 5e-4, 1, 2, 40), M(11569752, "cloth"), { p: [0, 0.02, 0.0105] });
        b.add(fs(0.012, 1.05, 0.95, 1), skin, { p: [0, 0.051, 2e-3] });
        b.add(lathe([[0.0128, 0], [0.0132, 3e-3], [0.011, 8e-3], [6e-3, 0.012], [0, 0.013]], 8, 30), c.m("metal"), { p: [0, 0.054, 1e-3] });
        for (const s of [-1, 1]) {
          b.add(lathe([[0, 0], [4e-3, 0], [0, 0.012]], 5, 20), skin, { p: [s * 0.011, 0.052, 0], r: [0, 0, -s * 1.2] });
          b.add(sphere(47e-4, 10, 8), "eye.white", { p: [s * 52e-4, 0.051, 0.0115] });
          b.add(sphere(24e-4, 8, 6), "ink", { p: [s * 52e-4, 0.051, 0.0158] });
          b.add(sweep([[s * 55e-4, 0.021, 0], [s * 68e-4, 4e-3, 1e-3]], 36e-4, { seg: 3, radial: 8, caps: "round" }), skin);
          b.add(fs(4e-3, 1, 0.6, 1.5), "leather", { p: [s * 7e-3, 24e-4, 3e-3] });
          b.add(sweep([[s * 0.011, 0.038, 0], [s * 0.015, 0.027, 5e-3]], 28e-4, { seg: 3, radial: 6, caps: "round" }), skin);
        }
        b.add(rod([0.015, 0.026, 6e-3], [0.02, 0.054, 0.016], 2e-3, 45e-4, 6), "wood.dark");
        b.mark("top", [0, 0.075, 0]);
      }
    }
  },
  stickyNote: {
    desc: "Paper notes facing +Z with the bottom edge on y = 0 (stick them to a wall or board): sticky note (7.6 cm square, bottom 30 % curled out ~15 degrees, handwritten ink text, darker adhesive band on the back; yellow / pink / blue / green / orange), pad (stack of 5 offset yellow notes, 8 mm thick), task card (12.7 x 7.6 cm index card with a coloured header, coloured back and a push pin) or flashcard (10 x 7 cm stiff card with a coloured back). Text through the label mesh (setLabel); anchors label, grip",
    category: "game",
    tags: ["sticky note", "post-it", "note", "card", "task", "kanban", "flashcard", "memo", "paper", "label"],
    variants: ["yellow", "pink", "blue", "green", "orange", "pad", "task", "flashcard"],
    slots: { paper: "paper.white", accent: "paint.secondary", pin: "plastic.primary" },
    anchors: ["label", "grip"],
    tool: { shape: "compact", forward: [0, 0, 1] },
    heroScale: 1.5,
    params: { text: "label text (default per variant)" },
    gallery: { pink: { variant: "pink" }, blue: { variant: "blue" }, green: { variant: "green" }, orange: { variant: "orange" }, pad: { variant: "pad" }, task: { variant: "task" }, flashcard: { variant: "flashcard" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      if (v === "task") {
        const w = 0.127;
        const h = 0.076;
        rb(b, w, h, 12e-4, c.m("paper"), [0, h / 2, 0], 5e-4);
        rb(b, w, 0.015, 14e-4, c.m("accent"), [0, h - 75e-4, 2e-4], 5e-4);
        rb(b, w - 1e-3, h - 1e-3, 5e-4, c.m("accent"), [0, h / 2, -5e-4], 2e-4);
        labelPlate(b.at({ p: [0, 0.032, 7e-4] }), { w: w * 0.88, h: 0.038, text: c.param("text", "Fix login bug"), plate: false, bg: "#f4f1ea" });
        for (let i = 0; i < 3; i++) rb(b, 0.012, 4e-3, 6e-4, c.m("accent"), [-w / 2 + 0.014 + i * 0.016, 7e-3, 8e-4], 2e-4);
        const pin = b.at({ p: [0, h - 75e-4, 7e-4] });
        pin.add(faceZ(lathe([[0, 0], [6e-3, 0], [65e-4, 2e-3], [3e-3, 4e-3], [3e-3, 9e-3], [5e-3, 0.0105], [5e-3, 0.013], [0, 0.0135]], 14, 45)), c.m("pin"));
        b.mark("grip", [0, h / 2, 0], gripRot([0, 1, 0], [0, 0, 1]));
        return;
      }
      if (v === "flashcard") {
        const w = 0.1;
        const h = 0.07;
        rb(b, w, h, 16e-4, c.m("paper"), [0, h / 2, 0], 7e-4);
        rb(b, w - 2e-3, h - 2e-3, 6e-4, c.m("accent"), [0, h / 2, -7e-4], 3e-4);
        rb(b, w - 4e-3, 6e-3, 5e-4, c.m("accent"), [0, 6e-3, 8e-4], 2e-4);
        labelPlate(b.at({ p: [0, h / 2 + 4e-3, 9e-4] }), { w: w * 0.86, h: 0.045, text: c.param("text", "la casa"), plate: false, bg: "#f4f1ea", border: true });
        b.mark("grip", [0, h / 2, 0], gripRot([0, 1, 0], [0, 0, 1]));
        return;
      }
      const col = NOTE[v] ?? NOTE.yellow;
      const s = 0.076;
      const paperM = c.m("paper", M(col, "paper"));
      let z0 = 0;
      if (v === "pad") {
        for (let i = 0; i < 5; i++) {
          const g2 = rbox(s, s, 15e-4, 5e-4);
          tint(g2, () => 0.9 + 0.025 * i);
          b.add(g2, paperM, { p: [(i - 2) * 6e-4, s / 2, -82e-4 + i * 16e-4], r: [0, 0, (i * 7 % 5 - 2) * 0.012] });
        }
        z0 = -95e-5;
      }
      const g = new BoxGeometry(s, s, 3e-4, 4, 12, 1);
      g.deleteAttribute("uv");
      g.translate(0, s / 2, 0);
      const lc = 0.3 * s;
      const th = 15 * PI / 180;
      deform(g, (p) => {
        const d = clamp((lc - p.y) / lc) * lc;
        const a = d / lc * th * (0.8 + 0.4 * clamp((p.x + s / 2) / s));
        const R = lc / th;
        p.z += R * (1 - Math.cos(a));
        p.y = lc - R * Math.sin(a) - (p.y < lc ? 0 : lc - p.y);
      });
      if (v !== "pad") tint(g, (_x, y, z) => y > s - 0.02 && z < 0 ? 0.84 : 1);
      b.add(g, paperM, { p: [0, 0, z0] });
      labelPlate(b.at({ p: [0, s * 0.6, z0 - 3e-4] }), { w: s * 0.86, h: s * 0.48, text: c.param("text", v === "pad" ? "To do" : "Idea!"), plate: false, bg: hex(col), fg: "#1f2f6e", font: 'italic %spx "Comic Sans MS", "Segoe Print", "Bradley Hand", "Marker Felt", cursive' });
      b.mark("grip", [0, s * 0.5, 0], gripRot([0, 1, 0], [0, 0, 1]));
    }
  },
  soapBubble: {
    desc: "Soap bubble, 16 cm: one thin iridescent film layer (swirling rainbow vertex colours, nearly clear in the middle with a brighter Fresnel rim), a bright window-shaped specular highlight upper-left and a small secondary glint; casts no shadow. State popped hides the film and shows the burst: curled iridescent film shards flying out, and clear droplets streaking away in short trails. Origin at the bottom of the sphere",
    category: "game",
    tags: ["bubble", "soap", "pop", "float", "iridescent", "kids", "calm"],
    heroScale: 1.5,
    states: {
      popped: {
        desc: "burst: film hidden, droplet ring and falling drops shown",
        default: false,
        apply: (obj, v) => {
          vis(obj, "film", !v);
          vis(obj, "droplets", !!v);
          noShadow(obj.getObjectByName("film"));
          noShadow(obj.getObjectByName("droplets"));
        }
      }
    },
    gallery: { popped: { state: { popped: true } } },
    build(c) {
      const b = c.b;
      const r = 0.08;
      const f = b.part("film", { p: [0, r, 0] });
      const g = deform(sphere(r, 32, 20), (q) => {
        const k = 1 + 0.035 * (noise3(q.x * 9 + 1.3, q.y * 9, q.z * 9, c.seed + 5) - 0.5) * 2 + 0.02 * (q.y / r);
        q.multiplyScalar(k);
        q.x *= 1.02;
      });
      paint(g, (x, y, z) => {
        const h = (0.55 + 0.9 * (y / r) + 0.5 * noise3(x * 22 + 3, y * 22, z * 22, c.seed) + 2) % 1;
        return new Color().setHSL(h, 0.9, 0.62);
      });
      f.add(g, bubbleMat());
      const n0 = [-0.28, 0.42, 0.86];
      const l0 = Math.hypot(...n0);
      const n = [n0[0] / l0, n0[1] / l0, n0[2] / l0];
      const win = f.at({ p: [n[0] * r * 1.002, n[1] * r * 1.002, n[2] * r * 1.002], r: aim(n) });
      for (const [px, py] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) win.add(rbox(r * 0.17, r * 0.2, 6e-4, 3e-3), glowMat(16777215, 1.4), { p: [px * r * 0.1, py * r * 0.115, 0], r: [-py * 0.08, px * 0.08, 0] });
      const n2 = [0.42, -0.42, 0.8];
      const l2 = Math.hypot(...n2);
      f.add(ellipsoid(r * 0.07, r * 0.035, 8e-4, 10, 6), glowMat(16777215, 1.1), { p: [n2[0] / l2 * r * 1.002, n2[1] / l2 * r * 1.002, n2[2] / l2 * r * 1.002], r: aim([n2[0] / l2, n2[1] / l2, n2[2] / l2]) });
      const dp = b.part("droplets", { p: [0, r, 0] });
      const dm = M(15399167, "glass");
      const shardM = bubbleShardMat();
      for (let i = 0; i < 12; i++) {
        const a = i / 12 * TAU + c.rnd() * 0.3;
        const el = (c.rnd() - 0.35) * 1.1;
        const rr = r * (1.25 + c.rnd() * 0.2);
        const dir = [Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)];
        const sz = 3e-3 + c.rnd() * 2e-3;
        if (i % 2 === 0) {
          const R = rr - 0.023;
          const w = 0.3 + 0.15 * c.rnd();
          const h = 0.26 + 0.12 * c.rnd();
          const th = Math.acos(dir[1]);
          const ph = Math.atan2(dir[2], -dir[0]);
          const sg = new SphereGeometry(R, 5, 4, ph - w / 2, w, th - h / 2, h);
          sg.deleteAttribute("uv");
          deform(sg, (q) => q.multiplyScalar(1 + 0.05 * Math.sin(q.y * 70 + i)), false);
          paint(sg, (_x, y) => new Color().setHSL((0.55 + y * 6 + i * 0.13) % 1, 0.9, 0.65));
          dp.add(sg, shardM);
        }
        for (let k = 0; k < 3; k++) {
          const d = rr - k * 85e-4;
          const ks = 1 - k * 0.3;
          dp.add(sphere(sz * ks, 6, 4).scale(1, 1, 2 - k * 0.4), dm, { p: [dir[0] * d, dir[1] * d, dir[2] * d], r: aim(dir) });
        }
      }
    }
  },
  laserMazeEmitter: {
    desc: "Laser-maze security emitter: post (1.09 m pole on a weighted base with an alarm beacon on top, hazard band, two 13 cm emitter heads at 0.35 and 0.8 m each firing a red beam along +Z into a receiver post) or wall (16 x 24 cm wall plate with 4 screws, a hazard stripe and a beacon, back on z = 0, one beam into a matching receiver plate). Beams: 7 mm emissive core in a 2 cm additive halo with a hit glow, no shadows. Parts beam (upper / only) and beam1 (lower) hold the beams and their receivers (origin at the lens, +Z); beam length param (default 1.5 m); states on (beams, receivers, lenses and rings; off beams leave the bounds) and tripped (beacon flares red, status LEDs and head rings green > red, beams brighter and thicker)",
    category: "game",
    tags: ["laser", "maze", "beam", "security", "heist", "trip wire", "alarm", "emitter", "sensor"],
    variants: ["post", "wall"],
    slots: { body: "plastic.dark", pole: "metal.brushed", base: "rubber.black", trim: "metal.brass", stripe: "paint.accent" },
    anchors: ["beam"],
    heroScale: 1,
    params: { beam: "beam length in metres from the lens (default 1.5)" },
    states: {
      on: {
        desc: "beams firing (lens and lens ring glow) or off (lenses and rings dark)",
        default: true,
        apply: (obj, v) => {
          obj.userData.laserOn = !!v;
          for (const n of ["beam", "beam1"]) {
            const o = obj.getObjectByName(n);
            if (!o) continue;
            o.visible = !!v;
            o.scale.z = v ? 1 : 1e-4;
            noShadow(o);
          }
          for (const n of ["lens0", "lens1"]) partLook(obj, n, v ? glowMat(16722458, 1.3) : M(4199444, "gloss"));
          for (const n of ["ring0", "ring1"]) partLook(obj, n, v ? glowMat(obj.userData.laserTripped ? 16718362 : 1638220) : M(1845792, "gloss"));
        }
      },
      tripped: {
        desc: "alarm: the beacon, status LEDs and head rings turn red (green when armed) and the beams flare brighter and thicker",
        default: false,
        apply: (obj, v) => {
          obj.userData.laserTripped = !!v;
          for (const n of ["led0", "led1", "ring0", "ring1"]) partGlow(obj, n, v ? 16718362 : 1638220);
          partLook(obj, "beacon", v ? glowMat(16716808, 2) : glowMat(2787898, 0.5));
          vis(obj, "flare", !!v);
          for (const n of ["beam", "beam1"])
            obj.getObjectByName(n)?.traverse((o) => {
              const m = o;
              const fx = m.isMesh ? m.material.userData.fx : void 0;
              if (!fx) return;
              const halo = fx.opacity < 0.9;
              m.material = halo ? v ? glowMat(16714244, 1.3, 0.42) : glowMat(16718346, 1, 0.25, true) : glowMat(v ? 16716294 : 16724e3, v ? 1.6 : 1.2, 0.99);
              if (halo) m.scale.set(v ? 1.6 : 1, v ? 1.6 : 1, 1);
            });
          noShadow(obj.getObjectByName("flare"));
        }
      }
    },
    gallery: { wall: { variant: "wall" }, tripped: { state: { tripped: true } }, off: { variant: "wall", state: { on: false } } },
    build(c) {
      const b = c.b;
      const len = c.param("beam", 1.5);
      const body = c.m("body");
      const wall = c.variant === "wall";
      const head = (hb, i, k2) => {
        rb(hb, 0.06 * k2, 0.05 * k2, 0.09 * k2, body, [0, 0, 0.05 * k2], 8e-3);
        rb(hb, 0.062 * k2, 9e-3 * k2, 0.092 * k2, c.m("stripe"), [0, -0.012 * k2, 0.05 * k2], 3e-3);
        for (let q = 0; q < 4; q++) hb.add(new BoxGeometry(4e-3 * k2, 92e-4 * k2, 0.0925 * k2), "ink", { p: [(-0.022 + q * 0.0145) * k2, -0.012 * k2, 0.05 * k2], r: [0, 0, 0.6] });
        hb.add(faceZ(cyl(0.021 * k2, 8e-3 * k2, 24)), c.m("trim"), { p: [0, 0, 0.094 * k2] });
        hb.part(`ring${i}`, { p: [0, 0, 0.094 * k2 + 8e-3 * k2] }).add(torus(0.017 * k2, 28e-4 * k2, 6, 28), glowMat(1638220));
        hb.part(`lens${i}`, { p: [0, 0, 0.1 * k2] }).add(faceZ(cyl(0.012 * k2, 3e-3 * k2, 18)), glowMat(16722458, 1.3));
        const led = hb.part(`led${i}`, { p: [-0.016 * k2, 0.025 * k2, 0.03 * k2] });
        led.add(cyl(75e-4, 3e-3, 16), "metal.chrome");
        led.add(sphere(6e-3, 12, 8).scale(1, 0.75, 1), glowMat(1638220), { p: [0, 3e-3, 0] });
        for (let q = 0; q < 3; q++) hb.add(new BoxGeometry(0.026 * k2, 3e-3, 4e-3 * k2), "plastic.grey", { p: [0.01 * k2, 0.025 * k2 + 5e-4, (0.05 + q * 0.012) * k2] });
        return 0.1 * k2 + 3e-3 * k2;
      };
      const beam = (name, root, z0, recv) => {
        const bm = b.part(name, { p: [root[0], root[1], root[2] + z0] });
        bm.add(rod([0, 0, 0], [0, 0, len], 35e-4, 35e-4, 10), glowMat(16724e3, 1.2, 0.99));
        bm.add(rod([0, 0, 0], [0, 0, len], 0.01, 0.01, 14), glowMat(16718346, 1, 0.25, true));
        bm.add(sphere(0.012, 12, 8).scale(1, 1, 0.4), glowMat(16724e3, 1.4), { p: [0, 0, len] });
        recv(bm.at({ p: [0, 0, len], r: [0, PI, 0] }));
      };
      const receiverHead = (rh, k2) => {
        rb(rh, 0.05 * k2, 0.05 * k2, 0.04 * k2, body, [0, 0, -0.022 * k2], 6e-3);
        rh.add(faceZ(cyl(0.02 * k2, 4e-3 * k2, 24)), c.m("trim"), { p: [0, 0, -3e-3 * k2] });
        rh.add(faceZ(cyl(0.015 * k2, 2e-3 * k2, 18)), M(2099722, "gloss"), { p: [0, 0, -5e-4] });
      };
      if (wall) {
        const W = 0.16;
        const H = 0.24;
        const k2 = 1.3;
        const hy = 0.14;
        rb(b, W, H, 0.014, c.m("pole"), [0, H / 2, 7e-3], 7e-3);
        for (const sx of [-1, 1])
          for (const sy of [-1, 1]) {
            const p = [sx * (W / 2 - 0.015), H / 2 + sy * (H / 2 - 0.015), 0.014];
            b.add(lathe([[0, 0], [65e-4, 0], [6e-3, 18e-4], [35e-4, 3e-3], [0, 32e-4]], 14, 50).rotateX(PI / 2), "metal.steel", { p });
            b.add(new BoxGeometry(9e-3, 14e-4, 1e-3), "ink", { p: [p[0], p[1], 0.0174], r: [0, 0, sx * sy * 0.6] });
          }
        const sy0 = 0.045;
        rb(b, W - 0.012, 0.03, 16e-4, "paint.accent", [0, sy0, 0.0148], 1e-3);
        for (let q = 0; q < 7; q++) {
          const x = -W / 2 + 0.014 + q * 0.02;
          b.add(ext(polyShape([[x, -0.014], [x + 9e-3, -0.014], [Math.min(x + 0.018, W / 2 - 7e-3), 0.014], [Math.min(x + 9e-3, W / 2 - 0.016), 0.014]]), 8e-4, 0, 1, 1, 40), "ink", { p: [0, sy0, 0.0156] });
        }
        b.add(faceZ(cyl(0.016, 0.012, 20)), "metal.dark", { p: [0, H - 0.03, 0.014] });
        b.part("beacon", { p: [0, H - 0.03, 0.026] }).add(sphere(0.014, 16, 10).scale(1, 1, 0.8), glowMat(2787898, 0.5));
        b.part("flare", { p: [0, H - 0.03, 0.026] }).add(sphere(0.03, 16, 10), glowMat(16719888, 1.2, 0.3));
        rb(b, 0.056, 0.056, 0.026, body, [0, hy, 0.027], 6e-3);
        const z0 = head(b.at({ p: [0, hy, 0.02] }), 0, k2);
        beam("beam", [0, hy, 0.02], z0, (r0) => {
          rb(r0, W, H, 0.014, c.m("pole"), [0, H / 2 - hy, -0.034 - 7e-3], 7e-3);
          receiverHead(r0, k2);
        });
        vis(b.p.g, "flare", false);
        return;
      }
      b.add(lathe([[0, 0], [0.15, 0], [0.152, 0.012], [0.14, 0.032], [0, 0.034]], 32, 40), c.m("base"));
      b.add(lathe([[0, 0.032], [0.11, 0.032], [0.108, 0.045], [0.034, 0.05], [0, 0.05]], 28, 40), "metal.dark");
      b.add(rod([0, 0.045, 0], [0, 1.03, 0], 0.024, 0.024, 16), c.m("pole"));
      for (let i = 0; i < 6; i++) b.add(cyl(0.0255, 0.02, 16), i % 2 ? "ink" : c.m("stripe"), { p: [0, 0.09 + i * 0.02, 0] });
      b.add(lathe([[0, 0], [0.03, 0], [0.03, 0.014], [0.026, 0.02], [0, 0.02]], 20, 45), body, { p: [0, 1.025, 0] });
      b.part("beacon", { p: [0, 1.045, 0] }).add(lathe([[0, 0], [0.022, 0], [0.022, 0.022], [0.016, 0.036], [0, 0.04]], 20, 60), glowMat(2787898, 0.5));
      b.part("flare", { p: [0, 1.065, 0] }).add(sphere(0.06, 16, 10), glowMat(16719888, 1.2, 0.28));
      const k = 1.45;
      const heads = [
        [0, 0.8, "beam"],
        [1, 0.35, "beam1"]
      ];
      for (const [i, y, n] of heads) {
        rb(b, 0.07, 0.05, 0.07, "metal.dark", [0, y, 0], 6e-3);
        const z0 = head(b.at({ p: [0, y, 0.01] }), i, k);
        beam(n, [0, y, 0.01], z0, (r0) => {
          receiverHead(r0, k);
          if (i === 0) {
            const py = -y;
            r0.add(rod([0, py + 0.02, -0.06], [0, py + 0.95, -0.06], 0.018, 0.018, 14), c.m("pole"));
            r0.add(lathe([[0, 0], [0.12, 0], [0.122, 0.012], [0.11, 0.03], [0, 0.032]], 28, 40), c.m("base"), { p: [0, py, -0.06] });
            rb(r0, 0.06, 0.05, 0.06, "metal.dark", [0, 0, -0.06], 6e-3);
            rb(r0, 0.06, 0.05, 0.06, "metal.dark", [0, py + 0.35, -0.06], 6e-3);
            r0.add(lathe([[0, 0], [0.022, 0], [0.022, 0.012], [0, 0.016]], 16, 45), body, { p: [0, py + 0.95, -0.06] });
          }
        });
      }
      vis(b.p.g, "flare", false);
    }
  },
  zenGarden: {
    desc: "Zen sand tray, 0.6 x 0.42 x 0.08 m: dark wood frame with brass corners, raked sand (flat-shaded grooves), three stones with moss and a small wooden rake. State pattern raked (straight lines with rings around the stones) / swirl / smooth swaps the sand. Anchor surface (sand centre)",
    category: "game",
    tags: ["zen", "garden", "sand", "rake", "tray", "meditation", "calm", "japanese", "rocks"],
    slots: { frame: "wood.dark", base: "wood.mid", sand: "sand", stone: "stone.dark", rake: "wood.light" },
    anchors: ["surface"],
    heroScale: 1,
    states: {
      pattern: {
        desc: "sand pattern: raked (lines + rings round stones), swirl (spiral) or smooth (freshly levelled)",
        default: "raked",
        values: ["raked", "swirl", "smooth"],
        apply: (obj, v) => {
          vis(obj, "sandRaked", v === "raked");
          vis(obj, "sandSwirl", v === "swirl");
          vis(obj, "sandSmooth", v === "smooth");
        }
      }
    },
    gallery: { swirl: { state: { pattern: "swirl" } } },
    build(c) {
      const b = c.b;
      const W = 0.6;
      const D = 0.42;
      const frame = c.m("frame");
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) rb(b, 0.04, 0.012, 0.04, frame, [sx * (W / 2 - 0.04), 6e-3, sz * (D / 2 - 0.04)], 4e-3);
      rb(b, W - 0.01, 0.016, D - 0.01, c.m("base"), [0, 0.02, 0], 5e-3);
      for (const s of [-1, 1]) {
        rb(b, W, 0.05, 0.03, frame, [0, 0.053, s * (D / 2 - 0.015)], 6e-3);
        rb(b, 0.03, 0.05, D - 0.06, frame, [s * (W / 2 - 0.015), 0.053, 0], 6e-3);
      }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) rb(b, 0.034, 4e-3, 0.034, "metal.brass", [sx * (W / 2 - 0.016), 0.0785, sz * (D / 2 - 0.016)], 15e-4);
      const sy = 0.06;
      const sw = W - 0.06;
      const sd = D - 0.06;
      const rocks = [[-0.14, -0.03, 0.05, 1], [0.1, -0.075, 0.036, 2], [0.15, 0.06, 0.024, 3]];
      const A = 32e-4;
      const P = 0.03;
      const wave = (ph) => A * 0.5 * (1 + Math.cos(TAU * ph));
      const fns = [
        [
          "sandRaked",
          (x, z) => {
            for (const [rx, rz, rr] of rocks) {
              const d = Math.hypot(x - rx, z - rz);
              if (d < rr * 0.9) return 0;
              if (d < rr + 0.075) return wave((d - rr) / P);
            }
            return wave(z / P);
          }
        ],
        [
          "sandSwirl",
          (x, z) => {
            for (const [rx, rz, rr] of rocks) if (Math.hypot(x - rx, z - rz) < rr * 1.25) return A * 0.4;
            return wave(Math.hypot(x, z) / P + Math.atan2(z, x) / TAU);
          }
        ],
        ["sandSmooth", (x, z) => 6e-4 * noise3(x * 40, 0, z * 40, 3)]
      ];
      for (const [name, fn] of fns) {
        const g = new PlaneGeometry(sw, sd, 64, 42);
        g.deleteAttribute("uv");
        g.rotateX(-PI / 2);
        const p = g.getAttribute("position");
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i);
          const z = p.getZ(i);
          const edge = Math.min(sw / 2 - Math.abs(x), sd / 2 - Math.abs(z));
          p.setY(i, fn(x, z) * clamp(edge / 0.012));
        }
        b.part(name, { p: [0, sy, 0] }).add(faceted(g), c.m("sand"));
      }
      for (const [x, z, r, seed] of rocks) rockBlob(b.at({ p: [x, sy - r * 0.18, z] }), { r, look: seed === 2 ? "stone.light" : c.m("stone"), seed, flat: 0.72 });
      b.add(blob([0.045, 8e-3, 0.035], { seed: 8, amp: 0.3, detail: 1 }), "foliage.dark", { p: [-0.11, sy + 2e-3, -5e-3] });
      const rake = c.m("rake");
      rb(b, 0.012, 0.012, 0.1, rake, [0.2, sy + 0.017, 0.1], 3e-3);
      for (let i = 0; i < 6; i++) b.add(rod([0.2, sy + 0.012, 0.06 + i * 0.016], [0.2, sy + 2e-3, 0.06 + i * 0.016], 22e-4, 18e-4, 6), rake);
      b.add(rod([0.194, sy + 0.017, 0.1], [-0.02, sy + 6e-3, 0.13], 45e-4, 45e-4, 8), rake);
      b.mark("surface", [0, sy + A, 0]);
    }
  },
  // ================================================================ P2
  waterSplash: {
    desc: "Water splash effect meshes: crown (0.3 m impact crown with spiky rim droplets, central jet, ripple rings on a pool disc) or spray (0.8 m fan of translucent tapered streams leaving a nozzle at the origin along +Z, breaking into droplets, with small impact splashes, a puddle sheet and soft mist where they land). Anchor surface (water level)",
    category: "game",
    tags: ["splash", "water", "spray", "droplets", "fx", "impact", "ripple", "hose", "puddle"],
    variants: ["crown", "spray"],
    slots: { water: "liquid.water" },
    anchors: ["surface"],
    budget: "medium",
    heroScale: 1,
    gallery: { spray: { variant: "spray" } },
    build(c) {
      const b = c.b;
      const drop = M(14217983, "gloss");
      const water = c.m("water");
      if (c.variant === "spray") {
        const jet = fxMat("sprayJet", () => new MeshStandardMaterial({ color: 14085887, roughness: 0.1, metalness: 0, transparent: true, opacity: 0.66, emissive: 1451054 }));
        const mist = fxMat("sprayMist", () => new MeshStandardMaterial({ color: 16055039, emissive: 8030870, roughness: 1, metalness: 0, transparent: true, opacity: 0.16, depthWrite: false }));
        const lands = [];
        for (let k = 0; k < 9; k++) {
          const a = (k / 8 - 0.5) * 0.7;
          const sp = 2.4 + c.rnd() * 0.5;
          const up = 0.55 + c.rnd() * 0.2;
          const vx = Math.sin(a) * sp * Math.cos(up);
          const vz = Math.cos(a) * sp * Math.cos(up);
          const vy = sp * Math.sin(up);
          const tEnd = (vy + Math.sqrt(vy * vy + 2 * 9.8 * 0.03)) / 9.8;
          const at = (t) => [vx * t, 0.03 + vy * t - 4.9 * t * t, vz * t];
          const pts = [];
          for (let i = 0; i <= 14; i++) pts.push(at(i / 14 * tEnd * 0.7));
          b.add(sweep(pts, (t) => 0.011 * (1 - 0.75 * t) + 1e-3, { seg: 18, radial: 7, caps: [false, "round"] }), jet);
          for (let d = 0; d < 6; d++) {
            const t = tEnd * (0.75 + d * 0.045);
            const q = at(t);
            const rr = 32e-4 * (1 - d * 0.1) * (0.8 + 0.4 * c.rnd());
            b.add(sphere(rr, 6, 4).scale(1, 1.25, 1), jet, { p: [q[0] + (c.rnd() - 0.5) * 0.012, Math.max(rr, q[1]), q[2]] });
          }
          lands.push(at(tEnd));
        }
        for (let k = 0; k < lands.length; k += 2) {
          const [x, , z] = lands[k];
          const cr = 0.022 + 0.01 * c.rnd();
          b.add(surface(16, 3, (u, v2) => {
            const a = u * TAU;
            const sp = Math.pow(0.5 + 0.5 * Math.cos(a * 6), 3);
            const r = cr * (0.6 + 0.5 * v2);
            return [Math.cos(a) * r, v2 * (0.018 + 0.012 * sp), Math.sin(a) * r];
          }, { closedU: true }), doubleSided(jet), { p: [x, 0, z] });
          b.add(lay(torus(cr * 1.6, 16e-4, 4, 24)), jet, { p: [x, 2e-3, z] });
          for (let d = 0; d < 3; d++) b.add(sphere(28e-4, 6, 4), jet, { p: [x + Math.cos(d * 2.1 + k) * cr, 0.03 + 8e-3 * d, z + Math.sin(d * 2.1 + k) * cr] });
        }
        b.add(smoothBlot(0.34, 0.12, 4, 0.12).rotateX(-PI / 2), M(10275814, "water"), { p: [0, 1e-3, lands[4][2]] });
        for (let i = 0; i < 4; i++) b.add(blob([0.07, 0.045, 0.06], { seed: i + 3, amp: 0.15, detail: 2, smoothDeg: 180 }), mist, { p: [(i - 1.5) * 0.12, 0.05 + 0.01 * i, lands[4][2] - 0.04 + 0.03 * (i % 2)] });
        b.add(faceZ(cyl(0.012, 0.03, 14)), "metal.brass", { p: [0, 0.03, -0.03] });
        b.add(faceZ(cyl(0.016, 0.012, 14)), "rubber.black", { p: [0, 0.03, -0.045] });
        b.mark("surface", [0, 0, 0]);
        return;
      }
      b.add(cyl(0.16, 1e-3, 40), water);
      for (const [R, rr] of [
        [0.1, 4e-3],
        [0.14, 3e-3]
      ])
        b.add(lay(torus(R, rr, 6, 48)), drop, { p: [0, 2e-3, 0] });
      const sheet = surface(
        48,
        6,
        (u, v) => {
          const a = u * TAU;
          const spike = Math.pow(0.5 + 0.5 * Math.cos(a * 12), 3);
          const H = 0.06 + 0.035 * spike;
          const r = 0.045 + 0.028 * v + 0.022 * v * v + 6e-3 * spike * v;
          return [Math.cos(a) * r, v * H, Math.sin(a) * r];
        },
        { closedU: true }
      );
      b.add(sheet, doubleSided(water));
      for (let k = 0; k < 12; k++) {
        const a = k / 12 * TAU;
        b.add(sphere(65e-4, 10, 8).scale(1, 1.25, 1), drop, { p: [Math.cos(a) * 0.1, 0.1 + 2e-3 * Math.sin(k * 2.7), Math.sin(a) * 0.1] });
      }
      b.add(lathe([[0, 0], [0.018, 0], [0.01, 0.04], [7e-3, 0.1], [0, 0.112]], 14, 70), water);
      b.add(sphere(0.011, 12, 8).scale(1, 1.3, 1), drop, { p: [0, 0.13, 0] });
      for (let k = 0; k < 10; k++) {
        const a = c.rnd() * TAU;
        const r = 0.07 + c.rnd() * 0.1;
        b.add(sphere(3e-3 + c.rnd() * 4e-3, 8, 6), drop, { p: [Math.cos(a) * r, 0.04 + c.rnd() * 0.14, Math.sin(a) * r] });
      }
      b.mark("surface", [0, 1e-3, 0]);
    }
  },
  breathingOrb: {
    desc: "Breathing-coach orb, 0.33 m: white pedestal with a brushed trim, a glowing ring, a lit emissive dish and four phase lamps (inhale / hold / exhale / rest, the current one lit), a spiral ribbon of light rising to a floating glowing orb wrapped in a soft breathing aura. Part orb (anchor) scales with state breath 0..1 (0.6x empty .. 1x full; the aura swells with it); state phase inhale / hold / exhale / rest recolours orb, aura, ring, dish and light spiral (cyan / blue / violet / warm) and lights its lamp",
    category: "game",
    tags: ["breathing", "meditation", "calm", "orb", "wellness", "mindfulness", "coach", "relax"],
    slots: { base: "paint.white", trim: "metal.brushed" },
    anchors: ["orb"],
    budget: "medium",
    heroScale: 1,
    states: {
      breath: {
        desc: "lung fill 0..1: orb scale 0.6..1 (the light spiral follows the orb)",
        default: 1,
        range: [0, 1],
        apply: (obj, v) => {
          const s = 0.6 + 0.4 * clamp(Number(v));
          const o = obj.getObjectByName("orb");
          if (o) o.scale.setScalar(s);
          const col = obj.getObjectByName("column");
          if (col) col.scale.y = (ORB_Y - ORB_R * s - ORB_BASE) / (ORB_Y - ORB_R - ORB_BASE);
          noShadow(col);
          noShadow(o);
        }
      },
      phase: {
        desc: "breathing phase colour: inhale cyan, hold blue, exhale violet, rest warm; the matching base lamp lights up",
        default: "inhale",
        values: ["inhale", "hold", "exhale", "rest"],
        apply: (obj, v) => {
          const key = ORB_PHASE[String(v)] ? String(v) : "inhale";
          const col = ORB_PHASE[key];
          for (const n of ["core", "ring", "orbit", "column", "dish"]) partGlow(obj, n, col);
          Object.keys(ORB_PHASE).forEach((k, i) => partLook(obj, `lamp${i}`, k === key ? glowMat(ORB_PHASE[k], 1.4) : M(new Color(ORB_PHASE[k]).multiplyScalar(0.5).getHex(), "gloss")));
        }
      }
    },
    gallery: { exhale: { state: { phase: "exhale", breath: 0 } }, hold: { state: { phase: "hold", breath: 1 } } },
    build(c) {
      const b = c.b;
      const c0 = ORB_PHASE.inhale;
      b.add(lathe([[0, 0], [0.16, 0], [0.165, 8e-3], [0.158, 0.03], [0.125, 0.05], [0.1, 0.056], [0.072, 0.056], [0.072, 0.05], [0, 0.05]], 48, 40), c.m("base"));
      b.add(lay(torus(0.163, 4e-3, 6, 56)), c.m("trim"), { p: [0, 0.012, 0] });
      b.add(lay(torus(0.074, 4e-3, 6, 40)), c.m("trim"), { p: [0, 0.056, 0] });
      b.part("ring").add(lay(torus(0.112, 5e-3, 8, 56)), glowMat(c0, 1), { p: [0, 0.052, 0] });
      Object.keys(ORB_PHASE).forEach((k, i) => {
        const a = PI / 2 - (i - 1.5) * 0.3;
        const rr = 0.142;
        const lp = b.at({ p: [Math.cos(a) * rr, 0.0405, Math.sin(a) * rr], r: [0, PI / 2 - a, 0] });
        lp.add(cyl(0.0105, 4e-3, 20), c.m("trim"), { r: [0.62, 0, 0] });
        lp.part(`lamp${i}`).add(sphere(85e-4, 12, 8).scale(1, 0.45, 1), k === "inhale" ? glowMat(ORB_PHASE[k], 1.4) : M(new Color(ORB_PHASE[k]).multiplyScalar(0.5).getHex(), "gloss"), { p: [0, 35e-4, 25e-4], r: [0.62, 0, 0] });
      });
      b.part("dish").add(lathe([[0.07, 0.056], [0.04, 0.0525], [0, 0.051]], 40, 30), glowMat(c0, 0.9), { p: [0, 2e-4, 0] });
      const colH = ORB_Y - ORB_R - ORB_BASE;
      const col = b.part("column", { p: [0, ORB_BASE, 0] });
      for (const ph of [0, PI]) {
        const pts = [];
        for (let i = 0; i <= 24; i++) {
          const t = i / 24;
          const a = ph + t * TAU * 1.25;
          const rr = 0.045 - 0.012 * Math.sin(t * PI);
          pts.push([Math.cos(a) * rr, 4e-3 + t * (colH + 6e-3), Math.sin(a) * rr]);
        }
        col.add(sweep(pts, (t) => 26e-4 * (1 - 0.5 * t), { seg: 60, radial: 6, caps: "round" }), glowMat(c0, 1.2));
      }
      const orb = b.part("orb", { p: [0, ORB_Y, 0] });
      orb.part("core").add(sphere(ORB_R, 32, 20), glowMat(c0, 1));
      orb.part("orbit").add(sphere(ORB_R * 1.22, 24, 16), glowMat(c0, 0.9, 0.16), {});
      orb.mark("orbTop", [0, ORB_R, 0]);
    }
  }
};
export {
  lib314b
};
