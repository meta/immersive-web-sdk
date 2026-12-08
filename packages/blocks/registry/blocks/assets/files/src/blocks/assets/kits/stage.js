/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  AdditiveBlending,
  BufferAttribute,
  BoxGeometry,
  Color,
  DataTexture,
  CylinderGeometry,
  DoubleSide,
  Euler,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshStandardMaterial,
  Matrix4,
  MeshBasicMaterial,
  PlaneGeometry,
  Quaternion,
  RGBAFormat,
  SRGBColorSpace,
  SphereGeometry,
  Vector3
} from "@iwsdk/core";
import { anchorPosition, makeAsset } from "../asset.js";
import { merge, paint, rbox, rod } from "../core.js";
import { instanceObject } from "../kit-ctx.js";
import { colorMat } from "../look.js";
import { stairs } from "../parts/arch.js";
import { cloth } from "../parts/cloth.js";
const PZ = 0.7;
function strut(a, b, r, seg = 3) {
  const A = new Vector3(...a);
  const Bv = new Vector3(...b);
  const dir = Bv.clone().sub(A);
  const g = new CylinderGeometry(r, r, dir.length(), seg, 1, true);
  g.deleteAttribute("uv");
  g.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), dir.normalize()));
  g.translate((A.x + Bv.x) / 2, (A.y + Bv.y) / 2, (A.z + Bv.z) / 2);
  return g;
}
function truss(k, a, b, s = 0.4, look = "metal.brushed") {
  const A = new Vector3(...a);
  const Bv = new Vector3(...b);
  const dir = Bv.clone().sub(A);
  const len = dir.length();
  dir.normalize();
  const up = Math.abs(dir.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
  const u = new Vector3().crossVectors(dir, up).normalize();
  const v = new Vector3().crossVectors(u, dir).normalize();
  const h = s / 2;
  const corners = [
    [-h, -h],
    [h, -h],
    [h, h],
    [-h, h]
  ];
  const pt = (t, cu, cv) => {
    const p = A.clone().addScaledVector(dir, t).addScaledVector(u, cu).addScaledVector(v, cv);
    return [p.x, p.y, p.z];
  };
  for (const [cu, cv] of corners) k.geo(strut(pt(0, cu, cv), pt(len, cu, cv), 0.024, 6), look);
  const bays = Math.max(1, Math.round(len / s));
  const step = len / bays;
  for (let i = 0; i < bays; i++) {
    for (let f = 0; f < 4; f++) {
      const [u0, v0] = corners[f];
      const [u1, v1] = corners[(f + 1) % 4];
      const t0 = i * step;
      const t1 = t0 + step;
      if (i % 2 === 0) k.geo(strut(pt(t0, u0, v0), pt(t1, u1, v1), 0.011), look);
      else k.geo(strut(pt(t0, u1, v1), pt(t1, u0, v0), 0.011), look);
    }
  }
}
function beamGeo(p, t, r0, r1, col, strength = 1) {
  const P = new Vector3(...p);
  const T = new Vector3(...t);
  const len = P.distanceTo(T);
  const g = new CylinderGeometry(r0, r1, len, 14, 4, true);
  g.deleteAttribute("uv");
  const pos = g.getAttribute("position");
  const c = new Color(col);
  const cols = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const f = Math.pow((pos.getY(i) + len / 2) / len, 1.8) * strength;
    cols[i * 3] = c.r * f;
    cols[i * 3 + 1] = c.g * f;
    cols[i * 3 + 2] = c.b * f;
  }
  g.setAttribute("color", new BufferAttribute(cols, 3));
  const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), P.clone().sub(T).normalize());
  const mid = P.clone().add(T).multiplyScalar(0.5);
  g.applyMatrix4(new Matrix4().compose(mid, q, new Vector3(1, 1, 1)));
  return g;
}
function fixture(k, p, t, lens) {
  const P = new Vector3(...p);
  const D = new Vector3(...t).sub(P).normalize();
  const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), D);
  const at = (d) => [P.x + D.x * d, P.y + D.y * d, P.z + D.z * d];
  k.geo(new CylinderGeometry(0.11, 0.14, 0.32, 10).applyQuaternion(q), "plastic.dark", { p: at(0.05) });
  k.geo(new CylinderGeometry(0.1, 0.1, 0.02, 10).applyQuaternion(q), colorMat(lens, "glow"), { p: at(0.215) });
  k.geo(rbox(0.3, 0.04, 0.06, 0.01), "metal.dark", { p: [p[0], p[1] + 0.18, p[2]] });
  k.geo(rod([p[0], p[1] + 0.18, p[2]], [p[0], p[1] + 0.32, p[2]], 0.02, 0.02, 5), "metal.dark");
}
const LED_TEX = /* @__PURE__ */ new Map();
function ledTexture(style = "synth") {
  const hit = LED_TEX.get(style);
  if (hit) return hit;
  const W = 384;
  const H = 216;
  const data = new Uint8Array(W * H * 4);
  const top = new Color(1312302);
  const mid = new Color(11545210);
  const hor = new Color(16752714);
  const sunHi = new Color(16769146);
  const sunLo = new Color(16727946);
  const ridge = new Color(2755402);
  const ground = new Color(787488);
  const grid = new Color(4190463);
  const hallMid = new Color(9051692);
  const hallHot = new Color(16757594);
  const hallGold = new Color(16769696);
  const c = new Color();
  const hy = 0.38;
  for (let j = 0; j < H; j++) {
    const y = 1 - (j + 0.5) / H;
    for (let i = 0; i < W; i++) {
      const x = (i + 0.5) / W;
      if (style === "hall") {
        const dx = (x - 0.5) * (W / H);
        const r = Math.hypot(dx, (y - 0.45) * 1.4);
        c.set(2754066).lerp(hallMid, Math.max(0, 1 - r * 1.2)).lerp(hallHot, Math.max(0, 0.5 - r) * 1.2);
        for (let l = 0; l < 5; l++) {
          const ly = 0.5 + (l - 2) * 0.035 + 0.12 * Math.sin(x * 5.5 + 0.6) * (0.6 + 0.4 * Math.sin(x * 2.1));
          if (Math.abs(y - ly) < 35e-4) c.lerp(hallGold, 0.85);
        }
        for (let n = 0; n < 9; n++) {
          const nx = 0.12 + n * 0.095;
          const ny = 0.5 + 0.12 * Math.sin(nx * 5.5 + 0.6) * (0.6 + 0.4 * Math.sin(nx * 2.1)) + (n * 37 % 5 - 2) * 0.035;
          if (Math.hypot((x - nx) * (W / H), (y - ny) * 1.3) < 0.016) c.copy(hallGold);
          if (Math.abs(x - nx - 0.012) < 25e-4 && y > ny && y < ny + 0.11) c.copy(hallGold);
        }
      } else if (y > hy) {
        const t2 = (y - hy) / (1 - hy);
        c.copy(hor).lerp(mid, Math.min(1, t2 * 2)).lerp(top, Math.max(0, t2 * 1.5 - 0.5));
        const dx = (x - 0.5) * (W / H);
        const dy = y - 0.6;
        const r = Math.hypot(dx, dy);
        const gap = y < 0.58 && (y - hy) * 40 % 1 < 0.35 + (0.58 - y) * 2;
        if (r < 0.26 && !gap) c.copy(sunLo).lerp(sunHi, Math.min(1, (y - 0.34) / 0.52));
        else if (r < 0.32) c.lerp(sunLo, (0.32 - r) * 4);
        const rh = hy + 0.05 + 0.05 * Math.abs(Math.sin(x * 9.3)) + 0.03 * Math.sin(x * 23 + 1) - (Math.abs(x - 0.5) < 0.22 ? 0.06 : 0);
        if (y < rh) c.copy(ridge).lerp(sunLo, Math.max(0, 0.12 - (rh - y)) * 1.5);
        if (t2 > 0.45 && Math.sin(i * 12.9898 + j * 78.233) * 43758.5453 % 1 > 0.995) c.setRGB(1, 1, 1);
      } else {
        const depth = (yy) => 0.5 / Math.max(4e-3, hy - yy);
        const z0 = depth(y);
        const z1 = depth(y - 1 / H);
        const gx = (xx) => (xx - 0.5) * 22 * z0 * 0.18;
        const t2 = (hy - y) / hy;
        c.copy(ground);
        const hLine = Math.floor(z0 * 2.2) !== Math.floor(z1 * 2.2);
        const vLine = Math.floor(gx(x)) !== Math.floor(gx(x + 1 / W));
        if (hLine || vLine) c.copy(grid).multiplyScalar(Math.min(1, 0.35 + t2 * 1.2));
        c.lerp(hor, Math.max(0, 0.15 - t2) * 3);
      }
      const k = (j * W + i) * 4;
      data[k] = Math.round(Math.min(1, c.r) * 255);
      data[k + 1] = Math.round(Math.min(1, c.g) * 255);
      data[k + 2] = Math.round(Math.min(1, c.b) * 255);
      data[k + 3] = 255;
    }
  }
  const t = new DataTexture(data, W, H, RGBAFormat);
  t.flipY = true;
  t.colorSpace = SRGBColorSpace;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  LED_TEX.set(style, t);
  return t;
}
function festoon(k, a, b, sag, bulbs) {
  const at = (t, drop = 0) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(t * Math.PI) * sag - drop, a[2] + (b[2] - a[2]) * t];
  const n = 12;
  for (let i = 0; i < n; i++) k.geo(strut(at(i / n), at((i + 1) / n), 0.014, 4), "metal.dark");
  for (let i = 1; i < bulbs; i++) k.geo(new SphereGeometry(0.045, 6, 4), "glow.warm", { p: at(i / bulbs, 0.06) });
}
function display(k, w, h, p, style = "synth") {
  const m = k.mesh("display", new PlaneGeometry(w, h), new MeshBasicMaterial({ map: ledTexture(style), toneMapped: false }), { p });
  m.castShadow = false;
}
function cab(k, p, w, h, d, ry = 0, rx = 0, woofers = 1, glow) {
  const q = new Quaternion().setFromEuler(new Euler(rx, ry, 0, "YXZ"));
  const off = (x, y, z) => {
    const v = new Vector3(x, y, z).applyQuaternion(q);
    return [p[0] + v.x, p[1] + v.y, p[2] + v.z];
  };
  k.geo(rbox(w, h, d, 0.02).applyQuaternion(q), "plastic.dark", { p: off(0, 0, 0) });
  k.geo(new BoxGeometry(w - 0.06, h - 0.06, 0.01).applyQuaternion(q), 3684418, { p: off(0, 0, d / 2 + 3e-3) });
  const r = Math.min(w / woofers, h) * 0.36;
  for (let i = 0; i < woofers; i++) {
    const x = (i - (woofers - 1) / 2) * (w / woofers);
    k.geo(new CylinderGeometry(r, r * 0.8, 0.03, 10).rotateX(Math.PI / 2).applyQuaternion(q), "rubber.black", { p: off(x, 0, d / 2 + 0.01) });
  }
  if (glow !== void 0) k.geo(new BoxGeometry(w - 0.1, 0.018, 0.01).applyQuaternion(q), colorMat(glow, "glow"), { p: off(0, -h / 2 + 0.035, d / 2 + 0.012) });
}
function lineArray(k, x, z, ry) {
  cab(k, [x, 0.3, z], 1.2, 0.6, 0.8, ry, 0, 2);
  cab(k, [x, 0.9, z], 1.2, 0.6, 0.8, ry, 0, 2);
  const fwd = new Vector3(0, 0, 1).applyAxisAngle(new Vector3(0, 1, 0), ry);
  let y = 1.25;
  let off = 0;
  for (let i = 0; i < 6; i++) {
    const tilt = -0.04 * i;
    cab(k, [x + fwd.x * off, y + 0.15, z + fwd.z * off], 1.1, 0.3, 0.55, ry, tilt, 2, i % 2 ? 4253951 : 16727976);
    y += 0.31;
    off -= 0.012 * i;
  }
  const q = new Quaternion().setFromEuler(new Euler(0, ry, 0));
  k.geo(rbox(1.2, 0.06, 0.6, 0.01).applyQuaternion(q), "metal.dark", { p: [x, y + 0.05, z] });
  k.geo(new BoxGeometry(1, 0.035, 0.01).applyQuaternion(q), colorMat(4253951, "glow"), { p: [x + fwd.x * 0.41, 1.17, z + fwd.z * 0.41] });
  k.geo(new BoxGeometry(1, 0.035, 0.01).applyQuaternion(q), colorMat(16727976, "glow"), { p: [x + fwd.x * 0.41, 0.03, z + fwd.z * 0.41] });
}
function flownArray(k, x, top, z, ry) {
  const q = new Quaternion().setFromEuler(new Euler(0, ry, 0));
  k.geo(rbox(1.15, 0.08, 0.5, 0.01).applyQuaternion(q), "metal.dark", { p: [x, top - 0.25, z] });
  for (const s of [-0.45, 0.45]) {
    const v = new Vector3(s, 0, 0).applyQuaternion(q);
    k.geo(strut([x + v.x, top + 0.05, z - 0.3 + v.z], [x + v.x, top - 0.25, z + v.z], 8e-3, 4), "metal.dark");
  }
  const fwd = new Vector3(0, 0, 1).applyQuaternion(q);
  let y = top - 0.45;
  let off = 0;
  for (let i = 0; i < 8; i++) {
    const tilt = 0.03 + 0.045 * i;
    cab(k, [x + fwd.x * off, y, z + fwd.z * off], 1.05, 0.3, 0.55, ry, tilt, 2, i % 2 ? 4253951 : 16727976);
    y -= 0.3;
    off -= 0.02 + 0.014 * i;
  }
}
function barrier(k, x, z) {
  k.geo(rod([x - 1, 0.3, z], [x + 1, 0.3, z], 0.022, 0.022, 5), "metal.brushed");
  for (let i = 0; i < 9; i++) {
    const bx = x - 0.8 + i * 0.2;
    k.geo(strut([bx, 0.3, z], [bx, 0.98, z], 9e-3, 4), "metal.brushed");
  }
  k.geo(rod([x - 1, 0.98, z], [x + 1, 0.98, z], 0.03, 0.03, 6), "metal.brushed");
  for (const s of [-0.98, 0.98]) k.geo(rod([x + s, 0, z], [x + s, 0.98, z], 0.025, 0.025, 6), "metal.brushed");
  k.geo(rbox(2, 0.03, 0.8, 8e-3), "metal.dark", { p: [x, 0.015, z + 0.42] });
  k.geo(rod([x - 0.9, 0.03, z + 0.8], [x - 0.9, 0.3, z], 0.02, 0.02, 5), "metal.brushed");
  k.geo(rod([x + 0.9, 0.03, z + 0.8], [x + 0.9, 0.3, z], 0.02, 0.02, 5), "metal.brushed");
}
function amp(k, p, glow) {
  cab(k, [p[0], p[1] + 0.38, p[2]], 0.76, 0.76, 0.36, 0, 0, 2);
  k.geo(rbox(0.76, 0.26, 0.3, 0.02), "plastic.dark", { p: [p[0], p[1] + 0.9, p[2] - 0.02] });
  k.geo(new BoxGeometry(0.6, 0.03, 0.01), colorMat(glow, "glow"), { p: [p[0], p[1] + 0.9, p[2] + 0.13] });
}
function skyline(k) {
  const win = colorMat(16767130, "glow");
  const win2 = colorMat(10475775, "glow");
  for (let i = 0; i < 64; i++) {
    const a = i / 64 * Math.PI * 2 + k.rnd() * 0.05;
    const r = 55 + k.rnd() * 10;
    const w = 5 + k.rnd() * 6;
    const h = 5 + Math.pow(k.rnd(), 2) * 16;
    const x = Math.sin(a) * r;
    const z = -Math.cos(a) * r;
    const ry = -a;
    k.bgGeo(new BoxGeometry(w, h, w * 0.8), k.pick([3159118, 2763848, 3420236]), { p: [x, h / 2 - 0.5, z], r: [0, ry, 0] });
    const fx = -Math.sin(a);
    const fz = Math.cos(a);
    const sx = Math.cos(a);
    const sz = Math.sin(a);
    const nWin = Math.floor(h / 2.5) * 2;
    for (let n = 0; n < nWin; n++) {
      if (k.chance(0.5)) continue;
      const wy = 1.5 + Math.floor(n / 2) * 2.5;
      const off = (k.rnd() - 0.5) * (w - 1.4);
      k.bgGeo(new BoxGeometry(1, 0.7, 0.05), k.chance(0.75) ? win : win2, { p: [x + fx * (w * 0.4 + 0.03) + sx * off, wy, z + fz * (w * 0.4 + 0.03) + sz * off], r: [0, ry, 0] });
    }
  }
}
function bakedAsset(k, id, name, pl, opts) {
  const src = buildAsset(k, id, opts);
  return src && bakeGroup(k, src, name, pl);
}
function buildAsset(k, id, opts) {
  try {
    const g = makeAsset(id, { theme: k.theme, ...opts });
    g.updateMatrixWorld(true);
    return g;
  } catch (error) {
    console.warn(`[kit ${k.id}] asset "${id}" failed:`, error.message);
    return void 0;
  }
}
function bakeGroup(k, src, name, pl) {
  src.updateMatrixWorld(true);
  const by = /* @__PURE__ */ new Map();
  src.traverse((o) => {
    const m = o;
    if (!m.isMesh || m.name === "hit") return;
    for (let q = m; q; q = q.parent) if (!q.visible) return;
    if (Array.isArray(m.material)) return;
    const g = m.geometry.clone().applyMatrix4(m.matrixWorld);
    const list = by.get(m.material);
    if (list) list.push(g);
    else by.set(m.material, [g]);
  });
  const out = new Group();
  out.name = name;
  for (const [mat, geos] of by) {
    const vcol = mat.vertexColors === true;
    const mesh = new Mesh(merge(geos.map((g) => vcol || !g.getAttribute("color") ? g : stripColor(g)), vcol), mat);
    mesh.castShadow = !mat.transparent;
    mesh.receiveShadow = true;
    out.add(mesh);
    for (const g of geos) g.dispose();
  }
  return k.add(out, pl);
}
function stripColor(g) {
  g.deleteAttribute("color");
  return g;
}
function localAnchor(src, name) {
  src.updateMatrixWorld(true);
  return anchorPosition(src, name) ?? void 0;
}
function band(k, singer, gtr, bass, seat, keys) {
  const person = (p, seed, pose, outfit, ry = 0, name = "performer") => {
    const src = buildAsset(k, "customer", { variant: "adult", seed, state: { pose }, params: { outfit } });
    if (src) bakeGroup(k, src, name, { p, ry });
  };
  person(singer, 7, "holdOut", "tee", 0, "performer:singer");
  person(gtr, 23, "holdOut", "tee", 0.25, "performer:guitar");
  person(bass, 41, "holdOut", "long", -0.3, "performer:bass");
  person(keys, 58, "holdOut", "tee", 0.3 + Math.PI, "performer:keys");
  const sling = (p, ry, variant) => {
    const src = buildAsset(k, "guitar", { variant });
    if (!src) return;
    const g = bakeGroup(k, src, "performer:instrument", { p: [0, 0, 0] });
    const q = new Quaternion().setFromEuler(new Euler(0, ry, 0));
    const off = new Vector3(-0.12, 0.62, 0.2).applyQuaternion(q);
    g.position.set(p[0] + off.x, p[1] + off.y, p[2] + off.z);
    g.rotation.set(-0.12, ry, -0.95, "YXZ");
  };
  sling(gtr, 0.25, "sunburst");
  sling(bass, -0.3, "bass");
  if (seat) {
    const src = buildAsset(k, "customer", { variant: "adult", seed: 77, state: { pose: "sit" }, params: { outfit: "tee" } });
    const sa = src && localAnchor(src, "seat");
    if (src) bakeGroup(k, src, "performer:drums", { p: sa ? [seat[0] - sa.x, seat[1] - sa.y, seat[2] - sa.z] : [seat[0], seat[1] - 0.45, seat[2]] });
  }
}
function fieldGeo(size, seed) {
  const n = 60;
  const g = new PlaneGeometry(size, size, n, n).rotateX(-Math.PI / 2);
  g.deleteAttribute("uv");
  const pos = g.getAttribute("position");
  const col = new Float32Array(pos.count * 3);
  const grass = new Color(3955242);
  const lush = new Color(2902562);
  const worn = new Color(6182968);
  const mud = new Color(4011302);
  const c = new Color();
  const ph = [seed * 0.37, seed * 0.71, seed * 1.13, seed * 1.9];
  const hash = (x, z) => {
    const v = Math.sin(x * 127.1 + z * 311.7 + seed) * 43758.5453;
    return v - Math.floor(v);
  };
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const n1 = Math.sin(x * 0.31 + ph[0]) * Math.sin(z * 0.27 + ph[1]) * 0.5 + 0.5;
    const n2 = Math.sin(x * 0.93 + z * 0.41 + ph[2]) * Math.sin(z * 1.07 - x * 0.37 + ph[3]) * 0.5 + 0.5;
    const dx = Math.max(0, Math.abs(x) - 8) / 5;
    const dz = Math.max(0, z < -4 ? -4 - z : z - 12) / 5;
    const tr = Math.max(0, 1 - Math.hypot(dx, dz));
    const wear = Math.min(1, tr * (0.55 + 0.6 * n2));
    c.copy(grass).lerp(lush, n1 * 0.7).lerp(worn, wear * 0.75).lerp(mud, Math.max(0, wear - 0.6) * 0.9 * n1);
    c.multiplyScalar(0.85 + hash(x, z) * 0.3);
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  g.setAttribute("color", new BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
function lowFigure(pose) {
  const vcBox = (w, h, d, p, col, rz = 0) => {
    const g = new BoxGeometry(w, h, d);
    g.deleteAttribute("uv");
    if (rz) g.rotateZ(rz);
    g.translate(p[0], p[1], p[2]);
    return paint(g, () => col);
  };
  const plain = (g) => {
    g.deleteAttribute("uv");
    return g;
  };
  const skinCol = 13146744;
  const pants = 2763832;
  const skinParts = [
    vcBox(0.12, 0.84, 0.14, [0.09, 0.42, 0], pants),
    vcBox(0.12, 0.84, 0.14, [-0.09, 0.42, 0], pants),
    paint(plain(new SphereGeometry(0.11, 6, 4)).translate(0, 1.58, 0), () => skinCol),
    paint(plain(new SphereGeometry(0.115, 6, 3, 0, Math.PI * 2, 0, 1.3)).translate(0, 1.6, -0.01), () => 2759700)
  ];
  const shirt = [plain(new CylinderGeometry(0.17, 0.15, 0.6, 6)).translate(0, 1.15, 0)];
  const arm = (s, up) => {
    if (up) {
      shirt.push(plain(new BoxGeometry(0.09, 0.32, 0.09)).rotateZ(s * 0.35).translate(s * 0.25, 1.55, 0));
      skinParts.push(vcBox(0.08, 0.3, 0.08, [s * 0.31, 1.83, 0.02], skinCol, s * 0.25));
    } else {
      shirt.push(plain(new BoxGeometry(0.09, 0.3, 0.09)).translate(s * 0.22, 1.27, 0));
      skinParts.push(vcBox(0.075, 0.3, 0.075, [s * 0.23, 0.98, 0.03], skinCol));
    }
  };
  arm(1, pose === "up" || pose === "one");
  arm(-1, pose === "up");
  const out = new Group();
  const a = new Mesh(merge(skinParts, true), new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 }));
  a.name = "skin";
  const b = new Mesh(merge(shirt, false), colorMat(16777215, "matte"));
  b.name = "shirt";
  out.add(a, b);
  return out;
}
const SHIRTS = [16727914, 4169983, 16765770, 6022010, 16053488, 2763571, 16747066, 10116095, 3197120, 13119562, 6978186, 16777215];
const SKINS = [16769736, 1578e4, 14197882, 11039050, 8014382, 16766128];
function varyInstances(k, g, opts) {
  if (!g) return;
  const ims = g.children.filter((o) => o.isInstancedMesh);
  if (!ims.length) return;
  const n = ims[0].count;
  const white = new Color(1, 1, 1);
  const per = Array.from({ length: n }, () => ({ w: k.range(0.92, 1.08), h: k.range(0.95, 1.05), c: new Color(k.pick(opts.tints)).lerp(white, 1 - k.range(opts.mix[0], opts.mix[1])) }));
  const m = new Matrix4();
  const s = new Matrix4();
  for (const im of ims) {
    const tint = !opts.only || im.name === opts.only;
    for (let i = 0; i < n; i++) {
      if (opts.scale !== false) {
        im.getMatrixAt(i, m);
        im.setMatrixAt(i, m.multiply(s.makeScale(per[i].w, per[i].h, per[i].w)));
      }
      if (tint) im.setColorAt(i, per[i].c);
    }
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
  }
}
function crowd(k, o) {
  const [px, , pz] = o.player;
  const near = [];
  const far = [];
  const pts = [];
  const all = [];
  const want = k.n(o.orch ? 9 : 64);
  const depth = o.orch ? 9 : 15;
  for (let tries = 0; pts.length < want && tries < 2500; tries++) {
    const z = o.rowStart + Math.pow(k.rnd(), 1.1) * depth;
    const spread = 4.6 + (z - o.rowStart) * 0.4;
    const x = (k.rnd() * 2 - 1) * spread;
    const ddx = x - px;
    const ddz = z - pz;
    if (Math.hypot(ddx, ddz) < 1.8) continue;
    if (ddz < 0 && Math.abs(ddx) < 0.9 - ddz * 0.95) continue;
    if (Math.abs(x) < 1.9 && z > 7 && z < 10.4) continue;
    if (pts.some((p) => Math.hypot(p[0] - x, p[2] - z) < 0.62)) continue;
    pts.push([x, 0, z]);
    const yaw = Math.PI - Math.atan2(x, z - o.zc) * 0.8 + (k.rnd() - 0.5) * 0.7;
    all.push({ pl: { p: [x, 0, z], ry: yaw }, d: Math.hypot(ddx, ddz) });
  }
  all.sort((a, b) => a.d - b.d);
  const cap = k.n(21);
  for (const a of all) (o.orch || a.d < 10 && near.length < cap ? near : far).push(a.pl);
  k.spotList("crowd", pts);
  const looks = o.orch ? [["audience", 31], ["audience", 38], ["audience", 45], ["audience", 52]] : [["spectator", 3], ["spectator", 8], ["dancer", 12], ["spectator", 17], ["spectator", 26], ["dancer", 4], ["spectator", 33], ["spectator", 40]];
  const groups = looks.map(() => []);
  near.forEach((pl, i) => groups[i % looks.length].push(pl));
  looks.forEach(([variant, seed], i) => {
    varyInstances(k, k.instances("crowdMember", groups[i], { variant, seed }), { tints: SHIRTS, mix: [0.15, 0.4], scale: true });
  });
  const poses = ["down", "up", "one"];
  poses.forEach((pose, j) => {
    const pls = far.filter((_, i) => i % 3 === j);
    if (!pls.length) return;
    const g = k.add(instanceObject(lowFigure(pose), pls, `crowd-far:${pose}`));
    varyInstances(k, g, { tints: SHIRTS, mix: [0.7, 0.95], only: "shirt" });
    varyInstances(k, g, { tints: SKINS, mix: [0.3, 0.6], only: "skin", scale: false });
  });
}
const stage = {
  stage: {
    desc: 'Open-air night concert: 13 m stage deck with a black skirt and LED lip, box-truss roof with moving-head fixtures and haze beams, giant LED backdrop screen (mesh "display"), side line arrays and PA stacks, band gear (drum riser, guitars, synth, mic stand) or a seated orchestra with a conductor podium, crowd barrier, instanced crowd, festoon-lit field with a front-of-house mixing tent, city skyline under a starry sky',
    tags: ["stage", "concert", "gig", "festival", "band", "karaoke", "music video", "screen", "orchestra", "conductor", "crowd", "speakers", "truss", "spotlights", "night", "outdoor"],
    theme: "casual",
    size: [18, 22],
    params: {
      mode: "'concert' (default: band gear, player in the front row facing the screen), 'karaoke' (mic stand right in front of the player, spots.mic = its head, work = the lyrics screen) or 'orchestra' (seated orchestra on the deck, player on the conductor podium at the stage front, seated audience behind)"
    },
    spots: {
      player: "concert / karaoke: front row behind the barrier; orchestra: on the conductor podium at the stage front",
      work: "concert: lead mic head on stage; karaoke: centre of the lyrics screen (the mic is spots.mic); orchestra: centre of the orchestra (head height)",
      customer: "lead performer feet at the stage mic (orchestra: concertmaster), facing the crowd",
      queue: "crowd slots near the front (feet), free for app NPCs",
      ui: "setlist / control panel spot to the right of the player at eye height",
      screen: 'centre of the LED backdrop screen (mesh "display", 10 x 5.6 m, faces +Z)',
      mic: "stage mic head (karaoke: the mic in front of the player)",
      deck: "stage deck centre (surface, 1.1 m)",
      performers: "band / soloist feet positions on the deck (list), facing +Z",
      sections: "orchestra section centres on the deck (list: strings, woodwind, brass, percussion), facing +Z",
      podium: "conductor podium standing point (orchestra mode on the deck, otherwise in front of the stage)",
      crowd: "audience feet positions (list) in the crowd area",
      lights: "moving-head fixture lens points on the roof truss (list)",
      speakers: "speaker stack fronts (list) for pumping cones / sound sources"
    },
    build(k) {
      const mode = k.param("mode", "concert");
      const orch = mode === "orchestra";
      const kara = mode === "karaoke";
      if (k.mr) {
        buildMr(k, mode);
        return;
      }
      const H = 1;
      const W = 13;
      const D = 6.5;
      const zf = -2.6;
      const zc = zf - D / 2;
      const zb = zf - D;
      k.sky(789296, 4858984, 657428);
      k.stars(k.n(700, 200), 140, { size: 1.6, minY: 0.12 });
      skyline(k);
      k.flatGround("vc.matte", 140, 140, fieldGeo(140, k.seed));
      k.geo(rbox(W, 0.08, D, 0.015), "wood.dark", { p: [0, H - 0.04, zc] });
      k.bgGeo(new BoxGeometry(W - 0.06, H - 0.08, D - 0.06), 1315864, { p: [0, (H - 0.08) / 2, zc] });
      cloth(k.b.at({ p: [0, H - 0.09, zf + 0.02] }), { w: W, h: H - 0.1, look: "fabric.dark", wave: 0.012, waves: W * 4, res: [Math.round(W * 12), 2] });
      k.geo(new BoxGeometry(W, 0.04, 0.03), colorMat(4253951, "glow"), { p: [0, H - 0.03, zf + 0.03] });
      k.geo(new BoxGeometry(W, 0.025, 0.02), colorMat(16727976, "glow"), { p: [0, 0.08, zf + 0.04] });
      for (let i = 0; i < 9; i++) {
        const x = (i - 4) * 1.35;
        k.geo(rbox(0.26, 0.12, 0.16, 0.02).rotateX(-0.5), "plastic.dark", { p: [x, H + 0.06, zf - 0.12] });
        k.geo(new BoxGeometry(0.2, 0.06, 0.01).rotateX(-0.5), colorMat(i % 2 ? 16765802 : 16740288, "glow"), { p: [x, H + 0.08, zf - 0.03] });
      }
      k.solid([W, H, D], [0, H / 2, zc]);
      stairs(k.b.at({ p: [W / 2 + 0.6, 0, zf - 1.2], r: [0, -Math.PI / 2, 0] }), { w: 1.1, steps: 6, rise: H / 6, run: 0.28, look: "metal.dark" });
      const TX = W / 2 + 0.6;
      const TH = 8.2;
      const zt0 = zf - 0.2;
      const zt1 = zb + 0.1;
      for (const x of [-TX, TX]) {
        for (const z of [zt0, zt1]) {
          truss(k, [x, 0, z], [x, TH, z], 0.45);
          k.geo(rbox(0.8, 0.03, 0.8, 0.01), "metal.dark", { p: [x, 0.015, z] });
        }
        truss(k, [x, TH, zt0], [x, TH, zt1], 0.45);
        k.bgGeo(new BoxGeometry(0.04, TH - 0.6, zt0 - zt1 - 0.5), 789520, { p: [x, (TH - 0.6) / 2 + 0.3, (zt0 + zt1) / 2] });
      }
      truss(k, [-TX, TH, zt0], [TX, TH, zt0], 0.45);
      truss(k, [-TX, TH, zt1], [TX, TH, zt1], 0.45);
      truss(k, [-TX, TH - 1.2, zf - 2.6], [TX, TH - 1.2, zf - 2.6], 0.35);
      k.bgGeo(new BoxGeometry(2 * TX + 1.2, 0.12, zt0 - zt1 + 1.4), 1052692, { p: [0, TH + 0.5, (zt0 + zt1) / 2], r: [0.05, 0, 0] });
      k.bgGeo(new BoxGeometry(2 * TX + 1.2, 0.6, 0.06), 1579038, { p: [0, TH + 0.25, zt0 + 0.72] });
      cloth(k.bg.at({ p: [0, TH - 0.3, zb + 0.2] }), { w: 2 * TX - 0.6, h: TH - 0.3, look: "fabric.dark", wave: 0.05, waves: 18, res: [64, 3] });
      const SW = 10;
      const SH = 5.6;
      const sy = H + 0.6 + SH / 2;
      const sz = zb + 0.55;
      k.geo(rbox(SW + 0.24, SH + 0.24, 0.16, 0.02), "plastic.dark", { p: [0, sy, sz - 0.09] });
      display(k, SW, SH, [0, sy, sz], orch ? "hall" : "synth");
      for (const s of [-1, 1]) k.geo(rbox(0.12, sy - SH / 2 - H, 0.12, 0.01), "metal.dark", { p: [s * (SW / 2 - 1), (sy - SH / 2 + H) / 2, sz - 0.2] });
      k.spot("screen", [0, sy, sz + 0.01]);
      const beamCols = orch ? [16767392, 16773336, 16760944, 16770744] : [16727976, 4253951, 16765802, 9067519];
      const beams = [];
      const lightPts = [];
      const nFix = 8;
      for (let i = 0; i < nFix; i++) {
        const x = (i - (nFix - 1) / 2) * 1.6;
        const p = [x, TH - 0.45, zt0];
        const t = [x * 0.35 + (i % 2 ? 1.5 : -1.5), H, zc + 0.6 - i % 3 * 0.8];
        const col = beamCols[i % beamCols.length];
        fixture(k, p, t, col);
        beams.push(beamGeo(p, t, 0.08, 0.7, col, orch ? 0.3 : 0.55));
        lightPts.push(p);
      }
      for (let i = 0; i < 6; i++) {
        const x = (i - 2.5) * 2.2;
        const p = [x, TH - 1.6, zf - 2.6];
        const t = [x * 1.8, 14, 25];
        const col = beamCols[(i + 1) % beamCols.length];
        fixture(k, p, t, col);
        beams.push(beamGeo(p, [p[0] + (t[0] - p[0]) * 0.55, p[1] + (t[1] - p[1]) * 0.55, p[2] + (t[2] - p[2]) * 0.55], 0.06, 1, col, 0.4));
        lightPts.push(p);
      }
      k.spotList("lights", lightPts);
      const beamMesh = k.mesh(
        "stage-beams",
        merge(beams, true),
        new MeshBasicMaterial({ vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false, opacity: 0.55 })
      );
      beamMesh.castShadow = false;
      beamMesh.receiveShadow = false;
      beamMesh.renderOrder = 5;
      const spk = [];
      for (const s of [-1, 1]) {
        const x = s * (TX + 0.9);
        lineArray(k, x, zf + 0.5, -s * 0.25);
        spk.push([x, 2.2, zf + 0.9]);
        flownArray(k, s * (SW / 2 + 0.35), TH - 1.4, zf - 2.3, -s * 0.22);
        spk.push([s * (SW / 2 + 0.35), TH - 2.8, zf - 2]);
      }
      if (!orch) k.instances("speakerStack", [{ p: [-1.6, H, zf - 0.45], ry: Math.PI }, { p: [1.6, H, zf - 0.45], ry: Math.PI }], { variant: "monitor" });
      k.spotList("speakers", spk);
      const deckPt = (x, z, lift = 0) => [x, H + lift, z];
      k.spot("deck", deckPt(0, zc));
      if (orch) {
        const secs = [
          { v: "strings", x: -3.4, z: zf - 2, ry: 0.5, lift: 0 },
          { v: "woodwind", x: -1.2, z: zf - 3.3, ry: 0.15, lift: 0.3 },
          { v: "brass", x: 1.2, z: zf - 3.3, ry: -0.15, lift: 0.3 },
          { v: "percussion", x: 3.4, z: zf - 2, ry: -0.5, lift: 0 }
        ];
        k.geo(rbox(5.4, 0.3, 2, 0.02), "wood.dark", { p: [0, H + 0.15, zf - 3.45] });
        k.geo(new BoxGeometry(5.4, 0.02, 0.02), colorMat(16765802, "glow"), { p: [0, H + 0.28, zf - 2.44] });
        const secPts = [];
        for (const s of secs) {
          bakedAsset(k, "orchestraSection", `section:${s.v}`, { p: deckPt(s.x, s.z, s.lift), ry: s.ry }, { variant: s.v, state: { pose: "play" } });
          secPts.push(deckPt(s.x, s.z, s.lift));
        }
        k.spotList("sections", secPts);
        k.spotList("performers", secPts);
        const pod = k.asset("conductorPodium", { p: deckPt(0, zf - 0.55) }, { variant: "podium" });
        pod?.updateMatrixWorld(true);
        const so = pod && anchorPosition(pod, "standOn");
        const podP = so ? [so.x, so.y, so.z] : deckPt(0, zf - 0.4, 0.22);
        k.spot("podium", podP);
        k.spot("player", [podP[0], podP[1], podP[2] + 0.05], Math.PI);
        k.spot("work", deckPt(0, zf - 2.9, 1.3));
        k.spot("mic", deckPt(0, zf - 0.9, 1.5));
        k.spot("customer", deckPt(-2.4, zf - 1.6), 0.4);
        k.spot("ui", deckPt(1.4, zf - 0.9, 1.6));
      } else {
        const mic = k.asset("microphone", { p: deckPt(0, zf - 0.9), ry: Math.PI }, { variant: "stage" });
        mic?.updateMatrixWorld(true);
        const mh = mic && anchorPosition(mic, "head");
        const micP = mh ? [mh.x, mh.y, mh.z] : deckPt(0, zf - 0.9, 1.5);
        const dx = 1.4;
        const dz = zb + 2.9;
        k.geo(rbox(3, 0.45, 2.4, 0.02), "paint.dark", { p: [dx, H + 0.225, dz] });
        k.geo(new BoxGeometry(3, 0.03, 0.02), colorMat(16727976, "glow"), { p: [dx, H + 0.4, dz + 1.21] });
        for (const s of [-1, 1]) k.geo(new BoxGeometry(0.02, 0.03, 2.4), colorMat(4253951, "glow"), { p: [dx + s * 1.51, H + 0.4, dz] });
        const kitSrc = buildAsset(k, "drumKit", { variant: "full" });
        const seatL = kitSrc && localAnchor(kitSrc, "seat");
        if (kitSrc) bakeGroup(k, kitSrc, "drumKit", { p: deckPt(dx, dz, 0.45) });
        const seat = seatL && new Vector3(dx + seatL.x, H + 0.45 + seatL.y, dz + seatL.z);
        const gtr = [[-2.7, zf - 1.7], [3.9, zf - 1.9]];
        for (let i = 0; i < 2; i++) {
          const [x, z] = gtr[i];
          amp(k, deckPt(x < 0 ? x - 0.4 : x + 0.4, zb + 1.5), x < 0 ? 16727976 : 4253951);
          if (i === 1) amp(k, deckPt(x + 1.25, zb + 1.5), 4253951);
        }
        const kx = -4.6;
        const kz = zf - 2.6;
        for (const s of [-1, 1]) k.geo(rod([kx - 0.35, H, kz + s * 0.25], [kx + 0.35, H + 0.82, kz - s * 0.25], 0.018, 0.018, 6), "metal.dark");
        const kq = new Quaternion().setFromEuler(new Euler(0, 0.3, 0));
        const kp = new Vector3(0, 0, 0);
        const kAt = (lx, ly, lz) => {
          kp.set(lx, 0, lz).applyQuaternion(kq);
          return deckPt(kx + kp.x, kz + kp.z, ly);
        };
        k.geo(rbox(1, 0.08, 0.32, 0.015).applyQuaternion(kq), "plastic.dark", { p: kAt(0, 0.86, 0) });
        k.geo(new BoxGeometry(0.9, 0.02, 0.14).applyQuaternion(kq), "plastic.white", { p: kAt(0, 0.905, 0.07) });
        k.geo(new BoxGeometry(0.2, 0.012, 0.03).applyQuaternion(kq), colorMat(16727976, "glow"), { p: kAt(-0.3, 0.905, -0.1) });
        k.geo(new BoxGeometry(0.16, 0.012, 0.03).applyQuaternion(kq), colorMat(4253951, "glow"), { p: kAt(0.25, 0.905, -0.1) });
        const singerP = deckPt(0, micP[2] - 0.32);
        const keysP = kAt(0, 0, -0.55);
        const drumP = seat ? [seat.x, H + 0.45, seat.z] : deckPt(dx, dz - 0.4, 0.45);
        const perf = [singerP, deckPt(gtr[0][0], gtr[0][1]), deckPt(gtr[1][0], gtr[1][1]), drumP, keysP];
        if (k.param("band", true)) {
          band(k, singerP, perf[1], perf[2], seat ? [seat.x, seat.y, seat.z] : void 0, keysP);
        }
        k.spot("mic", micP);
        k.spot("customer", singerP, 0);
        k.spotList("performers", perf);
        k.spotList("sections", [deckPt(-3.6, zf - 1.9), deckPt(-1.2, zf - 3), deckPt(1.2, zf - 3), deckPt(3.6, zf - 1.9)]);
        k.spot("podium", [0, 0, zf + 1.2]);
        k.spot("player", [0, 0, PZ], Math.PI);
        if (kara) {
          const km = k.asset("microphone", { p: [0, 0, PZ - 0.45] }, { variant: "stage" });
          km?.updateMatrixWorld(true);
          const kh = km && anchorPosition(km, "head");
          const kmp = kh ? [kh.x, kh.y, kh.z] : [0, 1.5, PZ - 0.5];
          k.spot("mic", kmp);
          k.spot("work", [0, sy, sz + 0.01]);
        } else k.spot("work", micP);
        k.spot("ui", [1.25, 1.45, PZ - 0.8]);
      }
      const barZ = zf + 1;
      for (let x = -6; x <= 6; x += 2) barrier(k, x, barZ);
      k.solid([14, 1.1, 0.3], [0, 0.55, barZ]);
      const playerP = orch ? [0, 0, 99] : [0, 0, PZ];
      crowd(k, { orch, rowStart: orch ? barZ + 1.6 : barZ + 0.55, player: playerP, zc });
      k.spotList("queue", orch ? [[-1.8, 0, barZ + 1], [1.8, 0, barZ + 1], [-2.6, 0, barZ + 1.6]] : [[-1.9, 0, PZ + 0.3], [2, 0, PZ + 0.5], [-2.6, 0, PZ + 1.2], [2.8, 0, PZ + 1.4]]);
      const fz = 8.6;
      for (const sx of [-1.5, 1.5]) for (const dz of [-1.2, 1.2]) k.geo(rod([sx, 0, fz + dz], [sx, 2.5, fz + dz], 0.03, 0.03, 6), "metal.brushed");
      k.geo(rbox(3.4, 0.08, 2.8, 0.02), "fabric.dark", { p: [0, 2.55, fz] });
      k.geo(rbox(3, 0.9, 0.7, 0.02), "plastic.dark", { p: [0, 0.45, fz - 0.6] });
      k.geo(rbox(2.2, 0.12, 0.6, 0.02).rotateX(-0.2), "plastic.grey", { p: [0, 0.96, fz - 0.6] });
      for (let i = 0; i < 16; i++) k.geo(new BoxGeometry(0.02, 0.012, 0.18), colorMat(i % 4 ? 6022010 : 16742954, "glow"), { p: [-0.9 + i * 0.12, 1.03, fz - 0.62], r: [-0.2, 0, 0] });
      k.solid([3.4, 2.6, 2.8], [0, 1.3, fz]);
      for (const z of [1.5, 5.5]) {
        for (const s of [-1, 1]) k.geo(rod([s * 7.6, 0, z], [s * 7.6, 4.2, z], 0.05, 0.04, 6), "wood.dark");
        festoon(k, [-7.6, 4.1, z], [7.6, 4.1, z], 0.9, 22);
      }
      for (const s of [-1, 1]) festoon(k, [s * 7.6, 4.1, 1.5], [s * 7.6, 4.1, 5.5], 0.5, 8);
      k.env({ sky: 789296, horizon: 4858984, ground: 1841688, background: 789296, fog: { color: 1708598, near: 22, far: 95 }, ibl: 0.35 });
      k.hemi(7370960, 3813408, 0.9);
      k.sun(12109055, 0.7, [0.3, 0.8, 0.7], { span: 14, target: [0, 0, -2] });
      k.lamp([0, TH - 1.4, zf + 1], orch ? 16766632 : 16736184, orch ? 12 : 14, 16, 1.4);
      k.lamp([0, H + 3.5, zb + 1.5], orch ? 16756848 : 5298431, 9, 12, 1.5);
      k.lamp([0, 5.5, PZ + 1], 16763040, 26, 18, 1.2);
    }
  }
};
function parBar(k, base, aim, cols) {
  const top = [base[0], base[1] + 0.32, base[2]];
  k.geo(rod(base, top, 0.015, 0.015, 6), "metal.dark");
  const dir = new Vector3(aim[0] - top[0], 0, aim[2] - top[2]).normalize();
  const side = new Vector3(-dir.z, 0, dir.x);
  k.geo(rod([top[0] - side.x * 0.24, top[1], top[2] - side.z * 0.24], [top[0] + side.x * 0.24, top[1], top[2] + side.z * 0.24], 0.018, 0.018, 6), "metal.dark");
  const out = [];
  for (const [i, f] of [-0.15, 0.15].entries()) {
    const p = [top[0] + side.x * f, top[1] - 0.09, top[2] + side.z * f];
    const D = new Vector3(aim[0] - p[0], aim[1] - p[1], aim[2] - p[2]).normalize();
    const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), D);
    k.geo(new CylinderGeometry(0.07, 0.08, 0.2, 10).applyQuaternion(q), "plastic.dark", { p });
    k.geo(rod([p[0], top[1] - 0.02, p[2]], p, 0.01, 0.01, 4), "metal.dark");
    const l = [p[0] + D.x * 0.105, p[1] + D.y * 0.105, p[2] + D.z * 0.105];
    k.geo(new CylinderGeometry(0.062, 0.062, 0.012, 10).applyQuaternion(q), colorMat(cols[i], "glow"), { p: l });
    out.push(l);
  }
  return out;
}
function buildMr(k, mode) {
  const rz = -1.2;
  const RH = 0.25;
  if (mode === "orchestra") {
    bakedAsset(k, "orchestraSection", "section:strings", { p: [-1.2, 0, rz - 0.4], ry: 0.3 }, { variant: "strings", state: { pose: "play" } });
    bakedAsset(k, "orchestraSection", "section:brass", { p: [1.2, 0, rz - 0.4], ry: -0.3 }, { variant: "brass", state: { pose: "play" } });
    const pod = k.asset("conductorPodium", { p: [0, 0, 0.9] }, { variant: "podium" });
    pod?.updateMatrixWorld(true);
    const so = pod && anchorPosition(pod, "standOn");
    const pp = so ? [so.x, so.y, so.z] : [0, 0.22, 1];
    k.spot("podium", pp);
    k.spot("player", [pp[0], pp[1], pp[2] + 0.05], Math.PI);
    k.spot("work", [0, 1.2, rz - 0.4]);
    k.spotList("sections", [[-1.2, 0, rz - 0.4], [1.2, 0, rz - 0.4]]);
    k.spotList("performers", [[-1.2, 0, rz - 0.4], [1.2, 0, rz - 0.4]]);
    k.spot("mic", [0, 1.5, rz]);
    k.spot("customer", [-1.2, 0, rz - 0.4], 0.3);
  } else {
    k.geo(rbox(2.8, RH, 1.8, 0.02), "paint.dark", { p: [0, RH / 2, rz] });
    k.geo(new BoxGeometry(2.8, 0.025, 0.02), colorMat(4253951, "glow"), { p: [0, RH - 0.02, rz + 0.91] });
    for (const s of [-1, 1]) k.geo(new BoxGeometry(0.02, 0.025, 1.8), colorMat(4253951, "glow"), { p: [s * 1.41, RH - 0.02, rz] });
    k.geo(new BoxGeometry(2.8, 0.025, 0.02), colorMat(16727976, "glow"), { p: [0, RH - 0.02, rz - 0.91] });
    k.geo(new BoxGeometry(2.8, 0.018, 0.02), colorMat(16727976, "glow"), { p: [0, 0.03, rz + 0.91] });
    const kara = mode === "karaoke";
    const mic = k.asset("microphone", { p: kara ? [0, 0, 0.95] : [0, RH, rz + 0.6], ry: kara ? 0 : Math.PI }, { variant: "stage" });
    mic?.updateMatrixWorld(true);
    const mh = mic && anchorPosition(mic, "head");
    const mp = mh ? [mh.x, mh.y, mh.z] : [0, 1.5, rz + 0.6];
    k.spot("mic", mp);
    k.spot("work", mp);
    k.spot("player", [0, 0, 1.6], Math.PI);
    for (const s of [-1, 1]) k.asset("speakerStack", { p: [s * 0.8, RH, rz + 0.62], ry: Math.PI }, { variant: "monitor" });
    k.spot("customer", [0, RH, rz + 0.3], 0);
    k.spotList("performers", [[0, RH, rz + 0.3], [-0.9, RH, rz - 0.2], [0.9, RH, rz - 0.2]]);
    k.spotList("sections", [[-0.8, RH, rz - 0.3], [0.8, RH, rz - 0.3]]);
    k.spot("podium", [0, 0, 0.9]);
  }
  const SW = 2.4;
  const SH = 1.35;
  const sy = 1.05 + SH / 2;
  const sz = rz - 1;
  k.geo(rbox(SW + 0.1, SH + 0.1, 0.08, 0.01), "plastic.dark", { p: [0, sy, sz - 0.05] });
  display(k, SW, SH, [0, sy, sz], mode === "orchestra" ? "hall" : "synth");
  for (const s of [-1, 1]) k.geo(rbox(0.06, sy - SH / 2, 0.06, 0.01), "metal.dark", { p: [s * (SW / 2 - 0.3), (sy - SH / 2) / 2, sz - 0.1] });
  k.geo(rbox(0.9, 0.03, 0.5, 0.01), "metal.dark", { p: [0, 0.015, sz - 0.1] });
  k.spot("screen", [0, sy, sz + 0.01]);
  if (mode === "karaoke") k.spot("work", [0, sy, sz + 0.01]);
  const spk = [];
  const lens = [];
  for (const s of [-1, 1]) {
    const sp = k.asset("speaker", { p: [s * 1.9, 0, rz + 0.2], ry: -s * 0.3 }, { variant: "pa" });
    sp?.updateMatrixWorld(true);
    const top = sp && anchorPosition(sp, "top");
    spk.push([s * 1.9, 1.6, rz + 0.3]);
    const tp = top ? [top.x, top.y, top.z] : [s * 1.9, 1.85, rz + 0.2];
    lens.push(...parBar(k, tp, [0, 1, rz], s < 0 ? [16727976, 4253951] : [4253951, 16765802]));
  }
  k.spotList("speakers", spk);
  k.spotList("lights", lens);
  k.spot("deck", [0, mode === "orchestra" ? 0 : RH, rz]);
  k.spotList("crowd", [[-1.4, 0, 1.4], [1.4, 0, 1.4]]);
  k.spotList("queue", [[-1.4, 0, 1.4], [1.4, 0, 1.4], [-1.8, 0, 2]]);
  k.spot("ui", [1, 1.4, 0.9]);
  k.hemi(15262975, 6312048, 1);
  k.sun(16773344, 1.6, [0.4, 1, 0.6], { span: 3 });
}
export {
  stage
};
