/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  NormalBlending,
  BufferAttribute,
  BufferGeometry,
  BackSide,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DataTexture,
  DoubleSide,
  Euler,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  Path,
  RGBAFormat,
  RingGeometry,
  ShaderMaterial,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  Vector3
} from "@iwsdk/core";
import { aim, gripRot } from "../builder.js";
import { box, crease, ext, lathe, merge, noise3, paint, polyShape, rbox, rod, rrectShape, tfMatrix } from "../core.js";
import { blob, cbox, cyl, deform, ellipsoid, faceted, sphere, sweep, torus } from "../geo.js";
import { M, shaderSafeName, tint } from "../look.js";
import { button, dial, dialAngle, knob, labelPlate, lamp, screenFace } from "../parts/controls.js";
import { handle } from "../parts/handle.js";
const PI = Math.PI;
const TAU = PI * 2;
const faceZ = (g) => g.rotateX(PI / 2);
const HAZ = () => M(15778841, "satin");
const PCB = () => M(2058812, "satin");
const CELL = () => M(1780323, "gloss");
const SCORCH = () => M(1511950, "matte");
const GUN = () => M(6120558, "satin");
const GUN_L = () => M(9081243, "satin");
function slotOr(c, slot, fallback) {
  return c.overridden(slot) ? c.m(slot) : fallback();
}
const FX = /* @__PURE__ */ new Map();
function addGlow(color, strength = 1, opacity = 1) {
  const c = new Color(color);
  const key = `add|${c.getHexString()}|${strength}|${opacity}`;
  let m = FX.get(key);
  if (!m) {
    const b = new MeshBasicMaterial({
      color: c,
      vertexColors: true,
      transparent: true,
      opacity: Math.min(0.92, 0.2 + 0.6 * strength) * opacity,
      blending: NormalBlending,
      depthWrite: false,
      side: DoubleSide,
      toneMapped: false
    });
    b.name = shaderSafeName(`c313_${key}`);
    m = b;
    FX.set(key, m);
  }
  return m;
}
function unlit(color, opacity = 1) {
  const c = new Color(color);
  const key = `unlit|${c.getHexString()}|${opacity}`;
  let m = FX.get(key);
  if (!m) {
    const b = new MeshBasicMaterial({ color: c, vertexColors: true, transparent: opacity < 1, opacity, depthWrite: opacity >= 1, toneMapped: false });
    b.name = shaderSafeName(`c313_${key}`);
    m = b;
    FX.set(key, m);
  }
  return m;
}
function faded(color, opacity, finish = "satin") {
  const key = `fade|${color}|${opacity}|${finish}`;
  let m = FX.get(key);
  if (!m) {
    m = M(color, finish).clone();
    m.transparent = true;
    m.opacity = opacity;
    m.depthWrite = false;
    m.name = shaderSafeName(`c313_${key}`);
    FX.set(key, m);
  }
  return m;
}
let NO_SHADOW;
function noShadow(me) {
  me.castShadow = false;
  me.receiveShadow = false;
  me.customDepthMaterial = NO_SHADOW ?? (NO_SHADOW = new ShaderMaterial({
    vertexShader: "void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "void main() { gl_FragColor = vec4(1.0); discard; }"
  }));
  return me;
}
function fxMesh(b, name, items, m, alpha) {
  const geos = items.map(([g, t]) => t ? g.applyMatrix4(tfMatrix(t)) : g);
  const mg = merge(geos, !!m.vertexColors || !!alpha);
  if (alpha) {
    const p = mg.getAttribute("position");
    const c3 = mg.getAttribute("color");
    const c4 = new Float32Array(p.count * 4);
    for (let i = 0; i < p.count; i++) {
      c4[i * 4] = c3.getX(i);
      c4[i * 4 + 1] = c3.getY(i);
      c4[i * 4 + 2] = c3.getZ(i);
      c4[i * 4 + 3] = Math.min(1, Math.max(0, alpha(p.getX(i), p.getY(i), p.getZ(i))));
    }
    mg.setAttribute("color", new BufferAttribute(c4, 4));
  }
  const me = noShadow(b.mesh(name, mg, m));
  for (const g of geos) g.dispose();
  return me;
}
function gradient(g, axis, lo, hi, fn) {
  return tint(g, (x, y, z) => {
    const v = axis === "x" ? x : axis === "y" ? y : z;
    return fn(Math.min(1, Math.max(0, (v - lo) / (hi - lo))));
  });
}
const smooth = (e0, e1, x) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
function setPartMat(obj, part, look) {
  obj.getObjectByName(part)?.traverse((o) => {
    const m = o;
    if (m.isMesh) m.material = M(look);
  });
}
function show(obj, part, on) {
  const p = obj.getObjectByName(part);
  if (p) p.visible = on;
}
function first(obj, key) {
  const k = `_c313_${key}`;
  if (obj.userData[k]) return false;
  obj.userData[k] = true;
  return true;
}
function hazard(b, w, h, p, r = [0, 0, 0], light = HAZ()) {
  const f = b.at({ p, r });
  f.add(rbox(w, h, 3e-3, Math.min(12e-4, h * 0.2)), "ink");
  const sw = h * 0.85;
  for (let x0 = -w / 2 + 3e-3; x0 + sw + h * 0.9 <= w / 2 - 2e-3; x0 += sw * 2) {
    const s = polyShape([
      [x0, -h / 2 + 15e-4],
      [x0 + sw, -h / 2 + 15e-4],
      [x0 + sw + h * 0.9, h / 2 - 15e-4],
      [x0 + h * 0.9, h / 2 - 15e-4]
    ]);
    f.add(ext(s, 1e-3, 0, 1, 1, 0), light, { p: [0, 0, 22e-4] });
  }
}
function screw(b, p, r = 7e-3, look = "metal.steel") {
  b.add(faceZ(lathe([[0, 0], [r, 0], [r, r * 0.3], [r * 0.6, r * 0.6], [0, r * 0.62]], 8, 50)), look, { p });
  b.add(box(r * 1.3, r * 0.22, r * 0.2), "ink", { p: [p[0], p[1], p[2] + r * 0.55] });
}
function breaker(b, name, s, look, plate) {
  b.add(cbox(s * 1.2, s * 2, s * 0.25), plate, { p: [0, 0, s * 0.12] });
  const bat = b.part(name, { p: [0, 0, s * 0.25], r: [-0.4, 0, 0] });
  bat.add(rod([0, 0, 0], [0, 0, s * 0.8], s * 0.13, s * 0.1, 6), look);
  bat.add(new OctahedronGeometry(s * 0.16, 1), look, { p: [0, 0, s * 0.8] });
}
function grounded(b, items, r) {
  const m = new Matrix4().makeRotationFromEuler(new Euler(r[0], r[1], r[2]));
  const v = new Vector3();
  let minY = Infinity;
  for (const [g, , t] of items) {
    if (t) g.applyMatrix4(tfMatrix(t));
    const p = g.getAttribute("position");
    for (let i = 0; i < p.count; i++) minY = Math.min(minY, v.fromBufferAttribute(p, i).applyMatrix4(m).y);
  }
  const f = b.at({ p: [0, -minY, 0], r });
  for (const [g, look] of items) f.add(g, look);
  return f;
}
function sph(phi, theta, r, cy = 0) {
  return [-r * Math.cos(phi) * Math.sin(theta), cy + r * Math.cos(theta), r * Math.sin(phi) * Math.sin(theta)];
}
function fbm(x, y, z, seed, oct = 4) {
  let a = 0.5;
  let f = 1;
  let s = 0;
  let n = 0;
  for (let i = 0; i < oct; i++) {
    s += a * noise3(x * f, y * f, z * f, seed + i * 7);
    n += a;
    a *= 0.5;
    f *= 2.1;
  }
  return s / n;
}
function annulus(r0, r1, t, seg = 64) {
  const s = new Shape();
  s.absarc(0, 0, r1, 0, TAU, false);
  const h = new Path();
  h.absarc(0, 0, r0, 0, TAU, true);
  s.holes.push(h);
  return ext(s, t, 0, 1, seg, 0).rotateX(-PI / 2);
}
function pcb(b, o) {
  const { w, h } = o;
  const t = 24e-4;
  const tw = w * 0.36;
  const f = 0.011;
  const outline = polyShape([
    [-tw, 5e-4],
    [tw, 5e-4],
    [tw, f],
    [w / 2, f],
    [w / 2, h],
    [-w / 2, h],
    [-w / 2, f],
    [-tw, f]
  ]);
  b.add(ext(outline, t, 5e-4, 1, 4, 40), PCB());
  const fz = t / 2 + 5e-4;
  const nF = 9;
  for (let i = 0; i < nF; i++) {
    const x = -tw + 5e-3 + i * (tw * 2 - 0.01) / (nF - 1);
    for (const s of [-1, 1]) b.add(box(38e-4, 85e-4, 6e-4), "metal.gold", { p: [x, 55e-4, s * (fz + 3e-4)] });
  }
  const chip = [-w * 0.18, h * 0.58];
  b.add(cbox(0.034, 0.034, 4e-3, 1e-3), "plastic.dark", { p: [chip[0], chip[1], fz + 2e-3] });
  b.add(cbox(0.026, 0.026, 2e-3, 8e-4), "metal.brushed", { p: [chip[0], chip[1], fz + 48e-4] });
  for (let i = 0; i < 3; i++) b.add(cbox(0.011, 0.022, 3e-3), "plastic.dark", { p: [w * 0.12 + i * 0.016, h * 0.62, fz + 15e-4] });
  const caps = [[w * 0.32, h * 0.3], [w * 0.38, h * 0.3], [-w * 0.4, h * 0.25], [w * 0.05, h * 0.25]];
  const good = b.part("capsGood");
  const charred = b.part("capsCharred");
  caps.forEach(([x, y], i) => {
    const burnable = i >= 2;
    const g = burnable ? good : b;
    g.add(faceZ(cyl(45e-4, 8e-3, 10)), "metal.brushed", { p: [x, y, fz - 2e-4] });
    g.add(faceZ(cyl(47e-4, 32e-4, 10)), "plastic.primary", { p: [x, y, fz - 2e-4] });
    if (burnable) {
      charred.add(faceZ(lathe([[0, 0], [47e-4, 0], [52e-4, 3e-3], [49e-4, 6e-3], [56e-4, 78e-4], [38e-4, 94e-4], [18e-4, 88e-4], [0, 98e-4]], 8, 50)), M(1315087, "matte"), { p: [x, y, fz - 2e-4] });
      charred.add(cbox(6e-3, 12e-4, 12e-4), M(6963224, "matte"), { p: [x, y, fz + 96e-4], r: [0, 0, 0.7] });
      charred.add(ellipsoid(75e-4, 62e-4, 6e-4, 8, 3), M(2759696, "matte"), { p: [x + 1e-3, y - 15e-4, fz + 1e-4] });
      fxMesh(charred, `capSmoke${i}`, [[sweep([[x, y, fz + 0.01], [x - 2e-3, y + 4e-3, fz + 0.018], [x + 1e-3, y + 0.01, fz + 0.026], [x - 3e-3, y + 0.016, fz + 0.034]], (t2) => 18e-4 + 4e-3 * t2, { seg: 6, radial: 6, caps: true })]], faded(3815221, 0.7), (_x, _y, z) => 1 - smooth(fz + 0.01, fz + 0.04, z));
    }
  });
  good.p.g.visible = !o.fried;
  charred.p.g.visible = o.fried;
  b.add(cbox(0.02, 0.012, 4e-3), "plastic.white", { p: [-w * 0.05, h * 0.25, fz + 2e-3] });
  const tr = b.part("traces");
  tr.p.g.userData.on = o.trace;
  const line = (x0, y0, x1, y1) => {
    const len = Math.hypot(x1 - x0, y1 - y0);
    tr.add(box(len + 12e-4, 12e-4, 4e-4), o.fried ? M(6048294, "matte") : o.trace, {
      p: [(x0 + x1) / 2, (y0 + y1) / 2, fz + 1e-4],
      r: [0, 0, Math.atan2(y1 - y0, x1 - x0)]
    });
  };
  for (let i = 0; i < 5; i++) {
    const x = -tw + 0.012 + i * 0.012;
    line(x, 0.012, x, h * 0.3 + i * 4e-3);
    line(x, h * 0.3 + i * 4e-3, chip[0] + (i - 2) * 6e-3, h * 0.45);
  }
  for (let i = 0; i < 3; i++) {
    line(chip[0] + 0.018, h * 0.52 + i * 8e-3, w * 0.12 - 6e-3, h * 0.56 + i * 8e-3);
    line(w * 0.12 + i * 0.016, h * 0.62 - 0.012, w * 0.12 + i * 0.016, h * 0.4);
  }
  line(w * 0.2, h * 0.4, w * 0.2, 0.014);
  line(w * 0.2, 0.014, tw - 6e-3, 0.014);
  const vias = [];
  for (let i = 0; i < 4; i++) {
    const x0 = tw - 0.012 - i * 8e-3;
    const yA = 0.016 + i * 2e-3;
    const yB = h * 0.16 + i * 6e-3;
    const xC = w * 0.42 - i * 6e-3;
    line(x0, 0.012, x0, yA);
    line(x0, yA, x0 + (yB - yA), yB);
    line(x0 + (yB - yA), yB, xC, yB);
    line(xC, yB, xC, h * 0.86 - i * 0.012);
    line(xC, h * 0.86 - i * 0.012, w * 0.22, h * 0.86 - i * 0.012);
    vias.push([xC, h * 0.86 - i * 0.012], [x0 + (yB - yA), yB]);
  }
  for (const [vx, vy] of vias) tr.add(faceZ(cyl(14e-4, 5e-4, 6)), "metal.gold", { p: [vx, vy, fz - 1e-4] });
  const bz = -fz;
  if (o.back !== false) {
    const back = b.at({ p: [0, 0, bz], r: [PI, 0, 0] });
    const dot = (x, y) => back.add(new OctahedronGeometry(13e-4, 0), "metal.steel", { p: [x, -y, 0], s: [1, 1, 0.45] });
    for (let i = 0; i < 6; i++) {
      const d = -0.0125 + i * 5e-3;
      for (const s of [-1, 1]) {
        dot(chip[0] + d, chip[1] + s * 0.0185);
      }
    }
    for (let i = 0; i < 3; i++) for (const s of [-1, 1]) dot(w * 0.12 + i * 0.016, h * 0.62 + s * 8e-3);
    for (const [x, y] of caps) for (const s of [-1, 1]) dot(x + s * 2e-3, y);
    for (const s of [-1, 1]) dot(-w * 0.05 + s * 7e-3, h * 0.25);
    const copper = M(12159550, "satin");
    const bline = (x0, y0, x1, y1) => {
      const len = Math.hypot(x1 - x0, y1 - y0);
      back.add(box(len + 14e-4, 14e-4, 4e-4), copper, { p: [(x0 + x1) / 2, -(y0 + y1) / 2, 1e-4], r: [0, 0, -Math.atan2(y1 - y0, x1 - x0)] });
    };
    bline(chip[0] + 0.0185, chip[1] - 0.0135, w * 0.32 - 2e-3, h * 0.3);
    bline(w * 0.32 + 2e-3, h * 0.3, w * 0.38 - 2e-3, h * 0.3);
    bline(-w * 0.4 + 2e-3, h * 0.25, -w * 0.05 - 7e-3, h * 0.25);
    bline(w * 0.05 - 2e-3, h * 0.25, w * 0.05 - 2e-3, 0.014);
    bline(chip[0] - 0.0185, chip[1] + 0.0135, -w * 0.44, h * 0.85);
    bline(-w * 0.44, h * 0.85, -w * 0.44, h * 0.3);
    bline(w * 0.12 + 0.032, h * 0.62 + 8e-3, w * 0.42, h * 0.85);
    for (let i = 0; i < 4; i++) bline(-tw + 0.01 + i * 0.016, 0.012, -tw + 0.01 + i * 0.016, h * 0.18);
    back.add(cbox(0.022, 0.012, 22e-4, 6e-4), "plastic.dark", { p: [w * 0.22, -h * 0.5, 1e-3] });
    for (let i = 0; i < 6; i++) back.add(box(35e-4, 18e-4, 12e-4), i % 2 ? "plastic.dark" : M(8018490, "satin"), { p: [-w * 0.3 + i * 6e-3, -h * 0.72, 5e-4] });
    back.add(cbox(0.011, 4e-3, 28e-4, 12e-4), "metal.steel", { p: [-w * 0.05, -h * 0.82, 13e-4] });
  }
  const sc = b.part("scorch");
  sc.p.g.visible = o.fried;
  const cx = -w * 0.1;
  const cyB = h * 0.52;
  const ax = w * 0.37;
  const ay = h * 0.36;
  const rings = 5;
  const segs = 16;
  const pos = [];
  const col = [];
  const ringCol = [723207, 1182986, 1905677, 4861460, 2832932, 2054710];
  const ringR = [0, 0.35, 0.62, 0.8, 0.92, 1.04];
  const pt = (ri, si) => {
    const a = si / segs * TAU;
    const wob = 1 + 0.16 * (noise3(Math.cos(a) * 2.2, Math.sin(a) * 2.2, ri * 0.15, 31) - 0.5) * 2;
    const rr = ringR[ri] * (ri ? wob : 1);
    return [cx + Math.cos(a) * ax * rr, cyB + Math.sin(a) * ay * rr, fz + 6e-4, ringCol[ri]];
  };
  const push = (q) => {
    pos.push(q[0], q[1], q[2]);
    const cc = new Color(q[3]);
    col.push(cc.r, cc.g, cc.b);
  };
  for (let ri = 0; ri < rings; ri++) {
    for (let si = 0; si < segs; si++) {
      const a0 = pt(ri, si);
      const a1 = pt(ri, si + 1);
      const b0 = pt(ri + 1, si);
      const b1 = pt(ri + 1, si + 1);
      if (ri === 0) {
        push(a0);
        push(b0);
        push(b1);
      } else {
        push(a0);
        push(b0);
        push(b1);
        push(a0);
        push(b1);
        push(a1);
      }
    }
  }
  const sg = new BufferGeometry();
  sg.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  sg.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  sg.computeVertexNormals();
  sc.add(sg, "vc.matte");
  sc.add(ellipsoid(0.012, 9e-3, 8e-4, 8, 4), SCORCH(), { p: [chip[0], chip[1], fz + 58e-4] });
  sc.add(cbox(0.02, 18e-4, 12e-4), "glow.hot", { p: [chip[0], chip[1], fz + 62e-4], r: [0, 0, 0.6] });
  sc.add(cbox(0.012, 14e-4, 12e-4), "glow.hot", { p: [chip[0] + 4e-3, chip[1] + 2e-3, fz + 62e-4], r: [0, 0, -0.8] });
  b.add(cbox(w + 4e-3, 8e-3, 9e-3, 2e-3), "metal.brushed", { p: [0, h + 3e-3, 0] });
  const tab = rrectShape(0.032, 0.014, 6e-3, 0, h + 0.0125);
  tab.holes.push(rrectShape(0.018, 5e-3, 25e-4, 0, h + 0.0145));
  b.add(ext(tab, 3e-3, 8e-4, 1, 3, 40), o.tab);
  b.add(cbox(0.036, 5e-3, 0.0105, 18e-4), "plastic.dark", { p: [0, h + 6e-3, 0] });
  return h + 0.0195;
}
function fryBoard(obj, fried) {
  const tr = obj.getObjectByName("traces");
  if (tr) setPartMat(obj, "traces", fried ? M(6048294, "matte") : tr.userData.on ?? "glow.interact");
  show(obj, "scorch", fried);
  show(obj, "capsGood", !fried);
  show(obj, "capsCharred", fried);
}
const stationPanel = {
  desc: "Space-station service wall panel, 0.6 x 0.8 m, wall-mounted (back on z = 0, dark mounting flange): hinged cover (part `cover`, pivot on its left edge, ribbed inner face) with 4 screws (screw0..3), board bay with a card slot (boardSlot, +Z points into the socket) and a circuit board (part `board`), red/green statusLamp, label; intact, broken (sparks, scorch), open, or fixed (closed, green lamp, OK tag)",
  category: "space",
  tags: ["space", "station", "repair", "panel", "service", "maintenance", "board", "sci-fi", "wall"],
  variants: ["intact", "broken", "open", "fixed"],
  slots: { frame: "paint.white", cover: "plastic.grey", cavity: "plastic.dark", trim: "metal.dark", glow: "glow.interact" },
  anchors: ["cover", "hinge", "screw0", "screw1", "screw2", "screw3", "boardSlot", "board", "statusLamp", "label", "face"],
  heroScale: 1,
  states: {
    cover: {
      desc: "cover swing 0 (closed) .. 1 (open); the open variant starts open",
      default: 0,
      range: [0, 1],
      apply: (obj, v, api) => {
        let o = Number(v);
        if (first(obj, "cover") && o === 0 && api.variant === "open") o = 1;
        const p = obj.getObjectByName("cover");
        if (p) p.rotation.y = -1.85 * o;
      }
    },
    status: {
      desc: "status lamp: auto (green for intact / fixed, red for broken / open), red or green",
      default: "auto",
      values: ["auto", "red", "green"],
      apply: (obj, v, api) => {
        const s = v === "auto" ? api.variant === "intact" || api.variant === "fixed" ? "green" : "red" : v;
        setPartMat(obj, "statusLamp", s === "green" ? "glow.ok" : "glow.bad");
      }
    },
    sparks: {
      desc: "sparks spraying from the cover gap (broken variant starts sparking)",
      default: false,
      apply: (obj, v, api) => {
        let on = !!v;
        if (first(obj, "sparks") && !on && api.variant === "broken") on = true;
        show(obj, "sparks", on);
      }
    },
    board: { desc: "circuit board seated in the slot", default: true, apply: (obj, v) => show(obj, "board", !!v) },
    fried: {
      desc: "seated board scorched (broken variant starts fried)",
      default: false,
      apply: (obj, v, api) => {
        let on = !!v;
        if (first(obj, "fried") && !on && api.variant === "broken") on = true;
        fryBoard(obj, on);
      }
    }
  },
  gallery: { broken: { variant: "broken" }, open: { variant: "open" }, fixed: { variant: "fixed" }, openGreen: { variant: "open", state: { status: "green" } } },
  build(c) {
    const b = c.b;
    const W = 0.6;
    const H = 0.8;
    const D = 0.045;
    const ow = 0.48;
    const oh = 0.6;
    const cy = 0.38;
    const broken = c.variant === "broken";
    const frame = c.m("frame");
    const trim = c.m("trim");
    const flange = slotOr(c, "trim", GUN);
    const FD = 0.012;
    b.add(rbox(W, H, FD, 6e-3), flange, { p: [0, H / 2, FD / 2] });
    const fw = W - 0.018;
    const fh = H - 0.018;
    const sh = rrectShape(fw, fh, 0.03, 0, H / 2);
    sh.holes.push(rrectShape(ow, oh, 0.012, 0, cy));
    b.add(ext(sh, D - FD - 8e-3, 4e-3, 1, 4, 40), frame, { p: [0, 0, FD + (D - FD) / 2] });
    b.add(rbox(fw + 2e-3, fh + 2e-3, 4e-3, 3e-3), flange, { p: [0, H / 2, FD + 0.012] });
    b.add(rbox(ow + 0.01, oh + 0.01, 6e-3, 2e-3), c.m("cavity"), { p: [0, cy, 6e-3] });
    for (const [x, y] of [[-1, 0.045], [1, 0.045], [-1, H - 0.045], [1, H - 0.045]]) screw(b, [x * (W / 2 - 0.035), y, D], 8e-3, trim);
    labelPlate(b.at({ p: [-0.08, 0.74, D + 6e-3] }), { w: 0.26, h: 0.055, text: "SERVICE 04", bg: "#f2f2ee", fg: "#1a1d24", plate: trim });
    lamp(b.at({ p: [0.2, 0.74, D] }), { r: 0.018, look: "glow.ok", rim: trim, name: "statusLamp" });
    for (let i = 0; i < 5; i++) b.add(cbox(0.05, 6e-3, 4e-3), trim, { p: [-0.12 + i * 0.06, 0.045, D + 2e-3] });
    for (const s of [-1, 1]) b.add(cbox(0.012, 0.15, 0.016), trim, { p: [s * 0.092, cy - 0.06, 0.017] });
    b.add(rbox(0.14, 0.022, 0.018, 4e-3), "plastic.dark", { p: [0, cy - 0.15, 0.018] });
    b.add(box(0.12, 6e-3, 0.019), "metal.gold", { p: [0, cy - 0.139, 0.018] });
    b.mark("boardSlot", [0, cy - 0.139, 0.016], aim([0, -1, 0], [0, 0, 1]));
    const bd = b.part("board", { p: [0, cy - 0.139, 0.016] });
    pcb(bd, { w: 0.16, h: 0.11, fried: broken, trace: c.m("glow"), tab: "plastic.accent", back: false });
    for (let i = 0; i < 4; i++) breaker(b.at({ p: [-0.15 + i * 0.07, cy + 0.21, 9e-3] }), `breaker${i}`, 0.016, "metal.chrome", "plastic.white");
    const cols = ["plastic.primary", "plastic.secondary", "plastic.accent"];
    for (let i = 0; i < 3; i++) {
      const x = -0.2 + i * 0.012;
      b.add(sweep([[x, cy + 0.27, 0.012], [x + 4e-3, cy + 0.05, 0.014], [x - 4e-3, cy - 0.15, 0.013], [x + 0.06, cy - 0.27, 0.012]], 45e-4, { seg: 10, radial: 6 }), cols[i]);
    }
    b.add(cbox(0.05, 0.16, 0.012), "plastic.white", { p: [0.19, cy - 0.12, 0.014] });
    for (let i = 0; i < 4; i++) b.add(cbox(0.03, 6e-3, 4e-3), "metal.steel", { p: [0.19, cy - 0.18 + i * 0.04, 0.021] });
    const cz = D - 6e-3;
    b.mark("hinge", [-ow / 2, cy, cz]);
    for (const s of [-1, 1]) b.add(cyl(7e-3, 0.06, 8), trim, { p: [-ow / 2 - 2e-3, cy + s * 0.2 - 0.03, cz + 2e-3] });
    const cv = b.part("cover", { p: [-ow / 2, cy, cz] });
    const cw = ow - 8e-3;
    const ch = oh - 8e-3;
    const cx0 = cw / 2 + 4e-3;
    cv.add(rbox(cw, ch, 0.014, 5e-3), c.m("cover"), { p: [cx0, 0, 0] });
    cv.add(rbox(cw * 0.72, ch * 0.5, 6e-3, 4e-3), c.m("cover"), { p: [cw / 2, -0.04, 8e-3] });
    for (let i = 0; i < 5; i++) cv.add(cbox(cw * 0.5, 8e-3, 3e-3), "ink", { p: [cw / 2, -0.12 + i * 0.03, 0.0115] });
    hazard(cv, cw * 0.78, 0.034, [cw / 2, ch / 2 - 0.05, 72e-4]);
    const inner = cv.at({ p: [cx0, 0, -7e-3], r: [0, PI, 0] });
    const innerLook = slotOr(c, "cover", () => M(8225419, "satin"));
    for (const s of [-1, 1]) {
      inner.add(cbox(cw - 0.02, 0.016, 6e-3), innerLook, { p: [0, s * (ch / 2 - 0.018), 3e-3] });
      inner.add(cbox(0.016, ch - 0.02, 6e-3), innerLook, { p: [s * (cw / 2 - 0.018), 0, 3e-3] });
    }
    inner.add(rbox(cw * 0.62, ch * 0.5, 2e-3, 2e-3), M(6054249, "satin"), { p: [0, -0.02, 1e-3] });
    for (const yy of [-0.17, 0.17]) inner.add(cbox(cw - 0.06, 0.012, 5e-3), innerLook, { p: [0, yy, 25e-4] });
    inner.add(rbox(0.12, 0.08, 1e-3, 5e-4), "paper.white", { p: [0.02, 0.06, 25e-4] });
    for (let i = 0; i < 4; i++) inner.add(box(0.08 - i * 0.012, 4e-3, 1e-3), "ink", { p: [0.01 - i * 6e-3, 0.08 - i * 0.012, 32e-4] });
    inner.add(rbox(0.016, 0.06, 4e-3, 2e-3), "rubber.black", { p: [cw / 2 - 0.03, 0, 2e-3] });
    let n = 0;
    for (const [sx, sy] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
      const p = [cx0 + sx * (cw / 2 - 0.022), sy * (ch / 2 - 0.022), 7e-3];
      screw(cv, p, 75e-4);
      cv.mark(`screw${n++}`, [p[0], p[1], p[2] + 5e-3]);
    }
    cv.add(rbox(0.016, 0.1, 0.012, 5e-3), trim, { p: [cw - 0.02, 0, 0.013] });
    for (const s of [-1, 1]) cv.add(rbox(0.014, 0.012, 0.01, 3e-3), trim, { p: [cw - 0.02, s * 0.045, 8e-3] });
    if (c.variant === "fixed") {
      cv.add(rbox(0.07, 0.04, 15e-4, 4e-3), M(3120719, "satin"), { p: [cw * 0.3, -ch / 2 + 0.05, 78e-4] });
      cv.add(rod([cw * 0.3 - 0.018, -ch / 2 + 0.05, 88e-4], [cw * 0.3 - 6e-3, -ch / 2 + 0.04, 88e-4], 25e-4, 25e-4, 6), "paint.white");
      cv.add(rod([cw * 0.3 - 6e-3, -ch / 2 + 0.04, 88e-4], [cw * 0.3 + 0.02, -ch / 2 + 0.064, 88e-4], 25e-4, 25e-4, 6), "paint.white");
    }
    b.mark("face", [0, cy, D]);
    if (broken) {
      const sp0 = [ow / 2 + 0.02, cy + 0.12, D + 12e-4];
      b.add(ellipsoid(0.06, 0.05, 15e-4, 14, 4), SCORCH(), { p: sp0 });
      b.add(ellipsoid(0.075, 0.064, 12e-4, 14, 4), M(3879208, "matte"), { p: [sp0[0], sp0[1], sp0[2] - 8e-4] });
      cv.add(ellipsoid(0.035, 0.06, 15e-4, 10, 4), M(2761243, "matte"), { p: [cw - 0.03, 0.12, 72e-4] });
    }
    const sp = b.part("sparks", { p: [ow / 2 + 2e-3, cy + 0.12, D + 4e-3] });
    const rnd = c.rnd;
    const hot = addGlow(16756816, 1.4);
    const white = addGlow(16773824, 1.6);
    for (let i = 0; i < 8; i++) {
      const a = -0.7 + i / 7 * 1.9 + (rnd() - 0.5) * 0.2;
      const e = 0.15 + rnd() * 0.7;
      const l = 0.04 + rnd() * 0.04;
      const d0 = [Math.cos(a) * 0.012, Math.sin(a) * 0.012, 4e-3];
      const d = [Math.cos(a) * Math.cos(e) * l, Math.sin(a) * Math.cos(e) * l + 0.01, Math.sin(e) * l * 0.7 + 0.01];
      sp.add(rod(d0, d, 12e-4, 22e-4, 4), i % 3 ? hot : white);
      sp.add(rod(d0, d, 35e-4, 45e-4, 5), addGlow(16742954, 0.5));
      sp.add(new OctahedronGeometry(45e-4, 0), white, { p: d });
    }
    sp.add(sphere(0.012, 8, 6), white);
    sp.add(sphere(0.026, 10, 6), addGlow(16751168, 0.45));
  }
};
const circuitBoard = {
  desc: "Plug-in station circuit board, 16 x 14 cm: green PCB with chips, glowing traces, solder dots and copper traces on the back, gold edge connector at the bottom (slotEdge, +Z points into the slot), routed bus traces with vias, solder-side parts, and a slim ejector tab in the top bracket (grip); fried capacitors are split and smoking; good or fried (large burn patch, charred capacitors, dead traces)",
  category: "space",
  tags: ["circuit", "board", "pcb", "card", "electronics", "repair", "station", "swap"],
  variants: ["good", "fried"],
  slots: { traces: "glow.interact", tab: "plastic.accent" },
  anchors: ["grip", "slotEdge"],
  tool: { shape: "compact", forward: [0, -1, 0] },
  heroScale: 1.5,
  states: {
    fried: {
      desc: "scorched board with dead traces (fried variant starts fried)",
      default: false,
      apply: (obj, v, api) => {
        let on = !!v;
        if (first(obj, "fried") && !on && api.variant === "fried") on = true;
        fryBoard(obj, on);
      }
    }
  },
  gallery: { fried: { variant: "fried" } },
  build(c) {
    const top = pcb(c.b, { w: 0.16, h: 0.11, fried: c.variant === "fried", trace: c.m("traces"), tab: c.m("tab") });
    c.b.mark("grip", [0, top - 0.01, 0], gripRot([0, -1, 0], [0, 0, 1]));
    c.b.mark("slotEdge", [0, 0, 0], aim([0, -1, 0], [0, 0, 1]));
  }
};
const handrail = {
  desc: "Station handrail (0.6 m) or short handhold (0.24 m), wall-mounted (back on z = 0): hazard-striped rail on two filleted standoff feet with rounded gunmetal plates (4 screws each) and a ribbed rubber grip sleeve; hold at grip / grip2",
  category: "space",
  tags: ["handrail", "handhold", "rail", "grab", "zero-g", "station", "space", "eva"],
  variants: ["rail", "handhold"],
  slots: { rail: "paint.accent", feet: "metal.brushed", plate: "metal.dark", band: "rubber.grip" },
  anchors: ["grip", "grip2"],
  heroScale: 1,
  gallery: { handhold: { variant: "handhold" } },
  build(c) {
    const b = c.b;
    const L = c.variant === "handhold" ? 0.24 : 0.6;
    const yc = 0.045;
    const s = 0.06;
    const rr = 0.0155;
    const Rb = 0.026;
    const arc = (sx) => Array.from({ length: 7 }, (_, i) => {
      const t = (i + 1) / 8 * (PI / 2);
      return [sx * (L / 2 - Rb + Rb * Math.cos(t)), yc, s - Rb + Rb * Math.sin(t)];
    });
    const pts = [
      [-L / 2, yc, 0.012],
      [-L / 2, yc, s - Rb],
      ...arc(-1),
      [-L / 2 + Rb, yc, s],
      [L / 2 - Rb, yc, s],
      ...arc(1).reverse(),
      [L / 2, yc, s - Rb],
      [L / 2, yc, 0.012]
    ];
    b.add(sweep(pts, () => [rr, rr * 0.82], { seg: L > 0.3 ? 64 : 30, radial: 14, caps: false, curve: "centripetal" }), c.m("rail"));
    const plate = slotOr(c, "plate", GUN);
    for (const x of [-L / 2, L / 2]) {
      b.add(rbox(0.06, 0.094, 9e-3, 4e-3), plate, { p: [x, yc, 45e-4] });
      b.add(cbox(0.05, 0.084, 3e-3, 14e-4), GUN_L(), { p: [x, yc, 92e-4] });
      b.add(faceZ(lathe([[0.022, -1e-3], [0.022, 15e-4], [0.019, 45e-4], [0.0172, 95e-4], [0.0162, 0.015], [0, 0.015]], 16, 40)), c.m("feet"), { p: [x, yc, 0.0105] });
      for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const bp = [x + dx * 0.0165, yc + dy * 0.033, 0.0103];
        b.add(faceZ(cyl(72e-4, 8e-4, 8)), "ink", { p: [bp[0], bp[1], bp[2] - 4e-4] });
        screw(b, bp, 58e-4, "metal.steel");
      }
    }
    const sl = Math.min(0.12, L - 0.1);
    const R1 = rr + 22e-4;
    const prof = [[rr * 0.8, -sl / 2], [R1 + 22e-4, -sl / 2], [R1 + 3e-3, -sl / 2 + 3e-3], [R1 + 22e-4, -sl / 2 + 6e-3]];
    const nR = 4;
    for (let i = 0; i < nR; i++) {
      const y0 = -sl / 2 + 8e-3 + i * (sl - 0.016) / nR;
      const y1 = y0 + (sl - 0.016) / nR;
      prof.push([R1 - 8e-4, y0 + 1e-3], [R1 + 6e-4, y0 + (y1 - y0) * 0.35], [R1 + 6e-4, y0 + (y1 - y0) * 0.65], [R1 - 8e-4, y1 - 1e-3]);
    }
    prof.push([R1 + 22e-4, sl / 2 - 6e-3], [R1 + 3e-3, sl / 2 - 3e-3], [R1 + 22e-4, sl / 2], [rr * 0.8, sl / 2]);
    const sleeve = deform(lathe(prof, 14, 35), (q) => {
      const rad = Math.hypot(q.x, q.z);
      if (rad < R1 - 4e-4 || Math.abs(q.y) > sl / 2 - 7e-3) return;
      const a = Math.atan2(q.z, q.x);
      const k = 1 + 0.025 * Math.sin(a * 7 + q.y * 700) * Math.sin(a * 7 - q.y * 700);
      q.x *= k;
      q.z *= k;
    });
    b.add(sleeve.rotateZ(PI / 2), c.m("band"), { p: [0, yc, s] });
    b.mark("grip", [Math.min(L * 0.25, sl / 2 + 0.02), yc, s], gripRot([1, 0, 0], [0, 0, 1]));
    b.mark("grip2", [-Math.min(L * 0.25, sl / 2 + 0.02), yc, s], gripRot([1, 0, 0], [0, 0, 1]));
  }
};
const airLeakVent = {
  desc: "Air-leak vent / duct junction, 0.36 m gunmetal wall plate (back on z = 0) with a light bezel, a short round grilled duct collar, a cracked seam puffing air (leak anchor, part `leakPuff`), a tape patch (part `patch`), a valve knob and a large red/green statusLamp; state sealed",
  category: "space",
  tags: ["vent", "leak", "air", "duct", "station", "repair", "seal", "hiss"],
  slots: { plate: "metal.dark", duct: "paint.white", grille: "metal.dark", patch: "paint.accent" },
  anchors: ["leak", "patch", "statusLamp", "valve", "face"],
  budget: "medium",
  heroScale: 1.2,
  states: {
    sealed: {
      desc: "leak patched: puffs hidden, tape shown, lamp green",
      default: false,
      apply: (obj, v) => {
        show(obj, "leakPuff", !v);
        show(obj, "patch", !!v);
        setPartMat(obj, "statusLamp", v ? "glow.ok" : "glow.bad");
      }
    }
  },
  gallery: { sealed: { state: { sealed: true } } },
  build(c) {
    const b = c.b;
    const cy = 0.18;
    const R = 0.1;
    const plate = slotOr(c, "plate", GUN);
    const grille = slotOr(c, "grille", GUN);
    b.add(rbox(0.36, 0.36, 0.016, 8e-3), plate, { p: [0, cy, 8e-3] });
    const bz = rrectShape(0.348, 0.348, 0.02, 0, cy);
    bz.holes.push(rrectShape(0.3, 0.3, 0.014, 0, cy));
    b.add(ext(bz, 4e-3, 15e-4, 1, 4, 40), GUN_L(), { p: [0, 0, 0.0175] });
    for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) screw(b, [x * 0.162, cy + y * 0.162, 0.0195], 55e-4);
    hazard(b, 0.2, 0.026, [-0.03, 0.033, 0.0175]);
    const dz = 0.016;
    b.add(lathe([[R + 0.024, -1e-3], [R + 0.024, 2e-3], [R + 0.016, 6e-3], [R + 7e-3, 8e-3], [R + 6e-3, 0.022], [R + 3e-3, 0.026], [R - 3e-3, 0.026], [R - 5e-3, 0.022], [R - 5e-3, 4e-3]], 40, 40).rotateX(PI / 2), c.m("duct"), { p: [0, cy, dz] });
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * TAU + PI / 8;
      screw(b, [Math.cos(a) * (R + 0.017), cy + Math.sin(a) * (R + 0.017), dz + 45e-4], 32e-4, "metal.steel");
    }
    b.add(faceZ(cyl(R - 4e-3, 3e-3, 32)), "plastic.dark", { p: [0, cy, dz + 2e-3] });
    const vane = polyShape([[6e-3, -65e-4], [35e-4, -65e-4], [-4e-3, 3e-3], [-6e-3, 65e-4], [-35e-4, 65e-4], [-15e-4, 45e-4], [6e-3, -35e-4]]);
    const yT = -0.026;
    for (let i = -3; i <= 3; i++) {
      const y = i * 0.026;
      const w = 2 * Math.sqrt((R - 6e-3) ** 2 - y * y);
      if (i === -1) {
        const wl = w * 0.42;
        b.add(ext(vane, wl, 6e-4, 1, 1, 40).rotateY(PI / 2), grille, { p: [-w / 2 + wl / 2, cy + y, dz + 0.013] });
        const wr = w * 0.4;
        b.add(ext(vane, wr, 6e-4, 1, 1, 40).rotateY(PI / 2), grille, { p: [w / 2 - wr / 2 + 4e-3, cy + y + 5e-3, dz + 0.018], r: [-0.45, 0.22, -0.1] });
        continue;
      }
      b.add(ext(vane, w, 6e-4, 1, 1, 40).rotateY(PI / 2), grille, { p: [0, cy + y, dz + 0.013] });
    }
    for (const x of [-0.045, 0.045]) b.add(rbox(8e-3, 2 * Math.sqrt((R - 6e-3) ** 2 - x * x), 0.012, 2e-3), grille, { p: [x, cy, dz + 0.012] });
    b.add(ext(polyShape([[-0.03, -6e-3], [0.012, -0.01], [0.04, -4e-3], [0.034, 8e-3], [4e-3, 0.011], [-0.026, 6e-3]]), 2e-3, 0, 1, 1, 0), "ink", { p: [0.028, cy + yT, dz + 45e-4] });
    const lp = [0.03, cy + yT + 4e-3, dz + 0.02];
    b.mark("leak", lp, aim([0.15, 0.55, 1]));
    const lk = b.part("leakPuff", { p: lp });
    const path = [[0, 0, 0], [4e-3, 0.012, 0.03], [6e-3, 0.05, 0.065], [-4e-3, 0.11, 0.085], [-0.02, 0.18, 0.09], [-0.035, 0.25, 0.085]];
    const wob = (g, amp, seed) => deform(g, (q) => {
      const k = amp * (noise3(q.x * 40, q.y * 40, q.z * 40, seed) - 0.5) * Math.min(1, q.y * 12);
      q.x += k;
      q.z += k * 0.6;
    });
    const plume = (name, r0, r1, upto, op, seed) => fxMesh(lk, name, [[wob(sweep(path.slice(0, upto), (t) => r0 + (r1 - r0) * t ** 0.8, { seg: 18, radial: 12, caps: ["round", "round"] }), r1 * 0.5, seed)]], faded(15922940, op));
    plume("leakJet", 3e-3, 0.012, 3, 0.75, c.seed);
    plume("leakPlume", 5e-3, 0.03, 5, 0.42, c.seed + 1);
    plume("leakHaze", 8e-3, 0.05, 6, 0.2, c.seed + 2);
    fxMesh(lk, "leakWisps", [0, 1, 2].map((i) => {
      const p0 = path[Math.min(path.length - 1, Math.floor((0.55 + i * 0.18) * (path.length - 1)))];
      return [blob(0.022 + i * 8e-3, { seed: c.seed + 7 + i, amp: 0.25, detail: 2, smoothDeg: 80 }), { p: [p0[0] + (i - 1) * 0.02, p0[1] + 0.01, p0[2] - 0.01] }];
    }), faded(16054527, 0.16));
    const pt = b.part("patch", { p: [0, cy, dz] });
    pt.add(rbox(0.11, 0.06, 3e-3, 12e-4), c.m("patch"), { p: [0.03, yT, 0.027], r: [0, 0, 0.05] });
    for (const a of [0.5, -0.5]) pt.add(rbox(0.13, 0.022, 3e-3, 1e-3), M(12172480, "satin"), { p: [0.03, yT, 0.0294], r: [0, 0, a] });
    pt.add(lathe([[R + 62e-4, 0.011], [R + 95e-4, 0.012], [R + 95e-4, 0.02], [R + 62e-4, 0.021]], 40, 50).rotateX(PI / 2), "metal.steel");
    pt.add(rbox(0.026, 0.014, 0.012, 3e-3), "metal.steel", { p: [R + 0.012, 0, 0.016] });
    pt.add(rod([R + 0.012, -0.012, 0.016], [R + 0.012, 0.012, 0.016], 25e-4, 25e-4, 8), "metal.brushed");
    pt.add(rbox(0.05, 0.016, 15e-4, 1e-3), M(3120719, "satin"), { p: [0.075, -0.132, 7e-4] });
    lamp(b.at({ p: [-0.125, cy + 0.125, 0.016] }), { r: 0.024, look: "glow.bad", rim: "metal.brushed", name: "statusLamp" });
    knob(b.at({ p: [0.125, 0.07, 0.016] }), { r: 0.018, look: "paint.primary", skirt: "metal.brushed", name: "valve" });
    b.mark("face", [0, cy, dz + 0.026]);
  }
};
const airlockHatch = {
  desc: "Airlock hatch, 1.4 x 1.5 m wall frame (front face at z = 0.14, short ribbed tunnel behind to z = -0.27) with a round domed door on a side hinge (part `door`), handwheel (part `wheel`), porthole, hazard ring and statusLamp; recycling variant: 0.7 m trash chute with a top-hinged flap. `opening` marks the doorway plane (+Z out)",
  category: "space",
  tags: ["airlock", "hatch", "door", "recycling", "chute", "trash", "station", "space", "portal"],
  variants: ["airlock", "recycling"],
  slots: { frame: "paint.white", door: "plastic.grey", trim: "metal.dark", wheel: "metal.brushed", tunnel: "plastic.grey" },
  anchors: ["opening", "door", "wheel", "hinge", "statusLamp", "inside", "label"],
  heroScale: 1,
  states: {
    open: {
      desc: "door open 0..1 (wheel turns as it unlocks; lamp green when open)",
      default: 0,
      range: [0, 1],
      apply: (obj, v, api) => {
        const o = Number(v);
        const d = obj.getObjectByName("door");
        if (d) {
          if (api.variant === "recycling") d.rotation.x = -1.3 * o;
          else d.rotation.y = -1.9 * o;
        }
        const w = obj.getObjectByName("wheel");
        if (w) w.rotation.z = Math.min(1, o * 4) * PI;
        setPartMat(obj, "statusLamp", o > 0.05 ? "glow.ok" : "glow.bad");
      }
    }
  },
  gallery: { open: { state: { open: 0.75 } }, recycling: { variant: "recycling" }, chuteOpen: { variant: "recycling", state: { open: 1 } } },
  build(c) {
    const b = c.b;
    const rec = c.variant === "recycling";
    const s = rec ? 0.5 : 1;
    const W = 1.4 * s;
    const H = 1.5 * s;
    const D = 0.14 * s;
    const R = 0.52 * s;
    const cy = 0.75 * s;
    const trim = c.m("trim");
    const SG = rec ? 24 : 40;
    const sh = rrectShape(W - 0.016 * s, H - 0.016 * s, 0.12 * s, 0, H / 2);
    const hole = new Path();
    hole.absarc(0, cy, R, 0, TAU, true);
    sh.holes.push(hole);
    b.add(ext(sh, D - 0.016 * s, 8e-3 * s, 2, SG, 40), c.m("frame"), { p: [0, 0, D / 2] });
    const TD = (rec ? 0.2 : 0.26) * s;
    const shellLook = slotOr(c, "tunnel", GUN_L);
    b.add(lathe([[R + 0.03 * s, -6e-3 * s], [R + 0.03 * s, TD], [R + 0.02 * s, TD + 0.012 * s], [R * 0.6, TD + 0.014 * s], [0, TD + 0.016 * s]], SG, 40).rotateX(-PI / 2), shellLook, { p: [0, cy, 0] });
    b.add(lathe([[R + 0.026 * s, 4e-3], [R + 0.075 * s, 4e-3], [R + 0.075 * s, 0.022 * s], [R + 0.026 * s, 0.022 * s]], SG, 40).rotateX(-PI / 2), GUN(), { p: [0, cy, -TD + 0.024 * s] });
    for (const z of rec ? [0.08] : [0.07, 0.15]) b.add(lathe([[R + 0.026 * s, -0.014 * s], [R + 0.044 * s, -0.011 * s], [R + 0.047 * s, 0], [R + 0.044 * s, 0.011 * s], [R + 0.026 * s, 0.014 * s]], SG, 40).rotateX(-PI / 2), GUN(), { p: [0, cy, -z * s] });
    for (let i = 0; i < (rec ? 8 : 12); i++) {
      const a = i / (rec ? 8 : 12) * TAU;
      b.add(faceZ(cyl(0.012 * s, 0.014 * s, 6)).rotateX(PI), "metal.steel", { p: [Math.cos(a) * (R + 0.055 * s), cy + Math.sin(a) * (R + 0.055 * s), -TD + 4e-3 * s] });
    }
    for (const sx of [-1, 1]) {
      const px = sx * (R + 0.05 * s) * 0.7;
      const py = cy + (R + 0.05 * s) * 0.7;
      b.add(rod([px, py, -0.01 * s], [px, py, -TD + 0.03 * s], 0.018 * s, 0.018 * s, 8), trim);
      for (const z of [0.03, TD / s - 0.06]) b.add(cbox(0.05 * s, 0.03 * s, 0.03 * s, 6e-3 * s), GUN(), { p: [px, py - 8e-3 * s, -z * s], r: [0, 0, sx * -0.78] });
    }
    const tin = lathe([[R, TD], [R, -6e-3 * s]], SG, 0).rotateX(-PI / 2);
    gradient(tin, "z", -TD, 0, (t) => [0.55 + 0.45 * t, 0.55 + 0.45 * t, 0.58 + 0.42 * t]);
    const tunnelLook = slotOr(c, "tunnel", () => M(11120568, "satin"));
    b.add(tin, tunnelLook, { p: [0, cy, 1e-3] });
    for (const z of rec ? [0.06] : [0.06, 0.13, 0.2]) b.add(torus(R - 8e-3 * s, 0.01 * s, 6, SG), GUN_L(), { p: [0, cy, -z * s] });
    b.add(faceZ(cyl(R + 2e-3, 0.012 * s, SG)), M(8160141, "satin"), { p: [0, cy, -TD - 4e-3 * s] });
    if (!rec) {
      const ih = b.at({ p: [0, cy, -TD + 8e-3 * s] });
      ih.add(lathe([[0, 0], [R * 0.66, 0], [R * 0.68, 0.012 * s], [R * 0.6, 0.03 * s], [R * 0.3, 0.042 * s], [0, 0.045 * s]], 32, 40).rotateX(PI / 2), M(9278622, "satin"));
      ih.add(torus(R * 0.62, 0.014 * s, 6, 32), GUN(), { p: [0, 0, 4e-3 * s] });
      ih.add(torus(0.1 * s, 0.012 * s, 6, 20), trim, { p: [0, 0, 0.06 * s] });
      for (let i = 0; i < 3; i++) {
        const a = PI / 2 + i * TAU / 3;
        ih.add(rod([0, 0, 0.04 * s], [Math.cos(a) * 0.1 * s, Math.sin(a) * 0.1 * s, 0.06 * s], 8e-3 * s, 8e-3 * s, 6), trim);
      }
      ih.add(faceZ(cyl(0.05 * s, 0.012 * s, 14)), "glow.interact", { p: [0, R * 0.42, 0.022 * s] });
    } else {
      const rl = Math.hypot(TD, R * 0.55);
      const ra = Math.atan2(R * 0.55, TD);
      b.add(rbox(R * 1.5, 0.012 * s, rl, 4e-3), M(8160141, "satin"), { p: [0, cy - R * 0.55 + R * 0.55 / 2 - 4e-3, -TD / 2], r: [-ra, 0, 0] });
      for (const sx of [-1, 1]) b.add(cbox(0.04 * s, 4e-3, rl * 0.9), M(4173402, "satin"), { p: [sx * R * 0.45, cy - R * 0.55 + R * 0.55 / 2 + 3e-3, -TD / 2], r: [-ra, 0, 0] });
      b.add(rbox(R * 1.4, R * 0.5, 6e-3, 4e-3), "ink", { p: [0, cy - R * 0.62, -TD + 3e-3] });
    }
    b.mark("inside", [0, cy - R * 0.9, -0.13 * s]);
    const nSeg = 28;
    const rr = R + 0.065 * s;
    for (let i = 0; i < nSeg; i++) {
      const a = i / nSeg * TAU;
      b.add(box(TAU * rr / nSeg * 0.99, 0.07 * s, 6e-3 * s), i % 2 ? "ink" : rec ? M(4173402, "satin") : HAZ(), {
        p: [Math.cos(a) * rr, cy + Math.sin(a) * rr, D + 3e-3 * s],
        r: [0, 0, a + PI / 2]
      });
    }
    for (let i = 0; i < 6; i++) {
      const a = PI / 6 + i * PI / 3;
      b.add(cbox(0.07 * s, 0.035 * s, 0.03 * s, 8e-3 * s), trim, { p: [Math.cos(a) * (R + 0.13 * s), cy + Math.sin(a) * (R + 0.13 * s), D + 0.01 * s], r: [0, 0, a] });
    }
    for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) screw(b, [x * (W / 2 - 0.07 * s), cy + y * (H / 2 - 0.07 * s), D + 4e-3 * s], 0.014 * s, trim);
    lamp(b.at({ p: [W / 2 - 0.15 * s, H - 0.1 * s, D] }), { r: 0.025 * s, look: "glow.bad", rim: trim, name: "statusLamp" });
    labelPlate(b.at({ p: [-W / 2 + 0.28 * s, H - 0.1 * s, D + 8e-3 * s] }), {
      w: 0.36 * s,
      h: 0.08 * s,
      text: rec ? "RECYCLE" : "AIRLOCK 2",
      bg: rec ? "#1f5a32" : "#f2f2ee",
      fg: rec ? "#e9ffe9" : "#1a1d24",
      plate: trim
    });
    const dz = D + 0.035 * s;
    const dr = R + 0.045 * s;
    const ho = 0.06 * s;
    const hingeP = rec ? [0, cy + dr + ho, dz] : [-dr - ho, cy, dz];
    const off = rec ? [0, -dr - ho, 0] : [dr + ho, 0, 0];
    b.mark("hinge", hingeP);
    const hf = b.at({ p: hingeP, r: rec ? [0, 0, -PI / 2] : [0, 0, 0] });
    const kn = 0.13 * s;
    for (const sy of [-1, 1]) {
      hf.add(cyl(0.032 * s, kn, 16), trim, { p: [0, sy * 0.16 * s - kn / 2, 0] });
      hf.add(cbox(0.07 * s, kn * 0.9, dz - D + 0.02 * s, 0.01 * s), trim, { p: [-0.035 * s, sy * 0.16 * s, -(dz - D) / 2 + 4e-3 * s] });
      for (const dy of [-1, 1]) hf.add(faceZ(cyl(8e-3 * s, 6e-3 * s, 6)), "metal.steel", { p: [-0.05 * s, sy * 0.16 * s + dy * 0.035 * s, 0.014 * s] });
    }
    hf.add(cyl(0.012 * s, 0.48 * s, 10), "metal.steel", { p: [0, -0.24 * s, 0] });
    for (const sy of [-1, 1]) hf.add(cyl(0.02 * s, 0.012 * s, 10), "metal.steel", { p: [0, sy * 0.24 * s - 6e-3 * s, 0] });
    const door = b.part("door", { p: hingeP });
    const dh = door.at({ r: rec ? [0, 0, -PI / 2] : [0, 0, 0] });
    dh.add(cyl(0.034 * s, 0.17 * s, 16), trim, { p: [0, -0.085 * s, 0] });
    for (const sy of [-1, 1]) {
      dh.add(cbox(0.3 * s, 0.06 * s, 0.016 * s, 6e-3 * s), trim, { p: [0.15 * s, sy * 0.05 * s, 0.03 * s], r: [0, -0.1, 0] });
      for (const x of [0.17, 0.26]) dh.add(faceZ(cyl(9e-3 * s, 6e-3 * s, 6)), "metal.steel", { p: [x * s, sy * 0.05 * s, 0.035 * s + x * s * 0.1] });
    }
    const dd = door.at({ p: off });
    dd.add(lathe([[0, -0.026 * s], [dr * 0.9, -0.026 * s], [dr, -0.022 * s], [dr, 0.022 * s], [dr * 0.9, 0.045 * s], [dr * 0.5, 0.068 * s], [0, 0.075 * s]], rec ? 24 : 36, 40).rotateX(PI / 2), c.m("door"));
    dd.add(torus(dr * 0.78, 0.012 * s, 6, rec ? 24 : 36), trim, { p: [0, 0, 0.05 * s] });
    const din = dd.at({ p: [0, 0, -0.026 * s], r: [0, PI, 0] });
    din.add(torus(dr * 0.93, 0.014 * s, 6, rec ? 24 : 36), "rubber.black", { p: [0, 0, 2e-3 * s] });
    din.add(torus(dr * 0.62, 0.012 * s, 6, rec ? 20 : 32), M(8225676, "satin"), { p: [0, 0, 4e-3 * s] });
    for (let i = 0; i < 6; i++) {
      const a = i * TAU / 6 + PI / 6;
      din.add(cbox(dr * 0.62, 0.03 * s, 0.022 * s, 6e-3 * s), M(8225676, "satin"), { p: [Math.cos(a) * dr * 0.5, Math.sin(a) * dr * 0.5, 8e-3 * s], r: [0, 0, a] });
    }
    din.add(faceZ(cyl(0.08 * s, 0.03 * s, 16)), GUN(), { p: [0, 0, -5e-3 * s] });
    if (!rec) {
      dd.add(torus(0.09 * s, 0.014 * s, 8, 24), trim, { p: [0, 0.3 * s, 0.062 * s] });
      dd.add(faceZ(cyl(0.085 * s, 0.09 * s, 24)), "glass.tinted", { p: [0, 0.3 * s, -0.032 * s] });
      din.add(torus(0.095 * s, 0.014 * s, 8, 24), trim, { p: [0, 0.3 * s, 6e-3 * s] });
      dd.add(rbox(0.06 * s, 0.38 * s, 0.03 * s, 0.01 * s), trim, { p: [dr - 0.08 * s, 0, 0.03 * s] });
      dd.add(sweep([[dr - 0.06 * s, -0.12 * s, 0.04 * s], [dr - 0.02 * s, -0.1 * s, 0.09 * s], [dr - 0.02 * s, 0.1 * s, 0.09 * s], [dr - 0.06 * s, 0.12 * s, 0.04 * s]], 0.016 * s, { seg: 14, radial: 8 }), c.m("wheel"));
    } else {
      dd.add(faceZ(cyl(0.18 * s, 0.012 * s, 32)), M(2046504, "satin"), { p: [0, 0, 0.064 * s] });
      const arrow = polyShape([[-0.05, -0.011], [0.025, -0.011], [0.025, -0.024], [0.055, 0], [0.025, 0.024], [0.025, 0.011], [-0.05, 0.011]].map(([x, y]) => [x * s * 1.9, y * s * 1.9]));
      for (let i = 0; i < 3; i++) {
        const a = PI / 2 + i * TAU / 3;
        dd.add(ext(arrow, 4e-3 * s, 1e-3, 1, 1, 40), "glow.ok", { p: [Math.cos(a) * 0.095 * s, Math.sin(a) * 0.095 * s, 0.078 * s], r: [0, 0, a - PI / 2 - 0.35] });
      }
      dd.add(rbox(0.22 * s, 0.05 * s, 0.05 * s, 0.02 * s), c.m("wheel"), { p: [0, -dr + 0.08 * s, 0.03 * s] });
    }
    const wh = dd.part("wheel", { p: [0, rec ? -dr * 0.52 : 0, 0.11 * s] });
    const wr = rec ? 0.07 * s : 0.17 * s;
    const spR = Math.max(9e-3, 0.014 * s);
    wh.add(torus(wr, Math.max(0.01, 0.02 * s), 8, rec ? 20 : 32), c.m("wheel"));
    for (let i = 0; i < 4; i++) {
      const a = i * PI / 2 + PI / 4;
      wh.add(rod([0, 0, -0.01 * s], [Math.cos(a) * wr, Math.sin(a) * wr, 0], spR * 1.2, spR, 10), c.m("wheel"));
    }
    wh.add(faceZ(cyl(0.04 * s, 0.05 * s, 16)), trim, { p: [0, 0, -0.045 * s] });
    wh.add(rod([0, 0, -0.05 * s], [0, 0, -0.03 * s], 0.02 * s, 0.02 * s, 12), trim);
    b.mark("opening", [0, cy, D * 0.5]);
  }
};
const spaceDebris = {
  desc: "Space junk, seeded tumble: torn solar-panel bit with a grey back plate, junction box, strut, clamped bracket and torn wires (0.46 m), crushed soda can (12 cm, dented mid band, rolled rim, lid with opening and pull tab), satellite piece (gold-foil bus with a broken wing, dish, thruster nozzle, engine bell, antenna stubs and torn cable stubs, 0.5 m) or a hex bolt (6.4 cm, washer, rolled thread, nut); lowest point on y = 0; `center` and `grip` anchors for pickup",
  category: "space",
  tags: ["debris", "junk", "trash", "space", "satellite", "scrap", "collect", "orbit"],
  variants: ["panel", "can", "satellite", "bolt"],
  slots: { frame: "metal.brushed", foil: "metal.gold", dark: "metal.dark", label: "paint.primary" },
  anchors: ["center", "grip"],
  heroScale: 1.5,
  gallery: { can: { variant: "can" }, satellite: { variant: "satellite" }, bolt: { variant: "bolt" } },
  build(c) {
    const rnd = c.rnd;
    const v = c.variant;
    const items = [];
    const backGrey = M(10133672, "satin");
    const tornPanel = (w, h, jag, t) => {
      const pts = [[-w / 2, -h / 2]];
      const n = 6;
      for (let i = 0; i <= n; i++) pts.push([w / 2 - jag * (0.3 + rnd() * 0.7) * (i % 2 ? 1 : 0.4), -h / 2 + i / n * h]);
      pts.push([-w / 2, h / 2]);
      items.push([ext(polyShape(pts), t, 8e-4, 1, 1, 40), CELL()]);
      items.push([ext(polyShape(pts), 2e-3, 0, 1, 1, 40), backGrey, { p: [0, 0, -t / 2 - 18e-4] }]);
      const xr = w / 2 - jag;
      items.push([rod([-w / 2 + 0.01, -h / 2 + 0.02, -t / 2 - 9e-3], [xr - 0.02, h / 2 - 0.03, -t / 2 - 9e-3], 7e-3, 7e-3, 8), c.m("frame")]);
      items.push([rbox(xr + w / 2 - 0.02, 0.016, 0.01, 3e-3), c.m("frame"), { p: [(xr - w / 2) / 2, 0, -t / 2 - 6e-3] }]);
      for (let x = -w / 2 + 0.06; x < xr; x += 0.06) items.push([rbox(42e-4, h - 4e-3, 34e-4, 12e-4), "metal.steel", { p: [x, 0, t / 2 + 3e-4] }]);
      for (const y of [-h / 4, 0, h / 4]) items.push([box(xr + w / 2, 3e-3, 2e-3), "metal.steel", { p: [(xr - w / 2) / 2, y, t / 2 + 5e-4] }]);
      const bz = -t / 2 - 28e-4;
      items.push([rbox(0.06, 0.045, 0.016, 4e-3), c.m("dark"), { p: [-w / 2 + 0.07, h / 4, bz - 7e-3] }]);
      items.push([sweep([[-w / 2 + 0.1, h / 4, bz - 4e-3], [-w / 2 + 0.2, h / 4 - 0.02, bz - 4e-3], [xr - 0.04, -h / 4, bz - 4e-3]], 35e-4, { seg: 10, radial: 6, caps: true }), "rubber.black"]);
      for (let x = -w / 2 + 0.05; x < xr - 0.02; x += 0.05) for (const y of [-h / 2 + 0.02, h / 2 - 0.02]) items.push([cyl(3e-3, 15e-4, 6).rotateX(-PI / 2), "metal.steel", { p: [x, y, bz + 4e-4] }]);
      items.push([rbox(0.016, h + 0.01, 0.018, 5e-3), c.m("frame"), { p: [-w / 2, 0, -2e-3] }]);
      for (const s of [-1, 1]) items.push([rbox(w * 0.62, 0.014, 0.014, 4e-3), c.m("frame"), { p: [-w / 2 + w * 0.31, s * (h / 2), -1e-3] }]);
    };
    let f;
    if (v === "panel") {
      tornPanel(0.46, 0.3, 0.09, 6e-3);
      items.push([rbox(0.04, 0.05, 0.03, 5e-3), c.m("dark"), { p: [-0.235, 0, -2e-3] }]);
      for (const y of [-0.015, 0.015]) items.push([cyl(5e-3, 6e-3, 6).rotateX(PI / 2), "metal.steel", { p: [-0.245, y, 0.013] }]);
      items.push([rod([-0.25, 0, 0], [-0.3, 0.02, 0.01], 9e-3, 9e-3, 8), c.m("dark")]);
      items.push([rod([-0.3, 0.02, 0.01], [-0.33, 0.06, 0.03], 9e-3, 7e-3, 8), c.m("dark")]);
      items.push([sphere(95e-4, 8, 6), c.m("dark"), { p: [-0.3, 0.02, 0.01] }]);
      for (let i = 0; i < 3; i++) {
        const y = -0.07 + i * 0.045;
        const e = [0.25 + i * 0.012, y - 0.03, -0.035 - i * 8e-3];
        items.push([sweep([[0.13, y, -0.01], [0.19, y - 0.01, -0.025], e], 6e-3, { seg: 10, radial: 6, caps: true }), ["plastic.accent", "plastic.primary", "plastic.secondary"][i]]);
        items.push([rod(e, [e[0] + 0.014, e[1] - 4e-3, e[2] - 4e-3], 35e-4, 25e-4, 5), "metal.copper"]);
      }
      f = grounded(c.b, items, [-1.15 + rnd() * 0.2, 0.3 + rnd() * 0.4, 0.2]);
      f.mark("grip", [-0.23, 0, 0], gripRot([0, 1, 0], [0, 0, 1]));
      f.mark("center", [0, 0, 0]);
    } else if (v === "can") {
      const R = 0.033;
      const ph = rnd() * 6;
      const dent = (g) => deform(g, (p) => {
        const k = smooth(0.022, 0.05, p.y) * (1 - smooth(0.07, 0.098, p.y));
        const a = Math.atan2(p.z, p.x);
        const d = 1 - 0.36 * k * Math.max(0, Math.sin(a * 2 + ph)) ** 1.5 - 0.1 * k * Math.max(0, Math.sin(a * 5 + p.y * 60)) - 0.05 * k * Math.sin(a * 9 + p.y * 120);
        p.x *= d;
        p.z *= d;
      });
      const band = (y0, y1) => {
        const pr = [];
        const n = Math.max(2, Math.round((y1 - y0) / 6e-3));
        for (let i = 0; i <= n; i++) pr.push([R, y0 + (y1 - y0) * i / n]);
        return dent(lathe(pr, 28, 0));
      };
      const red = slotOr(c, "label", () => M(13120044, "gloss"));
      items.push([crease(lathe([[0, 1e-3], [0.026, 1e-3], [0.031, 4e-3], [R, 0.012]], 28, 0), 50), "metal.brushed"]);
      items.push([crease(band(0.012, 0.042), 50), red]);
      items.push([crease(band(0.042, 0.07), 50), "paint.white"]);
      items.push([crease(band(0.07, 0.108), 50), red]);
      const topG = lathe([[R, 0.108], [0.029, 0.116], [0.0285, 0.119], [0.0278, 0.1205], [0.0262, 0.1195], [0.0255, 0.116], [0, 0.1155]], 28, 50);
      items.push([topG, "metal.brushed"]);
      items.push([torus(0.0272, 14e-4, 6, 28).rotateX(PI / 2), "metal.steel", { p: [0, 0.1198, 0] }]);
      items.push([ext(rrectShape(0.016, 9e-3, 45e-4), 8e-4, 0, 1, 6, 0).rotateX(-PI / 2), "ink", { p: [-0.011, 0.1158, 0] }]);
      items.push([ext(rrectShape(0.02, 9e-3, 45e-4), 12e-4, 3e-4, 1, 6, 40).rotateX(-PI / 2), "metal.steel", { p: [6e-3, 0.117, 0] }]);
      items.push([cyl(22e-4, 15e-4, 8), "metal.steel", { p: [0, 0.1156, 0] }]);
      f = grounded(c.b, items, [PI / 2 - 0.25, rnd() * 2, 0.15]);
      f.mark("grip", [0, 0.05, 0], gripRot([0, 1, 0], [0, 0, 1]));
      f.mark("center", [0, 0.05, 0]);
    } else if (v === "satellite") {
      const bus = rbox(0.22, 0.2, 0.2, 0.012);
      deform(bus, (p) => {
        const n = noise3(p.x * 40, p.y * 40, p.z * 40, c.seed) - 0.5;
        p.multiplyScalar(1 + n * 0.03);
      });
      items.push([bus, c.m("foil")]);
      items.push([rbox(0.2, 0.012, 0.18, 4e-3), c.m("dark"), { p: [0, 0.104, 0] }]);
      items.push([rod([0, 0.11, 0], [0, 0.17, 0], 8e-3, 8e-3, 8), c.m("frame")]);
      items.push([lathe([[2e-3, 0], [0.04, 6e-3], [0.07, 0.022], [0.071, 0.026], [0.04, 0.012], [0, 6e-3]], 24, 50), "paint.white", { p: [0, 0.17, 0], r: [0.5, 0, 0] }]);
      items.push([rod([0.11, 0, 0], [0.2, 0, 0], 0.01, 0.01, 8), c.m("frame")]);
      const save = items.length;
      tornPanel(0.22, 0.16, 0.06, 5e-3);
      for (const [g, look, t] of items.splice(save)) {
        if (t) g.applyMatrix4(tfMatrix(t));
        items.push([g, look, { p: [0.31, 0.01, 0], r: [0.6, 0, 0.12] }]);
      }
      items.push([rbox(0.06, 0.06, 0.012, 4e-3), c.m("dark"), { p: [-0.04, -0.03, 0.104] }]);
      items.push([faceZ(lathe([[0, 0], [0.012, 0], [0.026, 0.038], [0.028, 0.042], [0.025, 0.042], [9e-3, 8e-3], [0, 8e-3]], 14, 40)), c.m("dark"), { p: [-0.04, -0.03, 0.108] }]);
      for (const [x, z, l] of [[0.07, 0.06, 0.07], [-0.07, -0.05, 0.05]]) {
        items.push([rod([x, 0.11, z], [x, 0.11 + l, z], 4e-3, 3e-3, 6), c.m("frame")]);
        items.push([sphere(6e-3, 8, 6), "paint.white", { p: [x, 0.11 + l, z] }]);
      }
      items.push([rbox(0.09, 0.012, 0.09, 4e-3), c.m("dark"), { p: [0, -0.104, 0] }]);
      items.push([lathe([[0, -6e-3], [0.02, -6e-3], [0.014, -0.016], [0.022, -0.04], [0.036, -0.062], [0.033, -0.064], [0.019, -0.042], [0.011, -0.018], [0, -0.016]], 18, 40).scale(1, -1, 1).rotateX(PI), c.m("dark"), { p: [0, -0.104, 0] }]);
      for (let i = 0; i < 3; i++) {
        const y = -0.02 + i * 0.02;
        const e = [0.155 + i * 6e-3, y + 0.012, 0.03 - i * 0.012];
        items.push([sweep([[0.105, y, 0.03 - i * 0.012], [0.13, y + 4e-3, 0.032 - i * 0.012], e], 45e-4, { seg: 6, radial: 6, caps: true }), ["plastic.primary", "plastic.secondary", "plastic.accent"][i]]);
        items.push([rod(e, [e[0] + 0.01, e[1] + 3e-3, e[2]], 26e-4, 18e-4, 5), "metal.copper"]);
      }
      f = grounded(c.b, items, [0.25, 0.5 + rnd() * 0.5, 0.18]);
      f.mark("grip", [0.2, 0, 0], gripRot([1, 0, 0], [0, 0, 1]));
      f.mark("center", [0, 0, 0]);
    } else {
      items.push([crease(cyl(0.012, 9e-3, 6), 40), "metal.steel"]);
      items.push([lathe([[62e-4, 9e-3], [0.0135, 9e-3], [0.0135, 0.0112], [62e-4, 0.0112]], 20, 40), "metal.brushed"]);
      items.push([cyl(62e-4, 0.022, 14), "metal.steel", { p: [0, 0.011, 0] }]);
      const th = [[0, 0.032], [58e-4, 0.032]];
      for (let i = 0; i < 11; i++) th.push([66e-4, 0.0335 + i * 26e-4], [56e-4, 0.0348 + i * 26e-4]);
      th.push([56e-4, 0.0625], [45e-4, 0.0635], [0, 0.0635]);
      items.push([lathe(th, 14, 30), "metal.steel"]);
      items.push([crease(cyl(0.0112, 85e-4, 6), 40), c.m("dark"), { p: [0, 0.046, 0], r: [0, 0.3, 0] }]);
      f = grounded(c.b, items, [PI / 2 - 0.15, rnd() * 2, 0]);
      f.mark("grip", [0, 0.05, 0], gripRot([0, 1, 0], [0, 0, 1]));
      f.mark("center", [0, 0.04, 0]);
    }
  }
};
const oxygenTank = {
  desc: "Oxygen tank, 0.66 m: painted cylinder with a coloured shoulder, rubber foot, brass valve with handwheel, regulator gauge (part `needle`, state pressure) and an O2 label; grip at the neck",
  category: "space",
  tags: ["oxygen", "o2", "tank", "cylinder", "gas", "air", "gauge", "station", "diving"],
  slots: { body: "paint.white", shoulder: "paint.primary", valve: "metal.brass", foot: "rubber.black" },
  anchors: ["needle", "gauge", "grip", "label", "valve"],
  tool: { shape: "compact", forward: [0, 0, 1] },
  heroScale: 1,
  states: {
    pressure: {
      desc: "gauge reading 0..1 (needle sweep; red zone below 0.15; below 0.2 the low lamp lights and a red EMPTY tag hangs from the valve)",
      default: 0.8,
      range: [0, 1],
      apply: (obj, v) => {
        const n = obj.getObjectByName("needle");
        if (n) n.rotation.z = dialAngle(Number(v));
        setPartMat(obj, "lowLamp", Number(v) < 0.2 ? "glow.bad" : M(3806228, "satin"));
        show(obj, "emptyTag", Number(v) < 0.2);
      }
    }
  },
  gallery: { empty: { state: { pressure: 0.03 } } },
  build(c) {
    const b = c.b;
    const prof = [[0, 4e-3], [0.075, 4e-3], [0.088, 0.012], [0.09, 0.03], [0.09, 0.42], [0.086, 0.46], [0.072, 0.495], [0.05, 0.515], [0.026, 0.525], [0, 0.525]];
    b.add(lathe(prof, 36, 40), c.m("body"));
    const cap = [[0.0915, 0.4], ...prof.slice(5).map(([r, y]) => [r === 0 ? 0 : r + 15e-4, y + 12e-4])];
    cap.splice(1, 0, [0.0915, 0.42]);
    b.add(lathe(cap, 36, 40), c.m("shoulder"));
    b.add(lathe([[0.084, 0], [0.093, 2e-3], [0.094, 0.034], [0.0905, 0.038]], 36, 40), c.m("foot"));
    b.add(cyl(0.02, 0.04, 16), c.m("valve"), { p: [0, 0.52, 0] });
    b.add(rbox(0.05, 0.06, 0.045, 8e-3), c.m("valve"), { p: [0, 0.585, 0] });
    b.add(cyl(5e-3, 0.03, 8), "metal.steel", { p: [0, 0.615, 0] });
    const vw = b.part("valve", { p: [0, 0.64, 0] });
    vw.add(torus(0.026, 6e-3, 8, 24).rotateX(PI / 2), "rubber.black");
    for (let i = 0; i < 3; i++) {
      const a = i * TAU / 3;
      vw.add(rod([0, 0, 0], [Math.cos(a) * 0.026, 0, Math.sin(a) * 0.026], 4e-3, 4e-3, 6), "rubber.black");
    }
    vw.add(cyl(8e-3, 0.012, 12), "rubber.black", { p: [0, -6e-3, 0] });
    b.add(rod([0.024, 0.58, 0], [0.05, 0.58, 0], 8e-3, 8e-3, 12), c.m("valve"));
    b.add(cyl(0.011, 0.01, 6).rotateZ(PI / 2), c.m("valve"), { p: [0.05, 0.58, 0] });
    b.add(rbox(0.03, 0.03, 0.036, 6e-3), c.m("valve"), { p: [0, 0.595, 0.036] });
    const gy = 0.61;
    b.add(faceZ(lathe([[0, 0], [0.034, 0], [0.036, 4e-3], [0.036, 0.018], [0.033, 0.02]], 28, 40)), "metal.chrome", { p: [0, gy, 0.05] });
    dial(b.at({ p: [0, gy, 0.068] }), { r: 0.033, rim: "metal.chrome", ticks: 5, needle: "ink", zones: [[0, 0.25, "glow.bad"], [0.7, 1, "glow.ok"]], name: "needle" });
    b.mark("gauge", [0, gy, 0.072]);
    b.add(rbox(0.026, 0.018, 0.012, 4e-3), c.m("valve"), { p: [0.042, 0.585, 0.03] });
    lamp(b.at({ p: [0.042, 0.585, 0.036] }), { r: 6e-3, look: M(3806228, "satin"), name: "lowLamp" });
    const LR = 0.0912;
    const LA = 1.7;
    b.add(lathe([[LR - 25e-4, 0.205], [LR, 0.207], [LR, 0.313], [LR - 25e-4, 0.315]], 36, 60), c.m("shoulder"));
    const lab = labelPlate(b.at({ p: [0, 0.26, 0] }), { w: 0.12, h: 0.085, text: "O2", bg: "#f4f4f0", fg: "#1d6b35", plate: false });
    const lg = new CylinderGeometry(LR + 8e-4, LR + 8e-4, 0.085, 20, 1, true, -0.12 / LR / 2, 0.12 / LR);
    lg.translate(0, 0, -7e-4);
    lab.geometry.dispose();
    lab.geometry = lg;
    const et = b.part("emptyTag");
    et.p.g.visible = false;
    et.add(torus(0.024, 16e-4, 4, 20).rotateX(PI / 2), "metal.steel", { p: [0, 0.548, 0] });
    et.add(rod([0, 0.548, 0.024], [0.012, 0.514, 0.07], 12e-4, 12e-4, 4), "metal.steel");
    labelPlate(et.at({ p: [0.012, 0.494, 0.0835], r: [-0.62, 0, 0.06] }), { w: 0.07, h: 0.04, t: 2e-3, text: "EMPTY", bg: "#c8281e", fg: "#ffffff", plate: M(10493462, "satin"), name: "emptyLabel" });
    b.mark("grip", [0, 0.53, 0], gripRot([0, 1, 0], [0, 0, 1]));
  }
};
const spaceHelmet = {
  desc: "Space-suit helmet, 0.34 m: white shell, gold visor with a frame, metal neck ring with an accent band, side lamps, top stripe and back connectors; head anchor at the neck ring centre",
  category: "space",
  tags: ["helmet", "astronaut", "space suit", "eva", "visor", "costume", "wear"],
  slots: { shell: "paint.white", visor: "metal.gold", ring: "metal.brushed", accent: "paint.primary" },
  anchors: ["head", "visor", "grip"],
  heroScale: 1,
  build(c) {
    const b = c.b;
    const R = 0.155;
    const rN = 0.115;
    const cy = 0.05 + Math.sqrt(R * R - rN * rN);
    const t0 = Math.asin(rN / R);
    const prof = [];
    for (let i = 0; i <= 12; i++) {
      const t = t0 + (PI - t0) * i / 12;
      prof.push([R * Math.sin(t), cy - R * Math.cos(t)]);
    }
    b.add(lathe(prof, 28, 80), c.m("shell"));
    const p0 = PI / 2 - 0.95;
    const pl = 1.9;
    const th0 = 0.72;
    const thl = 1.1;
    const vis = new SphereGeometry(R + 3e-3, 20, 9, p0, pl, th0, thl);
    vis.deleteAttribute("uv");
    const vp = b.part("visor", { p: [0, cy, 0] });
    vp.add(vis, c.m("visor"));
    const edge = [];
    const rr = R + 6e-3;
    for (let i = 0; i <= 10; i++) edge.push(sph(p0 + pl * i / 10, th0, rr));
    for (let i = 1; i <= 6; i++) edge.push(sph(p0 + pl, th0 + thl * i / 6, rr));
    for (let i = 9; i >= 0; i--) edge.push(sph(p0 + pl * i / 10, th0 + thl, rr));
    for (let i = 5; i >= 1; i--) edge.push(sph(p0, th0 + thl * i / 6, rr));
    vp.add(sweep(edge, 8e-3, { closed: true, seg: 44, radial: 5 }), c.m("ring"));
    b.add(lathe([[0.108, 0], [0.13, 0], [0.133, 0.01], [0.133, 0.042], [0.124, 0.054], [0.11, 0.058]], 28, 40), c.m("ring"));
    b.add(lathe([[0.1335, 0.016], [0.1345, 0.017], [0.1345, 0.033], [0.1335, 0.034]], 28, 40), c.m("accent"));
    b.add(cyl(0.109, 4e-3, 20), "plastic.dark", { p: [0, 0.012, 0] });
    for (const s of [-1, 1]) {
      const phi = PI / 2 + s * 1.45;
      const p = sph(phi, 1.25, R, cy);
      const n = [p[0], p[1] - cy, p[2]];
      const f = b.at({ p, r: aim(n) });
      f.add(faceZ(lathe([[0, -0.01], [0.024, -0.01], [0.024, 6e-3], [0.019, 0.015], [0, 0.015]], 12, 40)), "metal.dark");
      f.add(faceZ(cyl(0.013, 4e-3, 14)), "glow.warm", { p: [2e-3, 2e-3, 0.0135] });
      f.add(faceZ(cyl(4e-3, 4e-3, 8)), "glass.tinted", { p: [-0.012, -9e-3, 0.011] });
    }
    const st = [];
    for (let i = 0; i <= 12; i++) {
      const t = 0.55 - i / 12 * 2.1;
      st.push([0, cy + (R + 2e-3) * Math.cos(t), (R + 2e-3) * Math.sin(t)]);
    }
    b.add(sweep(st, () => [0.016, 35e-4], { seg: 20, radial: 6, up: [1, 0, 0] }), c.m("accent"));
    for (const s of [-1, 1]) {
      const p = sph(PI / 2 + PI + s * 0.45, 1.95, R, cy);
      const n = [p[0], p[1] - cy, p[2]];
      const f = b.at({ p, r: aim(n) });
      f.add(faceZ(lathe([[0, -0.01], [0.018, -0.01], [0.018, 0.012], [0.012, 0.022], [0, 0.022]], 12, 40)), "metal.brushed");
      f.add(faceZ(cyl(0.019, 6e-3, 16)), c.m("accent"), { p: [0, 0, 2e-3] });
    }
    b.mark("head", [0, 0.03, 0]);
    b.mark("grip", [0, cy + R, 0], gripRot([0, -1, 0], [0, 0, 1]));
  }
};
const spaceGlove = {
  desc: "Space-suit glove (right hand), 0.3 m, wrist at y = 0, fingers up, palm facing +Z: white fabric gauntlet, slightly curled fingers with grey rubber tips, curved rubber palm pad, metal wrist bearing ring with an accent band",
  category: "space",
  tags: ["glove", "astronaut", "space suit", "eva", "hand", "costume", "wear"],
  slots: { fabric: "fabric.light", grip: "rubber.grip", ring: "metal.brushed", accent: "paint.primary" },
  anchors: ["grip", "wrist"],
  tool: { shape: "compact", forward: [0, 1, 0] },
  heroScale: 1.3,
  build(c) {
    const b = c.b;
    const fab = c.m("fabric");
    const grip = c.m("grip");
    const tipLook = slotOr(c, "grip", () => M(9278106, "rubber"));
    b.add(lathe([[0, 0.01], [0.04, 0.01], [0.044, 0], [0.052, 0], [0.054, 8e-3], [0.054, 0.03], [0.05, 0.036], [0.044, 0.036], [0, 0.036]], 20, 40), c.m("ring"));
    b.add(lathe([[0.0535, 0.012], [0.0553, 0.013], [0.0553, 0.025], [0.0535, 0.026]], 20, 40), c.m("accent"));
    const zs = (y) => 1 - 0.32 * smooth(0.036, 0.085, y);
    const cuff = lathe([[0.044, 0.03], [0.05, 0.04], [0.052, 0.07], [0.05, 0.1], [0.044, 0.125], [0.03, 0.14]], 16, 50);
    b.add(deform(cuff, (p) => {
      p.x *= 1.05;
      p.z *= zs(p.y);
    }), fab);
    for (let i = 0; i < 3; i++) {
      const y = 0.055 + i * 0.018;
      b.add(torus(0.051, 3e-3, 4, 16).rotateX(PI / 2), fab, { p: [0, y, 0], s: [1.05, 1, zs(y)] });
    }
    const cup = (g) => deform(g, (p) => {
      p.z -= 3.2 * p.x * p.x;
    });
    b.add(cup(rbox(0.088, 0.1, 0.036, 0.016)), fab, { p: [0, 0.17, 0] });
    b.add(cup(rbox(0.07, 0.062, 4e-3, 2e-3)), grip, { p: [0, 0.165, 0.0172] });
    b.add(cup(rbox(0.07, 0.016, 8e-3, 35e-4)), fab, { p: [0, 0.206, -0.0145] });
    const xs = [-0.031, -0.0105, 0.0105, 0.031];
    const ls = [0.06, 0.072, 0.068, 0.054];
    const fr = 95e-4;
    for (let i = 0; i < 4; i++) {
      const L = ls[i];
      const segs = [L * 0.42, L * 0.33, L * 0.25];
      const ang = [0.2, 0.3, 0.28];
      let p = [xs[i], 0.205, 0];
      let a = 0;
      const pts = [p];
      for (let k = 0; k < 3; k++) {
        a += ang[k];
        p = [p[0], p[1] + Math.cos(a) * segs[k], p[2] + Math.sin(a) * segs[k]];
        pts.push(p);
      }
      const tipStart = pts[3];
      const prev = pts[2];
      const d = [tipStart[0] - prev[0], tipStart[1] - prev[1], tipStart[2] - prev[2]];
      const dl = Math.hypot(d[0], d[1], d[2]);
      const cut = [tipStart[0] - d[0] / dl * 0.012, tipStart[1] - d[1] / dl * 0.012, tipStart[2] - d[2] / dl * 0.012];
      b.add(sweep([pts[0], pts[1], pts[2], cut], fr, { seg: 7, radial: 8, caps: ["round", true] }), fab);
      const back = [cut[0] - d[0] / dl * 2e-3, cut[1] - d[1] / dl * 2e-3, cut[2] - d[2] / dl * 2e-3];
      b.add(sweep([back, tipStart], fr * 1.07, { seg: 1, radial: 8, caps: [true, "round"], curve: "linear" }), tipLook);
    }
    b.add(ellipsoid(0.022, 0.03, 0.016, 12, 8), fab, { p: [0.03, 0.15, 8e-3], r: [0, 0, -0.5] });
    const th = [[0.038, 0.142, 8e-3], [0.058, 0.162, 0.016], [0.068, 0.181, 0.03], [0.066, 0.194, 0.044]];
    b.add(sweep(th, (t) => 0.0115 - 12e-4 * t, { seg: 8, radial: 8, caps: ["round", true] }), fab);
    b.add(sweep([[0.0663, 0.1925, 0.0425], [0.062, 0.2, 0.054]], 0.0111, { seg: 1, radial: 8, caps: [true, "round"], curve: "linear" }), tipLook);
    b.mark("grip", [0, 0.06, 0], gripRot([0, 1, 0], [0, 0, 1]));
    b.mark("wrist", [0, 0, 0]);
  }
};
const asteroid = {
  desc: "Asteroid / meteor, flat-shaded rock with crater bowls, raised bright rims, fine regolith grain and warm patches: small (0.42 m, heroScale 2), large (1.2 m, elongated, deep craters) or a flaming meteor (0.6 m rock glowing orange on its leading side, with a hot halo and a 1.3 m round fire trail fading yellow-white to red behind, flying +Z; part `trail`). makeAsset({ hit: true }) adds the `hit` collider",
  category: "space",
  tags: ["asteroid", "meteor", "rock", "space", "target", "defense", "comet", "shoot"],
  variants: ["small", "large", "meteor"],
  slots: { rock: "stone.dark" },
  anchors: ["center"],
  budget: "medium",
  heroScale: 2,
  states: { trail: { desc: "fiery trail visible (meteor)", default: true, apply: (obj, v) => show(obj, "trail", !!v) } },
  gallery: { large: { variant: "large" }, meteor: { variant: "meteor" } },
  build(c) {
    const v = c.variant;
    const r = v === "large" ? 0.6 : v === "meteor" ? 0.3 : 0.21;
    const rnd = c.rnd;
    const shape = v === "large" ? [r, r * 0.68, r * 0.84] : v === "small" ? [r, r * 0.84, r * 0.92] : [r, r * 0.8, r * 0.9];
    const g = blob(shape, { seed: c.seed, amp: v === "large" ? 0.2 : 0.16, detail: v === "large" ? 15 : 12 });
    const craters = [];
    const big = v === "large" ? [[0.3, 0.5, 0.8], [-0.8, 0.25, 0.4], [0.6, -0.3, -0.5], [0.85, 0.35, -0.2]] : [[0.3, 0.5, 0.8], [-0.8, 0.25, 0.4], [0.6, -0.3, -0.5]];
    for (const [x, y, z] of big) craters.push({ d: new Vector3(x, y, z).normalize(), a: 0.36 + rnd() * 0.12, k: 0.13 + rnd() * 0.04 });
    for (let i = 0; i < (v === "large" ? 22 : 12); i++) {
      craters.push({ d: new Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(), a: 0.09 + rnd() * 0.16, k: 0.05 + rnd() * 0.05 });
    }
    const dir = new Vector3();
    const relief = (p) => {
      dir.copy(p).normalize();
      let s = 0;
      let rim = 0;
      for (const cr of craters) {
        const u = Math.acos(Math.min(1, dir.dot(cr.d))) / cr.a;
        if (u < 1) s -= cr.k * (1 - u * u) ** 0.7;
        const w = Math.exp(-(((u - 1.02) / 0.16) ** 2));
        s += cr.k * 0.42 * w;
        rim = Math.max(rim, w);
      }
      return [s, rim];
    };
    deform(g, (p) => {
      p.multiplyScalar(1 + relief(p)[0]);
    });
    const fg = crease(g, 48);
    const meteor = v === "meteor";
    const q = new Vector3();
    tint(fg, (x, y, z) => {
      const [d, rim] = relief(q.set(x, y, z));
      const grain = noise3(x * 40 / r, y * 40 / r, z * 40 / r, c.seed + 3);
      const broad = smooth(0.35, 0.7, noise3(x * 2.5 / r, y * 2.5 / r, z * 2.5 / r, c.seed));
      let k = 0.82 + 0.16 * (grain - 0.5) + 0.12 * (broad - 0.5) + Math.min(0, d) * 2.6 + rim * 0.22 + (y > 0 ? 0.04 : -0.04);
      k = Math.max(0.3, k);
      const warm = v === "large" ? 0.1 + 0.12 * broad : 0.05 + 0.06 * broad;
      let f = [k * (1 + warm), k, k * (1 - warm * 0.8)];
      if (meteor) {
        const hot = smooth(-0.1 * r, 0.9 * r, z);
        f = [f[0] * (1 + 1.3 * hot), f[1] * (1 + 0.3 * hot), f[2] * (1 - 0.4 * hot)];
      }
      return f;
    });
    const cyR = shape[1] * 1.05;
    const b = c.b.at({ p: [0, cyR, 0] });
    b.add(fg, M(c.slot("rock"), "matte"));
    c.b.mark("center", [0, cyR, 0]);
    if (meteor) {
      b.add(blob([r * 0.9, r * 0.72, r * 0.81], { seed: c.seed + 3, amp: 0.08, detail: 3 }), "glow.hot");
      fxMesh(b, "heatHalo", [[sphere(r * 1.1, 28, 18).scale(1, 0.84, 0.94)]], addGlow(16742944, 0.12));
      const tr = b.part("trail", { r: aim([0, 0.22, -1]) });
      const L = 1.3;
      const plume = (rad, len, z0, seed) => {
        const g2 = lathe([[0, -r * 0.3], [rad * 0.85, -r * 0.1], [rad, len * 0.08], [rad * 0.88, len * 0.25], [rad * 0.6, len * 0.5], [rad * 0.3, len * 0.78], [0, len]], 24, 0).rotateX(PI / 2);
        deform(g2, (p) => {
          const t = Math.max(0, p.z / len);
          const k = 1 + 0.12 * (noise3(p.x * 6, p.y * 6, p.z * 3, seed) - 0.5) * 2 * Math.min(1, t * 4);
          p.x = p.x * k + 0.04 * Math.sin(t * 7 + seed) * t;
          p.y = p.y * k + 0.03 * Math.cos(t * 5 + seed) * t;
        });
        return gradient(g2, "z", 0, len, (t) => [1, 0.95 - 0.75 * t, 0.7 - 0.68 * t]).translate(0, 0, z0);
      };
      const fade = (len) => (_x, _y, z) => (1 - smooth(0, len, z)) ** 1.4;
      fxMesh(tr, "trailHaze", [[plume(r * 1.25, L, 0, 0)]], addGlow(16730648, 0.05), fade(L));
      fxMesh(tr, "trailOuter", [[plume(r * 1.06, L * 0.9, 0, 1)]], addGlow(16734752, 0.14), fade(L * 0.9));
      fxMesh(tr, "trailMid", [[plume(r * 0.86, L * 0.72, 0.02, 2)]], addGlow(16747056, 0.3), fade(L * 0.72));
      fxMesh(tr, "trailInner", [[plume(r * 0.64, L * 0.52, 0.04, 3)]], addGlow(16760928, 0.55), fade(L * 0.52));
      fxMesh(tr, "trailCore", [[plume(r * 0.42, L * 0.34, 0.06, 4)]], addGlow(16773312, 0.9), fade(L * 0.34));
    }
  }
};
const hex = (h) => [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255];
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const hexLerp = (a, b, t) => lerp3(hex(a), hex(b), Math.min(1, Math.max(0, t)));
function craterField(seed, n, big) {
  let h = seed * 9301 + 49297;
  const rn = () => (h = (h * 9301 + 49297) % 233280) / 233280;
  const out = [];
  for (let i = 0; i < n; i++) {
    const d = new Vector3(rn() * 2 - 1, rn() * 2 - 1, rn() * 2 - 1).normalize();
    const a = i < big ? 0.2 + rn() * 0.18 : 0.03 + rn() ** 2 * 0.12;
    out.push({ d, a, c: Math.cos(a * 1.35) });
  }
  return out;
}
function craterShade(f, x, y, z) {
  let k = 1;
  for (const cr of f) {
    const dt = x * cr.d.x + y * cr.d.y + z * cr.d.z;
    if (dt < cr.c) continue;
    const u = Math.acos(Math.min(1, dt)) / cr.a;
    if (u < 0.82) k *= 0.8 + 0.12 * u;
    else if (u < 1.12) k *= 1.22;
    else k *= 1.06;
  }
  return k;
}
const CR_MERCURY = craterField(7, 90, 6);
const CR_MOON = craterField(19, 70, 5);
const CR_MARS = craterField(31, 18, 2);
const PLANETS = {
  earth: {
    r: 0.12,
    tilt: 0.41,
    name: "EARTH",
    col: (x, y, z, s) => {
      const wx = x + 0.25 * (fbm(x * 3, y * 3, z * 3, s + 40, 3) - 0.5);
      const n = fbm(wx * 1.8 + 3, y * 1.8, z * 1.8, s, 7);
      const ice = smooth(0.94, 0.96, Math.abs(y) + 0.05 * (noise3(x * 6, y * 6, z * 6, s) - 0.5));
      let c;
      if (n < 0.52) c = hexLerp(734324, 2914500, smooth(0.36, 0.52, n));
      else {
        const dry = smooth(0.42, 0.6, fbm(x * 4, y * 4, z * 4, s + 9, 4)) * (1 - smooth(0.25, 0.5, Math.abs(y)));
        const hill = smooth(0.6, 0.72, n);
        c = lerp3(hexLerp(5215296, 2775590, hill), hexLerp(13215845, 10254917, hill), dry);
        c = lerp3(hex(5939400), c, smooth(0.52, 0.528, n));
      }
      return lerp3(c, hex(16054267), ice);
    }
  },
  mercury: {
    r: 0.045,
    tilt: 0,
    name: "MERCURY",
    col: (x, y, z, s) => {
      const b = hexLerp(10127994, 7234136, smooth(0.4, 0.66, fbm(x * 3, y * 3, z * 3, s, 6)));
      const k = craterShade(CR_MERCURY, x, y, z) * (0.94 + 0.12 * noise3(x * 30, y * 30, z * 30, s + 2));
      return [b[0] * k, b[1] * k, b[2] * k];
    }
  },
  venus: {
    r: 0.114,
    tilt: 0.05,
    name: "VENUS",
    col: (x, y, z, s) => {
      const w = fbm(x * 2 + 0.6 * fbm(x * 3, y * 3, z * 3, s + 5, 3), y * 5, z * 2, s, 6);
      return lerp3(hexLerp(13081176, 15785648, smooth(0.36, 0.64, w)), hex(16181968), smooth(0.75, 0.95, Math.abs(y)) * 0.5);
    }
  },
  mars: {
    r: 0.064,
    tilt: 0.44,
    name: "MARS",
    col: (x, y, z, s) => {
      const b = hexLerp(13396533, 8008728, smooth(0.48, 0.64, fbm(x * 2.4, y * 2.4, z * 2.4, s, 6)));
      const k = craterShade(CR_MARS, x, y, z);
      return lerp3([b[0] * k, b[1] * k, b[2] * k], hex(16052714), smooth(0.88, 0.91, y + 0.03 * noise3(x * 8, y * 8, z * 8, s)));
    }
  },
  jupiter: {
    r: 0.3,
    tilt: 0.05,
    name: "JUPITER",
    col: (x, y, z, s) => {
      const ang = Math.atan2(z, x) - 0.6;
      const dx = Math.atan2(Math.sin(ang), Math.cos(ang));
      const spot = dx * dx / 0.11 + (y + 0.36) * (y + 0.36) / 9e-3;
      const turb = fbm(x * 4, y * 9, z * 4, s, 5) - 0.5;
      const w = y * 4.2 + 0.18 * y * y * y * 8 + 0.22 * turb * 2 + 0.2 * Math.exp(-spot * 0.5) * Math.sin(dx * 8);
      const pal = [15655884, 14203024, 11762256, 15128248, 10119236, 14467996];
      const f = (w + 30) * 1.15;
      const i = Math.floor(f) % pal.length;
      const band = hexLerp(pal[i], pal[(i + 1) % pal.length], smooth(0.7, 1, f - Math.floor(f)));
      const c = lerp3(band, hex(15985371), (1 - smooth(1, 1.6, spot)) * smooth(0.6, 1, spot));
      return lerp3(c, hexLerp(12603436, 10107426, smooth(0, 0.6, spot)), 1 - smooth(0.7, 1, spot));
    }
  },
  saturn: {
    r: 0.25,
    tilt: 0.47,
    name: "SATURN",
    rings: [1.25, 2.25],
    col: (x, y, z, s) => {
      const w = y * 6 + 0.2 * fbm(x * 3, y * 8, z * 3, s, 5);
      const pal = [15391400, 13480570, 14468238, 12887148];
      const f = (w + 20) * 1.2;
      const i = Math.floor(f) % 4;
      return hexLerp(pal[i], pal[(i + 1) % 4], smooth(0.7, 1, f - Math.floor(f)));
    }
  },
  uranus: {
    r: 0.17,
    tilt: 1.71,
    name: "URANUS",
    rings: [1.55, 1.95],
    col: (x, y, z, s) => {
      const b = 0.5 + 0.5 * Math.sin(y * 9 + 0.6 * fbm(x * 3, y * 3, z * 3, s, 3));
      return lerp3(hexLerp(9425114, 10936550, b * 0.6), hex(13168882), smooth(0.6, 0.95, y) * 0.6);
    }
  },
  neptune: {
    r: 0.165,
    tilt: 0.49,
    name: "NEPTUNE",
    col: (x, y, z, s) => {
      const ang = Math.atan2(z, x) + 1;
      const dx = Math.atan2(Math.sin(ang), Math.cos(ang));
      const spot = dx * dx / 0.05 + (y + 0.3) * (y + 0.3) / 6e-3;
      const b = 0.5 + 0.5 * Math.sin((y * 6 + 0.25 * fbm(x * 3, y * 6, z * 3, s, 5)) * PI);
      let c = hexLerp(2772927, 4880614, smooth(0.2, 0.8, b));
      const streak = smooth(0.62, 0.72, fbm(x * 2, y * 14, z * 2, s + 3, 4)) * smooth(0.1, 0.3, Math.abs(y + 0.05));
      c = lerp3(c, hex(15266047), streak * 0.8);
      return lerp3(c, hex(1319534), 1 - smooth(0.7, 1, spot));
    }
  },
  moon: {
    r: 0.033,
    tilt: 0.03,
    name: "MOON",
    col: (x, y, z, s) => {
      const mare = smooth(0.5, 0.58, fbm(x * 1.6 + 2, y * 1.6, z * 1.6, s, 5));
      const b = lerp3(hex(13158596), hex(7105648), mare);
      const k = craterShade(CR_MOON, x, y, z) * (0.95 + 0.1 * noise3(x * 28, y * 28, z * 28, s + 2));
      return [b[0] * k, b[1] * k, b[2] * k];
    }
  },
  sun: {
    r: 0.5,
    tilt: 0,
    name: "SUN",
    col: (x, y, z, s) => {
      const gran = fbm(x * 14, y * 14, z * 14, s, 4);
      const spots = smooth(0.7, 0.76, fbm(x * 3 + 7, y * 3, z * 3, s + 4, 3)) * (1 - smooth(0.3, 0.5, Math.abs(y)));
      const c = hexLerp(16771488, 16749088, smooth(0.35, 0.7, gran));
      return lerp3(c, hex(9058832), spots * 0.8);
    }
  }
};
const CUBE = [
  [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
  [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
  [[0, 1, 0], [1, 0, 0], [0, 0, -1]],
  [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
  [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
  [[0, 0, -1], [-1, 0, 0], [0, 1, 0]]
];
const CELL_PX = 256;
const CELL_PAD = 10;
function cubeDir(f, a, b, out) {
  const [o, u, v] = CUBE[f];
  const ta = Math.tan(a * PI / 4);
  const tb = Math.tan(b * PI / 4);
  return out.set(o[0] + u[0] * ta + v[0] * tb, o[1] + u[1] * ta + v[1] * tb, o[2] + u[2] * ta + v[2] * tb).normalize();
}
function cubeUV(f, a, b) {
  const inner = (CELL_PX - 2 * CELL_PAD) / CELL_PX;
  const cu = f % 3 + (CELL_PAD / CELL_PX + (a + 1) / 2 * inner);
  const cv = Math.floor(f / 3) + (CELL_PAD / CELL_PX + (b + 1) / 2 * inner);
  return [cu / 3, cv / 2];
}
function cubeSphere(r, n) {
  const pos = [];
  const nor = [];
  const uv = [];
  const idx = [];
  const d = new Vector3();
  for (let f = 0; f < 6; f++) {
    const base = pos.length / 3;
    for (let j = 0; j <= n; j++) {
      for (let i = 0; i <= n; i++) {
        const a = i / n * 2 - 1;
        const b = j / n * 2 - 1;
        cubeDir(f, a, b, d);
        pos.push(d.x * r, d.y * r, d.z * r);
        nor.push(d.x, d.y, d.z);
        uv.push(...cubeUV(f, a, b));
      }
    }
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const k = base + j * (n + 1) + i;
        idx.push(k, k + 1, k + n + 2, k, k + n + 2, k + n + 1);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("normal", new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(idx);
  return g;
}
const TEX = /* @__PURE__ */ new Map();
function planetTex(key, col, alpha) {
  const hit = TEX.get(key);
  if (hit) return hit;
  const W = CELL_PX * 3;
  const H = CELL_PX * 2;
  const data = new Uint8Array(W * H * 4);
  const inner = CELL_PX - 2 * CELL_PAD;
  const d = new Vector3();
  for (let f = 0; f < 6; f++) {
    const ox = f % 3 * CELL_PX;
    const oy = Math.floor(f / 3) * CELL_PX;
    for (let j = 0; j < CELL_PX; j++) {
      for (let i = 0; i < CELL_PX; i++) {
        const a = Math.max(-1.15, Math.min(1.15, (i + 0.5 - CELL_PAD) / inner * 2 - 1));
        const b = Math.max(-1.15, Math.min(1.15, (j + 0.5 - CELL_PAD) / inner * 2 - 1));
        cubeDir(f, a, b, d);
        const c = col(d.x, d.y, d.z);
        const k = ((oy + j) * W + ox + i) * 4;
        data[k] = Math.round(Math.min(1, Math.max(0, c[0])) * 255);
        data[k + 1] = Math.round(Math.min(1, Math.max(0, c[1])) * 255);
        data[k + 2] = Math.round(Math.min(1, Math.max(0, c[2])) * 255);
        data[k + 3] = alpha ? Math.round(Math.min(1, Math.max(0, alpha(d.x, d.y, d.z))) * 255) : 255;
      }
    }
  }
  const t = new DataTexture(data, W, H, RGBAFormat);
  t.colorSpace = SRGBColorSpace;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  TEX.set(key, t);
  return t;
}
const planet = {
  desc: "Planet / moon / sun for solar systems (display scale, not true scale): cube-mapped 768 x 512 painted surfaces (no pole pinch: bands, continents, craters, storms); Saturn and Uranus rings (unlit, banded, translucent); Earth with a separate translucent cloud sphere; the sun is fully emissive with a ragged additive corona and casts no shadow. Part `tilt` holds the axial tilt, part `spin` turns (state spin); a name plate on a thin stem rising from the north pole (part `nameplate`, state nameplate) at the label anchor. Radii: moon 0.033, mercury 0.045, mars 0.064, venus 0.114, earth 0.12, neptune 0.165, uranus 0.17, saturn 0.25, jupiter 0.3, sun 0.5 m (param r overrides)",
  category: "space",
  tags: ["planet", "solar system", "earth", "mars", "jupiter", "saturn", "sun", "moon", "planetarium", "space"],
  variants: ["earth", "mercury", "venus", "mars", "jupiter", "saturn", "uranus", "neptune", "moon", "sun"],
  anchors: ["spin", "tilt", "label", "center"],
  params: { r: "planet radius in metres (default per planet)" },
  budget: "medium",
  ao: false,
  heroScale: 1,
  states: {
    spin: {
      desc: "rotation about the tilted axis, radians",
      default: 0,
      apply: (obj, v) => {
        const s = obj.getObjectByName("spin");
        if (s) s.rotation.y = Number(v);
      }
    },
    nameplate: { desc: "name plate above the planet visible", default: true, apply: (obj, v) => show(obj, "nameplate", !!v) }
  },
  gallery: Object.fromEntries(["mercury", "venus", "mars", "jupiter", "saturn", "uranus", "neptune", "moon", "sun"].map((p) => [p, { variant: p }])),
  build(c) {
    const id = c.variant;
    const P = PLANETS[id] ?? PLANETS.earth;
    const r = Number(c.param("r", P.r));
    const seed = c.seed;
    const tl = c.b.part("tilt", { p: [0, r, 0], r: [0, 0, P.tilt] });
    const sp = tl.part("spin");
    c.b.mark("center", [0, r, 0]);
    const tex = planetTex(`${id}|${seed}`, (x, y, z) => P.col(x, y, z, seed));
    const N = 22;
    if (id === "sun") {
      const m = new MeshStandardMaterial({ color: 0, emissive: 16777215, emissiveMap: tex, emissiveIntensity: 0.95, roughness: 1, metalness: 0 });
      noShadow(sp.mesh("surface", cubeSphere(r, 18), m));
      const shells = [];
      [[1.05, 0.05, 0.22], [1.13, 0.11, 0.06], [1.24, 0.18, -0.05]].forEach(([k, amp, st], i) => {
        const g = sphere(r * k, 32, 18);
        deform(g, (q) => {
          const n = fbm(q.x * 5 / r, q.y * 5 / r, q.z * 5 / r, seed + i, 3);
          q.multiplyScalar(1 + amp * (n - 0.5) * 2);
        });
        shells.push([g, st]);
      });
      shells.forEach(([g, st], i) => fxMesh(tl, `corona${i}`, [[g]], addGlow(16754736, st)));
    } else {
      const m = new MeshStandardMaterial({ map: tex, roughness: id === "earth" ? 0.55 : 0.85, metalness: 0 });
      sp.mesh("surface", cubeSphere(r, id === "earth" ? 19 : P.rings ? 18 : N), m);
      if (id === "earth") {
        const ct = planetTex(
          `earthClouds|${seed}`,
          () => [1, 1, 1],
          (x, y, z) => {
            const w = 0.5 * (fbm(x * 3, y * 3, z * 3, seed + 60, 3) - 0.5);
            return smooth(0.52, 0.7, fbm(x * 2.6 + w, y * 5, z * 2.6 + w, seed + 50, 6)) * (1 - 0.8 * smooth(0.75, 0.92, Math.abs(y)));
          }
        );
        const cm = new MeshStandardMaterial({ color: 16777215, alphaMap: ct, transparent: true, opacity: 0.8, depthWrite: false, roughness: 0.9, metalness: 0 });
        cm.map = ct;
        noShadow(sp.mesh("clouds", cubeSphere(r * 1.015, 13), cm));
      }
    }
    if (P.rings) {
      const [a0, a1] = P.rings;
      const uranus = id === "uranus";
      const rg = new RingGeometry(r * a0, r * a1, 72, uranus ? 18 : 16).rotateX(-PI / 2);
      rg.deleteAttribute("uv");
      const ru = (x, z) => (Math.hypot(x, z) / r - a0) / (a1 - a0);
      paint(rg, (x, _y, z) => {
        const u = ru(x, z);
        if (uranus) return 7310488;
        const n = 0.88 + 0.12 * Math.sin(u * 60);
        return new Color(u < 0.22 ? 10127984 : u < 0.6 ? 15654060 : 13810828).multiplyScalar(n).getHex();
      });
      fxMesh(tl, "rings", [[rg]], addGlow(16777215, 1.2), (x, _y, z) => {
        const u = ru(x, z);
        if (uranus) return [0.12, 0.45, 0.94].some((c0) => Math.abs(u - c0) < 0.05) ? 0.9 : 0;
        return u > 0.62 && u < 0.68 ? 0.12 : u < 0.22 ? 0.45 : u < 0.62 ? 1 : 0.8;
      });
    }
    const top = id === "sun" ? r * 1.2 : P.rings ? Math.max(r, r * P.rings[1] * Math.abs(Math.sin(P.tilt))) : r;
    const lh = Math.max(0.016, Math.min(0.18, r * (id === "sun" ? 0.36 : 0.3)));
    const ly = r + top + r * 0.25 + 0.02 + lh / 2;
    c.b.mark("label", [0, ly, 0]);
    const np = c.b.part("nameplate", { p: [0, ly, 0] });
    const lt = Math.max(3e-3, lh * 0.08);
    const lw = lh * (1.2 + 0.5 * P.name.length);
    labelPlate(np, { w: lw, h: lh, t: lt, text: P.name, bg: "#10162a", fg: "#e8eefc", plate: "metal.brushed", name: "nameLabel" });
    const bz = Math.max(15e-4, lh * 0.06);
    for (const zf of [18e-4, -lt - 18e-4]) {
      for (const sy of [-1, 1]) np.add(box(lw + 8e-3, bz, 36e-4), "metal.brushed", { p: [0, sy * (lh / 2 + 4e-3 - bz / 2), zf] });
      for (const sx of [-1, 1]) np.add(box(bz, lh + 8e-3, 36e-4), "metal.brushed", { p: [sx * (lw / 2 + 4e-3 - bz / 2), 0, zf] });
    }
    labelPlate(np.at({ p: [0, 0, -lt], r: [0, PI, 0] }), { w: lw, h: lh, text: P.name, bg: "#10162a", fg: "#e8eefc", plate: false, name: "nameLabelBack" });
    const sr = Math.max(22e-4, r * 0.025);
    np.add(rod([0, 2 * r - ly - 3e-3, -sr], [0, -lh / 2 - 2e-3, -sr], sr, sr, 8), "metal.brushed");
    np.add(cyl(sr * 2.4, sr * 1.5, 12), "metal.brushed", { p: [0, 2 * r - ly - 4e-3 * (r / 0.1), -sr] });
  }
};
const CONST = [
  {
    id: "orion",
    az: 0,
    el: 32,
    stars: [[-4, 9, 1.4, "betelgeuse"], [4, 8, 1, "bellatrix"], [-1.4, 0, 1], [0, 0.4, 1], [1.4, 0.9, 1], [-3, -8, 1], [4.5, -8.5, 1.4, "rigel"], [0, 13, 0.7]],
    lines: [[0, 7], [7, 1], [0, 2], [1, 4], [2, 3], [3, 4], [2, 5], [4, 6]]
  },
  {
    id: "leo",
    az: 62,
    el: 42,
    stars: [[0, 0, 1.3, "regulus"], [1, 4.5, 0.8], [0, 8, 1], [-2, 11, 0.8], [-5, 12, 0.7], [-6, 9.5, 0.8], [-25, 2, 1, "denebola"], [-17, 6, 0.9], [-17, 1, 0.8]],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [2, 7], [7, 6], [6, 8], [8, 0]]
  },
  {
    id: "scorpius",
    az: -60,
    el: 30,
    stars: [[0, 0, 1.4, "antares"], [2, 1.5, 0.8], [5, 4, 0.9], [6, 7, 0.8], [-1.5, -2.5, 0.8], [-3, -7, 0.9], [-3, -11, 0.8], [-3, -15, 0.8], [-1, -18, 0.8], [3, -20, 0.9], [7, -20, 0.8], [8.5, -17, 1, "shaula"]],
    lines: [[3, 2], [2, 1], [1, 0], [0, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 9], [9, 10], [10, 11]]
  },
  {
    id: "crux",
    az: -115,
    el: 24,
    stars: [[0, 3, 1.1, "gacrux"], [0, -3, 1.3, "acrux"], [-2.5, 0.5, 1], [2.5, 0, 0.8]],
    lines: [[0, 1], [2, 3]]
  },
  {
    id: "cygnus",
    az: 125,
    el: 40,
    stars: [[0, 10, 1.3, "deneb"], [0, 3, 1], [0, -12, 0.9, "albireo"], [-7, 2, 0.9], [7, 5, 0.9]],
    lines: [[0, 1], [1, 2], [3, 1], [1, 4]]
  },
  {
    id: "lyra",
    az: 95,
    el: 66,
    stars: [[0, 4, 1.4, "vega"], [1.5, 1.5, 0.7], [3, -2, 0.8], [1, -3.5, 0.8], [-0.5, 0, 0.7]],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 1]]
  },
  {
    id: "cassiopeia",
    az: -145,
    el: 58,
    stars: [[-8, 1, 1], [-4, -2.5, 1], [0, 0, 1.1], [4, -3.5, 0.9], [8, 0.5, 0.9]],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4]]
  },
  {
    id: "bigDipper",
    az: 180,
    el: 42,
    stars: [[11, 1, 1.1, "dubhe"], [11, -4.5, 1, "merak"], [3.5, -6, 0.9], [2, -1.5, 0.8], [-2.5, 0, 1], [-6.5, 1.5, 1, "mizar"], [-12, -1.5, 1, "alkaid"]],
    lines: [[0, 1], [1, 2], [2, 3], [3, 0], [3, 4], [4, 5], [5, 6]]
  }
];
const CONST_IDS = CONST.map((k) => k.id);
const starField = {
  desc: `Planetarium star dome around the origin (stand the viewer at the origin), radius 4 m (param R): ~220 background stars (1-2.5 cm with additive glow) plus 8 constellations (${CONST_IDS.join(", ")}) with bright 3-5 cm glowing stars (parts \`<id>Stars\`), 12 mm cyan line rods at 0.8 opacity (parts \`<id>Lines\`), name plates with 9 cm letters (parts \`<id>Name\`, shown for the highlighted constellation or with state labels), centre anchors \`<id>\` and \`<id>Label\`; every constellation star is star0..starN (and bright ones by name, e.g. betelgeuse, vega); states lines, labels and highlight (amber, 2x brighter)`,
  category: "space",
  tags: ["stars", "constellation", "planetarium", "sky", "night", "astronomy", "dome", "space"],
  anchors: ["star0", "orion", "orionLabel", "bigDipper", "vega"],
  params: { R: "dome radius in metres (default 4)", count: "background stars (default 220)", dome: "dark sky backdrop behind the stars (default true)" },
  budget: "large",
  ao: false,
  states: {
    dome: { desc: "dark night-sky backdrop (part `sky`, inner faces only, stops at the horizon)", default: true, apply: (obj, v) => show(obj, "sky", !!v) },
    lines: { desc: "constellation lines visible", default: true, apply: (obj, v) => CONST_IDS.forEach((id) => show(obj, `${id}Lines`, !!v)) },
    labels: {
      desc: "all constellation name plates visible (the highlighted one always shows)",
      default: false,
      apply: (obj, v) => {
        const h = obj.userData._c313hl;
        CONST_IDS.forEach((id) => show(obj, `${id}Name`, !!v || id === h));
        obj.userData._c313labels = !!v;
      }
    },
    highlight: {
      desc: "constellation shown amber and 2x brighter with its name plate (none = all cyan)",
      default: "none",
      values: ["none", ...CONST_IDS],
      apply: (obj, v) => {
        obj.userData._c313hl = v;
        CONST_IDS.forEach((id) => {
          const on = id === v;
          setPartMat(obj, `${id}Lines`, on ? unlit(16756784, 1) : unlit(5232895, 0.8));
          setPartMat(obj, `${id}Stars`, on ? addGlow(16760928, 1.6) : unlit(16777215, 1));
          setPartMat(obj, `${id}Halo`, on ? addGlow(16752688, 0.7) : addGlow(10471679, 0.3));
          show(obj, `${id}Name`, on || !!obj.userData._c313labels);
        });
      }
    }
  },
  gallery: { highlight: { state: { highlight: "orion" } } },
  build(c) {
    const b = c.b;
    const R = Number(c.param("R", 4));
    const k = R / 4;
    const dirOf = (az, el) => {
      const a = az * PI / 180;
      const e = el * PI / 180;
      return [Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)];
    };
    const white = unlit(16777215);
    const warm = unlit(16767392);
    const blue = unlit(12900607);
    const rnd = c.rnd;
    const count = Number(c.param("count", 220));
    if (c.param("dome", true)) {
      const skyG = new SphereGeometry(R * 1.04, 40, 14, 0, TAU, 0, PI / 2);
      skyG.deleteAttribute("uv");
      const skyM = M(461598, "matte").clone();
      skyM.side = BackSide;
      c.b.part("sky").add(skyG, skyM);
    }
    const bgHalo = addGlow(9417983, 0.25);
    for (let i = 0; i < count; i++) {
      const el = Math.asin(0.1 + rnd() * 0.9) * 180 / PI;
      const az = rnd() * 360;
      const d = dirOf(az, el);
      const s = k * (5e-3 + rnd() * rnd() * 8e-3);
      const q = rnd();
      const p = [d[0] * R, d[1] * R, d[2] * R];
      b.add(new OctahedronGeometry(s, 0), q < 0.6 ? white : q < 0.8 ? warm : blue, { p, r: [rnd(), rnd(), 0] });
      if (s > k * 8e-3) b.add(new OctahedronGeometry(s * 2.4, 1), bgHalo, { p });
    }
    let n = 0;
    for (const K of CONST) {
      const pos = [];
      const st = b.part(`${K.id}Stars`);
      const halo = b.part(`${K.id}Halo`);
      for (const [dx, dy, sz, name] of K.stars) {
        const el = K.el + dy;
        const az = K.az - dx / Math.cos(K.el * PI / 180);
        const d = dirOf(az, el);
        const p = [d[0] * R, d[1] * R, d[2] * R];
        pos.push(p);
        st.add(sphere(k * 0.016 * sz, 10, 6), sz > 1.2 ? name === "betelgeuse" || name === "antares" ? warm : blue : white, { p });
        halo.add(sphere(k * 0.04 * sz, 10, 6), addGlow(10471679, 0.3), { p });
        const inward = aim([-d[0], -d[1], -d[2]]);
        b.mark(`star${n++}`, p, inward);
        if (name) b.mark(name, p, inward);
      }
      const lp = b.part(`${K.id}Lines`);
      for (const [i0, i1] of K.lines) {
        const a = pos[i0];
        const e = pos[i1];
        const L = Math.hypot(e[0] - a[0], e[1] - a[1], e[2] - a[2]);
        const g0 = Math.min(0.4, k * 0.05 / L);
        const A = [a[0] + (e[0] - a[0]) * g0, a[1] + (e[1] - a[1]) * g0, a[2] + (e[2] - a[2]) * g0];
        const E = [e[0] + (a[0] - e[0]) * g0, e[1] + (a[1] - e[1]) * g0, e[2] + (a[2] - e[2]) * g0];
        lp.add(rod(A, E, k * 6e-3, k * 6e-3, 6), unlit(5232895, 0.8));
      }
      const cd = dirOf(K.az, K.el);
      b.mark(K.id, [cd[0] * R * 0.98, cd[1] * R * 0.98, cd[2] * R * 0.98], aim([-cd[0], -cd[1], -cd[2]]));
      const ld = dirOf(K.az, K.el - 14);
      const lpos = [ld[0] * R * 0.97, ld[1] * R * 0.97, ld[2] * R * 0.97];
      const lrot = aim([-ld[0], 0, -ld[2]]);
      b.mark(`${K.id}Label`, lpos, aim([-ld[0], -ld[1], -ld[2]]));
      const nm = b.part(`${K.id}Name`, { p: lpos, r: lrot });
      const text = K.id === "bigDipper" ? "BIG DIPPER" : K.id.toUpperCase();
      labelPlate(nm, { w: k * 0.95, h: k * 0.21, text, bg: "#0b1530", fg: "#ffd27a", plate: false, name: `${K.id}NameLabel` });
      nm.p.g.visible = false;
    }
  }
};
const spaceStation = {
  desc: "Space station exterior, ~9 m model (floats; lowest point on y = 0): white core module, node with windows and a comms dish, service module with engines, truss with four blue solar wings and radiators; docking port at the +Z end with a ring, petals, guide lights (part `guideLights`) and a docking target. `port` = docking point (+Z out), `approach` = 4 m out on the approach line",
  category: "space",
  tags: ["space station", "docking", "iss", "orbit", "solar panel", "port", "space"],
  slots: { hull: "paint.white", trim: "metal.brushed", dark: "metal.dark", accent: "paint.primary", gold: "metal.gold" },
  anchors: ["port", "approach", "guideLights", "dish"],
  budget: "large",
  heroScale: 1,
  states: {
    lights: {
      desc: "docking guide lights: off, ready (green) or warn (red: guide lights turn red, red warning beacons with halos light up on the truss ends, node, dish and service module, red strobe ring round the port)",
      default: "ready",
      values: ["off", "ready", "warn"],
      apply: (obj, v) => {
        show(obj, "guideLights", v !== "off");
        setPartMat(obj, "guideLights", v === "warn" ? "glow.bad" : "glow.ok");
        show(obj, "warnLights", v === "warn");
      }
    }
  },
  gallery: { warn: { state: { lights: "warn" } } },
  build(c) {
    const b = c.b;
    const y0 = 0.8;
    const hull = c.m("hull");
    const trim = c.m("trim");
    const dark = c.m("dark");
    const alongZ = (g) => g.rotateX(PI / 2);
    b.add(alongZ(lathe([[0, -1.6], [0.5, -1.6], [0.6, -1.5], [0.6, 1.5], [0.5, 1.6], [0, 1.6]], 36, 40)), hull, { p: [0, y0, 0] });
    for (const z of [-1, 0, 1]) b.add(torus(0.61, 0.025, 8, 40), trim, { p: [0, y0, z] });
    b.add(alongZ(lathe([[0.604, 0.4], [0.606, 0.41], [0.606, 0.69], [0.604, 0.7]], 36, 40)), c.m("accent"), { p: [0, y0, 0] });
    for (let i = 0; i < 6; i++) {
      const a = i * PI / 3 + PI / 6;
      b.add(rbox(0.24, 0.5, 0.02, 8e-3), trim, { p: [Math.cos(a) * 0.605, y0 + Math.sin(a) * 0.605, -0.5 + i % 2 * 1.1], r: [0, 0, a + PI / 2] });
    }
    b.add(sphere(0.72, 28, 18), hull, { p: [0, y0, 2.1] });
    for (const a of [-0.9, 0, 0.9]) {
      const d = [Math.sin(a), 0.35, Math.cos(a) * 0.3];
      const l = Math.hypot(...d);
      const p = [d[0] / l * 0.72, y0 + d[1] / l * 0.72, 2.1 + d[2] / l * 0.72];
      b.at({ p, r: aim([d[0], d[1], d[2]]) }).add(faceZ(cyl(0.09, 0.02, 16)), trim).add(faceZ(cyl(0.07, 0.026, 16)), "glow.warm");
    }
    b.add(alongZ(lathe([[0.34, 0], [0.34, 0.55]], 28, 40)), trim, { p: [0, y0, 2.7] });
    b.add(torus(0.38, 0.06, 10, 36), dark, { p: [0, y0, 3.25] });
    b.add(faceZ(cyl(0.33, 0.03, 28)), dark, { p: [0, y0, 3.2] });
    for (const a of [0, PI / 2]) b.add(cbox(0.5, 0.04, 0.02), "ink", { p: [0, y0, 3.24], r: [0, 0, a] });
    for (let i = 0; i < 3; i++) {
      const a = PI / 2 + i * TAU / 3;
      b.add(rbox(0.16, 0.05, 0.22, 0.015), c.m("accent"), { p: [Math.cos(a) * 0.42, y0 + Math.sin(a) * 0.42, 3.33], r: [0, 0, a + PI / 2] });
    }
    const gl = b.part("guideLights", { p: [0, y0, 3.31] });
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * TAU + PI / 8;
      gl.add(sphere(0.035, 8, 6), "glow.ok", { p: [Math.cos(a) * 0.38, Math.sin(a) * 0.38, 0] });
    }
    for (const sx of [-1, 1]) gl.add(cbox(0.03, 0.03, 0.14), "glow.ok", { p: [sx * 0.35, 0, -0.36] });
    b.add(rod([0, y0 + 0.6, 2.3], [0, y0 + 0.95, 2.9], 0.03, 0.03, 8), trim);
    b.add(rbox(0.3, 0.3, 0.02, 0.01), hull, { p: [0, y0 + 0.95, 2.92] });
    b.add(cbox(0.24, 0.025, 0.01), "ink", { p: [0, y0 + 0.95, 2.935] });
    b.add(cbox(0.025, 0.24, 0.01), "ink", { p: [0, y0 + 0.95, 2.935] });
    b.add(rod([0, y0 + 0.95, 2.935], [0, y0 + 0.95, 3.08], 0.012, 0.012, 8), "ink");
    b.mark("port", [0, y0, 3.28]);
    b.mark("approach", [0, y0, 7.28]);
    b.add(alongZ(lathe([[0, 0], [0.5, 0], [0.7, 0.1], [0.7, 0.9], [0.6, 1], [0, 1]], 36, 40)), c.m("gold"), { p: [0, y0, -2.6] });
    for (const x of [-0.28, 0.28]) b.add(alongZ(lathe([[0.07, -0.06], [0.22, -0.4], [0.24, -0.38], [0.12, -0.05], [0.08, 0]], 20, 40)), dark, { p: [x, y0, -2.6] });
    for (let i = 0; i < 4; i++) {
      const a = i * PI / 2 + PI / 4;
      b.add(rbox(0.12, 0.12, 0.16, 0.02), dark, { p: [Math.cos(a) * 0.74, y0 + Math.sin(a) * 0.74, -2.1] });
    }
    const yt = y0 + 0.78;
    const zt = -0.3;
    const T = 3.3;
    for (const [dy, dz] of [[-0.14, -0.14], [-0.14, 0.14], [0.14, -0.14], [0.14, 0.14]]) b.add(rod([-T, yt + dy, zt + dz], [T, yt + dy, zt + dz], 0.024, 0.024, 6), trim);
    for (let x = -T; x < T - 0.01; x += 0.55) {
      const x1 = Math.min(T, x + 0.55);
      for (const dz of [-0.14, 0.14]) b.add(rod([x, yt - 0.13, zt + dz], [x1, yt + 0.13, zt + dz], 0.012, 0.012, 5), trim);
      b.add(rbox(0.04, 0.32, 0.32, 0.01), dark, { p: [x, yt, zt] });
    }
    b.add(rbox(0.04, 0.32, 0.32, 0.01), dark, { p: [T, yt, zt] });
    for (const x of [-0.3, 0.3]) b.add(rod([x, y0 + 0.5, zt], [x, yt - 0.14, zt], 0.04, 0.04, 8), trim);
    const cellA = CELL();
    const cellB = M(2373754, "gloss");
    const WW = 2;
    const WH = 0.82;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        const cx = sx * (T - WW / 2 - 0.15);
        const cyw = yt + sy * (WH / 2 + 0.2);
        b.add(rbox(WW + 0.04, WH + 0.04, 0.024, 8e-3), c.m("gold"), { p: [cx, cyw, zt] });
        const nx = 8;
        const ny = 3;
        for (let i = 0; i < nx; i++) {
          for (let j = 0; j < ny; j++) {
            b.add(box(WW / nx - 0.018, WH / ny - 0.018, 0.03), (i + j) % 2 ? cellA : cellB, { p: [cx - WW / 2 + (i + 0.5) * (WW / nx), cyw - WH / 2 + (j + 0.5) * (WH / ny), zt] });
          }
        }
        b.add(rod([cx, yt + sy * 0.16, zt], [cx, cyw - sy * (WH / 2 + 0.02), zt], 0.03, 0.03, 8), trim);
      }
      b.add(rbox(0.16, 0.36, 0.36, 0.02), dark, { p: [sx * (T - WW / 2 - 0.15), yt, zt] });
      b.add(rbox(0.5, 0.025, 1.1, 0.01), hull, { p: [sx * 0.95, yt, zt - 0.75] });
      for (let i = 0; i < 4; i++) b.add(cbox(0.012, 0.03, 1.08), trim, { p: [sx * 0.95 - 0.18 + i * 0.12, yt, zt - 0.75] });
      b.add(rod([sx * 0.95, yt, zt - 0.14], [sx * 0.95, yt, zt - 0.2], 0.02, 0.02, 6), trim);
    }
    const wl = b.part("warnLights");
    wl.p.g.visible = false;
    const beacons = [[-T, yt + 0.2, zt], [T, yt + 0.2, zt], [0, y0 + 0.74, 2.1], [0, y0 + 0.72, -2.1], [0, y0 - 0.72, -2.1], [0.32, y0 + 0.7, 2.35]];
    for (const p of beacons) {
      wl.add(cyl(0.05, 0.05, 10), dark, { p: [p[0], p[1] - 0.06, p[2]] });
      wl.add(sphere(0.06, 12, 8), "glow.bad", { p });
    }
    fxMesh(wl, "warnHalo", beacons.map((p) => [sphere(0.2, 14, 10), { p }]), addGlow(16722458, 0.25));
    wl.add(torus(0.47, 0.03, 6, 36), "glow.bad", { p: [0, y0, 3.27] });
    fxMesh(wl, "warnRing", [[torus(0.47, 0.09, 8, 36), { p: [0, y0, 3.27] }]], addGlow(16722458, 0.2));
    b.add(rod([0.3, y0 + 0.62, 2.1], [0.45, y0 + 1.05, 2.1], 0.025, 0.025, 8), trim);
    b.add(lathe([[0.01, 0], [0.12, 0.02], [0.22, 0.07], [0.225, 0.08], [0.12, 0.035], [0, 0.015]], 24, 50), hull, { p: [0.45, y0 + 1.05, 2.1], r: [0.5, 0, -0.4] });
    b.mark("dish", [0.45, y0 + 1.1, 2.1]);
  }
};
const turret = {
  desc: "Two-handle defence turret, 1.4 m: pedestal, yaw turntable (part `yaw`, rotation.y), yoke and pitching gun body (part `pitch`, rotation.x) with twin barrels, glowing charge coils (part `coils`) and muzzle brakes; rear handlebar with two rubber grips (gripL / gripR, ~1 m high), ring sight; muzzle / aim at the barrel tips (+Z)",
  category: "space",
  tags: ["turret", "cannon", "gun", "defense", "planet", "blaster", "mounted", "weapon", "sci-fi"],
  slots: { body: "paint.primary", base: "metal.dark", barrel: "metal.dark", grip: "rubber.grip", glow: "glow.interact" },
  anchors: ["yaw", "pitch", "gripL", "gripR", "muzzle", "aim", "coils"],
  heroScale: 1,
  states: {
    yaw: {
      desc: "turntable yaw, radians",
      default: 0,
      range: [-PI, PI],
      apply: (obj, v) => {
        const y = obj.getObjectByName("yaw");
        if (y) y.rotation.y = Number(v);
      }
    },
    pitch: {
      desc: "barrel elevation, radians (+ = up)",
      default: 0.12,
      range: [-0.25, 0.9],
      apply: (obj, v) => {
        const p = obj.getObjectByName("pitch");
        if (p) p.rotation.x = -Number(v);
      }
    },
    charge: {
      desc: "charge coils: cyan below 0.7, hot orange above",
      default: 0.3,
      range: [0, 1],
      apply: (obj, v) => setPartMat(obj, "coils", Number(v) > 0.7 ? "glow.hot" : "glow.interact")
    }
  },
  gallery: { aimed: { state: { yaw: 0.6, pitch: 0.5, charge: 1 } } },
  build(c) {
    const b = c.b;
    const body = c.m("body");
    const base = c.m("base");
    b.add(lathe([[0, 0], [0.42, 0], [0.42, 0.05], [0.3, 0.08], [0.16, 0.18], [0.13, 0.6], [0.16, 0.66], [0.16, 0.72], [0, 0.72]], 32, 40), base);
    b.add(lathe([[0.421, 0.012], [0.424, 0.014], [0.424, 0.04], [0.421, 0.042]], 32, 40), HAZ());
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * TAU;
      b.add(cyl(0.016, 0.02, 6), "metal.steel", { p: [Math.cos(a) * 0.36, 0.05, Math.sin(a) * 0.36] });
    }
    const yaw = b.part("yaw", { p: [0, 0.72, 0] });
    yaw.add(lathe([[0, 0], [0.3, 0], [0.31, 0.01], [0.31, 0.05], [0.29, 0.06], [0, 0.06]], 32, 40), body);
    for (const s of [-1, 1]) {
      yaw.add(rbox(0.06, 0.4, 0.22, 0.02), body, { p: [s * 0.24, 0.24, 0] });
      yaw.add(faceZ(cyl(0.06, 0.08, 20)).rotateY(PI / 2), base, { p: [s * 0.24 - s * 0.04 + s * 0.04, 0.36, 0] });
    }
    const pitch = yaw.part("pitch", { p: [0, 0.36, 0] });
    pitch.add(cyl(0.035, 0.42, 14).rotateZ(PI / 2), "metal.brushed", { p: [0.21, 0, 0] });
    pitch.add(rbox(0.36, 0.26, 0.62, 0.04), body, { p: [0, 0.02, 0.04] });
    pitch.add(rbox(0.3, 0.04, 0.46, 0.015), base, { p: [0, 0.16, 0.04] });
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) pitch.add(cbox(6e-3, 0.14, 0.02), "ink", { p: [s * 0.181, 0.02, -0.12 + i * 0.05] });
    hazard(pitch, 0.24, 0.03, [0, 0.06, 0.352]);
    const coils = pitch.part("coils");
    for (const x of [-0.08, 0.08]) {
      pitch.add(rod([x, -0.03, 0.34], [x, -0.03, 0.62], 0.052, 0.052, 16), body);
      pitch.add(rod([x, -0.03, 0.6], [x, -0.03, 1.14], 0.034, 0.03, 14), c.m("barrel"));
      for (const z of [0.7, 0.8, 0.9]) coils.add(torus(0.04, 8e-3, 6, 18), c.m("glow"), { p: [x, -0.03, z] });
      pitch.add(lathe([[0.04, 0], [0.042, 4e-3], [0.042, 0.07], [0.034, 0.075], [0.028, 0.075]], 14, 40).rotateX(PI / 2), c.m("barrel"), { p: [x, -0.03, 1.12] });
      for (const s of [-1, 1]) pitch.add(cbox(0.012, 0.03, 0.04), "ink", { p: [x + s * 0.04, -0.03, 1.16] });
    }
    pitch.mark("muzzle", [0, -0.03, 1.2]);
    pitch.mark("aim", [0, -0.03, 1.2]);
    pitch.add(rod([0, 0.18, -0.05], [0, 0.26, -0.05], 0.01, 0.01, 8), base);
    pitch.add(torus(0.045, 6e-3, 6, 24), "glow.interact", { p: [0, 0.3, -0.05] });
    pitch.add(cbox(0.08, 4e-3, 4e-3), "glow.interact", { p: [0, 0.3, -0.05] });
    for (const x of [-0.12, 0.12]) pitch.add(rod([x, 0, -0.26], [x, 0, -0.42], 0.018, 0.018, 10), "metal.brushed");
    pitch.add(sweep([[-0.27, 0, -0.42], [-0.2, 0, -0.43], [0.2, 0, -0.43], [0.27, 0, -0.42]], 0.018, { seg: 16, radial: 10 }), "metal.brushed");
    for (const [s, name] of [[-1, "gripL"], [1, "gripR"]]) {
      handle(pitch.at({ p: [s * 0.28, -0.17, -0.42] }), { type: "wrapped", len: 0.17, r: 0.018, look: base, accent: c.m("grip"), anchor: name, forward: [0, 0, 1] });
      pitch.add(cyl(0.012, 0.014, 12), "paint.accent", { p: [s * 0.28, 0, -0.42] });
    }
  }
};
function consoleBody(b, o) {
  const { w } = o;
  const D = 0.55;
  b.add(rbox(w - 0.04, 0.06, 0.48, 0.01), "rubber.black", { p: [0, 0.03, -0.02] });
  b.add(tint(rbox(w, 0.74, D, 0.02), (_x, y) => 0.55 + 0.45 * smooth(-0.37, -0.12, y)), o.body, { p: [0, 0.43, 0] });
  const seamRect = (f2, pw, ph, screws = true) => {
    for (const s of [-1, 1]) {
      f2.add(box(pw, 4e-3, 2e-3), "ink", { p: [0, s * ph / 2, 0] });
      f2.add(box(4e-3, ph, 2e-3), "ink", { p: [s * pw / 2, 0, 0] });
    }
    if (screws) for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) f2.add(faceZ(cyl(6e-3, 3e-3, 6)), "metal.steel", { p: [sx * (pw / 2 - 0.025), sy * (ph / 2 - 0.025), -5e-4] });
  };
  if (o.front === "door") {
    b.add(rbox(w - 0.03, 0.09, 0.012, 4e-3), GUN(), { p: [0, 0.11, D / 2 + 4e-3] });
    b.add(rbox(w - 0.1, 0.52, 4e-3, 2e-3), "ink", { p: [0, 0.43, D / 2 + 1e-3] });
    b.add(tint(rbox(w - 0.116, 0.504, 0.01, 4e-3), (_x, y) => 0.8 + 0.2 * smooth(-0.25, -0.05, y)), o.body, { p: [0, 0.43, D / 2 + 5e-3] });
    for (let i = 0; i < 6; i++) b.add(cbox(w * 0.42, 9e-3, 4e-3), "ink", { p: [0, 0.23 + i * 0.022, D / 2 + 0.0105] });
    b.add(rbox(0.12, 0.022, 0.016, 6e-3), o.trim, { p: [0, 0.6, D / 2 + 0.016] });
    for (const sx of [-1, 1]) for (const sy of [0.2, 0.66]) b.add(faceZ(cyl(6e-3, 3e-3, 6)), "metal.steel", { p: [sx * (w / 2 - 0.08), sy, D / 2 + 0.01] });
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) b.add(cbox(6e-3, 0.012, D * 0.4), "ink", { p: [s * (w / 2 + 15e-4), 0.5 + i * 0.03, -0.04] });
  } else {
    b.add(rbox(w * 0.56, 0.5, 0.012, 4e-3), M(1843238, "satin"), { p: [0, 0.42, D / 2 - 4e-3] });
    b.add(rbox(w * 0.56 + 0.03, 0.03, 0.03, 8e-3), o.trim, { p: [0, 0.685, D / 2 + 6e-3] });
    b.add(rod([-w * 0.24, 0.16, D / 2 + 0.03], [w * 0.24, 0.16, D / 2 + 0.03], 0.014, 0.014, 10), o.trim);
    for (const s of [-1, 1]) b.add(rbox(0.04, 0.04, 0.04, 8e-3), o.trim, { p: [s * w * 0.24, 0.16, D / 2 + 0.012] });
    hazard(b, w - 0.04, 0.05, [0, 0.07, D / 2 + 5e-4]);
    for (const s of [-1, 1]) {
      seamRect(b.at({ p: [s * w * 0.39, 0.43, D / 2 + 5e-4] }), w * 0.16, 0.46, false);
      b.add(rbox(4e-3, 0.05, D - 0.06, 15e-4), o.accent ?? "paint.accent", { p: [s * (w / 2 + 12e-4), 0.74, 0] });
    }
  }
  for (const s of [-1, 1]) {
    const side = b.at({ p: [s * (w / 2 + 5e-4), 0.45, 0], r: [0, s * PI / 2, 0] });
    seamRect(side, D - 0.08, 0.56, o.front === "knee");
  }
  const back = b.at({ p: [0, 0.45, -D / 2 - 5e-4], r: [0, PI, 0] });
  for (const s of [-1, 1]) seamRect(back.at({ p: [s * w / 4, 0, 0] }), w / 2 - 0.05, 0.56, false);
  for (let i = 0; i < 5; i++) back.add(cbox(w * 0.3, 0.01, 4e-3), "ink", { p: [w / 4, -0.18 + i * 0.024, 1e-3] });
  b.add(rbox(w + 0.02, 0.03, o.deckD, 0.01), o.trim, { p: [0, 0.815, D / 2 - o.deckD / 2 + 0.06] });
  const pf = o.panelH;
  const pc = 0.83 + pf * 0.45 + 0.02;
  const ca = Math.cos(0.45);
  const sa = Math.sin(0.45);
  const topY = pc + pf / 2 * ca - 0.16 * sa * 0.5;
  const wedge = polyShape([[-0.27, 0.8], [0.06, 0.8], [-0.02 - pf / 2 * sa, topY - 0.01], [-0.27, topY - 0.03]]);
  b.add(ext(wedge, w - 0.03, 0.012, 2, 1, 40).rotateY(-PI / 2), o.body, { p: [0, 0, 0] });
  seamRect(b.at({ p: [0, (0.8 + topY) / 2, -0.2705 - 0.0115], r: [0, PI, 0] }), w - 0.1, topY - 0.86, false);
  const f = b.at({ p: [0, pc, -0.02], r: [-0.45, 0, 0] });
  f.add(rbox(w, o.panelH, 0.16, 0.03), o.body, { p: [0, 0, -0.08] });
  f.add(rbox(w - 0.06, o.panelH - 0.05, 0.01, 4e-3), o.panel, { p: [0, 0, 2e-3] });
  return f;
}
const sonarConsole = {
  desc: "Submarine sonar console, 0.9 x 1.3 m: cabinet with a sloped panel, round green scope (display mesh with UVs) with range rings, rotating sweep (part `sweep`, state sweep) and contacts, depth gauge, two handwheels (wheel0, wheel1), buttons and a large status label (3 cm letters); cabinet with door vents, dark kick plate, panel seams and screws",
  category: "space",
  tags: ["sonar", "submarine", "console", "radar", "scope", "gauge", "control", "station"],
  slots: { body: "paint.secondary", panel: "plastic.dark", trim: "metal.brushed", wheel: "paint.accent" },
  anchors: ["display", "wheel0", "wheel1", "needle", "label", "sweep"],
  heroScale: 1,
  states: {
    sweep: {
      desc: "sweep line angle, radians",
      default: 0.8,
      apply: (obj, v) => {
        const s = obj.getObjectByName("sweep");
        if (s) s.rotation.z = -Number(v);
      }
    },
    contacts: { desc: "contact blips visible", default: true, apply: (obj, v) => show(obj, "contacts", !!v) },
    depth: {
      desc: "depth gauge 0..1",
      default: 0.4,
      range: [0, 1],
      apply: (obj, v) => {
        const n = obj.getObjectByName("needle");
        if (n) n.rotation.z = dialAngle(Number(v));
      }
    }
  },
  build(c) {
    const b = c.b;
    const f = consoleBody(b, { w: 0.9, body: c.m("body"), panel: c.m("panel"), trim: c.m("trim"), deckD: 0.08, panelH: 0.56, front: "door" });
    const sx = -0.17;
    f.add(faceZ(lathe([[0.17, 0], [0.195, 0], [0.198, 4e-3], [0.198, 0.036], [0.18, 0.042], [0.172, 0.04], [0.172, 5e-3]], 32, 40)), c.m("trim"), { p: [sx, 0, 0] });
    f.mesh("display", new CircleGeometry(0.172, 48), M(801314, "screen"), { p: [sx, 0, 8e-3] });
    const scr = f.at({ p: [sx, 0, 95e-4] });
    for (const r of [0.055, 0.105, 0.155]) scr.add(torus(r, 18e-4, 3, 28), "glow.ok");
    scr.add(cbox(0.31, 2e-3, 1e-3), "glow.ok");
    scr.add(cbox(2e-3, 0.31, 1e-3), "glow.ok");
    const sw = f.part("sweep", { p: [sx, 0, 0.0115] });
    sw.add(box(6e-3, 0.166, 2e-3), "glow.ok", { p: [0, 0.083, 0] });
    for (let i = 1; i <= 3; i++) sw.add(box(3e-3, 0.16, 15e-4), M(2792026, "glow"), { p: [Math.sin(i * 0.09) * 0.08, Math.cos(i * 0.09) * 0.08, 0], r: [0, 0, -i * 0.09] });
    const ct = f.part("contacts", { p: [sx, 0, 0.011] });
    for (const [x, y] of [[0.07, 0.06], [-0.09, 0.1], [0.11, -0.05]]) ct.add(sphere(8e-3, 8, 6).scale(1, 1, 0.4), "glow.hot", { p: [x, y, 0] });
    dial(f.at({ p: [0.2, 0.09, 8e-3] }), { r: 0.065, rim: c.m("trim"), ticks: 6, zones: [[0.8, 1, "glow.bad"]], name: "needle" });
    for (let i = 0; i < 2; i++) {
      const p = [0.12 + i * 0.18, -0.13, 8e-3];
      knob(f.at({ p }), { r: 0.04, look: c.m("wheel"), skirt: c.m("trim"), name: `wheel${i}` });
    }
    for (let i = 0; i < 4; i++) button(f.at({ p: [-0.33 + i * 0.07, -0.235, 7e-3] }), { r: 0.011, look: i === 0 ? "paint.primary" : "plastic.white", name: `button${i}` });
    labelPlate(f.at({ p: [0.2, 0.205, 0.012] }), { w: 0.42, h: 0.086, text: "CONTACT 270", bg: "#0d2016", fg: "#7dffa8", plate: c.m("trim") });
  }
};
function flightDisplays(f, sfx, k, xl, xr, z, lite = false) {
  const col = (h) => unlit(new Color(h).multiplyScalar(k));
  const L = f.part(`hud${sfx}`, { p: [xl, 0.02, z] });
  const hz = L.part(`horizon${sfx}`);
  hz.add(new CircleGeometry(0.085, 28, 0, PI), col(3112928));
  hz.add(new CircleGeometry(0.085, 28, PI, PI), col(10117680));
  hz.add(box(0.17, 4e-3, 5e-4), col(16777215), { p: [0, 0, 6e-4] });
  for (const [y, w] of [[0.025, 0.05], [0.05, 0.035], [-0.025, 0.05], [-0.05, 0.035]]) hz.add(box(w, 25e-4, 5e-4), col(16777215), { p: [0, y, 6e-4] });
  L.add(torus(0.088, 4e-3, 4, 32), col(1711912), { p: [0, 0, 8e-4] });
  for (const s of [-1, 1]) L.add(box(0.045, 6e-3, 5e-4), col(16756768), { p: [s * 0.035, 0, 16e-4] });
  L.add(box(8e-3, 8e-3, 5e-4), col(16756768), { p: [0, 0, 16e-4] });
  if (lite) {
    const Rs = f.part(`hudR${sfx}`, { p: [xr, 0.02, z] });
    Rs.add(box(0.2, 0.03, 5e-4), col(16756768), { p: [0, -0.02, 4e-4] });
    Rs.add(torus(0.022, 35e-4, 4, 20, PI * 1.6), col(16756768), { p: [0, 0.045, 4e-4], r: [0, 0, PI * 0.7] });
    Rs.add(box(5e-3, 0.026, 5e-4), col(16756768), { p: [0, 0.058, 6e-4] });
    return;
  }
  for (const s of [-1, 1]) {
    L.add(box(0.03, 0.2, 5e-4), col(862778), { p: [s * 0.145, 0, 4e-4] });
    for (let i = 0; i < 7; i++) L.add(box(0.012, 25e-4, 5e-4), col(8380671), { p: [s * 0.145 - s * 6e-3, -0.09 + i * 0.03, 9e-4] });
    L.add(box(0.03, 0.018, 5e-4), col(6022010), { p: [s * 0.145, 0, 12e-4] });
  }
  const Rr = f.part(`hudR${sfx}`, { p: [xr, 0.02, z] });
  for (const r of [0.03, 0.06, 0.09]) Rr.add(torus(r, 18e-4, 3, 24), col(6022010), { p: [-0.06, 0, 4e-4] });
  Rr.add(box(0.18, 2e-3, 5e-4), col(6022010), { p: [-0.06, 0, 4e-4] });
  Rr.add(box(2e-3, 0.18, 5e-4), col(6022010), { p: [-0.06, 0, 4e-4] });
  for (const [x, y] of [[0.03, 0.04], [-0.04, -0.05]]) Rr.add(new CircleGeometry(8e-3, 10), col(16742954), { p: [-0.06 + x, y, 8e-4] });
  for (let i = 0; i < 3; i++) {
    const h = [0.15, 0.1, 0.06][i];
    Rr.add(box(0.026, 0.18, 5e-4), col(1056812), { p: [0.07 + i * 0.036, 0, 4e-4] });
    Rr.add(box(0.022, h, 5e-4), col(i === 2 ? 16756768 : 6022010), { p: [0.07 + i * 0.036, -0.09 + h / 2, 9e-4] });
  }
}
const cockpitConsole = {
  desc: "Cockpit / flight console, 1.0 x 1.25 m: cabinet (door vents, kick plate, seams), deck with a centre flight stick (part `stick`; states stickPitch / stickRoll), right throttle lever (part `throttle`, state throttle, forward = away from the pilot), keypad and buttons; sloped dash with two screens (display, display2) showing an artificial horizon (banks with stickRoll) and a radar / bar page, warning lamps, toggles and a glare shield joined by side cheeks; state flying lights the screens up and turns the lamps green",
  category: "space",
  tags: ["cockpit", "console", "flight", "pilot", "helicopter", "spaceship", "docking", "joystick", "throttle", "dashboard"],
  slots: { body: "paint.secondary", panel: "plastic.dark", trim: "metal.brushed", grip: "rubber.grip", accent: "paint.accent" },
  anchors: ["stick", "throttle", "display", "display2", "stickGrip", "throttleGrip"],
  heroScale: 1,
  states: {
    throttle: {
      desc: "throttle 0 (idle, back towards the pilot) .. 1 (full, pushed forward)",
      default: 0.2,
      range: [0, 1],
      apply: (obj, v) => {
        const t = obj.getObjectByName("throttle");
        if (t) t.rotation.x = 0.6 - 1.2 * Number(v);
      }
    },
    stickPitch: {
      desc: "stick forward (+1, away from the pilot) / back (-1)",
      default: 0,
      range: [-1, 1],
      apply: (obj, v) => {
        const s = obj.getObjectByName("stick");
        if (s) s.rotation.x = -0.3 * Number(v);
      }
    },
    stickRoll: {
      desc: "stick right (+1) / left (-1); the horizon display banks with it",
      default: 0,
      range: [-1, 1],
      apply: (obj, v) => {
        const s = obj.getObjectByName("stick");
        if (s) s.rotation.z = -0.3 * Number(v);
        for (const n of ["horizonDim", "horizonLit"]) {
          const h = obj.getObjectByName(n);
          if (h) h.rotation.z = 0.45 * Number(v);
        }
      }
    },
    flying: {
      desc: "flight mode: screens show the full flight pages (standby shows a dim horizon and an amber STBY page), lamps green, glowing deck-edge strip on",
      default: false,
      apply: (obj, v) => {
        const on = !!v;
        for (const n of ["hudDim", "hudRDim"]) show(obj, n, !on);
        for (const n of ["hudLit", "hudRLit", "flyStrip"]) show(obj, n, on);
        setPartMat(obj, "display", on ? M(1854840, "screen") : M(793126, "screen"));
        setPartMat(obj, "display2", on ? M(1854840, "screen") : M(793126, "screen"));
        for (let i = 0; i < 5; i++) setPartMat(obj, `lamp${i}`, on ? i === 4 ? "glow.interact" : "glow.ok" : i === 2 ? "glow.bad" : i % 2 ? M(2767404, "satin") : "glow.warm");
      }
    }
  },
  gallery: { flying: { state: { throttle: 1, stickPitch: 0.7, stickRoll: -0.6, flying: true } } },
  build(c) {
    const b = c.b;
    const trim = c.m("trim");
    const f = consoleBody(b, { w: 1, body: c.m("body"), panel: c.m("panel"), trim, deckD: 0.42, panelH: 0.5, front: "knee", accent: c.m("accent") });
    screenFace(f.at({ p: [-0.24, 0.02, 8e-3] }), { w: 0.36, h: 0.24, bezel: 0.018, name: "display", screen: M(793126, "screen") });
    screenFace(f.at({ p: [0.24, 0.02, 8e-3] }), { w: 0.36, h: 0.24, bezel: 0.018, name: "display2", screen: M(793126, "screen") });
    flightDisplays(f, "Dim", 0.35, -0.24, 0.24, 0.0102, true);
    flightDisplays(f, "Lit", 1.15, -0.24, 0.24, 0.0102);
    for (let i = 0; i < 5; i++) {
      const lb = f.at({ p: [-0.16 + i * 0.08, 0.2, 8e-3] });
      lb.add(faceZ(cyl(0.016, 5e-3, 10)), trim);
      lb.part(`lamp${i}`, { p: [0, 0, 5e-3] }).add(sphere(0.012, 10, 6).scale(1, 1, 0.55), i === 2 ? "glow.bad" : i % 2 ? "glow.ok" : "glow.warm");
    }
    for (let i = 0; i < 4; i++) breaker(f.at({ p: [-0.15 + i * 0.1, -0.175, 8e-3] }), `switch${i}`, 0.018, "metal.chrome", "plastic.grey");
    f.add(rbox(1, 0.024, 0.11, 0.011), c.m("body"), { p: [0, 0.262, 0.035] });
    f.add(rbox(0.96, 8e-3, 0.012, 3e-3), "ink", { p: [0, 0.252, 0.088] });
    for (const s of [-1, 1]) {
      const ch = polyShape([[0, 0], [0.1, 0.085], [0.1, 0.11], [0, 0.11]]);
      f.add(ext(ch, 0.024, 4e-3, 1, 1, 40).rotateY(-PI / 2), c.m("body"), { p: [s * 0.488, 0.141, -0.02] });
    }
    const dy = 0.83;
    const fs = b.part("flyStrip");
    fs.p.g.visible = false;
    fs.add(cbox(0.9, 0.014, 0.01, 2e-3), "glow.interact", { p: [0, 0.815, 0.339] });
    const sxs = -0.38;
    b.add(lathe([[0.055, 0], [0.05, 0.018], [0.028, 0.04], [0.016, 0.05], [0, 0.05]], 20, 40), "rubber.black", { p: [sxs, dy, 0.22] });
    const st = b.part("stick", { p: [sxs, dy + 0.036, 0.22] });
    st.add(rod([0, 0, 0], [0, 0.1, 0], 0.011, 0.011, 10), "metal.dark");
    st.add(sweep([[0, 0.085, 0], [0, 0.13, 8e-3], [0, 0.185, 4e-3]], (t) => 0.019 + 4e-3 * Math.sin(t * PI), { seg: 10, radial: 12, caps: ["round", "round"] }), c.m("grip"));
    st.add(cyl(8e-3, 0.01, 10), c.m("accent"), { p: [0, 0.198, 4e-3] });
    st.add(rbox(0.012, 0.026, 0.014, 4e-3), c.m("accent"), { p: [0, 0.13, 0.024], r: [0.2, 0, 0] });
    st.mark("stickGrip", [0, 0.13, 0], gripRot([0, 1, 0], [0, 0, 1]));
    b.add(rbox(0.1, 0.06, 0.26, 0.015), c.m("panel"), { p: [0.36, dy + 0.03, 0.14] });
    b.add(box(0.012, 4e-3, 0.2), "ink", { p: [0.36, dy + 0.061, 0.14] });
    for (let i = 0; i < 5; i++) b.add(box(0.03, 2e-3, 3e-3), i === 4 ? "paint.primary" : "paint.white", { p: [0.395, dy + 0.061, 0.22 - i * 0.04] });
    const th = b.part("throttle", { p: [0.36, dy + 0.06, 0.14] });
    th.add(rod([0, 0, 0], [0, 0.13, 0], 9e-3, 9e-3, 10), trim);
    th.add(rbox(0.08, 0.035, 0.035, 0.012), c.m("accent"), { p: [0, 0.14, 0] });
    th.mark("throttleGrip", [0, 0.14, 0], gripRot([1, 0, 0], [0, 0, 1]));
    const kp = b.at({ p: [-0.17, dy, 0.17], r: [-PI / 2, 0, 0] });
    kp.add(rbox(0.105, 0.105, 0.01, 4e-3), "plastic.dark", { p: [0, 0, 5e-3] });
    for (let i = 0; i < 9; i++) {
      const p = [(i % 3 - 1) * 0.032, (1 - Math.floor(i / 3)) * 0.032, 0.012];
      kp.add(cbox(0.024, 0.024, 8e-3), "plastic.white", { p });
      kp.mark(`key${i}`, [p[0], p[1], 0.016]);
    }
    for (let i = 0; i < 3; i++) button(b.at({ p: [0.02 + i * 0.07, dy, 0.13], r: [-PI / 2, 0, 0] }), { r: 0.014, look: i === 0 ? "paint.primary" : "plastic.grey", name: `deckButton${i}` });
  }
};
const laserBolt = {
  desc: "Projectile flying +Z, centre at y = size / 2, unlit translucent glow that never casts shadows: laser bolt (0.4 m white-hot tapered core grading to the beam colour, inside glow shells that fade towards the tail), plasma ball (bright core, noisy plasma shells, electric arcs and a fading comet tail), fire spell (hot core, layered flame shells, curling flame tongues and a fading flame tail) or ice spell (long faceted ice spike with a crown of smaller crystals rooted in its base, frost aura and frost trail); tip / aim at the front",
  category: "space",
  tags: ["laser", "bolt", "projectile", "blaster", "plasma", "fireball", "ice", "spell", "magic", "shot"],
  variants: ["bolt", "plasma", "fire", "ice"],
  slots: { beam: "glow.bad", core: "glow.warm" },
  anchors: ["tip", "aim"],
  ao: false,
  heroScale: 1.5,
  gallery: { plasma: { variant: "plasma" }, fire: { variant: "fire" }, ice: { variant: "ice" } },
  build(c) {
    const v = c.variant;
    const plume = (rad, len, c0, c1, seed, wob = 0.12, seg = 18) => {
      const g = lathe([[0, -len], [rad * 0.35, -len * 0.75], [rad * 0.75, -len * 0.4], [rad, -len * 0.1], [rad * 0.85, 0], [0, rad * 0.6]], seg, 0).rotateX(PI / 2);
      deform(g, (q) => {
        const t = Math.max(0, -q.z / len);
        const k = 1 + wob * (noise3(q.x * 40, q.y * 40, q.z * 12, seed) - 0.5) * 2 * Math.min(1, t * 3);
        q.x = q.x * k + rad * 0.3 * Math.sin(t * 6 + seed) * t;
        q.y = q.y * k + rad * 0.25 * Math.cos(t * 5 + seed) * t;
      });
      return gradient(g, "z", -len, 0, (t) => lerp3(c1, c0, t));
    };
    const fadeBack = (len, p = 2.2) => (_x, _y, z) => (1 - smooth(0, len, -z)) ** p;
    const spindle = (z0, z1, r, seg = 14) => {
      const pts = [];
      const n = 12;
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        pts.push([r * Math.sin(t * PI) ** 0.6 * (0.55 + 0.45 * t), z0 + (z1 - z0) * t]);
      }
      return lathe(pts, seg, 0).rotateX(PI / 2);
    };
    const beamC = M(c.slot("beam")).color.getHex();
    const beamRGB = hex(beamC);
    let tipZ = 0.15;
    let cy = 0.03;
    if (v === "bolt") {
      const b = c.b.at({ p: [0, cy = 0.032, 0] });
      const core = gradient(spindle(-0.25, 0.15, 9e-3), "z", -0.25, 0.15, (t) => lerp3(lerp3(beamRGB, [1, 1, 1], 0.5), [1, 0.98, 0.95], smooth(0.2, 0.7, t)));
      fxMesh(b, "core", [[core]], unlit(16777215, 0.999));
      fxMesh(b, "glow", [[gradient(spindle(-0.28, 0.17, 0.021), "z", -0.28, 0.17, (t) => lerp3(beamRGB, [1, 0.85, 0.8], t * 0.5))]], addGlow(16777215, 0.9), (_x, _y, z) => 0.35 + 0.65 * smooth(-0.3, 0.05, z));
      fxMesh(b, "halo", [[spindle(-0.32, 0.19, 0.032)]], addGlow(beamC, 0.35), (_x, _y, z) => 0.2 + 0.8 * smooth(-0.32, 0, z));
      tipZ = 0.19;
    } else if (v === "plasma") {
      const b = c.b.at({ p: [0, cy = 0.085, 0] });
      fxMesh(b, "core", [[sphere(0.026, 18, 12)]], unlit(15400959, 0.999));
      fxMesh(b, "shell", [[blob(0.044, { seed: c.seed, amp: 0.16, detail: 3, smoothDeg: 80 })]], addGlow(4249855, 0.75));
      fxMesh(b, "aura", [[blob(0.066, { seed: c.seed + 3, amp: 0.22, detail: 3, smoothDeg: 80 })]], addGlow(2792703, 0.22));
      const arcs = [];
      for (let i = 0; i < 5; i++) {
        const pts = [];
        const ax = new Vector3(Math.sin(i * 2.4), Math.cos(i * 1.7), Math.sin(i * 0.9 + 1)).normalize();
        const u = new Vector3(1, 0, 0).cross(ax).normalize();
        const w = ax.clone().cross(u);
        for (let k = 0; k <= 10; k++) {
          const a = k / 10 * PI * 1.3 + i;
          const rr = 0.04 + 8e-3 * Math.sin(k * 2.7 + i);
          pts.push([u.x * Math.cos(a) * rr + w.x * Math.sin(a) * rr, u.y * Math.cos(a) * rr + w.y * Math.sin(a) * rr, u.z * Math.cos(a) * rr + w.z * Math.sin(a) * rr]);
        }
        arcs.push([sweep(pts, (t) => 22e-4 * Math.sin(t * PI) + 6e-4, { seg: 16, radial: 5, curve: "linear" })]);
      }
      fxMesh(b, "arcs", arcs, addGlow(14220287, 1.2));
      fxMesh(b, "tail", [[plume(0.05, 0.3, [0.3, 0.85, 1], [0.05, 0.3, 1], c.seed)]], addGlow(16777215, 0.7), fadeBack(0.3));
      fxMesh(b, "tailCore", [[plume(0.024, 0.18, [0.85, 1, 1], [0.2, 0.7, 1], c.seed + 1)]], addGlow(16777215, 0.9), fadeBack(0.18));
      tipZ = 0.07;
    } else if (v === "fire") {
      const b = c.b.at({ p: [0, cy = 0.075, 0] });
      fxMesh(b, "core", [[blob(0.032, { seed: c.seed, amp: 0.15, detail: 3, smoothDeg: 80 })]], unlit(16774344, 0.999));
      fxMesh(b, "flame", [[blob(0.048, { seed: c.seed + 4, amp: 0.35, freq: 2.6, detail: 3, smoothDeg: 80 })]], addGlow(16752672, 0.75));
      fxMesh(b, "flameOuter", [[blob(0.066, { seed: c.seed + 6, amp: 0.45, freq: 3, detail: 3, smoothDeg: 80 })]], addGlow(16734736, 0.3));
      fxMesh(b, "tail", [[plume(0.06, 0.3, [1, 0.5, 0.08], [0.8, 0.06, 0.02], c.seed, 0.3)]], addGlow(16777215, 0.65), fadeBack(0.3));
      fxMesh(b, "tailCore", [[plume(0.034, 0.18, [1, 0.9, 0.5], [1, 0.4, 0.05], c.seed + 1, 0.25)]], addGlow(16777215, 0.9), fadeBack(0.18));
      const licks = [];
      for (let i = 0; i < 6; i++) {
        const a = i * TAU / 6 + 0.4;
        const l = 0.14 + 0.05 * Math.sin(i * 2.1);
        const pts = [];
        for (let k = 0; k <= 6; k++) {
          const t = k / 6;
          const rr = 0.04 * (1 - t * 0.5) + 0.012 * Math.sin(t * 5 + i);
          pts.push([Math.cos(a + t * 0.9) * rr, Math.sin(a + t * 0.9) * rr, 0.01 - t * l]);
        }
        licks.push([gradient(sweep(pts, (t) => 0.012 * (1 - t) + 1e-3, { seg: 12, radial: 6, caps: ["round", false] }), "z", -0.18, 0.02, (t) => lerp3([0.9, 0.15, 0.02], [1, 0.7, 0.2], t))]);
      }
      fxMesh(b, "licks", licks, addGlow(16777215, 0.55), fadeBack(0.19));
      tipZ = 0.07;
    } else {
      const b = c.b.at({ p: [0, cy = 0.05, 0] });
      const ice = M(13497343, "gloss");
      const iceDeep = M(9426674, "gloss");
      const spike = (len, rr, back) => faceted(lathe([[0, -back], [rr * 0.7, -back * 0.5], [rr, 0], [rr * 0.85, len * 0.55], [0, len]], 6, 0).rotateX(PI / 2));
      b.add(spike(0.17, 0.024, 0.09), ice);
      for (let i = 0; i < 5; i++) {
        const a = i * TAU / 5 + 0.3;
        const tilt = 0.55 + 0.1 * Math.sin(i * 1.7);
        b.add(spike(0.07 + 0.015 * Math.sin(i * 2.3), 0.011, 0.02), i % 2 ? iceDeep : ice, {
          p: [Math.cos(a) * 0.012, Math.sin(a) * 0.012, -0.04],
          r: aim([Math.cos(a) * Math.sin(tilt), Math.sin(a) * Math.sin(tilt), -Math.cos(tilt)])
        });
      }
      fxMesh(b, "frost", [[blob(0.05, { seed: c.seed, amp: 0.2, detail: 3, smoothDeg: 80 }).scale(1, 1, 1.9)]], addGlow(10478847, 0.18));
      fxMesh(b, "trail", [[plume(0.042, 0.24, [0.55, 0.88, 1], [0.15, 0.45, 1], c.seed, 0.15)]], addGlow(16777215, 0.55), fadeBack(0.24));
      tipZ = 0.17;
    }
    c.b.mark("tip", [0, cy, tipZ]);
    c.b.mark("aim", [0, cy, tipZ]);
  }
};
const POWERUPS = {
  rapid: { ring: 16742954, gem: 16738874 },
  shield: { ring: 4638975, gem: 4633855 },
  spread: { ring: 6022010, gem: 5955706 }
};
const powerUp = {
  desc: "Power-up pickup, 0.3 m: chunky 6 cm glowing coin rim with an additive halo, chrome inner ring, thick tinted hex core in a chrome bezel with the glowing icon on both faces (rapid fire = lightning, shield = shield, spread = three bold arrows) and four radial gem spikes seated in chrome collars on the rim; part `spin` for bobbing / spinning",
  category: "space",
  tags: ["power-up", "pickup", "bonus", "item", "game", "drone", "shield", "rapid fire", "spread"],
  variants: ["rapid", "shield", "spread"],
  anchors: ["spin", "center"],
  ao: false,
  heroScale: 1.5,
  gallery: { shield: { variant: "shield" }, spread: { variant: "spread" } },
  build(c) {
    const k = POWERUPS[c.variant] ?? POWERUPS.rapid;
    const R = 0.13;
    const cy = R + 0.02;
    const sp = c.b.part("spin", { p: [0, cy, 0] });
    c.b.mark("center", [0, cy, 0]);
    const gem = M(k.gem, "gem");
    const T = 0.06;
    sp.add(faceZ(lathe([[R - 0.012, -T / 2], [R, -T / 2 + 4e-3], [R + 4e-3, -T / 2 + 0.01], [R + 4e-3, T / 2 - 0.01], [R, T / 2 - 4e-3], [R - 0.012, T / 2], [R - 0.012, -T / 2]], 48, 40)), M(k.ring, "glow"));
    sp.add(torus(R + 6e-3, 0.016, 8, 48), addGlow(k.ring, 0.35));
    sp.add(faceZ(lathe([[R - 0.03, -7e-3], [R - 0.022, -9e-3], [R - 0.0135, -7e-3], [R - 0.0135, 7e-3], [R - 0.022, 9e-3], [R - 0.03, 7e-3], [R - 0.03, -7e-3]], 48, 40)), "metal.chrome");
    const hex2 = [];
    for (let i = 0; i < 6; i++) hex2.push([Math.cos(i * PI / 3 + PI / 6) * 0.085, Math.sin(i * PI / 3 + PI / 6) * 0.085]);
    const HT = 0.036;
    sp.add(ext(polyShape(hex2), HT, 4e-3, 1, 1, 40), M(new Color(k.ring).multiplyScalar(0.22).getHex(), "satin"));
    const hexIn = hex2.map(([x, y]) => [x * 0.86, y * 0.86]);
    const bezel = polyShape(hex2.map(([x, y]) => [x * 1.04, y * 1.04]));
    bezel.holes.push(polyShape([...hexIn].reverse()));
    for (const z of [-1, 1]) sp.add(ext(bezel, 4e-3, 12e-4, 1, 1, 40), "metal.chrome", { p: [0, 0, z * (HT / 2 + 2e-3)] });
    for (const x of [-1, 1]) sp.add(rod([x * 0.072, 0, 0], [x * (R - 0.028), 0, 0], 8e-3, 8e-3, 8), "metal.chrome");
    let icon = [];
    if (c.variant === "shield") {
      const s = new Shape();
      s.moveTo(0, -0.055);
      s.quadraticCurveTo(0.05, -0.03, 0.045, 0.045);
      s.lineTo(0, 0.055);
      s.lineTo(-0.045, 0.045);
      s.quadraticCurveTo(-0.05, -0.03, 0, -0.055);
      icon = [s];
    } else if (c.variant === "spread") {
      for (const a of [-0.45, 0, 0.45]) {
        const pts = [[-85e-4, -0.05], [85e-4, -0.05], [85e-4, 0.012], [0.022, 0.012], [0, 0.052], [-0.022, 0.012], [-85e-4, 0.012]];
        icon.push(polyShape(pts.map(([x, y]) => [x * Math.cos(a) - (y + 0.05) * Math.sin(a), x * Math.sin(a) + (y + 0.05) * Math.cos(a) - 0.05])));
      }
    } else {
      icon = [polyShape([[0.012, 0.06], [-0.03, -5e-3], [-2e-3, -5e-3], [-0.014, -0.06], [0.03, 8e-3], [3e-3, 8e-3]])];
    }
    for (const s of icon) {
      sp.add(ext(s, 6e-3, 15e-4, 1, 6, 40), M(k.gem, "glow"), { p: [0, 0, HT / 2 + 4e-3] });
      sp.add(ext(s, 6e-3, 15e-4, 1, 6, 40), M(k.gem, "glow"), { p: [0, 0, -HT / 2 - 4e-3], r: [0, PI, 0] });
    }
    for (let i = 0; i < 4; i++) {
      const a = PI / 4 + i * PI / 2;
      const g = new OctahedronGeometry(0.02, 0).scale(0.75, 1.5, 0.75);
      sp.add(faceted(g), gem, { p: [Math.cos(a) * (R + 0.012), Math.sin(a) * (R + 0.012), 0], r: [0, 0, a - PI / 2] });
      sp.add(cyl(0.012, 8e-3, 12), "metal.chrome", { p: [Math.cos(a) * (R + 5e-4), Math.sin(a) * (R + 5e-4), 0], r: [0, 0, a - PI / 2] });
    }
  }
};
const hologramProjector = {
  desc: "Hologram projector, 0.31 m stepped gunmetal puck with a lighter rim, vent slots, front button strip, status LEDs, glowing ring and a raised emitter column with a chrome-collared lens; a scanlined cyan light cone fading upwards (part `beam`) projects a fine wireframe globe hologram with a faint striped inner sphere (part `holo`, centre anchor display) 0.5 m tall; beam and hologram never cast shadows; `projection` marks the lens (+Z up); state on",
  category: "space",
  tags: ["hologram", "projector", "holo", "sci-fi", "display", "smart home", "dashboard", "beam"],
  slots: { base: "metal.dark", trim: "metal.brushed", glow: "glow.interact" },
  anchors: ["projection", "display", "ring"],
  heroScale: 1.2,
  states: {
    on: {
      desc: "projector on: beam + hologram visible, ring and LEDs lit",
      default: true,
      apply: (obj, v) => {
        show(obj, "beam", !!v);
        show(obj, "holo", !!v);
        setPartMat(obj, "ring", v ? obj.getObjectByName("ring")?.userData.on ?? "glow.interact" : "plastic.dark");
        setPartMat(obj, "leds", v ? "glow.ok" : M(2767404, "satin"));
      }
    }
  },
  gallery: { off: { state: { on: false } } },
  build(c) {
    const b = c.b;
    const base = slotOr(c, "base", GUN);
    b.add(lathe([[0, 4e-3], [0.15, 4e-3], [0.155, 0.01], [0.155, 0.026], [0.15, 0.03], [0, 0.03]], 40, 40), base);
    b.add(lathe([[0.1545, 0.012], [0.158, 0.014], [0.158, 0.024], [0.1545, 0.026]], 40, 40), GUN_L());
    b.add(lathe([[0.13, 0.03], [0.128, 0.042], [0.118, 0.05], [0.05, 0.056], [0, 0.056], [0, 0.03]], 40, 40), base);
    b.add(lathe([[0.127, 0.029], [0.138, 0.031], [0.135, 0.033], [0.127, 0.033]], 40, 40), c.m("trim"));
    for (let i = 0; i < 3; i++) {
      const a = i * TAU / 3;
      b.add(cyl(0.018, 6e-3, 12), "rubber.black", { p: [Math.cos(a) * 0.11, 0, Math.sin(a) * 0.11] });
    }
    for (let i = 0; i < 16; i++) {
      const a = i * TAU / 16;
      b.add(box(0.026, 4e-3, 5e-3), "ink", { p: [Math.cos(a) * 0.084, 0.0535, Math.sin(a) * 0.084], r: [0, -a, 0.08] });
    }
    const cs = b.at({ p: [0, 0.0445, 0.1255], r: [-0.85, 0, 0] });
    cs.add(rbox(0.07, 0.022, 6e-3, 3e-3), "plastic.dark");
    for (const x of [-0.016, 0.016]) cs.add(cyl(6e-3, 4e-3, 12).rotateX(PI / 2), x < 0 ? "paint.primary" : "plastic.white", { p: [x, 0, 2e-3] });
    const leds = b.part("leds");
    for (let i = 0; i < 3; i++) {
      const a = PI / 2 + (i - 1) * 0.12;
      leds.add(sphere(35e-4, 8, 6), "glow.ok", { p: [Math.cos(a) * 0.158, 0.019, Math.sin(a) * 0.158] });
    }
    const ring = b.part("ring");
    ring.p.g.userData.on = c.slot("glow");
    ring.add(lathe([[0.12, 0.047], [0.13, 0.04], [0.13, 0.054], [0.12, 0.054], [0.12, 0.047]], 40, 40), c.m("glow"));
    b.add(lathe([[0.05, 0.054], [0.046, 0.06], [0.04, 0.084], [0.044, 0.086], [0.044, 0.09], [0, 0.09]], 28, 40), base);
    b.add(lathe([[0.03, 0.084], [0.046, 0.086], [0.047, 0.092], [0.04, 0.098], [0.033, 0.098], [0.03, 0.09]], 28, 40), "metal.chrome");
    b.add(lathe([[0, 0.088], [0.034, 0.088], [0.034, 0.091], [0.032, 0.096], [0.02, 0.102], [0, 0.104]], 20, 50), "glass.tinted");
    const ly = 0.104;
    b.mark("projection", [0, ly, 0], aim([0, 1, 0], [0, 0, 1]));
    const glowC = M(c.slot("glow")).color;
    const beam = b.part("beam");
    const rows = 36;
    const prof = [];
    for (let i = 0; i <= rows; i++) {
      const t = i / rows;
      prof.push([0.024 + (0.135 - 0.024) * t, ly + 2e-3 + (0.4 - ly) * t]);
    }
    const H0 = ly;
    const H1 = 0.4;
    fxMesh(beam, "cone", [[lathe(prof, 24, 0)]], addGlow(glowC, 0.55), (_x, y) => {
      const t = (y - H0) / (H1 - H0);
      const row = Math.round(t * rows);
      return (1 - t) ** 1.1 * (row % 2 ? 0.25 : 0.75);
    });
    fxMesh(beam, "shaft", [[lathe([[4e-3, ly + 2e-3], [0.02, ly + 0.08], [4e-3, ly + 0.25]], 16, 0)]], addGlow(glowC, 0.9), (_x, y) => 1 - smooth(ly, ly + 0.25, y));
    const holo = b.part("holo", { p: [0, 0.42, 0] });
    const wires = [];
    for (let i = 0; i < 6; i++) wires.push([torus(0.08, 22e-4, 3, 32), { r: [0, i * PI / 6, 0] }]);
    for (const y of [-0.06, -0.035, 0, 0.035, 0.06]) wires.push([torus(Math.sqrt(64e-4 - y * y), 22e-4, 3, 32).rotateX(PI / 2), { p: [0, y, 0] }]);
    fxMesh(holo, "wire", wires, addGlow(glowC, 1.1));
    fxMesh(holo, "fill", [[sphere(0.077, 20, 14)]], addGlow(glowC, -0.12), (_x, y) => 0.55 + 0.45 * Math.abs(Math.sin(y * 140)));
    fxMesh(holo, "core", [[sphere(0.01, 10, 8)]], unlit(16773824, 0.95));
    b.mark("display", [0, 0.42, 0]);
  }
};
const scifiCrate = {
  desc: "Sci-fi cargo crate, 0.8 x 0.6 x 0.55 m: hollow body with metal corner bumpers and skids, ribbed inset side panels, C-07 ID plate and vent, glowing strip (part `lights`), latches, side handles, hazard band, lock statusLamp; lined interior with a foam insert, two canisters and a parts box; lid on two back hinges (part `lid`, state lid) with a gasket and ribbed underside and a stencil label; inside / top anchors",
  category: "space",
  tags: ["crate", "container", "cargo", "box", "sci-fi", "supply", "loot", "storage", "space"],
  slots: { body: "paint.white", panel: "plastic.grey", trim: "metal.dark", glow: "glow.interact" },
  anchors: ["lid", "inside", "top", "statusLamp", "label"],
  heroScale: 1,
  states: {
    lid: {
      desc: "lid open 0..1",
      default: 0,
      range: [0, 1],
      apply: (obj, v) => {
        const l = obj.getObjectByName("lid");
        if (l) l.rotation.x = -1.75 * Number(v);
      }
    },
    locked: { desc: "lock lamp red (locked) or green", default: true, apply: (obj, v) => setPartMat(obj, "statusLamp", v ? "glow.bad" : "glow.ok") }
  },
  gallery: { open: { state: { lid: 0.8, locked: false } } },
  build(c) {
    const b = c.b;
    const W = 0.8;
    const D = 0.55;
    const Hb = 0.5;
    const t = 0.03;
    const y0 = 0.025;
    const body = c.m("body");
    const trim = c.m("trim");
    const panel = c.m("panel");
    const hb = Hb - y0;
    for (const s of [-1, 1]) {
      b.add(rbox(W - 0.02, hb, t, 0.01), body, { p: [0, y0 + hb / 2, s * (D / 2 - t / 2)] });
      b.add(rbox(t, hb, D - 0.02, 0.01), body, { p: [s * (W / 2 - t / 2), y0 + hb / 2, 0] });
      b.add(rbox(W - 0.06, 0.025, 0.06, 8e-3), trim, { p: [0, y0 / 2 + 5e-4, s * (D / 2 - 0.08)] });
    }
    const liner = M(11844290, "satin");
    b.add(rbox(W - 2 * t, 0.02, D - 2 * t, 6e-3), liner, { p: [0, y0 + 0.01, 0] });
    for (const sz of [-1, 1]) b.add(box(W - 2 * t - 4e-3, hb - 0.04, 4e-3), liner, { p: [0, y0 + hb / 2, sz * (D / 2 - t - 15e-4)] });
    for (const sx of [-1, 1]) b.add(box(4e-3, hb - 0.04, D - 2 * t - 4e-3), liner, { p: [sx * (W / 2 - t - 15e-4), y0 + hb / 2, 0] });
    b.add(rbox(W - 2 * t - 0.02, 0.09, D - 2 * t - 0.02, 0.012), M(3817544, "matte"), { p: [0, y0 + 0.065, 0] });
    for (const x of [-0.2, -0.06]) {
      b.add(cyl(0.05, 0.2, 18), M(3112895, "satin"), { p: [x, y0 + 0.07, -0.02] });
      b.add(cyl(0.032, 0.03, 14), "metal.brushed", { p: [x, y0 + 0.27, -0.02] });
    }
    b.add(rbox(0.22, 0.14, 0.28, 0.01), HAZ(), { p: [0.18, y0 + 0.13, 0] });
    b.add(rbox(0.23, 0.02, 0.29, 6e-3), "ink", { p: [0.18, y0 + 0.2, 0] });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(rbox(0.06, hb + 0.01, 0.06, 0.014), trim, { p: [sx * (W / 2 - 0.025), y0 + hb / 2, sz * (D / 2 - 0.025)] });
    for (const s of [-1, 1]) {
      b.add(rbox(W - 0.18, hb - 0.16, 8e-3, 4e-3), panel, { p: [0, y0 + hb / 2 - 0.02, s * (D / 2 + 2e-3)] });
      for (const yy of [y0 + hb / 2 + 0.03, y0 + hb / 2 - 0.07]) b.add(cbox(W - 0.24, 0.016, 6e-3, 2e-3), panel, { p: [0, yy, s * (D / 2 + 6e-3)] });
      b.add(rbox(8e-3, hb - 0.16, D - 0.18, 4e-3), panel, { p: [s * (W / 2 + 2e-3), y0 + hb / 2, 0] });
      b.add(sweep([[s * (W / 2 + 4e-3), y0 + hb - 0.1, -0.1], [s * (W / 2 + 0.04), y0 + hb - 0.1, -0.08], [s * (W / 2 + 0.04), y0 + hb - 0.1, 0.08], [s * (W / 2 + 4e-3), y0 + hb - 0.1, 0.1]], 0.011, { seg: 16, radial: 8 }), "metal.brushed");
    }
    hazard(b, W - 0.18, 0.04, [0, y0 + 0.07, D / 2 + 65e-4]);
    labelPlate(b.at({ p: [-0.2, y0 + hb / 2 - 0.02, D / 2 + 75e-4] }), { w: 0.14, h: 0.05, text: "C-07", bg: "#1a1d24", fg: "#f0c419", plate: trim, name: "idLabel" });
    for (let i = 0; i < 4; i++) b.add(cbox(0.12, 8e-3, 4e-3, 15e-4), "ink", { p: [0.2, y0 + hb / 2 - 0.05 + i * 0.02, D / 2 + 68e-4] });
    const lt = b.part("lights");
    lt.add(cbox(W - 0.24, 0.014, 8e-3), c.m("glow"), { p: [0, y0 + hb - 0.06, D / 2 + 8e-3] });
    for (const s of [-1, 1]) {
      b.add(rbox(0.06, 0.06, 0.02, 6e-3), "metal.brushed", { p: [s * 0.25, Hb - 0.03, D / 2 + 0.01] });
      b.add(rbox(0.03, 0.02, 0.012, 4e-3), trim, { p: [s * 0.25, Hb - 0.04, D / 2 + 0.024] });
    }
    lamp(b.at({ p: [0, Hb - 0.035, D / 2 + 2e-3] }), { r: 0.012, look: "glow.bad", rim: trim, name: "statusLamp" });
    b.mark("inside", [0, y0 + 0.02, 0]);
    const hz = -D / 2 - 0.012;
    const hy = Hb + 4e-3;
    for (const s of [-1, 1]) {
      for (const dx of [-0.05, 0.05]) b.add(cyl(0.012, 0.04, 12).rotateZ(PI / 2), trim, { p: [s * 0.22 + dx, hy, hz] });
      b.add(rbox(0.14, 0.05, 8e-3, 3e-3), trim, { p: [s * 0.22, hy - 0.03, -D / 2 - 4e-3] });
      for (const dx of [-0.045, 0.045]) b.add(faceZ(cyl(5e-3, 4e-3, 6)).rotateX(PI), "metal.steel", { p: [s * 0.22 + dx, hy - 0.035, -D / 2 - 8e-3] });
    }
    const lid = b.part("lid", { p: [0, hy, hz] });
    for (const s of [-1, 1]) {
      lid.add(cyl(0.012, 0.058, 12).rotateZ(PI / 2), trim, { p: [s * 0.22, 0, 0] });
      lid.add(rbox(0.06, 8e-3, 0.05, 3e-3), trim, { p: [s * 0.22, 0.012, 0.026] });
    }
    const lb = lid.at({ p: [0, -4e-3, D / 2 + 0.012 - D / 2] });
    lb.add(rbox(W + 0.01, 0.06, D + 0.01, 0.016), body, { p: [0, 0.03, D / 2] });
    lb.add(rbox(W - 0.07, 6e-3, D - 0.07, 3e-3), "rubber.black", { p: [0, -2e-3, D / 2] });
    lb.add(rbox(W - 0.12, 6e-3, D - 0.12, 3e-3), liner, { p: [0, -3e-3, D / 2] });
    for (const x of [-0.18, 0, 0.18]) lb.add(cbox(0.02, 8e-3, D - 0.16, 2e-3), liner, { p: [x, -6e-3, D / 2] });
    lb.add(rbox(W * 0.66, 0.02, D * 0.56, 8e-3), panel, { p: [0, 0.066, D / 2] });
    for (const s of [-1, 1]) lb.add(rbox(0.06, 0.07, D + 0.02, 0.014), trim, { p: [s * (W / 2 - 0.025), 0.03, D / 2] });
    hazard(lb, W - 0.14, 0.03, [0, 0.03, D + 65e-4]);
    labelPlate(lb.at({ p: [0, 0.077, D / 2], r: [-PI / 2, 0, 0] }), { w: 0.3, h: 0.1, text: "SUPPLY 07", bg: "#f2f2ee", fg: "#1a1d24", plate: trim });
    lb.mark("top", [0, 0.08, D / 2]);
  }
};
const lib313 = {
  stationPanel,
  handrail,
  asteroid,
  planet,
  starField,
  circuitBoard,
  airLeakVent,
  airlockHatch,
  spaceDebris,
  oxygenTank,
  spaceStation,
  turret,
  sonarConsole,
  cockpitConsole,
  laserBolt,
  powerUp,
  spaceHelmet,
  spaceGlove,
  hologramProjector,
  scifiCrate
};
export {
  lib313
};
