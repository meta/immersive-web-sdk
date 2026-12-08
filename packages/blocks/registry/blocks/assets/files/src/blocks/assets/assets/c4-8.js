/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BufferAttribute, BufferGeometry, Euler, Path, PlaneGeometry, Shape, Vector3 } from "@iwsdk/core";
import { aim, basis, gripRot } from "../builder.js";
import { box as box3, crease, hash3, lathe, merge, noise3, PI, polyShape, rbox, rng, rod, TAU } from "../core.js";
import { blob, cbox, cyl, deform, ellipsoid, extrude, rboxN, smoothPath, sphere, surface, sweep, torus } from "../geo.js";
import { M, tint } from "../look.js";
import { labelPlate, lamp, screenFace } from "../parts/controls.js";
import { stream } from "../parts/fx.js";
import { fruit } from "../parts/nature.js";
import { rope } from "../parts/rope.js";
import { liquid, setLiquidLevel, vessel } from "../parts/vessel.js";
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const GRIP = gripRot([0, 1, 0], [0, 0, 1]);
const faceZ = (g) => {
  g.rotateX(PI / 2);
  return g;
};
const faceX = (g) => {
  g.rotateZ(-PI / 2);
  return g;
};
function rb(b, w, h, d, look, p, r, rot) {
  b.add(rbox(w, h, d, r ?? Math.min(6e-3, Math.min(w, h, d) * 0.3)), look, { p, r: rot });
}
function liftSheet(g, fn, shade) {
  const p = g.getAttribute("position");
  const col = new Float32Array(p.count * 3);
  const q = new Vector3();
  for (let i = 0; i < p.count; i++) {
    q.fromBufferAttribute(p, i);
    const under = q.y < 0;
    const x = q.x;
    const z = q.z;
    const lift = fn(q);
    p.setXYZ(i, q.x, q.y, q.z);
    const k = shade(x, z) * (under ? 1 + 0.9 * smooth(0, 0.4, lift) : 1);
    col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = k;
  }
  g.setAttribute("color", new BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
function bendLabel(m, w, h, dz) {
  const g = new PlaneGeometry(w, h, 16, 6);
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) p.setZ(i, dz(p.getX(i), p.getY(i)));
  g.computeVertexNormals();
  m.geometry.dispose();
  m.geometry = g;
}
function vis(obj, name, v) {
  const o = obj.getObjectByName(name);
  if (o) o.visible = v;
}
function partLook(obj, name, look) {
  obj.getObjectByName(name)?.traverse((o) => {
    const m = o;
    if (m.isMesh) m.material = M(look);
  });
}
function tag(pb, data) {
  Object.assign(pb.p.g.userData, data);
}
function st(obj, key, fallback) {
  const s = obj.userData.states;
  return s && key in s ? s[key] : fallback;
}
function memo(obj, key, init) {
  var _a;
  return (_a = obj.userData)[key] ?? (_a[key] = init);
}
function sePt(u, ax, az, n) {
  const a = u * TAU;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const e = 2 / n;
  return [ax * Math.sign(c) * Math.abs(c) ** e, az * Math.sign(s) * Math.abs(s) ** e];
}
function loft(rings, o = {}) {
  const n = o.n ?? 2;
  const nu = o.nu ?? 32;
  const closedV = !!o.closedV;
  const nv = closedV ? rings.length : rings.length - 1;
  const g = surface(
    nu,
    nv,
    (u, v) => {
      const j = Math.round(v * nv) % rings.length;
      const [ax, az, y, cz = 0] = rings[j];
      const k = o.wob ? o.wob(u, j) : 1;
      const [x, z] = sePt(u, ax * k, az * k, n);
      return [x, y, z + cz];
    },
    { closedU: true, closedV, flip: true }
  );
  return crease(g, o.deg ?? 40);
}
function tubRings(bot, top, t, tf = t) {
  const [bx, bz, by, bc = 0] = bot;
  const [tx, tz, ty, tc = 0] = top;
  return [
    [0, 0, by, bc],
    [bx, bz, by, bc],
    [tx, tz, ty, tc],
    [tx - t, tz - t, ty, tc],
    [bx - t, bz - t, by + tf, bc],
    [0, 0, by + tf, bc]
  ];
}
function interp(pts, y) {
  if (!pts.length) return 0;
  if (y <= pts[0][1]) return pts[0][0];
  for (let i = 1; i < pts.length; i++) {
    if (y <= pts[i][1]) {
      const [r0, y0] = pts[i - 1];
      const [r1, y1] = pts[i];
      return r0 + (r1 - r0) * (y - y0) / Math.max(1e-9, y1 - y0);
    }
  }
  return pts[pts.length - 1][0];
}
function stash(o, show, scale = 1) {
  if (!o) return;
  const home = o.userData.home ?? (o.userData.home = [o.position.x, o.position.y, o.position.z]);
  o.visible = show;
  if (show) {
    o.position.set(home[0], home[1], home[2]);
    o.scale.setScalar(scale);
  } else {
    o.position.set(0, 0, 0);
    o.scale.setScalar(1e-3);
  }
}
function pneuWheel(b, o) {
  const w = b.part(o.name ?? "wheel", { p: o.at });
  const r = o.r;
  const hw = o.width / 2;
  const toX = (g) => g.rotateZ(PI / 2);
  w.add(toX(lathe([[r * 0.58, -hw * 0.8], [r * 0.86, -hw], [r * 0.97, -hw * 0.82], [r, -hw * 0.35], [r, hw * 0.35], [r * 0.97, hw * 0.82], [r * 0.86, hw], [r * 0.58, hw * 0.8], [r * 0.58, -hw * 0.8]], 28, 35)), o.tyre);
  w.add(toX(lathe([[0, -hw * 0.55], [r * 0.6, -hw * 0.55], [r * 0.6, hw * 0.55], [0, hw * 0.55]], 22, 40)), o.rim);
  w.add(toX(lathe([[0, -hw * 0.9], [r * 0.13, -hw * 0.9], [r * 0.13, hw * 0.9], [0, hw * 0.9]], 12, 40)), "metal.dark");
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * TAU;
    for (const sx of [-1, 1]) w.add(toX(cyl(r * 0.08, 2e-3, 10)), "metal.dark", { p: [sx > 0 ? hw * 0.55 + 12e-4 : -hw * 0.55 + 8e-4, Math.cos(a) * r * 0.36, Math.sin(a) * r * 0.36] });
  }
  w.mark("axle", [0, 0, 0]);
  return w;
}
const SEED_KINDS = {
  tomato: { name: "TOMATO", band: "paint.primary", bg: "foliage.light", seed: "food.vanilla", size: 1 },
  sunflower: { name: "SUNFLOWER", band: "paint.accent", bg: "paint.secondary", seed: "ink", size: 1.4 },
  carrot: { name: "CARROT", band: "food.orange", bg: "food.mint", seed: "paper.kraft", size: 0.8 },
  lettuce: { name: "LETTUCE", band: "foliage.dark", bg: "food.vanilla", seed: "paper.white", size: 0.8 },
  flowerMix: { name: "FLOWER MIX", band: "foliage.flower", bg: "foliage.light", seed: "ink", size: 0.8 },
  pumpkin: { name: "PUMPKIN", band: "food.chocolate", bg: "food.vanilla", seed: "food.vanilla", size: 1.8 }
};
function cropPicture(b, kind, simple) {
  const s = simple ? 6 : 10;
  const t = simple ? 4 : 6;
  const flat = (rx, ry, look, p, rot = 0, rz = 35e-4) => b.add(ellipsoid(rx, ry, rz, s, t), look, { p: [p[0], p[1], 8e-4], r: [0, 0, rot] });
  switch (kind) {
    case "tomato":
      flat(0.017, 0.015, "food.apple", [-8e-3, -8e-3]);
      if (!simple) flat(0.012, 0.011, "food.apple", [0.017, 0.012]);
      for (let i = 0; i < 5; i++) {
        const a = i / 5 * TAU + 0.3;
        b.add(cbox(7e-3, 16e-4, 12e-4), "food.greens", { p: [-8e-3 + Math.cos(a) * 4e-3, 6e-3 + Math.sin(a) * 4e-3, 42e-4], r: [0, 0, a] });
      }
      flat(0.012, 5e-3, "foliage.dark", [-0.022, 0.018], 0.6, 2e-3);
      break;
    case "sunflower": {
      const n = simple ? 8 : 12;
      for (let i = 0; i < n; i++) {
        const a = i / n * TAU;
        flat(9e-3, 38e-4, "food.lemon", [Math.cos(a) * 0.016, 6e-3 + Math.sin(a) * 0.016], a, 2e-3);
      }
      flat(0.011, 0.011, "food.chocolate", [0, 6e-3]);
      b.add(cbox(3e-3, 0.022, 2e-3), "foliage.dark", { p: [0, -0.024, 12e-4] });
      if (!simple) flat(0.01, 4e-3, "foliage.leaf", [8e-3, -0.026], 0.5, 2e-3);
      break;
    }
    case "carrot":
      for (const [x, a] of simple ? [[0, 0.3]] : [[-8e-3, 0.35], [0.012, -0.25]]) {
        const dx = Math.sin(a);
        const dy = Math.cos(a);
        b.add(sweep([[x - dx * 0.02, -dy * 0.02 - 4e-3, 2e-3], [x + dx * 0.016, dy * 0.016 - 4e-3, 2e-3]], (u) => [15e-4 + 55e-4 * u, (15e-4 + 55e-4 * u) * 0.6], { seg: 4, radial: s, caps: ["round", true], up: [0, 0, 1] }), "food.orange");
        for (const k of [-0.5, 0, 0.5]) flat(25e-4, 9e-3, "food.greens", [x + dx * 0.018 + k * 6e-3, dy * 0.018 + 4e-3], -a - k * 0.6, 15e-4);
      }
      break;
    case "lettuce":
      for (let i = 0; i < (simple ? 3 : 6); i++) {
        const a = i / 6 * TAU + 0.4;
        flat(0.014, 0.01, i % 2 ? "foliage.light" : "food.greens", [Math.cos(a) * 0.01, -4e-3 + Math.sin(a) * 8e-3], a, 28e-4);
      }
      flat(9e-3, 8e-3, "foliage.light", [0, -2e-3], 0, 4e-3);
      break;
    case "flowerMix": {
      const flowers = simple ? [[0, 4e-3, "foliage.flower"]] : [[-0.016, 0.012, "foliage.flower"], [0.014, 0.014, "food.lemon"], [0, -0.012, "paint.primary"]];
      for (const [x, y, look] of flowers) {
        for (let i = 0; i < 5; i++) {
          const a = i / 5 * TAU;
          flat(65e-4, 35e-4, look, [x + Math.cos(a) * 6e-3, y + Math.sin(a) * 6e-3], a, 18e-4);
        }
        flat(3e-3, 3e-3, "food.lemon", [x, y], 0, 28e-4);
      }
      break;
    }
    case "pumpkin":
      for (const [x, rx] of simple ? [[0, 0.016], [-0.01, 0.01], [0.01, 0.01]] : [[0, 0.014], [-0.012, 0.011], [0.012, 0.011], [-0.021, 8e-3], [0.021, 8e-3]]) flat(rx, 0.016, "food.orange", [x, -6e-3], 0, 34e-4 + rx * 0.05);
      b.add(cbox(4e-3, 8e-3, 2e-3), "foliage.dark", { p: [0, 0.013, 3e-3], r: [0, 0, -0.3] });
      if (!simple) flat(0.01, 5e-3, "foliage.leaf", [0.012, 0.016], 0.4, 2e-3);
      break;
  }
}
function seedPacket(b, kind, o) {
  const k = SEED_KINDS[kind];
  if (o.simple) {
    b.add(cbox(0.09, 0.128, 6e-3, 15e-4), o.paper, { p: [0, 0.064, 0] });
    b.add(cbox(0.0904, 0.032, 64e-4, 15e-4), k.band, { p: [0, 0.108, 0] });
  } else {
    rb(b, 0.09, 0.128, 6e-3, o.paper, [0, 0.064, 0], 2e-3);
    rb(b, 0.0904, 0.032, 64e-4, k.band, [0, 0.108, 0], 2e-3);
  }
  labelPlate(b.at({ p: [0, 0.108, 32e-4] }), { w: 0.082, h: 0.024, text: o.text, bg: k.band, fg: "paper.white", plate: false });
  b.add(o.simple ? cbox(0.078, 0.078, 12e-4, 4e-4) : rbox(0.078, 0.078, 12e-4, 5e-4), k.bg, { p: [0, 0.05, 3e-3] });
  cropPicture(b.at({ p: [0, 0.05, 36e-4] }), kind, o.simple);
  if (o.top) b.add(cbox(0.09, 0.013, 42e-4, 1e-3), o.paper, { p: [0, 0.1335, 0] });
}
function soilGeo(d, level, moist, seed) {
  const y = d.floorY + (d.maxY - d.floorY) * clamp(level);
  let g;
  if (d.k === "lathe") {
    const ins = 15e-4;
    const prof = [[0, d.floorY], [interp(d.pts, d.floorY + 1e-4) - ins, d.floorY]];
    for (const [r, py] of d.pts) if (py > d.floorY + 2e-3 && py < y - 2e-3) prof.push([r - ins, py]);
    prof.push([interp(d.pts, y) - ins, y], [0, y]);
    g = lathe(prof, d.seg, 40);
  } else {
    const geos = [];
    const f = (y - d.floorY) / Math.max(1e-6, d.topY - d.floorY);
    for (const c of d.cells) {
      const ax = c.b[0] + (c.t[0] - c.b[0]) * f - 1e-3;
      const az = c.b[1] + (c.t[1] - c.b[1]) * f - 1e-3;
      const g1 = loft([[0, 0, d.floorY], [c.b[0] - 1e-3, c.b[1] - 1e-3, d.floorY], [ax, az, y], [0, 0, y]], { n: d.n, nu: 24 });
      g1.translate(c.cx, 0, c.cz);
      geos.push(g1);
    }
    g = merge(geos, false);
  }
  return tint(g, (x, yy, z) => (1 - 0.48 * moist) * (0.82 + 0.3 * noise3(x * 60, yy * 60, z * 60, seed)));
}
function refreshSoil(obj) {
  obj.traverse((o) => {
    const m = o;
    const s = m.isMesh ? m.userData.soil : void 0;
    if (!s) return;
    m.geometry.dispose();
    m.geometry = soilGeo(s.d, s.level, s.moist, s.seed);
    m.visible = s.level > 0.01;
  });
}
function soilFill(b, d, frameY, points, sz, seed, o = {}) {
  const m = b.mesh("soilFill", soilGeo(d, 1, 0, seed), "soil");
  m.userData.soil = { d, level: 1, moist: 0, seed };
  const top = b.part("top", { p: [0, d.maxY, 0] });
  tag(top, { y0: frameY + d.floorY, span: d.maxY - d.floorY });
  const mounds = top.part("mounds");
  const rnd = rng(seed + 3);
  if (d.k === "lathe") {
    const R = interp(d.pts, d.maxY) - 6e-3;
    for (let i = 0; i < 16; i++) {
      const a = rnd() * TAU;
      const r = Math.sqrt(rnd()) * R;
      const crumb = i % 3 === 0;
      top.add(crumb ? blob(4e-3 + rnd() * 4e-3, { seed: seed + i, amp: 0.3, detail: 0 }) : ellipsoid(18e-4, 14e-4, 16e-4, 5, 3), crumb ? "soil" : "paper.white", { p: [Math.cos(a) * r, crumb ? 5e-4 : 8e-4, Math.sin(a) * r] });
    }
  }
  points.forEach((p, i) => {
    mounds.add(blob([0.02 * sz, 8e-3 * sz, 0.02 * sz], { seed: seed + i, amp: 0.15, detail: 1, smoothDeg: 70, squash: 0.3 }), "soil", { p: [p[0], 1e-3, p[2]] });
    for (let k = 0; k < 3; k++) mounds.add(ellipsoid(22e-4 * Math.min(1.4, sz), 12e-4 * Math.min(1.4, sz), 16e-4 * Math.min(1.4, sz), 6, 3), "food.vanilla", { p: [p[0] + (rnd() - 0.5) * 0.02 * sz, 62e-4 * sz, p[2] + (rnd() - 0.5) * 0.02 * sz], r: [0, rnd() * 3, 0] });
    const sp = top.part(`sprout${i}`, { p: [p[0], 4e-3 * sz, p[2]] });
    tag(sp, { sz });
    const h = 0.05;
    const green = (g, f) => tint(g, () => f);
    sp.add(green(sweep([[0, -6e-3, 0], [2e-3, h * 0.45, 1e-3], [-1e-3, h * 0.8, 5e-4], [0, h, 0]], (t) => 19e-4 - 7e-4 * t, { seg: 7, radial: 5, caps: true }), 1.15), "foliage.leaf");
    for (const sgn of [-1, 1]) {
      sp.add(green(ellipsoid(85e-4, 18e-4, 55e-4, 8, 4), 0.8), "foliage.leaf", { p: [sgn * 85e-4, h * 0.62, 0], r: [0, 0, sgn * 0.3] });
      const leaf = ellipsoid(0.017, 22e-4, 85e-4, 10, 4);
      leaf.translate(0.016, 0, 0);
      deform(leaf, (q) => {
        q.y += 0.12 * q.x - 0.9 * (q.x - 0.016) ** 2 * 18;
        q.z *= 1 - 0.55 * smooth(0.012, 0.033, q.x);
      });
      sp.add(green(leaf, 1.08), "foliage.leaf", { p: [0, h, 0], r: [0, sgn > 0 ? PI / 2 : -PI / 2, 0] });
    }
    sp.mark(i === 0 ? "tip" : `tip${i}`, [0, h + 6e-3, 0]);
    top.mark(points.length > 1 ? `cell${i}` : "soil", [p[0], 0, p[2]]);
    if (points.length > 1 && i === 0) top.mark("soil", [p[0], 0, p[2]]);
  });
  if (o.stake) {
    const [px, , pz] = points[0];
    const st2 = mounds.at({ p: [px + 0.045 * Math.min(1.5, sz), -0.02, pz - 0.035 * Math.min(1.5, sz)], r: [-0.12, -0.5, 0.06] });
    st2.add(extrude(polyShape([[-8e-3, 0.012], [0, 0], [8e-3, 0.012], [8e-3, 0.085], [-8e-3, 0.085]]), 18e-4, { bevel: 4e-4, bevelSegs: 1 }), "plastic.white");
    rb(st2, 0.0164, 0.016, 26e-4, "foliage.leaf", [0, 0.072, 0], 6e-4);
    for (let k = 0; k < 2; k++) rb(st2, 0.012 - k * 3e-3, 16e-4, 28e-4, "ink", [0, 0.056 - k * 6e-3, 0], 4e-4);
  }
  if (o.trail) {
    const R = o.trail;
    const up = o.rimUp ?? 0.02;
    const tr = top.part("trail");
    const angs = [0.05, 1.75, 3.45, 4.35, 5.6];
    angs.forEach((a, i) => {
      const c = Math.cos(a);
      const sn = Math.sin(a);
      const drop = 0.1 + 0.06 * (i * 7 % 3) / 2;
      const prof = [[0.03, 4e-3], [R * 0.7, up + 4e-3], [R * 0.98, up + 0.014], [R + 0.022, up - 4e-3], [R + 0.032, -drop * 0.4], [R + 0.03, -drop * 0.75], [R + 0.022, -drop]];
      const pts = prof.map(([r, y]) => [c * r - sn * 0.01 * Math.sin(r * 40), y, sn * r + c * 0.01 * Math.sin(r * 40)]);
      tr.add(sweep(pts, (t) => 3e-3 - 12e-4 * t, { seg: 12, radial: 4, caps: true }), "foliage.dark");
      for (let k = 1; k < 6; k++) {
        const q = pts[Math.min(pts.length - 1, k + 1)];
        const side = k % 2 ? 1 : -1;
        tr.add(tint(ellipsoid(0.021, 28e-4, 0.013, 6, 3), () => 0.85 + 0.25 * ((k * 5 + i) % 3) / 2), "foliage.leaf", { p: [q[0] + side * sn * 0.012, q[1] + 3e-3, q[2] - side * c * 0.012], r: [0.6 * side, a + side * 0.9, 0.4] });
      }
    });
  }
}
function setSoil(obj, level) {
  obj.traverse((o) => {
    const s = o.userData.soil;
    if (s) s.level = level;
  });
  refreshSoil(obj);
  const top = obj.getObjectByName("top");
  if (top) {
    top.position.y = top.userData.y0 + top.userData.span * clamp(level);
    top.visible = level > 0.01;
  }
}
const SHEARS = {
  secateurs: { L: 0.06, W: 0.024, curve: 0.012, anvil: 1.25, handle: 0.135, spread: 0.022, t: 34e-4, hr: 95e-4, open: 0.42, bare: 0.22 },
  snips: { L: 0.05, W: 0.012, curve: 4e-3, anvil: 0.9, handle: 0.075, spread: 0.02, t: 26e-4, hr: 68e-4, open: 0.36, bare: 0.12, loops: true },
  loppers: { L: 0.17, W: 0.07, curve: 0.03, anvil: 1.3, handle: 0.56, spread: 0.06, t: 6e-3, hr: 0.015, open: 0.45, bare: 0.6 },
  hedgeShears: { L: 0.23, W: 0.038, curve: 0, anvil: 1, handle: 0.3, spread: 0.07, t: 42e-4, hr: 0.016, open: 0.3, bare: 0.4, straight: true }
};
function bladeOutline(cfg, s) {
  const N = 14;
  const spine = [];
  const edge = [];
  const bev = [];
  const W = cfg.W;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const y = -0.01 + t * (cfg.L + 0.01);
    if (cfg.straight) {
      const w = W / 2 * (1 - 0.35 * t) * (1 - 0.6 * smooth(0.9, 1, t));
      const wave = 18e-4 * Math.sin(t * 26) * smooth(0.1, 0.3, t);
      spine.push([s * w, y]);
      edge.push([-s * (w * 0.75 + wave), y]);
      bev.push([-s * (w * 0.75 + wave) + s * W * 0.16, y]);
      continue;
    }
    if (s > 0) {
      const c = -cfg.curve * t * t + 0.18 * W * (1 - t);
      const w = W / 2 * (1 - 0.86 * Math.pow(t, 1.5));
      spine.push([c + w, y]);
      edge.push([c - w * 0.85, y]);
      bev.push([c - w * 0.85 + W * 0.22 * (1 - 0.7 * t), y]);
    } else {
      const c = -cfg.curve * 1.1 * t * t - 0.2 * W * (1 - t);
      const w = W / 2 * cfg.anvil * (1 - 0.72 * t * t);
      const jaw = 0.24 * W * Math.sin(PI * clamp((t - 0.1) / 0.78));
      spine.push([c - w, y]);
      edge.push([c + w * 0.75 - jaw, y]);
    }
  }
  const body = [...spine, ...edge.slice().reverse()];
  const k = Math.round(N * 0.88);
  const bevel = bev.length ? [...edge.slice(1, k), ...bev.slice(1, k).reverse()] : [];
  return { body, bevel };
}
function shearBlade(cfg, s) {
  return extrude(polyShape(bladeOutline(cfg, s).body), cfg.t, { bevel: Math.min(8e-4, cfg.t * 0.25), bevelSegs: 1 });
}
function shearHalf(b, cfg, s, looks, name) {
  const h = b.part(name);
  const z = s * (cfg.t / 2 + 2e-4);
  h.add(shearBlade(cfg, s), looks.blade, { p: [0, 0, z] });
  const bev = bladeOutline(cfg, s).bevel;
  if (bev.length > 3) h.add(extrude(polyShape(bev), 4e-4, { bevel: 0 }), "metal.chrome", { p: [0, 0, z + s * (cfg.t / 2 + 1e-4)] });
  h.add(faceZ(cyl(cfg.W * 0.42, cfg.t, 18)), looks.blade, { p: [0, 0, z - cfg.t / 2] });
  const sx = -s;
  const H = cfg.handle;
  const path = [
    [0, -4e-3, 0],
    [sx * cfg.spread * 0.3, -H * 0.16, 0],
    [sx * cfg.spread * 0.7, -H * 0.5, 0],
    [sx * cfg.spread * 0.95, -H * 0.85, 0],
    [sx * cfg.spread, -H, 0]
  ];
  const zH = s * (cfg.hr * 0.35);
  const at = (t) => {
    const f = t * (path.length - 1);
    const i = Math.min(path.length - 2, Math.floor(f));
    const u = f - i;
    return [path[i][0] + (path[i + 1][0] - path[i][0]) * u, path[i][1] + (path[i + 1][1] - path[i][1]) * u, zH];
  };
  const sample = (t0, t1, n) => Array.from({ length: n + 1 }, (_, i) => at(t0 + (t1 - t0) * i / n));
  const long = cfg.handle > 0.2;
  h.add(sweep(sample(0, cfg.bare + 0.04, 6), long ? cfg.hr * 0.62 : () => [cfg.t * 0.9, cfg.hr * 0.55], { seg: 10, radial: 8, caps: true, up: [0, 0, 1] }), long ? looks.metal : looks.blade);
  h.add(
    sweep(sample(cfg.bare, 1, 8), (t) => {
      const k = 1 + 0.12 * Math.sin(PI * t);
      return long ? cfg.hr * k : [cfg.hr * 0.72 * k, cfg.hr * k];
    }, { seg: 16, radial: 10, caps: ["round", "round"], up: [0, 0, 1] }),
    looks.sleeve
  );
  if (cfg.loops) {
    const [ex, ey] = at(1);
    const ring = [];
    for (let i = 0; i < 20; i++) {
      const a = i / 20 * TAU;
      ring.push([ex + sx * (0.011 + Math.cos(a) * 0.011 * (Math.cos(a) * sx > 0 ? 1 : 0.4)), ey + 0.012 + Math.sin(a) * 0.032, zH]);
    }
    h.add(sweep(ring, () => [42e-4, 55e-4], { seg: 30, radial: 6, closed: true, up: [0, 0, 1] }), looks.sleeve);
  }
  return h;
}
function setShearOpen(obj, v) {
  const A = obj.getObjectByName("halfA");
  const Bh = obj.getObjectByName("halfB");
  if (!A || !Bh) return;
  const a = clamp(v) * (A.userData.open ?? 0.3);
  A.rotation.z = -a;
  Bh.rotation.z = a;
  const sp = obj.getObjectByName("spring");
  if (sp) {
    const [ax, ay] = sp.userData.pA;
    const [bx, by] = sp.userData.pB;
    const rot = (x, y, t) => [x * Math.cos(t) - y * Math.sin(t), x * Math.sin(t) + y * Math.cos(t)];
    const pa = rot(ax, ay, -a);
    const pb = rot(bx, by, a);
    const m = new Vector3((pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2, 0).applyEuler(new Euler(A.rotation.x, A.rotation.y, 0, A.rotation.order));
    sp.position.set(A.position.x + m.x, A.position.y + m.y, A.position.z + m.z);
    sp.rotation.z = Math.atan2(pb[1] - pa[1], pb[0] - pa[0]);
    sp.scale.x = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]);
  }
}
const LOAD_LOOK = { soil: "soil", sand: "sand", leaves: "foliage.dry", logs: "bark", bricks: "stone.brick" };
function tubAt(tb, y) {
  const f = clamp((y - tb.bot[2]) / (tb.top[2] - tb.bot[2]));
  return [tb.bot[0] + (tb.top[0] - tb.bot[0]) * f, tb.bot[1] + (tb.top[1] - tb.bot[1]) * f, (tb.bot[3] ?? 0) + ((tb.top[3] ?? 0) - (tb.bot[3] ?? 0)) * f];
}
function heapGeo(tb, fill, seed, leaves) {
  const fy = tb.bot[2] + tb.t + 1e-3;
  const ty = tb.top[2];
  const L = fy + (ty - fy) * 0.9 * clamp(fill);
  const ins = tb.t + 4e-3;
  const ring = (y, s = 1, dy = 0) => {
    const [ax, az, cz] = tubAt(tb, y);
    return [(ax - ins) * s, (az - ins) * s, y + dy, cz];
  };
  const dome = Math.min(tb.top[0], tb.top[1]) * (0.12 + 0.3 * smooth(0.6, 1, fill));
  const rings = [[0, 0, fy, tubAt(tb, fy)[2]], ring(fy), ring(L)];
  for (let k = 1; k <= 4; k++) {
    const a = k / 4 * (PI / 2);
    rings.push(ring(L, Math.cos(a) * 0.98 + 0.02, dome * Math.sin(a)));
  }
  rings.push([0, 0, L + dome + 2e-3, tubAt(tb, L)[2]]);
  const g = loft(rings, { n: tb.n, nu: 32, deg: 70, wob: (u, j) => j >= 3 ? 1 + 0.05 * (noise3(Math.cos(u * TAU) * 2, j * 0.7, Math.sin(u * TAU) * 2, seed) - 0.5) : 1 });
  return tint(g, (x, y, z) => 0.8 + (leaves ? 0.45 : 0.3) * noise3(x * 30, y * 30, z * 30, seed));
}
function stackedLoad(b, tb, kind, seed) {
  const rnd = rng(seed);
  const fy = tb.bot[2] + tb.t + 1e-3;
  for (let k = 0; k < 3; k++) {
    const p = b.part(`${kind}${k}`);
    if (kind === "logs") {
      const r = 0.045;
      const y = fy + r + k * r * 1.75;
      const [ax, az, cz] = tubAt(tb, y);
      const len = Math.min(0.48, (ax - tb.t) * 2 - 0.04);
      const n = Math.max(1, Math.floor(((az - tb.t) * 2 - 0.02) / (r * 2.05)));
      for (let i = 0; i < n; i++) {
        const z = cz + (i - (n - 1) / 2) * r * 2.05 + k % 2 * r * 0.5;
        const rr = r * (0.85 + rnd() * 0.25);
        const ry = (rnd() - 0.5) * 0.15;
        p.add(faceX(cyl(rr, len, 9)), "bark", { p: [-len / 2, y - r + rr, z], r: [0, ry, 0] });
        for (const e of [-1, 1]) p.add(faceX(cyl(rr * 0.86, 4e-3, 9)), "wood.raw", { p: [e > 0 ? len / 2 * Math.cos(ry) - 1e-3 : -len / 2 * Math.cos(ry) - 3e-3, y - r + rr, z - e * (len / 2) * Math.sin(ry)], r: [0, ry, 0] });
      }
    } else {
      const bh = 0.065;
      const y = fy + bh / 2 + k * bh;
      const [ax, az, cz] = tubAt(tb, y - bh / 2);
      const nx = Math.max(1, Math.floor(((ax - tb.t) * 2 - 0.02) / 0.215));
      const nz = Math.max(1, Math.floor(((az - tb.t) * 2 - 0.02) / 0.105));
      for (let i = 0; i < nx; i++)
        for (let j = 0; j < nz; j++) p.add(cbox(0.205, bh, 0.098, 4e-3), "stone.brick", { p: [(i - (nx - 1) / 2) * 0.215 + k % 2 * 0.02, y, cz + (j - (nz - 1) / 2) * 0.105], r: [0, (rnd() - 0.5) * 0.08, 0] });
    }
  }
}
function barrowRefresh(obj) {
  const s = memo(obj, "barrow", { fill: 0.6, load: "soil", tip: 0 });
  const bp = obj.getObjectByName("barrow");
  if (bp) bp.rotation.x = s.tip * (bp.userData.tipMax ?? 0.7);
  const eff = s.fill * (1 - smooth(0.35, 0.85, s.tip));
  const load = s.load in LOAD_LOOK ? s.load : "soil";
  const loose = load === "soil" || load === "sand" || load === "leaves";
  const heap = obj.getObjectByName("load");
  if (heap) {
    const tb = heap.userData.tub;
    heap.geometry.dispose();
    heap.geometry = heapGeo(tb, Math.max(0.02, eff), 7, load === "leaves");
    heap.material = M(LOAD_LOOK[load]);
    heap.visible = loose && eff > 0.02;
  }
  for (let k = 0; k < 3; k++) {
    vis(obj, `logs${k}`, load === "logs" && eff > k / 3 + 0.02);
    vis(obj, `bricks${k}`, load === "bricks" && eff > k / 3 + 0.02);
  }
  const spilled = s.tip > 0.6 && s.fill > 0.05;
  const spill = obj.getObjectByName("spill");
  if (spill) spill.material = M(LOAD_LOOK[load]);
  stash(spill, spilled && loose, 0.5 + 0.5 * s.fill);
  stash(obj.getObjectByName("spillLogs"), spilled && load === "logs");
  stash(obj.getObjectByName("spillBricks"), spilled && load === "bricks");
}
const SACKS = {
  soil: { bag: "plastic.dark", top: "folded", text: "COMPOST", bg: "plastic.secondary", fg: "paper.white", fill: "soil" },
  flour: { bag: "paper.white", top: "folded", text: "FLOUR", bg: "paper.white", fg: "#9c2a20", fill: "cotton" },
  coffee: { bag: "straw", top: "tied", text: "COFFEE", bg: "straw", fg: "#3a2214", fill: "food.chocolate", burlap: true },
  feed: { bag: "fabric.light", top: "folded", text: "ANIMAL FEED", bg: "paint.secondary", fg: "paper.white", fill: "food.waffle" },
  sandbag: { bag: "straw", top: "tied", text: "SAND", bg: "straw", fg: "#3a2a1c", fill: "sand", burlap: true },
  potato: { bag: "paper.kraft", top: "tied", text: "POTATOES", bg: "paper.kraft", fg: "#3a2214", fill: "food.bread", burlap: true },
  swag: { bag: "paper.kraft", top: "tied", text: "$", bg: "paper.kraft", fg: "#2e5a2e", fill: "metal.gold", burlap: true }
};
const SACK_BODY = [
  [0.17, 0, 0],
  [0.215, 0.09, 6e-3],
  [0.238, 0.13, 0.035],
  [0.25, 0.148, 0.085],
  [0.256, 0.156, 0.3],
  [0.25, 0.15, 0.48],
  [0.236, 0.136, 0.58]
];
function sackFrontZ(x, y) {
  let ax = SACK_BODY[0][0];
  let az = SACK_BODY[0][1];
  for (let i = 1; i < SACK_BODY.length; i++) {
    const [x0, z0, y0] = SACK_BODY[i - 1];
    const [x1, z1, y1] = SACK_BODY[i];
    if (y <= y1 || i === SACK_BODY.length - 1) {
      const t = clamp((y - y0) / (y1 - y0));
      ax = x0 + (x1 - x0) * t;
      az = z0 + (z1 - z0) * t;
      break;
    }
  }
  return az * Math.cbrt(Math.max(0, 1 - Math.abs(x / ax) ** 3));
}
function kibbleGeo(d, fill, small) {
  const f = clamp(fill);
  const span = d.rimY - d.floorY;
  const L = d.floorY + span * (0.06 + 0.8 * f);
  const R0 = interp(d.inner, L);
  const mound = span * (0.08 + 0.3 * smooth(0.55, 1, f));
  const hole = 0.78 * smooth(0.55, 0.05, f);
  const y0 = d.floorY + 12e-4;
  const h = (r, x, z) => {
    const n2 = 18e-4 * (noise3(x * 260, 0, z * 260, d.seed) - 0.5);
    if (hole <= 0) return clamp(L + mound * (1 - r * r) + n2, y0, d.rimY - 1e-3);
    const k = smooth(hole, Math.min(1, hole + 0.32), r);
    return clamp(y0 + (L + mound * 0.35 - y0) * k + n2 * k, y0, d.rimY - 1e-3);
  };
  const v0 = hole > 0 ? hole * 0.92 : 0;
  const top = surface(32, 7, (u, v) => {
    const a = u * TAU;
    const rr = v0 + (1 - v0) * v;
    const ex = Math.cos(a) * R0;
    const ez = Math.sin(a) * R0;
    const Re = (interp(d.inner, h(1, ex, ez)) - 12e-4) / R0;
    const r = rr * Re;
    const x = Math.cos(a) * r * R0;
    const z = Math.sin(a) * r * R0;
    return [x, h(r, x, z), z];
  }, { closedU: true });
  const geos = [tint(top, (x, y, z) => 0.82 + 0.25 * noise3(x * 200, y * 200, z * 200, d.seed))];
  const rnd = rng(d.seed + 11);
  const n = Math.round(22 + 44 * f);
  const ps = small ? 0.55 : 1;
  for (let i = 0; i < n; i++) {
    const a = rnd() * TAU;
    const stray = hole > 0 && i % 6 === 0;
    const r = stray ? rnd() * hole * 0.9 : hole > 0 ? hole + (1 - hole) * (0.15 + 0.7 * rnd()) : Math.sqrt(rnd()) * 0.86;
    const x = Math.cos(a) * r * R0;
    const z = Math.sin(a) * r * R0;
    const g = ellipsoid(5e-3 * ps, 32e-4 * ps, 45e-4 * ps, 6, 4);
    g.rotateX(rnd() * 3);
    g.rotateY(rnd() * 3);
    g.translate(x, (stray ? y0 + 12e-4 : h(r, x, z)) + 14e-4 * ps, z);
    const k = 0.55 + rnd() * 0.35;
    geos.push(tint(g, () => k));
  }
  return merge(geos, true);
}
function waterGeo(d, fill) {
  const L = d.floorY + (d.rimY - d.floorY) * (0.04 + 0.82 * clamp(fill));
  const R = interp(d.inner, L) - 8e-4;
  const g = lathe([[R - 6e-4, L - 2e-3], [R, L + 22e-4], [R * 0.985, L + 12e-4], [R * 0.9, L], [0, L]], 40, 80);
  return tint(g, (x, _y, z) => 0.9 + 0.22 * smooth(0.75, 1, Math.hypot(x, z) / R));
}
function bowlRefresh(obj) {
  const s = memo(obj, "bowl", { fill: 0.7, food: "kibble" });
  let first = true;
  obj.traverse((o) => {
    const m = o;
    const d = m.isMesh ? m.userData.bowl : void 0;
    if (!d) return;
    const water = m.userData.water;
    m.geometry.dispose();
    m.geometry = water ? waterGeo(d, s.fill) : kibbleGeo(d, s.fill, !!m.userData.small);
    m.visible = (water ? s.food === "water" : s.food !== "water") && s.fill > 0.01;
    if (first && !water) {
      const sf = obj.getObjectByName("surface");
      if (sf) sf.position.y = (m.position.y ?? 0) + d.floorY + (d.rimY - d.floorY) * (0.06 + 0.8 * s.fill);
      first = false;
    }
  });
}
function bowlFood(b, d, foodLook, small = false) {
  const k = b.mesh("food", kibbleGeo(d, 0.7, small), foodLook);
  k.userData.bowl = d;
  k.userData.small = small;
  const w = b.mesh("water", waterGeo(d, 0.7), "liquid.water");
  w.userData.bowl = d;
  w.userData.water = true;
  w.castShadow = false;
}
function wire(b, a, e, look, r = 2e-3) {
  b.add(rod(a, e, r, r, 6), look);
}
function wireDoor(b, o) {
  const d = b.part("door", { p: o.at });
  tag(d, { hinge: o.hinge });
  const x0 = o.hinge === "side" ? 0 : -o.w / 2;
  const y0 = o.hinge === "side" ? -o.h / 2 : 0;
  const r = o.r ?? 22e-4;
  const loop = [[x0, y0, 0], [x0 + o.w, y0, 0], [x0 + o.w, y0 + o.h, 0], [x0, y0 + o.h, 0]];
  d.add(sweep(loop, r * (o.frame ?? 1.8), { closed: true, curve: "linear", seg: 24, radial: 6 }), o.look);
  for (let i = 1; i <= o.bars; i++) {
    const x = x0 + i / (o.bars + 1) * o.w;
    wire(d, [x, y0, 0], [x, y0 + o.h, 0], o.look, r);
  }
  for (let i = 1; i <= (o.cross ?? 0); i++) {
    const y = y0 + i / ((o.cross ?? 0) + 1) * o.h;
    wire(d, [x0, y, 2e-3], [x0 + o.w, y, 2e-3], o.look, r);
  }
  if (o.latch) rb(d, 0.016, 0.04, 0.012, o.latch, [x0 + o.w - 4e-3, y0 + o.h / 2, 4e-3], 3e-3);
  d.mark("doorCentre", [x0 + o.w / 2, y0 + o.h / 2, 0], aim([0, 0, 1]));
  return d;
}
function barsGeo(n) {
  const geos = [];
  for (let i = 0; i < Math.max(1, n); i++) {
    const h = 6e-3 + i * 35e-4;
    const g = rbox(65e-4, h, 12e-4, 4e-4);
    g.translate(-0.016 + i * 8e-3, -0.011 + h / 2, 12e-4);
    geos.push(g);
  }
  return merge(geos, true);
}
function detectorRefresh(obj) {
  const s = memo(obj, "detector", { on: true, signal: 0 });
  const n = s.on ? Math.round(clamp(s.signal) * 5) : 0;
  const bars = obj.getObjectByName("bars");
  if (bars) {
    bars.geometry.dispose();
    bars.geometry = barsGeo(n);
    bars.visible = n > 0;
  }
  const disp = obj.getObjectByName("display");
  if (disp) disp.material = M(s.on ? "glow.screen" : "plastic.dark");
  partLook(obj, "lamp", !s.on ? "plastic.dark" : s.signal > 0.6 ? "glow.ok" : s.signal > 0.2 ? "glow.warm" : "plastic.grey");
  stash(obj.getObjectByName("ping"), s.on && s.signal > 0.5);
  obj.userData.beep = s.on && s.signal > 0.5;
}
function combCells(w, h, cell, side, seed) {
  const r = cell / Math.sqrt(3);
  const dx = cell;
  const dy = 1.5 * r;
  const nx = Math.floor(w / dx);
  const ny = Math.floor((h - 2 * r) / dy) + 1;
  const pos = [];
  const col = [];
  const x0 = -((nx - 1) * dx) / 2 - dx / 4;
  const y0 = -((ny - 1) * dy) / 2;
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const cx = x0 + i * dx + (j % 2 ? dx / 2 : 0);
      const cy = y0 + j * dy;
      const deep = 0.35 + 0.18 * hash3(i, j, 0, seed);
      for (let k = 0; k < 6; k++) {
        const a0 = PI / 6 + k / 6 * TAU;
        const a1 = PI / 6 + (k + 1) / 6 * TAU;
        const p0 = [cx + Math.cos(a0) * r * 0.97, cy + Math.sin(a0) * r * 0.97, 0];
        const p1 = [cx + Math.cos(a1) * r * 0.97, cy + Math.sin(a1) * r * 0.97, 0];
        const tri = side > 0 ? [[cx, cy, -6e-4], p0, p1] : [[cx, cy, 6e-4], p1, p0];
        for (const q of tri) {
          pos.push(q[0], q[1], q[2] * side);
          const c = q === tri[0] ? deep : 1.25;
          col.push(c, c, c);
        }
      }
    }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  g.computeVertexNormals();
  return g;
}
const COOLERS = {
  picnic: { W: 0.6, D: 0.35, H: 0.31, lidH: 0.07, t: 0.035, body: "plastic.primary", lid: "plastic.white", liner: "plastic.white" },
  fishing: { W: 0.6, D: 0.35, H: 0.31, lidH: 0.07, t: 0.035, body: "plastic.white", lid: "plastic.secondary", liner: "plastic.white" },
  softBag: { W: 0.4, D: 0.26, H: 0.25, lidH: 0.035, t: 0.014, body: "fabric.dark", lid: "fabric.dark", liner: "plastic.grey", soft: true },
  lunchBox: { W: 0.24, D: 0.16, H: 0.105, lidH: 0.03, t: 6e-3, body: "plastic.secondary", lid: "plastic.white", liner: "plastic.white" }
};
function coolerRefresh(obj) {
  const s = memo(obj, "cooler", { fill: 0.5, contents: "drinks" });
  const ice = obj.getObjectByName("ice");
  const items = obj.getObjectByName("items");
  const lunch = !!obj.getObjectByName("lunch");
  if (ice) {
    const span = ice.userData.span;
    const h = Math.max(4e-3, span * clamp(s.fill));
    ice.scale.y = h;
    ice.visible = s.contents !== "empty" && s.fill > 0.01;
    if (items) items.position.y = ice.position.y + (ice.visible ? h : 0);
    vis(obj, "iceTop", ice.visible);
  }
  for (const k of ["drinks", "fish", "cubes"]) vis(obj, k, s.contents === k || k === "cubes" && s.contents === "ice");
  if (lunch) vis(obj, "lunch", s.contents !== "empty");
}
const lib48 = {
  seedPacket: {
    desc: "Seed packet: 9 x 14 cm paper envelope with a coloured name band (`text` param), a low-relief crop picture and a crimped top; torn opens it, pour tips it and pours loose seeds from the mouth onto a little pile. Variants tomato, sunflower, carrot, lettuce, flower mix, pumpkin, plus a cardboard seed tray box holding six packets",
    category: "nature",
    tags: ["seed", "seeds", "seed packet", "envelope", "gardening", "planting", "farm", "greenhouse", "window garden", "garden centre", "sow"],
    variants: ["tomato", "sunflower", "carrot", "lettuce", "flowerMix", "pumpkin", "tray"],
    slots: { paper: "paper.white", box: "cardboard" },
    anchors: ["grip", "mouth"],
    tool: { shape: "compact", forward: [0, 1, 0], tip: "mouth" },
    heroScale: 1.6,
    params: { text: "name printed on the band (default: the crop name)" },
    states: {
      torn: {
        desc: "top strip torn off (open mouth)",
        default: false,
        apply: (obj, v) => {
          const t = !!v || Number(st(obj, "pour", 0)) > 0.02;
          vis(obj, "topStrip", !t);
          vis(obj, "torn", t);
        }
      },
      pour: {
        desc: "pouring 0..1: tips the packet (opens it) and shows seeds falling from the mouth",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const t = clamp(Number(v));
          const pk = obj.getObjectByName("packet");
          if (!pk) return;
          const torn = t > 0.02 || !!st(obj, "torn", false);
          vis(obj, "topStrip", !torn);
          vis(obj, "torn", torn);
          const a = -1.9 * t;
          pk.rotation.z = a;
          const h = pk.userData.half ?? 0.07;
          const dx = -Math.sin(a);
          const dy = Math.cos(a);
          const seeds = obj.getObjectByName("seeds");
          if (seeds) {
            seeds.position.set(pk.position.x + dx * (h + 4e-3), pk.position.y + dy * (h + 4e-3), 0);
            seeds.userData.home = [seeds.position.x, seeds.position.y, 0];
            stash(seeds, t > 0.45);
          }
          stash(obj.getObjectByName("seedPile"), t > 0.7);
        }
      }
    },
    gallery: {
      torn: { state: { torn: true } },
      pouring: { state: { pour: 1 } },
      sunflower: { variant: "sunflower" },
      carrot: { variant: "carrot" },
      lettuce: { variant: "lettuce" },
      flowerMix: { variant: "flowerMix" },
      pumpkin: { variant: "pumpkin" },
      tray: { variant: "tray" }
    },
    build(c) {
      const b = c.b;
      const paper = c.m("paper");
      if (c.variant === "tray") {
        const box = c.m("box");
        const W = 0.12;
        const D = 0.2;
        rb(b, W, 4e-3, D, box, [0, 2e-3, 0], 15e-4);
        for (const s of [-1, 1]) rb(b, 4e-3, 0.07, D, box, [s * (W / 2 - 2e-3), 0.035, 0], 15e-4);
        rb(b, W, 0.07, 4e-3, box, [0, 0.035, -D / 2 + 2e-3], 15e-4);
        rb(b, W, 0.045, 4e-3, box, [0, 0.0225, D / 2 - 2e-3], 15e-4);
        labelPlate(b.at({ p: [0, 0.024, D / 2] }), { w: 0.09, h: 0.03, text: c.param("text", "SEEDS"), bg: "cardboard", fg: "#3a2a1c", plate: false });
        const kinds = ["pumpkin", "sunflower", "lettuce", "carrot", "flowerMix", "tomato"];
        kinds.forEach((k2, i) => seedPacket(b.at({ p: [0, 4e-3, -0.072 + i * 0.03], r: [-0.14, 0, 0] }), k2, { text: SEED_KINDS[k2].name, paper, simple: true, top: true }));
        b.mark("grip", [W / 2, 0.06, 0], gripRot([0, 0, 1], [1, 0, 0]));
        b.mark("mouth", [0, 0.07, 0], aim([0, 1, 0]));
        b.mark("inside", [0, 4e-3, 0]);
        return;
      }
      const kind = c.variant in SEED_KINDS ? c.variant : "tomato";
      const k = SEED_KINDS[kind];
      const half = 0.07;
      const pk = b.part("packet", { p: [0, half, 0] });
      tag(pk, { half });
      const f = pk.at({ p: [0, -half, 0] });
      seedPacket(f, kind, { text: c.param("text", k.name), paper, simple: false, top: false });
      const strip = f.part("topStrip");
      rb(strip, 0.09, 0.013, 42e-4, paper, [0, 0.1335, 0], 15e-4);
      for (let i = 0; i < 9; i++) strip.add(cbox(12e-4, 9e-3, 46e-4), "paper.white", { p: [-0.04 + i * 0.01, 0.1335, 0] });
      const torn = f.part("torn");
      const zig = [[-0.045, 0]];
      for (let i = 0; i <= 18; i++) zig.push([-0.045 + i * 5e-3, 35e-4 + (i % 2 ? 28e-4 : 0) + i * 7 % 3 * 6e-4]);
      zig.push([0.045, 0]);
      torn.add(extrude(polyShape(zig), 42e-4, { bevel: 4e-4, bevelSegs: 1 }), paper, { p: [0, 0.1272, 0] });
      torn.add(ellipsoid(0.038, 18e-4, 23e-4, 12, 4), "ink", { p: [0, 0.1312, 0] });
      pk.mark("mouth", [0, half, 0], aim([0, 1, 0]));
      pk.mark("grip", [0, 0, 0], GRIP);
      const seeds = b.part("seeds");
      const rnd = rng(c.seed + 3);
      const ss = k.size;
      for (let i = 0; i < 9; i++)
        seeds.add(ellipsoid(26e-4 * ss, 16e-4 * ss, 14e-4 * ss, 6, 4), k.seed, { p: [(rnd() - 0.5) * 4e-3 + i * 12e-4, -i * 44e-4, (rnd() - 0.5) * 4e-3], r: [rnd() * 3, rnd() * 3, rnd() * 3] });
      const pile = b.part("seedPile", { p: [0.075, 0, 0] });
      pile.add(blob([0.013, 5e-3, 0.011], { seed: 4, amp: 0.15, detail: 1, smoothDeg: 70, squash: 0.2 }), k.seed);
      for (let i = 0; i < 7; i++) {
        const a = rnd() * TAU;
        const r = 6e-3 + rnd() * 9e-3;
        pile.add(ellipsoid(26e-4 * ss, 14e-4 * ss, 16e-4 * ss, 6, 4), k.seed, { p: [Math.cos(a) * r, 3e-3 + (0.012 - r) * 0.25, Math.sin(a) * r], r: [0, rnd() * 3, 0.2] });
      }
    }
  },
  planter: {
    desc: "Planting container without a fixed plant: 20 cm terracotta pot on a saucer, 60 cm wooden window box, wire hanging basket with a coir liner and chains, 6-cell plastic seed-starter tray, or a felt grow bag. States: soil fill, moisture (darker soil), planted (seed mounds) and grow (sprout stage, one per plant point)",
    category: "nature",
    tags: ["planter", "pot", "flower pot", "terracotta", "window box", "hanging basket", "seed tray", "seedling", "grow bag", "soil", "gardening", "planting", "sprout", "greenhouse"],
    variants: ["terracotta", "windowBox", "hangingBasket", "seedTray", "growBag"],
    slots: { body: "ceramic.terracotta", trim: "metal.dark" },
    anchors: ["soil", "rim", "grip"],
    heroScale: 1.4,
    budget: "medium",
    states: {
      soil: {
        desc: "soil fill 0..1 of the container",
        default: 1,
        range: [0, 1],
        apply: (obj, v) => setSoil(obj, clamp(Number(v)))
      },
      moisture: {
        desc: "soil moisture 0 (dry, light) .. 1 (freshly watered, dark)",
        default: 0.2,
        range: [0, 1],
        apply: (obj, v) => {
          obj.traverse((o) => {
            const s = o.userData.soil;
            if (s) s.moist = clamp(Number(v));
          });
          refreshSoil(obj);
        }
      },
      planted: {
        desc: "seeds sown: a small soil mound at every plant point",
        default: false,
        apply: (obj, v) => vis(obj, "mounds", !!v)
      },
      grow: {
        desc: "sprout stage 0 (none) .. 1 (seedling with first true leaves)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const g = clamp(Number(v));
          obj.traverse((o) => {
            if (o.name === "trail") {
              stash(o, g > 0.2);
              if (g > 0.2) o.scale.set(1, 0.3 + 0.7 * g, 1);
              return;
            }
            if (!/^sprout\d+$/.test(o.name)) return;
            o.visible = g > 0.02;
            o.scale.setScalar(Math.max(0.05, g) * (o.userData.sz ?? 1));
          });
        }
      }
    },
    gallery: {
      empty: { state: { soil: 0 } },
      planted: { state: { planted: true, grow: 0.5, moisture: 0.9 } },
      sprouting: { state: { planted: true, grow: 0.8, moisture: 0.6 } },
      windowBox: { variant: "windowBox", state: { planted: true, grow: 1 } },
      hangingBasket: { variant: "hangingBasket", state: { grow: 0.6 } },
      seedTray: { variant: "seedTray", state: { planted: true, grow: 0.5, moisture: 0.7 } },
      growBag: { variant: "growBag", state: { soil: 0.8, grow: 1 } }
    },
    build(c) {
      const b = c.b;
      const v = c.variant;
      if (v === "windowBox") {
        const body = c.m("body", "wood.mid");
        const fy = 0.015;
        rb(b, 0.04, fy + 2e-3, 0.15, "wood.dark", [-0.22, fy / 2, 0], 3e-3);
        rb(b, 0.04, fy + 2e-3, 0.15, "wood.dark", [0.22, fy / 2, 0], 3e-3);
        const H = 0.17;
        const ax = 0.3;
        const az = 0.09;
        const t = 0.015;
        const rings = [[0, 0, fy], [ax - 4e-3, az - 4e-3, fy]];
        for (const gy of [H / 3, 2 * H / 3]) rings.push([ax, az, fy + gy - 4e-3], [ax - 3e-3, az - 3e-3, fy + gy], [ax, az, fy + gy + 4e-3]);
        rings.push([ax, az, fy + H], [ax - t, az - t, fy + H], [ax - t, az - t, fy + t], [0, 0, fy + t]);
        b.add(loft(rings, { n: 10, nu: 48 }), body);
        soilFill(b, { k: "loft", cells: [{ cx: 0, cz: 0, b: [ax - t, az - t], t: [ax - t, az - t] }], n: 10, floorY: fy + t, topY: fy + H, maxY: fy + H - 0.018 }, 0, [[-0.18, 0, 0], [0, 0, 0], [0.18, 0, 0]], 2, c.seed, { stake: true });
        b.mark("rim", [0, fy + H, az], aim([0, 0, 1]));
        b.mark("grip", [ax, fy + H * 0.6, 0], gripRot([0, 0, 1], [1, 0, 0]));
        b.mark("inside", [0, fy + t, 0]);
        return;
      }
      if (v === "seedTray") {
        const body = c.m("body", "plastic.dark");
        const H = 0.055;
        const P = 0.056;
        const cells = [];
        const pts = [];
        for (let iz = 0; iz < 2; iz++)
          for (let ix = 0; ix < 3; ix++) {
            const cx = (ix - 1) * P;
            const cz = (iz - 0.5) * P;
            b.add(loft(tubRings([0.019, 0.019, 0], [0.0272, 0.0272, H], 14e-4, 16e-4), { n: 6, nu: 28 }), body, { p: [cx, 0, cz] });
            cells.push({ cx, cz, b: [0.0176, 0.0176], t: [0.0258, 0.0258] });
            pts.push([cx, 0, cz]);
          }
        const W = 3 * P + 0.012;
        const D = 2 * P + 0.012;
        for (const s of [-1, 1]) {
          rb(b, W, 3e-3, 8e-3, body, [0, H - 15e-4, s * (D / 2 - 4e-3)], 1e-3);
          rb(b, 8e-3, 3e-3, D, body, [s * (W / 2 - 4e-3), H - 15e-4, 0], 1e-3);
          rb(b, 3e-3, 3e-3, D - 8e-3, body, [s * P * 0.5, H - 15e-4, 0], 1e-3);
        }
        rb(b, W - 8e-3, 3e-3, 3e-3, body, [0, H - 15e-4, 0], 1e-3);
        const deck = new Shape();
        deck.moveTo(-W / 2 + 4e-3, -D / 2 + 4e-3);
        deck.lineTo(W / 2 - 4e-3, -D / 2 + 4e-3);
        deck.lineTo(W / 2 - 4e-3, D / 2 - 4e-3);
        deck.lineTo(-W / 2 + 4e-3, D / 2 - 4e-3);
        for (const cl of cells) {
          const hole = new Path();
          for (let k = 0; k < 24; k++) {
            const [x, z] = sePt(1 - k / 24, 0.0262, 0.0262, 6);
            if (k === 0) hole.moveTo(cl.cx + x, cl.cz + z);
            else hole.lineTo(cl.cx + x, cl.cz + z);
          }
          deck.holes.push(hole);
        }
        b.add(extrude(deck, 24e-4, { bevel: 4e-4, bevelSegs: 1, curveSegs: 4 }).rotateX(-PI / 2), body, { p: [0, H - 24e-4, 0] });
        soilFill(b, { k: "loft", cells, n: 6, floorY: 16e-4, topY: H, maxY: H - 6e-3 }, 0, pts, 0.85, c.seed);
        b.mark("rim", [0, H, D / 2], aim([0, 0, 1]));
        b.mark("grip", [W / 2, H - 4e-3, 0], gripRot([0, 0, 1], [1, 0, 0]));
        b.mark("inside", [0, 2e-3, 0]);
        return;
      }
      let info;
      let y0 = 0;
      let sz = 1.4;
      if (v === "hangingBasket") {
        const liner = c.m("body", "straw");
        info = vessel(b, { profile: [[0.32, 0], [0.62, 0.2], [0.88, 0.56], [1, 1]], h: 0.14, r: 0.15, wall: 0.014, seg: 28, look: liner, lip: "round", wobble: 0.012, seed: 3, anchors: false, tint: (x, y, z) => 0.85 + 0.25 * noise3(x * 50, y * 50, z * 50, 2) });
        const wire2 = c.m("trim");
        for (let i = 0; i < 8; i++) {
          const a = i / 8 * TAU;
          const pts = [[0, -2e-3, 0], ...info.outer.filter((q) => q[1] > 4e-3).map(([r, y]) => [Math.cos(a) * (r + 3e-3), y, Math.sin(a) * (r + 3e-3)])];
          pts.splice(1, 0, [Math.cos(a) * 0.03, -2e-3, Math.sin(a) * 0.03]);
          b.add(sweep(pts, 22e-4, { seg: 8, radial: 4, caps: "round" }), wire2);
        }
        b.add(torus(info.outerR(0.14) + 3e-3, 35e-4, 6, 40).rotateX(PI / 2), wire2, { p: [0, 0.139, 0] });
        b.add(torus(info.outerR(0.07) + 3e-3, 25e-4, 5, 36).rotateX(PI / 2), wire2, { p: [0, 0.07, 0] });
        const hookY = 0.48;
        for (let i = 0; i < 3; i++) {
          const a = i / 3 * TAU + PI / 6;
          const r = info.outerR(0.14) + 3e-3;
          const ca = Math.cos(a);
          const sa = Math.sin(a);
          b.add(torus(7e-3, 16e-4, 4, 12), wire2, { p: [ca * r, 0.146, sa * r], r: [0, -a, 0] });
          const lo = [ca * (r - 1e-3), 0.153, sa * (r - 1e-3)];
          const hi = [0, hookY - 2e-3, 0];
          const links = 16;
          b.add(sweep([lo, hi], (t) => {
            const k = Math.floor(t * links * 0.9999);
            const f2 = Math.sin(PI * (t * links - k)) ** 0.5;
            return k % 2 ? [42e-4 * f2 + 8e-4, 11e-4] : [11e-4, 42e-4 * f2 + 8e-4];
          }, { seg: links * 3, radial: 4, caps: true }), wire2);
        }
        b.add(torus(0.016, 3e-3, 6, 16), wire2, { p: [0, hookY + 0.015, 0] });
        b.add(sweep([[0, hookY + 0.03, 0], [0, hookY + 0.055, 0], [0.012, hookY + 0.07, 0], [0.022, hookY + 0.058, 0]], 28e-4, { seg: 10, radial: 6, caps: "round" }), wire2);
        b.mark("grip", [0, hookY + 0.05, 0], GRIP);
        sz = 1.3;
      } else if (v === "growBag") {
        const felt = c.m("body", "fabric.dark");
        info = vessel(b, { profile: [[0.93, 0], [0.99, 0.04], [1, 0.14], [1.02, 0.85], [1, 1]], h: 0.24, r: 0.15, wall: 5e-3, look: felt, lip: "round", wobble: 0.025, seed: 9, anchors: false, tint: (x, y, z) => 0.9 + 0.15 * noise3(x * 30, y * 30, z * 30, 5) });
        b.add(torus(0.15, 7e-3, 6, 40).rotateX(PI / 2), felt, { p: [0, 0.236, 0] });
        for (const s of [-1, 1]) {
          const R = (y, z) => Math.sqrt(Math.max(0, (info.outerR(Math.min(0.236, y)) + 15e-4) ** 2 - z * z));
          const pts = [[s * R(0.15, 0.05), 0.15, -0.05], [s * R(0.22, 0.05), 0.22, -0.05], [s * R(0.236, 0.04), 0.262, -0.04], [s * R(0.236, 0), 0.285, 0], [s * R(0.236, 0.04), 0.262, 0.04], [s * R(0.22, 0.05), 0.22, 0.05], [s * R(0.15, 0.05), 0.15, 0.05]];
          b.add(sweep(pts, () => [28e-4, 0.012], { seg: 22, radial: 6, caps: "round", up: [s, 0, 0] }), c.m("trim", "fabric.dark"));
        }
        b.mark("grip", [0.172, 0.27, 0], gripRot([0, 0, 1], [1, 0, 0]));
        sz = 2.5;
      } else {
        const clay = c.m("body");
        b.add(lathe([[0, 0], [0.083, 0], [0.095, 0.02], [0.089, 0.022], [0.08, 8e-3], [0, 8e-3]], 32, 40), clay);
        y0 = 8e-3;
        info = vessel(b.at({ p: [0, y0, 0] }), { profile: "planter", h: 0.18, r: 0.1, wall: 8e-3, look: clay, lip: "round", wobble: 4e-3, seed: 2, anchors: false });
        b.mark("grip", [info.outerR(0.17), y0 + 0.17, 0], gripRot([0, 0, 1], [1, 0, 0]));
        sz = 1.5;
      }
      const f = b.at({ p: [0, y0, 0] });
      const maxY = info.rimY - Math.min(0.02, info.h * 0.12);
      soilFill(f, { k: "lathe", pts: info.inner, floorY: info.floorY, maxY, seg: 28 }, y0, [[0, 0, 0]], sz, c.seed, { stake: v !== "hangingBasket", trail: v === "hangingBasket" ? info.outerR(info.rimY) + 4e-3 : void 0, rimUp: info.rimY - maxY + 6e-3 });
      b.mark("rim", [0, y0 + info.rimY, info.outerR(info.rimY)], aim([0, 0, 1]));
      b.mark("inside", [0, y0 + info.floorY, 0]);
    }
  },
  pruningShears: {
    desc: "Garden cutting tools lying flat (blades toward +Z): 20 cm curved bypass secateurs (red handles, coil spring, safety catch), short spring-loaded garden snips with soft D-loop grips, 75 cm long-handled bypass loppers, or two-handed hedge shears with wavy blades; `open` spreads the blades about `pivot`",
    category: "tools",
    tags: ["secateurs", "pruning shears", "pruners", "snips", "loppers", "hedge shears", "garden", "florist", "bonsai", "tree care", "cut", "trim", "stems"],
    variants: ["secateurs", "snips", "loppers", "hedgeShears"],
    slots: { handle: "plastic.primary", blade: "metal.steel", metal: "metal.dark" },
    anchors: ["grip", "blade", "tip", "pivot"],
    tool: { shape: "compact", forward: [0, 0, 1], tip: "blade" },
    heroScale: 1.5,
    states: {
      open: {
        desc: "blade opening 0 (closed) .. 1 (wide open)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => setShearOpen(obj, Number(v))
      }
    },
    gallery: {
      open: { state: { open: 1 } },
      snips: { variant: "snips", state: { open: 0.6 } },
      loppers: { variant: "loppers", state: { open: 0.7 } },
      hedgeShears: { variant: "hedgeShears", state: { open: 1 } }
    },
    build(c) {
      const b = c.b;
      const v = c.variant in SHEARS ? c.variant : "secateurs";
      const cfg = SHEARS[v];
      const sleeve = c.m("handle", v === "snips" ? "plastic.accent" : v === "loppers" ? "rubber.grip" : v === "hedgeShears" ? "wood.mid" : "plastic.primary");
      const looks = { blade: c.m("blade"), sleeve, metal: c.m("metal", v === "loppers" ? "metal.brushed" : "metal.dark") };
      const py = cfg.handle + (cfg.loops ? 0.035 : cfg.hr * 1.3) + 2e-3;
      const lift = cfg.hr * (v === "hedgeShears" ? 1.72 : cfg.loops ? 1.2 : 1.5);
      const ys = py - cfg.handle * cfg.bare;
      const tilt = Math.atan((lift - cfg.t) / (py + cfg.L - ys));
      const r0 = b.at({ p: [0, lift, -(py + cfg.L) / 2], r: [PI / 2, 0, 0] }).at({ p: [0, ys, 0], r: [tilt, 0, 0] }).at({ p: [0, -ys, 0] });
      const piv = r0.at({ p: [0, py, 0] });
      const A = shearHalf(piv, cfg, 1, looks, "halfA");
      const Bh = shearHalf(piv, cfg, -1, looks, "halfB");
      tag(A, { open: cfg.open });
      if (v === "hedgeShears") {
        for (const [h, s] of [[A, 1], [Bh, -1]]) {
          const sx = -s;
          h.add(sweep([[sx * cfg.spread * 0.86, -cfg.handle * 0.72, s * cfg.hr * 0.35], [sx * cfg.spread, -cfg.handle - 4e-3, s * cfg.hr * 0.35]], cfg.hr * 1.3, { seg: 4, radial: 12, caps: "round" }), "rubber.grip");
          h.mark(s > 0 ? "gripL" : "gripR", [sx * cfg.spread * 0.95, -cfg.handle * 0.86, 0], GRIP);
          h.mark(s > 0 ? "grip2" : "grip", [sx * cfg.spread * 0.95, -cfg.handle * 0.86, 0], GRIP);
        }
        for (const s of [-1, 1]) piv.add(cyl(0.012, 0.012, 12), "rubber.black", { p: [s * 0.012, -0.05, 0] });
      }
      const pivR = cfg.W * 0.2;
      const T = 2 * cfg.t + 4e-3;
      piv.add(faceZ(cyl(pivR, T, 14)), "metal.brass", { p: [0, 0, -T / 2] });
      piv.add(faceZ(cyl(pivR * 1.6, 16e-4, 6)), looks.metal, { p: [0, 0, T / 2 - 12e-4] });
      if (v === "secateurs") {
        const sp = piv.part("spring", { p: [0, 0, 0] });
        const turns = 7;
        sp.add(faceX(sweep(Array.from({ length: turns * 8 + 1 }, (_, i) => {
          const a = i / 8 * TAU;
          return [Math.cos(a) * 35e-4, -0.5 + i / (turns * 8), Math.sin(a) * 35e-4];
        }), 7e-4, { seg: turns * 8, radial: 4, caps: false })), "metal.steel");
        sp.add(faceX(cyl(12e-4, 1, 5)), "metal.steel", { p: [-0.5, 0, 0] });
        const H = cfg.handle;
        tag(sp, { pA: [-cfg.spread * 0.13, -24e-4 - H * 0.066], pB: [cfg.spread * 0.13, -24e-4 - H * 0.066] });
        rb(piv, 7e-3, 0.018, 3e-3, "plastic.dark", [0, -6e-3, T / 2 + 2e-4], 1e-3);
        rb(piv, 0.01, 4e-3, 4e-3, "plastic.dark", [0, -0.016, T / 2 + 1e-3], 12e-4);
      }
      piv.mark("pivot", [0, 0, 0]);
      piv.mark("blade", [0, cfg.L * 0.3, 0], aim([0, 1, 0]));
      piv.mark("edge", [0, cfg.L * 0.45, 0], aim([0, 1, 0]));
      piv.mark("tip", [0, cfg.L, 0], aim([0, 1, 0]));
      if (v !== "hedgeShears") r0.mark("grip", [0, py - cfg.handle * 0.6, 0], GRIP);
    }
  },
  wheelbarrow: {
    desc: "Wheelbarrow 1.5 m (front +Z): painted steel tray with a rolled rim, pneumatic front wheel (part `wheel`), two wooden handles with rubber grips and steel legs, or a two-wheeled garden cart with a plastic bed and a loop handle. States: load (soil, sand, logs, leaves, bricks), fill 0..1 and tip 0..1 (tips forward over the wheel and dumps the load in front)",
    category: "tools",
    tags: ["wheelbarrow", "barrow", "garden cart", "cart", "garden", "construction", "farm", "soil", "sand", "bricks", "logs", "leaves", "beach"],
    variants: ["barrow", "gardenCart"],
    slots: { tray: "paint.secondary", handle: "wood.mid", frame: "metal.dark" },
    anchors: ["gripL", "gripR", "grip", "inside", "wheel"],
    tool: { shape: "stick", forward: [0, 0, 1], twoHanded: "grip2" },
    budget: "medium",
    states: {
      load: {
        desc: "what is in the tray",
        default: "soil",
        values: ["soil", "sand", "logs", "leaves", "bricks"],
        apply: (obj, v) => {
          memo(obj, "barrow", { fill: 0.6, load: "soil", tip: 0 }).load = String(v);
          barrowRefresh(obj);
        }
      },
      fill: {
        desc: "load amount 0 (empty) .. 1 (heaped)",
        default: 0.6,
        range: [0, 1],
        apply: (obj, v) => {
          memo(obj, "barrow", { fill: 0.6, load: "soil", tip: 0 }).fill = clamp(Number(v));
          barrowRefresh(obj);
        }
      },
      tip: {
        desc: "tip forward 0..1 over the wheel; past ~0.6 the load lands in a pile in front",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          memo(obj, "barrow", { fill: 0.6, load: "soil", tip: 0 }).tip = clamp(Number(v));
          barrowRefresh(obj);
        }
      }
    },
    gallery: {
      empty: { state: { fill: 0 } },
      bricks: { state: { load: "bricks", fill: 1 } },
      logs: { state: { load: "logs", fill: 0.8 } },
      leaves: { state: { load: "leaves", fill: 1 } },
      dumping: { state: { load: "sand", fill: 1, tip: 1 } },
      gardenCart: { variant: "gardenCart", state: { load: "leaves", fill: 0.9 } }
    },
    build(c) {
      const b = c.b;
      const cart = c.variant === "gardenCart";
      const frame = c.m("frame");
      const axle = cart ? [0, 0.2, -0.05] : [0, 0.2, 0.52];
      const bp = b.part("barrow", { p: axle });
      tag(bp, { tipMax: cart ? 0.45 : 0.95 });
      const f = bp.at({ p: [-axle[0], -axle[1], -axle[2]] });
      let tb;
      if (!cart) {
        tb = { bot: [0.2, 0.22, 0.42, -0.05], top: [0.33, 0.42, 0.68, 0.06], t: 4e-3, n: 4 };
        const tray = c.m("tray");
        f.add(loft(tubRings(tb.bot, tb.top, tb.t), { n: tb.n, nu: 48 }), tray);
        const rim = Array.from({ length: 48 }, (_, i) => {
          const [x, z] = sePt(i / 48, tb.top[0] + 4e-3, tb.top[1] + 4e-3, tb.n);
          return [x, tb.top[2] - 2e-3, z + (tb.top[3] ?? 0)];
        });
        f.add(sweep(rim, 9e-3, { closed: true, seg: 64, radial: 6 }), tray);
        const handle = c.m("handle");
        for (const s of [-1, 1]) {
          const a = [s * 0.27, 0.48, -0.8];
          const e = [s * 0.075, 0.275, 0.4];
          f.add(sweep([a, e], () => [0.02, 0.026], { seg: 2, radial: 8, caps: true, up: [0, 1, 0], curve: "linear" }), handle);
          f.add(sweep([[s * 0.27, 0.48, -0.81], [s * 0.255, 0.468, -0.66]], 0.024, { seg: 2, radial: 10, caps: "round" }), "rubber.grip");
          f.mark(s < 0 ? "gripL" : "gripR", [s * 0.265, 0.48, -0.74], gripRot([-s * 0.1, 0, 1], [0, 1, 0]));
          f.mark(s < 0 ? "grip2" : "grip", [s * 0.265, 0.48, -0.74], gripRot([-s * 0.1, 0, 1], [0, 1, 0]));
          f.add(rod([s * 0.075, 0.272, 0.36], [s * 0.052, 0.2, 0.52], 8e-3, 8e-3, 6), frame);
          f.add(rod([s * 0.075, 0.29, 0.36], [s * 0.15, 0.6, 0.382], 7e-3, 7e-3, 6), frame);
          rb(f, 0.045, 0.063, 0.06, "wood.dark", [s * 0.128, 0.3865, 0.08], 4e-3);
          f.add(rod([s * 0.19, 0.42, -0.3], [s * 0.2, 0.012, -0.38], 0.011, 0.011, 8), frame);
          rb(f, 0.04, 0.014, 0.08, "rubber.black", [s * 0.2, 7e-3, -0.385], 4e-3);
        }
        f.add(rod([-0.2, 0.12, -0.36], [0.2, 0.12, -0.36], 9e-3, 9e-3, 8), frame);
        f.add(faceX(cyl(0.012, 0.13, 10)), frame, { p: [-0.065, 0.2, 0.52] });
        pneuWheel(f, { r: 0.2, width: 0.085, tyre: "rubber.black", rim: "metal.steel", at: [0, 0.2, 0.52] });
      } else {
        tb = { bot: [0.24, 0.38, 0.3, 0], top: [0.28, 0.45, 0.62, 0], t: 6e-3, n: 8 };
        const bed = c.m("tray", "plastic.secondary");
        f.add(loft(tubRings(tb.bot, tb.top, tb.t, 8e-3), { n: tb.n, nu: 48 }), bed);
        const rim = Array.from({ length: 48 }, (_, i) => {
          const [x, z] = sePt(i / 48, tb.top[0] + 6e-3, tb.top[1] + 6e-3, tb.n);
          return [x, tb.top[2] - 4e-3, z];
        });
        f.add(sweep(rim, 0.011, { closed: true, seg: 64, radial: 6 }), bed);
        for (const s of [-1, 1]) {
          f.add(rod([s * 0.2, 0.29, -0.42], [s * 0.2, 0.29, 0.42], 0.011, 0.011, 8), frame);
          rb(f, 0.012, 0.11, 0.06, frame, [s * 0.235, 0.24, -0.05], 3e-3);
          f.add(rod([s * 0.2, 0.3, 0.36], [s * 0.2, 0.015, 0.4], 0.011, 0.011, 8), frame);
          rb(f, 0.04, 0.015, 0.06, "rubber.black", [s * 0.2, 75e-4, 0.4], 4e-3);
          f.add(rod([s * 0.2, 0.29, -0.42], [s * 0.2, 0.78, -0.78], 0.012, 0.012, 8), frame);
          pneuWheel(f, { r: 0.2, width: 0.07, tyre: "rubber.black", rim: "metal.steel", at: [s * 0.33, 0.2, -0.05], name: s < 0 ? "wheelL" : "wheel" });
          f.mark(s < 0 ? "gripL" : "gripR", [s * 0.13, 0.78, -0.78], gripRot([s, 0, 0], [0, 1, 0]));
          f.mark(s < 0 ? "grip2" : "grip", [s * 0.13, 0.78, -0.78], gripRot([s, 0, 0], [0, 1, 0]));
        }
        f.add(faceX(cyl(0.014, 0.66, 10)), frame, { p: [-0.33, 0.2, -0.05] });
        f.add(faceX(cyl(0.013, 0.4, 10)), frame, { p: [-0.2, 0.78, -0.78] });
        f.add(faceX(cyl(0.018, 0.3, 12)), "rubber.grip", { p: [-0.15, 0.78, -0.78] });
        f.add(rod([-0.2, 0.06, 0.39], [0.2, 0.06, 0.39], 9e-3, 9e-3, 6), frame);
      }
      const fy = tb.bot[2] + tb.t + 1e-3;
      const heap = f.mesh("load", heapGeo(tb, 0.6, 7, false), "soil");
      heap.userData.tub = tb;
      stackedLoad(f, tb, "logs", c.seed);
      stackedLoad(f, tb, "bricks", c.seed + 1);
      f.mark("inside", [0, fy, tubAt(tb, fy)[2]]);
      const sz = cart ? 0.85 : 0.9;
      const clumps = [blob([0.24, 0.1, 0.2], { seed: 5, amp: 0.18, detail: 2, smoothDeg: 70, squash: 0.1 })];
      if (!cart) clumps.push(sweep([[0, 0.06, -0.02], [0.01, 0.25, -0.025], [0, 0.42, -0.01], [-5e-3, 0.56, 0.01]], (t) => 0.042 * (1 - 0.35 * t) * (1 + 0.25 * Math.sin(t * 19)), { seg: 14, radial: 8, caps: "round" }));
      const spill = b.mesh("spill", tint(merge(clumps, false), (x, y, z) => 0.8 + 0.3 * noise3(x * 20, y * 20, z * 20, 3)), "soil", { p: [0, 4e-3, sz] });
      spill.castShadow = true;
      const sl = b.part("spillLogs", { p: [0, 0, sz] });
      for (let i = 0; i < 3; i++) sl.add(faceX(cyl(0.045, 0.42, 9)), "bark", { p: [-0.21, 0.045 + (i === 2 ? 0.078 : 0), (i === 2 ? 0 : i - 0.5) * 0.092], r: [0, (i - 1) * 0.3, 0] });
      const sb = b.part("spillBricks", { p: [0, 0, sz] });
      for (let i = 0; i < 5; i++) sb.add(cbox(0.205, 0.065, 0.098, 4e-3), "stone.brick", { p: [(i % 3 - 1) * 0.16, 0.0325 + (i > 2 ? 0.06 : 0), i * 37 % 5 * 0.03 - 0.06], r: [i > 2 ? 0.4 : 0, i * 0.7, 0] });
    }
  },
  sack: {
    desc: "Filled sack 50 x 80 cm with a printed label (`text` param): plastic compost bag or paper flour sack with a folded top, burlap coffee-bean, potato or heist swag bag tied with twine, woven animal-feed sack, or a sandbag lying flat. fill slumps it; open shows the contents at the mouth",
    category: "furniture",
    tags: ["sack", "bag", "burlap", "compost", "soil bag", "flour", "coffee beans", "feed", "sandbag", "potato sack", "swag bag", "loot", "heist", "bakery", "farm", "flood"],
    variants: ["soil", "flour", "coffee", "feed", "sandbag", "potato", "swag"],
    slots: { bag: "plastic.dark", tie: "straw" },
    anchors: ["grip", "mouth"],
    params: { text: "label text (default per variant)" },
    budget: "medium",
    states: {
      fill: {
        desc: "how full: 1 plump .. 0 slumped flat",
        default: 1,
        range: [0, 1],
        apply: (obj, v) => {
          const f = clamp(Number(v));
          const e = 1 - f;
          const bag = obj.getObjectByName("bag");
          if (!bag) return;
          if (bag.userData.lying) bag.scale.set(1 + 0.2 * e, 1, 0.45 + 0.55 * f);
          else bag.scale.set(1 + 0.16 * e, 0.45 + 0.55 * f, 1 + 0.3 * e);
        }
      },
      open: {
        desc: "untied / unfolded: open mouth showing the contents (pour point `mouth`)",
        default: false,
        apply: (obj, v) => {
          vis(obj, "bodyClosed", !v);
          vis(obj, "bodyOpen", !!v);
        }
      }
    },
    gallery: {
      open: { state: { open: true } },
      half: { state: { fill: 0.4 } },
      flour: { variant: "flour" },
      coffee: { variant: "coffee", state: { open: true } },
      feed: { variant: "feed" },
      sandbag: { variant: "sandbag" },
      potato: { variant: "potato", state: { open: true } },
      swag: { variant: "swag" }
    },
    build(c) {
      const b = c.b;
      const v = c.variant in SACKS ? c.variant : "soil";
      const S = SACKS[v];
      const lying = v === "sandbag";
      const bagLook = c.m("bag", S.bag);
      const weave = (g) => tint(g, (x, y, z) => S.burlap ? 0.84 + 0.2 * noise3(x * 90, y * 90, z * 90, 4) : 0.95 + 0.06 * noise3(x * 20, y * 20, z * 20, 4));
      const bag = lying ? b.part("bag", { p: [0, 0, 0.36], r: [-PI / 2, 0, 0] }) : b.part("bag");
      tag(bag, { lying });
      const f = lying ? bag.at({ p: [0, 0, 0.13], s: [0.75, 0.9, 0.85] }) : bag;
      const folds = (u, j) => j >= 6 ? 1 + 0.035 * Math.sin(u * TAU * 11 + j) : 1;
      const closed = f.part("bodyClosed");
      if (S.top === "folded") {
        const rings = [...SACK_BODY, [0.238, 0.1, 0.66], [0.242, 0.05, 0.72], [0.244, 0.012, 0.748], [0.2, 0, 0.752]];
        closed.add(weave(loft(rings, { n: 3, nu: 56, deg: 55 })), bagLook);
        closed.add(cbox(0.46, 0.05, 0.016, 4e-3), bagLook, { p: [0, 0.728, 0.011], r: [0.18, 0, 0] });
        rb(closed, 0.452, 0.01, 0.026, bagLook, [0, 0.747, 0], 3e-3);
        for (let i = 0; i < 22; i++) closed.add(cbox(4e-3, 3e-3, 0.027, 8e-4), S.bag === "plastic.dark" ? "plastic.grey" : "paper.kraft", { p: [-0.21 + i * 0.02, 0.752, 0] });
      } else {
        const rings = [...SACK_BODY, [0.2, 0.115, 0.64], [0.1, 0.068, 0.69], [0.045, 0.04, 0.712], [0.06, 0.055, 0.73], [0.1, 0.085, 0.758], [0.085, 0.07, 0.784], [0, 0, 0.79]];
        closed.add(weave(loft(rings, { n: 3, nu: 56, deg: 60, wob: (u, j) => j >= 10 ? 1 + 0.2 * Math.sin(u * TAU * 9 + j * 1.3) : folds(u, j) })), bagLook);
        const tie = c.m("tie");
        closed.add(torus(0.048, 7e-3, 6, 20).rotateX(PI / 2).scale(1, 1, 0.88), tie, { p: [0, 0.712, 0] });
        closed.add(sweep([[0.045, 0.712, 0.01], [0.07, 0.69, 0.03], [0.085, 0.64, 0.05], [0.08, 0.6, 0.07]], 45e-4, { seg: 10, radial: 5, caps: "round" }), tie);
        closed.add(sweep([[0.04, 0.712, 0.02], [0.05, 0.68, 0.06], [0.04, 0.64, 0.085]], 45e-4, { seg: 8, radial: 5, caps: "round" }), tie);
      }
      const open = f.part("bodyOpen");
      open.add(weave(loft([...SACK_BODY, [0.244, 0.144, 0.665], [0.252, 0.152, 0.7], [0.238, 0.138, 0.704], [0.226, 0.126, 0.62], [0, 0, 0.62]], { n: 3, nu: 56, deg: 55, wob: folds })), bagLook);
      const rnd = rng(c.seed);
      const fillLook = S.fill;
      open.add(tint(loft([[0, 0, 0.61], [0.228, 0.128, 0.61], [0.228, 0.128, 0.64], [0.16, 0.085, 0.668], [0.07, 0.035, 0.68], [0, 0, 0.682]], { n: 3, nu: 32, deg: 70 }), (x, y, z) => 0.85 + 0.25 * noise3(x * 70, y * 70, z * 70, 6)), fillLook);
      if (v === "potato") for (let i = 0; i < 5; i++) open.add(blob([0.045, 0.032, 0.035], { seed: i + 2, amp: 0.15, detail: 1, smoothDeg: 70 }), "food.bread", { p: [Math.cos(i * 1.3) * 0.1 * (i % 3) * 0.6, 0.68, Math.sin(i * 1.3) * 0.05], r: [0, i, 0.3] });
      if (v === "swag") {
        for (let i = 0; i < 9; i++) open.add(cyl(0.016, 4e-3, 12), "metal.gold", { p: [(rnd() - 0.5) * 0.24, 0.67 + rnd() * 0.012, (rnd() - 0.5) * 0.12], r: [rnd() * 0.5, 0, rnd() * 0.5] });
        open.add(rbox(0.16, 0.012, 0.07, 3e-3), "paper.money", { p: [0.04, 0.678, 0], r: [0.1, 0.4, -0.12] });
      }
      if (v === "coffee") {
        const surf = [[0.682, 0], [0.68, 0.307], [0.668, 0.7], [0.64, 1]];
        const fillY = (r) => interp(surf, r);
        for (let i = 0; i < 64; i++) {
          const a = rnd() * TAU;
          const r = Math.sqrt(rnd()) * 0.95;
          const x = Math.cos(a) * r * 0.222;
          const z = Math.sin(a) * r * 0.124;
          const y = fillY(r) + 26e-4;
          const bean = ellipsoid(95e-4, 52e-4, 7e-3, 6, 4);
          deform(bean, (q) => {
            if (q.y > 0) q.y -= 22e-4 * Math.exp(-((q.x / 15e-4) ** 2));
          });
          open.add(tint(bean, () => 0.75 + 0.4 * rnd()), "food.chocolate", { p: [x, y, z], r: [rnd() * 0.6, rnd() * 3, rnd() * 0.6] });
        }
      }
      const ly = 0.3;
      const lw = S.text.length <= 2 ? 0.16 : 0.26;
      const lab = labelPlate(f.at({ p: [0, ly, 0.1575] }), { w: lw, h: 0.16, text: c.param("text", S.text), bg: S.bg, fg: S.fg, plate: false, font: S.text === "$" ? "bold %spx Georgia, serif" : void 0 });
      bendLabel(lab, lw, 0.16, (x, y) => sackFrontZ(x, ly + y) + 9e-4 - 0.1582);
      f.mark("mouth", [0, 0.7, 0], aim([0, 1, 0]));
      f.mark("grip", [0.24, 0.72, 0], gripRot([0, 0, 1], [1, 0, 0]));
      f.mark("grip2", [-0.24, 0.72, 0], gripRot([0, 0, 1], [-1, 0, 0]));
      f.mark("top", [0, lying ? 0.16 : 0.75, 0]);
    }
  },
  petBowl: {
    desc: "Pet bowl: 15 cm stainless dog/cat bowl with a rubber base ring, glazed ceramic cat bowl, double steel bowls in a wooden stand, an automatic feeder (hopper with a window, display, bowl) or a small clip-on bird seed cup. fill 0..1 of kibble (or seed) or water; the kibble dents where it has been eaten",
    category: "creatures",
    tags: ["pet bowl", "dog bowl", "cat bowl", "food bowl", "water bowl", "feeder", "automatic feeder", "bird feeder", "kibble", "cat cafe", "pet shop", "vet", "puppy"],
    variants: ["steel", "ceramic", "double", "feeder", "birdCup"],
    slots: { bowl: "metal.steel", accent: "ceramic.glaze", stand: "wood.mid", body: "plastic.white" },
    anchors: ["inside", "surface", "rim"],
    heroScale: 1.6,
    budget: "medium",
    states: {
      fill: {
        desc: "food / water level 0 (empty) .. 1 (heaped)",
        default: 0.7,
        range: [0, 1],
        apply: (obj, v) => {
          memo(obj, "bowl", { fill: 0.7, food: "kibble" }).fill = clamp(Number(v));
          bowlRefresh(obj);
        }
      },
      food: {
        desc: "kibble (seed for the bird cup) or water",
        default: "kibble",
        values: ["kibble", "water"],
        apply: (obj, v) => {
          memo(obj, "bowl", { fill: 0.7, food: "kibble" }).food = String(v);
          bowlRefresh(obj);
        }
      }
    },
    gallery: {
      full: { state: { fill: 1 } },
      eaten: { state: { fill: 0.3 } },
      water: { state: { food: "water", fill: 0.8 } },
      ceramic: { variant: "ceramic", state: { fill: 0.75 } },
      double: { variant: "double" },
      feeder: { variant: "feeder", state: { fill: 0.9 } },
      birdCup: { variant: "birdCup", state: { fill: 0.8 } }
    },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const steel = c.m("bowl");
      const kib = v === "birdCup" ? "straw" : "food.bread";
      const markBowl = (f, d2, rimR, first) => {
        if (!first) return;
        f.mark("inside", [0, d2.floorY, 0]);
        f.mark("surface", [0, d2.floorY + (d2.rimY - d2.floorY) * 0.6, 0]);
        f.mark("rim", [0, d2.rimY, rimR], aim([0, 0, 1]));
      };
      const insetBowl = (f, first, k = 1) => {
        f.add(lathe([[0, 0], [0.05, 0], [0.055, 5e-3], [0.068, 0.045], [0.078, 0.05], [0.078, 0.053], [0.07, 0.053], [0.062, 0.048], [0.05, 0.01], [0, 8e-3]].map(([r, y]) => [r * k, y * k]), 32, 40), steel);
        const d2 = { inner: [[0.05 * k, 0.01 * k], [0.062 * k, 0.048 * k], [0.07 * k, 0.053 * k]], floorY: 9e-3 * k, rimY: 0.05 * k, seed: c.seed + (first ? 0 : 5) };
        bowlFood(f, d2, kib);
        markBowl(f, d2, 0.078 * k, first);
      };
      if (v === "double") {
        const stand = c.m("stand");
        const plate = new Shape();
        const W = 0.36;
        const D = 0.2;
        const r = 0.03;
        plate.moveTo(-W / 2 + r, -D / 2);
        plate.lineTo(W / 2 - r, -D / 2);
        plate.quadraticCurveTo(W / 2, -D / 2, W / 2, -D / 2 + r);
        plate.lineTo(W / 2, D / 2 - r);
        plate.quadraticCurveTo(W / 2, D / 2, W / 2 - r, D / 2);
        plate.lineTo(-W / 2 + r, D / 2);
        plate.quadraticCurveTo(-W / 2, D / 2, -W / 2, D / 2 - r);
        plate.lineTo(-W / 2, -D / 2 + r);
        plate.quadraticCurveTo(-W / 2, -D / 2, -W / 2 + r, -D / 2);
        for (const s of [-1, 1]) {
          const hole = new Path();
          hole.absarc(s * 0.088, 0, 0.07, 0, TAU, true);
          plate.holes.push(hole);
        }
        const top = 0.112;
        b.add(extrude(plate, 0.018, { bevel: 3e-3, bevelSegs: 1, curveSegs: 10 }).rotateX(-PI / 2), stand, { p: [0, top - 0.012, 0] });
        for (const s of [-1, 1]) rb(b, 0.022, top - 0.02, D - 0.03, stand, [s * (W / 2 - 0.025), (top - 0.02) / 2, 0], 4e-3);
        rb(b, W - 0.06, 0.03, 0.016, stand, [0, 0.03, -D / 2 + 0.03], 4e-3);
        for (const s of [-1, 1]) insetBowl(b.at({ p: [s * 0.088, top - 0.05, 0] }), s < 0);
        b.mark("slot0", [-0.088, top, 0]);
        b.mark("slot1", [0.088, top, 0]);
        b.mark("grip", [W / 2, 0.08, 0], gripRot([0, 0, 1], [1, 0, 0]));
        return;
      }
      if (v === "feeder") {
        const body = c.m("body");
        rb(b, 0.22, 0.03, 0.26, body, [0, 0.015, 0.01], 0.01);
        rb(b, 0.17, 0.24, 0.11, body, [0, 0.15, -0.06], 0.012);
        rb(b, 0.172, 0.024, 0.112, "plastic.grey", [0, 0.279, -0.06], 8e-3);
        rb(b, 0.114, 0.114, 2e-3, "plastic.dark", [0, 0.15, -45e-4], 2e-3);
        const heap = surface(14, 3, (u, w) => {
          const x = (u - 0.5) * 0.104;
          const top = 0.062 + 8e-3 * Math.cos(u * PI * 2.2) + 4e-3 * noise3(u * 9, 0, 0, 3);
          return [x, 0.097 + w * top, -32e-4];
        }, { flip: true });
        b.add(tint(heap, (x, y) => 0.75 + 0.35 * noise3(x * 300, y * 300, 1, 4)), kib);
        for (let i = 0; i < 26; i++) {
          const x = -0.048 + i % 9 * 0.012 + Math.floor(i / 9) % 2 * 6e-3;
          const y = 0.103 + Math.floor(i / 9) * 0.017 + 4e-3 * Math.sin(i * 2.3);
          b.add(ellipsoid(55e-4, 42e-4, 18e-4, 7, 4), kib, { p: [x, y, -3e-3], r: [0, 0, i * 0.9] });
        }
        rb(b, 0.11, 0.11, 2e-3, "glass.tinted", [0, 0.15, -12e-4], 8e-4);
        rb(b, 0.05, 0.03, 0.05, "plastic.grey", [0, 0.078, 0], 6e-3, [0.5, 0, 0]);
        screenFace(b.at({ p: [0, 0.235, -45e-4] }), { w: 0.05, h: 0.022, bezel: 4e-3, depth: 4e-3 });
        for (const s of [-1, 1]) b.add(faceZ(cyl(55e-4, 18e-4, 12)), "paint.accent", { p: [s * 0.045, 0.235, -56e-4] });
        insetBowl(b.at({ p: [0, 0.03, 0.07] }), true, 0.85);
        b.mark("grip", [0, 0.295, -0.06], GRIP);
        return;
      }
      if (v === "birdCup") {
        const cup = c.m("body", "plastic.secondary");
        b.add(lathe([[0, 0], [0.026, 0], [0.031, 0.04], [0.028, 0.041], [0.023, 3e-3], [0, 3e-3]], 24, 40), cup);
        rb(b, 0.016, 0.026, 4e-3, cup, [0, 0.026, -0.0315], 15e-4, [-0.12, 0, 0]);
        b.add(sweep([[0, 0.034, -0.0335], [0, 0.058, -0.036], [0, 0.072, -0.039], [0, 0.079, -0.047], [0, 0.074, -0.055], [0, 0.064, -0.056]], 16e-4, { seg: 14, radial: 6, caps: "round" }), "metal.chrome");
        const d2 = { inner: [[0.023, 3e-3], [0.028, 0.041]], floorY: 3e-3, rimY: 0.04, seed: c.seed };
        bowlFood(b, d2, kib, true);
        markBowl(b, d2, 0.031, true);
        b.mark("grip", [0, 0.078, -0.044], GRIP);
        return;
      }
      if (v === "ceramic") {
        const glaze = c.m("bowl", "ceramic.white");
        b.add(lathe([[0, 0], [0.062, 0], [0.066, 4e-3], [0.068, 0.012], [0.076, 0.042], [0.076, 0.046], [0.07, 0.047], [0.064, 0.04], [0.056, 0.014], [0, 0.012]], 36, 40), glaze);
        const r1 = 0.068 + 8e-3 * 0.01 / 0.03;
        const r2 = 0.068 + 8e-3 * 0.022 / 0.03;
        b.add(lathe([[r1 - 1e-3, 0.022], [r1 + 7e-4, 0.022], [r2 + 7e-4, 0.034], [r2 - 1e-3, 0.034], [r1 - 1e-3, 0.022]], 36, 40), c.m("accent"));
        const d2 = { inner: [[0.056, 0.014], [0.064, 0.04], [0.07, 0.046]], floorY: 0.013, rimY: 0.045, seed: c.seed };
        bowlFood(b, d2, kib);
        markBowl(b, d2, 0.076, true);
        b.mark("grip", [0.076, 0.03, 0], gripRot([0, 0, 1], [1, 0, 0]));
        return;
      }
      b.add(lathe([[0, 0], [0.088, 0], [0.091, 4e-3], [0.08, 0.044], [0.078, 0.05], [0.074, 0.0505], [0.071, 0.047], [0.06, 0.012], [0, 0.01]], 40, 40), steel);
      b.add(torus(0.0875, 32e-4, 6, 40).rotateX(PI / 2), "rubber.black", { p: [0, 32e-4, 0] });
      const d = { inner: [[0.06, 0.012], [0.071, 0.047]], floorY: 0.011, rimY: 0.047, seed: c.seed };
      bowlFood(b, d, kib);
      markBowl(b, d, 0.078, true);
      b.mark("grip", [0.08, 0.04, 0], gripRot([0, 0, 1], [1, 0, 0]));
    }
  },
  petToy: {
    desc: "Pet toys: 70 cm feather wand lying on the floor (foam grip, rod, string and a feather lure that swishes sideways), felt toy mouse, yarn ball, squeaky rubber bone, rope tug toy with knots, rubber chew toy, an automatic laser toy projecting a red dot (sways), or a 70 cm carpeted sisal cat scratching post with a dangling pom-pom. squeak squashes the soft toys",
    category: "creatures",
    tags: ["pet toy", "cat toy", "dog toy", "feather wand", "teaser", "toy mouse", "yarn", "squeaky", "bone", "rope toy", "tug", "chew toy", "laser pointer", "scratching post", "cat cafe", "puppy training", "pet shop"],
    variants: ["featherWand", "mouse", "yarnBall", "squeakyBone", "ropeTug", "chewToy", "laser", "scratchPost"],
    slots: { toy: "fabric.primary", rod: "plastic.secondary", carpet: "fabric.secondary" },
    anchors: ["grip", "bite"],
    tool: { shape: "stick", forward: [0, 0, 1], tip: "lure" },
    heroScale: 1.6,
    budget: "medium",
    states: {
      squeak: {
        desc: "squeeze 0..1 (soft toys squash; listen for the squeak)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const s = clamp(Number(v));
          const p = obj.getObjectByName("squish");
          if (p) p.scale.set(1 + 0.14 * s, 1 - 0.35 * s, 1 + 0.14 * s);
          obj.userData.squeak = s > 0.5;
        }
      },
      sway: {
        desc: "lure swing 0..1 (feather lure, pom-pom, laser dot sweep)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const s = clamp(Number(v));
          const l = obj.getObjectByName("lure");
          if (l?.userData.flat) l.rotation.y = 0.55 * s;
          else if (l) {
            l.rotation.z = 0.5 * s;
            l.rotation.x = -0.2 * s;
          }
          const h = obj.getObjectByName("head");
          if (h) h.rotation.y = 1.3 * s;
        }
      }
    },
    gallery: {
      swaying: { state: { sway: 1 } },
      mouse: { variant: "mouse" },
      yarnBall: { variant: "yarnBall" },
      squeakyBone: { variant: "squeakyBone", state: { squeak: 0.3 } },
      ropeTug: { variant: "ropeTug" },
      chewToy: { variant: "chewToy" },
      laser: { variant: "laser", state: { sway: 0.5 } },
      scratchPost: { variant: "scratchPost" }
    },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const toy = c.m("toy");
      const rnd = rng(c.seed);
      const fluffy = (g, k = 0.2) => tint(g, (x, y, z) => 1 - k / 2 + k * noise3(x * 120, y * 120, z * 120, 3));
      if (v === "featherWand") {
        const gr = 0.012;
        const Bt = [0, gr, -0.34];
        const T = [4e-3, 35e-4, 0.33];
        const d = [T[0] - Bt[0], T[1] - Bt[1], T[2] - Bt[2]];
        const L = Math.hypot(...d);
        const n = [d[0] / L, d[1] / L, d[2] / L];
        const at = (s) => [Bt[0] + n[0] * s, Bt[1] + n[1] * s - (s < 0.17 ? 0 : 0), Bt[2] + n[2] * s];
        b.add(sweep([at(0), at(0.16)], (t) => gr * (1 - 0.15 * t), { seg: 4, radial: 12, caps: ["round", true] }), toy);
        b.add(rod(at(0.15), T, 45e-4, 3e-3, 8), c.m("rod"));
        b.add(sphere(45e-4, 8, 6), c.m("rod"), { p: T });
        b.mark("grip", at(0.07), gripRot(n, [0, 1, 0]));
        const lure = b.part("lure", { p: T });
        tag(lure, { flat: true });
        const S = [[0, 0, 0], [6e-3, -21e-4, 0.03], [0.03, -22e-4, 0.09], [0.07, -22e-4, 0.14], [0.06, -22e-4, 0.2], [0.03, -22e-4, 0.24]];
        lure.add(sweep(S, 12e-4, { seg: 22, radial: 5, caps: true }), "fabric.light");
        const fy = -T[1];
        const E = [0.03, fy, 0.245];
        lure.add(sphere(6e-3, 10, 8), "plastic.accent", { p: [E[0], fy + 6e-3, E[2]] });
        const fe = ["fabric.primary", "fabric.accent", "fabric.secondary", "foliage.flower", "fabric.primary"];
        for (let i = 0; i < 5; i++) {
          const th = -0.75 + i / 4 * 1.5 + 0.1 * Math.sin(i * 3);
          const dir = [Math.sin(th), 0, Math.cos(th)];
          const fl = 0.1 - 0.012 * Math.abs(i - 2);
          const lift = 18e-4 + 12e-4 * (i * 2 % 5);
          const f = ellipsoid(0.012, 16e-4, fl / 2, 10, 4);
          deform(f, (q) => {
            q.y += 8e-3 * (q.z / (fl / 2)) ** 2;
          });
          lure.add(f, fe[i], { p: [E[0] + dir[0] * fl * 0.55, fy + lift, E[2] + dir[2] * fl * 0.55], r: [0, th, 0] });
          lure.add(rod([E[0], fy + lift + 8e-4, E[2]], [E[0] + dir[0] * fl, fy + lift + 8e-4 + 6e-3, E[2] + dir[2] * fl], 9e-4, 6e-4, 5), "paper.white");
        }
        lure.mark("tip", [E[0], fy + 6e-3, E[2]]);
        lure.mark("bite", [E[0], fy + 6e-3, E[2]]);
        return;
      }
      if (v === "scratchPost") {
        const carpet = c.m("carpet");
        b.add(fluffy(rboxN(0.4, 0.045, 0.4, 0.02, 4, 1, 4), 0.18), carpet, { p: [0, 0.0225, 0] });
        b.add(lathe([[0, 0.044], [0.066, 0.044], [0.068, 0.05], [0.064, 0.054], [0, 0.054]], 20, 50), "wood.mid");
        const pts = [[0, 0.05], [0.054, 0.05]];
        for (let y = 0.056; y < 0.648; y += 8e-3) pts.push([Math.round((y - 0.056) / 8e-3) % 2 ? 0.0525 : 0.0555, y]);
        pts.push([0.055, 0.652], [0, 0.652]);
        b.add(tint(lathe(pts, 18, 60), (x, y, z) => 0.94 + 0.08 * noise3(x * 300, y * 40, z * 300, 2) - 0.05 * (Math.round(y / 4e-3) % 2)), "straw");
        b.add(fluffy(lathe([[0, 0.648], [0.15, 0.648], [0.162, 0.654], [0.166, 0.668], [0.16, 0.682], [0.145, 0.686], [0, 0.686]], 32, 50), 0.18), carpet);
        const lure = b.part("lure", { p: [0.11, 0.65, 0.07] });
        lure.add(sweep([[0, 0, 0], [3e-3, -0.11, 2e-3], [0, -0.215, 0]], 16e-4, { seg: 8, radial: 5, caps: true }), "fabric.light");
        lure.add(fluffy(blob(0.026, { seed: 6, amp: 0.3, freq: 3, detail: 2, smoothDeg: 40 }), 0.3), toy, { p: [0, -0.238, 0] });
        lure.mark("tip", [0, -0.238, 0]);
        lure.mark("bite", [0, -0.238, 0]);
        b.mark("grip", [0, 0.45, 0.056], GRIP);
        b.mark("top", [0, 0.686, 0]);
        return;
      }
      if (v === "laser") {
        const shell = c.m("rod", "plastic.white");
        b.add(lathe([[0, 3e-3], [0.052, 3e-3], [0.056, 8e-3], [0.057, 0.02], [0.052, 0.04], [0.04, 0.054], [0.03, 0.058], [0, 0.058]], 40, 40), shell);
        for (let i = 0; i < 3; i++) b.add(cyl(8e-3, 4e-3, 10), "rubber.black", { p: [Math.cos(i / 3 * TAU) * 0.04, 0, Math.sin(i / 3 * TAU) * 0.04] });
        b.add(torus(0.0565, 26e-4, 6, 40).rotateX(PI / 2), "plastic.grey", { p: [0, 0.012, 0] });
        for (let i = 0; i < 10; i++) {
          const a = PI * 0.75 + i / 9 * PI * 1.5;
          b.add(cbox(28e-4, 0.012, 4e-3, 1e-3), "plastic.dark", { p: [Math.cos(a) * 0.0545, 0.026, Math.sin(a) * 0.0545], r: [0, -a, -0.15] });
        }
        b.add(faceZ(cyl(8e-3, 4e-3, 14)), "plastic.grey", { p: [0, 0.03, 0.051] });
        b.add(faceZ(cyl(5e-3, 2e-3, 12)), "paint.accent", { p: [0, 0.03, 0.054] });
        b.add(sphere(25e-4, 8, 6), "glow.ok", { p: [0.016, 0.03, 0.052] });
        const head = b.part("head", { p: [0, 0.058, 0] });
        head.add(lathe([[0, 0], [0.026, 0], [0.027, 4e-3], [0.022, 8e-3], [0, 8e-3]], 28, 40), "plastic.grey");
        head.add(sphere(0.018, 16, 12).scale(1, 0.85, 1), shell, { p: [0, 0.016, 0] });
        const tilt = Math.atan2(0.058 + 0.016, 0.34);
        const lens = head.at({ p: [0, 0.016, 8e-3], r: [tilt, 0, 0] });
        lens.add(faceZ(cyl(8e-3, 0.016, 16)), "plastic.dark");
        lens.add(faceZ(cyl(55e-4, 15e-4, 14)), "metal.chrome", { p: [0, 0, 0.016] });
        lens.add(faceZ(cyl(35e-4, 12e-4, 12)), "glow.bad", { p: [0, 0, 0.0172] });
        const dot = [0, -0.058, 0.34];
        head.add(rod([0, 0.016 - Math.sin(tilt) * 0.02, 8e-3 + Math.cos(tilt) * 0.02], dot, 5e-4, 9e-4, 5), "glow.bad");
        head.add(cyl(6e-3, 8e-4, 18), "glow.bad", { p: [dot[0], dot[1] + 4e-4, dot[2]] });
        head.add(lathe([[62e-4, 4e-4], [0.016, 3e-4], [0.016, 7e-4], [62e-4, 9e-4]], 24, 40), "glow.warm", { p: dot });
        head.mark("lure", dot);
        head.mark("bite", dot);
        b.mark("grip", [0, 0.04, 0], GRIP);
        return;
      }
      const sq = b.part("squish");
      if (v === "mouse") {
        const fur = c.m("toy", "hair.grey");
        const body = lathe(smoothPath([[0, 0], [0.011, 5e-3], [0.019, 0.022], [0.021, 0.042], [0.016, 0.062], [7e-3, 0.077], [0, 0.082]], 3), 26, 80);
        body.rotateX(PI / 2).scale(1, 0.78, 1).translate(0, 0.0164, -0.04);
        sq.add(fluffy(body, 0.25), fur);
        for (const s of [-1, 1]) {
          const ear = sq.at({ p: [s * 0.01, 0.031, 0.015], r: [-0.25, s * 0.35, s * 0.2] });
          ear.add(ellipsoid(92e-4, 98e-4, 28e-4, 14, 8), fur);
          ear.add(ellipsoid(68e-4, 74e-4, 12e-4, 12, 6), "foliage.flower", { p: [0, 4e-4, 19e-4] });
          sq.add(sphere(19e-4, 10, 8), "ink", { p: [s * 68e-4, 0.024, 0.026] });
          for (const k of [-1, 1]) sq.add(rod([s * 3e-3, 0.0175, 0.04], [s * 0.022, 0.019 + k * 4e-3, 0.036], 3e-4, 2e-4, 3), "fabric.light");
        }
        sq.add(sphere(32e-4, 10, 8), "foliage.flower", { p: [0, 0.017, 0.0425] });
        sq.add(sweep([[0, 8e-3, -0.038], [5e-3, 4e-3, -0.06], [0.02, 2e-3, -0.085], [0.04, 2e-3, -0.09], [0.05, 2e-3, -0.075]], (t) => 19e-4 - 8e-4 * t, { seg: 16, radial: 6, caps: "round" }), "foliage.flower");
        b.mark("grip", [0, 0.02, 0], GRIP);
        b.mark("bite", [0, 0.02, 0.01]);
      } else if (v === "yarnBall") {
        const R = 0.035;
        sq.add(fluffy(sphere(R, 24, 16)), toy, { p: [0, R, 0] });
        for (let i = 0; i < 9; i++) sq.add(torus(R - 2e-4, 17e-4, 5, 36), toy, { p: [0, R, 0], r: [rnd() * PI, rnd() * PI, 0] });
        sq.add(sweep([[0.02, R - 0.026, 0.016], [0.045, 4e-3, 0.03], [0.08, 18e-4, 0.04], [0.12, 18e-4, 0.02]], 17e-4, { seg: 14, radial: 4, caps: "round" }), toy);
        b.mark("grip", [0, R, 0], GRIP);
        b.mark("bite", [0, R * 2, 0]);
      } else if (v === "squeakyBone") {
        const rub = c.m("toy", "rubber.accent");
        sq.add(sweep([[-0.058, 0.018, 0], [0.058, 0.018, 0]], (t) => 0.0125 * (1 - 0.14 * Math.sin(PI * t)), { seg: 10, radial: 18, caps: true }), rub);
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) sq.add(sphere(0.0172, 20, 14), rub, { p: [sx * 0.064, 0.018, sz * 0.0108] });
          sq.add(ellipsoid(0.014, 0.0158, 0.018, 18, 12), rub, { p: [sx * 0.058, 0.018, 0] });
        }
        b.mark("grip", [0.06, 0.018, 0], gripRot([0, 0, 1], [0, 1, 0]));
        b.mark("bite", [0, 0.03, 0]);
      } else if (v === "ropeTug") {
        const knot = c.m("toy");
        rope(b, { pts: [[-0.15, 0.012, 0], [-0.06, 0.012, 0.03], [0.06, 0.012, -0.02], [0.15, 0.012, 0]], r: 0.011, twist: 30, look: "fabric.light", seg: 22 });
        for (const s of [-1, 1]) {
          const kn = blob(0.022, { seed: 3, amp: 0.15, detail: 1, smoothDeg: 70 });
          kn.computeBoundingBox();
          sq.add(kn, knot, { p: [s * 0.165, -kn.boundingBox.min.y, 0], r: [0, s > 0 ? 0 : PI, 0] });
          for (let i = 0; i < 9; i++) {
            const a = i / 9 * TAU + 0.3;
            const len = 0.045 + 0.014 * (i * 5 % 3) / 2;
            const z0 = Math.sin(a) * 8e-3;
            const y0 = 0.02 + Math.cos(a) * 8e-3;
            sq.add(sweep([[s * 0.178, y0, z0], [s * (0.178 + len * 0.35), Math.max(6e-3, y0 * 0.55), z0 * 1.6 + Math.sin(a) * 6e-3], [s * (0.178 + len * 0.7), 32e-4, z0 * 2.4 + Math.sin(a * 1.7) * 0.01], [s * (0.178 + len), 26e-4, z0 * 3 + Math.sin(a * 1.7) * 0.016]], (t) => 28e-4 - 12e-4 * t, { seg: 8, radial: 5, caps: "round" }), "fabric.light");
          }
        }
        b.mark("grip", [0.165, 0.022, 0], gripRot([1, 0, 0], [0, 1, 0]));
        b.mark("bite", [0, 0.012, 0]);
      } else {
        const rub = c.m("toy", "rubber.accent");
        const prof = smoothPath([[9e-3, 4e-3], [0.026, 1e-3], [0.034, 0.016], [0.031, 0.034], [0.022, 0.048], [0.026, 0.062], [0.021, 0.078], [0.013, 0.086]], 4);
        sq.add(lathe([[0, 4e-3], ...prof, [85e-4, 0.088], [68e-4, 0.084], [62e-4, 0.07], [58e-4, 0.05], [45e-4, 0.03], [0, 0.028]], 40, 75), rub);
        b.mark("grip", [0, 0.06, 0], GRIP);
        b.mark("bite", [0, 0.04, 0.03]);
      }
    }
  },
  petCarrier: {
    desc: "Pet carrier 48 x 32 x 30 cm (door at +Z): plastic shell with a chrome wire grid door (hinged on the left), top handle, side vents and a seam flange; soft fabric bag with mesh panels, a drop-down mesh door and a shoulder strap; small wire cage on a deep plastic tray for a rabbit or hamster; or a 55 cm round bird cage with a perch, a swing and a little door. `open` swings the door",
    category: "creatures",
    tags: ["pet carrier", "cat carrier", "dog crate", "travel crate", "carrier bag", "cage", "rabbit cage", "hamster cage", "bird cage", "vet", "pet shop", "adoption", "travel"],
    variants: ["crate", "softBag", "wireCage", "birdCage"],
    slots: { shell: "plastic.secondary", door: "metal.chrome", trim: "plastic.grey" },
    anchors: ["grip", "door", "inside"],
    budget: "medium",
    states: {
      open: {
        desc: "door 0 (closed) .. 1 (open)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const d = obj.getObjectByName("door");
          if (!d) return;
          const t = clamp(Number(v));
          if (d.userData.hinge === "side") d.rotation.y = -1.75 * t;
          else d.rotation.x = 1.45 * t;
        }
      },
      swing: {
        desc: "bird cage swing 0..1",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const s = obj.getObjectByName("swing");
          if (s) s.rotation.x = 0.5 * clamp(Number(v));
        }
      }
    },
    gallery: {
      open: { state: { open: 1 } },
      softBag: { variant: "softBag", state: { open: 1 } },
      wireCage: { variant: "wireCage" },
      birdCage: { variant: "birdCage", state: { swing: 0.6 } }
    },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const door = c.m("door");
      if (v === "crate" || v === "softBag") {
        const soft = v === "softBag";
        const shell = c.m("shell", soft ? "fabric.dark" : "plastic.secondary");
        const trim = c.m("trim", soft ? "fabric.secondary" : "plastic.grey");
        const f = b.at({ p: [0, 0.15, 0], r: [PI / 2, 0, 0] });
        const rings = soft ? [[0, 0, -0.24], [0.14, 0.13, -0.24], [0.16, 0.15, -0.2], [0.166, 0.155, 0], [0.16, 0.15, 0.22], [0.155, 0.145, 0.24], [0.135, 0.125, 0.24], [0.14, 0.13, -0.215], [0, 0, -0.215]] : [[0, 0, -0.24], [0.13, 0.12, -0.24], [0.155, 0.145, -0.215], [0.16, 0.15, -0.17], [0.16, 0.15, 0.225], [0.155, 0.145, 0.24], [0.14, 0.13, 0.24], [0.145, 0.135, -0.205], [0, 0, -0.205]];
        f.add(loft(rings, { n: soft ? 5 : 4, nu: 48, wob: soft ? (u, j) => j >= 2 && j <= 4 ? 1 + 0.012 * Math.sin(u * TAU * 6 + j) : 1 : void 0 }), shell);
        if (!soft) {
          for (const s of [-1, 1]) {
            rb(b, 0.014, 0.012, 0.47, trim, [s * 0.161, 0.15, 0], 3e-3);
            for (const z of [-0.15, 0, 0.15]) b.add(cyl(7e-3, 0.022, 10), trim, { p: [s * 0.164, 0.139, z] });
          }
          rb(b, 0.33, 0.012, 0.014, trim, [0, 0.15, -0.239], 3e-3);
          for (const s of [-1, 1])
            for (const [y, x] of [[0.2, 0.1592], [0.232, 0.1562]])
              for (let i = 0; i < 4; i++) rb(b, 6e-3, 0.012, 0.07, "plastic.dark", [s * (x - 1e-3), y, -0.15 + i * 0.09], 2e-3);
          b.add(sweep([[0, 0.296, -0.09], [0, 0.338, -0.07], [0, 0.35, 0], [0, 0.338, 0.07], [0, 0.296, 0.09]], () => [0.013, 9e-3], { seg: 18, radial: 10, caps: true, up: [1, 0, 0] }), "plastic.dark");
          b.mark("grip", [0, 0.345, 0], gripRot([0, 0, 1], [1, 0, 0]));
          const dr = wireDoor(b, { w: 0.272, h: 0.244, at: [-0.136, 0.15, 0.243], hinge: "side", look: door, bars: 8, cross: 2, frame: 2.6, latch: "plastic.dark" });
          dr.add(cyl(4e-3, 0.25, 8), door, { p: [0, -0.125, 0] });
        } else {
          const ring = Array.from({ length: 40 }, (_, i) => {
            const [x, z] = sePt(i / 40, 0.152, 0.142, 5);
            return [x, 0.15 - z, 0.241];
          });
          b.add(sweep(ring, 6e-3, { closed: true, seg: 48, radial: 6 }), trim);
          for (const s of [-1, 1]) {
            rb(b, 4e-3, 0.13, 0.26, "plastic.dark", [s * 0.164, 0.16, -0.01], 2e-3);
            for (let k = 1; k < 13; k++) wire(b, [s * 0.1668, 0.097, -0.14 + k * 0.02], [s * 0.1668, 0.223, -0.14 + k * 0.02], "fabric.light", 8e-4);
            for (let k = 1; k < 6; k++) wire(b, [s * 0.1672, 0.095 + k * 0.0217, -0.138], [s * 0.1672, 0.095 + k * 0.0217, 0.118], "fabric.light", 8e-4);
            b.add(sweep([[s * 0.166, 0.095, -0.14], [s * 0.166, 0.095, 0.12], [s * 0.166, 0.225, 0.12], [s * 0.166, 0.225, -0.14]], 4e-3, { closed: true, curve: "linear", seg: 24, radial: 5 }), trim);
          }
          for (const s of [-1, 1]) {
            rb(b, 0.03, 6e-3, 0.05, trim, [s * 0.12, 0.299, 0], 2e-3, [0, 0, -s * 0.2]);
            b.add(torus(0.011, 22e-4, 5, 14), "metal.steel", { p: [s * 0.118, 0.311, 0], r: [0, 0, -s * 0.15] });
          }
          b.add(sweep([[-0.118, 0.318, 0], [-0.116, 0.38, 0], [-0.075, 0.47, 0], [0, 0.505, 0], [0.075, 0.47, 0], [0.116, 0.38, 0], [0.118, 0.318, 0]], () => [4e-3, 0.018], { seg: 30, radial: 6, caps: true, up: [0, 0, 1] }), trim);
          b.mark("grip", [0, 0.503, 0], gripRot([1, 0, 0], [0, 1, 0]));
          const dr = wireDoor(b, { w: 0.25, h: 0.235, at: [0, 0.032, 0.245], hinge: "bottom", look: "ink", bars: 9, cross: 7, r: 15e-4 });
          dr.add(sweep([[-0.125, 0, 0], [0.125, 0, 0], [0.125, 0.235, 0], [-0.125, 0.235, 0]], 6e-3, { closed: true, curve: "linear", seg: 24, radial: 6 }), trim);
        }
        const pad = rboxN(0.26, 0.016, 0.4, 6e-3, 8, 1, 10);
        deform(pad, (q) => {
          if (q.y > 0) q.y += 6e-3 * Math.cos(q.x / 0.13 * PI / 2) * Math.cos(q.z / 0.2 * PI / 2) * (1 - 0.5 * Math.exp(-((Math.abs(q.z) - 0.066) ** 2) / 2e-4));
        });
        b.add(tint(pad, (x, y, z) => 0.9 + 0.12 * noise3(x * 60, y * 60, z * 60, 8)), "fabric.light", { p: [0, 0.02, -0.01] });
        b.mark("inside", [0, 0.026, -0.02]);
        return;
      }
      if (v === "wireCage") {
        const tray = c.m("shell");
        b.add(loft(tubRings([0.22, 0.135, 0], [0.24, 0.155, 0.12], 4e-3), { n: 6, nu: 48 }), tray);
        b.add(tint(rbox(0.42, 0.025, 0.24, 8e-3), (x, y, z) => 0.8 + 0.35 * noise3(x * 60, y * 60, z * 60, 4)), "straw", { p: [0, 0.016, 0] });
        const X = 0.205;
        const Z = 0.128;
        const y0 = 0.115;
        const y1 = 0.31;
        const loop = (y) => b.add(sweep([[-X, y, -Z], [X, y, -Z], [X, y, Z], [-X, y, Z]], 22e-4, { closed: true, curve: "linear", seg: 24, radial: 5 }), door);
        loop(y0);
        loop(y1);
        loop(0.215);
        const dw = 0.16;
        for (let x = -X; x <= X + 1e-6; x += X / 9) {
          for (const z of [-Z, Z]) {
            const gap = z > 0 && Math.abs(x) < dw / 2 + 4e-3;
            if (gap) wire(b, [x, 0.27, z], [x, y1, z], door);
            else wire(b, [x, y0, z], [x, y1, z], door);
          }
        }
        for (let z = -Z + Z / 6; z < Z - 1e-6; z += Z / 6) for (const x of [-X, X]) wire(b, [x, y0, z], [x, y1, z], door);
        for (let x = -X + X / 6; x < X - 1e-6; x += X / 6) wire(b, [x, y1, -Z], [x, y1, Z], door);
        wire(b, [-dw / 2 - 6e-3, 0.27, Z], [dw / 2 + 6e-3, 0.27, Z], door, 22e-4);
        b.add(sweep([[-0.06, y1, 0], [-0.05, y1 + 0.05, 0], [0, y1 + 0.065, 0], [0.05, y1 + 0.05, 0], [0.06, y1, 0]], 28e-4, { seg: 14, radial: 6, caps: "round" }), door);
        b.mark("grip", [0, y1 + 0.062, 0], gripRot([1, 0, 0], [0, 1, 0]));
        wireDoor(b, { w: dw, h: 0.125, at: [0, 0.14, Z + 4e-3], hinge: "bottom", look: door, bars: 5 });
        b.mark("inside", [0, 0.03, 0]);
        return;
      }
      const base = c.m("shell", "paint.white");
      const metal = c.m("door", "metal.brass");
      b.add(lathe([[0, 0], [0.15, 0], [0.172, 0.018], [0.176, 0.06], [0.166, 0.066], [0.16, 0.034], [0, 0.034]], 40, 40), base);
      const R = 0.162;
      const prof = [[R, 0.06], [R, 0.4], [0.15, 0.445], [0.12, 0.48], [0.07, 0.505], [0, 0.515]];
      const nM = 24;
      for (let i = 0; i < nM; i++) {
        const a = i / nM * TAU;
        const doorGap = Math.abs(Math.atan2(Math.sin(a - PI / 2), Math.cos(a - PI / 2))) < 0.36;
        const pts = prof.filter(([, y]) => !doorGap || y >= 0.215).map(([r, y]) => [Math.cos(a) * r, y, Math.sin(a) * r]);
        if (doorGap) pts.unshift([Math.cos(a) * R, 0.215, Math.sin(a) * R]);
        b.add(sweep(pts, 21e-4, { seg: 14, radial: 5, caps: true }), metal);
      }
      for (const y of [0.064, 0.215, 0.4]) b.add(torus(R, 28e-4, 5, 48).rotateX(PI / 2), metal, { p: [0, y, 0] });
      b.add(sphere(0.012, 12, 8), metal, { p: [0, 0.518, 0] });
      b.add(torus(0.024, 35e-4, 6, 20), metal, { p: [0, 0.551, 0] });
      b.add(faceX(cyl(6e-3, 2 * R - 4e-3, 10)), "wood.light", { p: [-R + 2e-3, 0.17, 0] });
      wire(b, [0, 0.515, 0], [0, 0.44, 0], metal);
      const sw = b.part("swing", { p: [0, 0.44, 0] });
      sw.add(sweep([[-0.045, -0.15, 0], [-0.045, -0.06, 0], [0, 0, 0], [0.045, -0.06, 0], [0.045, -0.15, 0]], 21e-4, { seg: 16, radial: 5, caps: true }), metal);
      sw.add(faceX(cyl(5e-3, 0.1, 10)), "wood.light", { p: [-0.05, -0.15, 0] });
      wireDoor(b, { w: 0.1, h: 0.145, at: [0, 0.07, R + 3e-3], hinge: "bottom", look: metal, bars: 3, r: 21e-4, frame: 1.25 });
      b.mark("grip", [0, 0.55, 0], GRIP);
      b.mark("perch", [0, 0.176, 0]);
      b.mark("inside", [0, 0.034, 0]);
    }
  },
  honeyExtractor: {
    desc: "Beekeeping honey harvest gear: 4-frame hand-crank honey extractor (60 cm stainless drum on three legs, half acrylic lid, crank and gearbox spinning an inner frame basket, red honey gate with a pouring stream and a honey pool inside), a 25 cm serrated electric uncapping knife, or a loose wooden honey frame whose wax cappings come off with `capped`",
    category: "tools",
    tags: ["honey", "honey extractor", "beekeeping", "beekeeper", "apiary", "uncapping knife", "honey frame", "comb", "harvest", "crank", "farm"],
    variants: ["extractor", "knife", "frame"],
    slots: { drum: "metal.brushed", gate: "plastic.primary", wood: "wood.light", handle: "plastic.dark" },
    anchors: ["grip"],
    budget: "medium",
    states: {
      spin: {
        desc: "crank / basket rotation phase 0..1 (animate it to spin the frames)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const t = Number(v);
          const cr = obj.getObjectByName("crank");
          if (cr) cr.rotation.x = -t * TAU;
          const bk = obj.getObjectByName("basket");
          if (bk) bk.rotation.y = t * TAU * 3;
        }
      },
      fill: {
        desc: "honey collected in the drum 0..1",
        default: 0.4,
        range: [0, 1],
        apply: (obj, v) => setLiquidLevel(obj, clamp(Number(v)), "liquid")
      },
      pour: {
        desc: "honey gate open: lever up and honey streams from `spout`",
        default: false,
        apply: (obj, v) => {
          const g = obj.getObjectByName("gate");
          if (g) g.rotation.x = v ? -0.9 : 0;
          stash(obj.getObjectByName("stream"), !!v);
        }
      },
      capped: {
        desc: "loose frame: share of the comb still under wax cappings 0..1",
        default: 1,
        range: [0, 1],
        apply: (obj, v) => {
          for (let i = 0; i < 8; i++) vis(obj, `cap${i}`, (i + 0.5) / 8 < Number(v));
        }
      }
    },
    gallery: {
      pouring: { state: { pour: true, fill: 0.7, spin: 0.1 } },
      knife: { variant: "knife" },
      frame: { variant: "frame" },
      uncapped: { variant: "frame", state: { capped: 0.4 } }
    },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const wood = c.m("wood");
      if (v === "knife") {
        const hd = c.m("handle");
        const hr = 0.0135;
        const tilt = Math.atan2(hr - 12e-4, 0.27);
        const k = b.at({ p: [0, hr, -0.14], r: [PI / 2 + tilt, 0, 0] });
        k.add(sweep([[0, 0.012, 0], [0, 0.07, 0], [0, 0.128, 0]], (t) => [hr * (1 + 0.1 * Math.sin(PI * t)), 0.0105 * (1 + 0.1 * Math.sin(PI * t))], { seg: 12, radial: 14, caps: ["round", true] }), hd);
        for (let i = 0; i < 5; i++) k.add(cbox(3e-3, 0.012, 4e-3, 1e-3), "rubber.black", { p: [0, 0.05 + i * 0.012, 0.0108] });
        k.add(cyl(0.0125, 0.012, 16, 0.0105), "metal.steel", { p: [0, 0.126, 0] });
        k.add(extrude(polyShape([[-95e-4, 0], [95e-4, 0], [0.016, 0.022], [-0.016, 0.022]]), 4e-3, { bevel: 6e-4, bevelSegs: 1 }), "metal.steel", { p: [0, 0.136, 0] });
        const L = 0.135;
        const body = [[-0.018, 0], [0.012, 0], [0.012, L - 0.02], [6e-3, L - 6e-3], [-4e-3, L], [-0.012, L - 8e-3], [-0.018, L - 0.024]];
        k.add(extrude(polyShape(body), 24e-4, { bevel: 4e-4, bevelSegs: 1 }), c.m("drum", "metal.steel"), { p: [0, 0.156, 0] });
        const ed = [[0.012, 0]];
        for (let i = 0; i <= 14; i++) ed.push([0.018 + (i % 2 ? -18e-4 : 0), 4e-3 + i * ((L - 0.03) / 14)]);
        ed.push([6e-3, L - 6e-3], [0.012, L - 0.02]);
        k.add(extrude(polyShape(ed), 12e-4, { bevel: 3e-4, bevelSegs: 1 }), "metal.chrome", { p: [0, 0.156, 0] });
        k.mark("grip", [0, 0.075, 0], GRIP);
        k.mark("edge", [0.018, 0.22, 0], aim([1, 0, 0]));
        k.mark("tip", [-4e-3, 0.156 + L, 0], aim([0, 1, 0]));
        k.add(cyl(6e-3, 0.02, 10, 45e-4), "rubber.black", { p: [0, -8e-3, 0] });
        b.add(sweep([[0, 0.0115, -0.148], [2e-3, 4e-3, -0.175], [0.02, 3e-3, -0.24], [0.06, 3e-3, -0.27], [0.1, 3e-3, -0.26]], 3e-3, { seg: 16, radial: 6, caps: "round" }), "rubber.black");
        return;
      }
      if (v === "frame") {
        const W = 0.48;
        const Hf = 0.23;
        rb(b, W + 0.05, 0.02, 0.026, wood, [0, Hf - 0.01, 0], 3e-3);
        for (const s of [-1, 1]) rb(b, 0.012, Hf - 0.02, 0.024, wood, [s * (W / 2 - 6e-3), (Hf - 0.02) / 2, 0], 2e-3);
        rb(b, W, 0.012, 0.02, wood, [0, 6e-3, 0], 2e-3);
        const cw = W - 0.024;
        const ch = Hf - 0.032;
        const cy = 0.012 + ch / 2;
        b.add(rbox(cw, ch, 0.016, 2e-3), "food.vanilla", { p: [0, cy, 0] });
        for (const sd of [1, -1]) b.add(combCells(cw - 4e-3, ch - 4e-3, 0.015, sd, 5), "liquid.juice", { p: [0, cy, sd * 82e-4] });
        for (let i = 0; i < 8; i++) {
          const cap = b.part(`cap${i}`);
          const g = rboxN(cw / 8 + (i % 2 ? 3e-3 : -4e-4), ch - 4e-3 - i % 2 * 6e-4, 0.0198 + i % 2 * 12e-4, 2e-3, 2, 5, 1);
          cap.add(tint(g, (x, y, z) => 0.82 + 0.25 * noise3(x * 140, y * 140, z * 140 + i, 3)), "food.vanilla", { p: [-cw / 2 + (i + 0.5) * (cw / 8), cy, 0] });
        }
        b.mark("grip", [W / 2 + 0.018, Hf - 0.01, 0], gripRot([0, 0, 1], [0, 1, 0]));
        b.mark("top", [0, Hf, 0]);
        return;
      }
      const drum = c.m("drum");
      const y0 = 0.32;
      const R = 0.23;
      const Hd = 0.55;
      for (const a of [-PI / 2, PI / 6, 5 * PI / 6]) {
        rb(b, 0.03, 0.06, 0.012, "metal.steel", [Math.cos(a) * (R + 4e-3), y0 + 0.13, Math.sin(a) * (R + 4e-3)], 3e-3, [0, PI / 2 - a, 0]);
        b.add(rod([Math.cos(a) * (R + 0.012), y0 + 0.14, Math.sin(a) * (R + 0.012)], [Math.cos(a) * 0.3, 6e-3, Math.sin(a) * 0.3], 0.012, 0.012, 8), "metal.steel");
        b.add(cyl(0.022, 0.012, 12, 0.018), "rubber.black", { p: [Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3] });
      }
      const f0 = b.at({ p: [0, y0, 0] });
      const info = vessel(f0, { profile: [[0.8, 0], [0.93, 0.03], [1, 0.09], [1, 1]], h: Hd, r: R, wall: 4e-3, floor: 0.02, look: drum, lip: "roll", anchors: false, seg: 32 });
      liquid(f0, info, { level: 0.4, look: "liquid.juice", margin: 0.72 });
      const rimY = y0 + info.rimY;
      const bk = b.part("basket", { p: [0, y0 + info.floorY, 0] });
      bk.add(cyl(8e-3, rimY + 0.04 - (y0 + info.floorY), 10), "metal.steel");
      for (const y of [0.09, 0.34]) {
        bk.add(torus(0.195, 4e-3, 5, 36).rotateX(PI / 2), "metal.steel", { p: [0, y, 0] });
        for (let k = 0; k < 4; k++) {
          const a = k / 4 * TAU + PI / 4;
          bk.add(rod([0, y, 0], [Math.cos(a) * 0.195, y, Math.sin(a) * 0.195], 3e-3, 3e-3, 5), "metal.steel");
        }
      }
      for (let k = 0; k < 4; k++) {
        const a = k / 4 * TAU;
        const fr = bk.at({ r: [0, -a, 0] });
        const cx = 0.11;
        fr.add(cbox(0.17, 0.012, 0.02, 2e-3), wood, { p: [cx, 0.335, 0] });
        fr.add(cbox(0.17, 0.012, 0.02, 2e-3), wood, { p: [cx, 0.1, 0] });
        for (const s of [-1, 1]) fr.add(cbox(0.012, 0.235, 0.02, 2e-3), wood, { p: [cx + s * 0.079, 0.2175, 0] });
        fr.add(tint(rbox(0.148, 0.224, 0.016, 2e-3), (x, y) => 0.75 + 0.25 * (0.5 + 0.5 * Math.cos(x * 520) * Math.cos(y * 600))), "liquid.juice", { p: [cx, 0.2175, 0] });
        bk.mark(`slot${k}`, [Math.cos(a) * cx, 0.2175, Math.sin(a) * cx]);
      }
      rb(b, 2 * R + 6e-3, 0.026, 0.05, "metal.steel", [0, rimY + 0.017, 0], 4e-3);
      for (const sx of [-1, 1]) rb(b, 0.012, 0.05, 0.054, "metal.steel", [sx * (R + 6e-3), rimY + 6e-3, 0], 3e-3);
      const halfLid = (look, a0) => {
        b.add(lathe([[0, 0.01], [R * 0.6, 7e-3], [R - 6e-3, 0], [R + 6e-3, -2e-3], [R + 6e-3, 2e-3], [R - 4e-3, 4e-3], [R * 0.6, 0.011], [0, 0.014]], 14, 40, a0, PI), look, { p: [0, rimY + 2e-3, 0] });
        b.add(sphere(0.012, 12, 8).scale(1, 0.6, 1), "plastic.dark", { p: [Math.sin(a0 + PI / 2) * R * 0.55, rimY + 0.017, Math.cos(a0 + PI / 2) * R * 0.55] });
      };
      halfLid(drum, PI / 2 + 0.03);
      halfLid("glass.tinted", -PI / 2 + 0.03);
      rb(b, 0.08, 0.05, 0.07, "metal.dark", [0, rimY + 0.055, 0], 0.01);
      b.add(sphere(0.03, 12, 6).scale(1, 0.55, 1), "metal.dark", { p: [0, rimY + 0.08, 0] });
      b.add(faceX(cyl(9e-3, 0.035, 12)), "metal.steel", { p: [0.035, rimY + 0.065, 0] });
      const cr = b.part("crank", { p: [0.066, rimY + 0.065, 0] });
      cr.add(faceX(cyl(0.014, 0.012, 14)), "metal.dark", { p: [-6e-3, 0, 0] });
      cr.add(sweep([[0, 0, 0], [4e-3, 0.05, 0], [6e-3, 0.1, 0], [6e-3, 0.125, 0]], () => [6e-3, 0.012], { seg: 8, radial: 8, caps: "round", up: [1, 0, 0] }), "metal.dark");
      cr.add(faceX(cyl(4e-3, 0.08, 8)), "metal.steel", { p: [6e-3, 0.125, 0] });
      cr.add(faceX(lathe([[0, 0], [0.011, 2e-3], [0.016, 0.02], [0.015, 0.045], [0.017, 0.062], [0.012, 0.072], [0, 0.074]], 12, 50)), wood, { p: [0.01, 0.125, 0] });
      cr.mark("grip", [0.047, 0.125, 0], gripRot([1, 0, 0], [0, 0, 1]));
      const gy = y0 + 0.1;
      const gate = c.m("gate");
      rb(b, 0.05, 0.05, 0.05, gate, [0, gy, R + 0.02], 8e-3);
      b.add(cyl(0.012, 0.035, 12), gate, { p: [0, gy - 0.055, R + 0.03] });
      const lever = b.part("gate", { p: [0, gy + 0.028, R + 0.03] });
      lever.add(cyl(8e-3, 0.02, 10), gate, { p: [0, -4e-3, 0] });
      rb(lever, 0.014, 0.012, 0.08, gate, [0, 0.012, 0.035], 4e-3);
      b.mark("spout", [0, gy - 0.056, R + 0.03], aim([0, -1, 0]));
      const jarH = 0.13;
      const jarR = 0.045;
      const honeyY = 0.085;
      const st2 = stream(b, { from: [0, gy - 0.056, R + 0.03], dir: [0, -0.02, 0], drop: gy - 0.058 - honeyY, r: 75e-4, look: "liquid.juice", name: "stream" });
      const jz = R + 0.03;
      st2.add(lathe([[0, 0], [jarR - 4e-3, 0], [jarR, 6e-3], [jarR, jarH - 0.022], [jarR - 0.012, jarH - 0.01], [jarR - 0.012, jarH], [jarR - 0.015, jarH], [jarR - 0.015, jarH - 0.01], [jarR - 3e-3, jarH - 0.022], [jarR - 3e-3, 8e-3], [0, 5e-3]], 18, 40), "glass.clear", { p: [0, 0, jz] });
      st2.add(lathe([[0, 6e-3], [jarR - 35e-4, 8e-3], [jarR - 35e-4, honeyY], [jarR * 0.5, honeyY + 2e-3], [0.012, honeyY + 6e-3], [0, honeyY + 8e-3]], 18, 40), "liquid.juice", { p: [0, 0, jz] });
      st2.add(torus(8e-3, 4e-3, 5, 12).rotateX(PI / 2), "liquid.juice", { p: [0, honeyY + 6e-3, jz] });
      b.mark("rim", [0, rimY, R], aim([0, 0, 1]));
    }
  },
  metalDetector: {
    desc: "Metal detector 1.2 m set down at rest (coil flat on the ground, shaft end resting behind): round open search coil on a hinge, telescoping shaft with a cam-lock, control box with a display (signal bars), speaker grille and a lamp, rubber grip and an arm cuff with a strap; or a handheld orange pinpointer probe. States on and signal 0..1 (bars, lamp colour, glowing detection rings and a coin under the coil on a strong signal, userData.beep)",
    category: "tools",
    tags: ["metal detector", "detector", "treasure hunt", "treasure", "beach combing", "archaeology", "pinpointer", "scanner", "search"],
    variants: ["detector", "pinpointer"],
    slots: { body: "plastic.accent", shaft: "metal.dark", coil: "plastic.dark" },
    anchors: ["grip", "coil"],
    tool: { shape: "stick", forward: [0, -1, 0], tip: "coil" },
    heroScale: 1.2,
    budget: "medium",
    states: {
      on: {
        desc: "powered (display lit)",
        default: true,
        apply: (obj, v) => {
          memo(obj, "detector", { on: true, signal: 0 }).on = !!v;
          detectorRefresh(obj);
        }
      },
      signal: {
        desc: "target signal 0..1 (bars, lamp; beep cue above 0.5)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          memo(obj, "detector", { on: true, signal: 0 }).signal = clamp(Number(v));
          detectorRefresh(obj);
        }
      }
    },
    gallery: {
      signal: { state: { signal: 0.9 } },
      off: { state: { on: false } },
      pinpointer: { variant: "pinpointer", state: { signal: 0.8 } }
    },
    build(c) {
      const b = c.b;
      const body = c.m("body");
      if (c.variant === "pinpointer") {
        const pb = c.b.at({ p: [-0.11, 0.0215, 0], r: basis([0, 0, 1], [1, 0, 0], [0, 1, 0]) });
        const b2 = pb;
        b2.add(lathe([[0, 0], [6e-3, 0], [0.01, 0.01], [0.015, 0.05], [0.0172, 0.064], [0, 0.064]], 20, 40), "plastic.dark");
        b2.add(lathe([[0, 0.062], [0.018, 0.062], [0.02, 0.08], [0.02, 0.2], [0.0175, 0.216], [0, 0.222]], 20, 40), body);
        b2.add(lathe([[0.0192, 0.1], [0.0215, 0.103], [0.0215, 0.167], [0.0192, 0.17], [0.0192, 0.1]], 20, 40), "rubber.grip");
        b2.add(faceZ(cyl(55e-4, 4e-3, 12)), "plastic.dark", { p: [0, 0.184, 0.018] });
        lamp(b2.at({ p: [0, 0.204, 0.0175] }), { r: 35e-4, look: "plastic.grey", name: "lamp" });
        b2.add(cyl(4e-3, 6e-3, 10), "plastic.dark", { p: [0, 0.22, 0] });
        b2.add(torus(8e-3, 22e-4, 6, 16), "plastic.dark", { p: [0, 0.232, 0], r: [0, PI / 2, 0] });
        b2.mark("grip", [0, 0.14, 0], GRIP);
        b2.mark("coil", [0, 0, 0], aim([0, -1, 0]));
        b2.mark("tip", [0, 0, 0], aim([0, -1, 0]));
        return;
      }
      const coilLook = c.m("coil");
      const shaft = c.m("shaft");
      const C = [0, 0.016, 0.33];
      const coil = b.part("coilHead", { p: C });
      coil.add(torus(0.115, 0.013, 8, 44).rotateX(PI / 2).scale(1, 1, 1.18), coilLook);
      coil.add(torus(0.05, 8e-3, 6, 28).rotateX(PI / 2).scale(1, 1, 1.18), coilLook);
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * TAU;
        coil.add(rod([Math.cos(a) * 0.05, 0, Math.sin(a) * 0.059], [Math.cos(a) * 0.115, 0, Math.sin(a) * 0.136], 55e-4, 55e-4, 6), coilLook);
      }
      coil.add(torus(0.115, 4e-3, 4, 44).rotateX(PI / 2).scale(1, 1, 1.18), body, { p: [0, 0.011, 0] });
      rb(coil, 0.04, 0.02, 0.06, coilLook, [0, 6e-3, 0], 6e-3);
      for (const s of [-1, 1]) rb(coil, 6e-3, 0.05, 0.03, coilLook, [s * 0.014, 0.04, 0], 2e-3);
      const H = [0, 0.075, 0.33];
      b.add(faceX(cyl(7e-3, 0.05, 10)), coilLook, { p: [-0.025, H[1], H[2]] });
      b.add(faceX(cyl(0.012, 0.012, 6)), body, { p: [0.025, H[1], H[2]] });
      const ping = b.part("ping", { p: [C[0], 0, C[2]] });
      for (let i = 0; i < 3; i++) ping.add(torus(0.14 + i * 0.03, 24e-4 - i * 4e-4, 4, 44).rotateX(PI / 2).scale(1, 1, 1.18), i ? "glow.warm" : "glow.ok", { p: [0, 0.03 + i * 0.018, 0] });
      ping.add(cyl(0.012, 3e-3, 16), "metal.gold", { p: [0.02, 0, 0.03] });
      b.mark("coil", [C[0], 2e-3, C[2]], aim([0, -1, 0]));
      b.mark("tip", [C[0], 2e-3, C[2]], aim([0, -1, 0]));
      const sl = (H[1] - 0.0125) / 1.13;
      const d = [0, -sl, -Math.sqrt(1 - sl * sl)];
      const P = (s) => [H[0] + d[0] * s, H[1] + d[1] * s, H[2] + d[2] * s];
      const up = [0, Math.sqrt(1 - sl * sl), -sl];
      b.add(rod(P(0), P(0.48), 9e-3, 9e-3, 10), "plastic.grey");
      b.add(sweep([P(0.43), P(0.5)], 0.0145, { seg: 2, radial: 12, caps: true }), body);
      b.add(rod(P(0.46), P(1.13), 0.0125, 0.0125, 12), shaft);
      const box = b.at({ p: P(0.76), r: aim(d, up) });
      rb(box, 0.085, 0.055, 0.16, coilLook, [0, 0.038, 0], 0.012);
      rb(box, 0.087, 0.012, 0.162, body, [0, 0.016, 0], 4e-3);
      const scr = box.at({ p: [0, 0.0655, 0.01], r: [-PI / 2, 0, 0] });
      screenFace(scr, { w: 0.058, h: 0.034, bezel: 4e-3, depth: 3e-3 });
      scr.mesh("bars", barsGeo(1), "glow.ok");
      lamp(box.at({ p: [0.026, 0.066, -0.05], r: [-PI / 2, 0, 0] }), { r: 45e-4, look: "plastic.grey", rim: "plastic.dark", name: "lamp" });
      for (const [x, z] of [[-0.022, -0.05], [-0.01, -0.05]]) box.add(cyl(4e-3, 3e-3, 10), "paint.accent", { p: [x, 0.065, z] });
      for (let i = 0; i < 6; i++) box.add(faceX(cyl(28e-4, 2e-3, 8)), "ink", { p: [0.0436, 0.03 + i % 2 * 0.012, -0.04 + Math.floor(i / 2) * 0.012] });
      b.add(sweep([P(0.9), P(1.02)], (t) => 0.017 * (1 + 0.08 * Math.sin(PI * t)), { seg: 6, radial: 12, caps: "round" }), "rubber.grip");
      b.mark("grip", P(0.96), gripRot(d, up));
      const cuff = b.at({ p: P(1.12), r: aim(d, up) });
      rb(cuff, 0.016, 0.03, 0.04, coilLook, [0, 0.015, 0], 4e-3);
      rb(cuff, 0.07, 8e-3, 0.12, coilLook, [0, 0.032, 0], 3e-3);
      for (const s of [-1, 1]) rb(cuff, 8e-3, 0.05, 0.11, coilLook, [s * 0.036, 0.055, 0], 3e-3, [0, 0, -s * 0.25]);
      cuff.add(sweep([[-0.04, 0.072, 0], [-0.033, 0.1, 0], [0, 0.114, 0], [0.033, 0.1, 0], [0.04, 0.072, 0]], () => [0.012, 25e-4], { seg: 14, radial: 6, caps: true, up: [0, 0, 1] }), "fabric.dark");
      b.mark("cuff", cuff.point([0, 0.06, 0]), aim(d, up));
    }
  },
  giftWrap: {
    desc: "Gift wrapping supplies: 75 cm wrapping paper roll with diagonal stripes and an unrolled sheet (`unroll`), wrapped gift box in three sizes with a lid, ribbon bands, a bow and a name tag (`text` param), a ribbon spool with a loose tail, a crinkled florist kraft / tissue wrap sheet with a curled corner, or a stack of deli wax paper sheets",
    category: "shop",
    tags: ["gift wrap", "wrapping paper", "present", "gift", "gift box", "ribbon", "bow", "birthday", "florist", "kraft paper", "tissue paper", "wax paper", "deli", "cheese", "gift shop"],
    variants: ["roll", "gift", "giftSmall", "giftLarge", "ribbonSpool", "kraftSheet", "waxPaper"],
    slots: { paper: "paint.primary", pattern: "paint.accent", ribbon: "paint.secondary" },
    anchors: ["grip"],
    params: { text: 'gift tag text (default "For you!")' },
    states: {
      unroll: {
        desc: "roll: unrolled sheet length 0..1 (0.6 m)",
        default: 0.4,
        range: [0, 1],
        apply: (obj, v) => {
          const s = obj.getObjectByName("sheetPart");
          if (!s) return;
          const t = clamp(Number(v));
          s.visible = t > 0.01;
          s.scale.z = Math.max(1e-3, t);
        }
      }
    },
    gallery: {
      rolled: { state: { unroll: 0 } },
      gift: { variant: "gift" },
      giftSmall: { variant: "giftSmall", slots: { paper: "paint.secondary", ribbon: "paint.accent" } },
      giftLarge: { variant: "giftLarge", slots: { paper: "paper.kraft", ribbon: "paint.primary" } },
      ribbonSpool: { variant: "ribbonSpool" },
      kraftSheet: { variant: "kraftSheet" },
      waxPaper: { variant: "waxPaper" }
    },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const paper = c.m("paper");
      const pattern = c.m("pattern");
      const ribbon = c.m("ribbon");
      if (v === "roll") {
        const L = 0.75;
        const R = 0.032;
        const f = b.at({ p: [0, R, 0] });
        f.add(faceX(lathe([[0.0118, -L / 2], [R, -L / 2], [R, L / 2], [0.0118, L / 2], [0.0118, -L / 2]], 40, 40)), paper);
        const pitch = 0.06;
        const bands = [];
        for (let x = -L / 2 + 4e-3; x < L / 2 - 4e-3; x += pitch) bands.push([x + pitch * 0.2, Math.min(L / 2 - 4e-3, x + pitch * 0.2 + pitch * 0.32)]);
        for (const [x0, x1] of bands) {
          f.add(faceX(lathe([[R - 3e-4, x0], [R + 6e-4, x0], [R + 6e-4, x1], [R - 3e-4, x1], [R - 3e-4, x0]], 32, 40)), pattern);
        }
        f.add(faceX(lathe([[R - 2e-4, -L / 2 + 2e-3], [R + 11e-4, -L / 2 + 2e-3], [R + 11e-4, L / 2 - 2e-3], [R - 2e-4, L / 2 - 2e-3], [R - 2e-4, -L / 2 + 2e-3]], 10, 40, 0.3, 0.32)), paper);
        f.add(faceX(lathe([[R + 4e-4, -0.012], [R + 17e-4, -0.012], [R + 17e-4, 0.012], [R + 4e-4, 0.012], [R + 4e-4, -0.012]], 6, 40, 0.46, 0.5)), "glass.clear", { p: [0.15, 0, 0] });
        f.add(faceX(lathe([[95e-4, -L / 2 - 6e-3], [0.0122, -L / 2 - 6e-3], [0.0122, L / 2 + 6e-3], [95e-4, L / 2 + 6e-3], [95e-4, -L / 2 - 6e-3]], 24, 40)), "cardboard");
        for (const e of [-1, 1]) f.add(faceX(cyl(96e-4, 2e-3, 16)), "plastic.dark", { p: [e * (L / 2 + 2e-3) - 1e-3, 0, 0] });
        const sh = b.part("sheetPart");
        sh.add(rbox(L - 0.01, 2e-3, 0.6, 8e-4), paper, { p: [0, 1e-3, 0.3] });
        for (const [x0, x1] of bands) {
          sh.add(cbox(x1 - x0, 6e-4, 0.596, 2e-4), pattern, { p: [(x0 + x1) / 2, 23e-4, 0.3] });
        }
        sh.mark("sheet", [0, 13e-4, 0.6], aim([0, 0, 1]));
        b.mark("grip", [0, 2 * R, 0], gripRot([1, 0, 0], [0, 1, 0]));
        return;
      }
      if (v === "gift" || v === "giftSmall" || v === "giftLarge") {
        const [W, H, D] = v === "giftSmall" ? [0.1, 0.1, 0.1] : v === "giftLarge" ? [0.38, 0.26, 0.3] : [0.24, 0.14, 0.18];
        const k = Math.min(W, D) / 0.18;
        const lidH = Math.min(0.05, H * 0.22);
        rb(b, W, H - lidH * 0.6, D, paper, [0, (H - lidH * 0.6) / 2, 0], 3e-3);
        rb(b, W + 8e-3, lidH, D + 8e-3, paper, [0, H - lidH / 2, 0], 3e-3);
        const rw = 0.024 * k;
        const rnd2 = rng(c.seed);
        for (let i = 0; i < 10; i++) {
          const x = (rnd2() - 0.5) * (W - 0.03);
          const z = (rnd2() - 0.5) * (D - 0.03);
          if (Math.abs(x) > rw && Math.abs(z) > rw) b.add(cyl(8e-3 * k, 1e-3, 12), pattern, { p: [x, H - 4e-4, z] });
        }
        for (let i = 0; i < 6; i++) {
          const x = (rnd2() - 0.5) * (W - 0.03);
          const y = 0.015 + rnd2() * (H - lidH - 0.03);
          if (Math.abs(x) > rw) b.add(faceZ(cyl(8e-3 * k, 1e-3, 12)), pattern, { p: [x, y, D / 2 - 4e-4] });
        }
        rb(b, rw, 2e-3, D + 0.012, ribbon, [0, H + 5e-4, 0], 8e-4);
        rb(b, W + 0.012, 2e-3, rw, ribbon, [0, H + 7e-4, 0], 8e-4);
        for (const s of [-1, 1]) {
          rb(b, rw, lidH + 2e-3, 2e-3, ribbon, [0, H - lidH / 2, s * (D / 2 + 5e-3)], 8e-4);
          rb(b, rw, H - lidH, 2e-3, ribbon, [0, (H - lidH) / 2, s * (D / 2 + 11e-4)], 8e-4);
          rb(b, 2e-3, lidH + 2e-3, rw, ribbon, [s * (W / 2 + 5e-3), H - lidH / 2, 0], 8e-4);
          rb(b, 2e-3, H - lidH, rw, ribbon, [s * (W / 2 + 11e-4), (H - lidH) / 2, 0], 8e-4);
        }
        const bw = b.at({ p: [0, H + 2e-3, 0], s: k });
        for (const s of [-1, 1]) {
          bw.add(torus(0.024, 55e-4, 6, 22).scale(1, 0.75, 1.6), ribbon, { p: [s * 0.022, 0.016, 0], r: [0, s * 0.5, -s * 0.5] });
          const a = s * 0.7 + 0.35;
          const dx = Math.sin(a);
          const dz = Math.cos(a);
          const tail = [0, 0.25, 0.5, 0.75, 1].map((t) => [dx * 0.065 * t + s * 4e-3, 6e-3 + 7e-3 * Math.sin(PI * t) + 12e-4, dz * 0.065 * t + 4e-3]);
          bw.add(sweep(tail, (t) => [11e-4, rw / k / 2 * (1 - 0.15 * t)], { seg: 14, radial: 6, caps: true, up: [0, 1, 0] }), ribbon);
        }
        bw.add(sphere(0.011, 12, 8).scale(1.15, 0.85, 1), ribbon, { p: [0, 0.01, 0] });
        bw.mark("bow", [0, 0.03, 0]);
        const ts = Math.max(0.75, Math.min(1.6, k));
        const tg = b.at({ p: [W * 0.06 + 0.03 * ts, H + 0.012 * ts, D * 0.14 + 0.028 * ts], r: [-PI / 2 + 0.55, 0, 0.35], s: ts });
        tg.add(rbox(0.06, 0.035, 15e-4, 5e-4), "paper.white");
        tg.add(torus(3e-3, 7e-4, 4, 10), "metal.gold", { p: [-0.024, 0, 8e-4] });
        b.add(sweep([[0, H + 6e-3 * k, 4e-3], [W * 0.03 + 0.012 * ts, H + 0.012 * ts, D * 0.06 + 0.012 * ts], [W * 0.06 + 0.03 * ts - 0.022 * ts, H + 0.012 * ts, D * 0.14 + 0.028 * ts - 8e-3 * ts]], 7e-4, { seg: 6, radial: 4, caps: true }), "paper.white");
        labelPlate(tg.at({ p: [0, 0, 75e-5] }), { w: 0.054, h: 0.03, text: c.param("text", "For you!"), bg: "paper.white", fg: "#9c2a20", plate: false });
        b.mark("grip", [W / 2, H / 2, 0], gripRot([0, 0, 1], [1, 0, 0]));
        b.mark("top", [0, H, 0]);
        return;
      }
      if (v === "ribbonSpool") {
        const fl = c.m("pattern", "glass.clear");
        for (const y of [0, 0.03]) b.add(lathe([[8e-3, y], [0.044, y], [0.046, y + 15e-4], [0.046, y + 45e-4], [0.044, y + 6e-3], [8e-3, y + 6e-3], [8e-3, y]], 30, 40), fl);
        b.add(lathe([[68e-4, 0], [95e-4, 0], [95e-4, 0.036], [68e-4, 0.036], [68e-4, 0]], 16, 40), "plastic.white");
        const prof = [[96e-4, 62e-4]];
        for (let i = 1; i <= 10; i++) prof.push([96e-4 + i / 10 * (0.038 - 96e-4), 62e-4]);
        prof.push([0.038, 0.0298]);
        for (let i = 9; i >= 0; i--) prof.push([96e-4 + i / 10 * (0.038 - 96e-4), 0.0298]);
        prof.push([96e-4, 62e-4]);
        b.add(tint(lathe(prof, 30, 40), (x, y, z) => {
          const r = Math.hypot(x, z);
          return r > 0.0379 ? 1 - 0.12 * (Math.round(y / 16e-4) % 2) : 0.85 + 0.2 * (Math.round(r / 284e-5) % 2);
        }), ribbon);
        const tail = [[0.038, 0.018, -6e-3], [0.0405, 0.012, 0.02], [0.038, 16e-4, 0.05], [0.03, 12e-4, 0.09], [0.034, 12e-4, 0.125], [0.05, 12e-4, 0.15]];
        b.add(sweep(tail, (t) => [11e-4, 0.0115 * (t > 0.97 ? 0.6 : 1)], { seg: 22, radial: 6, caps: true, up: [0, 1, 0] }), ribbon);
        b.mark("grip", [0, 0.018, 0], gripRot([0, 1, 0], [0, 0, 1]));
        b.mark("sheet", [0.05, 12e-4, 0.15], aim([0, 0, 1]));
        return;
      }
      if (v === "kraftSheet") {
        const kraft = c.m("paper", "paper.kraft");
        const S = 0.5;
        const g = rboxN(S, 12e-4, S, 4e-4, 28, 1, 28);
        const folds = (x, z) => {
          const f1 = 1 - Math.abs(((x * 4.2 + z * 1.3) % 1 + 1) % 1 * 2 - 1);
          const f2 = 1 - Math.abs(((z * 3.6 - x * 0.8 + 0.3) % 1 + 1) % 1 * 2 - 1);
          return 35e-4 * f1 ** 3 + 25e-4 * f2 ** 3 + 25e-4 * noise3(x * 9, z * 9, 1, 5);
        };
        liftSheet(g, (q) => {
          const u = q.x / S + 0.5;
          const w = q.z / S + 0.5;
          const curl = smooth(0.7, 1, (u + w) / 2);
          const lift = 0.075 * curl * curl;
          q.y += 8e-4 + folds(q.x, q.z) * (1 - curl) + lift;
          q.x -= 0.02 * curl * curl * curl;
          q.z -= 0.035 * curl * curl;
          if (Math.abs(q.x) > S / 2 - 1e-3) q.x += Math.sign(q.x) * 3e-3 * noise3(0, q.z * 40, 2, 6);
          if (Math.abs(q.z) > S / 2 - 1e-3) q.z += Math.sign(q.z) * 3e-3 * noise3(q.x * 40, 0, 3, 6);
          return curl;
        }, (x, z) => 0.86 + 0.12 * noise3(x * 30, z * 30, 2, 7) + 0.08 * (hash3(Math.round(x * 900), Math.round(z * 900), 1, 3) - 0.5));
        b.add(crease(g, 70), kraft);
        b.mark("sheet", [0, 3e-3, 0], aim([0, 1, 0]));
        b.mark("grip", [S / 2 - 0.03, 0.065, S / 2 - 0.06], gripRot([1, 0, -1], [0, 1, 0]));
        return;
      }
      const rnd = rng(c.seed);
      const wax = c.m("paper", "ceramic.white");
      const blk = rboxN(0.3, 0.0144, 0.3, 6e-4, 1, 12, 1);
      b.add(tint(blk, (x, y) => Math.abs(y) < 71e-4 ? 0.9 + 0.1 * (Math.round((y + 72e-4) / 12e-4) % 2) : 1), wax, { p: [0, 72e-4, 0] });
      for (let i = 0; i < 3; i++) b.add(cbox(0.3, 11e-4, 0.3, 3e-4), wax, { p: [(rnd() - 0.5) * 8e-3, 0.0151 + i * 14e-4, (rnd() - 0.5) * 8e-3], r: [0, (rnd() - 0.5) * 0.08, 0] });
      const top = rboxN(0.3, 16e-4, 0.3, 5e-4, 12, 1, 12);
      liftSheet(top, (q) => {
        const u = q.x / 0.3 + 0.5;
        const w = q.z / 0.3 + 0.5;
        const l = smooth(0.55, 1, u) ** 2 * smooth(0.45, 1, w);
        q.y += 0.035 * l + 6e-4 * noise3(q.x * 12, q.z * 12, 4, 2) * (1 - l);
        q.x -= 0.012 * smooth(0.7, 1, u) ** 2 * smooth(0.45, 1, w);
        return l * 3;
      }, (x, z) => 0.95 + 0.06 * noise3(x * 25, 0, z * 25, 9));
      b.add(crease(top, 70), wax, { p: [0, 0.0206, 0], r: [0, 0.03, 0] });
      b.mark("sheet", [0, 0.021, 0], aim([0, 1, 0]));
      b.mark("grip", [0.14, 0.03, 0.12], gripRot([1, 0, 0], [0, 1, 0]));
    }
  },
  coolerBox: {
    desc: "Cooler box 60 x 35 x 38 cm: insulated picnic cooler (red body, white hinged lid, swing side handles, drain plug, latch), white fishing cooler with a measuring ruler on the lid, soft cooler bag with a zip lid and shoulder strap, or a small lunch box with a top handle. States open (lid), contents (drinks, fish, ice, empty) and fill (ice level); sit on the closed lid at `seat`",
    category: "furniture",
    tags: ["cooler", "cool box", "ice chest", "esky", "picnic", "fishing", "camping", "beach", "lunch box", "cooler bag", "drinks", "fish", "ice"],
    variants: ["picnic", "fishing", "softBag", "lunchBox"],
    slots: { body: "plastic.primary", lid: "plastic.white", trim: "plastic.dark" },
    anchors: ["grip", "inside", "lid", "seat"],
    budget: "medium",
    states: {
      open: {
        desc: "lid 0 (closed) .. 1 (open)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const l = obj.getObjectByName("lid");
          if (l) l.rotation.x = -1.9 * clamp(Number(v));
        }
      },
      contents: {
        desc: "what is inside (lunch box: a sandwich and an apple unless empty)",
        default: "drinks",
        values: ["drinks", "fish", "ice", "empty"],
        apply: (obj, v) => {
          memo(obj, "cooler", { fill: 0.5, contents: "drinks" }).contents = String(v);
          coolerRefresh(obj);
        }
      },
      fill: {
        desc: "ice level 0..1",
        default: 0.5,
        range: [0, 1],
        apply: (obj, v) => {
          memo(obj, "cooler", { fill: 0.5, contents: "drinks" }).fill = clamp(Number(v));
          coolerRefresh(obj);
        }
      }
    },
    gallery: {
      open: { state: { open: 1, fill: 0.75 } },
      fish: { variant: "fishing", state: { open: 1, contents: "fish", fill: 0.8 } },
      fishing: { variant: "fishing" },
      softBag: { variant: "softBag", state: { open: 1, contents: "ice", fill: 0.6 } },
      lunchBox: { variant: "lunchBox", state: { open: 1 } }
    },
    build(c) {
      const b = c.b;
      const v = c.variant in COOLERS ? c.variant : "picnic";
      const C = COOLERS[v];
      const body = c.m("body", C.body);
      const lidLook = c.m("lid", C.lid);
      const trim = c.m("trim");
      const ax = C.W / 2;
      const az = C.D / 2;
      const H = C.H;
      const t = C.t;
      const tf = Math.max(8e-3, t * 0.8);
      const n = C.soft ? 6 : 8;
      const wob = C.soft ? (u, j) => j === 2 ? 1 + 0.01 * Math.sin(u * TAU * 5) : 1 : void 0;
      b.add(loft([[0, 0, 0], [ax - 0.012, az - 0.012, 0], [ax, az, 0.014], [ax, az, H], [ax - t, az - t, H]], { n, nu: 48, wob }), body);
      b.add(loft([[ax - t, az - t, H], [ax - t - 4e-3, az - t - 4e-3, tf], [0, 0, tf]], { n, nu: 48 }), c.m("lid", C.liner));
      const lid = b.part("lid", { p: [0, H, -az] });
      if (C.soft) {
        lid.add(loft([[0, 0, 0], [ax + 3e-3, az + 3e-3, 0], [ax, az, C.lidH * 0.7], [ax - 0.03, az - 0.03, C.lidH], [0, 0, C.lidH]], { n, nu: 40 }), lidLook, { p: [0, 0, az] });
        lid.add(sweep(Array.from({ length: 40 }, (_, i) => {
          const [x, z] = sePt(i / 40, ax + 4e-3, az + 4e-3, n);
          return [x, 2e-3, z + az];
        }), 3e-3, { closed: true, seg: 48, radial: 5 }), "metal.steel");
        rb(lid, 0.012, 0.02, 6e-3, "metal.steel", [ax * 0.5, 4e-3, C.D + 6e-3], 2e-3);
      } else {
        lid.add(rbox(C.W + 6e-3, C.lidH, C.D + 6e-3, Math.min(0.02, C.lidH * 0.35)), lidLook, { p: [0, C.lidH / 2, az] });
        rb(lid, C.W - 0.06, 6e-3, C.D - 0.06, lidLook, [0, C.lidH + 2e-3, az], 4e-3);
        rb(lid, C.W - 0.09, 4e-3, C.D - 0.09, lidLook, [0, C.lidH + 6e-3, az], 3e-3);
        if (v === "picnic") {
          for (const sx of [-1, 1]) {
            lid.add(lathe([[0.034, 0], [0.036, 4e-3], [0.034, 75e-4], [0.03, 75e-4], [0.028, 2e-3], [0, 2e-3]], 24, 50), lidLook, { p: [sx * (ax - 0.075), C.lidH + 3e-3, az] });
            lid.add(cyl(0.0281, 12e-4, 24), "plastic.grey", { p: [sx * (ax - 0.075), C.lidH + 45e-4, az] });
          }
          for (const sz of [-1, 1]) lid.add(cbox(C.W - 0.3, 3e-3, 8e-3, 1e-3), lidLook, { p: [0, C.lidH + 95e-4, az + sz * 0.05] });
        }
        if (v !== "lunchBox") {
          rb(b, 0.05, 0.04, 0.012, trim, [0, H - 0.026, az + 5e-3], 4e-3);
          rb(b, 0.036, 0.012, 0.016, trim, [0, H - 0.044, az + 9e-3], 4e-3);
          rb(lid, 0.04, 0.014, 8e-3, trim, [0, 9e-3, C.D + 6e-3], 3e-3);
        }
        const hl = Math.min(0.09, ax * 0.42);
        const hr = Math.min(0.011, C.lidH * 0.3);
        for (const s of [-1, 1]) {
          const hx = s * (ax - hl - 0.02);
          lid.add(faceX(cyl(hr, hl, 14)), trim, { p: [hx - hl / 2, 1e-3, -6e-3] });
          rb(lid, hl - 2e-3, 4e-3, 0.03, trim, [hx, 0.012, 8e-3], 15e-4);
          rb(b, hl - 2e-3, Math.min(0.035, H * 0.25), 4e-3, trim, [hx, H - Math.min(0.02, H * 0.15), -az - 4e-3], 15e-4);
        }
      }
      if (v === "fishing") {
        const ry = C.lidH + 8e-3;
        rb(lid, C.W * 0.88, 25e-4, 0.052, "paint.accent", [0, ry + 8e-4, az + 0.105], 1e-3);
        for (const sz of [-1, 1]) rb(lid, C.W * 0.9, 6e-3, 6e-3, lidLook, [0, ry + 2e-3, az + 0.105 + sz * 0.029], 2e-3);
        for (const sx of [-1, 1]) rb(lid, 6e-3, 6e-3, 0.064, lidLook, [sx * C.W * 0.45, ry + 2e-3, az + 0.105], 2e-3);
        for (let i = 0; i <= 25; i++) {
          const L = i % 5 === 0 ? 0.022 : 0.012;
          lid.add(box3(16e-4, 8e-4, L), "ink", { p: [-0.25 + i * 0.02, ry + 24e-4, az + 0.105 - 0.025 + L / 2] });
        }
      }
      if (v === "lunchBox") {
        const hy = C.lidH + 95e-4;
        for (const s of [-1, 1]) rb(lid, 0.014, 0.012, 0.018, trim, [s * 0.064, C.lidH + 8e-3, az], 3e-3);
        lid.add(sweep([[-0.064, hy, az], [-0.06, hy, az + 0.03], [-0.045, hy, az + 0.045], [0, hy, az + 0.05], [0.045, hy, az + 0.045], [0.06, hy, az + 0.03], [0.064, hy, az]], () => [65e-4, 45e-4], { seg: 18, radial: 8, caps: true, up: [0, 1, 0] }), trim);
        lid.mark("grip", [0, hy, az + 0.05], gripRot([1, 0, 0], [0, 0, 1]));
        for (const s of [-1, 1]) {
          rb(b, 0.026, 0.022, 5e-3, "plastic.grey", [s * ax * 0.55, H - 6e-3, az + 3e-3], 2e-3);
          rb(b, 0.026, 4e-3, 8e-3, "plastic.grey", [s * ax * 0.55, H - 0.016, az + 5e-3], 15e-4);
        }
      }
      lid.mark("seat", [0, C.lidH, az]);
      lid.mark("top", [0, C.lidH, az]);
      lid.mark("hinge", [0, 0, 0]);
      if (v === "picnic" || v === "fishing") {
        for (const s of [-1, 1]) {
          b.add(faceX(cyl(0.014, 0.014, 12)), trim, { p: [s > 0 ? ax - 4e-3 : -ax - 0.01, H - 0.05, -0.1] });
          b.add(faceX(cyl(0.014, 0.014, 12)), trim, { p: [s > 0 ? ax - 4e-3 : -ax - 0.01, H - 0.05, 0.1] });
          b.add(sweep([[s * (ax + 8e-3), H - 0.05, -0.1], [s * (ax + 0.016), H - 0.09, -0.07], [s * (ax + 0.018), H - 0.1, 0], [s * (ax + 0.016), H - 0.09, 0.07], [s * (ax + 8e-3), H - 0.05, 0.1]], 9e-3, { seg: 16, radial: 8, caps: true }), trim);
        }
        b.add(faceZ(cyl(0.013, 0.014, 12)), trim, { p: [ax * 0.7, 0.04, az - 4e-3] });
        b.mark("grip", [ax + 0.018, H - 0.1, 0], gripRot([0, 0, 1], [1, 0, 0]));
      } else if (v === "softBag") {
        const sx = ax + 5e-3;
        b.add(sweep([[-sx, H * 0.62, 0], [-sx, H * 0.95, 0], [-sx + 4e-3, H + 0.06, 0], [-ax * 0.62, H + 0.19, 0], [0, H + 0.23, 0], [ax * 0.62, H + 0.19, 0], [sx - 4e-3, H + 0.06, 0], [sx, H * 0.95, 0], [sx, H * 0.62, 0]], () => [45e-4, 0.019], { seg: 34, radial: 6, caps: true, up: [0, 0, 1] }), trim);
        for (const s of [-1, 1]) rb(b, 8e-3, 0.05, 0.048, trim, [s * (ax + 1e-3), H * 0.66, 0], 3e-3);
        const pk = rboxN(C.W * 0.6, H * 0.45, 0.022, 8e-3, 6, 4, 1);
        deform(pk, (q) => {
          if (q.z > 0) q.z += 8e-3 * Math.cos(q.x / (C.W * 0.3) * PI / 2) * Math.cos(q.y / (H * 0.225) * PI / 2);
        });
        b.add(pk, body, { p: [0, H * 0.32, az + 4e-3] });
        const pw = C.W * 0.3;
        const ph = H * 0.225;
        b.add(sweep([[-pw, H * 0.32 - ph, az + 0.015], [pw, H * 0.32 - ph, az + 0.015], [pw, H * 0.32 + ph, az + 0.015], [-pw, H * 0.32 + ph, az + 0.015]], 3e-3, { closed: true, curve: "linear", seg: 24, radial: 5 }), trim);
        b.add(sweep([[-C.W * 0.27, H * 0.5, az + 0.021], [C.W * 0.27, H * 0.5, az + 0.021]], 2e-3, { seg: 2, radial: 5, caps: true }), "metal.steel");
        rb(b, 0.01, 0.022, 4e-3, "metal.steel", [C.W * 0.22, H * 0.47, az + 0.023], 15e-4);
        b.mark("grip", [0, H + 0.23, 0], gripRot([1, 0, 0], [0, 1, 0]));
      }
      const iw = 2 * (ax - t) - 0.02;
      const id = 2 * (az - t) - 0.02;
      const inner = 4e-3;
      if (v === "lunchBox") {
        const lunch = b.part("lunch", { p: [0, tf, 0] });
        const tri = (L) => polyShape([[-L / 2, -L / 2], [L / 2, -L / 2], [-L / 2, L / 2]]);
        const crust = (g) => tint(g, (x, y, z) => 0.92 + 0.12 * noise3(x * 90, y * 90, z * 90, 3));
        for (const [cx, cz, ry] of [[-0.058, -0.012, 0.15], [-0.04, 0.03, PI + 0.4]]) {
          const sw = lunch.at({ p: [cx, 0, cz], r: [0, ry, 0] });
          const layer = (L, t2, y, look) => sw.add(extrude(tri(L), t2, { bevel: Math.min(3e-3, t2 * 0.3), bevelSegs: 1 }).rotateX(-PI / 2), look, { p: [0, y, 0] });
          sw.add(crust(extrude(tri(0.085), 0.011, { bevel: 3e-3, bevelSegs: 2 }).rotateX(-PI / 2)), "food.bread", { p: [0, 85e-4, 0] });
          layer(0.089, 3e-3, 0.0165, "food.greens");
          layer(0.08, 4e-3, 0.0195, "food.strawberry");
          layer(0.084, 2e-3, 0.0222, "food.lemon");
          sw.add(crust(extrude(tri(0.085), 0.011, { bevel: 3e-3, bevelSegs: 2 }).rotateX(-PI / 2)), "food.bread", { p: [0, 0.0305, 0] });
        }
        fruit(lunch.at({ p: [0.062, 0.03, 0] }), { kind: "apple", r: 0.03, seg: 14 });
      } else {
        const ice = b.part("ice", { p: [0, tf, 0] });
        tag(ice, { span: H - tf - 0.06 });
        ice.add(tint(rbox(iw - inner, 1, id - inner, 4e-3), (x, y, z) => 0.85 + 0.2 * noise3(x * 40, y * 4, z * 40, 2)), "snow", { p: [0, 0.5, 0] });
        const items = b.part("items", { p: [0, tf, 0] });
        const iceTop = items.part("iceTop");
        const rIce = rng(c.seed + 7);
        const nIx = Math.max(3, Math.round(iw / 0.045));
        const nIz = Math.max(2, Math.round(id / 0.045));
        for (let i = 0; i < nIx; i++)
          for (let j = 0; j < nIz; j++) {
            const cs = 0.026 + rIce() * 0.012;
            iceTop.add(cbox(cs, cs * 0.8, cs, cs * 0.25), "liquid.water", { p: [(i - (nIx - 1) / 2) * (iw - 0.04) / Math.max(1, nIx - 1) + (rIce() - 0.5) * 0.01, -4e-3 + rIce() * 6e-3, (j - (nIz - 1) / 2) * (id - 0.04) / Math.max(1, nIz - 1) + (rIce() - 0.5) * 0.01], r: [rIce() * 0.8, rIce() * 3, rIce() * 0.8] });
          }
        const dr = items.part("drinks");
        const cans = ["paint.primary", "paint.secondary", "paint.accent"];
        const nx = Math.max(1, Math.floor(iw / 0.075));
        const nz = Math.max(1, Math.floor(id / 0.075));
        for (let i = 0; i < nx; i++)
          for (let j = 0; j < Math.min(2, nz); j++) {
            const x = (i - (nx - 1) / 2) * 0.075;
            const z = (j - (Math.min(2, nz) - 1) / 2) * 0.075;
            dr.add(cyl(0.033, 0.11, 14), cans[(i + j) % 3], { p: [x, -0.02, z] });
            dr.add(cyl(0.028, 6e-3, 14, 0.026), "metal.steel", { p: [x, 0.09, z] });
          }
        const fish = items.part("fish");
        for (let i = 0; i < 2; i++) {
          const fl = Math.min(0.3, iw * 0.7);
          const fz = (i - 0.5) * Math.min(0.09, id * 0.4);
          const g = lathe([[0, 0], [0.018, 0.04], [0.03, 0.12], [0.026, 0.2], [0.012, 0.26], [4e-3, 0.28]], 12, 60).scale(fl / 0.28, fl / 0.28, fl / 0.28 * 0.55);
          fish.add(tint(g, (x, y, z) => z > 0 ? 1.05 : 0.8), "metal.steel", { p: [-fl / 2 + i * 0.03, 0.01, fz], r: [PI / 2, 0, -PI / 2] });
          fish.add(extrude(polyShape([[0, 0], [0.05, 0.03], [0.045, 0], [0.05, -0.03]]), 4e-3, { bevel: 1e-3, bevelSegs: 1 }), "metal.dark", { p: [fl / 2 + i * 0.03 - 6e-3, 0.01, fz], r: [PI / 2, 0, 0], s: fl / 0.28 });
          fish.add(sphere(45e-4, 8, 6), "ink", { p: [-fl / 2 + i * 0.03 + 0.03, 0.02, fz + 8e-3] });
        }
        const cubes = items.part("cubes");
        const rnd = rng(c.seed);
        for (let i = 0; i < 9; i++) cubes.add(rbox(0.035, 0.03, 0.035, 6e-3), "liquid.water", { p: [(rnd() - 0.5) * (iw - 0.06), 0.01, (rnd() - 0.5) * (id - 0.06)], r: [rnd(), rnd() * 3, rnd()] });
      }
      b.mark("inside", [0, tf, 0]);
    }
  }
};
export {
  lib48
};
