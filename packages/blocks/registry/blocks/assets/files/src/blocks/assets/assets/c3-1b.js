/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BufferAttribute, DoubleSide, MeshStandardMaterial } from "@iwsdk/core";
import { box, crease, lathe, merge, noise3, PI, rbox, rng, rod, rrectShape, starShape, TAU } from "../core.js";
import { aim, gripRot } from "../builder.js";
import { blob, cbox, cyl, deform, extrude, helix, mirror, rboxN, roundShape, smoothPath, sphere, surface, sweep, torus } from "../geo.js";
import { doubleSided, M, tint } from "../look.js";
import { button, dial, dialAngle, screenFace } from "../parts/controls.js";
import { fireMesh, flame } from "../parts/fx.js";
import { handle } from "../parts/handle.js";
import { nozzleTip, spout } from "../parts/nozzle.js";
import { cable } from "../parts/rope.js";
import { liquid, setLiquidLevel, vessel } from "../parts/vessel.js";
const yAlong = (b, p, dir) => b.at({ p, r: aim(dir) }).at({ r: [PI / 2, 0, 0] });
function plateYZ(pts, t, radius = 1e-3) {
  const g = extrude(roundShape(pts, radius, 3), t, { bevel: Math.min(t * 0.3, 15e-4), bevelSegs: 1, curveSegs: 4, deg: 35 });
  g.rotateY(-PI / 2);
  return g;
}
function plateXY(pts, t, radius = 1e-3) {
  return extrude(roundShape(pts, radius, 3), t, { bevel: Math.min(t * 0.3, 15e-4), bevelSegs: 1, curveSegs: 4, deg: 35 });
}
const latheZ = (pts, seg = 20, deg = 45) => lathe(pts, seg, deg).rotateX(PI / 2);
const latheX = (pts, seg = 20, deg = 45) => lathe(pts, seg, deg).rotateZ(-PI / 2);
const band = (r, y0, y1, arc = 2.2, seg = 14) => lathe([[r, y0], [r, y1]], seg, 0, -arc / 2, arc);
const ferrule = (len, r) => lathe([[0, len - r * 1.6], [r * 0.95, len - r * 1.6], [r * 1.12, len - r * 1.5], [r * 1.12, len - r * 0.1], [r * 0.9, len], [0, len]], 16, 40);
function show(obj, name, on) {
  const p = obj.getObjectByName(name);
  if (p) p.visible = on;
}
function setPartLook(obj, name, look) {
  obj.getObjectByName(name)?.traverse((o) => {
    const m = o;
    if (m.isMesh) m.material = M(look);
  });
}
function dGrip(b, w, h, r, look, bar, leg = 0.8) {
  const hx = w / 2;
  for (const s of [-1, 1]) {
    b.add(sweep([[0, h, 0], [s * hx * 0.62, h * 0.66, 0], [s * hx * 0.98, r * 2.6, 0], [s * hx, r, 0]], (t) => [r * leg * (1.12 - 0.12 * t), r * leg * 0.85], { seg: 14, radial: 10, caps: ["round", false], up: [0, 0, 1] }), look);
  }
  b.add(sweep([[-hx - r * 0.3, r, 0], [0, r, 0], [hx + r * 0.3, r, 0]], (t) => r * (1.05 - 0.1 * Math.pow(2 * t - 1, 2)), { seg: 8, radial: 10, caps: "round" }), bar);
}
function wireBail(b, span, rise, r, wire, sleeve) {
  const hx = span / 2;
  const at = (t) => {
    const a = PI * (1 - t);
    return [Math.cos(a) * hx, Math.pow(Math.sin(a), 0.75) * rise, 0];
  };
  const pts = [];
  for (let i = 0; i <= 12; i++) pts.push(at(i / 12));
  b.add(sweep(pts, r, { seg: 22, radial: 6, caps: "round" }), wire);
  const grip = [];
  for (let i = 0; i <= 4; i++) grip.push(at(0.33 + i / 4 * 0.34));
  b.add(sweep(grip, (t) => r * (2.6 - 0.5 * Math.pow(2 * t - 1, 2)), { seg: 8, radial: 8, caps: "round" }), sleeve);
  b.mark("grip", [0, rise, 0], gripRot([1, 0, 0], [0, -1, 0]));
}
function buildSpade(c) {
  const b = c.b;
  const v = c.variant;
  if (v === "trowel") {
    handle(b, { type: "straight", len: 0.12, r: 0.015, oval: 0.85, look: c.m("wood"), at: 0.45 });
    b.add(ferrule(0.12, 0.015), c.m("metal"));
    b.add(lathe([[0, 0], [0.0172, 12e-4], [0.0174, 0.018], [0, 0.019]], 16, 40), c.m("handle", "plastic.secondary"), { p: [0, -1e-3, 0] });
    b.add(sweep([[0, 0.112, 0], [0, 0.135, -5e-3], [0, 0.152, -0.012], [0, 0.166, -4e-3], [0, 0.172, 0]], 45e-4, { seg: 12, radial: 8 }), c.m("metal"));
    const L2 = 0.15;
    const y02 = 0.166;
    const hw = (t) => Math.max(15e-4, 0.0425 * Math.pow(Math.sin(PI * Math.pow(t * 0.95 + 0.05, 0.75)), 0.8));
    const pts2 = [];
    for (let i = 0; i <= 8; i++) pts2.push([0, y02 + L2 * i / 8, 0]);
    let g2 = sweep(pts2, (t) => [hw(t), 25e-4 * (1 - 0.45 * t)], { seg: 28, radial: 18, caps: ["round", "round"], up: [1, 0, 0], section: (a) => [Math.cos(a), Math.sin(a) * (0.3 + 0.7 * Math.abs(Math.sin(a)))] });
    g2 = deform(g2, (p) => {
      const t = Math.min(1, Math.max(0, (p.y - y02) / L2));
      p.z += 6e-3 * Math.pow(p.x / 0.0425, 2) * Math.min(1, t * 4);
    });
    b.add(crease(g2, 40), c.m("metal"));
    b.add(sweep([[0, y02 + 4e-3, 16e-4], [0, y02 + 0.05, 19e-4], [0, y02 + 0.1, 12e-4]], (t) => [26e-4 * (1 - 0.7 * t), 12e-4 * (1 - 0.6 * t)], { seg: 12, radial: 8, caps: "round", up: [1, 0, 0] }), c.m("metal"));
    b.mark("tip", [0, y02 + L2, 0]);
    b.mark("edge", [0, y02 + L2, 0], aim([0, 1, 0]));
    return;
  }
  if (v === "shovel") {
    const wood = c.m("wood");
    dGrip(b, 0.13, 0.15, 0.015, c.m("handle", "plastic.dark"), c.m("handle", "plastic.dark"), 1.05);
    b.add(lathe([[0, 0], [0.022, 0], [0.023, 0.03], [0.021, 0.05], [0, 0.05]], 16, 40), c.m("metal", "metal.dark"), { p: [0, 0.13, 0] });
    b.add(sweep([[0, 0.17, 0], [0, 0.55, 0], [0, 0.9, 0]], 0.0195, { seg: 6, radial: 14, caps: true }), wood);
    b.add(lathe([[0, 0], [0.0205, 0], [0.023, 0.02], [0.025, 0.09], [0.03, 0.12], [0, 0.125]], 16, 40), c.m("metal", "metal.dark"), { p: [0, 0.86, 0] });
    b.add(lathe([[0.017, 0], [0.0255, 3e-3], [0.0262, 0.012], [0.0245, 0.016], [0.017, 0.017], [0.017, 0]], 18, 40), "metal.chrome", { p: [0, 0.848, 0] });
    const W2 = 0.24;
    const L2 = 0.3;
    const scoop = 0.03;
    const pts2 = [[-0.05, 0], [0.05, 0], [0.118, 0.012], [0.122, 0.13], [0.1, 0.235], [0, L2], [-0.1, 0.235], [-0.122, 0.13], [-0.118, 0.012]];
    const g2 = extrude(roundShape(pts2, [0.01, 0.01, 0.015, 0.05, 0.05, 0.02, 0.05, 0.05, 0.015], 4), 45e-4, {
      bevel: 15e-4,
      warp: (p) => {
        p.z += scoop * Math.pow(2 * p.x / W2, 2);
      }
    });
    tint(g2, (x, y) => y > L2 * 0.8 || Math.abs(x) > 0.112 ? 1 : 0.62 + 0.1 * (y / L2));
    const y02 = 0.975;
    b.add(g2, c.m("blade", "metal.steel"), { p: [0, y02, 0] });
    const frog = plateXY([[-0.027, -0.03], [0.027, -0.03], [0.015, 0.13], [0, 0.145], [-0.015, 0.13]], 5e-3, [6e-3, 6e-3, 0.01, 0.012, 0.01]);
    b.add(frog, c.m("metal", "metal.dark"), { p: [0, y02, -67e-4] });
    for (const ry of [0.03, 0.085]) b.add(lathe([[0, 0], [42e-4, 0], [36e-4, 22e-4], [0, 28e-4]], 10, 50).rotateX(-PI / 2), "metal.chrome", { p: [0, y02 + ry, -0.0102] });
    for (const ry of [0.03, 0.085]) b.add(lathe([[0, 0], [42e-4, 0], [36e-4, 22e-4], [0, 28e-4]], 10, 50).rotateX(PI / 2), "metal.chrome", { p: [0, y02 + ry, 34e-4] });
    const step = [];
    for (let i = 0; i <= 10; i++) {
      const x = -0.112 + 0.224 * i / 10;
      step.push([x, y02 + 0.012 - 0.01 * (1 - Math.pow(x / 0.115, 2)), scoop * Math.pow(2 * x / W2, 2) - 2e-3]);
    }
    b.add(sweep(step, 55e-4, { seg: 20, radial: 8, caps: "round" }), c.m("blade", "metal.steel"));
    for (const s of [-1, 1]) {
      const tx = s * 0.075;
      const ty = y02 + 0.012 - 0.01 * (1 - Math.pow(tx / 0.115, 2));
      b.add(rbox(0.07, 5e-3, 0.03, 2e-3), c.m("metal", "metal.dark"), { p: [tx, ty + 2e-3, scoop * Math.pow(2 * tx / W2, 2) - 0.014], r: [0, 0, -s * 0.06] });
    }
    for (const fy of [0.19, 0.79]) {
      b.add(lathe([[0.017, 0], [0.0225, 3e-3], [0.0225, 0.04], [0.017, 0.043], [0.017, 0]], 18, 40), "metal.steel", { p: [0, fy, 0] });
      b.add(sphere(35e-4, 8, 6), "metal.chrome", { p: [0, fy + 0.0215, 0.022] });
    }
    b.mark("grip", [0, 0.2, 0], gripRot([0, 1, 0], [0, 0, 1]));
    b.mark("grip2", [0, 0.65, 0], gripRot([0, 1, 0], [0, 0, 1]));
    b.mark("tip", [0, y02 + L2, 0]);
    b.mark("edge", [0, y02 + L2, 0], aim([0, 1, 0]));
    return;
  }
  const body = c.m("blade");
  const hand = c.m("handle");
  dGrip(b, 0.095, 0.095, 0.0105, hand, body, 1.2);
  b.add(rod([0, 0.085, 0], [0, 0.25, 0], 0.011, 0.012, 12), hand);
  b.add(lathe([[0.0118, 0], [0.0138, 3e-3], [0.0138, 0.015], [0.0118, 0.018]], 16, 40), body, { p: [0, 0.09, 0] });
  b.add(lathe([[0, 0], [0.016, 0], [0.017, 0.022], [0.0135, 0.034], [0, 0.034]], 14, 40), body, { p: [0, 0.232, 0] });
  const W = 0.13;
  const L = 0.17;
  const dish = 45e-4;
  const pts = [[-0.02, 0], [0.02, 0], [W / 2, 0.03], [W / 2, 0.1], [0.024, 0.158], [0, L], [-0.024, 0.158], [-W / 2, 0.1], [-W / 2, 0.03]];
  const dz = (x, y) => dish * Math.pow(2 * x / W, 2) * Math.min(1, y / 0.04) - 4e-3 * Math.pow(y / L, 2);
  const prof = smoothPath(pts.slice(2, 6).map(([x, y]) => [y, x]), 4);
  const hwAt = (y) => {
    if (y <= 0.03) return 0.02 + (W / 2 - 0.02) * Math.sin(y / 0.03 * (PI / 2));
    for (let i = 1; i < prof.length; i++) {
      if (prof[i][0] >= y) {
        const [ya, xa] = prof[i - 1];
        const [yb, xb] = prof[i];
        return xa + (xb - xa) * (y - ya) / Math.max(1e-6, yb - ya);
      }
    }
    return 2e-3;
  };
  const bp = [];
  for (let i = 0; i <= 10; i++) bp.push([0, L * i / 10, 0]);
  let g = sweep(bp, (t) => [Math.max(4e-3, hwAt(t * L)), 29e-4 - 6e-4 * t], { seg: 24, radial: 16, caps: ["round", "round"], up: [1, 0, 0], section: (a) => [Math.sign(Math.cos(a)) * Math.pow(Math.abs(Math.cos(a)), 0.25), Math.sin(a)] });
  g = deform(g, (p) => {
    p.z += dz(p.x, p.y);
  });
  const y0 = 0.262;
  b.add(crease(g, 40), body, { p: [0, y0, 0] });
  const lip = [];
  for (let i = 0; i <= 10; i++) {
    const x = -0.062 + 0.124 * i / 10;
    const y = 0.03 + 6e-3 * (1 - Math.pow(x / 0.062, 2));
    lip.push([x, y0 + y, dz(x, y) + 24e-4]);
  }
  b.add(sweep(lip, 48e-4, { seg: 18, radial: 8, caps: "round" }), body);
  b.add(sweep([[0, y0 + 4e-3, -2e-3], [0, y0 + 0.05, -3e-3], [0, y0 + 0.12, -3e-3]], (t) => 75e-4 * (1 - 0.75 * t), { seg: 8, radial: 8, caps: "round" }), body);
  b.mark("grip", [0, 0.16, 0], gripRot([0, 1, 0], [0, 0, 1]));
  b.mark("tip", [0, y0 + L, 0]);
  b.mark("edge", [0, y0 + L, 0], aim([0, 1, 0]));
}
function tabShape() {
  const sh = roundShape([[-0.024, 0], [0.024, 0], [0.021, 0.046], [-0.021, 0.046]], [2e-3, 2e-3, 0.016, 0.016], 4);
  sh.holes.push(rrectShape(0.024, 0.016, 75e-4, 0, 0.027));
  return sh;
}
function insetStar(R, r, d, n = 5) {
  const a = PI / n;
  const tip = [0, R];
  const inn = [-Math.sin(a) * r, Math.cos(a) * r];
  const e = [inn[0] - tip[0], inn[1] - tip[1]];
  const ang = (v, w) => Math.acos((v[0] * w[0] + v[1] * w[1]) / (Math.hypot(v[0], v[1]) * Math.hypot(w[0], w[1])));
  const tipHalf = ang(e, [-tip[0], -tip[1]]);
  const innHalf = ang([-e[0], -e[1]], [-inn[0], -inn[1]]);
  return [R - d / Math.sin(tipHalf), r - d / Math.sin(innHalf)];
}
function buildTowerMould(c) {
  const b = c.b;
  const body = c.m("body", "plastic.secondary");
  const trim = c.m("trim", "plastic.accent");
  const H = 0.15;
  const R0 = 0.084;
  const R1 = 0.066;
  const rAt = (y) => R0 + (R1 - R0) * (y / H);
  const groove = 45e-4;
  b.add(lathe([[rAt(0) - 3e-3, 4e-3], [rAt(H) - 3e-3, H], [0, H]], 28, 40), body);
  b.add(lathe([[rAt(0) + 6e-3, 0], [rAt(0) + 7e-3, 3e-3], [rAt(0) + 6e-3, 0.012], [rAt(0) - 3e-3, 0.014], [rAt(0) - 3e-3, 0], [rAt(0) + 6e-3, 0]], 32, 40), trim);
  const rows = 6;
  const rowH = (H - 0.022) / rows;
  const n = 11;
  const gapA = 6e-3;
  const windows = [0.35, 0.35 + PI / 2, 0.35 + PI, 0.35 - PI / 2];
  const isWindow = (a, row) => (row === 2 || row === 3) && windows.some((w) => Math.abs(Math.atan2(Math.sin(a - w), Math.cos(a - w))) < 0.3);
  for (let row = 0; row < rows; row++) {
    const y0 = 0.016 + row * rowH;
    const y1 = y0 + rowH - 4e-3;
    for (let i = 0; i < n; i++) {
      const a0 = (i + row % 2 * 0.5) / n * TAU;
      const span = TAU / n - gapA / rAt(y0);
      const mid = a0 + span / 2;
      if (isWindow(mid, row)) continue;
      const ym = (y0 + y1) / 2;
      const rc = rAt(ym) - 3e-3;
      const k = 0.88 + 0.12 * Math.sin(i * 12.9 + row * 7.3);
      const g = tint(box(2 * rc * Math.sin(span / 2) * 0.98, y1 - y0, 0.012), () => k);
      const rr = rc + groove - 6e-3;
      b.add(g, body, { p: [Math.sin(mid) * rr, ym, Math.cos(mid) * rr], r: [0, mid, 0] });
    }
  }
  for (const w of windows) {
    const yw = 0.016 + 2 * rowH;
    const rr = rAt(yw + rowH) - 28e-4;
    const win = plateXY([[-0.011, 0], [0.011, 0], [0.011, rowH * 1.3], [0, rowH * 2 - 6e-3], [-0.011, rowH * 1.3]], 2e-3, [1e-3, 1e-3, 4e-3, 0.011, 4e-3]);
    b.add(win, "ink", { p: [Math.sin(w) * rr, yw, Math.cos(w) * rr], r: [0, w, 0] });
  }
  const yt = H;
  b.add(lathe([[0, 0], [R1 + 3e-3, 0], [R1 + 4e-3, 4e-3], [R1 + 3e-3, 6e-3], [0, 6e-3]], 28, 40), body, { p: [0, yt - 4e-3, 0] });
  b.add(lathe([[R1 + 1e-3, 0], [R1 + 45e-4, 5e-4], [R1 + 45e-4, 35e-4], [R1 + 1e-3, 4e-3], [R1 + 1e-3, 0]], 28, 40), trim, { p: [0, yt - 3e-3, 0] });
  const ri = R1 - 0.012;
  const ro = R1 + 2e-3;
  b.add(lathe([[ri, 0], [ro, 0], [ro, 8e-3], [ri, 8e-3], [ri, 0]], 24, 40), body, { p: [0, yt + 1e-3, 0] });
  const arc = (a0, a1, h) => {
    const pts = [];
    const n2 = 3;
    for (let k = 0; k <= n2; k++) {
      const a = a0 + (a1 - a0) * k / n2;
      pts.push([Math.sin(a) * ro, -Math.cos(a) * ro]);
    }
    for (let k = n2; k >= 0; k--) {
      const a = a0 + (a1 - a0) * k / n2;
      pts.push([Math.sin(a) * ri, -Math.cos(a) * ri]);
    }
    const g = extrude(roundShape(pts, 0, 1), h, { bevel: 1e-3, bevelSegs: 1, curveSegs: 1, deg: 40 });
    g.rotateX(-PI / 2);
    return g.translate(0, h / 2, 0);
  };
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * TAU;
    b.add(arc(a - 0.2, a + 0.2, 0.017), body, { p: [0, yt + 6e-3, 0] });
  }
  b.add(cyl(0.012, 4e-3, 16), trim, { p: [0, yt + 3e-3, 0] });
  b.mark("grip", [0, yt + 0.02, 0], gripRot([1, 0, 0], [0, -1, 0]));
  b.mark("inside", [0, H - 0.01, 0]);
  b.mark("mouth", [0, 0, 0], aim([0, -1, 0]));
}
function buildSandBucket(c) {
  const b = c.b;
  const v = c.variant;
  if (v === "tower") {
    buildTowerMould(c);
    return;
  }
  if (v === "star") {
    const body2 = c.m("body", "plastic.accent");
    const h2 = 0.1;
    const R = 0.085;
    const r2 = 0.046;
    const bev = 15e-4;
    const draft = (y) => 0.9 + 0.1 * Math.min(1, Math.max(0, y / h2));
    const Rc = R - bev;
    const rc = r2 - bev;
    const wallT = 55e-4;
    const outer = starShape(Rc, rc, 5);
    const [hR, hr] = insetStar(Rc, rc, wallT - 2 * bev);
    outer.holes.push(starShape(hR, hr, 5));
    const wall = extrude(outer, h2 - 2 * bev, {
      bevel: bev,
      bevelSegs: 3,
      curveSegs: 2,
      deg: 50,
      warp: (p) => {
        const k = draft(-p.z + h2 / 2);
        p.x *= k;
        p.y *= k;
      }
    });
    wall.rotateX(PI / 2);
    tint(wall, (_x, y) => 0.8 + 0.2 * Math.min(1, Math.max(0, y / h2 + 0.5)));
    b.add(wall, body2, { p: [0, h2 / 2, 0] });
    const [fR, fr] = insetStar(Rc, rc, 15e-4);
    const floor = extrude(starShape(fR * 0.9, fr * 0.9, 5), 5e-3, { bevel: 1e-3, bevelSegs: 1, curveSegs: 2 });
    floor.rotateX(PI / 2);
    b.add(tint(floor, () => 0.7), body2, { p: [0, 35e-4, 0] });
    const beadShape = starShape(Rc, rc, 5);
    beadShape.holes.push(starShape(hR, hr, 5));
    const beadG = extrude(beadShape, 3e-3, { bevel: 22e-4, bevelSegs: 2, curveSegs: 2, deg: 50 });
    beadG.rotateX(PI / 2);
    beadG.scale(1.016, 1, 1.016);
    b.add(beadG, c.m("trim", "plastic.white"), { p: [0, h2 - 15e-4, 0] });
    const tab = extrude(tabShape(), 8e-3, { bevel: 25e-4, bevelSegs: 2, curveSegs: 6, deg: 40 });
    tab.rotateX(PI / 2);
    b.add(tab, body2, { p: [0, h2 - 6e-3, R - 0.014] });
    const gus = [[R - 0.012, h2 - 8e-3]];
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      gus.push([R + 0.024 - 0.034 * Math.sin(t * PI / 2), h2 - 8e-3 - 0.045 * (1 - Math.cos(t * PI / 2))]);
    }
    b.add(plateYZ(gus, 0.012, 2e-3), body2);
    b.mark("grip", [0, h2 - 4e-3, R + 0.018], gripRot([1, 0, 0], [0, -1, 0]));
    b.mark("inside", [0, 8e-3, 0]);
    b.mark("mouth", [0, h2, 0], aim([0, 1, 0]));
    return;
  }
  const body = c.m("body", "plastic.primary");
  const trim = c.m("trim", "plastic.accent");
  const h = 0.17;
  const r = 0.09;
  const info = vessel(b, { profile: [[0.76, 0], [0.79, 0.02], [0.7943, 0.04], [1, 1]], h, r, seg: 22, wall: 3e-3, lip: "roll", look: body, anchors: false });
  const yb = h * 0.78;
  const rb = info.outerR(yb);
  b.add(lathe([[rb - 1e-3, yb - 6e-3], [rb + 3e-3, yb - 5e-3], [rb + 3e-3, yb + 5e-3], [rb - 1e-3, yb + 6e-3]], 22, 40), trim);
  for (let i = 0; i < 14; i++) {
    const a = i / 14 * TAU;
    const rr = info.outerR(yb + 0.011) + 2e-3;
    b.add(box(0.014, 0.012, 5e-3), trim, { p: [Math.sin(a) * rr, yb + 0.011, Math.cos(a) * rr], r: [0, a, 0] });
  }
  const ly = h - 0.02;
  const lr = info.outerR(h - 0.02);
  for (const s of [-1, 1]) b.add(latheX([[0, 0], [0.0105, 0], [0.0105, 4e-3], [8e-3, 8e-3], [0, 85e-4]], 14, 40), trim, { p: [s > 0 ? lr - 2e-3 : -lr + 2e-3, ly, 0], r: [0, s > 0 ? 0 : PI, 0] });
  wireBail(b.at({ p: [0, ly, 0] }), 2 * (lr + 65e-4), 0.11, 45e-4, trim, body);
  const fs = extrude(starShape(0.032, 0.014, 5), 2e-3, { bevel: 1e-3, bevelSegs: 1, curveSegs: 2 });
  fs.rotateX(PI / 2);
  b.add(fs, trim, { p: [0, info.floorY + 1e-3, 0], r: [0, 0.3, 0] });
  b.mark("inside", [0, info.floorY, 0]);
  b.mark("mouth", [0, info.rimY, 0], aim([0, 1, 0]));
  const margin = 0.02 / (info.rimY - info.floorY);
  liquid(b, info, { look: c.m("sand"), surface: c.overridden("sand") ? c.m("sand") : M(15984322, "matte"), level: 1, margin });
}
function buildWateringCan(c) {
  const b = c.b;
  const v = c.variant;
  if (v === "indoor") {
    const body2 = c.m("body", "metal.copper");
    const trim2 = c.m("accent", "metal.brass");
    const h2 = 0.12;
    const r2 = 0.065;
    const info2 = vessel(b, { profile: [[0.8, 0], [0.99, 0.32], [0.86, 0.78], [0.5, 1]], h: h2, r: r2, seg: 18, wall: 22e-4, floor: 0.011, lip: "roll", look: body2, inner: "metal.dark" });
    b.add(torus(r2 * 0.79, 3e-3, 5, 20).rotateX(PI / 2), trim2, { p: [0, 4e-3, 0] });
    b.add(torus(info2.outerR(h2 * 0.48) + 15e-4, 22e-4, 5, 20).rotateX(PI / 2), trim2, { p: [0, h2 * 0.48, 0] });
    spout(b, { from: [0, 0.03, r2 * 0.9], to: [0, 0.15, 0.2], r0: 9e-3, r1: 35e-4, look: body2, bend: [0, -0.012, 4e-3] });
    handle(b, { type: "loop", a: [0, h2 * 0.92, -info2.outerR(h2 * 0.92) + 2e-3], b: [0, h2 * 0.25, -info2.outerR(h2 * 0.25) + 2e-3], out: [0, 0, -1], reach: 0.045, r: 55e-4, look: trim2 });
    liquid(b, info2, { look: c.m("water"), level: 0.6, margin: 0.15 });
    return;
  }
  const plastic = v === "plastic";
  const body = c.m("body", plastic ? "plastic.secondary" : "metal.brushed");
  const trim = c.m("trim", plastic ? "plastic.secondary" : "metal.steel");
  const rose = c.m("accent", plastic ? "plastic.accent" : "metal.brass");
  const h = 0.24;
  const r = plastic ? 0.1 : 0.095;
  const prof = plastic ? [[0.86, 0], [0.95, 0.03], [1, 0.2], [1, 0.72], [0.88, 0.92], [0.55, 1]] : [[0.95, 0], [0.99, 0.02], [1, 0.06], [1, 0.86], [0.95, 0.94], [0.58, 1]];
  const bands = (_x, y) => plastic ? 1 : Math.abs(y / h * 6 % 1 - 0.5) > 0.47 ? 0.8 : 1;
  const info = vessel(b, { profile: prof, h, r, wall: 25e-4, lip: "roll", look: body, inner: plastic ? body : "metal.dark", tint: bands });
  if (!plastic) {
    b.add(torus(r * 0.97, 45e-4, 6, 40).rotateX(PI / 2), trim, { p: [0, 5e-3, 0] });
    b.add(torus(r * 1.002, 3e-3, 6, 40).rotateX(PI / 2), trim, { p: [0, h * 0.86, 0] });
  }
  const from = [0, 0.04, r * 0.92];
  const to = [0, 0.27, 0.34];
  const dir = spout(b, { from, to, r0: 0.017, r1: 0.0105, look: body, anchor: false });
  b.add(rod([0, 0.155, 0.19], [0, 0.17, info.outerR(0.17) - 4e-3], 35e-4, 35e-4, 8), trim);
  const rb = yAlong(b, [to[0] - dir[0] * 4e-3, to[1] - dir[1] * 4e-3, to[2] - dir[2] * 4e-3], dir);
  const tip = nozzleTip(rb, { type: "rose", look: rose, size: plastic ? 1.05 : 0.95, anchors: false });
  const sp = [to[0] + dir[0] * tip[1], to[1] + dir[1] * tip[1], to[2] + dir[2] * tip[1]];
  b.mark("spout", sp, aim(dir));
  rb.add(cyl(0.024, 8e-4, 18), "ink", { p: [0, tip[1] + 2e-4, 0] });
  handle(b, { type: "loop", a: [0, h * 0.9, -r + 2e-3], b: [0, h * 0.3, -r + 2e-3], out: [0, 0, -1], reach: 0.06, r: plastic ? 0.011 : 75e-4, look: trim });
  const topR = plastic ? 0.012 : 7e-3;
  b.add(sweep([[0, h - 4e-3, -info.outerR(h) - 2e-3], [0, h + 0.07, -0.03], [0, h + 0.06, 0.05], [0, h * 0.9, info.outerR(h * 0.9) - 4e-3]], topR, { seg: 24, radial: 10, caps: "round" }), trim);
  b.mark("grip2", [0, h + 0.072, 5e-3], gripRot([0, 0, 1], [0, -1, 0]));
  liquid(b, info, { look: c.m("water"), level: 0.6, margin: 0.15 });
}
const SPRAY_LIQUID = {
  window: 3844072,
  mister: 10475752,
  treatmentPink: 15756200,
  treatmentGreen: 6080602,
  treatmentAmber: 15901498
};
function buildSprayBottle(c) {
  const b = c.b;
  const v = c.variant;
  const mister = v === "mister";
  const glass = mister && !c.overridden("bottle") ? M(10246684, "glass") : c.m("bottle", mister ? "glass.amber" : "glass.clear");
  const head = c.m("head", mister ? "plastic.dark" : "plastic.white");
  const accent = c.m("accent", mister ? "metal.brass" : v === "window" ? "plastic.secondary" : "plastic.dark");
  const liq = c.overridden("liquid") ? c.m("liquid") : M(SPRAY_LIQUID[v] ?? 3844072, "liquid");
  const h = 0.16;
  const r = 0.04;
  const info = vessel(b, { profile: "bottle", h, r, wall: 24e-4, look: glass, solid: true });
  const lq = liquid(b, info, { look: liq, level: 0.75, margin: 0.05 });
  lq.material = [liq, liq];
  b.add(rod([0, 6e-3, 4e-3], [0, h, 0], 22e-4, 22e-4, 6), "plastic.white");
  const sleeve = (rr, ya, yb, t = 8e-4) => lathe([[rr, ya], [rr + t, ya], [rr + t, yb], [rr, yb], [rr, ya]], 28, 40);
  if (mister) {
    b.add(sleeve(r + 4e-4, 0.03, 0.085), "paper.kraft");
    b.add(sleeve(r + 12e-4, 0.064, 0.072), "ink");
  } else {
    b.add(sleeve(r + 4e-4, 0.025, 0.08), "paper.white");
    b.add(sleeve(r + 12e-4, 0.058, 0.068), M(SPRAY_LIQUID[v] ?? 3844072, "satin"));
  }
  b.add(lathe([[0.0168, 0], [0.0182, 2e-3], [0.0182, 0.02], [0.016, 0.023], [0, 0.023]], 18, 40), accent, { p: [0, h - 4e-3, 0] });
  const shroud = [[-0.021, 0.176], [-0.022, 0.212], [8e-3, 0.216], [0.044, 0.207], [0.056, 0.2], [0.056, 0.19], [0.03, 0.186], [0.018, 0.176]];
  const sg = plateYZ(shroud, 0.028, [4e-3, 8e-3, 0.012, 8e-3, 3e-3, 3e-3, 4e-3, 3e-3]);
  b.add(deform(sg, (p) => {
    p.x *= 1 - 0.38 * Math.min(1, Math.max(0, (p.z - 0.012) / 0.044));
  }), head);
  b.add(latheZ([[0, 0], [62e-4, 0], [58e-4, 0.012], [0, 0.012]], 14), head, { p: [0, 0.1955, 0.054] });
  const cap = latheZ([[0, 0], [68e-4, 0], [72e-4, 2e-3], [72e-4, 7e-3], [58e-4, 95e-4], [0, 98e-4]], 12, 40);
  b.add(tint(cap, (x, y) => Math.cos(Math.atan2(y, x) * 6) > 0.6 ? 0.75 : 1), accent, { p: [0, 0.1955, 0.066] });
  b.add(cyl(12e-4, 6e-4, 8).rotateX(PI / 2), "ink", { p: [0, 0.1955, 0.0759] });
  b.mark("tip", [0, 0.1955, 0.076]);
  b.mark("aim", [0, 0.1955, 0.076]);
  const tr = b.part("trigger", { p: [0, 0.188, 0.044] });
  tr.add(plateYZ([[-2e-3, 0], [8e-3, 0], [6e-3, -0.02], [0, -0.046], [-6e-3, -0.05], [-8e-3, -0.044], [-4e-3, -0.02]], 0.012, [2e-3, 2e-3, 6e-3, 4e-3, 3e-3, 3e-3, 6e-3]), accent);
  b.mark("grip", [0, 0.172, 0], gripRot([0, 1, 0], [0, 0, 1]));
}
function buildSqueegee(c) {
  const b = c.b;
  const metal = c.m("metal");
  const rubber = c.m("rubber");
  const cap = c.m("accent", "plastic.accent");
  if (c.variant === "floor") {
    const plast = c.m("handle");
    const pr = 0.0125;
    const y = 1.2;
    b.add(rod([0, 0.01, 0], [0, y - 0.03, 0], pr, pr, 16), c.m("pole"));
    const rib = lathe([[0, 0], [pr + 4e-3, 0], [pr + 48e-4, 5e-3], [pr + 48e-4, 0.245], [pr + 3e-3, 0.252], [0, 0.252]], 18, 40);
    b.add(tint(rib, (_x, yy) => yy > 0.015 && yy < 0.235 && Math.sin(yy * 380) > 0.5 ? 0.7 : 1), plast, { p: [0, 0.012, 0] });
    b.add(lathe([[0, 0], [pr + 5e-3, 0], [pr + 65e-4, 6e-3], [pr + 55e-4, 0.014], [0, 0.014]], 18, 40), c.m("grip"));
    b.mark("grip", [0, 0.13, 0], gripRot([0, 1, 0], [0, 0, 1]));
    b.mark("grip2", [0, 0.75, 0], gripRot([0, 1, 0], [0, 0, 1]));
    b.add(lathe([[pr + 5e-4, 0], [pr + 3e-3, 4e-3], [pr + 3e-3, 0.03], [pr + 1e-3, 0.034]], 16, 40), "metal.chrome", { p: [0, y - 0.07, 0] });
    b.add(lathe([[pr + 2e-3, 0], [pr + 7e-3, 8e-3], [pr + 8e-3, 0.045], [0, 0.045]], 16, 40), plast, { p: [0, y - 0.04, 0] });
    for (const s of [-1, 1]) {
      b.add(sweep([[s * 0.01, y - 5e-3, 0], [s * 0.05, y + 0.02, 0], [s * 0.12, y + 0.04, 0]], (t) => [0.012 - 3e-3 * t, 9e-3], { seg: 12, radial: 10, caps: "round", up: [0, 0, 1] }), plast);
      b.add(sweep([[0, y + 4e-3, 0], [s * 4e-3, y + 0.025, s * 0.03], [0, y + 0.042, s * 0.04]], 65e-4, { seg: 8, radial: 8, caps: "round" }), plast);
    }
    b.add(rbox(0.56, 0.035, 0.09, 0.01), plast, { p: [0, y + 0.055, 0] });
    b.add(rbox(0.52, 0.01, 0.094, 4e-3), metal, { p: [0, y + 0.04, 0] });
    for (const s of [-1, 1]) b.add(rbox(0.016, 0.04, 0.096, 5e-3), cap, { p: [s * 0.284, y + 0.055, 0] });
    for (const s of [-1, 1]) b.add(cyl(6e-3, 3e-3, 10).rotateX(PI / 2), "metal.chrome", { p: [s * 0.12, y + 0.055, 0.0455] });
    b.add(rbox(0.56, 0.045, 0.012, 4e-3), rubber, { p: [0, y + 0.085, 0.024] });
    b.add(rbox(0.56, 0.038, 0.01, 4e-3), rubber, { p: [0, y + 0.082, -0.024] });
    b.mark("edge", [0, y + 0.107, 0.024], aim([0, 1, 0]));
    b.mark("tip", [0, y + 0.107, 0.024]);
    return;
  }
  const hl = c.m("handle");
  handle(b, { type: "straight", len: 0.215, r: 0.0135, oval: 0.85, look: hl, at: 0.35 });
  const gs = lathe([[0.0118, 0.022], [0.0152, 0.026], [0.0156, 0.04], [0.0149, 0.075], [0.0154, 0.11], [0.0146, 0.135], [0.0114, 0.14]], 16, 40);
  b.add(tint(gs, (_x, y) => y > 0.03 && y < 0.13 && Math.sin(y * 260) > 0.75 ? 0.72 : 1), c.m("grip"));
  b.add(lathe([[0, 0], [0.0122, 0], [0.0128, 4e-3], [0.0118, 0.022], [0, 0.022]], 16, 40), hl, { p: [0, 0.2, 0] });
  b.add(plateXY([[-0.012, 0], [0.012, 0], [0.026, 0.026], [0.05, 0.034], [0.05, 0.05], [-0.05, 0.05], [-0.05, 0.034], [-0.026, 0.026]], 0.02, [3e-3, 3e-3, 0.012, 4e-3, 3e-3, 3e-3, 4e-3, 0.012]), hl, { p: [0, 0.212, 0] });
  for (const s of [-1, 1]) b.add(lathe([[0, 0], [35e-4, 0], [32e-4, 16e-4], [0, 2e-3]], 10, 50).rotateX(PI / 2), "metal.chrome", { p: [s * 0.032, 0.252, 0.0108] });
  b.add(rbox(0.35, 0.026, 0.016, 4e-3), metal, { p: [0, 0.27, 0] });
  b.add(tint(box(0.34, 12e-4, 0.0162), () => 0.6), metal, { p: [0, 0.278, 0] });
  for (const s of [-1, 1]) b.add(rbox(0.016, 0.03, 0.02, 5e-3), cap, { p: [s * 0.174, 0.271, 0] });
  b.add(rbox(0.334, 0.02, 42e-4, 16e-4), rubber, { p: [0, 0.282, 0] });
  b.mark("edge", [0, 0.292, 0], aim([0, 1, 0]));
  b.mark("tip", [0, 0.292, 0]);
}
function pores(g, seed, k = 0.22) {
  return tint(g, (x, y, z) => {
    const n = Math.sin(x * 517 + seed) * Math.sin(y * 431 + seed * 2) * Math.sin(z * 389 + seed * 3);
    return n > 0.25 ? 1 - k : 1;
  });
}
function buildSponge(c) {
  const b = c.b;
  const v = c.variant;
  const foam = c.m("foam", v === "carWash" ? "fabric.denim" : "fabric.accent");
  const pad = c.m("pad");
  if (v === "carWash") {
    const g0 = rboxN(0.21, 0.07, 0.125, 0.026, 22, 6, 13);
    const p = g0.getAttribute("position");
    const sd = c.seed;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      const f = 1 - 0.26 * Math.exp(-Math.pow(x / 0.045, 2));
      const n = (noise3(x * 22, y * 22, z * 22, sd) - 0.5) * 4e-3 + (noise3(x * 60, y * 60, z * 60, sd + 7) - 0.5) * 1e-3;
      const L = Math.hypot(x / 0.105, y / 0.035, z / 0.0625) || 1;
      p.setXYZ(i, x + x / 0.105 / L * n, y * (0.88 + 0.12 * f) + y / 0.035 / L * n, z * f + z / 0.0625 / L * n);
    }
    g0.computeVertexNormals();
    const g = g0.toNonIndexed();
    g0.dispose();
    const hash = (x, y, z) => {
      const h = Math.sin(Math.round(x * 3e3) * 12.9898 + Math.round(y * 3e3) * 78.233 + Math.round(z * 3e3) * 37.719 + sd * 3.7) * 43758.5453;
      return h - Math.floor(h);
    };
    const gp = g.getAttribute("position");
    const triK = new Float32Array(gp.count / 3);
    for (let t = 0; t < triK.length; t++) {
      const cx = (gp.getX(3 * t) + gp.getX(3 * t + 1) + gp.getX(3 * t + 2)) / 3;
      const cy = (gp.getY(3 * t) + gp.getY(3 * t + 1) + gp.getY(3 * t + 2)) / 3;
      const cz = (gp.getZ(3 * t) + gp.getZ(3 * t + 1) + gp.getZ(3 * t + 2)) / 3;
      const hv = hash(cx, cy, cz);
      triK[t] = hv < 0.2 ? 0.55 + 0.15 * (hv / 0.2) : 0.88 + 0.12 * noise3(cx * 90, cy * 90, cz * 90, sd + 3);
    }
    let vi = 0;
    tint(g, () => triK[Math.floor(vi++ / 3)]);
    b.add(g, foam, { p: [0, 0.035, 0] });
    b.mark("grip", [0, 0.035, 0], gripRot([1, 0, 0], [0, -1, 0]));
    b.mark("face", [0, 0, 0], aim([0, -1, 0]));
    return;
  }
  if (v === "scraper") {
    const hl = c.m("handle", "plastic.secondary");
    handle(b, { type: "straight", len: 0.3, r: 0.0105, oval: 0.8, look: hl, at: 0.15, knob: false });
    const rib = lathe([[0, 0], [0.0145, 0], [0.0155, 6e-3], [0.0135, 0.02], [0.0135, 0.11], [0.0118, 0.118], [0, 0.118]], 14, 40);
    b.add(tint(rib, (_x, y) => y > 0.025 && y < 0.105 && Math.sin(y * 500) > 0.3 ? 0.6 : 1), c.m("grip", "rubber.grip"));
    b.add(lathe([[0, 0], [98e-4, 0], [0.0125, 0.012], [0.02, 0.026], [0, 0.026]], 14, 40), hl, { p: [0, 0.29, 0] });
    const cy = 0.316;
    b.add(rbox(0.118, 0.014, 0.05, 5e-3), hl, { p: [0, cy, 0] });
    for (const s of [-1, 1]) b.add(rbox(0.118, 0.018, 5e-3, 2e-3), hl, { p: [0, cy + 0.012, s * 0.0245] });
    const fy = cy + 6e-3 + 0.03;
    const blk = rboxN(0.112, 0.06, 0.042, 9e-3, 12, 6, 4);
    b.add(pores(blk, c.seed, 0.28), foam, { p: [0, fy, -3e-3] });
    b.add(pores(rboxN(0.104, 0.05, 8e-3, 3e-3, 10, 5, 1), c.seed + 5, 0.35), pad, { p: [0, fy + 2e-3, 0.0195] });
    b.mark("face", [0, fy + 2e-3, 0.024], aim([0, 0, 1]));
    b.mark("tip", [0, fy + 0.03, 0]);
    return;
  }
  if (v === "scrubber") {
    b.add(pores(rboxN(0.12, 9e-3, 0.075, 3e-3, 6, 1, 4), c.seed + 3, 0.35), pad, { p: [0, 45e-4, 0] });
    b.add(pores(rboxN(0.124, 0.036, 0.079, 9e-3, 14, 4, 9), c.seed), foam, { p: [0, 8e-3 + 0.018, 0] });
    const hl = c.m("handle");
    b.add(rbox(0.114, 0.012, 0.07, 55e-4), hl, { p: [0, 0.047, 0] });
    const dome = lathe([[0, 0], [0.04, 0], [0.0415, 6e-3], [0.037, 0.02], [0.025, 0.032], [0.01, 0.037], [0, 0.0375]], 22, 40).scale(1.2, 1, 0.78);
    b.add(dome, hl, { p: [0, 0.051, 0] });
    const waist = lathe([[0.0395, 4e-3], [0.0425, 6e-3], [0.0425, 0.015], [0.039, 0.018], [0.0395, 4e-3]], 22, 40).scale(1.2, 1, 0.78);
    b.add(tint(waist, (x, _y, z) => Math.sin(Math.atan2(z, x) * 18) > 0.4 ? 0.7 : 1), c.m("grip"), { p: [0, 0.051, 0] });
    b.mark("grip", [0, 0.075, 0], gripRot([1, 0, 0], [0, -1, 0]));
    b.mark("face", [0, 0, 0], aim([0, -1, 0]));
    return;
  }
  b.add(pores(rboxN(0.1, 0.03, 0.068, 6e-3, 14, 4, 10), c.seed), foam, { p: [0, 0.015, 0] });
  b.add(pores(rboxN(0.094, 9e-3, 0.062, 28e-4, 6, 1, 4), c.seed + 5, 0.35), pad, { p: [0, 0.0345, 0] });
  b.mark("grip", [0, 0.02, 0], gripRot([1, 0, 0], [0, -1, 0]));
  b.mark("face", [0, 0.039, 0], aim([0, 1, 0]));
}
function trailingHose(b, path, r, look, coupling, flat = 0, seam = false) {
  const g = r * (1 - flat);
  const cr = r * (flat > 0 ? 1.15 : 1.35);
  const pts = path.map(([x, y, z], i) => [x, flat === 0 && i === path.length - 1 ? cr : y < 0 ? g : y, z]);
  if (flat > 0) {
    const y0 = pts[0][1];
    const curve = (t) => {
      const i = Math.min(pts.length - 2, Math.floor(t * (pts.length - 1)));
      const f = t * (pts.length - 1) - i;
      const y = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f;
      return Math.min(1, Math.max(0, 1 - (y - g) / Math.max(1e-6, y0 - g)));
    };
    const hg = sweep(pts, (t) => {
      const k = Math.pow(curve(t), 1.5);
      return [r * (1 - flat * k), r * (1 + 0.55 * flat * k)];
    }, { seg: 72, radial: 16, caps: true, up: [0, 1, 0] });
    if (seam) tint(hg, (_x, y) => y > 2 * g - g * 0.15 && y < 2 * g + r * 0.8 ? 0.32 : 1);
    b.add(hg, look);
  } else {
    cable(b, { pts, r, look });
  }
  const e = pts[pts.length - 1];
  const p = pts[pts.length - 2];
  const l = Math.hypot(e[0] - p[0], e[2] - p[2]);
  const dir = [(e[0] - p[0]) / l, 0, (e[2] - p[2]) / l];
  const cy = cr;
  b.add(latheZ([[0, 0], [cr, 0], [cr, r * 2.2], [cr * 0.82, r * 2.6], [0, r * 2.6]], 14), coupling, { p: [e[0] - dir[0] * r * 0.5, cy, e[2] - dir[2] * r * 0.5], r: aim(dir) });
  if (flat > 0) {
    for (const k of [-1, 1]) b.add(rbox(r * 0.5, r * 0.5, r * 1.4, r * 0.15), coupling, { p: [e[0] + dir[0] * r * 0.8 + dir[2] * k * cr, cy, e[2] + dir[2] * r * 0.8 - dir[0] * k * cr], r: aim(dir) });
    b.add(torus(cr * 0.95, r * 0.18, 6, 16), coupling, { p: [e[0] - dir[0] * r * 0.4, cy, e[2] - dir[2] * r * 0.4], r: aim(dir) });
  } else {
    b.add(latheZ([[r * 1.08, 0], [r * 1.18, r * 0.2], [r * 1.18, r * 1.4], [r * 1.08, r * 1.6], [r * 1.08, 0]], 12), coupling, { p: [e[0] - dir[0] * r * 1.9, cy, e[2] - dir[2] * r * 1.9], r: aim(dir) });
  }
  b.mark("hoseEnd", [e[0] + dir[0] * r * 2.1, cy, e[2] + dir[2] * r * 2.1], aim(dir));
}
function fadeAlongZ(g, len, k = 1.4) {
  const pos = g.getAttribute("position");
  const col = new Float32Array(pos.count * 4);
  for (let i = 0; i < pos.count; i++) {
    const z = Math.max(0, pos.getZ(i)) / len;
    col.set([1, 1, 1, Math.max(0, 1 - Math.pow(z, k)) * (z < 0.08 ? 0.6 + 5 * z : 1)], i * 4);
  }
  g.deleteAttribute("color");
  g.setAttribute("color", new BufferAttribute(col, 4));
  return g;
}
let beamMatCache;
function beamMat() {
  if (!beamMatCache) {
    beamMatCache = new MeshStandardMaterial({ color: 16773572, emissive: 16769696, emissiveIntensity: 0.9, roughness: 1, transparent: true, opacity: 0.28, depthWrite: false, vertexColors: true, side: DoubleSide });
  }
  return beamMatCache;
}
let sprayMatCache;
function sprayMat() {
  if (!sprayMatCache) {
    sprayMatCache = new MeshStandardMaterial({ color: 13496063, emissive: 6135748, emissiveIntensity: 0.35, roughness: 0.1, transparent: true, opacity: 0.4, depthWrite: false, vertexColors: true, side: DoubleSide });
  }
  return sprayMatCache;
}
function sprayCone(b, p, len, r, seed = 5) {
  const s = b.part("spray", { p });
  const geos = [latheZ([[2e-3, 0], [r * 0.35, len * 0.25], [r * 0.75, len * 0.65], [r, len]], 18, 0)];
  geos.push(latheZ([[15e-4, 0], [r * 0.16, len * 0.25], [r * 0.32, len * 0.6], [r * 0.38, len * 0.8], [0, len * 0.86]], 12, 0));
  const rnd = rng(seed);
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * TAU + rnd();
    const k = 0.25 + 0.6 * rnd();
    const L = len * (0.75 + 0.35 * rnd());
    geos.push(rod([0, 0, 0], [Math.cos(a) * r * k, Math.sin(a) * r * k, L], 12e-4, r * 0.05, 6));
  }
  const env = (t) => t < 0.25 ? 0.35 * (t / 0.25) : t < 0.65 ? 0.35 + 0.4 * (t - 0.25) / 0.4 : 0.75 + 0.25 * (Math.min(t, 1.2) - 0.65) / 0.35;
  for (let i = 0; i < 34; i++) {
    const t = 0.2 + 0.78 * rnd();
    const a = rnd() * TAU;
    const rr = r * env(t) * Math.sqrt(rnd()) * 0.95;
    geos.push(sphere(2e-3 + 3e-3 * rnd(), 6, 4).translate(Math.cos(a) * rr, Math.sin(a) * rr, len * t));
  }
  const g = fadeAlongZ(merge(geos, false), len * 1.22);
  for (const x of geos) x.dispose();
  const m = s.mesh("sprayFx", g, sprayMat());
  m.castShadow = false;
  m.receiveShadow = false;
}
function buildNozzle(c) {
  const b = c.b;
  const v = c.variant;
  const brass = c.m("metal");
  if (v === "fire") {
    const H2 = 0.14;
    const hose = c.m("hose", "fabric.light");
    const ny = yAlong(b, [0, H2, -0.05], [0, 0, 1]);
    const tip = nozzleTip(ny, { type: "fireHose", look: brass, accent: c.m("grip"), size: 1.1, anchors: false });
    b.add(torus(0.033, 5e-3, 8, 24), "metal.chrome", { p: [0, H2, -0.048] });
    b.add(latheZ([[0, 0], [0.036, 0], [0.036, 0.03], [0.03, 0.035], [0, 0.035]], 18), brass, { p: [0, H2, -0.085] });
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * TAU;
      b.add(rbox(8e-3, 0.012, 0.03, 2e-3), brass, { p: [Math.cos(a) * 0.038, H2 + Math.sin(a) * 0.038, -0.07], r: [0, 0, a] });
    }
    b.add(rbox(0.036, 0.036, 0.06, 9e-3), c.m("body", "paint.primary"), { p: [0, H2 - 0.032, -0.012] });
    handle(b.at({ p: [0, H2 - 0.04, -0.012] }), { type: "pistol", len: 0.125, r: 0.027, rake: 0.2, look: c.m("body", "paint.primary"), accent: c.m("grip") });
    const bale = b.part("trigger", { p: [0, H2, 0.03] });
    bale.add(sweep([[-0.03, 0, 0], [-0.034, 0.03, -0.02], [0, 0.045, -0.06], [0.034, 0.03, -0.02], [0.03, 0, 0]], 65e-4, { seg: 22, radial: 8, caps: "round" }), "metal.chrome");
    bale.add(sweep([[-0.012, 0.043, -0.05], [0, 0.046, -0.06], [0.012, 0.043, -0.05]], 95e-4, { seg: 8, radial: 8, caps: "round" }), c.m("body", "paint.primary"));
    const tz2 = -0.05 + tip[1];
    b.mark("tip", [0, H2, tz2]);
    b.mark("aim", [0, H2, tz2]);
    sprayCone(b, [0, H2, tz2], 0.45, 0.04);
    trailingHose(b, [[0, H2, -0.078], [0, H2 - 4e-3, -0.15], [6e-3, H2 * 0.62, -0.26], [0.03, -1, -0.38], [0.15, -1, -0.56], [0.2, -1, -0.78], [0.1, -1, -0.98], [-0.06, -1, -1.1]], 0.034, hose, brass, 0.35, true);
    return;
  }
  if (v === "fuel") {
    const H2 = 0.13;
    const body2 = c.m("body", "metal.brushed");
    const boot = c.m("grip", "plastic.secondary");
    b.add(plateYZ([[-0.07, H2 + 0.03], [-0.07, H2 - 0.01], [0.02, H2 - 0.025], [0.04, H2 - 0.012], [0.04, H2 + 0.012], [0, H2 + 0.03]], 0.034, [0.01, 0.01, 0.01, 8e-3, 8e-3, 0.012]), body2);
    b.add(plateYZ([[-0.065, H2 + 0.028], [-0.02, H2 + 0.032], [0.02, H2 + 0.022], [0.02, H2 + 8e-3], [-0.06, H2 + 0.012]], 0.038, 6e-3), boot);
    b.add(sweep([[0, H2, 0.035], [0, H2 - 8e-3, 0.1], [0, H2 - 0.035, 0.17]], 0.0105, { seg: 12, radial: 12, caps: false }), c.m("metal", "metal.steel"));
    b.add(torus(0.0115, 25e-4, 6, 14), c.m("metal", "metal.steel"), { p: [0, H2 - 7e-3, 0.08] });
    b.add(cyl(95e-4, 6e-4, 12).rotateX(PI / 2), "ink", { p: [0, H2 - 0.035, 0.1702], r: aim([0, -0.4, 1]) });
    b.add(sweep([[0, H2 - 0.018, 0.025], [0, H2 - 0.075, 0.02], [0, H2 - 0.085, -0.05], [0, H2 - 0.02, -0.065]], 5e-3, { seg: 18, radial: 8, caps: true }), body2);
    const lever = b.part("trigger", { p: [0, H2 - 0.02, 0.015] });
    lever.add(plateYZ([[4e-3, 0], [-4e-3, 2e-3], [-0.065, -0.03], [-0.062, -0.042], [4e-3, -0.01]], 0.02, 3e-3), "paint.dark");
    const tipP = [0, H2 - 0.036, 0.172];
    b.mark("tip", tipP);
    b.mark("aim", tipP, aim([0, -0.4, 1]));
    b.mark("grip", [0, H2 - 0.04, -0.03], gripRot([0, 1, 0], [0, 0, 1]));
    const hy = H2 + 8e-3;
    b.add(latheZ([[0, 0], [0.0145, 0], [0.0155, 4e-3], [0.0155, 0.014], [0.0125, 0.018], [0.0125, 0.026], [0.0145, 0.028], [0.0145, 0.036], [0, 0.036]], 16), c.m("metal", "metal.steel"), { p: [0, hy, -0.102] });
    const relief = latheZ([[0, 0], [0.0128, 0], [0.0148, 4e-3], [0.0142, 0.03], [0.0128, 0.05], [0, 0.05]], 14, 40);
    b.add(tint(relief, (_x, _y, z) => z > 6e-3 && z < 0.046 && Math.sin(z * 520) > 0.4 ? 0.65 : 1), "rubber.black", { p: [0, hy, -0.15] });
    trailingHose(b, [[0, hy, -0.14], [0, hy + 4e-3, -0.2], [8e-3, hy * 0.6, -0.29], [0.03, -1, -0.38], [0.11, -1, -0.5], [0.12, -1, -0.66], [0.03, -1, -0.8], [-0.06, -1, -0.88]], 0.012, c.m("hose", "rubber.black"), c.m("metal", "metal.steel"));
    return;
  }
  const lance = v === "lance";
  const H = 0.15;
  const S = 1.3;
  const gb0 = b;
  const g = b.at({ s: S });
  const body = c.m("body", lance ? "plastic.dark" : "plastic.primary");
  const accent = c.m("accent");
  const metal = c.m("metal", lance ? "metal.steel" : "metal.brass");
  g.add(latheZ([[0, 0], [0.018, 0], [0.02, 0.02], [0.018, 0.08], [0.014, 0.11], [0, 0.11]], 18), body, { p: [0, H, -0.05] });
  handle(g.at({ p: [0, H - 8e-3, -0.035] }), { type: "pistol", len: 0.105, r: 0.017, rake: 0.3, look: body, accent: c.m("grip") });
  const gb = [0, H - 8e-3 - Math.cos(0.3) * 0.105, -0.035 - Math.sin(0.3) * 0.105];
  const tr = g.part("trigger", { p: [0, H - 0.016, 0.03] });
  tr.add(plateYZ([[6e-3, 0], [-4e-3, 1e-3], [-0.03, -0.09], [-0.02, -0.095], [8e-3, -0.01]], 0.019, 4e-3), accent);
  g.add(sweep([[0, H - 0.012, 0.05], [0, H - 0.05, 0.06], [0, H - 0.09, 0.044], [0, gb[1] + 8e-3, gb[2] + 0.036], [0, gb[1] + 0.012, gb[2] + 0.012]], (t) => [62e-4 + 2e-3 * Math.pow(2 * t - 1, 2), 95e-4], { seg: 20, radial: 10, caps: "round", up: [1, 0, 0] }), lance ? c.m("guard", "paint.primary") : body);
  let tz;
  if (lance) {
    g.add(rod([0, H, 0.055], [0, H, 0.58], 75e-4, 75e-4, 12), "metal.steel");
    g.add(latheZ([[0, 0], [0.013, 0], [0.013, 0.04], [8e-3, 0.05], [0, 0.05]], 14), body, { p: [0, H, 0.055] });
    for (const z of [0.2, 0.4]) g.add(latheZ([[7e-3, 0], [0.0102, 3e-3], [0.0102, 0.012], [7e-3, 0.015], [7e-3, 0]], 12), accent, { p: [0, H, z] });
    g.add(latheZ([[0, 0], [98e-4, 0], [98e-4, 0.028], [75e-4, 0.036], [4e-3, 0.038], [0, 0.038]], 14), accent, { p: [0, H, 0.572] });
    g.add(cyl(22e-4, 8e-4, 8).rotateX(PI / 2), "ink", { p: [0, H, 0.6102] });
    tz = 0.61;
  } else {
    const dialG = latheZ([[0, 0], [0.024, 0], [0.0255, 3e-3], [0.0258, 0.012], [0.0255, 0.02], [0.022, 0.024], [0.016, 0.0245], [0.015, 0.0225], [0, 0.0225]], 32, 40);
    g.add(tint(dialG, (x, y, z) => z > 2e-3 && z < 0.021 && Math.cos(Math.atan2(y, x) * 16) > 0.55 ? 0.72 : 1), accent, { p: [0, H, 0.055] });
    g.add(cyl(0.0145, 8e-4, 18).rotateX(PI / 2), "metal.chrome", { p: [0, H, 0.0776] });
    for (let i = 0; i < 7; i++) {
      const a = i / 7 * TAU;
      const rr = i === 0 ? 0 : 85e-4;
      g.add(cyl(16e-4, 6e-4, 8).rotateX(PI / 2), "ink", { p: [Math.cos(a) * rr, H + Math.sin(a) * rr, 0.0782] });
    }
    g.add(box(16e-4, 6e-3, 12e-4), "paint.white", { p: [0, H + 0.0205, 0.0796] });
    tz = 0.08;
  }
  g.mark("tip", [0, H, tz]);
  g.mark("aim", [0, H, tz]);
  sprayCone(g, [0, H, tz], lance ? 0.32 : 0.3, lance ? 0.05 : 0.07, c.seed);
  g.add(lathe([[0, 0], [0.012, 0], [0.012, 0.022], [0, 0.022]], 14, 40), metal, { p: [gb[0], gb[1] - 0.012, gb[2]] });
  const hs = [gb[0] * S, (gb[1] - 0.01) * S, gb[2] * S];
  const ga = [0, -Math.cos(0.3), -Math.sin(0.3)];
  const hr = lance ? 85e-4 : 0.0143;
  const lead = [hs[0] + ga[0] * 0.022, Math.max(hr * 1.6, hs[1] + ga[1] * 0.022), hs[2] + ga[2] * 0.022];
  const path = lance ? [hs, lead, [4e-3, -1, hs[2] - 0.07], [0.04, -1, hs[2] - 0.2], [0.12, -1, hs[2] - 0.34], [0.1, -1, hs[2] - 0.5], [0, -1, hs[2] - 0.62], [-0.1, -1, hs[2] - 0.68]] : [hs, lead, [4e-3, -1, hs[2] - 0.08], [0.03, -1, hs[2] - 0.22], [0.1, -1, hs[2] - 0.38], [0.08, -1, hs[2] - 0.54], [-0.02, -1, hs[2] - 0.64], [-0.1, -1, hs[2] - 0.7]];
  trailingHose(gb0, path, hr, c.m("hose", lance ? "rubber.black" : "plastic.secondary"), metal);
}
function buildExtinguisher(c) {
  const b = c.b;
  const co2 = c.variant === "co2";
  const red = c.overridden("body") ? c.m("body") : M(13772830, "gloss");
  const dark = c.m("trim");
  const h = co2 ? 0.56 : 0.42;
  const r = co2 ? 0.06 : 0.084;
  const prof = co2 ? [[0.9, 0], [1, 0.03, 1], [1, 0.86, 1], [0.86, 0.95], [0.5, 0.99], [0.3, 1]] : [[0.9, 0], [1, 0.03, 1], [1, 0.84, 1], [0.92, 0.93], [0.58, 0.985], [0.3, 1]];
  vessel(b, { profile: prof, h, r, look: red, solid: true, anchors: false });
  b.add(lathe([[0, 0], [r * 1.02, 0], [r * 1.03, 4e-3], [r * 1.03, 0.028], [r * 0.99, 0.032], [0, 0.032]], 32, 40), dark);
  const ly = co2 ? 0.16 : 0.12;
  b.add(band(r + 9e-4, ly, ly + 0.17, 2, 16), "paper.white");
  if (co2) b.add(band(r + 18e-4, ly + 0.12, ly + 0.165, 2, 16), c.m("band", "paint.dark"));
  else b.add(band(r + 18e-4, 0.26, 0.28, 2, 16), c.m("band", "paint.accent"));
  for (let i = 0; i < 4; i++) b.add(band(r + 16e-4, ly + 0.04 + i * 0.02, ly + 0.046 + i * 0.02, 1.4, 10), "ink");
  if (co2) {
    b.add(lathe([[r * 1.004, h * 0.8], [r * 1.008, h * 0.802], [r * 1.008, h * 0.858], [r * 1.004, h * 0.86]], 28, 40), "paint.dark");
  }
  const top = h;
  b.add(lathe([[0.02, 0], [0.022, 2e-3], [0.022, 0.018], [0.018, 0.02]], 16, 40), "metal.brass", { p: [0, top - 2e-3, 0] });
  b.add(rbox(0.032, 0.05, 0.05, 6e-3), "metal.chrome", { p: [0, top + 0.04, 0] });
  b.add(plateYZ([[0.02, top + 0.03], [0.02, top + 0.05], [-0.11, top + 0.036], [-0.12, top + 0.024], [-0.04, top + 0.026]], 0.024, [4e-3, 6e-3, 8e-3, 8e-3, 0.01]), dark);
  b.mark("grip", [0, top + 0.03, -0.075], gripRot([0, 0, 1], [0, -1, 0]));
  const lever = b.part("lever", { p: [0, top + 0.062, 0.02] });
  lever.add(plateYZ([[6e-3, -4e-3], [4e-3, 8e-3], [-0.12, 0.03], [-0.128, 0.02], [-0.02, -4e-3]], 0.022, [4e-3, 4e-3, 8e-3, 8e-3, 8e-3]), dark);
  const tag = c.overridden("tag") ? c.m("tag") : M(15975956, "plastic");
  const pin = b.part("pin", { p: [0, top + 0.054, -0.012] });
  pin.add(rod([-0.024, 0, 0], [0.03, 0, 0], 22e-4, 22e-4, 8), "metal.steel");
  pin.add(torus(0.014, 25e-4, 6, 22).rotateY(PI / 2), "metal.steel", { p: [0.03, 0, -0.014] });
  pin.add(sweep([[0.03, -3e-3, -0.026], [0.03, -0.012, -0.03], [0.03, -0.02, -0.03]], 9e-4, { seg: 6, radial: 5 }), "plastic.white");
  pin.add(rbox(4e-3, 0.026, 0.02, 2e-3), tag, { p: [0.03, -0.034, -0.03] });
  if (!co2) {
    const g = dial(b.at({ p: [0, top + 0.046, 0.026] }), { r: 0.015, look: "paint.white", rim: "metal.chrome", needle: "paint.dark", ticks: 4, zones: [[0, 0.3, "glow.bad"], [0.3, 0.75, "glow.ok"], [0.75, 1, "glow.bad"]], name: "gaugeNeedle" });
    g.p.g.rotation.z = dialAngle(0.55);
    b.mark("gauge", [0, top + 0.046, 0.028]);
  } else {
    b.add(cyl(7e-3, 6e-3, 12).rotateX(PI / 2), "metal.brass", { p: [0, top + 0.03, 0.028] });
    b.mark("gauge", [0, top + 0.03, 0.031]);
  }
  const hx = r + (co2 ? 0.01 : 0.018);
  if (co2) {
    const hornTop = 0.37;
    const hornLen = 0.28;
    const hz = 0.035;
    const hxh = r + 0.044;
    cable(b, { pts: [[0.016, top + 0.03, 0], [0.045, top + 0.022, 8e-3], [hxh, top - 0.035, hz], [hxh, hornTop + 0.075, hz], [hxh, hornTop + 0.04, hz]], r: 85e-4, look: "rubber.black" });
    b.add(lathe([[0.012, 0], [0.013, 4e-3], [0.013, 0.04], [0.011, 0.044]], 14, 40), "metal.chrome", { p: [hxh, hornTop, hz] });
    const hg = lathe([[0, 0], [0.017, 0], [0.019, 6e-3], [0.018, 0.06], [0.015, 0.068], [0, 0.068]], 14, 40);
    b.add(tint(hg, (_x, y) => y > 0.01 && y < 0.058 && Math.sin(y * 500) > 0.3 ? 0.6 : 1), "rubber.grip", { p: [hxh, hornTop - 0.066, hz] });
    b.add(lathe([[0, 0], [0.042, 0], [0.045, 4e-3], [0.044, 0.012], [0.03, 0.08], [0.017, 0.2], [0.012, hornLen - 0.068], [0, hornLen - 0.068]], 22, 40), "plastic.dark", { p: [hxh, hornTop - hornLen, hz] });
    b.add(cyl(0.039, 1e-3, 22), "ink", { p: [hxh, hornTop - hornLen + 3e-3, hz] });
    const by = hornTop - 0.11;
    const hornR = 0.03 + (0.017 - 0.03) * (by - (hornTop - hornLen + 0.08)) / 0.12;
    const bx0 = Math.sqrt(r * r - (hz * 0.6) ** 2) - 4e-3;
    const bx1 = hxh - hornR;
    b.add(rbox(bx1 - bx0 + 4e-3, 0.016, 0.022, 4e-3), dark, { p: [(bx0 + bx1) / 2, by, hz * 0.6] });
    b.add(torus(hornR + 25e-4, 3e-3, 6, 22).rotateX(PI / 2), dark, { p: [hxh, by, hz] });
    b.add(lathe([[r * 1.002, 0], [r * 1.012, 1e-3], [r * 1.012, 0.017], [r * 1.002, 0.018]], 32, 40), dark, { p: [0, by - 9e-3, 0] });
    const tp2 = [hxh, hornTop - hornLen, hz];
    b.mark("tip", tp2);
    b.mark("horn", tp2);
    b.mark("aim", tp2, aim([0, -1, 0]));
    return;
  }
  const hoseEnd = [hx, 0.2, 0.02];
  cable(b, { pts: [[0.016, top + 0.03, 0], [0.05, top + 0.02, 0.01], [hx, top - 0.06, 0.02], [hx + 2e-3, (top + hoseEnd[1]) / 2, 0.024], hoseEnd], r: 75e-4, look: "rubber.black" });
  const cy = hoseEnd[1] - 0.05;
  b.add(lathe([[r * 1.002, 0], [r * 1.012, 1e-3], [r * 1.012, 0.019], [r * 1.002, 0.02]], 32, 40), dark, { p: [0, cy - 0.01, 0] });
  b.add(rbox(hx - r + 2e-3, 0.018, 0.016, 4e-3), dark, { p: [(hx + r) / 2 - 6e-3, cy, 0.02] });
  b.add(torus(0.0155, 28e-4, 6, 20).rotateX(PI / 2), dark, { p: [hx, cy, 0.02] });
  const nb = yAlong(b, hoseEnd, [0, -1, 0]);
  const tip = nozzleTip(nb, { type: "hose", look: "plastic.dark", accent: "metal.chrome", size: 1.05, anchors: false });
  const tp = [hoseEnd[0], hoseEnd[1] - tip[1], hoseEnd[2]];
  b.mark("tip", tp);
  b.mark("horn", tp);
  b.mark("aim", tp, aim([0, -1, 0]));
}
const GRAB_PIVOT = 0.77;
const GRAB_CLOSE = Math.atan2(0.0248, 0.171);
function buildGrabber(c) {
  const b = c.b;
  const body = c.m("body");
  const grip = c.m("grip");
  const pad = c.m("pad");
  const metal = c.m("metal");
  const hy = 0.17;
  b.add(rbox(0.042, 0.072, 0.066, 0.014), body, { p: [0, hy + 0.012, -6e-3] });
  b.add(lathe([[0.0165, 0], [0.022, 6e-3], [0.022, 0.034], [0.0165, 0.042]], 16, 40), body, { p: [0, hy + 0.04, 0] });
  handle(b.at({ p: [0, hy - 0.012, -0.016] }), { type: "pistol", len: 0.13, r: 0.0195, rake: 0.3, look: body, accent: grip });
  const gb = [0, hy - 0.012 - Math.cos(0.3) * 0.13, -0.016 - Math.sin(0.3) * 0.13];
  b.add(sweep([[0, hy - 0.016, 0.026], [0, hy - 0.045, 0.048], [0, hy - 0.09, 0.04], [0, gb[1] + 0.012, gb[2] + 0.04], [0, gb[1] + 0.014, gb[2] + 0.014]], (t) => [65e-4 + 2e-3 * Math.pow(2 * t - 1, 2), 95e-4], { seg: 20, radial: 10, caps: "round", up: [1, 0, 0] }), body);
  const tr = b.part("trigger", { p: [0, hy - 0.016, 0.016] });
  tr.add(plateYZ([[8e-3, 0], [-8e-3, 0], [-0.012, -0.03], [-8e-3, -0.068], [0, -0.074], [6e-3, -0.056], [3e-3, -0.028]], 0.016, [3e-3, 3e-3, 0.01, 7e-3, 5e-3, 8e-3, 0.01]), c.m("accent"));
  b.mark("trigger", [0, hy - 0.05, 0.016]);
  b.add(rod([0, hy + 0.05, 0], [0, GRAB_PIVOT - 0.04, 0], 0.016, 0.016, 16), metal);
  for (const fy of [hy + 0.078, GRAB_PIVOT - 0.08]) b.add(lathe([[0.0158, 0], [0.0185, 3e-3], [0.0185, 0.022], [0.0158, 0.025], [0.0158, 0]], 16, 40), body, { p: [0, fy, 0] });
  b.add(rod([0, hy + 0.07, -0.0205], [0, GRAB_PIVOT - 0.06, -0.0205], 22e-4, 22e-4, 6), "metal.steel");
  for (const fy of [0.36, 0.58]) b.add(lathe([[0.0158, -6e-3], [0.0178, -5e-3], [0.0178, 5e-3], [0.0158, 6e-3], [0.0158, -6e-3]], 16, 40).scale(1, 1, 1.18).translate(0, 0, -28e-4), body, { p: [0, fy, 0] });
  b.add(lathe([[0.0175, 0], [0.022, 8e-3], [0.022, 0.024], [0, 0.026]], 16, 40), body, { p: [0, GRAB_PIVOT - 0.056, 0] });
  b.add(rbox(0.062, 0.058, 0.034, 0.012), body, { p: [0, GRAB_PIVOT - 0.014, 0] });
  for (const s of [-1, 1]) for (const z of [-1, 1]) b.add(lathe([[0, 0], [42e-4, 0], [38e-4, 18e-4], [0, 22e-4]], 10, 50).rotateX(z * PI / 2), "metal.chrome", { p: [s * 7e-3, GRAB_PIVOT, z * 0.0168] });
  for (const s of [-1, 1]) {
    const jaw = b.part(s > 0 ? "jawR" : "jawL", { p: [s * 7e-3, GRAB_PIVOT, 0] });
    jaw.add(sweep([[0, -0.01, 0], [s * 0.02, 0.038, 0], [s * 0.036, 0.092, 0], [s * 0.034, 0.142, 0]], (t) => [0.0135 * (1 - 0.15 * t), 68e-4], { seg: 16, radial: 10, caps: "round", up: [0, 0, 1] }), body);
    const cup = lathe([[0, 0], [0.0294, 0], [0.0306, 42e-4], [0.03, 0.0102], [0.0252, 0.0126], [0.012, 0.0102], [0, 96e-4]], 20, 40);
    const face = (g) => g.rotateZ(s > 0 ? PI / 2 : -PI / 2);
    jaw.add(face(tint(cup, (_x, y) => y > 0.0105 ? 0.75 : 1)), pad, { p: [s * 0.03, 0.142, 0] });
    jaw.add(face(lathe([[0, 0], [0.016, 0], [0.016, 5e-3], [0, 55e-4]], 14, 40)), body, { p: [s * 0.0338, 0.142, 0] });
  }
  b.mark("jaw", [0, GRAB_PIVOT + 0.142, 0]);
  b.mark("tip", [0, GRAB_PIVOT + 0.173, 0]);
}
let smokeMatCache;
function smokeMat() {
  if (!smokeMatCache) {
    smokeMatCache = new MeshStandardMaterial({ color: 15460578, emissive: 3815734, roughness: 1, transparent: true, opacity: 0.6, depthWrite: false, vertexColors: true });
  }
  return smokeMatCache;
}
function buildSmoker(c) {
  const b = c.b;
  const steel = c.m("can");
  const wood = c.m("wood");
  const leather = c.m("bellows");
  const dark = c.m("guard");
  const R = 0.05;
  const H = 0.17;
  b.add(lathe([[0, 0], [R * 0.96, 0], [R, 4e-3], [R, H], [R * 0.95, H + 2e-3], [0, H + 2e-3]], 18, 40), steel);
  const hz = -R - 55e-4;
  const hyy = H + 3e-3;
  const lid = b.part("lid", { p: [0, hyy, hz] });
  const lo = (p) => [p[0], p[1] - hyy + H, p[2] - hz];
  lid.add(lathe([[R + 16e-4, -0.012], [R + 26e-4, -0.0115], [R + 26e-4, 0.012], [0.034, 0.045], [0.015, 0.064], [0, 0.066], [0, -0.012]], 18, 40), steel, { p: lo([0, 0, 0]) });
  lid.add(torus(R + 26e-4, 18e-4, 3, 18).rotateX(PI / 2), steel, { p: lo([0, -0.011, 0]) });
  lid.add(sweep([[0, 0.058, 0], [0, 0.082, 0.012], [0, 0.098, 0.045], [0, 0.098, 0.07]], (t) => 0.0125 - 4e-3 * t, { seg: 10, radial: 8, caps: false }), steel, { p: lo([0, 0, 0]) });
  lid.add(torus(85e-4, 18e-4, 4, 12), steel, { p: lo([0, 0.098, 0.07]) });
  lid.add(cyl(8e-3, 6e-4, 12).rotateX(PI / 2), "ink", { p: lo([0, 0.098, 0.0695]) });
  lid.add(box(0.026, 0.012, 16e-4), dark, { p: [0, 6e-3, 35e-4] });
  b.add(rod([-0.015, hyy, hz], [0.015, hyy, hz], 34e-4, 34e-4, 8), dark);
  b.add(box(0.026, 0.014, 16e-4), dark, { p: [0, H - 6e-3, -R - 12e-4] });
  for (const x of [-8e-3, 8e-3]) b.add(sphere(18e-4, 6, 4), "metal.chrome", { p: [x, H - 8e-3, -R - 2e-3] });
  const tipP = [0, H + 0.098, 0.072];
  b.mark("spout", tipP, aim([0, 0, 1]));
  const gr = R + 8e-3;
  for (const y of [0.03, 0.15]) b.add(torus(gr, 28e-4, 4, 16).rotateX(PI / 2), dark, { p: [0, y, 0] });
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * TAU;
    if (Math.abs(Math.sin(a)) < 0.3 && Math.cos(a) < 0) continue;
    b.add(rod([Math.sin(a) * gr, 0.025, Math.cos(a) * gr], [Math.sin(a) * gr, 0.155, Math.cos(a) * gr], 26e-4, 26e-4, 5), dark);
  }
  for (const a of [PI / 2, -PI / 2]) b.add(box(0.01, 6e-3, 6e-3), dark, { p: [Math.sin(a) * (R + 4e-3), 0.15, 0] });
  const fz = -R - 0.026;
  const bw = 0.075;
  b.add(rbox(bw, 0.16, 8e-3, 4e-3), wood, { p: [0, 0.105, fz] });
  for (const y of [0.06, 0.15]) {
    b.add(box(0.036, 0.018, 2e-3), dark, { p: [0, y, -R - 12e-4] });
    b.add(box(0.022, 0.012, -R - 2e-3 - (fz + 4e-3) + 1e-3), dark, { p: [0, y, (fz + 4e-3 - R - 2e-3) / 2] });
    b.add(box(0.036, 0.018, 2e-3), dark, { p: [0, y, fz + 5e-3] });
    for (const x of [-0.012, 0.012]) {
      b.add(cyl(22e-4, 16e-4, 6).rotateX(PI / 2), "metal.chrome", { p: [x, y, -R - 28e-4] });
      b.add(cyl(22e-4, 16e-4, 6).rotateX(PI / 2), "metal.chrome", { p: [x, y, fz + 65e-4] });
    }
  }
  const tilt = -0.36;
  const hy0 = 0.03;
  const hz0 = fz - 8e-3;
  const back = b.at({ p: [0, hy0, hz0], r: [tilt, 0, 0] });
  back.add(rbox(bw, 0.16, 8e-3, 4e-3), wood, { p: [0, 0.075, -4e-3] });
  back.add(box(0.012, 0.11, 3e-3), dark, { p: [0, 0.08, -9e-3] });
  const sn = Math.sin(-tilt);
  const cs = Math.cos(-tilt);
  const between = (x, h, f) => {
    const zf = fz - 4e-3;
    const zb = hz0 - h * sn;
    const y = hy0 + h * (1 - f + f * cs);
    return [x, y, zf + (zb - zf) * f];
  };
  const hx = bw / 2 - 4e-3;
  const ht = 0.148;
  const uPath = (f, grow) => {
    const pts = [];
    for (let i = 0; i <= 5; i++) pts.push(between(-hx - grow, 8e-3 + (ht - 8e-3) * i / 5, f));
    for (let i = 1; i < 6; i++) pts.push(between(-hx - grow + 2 * (hx + grow) * i / 6, ht + grow, f));
    for (let i = 5; i >= 0; i--) pts.push(between(hx + grow, 8e-3 + (ht - 8e-3) * i / 5, f));
    return pts;
  };
  const inner = c.overridden("bellows") ? leather : M(8014374, "matte");
  const wedge = plateYZ([[fz - 3e-3, hy0 + 4e-3], [fz - 3e-3, hy0 + ht + 2e-3], [hz0 - ht * sn + 1e-3, hy0 + ht * cs + 2e-3], [hz0 + 1e-3, hy0 + 4e-3]], 2 * hx - 2e-3, 1e-3);
  b.add(wedge, inner);
  for (let k = 1; k <= 3; k++) {
    b.add(sweep(uPath(k / 4, 45e-4), 42e-4, { seg: 9, radial: 4, caps: "round", curve: "catmullrom" }), leather);
  }
  b.add(rod([-0.032, hy0, fz - 6e-3], [0.032, hy0, fz - 6e-3], 32e-4, 32e-4, 8), dark);
  for (const x of [-6e-3, 6e-3]) b.add(torus(52e-4, 13e-4, 4, 8).rotateY(PI / 2), "metal.steel", { p: [x, hy0, fz - 6e-3] });
  b.mark("grip", [0, 0.12, fz - 0.05], gripRot([0, 1, 0], [0, 0, 1]));
  const sm = b.part("smoke", { p: tipP });
  const n = 5;
  const geos = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const r = 0.013 + 0.034 * t;
    const cx = Math.sin(i * 2.3) * 0.012 * t;
    const cy = 4e-3 + 0.16 * Math.pow(t, 1.1);
    const cz = 8e-3 + 0.07 * Math.sqrt(t);
    geos.push(blob([r * 1.1, r * 0.85, r], { seed: c.seed + i * 7, amp: 0.16, freq: 1.4, detail: 1, smoothDeg: 90 }).translate(cx, cy, cz));
  }
  const sg = merge(geos, false);
  for (const x of geos) x.dispose();
  const pos = sg.getAttribute("position");
  const col = new Float32Array(pos.count * 4);
  for (let i = 0; i < pos.count; i++) {
    const t = Math.min(1, Math.max(0, pos.getY(i) / 0.21));
    col.set([1, 1, 1, 0.8 * (1 - 0.75 * t)], i * 4);
  }
  sg.deleteAttribute("color");
  sg.setAttribute("color", new BufferAttribute(col, 4));
  const smesh = sm.mesh("smokeFx", sg, smokeMat());
  smesh.castShadow = false;
}
function buildFlashlight(c) {
  const b = c.b;
  const v = c.variant;
  if (v === "lantern") {
    const paint = c.m("body", "paint.primary");
    const metal = c.m("metal");
    b.add(lathe([[0, 0], [0.07, 0], [0.074, 6e-3], [0.074, 0.04], [0.06, 0.062], [0.03, 0.068], [0, 0.068]], 22, 40), paint);
    b.add(lathe([[0.034, 0], [0.036, 0.012], [0.032, 0.014]], 24, 40), metal, { p: [0, 0.066, 0] });
    b.add(lathe([[0.035, 0], [0.05, 0.035], [0.052, 0.07], [0.04, 0.115], [0.034, 0.125]], 20, 30), doubleSided(c.m("glass")), { p: [0, 0.078, 0] });
    b.add(lathe([[0, 0], [85e-4, 0], [85e-4, 6e-3], [72e-4, 9e-3], [0, 95e-4]], 10, 40), metal, { p: [0.046, 0.06, 0.022] });
    b.add(rod([0, 0.073, 0.028], [0, 0.073, 0.05], 22e-4, 22e-4, 6), metal);
    const wk = latheZ([[0, 0], [78e-4, 0], [78e-4, 45e-4], [68e-4, 6e-3], [0, 6e-3]], 10, 40);
    b.add(tint(wk, (x, y) => Math.cos(Math.atan2(y, x) * 10) > 0.4 ? 0.7 : 1), metal, { p: [0, 0.073, 0.05] });
    b.add(cyl(8e-3, 0.02, 10), metal, { p: [0, 0.075, 0] });
    flame(b.at({ p: [0, 0.095, 0] }), { size: 0.04 });
    b.add(lathe([[0, 0], [0.04, 0], [0.058, 0.018], [0.05, 0.032], [0.018, 0.05], [0.015, 0.06], [0, 0.06]], 20, 40), paint, { p: [0, 0.2, 0] });
    for (let i = 0; i < 4; i++) {
      const a = i / 4 * TAU + PI / 4;
      const pts = [[Math.sin(a) * 0.04, 0.075, Math.cos(a) * 0.04], [Math.sin(a) * 0.058, 0.13, Math.cos(a) * 0.058], [Math.sin(a) * 0.044, 0.2, Math.cos(a) * 0.044]];
      b.add(sweep(pts, 2e-3, { seg: 10, radial: 5, caps: true }), metal);
    }
    for (const s of [-1, 1]) {
      b.add(sweep([[s * 0.064, 0.036, 0], [s * 0.069, 0.13, 0], [s * 0.05, 0.212, 0]], 45e-4, { seg: 12, radial: 8, caps: true }), paint);
      b.add(lathe([[0, 0], [75e-4, 0], [75e-4, 7e-3], [5e-3, 0.01], [0, 0.01]], 8, 40), paint, { p: [s * 0.0655, 0.049, 0] });
      b.add(lathe([[0, 0], [68e-4, 0], [68e-4, 8e-3], [0, 9e-3]], 8, 40), metal, { p: [s * 0.0505, 0.204, 0], r: [0, 0, s * 0.35] });
    }
    wireBail(b.at({ p: [0, 0.25, 0] }), 0.1, 0.08, 25e-4, metal, c.m("accent", "wood.mid"));
    b.mark("lens", [0, 0.13, 0]);
    b.mark("aim", [0, 0.13, 0], aim([0, 0, 1]));
    return;
  }
  if (v === "torch") {
    const wood = c.m("body", "wood.dark");
    b.add(sweep([[0, 0, 0], [2e-3, 0.2, 0], [0, 0.42, 0]], (t) => 0.017 + 6e-3 * t, { seg: 10, radial: 9, caps: ["round", true] }), wood);
    const ragProf = [[0.022, 0], [0.034, 0.01], [0.038, 0.04], [0.036, 0.07], [0.028, 0.09], [0, 0.095]];
    const ragY0 = 0.38;
    const ragWob = (y, a) => 1 + 0.08 * Math.sin(y * 180 + a * 2);
    const ragR = (y, a) => {
      let r = 0;
      for (let i = 1; i < ragProf.length; i++) {
        const [r0, y0] = ragProf[i - 1];
        const [r1, y1] = ragProf[i];
        if (y <= y1) {
          r = r0 + (r1 - r0) * Math.max(0, y - y0) / (y1 - y0);
          break;
        }
      }
      return r * ragWob(y, a);
    };
    const rag = lathe(ragProf, 12, 0);
    const p = rag.getAttribute("position");
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      const k = ragWob(y, Math.atan2(p.getZ(i), p.getX(i)));
      p.setXYZ(i, p.getX(i) * k, y, p.getZ(i) * k);
    }
    rag.computeVertexNormals();
    b.add(tint(rag, (_x, y) => y > 0.07 ? 0.45 : 1), c.m("accent", "paper.kraft"), { p: [0, ragY0, 0] });
    const cloth = c.m("cloth", "fabric.light");
    const wrap = (radius, y0, len, turns, ph) => {
      const pts = helix(1, len, turns).map(([x, y, z]) => {
        const a = Math.atan2(z, x) + ph;
        const rr = radius(y0 + y, a) + 14e-4;
        return [Math.cos(a) * rr, y0 + y, Math.sin(a) * rr];
      });
      b.add(sweep(pts, 28e-4, { seg: 40, radial: 6, caps: "round" }), cloth);
    };
    const onRag = (y, a) => ragR(y - ragY0, a);
    const onStick = (y) => 0.017 + 6e-3 * (y / 0.42);
    wrap(onRag, 0.392, 0.05, 1.6, 0);
    wrap(onRag, 0.392, 0.05, -1.6, 1.2);
    wrap(onStick, 0.35, 0.025, 3, 0);
    for (const y of [0.392, 0.45]) {
      let rmin = 1;
      for (let i = 0; i < 24; i++) rmin = Math.min(rmin, ragR(y - ragY0, i / 24 * TAU));
      b.add(torus(rmin + 15e-4, 3e-3, 6, 18).rotateX(PI / 2), "metal.iron", { p: [0, y, 0] });
    }
    const f = b.part("flame", { p: [0, 0.452, 0] });
    const drop = (r, h, curl) => {
      const g = lathe([[0, 0], [r * 0.6, h * 0.06], [r, h * 0.24], [r * 0.9, h * 0.42], [r * 0.6, h * 0.64], [r * 0.25, h * 0.86], [0, h]], 14, 0);
      return deform(g, (p2) => {
        const t = p2.y / h;
        p2.x += curl * t * t;
        p2.z += Math.sin(t * 5 + curl * 40) * r * 0.12 * t;
      });
    };
    const tongues = [];
    const lobes = [
      [0.034, 0.16, 0, 0, 0.012],
      [0.026, 0.12, 0.012, 2.1, -0.014],
      [0.026, 0.11, 0.012, 4.2, 0.016],
      [0.022, 0.09, 0.016, 1, 0.01]
    ];
    for (const [r, hh, off, az, curl] of lobes) tongues.push({ g: drop(r, hh, curl).rotateY(az).translate(Math.cos(az) * off, 0, Math.sin(az) * off), core: 0 });
    tongues.push({ g: drop(0.02, 0.09, 4e-3).translate(0, 3e-3, 0), core: 1 });
    const flameG = merge(tongues.map((x) => x.g), false);
    const fp = flameG.getAttribute("position");
    const fc = new Float32Array(fp.count * 4);
    let vi = 0;
    for (const tg of tongues) {
      const n = tg.g.getAttribute("position").count;
      for (let i = 0; i < n; i++, vi++) {
        const t = Math.min(1, Math.max(0, fp.getY(vi) / 0.16));
        const col = tg.core ? [1, 0.97 - 0.2 * t, 0.62 - 0.4 * t] : [1, 0.72 - 0.42 * t, 0.2 - 0.15 * t];
        fc.set([...col, (tg.core ? 0.9 : 0.78) * (1 - Math.pow(t, 1.6))], vi * 4);
      }
      tg.g.dispose();
    }
    flameG.deleteAttribute("color");
    flameG.setAttribute("color", new BufferAttribute(fc, 4));
    // v96: the shared fire material (not tone mapped, flickers) plus a glow halo; was a tone-mapped translucent cone
    // that read as "a pale blob with no glow" (Muse round 2 castle archery)
    fireMesh(f, "flameFx", flameG, 0.16, { haloScale: 2.8 });
    b.mark("grip", [0, 0.14, 0], gripRot([0, 1, 0], [0, 0, 1]));
    b.mark("lens", [0, 0.52, 0]);
    b.mark("aim", [0, 0.52, 0], aim([0, 1, 0]));
    return;
  }
  const body = c.m("body");
  const rub = c.m("grip");
  b.add(lathe([[0, 0], [0.0145, 0], [0.016, 3e-3], [0.016, 0.024], [0.0148, 0.026], [0, 0.026]], 20, 40), rub);
  const sleeveG = lathe([[0.0149, 0], [0.0159, 3e-3], [0.0159, 0.052], [0.0149, 0.055]], 20, 40);
  b.add(tint(sleeveG, (_x, y) => y > 8e-3 && y < 0.047 && Math.sin(y * 700) > 0.6 ? 0.72 : 1), c.m("band"), { p: [0, 0.055, 0] });
  const knurl = (_x, y) => y > 0.05 && y < 0.115 && Math.sin(y * 900) > 0.3 ? 0.7 : 1;
  b.add(tint(lathe([[0.0145, 0.024], [0.015, 0.026], [0.015, 0.135], [0.017, 0.14], [0.024, 0.172], [0.0245, 0.2], [0.021, 0.201]], 24, 40), knurl), body);
  b.add(torus(0.0235, 22e-4, 6, 24).rotateX(PI / 2), c.m("accent"), { p: [0, 0.2, 0] });
  const light = b.part("light", { p: [0, 0.182, 0] });
  const refl = lathe([[45e-4, 0], [8e-3, 28e-4], [0.011, 55e-4], [0.0138, 82e-4], [0.0165, 0.011], [0.0192, 0.0136], [0.0206, 0.015], [0, 0.0151]], 24, 20);
  light.add(tint(refl, (x, _y, z) => Math.floor(Math.hypot(x, z) / 29e-4) % 2 ? 0.7 : 1), "metal.chrome");
  light.add(lathe([[0, 0], [48e-4, 0], [42e-4, 22e-4], [25e-4, 32e-4], [0, 34e-4]], 12, 40), "plastic.white", { p: [0, 5e-4, 0] });
  const lens = b.part("lensGlow", { p: [0, 0.1985, 0] });
  lens.add(lathe([[0, 0], [0.0212, 0], [0.0212, 8e-4], [0.014, 15e-4], [0, 19e-4]], 24, 50), c.m("glass"), { p: [0, -7e-4, 0] });
  const beam = b.part("beam", { p: [0, 0.2, 0], r: [-PI / 2, 0, 0] });
  const bm = beam.mesh("beamFx", fadeAlongZ(latheZ([[0.02, 0], [0.026, 0.03], [0.042, 0.11]], 20, 0), 0.11, 0.9), beamMat());
  bm.castShadow = false;
  b.add(lathe([[0, 0], [88e-4, 0], [92e-4, 16e-4], [78e-4, 36e-4], [0, 38e-4]], 16, 40).rotateX(PI / 2).scale(1, 1.35, 1), rub, { p: [0, 0.125, 0.0138] });
  button(b.at({ p: [0, 0.125, 0.0168] }), { r: 55e-4, look: c.m("band"), base: rub, ring: false, name: "switch" });
  b.mark("grip", [0, 0.08, 0], gripRot([0, 1, 0], [0, 0, 1]));
  b.mark("lens", [0, 0.2, 0]);
  b.mark("aim", [0, 0.2, 0], aim([0, 1, 0]));
  b.mark("tip", [0, 0.2, 0]);
}
function buildCamera(c) {
  const b = c.b;
  const v = c.variant;
  if (v === "instant") {
    const shell2 = c.m("body", "plastic.white");
    const dark = c.m("trim", "plastic.dark");
    const W = 0.15;
    const H = 0.1;
    const D = 0.11;
    b.add(rbox(W, H, D, 0.02), shell2, { p: [0, H / 2, 0] });
    b.add(rbox(W + 12e-4, 0.034, D + 12e-4, 0.012), dark, { p: [0, 0.017, 0] });
    b.add(rbox(0.118, 0.056, 4e-3, 6e-3), shell2, { p: [0, 0.062, -D / 2 - 8e-4] });
    b.add(rbox(0.03, 6e-3, 5e-3, 2e-3), dark, { p: [0, 0.088, -D / 2 - 1e-3] });
    for (const s of [-1, 1]) b.add(torus(55e-4, 17e-4, 6, 12).rotateY(PI / 2), "metal.steel", { p: [s * (W / 2 + 2e-3), 0.082, -0.02] });
    const cols = ["paint.primary", "paint.accent", "paint.secondary", "fabric.denim"];
    cols.forEach((col, i) => b.add(rbox(8e-3, 0.06, 3e-3, 12e-4), col, { p: [-0.04 + i * 9e-3, 0.06, D / 2 + 8e-4] }));
    b.add(latheZ([[0, 0], [0.036, 0], [0.036, 8e-3], [0.03, 0.02], [0, 0.02]], 28), dark, { p: [0, 0.058, D / 2 - 4e-3] });
    b.add(latheZ([[0, 0], [0.018, 0], [0.018, 6e-3], [0, 6e-3]], 24), "metal.chrome", { p: [0, 0.058, D / 2 + 0.014] });
    b.add(cyl(0.014, 2e-3, 20).rotateX(PI / 2), c.m("glass"), { p: [0, 0.058, D / 2 + 0.0205] });
    b.add(cyl(0.013, 1e-3, 20).rotateX(PI / 2), "ink", { p: [0, 0.058, D / 2 + 0.018] });
    const fl2 = b.part("flash", { p: [0.045, 0.087, D / 2 - 4e-3] });
    fl2.add(rbox(0.04, 0.014, 8e-3, 3e-3), "plastic.white");
    b.add(rbox(0.032, 0.018, D + 2e-3, 7e-3), shell2, { p: [-0.048, H + 1e-3, 0] });
    for (const s of [-1, 1]) b.add(rbox(0.02, 0.011, 4e-3, 3e-3), c.m("glass"), { p: [-0.048, H + 3e-3, s * (D / 2 + 15e-4)] });
    b.mark("viewfinder", [-0.048, H + 3e-3, -D / 2 - 4e-3], aim([0, 0, 1]));
    const sh2 = b.part("shutterBtn", { p: [0.052, 0.062, D / 2] });
    sh2.add(latheZ([[0, 0], [8e-3, 0], [8e-3, 4e-3], [0, 5e-3]], 16), "plastic.primary");
    b.mark("shutter", [0.052, 0.062, D / 2 + 5e-3], aim([0, 0, 1]));
    b.add(rbox(0.104, 0.011, 8e-3, 3e-3), dark, { p: [0, 0.022, D / 2 + 2e-3] });
    b.add(box(0.094, 3e-3, 4e-3), "ink", { p: [0, 0.022, D / 2 + 45e-4] });
    const photo = b.part("photo", { p: [0, 0.022, D / 2 - 0.09] });
    photo.add(rbox(0.088, 15e-4, 0.104, 6e-4), "paper.white");
    photo.add(box(0.075, 4e-4, 0.074), "paint.secondary", { p: [0, 9e-4, 8e-3] });
    photo.add(box(0.06, 4e-4, 0.02), "paint.accent", { p: [0, 11e-4, 0.03] });
    b.mark("aim", [0, 0.058, D / 2 + 0.021]);
    b.mark("grip", [-W / 2, 0.05, 0], gripRot([0, 1, 0], [0, 0, 1]));
    b.mark("grip2", [W / 2, 0.05, 0], gripRot([0, 1, 0], [0, 0, 1]));
    return;
  }
  const ghost = v === "ghost";
  const shell = c.m("body", ghost ? "metal.dark" : "plastic.dark");
  const grip = c.m("grip");
  const accent = c.m("accent", ghost ? "glow.ok" : "paint.primary");
  b.add(rbox(0.135, 0.085, 0.06, 0.01), shell, { p: [0, 0.0435, 0] });
  b.add(rbox(0.034, 0.083, 0.076, 0.013), grip, { p: [-0.054, 0.0425, 8e-3] });
  b.add(plateXY([[-0.032, 0], [0.032, 0], [0.02, 0.024], [-0.02, 0.024]], 0.05, 4e-3), shell, { p: [0, 0.084, -4e-3] });
  b.add(cbox(0.02, 4e-3, 0.018, 12e-4), "metal.chrome", { p: [0, 0.111, -4e-3] });
  const ly = 0.044;
  b.add(latheZ([[0.026, 0], [0.0272, 2e-3], [0.0272, 5e-3], [0.026, 6e-3]], 24), "metal.chrome", { p: [0, ly, 0.0295] });
  b.add(latheZ([[0, 0], [0.025, 0], [0.0255, 0.01], [0.0248, 0.03], [0.0268, 0.04], [0.0268, 0.05], [0.023, 0.051], [0, 0.051]], 24), shell, { p: [0, ly, 0.034] });
  const ribs = latheZ([[0.0253, 0], [0.0266, 15e-4], [0.0266, 0.019], [0.0253, 0.0205]], 24);
  b.add(tint(ribs, (x, y) => Math.sin(Math.atan2(y, x) * 30) > 0 ? 0.72 : 1), grip, { p: [0, ly, 0.045] });
  b.add(latheZ([[0.0266, 0], [0.0272, 1e-3], [0.0272, 25e-4], [0.0266, 35e-4]], 24), accent, { p: [0, ly, 0.08] });
  b.add(cyl(0.0225, 2e-3, 24).rotateX(PI / 2), "ink", { p: [0, ly, 0.0835] });
  b.add(torus(0.0215, 9e-4, 3, 24), "metal.chrome", { p: [0, ly, 0.0848] });
  b.add(latheZ([[0, 0], [0.0205, 0], [0.018, 22e-4], [0.012, 38e-4], [0, 44e-4]], 24, 70), c.overridden("glass") ? c.m("glass") : M(1845820, "gloss"), { p: [0, ly, 0.0842] });
  b.mark("aim", [0, ly, 0.089]);
  b.mark("lens", [0, ly, 0.089]);
  const sh = b.part("shutterBtn", { p: [-0.056, 0.085, 0.024] });
  sh.add(cyl(55e-4, 4e-3, 14), "metal.chrome");
  b.mark("shutter", [-0.056, 0.09, 0.024], aim([0, 1, 0]));
  const md = lathe([[0, 0], [0.012, 0], [0.012, 8e-3], [0, 9e-3]], 20, 40);
  b.add(tint(md, (x, _y, z) => Math.sin(Math.atan2(z, x) * 20) > 0 ? 0.7 : 1), "metal.dark", { p: [0.045, 0.085, 0] });
  screenFace(b.at({ p: [0.012, 0.042, -0.031], r: [0, PI, 0] }), { w: 0.072, h: 0.05, bezel: 3e-3, depth: 3e-3, screen: ghost ? "glow.ok" : "glow.screen" });
  b.add(torus(75e-4, 18e-4, 4, 14), "metal.dark", { p: [0.054, 0.04, -0.0305] });
  b.add(cyl(4e-3, 2e-3, 10).rotateX(PI / 2), "metal.dark", { p: [0.054, 0.04, -0.0305] });
  for (const by of [0.064, 0.018]) b.add(cyl(35e-4, 2e-3, 10).rotateX(PI / 2), "metal.dark", { p: [0.054, by, -0.0305] });
  b.add(cbox(0.032, 0.022, 0.012, 4e-3), grip, { p: [0, 0.094, -0.032] });
  b.add(box(0.02, 0.012, 2e-3), "ink", { p: [0, 0.094, -0.0385] });
  b.mark("viewfinder", [0, 0.094, -0.04], aim([0, 0, 1]));
  for (const s of [-1, 1]) b.add(torus(5e-3, 16e-4, 4, 10).rotateY(PI / 2), "metal.steel", { p: [s * 0.069, 0.078, 0] });
  const fl = b.part("flash", { p: [0, 0.098, 0.022] });
  fl.add(cbox(0.03, 0.01, 6e-3, 2e-3), "plastic.white");
  if (ghost) {
    b.add(cbox(0.018, 0.01, 0.018, 3e-3), "metal.dark", { p: [0.05, 0.09, -0.012] });
    b.add(sphere(58e-4, 8, 6), "metal.chrome", { p: [0.05, 0.098, -0.012] });
    b.add(rod([0.05, 0.1, -0.012], [0.05, 0.135, -0.012], 34e-4, 34e-4, 8), "metal.chrome");
    b.add(rod([0.05, 0.133, -0.012], [0.05, 0.162, -0.012], 26e-4, 26e-4, 8), "metal.chrome");
    b.add(rod([0.05, 0.16, -0.012], [0.05, 0.184, -0.012], 19e-4, 19e-4, 8), "metal.chrome");
    b.add(sphere(5e-3, 8, 6), "glow.bad", { p: [0.05, 0.188, -0.012] });
    b.add(cbox(0.068, 0.012, 5e-3, 2e-3), "plastic.dark", { p: [0, 0.0785, 0.0315] });
    const leds = ["glow.ok", "glow.ok", "glow.interact", "glow.hot", "glow.bad"];
    leds.forEach((l, i) => b.add(lathe([[0, 0], [42e-4, 0], [36e-4, 16e-4], [0, 22e-4]], 8, 50).rotateX(PI / 2), l, { p: [-0.026 + i * 0.013, 0.0785, 0.0338] }));
  }
  b.mark("grip", [-0.058, 0.045, 0.012], gripRot([0, 1, 0], [0, 0, 1]));
  b.mark("grip2", [0, 0.014, 0.06], gripRot([0, 0, 1], [0, 1, 0]));
}
function buildMagnifier(c) {
  const b = c.b;
  const frame = c.m("frame");
  const glass = c.m("glass");
  if (c.variant === "loupe") {
    const body = c.m("body", "plastic.dark");
    b.add(lathe([[0.0125, 3e-3], [0.0172, 25e-4], [0.0178, 6e-3], [0.0168, 0.012], [0.0146, 0.019], [0.0138, 0.0215], [0.0118, 0.022], [0.0112, 0.019], [0.0125, 3e-3]], 28, 40), body);
    const foot = lathe([[0.0122, 0], [0.019, 0], [0.0198, 15e-4], [0.0198, 45e-4], [0.018, 62e-4], [0.0122, 62e-4], [0.0122, 0]], 32, 40);
    b.add(tint(foot, (x, _y, z) => Math.sin(Math.atan2(z, x) * 32) > 0 ? 0.68 : 1), "rubber.grip");
    const band2 = lathe([[0.0164, 9e-3], [0.0172, 95e-4], [0.0158, 0.016], [0.0151, 0.0162], [0.0164, 9e-3]], 32, 40);
    b.add(tint(band2, (x, _y, z) => Math.sin(Math.atan2(z, x) * 40) > 0.2 ? 0.7 : 1), body);
    b.add(torus(0.0126, 16e-4, 6, 28).rotateX(PI / 2), frame, { p: [0, 0.0222, 0] });
    b.add(lathe([[0, 0.0195], [0.0118, 0.0205], [98e-4, 0.0232], [6e-3, 0.0246], [0, 0.0251]], 24, 70), glass);
    b.add(cyl(0.0112, 8e-4, 24), "ink", { p: [0, 0.0192, 0] });
    b.add(box(4e-3, 4e-3, 3e-3), body, { p: [0.0205, 35e-4, 0] });
    b.add(torus(42e-4, 9e-4, 4, 12), frame, { p: [0.0248, 42e-4, 0] });
    cable(b, { pts: [[0.0275, 42e-4, 0], [0.034, 16e-4, 6e-3], [0.05, 12e-4, 0.014], [0.064, 12e-4, 4e-3], [0.062, 12e-4, -0.012], [0.046, 12e-4, -0.014], [0.034, 16e-4, -6e-3], [0.0275, 42e-4, -5e-4]], r: 11e-4, look: "rubber.black", seg: 24 });
    b.mark("grip", [0, 0.012, 0], gripRot([0, 1, 0], [0, 0, 1]));
    b.mark("lens", [0, 0.025, 0], aim([0, 1, 0]));
    return;
  }
  handle(b, { type: "straight", len: 0.11, r: 0.012, oval: 0.85, look: c.m("body"), at: 0.4 });
  b.add(ferrule(0.11, 0.012), frame);
  b.add(rod([0, 0.108, 0], [0, 0.127, 0], 6e-3, 5e-3, 10), frame);
  const R = 0.046;
  const cy = 0.127 + R + 5e-3;
  const ring = lathe([[R - 3e-3, -55e-4], [R + 5e-3, -55e-4], [R + 6e-3, 0], [R + 5e-3, 55e-4], [R - 3e-3, 55e-4], [R - 3e-3, -55e-4]], 40, 40).rotateX(PI / 2);
  b.add(ring, frame, { p: [0, cy, 0] });
  b.add(latheZ([[0, -58e-4], [R * 0.45, -48e-4], [R * 0.75, -32e-4], [R - 2e-3, -11e-4], [R - 2e-3, 11e-4], [R * 0.75, 32e-4], [R * 0.45, 48e-4], [0, 58e-4]], 36, 80), glass, { p: [0, cy, 0] });
  b.mark("lens", [0, cy, 6e-3]);
  b.mark("aim", [0, cy, 6e-3]);
}
const TWZ_L = 0.12;
const TWZ_PINCH = Math.atan2(21e-4, TWZ_L - 8e-3);
function buildTweezers(c) {
  const b = c.b;
  const steel = c.m("metal");
  const hi = c.m("accent", "metal.chrome");
  const curved = c.variant === "curved";
  const L = TWZ_L;
  const t = 7e-4;
  const xAt = (y) => y <= 0.092 ? 16e-4 + 46e-4 * Math.pow(y / 0.092, 0.85) : 62e-4 - (62e-4 - 21e-4) * Math.pow((y - 0.092) / (L - 0.092), 1.2);
  const zAt = (y) => curved && y > L - 0.03 ? 9.6 * Math.pow(y - (L - 0.03), 2) : 0;
  b.add(sweep([[0, 0, 0], [0, 6e-3, 0], [0, 0.014, 0]], (u) => [42e-4 - 4e-4 * u, 34e-4 + 2e-4 * u], { seg: 6, radial: 14, caps: ["round", true], up: [0, 0, 1] }), hi);
  for (const s of [-1, 1]) {
    const arm = b.part(s > 0 ? "armR" : "armL", { p: [0, 6e-3, 0] });
    const pts = [];
    for (let i = 0; i <= 16; i++) {
      const y = (L - 6e-3) * i / 16;
      pts.push([s * xAt(y + 6e-3), y, zAt(y + 6e-3)]);
    }
    arm.add(sweep(pts, (u) => [4e-3 - 3e-3 * Math.pow(u, 1.1), t], { seg: 30, radial: 8, caps: "round", up: [0, 0, 1] }), steel);
    const hp = pts.slice(2, 13).map(([x, y, z]) => [x + s * (t + 12e-5), y, z]);
    arm.add(sweep(hp, (u) => [16e-4 - 8e-4 * u, 15e-5], { seg: 16, radial: 6, caps: "round", up: [0, 0, 1] }), hi);
    const yp = 0.05;
    const slope = (xAt(yp + 2e-3) - xAt(yp - 2e-3)) / 4e-3;
    const pad = tint(rbox(9e-4, 0.028, 68e-4, 4e-4), (_x, y) => Math.sin(y * 1400) > 0.3 ? 0.65 : 1);
    arm.add(pad, c.m("grip"), { p: [s * (xAt(yp) + t + 6e-4), yp - 6e-3, 0], r: [0, 0, -s * slope] });
  }
  b.mark("grip", [0, 0.05, 0], gripRot([0, 1, 0], [0, 0, 1]));
  b.mark("tip", [0, L, zAt(L)]);
}
function tapeGeo(L, w, curl) {
  const strip = surface(4, Math.max(2, Math.round(L / 0.05)), (u, v) => [(u - 0.5) * w, curl * Math.pow(2 * u - 1, 2), v * L], { flip: true });
  const ticks = [];
  for (let z = 0.01; z < L - 4e-3; z += 0.01) {
    const cm = Math.round(z * 100);
    const major = cm % 10 === 0;
    const mid = cm % 5 === 0;
    const tw = major ? w * 0.9 : mid ? w * 0.6 : w * 0.32;
    const x = -w / 2 + tw / 2 + w * 0.05;
    ticks.push(box(tw, 4e-4, major ? 18e-4 : 1e-3).translate(x, curl * 0.3 + 3e-4, z));
  }
  const n1 = strip.index.count;
  const g = merge([strip, ...ticks], true);
  strip.dispose();
  g.addGroup(0, n1, 0);
  g.addGroup(n1, g.index.count - n1, 1);
  return g;
}
function ribbonGeo(frames, w, mark, nu = 4) {
  const nv = frames.length - 1;
  const fn = (u, v) => {
    const f = frames[Math.round(v * nv)];
    const k = (u - 0.5) * w;
    return [f.p[0] + f.x[0] * k, f.p[1] + f.x[1] * k, f.p[2] + f.x[2] * k];
  };
  const tape = surface(nu, nv, fn, { keep: (i, j) => !mark(j, i) });
  const marks = surface(nu, nv, fn, { keep: (i, j) => mark(j, i) });
  const n1 = tape.index.count;
  const g = merge([tape, marks], true);
  tape.dispose();
  marks.dispose();
  g.addGroup(0, n1, 0);
  g.addGroup(n1, g.index.count - n1, 1);
  return g;
}
const TAILOR = { w: 0.016, r0: 0.011, r1: 0.03, turns: 3, ds: 25e-4 };
const tailorMark = (j, i) => j % 4 === 0 && (j % 40 === 0 || (j % 20 === 0 ? i < 2 : i < 1));
function tailorCoil() {
  const { w, r0, r1, turns, ds } = TAILOR;
  const A = turns * TAU;
  const k = (r1 - r0) / A;
  const frames = [];
  let a = 0;
  for (; ; ) {
    const r = r0 + k * a;
    frames.push({ p: [Math.cos(a) * r, w / 2 + 4e-4, Math.sin(a) * r], x: [0, 1, 0] });
    if (a >= A) break;
    a = Math.min(A, a + ds / r);
  }
  return ribbonGeo(frames, w, tailorMark, 4);
}
function tailorTail(L) {
  const { w, r1, ds } = TAILOR;
  const frames = [];
  let x = r1;
  let z = 0;
  let th = 0;
  const n = Math.max(2, Math.round(L / ds));
  for (let j = 0; j <= n; j++) {
    const sd = j * ds;
    th = 0.6 * Math.sin(TAU * sd / 0.34) * Math.min(1, sd / 0.06);
    const phi = PI / 2 * Math.max(0, 1 - sd / 0.045);
    const perp = [Math.cos(th), 0, -Math.sin(th)];
    const xa = [perp[0] * Math.cos(phi), Math.sin(phi), perp[2] * Math.cos(phi)];
    const y = 7e-4 + (w / 2 - 3e-4) * Math.sin(phi);
    frames.push({ p: [x, y, z], x: xa });
    x += Math.sin(th) * ds;
    z += Math.cos(th) * ds;
  }
  const last = frames[frames.length - 1].p;
  return { geo: ribbonGeo(frames, w, (j, i) => tailorMark(j + 7, i), 4), end: last, heading: th };
}
function setTapeExtend(obj, e) {
  const m = obj.getObjectByName("tapeStrip");
  const d = m?.userData.tape;
  if (!m || !d) return;
  const L = d.min + (d.max - d.min) * Math.min(1, Math.max(0, e));
  m.geometry.dispose();
  if (d.tailor) {
    const t = tailorTail(L);
    m.geometry = t.geo;
    const tip = obj.getObjectByName("hook");
    if (tip) {
      tip.position.set(t.end[0], t.end[1], t.end[2]);
      tip.rotation.set(0, t.heading, 0);
    }
    return;
  }
  m.geometry = tapeGeo(L, d.w, d.curl);
  const hook = obj.getObjectByName("hook");
  if (hook) hook.position.z = L;
}
function buildTapeMeasure(c) {
  const b = c.b;
  const tailor = c.variant === "tailor";
  if (tailor) {
    const tape2 = c.m("tape", 15919828);
    const cream = doubleSided(tape2);
    const ink = doubleSided("ink");
    const coil = b.mesh("tapeCoil", tailorCoil(), tape2);
    coil.material = [cream, ink];
    const { w: w2, r0 } = TAILOR;
    b.add(rbox(22e-4, w2 + 12e-4, 0.012, 8e-4), "metal.brass", { p: [r0, w2 / 2 + 4e-4, 4e-3] });
    const tp2 = b.part("tape");
    const t0 = tailorTail(0.3);
    const strip2 = tp2.mesh("tapeStrip", t0.geo, tape2);
    strip2.material = [cream, ink];
    strip2.userData.tape = { w: w2, curl: 0, min: 0.08, max: 0.6, tailor: true };
    const hook2 = tp2.part("hook", { p: t0.end, r: [0, t0.heading, 0] });
    hook2.add(rbox(w2 + 12e-4, 22e-4, 0.012, 8e-4), "metal.brass", { p: [0, 0, -4e-3] });
    hook2.mark("tip", [0, 1e-3, 2e-3]);
    b.mark("grip", [0, w2 / 2, 0], gripRot([1, 0, 0], [0, -1, 0]));
    b.mark("blade", [TAILOR.r1, 1e-3, 0]);
    return;
  }
  const tape = c.m("tape", "plastic.accent");
  const w = 0.019;
  const curl = 25e-4;
  const max = 0.65;
  const body = c.m("body");
  const rub = c.m("grip");
  b.add(rbox(0.04, 0.068, 0.07, 0.016), body, { p: [0, 0.034, -2e-3] });
  for (const s of [-1, 1]) {
    b.add(cyl(0.021, 3e-3, 24).rotateZ(PI / 2), rub, { p: [s * 0.0205, 0.036, -4e-3] });
    b.add(cyl(6e-3, 16e-4, 12).rotateZ(PI / 2), "metal.chrome", { p: [s * 0.0228, 0.036, -4e-3] });
  }
  b.add(rbox(0.026, 8e-3, 0.012, 3e-3), "ink", { p: [0, 6e-3, 0.031] });
  const lock = b.part("lock", { p: [0, 0.062, 0.026] });
  lock.add(rbox(0.014, 8e-3, 0.016, 3e-3), rub);
  b.add(rbox(0.026, 0.05, 4e-3, 18e-4), "metal.chrome", { p: [0, 0.036, -0.0395] });
  const start = [0, 45e-4, 0.032];
  b.mark("grip", [0, 0.034, 0], gripRot([0, 1, 0], [0, 0, 1]));
  b.mark("blade", [0, 5e-3, 0.036]);
  const tp = b.part("tape", { p: start });
  const strip = tp.mesh("tapeStrip", tapeGeo(0.2, w, curl), tape);
  strip.material = [doubleSided(tape), M("ink")];
  strip.userData.tape = { w, curl, min: 0.01, max };
  const hook = tp.part("hook", { p: [0, 0, 0.2] });
  hook.add(rbox(w + 1e-3, 0.011, 12e-4, 5e-4), "metal.brass", { p: [0, 45e-4, 6e-4] });
  hook.mark("tip", [0, 3e-3, 2e-3]);
}
function buildLockpick(c) {
  const b = c.b;
  const steel = c.m("metal");
  const grip = c.m("grip");
  const flatSec = (a) => {
    const c0 = Math.cos(a);
    const s0 = Math.sin(a);
    return [Math.sign(c0) * Math.pow(Math.abs(c0), 0.35), Math.sign(s0) * Math.pow(Math.abs(s0), 0.35)];
  };
  if (c.variant === "wrench") {
    const path = [[0, 1e-3, 0], [0, 0.04, 0], [0, 0.0755, 0]];
    for (let i = 1; i <= 4; i++) {
      const a = i / 4 * (PI / 2);
      path.push([0, 0.0755 + Math.sin(a) * 4e-3, 4e-3 - Math.cos(a) * 4e-3]);
    }
    path.push([0, 0.0795, 8e-3], [0, 0.0795, 0.0115]);
    b.add(sweep(path, (t) => [15e-4 * (t > 0.88 ? 1 - 2.2 * (t - 0.88) : 1), 5e-4], { seg: 40, radial: 10, caps: "round", up: [1, 0, 0], curve: "linear", section: flatSec }), steel);
    const sl = sweep([[0, 3e-3, 0], [0, 0.02, 0], [0, 0.038, 0]], (t) => [23e-4 * (1 + 0.08 * Math.exp(-Math.pow((t - 0.04) / 0.05, 2)) + 0.08 * Math.exp(-Math.pow((t - 0.96) / 0.05, 2))), 12e-4], { seg: 20, radial: 10, caps: "round", up: [1, 0, 0], section: flatSec });
    b.add(tint(sl, (_x, y) => y > 7e-3 && y < 0.034 && Math.sin(y * 900) > 0.5 ? 0.72 : 1), grip);
    b.mark("grip", [0, 0.02, 0], gripRot([0, 1, 0], [0, 0, 1]));
    b.mark("tip", [0, 0.0795, 0.0115]);
    return;
  }
  b.add(
    plateYZ(
      [[-1e-3, 4e-3], [1e-3, 4e-3], [1e-3, 0.103], [55e-4, 0.1085], [55e-4, 0.1105], [15e-4, 0.1155], [-5e-4, 0.1155], [-1e-3, 0.113]],
      6e-4,
      [6e-4, 6e-4, 8e-4, 8e-4, 8e-4, 6e-4, 5e-4, 4e-4]
    ),
    steel
  );
  const len = 0.064;
  const hg = sweep([[0, 15e-4, 0], [0, len / 2, 0], [0, len, 0]], (t) => {
    const groove = t > 0.15 && t < 0.75 ? 0.07 * Math.max(0, Math.sin((t - 0.15) / 0.6 * PI * 4)) : 0;
    const taper = 1 - 0.2 * Math.max(0, (t - 0.8) / 0.2);
    return [5e-3 * (1 - groove) * taper, 15e-4];
  }, { seg: 32, radial: 12, caps: ["round", "round"], up: [0, 0, 1], section: flatSec });
  b.add(tint(hg, (_x, y) => y > 0.012 && y < 0.05 && Math.sin(y * 1300) > 0.4 ? 0.7 : 1), grip);
  b.add(cyl(16e-4, 32e-4, 10).rotateZ(PI / 2), steel, { p: [0, 7e-3, 0] });
  b.mark("grip", [0, 0.03, 0], gripRot([0, 1, 0], [0, 0, 1]));
  b.mark("tip", [0, 0.1095, 55e-4]);
}
function buildPliers(c) {
  const b = c.b;
  const steel = c.m("metal");
  const cutters = c.variant === "cutters";
  const grip = c.m("grip", cutters ? "rubber.accent" : "plastic.secondary");
  const py = 0.11;
  const t = 75e-4;
  const half = cutters ? [[0, 0.152 - py], [0, 0.124 - py], [-0.011, 0.112 - py], [-0.017, 0.085 - py], [-8e-3, 0.082 - py], [0.012, 0.1 - py], [0.0152, 0.113 - py], [0.0122, 0.136 - py], [35e-4, 0.152 - py]] : [[0, 0.186 - py], [0, 0.124 - py], [-0.011, 0.112 - py], [-0.017, 0.085 - py], [-8e-3, 0.082 - py], [0.012, 0.1 - py], [0.0105, 0.124 - py], [6e-3, 0.155 - py], [18e-4, 0.186 - py]];
  const rad = cutters ? [6e-4, 2e-3, 4e-3, 3e-3, 3e-3, 4e-3, 2e-3, 2e-3, 12e-4] : [6e-4, 2e-3, 4e-3, 3e-3, 3e-3, 6e-3, 0.01, 0.01, 8e-4];
  const zo0 = 12e-4;
  for (const s of [1, -1]) {
    const arm = b.part(s > 0 ? "armR" : "armL", { p: [0, py, 0] });
    const zo = s * zo0;
    let g = plateXY(half, t, rad);
    tint(g, (x, y) => y > 0.012 ? cutters ? Math.abs(x) < 35e-4 ? 1 : 0.74 : Math.abs(x) < 5e-3 && Math.sin(y * 1600) > 0 ? 0.7 : 1 : 1);
    if (s < 0) g = mirror(g, "x");
    arm.add(g, steel, { p: [0, 0, zo] });
    if (cutters) {
      let bv = plateXY([[0, 0.119 - py], [4e-3, 0.121 - py], [32e-4, 0.147 - py], [0, 0.151 - py]], 8e-4, 3e-4);
      if (s < 0) bv = mirror(bv, "x");
      arm.add(bv, "metal.chrome", { p: [0, 0, zo + t / 2 + 15e-4] });
    }
    const hp = [[-s * 0.012, -0.024, zo], [-s * 0.019, -0.05, zo], [-s * 0.025, -0.08, zo], [-s * 0.027, -0.106, zo]];
    arm.add(sweep(hp, (u) => [62e-4 * (1 + 0.18 * Math.max(0, (u - 0.8) / 0.2)), 68e-4], { seg: 14, radial: 10, caps: [false, "round"], up: [0, 0, 1] }), grip);
  }
  for (const s of [-1, 1]) b.add(lathe([[0, 0], [58e-4, 0], [54e-4, 1e-3], [35e-4, 19e-4], [0, 22e-4]], 16, 50).rotateX(s * PI / 2), "metal.chrome", { p: [0, py, s * (t / 2 + zo0 + 13e-4)] });
  b.mark("pivot", [0, py, 0]);
  b.mark("jaw", [0, cutters ? 0.145 : 0.165, 0], aim([0, 1, 0]));
  b.mark("tip", [0, cutters ? 0.153 : 0.182, 0]);
  b.mark("grip", [0, 0.045, 0], gripRot([0, 1, 0], [0, 0, 1]));
}
function comb(w, h, n, tooth) {
  const pts = [[-w / 2, 0], [w / 2, 0]];
  const step = w / n;
  for (let i = n; i > 0; i--) {
    const x1 = -w / 2 + i * step;
    pts.push([x1 - step * 0.12, h], [x1 - step * 0.35, h + tooth], [x1 - step * 0.65, h + tooth], [x1 - step * 0.88, h]);
  }
  return pts;
}
function buildClippers(c) {
  const b = c.b;
  const shell = c.m("body");
  const trim = c.m("trim");
  const steel = c.m("metal");
  const panel = c.m("panel", "plastic.secondary");
  const H = 0.13;
  const y0 = 0.012;
  const hx = (t) => 0.016 + 0.012 * Math.sin(Math.min(1, t / 0.88) * (PI / 2));
  const hz = (t) => 0.0145 + 35e-4 * t;
  const sq = (a) => {
    const c0 = Math.cos(a);
    const s0 = Math.sin(a);
    return [Math.sign(c0) * Math.pow(Math.abs(c0), 0.62), Math.sign(s0) * Math.pow(Math.abs(s0), 0.62)];
  };
  const body = sweep([[0, 0, 0], [0, H * 0.35, 0], [0, H * 0.7, 0], [0, H, 0]], (t) => [hz(t), hx(t)], { seg: 12, radial: 16, caps: [true, true], up: [0, 0, 1], section: sq });
  b.add(body, shell, { p: [0, y0, 0] });
  b.add(lathe([[0, 0], [0.0205, 0], [0.0222, 4e-3], [0.0218, y0 + 2e-3], [0, y0 + 45e-4]], 20, 40).scale(1, 1, 0.88), trim);
  const pp = [];
  for (let i = 0; i <= 6; i++) pp.push([0.45 * hx(0.12 + 0.8 * i / 6), y0 + H * (0.12 + 0.8 * i / 6)]);
  const outline = [...pp.map(([x, y]) => [x, y]), ...pp.reverse().map(([x, y]) => [-x, y])];
  const pz = (t) => hz(t) * 0.985;
  const pg = plateXY(outline, 16e-4, 4e-3);
  b.add(deformZ(pg, (y) => pz((y - y0) / H)), panel);
  for (const s of [-1, 1]) {
    const sp = [];
    for (let i = 0; i <= 8; i++) {
      const t = 0.08 + 0.84 * i / 8;
      sp.push([s * (hx(t) + 2e-4), y0 + H * t, 0]);
    }
    b.add(sweep(sp, () => [45e-4, 12e-4], { seg: 8, radial: 6, caps: "round", up: [0, 0, 1] }), trim);
  }
  b.add(latheZ([[68e-4, 0], [75e-4, 6e-3], [55e-4, 0.016], [42e-4, 0.02]], 12), "rubber.black", { p: [0, 8e-3, -0.01], r: [0, PI, 0] });
  const cordPts = [[0, 8e-3, -0.028], [3e-3, 35e-4, -0.045], [0.02, 34e-4, -0.062], [0.042, 34e-4, -0.052], [0.044, 34e-4, -0.028], [0.06, 34e-4, -0.012], [0.084, 34e-4, -0.02], [0.098, 34e-4, -0.045], [0.1, 34e-4, -0.07]];
  cable(b, { pts: cordPts, r: 32e-4, look: "rubber.black", seg: 26 });
  const pe = cordPts[cordPts.length - 1];
  b.add(latheZ([[34e-4, 0], [56e-4, 4e-3], [56e-4, 0.014], [34e-4, 0.016], [34e-4, 0]], 8, 40), "rubber.black", { p: [pe[0], 42e-4, pe[2] + 2e-3], r: [0, PI, 0] });
  b.add(cbox(0.024, 0.0105, 0.028, 3e-3), "plastic.dark", { p: [pe[0], 55e-4, pe[2] - 0.026] });
  for (const x of [-45e-4, 45e-4]) b.add(box(16e-4, 42e-4, 0.014), "metal.brass", { p: [pe[0] + x, 55e-4, pe[2] - 0.046] });
  const top = y0 + H;
  b.add(rbox(0.06, 0.018, 0.038, 7e-3), shell, { p: [0, top + 4e-3, 0] });
  const combG = (w, h, tooth, t) => extrude(roundShape(comb(w, h, 12, tooth), 0, 1), t, { bevel: 0, curveSegs: 1, deg: 35 });
  b.add(combG(0.058, 0.01, 8e-3, 26e-4), c.m("guard", "metal.chrome"), { p: [0, top + 4e-3, -4e-3] });
  b.add(combG(0.054, 6e-3, 9e-3, 2e-3), steel, { p: [0, top + 9e-3, 12e-4] });
  b.add(rbox(0.05, 4e-3, 35e-4, 12e-4), steel, { p: [0, top + 0.016, 15e-4] });
  const lx = hx(0.75) + 55e-4;
  b.add(rod([hx(0.95) - 2e-3, top - 6e-3, 4e-3], [lx, top - 0.034, 4e-3], 26e-4, 26e-4, 8), steel);
  b.add(sphere(48e-4, 8, 6), trim, { p: [lx, top - 0.034, 4e-3] });
  const zf = pz(0.5) + 16e-4;
  b.add(rbox(0.014, 0.032, 2e-3, 1e-3), "plastic.dark", { p: [0, y0 + H * 0.5, zf] });
  const sw = b.part("switch", { p: [0, 0.07, zf + 12e-4] });
  sw.add(rbox(0.012, 0.012, 5e-3, 2e-3), c.m("switch"));
  const led = b.part("led", { p: [0, y0 + H * 0.74, pz(0.74) + 18e-4] });
  led.add(sphere(36e-4, 10, 6).scale(1, 1, 0.55), "glow.ok");
  b.mark("grip", [0, 0.07, 0], gripRot([0, 1, 0], [0, 0, 1]));
  b.mark("edge", [0, top + 0.022, 1e-3], aim([0, 1, 0]));
  b.mark("tip", [0, top + 0.022, 1e-3]);
}
function deformZ(g, zOf) {
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + zOf(p.getY(i)));
  p.needsUpdate = true;
  return g;
}
const lib31b = {
  spade: {
    desc: "Digging tool, handle down and blade up (scoop faces +Z): plastic beach spade 42 cm, garden trowel 32 cm or round-point shovel 1.27 m (two-handed)",
    category: "tools",
    tags: ["spade", "trowel", "shovel", "dig", "garden", "beach", "sandcastle"],
    variants: ["beach", "trowel", "shovel"],
    slots: { blade: "plastic.primary", handle: "plastic.accent", metal: "metal.steel", wood: "wood.light" },
    anchors: ["grip", "tip"],
    tool: { shape: "stick", forward: [0, 1, 0], twoHanded: "grip2" },
    gallery: { trowel: { variant: "trowel" }, shovel: { variant: "shovel" } },
    build: buildSpade
  },
  sandBucket: {
    desc: "Beach sand bucket 17 cm with bail handle and sand fill; castle-tower mould 17 cm standing open-side down (tapered brick wall, windows, flat crenellated top) or 10 cm drafted star mould with bevelled walls, a light rim and a handle tab moulded into the rim; mouth = open rim centre (+Z out of the opening)",
    category: "tools",
    tags: ["bucket", "pail", "sand", "beach", "mould", "sandcastle", "star"],
    variants: ["bucket", "tower", "star"],
    slots: { body: "plastic.primary", trim: "plastic.accent", sand: "sand" },
    anchors: ["grip", "inside", "mouth"],
    tool: { shape: "compact", forward: [0, 1, 0] },
    heroScale: 1.3,
    states: { fill: { desc: "sand level 0..1 (bucket variant; 1 = 2 cm below the rim)", default: 1, range: [0, 1], apply: (obj, v) => setLiquidLevel(obj, Number(v)) } },
    gallery: { tower: { variant: "tower" }, star: { variant: "star" }, empty: { state: { fill: 0 } } },
    build: buildSandBucket
  },
  wateringCan: {
    desc: "Watering can: galvanised metal (36 cm) or plastic with a long spout and rose, or small copper indoor can with a thin spout; water fill state",
    category: "tools",
    tags: ["watering", "can", "garden", "plant", "water", "pour"],
    variants: ["metal", "plastic", "indoor"],
    slots: { body: "metal.brushed", trim: "metal.steel", accent: "metal.brass", water: "liquid.water" },
    anchors: ["grip", "spout", "inside"],
    tool: { shape: "compact", forward: [0, 0, 1], tip: "spout", twoHanded: "grip2" },
    heroScale: 1.2,
    states: { fill: { desc: "water level 0..1", default: 0.6, range: [0, 1], apply: (obj, v) => setLiquidLevel(obj, Number(v)) } },
    gallery: { plastic: { variant: "plastic" }, indoor: { variant: "indoor" } },
    build: buildWateringCan
  },
  sprayBottle: {
    desc: "Trigger spray bottle 24 cm: clear bottle with liquid and label, sprayer head, nozzle (+Z) and a pivoting trigger; window cleaner, amber plant mister or treatment in pink / green / amber",
    category: "tools",
    tags: ["spray", "bottle", "mister", "cleaner", "window", "plant", "treatment", "barber"],
    variants: ["window", "mister", "treatmentPink", "treatmentGreen", "treatmentAmber"],
    slots: { bottle: "glass.clear", head: "plastic.white", accent: "plastic.secondary", liquid: "liquid.water" },
    anchors: ["grip", "tip", "aim", "trigger"],
    tool: { shape: "nozzle", forward: [0, 0, 1] },
    heroScale: 1.2,
    states: {
      fill: { desc: "liquid level 0..1", default: 0.75, range: [0, 1], apply: (obj, v) => setLiquidLevel(obj, Number(v)) },
      trigger: {
        desc: "trigger pull 0..1",
        default: 0,
        range: [0, 1],
        apply: (_o, v, api) => {
          const t = api.part("trigger");
          if (t) t.rotation.x = 0.3 * Number(v);
        }
      }
    },
    gallery: { mister: { variant: "mister" }, treatmentPink: { variant: "treatmentPink", state: { trigger: 1 } }, treatmentGreen: { variant: "treatmentGreen" }, treatmentAmber: { variant: "treatmentAmber", state: { fill: 0.45 } } },
    build: buildSprayBottle
  },
  squeegee: {
    desc: "Squeegee, handle down and rubber blade up: 35 cm window squeegee (29 cm tall, rubber blade standing 9 mm proud of the aluminium channel, coloured end caps, ribbed rubber grip) or 58 cm floor squeegee with a 9 cm deep head on a 25 mm, 1.2 m pole with a 25 cm grip sleeve and a braced ferrule joint (two-handed); edge = rubber line",
    category: "tools",
    tags: ["squeegee", "window", "cleaning", "floor", "wiper"],
    variants: ["window", "floor"],
    slots: { handle: "plastic.primary", metal: "metal.steel", rubber: "rubber.black", grip: "rubber.grip", pole: "metal.brushed", accent: "plastic.accent" },
    anchors: ["grip", "edge"],
    tool: { shape: "stick", forward: [0, 1, 0], tip: "edge", twoHanded: "grip2" },
    gallery: { floor: { variant: "floor" } },
    build: buildSqueegee
  },
  sponge: {
    desc: "Sponge with pores: 10 cm kitchen sponge with scour pad, 21 cm open-cell car-wash bone sponge, palm scrubber with a domed grip, or 38 cm sponge on a stick (foam block with a scour face in a cradle); face = scrubbing side (+Z out)",
    category: "tools",
    tags: ["sponge", "scrub", "clean", "car wash", "fish tank", "scraper", "dish"],
    variants: ["kitchen", "carWash", "scrubber", "scraper"],
    slots: { foam: "fabric.accent", pad: "fabric.secondary", handle: "plastic.primary", grip: "rubber.grip", accent: "plastic.accent" },
    anchors: ["grip", "face"],
    tool: { shape: "compact", forward: [0, 1, 0], tip: "face" },
    heroScale: 1.4,
    gallery: { carWash: { variant: "carWash" }, scrubber: { variant: "scrubber" }, scraper: { variant: "scraper" } },
    build: buildSponge
  },
  nozzle: {
    desc: "Hose with a nozzle (barrel +Z) and the hose trailing on the ground: garden pistol sprayer with a pattern dial and a hose bending down from the grip butt to lie in a loose S on the floor, fire hose (brass nozzle, chrome bale and coupling ring, red pistol grip, 1 m of canvas hose that flattens as it reaches the floor, with a seam), fuel pump nozzle on a steel swivel with a ribbed strain-relief boot, or pressure-washer lance with a solid red trigger guard; every hose ends in a coupling resting on the floor; hoseEnd = free coupling; spraying state shows a water cone",
    category: "tools",
    tags: ["hose", "nozzle", "spray", "firefighter", "fuel", "pump", "pressure washer", "car wash", "garden"],
    variants: ["garden", "fire", "fuel", "lance"],
    slots: { body: "plastic.primary", hose: "plastic.secondary", metal: "metal.brass", grip: "rubber.grip", accent: "plastic.accent", guard: "paint.primary" },
    anchors: ["grip", "tip", "aim", "hoseEnd"],
    tool: { shape: "nozzle", forward: [0, 0, 1] },
    states: {
      spraying: {
        desc: "water cone from the nozzle and trigger squeezed",
        default: false,
        apply: (obj, v, api) => {
          show(obj, "spray", !!v);
          const sp = api.part("spray");
          if (sp) sp.scale.setScalar(v ? 1 : 1e-4);
          const t = api.part("trigger");
          if (t) t.rotation.x = v ? api.variant === "fire" ? 0.6 : -0.18 : 0;
        }
      }
    },
    gallery: { fire: { variant: "fire" }, fuel: { variant: "fuel" }, lance: { variant: "lance" }, spraying: { state: { spraying: true } } },
    build: buildNozzle
  },
  fireExtinguisher: {
    desc: "Red fire extinguisher (foam 51 cm with pressure gauge (+Z) and the hose nozzle held in a C-clip on a strap band / slim CO2 65 cm with black shoulder band, no gauge and a 28 cm black discharge horn with grip, clamped in a bracket on a strap band): valve head, carry handle and lever, safety pin with pull ring and yellow tag",
    category: "tools",
    tags: ["fire", "extinguisher", "safety", "training", "co2", "foam"],
    variants: ["foam", "co2"],
    slots: { body: "lacquer.red", trim: "plastic.dark", band: "paint.accent", tag: "plastic.accent" },
    anchors: ["grip", "pin", "horn", "tip", "aim", "gauge"],
    tool: { shape: "nozzle", forward: [0, 0, 1] },
    states: {
      pinned: { desc: "safety pin in place", default: true, apply: (obj, v) => show(obj, "pin", !!v) },
      squeeze: {
        desc: "lever squeezed 0..1",
        default: 0,
        range: [0, 1],
        apply: (_o, v, api) => {
          const l = api.part("lever");
          if (l) l.rotation.x = -0.16 * Number(v);
        }
      },
      pressure: {
        desc: "gauge needle 0..1 (green zone 0.3..0.75)",
        default: 0.55,
        range: [0, 1],
        apply: (_o, v, api) => {
          const n = api.part("gaugeNeedle");
          if (n) n.rotation.z = dialAngle(Number(v));
        }
      }
    },
    gallery: { co2: { variant: "co2", state: { pinned: false } } },
    build: buildExtinguisher
  },
  grabber: {
    desc: "Litter picker / reacher 0.92 m, grip down and jaws up: pistol grip raked 17 degrees back from the 32 mm pole with a finger trigger inside a solid guard, ferrules and a clipped pull-rod along the pole, a moulded jaw head with pivot pins and two broad jaws ending in 60 mm rubber cups that meet with the squeeze state",
    category: "tools",
    tags: ["grabber", "litter", "picker", "reacher", "beach", "cleanup", "trash"],
    slots: { body: "plastic.accent", grip: "rubber.grip", pad: "rubber.black", metal: "metal.brushed", accent: "plastic.secondary" },
    anchors: ["grip", "jaw", "trigger"],
    tool: { shape: "stick", forward: [0, 1, 0], tip: "jaw" },
    states: {
      squeeze: {
        desc: "trigger squeeze 0..1 (jaws close)",
        default: 0,
        range: [0, 1],
        apply: (_o, v, api) => {
          const s = Number(v);
          const r = api.part("jawR");
          const l = api.part("jawL");
          if (r) r.rotation.z = GRAB_CLOSE * s;
          if (l) l.rotation.z = -GRAB_CLOSE * s;
          const t = api.part("trigger");
          if (t) t.rotation.x = 0.35 * s;
        }
      }
    },
    gallery: { squeezed: { state: { squeeze: 1 } } },
    build: buildGrabber
  },
  beeSmoker: {
    desc: "Beekeeping smoker 27 cm: stainless can with heat-guard cage, lid sleeved flush over the rim on a barrel hinge with a bent snout (+Z), wooden bellows boards opened 20 degrees on a spring hinge with a pleated leather gusset, fixed to the can on riveted strap brackets; smoking state shows soft translucent smoke puffs billowing from the spout",
    category: "tools",
    tags: ["smoker", "bee", "beekeeping", "hive", "honey", "bellows"],
    slots: { can: "metal.brushed", wood: "wood.mid", bellows: "leather", guard: "metal.dark" },
    anchors: ["grip", "spout"],
    tool: { shape: "compact", forward: [0, 0, 1], tip: "spout" },
    heroScale: 1.2,
    states: {
      smoking: {
        desc: "smoke puffs rising from the snout",
        default: false,
        apply: (obj, v, api) => {
          show(obj, "smoke", !!v);
          const p = api.part("smoke");
          if (p) p.scale.setScalar(v ? 1 : 1e-4);
        }
      },
      lid: {
        desc: "lid open 0..1",
        default: 0,
        range: [0, 1],
        apply: (_o, v, api) => {
          const l = api.part("lid");
          if (l) l.rotation.x = -1.2 * Number(v);
        }
      }
    },
    gallery: { smoking: { state: { smoking: true } } },
    build: buildSmoker
  },
  flashlight: {
    desc: "Hand light standing on its base, light pointing up: 20 cm aluminium flashlight with a ribbed grip sleeve and a booted switch (faceted reflector and LED glow when on, short fading beam), 33 cm hurricane lantern with a flame, fuel cap and wick knob, or 63 cm wooden torch with a soft translucent flame",
    category: "tools",
    tags: ["flashlight", "torch", "lantern", "light", "lamp", "haunted", "fire"],
    variants: ["flashlight", "lantern", "torch"],
    slots: { body: "metal.dark", grip: "rubber.grip", accent: "metal.chrome", glass: "glass.clear", metal: "metal.dark", band: "rubber.accent", cloth: "fabric.light" },
    anchors: ["grip", "aim", "lens"],
    tool: { shape: "stick", forward: [0, 1, 0], tip: "lens" },
    states: {
      on: {
        desc: "light on (glowing reflector / flame)",
        default: true,
        apply: (obj, v) => {
          show(obj, "flame", !!v);
          show(obj, "beam", !!v);
          setPartLook(obj, "light", v ? "glow.warm" : "metal.chrome");
          setPartLook(obj, "lensGlow", v ? M(16774872, "glow") : "glass.clear");
        }
      }
    },
    gallery: { lantern: { variant: "lantern" }, torch: { variant: "torch" }, off: { state: { on: false } } },
    build: buildFlashlight
  },
  camera: {
    desc: "Handheld camera, lens +Z: black DSLR with a compact 54 mm zoom lens, rear screen, d-pad and viewfinder; two-tone instant camera with a viewfinder hump, film door and a photo ejecting from the front slot; or ghost-cam with a short telescopic antenna in a swivel knuckle and a bar of EMF LEDs above the lens",
    category: "tools",
    tags: ["camera", "photo", "dslr", "polaroid", "instant", "ghost", "photographer"],
    variants: ["dslr", "instant", "ghost"],
    slots: { body: "plastic.dark", grip: "rubber.grip", accent: "paint.primary", trim: "plastic.dark", glass: "glass.tinted" },
    anchors: ["grip", "grip2", "aim", "viewfinder", "shutter"],
    tool: { shape: "compact", forward: [0, 0, 1], tip: "aim", twoHanded: "grip2" },
    heroScale: 1.3,
    states: {
      flash: { desc: "flash firing", default: false, apply: (obj, v) => setPartLook(obj, "flash", v ? "glow.warm" : "plastic.white") },
      photo: {
        desc: "instant photo ejected 0..1",
        default: 0,
        range: [0, 1],
        apply: (_o, v, api) => {
          const p = api.part("photo");
          if (!p) return;
          p.position.z = 0.055 - 0.09 + 0.1 * Number(v);
          p.visible = Number(v) > 0.01;
        }
      }
    },
    gallery: { instant: { variant: "instant", state: { photo: 0.7 } }, ghost: { variant: "ghost", state: { flash: true } } },
    build: buildCamera
  },
  magnifier: {
    desc: "Magnifying glass 23 cm with brass rim and wooden handle (lens faces +Z), or 4 cm squat jeweller eye loupe standing on its knurled eye cup, domed lens up, with a lanyard loop",
    category: "tools",
    tags: ["magnifier", "magnifying glass", "loupe", "lens", "detective", "watchmaker", "inspect"],
    variants: ["hand", "loupe"],
    slots: { frame: "metal.brass", glass: "glass.clear", body: "wood.dark" },
    anchors: ["grip", "lens"],
    tool: { shape: "stick", forward: [0, 1, 0], tip: "lens" },
    heroScale: 1.3,
    gallery: { loupe: { variant: "loupe" } },
    build: buildMagnifier
  },
  tweezers: {
    desc: "Steel tweezers 12 cm, rounded fused cap down and tips up: arms tapering 8 mm to 2 mm, bowing apart and turning in to a 4 mm tip gap, polished strips and ridged grip pads; straight or curved tips (30 degrees over the last 3 cm, +Z); pinch state closes the tips",
    category: "tools",
    tags: ["tweezers", "watchmaker", "precision", "pick"],
    variants: ["straight", "curved"],
    slots: { metal: "metal.steel", accent: "metal.chrome", grip: "rubber.accent" },
    anchors: ["grip", "tip"],
    tool: { shape: "stick", forward: [0, 1, 0] },
    heroScale: 1.5,
    states: {
      pinch: {
        desc: "pinch 0..1 (tips meet)",
        default: 0,
        range: [0, 1],
        apply: (_o, v, api) => {
          const r = api.part("armR");
          const l = api.part("armL");
          if (r) r.rotation.z = TWZ_PINCH * Number(v);
          if (l) l.rotation.z = -TWZ_PINCH * Number(v);
        }
      }
    },
    gallery: { curved: { variant: "curved" }, pinched: { state: { pinch: 1 } } },
    build: buildTweezers
  },
  tapeMeasure: {
    desc: "Tape measure with a marked tape lying along +Z: 7 cm retractable case with hook and lock, or tailor's soft cream tape (3-turn roll on its edge with a loose S-curved tail and brass end tips); extend state pulls the tape out (tip = free end, blade = tape exit)",
    category: "tools",
    tags: ["tape", "measure", "ruler", "tailor", "length", "diy"],
    variants: ["retractable", "tailor"],
    slots: { body: "plastic.accent", grip: "rubber.black", tape: "plastic.accent" },
    anchors: ["grip", "tip", "blade"],
    tool: { shape: "compact", forward: [0, 0, 1] },
    heroScale: 1.5,
    states: { extend: { desc: "tape pulled out 0..1 (up to ~65 cm)", default: 0.25, range: [0, 1], apply: (obj, v) => setTapeExtend(obj, Number(v)) } },
    gallery: { tailor: { variant: "tailor", state: { extend: 0.4 } }, extended: { state: { extend: 0.8 } } },
    build: buildTapeMeasure
  },
  lockpick: {
    desc: "Lock picking tools 8-12 cm, handle down: flat steel hook pick (0.6 x 2 mm blade, 6.5 mm half-diamond hook towards +Z) in a flat 10 x 3 mm handle, or flat 3 x 1 mm L-shaped tension wrench with a 1 cm short leg and a heat-shrink grip",
    category: "tools",
    tags: ["lockpick", "pick", "tension wrench", "heist", "lock", "escape"],
    variants: ["pick", "wrench"],
    slots: { metal: "metal.steel", grip: "rubber.accent" },
    anchors: ["grip", "tip"],
    tool: { shape: "stick", forward: [0, 1, 0] },
    heroScale: 2,
    gallery: { wrench: { variant: "wrench" } },
    build: buildLockpick
  },
  pliers: {
    desc: "Pliers 18 cm, handles down and jaws up: needle-nose pliers with long serrated jaws tapering to a point, or diagonal wire cutters with a short head and bright ground cutting edges; lapped halves, dipped handles, domed pivot rivet; open state spreads the arms",
    category: "tools",
    tags: ["pliers", "wire cutter", "cutters", "bomb", "defusal", "electrician"],
    variants: ["pliers", "cutters"],
    slots: { metal: "metal.steel", grip: "plastic.secondary" },
    anchors: ["grip", "jaw"],
    tool: { shape: "stick", forward: [0, 1, 0], tip: "jaw" },
    heroScale: 1.5,
    states: {
      open: {
        desc: "jaw opening 0..1",
        default: 0.15,
        range: [0, 1],
        apply: (_o, v, api) => {
          const r = api.part("armR");
          const l = api.part("armL");
          if (r) r.rotation.z = -0.22 * Number(v);
          if (l) l.rotation.z = 0.22 * Number(v);
        }
      }
    },
    gallery: { cutters: { variant: "cutters", state: { open: 0.35 } } },
    build: buildPliers
  },
  hairClippers: {
    desc: "Corded hair clippers 17 cm standing on the base: teardrop body (3.2 cm at the cord end to 5.6 cm under the head) with a contrasting front panel and trim strips, 6 cm blade head with a 12-tooth steel cutter in front of a chrome guard comb (edge, +Z = cutting direction up), 8 mm power switch, 7 mm status LED (on state), cord curling on the floor behind to a two-pin plug",
    category: "tools",
    tags: ["clippers", "hair", "barber", "trimmer", "shave"],
    slots: { body: "plastic.dark", trim: "metal.chrome", panel: "plastic.secondary", metal: "metal.steel", guard: "metal.chrome", switch: "paint.primary" },
    anchors: ["grip", "edge"],
    tool: { shape: "stick", forward: [0, 1, 0], tip: "edge" },
    heroScale: 1.4,
    states: {
      on: {
        desc: "motor on (LED green, switch up)",
        default: true,
        apply: (obj, v, api) => {
          setPartLook(obj, "led", v ? "glow.ok" : "plastic.dark");
          const s = api.part("switch");
          if (s) s.position.y = v ? 0.084 : 0.07;
        }
      }
    },
    build: buildClippers
  }
};
export {
  lib31b
};
