/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BufferAttribute, BufferGeometry, Color, PlaneGeometry, Vector3 } from "@iwsdk/core";
import { aim, basis, gripRot } from "../builder.js";
import { box, crease, ext, lathe, mix, noise3, paint, petal, polyShape, rbox, rod, rrectShape } from "../core.js";
import { blob, cbox, cyl, deform, disc, ellipsoid, extrude, rboxN, roundShape, smoothPath, sphere, surface, sweep, torus } from "../geo.js";
import { doubleSided, M, tint } from "../look.js";
import { cloth } from "../parts/cloth.js";
import { knob, lamp } from "../parts/controls.js";
import { handle } from "../parts/handle.js";
import { vessel } from "../parts/vessel.js";
const PI = Math.PI;
const TAU = PI * 2;
const GRIP = gripRot([0, 1, 0], [0, 0, 1]);
function zcyl(r, h, seg = 16, rTop = r) {
  return cyl(r, h, seg, rTop).translate(0, -h / 2, 0).rotateX(PI / 2);
}
function xcyl(r, h, seg = 16) {
  return cyl(r, h, seg).translate(0, -h / 2, 0).rotateZ(PI / 2);
}
function casterFork(b, x, z, r, w, yTop, look) {
  const h = yTop - r + 6e-3;
  for (const s of [-1, 1]) b.add(rbox(4e-3, h, r * 0.9, 15e-4), look, { p: [x + s * (w / 2 + 3e-3), r + h / 2 - 4e-3, z] });
  b.add(rbox(w + 0.012, 6e-3, Math.max(0.03, r * 0.9), 2e-3), look, { p: [x, yTop - 3e-3, z] });
  b.add(xcyl(5e-3, w + 0.014, 10), look, { p: [x, r, z] });
}
function wheel(b, o) {
  const w = b.part(o.name ?? "wheel", { p: o.at ?? [0, 0, 0] });
  const r = o.r;
  const width = o.width ?? r * 0.35;
  const hw = width / 2;
  const rim = o.rim ?? "metal.steel";
  const car = (o.style ?? "car") === "car";
  const rx = (g) => g.rotateZ(PI / 2);
  const tyre = lathe(
    [
      [r * 0.6, -hw * 0.9],
      [r * 0.9, -hw],
      [r * 0.98, -hw * 0.82],
      [r, -hw * 0.4],
      [r, hw * 0.4],
      [r * 0.98, hw * 0.82],
      [r * 0.9, hw],
      [r * 0.6, hw * 0.9],
      [r * 0.6, -hw * 0.9]
    ],
    car ? 28 : 18,
    35
  );
  w.add(rx(tyre), o.look);
  w.add(rx(lathe([[0, -hw * 0.55], [r * 0.6, -hw * 0.55], [r * 0.64, -hw * 0.3], [r * 0.64, hw * 0.3], [r * 0.6, hw * 0.55], [0, hw * 0.55]], 20, 40)), rim);
  if (car) {
    const n = o.spokes ?? 5;
    for (const sd of [-1, 1])
      for (let i = 0; i < n; i++) {
        const a = i / n * TAU;
        w.add(box(width * 0.14, r * 0.36, r * 0.1), "metal.dark", { p: [sd * hw * 0.56, Math.cos(a) * r * 0.36, Math.sin(a) * r * 0.36], r: [a, 0, 0] });
      }
    w.add(xcyl(r * 0.16, width * 1.25, 12), rim);
  } else w.add(xcyl(r * 0.12, width * 1.12, 10), rim);
  w.mark("axle", [0, 0, 0]);
  return w;
}
function show(obj, name, v) {
  const o = obj.getObjectByName(name);
  if (o) o.visible = v;
}
function setPartMat(obj, part, look) {
  obj.getObjectByName(part)?.traverse((o) => {
    const m = o;
    if (m.isMesh) m.material = M(look);
  });
}
function pick(c, slot, look, finish) {
  return c && c.overridden(slot) ? c.m(slot) : M(look, finish);
}
const v3 = (a) => new Vector3(a[0], a[1], a[2]);
function capPatch(dir, hint, rad, R, segA = 16, segR = 3) {
  const c = v3(dir).normalize();
  let h = v3(hint);
  if (Math.abs(h.clone().normalize().dot(c)) > 0.95) h = Math.abs(c.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
  const e1 = h.sub(c.clone().multiplyScalar(h.dot(c))).normalize();
  const e2 = new Vector3().crossVectors(c, e1);
  const pos = [c.x * R, c.y * R, c.z * R];
  for (let j = 1; j <= segR; j++)
    for (let i = 0; i < segA; i++) {
      const a = i / segA * TAU;
      const th = rad(a) * j / segR;
      const p = c.clone().multiplyScalar(Math.cos(th)).addScaledVector(e1, Math.sin(th) * Math.cos(a)).addScaledVector(e2, Math.sin(th) * Math.sin(a));
      pos.push(p.x * R, p.y * R, p.z * R);
    }
  const idx = [];
  const at = (j, i) => 1 + (j - 1) * segA + i % segA;
  for (let i = 0; i < segA; i++) idx.push(0, at(1, i), at(1, i + 1));
  for (let j = 1; j < segR; j++)
    for (let i = 0; i < segA; i++) idx.push(at(j, i), at(j + 1, i), at(j + 1, i + 1), at(j, i), at(j + 1, i + 1), at(j, i + 1));
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
function ringPatch(dir, a0, a1, R, segA = 32, segR = 1) {
  const c = v3(dir).normalize();
  const h = Math.abs(c.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
  const e1 = h.sub(c.clone().multiplyScalar(h.dot(c))).normalize();
  const e2 = new Vector3().crossVectors(c, e1);
  return surface(
    segA,
    segR,
    (u, v) => {
      const a = u * TAU;
      const th = a0 + (a1 - a0) * v;
      const p = c.clone().multiplyScalar(Math.cos(th)).addScaledVector(e1, Math.sin(th) * Math.cos(a)).addScaledVector(e2, Math.sin(th) * Math.sin(a));
      return [p.x * R, p.y * R, p.z * R];
    },
    { closedU: true, flip: true }
  );
}
function cutCones(src, cones) {
  const g = src.index ? src.toNonIndexed() : src;
  const p = g.getAttribute("position");
  const q = new Vector3();
  const keep = [];
  for (let t = 0; t < p.count; t += 3) {
    let hit = false;
    for (let k = 0; k < 3 && !hit; k++) {
      q.fromBufferAttribute(p, t + k).normalize();
      for (const [d, a] of cones) if (q.dot(d) > Math.cos(a)) hit = true;
    }
    if (!hit) keep.push(t);
  }
  const out = new BufferGeometry();
  for (const name of Object.keys(g.attributes)) {
    const at = g.getAttribute(name);
    const n = at.itemSize;
    const arr = new Float32Array(keep.length * 3 * n);
    keep.forEach((t, i) => {
      for (let k = 0; k < 3 * n; k++) arr[i * 3 * n + k] = at.array[t * n + k];
    });
    out.setAttribute(name, new BufferAttribute(arr, n));
  }
  return out;
}
function fingerHole(b, dir, ar, R, depth, wall, collar) {
  const hr = R * Math.sin(ar);
  const top = R * Math.cos(ar);
  const hb = b.at({ r: frameY(dir) });
  hb.add(lathe([[hr, top + 15e-4], [hr, top - depth], [hr * 0.8, top - depth - hr * 0.15], [0, top - depth - hr * 0.15]], 16, 60), wall);
  b.add(ringPatch(dir, ar - 5e-3, ar + 0.025, R * 1.0016, 24), collar);
}
const STROKES = {
  "0": [[[0.3, 0], [0.52, 0.12], [0.6, 0.5], [0.52, 0.88], [0.3, 1], [0.08, 0.88], [0, 0.5], [0.08, 0.12], [0.3, 0]]],
  "1": [[[0.12, 0.8], [0.32, 1], [0.32, 0]], [[0.12, 0], [0.5, 0]]],
  "2": [[[0.04, 0.8], [0.14, 0.95], [0.32, 1], [0.52, 0.92], [0.58, 0.74], [0.5, 0.55], [0, 0], [0.6, 0]]],
  "3": [[[0.04, 0.9], [0.24, 1], [0.48, 0.96], [0.56, 0.8], [0.48, 0.6], [0.26, 0.54], [0.5, 0.48], [0.6, 0.28], [0.52, 0.08], [0.28, 0], [0.02, 0.1]]],
  "4": [[[0.44, 0], [0.44, 1], [0, 0.32], [0.6, 0.32]]],
  "5": [[[0.56, 1], [0.08, 1], [0.04, 0.56], [0.3, 0.62], [0.52, 0.52], [0.6, 0.3], [0.52, 0.08], [0.28, 0], [0.02, 0.1]]],
  "6": [[[0.52, 0.94], [0.3, 1], [0.1, 0.88], [0, 0.5], [0.04, 0.2], [0.28, 0], [0.52, 0.1], [0.6, 0.32], [0.5, 0.54], [0.28, 0.6], [0.06, 0.48]]],
  "7": [[[0, 1], [0.6, 1], [0.22, 0]]],
  "8": [[[0.3, 0.55], [0.08, 0.66], [0.06, 0.86], [0.3, 1], [0.54, 0.86], [0.52, 0.66], [0.3, 0.55], [0.04, 0.4], [0.02, 0.16], [0.3, 0], [0.58, 0.16], [0.56, 0.4], [0.3, 0.55]]],
  "9": [[[0.54, 0.52], [0.32, 0.4], [0.1, 0.46], [0, 0.68], [0.08, 0.9], [0.3, 1], [0.52, 0.9], [0.6, 0.6], [0.5, 0.2], [0.3, 0], [0.08, 0.06]]]
};
function strokeText(text, h, w, joint = 8) {
  const out = [];
  const adv = 0.78 * h;
  const x0 = -((text.length - 1) * adv) / 2 - 0.3 * h;
  [...text].forEach((ch, k) => {
    for (const line of STROKES[ch] ?? []) {
      const pts = line.map(([x, y]) => [x0 + k * adv + x * h, (y - 0.5) * h]);
      for (let i = 1; i < pts.length; i++) {
        const [ax, ay] = pts[i - 1];
        const [bx, by] = pts[i];
        const len = Math.hypot(bx - ax, by - ay);
        const q = new PlaneGeometry(len, w);
        q.deleteAttribute("uv");
        out.push(q.rotateZ(Math.atan2(by - ay, bx - ax)).translate((ax + bx) / 2, (ay + by) / 2, 0));
      }
      for (const [x, y] of pts) out.push(disc(w / 2, joint).rotateX(PI / 2).translate(x, y, 0));
    }
  });
  return out;
}
function cubeSphere(r, n, col) {
  const pos = [];
  const nor = [];
  const cols = [];
  const cc = new Color();
  const pt = (axis, sign, u, v) => {
    const q = [0, 0, 0];
    q[axis] = sign;
    q[(axis + 1) % 3] = u;
    q[(axis + 2) % 3] = v;
    const [x, y, z] = q;
    const sx = x * Math.sqrt(1 - y * y / 2 - z * z / 2 + y * y * z * z / 3);
    const sy = y * Math.sqrt(1 - z * z / 2 - x * x / 2 + z * z * x * x / 3);
    const sz = z * Math.sqrt(1 - x * x / 2 - y * y / 2 + x * x * y * y / 3);
    return [sx, sy, sz];
  };
  for (let axis = 0; axis < 3; axis++)
    for (const sign of [1, -1])
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++) {
          const u0 = -1 + 2 * i / n;
          const u1 = -1 + 2 * (i + 1) / n;
          const w0 = -1 + 2 * j / n;
          const w1 = -1 + 2 * (j + 1) / n;
          const a = pt(axis, sign, u0, w0);
          const b = pt(axis, sign, u1, w0);
          const c = pt(axis, sign, u1, w1);
          const d = pt(axis, sign, u0, w1);
          const tris = sign > 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c];
          cc.set(col(axis, sign, i, j));
          for (const p of tris) {
            pos.push(p[0] * r, p[1] * r, p[2] * r);
            nor.push(p[0], p[1], p[2]);
            cols.push(cc.r, cc.g, cc.b);
          }
        }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("normal", new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(cols), 3));
  return g;
}
function strands(lines, r) {
  const pos = [];
  const nor = [];
  const A = new Vector3();
  const Bv = new Vector3();
  const d = new Vector3();
  const u = new Vector3();
  const w = new Vector3();
  for (const L of lines)
    for (let i = 1; i < L.length; i++) {
      A.set(L[i - 1][0], L[i - 1][1], L[i - 1][2]);
      Bv.set(L[i][0], L[i][1], L[i][2]);
      d.subVectors(Bv, A);
      const len = d.length();
      if (len < 1e-6) continue;
      d.divideScalar(len);
      u.set(0, 1, 0);
      if (Math.abs(d.y) > 0.9) u.set(1, 0, 0);
      w.crossVectors(d, u).normalize();
      u.crossVectors(w, d).normalize();
      const off = [0, 1, 2].map((k) => u.clone().multiplyScalar(Math.cos(k * TAU / 3)).addScaledVector(w, Math.sin(k * TAU / 3)));
      for (let k = 0; k < 3; k++) {
        const o0 = off[k];
        const o1 = off[(k + 1) % 3];
        const p00 = A.clone().addScaledVector(o0, r);
        const p01 = A.clone().addScaledVector(o1, r);
        const p10 = Bv.clone().addScaledVector(o0, r);
        const p11 = Bv.clone().addScaledVector(o1, r);
        for (const [p, n] of [
          [p00, o0],
          [p11, o1],
          [p10, o0],
          [p00, o0],
          [p01, o1],
          [p11, o1]
        ]) {
          pos.push(p.x, p.y, p.z);
          nor.push(n.x, n.y, n.z);
        }
      }
    }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("normal", new BufferAttribute(new Float32Array(nor), 3));
  return g;
}
function annulus(r0, r1, seg = 48) {
  return surface(
    seg,
    1,
    (u, v) => {
      const a = u * TAU;
      const r = r0 + (r1 - r0) * v;
      return [Math.cos(a) * r, Math.sin(a) * r, 0];
    },
    { closedU: true, flip: true }
  );
}
function circlePts(r, n = 32, cx = 0, cy = 0, cw = false) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = (cw ? -i : i) / n * TAU;
    out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return out;
}
const SEG7 = ["abcdef", "bc", "abdeg", "abcdg", "bcfg", "acdfg", "acdefg", "abc", "abcdefg", "abcdfg"];
function digits(b, text, h, look, t = h * 0.08, simple = false) {
  const bx = (w2, hh, d) => simple ? box(w2, hh, d) : cbox(w2, hh, d);
  const w = h * 0.55;
  const s = h * 0.15;
  const adv = w + h * 0.22;
  const x0 = -((text.length - 1) * adv) / 2;
  [...text].forEach((ch, k) => {
    const segs = SEG7[Number(ch)] ?? "";
    const cx = x0 + k * adv;
    for (const sg of segs) {
      if (sg === "a") b.add(bx(w, s, t), look, { p: [cx, h / 2 - s / 2, 0] });
      else if (sg === "d") b.add(bx(w, s, t), look, { p: [cx, -h / 2 + s / 2, 0] });
      else if (sg === "g") b.add(bx(w, s, t), look, { p: [cx, 0, 0] });
      else {
        const x = sg === "b" || sg === "c" ? cx + w / 2 - s / 2 : cx - w / 2 + s / 2;
        const y = sg === "b" || sg === "f" ? h / 4 : -h / 4;
        b.add(bx(s, h / 2 + s * 0.4, t), look, { p: [x, y, 0] });
      }
    }
  });
}
function radiusAt(prof, y) {
  for (let i = 1; i < prof.length; i++) {
    const [r0, y0] = prof[i - 1];
    const [r1, y1] = prof[i];
    if (y >= y0 && y <= y1 && y1 > y0) return r0 + (r1 - r0) * (y - y0) / (y1 - y0);
  }
  return prof[prof.length - 1][0];
}
function bandOf(prof, y0, y1, k = 1.01, n = 6, seg = 24) {
  const pts = [[radiusAt(prof, y0) * 0.97, y0]];
  for (let i = 0; i <= n; i++) {
    const y = y0 + (y1 - y0) * i / n;
    pts.push([radiusAt(prof, y) * k, y]);
  }
  pts.push([radiusAt(prof, y1) * 0.97, y1]);
  return lathe(pts, seg, 50);
}
function ovalDecal(prof, yc, hh, ha) {
  return surface(
    20,
    3,
    (u, v) => {
      const a = u * TAU;
      const th = ha * v * Math.cos(a);
      const y = yc + hh * v * Math.sin(a);
      const r = radiusAt(prof, y) + 25e-5;
      return [r * Math.sin(th), y, r * Math.cos(th)];
    },
    { closedU: true, flip: true }
  );
}
function crossings(poly, axis, v) {
  const out = [];
  const o = axis === 0 ? 1 : 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    if ((a[axis] - v) * (b[axis] - v) < 0) out.push(a[o] + (b[o] - a[o]) * (v - a[axis]) / (b[axis] - a[axis]));
  }
  return out.sort((x, y) => x - y);
}
function zlathe(pts, seg = 18, deg = 40) {
  return lathe(pts, seg, deg).rotateX(PI / 2);
}
function stickRest(obj, rest) {
  const p = obj.getObjectByName("stick");
  if (!p) return;
  p.rotation.z = rest ? PI : 0;
  p.position.y = rest ? Number(p.userData.restH ?? 0) : 0;
}
const REST_STATE = {
  desc: "false = held pose (handle down, head up: the grip convention); true = resting pose, head on the ground and handle up (lean it against a wall)",
  default: false,
  apply: (obj, v) => stickRest(obj, !!v)
};
function frameY(d) {
  const y = v3(d).normalize();
  const ref = Math.abs(y.z) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 0, 1);
  const x = new Vector3().crossVectors(y, ref).normalize();
  const z = new Vector3().crossVectors(x, y).normalize();
  return basis([x.x, x.y, x.z], [y.x, y.y, y.z], [z.x, z.y, z.z]);
}
const BALL_KINDS = [
  "soccer",
  "basketball",
  "baseball",
  "tennis",
  "bowling",
  "beach",
  "paper",
  "volleyball",
  "golf",
  "pingPong",
  "dodgeball",
  "marble",
  "bocce",
  "pallino",
  "skee",
  "snowball",
  "cannonball",
  "foam",
  "pool"
];
const BALL_R = {
  soccer: 0.11,
  basketball: 0.12,
  baseball: 0.0369,
  tennis: 0.0335,
  bowling: 0.109,
  beach: 0.2,
  paper: 0.035,
  volleyball: 0.105,
  golf: 0.02135,
  pingPong: 0.02,
  dodgeball: 0.105,
  marble: 8e-3,
  bocce: 0.0535,
  pallino: 0.02,
  skee: 0.0365,
  snowball: 0.04,
  cannonball: 0.08,
  foam: 0.1,
  pool: 0.02858
};
const BALL_TILT = {
  soccer: [0.3, 0.4, 0],
  basketball: [0.35, 0.7, 0.25],
  baseball: [0.7, 0.3, 0.2],
  tennis: [0.7, 0.3, 0.2],
  beach: [0.55, 0, 0.35],
  volleyball: [0.45, 0.6, 0],
  bocce: [0.75, 0, 0.35],
  dodgeball: [0.3, 0, 0.25],
  cannonball: [0.2, 0, 0.15]
};
const POOL = [15909915, 2052021, 13707818, 5975438, 15759898, 2001482, 8003362, 1315862];
function seamCurve(R, n, k = 0.3) {
  const a = 1 - k;
  const zc = 2 * Math.sqrt(a * k);
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = i / n * TAU;
    out.push([R * (a * Math.cos(t) + k * Math.cos(3 * t)), R * (a * Math.sin(t) - k * Math.sin(3 * t)), R * zc * Math.sin(2 * t)]);
  }
  return out;
}
function hashSpark(x, y, z) {
  const h = Math.sin(x * 12989.8 + y * 78233 + z * 37719) * 43758.5453;
  return h - Math.floor(h) > 0.93;
}
function ballInto(b, kind, c, lod = false, num = 8) {
  const r = BALL_R[kind];
  const q = lod === true ? 0.55 : lod ? lod : 1;
  const S = (w, h) => sphere(r, Math.max(8, Math.round(w * q)), Math.max(6, Math.round(h * q)));
  const main = (look, finish) => pick(c, "main", look, finish);
  const accent = (look, finish) => pick(c, "accent", look, finish);
  switch (kind) {
    case "soccer": {
      b.add(S(30, 20), main(16053488, "satin"));
      const ph = (1 + Math.sqrt(5)) / 2;
      const vs = [
        [0, 1, ph],
        [0, 1, -ph],
        [0, -1, ph],
        [0, -1, -ph],
        [1, ph, 0],
        [1, -ph, 0],
        [-1, ph, 0],
        [-1, -ph, 0],
        [ph, 0, 1],
        [ph, 0, -1],
        [-ph, 0, 1],
        [-ph, 0, -1]
      ];
      const circ = 0.349;
      const apo = circ * Math.cos(PI / 5);
      const step = 2 * PI / 5;
      const dark = accent(1908004, "satin");
      for (const v of vs) {
        let best = vs[0];
        let bd = -2;
        const V = v3(v).normalize();
        for (const o of vs) {
          if (o === v) continue;
          const d = V.dot(v3(o).normalize());
          if (d > bd) {
            bd = d;
            best = o;
          }
        }
        b.add(capPatch(v, best, (a) => apo / Math.cos(a % step - PI / 5), r * 1.008, lod ? 10 : 20, lod ? 2 : 3), dark);
      }
      break;
    }
    case "basketball": {
      b.add(S(32, 22), main(14181932, "rubber"));
      const seam = accent(2235416, "rubber");
      const w = q < 0.5 ? 0.03 : 0.02;
      const R1 = r * (q < 1 ? 1.01 : 1.003);
      const sg = q < 0.5 ? 24 : q < 1 ? 32 : 48;
      b.add(ringPatch([0, 1, 0], PI / 2 - w, PI / 2 + w, R1, sg), seam);
      b.add(ringPatch([0, 0, 1], PI / 2 - w, PI / 2 + w, R1, sg), seam);
      for (const s of [-1, 1]) b.add(ringPatch([s, 0, 0], 0.95 - w, 0.95 + w, R1, sg), seam);
      break;
    }
    case "baseball":
    case "tennis": {
      const base = kind === "baseball";
      b.add(base ? S(24, 18) : S(28, 20), base ? main(15921126, "matte") : main(13623866, "cloth"));
      const n = lod ? 48 : 96;
      const seam = seamCurve(1, n).map(v3);
      const hw = base ? 0.03 : 0.06;
      b.add(
        surface(
          1,
          n,
          (u, w) => {
            const i = Math.round(w * n) % n;
            const p = seam[i];
            const t = seam[(i + 1) % n].clone().sub(seam[(i + n - 1) % n]);
            const sd = p.clone().cross(t).normalize();
            const qq = p.clone().addScaledVector(sd, (u * 2 - 1) * hw).normalize().multiplyScalar(r * 1.003);
            return [qq.x, qq.y, qq.z];
          },
          { closedV: true, flip: true }
        ),
        base ? M(14274491, "matte") : M(16053482, "matte")
      );
      if (base) {
        const red = accent(13116972, "matte");
        const N = lod ? 20 : 36;
        const C = seamCurve(1, N * 4).map(v3);
        for (const s of [-1, 1]) {
          const pts = [];
          for (let i = 0; i < N; i++) {
            for (const [off, adv] of [
              [0.045, 0],
              [0.13, 0.04]
            ]) {
              const k = (i * 4 + Math.round(adv * 40)) % C.length;
              const p = C[k];
              const t = C[(k + 1) % C.length].clone().sub(C[(k + C.length - 1) % C.length]).normalize();
              const side = p.clone().cross(t).normalize();
              const e = p.clone().addScaledVector(side, s * off).normalize().multiplyScalar(r * 1.004);
              pts.push([e.x, e.y, e.z]);
            }
          }
          b.add(sweep(pts, r * 0.018, { closed: true, curve: "linear", seg: N * 4, radial: 3 }), red);
        }
      }
      break;
    }
    case "bowling": {
      const holes = [
        [[0.15, 0.45, 0.88], 0.11],
        [[-0.15, 0.45, 0.88], 0.11],
        [[0, 0.95, 0.3], 0.125]
      ];
      const cut = !lod;
      let g = S(32, 22);
      if (cut) g = cutCones(g, holes.map(([d, a]) => [v3(d).normalize(), a]));
      const own = c?.overridden("main");
      const c1 = 2244751;
      const c2 = 7089300;
      const swirl = (x, y, z) => {
        const n = noise3(x * 22 + 3, y * 22, z * 22, 7);
        const s = Math.sin(y * 70 + x * 25 + n * 7) * 0.5 + 0.5;
        return mix(c1, c2, s * 0.85).lerp(new Color(856624), Math.max(0, n - 0.6));
      };
      b.add(own ? g : paint(g, swirl), own ? c.m("main") : "vc.gloss");
      const hole = accent(723726, "matte");
      for (const [d, ar] of holes) {
        if (!cut) {
          b.add(capPatch(d, [0, 1, 0], () => ar, r * 1.004, 14, 2), hole);
          continue;
        }
        const col = ringPatch(d, ar + 0.015, ar + 0.24, r * 1.002, 24, 3);
        b.add(own ? col : paint(col, swirl), own ? c.m("main") : "vc.gloss");
        fingerHole(b, d, ar, r, r * 0.45, hole, M(1711411, "gloss"));
      }
      break;
    }
    case "beach": {
      const cols = [15022139, 16250090, 3043288, 16250090, 15975971, 16250090];
      const g = paint(
        sphere(r, lod ? 18 : 36, lod ? 10 : 18),
        (x, _y, z) => {
          const a = Math.atan2(z, x);
          return cols[Math.floor((a + PI) / TAU * 6 + 1e-4) % 6];
        },
        true
      );
      b.add(g, "vc.gloss");
      for (const s of [-1, 1]) b.add(capPatch([0, s, 0], [1, 0, 0], () => 0.2, r * 1.002, lod ? 14 : 28, 2), "plastic.white");
      b.add(ringPatch([0, 1, 0], 0.2, 0.235, r * 1.0022, lod ? 14 : 28), M(15022139, "gloss"));
      if (!lod) {
        b.add(capPatch([0.12, 1, 0], [1, 0, 0], () => 0.05, r * 1.003, 12, 1), M(14210248, "plastic"));
        b.add(capPatch([0.12, 1, 0], [1, 0, 0], () => 0.025, r * 1.004, 10, 1), M(15022139, "gloss"));
      }
      break;
    }
    case "paper":
      b.add(blob(r, { seed: 5, amp: 0.24, freq: 2.6, detail: lod ? 2 : 5 }), main("paper.white"));
      break;
    case "volleyball": {
      const n = lod ? 6 : 9;
      const pal = [2774982, 16106776, 16053486];
      const g = cubeSphere(r, n, (axis, sign, i, j) => {
        const idx = axis === 1 ? i : j;
        const stripe = Math.floor(idx * 3 / n);
        return pal[(stripe + axis + (sign > 0 ? 0 : 1)) % 3];
      });
      b.add(g, "vc.satin");
      break;
    }
    case "golf": {
      b.add(blob(r, { amp: 0, detail: lod ? 5 : 6, smoothDeg: 180 }), main(16185074, "gloss"));
      if (!lod) {
        const n = 120;
        for (let i = 0; i < n; i++) {
          const y = 1 - 2 * (i + 0.5) / n;
          const rr = Math.sqrt(1 - y * y);
          const a = i * 2.39996;
          const d = [Math.cos(a) * rr, y, Math.sin(a) * rr];
          b.add(capPatch(d, [0, 1, 0], () => 0.1, r * 1.003, 8, 1), M(14606297, "gloss"));
        }
      }
      break;
    }
    case "pingPong":
      b.add(S(30, 22), main(16316660, "matte"));
      if (!lod) {
        b.add(ringPatch([0, 1, 0], PI / 2 - 0.012, PI / 2 + 0.012, r * 1.003, 48), M(15132384, "matte"));
        for (let k = 0; k < 3; k++) b.add(capPatch([(k - 1) * 0.16, 0.25, 1], [0, 1, 0], (a) => 0.05 * (Math.cos(a * 5) > 0.3 ? 1 : 0.45), r * 1.002, 10, 1), M(15039006, "matte"));
      }
      break;
    case "dodgeball": {
      const g = tint(S(28, 20), (x, y, z) => 0.9 + 0.1 * noise3(x * 300, y * 300, z * 300, 2));
      b.add(g, main(13777459, "rubber"));
      if (!lod) {
        b.add(ringPatch([0, 1, 0], PI / 2 - 0.012, PI / 2 + 0.012, r * 1.003, 48), accent(11020836, "rubber"));
        b.add(capPatch([0, 1, 0], [1, 0, 0], () => 0.05, r * 1.002, 12, 1), accent(8198936, "rubber"));
      }
      break;
    }
    case "marble": {
      b.add(sphere(r, 24, 16), "glass.tinted");
      const sw = accent(3112416, "gloss");
      for (let k = 0; k < 3; k++) b.add(petal(r * 1.3, r * 0.5, { cup: 0.5, curl: 0.5, segU: 5, segV: 3 }).translate(0, -r * 0.62, 0).scale(0.95, 0.95, 0.95).rotateY(k * TAU / 3), sw);
      break;
    }
    case "bocce": {
      b.add(S(32, 22), main(12071470, "gloss"));
      const groove = accent(4854802, "matte");
      for (const s of [-1, 1]) for (const a of [0.22, 0.42, 0.62]) b.add(ringPatch([0, s, 0], a - 0.012, a + 0.012, r * 1.0015, lod ? 20 : 36), groove);
      break;
    }
    case "pallino": {
      b.add(tint(S(28, 20), (x, y, z) => 0.94 + 0.06 * noise3(x * 400, y * 400, z * 400, 6)), main(15980097, "gloss"));
      b.add(ringPatch([0, 1, 0], PI / 2 - 0.09, PI / 2 + 0.09, r * 1.0045, 56, 3), accent(1908002, "gloss"));
      break;
    }
    case "skee": {
      const g = S(28, 20);
      tint(g, (x, y, z) => 0.86 + 0.14 * Math.sin(y * 260 + noise3(x * 80, y * 80, z * 80, 4) * 3));
      b.add(g, main("wood.mid"));
      break;
    }
    case "snowball": {
      const g = blob(r, { seed: 4, amp: 0.07, freq: 2.4, detail: lod ? 3 : 6, smoothDeg: 70 });
      tint(g, (x, y, z) => {
        const n = noise3(x * 90, y * 90, z * 90, 3);
        const sp = hashSpark(x, y, z);
        return sp ? [1.08, 1.08, 1.1] : [0.9 + 0.08 * n, 0.93 + 0.07 * n, 0.98 + 0.02 * n];
      });
      b.add(g, main("snow"));
      break;
    }
    case "cannonball":
      b.add(tint(S(30, 22), (x, y, z) => 0.85 + 0.15 * noise3(x * 120, y * 120, z * 120, 5)), main("metal.iron"));
      b.add(ringPatch([0, 0, 1], PI / 2 - 0.01, PI / 2 + 0.01, r * (lod ? 1.01 : 1.003), lod ? 24 : 48), accent("metal.dark"));
      b.add(capPatch([0, 1, 0], [1, 0, 0], () => 0.09, r * 1.0015, 12, 1), accent("metal.dark"));
      break;
    case "foam": {
      const g = blob(r, { amp: 4e-3, freq: 9, detail: lod ? 6 : 11, smoothDeg: 180 });
      tint(g, (x, y, z) => {
        const n = noise3(x * 260, y * 260, z * 260, 9);
        return n > 0.72 ? 0.62 : 0.93 + 0.07 * noise3(x * 60, y * 60, z * 60, 2);
      });
      b.add(g, main(15895592, "matte"));
      b.add(ringPatch([0, 1, 0], PI / 2 - 0.012, PI / 2 + 0.012, r * 1.004, lod ? 24 : 48), main(14186012, "matte"));
      break;
    }
    case "pool": {
      const n = Math.max(1, Math.min(15, Math.round(num)));
      const col = POOL[(n - 1) % 8];
      if (n <= 8) b.add(S(32, 22), main(col, "gloss"));
      else b.add(paint(S(32, 22), (_x, y) => Math.abs(y) < r * 0.55 ? col : 16184298, true), "vc.gloss");
      b.add(capPatch([0, 0, 1], [0, 1, 0], () => 0.42, r * 1.006, lod ? 12 : 24, 4), M(16316142, "gloss"));
      if (!lod) {
        const R0 = r * 1.006 + 1e-4;
        for (const g of strokeText(String(n), r * 0.42, r * 0.075)) {
          const pa = g.getAttribute("position");
          for (let i = 0; i < pa.count; i++) {
            const d = v3([pa.getX(i), pa.getY(i), R0]).normalize().multiplyScalar(R0 + pa.getZ(i));
            pa.setXYZ(i, d.x, d.y, d.z);
          }
          g.computeVertexNormals();
          b.add(g, "ink");
        }
      }
      break;
    }
  }
}
const RACKETS = {
  tennis: { L: 0.685, W: 0.255, H: 0.33, fw: 65e-4, ft: 0.011, pinch: 0.08, hl: 0.19, hr: 0.016, mains: 16, crosses: 19, sr: 7e-4, arm: 0.6 },
  badminton: { L: 0.665, W: 0.2, H: 0.235, fw: 34e-4, ft: 46e-4, pinch: 0.06, hl: 0.2, hr: 0.0125, mains: 20, crosses: 21, sr: 45e-5, arm: 0 },
  squash: { L: 0.686, W: 0.215, H: 0.27, fw: 52e-4, ft: 95e-4, pinch: 0.45, hl: 0.2, hr: 0.0145, mains: 14, crosses: 18, sr: 7e-4, arm: 0.42 }
};
function racketLoop(W, H, cy, pinch, n = 56) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU;
    const s = Math.sin(a);
    let x = W / 2 * Math.cos(a);
    if (s < 0) x *= 1 - pinch * Math.pow(-s, 1.5);
    out.push([x, cy + H / 2 * s, 0]);
  }
  return out;
}
function racketPoint(W, H, cy, pinch, a) {
  const s = Math.sin(a);
  let x = W / 2 * Math.cos(a);
  if (s < 0) x *= 1 - pinch * Math.pow(-s, 1.5);
  return [x, cy + H / 2 * s, 0];
}
const CLUBS = {
  putter: { L: 0.865, lie: 1.92 },
  iron: { L: 0.95, lie: 2.06 },
  driver: { L: 1.13, lie: 2.13 }
};
const GRIP_PROFILE = [
  [0, 0],
  [0.0128, 0],
  [0.0142, 4e-3],
  [0.0134, 0.014],
  [0.0118, 0.12],
  [0.0102, 0.25],
  [82e-4, 0.27]
];
const gear = {
  ball: {
    desc: 'Sports ball family at real size (soccer 22 cm, basketball 24 cm, beach 40 cm ... marble 1.6 cm) resting on y = 0; anchor "ball" at the centre (spin / physics pivot, radius = its height); pool balls take params.number 1-15',
    category: "sports",
    tags: ["ball", "soccer", "football", "basketball", "baseball", "tennis", "bowling", "beach ball", "volleyball", "golf", "ping pong", "dodgeball", "marble", "bocce", "skee-ball", "snowball", "cannonball", "pool", "billiards", "throw"],
    variants: BALL_KINDS,
    slots: { main: "paint.white", accent: "ink" },
    anchors: ["ball", "grip"],
    tool: { shape: "compact", forward: [0, 0, 1] },
    heroScale: 1.2,
    params: { number: "pool ball number 1-15 (default 8; 9-15 are striped)" },
    gallery: Object.fromEntries(BALL_KINDS.map((k) => [k, { variant: k }])),
    build(c) {
      const kind = c.variant;
      const r = BALL_R[kind] ?? 0.11;
      ballInto(c.b.at({ p: [0, r, 0], r: BALL_TILT[kind] ?? [0, 0, 0] }), kind, c, false, c.param("number", 8));
      c.b.mark("ball", [0, r, 0]);
      c.b.mark("grip", [0, r, 0], GRIP);
    }
  },
  bat: {
    desc: "Baseball bat, 0.84 m: turned natural ash with a dark logo band and black grip tape on the bottom quarter (wood) or aluminium (metal); built handle-down / barrel-up, rest state stands it barrel-down",
    category: "sports",
    tags: ["bat", "baseball", "softball", "swing", "batting", "hit"],
    variants: ["wood", "metal"],
    slots: { body: "wood.light", barrel: "paint.dark", grip: "rubber.black", band: "paint.primary" },
    anchors: ["grip", "grip2", "tip", "strike"],
    tool: { shape: "stick", forward: [0, 1, 0], twoHanded: "grip2" },
    heroScale: 1.1,
    states: { rest: REST_STATE },
    gallery: { metal: { variant: "metal" }, rest: { state: { rest: true } } },
    build(c) {
      const b = c.b.part("stick");
      b.p.g.userData.restH = 0.842;
      const metal = c.variant === "metal";
      const prof = [
        [0, 0],
        [0.024, 0],
        [0.0262, 3e-3],
        [0.0262, 0.011],
        [0.0236, 0.015],
        [0.0145, 0.019],
        [0.0124, 0.026],
        [0.0118, 0.2],
        [0.0136, 0.32],
        [0.019, 0.44],
        [0.0272, 0.55],
        [0.0316, 0.64],
        [0.0331, 0.72],
        [0.0331, 0.8],
        [0.0312, 0.832],
        [0.023, 0.84],
        [0, 0.842]
      ];
      const body = lathe(prof, 24, 40);
      if (!metal) tint(body, (x, y, z) => 0.92 + 0.08 * Math.sin(y * 90 + Math.atan2(z, x) * 2 + noise3(x * 90, y * 6, z * 90, 3) * 3));
      b.add(body, metal ? c.m("body", "metal.brushed") : c.m("body"));
      const grip = bandOf(prof, 0.02, 0.21, 1.1, 10);
      tint(grip, (x, y, z) => Math.sin(y * 230 + Math.atan2(z, x)) > 0.6 ? 0.6 : 1);
      b.add(grip, c.m("grip"));
      if (metal) {
        b.add(bandOf(prof, 0.5, 0.62, 1.006, 6), c.m("band"));
        b.add(lathe([[0, 0.835], [0.03, 0.835], [0.032, 0.84], [0.026, 0.848], [0, 0.85]], 24, 40), "rubber.black");
      } else {
        b.add(bandOf(prof, 0.575, 0.59, 1.006, 2), c.m("barrel"));
        b.add(bandOf(prof, 0.605, 0.611, 1.006, 2), c.m("barrel"));
        b.add(ovalDecal(prof, 0.68, 0.045, 0.36), c.m("barrel"));
        b.add(lathe([[0, 0.8415], [0.016, 0.8415], [0.018, 0.8422], [0, 0.8428]], 24, 40), M(7227946, "satin"));
      }
      b.mark("grip", [0, 0.1, 0], GRIP);
      b.mark("grip2", [0, 0.19, 0], GRIP);
      b.mark("strike", [0, 0.7, 0.034]);
      b.mark("tip", [0, 0.842, 0]);
    }
  },
  racket: {
    desc: "Racket: tennis (0.69 m, open throat), badminton (0.67 m, thin steel shaft) or squash (teardrop head); strung face faces +Z, handle down",
    category: "sports",
    tags: ["racket", "racquet", "tennis", "badminton", "squash", "swing", "serve"],
    variants: ["tennis", "badminton", "squash"],
    slots: { frame: "paint.primary", accent: "paint.dark", strings: "paint.white", grip: "plastic.dark", wrap: "paint.white" },
    anchors: ["grip", "face", "tip"],
    tool: { shape: "stick", forward: [0, 1, 0] },
    heroScale: 1.1,
    gallery: { badminton: { variant: "badminton" }, squash: { variant: "squash" } },
    build(c) {
      const b = c.b;
      const R = RACKETS[c.variant] ?? RACKETS.tennis;
      const cy = R.L - R.H / 2;
      const frame = c.m("frame");
      const accent = c.m("accent");
      const loop = racketLoop(R.W, R.H, cy, R.pinch);
      b.add(sweep(loop, () => [R.fw, R.ft], { closed: true, seg: 72, radial: 10, up: [0, 0, 1] }), frame);
      const arcPts = (a0, a1, k = 1) => {
        const out = [];
        for (let i = 0; i <= 8; i++) {
          const p = racketPoint(R.W * k, R.H * k, cy, R.pinch, a0 + (a1 - a0) * i / 8);
          out.push(p);
        }
        return out;
      };
      b.add(sweep(arcPts(PI / 2 - 0.55, PI / 2 + 0.55, 1.002), () => [R.fw * 1.2, R.ft * 0.75], { seg: 16, radial: 8, up: [0, 0, 1], caps: "round" }), accent);
      if (c.variant !== "badminton") {
        for (const a of [0, PI]) b.add(sweep(arcPts(a - 0.35, a + 0.35), () => [R.fw * 1.08, R.ft * 1.06], { seg: 14, radial: 10, up: [0, 0, 1], caps: true }), accent);
      }
      const inset = R.fw * 1.6;
      const inner = racketLoop(R.W - 2 * inset, R.H - 2 * inset, cy, R.pinch, 72).map((p) => [p[0], p[1]]);
      const lines = [];
      const iw = (R.W - 2 * inset) * 0.96;
      for (let i = 0; i < R.mains; i++) {
        const x = (i - (R.mains - 1) / 2) * (iw / R.mains);
        const ys = crossings(inner, 0, x);
        if (ys.length >= 2) lines.push([[x, ys[0], R.sr * 0.8], [x, ys[ys.length - 1], R.sr * 0.8]]);
      }
      const ih = (R.H - 2 * inset) * 0.96;
      for (let j = 0; j < R.crosses; j++) {
        const y = cy + (j - (R.crosses - 1) / 2) * (ih / R.crosses);
        const xs = crossings(inner, 1, y);
        if (xs.length >= 2) lines.push([[xs[0], y, -R.sr * 0.8], [xs[xs.length - 1], y, -R.sr * 0.8]]);
      }
      b.add(strands(lines, R.sr), c.m("strings"));
      handle(b, { type: "wrapped", len: R.hl, r: R.hr, oval: 0.84, look: c.m("grip"), accent: c.m("wrap"), at: 0.45 });
      b.add(lathe([[R.hr * 0.9, R.hl - 4e-3], [R.hr * 0.95, R.hl + 8e-3], [R.hr * 0.55, R.hl + 0.03], [0, R.hl + 0.034]], 16, 40), accent);
      const bottom = cy - R.H / 2;
      if (R.arm === 0) {
        b.add(rod([0, R.hl + 0.02, 0], [0, bottom + R.fw, 0], 36e-4, 32e-4, 10), "metal.chrome");
        b.add(lathe([[0, -0.012], [45e-4, -0.012], [6e-3, -2e-3], [7e-3, 2e-3], [0, 4e-3]], 14, 40), accent, { p: [0, bottom, 0] });
      } else {
        for (const s of [-1, 1]) {
          const end = racketPoint(R.W, R.H, cy, R.pinch, -PI / 2 + s * R.arm);
          b.add(sweep([[0, R.hl + 0.02, 0], [s * 0.012, R.hl + 0.07, 0], [end[0] * 0.75, end[1] - 0.025, 0], end], () => [R.fw * 1.05, R.ft], { seg: 18, radial: 10, up: [0, 0, 1], caps: true }), frame);
        }
      }
      b.mark("face", [0, cy, 0]);
      b.mark("tip", [0, R.L, 0]);
    }
  },
  shuttlecock: {
    desc: "Badminton shuttlecock, 8.5 cm: cork nose in white kid leather, 16 overlapping feathers tied with two thread rings; nose down on y = 0",
    category: "sports",
    tags: ["shuttlecock", "shuttle", "birdie", "badminton", "feather"],
    slots: { nose: "paint.white", feathers: "paper.white", thread: "paint.primary" },
    anchors: ["nose", "grip"],
    tool: { shape: "compact", forward: [0, -1, 0] },
    heroScale: 1.6,
    build(c) {
      const b = c.b;
      const rN = 0.0128;
      b.add(lathe([[0, 0], [rN * 0.5, rN * 0.13], [rN * 0.87, rN * 0.5], [rN, rN], [rN, rN + 6e-3], [rN * 0.86, rN + 78e-4], [0, rN + 78e-4]], 20, 40), c.m("nose"));
      b.add(torus(rN * 1.004, 11e-4, 4, 28).rotateX(PI / 2), c.m("thread"), { p: [0, rN + 3e-3, 0] });
      const n = 16;
      const y0 = rN + 5e-3;
      const r0 = 0.0108;
      const len = 0.07;
      const tilt = Math.atan((0.033 - r0) / len);
      const fe = doubleSided(c.slot("feathers"));
      const quill = M(15196626, "satin");
      for (let k = 0; k < n; k++) {
        const phi = k / n * TAU;
        const rr = r0 + k % 2 * 8e-4;
        const d = [Math.sin(tilt) * Math.sin(phi), Math.cos(tilt), Math.sin(tilt) * Math.cos(phi)];
        const s = [Math.sin(phi) * (rr + 6e-4), y0, Math.cos(phi) * (rr + 6e-4)];
        b.add(rod(s, [s[0] + d[0] * len * 0.9, s[1] + d[1] * len * 0.9, s[2] + d[2] * len * 0.9], 6e-4, 4e-4, 3), quill);
      }
      const skirt = surface(
        n * 4,
        6,
        (u, w) => {
          const a = u * TAU;
          const scallop = Math.sqrt(Math.abs(Math.sin(u * n * PI)));
          const t = w * (0.9 + 0.1 * scallop);
          const rr = r0 + len * t * Math.sin(tilt) + 8e-4 * Math.sin(u * n * TAU);
          return [Math.sin(a) * rr, y0 + len * t * Math.cos(tilt), Math.cos(a) * rr];
        },
        { closedU: true }
      );
      tint(skirt, (x, y, z) => 0.9 + 0.1 * Math.abs(Math.sin(Math.atan2(x, z) * n * 0.5 + y * 0)));
      b.add(skirt, fe);
      for (const t of [0.4, 0.6]) {
        const y = y0 + len * t * Math.cos(tilt);
        const rr = r0 + len * t * Math.sin(tilt) + 16e-4;
        b.add(torus(rr, 8e-4, 4, 36).rotateX(PI / 2), c.m("thread"), { p: [0, y, 0] });
      }
      b.mark("nose", [0, 0, 0], aim([0, -1, 0], [0, 0, 1]));
      b.mark("grip", [0, 0.05, 0], GRIP);
    }
  },
  paddle: {
    desc: "Table-tennis paddle, 26 cm: laminated wood blade with red (front, +Z) and black rubbers, flared handle with a badge; handle down",
    category: "sports",
    tags: ["paddle", "ping pong", "table tennis", "bat", "racket"],
    slots: { rubber: "lacquer.red", back: "rubber.black", wood: "wood.light", handle: "wood.mid", badge: "paint.primary" },
    anchors: ["grip", "blade", "tip"],
    tool: { shape: "stick", forward: [0, 1, 0] },
    heroScale: 1.2,
    build(c) {
      const b = c.b;
      const a = 0.075;
      const bb = 0.08;
      const cy = 0.168;
      const ell = (ra, rb, t02 = 0, t1 = TAU, n = 44) => {
        const out = [];
        for (let i = 0; i < n; i++) {
          const t = t02 + (t1 - t02) * i / (n - 1);
          out.push([Math.cos(t) * ra, cy + Math.sin(t) * rb]);
        }
        return out;
      };
      const wood = ext(polyShape(ell(a, bb, 0, TAU, 48).slice(0, 47)), 58e-4, 11e-4, 2, 10);
      tint(wood, (_x, _y, z) => Math.abs(z) < 26e-4 ? 1 : 0.86);
      b.add(wood, c.m("wood"));
      const cut = cy - bb + 0.036;
      const t0 = Math.asin((cut - cy) / (bb - 15e-4));
      const rubber = (z, look) => b.add(ext(polyShape(ell(a - 15e-4, bb - 15e-4, t0, PI - t0, 40)), 16e-4, 4e-4, 1, 10), look, { p: [0, 0, z] });
      rubber(52e-4, c.m("rubber"));
      rubber(-52e-4, c.m("back"));
      const top = cut - 4e-3;
      b.add(
        sweep(
          [
            [0, 0, 0],
            [0, top * 0.5, 0],
            [0, top, 0]
          ],
          (t) => {
            const flareBot = 1 + 0.25 * Math.exp(-Math.pow(t / 0.12, 2));
            const flareTop = 1 + 0.9 * Math.pow(Math.max(0, t - 0.7) / 0.3, 2);
            return [0.0125 * flareBot * flareTop, 0.0115 * flareBot * (1 - 0.35 * Math.max(0, t - 0.7) / 0.3)];
          },
          { seg: 16, radial: 14, caps: ["round", true], up: [0, 0, 1] }
        ),
        c.m("handle")
      );
      for (const s of [-1, 1]) b.add(rbox(4e-3, top * 0.8, 0.019, 15e-4), c.m("wood"), { p: [s * 0.0128, top * 0.45, 0] });
      b.add(rbox(0.014, 0.022, 3e-3, 12e-4), c.m("badge"), { p: [0, top * 0.55, 0.0112] });
      b.mark("grip", [0, 0.05, 0], GRIP);
      b.mark("blade", [0, cy + 0.01, 62e-4]);
      b.mark("tip", [0, cy + bb, 0]);
    }
  },
  golfClub: {
    desc: "Golf club: putter (0.87 m, 11 cm blade with sight line), iron (0.95 m, grooved 6 cm face) or driver (1.13 m, 460cc 12 cm head); rubber grip, tapered steel shaft and hosel cone; built handle-down with the head up, face +Z; rest state flips it head-down",
    category: "sports",
    tags: ["golf", "club", "putter", "driver", "iron", "mini golf", "swing"],
    variants: ["putter", "iron", "driver"],
    slots: { head: "metal.chrome", crown: "paint.dark", grip: "rubber.grip", shaft: "metal.steel", accent: "paint.primary" },
    anchors: ["grip", "grip2", "face", "tip"],
    tool: { shape: "stick", forward: [0, 1, 0], twoHanded: "grip2" },
    heroScale: 1.1,
    states: { rest: REST_STATE },
    gallery: { iron: { variant: "iron" }, driver: { variant: "driver" }, rest: { variant: "iron", state: { rest: true } } },
    build(c) {
      const b = c.b.part("stick");
      const v = c.variant;
      const K = CLUBS[v] ?? CLUBS.putter;
      const grip = lathe(GRIP_PROFILE, 18, 40);
      tint(grip, (x, y, z) => Math.sin(Math.atan2(z, x) * 9) > 0.6 && y > 0.02 ? 0.8 : 1);
      b.add(grip, c.m("grip"));
      b.add(bandOf(GRIP_PROFILE, 0.226, 0.24, 1.01, 2), c.m("accent"));
      const L = K.L;
      const shaftTop = L - 0.02;
      b.add(rod([0, 0.26, 0], [0, shaftTop, 0], 7e-3, 45e-4, 12), c.m("shaft"));
      for (const y of [0.42, 0.55]) b.add(lathe([[66e-4, y], [69e-4, y + 2e-3], [66e-4, y + 4e-3]], 12, 40), c.m("shaft"));
      b.add(lathe([[45e-4, shaftTop - 0.012], [56e-4, shaftTop - 0.011], [56e-4, shaftTop - 2e-3], [47e-4, shaftTop]], 12, 40), "ink");
      b.add(lathe([[47e-4, shaftTop], [62e-4, shaftTop + 8e-3], [85e-4, shaftTop + 0.02], [0, shaftTop + 0.021]], 14, 40), c.m("head"));
      const hx = [-Math.sin(K.lie), -Math.cos(K.lie), 0];
      const hy = [-hx[1], hx[0], 0];
      const head = c.m("head");
      const S = [0, L, 0];
      const place = (hoselX, hH, s = 1) => {
        const O = [S[0] - (hx[0] * hoselX + hy[0] * hH) * s, S[1] - (hx[1] * hoselX + hy[1] * hH) * s, 0];
        return b.at({ p: O, r: basis(hx, hy, [0, 0, 1]), s });
      };
      let face = [0, 0, 0];
      let top = L;
      if (v === "driver") {
        const hb = place(0.012, 0.03, 1.12);
        const cx = 0.065;
        const cy = 0.026;
        const cz = -0.028;
        const flat = (g) => {
          const p = g.getAttribute("position");
          for (let i = 0; i < p.count; i++) {
            const z = p.getZ(i);
            if (z > 0.038) p.setZ(i, 0.038 + (z - 0.038) * 0.2);
          }
          g.computeVertexNormals();
          return g;
        };
        const dome = [];
        const bowl = [];
        for (let i = 0; i <= 10; i++) {
          const t = i / 10 * (PI / 2);
          dome.push([Math.cos(t), Math.sin(t)]);
          bowl.push([Math.sin(t), -Math.cos(t)]);
        }
        const crown = flat(lathe(dome, 32, 0).scale(0.06, 0.032, 0.056));
        const sole = flat(lathe(bowl, 32, 0).scale(0.06, 0.02, 0.056));
        hb.add(crown, c.m("crown"), { p: [cx, cy, cz] });
        hb.add(sole, head, { p: [cx, cy, cz] });
        const facePts = [];
        for (let i = 0; i <= 24; i++) {
          const a = i / 24 * PI;
          facePts.push([Math.cos(a) * 0.042, Math.sin(a) * 0.0215]);
        }
        for (let i = 0; i <= 24; i++) {
          const a = PI + i / 24 * PI;
          facePts.push([Math.cos(a) * 0.042, Math.sin(a) * 0.0127]);
        }
        hb.add(ext(polyShape(facePts), 4e-3, 6e-4, 1, 4), "metal.brushed", { p: [cx, cy, cz + 0.0405] });
        for (let k = 0; k < 4; k++) hb.add(cbox(0.06, 12e-4, 1e-3), "ink", { p: [cx, cy - 6e-3 + k * 55e-4, cz + 0.0432] });
        const onShell = (x0, x1, z0, z1, ry, off) => surface(4, 8, (u, w) => {
          const x = x0 + (x1 - x0) * u;
          const z = z0 + (z1 - z0) * w;
          const h = Math.sqrt(Math.max(0, 1 - (x / 0.06) ** 2 - (z / 0.056) ** 2));
          return [cx + x, cy + Math.sign(ry) * (Math.abs(ry) * h + off), cz + z];
        }, { flip: ry > 0 });
        hb.add(onShell(-6e-3, 6e-3, -1e-3, 0.029, 0.032, 4e-4), c.m("accent"));
        hb.add(onShell(-0.015, 0.035, -0.025, 5e-3, -0.02, 4e-4), c.m("accent"));
        hb.add(rod([0.024, 0.02, -6e-3], [0.012, 0.0312, 0], 9e-3, 77e-4, 12), head);
        face = hb.point([cx, cy, cz + 0.042]);
        top = hb.point([cx, cy + 0.06, cz])[1];
      } else if (v === "iron") {
        const hb = place(8e-3, 0.026, 1.22);
        const shape = roundShape(
          [
            [0, 0],
            [0.074, 0],
            [0.081, 0.012],
            [0.08, 0.05],
            [0.07, 0.056],
            [0.018, 0.034],
            [0, 0.025]
          ],
          6e-3
        );
        hb.add(ext(shape, 0.016, 2e-3, 2, 10), head);
        for (let k = 0; k < 5; k++) hb.add(cbox(0.052 - k * 3e-3, 34e-4, 1e-3), "ink", { p: [0.042, 7e-3 + k * 68e-4, 0.0102] });
        hb.add(rbox(0.045, 0.018, 3e-3, 12e-4), c.m("accent"), { p: [0.046, 0.019, -0.0105] });
        hb.add(lathe([[0, 0], [75e-4, 0], [7e-3, 0.03], [0, 0.032]], 12, 40), head, { p: [4e-3, 0.02, 4e-3], r: [0, 0, 0.45] });
        face = hb.point([0.042, 0.022, 0.0105]);
        top = hb.point([0.07, 0.056, 0])[1];
      } else {
        const hb = place(0.016, 0.034, 1);
        hb.add(rbox(0.11, 0.03, 0.025, 5e-3), head, { p: [0.055, 0.015, -75e-4] });
        hb.add(rbox(0.088, 0.012, 0.024, 4e-3), head, { p: [0.055, 6e-3, -0.03] });
        hb.add(rbox(0.07, 0.016, 2e-3, 8e-4), c.m("accent"), { p: [0.055, 0.015, 52e-4] });
        hb.add(rbox(4e-3, 12e-4, 0.042, 5e-4), "paint.white", { p: [0.055, 0.0303, -0.016] });
        hb.add(rbox(0.06, 12e-4, 3e-3, 5e-4), "paint.white", { p: [0.055, 0.0303, -2e-3] });
        hb.add(rod([0.016, 0.029, 0], [0.016, 0.036, 0], 62e-4, 68e-4, 12), head);
        face = hb.point([0.055, 0.015, 65e-4]);
        top = hb.point([0.11, 0.03, 0])[1];
      }
      b.p.g.userData.restH = Math.max(top, L + 0.03);
      b.mark("grip", [0, 0.11, 0], GRIP);
      b.mark("grip2", [0, 0.2, 0], GRIP);
      b.mark("face", face);
      b.mark("tip", face);
    }
  },
  golfTee: {
    desc: "Golf tee, 5.4 cm peg (point down on y = 0) in bright plastic (yellow, white, red) or natural wood, with an optional dimpled golf ball seated on its cup",
    category: "sports",
    tags: ["golf", "tee", "peg", "driving range"],
    variants: ["yellow", "white", "red", "wood"],
    slots: { tee: "paint.primary", ball: "paint.white" },
    anchors: ["top", "grip"],
    tool: { shape: "compact", forward: [0, 1, 0] },
    heroScale: 2,
    states: { ball: { desc: "golf ball sitting on the tee", default: true, apply: (obj, v) => show(obj, "ball", !!v) } },
    gallery: { bare: { state: { ball: false } }, white: { variant: "white" }, red: { variant: "red", state: { ball: false } }, wood: { variant: "wood" } },
    build(c) {
      const b = c.b;
      const looks = { yellow: M(16040476, "gloss"), white: M(16184816, "gloss"), red: M(14168106, "gloss"), wood: "wood.light" };
      const tee = c.overridden("tee") ? c.m("tee") : looks[c.variant] ?? looks.yellow;
      b.add(
        lathe(
          [
            [0, 0],
            [12e-4, 2e-3],
            [24e-4, 0.012],
            [26e-4, 0.042],
            [4e-3, 0.048],
            [66e-4, 0.053],
            [63e-4, 0.0545],
            [4e-3, 0.0532],
            [0, 0.0526]
          ],
          16,
          40
        ),
        tee
      );
      const r = BALL_R.golf;
      ballInto(b.part("ball", { p: [0, 0.0526 + r * 0.92, 0] }), "golf", void 0);
      b.mark("top", [0, 0.053, 0]);
      b.mark("grip", [0, 0.03, 0], GRIP);
    }
  },
  golfHole: {
    desc: 'Golf hole: a 1.2 m turf plug with a lighter fringe (green) or a 0.9 m mini-golf tile with corner-posted rails and a rubber tee mat at the +Z end (mini); white cup liner, banded 8 mm flag pin; "cup" = cup floor, "flagTop" = top of the pin, "top" = ball start',
    category: "sports",
    tags: ["golf", "hole", "cup", "flag", "pin", "green", "mini golf", "putting"],
    variants: ["green", "mini"],
    slots: { turf: "grass", body: "soil", cup: "plastic.white", pole: "paint.white", band: "paint.primary", flag: "fabric.accent", trim: "wood.mid" },
    anchors: ["cup", "flagTop", "top"],
    heroScale: 1,
    states: { flag: { desc: "flag pin in the cup (false = pin pulled out)", default: true, apply: (obj, v) => show(obj, "pin", !!v) } },
    gallery: { mini: { variant: "mini" }, noFlag: { variant: "mini", state: { flag: false } } },
    build(c) {
      const b = c.b;
      const mini = c.variant === "mini";
      const H = 0.14;
      const cupR = 0.054;
      const cz = mini ? -0.15 : 0;
      const half = 0.45;
      const R = 0.6;
      const holeR = cupR + 12e-4;
      const outline = () => {
        const s = mini ? rrectShape(0.9, 0.9, 0.05) : polyShape(circlePts(R, 64));
        s.holes.push(polyShape(circlePts(holeR, 28, 0, -cz, true)));
        return s;
      };
      const bodyTop = H - 4e-3;
      b.add(ext(outline(), bodyTop - 0.012, 6e-3, 2, 10).rotateX(-PI / 2).translate(0, bodyTop / 2, 0), mini ? c.m("body", "wood.painted") : c.m("body"));
      const edge = (a) => {
        if (!mini) return [Math.cos(a) * R, Math.sin(a) * R];
        const dx = Math.cos(a);
        const dz = Math.sin(a);
        const h = half - 2e-3;
        const tx = Math.abs(dx) > 1e-6 ? h / Math.abs(dx) : 1e9;
        const tz = dz > 1e-6 ? (h - cz) / dz : dz < -1e-6 ? (h + cz) / -dz : 1e9;
        const t = Math.min(tx, tz);
        return [dx * t, cz + dz * t];
      };
      const NU = 96;
      const NV = 14;
      const top = surface(
        NU,
        NV,
        (u, v) => {
          const a = u * TAU;
          const e = edge(a);
          const x0 = Math.cos(a) * holeR;
          const z0 = cz + Math.sin(a) * holeR;
          const k = Math.pow(v, 1.6);
          return [x0 + (e[0] - x0) * k, H, z0 + (e[1] - z0) * k];
        },
        { closedU: true }
      );
      const nrm = top.getAttribute("normal");
      for (let i = 0; i < nrm.count; i++) nrm.setXYZ(i, 0, 1, 0);
      if (!mini) tint(top, (x, _y, z) => Math.hypot(x, z) > 0.5 ? 1.18 : Math.floor((x + 0.6) / 0.15) % 2 ? 0.9 : 1);
      else tint(top, (x, _y, z) => 0.94 + 0.06 * noise3(x * 30, 0, z * 30, 4));
      const turfLook = mini ? pick(c, "turf", 4103244, "cloth") : c.m("turf");
      b.add(top, turfLook);
      if (!mini) b.add(lathe([[R + 5e-4, H - 0.03], [R + 5e-4, H]], 64, 40), turfLook);
      b.add(annulus(holeR - 4e-4, holeR + 2e-4, 28).rotateX(-PI / 2), "paint.dark", { p: [0, H + 3e-4, cz] });
      b.add(lathe([[holeR, H - 2e-3], [holeR, H - 0.022]], 28, 40), M(3811868, "matte"), { p: [0, 0, cz] });
      vessel(b.at({ p: [0, H - 0.125, cz] }), { profile: "beaker", h: 0.1, r: cupR - 1e-3, look: c.m("cup"), lip: "flat" });
      b.add(torus(cupR - 3e-3, 3e-3, 6, 28).rotateX(PI / 2), c.m("cup"), { p: [0, H - 0.025, cz] });
      const floor = H - 0.12;
      b.mark("cup", [0, floor, cz]);
      b.mark("top", [0, H, mini ? 0.3 : 0.3]);
      if (mini) {
        const trim = c.m("trim");
        const rh = 0.07;
        const rw = 0.05;
        const inner = half - rw / 2;
        for (const s of [-1, 1]) {
          b.add(rbox(rw, rh, 0.9 - 2 * rw, 0.012), trim, { p: [s * inner, H + rh / 2, 0] });
          b.add(rbox(0.9 - 2 * rw, rh, rw, 0.012), trim, { p: [0, H + rh / 2, s * inner] });
          b.add(rbox(rw + 4e-3, 0.014, 0.9 - 2 * rw, 6e-3), "rubber.black", { p: [s * inner, H + rh + 6e-3, 0] });
          b.add(rbox(0.9 - 2 * rw, 0.014, rw + 4e-3, 6e-3), "rubber.black", { p: [0, H + rh + 6e-3, s * inner] });
          for (const t of [-1, 1]) {
            b.add(rbox(rw + 0.012, rh + 0.03, rw + 0.012, 0.012), c.m("band", "paint.primary"), { p: [s * inner, H + (rh + 0.03) / 2, t * inner] });
            b.add(sphere(0.018, 12, 8), "paint.white", { p: [s * inner, H + rh + 0.03 + 8e-3, t * inner] });
          }
        }
        b.add(rbox(0.26, 0.012, 0.16, 5e-3), M(2051884, "rubber"), { p: [0, H + 6e-3, 0.3] });
        b.add(cyl(0.012, 2e-3, 16), "paint.white", { p: [0, H + 0.012, 0.3] });
      }
      const len = mini ? 0.75 : 2.2;
      const pr = mini ? 6e-3 : 8e-3;
      const pin = b.part("pin", { p: [0, floor, cz] });
      pin.add(cyl(pr, len, 14), c.m("pole"));
      pin.add(cyl(pr + 25e-4, 0.05, 14), "metal.chrome");
      const nb = mini ? 3 : 5;
      const bandLen = mini ? 0.12 : 0.22;
      for (let k = 0; k < nb; k++) pin.add(cyl(pr + 4e-4, bandLen, 14), pick(c, "band", 14168106, "gloss"), { p: [0, H - floor + 0.04 + k * bandLen * 2, 0] });
      pin.add(sphere(pr + 4e-3, 12, 8), "paint.dark", { p: [0, len, 0] });
      const fw = mini ? 0.2 : 0.5;
      const fh = mini ? 0.14 : 0.36;
      cloth(pin.at({ p: [pr + fw / 2, len - 0.012, 0] }), { w: fw, h: fh, look: pick(c, "flag", 14169132, "cloth"), pin: "left", wave: mini ? 8e-3 : 0.025, waves: 1.5, res: [12, 7] });
      pin.mark("flagTop", [0, len, 0]);
    }
  },
  hockeyStick: {
    desc: "Ice-hockey stick, 1.53 m: composite shaft with a colour graphic and white logo, 15 cm black knob tape, 32 x 7.5 cm blade (rounded toe, heel radius, 1.5 cm curve, 135 deg lie) wrapped in white cloth tape (ice) or a plastic street blade; built handle-down, blade up with its face +Z and toe +X; rest state flips it blade-down",
    category: "sports",
    tags: ["hockey", "stick", "ice hockey", "street hockey", "slapshot", "puck"],
    variants: ["ice", "street"],
    slots: { shaft: "paint.dark", blade: "paint.dark", tape: "fabric.light", knob: "rubber.black", accent: "paint.primary", logo: "paint.white" },
    anchors: ["grip", "grip2", "blade", "tip"],
    tool: { shape: "stick", forward: [0, 1, 0], twoHanded: "grip2" },
    heroScale: 1,
    states: { rest: REST_STATE },
    gallery: { street: { variant: "street" }, rest: { state: { rest: true } } },
    build(c) {
      const b = c.b.part("stick");
      const street = c.variant === "street";
      const top = 1.3;
      const shaftLook = street ? c.m("shaft", "metal.brushed") : c.m("shaft");
      b.add(rbox(0.025, top, 0.032, 7e-3), shaftLook, { p: [0, top / 2, 0] });
      const knob2 = rbox(0.0295, 0.15, 0.0365, 9e-3);
      tint(knob2, (x, y) => Math.sin(y * 240 + x * 120) > 0.72 ? 0.55 : 1);
      b.add(knob2, c.m("knob"), { p: [0, 0.075, 0] });
      b.add(rbox(0.034, 0.03, 0.041, 0.012), c.m("knob"), { p: [0, 0.015, 0] });
      b.add(rbox(0.0258, 0.4, 0.0328, 72e-4), c.m("accent"), { p: [0, 0.95, 0] });
      for (const y of [0.745, 1.155]) b.add(rbox(0.0262, 0.012, 0.0332, 72e-4), c.m("logo"), { p: [0, y, 0] });
      b.add(rbox(0.014, 0.16, 2e-3, 8e-4), c.m("logo"), { p: [0, 0.95, 0.0166] });
      b.add(rbox(2e-3, 0.16, 0.012, 8e-4), c.m("logo"), { p: [0.0131, 0.95, 0] });
      const s2 = Math.SQRT1_2;
      const bd = [s2, s2, 0];
      const hv = [s2, -s2, 0];
      const S = [0, top, 0];
      const hx = 0.02;
      const hy = 0.066;
      const O = [S[0] - bd[0] * hx - hv[0] * hy, S[1] - bd[1] * hx - hv[1] * hy, 0];
      const bf = b.at({ p: O, r: basis(bd, hv, [0, 0, -1]) });
      const curve = (v) => {
        v.z -= 0.015 * Math.pow(Math.max(0, v.x) / 0.32, 2);
      };
      const shape = roundShape(
        [
          [-0.01, 0],
          [0.28, 0],
          [0.315, 0.012],
          [0.322, 0.05],
          [0.3, 0.075],
          [0.06, 0.07],
          [0, 0.074],
          [-0.012, 0.06]
        ],
        [0.03, 0.03, 0.02, 0.025, 0.02, 0.02, 8e-3, 0.01]
      );
      const bt = 0.012;
      bf.add(extrude(shape, bt, { bevel: 2e-3, warp: curve }), street ? c.m("blade", "plastic.accent") : c.m("blade"));
      if (!street) {
        const tape = extrude(polyShape([[0.06, -3e-3], [0.27, -3e-3], [0.272, 0.078], [0.06, 0.074]]), bt + 5e-3, { bevel: 6e-4, bevelSegs: 1, warp: curve });
        tint(tape, (x) => Math.sin(x * 330) > 0.8 ? 0.72 : 1);
        bf.add(tape, c.m("tape"));
      } else {
        bf.add(extrude(polyShape([[0.12, 0.025], [0.22, 0.025], [0.22, 0.045], [0.12, 0.045]]), bt + 5e-3, { bevel: 5e-4, bevelSegs: 1, warp: curve }), c.m("logo"));
      }
      b.add(sweep([[0, top - 0.08, 0], [0, top - 0.01, 0], bf.point([0.03, 0.045, 0])], (t) => [0.0125 - t * 3e-3, 0.016 - t * 8e-3], { seg: 10, radial: 10, up: [0, 0, 1] }), shaftLook);
      bf.mark("blade", [0.17, 0.037, -bt / 2 - 2e-3]);
      bf.mark("tip", [0.322, 0.04, 0]);
      b.p.g.userData.restH = bf.point([0.3, 0.075, 0])[1] + 4e-3;
      b.mark("grip", [0, 0.12, 0], GRIP);
      b.mark("grip2", [0, 0.72, 0], GRIP);
    }
  },
  hockeyPuck: {
    desc: "Puck: matte vulcanised rubber ice-hockey puck (7.6 x 2.5 cm, 24-rib knurled edge, low-contrast embossed logo) or a bevelled air-hockey puck (6.2 cm) with a darker underside; flat on y = 0",
    category: "sports",
    tags: ["puck", "hockey", "ice hockey", "air hockey", "slide"],
    variants: ["ice", "air"],
    slots: { body: "rubber.black", logo: "plastic.dark", accent: "paint.white" },
    anchors: ["top"],
    heroScale: 1.8,
    gallery: { air: { variant: "air" } },
    build(c) {
      const b = c.b;
      if (c.variant === "air") {
        const body = c.m("body", "plastic.accent");
        b.add(lathe([[0.0296, 5e-4], [0.031, 16e-4], [0.031, 4e-3], [0.0296, 54e-4], [0.026, 58e-4], [0, 58e-4]], 40, 40), body);
        b.add(lathe([[0, 0], [0.028, 0], [0.0297, 6e-4], [0.0297, 12e-4]], 40, 40), M(2763312, "satin"));
        b.add(annulus(0.017, 0.0215, 40).rotateX(-PI / 2), c.m("accent"), { p: [0, 59e-4, 0] });
        b.mark("top", [0, 58e-4, 0]);
        return;
      }
      const rubber = pick(c, "body", 1579034, "matte");
      b.add(lathe([[0, 0], [0.0368, 0], [0.0378, 12e-4], [0.0378, 0.0242], [0.0368, 0.0254], [0, 0.0254]], 48, 40), rubber);
      for (let k = 0; k < 24; k++) {
        const a = k / 24 * TAU;
        b.add(cbox(28e-4, 0.016, 22e-4), rubber, { p: [Math.sin(a) * 0.0381, 0.0127, Math.cos(a) * 0.0381], r: [0, a, 0] });
      }
      b.add(lathe([[0, 0.0254], [0.0175, 0.0254], [0.0175, 0.0262], [0.0165, 0.0266], [0, 0.0266]], 40, 40), c.m("logo"));
      b.add(annulus(9e-3, 0.0115, 32).rotateX(-PI / 2), M(2500138, "matte"), { p: [0, 0.0268, 0] });
      b.mark("top", [0, 0.0254, 0]);
    }
  },
  airHockeyMallet: {
    desc: "Air-hockey mallet (striker), 9.6 cm wide: moulded plastic disc with a 3 mm white felt foot, rim band and a smooth knob handle; red (player 1) or blue (player 2)",
    category: "sports",
    tags: ["air hockey", "mallet", "striker", "paddle", "pusher"],
    variants: ["red", "blue"],
    slots: { body: "plastic.primary", rim: "plastic.white", felt: "fabric.light" },
    anchors: ["grip", "strike"],
    tool: { shape: "compact", forward: [0, 0, 1] },
    heroScale: 1.3,
    gallery: { blue: { variant: "blue" } },
    build(c) {
      const b = c.b;
      const body = c.overridden("body") ? c.m("body") : M(c.variant === "blue" ? 2777808 : 14168620, "gloss");
      b.add(lathe([[0, 0], [0.0445, 0], [0.0455, 12e-4], [0.0455, 3e-3], [0, 3e-3]], 40, 40), c.m("felt"));
      const prof = [
        [0, 3e-3],
        [0.0458, 3e-3],
        [0.0458, 0.0172],
        [0.044, 0.019],
        [0.022, 0.021],
        [0.017, 0.026]
      ];
      for (let i = 0; i <= 8; i++) {
        const t = i / 8;
        prof.push([0.0138 + 12e-4 * Math.sin(t * PI), 0.028 + t * 0.028]);
      }
      for (let i = 0; i <= 12; i++) {
        const a = -0.75 + i / 12 * (PI / 2 + 0.75);
        prof.push([i === 12 ? 0 : 0.0205 * Math.cos(a), 0.07 + 0.0205 * Math.sin(a)]);
      }
      b.add(lathe(prof.map(([r, y]) => [Math.max(0, r), y]), 32, 30), body);
      b.add(
        lathe(
          [
            [0.0457, 31e-4],
            [0.048, 31e-4],
            [0.0496, 48e-4],
            [0.0503, 75e-4],
            [0.0503, 0.0135],
            [0.0496, 0.0162],
            [0.048, 0.0179],
            [0.0457, 0.0179],
            [0.0457, 31e-4]
          ],
          48,
          50
        ),
        c.m("rim")
      );
      b.mark("grip", [0, 0.062, 0], GRIP);
      b.mark("strike", [0, 0.0105, 0.049]);
    }
  },
  dart: {
    desc: "Dart, 15 cm: steel point, knurled tungsten barrel, nylon shaft and four flights (steel) or a chunky carnival balloon dart with feathers; point up",
    category: "sports",
    tags: ["dart", "darts", "pub", "balloon", "throw", "carnival"],
    variants: ["steel", "carnival"],
    slots: { flight: "paint.primary", barrel: "metal.brass", shaft: "plastic.dark", point: "metal.steel" },
    anchors: ["tip", "grip"],
    tool: { shape: "stick", forward: [0, 1, 0] },
    heroScale: 2,
    gallery: { carnival: { variant: "carnival" } },
    build(c) {
      const b = c.b;
      if (c.variant === "carnival") {
        b.add(lathe([[0, 0.01], [32e-4, 0.011], [36e-4, 0.05], [48e-4, 0.082], [5e-3, 0.098], [36e-4, 0.11], [24e-4, 0.115], [0, 0.115]], 16, 40), c.m("flight"));
        b.add(bandOf([[36e-4, 0.03], [36e-4, 0.06]], 0.03, 0.06, 1, 2, 16), "wood.light");
        b.add(lathe([[0, 0.113], [22e-4, 0.113], [24e-4, 0.116], [18e-4, 0.121], [0, 0.122]], 12, 40), "metal.brass");
        b.add(rod([0, 0.12, 0], [0, 0.155, 0], 11e-4, 3e-4, 8), c.m("point"));
        const fcols = [15909915, 3122778, 3043288];
        const feather = polyShape([[0, 6e-3], [6e-3, 0.01], [0.012, 0.022], [0.0145, 0.036], [0.013, 0.05], [8e-3, 0.058], [0, 0.06]]);
        for (let k = 0; k < 3; k++) {
          const g = ext(feather, 7e-4, 0, 1, 6).translate(3e-3, 0, 0).rotateY(k * TAU / 3 + PI / 2);
          b.add(g, M(fcols[k], "cloth"));
        }
        b.mark("tip", [0, 0.155, 0]);
        b.mark("grip", [0, 0.09, 0], GRIP);
        return;
      }
      const vs = 1.2;
      const vane = ext(polyShape([[12e-4, 0], [0.013, 4e-3], [0.0175, 0.022], [4e-3, 0.037], [12e-4, 0.037]].map(([x, y]) => [x * vs, y * vs])), 5e-4, 0, 1, 4);
      const stripe = ext(polyShape([[6e-3, 0.012], [0.0158, 0.016], [0.0168, 0.021], [62e-4, 0.018]].map(([x, y]) => [x * vs, y * vs])), 11e-4, 0, 1, 2);
      for (let k = 0; k < 4; k++) {
        b.add(vane.clone().rotateY(k * PI / 2), doubleSided(c.slot("flight")));
        b.add(stripe.clone().rotateY(k * PI / 2), "paint.white");
      }
      vane.dispose();
      stripe.dispose();
      b.add(rod([0, 2e-3, 0], [0, 0.052, 0], 21e-4, 24e-4, 10), c.m("shaft"));
      b.add(cyl(28e-4, 4e-3, 10), c.m("shaft"), { p: [0, 0.048, 0] });
      const bp = [[24e-4, 0.051], [34e-4, 0.055], [36e-4, 0.06]];
      const grooves = [];
      for (let k = 0; k < 6; k++) {
        const y = 0.0625 + k * 45e-4;
        grooves.push(y);
        bp.push([36e-4, y], [31e-4, y + 4e-4], [31e-4, y + 16e-4], [36e-4, y + 2e-3]);
      }
      bp.push([36e-4, 0.09], [31e-4, 0.099], [15e-4, 0.103], [0, 0.103]);
      b.add(lathe(bp, 16, 40), c.m("barrel"));
      for (const y of grooves) b.add(lathe([[312e-5, y + 3e-4], [315e-5, y + 17e-4]], 16, 40), "metal.dark");
      b.add(rod([0, 0.102, 0], [0, 0.152, 0], 12e-4, 3e-4, 8), c.m("point"));
      b.mark("tip", [0, 0.152, 0]);
      b.mark("grip", [0, 0.078, 0], GRIP);
    }
  }
};
function turfPlate(b, w, d, turf, rail, closed = false, post = "paint.primary") {
  b.add(rbox(w, 0.03, d, 8e-3), turf, { p: [0, 0.015, 0] });
  const rw = 0.035;
  const rh = 0.05;
  for (const s of [-1, 1]) {
    const x = s * (w / 2 - rw / 2);
    b.add(rbox(rw, rh, d, 0.01), rail, { p: [x, 0.03 + rh / 2, 0] });
    b.add(rbox(rw + 4e-3, 0.012, d + 2e-3, 5e-3), "rubber.black", { p: [x, 0.03 + rh + 5e-3, 0] });
    if (closed) {
      const z = s * (d / 2 - rw / 2);
      b.add(rbox(w - 2 * rw, rh, rw, 0.01), rail, { p: [0, 0.03 + rh / 2, z] });
      b.add(rbox(w - 2 * rw, 0.012, rw + 4e-3, 5e-3), "rubber.black", { p: [0, 0.03 + rh + 5e-3, z] });
    }
    for (const t of [-1, 1]) b.add(rbox(rw + 0.012, rh + 0.025, rw + 0.012, 0.01), post, { p: [x, 0.03 + (rh + 0.025) / 2, t * (d / 2 - rw / 2)] });
  }
}
const GOALS = {
  football: { W: 7.32, H: 2.44, top: 0.8, D: 2, r: 0.06, mesh: 0.24, nr: 0.012 },
  hockey: { W: 1.83, H: 1.22, top: 0.45, D: 1, r: 0.03, mesh: 0.1, nr: 6e-3 },
  mini: { W: 1.8, H: 1.2, top: 0.35, D: 0.6, r: 0.025, mesh: 0.1, nr: 6e-3 }
};
function hoopRim(b, R, tube, rim, net, depth, bottomR) {
  b.add(torus(R, tube, 6, 44).rotateX(PI / 2), rim);
  const N = 12;
  const L = 6;
  const lines = [];
  for (let k = 0; k < N; k++)
    for (const dir of [-1, 1]) {
      const pts = [];
      for (let j = 0; j <= L; j++) {
        const t = j / L;
        const a = (k + dir * j * 0.5) / N * TAU;
        const rr = R - tube * 0.5 - (R - bottomR) * Math.pow(t, 0.75);
        pts.push([Math.cos(a) * rr, -depth * t, Math.sin(a) * rr]);
      }
      lines.push(pts);
    }
  b.add(strands(lines, 28e-4), doubleSided(net));
  for (let k = 0; k < N; k++) {
    const a = k / N * TAU;
    b.add(cbox(6e-3, 0.014, 6e-3), rim, { p: [Math.cos(a) * R, -tube - 4e-3, Math.sin(a) * R] });
  }
  b.mark("rim", [0, 0, 0]);
  b.mark("net", [0, -depth, 0]);
}
const PIN_PROF = [
  [0, 0],
  [0.026, 0],
  [0.03, 5e-3],
  [0.045, 0.04],
  [0.057, 0.09],
  [0.0605, 0.115],
  [0.058, 0.14],
  [0.046, 0.19],
  [0.03, 0.237],
  [0.0225, 0.262],
  [0.0235, 0.288],
  [0.0295, 0.318],
  [0.032, 0.344],
  [0.028, 0.366],
  [0.018, 0.377],
  [0, 0.381]
];
function pinInto(b, s, body, stripe, seg = 24) {
  const prof = PIN_PROF.map(([r, y]) => [r * s, y * s]);
  const body3 = seg >= 32 ? smoothPath([prof[0], [prof[1][0], prof[1][1], 1], ...prof.slice(2)], 2) : prof;
  b.add(lathe(body3, seg, 40), body);
  b.add(bandOf(body3, 0.232 * s, 0.246 * s, 1.008, 2, seg), stripe);
  b.add(bandOf(body3, 0.254 * s, 0.268 * s, 1.008, 2, seg), stripe);
}
function pinSpots(w, zHead) {
  const k = w / 1.066;
  const out = [];
  for (let row = 0; row < 4; row++)
    for (let i = 0; i <= row; i++) out.push([(i - row / 2) * 0.3048 * k, zHead - row * 0.2639 * k]);
  return out;
}
function laneInto(c, o) {
  const b = c.b;
  const { W, gw, L, deck, appr, top, dt, wall } = o;
  const k = W / 1.066;
  const total = L + deck;
  const maple = 14464382;
  const boards = (len, nz) => paint(
    rboxN39(W, dt, len, nz),
    (x, _y, z) => {
      const i = Math.floor((x + W / 2) / W * 39);
      const n = noise3(i * 1.7, z * 0.8, 2, 5);
      return mix(maple, 12159573, 0.15 + 0.35 * n + i % 2 * 0.06);
    },
    true
  );
  b.add(boards(total, 12), "vc.gloss", { p: [0, top - dt / 2, -total / 2] });
  const apW = W + 2 * o.gw;
  b.add(
    paint(
      rboxN(apW, dt, appr, Math.min(4e-3, dt * 0.3), 39, 1, 4),
      (x, _y, z) => mix(15783588, 14268034, 0.2 + 0.3 * noise3(Math.floor((x + apW / 2) / apW * 39) * 1.7, z * 0.8, 4, 5)),
      true
    ),
    "vc.gloss",
    { p: [0, top - dt / 2, appr / 2 + 2e-3] }
  );
  const under = c.m("frame");
  b.add(rbox(W, top - dt, total, 4e-3), under, { p: [0, (top - dt) / 2, -total / 2] });
  b.add(rbox(apW, top - dt, appr, 4e-3), under, { p: [0, (top - dt) / 2, appr / 2 + 2e-3] });
  const gr = gw / 2 - 4e-3 * k;
  const trough = () => {
    const pts = [[-gw / 2, top]];
    for (let i = 0; i <= 12; i++) {
      const a = PI + i / 12 * PI;
      pts.push([Math.cos(a) * gr, top + Math.sin(a) * gr]);
    }
    pts.push([gw / 2, top], [gw / 2, 0], [-gw / 2, 0]);
    return polyShape(pts);
  };
  const gutterLook = pick(c, "gutter", 4869718, "satin");
  for (const s of [-1, 1]) {
    b.add(ext(trough(), total, 0, 1, 12), gutterLook, { p: [s * (W / 2 + gw / 2), 0, -total / 2] });
    b.add(rbox(wall, top + 0.03 * k, total, 6e-3), c.m("cap"), { p: [s * (W / 2 + gw + wall / 2), (top + 0.03 * k) / 2, -total / 2] });
    b.add(rbox(wall * 0.5, 4e-3 * k + 2e-3, total, 2e-3), "paint.white", { p: [s * (W / 2 + gw + wall / 2), top + 0.03 * k + 2e-3 * k + 1e-3, -total / 2] });
    b.add(rbox(wall, top + 0.03 * k, appr + 4e-3, 6e-3), c.m("cap"), { p: [s * (W / 2 + gw + wall / 2), (top + 0.03 * k) / 2, appr / 2 + 2e-3] });
    b.add(rbox(wall * 0.5, 4e-3 * k + 2e-3, appr + 4e-3, 2e-3), "paint.white", { p: [s * (W / 2 + gw + wall / 2), top + 0.03 * k + 2e-3 * k + 1e-3, appr / 2 + 2e-3] });
    const sx = s * (W / 2 + gw + wall / 2);
    b.add(rbox(0.05 * k + 6e-3, 0.13 * k, 0.05 * k + 6e-3, 6e-3), "metal.dark", { p: [sx, top + 0.065 * k, 0] });
    b.add(rbox(0.012, 0.025 * k, 0.025 * k, 3e-3), "glow.bad", { p: [sx - s * (0.025 * k + 4e-3), top + 0.09 * k, 0] });
  }
  const y = top + 6e-4;
  b.add(rbox(W, 12e-4, 0.012 * k, 5e-4), "ink", { p: [0, y, 0] });
  const cw = 0.045 * k;
  const ch = 0.08 * k;
  const tw = 0.014 * k;
  const chev = polyShape([[-cw / 2, 0], [-cw / 2 + tw, 0], [0, ch - tw * 1.6], [cw / 2 - tw, 0], [cw / 2, 0], [0, ch]]);
  for (let i = 0; i < 7; i++) {
    const bx = -W / 2 + (5 + i * 5 - 0.5) / 39 * W;
    const z = o.table ? -(0.28 + (3 - Math.abs(i - 3)) * 0.02) : -(4.5 + (3 - Math.abs(i - 3)) * 0.1);
    b.add(ext(chev, 12e-4, 0, 1, 2).rotateX(-PI / 2), M(2759188, "satin"), { p: [bx, y, z] });
    b.add(cyl(8e-3 * k, 12e-4, 10), "ink", { p: [bx, top, o.table ? -0.12 : -2.1] });
    for (const f of [0.4, 0.8]) b.add(cyl(0.012 * k, 12e-4, 12), "ink", { p: [bx, top, appr * f] });
  }
  const spots = pinSpots(W, -L);
  spots.forEach(([x, z], i) => {
    b.add(cyl(0.02 * k, 12e-4, 12), "ink", { p: [x, top, z] });
    b.mark(`slot${i}`, [x, top, z]);
  });
  const pins = b.part("pins");
  for (const [x, z] of spots) pinInto(pins.at({ p: [x, top, z] }), k, "plastic.white", "lacquer.red", 14);
  const kz0 = -(L - (o.table ? 0.12 : 1.2));
  const kz1 = -(total + (o.table ? 0.03 : 0.3));
  const kx = W / 2 + gw + wall;
  const kh = o.table ? 0.12 : 0.95;
  const kick = c.m("kick");
  for (const s of [-1, 1]) {
    b.add(rbox(0.05 * k + 0.01, kh, kz0 - kz1, 0.01), kick, { p: [s * (kx - 0.025 * k - 5e-3), top + 0.03 * k + kh / 2, (kz0 + kz1) / 2] });
    b.add(rbox(4e-3, kh * 0.08, (kz0 - kz1) * 0.9, 2e-3), "glow.interact", { p: [s * (kx - 0.05 * k - 0.012), top + 0.03 * k + kh * 0.7, (kz0 + kz1) / 2] });
    b.add(rbox(4e-3, kh * 0.04, (kz0 - kz1) * 0.9, 2e-3), "paint.white", { p: [s * (kx - 0.05 * k - 0.012), top + 0.03 * k + kh * 0.3, (kz0 + kz1) / 2] });
  }
  b.add(rbox(2 * kx, kh * 0.95, 0.03, 0.01), c.m("curtain"), { p: [0, top + 0.03 * k + kh * 0.475, kz1 + 0.015] });
  if (!o.table) {
    const mz = -(L + 0.35);
    const mh = 0.62;
    const mc = top + 0.03 + kh - 0.05;
    const mw = 2 * (kx - 0.05 * k - 0.012);
    b.add(rbox(mw, mh, 0.14, 0.03), c.m("accent"), { p: [0, mc, mz] });
    for (const yy of [mc + mh / 2 - 0.03, mc - mh / 2 + 0.03]) b.add(rbox(mw - 0.04, 0.025, 0.02, 8e-3), "glow.interact", { p: [0, yy, mz + 0.07] });
    b.add(rbox(mw - 0.3, mh - 0.18, 0.012, 6e-3), M(1844288, "satin"), { p: [0, mc, mz + 0.072] });
    for (const dx of [-0.36, 0, 0.36]) {
      const lp = PIN_PROF.map(([r, yy]) => [r * 0.95, yy * 0.95]);
      b.add(lathe(lp, 14, 40).scale(1, 1, 0.12), "paint.white", { p: [dx, mc - 0.18, mz + 0.08] });
      b.add(bandOf(lp, 0.232 * 0.95, 0.26 * 0.95, 1.02, 2, 14).scale(1, 1, 0.14), "lacquer.red", { p: [dx, mc - 0.18, mz + 0.08] });
    }
  }
  b.mark("line", [0, top, 0]);
  b.mark("surface", [0, top, -L / 2]);
  b.mark("standOn", [0, top, appr * 0.6]);
  b.mark("gutterL", [-(W / 2 + gw / 2), top - gr, 0]);
  b.mark("gutterR", [W / 2 + gw / 2, top - gr, 0]);
}
function rboxN39(w, h, d, nz) {
  return rboxN(w, h, d, Math.min(4e-3, h * 0.3), 39, 1, nz);
}
const MACHINES = ["tennis", "pitching", "shuttle", "cannon"];
function tripod(b, h, spread, look, legR = 0.022) {
  const yc = h - 0.3;
  b.add(cyl(0.032, 0.32, 14), look, { p: [0, yc, 0] });
  b.add(cyl(0.05, 0.12, 14), look, { p: [0, h - 0.08, 0] });
  for (let k = 0; k < 3; k++) {
    const a = PI / 2 + k * TAU / 3 + PI;
    const f = [Math.cos(a) * spread, 0.02, Math.sin(a) * spread];
    const top = [Math.cos(a) * 0.04, h - 0.06, Math.sin(a) * 0.04];
    b.add(rod(top, f, legR, legR * 0.85, 10), look);
    b.add(sphere(legR * 1.6, 10, 6).scale(1, 0.6, 1), "rubber.black", { p: [f[0], 0.015, f[2]] });
    const m = 0.55;
    const on = [top[0] + (f[0] - top[0]) * m, top[1] + (f[1] - top[1]) * m, top[2] + (f[2] - top[2]) * m];
    b.add(rod(on, [Math.cos(a) * 0.03, yc + 0.02, Math.sin(a) * 0.03], legR * 0.5, legR * 0.5, 8), look);
  }
  b.add(cyl(0.045, 0.03, 14), look, { p: [0, yc, 0] });
}
const fixtures = {
  miniGolfObstacle: {
    desc: 'Mini-golf obstacle on a turf plate with rails: windmill (spinning sails that sweep across the tunnel mouth; kinematicColliders(world, obj) gives them physics so they block the ball), hill ramp, swinging pendulum gate, loop-the-loop track or bumper posts; "pivot" = moving part pivot',
    category: "sports",
    tags: ["mini golf", "putt putt", "windmill", "obstacle", "ramp", "loop", "gate", "bumper", "course"],
    variants: ["windmill", "ramp", "gate", "loop", "bumper"],
    slots: { turf: "grass", walls: "paint.primary", tower: "paint.white", roof: "paint.accent", blades: "wood.light", rail: "wood.mid", trim: "paint.dark" },
    anchors: ["pivot", "top"],
    heroScale: 1,
    states: {
      spin: {
        desc: "windmill sail angle in radians (animate: +dt * speed)",
        default: 0.3,
        range: [0, TAU],
        apply: (obj, v) => {
          const p = obj.getObjectByName("blades");
          if (p) p.rotation.z = Number(v);
        }
      },
      swing: {
        desc: "pendulum gate angle in radians (-1..1)",
        default: 0.35,
        range: [-1, 1],
        apply: (obj, v) => {
          const p = obj.getObjectByName("gate");
          if (p) p.rotation.z = Number(v);
        }
      }
    },
    gallery: { ramp: { variant: "ramp" }, gate: { variant: "gate" }, loop: { variant: "loop" }, bumper: { variant: "bumper" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const turf = c.m("turf");
      const rail = c.m("rail");
      if (v === "windmill") {
        turfPlate(b, 0.8, 0.9, turf, rail, false, c.m("roof"));
        const walls = c.m("walls");
        for (const s of [-1, 1]) b.add(rbox(0.17, 0.15, 0.42, 0.01), walls, { p: [s * 0.175, 0.03 + 0.075, 0] });
        b.add(rbox(0.52, 0.22, 0.42, 0.012), walls, { p: [0, 0.18 + 0.11, 0] });
        b.add(rbox(0.54, 0.025, 0.44, 8e-3), c.m("trim"), { p: [0, 0.405, 0] });
        b.add(rbox(0.19, 0.02, 0.43, 6e-3), c.m("trim"), { p: [0, 0.17, 0] });
        const tw0 = 0.205;
        const tw1 = 0.13;
        const th = 0.5;
        b.add(cyl(tw0 / Math.cos(PI / 4), th, 4, tw1 / Math.cos(PI / 4)).rotateY(PI / 4), c.m("tower"), { p: [0, 0.4175, 0] });
        b.add(cyl((tw1 + 0.03) / Math.cos(PI / 4), 0.22, 4, 4e-3).rotateY(PI / 4), c.m("roof"), { p: [0, 0.4175 + th, 0] });
        const tilt = Math.atan((tw0 - tw1) / th);
        const faceZ = (y) => tw0 - (tw0 - tw1) * (y - 0.4175) / th;
        b.add(rbox(0.07, 0.11, 0.012, 4e-3), "paint.dark", { p: [0, 0.5, faceZ(0.5) + 2e-3], r: [-tilt, 0, 0] });
        b.add(rbox(0.05, 0.06, 0.012, 4e-3), "glass.tinted", { p: [0.07, 0.8, faceZ(0.8) + 2e-3], r: [-tilt, 0, 0] });
        // v94: hub at 0.52 (was 0.66) so the sail tips sweep down to 5 cm, across the tunnel mouth at ball height.
        const py = 0.52;
        const pz = 0.3;
        b.add(rod([0, py, faceZ(py) - 0.02], [0, py, pz], 0.012, 0.012, 10), "metal.dark");
        const blades = b.part("blades", { p: [0, py, pz] });
        blades.add(zcyl(0.04, 0.05, 16), c.m("trim"));
        blades.add(sphere(0.022, 12, 8), c.m("roof"), { p: [0, 0, 0.03] });
        for (let k = 0; k < 4; k++) {
          const s = blades.at({ r: [0, 0, k * PI / 2] });
          s.add(rbox(0.022, 0.44, 0.018, 5e-3), c.m("blades"), { p: [0, 0.25, -6e-3] });
          s.add(rbox(0.115, 0.3, 6e-3, 2e-3), c.m("tower"), { p: [0.066, 0.3, -0.012] });
          // Collision boxes that turn with the sail (kinematicColliders(world, obj) makes them physical).
          s.collider([0.03, 0.44, 0.03], [0, 0.25, -6e-3]);
          s.collider([0.125, 0.3, 0.02], [0.066, 0.3, -0.01]);
          for (const yy of [0.17, 0.3, 0.43]) s.add(rbox(0.125, 0.012, 0.01, 3e-3), c.m("blades"), { p: [0.066, yy, -4e-3] });
        }
        b.mark("pivot", [0, py, pz]);
        b.mark("top", [0, 1.14, 0]);
      } else if (v === "ramp") {
        turfPlate(b, 0.5, 1.2, turf, rail, false, c.m("walls"));
        const hw = 0.18;
        const frame = polyShape([[-0.5, 0.03], [-0.15, 0.125], [0.15, 0.125], [0.5, 0.03]]);
        b.add(ext(frame, 2 * hw, 4e-3, 2, 4).rotateY(PI / 2), c.m("rail"));
        const skin = polyShape([[-0.52, 0.03], [-0.15, 0.13], [0.15, 0.13], [0.52, 0.03], [0.5, 0.03], [0.15, 0.124], [-0.15, 0.124], [-0.5, 0.03]]);
        b.add(ext(skin, 2 * hw - 4e-3, 15e-4, 1, 4).rotateY(PI / 2), turf);
        const side = polyShape([[-0.55, 0.03], [-0.15, 0.175], [0.15, 0.175], [0.55, 0.03], [0.45, 0.03], [0.15, 0.135], [-0.15, 0.135], [-0.45, 0.03]]);
        for (const sx of [-1, 1]) {
          b.add(ext(side, 0.024, 4e-3, 2, 4).rotateY(PI / 2), c.m("walls"), { p: [sx * 0.19, 0, 0] });
          b.add(rbox(0.03, 0.01, 0.32, 4e-3), "rubber.black", { p: [sx * 0.19, 0.18, 0] });
        }
        const slope = Math.atan2(0.1, 0.37);
        for (const sz of [-1, 1])
          for (let k = 0; k < 3; k++) {
            const zm = sz * (0.45 - k * 0.1);
            const y = 0.03 + (0.52 - Math.abs(zm)) / 0.37 * 0.1 + 2e-3;
            for (const sx of [-1, 1]) {
              b.add(rbox(0.13, 3e-3, 0.028, 1e-3), "paint.white", { p: [sx * 0.055, y, zm], r: [sz * slope, sx * sz * 0.55, 0] });
            }
          }
        b.mark("pivot", [0, 0.13, 0]);
        b.mark("top", [0, 0.143, 0]);
      } else if (v === "gate") {
        turfPlate(b, 0.7, 0.6, turf, rail, false, c.m("walls"));
        for (const s of [-1, 1]) {
          b.add(rbox(0.06, 0.52, 0.06, 0.01), c.m("tower"), { p: [s * 0.28, 0.03 + 0.26, 0] });
          b.add(rbox(0.075, 0.03, 0.09, 8e-3), c.m("trim"), { p: [s * 0.275, 0.045, 0] });
        }
        b.add(rbox(0.64, 0.07, 0.07, 0.012), c.m("walls"), { p: [0, 0.585, 0] });
        const gate = b.part("gate", { p: [0, 0.55, 0] });
        gate.add(xcyl(0.016, 0.08, 12), "metal.dark");
        gate.add(rbox(0.026, 0.36, 0.018, 6e-3), "metal.dark", { p: [0, -0.19, 0] });
        for (let k = 0; k < 4; k++) gate.add(rbox(0.065, 0.13, 0.03, k === 0 || k === 3 ? 0.01 : 2e-3), k % 2 ? c.m("tower") : c.m("walls"), { p: [-0.0975 + k * 0.065, -0.43, 0] });
        b.mark("pivot", [0, 0.55, 0]);
        b.mark("top", [0, 0.62, 0]);
      } else if (v === "loop") {
        turfPlate(b, 0.5, 1.3, turf, rail);
        const R = 0.2;
        const y0 = 0.038;
        const path = [];
        for (let i = 0; i <= 10; i++) path.push([-0.045, y0, -0.6 + i * 0.06]);
        for (let i = 1; i <= 48; i++) {
          const th = i / 48 * TAU;
          path.push([-0.045 + 0.09 * (i / 48), y0 + R * (1 - Math.cos(th)), R * Math.sin(th)]);
        }
        for (let i = 1; i <= 10; i++) path.push([0.045, y0, i * 0.06]);
        const prof = [
          [-0.036, 0.018],
          [-0.036, -8e-3],
          [0.036, -8e-3],
          [0.036, 0.018],
          [0.03, 0.018],
          [0.03, 0],
          [-0.03, 0],
          [-0.03, 0.018]
        ];
        const frames = path.map((p, i) => {
          const q = path[Math.min(path.length - 1, i + 1)];
          const o = path[Math.max(0, i - 1)];
          const T = v3(q).sub(v3(o)).normalize();
          const N = new Vector3().crossVectors(T, new Vector3(1, 0, 0)).normalize();
          const X = new Vector3().crossVectors(N, T).normalize();
          return { P: v3(p), N, X };
        });
        const chan = surface(
          prof.length,
          path.length - 1,
          (u, w) => {
            const f = frames[Math.round(w * (path.length - 1))];
            const [sx, sy] = prof[Math.round(u * prof.length) % prof.length];
            const q = f.P.clone().addScaledVector(f.X, sx).addScaledVector(f.N, sy);
            return [q.x, q.y, q.z];
          },
          { closedU: true }
        );
        b.add(crease(chan, 40), c.m("walls"));
        for (const i of [0, path.length - 1]) b.add(rbox(0.074, 0.028, 6e-3, 2e-3), c.m("walls"), { p: [path[i][0], y0 + 5e-3, path[i][2] + (i ? 3e-3 : -3e-3)] });
        const stripe = surface(1, path.length - 1, (u, w) => {
          const f = frames[Math.round(w * (path.length - 1))];
          const q = f.P.clone().addScaledVector(f.X, (u - 0.5) * 0.02).addScaledVector(f.N, 8e-4);
          return [q.x, q.y, q.z];
        }, { flip: true });
        b.add(stripe, "paint.white");
        const topY = y0 + 2 * R + 8e-3;
        b.add(rod([0.14, 0.03, 0], [0.14, topY + 0.02, 0], 0.014, 0.014, 12), c.m("trim"));
        b.add(rbox(0.13, 0.024, 0.04, 8e-3), c.m("trim"), { p: [0.075, topY + 0.012, 0] });
        b.add(cyl(0.04, 0.02, 16), c.m("trim"), { p: [0.14, 0.03, 0] });
        b.mark("pivot", [0, y0 + R, 0]);
        b.mark("top", [0, topY, 0]);
      } else {
        turfPlate(b, 0.6, 0.6, turf, rail, true, c.m("walls"));
        const posts = [
          [0, -0.1, 0.075],
          [-0.15, 0.12, 0.055],
          [0.15, 0.12, 0.055]
        ];
        for (const [x, z, r] of posts) {
          b.add(cyl(r, 0.13, 20), c.m("tower"), { p: [x, 0.03, z] });
          b.add(torus(r + 0.012, 0.018, 8, 28).rotateX(PI / 2), "rubber.accent", { p: [x, 0.1, z] });
          b.add(cyl(r * 0.9, 0.012, 20), c.m("walls"), { p: [x, 0.16, z] });
          b.add(sphere(r * 0.25, 10, 6), c.m("roof"), { p: [x, 0.172, z] });
        }
        b.mark("pivot", [0, 0.16, -0.1]);
        b.mark("top", [0, 0.172, -0.1]);
      }
    }
  },
  goal: {
    desc: 'Goal with a strand net: football (7.32 x 2.44 m, 12 cm square white posts), ice hockey (1.83 x 1.22 m, red round posts) or mini (1.8 x 1.2 m, white square tube with orange sleeves, 0.6 m deep net, ground pegs); mouth faces +Z, "line" = goal-line centre, "mouth" = centre of the opening',
    category: "sports",
    tags: ["goal", "net", "football", "soccer", "hockey", "penalty", "goalkeeper", "shootout"],
    variants: ["football", "hockey", "mini"],
    slots: { frame: "paint.white", net: "cotton", base: "metal.dark", accent: "paint.primary" },
    anchors: ["mouth", "line"],
    heroScale: 1,
    gallery: { hockey: { variant: "hockey" }, mini: { variant: "mini" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const G = GOALS[v] ?? GOALS.football;
      const hw = G.W / 2;
      const frame = v === "hockey" ? c.m("frame", "lacquer.red") : c.m("frame");
      const orange = pick(c, "accent", 15759898, "gloss");
      const base = v === "mini" ? orange : c.m("base");
      const zr = -G.r;
      if (v === "hockey") {
        for (const s of [-1, 1]) {
          b.add(rod([s * hw, 0, zr], [s * hw, G.H, zr], G.r, G.r, 16), frame);
          b.add(sphere(G.r, 14, 10), frame, { p: [s * hw, G.H, zr] });
        }
        b.add(rod([-hw, G.H, zr], [hw, G.H, zr], G.r, G.r, 16), frame);
      } else {
        const t = G.r * 2;
        const rr = G.r * 0.45;
        for (const s of [-1, 1]) b.add(rbox(t, G.H + G.r, t, rr), frame, { p: [s * hw, (G.H + G.r) / 2, zr] });
        b.add(rbox(G.W - t + 2e-3, t, t, rr), frame, { p: [0, G.H, zr] });
        if (v === "mini") {
          for (const s of [-1, 1]) {
            b.add(rbox(t + 8e-3, 0.16, t + 8e-3, rr), orange, { p: [s * hw, G.H - 0.02, zr] });
            b.add(rbox(t + 8e-3, 0.1, t + 8e-3, rr), orange, { p: [s * hw, 0.05, zr] });
          }
          b.add(rbox(0.3, t + 8e-3, t + 8e-3, rr), orange, { p: [0, G.H, zr] });
        }
      }
      const prof = [
        [G.H, zr],
        [G.H * 0.94, -G.top],
        [0.03, -G.D]
      ];
      const segL = [Math.hypot(prof[1][0] - prof[0][0], prof[1][1] - prof[0][1]), Math.hypot(prof[2][0] - prof[1][0], prof[2][1] - prof[1][1])];
      const tot = segL[0] + segL[1];
      const at = (t) => {
        const s = t * tot;
        if (s <= segL[0]) {
          const k2 = s / segL[0];
          return [prof[0][0] + (prof[1][0] - prof[0][0]) * k2, prof[0][1] + (prof[1][1] - prof[0][1]) * k2];
        }
        const k = (s - segL[0]) / segL[1];
        return [prof[1][0] + (prof[2][0] - prof[1][0]) * k, prof[1][1] + (prof[2][1] - prof[1][1]) * k];
      };
      const nu = Math.round(G.W / G.mesh);
      const nv = Math.round(tot / G.mesh);
      const P = (u, t) => {
        const [y, z] = at(t);
        const sag = G.mesh * 0.6 * Math.sin(PI * u) * Math.sin(PI * t);
        return [-hw + G.W * u, y - sag * 0.3, z - sag];
      };
      const lines = [];
      for (let i = 0; i <= nu; i++) {
        const L = [];
        for (let j = 0; j <= nv; j++) L.push(P(i / nu, j / nv));
        lines.push(L);
      }
      for (let j = 1; j <= nv; j++) {
        const L = [];
        for (let i = 0; i <= nu; i++) L.push(P(i / nu, j / nv));
        lines.push(L);
      }
      const yTop = (z) => {
        if (z >= -G.top) return G.H + (G.H * 0.94 - G.H) * (z - zr) / (-G.top - zr);
        return G.H * 0.94 + (0.03 - G.H * 0.94) * (z + G.top) / (-G.D + G.top);
      };
      const ns = Math.round((G.D + zr) / G.mesh);
      const nh = Math.round(G.H / G.mesh);
      for (const s of [-1, 1]) {
        const S = (i, j) => {
          const z = zr + (-G.D - zr) * i / ns;
          return [s * hw, 0.03 + (yTop(z) - 0.03) * (j / nh), z];
        };
        for (let i = 1; i < ns; i++) {
          const L = [];
          for (let j = 0; j <= nh; j++) L.push(S(i, j));
          lines.push(L);
        }
        for (let j = 0; j < nh; j++) {
          const L = [];
          for (let i = 0; i <= ns; i++) L.push(S(i, j));
          lines.push(L);
        }
      }
      b.add(strands(lines, G.nr), c.m("net"));
      const br = Math.max(0.012, G.r * 0.45);
      if (v === "hockey") {
        const pts = [
          [-hw, br, zr],
          [-hw * 0.98, br, -G.D * 0.6],
          [-hw * 0.6, br, -G.D * 0.97],
          [0, br, -G.D],
          [hw * 0.6, br, -G.D * 0.97],
          [hw * 0.98, br, -G.D * 0.6],
          [hw, br, zr]
        ];
        b.add(sweep(pts, br, { seg: 40, radial: 10 }), frame);
        b.add(sweep(pts.map((p) => [p[0] * 0.97, 0.06, p[2] * 0.98 + 0.01]), () => [0.035, 6e-3], { seg: 40, radial: 8, up: [0, 1, 0] }), "paint.white");
      } else if (v === "mini") {
        const bt = 0.04;
        for (const s of [-1, 1]) b.add(rbox(bt, bt, G.D, 0.01), base, { p: [s * hw, bt / 2, -G.D / 2] });
        b.add(rbox(G.W + bt, bt, bt, 0.01), base, { p: [0, bt / 2, -G.D] });
        for (const p of [[-hw, -G.D * 0.15], [hw, -G.D * 0.15], [-hw, -G.D], [hw, -G.D], [-hw * 0.4, -G.D], [hw * 0.4, -G.D]]) {
          b.add(rod([p[0], bt + 6e-3, p[1]], [p[0] + 0.03, bt + 6e-3, p[1]], 5e-3, 5e-3, 6), "metal.steel");
          b.add(rod([p[0] + 0.03, bt + 6e-3, p[1]], [p[0] + 0.03, 0, p[1]], 5e-3, 4e-3, 6), "metal.steel");
          b.add(cyl(0.012, 0.012, 10), orange, { p: [p[0] + 0.03, bt + 0, p[1]] });
        }
      } else {
        for (const s of [-1, 1]) b.add(rod([s * hw, br, zr], [s * hw, br, -G.D], br, br, 10), base);
        b.add(rod([-hw, br, -G.D], [hw, br, -G.D], br, br, 10), base);
        for (const p of [[-hw, br, -G.D], [hw, br, -G.D]]) b.add(sphere(br * 1.1, 10, 8), base, { p });
      }
      for (const s of [-1, 1]) {
        const mid = [s * hw, G.H * 0.94, -G.top];
        b.add(rod([s * hw, G.H, zr], mid, br * 0.8, br * 0.8, 10), base);
        b.add(rod(mid, [s * hw, br, -G.D], br * 0.8, br * 0.8, 10), base);
        b.add(sphere(br * 0.9, 10, 8), base, { p: mid });
        if (v !== "mini") b.add(rbox(G.r * 2.6, G.r * 1.2, G.r * 2.6, G.r * 0.4), c.m("accent"), { p: [s * hw, G.r * 0.6, zr] });
      }
      b.add(rod([-hw, G.H * 0.94, -G.top], [hw, G.H * 0.94, -G.top], br * 0.6, br * 0.6, 8), base);
      b.mark("line", [0, 0, 0]);
      b.mark("mouth", [0, G.H / 2, 0]);
    }
  },
  basketballHoop: {
    desc: 'Basketball hoop: wall-mount backboard (origin at the board bottom; mount it 2.9 m up), freestanding pole hoop (rim at 3.05 m) or an arcade hoop cabinet; orange rim, diamond net, marked backboard; "rim" = rim centre, "net" = net bottom',
    category: "sports",
    tags: ["basketball", "hoop", "basket", "backboard", "rim", "net", "arcade", "shoot"],
    variants: ["wall", "freestanding", "arcade"],
    slots: { board: "paint.white", rim: "paint.accent", net: "cotton", frame: "metal.dark", pole: "paint.dark", accent: "paint.primary" },
    anchors: ["rim", "net"],
    heroScale: 1,
    gallery: { freestanding: { variant: "freestanding" }, arcade: { variant: "arcade" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const rim = pick(c, "rim", 14833951, "metal");
      const net = c.m("net");
      const frame = c.m("frame");
      const accent = c.m("accent");
      const board = (o, W, H, R, zb0 = -1) => {
        const t = 0.03;
        b.add(rbox(W, H, t, 0.012), c.m("board"), { p: [o[0], o[1] + H / 2, o[2] - t / 2] });
        const z = o[2] + 15e-4;
        const bw = Math.min(W, H) * 0.035;
        const line = (w, h, x, y) => b.add(rbox(w, h, 3e-3, 1e-3), accent, { p: [o[0] + x, o[1] + y, z] });
        line(W - 0.03, bw, 0, H - 0.015 - bw / 2);
        line(W - 0.03, bw, 0, 0.015 + bw / 2);
        line(bw, H - 0.03, -W / 2 + 0.015 + bw / 2, H / 2);
        line(bw, H - 0.03, W / 2 - 0.015 - bw / 2, H / 2);
        const sw = R * 2.6;
        const sh = R * 1.95;
        const sy = R * 0.65;
        line(sw, bw * 0.8, 0, sy + sh);
        line(sw, bw * 0.8, 0, sy);
        line(bw * 0.8, sh, -sw / 2, sy + sh / 2);
        line(bw * 0.8, sh, sw / 2, sy + sh / 2);
        const fw = 0.022;
        for (const zz of [o[2] + 4e-3, o[2] - t - 4e-3]) {
          b.add(rbox(W + 0.012, fw, 0.01, 4e-3), "metal.brushed", { p: [o[0], o[1] + H - fw / 2 + 6e-3, zz] });
          for (const sx of [-1, 1]) b.add(rbox(fw, H - 0.05, 0.01, 4e-3), "metal.brushed", { p: [o[0] + sx * (W / 2 - fw / 2 + 6e-3), o[1] + H / 2 + 0.02, zz] });
        }
        if (zb0 < 0) {
          b.add(rbox(W * 0.8, 0.03, 0.012, 4e-3), "metal.brushed", { p: [o[0], o[1] + H * 0.62, o[2] - t - 8e-3] });
          b.add(rbox(0.03, H * 0.8, 0.012, 4e-3), "metal.brushed", { p: [o[0], o[1] + H * 0.5, o[2] - t - 8e-3] });
        }
        b.add(rbox(W + 0.03, 0.055, t + 0.05, 0.02), accent, { p: [o[0], o[1] + 0.012, o[2] - t / 2] });
      };
      const rimAt = (o, R, tube, depth) => {
        const rc = [o[0], o[1], o[2] + 0.15 * (R / 0.2286) + R];
        hoopRim(b.at({ p: rc }), R, tube, rim, net, depth, R * 0.6);
        b.add(rbox(R * 0.7, R * 0.5, 0.012, 4e-3), rim, { p: [o[0], o[1] - R * 0.15, o[2] + 6e-3] });
        for (const s of [-1, 1]) b.add(rod([o[0] + s * R * 0.25, o[1], o[2] + 0.01], [rc[0] + s * R * 0.35, rc[1] - tube, rc[2] - R * 0.92], tube * 0.9, tube * 0.9, 8), rim);
        b.add(rod([o[0], o[1] - R * 0.35, o[2] + 0.01], [rc[0], rc[1] - tube * 1.5, rc[2] - R * 0.97], tube * 0.9, tube * 0.9, 8), rim);
      };
      if (v === "wall") {
        const zb = 0.45;
        board([0, 0, zb], 1.83, 1.07, 0.2286);
        rimAt([0, 0.15, zb], 0.2286, 9e-3, 0.45);
        b.add(rbox(0.72, 0.64, 0.03, 8e-3), frame, { p: [0, 0.51, 0.015] });
        for (const [bx, by] of [[-0.3, 0.24], [0.3, 0.24], [-0.3, 0.78], [0.3, 0.78]]) b.add(cyl(0.018, 0.012, 6).rotateX(PI / 2), "metal.steel", { p: [bx, by, 0.036] });
        for (const sx of [-0.25, 0.25]) {
          for (const sy of [0.3, 0.72]) b.add(rbox(0.04, 0.05, zb - 0.07, 6e-3), frame, { p: [sx, sy, 0.03 + (zb - 0.07) / 2] });
          b.add(rod([sx, 0.3, 0.04], [sx, 0.72, zb - 0.06], 0.013, 0.013, 8), frame);
          for (const sy of [0.3, 0.72]) b.add(rbox(0.08, 0.08, 0.012, 4e-3), frame, { p: [sx, sy, zb - 0.036] });
        }
      } else if (v === "freestanding") {
        const tank = polyShape([
          [-1.06, 0],
          [0.06, 0],
          [0.06, 0.1],
          [-0.02, 0.17],
          [-0.3, 0.32],
          [-1.06, 0.32]
        ]);
        b.add(ext(tank, 1.25, 0.03, 2, 4).rotateY(-PI / 2), c.m("pole", "plastic.dark"));
        b.add(rbox(1.34, 0.04, 1.2, 0.012), accent, { p: [0, 0.05, -0.5] });
        for (const s of [-1, 1]) {
          wheel(b, { r: 0.085, width: 0.06, style: "caster", look: "rubber.black", rim: "metal.steel", at: [s * 0.69, 0.085, -0.04], name: s < 0 ? "wheelL" : "wheelR" });
          b.add(xcyl(0.016, 0.1, 10), "metal.steel", { p: [s * 0.64, 0.085, -0.04] });
        }
        b.add(cyl(0.075, 0.018, 20), "plastic.white", { p: [0.35, 0.345, -0.8] });
        b.add(cyl(0.05, 6e-3, 20), accent, { p: [0.35, 0.363, -0.8] });
        for (let k = 0; k < 6; k++) b.add(rbox(0.012, 0.012, 0.03, 4e-3), "plastic.white", { p: [0.35 + Math.cos(k * TAU / 6) * 0.075, 0.353, -0.8 + Math.sin(k * TAU / 6) * 0.075], r: [0, -(k * TAU) / 6, 0] });
        const pole = [
          [0, 0.24, -0.62],
          [0, 1.4, -0.46],
          [0, 2.6, -0.2],
          [0, 3.2, 0.02]
        ];
        b.add(sweep(pole, 0.055, { seg: 24, radial: 14 }), c.m("pole"));
        b.add(sweep(pole.slice(0, 2).map((p) => [p[0], p[1] + 0.1, p[2]]), 0.075, { seg: 8, radial: 14, caps: "round" }), accent);
        const zb = 0.42;
        board([0, 2.9, zb], 1.37, 0.9, 0.2286);
        rimAt([0, 3.05, zb], 0.2286, 9e-3, 0.45);
        for (const sy of [3.1, 3.5]) {
          for (const s of [-1, 1]) b.add(rod([0, sy - 0.15, -0.04 + (sy - 3.1) * 0.06], [s * 0.35, sy, zb - 0.035], 0.03, 0.03, 8), frame);
        }
        b.add(rod([0, 3.2, 0.02], [0, 3.55, 0.06], 0.04, 0.04, 12), c.m("pole"));
      } else {
        const L = 2.4;
        const Wc = 0.95;
        const side = c.m("pole", "paint.dark");
        for (const s of [-1, 1]) {
          const panel = polyShape([[-L / 2, 0], [L / 2 + 0.1, 0], [L / 2 + 0.1, 2.35], [L / 2, 2.35], [0.2, 1.15], [-L / 2, 1.05]]);
          b.add(ext(panel, 0.04, 8e-3, 2, 4).rotateY(PI / 2), side, { p: [s * (Wc / 2 + 0.02), 0, 0] });
          b.add(sweep([[s * (Wc / 2 + 0.02), 1.05, L / 2], [s * (Wc / 2 + 0.02), 1.15, -0.2], [s * (Wc / 2 + 0.02), 2.35, -L / 2], [s * (Wc / 2 + 0.02), 2.35, -L / 2 - 0.1]], 0.03, { curve: "linear", seg: 40, radial: 8 }), "metal.brushed");
          b.add(rbox(0.012, 0.03, L * 0.9, 6e-3), "glow.interact", { p: [s * (Wc / 2 + 0.045), 0.95, 0.1], r: [0.04, 0, 0] });
          const sx = s * (Wc / 2 + 0.051);
          b.add(rbox(6e-3, 0.12, 1.5, 4e-3), accent, { p: [sx, 0.55, 0.1], r: [0.32, 0, 0] });
          b.add(rbox(6e-3, 0.05, 1.3, 4e-3), "paint.white", { p: [sx, 0.38, 0.2], r: [0.32, 0, 0] });
          b.add(cyl(0.2, 6e-3, 28).rotateZ(PI / 2), M(14706218, "satin"), { p: [sx, 1.55, -0.85] });
          for (const r of [0, PI / 2]) b.add(rbox(8e-3, 0.4, 0.014, 3e-3), "ink", { p: [sx + s * 1e-3, 1.55, -0.85], r: [r, 0, 0] });
        }
        const deckLen = 2;
        const tilt = Math.atan((1.05 - 0.78) / deckLen);
        b.add(rbox(Wc, 0.04, deckLen, 0.01), "wood.light", { p: [0, 0.9, 0.15], r: [tilt, 0, 0] });
        b.add(rbox(Wc, 0.12, 0.08, 0.02), accent, { p: [0, 0.8, L / 2 - 0.04] });
        b.add(rbox(Wc, 0.8, 0.03, 0.01), accent, { p: [0, 0.4, L / 2 - 0.02] });
        b.add(rbox(0.36, 0.24, 0.02, 8e-3), "metal.dark", { p: [0, 0.5, L / 2 + 0.01] });
        for (const x of [-0.08, 0.08]) {
          b.add(rbox(0.07, 0.09, 0.012, 4e-3), "glow.interact", { p: [x, 0.54, L / 2 + 0.024] });
          b.add(rbox(8e-3, 0.045, 6e-3, 2e-3), "ink", { p: [x, 0.54, L / 2 + 0.031] });
        }
        b.add(rbox(0.12, 0.05, 0.02, 6e-3), "ink", { p: [0, 0.43, L / 2 + 0.024] });
        const zb = -L / 2 + 0.12;
        board([0, 1.68, zb], 0.9, 0.58, 0.144, 1);
        rimAt([0, 1.8, zb], 0.144, 8e-3, 0.26);
        b.add(rbox(Wc + 0.08, 0.34, 0.18, 0.02), side, { p: [0, 2.44, -L / 2 + 0.02] });
        b.add(rbox(0.62, 0.24, 0.01, 4e-3), "ink", { p: [0, 2.44, -L / 2 + 0.115] });
        b.add(rbox(0.66, 0.02, 0.012, 4e-3), "glow.interact", { p: [0, 2.575, -L / 2 + 0.114] });
        b.add(rbox(0.66, 0.02, 0.012, 4e-3), "glow.interact", { p: [0, 2.305, -L / 2 + 0.114] });
        digits(b.at({ p: [0, 2.44, -L / 2 + 0.122] }), "88", 0.15, "glow.interact", 4e-3);
        b.add(rbox(Wc, 0.05, 0.12, 0.01), side, { p: [0, 2.3, -L / 2 + 0.06] });
        const lines = [];
        for (const s of [-1, 1]) {
          for (let i = 0; i <= 10; i++) {
            const z = -L / 2 + 0.05 + i / 10 * 1.6;
            const top = 2.3 - i / 10 * 1.1;
            lines.push([[s * (Wc / 2), 1.08 - i / 10 * 0.1 + 0.02, z], [s * (Wc / 2), top, z]]);
          }
          for (let j = 0; j <= 6; j++) {
            const f = j / 6;
            lines.push([[s * (Wc / 2), 1.1 + f * 1.2, -L / 2 + 0.05], [s * (Wc / 2), 1 + f * 0.3 + 0.1, -L / 2 + 1.65 - f * 0.3]]);
          }
        }
        b.add(strands(lines, 3e-3), doubleSided(net));
        const deckY = (z) => 0.92 - (z - 0.15) * Math.tan(tilt);
        for (const x of [-0.33, -0.11, 0.11, 0.33]) {
          const z = L / 2 - 0.08 - 0.09 - 5e-3;
          ballInto(b.at({ p: [x, deckY(z) + 0.09, z], r: [0.4, x * 5, 0], s: [0.75, 0.75, 0.75] }), "basketball", void 0, 0.5);
        }
      }
    }
  },
  ballRack: {
    desc: 'Ball rack holding a row of balls: two-tier rolling basketball rack (10 slots), bowling ball rack with ring cups (10) or a wire dodgeball cart (6); "slotN" = ball centres, filled state shows the balls',
    category: "sports",
    tags: ["rack", "ball rack", "basketball", "bowling", "dodgeball", "cart", "storage", "gym"],
    variants: ["basketball", "bowling", "dodgeball"],
    slots: { frame: "metal.chrome", accent: "paint.primary", cups: "rubber.black" },
    anchors: ["slot0", "top"],
    budget: "large",
    heroScale: 1,
    states: { filled: { desc: "balls in every slot (false = empty rack; spawn your own balls at slotN)", default: true, apply: (obj, v) => show(obj, "balls", !!v) } },
    gallery: { bowling: { variant: "bowling" }, dodgeball: { variant: "dodgeball" }, empty: { state: { filled: false } } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const frame = c.m("frame");
      const accent = c.m("accent");
      const balls = b.part("balls");
      const slots = [];
      if (v === "basketball" || v === "bowling") {
        const bowl = v === "bowling";
        const r = bowl ? BALL_R.bowling : BALL_R.basketball;
        const L = 1.25;
        const tiers = bowl ? [
          { y: 0.36, z: 0.13 },
          { y: 0.78, z: -0.14 }
        ] : [
          { y: 0.5, z: 0.15 },
          { y: 0.95, z: -0.13 }
        ];
        const tr = 0.013;
        const xs = [-0.5, -0.25, 0, 0.25, 0.5];
        for (const t of tiers) {
          if (bowl) {
            const ci = 0.062;
            for (const x of xs) {
              b.add(lathe([[0.062, -0.012], [0.088, -0.012], [0.09, 4e-3], [0.08, 0.016], [0.07, 0.018], [0.062, 0.01], [0.062, -0.012]], 28, 40), c.m("cups"), { p: [x, t.y, t.z] });
              b.add(rbox(0.19, 8e-3, 0.15, 3e-3), frame, { p: [x, t.y - 0.016, t.z] });
              slots.push([x, t.y + 0.012 + Math.sqrt(r ** 2 - ci ** 2), t.z]);
            }
            for (const s of [-1, 1]) {
              b.add(rod([-L / 2, t.y - 0.02 - tr, t.z + s * 0.06], [L / 2, t.y - 0.02 - tr, t.z + s * 0.06], tr, tr, 10), frame);
            }
          } else {
            const rs = Math.sqrt((r + tr) ** 2 - (0.8 * r) ** 2);
            for (const s of [-1, 1]) {
              b.add(rod([-L / 2, t.y, t.z + s * rs], [L / 2, t.y, t.z + s * rs], tr, tr, 10), frame);
            }
            const cyB = t.y + 0.8 * r;
            const sr = 7e-3;
            for (const x of xs) {
              slots.push([x, cyB, t.z]);
              for (const dx of [-0.055, 0.055]) {
                const xx = x + dx;
                const rr = Math.sqrt((r + sr) ** 2 - dx * dx);
                const pts = [];
                const a0 = Math.asin(Math.min(1, rs / rr));
                for (let k = 0; k <= 8; k++) {
                  const a = -a0 + 2 * a0 * k / 8;
                  pts.push([xx, cyB - Math.cos(a) * rr, t.z + Math.sin(a) * rr]);
                }
                pts[0] = [xx, t.y, t.z - rs];
                pts[8] = [xx, t.y, t.z + rs];
                b.add(sweep(pts, sr, { seg: 12, radial: 6 }), frame);
              }
            }
          }
        }
        const z0 = bowl ? 0.26 : 0.29;
        const z1 = bowl ? -0.22 : -0.22;
        const yTop = tiers[1].y;
        for (const s of [-1, 1]) {
          const x = s * (L / 2 + 0.01);
          const pts = [
            [x, 0.08, z0],
            [x, tiers[0].y + 0.02, z0],
            [x, yTop + 0.02, z1 + 0.06],
            [x, yTop + 0.02, z1],
            [x, 0.08, z1]
          ];
          b.add(sweep(pts, 0.016, { curve: "linear", seg: 40, radial: 10 }), accent);
          b.add(rod([x, 0.08, z0], [x, 0.08, z1], 0.016, 0.016, 10), accent);
          for (const [yy, zz] of [[tiers[0].y, tiers[0].z], [tiers[1].y, tiers[1].z]]) {
            const ys = yy - (bowl ? 0.018 : 0);
            b.add(rod([x, ys, zz - 0.1], [x, ys, zz + 0.1], 0.012, 0.012, 8), accent);
            for (const e of [-1, 1]) b.add(lathe([[0, 0], [0.0155, 0], [0.0165, 0.012], [0.01, 0.02], [0, 0.021]], 12, 40).rotateX(e * PI / 2), "rubber.black", { p: [x, ys, zz + e * 0.097] });
          }
          for (const zz of [z0, z1]) {
            wheel(b, { r: 0.03, width: 0.025, style: "caster", look: "rubber.black", rim: "metal.steel", at: [x, 0.03, zz], name: `caster${s}${zz > 0 ? "f" : "b"}` });
            casterFork(b, x, zz, 0.03, 0.025, 0.08 - 0.012, frame);
          }
        }
        b.add(rod([-L / 2, 0.08, z0], [L / 2, 0.08, z0], 0.014, 0.014, 10), accent);
        b.add(rod([-L / 2, 0.08, z1], [L / 2, 0.08, z1], 0.014, 0.014, 10), accent);
        for (const p of slots) ballInto(balls.at({ p, r: [0.3, p[0] * 4, 0] }), bowl ? "bowling" : "basketball", void 0, 0.42);
        b.mark("top", [0, yTop + 0.03, z1]);
      } else {
        const L = 1;
        const D = 0.6;
        const y0 = 0.14;
        const H = 0.5;
        b.add(rbox(L, 0.025, D, 8e-3), "plastic.dark", { p: [0, y0, 0] });
        const top = y0 + H;
        b.add(sweep([[-L / 2, top, -D / 2], [L / 2, top, -D / 2], [L / 2, top, D / 2], [-L / 2, top, D / 2]], 0.014, { closed: true, curve: "linear", seg: 40, radial: 8 }), accent);
        for (const [x, z] of [[-L / 2, -D / 2], [L / 2, -D / 2], [L / 2, D / 2], [-L / 2, D / 2]]) {
          b.add(rod([x, 0.07, z], [x, top, z], 0.014, 0.014, 8), accent);
          wheel(b, { r: 0.05, width: 0.035, style: "caster", look: "rubber.black", rim: "metal.steel", at: [x * 0.92, 0.05, z * 0.85], name: `caster${x > 0 ? "R" : "L"}${z > 0 ? "f" : "b"}` });
          casterFork(b, x * 0.92, z * 0.85, 0.05, 0.035, y0 - 0.0125, frame);
        }
        const lines = [];
        const ring = [[-L / 2, 0, -D / 2], [L / 2, 0, -D / 2], [L / 2, 0, D / 2], [-L / 2, 0, D / 2], [-L / 2, 0, -D / 2]];
        for (let j = 1; j < 5; j++) lines.push(ring.map((p) => [p[0], y0 + j / 5 * H, p[2]]));
        for (let i = 1; i < 10; i++) {
          const x = -L / 2 + i / 10 * L;
          lines.push([[x, y0, -D / 2], [x, top, -D / 2]], [[x, y0, D / 2], [x, top, D / 2]], [[x, y0, -D / 2], [x, y0, D / 2]]);
        }
        for (let i = 1; i < 6; i++) {
          const z = -D / 2 + i / 6 * D;
          lines.push([[-L / 2, y0, z], [-L / 2, top, z]], [[L / 2, y0, z], [L / 2, top, z]]);
        }
        b.add(strands(lines, 35e-4), doubleSided(c.slot("frame")));
        const r = BALL_R.dodgeball;
        for (let i = 0; i < 3; i++)
          for (let j = 0; j < 2; j++) slots.push([-0.3 + i * 0.3, y0 + 0.0125 + r, -0.13 + j * 0.26]);
        for (const p of slots) ballInto(balls.at({ p, r: [0.2, p[0] * 3, 0] }), "dodgeball", void 0, 0.8);
        const hy = top - 0.05;
        b.add(sweep([[-L / 2, hy, -0.24], [-L / 2 - 0.1, hy, -0.2], [-L / 2 - 0.13, hy, -0.14], [-L / 2 - 0.13, hy, 0.14], [-L / 2 - 0.1, hy, 0.2], [-L / 2, hy, 0.24]], 0.014, { seg: 30, radial: 10 }), accent);
        b.add(zcyl(0.021, 0.22, 14), "rubber.grip", { p: [-L / 2 - 0.13, hy, 0] });
        b.mark("top", [0, top, 0]);
      }
      slots.forEach((p, i) => b.mark(`slot${i}`, p));
    }
  },
  bowlingPin: {
    desc: "Bowling pin, 38 cm regulation: glossy white maple shape with two red neck stripes; fallen state lays it on its side",
    category: "sports",
    tags: ["bowling", "pin", "skittle", "tenpin", "knock"],
    slots: { body: "plastic.white", stripe: "lacquer.red" },
    anchors: ["top", "grip"],
    tool: { shape: "compact", forward: [0, 1, 0] },
    heroScale: 1.2,
    states: {
      fallen: {
        desc: "knocked over (lies along -Z)",
        default: false,
        apply: (obj, v) => {
          const p = obj.getObjectByName("pin");
          if (!p) return;
          p.rotation.x = v ? -PI / 2 : 0;
          p.position.y = v ? 0.0605 : 0;
        }
      }
    },
    gallery: { fallen: { state: { fallen: true } } },
    build(c) {
      const p = c.b.part("pin");
      pinInto(p, 1, c.m("body"), c.m("stripe"), 32);
      p.mark("top", [0, 0.381, 0]);
      p.mark("grip", [0, 0.27, 0], GRIP);
    }
  },
  bowlingLane: {
    desc: 'Bowling lane: full regulation lane (18.3 m foul line to head pin, dark grey gutters, bold chevron arrows, accent capping and kickback walls, branded glowing masking unit, 4.5 m light-maple approach with dots, foul line and red sensor posts) or a 1.3 m tabletop lane; origin at the foul line, pins towards -Z; "slot0..9" = pin spots, gutterL/R, line, surface',
    category: "sports",
    tags: ["bowling", "lane", "alley", "gutter", "pins", "tabletop"],
    variants: ["full", "tabletop"],
    slots: { frame: "wood.dark", gutter: "metal.dark", cap: "paint.secondary", kick: "paint.primary", curtain: "fabric.dark", accent: "paint.primary" },
    anchors: ["slot0", "slot9", "gutterL", "gutterR", "line", "surface"],
    budget: "large",
    heroScale: 1,
    states: { pins: { desc: "show 10 decor pins on the spots (use separate bowlingPin assets for physics)", default: false, apply: (obj, v) => show(obj, "pins", !!v) } },
    gallery: { pins: { state: { pins: true } }, tabletop: { variant: "tabletop", state: { pins: true } } },
    build(c) {
      if (c.variant === "tabletop") laneInto(c, { W: 0.2, gw: 0.04, L: 0.95, deck: 0.1, appr: 0.15, top: 0.05, dt: 0.012, wall: 0.025, table: true });
      else laneInto(c, { W: 1.066, gw: 0.235, L: 18.29, deck: 0.9, appr: 4.5, top: 0.14, dt: 0.05, wall: 0.08, table: false });
    }
  },
  ballMachine: {
    desc: 'Ball machine / launcher: wheeled tennis ball machine with a hopper, two-wheel pitching machine on a tripod, shuttle launcher with a feeder tube, or a dodgeball air cannon on a cart; "muzzle" (+Z = launch direction), "hopper"',
    category: "sports",
    tags: ["ball machine", "launcher", "pitching machine", "tennis", "shuttle", "cannon", "dodgeball", "practice", "feeder"],
    variants: MACHINES,
    slots: { body: "paint.primary", dark: "plastic.dark", metal: "metal.steel", hopper: "plastic.dark" },
    anchors: ["muzzle", "hopper"],
    heroScale: 1,
    states: {
      on: { desc: "running (status lamp green) or off (red)", default: true, apply: (obj, v) => setPartMat(obj, "status", v ? "glow.ok" : "glow.bad") },
      aim: {
        desc: "launch elevation in radians (head pitch)",
        default: 0.15,
        range: [-0.2, 0.7],
        apply: (obj, v) => {
          const h = obj.getObjectByName("head");
          if (h) h.rotation.x = -Number(v);
        }
      }
    },
    gallery: { pitching: { variant: "pitching" }, shuttle: { variant: "shuttle", state: { on: false } }, cannon: { variant: "cannon", state: { aim: 0.35 } } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const body = c.m("body");
      const dark = c.m("dark");
      const metal = c.m("metal");
      const status = (p, ry = 0) => lamp(b.at({ p, r: [0, ry, 0] }), { r: 0.012, look: "glow.ok", name: "status" });
      if (v === "tennis") {
        b.add(rbox(0.46, 0.36, 0.62, 0.035), body, { p: [0, 0.29, 0] });
        b.add(rbox(0.47, 0.04, 0.63, 0.015), dark, { p: [0, 0.12, 0] });
        for (const s of [-1, 1]) {
          wheel(b, { r: 0.1, width: 0.05, style: "car", look: "rubber.black", rim: metal, at: [s * 0.265, 0.1, -0.2], name: s < 0 ? "wheelL" : "wheelR" });
          b.add(rbox(0.06, 0.1, 0.06, 0.015), "rubber.black", { p: [s * 0.17, 0.05, 0.24] });
        }
        b.add(sweep([[-0.19, 0.44, -0.3], [-0.19, 0.78, -0.44], [0.19, 0.78, -0.44], [0.19, 0.44, -0.3]], 0.012, { curve: "linear", seg: 30, radial: 8 }), metal);
        b.add(rod([-0.16, 0.78, -0.44], [0.16, 0.78, -0.44], 0.018, 0.018, 12), "rubber.grip");
        vessel(b.at({ p: [0, 0.47, 0.02] }), { profile: "bucket", h: 0.2, r: 0.27, look: c.m("hopper"), wall: 6e-3, floor: 0.032 });
        const load = b.part("load", { p: [0, 0.6, 0.02] });
        for (let i = 0; i < 9; i++) {
          const a = i * 2.4;
          const rr = 0.04 + i * 0.019;
          load.add(sphere(BALL_R.tennis, 12, 8), M(13623866, "cloth"), { p: [Math.cos(a) * rr, BALL_R.tennis * (i % 3 === 0 ? 1.6 : 1), Math.sin(a) * rr] });
        }
        b.mark("hopper", [0, 0.49, 0.02]);
        const head = b.part("head", { p: [0, 0.36, 0.31] });
        b.add(rbox(0.17, 0.17, 0.014, 0.01), dark, { p: [0, 0.36, 0.312] });
        head.add(zlathe([[0, -0.01], [0.05, -0.01], [0.052, 0.045], [0.058, 0.052], [0.058, 0.06], [0.044, 0.062], [0.04, 0.02], [0, 0.02]], 20, 40), dark);
        head.add(zlathe([[0.0525, 0.03], [0.0565, 0.03], [0.0565, 0.044], [0.0525, 0.044], [0.0525, 0.03]], 24, 40), body);
        head.mark("muzzle", [0, 0, 0.065]);
        status([0.13, 0.4, -0.311], PI);
        knob(b.at({ p: [-0.06, 0.4, -0.311], r: [0, PI, 0] }), { r: 0.02, look: "plastic.white", name: "speed" });
        knob(b.at({ p: [-0.15, 0.4, -0.311], r: [0, PI, 0] }), { r: 0.02, look: "plastic.white", name: "spin" });
      } else if (v === "pitching") {
        tripod(b, 0.45, 0.42, dark, 0.026);
        const py = 0.98;
        b.add(rbox(0.64, 0.05, 0.08, 0.012), dark, { p: [0, 0.47, 0] });
        for (const s of [-1, 1]) {
          b.add(rbox(0.045, py - 0.46, 0.07, 0.012), dark, { p: [s * 0.3, (py + 0.46) / 2, 0] });
          b.add(xcyl(0.035, 0.03, 16), metal, { p: [s * 0.335, py, 0] });
        }
        const head = b.part("head", { p: [0, py, 0] });
        const wy = 0.232;
        for (const s of [-1, 1]) {
          head.add(rbox(0.024, 0.66, 0.16, 0.02), body, { p: [s * 0.11, 0, 0] });
          head.add(xcyl(0.02, 0.21, 12), metal, { p: [s * 0.215, 0, 0] });
        }
        for (const s of [-1, 1]) {
          wheel(head, { r: 0.2, width: 0.07, style: "car", look: "rubber.black", rim: metal, at: [0, s * wy, 0], name: s > 0 ? "wheelL" : "wheelR" });
          head.add(xcyl(0.016, 0.24, 10), metal, { p: [0, s * wy, 0] });
          const mx = s > 0 ? 1 : -1;
          head.add(xcyl(0.062, 0.13, 20), dark, { p: [mx * 0.19, s * wy, 0] });
          head.add(xcyl(0.066, 0.016, 20), body, { p: [mx * 0.257, s * wy, 0] });
          head.add(lathe([[0.215, -0.045], [0.228, -0.045], [0.228, 0.045], [0.215, 0.045], [0.215, -0.045]], 20, 40, 0, PI).rotateZ(PI / 2).rotateX(s > 0 ? 0 : PI), body, { p: [0, s * wy, 0] });
        }
        const chute = [
          [0, 0, -0.25],
          [0, 0.05, -0.36],
          [0, 0.2, -0.46],
          [0, 0.36, -0.5]
        ];
        head.add(sweep(chute, 0.045, { seg: 16, radial: 14, caps: true }), c.m("hopper"));
        for (const s of [-1, 1]) head.add(rod([s * 0.11, 0.25, -0.07], [s * 0.04, 0.3, -0.48], 0.012, 0.012, 8), metal);
        for (const s of [-1, 1]) head.add(rod([s * 0.11, -0.1, -0.07], [s * 0.035, 0.02, -0.27], 0.012, 0.012, 8), metal);
        vessel(head.at({ p: [0, 0.36, -0.5] }), { profile: "bucket", h: 0.24, r: 0.2, look: c.m("hopper"), wall: 6e-3, floor: 0.0384 });
        head.add(torus(0.205, 0.01, 8, 32).rotateX(PI / 2), body, { p: [0, 0.6, -0.5] });
        head.add(rbox(0.244, 0.012, 0.16, 4e-3), metal, { p: [0, -0.045, 0.22] });
        for (const s of [-1, 1]) head.add(rbox(0.024, 0.03, 0.08, 6e-3), body, { p: [s * 0.11, -0.045, 0.11] });
        head.mark("muzzle", [0, 0, 0.3]);
        head.mark("hopper", [0, 0.4, -0.5]);
        status([0.2, 0.47, 0.041]);
      } else if (v === "shuttle") {
        tripod(b, 0.9, 0.34, dark, 0.024);
        const head = b.part("head", { p: [0, 1.06, 0] });
        head.add(rbox(0.36, 0.22, 0.44, 0.035), body, { p: [0, 0, 0] });
        head.add(rbox(0.37, 0.03, 0.45, 0.012), dark, { p: [0, -0.1, 0] });
        head.add(rbox(0.22, 0.09, 0.03, 0.012), dark, { p: [0, 0.01, 0.222] });
        head.add(rbox(0.17, 0.045, 0.02, 8e-3), "ink", { p: [0, 0.01, 0.233] });
        head.add(rbox(0.2, 8e-3, 0.012, 3e-3), "glow.interact", { p: [0, 0.062, 0.232] });
        for (const s of [-1, 1]) {
          head.add(cyl(0.085, 0.04, 24).rotateZ(PI / 2), dark, { p: [s * (0.18 + (s > 0 ? 0.04 : 0)), 0, 0.02] });
          for (const rr of [0.03, 0.055, 0.078]) head.add(torus(rr, 4e-3, 6, 24).rotateY(PI / 2), metal, { p: [s * 0.222, 0, 0.02] });
          head.add(rbox(6e-3, 0.16, 0.012, 3e-3), metal, { p: [s * 0.222, 0, 0.02] });
        }
        const my = 0.11;
        const mh = 0.6;
        for (let k = 0; k < 4; k++) {
          const a = k * TAU / 4 + PI / 4;
          head.add(rod([Math.cos(a) * 0.05, my, -0.08 + Math.sin(a) * 0.05], [Math.cos(a) * 0.05, my + mh, -0.08 + Math.sin(a) * 0.05], 5e-3, 5e-3, 6), metal);
        }
        for (const y of [my + 0.01, my + mh * 0.5, my + mh - 0.01]) head.add(lathe([[0.046, -8e-3], [0.058, -8e-3], [0.058, 8e-3], [0.046, 8e-3], [0.046, -8e-3]], 22, 40), body, { p: [0, y, -0.08] });
        head.add(cyl(0.06, 0.02, 18), dark, { p: [0, my + mh, -0.08] });
        for (let i = 0; i < 10; i++) {
          const yy = my + 0.035 + i * 0.054;
          head.add(lathe([[0.011, 0], [0.04, 0.062], [0.042, 0.066], [0.038, 0.066], [9e-3, 6e-3], [0.011, 0]], 14, 40), "paper.white", { p: [0, yy, -0.08] });
          head.add(bandOf([[0.011, 0], [0.04, 0.062]], 0.044, 0.05, 1.02, 1, 14), M(10134445, "matte"), { p: [0, yy, -0.08] });
          head.add(sphere(0.0135, 10, 6).scale(1, 0.9, 1), M(13146722, "matte"), { p: [0, yy - 4e-3, -0.08] });
        }
        head.mark("muzzle", [0, 0.01, 0.25]);
        head.mark("hopper", [0, my + mh, -0.08]);
        status([0.12, 1.12, 0.221]);
      } else {
        for (const s of [-1, 1])
          for (const z of [-0.3, 0.3]) wheel(b, { r: 0.13, width: 0.06, style: "caster", look: "rubber.black", rim: metal, at: [s * 0.33, 0.13, z], name: `wheel${s}${z}` });
        b.add(rbox(0.6, 0.06, 0.9, 0.015), dark, { p: [0, 0.19, 0] });
        b.add(rod([-0.35, 0.13, -0.3], [0.35, 0.13, -0.3], 0.015, 0.015, 8), metal);
        b.add(rod([-0.35, 0.13, 0.3], [0.35, 0.13, 0.3], 0.015, 0.015, 8), metal);
        for (const s of [-1, 1]) {
          b.add(zcyl(0.05, 0.36, 14), metal, { p: [s * 0.24, 0.27, -0.1] });
          for (const z of [-0.25, 0.05]) b.add(zcyl(0.052, 0.012, 18), body, { p: [s * 0.24, 0.27, z] });
          b.add(rbox(0.04, 0.47, 0.12, 0.01), body, { p: [s * 0.17, 0.455, 0.05] });
        }
        for (const s of [-1, 1]) {
          b.add(sweep([[s * 0.24, 0.27, 0.08], [s * 0.26, 0.36, 0.1], [s * 0.21, 0.55, 0.08], [s * 0.21, 0.65, 0.05]], 0.012, { seg: 16, radial: 8 }), "rubber.black");
          b.add(xcyl(0.045, 0.03, 16), metal, { p: [s * 0.205, 0.65, 0.05] });
        }
        const head = b.part("head", { p: [0, 0.65, 0.05] });
        head.add(zlathe([[0.13, -0.45], [0.14, -0.42], [0.13, 0.42], [0.155, 0.5], [0.165, 0.56], [0.118, 0.56], [0.118, -0.3], [0, -0.3]], 24, 40), body);
        head.add(zlathe([[0, -0.47], [0.1, -0.47], [0.13, -0.45], [0, -0.45]], 24, 40), dark);
        for (const z of [-0.2, 0.2]) head.add(zlathe([[0.13, z - 0.015], [0.142, z - 0.015], [0.142, z + 0.015], [0.13, z + 0.015], [0.13, z - 0.015]], 28, 40), metal);
        head.add(xcyl(0.035, 0.38, 12), metal, { p: [0, 0, 0] });
        head.add(rbox(0.22, 0.14, 0.26, 0.02), dark, { p: [0, 0.13, -0.27] });
        head.add(rbox(0.24, 0.02, 0.28, 8e-3), metal, { p: [0, 0.205, -0.27] });
        vessel(head.at({ p: [0, 0.215, -0.27] }), { profile: "bucket", h: 0.24, r: 0.2, look: c.m("hopper"), wall: 6e-3, floor: 0.0384 });
        head.add(xcyl(0.035, 0.02, 18), metal, { p: [0.12, 0.13, -0.22] });
        head.add(xcyl(0.029, 4e-3, 18), "paint.white", { p: [0.131, 0.13, -0.22] });
        head.add(box(2e-3, 0.024, 4e-3), "ink", { p: [0.134, 0.135, -0.22], r: [0.6, 0, 0] });
        head.mark("muzzle", [0, 0, 0.56]);
        head.mark("hopper", [0, 0.24, -0.27]);
        status([0.302, 0.25, 0.3], PI / 2);
      }
    }
  }
};
function arrowInto(b, kind, look, lod = false) {
  const L = 0.76;
  const wood = kind !== "target";
  const sr = wood ? 4e-3 : 38e-4;
  const rs = lod ? 8 : 14;
  const pl = kind === "broadhead" ? 0.036 : 0.05;
  b.add(lathe(lod ? [[0, 2e-3], [47e-4, 3e-3], [49e-4, 0.011], [0, 0.015]] : [[0, 2e-3], [35e-4, 2e-3], [47e-4, 4e-3], [49e-4, 0.011], [42e-4, 0.015], [0, 0.015]], rs, 40), look.nock);
  b.add(lathe([[0, 0.0145], [sr * 0.92, 0.0145], [sr, 0.02], [sr, L - pl + 4e-3], [0, L - pl + 4e-3]], rs, 40), look.shaft);
  b.add(bandOf([[sr, 0], [sr, 1]], 0.018, 0.135, 1.08, 1, rs), look.wrap ?? "paint.white");
  if (wood) for (const y of lod ? [0.152] : [0.14, 0.152, 0.17]) b.add(bandOf([[sr, 0], [sr, 1]], y, y + 6e-3, 1.1, 1, rs), look.cock);
  const vane = wood ? polyShape([[0, 0.025], [8e-3, 0.03], [0.019, 0.075], [0.018, 0.105], [0, 0.122]]) : polyShape([[0, 0.028], [6e-3, 0.033], [0.017, 0.07], [0.016, 0.1], [0, 0.123]]);
  for (let k = 0; k < 3; k++) {
    const g = ext(vane, 9e-4, 0, 1, 4).translate(sr * 0.9, 0, 0).rotateY(k * TAU / 3 + PI / 2);
    b.add(g, doubleSided(k === 0 ? look.cock : look.fletch));
  }
  if (kind === "broadhead") {
    b.add(lathe([[0, L - 0.036], [sr, L - 0.036], [58e-4, L - 0.03], [58e-4, L - 0.012], [35e-4, L - 4e-3], [0, L + 4e-3]], rs, 40), look.point);
    const blade = polyShape([[0, L - 0.05], [0.018, L - 0.032], [35e-4, L + 4e-3], [0, L + 8e-3]]);
    for (let k = 0; k < 3; k++) b.add(ext(blade, 16e-4, 0, 1, 2).rotateY(k * TAU / 3 + PI / 2), look.point);
  } else {
    const tipP = lod ? [[0, L - pl], [sr, L - pl], [52e-4, L - pl + 3e-3], [52e-4, L - 0.024], [26e-4, L - 7e-3], [0, L]] : [[0, L - pl], [sr, L - pl], [52e-4, L - pl + 3e-3], [52e-4, L - 0.026], [46e-4, L - 0.016], [28e-4, L - 6e-3], [1e-3, L - 1e-3], [0, L]];
    b.add(lathe(tipP, rs, 40), look.point);
    if (!lod) b.add(bandOf([[52e-4, 0], [52e-4, 1]], L - pl + 4e-3, L - pl + 8e-3, 1.06, 1, 14), "metal.dark");
  }
}
const BOWS = {
  recurve: { L: 1.68, draw: 0.58 },
  long: { L: 1.8, draw: 0.66 },
  compound: { L: 1, draw: 0.6 }
};
function setBowString(obj, draw) {
  const s = obj.getObjectByName("string");
  if (!s) return;
  const [top0, bot0, rest, len, rootT, rootB, k] = s.userData.bow;
  const flex = (p, o, th2) => {
    const y = p[1] - o[1];
    const z = p[2] - o[2];
    return [p[0], o[1] + y * Math.cos(th2) - z * Math.sin(th2), o[2] + y * Math.sin(th2) + z * Math.cos(th2)];
  };
  const th = k * draw;
  const top = flex(top0, rootT, -th);
  const bot = flex(bot0, rootB, th);
  for (const [n, a] of [
    ["limbT", -th],
    ["limbB", th]
  ]) {
    const l = obj.getObjectByName(n);
    if (l) l.rotation.x = a;
  }
  const mid = [rest[0], rest[1], rest[2] - len * draw];
  s.geometry.dispose();
  s.geometry = tint(sweep([top, mid, bot], 34e-4, { curve: "linear", seg: 24, radial: 8 }), () => 1);
  obj.userData.bowDraw = draw;
  const arrow = obj.getObjectByName("nocked");
  if (arrow) {
    arrow.position.set(arrow.position.x, mid[1], mid[2]);
    arrow.visible = draw > 0.05 && obj.userData.bowNocked !== false;
    arrow.scale.setScalar(arrow.visible ? 1 : 1e-4);
  }
  for (const [n, dy] of [
    ["stringMid", 0],
    ["grip2", 0],
    ["nock", 0.012]
  ]) {
    const m = obj.getObjectByName(n);
    if (m) m.position.set(mid[0], mid[1] + dy, mid[2]);
  }
}
const RING_COLS = [16106776, 14692911, 3117024, 1908002, 16052970];
function targetFace(b, R) {
  const step = R / 10;
  const face = b.mesh("targetFace", annulus(0, 2 * step, 40), M(RING_COLS[0], "matte"));
  face.userData.ringRadii = Array.from({ length: 10 }, (_, i) => +((i + 1) * step).toFixed(4));
  face.userData.scores = [10, 9, 8, 7, 6, 5, 4, 3, 2, 1];
  for (let k = 1; k < 5; k++) b.add(annulus(2 * k * step, 2 * (k + 1) * step, 40 + k * 8), M(RING_COLS[k], "matte"));
  const lw = Math.max(12e-4, R * 3e-3);
  for (let i = 1; i <= 10; i++) b.add(annulus(i * step - lw / 2, i * step + lw / 2, 40 + i * 6), i === 7 ? M(16052970, "matte") : "ink", { p: [0, 0, 15e-4] });
  b.add(annulus(step * 0.5 - lw / 2, step * 0.5 + lw / 2, 24), "ink", { p: [0, 0, 15e-4] });
  b.add(sphere(step * 0.06, 6, 4).scale(1, 1, 0.4), "ink", { p: [0, 0, 15e-4] });
}
const DART_ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
const DART_R = { bull: 635e-5, outerBull: 0.0159, tripleIn: 0.099, tripleOut: 0.107, doubleIn: 0.162, doubleOut: 0.17 };
const archery = {
  bow: {
    desc: "Bow, strung: recurve (1.68 m, wooden riser, recurved limbs), longbow (1.8 m, leather grip) or compound (1 m, cams and cables); vertical, belly and string towards -Z (archer), target +Z; draw state pulls the string back",
    category: "sports",
    tags: ["bow", "archery", "recurve", "longbow", "compound", "arrow", "shoot"],
    variants: ["recurve", "long", "compound"],
    slots: { riser: "wood.mid", limbs: "paint.dark", grip: "leather", string: "fabric.dark", accent: "paint.primary" },
    anchors: ["grip", "grip2", "nock", "stringMid", "arrowRest"],
    tool: { shape: "stick", forward: [0, 0, 1], twoHanded: "grip2" },
    heroScale: 1,
    states: {
      draw: { desc: "string draw 0..1 (full draw about 0.6 m back, the limbs flex as it draws); a nocked arrow shows while drawn", default: 0, range: [0, 1], apply: (obj, v) => setBowString(obj, Number(v)) },
      nocked: {
        desc: "show the nocked arrow while the string is drawn (false = draw an empty string)",
        default: true,
        apply: (obj, v) => {
          obj.userData.bowNocked = !!v;
          setBowString(obj, Number(obj.userData.bowDraw ?? 0));
        }
      }
    },
    gallery: { long: { variant: "long" }, compound: { variant: "compound" }, drawn: { state: { draw: 0.8 } } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const K = BOWS[v] ?? BOWS.recurve;
      const cy = K.L / 2;
      const limbs = c.m("limbs");
      const riserLook = v === "compound" ? c.m("riser", "metal.dark") : c.m("riser");
      let top;
      let bot;
      let restZ;
      let rootT;
      let rootB;
      let flexK;
      const limb = (sd, root) => b.part(sd > 0 ? "limbT" : "limbB", { p: root }).at({ p: [-root[0], -root[1], -root[2]] });
      if (v === "long") {
        rootT = [0, cy + 0.09, -5e-3];
        rootB = [0, cy - 0.09, -5e-3];
        flexK = 0.2;
        for (const s2 of [-1, 1]) {
          const lb = limb(s2, s2 > 0 ? rootT : rootB);
          const pts = [
            [0, cy + s2 * 0.04, -5e-3],
            [0, cy + s2 * 0.35, -0.045],
            [0, cy + s2 * 0.62, -0.13],
            [0, cy + s2 * 0.82, -0.21],
            [0, cy + s2 * 0.895, -0.245]
          ];
          lb.add(sweep(pts, (t) => [0.016 - 0.01 * t, 0.012 - 5e-3 * t], { seg: 24, radial: 10, up: [0, 0, 1], caps: true }), c.m("riser", "wood.light"));
          lb.add(sweep(pts.slice(3), (t) => [85e-4 - 2e-3 * t, 85e-4 - 2e-3 * t], { seg: 6, radial: 8, up: [0, 0, 1], caps: true }), "wood.dark");
          lb.add(lathe([[4e-3, 0], [6e-3, 0.01], [4e-3, 0.03], [0, 0.04]], 10, 40), "paint.white", { p: [0, cy + s2 * 0.88, -0.24], r: [s2 > 0 ? -0.45 : PI + 0.45, 0, 0] });
        }
        b.add(sweep([[0, cy - 0.09, -4e-3], [0, cy + 0.09, -4e-3]], () => [0.0185, 0.017], { seg: 6, radial: 12, up: [0, 0, 1], caps: "round" }), c.m("grip"));
        b.add(sweep([[0, cy + 0.09, -4e-3], [0, cy + 0.102, -4e-3]], () => [0.0195, 0.018], { seg: 2, radial: 12, up: [0, 0, 1] }), c.m("accent"));
        top = [0, cy + 0.87, -0.248];
        bot = [0, cy - 0.87, -0.248];
        restZ = -0.248;
        b.mark("arrowRest", [0.016, cy + 0.105, -4e-3]);
      } else if (v === "recurve") {
        rootT = [0, cy + 0.29, -0.01];
        rootB = [0, cy - 0.29, -0.01];
        flexK = 0.24;
        const riser = polyShape([
          [-5e-3, -0.31],
          [0.03, -0.3],
          [0.034, -0.13],
          [0.062, -0.08],
          [0.066, -0.03],
          [0.036, 0.03],
          [0.03, 0.12],
          [0.034, 0.3],
          [-5e-3, 0.31],
          [-0.022, 0.2],
          [-0.026, 0],
          [-0.022, -0.2]
        ]);
        b.add(ext(riser, 0.028, 4e-3, 2, 4).rotateY(PI / 2), riserLook, { p: [0, cy, 0] });
        for (const s2 of [-1, 1]) b.add(rbox(0.039, 8e-3, 0.052, 2e-3), c.m("accent"), { p: [0, cy + s2 * 0.29, -0.0133] });
        b.add(sweep([[0, cy - 0.085, -0.045], [0, cy - 0.03, -0.062], [0, cy + 0.025, -0.04]], () => [0.0175, 0.012], { seg: 10, radial: 10, up: [0, 0, 1], caps: "round" }), c.m("grip"));
        for (const s2 of [-1, 1]) {
          const pts = [
            [0, cy + s2 * 0.29, -0.01],
            [0, cy + s2 * 0.5, -0.08],
            [0, cy + s2 * 0.69, -0.18],
            [0, cy + s2 * 0.78, -0.232],
            [0, cy + s2 * 0.815, -0.232],
            [0, cy + s2 * 0.845, -0.205],
            [0, cy + s2 * 0.866, -0.165],
            [0, cy + s2 * 0.876, -0.125]
          ];
          const lb = limb(s2, s2 > 0 ? rootT : rootB);
          lb.add(sweep(pts, (t) => [0.021 - 0.013 * t, 65e-4 - 25e-4 * t], { seg: 34, radial: 10, up: [0, 0, 1], caps: true }), limbs);
          lb.add(sweep(pts.slice(4), () => [95e-4, 5e-3], { seg: 10, radial: 8, up: [0, 0, 1], caps: true }), c.m("accent"));
        }
        top = [0, cy + 0.79, -0.24];
        bot = [0, cy - 0.79, -0.24];
        restZ = -0.24;
        b.add(rbox(0.012, 0.01, 0.02, 3e-3), "plastic.dark", { p: [0.017, cy + 0.045, -0.01] });
        b.add(rod([0.015, cy + 0.12, -0], [0.06, cy + 0.12, 0.12], 3e-3, 3e-3, 6), "metal.dark");
        b.add(rbox(0.012, 0.025, 0.012, 3e-3), "metal.dark", { p: [0.06, cy + 0.12, 0.12] });
        b.add(rod([0, cy - 0.22, 0.02], [0, cy - 0.22, 0.32], 6e-3, 6e-3, 10), "metal.dark");
        b.add(cyl(0.014, 0.05, 12).rotateX(PI / 2), "rubber.black", { p: [0, cy - 0.22, 0.31] });
        b.mark("arrowRest", [0.017, cy + 0.052, -0.01]);
      } else {
        rootT = [0, cy + 0.27, -0.015];
        rootB = [0, cy - 0.27, -0.015];
        flexK = 0.1;
        const riser = polyShape([
          [0, -0.3],
          [0.035, -0.28],
          [0.05, -0.12],
          [0.075, -0.07],
          [0.075, -0.02],
          [0.045, 0.04],
          [0.05, 0.25],
          [0, 0.3],
          [-0.03, 0.22],
          [-0.02, 0.08],
          [-0.035, 0],
          [-0.02, -0.08],
          [-0.03, -0.22]
        ]);
        riser.holes.push(polyShape([[0.012, 0.09], [0.034, 0.12], [0.03, 0.22], [8e-3, 0.24], [-0.012, 0.2], [-6e-3, 0.11]].reverse()));
        riser.holes.push(polyShape([[0.012, -0.09], [0.034, -0.12], [0.022, -0.24], [0, -0.25], [-0.016, -0.2], [-6e-3, -0.11]]));
        b.add(ext(riser, 0.036, 4e-3, 2, 4).rotateY(PI / 2), riserLook, { p: [0, cy, 0] });
        b.add(sweep([[0, cy - 0.09, -0.058], [0, cy - 0.04, -0.072], [0, cy + 0.01, -0.05]], () => [0.018, 0.012], { seg: 10, radial: 10, up: [0, 0, 1], caps: "round" }), c.m("grip", "rubber.grip"));
        for (const s2 of [-1, 1]) {
          const lb = limb(s2, s2 > 0 ? rootT : rootB);
          for (const x of [-0.017, 0.017]) lb.add(sweep([[x, cy + s2 * 0.26, -0.012], [x, cy + s2 * 0.44, -0.1]], () => [75e-4, 0.013], { seg: 2, radial: 8, up: [0, 0, 1], caps: true, curve: "linear" }), limbs);
          b.add(rbox(0.054, 0.07, 0.055, 0.01), c.m("accent"), { p: [0, cy + s2 * 0.29, -0.02] });
          lb.add(xcyl(0.042, 0.012, 22), "metal.brushed", { p: [0, cy + s2 * 0.44, -0.115] });
          lb.add(xcyl(0.03, 0.016, 18), c.m("accent"), { p: [0, cy + s2 * 0.44, -0.115] });
          lb.add(xcyl(6e-3, 0.05, 8), "metal.chrome", { p: [0, cy + s2 * 0.44, -0.115] });
        }
        top = [0, cy + 0.44, -0.157];
        bot = [0, cy - 0.44, -0.157];
        restZ = -0.157;
        b.add(rod([0.012, cy + 0.44, -0.08], [0.03, cy, -0.05], 2e-3, 2e-3, 6), "ink");
        b.add(rod([0.03, cy, -0.05], [0.012, cy - 0.44, -0.11], 2e-3, 2e-3, 6), "ink");
        b.add(rod([6e-3, cy - 0.1, -0.02], [0.03, cy - 0.1, -0.05], 4e-3, 4e-3, 6), "metal.dark");
        b.add(rod([0, cy - 0.18, 0.04], [0, cy - 0.18, 0.4], 9e-3, 9e-3, 10), "metal.dark");
        b.add(cyl(0.02, 0.07, 14).rotateX(PI / 2), "rubber.black", { p: [0, cy - 0.18, 0.39] });
        b.add(rbox(0.012, 0.06, 0.05, 4e-3), "metal.dark", { p: [0.03, cy + 0.12, 0.05] });
        for (let k = 0; k < 3; k++) b.add(sphere(3e-3, 6, 4), "glow.ok", { p: [0.03, cy + 0.105 + k * 0.015, 0.076] });
        b.add(rod([0.015, cy + 0.12, 0.02], [0.03, cy + 0.12, 0.04], 4e-3, 4e-3, 6), "metal.dark");
        b.mark("arrowRest", [0.018, cy + 0.06, -0.02]);
        b.add(rbox(0.01, 0.012, 0.03, 3e-3), "plastic.dark", { p: [0.018, cy + 0.052, -0.02] });
      }
      const rest = [0, cy + 0.03, restZ];
      const s = b.mesh("string", tint(sweep([top, rest, bot], 34e-4, { curve: "linear", seg: 24, radial: 8 }), () => 1), doubleSided(c.slot("string")));
      const ax = 0.026;
      const na = b.part("nocked", { p: [ax, rest[1], rest[2]], r: [PI / 2, 0, 0] });
      arrowInto(na, "target", { shaft: "paint.dark", fletch: c.m("accent"), cock: "paint.accent", nock: "plastic.accent", point: "metal.steel" }, true);
      s.userData.bow = [top, bot, rest, K.draw, rootT, rootB, flexK];
      b.mark("grip", [0, cy - 0.03, v === "long" ? -4e-3 : -0.04], GRIP);
      b.mark("stringMid", rest);
      b.mark("grip2", rest);
      b.mark("nock", [rest[0], rest[1] + 0.012, rest[2]]);
    }
  },
  arrow: {
    desc: "Arrow, 0.76 m: carbon target arrow, wooden arrow with feather cresting, or a broadhead hunting arrow; 3 vanes at 120 deg (9.5 x 1.8 cm, contrasting cock vane) over a white crest wrap, 1.5 cm coloured nock, point 2x the shaft; nock at y = 0, point up",
    category: "sports",
    tags: ["arrow", "archery", "bow", "shoot", "projectile", "bolt"],
    variants: ["target", "wood", "broadhead"],
    slots: { shaft: "paint.dark", fletch: "paint.primary", cock: "paint.accent", nock: "plastic.accent", point: "metal.steel", wrap: "paint.white" },
    anchors: ["nock", "tip", "grip"],
    tool: { shape: "stick", forward: [0, 1, 0] },
    heroScale: 1.3,
    gallery: { wood: { variant: "wood" }, broadhead: { variant: "broadhead" } },
    build(c) {
      const kind = c.variant;
      arrowInto(c.b, kind, {
        shaft: kind === "target" ? c.m("shaft") : c.m("shaft", "wood.light"),
        fletch: c.m("fletch"),
        cock: kind === "target" ? c.m("cock") : c.m("cock", "paint.dark"),
        nock: c.m("nock"),
        point: c.m("point"),
        wrap: kind === "target" ? c.m("wrap") : c.m("wrap", "paint.white")
      });
      c.b.mark("nock", [0, 4e-3, 0], GRIP);
      c.b.mark("tip", [0, 0.76, 0]);
      c.b.mark("grip", [0, 0.38, 0], GRIP);
    }
  },
  quiver: {
    desc: 'Leather back quiver, 0.52 m tube with a brass rim collar, stitched seam, dark bottom cap and strap, holding up to 6 splayed arrows (fletching up); arrows state sets how many show, "slotN" = arrow nocks',
    category: "sports",
    tags: ["quiver", "archery", "arrows", "leather", "medieval"],
    slots: { body: "leather", trim: "wood.dark", accent: "paint.primary", fletch: "paint.primary" },
    anchors: ["inside", "top", "slot0", "grip"],
    heroScale: 1,
    states: {
      arrows: {
        desc: "number of arrows in the quiver (0..6)",
        default: 6,
        range: [0, 6],
        apply: (obj, v) => {
          for (let i = 0; i < 6; i++) show(obj, `arrow${i}`, i < Number(v));
        }
      }
    },
    gallery: { two: { state: { arrows: 2 } } },
    build(c) {
      const b = c.b;
      const H = 0.52;
      const body = c.m("body");
      vessel(b, { profile: [[0.86, 0], [0.96, 0.03], [1, 0.1], [1, 1]], h: H, r: 0.055, look: body, wall: 4e-3, lip: "roll" });
      const prof = [
        [0.0473, 0],
        [0.0528, 0.0156],
        [0.055, 0.052],
        [0.055, H]
      ];
      b.add(bandOf(prof, 0, 0.05, 1.04, 4, 28), M(3810326, "matte"));
      b.add(lathe([[0, -1e-3], [0.049, -1e-3], [0.0505, 4e-3]], 28, 40), M(3021840, "matte"));
      b.add(bandOf(prof, H - 0.05, H - 0.014, 1.04, 2, 28), c.m("trim"));
      b.add(lathe([[0.0575, H - 0.016], [0.06, H - 0.012], [0.06, H + 4e-3], [0.0575, H + 8e-3], [0.0545, H + 8e-3]], 32, 40), "metal.brass");
      b.add(bandOf(prof, 0.24, 0.26, 1.03, 2, 28), c.m("accent"));
      b.add(rbox(8e-3, H - 0.1, 6e-3, 25e-4), M(5912608, "matte"), { p: [0.0565, 0.05 + (H - 0.1) / 2, 0] });
      for (let y = 0.07; y < H - 0.06; y += 0.016) b.add(rbox(4e-3, 8e-3, 3e-3, 1e-3), M(15259304, "matte"), { p: [0.0605, y, 0], r: [0, 0, 0.35] });
      b.add(sweep([[0, H - 0.03, -0.056], [0, H - 0.06, -0.12], [0, H * 0.5, -0.15], [0, 0.1, -0.12], [0, 0.03, -0.057]], () => [0.02, 3e-3], { seg: 24, radial: 8, up: [1, 0, 0] }), c.m("trim"));
      const fl = c.m("fletch");
      const tilt = 4.5 * PI / 180;
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * TAU + 0.3;
        const centre = i === 5;
        const rr = centre ? 4e-3 : 0.046;
        const x = Math.cos(a) * rr;
        const z = Math.sin(a) * rr;
        const yTop = 0.8 + i % 3 * 0.02;
        const tl = centre ? 0.02 : tilt;
        const d = [-Math.cos(a) * Math.sin(tl), -Math.cos(tl), -Math.sin(a) * Math.sin(tl)];
        const part = b.part(`arrow${i}`, { p: [x, yTop, z], r: frameY(d) });
        arrowInto(part, i % 2 ? "wood" : "target", { shaft: i % 2 ? "wood.light" : "paint.dark", fletch: fl, cock: i % 2 ? "paint.dark" : "paint.accent", nock: "plastic.accent", point: "metal.steel" }, true);
        b.mark(`slot${i}`, [x, yTop, z]);
      }
      b.mark("top", [0, H, 0]);
      b.mark("grip", [0, H * 0.5, -0.15], GRIP);
    }
  },
  archeryTarget: {
    desc: 'Archery target with a 10-ring WA face: straw boss on a wooden easel (122 cm face), foam board on a steel stand (80 cm) or a stacked hay bale (54 cm); "face" = centre (+Z), mesh "targetFace".userData.ringRadii / scores',
    category: "sports",
    tags: ["archery", "target", "bullseye", "butt", "hay bale", "range", "axe throwing"],
    variants: ["stand", "board", "hay"],
    slots: { boss: "straw", frame: "wood.mid", band: "fabric.accent", twine: "fabric.dark" },
    anchors: ["face", "top"],
    heroScale: 1,
    gallery: { board: { variant: "board" }, hay: { variant: "hay" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      if (v === "stand") {
        const frame = c.m("frame");
        const tilt = 0.17;
        const cy = 1.25;
        const fb = b.at({ p: [0, cy, 0.02], r: [-tilt, 0, 0] });
        const prof = [];
        for (let i = 0; i <= 40; i++) prof.push([i / 40 * 0.6, -0.16]);
        prof.push([0.618, -0.155], [0.628, -0.13], [0.632, -0.07], [0.633, 0], [0.632, 0.07], [0.628, 0.13], [0.618, 0.155], [0.6, 0.16], [0.4, 0.16], [0.2, 0.16], [0, 0.16]);
        const boss = zlathe(prof, 48, 40);
        tint(boss, (x, y, z) => {
          const r = Math.hypot(x, y);
          const coil = Math.sin(r * 105) > 0.55 ? 0.62 : 0.95 + 0.05 * noise3(x * 40, y * 40, z * 40, 2);
          const rim = r > 0.6 ? 0.78 - Math.abs(z) * 0.8 : 1;
          return coil * rim;
        });
        fb.add(boss, c.m("boss"));
        fb.add(bandOf([[0.633, 0], [0.633, 1]], -0.06, 0.06, 1.012, 2, 48).rotateX(PI / 2), c.m("band"));
        targetFace(fb.at({ p: [0, 0, 0.1615] }), 0.61);
        fb.mark("face", [0, 0, 0.165]);
        const up = v3([0, Math.cos(tilt), -Math.sin(tilt)]);
        const nrm = v3([0, Math.sin(tilt), Math.cos(tilt)]);
        const C = v3([0, cy, 0.02]);
        const back = C.clone().addScaledVector(nrm, -0.195);
        const s0 = -back.y / up.y;
        const s1 = (1.95 - back.y) / up.y;
        for (const s of [-1, 1]) {
          const mid = back.clone().addScaledVector(up, (s0 + s1) / 2);
          b.add(rbox(0.07, s1 - s0, 0.07, 0.012), frame, { p: [s * 0.5, mid.y, mid.z], r: [-tilt, 0, 0] });
        }
        fb.add(rbox(1.14, 0.05, 0.44, 0.012), frame, { p: [0, -0.658, 0.01] });
        fb.add(rbox(1.14, 0.075, 0.035, 0.01), frame, { p: [0, -0.645, 0.214] });
        const topC = back.clone().addScaledVector(up, s1 - 0.04);
        b.add(rbox(1.1, 0.07, 0.07, 0.012), frame, { p: [0, topC.y, topC.z], r: [-tilt, 0, 0] });
        const hinge = topC.clone().addScaledVector(nrm, -0.07);
        b.add(rbox(0.14, 0.1, 0.08, 0.012), frame, { p: [hinge.x, hinge.y, hinge.z], r: [-tilt, 0, 0] });
        const foot = [0, 0.03, hinge.z - 0.78];
        const hv = [0, hinge.y - 0.02, hinge.z - 0.02];
        const dl = v3(foot).sub(v3(hv));
        const lm = v3(hv).addScaledVector(dl, 0.5);
        b.add(rbox(0.07, dl.length() + 0.03, 0.07, 0.012), frame, { p: [lm.x, lm.y, lm.z], r: frameY([dl.x, dl.y, dl.z]) });
        const ledgeBack = fb.point([0, -0.66, -0.2]);
        const tSp = (ledgeBack[1] - hv[1]) / (foot[1] - hv[1]);
        const onLeg = [0, ledgeBack[1], hv[2] + (foot[2] - hv[2]) * tSp];
        b.add(rod(ledgeBack, onLeg, 0.012, 0.012, 8), "metal.dark");
        b.mark("top", [0, 1.9, 0]);
      } else if (v === "board") {
        const frame = c.m("frame", "metal.dark");
        const foamG = () => rboxN(1, 1, 0.28, 0.02, 8, 8, 14);
        const foam = paint(
          foamG(),
          (x, y, z) => {
            const edge = Math.abs(z) < 0.135 && (Math.abs(x) > 0.49 || Math.abs(y) > 0.49);
            return mix(3499693, 2906006, edge && Math.floor((z + 0.14) / 0.02) % 2 ? 0.55 : 0.12 * noise3(x * 9, y * 9, z * 9, 4));
          },
          true
        );
        b.add(c.overridden("boss") ? foamG() : foam, c.overridden("boss") ? c.m("boss") : "vc.matte", { p: [0, 1, 0] });
        targetFace(b.at({ p: [0, 1, 0.1415] }), 0.4);
        b.mark("face", [0, 1, 0.145]);
        const pz = -0.165;
        for (const s of [-1, 1]) {
          b.add(rbox(0.05, 1.56, 0.05, 0.01), frame, { p: [s * 0.4, 0.78, pz] });
          b.add(rbox(0.06, 0.05, 0.8, 0.01), frame, { p: [s * 0.4, 0.025, -0.1] });
          b.add(rod([s * 0.4, 0.05, -0.46], [s * 0.4, 0.86, pz - 0.022], 0.015, 0.015, 8), frame);
          b.add(rbox(0.06, 0.02, 0.36, 6e-3), frame, { p: [s * 0.4, 1.51, -0.01] });
          b.add(rbox(0.06, 0.07, 0.02, 6e-3), frame, { p: [s * 0.4, 1.485, 0.16] });
          b.add(rbox(0.04, 0.04, 0.03, 8e-3), c.m("band"), { p: [s * 0.4, 1.47, pz - 0.035] });
        }
        b.add(rbox(0.85, 0.05, 0.05, 0.01), frame, { p: [0, 0.4, pz] });
        b.add(rbox(0.95, 0.025, 0.34, 6e-3), frame, { p: [0, 0.4875, -0.02] });
        b.add(rbox(0.95, 0.05, 0.02, 6e-3), frame, { p: [0, 0.505, 0.15] });
        b.mark("top", [0, 1.5, 0]);
      } else {
        const bale = (y) => {
          const g = rboxN(1, 0.42, 0.5, 0.045, 20, 6, 8);
          tint(g, (x, yy, z) => {
            const flake = Math.round((x + 0.5) / 0.05) % 2 ? 0.8 : 1;
            const fib = 0.8 + 0.2 * noise3(x * 6, yy * 55, z * 55, 3) + 0.08 * noise3(x * 40, yy * 9, z * 9, 8);
            return Math.min(1.05, flake * fib);
          });
          b.add(g, c.m("boss"), { p: [0, y + 0.21, 0] });
          for (const sx of [-0.36, 0.36]) b.add(rbox(0.014, 0.434, 0.514, 0.052), c.m("twine"), { p: [sx, y + 0.21, 0] });
          const tb = b.at({ p: [0, y, 0] });
          for (let i = 0; i < 18; i++) {
            const edge = i % 4;
            const u = c.rnd() - 0.5;
            const base = edge === 0 ? [u * 0.9, 0.405, 0.235] : edge === 1 ? [u * 0.9, 0.405, -0.235] : edge === 2 ? [0.485, 0.03 + (u + 0.5) * 0.36, 0.235] : [-0.485, 0.03 + (u + 0.5) * 0.36, 0.235];
            const dir = edge === 0 ? [0, 0.7, 0.7] : edge === 1 ? [0, 0.7, -0.7] : edge === 2 ? [0.7, 0.1, 0.7] : [-0.7, 0.1, 0.7];
            const l = 0.045 + c.rnd() * 0.04;
            const j = [(c.rnd() - 0.5) * 0.6, (c.rnd() - 0.5) * 0.6, (c.rnd() - 0.5) * 0.6];
            const tip = [base[0] + (dir[0] + j[0]) * l, base[1] + (dir[1] + j[1]) * l, base[2] + (dir[2] + j[2]) * l];
            const d = v3(tip).sub(v3(base));
            const m = v3(base).addScaledVector(d, 0.5);
            for (const k of [-1, 0, 1]) tb.add(box(7e-3, d.length() * (1 - Math.abs(k) * 0.3), 35e-4), i % 3 ? c.m("boss") : M(13215050, "matte"), { p: [m.x + k * 8e-3, m.y, m.z], r: frameY([d.x + k * 0.25 * l, d.y, d.z]) });
          }
        };
        bale(0);
        bale(0.42);
        b.add(rbox(0.62, 0.62, 4e-3, 15e-4), "paper.kraft", { p: [0, 0.55, 0.252] });
        targetFace(b.at({ p: [0, 0.55, 0.2545] }), 0.27);
        for (const [px, py] of [[0, 0.81], [0, 0.29], [-0.29, 0.84], [0.29, 0.84], [-0.29, 0.26], [0.29, 0.26]]) b.add(sphere(8e-3, 6, 4).scale(1, 1, 0.5), "metal.chrome", { p: [px, py, 0.2565] });
        b.mark("face", [0, 0.55, 0.2575]);
        b.mark("top", [0, 0.84, 0]);
      }
    }
  },
  dartboard: {
    desc: 'Dartboard: regulation sisal board (45 cm) with wire spider and number ring in a trimmed wooden cabinet whose open doors carry chalk scoreboards (pub; origin at the cabinet bottom, hang the bull at 1.73 m, oche 2.37 m out on the floor), or a carnival balloon board on light cork with 20 knotted, tilted balloon parts; "face" = bull (+Z), mesh "boardFace".userData = segment map',
    category: "sports",
    tags: ["darts", "dartboard", "pub", "bullseye", "balloon", "carnival", "throw"],
    variants: ["pub", "balloon"],
    slots: { back: "wood.dark", ring: "rubber.black", wire: "metal.chrome", numbers: "paint.white", trim: "wood.light" },
    anchors: ["face", "top"],
    heroScale: 1.3,
    states: {
      balloons: {
        desc: "balloon board: how many balloons are still up (0..20)",
        default: 20,
        range: [0, 20],
        apply: (obj, v) => {
          for (let i = 0; i < 20; i++) show(obj, `balloon${i}`, i < Number(v));
        }
      },
      doors: {
        desc: "pub cabinet doors: 0 = closed, 1 = swung fully open showing the chalk scoreboards",
        default: 1,
        range: [0, 1],
        apply: (obj, v) => {
          const t = Number(v) * 0.95 * PI;
          const r = obj.getObjectByName("doorR");
          const l = obj.getObjectByName("doorL");
          if (r) r.rotation.y = t;
          if (l) l.rotation.y = -t;
        }
      }
    },
    gallery: { balloon: { variant: "balloon" }, closed: { state: { doors: 0 } } },
    build(c) {
      const b = c.b;
      if (c.variant === "balloon") {
        b.add(rbox(1.2, 0.9, 0.03, 0.01), "wood.light", { p: [0, 1.05, 0] });
        const cork = tint(rboxN(1.14, 0.84, 0.01, 4e-3, 12, 9, 1), (x, y) => 0.9 + 0.1 * noise3(x * 60, y * 60, 1, 3));
        b.add(cork, M(14466188, "matte"), { p: [0, 1.05, 0.019] });
        const trim2 = c.m("trim");
        b.add(rbox(1.24, 0.04, 0.05, 0.012), trim2, { p: [0, 1.5, 0.01] });
        b.add(rbox(1.24, 0.04, 0.05, 0.012), trim2, { p: [0, 0.6, 0.01] });
        for (const s of [-1, 1]) b.add(rbox(0.04, 0.9, 0.05, 0.012), trim2, { p: [s * 0.62, 1.05, 0.01] });
        for (const s of [-1, 1]) {
          b.add(rbox(0.06, 1, 0.06, 0.01), "wood.mid", { p: [s * 0.5, 0.5, -0.04] });
          b.add(rbox(0.06, 0.04, 0.6, 0.01), "wood.mid", { p: [s * 0.5, 0.02, -0.15] });
          const d = v3([0, 0.05 - 0.95, -0.4 + 0.07]);
          b.add(rbox(0.045, d.length(), 0.045, 8e-3), "wood.mid", { p: [s * 0.5, 0.5, -0.235], r: frameY([d.x, d.y, d.z]) });
        }
        const cols = [15022139, 15975971, 3043288, 3122778, 9060290, 15759898];
        let n = 0;
        for (let j = 0; j < 4; j++)
          for (let i = 0; i < 5; i++) {
            const sc = 0.85 + c.rnd() * 0.3;
            const p = [-0.44 + i * 0.22 + (c.rnd() - 0.5) * 0.04, 0.76 + j * 0.2 + (c.rnd() - 0.5) * 0.03, 0.024 + 0.054 * sc];
            const bl = b.part(`balloon${n}`, { p, r: [(c.rnd() - 0.5) * 0.3, 0, (c.rnd() - 0.5) * 0.6] });
            const col = M(cols[(i + j * 2) % cols.length], "gloss");
            const rx = 0.07 * sc;
            const ry = 0.082 * sc;
            bl.add(deform(ellipsoid(rx, ry, 0.062 * sc, 16, 12), (q) => {
              if (q.z < -0.03 * sc) q.z = -0.03 * sc + (q.z + 0.03 * sc) * 0.25;
            }), col);
            bl.add(lathe([[0, -ry - 0.026], [0.012, -ry - 0.022], [9e-3, -ry - 0.015], [0.016, -ry - 5e-3], [0, -ry + 6e-3]], 12, 40), col);
            bl.add(torus(8e-3, 4e-3, 6, 12).rotateX(PI / 2), col, { p: [0, -ry - 0.016, 0] });
            const pinZ = 0.026 - p[2];
            bl.add(rod([0, -ry - 0.024, 0], [0, -ry - 0.045, pinZ + 4e-3], 15e-4, 15e-4, 5), "paint.white");
            bl.add(sphere(55e-4, 8, 6), "metal.chrome", { p: [0, -ry - 0.046, pinZ + 4e-3] });
            bl.add(sphere(0.012 * sc, 8, 6).scale(1, 1.4, 0.4), "paint.white", { p: [-rx * 0.4, ry * 0.4, 0.05 * sc] });
            b.mark(`slot${n}`, p);
            n++;
          }
        b.mark("face", [0, 1.05, 0.024]);
        b.mark("top", [0, 1.52, 0]);
        return;
      }
      const cy = 0.36;
      const back = c.m("back");
      const trim = c.m("trim");
      const CW = 0.62;
      const CH = 0.72;
      const CD = 0.11;
      b.add(rbox(CW, CH, 0.025, 8e-3), back, { p: [0, CH / 2, 0.0125] });
      for (const sx of [-1, 1]) {
        b.add(rbox(0.03, CH, CD, 8e-3), back, { p: [sx * (CW / 2 - 0.015), CH / 2, CD / 2] });
        b.add(cbox(0.012, CH - 0.02, 0.012), trim, { p: [sx * (CW / 2 - 0.015), CH / 2, CD + 4e-3] });
      }
      for (const sy of [0, 1]) {
        b.add(rbox(CW, 0.03, CD, 8e-3), back, { p: [0, 0.015 + sy * (CH - 0.03), CD / 2] });
        b.add(cbox(CW - 0.02, 0.012, 0.012), trim, { p: [0, 0.015 + sy * (CH - 0.03), CD + 4e-3] });
      }
      b.add(rbox(0.3, 0.02, 0.03, 8e-3), "metal.brass", { p: [0, CH - 0.045, CD - 0.02] });
      b.add(box(0.28, 6e-3, 0.02), "glow.warm", { p: [0, CH - 0.056, CD - 0.02] });
      const chalk = "paint.white";
      for (const sx of [-1, 1]) {
        const door = b.part(sx < 0 ? "doorL" : "doorR", { p: [sx * CW / 2, CH / 2, CD] });
        const dw = CW / 2;
        door.add(rbox(dw, CH, 0.02, 8e-3), back, { p: [-sx * dw / 2, 0, -0.01] });
        const inner = door.at({ p: [-sx * dw / 2, 0, -0.021], r: [0, PI, 0] });
        inner.add(box(dw - 0.05, CH - 0.06, 4e-3), M(2830896, "matte"));
        inner.add(cbox(dw - 0.03, 0.012, 6e-3), trim, { p: [0, (CH - 0.04) / 2, -1e-3] });
        inner.add(cbox(dw - 0.03, 0.012, 6e-3), trim, { p: [0, -(CH - 0.04) / 2, -1e-3] });
        const line = (w, h) => {
          const q = new PlaneGeometry(w, h);
          q.deleteAttribute("uv");
          return q;
        };
        inner.add(line(4e-3, CH - 0.14), chalk, { p: [0, -0.02, 25e-4] });
        inner.add(line(dw - 0.08, 4e-3), chalk, { p: [0, CH / 2 - 0.1, 25e-4] });
        const scores = sx < 0 ? ["501", "441", "360", "281"] : ["501", "420", "345", "226"];
        scores.forEach((t, k) => {
          const at = (g2, x, y) => inner.add(g2, chalk, { p: [x, y, 25e-4] });
          for (const g2 of strokeText(t, 0.04, 5e-3, 5)) at(g2, -0.065, CH / 2 - 0.07 - k * 0.11 - (k ? 0.03 : 0));
          if (k) for (const g2 of strokeText(String(60 + k * 7), 0.03, 4e-3, 5)) at(g2, 0.065, CH / 2 - 0.1 - k * 0.11);
        });
      }
      const z0 = 0.025;
      b.add(zlathe([[0, 0], [0.222, 0], [0.2255, 4e-3], [0.2255, 0.034], [0.222, 0.0375], [0, 0.0375]], 40, 40), c.m("ring"), { p: [0, cy, z0] });
      const zf = z0 + 0.0384;
      const radii = [0, DART_R.bull, DART_R.outerBull, DART_R.tripleIn, DART_R.tripleOut, DART_R.doubleIn, DART_R.doubleOut];
      const subs = [1, 1, 5, 1, 4, 1];
      const vs = [0];
      for (let i = 0; i < subs.length; i++) for (let k = 1; k <= subs[i]; k++) vs.push(radii[i] + (radii[i + 1] - radii[i]) * k / subs[i]);
      const nv = vs.length - 1;
      const face = surface(40, nv, (u, w) => {
        const th = 9 * PI / 180 + u * TAU;
        const r = vs[Math.round(w * nv)];
        return [Math.sin(th) * r, Math.cos(th) * r, 0];
      });
      const g = paint(
        face,
        (x, y) => {
          const r = Math.hypot(x, y);
          if (r < DART_R.bull) return 13116972;
          if (r < DART_R.outerBull) return 2001482;
          const k = (Math.round(Math.atan2(x, y) / (18 * PI / 180)) % 20 + 20) % 20;
          const ring = r > DART_R.tripleIn && r < DART_R.tripleOut || r > DART_R.doubleIn;
          if (ring) return k % 2 ? 2001482 : 13116972;
          return k % 2 ? 15655876 : 1513242;
        },
        true
      );
      const m = b.mesh("boardFace", g, "vc.matte", { p: [0, cy, zf] });
      m.userData.order = DART_ORDER;
      m.userData.radii = { ...DART_R };
      const wire = c.m("wire");
      const wz = zf + 8e-4;
      const wr = 7e-4;
      const wl = [];
      for (let k = 0; k < 20; k++) {
        const th = (9 + k * 18) * PI / 180;
        wl.push([[Math.sin(th) * DART_R.outerBull, cy + Math.cos(th) * DART_R.outerBull, wz], [Math.sin(th) * DART_R.doubleOut, cy + Math.cos(th) * DART_R.doubleOut, wz]]);
      }
      for (const r of [DART_R.bull, DART_R.outerBull, DART_R.tripleIn, DART_R.tripleOut, DART_R.doubleIn, DART_R.doubleOut]) {
        const ring = [];
        for (let i = 0; i <= 30; i++) ring.push([Math.sin(i / 30 * TAU) * r, cy + Math.cos(i / 30 * TAU) * r, wz]);
        wl.push(ring);
      }
      b.add(strands(wl, wr), wire);
      const nums = c.m("numbers");
      DART_ORDER.forEach((n, k) => {
        const th = k * 18 * PI / 180;
        for (const g2 of strokeText(String(n), 0.022, 34e-4, 5)) b.add(g2, nums, { p: [Math.sin(th) * 0.197, cy + Math.cos(th) * 0.197, z0 + 0.0382] });
      });
      b.mark("face", [0, cy, zf + 1e-3]);
      b.mark("top", [0, CH, 0.0125]);
    }
  }
};
const lib34a = { ...gear, ...fixtures, ...archery };
export {
  lib34a
};
