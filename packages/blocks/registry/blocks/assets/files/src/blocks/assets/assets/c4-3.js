/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BufferAttribute, BufferGeometry, Path, ShapeUtils, Vector2, Vector3 } from "@iwsdk/core";
import { basis, gripRot } from "../builder.js";
import { button, labelPlate, setLabel } from "../parts/controls.js";
import { hull } from "../parts/hull.js";
import { lathe, polyShape, rbox, rod, TAU } from "../core.js";
import { blob, cbox, cyl, deform, ellipsoid, extrude, rboxN, sphere, sweep, torus } from "../geo.js";
const PI = Math.PI;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
function show(obj, name, on) {
  const o = obj.getObjectByName(name);
  if (o) o.visible = on;
}
function spinParts(obj, list, axis, a) {
  var _a;
  for (const n of list) {
    const o = obj.getObjectByName(n);
    if (!o) continue;
    const r0 = (_a = o.userData).a0 ?? (_a.a0 = o.rotation[axis]);
    o.rotation[axis] = r0 + a;
  }
}
function hingePart(obj, name, axis, angle) {
  var _a;
  const o = obj.getObjectByName(name);
  if (!o) return;
  const r0 = (_a = o.userData).r0 ?? (_a.r0 = o.rotation[axis]);
  o.rotation[axis] = r0 + angle;
}
function slidePart(obj, name, axis, d) {
  var _a;
  const o = obj.getObjectByName(name);
  if (!o) return;
  const key = `p0${axis}`;
  const p0 = (_a = o.userData)[key] ?? (_a[key] = o.position[axis]);
  o.position[axis] = p0 + d;
}
const names = (base, n) => Array.from({ length: n }, (_, i) => `${base}${i}`);
function prism(pts, poly) {
  const n = pts.length;
  const P = pts.map((p) => new Vector3(...p));
  const T = P.map((_, k) => P[Math.min(n - 1, k + 1)].clone().sub(P[Math.max(0, k - 1)]).normalize());
  const up = new Vector3(0, 1, 0);
  const secAt = (k) => typeof poly === "function" ? poly(k / (n - 1)) : poly;
  const rings = P.map((_, k) => {
    const s = new Vector3().crossVectors(up, T[k]).normalize();
    const u = new Vector3().crossVectors(T[k], s).normalize();
    return secAt(k).map(([x, y]) => P[k].clone().addScaledVector(s, x).addScaledVector(u, y));
  });
  const out = [];
  const tri = (a, b, c) => out.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  const m = rings[0].length;
  for (let k = 0; k < n - 1; k++)
    for (let i = 0; i < m; i++) {
      const i2 = (i + 1) % m;
      tri(rings[k][i], rings[k][i2], rings[k + 1][i2]);
      tri(rings[k][i], rings[k + 1][i2], rings[k + 1][i]);
    }
  const capIdx = (sec) => ShapeUtils.triangulateShape(sec.map(([x, y]) => new Vector2(x, y)), []);
  for (const [a, b, c] of capIdx(secAt(0))) tri(rings[0][a], rings[0][c], rings[0][b]);
  for (const [a, b, c] of capIdx(secAt(n - 1))) tri(rings[n - 1][a], rings[n - 1][b], rings[n - 1][c]);
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(out), 3));
  g.computeVertexNormals();
  return g;
}
const rectSec = (w, y0, y1, x = 0) => [
  [x - w / 2, y0],
  [x + w / 2, y0],
  [x + w / 2, y1],
  [x - w / 2, y1]
];
function trap(wb, wt, h, t, bevel = 4e-3) {
  const sh = polyShape([
    [-wb / 2 + bevel, bevel],
    [wb / 2 - bevel, bevel],
    [wt / 2 - bevel, h - bevel],
    [-wt / 2 + bevel, h - bevel]
  ]);
  return extrude(sh, Math.max(1e-3, t - bevel * 2), { bevel, bevelSegs: 1 });
}
function rrectLoop(hx, hz, r, y, n = 4) {
  const out = [];
  const corners = [
    [hx - r, hz - r, 0],
    [-(hx - r), hz - r, PI / 2],
    [-(hx - r), -(hz - r), PI],
    [hx - r, -(hz - r), PI * 1.5]
  ];
  for (const [cx, cz, a0] of corners)
    for (let i = 0; i <= n; i++) {
      const a = a0 + i / n * (PI / 2);
      out.push([cx + Math.cos(a) * r, y, cz + Math.sin(a) * r]);
    }
  return out;
}
function railWheel(b, o) {
  const p = b.part(o.name, { p: o.at });
  const { r, w } = o;
  const fl = r * 0.13;
  const ft = w * 0.28;
  const prof = o.flange < 0 ? [[0, -w / 2], [r + fl, -w / 2], [r + fl, -w / 2 + ft], [r, -w / 2 + ft * 1.6], [r * 0.97, w / 2], [0, w / 2]] : [[0, -w / 2], [r * 0.97, -w / 2], [r, w / 2 - ft * 1.6], [r + fl, w / 2 - ft], [r + fl, w / 2], [0, w / 2]];
  p.add(lathe(prof, 18, 40).rotateZ(-PI / 2), o.look);
  const out = -o.flange;
  const hub = o.hub ?? "metal.dark";
  p.add(cyl(r * 0.24, w * 0.35, 12).rotateZ(-PI / 2 * out), hub, { p: [out * w * 0.45, 0, 0] });
  const n = o.spokes ?? 3;
  for (let i = 0; i < n; i++) p.add(cbox(w * 0.16, r * 1.5, r * 0.12), hub, { p: [out * w * 0.5, 0, 0], r: [i / n * PI, 0, 0] });
  return p;
}
function roadWheel(b, o) {
  const p = b.part(o.name, { p: o.at });
  const { r, w } = o;
  const hw = w / 2;
  const ri = (o.rimR ?? 0.62) * r;
  const tyre = lathe(
    [[ri, -hw * 0.85], [r * 0.86, -hw], [r * 0.97, -hw * 0.86], [r, -hw * 0.45], [r, hw * 0.45], [r * 0.97, hw * 0.86], [r * 0.86, hw], [ri, hw * 0.85], [ri, -hw * 0.85]],
    28,
    35
  );
  p.add(tyre.rotateZ(-PI / 2), o.tyre);
  p.add(lathe([[0, -hw * 0.7], [ri + 4e-3, -hw * 0.7], [ri + 4e-3, hw * 0.7], [0, hw * 0.7]], 22, 40).rotateZ(-PI / 2), o.rim);
  const s = o.side;
  const hub = o.hub ?? "metal.dark";
  p.add(cyl(r * 0.2, hw * 0.4, 14).rotateZ(-PI / 2 * s), hub, { p: [s * hw * 0.62, 0, 0] });
  const n = o.lugs ?? 5;
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU;
    p.add(cyl(r * 0.035, hw * 0.25, 6).rotateZ(-PI / 2 * s), hub, { p: [s * hw * 0.68, Math.cos(a) * r * 0.3, Math.sin(a) * r * 0.3] });
  }
  if (o.tread) {
    const k = Math.round(TAU * r / 0.16);
    for (let i = 0; i < k; i++) {
      const a = i / k * TAU;
      for (const sx of [-1, 1]) p.add(cbox(w * 0.46, r * 0.08, 0.06, 0.01), o.tyre, { p: [sx * w * 0.24, Math.cos(a) * r, Math.sin(a) * r], r: [-a, sx * 0.45, 0] });
    }
  }
  return p;
}
function arcTube(R, r, radial, tubular, arc) {
  const pts = [];
  for (let i = 0; i <= tubular; i++) {
    const t = i / tubular * arc;
    pts.push([0, R * Math.sin(t), -R * Math.cos(t)]);
  }
  return sweep(pts, r, { seg: tubular * 2, radial: Math.max(6, radial), curve: "centripetal" });
}
function rivets(b, pts, r, look) {
  for (const p of pts) b.add(sphere(r, 5, 3), look, { p });
}
function solids(a, b, gaps) {
  const g = gaps.filter(([x0, x1]) => x1 > a && x0 < b).sort((p, q) => p[0] - q[0]);
  const out = [];
  let x = a;
  for (const [x0, x1] of g) {
    if (x0 > x + 1e-4) out.push([x, x0]);
    x = Math.max(x, x1);
  }
  if (b > x + 1e-4) out.push([x, b]);
  return out;
}
function boxBody(b, o) {
  const { L, W, y0, H } = o;
  const t = o.t ?? 0.05;
  const top = y0 + H;
  const hx = W / 2;
  const zc = o.z ?? 0;
  const lower = o.lower ?? o.body;
  const doors = o.doors ?? [];
  const strips = [];
  let y = y0;
  for (const [a, c] of o.bands) {
    strips.push([y, a]);
    y = c;
  }
  strips.push([y, top - (o.roofR ?? 0.12)]);
  const doorTop = o.doorTop ?? o.bands[0][1];
  const arches = (o.arches ?? []).map((a) => [zc + a.z0, zc + a.z1]);
  const zA = zc - L / 2 + t;
  const zB = zc + L / 2 - t;
  const leafNames = [];
  for (const sx of [1, -1]) {
    const xw = sx * (hx - t / 2);
    const myDoors = doors.filter((d) => d.side === sx).map((d) => [zc + d.z0, zc + d.z1]);
    strips.forEach(([ya, yb], i) => {
      const gaps = [...yb <= doorTop + 1e-4 ? myDoors : [], ...i === 0 ? arches : []];
      for (const [z0, z1] of solids(zA - t, zB + t, gaps)) b.add(rbox(t, yb - ya + 0.01, z1 - z0, 0.012), i === 0 ? lower : o.body, { p: [xw, (ya + yb) / 2, (z0 + z1) / 2] });
    });
    o.bands.forEach(([ya, yb], j) => {
      const raw = (o.panes[j] ?? []).map(([a, c]) => [zc + a, zc + c]);
      const panes = j === 0 && doorTop > ya ? raw.flatMap(([a, c]) => solids(a, c, myDoors)).filter(([a, c]) => c - a > 0.12) : raw;
      const gaps = [...panes, ...j === 0 ? myDoors : []];
      for (const [z0, z1] of solids(zA - t, zB + t, gaps)) b.add(rbox(t, yb - ya + 0.02, z1 - z0, 0.01), o.body, { p: [xw, (ya + yb) / 2, (z0 + z1) / 2] });
      for (const [z0, z1] of panes) b.add(rbox(t * 0.4, yb - ya + 0.02, z1 - z0 + 0.02, 4e-3), o.glass, { p: [xw, (ya + yb) / 2, (z0 + z1) / 2] });
    });
  }
  for (const a of o.arches ?? []) {
    const ya = strips[0][1];
    const R = (a.z1 - a.z0) / 2;
    const cy = a.top - R;
    const cz = zc + (a.z0 + a.z1) / 2;
    for (const sx of [1, -1]) {
      if (ya - a.top > 0.01) b.add(rbox(t, ya - a.top + 0.01, a.z1 - a.z0 + 0.02, 0.01), lower, { p: [sx * (hx - t / 2), (a.top + ya) / 2, zc + (a.z0 + a.z1) / 2] });
      for (const side of [1, -1]) {
        const pts = [[side * R, Math.max(y0, cy)], [side * R, a.top + 5e-3]];
        for (let i = 0; i <= 6; i++) {
          const th = i / 6 * (PI / 2);
          pts.push([side * R * Math.sin(th), cy + R * Math.cos(th)]);
        }
        const sh = polyShape(side > 0 ? pts.reverse() : pts);
        b.add(extrude(sh, t, { bevel: 0 }).rotateY(PI / 2), lower, { p: [sx * (hx - t / 2), 0, cz] });
      }
      const trimPts = [];
      for (let i = 0; i <= 14; i++) {
        const th = -PI / 2 + i / 14 * PI;
        trimPts.push([sx * (hx + 5e-3), cy + R * Math.cos(th), cz + R * Math.sin(th)]);
      }
      b.add(sweep(trimPts, () => [0.022, 0.045], { seg: 28, radial: 6, up: [1, 0, 0] }), "rubber.black");
      b.add(rbox(0.04, a.top - y0 + 0.05, a.z1 - a.z0, 0.01), "rubber.black", { p: [sx * (hx - 0.45), (a.top + y0) / 2, zc + (a.z0 + a.z1) / 2] });
    }
    b.add(rbox(W - 0.1, 0.04, a.z1 - a.z0, 0.01), "rubber.black", { p: [0, a.top, zc + (a.z0 + a.z1) / 2] });
  }
  for (const d of doors) {
    if (d.style === "hinge") {
      const x2 = d.side * (hx + 0.012);
      const len = d.z1 - d.z0;
      const h2 = doorTop - y0 - 0.06;
      const leaf = b.part(d.name, { p: [x2, y0 + 0.05, zc + d.z1] });
      leafNames.push(d.name);
      const by = o.bands[0][0] - y0 - 0.05;
      leaf.add(rbox(0.045, by, len - 0.02, 0.012), lower, { p: [0, by / 2, -len / 2] });
      leaf.add(rbox(0.045, h2 - by, 0.06, 0.012), o.body, { p: [0, by + (h2 - by) / 2, -len + 0.04] });
      leaf.add(rbox(0.045, 0.05, len - 0.02, 0.012), o.body, { p: [0, h2 - 0.025, -len / 2] });
      leaf.add(rbox(0.02, h2 - by, len - 0.1, 6e-3), o.glass, { p: [0, by + (h2 - by) / 2, -len / 2] });
      leaf.add(rbox(0.05, 0.03, 0.16, 0.01), "metal.chrome", { p: [d.side * 0.01, by - 0.12, -len + 0.18] });
      leaf.mark(`${d.name}Slide`, [0, 0, -1]);
      continue;
    }
    const x = d.side * (hx + 0.012);
    const w = (d.z1 - d.z0) / 2;
    const h = doorTop - y0 - 0.06;
    for (const k of [0, 1]) {
      const sgn = k === 0 ? -1 : 1;
      const edge = zc + (k === 0 ? d.z0 : d.z1);
      const name = `${d.name}${k === 0 ? "A" : "B"}`;
      leafNames.push(name);
      const pivot = d.style === "fold" ? [x, y0 + 0.05, edge] : [x, y0 + 0.05, zc + (d.z0 + d.z1) / 2 + sgn * w / 2];
      const leaf = b.part(name, { p: pivot });
      const cz = d.style === "fold" ? -sgn * (w / 2) : 0;
      leaf.add(rbox(0.04, h, w - 0.02, 0.012), o.body, { p: [0, h / 2, cz] });
      leaf.add(rbox(0.05, h * 0.5, w - 0.14, 6e-3), o.glass, { p: [0, h * 0.68, cz] });
      leaf.add(rbox(0.05, 0.03, 0.18, 0.01), "rubber.black", { p: [0, h * 0.42, cz - sgn * (w / 2 - 0.12)] });
      leaf.mark(`${name}Slide`, [0, 0, sgn * (w - 0.04)]);
    }
  }
  const m = o.endMargin ?? 0.12;
  const endWall = (sz, win) => {
    const z = zc + sz * (L / 2 - t / 2);
    const wy = win || [0, 0];
    const parts = win ? [[y0, wy[0]], [wy[1], top - (o.roofR ?? 0.12)]] : [[y0, top - (o.roofR ?? 0.12)]];
    parts.forEach(([ya, yb], i) => b.add(rbox(W, yb - ya + 0.01, t, 0.012), i === 0 && win ? lower : o.body, { p: [0, (ya + yb) / 2, z] }));
    if (win) {
      for (const sx of [1, -1]) b.add(rbox(m + 0.02, wy[1] - wy[0] + 0.02, t, 0.01), o.body, { p: [sx * (hx - m / 2), (wy[0] + wy[1]) / 2, z] });
      b.add(rbox(W - m * 2 + 0.02, wy[1] - wy[0] + 0.02, t * 0.4, 4e-3), o.glass, { p: [0, (wy[0] + wy[1]) / 2, z] });
    }
  };
  endWall(1, o.front === void 0 ? o.bands[0] : o.front);
  endWall(-1, o.rear === void 0 ? o.bands[0] : o.rear);
  b.add(rbox(W - 0.02, 0.1, L - 0.02, 0.02), o.floor ?? "plastic.dark", { p: [0, y0 + 0.05, zc] });
  const rr = o.roofR ?? 0.12;
  b.add(rbox(W, rr * 2 + 0.02, L, rr), o.roof ?? o.body, { p: [0, top - rr, zc] });
  return leafNames;
}
function poseLeaves(obj, leaves, v, fold) {
  for (const n of leaves) {
    const mk = obj.getObjectByName(`${n}Slide`);
    if (!mk) continue;
    const d = mk.position.z;
    const leaf = obj.getObjectByName(n);
    const side = Math.sign(leaf?.position.x ?? 1);
    if (d === -1) hingePart(obj, n, "y", -side * 1.1 * v);
    else if (fold) hingePart(obj, n, "y", side * Math.sign(d) * 1.4 * v);
    else slidePart(obj, n, "z", d * v);
  }
}
function bogie(b, o) {
  const f = b.at({ p: o.at });
  const x = o.gauge / 2 + 0.035;
  f.add(rbox(o.gauge + 0.32, 0.16, o.base * 0.55, 0.03), o.frame, { p: [0, o.r + 0.12, 0] });
  for (const sx of [1, -1]) {
    const fx = sx * (x + 0.11);
    f.add(cbox(0.1, 0.12, o.base + o.r * 1.5, 0.02), o.frame, { p: [fx, o.r + 0.2, 0] });
    f.add(cbox(0.1, 0.1, o.base * 0.5, 0.02), o.frame, { p: [fx, o.r + 0.1, 0] });
    for (const sz of [1, -1]) {
      const az = sz * o.base / 2;
      f.add(cbox(0.14, 0.2, 0.26, 0.02), o.frame, { p: [fx, o.r, az] });
      f.add(cyl(0.07, 0.05, 12).rotateZ(-PI / 2 * sx), "metal.steel", { p: [fx + sx * 0.065, o.r, az] });
      f.add(cyl(0.05, 0.1, 8), "metal.iron", { p: [fx, o.r + 0.12, az - sz * 0] });
      f.add(cbox(0.08, 0.16, 0.06, 0.01), "metal.dark", { p: [sx * x, o.r, az - sz * (o.r + 0.04)] });
    }
  }
  let i = 0;
  for (const sz of [1, -1]) {
    f.add(rod([-x, o.r, sz * o.base / 2], [x, o.r, sz * o.base / 2], 0.05, 0.05, 10), "metal.dark");
    for (const sx of [1, -1]) railWheel(f, { name: `${o.name}${i++}`, at: [sx * x, o.r, sz * o.base / 2], r: o.r, w: 0.12, look: o.wheel, flange: sx > 0 ? -1 : 1 });
  }
}
const GAUGES = {
  mine: { gauge: 0.6, head: 0.04, railH: 0.06, top: 0.16, tieL: 1, tieW: 0.14, tieH: 0.08, tieGap: 0.34, bedW: 1.3 },
  standard: { gauge: 1.435, head: 0.07, railH: 0.15, top: 0.55, tieL: 2.6, tieW: 0.26, tieH: 0.18, tieGap: 0.5, bedW: 3.6 },
  city: { gauge: 1.435, head: 0.07, railH: 0.012, top: 0.21, tieL: 0, tieW: 0, tieH: 0, tieGap: 1, bedW: 3.2 }
};
function straightPath(z0, z1, rise = 0, n = 2, x = 0) {
  const out = [];
  const L = z1 - z0;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const y = rise * (0.5 - 0.5 * Math.cos(PI * t));
    const dy = rise * 0.5 * PI * Math.sin(PI * t) / L;
    out.push({ p: [x, y, lerp(z0, z1, t)], yaw: 0, pitch: Math.atan(dy) });
  }
  return out;
}
function arcPath(start, R, ang, turn, n) {
  const out = [];
  const cx = start[0] + turn * R;
  for (let i = 0; i <= n; i++) {
    const a = i / n * ang;
    out.push({ p: [cx - turn * R * Math.cos(a), start[1], start[2] + R * Math.sin(a)], yaw: turn * a, pitch: 0 });
  }
  return out;
}
const offset = (q, x, y = 0) => [q.p[0] + Math.cos(q.yaw) * x, q.p[1] + y, q.p[2] - Math.sin(q.yaw) * x];
function along(path, d, from = 0.5) {
  const lens = [0];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1].p;
    const b = path[i].p;
    lens.push(lens[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
  }
  const L = lens[lens.length - 1];
  const n = Math.max(1, Math.round(L / d));
  const step = L / n;
  const out = [];
  for (let k = 0; k < n; k++) {
    const s = (k + from) * step;
    let i = 1;
    while (i < path.length - 1 && lens[i] < s) i++;
    const t = clamp((s - lens[i - 1]) / Math.max(1e-9, lens[i] - lens[i - 1]), 0, 1);
    const a = path[i - 1];
    const b = path[i];
    out.push({ p: [lerp(a.p[0], b.p[0], t), lerp(a.p[1], b.p[1], t), lerp(a.p[2], b.p[2], t)], yaw: lerp(a.yaw, b.yaw, t), pitch: lerp(a.pitch, b.pitch, t) });
  }
  return out;
}
function railSec(head, H) {
  const f = head * 1.7;
  const fh = H * 0.12;
  const w = head * 0.32;
  const hh = H * 0.3;
  return [[-f / 2, 0], [f / 2, 0], [f / 2, fh], [w / 2, fh * 1.8], [w / 2, H - hh], [head / 2, H - hh], [head / 2, H], [-head / 2, H], [-head / 2, H - hh], [-w / 2, H - hh], [-w / 2, fh * 1.8], [-f / 2, fh]];
}
function tiePlate(b, kind, q, x) {
  const g = GAUGES[kind];
  const tieTop = g.top - g.railH - 0.012;
  const r = [-q.pitch, q.yaw, 0];
  b.add(cbox(g.head * 3, 0.013, g.tieW * 0.78, 3e-3), "metal.iron", { p: offset(q, x, tieTop + 55e-4), r });
  const f = g.head * 1.7;
  for (const sx of [-1, 1]) for (const sz of kind === "mine" ? [0] : [-1, 1]) {
    const p = offset(q, x + sx * (f / 2 + g.head * 0.28), tieTop + 0.014);
    const dz = sz * g.tieW * 0.22;
    b.add(cbox(g.head * 0.42, g.railH * 0.2, g.head * 0.42, 3e-3), "metal.dark", { p: [p[0] + Math.sin(q.yaw) * dz, p[1], p[2] + Math.cos(q.yaw) * dz], r });
  }
}
function ballastStones(b, kind, path, seed, side = 0) {
  const g = GAUGES[kind];
  const tieTop = g.top - g.railH - 0.012;
  const top = tieTop - g.tieH * 0.55;
  const wTop = kind === "mine" ? g.bedW * 0.82 : g.tieL + 0.5;
  let h = seed * 9301 + 49297;
  const rnd = () => (h = (h * 9301 + 49297) % 233280) / 233280;
  const s = kind === "mine" ? 0.035 : 0.07;
  for (const q of along(path, kind === "mine" ? 0.17 : 0.3)) {
    for (let k = 0; k < (kind === "mine" ? 3 : 5); k++) {
      const u0 = rnd() * 2 - 1;
      const u = side ? side * (0.75 + Math.abs(u0) * 0.25) : u0;
      const x = u * (g.bedW / 2 - s);
      const ax = Math.abs(x);
      const y = ax < wTop / 2 ? top : lerp(top, Math.min(0.03, top * 0.3), (ax - wTop / 2) / (g.bedW / 2 - wTop / 2));
      const dz = (rnd() - 0.5) * (kind === "mine" ? 0.17 : 0.3);
      const p = offset(q, x, y - s * 0.25);
      const rr = s * lerp(0.7, 1.2, rnd());
      b.add(sphere(rr, 5, 3).scale(1, 0.6, lerp(0.8, 1.2, rnd())), rnd() < 0.5 ? "stone.light" : "stone.dark", { p: [p[0] + Math.sin(q.yaw) * dz, p[1], p[2] + Math.cos(q.yaw) * dz], r: [0, rnd() * PI, 0] });
    }
  }
}
function layTrack(b, kind, path, o = {}) {
  const g = GAUGES[kind];
  const rx = g.gauge / 2 + g.head / 2;
  const pts = path.map((q) => q.p);
  const y0At = (t) => o.fill ? -path[Math.round(t * (path.length - 1))].p[1] : 0;
  if (kind === "city") {
    if (o.bed !== false) {
      b.add(prism(pts, (t) => rectSec(g.bedW, y0At(t), 0.2)), "stone.dark");
      const zw = g.gauge + 0.9;
      b.add(prism(pts, rectSec(zw, 0.19, 0.205)), "stone.light");
      for (const sx of [-1, 1]) {
        b.add(prism(pts, rectSec(0.16, 0.19, 0.209, sx * (zw / 2 + 0.08))), "stone.marble");
        b.add(prism(pts, rectSec(0.05, 0.19, 0.203, sx * (g.bedW / 2 - 0.025))), "stone.light");
      }
      const cols = [];
      for (let x = -zw / 2 + 0.2; x < zw / 2 - 0.05; x += 0.2) if (Math.abs(Math.abs(x) - rx) > 0.09) cols.push(x);
      for (const x of cols) b.add(prism(path.map((q) => offset(q, x, 0)), rectSec(0.016, 0.2, 0.2075)), "stone.dark");
      const edges = [-zw / 2, ...cols, zw / 2];
      along(path, 0.24).forEach((q, k) => {
        for (let i = 0; i < edges.length - 1; i++) {
          const a = edges[i];
          const c = edges[i + 1];
          if (Math.abs((a + c) / 2) > rx - 0.06 && Math.abs((a + c) / 2) < rx + 0.06) continue;
          const dz = (i + k) % 2 ? 0.12 : 0;
          const p = offset(q, (a + c) / 2, 0.2038);
          b.add(cbox(c - a - 0.01, 75e-4, 0.016), "stone.dark", { p: [p[0] + Math.sin(q.yaw) * dz, p[1], p[2] + Math.cos(q.yaw) * dz], r: [-q.pitch, q.yaw, 0] });
        }
      });
    }
    if (o.rails !== false)
      for (const sx of [-1, 1]) {
        b.add(prism(path.map((q) => offset(q, sx * rx)), rectSec(g.head, 0.19, g.top)), "metal.steel");
        b.add(prism(path.map((q) => offset(q, sx * (rx - g.head * 0.5 - 0.02))), rectSec(0.04, 0.19, 0.2065)), "metal.dark");
      }
    return;
  }
  const tieTop = g.top - g.railH - 0.012;
  const tieY = tieTop - g.tieH / 2;
  if (o.bed !== false) {
    const top = tieTop - g.tieH * 0.55;
    const wTop = kind === "mine" ? g.bedW * 0.82 : g.tieL + 0.5;
    const wBot = g.bedW;
    const shoulder = Math.min(0.03, top * 0.3);
    b.add(
      prism(pts, (t) => {
        const y0 = y0At(t);
        return [[-wBot / 2, y0], [wBot / 2, y0], [wBot / 2, shoulder], [wTop / 2, top], [-wTop / 2, top], [-wBot / 2, shoulder]];
      }),
      "stone.dark"
    );
  }
  if (o.bed !== false && o.stones !== false) ballastStones(b, kind, path, o.seed ?? 1);
  if (o.ties !== false) {
    const tieLook = o.tie ?? (kind === "mine" ? "wood.dark" : "stone.light");
    for (const q of along(path, g.tieGap)) {
      if (o.skipTie?.(q)) continue;
      b.add(cbox(g.tieL, g.tieH, g.tieW, 0.01), tieLook, { p: offset(q, 0, tieY), r: [-q.pitch, q.yaw, 0] });
      for (const sx of [-1, 1]) tiePlate(b, kind, q, sx * rx);
    }
  }
  if (o.rails !== false) for (const sx of [-1, 1]) b.add(prism(path.map((q) => offset(q, sx * rx, g.top - g.railH)), railSec(g.head, g.railH)), "metal.steel");
}
function rrectShapeXZ(w, d, r) {
  const pts = [];
  const hx = w / 2 - r;
  const hy = d / 2 - r;
  const cs = [[hx, hy, 0], [-hx, hy, PI / 2], [-hx, -hy, PI], [hx, -hy, PI * 1.5]];
  for (const [cx, cy, a0] of cs) for (let i = 0; i <= 5; i++) pts.push([cx + Math.cos(a0 + i / 5 * (PI / 2)) * r, cy + Math.sin(a0 + i / 5 * (PI / 2)) * r]);
  return polyShape(pts);
}
function coasterTrack(b, piece, turn, railL, support) {
  const H = 1;
  const fr = [];
  const up = new Vector3(0, 1, 0);
  const push = (p, n2) => fr.push({ p: new Vector3(...p), n: (n2 ?? up).clone() });
  if (piece === "curve") {
    const R = 6;
    const N = 36;
    for (let i = 0; i <= N; i++) {
      const a = i / N * (PI / 2);
      push([turn * (R - R * Math.cos(a)) - turn * R / 2, H + 0.15 * Math.sin(PI * (i / N)), R * Math.sin(a) - R / 2]);
    }
  } else if (piece === "lift" || piece === "drop") {
    const L = 8;
    const N = 48;
    const slope = (u) => {
      const ss = (a, b2, x) => {
        const t = clamp((x - a) / (b2 - a), 0, 1);
        return t * t * (3 - 2 * t);
      };
      return piece === "lift" ? ss(0, 0.2, u) * (1 - ss(0.8, 1, u)) : ss(0.18, 0.4, u) * (1 - ss(0.55, 0.85, u));
    };
    const acc2 = [0];
    for (let i = 1; i <= N; i++) acc2.push(acc2[i - 1] + slope((i - 0.5) / N) * 1 / N);
    const tot = acc2[N];
    for (let i = 0; i <= N; i++) {
      const e = acc2[i] / tot;
      push([0, piece === "lift" ? H + 4 * e : H + 4 - 4 * e, lerp(-L / 2, L / 2, i / N)]);
    }
  } else if (piece === "loop") {
    const R = 4.5;
    const d = 1.6;
    const N = 72;
    for (let i = 0; i <= 6; i++) push([-d / 2, H, lerp(-3, 0, i / 6)]);
    for (let i = 1; i <= N; i++) {
      const s = i / N;
      const a = s * TAU;
      const p = [lerp(-d / 2, d / 2, 0.5 - 0.5 * Math.cos(PI * s)), H + R - R * Math.cos(a), R * Math.sin(a)];
      push(p, new Vector3(0, Math.cos(a), -Math.sin(a)));
    }
    for (let i = 1; i <= 6; i++) push([d / 2, H, lerp(0, 3, i / 6)]);
  } else {
    for (let i = 0; i <= 8; i++) push([0, H, lerp(-2, 2, i / 8)]);
  }
  const n = fr.length;
  const T = fr.map((_, k) => fr[Math.min(n - 1, k + 1)].p.clone().sub(fr[Math.max(0, k - 1)].p).normalize());
  const S = [];
  fr.forEach((f, k) => {
    if (piece === "curve") f.n.applyAxisAngle(T[k], -turn * 0.35 * Math.sin(PI * k / (n - 1)));
    f.n.sub(T[k].clone().multiplyScalar(f.n.dot(T[k]))).normalize();
    S.push(new Vector3().crossVectors(f.n, T[k]).normalize());
  });
  const at = (k, x, y) => {
    const p = fr[k].p.clone().addScaledVector(S[k], x).addScaledVector(fr[k].n, y);
    return [p.x, p.y, p.z];
  };
  const idx = fr.map((_, k) => k);
  for (const sx of [1, -1]) b.add(sweep(idx.map((k) => at(k, sx * 0.5, 0)), 0.06, { seg: n * 2, radial: 10, curve: "centripetal" }), railL);
  const SY = -0.3;
  b.add(sweep(idx.map((k) => at(k, 0, SY)), 0.16, { seg: n * 2, radial: 12 }), railL);
  let acc = 0;
  for (let k = 0; k < n; k++) {
    if (k > 0) acc += fr[k].p.distanceTo(fr[k - 1].p);
    if (k > 0 && acc < 0.68 && k < n - 1) continue;
    acc = 0;
    b.add(rod(at(k, 0.56, -0.07), at(k, -0.56, -0.07), 0.035, 0.035, 6), railL);
    for (const sx of [1, -1]) {
      b.add(rod(at(k, sx * 0.5, -0.02), at(k, sx * 0.5, -0.1), 0.045, 0.045, 6), railL);
      b.add(rod(at(k, sx * 0.34, -0.08), at(k, sx * 0.1, SY + 0.08), 0.03, 0.03, 6), railL);
    }
    b.add(rod(at(k, 0, -0.07), at(k, 0, SY), 0.03, 0.03, 6), railL);
  }
  if (piece === "lift") {
    b.add(sweep(idx.slice(1, -1).map((k) => at(k, 0, -0.04)), () => [0.09, 0.03], { seg: n * 2, radial: 8, up: [0, 1, 0] }), "metal.dark");
    for (let k = 1; k < n - 1; k++) {
      const a = at(k, 0, 0);
      const e = at(k + 1, 0, 0);
      const pitch = -Math.atan2(e[1] - a[1], e[2] - a[2]);
      for (const f of k < n - 2 ? [0, 0.5] : [0]) {
        const p = [lerp(a[0], e[0], f), lerp(a[1], e[1], f), lerp(a[2], e[2], f)];
        b.add(cbox(0.07, 0.04, 0.09, 8e-3), "metal.iron", { p, r: [pitch, 0, 0] });
        const q = at(k, 0.13, 0);
        const tp = [q[0], lerp(a[1], e[1], f) + 0, lerp(a[2], e[2], f)];
        b.add(cbox(0.04, 0.07, 0.03, 4e-3), "metal.steel", { p: [tp[0], tp[1] + 0.02, tp[2]], r: [pitch - 0.6, 0, 0] });
      }
      if (k % 2 === 0) b.add(rod(at(k, 0.13, -0.05), at(k, 0.13, -0.1), 0.012, 0.012, 4), "metal.dark");
    }
    b.add(sweep(idx.slice(1, -1).map((k) => at(k, 0.13, -0.03)), () => [0.02, 0.025], { seg: n * 2, radial: 6, up: [0, 1, 0] }), "metal.steel");
    const cw = 0.95;
    b.add(prism(idx.map((k) => at(k, cw, -0.12)), rectSec(0.5, -0.02, 0)), "metal.brushed");
    for (let k = 1; k < n; k++) b.add(cbox(0.5, 0.012, 0.03, 3e-3), "metal.dark", { p: at(k, cw, -0.114), r: [Math.atan2(T[k].y, Math.hypot(T[k].x, T[k].z)) * -1, 0, 0] });
    for (let k = 0; k < n; k += 4) {
      b.add(rod(at(k, 0.5, -0.08), at(k, cw + 0.25, -0.12), 0.025, 0.025, 6), "metal.dark");
      b.add(rod(at(k, 0, SY), at(k, cw - 0.2, -0.13), 0.025, 0.025, 6), "metal.dark");
      b.add(rod(at(k, cw + 0.23, -0.12), [at(k, cw + 0.23, -0.12)[0], at(k, cw + 0.23, -0.12)[1] + 0.95, at(k, cw + 0.23, -0.12)[2]], 0.018, 0.018, 6), "metal.dark");
    }
    b.add(sweep(idx.map((k) => {
      const p = at(k, cw + 0.23, -0.12);
      return [p[0], p[1] + 0.95, p[2]];
    }), 0.02, { seg: n * 2, radial: 6 }), "paint.accent");
    b.add(sweep(idx.map((k) => {
      const p = at(k, cw + 0.23, -0.12);
      return [p[0], p[1] + 0.5, p[2]];
    }), 0.015, { seg: n * 2, radial: 6 }), "paint.accent");
  }
  const cols = [];
  if (piece === "loop") cols.push(3, 6 + 18, 6 + 54, n - 4);
  else if (piece === "straight") cols.push(1, 4, 7);
  else if (piece === "curve") cols.push(3, 12, 24, 33);
  else for (let k = 3; k < n - 1; k += 8) cols.push(k);
  for (const k of cols) {
    const sp = at(k, 0, SY);
    if (sp[1] < 0.5) continue;
    const loopSide = piece === "loop" && sp[1] > H + 1;
    if (loopSide) {
      const top = [sp[0], sp[1] - 0.12, sp[2]];
      const sz = Math.sign(sp[2]);
      b.add(rod([sp[0], 0.2, sp[2]], top, 0.22, 0.2, 12), support);
      b.add(rod([sp[0], 0.2, sp[2] + sz * 2.4], [sp[0], sp[1] * 0.55, sp[2]], 0.13, 0.12, 10), support);
      b.add(cbox(0.5, 0.25, 0.7, 0.04), support, { p: [sp[0], sp[1] - 0.1, sp[2]] });
      b.add(rbox(0.8, 0.2, 0.8, 0.04), "stone.light", { p: [sp[0], 0.1, sp[2]] });
      b.add(rbox(0.5, 0.2, 0.5, 0.04), "stone.light", { p: [sp[0], 0.1, sp[2] + sz * 2.4] });
      continue;
    }
    b.add(rod([sp[0], 0.2, sp[2]], [sp[0], sp[1] - 0.1, sp[2]], 0.17, 0.15, 12), support);
    b.add(cbox(0.42, 0.18, 0.36, 0.03), support, { p: [sp[0], sp[1] - 0.12, sp[2]] });
    b.add(cyl(0.26, 0.06, 12), support, { p: [sp[0], 0.2, sp[2]] });
    b.add(rbox(0.7, 0.2, 0.7, 0.04), "stone.light", { p: [sp[0], 0.1, sp[2]] });
  }
  const mk = (name, k, dir) => {
    const t = T[k].clone().multiplyScalar(dir);
    b.mark(name, [fr[k].p.x, fr[k].p.y, fr[k].p.z], basis(S[k].toArray(), fr[k].n.toArray(), t.toArray()));
  };
  mk("start", 0, 1);
  mk("end", n - 1, 1);
  mk("rail", 0, 1);
  for (let i = 0; i < 4; i++) b.mark(`seat${i}`, at(0, (i % 2 ? -1 : 1) * 0.28, 0.9));
  b.mark("front", at(0, 0, 1.6));
}
function wheelBody(w, r, width, tyre, rim, style, pitch = 0) {
  const f = pitch ? w.at({ r: [pitch, 0, 0] }) : w;
  const hw = width / 2;
  const ri = r * 0.72;
  f.add(lathe([[ri, -hw * 0.7], [r * 0.85, -hw], [r * 0.97, -hw * 0.8], [r, 0], [r * 0.97, hw * 0.8], [r * 0.85, hw], [ri, hw * 0.7], [ri, -hw * 0.7]], 28, 35).rotateZ(-PI / 2), tyre);
  f.add(torus(ri, Math.max(6e-3, width * 0.08), 5, 28).rotateY(PI / 2), rim);
  f.add(cyl(r * 0.12, width * 0.9, 12).translate(0, -width * 0.45, 0).rotateZ(PI / 2), "metal.dark");
  if (style === "spoke") {
    for (let i = 0; i < 18; i++) {
      const a = i / 18 * TAU;
      const sx = i % 2 ? 1 : -1;
      f.add(rod([sx * width * 0.35, Math.cos(a) * r * 0.1, Math.sin(a) * r * 0.1], [0, Math.cos(a + 0.2) * ri, Math.sin(a + 0.2) * ri], 3e-3, 3e-3, 4), rim);
    }
  } else {
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * TAU;
      f.add(cbox(width * 0.3, ri * 0.95, r * 0.09, 4e-3), rim, { p: [0, Math.cos(a) * ri * 0.5, Math.sin(a) * ri * 0.5], r: [-a, 0, 0] });
    }
    if (r > 0.2) f.add(cyl(r * 0.55, 8e-3, 20).translate(0, -4e-3, 0).rotateZ(PI / 2), "metal.brushed", { p: [width * 0.42, 0, 0] });
  }
}
const RAIL_LEAVES = [...["L", "R"].flatMap((s) => [0, 1, 2].flatMap((i) => [`door${s}${i}A`, `door${s}${i}B`]))];
const lib43 = {
  mineCart: {
    desc: "Mine cart, 1.4 x 0.9 x 1.1 m: flared riveted iron tub with strap bands and a rolled rim on a timber chassis, four flanged wheels (wheel0..3, spin rotation.x) for the 0.6 m mine railTrack, side brake lever with a shoe on the rear wheel, coupling hooks at both ends. Variants: ore (heap of ore, gold nuggets and gems; fill 0..1) and ride (painted passenger cart with a bench and a lap bar)",
    category: "vehicles",
    tags: ["mine cart", "minecart", "tub", "ore", "mining", "rail", "rollercoaster", "mine ride", "gems"],
    variants: ["ore", "ride"],
    slots: { tub: "metal.iron", band: "metal.brushed", chassis: "wood.dark", wheel: "metal.dark", ore: "stone.dark" },
    anchors: ["seat", "brake", "coupleF", "coupleR", "inside", "wheel0", "wheel1", "wheel2", "wheel3"],
    budget: "medium",
    states: {
      fill: {
        desc: "ore load 0..1 (ore variant)",
        default: 1,
        range: [0, 1],
        apply: (obj, v) => {
          const f = clamp(Number(v), 0, 1);
          const o = obj.getObjectByName("ore");
          if (!o) return;
          o.visible = f > 0.01;
          const bot = o.getObjectByName("oreBot")?.position;
          const top = o.getObjectByName("oreTop")?.position;
          if (!bot || !top) return;
          const k = [bot.x, top.x, bot.z, top.z];
          o.scale.set((k[0] + (k[1] - k[0]) * f) / k[1], Math.max(0.02, f), (k[2] + (k[3] - k[2]) * f) / k[3]);
        }
      },
      wheelSpin: { desc: "wheel roll angle (radians)", default: 0, apply: (obj, v) => spinParts(obj, names("wheel", 4), "x", Number(v)) },
      brake: {
        desc: "brake lever pulled 0..1 (shoe presses the rear wheel)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          hingePart(obj, "brakeLever", "x", -0.55 * Number(v));
          slidePart(obj, "brakeShoe", "z", -0.025 * Number(v));
        }
      },
      lapBar: { desc: "ride variant lap bar raised 0..1", default: 0, range: [0, 1], apply: (obj, v) => hingePart(obj, "lapBar", "x", -1.2 * Number(v)) }
    },
    gallery: {
      empty: { state: { fill: 0, brake: 1 } },
      half: { state: { fill: 0.5 } },
      ride: { variant: "ride" },
      rideOpen: { variant: "ride", state: { lapBar: 1 } }
    },
    build(c) {
      const b = c.b;
      const ride = c.variant === "ride";
      const tub = c.m("tub", ride ? "paint.primary" : void 0);
      const band = c.m("band", ride ? "paint.accent" : void 0);
      const wood = c.m("chassis");
      const iron = c.m("wheel");
      const r = 0.15;
      const W = [[0.33, 0.42], [-0.33, 0.42], [0.33, -0.42], [-0.33, -0.42]];
      W.forEach(([x, z], i) => railWheel(b, { name: `wheel${i}`, at: [x, r, z], r, w: 0.07, look: iron, hub: "metal.iron", flange: x > 0 ? -1 : 1 }));
      for (const z of [0.42, -0.42]) b.add(rod([-0.34, r, z], [0.34, r, z], 0.025, 0.025, 10), "metal.dark");
      for (const x of [0.2, -0.2]) {
        b.add(rbox(0.1, 0.14, 1.2, 0.012), wood, { p: [x, 0.24, 0] });
        for (const z of [0.42, -0.42]) b.add(rbox(0.11, 0.1, 0.14, 0.012), "metal.iron", { p: [x, 0.17, z] });
      }
      for (const z of [0.6, -0.6]) {
        b.add(rbox(0.54, 0.15, 0.12, 0.014), wood, { p: [0, 0.245, z] });
        b.add(rbox(0.5, 0.1, 0.012, 4e-3), "metal.iron", { p: [0, 0.245, z + Math.sign(z) * 0.064] });
        const s = Math.sign(z);
        b.add(rod([0, 0.245, z + s * 0.06], [0, 0.245, z + s * 0.12], 0.018, 0.018, 8), "metal.dark");
        b.add(arcTube(0.035, 0.012, 6, 12, PI * 1.3), "metal.dark", { p: [0, 0.245, z + s * 0.15], r: [s > 0 ? -0.9 : 0.9 + PI, 0, 0] });
      }
      b.mark("coupleF", [0, 0.245, 0.77]);
      b.mark("coupleR", [0, 0.245, -0.77], [0, PI, 0]);
      const y0 = 0.31;
      const y1 = ride ? 0.9 : 1.06;
      const H = y1 - y0;
      const xb = 0.36;
      const zb = 0.56;
      const xt = xb + 0.09 * (H / 0.75);
      const zt = zb + 0.1 * (H / 0.75);
      const t = 0.03;
      b.add(rbox(xb * 2 - 0.02, 0.04, zb * 2 - 0.02, 0.01), tub, { p: [0, y0 + 0.02, 0] });
      const aS = Math.atan2(xt - xb, H);
      const aE = Math.atan2(zt - zb, H);
      const sS = Math.hypot(xt - xb, H);
      const sE = Math.hypot(zt - zb, H);
      for (const sx of [1, -1]) {
        const f = b.at({ p: [sx * ((xb + xt) / 2 - t / 2), y0 + H / 2, 0], r: [0, 0, -sx * aS] });
        f.add(trap(zb * 2, zt * 2, sS, t).translate(0, -sS / 2, 0).rotateY(PI / 2), tub);
        const ox = sx * (t / 2 + 4e-3);
        for (const z of [-0.36, 0, 0.36]) f.add(cbox(0.01, sS - 0.02, 0.06, 3e-3), band, { p: [ox, 0, z] });
        f.add(cbox(0.01, 0.07, zt * 2 - 0.08, 3e-3), band, { p: [ox, sS / 2 - 0.07, 0] });
        f.add(cbox(0.01, 0.06, zb * 2 - 0.02, 3e-3), band, { p: [ox, -sS / 2 + 0.05, 0] });
        const rv = [];
        for (const z of [-0.36, 0, 0.36]) for (const y of [sS / 2 - 0.07, -sS / 2 + 0.05, 0]) rv.push([ox + sx * 6e-3, y, z]);
        for (const z of [-0.54, -0.18, 0.18, 0.54]) rv.push([ox + sx * 6e-3, sS / 2 - 0.07, z]);
        rivets(f, rv, 0.011, "metal.iron");
      }
      for (const sz of [1, -1]) {
        const f = b.at({ p: [0, y0 + H / 2, sz * ((zb + zt) / 2 - t / 2)], r: [sz * aE, 0, 0] });
        f.add(trap(xb * 2, xt * 2, sE, t).translate(0, -sE / 2, 0), tub);
        const oz = sz * (t / 2 + 4e-3);
        for (const x of [-0.2, 0.2]) f.add(cbox(0.06, sE - 0.02, 0.01, 3e-3), band, { p: [x, 0, oz] });
        f.add(cbox(xt * 2 - 0.08, 0.07, 0.01, 3e-3), band, { p: [0, sE / 2 - 0.07, oz] });
        const rv = [];
        for (const x of [-0.2, 0.2]) for (const y of [sE / 2 - 0.07, 0, -sE / 2 + 0.08]) rv.push([x, y, oz + sz * 6e-3]);
        rivets(f, rv, 0.011, "metal.iron");
      }
      for (const sx of [1, -1])
        for (const sz of [1, -1]) b.add(rod([sx * (xb - 5e-3), y0 + 0.01, sz * (zb - 5e-3)], [sx * (xt - 5e-3), y1 - 0.01, sz * (zt - 5e-3)], 0.022, 0.022, 6), band);
      b.add(sweep(rrectLoop(xt - 0.012, zt - 0.012, 0.05, y1 + 4e-3), 0.024, { closed: true, seg: 40, radial: 8 }), band);
      const lp = [0.47, 0.25, -0.3];
      b.add(rbox(0.24, 0.07, 0.08, 0.012), "metal.iron", { p: [0.36, 0.25, -0.3] });
      b.add(rod([0.43, 0.22, -0.3], [0.37, 0.2, -0.42 + 0.2], 0.01, 0.01, 6), "metal.dark");
      const lev = b.part("brakeLever", { p: lp, r: [0.2, 0, 0] });
      lev.add(cyl(0.04, 0.05, 12).rotateZ(-PI / 2), "metal.dark", { p: [0, 0, 0] });
      lev.add(rod([0.025, 0, 0], [0.025, 0.5, 0], 0.022, 0.016, 8), "metal.dark");
      lev.add(cyl(0.026, 0.12, 10), "wood.mid", { p: [0.025, 0.44, 0] });
      lev.add(sphere(0.028, 8, 6), "metal.dark", { p: [0.025, 0.57, 0] });
      lev.mark("brake", [0.025, 0.5, 0], gripRot([0, 1, 0], [0, 0, 1]));
      const shoe = b.part("brakeShoe", { p: [0.33, 0.15, -0.42 + 0.158 + 0.03] });
      shoe.add(rbox(0.06, 0.12, 0.05, 0.01), "wood.mid");
      shoe.add(rod([0, 0.04, 0], [0, 0.1, 0], 0.012, 0.012, 6), "metal.dark");
      b.add(rbox(0.05, 0.05, 0.04, 8e-3), "metal.iron", { p: [0.33, 0.27, -0.42 + 0.19] });
      const floorY = y0 + 0.04;
      b.mark("inside", [0, floorY, 0]);
      if (ride) {
        b.add(rbox(xb * 2 - 0.06, 0.06, 0.4, 0.02), "wood.mid", { p: [0, floorY + 0.3, -0.22] });
        b.add(rbox(xb * 2 - 0.1, 0.27, 0.36, 0.02), band, { p: [0, floorY + 0.135, -0.24] });
        b.add(rbox(xb * 2 - 0.02, 0.06, 0.4, 0.03), "leather", { p: [0, floorY + 0.36, -0.22] });
        b.add(rbox(xt * 2 - 0.16, 0.36, 0.08, 0.05), "leather", { p: [0, floorY + 0.56, -zb - 0], r: [-aE, 0, 0] });
        for (const sx of [-1, 1]) b.add(rbox(0.26, 0.26, 0.04, 0.03), "leather", { p: [sx * 0.17, floorY + 0.56, -zb + 0.05], r: [-aE, 0, 0] });
        b.mark("seat", [0, floorY + 0.39, -0.2]);
        const bar = b.part("lapBar", { p: [0, y1 - 0.02, -0.02] });
        for (const sx of [1, -1]) {
          bar.add(rod([sx * (xt - 0.04), 0, 0], [sx * (xt - 0.08), -0.05, 0.12], 0.016, 0.016, 8), "metal.chrome");
          bar.add(cyl(0.03, 0.03, 12).rotateZ(PI / 2), "metal.dark", { p: [sx * (xt - 0.025), 0, 0] });
        }
        bar.add(rod([xt - 0.08, -0.05, 0.12], [-(xt - 0.08), -0.05, 0.12], 0.016, 0.016, 8), "metal.chrome");
        bar.add(rod([0.25, -0.05, 0.12], [-0.25, -0.05, 0.12], 0.035, 0.035, 12), "rubber.black");
        const ly = y1 - 0.16;
        const lz = lerp(zb, zt, (ly - y0) / H);
        b.add(rbox(0.16, 0.14, 0.02, 8e-3), "metal.dark", { p: [0, ly, lz + 0.012], r: [aE, 0, 0] });
        b.add(cyl(0.065, 0.09, 14).rotateX(PI / 2), "metal.dark", { p: [0, ly, lz + 0.015] });
        b.add(cyl(0.075, 0.03, 14, 0.07).rotateX(PI / 2), "metal.brass", { p: [0, ly, lz + 0.095] });
        b.add(sphere(0.055, 12, 8).scale(1, 1, 0.4), "glow.warm", { p: [0, ly, lz + 0.12] });
      } else {
        b.mark("seat", [0, floorY, 0]);
        b.add(rbox(xb * 2 - 0.08, 0.012, zb * 2 - 0.08, 4e-3), "metal.brushed", { p: [0, floorY + 4e-3, 0] });
        for (const z of [-0.3, 0, 0.3]) b.add(cbox(xb * 2 - 0.1, 0.014, 0.03, 4e-3), "metal.iron", { p: [0, floorY + 0.012, z] });
        for (let i = 0; i < 5; i++) b.add(sphere(0.025 + i % 2 * 0.01, 5, 3).scale(1, 0.7, 1.2), c.m("ore"), { p: [(i - 2) * 0.12, floorY + 0.02, (i * 37 % 5 - 2) * 0.18] });
        const h = H - 0.12;
        const hb = [xb - t - 0.01, zb - t - 0.01];
        const ht = [lerp(xb, xt, h / H) - t - 0.012, lerp(zb, zt, h / H) - t - 0.012];
        const ore = b.part("ore", { p: [0, floorY, 0] });
        const g = rboxN(2, 1, 2, 0.08, 10, 2, 12);
        const rnd = c.rnd;
        const ph = [rnd() * 6, rnd() * 6];
        deform(g, (v) => {
          const yy = v.y + 0.5;
          const kx = lerp(hb[0], ht[0], yy);
          const kz = lerp(hb[1], ht[1], yy);
          const u = v.x / 1;
          const w = v.z / 1;
          let y = yy * h;
          if (yy > 0.9) y += 0.13 * (1 - u * u) * (1 - w * w) + 0.025 * Math.sin(u * 7 + ph[0]) * Math.cos(w * 6 + ph[1]);
          v.set(u * kx, y, w * kz);
        });
        ore.add(g, c.m("ore"));
        ore.mark("oreBot", [hb[0], 0, hb[1]]);
        ore.mark("oreTop", [ht[0], 0, ht[1]]);
        const moundY = (x, z) => {
          const u = x / ht[0];
          const w = z / ht[1];
          return h + 0.13 * (1 - u * u) * (1 - w * w) + 0.025 * Math.sin(u * 7 + ph[0]) * Math.cos(w * 6 + ph[1]);
        };
        for (let i = 0; i < 17; i++) {
          const x = (rnd() * 2 - 1) * ht[0] * 0.85;
          const z = (rnd() * 2 - 1) * ht[1] * 0.85;
          const s = 0.045 + rnd() * 0.05;
          ore.add(blob(s, { seed: i + 3, amp: 0.3, detail: 0 }), i % 3 === 0 ? "metal.gold" : c.m("ore"), { p: [x, moundY(x, z) - s * 0.3, z] });
        }
        const gems = ["glass.tinted", "food.cherry", "ceramic.glaze", "glass.amber"];
        for (let i = 0; i < 6; i++) {
          const x = (rnd() * 2 - 1) * ht[0] * 0.7;
          const z = (rnd() * 2 - 1) * ht[1] * 0.7;
          const s = 0.022 + rnd() * 0.012;
          ore.add(sphere(s, 4, 2).scale(1, 1.5, 1), gems[i % gems.length], { p: [x, moundY(x, z) + s * 0.6, z], r: [rnd() * 0.6, rnd() * 3, rnd() * 0.6] });
        }
      }
    }
  },
  railTrack: {
    desc: "Modular rail track piece: steel I-rails on timber (mine, 0.6 m gauge) or concrete ties (standard, 1.435 m) over a ballast bed, or flush grooved tram rails in a cobbled street slab (city). params.piece: straight (2 m), curve, switch (with a throw lever, state route 0/1), slope, buffer (stop) or crossing (90 deg diamond). Anchors start / end (and end2 / start2) sit on the centre line at y = 0 with +Z the direction of travel: snap the next piece's start onto this end. Vehicles ride on the rail tops at y = 0.16 (mine), 0.55 (standard) or 0.21 (city)",
    category: "vehicles",
    tags: ["rail", "track", "railway", "rails", "mine track", "tram track", "train", "switch", "points", "buffer stop", "modular", "coaster"],
    variants: ["mine", "standard", "city"],
    anchors: ["start", "end", "lever"],
    params: {
      piece: "'straight' | 'curve' | 'switch' | 'slope' | 'buffer' | 'crossing' (default straight)",
      length: "straight / slope / buffer length in metres (default 2)",
      radius: "curve radius in metres (default 4 mine, 15 standard / city)",
      angle: "curve angle in degrees (default 30)",
      turn: "curve / switch direction: 'left' (+X) or 'right' (default left)",
      rise: "slope rise in metres (default 0.25)"
    },
    budget: "large",
    states: {
      route: {
        desc: "switch route: 0 straight, 1 diverging (moves the point blades and the lever)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const r = Number(v) >= 0.5 ? 1 : 0;
          const d = obj.getObjectByName("pointsThrow")?.position.x ?? 0.04;
          slidePart(obj, "points", "x", r * d);
          hingePart(obj, "lever", "z", r ? -1.2 * Math.sign(d) : 0);
          hingePart(obj, "target", "y", r ? PI / 2 : 0);
        }
      }
    },
    gallery: {
      curve: { params: { piece: "curve" } },
      switch: { params: { piece: "switch" } },
      switchDiverge: { params: { piece: "switch" }, state: { route: 1 } },
      slope: { params: { piece: "slope" } },
      buffer: { params: { piece: "buffer" } },
      crossing: { params: { piece: "crossing" } },
      standard: { variant: "standard" },
      standardSwitch: { variant: "standard", params: { piece: "switch" } },
      city: { variant: "city" },
      cityCurve: { variant: "city", params: { piece: "curve" } },
      cityBuffer: { variant: "city", params: { piece: "buffer" } }
    },
    build(c) {
      const b = c.b;
      const kind = c.variant === "standard" || c.variant === "city" ? c.variant : "mine";
      const g = GAUGES[kind];
      const piece = c.param("piece", "straight");
      const L = c.param("length", 2);
      const turn = c.param("turn", "left") === "right" ? -1 : 1;
      const R = c.param("radius", kind === "mine" ? 4 : 15);
      const ang = c.param("angle", 30) * PI / 180;
      const rx = g.gauge / 2 + g.head / 2;
      const endMark = (name, q) => b.mark(name, q.p, [0, q.yaw, 0]);
      let leverDone = false;
      if (piece === "curve") {
        const n = Math.max(6, Math.round(ang * R / 0.25));
        const path = arcPath([0, 0, 0], R, ang, turn, n);
        const e = path[path.length - 1].p;
        const sh = [-e[0] / 2, 0, -e[2] / 2];
        const p2 = path.map((q) => ({ ...q, p: [q.p[0] + sh[0], 0, q.p[2] + sh[2]] }));
        layTrack(b, kind, p2);
        endMark("start", p2[0]);
        endMark("end", p2[p2.length - 1]);
      } else if (piece === "switch") {
        const Ls = kind === "mine" ? 3 : 8;
        const Rs = kind === "mine" ? 6 : 40;
        const main = straightPath(-Ls / 2, Ls / 2);
        const aEnd = Math.min(Math.asin(Math.min(1, Ls / Rs)), 0.5);
        const n = Math.max(8, Math.round(aEnd * Rs / 0.25));
        const div = arcPath([0, 0, -Ls / 2], Rs, aEnd, turn, n);
        const spread = Math.abs(div[div.length - 1].p[0]);
        if (kind !== "city") {
          const tieTop = g.top - g.railH - 0.012;
          const top = tieTop - g.tieH * 0.55;
          const wTop = kind === "mine" ? g.bedW * 0.82 : g.tieL + 0.5;
          const sh = Math.min(0.03, top * 0.3);
          const mainN = straightPath(-Ls / 2, Ls / 2, 0, 16);
          b.add(
            prism(mainN.map((q) => q.p), (t) => {
              const e = spread * t * t * 1.15;
              const l = turn > 0 ? 0 : -e;
              const r = turn > 0 ? e : 0;
              return [[-g.bedW / 2 + l, 0], [g.bedW / 2 + r, 0], [g.bedW / 2 + r, sh], [wTop / 2 + r, top], [-wTop / 2 + l, top], [-g.bedW / 2 + l, sh]];
            }),
            "stone.dark"
          );
          ballastStones(b, kind, main, 5);
          ballastStones(b, kind, div, 6, turn);
          for (const q of along(main, g.tieGap)) {
            const k = clamp((q.p[2] + Ls / 2) / Ls, 0, 1);
            const extra = spread * k * k * 1.1;
            b.add(cbox(g.tieL + extra, g.tieH, g.tieW, 0.01), kind === "mine" ? "wood.dark" : "stone.light", { p: [turn * extra / 2, tieTop - g.tieH / 2, q.p[2]] });
          }
        } else {
          layTrack(b, kind, main, { rails: false });
          layTrack(b, kind, div, { rails: false });
        }
        const railY = kind === "city" ? 0.19 : g.top - g.railH;
        const sec = kind === "city" ? rectSec(g.head, 0, g.top - 0.19) : railSec(g.head, g.railH);
        const bladeL = Ls * 0.3;
        const cut = (path, z0) => path.filter((q) => q.p[2] >= z0);
        b.add(prism(main.map((q) => offset(q, -turn * rx, railY)), sec), "metal.steel");
        b.add(prism(straightPath(-Ls / 2 + bladeL, Ls / 2, 0, 2).map((q) => offset(q, turn * rx, railY)), sec), "metal.steel");
        b.add(prism(div.map((q) => offset(q, turn * rx, railY)), sec), "metal.steel");
        const dIn = cut(div, -Ls / 2 + bladeL);
        if (dIn.length > 1) b.add(prism(dIn.map((q) => offset(q, -turn * rx, railY)), sec), "metal.steel");
        const pts = b.part("points", { p: [0, 0, 0] });
        const bl = straightPath(-Ls / 2 + 0.02, -Ls / 2 + bladeL, 0, 2);
        for (const sx of [1, -1]) {
          const inner = sx * (rx - g.head * 0.9);
          pts.add(prism(bl.map((q) => offset(q, inner, railY)), (t) => kind === "city" ? rectSec(g.head * lerp(0.4, 0.9, t), 0, g.top - 0.19) : railSec(g.head * lerp(0.45, 0.9, t), g.railH * lerp(0.85, 1, t))), "metal.chrome");
        }
        pts.add(rbox(g.gauge, 0.02, 0.05, 5e-3), "metal.dark", { p: [0, railY + 0.01, -Ls / 2 + 0.2] });
        pts.mark("pointsThrow", [turn * g.head * 0.9, 0, 0]);
        const lever = b.at({ p: [-turn * (rx + (kind === "mine" ? 0.6 : 1.4)), kind === "city" ? 0.2 : 0, -Ls / 2 + 0.25] });
        const lh = kind === "mine" ? 0.12 : 0.18;
        lever.add(rbox(0.36, lh, 0.3, 0.02), "wood.dark", { p: [0, lh / 2, 0] });
        lever.add(rbox(0.2, 0.12, 0.2, 0.02), "metal.iron", { p: [0, lh + 0.06, 0] });
        lever.add(rod([0, lh + 0.06, 0], [turn * (rx + (kind === "mine" ? 0.6 : 1.4)) - turn * 0.4, lh + 0.02, 0], 0.015, 0.015, 6), "metal.dark");
        const arm = lever.part("lever", { p: [0, lh + 0.12, 0], r: [0, 0, 0.6 * turn] });
        arm.add(cyl(0.04, 0.12, 10).rotateX(PI / 2), "metal.dark", { p: [0, 0, -0.06] });
        arm.add(rod([0, 0, 0], [0, 0.85, 0], 0.018, 0.015, 8), "metal.dark");
        arm.add(sphere(0.06, 10, 8), "paint.primary", { p: [0, 0.18, 0] });
        arm.add(cyl(0.025, 0.14, 10), "paint.white", { p: [0, 0.8, 0] });
        arm.mark("leverGrip", [0, 0.86, 0], gripRot([0, 1, 0], [0, 0, 1]));
        lever.mark("lever", [0, lh + 0.98, 0]);
        lever.add(cyl(0.02, 0.9, 8), "metal.dark", { p: [0, lh, 0.17] });
        const tg = lever.part("target", { p: [0, lh + 0.95, 0.17] });
        tg.add(cyl(0.12, 0.02, 16).rotateX(PI / 2), "paint.white");
        tg.add(cyl(0.07, 0.024, 16).rotateX(PI / 2), "glow.ok");
        leverDone = true;
        endMark("start", main[0]);
        endMark("end", main[main.length - 1]);
        endMark("end2", div[div.length - 1]);
      } else if (piece === "slope") {
        const rise = c.param("rise", 0.25);
        const path = straightPath(-L / 2, L / 2, rise, 12);
        layTrack(b, kind, path, { fill: true });
        endMark("start", path[0]);
        b.mark("end", path[path.length - 1].p, [-path[path.length - 1].pitch, 0, 0]);
      } else if (piece === "crossing") {
        const main = straightPath(-L / 2, L / 2);
        const cross = straightPath(-L / 2, L / 2).map((q) => ({ p: [q.p[2], 0, 0], yaw: PI / 2, pitch: 0 }));
        const sq = straightPath(-L / 2, L / 2);
        if (kind === "city") {
          const wide = { ...g, bedW: L };
          b.add(prism(sq.map((q) => q.p), rectSec(wide.bedW, 0, 0.2)), "stone.dark");
          b.add(prism(sq.map((q) => q.p), rectSec(L - 0.1, 0.19, 0.205)), "stone.light");
          for (const q of along(sq, 0.24)) {
            b.add(cbox(L - 0.12, 75e-4, 0.016), "stone.dark", { p: [0, 0.2038, q.p[2]] });
            b.add(cbox(0.016, 75e-4, L - 0.12), "stone.dark", { p: [q.p[2], 0.2038, 0] });
          }
        } else {
          const tieTop = g.top - g.railH - 0.012;
          const top = tieTop - g.tieH * 0.55;
          b.add(prism(sq.map((q) => q.p), [[-L / 2, 0], [L / 2, 0], [L / 2, Math.min(0.03, top * 0.3)], [L / 2 - 0.06, top], [-L / 2 + 0.06, top], [-L / 2, Math.min(0.03, top * 0.3)]]), "stone.dark");
          ballastStones(b, kind, sq, 3);
          const tieLook = kind === "mine" ? "wood.dark" : "stone.light";
          const half = g.tieL / 2 + 0.05;
          for (const q of along(main, g.tieGap)) {
            if (Math.abs(Math.abs(q.p[2]) - rx) < g.tieW * 1.2) continue;
            b.add(cbox(g.tieL, g.tieH, g.tieW, 0.01), tieLook, { p: offset(q, 0, tieTop - g.tieH / 2) });
            for (const sx of [-1, 1]) tiePlate(b, kind, q, sx * rx);
          }
          for (const sz of [-1, 1]) {
            b.add(cbox(L - 0.04, g.tieH, g.tieW * 1.4, 0.01), tieLook, { p: [0, tieTop - g.tieH / 2, sz * rx] });
            for (const sx of [-1, 1]) b.add(cbox(g.head * 3.2, 0.013, g.head * 3.2, 3e-3), "metal.iron", { p: [sx * rx, tieTop + 55e-4, sz * rx] });
          }
          for (const q of along(cross, g.tieGap)) {
            if (Math.abs(q.p[0]) < half) continue;
            b.add(cbox(g.tieL, g.tieH, g.tieW, 0.01), tieLook, { p: offset(q, 0, tieTop - g.tieH / 2), r: [0, q.yaw, 0] });
            for (const sx of [-1, 1]) tiePlate(b, kind, q, sx * rx);
          }
        }
        const railY = kind === "city" ? 0.19 : g.top - g.railH;
        const sec = kind === "city" ? rectSec(g.head, 0, g.top - 0.19) : railSec(g.head, g.railH);
        const gap = g.head / 2 + 0.035;
        const cuts = solids(-L / 2, L / 2, [[-rx - gap, -rx + gap], [rx - gap, rx + gap]]);
        for (const sx of [-1, 1])
          for (const [a, c2] of cuts) {
            b.add(prism([[sx * rx, railY, a], [sx * rx, railY, c2]], sec), "metal.steel");
            b.add(prism([[a, railY, sx * rx], [c2, railY, sx * rx]], sec), "metal.steel");
          }
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cbox(gap * 2 + 0.02, (g.top - railY) * 0.55, gap * 2 + 0.02, 6e-3), "metal.dark", { p: [sx * rx, railY + (g.top - railY) * 0.275, sz * rx] });
        endMark("start", main[0]);
        endMark("end", main[main.length - 1]);
        endMark("start2", cross[0]);
        endMark("end2", cross[cross.length - 1]);
      } else {
        const path = straightPath(-L / 2, L / 2);
        layTrack(b, kind, path);
        endMark("start", path[0]);
        endMark("end", path[path.length - 1]);
        if (piece === "buffer") {
          const z = L / 2 - (kind === "mine" ? 0.55 : kind === "city" ? 0.5 : 1.05);
          const by = kind === "mine" ? 0.42 : kind === "city" ? 0.75 : 1.6;
          const bw = kind === "mine" ? 0.9 : 2.2;
          const base = kind === "city" ? 0.2 : g.top;
          if (kind === "mine") {
            for (const sx of [1, -1]) {
              b.add(rbox(0.14, by + 0.12 - base + 0.06, 0.14, 0.01), "wood.dark", { p: [sx * 0.42, (by + 0.12 + base - 0.06) / 2, z] });
              b.add(rod([sx * 0.42, by, z + 0.04], [sx * 0.42, 0.04, z + 0.45], 0.04, 0.04, 6), "wood.dark");
            }
            b.add(rbox(bw, 0.22, 0.16, 0.02), "wood.mid", { p: [0, by, z - 0.04] });
            b.add(rbox(bw * 0.92, 0.17, 0.02, 5e-3), "paint.accent", { p: [0, by, z - 0.125] });
            for (let i = -3; i <= 3; i++) b.add(cbox(0.05, 0.2, 0.012), "paint.dark", { p: [i * 0.11, by, z - 0.137], r: [0, 0, 0.6] });
            for (const sx of [-1, 1]) b.add(cyl(0.065, 0.08, 14).rotateX(PI / 2), "rubber.black", { p: [sx * 0.32, by, z - 0.17] });
          } else {
            const col = kind === "city" ? "stone.light" : "paint.dark";
            if (kind === "city") b.add(rbox(bw + 0.3, by + 0.25 - 0.2, 0.7, 0.04), col, { p: [0, 0.2 + (by + 0.25 - 0.2) / 2, z + 0.1] });
            else {
              for (const sx of [1, -1]) {
                b.add(rod([sx * rx, base, z + 0.95], [sx * rx, by + 0.1, z], 0.06, 0.06, 6), col);
                b.add(rod([sx * rx, base, z - 0.1], [sx * rx, by + 0.15, z + 0], 0.06, 0.06, 6), col);
              }
            }
            b.add(rbox(bw, 0.36, 0.22, 0.03), "paint.primary", { p: [0, by, z - (kind === "city" ? 0.36 : 0)] });
            for (const sx of [-1, 1]) b.add(rbox(bw * 0.18, 0.37, 0.225, 0.02), "paint.white", { p: [sx * bw * 0.22, by, z - (kind === "city" ? 0.36 : 0)] });
            const fz = z - (kind === "city" ? 0.36 : 0) - 0.11;
            for (const sx of [-1, 1]) {
              b.add(cyl(0.11, 0.3, 14).rotateX(-PI / 2), "metal.dark", { p: [sx * 0.88, by, fz] });
              b.add(cyl(0.2, 0.05, 18).rotateX(-PI / 2), "metal.steel", { p: [sx * 0.88, by, fz - 0.3] });
            }
            b.add(sphere(0.07, 12, 8), "glow.bad", { p: [0, by + 0.25, fz + 0.05] });
          }
          b.mark("stop", [0, by, z - 0.6]);
        }
      }
      if (!leverDone) b.mark("lever", [-(rx + 0.6), 0, 0]);
    }
  },
  railCar: {
    desc: "Passenger rail vehicle on 1.435 m gauge bogies (wheels on y = 0, ride it on railTrack standard / city at the rail top). Variants: cableCar (San Francisco cable car, 8.2 m: closed centre saloon, open end sections with outward benches and running boards, gripman's grip lever and a roof bell), tram (14 m city streetcar with folding doors, pantograph and a foot gong), subway (16 m metro car with three sliding doors a side and a driver cab: throttle, brake lever and door buttons). States doors 0..1, bell (swing 0..1), lights, wheelSpin",
    category: "vehicles",
    tags: ["cable car", "tram", "streetcar", "subway", "metro", "train", "rail", "san francisco", "trolley", "driver", "commuter"],
    variants: ["cableCar", "tram", "subway"],
    slots: { body: "lacquer.red", trim: "paint.white", glass: "glass.tinted", seat: "wood.mid" },
    anchors: ["driver", "gripLever", "bell", "doorL", "doorR", "seat0", "seat1", "seat2", "seat3"],
    budget: "large",
    states: {
      doors: {
        desc: "passenger doors on the left (+X, platform) side open 0..1: tram plug doors and subway doors slide along the wall (the cable car has open sides)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const open = clamp(Number(v), 0, 1);
          poseLeaves(obj, RAIL_LEAVES.filter((n) => n.startsWith("doorL")), open, false);
          poseLeaves(obj, RAIL_LEAVES.filter((n) => n.startsWith("doorR")), 0, false);
        }
      },
      bell: { desc: "bell swing -1..1", default: 0, range: [-1, 1], apply: (obj, v) => hingePart(obj, "bellSwing", "x", 0.5 * Number(v)) },
      lights: {
        desc: "head / tail lights on",
        default: true,
        apply: (obj, v) => {
          show(obj, "lightsOn", !!v);
          show(obj, "lightsOff", !v);
        }
      },
      wheelSpin: { desc: "wheel roll angle (radians)", default: 0, apply: (obj, v) => spinParts(obj, [...names("wheelF", 4), ...names("wheelR", 4)], "x", Number(v)) },
      throttle: { desc: "subway / tram throttle lever -1 (brake) .. 1 (power)", default: 0, range: [-1, 1], apply: (obj, v) => hingePart(obj, "throttle", "x", 0.6 * Number(v)) },
      grip: { desc: "cable car grip lever 0 (released) .. 1 (gripping the cable)", default: 0, range: [0, 1], apply: (obj, v) => hingePart(obj, "grip", "x", -0.9 * Number(v)) }
    },
    gallery: {
      tram: { variant: "tram", slots: { body: "paint.accent" } },
      tramOpen: { variant: "tram", slots: { body: "paint.accent" }, state: { doors: 1 } },
      subway: { variant: "subway" },
      subwayOpen: { variant: "subway", state: { doors: 1, lights: false } },
      gripping: { state: { grip: 1, bell: 1 } }
    },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const glass = c.m("glass");
      const trim = c.m("trim");
      const seatL = c.m("seat");
      const lightsOn = b.part("lightsOn");
      const lightsOff = b.part("lightsOff");
      const lamp = (p, r, dir, tail = false) => {
        lightsOn.add(sphere(r, 12, 8).scale(1, 1, 0.45), tail ? "glow.bad" : "glow.warm", { p });
        lightsOff.add(sphere(r, 12, 8).scale(1, 1, 0.45), tail ? "food.cherry" : "glass.clear", { p });
        b.add(cyl(r * 1.3, 0.05, 14).rotateX(dir * PI / 2), "metal.chrome", { p: [p[0], p[1], p[2] - dir * 0.05] });
      };
      const seatMarks = [];
      if (v === "cableCar") {
        const body = c.m("body");
        const L = 8.2;
        const W = 2.16;
        const y0 = 0.78;
        const cab = 3.4;
        b.add(rbox(1.6, 0.3, L - 1.2, 0.04), "paint.dark", { p: [0, 0.62, 0] });
        bogie(b, { at: [0, 0, 2.5], base: 1.5, r: 0.3, gauge: 1.435, frame: "paint.dark", wheel: "metal.steel", name: "wheelF" });
        bogie(b, { at: [0, 0, -2.5], base: 1.5, r: 0.3, gauge: 1.435, frame: "paint.dark", wheel: "metal.steel", name: "wheelR" });
        b.add(rbox(W, 0.12, L, 0.03), "wood.dark", { p: [0, y0 + 0.06, 0] });
        b.add(rbox(W + 0.04, 0.1, L + 0.04, 0.03), body, { p: [0, y0 - 0.02, 0] });
        for (const sx of [1, -1]) {
          b.add(rbox(0.22, 0.05, L - 0.8, 0.015), "wood.mid", { p: [sx * (W / 2 + 0.1), 0.56, 0] });
          for (const z of [-3.4, -1.8, 1.8, 3.4]) b.add(rbox(0.24, 0.05, 0.08, 0.01), "metal.dark", { p: [sx * (W / 2 + 0.06), 0.54, z] });
          for (const z of [-3.4, -1.8, 1.8, 3.4]) b.add(rbox(0.06, 0.32, 0.08, 0.01), "metal.dark", { p: [sx * (W / 2 - 0.02), 0.66, z] });
        }
        const cy0 = y0 + 0.1;
        boxBody(b, {
          L: cab,
          W: W - 0.1,
          y0: cy0,
          H: 2.05,
          bands: [[cy0 + 0.95, cy0 + 1.7]],
          panes: [[[-1.5, -0.95], [-0.85, -0.3], [-0.2, 0.3], [0.4, 0.95], [1.05, 1.5]]],
          front: [cy0 + 0.95, cy0 + 1.7],
          rear: [cy0 + 0.95, cy0 + 1.7],
          endMargin: 0.62,
          body,
          lower: trim,
          glass,
          roofR: 0.05
        });
        for (const sx of [1, -1]) b.add(rbox(0.02, 0.1, cab - 0.1, 0.01), "metal.brass", { p: [sx * (W / 2 - 0.04), cy0 + 0.9, 0] });
        const roofY = cy0 + 2.05;
        b.add(rbox(W + 0.12, 0.1, L + 0.1, 0.04), body, { p: [0, roofY + 0.03, 0] });
        b.add(rbox(1.2, 0.26, L - 1, 0.05), trim, { p: [0, roofY + 0.2, 0] });
        b.add(rbox(1.22, 0.1, L - 1.1, 0.02), glass, { p: [0, roofY + 0.2, 0] });
        for (const sz of [1, -1]) {
          const zm = sz * (cab / 2 + (L / 2 - cab / 2) / 2);
          for (const sx of [1, -1]) for (const z of [cab / 2 + 0.05, cab / 2 + 1.25, L / 2 - 0.08]) b.add(rod([sx * (W / 2 - 0.06), y0 + 0.1, sz * z], [sx * (W / 2 - 0.06), roofY, sz * z], 0.03, 0.03, 8), "metal.brass");
          b.add(rbox(W, 1, 0.06, 0.02), body, { p: [0, y0 + 0.6, sz * (L / 2 - 0.03)] });
          b.add(rbox(W - 0.2, 0.08, 0.07, 0.02), trim, { p: [0, y0 + 1.06, sz * (L / 2 - 0.03)] });
          for (const sx of [1, -1]) {
            const bx = sx * 0.66;
            b.add(rbox(0.42, 0.08, 1.9, 0.02), seatL, { p: [bx, y0 + 0.56, zm + sz * 0.08] });
            b.add(rbox(0.32, 0.42, 1.8, 0.02), body, { p: [bx - sx * 0.04, y0 + 0.31, zm + sz * 0.08] });
            b.add(rbox(0.06, 0.5, 1.9, 0.02), seatL, { p: [sx * 0.42, y0 + 0.85, zm + sz * 0.08], r: [0, 0, sx * 0.1] });
            for (const dz of [-0.55, 0.55]) seatMarks.push([sx * 0.7, y0 + 0.6, zm + sz * 0.08 + dz]);
          }
          lamp([0, y0 + 0.75, sz * (L / 2 + 0.02)], 0.1, sz, sz < 0);
          b.add(rbox(1.3, 0.28, 0.06, 0.02), "paint.dark", { p: [0, roofY - 0.16, sz * (L / 2 - 0.05)] });
          b.add(rbox(1.2, 0.2, 0.065, 0.01), "paper.white", { p: [0, roofY - 0.16, sz * (L / 2 - 0.05)] });
        }
        const gz = cab / 2 + 0.75;
        b.add(rbox(0.16, 0.06, 0.7, 0.02), "metal.dark", { p: [0, y0 + 0.14, gz] });
        b.add(cyl(0.3, 0.03, 16).rotateZ(PI / 2), "metal.dark", { p: [0.07, y0 + 0.14, gz + 0.2] });
        const grip = b.part("grip", { p: [0, y0 + 0.14, gz + 0.2], r: [0.45, 0, 0] });
        grip.add(rbox(0.07, 1.55, 0.09, 0.02), "metal.chrome", { p: [0, 0.78, 0] });
        grip.add(rbox(0.1, 0.16, 0.12, 0.02), "metal.dark", { p: [0, 0.1, 0] });
        grip.add(cyl(0.035, 0.34, 10).rotateZ(PI / 2), "paint.primary", { p: [0.17, 1.52, 0] });
        grip.add(sphere(0.05, 10, 8), "paint.primary", { p: [0, 1.58, 0] });
        grip.mark("gripLever", [0, 1.52, 0], gripRot([0, 1, 0], [0, 0, 1]));
        for (const sx of [1, -1]) {
          const bl = b.at({ p: [sx * 0.35, y0 + 0.12, gz - 0.25], r: [0.2, 0, sx * 0.1] });
          bl.add(rod([0, 0, 0], [0, 0.9, 0], 0.02, 0.018, 8), "metal.iron");
          bl.add(cyl(0.022, 0.12, 10), "wood.mid", { p: [0, 0.82, 0] });
        }
        const bellBase = b.at({ p: [0, roofY + 0.33, gz] });
        bellBase.add(rbox(0.3, 0.06, 0.12, 0.02), "metal.dark");
        bellBase.add(rod([-0.12, 0, 0], [-0.12, 0.22, 0], 0.015, 0.015, 6), "metal.dark");
        bellBase.add(rod([0.12, 0, 0], [0.12, 0.22, 0], 0.015, 0.015, 6), "metal.dark");
        bellBase.add(rod([-0.13, 0.22, 0], [0.13, 0.22, 0], 0.015, 0.015, 6), "metal.dark");
        const bell = bellBase.part("bellSwing", { p: [0, 0.22, 0] });
        bell.add(lathe([[0, -0.2], [0.11, -0.2], [0.1, -0.17], [0.075, -0.1], [0.06, -0.02], [0.03, 0], [0, 0]], 18, 40), "metal.brass");
        bell.add(sphere(0.025, 8, 6), "metal.dark", { p: [0, -0.2, 0] });
        bellBase.mark("bell", [0, 0.12, 0]);
        b.mark("driver", [0, y0 + 1.75, gz - 0.1]);
        b.mark("doorL", [W / 2 + 0.2, 0.55, gz]);
        b.mark("doorR", [-W / 2 - 0.2, 0.55, gz]);
        for (const sx of [1, -1]) {
          b.add(rbox(0.4, 0.08, cab - 0.3, 0.02), seatL, { p: [sx * 0.76, cy0 + 0.48, 0] });
          b.add(rbox(0.36, 0.42, cab - 0.4, 0.02), "wood.dark", { p: [sx * 0.76, cy0 + 0.23, 0] });
          seatMarks.push([sx * 0.76, cy0 + 0.52, 0.6], [sx * 0.76, cy0 + 0.52, -0.6]);
        }
      } else {
        const sub = v === "subway";
        const body = c.m("body", sub ? "metal.brushed" : "paint.primary");
        const L = sub ? 16 : 14;
        const W = sub ? 3 : 2.5;
        const y0 = sub ? 1 : 0.62;
        const H = sub ? 2.45 : 2.75;
        const bandY = sub ? [y0 + 0.95, y0 + 1.95] : [y0 + 1, y0 + 2.05];
        const doors = [];
        const dzs = sub ? [-5, 0, 5] : [-4.2, 0, 4.2];
        const dw = sub ? 1.4 : 1.2;
        for (const sx of [1, -1]) dzs.forEach((z, i) => doors.push({ side: sx, z0: z - dw / 2, z1: z + dw / 2, name: `door${sx > 0 ? "L" : "R"}${i}`, style: "slide" }));
        const panes = [];
        const zEdges = [-L / 2 + (sub ? 0.4 : 0.6), ...dzs.flatMap((z) => [z - dw / 2 - 0.12, z + dw / 2 + 0.12]), L / 2 - (sub ? 2 : 1.4)];
        for (let i = 0; i < zEdges.length - 1; i += 2) {
          const a = zEdges[i];
          const e = zEdges[i + 1];
          const n = Math.max(1, Math.round((e - a) / 1.3));
          const step = (e - a) / n;
          for (let k = 0; k < n; k++) panes.push([a + k * step + 0.06, a + (k + 1) * step - 0.06]);
        }
        panes.push([L / 2 - (sub ? 1.8 : 1.25), L / 2 - 0.25]);
        boxBody(b, {
          L,
          W,
          y0,
          H,
          bands: [bandY],
          panes: [panes],
          doors,
          front: [bandY[0] - (sub ? 0.1 : 0.2), bandY[1] + 0.1],
          rear: [bandY[0], bandY[1]],
          endMargin: 0.2,
          body,
          lower: sub ? body : trim,
          glass,
          roof: sub ? "metal.steel" : trim,
          roofR: 0.18,
          floor: "plastic.grey"
        });
        if (sub) {
          const fz = L / 2 + 0.012;
          const wy0 = bandY[0] - 0.1;
          const wy1 = bandY[1] + 0.1;
          for (const sx of [1, -1]) b.add(cbox(0.12, wy1 - wy0 + 0.16, 0.03, 8e-3), "plastic.dark", { p: [sx * (W / 2 - 0.2), (wy0 + wy1) / 2, fz] });
          b.add(cbox(W - 0.28, 0.08, 0.03, 8e-3), "plastic.dark", { p: [0, wy1 + 0.04, fz] });
          b.add(cbox(W - 0.28, 0.08, 0.03, 8e-3), "plastic.dark", { p: [0, wy0 - 0.04, fz] });
          for (const sx of [1, -1]) b.add(cbox(0.07, wy1 - y0 - 0.15, 0.04, 8e-3), body, { p: [sx * 0.42, (wy1 + y0 + 0.15) / 2, fz + 5e-3] });
          b.add(rbox(0.77, wy0 - y0 - 0.2, 0.03, 0.01), body, { p: [0, (wy0 + y0 + 0.2) / 2, fz + 4e-3] });
          b.add(rbox(0.06, 0.2, 0.04, 0.01), "metal.chrome", { p: [0.3, wy0 - 0.25, fz + 0.02] });
          b.add(rbox(W - 0.1, 0.12, 0.06, 0.02), "paint.primary", { p: [0, wy0 - 0.2, fz + 0.01] });
          const az = L / 2 + 0.06;
          b.add(rbox(W - 0.3, 0.2, 0.12, 0.02), "paint.dark", { p: [0, y0 + 0.02, az] });
          for (let i = 0; i < 3; i++) b.add(cbox(W - 0.35, 0.025, 0.14, 6e-3), "metal.steel", { p: [0, y0 - 0.04 + i * 0.06, az] });
          for (const sz of [1, -1]) {
            b.add(cyl(0.07, 0.95, 10).rotateX(sz * PI / 2), "metal.dark", { p: [0, y0 - 0.25, sz * (L / 2 - 0.5)] });
            b.add(cbox(0.3, 0.24, 0.12, 0.02), "metal.dark", { p: [0, y0 - 0.25, sz * (L / 2 + 0.45)] });
          }
        }
        for (const sx of [1, -1]) {
          for (const [z0, z1] of solids(-L / 2 + 0.1, L / 2 - 0.1, dzs.map((z) => [z - dw / 2 - 0.02, z + dw / 2 + 0.02])))
            b.add(rbox(0.02, 0.16, z1 - z0, 6e-3), sub ? "paint.primary" : trim, { p: [sx * (W / 2 + 6e-3), bandY[0] - 0.2, (z0 + z1) / 2] });
          if (!sub) for (const [z0, z1] of solids(-L / 2 + 0.2, L / 2 - 0.2, [[3.4, 6.2], [-6.2, -3.4]])) b.add(rbox(0.06, 0.4, z1 - z0, 0.02), body, { p: [sx * (W / 2 - 0.05), y0 - 0.14, (z0 + z1) / 2] });
        }
        b.add(rbox(W - 0.4, sub ? 0.35 : 0.25, L - 1, 0.04), "paint.dark", { p: [0, y0 - (sub ? 0.16 : 0.12), 0] });
        const bz = sub ? 5.6 : 4.8;
        bogie(b, { at: [0, 0, bz], base: sub ? 2.2 : 1.8, r: sub ? 0.43 : 0.33, gauge: 1.435, frame: "paint.dark", wheel: "metal.steel", name: "wheelF" });
        bogie(b, { at: [0, 0, -bz], base: sub ? 2.2 : 1.8, r: sub ? 0.43 : 0.33, gauge: 1.435, frame: "paint.dark", wheel: "metal.steel", name: "wheelR" });
        for (const sz of [1, -1]) b.add(rbox(1, y0 - (sub ? 0.7 : 0.55), 0.6, 0.04), "paint.dark", { p: [0, (y0 + (sub ? 0.7 : 0.55)) / 2 - 0.02, sz * bz] });
        for (const sx of [1, -1]) {
          lamp([sx * (W / 2 - 0.35), y0 + 0.55, L / 2 + 0.03], 0.09, 1);
          lamp([sx * (W / 2 - 0.35), y0 + 0.55, -L / 2 - 0.03], 0.07, -1, true);
        }
        b.add(rbox(1.4, 0.26, 0.04, 0.02), "plastic.dark", { p: [0, y0 + H - 0.38, L / 2 + 0.01] });
        b.add(rbox(1.2, 0.14, 0.045, 0.01), "glow.warm", { p: [0, y0 + H - 0.38, L / 2 + 0.012] });
        const cz = L / 2 - (sub ? 2 : 1.5);
        b.add(rbox(W - 0.1, H - 0.4, 0.05, 0.02), body, { p: [0, y0 + (H - 0.4) / 2 + 0.05, cz] });
        b.add(rbox(0.8, 1.6, 0.06, 0.02), glass, { p: [0.5, y0 + 1.15, cz] });
        const con = b.at({ p: [0, y0 + 0.1, L / 2 - 0.45] });
        con.add(rbox(W - 0.3, 0.9, 0.55, 0.04), "plastic.dark", { p: [0, 0.45, 0] });
        con.add(rbox(W - 0.4, 0.06, 0.5, 0.02), "plastic.grey", { p: [0, 0.92, -0.05], r: [-0.25, 0, 0] });
        con.add(rbox(0.5, 0.25, 0.04, 0.01), "glow.screen", { p: [0, 1.05, 0.12], r: [-0.4, 0, 0] });
        const th = con.part("throttle", { p: [-0.35, 0.95, -0.1] });
        th.add(cyl(0.05, 0.04, 12), "metal.dark");
        th.add(rod([0, 0, 0], [0, 0.22, 0], 0.015, 0.015, 8), "metal.chrome");
        th.add(rbox(0.12, 0.05, 0.05, 0.02), "plastic.primary", { p: [0, 0.24, 0] });
        th.mark("throttleGrip", [0, 0.24, 0], gripRot([0, 1, 0], [0, 0, 1]));
        b.mark("gripLever", con.point([-0.35, 1.19, -0.1]));
        const br = con.at({ p: [0.35, 0.95, -0.1], r: [-0.3, 0, 0] });
        br.add(cyl(0.05, 0.04, 12), "metal.dark");
        br.add(rod([0, 0, 0], [0, 0.18, 0], 0.015, 0.015, 8), "metal.chrome");
        br.add(sphere(0.035, 10, 8), "plastic.dark", { p: [0, 0.19, 0] });
        b.mark("brake", con.point([0.35, 1.13, -0.15]));
        const btns = [[0.75, "glow.ok"], [0.9, "glow.bad"], [1.05, "glow.ok"]];
        btns.forEach(([x, look], i) => {
          const bb = con.at({ p: [x - 0.45, 0.96, 0.05], r: [-PI / 2 + 0.25, 0, 0] });
          button(bb, { r: 0.022, look, ring: false, name: ["btnDoorL", "btnClose", "btnDoorR"][i] });
        });
        const ds = b.at({ p: [0, y0 + 0.1, L / 2 - 1.15] });
        ds.add(cyl(0.05, 0.4, 10), "metal.dark");
        ds.add(rbox(0.5, 0.1, 0.48, 0.04), "fabric.dark", { p: [0, 0.45, 0] });
        ds.add(rbox(0.48, 0.6, 0.08, 0.04), "fabric.dark", { p: [0, 0.8, -0.24], r: [-0.12, 0, 0] });
        b.mark("driver", [0, y0 + 1.25, L / 2 - 1]);
        const segs = solids(-L / 2 + 0.6, cz - 0.3, dzs.map((z) => [z - dw / 2 - 0.2, z + dw / 2 + 0.2]));
        for (const [z0, z1] of segs)
          for (const sx of [1, -1]) {
            b.add(rbox(0.45, 0.08, z1 - z0, 0.03), c.m("seat", sub ? "fabric.dark" : "wood.mid"), { p: [sx * (W / 2 - 0.3), y0 + 0.5, (z0 + z1) / 2] });
            b.add(rbox(0.36, 0.4, z1 - z0 - 0.1, 0.03), "plastic.grey", { p: [sx * (W / 2 - 0.3), y0 + 0.28, (z0 + z1) / 2] });
            b.add(rbox(0.08, 0.5, z1 - z0, 0.03), c.m("seat", sub ? "fabric.dark" : "wood.mid"), { p: [sx * (W / 2 - 0.1), y0 + 0.8, (z0 + z1) / 2] });
            for (let z = z0 + 0.3; z < z1 - 0.2; z += 0.65) seatMarks.push([sx * (W / 2 - 0.3), y0 + 0.55, z]);
          }
        for (const z of dzs) b.add(rod([0, y0 + 0.1, z], [0, y0 + H - 0.1, z], 0.02, 0.02, 8), "metal.chrome");
        b.mark("doorL", [W / 2 + 0.3, y0, dzs[dzs.length - 1]]);
        b.mark("doorR", [-W / 2 - 0.3, y0, dzs[dzs.length - 1]]);
        const roofY = y0 + H;
        if (!sub) {
          b.add(rbox(1.2, 0.12, 1.8, 0.04), "paint.dark", { p: [0, roofY + 0.05, 0] });
          const pt = b.at({ p: [0, roofY + 0.11, 0] });
          for (const sx of [1, -1]) {
            pt.add(rod([sx * 0.4, 0, -0.5], [sx * 0.3, 0.7, 0], 0.02, 0.02, 6), "metal.dark");
            pt.add(rod([sx * 0.4, 0, 0.5], [sx * 0.3, 0.7, 0], 0.02, 0.02, 6), "metal.dark");
            pt.add(rod([sx * 0.3, 0.7, 0], [sx * 0.2, 1.3, -0.4], 0.018, 0.018, 6), "metal.dark");
            pt.add(rod([sx * 0.3, 0.7, 0], [sx * 0.2, 1.3, 0.4], 0.018, 0.018, 6), "metal.dark");
          }
          pt.add(rod([-0.3, 0.7, 0], [0.3, 0.7, 0], 0.018, 0.018, 6), "metal.dark");
          pt.add(rbox(1.3, 0.05, 0.12, 0.02), "metal.copper", { p: [0, 1.32, 0] });
          for (const sz of [-0.4, 0.4]) pt.add(rod([-0.22, 1.3, sz], [0.22, 1.3, sz], 0.018, 0.018, 6), "metal.dark");
          pt.add(rbox(0.06, 0.05, 0.85, 0.02), "metal.dark", { p: [0, 1.3, 0] });
        } else {
          for (const z of [-4, 0, 4]) b.add(rbox(1.2, 0.16, 1.6, 0.05), "metal.steel", { p: [0, roofY + 0.06, z] });
        }
        const bellBase = b.at({ p: [0, y0 - 0.02, L / 2 - 0.3] });
        bellBase.add(rbox(0.3, 0.05, 0.3, 0.02), "metal.dark");
        const bell = bellBase.part("bellSwing", { p: [0, -0.02, 0] });
        bell.add(lathe([[0, -0.12], [0.13, -0.12], [0.12, -0.06], [0.06, -0.01], [0, 0]], 18, 40), "metal.brass");
        bellBase.mark("bell", [0, -0.08, 0]);
      }
      seatMarks.forEach((p, i) => b.mark(`seat${i}`, p));
    }
  },
  bumperCar: {
    desc: 'Fairground bumper (dodgem) car, 2 m: glossy rounded fibreglass body on a wide black rubber bumper ring, raised rear cowl, single padded seat, steering wheel (part "steering", turns about its column), accelerator pedal, chrome trim and a tall pole with a sparking contact shoe at the top. Six colourways as variants. States steer -1..1, spark, bumped 0..1 (wobble)',
    category: "vehicles",
    tags: ["bumper car", "dodgem", "fair", "fairground", "funfair", "amusement", "ride", "carnival"],
    variants: ["red", "blue", "yellow", "green", "pink", "black"],
    slots: { body: "plastic.primary", bumper: "rubber.black", seat: "plastic.dark", trim: "metal.chrome" },
    anchors: ["seat", "wheel", "poleTop", "eye"],
    budget: "medium",
    states: {
      steer: { desc: "steering wheel turn -1..1 (left positive)", default: 0, range: [-1, 1], apply: (obj, v) => hingePart(obj, "steering", "z", -2.2 * Number(v)) },
      spark: { desc: "sparks at the pole contact", default: false, apply: (obj, v) => show(obj, "spark", !!v) },
      bumped: {
        desc: "bump wobble 0..1 (tips the car back and sideways)",
        default: 0,
        range: [-1, 1],
        apply: (obj, v) => {
          hingePart(obj, "car", "x", -0.09 * Number(v));
          hingePart(obj, "car", "z", 0.06 * Number(v));
        }
      }
    },
    gallery: {
      blue: { variant: "blue", state: { spark: true, steer: 0.6 } },
      yellow: { variant: "yellow" },
      pink: { variant: "pink", state: { bumped: 1 } },
      black: { variant: "black" }
    },
    build(c) {
      const COL = { red: "plastic.primary", blue: "ceramic.glaze", yellow: "plastic.accent", green: "plastic.secondary", pink: "food.strawberry", black: "lacquer.black" };
      const body = c.m("body", COL[c.variant] ?? "plastic.primary");
      const trim = c.m("trim");
      const rub = c.m("bumper");
      const dark = c.variant === "black";
      const seat = c.m("seat", dark ? "plastic.primary" : void 0);
      const stripe = dark ? "paint.accent" : "paint.white";
      const car = c.b.part("car", { p: [0, 0, 0] });
      car.add(rbox(1.1, 0.12, 1.7, 0.04), "metal.dark", { p: [0, 0.1, 0] });
      for (const [x, z] of [[0.4, 0.6], [-0.4, 0.6], [0.4, -0.6], [-0.4, -0.6]]) car.add(cyl(0.05, 0.05, 10).rotateZ(PI / 2), "rubber.black", { p: [x + 0.025, 0.05, z] });
      car.add(sweep(rrectLoop(0.64, 1, 0.42, 0.2, 6), () => [0.12, 0.13], { closed: true, seg: 72, radial: 12, up: [0, 1, 0] }), rub);
      const plan = rrectShapeXZ(1.2, 1.9, 0.42);
      car.add(extrude(plan, 0.24, { bevel: 0.08, bevelSegs: 3, curveSegs: 6 }).rotateX(-PI / 2), body, { p: [0, 0.38, 0] });
      car.add(extrude(rrectShapeXZ(1.04, 0.62, 0.28), 0.36, { bevel: 0.08, bevelSegs: 3, curveSegs: 6 }).rotateX(-PI / 2), body, { p: [0, 0.68, -0.6] });
      car.add(extrude(rrectShapeXZ(1.08, 0.66, 0.3), 0.08, { bevel: 0.1, bevelSegs: 3, curveSegs: 5 }).rotateX(-PI / 2), body, { p: [0, 0.6, 0.58], r: [0.16, 0, 0] });
      car.add(extrude(rrectShapeXZ(0.78, 0.2, 0.09), 0.14, { bevel: 0.05, bevelSegs: 2, curveSegs: 3 }).rotateX(-PI / 2), body, { p: [0, 0.7, 0.32] });
      const hood = car.at({ p: [0, 0.6, 0.58], r: [0.16, 0, 0] });
      for (const sx of [1, -1]) {
        hood.add(cbox(0.08, 0.012, 0.5, 4e-3), stripe, { p: [sx * 0.12, 0.143, 0] });
        car.add(cbox(0.08, 0.012, 0.42, 4e-3), stripe, { p: [sx * 0.12, 0.943, -0.6] });
      }
      car.add(sweep(rrectLoop(0.6, 0.96, 0.4, 0.54, 6), 0.018, { closed: true, seg: 64, radial: 6 }), trim);
      for (const sx of [1, -1]) {
        car.add(cyl(0.11, 0.012, 16).rotateZ(PI / 2), "paint.white", { p: [sx * 0.648, 0.42, 0] });
        car.add(cyl(0.06, 0.016, 5).rotateZ(PI / 2), "paint.accent", { p: [sx * 0.648, 0.42, 0] });
      }
      for (const sx of [1, -1]) {
        car.add(cyl(0.085, 0.04, 10).rotateX(PI / 2), trim, { p: [sx * 0.3, 0.6, 0.88] });
        car.add(sphere(0.07, 12, 8).scale(1, 1, 0.5), "glow.warm", { p: [sx * 0.3, 0.6, 0.93] });
      }
      car.add(rbox(0.8, 0.02, 0.8, 0.01), "rubber.grip", { p: [0, 0.625, 0.05] });
      const pedal = car.at({ p: [0.15, 0.64, 0.38], r: [-0.6, 0, 0] });
      pedal.add(rbox(0.1, 0.02, 0.16, 8e-3), "metal.brushed", { p: [0, 0.03, 0] });
      pedal.add(rbox(0.03, 0.06, 0.03, 8e-3), "metal.dark", { p: [0, 0, -0.06] });
      car.add(rbox(0.66, 0.16, 0.5, 0.06), seat, { p: [0, 0.76, -0.12] });
      car.add(rbox(0.66, 0.56, 0.16, 0.06), seat, { p: [0, 1.04, -0.34], r: [-0.18, 0, 0] });
      car.mark("seat", [0, 0.84, -0.1]);
      car.mark("eye", [0, 1.45, -0.12]);
      const colA = [0, 0.82, 0.34];
      const colB = [0, 1.02, 0.26];
      car.add(rod(colA, colB, 0.04, 0.03, 12), trim);
      car.add(cyl(0.06, 0.04, 14), "rubber.black", { p: [0, 0.82, 0.34] });
      const st = car.part("steering", { p: colB, r: [-0.38 + PI, 0, 0] });
      st.add(torus(0.16, 0.02, 8, 28), "rubber.grip");
      for (let i = 0; i < 3; i++) st.add(cbox(0.015, 0.16, 0.012), trim, { p: [Math.sin(i * TAU / 3) * 0.08, Math.cos(i * TAU / 3) * 0.08, 0], r: [0, 0, -i * TAU / 3] });
      st.add(cyl(0.045, 0.04, 14).rotateX(PI / 2), body, { p: [0, 0, -0.02] });
      st.mark("wheel", [0, 0.16, 0], [0, 0, 0]);
      const py = 1;
      const pz = -0.78;
      car.add(cyl(0.07, 0.1, 14), "metal.dark", { p: [0, py - 0.06, pz] });
      car.add(rod([0, py, pz], [0, 2.38, pz], 0.025, 0.02, 8), "metal.steel");
      car.add(rbox(0.08, 0.3, 0.04, 0.01), "paint.accent", { p: [0, 1.5, pz - 0.022] });
      for (let i = 0; i < 5; i++) car.add(torus(0.032, 8e-3, 4, 10).rotateX(PI / 2), "metal.dark", { p: [0, 2.21 + i * 0.035, pz] });
      car.add(rod([0, 2.36, pz], [0, 2.48, pz], 0.018, 0.018, 8), "metal.steel");
      car.add(cbox(0.16, 0.03, 0.04, 6e-3), "metal.dark", { p: [0, 2.49, pz] });
      for (const sx of [1, -1]) car.add(cbox(0.012, 0.09, 0.05, 3e-3), "metal.dark", { p: [sx * 0.075, 2.53, pz] });
      car.add(cyl(0.012, 0.18, 8).rotateZ(PI / 2), "metal.steel", { p: [0.09, 2.56, pz] });
      const top = [0, 2.62, pz];
      car.add(cbox(0.36, 0.04, 0.09, 0.012), "metal.copper", { p: [0, 2.6, pz] });
      for (const sx of [1, -1]) car.add(cbox(0.06, 0.03, 0.09, 0.01), "metal.copper", { p: [sx * 0.2, 2.6 - 0.012, pz], r: [0, 0, sx * 0.35] });
      for (let i = 0; i < 5; i++) car.add(cbox(0.012, 0.025, 0.012), "metal.brass", { p: [-0.12 + i * 0.06, 2.632, pz] });
      car.mark("poleTop", [0, 2.645, pz]);
      const sp = car.part("spark", { p: top });
      sp.add(sphere(0.07, 10, 8), "glow.warm", { p: [0, 0.04, 0] });
      for (let i = 0; i < 9; i++) {
        const a = i / 9 * TAU;
        const len = 0.24 + i % 3 * 0.1;
        const tilt = 0.5 + i % 2 * 0.35;
        const dir = [Math.cos(a) * Math.sin(tilt), Math.cos(tilt), Math.sin(a) * Math.sin(tilt)];
        const mid = [dir[0] * len * 0.5 + Math.sin(a) * 0.03, 0.04 + dir[1] * len * 0.5, dir[2] * len * 0.5 - Math.cos(a) * 0.03];
        const end = [dir[0] * len, 0.04 + dir[1] * len, dir[2] * len];
        sp.add(rod([0, 0.04, 0], mid, 0.012, 8e-3, 4), i % 2 ? "glow.hot" : "glow.interact");
        sp.add(rod(mid, end, 8e-3, 3e-3, 4), i % 2 ? "glow.hot" : "glow.interact");
      }
    }
  },
  coasterCar: {
    desc: `Roller-coaster car, 2.4 m (2 rows x 2 seats) clamped onto a 1 m gauge pair of tubular rails by road, guide and upstop wheels, plus snap-together track (variant track, params.piece straight | curve | lift | loop | drop). Restraints: shoulder (over-the-shoulder harnesses, part restraint0..3) or lapBar (one bar per row). The car's "rail" anchor and the track's start / end anchors sit on the rail centre line (+Z = travel); track rails are 1.0 m above y = 0 on flat pieces. States restraint 0 open .. 1 closed, wheelSpin`,
    category: "vehicles",
    tags: ["roller coaster", "rollercoaster", "coaster", "ride", "theme park", "track", "loop", "lift hill", "amusement"],
    variants: ["shoulder", "lapBar", "track"],
    slots: { body: "paint.primary", accent: "paint.accent", seat: "plastic.dark", rail: "paint.secondary", support: "paint.white" },
    anchors: ["seat0", "seat1", "seat2", "seat3", "front", "rail", "start", "end"],
    params: { piece: "track variant: 'straight' (4 m) | 'curve' (90 deg, r 6 m, banked) | 'lift' (8 m, +4 m, chain) | 'loop' (9 m vertical loop) | 'drop' (8 m, -4 m)", turn: "curve: 'left' (default) or 'right'" },
    budget: "large",
    states: {
      restraint: {
        desc: "restraints 0 open (raised) .. 1 closed",
        default: 1,
        range: [0, 1],
        apply: (obj, v) => {
          const k = 1 - clamp(Number(v), 0, 1);
          for (const n of names("restraint", 4)) hingePart(obj, n, "x", -1.1 * k);
          for (const n of names("lapBar", 2)) hingePart(obj, n, "x", 1 * k);
        }
      },
      wheelSpin: { desc: "road wheel roll angle (radians)", default: 0, apply: (obj, v) => spinParts(obj, names("wheel", 4), "x", Number(v)) }
    },
    gallery: {
      open: { state: { restraint: 0 } },
      lapBar: { variant: "lapBar", slots: { body: "paint.secondary" } },
      straight: { variant: "track" },
      curve: { variant: "track", params: { piece: "curve" } },
      lift: { variant: "track", params: { piece: "lift" } },
      loop: { variant: "track", params: { piece: "loop" } },
      drop: { variant: "track", params: { piece: "drop" } }
    },
    build(c) {
      const b = c.b;
      const railL = c.m("rail");
      if (c.variant === "track") {
        coasterTrack(b, c.param("piece", "straight"), c.param("turn", "left") === "right" ? -1 : 1, railL, c.m("support"));
        return;
      }
      const body = c.m("body");
      const accent = c.m("accent");
      const accentL = "paint.accent";
      const seatL = c.m("seat");
      const RY = 0.2;
      const gx = 0.5;
      b.mark("rail", [0, RY, 0]);
      let wi = 0;
      for (const z of [0.75, -0.75])
        for (const sx of [1, -1]) {
          const x = sx * gx;
          const yoke = b.at({ p: [x, 0, z] });
          const rw = 0.16;
          const cs = [[0, -0.22], [0.28, -0.22], [0.28, 0.42], [-0.06, 0.42], [-0.06, 0.35], [0.21, 0.35], [0.21, -0.16], [0, -0.16]];
          const csx = cs.map(([px, py]) => [sx * px, py]);
          yoke.add(extrude(polyShape(sx > 0 ? csx : csx.reverse()), 0.16, { bevel: 0.012 }), "metal.steel", { p: [0, RY, 0] });
          const w = yoke.part(`wheel${wi++}`, { p: [0, RY + 0.06 + rw, 0] });
          w.add(cyl(rw, 0.1, 20).translate(0, -0.05, 0).rotateZ(PI / 2), "plastic.white");
          w.add(cyl(rw * 0.55, 0.11, 14).translate(0, -0.055, 0).rotateZ(PI / 2), accentL);
          w.add(cyl(0.03, 0.2, 8).translate(0, -0.1, 0).rotateZ(PI / 2 * -sx), "metal.dark", { p: [sx * 0.1, 0, 0] });
          yoke.add(cyl(0.07, 0.07, 14).translate(0, -0.035, 0).rotateZ(PI / 2), "plastic.white", { p: [0, RY - 0.06 - 0.07, 0] });
          yoke.add(cyl(0.035, 0.07, 10).translate(0, -0.035, 0).rotateZ(PI / 2), accentL, { p: [0, RY - 0.13, 0] });
          yoke.add(cyl(0.07, 0.07, 14).translate(0, -0.035, 0), "plastic.white", { p: [sx * (0.06 + 0.07), RY, 0] });
          yoke.add(rod([0, RY - 0.13, 0], [sx * 0.22, RY - 0.13, 0], 0.02, 0.02, 6), "metal.dark");
        }
      for (const z of [0.75, -0.75]) b.add(rod([-gx - 0.2, RY + 0.36, z], [gx + 0.2, RY + 0.36, z], 0.055, 0.055, 12), "metal.dark");
      for (const sx of [1, -1]) b.add(rbox(0.1, 0.08, 1.8, 0.02), "metal.dark", { p: [sx * (gx + 0.1), RY + 0.4, 0] });
      b.add(rbox(1.1, 0.1, 2, 0.03), "metal.dark", { p: [0, RY + 0.42, 0] });
      b.add(rod([0, RY + 0.35, -1], [0, RY + 0.35, -1.25], 0.04, 0.04, 8), "metal.dark");
      const prof = polyShape([[-1.15, 0], [0.8, 0], [1.08, 0.08], [1.26, 0.22], [1.24, 0.34], [1, 0.44], [0.55, 0.47], [-1.1, 0.45], [-1.2, 0.3]]);
      const taper = (xl) => xl < 0.5 ? 1 : 1 - 0.42 * ((xl - 0.5) / 0.76) ** 2;
      b.add(
        extrude(prof, 1.2, { bevel: 0.06, bevelSegs: 3, steps: 1, warp: (v) => {
          v.z *= taper(v.x);
        } }).rotateY(-PI / 2),
        body,
        { p: [0, RY + 0.42, 0] }
      );
      for (const sx of [1, -1]) {
        b.add(rbox(0.08, 0.32, 1.9, 0.04), body, { p: [sx * 0.62, RY + 0.98, -0.12] });
        b.add(rbox(0.1, 0.06, 1.74, 0.03), accent, { p: [sx * 0.62, RY + 1.14, -0.12] });
        const flash = [[sx * 0.665, RY + 0.52, -1.12], [sx * 0.665, RY + 0.56, -0.4], [sx * 0.665, RY + 0.66, 0.3], [sx * 0.6, RY + 0.72, 0.8], [sx * 0.55, RY + 0.74, 0.98]];
        b.add(sweep(flash, (t) => [0.012, lerp(0.035, 0.07, Math.sin(PI * t))], { seg: 24, radial: 6, up: [1, 0, 0] }), accent);
        b.add(cyl(0.11, 0.012, 18).rotateZ(-PI / 2 * sx), "paint.white", { p: [sx * 0.66, RY + 0.68, -0.55] });
        b.add(cyl(0.075, 0.014, 18).rotateZ(-PI / 2 * sx), accent, { p: [sx * 0.66, RY + 0.68, -0.55] });
      }
      b.add(ellipsoid(0.12, 0.08, 0.04, 12, 8), "glow.warm", { p: [0.4, RY + 0.68, 1.2] });
      b.add(ellipsoid(0.12, 0.08, 0.04, 12, 8), "glow.warm", { p: [-0.4, RY + 0.68, 1.2] });
      const shoulder = c.variant !== "lapBar";
      const rows = [0.4, -0.6];
      let si = 0;
      rows.forEach((z, row) => {
        const fy = RY + 0.87;
        for (const sx of [1, -1]) {
          const x = sx * 0.28;
          b.add(rbox(0.48, 0.1, 0.5, 0.04), "plastic.dark", { p: [x, fy + 0.04, z] });
          b.add(rbox(0.38, 0.08, 0.44, 0.035), seatL, { p: [x, fy + 0.12, z + 0.01] });
          for (const bx of [-1, 1]) b.add(rbox(0.06, 0.12, 0.44, 0.03), seatL, { p: [x + bx * 0.2, fy + 0.14, z + 0.01] });
          const bh = shoulder ? 0.85 : 0.62;
          const back = b.at({ p: [x, fy + 0.06, z - 0.28], r: [-0.12, 0, 0] });
          back.add(rbox(0.48, bh, 0.1, 0.04), "plastic.dark", { p: [0, bh / 2, -0.02] });
          back.add(rbox(0.36, bh - 0.16, 0.07, 0.035), seatL, { p: [0, bh / 2 + 0.02, 0.05] });
          for (const bx of [-1, 1]) back.add(rbox(0.07, bh - 0.12, 0.12, 0.03), seatL, { p: [bx * 0.2, bh / 2, 0.05] });
          if (!shoulder) back.add(rbox(0.3, 0.2, 0.12, 0.05), seatL, { p: [0, bh + 0.08, -0.01] });
          if (shoulder) b.add(rbox(0.3, 0.22, 0.14, 0.05), seatL, { p: [x, fy + 0.98, z - 0.34] });
          b.mark(`seat${si}`, [x, fy + 0.14, z]);
          if (shoulder) {
            const r = b.part(`restraint${si}`, { p: [x, fy + 0.98, z - 0.2] });
            const arm = (s) => [[s * 0.12, 0, 0], [s * 0.15, -0.05, 0.14], [s * 0.15, -0.35, 0.2], [s * 0.1, -0.6, 0.22]];
            for (const s of [1, -1]) r.add(sweep(arm(s), (t) => lerp(0.06, 0.052, t), { seg: 10, radial: 8, caps: "round" }), "rubber.black");
            for (const s of [1, -1]) r.add(rbox(0.1, 0.24, 0.1, 0.04), "rubber.black", { p: [s * 0.15, -0.3, 0.21] });
            r.add(rbox(0.36, 0.14, 0.13, 0.05), "rubber.black", { p: [0, -0.62, 0.23] });
            r.add(rbox(0.34, 0.08, 0.16, 0.03), "metal.chrome", { p: [0, 0, 0.02] });
            r.add(cyl(0.03, 0.2, 10), "metal.dark", { p: [0, -0.62, 0.3] });
          }
          si++;
        }
        if (!shoulder) {
          const lb = b.part(`lapBar${row}`, { p: [0, fy + 0.04, z + 0.33] });
          lb.add(rbox(0.16, 0.14, 0.14, 0.03), "metal.dark", { p: [0, 0.02, 0] });
          lb.add(rod([0, 0.04, 0], [0, 0.22, -0.08], 0.03, 0.03, 10), "metal.chrome");
          for (const sx of [1, -1]) lb.add(rod([0, 0.22, -0.08], [sx * 0.24, 0.3, -0.16], 0.022, 0.022, 8), "metal.chrome");
          const pad = [[-0.5, 0.2, -0.14], [-0.4, 0.3, -0.16], [-0.12, 0.34, -0.17], [0.12, 0.34, -0.17], [0.4, 0.3, -0.16], [0.5, 0.2, -0.14]];
          lb.add(sweep(pad, () => [0.06, 0.075], { seg: 20, radial: 10, caps: "round", up: [0, 0, 1] }), "rubber.black");
          lb.add(rbox(0.14, 0.03, 0.03, 0.01), accent, { p: [0, 0.4, -0.17] });
        }
        if (row === 0) b.add(rbox(1.16, 0.3, 0.08, 0.03), body, { p: [0, fy + 0.13, z + 0.42] });
      });
      b.mark("front", [0, RY + 1.65, 0.45]);
      b.mark("start", [0, RY, -1.2]);
      b.mark("end", [0, RY, 1.2]);
    }
  },
  ferrisWheel: {
    desc: 'Ferris wheel: twin steel rims with spokes, cross bars and bracing on a hub carried by two splayed A-frames, 12 gondolas (gondola0..11, each with seatN) that stay upright as the wheel (part "wheel") turns, boarding platform with steps, an operator booth with a control lever and a marquee, rim lights. Variants: big (about 20 m, enclosed cabins) and fair (8 m with open tubs). States rotation (radians), lights',
    category: "buildings",
    tags: ["ferris wheel", "big wheel", "observation wheel", "fair", "fairground", "funfair", "carnival", "ride", "amusement park"],
    variants: ["big", "fair"],
    slots: { frame: "paint.white", gondola: "paint.primary", accent: "paint.accent", platform: "wood.mid" },
    anchors: [...names("gondola", 12), ...names("seat", 12), "platform", "lever"],
    budget: "large",
    states: {
      rotation: {
        desc: "wheel angle in radians (gondolas counter-rotate to stay level)",
        default: 0,
        apply: (obj, v) => {
          const a = Number(v);
          spinParts(obj, ["wheel"], "z", a);
          spinParts(obj, names("gondola", 12), "z", -a);
        }
      },
      lights: {
        desc: "rim and marquee lights on",
        default: true,
        apply: (obj, v) => {
          show(obj, "lightsOn", !!v);
          show(obj, "lightsOff", !v);
        }
      },
      lever: { desc: "operator lever 0 (stop) .. 1 (run)", default: 0, range: [0, 1], apply: (obj, v) => hingePart(obj, "leverArm", "x", 1 * Number(v)) }
    },
    gallery: {
      turned: { state: { rotation: 0.35, lights: false, lever: 1 } },
      fair: { variant: "fair", slots: { gondola: "paint.secondary" } }
    },
    build(c) {
      const b = c.b;
      const big = c.variant !== "fair";
      const frame = c.m("frame");
      const gon = c.m("gondola");
      const accent = c.m("accent");
      const k = big ? 1 : 0.42;
      const R = big ? 8.6 : 3.3;
      const drop = big ? 1.9 : 1.05;
      const Hh = R + drop + (big ? 0.75 : 0.5);
      const zr = big ? 0.8 : 0.42;
      const zl = zr + (big ? 0.7 : 0.35);
      const tube = big ? 0.13 : 0.07;
      const spread = Hh * 0.55;
      for (const sz of [1, -1]) {
        for (const sx of [1, -1]) {
          b.add(rod([0, Hh, sz * zl], [sx * spread, 0, sz * (zl + 0.9 * k)], 0.22 * k + 0.04, 0.3 * k + 0.05, 10), frame);
          b.add(rbox(0.9 * k + 0.2, 0.3, 0.9 * k + 0.2, 0.05), "stone.light", { p: [sx * spread, 0.15, sz * (zl + 0.9 * k)] });
        }
        for (const f of [0.35, 0.65]) {
          const y = Hh * (1 - f);
          b.add(rod([-spread * f, y, sz * (zl + 0.9 * k * f)], [spread * f, y, sz * (zl + 0.9 * k * f)], 0.1 * k + 0.02, 0.1 * k + 0.02, 8), frame);
        }
        b.add(cyl(0.45 * k + 0.08, 0.4 * k + 0.1, 16).rotateX(PI / 2), "metal.dark", { p: [0, Hh, sz * (zl + 0.05)] });
      }
      b.add(cyl(0.22 * k + 0.05, zl * 2 + 0.2, 14).translate(0, -(zl + 0.1), 0).rotateX(PI / 2), "metal.dark", { p: [0, Hh, 0] });
      const w = b.part("wheel", { p: [0, Hh, 0] });
      w.add(cyl(0.6 * k + 0.12, zr * 2 + 0.1, 18).translate(0, -(zr + 0.05), 0).rotateX(PI / 2), frame);
      for (const sz of [1, -1]) {
        const hr = 0.9 * k + 0.16;
        w.add(cyl(hr, 0.08 * k + 0.03, 24).translate(0, -(0.04 * k + 0.015), 0).rotateX(PI / 2), frame, { p: [0, 0, sz * (zr * 0.7)] });
        for (let i = 0; i < 10; i++) {
          const a = i / 10 * TAU;
          w.add(cyl(0.05 * k + 0.015, 0.06 * k + 0.03, 6).rotateX(sz * PI / 2), "metal.dark", { p: [Math.cos(a) * hr * 0.78, Math.sin(a) * hr * 0.78, sz * (zr * 0.7 + 0.03 * k)] });
        }
        w.add(lathe([[0, 0], [hr * 0.5, 0], [hr * 0.46, 0.12 * k + 0.04], [hr * 0.3, 0.22 * k + 0.07], [0, 0.26 * k + 0.08]], 18, 40).rotateX(sz * PI / 2), accent, { p: [0, 0, sz * (zr + 0.05)] });
      }
      const lightsOn = w.part("lightsOn");
      const lightsOff = w.part("lightsOff");
      const n = 12;
      for (const sz of [1, -1]) {
        w.add(torus(R, tube, 6, 72), frame, { p: [0, 0, sz * zr] });
        w.add(torus(R * 0.62, tube * 0.8, 6, 56), frame, { p: [0, 0, sz * zr] });
        for (let i = 0; i < 16; i++) {
          const a = i / 16 * TAU;
          w.add(rod([Math.sin(a) * 0.5 * k, -Math.cos(a) * 0.5 * k, sz * zr * 0.7], [Math.sin(a) * R, -Math.cos(a) * R, sz * zr], tube * 0.45, tube * 0.45, 6), frame);
        }
        for (let i = 0; i < 36; i++) {
          const a0 = i / 36 * TAU;
          const a1 = (i + 1) / 36 * TAU;
          const r0 = i % 2 ? R : R * 0.62;
          const r1 = i % 2 ? R * 0.62 : R;
          w.add(rod([Math.sin(a0) * r0, -Math.cos(a0) * r0, sz * zr], [Math.sin(a1) * r1, -Math.cos(a1) * r1, sz * zr], tube * 0.35, tube * 0.35, 5), frame);
        }
        lightsOn.add(torus(R + tube * 0.4, tube * 0.3, 5, 72), "glow.interact", { p: [0, 0, sz * (zr + tube * 0.9)] });
        lightsOff.add(torus(R + tube * 0.4, tube * 0.3, 5, 72), "plastic.white", { p: [0, 0, sz * (zr + tube * 0.9)] });
        for (let i = 0; i < 24; i++) {
          const a = (i + 0.5) / 24 * TAU;
          const p = [Math.sin(a) * (R + tube * 1.3), -Math.cos(a) * (R + tube * 1.3), sz * zr];
          lightsOn.add(sphere(tube * 0.7, 6, 3), i % 3 ? "glow.warm" : "glow.hot", { p });
          lightsOff.add(sphere(tube * 0.7, 6, 3), "plastic.white", { p });
        }
      }
      for (let i = 0; i < n; i++) {
        const a = i / n * TAU;
        const p = [Math.sin(a) * R, -Math.cos(a) * R, 0];
        w.add(rod([p[0], p[1], -zr - tube], [p[0], p[1], zr + tube], tube * 0.6, tube * 0.6, 8), frame);
        const g = w.part(`gondola${i}`, { p });
        g.add(cyl(tube * 1.2, 0.3 * k + 0.06, 10).translate(0, -(0.15 * k + 0.03), 0).rotateX(PI / 2), "metal.dark");
        const gw = big ? 1.5 : 0.95;
        const gd = big ? 1.3 : 0.8;
        const fy = -drop;
        for (const sx of [1, -1]) g.add(rod([sx * 0.05, 0, 0], [sx * gw * 0.42, fy + (big ? 1.95 : 0.9), 0], 0.035 * k + 0.012, 0.035 * k + 0.012, 6), "metal.dark");
        if (big) {
          g.add(cbox(gw, 0.12, gd, 0.03), gon, { p: [0, fy + 0.06, 0] });
          for (const sz of [1, -1]) g.add(cbox(gw, 0.75, 0.06, 0.03), gon, { p: [0, fy + 0.45, sz * (gd / 2 - 0.03)] });
          for (const sx of [1, -1]) g.add(cbox(0.06, 0.75, gd, 0.03), gon, { p: [sx * (gw / 2 - 0.03), fy + 0.45, 0] });
          for (const sx of [1, -1]) for (const sz of [1, -1]) g.add(cbox(0.06, 1, 0.06, 0.02), "metal.dark", { p: [sx * (gw / 2 - 0.03), fy + 1.3, sz * (gd / 2 - 0.03)] });
          for (const sz of [1, -1]) g.add(cbox(gw - 0.08, 0.95, 0.025, 8e-3), "glass.clear", { p: [0, fy + 1.3, sz * (gd / 2 - 0.03)] });
          for (const sx of [1, -1]) g.add(cbox(0.025, 0.95, gd - 0.08, 8e-3), "glass.clear", { p: [sx * (gw / 2 - 0.03), fy + 1.3, 0] });
          g.add(lathe([[0, 0], [gw * 0.62, 0], [gw * 0.6, 0.08], [gw * 0.42, 0.28], [0.1, 0.4], [0, 0.42]], 8, 40).rotateY(PI / 8).scale(1, 1, 0.68), accent, { p: [0, fy + 1.8, 0] });
          for (const sz of [1, -1]) g.add(cbox(gw - 0.2, 0.08, 0.36, 0.03), "wood.mid", { p: [0, fy + 0.5, sz * 0.38] });
          g.mark(`seat${i}`, [0, fy + 0.55, 0.38]);
        } else {
          g.add(lathe([[0, 0], [gw * 0.5, 0], [gw * 0.56, 0.45], [gw * 0.6, 0.5], [gw * 0.54, 0.52], [gw * 0.5, 0.1], [0, 0.1]], 14, 40), gon, { p: [0, fy, 0] });
          g.add(torus(gw * 0.58, 0.03, 4, 16).rotateX(PI / 2), accent, { p: [0, fy + 0.5, 0] });
          g.add(lathe([[gw * 0.3, 0.1], [gw * 0.5, 0.1], [gw * 0.52, 0.3], [gw * 0.3, 0.3]], 12, 40), "wood.mid", { p: [0, fy, 0] });
          g.add(rod([0, fy + 0.1, 0], [0, fy + 0.88, 0], 0.035, 0.03, 8), "metal.dark");
          g.add(torus(0.12, 0.018, 4, 12).rotateX(PI / 2), accent, { p: [0, fy + 0.42, 0] });
          for (let j = 0; j < 3; j++) g.add(cbox(0.012, 0.012, 0.24), "metal.dark", { p: [0, fy + 0.42, 0], r: [0, j / 3 * PI, 0] });
          g.add(lathe([[0, 0], [gw * 0.6, 0], [gw * 0.55, 0.06], [0.06, 0.24], [0, 0.26]], 12, 40), accent, { p: [0, fy + 0.86, 0] });
          g.mark(`seat${i}`, [0, fy + 0.3, 0]);
        }
      }
      const py = Hh - R - drop - 0.08;
      const pl = c.m("platform");
      const pw = big ? 5 : 2;
      const pd = big ? 3.4 : 2.2;
      b.add(rbox(pw, py, pd, 0.04), "stone.light", { p: [0, py / 2, 0] });
      b.add(rbox(pw + 0.1, 0.08, pd + 0.1, 0.02), pl, { p: [0, py, 0] });
      const steps = Math.max(1, Math.round(py / 0.18));
      for (let i = 0; i < steps; i++) {
        const h = py * (i + 1) / steps;
        b.add(rbox(big ? 2 : 1.2, h, 0.3, 0.02), pl, { p: [0, h / 2, pd / 2 + 0.15 + (steps - 1 - i) * 0.3] });
      }
      for (const sx of [1, -1]) {
        b.add(rod([sx * pw * 0.45, py, -pd / 2 + 0.05], [sx * pw * 0.45, py + 1, -pd / 2 + 0.05], 0.03, 0.03, 6), "metal.dark");
        b.add(rod([sx * pw * 0.45, py + 1, -pd / 2 + 0.05], [sx * pw * 0.45, py + 1, pd / 2 - 0.05], 0.03, 0.03, 6), "metal.dark");
        b.add(rod([sx * pw * 0.45, py, pd / 2 - 0.05], [sx * pw * 0.45, py + 1, pd / 2 - 0.05], 0.03, 0.03, 6), "metal.dark");
      }
      b.mark("platform", [0, py + 0.04, 0.6]);
      const bx = pw / 2 + 1.1;
      const booth = b.at({ p: [bx, 0, pd / 2 + (big ? 1.6 : 1.1)], s: big ? 1 : 0.7 });
      booth.add(rbox(1.8, 0.2, 1.6, 0.03), "stone.light", { p: [0, 0.1, 0] });
      for (const sx of [1, -1]) booth.add(rbox(0.08, 2.2, 1.6, 0.02), gon, { p: [sx * 0.86, 1.3, 0] });
      booth.add(rbox(1.8, 2.2, 0.08, 0.02), gon, { p: [0, 1.3, -0.76] });
      booth.add(rbox(1.8, 1, 0.08, 0.02), gon, { p: [0, 0.7, 0.76] });
      booth.add(rbox(1.7, 1, 0.03, 0.01), "glass.clear", { p: [0, 1.7, 0.76] });
      booth.add(rbox(2.1, 0.14, 1.9, 0.04), accent, { p: [0, 2.45, 0.08] });
      booth.add(rbox(1.2, 0.1, 0.45, 0.03), "plastic.dark", { p: [0, 1.05, 0.5], r: [0.2, 0, 0] });
      booth.add(rbox(1.2, 0.8, 0.4, 0.03), "paint.dark", { p: [0, 0.6, 0.5] });
      booth.add(rbox(0.1, 0.08, 0.1, 0.02), "glow.ok", { p: [-0.3, 1.11, 0.5] });
      booth.add(rbox(0.1, 0.08, 0.1, 0.02), "glow.bad", { p: [-0.1, 1.11, 0.5] });
      const lev = booth.part("leverArm", { p: [0.3, 1.12, 0.5], r: [-0.5, 0, 0] });
      lev.add(rod([0, 0, 0], [0, 0.35, 0], 0.015, 0.015, 8), "metal.chrome");
      lev.add(sphere(0.04, 10, 8), "plastic.primary", { p: [0, 0.36, 0] });
      lev.mark("lever", [0, 0.36, 0], gripRot([0, 1, 0], [0, 0, 1]));
      const my = py + 2.6 * (big ? 1 : 0.8);
      const mz = pd / 2 + 0.1;
      for (const sx of [1, -1]) b.add(rod([sx * pw * 0.42, py, mz], [sx * pw * 0.42, my, mz], 0.06, 0.06, 8), "metal.dark");
      b.add(rbox(pw * 0.92, 0.6 * (big ? 1 : 0.8), 0.12, 0.04), gon, { p: [0, my + 0.2, mz] });
      b.add(rbox(pw * 0.86, 0.4 * (big ? 1 : 0.8), 0.13, 0.03), "paint.white", { p: [0, my + 0.2, mz] });
      const mOn = b.part("lightsOn");
      const mOff = b.part("lightsOff");
      for (let i = 0; i < 14; i++) {
        const x = lerp(-pw * 0.44, pw * 0.44, i / 13);
        for (const y of [my - 0.1, my + 0.5 * (big ? 1 : 0.8)]) {
          mOn.add(sphere(0.05, 6, 4), i % 2 ? "glow.warm" : "glow.hot", { p: [x, y, mz + 0.07] });
          mOff.add(sphere(0.05, 6, 4), "plastic.white", { p: [x, y, mz + 0.07] });
        }
      }
    }
  },
  tractor: {
    desc: 'Farm tractor, 3.5 m: big lugged rear tyres and small steerable front wheels (steerL / steerR pivots, wheel0..3 spin rotation.x), long bonnet with grille and headlights, exhaust stack, fenders, sprung seat, steering wheel (part "steering") and a rear drawbar hitch with 3-point linkage. Variants: classic (red, open, white rims) and modern (green cab tractor with a glazed cab). params.attach none | wagon (hay wagon with bales) | plough (3-furrow mounted plough). States steer -1..1, wheelSpin',
    category: "vehicles",
    tags: ["tractor", "farm", "farming", "harvest", "hay wagon", "plough", "plow", "countryside", "agriculture", "trailer"],
    variants: ["classic", "modern"],
    slots: { body: "paint.primary", rims: "paint.white", tyre: "rubber.black", seat: "plastic.dark" },
    anchors: ["seat", "wheel", "hitch", "eye"],
    params: { attach: "'none' (default) | 'wagon' (hay wagon on the hitch) | 'plough' (3-point plough)" },
    budget: "large",
    states: {
      steer: {
        desc: "front wheel steer -1..1 (left positive)",
        default: 0,
        range: [-1, 1],
        apply: (obj, v) => {
          hingePart(obj, "steerL", "y", 0.5 * Number(v));
          hingePart(obj, "steerR", "y", 0.5 * Number(v));
          hingePart(obj, "steering", "z", -2.5 * Number(v));
        }
      },
      wheelSpin: {
        desc: "roll angle of the rear wheels in radians (front and wagon wheels turn faster by size)",
        default: 0,
        apply: (obj, v) => {
          const a = Number(v);
          spinParts(obj, ["wheel2", "wheel3"], "x", a);
          spinParts(obj, ["wheel0", "wheel1"], "x", a * (0.78 / 0.42));
          spinParts(obj, names("wagonWheel", 4), "x", a * (0.78 / 0.42));
        }
      }
    },
    gallery: {
      modern: { variant: "modern" },
      wagon: { params: { attach: "wagon" } },
      plough: { variant: "modern", params: { attach: "plough" }, state: { steer: 0.5 } }
    },
    build(c) {
      const b = c.b;
      const modern = c.variant === "modern";
      const body = c.m("body", modern ? "paint.secondary" : void 0);
      const rims = c.m("rims", modern ? "paint.accent" : void 0);
      const tyre = c.m("tyre");
      const seat = c.m("seat");
      const rR = 0.78;
      const rF = 0.42;
      const zR = -0.75;
      const zF = 1.2;
      for (const sx of [1, -1]) {
        const st2 = b.part(sx > 0 ? "steerL" : "steerR", { p: [sx * 0.62, rF, zF] });
        roadWheel(st2, { name: sx > 0 ? "wheel0" : "wheel1", at: [0, 0, 0], r: rF, w: 0.22, tyre, rim: rims, side: sx, rimR: 0.6, tread: false });
        st2.add(rbox(0.08, 0.14, 0.14, 0.02), "metal.dark", { p: [-sx * 0.15, 0, 0] });
        roadWheel(b, { name: sx > 0 ? "wheel2" : "wheel3", at: [sx * 0.86, rR, zR], r: rR, w: 0.44, tyre, rim: rims, side: sx, rimR: 0.6, lugs: 8, tread: true });
      }
      b.add(rbox(1.1, 0.14, 0.16, 0.03), "metal.dark", { p: [0, rF + 0.02, zF] });
      b.add(rbox(0.3, 0.3, 0.3, 0.04), "metal.dark", { p: [0, rF + 0.18, zF] });
      b.add(rod([-0.86, rR, zR], [0.86, rR, zR], 0.08, 0.08, 12), "metal.dark");
      b.add(rbox(0.7, 0.75, 1, 0.08), body, { p: [0, rR + 0.05, zR + 0.05] });
      b.add(rbox(0.5, 0.45, 1.6, 0.06), "metal.dark", { p: [0, 0.8, 0.45] });
      b.add(rbox(0.64, 0.6, 1.75, 0.18), body, { p: [0, 1.22, 0.55] });
      b.add(rbox(0.66, 0.06, 1.7, 0.02), modern ? "paint.accent" : "paint.white", { p: [0, 1.08, 0.55] });
      b.add(rbox(0.6, 0.55, 0.06, 0.04), "metal.dark", { p: [0, 1.17, 1.42] });
      for (let i = 0; i < 6; i++) b.add(rbox(0.5, 0.025, 0.02, 6e-3), modern ? "metal.dark" : "metal.chrome", { p: [0, 0.95 + i * 0.08, 1.455] });
      for (const sx of [1, -1]) {
        b.add(cyl(0.07, 0.06, 14).rotateX(PI / 2), "metal.chrome", { p: [sx * 0.26, 1.35, 1.42] });
        b.add(sphere(0.06, 12, 8).scale(1, 1, 0.4), "glow.warm", { p: [sx * 0.26, 1.35, 1.49] });
      }
      const ex = modern ? [0.5, 1.4, -0.05] : [0.18, 1.5, 0.95];
      b.add(cyl(0.06, 0.12, 10), "metal.dark", { p: [ex[0], ex[1] - 0.04, ex[2]] });
      b.add(rod(ex, [ex[0], modern ? 3 : 2.3, ex[2]], 0.045, 0.045, 10), "metal.dark");
      b.add(cyl(0.055, 0.03, 10), "metal.iron", { p: [ex[0], modern ? 3 : 2.3, ex[2]] });
      if (!modern) {
        b.add(rod([-0.18, 1.5, 0.95], [-0.18, 1.85, 0.95], 0.035, 0.035, 8), "metal.dark");
        b.add(cyl(0.08, 0.16, 12), "metal.chrome", { p: [-0.18, 1.82, 0.95] });
      }
      for (const sx of [1, -1]) {
        const sh = polyShape([...Array.from({ length: 13 }, (_, i) => {
          const a = 0.15 + i / 12 * (PI - 0.3);
          return [Math.cos(a) * (rR + 0.12), Math.sin(a) * (rR + 0.12)];
        }), ...Array.from({ length: 13 }, (_, i) => {
          const a = PI - 0.15 - i / 12 * (PI - 0.3);
          return [Math.cos(a) * (rR + 0.06), Math.sin(a) * (rR + 0.06)];
        })]);
        b.add(extrude(sh, 0.54, { bevel: 0.01, bevelSegs: 1 }).rotateY(PI / 2), body, { p: [sx * 0.86, rR, zR] });
        b.add(rbox(0.04, 0.5, 1.1, 0.02), body, { p: [sx * 0.6, rR + 0.4, zR] });
        b.add(rbox(0.3, 0.04, 0.5, 0.01), "metal.dark", { p: [sx * 0.5, 0.5, zR + 0.75] });
      }
      b.add(rod([0, rR + 0.42, zR - 0.1], [0, 1.4, zR - 0.15], 0.04, 0.04, 8), "metal.dark");
      b.add(rbox(0.5, 0.1, 0.45, 0.04), seat, { p: [0, 1.44, zR - 0.15] });
      b.add(rbox(0.5, 0.4, 0.1, 0.04), seat, { p: [0, 1.67, zR - 0.38], r: [-0.2, 0, 0] });
      b.mark("seat", [0, 1.5, zR - 0.12]);
      b.mark("eye", [0, 2.25, zR - 0.05]);
      b.add(rbox(0.7, 0.04, 0.5, 0.01), "metal.dark", { p: [0, rR + 0.43, zR + 0.45] });
      const cA = [0, 1.35, -0.25];
      const cB = [0, 1.75, zR + 0.32];
      b.add(rod(cA, cB, 0.03, 0.03, 10), "metal.dark");
      b.add(rbox(0.4, 0.3, 0.12, 0.04), "metal.dark", { p: [0, 1.4, -0.28] });
      const st = b.part("steering", { p: cB, r: [-0.9 + PI, 0, 0] });
      st.add(torus(0.2, 0.02, 8, 28), "rubber.grip");
      for (let i = 0; i < 3; i++) st.add(cbox(0.015, 0.2, 0.012), "metal.dark", { p: [Math.sin(i * TAU / 3) * 0.1, Math.cos(i * TAU / 3) * 0.1, 0], r: [0, 0, -i * TAU / 3] });
      st.add(cyl(0.04, 0.04, 12).rotateX(PI / 2), "metal.dark");
      st.mark("wheel", [0, 0.2, 0]);
      b.add(rbox(0.12, 0.06, 0.6, 0.02), "metal.dark", { p: [0, 0.48, zR - 0.6] });
      b.add(cyl(0.025, 0.12, 8), "metal.chrome", { p: [0, 0.44, zR - 0.85] });
      b.mark("hitch", [0, 0.5, zR - 0.85]);
      for (const sx of [1, -1]) b.add(rod([sx * 0.25, 0.6, zR - 0.3], [sx * 0.35, 0.45, zR - 0.95], 0.03, 0.03, 6), "metal.dark");
      b.add(rod([0, 1, zR - 0.4], [0, 0.95, zR - 0.95], 0.03, 0.03, 6), "metal.dark");
      if (modern) {
        const cz = zR - 0.05;
        const cw = 1.24;
        const cd = 1.5;
        const y0 = rR + 0.44;
        const y1 = 2.85;
        for (const sx of [1, -1]) for (const sz of [1, -1]) b.add(rbox(0.07, y1 - y0, 0.07, 0.02), "paint.dark", { p: [sx * cw / 2, (y0 + y1) / 2, cz + sz * cd / 2] });
        for (const sx of [1, -1]) b.add(rbox(0.03, y1 - y0 - 0.1, cd, 0.01), "glass.tinted", { p: [sx * cw / 2, (y0 + y1) / 2, cz] });
        for (const sz of [1, -1]) b.add(rbox(cw, y1 - y0 - 0.1, 0.03, 0.01), "glass.tinted", { p: [0, (y0 + y1) / 2 + 0, cz + sz * cd / 2] });
        b.add(rbox(cw + 0.2, 0.16, cd + 0.25, 0.06), "paint.white", { p: [0, y1 + 0.06, cz] });
        b.add(rbox(cw, 0.06, cd, 0.02), "paint.dark", { p: [0, y0 + 0.02, cz] });
        for (const sx of [1, -1]) b.add(rbox(0.12, 0.06, 0.1, 0.02), "glow.warm", { p: [sx * 0.45, y1 + 0.02, cz + cd / 2 + 0.13] });
      }
      const attach = c.param("attach", "none");
      if (attach === "wagon") {
        const wz0 = zR - 1.55;
        const wl = 3.6;
        const wc = wz0 - wl / 2;
        b.add(rod([0, 0.5, zR - 0.85], [0, 0.62, wz0 + 0.2], 0.04, 0.04, 8), "metal.dark");
        b.add(rod([0, 0.62, wz0 + 0.2], [0.5, 0.62, wz0 - 0.2], 0.035, 0.035, 6), "metal.dark");
        b.add(rod([0, 0.62, wz0 + 0.2], [-0.5, 0.62, wz0 - 0.2], 0.035, 0.035, 6), "metal.dark");
        b.add(rbox(1.9, 0.1, wl, 0.02), "wood.mid", { p: [0, 0.92, wc] });
        b.add(rbox(1.2, 0.16, wl - 0.4, 0.03), "metal.dark", { p: [0, 0.79, wc] });
        let wi = 0;
        for (const z of [wz0 - 0.55, wz0 - wl + 0.55]) {
          b.add(rod([-0.85, 0.42, z], [0.85, 0.42, z], 0.04, 0.04, 8), "metal.dark");
          b.add(rbox(0.9, 0.3, 0.12, 0.02), "metal.dark", { p: [0, 0.62, z] });
          for (const sx of [1, -1]) roadWheel(b, { name: `wagonWheel${wi++}`, at: [sx * 0.85, 0.42, z], r: 0.42, w: 0.2, tyre, rim: rims, side: sx });
        }
        for (const sx of [1, -1]) {
          for (let i = 0; i < 5; i++) b.add(rbox(0.05, 0.5, 0.06, 0.01), "wood.dark", { p: [sx * 0.92, 1.2, wz0 - 0.1 - i * ((wl - 0.2) / 4)] });
          for (const y of [1.1, 1.38]) b.add(rbox(0.04, 0.08, wl, 0.01), "wood.mid", { p: [sx * 0.95, y, wc] });
        }
        for (const sz of [1, -1]) b.add(rbox(1.9, 0.9, 0.06, 0.02), "wood.dark", { p: [0, 1.4, wc + sz * (wl / 2 - 0.03)] });
        for (let row = 0; row < 2; row++)
          for (let i = 0; i < 3; i++)
            for (let j = 0; j < 2; j++) {
              if (row === 1 && i === 2) continue;
              const bale = rboxN(0.85, 0.42, 1, 0.06, 2, 1, 2);
              b.add(bale, "straw", { p: [(j ? -1 : 1) * 0.44, 1.18 + row * 0.42, wc + (i - 1) * 1.05 + row * 0.5] });
              b.add(rbox(0.86, 0.02, 0.02, 5e-3), "fabric.primary", { p: [(j ? -1 : 1) * 0.44, 1.18 + row * 0.42 + 0.205, wc + (i - 1) * 1.05 + row * 0.5 + 0.25] });
            }
      } else if (attach === "plough") {
        const pz = zR - 1;
        b.add(rbox(0.9, 0.12, 0.12, 0.03), body, { p: [0, 0.5, pz] });
        b.add(rbox(0.14, 0.12, 2, 0.03), body, { p: [0.3, 0.55, pz - 1], r: [0, 0.35, 0] });
        b.add(rod([0, 0.95, zR - 0.95], [0.1, 0.6, pz - 0.2], 0.03, 0.03, 6), "metal.dark");
        for (let i = 0; i < 3; i++) {
          const t = 0.2 + i * 0.32;
          const x = 0.3 + Math.sin(0.35) * (t - 0.5) * 2;
          const z = pz - 1 + Math.cos(0.35) * (t - 0.5) * 2;
          b.add(rbox(0.06, 0.45, 0.1, 0.02), "metal.dark", { p: [x, 0.32, z] });
          b.add(rbox(0.04, 0.32, 0.5, 0.06), body, { p: [x - 0.08, 0.15, z + 0.1], r: [0.2, -0.6, -0.4] });
          b.add(rbox(0.04, 0.06, 0.32, 0.02), "metal.brushed", { p: [x, 0.03, z + 0.18], r: [0, -0.3, 0] });
        }
      }
    }
  },
  motorbike: {
    desc: 'Two-wheeler on a lean pivot (part "bike" rotates about the ground line) with a steering assembly (part "steer": raked fork, front wheel, bars, headlight). Variants: sport (2 m faired sport bike), cruiser (2.3 m chrome V-twin with a teardrop tank and fenders), scooter (1.8 m moped / delivery scooter with a rear box), kick (1 m kick scooter). States lean -1..1 (positive leans right), steer -1..1, wheelSpin, headlight',
    category: "vehicles",
    tags: ["motorbike", "motorcycle", "bike", "scooter", "moped", "delivery", "courier", "kick scooter", "racing", "cruiser", "two-wheeler"],
    variants: ["sport", "cruiser", "scooter", "kick"],
    slots: { body: "paint.primary", accent: "paint.white", seat: "leather", tyre: "rubber.black", box: "plastic.accent" },
    anchors: ["seat", "gripL", "gripR", "throttle", "box", "eye"],
    budget: "medium",
    states: {
      lean: {
        desc: "lean -1..1 (positive leans right, about 35 deg at 1); a side stand drops on the low side to prop the parked bike",
        default: 0,
        range: [-1, 1],
        apply: (obj, v) => {
          const a = 0.6 * Number(v);
          hingePart(obj, "bike", "z", a);
          const pv = obj.getObjectByName("standPivot")?.position;
          for (const sx of [1, -1]) {
            const o = obj.getObjectByName(sx > 0 ? "standL" : "standR");
            if (!o || !pv) continue;
            const on = Math.abs(a) > 0.05 && sx === -Math.sign(a);
            o.visible = on;
            if (!on) continue;
            const phi = 0.45;
            const px = sx * pv.x;
            const len = (px * Math.sin(a) + pv.y * Math.cos(a)) / Math.cos(phi - Math.abs(a));
            o.rotation.z = sx * phi;
            o.scale.set(1, Math.max(0.2, len / 0.25), 1);
          }
        }
      },
      steer: { desc: "handlebar steer -1..1 (left positive)", default: 0, range: [-1, 1], apply: (obj, v) => hingePart(obj, "steer", "y", 0.55 * Number(v)) },
      wheelSpin: { desc: "wheel roll angle (radians)", default: 0, apply: (obj, v) => spinParts(obj, ["wheelF", "wheelR"], "x", Number(v)) },
      headlight: {
        desc: "headlight on",
        default: true,
        apply: (obj, v) => {
          show(obj, "headlightOn", !!v);
          show(obj, "headlightOff", !v);
        }
      }
    },
    gallery: {
      leaning: { state: { lean: 0.45, steer: -0.3 } },
      cruiser: { variant: "cruiser", slots: { body: "lacquer.black" } },
      scooter: { variant: "scooter", slots: { body: "paint.secondary" } },
      kick: { variant: "kick", state: { steer: 0.4 } }
    },
    build(c) {
      const v = c.variant;
      const bk = c.b.part("bike");
      const body = c.m("body");
      const accent = c.m("accent");
      const seatL = c.m("seat", v === "sport" ? "plastic.dark" : void 0);
      const tyre = c.m("tyre");
      const S = {
        sport: { rF: 0.31, rR: 0.32, wF: 0.12, wR: 0.18, zF: 0.7, zR: -0.7, head: [0, 0.95, 0.42], rake: 0.42, bar: 0.06, barW: 0.34 },
        cruiser: { rF: 0.34, rR: 0.33, wF: 0.12, wR: 0.18, zF: 0.85, zR: -0.8, head: [0, 0.98, 0.42], rake: 0.55, bar: 0.24, barW: 0.42 },
        scooter: { rF: 0.24, rR: 0.24, wF: 0.1, wR: 0.12, zF: 0.62, zR: -0.6, head: [0, 0.9, 0.48], rake: 0.4, bar: 0.18, barW: 0.33 },
        kick: { rF: 0.1, rR: 0.1, wF: 0.04, wR: 0.04, zF: 0.42, zR: -0.42, head: [0, 0.16, 0.36], rake: 0.18, bar: 0.82, barW: 0.24 }
      };
      const s = S[v] ?? S.sport;
      if (v !== "kick") {
        const spy = v === "cruiser" ? 0.28 : 0.3;
        bk.mark("standPivot", [0.15, spy, -0.12]);
        for (const sx of [1, -1]) {
          const sp = bk.part(sx > 0 ? "standL" : "standR", { p: [sx * 0.15, spy, -0.12] });
          sp.add(cyl(0.016, 0.25, 6).translate(0, -0.25, 0), "metal.dark");
          sp.add(cyl(0.035, 0.012, 8).translate(0, -0.25, 0), "metal.dark");
        }
      }
      const wR = bk.part("wheelR", { p: [0, s.rR, s.zR] });
      wheelBody(wR, s.rR, s.wR, tyre, v === "cruiser" ? "metal.chrome" : v === "kick" ? "plastic.white" : "metal.dark", v === "cruiser" ? "spoke" : "disc");
      const h = s.head;
      const Lf = (h[1] - s.rF) / Math.cos(s.rake);
      const zAx = h[2] + Lf * Math.sin(s.rake);
      const off = s.zF - zAx;
      const st = bk.part("steer", { p: h, r: [-s.rake, 0, 0] });
      const fw = st.part("wheelF", { p: [0, -Lf, off] });
      wheelBody(fw, s.rF, s.wF, tyre, v === "cruiser" ? "metal.chrome" : v === "kick" ? "plastic.white" : "metal.dark", v === "cruiser" ? "spoke" : "disc", s.rake);
      const fx = s.wF / 2 + 0.03;
      if (v === "kick") {
        st.add(rod([0, 0, 0], [0, s.bar, 0], 0.018, 0.018, 10), "metal.brushed");
        st.add(rod([fx, -Lf, off], [fx, 0.02, 0], 0.012, 0.012, 6), "metal.brushed");
        st.add(rod([-fx, -Lf, off], [-fx, 0.02, 0], 0.012, 0.012, 6), "metal.brushed");
        st.add(rbox(fx * 2 + 0.03, 0.04, 0.05, 0.01), "metal.brushed", { p: [0, 0.02, 0] });
      } else {
        for (const sx of [1, -1]) st.add(rod([sx * fx, -Lf, off], [sx * fx, 0.12, 0], 0.024, 0.026, 8), v === "scooter" ? "metal.dark" : "metal.chrome");
        st.add(rbox(fx * 2 + 0.06, 0.05, 0.08, 0.02), "metal.dark", { p: [0, 0.1, 0] });
        st.add(rbox(fx * 2 + 0.06, 0.05, 0.08, 0.02), "metal.dark", { p: [0, -0.08, 0] });
        st.add(rod([0, -0.1, 0], [0, s.bar - 0.02, -0.04], 0.022, 0.022, 8), "metal.dark");
        if (v !== "sport") st.add(arcTube(s.rF + 0.04, 0.04, 6, 14, PI * 0.7).scale(1, 1, 1), body, { p: [0, -Lf, off], r: [PI * 0.15 - s.rake, 0, 0] });
      }
      const by = s.bar;
      const bz = v === "cruiser" ? -0.18 : -0.04;
      st.add(sweep([[-s.barW, by + (v === "cruiser" ? 0.08 : 0), bz - 0.05], [-s.barW * 0.4, by, bz], [s.barW * 0.4, by, bz], [s.barW, by + (v === "cruiser" ? 0.08 : 0), bz - 0.05]], 0.012, { seg: 16, radial: 8 }), v === "kick" ? "metal.brushed" : "metal.chrome");
      for (const sx of [1, -1]) {
        const gp = [sx * (s.barW - 0.05), by + (v === "cruiser" ? 0.07 : 0), bz - 0.045];
        st.add(cyl(0.02, 0.12, 10).translate(0, -0.06, 0).rotateZ(PI / 2), "rubber.grip", { p: gp });
        st.mark(sx > 0 ? "gripL" : "gripR", gp, gripRot([sx, 0, 0], [0, 0, 1]));
        if (sx < 0) st.mark("throttle", gp, gripRot([-1, 0, 0], [0, 0, 1]));
        if (v !== "kick" && v !== "sport") {
          st.add(rod([sx * s.barW * 0.6, by, bz], [sx * (s.barW * 0.6 + 0.06), by + 0.14, bz - 0.02], 0.01, 9e-3, 6), "metal.dark");
          st.add(ellipsoid(0.055, 0.038, 0.018, 10, 6), "metal.chrome", { p: [sx * (s.barW * 0.6 + 0.07), by + 0.17, bz - 0.02] });
        }
      }
      const hlHost = v === "sport" ? bk : st;
      const hlOn = hlHost.part("headlightOn");
      const hlOff = hlHost.part("headlightOff");
      const hp = v === "kick" ? [0, s.bar - 0.15, 0.04] : v === "sport" ? [0, 0.88, 0.86] : [0, 0.06, 0.16];
      const hr = v === "kick" ? 0.025 : v === "sport" ? 0.06 : 0.08;
      if (v !== "sport") {
        st.add(cyl(hr * 1.15, hr * 1.2, 14).translate(0, -hr * 1.2, 0).rotateX(PI / 2), v === "cruiser" ? "metal.chrome" : "plastic.dark", { p: [hp[0], hp[1], hp[2]] });
        st.add(rod([0, hp[1], 0], [0, hp[1], hp[2] - hr], 0.02, 0.02, 6), "metal.dark");
      }
      hlOn.add(sphere(hr, 12, 8).scale(1, 1, 0.4), "glow.warm", { p: [hp[0], hp[1], hp[2] + 5e-3] });
      hlOff.add(sphere(hr, 12, 8).scale(1, 1, 0.4), "glass.clear", { p: [hp[0], hp[1], hp[2] + 5e-3] });
      if (v === "sport") {
        const prof = polyShape([
          [0.92, 0.82],
          [0.84, 0.94],
          [0.64, 1.02],
          [0.42, 0.98],
          [0.2, 1.02],
          [0, 0.98],
          [-0.14, 0.92],
          [-0.5, 0.9],
          [-0.74, 0.95],
          [-0.92, 0.98],
          [-0.9, 0.92],
          [-0.62, 0.8],
          [-0.36, 0.74],
          [-0.16, 0.66],
          [0.04, 0.48],
          [0.24, 0.44],
          [0.34, 0.6],
          [0.46, 0.68],
          [0.66, 0.72],
          [0.86, 0.75]
        ]);
        const half = (x, y) => {
          let k = 1;
          if (x > 0.35) k *= 1 - 0.45 * ((x - 0.35) / 0.6) ** 1.5;
          if (x < -0.35) k *= 1 - 0.6 * ((-x - 0.35) / 0.6);
          if (y < 0.6) k *= 0.82 + 0.18 * ((y - 0.34) / 0.26);
          return k;
        };
        bk.add(extrude(prof, 0.24, { bevel: 0.045, bevelSegs: 3, steps: 6, warp: (p) => {
          p.z *= half(p.x, p.y);
        } }).rotateY(-PI / 2), body);
        for (const sx of [1, -1]) {
          bk.add(sweep([[sx * 0.168, 0.62, 0.3], [sx * 0.17, 0.74, 0.05], [sx * 0.15, 0.83, -0.35], [sx * 0.085, 0.93, -0.8]], () => [6e-3, 0.026], { seg: 16, radial: 6, up: [1, 0, 0] }), accent);
        }
        bk.add(ellipsoid(0.15, 0.03, 0.2, 12, 6), "glass.tinted", { p: [0, 1.06, 0.6], r: [0.6, 0, 0] });
        bk.add(rbox(0.25, 0.07, 0.42, 0.035), seatL, { p: [0, 0.965, -0.3], r: [0.04, 0, 0] });
        bk.add(rbox(0.12, 0.04, 0.03, 0.01), "glow.bad", { p: [0, 0.97, -0.96] });
        bk.add(rbox(0.26, 0.16, 0.38, 0.05), "metal.dark", { p: [0, 0.3, 0.02] });
        for (let i = 0; i < 4; i++) bk.add(cbox(0.3, 0.012, 0.12, 4e-3), "metal.brushed", { p: [0, 0.4 + i * 0.03, 0.22], r: [-0.4, 0, 0] });
        for (const sx of [1, -1]) bk.add(cyl(0.07, 0.03, 16).rotateZ(-PI / 2 * sx), "metal.brushed", { p: [sx * 0.13, 0.33, -0.02] });
        for (const sx of [1, -1]) bk.add(rod([sx * 0.11, 0.42, -0.2], [sx * (s.wR / 2 + 0.03), s.rR, s.zR], 0.03, 0.025, 8), "metal.brushed");
        const cxs = s.wR / 2 + 0.045;
        bk.add(cyl(0.05, 0.02, 14).rotateZ(-PI / 2), "metal.dark", { p: [0.13, 0.36, -0.14] });
        bk.add(cyl(0.12, 0.012, 20).rotateZ(-PI / 2), "metal.brushed", { p: [cxs, s.rR, s.zR] });
        const chain = [];
        const ca = Math.atan2(s.rR - 0.36, s.zR + 0.14);
        for (let i = 0; i <= 8; i++) {
          const a = ca + PI / 2 - i / 8 * PI;
          chain.push([cxs + 6e-3, 0.36 + Math.sin(a + PI) * -0.055, -0.14 + Math.cos(a + PI) * -0.055]);
        }
        for (let i = 0; i <= 10; i++) {
          const a = ca - PI / 2 - i / 10 * PI;
          chain.push([cxs + 6e-3, s.rR + Math.sin(a + PI) * -0.125, s.zR + Math.cos(a + PI) * -0.125]);
        }
        bk.add(sweep(chain, 0.012, { seg: 48, radial: 5, closed: true, curve: "centripetal" }), "metal.dark");
        for (const sx of [1, -1]) {
          bk.add(rod([sx * 0.12, 0.42, -0.24], [sx * 0.24, 0.42, -0.26], 0.014, 0.014, 6), "rubber.black");
          bk.add(cbox(0.012, 0.1, 0.16, 4e-3), "metal.brushed", { p: [sx * 0.16, 0.46, -0.27] });
        }
        bk.add(sweep([[-0.08, 0.36, 0.2], [-0.13, 0.26, 0], [-0.15, 0.3, -0.3], [-0.18, 0.5, -0.56]], 0.035, { seg: 14, radial: 8 }), "metal.brushed");
        bk.add(cyl(0.075, 0.34, 14).rotateX(-(PI / 2 - 0.45)), "metal.chrome", { p: [-0.19, 0.47, -0.58] });
        bk.add(cyl(0.05, 0.02, 12).rotateX(-(PI / 2 - 0.45)), "metal.dark", { p: [-0.19, 0.6, -0.88] });
        bk.mark("seat", [0, 1, -0.3]);
        bk.mark("eye", [0, 1.5, -0.15]);
        bk.mark("box", [0, 1, -0.7]);
      } else if (v === "cruiser") {
        bk.add(sweep([[0, 0.9, 0.4], [0, 0.7, 0.2], [0, 0.32, 0.12], [0, 0.26, -0.4], [0, 0.55, -0.62], [0, s.rR + 0.05, s.zR]], 0.03, { seg: 30, radial: 8, curve: "centripetal" }), "metal.dark");
        bk.add(rbox(0.26, 0.24, 0.42, 0.06), "metal.brushed", { p: [0, 0.36, -0.08] });
        for (const [a, z] of [[0.45, 0.04], [-0.45, -0.18]]) {
          const cyl0 = bk.at({ p: [0, 0.48, z], r: [a, 0, 0] });
          cyl0.add(cyl(0.08, 0.26, 14), "metal.chrome");
          for (let i = 0; i < 4; i++) cyl0.add(cyl(0.1, 0.012, 14), "metal.chrome", { p: [0, 0.06 + i * 0.05, 0] });
        }
        bk.add(sweep([[0, 0.84, 0.36], [0, 0.9, 0.12], [0, 0.82, -0.12]], (t) => [0.1 + 0.04 * Math.sin(PI * t), 0.15 + 0.04 * Math.sin(PI * t)], { seg: 12, radial: 14, caps: "round" }), body);
        bk.add(rbox(0.32, 0.1, 0.5, 0.05), seatL, { p: [0, 0.7, -0.38], r: [-0.08, 0, 0] });
        bk.add(rbox(0.3, 0.16, 0.1, 0.04), seatL, { p: [0, 0.78, -0.62] });
        bk.add(arcTube(s.rR + 0.05, 0.05, 6, 16, PI * 0.75), body, { p: [0, s.rR, s.zR], r: [PI * 0.08, 0, 0] });
        for (const sx of [1, -1]) {
          bk.add(rod([sx * 0.11, 0.6, -0.55], [sx * (s.wR / 2 + 0.03), s.rR, s.zR], 0.025, 0.025, 8), "metal.chrome");
          bk.add(rod([sx * 0.1, 0.3, -0.3], [sx * (s.wR / 2 + 0.03), s.rR, s.zR], 0.022, 0.022, 8), "metal.chrome");
        }
        for (const dy of [0, 0.09]) bk.add(sweep([[0.12, 0.4 + dy, 0], [0.17, 0.25 + dy, -0.2], [0.18, 0.25 + dy, -0.6], [0.2, 0.3 + dy, -1.05]], 0.03, { seg: 14, radial: 8 }), "metal.chrome");
        for (const sx of [1, -1]) {
          bk.add(rbox(0.1, 0.02, 0.18, 0.01), "rubber.black", { p: [sx * 0.25, 0.3, 0.32] });
          bk.add(rod([0, 0.3, 0.2], [sx * 0.25, 0.3, 0.3], 0.015, 0.015, 6), "metal.chrome");
        }
        bk.add(rbox(0.12, 0.04, 0.03, 0.01), "glow.bad", { p: [0, s.rR + 0.36, s.zR - 0.2] });
        bk.mark("seat", [0, 0.76, -0.38]);
        bk.mark("eye", [0, 1.3, -0.25]);
        bk.mark("box", [0, 0.85, -0.75]);
      } else if (v === "scooter") {
        bk.add(rbox(0.3, 0.1, 0.6, 0.04), body, { p: [0, 0.28, 0.02] });
        bk.add(sweep([[0, 0.28, 0.3], [0, 0.55, 0.4], [0, 0.85, 0.44]], (t) => [0.06, 0.22 - 0.06 * t], { seg: 10, radial: 12, caps: true, up: [0, 0, 1] }), body);
        bk.add(sweep([[0, 0.35, -0.22], [0, 0.48, -0.45], [0, 0.55, -0.72]], (t) => [0.17 - 0.04 * t, 0.17 + 0.03 * Math.sin(PI * t)], { seg: 12, radial: 14, caps: "round" }), body);
        bk.add(rbox(0.3, 0.1, 0.55, 0.05), seatL, { p: [0, 0.72, -0.45] });
        bk.add(rbox(0.22, 0.2, 0.32, 0.04), "metal.dark", { p: [0.04, 0.25, -0.5] });
        bk.add(rbox(0.12, 0.05, 0.04, 0.01), "glow.bad", { p: [0, 0.6, -0.86] });
        for (const sx of [1, -1]) {
          bk.add(sweep([[sx * 0.17, 0.66, -0.55], [sx * 0.18, 0.76, -0.68], [sx * 0.18, 0.77, -1.08]], 0.016, { seg: 10, radial: 6 }), "metal.dark");
          bk.add(rod([sx * 0.18, 0.77, -1.06], [sx * 0.12, 0.5, -0.82], 0.014, 0.014, 6), "metal.dark");
        }
        for (const z of [-0.74, -0.9, -1.06]) bk.add(rod([-0.18, 0.775, z], [0.18, 0.775, z], 0.012, 0.012, 6), "metal.dark");
        const box = c.m("box");
        bk.add(rbox(0.42, 0.05, 0.4, 0.015), "plastic.dark", { p: [0, 0.81, -0.9] });
        bk.add(rbox(0.4, 0.3, 0.38, 0.05), box, { p: [0, 0.98, -0.9] });
        bk.add(rbox(0.42, 0.08, 0.4, 0.035), box, { p: [0, 1.16, -0.9] });
        bk.add(cbox(0.4, 0.012, 0.386, 3e-3), "plastic.dark", { p: [0, 1.12, -0.9] });
        bk.add(rbox(0.06, 0.05, 0.02, 6e-3), "metal.chrome", { p: [0, 1.11, -0.705] });
        bk.add(rbox(0.3, 0.035, 8e-3, 3e-3), "glow.bad", { p: [0, 0.88, -1.091] });
        bk.add(cyl(0.07, 8e-3, 18).rotateX(PI / 2), "paint.white", { p: [0, 0.99, -0.69] });
        bk.add(cyl(0.045, 0.01, 18).rotateX(PI / 2), "paint.primary", { p: [0, 0.99, -0.69] });
        bk.mark("box", [0, 1.2, -0.9]);
        bk.mark("seat", [0, 0.78, -0.4]);
        bk.mark("eye", [0, 1.35, -0.3]);
      } else {
        bk.add(rbox(0.12, 0.035, 0.72, 0.012), "metal.brushed", { p: [0, 0.12, -0.02] });
        for (const sx of [1, -1]) bk.add(rbox(0.012, 0.045, 0.7, 5e-3), body, { p: [sx * 0.064, 0.12, -0.02] });
        bk.add(rbox(0.11, 6e-3, 0.6, 2e-3), "rubber.grip", { p: [0, 0.14, -0.04] });
        bk.add(cbox(0.03, 3e-3, 0.5, 1e-3), accent, { p: [0, 0.1445, -0.04] });
        bk.add(cbox(0.08, 4e-3, 0.5, 1e-3), "glow.interact", { p: [0, 0.1, -0.02] });
        bk.add(rbox(0.06, 0.06, 0.1, 0.01), "metal.brushed", { p: [0, 0.14, 0.34] });
        bk.add(arcTube(s.rR + 0.012, 0.01, 4, 10, PI * 0.6), body, { p: [0, s.rR, s.zR], r: [0.4, 0, 0] });
        for (const sx of [1, -1]) bk.add(rod([sx * 0.04, 0.11, -0.36], [sx * 0.04, s.rR, s.zR], 8e-3, 8e-3, 6), "metal.brushed");
        bk.add(rod([0.05, 0.1, -0.1], [0.12, 0.01, -0.2], 5e-3, 5e-3, 6), "metal.dark");
        bk.mark("seat", [0, 0.146, -0.05]);
        bk.mark("eye", [0, 1.6, -0.1]);
        bk.mark("box", [0, 0.146, -0.25]);
        st.add(rbox(0.05, 0.12, 0.05, 0.01), body, { p: [0, s.bar - 0.08, 0] });
      }
    }
  },
  bus: {
    desc: "Bus with a boxy body, big windows, folding front and middle doors on the kerb side (-X), destination sign (params.sign, state sign), driver seat and wheel at front left, rows of seats (seat0..N) and four wheels (wheel0..3). Variants: city (12 m low-floor), school (yellow 11 m conventional with a hood, black rub rails and a stop arm), double (double-decker, 11 m x 4.4 m) and mini (7 m minibus with a sliding middle door). States doorF, doorM 0..1, wheelSpin, sign (text)",
    category: "vehicles",
    tags: ["bus", "city bus", "school bus", "double decker", "minibus", "coach", "transit", "passengers", "traffic", "public transport"],
    variants: ["city", "school", "double", "mini"],
    slots: { body: "paint.secondary", trim: "paint.white", glass: "glass.tinted", seat: "fabric.dark", tyre: "rubber.black" },
    anchors: ["driver", "doorF", "doorM", "seat0", "seat1", "seat2", "seat3", "wheel0", "wheel1", "wheel2", "wheel3"],
    params: { sign: "destination sign text (default per variant)" },
    budget: "large",
    states: {
      doorF: { desc: "front door open 0..1", default: 0, range: [0, 1], apply: (obj, v) => poseLeaves(obj, ["doorFA", "doorFB"], clamp(Number(v), 0, 1), true) },
      doorM: { desc: "middle door open 0..1 (minibus: sliding)", default: 0, range: [0, 1], apply: (obj, v, api) => poseLeaves(obj, ["doorMA", "doorMB"], clamp(Number(v), 0, 1), api.variant !== "mini") },
      wheelSpin: { desc: "wheel roll angle (radians)", default: 0, apply: (obj, v) => spinParts(obj, names("wheel", 4), "x", Number(v)) },
      sign: { desc: "destination sign text", default: "", apply: (obj, v) => {
        if (String(v)) setLabel(obj, String(v), "signLabel");
      } }
    },
    gallery: {
      open: { state: { doorF: 1, doorM: 1 } },
      school: { variant: "school" },
      double: { variant: "double", slots: { body: "lacquer.red" } },
      mini: { variant: "mini", state: { doorM: 1 } }
    },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const school = v === "school";
      const dbl = v === "double";
      const mini = v === "mini";
      const body = c.m("body", school ? "paint.accent" : dbl ? "lacquer.red" : mini ? "paint.white" : void 0);
      const trim = c.m("trim", school ? "paint.dark" : mini ? "paint.secondary" : void 0);
      const glass = c.m("glass");
      const tyre = c.m("tyre");
      const seatL = c.m("seat");
      const Ltot = mini ? 7 : school ? 11 : dbl ? 11 : 12;
      const hood = school ? 1.5 : 0;
      const L = Ltot - hood;
      const zc = -hood / 2;
      const W = mini ? 2.2 : 2.55;
      const r = mini ? 0.38 : 0.5;
      const y0 = mini ? 0.45 : school ? 0.75 : 0.35;
      const H = mini ? 2.45 : dbl ? 4.05 : school ? 2.4 : 2.85;
      const zF = school ? Ltot / 2 - 1 : Ltot / 2 - (mini ? 1.1 : 2.6);
      const zR = -Ltot / 2 + (mini ? 1.4 : 3);
      const winA = y0 + (mini ? 0.75 : school ? 0.75 : 0.95);
      const winB = y0 + H - (mini ? 0.4 : school ? 0.35 : 0.45);
      const bands = dbl ? [[y0 + 0.9, y0 + 1.85], [y0 + 2.45, y0 + 3.6]] : [[winA, winB]];
      const dF = school ? [L / 2 - 1.05, L / 2 - 0.15] : [L / 2 - (mini ? 1.7 : 1.25), L / 2 - (mini ? 0.95 : 0.2)];
      const dM = mini ? [-0.6, 0.6] : [-0.9 - (dbl ? 0.6 : 0), 0.4 - (dbl ? 0.6 : 0)];
      const doors = [
        { side: -1, z0: dF[0], z1: dF[1], name: "doorF", style: "fold" },
        { side: -1, z0: dM[0], z1: dM[1], name: "doorM", style: mini ? "slide" : "fold" }
      ];
      const panesFor = (a, e, step) => {
        const out = [];
        const n = Math.max(1, Math.round((e - a) / step));
        const w = (e - a) / n;
        for (let i = 0; i < n; i++) out.push([a + i * w + 0.05, a + (i + 1) * w - 0.05]);
        return out;
      };
      const pane0 = panesFor(-L / 2 + 0.3, L / 2 - 0.25, mini ? 1 : 1.3);
      const panes = bands.map((_, j) => j === 0 ? pane0 : [[-L / 2 + 0.25, -L / 2 + 1.25], ...panesFor(-L / 2 + 1.35, L / 2 - 0.3, 0.95)]);
      const arch = (z) => ({ z0: z - zc - r - 0.12, z1: z - zc + r + 0.12, top: r * 2 + 0.12 });
      boxBody(b, {
        L,
        W,
        y0,
        H,
        z: zc,
        bands,
        panes,
        doors,
        doorTop: dbl ? y0 + 2.1 : winB,
        arches: [arch(zF), arch(zR)],
        front: school ? [winA, winB] : dbl ? [y0 + 0.75, y0 + 3.65] : [y0 + 0.6, winB],
        rear: [bands[bands.length - 1][0], bands[bands.length - 1][1]],
        endMargin: 0.12,
        body,
        lower: body,
        glass,
        roof: mini || school ? body : trim,
        roofR: 0.15
      });
      if (dbl) {
        b.add(rbox(W, 0.6, 0.07, 0.02), body, { p: [0, y0 + 2.2, Ltot / 2 - 0.025] });
        b.add(rbox(W + 0.01, 0.12, L - 0.1, 0.02), trim, { p: [0, y0 + 2.2, zc] });
        b.add(cbox(1, 0.12, 0.7, 0.02), "metal.brushed", { p: [-W / 2 + 0.55, y0 - 0.02, -Ltot / 2 + 0.38] });
        b.add(rod([-W / 2 + 0.06, y0 + 0.1, -Ltot / 2 - 0.02], [-W / 2 + 0.06, y0 + 2.1, -Ltot / 2 - 0.02], 0.025, 0.025, 8), "metal.chrome");
        for (const z of [-Ltot / 2 + 0.6, -Ltot / 2 + 1.25]) b.add(cbox(0.02, 0.04, 0.04, 6e-3), "metal.chrome", { p: [-W / 2 - 0.01, y0 + 1.6, z] });
      }
      const roofY = y0 + H;
      for (const sx of [1, -1]) b.add(cbox(0.04, 0.05, L - 0.2, 0.01), trim, { p: [sx * (W / 2 - 0.05), roofY - 0.04, zc] });
      for (const z of [-L / 3, 0, L / 3]) {
        b.add(cbox(0.75, 0.06, 0.75, 0.02), "plastic.grey", { p: [0, roofY + 0.02, zc + z] });
        b.add(cbox(0.6, 0.03, 0.6, 0.01), "glass.tinted", { p: [0, roofY + 0.055, zc + z] });
      }
      if (!dbl && !school) {
        const az = zc + (mini ? -0.9 : L / 2 - 2.6);
        const aw = mini ? 1.2 : 1.7;
        const al = mini ? 1.4 : 2.6;
        b.add(rbox(aw, 0.26, al, 0.1), "plastic.white", { p: [0, roofY + 0.13, az] });
        for (const sx of [1, -1]) for (let i = 0; i < (mini ? 3 : 5); i++) b.add(cbox(0.02, 0.14, al * 0.12, 4e-3), "plastic.dark", { p: [sx * (aw / 2 + 6e-3), roofY + 0.13, az - al * 0.36 + i * al * 0.18] });
        for (const dz of [-al / 4, al / 4]) {
          b.add(cyl(0.22, 0.03, 16), "plastic.dark", { p: [0, roofY + 0.255, az + dz] });
          b.add(cyl(0.18, 0.02, 16), "metal.dark", { p: [0, roofY + 0.27, az + dz] });
        }
      }
      for (const sx of [1, -1]) {
        for (const [z0, z1] of solids(-Ltot / 2 + 0.1, Ltot / 2 - hood - 0.1, sx < 0 ? [[zc + dF[0], zc + dF[1]], [zc + dM[0], zc + dM[1]], [zF - r - 0.12, zF + r + 0.12], [zR - r - 0.12, zR + r + 0.12]] : [[zF - r - 0.12, zF + r + 0.12], [zR - r - 0.12, zR + r + 0.12]]))
          for (const y of school ? [y0 + 0.25, y0 + 0.55] : [winA - 0.18]) b.add(rbox(0.03, school ? 0.06 : 0.14, z1 - z0, 0.01), trim, { p: [sx * (W / 2 + 0.01), y, (z0 + z1) / 2] });
      }
      for (const sz of [1, -1]) {
        const bh = school ? 0.34 : 0.25;
        const by = school ? y0 + 0.02 : y0 + 0.08;
        b.add(rbox(W + 0.08, bh, 0.2, 0.05), "plastic.dark", { p: [0, by, sz * (Ltot / 2 + 0.05)] });
        for (const sx of [1, -1]) b.add(rbox(0.12, bh, 0.5, 0.04), "plastic.dark", { p: [sx * (W / 2 + 0.01), by, sz * (Ltot / 2 - 0.18)] });
        if (school) b.add(rbox(W - 0.2, 0.05, 0.02, 0.01), "paint.accent", { p: [0, by + 0.06, sz * (Ltot / 2 + 0.155)] });
      }
      if (school) {
        const hz = Ltot / 2 - hood / 2;
        b.add(rbox(2, 1, hood + 0.1, 0.18), body, { p: [0, y0 + 0.55, hz] });
        b.add(rbox(1, 0.7, 0.05, 0.03), "metal.chrome", { p: [0, y0 + 0.55, Ltot / 2 + 0.01] });
        for (let i = 0; i < 6; i++) b.add(rbox(0.9, 0.03, 0.02, 6e-3), "paint.dark", { p: [0, y0 + 0.3 + i * 0.1, Ltot / 2 + 0.04] });
        for (const sx of [1, -1]) {
          b.add(arcTube(r + 0.08, 0.06, 6, 16, PI), body, { p: [sx * 1, r, zF] });
          b.add(cyl(0.1, 0.06, 14).rotateX(PI / 2), "metal.chrome", { p: [sx * 0.75, y0 + 0.75, Ltot / 2 - 0.02] });
          b.add(sphere(0.085, 12, 8).scale(1, 1, 0.4), "glow.warm", { p: [sx * 0.75, y0 + 0.75, Ltot / 2 + 0.04] });
          for (const y of [y0 + H - 0.2]) for (const sz of [1, -1]) b.add(sphere(0.08, 10, 6).scale(1, 1, 0.5), sz > 0 ? "glow.hot" : "glow.bad", { p: [sx * 0.8, y, sz * (sz > 0 ? L / 2 - hood / 2 + 0.03 : Ltot / 2 + 0.03)] });
        }
        const arm = b.at({ p: [W / 2 + 0.05, winA - 0.05, L / 2 - hood / 2 - 1.5] });
        const oct = (rr) => polyShape(Array.from({ length: 8 }, (_, i) => [Math.cos(PI / 8 + i * PI / 4) * rr, Math.sin(PI / 8 + i * PI / 4) * rr]));
        arm.add(extrude(oct(0.25), 0.02, { bevel: 4e-3 }).rotateY(PI / 2), "paint.white", { p: [0.02, 0, 0.32] });
        arm.add(extrude(oct(0.22), 0.02, { bevel: 3e-3 }).rotateY(PI / 2), "food.cherry", { p: [0.035, 0, 0.32] });
        labelPlate(arm.at({ p: [0.047, 0, 0.32], r: [0, PI / 2, 0] }), { w: 0.34, h: 0.12, text: "STOP", bg: "#c8202a", fg: "#ffffff", plate: false, name: "stopLabel" });
        for (const dy of [0.17, -0.17]) arm.add(sphere(0.035, 10, 6).scale(0.5, 1, 1), "glow.bad", { p: [0.05, dy, 0.32] });
        arm.add(rbox(0.05, 0.12, 0.12, 0.01), "paint.dark", { p: [0, 0, 0.05] });
        arm.add(rbox(0.026, 0.05, 0.16, 0.01), "paint.dark", { p: [0.01, 0, 0.14] });
      } else {
        for (const sx of [1, -1]) {
          b.add(rbox(0.32, 0.14, 0.06, 0.03), "glow.warm", { p: [sx * (W / 2 - 0.3), y0 + 0.4, Ltot / 2 + 5e-3] });
          b.add(rbox(0.14, 0.3, 0.06, 0.03), "glow.bad", { p: [sx * (W / 2 - 0.2), y0 + 0.6, -Ltot / 2 - 5e-3] });
          b.add(rod([sx * (W / 2 - 0.1), winB - 0.05, Ltot / 2 - 0.1], [sx * (W / 2 + 0.25), winB, Ltot / 2 + 0.25], 0.015, 0.015, 6), "plastic.dark");
          b.add(rbox(0.06, 0.3, 0.16, 0.03), "plastic.dark", { p: [sx * (W / 2 + 0.26), winB - 0.15, Ltot / 2 + 0.26] });
        }
      }
      const signY = dbl ? y0 + 2.3 : school ? winB + 0.17 : winB + 0.22;
      const sign = labelPlate(b.at({ p: [0, signY, (school ? L / 2 - hood / 2 : Ltot / 2) + 0.02] }), { w: W * 0.62, h: 0.24, text: c.param("sign", school ? "SCHOOL BUS" : dbl ? "11  CITY CENTRE" : mini ? "SHUTTLE" : "42  DOWNTOWN"), bg: "#1e1f24", fg: "#ffb84a", plate: "plastic.dark", name: "signLabel" });
      void sign;
      [zF, zR].forEach((z, i) => {
        for (const sx of [1, -1]) roadWheel(b, { name: `wheel${i * 2 + (sx > 0 ? 0 : 1)}`, at: [sx * (W / 2 - 0.2), r, z], r, w: 0.3, tyre, rim: "metal.steel", side: sx, rimR: 0.55, lugs: 8 });
        b.add(rod([-(W / 2 - 0.35), r, z], [W / 2 - 0.35, r, z], 0.06, 0.06, 8), "metal.dark");
      });
      const fz = school ? L / 2 - hood / 2 - 0.9 : Ltot / 2 - 0.9;
      const dashZ = (school ? L / 2 - hood / 2 : Ltot / 2) - 0.35;
      b.add(rbox(W - 0.2, 0.7, 0.4, 0.04), "plastic.dark", { p: [0, y0 + 0.45, dashZ] });
      b.add(rbox(0.5, 0.1, 0.5, 0.03), seatL, { p: [W / 2 - 0.55, y0 + 0.55, fz] });
      b.add(rbox(0.5, 0.6, 0.1, 0.03), seatL, { p: [W / 2 - 0.55, y0 + 0.9, fz - 0.25], r: [-0.12, 0, 0] });
      b.add(rbox(0.4, 0.45, 0.4, 0.03), "metal.dark", { p: [W / 2 - 0.55, y0 + 0.28, fz] });
      b.add(torus(0.24, 0.022, 6, 24), "rubber.grip", { p: [W / 2 - 0.55, y0 + 1, dashZ - 0.25], r: [-1.1, 0, 0] });
      b.add(rod([W / 2 - 0.55, y0 + 0.7, dashZ - 0.1], [W / 2 - 0.55, y0 + 0.98, dashZ - 0.24], 0.03, 0.03, 8), "metal.dark");
      b.mark("driver", [W / 2 - 0.55, y0 + 1.25, fz + 0.05]);
      b.mark("doorF", [-W / 2 - 0.5, 0, zc + (dF[0] + dF[1]) / 2]);
      b.mark("doorM", [-W / 2 - 0.5, 0, zc + (dM[0] + dM[1]) / 2]);
      const marks = [];
      const deck = (fy, zA, zB) => {
        for (let z = zB; z >= zA; z -= 0.8)
          for (const sx of [1, -1]) {
            if (sx < 0 && fy < y0 + 1 && (z > zc + dM[0] - 0.4 && z < zc + dM[1] + 0.3 || z > zc + dF[0] - 0.3)) continue;
            if (Math.abs(z - zF) < r + 0.2 || Math.abs(z - zR) < r + 0.2) continue;
            const x = sx * (W / 2 - 0.5);
            b.add(cbox(0.85, 0.1, 0.42, 0.02), seatL, { p: [x, fy + 0.45, z] });
            b.add(cbox(0.85, 0.55, 0.08, 0.02), seatL, { p: [x, fy + 0.72, z - 0.22] });
            b.add(cbox(0.08, 0.42, 0.08, 0.01), "metal.dark", { p: [x, fy + 0.2, z] });
            marks.push([x + 0.2, fy + 0.5, z], [x - 0.2, fy + 0.5, z]);
          }
      };
      deck(y0 + 0.1, -Ltot / 2 + 0.7, fz - 0.9);
      if (dbl) {
        b.add(rbox(W - 0.1, 0.08, L - 0.1, 0.02), "plastic.dark", { p: [0, y0 + 2.2, zc] });
        deck(y0 + 2.24, -Ltot / 2 + 1.6, Ltot / 2 - 0.6);
        for (let i = 0; i < 7; i++) b.add(cbox(0.7, 0.08, 0.3, 0.01), "metal.dark", { p: [-W / 2 + 0.45, y0 + 0.35 + i * 0.28, -Ltot / 2 + 0.6 + i * 0.12] });
      }
      marks.forEach((p, i) => b.mark(`seat${i}`, p));
    }
  },
  truck: {
    desc: "Road truck with a cab (driver at front left, hinged doors doorL +X / doorR -X), chassis rails and wheels (wheel0..N). Variants: box (7 m box truck with a roll-up rear door), pickup (5.6 m with an open bed and a drop tailgate), taxi (4.7 m yellow sedan cab with a TAXI roof sign and a meter), garbage (8.5 m cab-over refuse truck with a lifting rear tailgate and bin-lifting arms holding a wheelie bin) and flatbed (7.5 m with a timber deck, headboard and fold-down ramps). States doors, rearDoor 0..1, wheelSpin, roofLight, arms (garbage)",
    category: "vehicles",
    tags: ["truck", "lorry", "van", "box truck", "delivery", "pickup", "taxi", "cab", "garbage truck", "refuse", "recycling", "flatbed", "traffic"],
    variants: ["box", "pickup", "taxi", "garbage", "flatbed"],
    slots: { body: "paint.white", accent: "paint.secondary", glass: "glass.tinted", tyre: "rubber.black", seat: "fabric.dark" },
    anchors: ["driver", "cargo", "rearDoor", "doorL", "doorR"],
    budget: "large",
    states: {
      doors: {
        desc: "cab doors open 0..1",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          poseLeaves(obj, ["doorL", "doorR"], clamp(Number(v), 0, 1), false);
          for (const n of ["taxiDoorL", "taxiDoorR"]) {
            const o = obj.getObjectByName(n);
            if (o) hingePart(obj, n, "y", -Math.sign(o.position.x) * 1.1 * clamp(Number(v), 0, 1));
          }
        }
      },
      rearDoor: {
        desc: "rear door 0..1: box roll-up door, pickup tailgate, garbage tailgate, flatbed ramps",
        default: 0,
        range: [0, 1],
        apply: (obj, v, api) => {
          const k = clamp(Number(v), 0, 1);
          if (api.variant === "box") {
            const d = obj.getObjectByName("rearDoorPanel");
            if (d) d.scale.y = 1 - 0.93 * k;
          } else if (api.variant === "pickup") hingePart(obj, "rearDoorPanel", "x", -1.5 * k);
          else if (api.variant === "garbage") hingePart(obj, "rearDoorPanel", "x", -1.1 * k);
          else if (api.variant === "flatbed") for (const n of ["rampL", "rampR"]) hingePart(obj, n, "x", -2.75 * k);
        }
      },
      wheelSpin: { desc: "wheel roll angle (radians)", default: 0, apply: (obj, v) => spinParts(obj, names("wheel", 6), "x", Number(v)) },
      roofLight: {
        desc: "roof light on (taxi sign, beacons, marker lights)",
        default: true,
        apply: (obj, v) => {
          show(obj, "roofOn", !!v);
          show(obj, "roofOff", !v);
        }
      },
      arms: { desc: "garbage truck bin arms 0 (bin on the ground) .. 1 (tipping into the hopper)", default: 0, range: [0, 1], apply: (obj, v) => hingePart(obj, "arms", "x", -2.3 * clamp(Number(v), 0, 1)) }
    },
    gallery: {
      open: { state: { doors: 1, rearDoor: 1 } },
      pickup: { variant: "pickup", slots: { body: "paint.primary" }, state: { rearDoor: 1 } },
      taxi: { variant: "taxi", state: { doors: 1 } },
      garbage: { variant: "garbage", state: { arms: 0.6 } },
      flatbed: { variant: "flatbed", slots: { body: "paint.secondary" }, state: { rearDoor: 1 } }
    },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const glass = c.m("glass");
      const tyre = c.m("tyre");
      const seatL = c.m("seat");
      const accent = c.m("accent");
      const roofOn = b.part("roofOn");
      const roofOff = b.part("roofOff");
      const wheels = (list, r2, x, w = 0.3) => {
        let i = 0;
        for (const [z] of list) {
          for (const sx of [1, -1]) roadWheel(b, { name: `wheel${i++}`, at: [sx * x, r2, z], r: r2, w, tyre, rim: v === "taxi" ? "metal.chrome" : "metal.steel", side: sx, rimR: 0.58, lugs: v === "taxi" ? 5 : 8 });
          b.add(rod([-(x - 0.1), r2, z], [x - 0.1, r2, z], 0.05, 0.05, 8), "metal.dark");
        }
      };
      if (v === "taxi") {
        const body2 = c.m("body", "paint.accent");
        const zf = 1.35;
        const zr = -1.4;
        const r2 = 0.33;
        const prof = [[-2.35, 0.3], [zr - 0.45, 0.3]];
        for (let i = 0; i <= 8; i++) {
          const a = PI - i / 8 * PI;
          prof.push([zr + Math.cos(a) * 0.45, r2 + Math.sin(a) * 0.45 - 0]);
        }
        prof.push([zf - 0.45, 0.3]);
        for (let i = 0; i <= 8; i++) {
          const a = PI - i / 8 * PI;
          prof.push([zf + Math.cos(a) * 0.45, r2 + Math.sin(a) * 0.45]);
        }
        prof.push([2.3, 0.3], [2.38, 0.55], [2.3, 0.8], [1.3, 0.92], [-1.6, 0.95], [-2.3, 0.9], [-2.4, 0.6]);
        b.add(extrude(polyShape(prof), 1.7, { bevel: 0.05, bevelSegs: 2 }).rotateY(-PI / 2), body2);
        b.add(rbox(1.5, 0.3, 4, 0.05), "plastic.dark", { p: [0, 0.32, 0] });
        const gh = [[1.25, 0], [0.4, 0.5], [-1, 0.5], [-1.65, 0]];
        b.add(extrude(polyShape(gh), 1.5, { bevel: 0.03, bevelSegs: 1 }).rotateY(-PI / 2), glass, { p: [0, 0.93, 0] });
        b.add(rbox(1.5, 0.06, 1.42, 0.03), body2, { p: [0, 1.45, -0.3] });
        for (const sx of [1, -1]) {
          b.add(rod([sx * 0.74, 0.95, 1.22], [sx * 0.7, 1.43, 0.42], 0.035, 0.035, 6), body2);
          b.add(rod([sx * 0.74, 0.95, -1.62], [sx * 0.7, 1.43, -0.98], 0.04, 0.04, 6), body2);
          b.add(rod([sx * 0.74, 0.95, -0.25], [sx * 0.72, 1.43, -0.25], 0.035, 0.035, 6), body2);
          const d = b.part(sx > 0 ? "taxiDoorL" : "taxiDoorR", { p: [sx * 0.87, 0.35, 1.05] });
          d.add(rbox(0.03, 0.55, 1.15, 0.02), body2, { p: [0, 0.3, -0.58] });
          d.add(rbox(0.04, 0.03, 0.14, 0.01), "metal.chrome", { p: [sx * 0.01, 0.5, -1] });
          b.add(rbox(0.03, 0.55, 1, 0.02), body2, { p: [sx * 0.865, 0.65, -0.72] });
          b.add(rbox(0.03, 0.08, 4.2, 0.02), "paint.dark", { p: [sx * 0.88, 0.62, 0] });
          for (let i = 0; i < 16; i++) b.add(rbox(0.02, 0.06, 0.12, 5e-3), i % 2 ? "paint.dark" : "paint.white", { p: [sx * 0.895, 0.62, -1.9 + i * 0.25] });
          b.add(rbox(0.3, 0.12, 0.04, 0.02), "glow.warm", { p: [sx * 0.6, 0.66, 2.35] });
          b.add(rbox(0.25, 0.1, 0.04, 0.02), "glow.bad", { p: [sx * 0.6, 0.72, -2.38] });
          b.add(rbox(0.05, 0.1, 0.16, 0.02), body2, { p: [sx * 0.88, 1, 1] });
        }
        for (const sz of [1, -1]) b.add(rbox(1.78, 0.18, 0.12, 0.05), "plastic.dark", { p: [0, 0.38, sz * 2.36] });
        b.add(rbox(1, 0.15, 0.04, 0.02), "plastic.dark", { p: [0, 0.5, 2.38] });
        wheels([[zf, 0], [zr, 0]], r2, 0.75, 0.22);
        b.add(rbox(0.6, 0.04, 0.2, 0.01), "plastic.dark", { p: [0, 1.5, -0.25] });
        roofOn.add(rbox(0.55, 0.2, 0.18, 0.04), "glow.warm", { p: [0, 1.62, -0.25] });
        roofOff.add(rbox(0.55, 0.2, 0.18, 0.04), "paint.accent", { p: [0, 1.62, -0.25] });
        for (const sz of [1, -1]) labelPlate(b.at({ p: [0, 1.62, -0.25 + sz * 0.093], r: [0, sz > 0 ? 0 : PI, 0] }), { w: 0.42, h: 0.12, text: "TAXI", bg: "#f5c84a", fg: "#1e1f24", plate: false });
        b.add(rbox(1.5, 0.25, 0.4, 0.04), "plastic.dark", { p: [0, 0.95, 0.75] });
        b.add(rbox(0.2, 0.08, 0.12, 0.02), "plastic.dark", { p: [0, 1.12, 0.65] });
        b.add(rbox(0.15, 0.04, 0.01, 5e-3), "glow.bad", { p: [0, 1.13, 0.59] });
        for (const sx of [1, -1]) {
          b.add(rbox(0.5, 0.1, 0.5, 0.03), seatL, { p: [sx * 0.38, 0.6, 0.1] });
          b.add(rbox(0.5, 0.55, 0.1, 0.03), seatL, { p: [sx * 0.38, 0.9, -0.15], r: [-0.15, 0, 0] });
        }
        b.add(rbox(1.3, 0.1, 0.5, 0.03), seatL, { p: [0, 0.6, -0.85] });
        b.add(torus(0.18, 0.02, 6, 20), "rubber.grip", { p: [0.38, 1, 0.5], r: [-1.1, 0, 0] });
        b.mark("driver", [0.38, 1.2, 0.15]);
        b.mark("cargo", [0, 0.75, -1.9]);
        b.mark("rearDoor", [0, 0.85, -2.3]);
        b.mark("doorL", [1.2, 0, 0.5]);
        b.mark("doorR", [-1.2, 0, 0.5]);
        return;
      }
      const body = c.m("body", v === "garbage" ? "paint.secondary" : v === "pickup" ? "paint.primary" : void 0);
      const W = v === "pickup" ? 2 : 2.45;
      const L = v === "pickup" ? 5.6 : v === "garbage" ? 8.5 : v === "flatbed" ? 7.5 : 7;
      const flat = v === "garbage";
      const cy0 = v === "pickup" ? 0.75 : flat ? 1.2 : 1.05;
      const cH = v === "pickup" ? 1.15 : flat ? 1.7 : 1.55;
      const hoodL = v === "pickup" ? 1.6 : flat ? 0 : 0.95;
      const cabL = v === "pickup" ? 1.75 : flat ? 1.7 : 1.8;
      const zCab = L / 2 - hoodL - cabL / 2;
      const band = [cy0 + cH * 0.48, cy0 + cH - 0.12];
      const r = v === "pickup" ? 0.4 : 0.5;
      const zF = v === "pickup" ? L / 2 - 0.95 : flat ? L / 2 - 1.1 : L / 2 - 0.75;
      boxBody(b, {
        L: cabL,
        W,
        y0: cy0,
        H: cH,
        z: zCab,
        bands: [band],
        panes: [[[-cabL / 2 + 0.1, -cabL / 2 + 0.35]]],
        doors: [
          { side: 1, z0: -cabL / 2 + 0.45, z1: cabL / 2 - 0.12, name: "doorL", style: "hinge" },
          { side: -1, z0: -cabL / 2 + 0.45, z1: cabL / 2 - 0.12, name: "doorR", style: "hinge" }
        ],
        doorTop: band[1],
        front: flat ? [cy0 + 0.35, band[1]] : [band[0] - 0.05, band[1]],
        rear: [band[0] + 0.05, band[1] - 0.05],
        endMargin: 0.1,
        body,
        glass,
        roofR: 0.1
      });
      b.mark("doorL", [W / 2 + 0.6, 0, zCab + 0.2]);
      b.mark("doorR", [-W / 2 - 0.6, 0, zCab + 0.2]);
      for (const sx of [1, -1]) {
        if (cy0 > 0.9) b.add(rbox(0.25, 0.05, 0.5, 0.01), "metal.brushed", { p: [sx * (W / 2 - 0.05), cy0 - 0.45, zCab + 0.3] });
        b.add(rod([sx * (W / 2), band[1] - 0.1, zCab + cabL / 2 - 0.15], [sx * (W / 2 + 0.22), band[1] - 0.05, zCab + cabL / 2 - 0.1], 0.015, 0.015, 6), "plastic.dark");
        b.add(rbox(0.05, 0.32, 0.14, 0.02), "plastic.dark", { p: [sx * (W / 2 + 0.24), band[1] - 0.2, zCab + cabL / 2 - 0.1] });
        b.add(rbox(0.5, 0.1, 0.5, 0.03), seatL, { p: [sx * 0.45, cy0 + 0.5, zCab - 0.2] });
        b.add(rbox(0.5, 0.6, 0.1, 0.03), seatL, { p: [sx * 0.45, cy0 + 0.85, zCab - 0.47], r: [-0.12, 0, 0] });
        b.add(rbox(0.4, 0.4, 0.4, 0.03), "plastic.dark", { p: [sx * 0.45, cy0 + 0.25, zCab - 0.2] });
      }
      b.add(rbox(W - 0.15, 0.4, 0.45, 0.04), "plastic.dark", { p: [0, cy0 + 0.6, zCab + cabL / 2 - 0.3] });
      b.add(rod([0.45, cy0 + 0.7, zCab + cabL / 2 - 0.4], [0.45, cy0 + 0.92, zCab + cabL / 2 - 0.62], 0.025, 0.025, 8), "metal.dark");
      b.add(torus(0.2, 0.022, 6, 22), "rubber.grip", { p: [0.45, cy0 + 0.94, zCab + cabL / 2 - 0.64], r: [-1, 0, 0] });
      b.mark("driver", [0.45, cy0 + 1.25, zCab - 0.15]);
      const zFront = L / 2;
      if (hoodL > 0) {
        const hy0 = cy0 - 0.1;
        const hy1 = v === "pickup" ? cy0 + 0.55 : cy0 + 0.7;
        b.add(rbox(W - 0.06, hy1 - hy0, hoodL + 0.05, 0.08), body, { p: [0, (hy0 + hy1) / 2, zFront - hoodL / 2] });
        b.add(rbox(W * 0.6, (hy1 - hy0) * 0.6, 0.05, 0.02), "metal.chrome", { p: [0, (hy0 + hy1) / 2, zFront + 0.01] });
        for (let i = 0; i < 4; i++) b.add(rbox(W * 0.56, 0.03, 0.02, 6e-3), "paint.dark", { p: [0, hy0 + (hy1 - hy0) * (0.3 + i * 0.13), zFront + 0.04] });
        for (const sx of [1, -1]) {
          b.add(rbox(0.28, 0.14, 0.04, 0.02), "glow.warm", { p: [sx * (W / 2 - 0.25), hy1 - 0.15, zFront + 0] });
          b.add(arcTube(r + 0.06, 0.06, 6, 16, PI), body, { p: [sx * (W / 2 - 0.12), r, zF] });
        }
        b.add(rbox(W + 0.05, 0.22, 0.16, 0.04), "plastic.dark", { p: [0, hy0, zFront + 0.03] });
      } else {
        for (const sx of [1, -1]) {
          b.add(rbox(0.3, 0.16, 0.04, 0.02), "glow.warm", { p: [sx * (W / 2 - 0.3), cy0 + 0.15, zFront] });
          b.add(arcTube(r + 0.06, 0.06, 6, 16, PI), "plastic.dark", { p: [sx * (W / 2 - 0.15), r, zF] });
        }
        b.add(rbox(W + 0.05, 0.3, 0.16, 0.04), "plastic.dark", { p: [0, cy0 - 0.12, zFront + 0.02] });
        b.add(rbox(W * 0.5, 0.25, 0.04, 0.02), "paint.dark", { p: [0, cy0 + 0.25, zFront + 5e-3] });
      }
      const railTop = v === "pickup" ? 0.7 : 0.98;
      for (const sx of [1, -1]) b.add(rbox(0.12, 0.24, L - 0.6, 0.02), "metal.dark", { p: [sx * 0.45, railTop - 0.12, -0.2] });
      const roofY = cy0 + cH;
      for (const sx of [-1, 0, 1]) {
        const look = v === "garbage" ? "glow.hot" : "glow.hot";
        roofOn.add(sphere(v === "garbage" ? 0.09 : 0.04, 10, 6).scale(1, v === "garbage" ? 1.2 : 0.7, 1), look, { p: [sx * (v === "garbage" ? 0.7 : 0.35), roofY + 0.03, zCab + cabL / 2 - 0.12] });
        roofOff.add(sphere(v === "garbage" ? 0.09 : 0.04, 10, 6).scale(1, v === "garbage" ? 1.2 : 0.7, 1), "glass.amber", { p: [sx * (v === "garbage" ? 0.7 : 0.35), roofY + 0.03, zCab + cabL / 2 - 0.12] });
      }
      const zBack = -L / 2;
      const zB0 = zCab - cabL / 2 - 0.1;
      if (v === "box") {
        const y0 = 1.05;
        const y1 = 3.55;
        const bl = zB0 - zBack;
        const bz = (zB0 + zBack) / 2;
        b.add(rbox(W + 0.05, 0.12, bl, 0.02), "metal.dark", { p: [0, y0, bz] });
        for (const sx of [1, -1]) b.add(rbox(0.06, y1 - y0, bl, 0.02), body, { p: [sx * (W / 2 - 0.03 + 0.03), (y0 + y1) / 2, bz] });
        b.add(rbox(W + 0.06, 0.08, bl, 0.03), body, { p: [0, y1, bz] });
        b.add(rbox(W + 0.06, y1 - y0, 0.06, 0.02), body, { p: [0, (y0 + y1) / 2, zB0 - 0.03] });
        for (const sx of [1, -1]) b.add(rbox(0.12, y1 - y0, 0.1, 0.02), "metal.brushed", { p: [sx * (W / 2 - 0.02), (y0 + y1) / 2, zBack + 0.05] });
        b.add(rbox(W + 0.06, 0.2, 0.1, 0.02), "metal.brushed", { p: [0, y1 - 0.1, zBack + 0.05] });
        b.add(rbox(W + 0.06, 0.2, 0.12, 0.02), "metal.dark", { p: [0, y0 - 0.1, zBack + 0.06] });
        const dh = y1 - y0 - 0.25;
        const door = b.part("rearDoorPanel", { p: [0, y0 + 0.06 + dh, zBack + 0.03] });
        door.add(rbox(W - 0.2, dh, 0.04, 0.01), "metal.brushed", { p: [0, -dh / 2, 0] });
        for (let i = 1; i < 9; i++) door.add(rbox(W - 0.22, 0.02, 0.05, 5e-3), "metal.steel", { p: [0, -i * (dh / 9), 0] });
        door.add(rbox(0.3, 0.05, 0.06, 0.02), "metal.dark", { p: [0, 0.15 - dh, -0.02] });
        door.mark("rearDoor", [0, 0.15 - dh, -0.06], [0, PI, 0]);
        for (const sx of [1, -1]) b.add(rbox(0.02, 0.5, bl - 0.6, 0.01), accent, { p: [sx * (W / 2 + 0.035), y0 + 0.9, bz] });
        b.mark("cargo", [0, y0 + 0.07, bz]);
        wheels([[zF, 0], [-L / 2 + 1.5, 0]], r, W / 2 - 0.2);
        b.add(rbox(W + 0.02, 0.1, 0.12, 0.02), "glow.bad", { p: [0, y0 - 0.25, zBack + 0.08] });
      } else if (v === "pickup") {
        const y0 = 0.82;
        const y1 = 1.35;
        const bz = (zB0 + zBack) / 2;
        const bl = zB0 - zBack;
        b.add(rbox(W - 0.04, 0.08, bl, 0.02), "paint.dark", { p: [0, y0, bz] });
        for (const sx of [1, -1]) b.add(rbox(0.07, y1 - y0 + 0.4, bl, 0.03), body, { p: [sx * (W / 2 - 0.035), (y0 + y1 - 0.4) / 2, bz] });
        b.add(rbox(W, y1 - y0, 0.06, 0.02), body, { p: [0, (y0 + y1) / 2, zB0 - 0.03] });
        const tg = b.part("rearDoorPanel", { p: [0, y0 - 0.02, zBack + 0.04] });
        tg.add(rbox(W - 0.16, y1 - y0, 0.06, 0.02), body, { p: [0, (y1 - y0) / 2, 0] });
        tg.add(rbox(0.25, 0.05, 0.03, 0.01), "plastic.dark", { p: [0, y1 - y0 - 0.1, -0.04] });
        tg.mark("rearDoor", [0, y1 - y0 - 0.1, -0.08], [0, PI, 0]);
        b.add(rbox(W, 0.18, 0.12, 0.04), "metal.chrome", { p: [0, 0.55, zBack - 0.02] });
        for (const sx of [1, -1]) {
          b.add(rbox(0.06, 0.24, 0.05, 0.02), "glow.bad", { p: [sx * (W / 2 - 0.035), y1 - 0.25, zBack + 0.02] });
          b.add(arcTube(r + 0.06, 0.06, 6, 16, PI), body, { p: [sx * (W / 2 - 0.05), r, -L / 2 + 1] });
        }
        b.mark("cargo", [0, y0 + 0.04, bz]);
        wheels([[zF, 0], [-L / 2 + 1, 0]], r, W / 2 - 0.15, 0.28);
      } else if (v === "flatbed") {
        const y0 = 1.05;
        const bz = (zB0 + zBack) / 2;
        const bl = zB0 - zBack;
        b.add(rbox(W, 0.12, bl, 0.02), "wood.mid", { p: [0, y0 + 0.06, bz] });
        for (let i = 0; i < 9; i++) b.add(rbox(W + 0.01, 5e-3, 0.01, 2e-3), "wood.dark", { p: [0, y0 + 0.121, zBack + (i + 0.5) * (bl / 9)] });
        for (const sx of [1, -1]) {
          b.add(rbox(0.08, 0.18, bl, 0.02), body, { p: [sx * (W / 2 - 0.04), y0 - 0.02, bz] });
          for (let i = 0; i < 5; i++) b.add(rbox(0.06, 0.12, 0.08, 0.01), "metal.dark", { p: [sx * (W / 2 + 0.01), y0 + 0.02, zBack + 0.4 + i * ((bl - 0.8) / 4)] });
        }
        b.add(rbox(W, 1.1, 0.08, 0.02), "metal.dark", { p: [0, y0 + 0.65, zB0 - 0.05] });
        for (let i = 0; i < 5; i++) b.add(rbox(0.05, 1.1, 0.1, 0.01), "metal.brushed", { p: [-W / 2 + 0.2 + i * ((W - 0.4) / 4), y0 + 0.65, zB0 - 0.06] });
        for (const sx of [1, -1]) {
          const rp = b.part(sx > 0 ? "rampL" : "rampR", { p: [sx * 0.6, y0 + 0.12, zBack + 0.03] });
          rp.add(rbox(0.4, 1, 0.04, 0.01), "metal.brushed", { p: [0, 0.5, 0] });
          for (let i = 0; i < 6; i++) rp.add(rbox(0.38, 0.02, 0.05, 4e-3), "metal.steel", { p: [0, 0.1 + i * 0.16, -0.02] });
        }
        b.mark("rearDoor", [0, y0 + 0.2, zBack - 0.05], [0, PI, 0]);
        b.mark("cargo", [0, y0 + 0.13, bz]);
        b.add(rbox(W, 0.1, 0.1, 0.02), "glow.bad", { p: [0, y0 - 0.2, zBack + 0.05] });
        wheels([[zF, 0], [-L / 2 + 1.4, 0], [-L / 2 + 2.4, 0]], r, W / 2 - 0.2);
      } else {
        const y0 = 1.05;
        const y1 = 3.35;
        const zA = zB0;
        const zT = zBack + 0.75;
        const bz = (zA + zT) / 2;
        b.add(rbox(W, y1 - y0, zA - zT, 0.25), body, { p: [0, (y0 + y1) / 2, bz] });
        for (const sx of [1, -1]) b.add(rbox(0.02, 0.35, zA - zT - 0.6, 0.01), accent === body ? "paint.white" : "paint.white", { p: [sx * (W / 2 + 5e-3), y0 + 0.9, bz] });
        for (const sx of [1, -1]) b.add(rbox(0.1, 0.1, zA - zT - 0.4, 0.03), "metal.brushed", { p: [sx * (W / 2 - 0.3), y1 + 0.02, bz] });
        const tg = b.part("rearDoorPanel", { p: [0, y1 - 0.15, zT] });
        tg.add(rbox(W - 0.05, y1 - y0 - 0.1, 0.75, 0.2), body, { p: [0, -(y1 - y0 - 0.1) / 2, -0.37] });
        tg.add(rbox(W - 0.5, 0.7, 0.05, 0.03), "metal.dark", { p: [0, -(y1 - y0) + 0.65, -0.76] });
        tg.add(rbox(W - 0.4, 0.12, 0.08, 0.02), "glow.hot", { p: [0, -0.25, -0.75] });
        tg.mark("rearDoor", [0, -(y1 - y0) + 0.65, -0.8], [0, PI, 0]);
        b.mark("cargo", [0, y0 + 0.9, zT - 0.35]);
        const arms = b.part("arms", { p: [0, y0 + 0.2, zBack - 0.05] });
        for (const sx of [1, -1]) {
          arms.add(rbox(0.08, 0.08, 0.5, 0.02), "metal.dark", { p: [sx * 0.35, 0, -0.25] });
          arms.add(rbox(0.08, 0.5, 0.08, 0.02), "metal.dark", { p: [sx * 0.35, -0.25, -0.5] });
          b.add(cyl(0.07, 0.1, 10).translate(0, -0.05, 0).rotateZ(PI / 2), "metal.dark", { p: [sx * 0.35, y0 + 0.2, zBack - 0.05] });
        }
        arms.add(rbox(0.8, 0.08, 0.08, 0.02), "metal.dark", { p: [0, -0.5, -0.5] });
        b.add(rbox(1, 0.12, 0.1, 0.03), "metal.dark", { p: [0, y0 + 0.2, zBack + 0.02] });
        const bin = arms.at({ p: [0, -0.5, -0.82] });
        bin.add(rbox(0.6, 0.95, 0.62, 0.05), "plastic.secondary", { p: [0, -0.15, -0] });
        bin.add(rbox(0.66, 0.05, 0.7, 0.02), "plastic.dark", { p: [0, 0.35, -0] });
        bin.add(rbox(0.6, 0.06, 0.06, 0.02), "plastic.dark", { p: [0, 0.25, 0.32] });
        for (const sx of [1, -1]) bin.add(cyl(0.1, 0.06, 12).translate(0, -0.03, 0).rotateZ(PI / 2), "rubber.black", { p: [sx * 0.27, -0.55, 0.22] });
        wheels([[zF, 0], [-L / 2 + 2.2, 0], [-L / 2 + 3.3, 0]], r, W / 2 - 0.2);
      }
    }
  },
  sailboat: {
    desc: 'Small boat on a heel pivot (part "boat" rolls about the waterline), bow +Z and y = 0 the waterline. Variants: dinghy (4.5 m sailing dinghy: mast, boom with mainsail, jib, sheets, centreboard, rudder and tiller), catamaran (5 m twin hulls, trampoline, big rig), motorboat (5.6 m rescue speedboat: centre console with wheel and throttle, outboard engine, light bar) and rowing (8 m racing single scull with a sliding seat, riggers, oarlocks and sculls). States trim (boom / jib angle -1..1), heel -1..1, throttle -1..1 (motorboat lever), steer -1..1 (tiller / wheel and outboard), stroke 0..1 (rowing seat and oars)',
    category: "vehicles",
    tags: ["sailboat", "dinghy", "catamaran", "boat", "sailing", "regatta", "speedboat", "rescue boat", "lifeguard", "rowing", "scull", "motorboat"],
    variants: ["dinghy", "catamaran", "motorboat", "rowing"],
    slots: { hull: "paint.white", deck: "wood.light", sail: "cotton", accent: "paint.primary", trim: "wood.mid" },
    anchors: ["seat", "tiller", "sheet", "bow", "stern"],
    budget: "large",
    ao: false,
    states: {
      trim: {
        desc: "sail trim -1..1: boom angle to port (+) / starboard (-), jib follows",
        default: 0.25,
        range: [-1, 1],
        apply: (obj, v) => {
          hingePart(obj, "boom", "y", -1.1 * Number(v));
          hingePart(obj, "jib", "y", -0.5 * Number(v));
        }
      },
      heel: { desc: "heel -1..1 (about 25 deg at 1, positive rolls to starboard)", default: 0, range: [-1, 1], apply: (obj, v) => hingePart(obj, "boat", "z", 0.45 * Number(v)) },
      throttle: { desc: "motorboat throttle lever -1 (reverse) .. 1 (full ahead)", default: 0, range: [-1, 1], apply: (obj, v) => hingePart(obj, "throttleLever", "x", 0.7 * Number(v)) },
      steer: {
        desc: "steering -1..1 (tiller, helm wheel and outboard)",
        default: 0,
        range: [-1, 1],
        apply: (obj, v) => {
          hingePart(obj, "rudder", "y", -0.5 * Number(v));
          hingePart(obj, "helm", "z", -2 * Number(v));
          hingePart(obj, "outboard", "y", -0.45 * Number(v));
        }
      },
      stroke: {
        desc: "rowing stroke 0 (catch: seat forward, blades aft) .. 1 (finish)",
        default: 0.5,
        range: [0, 1],
        apply: (obj, v) => {
          const k = clamp(Number(v), 0, 1);
          slidePart(obj, "slideSeat", "z", 0.32 - 0.64 * k);
          hingePart(obj, "oarL", "y", -0.7 + 1.4 * k);
          hingePart(obj, "oarR", "y", 0.7 - 1.4 * k);
        }
      }
    },
    gallery: {
      reaching: { state: { trim: 0.9, heel: 0.4, steer: 0.4 } },
      catamaran: { variant: "catamaran", slots: { accent: "paint.secondary" } },
      motorboat: { variant: "motorboat", state: { throttle: 1, steer: -0.5 } },
      rowing: { variant: "rowing", state: { stroke: 0.2 } }
    },
    build(c) {
      const v = c.variant;
      const boat = c.b.part("boat");
      const hullL = c.m("hull");
      const deck = c.m("deck");
      const sail = c.m("sail");
      const accent = c.m("accent");
      const trim = c.m("trim");
      const rig = (mz, deckY, mastH, boomL, jibTack, scale) => {
        const top = deckY + mastH;
        boat.add(rod([0, deckY - 0.1, mz], [0, top, mz], 0.045 * scale, 0.03 * scale, 10), "metal.brushed");
        boat.add(rod([0, top - 0.05, mz], [0, deckY + 0.02, jibTack], 6e-3, 6e-3, 4), "metal.dark");
        for (const sx of [1, -1]) boat.add(rod([0, top * 0.78 + deckY * 0.22, mz], [sx * 0.75 * scale, deckY + 0.03, mz - 0.35 * scale], 6e-3, 6e-3, 4), "metal.dark");
        const gy = deckY + 0.85 * scale;
        const boom = boat.part("boom", { p: [0, gy, mz] });
        boom.add(rod([0, 0, 0.03], [0, 0, -boomL], 0.035 * scale, 0.03 * scale, 8), "metal.brushed");
        const head = top - gy - 0.15;
        const sh = polyShape([[-0.04, 0.04], [-0.04, head], [-0.22 * scale, head - 0.05], [-boomL * 0.55, head * 0.5], [-boomL + 0.08, 0.05]]);
        boom.add(extrude(sh, 0.012, { bevel: 3e-3, bevelSegs: 1 }).rotateY(-PI / 2), sail);
        for (const f of [0.3, 0.55, 0.78]) boom.add(cbox(0.016, 0.02, boomL * (1 - f) * 0.9, 4e-3), accent, { p: [0, head * f, -0.04 - boomL * (1 - f) * 0.45 - 0.05] });
        boom.add(sweep([[0, -0.02, -boomL + 0.1], [0.05, -(gy - deckY) * 0.5, -boomL + 0.2], [0, -(gy - deckY) + 0.06, -boomL + 0.25]], 8e-3, { seg: 8, radial: 5 }), "straw");
        boom.mark("sheet", [0.05, -(gy - deckY) * 0.5, -boomL + 0.2]);
        const jib = boat.part("jib", { p: [0, deckY + 0.08, jibTack] });
        const jh = (top - deckY) * 0.72;
        const jl = jibTack - mz + 0.5 * scale;
        const jsh = polyShape([[0, 0], [-(jibTack - mz) * 0.92, jh], [-jl, 0.15]]);
        jib.add(extrude(jsh, 0.01, { bevel: 3e-3, bevelSegs: 1 }).rotateY(-PI / 2), sail);
        for (const sx of [1, -1]) jib.add(sweep([[0, 0.15, -jl], [sx * 0.25 * scale, 0.02, -jl - 0.3]], 6e-3, { seg: 2, radial: 4 }), "straw");
      };
      if (v === "dinghy" || v === "motorboat") {
        const moto = v === "motorboat";
        const len = moto ? 5.6 : 4.5;
        const draft = moto ? 0.32 : 0.18;
        const hb = boat.at({ p: [0, -draft, 0] });
        const H = hull(hb, { len, beam: moto ? 2.2 : 1.65, depth: moto ? 1 : 0.62, sheerBow: moto ? 0.25 : 0.12, sheerStern: 0.02, rocker: moto ? 0.12 : 0.25, fullness: moto ? 0.85 : 0.75, flat: moto ? 0.6 : 0.45, look: c.m("hull", moto ? "paint.primary" : void 0), inside: moto ? "paint.white" : deck, rim: moto ? "rubber.black" : trim, t: moto ? 0.04 : 0.025, res: [44, 14], anchors: false });
        const yAt = (s, k) => -draft + lerp(H.keel(s), H.sheer(s), k);
        const fy = yAt(0.5, 0.25);
        boat.add(rbox(moto ? 1.3 : 0.8, 0.03, len * 0.6, 0.01), deck, { p: [0, fy, -0.2] });
        const sy = -draft + H.sheer(0.01);
        boat.mark("bow", [0, -draft + H.sheer(0.995), H.z(0.995)]);
        boat.mark("stern", [0, sy, H.z(5e-3)]);
        const fd = [];
        for (let i = 0; i <= 8; i++) {
          const s = 0.72 + i / 8 * 0.27;
          fd.push([H.z(s), H.halfWidth(s, 1) - 0.02]);
        }
        const fdShape = polyShape([...fd.map(([z, w]) => [w, -z]), ...fd.slice().reverse().map(([z, w]) => [-w, -z])]);
        boat.add(extrude(fdShape, 0.03, { bevel: 6e-3, bevelSegs: 1 }).rotateX(-PI / 2), moto ? "paint.white" : deck, { p: [0, -draft + H.sheer(0.75) - 0.02, 0] });
        if (!moto) {
          for (const sx of [1, -1]) boat.add(rbox(0.2, 0.03, 2.2, 0.01), deck, { p: [sx * 0.62, yAt(0.4, 0.92), -0.5] });
          boat.add(rbox(0.06, 0.32, 0.9, 0.01), trim, { p: [0, fy + 0.15, 0.3] });
          boat.add(rbox(0.03, 0.9, 0.38, 0.01), trim, { p: [0, -draft - 0.4, 0.35] });
          boat.add(rbox(0.9, 0.03, 0.22, 0.01), trim, { p: [0, yAt(0.5, 0.75), 0.15] });
          const rz = H.z(0) - 0.04;
          const rud = boat.part("rudder", { p: [0, sy - 0.05, rz] });
          rud.add(rbox(0.03, 1, 0.3, 0.02), "paint.dark", { p: [0, -0.42, -0.12] });
          rud.add(rbox(0.05, 0.14, 0.12, 0.01), "metal.dark", { p: [0, 0.05, 0] });
          rud.add(rod([0, 0.1, 0], [0, 0.18, 1.1], 0.018, 0.016, 8), trim);
          rud.mark("tiller", [0, 0.18, 1.05], gripRot([0, 0, 1], [0, 1, 0]));
          rig(0.85, -draft + H.sheer(0.69), 6, 2.5, H.z(0.97), 1);
          boat.mark("seat", [0.6, yAt(0.4, 0.92) + 0.02, -0.7]);
        } else {
          const cz = 0.2;
          boat.add(rbox(0.8, 0.95, 0.75, 0.06), "paint.white", { p: [0, fy + 0.48, cz] });
          boat.add(rbox(0.82, 0.06, 0.6, 0.02), "plastic.dark", { p: [0, fy + 0.98, cz - 0.05], r: [0.35, 0, 0] });
          boat.add(rbox(0.9, 0.45, 0.03, 0.01), "glass.tinted", { p: [0, fy + 1.15, cz + 0.32], r: [-0.35, 0, 0] });
          const helm = boat.part("helm", { p: [-0.12, fy + 1, cz - 0.38], r: [0.5 + PI, 0, 0] });
          helm.add(torus(0.17, 0.02, 6, 24), "metal.chrome");
          for (let i = 0; i < 3; i++) helm.add(cbox(0.012, 0.17, 0.012), "metal.chrome", { p: [Math.sin(i * TAU / 3) * 0.085, Math.cos(i * TAU / 3) * 0.085, 0], r: [0, 0, -i * TAU / 3] });
          helm.add(cyl(0.04, 0.05, 12).rotateX(PI / 2), "plastic.dark");
          helm.mark("tiller", [0, 0.17, 0]);
          boat.add(rod([-0.12, fy + 1, cz - 0.38], [-0.12, fy + 0.95, cz - 0.3], 0.02, 0.02, 6), "metal.dark");
          const th = boat.part("throttleLever", { p: [0.25, fy + 0.98, cz - 0.3] });
          th.add(rbox(0.08, 0.06, 0.1, 0.02), "plastic.dark");
          th.add(rod([0, 0, 0], [0, 0.18, 0], 0.012, 0.012, 6), "metal.chrome");
          th.add(sphere(0.03, 8, 6), "plastic.primary", { p: [0, 0.19, 0] });
          th.mark("sheet", [0, 0.19, 0]);
          boat.add(rbox(1.3, 0.4, 0.5, 0.05), "paint.white", { p: [0, fy + 0.2, -1] });
          boat.add(rbox(1.3, 0.1, 0.5, 0.04), "fabric.dark", { p: [0, fy + 0.45, -1] });
          boat.mark("seat", [0, fy + 0.5, -1]);
          for (const sx of [1, -1]) boat.add(rod([sx * 0.45, fy + 0.1, cz - 0.7], [sx * 0.4, fy + 1.9, cz - 0.6], 0.03, 0.03, 8), "metal.brushed");
          boat.add(rod([0.4, fy + 1.9, cz - 0.6], [-0.4, fy + 1.9, cz - 0.6], 0.03, 0.03, 8), "metal.brushed");
          boat.add(rbox(0.7, 0.08, 0.12, 0.03), "glow.interact", { p: [0, fy + 1.97, cz - 0.6] });
          for (const sx of [1, -1]) {
            boat.add(rbox(0.02, 0.18, 2.4, 0.01), "paint.white", { p: [sx * (H.halfWidth(0.55, 1, -draft + 0.6 + draft) + 0.012), 0.55, 0.3] });
            boat.add(sweep(Array.from({ length: 9 }, (_, i) => {
              const s = 0.2 + i * 0.075;
              return [sx * (H.halfWidth(s, 1) - 0.06), -draft + H.sheer(s) + 0.3, H.z(s)];
            }), 0.018, { seg: 20, radial: 6 }), "metal.chrome");
            for (const s of [0.25, 0.5, 0.75]) boat.add(rod([sx * (H.halfWidth(s, 1) - 0.06), -draft + H.sheer(s), H.z(s)], [sx * (H.halfWidth(s, 1) - 0.06), -draft + H.sheer(s) + 0.3, H.z(s)], 0.014, 0.014, 6), "metal.chrome");
          }
          const tz = H.z(0);
          boat.add(rbox(0.3, 0.3, 0.12, 0.03), "metal.dark", { p: [0, sy - 0.05, tz - 0.02] });
          const ob = boat.part("outboard", { p: [0, sy, tz - 0.12] });
          ob.add(rbox(0.42, 0.5, 0.55, 0.12), "plastic.dark", { p: [0, 0.3, -0.18] });
          ob.add(rbox(0.43, 0.06, 0.56, 0.03), accent, { p: [0, 0.2, -0.18] });
          ob.add(rbox(0.14, 0.9, 0.2, 0.04), "plastic.dark", { p: [0, -0.35, -0.1] });
          ob.add(cyl(0.07, 0.28, 12).rotateX(PI / 2), "plastic.dark", { p: [0, -0.78, -0.28] });
          for (let i = 0; i < 3; i++) ob.add(rbox(0.04, 0.2, 0.02, 0.01), "metal.brushed", { p: [0, -0.78, -0.3], r: [0, 0, i * TAU / 3] });
          boat.mark("bowLine", [0, -draft + H.sheer(0.99), H.z(0.99)]);
        }
      } else if (v === "catamaran") {
        const draft = 0.2;
        const len = 5;
        for (const sx of [1, -1]) hull(boat.at({ p: [sx * 1.1, -draft, 0] }), { len, beam: 0.48, depth: 0.6, sheerBow: 0.2, sheerStern: 0.05, rocker: 0.5, fullness: 0.45, flat: 0.15, look: c.m("hull"), inside: c.m("hull"), rim: accent, t: 0.02, res: [40, 10], anchors: false });
        for (const sx of [1, -1]) boat.add(rbox(0.36, 0.04, len * 0.86, 0.015), c.m("hull"), { p: [sx * 1.1, 0.38, -0.05] });
        const dy = 0.48;
        for (const z of [0.9, -1.1]) boat.add(rbox(2.5, 0.1, 0.12, 0.03), "metal.brushed", { p: [0, dy, z] });
        for (const sx of [1, -1]) boat.add(rbox(0.08, 0.08, 2, 0.02), "metal.brushed", { p: [sx * 0.95, dy, -0.1] });
        boat.add(rbox(1.84, 0.02, 1.9, 0.01), "fabric.dark", { p: [0, dy, -0.1] });
        rig(0.9, dy, 7.6, 2.4, 2.4, 1.2);
        boat.add(rod([1, dy, 2.3], [-1, dy, 2.3], 0.02, 0.02, 6), "metal.brushed");
        for (const sx of [1, -1]) boat.add(rod([sx * 1.1, dy - 0.1, 2.3], [sx * 1, dy, 2.3], 0.03, 0.03, 6), "metal.brushed");
        const rud = boat.part("rudder", { p: [0, dy + 0.05, -2.6] });
        for (const sx of [1, -1]) {
          rud.add(rbox(0.03, 0.9, 0.25, 0.02), "paint.dark", { p: [sx * 1.1, -0.52, -0.05] });
          rud.add(rod([sx * 1.1, -0.1, 0], [sx * 1, 0.05, 0.5], 0.015, 0.015, 6), "metal.brushed");
        }
        rud.add(rod([1, 0.05, 0.5], [-1, 0.05, 0.5], 0.015, 0.015, 6), "metal.brushed");
        rud.add(rod([-0.6, 0.05, 0.5], [-0.6, 0.12, 1.4], 0.015, 0.015, 6), "metal.brushed");
        rud.mark("tiller", [-0.6, 0.12, 1.35]);
        boat.mark("seat", [-0.8, dy + 0.02, -0.6]);
        boat.mark("bow", [0, dy, 2.5]);
        boat.mark("stern", [0, dy, -2.5]);
      } else {
        const draft = 0.1;
        const len = 8;
        const H = hull(boat.at({ p: [0, -draft, 0] }), { len, beam: 0.42, depth: 0.3, sheerBow: 0.03, sheerStern: 0.02, rocker: 0.3, fullness: 0.35, flat: 0.1, look: c.m("hull", "paint.secondary"), inside: "paint.white", rim: trim, t: 8e-3, res: [56, 10], anchors: false });
        const deckAt = (s0, s1) => {
          const pts = [];
          for (let i = 0; i <= 10; i++) {
            const s = lerp(s0, s1, i / 10);
            pts.push([H.z(s), Math.max(4e-3, H.halfWidth(s, 1) - 4e-3)]);
          }
          return polyShape([...pts.map(([z, w]) => [w, -z]), ...pts.slice().reverse().map(([z, w]) => [-w, -z])]);
        };
        const sy = -draft + H.sheer(0.5) - 6e-3;
        boat.add(extrude(deckAt(0.02, 0.4), 0.01, { bevel: 2e-3, bevelSegs: 1 }).rotateX(-PI / 2), "paint.white", { p: [0, sy, 0] });
        boat.add(extrude(deckAt(0.56, 0.98), 0.01, { bevel: 2e-3, bevelSegs: 1 }).rotateX(-PI / 2), "paint.white", { p: [0, sy, 0] });
        const fy = -draft + H.keel(0.5) + 0.06;
        for (const sx of [1, -1]) boat.add(rod([sx * 0.1, fy + 0.1, -0.85], [sx * 0.1, fy + 0.1, 0.15], 8e-3, 8e-3, 6), "metal.brushed");
        const seat = boat.part("slideSeat", { p: [0, fy + 0.13, -0.35] });
        seat.add(rbox(0.28, 0.04, 0.3, 0.015), "plastic.dark");
        for (const sx of [1, -1]) for (const sz of [1, -1]) seat.add(cyl(0.02, 0.02, 8).rotateZ(PI / 2), "plastic.dark", { p: [sx * 0.1, -0.025, sz * 0.1] });
        seat.mark("seat", [0, 0.03, 0]);
        boat.add(rbox(0.3, 0.03, 0.3, 0.01), "metal.brushed", { p: [0, fy + 0.2, 0.55], r: [-0.8, 0, 0] });
        for (const sx of [1, -1]) boat.add(rbox(0.1, 0.07, 0.26, 0.02), "plastic.dark", { p: [sx * 0.07, fy + 0.25, 0.53], r: [-0.8, 0, 0] });
        const oy = sy + 0.18;
        const oz = 0.1;
        for (const sx of [1, -1]) {
          const lx = sx * 0.8;
          boat.add(rod([sx * 0.18, sy, oz + 0.35], [lx, oy, oz], 0.012, 0.012, 6), "metal.brushed");
          boat.add(rod([sx * 0.18, sy, oz - 0.35], [lx, oy, oz], 0.012, 0.012, 6), "metal.brushed");
          boat.add(rod([sx * 0.18, sy - 0.02, oz], [lx, oy, oz], 0.012, 0.012, 6), "metal.brushed");
          boat.add(rbox(0.05, 0.08, 0.06, 0.01), "plastic.dark", { p: [lx, oy + 0.03, oz] });
          const oar = boat.part(sx > 0 ? "oarL" : "oarR", { p: [lx, oy + 0.05, oz] });
          const tip = [sx * 2, -oy - 0.03, 0];
          oar.add(rod([-sx * 0.85, 0.05, 0], tip, 0.016, 0.014, 8), "paint.dark");
          oar.add(cyl(0.02, 0.13, 8).translate(0, -0.065, 0).rotateZ(PI / 2), "rubber.grip", { p: [-sx * 0.82, 0.05, 0] });
          oar.add(rbox(0.45, 0.012, 0.2, 6e-3), accent, { p: [tip[0] + sx * 0.18, tip[1] - 0.02, 0], r: [0, 0, sx * Math.atan2(oy, 2)] });
          if (sx > 0) oar.mark("tiller", [-sx * 0.82, 0.05, 0]);
          else oar.mark("sheet", [-sx * 0.82, 0.05, 0]);
        }
        boat.mark("bow", [0, -draft + H.sheer(0.995), H.z(0.995)]);
        boat.mark("stern", [0, -draft + H.sheer(5e-3), H.z(5e-3)]);
        boat.add(rbox(0.012, 0.06, 0.1, 4e-3), "paint.dark", { p: [0, -draft - 0.03, H.z(0.1)] });
      }
    }
  },
  tank: {
    desc: 'Military tank: tracked hull with road wheels (road0..11), drive sprockets and idlers, side skirts, a turret (part "turret", yaw) with an elevating gun (part "gun") whose barrel recoils (part "barrel"), a hinged commander hatch over a gunner well with a seat, a turret hand wheel, a shell rack and the breech. Variants: full (7 m hull, 9.6 m with the gun) and toy (30 cm tabletop model in plastic). Anchors muzzle (+Z = fire direction), gunnerSeat, turretWheel, breech. States turret (radians), gun -1..1 (elevation), recoil 0..1, hatch 0..1, trackSpin',
    category: "vehicles",
    tags: ["tank", "military", "army", "armour", "armor", "turret", "cannon", "gunner", "tabletop", "toy", "war game"],
    variants: ["full", "toy"],
    slots: { body: "sand", track: "rubber.black", metal: "metal.dark", accent: "paint.dark" },
    anchors: ["muzzle", "gunnerSeat", "turretWheel", "breech", "turret", "gun", "hatch"],
    budget: "large",
    states: {
      turret: { desc: "turret yaw in radians (positive turns left)", default: 0, apply: (obj, v) => spinParts(obj, ["turret"], "y", Number(v)) },
      gun: { desc: "gun elevation -1 (-8 deg) .. 1 (+20 deg)", default: 0, range: [-1, 1], apply: (obj, v) => hingePart(obj, "gun", "x", Number(v) >= 0 ? -0.35 * Number(v) : -0.14 * Number(v)) },
      recoil: { desc: "barrel recoil 0..1 (0.5 m back at 1)", default: 0, range: [0, 1], apply: (obj, v) => slidePart(obj, "barrel", "z", -0.5 * clamp(Number(v), 0, 1)) },
      hatch: { desc: "commander hatch open 0..1", default: 0, range: [0, 1], apply: (obj, v) => hingePart(obj, "hatch", "x", -1.9 * clamp(Number(v), 0, 1)) },
      trackSpin: { desc: "road wheel / sprocket roll angle (radians)", default: 0, apply: (obj, v) => spinParts(obj, [...names("road", 12), "sprocketL", "sprocketR", "idlerL", "idlerR"], "x", Number(v)) }
    },
    gallery: {
      aiming: { state: { turret: 0.6, gun: 0.8, hatch: 1 } },
      firing: { state: { recoil: 1, gun: 0.3 } },
      toy: { variant: "toy" },
      toyAiming: { variant: "toy", state: { turret: -0.8, gun: 1 } }
    },
    build(c) {
      const toy = c.variant === "toy";
      const k = toy ? 0.3 / 7 : 1;
      const b = c.b.at({ s: k });
      const body = c.m("body", toy ? "plastic.secondary" : void 0);
      const trackL = c.m("track", toy ? "plastic.dark" : void 0);
      const metal = c.m("metal", toy ? "plastic.grey" : void 0);
      const accent = c.m("accent", toy ? "plastic.accent" : void 0);
      const tx = 1.48;
      const tw = 0.62;
      const loop = [[0, 0.06, -2.4], [0, 0.06, 2.3], [0, 0.18, 2.95], [0, 0.55, 3.25], [0, 0.9, 3.05], [0, 1, 2.6], [0, 1, -2.9], [0, 0.85, -3.4], [0, 0.5, -3.45], [0, 0.22, -3.05]];
      for (const sx of [1, -1]) {
        const pts = loop.map(([, y, z]) => [sx * tx, y, z]);
        b.add(sweep(pts, () => [0.06, tw / 2], { closed: true, seg: 80, radial: 12, up: [1, 0, 0], section: (a) => [Math.sign(Math.cos(a)) * Math.pow(Math.abs(Math.cos(a)), 0.3), Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), 0.3)], curve: "centripetal" }), trackL);
      }
      for (const sx of [1, -1]) for (let z = -2.5; z <= 2.4; z += 0.3) b.add(cbox(tw + 0.04, 0.05, 0.1, 0.01), metal, { p: [sx * tx, 0, z] });
      for (const sx of [1, -1]) for (let z = -2.8; z <= 2.5; z += 0.3) b.add(cbox(tw + 0.04, 0.05, 0.1, 0.01), metal, { p: [sx * tx, 1.06, z] });
      let ri = 0;
      for (const sx of [1, -1]) {
        for (let i = 0; i < 6; i++) {
          const w = b.part(`road${ri++}`, { p: [sx * tx, 0.44, -2.25 + i * 0.9] });
          w.add(cyl(0.38, tw * 0.9, 18).translate(0, -tw * 0.45, 0).rotateZ(PI / 2), "rubber.black");
          w.add(cyl(0.32, tw * 0.94, 16).translate(0, -tw * 0.47, 0).rotateZ(PI / 2), body);
          w.add(cyl(0.1, tw + 0.02, 10).translate(0, -(tw + 0.02) / 2, 0).rotateZ(PI / 2), metal);
        }
        const sp = b.part(sx > 0 ? "sprocketL" : "sprocketR", { p: [sx * tx, 0.58, -3] });
        sp.add(cyl(0.38, tw * 0.8, 12).translate(0, -tw * 0.4, 0).rotateZ(PI / 2), metal);
        for (let i = 0; i < 10; i++) sp.add(cbox(tw * 0.82, 0.1, 0.1), metal, { p: [0, Math.cos(i / 10 * TAU) * 0.4, Math.sin(i / 10 * TAU) * 0.4], r: [i / 10 * TAU, 0, 0] });
        const id = b.part(sx > 0 ? "idlerL" : "idlerR", { p: [sx * tx, 0.55, 2.85] });
        id.add(cyl(0.34, tw * 0.85, 16).translate(0, -tw * 0.425, 0).rotateZ(PI / 2), body);
        id.add(cyl(0.1, tw + 0.02, 10).translate(0, -(tw + 0.02) / 2, 0).rotateZ(PI / 2), metal);
        for (let i = 0; i < 3; i++) b.add(cyl(0.12, tw * 0.5, 10).translate(0, -tw * 0.25, 0).rotateZ(PI / 2), metal, { p: [sx * tx, 0.9, -1.8 + i * 1.6] });
      }
      const prof = polyShape([[-3.35, 0.45], [2.85, 0.45], [3.5, 1.05], [2.4, 1.6], [-3.25, 1.62], [-3.45, 1.25]]);
      b.add(extrude(prof, 2.3, { bevel: 0.04, bevelSegs: 1 }).rotateY(-PI / 2), body);
      b.add(rbox(3.6, 0.42, 6, 0.05), body, { p: [0, 1.36, -0.32] });
      b.add(extrude(polyShape([[2.68, 1.15], [3.45, 1.15], [2.68, 1.57]]), 3.6, { bevel: 0.03, bevelSegs: 1 }).rotateY(-PI / 2), body);
      for (const sx of [1, -1]) {
        b.add(rbox(0.06, 0.55, 6, 0.02), body, { p: [sx * (tx + tw / 2 + 0.04), 0.95, -0.25] });
        for (let i = 0; i < 6; i++) b.add(rbox(0.07, 0.5, 0.02, 5e-3), accent, { p: [sx * (tx + tw / 2 + 0.045), 0.95, -3 + i * 1] });
      }
      for (let i = 0; i < 6; i++) b.add(rbox(1.6, 0.03, 0.08, 0.01), metal, { p: [0, 1.635, -2 - i * 0.18] });
      for (const sx of [1, -1]) {
        b.add(cyl(0.1, 0.14, 12).rotateX(PI / 2), metal, { p: [sx * 1.2, 1.4, 3.08] });
        b.add(sphere(0.08, 10, 6).scale(1, 1, 0.4), "glow.warm", { p: [sx * 1.2, 1.4, 3.22] });
        b.add(arcTube(0.1, 0.03, 6, 12, PI), metal, { p: [sx * 0.7, 0.75, 3.3] });
        b.add(rbox(0.5, 0.3, 1.2, 0.05), accent, { p: [sx * 1.4, 1.75, -1.6] });
      }
      const t = b.part("turret", { p: [0, 1.62, -0.35] });
      t.add(cyl(1.1, 0.12, 24), metal, { p: [0, -0.04, 0] });
      const plan = [[-0.9, -1.75], [0.9, -1.75], [1.25, -0.4], [1.2, 0.9], [0.55, 1.5], [-0.55, 1.5], [-1.2, 0.9], [-1.25, -0.4]];
      const shape = polyShape(plan.map(([x, z]) => [x, -z]));
      const hole = new Path();
      const hx = 0.5;
      const hz = -0.35;
      for (let i = 0; i <= 20; i++) {
        const a = i / 20 * TAU;
        const px = hx + Math.cos(a) * 0.42;
        const py = -hz + Math.sin(a) * 0.42;
        if (i === 0) hole.moveTo(px, py);
        else hole.lineTo(px, py);
      }
      shape.holes.push(hole);
      t.add(extrude(shape, 0.8, { bevel: 0.06, bevelSegs: 2, curveSegs: 6 }).rotateX(-PI / 2).translate(0, 0.46, 0), body);
      const well = t.at({ p: [hx, 0, hz] });
      well.add(cyl(0.44, 0.06, 18), "plastic.dark", { p: [0, 0.05, 0] });
      well.add(rbox(0.32, 0.08, 0.3, 0.03), "fabric.dark", { p: [0.05, 0.35, -0.06] });
      well.add(rod([0.05, 0.1, -0.06], [0.05, 0.31, -0.06], 0.03, 0.03, 8), metal);
      well.add(rbox(0.3, 0.32, 0.06, 0.02), "fabric.dark", { p: [0.05, 0.55, -0.24], r: [-0.1, 0, 0] });
      well.mark("gunnerSeat", [0.05, 0.4, -0.06]);
      const hw = [0.32, 0.62, 0.1];
      well.add(torus(0.1, 0.012, 6, 18).rotateY(PI / 2), "metal.brushed", { p: hw });
      well.add(rod([0.38, 0.62, 0.1], [0.32, 0.62, 0.1], 0.015, 0.015, 6), metal);
      well.add(rod(hw, [hw[0] - 0.02, hw[1] + 0.09, hw[2] + 0.04], 0.01, 0.01, 6), "metal.brushed");
      well.mark("turretWheel", [hw[0] - 0.02, hw[1] + 0.1, hw[2] + 0.04]);
      for (let i = 0; i < 4; i++) {
        const sp = [-0.2 + i * 0.12, 0.2, 0.3];
        well.add(lathe([[0, 0], [0.05, 0], [0.05, 0.35], [0.04, 0.42], [0.015, 0.5], [0, 0.5]], 10, 40), i % 2 ? "metal.brass" : "metal.copper", { p: sp, r: [0.1, 0, 0] });
      }
      well.add(rbox(0.55, 0.05, 0.14, 0.01), metal, { p: [-0.02, 0.25, 0.3] });
      well.add(rbox(0.22, 0.3, 0.5, 0.03), metal, { p: [-0.38, 0.55, 0.12] });
      well.mark("breech", [-0.3, 0.55, -0.05]);
      t.add(torus(0.44, 0.05, 6, 24).rotateX(PI / 2), metal, { p: [hx, 0.86, hz] });
      const hatch = t.part("hatch", { p: [hx, 0.9, hz - 0.44] });
      hatch.add(cyl(0.46, 0.06, 20), body, { p: [0, -0.03, 0.44] });
      hatch.add(torus(0.08, 0.015, 6, 12, PI).rotateY(0), metal, { p: [0, 0.03, 0.44] });
      hatch.add(rbox(0.2, 0.06, 0.08, 0.02), metal, { p: [0, 0, 0.02] });
      t.add(rod([-0.5, 0.86, -0.3], [-0.5, 1, -0.3], 0.03, 0.03, 6), metal);
      t.add(rbox(0.1, 0.12, 0.6, 0.02), metal, { p: [-0.5, 1.05, -0.2] });
      t.add(rod([-0.5, 1.05, 0.1], [-0.5, 1.05, 0.6], 0.02, 0.02, 6), metal);
      for (const sx of [1, -1]) for (let i = 0; i < 3; i++) t.add(cyl(0.05, 0.25, 8).rotateX(PI / 2 - 0.4), metal, { p: [sx * (1.12 - i * 0.05), 0.68, 0.75 + i * 0.12] });
      t.add(rod([-0.8, 0.86, -1.4], [-0.8, 3, -1.5], 0.012, 6e-3, 4), metal);
      t.add(rbox(2, 0.5, 0.05, 0.02), metal, { p: [0, 0.6, -1.85] });
      t.add(rbox(2, 0.05, 0.4, 0.02), metal, { p: [0, 0.38, -1.65] });
      const gun = t.part("gun", { p: [0, 0.45, 1.45] });
      gun.add(rbox(0.9, 0.55, 0.5, 0.08), body, { p: [0, 0, 0.05] });
      const bar = gun.part("barrel", { p: [0, 0, 0.3] });
      bar.add(lathe([[0, 0], [0.13, 0], [0.11, 0.6], [0.09, 1.5], [0.08, 4.4], [0, 4.4]], 16, 40).rotateX(PI / 2), metal);
      bar.add(lathe([[0, 0], [0.15, 0], [0.16, 0.2], [0.15, 0.45], [0, 0.45]], 16, 40).rotateX(PI / 2), metal, { p: [0, 0, 2] });
      bar.add(lathe([[0, 0], [0.13, 0], [0.14, 0.32], [0, 0.32]], 14, 40).rotateX(PI / 2), metal, { p: [0, 0, 4.25] });
      bar.mark("muzzle", [0, 0, 4.6]);
    }
  }
};
export {
  lib43
};
