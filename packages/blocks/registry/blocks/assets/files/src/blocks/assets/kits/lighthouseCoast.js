/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Path,
  ShapeGeometry,
  SphereGeometry
} from "@iwsdk/core";
import { B } from "../builder.js";
import { box, lathe, noise3, paint, polyShape, rbox, rod, tube } from "../core.js";
import { blob, surface, torus } from "../geo.js";
import { colorMat, doubleSided } from "../look.js";
import { gear } from "../parts/mech.js";
import { chain } from "../parts/rope.js";
import { hull } from "../parts/hull.js";
const TOP = -12;
const SEA = -15;
const AP = 2.45;
const PARAPET = 0.3;
const GLAZE = 2.85;
const GAL = 3.3;
const LENS_Y = 1.05;
const C8 = Math.cos(Math.PI / 8);
const rc = (ap) => ap / C8;
const polar = (r, a, y = 0) => [r * Math.sin(a), y, r * Math.cos(a)];
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const towerR = (y) => 2.62 + (3.35 - 2.62) * Math.min(1, Math.max(0, (-1.2 - y) / (-1.2 - TOP)));
const STAIR_END = 1.25;
const STAIR_IN = 0.5;
const RISE = 0.2;
const shoreZ = (x) => 40 + 7 * Math.sin(x / 19 + 0.6) + 4 * Math.sin(x / 7.5) + Math.max(0, -x - 55) * 0.9 - 108 * smooth(28, 74, x);
function landHeight(x, z, seed) {
  const ang = Math.atan2(x, z);
  const dI = Math.hypot(x, z) * (1 + 0.16 * Math.sin(ang * 3 + 1.1) + 0.08 * Math.sin(ang * 7 + 0.4));
  const island = 1 - dI / 12;
  const xc = 3 * Math.sin(z / 13);
  const neck = z > 4 ? (1 - Math.abs(x - xc) / (6 + z * 0.06)) * 0.75 : -1;
  const sz = shoreZ(x);
  const sl = (shoreZ(x + 1) - shoreZ(x - 1)) / 2;
  const perp = (z - sz) / Math.sqrt(1 + sl * sl);
  const main = perp / 9;
  const n = noise3(x * 0.09, 0.3, z * 0.09, seed) - 0.5;
  const f0 = Math.max(island, neck);
  const f = Math.max(f0, main) + n * 0.32;
  if (f <= 0) return SEA - 1.2 + Math.max(-7, f * 14);
  const top = TOP + 0.4 + (main > f0 ? 9 * smooth(26, 50, x) : 0);
  const cliff = SEA - 1.2 + (top - SEA + 1.2) * smooth(0, 0.22, f);
  const bumps = (noise3(x * 0.22, 1.7, z * 0.22, seed + 5) - 0.5) * 1.1 * smooth(0.15, 0.5, f);
  const rise = smooth(0.1, 0.8, main) * (Math.max(0, perp) * 0.11 + 2.5 * noise3(x * 0.03, 4, z * 0.03, seed + 9));
  const h = cliff + bumps + rise;
  return h + (TOP - h) * (1 - smooth(5.5, 8, Math.hypot(x, z)));
}
function coastGround(k) {
  const x0 = -120;
  const x1 = 120;
  const z0 = -80;
  const z1 = 160;
  const nx = 120;
  const nz = 104;
  const H = [];
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) {
      const x = x0 + (x1 - x0) * i / nx;
      const z = z0 + (z1 - z0) * j / nz;
      H.push(landHeight(x, z, k.seed));
    }
  const pos = [];
  const at = (i, j) => [x0 + (x1 - x0) * i / nx, H[j * (nx + 1) + i], z0 + (z1 - z0) * j / nz];
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const a = at(i, j);
      const b = at(i + 1, j);
      const c2 = at(i, j + 1);
      const d = at(i + 1, j + 1);
      if (Math.max(a[1], b[1], c2[1], d[1]) < SEA - 3) continue;
      pos.push(...a, ...c2, ...b, ...b, ...c2, ...d);
    }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.computeVertexNormals();
  const nor = g.getAttribute("normal");
  const grass = [new Color(5071158), new Color(5991740), new Color(6713418), new Color(6970709)];
  const rock = [new Color(6119007), new Color(7236195), new Color(5527386), new Color(8025709)];
  const wet = new Color(3093302);
  const col = new Float32Array(pos.length);
  const c = new Color();
  for (let t = 0; t < pos.length / 9; t++) {
    const y = (pos[t * 9 + 1] + pos[t * 9 + 4] + pos[t * 9 + 7]) / 3;
    const x = (pos[t * 9] + pos[t * 9 + 3] + pos[t * 9 + 6]) / 3;
    const z = (pos[t * 9 + 2] + pos[t * 9 + 5] + pos[t * 9 + 8]) / 3;
    const ny = nor.getY(t * 3);
    const v = noise3(x * 0.4, y * 0.4, z * 0.4, 13);
    if (y < SEA + 0.9) c.copy(wet).lerp(rock[2], smooth(SEA - 0.5, SEA + 0.9, y) * 0.6);
    else if (ny > 0.8 && y > TOP - 1.2) c.copy(grass[Math.floor(v * 3.99)]).multiplyScalar(0.9 + 0.2 * noise3(x * 1.3, 0, z * 1.3, 3));
    else c.copy(rock[Math.floor(v * 3.99)]).multiplyScalar(0.85 + 0.25 * smooth(0.3, 0.9, ny));
    for (let q = 0; q < 3; q++) col.set([c.r, c.g, c.b], (t * 3 + q) * 3);
  }
  g.setAttribute("color", new BufferAttribute(col, 3));
  return g;
}
function stormSea(k, reefs) {
  const NR = 46;
  const NS = 96;
  const pos = [];
  const base = [];
  const shore = [];
  for (let i = 0; i <= NR; i++) {
    const r = 5 + 275 * Math.pow(i / NR, 1.85);
    for (let s = 0; s < NS; s++) {
      const a = s / NS * Math.PI * 2 + i % 2 * (Math.PI / NS);
      const x = r * Math.sin(a);
      const z = r * Math.cos(a);
      pos.push(x, SEA, z);
      base.push(x, z, Math.min(1, r / 18));
      const h = landHeight(x, z, k.seed);
      let f = smooth(SEA - 2.6, SEA - 0.2, h);
      for (const rf of reefs) f = Math.max(f, 1 - smooth(rf[1] * 0.6, rf[1] * 1.9, Math.hypot(x - rf[0], z - rf[2])));
      shore.push(f);
    }
  }
  const idx = [];
  for (let i = 0; i < NR; i++)
    for (let s = 0; s < NS; s++) {
      const a = i * NS + s;
      const b = i * NS + (s + 1) % NS;
      const c2 = (i + 1) * NS + s;
      const d = (i + 1) * NS + (s + 1) % NS;
      idx.push(a, b, c2, b, d, c2);
    }
  const g = new BufferGeometry();
  const pa = new BufferAttribute(new Float32Array(pos), 3);
  const ca = new BufferAttribute(new Float32Array(pos.length), 3);
  g.setAttribute("position", pa);
  g.setAttribute("color", ca);
  g.setIndex(idx);
  g.computeVertexNormals();
  const mat = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.62, metalness: 0 });
  mat.name = "lighthouseCoast_sea";
  const mesh = k.mesh("lighthouseCoast-sea", g, mat);
  mesh.castShadow = false;
  mesh.frustumCulled = false;
  const deep = new Color(1253674);
  const mid = new Color(2902611);
  const foam = new Color(13226963);
  const c = new Color();
  const W = [
    // dir x, dir z, wave number, speed, amplitude
    [0.2, 0.98, 0.16, 1.1, 0.55],
    [-0.55, 0.83, 0.27, 1.5, 0.3],
    [0.8, 0.6, 0.45, 2, 0.16],
    [-0.1, -0.99, 0.7, 2.6, 0.08]
  ];
  const update = (t) => {
    const p = pa.array;
    const cc = ca.array;
    for (let v = 0; v < p.length / 3; v++) {
      const x = base[v * 3];
      const z = base[v * 3 + 1];
      const env = base[v * 3 + 2];
      let w = 0;
      for (const [dx, dz, kk, sp, am] of W) w += am * Math.sin((dx * x + dz * z) * kk - t * sp);
      w *= 0.35 + 0.65 * env;
      p[v * 3 + 1] = SEA + w;
      const crest = smooth(0.4, 0.85, w);
      const streak = noise3(x * 0.08 + t * 0.05, 0, z * 0.08, 21);
      const surf = shore[v] * (0.65 + 0.35 * Math.sin(t * 1.7 + x * 0.3 + z * 0.2));
      c.copy(deep).lerp(mid, 0.3 + 0.5 * streak + 0.3 * smooth(-0.3, 0.6, w)).lerp(foam, Math.min(1, crest * 0.95 + surf));
      cc[v * 3] = c.r;
      cc[v * 3 + 1] = c.g;
      cc[v * 3 + 2] = c.b;
    }
    pa.needsUpdate = true;
    ca.needsUpdate = true;
  };
  update(0);
  return { mesh, update };
}
function lens(beams) {
  const lb = new B();
  const brass = "metal.brass";
  lb.add(lathe([[0.62, 0], [0.62, 0.06], [0.56, 0.08], [0.56, 0.02]], 32), brass);
  lb.add(lathe([[0.36, 1.18], [0.42, 1.2], [0.4, 1.26], [0.18, 1.34], [0.06, 1.36], [0, 1.42]], 24), brass);
  const prof = [];
  for (let i = 0; i <= 12; i++) {
    const y = 0.08 + i * 0.092;
    const r = 0.55 - 0.16 * Math.pow((i - 5) / 7, 2) * (i > 5 ? 1.6 : 0.6);
    prof.push([r, y], [r + 0.035, y + 0.046]);
  }
  lb.add(lathe(prof, 24, 30), colorMat(12576996, "glass", true));
  lb.add(lathe(prof.map(([r, y]) => [r * 0.92, y]), 24, 30), colorMat(10474191, "glass", true));
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2 + Math.PI / 8;
    const pts = [];
    for (let j = 0; j <= 6; j++) {
      const y = 0.06 + j * 0.19;
      const r = 0.6 - 0.18 * Math.pow((y - 0.5) / 0.7, 2);
      pts.push(polar(r, a, y));
    }
    lb.add(tube(pts, 0.012, 12, 5), brass);
  }
  for (const s of [1, -1]) {
    const pb = lb.at({ p: [0, 0.62, 0.54 * s], r: [0, s > 0 ? 0 : Math.PI, 0] });
    pb.add(rbox(0.5, 0.62, 0.03, 0.01), colorMat(13496042, "glass", true));
    pb.add(box(0.52, 0.025, 0.04), "metal.brass", { p: [0, 0.32, 0] });
    pb.add(box(0.52, 0.025, 0.04), "metal.brass", { p: [0, -0.32, 0] });
    for (let i = 1; i <= 4; i++) pb.add(torus(i * 0.055, 8e-3, 5, 28), colorMat(16055290, "glass", true), { p: [0, 0, 0.02] });
    pb.add(new SphereGeometry(0.05, 12, 8).scale(1, 1, 0.4), colorMat(16773576, "glow"), { p: [0, 0, 0.02] });
  }
  lb.add(new SphereGeometry(0.11, 14, 10), colorMat(16765562, "glow"), { p: [0, 0.62, 0] });
  lb.add(rod([0, 0.06, 0], [0, 0.52, 0], 0.03, 0.03, 8), brass);
  const g = lb.p.build({});
  g.name = "lighthouseCoast-lens";
  if (beams) {
    const L0 = 2.9;
    const L1 = 100;
    const beamCone = (r0, r1, peak) => {
      const cone = new CylinderGeometry(r0, r1, L1 - L0, 18, 10, true);
      cone.translate(0, -(L0 + L1) / 2, 0);
      cone.rotateX(-Math.PI / 2);
      cone.deleteAttribute("uv");
      const cp = cone.getAttribute("position");
      const cols = new Float32Array(cp.count * 3);
      for (let i = 0; i < cp.count; i++) {
        const d = Math.min(1, (Math.abs(cp.getZ(i)) - L0) / (L1 - L0));
        const v = Math.pow(1 - d, 1.2) * smooth(0, 0.08, d) * peak;
        cols.set([v, v * 0.93, v * 0.74], i * 3);
      }
      cone.setAttribute("color", new BufferAttribute(cols, 3));
      return cone;
    };
    const outer = beamCone(0.42, 4.2, 0.5);
    const core = beamCone(0.2, 1.4, 0.7);
    const bm = new MeshBasicMaterial({ vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false });
    bm.name = "lighthouseCoast_beam";
    for (const s of [1, -1])
      for (const cone of [outer, core]) {
        const m = new Mesh(cone, bm);
        m.name = "lighthouseCoast-beam";
        m.position.y = 0.62;
        m.rotation.y = s > 0 ? 0 : Math.PI;
        m.castShadow = false;
        m.receiveShadow = false;
        m.renderOrder = -2;
        m.frustumCulled = false;
        g.add(m);
      }
  }
  return g;
}
function lampMachinery(k) {
  const iron = colorMat(2502700, "satin");
  const green = colorMat(3099455, "satin");
  k.geo(lathe([[0.5, 0], [0.5, 0.08], [0.4, 0.14], [0.26, 0.22], [0.22, 0.5], [0.22, 0.85], [0.34, 0.92], [0.5, 0.98], [0.62, 1], [0.62, LENS_Y], [0, LENS_Y]], 24), iron);
  const cz = 0.42;
  k.geo(rbox(0.64, 0.5, 0.36, 0.025), green, { p: [0, 0.72, cz] });
  k.geo(rbox(0.68, 0.04, 0.4, 0.01), "metal.brass", { p: [0, 0.98, cz] });
  k.geo(rbox(0.68, 0.04, 0.4, 0.01), "metal.brass", { p: [0, 0.47, cz] });
  const gf = cz + 0.185;
  gear(k.b.at({ p: [-0.14, 0.76, gf] }), { teeth: 28, r: 0.13, thickness: 0.02, look: "metal.brass", hole: 0.02 });
  gear(k.b.at({ p: [0.1, 0.66, gf + 0.012] }), { teeth: 14, r: 0.07, thickness: 0.02, look: "metal.brass", hole: 0.012 });
  gear(k.b.at({ p: [0.16, 0.84, gf + 4e-3] }), { teeth: 18, r: 0.085, thickness: 0.02, look: "metal.copper", hole: 0.012 });
  for (const [x, y] of [[-0.14, 0.76], [0.1, 0.66], [0.16, 0.84]]) k.geo(rod([x, y, gf - 0.02], [x, y, gf + 0.045], 0.014, 0.014, 8), "metal.steel");
  k.geo(rod([0.18, 1, cz - 0.05], [0.18, 1.2, cz - 0.05], 0.012, 0.012, 6), "metal.steel");
  for (const s of [1, -1]) {
    k.geo(rod([0.18, 1.18, cz - 0.05], [0.18 + 0.09 * s, 1.08, cz - 0.05], 6e-3, 6e-3, 5), "metal.steel");
    k.geo(new SphereGeometry(0.03, 10, 8), "metal.brass", { p: [0.18 + 0.09 * s, 1.08, cz - 0.05] });
  }
  k.geo(rod([0.3, 0.72, cz], [0.38, 0.72, cz], 0.022, 0.022, 10), "metal.steel");
  k.geo(rbox(0.025, 0.2, 0.05, 0.01), "metal.iron", { p: [0.39, 0.64, cz] });
  k.geo(rod([0.4, 0.56, cz], [0.52, 0.56, cz], 0.022, 0.026, 10), "wood.dark");
  chain(k.b.at({}), { a: [0, 0.47, cz + 0.1], b: [0, 0, cz + 0.1], sag: 0, link: 0.035, look: "metal.iron", ends: false });
  k.geo(lathe([[0.05, -0.01], [0.07, 0], [0.07, 0.03], [0.05, 0.03]], 12), "metal.brass", { p: [0, 0, cz + 0.1] });
  const ox = -0.95;
  const oz = 0.2;
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * Math.PI * 2;
    k.geo(rod([ox + Math.sin(a) * 0.15, 0, oz + Math.cos(a) * 0.15], [ox + Math.sin(a) * 0.12, 0.34, oz + Math.cos(a) * 0.12], 0.018, 0.015, 6), iron);
  }
  k.geo(lathe([[0.2, 0.32], [0.22, 0.34], [0.22, 0.86], [0.2, 0.9], [0.12, 0.95], [0.05, 0.96], [0, 0.96]], 24), "metal.brass", { p: [ox, 0, oz] });
  k.geo(lathe([[0.045, 0.95], [0.045, 1], [0.06, 1], [0.06, 1.03], [0, 1.03]], 12), "metal.copper", { p: [ox, 0, oz] });
  k.geo(rod([ox + 0.16, 0.4, oz + 0.16], [ox + 0.16, 0.82, oz + 0.16], 0.016, 0.016, 8), colorMat(14132026, "tinted"));
  k.geo(tube([[ox + 0.12, 0.9, oz - 0.05], [ox + 0.35, 1, oz - 0.12], [-0.4, 1.02, 0.05], [-0.3, LENS_Y + 0.02, 0]], 0.014, 20, 6), "metal.copper");
  k.solid([1, 1.1, 1.1], [0, 0.55, 0.15]);
  return { crank: [0.52, 0.56, cz], oil: [ox, 1.03, oz] };
}
function lanternFloor(k) {
  const R = rc(AP + 0.05);
  const outer = [];
  for (let i = 0; i < 8; i++) {
    const a = Math.PI / 8 + i / 8 * Math.PI * 2;
    outer.push([R * Math.sin(a), -R * Math.cos(a)]);
  }
  const shape = polyShape(outer);
  const hole = new Path();
  const a0 = STAIR_END - 1.05;
  const a1 = a0 + 9 * (Math.PI * 2 / 48);
  const r0 = STAIR_IN + 0.08;
  const r1 = 2.15;
  const n = 10;
  for (let i = 0; i <= n; i++) {
    const a = a0 + (a1 - a0) * i / n;
    const p = [r1 * Math.sin(a), -r1 * Math.cos(a)];
    if (i === 0) hole.moveTo(p[0], p[1]);
    else hole.lineTo(p[0], p[1]);
  }
  for (let i = n; i >= 0; i--) {
    const a = a0 + (a1 - a0) * i / n;
    hole.lineTo(r0 * Math.sin(a), -r0 * Math.cos(a));
  }
  hole.closePath();
  shape.holes.push(hole);
  const g = new ShapeGeometry(shape, 6);
  g.deleteAttribute("uv");
  g.rotateX(-Math.PI / 2);
  k.geo(g, colorMat(2234127, "matte"));
  const tones = [8017209, 7031345, 8740927, 6177067, 7622970].map((c) => new Color(c));
  const pos = [];
  const col = [];
  const edgeR = (a) => {
    const f = Math.round(a / (Math.PI / 4)) * (Math.PI / 4);
    return (AP + 0.1) / Math.cos(a - f);
  };
  const board = (aS, aE, rA, rB, c) => {
    const pts = (a) => [polar(rA(a), a, 4e-3), polar(rB(a), a, 4e-3)];
    const am = (aS + aE) / 2;
    for (const [u, v] of [[aS, am], [am, aE]]) {
      const [p0, p1] = pts(u);
      const [q0, q1] = pts(v);
      pos.push(...p0, ...p1, ...q0, ...p1, ...q1, ...q0);
      for (let i = 0; i < 6; i++) col.push(c.r, c.g, c.b);
    }
  };
  const tone = (i) => tones[(i * 7 + (i >> 2)) % tones.length].clone().multiplyScalar(0.9 + 0.2 * noise3(i * 0.37, 1.3, 0.2, 7));
  const ring = (rIn, rOut, n2, skipHatch, off, id) => {
    for (let i = 0; i < n2; i++) {
      const aS = off + i / n2 * Math.PI * 2;
      const aE = off + (i + 1) / n2 * Math.PI * 2;
      const am = (aS + aE) / 2;
      const amN = (am % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
      if (skipHatch && amN > a0 && amN < a1) continue;
      const gap = 7e-3;
      const rMid = rOut === null ? rIn + 0.3 : (rIn + rOut) / 2;
      const ga = gap / rMid;
      board(aS + ga, aE - ga, () => rIn + 6e-3, rOut === null ? (a) => edgeR(a) : () => rOut - 6e-3, tone(id * 131 + i));
    }
  };
  const nMid = 48;
  const offMid = a0 - Math.floor(a0 / (Math.PI * 2 / nMid)) * (Math.PI * 2 / nMid);
  ring(0, r0, 14, false, 0, 1);
  ring(r0, 1.38, nMid, true, offMid, 2);
  ring(1.38, r1, nMid, true, offMid, 3);
  ring(r1, null, 88, false, 0, 4);
  const bg = new BufferGeometry();
  bg.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  bg.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  bg.computeVertexNormals();
  k.geo(bg, "vc.satin");
  const brassEdge = (pA, pB) => {
    const len = Math.hypot(pB[0] - pA[0], pB[2] - pA[2]) + 0.02;
    const yaw = Math.atan2(pB[0] - pA[0], pB[2] - pA[2]);
    const c = [(pA[0] + pB[0]) / 2, 0.012, (pA[2] + pB[2]) / 2];
    k.geo(box(0.06, 0.024, len), "metal.brass", { p: c, r: [0, yaw, 0] });
    k.geo(box(0.03, 0.4, len), colorMat(2826264, "matte"), { p: [c[0], -0.2, c[2]], r: [0, yaw, 0] });
  };
  for (let i = 0; i < n; i++) {
    const u = a0 + (a1 - a0) * i / n;
    const v = a0 + (a1 - a0) * (i + 1) / n;
    brassEdge(polar(r1, u), polar(r1, v));
    brassEdge(polar(r0, u), polar(r0, v));
  }
  brassEdge(polar(r0, a0), polar(r1, a0));
  brassEdge(polar(r0, a1), polar(r1, a1));
  const rail = colorMat(2041122, "satin");
  const railPts = [];
  for (let i = 0; i <= 5; i++) railPts.push(polar(r1 + 0.05, a0 + 0.12 + (a1 - 0.3 - a0 - 0.12) * i / 5, 0));
  for (const p of railPts) k.geo(rod(p, [p[0], 0.9, p[2]], 0.018, 0.018, 6), rail);
  k.geo(tube(railPts.map((p) => [p[0], 0.9, p[2]]), 0.022, 20, 6), "metal.brass");
  k.geo(tube(railPts.map((p) => [p[0], 0.45, p[2]]), 0.014, 20, 5), rail);
  const mid = (a0 + a1) / 2;
  return polar((r0 + r1) / 2, mid, 0);
}
function spiralStair(k) {
  const y0 = TOP + 0.9;
  const steps = Math.round((0 - y0) / RISE);
  const dA = 0.22;
  const pts = [];
  const iron = colorMat(2830382, "satin");
  const tread = colorMat(4869968, "metal");
  const inner = [];
  for (let i = 1; i <= steps; i++) {
    const y = y0 + i * RISE;
    const a = STAIR_END - (steps - i) * dA;
    const ro = towerR(y) - 0.5;
    const len = ro - STAIR_IN;
    const mid = STAIR_IN + len / 2;
    k.geo(box(len, 0.05, 0.36), tread, { p: polar(mid, a, y - 0.025), r: [0, a + Math.PI / 2, 0] });
    k.geo(box(len, 0.12, 0.04), iron, { p: polar(mid, a + 0.12, y - 0.1), r: [0, a + Math.PI / 2, 0] });
    if (i % 2 === 0) k.geo(rod(polar(STAIR_IN + 0.04, a, y), polar(STAIR_IN + 0.04, a, y + 0.9), 0.01, 0.01, 4), iron);
    inner.push(polar(STAIR_IN + 0.04, a, y + 0.9));
    pts.push(polar(mid, a, y));
  }
  k.geo(rod([0, y0 - 0.2, 0], [0, -0.05, 0], 0.32, 0.32, 16), colorMat(14209734, "matte"));
  for (let i = 0; i + 1 < inner.length; i += 8) k.geo(tube(inner.slice(i, Math.min(inner.length, i + 9)), 0.02, 16, 5), "metal.brass");
  return pts;
}
function tower(k) {
  const prof = [];
  const edges = [TOP, -10.4, -8.2, -5.6, -3.4, -1.2];
  for (const y of edges) prof.push([towerR(y), y]);
  const red = new Color(11023403);
  const white = new Color(15328472);
  const shell = paint(lathe(prof, 36, 30), (_x, y) => y > -5.6 && y < -3.4 || y > -10.4 && y < -8.2 ? red : white, true);
  k.geo(shell, "vc.matte");
  const iprof = edges.map((y) => [towerR(y) - 0.42, y]).reverse();
  iprof.push([towerR(-1.2) - 0.42, -0.05]);
  k.bgGeo(lathe(iprof.reverse(), 28, 30), doubleSided(7301213));
  k.geo(lathe([[towerR(-1.2), -1.25], [towerR(-1.2) + 0.12, -0.95], [3.2, -0.55], [rc(GAL) * 0.98, -0.25], [rc(GAL) * 0.98, -0.12], [towerR(-1.2) - 0.42, -0.12]], 36, 30), colorMat(14867921, "matte"));
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * Math.PI * 2;
    k.geo(rbox(0.18, 0.75, 0.5, 0.02), colorMat(13814975, "matte"), { p: polar(3, a, -0.62), r: [0, a, 0] });
  }
  const winGlow = colorMat(16760682, "glow");
  const stone = colorMat(9407104, "matte");
  for (let i = 0; i < 4; i++) {
    const y = -2.6 - i * 2.4;
    const a = STAIR_END - 0.6 - i * 1.45;
    const r = towerR(y) + 0.01;
    const wb = k.b.at({ p: polar(r, a, y), r: [0, a, 0] });
    wb.add(box(0.62, 1, 0.12), stone);
    wb.add(box(0.42, 0.78, 0.04), winGlow, { p: [0, 0, 0.05] });
    wb.add(box(0.03, 0.78, 0.06), colorMat(2763306, "satin"), { p: [0, 0, 0.06] });
    wb.add(box(0.74, 0.07, 0.2), stone, { p: [0, -0.54, 0.05] });
  }
  k.geo(lathe([[4.3, TOP - 0.6], [4.3, TOP + 0.55], [4.1, TOP + 0.7], [0, TOP + 0.7]], 8, 30, Math.PI / 8), colorMat(9078139, "flat"));
  for (let i = 0; i < 3; i++) k.geo(box(1.8, 0.24, 0.4), colorMat(8222831, "flat"), { p: [0, TOP + 0.12 + i * 0.22, 4.3 + 0.9 - i * 0.35] });
  const db = k.b.at({ p: [0, TOP + 0.7, towerR(TOP + 1.5) - 0.02] });
  db.add(box(1.3, 2.35, 0.2), stone, { p: [0, 1.15, 0] });
  db.add(box(1, 2.05, 0.08), colorMat(3099455, "satin"), { p: [0, 1.02, 0.08] });
  db.add(new SphereGeometry(0.035, 8, 6), "metal.brass", { p: [0.38, 1, 0.14] });
  db.add(box(0.36, 0.25, 0.03), colorMat(16765066, "glow"), { p: [0, 2.45, 0.08] });
}
function lantern(k) {
  const iron = colorMat(2041380, "satin");
  const R = rc(AP);
  k.geo(lathe([[R, 0], [R, PARAPET], [rc(AP + 0.14), PARAPET], [rc(AP + 0.14), 0]], 8, 30, Math.PI / 8), colorMat(2765615, "satin"));
  k.geo(lathe([[rc(AP - 0.16), PARAPET], [rc(AP - 0.16), PARAPET + 0.04], [rc(AP + 0.16), PARAPET + 0.04], [rc(AP + 0.16), PARAPET]], 8, 30, Math.PI / 8), "wood.dark");
  const glass = new MeshStandardMaterial({ color: 13098467, transparent: true, opacity: 0.08, roughness: 0.05, metalness: 0, depthWrite: false });
  glass.name = "lighthouseCoast_glazing";
  const gm = k.mesh("lighthouseCoast-glazing", lathe([[R + 0.04, PARAPET + 0.04], [R + 0.04, GLAZE]], 8, 30, Math.PI / 8), glass);
  gm.castShadow = false;
  const fw = 2 * (AP + 0.05) * Math.tan(Math.PI / 8);
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2;
    const va = a + Math.PI / 8;
    k.geo(box(0.08, GLAZE - PARAPET, 0.1), iron, { p: polar(rc(AP + 0.05), va, (GLAZE + PARAPET) / 2), r: [0, va, 0] });
    for (const y of [1.3, 2.1]) k.geo(box(fw, 0.04, 0.05), iron, { p: polar(AP + 0.05, a, y), r: [0, a, 0] });
  }
  const db = k.b.at({ p: polar(AP + 0.06, -Math.PI / 2, 0), r: [0, -Math.PI / 2, 0] });
  db.add(box(0.85, 1.9, 0.06), colorMat(2502700, "satin"), { p: [0, 0.95, 0] });
  db.add(box(0.6, 0.7, 0.07), colorMat(13098467, "glass"), { p: [0, 1.4, 0] });
  db.add(new SphereGeometry(0.03, 8, 6), "metal.brass", { p: [0.32, 0.95, -0.05] });
  k.geo(lathe([[rc(AP - 0.05), GLAZE], [rc(AP + 0.25), GLAZE], [rc(AP + 0.3), GLAZE + 0.12], [rc(AP - 0.05), GLAZE + 0.12]], 8, 30, Math.PI / 8), iron);
  const dome = lathe([[rc(AP + 0.28), GLAZE + 0.12], [rc(AP + 0.05), GLAZE + 0.32], [rc(AP * 0.78), GLAZE + 0.68], [rc(AP * 0.5), GLAZE + 1], [rc(AP * 0.2), GLAZE + 1.2], [0.2, GLAZE + 1.24]], 8, 30, Math.PI / 8);
  k.geo(dome, doubleSided(10631726));
  for (let i = 0; i < 8; i++) {
    const va = i / 8 * Math.PI * 2 + Math.PI / 8;
    k.geo(tube([polar(rc(AP + 0.3), va, GLAZE + 0.14), polar(rc(AP + 0.06), va, GLAZE + 0.34), polar(rc(AP * 0.78), va, GLAZE + 0.7), polar(rc(AP * 0.5), va, GLAZE + 1.02), polar(rc(AP * 0.2), va, GLAZE + 1.22)], 0.03, 12, 5), iron);
  }
  k.geo(new SphereGeometry(0.32, 16, 12), iron, { p: [0, GLAZE + 1.5, 0] });
  k.geo(rod([0, GLAZE + 1.8, 0], [0, GLAZE + 2.6, 0], 0.025, 0.012, 6), iron);
  k.geo(box(0.7, 0.18, 0.02), iron, { p: [0.2, GLAZE + 2.35, 0] });
  k.geo(box(0.5, 0.02, 0.02), iron, { p: [0, GLAZE + 2.15, 0] });
  k.geo(box(0.02, 0.02, 0.5), iron, { p: [0, GLAZE + 2.15, 0] });
  k.geo(lathe([[rc(AP + 0.14), -0.12], [rc(GAL), -0.12], [rc(GAL), 0], [rc(AP + 0.14), 0]], 8, 30, Math.PI / 8), colorMat(3949120, "metal"));
  const gw = 2 * (GAL - 0.1) * Math.tan(Math.PI / 8);
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2;
    const va = a + Math.PI / 8;
    k.geo(rod(polar(rc(GAL - 0.1), va, 0), polar(rc(GAL - 0.1), va, 1.08), 0.03, 0.03, 6), iron);
    for (const t of [-0.25, 0.25]) {
      const p = polar(GAL - 0.1, a, 0);
      const off = polar(gw * t, a + Math.PI / 2, 0);
      k.geo(rod([p[0] + off[0], 0, p[2] + off[2]], [p[0] + off[0], 1.05, p[2] + off[2]], 0.014, 0.014, 5), iron);
    }
    k.geo(box(gw + 0.05, 0.05, 0.06), iron, { p: polar(GAL - 0.1, a, 1.07), r: [0, a, 0] });
    k.geo(box(gw, 0.03, 0.03), iron, { p: polar(GAL - 0.1, a, 0.55), r: [0, a, 0] });
  }
}
function brig(seed, hullCol) {
  const sb = new B();
  const W = 1.1;
  const sail = doubleSided(14077366);
  const spar = colorMat(3811870, "satin");
  const hb = sb.at({ p: [0, -W, 0] });
  hull(hb, { len: 17, beam: 4.6, depth: 2.9, sheerBow: 1.1, sheerStern: 1.3, fullness: 0.75, flat: 0.35, look: colorMat(hullCol, "satin"), inside: colorMat(7032888, "matte"), rim: colorMat(13214554, "satin"), res: [22, 8], anchors: false });
  sb.add(box(3.6, 0.12, 12.5), colorMat(9071176, "matte"), { p: [0, 2.9 - W - 0.5, 0.2] });
  sb.add(rbox(3.8, 1.3, 3.2, 0.06), colorMat(hullCol, "satin"), { p: [0, 2.9 - W + 0.3, -6.3] });
  for (const x of [-1.1, 0, 1.1]) sb.add(box(0.45, 0.35, 0.05), colorMat(16761962, "glow"), { p: [x, 2.9 - W + 0.25, -7.92] });
  sb.add(rod([0, 2.7 - W + 0.3, 8], [0, 3.6 - W + 0.3, 12.5], 0.14, 0.08, 6), spar);
  const masts = [[2.6, 15], [-3.4, 13]];
  for (const [z, h] of masts) {
    sb.add(rod([0, 1.2, z], [0, h, z], 0.22, 0.12, 8), spar);
    for (const [y0, w0, sh] of [[0.36, 9, 0.24], [0.66, 7, 0.2]]) {
      const yy = h * y0 + 1;
      const hgt = h * sh;
      sb.add(rod([-w0 / 2 - 0.3, yy + hgt, z], [w0 / 2 + 0.3, yy + hgt, z], 0.09, 0.09, 6), spar);
      const r = (seed * 7 + z) % 3;
      sb.add(surface(6, 4, (u, v) => [(u - 0.5) * w0 * (1 - 0.08 * (1 - v)), yy + v * hgt, z + 0.9 * Math.sin(Math.PI * u) * Math.sin(Math.PI * (0.25 + 0.6 * v)) + 0.1 * r]), sail);
    }
  }
  sb.add(surface(4, 4, (u, v) => [0.25 * Math.sin(Math.PI * u) * (1 - v), 3.2 + u * 9 * (1 - v * 0.15) + v * 0.5, 4.2 + 7.6 * v * (1 - u * 0.6)]), sail);
  sb.add(rod([0, 15, 2.6], [0, 3.6 - W + 0.3, 12.4], 0.03, 0.03, 4), spar);
  sb.add(rod([0, 13, -3.4], [0, 15, 2.6], 0.03, 0.03, 4), spar);
  sb.add(rod([0, 13, -3.4], [0, 3, -7.8], 0.03, 0.03, 4), spar);
  const lamps = [
    [0, 2.9 - W + 1.6, -7.9],
    [0, 15.3, 2.6]
  ];
  for (const p of lamps) sb.add(new SphereGeometry(0.42, 10, 8), colorMat(16765562, "glow"), { p });
  sb.add(new SphereGeometry(0.3, 8, 6), colorMat(10354570, "glow"), { p: [-2.3, 2.9 - W + 0.6, 1.5] });
  sb.add(new SphereGeometry(0.3, 8, 6), colorMat(16734794, "glow"), { p: [2.3, 2.9 - W + 0.6, 1.5] });
  for (const x of [-1, 1]) for (let i = 0; i < 4; i++) sb.add(box(0.12, 0.34, 0.5), colorMat(16761962, "glow"), { p: [x * 2.12, 2.9 - W - 0.85, -4.6 + i * 1.6] });
  const g = sb.p.build({});
  const halo = new MeshBasicMaterial({ color: 5913620, transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false });
  for (const p of lamps) {
    const h = new Mesh(new SphereGeometry(1.5, 10, 8), halo);
    h.position.set(p[0], p[1], p[2]);
    h.name = "lighthouseCoast-shipHalo";
    h.castShadow = false;
    h.renderOrder = -2;
    g.add(h);
  }
  return g;
}
function cottage(k, p, ry) {
  const b = k.b.at({ p, r: [0, ry, 0] });
  const W = 7;
  const D = 4.6;
  const H = 3;
  const wall = colorMat(15130834, "matte");
  const slate = colorMat(3488836, "satin");
  const stone = colorMat(7301988, "flat");
  const glow = colorMat(16760422, "glow");
  b.add(box(W + 0.4, 0.8, D + 0.4), stone, { p: [0, 0.1, 0] });
  b.add(box(W, H, D), wall, { p: [0, 0.5 + H / 2, 0] });
  const pitch = 0.62;
  const rise = Math.tan(pitch) * (D / 2);
  const gable = new BufferGeometry();
  const gy = 0.5 + H;
  gable.setAttribute("position", new BufferAttribute(new Float32Array([0, gy, -D / 2, 0, gy, D / 2, 0, gy + rise, 0]), 3));
  gable.computeVertexNormals();
  for (const s of [1, -1]) {
    b.add(gable.clone(), doubleSided(15130834), { p: [s * W / 2, 0, 0] });
    const len = D / 2 / Math.cos(pitch) + 0.35;
    b.add(box(W + 0.5, 0.16, len), slate, { p: [0, gy + rise / 2 + 0.08, s * D / 4 + s * 0.08], r: [s * pitch, 0, 0] });
  }
  b.add(box(0.7, 1.6, 0.7), stone, { p: [W / 2 - 1.1, gy + rise + 0.2, -0.6] });
  const win = (x, z, yaw, y = 0.5 + 1.6) => {
    const wb = b.at({ p: [x, y, z], r: [0, yaw, 0] });
    wb.add(box(0.95, 1.15, 0.08), glow);
    wb.add(box(1.15, 0.1, 0.22), stone, { p: [0, -0.62, 0.04] });
    wb.add(box(0.05, 1.15, 0.1), colorMat(2763306, "satin"));
  };
  for (const x of [-2.3, 2.3]) {
    win(x, D / 2 + 0.01, 0);
    win(x, -D / 2 - 0.01, Math.PI);
  }
  win(W / 2 + 0.01, 0, Math.PI / 2);
  win(-W / 2 - 0.01, 0, -Math.PI / 2);
  b.add(box(1.05, 2.1, 0.1), colorMat(3099455, "satin"), { p: [0, 0.5 + 1.05, D / 2 + 0.02] });
  b.add(box(0.3, 0.3, 0.3), glow, { p: [0.85, 0.5 + 2.35, D / 2 + 0.2] });
  b.add(box(W + 3, 0.8, 0.5), stone, { p: [0, 0.4, D / 2 + 3.2] });
  b.add(box(0.5, 0.8, 3.2), stone, { p: [-(W + 3) / 2, 0.4, D / 2 + 1.6] });
}
function rockLump(k, p, s, seed) {
  const g = blob([s, s * (0.55 + 0.3 * (seed * 37 % 7) / 7), s * 0.85], { seed, amp: 0.38, freq: 1.3, detail: 1, squash: 0.5 });
  const looks = [colorMat(5921886, "flat"), colorMat(7104610, "flat"), colorMat(4869714, "flat")];
  k.geo(g, looks[seed % 3], { p, r: [0, seed * 1.7, 0] });
}
const lighthouseCoast = {
  lighthouseCoast: {
    desc: "Storm-night lighthouse on a rocky headland: you stand in the glazed lamp room beside a rotating first-order lens with sweeping beams, its clockwork case with winding crank and the brass oil reservoir (oil can beside it), a spiral stair winding down the red-and-white tower through a floor hatch, an iron gallery outside, a stormy whitecapped sea with surf on the cliffs and reef rocks, three sailing ships rolling in the swell, the keeper's cottage below, rain, lightning and a heavy storm sky",
    tags: ["lighthouse", "keeper", "coast", "sea", "ocean", "storm", "ships", "rocks", "cliff", "lamp", "beam", "stairs", "night", "rain", "nautical", "outdoor"],
    theme: "casual",
    size: [7.2, 7.2],
    spots: {
      player: "lamp room floor behind the clockwork, facing the lens and the sea (-Z)",
      work: "top of the clockwork case in front of the lens (1.0 m)",
      customer: "relief keeper standing by the stair hatch",
      queue: "the three ships out at sea, in guiding order (water level)",
      ui: "left of the lens inside the glazing, eye height",
      lamp: 'lens centre: beam origin and rotation axis (the lens group is "lighthouseCoast-lens")',
      crank: "winding-crank handle on the clockwork case",
      oil: "oil reservoir filler cap",
      oilCan: "brass oil can on the floor by the reservoir",
      hatch: "stair hatch in the lamp-room floor (top of the stairs)",
      stairs: "spiral stair step points from the tower door up to the hatch (list, feet)",
      gallery: "iron gallery walkway outside the glazing, facing the sea",
      door: "tower door at the foot of the lighthouse (ground, outside)",
      ships: "same as queue: ship positions at sea (list, water level)",
      rocks: "reef hazards the ships must avoid (list, water level)",
      route: "safe channel past the reefs, far to near (list, water level)",
      sea: "open water straight ahead (water level)",
      cottage: "keeper's cottage door"
    },
    params: {
      spin: 'lens rotation speed in rad/s (default 0.45; 0 = still, drive "lighthouseCoast-lens".rotation.y yourself)',
      ships: "place the three dressing ships (default true; false when the app spawns its own ships at spots.ships)",
      lightning: "occasional lightning flashes (default true)"
    },
    build(k) {
      const spin = Number(k.param("spin", 0.45));
      const shipsOn = k.param("ships", true) !== false;
      const { crank, oil } = lampMachinery(k);
      const lensG = k.add(lens(!k.mr), { p: [0, LENS_Y, 0] });
      lensG.rotation.y = -1.8;
      if (spin) k.animate((t) => lensG.rotation.y = t * spin - 1.8);
      k.asset("oilCan", { p: [-0.55, 0, 0.62], ry: 0.9 }, { variant: "lighthouse" });
      k.spot("work", [0, 1, 0.42]);
      k.spot("crank", crank);
      k.spot("oil", oil);
      k.spot("oilCan", [-0.55, 0, 0.62]);
      k.spot("lamp", [0, LENS_Y + 0.62, 0]);
      const playerP = [-0.5, 0, 1.55];
      k.spot("player", playerP, k.yawTo(playerP, [0, 0, 0.42]));
      if (k.mr) {
        k.geo(lathe([[1.25, -0.03], [1.25, 0], [0, 0]], 8, 30, Math.PI / 8), colorMat(3949120, "metal"));
        const hm = [0.62, 0, 0.68];
        k.geo(new CylinderGeometry(0.2, 0.2, 0.012, 24), colorMat(2826264, "matte"), { p: [hm[0], 6e-3, hm[2]] });
        k.geo(torus(0.2, 0.014, 6, 32), "metal.brass", { p: [hm[0], 0.012, hm[2]], r: [Math.PI / 2, 0, 0] });
        k.geo(rod([hm[0] - 0.08, 0.016, hm[2]], [hm[0] + 0.08, 0.016, hm[2]], 8e-3, 8e-3, 6), "metal.brass");
        k.spot("customer", [1.25, 0, 1], -2.2);
        k.spotList("queue", [[-1, 0, -1.6], [0, 0, -2], [1, 0, -1.6]]);
        k.spotList("ships", [[-1, 0, -1.6], [0, 0, -2], [1, 0, -1.6]]);
        k.spotList("rocks", [[-0.5, 0, -1.2], [0.6, 0, -1.3]]);
        k.spotList("route", [[0, 0, -2.2], [0.1, 0, -1.6], [0, 0, -1]]);
        k.spot("sea", [0, 0, -1.8]);
        k.spot("ui", [-1.1, 1.45, 0.4]);
        k.spot("hatch", hm);
        k.spotList("stairs", [[1.15, 0, 1.15], hm]);
        k.spot("gallery", [0, 0, -1.3], Math.PI);
        k.spot("door", [1.4, 0, 0]);
        k.spot("cottage", [1.6, 0, 1.4]);
        k.hemi(14673648, 6969928, 1);
        k.sun(16773856, 1.6, [0.4, 1, 0.6], { span: 2.5 });
        k.lamp([0, LENS_Y + 0.62, 0], 16764800, 2.5, 3, 1.6);
        return;
      }
      lantern(k);
      const hatch = lanternFloor(k);
      const stairs = spiralStair(k);
      tower(k);
      k.floor(2 * GAL, 2 * GAL, [0, 0], { y: 0 });
      k.spot("hatch", hatch);
      k.spotList("stairs", [[0, TOP + 0.7, towerR(TOP) - 0.9], ...stairs.filter((_, i) => i % 3 === 0 || i === stairs.length - 1)]);
      k.spot("customer", [hatch[0] + 0.05, 0, hatch[2] + 0.75], k.yawTo([hatch[0], 0, hatch[2] + 0.75], [0, 0, 0.3]));
      k.spot("ui", [-1.35, 1.55, -0.55]);
      k.spot("gallery", [0, 0, -(AP + 0.42)], Math.PI);
      k.spot("door", [0, TOP + 0.7, towerR(TOP + 1.5) + 0.5]);
      const sill = (a, y = PARAPET + 0.04) => polar(AP - 0.02, a, y);
      k.asset("flashlight", { p: sill(-2.5), ry: 0.6 }, { variant: "lantern", state: { on: true } });
      k.asset("recipeBook", { p: sill(-2.1), ry: -2.1 + Math.PI }, { variant: "journal" });
      k.asset("cup", { p: sill(-1.95), ry: 0.3 }, { variant: "mug" });
      k.asset("stool", { p: [-1.5, 0, 1.15], ry: 0.4 }, { variant: "low" });
      k.asset("bucket", { p: [-1.3, 0, -1.5] }, { variant: "steel" });
      k.asset("climbingRope", { p: [1.45, 0, -1.25], ry: 1 });
      const reefs = [
        [-28, 4.5, -62],
        [15, 4, -74],
        [36, 4.5, -57],
        [-50, 4, -90]
      ];
      k.spotList("rocks", reefs.map((r) => [r[0], SEA, r[2]]));
      const coastAt = (x) => {
        const sl = (shoreZ(x + 1) - shoreZ(x - 1)) / 2;
        const l = Math.hypot(sl, 1);
        return { p: [x, SEA, shoreZ(x)], n: [-sl / l, 0, 1 / l] };
      };
      const stacks = [];
      for (const [x, off, hgt] of [[43, 9, 13], [52, 14, 9], [61, 7, 6]]) {
        const { p, n } = coastAt(x);
        stacks.push([p[0] - n[0] * off, hgt, p[2] - n[2] * off]);
      }
      const ground = k.mesh("kit-ground", coastGround(k), "vc.flat");
      ground.castShadow = false;
      k._ground = ground;
      const sea = stormSea(k, [...reefs, ...stacks.map(([x, , z]) => [x, 4, z])]);
      k.animate((t) => sea.update(t));
      let rs = 3;
      for (const [x, r, z] of reefs) {
        for (let i = 0; i < 6; i++) {
          const a = k.rnd() * 6.28;
          const d = i === 0 ? 0 : (0.3 + k.rnd() * 0.7) * r;
          rockLump(k, [x + Math.sin(a) * d, SEA - 0.4 - k.rnd() * 0.5, z + Math.cos(a) * d], i === 0 ? 3.8 : 1 + k.rnd() * 1.8, rs++);
        }
      }
      const stackLook = [colorMat(6052439, "flat"), colorMat(5001300, "flat")];
      stacks.forEach(([x, h, z], i) => {
        k.geo(blob([4.5 + i, h, 4 + i * 0.5], { seed: 40 + i, amp: 0.3, freq: 1.6, detail: 2, squash: 0.2 }), stackLook[i % 2], { p: [x, SEA + h * 0.32, z], r: [0, i * 1.3, 0] });
        rockLump(k, [x + 2.5, SEA - 0.3, z + 1.5], 1.6, rs++);
      });
      const nShore = k.n(56);
      for (let i = 0; i < nShore; i++) {
        const a = i / nShore * Math.PI * 2 + k.rnd() * 0.08;
        for (let r = 6; r < 30; r += 0.6) {
          const x = Math.sin(a) * r;
          const z = Math.cos(a) * r;
          if (landHeight(x, z, k.seed) < SEA + 0.4) {
            rockLump(k, [x, SEA - 0.3, z], 1 + k.rnd() * 1.8, rs++);
            if (k.chance(0.5)) rockLump(k, [x + k.range(-2, 2), SEA - 0.5, z + k.range(-2, 2)], 0.6 + k.rnd(), rs++);
            break;
          }
        }
      }
      for (let x = 30; x < 112; x += 3.2 / k.density) {
        const { p, n } = coastAt(x);
        const q = [p[0] - n[0] * 1.5 + k.range(-1, 1), SEA - 0.4, p[2] - n[2] * 1.5 + k.range(-1, 1)];
        rockLump(k, q, 1.4 + k.rnd() * 2.2, rs++);
      }
      k.spotList("route", [[-4, SEA, -135], [0, SEA, -100], [-8, SEA, -68], [-6, SEA, -40]]);
      k.spot("sea", [0, SEA, -45]);
      const ships = [
        [-9, -66, 0.75],
        [26, -102, -0.5],
        [-44, -122, 1]
      ];
      k.spotList("queue", ships.map(([x, z]) => [x, SEA, z]));
      k.spotList("ships", ships.map(([x, z]) => [x, SEA, z]));
      if (shipsOn) {
        const hulls = [2828846, 3942946, 2307130];
        ships.forEach(([x, z, ry], i) => {
          const s = k.add(brig(k.seed + i, hulls[i % 3]), { p: [x, SEA, z], ry });
          s.name = `lighthouseCoast-ship${i}`;
          const ph = i * 1.9;
          k.animate((t) => {
            s.rotation.z = 0.08 * Math.sin(t * 0.9 + ph);
            s.rotation.x = 0.05 * Math.sin(t * 0.7 + ph * 1.3);
            s.position.y = SEA - 0.1 + 0.4 * Math.sin(t * 0.8 + ph);
          });
        });
      }
      for (const [x, z, s] of [[-170, -150, 1], [190, -160, 0.8], [-230, 40, 1.3]]) {
        k.bgGeo(blob([38 * s, 14 * s, 22 * s], { seed: Math.abs(x), amp: 0.35, detail: 2 }), colorMat(2896955, "flat"), { p: [x, SEA - 2, z] });
      }
      const cf = coastAt(50);
      const cx = cf.p[0] + cf.n[0] * 14;
      const cz = cf.p[2] + cf.n[2] * 14;
      const cyaw = k.yawTo([cx, 0, cz], [0, 0, 0]);
      let cmin = Infinity;
      for (const [dx, dz] of [[-4, -3], [4, -3], [-4, 3], [4, 3], [0, 0]]) cmin = Math.min(cmin, landHeight(cx + dx, cz + dz, k.seed));
      const cp = [cx, cmin - 0.15, cz];
      cottage(k, cp, cyaw);
      k.spot("cottage", [cp[0] + Math.sin(cyaw) * 2.5, cp[1] + 0.5, cp[2] + Math.cos(cyaw) * 2.5], cyaw);
      k.asset("barrel", { p: [3.6, TOP + 0.7, 3.2] }, { variant: "wood" });
      k.asset("crate", { p: [4.2, TOP + 0.7, 2.4], ry: 0.4 }, { variant: "wood" });
      k.instances("seagull", [
        { p: polar(GAL - 0.1, -0.5, 1.1), ry: 2.4 },
        { p: polar(GAL - 0.1, -0.35, 1.1), ry: 2.9 }
      ]);
      k.sky(1317411, 5660781, 1712424, 160);
      const clouds = new B();
      const nCloud = k.n(12, 7);
      for (let i = 0; i < nCloud; i++) {
        const a = i / nCloud * Math.PI * 2 + k.range(-0.12, 0.12);
        const r = k.range(138, 150);
        const y = k.range(26, 42);
        clouds.add(blob([k.range(75, 105), k.range(6, 10), k.range(34, 50)], { seed: i + 3, amp: 0.25, freq: 1.4, detail: 1, squash: 0.6 }), "vc.flat", { p: polar(r, a, y), r: [0, a + Math.PI / 2, 0] });
      }
      const cg = clouds.p.build({});
      cg.traverse((o) => {
        const m = o;
        if (!m.isMesh) return;
        const pp = m.geometry.getAttribute("position");
        const cc = new Float32Array(pp.count * 3);
        const top = new Color(5726574);
        const bot = new Color(3884112);
        const cl = new Color();
        for (let i = 0; i < pp.count; i++) {
          cl.copy(bot).lerp(top, smooth(23, 45, pp.getY(i)));
          cc.set([cl.r, cl.g, cl.b], i * 3);
        }
        m.geometry.setAttribute("color", new BufferAttribute(cc, 3));
        m.material = new MeshBasicMaterial({ vertexColors: true, fog: false });
        m.castShadow = false;
        m.receiveShadow = false;
        m.renderOrder = -8;
      });
      cg.name = "lighthouseCoast-clouds";
      k.add(cg);
      const rain = new BufferGeometry();
      const rp = [];
      const HH = 18;
      for (let i = 0; i < k.n(650); i++) {
        const a = k.rnd() * 6.28;
        const r = 3.9 + Math.pow(k.rnd(), 0.7) * 26;
        const x = Math.sin(a) * r;
        const z = Math.cos(a) * r;
        const y = -12 + k.rnd() * HH;
        for (const yy of [y, y + HH]) rp.push(x, yy, z, x + 0.12, yy + 0.7, z + 0.05);
      }
      rain.setAttribute("position", new BufferAttribute(new Float32Array(rp), 3));
      const rainL = new LineSegments(rain, new LineBasicMaterial({ color: 11056834, transparent: true, opacity: 0.35, depthWrite: false }));
      rainL.name = "lighthouseCoast-rain";
      rainL.frustumCulled = false;
      k.add(rainL);
      k.animate((t) => {
        rainL.position.y = -(t * 13 % HH);
      });
      k.env({ sky: 3818836, horizon: 6976384, ground: 2041129, background: 3423559, fog: { color: 3423559, near: 60, far: 330 }, ibl: 0.5 });
      const hemi = k.hemi(9280688, 2764852, 0.85);
      k.sun(12175581, 1, [0.45, 0.75, 0.5], { span: 9 });
      k.lamp([0, LENS_Y + 0.62, 0], 16764800, 6, 9, 1.6);
      k.lamp([0.6, -2.4, 0.4], 16758888, 2.2, 6, 1.6);
      if (k.param("lightning", true) !== false) {
        k.animate((t) => {
          const f = t / 7.3 % 1;
          hemi.intensity = f < 0.015 || f > 0.03 && f < 0.042 ? 2.6 : 0.85;
        });
      }
    }
  }
};
export {
  lighthouseCoast
};
