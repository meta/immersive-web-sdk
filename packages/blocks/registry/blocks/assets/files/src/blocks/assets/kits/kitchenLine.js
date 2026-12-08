/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Box3, BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, Group, IcosahedronGeometry, TorusGeometry, Vector3 } from "@iwsdk/core";
import { anchorPosition, makeAsset } from "../asset.js";
import { lathe, paint, rbox, rng } from "../core.js";
import { colorMat } from "../look.js";
const STEEL = "metal.brushed";
const STEEL_DARK = "metal.steel";
const GREEN = 3107669;
function kg(k, g, look, tf) {
  if (typeof look === "number") k.geo(paint(g, () => look), "vc.satin", tf);
  else k.geo(g, look, tf);
}
const _c = new Color();
function bake(k, obj) {
  obj.updateMatrixWorld(true);
  obj.traverse((o) => {
    const m = o;
    if (!m.isMesh || m.name === "hit" || m.isInstancedMesh) return;
    for (let p = m; p; p = p.parent) if (!p.visible) return;
    const mat = m.material;
    if (Array.isArray(m.material) || mat.map || mat.emissiveMap || mat.alphaMap) {
      const c = m.clone();
      m.matrixWorld.decompose(c.position, c.quaternion, c.scale);
      k.add(c);
      return;
    }
    const g = m.geometry.clone().applyMatrix4(m.matrixWorld);
    const plain = mat.metalness === 0 && !mat.transparent && mat.side === 0 && (!mat.emissive || mat.emissive.getHex() === 0 || mat.emissiveIntensity === 0);
    if (!plain) {
      k.b.add(g, mat);
      return;
    }
    const base = mat.color;
    const src = g.getAttribute("color");
    const n = g.getAttribute("position").count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      _c.copy(base);
      if (src && mat.vertexColors) _c.multiply(new Color(src.getX(i), src.getY(i), src.getZ(i)));
      col[i * 3] = _c.r;
      col[i * 3 + 1] = _c.g;
      col[i * 3 + 2] = _c.b;
    }
    g.setAttribute("color", new BufferAttribute(col, 3));
    k.geo(g, mat.flatShading ? "vc.flat" : mat.roughness >= 0.7 ? "vc.matte" : mat.roughness >= 0.4 ? "vc.satin" : "vc.gloss");
  });
}
function make(k, id, pl, opts = {}) {
  let a;
  try {
    a = makeAsset(id, { theme: k.theme, ...opts });
  } catch (error) {
    console.warn(`[kit ${k.id}] asset "${id}" failed:`, error.message);
    return void 0;
  }
  const g = new Group();
  g.add(a);
  g.position.set(pl.p[0], pl.p[1], pl.p[2]);
  g.rotation.set(pl.rx ?? 0, pl.ry ?? 0, 0, "YXZ");
  if (pl.s !== void 0) g.scale.setScalar(pl.s);
  g.updateMatrixWorld(true);
  return g;
}
function dress(k, id, places, opts = {}) {
  let first;
  for (const pl of places) {
    const g = make(k, id, pl, opts);
    if (!g) return first;
    bake(k, g);
    first ?? (first = g);
  }
  return first;
}
function hang(k, id, hooks, o = {}) {
  for (const h of hooks) {
    const g = make(k, id, { p: [0, 0, 0] }, { variant: o.variant });
    if (!g) return;
    const a = g.children[0];
    a.rotation.set(o.rx ?? 0, 0, o.rz ?? 0);
    g.rotation.y = o.ry ?? 0;
    g.updateMatrixWorld(true);
    const bb = new Box3().setFromObject(g);
    const c = bb.getCenter(new Vector3());
    g.position.set(h[0] - c.x, h[1] - bb.max.y, h[2] - c.z);
    bake(k, g);
  }
}
function tilePlane(w, h, tile, color, o) {
  const gap = o.gap ?? 5e-3;
  const raise = o.raise ?? 3e-3;
  const r = rng(o.seed ?? 5);
  const pos = [];
  const col = [];
  const idx = [];
  const c = new Color();
  const quad = (x0, y0, x1, y1, z, hex, shade) => {
    const b = pos.length / 3;
    pos.push(x0, y0, z, x1, y0, z, x1, y1, z, x0, y1, z);
    c.setHex(hex).multiplyScalar(shade);
    for (let i = 0; i < 4; i++) col.push(c.r, c.g, c.b);
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  quad(-w / 2, -h / 2, w / 2, h / 2, 0, o.grout, 1);
  const ny = Math.ceil(h / tile[1] - 1e-6);
  for (let iy = 0; iy < ny; iy++) {
    const y0 = -h / 2 + iy * tile[1];
    const y1 = Math.min(y0 + tile[1], h / 2);
    const off = o.stagger && iy % 2 ? tile[0] / 2 : 0;
    for (let ix = -1; ; ix++) {
      const x0 = -w / 2 + ix * tile[0] + off;
      if (x0 >= w / 2) break;
      const a = Math.max(x0, -w / 2);
      const b = Math.min(x0 + tile[0], w / 2);
      if (b - a < gap * 3) continue;
      quad(a + gap / 2, y0 + gap / 2, b - gap / 2, y1 - gap / 2, raise, color(ix, iy, r), 0.95 + r() * 0.08);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  const nor = new Float32Array(pos.length);
  for (let i = 2; i < nor.length; i += 3) nor[i] = 1;
  g.setAttribute("normal", new BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}
function steelCounter(k, x0, x1, zBack, o = {}) {
  const depth = o.depth ?? 0.7;
  const h = o.h ?? 0.9;
  const len = x1 - x0;
  const cx = (x0 + x1) / 2;
  const cz = zBack + depth / 2;
  const front = zBack + depth;
  kg(k, rbox(len, 0.04, depth + 0.03, 8e-3), STEEL, { p: [cx, h - 0.02, cz + (o.twoSided ? 0 : 0.015)] });
  if (o.upstand !== false) kg(k, new BoxGeometry(len, 0.1, 0.015), STEEL, { p: [cx, h + 0.05, zBack + 8e-3] });
  kg(k, new BoxGeometry(len - 0.01, h - 0.16, depth - 0.05), STEEL_DARK, { p: [cx, 0.12 + (h - 0.16) / 2, cz] });
  kg(k, new BoxGeometry(len - 0.04, 0.12, depth - 0.14), 2369066, { p: [cx, 0.06, cz] });
  const n = Math.max(1, Math.round(len / 0.6));
  const dw = len / n;
  for (const f of o.twoSided ? [1, -1] : [1]) {
    const fz = f > 0 ? front - 0.025 : zBack + 0.025;
    for (let i = 0; i < n; i++) {
      const x = x0 + dw * (i + 0.5);
      kg(k, new BoxGeometry(dw - 0.012, h - 0.2, 0.012), STEEL, { p: [x, 0.13 + (h - 0.2) / 2, fz] });
      kg(k, rbox(dw * 0.55, 0.014, 0.014, 4e-3), "metal.chrome", { p: [x, h - 0.15, fz + f * 0.025] });
    }
  }
}
function steelShelf(k, x0, x1, y, zBack, depth = 0.32) {
  const cx = (x0 + x1) / 2;
  kg(k, rbox(x1 - x0, 0.03, depth, 6e-3), STEEL, { p: [cx, y - 0.015, zBack + depth / 2] });
  kg(k, new BoxGeometry(x1 - x0, 0.05, 0.01), STEEL, { p: [cx, y + 5e-3, zBack + depth - 5e-3] });
  for (const x of [x0 + 0.12, x1 - 0.12]) kg(k, new BoxGeometry(0.02, 0.14, depth - 0.04), STEEL_DARK, { p: [x, y - 0.1, zBack + depth / 2 - 0.02] });
}
function swingDoors(k, x, z) {
  k.bgGeo(new BoxGeometry(1.56, 2.3, 0.04), 1842722, { p: [x, 1.15, z - 0.01] });
  for (const s of [-1, 1]) {
    const dx = x + s * 0.37;
    kg(k, rbox(0.72, 2.05, 0.05, 0.01), "paint.secondary", { p: [dx, 1.06, z - 0.05] });
    kg(k, new BoxGeometry(0.72, 0.3, 0.056), STEEL, { p: [dx, 0.2, z - 0.05] });
    kg(k, new CylinderGeometry(0.16, 0.16, 0.06, 20), "metal.chrome", { p: [dx, 1.5, z - 0.05], r: [Math.PI / 2, 0, 0] });
    kg(k, new CylinderGeometry(0.13, 0.13, 0.065, 20), colorMat(16767130, "glow"), { p: [dx, 1.5, z - 0.05], r: [Math.PI / 2, 0, 0] });
    kg(k, new BoxGeometry(0.03, 0.3, 0.02), "metal.chrome", { p: [x + s * 0.06, 1.1, z - 0.09] });
  }
  kg(k, rbox(1.66, 0.1, 0.1, 0.01), STEEL, { p: [x, 2.33, z - 0.05] });
}
function stockPot(k, p, r = 0.13, h = 0.24) {
  kg(k, lathe([[0, 0], [r - 0.01, 0], [r, 0.01], [r, h], [r + 8e-3, h + 6e-3], [r - 4e-3, h + 0.01]], 14), STEEL, { p });
  kg(k, lathe([[r + 4e-3, 0], [r * 0.5, 0.025], [0.02, 0.035], [0.02, 0.05], [0, 0.05]], 14), STEEL, { p: [p[0], p[1] + h + 4e-3, p[2]] });
  for (const s of [-1, 1]) kg(k, new BoxGeometry(0.05, 0.018, 0.03), STEEL_DARK, { p: [p[0] + s * (r + 0.02), p[1] + h - 0.04, p[2]] });
}
function tins(k, x0, n, y, z, seed) {
  const r = rng(seed);
  const lids = [12854044, 14723374, GREEN, 2838412, 3816512];
  for (let i = 0; i < n; i++) {
    const x = x0 + i * 0.095;
    const h = 0.1 + r() * 0.06;
    kg(k, new CylinderGeometry(0.036, 0.036, h, 8, 1, true), STEEL, { p: [x, y + h / 2, z] });
    kg(k, new CylinderGeometry(0.037, 0.037, h * 0.45, 8, 1, true), [15919832, 15260864, 16777215][Math.floor(r() * 3)], { p: [x, y + h * 0.5, z] });
    kg(k, new CylinderGeometry(0.038, 0.038, 0.016, 8), lids[Math.floor(r() * lids.length)], { p: [x, y + h + 8e-3, z] });
  }
}
function plateAt(k, p, rim = 3107669) {
  kg(k, lathe([[0, 0], [0.08, 0], [0.1, 8e-3], [0.135, 0.018], [0.13, 0.02], [0.095, 0.012], [0, 0.012]], 18), "ceramic.white", { p });
  kg(k, new CylinderGeometry(0.128, 0.128, 3e-3, 18, 1, true), rim, { p: [p[0], p[1] + 0.017, p[2]] });
}
function plateStack(k, p, n) {
  for (let i = 0; i < n; i++) kg(k, lathe([[0, 0], [0.09, 0], [0.135, 0.016], [0.128, 0.018], [0, 0.012]], 14), "ceramic.white", { p: [p[0], p[1] + i * 0.016, p[2]] });
}
function serviceBell(k, p) {
  kg(k, new CylinderGeometry(0.05, 0.055, 0.02, 16), 1447706, { p: [p[0], p[1] + 0.01, p[2]] });
  kg(k, lathe([[0.045, 0], [0.044, 0.012], [0.036, 0.034], [0.02, 0.048], [0, 0.052]], 16), "metal.chrome", { p: [p[0], p[1] + 0.02, p[2]] });
  kg(k, new CylinderGeometry(4e-3, 4e-3, 0.02, 6), "metal.chrome", { p: [p[0], p[1] + 0.08, p[2]] });
  kg(k, new CylinderGeometry(9e-3, 9e-3, 6e-3, 10), "metal.chrome", { p: [p[0], p[1] + 0.092, p[2]] });
}
function sinkUnit(k, x0, x1, zBack, bx, bw = 0.5) {
  const depth = 0.7;
  const h = 0.9;
  const bd = 0.42;
  const bz = zBack + 0.36;
  const cz = zBack + depth / 2;
  const front = zBack + depth;
  const bxa = bx - bw / 2;
  const bxb = bx + bw / 2;
  const top = (xa, xb, za, zb) => kg(k, new BoxGeometry(xb - xa, 0.04, zb - za), STEEL, { p: [(xa + xb) / 2, h - 0.02, (za + zb) / 2] });
  top(x0, bxa, zBack, front + 0.015);
  top(bxb, x1, zBack, front + 0.015);
  top(bxa, bxb, zBack, bz - bd / 2);
  top(bxa, bxb, bz + bd / 2, front + 0.015);
  kg(k, new BoxGeometry(x1 - x0, 0.1, 0.015), STEEL, { p: [(x0 + x1) / 2, h + 0.05, zBack + 8e-3] });
  const bh = 0.2;
  kg(k, new BoxGeometry(bw, 0.01, bd), STEEL_DARK, { p: [bx, h - bh, bz] });
  kg(k, new BoxGeometry(bw, bh, 0.01), STEEL_DARK, { p: [bx, h - bh / 2, bz - bd / 2 + 5e-3] });
  kg(k, new BoxGeometry(bw, bh, 0.01), STEEL_DARK, { p: [bx, h - bh / 2, bz + bd / 2 - 5e-3] });
  kg(k, new BoxGeometry(0.01, bh, bd), STEEL_DARK, { p: [bxa + 5e-3, h - bh / 2, bz] });
  kg(k, new BoxGeometry(0.01, bh, bd), STEEL_DARK, { p: [bxb - 5e-3, h - bh / 2, bz] });
  kg(k, new CylinderGeometry(0.025, 0.025, 0.012, 10), 2105894, { p: [bx, h - bh + 6e-3, bz] });
  const dx0 = bxa - x0 > x1 - bxb ? x0 + 0.06 : bxb + 0.06;
  const dx1 = bxa - x0 > x1 - bxb ? bxa - 0.06 : x1 - 0.06;
  if (dx1 - dx0 > 0.15) for (let x = dx0; x <= dx1; x += 0.04) kg(k, new BoxGeometry(0.012, 4e-3, 0.4), STEEL_DARK, { p: [x, h + 2e-3, bz] });
  kg(k, new BoxGeometry(x1 - x0 - 0.01, h - 0.16, depth - 0.05), STEEL_DARK, { p: [(x0 + x1) / 2, 0.12 + (h - 0.16) / 2, cz] });
  kg(k, new BoxGeometry(x1 - x0 - 0.04, 0.12, depth - 0.14), 2369066, { p: [(x0 + x1) / 2, 0.06, cz] });
  const n = Math.max(1, Math.round((x1 - x0) / 0.6));
  const dw = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    const x = x0 + dw * (i + 0.5);
    kg(k, new BoxGeometry(dw - 0.012, h - 0.2 - 0.04, 0.012), STEEL, { p: [x, 0.13 + (h - 0.24) / 2, front - 0.025] });
    kg(k, rbox(dw * 0.55, 0.014, 0.014, 4e-3), "metal.chrome", { p: [x, h - 0.19, front] });
  }
  const tz = zBack + 0.07;
  kg(k, new CylinderGeometry(0.022, 0.026, 0.05, 12), "metal.chrome", { p: [bx, h + 0.025, tz] });
  kg(k, new CylinderGeometry(0.012, 0.012, 0.3, 10), "metal.chrome", { p: [bx, h + 0.2, tz] });
  const neck = new TorusGeometry(0.1, 0.012, 8, 14, Math.PI);
  kg(k, neck, "metal.chrome", { p: [bx, h + 0.35, tz + 0.1], r: [0, Math.PI / 2, 0] });
  kg(k, new CylinderGeometry(0.014, 0.012, 0.06, 10), "metal.chrome", { p: [bx, h + 0.32, tz + 0.2] });
  for (const s of [-1, 1]) kg(k, rbox(0.06, 0.016, 0.02, 5e-3), "metal.chrome", { p: [bx + s * 0.06, h + 0.1, tz], r: [0, 0, s * 0.3] });
  return [bx, h - bh + 0.01, bz];
}
function prepTable(k, x, z, w, d, h = 0.9) {
  kg(k, rbox(w, 0.04, d, 8e-3), STEEL, { p: [x, h - 0.02, z] });
  kg(k, new BoxGeometry(w, 0.06, 0.012), STEEL, { p: [x, h - 0.05, z + d / 2 - 6e-3] });
  kg(k, new BoxGeometry(w - 0.08, 0.02, d - 0.08), STEEL_DARK, { p: [x, 0.22, z] });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) kg(k, new CylinderGeometry(0.02, 0.02, h - 0.04, 8), STEEL, { p: [x + sx * (w / 2 - 0.05), (h - 0.04) / 2, z + sz * (d / 2 - 0.05)] });
}
function underFridge(k, x, zBack, w = 0.6, h = 0.9) {
  const depth = 0.7;
  const front = zBack + depth;
  kg(k, rbox(w, 0.04, depth + 0.03, 8e-3), STEEL, { p: [x, h - 0.02, zBack + depth / 2 + 0.015] });
  kg(k, new BoxGeometry(w - 0.01, h - 0.16, depth - 0.04), STEEL_DARK, { p: [x, 0.12 + (h - 0.16) / 2, zBack + depth / 2] });
  kg(k, new BoxGeometry(w - 0.04, 0.12, depth - 0.14), 2369066, { p: [x, 0.06, zBack + depth / 2] });
  kg(k, rbox(w - 0.02, h - 0.2, 0.03, 0.01), STEEL, { p: [x, 0.13 + (h - 0.2) / 2, front - 0.01] });
  kg(k, new BoxGeometry(w - 0.12, h - 0.34, 4e-3), colorMat(12575999, "glow"), { p: [x, 0.2 + (h - 0.34) / 2, front + 4e-3] });
  const cols = [12854044, 14723374, 6199866, 15919832];
  for (let row = 0; row < 2; row++) {
    kg(k, new BoxGeometry(w - 0.14, 6e-3, 0.01), 9080468, { p: [x, 0.26 + row * 0.24, front + 8e-3] });
    for (let i = 0; i < 4; i++) kg(k, new BoxGeometry(0.08, 0.13, 8e-3), cols[(i + row) % 4], { p: [x - 0.17 + i * 0.113, 0.33 + row * 0.24, front + 8e-3] });
  }
  kg(k, rbox(0.025, h - 0.36, 0.03, 8e-3), "metal.chrome", { p: [x + w / 2 - 0.05, 0.13 + (h - 0.2) / 2, front + 0.03] });
  kg(k, new BoxGeometry(0.08, 0.025, 6e-3), colorMat(7012250, "glow"), { p: [x - w / 2 + 0.1, h - 0.1, front + 6e-3] });
}
function ticketRail(k, x, y, zFront, len, n, seed) {
  kg(k, rbox(len, 0.05, 0.035, 6e-3), STEEL, { p: [x, y, zFront + 0.018] });
  kg(k, new BoxGeometry(len - 0.02, 0.012, 0.01), 2105894, { p: [x, y - 5e-3, zFront - 2e-3] });
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const tx = x - len / 2 + len * ((i + 0.5) / n) + (r() - 0.5) * 0.06;
    const tilt = (r() - 0.5) * 0.08;
    k.asset("orderTicket", { p: [tx, y - 0.075, zFront - 6e-3], rx: -Math.PI / 2 + tilt }, { variant: "ticket", seed: seed + i });
    kg(k, new BoxGeometry(0.078, 0.122, 2e-3), 16052710, { p: [tx, y - 0.075 - 0.061 + 0.061, zFront - 3e-3], r: [tilt, 0, 0] });
  }
}
function saucepan(k, p, ry, sauce) {
  const r = 0.09;
  kg(k, lathe([[0, 0], [r - 8e-3, 0], [r, 8e-3], [r, 0.09], [r + 6e-3, 0.095], [r - 4e-3, 0.096], [r - 6e-3, 0.01], [0, 0.01]], 16), STEEL, { p });
  kg(k, new CylinderGeometry(r - 7e-3, r - 7e-3, 6e-3, 16), sauce, { p: [p[0], p[1] + 0.07, p[2]] });
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  kg(k, rbox(0.2, 0.018, 0.03, 6e-3), "rubber.black", { p: [p[0] + c * (r + 0.11), p[1] + 0.085, p[2] - s * (r + 0.11)], r: [0, ry, 0.12] });
}
function bowl(k, p, r = 0.13, fill = 15785128) {
  kg(k, lathe([[0.05, 0], [r * 0.7, 0.03], [r, 0.1], [r + 8e-3, 0.104], [r - 4e-3, 0.104], [r * 0.68, 0.034], [0.04, 6e-3]], 18), STEEL, { p });
  kg(k, new CylinderGeometry(r * 0.86, r * 0.86, 4e-3, 18), fill, { p: [p[0], p[1] + 0.07, p[2]] });
}
function tomato(k, p, r = 0.036) {
  kg(k, new IcosahedronGeometry(r, 1).scale(1, 0.82, 1), 14168606, { p: [p[0], p[1] + r * 0.8, p[2]] });
  kg(k, new CylinderGeometry(r * 0.45, r * 0.2, 8e-3, 5), 4160042, { p: [p[0], p[1] + r * 1.62, p[2]] });
}
function burger(k, p) {
  const [x, y, z] = p;
  kg(k, new CylinderGeometry(0.058, 0.055, 0.022, 14), 14195282, { p: [x, y + 0.011, z] });
  kg(k, new CylinderGeometry(0.064, 0.064, 8e-3, 9), 5941306, { p: [x, y + 0.026, z] });
  kg(k, new CylinderGeometry(0.06, 0.058, 0.022, 14), 5911072, { p: [x, y + 0.041, z] });
  kg(k, new BoxGeometry(0.1, 5e-3, 0.1), 15906352, { p: [x, y + 0.054, z], r: [0, 0.4, 0] });
  kg(k, new CylinderGeometry(0.05, 0.05, 8e-3, 12), 14168606, { p: [x, y + 0.06, z] });
  kg(k, lathe([[0.06, 0], [0.062, 0.012], [0.05, 0.035], [0.028, 0.048], [0, 0.052]], 14), 13666880, { p: [x, y + 0.064, z] });
}
function crate(k, p, ry, produce, seed) {
  const r = rng(seed);
  const W = 0.5;
  const D = 0.34;
  const Hc = 0.26;
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  const at = (x, y, z) => [p[0] + x * c + z * s, p[1] + y, p[2] - x * s + z * c];
  for (let i = 0; i < 3; i++) {
    const y = 0.04 + i * 0.09;
    kg(k, new BoxGeometry(W, 0.06, 0.014), "wood.light", { p: at(0, y, D / 2 - 7e-3), r: [0, ry, 0] });
    kg(k, new BoxGeometry(W, 0.06, 0.014), "wood.light", { p: at(0, y, -D / 2 + 7e-3), r: [0, ry, 0] });
    kg(k, new BoxGeometry(0.014, 0.06, D), "wood.light", { p: at(W / 2 - 7e-3, y, 0), r: [0, ry, 0] });
    kg(k, new BoxGeometry(0.014, 0.06, D), "wood.light", { p: at(-W / 2 + 7e-3, y, 0), r: [0, ry, 0] });
  }
  kg(k, new BoxGeometry(W - 0.02, 0.012, D - 0.02), "wood.mid", { p: at(0, 0.01, 0), r: [0, ry, 0] });
  for (let i = 0; i < 10; i++) {
    const rr = 0.045 + r() * 0.015;
    kg(k, new IcosahedronGeometry(rr, 1), produce[Math.floor(r() * produce.length)], { p: at((r() - 0.5) * (W - 0.1), Hc - 0.04 + r() * 0.05, (r() - 0.5) * (D - 0.1)) });
  }
}
function bottles(k, ps) {
  const glass = [6978090, 3824176, 9067040];
  ps.forEach((p, i) => {
    kg(k, lathe([[0, 0], [0.032, 0], [0.034, 0.01], [0.034, 0.17], [0.014, 0.22], [0.012, 0.26], [0, 0.26]], 10), glass[i % 3], { p });
    kg(k, new CylinderGeometry(0.035, 0.035, 0.06, 10), 15919832, { p: [p[0], p[1] + 0.09, p[2]] });
    kg(k, new CylinderGeometry(0.014, 0.014, 0.025, 8), 2105894, { p: [p[0], p[1] + 0.27, p[2]] });
  });
}
function sack(k, x, z, ry, label) {
  kg(k, rbox(0.4, 0.55, 0.28, 0.12), 15129796, { p: [x, 0.27, z], r: [0, ry, 0.04] });
  kg(k, rbox(0.3, 0.1, 0.12, 0.04), 14208176, { p: [x, 0.58, z], r: [0, ry, 0] });
  kg(k, new BoxGeometry(0.24, 0.12, 0.286), label, { p: [x, 0.3, z], r: [0, ry, 0.04] });
}
const kitchenLine = {
  kitchenLine: {
    desc: "Restaurant line kitchen: stainless counter run with sink, two gas ranges under an extraction hood, deck oven, double fridge, utensil rail, knife strip and hanging pans, spice shelves, a steel prep table, a heated pass with heat lamps, plate stacks, bell and an order-ticket rail behind the chef, swing doors to the dining room, red quarry-tile floor and white subway tiles",
    tags: ["kitchen", "restaurant", "cooking", "chef", "recipe", "stove", "oven", "pizza", "pancake", "burger", "diner", "line", "rush", "fire safety", "indoor"],
    theme: "casual",
    size: [8, 6],
    spots: {
      player: "chef standing at the line, facing the prep counter",
      work: "prep counter top in front of the player (cutting board, 0.9 m)",
      customer: "waiter / customer on the far side of the pass (behind the player)",
      queue: "line from the pass towards the swing doors",
      ui: "eye height left of the prep counter",
      stove: "front-left burner of the main range (pan / pot goes here)",
      pan: "frying pan surface on the range (pancakes, eggs)",
      oven: "deck oven door (pizzas, bakes)",
      fridge: "standing point in front of the fridge",
      sink: "sink basin",
      pass: "heated pass shelf behind the player (finished plates go here)",
      orderRail: "order ticket rail above the pass, chef side",
      shelf: "ingredient shelf points above the prep counter (list)",
      extinguisher: "fire extinguisher on the wall right of the line",
      fire: "where a pan fire starts (front burner of the second range)"
    },
    build(k) {
      const { w, d, mr } = k;
      const H = 3;
      const back = -d / 2;
      const H0 = 0.9;
      if (!mr) {
        const fohZ = 0.9;
        const quarry = [10766383, 10108969, 11555642, 9386790];
        const kitchenFloor = tilePlane(w, fohZ - back, [0.3, 0.3], (_x, _y, r) => quarry[Math.floor(r() * 4)], { grout: 5913132, gap: 8e-3, seed: k.seed });
        kitchenFloor.rotateX(-Math.PI / 2).translate(0, -3e-3, (back + fohZ) / 2);
        const fohFloor = tilePlane(w, d / 2 - fohZ, [0.3, 0.3], (x, y) => (x + y) % 2 ? 15262938 : 2303274, { grout: 7828847, gap: 4e-3, seed: k.seed + 1 });
        fohFloor.rotateX(-Math.PI / 2).translate(0, -3e-3, (fohZ + d / 2) / 2);
        const floorGeo = new BufferGeometry();
        {
          const parts = [kitchenFloor, fohFloor];
          const n = parts.reduce((s, g) => s + g.getAttribute("position").count, 0);
          const pos = new Float32Array(n * 3);
          const nor = new Float32Array(n * 3);
          const col = new Float32Array(n * 3);
          const idx = [];
          let o = 0;
          for (const g of parts) {
            pos.set(g.getAttribute("position").array, o * 3);
            nor.set(g.getAttribute("normal").array, o * 3);
            col.set(g.getAttribute("color").array, o * 3);
            for (const i of g.getIndex().array) idx.push(i + o);
            o += g.getAttribute("position").count;
          }
          floorGeo.setAttribute("position", new BufferAttribute(pos, 3));
          floorGeo.setAttribute("normal", new BufferAttribute(nor, 3));
          floorGeo.setAttribute("color", new BufferAttribute(col, 3));
          floorGeo.setIndex(idx);
        }
        k.shell({ h: H, wall: 15328472, floor: "vc.satin", floorGeo, ceiling: colorMat(14210252, "lit"), skirting: 3816512 });
        const white = [16052972, 15592161, 16316402];
        const tilesFor = (len) => tilePlane(len, 2.1, [0.2, 0.1], (_x, _y, r) => white[Math.floor(r() * 3)], { grout: 11841702, gap: 6e-3, stagger: true, seed: k.seed + 11 }).translate(0, 1.05, 0);
        k.bgGeo(tilesFor(w), "vc.satin", { p: [0, 0, back + 2e-3] });
        k.bgGeo(tilesFor(d).rotateY(Math.PI / 2), "vc.satin", { p: [-w / 2 + 2e-3, 0, 0] });
        k.bgGeo(tilesFor(d).rotateY(-Math.PI / 2), "vc.satin", { p: [w / 2 - 2e-3, 0, 0] });
        k.bgGeo(new BoxGeometry(w, 0.07, 0.02), GREEN, { p: [0, 2.135, back + 0.01] });
        k.bgGeo(new BoxGeometry(0.02, 0.07, d), GREEN, { p: [-w / 2 + 0.01, 2.135, 0] });
        k.bgGeo(new BoxGeometry(0.02, 0.07, d), GREEN, { p: [w / 2 - 0.01, 2.135, 0] });
        for (const z of [-1.7, 0.5, 2.2]) for (const x of [-2.4, 0, 2.4]) {
          k.bgGeo(new BoxGeometry(1.2, 0.04, 0.3), 13619926, { p: [x, H - 0.02, z] });
          k.bgGeo(new BoxGeometry(1.1, 0.02, 0.22), colorMat(16774886, "glow"), { p: [x, H - 0.045, z] });
        }
        swingDoors(k, 2.4, d / 2);
      }
      const r1 = mr ? 0.85 : 0.75;
      const r2 = 1.55;
      const prep1 = r1 - 0.39;
      const prep0 = mr ? -0.35 : -1.75;
      const sink0 = mr ? -0.85 : -2.95;
      const wx = mr ? 0.05 : -0.45;
      if (!mr) {
        k.asset("fridge", { p: [-3.46, 0, back + 0.42] }, { variant: "double" });
        k.spot("fridge", [-3.46, 0, back + 1.25]);
      } else {
        underFridge(k, sink0 - 0.31, back);
        k.spot("fridge", [sink0 - 0.31, 0, back + 0.95]);
      }
      const basin = sinkUnit(k, sink0, prep0, back, mr ? (sink0 + prep0) / 2 : sink0 + 0.55, mr ? 0.36 : 0.5);
      k.spot("sink", [basin[0], H0 - 0.04, basin[2]]);
      steelCounter(k, prep0, prep1, back);
      k.spot("work", [wx, H0, back + 0.45]);
      const range1 = k.asset("stove", { p: [r1, 0, back + 0.4] }, { variant: "range", state: { lit: 1 } });
      range1?.updateMatrixWorld(true);
      const b0 = range1 && anchorPosition(range1, "burner0");
      const b1 = range1 && anchorPosition(range1, "burner1");
      const stoveP = b0 ? [b0.x, b0.y, b0.z] : [r1 - 0.18, 0.92, back + 0.55];
      k.spot("stove", stoveP);
      k.asset("fryingPan", { p: stoveP, ry: 0.5 }, { variant: "pan" });
      k.asset("pancake", { p: [stoveP[0], stoveP[1] + 0.02, stoveP[2]] }, { variant: "single", state: { cooked: 0.5 } });
      k.spot("pan", [stoveP[0], stoveP[1] + 0.03, stoveP[2]]);
      if (b1) saucepan(k, [b1.x, b1.y, b1.z], -0.6, 12075050);
      if (!mr) {
        const range2 = dress(k, "stove", [{ p: [r2, 0, back + 0.4] }], { variant: "range" });
        const f0 = range2 && anchorPosition(range2, "burner0");
        const f3 = range2 && anchorPosition(range2, "burner3");
        k.spot("fire", f0 ? [f0.x, f0.y, f0.z] : [r2 - 0.18, 0.92, back + 0.55]);
        if (f3) stockPot(k, [f3.x, f3.y, f3.z]);
        const oven = dress(k, "stove", [{ p: [2.95, 0, back + 0.45] }], { variant: "deckOven" });
        const od = oven && anchorPosition(oven, "door");
        k.spot("oven", od ? [od.x, od.y, od.z] : [2.95, 1, back + 0.9]);
        const hx = (r1 + r2) / 2;
        const hl = 1.9;
        kg(k, rbox(hl, 0.45, 1, 0.02), STEEL, { p: [hx, 2.25, back + 0.5] });
        kg(k, new BoxGeometry(hl - 0.08, 0.03, 0.9), 3882564, { p: [hx, 2.02, back + 0.48] });
        kg(k, new BoxGeometry(hl - 0.3, 0.025, 0.05), colorMat(16771e3, "glow"), { p: [hx, 2.005, back + 0.88] });
        for (let i = 0; i < 6; i++) kg(k, new BoxGeometry(0.24, 0.012, 0.7), 9080468, { p: [hx - 0.7 + i * 0.28, 2.04, back + 0.45] });
        k.bgGeo(new BoxGeometry(0.6, H - 2.47, 0.5), STEEL, { p: [hx, (H + 2.47) / 2, back + 0.3] });
      } else {
        k.spot("fire", [stoveP[0] + 0.3, stoveP[1], stoveP[2] - 0.25]);
        k.spot("oven", [r1, 0.45, back + 0.82]);
      }
      k.asset("cuttingBoard", { p: [wx, H0, back + 0.45] }, { variant: "wood" });
      k.asset("kitchenKnife", { p: [wx + 0.31, H0 + 0.012, back + 0.48], rx: -Math.PI / 2, ry: 0.25 }, { variant: "chef" });
      tomato(k, [wx - 0.3, H0, back + 0.38]);
      tomato(k, [wx - 0.29, H0, back + 0.5]);
      tomato(k, [wx - 0.37, H0, back + 0.45], 0.032);
      dress(k, "ingredientBin", [{ p: [wx + 0.02, H0, back + 0.14] }], { variant: "rail" });
      if (!mr) {
        for (const [ox, oz] of [[-0.62, 0.4], [-0.7, 0.5], [-0.58, 0.55]]) {
          kg(k, new IcosahedronGeometry(0.038, 1).scale(1, 0.9, 1), 13146714, { p: [wx + ox, H0 + 0.034, back + oz] });
          kg(k, new CylinderGeometry(3e-3, 8e-3, 0.025, 5), 9071162, { p: [wx + ox, H0 + 0.075, back + oz] });
        }
        bowl(k, [wx + 0.58, H0, back + 0.5]);
      }
      const shelfPts = [];
      if (!mr) {
        const s0 = -2.2;
        const s1 = -0.38;
        const y1 = 1.36;
        const y2 = 1.74;
        steelShelf(k, s0, s1, y1, back);
        steelShelf(k, s0, s1, y2, back);
        for (const y of [y1, y2]) for (let i = 0; i < 4; i++) shelfPts.push([s0 + 0.2 + i * (s1 - s0 - 0.4) / 3, y, back + 0.17]);
        tins(k, s0 + 0.2, 9, y1, back + 0.16, k.seed + 3);
        bottles(k, [[s1 - 0.4, y1, back + 0.15], [s1 - 0.3, y1, back + 0.18], [s1 - 0.2, y1, back + 0.14]]);
        stockPot(k, [s0 + 0.3, y2, back + 0.17], 0.14, 0.26);
        stockPot(k, [s0 + 0.65, y2, back + 0.17], 0.11, 0.18);
        plateStack(k, [s0 + 1.05, y2, back + 0.17], 6);
        for (let i = 0; i < 4; i++) kg(k, lathe([[0.04, 0], [0.09, 0.07], [0.085, 0.07], [0.035, 5e-3]], 14), "ceramic.white", { p: [s0 + 1.42, y2 + i * 0.03, back + 0.17] });
        const ry0 = 1.26;
        const ux0 = s0 + 0.25;
        const ux1 = s0 + 1;
        kg(k, new CylinderGeometry(8e-3, 8e-3, ux1 - ux0, 8), "metal.chrome", { p: [(ux0 + ux1) / 2, ry0, back + 0.05], r: [0, 0, Math.PI / 2] });
        for (const x of [ux0, ux1]) kg(k, new BoxGeometry(0.015, 0.015, 0.05), "metal.chrome", { p: [x, ry0, back + 0.025] });
        const hk = (x) => [x, ry0 - 5e-3, back + 0.05];
        hang(k, "ladle", [hk(ux0 + 0.12), hk(ux0 + 0.58)], { variant: "sauceSpoon", rz: Math.PI });
        hang(k, "spatula", [hk(ux0 + 0.3), hk(ux0 + 0.42)], { variant: "turner", rz: Math.PI });
        kg(k, rbox(0.52, 0.05, 0.02, 5e-3), 2105894, { p: [s1 - 0.44, 1.245, back + 0.012] });
        hang(k, "kitchenKnife", [[s1 - 0.62, 1.275, back + 0.03], [s1 - 0.51, 1.275, back + 0.03], [s1 - 0.4, 1.275, back + 0.03]], { variant: "chef", rz: Math.PI });
        hang(k, "kitchenKnife", [[s1 - 0.27, 1.275, back + 0.03]], { variant: "cleaver", rz: Math.PI });
        const px0 = -0.32;
        const px1 = 0.62;
        const py = 1.78;
        kg(k, new CylinderGeometry(0.012, 0.012, px1 - px0, 10), "metal.copper", { p: [(px0 + px1) / 2, py, back + 0.1], r: [0, 0, Math.PI / 2] });
        for (const x of [px0 + 0.05, px1 - 0.05]) kg(k, new BoxGeometry(0.02, 0.02, 0.1), "metal.copper", { p: [x, py, back + 0.05] });
        hang(k, "fryingPan", [[px0 + 0.2, py, back + 0.11], [px0 + 0.55, py, back + 0.11]], { variant: "pan", rz: Math.PI / 2, ry: Math.PI / 2 });
        hang(k, "whisk", [[px1 - 0.12, py - 5e-3, back + 0.1]], { rz: Math.PI });
      } else {
        shelfPts.push([prep0 + 0.08, H0, back + 0.2], [prep0 + 0.22, H0, back + 0.2]);
      }
      k.spotList("shelf", shelfPts);
      if (!mr) {
        const pz0 = 0.15;
        const pd = 0.75;
        const px0 = -1.3;
        const px1 = 1.3;
        const pcx = (px0 + px1) / 2;
        const pcz = pz0 + pd / 2;
        steelCounter(k, px0, px1, pz0, { depth: pd, upstand: false, twoSided: true });
        k.solid([px1 - px0, H0, pd], [pcx, H0 / 2, pcz]);
        k.spot("pass", [-0.2, H0, pcz]);
        const gy = 1.55;
        for (const x of [px0 + 0.08, px1 - 0.08]) {
          kg(k, new CylinderGeometry(0.022, 0.022, 1.88 - H0, 10), "metal.chrome", { p: [x, (H0 + 1.88) / 2, pcz - 0.05] });
          kg(k, new CylinderGeometry(0.06, 0.06, 0.01, 12), "metal.chrome", { p: [x, H0 + 5e-3, pcz - 0.05] });
        }
        kg(k, rbox(px1 - px0 - 0.1, 0.07, 0.26, 0.01), STEEL, { p: [pcx, gy, pcz] });
        kg(k, new BoxGeometry(px1 - px0 - 0.3, 0.012, 0.16), colorMat(16742954, "glow"), { p: [pcx, gy - 0.038, pcz] });
        const bulbs = [];
        for (let i = 0; i < 6; i++) bulbs.push([px0 + 0.3 + i * (px1 - px0 - 0.6) / 5, gy - 0.06, pcz]);
        for (const bp of bulbs) {
          kg(k, lathe([[0.06, 0], [0.065, 0.02], [0.03, 0.05], [0, 0.05]], 12), STEEL_DARK, { p: [bp[0], bp[1] + 5e-3, bp[2]] });
          kg(k, new IcosahedronGeometry(0.035, 1).scale(1, 0.6, 1), colorMat(16734750, "glow"), { p: bp });
        }
        kg(k, new CylinderGeometry(0.012, 0.012, px1 - px0 - 0.16, 8), "metal.chrome", { p: [pcx, 1.86, pcz - 0.05], r: [0, 0, Math.PI / 2] });
        const railZ = pcz - 0.18;
        ticketRail(k, -0.2, 1.8, railZ, 1.2, 4, k.seed + 21);
        for (const x of [-0.75, 0.35]) kg(k, new BoxGeometry(0.02, 0.06, 0.13), STEEL, { p: [x, 1.83, pcz - 0.12] });
        k.spot("orderRail", [-0.2, 1.8, railZ]);
        plateAt(k, [-0.75, H0, pcz - 0.02]);
        plateAt(k, [-0.2, H0, pcz + 0.02], 12854044);
        plateAt(k, [0.4, H0, pcz - 0.02]);
        burger(k, [-0.75, H0 + 0.012, pcz - 0.02]);
        dress(k, "pancake", [{ p: [-0.2, H0 + 0.02, pcz + 0.02] }], { variant: "stack", state: { cooked: 0.5 } });
        dress(k, "pizza", [{ p: [0.4, H0 + 0.02, pcz - 0.02], ry: 0.4 }], { variant: "pepperoni", state: { baked: 1 } });
        plateStack(k, [px0 + 0.25, H0, pcz - 0.12], 9);
        plateStack(k, [px0 + 0.25, H0, pcz + 0.18], 6);
        plateStack(k, [px1 - 0.28, H0, pcz + 0.1], 8);
        serviceBell(k, [0.85, H0, pcz + 0.2]);
        k.spot("customer", [-0.3, 0, pz0 + pd + 0.55], Math.PI);
        k.spotList("queue", [[0.75, 0, 1.75], [1.45, 0, 2.1], [2.15, 0, 2.4]]);
      }
      if (!mr) {
        const rx = w / 2;
        const lx = -w / 2;
        dress(k, "shelf", [{ p: [rx - 0.2, 0, -0.85], ry: -Math.PI / 2 }], { variant: "rack", seed: k.seed + 4, slots: { back: STEEL } });
        crate(k, [rx - 0.25, 0, 0.3], Math.PI / 2, [6199866, 8171592, 4882480], k.seed + 1);
        crate(k, [rx - 0.25, 0.27, 0.3], Math.PI / 2 + 0.08, [13121566, 14699046, 11545112], k.seed + 2);
        crate(k, [rx - 0.25, 0, 0.75], Math.PI / 2 - 0.05, [14721072, 13666848, 11565632], k.seed + 3);
        k.asset("fireExtinguisher", { p: [rx - 0.12, 0.5, -1.95], ry: -Math.PI / 2 }, { variant: "co2" });
        kg(k, new BoxGeometry(0.05, 0.06, 0.18), 2105894, { p: [rx - 0.03, 0.55, -1.95] });
        kg(k, new BoxGeometry(0.01, 0.2, 0.2), 12854044, { p: [rx - 5e-3, 1.25, -1.95] });
        k.spot("extinguisher", [rx - 0.15, 0.75, -1.95]);
        kg(k, rbox(0.05, 0.3, 0.26, 0.01), 12854044, { p: [rx - 0.03, 1.55, -1.5] });
        kg(k, new BoxGeometry(0.052, 0.06, 0.2), 15921906, { p: [rx - 0.03, 1.6, -1.5] });
        kg(k, new BoxGeometry(0.04, 0.04, 0.03), 2105894, { p: [rx - 0.03, 1.38, -1.5] });
        dress(k, "wallClock", [{ p: [rx - 0.01, 2.3, -0.85], ry: -Math.PI / 2 }], { variant: "kitchen" });
        dress(k, "shelf", [{ p: [lx + 0.2, 0, -0.75], ry: Math.PI / 2 }], { variant: "rack", seed: k.seed + 9, slots: { back: STEEL } });
        sack(k, lx + 0.3, 0.45, 0.2, GREEN);
        sack(k, lx + 0.32, 0.9, -0.3, 12854044);
        const tx = -2;
        const tz = 0;
        prepTable(k, tx, tz, 1.1, 0.7);
        k.solid([1.1, H0, 0.7], [tx, H0 / 2, tz]);
        kg(k, rbox(0.46, 0.02, 0.33, 6e-3), STEEL_DARK, { p: [tx - 0.25, H0 + 0.01, tz - 0.05] });
        for (let i = 0; i < 6; i++) kg(k, new IcosahedronGeometry(0.045, 1).scale(1, 0.55, 1), 15786688, { p: [tx - 0.4 + i % 3 * 0.14, H0 + 0.04, tz - 0.12 + Math.floor(i / 3) * 0.14] });
        bowl(k, [tx + 0.2, H0, tz - 0.05], 0.15, 15255696);
        kg(k, rbox(0.3, 0.012, 0.2, 4e-3), "wood.light", { p: [tx + 0.32, H0 + 6e-3, tz + 0.2] });
        kg(k, new CylinderGeometry(0.03, 0.03, 0.4, 10), "wood.light", { p: [tx - 0.15, H0 + 0.03, tz + 0.22], r: [0, 0, Math.PI / 2] });
        sack(k, tx - 0.25, tz, 0.4, 14723374);
        kg(k, lathe([[0, 0], [0.19, 0], [0.2, 0.02], [0.2, 0.62], [0, 0.62]], 16), STEEL, { p: [-2.95, 0, 0.1] });
        kg(k, lathe([[0.205, 0], [0.205, 0.03], [0.15, 0.06], [0, 0.065]], 16), STEEL_DARK, { p: [-2.95, 0.62, 0.1] });
        kg(k, new BoxGeometry(0.14, 0.02, 0.06), 2105894, { p: [-2.95, 0.02, 0.32] });
        kg(k, rbox(0.9, 0.65, 0.03, 0.01), "wood.dark", { p: [0.9, 1.55, d / 2 - 0.015] });
        kg(k, new BoxGeometry(0.82, 0.57, 0.01), 2502699, { p: [0.9, 1.55, d / 2 - 0.032] });
        for (let i = 0; i < 5; i++) kg(k, new BoxGeometry(0.3 + i * 37 % 30 / 100, 0.018, 4e-3), 15262936, { p: [0.85, 1.74 - i * 0.08, d / 2 - 0.038] });
        k.spot("ui", [-1.45, 1.6, back + 1]);
      }
      k.spot("player", [wx + 0.15, 0, back + (mr ? 1.15 : 1.6)], Math.PI);
      if (mr) {
        const q0 = r1 + 0.4;
        const q1 = q0 + 0.6;
        const qc = (q0 + q1) / 2;
        steelCounter(k, q0, q1, back);
        for (const x of [q0 + 0.05, q1 - 0.05]) kg(k, new CylinderGeometry(0.018, 0.018, 1.55 - H0, 10), "metal.chrome", { p: [x, (H0 + 1.55) / 2, back + 0.1] });
        kg(k, rbox(0.6, 0.06, 0.24, 0.01), STEEL, { p: [qc, 1.55, back + 0.2] });
        kg(k, new BoxGeometry(0.48, 0.01, 0.14), colorMat(16742954, "glow"), { p: [qc, 1.517, back + 0.2] });
        ticketRail(k, qc, 1.47, back + 0.34, 0.56, 3, k.seed + 31);
        k.spot("orderRail", [qc, 1.47, back + 0.34]);
        plateAt(k, [qc, H0, back + 0.42], 12854044);
        dress(k, "pancake", [{ p: [qc, H0 + 0.02, back + 0.42] }], { variant: "stack", state: { cooked: 0.5 } });
        plateStack(k, [q1 - 0.12, H0, back + 0.15], 5);
        serviceBell(k, [q0 + 0.1, H0, back + 0.58]);
        k.spot("pass", [qc, H0, back + 0.42]);
        k.asset("fireExtinguisher", { p: [sink0 - 0.75, 0, back + 0.35] }, { variant: "co2" });
        k.spot("extinguisher", [sink0 - 0.75, 0.3, back + 0.35]);
        k.spot("customer", [qc + 0.15, 0, back + 1.25], Math.PI);
        k.spotList("queue", [[qc + 0.75, 0, back + 1.5], [qc + 1.3, 0, back + 1.75]]);
        k.spot("ui", [sink0 + 0.1, 1.4, back + 0.6]);
        k.hemi(16774372, 6969930, 1);
        k.sun(16773340, 1.5, [0.3, 1, 0.6], { span: 2.5 });
        return;
      }
      k.env({ sky: 16774372, horizon: 15787734, ground: 6961706, background: 1842464, fog: null, ibl: 0.5 });
      k.hemi(16774890, 11048064, 0.75);
      k.sun(16773856, 1.3, [0.35, 1, 0.55], { span: 5 });
      k.lamp([(r1 + r2) / 2, 1.9, back + 0.6], 16767392, 3, 4, 1.6);
      k.lamp([-0.2, H0 + 0.75, 0.52], 16751184, 2.5, 3, 1.8);
    }
  }
};
export {
  kitchenLine
};
