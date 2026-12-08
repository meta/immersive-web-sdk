/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Euler,
  Group,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  RingGeometry,
  SphereGeometry,
  SpotLight,
  Vector3
} from "@iwsdk/core";
import { ext, lathe, merge, paint, polyShape, rbox, rod, starShape } from "../core.js";
import { catenary, surface } from "../geo.js";
import { instanceObject } from "../kit-ctx.js";
import { colorMat, doubleSided } from "../look.js";
import { labelPlate } from "../parts/controls.js";
const TAU = Math.PI * 2;
const RED = 12591148;
const CREAM = 15983812;
const GOLD = 15316028;
const NAVY = 2306142;
const STEEL = 13028564;
const DARK = 5264734;
const ROPE = 12884588;
const WOOD = 12155976;
const SHIRTS = [14172975, 3108816, 15909424, 3843674, 16052714, 9064384, 15231648, 3126704, 16747050, 3489871];
const SKINS = [15845540, 14724228, 13011550, 10118208, 7225896, 16176828];
const PANTS = [2765640, 3881792, 4864556, 2310766, 5922662];
const FLAGS = [RED, GOLD, 3108816, CREAM, 3843674];
const KEEP = -1;
function tint(g, col) {
  if (col === KEEP) return g;
  const c = new Color(col);
  return paint(g, () => c);
}
function white(fin, ds) {
  const m = colorMat(16777215, fin);
  return ds ? doubleSided(m) : m;
}
function beam(k, from, to, r0, r1, color, opacity, pool = true) {
  const dir = new Vector3(from[0] - to[0], from[1] - to[1], from[2] - to[2]);
  const len = dir.length();
  const mesh = new Mesh(
    new CylinderGeometry(r0, r1, 1, 20, 1, true),
    new MeshBasicMaterial({ color, transparent: true, opacity, blending: AdditiveBlending, depthWrite: false, side: DoubleSide })
  );
  mesh.name = "circus-beam";
  mesh.scale.set(1, len, 1);
  mesh.position.set((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2);
  mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), dir.normalize());
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = 5;
  k.add(mesh);
  if (!pool) return;
  const pl = new Mesh(
    new CircleGeometry(r1 * 1.05, 28),
    new MeshBasicMaterial({ color, transparent: true, opacity: Math.min(1, opacity * 2.2), blending: AdditiveBlending, depthWrite: false })
  );
  pl.name = "circus-pool";
  pl.rotation.x = -Math.PI / 2;
  pl.position.set(to[0], to[1] + 0.02, to[2]);
  pl.renderOrder = 4;
  pl.castShadow = false;
  k.add(pl);
}
function spotLight(k, from, to, color, intensity, angle, shadow = false) {
  const l = new SpotLight(color, intensity, 34, angle, 0.4, 1.1);
  l.name = "kit-spot";
  l.position.set(...from);
  l.target.position.set(...to);
  if (shadow) {
    l.castShadow = true;
    l.shadow.mapSize.set(1024, 1024);
    l.shadow.bias = -5e-4;
    l.shadow.normalBias = 0.03;
  }
  k.add(l);
  k.add(l.target);
  k._lights.push(l);
}
function vbox(w, h, d, p, col, r) {
  const g = new BoxGeometry(w, h, d);
  g.deleteAttribute("uv");
  if (r) g.applyQuaternion(new Quaternion().setFromEuler(new Euler(r[0], r[1], r[2])));
  g.translate(p[0], p[1], p[2]);
  return tint(g, col);
}
function tri(a, b, c, col) {
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array([...a, ...b, ...c]), 3));
  g.computeVertexNormals();
  return tint(g, col);
}
function ribbon(a, b, w) {
  const dx = b[0] - a[0];
  const dz = b[2] - a[2];
  const l = Math.hypot(dx, dz) || 1;
  const ox = -dz / l * (w / 2);
  const oz = dx / l * (w / 2);
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array([a[0] + ox, a[1], a[2] + oz, a[0] - ox, a[1], a[2] - oz, b[0] - ox, b[1], b[2] - oz, b[0] + ox, b[1], b[2] + oz]), 3));
  g.setAttribute("normal", new BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}
