/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Euler, Vector3 } from "@iwsdk/core";
import { aim, basis, gripRot } from "../builder.js";
import { box, lathe, paint, polyShape, rbox, rod } from "../core.js";
import { cbox, cyl, ellipsoid, extrude, roundShape, smoothPath, sphere, surface, sweep, torus } from "../geo.js";
import { M, tint } from "../look.js";
import { body } from "../parts/body.js";
import { button, knob, labelPlate, lamp, screenFace } from "../parts/controls.js";
import { rope } from "../parts/rope.js";
import { frameRail, panelInset } from "../parts/structure.js";
const PI = Math.PI;
const TAU = Math.PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;
function bx(b, w, h, d, look, p, r = 5e-3, rot) {
  b.add(rbox(w, h, d, Math.min(r, Math.min(w, h, d) / 2 - 1e-4)), look, { p, r: rot });
}
function faceZ(g) {
  g.rotateX(PI / 2);
  return g;
}
function ring(R, r, seg = 32) {
  return torus(R, r, 6, seg).rotateX(PI / 2);
}
function eachNamed(obj, name, fn) {
  obj.traverse((o) => {
    if (o.name === name) fn(o);
  });
}
function keyLayout(n, start = 0) {
  const BLACK = [false, true, false, true, false, false, true, false, true, false, true, false];
  const out = [];
  let wi = -1;
  for (let i = 0; i < n; i++) {
    const black = BLACK[(start + i) % 12];
    if (!black) wi++;
    out.push({ black, wi: Math.max(0, wi) });
  }
  return out;
}
function tripod(b, x, z, h, spread, look, foot = "rubber.black", r = 95e-4, spin = 0) {
  const cy = Math.min(0.3, h * 0.42);
  b.add(rod([x, cy * 0.7, z], [x, h, z], r, r * 0.85, 10), look);
  b.add(cyl(r * 1.7, 0.04, 12), look, { p: [x, cy - 0.02, z] });
  for (let i = 0; i < 3; i++) {
    const a = spin + i / 3 * TAU;
    const f = [x + Math.cos(a) * spread, 9e-3, z + Math.sin(a) * spread];
    b.add(rod([x, cy, z], f, r * 0.8, r * 0.8, 6), look);
    b.add(rod([x, cy * 0.55, z], [x + Math.cos(a) * spread * 0.45, cy * 0.5 * 0.55 + 4e-3, z + Math.sin(a) * spread * 0.45], r * 0.5, r * 0.5, 5), look);
    b.add(sphere(0.015, 8, 6).scale(1, 0.6, 1), foot, { p: f });
  }
}
function drum(b, r, d, shell, hoop, headLook, lugs = 6, reso = headLook) {
  const seg = r > 0.2 ? 36 : 28;
  b.add(lathe([[0, 8e-3], [r, 8e-3], [r, d - 8e-3], [0, d - 8e-3]], seg, 40), shell);
  b.add(cyl(r * 0.99, 4e-3, seg), headLook, { p: [0, d - 8e-3, 0] });
  if (reso) b.add(cyl(r * 0.99, 4e-3, seg), reso, { p: [0, 4e-3, 0] });
  b.add(ring(r + 2e-3, 55e-4, seg), hoop, { p: [0, d - 6e-3, 0] });
  b.add(ring(r + 2e-3, 55e-4, seg), hoop, { p: [0, 6e-3, 0] });
  for (let i = 0; i < lugs; i++) {
    const a = i / lugs * TAU + PI / lugs;
    const lx = Math.cos(a) * (r + 6e-3);
    const lz = Math.sin(a) * (r + 6e-3);
    b.add(cbox(0.012, Math.min(0.06, d * 0.32), 0.016, 4e-3), hoop, { p: [lx, d / 2, lz], r: [0, -a, 0] });
    b.add(rod([Math.cos(a) * (r + 4e-3), d - 8e-3, Math.sin(a) * (r + 4e-3)], [lx, d / 2 + Math.min(0.03, d * 0.16), lz], 22e-4, 22e-4, 4), hoop);
    b.add(rod([Math.cos(a) * (r + 4e-3), 8e-3, Math.sin(a) * (r + 4e-3)], [lx, d / 2 - Math.min(0.03, d * 0.16), lz], 22e-4, 22e-4, 4), hoop);
  }
  return [0, d - 4e-3, 0];
}
function cymbalTop(R, r) {
  const bell = R * 0.2;
  if (r >= bell) {
    const t = (r - bell) / (R - bell);
    return -0.017 - 0.014 * t;
  }
  const u = r / bell;
  return -0.017 + R * 0.12 * Math.cos(u * PI / 2) ** 1.4;
}
function cymbalGeo(R, seg = 30) {
  const top = [];
  for (const k of [1, 0.6, 0.3, 0.2, 0.14, 0.07, 0]) top.push([R * k, cymbalTop(R, R * k)]);
  const bottom = top.map(([r, y]) => [r, y - 3e-3]).reverse();
  return lathe([...bottom, ...top.slice(0, 1).map(([r, y]) => [r, y + 5e-4]), ...top.slice(1)], seg, 30);
}
function cymbal(b, name, p, R, look, tilt, grooves = true) {
  const part = b.part(name, { p, r: [tilt, 0, 0] });
  const g = cymbalGeo(R);
  tint(g, (x, y, z) => {
    const rr = Math.hypot(x, z);
    const r = rr / R;
    const under = y < cymbalTop(R, rr) - 15e-4 ? 1.45 : 1;
    return (r < 0.2 ? 1.12 : 1 - 0.12 * r) * under;
  });
  part.add(g, look, { p: [0, 4e-3, 0] });
  if (grooves) {
    const under = [];
    for (const k of [0, 0.2, 0.3, 0.6, 0.97]) under.push([R * k, cymbalTop(R, R * k) - 36e-4]);
    part.add(lathe(under, 20, 30), M(11043642, "lit"), { p: [0, 4e-3, 0] });
  }
  if (grooves) for (const k of [0.42, 0.62, 0.82]) part.add(ring(R * k, 16e-4, 28).scale(1, 0.6, 1), M(6966296, "metal"), { p: [0, 4e-3 + cymbalTop(R, R * k) + 4e-4, 0] });
  const bt = 4e-3 + cymbalTop(R, 0);
  part.add(cyl(0.016, 8e-3, 10), "fabric.dark", { p: [0, bt, 0] });
  part.add(cyl(6e-3, 0.012, 6), "metal.chrome", { p: [0, bt + 6e-3, 0] });
  part.add(ellipsoid(0.012, 5e-3, 5e-3, 8, 4), "metal.chrome", { p: [0, bt + 0.02, 0] });
  return part;
}
function mirrored(half, n = 4) {
  const right = smoothPath(half, n);
  const left = right.slice(1, -1).reverse().map(([x, y]) => [-x, y]);
  return [...right, ...left];
}
function shapeOf(pts) {
  return polyShape(pts.map(([x, y]) => [x, y]));
}
function armHand(sh, ua, la, upper, lower, handOff) {
  const q1 = new Euler(ua[0], ua[1], ua[2]);
  const q2 = new Euler(la[0], la[1], la[2]);
  const e = new Vector3(0, -upper, 0).applyEuler(q1);
  const f = new Vector3(0, -(lower + handOff), 0).applyEuler(q2).applyEuler(q1);
  return [sh[0] + e.x + f.x, sh[1] + e.y + f.y, sh[2] + e.z + f.z];
}
function violinBody(b, o) {
  const lite = !!o.lite;
  const T = o.ribs;
  const front = T / 2;
  const half = [
    [0, 4e-3],
    [0.046, 8e-3],
    [0.08, 0.024],
    [0.098, 0.05],
    [0.103, 0.08],
    [0.1, 0.106],
    [0.093, 0.124],
    [0.09, 0.136],
    [0.078, 0.142],
    [0.064, 0.152],
    [0.058, 0.168],
    [0.057, 0.184],
    [0.059, 0.2],
    [0.067, 0.211],
    [0.078, 0.216],
    [0.081, 0.226],
    [0.083, 0.245],
    [0.082, 0.27],
    [0.074, 0.3],
    [0.058, 0.326],
    [0.034, 0.346],
    [0, 0.356]
  ];
  const outline = mirrored(half, lite ? 1 : 2);
  const cy = 0.185;
  const N = outline.length;
  const burst = (z, hh) => {
    const u = Math.min(1, Math.max(0, (Math.abs(z) - front) / hh));
    const t = Math.pow(1 - u, 1.6);
    return [1.12 - 0.5 * t, 1 - 0.56 * t, 0.78 - 0.48 * t];
  };
  const ribs = extrude(shapeOf(outline), T, { bevel: lite ? 0 : 12e-4, bevelSegs: 1, curveSegs: 4 });
  tint(ribs, () => [0.62, 0.44, 0.34]);
  b.add(ribs, o.varnish);
  const h = T * 0.45;
  const archZ = (v) => h * Math.pow(Math.sin(Math.min(1, Math.max(0, v)) * PI / 2), 1.5);
  const arch = (u, v, s) => {
    const [x, y] = outline[Math.round(u * N) % N];
    const ox = x * 1.02;
    const oy = cy + (y - cy) * 1.015;
    return [ox * (1 - v), oy + (cy - oy) * v, s * (front + 4e-4 + archZ(v))];
  };
  const nv = lite ? 2 : 6;
  const topG = surface(N, nv, (u, v) => arch(u, v, 1), { closedU: true });
  tint(topG, (_x, _y, z) => burst(z, h));
  b.add(topG, o.varnish);
  if (!lite) {
    const backG = surface(N, nv, (u, v) => arch(u, v, -1), { closedU: true, flip: true });
    tint(backG, (_x, _y, z) => burst(z, h));
    b.add(backG, o.varnish);
  }
  const topZ = front + h;
  const zLin = (v) => {
    const f = Math.min(nv - 1e-6, Math.max(0, v * nv));
    const i = Math.floor(f);
    return archZ(i / nv) + (archZ((i + 1) / nv) - archZ(i / nv)) * (f - i);
  };
  const zOn = (x, y, lift = 6e-4) => {
    let bd = 9;
    let bz = 0;
    for (let i = 0; i < N; i++) {
      const ox = outline[i][0] * 1.02;
      const oy = cy + (outline[i][1] - cy) * 1.015;
      for (let k = 0; k <= 40; k++) {
        const v = k / 40;
        const d = Math.hypot(ox * (1 - v) - x, oy + (cy - oy) * v - y);
        if (d < bd) {
          bd = d;
          bz = zLin(v);
        }
      }
    }
    return front + 4e-4 + bz + lift;
  };
  if (!lite) {
    const pur = [];
    for (let i = 0; i < N; i += 1) {
      const [x, y] = outline[i];
      const d = Math.hypot(x, y - cy);
      const k = (d - 35e-4) / d;
      const px = x * k;
      const py = cy + (y - cy) * k;
      pur.push([px, py, zOn(px, py, 2e-4)]);
    }
    b.add(sweep(pur, 8e-4, { seg: N, radial: 3, closed: true }), M(1839628, "matte"));
    for (const s of [-1, 1]) {
      const fp = [];
      for (let i = 0; i <= 8; i++) {
        const t = i / 8;
        const x = s * (0.03 + 0.014 * t + 4e-3 * Math.sin(t * TAU));
        const y = 0.222 - 0.07 * t;
        fp.push([x, y, zOn(x, y, 3e-4)]);
      }
      b.add(sweep(fp, (t) => 24e-4 + 12e-4 * Math.sin(t * PI), { seg: 16, radial: 4 }).scale(1, 1, 1), M(656900, "matte"));
      for (const [ex, ey] of [[fp[0][0], fp[0][1]], [fp[8][0], fp[8][1]]]) b.add(sphere(48e-4, 8, 4).scale(1, 1, 0.3), M(656900, "matte"), { p: [ex, ey, zOn(ex, ey, 2e-4)] });
    }
  }
  const nutY = 0.49;
  const fbEnd = 0.27;
  const zNut = topZ + 6e-3;
  const zEnd = topZ + 0.012;
  const slope = (y) => zEnd + (zNut - zEnd) * (y - fbEnd) / (nutY - fbEnd);
  b.add(
    extrude(polyShape([[-0.0145, 0.336], [0.0145, 0.336], [0.012, nutY], [-0.012, nutY]]), 0.016, { bevel: 4e-3, warp: (p) => p.z += slope(p.y) - 0.012 }),
    o.varnish
  );
  bx(b, 0.03, 0.03, topZ + 6e-3 - (front - 4e-3), o.varnish, [0, 0.345, (topZ + 6e-3 + front - 4e-3) / 2], 6e-3);
  b.add(
    extrude(polyShape([[-0.021, fbEnd], [0.021, fbEnd], [0.012, nutY], [-0.012, nutY]]), 5e-3, { bevel: 12e-4, bevelSegs: 1, warp: (p) => p.z += slope(p.y) }),
    "lacquer.black"
  );
  bx(b, 0.026, 0.07, 0.022, o.varnish, [0, nutY + 0.034, zNut - 0.012], 6e-3);
  const scY = nutY + 0.08;
  const scZ = zNut - 0.016;
  b.add(torus(0.0115, 55e-4, 6, lite ? 10 : 16).rotateY(PI / 2), o.varnish, { p: [0, scY, scZ] });
  if (!lite)
    for (const s of [-1, 1]) {
      const sp = [];
      for (let i = 0; i <= 14; i++) {
        const t = i / 14;
        const a = t * 2.3 * PI;
        const r = 0.0125 * (1 - 0.78 * t);
        sp.push([s * (45e-4 + 35e-4 * t), scY + r * Math.cos(a), scZ + r * Math.sin(a)]);
      }
      b.add(sweep(sp, (t) => 42e-4 - 26e-4 * t, { seg: 16, radial: 5 }), o.varnish);
      b.add(sphere(28e-4, 8, 6), o.varnish, { p: sp[14] });
    }
  else b.add(sphere(7e-3, 8, 6), o.varnish, { p: [0, scY, scZ] });
  if (!lite)
    for (let i = 0; i < 4; i++) {
      const s = i % 2 ? 1 : -1;
      const y = nutY + 0.014 + i * 0.013;
      b.add(rod([-s * 0.014, y, zNut - 0.012], [s * 0.028, y, zNut - 0.012], 28e-4, 35e-4, 6), "lacquer.black");
      b.add(ellipsoid(2e-3, 9e-3, 7e-3, 8, 6), "lacquer.black", { p: [s * 0.031, y, zNut - 0.012] });
    }
  const bridge = [0, 0.185, topZ + 0.026];
  b.add(extrude(polyShape([[-0.021, 0], [0.021, 0], [0.017, 0.022], [0, 0.026], [-0.017, 0.022]]), 4e-3, { bevel: 8e-4, bevelSegs: 1 }).rotateX(PI / 2), "wood.raw", { p: [0, 0.185, topZ - 1e-3] });
  const tail = [0, 0.1, topZ + 0.012];
  b.add(extrude(polyShape([[-0.01, 0.03], [0.01, 0.03], [0.023, 0.1], [0.019, 0.114], [-0.019, 0.114], [-0.023, 0.1]]), 7e-3, { bevel: 2e-3, bevelSegs: 1 }), M(789001, "gloss"), { p: [0, 0, topZ + 6e-3], r: [-0.08, 0, 0] });
  if (!lite) {
    bx(b, 0.034, 3e-3, 4e-3, M(15656658, "satin"), [0, 0.113, topZ + 0.0175], 1e-3);
    b.add(cyl(3e-3, 8e-3, 8).rotateX(PI / 2), "metal.chrome", { p: [0.012, 0.045, topZ + 0.012] });
    bx(b, 0.026, 8e-3, 6e-3, "lacquer.black", [0, 8e-3, front + 2e-3], 2e-3);
  }
  const chin = [-0.045, 0.03, topZ + 0.012];
  if (!lite) {
    b.add(ellipsoid(0.03, 0.021, 8e-3, 14, 6), M(1314834, "satin"), { p: [-0.038, 0.034, zOn(-0.038, 0.034, 5e-3)] });
    b.add(ellipsoid(0.022, 0.014, 3e-3, 12, 4), M(2761252, "satin"), { p: [-0.04, 0.036, zOn(-0.038, 0.034, 0.0115)] });
  }
  b.add(sphere(5e-3, 8, 6), "lacquer.black", { p: [0, 6e-3, 0] });
  return { front, bridge, nut: [0, nutY, zNut + 6e-3], tail, chin, neck: [0, 0.42, zNut - 0.02] };
}
function bow(b, L, lite = false) {
  const pts = [];
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    pts.push([0, 0.03 + t * (L - 0.04), -4e-3 * Math.sin(t * PI)]);
  }
  b.add(sweep(pts, (t) => 42e-4 - 18e-4 * t, { seg: lite ? 6 : 12, radial: 6 }), "wood.dark");
  bx(b, 0.013, 0.048, 0.022, M(1052690, "lacquer"), [0, 0.05, 9e-3], 3e-3);
  if (!lite) for (const sx of [-1, 1]) b.add(sphere(32e-4, 8, 6).scale(0.4, 1, 1), M(15921126, "gloss"), { p: [sx * 66e-4, 0.052, 0.011] });
  b.add(cyl(45e-4, 0.02, 8), "metal.chrome", { p: [0, 0.012, 0] });
  bx(b, 9e-3, 0.018, 0.016, M(15921126, "gloss"), [0, L - 0.01, 6e-3], 3e-3);
  const a = [0, 0.074, 0.017];
  const e = [0, L - 0.012, 0.012];
  b.add(rbox(9e-3, e[1] - a[1], 26e-4, 1e-3), M(15985880, "matte"), { p: [0, (a[1] + e[1]) / 2, (a[2] + e[2]) / 2] });
  return { a, e };
}
function trumpet(b, look, trombone = false) {
  const len = trombone ? 0.7 : 0.48;
  const bellR = trombone ? 0.1 : 0.062;
  b.add(faceZ(lathe([[6e-3, 0], [8e-3, len * 0.55], [0.014, len * 0.82], [0.03, len * 0.94], [bellR, len], [bellR - 3e-3, len], [0.028, len * 0.95], [0.012, len * 0.83], [4e-3, len * 0.55], [4e-3, 0]], 20, 40)), look);
  b.add(faceZ(cyl(7e-3, 0.02, 10)), "metal.chrome", { p: [0, 0, -0.016] });
  if (trombone) {
    for (const x of [-0.04]) {
      b.add(rod([0, -2e-3, 0.04], [x, -2e-3, 0.04], 6e-3, 6e-3, 6), look);
      b.add(rod([x, -2e-3, 0.04], [x, -2e-3, 0.75], 6e-3, 6e-3, 6), look);
      b.add(rod([0, -2e-3, 0.75], [x, -2e-3, 0.75], 6e-3, 6e-3, 6), look);
    }
    return;
  }
  b.add(sweep([[0, 0, 0.08], [0, -0.035, 0.11], [0, -0.05, 0.2], [0, -0.04, 0.33], [0, -6e-3, 0.36]], 6e-3, { seg: 14, radial: 6 }), look);
  for (let i = 0; i < 3; i++) {
    b.add(cyl(9e-3, 0.075, 10), look, { p: [0, -0.06, 0.16 + i * 0.024] });
    b.add(cyl(75e-4, 0.012, 10), "paint.white", { p: [0, 0.015, 0.16 + i * 0.024] });
  }
}
function musicStand(b, h, look, wide = false, lite = false, tilt = -0.4, deskLook = look) {
  tripod(b, 0, 0, h - 0.04, 0.22, look, "rubber.black", 8e-3);
  const W = wide ? 0.62 : 0.5;
  const Hd = wide ? 0.38 : 0.33;
  const centre = [0, h + Hd * 0.36, 0.03];
  const d = b.at({ p: centre, r: [tilt, 0, 0] });
  d.add(rbox(W, Hd, 8e-3, 3e-3), deskLook);
  d.add(rbox(W, 0.01, 0.032, 3e-3), deskLook, { p: [0, -Hd / 2, 0.015] });
  for (const s of [-1, 1]) {
    d.add(rbox(0.205, 0.29, 2e-3, 8e-4), "paper.white", { p: [s * 0.106, 0.012, 5e-3] });
    if (!lite)
      for (let r = 0; r < 6; r++) for (let l = 0; l < 3; l++) d.add(cbox(0.17, 16e-4, 8e-4), "ink", { p: [s * 0.106, 0.13 - r * 0.045 - l * 6e-3, 63e-4] });
  }
  b.add(rod([0, h - 0.06, 0], d.point([0, -0.02, -6e-3]), 65e-4), look);
  return centre;
}
function chair(b, seatY, look, frame) {
  b.add(cbox(0.42, 0.035, 0.42, 0.01), look, { p: [0, seatY - 0.0175, 0] });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(rod([sx * 0.18, seatY - 0.03, sz * 0.18], [sx * 0.19, 0, sz * 0.19], 9e-3, 9e-3, 5), frame);
  for (const sx of [-1, 1]) b.add(rod([sx * 0.17, seatY - 0.02, -0.19], [sx * 0.17, seatY + 0.4, -0.23], 9e-3, 9e-3, 5), frame);
  b.add(cbox(0.4, 0.2, 0.025, 8e-3), look, { p: [0, seatY + 0.3, -0.22], r: [-0.1, 0, 0] });
}
function knobAt(b, p, r, look, pointer = "paint.white") {
  b.add(lathe([[0, 0], [r, 0], [r * 0.92, r * 1.1], [0, r * 1.2]], 10, 40), look, { p });
  b.add(cbox(r * 0.18, r * 0.12, r * 0.8), pointer, { p: [p[0], p[1] + r * 1.2, p[2] + r * 0.4] });
}
const lib35 = {
  // ============================================================ drum kit
  drumKit: {
    desc: 'Drum kit, 1.6 x 1.45 x 1.3 m: 22" bass drum (logo head faces +Z), snare on a stand, two rack toms, floor tom, hi-hat, crash and ride cymbals on stands, throne; electronic variant has mesh pads on a rack and a glowing module; neon variant has glowing rim rings and dark hardware. Strike anchors pad0 snare, pad1 / pad2 rack toms, pad3 floor tom, pad4 kick, pad5 hi-hat, pad6 crash, pad7 ride; cymbal parts crash / ride / hihat swing about their stand tops; seat on the throne (drummer faces +Z)',
    category: "music",
    tags: ["drums", "drum kit", "drum set", "percussion", "band", "rock", "music studio", "cymbal", "snare", "electronic drums"],
    variants: ["full", "electronic", "neon"],
    slots: { shell: "paint.primary", head: "fabric.light", hardware: "metal.chrome", cymbal: "metal.brass", seat: "plastic.grey" },
    anchors: ["pad0", "pad1", "pad2", "pad3", "pad4", "pad5", "pad6", "pad7", "crash", "ride", "hihat", "seat"],
    budget: "large",
    heroScale: 1,
    states: {
      wobble: {
        desc: "crash / ride cymbal swing (radians-ish, -1..1); animate after a hit",
        default: 0,
        range: [-1, 1],
        apply: (obj, v) => {
          var _a;
          for (const n of ["crash", "ride"]) {
            const p = obj.getObjectByName(n);
            if (p) p.rotation.x = ((_a = p.userData).rx0 ?? (_a.rx0 = p.rotation.x)) + 0.3 * Number(v);
          }
        }
      }
    },
    gallery: { electronic: { variant: "electronic" }, neon: { variant: "neon", theme: "neonNight" } },
    build(c) {
      const b = c.b;
      const elec = c.variant === "electronic";
      const neon = c.variant === "neon";
      const shell = c.m("shell", elec ? "plastic.dark" : void 0);
      const hw = c.m("hardware", elec ? "metal.dark" : neon ? M(2236970, "metal") : void 0);
      const rimGlow = neon ? M("glow.interact") : null;
      const rims = (bb, r, d) => {
        if (!rimGlow) return;
        bb.add(torus(r + 9e-3, 85e-4, 4, 32).rotateX(PI / 2), rimGlow, { p: [0, d - 6e-3, 0] });
        bb.add(torus(r + 9e-3, 85e-4, 4, 32).rotateX(PI / 2), rimGlow, { p: [0, 6e-3, 0] });
      };
      const headL = elec ? M("fabric.dark") : c.m("head");
      const cym = elec ? M("rubber.black") : c.m("cymbal");
      const z0 = 0.15;
      const tz = -0.62 + z0;
      tripod(b, 0, tz, 0.46, 0.24, hw, "rubber.black", 0.012, PI / 6);
      b.add(lathe([[0, 0], [0.16, 0], [0.175, 0.025], [0.17, 0.06], [0.12, 0.08], [0, 0.085]], 24, 45), c.m("seat"), { p: [0, 0.46, tz] });
      b.add(ring(0.172, 7e-3, 24), neon ? M("glow.interact") : "metal.chrome", { p: [0, 0.47, tz] });
      b.mark("seat", [0, 0.545, tz]);
      const kr = elec ? 0.14 : 0.28;
      const kd = elec ? 0.06 : 0.4;
      const ky = elec ? 0.32 : 0.3;
      const kb = b.at({ p: [0, ky, -0.18 + z0], r: [PI / 2, 0, 0] });
      if (elec) {
        drum(kb, kr, kd, shell, hw, headL, 0, "plastic.dark");
        frameRail(b, { pts: [[-0.1, 0.01, -0.18 + z0], [-0.1, 0.42, -0.18 + z0]], look: hw, r: 0.012 });
        frameRail(b, { pts: [[0.1, 0.01, -0.18 + z0], [0.1, 0.42, -0.18 + z0]], look: hw, r: 0.012 });
        bx(b, 0.26, 0.02, 0.16, hw, [0, 0.012, -0.14 + z0], 6e-3);
      } else {
        drum(kb, kr, kd, shell, hw, headL, 8, neon ? M(2757696, "satin") : "paint.dark");
        rims(kb, kr, kd);
        if (neon) {
          const kf2 = -0.18 + kd + z0;
          b.add(torus(0.22, 8e-3, 6, 40), "glow.hot", { p: [0, ky, kf2 - 1e-3] });
          b.add(torus(0.12, 6e-3, 6, 32), "glow.interact", { p: [0, ky, kf2 - 1e-3] });
          for (let i = 0; i < 12; i++) {
            const a = i / 12 * TAU;
            b.add(cbox(6e-3, 0.05, 3e-3, 1e-3), i % 2 ? "glow.interact" : "glow.hot", { p: [Math.cos(a) * 0.17, ky + Math.sin(a) * 0.17, kf2 - 5e-4], r: [0, 0, a - PI / 2] });
          }
        }
        const kf = -0.18 + kd + z0;
        b.add(torus(kr + 4e-3, 0.011, 8, 40), shell, { p: [0, ky, kf - 6e-3] });
        b.add(torus(0.15, 6e-3, 6, 36), "paint.accent", { p: [0, ky, kf - 3e-3] });
        b.add(torus(0.165, 25e-4, 4, 36), c.m("cymbal", "paint.white"), { p: [0, ky, kf - 3e-3] });
        labelPlate(b.at({ p: [0, ky + 0.02, kf - 35e-4] }), { w: 0.2, h: 0.055, text: "IWSDK", bg: neon ? "#ff3fb4" : "#1e1f24", fg: neon ? "#1a0a24" : "#f5c84a", plate: false, t: 1e-3 });
        b.add(faceZ(cyl(0.05, 6e-3, 20)), "ink", { p: [0.13, ky - 0.12, kf - 4e-3] });
        b.add(torus(0.052, 5e-3, 6, 20), "rubber.black", { p: [0.13, ky - 0.12, kf + 1e-3] });
        for (const s of [-1, 1]) b.add(rod([s * 0.25, ky - 0.08, 0.05 + z0], [s * 0.36, 8e-3, 0.16 + z0], 7e-3, 6e-3, 6), hw);
        for (const s of [-1, 1]) b.add(sphere(0.012, 8, 6).scale(1, 0.6, 1), "rubber.black", { p: [s * 0.36, 8e-3, 0.16 + z0] });
      }
      const pz = -0.18 + z0 - 0.02;
      bx(b, 0.09, 0.012, 0.26, hw, [0, 8e-3, pz - 0.14], 4e-3);
      bx(b, 0.07, 0.01, 0.2, "metal.dark", [0, 0.04, pz - 0.15], 3e-3, [0.18, 0, 0]);
      for (const s of [-1, 1]) b.add(rod([s * 0.05, 0.01, pz - 0.03], [s * 0.05, 0.2, pz - 0.03], 6e-3), hw);
      b.add(rod([-0.05, 0.2, pz - 0.03], [0.05, 0.2, pz - 0.03], 6e-3), hw);
      b.add(rod([0, 0.2, pz - 0.03], [0, elec ? 0.32 : ky, pz - 0.01], 3e-3), hw);
      b.add(cyl(0.022, 0.03, 12).rotateX(PI / 2), "fabric.light", { p: [0, elec ? 0.32 : ky, pz - 0.02] });
      b.mark("pad4", [0, ky, -0.18 + z0 - 4e-3], [0, PI, 0]);
      const sx = 0.22;
      const sz = -0.38 + z0;
      const sTop = 0.64;
      const sd = elec ? 0.06 : 0.14;
      tripod(b, sx, sz, sTop - sd - 0.02, 0.22, hw, "rubber.black", 9e-3, 0.4);
      for (let i = 0; i < 3; i++) {
        const a = 0.4 + i / 3 * TAU;
        b.add(rod([sx, sTop - sd - 0.03, sz], [sx + Math.cos(a) * 0.15, sTop - sd + 0.01, sz + Math.sin(a) * 0.15], 5e-3, 5e-3, 5), hw);
      }
      const sb = b.at({ p: [sx, sTop - sd, sz], r: [-0.12, 0, 0] });
      drum(sb, elec ? 0.15 : 0.178, sd, shell, hw, headL, elec ? 0 : 8, elec ? "plastic.dark" : headL);
      rims(sb, 0.178, sd);
      if (elec) sb.add(ring(0.152, 8e-3, 32), "rubber.black", { p: [0, sd - 4e-3, 0] });
      b.mark("pad0", sb.point([0, sd - 4e-3, 0]));
      const toms = [
        [0.17, 0.13, 0.2, 0.84],
        [-0.17, 0.15, 0.22, 0.82]
      ];
      toms.forEach(([x, r, d, top], i) => {
        const rr = elec ? r * 0.85 : r;
        const dd = elec ? 0.06 : d;
        const tb = b.at({ p: [x, top - dd, -0.2 + z0], r: [-0.4, 0, x > 0 ? -0.12 : 0.12] });
        drum(tb, rr, dd, shell, hw, headL, elec ? 0 : 6, elec ? "plastic.dark" : headL);
        rims(tb, rr, dd);
        if (elec) tb.add(ring(rr + 2e-3, 8e-3, 28), "rubber.black", { p: [0, dd - 4e-3, 0] });
        b.mark(`pad${i + 1}`, tb.point([0, dd - 4e-3, 0]));
        const mount = tb.point([0, -0.01, 0.02]);
        b.add(rod(elec ? [x * 0.7, 0.5, -0.32 + z0] : [x * 0.5, ky + kr - 0.01, -0.02 + z0], mount, 85e-4, 85e-4, 8), hw);
      });
      const fx = -0.44;
      const fz = -0.32 + z0;
      const fr = elec ? 0.15 : 0.2;
      const fd = elec ? 0.06 : 0.36;
      const fTop = 0.6;
      const fb = b.at({ p: [fx, fTop - fd, fz], r: [-0.08, 0, 0] });
      drum(fb, fr, fd, shell, hw, headL, elec ? 0 : 8, elec ? "plastic.dark" : headL);
      rims(fb, fr, fd);
      if (elec) fb.add(ring(fr + 2e-3, 8e-3, 28), "rubber.black", { p: [0, fd - 4e-3, 0] });
      b.mark("pad3", fb.point([0, fd - 4e-3, 0]));
      if (elec) tripod(b, fx, fz, fTop - fd - 0.01, 0.2, hw, "rubber.black", 9e-3, 1);
      else
        for (let i = 0; i < 3; i++) {
          const a = 0.5 + i / 3 * TAU;
          const top = fb.point([Math.cos(a) * (fr + 0.02), fd * 0.7, Math.sin(a) * (fr + 0.02)]);
          b.add(rod(top, [fx + Math.cos(a) * (fr + 0.06), 0.012, fz + Math.sin(a) * (fr + 0.06)], 75e-4, 75e-4, 6), hw);
          b.add(sphere(0.013, 8, 6).scale(1, 0.6, 1), "rubber.black", { p: [fx + Math.cos(a) * (fr + 0.06), 8e-3, fz + Math.sin(a) * (fr + 0.06)] });
        }
      const hx = 0.52;
      const hz = -0.42 + z0;
      tripod(b, hx, hz, 0.9, 0.24, hw, "rubber.black", 9e-3, 0.2);
      b.add(rod([hx, 0.9, hz], [hx, 0.98, hz], 4e-3, 4e-3, 6), hw);
      bx(b, 0.07, 0.012, 0.24, hw, [hx, 0.015, hz - 0.14], 4e-3, [0.15, 0, 0]);
      cymbal(b, "hihatBottom", [hx, 0.9, hz], 0.18, cym, 0, false);
      const hh = cymbal(b, "hihat", [hx, 0.925, hz], 0.18, cym, 0, !elec);
      b.mark("pad5", [hx + 0.12, 0.93, hz - 0.03]);
      const boom = (x, z, h, tip, spin) => {
        tripod(b, x, z, h, 0.27, hw, "rubber.black", 95e-4, spin);
        b.add(sphere(0.016, 10, 8), "metal.dark", { p: [x, h, z] });
        const cw = [x + (x - tip[0]) * 0.18, h + (h - tip[1]) * 0.18, z + (z - tip[2]) * 0.18];
        b.add(rod(cw, tip, 75e-4, 65e-4, 8), hw);
        b.add(ellipsoid(0.012, 0.02, 0.012, 8, 6), "metal.dark", { p: cw });
      };
      const crashP = [0.46, elec ? 1.12 : 1.24, -0.08 + z0];
      boom(0.62, -0.02 + z0, 0.95, [crashP[0], crashP[1] - 0.03, crashP[2]], 0.9);
      const crashB = cymbal(b, "crash", crashP, elec ? 0.17 : 0.23, cym, -0.32, !elec);
      b.mark("pad6", [crashP[0], crashP[1] - 0.02, crashP[2] - 0.14]);
      const rideP = [-0.56, elec ? 0.96 : 1.04, -0.12 + z0];
      boom(-0.78, -0.04 + z0, 0.82, [rideP[0], rideP[1] - 0.03, rideP[2]], 0.3);
      const rideB = cymbal(b, "ride", rideP, elec ? 0.19 : 0.27, cym, -0.2, !elec);
      b.mark("pad7", [rideP[0] + 0.05, rideP[1] - 0.015, rideP[2] - 0.15]);
      if (elec) {
        for (const [pb, R2] of [[crashB, 0.17], [rideB, 0.19], [hh, 0.18]]) {
          pb.add(ring(R2 * 0.97, 5e-3, 32).scale(1, 0.7, 1), "plastic.grey", { p: [0, 4e-3 + cymbalTop(R2, R2 * 0.97) + 2e-3, 0] });
          pb.add(ring(R2 * 0.6, 3e-3, 28).scale(1, 0.6, 1), "paint.accent", { p: [0, 4e-3 + cymbalTop(R2, R2 * 0.6) + 15e-4, 0] });
        }
        frameRail(b, { pts: [[0.45, 0.01, -0.1 + z0], [0.45, 0.6, -0.1 + z0], [-0.45, 0.6, -0.1 + z0], [-0.45, 0.01, -0.1 + z0]], look: hw, r: 0.018 });
        frameRail(b, { pts: [[0.45, 0.5, -0.1 + z0], [0.45, 0.5, -0.4 + z0]], look: hw, r: 0.016 });
        frameRail(b, { pts: [[-0.45, 0.5, -0.1 + z0], [-0.45, 0.5, -0.45 + z0]], look: hw, r: 0.016 });
        for (const x of [0.45, -0.45]) bx(b, 0.08, 0.02, 0.36, hw, [x, 0.01, -0.12 + z0], 6e-3);
        const mb = b.at({ p: [0.3, 0.75, -0.14 + z0], r: [-0.5, PI, 0] });
        mb.add(rbox(0.2, 0.13, 0.05, 0.01), "plastic.dark");
        mb.add(cbox(0.19, 0.035, 4e-3, 1e-3), "metal.brushed", { p: [0, 0.042, 0.025] });
        for (let i = 0; i < 6; i++) mb.add(cbox(0.016, 0.01, 6e-3, 2e-3), i === 0 ? "glow.hot" : i < 3 ? "paint.accent" : "plastic.grey", { p: [-0.075 + i * 0.03, -0.018, 0.026] });
        mb.add(cbox(0.06, 8e-3, 3e-3, 1e-3), "paint.accent", { p: [-0.06, 0.052, 0.027] });
        mb.add(cbox(0.05, 0.04, 0.03, 6e-3), "metal.dark", { p: [0, -0.06, -0.03] });
        screenFace(mb.at({ p: [0, 0.02, 0.026] }), { w: 0.1, h: 0.045, bezel: 4e-3, depth: 4e-3 });
        for (let i = 0; i < 4; i++) knob(mb.at({ p: [-0.06 + i * 0.04, -0.04, 0.025] }), { r: 7e-3, look: "plastic.grey", name: `moduleKnob${i}` });
        lamp(mb, { r: 4e-3, look: "glow.ok", at: [0.085, 0.045, 0.025], name: "power" });
        b.add(rod([0.3, 0.6, -0.1 + z0], mb.point([0, -0.065, 0]), 8e-3), hw);
      }
    }
  },
  // ============================================================ drumsticks
  drumsticks: {
    desc: "Pair of drumsticks, 41 cm hickory (5A) with bead tips, a 6 cm grip-tape zone and a black ring, side by side 3 cm apart; or a pair of jazz brushes with rubber handles, coloured end caps and splayed fans of steel wires; held upright, tip up. Parts stickL / stickR (lift one out per hand). Anchors grip / tip (left stick, x = -1.5 cm), grip2 / tip2 (right stick)",
    category: "music",
    tags: ["drumstick", "drumsticks", "stick", "drums", "brush", "percussion", "rhythm", "pair"],
    variants: ["sticks", "brushes"],
    slots: { wood: "wood.light", tape: "rubber.accent", wire: "metal.steel" },
    anchors: ["grip", "tip", "grip2", "tip2"],
    tool: { shape: "stick", forward: [0, 1, 0] },
    heroScale: 1.3,
    gallery: { brushes: { variant: "brushes" } },
    build(c) {
      const L = 0.406;
      const one = (b, mirror) => {
        if (c.variant === "brushes") {
          b.add(lathe([[0, 0], [75e-4, 1e-3], [85e-4, 8e-3], [8e-3, 0.2], [68e-4, 0.205], [0, 0.205]], 14, 40), "rubber.grip");
          b.add(lathe([[62e-4, 0.2], [68e-4, 0.2], [68e-4, 0.27], [55e-4, 0.28], [0, 0.28]], 14, 40), "metal.chrome");
          for (let i = 0; i < 4; i++) b.add(lathe([[805e-5, 0.04 + i * 0.04], [815e-5, 0.041 + i * 0.04], [815e-5, 0.045 + i * 0.04], [805e-5, 0.046 + i * 0.04]], 14, 40), "metal.dark");
          const n = 18;
          for (let i = 0; i < n; i++) {
            const t = i / (n - 1) - 0.5;
            const zj = i * 7 % 5 / 5 - 0.5;
            const y0 = 0.272;
            const len = L - y0 - 6e-3 * (i * 3 % 4 / 3);
            const pts = [];
            for (let k = 0; k <= 4; k++) {
              const u = k / 4;
              const spread = 8e-3 + 0.067 * Math.pow(u, 1.6);
              pts.push([mirror * t * spread, y0 + len * u - 4e-3 * u * u * Math.abs(t) * 4, zj * (4e-3 + 0.01 * u) * Math.min(1, u * 3) + 4e-3 * Math.cos(t * 6) * u]);
            }
            pts[0] = [mirror * t * 6e-3, y0, zj * 3e-3];
            b.add(sweep(pts, 7e-4, { seg: 4, radial: 3 }), c.m("wire"));
          }
          b.add(lathe([[0, -5e-4], [82e-4, -5e-4], [92e-4, 4e-3], [92e-4, 0.014], [84e-4, 0.016], [0, 0.016]], 14, 40), c.m("tape"));
          b.add(lathe([[68e-4, 0.193], [86e-4, 0.195], [86e-4, 0.201], [68e-4, 0.203]], 14, 40), c.m("tape"));
          return;
        }
        b.add(lathe([[0, 0], [62e-4, 4e-4], [72e-4, 4e-3], [73e-4, L * 0.6], [6e-3, L * 0.78], [42e-4, L * 0.9], [26e-4, L * 0.965], [0, L * 0.966]], 14, 40), c.m("wood"));
        b.add(ellipsoid(42e-4, 68e-4, 42e-4, 10, 8), c.m("wood"), { p: [0, L - 68e-4, 0] });
        b.add(lathe([[75e-4, 0.03], [77e-4, 0.032], [77e-4, 0.088], [75e-4, 0.09]], 14, 40), c.m("tape"));
        b.add(lathe([[74e-4, 0.118], [752e-5, 0.119], [752e-5, 0.123], [74e-4, 0.124]], 14, 40), "ink");
      };
      const tipY = c.variant === "brushes" ? L - 0.01 : L;
      const sides = [["stickL", -1, "grip", "tip"], ["stickR", 1, "grip2", "tip2"]];
      for (const [name, s, g, t] of sides) {
        const br = c.variant === "brushes";
        const p = c.b.part(name, { p: [s * 0.015, 0, 0], r: [0, br ? 0.8 : 0, 0] });
        one(p, 1);
        c.b.mark(t, [s * 0.015, tipY, 0]);
        c.b.mark(g, [s * 0.015, 0.09, 0], gripRot([0, 1, 0], [0, 0, 1]));
      }
    }
  },
  // ============================================================ keyboard / piano
  piano: {
    desc: "Piano / keyboard with full-size keys: an 88-key upright piano by default (1.3 x 1.25 x 0.6 m, keys at 0.72 m), or a 1-octave (13 keys, 0.21 m) / 2-octave (25 keys, 0.37 m) tabletop keyboard, or a 37-key synth with wheels, knobs and a screen. Keys are parts key0..N (chromatic from the lowest note; pivot at the key back, rotation.x > 0 presses); brand label",
    category: "music",
    tags: ["piano", "keyboard", "synth", "synthesizer", "keys", "upright piano", "music lesson", "music studio", "midi"],
    variants: ["upright", "octave2", "octave1", "synth"],
    slots: { body: "plastic.dark", white: "plastic.white", black: "lacquer.black", accent: "paint.accent" },
    anchors: ["key0", "key12", "label", "top"],
    budget: "large",
    // the upright is a 1.35 m furniture hero; tabletop variants stay ~2-7k
    states: {
      pressed: {
        desc: "index of the pressed key (-1 = none); press several by rotating parts keyN yourself",
        default: -1,
        range: [-1, 87],
        apply: (obj, v) => {
          const k = Math.round(Number(v));
          obj.traverse((o) => {
            const m = /^key(\d+)$/.exec(o.name);
            if (m) o.rotation.x = Number(m[1]) === k ? 0.06 : 0;
          });
        }
      }
    },
    gallery: { octave2: { variant: "octave2" }, octave1: { variant: "octave1" }, synth: { variant: "synth", state: { pressed: 7 } }, upright: { variant: "upright", state: { pressed: 39 } } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const upright = v === "upright";
      const n = v === "octave1" ? 13 : v === "octave2" ? 25 : v === "synth" ? 37 : 88;
      const start = upright ? 9 : 0;
      const lay = keyLayout(n, start);
      const nW = lay.filter((k) => !k.black).length;
      const kw = 0.0235;
      const kl = upright ? 0.15 : 0.13;
      const bl = 0.095;
      const kb = upright ? 0.7 : 0.04;
      const kt = 0.022;
      const keysW = nW * kw;
      const white = c.m("white");
      const black = c.m("black");
      const bodyM = c.m("body", upright ? "lacquer.black" : void 0);
      const cheek = upright ? 0.05 : v === "synth" ? 0.08 : 0.012;
      const W = keysW + cheek * 2;
      const D = upright ? 0.3 : v === "synth" ? 0.24 : 0.2;
      const zFront = upright ? 0.27 : D / 2 - 8e-3;
      const zBack = zFront - kl;
      const blW = kw * 0.55;
      const blH = 95e-4;
      lay.forEach((k, i) => {
        const xw = -keysW / 2 + kw * (k.wi + 0.5);
        if (!k.black) {
          const p = b.part(`key${i}`, { p: [xw, kb + kt, zBack] });
          p.add(cbox(kw - 12e-4, kt, kl, 3e-3), white, { p: [0, -kt / 2, kl / 2] });
        } else {
          const p = b.part(`key${i}`, { p: [xw + kw / 2, kb + kt + blH, zBack] });
          p.add(cbox(blW, blH, bl, 25e-4), black, { p: [0, -blH / 2 + 4e-4, bl / 2 - 4e-3] });
        }
      });
      const bedM = M(921105, "matte");
      b.add(rbox(keysW + 2e-3, 4e-3, kl + 6e-3, 15e-4), bedM, { p: [0, kb + 15e-4, zBack + kl / 2] });
      b.add(rbox(keysW, 8e-3, 0.01, 2e-3), bedM, { p: [0, kb + kt + 3e-3, zBack - 6e-3] });
      if (!upright) {
        const pz0 = zBack - 0.012;
        const yP0 = kb + kt + 0.01;
        const yP1 = yP0 + 0.021;
        const bv = 6e-3;
        const prof = [
          [D / 2 - bv, bv],
          [D / 2 - bv, kb - bv],
          [pz0 - bv + 3e-3, kb - bv],
          [pz0 - bv, yP0 - bv],
          [-D / 2 + bv, yP1 - bv],
          [-D / 2 + bv, bv]
        ];
        b.add(extrude(roundShape(prof, [8e-3, 6e-3, 3e-3, 6e-3, 0.012, 8e-3], 3), W - 2 * bv, { bevel: bv, bevelSegs: 2 }).rotateY(-PI / 2), bodyM);
        const ch = v === "synth" ? kt + 0.016 : kt + 7e-3;
        for (const s of [-1, 1]) bx(b, cheek, ch, zFront - pz0, bodyM, [s * (W / 2 - cheek / 2), kb + ch / 2, (zFront + pz0) / 2], 4e-3);
        bx(b, keysW + 4e-3, 6e-3, 4e-3, c.m("accent"), [0, kb * 0.45, D / 2 + 12e-4], 18e-4);
        const ang = Math.atan2(yP1 - yP0, pz0 + D / 2);
        const run = pz0 + D / 2;
        const pf = (t, x, lift = 0) => b.at({ p: [x, yP0 + (yP1 - yP0) * t + lift, pz0 - run * t], r: [ang, 0, 0] });
        pf(0.5, 0).add(rbox(W - 0.012, 24e-4, run * 0.84, 8e-4), M(5659236, "matte"));
        pf(0.04, 0, 4e-4).add(rbox(W - 0.03, 16e-4, 35e-4, 7e-4), c.m("accent"));
        const small = v === "octave1";
        const gw = small ? 0.032 : 0.05;
        const gn = small ? 3 : 4;
        for (const s of [-1, 1]) {
          const g = pf(0.55, s * (keysW / 2 - gw / 2 - 6e-3), 12e-4);
          g.add(rbox(gw, 16e-4, run * 0.5, 8e-4), "plastic.grey");
          for (let r = 0; r < 3; r++) for (let q = 0; q < gn; q++) g.add(cyl(small ? 16e-4 : 2e-3, 8e-4, 6), "ink", { p: [(q - (gn - 1) / 2) * (gw / (gn + 0.5)), 5e-4, (r - 1) * run * 0.13] });
        }
        const nk = v === "synth" ? 8 : v === "octave2" ? 4 : 2;
        for (let i = 0; i < nk; i++) {
          const kx = (i - (nk - 1) / 2) * (small ? 0.024 : 0.03) - (v === "synth" ? 0.08 : 0);
          knobAt(pf(0.35, kx, 16e-4), [0, 0, 0], small ? 65e-4 : 75e-4, "plastic.grey", c.m("accent"));
        }
        labelPlate(pf(0.75, v === "synth" ? 0.2 : 0, 18e-4).at({ r: [-PI / 2, 0, 0] }), { w: small ? 0.05 : 0.07, h: 0.012, text: v === "synth" ? "NOVA-37" : "IWSDK", bg: "#2e3038", fg: "#f5c84a", plate: false });
        if (v === "synth") {
          screenFace(pf(0.5, 0.08, 16e-4).at({ r: [-PI / 2, 0, 0] }), { w: 0.1, h: 0.03, bezel: 4e-3, depth: 4e-3 });
          for (let i = 0; i < 2; i++) {
            const wx = -W / 2 + 0.03 + i * 0.03;
            b.add(rbox(0.022, 6e-3, 0.07, 2e-3), "ink", { p: [wx, kb + kt + 0.016, zBack + 0.07] });
            b.add(cyl(0.022, 0.012, 20).rotateZ(PI / 2), "rubber.grip", { p: [wx + 4e-3, kb + kt + 0.012, zBack + 0.07] });
          }
          for (let i = 0; i < 6; i++) button(pf(0.72, -0.18 + i * 0.03, 16e-4).at({ r: [-PI / 2, 0, 0] }), { r: 6e-3, look: i === 0 ? c.m("accent") : "plastic.grey", name: `synthBtn${i}` });
        }
        b.mark("top", [0, (yP0 + yP1) / 2, pz0 - run / 2]);
        return;
      }
      const H = 1.25;
      const cz = -0.3;
      const cd = 0.3;
      const caseFront = cz + cd;
      bx(b, W, H - 0.02, cd, bodyM, [0, (H - 0.02) / 2, cz + cd / 2], 0.01);
      bx(b, W + 0.03, 0.03, cd + 0.04, bodyM, [0, H - 0.015, cz + cd / 2 + 0.01], 8e-3);
      bx(b, W, 0.06, zFront - caseFront + 0.03, bodyM, [0, kb - 0.03, (zFront + caseFront) / 2 + 0.01], 8e-3);
      bx(b, keysW + 0.01, 0.025, 0.012, bodyM, [0, kb + 2e-3, zFront + 0.012], 4e-3);
      const armProf = smoothPath(
        [
          [caseFront - 0.01, kb - 0.06, 1],
          [zFront + 0.012, kb - 0.06, 1],
          [zFront + 0.034, kb - 0.035],
          [zFront + 0.036, kb + 0.01],
          [zFront + 0.016, kb + 0.05],
          [zFront - 0.04, kb + 0.06],
          [caseFront + 0.08, kb + 0.075],
          [caseFront + 0.03, kb + 0.14],
          [caseFront - 0.01, kb + 0.16, 1],
          [caseFront - 0.01, kb - 0.06, 1]
        ],
        2
      );
      for (const s of [-1, 1]) {
        const ax = s * (W / 2 - cheek / 2);
        b.add(extrude(shapeOf(armProf.slice(0, -1)), cheek - 8e-3, { bevel: 4e-3, bevelSegs: 1 }).rotateY(-PI / 2), bodyM, { p: [ax, 0, 0] });
        b.add(torus(0.024, 6e-3, 5, 14).rotateY(PI / 2), bodyM, { p: [s * (W / 2 + 1e-3), kb - 4e-3, zFront + 6e-3] });
        b.add(sphere(9e-3, 10, 8).scale(0.5, 1, 1), "metal.brass", { p: [s * (W / 2 + 2e-3), kb - 4e-3, zFront + 6e-3] });
        bx(b, 0.05, kb - 0.06, 0.05, bodyM, [s * (W / 2 - 0.03), (kb - 0.06) / 2, zFront - 0.02], 0.01);
        bx(b, 0.06, 0.05, zFront - caseFront + 0.06, bodyM, [s * (W / 2 - 0.03), 0.025, (zFront + caseFront) / 2], 0.01);
        b.add(sphere(0.018, 10, 8), "metal.brass", { p: [s * (W / 2 - 0.03), 0.012, zFront + 0.02] });
      }
      const fbz = caseFront + 0.03;
      bx(b, keysW + 0.02, 0.1, 0.022, bodyM, [0, kb + 0.08, fbz], 8e-3, [-0.15, 0, 0]);
      b.add(rod([-(keysW + 0.02) / 2, kb + 0.132, fbz + 0.016], [(keysW + 0.02) / 2, kb + 0.132, fbz + 0.016], 0.013, 0.013, 12), bodyM);
      b.add(rod([-(keysW + 0.02) / 2, kb + 0.032, zFront + 0.016], [(keysW + 0.02) / 2, kb + 0.032, zFront + 0.016], 35e-4, 35e-4, 6), "metal.brass");
      labelPlate(b.at({ p: [0, kb + 0.075, fbz + 0.0125], r: [-0.15, 0, 0] }), { w: 0.12, h: 0.022, text: "IWSDK", bg: "#1b191c", fg: "#d9a441", plate: false });
      const md = b.at({ p: [0, kb + 0.17, caseFront + 0.03], r: [-0.12, 0, 0] });
      md.add(rbox(keysW * 0.7, 0.3, 0.018, 8e-3), bodyM, { p: [0, 0.15, 0] });
      md.add(rbox(keysW * 0.62, 0.23, 6e-3, 4e-3), "wood.dark", { p: [0, 0.155, 9e-3] });
      for (const s of [-1, 1]) md.add(rbox(keysW * 0.63, 4e-3, 4e-3, 15e-4), "metal.brass", { p: [0, 0.155 + s * 0.117, 0.011] });
      for (const s of [-1, 1]) md.add(rbox(4e-3, 0.238, 4e-3, 15e-4), "metal.brass", { p: [s * keysW * 0.316, 0.155, 0.011] });
      const mdW = keysW * 0.7;
      for (const s of [-1, 1]) {
        md.add(rbox(mdW, 0.014, 0.012, 4e-3), bodyM, { p: [0, 0.15 + s * 0.143, 0.012] });
        md.add(rbox(0.014, 0.3, 0.012, 4e-3), bodyM, { p: [s * (mdW / 2 - 7e-3), 0.15, 0.012] });
      }
      bx(b, keysW + 0.01, 0.04, 0.014, bodyM, [0, kb + kt + 0.02, zBack - 0.013], 4e-3);
      bx(b, keysW, 5e-3, 4e-3, M(9183014, "matte"), [0, kb + kt + 35e-4, zBack - 45e-4], 15e-4);
      bx(b, keysW * 0.6, 3e-3, 2e-3, "metal.brass", [0, kb + kt + 0.03, zBack - 55e-4], 1e-3);
      bx(b, keysW * 0.72, 0.022, 0.06, bodyM, [0, kb + 0.17, caseFront + 0.045], 8e-3);
      panelInset(b.at({ p: [0, kb + 0.5, caseFront - 3e-3] }), { w: W - 0.12, h: H - kb - 0.56, t: 0.016, look: bodyM, panel: "wood.dark", style: "raised", face: false });
      panelInset(b.at({ p: [0, 0.07, caseFront + 2e-3] }), { w: W - 0.14, h: kb - 0.14, t: 0.02, look: bodyM, panel: bodyM, style: "raised" });
      bx(b, 0.24, 0.03, 0.06, bodyM, [0, 0.07, caseFront + 0.02], 8e-3);
      for (let i = 0; i < 3; i++) {
        const px = (i - 1) * 0.07;
        b.add(rod([px, 0.085, caseFront + 0.03], [px, 0.07, caseFront + 0.13], 8e-3, 0.012, 8), "metal.brass");
        b.add(sphere(0.013, 8, 6).scale(1.4, 0.6, 1.6), "metal.brass", { p: [px, 0.07, caseFront + 0.13] });
      }
      bx(b, W - 0.08, H - 0.12, 0.012, "wood.raw", [0, H / 2, cz - 4e-3], 4e-3);
      for (const x of [-0.45, 0, 0.45]) bx(b, 0.07, H - 0.06, 0.05, "wood.mid", [x, H / 2, cz - 0.02], 8e-3);
      bx(b, W - 0.06, 0.06, 0.04, "wood.mid", [0, 0.12, cz - 0.016], 8e-3);
      for (const s of [-1, 1]) b.add(cyl(6e-3, 0.08, 8).rotateZ(PI / 2), "metal.brass", { p: [s * 0.4 + 0.04, H, cz + 0.02] });
      b.mark("top", [0, H, cz + cd / 2]);
    }
  },
  // ============================================================ xylophone / marimba / glockenspiel
  xylophone: {
    desc: "Mallet percussion: rainbow xylophone (12 diatonic bars, 0.46 m, tabletop), concert marimba (37 rosewood bars C3-C6 in two rows, brass resonator tubes, 1.35 x 0.92 m frame on casters) or desk glockenspiel (25 steel bars in a felt-lined case). Strike anchors bar0..N at each bar centre in pitch order (+Z up from the bar)",
    category: "music",
    tags: ["xylophone", "marimba", "glockenspiel", "percussion", "mallet", "bars", "music lesson", "kids", "orchestra"],
    variants: ["xylophone", "marimba", "desk"],
    slots: { frame: "wood.mid", bars: "wood.mid", resonator: "metal.brass", felt: "fabric.velvet" },
    anchors: ["bar0", "bar7", "top"],
    budget: "medium",
    heroScale: 1.2,
    gallery: { marimba: { variant: "marimba" }, desk: { variant: "desk" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const barRot = [-PI / 2, 0, 0];
      if (v === "xylophone") {
        const n = 12;
        const pitch2 = 0.036;
        const bw = 0.03;
        const cols = [14826299, 15890222, 16106030, 8044867, 3124843, 3123657, 3960790, 8082889, 13716128, 14826299, 15890222, 16106030];
        const len = (i) => 0.21 - 0.09 * i / (n - 1);
        const X = (i) => (i - (n - 1) / 2) * pitch2;
        const railH = 0.032;
        const frame2 = c.m("frame");
        for (const s of [-1, 1]) {
          const a = [X(0) - 0.035, railH / 2, s * len(0) * 0.28];
          const e = [X(n - 1) + 0.035, railH / 2, s * len(n - 1) * 0.28];
          const dx = e[0] - a[0];
          const dz = e[2] - a[2];
          const L = Math.hypot(dx, dz);
          b.add(rbox(L, railH, 0.026, 6e-3), frame2, { p: [(a[0] + e[0]) / 2, railH / 2, (a[2] + e[2]) / 2], r: [0, -Math.atan2(dz, dx), 0] });
          b.add(rbox(L - 0.01, 4e-3, 0.012, 18e-4), c.m("felt"), { p: [(a[0] + e[0]) / 2, railH + 2e-3, (a[2] + e[2]) / 2], r: [0, -Math.atan2(dz, dx), 0] });
        }
        bx(b, 0.026, railH, len(0) * 0.56 + 0.026, frame2, [X(0) - 0.048, railH / 2, 0], 6e-3);
        bx(b, 0.026, railH, len(n - 1) * 0.56 + 0.026, frame2, [X(n - 1) + 0.048, railH / 2, 0], 6e-3);
        for (let i = 0; i < n; i++) {
          const l = len(i);
          const g = rbox(bw, 0.011, l, 4e-3);
          paint(g, () => cols[i]);
          b.add(g, "vc.gloss", { p: [X(i), railH + 4e-3 + 55e-4, 0] });
          for (const s of [-1, 1]) b.add(cyl(35e-4, 4e-3, 8), "metal.chrome", { p: [X(i), railH + 4e-3 + 0.011, s * l * 0.28] });
          b.mark(`bar${i}`, [X(i), railH + 0.015, 0], barRot);
        }
        b.mark("top", [0, railH + 0.015, 0]);
        return;
      }
      if (v === "desk") {
        const lay2 = keyLayout(25, 0);
        const nW2 = 15;
        const pitch2 = 0.026;
        const W = nW2 * pitch2 + 0.05;
        const D = 0.24;
        const H = 0.05;
        bx(b, W, H, D, c.m("frame", "plastic.dark"), [0, H / 2, 0], 8e-3);
        bx(b, W - 0.024, 4e-3, D - 0.024, c.m("felt"), [0, H + 5e-4, 0], 2e-3);
        for (const s of [-1, 1]) bx(b, 0.012, 8e-3, D * 0.6, "metal.chrome", [s * (W / 2 + 4e-3), H * 0.55, 0], 3e-3);
        lay2.forEach((k, i) => {
          const len = 0.11 - 0.045 * (i / 24);
          const x = -(nW2 * pitch2) / 2 + pitch2 * (k.wi + 0.5) + (k.black ? pitch2 / 2 : 0);
          const z = k.black ? -0.06 : 0.035;
          const y = H + 4e-3 + (k.black ? 6e-3 : 0);
          b.add(cbox(0.02, 6e-3, len, 2e-3), "metal.chrome", { p: [x, y + 3e-3, z] });
          if (k.black) b.add(rbox(0.016, 6e-3, 0.01, 2e-3), c.m("felt"), { p: [x, y - 3e-3, z] });
          b.mark(`bar${i}`, [x, y + 6e-3, z], barRot);
        });
        b.mark("top", [0, H + 0.02, 0]);
        return;
      }
      const lay = keyLayout(37, 0);
      const nW = 22;
      const pitch = 0.058;
      const keysW = nW * pitch;
      const topY = 0.88;
      const bars = c.m("bars", "wood.mid");
      const frame = c.m("frame", "wood.dark");
      const res = c.m("resonator");
      const tz = 0.13;
      const bz = -0.12;
      const xs = [];
      lay.forEach((k, i) => {
        const t = i / 36;
        const len = 0.42 - 0.2 * t;
        const bwid = 0.05 - 0.012 * t;
        const x = -keysW / 2 + pitch * (k.wi + 0.5) + (k.black ? pitch / 2 : 0);
        xs.push(x);
        const z = k.black ? bz : tz;
        const y = topY + (k.black ? 0.03 : 0);
        const g = cbox(bwid, 0.022, len, 5e-3);
        tint(g, (gx, _gy, gz) => 0.9 + 0.1 * Math.sin(gz * 60 + gx * 15 + i));
        b.add(g, bars, { p: [x, y - 0.011, z] });
        b.mark(`bar${i}`, [x, y, z], barRot);
        const tl = 0.5 - 0.42 * Math.pow(t, 0.7);
        b.add(lathe([[0, -tl], [0.02, -tl], [0.02, -6e-3], [0.017, 0], [0, 0]], 10, 40), res, { p: [x, y - 0.045, z] });
        b.add(cyl(0.021, 6e-3, 10), "metal.dark", { p: [x, y - 0.045 - tl - 2e-3, z] });
      });
      for (const [z, y] of [[tz + 0.13, topY - 0.03], [tz - 0.13, topY - 0.03], [bz + 0.12, topY], [bz - 0.12, topY]]) {
        bx(b, keysW + 0.04, 0.03, 0.03, frame, [0, y - 0.016, z], 6e-3);
        b.add(rbox(keysW + 0.02, 4e-3, 0.014, 2e-3), c.m("felt"), { p: [0, y - 5e-4, z] });
      }
      for (const z of [tz, bz]) b.add(rod([-keysW / 2 - 0.02, topY - 0.06, z + 0.03], [keysW / 2 + 0.02, topY - 0.06, z + 0.03], 6e-3), "metal.dark");
      for (const s of [-1, 1]) {
        const ex = s * (keysW / 2 + 0.06);
        bx(b, 0.05, 0.08, 0.5, frame, [ex, topY - 0.06, 0], 0.012);
        b.add(rod([ex, 0.1, 0], [ex, topY - 0.08, 0], 0.025, 0.025, 12), frame);
        bx(b, 0.06, 0.05, 0.56, frame, [ex, 0.09, 0], 0.012);
        for (const sz of [-1, 1]) {
          b.add(cyl(0.012, 0.03, 8), "metal.dark", { p: [ex, 0.035, sz * 0.25] });
          b.add(cyl(0.024, 0.02, 14).rotateZ(PI / 2), "rubber.black", { p: [ex - 0.01, 0.024, sz * 0.25] });
        }
        b.add(sphere(0.03, 10, 8), "metal.brass", { p: [ex, 0.36, 0] });
      }
      b.add(rod([-keysW / 2 - 0.06, 0.2, 0], [keysW / 2 + 0.06, 0.2, 0], 0.016, 0.016, 10), "metal.dark");
      b.mark("top", [0, topY + 0.05, 0]);
    }
  },
  // ============================================================ mallets
  instrumentMallet: {
    desc: "Percussion mallet: yarn-wound marimba mallet (38 cm rattan), hard rubber xylophone mallet (34 cm) or a padded gong beater (40 cm, 10 cm oblate felt disc head with a wrapped band); held upright, head up. Anchors grip, strike (head surface, +Z)",
    category: "music",
    tags: ["mallet", "beater", "stick", "xylophone", "marimba", "gong", "percussion", "steel drum"],
    variants: ["yarn", "rubber", "gong"],
    slots: { shaft: "bamboo", head: "fabric.secondary", grip: "rubber.grip" },
    anchors: ["grip", "strike"],
    tool: { shape: "stick", forward: [0, 1, 0], tip: "strike" },
    heroScale: 1.3,
    gallery: { rubber: { variant: "rubber" }, gong: { variant: "gong" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      if (v === "gong") {
        const L2 = 0.3;
        b.add(lathe([[0, 0], [0.011, 1e-3], [0.0125, 8e-3], [0.012, L2 * 0.45], [95e-4, L2], [0, L2]], 14, 40), c.m("shaft", "wood.dark"));
        b.add(lathe([[0.013, 0.02], [0.0135, 0.022], [0.0135, 0.12], [0.013, 0.122]], 14, 40), c.m("grip"));
        b.add(ring(0.0105, 2e-3, 14), "metal.brass", { p: [0, L2 - 0.01, 0] });
        const hr = 0.05;
        const hy = L2 + hr * 0.82;
        const headM = c.m("head", "fabric.velvet");
        b.add(ellipsoid(hr, hr, hr * 0.82, 20, 14), headM, { p: [0, hy, 0] });
        b.add(torus(hr * 0.9, hr * 0.26, 8, 28).scale(1, 1, 1.45), M(3806228, "matte"), { p: [0, hy, 0] });
        for (const s of [-1, 1]) b.add(faceZ(cyl(8e-3, 3e-3, 12)), "metal.brass", { p: [0, hy, s > 0 ? hr * 0.82 - 1e-3 : -hr * 0.82 - 2e-3] });
        b.mark("strike", [0, hy, hr * 0.82]);
        b.mark("grip", [0, 0.07, 0], gripRot([0, 1, 0], [0, 0, 1]));
        return;
      }
      const rub = v === "rubber";
      const L = rub ? 0.31 : 0.36;
      const shaft = c.m("shaft", rub ? "wood.light" : void 0);
      b.add(lathe([[0, 0], [48e-4, 5e-4], [55e-4, 4e-3], [52e-4, L * 0.6], [46e-4, L], [0, L]], 10, 40), shaft);
      b.add(lathe([[59e-4, 0.012], [63e-4, 0.014], [63e-4, 0.11], [59e-4, 0.112]], 12, 40), c.m("grip"));
      if (rub) {
        const r = 0.0145 * 1.3;
        b.add(sphere(r, 16, 12), c.m("head", "rubber.accent"), { p: [0, L + r * 0.75, 0] });
        b.mark("strike", [0, L + r * 0.75, r]);
      } else {
        const rx = 0.017 * 1.3;
        const ry = 0.02 * 1.3;
        b.add(ellipsoid(rx, ry, rx, 16, 12), c.m("head"), { p: [0, L + ry * 0.7, 0] });
        for (const k of [-0.5, 0, 0.5]) b.add(ring(rx * Math.sqrt(1 - k * k) + 6e-4, 11e-4, 20), c.m("head"), { p: [0, L + ry * 0.7 + k * ry, 0] });
        b.mark("strike", [0, L + ry * 0.7, rx]);
      }
      b.mark("grip", [0, 0.06, 0], gripRot([0, 1, 0], [0, 0, 1]));
    }
  },
  // ============================================================ guitar
  guitar: {
    desc: "Guitar standing on its body end, front +Z: solid-body electric (0.97 m, double cutaway with a long upper horn, lower-half white pickguard, 3 black pickups), sunburst electric (amber-to-dark radial burst), dreadnought acoustic (1.0 m, sound hole + rosette) or 4-string electric bass (1.16 m). Recolour slots body / pickguard / headstock / neck / hardware for configurators. Anchors grip (neck), grip2 + strum (strum zone over the pickups / sound hole), string0..N (mid-string points, low string first), label (headstock logo)",
    category: "music",
    tags: ["guitar", "electric guitar", "acoustic guitar", "bass", "bass guitar", "band", "rock", "guitar shop", "configurator", "stage"],
    variants: ["electric", "acoustic", "bass", "sunburst"],
    slots: { body: "paint.primary", pickguard: "plastic.white", headstock: "wood.light", neck: "wood.light", hardware: "metal.chrome" },
    anchors: ["grip", "grip2", "strum", "string0", "string3", "label"],
    tool: { shape: "stick", forward: [0, 1, 0], twoHanded: "grip2" },
    heroScale: 1,
    gallery: { acoustic: { variant: "acoustic" }, bass: { variant: "bass", slots: { body: "paint.secondary", pickguard: "plastic.white" } }, sunburst: { variant: "sunburst", slots: { headstock: "wood.dark" } } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const ac = v === "acoustic";
      const bass = v === "bass";
      const hw = c.m("hardware");
      const neckM = c.m("neck");
      const fbM = M(3875864, "satin");
      const T = ac ? 0.1 : 0.044;
      const front = T / 2;
      let outline;
      if (ac) {
        outline = mirrored([[0, 0], [0.08, 3e-3], [0.14, 0.02], [0.178, 0.054], [0.196, 0.1], [0.196, 0.15], [0.184, 0.195], [0.163, 0.232], [0.145, 0.262], [0.14, 0.29], [0.143, 0.325], [0.149, 0.375], [0.142, 0.428], [0.118, 0.468], [0.072, 0.494], [0, 0.503]], 4);
      } else {
        const sx = bass ? 1.06 : 1;
        const sy = bass ? 1.12 : 1;
        const raw = [[0, 0], [0.1, 8e-3], [0.158, 0.05], [0.168, 0.12], [0.15, 0.19], [0.133, 0.235], [0.142, 0.29], [0.15, 0.34], [0.143, 0.384], [0.122, 0.414], [0.096, 0.424], [0.074, 0.41], [0.056, 0.386], [0.038, 0.368, 1], [-0.032, 0.368, 1], [-0.047, 0.386], [-0.062, 0.424], [-0.084, bass ? 0.49 : 0.456], [-0.112, bass ? 0.488 : 0.455], [-0.136, 0.43], [-0.15, 0.385], [-0.153, 0.335], [-0.138, 0.272], [-0.128, 0.235], [-0.15, 0.17], [-0.168, 0.1], [-0.155, 0.04], [-0.1, 8e-3], [0, 0]];
        outline = smoothPath(raw.map(([x, y, h]) => h ? [x * sx, y * sy, 1] : [x * sx, y * sy]), 3).slice(0, -1);
      }
      const burst = v === "sunburst";
      const bodyM = c.m("body", ac ? "wood.raw" : burst ? "wood.light" : void 0);
      if (ac) {
        b.add(extrude(shapeOf(outline), T - 4e-3, { bevel: 4e-3, curveSegs: 4 }), "wood.dark");
        const cy = 0.25;
        const inset = outline.map(([x, y]) => [x * 0.985, cy + (y - cy) * 0.988]);
        b.add(extrude(shapeOf(inset), 2e-3, { bevel: 8e-4, bevelSegs: 1, curveSegs: 4 }), bodyM, { p: [0, 0, front - 5e-4] });
        b.add(faceZ(cyl(0.045, 1e-3, 28)), M(1314829, "matte"), { p: [0, 0.33, front + 26e-4] });
        b.add(faceZ(lathe([[0.049, 0], [0.058, 0], [0.058, 8e-4], [0.049, 8e-4]], 36, 0)), M(15391932, "satin"), { p: [0, 0.33, front + 24e-4] });
        for (const rr of [0.0482, 0.0588]) b.add(torus(rr, 11e-4, 4, 36), "ink", { p: [0, 0.33, front + 31e-4] });
        b.add(torus(0.0535, 7e-4, 4, 36), "wood.dark", { p: [0, 0.33, front + 31e-4] });
        b.add(extrude(roundShape([[-0.09, -0.016], [0.09, -0.016], [0.09, 8e-3], [0.045, 0.021], [-0.045, 0.021], [-0.09, 8e-3]], 6e-3, 3), 9e-3, { bevel: 25e-4, bevelSegs: 2 }), M(2759186, "satin"), { p: [0, 0.115, front + 68e-4] });
        bx(b, 0.09, 4e-3, 6e-3, "paint.white", [0, 0.124, front + 0.0145], 15e-4);
        for (let i = 0; i < 6; i++) b.add(sphere(36e-4, 8, 6), "paint.white", { p: [-0.03 + i * 0.012, 0.106, front + 0.0135] });
        const pg = smoothPath([[0.06, 0.31], [0.1, 0.27], [0.12, 0.22], [0.1, 0.19], [0.07, 0.21], [0.055, 0.27], [0.06, 0.31]], 4);
        b.add(extrude(shapeOf(pg), 12e-4, { bevel: 5e-4, bevelSegs: 1 }), c.m("pickguard", "wood.dark"), { p: [-0.145, -0.035, front + 26e-4] });
      } else {
        if (burst) {
          const bodyG = extrude(shapeOf(outline), T - 0.016, { bevel: 8e-3, bevelSegs: 2, curveSegs: 3 });
          tint(bodyG, () => [0.32, 0.17, 0.09]);
          b.add(bodyG, bodyM);
          const N = outline.length;
          const cxy = [0, 0.2];
          const top = surface(N, 4, (u, v2) => {
            const [x, y] = outline[Math.round(u * N) % N];
            const k = 1 - v2;
            return [cxy[0] + (x - cxy[0]) * k * 0.985, cxy[1] + (y - cxy[1]) * k * 0.985, front + 4e-4];
          }, { closedU: true });
          tint(top, (x, y) => {
            const r = Math.min(1, Math.hypot(x / 0.165, (y - 0.2) / 0.27));
            const t = Math.min(1, Math.max(0, (r - 0.35) / 0.65)) ** 1.6;
            return [1.18 - 0.86 * t, 0.98 - 0.81 * t, 0.5 - 0.41 * t];
          });
          b.add(top, bodyM);
        } else b.add(extrude(shapeOf(outline), T - 0.016, { bevel: 8e-3, bevelSegs: 2, curveSegs: 3 }), bodyM);
        const npY = (bass ? 0.4 : 0.37) - 6e-3;
        bx(b, 0.05, 0.064, 3e-3, hw, [0, npY, -front - 5e-4], 6e-3);
        for (const sx of [-1, 1]) for (const sy of [-1, 1]) b.add(faceZ(cyl(34e-4, 2e-3, 8)), "metal.dark", { p: [sx * 0.016, npY + sy * 0.022, -front - 2e-3] });
        const pgPts = bass ? [[0.04, 0.42], [0.08, 0.36], [0.1, 0.27], [0.06, 0.22], [-0.02, 0.22], [-0.09, 0.27], [-0.12, 0.35], [-0.09, 0.42], [-0.04, 0.42]] : [[0.06, 0.238], [0.1, 0.215], [0.118, 0.17], [0.09, 0.105], [0.03, 0.09], [-0.04, 0.1], [-0.1, 0.135], [-0.118, 0.19], [-0.1, 0.232], [-0.05, 0.246], [0.02, 0.246]];
        const pg = smoothPath([...pgPts, pgPts[0]], 4).slice(0, -1);
        b.add(extrude(shapeOf(pg), 2e-3, { bevel: 8e-4, bevelSegs: 1 }), c.m("pickguard"), { p: [0, 0, front + 12e-4] });
        const pickY = bass ? [0.3] : [0.15, 0.205, 0.26];
        pickY.forEach((y, i) => {
          if (bass) {
            bx(b, 0.04, 0.022, 8e-3, "ink", [-0.014, y + 0.012, front + 5e-3], 4e-3);
            bx(b, 0.04, 0.022, 8e-3, "ink", [0.014, y - 0.012, front + 5e-3], 4e-3);
          } else {
            bx(b, 0.072, 0.018, 7e-3, M(1513242, "plastic"), [0, y, front + 5e-3], 4e-3, [0, 0, i === 0 ? 0.15 : 0]);
            for (let k = 0; k < 6; k++) b.add(cyl(22e-4, 12e-4, 6).rotateX(PI / 2), "metal.chrome", { p: [-0.025 + k * 0.01, y + (i === 0 ? (-0.025 + k * 0.01) * 0.15 : 0), front + 86e-4] });
          }
        });
        bx(b, bass ? 0.07 : 0.078, 0.034, 8e-3, hw, [0, 0.1, front + 4e-3], 3e-3);
        for (let k = 0; k < (bass ? 4 : 6); k++) bx(b, 8e-3, 0.01, 6e-3, hw, [(k - (bass ? 1.5 : 2.5)) * (bass ? 0.017 : 0.0105), 0.104, front + 0.01], 2e-3);
        const knobs = bass ? [[0.1, 0.14], [0.11, 0.1]] : [[0.088, 0.14], [0.105, 0.112], [0.112, 0.08]];
        for (const [x, y] of knobs) b.add(faceZ(lathe([[0, 0], [9e-3, 0], [85e-4, 0.012], [6e-3, 0.014], [0, 0.0145]], 14, 40)), "plastic.white", { p: [x, y, front + 2e-3] });
        if (!bass) bx(b, 6e-3, 0.02, 6e-3, "plastic.white", [0.07, 0.19, front + 5e-3], 2e-3, [0, 0, 0.6]);
        b.add(faceZ(cyl(0.012, 4e-3, 12)), hw, { p: [0.11, 0.05, front - 2e-3] });
      }
      const S = bass ? 0.864 : ac ? 0.645 : 0.648;
      const yBr = ac ? 0.12 : 0.1;
      const yNut = yBr + S;
      const y0 = ac ? 0.48 : 0.33;
      const wNut = bass ? 0.042 : 0.043;
      const wHeel = bass ? 0.062 : 0.056;
      const nz = front - 6e-3 + (ac ? 0 : 4e-3);
      const neckShape = polyShape([[-wHeel / 2, y0], [wHeel / 2, y0], [wNut / 2, yNut], [-wNut / 2, yNut]]);
      b.add(extrude(neckShape, 0.02, { bevel: 6e-3, bevelSegs: 2 }), neckM, { p: [0, 0, nz] });
      const fbStart = ac ? 0.5 : 0.36;
      const wAt = (y) => wHeel + (wNut - wHeel) * (y - y0) / (yNut - y0);
      const fz = nz + 0.016;
      b.add(extrude(polyShape([[-wAt(fbStart) / 2 + 1e-3, fbStart], [wAt(fbStart) / 2 - 1e-3, fbStart], [wNut / 2 - 1e-3, yNut], [-wNut / 2 + 1e-3, yNut]]), 4e-3, { bevel: 1e-3, bevelSegs: 1 }), fbM, { p: [0, 0, fz] });
      for (let k = 1; k <= 22; k++) {
        const y = yNut - S * (1 - Math.pow(2, -k / 12));
        if (y < fbStart + 4e-3) break;
        b.add(cbox(wAt(y) - 2e-3, 18e-4, 16e-4), hw, { p: [0, y, fz + 28e-4] });
        if ([3, 5, 7, 9, 15, 17].includes(k) || k === 12) {
          const yp = y + S * (Math.pow(2, -(k - 1) / 12) - Math.pow(2, -k / 12)) / 2;
          for (const dx of k === 12 ? [-0.01, 0.01] : [0]) b.add(faceZ(cyl(32e-4, 1e-3, 10)), "paint.white", { p: [dx, yp, fz + 21e-4] });
        }
      }
      bx(b, wNut, 5e-3, 6e-3, "paint.white", [0, yNut + 2e-3, fz + 3e-3], 15e-4);
      const hl = bass ? 0.21 : 0.19;
      const hsM = c.m("headstock", ac ? "wood.dark" : void 0);
      const hs = ac ? [[-0.026, 0], [0.026, 0], [0.04, 0.04], [0.042, hl - 0.03], [0.036, hl - 6e-3], [0, hl + 2e-3], [-0.036, hl - 6e-3], [-0.042, hl - 0.03], [-0.04, 0.04]] : [[-0.022, 0], [0.022, 0], [0.026, 0.03], [0.024, hl * 0.5], [0.032, hl * 0.66], [0.046, hl * 0.84], [0.04, hl * 0.97], [0.016, hl], [-0.01, hl * 0.95], [-0.024, hl * 0.82], [-0.036, hl * 0.42], [-0.034, hl * 0.16], [-0.026, 0.03]];
      const hsg = smoothPath([...hs, hs[0]], 3).slice(0, -1);
      b.add(extrude(shapeOf(hsg), 0.014, { bevel: 3e-3, curveSegs: 4 }), hsM, { p: [0, yNut + 4e-3, nz + 3e-3] });
      const hcx = 0;
      const hcy = hl * 0.5;
      const veneer = hsg.map(([x, y]) => [hcx + (x - hcx) * 0.86, hcy + (y - hcy) * 0.92]);
      b.add(extrude(shapeOf(veneer), 12e-4, { bevel: 4e-4, bevelSegs: 1 }), ac ? M(1708557, "gloss") : M(8014376, "gloss"), { p: [0, yNut + 4e-3, nz + 0.0138] });
      const nT = bass ? 4 : 6;
      for (let k = 0; k < nT; k++) {
        let x;
        let y;
        let side;
        if (ac) {
          side = k < 3 ? -1 : 1;
          x = side * 0.024;
          y = yNut + 0.05 + k % 3 * 0.045;
        } else {
          side = -1;
          x = -0.012;
          y = yNut + 0.035 + k * (hl - 0.06) / (nT - 1) * (bass ? 1 : 0.9);
        }
        b.add(faceZ(cyl(bass ? 75e-4 : 62e-4, 3e-3, 10)), hw, { p: [x, y, nz + 0.0126] });
        b.add(faceZ(cyl(bass ? 5e-3 : 38e-4, 0.014, 8)), hw, { p: [x, y, nz + 0.0135] });
        bx(b, 0.016, 0.014, 0.01, hw, [x + side * 6e-3, y, nz - 9e-3], 3e-3);
        b.add(rod([x + side * 0.012, y, nz - 9e-3], [x + side * (ac ? 0.032 : 0.036), y, nz - 9e-3], 35e-4, 35e-4, 6), hw);
        b.add(ellipsoid(ac ? 6e-3 : 8e-3, bass ? 0.02 : ac ? 0.012 : 0.016, 5e-3, 10, 6), hw, { p: [x + side * (ac ? 0.037 : 0.044), y, nz - 9e-3] });
      }
      labelPlate(b.at({ p: [ac ? 0 : 8e-3, yNut + hl * (ac ? 0.88 : 0.6), nz + 0.0105 + 2e-4] }), { w: 0.036, h: 0.011, text: ac ? "NOVA" : "Nova", bg: ac ? "#7e5132" : "#dcb07c", fg: "#1e1f24", plate: false, t: 1e-3 });
      const ns = bass ? 4 : 6;
      const sb = bass ? 0.057 : 0.052;
      const sn = bass ? 0.036 : 0.036;
      const sTop = fz + 45e-4;
      for (let k = 0; k < ns; k++) {
        const t = k / (ns - 1) - 0.5;
        const a = [t * sb, yBr + 4e-3, front + (ac ? 0.011 : 0.013)];
        const e = [t * sn, yNut + 2e-3, sTop + 2e-3];
        b.add(rod(a, e, (bass ? 11e-4 : 8e-4) - k * 8e-5, (bass ? 11e-4 : 8e-4) - k * 8e-5, 4), hw);
        const ym = (ac ? 0.33 : 0.22) + 0.05;
        const u = (ym - a[1]) / (e[1] - a[1]);
        b.mark(`string${k}`, [a[0] + (e[0] - a[0]) * u, ym, a[2] + (e[2] - a[2]) * u]);
      }
      b.add(sphere(6e-3, 8, 6), hw, { p: [0, 2e-3, 0] });
      b.mark("strum", [0, ac ? 0.3 : 0.2, front + 0.015]);
      b.mark("grip2", [0, ac ? 0.3 : 0.2, front + 0.03], gripRot([0, 1, 0], [0, 0, 1]));
      b.mark("grip", [0, yNut - 0.12, nz - 0.01], gripRot([0, 1, 0], [0, 0, 1]));
    }
  },
  // ============================================================ turntable / DJ deck
  turntable: {
    desc: "Turntables: DJ two-deck setup (1.2 x 0.13 x 0.37 m tabletop console: two direct-drive decks with vinyl, pitch faders and tonearms, a 2-channel mixer with EQ knobs, VU lamps, 8 glowing pads and a crossfader) or a home record player (0.44 m wooden plinth, smoked dust cover). Parts platterL / platterR spin about Y, tonearm (left) / tonearmR swing, crossfader slides on X, fader0 / fader1 slide on Z; anchors pad0..7 on the DJ mixer",
    category: "music",
    tags: ["turntable", "dj", "decks", "record player", "vinyl", "club", "party", "record lounge", "mixer", "scratch"],
    variants: ["dj", "home"],
    slots: { body: "metal.dark", mat: "fabric.dark", label: "paint.primary", accent: "glow.interact" },
    anchors: ["platterL", "tonearm", "top"],
    budget: "medium",
    states: {
      spin: { desc: "platter angle in turns (animate: spin += rpm / 60 * dt)", default: 0, range: [0, 1], apply: (obj, v) => ["platterL", "platterR"].forEach((n) => {
        const p = obj.getObjectByName(n);
        if (p) p.rotation.y = -Number(v) * TAU;
      }) },
      play: {
        desc: "playing: tonearms down on the records, strobe dots and start buttons lit; stopped: arms lifted back on their rests, lights off",
        default: true,
        apply: (obj, v) => {
          ["tonearm", "tonearmR"].forEach((n) => {
            const p = obj.getObjectByName(n);
            if (p) p.rotation.set(v ? 0 : -0.07, v ? -0.42 : 0, 0, "YXZ");
          });
          obj.traverse((o) => {
            if (/^(strobeLit|playLamp)[LR]$/.test(o.name)) o.visible = !!v;
            if (/^strobeOff[LR]$/.test(o.name)) o.visible = !v;
          });
        }
      },
      crossfader: { desc: "crossfader position -1 (left) .. 1 (right)", default: 0, range: [-1, 1], apply: (obj, v) => {
        var _a;
        const p = obj.getObjectByName("crossfader");
        if (p) p.position.x = ((_a = p.userData).x0 ?? (_a.x0 = p.position.x)) + 0.03 * Number(v);
      } },
      lid: { desc: "home record player dust cover open 0..1", default: 1, range: [0, 1], apply: (obj, v) => {
        const p = obj.getObjectByName("lid");
        if (p) p.rotation.x = -1.15 * Number(v);
      } }
    },
    gallery: { stopped: { state: { play: false, crossfader: -1 } }, home: { variant: "home" }, homeClosed: { variant: "home", state: { lid: 0, play: false } } },
    build(c) {
      const b = c.b;
      const home = c.variant === "home";
      const bodyM = c.m("body", home ? "wood.mid" : void 0);
      const deck = (cx, sfx) => {
        const W = home ? 0.44 : 0.45;
        const D = home ? 0.36 : 0.36;
        const H = home ? 0.1 : 0.075;
        const fy = home ? 0.02 : 0.012;
        bx(b, W, H - fy, D, bodyM, [cx, fy + (H - fy) / 2, 0], 0.01);
        if (home) bx(b, W - 0.01, 6e-3, D - 0.01, "metal.brushed", [cx, H + 1e-3, 0], 3e-3);
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cyl(0.025, fy, 6), "rubber.black", { p: [cx + sx * (W / 2 - 0.04), 0, sz * (D / 2 - 0.04)] });
        const top = H + (home ? 4e-3 : 0);
        const px = cx - 0.04;
        const pz = -5e-3;
        const plat = b.part(`platter${sfx}`, { p: [px, top, pz] });
        const pg = lathe([[0, 0], [0.152, 0], [0.155, 3e-3], [0.155, 0.016], [0.15, 0.019], [0, 0.019]], 28, 40);
        plat.add(pg, "metal.brushed");
        const lit = plat.part(`strobeLit${sfx}`);
        const dark = plat.part(`strobeOff${sfx}`);
        for (let i = 0; i < 12; i++) {
          const a = i / 12 * TAU;
          const dp = [Math.cos(a) * 0.1555, 9e-3, Math.sin(a) * 0.1555];
          lit.add(box(4e-3, 5e-3, 25e-4), "glow.hot", { p: dp, r: [0, -a, 0] });
          dark.add(box(4e-3, 5e-3, 25e-4), "metal.chrome", { p: dp, r: [0, -a, 0] });
        }
        plat.add(cyl(0.148, 3e-3, 28), c.m("mat"), { p: [0, 0.019, 0] });
        const rec = cyl(0.151, 25e-4, 28);
        tint(rec, (x, _y, z) => 0.75 + 0.25 * Math.abs(Math.sin(Math.hypot(x, z) * 260)));
        plat.add(rec, "lacquer.black", { p: [0, 0.022, 0] });
        plat.add(cyl(0.05, 6e-4, 20), c.m("label"), { p: [0, 0.0247, 0] });
        plat.add(cyl(0.012, 7e-4, 8), "paint.white", { p: [0, 0.0252, 0.02] });
        plat.add(cyl(35e-4, 0.018, 8), "metal.chrome", { p: [0, 0.02, 0] });
        const ax = px + 0.195;
        const az = pz - 0.11;
        b.add(cyl(0.03, 0.012, 14), "metal.chrome", { p: [ax, top, az] });
        b.add(cyl(4e-3, 0.035, 8), "metal.chrome", { p: [ax + 0.035, top, az + 0.2] });
        b.add(rbox(0.012, 6e-3, 0.012, 2e-3), "rubber.black", { p: [ax + 0.035, top + 0.037, az + 0.2] });
        const arm = b.part(sfx === "L" ? "tonearm" : "tonearmR", { p: [ax, top + 0.012, az] });
        arm.add(cyl(0.012, 0.03, 10), "metal.dark");
        arm.add(sweep([[0, 0.032, -0.05], [0, 0.034, 0.02], [5e-3, 0.034, 0.14], [0.03, 0.032, 0.22]], 35e-4, { seg: 10, radial: 6 }), "metal.chrome");
        arm.add(cyl(0.016, 0.026, 10).rotateX(PI / 2), "metal.dark", { p: [0, 0.032, -0.075] });
        arm.add(rbox(0.018, 8e-3, 0.035, 2e-3), "metal.dark", { p: [0.034, 0.03, 0.235], r: [0, 0.25, 0] });
        arm.add(rbox(0.01, 0.01, 0.012, 2e-3), c.m("label"), { p: [0.036, 0.022, 0.24] });
        if (home) {
          knob(b.at({ p: [cx + 0.17, H * 0.55, D / 2] }), { r: 0.012, look: "metal.brushed", name: `volume${sfx}` });
          lamp(b, { r: 4e-3, look: "glow.ok", at: [cx + 0.12, H * 0.55, D / 2], name: "power" });
          const lid = b.part("lid", { p: [cx, H + 6e-3, -D / 2 + 5e-3] });
          lid.add(rbox(W - 4e-3, 0.08, D - 6e-3, 8e-3), "glass.tinted", { p: [0, 0.04, D / 2 - 3e-3] });
          for (const sx of [-1, 1]) b.add(rbox(0.03, 0.014, 0.014, 3e-3), "metal.chrome", { p: [cx + sx * 0.14, H + 6e-3, -D / 2 + 2e-3] });
        } else {
          const fx = cx + 0.19;
          bx(b, W - 0.014, 4e-3, D - 0.014, M(6317164, "brushed"), [cx, top - 15e-4, 0], 2e-3);
          bx(b, 0.036, 2e-3, 0.16, "metal.brushed", [fx, top + 6e-4, 0.07], 1e-3);
          b.add(rbox(0.012, 3e-3, 0.13, 12e-4), "ink", { p: [fx, top + 12e-4, 0.07] });
          const pf = b.part(`pitch${sfx}`, { p: [fx, top, 0.07] });
          pf.add(rbox(0.024, 0.012, 0.014, 3e-3), "metal.chrome", { p: [0, 6e-3, 0] });
          button(b.at({ p: [cx - 0.19, top, 0.15], r: [-PI / 2, 0, 0] }), { r: 0.01, look: "plastic.grey", square: true, ring: false, name: `start${sfx}` });
          b.part(`playLamp${sfx}`, { p: [cx - 0.19, top + 12e-4, 0.15] }).add(rbox(0.026, 2e-3, 0.026, 1e-3), "glow.ok");
          for (let i = 0; i < 2; i++) {
            b.add(cbox(0.016, 5e-3, 0.01, 15e-4), "plastic.dark", { p: [cx - 0.145 + i * 0.026, top + 25e-4, 0.16] });
            b.add(cbox(4e-3, 15e-4, 3e-3, 5e-4), i === 0 ? "glow.ok" : "glow.hot", { p: [cx - 0.145 + i * 0.026, top + 5e-3, 0.156] });
          }
          b.add(faceZ(cyl(6e-3, 2e-3, 10)), "glow.hot", { p: [cx - 0.2, top - 0.02, D / 2] });
        }
        return top;
      };
      if (home) {
        const top = deck(0, "L");
        b.mark("top", [0, top + 0.09, 0]);
        return;
      }
      deck(-0.37, "L");
      deck(0.37, "R");
      const MW = 0.27;
      const MH = 0.095;
      const MD = 0.36;
      bx(b, MW, MH - 0.012, MD, "plastic.dark", [0, 0.012 + (MH - 0.012) / 2, 0], 0.01);
      bx(b, MW - 0.012, 4e-3, MD - 0.012, "metal.brushed", [0, MH, 0], 2e-3);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cyl(0.02, 0.012, 6), "rubber.black", { p: [sx * (MW / 2 - 0.035), 0, sz * (MD / 2 - 0.035)] });
      const ty = MH + 2e-3;
      for (const sx of [-1, 1]) {
        for (let k = 0; k < 4; k++) {
          b.add(cyl(0.015, 2e-3, 10), "metal.dark", { p: [sx * 0.085, ty, -0.15 + k * 0.038] });
          knobAt(b, [sx * 0.085, ty + 2e-3, -0.15 + k * 0.038], 0.01, k === 0 ? "paint.primary" : "plastic.dark");
        }
        for (let k = 0; k < 6; k++) b.add(box(8e-3, 3e-3, 8e-3), k > 4 ? "glow.bad" : k > 3 ? "glow.hot" : "glow.ok", { p: [sx * 0.018, ty + 5e-4, -0.03 - k * 0.018] });
      }
      for (let i = 0; i < 2; i++) {
        const fx = (i === 0 ? -1 : 1) * 0.085;
        b.add(rbox(6e-3, 3e-3, 0.09, 12e-4), "ink", { p: [fx, ty, 0.06] });
        const f = b.part(`fader${i}`, { p: [fx, ty, 0.07] });
        f.add(rbox(0.018, 0.014, 0.012, 3e-3), "plastic.grey", { p: [0, 7e-3, 0] });
        f.add(rbox(0.016, 2e-3, 2e-3, 8e-4), "paint.white", { p: [0, 0.0145, 0] });
      }
      for (let r = 0; r < 2; r++)
        for (let k = 0; k < 4; k++) {
          b.add(cbox(0.022, 6e-3, 0.022, 2e-3), "rubber.grip", { p: [-0.042 + k * 0.028, ty + 3e-3, 0.03 + r * 0.03] });
          b.add(cbox(0.024, 15e-4, 0.024, 6e-4), c.m("accent"), { p: [-0.042 + k * 0.028, ty + 5e-4, 0.03 + r * 0.03] });
          b.mark(`pad${r * 4 + k}`, [-0.042 + k * 0.028, ty + 8e-3, 0.03 + r * 0.03], [-PI / 2, 0, 0]);
        }
      b.add(rbox(0.08, 3e-3, 6e-3, 12e-4), "ink", { p: [0, ty, 0.15] });
      const xf = b.part("crossfader", { p: [0, ty, 0.15] });
      xf.add(rbox(0.012, 0.014, 0.02, 3e-3), c.m("accent", "plastic.accent"), { p: [0, 7e-3, 0] });
      labelPlate(b.at({ p: [0, MH * 0.5, MD / 2 + 6e-4] }), { w: 0.1, h: 0.022, text: "MIX-2", bg: "#2e3038", fg: "#5fe0ff", plate: false });
      b.mark("top", [0, MH + 0.02, 0]);
    }
  },
  // ============================================================ steel drum
  steelDrum: {
    desc: "Steel pan (tenor), 0.58 m chrome bowl sunk 12 cm with 23 hammered note areas (outer ring 12, middle 8, centre 3), painted skirt with a dark lower lip and chrome bottom rim, hanging on three hooks from a splayed chrome three-leg stand with the pan face at 0.95 m tilted towards the player (+Z); beach variant has a painted flag band and star stickers. Anchors note0..22 (+Z out of each note area), top",
    category: "music",
    tags: ["steel drum", "steel pan", "pan", "caribbean", "percussion", "calypso", "beach", "music"],
    variants: ["classic", "beach"],
    slots: { pan: "metal.chrome", skirt: "paint.primary", stand: "metal.chrome", note: "metal.steel" },
    anchors: ["note0", "note12", "note22", "top"],
    heroScale: 1,
    gallery: { beach: { variant: "beach", theme: "beach" } },
    build(c) {
      const b = c.b;
      const R = 0.29;
      const D = 0.12;
      const skirt = 0.17;
      const yAt = (r) => -D * (1 - (r / R) ** 2);
      const pb = b.at({ p: [0, 0.95, 0], r: [0.22, 0, 0] });
      const prof = [];
      for (let i = 0; i <= 10; i++) prof.push([R * i / 10, yAt(R * i / 10) - 3e-3]);
      const top = [];
      for (let i = 10; i >= 0; i--) top.push([R * i / 10, yAt(R * i / 10)]);
      pb.add(lathe([...prof, [R, 4e-3], ...top], 36, 30), c.m("pan"));
      pb.add(ring(R + 3e-3, 8e-3, 36), c.m("pan"), { p: [0, 2e-3, 0] });
      const sk = lathe([[R - 4e-3, -0.01], [R - 6e-3, -skirt], [R - 2e-3, -skirt - 4e-3], [R + 4e-3, -skirt], [R + 4e-3, -4e-3], [R + 3e-3, 0], [R - 4e-3, -0.01]], 48, 40);
      tint(sk, (_x, y) => y < -skirt + 0.03 ? 0.5 : 1);
      pb.add(sk, c.m("skirt"));
      pb.add(ring(R + 7e-3, 0.011, 36), "metal.chrome", { p: [0, -skirt - 2e-3, 0] });
      if (c.variant === "beach") {
        const bandY = -skirt * 0.45;
        for (let i = 0; i < 15; i++) {
          const a = i / 15 * TAU;
          const q = pb.at({ p: [Math.cos(a) * (R + 55e-4), bandY, Math.sin(a) * (R + 55e-4)], r: [0, PI / 2 - a, 0] });
          q.add(box(0.03, 0.12, 2e-3), "paint.white", { r: [0, 0, 0.6] });
          q.add(box(0.016, 0.125, 26e-4), "ink", { r: [0, 0, 0.6] });
          if (i % 3 === 1) {
            const star = extrude(polyShape(Array.from({ length: 10 }, (_, k) => {
              const rr = k % 2 ? 0.011 : 0.026;
              const aa = k / 10 * TAU + PI / 2;
              return [Math.cos(aa) * rr, Math.sin(aa) * rr];
            })), 1e-3, { bevel: 0 });
            q.add(star, ["paint.accent", "paint.secondary", "paint.white"][Math.floor(i / 3) % 3], { p: [0.05, 4e-3, 8e-4] });
          }
        }
      }
      const notes = [];
      for (let i = 0; i < 12; i++) notes.push([R * 0.8, i / 12 * TAU + PI / 2, 0.052, 0.036]);
      for (let i = 0; i < 8; i++) notes.push([R * 0.5, i / 8 * TAU + PI / 2 + PI / 8, 0.04, 0.03]);
      for (let i = 0; i < 3; i++) notes.push([R * 0.18, i / 3 * TAU + PI / 2, 0.03, 0.022]);
      const noteM = c.m("note", M(15127462, "metal"));
      const grooveM = M(1184276, "matte");
      notes.forEach(([r, a, rr, rt], i) => {
        const yd = 2 * D * r / (R * R);
        const n = new Vector3(-yd * Math.cos(a), 1, -yd * Math.sin(a)).normalize();
        const t = new Vector3(Math.cos(a), yd, Math.sin(a)).normalize();
        const z = new Vector3().crossVectors(t, n);
        const rot = basis([t.x, t.y, t.z], [n.x, n.y, n.z], [z.x, z.y, z.z]);
        const p = [r * Math.cos(a) + n.x * 15e-4, yAt(r) + n.y * 15e-4, r * Math.sin(a) + n.z * 15e-4];
        pb.add(ellipsoid(rr, 4e-3, rt, 10, 3), noteM, { p, r: rot });
        pb.add(torus(1, 0.12, 3, 12).rotateX(PI / 2).scale(rr * 1.1, 0.04, rt * 1.1), grooveM, { p, r: rot });
        const wp = pb.point([p[0] + n.x * 4e-3, p[1] + n.y * 4e-3, p[2] + n.z * 4e-3]);
        const wn = new Vector3(n.x, n.y, n.z).applyEuler(new Euler(0.22, 0, 0));
        b.mark(`note${i}`, wp, aim([wn.x, wn.y, wn.z]));
      });
      const st = c.m("stand");
      const ringY = -skirt - 0.03;
      const cr = R + 0.03;
      pb.add(ring(cr, 8e-3, 36), st, { p: [0, ringY, 0] });
      const legA = [PI / 2, PI / 2 + TAU / 3, PI / 2 + 2 * TAU / 3];
      const braceY = 0.28;
      for (const a of legA) {
        const top0 = pb.point([Math.cos(a) * cr, ringY, Math.sin(a) * cr]);
        const foot = [Math.cos(a) * 0.46, 0.012, Math.sin(a) * 0.46];
        b.add(rod(top0, foot, 0.011, 0.011, 10), st);
        b.add(sphere(0.018, 10, 6).scale(1.2, 0.6, 1.2), "rubber.black", { p: [foot[0], 8e-3, foot[2]] });
        b.add(cyl(0.016, 0.03, 10), "metal.dark", { p: [top0[0], top0[1] - 0.02, top0[2]] });
        const hb = pb.point([Math.cos(a) * cr, ringY, Math.sin(a) * cr]);
        const ht = pb.point([Math.cos(a) * (R + 0.026), 4e-3, Math.sin(a) * (R + 0.026)]);
        b.add(rod(hb, ht, 6e-3, 6e-3, 8), st);
        const hookP = pb.point([Math.cos(a) * (R + 0.017), 0.012, Math.sin(a) * (R + 0.017)]);
        b.add(torus(9e-3, 28e-4, 4, 10, PI).rotateY(PI / 2 - a), st, { p: hookP, r: [0.22, 0, 0] });
        for (let k = 0; k < 2; k++) {
          const cp = pb.point([Math.cos(a) * (R + 9e-3 - k * 3e-3), 6e-3 - k * 6e-3, Math.sin(a) * (R + 9e-3 - k * 3e-3)]);
          b.add(torus(6e-3, 16e-4, 3, 8).scale(0.6, 1, 1), "metal.dark", { p: cp, r: [0, k % 2 ? PI / 2 : 0, 0] });
        }
      }
      const legAt = (a) => {
        const top0 = pb.point([Math.cos(a) * cr, ringY, Math.sin(a) * cr]);
        const u = (top0[1] - braceY) / (top0[1] - 0.012);
        return [top0[0] + (Math.cos(a) * 0.46 - top0[0]) * u, braceY, top0[2] + (Math.sin(a) * 0.46 - top0[2]) * u];
      };
      for (let i = 0; i < 3; i++) b.add(rod(legAt(legA[i]), legAt(legA[(i + 1) % 3]), 8e-3, 8e-3, 8), st);
      b.mark("top", pb.point([0, 0.01, 0]));
    }
  },
  // ============================================================ handbells
  handbell: {
    desc: "Handbell resting mouth-down: polished bronze bell with a flared lip, white handguard and a short colour-coded handle with a flat strap loop; sizes small (C6, red, 18 cm tall), medium (G5, blue, 21 cm), large (C5, green, 24 cm), bass (C4, brown, 33 cm). Clapper is part clapper (swings about X from the crown). Anchors grip (+Y towards the bell), clapper, rim",
    category: "music",
    tags: ["handbell", "bell", "bell choir", "ring", "chime", "christmas", "music"],
    variants: ["medium", "small", "large", "bass"],
    slots: { bell: "metal.brass", handle: "leather", guard: "plastic.white", accent: "paint.primary" },
    anchors: ["grip", "clapper", "rim"],
    tool: { shape: "compact", forward: [0, -1, 0] },
    heroScale: 1.3,
    states: { swing: { desc: "clapper swing -1..1 (animate on a ring)", default: 0, range: [-1, 1], apply: (obj, v) => {
      const p = obj.getObjectByName("clapper");
      if (p) p.rotation.x = 0.35 * Number(v);
    } } },
    gallery: { small: { variant: "small" }, large: { variant: "large" }, bass: { variant: "bass", state: { swing: 0.6 } } },
    build(c) {
      const b = c.b;
      const S = { small: [0.07, 0.042, 13120046], medium: [0.088, 0.054, 3104692], large: [0.112, 0.07, 3115594], bass: [0.17, 0.108, 3811874] };
      const [H, R, hcol] = S[c.variant] ?? S.medium;
      const k = H / 0.088;
      const bellM = c.m("bell");
      const sh = [
        [0, 0.935],
        [0.44, 0.915],
        [0.53, 0.82],
        [0.55, 0.62],
        [0.62, 0.42],
        [0.76, 0.2],
        [0.88, 0.07],
        [0.94, 0.012],
        [0.96, 0],
        [1.07, 0],
        [1.1, 0.012],
        [1.1, 0.04],
        [1.05, 0.075],
        [0.97, 0.12],
        [0.86, 0.22],
        [0.72, 0.42],
        [0.65, 0.62],
        [0.64, 0.82],
        [0.58, 0.95],
        [0.4, 0.995],
        [0, 1]
      ];
      const bg = lathe(sh.map(([r, y]) => [r * R / 1.1, y * H]), 24, 40);
      tint(bg, (x, y, z) => y < H * 0.14 && Math.hypot(x, z) > R * 0.8 ? 1.12 : 1);
      b.add(bg, bellM);
      b.add(ring(R * 0.64 / 1.1 + 8e-4, 12e-4 * k, 28), bellM, { p: [0, H * 0.72, 0] });
      b.add(ring(R * 1.085 / 1.1, 22e-4 + 1e-3 * k, 24), bellM, { p: [0, H * 0.026, 0] });
      const hM = c.m("handle", M(hcol, "satin"));
      const gy = H + 4e-3;
      b.add(lathe([[0, 0], [R * 0.26, 0], [R * 0.24, 3e-3], [R * 0.2, gy - H + 45e-4], [0, gy - H + 45e-4]], 18, 40), "metal.dark", { p: [0, H - 15e-4, 0] });
      const gr = 0.028 + 3e-3 * k;
      b.add(lathe([[0, 0], [gr, 0], [gr * 1.05, 25e-4], [gr, 5e-3], [0, 5e-3]], 28, 40), c.m("guard"), { p: [0, gy, 0] });
      b.add(ring(gr * 0.72, 16e-4, 24), hM, { p: [0, gy + 52e-4, 0] });
      const hl = 0.035 + 0.04 * k;
      const hr = 92e-4 + 24e-4 * k;
      const hy = gy + 5e-3;
      b.add(lathe([[0, 0], [hr * 0.9, 0], [hr * 1.05, 0.01], [hr * 1.08, hl * 0.55], [hr, hl - 4e-3], [hr * 0.7, hl], [0, hl]], 14, 40), hM, { p: [0, hy, 0] });
      b.add(ring(hr * 1.02, 16e-4, 16), c.m("accent", "metal.chrome"), { p: [0, hy + 6e-3, 0] });
      b.add(torus(0.013 + 2e-3 * k, 18e-4, 4, 16).scale(1, 1.15, 1.8), hM, { p: [0, hy + hl + 0.011 + 2e-3 * k, 0] });
      const cl = b.part("clapper", { p: [0, H * 0.93, 0] });
      const cy = -(H * 0.78);
      cl.add(rod([0, 0, 0], [0, cy + R * 0.14, 0], 22e-4 * k, 22e-4 * k, 6), "metal.dark");
      cl.add(sphere(R * 0.14, 10, 6), "metal.dark", { p: [0, cy, 0] });
      cl.add(sphere(R * 0.145, 10, 6).scale(1, 0.5, 1), "fabric.light", { p: [0, cy, 0] });
      b.mark("rim", [0, 2e-3, 0]);
      b.mark("grip", [0, hy + hl * 0.5, 0], gripRot([0, -1, 0], [0, 0, 1]));
    }
  },
  // ============================================================ gong
  gong: {
    desc: "Gong on a lacquered wooden frame: small tabletop (0.55 m, 30 cm gong), medium (1.3 m, 70 cm) or large temple gong (2.1 m, 1.2 m). The gong hangs on two cords from part gong (pivot at the cross beam, swings with rotation.x). Anchors strike (gong centre, +Z), pivot, top",
    category: "music",
    tags: ["gong", "tam-tam", "percussion", "temple", "asian", "meditation", "game show", "whack"],
    variants: ["medium", "small", "large"],
    slots: { gong: "metal.brass", frame: "lacquer.red", trim: "metal.gold", cord: "fabric.accent" },
    anchors: ["strike", "pivot", "top"],
    heroScale: 1,
    states: { swing: { desc: "gong swing -1..1 (animate after a strike)", default: 0, range: [-1, 1], apply: (obj, v) => {
      const p = obj.getObjectByName("gong");
      if (p) p.rotation.x = 0.25 * Number(v);
    } } },
    gallery: { small: { variant: "small" }, large: { variant: "large", theme: "medieval" } },
    build(c) {
      const b = c.b;
      const S = { small: [0.15, 0.06, 0.026], medium: [0.35, 0.12, 0.07], large: [0.6, 0.16, 0.1] };
      const [R, L, post] = S[c.variant] ?? S.medium;
      const frame = c.m("frame");
      const trim = c.m("trim");
      const foot = post * 1.2;
      const centreY = foot + 0.05 + R + (c.variant === "small" ? 0.02 : 0.08);
      const beamY = centreY + R + L;
      const px = R + post * 1.3;
      for (const s of [-1, 1]) {
        bx(b, post, beamY - foot, post, frame, [s * px, foot + (beamY - foot) / 2, 0], post * 0.15);
        bx(b, post * 1.3, foot, R * 1.2 + 0.1, frame, [s * px, foot / 2, 0], post * 0.2);
        for (const sz of [-1, 1]) b.add(sphere(post * 0.32, 10, 8).scale(1, 0.6, 1), trim, { p: [s * px, foot + 2e-3, sz * (R * 0.6 + 0.03)] });
        for (const sz of [-1, 1]) b.add(rod([s * px, foot * 0.9, sz * (R * 0.6 + 0.02)], [s * px, foot + R * 0.45, sz * post * 0.4], post * 0.2, post * 0.2, 6), frame);
      }
      const bw = px * 2 + post * 3;
      bx(b, bw, post * 1.1, post * 1.1, frame, [0, beamY + post * 0.55, 0], post * 0.2);
      for (const s of [-1, 1]) {
        b.add(sweep([[s * (bw / 2 - post * 0.5), beamY + post * 0.55, 0], [s * (bw / 2 + post * 0.3), beamY + post * 0.9, 0], [s * (bw / 2 + post * 0.6), beamY + post * 1.6, 0]], (t) => post * 0.55 * (1 - 0.45 * t), { seg: 8, radial: 10, caps: [false, "round"] }), frame);
        b.add(sphere(post * 0.45, 12, 8), trim, { p: [s * (bw / 2 + post * 0.6), beamY + post * 1.65, 0] });
      }
      bx(b, px * 2, post * 0.7, post * 0.7, frame, [0, foot + post * 1.5, -R * 0.3], post * 0.15);
      bx(b, px * 2 - post, post * 0.25, post * 1.15, trim, [0, beamY + post * 0.55, 0], post * 0.08);
      const g = b.part("gong", { p: [0, beamY, 0] });
      const prof = [
        [0, -4e-3 - R * 0.012],
        [R * 0.9, -4e-3 - R * 0.012],
        [R * 0.955, -R * 0.1],
        [R, -R * 0.1],
        [R * 1.005, -R * 0.02],
        [R, R * 0.012],
        [R * 0.96, R * 0.02],
        [R * 0.85, R * 0.018],
        [R * 0.7, R * 0.016],
        [R * 0.55, R * 0.015],
        [R * 0.4, R * 0.015],
        [R * 0.25, R * 0.016],
        [R * 0.17, R * 0.02],
        [R * 0.15, R * 0.04],
        [R * 0.12, R * 0.075],
        [R * 0.07, R * 0.095],
        [0, R * 0.1]
      ];
      const gg = faceZ(lathe(prof, 48, 35));
      tint(gg, (x, y) => {
        const r = Math.hypot(x, y) / R;
        if (r < 0.17) return 1.12;
        const t = Math.min(1, (r - 0.17) / 0.83);
        const ringV = 0.94 + 0.06 * Math.cos(r * 40);
        return [ringV * (1.04 - 0.42 * t), ringV * (1 - 0.4 * t), ringV * (0.96 - 0.46 * t)];
      });
      g.add(gg, c.m("gong"), { p: [0, -(L + R), 0] });
      for (const s of [-1, 1]) {
        const at = [s * 0.35 * R, -(L + R) + 0.937 * R, 4e-3];
        rope(g, { pts: [[s * 0.5 * R, -4e-3, 0], at], r: Math.max(4e-3, R * 0.02), look: c.m("cord"), seg: 4 });
        g.add(torus(R * 0.03, R * 8e-3, 6, 12), "metal.dark", { p: at });
      }
      g.mark("strike", [0, -(L + R), R * 0.1]);
      const hookP = [-(px + post * 0.5 + R * 0.02), centreY + R * 0.35, 0];
      b.add(torus(R * 0.04, R * 8e-3, 6, 12).rotateY(PI / 2), trim, { p: hookP });
      const mL = R * 1.1;
      rope(b, { pts: [[hookP[0] - R * 0.01, hookP[1] - R * 0.03, 0], [hookP[0] - R * 0.03, hookP[1] - R * 0.12, 0]], r: Math.max(25e-4, R * 0.012), look: c.m("cord"), seg: 2 });
      b.add(rod([hookP[0] - R * 0.03, hookP[1] - R * 0.12, 0], [hookP[0] - R * 0.03, hookP[1] - R * 0.12 - mL, 0], Math.max(5e-3, R * 0.035), Math.max(5e-3, R * 0.035), 8), "wood.light");
      b.add(ellipsoid(R * 0.16, R * 0.2, R * 0.16, 12, 8), "fabric.dark", { p: [hookP[0] - R * 0.03, hookP[1] - R * 0.12 - mL - R * 0.12, 0] });
      b.mark("pivot", [0, beamY, 0]);
      b.mark("top", [0, beamY + post * 1.1, 0]);
    }
  },
  // ============================================================ violin / cello + bow
  violin: {
    desc: "Violin (0.59 m) or cello (1.45 m on its endpin) standing upright, top facing +Z, with its bow lying on the floor beside it (part bow, frog towards +Z; lift it out by the bowGrip anchor). Arched top, f-holes, ebony fingerboard, scroll and pegs, bridge, tailpiece, 4 strings. Anchors grip (neck), chin (violin chinrest), string0..3 (G..E over the bow zone), bowGrip (frog), bowHairA / bowHairB (hair line ends)",
    category: "music",
    tags: ["violin", "cello", "fiddle", "bow", "strings", "orchestra", "classical", "music lesson"],
    variants: ["violin", "cello"],
    slots: { varnish: "wood.mid", strings: "metal.steel" },
    anchors: ["grip", "chin", "string0", "string3", "bowGrip", "bowHairA", "bowHairB"],
    tool: { shape: "compact", forward: [0, 1, 0] },
    heroScale: 1.2,
    gallery: { cello: { variant: "cello" } },
    build(c) {
      const b = c.b;
      const cello = c.variant === "cello";
      const k = cello ? 2 : 1;
      const y0 = cello ? 0.26 : 0;
      const vb = b.at({ p: [0, y0, 0], s: k });
      const v = violinBody(vb, { varnish: c.m("varnish"), ribs: cello ? 0.075 : 0.032 });
      for (let i = 0; i < 4; i++) {
        const x = (i - 1.5) * 68e-4;
        const t = [x * 1.4, v.tail[1] + 0.012, v.tail[2] + 4e-3];
        const br = [x * 1.6, v.bridge[1], v.bridge[2] - Math.abs(i - 1.5) * 15e-4];
        const nu = [x * 0.8, v.nut[1], v.nut[2]];
        const r = (7e-4 - i * 8e-5) / (cello ? 1.4 : 1);
        vb.add(rod(t, br, r, r, 4), c.m("strings"));
        vb.add(rod(br, nu, r, r, 4), c.m("strings"));
        const m = [br[0] + (nu[0] - br[0]) * 0.12, br[1] + (nu[1] - br[1]) * 0.12, br[2] + (nu[2] - br[2]) * 0.12];
        b.mark(`string${i}`, vb.point(m));
      }
      if (cello) {
        b.add(rod([0, 0.02, 0], [0, y0 + 0.02, 0], 6e-3, 7e-3, 8), "metal.dark");
        b.add(cyl(0.016, 0.03, 12), "lacquer.black", { p: [0, y0 - 0.012, 0] });
        b.add(lathe([[0, 0], [0.014, 0], [0.015, 6e-3], [9e-3, 0.026], [0, 0.026]], 12, 40), "rubber.black");
        b.mark("chin", vb.point([0, 0.3, v.front + 0.03]));
      } else b.mark("chin", vb.point(v.chin));
      b.mark("grip", vb.point(v.neck), gripRot([0, 1, 0], [0, 0, 1]));
      const BL = cello ? 0.72 : 0.75;
      const bw = b.part("bow", { p: [cello ? 0.34 : 0.17, 45e-4, BL / 2], r: [-PI / 2, 0, 0] });
      const h = bow(bw, BL);
      bw.mark("bowHairA", h.a);
      bw.mark("bowHairB", h.e);
      bw.mark("bowGrip", [0, 0.05, 0], gripRot([0, 1, 0], [0, 0, 1]));
    }
  },
  // ============================================================ theremin
  theremin: {
    desc: "Theremin on a tripod stand, 1.4 m: walnut cabinet (0.56 x 0.16 x 0.24 m at 0.9 m) on a dark plinth with a bevelled lid, front grille cloth, a vertical chrome pitch antenna on the right and a 16 mm chrome horizontal volume loop on the left, four knobs and a 30 mm power lamp. Anchors pitchAntenna (antenna mid-height), volumeLoop (loop centre), top; state on lights the lamp and a backlit front strip (part backlight)",
    category: "music",
    tags: ["theremin", "electronic", "synth", "antenna", "sci-fi", "lab", "spooky", "music"],
    variants: ["walnut", "lab"],
    slots: { cabinet: "wood.dark", panel: "paint.dark", metal: "metal.chrome", stand: "metal.dark" },
    anchors: ["pitchAntenna", "volumeLoop", "top"],
    states: {
      on: {
        desc: "power: green lamp + glowing front backlight strip when on, red lamp and dark strip when off",
        default: true,
        apply: (obj, v) => {
          for (const [n, vis] of [["lampOn", !!v], ["lampOff", !v], ["backlight", !!v], ["backlightOff", !v]]) {
            const o = obj.getObjectByName(n);
            if (o) o.visible = vis;
          }
        }
      }
    },
    gallery: { off: { state: { on: false } }, lab: { variant: "lab", theme: "lab" } },
    build(c) {
      const b = c.b;
      const lab = c.variant === "lab";
      const W = 0.56;
      const H = 0.16;
      const D = 0.24;
      const y = 0.86;
      const st = c.m("stand", lab ? "metal.steel" : void 0);
      const cabM = c.m("cabinet", lab ? "plastic.white" : void 0);
      const panelM = c.m("panel", lab ? "metal.brushed" : void 0);
      const trimM = lab ? M("paint.white") : M("wood.mid");
      const plinthM = lab ? M("plastic.dark") : M(1971730, "satin");
      tripod(b, 0, 0, y - 0.03, 0.3, st, "rubber.black", 0.012, PI / 2);
      bx(b, 0.2, 0.02, 0.14, st, [0, y - 0.02, 0], 5e-3);
      bx(b, W + 0.016, 0.012, D + 0.016, plinthM, [0, y + 6e-3, 0], 5e-3);
      bx(b, W, H - 0.03, D, cabM, [0, y + 0.012 + (H - 0.03) / 2, 0], 0.01);
      const lidY = y + 0.012 + H - 0.03;
      b.add(extrude(roundShape([[-(D + 0.012) / 2, 0], [(D + 0.012) / 2, 0], [(D + 0.012) / 2, 8e-3], [D / 2 - 0.01, 0.018], [-D / 2 + 0.01, 0.018], [-(D + 0.012) / 2, 8e-3]], 3e-3, 2), W + 0.012, { bevel: 2e-3, bevelSegs: 1 }).rotateY(PI / 2), trimM, { p: [0, lidY, 0] });
      const fz = D / 2;
      const panY = lidY - 0.034;
      bx(b, W - 0.05, 0.054, 6e-3, panelM, [0, panY, fz + 1e-3], 4e-3);
      const gY = y + 0.012 + 0.036;
      bx(b, W - 0.05, 0.05, 6e-3, trimM, [0, gY, fz + 1e-3], 4e-3);
      const cloth = lab ? M(9345702, "matte") : M(9074006, "matte");
      bx(b, W - 0.07, 0.038, 4e-3, cloth, [0, gY, fz + 3e-3], 2e-3);
      for (let i = 0; i < 9; i++) bx(b, 3e-3, 0.036, 2e-3, lab ? M(7240326, "matte") : M(7035456, "matte"), [-0.2 + i * 0.05, gY, fz + 52e-4], 8e-4);
      const blY = gY + 0.031;
      b.part("backlight", { p: [0, blY, fz + 2e-3] }).add(rbox(W - 0.06, 0.012, 4e-3, 15e-4), "glow.interact");
      b.part("backlightOff", { p: [0, blY, fz + 2e-3] }).add(rbox(W - 0.06, 0.012, 4e-3, 15e-4), M(2371642, "gloss"));
      if (lab) for (const s of [-1, 1]) bx(b, 0.014, H - 0.026, D + 4e-3, "metal.steel", [s * (W / 2 - 4e-3), y + 0.012 + (H - 0.03) / 2, 0], 4e-3);
      for (let i = 0; i < 4; i++) knob(b.at({ p: [-0.2 + i * 0.075, panY - 6e-3, fz + 4e-3] }), { r: 0.018, look: lab ? "plastic.dark" : "lacquer.black", pointer: lab ? "glow.interact" : "paint.white", skirt: c.m("metal"), name: `knob${i}` });
      labelPlate(b.at({ p: [0.12, panY + 0.017, fz + 45e-4] }), { w: 0.1, h: 0.016, text: lab ? "THEREMIN LAB" : "ETHERWAVE", bg: lab ? "#dfe5ea" : "#2e3038", fg: lab ? "#1b6fa0" : "#d9a441", plate: false, t: 1e-3 });
      const lp = [0.225, panY - 4e-3, fz + 8e-3];
      const on = b.part("lampOn", { p: lp });
      on.add(sphere(0.015, 14, 10).scale(1, 1, 0.6), "glow.ok");
      const off = b.part("lampOff", { p: lp });
      off.add(sphere(0.015, 14, 10).scale(1, 1, 0.6), "glow.bad");
      b.add(faceZ(cyl(0.021, 5e-3, 18)), c.m("metal"), { p: [lp[0], lp[1], fz + 2e-3] });
      const H0 = lidY + 0.018 - y;
      const m = c.m("metal");
      const ax = W / 2 - 0.05;
      const yt = y + H0 - 6e-3;
      b.add(cyl(0.02, 0.035, 14), m, { p: [ax, yt, -0.03] });
      b.add(rod([ax, yt + 0.035, -0.03], [ax, yt + 0.5, -0.03], 6e-3, 5e-3, 10), m);
      b.add(sphere(0.012, 12, 8), m, { p: [ax, yt + 0.505, -0.03] });
      const ly = y + 0.012 + (H - 0.03) * 0.55;
      b.add(cyl(0.018, 0.03, 12).rotateZ(PI / 2), m, { p: [-W / 2 + 3e-3, ly, 0] });
      const lr = 0.125;
      const lcx = -W / 2 - 0.03 - lr * 0.92;
      const loop = [];
      for (let i = 0; i <= 20; i++) {
        const a = 0.42 + i / 20 * (TAU - 0.84);
        loop.push([lcx + Math.cos(a) * lr, ly, Math.sin(a) * lr * 0.9]);
      }
      b.add(sweep([[-W / 2 - 0.02, ly, 0.035], ...loop, [-W / 2 - 0.02, ly, -0.035]], 8e-3, { seg: 40, radial: 10 }), "metal.chrome");
      b.mark("pitchAntenna", [ax, yt + 0.26, -0.03]);
      b.mark("volumeLoop", [lcx, ly, 0]);
      b.mark("top", [0, y + H0, 0]);
    }
  },
  // ============================================================ mixer / pad controller
  mixer: {
    desc: "Audio desk gear: 8-channel studio mixing console (0.62 x 0.14 x 0.46 m: channel strips with gain / EQ knobs, mute buttons, faders fader0..7 + master fader8, meter bridge screen) neon = the console with LED meter bars, glowing mutes and edge strips; or a 4x4 drum pad controller (0.32 x 0.05 x 0.3 m, pads pad0..15 as parts, 4 faders fader0..3, knobs, screen). Faders are parts sliding on local Z (position.z), pads sink when pressed",
    category: "music",
    tags: ["mixer", "mixing desk", "console", "pad controller", "midi", "drum pads", "music studio", "dj", "audio"],
    variants: ["studio", "pads", "neon"],
    slots: { body: "plastic.dark", panel: "metal.brushed", cap: "plastic.white", accent: "paint.accent", pad: "rubber.grip" },
    anchors: ["fader0", "fader3", "top"],
    budget: "medium",
    states: {
      level: { desc: "all fader positions 0 (down / towards the user) .. 1 (up)", default: 0.6, range: [0, 1], apply: (obj, v) => obj.traverse((o) => {
        var _a;
        if (/^fader\d+$/.test(o.name)) o.position.z = ((_a = o.userData).z0 ?? (_a.z0 = o.position.z)) - (Number(v) - 0.5) * (o.userData.travel ?? 0.07);
      }) },
      pressed: { desc: "index of the pressed pad (-1 none)", default: -1, range: [-1, 15], apply: (obj, v) => obj.traverse((o) => {
        var _a;
        const m = /^pad(\d+)$/.exec(o.name);
        if (m) o.position.y = ((_a = o.userData).y0 ?? (_a.y0 = o.position.y)) - (Number(m[1]) === Math.round(Number(v)) ? 3e-3 : 0);
      }) }
    },
    gallery: { pads: { variant: "pads", state: { pressed: 5 } }, neon: { variant: "neon", theme: "neonNight", state: { level: 0.2 } } },
    build(c) {
      const b = c.b;
      const pads = c.variant === "pads";
      const neon = c.variant === "neon";
      const bodyM = neon && !c.overridden("body") ? M(3814758, "satin") : c.m("body");
      const panel = neon ? c.m("panel", M(4867936, "brushed")) : c.m("panel");
      const capM = c.m("cap", neon ? M(15000812, "plastic") : void 0);
      const woodCheek = neon ? M(5913226, "lacquer") : M("wood.mid");
      const fader = (x, z, y, i, travel) => {
        b.add(rbox(6e-3, 3e-3, travel + 0.02, 12e-4), "ink", { p: [x, y + 5e-4, z] });
        const f = b.part(`fader${i}`, { p: [x, y, z] });
        f.p.g.userData.travel = travel;
        f.add(rbox(0.016, 0.014, 0.012, 3e-3), i === 8 ? c.m("accent", "paint.primary") : capM, { p: [0, 7e-3, 0] });
        f.add(box(0.0165, 22e-4, 22e-4), "ink", { p: [0, 0.0135, 0] });
      };
      if (pads) {
        const W2 = 0.32;
        const D2 = 0.3;
        const H = 0.04;
        bx(b, W2, H, D2, bodyM, [0, H / 2, 0], 0.01);
        bx(b, W2 - 0.012, 3e-3, D2 - 0.012, panel, [0, H + 5e-4, 0], 2e-3);
        const ty2 = H + 2e-3;
        for (let r = 0; r < 4; r++)
          for (let k = 0; k < 4; k++) {
            const i = (3 - r) * 4 + k;
            const p = b.part(`pad${i}`, { p: [-0.075 + k * 0.05, ty2, 0.11 - r * 0.05] });
            const rowCol = [[1, 0.55, 0.38], [1, 0.78, 0.38], [0.45, 0.85, 1], [0.68, 0.56, 1]][r];
            const padG = rbox(0.042, 8e-3, 0.042, 4e-3);
            if (!c.overridden("pad")) tint(padG, (_x, y) => y > 25e-4 ? rowCol : [0.24, 0.25, 0.28]);
            p.add(padG, c.overridden("pad") ? c.m("pad") : M(15921908, "satin"), { p: [0, 4e-3, 0] });
            p.add(rbox(0.044, 2e-3, 0.044, 1e-3), i % 4 === 0 ? "glow.hot" : "glow.interact", { p: [0, 5e-4, 0] });
          }
        screenFace(b.at({ p: [-0.06, ty2, -0.105], r: [-PI / 2, 0, 0] }), { w: 0.1, h: 0.035, bezel: 4e-3, depth: 3e-3 });
        for (let i = 0; i < 4; i++) knobAt(b, [0.03 + i * 0.03, ty2, -0.115], 9e-3, "plastic.dark");
        for (let i = 0; i < 4; i++) fader([-0.137, -0.115, 0.115, 0.137][i], 0.045, ty2, i, 0.1);
        b.mark("top", [0, ty2 + 0.01, 0]);
        return;
      }
      const W = 0.62;
      const D = 0.46;
      bx(b, W, 0.05, D, bodyM, [0, 0.025, 0], 0.012);
      const tilt = 0.12;
      const sb = b.at({ p: [0, 0.05 + Math.tan(tilt) * D * 0.5, 0], r: [tilt, 0, 0] });
      b.add(extrude(polyShape([[-D / 2, 0.05], [D / 2, 0.05], [D / 2, 0.05 + Math.tan(tilt) * D]]), W, { bevel: 6e-3 }).rotateY(PI / 2), bodyM, { p: [0, 0, 0] });
      sb.add(rbox(W - 0.012, 6e-3, D / Math.cos(tilt) - 0.02, 3e-3), panel, { p: [0, 1e-3, 0] });
      for (const s of [-1, 1]) bx(b, 0.02, 0.07 + Math.tan(tilt) * D, D, woodCheek, [s * (W / 2 + 6e-3), (0.07 + Math.tan(tilt) * D) / 2, 0], 6e-3);
      const ty = 4e-3;
      for (let ch = 0; ch < 8; ch++) {
        const x = -W / 2 + 0.04 + ch * 0.058;
        for (let k = 0; k < 4; k++) knobAt(sb, [x, ty, -0.18 + k * 0.05], 9e-3, k === 0 ? c.m("accent", "paint.primary") : k < 3 ? "plastic.dark" : "paint.secondary");
        sb.add(rbox(0.022, 8e-3, 0.014, 3e-3), ch % 3 === 0 ? "glow.bad" : neon ? "glow.interact" : "plastic.grey", { p: [x, ty + 4e-3, 0.035] });
        sb.add(cbox(0.016, 2e-3, 0.01, 8e-4), "paint.white", { p: [x, ty, 0.06] });
        const fz = 0.13;
        sb.add(rbox(6e-3, 3e-3, 0.09, 12e-4), "ink", { p: [x, ty + 5e-4, fz] });
        const f = sb.part(`fader${ch}`, { p: [x, ty, fz] });
        f.p.g.userData.travel = 0.07;
        f.add(rbox(0.016, 0.014, 0.012, 3e-3), capM, { p: [0, 7e-3, 0] });
        f.add(box(0.0165, 22e-4, 22e-4), "ink", { p: [0, 0.0135, 0] });
        sb.add(box(0.016, 16e-4, 8e-3), ch < 4 ? M(4165600, "plastic") : ch < 6 ? M(15909424, "plastic") : M(14698554, "plastic"), { p: [x, ty + 4e-4, fz + 0.062] });
      }
      const mx = W / 2 - 0.06;
      sb.add(rbox(6e-3, 3e-3, 0.09, 12e-4), "ink", { p: [mx, ty + 5e-4, 0.13] });
      const mf = sb.part("fader8", { p: [mx, ty, 0.13] });
      mf.p.g.userData.travel = 0.07;
      mf.add(rbox(0.018, 0.015, 0.013, 3e-3), c.m("accent", "paint.primary"), { p: [0, 75e-4, 0] });
      for (let k = 0; k < 3; k++) knobAt(sb, [mx, ty, -0.16 + k * 0.05], 0.012, "plastic.dark");
      const mbz = -D / 2 + 0.03;
      bx(b, W - 0.02, 0.08, 0.05, bodyM, [0, 0.05 + Math.tan(tilt) * D + 0.03, mbz], 8e-3, [tilt * 2, 0, 0]);
      screenFace(b.at({ p: [0, 0.05 + Math.tan(tilt) * D + 0.035, mbz + 0.027], r: [-0.25, 0, 0] }), { w: W - 0.08, h: 0.05, bezel: 4e-3, depth: 4e-3 });
      if (neon) {
        const mf2 = b.at({ p: [0, 0.05 + Math.tan(tilt) * D + 0.035, mbz + 0.033], r: [-0.25, 0, 0] });
        for (let ch = 0; ch < 9; ch++) {
          const x = -W / 2 + 0.06 + ch * 0.062;
          const lvl = 3 + ch * 5 % 5;
          for (let k = 0; k < lvl; k++) mf2.add(box(0.044, 42e-4, 2e-3), k > 5 ? "glow.bad" : k > 3 ? "glow.hot" : "glow.ok", { p: [x, -0.019 + k * 55e-4, 0] });
        }
        b.add(cbox(W, 0.012, 8e-3, 2e-3), "glow.warm", { p: [0, 0.044, D / 2 + 3e-3] });
        b.add(cbox(W + 0.03, 8e-3, D + 0.01, 2e-3), "glow.interact", { p: [0, 4e-3, 0] });
        const cheekH = 0.07 + Math.tan(tilt) * D;
        for (const s2 of [-1, 1]) {
          b.add(cbox(0.012, 0.01, D - 0.01, 2e-3), "glow.interact", { p: [s2 * (W / 2 + 6e-3), cheekH + 4e-3, 0] });
          b.add(cbox(4e-3, 0.012, D - 0.06, 12e-4), "glow.warm", { p: [s2 * (W / 2 + 0.0175), cheekH * 0.5, 0] });
        }
        b.add(cbox(W - 0.03, 8e-3, 0.01, 2e-3), "glow.warm", { p: [0, 0.05 + Math.tan(tilt) * D + 0.07, mbz - 8e-3], r: [tilt * 2, 0, 0] });
      }
      labelPlate(b.at({ p: [-W / 2 + 0.07, 0.025, D / 2 + 6e-4] }), { w: 0.1, h: 0.02, text: "STUDIO 8", bg: "#2e3038", fg: "#f3efe6", plate: false });
      b.mark("top", [0, 0.05 + Math.tan(tilt) * D + 0.08, mbz]);
    }
  },
  // ============================================================ microphone + stand
  microphone: {
    desc: "Microphone: stage vocal mic (ball grille) on a round-base stand with a boom-free clip, 1.5 m, cable to the floor; or a podcast desk mic (side-address capsule in a shock mount with a foam windscreen on a weighted desk stand, 0.33 m). Anchors head (grille centre, +Z = towards the speaker), grip (stage mic handle), top",
    category: "music",
    tags: ["microphone", "mic", "stand", "karaoke", "podcast", "singing", "stage", "speech", "broadcast"],
    variants: ["stage", "podcast"],
    slots: { body: "rubber.black", grille: "metal.chrome", stand: "metal.dark", accent: "paint.primary" },
    anchors: ["head", "grip", "top"],
    heroScale: 1.2,
    gallery: { podcast: { variant: "podcast" } },
    build(c) {
      const b = c.b;
      const st = c.m("stand");
      const grille = c.m("grille");
      if (c.variant === "podcast") {
        bx(b, 0.2, 0.026, 0.17, st, [0, 0.015, 0], 0.01);
        bx(b, 0.19, 4e-3, 0.16, "rubber.black", [0, 2e-3, 0], 2e-3);
        b.add(rod([0, 0.025, -0.02], [0, 0.14, -0.02], 8e-3, 8e-3, 10), "metal.chrome");
        b.add(sphere(0.012, 10, 8), st, { p: [0, 0.145, -0.02] });
        const mb2 = b.at({ p: [0, 0.225, -0.01], r: [0.26, 0, 0] });
        mb2.add(torus(0.05, 3e-3, 5, 28).rotateX(PI / 2), st);
        mb2.add(torus(0.05, 3e-3, 5, 28).rotateX(PI / 2), st, { p: [0, 0.06, 0] });
        for (let i = 0; i < 4; i++) {
          const a = i / 4 * TAU + PI / 4;
          const a2 = a + PI / 4;
          mb2.add(rod([Math.cos(a) * 0.05, 0, Math.sin(a) * 0.05], [Math.cos(a) * 0.05, 0.06, Math.sin(a) * 0.05], 25e-4, 25e-4, 4), st);
          for (const [y0, y1] of [[0, 0.012], [0.06, 0.048]]) mb2.add(rod([Math.cos(a) * 0.05, y0, Math.sin(a) * 0.05], [Math.cos(a2) * 0.027, y1, Math.sin(a2) * 0.027], 14e-4, 14e-4, 4), "fabric.dark");
        }
        const yk0 = mb2.point([0.062, 0.03, 0]);
        const yk1 = mb2.point([-0.062, 0.03, 0]);
        b.add(sweep([yk0, [0.064, 0.17, -0.02], [0.05, 0.152, -0.02], [-0.05, 0.152, -0.02], [-0.064, 0.17, -0.02], yk1], 45e-4, { seg: 20, radial: 6, curve: "centripetal" }), st);
        b.add(rod([0, 0.145, -0.02], [0, 0.152, -0.02], 8e-3, 8e-3, 8), st);
        for (const x of [0.056, -0.056]) mb2.add(cyl(8e-3, 0.012, 10).rotateZ(PI / 2), st, { p: [x + (x > 0 ? 6e-3 : 6e-3), 0.03, 0] });
        for (const x of [0.05, -0.05]) mb2.add(rod([x, 0, 0], [x, 0.06, 0], 25e-4, 25e-4, 4), st);
        mb2.add(lathe([[0, -0.05], [0.022, -0.05], [0.026, -0.04], [0.026, 0.06], [0, 0.06]], 20, 40), c.m("body", "paint.dark"));
        mb2.add(lathe([[0.024, 0.06], [0.027, 0.062], [0.027, 0.07], [0.024, 0.072]], 20, 40), c.m("accent"));
        const ws = [[0, 0.052]];
        for (let i = 0; i <= 16; i++) {
          const t = i / 16;
          const r0 = 0.03 + 0.012 * Math.sin(Math.min(1, t * 1.6) * PI * 0.5) - 0.012 * t * t;
          ws.push([Math.max(4e-3, r0 * Math.sin(t * PI) ** 0.25 * (1 + (i % 2 ? 0.05 : 0))), 0.052 + t * 0.11]);
        }
        ws.push([0, 0.162]);
        const wsg = lathe(ws, 20, 60);
        tint(wsg, (_x, y) => 0.88 + 0.12 * Math.cos((y - 0.052) * 145 * PI / 1));
        mb2.add(wsg, "fabric.dark");
        b.mark("head", mb2.point([0, 0.105, 0]), [0.26, 0, 0]);
        b.mark("grip", mb2.point([0, 0, 0]), gripRot([0, 1, 0], [0, 0, 1]));
        b.mark("top", mb2.point([0, 0.16, 0]));
        return;
      }
      b.add(lathe([[0, 0], [0.14, 0], [0.142, 6e-3], [0.13, 0.016], [0.03, 0.022], [0, 0.022]], 32, 40), st);
      b.add(ring(0.138, 6e-3, 32), "rubber.black", { p: [0, 4e-3, 0] });
      b.add(rod([0, 0.02, 0], [0, 0.95, 0], 0.011, 0.011, 12), st);
      b.add(lathe([[0.011, 0.93], [0.02, 0.935], [0.022, 0.98], [0.012, 0.99]], 14, 40), "plastic.dark");
      b.add(rod([0, 0.98, 0], [0, 1.42, 0], 75e-4, 75e-4, 10), "metal.chrome");
      const mb = b.at({ p: [0, 1.44, 0.01], r: [1.25, 0, 0] });
      b.add(rbox(0.02, 0.03, 0.03, 6e-3), "plastic.dark", { p: [0, 1.43, 5e-3] });
      const body2 = c.m("body");
      mb.add(lathe([[0, -0.1], [0.011, -0.1], [0.013, -0.09], [0.019, 0.02], [0.021, 0.035], [0, 0.035]], 18, 40), body2);
      mb.add(lathe([[0.021, 0.035], [0.024, 0.04], [0.024, 0.05], [0.02, 0.052]], 18, 40), c.m("accent", "metal.dark"));
      const gR = 0.0365;
      const g = sphere(gR, 22, 16);
      tint(g, (x, y, z) => 0.8 + 0.2 * Math.abs(Math.sin((x + y) * 420) * Math.sin((z - y) * 420)));
      const gy = 0.052 + gR * 0.62;
      mb.add(g, c.m("grille", M(14080735, "brushed")), { p: [0, gy, 0] });
      mb.add(ring(gR + 5e-4, 22e-4, 28), grille, { p: [0, gy, 0] });
      b.mark("head", mb.point([0, gy, 0]), [1.25 - PI / 2, 0, 0]);
      b.mark("grip", mb.point([0, -0.04, 0]), [1.25, 0, 0]);
      const tail = mb.point([0, -0.1, 0]);
      b.add(sweep([tail, [0, tail[1] - 0.15, tail[2] - 0.03], [0.015, 1, -0.016], [0.016, 0.5, -0.015], [0.03, 0.06, -0.04], [0.1, 0.03, -0.1], [0.16, 6e-3, -0.16], [0.24, 6e-3, -0.2]], 35e-4, { seg: 40, radial: 6 }), "rubber.black");
      b.add(cyl(65e-4, 0.04, 10).rotateZ(-PI / 2).rotateY(0.45), "metal.dark", { p: [0.24, 7e-3, -0.2] });
      b.mark("top", [0, 1.5, 0]);
    }
  },
  // ============================================================ speakers (PA stack, line array, wedge)
  speakerStack: {
    desc: 'Pro audio speakers (the furniture `speaker` covers bookshelf / tower / single PA): PA stack (two 18" subwoofers + a two-way top with horn, 1.75 m), ground-stacked line array (sub base, rigging frame and 6 curved cabinets, 2.0 m) or a stage monitor wedge (0.5 m); neon = PA stack with glowing accent strips and woofer rings. Woofer cones are parts woofer, woofer1... (pump scale.z / setAssetState pump). Anchors woofer, top',
    category: "music",
    tags: ["speaker", "pa", "sound system", "subwoofer", "line array", "monitor", "concert", "club", "party", "stage"],
    variants: ["paStack", "lineArray", "monitor", "neon"],
    slots: { cab: "paint.dark", grille: "fabric.dark", cone: "rubber.black", trim: "metal.steel", accent: "paint.accent" },
    anchors: ["woofer", "top"],
    states: { pump: { desc: "woofer excursion -1..1 (drive from audio level)", default: 0, range: [-1, 1], apply: (obj, v) => obj.traverse((o) => {
      var _a;
      if (/^woofer\d*$/.test(o.name)) o.position.z = ((_a = o.userData).z0 ?? (_a.z0 = o.position.z)) + 0.012 * Number(v);
    }) } },
    gallery: { lineArray: { variant: "lineArray" }, monitor: { variant: "monitor" }, neon: { variant: "neon", theme: "neonNight" } },
    build(c) {
      const b = c.b;
      const neon = c.variant === "neon";
      const cab = c.m("cab", neon ? void 0 : 5724770);
      const cloth = c.m("grille", neon ? void 0 : 2500395);
      const coneM = c.m("cone", neon ? void 0 : 6974835);
      const trim = c.m("trim");
      const cornerM = M(7829886, "matte");
      const glow = neon ? M("glow.warm") : null;
      const ringGlow = neon ? M("glow.interact") : null;
      let wi = 0;
      const woofer = (bb, p, r) => {
        const w = bb.part(wi === 0 ? "woofer" : `woofer${wi}`, { p: [p[0], p[1], p[2] + r * 0.13] });
        wi++;
        w.add(torus(r * 1, r * 0.07, 6, 28), ringGlow ?? "rubber.black");
        w.add(faceZ(lathe([[r * 0.97, 0], [r * 0.6, -r * 0.08], [r * 0.3, -r * 0.12], [0, -r * 0.12]], 24, 60)), coneM);
        w.add(sphere(r * 0.28, 12, 8).scale(1, 1, 0.45), "rubber.black", { p: [0, 0, -r * 0.1] });
        bb.add(torus(r * 1.12, Math.max(5e-3, r * 0.04), 6, 28), trim, { p: [p[0], p[1], p[2] + r * 0.02] });
      };
      const grilleFace = (bb, w, h, cx, cy, z) => {
        bb.add(rbox(w, h, 8e-3, 3e-3), cloth, { p: [cx, cy, z - 4e-3] });
        for (const s of [-1, 1]) {
          bb.add(rbox(w + 0.012, 0.012, 0.01, 3e-3), trim, { p: [cx, cy + s * (h / 2 + 2e-3), z - 2e-3] });
          bb.add(rbox(0.012, h + 0.012, 0.01, 3e-3), trim, { p: [cx + s * (w / 2 + 2e-3), cy, z - 2e-3] });
        }
      };
      const corners = (bb, W, H, D, y0, z0 = 0) => {
        for (const sx of [-1, 1]) for (const sy of [0, 1]) for (const sz of [-1, 1]) bb.add(rbox(0.05, 0.05, 0.05, 0.012), cornerM, { p: [sx * (W / 2 - 0.018), y0 + 0.018 + sy * (H - 0.036), z0 + sz * (D / 2 - 0.018)] });
      };
      const sides = (bb, W, H, D, y0, z0 = 0) => {
        for (const s of [-1, 1]) {
          bb.add(rbox(8e-3, 0.07, 0.17, 3e-3), "ink", { p: [s * (W / 2 + 1e-3), y0 + H * 0.62, z0] });
          bb.add(rod([s * (W / 2 + 6e-3), y0 + H * 0.62 + 0.014, z0 - 0.065], [s * (W / 2 + 6e-3), y0 + H * 0.62 + 0.014, z0 + 0.065], 7e-3), trim);
          if (glow) bb.add(rbox(6e-3, 0.01, D - 0.08, 2e-3), glow, { p: [s * (W / 2 + 1e-3), y0 + 0.05, z0] });
        }
        bb.add(rbox(0.12, 0.08, 6e-3, 3e-3), trim, { p: [0, y0 + H * 0.3, z0 - D / 2 - 2e-3] });
        for (const s of [-1, 1]) bb.add(faceZ(cyl(0.013, 8e-3, 12)), "ink", { p: [s * 0.03, y0 + H * 0.3, z0 - D / 2 - 0.01] });
      };
      const accentStrip = (bb, w, p) => bb.add(rbox(w, 0.014, 6e-3, 2e-3), glow ?? c.m("accent"), { p });
      const sub = (y0, W = 0.62, H = 0.52, D = 0.62) => {
        bx(b, W, H, D, cab, [0, y0 + H / 2, 0], 0.012);
        grilleFace(b, W - 0.08, H - 0.08, 0, y0 + H / 2, D / 2 + 2e-3);
        woofer(b, [0, y0 + H / 2, D / 2 + 4e-3], H * 0.38);
        corners(b, W, H, D, y0);
        sides(b, W, H, D, y0);
        accentStrip(b, W * 0.32, [0, y0 + H - 0.018, D / 2 + 3e-3]);
        if (glow) for (const s of [-1, 1]) b.add(rbox(8e-3, H - 0.1, 6e-3, 2e-3), glow, { p: [s * (W / 2 - 0.015), y0 + H / 2, D / 2 + 4e-3] });
      };
      if (c.variant === "monitor") {
        const W = 0.55;
        b.add(extrude(polyShape([[-0.2, 0], [0.2, 0], [0.2, 0.12], [-0.12, 0.38], [-0.2, 0.38]]), W, { bevel: 0.012 }).rotateY(-PI / 2), cab);
        const face = b.at({ p: [0, 0.255, 0.045], r: [-(PI / 2 - 0.68), 0, 0] });
        grilleFace(face, W - 0.06, 0.27, 0, 0, 0.016);
        woofer(face, [-0.08, 0, 0.018], 0.1);
        face.add(faceZ(lathe([[0.05, 0], [0.012, -0.04], [0, -0.04]], 4, 0, PI / 4)), "metal.dark", { p: [0.15, 0, 0.018] });
        b.add(rbox(W - 0.03, 0.014, 0.012, 4e-3), c.m("accent"), { p: [0, 0.01, 0.2] });
        labelPlate(face.at({ p: [0.15, -0.11, 0.0175] }), { w: 0.07, h: 0.018, text: "MON", bg: "#2e3038", fg: "#ffffff", plate: false, t: 1e-3 });
        b.add(rbox(0.2, 0.045, 0.01, 0.012), "ink", { p: [0, 0.31, -0.211] });
        b.add(rod([-0.08, 0.318, -0.214], [0.08, 0.318, -0.214], 8e-3), trim);
        b.add(rbox(0.16, 0.09, 6e-3, 3e-3), trim, { p: [0, 0.13, -0.214] });
        for (const s of [-1, 1]) b.add(faceZ(cyl(0.014, 0.01, 12)), "ink", { p: [s * 0.04, 0.13, -0.226] });
        b.add(rbox(0.016, 0.01, 4e-3, 2e-3), "glow.ok", { p: [0, 0.155, -0.218] });
        for (const s of [-1, 1]) for (const z of [-0.17, 0.17]) b.add(rbox(0.05, 0.02, 0.05, 0.01), cornerM, { p: [s * (W / 2 - 0.03), 8e-3, z] });
        b.mark("top", [0, 0.38, -0.16]);
        return;
      }
      if (c.variant === "lineArray") {
        sub(0, 0.8, 0.5, 0.6);
        bx(b, 0.84, 0.04, 0.5, trim, [0, 0.52, 0], 6e-3);
        let y = 0.58;
        let ang = 0;
        const H = 0.2;
        const W = 0.78;
        const D = 0.5;
        let topP = [0, y, 0];
        for (let i = 0; i < 6; i++) {
          const bb = b.at({ p: [0, y + H / 2, 0.02 - i * 0.012], r: [ang, 0, 0] });
          bb.add(rbox(W, H, D, 0.01), cab);
          grilleFace(bb, W - 0.04, H - 0.04, 0, 0, D / 2 + 2e-3);
          for (const s of [-1, 1]) woofer(bb, [s * 0.24, 0, D / 2 + 4e-3], 0.065);
          bb.add(faceZ(lathe([[0.075, 0], [0.012, -0.05], [0, -0.05]], 4, 0, PI / 4)).scale(1.2, 0.85, 1), "metal.dark", { p: [0, 0, D / 2 + 6e-3] });
          for (const s of [-1, 1]) bb.add(rbox(0.014, H + 0.01, 0.1, 3e-3), trim, { p: [s * (W / 2 + 7e-3), 0, -D / 2 + 0.07] });
          for (const s of [-1, 1]) bb.add(rbox(0.024, 0.024, 0.024, 6e-3), cornerM, { p: [s * (W / 2 - 0.012), H / 2 - 0.012, D / 2 - 0.012] });
          accentStrip(bb, 0.1, [W / 2 - 0.08, -H / 2 + 0.014, D / 2 + 4e-3]);
          if (glow) bb.add(rbox(W - 0.06, 6e-3, 6e-3, 2e-3), glow, { p: [0, H / 2 - 8e-3, D / 2 + 4e-3] });
          topP = bb.point([0, H / 2, 0]);
          y += H * Math.cos(ang) + 4e-3;
          ang -= 0.02 + i * 0.025;
        }
        const fb = b.at({ p: [topP[0], topP[1] + 0.02, topP[2]], r: [ang + 0.02 + 5 * 0.025, 0, 0] });
        fb.add(rbox(W + 0.08, 0.04, 0.08, 8e-3), trim);
        for (const s of [-1, 1]) {
          fb.add(rbox(0.016, 0.1, D * 0.9, 4e-3), trim, { p: [s * (W / 2 + 0.03), 0.02, 0] });
        }
        fb.add(rbox(0.08, 0.03, D * 0.85, 6e-3), trim, { p: [0, 0.03, 0] });
        for (const z of [-0.14, 0, 0.14]) fb.add(torus(0.022, 6e-3, 6, 14).rotateY(PI / 2), "metal.dark", { p: [0, 0.07, z] });
        labelPlate(b.at({ p: [0, 0.019, 0.3015] }), { w: 0.12, h: 0.022, text: "LA-6", bg: "#2e3038", fg: "#f5c84a", plate: false, t: 1e-3 });
        b.mark("top", fb.point([0, 0.1, 0]));
        return;
      }
      sub(0);
      sub(0.53);
      const ty = 1.06;
      const TW = 0.42;
      const TH = 0.66;
      const TD = 0.4;
      const tz = -0.06;
      bx(b, TW, TH, TD, cab, [0, ty + TH / 2, tz], 0.012);
      grilleFace(b, TW - 0.06, TH - 0.06, 0, ty + TH / 2, tz + TD / 2 + 2e-3);
      woofer(b, [0, ty + 0.24, tz + TD / 2 + 4e-3], 0.15);
      b.add(faceZ(lathe([[0.15, 0], [0.02, -0.08], [0, -0.08]], 4, 0, PI / 4)).scale(1, 0.6, 1), "metal.dark", { p: [0, ty + 0.5, tz + TD / 2 + 6e-3] });
      corners(b, TW, TH, TD, ty, tz);
      sides(b, TW, TH, TD, ty, tz);
      accentStrip(b, TW * 0.5, [0, ty + TH - 0.06, tz + TD / 2 + 4e-3]);
      if (glow) for (const s of [-1, 1]) b.add(rbox(8e-3, TH - 0.12, 6e-3, 2e-3), glow, { p: [s * (TW / 2 - 0.012), ty + TH / 2, tz + TD / 2 + 4e-3] });
      b.add(faceZ(cyl(0.012, 4e-3, 12)), "glow.ok", { p: [TW / 2 - 0.06, ty + 0.05, tz + TD / 2 + 2e-3] });
      labelPlate(b.at({ p: [0, 0.019, 0.3115] }), { w: 0.14, h: 0.022, text: "SUB-18", bg: "#2e3038", fg: "#f5c84a", plate: false, t: 1e-3 });
      b.mark("top", [0, ty + TH, tz]);
    }
  },
  // ============================================================ orchestra section
  orchestraSection: {
    desc: "Seated orchestra section, 2.3 x 1.3 x 1.6 m: three musicians in concert dress (navy / charcoal / black, trousers) on chairs in a shallow arc facing +Z (towards the conductor), one music stand each, instruments in playing pose. strings = 2 violins + cello, brass = trumpet, trombone, tuba, woodwind = flute, clarinet, bassoon, percussion = timpani pair, snare, crash cymbals. Tile several to fill an orchestra. Anchors section0 (centre), player0..2 (heads), seat0..2; state pose play / rest",
    category: "characters",
    tags: ["orchestra", "musicians", "band", "concert", "conductor", "strings", "brass", "woodwind", "percussion", "npc", "classical"],
    variants: ["strings", "brass", "woodwind", "percussion"],
    slots: { suit: "fabric.dark", chair: "wood.mid", stand: "metal.dark", desk: "plastic.grey", brass: "metal.brass", wood: "wood.mid" },
    anchors: ["section0", "player0", "player2", "seat0", "seat2"],
    budget: "large",
    states: {
      pose: {
        desc: "play: instruments up, arms in playing positions; rest: hands in laps, instruments resting on laps / knees / the floor (cello, tuba, bassoon and percussion stay put)",
        default: "play",
        values: ["play", "rest"],
        apply: (obj, v) => {
          const play = v !== "rest";
          obj.traverse((o) => {
            const d = o.userData.pose;
            if (!d) return;
            for (const j of ["upperArmL", "upperArmR", "lowerArmL", "lowerArmR", "upperLegL", "upperLegR", "lowerLegL", "lowerLegR"]) {
              const r = (play ? d[j] : REST[j]) ?? d[j];
              if (!r) continue;
              o.traverse((q) => {
                if (q.name === j) q.rotation.set(r[0], r[1], r[2]);
              });
            }
            o.traverse((q) => {
              var _a;
              if (q.name !== "hips") return;
              (_a = q.userData).baseY ?? (_a.baseY = q.position.y);
              q.position.y = q.userData.baseY - (q.userData.sitDrop ?? 0);
            });
          });
          eachNamed(obj, "held", (o) => o.visible = play);
          eachNamed(obj, "restHeld", (o) => o.visible = !play);
        }
      }
    },
    gallery: { brass: { variant: "brass" }, woodwind: { variant: "woodwind" }, percussion: { variant: "percussion" }, rest: { state: { pose: "rest" } } },
    build(c) {
      const b = c.b;
      const sec = c.variant;
      const suit = c.m("suit");
      const brassM = c.m("brass");
      const woodM = c.m("wood");
      const SK = ["skin.pale", "skin.light", "skin.tan", "skin.mid", "skin.brown", "skin.deep"];
      const HR = ["hair.black", "hair.brown", "hair.grey", "hair.blond", "hair.auburn", "hair.black"];
      const HS = ["short", "bun", "crop", "bob", "ponytail", "curly", "bald"];
      const places = [[-0.78, -0.12], [0, 0.02], [0.78, -0.12]];
      places.forEach(([x, z], i) => {
        const r = c.rnd;
        const yaw = -x * 0.28;
        const fb = b.at({ p: [x, 0, z], r: [0, yaw, 0] });
        const H = 1.62 + r() * 0.16;
        const suitI = c.overridden("suit") ? suit : [suit, M(3816774, "matte"), M(1579036, "matte")][i];
        const role = sec === "strings" ? i === 2 ? "cello" : "violin" : sec === "brass" ? ["trumpet", "trombone", "tuba"][i] : sec === "woodwind" ? ["flute", "clarinet", "bassoon"][i] : ["timpani", "snare", "cymbals"][i];
        const bodyB = fb.part(`musician${i}`, { p: [0, 0, 0.06] });
        const L = body(bodyB, {
          height: H,
          skin: SK[Math.floor(r() * SK.length)],
          hair: HR[Math.floor(r() * HR.length)],
          hairStyle: HS[Math.floor(r() * HS.length)],
          top: suitI,
          topStyle: "long",
          bottom: suitI,
          bottomStyle: r() < 0 ? "skirt" : "trousers",
          shoes: "lacquer.black",
          accent: "paint.white",
          build: r(),
          expressions: ["neutral"],
          seed: c.seed + i * 17
        });
        const drop = L.hipY - (L.shin + 0.07 * L.thigh);
        const seatY = L.hipY - drop - 0.045 * H;
        chair(fb, seatY - 4e-3, c.m("chair"), "metal.dark");
        b.mark(`seat${i}`, fb.point([0, seatY, 0.03]));
        const P = {
          violin: [[-1.35, 0.2, 0.75], [-1.35, 0, 0], [-0.75, 0, -0.55], [-1.05, 0, 0]],
          cello: [[-1, 0, 0.35], [-1, 0, 0], [-0.35, 0, -0.45], [-1.1, 0, 0]],
          trumpet: [[-1.05, 0, 0.12], [-1.55, 0, 0], [-1.05, 0, -0.12], [-1.55, 0, 0]],
          trombone: [[-1.05, 0, 0.12], [-1.55, 0, 0], [-1.25, 0, -0.1], [-0.6, 0, 0]],
          tuba: [[-0.6, 0, 0.35], [-1.3, 0, 0], [-0.6, 0, -0.35], [-1.3, 0, 0]],
          flute: [[-1.2, 0, 0.1], [-1.75, 0, 0], [-0.9, 0, -0.7], [-1, 0, 0]],
          clarinet: [[-0.55, 0, 0.15], [-1.4, 0, 0], [-0.4, 0, -0.15], [-1.25, 0, 0]],
          bassoon: [[-0.5, 0, 0.2], [-1.3, 0, 0], [-0.3, 0, -0.25], [-1.2, 0, 0]],
          timpani: [[-0.75, 0, 0.3], [-0.85, 0, 0], [-0.75, 0, -0.3], [-0.85, 0, 0]],
          snare: [[-0.55, 0, 0.18], [-1, 0, 0], [-0.55, 0, -0.18], [-1, 0, 0]],
          bassDrum: [[-0.4, 0, 0.12], [-0.6, 0, 0], [-0.9, 0, -0.3], [-0.9, 0, 0]],
          cymbals: [[-0.8, 0, 0.45], [-1.2, 0, 0], [-0.8, 0, -0.45], [-1.2, 0, 0]]
        };
        const [uaL, laL, uaR, laR] = P[role];
        const pose = { upperArmL: uaL, lowerArmL: laL, upperArmR: uaR, lowerArmR: laR, upperLegL: [-1.5, 0, 0.12], upperLegR: [-1.5, 0, -0.12], lowerLegL: [1.45, 0, -0.1], lowerLegR: [1.45, 0, 0.1] };
        bodyB.p.g.userData.pose = pose;
        const shY = L.shoulderY - drop;
        const hand = (s) => {
          const [ua, la] = s === 1 ? [uaL, laL] : [uaR, laR];
          const h = armHand([s * L.shoulderX, shY, 0], ua, la, L.upperArm, L.lowerArm, 0.038 * H);
          return [h[0], h[1], h[2] + 0.06];
        };
        const hL = hand(1);
        const hR = hand(-1);
        const headY = L.neckY - drop + 0.09 * H;
        const mouth = [0, headY - 0.042 * H, 0.06 + 0.07 * H];
        const chin = [0.03, headY - 0.07 * H, 0.06 + 0.04 * H];
        b.mark(`player${i}`, fb.point([0, headY, 0.06]));
        const held = fb.part("held");
        const along = (a, e) => [e[0] - a[0], e[1] - a[1], e[2] - a[2]];
        if (role === "violin") {
          const dir = along(chin, hL);
          violinBody(held.at({ p: [chin[0] - dir[0] * 0.05, chin[1] - dir[1] * 0.05 - 0.02, chin[2] - dir[2] * 0.05], r: gripRot(dir, [0.3, 1, 0]) }), { varnish: woodM, ribs: 0.032, lite: true });
          bow(held.at({ p: hR, r: gripRot([0.95, 0.15, 0.35], [0, 1, 0]) }), 0.72, true);
        } else if (role === "cello") {
          const pin = [0, 4e-3, 0.67];
          fb.add(rod(pin, [0, 0.2, 0.6], 5e-3, 6e-3, 6), "metal.dark");
          violinBody(fb.at({ p: [0, 0.18, 0.61], r: gripRot([0, 1, -0.34], [0, 0, 1]), s: 2 }), { varnish: woodM, ribs: 0.06, lite: true });
          bow(held.at({ p: hR, r: gripRot([0.98, -0.1, 0.2], [0, 1, 0]) }), 0.7, true);
        } else if (role === "trumpet" || role === "trombone") {
          trumpet(held.at({ p: mouth, r: [0.18, 0, 0] }), brassM, role === "trombone");
        } else if (role === "tuba") {
          const tb = fb.at({ p: [0.04, seatY + 0.12, 0.3] });
          tb.add(lathe([[0, 0], [0.09, 0], [0.11, 0.08], [0.11, 0.42], [0.1, 0.5], [0, 0.5]], 20, 40), brassM);
          tb.add(lathe([[0.1, 0.48], [0.13, 0.6], [0.24, 0.74], [0.235, 0.745], [0.12, 0.62], [0.09, 0.5]], 24, 40), brassM);
          for (let k = 0; k < 4; k++) tb.add(cyl(0.012, 0.09, 8), brassM, { p: [0.12, 0.2 + k * 0.025, 0.03], r: [0, 0, PI / 2] });
          held.add(sweep([[0.15, seatY + 0.42, 0.33], [0.1, seatY + 0.67, 0.3], [mouth[0] - 0.04 + 0.04, mouth[1] - 0.02, mouth[2] - 0.02]], 7e-3, { seg: 10, radial: 6 }), brassM);
        } else if (role === "flute") {
          const a = [mouth[0] + 0.12, mouth[1] - 0.02, mouth[2] + 0.02];
          const e = [hR[0] - 0.12, hR[1] + 0.02, hR[2]];
          held.add(rod(a, e, 0.02, 0.02, 12), M(15001838, "brushed"));
          held.add(sphere(0.022, 10, 6), M(16054008, "gloss"), { p: e });
          held.add(sphere(0.024, 10, 6).scale(1, 0.5, 1), M(16054008, "gloss"), { p: [a[0] + (e[0] - a[0]) * 0.08, a[1] + (e[1] - a[1]) * 0.08 + 0.016, a[2] + (e[2] - a[2]) * 0.08] });
          for (let k = 2; k < 8; k++) held.add(sphere(0.012, 8, 4).scale(1, 0.6, 1), M(16316666, "gloss"), { p: [a[0] + (e[0] - a[0]) * (k / 9), a[1] + (e[1] - a[1]) * (k / 9) + 0.019, a[2] + (e[2] - a[2]) * (k / 9)] });
        } else if (role === "clarinet" || role === "bassoon") {
          const bassoon = role === "bassoon";
          const end = bassoon ? [-0.14, seatY + 0.12, 0.34] : [(hL[0] + hR[0]) / 2, (hL[1] + hR[1]) / 2 - 0.2, (hL[2] + hR[2]) / 2 + 0.15];
          const top = bassoon ? [0.3, headY + 0.2, 0.36] : mouth;
          const dir = along(end, top);
          const len = Math.hypot(dir[0], dir[1], dir[2]);
          const cb = (bassoon ? fb : held).at({ p: end, r: gripRot(dir, [0, 0, 1]) });
          if (bassoon) {
            cb.add(lathe([[0, 0], [0.03, 0], [0.03, len * 0.55], [0, len * 0.56]], 12, 40), woodM, { p: [0.062, 0.02, 0] });
            cb.add(cbox(0.13, 0.07, 0.07, 0.025), "lacquer.black", { p: [0.031, 0, 0] });
            cb.add(ring(0.031, 4e-3, 12), M(15659252, "gloss"), { p: [0.062, len * 0.55, 0] });
          }
          const silver = M(15659252, "gloss");
          const r0 = bassoon ? 0.045 : 0.026;
          cb.add(lathe([[0, 0], [bassoon ? 0.045 : 0.064, 0], [bassoon ? 0.045 : 0.03, bassoon ? 0.02 : 0.09], [bassoon ? 0.042 : 0.024, len * 0.95], [0.012, len], [0, len]], 16, 40), bassoon ? woodM : M(2760218, "lacquer"));
          for (let k = 1; k < 6; k++) cb.add(ring(r0 + 5e-4, 36e-4, 14), silver, { p: [0, len * (0.18 + k * 0.13), 0] });
          for (let k = 0; k < 4; k++) cb.add(sphere(9e-3, 8, 4).scale(1, 0.6, 0.6), silver, { p: [0, len * (0.3 + k * 0.14), r0] });
          if (!bassoon) cb.add(ring(0.064, 4e-3, 20), silver, { p: [0, 2e-3, 0] });
          else cb.add(ring(0.046, 5e-3, 16), silver, { p: [0, len * 0.97, 0] });
          if (bassoon) {
            const wj = [lerp(end[0], top[0], 0.55) + 0.05, lerp(end[1], top[1], 0.55), lerp(end[2], top[2], 0.55)];
            held.add(sweep([wj, [wj[0] - 0.05, wj[1] + 0.06, wj[2] + 0.02], [mouth[0] + 0.03, mouth[1] - 0.02, mouth[2] + 0.04]], 4e-3, { seg: 8, radial: 5 }), "metal.chrome");
          }
        }
        const rp = fb.part("restHeld");
        const lapY = seatY + 0.13;
        if (role === "violin") {
          violinBody(rp.at({ p: [0.1, lapY + 0.02, 0.3], r: gripRot([0.15, 0.25, 1], [0, 1, 0]) }), { varnish: woodM, ribs: 0.032, lite: true });
          bow(rp.at({ p: [-0.22, lapY + 0.04, 0.22], r: gripRot([1, 0.05, 0.25], [0, 1, 0]) }), 0.72, true);
        } else if (role === "cello") {
          bow(rp.at({ p: [-0.25, lapY + 0.03, 0.2], r: gripRot([0.9, 0.1, 0.4], [0, 1, 0]) }), 0.7, true);
        } else if (role === "trumpet") {
          trumpet(rp.at({ p: [-0.1, lapY + 0.02, 0.18], r: [-1.25, 0, 0] }), brassM, false);
        } else if (role === "trombone") {
          trumpet(rp.at({ p: [0.36, 0.08, 0.28], r: [-PI / 2, 0, 0] }), brassM, true);
        } else if (role === "flute") {
          const a = [-0.26, lapY + 0.03, 0.3];
          const e = [0.24, lapY + 0.03, 0.34];
          rp.add(rod(a, e, 0.02, 0.02, 12), M(15001838, "brushed"));
          rp.add(sphere(0.022, 10, 6), M(16054008, "gloss"), { p: e });
        } else if (role === "clarinet") {
          const cl = rp.at({ p: [-0.12, lapY, 0.36], r: [-0.12, 0, 0] });
          cl.add(lathe([[0, 0], [0.064, 0], [0.03, 0.09], [0.024, 0.6], [0.012, 0.64], [0, 0.64]], 16, 40), M(2760218, "lacquer"));
          cl.add(ring(0.064, 4e-3, 20), M(15659252, "gloss"), { p: [0, 2e-3, 0] });
        }
        if (role === "timpani" || role === "snare" || role === "bassDrum" || role === "cymbals") {
          const sticks = (look, headR) => {
            for (const hp of [hL, hR]) {
              const tip = [hp[0] * 0.6, hp[1] - 0.02, hp[2] + 0.3];
              held.add(rod(hp, tip, 55e-4, 4e-3, 6), "wood.light");
              held.add(sphere(headR, 10, 8), look, { p: tip });
            }
          };
          if (role === "timpani") {
            for (const s of [-1, 1]) {
              const tx = s * 0.36;
              const tz = 0.62;
              fb.add(lathe([[0, 0.22], [0.2, 0.24], [0.3, 0.38], [0.33, 0.56], [0.33, 0.6], [0, 0.6]], 20, 40), "metal.copper", { p: [tx, 0, tz] });
              fb.add(cyl(0.325, 6e-3, 20), "fabric.light", { p: [tx, 0.598, tz] });
              fb.add(ring(0.334, 8e-3, 20), "metal.chrome", { p: [tx, 0.6, tz] });
              for (let k = 0; k < 3; k++) {
                const a = k / 3 * TAU + 0.5;
                fb.add(rod([tx + Math.cos(a) * 0.22, 0.26, tz + Math.sin(a) * 0.22], [tx + Math.cos(a) * 0.28, 0.01, tz + Math.sin(a) * 0.28], 0.012, 0.012, 6), "metal.dark");
              }
            }
            sticks("fabric.light", 0.02);
          } else if (role === "snare") {
            tripod(fb, 0, 0.5, 0.56, 0.2, "metal.chrome", "rubber.black", 8e-3);
            drum(fb.at({ p: [0, 0.56, 0.5], r: [-0.15, 0, 0] }), 0.18, 0.14, "paint.white", "metal.chrome", "fabric.light", 6);
            sticks("wood.light", 6e-3);
          } else if (role === "bassDrum") {
            drum(fb.at({ p: [0.22, 0.62, 0.62], r: [0, 0, PI / 2] }), 0.42, 0.42, woodM, "metal.brass", "fabric.light", 8);
            frameRail(fb, { pts: [[0.05, 0.01, 0.5], [0.05, 0.75, 0.62], [0.05, 0.01, 0.75]], look: "metal.dark", r: 0.014 });
            frameRail(fb, { pts: [[0.42, 0.01, 0.5], [0.42, 0.75, 0.62], [0.42, 0.01, 0.75]], look: "metal.dark", r: 0.014 });
            held.add(rod(hR, [hR[0] + 0.15, hR[1] + 0.05, hR[2] + 0.2], 8e-3, 8e-3, 6), "wood.light");
            held.add(sphere(0.045, 10, 8), "fabric.light", { p: [hR[0] + 0.15, hR[1] + 0.05, hR[2] + 0.2] });
          } else {
            for (const hp of [hL, hR]) {
              const s = hp[0] > 0 ? 1 : -1;
              held.add(cymbalGeo(0.22, 28).rotateZ(s * PI / 2), brassM, { p: [hp[0] - s * 0.045, hp[1], hp[2]] });
              held.add(torus(0.022, 6e-3, 6, 12).rotateY(PI / 2), "leather", { p: [hp[0] - s * 0.012, hp[1], hp[2]] });
            }
          }
        }
      });
      places.forEach(([x, z]) => musicStand(b.at({ p: [x * 0.92, 0, z + (sec === "percussion" ? 1.25 : 1.02)], r: [0, PI + x * 0.2, 0] }), 0.85, c.m("stand"), false, true, -0.75, c.m("desk")));
      b.mark("section0", [0, 0, 0.2]);
    }
  },
  // ============================================================ conductor podium + music stand
  conductorPodium: {
    desc: "Conductor podium (0.9 x 0.22 x 0.9 m carpeted box with a U-shaped brass guard rail behind and along the rear 2/3 of both sides, 0.8 m above the platform, open at the front so the conductor can step on beside the desk) with a wide wooden conductor's desk on the front edge facing the conductor; or a standalone orchestral music stand (1.2 m, adjustable, sheet music). The conductor faces -Z (the orchestra). Anchors top (podium surface / desk), standOn, desk (score centre)",
    category: "music",
    tags: ["podium", "conductor", "music stand", "orchestra", "stage", "score", "sheet music", "concert"],
    variants: ["podium", "stand"],
    slots: { box: "wood.dark", carpet: "fabric.velvet", rail: "metal.brass", stand: "metal.dark" },
    anchors: ["top", "desk"],
    gallery: { stand: { variant: "stand" } },
    build(c) {
      const b = c.b;
      if (c.variant === "stand") {
        const d = musicStand(b, 1, c.m("stand"));
        b.mark("desk", d);
        b.mark("top", [0, 1 + 0.33 * 0.86, 0.03]);
        return;
      }
      const W = 0.9;
      const H = 0.22;
      const box2 = c.m("box");
      bx(b, W, H - 0.02, W, box2, [0, (H - 0.02) / 2, 0], 0.014);
      bx(b, W - 0.03, 0.02, W - 0.03, c.m("carpet"), [0, H - 0.012, 0], 8e-3);
      bx(b, W + 0.01, 0.03, W + 0.01, box2, [0, 0.015, 0], 0.01);
      for (const s of [-1, 1]) bx(b, W * 0.7, 0.012, 8e-3, c.m("rail"), [0, H * 0.45, s * (W / 2 + 2e-3)], 3e-3);
      const rail = c.m("rail");
      const ry = H + 0.8;
      const e = W / 2 - 0.04;
      const zf = -0.1;
      const rr = 0.09;
      const arcPts = (cx, cy, cz, a0, a1, plane) => {
        const out = [];
        for (let i = 1; i < 6; i++) {
          const a = a0 + (a1 - a0) * i / 6;
          out.push(plane === "yz" ? [cx, cy + Math.cos(a) * rr, cz + Math.sin(a) * rr] : [cx + Math.cos(a) * rr, cy, cz + Math.sin(a) * rr]);
        }
        return out;
      };
      const path = [
        [-e, H, zf],
        [-e, ry - rr, zf],
        ...arcPts(-e, ry - rr, zf + rr, -PI / 2, 0, "yz"),
        // rounded bend from the front upright into the side run
        [-e, ry, zf + rr],
        [-e, ry, e - rr],
        ...arcPts(-e + rr, ry, e - rr, PI, PI / 2, "xz"),
        [-e + rr, ry, e],
        [e - rr, ry, e],
        ...arcPts(e - rr, ry, e - rr, PI / 2, 0, "xz"),
        [e, ry, e - rr],
        [e, ry, zf + rr],
        ...arcPts(e, ry - rr, zf + rr, 0, -PI / 2, "yz"),
        [e, ry - rr, zf],
        [e, H, zf]
      ];
      b.add(sweep(path, 0.014, { seg: 120, radial: 10, curve: "linear" }), rail);
      b.add(sweep([[-e, H + 0.4, zf], [-e, H + 0.4, e], [e, H + 0.4, e], [e, H + 0.4, zf]], 9e-3, { seg: 40, radial: 8, curve: "linear" }), rail);
      const zm = (zf + e) / 2;
      const posts = [[-e, zf], [e, zf], [-e, zm], [e, zm], [-e, e], [e, e], [0, e]];
      for (const [x, z] of posts.slice(2)) b.add(rod([x, H, z], [x, ry, z], 0.012, 0.012, 10), rail);
      for (const [x, z] of posts) b.add(cyl(0.03, 0.012, 14), rail, { p: [x, H - 4e-3, z] });
      const box22 = c.m("box");
      const dz = -W / 2 + 0.17;
      bx(b, 0.3, 0.045, 0.2, box22, [0, H + 0.0225, dz], 8e-3);
      bx(b, 0.2, 0.035, 0.14, box22, [0, H + 0.045 + 0.0175, dz], 8e-3);
      bx(b, 0.305, 8e-3, 0.205, c.m("rail"), [0, H + 0.041, dz], 2e-3);
      bx(b, 0.09, 0.86, 0.07, box22, [0, H + 0.08 + 0.43, dz], 0.012);
      const dk = b.at({ p: [0, H + 0.95, dz + 0.02], r: [-0.42, 0, 0] });
      dk.add(rbox(0.66, 0.42, 0.025, 8e-3), box22);
      dk.add(rbox(0.62, 0.38, 4e-3, 2e-3), "wood.mid", { p: [0, 0, 0.012] });
      dk.add(rbox(0.66, 0.025, 0.05, 8e-3), box22, { p: [0, -0.21, 0.025] });
      dk.add(rbox(0.6, 8e-3, 8e-3, 3e-3), c.m("rail"), { p: [0, -0.205, 0.052] });
      for (const sx of [-1, 1]) {
        dk.add(rbox(0.25, 0.33, 3e-3, 1e-3), "paper.white", { p: [sx * 0.128, 0.02, 0.016] });
        for (let r = 0; r < 7; r++) dk.add(cbox(0.2, 18e-4, 8e-4), "ink", { p: [sx * 0.128, 0.15 - r * 0.042, 0.0182] });
      }
      b.mark("desk", dk.point([0, 0.02, 0.02]));
      b.mark("top", [0, H, 0.05]);
      b.mark("standOn", [0, H, 0.08], [0, PI, 0]);
    }
  }
};
const REST = { upperArmL: [-0.35, 0, 0.12], upperArmR: [-0.35, 0, -0.12], lowerArmL: [-0.9, 0, 0], lowerArmR: [-0.9, 0, 0] };
export {
  lib35
};
