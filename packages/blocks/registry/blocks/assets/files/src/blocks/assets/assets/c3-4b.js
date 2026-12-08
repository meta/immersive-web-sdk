/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BufferAttribute, CatmullRomCurve3, CircleGeometry, Path, Quaternion, RingGeometry, ShapeGeometry, Vector3 } from "@iwsdk/core";
import { aim, gripRot } from "../builder.js";
import { box, crease, lathe, merge, noise3, polyShape, rbox, rod, rrectShape, starShape } from "../core.js";
import { arc, cbox, cyl, deform, ellipsoid, extrude, rboxN, roundShape, sphere, surface, sweep, torus } from "../geo.js";
import { M, tint } from "../look.js";
import { labelPlate } from "../parts/controls.js";
import { chain, rope, spring } from "../parts/rope.js";
import { frameRail, plank, slab } from "../parts/structure.js";
const PI = Math.PI;
const HALF = PI / 2;
function ringY(r0, r1, seg = 48, a0 = 0, a1 = 2 * PI, phi = 1) {
  let g;
  if (r0 > 0) g = new RingGeometry(r0, r1, seg, phi, -a1, a1 - a0);
  else {
    const rc = r1 / phi;
    g = new CircleGeometry(rc, seg, -a1, a1 - a0);
    if (phi > 1) {
      g.deleteAttribute("uv");
      const outer = new RingGeometry(rc, r1, seg, phi - 1, -a1, a1 - a0);
      outer.deleteAttribute("uv");
      g = merge([g, outer], false);
    }
  }
  if (g.getAttribute("uv")) g.deleteAttribute("uv");
  g.rotateX(-HALF);
  return g;
}
function stripe(b, x0, z0, x1, z1, w, y, look, t = 2e-3) {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const len = Math.hypot(dx, dz);
  b.add(box(len, t, w), look, { p: [(x0 + x1) / 2, y - t / 2, (z0 + z1) / 2], r: [0, -Math.atan2(dz, dx), 0] });
}
function arcLine(b, cx, cz, r, w, y, look, a0 = 0, a1 = 2 * PI) {
  const seg = Math.max(12, Math.round((a1 - a0) * r / 0.08));
  b.add(ringY(r - w / 2, r + w / 2, Math.min(96, seg), a0, a1), look, { p: [cx, y, cz] });
}
function lightChain(b, pts, link, wire, look) {
  const curve = new CatmullRomCurve3(
    pts.map((p) => new Vector3(p[0], p[1], p[2])),
    false,
    "centripetal"
  );
  const n = Math.max(1, Math.floor(curve.getLength() / (link - wire * 2.2)));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const p = curve.getPointAt(t);
    const d = curve.getTangentAt(t);
    const g = torus(link * 0.28, wire, 3, 6);
    g.scale(1, (link * 0.5 - wire) / (link * 0.28), 1);
    g.rotateX(HALF);
    if (i % 2) g.rotateZ(HALF);
    b.add(g, look, { p: [p.x, p.y, p.z], r: aim([d.x, d.y, d.z], Math.abs(d.y) > 0.9 ? [1, 0, 0] : [0, 1, 0]) });
  }
}
function tintFaces(g, fn) {
  const p = g.getAttribute("position");
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i + 2 < p.count; i += 3) {
    const k = fn((p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3);
    col.fill(k, i * 3, i * 3 + 9);
  }
  g.setAttribute("color", new BufferAttribute(col, 3));
  return g;
}
function setPartLook(obj, name, look) {
  obj.getObjectByName(name)?.traverse((o) => {
    const m = o;
    if (m.isMesh) m.material = M(look);
  });
}
const _q = new Quaternion();
const _ax = new Vector3();
function turnLocal(o, axis, ang) {
  var _a;
  if (!o) return;
  const q0 = (_a = o.userData).q0 ?? (_a.q0 = o.quaternion.clone());
  o.quaternion.copy(q0).multiply(_q.setFromAxisAngle(_ax.set(axis[0], axis[1], axis[2]), ang));
}
function shiftLocal(o, d) {
  var _a;
  if (!o) return;
  const p0 = (_a = o.userData).p0 ?? (_a.p0 = o.position.clone());
  o.position.set(p0.x + d[0], p0.y + d[1], p0.z + d[2]);
}
function logRound(b, r, t, wood, bark, seed) {
  const face = ringY(0, r - 0.012, 48, 0, 2 * PI, 10);
  const p = face.getAttribute("position");
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const rr = Math.hypot(p.getX(i), p.getZ(i));
    const k = 0.86 + 0.1 * Math.sin(rr * 150 + noise3(p.getX(i) * 9, 0, p.getZ(i) * 9, seed) * 2.5) + (rr < 0.02 ? -0.1 : 0);
    col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = k;
  }
  face.setAttribute("color", new BufferAttribute(col, 3));
  for (const s of [1, -1]) {
    const g = face.clone();
    b.add(g, wood, { p: [0, 0, s * t / 2], r: [HALF * s, 0, 0] });
    b.add(ringY(r - 0.0125, r - 4e-3, 48), "wood.raw", { p: [0, 0, s * t / 2], r: [HALF * s, 0, 0] });
  }
  const side = lathe([[r - 4e-3, -t / 2], [r + 4e-3, -t / 2 + 6e-3], [r + 6e-3, 0], [r + 4e-3, t / 2 - 6e-3], [r - 4e-3, t / 2]], 36, 0);
  deform(side, (v) => {
    const k = 1 + 0.025 * noise3(v.x * 18, v.y * 6, v.z * 18, seed + 3);
    v.x *= k;
    v.z *= k;
  });
  b.add(side.toNonIndexed(), bark, { r: [HALF, 0, 0] });
}
function axeTarget(c) {
  const b = c.b;
  const frame = c.m("frame");
  const n = 5;
  const pw = 0.236;
  const gap = 6e-3;
  const t = 0.045;
  const y0 = 0.5;
  const len = 1.5;
  const W = n * pw + (n - 1) * gap;
  for (let i = 0; i < n; i++) {
    const x = -W / 2 + pw / 2 + i * (pw + gap);
    plank(b.at({ p: [x, y0 + len / 2, 0], r: [HALF, 0, 0] }), { len, w: pw, t, look: c.m("board"), axis: "z", wear: 0.7, seed: c.seed + i * 7, grain: 0.18 });
  }
  const px = W / 2 + 0.048;
  for (const s of [-1, 1]) {
    b.add(rbox(0.09, 0.07, 0.9, 0.012), frame, { p: [s * px, 0.035, -0.12] });
    b.add(rbox(0.09, 2, 0.09, 0.012), frame, { p: [s * px, 1.07, 0] });
    frameRail(b, { pts: [[s * px, 1.05, -0.07], [s * px, 0.1, -0.5]], box: [0.06, 0.05], look: frame });
    for (const y of [0.62, 1.88]) {
      const bolt = cyl(0.013, 6e-3, 10);
      bolt.rotateX(HALF);
      b.add(bolt, c.m("metal"), { p: [s * px, y, 0.045] });
    }
  }
  for (const y of [0.62, 1.88]) b.add(rbox(W, 0.07, 0.045, 0.01), frame, { p: [0, y, -0.0225] });
  b.add(rbox(W + 0.24, 0.07, 0.13, 0.014), frame, { p: [0, 2.105, 0] });
  const cy = 1.32;
  const F = b.at({ p: [0, cy, t], r: [HALF, 0, 0] });
  const ink = c.m("ring");
  F.add(ringY(0, 0.076, 40), c.m("bull"), { p: [0, 15e-4, 0] });
  F.add(ringY(0.076, 0.088, 48), ink, { p: [0, 15e-4, 0] });
  F.add(ringY(0.206, 0.226, 72), ink, { p: [0, 15e-4, 0] });
  F.add(ringY(0.358, 0.378, 96), ink, { p: [0, 15e-4, 0] });
  for (const s of [-1, 1]) {
    F.add(ringY(0, 0.035, 24), c.m("dot"), { p: [s * 0.4, 15e-4, -0.4] });
    F.add(ringY(0.035, 0.043, 28), ink, { p: [s * 0.4, 15e-4, -0.4] });
  }
  const face = b.part("face", { p: [0, cy, t + 2e-3] });
  Object.assign(face.p.g.userData, { ringRadii: [0.076, 0.216, 0.368], ringScores: [5, 3, 1], killshots: [[-0.4, 0.4], [0.4, 0.4]], killshotRadius: 0.039, killshotScore: 8 });
}
function ninjaTarget(c) {
  const b = c.b;
  const frame = c.m("frame");
  const metal = c.m("metal");
  for (const x of [-1, 1]) {
    for (const s of [-1, 1]) frameRail(b, { pts: [[x, 0, s * 0.26], [x, 0.84, s * 0.05]], box: [0.05, 0.05], look: frame });
    b.add(rbox(0.04, 0.04, 0.42, 8e-3), frame, { p: [x, 0.36, 0] });
  }
  b.add(rbox(2.4, 0.06, 0.16, 0.012), frame, { p: [0, 0.87, 0] });
  for (const z of [-0.055, 0.055]) b.add(rod([-1.18, 0.91, z], [1.18, 0.91, z], 0.01, 0.01, 10), "metal.steel");
  for (const x of [-1.16, 1.16]) b.add(rbox(0.05, 0.06, 0.16, 0.012), "rubber.black", { p: [x, 0.93, 0] });
  const car = b.part("carriage");
  car.add(rbox(0.28, 0.03, 0.2, 8e-3), metal, { p: [0, 0.98, 0] });
  for (const x of [-0.09, 0.09]) {
    for (const z of [-0.055, 0.055]) {
      const w = cyl(0.022, 0.016, 14);
      w.rotateX(HALF);
      car.add(w, "rubber.black", { p: [x, 0.942, z - 8e-3] });
    }
    car.add(rod([x, 0.942, -0.085], [x, 0.942, 0.085], 5e-3, 5e-3, 6), "metal.steel");
    for (const z of [-0.088, 0.088]) car.add(rbox(0.03, 0.04, 8e-3, 3e-3), metal, { p: [x, 0.952, z] });
  }
  for (const x of [-0.13, 0.13]) car.add(rbox(0.06, 0.08, 0.1, 0.01), frame, { p: [x, 1.035, 0] });
  car.add(rbox(0.1, 0.44, 0.03, 8e-3), frame, { p: [0, 1.215, -0.066] });
  const cy = 1.33;
  const R = 0.3;
  logRound(car.at({ p: [0, cy, 0] }), R, 0.1, c.m("board"), "bark", c.seed);
  const F = car.at({ p: [0, cy, 0.05], r: [HALF, 0, 0] });
  const ink = c.m("ring");
  F.add(ringY(0, 0.05, 32), c.m("bull"), { p: [0, 15e-4, 0] });
  for (const r of [0.05, 0.12, 0.2, 0.27]) F.add(ringY(r - 6e-3, r + 6e-3, 64), ink, { p: [0, 2e-3, 0] });
  const face = car.part("face", { p: [0, cy, 0.053] });
  Object.assign(face.p.g.userData, { ringRadii: [0.05, 0.12, 0.2, 0.27], ringScores: [10, 5, 3, 1] });
}
function uBand(ro, ri) {
  const c = 0.025;
  const yt = -0.09;
  const pts = [[ro, yt], ...arc(0, c, ro, 0, PI, 18).map(([x, y]) => [x, y]), [-ro, yt], [-ri, yt], ...arc(0, c, ri, PI, 0, 14).map(([x, y]) => [x, y]), [ri, yt]];
  return polyShape(pts);
}
function horseshoeGeo(b, look, groove, edge = "metal.steel") {
  const RO = 0.065;
  const RI = 0.045;
  const k = 7e-3;
  const lay = (sh, t, y, l, bevel) => {
    const g = extrude(sh, t, { bevel, bevelSegs: 1, curveSegs: 4, deg: 35 });
    g.rotateX(-HALF);
    b.add(g, l, { p: [0, y, 0] });
  };
  lay(uBand(RO, RI), 66e-4, k + 45e-4, look, 12e-4);
  lay(uBand(RO, RO - 75e-4), 28e-4, k + 0.0105, edge, 6e-4);
  lay(uBand(RI + 75e-4, RI), 28e-4, k + 0.0105, edge, 6e-4);
  const rc = (RO + RI) / 2;
  const floor = k + 92e-4;
  for (const s of [-1, 1]) {
    for (const z of [0.055, 0.022]) b.add(box(36e-4, 8e-4, 65e-4), groove, { p: [s * rc, floor, z] });
    for (const a of [0.4, 0.95]) {
      const x = s * rc * Math.cos(a);
      const zz = -rc * Math.sin(a);
      b.add(box(36e-4, 8e-4, 65e-4), groove, { p: [x, floor, zz - 0.025], r: [0, Math.atan2(zz, -x), 0] });
    }
  }
  const kh = k + 2e-3;
  const lug = roundShape([[-9e-3, 0], [9e-3, 0], [6e-3, kh], [-6e-3, kh]], [1e-3, 1e-3, 3e-3, 3e-3], 3);
  for (const s of [-1, 1]) {
    const g = extrude(lug, 0.016, { bevel: 15e-4, bevelSegs: 2, curveSegs: 3, deg: 35 });
    g.rotateY(HALF);
    b.add(g, look, { p: [s * rc, 0, 0.078] });
  }
  const sector = (r0, r1, a0, a1) => polyShape([...arc(0, 0.025, r1, a0, a1, 10), ...arc(0, 0.025, r0, a1, a0, 10)].map(([x, y]) => [x, y]));
  const toe = extrude(sector(RI + 3e-3, RO - 3e-3, HALF - 0.42, HALF + 0.42), kh - 2e-3, { bevel: 1e-3, bevelSegs: 1, curveSegs: 4, deg: 35 });
  toe.rotateX(-HALF);
  b.add(toe, look, { p: [0, (kh - 2e-3) / 2 + 1e-3, 0] });
  const cd = 9e-3;
  const clip = extrude(sector(RO - 42e-4, RO - 6e-4, HALF - 0.3, HALF + 0.3), cd, { bevel: 6e-4, bevelSegs: 1, curveSegs: 4, deg: 35 });
  clip.rotateX(-HALF);
  deform(clip, (v) => {
    const t = Math.max(0, Math.min(1, (v.y + cd / 2) / cd));
    const dz = v.z + 0.025;
    const r = Math.hypot(v.x, dz);
    const k2 = (r - 22e-4 * t * t) / Math.max(1e-6, r);
    v.x *= k2;
    v.z = -0.025 + dz * k2;
  });
  b.add(clip, edge, { p: [0, k + 0.0105 + cd / 2, 0] });
}
function bagGeo(b, look, seam, seed, tf = {}) {
  const g = rboxN(0.15, 0.04, 0.15, 0.016, 6, 2, 6);
  deform(g, (v) => {
    const u = v.x / 0.075;
    const w = v.z / 0.075;
    const puff = (1 - u ** 4) * (1 - w ** 4);
    v.y *= 0.3 + 0.7 * Math.max(0, puff);
    if (v.y < 0) v.y *= 0.55;
    v.y += 4e-3 * noise3(v.x * 30, 0, v.z * 30, seed) + 0.011;
    v.x *= 1 + 0.03 * noise3(0, v.z * 20, 0, seed + 1);
  });
  const s = [];
  const h = 0.075 - 0.016;
  const rc = 0.016 - 6e-4;
  for (let i = 0; i < 4; i++) {
    const a0 = i * HALF - HALF / 2;
    for (let k = 0; k < 5; k++) {
      const a = a0 + k / 4 * HALF;
      const cx = Math.sign(Math.round(Math.cos(i * HALF + HALF / 2) * 1e6)) * h;
      const cz = Math.sign(Math.round(Math.sin(i * HALF + HALF / 2) * 1e6)) * h;
      const x = cx + Math.cos(a + HALF / 2) * rc;
      const z = cz + Math.sin(a + HALF / 2) * rc;
      s.push([x * (1 + 0.03 * noise3(0, z * 20, 0, seed + 1)), 0.011, z]);
    }
  }
  const at = b.at(tf);
  at.add(g, look);
  at.add(sweep(s, 22e-4, { closed: true, seg: 60, radial: 5, curve: "linear" }), look);
  const topY = (x, z) => {
    const u = x / 0.075;
    const w = z / 0.075;
    const puff = (1 - u ** 4) * (1 - w ** 4);
    return 0.02 * (0.3 + 0.7 * Math.max(0, puff)) + 4e-3 * noise3(x * 30, 0, z * 30, seed) + 0.011;
  };
  const e = 0.062;
  const n = 11;
  for (let side = 0; side < 4; side++) {
    for (let i = 0; i < n; i++) {
      const t0 = -e + (i + 0.2) / n * 2 * e;
      const t1 = -e + (i + 0.75) / n * 2 * e;
      const P = (t) => {
        const [x, z] = side === 0 ? [t, e] : side === 1 ? [e, -t] : side === 2 ? [-t, -e] : [-e, t];
        const xx = x * (1 + 0.03 * noise3(0, z * 20, 0, seed + 1));
        return [xx, topY(x, z) + 4e-4, z];
      };
      at.add(rod(P(t0), P(t1), 8e-4, 8e-4, 4), seam);
    }
  }
}
function puckGeo(b, cap, tf = {}) {
  const a = b.at(tf);
  a.add(lathe([[0, 0], [0.0282, 0], [0.0295, 12e-4], [0.0295, 4e-3], [0.0288, 0.0145], [0.0282, 0.0155], [0, 0.0155]], 32, 40), "metal.steel");
  a.add(lathe([[0, 0.0153], [0.0281, 0.0153], [0.0284, 0.0175], [0.0278, 0.0212], [0.022, 0.0228], [0.012, 0.0234], [0, 0.0236]], 32, 30), cap);
  a.add(lathe([[0.0275, 0.0152], [0.0289, 0.0152], [0.0289, 0.0157], [0.0275, 0.0157]], 32, 40), "rubber.black");
}
const partA = {
  woodTarget: {
    desc: "Wooden ring target: 1.45 x 2.14 m axe-throwing board (5 vertical planks on a timber stand, red bull, 2 rings, 2 kill-shot dots) or a 0.6 m log-round ninja-star target on a carriage riding a 2.4 m rail track; face.userData.ringRadii / ringScores for scoring",
    category: "sports",
    tags: ["target", "axe throwing", "ninja star", "shuriken", "lumberjack", "bullseye", "wood"],
    variants: ["axe", "ninja"],
    slots: { board: "wood.light", frame: "wood.dark", ring: "ink", bull: "lacquer.red", dot: "paint.secondary", metal: "metal.dark" },
    anchors: ["face"],
    heroScale: 1,
    budget: "large",
    states: {
      slide: {
        desc: "ninja variant: carriage position along the track, -1..1 (x = 0.85 m * v)",
        default: 0,
        range: [-1, 1],
        apply: (obj, v) => shiftLocal(obj.getObjectByName("carriage"), [0.85 * Number(v), 0, 0])
      }
    },
    gallery: { ninja: { variant: "ninja", state: { slide: 0.4 } } },
    build(c) {
      if (c.variant === "ninja") ninjaTarget(c);
      else axeTarget(c);
    }
  },
  throwingStar: {
    desc: "Throwing star (shuriken), 11 cm steel with a dark grip hub; 4, 6 or 8 points; lies flat, a point faces +Z",
    category: "sports",
    tags: ["shuriken", "ninja", "star", "throw", "weapon"],
    variants: ["four", "six", "eight"],
    slots: { steel: "metal.steel", hub: "rubber.black", rivet: "metal.brass" },
    anchors: ["grip", "tip"],
    tool: { shape: "compact", forward: [0, 0, 1] },
    heroScale: 1.6,
    gallery: { six: { variant: "six" }, eight: { variant: "eight" } },
    build(c) {
      const b = c.b;
      const n = c.variant === "six" ? 6 : c.variant === "eight" ? 8 : 4;
      const R = 0.056;
      const r = n === 4 ? 0.015 : n === 6 ? 0.021 : 0.026;
      const s = starShape(R, r, n);
      const hole = new Path();
      hole.absarc(0, 0, 75e-4, 0, 2 * PI, true);
      s.holes.push(hole);
      const t = 25e-4;
      const g = extrude(s, t, { bevel: 12e-4, bevelSegs: 1, curveSegs: 12, deg: 30 });
      g.rotateX(HALF);
      const y = 15e-4 + t / 2 + 12e-4;
      b.add(g, c.m("steel"), { p: [0, y, 0] });
      const top = y + t / 2 + 12e-4;
      for (const s2 of [1, -1]) {
        const hub = lathe([[9e-3, 0], [0.019, 0], [0.0195, 8e-4], [0.019, 15e-4], [9e-3, 15e-4], [9e-3, 0]], 28, 40);
        if (s2 < 0) hub.rotateX(PI);
        b.add(hub, c.m("hub"), { p: [0, s2 > 0 ? top - 2e-4 : 17e-4, 0] });
        b.add(torus(85e-4, 11e-4, 6, 20).rotateX(HALF), c.m("rivet"), { p: [0, s2 > 0 ? top + 12e-4 : 12e-4, 0] });
      }
      b.mark("grip", [0, y, -0.012], gripRot([1, 0, 0], [0, 0, 1]));
      b.mark("tip", [0, y, R], aim([0, 0, 1]));
    }
  },
  boxingGlove: {
    desc: "Boxing glove, 0.31 m, stands cuff-down: shaped padded fist with a knuckle roll, flatter palm and finger-curl lobe, white piping seam, thumb joined along its length, white cuff band and a wrapped velcro strap with a pull tab; right or left hand; `knuckles` (+Z = punch direction, here +Y)",
    category: "sports",
    tags: ["boxing", "glove", "punch", "fight", "workout"],
    variants: ["right", "left"],
    slots: { leather: "lacquer.red", band: "paint.white", strap: "rubber.black" },
    anchors: ["knuckles", "grip"],
    tool: { shape: "compact", forward: [0, 1, 0], tip: "knuckles" },
    heroScale: 1.2,
    gallery: { left: { variant: "left", slots: { leather: "paint.secondary" } } },
    build(c) {
      const b = c.b;
      const lea = c.m("leather");
      const s = c.variant === "left" ? 1 : -1;
      const zs = [1, 1, 0.84];
      b.add(lathe([[0, 0], [0.05, 0], [0.055, 5e-3], [0.057, 0.03], [0.058, 0.13], [0, 0.13]], 22, 40), lea, { s: zs });
      b.add(lathe([[0.0585, 0.034], [0.0612, 0.038], [0.0612, 0.082], [0.0585, 0.086]], 22, 40), c.m("strap"), { s: zs });
      b.add(lathe([[0.0585, 0.096], [0.0618, 0.1], [0.0618, 0.124], [0.0585, 0.128]], 22, 40), c.m("band"), { s: zs });
      b.add(lathe([[0.0608, 0.04], [0.0645, 0.042], [0.0645, 0.08], [0.0608, 0.082]], 22, 40, -1.3, 2.6), c.m("strap"), { s: zs });
      for (const y of [0.0445, 0.0775]) b.add(lathe([[0.0644, y - 1e-3], [0.0652, y], [0.0644, y + 1e-3]], 22, 0, -1.3, 2.6), c.m("band"), { s: zs });
      const tabA = s * 1.3;
      b.add(rbox(0.012, 0.044, 0.02, 5e-3), c.m("strap"), { p: [Math.sin(tabA) * 0.064, 0.061, Math.cos(tabA) * 0.064 * 0.84], r: [0, tabA, 0] });
      const RX = 0.072;
      const RY = 0.11;
      const RZ = 0.064;
      const fistPt = (x, y, z) => {
        const back = Math.max(0, Math.min(1, (z + 0.25) / 0.6));
        const kn = 0.02 * Math.exp(-((y - 0.58) ** 2) / 0.018) * back - 7e-3 * Math.exp(-((y - 0.3) ** 2) / 8e-3) * back;
        const lobe = 8e-3 * Math.exp(-((y - 0.42) ** 2) / 0.04) * Math.max(0, -z);
        let px = x * (RX + kn * 0.5 + lobe * 0.3);
        const py = y * (RY + kn * 0.4);
        let pz = z * (RZ + kn + lobe);
        if (z < 0) pz *= 0.84 + 0.16 * Math.max(0, Math.min(1, (y - 0.15) / 0.5));
        if (y < -0.3) {
          const k = 1 - 0.2 * ((-y - 0.3) / 0.7) ** 1.5;
          px *= k;
          pz *= k;
        }
        if (y > 0) pz -= y * y * 0.012;
        return [px, py, pz];
      };
      const fist = ellipsoid(1, 1, 1, 28, 18);
      deform(fist, (v) => {
        const [x, y, z] = fistPt(v.x, v.y, v.z);
        v.set(x, y, z);
      });
      const FC = [0, 0.2, -2e-3];
      b.add(fist, lea, { p: FC });
      const seam = [];
      for (let i = 0; i <= 28; i++) {
        const al = -1.15 + i / 28 * (PI + 2.3);
        const d = new Vector3(Math.cos(al), Math.sin(al), -0.32).normalize();
        const q = fistPt(d.x, d.y, d.z);
        seam.push([q[0] + FC[0] + d.x * 12e-4, q[1] + FC[1] + d.y * 12e-4, q[2] + FC[2] + d.z * 12e-4]);
      }
      b.add(sweep(seam, 22e-4, { seg: 40, radial: 5, caps: true }), c.m("band"));
      const th = [[s * 0.042, 0.13, -0.026], [s * 0.066, 0.17, -0.04], [s * 0.066, 0.212, -0.05], [s * 0.046, 0.242, -0.056]];
      b.add(sweep(th, (t) => 0.024 - 5e-3 * t, { seg: 12, radial: 10, caps: [true, "round"] }), lea);
      b.add(ellipsoid(0.02, 0.055, 0.024, 12, 8), lea, { p: [s * 0.054, 0.186, -0.03], r: [0.22, 0, -s * 0.15] });
      b.mark("knuckles", [0, 0.305, -0.012], aim([0, 1, 0], [0, 0, 1]));
      b.mark("grip", [0, 0.17, 0], gripRot([0, 1, 0], [0, 0, 1]));
    }
  },
  focusMitt: {
    desc: "Focus mitt (punch mitt), 0.21 x 0.28 m curved padded oval: thick domed face (+Z) cupped top to bottom, red bullseye, white piped rim, and on the back a padded glove pocket (dark wrist opening at the bottom, finger compartment) held by a wide strap",
    category: "sports",
    tags: ["boxing", "mitt", "pad", "punch", "trainer", "workout"],
    slots: { pad: "lacquer.black", target: "lacquer.red", ring: "paint.white", strap: "fabric.accent" },
    anchors: ["face", "grip"],
    tool: { shape: "shield", forward: [0, 0, 1], tip: "face" },
    heroScale: 1.2,
    build(c) {
      const b = c.b;
      const pad = c.m("pad");
      const RX = 0.105;
      const RY = 0.14;
      const Y = 0.15;
      const curve = (x, y) => 0.034 * (y / RY) ** 2 - 0.012 * (x / RX) ** 2;
      const front = (e) => 0.016 + 0.034 * (1 - e * e);
      const faceZ = (x, y) => front(Math.sqrt((x / RX) ** 2 + (y / RY) ** 2)) + curve(x, y);
      const back = [[0, -0.018], [0.5, -0.019], [0.8, -0.018], [0.9, -0.015]];
      const rim = [[0.9, -0.015], [0.96, -0.01], [0.99, -4e-3], [1, 2e-3], [0.99, 8e-3], [0.96, 0.013], [0.92, front(0.92)]];
      const face = [[0.92, front(0.92)], [0.8, front(0.8)], [0.65, front(0.65)], [0.45, front(0.45)], [0.25, front(0.25)], [0, front(0)]];
      const shell = (pts) => {
        const g = lathe(pts, 36, 0);
        g.rotateX(HALF);
        g.scale(RX, RY, 1);
        return deform(g, (v) => {
          v.z += curve(v.x, v.y);
        });
      };
      b.add(shell(back), pad, { p: [0, Y, 0] });
      b.add(shell(rim), c.m("ring"), { p: [0, Y, 0] });
      b.add(shell(face), pad, { p: [0, Y, 0] });
      const onFace = (g, lift) => {
        g.rotateX(HALF);
        return deform(g, (v) => {
          v.z += faceZ(v.x, v.y) + lift;
        });
      };
      b.add(onFace(ringY(0, 0.048, 36, 0, 2 * PI, 4), 15e-4), c.m("target"), { p: [0, Y, 0] });
      b.add(onFace(ringY(0.048, 0.06, 40), 15e-4), c.m("ring"), { p: [0, Y, 0] });
      const PX = 0.064;
      const PY = 0.105;
      const PZ = 0.04;
      const pyc = -0.012;
      const pocketZ = (x, y) => {
        const q = 1 - (x / PX) ** 2 - ((y - pyc) / PY) ** 2;
        return -0.017 + curve(x, y) - PZ * Math.sqrt(Math.max(0, q));
      };
      const pocket = ellipsoid(1, 1, 1, 20, 14);
      deform(pocket, (v) => {
        const x = v.x * PX;
        const y = pyc + v.y * PY;
        const fing = 8e-3 * Math.exp(-((v.y - 0.55) ** 2) / 0.05);
        const z = v.z < 0 ? pocketZ(x, y) - fing * Math.sqrt(Math.max(0, 1 - v.x * v.x)) : -0.012 + curve(x, y);
        v.set(x, y, z);
      });
      b.add(pocket, pad, { p: [0, Y, 0] });
      const oy = pyc - PY * 0.78;
      b.add(ellipsoid(0.036, 0.016, 6e-3, 18, 8), "mouth.dark", { p: [0, Y + oy, pocketZ(0, oy) + 2e-3], r: [-0.64, 0, 0] });
      const sp = [];
      const sy = 0.012;
      for (let i = 0; i <= 14; i++) {
        const x = -0.084 + i / 14 * 0.168;
        const z = Math.abs(x) < PX ? Math.min(pocketZ(x, sy), -0.017 + curve(x, sy)) : -0.017 + curve(x, sy);
        sp.push([x, Y + sy, z - 4e-3]);
      }
      b.add(sweep(sp, () => [4e-3, 0.024], { seg: 18, radial: 8, up: [0, 0, 1], caps: true }), c.m("strap"));
      b.mark("face", [0, Y, faceZ(0, 0)]);
      b.mark("grip", [0, Y, -0.04], gripRot([0, 1, 0], [0, 0, 1]));
    }
  },
  punchingBag: {
    desc: "Punching bag: 1.0 m heavy bag on 4 chains from a ceiling swivel (1.58 m overall) or a 0.25 m pear speed bag on a swivel under a thick rebound board held by L-bracket arms from a wall plate; `swing` part pivots at the swivel (anchor `pivot`), `face` on the front, `hang` at the mount",
    category: "sports",
    tags: ["boxing", "heavy bag", "speed bag", "punch", "gym", "workout"],
    variants: ["heavy", "speed"],
    slots: { body: "lacquer.red", band: "paint.white", trim: "rubber.black", metal: "metal.chrome", mount: "metal.dark", board: "wood.dark" },
    anchors: ["pivot", "face", "hang"],
    heroScale: 1,
    budget: "large",
    states: {
      swing: {
        desc: "swing angle -1..1 (about X at the swivel, 0.35 rad at 1)",
        default: 0,
        range: [-1, 1],
        apply: (obj, v) => {
          const s = obj.getObjectByName("swing");
          if (s) s.rotation.x = 0.35 * Number(v);
        }
      }
    },
    gallery: { speed: { variant: "speed" }, swinging: { state: { swing: 0.6 } } },
    build(c) {
      const b = c.b;
      const metal = c.m("metal");
      if (c.variant === "speed") {
        const mount = c.m("mount");
        const dk = 0.345;
        const dt = 0.055;
        const yA = dk + dt;
        b.add(rbox(0.5, 0.42, 0.025, 8e-3), mount, { p: [0, 0.24, -0.4125] });
        for (const x of [-0.15, 0.15]) {
          b.add(rbox(0.045, 0.04, 0.53, 8e-3), mount, { p: [x, yA + 0.02, -0.135] });
          frameRail(b, { pts: [[x, 0.08, -0.395], [x, yA - 4e-3, -0.05]], box: [0.035, 0.03], look: mount });
          b.add(rbox(0.07, 0.07, 0.012, 4e-3), mount, { p: [x, 0.09, -0.394] });
          for (const y of [0.07, 0.4]) {
            const bolt = cyl(9e-3, 6e-3, 10);
            bolt.rotateX(HALF);
            b.add(bolt, metal, { p: [x + 0.1 * Math.sign(x), y, -0.4] });
          }
        }
        b.add(lathe([[0, dk], [0.272, dk], [0.282, dk + 8e-3], [0.282, dk + dt - 8e-3], [0.272, dk + dt], [0, dk + dt]], 48, 40), c.m("board"));
        b.add(lathe([[0.281, dk + 4e-3], [0.29, dk + 0.01], [0.29, dk + dt - 0.01], [0.281, dk + dt - 4e-3]], 48, 40), c.m("trim"));
        b.add(lathe([[0, dk - 8e-3], [0.045, dk - 8e-3], [0.047, dk - 4e-3], [0.045, dk + 1e-3], [0, dk + 1e-3]], 24, 40), metal);
        b.add(lathe([[0, dk - 0.032], [0.014, dk - 0.032], [0.02, dk - 0.02], [0.016, dk - 8e-3], [0, dk - 8e-3]], 16, 40), metal);
        const pv = dk - 0.038;
        const sw2 = b.part("swing", { p: [0, pv, 0] });
        sw2.add(sphere(0.011, 12, 8), metal);
        sw2.add(rod([0, -6e-3, 0], [0, -0.03, 0], 5e-3, 5e-3, 8), metal);
        sw2.add(torus(0.011, 3e-3, 6, 14), metal, { p: [0, -0.037, 0] });
        const bt = -0.045;
        const prof = [[0, 0], [0.038, 6e-3], [0.072, 0.03], [0.09, 0.07], [0.089, 0.11], [0.076, 0.15], [0.054, 0.188], [0.034, 0.218], [0.022, 0.238], [0.014, 0.246], [0, 0.25]];
        sw2.add(lathe(prof, 28, 50), c.m("body"), { p: [0, bt - 0.25, 0] });
        sw2.add(lathe([[0.0885, 0.075], [0.0915, 0.079], [0.0915, 0.097], [0.0885, 0.101]], 28, 40), c.m("band"), { p: [0, bt - 0.25, 0] });
        sw2.add(lathe([[0.023, 0.234], [0.026, 0.236], [0.017, 0.249], [0, 0.2515]], 16, 40), c.m("trim"), { p: [0, bt - 0.25, 0] });
        b.mark("pivot", [0, pv, 0]);
        sw2.mark("face", [0, bt - 0.16, 0.09]);
        b.mark("hang", [0, 0.24, -0.425], aim([0, 0, -1]));
        return;
      }
      const R = 0.175;
      const top = 1.42;
      const sw = b.part("swing", { p: [0, top, 0] });
      const o = (y) => [0, y - top, 0];
      sw.add(lathe([[0, 0], [0.12, 0], [0.163, 0.012], [R, 0.05], [R, 0.95], [0.163, 0.988], [0.12, 1], [0, 1]], 36, 40), c.m("body"), { p: o(0) });
      for (const y of [0.12, 0.82]) sw.add(lathe([[R - 1e-3, y], [R + 4e-3, y + 5e-3], [R + 4e-3, y + 0.055], [R - 1e-3, y + 0.06]], 36, 40), c.m("band"), { p: o(0) });
      sw.add(lathe([[0, 0.999], [0.13, 0.999], [0.135, 1.006], [0.13, 1.013], [0, 1.013]], 36, 40), c.m("trim"), { p: o(0) });
      sw.add(lathe([[R + 5e-4, 0.885], [R + 4e-3, 0.89], [R + 4e-3, 0.95], [0.165, 0.99], [0.122, 1.004], [0, 1.0045]], 36, 40), c.m("trim"), { p: o(0) });
      sw.add(lathe([[0, -45e-4], [0.122, -4e-3], [0.165, 0.01], [R + 4e-3, 0.05], [R + 4e-3, 0.075], [R + 5e-4, 0.08]], 36, 40), c.m("trim"), { p: o(0) });
      sw.add(lathe([[R + 1e-3, 0.28], [R + 5e-3, 0.285], [R + 5e-3, 0.715], [R + 1e-3, 0.72]], 6, 40, -0.42, 0.84), c.m("trim"), { p: o(0) });
      sw.add(lathe([[R + 5e-3, 0.32], [R + 75e-4, 0.325], [R + 75e-4, 0.675], [R + 5e-3, 0.68]], 4, 40, -0.2, 0.4), c.m("band"), { p: o(0) });
      sw.add(rod([0, 0.06 - top, -R - 2e-3], [0, 0.94 - top, -R - 2e-3], 3e-3, 3e-3, 6), c.m("trim"));
      for (let k = 0; k < 4; k++) {
        const a = PI / 4 + k * PI / 2;
        const x = Math.cos(a) * 0.12;
        const z = Math.sin(a) * 0.12;
        sw.add(torus(0.012, 3e-3, 6, 12), metal, { p: [x, 1.025 - top, z], r: [0, -a + HALF, 0] });
        chain(sw, { a: [x, 1.037 - top, z], b: [0, -0.04, 0], link: 0.024, wire: 26e-4, look: metal });
      }
      sw.add(lathe([[0, -0.045], [0.014, -0.045], [0.016, -0.02], [0.01, 0], [0, 0]], 14, 40), metal);
      spring(b.at({ p: [0, top, 0] }), { r: 0.014, len: 0.1, turns: 7, wire: 25e-4, look: metal });
      b.add(torus(0.012, 35e-4, 6, 12), metal, { p: [0, top + 0.112, 0] });
      b.add(rbox(0.14, 0.014, 0.14, 5e-3), c.m("mount"), { p: [0, top + 0.131, 0] });
      b.mark("pivot", [0, top, 0]);
      sw.mark("face", [0, 0.55 - top, R]);
      b.mark("hang", [0, top + 0.138, 0], aim([0, 1, 0], [0, 0, 1]));
    }
  },
  punchPad: {
    desc: "Wall punch-pad target, 0.36 m: foam pad on a thin dark wall plate with a red edge trim and grey back cover with a light ring that switches colour (state `glow`: off / interact / ok / bad / hot / warm); square or round; `face` anchor",
    category: "sports",
    tags: ["boxing", "punch", "reaction", "target", "pad", "workout", "fitness"],
    variants: ["square", "round"],
    slots: { pad: "paint.primary", plate: "plastic.dark", trim: "lacquer.red", back: "plastic.grey", centre: "paint.white", screws: "metal.chrome" },
    anchors: ["face", "mount"],
    heroScale: 1,
    states: {
      glow: {
        desc: "ring light colour",
        default: "interact",
        values: ["off", "interact", "ok", "bad", "hot", "warm"],
        apply: (obj, v) => setPartLook(obj, "ring", v === "off" ? "plastic.grey" : `glow.${String(v)}`)
      }
    },
    gallery: { round: { variant: "round", state: { glow: "ok" } }, off: { state: { glow: "off" } } },
    build(c) {
      const b = c.b;
      const Y = 0.18;
      const pt = 0.015;
      b.add(rbox(0.345, 0.345, pt, 6e-3), c.m("plate"), { p: [0, Y, pt / 2] });
      const fr = rrectShape(0.36, 0.36, 0.02);
      fr.holes.push(rrectShape(0.338, 0.338, 0.01));
      const frame = extrude(fr, 0.016, { bevel: 15e-4, curveSegs: 4 });
      b.add(frame, c.m("trim"), { p: [0, Y, 9e-3] });
      b.add(rbox(0.33, 0.33, 4e-3, 4e-3), c.m("back"), { p: [0, Y, -15e-4] });
      b.add(rbox(0.22, 0.04, 8e-3, 3e-3), c.m("plate"), { p: [0, Y + 0.1, -6e-3] });
      for (const x of [-0.145, 0.145]) {
        for (const y of [0.04, 0.32]) {
          const s = cyl(8e-3, 4e-3, 10);
          s.rotateX(HALF);
          b.add(s, c.m("screws"), { p: [x, y, pt] });
        }
      }
      const z0 = pt + 0.01;
      const round = c.variant === "round";
      if (round) {
        const gk = cyl(0.122, 0.0115, 32);
        gk.rotateX(HALF);
        b.add(gk, "rubber.black", { p: [0, Y, pt - 5e-4] });
        const g = lathe([[0, 0], [0.128, 0], [0.137, 6e-3], [0.141, 0.02], [0.137, 0.036], [0.124, 0.05], [0.1, 0.059], [0.06, 0.065], [0, 0.067]], 40, 50);
        g.rotateX(HALF);
        b.add(g, c.m("pad"), { p: [0, Y, z0] });
      } else {
        b.add(rbox(0.26, 0.26, 0.0115, 4e-3), "rubber.black", { p: [0, Y, pt + 5e-3] });
        b.add(rbox(0.28, 0.28, 0.06, 0.026), c.m("pad"), { p: [0, Y, z0 + 0.03] });
      }
      const fz = round ? z0 + 0.067 : z0 + 0.06;
      const rz = round ? z0 + 0.059 : fz;
      const ring = b.part("ring", { p: [0, Y, rz] });
      ring.add(torus(0.095, 9e-3, 8, 48), "glow.interact");
      b.add(ringY(0, 0.042, 32), c.m("centre"), { p: [0, Y, fz + 12e-4], r: [HALF, 0, 0] });
      b.add(ringY(0, 0.016, 20), c.m("plate"), { p: [0, Y, fz + 22e-4], r: [HALF, 0, 0] });
      b.mark("face", [0, Y, fz]);
      b.mark("mount", [0, 0.18, 0], aim([0, 0, -1]));
    }
  },
  flyingDisc: {
    desc: "Flying disc: 27.5 cm frisbee (thin hollow shell, cambered wall with a small rolled lip, flight rings, printed star logo) or a 21 cm, 2 cm tall one-colour golf driver (flat flight plate, bevelled shoulder, sharp wing, hot-foil ring-and-star stamp); lies flat; `rim` at the front edge",
    category: "sports",
    tags: ["frisbee", "disc", "disc golf", "throw", "beach", "park"],
    variants: ["frisbee", "golf"],
    slots: { body: "plastic.primary", stripe: "plastic.white", stamp: "ink" },
    anchors: ["rim", "grip"],
    tool: { shape: "compact", forward: [0, 0, 1], tip: "rim" },
    heroScale: 1.3,
    gallery: { golf: { variant: "golf", slots: { body: "plastic.accent" } } },
    build(c) {
      const b = c.b;
      const body = c.m("body");
      const st = c.m("stripe");
      const golf = c.variant === "golf";
      const R = golf ? 0.106 : 0.1375;
      const H = golf ? 0.0215 : 0.0335;
      if (golf) {
        b.add(lathe([[0, 0.0165], [0.072, 0.0158], [0.076, 0.0125], [0.078, 2e-3], [0.081, 0], [0.091, 0], [0.098, 35e-4], [0.1045, 72e-4], [0.1058, 81e-4]], 56, 40), body);
        b.add(lathe([[0.1058, 81e-4], [0.1064, 86e-4], [0.1058, 93e-4]], 56, 0), st);
        b.add(lathe([[0.1058, 93e-4], [0.1048, 0.0102], [0.098, 0.0128], [0.09, 0.0162], [0.082, 0.0196], [0.076, 0.0206], [0.04, 0.021], [0, 0.0211]], 56, 30), body);
        const ink = c.m("stamp");
        b.add(ringY(0.03, 0.033, 48), ink, { p: [0, 0.02125, -6e-3] });
        const star = new ShapeGeometry(starShape(0.022, 95e-4, 5));
        star.deleteAttribute("uv");
        star.rotateX(-HALF);
        b.add(star, ink, { p: [0, 0.02125, -6e-3] });
        b.add(box(0.05, 4e-4, 6e-3), ink, { p: [0, 0.0212, 0.04] });
        b.add(box(0.03, 4e-4, 4e-3), ink, { p: [0, 0.0212, 0.051] });
      } else {
        b.add(
          lathe(
            [
              [0, 0.03],
              [0.06, 0.0292],
              [0.112, 0.0262],
              [0.1265, 0.0205],
              [0.1312, 0.012],
              [0.1322, 35e-4],
              [0.1336, 8e-4],
              [0.1356, 0],
              [0.1374, 18e-4],
              [0.1378, 8e-3],
              [0.137, 0.018],
              [0.1335, 0.0265],
              [0.124, 0.0315],
              [0.112, 0.0328],
              [0.06, 0.0334],
              [0, 0.0337]
            ],
            64,
            40
          ),
          body
        );
        for (const r of [0.112, 0.117]) b.add(lathe([[r + 8e-4, 0.0326], [r, 0.0335], [r - 8e-4, 0.0328]], 64, 0), body);
        const logo = new ShapeGeometry(starShape(0.045, 0.019, 5));
        logo.deleteAttribute("uv");
        logo.rotateX(-HALF);
        b.add(logo, st, { p: [0, 0.03385, 4e-3] });
        b.add(box(0.07, 4e-4, 8e-3), st, { p: [0, 0.0337, 0.07] });
      }
      b.mark("rim", [0, H * 0.5, R], aim([0, 0, 1]));
      b.mark("grip", [0, H * 0.6, -R + 0.012], gripRot([1, 0, 0], [0, 0, 1]));
    }
  }
};
function house(b, z, y, k, blue, red, white) {
  const r = [0.152, 0.61, 1.219, 1.829].map((v) => v * k);
  b.add(ringY(0, r[0], 32), white, { p: [0, y, z] });
  b.add(ringY(r[0], r[1], 48), red, { p: [0, y, z] });
  b.add(ringY(r[1], r[2], 64), white, { p: [0, y, z] });
  b.add(ringY(r[2], r[3], 80), blue, { p: [0, y, z] });
}
const partB = {
  discGolfBasket: {
    desc: "Disc-golf chain basket, 1.42 m: weighted base, steel pole, wire basket tray (anchor `basket`), 12 chains hanging from a coloured top band with a hole-number plate",
    category: "sports",
    tags: ["disc golf", "basket", "chains", "frisbee", "target", "park"],
    slots: { pole: "metal.steel", chain: "metal.chrome", band: "paint.accent", basket: "metal.brushed", base: "metal.dark" },
    anchors: ["basket", "top", "label"],
    heroScale: 1,
    budget: "large",
    build(c) {
      const b = c.b;
      const bas = c.m("basket");
      b.add(lathe([[0, 0], [0.22, 0], [0.24, 0.01], [0.23, 0.035], [0.06, 0.055], [0, 0.055]], 36, 40), c.m("base"));
      b.add(rod([0, 0.05, 0], [0, 1.37, 0], 0.021, 0.021, 16), c.m("pole"));
      b.add(lathe([[0, 0.555], [0.29, 0.555], [0.33, 0.6], [0.322, 0.603], [0.287, 0.566], [0, 0.566]], 40, 40), bas);
      b.add(lathe([[0, 0.53], [0.04, 0.53], [0.045, 0.555], [0, 0.555]], 16, 40), bas);
      for (const [y, r] of [[0.6, 45e-4], [0.67, 35e-4], [0.745, 65e-4]]) b.add(torus(0.335, r, 6, 64).rotateX(HALF), y > 0.7 ? c.m("band") : bas, { p: [0, y, 0] });
      for (let k = 0; k < 20; k++) {
        const a = k / 20 * 2 * PI;
        b.add(rod([Math.cos(a) * 0.333, 0.598, Math.sin(a) * 0.333], [Math.cos(a) * 0.335, 0.745, Math.sin(a) * 0.335], 3e-3, 3e-3, 4), bas);
      }
      for (let k = 0; k < 4; k++) {
        const a = PI / 4 + k * PI / 2;
        b.add(rod([0, 0.47, 0], [Math.cos(a) * 0.26, 0.556, Math.sin(a) * 0.26], 7e-3, 7e-3, 6), bas);
        b.add(rod([0, 1.31, 0], [Math.cos(a) * 0.278, 1.31, Math.sin(a) * 0.278], 7e-3, 7e-3, 6), bas);
      }
      const band = c.m("band");
      b.add(lathe([[0.276, 1.28], [0.29, 1.28], [0.293, 1.29], [0.293, 1.35], [0.29, 1.36], [0.276, 1.36], [0.276, 1.28]], 48, 40), band);
      b.add(lathe([[0.29, 1.36], [0.22, 1.39], [0.1, 1.41], [0, 1.415]], 40, 40), band);
      b.add(torus(0.265, 4e-3, 6, 48).rotateX(HALF), bas, { p: [0, 1.275, 0] });
      b.add(lathe([[0, 0.84], [0.045, 0.84], [0.047, 0.88], [0, 0.88]], 16, 40), bas);
      for (let k = 0; k < 12; k++) {
        const a = k / 12 * 2 * PI + 0.13;
        const P = (r, y) => [Math.cos(a) * r, y, Math.sin(a) * r];
        lightChain(b, [P(0.265, 1.272), P(0.2, 1.06), P(0.1, 0.91), P(0.047, 0.865)], 0.04, 34e-4, c.m("chain"));
      }
      labelPlate(b.at({ p: [0, 1.32, 0.296] }), { w: 0.07, h: 0.05, text: String(1 + Math.floor(c.rnd() * 9)), bg: "paint.white", fg: "ink", plate: "plastic.dark" });
      b.mark("basket", [0, 0.567, 0]);
      b.mark("top", [0, 1.415, 0]);
      b.mark("label", [0, 1.32, 0.297]);
    }
  },
  cornholeBoard: {
    desc: "Cornhole board, 0.61 x 1.22 m sloped deck (front 8 cm, back 30 cm) with a 15 cm hole near the back, painted frame, stripe and hole ring; `withBags` adds three bean bags",
    category: "sports",
    tags: ["cornhole", "bean bag", "toss", "lawn game", "backyard", "party"],
    variants: ["board", "withBags"],
    slots: { deck: "wood.light", frame: "paint.primary", stripe: "paint.secondary", ring: "paint.white", legs: "wood.mid", bagA: "fabric.primary", bagB: "fabric.secondary" },
    anchors: ["hole", "surface"],
    heroScale: 1,
    gallery: { withBags: { variant: "withBags" } },
    build(c) {
      const b = c.b;
      const th = Math.atan2(0.225, 1.22);
      const D = b.at({ p: [0, 0.195, 0], r: [th, 0, 0] });
      const s = polyShape([[-0.305, -0.61], [0.305, -0.61], [0.305, 0.61], [-0.305, 0.61]]);
      const hole = new Path();
      hole.absarc(0, 0.381, 0.0762, 0, 2 * PI, true);
      s.holes.push(hole);
      const g = extrude(s, 0.016, { bevel: 2e-3, curveSegs: 24 });
      g.rotateX(-HALF);
      D.add(g, c.m("deck"), { p: [0, -0.01, 0] });
      D.add(box(0.57, 2e-3, 0.14), c.m("stripe"), { p: [0, 1e-3, 0.2] });
      D.add(ringY(0.0762, 0.096, 40), c.m("ring"), { p: [0, 12e-4, -0.381] });
      D.add(lathe([[0.0755, -1e-3], [0.0755, -0.07], [0, -0.07]], 32, 0), "mouth.dark", { p: [0, 0, -0.381] });
      const fr = c.m("frame");
      for (const x of [-0.315, 0.315]) D.add(rbox(0.02, 0.085, 1.26, 6e-3), fr, { p: [x, -0.04, 0] });
      for (const z of [-0.62, 0.62]) D.add(rbox(0.61, 0.085, 0.02, 6e-3), fr, { p: [0, -0.04, z] });
      const legTops = [];
      for (const x of [-0.25, 0.25]) {
        const top = D.point([x, -0.06, -0.55]);
        legTops.push(top);
        frameRail(b, { pts: [top, [x, 0, top[2] + 0.03]], box: [0.06, 0.03], look: c.m("legs") });
        const bolt = cyl(8e-3, 0.012, 8);
        bolt.rotateZ(HALF);
        b.add(bolt, "metal.steel", { p: [x > 0 ? x + 0.0335 : x - 0.0215, top[1], top[2]] });
      }
      const lt = legTops[0];
      b.add(rbox(0.44, 0.05, 0.02, 6e-3), c.m("legs"), { p: [0, lt[1] * 0.45, lt[2] + 0.03 * 0.55 + 0.02] });
      D.mark("hole", [0, 0, -0.381]);
      D.mark("surface", [0, 0, 0]);
      if (c.variant === "withBags") {
        bagGeo(D, c.m("bagA"), "fabric.light", 1, { p: [0.1, 0, 0.12], r: [0, 0.4, 0] });
        bagGeo(D, c.m("bagB"), "fabric.light", 2, { p: [-0.12, 0, -0.12], r: [0, -0.3, 0] });
        bagGeo(b, c.m("bagA"), "fabric.light", 3, { p: [0.2, 0, 0.85], r: [0, 1.1, 0] });
      }
    }
  },
  beanBag: {
    desc: "Bean bag, 15 cm square puffy corn-filled bag with a self-coloured welt seam and a light lock-stitch line round the top (cornhole, bucket toss)",
    category: "sports",
    tags: ["bean bag", "cornhole", "toss", "throw"],
    variants: ["primary", "secondary", "accent"],
    slots: { fabric: "fabric.primary", seam: "fabric.light" },
    anchors: ["grip"],
    tool: { shape: "compact", forward: [0, 1, 0] },
    heroScale: 1.3,
    gallery: { secondary: { variant: "secondary" }, accent: { variant: "accent" } },
    build(c) {
      const look = c.m("fabric", c.variant === "secondary" ? "fabric.secondary" : c.variant === "accent" ? "fabric.accent" : "fabric.primary");
      bagGeo(c.b, look, c.m("seam", "fabric.light"), c.seed % 97);
      c.b.mark("grip", [0, 0.02, 0], gripRot([0, 0, 1], [0, 1, 0]));
    }
  },
  horseshoe: {
    desc: "Pitching horseshoe, 18 x 13 cm U, lies flat with the open end +Z: straight parallel arms, 9 cm opening, 2 x 1.2 cm bar with a recessed nail channel (4 holes a side), heel calks, toe calk and toe clip; dark steel with worn lighter top edges, or painted",
    category: "sports",
    tags: ["horseshoe", "toss", "pitch", "lawn game", "ringer", "farm"],
    variants: ["steel", "painted"],
    slots: { shoe: "metal.dark", edge: "metal.steel", groove: "ink" },
    anchors: ["grip", "tip"],
    tool: { shape: "compact", forward: [0, 0, 1] },
    heroScale: 1.3,
    gallery: { painted: { variant: "painted" } },
    build(c) {
      const painted = c.variant === "painted";
      const shoe = c.m("shoe", painted ? "paint.primary" : "metal.dark");
      horseshoeGeo(c.b, shoe, c.m("groove"), painted && !c.overridden("edge") ? shoe : c.m("edge"));
      c.b.mark("grip", [0.055, 0.0125, 0.04], gripRot([0, 0, 1], [0, 1, 0]));
      c.b.mark("tip", [0, 0.0125, -0.09], aim([0, 0, -1]));
    }
  },
  horseshoeStake: {
    desc: "Horseshoe pit: 0.92 x 1.5 m timber-framed clay box with low 0.3 m backboards at both ends and a 2.5 cm rusty steel stake standing 0.4 m above the clay, leaning 12 deg towards the thrower (+Z), visibility cap, a horseshoe in the clay; or a lone stake on an irregular lawn patch with a dirt ring",
    category: "sports",
    tags: ["horseshoe", "stake", "pit", "lawn game", "toss"],
    variants: ["pit", "lawn"],
    slots: { stake: "metal.iron", cap: "paint.accent", frame: "wood.mid", ground: "grass", shoe: "metal.dark" },
    anchors: ["stake", "top"],
    heroScale: 1,
    gallery: { lawn: { variant: "lawn" } },
    build(c) {
      const b = c.b;
      const pit = c.variant !== "lawn";
      let y0 = 0.03;
      if (pit) {
        y0 = 0.08;
        const fr = c.m("frame");
        for (const x of [-0.435, 0.435]) b.add(rbox(0.05, 0.12, 1.5, 8e-3), fr, { p: [x, 0.06, 0] });
        for (const z of [-0.725, 0.725]) b.add(rbox(0.82, 0.12, 0.05, 8e-3), fr, { p: [0, 0.06, z] });
        const clay = surface(30, 48, (u, v) => {
          const x = (u - 0.5) * 0.83;
          const z = (v - 0.5) * 1.41;
          const edge = Math.min(0.415 - Math.abs(x), 0.705 - Math.abs(z));
          const d2 = x * x + z * z;
          return [x, y0 + 0.014 * noise3(x * 7, 0, z * 7, c.seed) + 6e-3 * noise3(x * 34, 1, z * 34, c.seed) - 0.02 * Math.exp(-d2 * 30) + 8e-3 * Math.exp(-((Math.sqrt(d2) - 0.25) ** 2) * 200) + 6e-3 * Math.exp(-edge * 25), z];
        }, { flip: true }).toNonIndexed();
        tint(clay, (x, _y, z) => {
          const edge = Math.min(0.415 - Math.abs(x), 0.705 - Math.abs(z));
          const rake = 0.04 * Math.sin(x * 160 + noise3(x * 6, 3, z * 6, c.seed) * 4);
          return (0.84 + 0.2 * noise3(x * 14, 2, z * 14, c.seed + 5) + rake) * (0.85 + 0.15 * Math.min(1, edge / 0.05));
        });
        b.add(clay, M(11563071, "flat"));
        for (const s of [-1, 1]) {
          b.add(rbox(0.92, 0.3, 0.05, 0.01), fr, { p: [0, 0.15, s * 0.78] });
          b.add(rbox(0.94, 0.03, 0.07, 8e-3), c.m("cap"), { p: [0, 0.315, s * 0.78] });
          for (const x of [-0.4, 0.4]) b.add(rbox(0.06, 0.3, 0.06, 0.01), fr, { p: [x, 0.15, s * 0.83] });
        }
        horseshoeGeo(b.at({ p: [0.21, y0 - 0.012, 0.36], r: [0.06, 0.7, -0.1] }), c.m("shoe"), "ink");
      } else {
        const rag = (r2, amp, sd) => (a) => r2 * (1 + amp * (noise3(Math.cos(a) * 1.3 + 3, Math.sin(a) * 1.3 + 3, 0, sd) - 0.5) * 2);
        const patch = (R, h, base, sd, fine) => surface(48, 9, (u, v) => {
          const a = u * 2 * PI;
          const r2 = R(a) * v;
          const x = Math.cos(a) * r2;
          const z = Math.sin(a) * r2;
          return [x, base + h * (1 - v * v) + (1 - v) * 4e-3 * noise3(x * fine, 0, z * fine, sd), z];
        }, { closedU: true });
        const grass = patch(rag(0.36, 0.14, c.seed), 0.012, 8e-4, c.seed + 1, 30).toNonIndexed();
        tint(grass, (x, _y, z) => 0.8 + 0.28 * noise3(x * 14, 0, z * 14, c.seed + 2));
        b.add(grass, M(c.slot("ground"), "flat"));
        const dirt = patch(rag(0.13, 0.16, c.seed + 9), 5e-3, 0.011, c.seed + 3, 45).toNonIndexed();
        tint(dirt, (x, _y, z) => 1.15 + 0.3 * noise3(x * 25, 0, z * 25, c.seed + 4));
        b.add(dirt, M("soil", "flat"));
        y0 = 0.016;
      }
      const lean = 0.21;
      const L = 0.41;
      const r = 0.0125;
      const top = [0, y0 + L * Math.cos(lean), L * Math.sin(lean)];
      const rust = c.m("stake", 9063212);
      b.add(rod([0, y0 - 0.02, -4e-3], top, r, r, 14), rust);
      b.add(rod([0, y0 + (L - 0.05) * Math.cos(lean), (L - 0.05) * Math.sin(lean)], [top[0], top[1] + 3e-3, top[2] + 1e-3], r + 1e-3, r + 1e-3, 14), c.m("cap"));
      b.add(lathe([[0, -4e-3], [r + 0.012, -4e-3], [r + 6e-3, 4e-3], [r - 2e-3, 8e-3], [0, 8e-3]], 14, 40), rust, { p: [0, y0, 0] });
      b.mark("stake", [0, y0, 0]);
      b.mark("top", top);
    }
  },
  curlingStone: {
    desc: "Curling stone, 29 cm granite with a lighter striking band, coloured cap and goose-neck handle (red / yellow), or a 6 cm tabletop stone; handle points back (-Z), travel +Z. heroScale 1.5 so stones read on a sheet",
    category: "sports",
    tags: ["curling", "stone", "rock", "ice", "winter", "olympic", "tabletop"],
    variants: ["red", "yellow", "tabletopRed", "tabletopYellow"],
    slots: { handle: "lacquer.red", granite: "stone.dark", band: "stone.light", bolt: "metal.chrome" },
    anchors: ["grip", "handle"],
    tool: { shape: "compact", forward: [0, 0, 1] },
    heroScale: 1.5,
    gallery: { yellow: { variant: "yellow" }, tabletop: { variant: "tabletopYellow" } },
    build(c) {
      const yellow = c.variant.toLowerCase().includes("yellow");
      const b = c.variant.startsWith("tabletop") ? c.b.at({ s: 0.2 }) : c.b;
      const gr = M(c.slot("granite"), "satin");
      const hl = c.m("handle", yellow ? 15777578 : 13116459);
      b.add(lathe([[0, 0.012], [0.055, 0.012], [0.062, 4e-3], [0.066, 0], [0.072, 0], [0.078, 4e-3], [0.1, 0.014], [0.125, 0.028], [0.14, 0.042], [0.145, 0.05]], 44, 40), gr);
      b.add(lathe([[0.145, 0.05], [0.1458, 0.057], [0.145, 0.064]], 44, 40), c.m("band"));
      b.add(lathe([[0.145, 0.064], [0.14, 0.072], [0.125, 0.086], [0.1, 0.1], [0.075, 0.109], [0.062, 0.112], [0, 0.113]], 44, 40), gr);
      b.add(lathe([[0.062, 0.111], [0.065, 0.114], [0.062, 0.12], [0.04, 0.122], [0, 0.123]], 36, 40), hl);
      const sh = roundShape([[-0.035, 0.118], [0.035, 0.118], [0.042, 0.135], [0.03, 0.152], [0.14, 0.155], [0.158, 0.163], [0.158, 0.175], [0.14, 0.183], [0, 0.181], [-0.032, 0.163], [-0.042, 0.135]], 0.01, 3);
      const hg = extrude(sh, 0.026, { bevel: 6e-3, curveSegs: 4 });
      hg.rotateY(HALF);
      b.add(hg, hl);
      const bolt = cyl(0.011, 4e-3, 14);
      bolt.rotateX(HALF);
      b.add(bolt, c.m("bolt"), { p: [0, 0.15, 0.04] });
      b.mark("grip", [0, 0.17, -0.1], gripRot([0, 0, 1], [0, 1, 0]));
      b.mark("handle", [0, 0.17, -0.1]);
    }
  },
  curlingSheet: {
    desc: "Curling sheet: shortened 14 x 4.3 m practice sheet or full 45.7 m sheet, both with a house, hog, tee and back lines and a hack at each end (aim at `house` at -Z from the `hack` at +Z; `house2` at +Z), pebbled ice with worn running paths, 25 cm coloured side boards with black rubber bumpers; or a 2.4 m double-ended tabletop curling table (a house at each end, padded side cushions, sunken end gutters, turned legs with aprons and stretchers); `house` (userData.ringRadii), `hack`, `surface`",
    category: "sports",
    tags: ["curling", "ice", "sheet", "house", "rink", "winter", "tabletop"],
    variants: ["short", "full", "tabletop"],
    slots: { ice: "snow", blue: "paint.secondary", red: "lacquer.red", lines: "ink", trim: "paint.primary", wood: "wood.dark" },
    anchors: ["house", "hack", "surface"],
    heroScale: 1,
    budget: "large",
    gallery: { full: { variant: "full" }, tabletop: { variant: "tabletop" } },
    build(c) {
      const b = c.b;
      const ice = c.m("ice", 14937847);
      const blue = c.m("blue", 2908853);
      const red = c.m("red", 13185068);
      const white = M("paint.white");
      const ink = c.m("lines");
      const iceTop = (w, l, y, nx, nz) => {
        const g = surface(nx, nz, (u, v) => [(u - 0.5) * w, y, (v - 0.5) * l], { flip: true });
        tint(g, (x, _y, z) => {
          const n = noise3(x * 2.3, 0, z * 2.3, c.seed) * 0.5 + noise3(x * 11, 3, z * 11, c.seed + 1) * 0.5;
          const path = 0.03 * Math.exp(-((Math.abs(x) - 0.6) ** 2) * 6) * (0.5 + 0.5 * noise3(x * 4, 5, z * 0.4, c.seed + 2));
          return [0.89 + 0.1 * n - path, 0.92 + 0.07 * n - path * 0.7, 1];
        });
        b.add(g, ice);
      };
      if (c.variant === "tabletop") {
        const T = 0.8;
        const wood = c.m("wood");
        const varnish = M("wood.light", "gloss");
        for (const x of [-0.25, 0.25])
          for (const z of [-1.1, 1.1]) {
            b.add(lathe([[0, 0], [0.024, 0], [0.026, 0.012], [0.021, 0.03], [0.026, 0.36], [0.031, T - 0.24], [0.031, T - 0.08], [0, T - 0.08]], 14, 40), wood, { p: [x, 0, z] });
          }
        for (const x of [-0.25, 0.25]) {
          b.add(rbox(0.024, 0.12, 2.14, 6e-3), wood, { p: [x, T - 0.14, 0] });
          b.add(rbox(0.026, 0.04, 2.16, 8e-3), wood, { p: [x, 0.16, 0] });
        }
        for (const z of [-1.1, 1.1]) {
          b.add(rbox(0.46, 0.12, 0.024, 6e-3), wood, { p: [0, T - 0.14, z] });
          b.add(rbox(0.46, 0.04, 0.026, 8e-3), wood, { p: [0, 0.16, z] });
        }
        b.add(rbox(0.026, 0.04, 2.16, 8e-3), wood, { p: [0, 0.16, 0] });
        for (const z of [-1.1, 0, 1.1]) b.add(rbox(0.5, 0.03, 0.03, 8e-3), wood, { p: [0, 0.16, z] });
        b.add(rbox(0.6, 0.08, 2.44, 0.015), wood, { p: [0, T - 0.04, 0] });
        b.add(rbox(0.48, 0.012, 2.04, 4e-3), ice, { p: [0, T + 6e-3, 0] });
        iceTop(0.47, 2.03, T + 0.0122, 4, 24);
        const top = T + 0.0122;
        for (const x of [-0.27, 0.27]) {
          b.add(rbox(0.06, 0.055, 2.44, 0.022), c.m("trim"), { p: [x, T + 0.0275, 0] });
          b.add(rbox(0.018, 0.075, 2.46, 7e-3), varnish, { p: [x + Math.sign(x) * 0.037, T + 0.0215, 0] });
        }
        for (const z of [-1, 1]) {
          b.add(box(0.48, 4e-3, 0.1), "fabric.dark", { p: [0, T - 0.018, z * 1.07] });
          for (const zz of [1.02, 1.12]) b.add(box(0.48, 0.03, 4e-3), wood, { p: [0, T - 3e-3, z * zz] });
          b.add(rbox(0.48, 0.035, 0.05, 0.012), "rubber.black", { p: [0, T + 0.0175, z * 1.16] });
          b.add(rbox(0.6, 0.055, 0.02, 6e-3), varnish, { p: [0, T + 0.0195, z * 1.2] });
        }
        const k = 0.11;
        const ht = 0.76;
        for (const e of [-1, 1]) {
          house(b, e * ht, top + 12e-4, k, blue, red, white);
          stripe(b, -0.235, e * ht, 0.235, e * ht, 5e-3, top + 25e-4, ink);
          stripe(b, -0.235, e * 0.97, 0.235, e * 0.97, 5e-3, top + 25e-4, ink);
          stripe(b, -0.235, e * 0.3, 0.235, e * 0.3, 0.014, top + 25e-4, red);
        }
        stripe(b, 0, -0.99, 0, 0.99, 5e-3, top + 25e-4, ink);
        const h2 = b.part("house", { p: [0, top, -ht] });
        h2.p.g.userData.ringRadii = [0.152, 0.61, 1.219, 1.829].map((v) => v * k);
        b.part("house2", { p: [0, top, ht] }).p.g.userData.ringRadii = [0.152, 0.61, 1.219, 1.829].map((v) => v * k);
        b.mark("hack", [0, top, 1]);
        b.mark("surface", [0, top, 0]);
        return;
      }
      const full = c.variant === "full";
      const L = full ? 45.72 : 14;
      const W = full ? 4.75 : 4.3;
      const yI = 0.05;
      slab(b, W, yI - 1e-3, L, ice, 0.01);
      iceTop(W - 0.01, L - 0.01, yI, 10, full ? 120 : 40);
      const trim = c.m("trim");
      for (const x of [-1, 1]) {
        b.add(rbox(0.07, 0.25, L + 0.24, 0.015), trim, { p: [x * (W / 2 + 0.06), 0.125, 0] });
        b.add(rbox(0.05, 0.06, L, 0.02), "rubber.black", { p: [x * (W / 2 + 5e-3), yI + 0.03, 0] });
        b.add(rbox(0.09, 0.02, L + 0.26, 8e-3), white, { p: [x * (W / 2 + 0.06), 0.26, 0] });
      }
      for (const z of [-1, 1]) {
        b.add(rbox(W + 0.2, 0.25, 0.07, 0.015), trim, { p: [0, 0.125, z * (L / 2 + 0.05)] });
        b.add(rbox(W, 0.06, 0.05, 0.02), "rubber.black", { p: [0, yI + 0.03, z * (L / 2 + 5e-3)] });
        b.add(rbox(W + 0.26, 0.02, 0.09, 8e-3), white, { p: [0, 0.26, z * (L / 2 + 0.05)] });
      }
      const yr = yI + 3e-3;
      const yl = yI + 55e-4;
      const tee = full ? 17.375 : 4.55;
      const hogOff = full ? 6.4 : 3.1;
      const hackOff = full ? 3.66 : 2.2;
      for (const e of [-1, 1]) {
        const zt = e * tee;
        house(b, zt, yr, 1, blue, red, white);
        stripe(b, -W / 2, zt, W / 2, zt, 0.035, yl, ink, 5e-3);
        stripe(b, -W / 2, zt + e * 1.83, W / 2, zt + e * 1.83, 0.035, yl, ink, 5e-3);
        const hog = zt - e * hogOff;
        stripe(b, -W / 2, hog, W / 2, hog, 0.12, yl, red, 5e-3);
        const zh = zt + e * hackOff;
        for (const x of [-0.08, 0.08]) b.add(rbox(0.13, 0.05, 0.2, 0.012), "rubber.black", { p: [x, yI + 0.012, zh] });
        stripe(b, -0.5, zh, 0.5, zh, 0.03, yl, ink, 5e-3);
      }
      stripe(b, 0, -L / 2 + 0.3, 0, L / 2 - 0.3, 0.035, yl, ink, 5e-3);
      const h = b.part("house", { p: [0, yI, -tee] });
      h.p.g.userData.ringRadii = [0.152, 0.61, 1.219, 1.829];
      b.part("house2", { p: [0, yI, tee] }).p.g.userData.ringRadii = [0.152, 0.61, 1.219, 1.829];
      b.mark("hack", [0, yI, tee + hackOff]);
      b.mark("surface", [0, yI, 0]);
    }
  },
  shuffleboardTable: {
    desc: "Table shuffleboard, 4.16 x 0.76 m, 0.86 m high: polished plank playfield with 3 / 2 / 1 scoring zones and foul lines at both ends, felt gutters, rails with brass corners, six legs, pucks; `zones` part (userData.zones), `surface`",
    category: "game",
    tags: ["shuffleboard", "table", "puck", "bar", "pub", "game room"],
    slots: { field: "wood.light", cabinet: "wood.dark", zone3: "paint.primary", zone2: "paint.secondary", lines: "ink", gutter: "fabric.dark", brass: "metal.brass" },
    anchors: ["surface", "zones"],
    heroScale: 1,
    budget: "large",
    params: { pucks: "place 2 red + 2 blue pucks on the board (default true)" },
    build(c) {
      const b = c.b;
      const cab = c.m("cabinet");
      const Lf = 3.66;
      const ft = 0.79;
      for (const z of [-1.8, 0, 1.8]) {
        for (const x of [-0.29, 0.29]) {
          b.add(rbox(0.09, 0.6, 0.09, 0.012), cab, { p: [x, 0.3, z] });
          b.add(cyl(0.035, 0.012, 12), "rubber.black", { p: [x, 0, z] });
        }
      }
      for (const z of [-1.8, 0, 1.8]) b.add(rbox(0.56, 0.06, 0.05, 0.01), cab, { p: [0, 0.18, z] });
      b.add(rbox(0.06, 0.06, 3.6, 0.01), cab, { p: [0, 0.18, 0] });
      b.add(rbox(0.758, 0.16, 4.16, 0.014), cab, { p: [0, 0.68, 0] });
      plank(b.at({ p: [0, 0.76, 0] }), { len: Lf, w: 0.508, t: 0.03, look: c.m("field"), axis: "z", grain: 0.08, seed: 4 });
      for (const x of [-0.2915, 0.2915]) b.add(rbox(0.075, 0.012, 4.06, 4e-3), c.m("gutter"), { p: [x, 0.766, 0] });
      for (const z of [-1.93, 1.93]) b.add(rbox(0.508, 0.012, 0.2, 4e-3), c.m("gutter"), { p: [0, 0.766, z] });
      for (const x of [-0.354, 0.354]) b.add(rbox(0.05, 0.1, 4.16, 0.012), cab, { p: [x, 0.81, 0] });
      for (const z of [-2.055, 2.055]) b.add(rbox(0.658, 0.1, 0.05, 0.012), cab, { p: [0, 0.81, z] });
      for (const x of [-0.354, 0.354]) for (const z of [-2.055, 2.055]) b.add(rbox(0.06, 0.02, 0.06, 6e-3), c.m("brass"), { p: [x, 0.865, z] });
      const ink = c.m("lines");
      const zones = [];
      for (const s of [-1, 1]) {
        const end = s * (Lf / 2);
        const z3 = end - s * 0.152;
        const z2 = end - s * 0.305;
        const zf = end - s * 0.9;
        b.add(box(0.5, 2e-3, 0.152), c.m("zone3"), { p: [0, ft + 1e-3, (end + z3) / 2] });
        b.add(box(0.5, 2e-3, 0.153), c.m("zone2"), { p: [0, ft + 1e-3, (z3 + z2) / 2] });
        for (const z of [z3, z2, zf]) stripe(b, -0.25, z, 0.25, z, 8e-3, ft + 25e-4, ink, 25e-4);
        const rot = [-HALF, 0, s > 0 ? PI : 0];
        labelPlate(b.at({ p: [0, ft + 22e-4, (end + z3) / 2], r: rot }), { w: 0.1, h: 0.1, text: "3", plate: false, bg: c.slot("zone3"), fg: "#ffffff" });
        labelPlate(b.at({ p: [0, ft + 22e-4, (z3 + z2) / 2], r: rot }), { w: 0.1, h: 0.1, text: "2", plate: false, bg: c.slot("zone2"), fg: "#ffffff" });
        labelPlate(b.at({ p: [0, ft + 12e-4, z2 - s * 0.15], r: rot }), { w: 0.12, h: 0.12, text: "1", plate: false, bg: c.slot("field"), fg: "#2a2420" });
        zones.push({ name: `3${s < 0 ? "A" : "B"}`, points: 3, z0: Math.min(end, z3), z1: Math.max(end, z3) });
        zones.push({ name: `2${s < 0 ? "A" : "B"}`, points: 2, z0: Math.min(z3, z2), z1: Math.max(z3, z2) });
        zones.push({ name: `1${s < 0 ? "A" : "B"}`, points: 1, z0: Math.min(z2, zf), z1: Math.max(z2, zf) });
      }
      if (c.param("pucks", true)) {
        puckGeo(b, "lacquer.red", { p: [-0.1, ft, -1.6] });
        puckGeo(b, "lacquer.red", { p: [0.12, ft, -1.45] });
        puckGeo(b, 2974392, { p: [0.02, ft, -1.25] });
        puckGeo(b, 2974392, { p: [-0.15, ft, 1.7] });
      }
      const zp = b.part("zones", { p: [0, ft, 0] });
      zp.p.g.userData.zones = zones;
      b.mark("surface", [0, ft, 0]);
    }
  },
  shufflePuck: {
    desc: "Table-shuffleboard puck (weight), 5.9 cm x 2.4 cm: tapered polished steel body with a thin 7 mm domed red or blue cap",
    category: "game",
    tags: ["shuffleboard", "puck", "weight", "bar"],
    variants: ["red", "blue"],
    slots: { cap: "lacquer.red" },
    anchors: ["grip"],
    tool: { shape: "compact", forward: [0, 0, 1] },
    heroScale: 1.5,
    gallery: { blue: { variant: "blue" } },
    build(c) {
      puckGeo(c.b, c.m("cap", c.variant === "blue" ? 2974392 : "lacquer.red"));
      c.b.mark("grip", [0, 0.0236, 0], gripRot([0, 0, 1], [0, 1, 0]));
    }
  }
};
function sidePanel(b, pts, x, t, look) {
  const g = extrude(roundShape(pts.map(([z, y]) => [-z, y]), 0.02, 2), t, { bevel: 4e-3 });
  g.rotateY(HALF);
  b.add(g, look, { p: [x, 0, 0] });
}
function netMesh(b, x0, x1, top, bot, cell, cord, look) {
  const n = Math.max(2, Math.round((x1 - x0) / cell));
  for (let i = 0; i <= n; i++) {
    const x = x0 + (x1 - x0) * i / n;
    const h = top(x) - bot(x);
    if (h > 4e-3) b.add(box(cord, h, cord), look, { p: [x, bot(x) + h / 2, 0] });
  }
  const rows = Math.max(1, Math.round((top(0) - bot(0)) / cell));
  for (let k = 1; k < rows; k++) {
    const pts = [];
    for (let j = 0; j <= 12; j++) {
      const x = x0 + (x1 - x0) * j / 12;
      pts.push([x, bot(x) + (top(x) - bot(x)) * k / rows, 0]);
    }
    b.add(sweep(pts, cord / 2, { seg: 24, radial: 4, caps: false }), look);
  }
}
function netTape(b, x0, x1, top, h, look) {
  const n = 12;
  for (let i = 0; i < n; i++) {
    const a = x0 + (x1 - x0) * i / n;
    const c = x0 + (x1 - x0) * (i + 1) / n;
    const ya = top(a);
    const yc = top(c);
    const len = Math.hypot(c - a, yc - ya);
    b.add(rbox(len + 2e-3, h, 0.014, 4e-3), look, { p: [(a + c) / 2, (ya + yc) / 2 - h / 2, 0], r: [0, 0, Math.atan2(yc - ya, c - a)] });
  }
}
const partC = {
  skeeBallLane: {
    desc: "Skee-ball lane, 3.2 m long, 2.55 m tall: front ball trough with 9 balls, sloped lane with lit side walls, kicker hump, tilted target board with raised scoring rings (10-50) and two 100 pockets, backboard with score display and marquee; parts ring0..ring6 (userData.points)",
    category: "game",
    tags: ["skee ball", "arcade", "carnival", "roll", "boardwalk", "game room"],
    slots: { cabinet: "paint.primary", trim: "paint.dark", stripe: "paint.accent", board: "paint.white", lane: "wood.light", ringA: "paint.dark", ringB: "paint.accent", hole: "ink", ball: "wood.mid", light: "glow.warm", led: "glow.interact" },
    anchors: ["ring0", "ring1", "ring2", "ring3", "ring4", "ring5", "ring6"],
    heroScale: 1,
    budget: "large",
    build(c) {
      const b = c.b;
      const cab = c.m("cabinet");
      const trim = c.m("trim");
      b.add(rbox(0.7, 0.82, 0.35, 0.02), cab, { p: [0, 0.41, 1.425] });
      b.add(rbox(0.72, 0.06, 0.03, 0.01), trim, { p: [0, 0.85, 1.585] });
      b.add(rbox(0.72, 0.06, 0.03, 0.01), trim, { p: [0, 0.85, 1.375] });
      for (let i = 0; i < 9; i++) b.add(sphere(0.037, 14, 10), c.m("ball"), { p: [-0.3 + i * 0.075, 0.857, 1.48] });
      const a = Math.atan2(0.13, 1.8);
      plank(b.at({ p: [0, 0.885 - 0.015, 0.35], r: [a, 0, 0] }), { len: 1.82, w: 0.6, t: 0.03, look: c.m("lane"), axis: "z", grain: 0.1 });
      const LN = b.at({ p: [0, 0.885 - 0.015, 0.35], r: [a, 0, 0] });
      for (const s of [-1, 1]) LN.add(rbox(0.012, 0.01, 1.78, 3e-3), c.m("led"), { p: [s * 0.292, 0.034, 0] });
      b.add(rbox(0.712, 0.15, 0.362, 0.01), trim, { p: [0, 0.075, 1.425] });
      b.add(rbox(0.762, 0.15, 0.072, 0.01), trim, { p: [0, 0.075, -1.53] });
      b.add(rbox(0.6, 0.05, 8e-3, 3e-3), c.m("stripe"), { p: [0, 1, -1.562] });
      b.add(rbox(0.6, 0.012, 8e-3, 3e-3), c.m("led"), { p: [0, 1.06, -1.562] });
      const kick = extrude(roundShape([[0.55, 0.9], [0.72, 0.9], [0.72, 0.99], [0.66, 0.985]], 0.02, 3), 0.6, { bevel: 4e-3 });
      kick.rotateY(HALF);
      b.add(kick, c.m("lane"));
      for (const s of [-1, 1]) {
        sidePanel(b, [[1.25, 0], [-1.5, 0], [-1.5, 1.95], [-0.75, 1.3], [-0.55, 1.15], [1.25, 1.03]], s * 0.325, 0.05, cab);
        for (const [z0, y0, z1, y1] of [[1.25, 1.035, -0.55, 1.155], [-0.75, 1.305, -1.5, 1.955]]) {
          const len = Math.hypot(z1 - z0, y1 - y0);
          const ang = Math.atan2(y1 - y0, z0 - z1);
          b.add(rbox(0.07, 0.03, len, 0.01), trim, { p: [s * 0.325, (y0 + y1) / 2 + 0.01, (z0 + z1) / 2], r: [ang, 0, 0] });
          b.add(box(0.012, 0.012, len - 0.04), c.m("light"), { p: [s * 0.29, (y0 + y1) / 2 - 0, (z0 + z1) / 2], r: [ang, 0, 0] });
          b.add(rbox(8e-3, 0.016, len - 0.06, 3e-3), c.m("light"), { p: [s * 0.354, (y0 + y1) / 2 - 0.025, (z0 + z1) / 2], r: [ang, 0, 0] });
        }
        b.add(rbox(8e-3, 0.15, 2.74, 4e-3), trim, { p: [s * 0.352, 0.075, -0.125] });
        b.add(rbox(8e-3, 0.1, 2.74, 4e-3), trim, { p: [s * 0.352, 0.62, -0.125] });
        b.add(rbox(0.01, 0.025, 2.74, 4e-3), c.m("stripe"), { p: [s * 0.353, 0.62, -0.125] });
      }
      const phi = Math.atan2(0.75, 0.78);
      const T = b.at({ p: [0, 1.36, -1.075], r: [phi, 0, 0] });
      T.add(rbox(0.6, 0.04, 1.08, 0.01), c.m("board"), { p: [0, -0.02, 0] });
      const rings = [0.34, 0.24, 0.17, 0.11, 0.07];
      const hs = [0.05, 0.09, 0.13, 0.17, 0.21];
      const zc = 0.14;
      const lathRing = (r, h) => lathe([[r, 0], [r + 0.012, 0], [r + 0.012, h], [r + 8e-3, h + 4e-3], [r + 2e-3, h + 4e-3], [r, h], [r, 0]], 48, 40);
      for (let k = 0; k < 5; k++) T.add(lathRing(rings[k], hs[k]), k % 2 ? c.m("ringB") : c.m("ringA"), { p: [0, 0, zc] });
      for (let k = 0; k < 4; k++) T.add(ringY(rings[k + 1] + 0.012, rings[k], 48), c.m("board"), { p: [0, (k ? hs[k - 1] : 0) + 1e-3, zc] });
      T.add(ringY(0, 0.07, 32), c.m("hole"), { p: [0, hs[3] + 2e-3, zc] });
      const pts = [10, 20, 30, 40, 50];
      for (let k = 0; k < 5; k++) {
        const rr = k < 4 ? (rings[k] + rings[k + 1]) / 2 : 0;
        const y = k === 0 ? 1e-3 : hs[k - 1] + 1e-3;
        const p = T.part(`ring${k}`, { p: [0, y, zc + rr] });
        p.p.g.userData.points = pts[k];
        if (k < 4) labelPlate(T.at({ p: [0, y + 12e-4, zc + rr], r: [-HALF, 0, 0] }), { w: 0.07, h: 0.04, text: String(pts[k]), plate: false, bg: c.slot("board"), fg: "#1e1f24" });
      }
      for (const [i, x] of [[5, -0.21], [6, 0.21]]) {
        T.add(lathRing(0.05, 0.06), c.m("ringA"), { p: [x, 0, -0.38] });
        T.add(ringY(0, 0.05, 24), c.m("hole"), { p: [x, 1e-3, -0.38] });
        labelPlate(T.at({ p: [x, 12e-4, -0.28], r: [-HALF, 0, 0] }), { w: 0.07, h: 0.035, text: "100", plate: false, bg: c.slot("board"), fg: "#c8242b" });
        T.part(`ring${i}`, { p: [x, 1e-3, -0.38] }).p.g.userData.points = 100;
      }
      b.add(rbox(0.75, 2.3, 0.06, 0.015), cab, { p: [0, 1.15, -1.53] });
      labelPlate(b.at({ p: [0, 2.05, -1.497] }), { w: 0.5, h: 0.14, text: "SCORE 230", bg: "#141418", fg: "#ffb23e", plate: trim });
      b.add(rbox(0.8, 0.28, 0.24, 0.03), trim, { p: [0, 2.41, -1.46] });
      labelPlate(b.at({ p: [0, 2.41, -1.336] }), { w: 0.68, h: 0.18, text: "ROLL & SCORE", bg: c.slot("cabinet"), fg: "#fff6d8", plate: false });
      for (let i = 0; i < 9; i++) b.add(sphere(0.014, 8, 6), c.m("light"), { p: [-0.36 + i * 0.09, 2.54, -1.36] });
    }
  },
  airHockeyTable: {
    desc: "Air-hockey table, 2.13 x 1.22 m, 0.83 m high: white air-hole playfield with centre line, circles and goal creases, dark rails with LED strips, goal slots at both ends, side score display, puck and two mallets (parts puck, mallet0, mallet1); anchors surface, goal0 (-Z), goal1 (+Z)",
    category: "game",
    tags: ["air hockey", "arcade", "table", "puck", "mallet", "game room"],
    slots: { body: "paint.primary", rail: "plastic.dark", field: "paint.white", lineA: "lacquer.red", lineB: "paint.secondary", led: "glow.interact", stripe: "paint.white" },
    anchors: ["surface", "goal0", "goal1"],
    heroScale: 1,
    budget: "large",
    params: { pieces: "puck and mallets on the table (default true)" },
    build(c) {
      const b = c.b;
      const rail = c.m("rail");
      const W = 1.22;
      const L = 2.13;
      const ft = 0.765;
      for (const x of [-0.5, 0.5]) for (const z of [-0.92, 0.92]) {
        const leg = crease(rod([0, 0.03, 0], [0, 0.56, 0], 0.05, 0.072, 4), 30);
        leg.rotateY(PI / 4);
        b.add(leg, rail, { p: [x, 0, z] });
        b.add(cyl(0.012, 0.02, 10), "metal.steel", { p: [x, 0.012, z] });
        b.add(cyl(0.035, 0.012, 14), "rubber.black", { p: [x, 0, z] });
        b.add(rbox(0.11, 0.06, 0.11, 8e-3), "metal.dark", { p: [x, 0.53, z] });
      }
      b.add(rbox(0.9, 0.05, 0.05, 0.01), rail, { p: [0, 0.2, -0.92] });
      b.add(rbox(0.9, 0.05, 0.05, 0.01), rail, { p: [0, 0.2, 0.92] });
      b.add(rbox(W, 0.2, L, 0.02), c.m("body"), { p: [0, 0.65, 0] });
      for (const x of [-1, 1]) b.add(rbox(4e-3, 0.04, L - 0.12, 15e-4), c.m("stripe"), { p: [x * (W / 2 + 1e-3), 0.66, 0] });
      b.add(rbox(1.07, 0.015, 1.98, 4e-3), c.m("field"), { p: [0, ft - 75e-4, 0] });
      for (const x of [-1, 1]) b.add(rbox(0.075, 0.07, L, 0.015), rail, { p: [x * 0.5725, 0.785, 0] });
      for (const z of [-1, 1]) {
        for (const x of [-1, 1]) b.add(rbox(0.385, 0.07, 0.075, 0.015), rail, { p: [x * 0.3425, 0.785, z * 1.0275] });
        b.add(rbox(0.3, 0.03, 0.075, 6e-3), "ink", { p: [0, ft - 0.016, z * 1.0275] });
        for (const x of [-1, 1]) b.add(box(0.36, 6e-3, 0.012), c.m("led"), { p: [x * 0.3425, 0.823, z * 0.998] });
      }
      for (const x of [-1, 1]) b.add(box(0.012, 6e-3, L - 0.1), c.m("led"), { p: [x * 0.545, 0.823, 0] });
      const dots = [];
      for (let i = 0; i < 15; i++) for (let j = 0; j < 27; j++) {
        const g = ringY(0, 42e-4, 6);
        g.translate(-0.49 + i * 0.07, ft + 6e-4, -0.91 + j * 0.07);
        dots.push(g);
      }
      for (const g of dots) b.add(g, M(3817287, "matte"));
      const yl = ft + 2e-3;
      stripe(b, -0.535, 0, 0.535, 0, 0.02, yl, c.m("lineA"));
      arcLine(b, 0, 0, 0.15, 0.012, yl, c.m("lineA"));
      for (const z of [-0.45, 0.45]) stripe(b, -0.535, z, 0.535, z, 0.015, yl, c.m("lineB"));
      arcLine(b, 0, -0.99, 0.25, 0.012, yl, c.m("lineB"), 0, PI);
      arcLine(b, 0, 0.99, 0.25, 0.012, yl, c.m("lineB"), PI, 2 * PI);
      b.add(rbox(0.026, 0.12, 0.44, 8e-3), rail, { p: [0.62, 0.66, 0] });
      labelPlate(b.at({ p: [0.6335, 0.66, 0], r: [0, HALF, 0] }), { w: 0.38, h: 0.085, text: "3 : 5", bg: "#111216", fg: "#ff5a3c", plate: false });
      if (c.param("pieces", true)) {
        const puck = b.part("puck", { p: [0.1, ft, 0.12] });
        puck.add(lathe([[0, 0], [0.039, 0], [0.04, 3e-3], [0.039, 6e-3], [0, 6e-3]], 24, 40), "plastic.accent");
        const mallet = (name, z, look) => {
          const m = b.part(name, { p: [0, ft, z] });
          m.add(lathe([[0, 0], [0.047, 0], [0.048, 6e-3], [0.046, 0.02], [0.02, 0.026], [0.016, 0.05], [0.022, 0.06], [0.02, 0.07], [0, 0.072]], 28, 40), look);
        };
        mallet("mallet0", -0.8, "lacquer.red");
        mallet("mallet1", 0.8, 2974392);
      }
      b.mark("surface", [0, ft, 0]);
      b.mark("goal0", [0, 0.79, -0.99]);
      b.mark("goal1", [0, 0.79, 0.99], [0, PI, 0]);
    }
  },
  foosballTable: {
    desc: "Foosball table, 1.42 x 0.76 m cabinet (1.3 m with handles), 0.93 m high: green field with lines, goals at +-X, 8 chrome rods with 26 mini players in two team colours, rubber handles (team A +Z, team B -Z), score beads; parts rod0..rod7 (spin rotation.z), ball",
    category: "game",
    tags: ["foosball", "table football", "soccer", "game room", "bar"],
    slots: { cabinet: "wood.mid", legs: "wood.dark", field: "grass", lines: "paint.white", teamA: "paint.primary", teamB: "paint.secondary", skin: "skin.tan", handle: "rubber.black", rod: "metal.chrome" },
    anchors: ["rod0", "rod7", "goal0", "goal1", "surface"],
    heroScale: 1,
    budget: "large",
    build(c) {
      const b = c.b;
      const cab = c.m("cabinet");
      const legs = c.m("legs");
      const ft = 0.722;
      for (const x of [-0.62, 0.62]) for (const z of [-0.3, 0.3]) b.add(rbox(0.08, 0.66, 0.08, 0.012), legs, { p: [x, 0.33, z] });
      for (const z of [-0.3, 0.3]) b.add(rbox(1.2, 0.05, 0.04, 0.01), legs, { p: [0, 0.15, z] });
      b.add(rbox(1.42, 0.06, 0.78, 0.012), cab, { p: [0, 0.69, 0] });
      b.add(box(1.2, 4e-3, 0.7), c.m("field", 3116869), { p: [0, ft - 2e-3, 0] });
      const lines = c.m("lines");
      const yl = ft + 15e-4;
      stripe(b, 0, -0.35, 0, 0.35, 8e-3, yl, lines, 15e-4);
      arcLine(b, 0, 0, 0.1, 8e-3, yl, lines);
      for (const s of [-1, 1]) {
        stripe(b, s * 0.6, -0.2, s * 0.48, -0.2, 8e-3, yl, lines, 15e-4);
        stripe(b, s * 0.6, 0.2, s * 0.48, 0.2, 8e-3, yl, lines, 15e-4);
        stripe(b, s * 0.48, -0.204, s * 0.48, 0.204, 8e-3, yl, lines, 15e-4);
      }
      for (const z of [-0.37, 0.37]) b.add(rbox(1.42, 0.2, 0.04, 0.01), cab, { p: [0, 0.82, z] });
      for (const s of [-1, 1]) {
        for (const z of [-1, 1]) b.add(rbox(0.1, 0.2, 0.25, 0.01), cab, { p: [s * 0.66, 0.82, z * 0.225] });
        b.add(rbox(0.1, 0.12, 0.2, 0.01), cab, { p: [s * 0.66, 0.86, 0] });
        b.add(rbox(0.06, 0.078, 0.2, 4e-3), "ink", { p: [s * 0.68, 0.761, 0] });
        b.add(rod([s * 0.47, 0.935, 0.37], [s * 0.69, 0.935, 0.37], 2e-3, 2e-3, 4), c.m("rod"));
        for (let i = 0; i < 5; i++) b.add(cyl(8e-3, 0.012, 10).rotateZ(HALF), s < 0 ? c.m("teamA") : c.m("teamB"), { p: [s * (0.5 + i * 0.03) + 6e-3, 0.935, 0.37] });
      }
      const teams = ["A", "A", "B", "A", "B", "A", "B", "B"];
      const team0 = (A) => A ? c.m("teamA") : c.m("teamB");
      const men = [1, 2, 3, 5, 5, 3, 2, 1];
      const gap = { 1: 0, 2: 0.24, 3: 0.2, 5: 0.12 };
      for (let i = 0; i < 8; i++) {
        const x = -0.525 + i * 0.15;
        const A = teams[i] === "A";
        const r = b.part(`rod${i}`, { p: [x, 0.85, 0] });
        const zs = A ? 1 : -1;
        r.add(rod([0, 0, -zs * 0.42], [0, 0, zs * 0.47], 8e-3, 8e-3, 10), c.m("rod"));
        const gp = [[0, 0], [0.021, 0], [0.022, 6e-3], [0.016, 0.014]];
        for (let k = 0; k < 7; k++) gp.push([0.0175, 0.02 + k * 0.014], [0.0195, 0.025 + k * 0.014], [0.0175, 0.03 + k * 0.014]);
        gp.push([0.019, 0.12], [0.02, 0.124]);
        const hg = lathe(gp, 16, 40);
        hg.rotateX(zs * HALF);
        r.add(hg, c.m("handle"), { p: [0, 0, zs * 0.47] });
        const cap = lathe([[0.02, 0], [0.021, 4e-3], [0.016, 0.011], [0, 0.013]], 16, 40);
        cap.rotateX(zs * HALF);
        r.add(cap, team0(A), { p: [0, 0, zs * (0.47 + 0.124)] });
        for (const z of [-0.335, 0.335]) r.add(torus(0.012, 5e-3, 6, 12), "rubber.black", { p: [0, 0, z] });
        const team = A ? c.m("teamA") : c.m("teamB");
        for (let k = 0; k < men[i]; k++) {
          const z = (k - (men[i] - 1) / 2) * gap[men[i]];
          r.add(sphere(0.016, 10, 8), c.m("skin"), { p: [0, 0.046, z] });
          r.add(rbox(0.036, 0.066, 0.024, 8e-3), team, { p: [0, -3e-3, z] });
          r.add(cbox(0.026, 0.074, 0.016), "plastic.dark", { p: [0, -0.072, z] });
          r.add(cbox(0.04, 0.012, 0.018), team, { p: [A ? 6e-3 : -6e-3, -0.115, z] });
        }
      }
      const ball = b.part("ball", { p: [0.08, ft + 0.017, 0.05] });
      ball.add(sphere(0.017, 14, 10), "paint.white");
      b.mark("goal0", [-0.6, ft + 0.04, 0], [0, HALF, 0]);
      b.mark("goal1", [0.6, ft + 0.04, 0], [0, -HALF, 0]);
      b.mark("surface", [0, ft, 0]);
    }
  },
  pinballTable: {
    desc: "Pinball machine, 0.72 x 1.6 m, 1.75 m to the backbox top: sloped cabinet on chrome legs, glass top, playfield with 3 pop bumpers, slingshots, drop targets, orbit rail, inserts, flippers and plunger, backbox with backglass and score display; parts flipperL/R, bumper0..2, plunger (states flipperL, flipperR, plunger)",
    category: "game",
    tags: ["pinball", "arcade", "flipper", "game room", "retro"],
    slots: { body: "paint.primary", art: "paint.accent", sideArt: "paint.dark", flipper: "plastic.accent", field: "paint.secondary", white: "paint.white", chrome: "metal.chrome", rubber: "lacquer.red", lamp: "glow.interact" },
    anchors: ["flipperL", "flipperR", "bumper0", "bumper1", "bumper2", "plunger", "surface", "ballStart"],
    heroScale: 1,
    budget: "large",
    states: {
      flipperL: { desc: "left flipper up 0..1", default: 0, range: [0, 1], apply: (obj, v) => turnLocal(obj.getObjectByName("flipperL"), [0, 1, 0], 0.75 * Number(v)) },
      flipperR: { desc: "right flipper up 0..1", default: 0, range: [0, 1], apply: (obj, v) => turnLocal(obj.getObjectByName("flipperR"), [0, 1, 0], -0.75 * Number(v)) },
      plunger: { desc: "plunger pulled back 0..1 (5 cm)", default: 0, range: [0, 1], apply: (obj, v) => shiftLocal(obj.getObjectByName("plunger"), [0, 0, 0.05 * Number(v)]) }
    },
    gallery: { flipping: { state: { flipperL: 1, plunger: 1 } } },
    build(c) {
      const b = c.b;
      const body = c.m("body");
      const chrome = c.m("chrome");
      const white = c.m("white");
      const th = 0.115;
      const S = b.at({ p: [0, 0.78, 0], r: [th, 0, 0] });
      S.add(rbox(0.72, 0.03, 1.37, 0.01), body, { p: [0, -0.155, 0] });
      for (const x of [-0.34, 0.34]) S.add(rbox(0.04, 0.27, 1.37, 0.01), body, { p: [x, -0.035, 0] });
      for (const z of [-0.665, 0.665]) S.add(rbox(0.64, 0.27, 0.04, 0.01), body, { p: [0, -0.035, z] });
      const flamePts = [[-0.62, -0.14], [-0.62, -0.05]];
      for (let k = 0; k < 5; k++) {
        flamePts.push([-(0.55 - 0.24 * k), -0.085]);
        flamePts.push([-(0.33 - 0.24 * k), 0.035 - 0.012 * k]);
      }
      flamePts.push([0.62, -0.08], [0.62, -0.14]);
      const flame = extrude(roundShape(flamePts, 0.012, 2), 2e-3, { bevel: 5e-4, bevelSegs: 1 });
      flame.rotateY(HALF);
      for (const s of [-1, 1]) {
        S.add(rbox(4e-3, 0.22, 1.33, 15e-4), c.m("sideArt"), { p: [s * 0.3615, -0.045, 0] });
        S.add(flame.clone(), c.m("art"), { p: [s * 0.3645, 0, 0] });
        S.add(rbox(0.012, 0.018, 1.37, 4e-3), chrome, { p: [s * 0.362, 0.088, 0] });
        S.add(rbox(0.03, 0.27, 0.03, 6e-3), chrome, { p: [s * 0.352, -0.035, 0.672] });
      }
      S.add(rbox(0.64, 0.02, 1.29, 4e-3), c.m("field"), { p: [0, -0.01, 0] });
      S.add(rbox(0.65, 5e-3, 1.3, 2e-3), "glass.clear", { p: [0, 0.098, 0] });
      for (const x of [-0.335, 0.335]) S.add(rbox(0.05, 0.012, 1.37, 4e-3), chrome, { p: [x, 0.106, 0] });
      S.add(rbox(0.74, 0.035, 0.09, 0.012), chrome, { p: [0, 0.117, 0.645] });
      S.add(rbox(0.6, 6e-3, 0.05, 2e-3), "metal.dark", { p: [0, 0.1355, 0.645] });
      S.add(rbox(0.3, 0.16, 0.012, 4e-3), "metal.dark", { p: [0, -0.06, 0.69] });
      for (const x of [-0.05, 0.05]) S.add(box(0.012, 0.04, 4e-3), "glow.hot", { p: [x, -0.04, 0.697] });
      for (const s of [-1, 1]) {
        const btn = cyl(0.013, 0.012, 12);
        btn.rotateZ(-s * HALF);
        S.add(btn, c.m("rubber"), { p: [s * 0.36, 0, 0.55] });
      }
      const star = new ShapeGeometry(starShape(0.09, 0.04, 5));
      star.deleteAttribute("uv");
      star.rotateX(-HALF);
      S.add(star, c.m("art"), { p: [0, 1e-3, 0.12] });
      const lamps = [[0, 0.3, "glow.warm"], [-0.06, 0.25, "glow.hot"], [0.06, 0.25, "glow.hot"], [0, 0.37, "glow.ok"], [-0.18, -0.05, "glow.interact"], [0.18, -0.05, "glow.interact"], [-0.12, -0.15, "glow.warm"], [0.12, -0.15, "glow.warm"], [0, -0.17, "glow.bad"]];
      for (const [x, z, l] of lamps) S.add(ringY(0, 0.014, 16), l, { p: [x, 12e-4, z] });
      [[-0.1, -0.3], [0.1, -0.3], [0, -0.43]].forEach(([x, z], i) => {
        const p = S.part(`bumper${i}`, { p: [x, 0, z] });
        p.add(cyl(0.045, 5e-3, 20), white);
        p.add(cyl(0.032, 0.045, 20), white, { p: [0, 5e-3, 0] });
        p.add(torus(0.036, 5e-3, 6, 20).rotateX(HALF), c.m("rubber"), { p: [0, 0.03, 0] });
        p.add(lathe([[0, 0.05], [0.042, 0.05], [0.042, 0.056], [0.03, 0.064], [0, 0.066]], 20, 40), c.m("lamp"));
      });
      for (const s of [-1, 1]) {
        const sl = extrude(polyShape([[s * 0.13, -0.27], [s * 0.2, -0.42], [s * 0.13, -0.44]]), 0.035, { bevel: 4e-3 });
        sl.rotateX(-HALF);
        S.add(sl, white, { p: [0, 0.0215, 0] });
        S.add(rod([s * 0.135, 0.02, 0.27], [s * 0.2, 0.02, 0.42], 6e-3, 6e-3, 6), c.m("rubber"));
        S.add(rod([s * 0.27, 0.015, 0.25], [s * 0.15, 0.015, 0.47], 4e-3, 4e-3, 6), chrome);
        for (const z of [0.25, 0.1]) S.add(cyl(6e-3, 0.03, 8), chrome, { p: [s * 0.27, 0, z] });
      }
      S.add(rbox(8e-3, 0.03, 0.87, 3e-3), white, { p: [0.285, 0.015, 0.2] });
      S.add(lathe([[0.29, 0], [0.296, 0], [0.296, 0.03], [0.29, 0.03], [0.29, 0]], 40, 40, HALF, PI), chrome, { p: [0, 0, -0.33] });
      for (let i = 0; i < 3; i++) S.add(rbox(0.034, 0.035, 8e-3, 2e-3), c.m("art"), { p: [-0.045 + i * 0.045, 0.0175, -0.05] });
      const fs = [...arc(0, 0, 0.021, HALF, 3 * HALF, 8), ...arc(0.098, 0, 9e-3, -HALF, HALF, 6)];
      for (const s of [-1, 1]) {
        const p = S.part(s < 0 ? "flipperL" : "flipperR", { p: [s * 0.118, 0, 0.5], r: [0, s < 0 ? -0.5 : PI + 0.5, 0] });
        const g = extrude(polyShape(fs), 0.02, { bevel: 3e-3, curveSegs: 4 });
        g.rotateX(-HALF);
        p.add(g, c.m("flipper"), { p: [0, 3e-3, 0] });
        const band = extrude(polyShape(fs.map(([x, y]) => [x * 1.05, y * 1.22])), 8e-3, { bevel: 1e-3, curveSegs: 4 });
        band.rotateX(-HALF);
        p.add(band, c.m("rubber"), { p: [0, 0.013, 0] });
        p.add(cyl(7e-3, 0.03, 10), chrome);
      }
      const pl = S.part("plunger", { p: [0.305, -0.03, 0.685] });
      pl.add(rod([0, 0, -0.06], [0, 0, 0.08], 5e-3, 5e-3, 8), chrome);
      const knob = lathe([[0, 0], [0.014, 0], [0.022, 0.025], [0.021, 0.045], [0.012, 0.052], [0, 0.053]], 18, 40);
      knob.rotateX(HALF);
      pl.add(knob, c.m("flipper"), { p: [0, 0, 0.08] });
      pl.add(torus(0.016, 3e-3, 6, 16), chrome, { p: [0, 0, 0.082] });
      const esc = cyl(0.032, 6e-3, 20);
      esc.rotateX(HALF);
      S.add(esc, chrome, { p: [0.305, -0.03, 0.684] });
      S.add(sphere(0.0135, 14, 10), chrome, { p: [0.305, 0.0135, 0.58] });
      S.mark("ballStart", [0.305, 0.0135, 0.58]);
      S.mark("surface", [0, 0, 0]);
      for (const x of [-0.3, 0.3]) for (const z of [-0.6, 0.6]) {
        const top = S.point([x, -0.17, z]);
        frameRail(b, { pts: [top, [x * 1.1, 0.02, top[2]]], box: [0.05, 0.05], look: chrome });
        b.add(cyl(0.03, 0.02, 12), "rubber.black", { p: [x * 1.1, 0, top[2]] });
        b.add(rbox(0.08, 0.012, 0.08, 4e-3), "metal.dark", { p: [top[0], top[1] - 6e-3, top[2]] });
      }
      const back = S.point([0, 0.1, -0.6]);
      b.add(rbox(0.6, 0.08, 0.18, 0.01), body, { p: [0, back[1] + 0.03, -0.64] });
      b.add(rbox(0.72, 0.7, 0.26, 0.02), body, { p: [0, back[1] + 0.42, -0.72] });
      for (const s of [-1, 1]) {
        b.add(rbox(4e-3, 0.6, 0.22, 15e-4), c.m("sideArt"), { p: [s * 0.3615, back[1] + 0.42, -0.72] });
        b.add(rbox(6e-3, 0.05, 0.22, 2e-3), c.m("art"), { p: [s * 0.3625, back[1] + 0.3, -0.72] });
      }
      b.add(rbox(0.62, 0.58, 4e-3, 15e-4), c.m("sideArt"), { p: [0, back[1] + 0.42, -0.8515] });
      b.add(rbox(0.62, 0.05, 6e-3, 2e-3), c.m("art"), { p: [0, back[1] + 0.3, -0.8525] });
      labelPlate(b.at({ p: [0, back[1] + 0.52, -0.855], r: [0, PI, 0] }), { w: 0.44, h: 0.16, text: "STAR\nRALLY", bg: c.slot("sideArt"), fg: "#ffd84a", plate: false });
      b.add(rbox(0.73, 0.02, 0.27, 6e-3), chrome, { p: [0, back[1] + 0.775, -0.72] });
      labelPlate(b.at({ p: [0, back[1] + 0.5, -0.587] }), { w: 0.62, h: 0.4, text: "STAR\nRALLY", bg: c.slot("field"), fg: "#ffd84a", plate: chrome, border: true });
      labelPlate(b.at({ p: [0, back[1] + 0.19, -0.587] }), { w: 0.44, h: 0.07, text: "1,250,000", bg: "#121214", fg: "#ff9a2e", plate: "plastic.dark" });
    }
  },
  pingPongTable: {
    desc: "Table-tennis table, 2.74 x 1.525 m, 0.76 m high: blue top with white edge and centre lines, steel undercarriage, clamped net posts and a cord net with white tape; or a 2.44 m beer-pong table with 10 red cups per end; anchors top, net",
    category: "sports",
    tags: ["table tennis", "ping pong", "beer pong", "cup pong", "party", "game room"],
    variants: ["tennis", "beerPong"],
    slots: { top: "paint.secondary", lines: "paint.white", frame: "metal.dark", net: "ink", cup: "lacquer.red", accent: "paint.primary" },
    anchors: ["top", "net"],
    heroScale: 1,
    budget: "large",
    params: { cups: "beerPong: place the cups (default true)" },
    gallery: { beerPong: { variant: "beerPong" } },
    build(c) {
      const b = c.b;
      const frame = c.m("frame");
      const lines = c.m("lines");
      if (c.variant === "beerPong") {
        const L2 = 2.44;
        const W2 = 0.61;
        const T2 = 0.72;
        b.add(rbox(W2, 0.04, L2, 0.012), "plastic.white", { p: [0, T2 - 0.02, 0] });
        b.add(box(W2 - 0.04, 2e-3, 0.16), c.m("accent"), { p: [0, T2 + 1e-3, 0] });
        for (const x of [-1, 1]) b.add(box(0.02, 2e-3, L2 - 0.04), c.m("top", 2051724), { p: [x * (W2 / 2 - 0.03), T2 + 1e-3, 0] });
        for (const z of [-1, 1]) {
          for (const x of [-0.24, 0.24]) b.add(rod([x, 0, z * 1], [x, T2 - 0.04, z * 1.05], 0.014, 0.014, 10), "metal.steel");
          b.add(rod([-0.24, 0.12, z * 1.006], [0.24, 0.12, z * 1.006], 0.01, 0.01, 8), "metal.steel");
          b.add(rbox(0.52, 0.03, 0.03, 6e-3), "metal.steel", { p: [0, T2 - 0.055, z * 1.05] });
        }
        if (c.param("cups", true)) {
          const cupOut = lathe([[0, 0], [0.031, 0], [0.032, 2e-3], [0.0465, 0.117], [0.047, 0.12]], 14, 40);
          const cupRim = lathe([[0.047, 0.12], [0.0475, 0.1225], [0.0455, 0.1225], [0.0445, 0.119]], 14, 40);
          const cupIn = lathe([[0.0445, 0.119], [0.03, 6e-3], [0, 6e-3]], 14, 40);
          for (const s of [-1, 1]) {
            for (let k = 0; k < 4; k++) for (let i = 0; i < 4 - k; i++) {
              const p = [(i - (3 - k) / 2) * 0.095, T2, s * (L2 / 2 - 0.09 - k * 0.083)];
              b.add(cupOut.clone(), c.m("cup"), { p });
              b.add(cupRim.clone(), "paint.white", { p });
              b.add(cupIn.clone(), "paint.white", { p });
              b.add(ringY(0, 0.04, 14), "liquid.juice", { p: [p[0], T2 + 0.085, p[2]] });
            }
          }
        }
        b.mark("top", [0, T2, 0]);
        b.mark("net", [0, T2, 0]);
        return;
      }
      const L = 2.74;
      const W = 1.525;
      const T = 0.76;
      b.add(rbox(W, 0.025, L, 6e-3), c.m("top", 2051724), { p: [0, T - 0.0125, 0] });
      const yl = T + 15e-4;
      for (const x of [-1, 1]) stripe(b, x * (W / 2 - 0.01), -L / 2 + 2e-3, x * (W / 2 - 0.01), L / 2 - 2e-3, 0.02, yl, lines);
      for (const z of [-1, 1]) stripe(b, -W / 2 + 0.02, z * (L / 2 - 0.01), W / 2 - 0.02, z * (L / 2 - 0.01), 0.02, yl, lines);
      stripe(b, 0, -L / 2 + 0.02, 0, L / 2 - 0.02, 6e-3, yl, lines);
      for (const x of [-1, 1]) b.add(rbox(0.03, 0.06, L - 0.12, 6e-3), frame, { p: [x * (W / 2 - 0.06), T - 0.055, 0] });
      for (const z of [-1, 1]) b.add(rbox(W - 0.12, 0.06, 0.03, 6e-3), frame, { p: [0, T - 0.055, z * (L / 2 - 0.06)] });
      for (const z of [-1.05, -0.3, 0.3, 1.05]) {
        for (const x of [-0.6, 0.6]) {
          b.add(rbox(0.04, T - 0.085, 0.04, 8e-3), frame, { p: [x, (T - 0.085) / 2, z] });
          b.add(cyl(0.025, 0.012, 10), "rubber.black", { p: [x, 0, z] });
        }
        b.add(rbox(1.2, 0.035, 0.035, 8e-3), frame, { p: [0, 0.18, z] });
      }
      b.add(rbox(0.035, 0.035, 0.75, 8e-3), frame, { p: [0, 0.18, -0.675] });
      b.add(rbox(0.035, 0.035, 0.75, 8e-3), frame, { p: [0, 0.18, 0.675] });
      const nx = 0.915;
      const top = T + 0.1525;
      for (const s of [-1, 1]) {
        b.add(rbox(0.05, 0.05, 0.05, 8e-3), frame, { p: [s * (W / 2 + 0.02), T - 0.01, 0] });
        b.add(rod([s * nx, T + 0.01, 0], [s * nx, top, 0], 8e-3, 8e-3, 10), frame);
        b.add(rbox(nx - W / 2 + 0.03, 0.012, 0.03, 4e-3), frame, { p: [s * ((W / 2 + nx) / 2 + 5e-3), T + 0.02, 0] });
      }
      netMesh(b, -nx, nx, () => top - 0.015, () => T + 4e-3, 0.02, 25e-4, c.m("net"));
      netTape(b, -nx, nx, () => top, 0.016, lines);
      b.mark("top", [0, T, 0]);
      b.mark("net", [0, top, 0]);
    }
  },
  sportsNet: {
    desc: "Sports net on posts, net along X centred: volleyball (9.5 m net, top 2.43 m, padded posts, side bands and antennae), badminton (6.1 m, top 1.55 m, weighted posts) or tennis (12.8 m, sagging to 0.914 m, square posts with winder, centre strap); anchors top, topL, topR; part topLine (userData)",
    category: "sports",
    tags: ["net", "volleyball", "badminton", "tennis", "court", "posts"],
    variants: ["volleyball", "badminton", "tennis"],
    slots: { net: "ink", tape: "paint.white", post: "metal.steel", postDark: "paint.dark", pad: "fabric.primary", base: "metal.dark", accent: "lacquer.red" },
    anchors: ["top", "topL", "topR"],
    heroScale: 1,
    budget: "large",
    gallery: { badminton: { variant: "badminton" }, tennis: { variant: "tennis" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const tape = c.m("tape");
      const post = c.m("post");
      const cfg = v === "tennis" ? { xn: 6.4, xp: 6.4, yP: 1.07, yC: 0.914, depth: 1, cell: 0.1, th: 0.065 } : v === "badminton" ? { xn: 3.05, xp: 3.05, yP: 1.55, yC: 1.524, depth: 0.76, cell: 0.1, th: 0.06 } : { xn: 4.75, xp: 5, yP: 2.43, yC: 2.43, depth: 1, cell: 0.1, th: 0.07 };
      const top = (x) => cfg.yC + (cfg.yP - cfg.yC) * (x / cfg.xn) ** 2;
      const bot = v === "tennis" ? () => 0.03 : (x) => top(x) - cfg.depth;
      netMesh(b, -cfg.xn + 0.02, cfg.xn - 0.02, (x) => top(x) - cfg.th + 5e-3, bot, cfg.cell, 5e-3, c.m("net"));
      const veil = surface(16, 1, (u, w) => {
        const x = (u - 0.5) * 2 * (cfg.xn - 0.02);
        return [x, bot(x) + (top(x) - cfg.th + 5e-3 - bot(x)) * w, -1e-3];
      });
      b.add(veil, M(1974052, "glass"));
      netTape(b, -cfg.xn, cfg.xn, top, cfg.th, tape);
      const cord = [];
      for (let j = 0; j <= 12; j++) {
        const x = -cfg.xn + 2 * cfg.xn * j / 12;
        cord.push([x, bot(x), 0]);
      }
      b.add(sweep(cord, 6e-3, { seg: 24, radial: 6 }), v === "tennis" ? c.m("net") : tape);
      if (cfg.xp > cfg.xn) for (const s of [-1, 1]) rope(b, { a: [s * cfg.xn, top(cfg.xn) - 0.03, 0], b: [s * cfg.xp, cfg.yP - 0.03, 0], r: 4e-3, look: "metal.steel" });
      for (const s of [-1, 1]) {
        const x = s * cfg.xp;
        if (v === "tennis") {
          b.add(rbox(0.09, 1.09, 0.09, 0.012), c.m("postDark", 2379834), { p: [x + s * 0.04, 0.545, 0] });
          b.add(rbox(0.11, 0.03, 0.11, 6e-3), c.m("postDark", 2379834), { p: [x + s * 0.04, 0.015, 0] });
          b.add(rbox(0.11, 0.025, 0.11, 6e-3), post, { p: [x + s * 0.04, 1.1, 0] });
          if (s > 0) {
            b.add(rbox(0.06, 0.12, 0.05, 8e-3), post, { p: [x + 0.04, 0.85, 0.06] });
            b.add(rod([x + 0.04, 0.85, 0.085], [x + 0.04, 0.85, 0.11], 6e-3, 6e-3, 6), post);
            b.add(rod([x + 0.04, 0.85, 0.11], [x + 0.12, 0.85, 0.11], 6e-3, 6e-3, 6), post);
            b.add(cyl(0.01, 0.05, 8).rotateX(HALF), "rubber.black", { p: [x + 0.12, 0.85, 0.11] });
          }
        } else if (v === "badminton") {
          b.add(rod([x, 0.03, 0], [x, cfg.yP + 0.02, 0], 0.024, 0.024, 14), c.m("postDark", 2379834));
          b.add(sphere(0.028, 12, 8), post, { p: [x, cfg.yP + 0.025, 0] });
          b.add(lathe([[0, 0], [0.2, 0], [0.21, 0.02], [0.19, 0.05], [0.03, 0.06], [0, 0.06]], 24, 40), c.m("base"), { p: [x, 0, 0] });
          b.add(torus(0.205, 8e-3, 6, 24).rotateX(HALF), c.m("accent"), { p: [x, 0.03, 0] });
        } else {
          b.add(rod([x, 0.04, 0], [x, 2.55, 0], 0.05, 0.05, 16), post);
          b.add(cyl(0.09, 1.8, 16), c.m("pad"), { p: [x, 0.2, 0] });
          b.add(cyl(0.092, 0.08, 16), tape, { p: [x, 1.5, 0] });
          b.add(cyl(0.25, 0.04, 24), c.m("base"), { p: [x, 0, 0] });
          b.add(sphere(0.055, 12, 8), post, { p: [x, 2.55, 0] });
          const xs = s * 4.5;
          b.add(box(0.05, cfg.depth, 0.01), tape, { p: [xs, top(4.5) - cfg.depth / 2, 0] });
          for (let k = 0; k < 18; k++) b.add(rod([xs, top(4.5) - 1 + k * 0.1, 0.012], [xs, top(4.5) - 0.9 + k * 0.1, 0.012], 5e-3, 5e-3, 6), k % 2 ? tape : c.m("accent"));
        }
      }
      if (v === "tennis") {
        b.add(rbox(0.05, cfg.yC - 0.02, 0.016, 4e-3), tape, { p: [0, (cfg.yC - 0.02) / 2 + 0.01, 0] });
        b.add(rbox(0.08, 0.012, 0.06, 4e-3), post, { p: [0, 6e-3, 0] });
      }
      b.mark("top", [0, cfg.yC, 0]);
      b.mark("topL", [-cfg.xn, cfg.yP, 0]);
      b.mark("topR", [cfg.xn, cfg.yP, 0]);
      b.part("topLine").p.g.userData.topLine = { x0: -cfg.xn, x1: cfg.xn, yPost: cfg.yP, yCentre: cfg.yC };
    }
  }
};
const partD = {
  courtSurface: {
    desc: "Painted sports court on a 2 cm base slab, long axis Z, net line at z = 0: tennis (23.8 x 11 m on 36.6 x 18.3), badminton (13.4 x 6.1 m), volleyball (18 x 9 m with free zone) or basketball (28 x 15 m wood with keys and arcs); `zones` part (userData.zones rectangles), centre, sideA (+Z), sideB",
    category: "sports",
    tags: ["court", "tennis", "badminton", "volleyball", "basketball", "floor", "lines", "gym"],
    variants: ["tennis", "badminton", "volleyball", "basketball"],
    slots: { court: "paint.secondary", surround: "grass", lines: "paint.white", key: "paint.primary" },
    anchors: ["centre", "zones", "sideA", "sideB"],
    heroScale: 1,
    budget: "large",
    gallery: { badminton: { variant: "badminton" }, volleyball: { variant: "volleyball" }, basketball: { variant: "basketball" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const lines = c.m("lines", v === "basketball" ? "paint.dark" : "paint.white");
      const yB = 0.02;
      const yC = 0.027;
      const yK = 0.034;
      const yL = 0.041;
      const spec = {
        // line widths drawn about twice regulation so the markings still read when the whole court is in view
        tennis: { L: 23.77, W: 10.97, mz: 6.4, mx: 3.66, court: 3829413, out: 4950618, lw: 0.1 },
        badminton: { L: 13.4, W: 6.1, mz: 2, mx: 2, court: 3112282, out: 9146518, lw: 0.08 },
        volleyball: { L: 18, W: 9, mz: 3, mx: 3, court: 13924922, out: 3041960, lw: 0.09 },
        basketball: { L: 28, W: 15, mz: 2, mx: 2, court: 13804908, out: 3883858, lw: 0.06 }
      }[v] ?? { L: 23.77, W: 10.97, mz: 6.4, mx: 3.66, court: 3829413, out: 4950618, lw: 0.1 };
      const { L, W, lw } = spec;
      const hl = L / 2;
      const hw = W / 2;
      const OW = W + 2 * spec.mx;
      const OL = L + 2 * spec.mz;
      const surround = c.m("surround", spec.out);
      slab(b, OW, yB - 1e-3, OL, surround, 6e-3);
      const sur = surface(Math.ceil(OW / 0.4), Math.ceil(OL / 0.4), (u, w) => [(u - 0.5) * OW, yB, (w - 0.5) * OL], { flip: true });
      tint(sur, (x, _y, z) => {
        const out = Math.min(OW / 2 - Math.abs(x), OL / 2 - Math.abs(z));
        const inC = Math.max(Math.abs(x) - hw, Math.abs(z) - hl);
        const grit = 0.06 * noise3(x * 3.1, 2, z * 3.1, c.seed + 7) + 0.05 * noise3(x * 9, 4, z * 9, c.seed + 8);
        return (0.86 + 0.12 * noise3(x * 0.7, 0, z * 0.7, c.seed) + grit) * (0.82 + 0.18 * Math.min(1, out / 1.2)) * (inC < 0.6 ? 0.85 + 0.25 * Math.max(0, inC) : 1);
      });
      b.add(sur, surround);
      const court = c.m("court", spec.court);
      const wood = v === "basketball";
      b.add(box(W, yC - yB - 1e-3, L), court, { p: [0, (yB + yC - 1e-3) / 2, 0] });
      const nx = wood ? 50 : Math.ceil(W / 0.5);
      const nz = Math.ceil(L / 0.5);
      const top = surface(nx, nz, (u, w) => [(u - 0.5) * W, yC, (w - 0.5) * L], { flip: true }).toNonIndexed();
      (wood ? tintFaces : tint)(top, (x, _y, z) => {
        const edge = Math.min(hw - Math.abs(x), hl - Math.abs(z));
        const rim = 0.86 + 0.14 * Math.min(1, edge / 0.8);
        if (wood) {
          const i = Math.floor((x + hw) / W * 25 - 1e-4);
          const k = [1, 0.92, 0.97, 0.89, 1.04][(i + 25) % 5] * (0.96 + 0.06 * noise3(i * 3.1, 0, z * 0.5, c.seed));
          return k * rim;
        }
        return (0.9 + 0.09 * noise3(x * 1.3, 0, z * 1.3, c.seed + 3) + 0.06 * noise3(x * 6, 1, z * 6, c.seed + 4)) * rim;
      });
      b.add(top, wood ? M(court.color.getHex(), "gloss") : court);
      const line = (x0, z0, x1, z1, w = lw) => stripe(b, x0, z0, x1, z1, w, yL, lines, yL - yC);
      const rect = (x0, z0, x1, z1) => {
        line(x0, z0, x1, z0);
        line(x0, z1, x1, z1);
        line(x0, z0, x0, z1);
        line(x1, z0, x1, z1);
      };
      rect(-hw + lw / 2, -hl + lw / 2, hw - lw / 2, hl - lw / 2);
      const zones = [];
      if (v === "tennis") {
        const hs = 4.115;
        for (const s of [-1, 1]) {
          line(s * hs, -hl, s * hs, hl);
          line(-hs, s * 6.4, hs, s * 6.4);
          line(0, s * hl, 0, s * (hl - 0.3), 0.12);
          line(-hw, s * (hl - 0.08), hw, s * (hl - 0.08), 0.16);
          zones.push({ name: s > 0 ? "serviceA_L" : "serviceB_L", x0: -hs, z0: Math.min(0, s * 6.4), x1: 0, z1: Math.max(0, s * 6.4) });
          zones.push({ name: s > 0 ? "serviceA_R" : "serviceB_R", x0: 0, z0: Math.min(0, s * 6.4), x1: hs, z1: Math.max(0, s * 6.4) });
        }
        line(0, -6.4, 0, 6.4);
      } else if (v === "badminton") {
        for (const s of [-1, 1]) {
          line(s * 2.53, -hl, s * 2.53, hl);
          line(-hw, s * 1.98, hw, s * 1.98);
          line(-hw, s * 5.94, hw, s * 5.94, lw * 1.4);
          line(0, s * 1.98, 0, s * hl);
          zones.push({ name: s > 0 ? "serviceA" : "serviceB", x0: -hw, z0: Math.min(s * 1.98, s * 5.94), x1: hw, z1: Math.max(s * 1.98, s * 5.94) });
        }
      } else if (v === "volleyball") {
        line(-hw, 0, hw, 0, lw * 1.5);
        for (const s of [-1, 1]) {
          line(-hw, s * 3, hw, s * 3, lw * 1.3);
          for (const x of [-1, 1]) for (let k = 0; k < 5; k++) line(x * (hw + 0.2 + k * 0.35), s * 3, x * (hw + 0.35 + k * 0.35), s * 3, lw);
          zones.push({ name: s > 0 ? "frontA" : "frontB", x0: -hw, z0: Math.min(0, s * 3), x1: hw, z1: Math.max(0, s * 3) });
          zones.push({ name: s > 0 ? "backA" : "backB", x0: -hw, z0: Math.min(s * 3, s * hl), x1: hw, z1: Math.max(s * 3, s * hl) });
        }
      } else if (v === "basketball") {
        line(-hw, 0, hw, 0);
        arcLine(b, 0, 0, 1.8, lw, yL, lines);
        const key = c.m("key");
        b.add(ringY(0, 1.8 - lw / 2, 48), key, { p: [0, yK, 0] });
        for (const s of [-1, 1]) {
          const zf = s * (hl - 5.8);
          b.add(box(4.9, yK - yC, 5.8), key, { p: [0, (yC + yK) / 2, s * (hl - 2.9)] });
          rect(-2.45, Math.min(zf, s * hl), 2.45, Math.max(zf, s * hl));
          arcLine(b, 0, zf, 1.8, lw, yL, lines, s < 0 ? 0 : PI, s < 0 ? PI : 2 * PI);
          const zb = s * (hl - 1.575);
          const a = Math.atan2(1.416, 6.6);
          arcLine(b, 0, zb, 6.75, lw * 1.8, yL, lines, s < 0 ? a : PI + a, s < 0 ? PI - a : 2 * PI - a);
          for (const x of [-6.6, 6.6]) line(x, s * hl, x, zb - s * 1.416, lw * 1.8);
          arcLine(b, 0, zb, 1.25, lw, yL, lines, s < 0 ? 0 : PI, s < 0 ? PI : 2 * PI);
          zones.push({ name: s > 0 ? "keyA" : "keyB", x0: -2.45, z0: Math.min(zf, s * hl), x1: 2.45, z1: Math.max(zf, s * hl) });
          for (const x of [-1, 1]) line(x * hw, s * (hl - 8.325), x * (hw + 0.6), s * (hl - 8.325), lw * 1.2);
        }
      }
      zones.push({ name: "sideA", x0: -hw, z0: 0, x1: hw, z1: hl }, { name: "sideB", x0: -hw, z0: -hl, x1: hw, z1: 0 });
      b.part("zones", { p: [0, yL, 0] }).p.g.userData.zones = zones;
      b.mark("centre", [0, yL, 0]);
      b.mark("sideA", [0, yL, hl / 2]);
      b.mark("sideB", [0, yL, -hl / 2], [0, PI, 0]);
    }
  }
};
const lib34b = { ...partA, ...partB, ...partC, ...partD };
export {
  lib34b
};