function safetyNet(put, nx, nz, y, sag, cell, strand, frameR) {
  const ny = (x, z) => y - sag * (1 - (x / nx) ** 2) * (1 - (z / nz) ** 2);
  const xs = [];
  for (let x = -nx; x <= nx + 1e-6; x += cell) xs.push(x);
  const zs = [];
  for (let z = -nz; z <= nz + 1e-6; z += cell) zs.push(z);
  const g = [];
  for (const x of xs) for (let i = 0; i < zs.length - 1; i++) g.push(ribbon([x, ny(x, zs[i]), zs[i]], [x, ny(x, zs[i + 1]), zs[i + 1]], strand));
  for (const z of zs) for (let i = 0; i < xs.length - 1; i++) g.push(ribbon([xs[i], ny(xs[i], z) + 2e-3, z], [xs[i + 1], ny(xs[i + 1], z) + 2e-3, z], strand));
  put(merge(g, false), 15525590, "matte", void 0, true);
  for (const s of [-1, 1]) {
    put(rod([s * nx, y, -nz], [s * nx, y, nz], frameR, frameR, 8), 9050658);
    put(rod([-nx, y, s * nz], [nx, y, s * nz], frameR, frameR, 8), 9050658);
  }
}
function crowd(k, places, pose) {
  if (!places.length) return;
  const W = 16777215;
  let shirt;
  let legs;
  let hy = 0.7;
  let hz = 0;
  if (pose === "stand") {
    legs = vbox(0.32, 0.84, 0.18, [0, -0.01, 0.3], W);
    shirt = merge([vbox(0.38, 0.58, 0.22, [0, 0.7, 0.3], W), vbox(0.54, 0.46, 0.1, [0, 0.68, 0.3], W)], true);
    hy = 1.12;
    hz = 0.3;
  } else {
    legs = merge([vbox(0.34, 0.14, 0.44, [0, 0.06, 0.16], W), vbox(0.3, 0.44, 0.13, [0, -0.17, 0.36], W)], true);
    const torso = vbox(0.36, 0.5, 0.22, [0, 0.31, -0.02], W);
    shirt = pose === "cheer" ? merge([torso, vbox(0.09, 0.52, 0.09, [-0.27, 0.74, 0.02], W, [0.15, 0, 0.32]), vbox(0.09, 0.52, 0.09, [0.27, 0.74, 0.02], W, [0.15, 0, -0.32])], true) : merge([torso, vbox(0.52, 0.34, 0.09, [0, 0.27, 0.07], W, [0.45, 0, 0])], true);
  }
  const headG = new SphereGeometry(0.115, 6, 3);
  headG.deleteAttribute("uv");
  headG.translate(0, hy, hz);
  const hc = new Color(3811872);
  const wc = new Color(W);
  const head = paint(headG, (_x, y, z) => y > hy + 0.04 || y > hy - 0.02 && z < hz - 0.07 ? hc : wc);
  const parts = [
    ["shirt", shirt, SHIRTS],
    ["legs", legs, PANTS],
    ["head", head, SKINS]
  ];
  const src = new Group();
  for (const [name, g] of parts) {
    const mesh = new Mesh(g, colorMat(W, "matte"));
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    src.add(mesh);
  }
  const grp = k.add(instanceObject(src, places, `inst:circusCrowd-${pose}`));
  const c = new Color();
  for (const im of grp.children) {
    const pal = parts.find((p) => p[0] === im.name)?.[2] ?? SHIRTS;
    for (let i = 0; i < im.count; i++) {
      c.set(pal[Math.floor(k.rnd() * pal.length)]).multiplyScalar(0.82 + k.rnd() * 0.24);
      im.setColorAt(i, c);
    }
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
  }
}
function fillCrowd(k, seats, cheer, stand) {
  const by = { sit: [], cheer: [], stand: [] };
  for (const sp of seats) {
    const kid = k.chance(0.06);
    const s = (sp.s ?? 1) * (kid ? k.range(0.72, 0.8) : k.range(0.9, 1.08));
    const pl = { p: [sp.p[0], sp.p[1] + k.range(-0.015, 0.015), sp.p[2]], ry: (sp.ry ?? 0) + k.range(-0.26, 0.26), s };
    const r = k.rnd();
    by[r < stand ? "stand" : r < stand + cheer ? "cheer" : "sit"].push(pl);
  }
  for (const pose of ["sit", "cheer", "stand"]) crowd(k, by[pose], pose);
}
function ringmaster(k, put, p, yaw) {
  const tf = { p, r: [0, yaw, 0] };
  const SKIN = 15318936;
  for (const s of [-1, 1]) {
    put(vbox(0.12, 0.13, 0.27, [s * 0.1, 0.065, 0.04], 1381658), 1381658, "satin", tf);
    put(lathe([[0.065, 0.12], [0.075, 0.3], [0.085, 0.52], [0, 0.52]], 8, 40).translate(s * 0.1, 0, 0), 1381658, "satin", tf);
    put(lathe([[0.08, 0.5], [0.095, 0.7], [0.1, 0.92], [0, 0.92]], 8, 40).translate(s * 0.1, 0, 0), 16052714, "matte", tf);
  }
  put(lathe([[0.19, 0.86], [0.21, 1.05], [0.22, 1.3], [0.2, 1.43], [0.07, 1.5]], 12, 45), RED, "satin", tf);
  put(vbox(0.34, 0.5, 0.04, [0, 0.72, -0.15], RED, [0.12, 0, 0]), RED, "satin", tf);
  put(vbox(0.12, 0.34, 0.02, [0, 1.22, 0.205], 16052714), 16052714, "satin", tf);
  put(vbox(0.06, 0.05, 0.02, [0, 1.36, 0.215], 1381658), 1381658, "satin", tf);
  for (const y of [1, 1.1, 1.2]) for (const s of [-1, 1]) put(new SphereGeometry(0.014, 6, 4).translate(s * 0.08, y, 0.205), GOLD, "metal", tf);
  for (const s of [-1, 1]) put(vbox(0.12, 0.03, 0.12, [s * 0.2, 1.44, 0], GOLD), GOLD, "metal", tf);
  put(rod([0.23, 1.4, 0], [0.33, 1.68, 0.12], 0.05, 0.045, 8), RED, "satin", tf);
  put(new SphereGeometry(0.045, 8, 6).translate(0.35, 1.73, 0.14), 16777215, "matte", tf);
  put(rod([0.35, 1.25, 0.12], [0.37, 2.15, 0.16], 0.012, 0.012, 6), 1381658, "satin", tf);
  put(new SphereGeometry(0.025, 8, 6).translate(0.37, 2.16, 0.16), GOLD, "metal", tf);
  put(rod([-0.23, 1.4, 0], [-0.31, 1.16, 0.03], 0.05, 0.045, 8), RED, "satin", tf);
  put(rod([-0.31, 1.16, 0.03], [-0.17, 0.98, 0.1], 0.045, 0.04, 8), RED, "satin", tf);
  put(new SphereGeometry(0.042, 8, 6).translate(-0.16, 0.97, 0.12), 16777215, "matte", tf);
  put(rod([0, 1.48, 0], [0, 1.56, 0], 0.05, 0.05, 8), SKIN, "matte", tf);
  put(new SphereGeometry(0.1, 12, 9).scale(0.95, 1.08, 1).translate(0, 1.66, 0.01), SKIN, "matte", tf);
  put(vbox(0.12, 0.022, 0.03, [0, 1.62, 0.1], 2759186), 2759186, "matte", tf);
  put(new CylinderGeometry(0.17, 0.17, 0.012, 20).translate(0, 1.74, 0), 1381658, "satin", tf);
  put(new CylinderGeometry(0.1, 0.095, 0.2, 16).translate(0, 1.85, 0), 1381658, "satin", tf);
  put(new CylinderGeometry(0.101, 0.101, 0.035, 16).translate(0, 1.765, 0), RED, "satin", tf);
}
function stadium(u, R, L) {
  const P = 4 * L + TAU * R;
  let s = (u % 1 + 1) % 1 * P;
  if (s < 2 * L) return { c: [0, L - s], n: [1, 0] };
  s -= 2 * L;
  if (s < Math.PI * R) {
    const t2 = s / R;
    return { c: [0, -L], n: [Math.cos(t2), -Math.sin(t2)] };
  }
  s -= Math.PI * R;
  if (s < 2 * L) return { c: [0, -L + s], n: [-1, 0] };
  s -= 2 * L;
  const t = Math.PI + s / R;
  return { c: [0, L], n: [Math.cos(t), -Math.sin(t)] };
}
function platform(k, put, z, h, dir, ladderX, o) {
  const D = o.d;
  const hw = o.w / 2;
  const hd = D / 2;
  const lx = hw - 0.1;
  const lz = hd - 0.1;
  const legs = [[-lx, -lz], [lx, -lz], [-lx, lz], [lx, lz]];
  const tower = [];
  for (const [x, dz] of legs) tower.push(rod([x, 0, z + dz], [x, h - 0.05, z + dz], 0.035, 0.035, 8));
  const step = 1.45;
  for (let y = 0.2; y < h - 0.6; y += step) {
    const y2 = Math.min(y + step, h - 0.1);
    for (const s of [-1, 1]) {
      tower.push(rod([s * lx, y, z - lz], [s * lx, y2, z + lz], 0.012, 0.012, 4));
      tower.push(rod([s * lx, y2, z - lz], [s * lx, y, z + lz], 0.012, 0.012, 4));
      tower.push(rod([-lx, y, z + s * lz], [lx, y2, z + s * lz], 0.012, 0.012, 4));
      tower.push(rod([-lx, y2, z + s * lz], [lx, y, z + s * lz], 0.012, 0.012, 4));
      tower.push(rod([s * lx, y2, z - lz], [s * lx, y2, z + lz], 0.018, 0.018, 6));
      tower.push(rod([-lx, y2, z + s * lz], [lx, y2, z + s * lz], 0.018, 0.018, 6));
    }
  }
  put(merge(tower, false), 12172998, "metal");
  for (const [x, dz] of legs) put(new CylinderGeometry(0.09, 0.11, 0.06, 10), DARK, "metal", { p: [x, 0.03, z + dz] });
  put(rbox(o.w, 0.08, D, 0.02), 2766176, "satin", { p: [0, h - 0.04, z] });
  put(rbox(o.w + 0.05, 0.035, D + 0.05, 0.01), GOLD, "metal", { p: [0, h - 0.06, z] });
  if (o.star) {
    put(new CylinderGeometry(0.58, 0.58, 0.012, 32), RED, "satin", { p: [0, h + 6e-3, z] });
    put(ext(starShape(0.42, 0.18, 5), 0.01, 2e-3, 1, 4), GOLD, "metal", { p: [0, h + 0.014, z], r: [-Math.PI / 2, 0, 0] });
  } else {
    put(new BoxGeometry(o.w - 0.16, 6e-3, 0.05), GOLD, "satin", { p: [0, h + 3e-3, z - dir * (hd - 0.06)] });
  }
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2;
    const side = i % 2 ? hw : hd;
    const len = i % 2 ? D : o.w;
    const sx = Math.sin(a) * (side + 0.025);
    const sz = Math.cos(a) * (side + 0.025);
    const n = Math.max(3, Math.round(len / 0.2));
    for (let j = 0; j < n; j++) {
      const off = -len / 2 + (j + 0.5) * (len / n);
      put(new BoxGeometry(len / n, 0.42, 0.02), j % 2 ? CREAM : RED, "satin", { p: [sx + Math.cos(a) * off, h - 0.27, z + sz - Math.sin(a) * off], r: [0, a, 0] });
    }
  }
  put(ext(starShape(0.16, 0.07, 5), 0.02, 4e-3, 1, 6), GOLD, "metal", { p: [0, h - 0.27, z - dir * (hd + 0.05)], r: [0, dir > 0 ? Math.PI : 0, 0] });
  const back = z + dir * hd;
  const front = z - dir * hd;
  const rail = [];
  const posts = [[-hw, front], [-hw, back], [hw, front], [hw, back], [0, back]];
  for (const [x, pz] of posts) {
    rail.push(rod([x, h, pz], [x, h + 1.05, pz], 0.022, 0.022, 8));
    rail.push(new SphereGeometry(0.035, 8, 6).translate(x, h + 1.07, pz));
  }
  for (const yy of [0.55, 1.05]) {
    rail.push(rod([-hw, h + yy, front], [-hw, h + yy, back], 0.02, 0.02, 8));
    rail.push(rod([hw, h + yy, front], [hw, h + yy, back], 0.02, 0.02, 8));
    rail.push(rod([-hw, h + yy, back], [hw, h + yy, back], 0.02, 0.02, 8));
  }
  put(merge(rail, false), GOLD, "metal");
  const rungs = [];
  for (const dz of [-0.22, 0.22]) put(rod([ladderX, h + 0.9, z + dz], [ladderX + 0.12 * Math.sign(ladderX), 0, z + dz], 0.014, 0.014, 5), ROPE, "matte");
  for (let y = 0.3; y < h; y += 0.33) {
    const t = 1 - y / (h + 0.9);
    const x = ladderX + 0.12 * Math.sign(ladderX) * t;
    rungs.push(rod([x, y, z - 0.22], [x, y, z + 0.22], 0.016, 0.016, 5));
  }
  put(merge(rungs, false), WOOD, "satin");
  const stake = (to) => {
    put(rod([0, h - 0.05, back], to, 9e-3, 9e-3, 4), STEEL, "metal");
    put(rod([to[0], -0.05, to[2]], [to[0], 0.25, to[2]], 0.04, 0.03, 6), DARK, "metal");
  };
  stake([0, 0, z + dir * 4.2]);
  stake([2.6, 0, z + dir * 2.6]);
  stake([-2.6, 0, z + dir * 2.6]);
  k.solid([o.w, 0.1, D], [0, h - 0.05, z]);
}
function piecePoint(pc, u, r, L) {
  if (pc.side) return { x: pc.side * r, z: -L + 2 * L * u, nx: pc.side, nz: 0, len: 2 * L };
  const a = pc.arc;
  const phi = u * a.phiMax;
  const nx = a.sx * Math.cos(phi);
  const nz = a.e * Math.sin(phi);
  return { x: nx * r, z: a.e * L + nz * r, nx, nz, len: a.phiMax * r };
}
function grandstand(k, put, o) {
  const N = 7;
  const RUN = 0.85;
  const RISE = 0.45;
  const SEAT = 0.43;
  const { L, RB } = o;
  const pieces = [{ side: 1 }, { side: -1 }];
  for (const e of [-1, 1]) {
    const g = e < 0 ? o.gapBack : o.gapFront;
    const phiMax = Math.acos(Math.min(0.99, g / RB));
    for (const sx of [-1, 1]) pieces.push({ arc: { e, sx, phiMax } });
  }
  const strip = (pc, r0, y0, r1, y1, col, fin, nu) => {
    put(
      surface(nu, 1, (u, v) => {
        const p = piecePoint(pc, u, r0 + (r1 - r0) * v, L);
        return [p.x, y0 + (y1 - y0) * v, p.z];
      }),
      col,
      fin,
      void 0,
      true
    );
  };
  const seats = [];
  for (const pc of pieces) {
    const len0 = piecePoint(pc, 0, RB, L).len;
    const nu = Math.max(4, Math.round(len0 / (pc.side ? 2 : 0.7)));
    for (let i = 0; i < N; i++) {
      const r0 = RB + i * RUN;
      const y = i * RISE;
      const rb = r0 + RUN - 0.36;
      if (i > 0) strip(pc, r0, y - RISE, r0, y, NAVY, "satin", nu);
      strip(pc, r0, y + 4e-3, r0 + RUN, y + 4e-3, 7031604, "matte", nu);
      strip(pc, rb, y, rb, y + SEAT, 11017255, "satin", nu);
      strip(pc, rb, y + SEAT, r0 + RUN, y + SEAT, 14267002, "satin", nu);
      const rs = r0 + RUN - 0.2;
      const len = piecePoint(pc, 0, rs, L).len;
      const n = Math.floor(len / 0.62);
      for (let j = 0; j < n; j++) {
        const u = (j + 0.5 + k.range(-0.18, 0.18)) / n;
        const p = piecePoint(pc, u, rs + k.range(-0.04, 0.03), L);
        const aisle = pc.side ? Math.abs(p.z) < 0.6 : Math.abs(u * pc.arc.phiMax - 0.62) * rs < 0.6;
        if (aisle) continue;
        seats.push({ p: [p.x, y + SEAT + 0.01, p.z], ry: Math.atan2(-p.nx, -p.nz) });
      }
    }
    const aisleU = pc.side ? 0.5 : 0.62 / pc.arc.phiMax;
    for (let i = 0; i < N; i++) {
      const p = piecePoint(pc, aisleU, RB + i * RUN + 0.03, L);
      put(new BoxGeometry(1, 0.03, 0.06), GOLD, "satin", { p: [p.x, i * RISE + 0.02, p.z], r: [0, Math.atan2(p.nx, p.nz) + Math.PI / 2, 0] });
    }
    strip(pc, RB - 0.12, 0, RB - 0.12, 0.85, 11017255, "satin", nu);
    strip(pc, RB - 0.18, 0.85, RB - 0.02, 0.85, GOLD, "metal", nu);
    const rBack = RB + N * RUN;
    strip(pc, rBack, 0, rBack, (N - 1) * RISE + 1.1, NAVY, "satin", nu);
    strip(pc, rBack - 0.08, (N - 1) * RISE + 1.1, rBack + 0.08, (N - 1) * RISE + 1.1, GOLD, "metal", nu);
    if (pc.arc) {
      const pts = [[RB, 0]];
      for (let i = 0; i < N; i++) pts.push([RB + i * RUN, i * RISE + SEAT + 0.02], [RB + (i + 1) * RUN, i * RISE + SEAT + 0.02]);
      pts.push([rBack, (N - 1) * RISE + 1.1], [rBack, 0]);
      const end = piecePoint(pc, 1, 1, L);
      put(ext(polyShape(pts), 0.12, 0.01, 1, 2), NAVY, "satin", { p: [0, 0, pc.arc.e * L], r: [0, Math.atan2(-end.nz, end.nx), 0] });
    }
  }
  for (const s of [-1, 1]) k.solid([N * RUN, (N - 1) * RISE + 1, 2 * L], [s * (RB + N * RUN / 2), ((N - 1) * RISE + 1) / 2, 0]);
  return seats;
}
function drum(put, x, z, h, col, r = 0.55) {
  put(lathe([[r, 0], [r + 0.03, 0.04], [r - 0.05, h], [0, h]], 24, 40), col, "satin", { p: [x, 0, z] });
  put(new CylinderGeometry(r - 0.03, r - 0.03, 0.05, 24), GOLD, "metal", { p: [x, h + 0.02, z] });
  put(new CylinderGeometry(r + 0.015, r - 0.02, 0.08, 24), CREAM, "satin", { p: [x, h * 0.5, z] });
}
function sawdust(r, seed) {
  const g = new RingGeometry(1e-3, r, 72, 12);
  g.deleteAttribute("uv");
  g.rotateX(-Math.PI / 2);
  const c = new Color();
  const a = new Color(13806454);
  const b = new Color(10647624);
  return paint(g, (x, _y, z) => {
    const t = Math.hypot(x, z) / r;
    const n = 0.5 + 0.5 * Math.sin(x * 2.7 + seed) * Math.sin(z * 3.1 - seed * 0.7);
    let m = t < 0.42 ? 0.1 : t > 0.84 ? 0.75 : 0.35 + 0.15 * Math.sin(t * 40);
    m = Math.min(1, Math.max(0, m + (n - 0.5) * 0.35));
    return c.copy(a).lerp(b, m);
  });
}
const circusTent = {
  circusTent: {
    desc: "Inside a striped two-pole circus big top: sawdust ring with a red-and-white curb, a high wire 6 m up between two rigging platforms over a safety net, curved bleachers full of spectators, lighting truss and hoop of festoon bulbs, crossing follow-spots, trapezes and aerial silks, ringmaster in the ring, velvet backstage curtain under a CIRCUS sign",
    tags: ["circus", "big top", "tent", "tightrope", "high wire", "acrobat", "juggling", "clown", "ring", "show", "spotlight", "bleachers", "audience", "carnival", "trapeze", "ringmaster", "indoor"],
    theme: "carnival",
    size: [32, 48],
    params: { sign: 'text on the sign above the backstage curtain (default "CIRCUS")' },
    spots: {
      player: "on the near high-wire platform (feet on the deck, 6 m up), facing the wire",
      work: "wire midpoint (juggling point, on the wire)",
      customer: "ringmaster in the ring (feet on the sawdust)",
      queue: "performers waiting at the backstage curtain",
      ui: "beside the wire start, eye height on the platform",
      wire: "points along the high wire from the near to the far platform (list, on the wire)",
      start: "wire start at the near platform edge",
      finish: "far platform deck centre (goal)",
      pole: "balance pole hanging on the near platform rail",
      net: "safety net centre under the wire",
      ring: "ring centre on the sawdust",
      seats: "free bleacher seats (seat surface points)",
      backstage: "backstage curtain opening (feet)",
      spotlight: "follow-spot fixture on the truss (aim it at the player)"
    },
    build(k) {
      const put = (g, col, fin = "satin", tf, ds = false) => {
        k.geo(tint(g, col), white(fin, ds), tf);
      };
      const putBg = (g, col, fin = "satin", tf, ds = false) => {
        k.bgGeo(tint(g, col), white(fin, ds), tf);
      };
      const R = Math.max(12, k.w / 2);
      const L = Math.max(5, k.d / 2 - R);
      const H = 6;
      const PZ = 7;
      const WZ = PZ - 0.6;
      if (k.mr) {
        const mz = 1.6;
        const mh = 0.32;
        const RM = 1.9;
        put(new CylinderGeometry(RM, RM, 0.02, 48), 13214830, "matte", { p: [0, 0.01, 0] });
        put(sawdust(RM - 0.02, 3), KEEP, "matte", { p: [0, 0.021, 0] });
        const curb2 = [];
        for (let i = 0; i < 24; i++) curb2.push(tint(lathe([[RM, 0], [RM + 0.15, 0], [RM + 0.15, 0.12], [RM, 0.12]], 2, 30, i / 24 * TAU, TAU / 24), i % 2 ? CREAM : RED));
        put(merge(curb2, true), KEEP, "satin");
        put(lathe([[RM - 0.01, 0.12], [RM + 0.16, 0.12], [RM + 0.16, 0.145], [RM - 0.01, 0.145]], 48, 30), GOLD, "metal");
        for (const s of [-1, 1]) {
          drum(put, 0, s * mz, mh, RED, 0.32);
          k.solid([0.68, mh + 0.03, 0.68], [0, (mh + 0.03) / 2, s * mz]);
        }
        put(rod([0, mh + 0.045, mz - 0.28], [0, mh + 0.045, -mz + 0.28], 0.02, 0.02, 10), 15265267, "metal");
        for (const s of [-1, 1]) put(new CylinderGeometry(0.045, 0.045, 0.05, 12), GOLD, "metal", { p: [0, mh + 0.045, s * (mz - 0.28)], r: [Math.PI / 2, 0, 0] });
        safetyNet(put, 0.42, mz - 0.45, 0.16, 0.05, 0.12, 0.012, 0.018);
        for (const x of [-0.42, 0.42]) for (const z of [-(mz - 0.45), mz - 0.45]) put(rod([x, 0.02, z], [x, 0.16, z], 0.012, 0.012, 6), STEEL, "metal");
        k.asset("balancePole", { p: [1.05, 0.02, 0], ry: Math.PI / 2, s: 0.8 });
        const seatsMR = [];
        const freeMR = [];
        const tiers = [[2.15, 2.5, 0.2], [2.5, 2.85, 0.4]];
        for (const side of [0, Math.PI]) {
          const a0 = side + 0.55;
          const al = Math.PI - 1.1;
          tiers.forEach(([r0, r1, h], ti) => {
            put(lathe([[r0, 0], [r1, 0], [r1, h], [r0, h]], 20, 30, a0, al), ti ? NAVY : 11017255, "satin");
            put(lathe([[r0 - 5e-3, h], [r0 + 0.03, h], [r0 + 0.03, h + 0.012], [r0 - 5e-3, h + 0.012]], 20, 30, a0, al), GOLD, "metal");
            const n = ti ? 9 : 8;
            for (let j = 0; j < n; j++) {
              const a = a0 + (j + 0.5) / n * al;
              const rr = (r0 + r1) / 2 + 0.03;
              const p = [Math.sin(a) * rr, h + 5e-3, Math.cos(a) * rr];
              if (k.chance(0.75)) seatsMR.push({ p, ry: a + Math.PI, s: 0.36 });
              else freeMR.push(p);
            }
          });
        }
        fillCrowd(k, seatsMR, 0.15, 0);
        const bunt = [];
        const bulbsMR = [];
        const cordMR = [];
        for (const s of [-1, 1]) {
          const base = [s * 3.15, 0, 0];
          const top = [s * 3.15, 2.4, 0];
          put(rod(base, top, 0.035, 0.03, 10), STEEL, "metal");
          put(new CylinderGeometry(0.12, 0.14, 0.05, 16), DARK, "metal", { p: [base[0], 0.025, 0] });
          put(new SphereGeometry(0.06, 10, 8), GOLD, "metal", { p: [top[0], 2.43, 0] });
          put(tri(top, [top[0], 2.22, 0], [top[0], 2.32, -0.32], RED), KEEP, "satin", void 0, true);
          k.solid([0.2, 2.4, 0.2], [base[0], 1.2, 0]);
          const a0 = s > 0 ? 0.55 : Math.PI + 0.55;
          for (const a of [a0, a0 + Math.PI - 1.1]) {
            const end = [Math.sin(a) * 2.95, 1.05, Math.cos(a) * 2.95];
            const pts = catenary(top, end, 0.2, 12);
            for (let j = 0; j < pts.length - 1; j++) {
              cordMR.push(rod(pts[j], pts[j + 1], 4e-3, 4e-3, 3));
              const p0 = pts[j];
              const p1 = pts[j + 1];
              if (j % 2 === 0) bunt.push(tri(p0, p1, [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2 - 0.13, (p0[2] + p1[2]) / 2], FLAGS[(j / 2 + (s > 0 ? 1 : 0)) % FLAGS.length]));
              else bulbsMR.push(new SphereGeometry(0.02, 6, 4).translate(p0[0], p0[1] - 0.02, p0[2]));
            }
            put(rod([end[0], 0, end[2]], end, 0.012, 0.012, 6), STEEL, "metal");
          }
        }
        k.geo(merge(bunt, true), doubleSided("vc.matte"));
        k.geo(merge(cordMR, false), "rubber.black");
        k.geo(merge(bulbsMR, false), "glow.warm");
        for (const sx of [-1, 1]) {
          const base = [sx * 2.75, 0, 1.55 * sx];
          const head = [base[0], 1.7, base[2]];
          put(rod(base, head, 0.022, 0.022, 8), DARK, "metal");
          put(new CylinderGeometry(0.16, 0.18, 0.04, 16), DARK, "metal", { p: [base[0], 0.02, base[2]] });
          const tgt = [0, mh, -sx * 0.4];
          const d = new Vector3(tgt[0] - head[0], tgt[1] - head[1], tgt[2] - head[2]).normalize();
          const a = [head[0] + d.x * 0.12, head[1] + d.y * 0.12, head[2] + d.z * 0.12];
          const b = [head[0] - d.x * 0.1, head[1] - d.y * 0.1, head[2] - d.z * 0.1];
          put(rod(b, a, 0.07, 0.085, 12), 2303274, "metal");
          k.geo(rod(a, [a[0] + d.x * 0.01, a[1] + d.y * 0.01, a[2] + d.z * 0.01], 0.078, 0.078, 12), colorMat(16773832, "glow"));
          beam(k, a, tgt, 0.07, 0.42, 16773584, 0.05);
        }
        const wire2 = [];
        for (let i = 0; i <= 8; i++) wire2.push([0, mh + 0.065, mz - 0.28 - i / 8 * (2 * mz - 0.56)]);
        k.spotList("wire", wire2);
        k.spot("start", wire2[0]);
        k.spot("finish", [0, mh + 0.03, -mz]);
        k.spot("work", [0, mh + 0.065, 0]);
        k.spot("player", [0, 0, 2.5], Math.PI);
        k.spot("pole", [1.05, 0.05, 0]);
        k.spot("net", [0, 0.12, 0]);
        k.spot("ring", [0, 0.02, 0]);
        k.spot("ui", [-1.1, 1.4, 1.2]);
        k.spot("customer", [1.2, 0.02, -0.8], k.yawTo([1.2, 0, -0.8], [0, 0, 2.5]));
        k.spotList("queue", [[1.6, 0, -2.4], [2, 0, -2.8], [2.4, 0, -3.2]]);
        k.spotList("seats", freeMR);
        k.spot("backstage", [0, 0, -2.6]);
        k.spot("spotlight", [2.75, 1.7, 1.55]);
        k.hemi(16773344, 8413264, 1);
        k.sun(16773340, 1.6, [0.4, 1, 0.5], { span: 3.5 });
        return;
      }
      const GW = 2 * R + 2;
      const GD = 2 * (L + R) + 2;
      const gc = new Color(16777215);
      k.flatGround(colorMat(7228466, "matte"), GW, GD, paint(new BoxGeometry(GW, 0.04, GD).translate(0, -0.02, 0), () => gc));
      const RR = 6.2;
      put(new CylinderGeometry(RR, RR, 0.03, 64), 13214830, "matte", { p: [0, 0.015, 0] });
      put(sawdust(RR, 1), KEEP, "matte", { p: [0, 0.031, 0] });
      const curb = [];
      for (let i = 0; i < 24; i++) curb.push(tint(lathe([[RR, 0], [RR + 0.4, 0], [RR + 0.4, 0.42], [RR, 0.42]], 3, 30, i / 24 * TAU, TAU / 24), i % 2 ? CREAM : RED));
      put(merge(curb, true), KEEP, "satin");
      put(lathe([[RR - 0.03, 0.42], [RR + 0.43, 0.42], [RR + 0.43, 0.47], [RR - 0.03, 0.47]], 64, 30), GOLD, "metal");
      const curbBulbs = [];
      for (let i = 0; i < 64; i++) {
        const a = i / 64 * TAU;
        curbBulbs.push(new SphereGeometry(0.045, 5, 2).translate(Math.sin(a) * (RR + 0.2), 0.5, Math.cos(a) * (RR + 0.2)));
      }
      const BZ = -(L + 8.4);
      const cl = -BZ - RR - 0.4;
      put(new BoxGeometry(2.2, 0.02, cl), 9311778, "matte", { p: [0, 0.01, BZ + cl / 2] });
      for (const s of [-1, 1]) put(new BoxGeometry(0.08, 0.022, cl), GOLD, "satin", { p: [s * 1.1, 0.011, BZ + cl / 2] });
      const E = 4.6;
      const TOP = 16;
      const roofY = (r, cz, onSide) => {
        const v = r / R;
        const ridgeSag = onSide ? 2.2 * (1 - (cz / L) ** 2) : 0;
        return E + (TOP - E) * (1 - v) ** 1.25 - ridgeSag * (1 - v) ** 1.5;
      };
      const roofFn = (u, v) => {
        const st = stadium(u, R, L);
        const r = R * v;
        const scal = 0.35 * v ** 4 * Math.sin(Math.PI * (u * 36 % 1));
        const y = roofY(r, st.c[1], Math.abs(st.n[0]) > 0.999) - scal;
        return [st.c[0] + st.n[0] * r, y, st.c[1] + st.n[1] * r];
      };
      const NU = 144;
      const NV = 16;
      const shade = (g, base) => {
        const b = new Color(base);
        const c = new Color();
        return paint(g, (_x, y) => {
          const t = Math.max(0, Math.min(1, (y - E) / (TOP - E)));
          return c.copy(b).multiplyScalar(1.12 - 0.78 * t ** 0.7);
        });
      };
      k.bgGeo(merge([shade(surface(NU, NV, roofFn, { closedU: true, keep: (i) => Math.floor(i / 4) % 2 === 0 }), 12853810), shade(surface(NU, NV, roofFn, { closedU: true, keep: (i) => Math.floor(i / 4) % 2 === 1 }), 15917756)], true), white("matte", true));
      const val = (u, v) => {
        const st = stadium(u, R - 0.05, L);
        const yt = E - 0.35 * Math.sin(Math.PI * (u * 36 % 1)) + 0.02;
        const dep = 0.15 + 0.25 * Math.sin(Math.PI * (u * 72 % 1));
        return [st.c[0] + st.n[0] * (R - 0.05), yt - v * dep, st.c[1] + st.n[1] * (R - 0.05)];
      };
      putBg(surface(36 * 8, 1, val, { closedU: true }), GOLD, "satin", void 0, true);
      const wall = (y0, y1) => (u, v) => {
        const st = stadium(u, R, L);
        return [st.c[0] + st.n[0] * R, y1 + (y0 - y1) * v, st.c[1] + st.n[1] * R];
      };
      putBg(surface(NU, 1, wall(0, 1.6), { closedU: true }), NAVY, "matte", void 0, true);
      putBg(surface(NU, 1, wall(1.6, E - 0.3), { closedU: true, keep: (i) => Math.floor(i / 2) % 2 === 0 }), 11017255, "matte", void 0, true);
      putBg(surface(NU, 1, wall(1.6, E - 0.3), { closedU: true, keep: (i) => Math.floor(i / 2) % 2 === 1 }), 15259314, "matte", void 0, true);
      const quarter = [];
      for (let i = 0; i < 36; i++) {
        const st = stadium((i + 0.5) / 36, R - 0.25, L);
        quarter.push(new CylinderGeometry(0.06, 0.07, E + 0.1, 8).translate(st.c[0] + st.n[0] * (R - 0.25), (E + 0.1) / 2, st.c[1] + st.n[1] * (R - 0.25)));
      }
      putBg(merge(quarter, false), DARK, "metal");
      const eaveBulbs = [];
      for (let i = 0; i < 108; i++) {
        const st = stadium((i + 0.5) / 108, R - 0.12, L);
        eaveBulbs.push(new SphereGeometry(0.06, 5, 2).translate(st.c[0] + st.n[0] * (R - 0.12), E + 0.12, st.c[1] + st.n[1] * (R - 0.12)));
      }
      for (const s of [-1, 1]) {
        put(new CylinderGeometry(0.16, 0.22, TOP + 0.5, 14), 14212580, "metal", { p: [0, (TOP + 0.5) / 2, s * L] });
        for (let y = 1; y < TOP - 1; y += 1.6) put(new CylinderGeometry(0.23, 0.23, 0.12, 14), RED, "satin", { p: [0, y, s * L] });
        putBg(new CylinderGeometry(1.1, 1.1, 0.15, 24), GOLD, "metal", { p: [0, TOP - 0.2, s * L] });
      }
      for (const s of [-1, 1]) {
        k.solid([0.3, E, 2 * L], [s * (R - 0.3), E / 2, 0]);
        k.solid([2 * R, E, 0.3], [0, E / 2, s * (L + R - 0.3)]);
      }
      platform(k, put, PZ, H, 1, 0.62, { w: 1, d: 1.2, star: false });
      platform(k, put, -PZ, H, -1, -0.78, { w: 1.4, d: 1.4, star: true });
      put(rod([0, H + 0.015, WZ], [0, H + 0.015, -(PZ - 0.7)], 0.014, 0.014, 8), STEEL, "metal");
      for (const z of [WZ, -(PZ - 0.7)]) put(new CylinderGeometry(0.04, 0.04, 0.08, 8), DARK, "metal", { p: [0, H + 0.03, z] });
      const wire = [];
      for (let i = 0; i <= 12; i++) wire.push([0, H + 0.03, WZ - i / 12 * (WZ + PZ - 0.7)]);
      k.spotList("wire", wire);
      k.spot("start", wire[0]);
      k.spot("finish", [0, H, -PZ]);
      k.spot("work", [0, H + 0.03, 0]);
      k.spot("player", [0, H, PZ + 0.3], Math.PI);
      k.spot("ui", [-1.5, H + 1.55, PZ - 1.4]);
      k.asset("balancePole", { p: [0, H + 0.82, PZ + 0.66] });
      for (const x of [-0.45, 0.45]) put(rod([x, H + 1.05, PZ + 0.62], [x, H + 0.86, PZ + 0.66], 0.012, 0.012, 5), DARK, "metal");
      k.spot("pole", [0, H + 0.95, PZ + 0.66]);
      const NY = 1.9;
      const NX = 1.7;
      const NZ = 6;
      safetyNet(put, NX, NZ, NY, 0.45, 0.3, 0.022, 0.035);
      for (const x of [-NX, NX])
        for (const z of [-NZ, -NZ / 3, NZ / 3, NZ]) {
          put(rod([x * 1.08, 0, z], [x, NY, z], 0.03, 0.03, 6), 12962255, "metal");
          put(rod([x, NY, z], [x * 1.9, 0, z], 8e-3, 8e-3, 4), STEEL, "metal");
        }
      k.spot("net", [0, NY - 0.45, 0]);
      k.spot("ring", [0, 0.03, 0]);
      const DX = -4.3;
      const DZ = -2.3;
      drum(put, DX - 0.3, DZ - 0.45, 0.95, RED);
      drum(put, DX + 0.55, DZ + 0.2, 0.62, NAVY);
      drum(put, DX - 0.55, DZ + 0.75, 0.4, RED, 0.45);
      put(rbox(1.3, 0.12, 0.7, 0.03), 2766176, "satin", { p: [DX + 0.15, 0.09, DZ + 1.55], r: [0, 0.5, 0] });
      k.asset("ball", { p: [DX - 0.3, 0.99, DZ - 0.45] }, { variant: "beach" });
      k.asset("ball", { p: [DX + 0.55, 0.66, DZ + 0.2] }, { variant: "beach", seed: 4 });
      k.asset("ball", { p: [DX + 1.2, 0.03, DZ - 0.3] }, { variant: "beach", seed: 7 });
      for (const [x, z, a] of [[DX + 1.05, DZ + 0.75, 0.2], [DX + 1.15, DZ + 0.95, 0.35]])
        put(new CylinderGeometry(0.42, 0.42, 0.04, 28, 1, true), GOLD, "metal", { p: [x, 0.42, z], r: [0, 0, Math.PI / 2 - a] }, true);
      const cust = [2.2, 0.03, -1];
      const custYaw = k.yawTo([2.2, 0, -1], [0, 0, PZ]);
      k.spot("customer", cust, custYaw);
      ringmaster(k, put, cust, custYaw);
      put(new CylinderGeometry(0.4, 0.44, 0.03, 24), 9311778, "matte", { p: [cust[0], 0.035, cust[2]] });
      const RB = 8.6;
      const seatPts = grandstand(k, put, { L, RB, gapBack: 3.7, gapFront: 2.4 });
      const seated = [];
      const free = [];
      for (const sp of seatPts) {
        const fill = (sp.p[2] > L + 2 ? 0.4 : 0.62) * Math.min(1.3, k.density);
        if (k.chance(fill)) seated.push({ p: sp.p, ry: sp.ry });
        else free.push(sp.p);
      }
      k.spotList("seats", free);
      fillCrowd(k, seated, 0.13, 0.07);
      k.spot("backstage", [0, 0, BZ + 0.4]);
      k.spotList("queue", k.line([1.4, 0, BZ + 1.2], [0, 0, 0.9], 3));
      for (const s of [-1, 1]) {
        put(rbox(0.7, 5, 0.7, 0.05), NAVY, "satin", { p: [s * 3, 2.5, BZ] });
        put(rbox(0.82, 0.18, 0.82, 0.03), GOLD, "metal", { p: [s * 3, 0.09, BZ] });
        put(rbox(0.82, 0.18, 0.82, 0.03), GOLD, "metal", { p: [s * 3, 4.95, BZ] });
        put(new SphereGeometry(0.22, 12, 8), GOLD, "metal", { p: [s * 3, 5.25, BZ] });
      }
      put(rbox(6.8, 0.9, 0.5, 0.06), NAVY, "satin", { p: [0, 4.6, BZ] });
      k.asset("curtains", { p: [0, 0, BZ - 0.15], s: 0.95 }, { variant: "stage" });
      putBg(new BoxGeometry(6, 4.6, 0.1), 1707024, "matte", { p: [0, 2.3, BZ - 0.6] });
      labelPlate(k.b.at({ p: [0, 4.6, BZ + 0.27] }), { w: 3.4, h: 0.62, text: k.param("sign", "CIRCUS"), bg: "#a81c27", fg: "#ffd76a", plate: colorMat(GOLD, "metal"), t: 0.04, border: true });
      const signBulbs = [];
      for (let i = 0; i < 18; i++) {
        const x = -3.3 + i / 17 * 6.6;
        signBulbs.push(new SphereGeometry(0.05, 5, 2).translate(x, 5.09, BZ + 0.27), new SphereGeometry(0.05, 5, 2).translate(x, 4.12, BZ + 0.27));
      }
      for (let i = 0; i < 10; i++) for (const s of [-1, 1]) signBulbs.push(new SphereGeometry(0.05, 5, 2).translate(s * 3.36, 0.5 + i * 0.42, BZ + 0.36));
      const TY = 10.6;
      const TX = 2.6;
      const truss = [];
      const chord = (a, b) => {
        const alongZ = a[0] === b[0];
        for (const [dy, o] of [[0.18, 0], [-0.12, 0.17], [-0.12, -0.17]]) {
          const ox = alongZ ? o : 0;
          const oz = alongZ ? 0 : o;
          truss.push(rod([a[0] + ox, a[1] + dy, a[2] + oz], [b[0] + ox, b[1] + dy, b[2] + oz], 0.025, 0.025, 6));
        }
        const n = Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 0.6);
        for (let i = 0; i < n; i++) {
          const t0 = i / n;
          const t1 = (i + 1) / n;
          truss.push(rod([a[0] + (b[0] - a[0]) * t0, a[1] + 0.18, a[2] + (b[2] - a[2]) * t0], [a[0] + (b[0] - a[0]) * t1, a[1] - 0.12, a[2] + (b[2] - a[2]) * t1], 0.012, 0.012, 4));
        }
      };
      chord([-TX, TY, -L + 0.4], [-TX, TY, L - 0.4]);
      chord([TX, TY, -L + 0.4], [TX, TY, L - 0.4]);
      chord([-TX, TY, -L + 0.4], [TX, TY, -L + 0.4]);
      chord([-TX, TY, L - 0.4], [TX, TY, L - 0.4]);
      chord([-TX, TY, 0], [TX, TY, 0]);
      put(merge(truss, false), 2764083, "metal");
      for (const s of [-1, 1]) for (const sx of [-1, 1]) put(rod([sx * TX, TY + 0.18, s * (L - 0.4)], [0, TOP - 1.6, s * L], 0.01, 0.01, 4), STEEL, "metal");
      const cans = [];
      const lensA = [];
      const lensB = [];
      const parCan = (p, t, warm) => {
        const d = new Vector3(t[0] - p[0], t[1] - p[1], t[2] - p[2]).normalize();
        const a = [p[0] + d.x * 0.18, p[1] + d.y * 0.18, p[2] + d.z * 0.18];
        const b2 = [p[0] - d.x * 0.14, p[1] - d.y * 0.14, p[2] - d.z * 0.14];
        cans.push(rod(b2, a, 0.09, 0.11, 10), rod([p[0], TY - 0.12, p[2]], p, 0.012, 0.012, 4));
        (warm ? lensA : lensB).push(rod(a, [a[0] + d.x * 0.015, a[1] + d.y * 0.015, a[2] + d.z * 0.015], 0.1, 0.1, 10));
      };
      let ci = 0;
      for (const sx of [-1, 1])
        for (const z of [-6, -3.5, -1, 1.5, 4, 6.5]) parCan([sx * TX, TY - 0.45, z], [sx * 0.8, 0, z * 0.5], ci++ % 3 !== 2);
      put(merge(cans, false), DARK, "metal");
      k.geo(merge(lensA, false), colorMat(16773832, "glow"));
      k.geo(merge(lensB, false), colorMat(16738906, "glow"));
      const flags = [];
      const bulbs = [...curbBulbs, ...eaveBulbs, ...signBulbs];
      const cord = [];
      for (const end of [-1, 1]) {
        for (let i = 0; i < 9; i++) {
          const st = stadium((end < 0 ? 0 : 0.5) + (i + 0.5) / 9 * 0.5, R, L);
          const rim = [st.c[0] + st.n[0] * (R - 0.3), E - 0.35, st.c[1] + st.n[1] * (R - 0.3)];
          const pts = catenary([0, TOP - 3.2, end * L], rim, 1.4, 28);
          for (let j = 0; j < pts.length - 1; j++) cord.push(rod(pts[j], pts[j + 1], 8e-3, 8e-3, 3));
          for (let j = 1; j < pts.length - 1; j++) {
            const a = pts[j];
            const b = pts[j + 1];
            if (j % 2) flags.push(tri([a[0], a[1] - 0.01, a[2]], [b[0], b[1] - 0.01, b[2]], [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 0.42, (a[2] + b[2]) / 2], FLAGS[(j + i) % FLAGS.length]));
            else if (j % 4 === 0) bulbs.push(new SphereGeometry(0.055, 5, 2).translate(a[0], a[1] - 0.06, a[2]));
          }
        }
      }
      const HR = 7.3;
      const HY = 8.1;
      const NH = 96;
      const hoop = [];
      const hoopSt = [];
      for (let i = 0; i < NH; i++) {
        const st = stadium(i / NH, HR, L);
        hoopSt.push(st);
        hoop.push([st.c[0] + st.n[0] * HR, HY, st.c[1] + st.n[1] * HR]);
      }
      const hoopG = [];
      for (let i = 0; i < NH; i++) {
        const a = hoop[i];
        const b = hoop[(i + 1) % NH];
        hoopG.push(rod(a, b, 0.055, 0.055, 5), rod([a[0], a[1] - 0.32, a[2]], [b[0], b[1] - 0.32, b[2]], 0.03, 0.03, 4));
        if (i % 2 === 0) hoopG.push(rod(a, [a[0], a[1] - 0.32, a[2]], 0.02, 0.02, 4));
        bulbs.push(new SphereGeometry(0.075, 5, 2).translate(a[0], a[1] - 0.16, a[2]));
        const m = [(a[0] + b[0]) / 2, a[1] - 0.32 - 0.55, (a[2] + b[2]) / 2];
        flags.push(tri([a[0], a[1] - 0.33, a[2]], [b[0], b[1] - 0.33, b[2]], m, FLAGS[i % FLAGS.length]));
        if (i % 8 === 0) {
          const st = hoopSt[i];
          const yTop = roofY(HR, st.c[1], Math.abs(st.n[0]) > 0.999) - 0.1;
          cord.push(rod(a, [a[0], yTop, a[2]], 0.01, 0.01, 3));
        }
      }
      put(merge(hoopG, false), GOLD, "metal");
      const trap = (x, z, barY) => {
        const topY = roofY(Math.abs(x), z, true) - 0.15;
        for (const dx of [-0.38, 0.38]) cord.push(rod([x + dx, topY, z], [x + dx, barY, z], 0.012, 0.012, 3));
        put(rod([x - 0.42, barY, z], [x + 0.42, barY, z], 0.025, 0.025, 8), STEEL, "metal");
        for (const dx of [-0.2, 0.2]) put(rod([x + dx - 0.07, barY, z], [x + dx + 0.07, barY, z], 0.03, 0.03, 8), 16052714, "matte");
        put(new CylinderGeometry(0.12, 0.12, 0.05, 12), DARK, "metal", { p: [x, topY + 0.03, z] });
      };
      trap(-4.6, -3.2, 7.3);
      trap(4.6, 3, 7.7);
      trap(-4.6, 2.2, 7.9);
      const sx0 = 4.1;
      const sz0 = -4.1;
      const silkTop = roofY(sx0, sz0, true) - 0.2;
      for (const d of [-1, 1]) put(new BoxGeometry(0.16, silkTop - 0.1, 0.01).translate(0, (silkTop - 0.1) / 2 + 0.06, 0), 11538986, "satin", { p: [sx0 + d * 0.06, 0, sz0], r: [0, 0.6, d * 0.012] }, true);
      put(new CylinderGeometry(0.3, 0.4, 0.06, 14), 11538986, "satin", { p: [sx0, 0.06, sz0] });
      put(new CylinderGeometry(0.1, 0.1, 0.06, 10), DARK, "metal", { p: [sx0, silkTop, sz0] });
      k.bgGeo(merge(flags, true), doubleSided("vc.matte"));
      k.bgGeo(merge(cord, false), "rubber.black");
      k.geo(merge(bulbs, false), "glow.warm");
      k.asset("popcornBox", { p: [1.7, 0.47, RR + 0.2], ry: 0.3 });
      k.asset("barrel", { p: [4.4, 0, BZ + 1.2] }, { variant: "drum" });
      k.asset("crate", { p: [-4.3, 0, BZ + 0.2], ry: 0.4 }, { variant: "wood" });
      k.asset("ladder", { p: [4.1, 0, BZ + 0.5], ry: 0.2, rx: -0.12 }, { variant: "wood" });
      const cross = [0, H + 0.05, 3];
      const fromL = [-TX, TY - 0.3, 6.5];
      const fromR = [TX, TY - 0.3, 6.5];
      const toFloor = (from) => {
        const t = from[1] / (from[1] - cross[1]);
        return [from[0] + (cross[0] - from[0]) * t, 0.04, from[2] + (cross[2] - from[2]) * t];
      };
      const floorL = toFloor(fromL);
      const floorR = toFloor(fromR);
      parCan(fromL, cross, true);
      parCan(fromR, cross, true);
      k.spot("spotlight", fromL);
      beam(k, fromL, floorL, 0.12, 1.55, 16773584, 0.055);
      beam(k, fromR, floorR, 0.12, 1.55, 16770752, 0.055);
      const goalFrom = [TX, TY - 0.3, -1];
      beam(k, goalFrom, [0, H, -PZ], 0.12, 0.9, 16773584, 0.06, false);
      beam(k, [-TX, TY - 0.3, -3.5], [-1.4, 0.04, -4.4], 0.12, 1.3, 16736368, 0.045);
      beam(k, [TX, TY - 0.3, 1.5], [1.8, 0.04, 2], 0.12, 1.3, 6334719, 0.045);
      put(merge(cans.splice(0), false), DARK, "metal");
      k.geo(merge(lensA.splice(0), false), colorMat(16773832, "glow"));
      spotLight(k, fromL, floorL, 16773592, 420, 0.12, true);
      spotLight(k, fromR, floorR, 16770756, 380, 0.12);
      spotLight(k, goalFrom, [0, H, -PZ], 16773592, 200, 0.13);
      k.env({ sky: 5909034, horizon: 3808284, ground: 2758672, background: 1182220, fog: { color: 2758164, near: 18, far: 70 }, ibl: 0.3 });
      k.hemi(16769732, 11041368, 0.8);
      k.sun(16771276, 0.95, [0.35, 1, 0.55], { span: 18, target: [0, 2, -2] });
    }
  }
};
export {
  circusTent
};
