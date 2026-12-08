/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BoxGeometry, BufferAttribute, BufferGeometry, CircleGeometry, Color, ConeGeometry, CylinderGeometry, IcosahedronGeometry, OctahedronGeometry, PlaneGeometry, SphereGeometry, TorusGeometry, Vector3 } from "@iwsdk/core";
import { anchorPosition } from "../asset.js";
import { box, lathe, merge, noise3, paint, rbox, rod, xf } from "../core.js";
import { tileFloor } from "../kit-ctx.js";
import { colorMat, doubleSided } from "../look.js";
const TOP = 0.9;
function potGeo(r, h, seg = 12) {
  return lathe([[0, 0], [r * 0.68, 0], [r * 0.72, h * 0.04], [r * 0.9, h * 0.78], [r * 1.02, h * 0.8], [r * 1.04, h], [r * 0.92, h], [r * 0.9, h * 0.86], [r * 0.6, h * 0.12], [0, h * 0.12]], seg);
}
function smallPot(k, p, r = 0.075, h = 0.13, seg = 12) {
  k.geo(potGeo(r, h, seg), "ceramic.terracotta", { p });
  k.geo(new CylinderGeometry(r * 0.88, r * 0.88, 0.01, seg, 1, true), "soil", { p: [p[0], p[1] + h * 0.84, p[2]] });
  return [p[0], p[1] + h * 0.85, p[2]];
}
function seedling(k, p, s, seed) {
  const hgt = 0.05 * s;
  k.geo(rod(p, [p[0], p[1] + hgt, p[2]], 3e-3, 2e-3, 4), "foliage.light");
  const n = 2 + seed % 3;
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2 + seed;
    const leaf = xf(new OctahedronGeometry(0.018 * s, 0), { s: [1, 0.25, 0.55] });
    k.geo(leaf, i % 2 ? "foliage.leaf" : "foliage.light", { p: [p[0] + Math.cos(a) * 0.016 * s, p[1] + hgt * (0.75 + 0.1 * i), p[2] + Math.sin(a) * 0.016 * s], r: [0, -a, 0.35] });
  }
}
function seedPacket(k, p, ry, col) {
  k.geo(rbox(0.08, 0.12, 0.012, 2e-3), colorMat(col, "satin"), { p: [p[0], p[1] + 0.058, p[2]], r: [-0.25, ry, 0] });
  k.geo(rbox(0.07, 0.03, 2e-3), "paper.white", { p: [p[0], p[1] + 0.085, p[2] + 8e-3], r: [-0.25, ry, 0] });
}
function pottingBench(k, x, z, len = 1.7) {
  const hw = len / 2 - 0.05;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.geo(rbox(0.07, TOP - 0.035, 0.07, 8e-3), "wood.mid", { p: [x + sx * hw, (TOP - 0.035) / 2, z + sz * 0.25] });
  for (let i = 0; i < 6; i++) k.geo(rbox(len, 0.035, 0.092, 6e-3), i % 2 ? "wood.light" : "wood.raw", { p: [x, TOP - 0.0175, z - 0.25 + i * 0.1] });
  for (const sz of [-1, 1]) k.geo(rbox(len - 0.04, 0.09, 0.025, 6e-3), "wood.mid", { p: [x, TOP - 0.08, z + sz * 0.29] });
  for (let i = 0; i < 4; i++) k.geo(rbox(len - 0.1, 0.025, 0.11, 5e-3), "wood.raw", { p: [x, 0.22, z - 0.19 + i * 0.125] });
  for (const sx of [-1, 1]) k.geo(rbox(0.06, 0.12, 0.12, 6e-3), "wood.mid", { p: [x + sx * (hw - 0.05), TOP + 0.06, z - 0.22] });
  k.geo(rbox(len - 0.06, 0.025, 0.16, 5e-3), "wood.light", { p: [x, TOP + 0.13, z - 0.22] });
  const riser = [];
  for (let i = 0; i < 2; i++) {
    const tx = x - 0.42 + i * 0.84;
    k.geo(rbox(0.5, 0.05, 0.14, 6e-3), "plastic.dark", { p: [tx, TOP + 0.168, z - 0.22] });
    k.geo(rbox(0.48, 0.012, 0.12, 2e-3), "soil", { p: [tx, TOP + 0.19, z - 0.22] });
    for (let c = 0; c < 6; c++) for (let r = 0; r < 2; r++) seedling(k, [tx - 0.2 + c * 0.08, TOP + 0.195, z - 0.25 + r * 0.06], 0.7 + (c + r + i) % 3 * 0.35, c * 3 + r + i * 7);
    riser.push([tx, TOP + 0.2, z - 0.22]);
  }
  k.geo(rbox(0.5, 0.2, 0.32, 0.08), colorMat(4156218, "satin"), { p: [x - 0.35, 0.335, z + 0.02], r: [0, 0.15, 0] });
  k.geo(rbox(0.2, 0.04, 0.12, 0.01), "paper.white", { p: [x - 0.36, 0.38, z + 0.19], r: [0, 0.15, 0] });
  for (let i = 0; i < 3; i++) k.geo(potGeo(0.09, 0.15), "ceramic.terracotta", { p: [x + 0.4, 0.235 + i * 0.035, z] });
  for (let i = 0; i < 2; i++) k.geo(potGeo(0.07, 0.12), "ceramic.terracotta", { p: [x + 0.62, 0.235 + i * 0.03, z + 0.05] });
  const pots = [];
  for (let i = 0; i < 4; i++) pots.push(smallPot(k, [x - 0.36 + i * 0.22, TOP, z + 0.06]));
  return { pots, riser };
}
function vc(g, hex, jitter = 0, seed = 0) {
  const c = new Color(hex);
  const f = 1 + (jitter ? (hash(seed) - 0.5) * jitter : 0);
  return paint(g, () => new Color(c.r * f, c.g * f, c.b * f).getHex());
}
const hash = (n) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const LEAF = [6265404, 5147188, 7319112, 4160048];
const BLOOM = [15909424, 15229002, 16052454, 11563216, 15764656];
function lettuceHead(k, p, s, seed, col = 9224530) {
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2 + seed;
    k.geo(vc(xf(new IcosahedronGeometry(0.075 * s, 0), { s: [1, 0.55, 1] }), col, 0.25, seed + i), "vc.matte", { p: [p[0] + Math.cos(a) * 0.06 * s, p[1] + 0.03 * s, p[2] + Math.sin(a) * 0.06 * s], r: [0.3, -a, 0] });
  }
  k.geo(vc(new IcosahedronGeometry(0.06 * s, 0), 11918446, 0.1, seed), "vc.matte", { p: [p[0], p[1] + 0.07 * s, p[2]] });
}
function leafyTops(k, p, s, seed, col = 5939264) {
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2 + seed;
    k.geo(vc(new ConeGeometry(0.018 * s, 0.22 * s, 3), col, 0.3, seed + i), "vc.matte", { p: [p[0] + Math.cos(a) * 0.03, p[1] + 0.1 * s, p[2] + Math.sin(a) * 0.03], r: [Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35] });
  }
  k.geo(vc(new CylinderGeometry(0.018, 0.012, 0.02, 5), 15764010), "vc.matte", { p: [p[0], p[1] + 5e-3, p[2]] });
}
function flowerClump(k, p, s, seed) {
  k.geo(vc(xf(new IcosahedronGeometry(0.16 * s, 0), { s: [1.2, 0.8, 1] }), LEAF[seed % 4], 0.2, seed), "vc.matte", { p: [p[0], p[1] + 0.1 * s, p[2]], r: [0, seed, 0] });
  const bc = BLOOM[seed % BLOOM.length];
  for (let i = 0; i < 4; i++) {
    const a = seed * 1.7 + i * 1.6;
    k.geo(vc(new OctahedronGeometry(0.04 * s, 0), bc, 0.15, seed + i), "vc.matte", { p: [p[0] + Math.cos(a) * 0.1 * s, p[1] + (0.2 + 0.04 * (i % 2)) * s, p[2] + Math.sin(a) * 0.1 * s] });
  }
}
function lowTree(k, p, s, seed) {
  const h = (2 + hash(seed) * 0.9) * s;
  k.bgGeo(vc(rod([0, -0.1, 0], [0, h, 0], 0.15 * s, 0.08 * s, 5), 7096883), "vc.matte", { p });
  const col = LEAF[seed % 4];
  for (let i = 0; i < 3; i++) {
    const r = (1.25 - i * 0.22) * s;
    const a = seed + i * 2.1;
    k.bgGeo(vc(new IcosahedronGeometry(r, 0), col, 0.25, seed * 3 + i), "vc.matte", { p: [p[0] + Math.cos(a) * 0.45 * s * (i ? 1 : 0), p[1] + h + (i - 0.3) * 0.55 * s, p[2] + Math.sin(a) * 0.45 * s * (i ? 1 : 0)], r: [a, a * 0.7, 0] });
  }
}
function sunflower(k, p, s, seed) {
  const h = 1.5 * s;
  const head = [p[0], p[1] + h, p[2] + 0.05];
  k.geo(vc(rod(p, head, 0.018, 0.014, 4), 5933616), "vc.matte");
  for (const sg of [-1, 1]) k.geo(vc(xf(new IcosahedronGeometry(0.09, 0), { s: [1.4, 0.2, 0.8] }), 5147188), "vc.matte", { p: [p[0] + sg * 0.09, p[1] + h * (sg > 0 ? 0.45 : 0.6), p[2]], r: [0, 0, sg * 0.4] });
  k.geo(vc(xf(new ConeGeometry(0.2 * s, 0.03, 10, 1, true), { r: [Math.PI / 2 + 0.3, 0, 0] }), 15909424), "vc.matte", { p: head, r: [0, (hash(seed) - 0.5) * 0.6, 0] });
  k.geo(vc(xf(new CylinderGeometry(0.1 * s, 0.1 * s, 0.04, 10), { r: [Math.PI / 2 + 0.3, 0, 0] }), 5913114), "vc.matte", { p: [head[0], head[1], head[2] + 0.01], r: [0, (hash(seed) - 0.5) * 0.6, 0] });
}
function rainBarrel(k, p) {
  const [x, y, z] = p;
  k.geo(box(0.6, 0.25, 0.6), "stone.light", { p: [x, y + 0.125, z] });
  k.geo(lathe([[0, 0], [0.27, 0], [0.31, 0.45], [0.27, 0.9], [0, 0.9]], 14), 4091462, { p: [x, y + 0.25, z] });
  for (const hy of [0.3, 0.62]) k.geo(new TorusGeometry(0.305, 0.012, 4, 14), 3102262, { p: [x, y + 0.25 + hy, z], r: [Math.PI / 2, 0, 0] });
  k.geo(new CylinderGeometry(0.29, 0.29, 0.03, 14), 3102262, { p: [x, y + 1.16, z] });
  k.geo(rod([x, y + 0.36, z + 0.28], [x, y + 0.36, z + 0.38], 0.015, 0.015, 5), "metal.brass");
  k.geo(rod([x, y + 0.36, z + 0.38], [x, y + 0.3, z + 0.4], 0.012, 0.012, 5), "metal.brass");
}
function grassTuft(k, p, s, seed) {
  for (let i = 0; i < 3; i++) {
    const a = seed + i * 2.1;
    k.bgGeo(vc(new ConeGeometry(0.02 * s, 0.16 * s, 3, 1, true), i ? 6986300 : 8959056, 0.2, seed + i), "vc.matte", { p: [p[0] + Math.cos(a) * 0.03, p[1] + 0.07 * s, p[2] + Math.sin(a) * 0.03], r: [Math.sin(a) * 0.3, 0, Math.cos(a) * 0.3] });
  }
}
function bunting(k, a, b, n) {
  const pts = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 0.35 * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]);
  }
  for (let i = 0; i < 16; i++) k.geo(rod(pts[i], pts[i + 1], 5e-3, 5e-3, 3), 16052192);
  const ry = -Math.atan2(b[2] - a[2], b[0] - a[0]);
  const cols = [14700602, 15909424, 3837904, 16052454, 5939264];
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const y = a[1] + (b[1] - a[1]) * t - 0.35 * 4 * t * (1 - t);
    const tri = new BufferGeometry().setFromPoints([new Vector3(-0.09, 0, 0), new Vector3(0.09, 0, 0), new Vector3(0, -0.2, 0)]);
    tri.computeVertexNormals();
    k.geo(vc(tri, cols[i % cols.length]), doubleSided("vc.matte"), { p: [a[0] + (b[0] - a[0]) * t, y, a[2] + (b[2] - a[2]) * t], r: [0, ry, 0] });
  }
}
function shrub(k, p, s, seed) {
  for (let i = 0; i < 3; i++) {
    const a = seed * 2.3 + i * 2.1;
    k.bgGeo(vc(xf(new IcosahedronGeometry((0.55 - i * 0.08) * s, 0), { s: [1, 0.8, 1] }), LEAF[(seed + i) % 4], 0.25, seed + i), "vc.matte", { p: [p[0] + Math.cos(a) * 0.35 * s * (i ? 1 : 0), p[1] + (0.4 - i * 0.05) * s, p[2] + Math.sin(a) * 0.35 * s * (i ? 1 : 0)], r: [a, a, 0] });
  }
}
function butterfly(k, p, ry, col) {
  for (const sg of [-1, 1]) {
    k.geo(vc(xf(new CircleGeometry(0.045, 3), { r: [-Math.PI / 2, 0, 0], s: [1, 1, 1] }), col), "vc.matte", { p: [p[0] + sg * 0.035 * Math.cos(ry), p[1], p[2] - sg * 0.035 * Math.sin(ry)], r: [0, ry, sg * 0.5] });
  }
  k.geo(vc(new CylinderGeometry(6e-3, 6e-3, 0.05, 3), 2236962), "vc.matte", { p, r: [Math.PI / 2, ry, 0] });
}
function raisedBed(k, x, z, opts = {}) {
  const w = opts.w ?? 0.6;
  const d = opts.d ?? 1.2;
  const h = 0.3;
  for (let c = 0; c < 2; c++) {
    const y = 0.075 + c * 0.145;
    const lk = c ? "wood.mid" : "wood.raw";
    k.geo(box(0.035, 0.14, d), lk, { p: [x - w / 2 + 0.018, y, z] });
    k.geo(box(0.035, 0.14, d), lk, { p: [x + w / 2 - 0.018, y, z] });
    k.geo(box(w - 0.07, 0.14, 0.035), lk, { p: [x, y, z - d / 2 + 0.018] });
    k.geo(box(w - 0.07, 0.14, 0.035), lk, { p: [x, y, z + d / 2 - 0.018] });
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.geo(box(0.06, h + 0.04, 0.06), "wood.dark", { p: [x + sx * (w / 2 - 0.02), (h + 0.04) / 2, z + sz * (d / 2 - 0.02)] });
  const soil = new BoxGeometry(w - 0.07, 0.05, d - 0.07, 6, 1, 3);
  const pa = soil.getAttribute("position");
  for (let i = 0; i < pa.count; i++) if (pa.getY(i) > 0) pa.setY(i, pa.getY(i) + 0.012 * Math.sin(pa.getX(i) * 40 + z));
  soil.computeVertexNormals();
  k.geo(soil, "soil", { p: [x, h - 0.03, z] });
  const holes = [];
  for (let i = 0; i < 6; i++) {
    const hp = [x + (i % 2 ? 0.13 : -0.13) * (w / 0.6), h, z + (Math.floor(i / 2) - 1) * d * 0.3];
    holes.push(hp);
    if (opts.holes) k.geo(new CylinderGeometry(0.035, 0.03, 0.012, 7), 2759698, { p: [hp[0], h - 0, hp[2]] });
  }
  return { top: [x, h, z], holes };
}
function picketRun(k, a, b) {
  const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const ux = (b[0] - a[0]) / len;
  const uz = (b[2] - a[2]) / len;
  const ry = -Math.atan2(uz, ux);
  const mid = [(a[0] + b[0]) / 2, 0, (a[2] + b[2]) / 2];
  for (const y of [0.3, 0.75]) k.geo(box(len, 0.07, 0.025), "paint.white", { p: [mid[0], y, mid[2]], r: [0, ry, 0] });
  const posts = Math.max(1, Math.round(len / 2));
  for (let i = 0; i <= posts; i++) {
    const t = i / posts * len;
    k.geo(box(0.08, 1.05, 0.08), "paint.white", { p: [a[0] + ux * t, 0.525, a[2] + uz * t], r: [0, ry, 0] });
    k.geo(xf(new ConeGeometry(0.07, 0.06, 4, 1, true), { r: [0, Math.PI / 4, 0] }), "paint.white", { p: [a[0] + ux * t, 1.08, a[2] + uz * t], r: [0, ry, 0] });
  }
  for (let t = 0.1; t < len - 0.05; t += 0.16) {
    const px = a[0] + ux * t - uz * 0.03;
    const pz = a[2] + uz * t + ux * 0.03;
    k.geo(box(0.075, 0.88, 0.018), "paint.white", { p: [px, 0.44, pz], r: [0, ry, 0] });
    k.geo(xf(new ConeGeometry(0.053, 0.06, 4, 1, true), { r: [0, Math.PI / 4, 0], s: [1, 1, 0.24] }), "paint.white", { p: [px, 0.91, pz], r: [0, ry, 0] });
  }
}
function plantStand(k, x, z, ry) {
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  const P = (lx, ly, lz) => [x + lx * c + lz * s, ly, z - lx * s + lz * c];
  const out = [];
  for (let t = 0; t < 3; t++) {
    const y = 0.3 + t * 0.3;
    const lz = 0.2 - t * 0.2;
    k.geo(box(1.2, 0.035, 0.22), "wood.light", { p: P(0, y, lz), r: [0, ry, 0] });
    for (const sx of [-0.56, 0.56]) k.geo(box(0.05, y, 0.05), "wood.mid", { p: P(sx, y / 2, lz), r: [0, ry, 0] });
    for (let i = 0; i < 5; i++) {
      const pp = P(-0.46 + i * 0.23, y + 0.0175, lz);
      const top = smallPot(k, pp, 0.07, 0.12, 8);
      flowerClump(k, [top[0], top[1] - 0.06, top[2]], 0.6, t * 5 + i + 3);
    }
    out.push(P(0, y + 0.02, lz));
  }
  return out;
}
function wheelbarrow(k, x, z, ry) {
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  const P = (lx, ly, lz) => [x + lx * c + lz * s, ly, z - lx * s + lz * c];
  const tray = lathe([[0, 0], [0.28, 0], [0.42, 0.24], [0.4, 0.25], [0.26, 0.02], [0, 0.02]], 4, 50, Math.PI / 4);
  k.geo(xf(tray, { s: [1, 1, 1.45] }), colorMat(4029002, "satin"), { p: P(0, 0.36, 0.05), r: [0, ry, 0] });
  k.geo(xf(new CylinderGeometry(0.36, 0.36, 0.02, 4, 1), { r: [0, Math.PI / 4, 0], s: [1, 1, 1.45] }), "soil", { p: P(0, 0.56, 0.05), r: [0, ry, 0] });
  k.geo(new TorusGeometry(0.17, 0.045, 6, 16), "rubber.black", { p: P(0, 0.2, 0.62), r: [0, ry + Math.PI / 2, 0] });
  k.geo(rod(P(-0.03, 0.2, 0.62), P(0.03, 0.2, 0.62), 0.05, 0.05, 8), "metal.dark");
  for (const sx of [-1, 1]) {
    k.geo(rod(P(sx * 0.06, 0.2, 0.62), P(sx * 0.27, 0.48, -0.95), 0.022, 0.022, 6), "wood.mid");
    k.geo(rod(P(sx * 0.2, 0, -0.45), P(sx * 0.22, 0.38, -0.4), 0.018, 0.018, 6), "metal.dark");
  }
}
function compostBin(k, x, z, ry) {
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  const P = (lx, ly, lz) => [x + lx * c + lz * s, ly, z - lx * s + lz * c];
  for (const [lx, lz] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) k.geo(rbox(0.08, 0.9, 0.08, 0.01), "wood.dark", { p: P(lx, 0.45, lz), r: [0, ry, 0] });
  for (let i = 0; i < 5; i++) {
    const y = 0.1 + i * 0.17;
    k.geo(box(1, 0.12, 0.025), i % 2 ? "wood.raw" : "wood.mid", { p: P(0, y, -0.52), r: [0, ry, 0] });
    k.geo(box(0.025, 0.12, 1), i % 2 ? "wood.raw" : "wood.mid", { p: P(-0.52, y, 0), r: [0, ry, 0] });
    k.geo(box(0.025, 0.12, 1), i % 2 ? "wood.mid" : "wood.raw", { p: P(0.52, y, 0), r: [0, ry, 0] });
    if (i < 2) k.geo(box(1, 0.12, 0.025), "wood.raw", { p: P(0, y, 0.52), r: [0, ry, 0] });
  }
  const heap = new IcosahedronGeometry(0.5, 1);
  const pa = heap.getAttribute("position");
  for (let i = 0; i < pa.count; i++) {
    const y = pa.getY(i);
    pa.setY(i, Math.max(0, y) * 0.9 + 0.02 * noise3(pa.getX(i) * 5, y * 5, pa.getZ(i) * 5, 4));
  }
  heap.computeVertexNormals();
  k.geo(heap, "soil", { p: P(0, 0, 0) });
  k.geo(xf(new IcosahedronGeometry(0.16, 0), { s: [1.4, 0.4, 1] }), "foliage.dry", { p: P(0.1, 0.4, -0.05) });
}
function scarecrow(k, p, ry) {
  const [x, y, z] = p;
  const cx = Math.cos(ry);
  const sx = Math.sin(ry);
  k.geo(rod([x, y - 0.1, z], [x, y + 1.75, z], 0.035, 0.03, 6), "wood.raw");
  k.geo(rod([x - 0.65 * cx, y + 1.35, z + 0.65 * sx], [x + 0.65 * cx, y + 1.35, z - 0.65 * sx], 0.028, 0.028, 6), "wood.raw");
  const shirt = colorMat(12076602, "matte");
  k.geo(rbox(0.44, 0.55, 0.22, 0.06), shirt, { p: [x, y + 1.15, z], r: [0, ry, 0] });
  k.geo(rbox(1.1, 0.14, 0.16, 0.05), shirt, { p: [x, y + 1.35, z], r: [0, ry, 0] });
  k.geo(rbox(0.4, 0.38, 0.2, 0.05), colorMat(4874122, "matte"), { p: [x, y + 0.78, z], r: [0, ry, 0] });
  for (const sg of [-1, 1]) k.geo(new ConeGeometry(0.07, 0.16, 6), "foliage.dry", { p: [x + sg * 0.62 * cx, y + 1.35, z - sg * 0.62 * sx], r: [0, ry, -sg * Math.PI / 2] });
  k.geo(new SphereGeometry(0.16, 10, 8), colorMat(13610616, "matte"), { p: [x, y + 1.62, z] });
  const straw = colorMat(14729312, "matte");
  k.geo(new CylinderGeometry(0.3, 0.3, 0.02, 14), straw, { p: [x, y + 1.74, z], r: [0.12, 0, 0.05] });
  k.geo(new CylinderGeometry(0.12, 0.15, 0.14, 12), straw, { p: [x, y + 1.81, z], r: [0.12, 0, 0.05] });
  k.geo(new CylinderGeometry(0.152, 0.152, 0.03, 12), colorMat(9058858, "matte"), { p: [x, y + 1.77, z], r: [0.12, 0, 0.05] });
}
function wigwam(k, p, seed) {
  const [x, y, z] = p;
  const top = [x, y + 1.9, z];
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2 + seed;
    const b = [x + Math.cos(a) * 0.38, y, z + Math.sin(a) * 0.38];
    k.geo(rod(b, top, 0.012, 0.01, 4), "wood.light");
    for (let j = 1; j < 6; j++) {
      const t = j / 6.5;
      const q = [b[0] + (top[0] - b[0]) * t, b[1] + (top[1] - b[1]) * t, b[2] + (top[2] - b[2]) * t];
      k.geo(xf(new IcosahedronGeometry(0.08, 0), { s: [1, 0.7, 1] }), (i + j) % 2 ? "foliage.leaf" : "foliage.dark", { p: q, r: [j, i, 0] });
    }
  }
}
function glassHouse(k, x0, x1, z0, z1, door) {
  const eave = 2.3;
  const ridge = 3.3;
  const wall = 0.6;
  const cx = (x0 + x1) / 2;
  const hw = (x1 - x0) / 2;
  const zc = (z0 + z1) / 2;
  const glass = [];
  const brick = (len, p, ry) => {
    k.geo(box(len, wall, 0.2), "stone.brick", { p: [p[0], wall / 2, p[2]], r: [0, ry, 0] });
    k.geo(box(len + 0.04, 0.05, 0.26), "stone.light", { p: [p[0], wall + 0.025, p[2]], r: [0, ry, 0] });
  };
  const gy = (eave + wall) / 2;
  const gh = eave - wall;
  for (const sx of [x0, x1]) {
    brick(z1 - z0, [sx, 0, zc], Math.PI / 2);
    glass.push(xf(box(0.01, gh, z1 - z0), { p: [sx, gy, zc] }));
    for (let i = 0; i <= 8; i++) k.geo(box(0.05, gh, 0.05), "paint.white", { p: [sx, gy, z0 + (z1 - z0) * i / 8] });
    k.geo(box(0.08, 0.06, z1 - z0), "paint.white", { p: [sx, eave, zc] });
  }
  brick(x1 - x0, [cx, 0, z0], 0);
  glass.push(xf(box(x1 - x0, gh, 0.01), { p: [cx, gy, z0] }));
  for (const [a, b] of [[x0, door[0]], [door[1], x1]]) {
    if (b - a < 0.05) continue;
    brick(b - a, [(a + b) / 2, 0, z1], 0);
    glass.push(xf(box(b - a, gh, 0.01), { p: [(a + b) / 2, gy, z1] }));
  }
  glass.push(xf(box(door[1] - door[0], eave - 2.1, 0.01), { p: [(door[0] + door[1]) / 2, (eave + 2.1) / 2, z1] }));
  for (const zz of [z0, z1]) {
    for (let i = 0; i <= 6; i++) {
      const x = x0 + (x1 - x0) * i / 6;
      if (zz === z0 || x <= door[0] + 1e-3 || x >= door[1] - 1e-3) k.geo(box(0.05, gh, 0.05), "paint.white", { p: [x, gy, zz] });
    }
    k.geo(box(x1 - x0, 0.06, 0.08), "paint.white", { p: [cx, eave, zz] });
    const tri = new BufferGeometry().setFromPoints([new Vector3(x0, eave, zz), new Vector3(x1, eave, zz), new Vector3(cx, ridge, zz)]);
    tri.computeVertexNormals();
    glass.push(tri);
    for (const sg of [-1, 1]) k.geo(rod([cx + sg * hw, eave, zz], [cx, ridge, zz], 0.03, 0.03, 4), "paint.white");
  }
  k.geo(box(0.06, 2.1, 0.06), "paint.white", { p: [door[0], 1.05, z1] });
  k.geo(box(0.06, 2.1, 0.06), "paint.white", { p: [door[1], 1.05, z1] });
  k.geo(box(door[1] - door[0], 0.06, 0.06), "paint.white", { p: [(door[0] + door[1]) / 2, 2.1, z1] });
  const slope = Math.atan2(ridge - eave, hw);
  const rl = Math.hypot(ridge - eave, hw);
  for (const sg of [-1, 1]) {
    const mid = [cx + sg * hw / 2, (eave + ridge) / 2, zc];
    glass.push(xf(box(rl, 0.01, z1 - z0), { p: mid, r: [0, 0, -sg * slope] }));
    for (let i = 0; i <= 8; i++) k.geo(box(rl, 0.05, 0.04), "paint.white", { p: [mid[0], mid[1] + 0.02, z0 + (z1 - z0) * i / 8], r: [0, 0, -sg * slope] });
  }
  k.geo(box(0.1, 0.08, z1 - z0 + 0.1), "paint.white", { p: [cx, ridge + 0.02, zc] });
  const gm = colorMat(14086399, "gloss", true).clone();
  gm.transparent = true;
  gm.opacity = 0.16;
  gm.depthWrite = false;
  const m = k.mesh("greenhouse-glass", merge(glass, false), gm);
  m.castShadow = false;
  m.receiveShadow = false;
  m.renderOrder = 2;
  k.solid([0.2, 2.4, z1 - z0], [x0, 1.2, zc]);
  k.solid([0.2, 2.4, z1 - z0], [x1, 1.2, zc]);
  k.solid([x1 - x0, 2.4, 0.2], [cx, 1.2, z0]);
}
function stagingBench(k, x, z0, z1, seed) {
  const len = z1 - z0;
  const zc = (z0 + z1) / 2;
  for (let i2 = 0; i2 <= 3; i2++) for (const sx of [-0.3, 0.3]) k.geo(box(0.05, 0.78, 0.05), "metal.dark", { p: [x + sx, 0.39, z0 + 0.05 + (len - 0.1) * i2 / 3] });
  for (let i2 = 0; i2 < 6; i2++) k.geo(box(0.1, 0.03, len), "wood.raw", { p: [x - 0.3 + i2 * 0.12, 0.79, zc] });
  k.geo(box(0.66, 0.02, len), "metal.dark", { p: [x, 0.25, zc] });
  const pts = [];
  let i = 0;
  for (let z = z0 + 0.15; z < z1 - 0.1; z += 0.24) {
    for (const sx of [-0.16, 0.12]) {
      const top = smallPot(k, [x + sx, 0.805, z], 0.065, 0.11, 7);
      seedling(k, top, 1 + (i + seed) % 4 * 0.6, i + seed);
      pts.push(top);
      i++;
    }
  }
  return pts;
}
function wateringCanGeo(k, p, ry) {
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  const P = (lx, ly, lz) => [p[0] + lx * c + lz * s, p[1] + ly, p[2] - lx * s + lz * c];
  k.geo(lathe([[0, 0], [0.085, 0], [0.09, 0.01], [0.09, 0.2], [0.082, 0.215], [0.05, 0.23], [0, 0.23]], 14), "metal.steel", { p });
  for (const hy of [0.06, 0.15]) k.geo(new TorusGeometry(0.091, 5e-3, 3, 14), "metal.dark", { p: [p[0], p[1] + hy, p[2]], r: [Math.PI / 2, 0, 0] });
  k.geo(rod(P(0.07, 0.05, 0), P(0.22, 0.22, 0), 0.02, 0.013, 6), "metal.steel");
  k.geo(new CylinderGeometry(0.032, 0.014, 0.04, 8), "metal.dark", { p: P(0.232, 0.232, 0), r: [0, ry, -0.75] });
  const h0 = P(-0.07, 0.2, 0);
  const h1 = P(-0.02, 0.32, 0);
  const h2 = P(0.05, 0.25, 0);
  k.geo(rod(h0, h1, 8e-3, 8e-3, 5), "metal.steel");
  k.geo(rod(h1, h2, 8e-3, 8e-3, 5), "metal.steel");
  k.geo(rod(P(-0.088, 0.04, 0), P(-0.088, 0.18, 0), 8e-3, 8e-3, 5), "metal.steel");
  k.geo(new CylinderGeometry(0.05, 0.05, 4e-3, 12), 4882344, { p: [p[0], p[1] + 0.226, p[2]] });
}
function tomatoPlant(k, p, s, seed) {
  k.geo(rod(p, [p[0], p[1] + 0.75 * s, p[2]], 8e-3, 7e-3, 4), "wood.light");
  for (let i = 0; i < 4; i++) {
    const a = seed + i * 1.9;
    k.geo(vc(xf(new IcosahedronGeometry(0.09 * s, 0), { s: [1, 0.75, 1] }), LEAF[(seed + i) % 4], 0.25, seed + i), "vc.matte", { p: [p[0] + Math.cos(a) * 0.06 * s, p[1] + (0.15 + i * 0.15) * s, p[2] + Math.sin(a) * 0.06 * s], r: [a, a, 0] });
    if (i < 3) k.geo(vc(new OctahedronGeometry(0.03 * s, 0), i === 1 ? 15245360 : 14172202, 0.15, seed + i), "vc.matte", { p: [p[0] - Math.cos(a) * 0.07 * s, p[1] + (0.2 + i * 0.16) * s, p[2] - Math.sin(a) * 0.07 * s] });
  }
}
function onion(k, p, s, seed) {
  k.geo(vc(xf(new OctahedronGeometry(0.03 * s, 0), { s: [1, 0.8, 1] }), 15260848, 0.1, seed), "vc.matte", { p: [p[0], p[1] + 0.015, p[2]] });
  for (let i = 0; i < 3; i++) {
    const a = seed + i * 2.1;
    k.geo(vc(new ConeGeometry(0.012 * s, 0.26 * s, 3), 5216840, 0.25, seed + i), "vc.matte", { p: [p[0] + Math.cos(a) * 0.01, p[1] + 0.13 * s, p[2] + Math.sin(a) * 0.01], r: [Math.sin(a) * 0.15, 0, Math.cos(a) * 0.15] });
  }
}
function strawberry(k, p, s, seed) {
  k.geo(vc(xf(new IcosahedronGeometry(0.08 * s, 0), { s: [1.3, 0.55, 1.3] }), 5147188, 0.2, seed), "vc.matte", { p: [p[0], p[1] + 0.03 * s, p[2]], r: [0, seed, 0] });
  for (let i = 0; i < 3; i++) {
    const a = seed * 1.3 + i * 2.1;
    k.geo(vc(new OctahedronGeometry(0.018 * s, 0), 14168106, 0.1, seed + i), "vc.matte", { p: [p[0] + Math.cos(a) * 0.09 * s, p[1] + 0.02, p[2] + Math.sin(a) * 0.09 * s] });
  }
}
function sprout(k, p, s, seed) {
  k.geo(vc(new ConeGeometry(6e-3 * s, 0.07 * s, 3), 8040520), "vc.matte", { p: [p[0], p[1] + 0.035 * s, p[2]] });
  for (const sg of [-1, 1]) k.geo(vc(xf(new OctahedronGeometry(0.03 * s, 0), { s: [1, 0.25, 0.6] }), sg > 0 ? 9224530 : 7319112, 0.15, seed), "vc.matte", { p: [p[0] + Math.cos(seed) * sg * 0.025 * s, p[1] + 0.07 * s, p[2] + Math.sin(seed) * sg * 0.025 * s], r: [0, -seed, sg * 0.3] });
}
function hillRing(k, fog) {
  const fogC = new Color(fog);
  const ring = (r0, depth, amp, freq, seed, near, far, haze) => {
    const nu2 = 72;
    const rows = [0, 0.35, 0.6, 1];
    const pos = [];
    const col = [];
    const idx = [];
    for (let i = 0; i <= nu2; i++) {
      const a = i / nu2 * Math.PI * 2;
      const H = amp * (0.35 + 0.65 * noise3(Math.cos(a) * freq, Math.sin(a) * freq, 0, seed) + 0.25 * noise3(Math.cos(a) * freq * 3, Math.sin(a) * freq * 3, 1, seed));
      for (const w of rows) {
        const rr = r0 + w * depth;
        const y = H * Math.pow(Math.sin(w * Math.PI), 0.6) - 0.4;
        pos.push(Math.cos(a) * rr, y, Math.sin(a) * rr);
        const t = Math.max(0, Math.min(1, y / Math.max(1, H)));
        const cc = new Color(near).lerp(new Color(far), t).lerp(fogC, haze * (0.4 + 0.6 * t));
        col.push(cc.r, cc.g, cc.b);
      }
    }
    const R = rows.length;
    for (let i = 0; i < nu2; i++) for (let j = 0; j < R - 1; j++) {
      const a = i * R + j;
      const b = (i + 1) * R + j;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    k.bgGeo(g, doubleSided("vc.matte"));
  };
  const ann = new BufferGeometry();
  const ap = [];
  const ac = [];
  const ai = [];
  const nu = 48;
  const g0 = new Color(7313984);
  for (let i = 0; i <= nu; i++) {
    const a = i / nu * Math.PI * 2;
    for (const [rr, y] of [[19, -0.7], [30, -0.35], [75, -0.3]]) {
      ap.push(Math.cos(a) * rr, y, Math.sin(a) * rr);
      const cc = g0.clone().multiplyScalar(0.92 + 0.12 * noise3(Math.cos(a) * 3, rr * 0.05, Math.sin(a) * 3, 7)).lerp(fogC, rr > 50 ? 0.35 : 0);
      ac.push(cc.r, cc.g, cc.b);
    }
  }
  for (let i = 0; i < nu; i++) for (let j = 0; j < 2; j++) {
    const a = i * 3 + j;
    const b = (i + 1) * 3 + j;
    ai.push(a, a + 1, b, b, a + 1, b + 1);
  }
  ann.setAttribute("position", new BufferAttribute(new Float32Array(ap), 3));
  ann.setAttribute("color", new BufferAttribute(new Float32Array(ac), 3));
  ann.setIndex(ai);
  ann.computeVertexNormals();
  k.bgGeo(ann, doubleSided("vc.matte"));
  ring(34, 14, 6, 0.9, k.seed + 1, 6197050, 8367696, 0.15);
  ring(52, 18, 15, 0.7, k.seed + 2, 7314024, 10270880, 0.5);
  for (let i = 0; i < 46; i++) {
    const a = i / 46 * Math.PI * 2 + hash(i) * 0.1;
    const rr = 33 + hash(i + 50) * 3;
    const h = 3 + hash(i + 9) * 2.5;
    k.bgGeo(vc(new ConeGeometry(h * 0.35, h, 5), i % 3 ? 4156980 : 4946490, 0.2, i), "vc.matte", { p: [Math.cos(a) * rr, h / 2 - 0.3, Math.sin(a) * rr] });
  }
}
function lawn(k, w, d, worn) {
  const g = new PlaneGeometry(w, d, Math.round(w * 2.2), Math.round(d * 2.2));
  g.deleteAttribute("uv");
  g.rotateX(-Math.PI / 2);
  const c0 = new Color(6465594);
  const c1 = new Color(5148720);
  const c2 = new Color(8826954);
  const dry = new Color(9411660);
  k.bgGeo(paint(g, (x, _y, z) => {
    const n = noise3(x * 0.45, 0, z * 0.45, k.seed + 21);
    const m = noise3(x * 1.6, 3, z * 1.6, k.seed + 22);
    const c = c0.clone().lerp(n > 0.5 ? c2 : c1, Math.abs(n - 0.5) * 1.6);
    c.lerp(dry, Math.min(0.5, worn(x, z) * (0.35 + 0.5 * m)));
    return c.multiplyScalar(0.92 + 0.14 * m).getHex();
  }), "vc.matte", { p: [0, 6e-3, 0] });
}
function herbBed(k, p, r, seed) {
  k.geo(new CylinderGeometry(r, r, 0.12, 14), "soil", { p: [p[0], 0.06, p[2]] });
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2;
    k.geo(vc(xf(new IcosahedronGeometry(0.11, 0), { s: [1.2, 0.8, 1] }), i % 2 ? 11840408 : 10392964, 0.2, i + seed), "vc.matte", { p: [p[0] + Math.cos(a) * r, 0.07, p[2] + Math.sin(a) * r], r: [0, -a, 0] });
  }
  for (let i = 0; i < 5; i++) {
    const a = seed + i * 1.25;
    const rr = i ? r * 0.55 : 0;
    flowerClump(k, [p[0] + Math.cos(a) * rr, 0.1, p[2] + Math.sin(a) * rr], i ? 0.95 : 1.3, seed + i);
  }
}
function coldFrame(k, p, w = 0.9, d = 0.6) {
  const [x, , z] = p;
  k.geo(box(w, 0.22, 0.03), "wood.mid", { p: [x, 0.11, z + d / 2] });
  k.geo(box(w, 0.36, 0.03), "wood.mid", { p: [x, 0.18, z - d / 2] });
  for (const sx of [-1, 1]) k.geo(box(0.03, 0.36, d), "wood.mid", { p: [x + sx * w / 2, 0.18, z] });
  k.geo(box(w - 0.04, 0.03, d - 0.04), "soil", { p: [x, 0.12, z] });
  for (let i = 0; i < 8; i++) sprout(k, [x - w / 2 + 0.12 + i % 4 * ((w - 0.24) / 3), 0.135, z + (i < 4 ? -0.12 : 0.1)], 1.4, i * 1.7);
  const slope = Math.atan2(0.14, d);
  const L = Math.hypot(d, 0.14);
  const lid = { p: [x, 0.29, z], r: [-slope, 0, 0] };
  for (const sx of [-1, 0, 1]) k.geo(xf(box(0.03, 0.025, L), { p: [sx * (w - 0.03) / 2, 0, 0] }), "paint.white", lid);
  for (const sz of [-1, 1]) k.geo(xf(box(w, 0.025, 0.03), { p: [0, 0, sz * (L - 0.03) / 2] }), "paint.white", lid);
  const gm = colorMat(14086399, "gloss", true).clone();
  gm.transparent = true;
  gm.opacity = 0.22;
  gm.depthWrite = false;
  const m = k.mesh("coldframe-glass", box(w - 0.04, 6e-3, L - 0.04), gm, { p: lid.p, rx: -slope });
  m.castShadow = false;
  m.renderOrder = 2;
}
function fruitTree(k, p, s, seed) {
  const h = (2 + hash(seed) * 0.9) * s;
  lowTree(k, p, s, seed);
  for (let i = 0; i < 14; i++) {
    const a = i * 2.4 + seed;
    const r = (0.95 + 0.25 * hash(i + seed)) * s;
    const y = p[1] + h + (hash(i * 3) - 0.35) * 0.9 * s;
    k.bgGeo(vc(new OctahedronGeometry(0.07, 0), i % 4 ? 14172202 : 15249456, 0.15, i), "vc.matte", { p: [p[0] + Math.cos(a) * r, y, p[2] + Math.sin(a) * r] });
  }
}
function bucketStand(k, x, z) {
  for (let t = 0; t < 2; t++) {
    const y = 0.35 + t * 0.3;
    const lx = x - 0.15 + t * 0.3;
    k.geo(box(0.3, 0.035, 1), 4091482, { p: [lx, y, z] });
    for (const sz of [-0.46, 0.46]) k.geo(box(0.04, y, 0.04), "wood.mid", { p: [lx, y / 2, z + sz] });
    for (let i = 0; i < 4; i++) {
      const bp = [lx, y + 0.0175, z - 0.36 + i * 0.24];
      k.geo(lathe([[0, 0], [0.08, 0], [0.1, 0.2], [0.104, 0.205], [0, 0.18]], 10), "metal.steel", { p: bp });
      flowerClump(k, [bp[0], bp[1] + 0.12, bp[2]], 0.75, t * 4 + i + 11);
    }
  }
}
const gardenPlots = {
  gardenPlots: {
    desc: 'Fenced allotment garden: potting bench with soil-filled pots, seed packets, seed trays and a watering can, raised beds of crops along a flagstone path, tilled soil rows with lettuce, carrots, wheat and sunflowers, bean wigwams and a scarecrow, timber tool shed with rain barrel, glass greenhouse, compost bin, wheelbarrow, garden-centre sales counter with flower buckets by the gate, rolling hills under a sunny sky (param setting "greenhouse": the bench and beds sit inside a walk-in glasshouse)',
    tags: ["garden", "gardening", "allotment", "farm", "plants", "plant", "grow", "seeds", "pots", "watering", "vegetables", "flowers", "greenhouse", "garden centre", "nursery", "harvest", "outdoor"],
    theme: "nature",
    size: [14, 14],
    params: {
      setting: '"garden" (default: outdoor allotment) or "greenhouse" (bench, staging benches and beds inside a walk-in glasshouse)'
    },
    spots: {
      player: "standing at the potting bench (1.2 m back)",
      work: "potting bench top centre (0.9 m)",
      customer: "garden-centre customer at the sales counter (right of the player)",
      queue: "customers waiting from the gate to the counter",
      ui: "left of the bench, eye height (coins / plant status panel)",
      pots: "soil surface of the empty pots on the bench top (plant seeds here; swap in pottedPlant growth stages)",
      seeds: "seed packets on the bench (left end)",
      wateringCan: "watering can on the bench (right end)",
      seedlings: "seed trays on the back riser of the bench",
      beds: "raised bed soil tops (list, nearest first)",
      holes: "planting holes in the two empty raised beds nearest the bench (list)",
      rows: "planting points along the tilled soil rows (list; the back is planted, the front has sprouts on every other point and bare points between)",
      harvest: "harvest crate beside the bench (drop produce here)",
      counter: "sales counter top (garden centre / produce sales)",
      tap: "rain barrel by the shed (refill the watering can)",
      shed: "tool shed door",
      greenhouse: "greenhouse door (in the greenhouse setting: the glasshouse interior)",
      gate: "garden gate in the front fence",
      compost: "compost bin top"
    },
    build(k) {
      const gh = k.param("setting", "garden") === "greenhouse";
      const S = Math.max(k.w, k.d);
      const fx = k.w / 2;
      const fz = k.d / 2;
      const bz = 0.95;
      if (!k.mr) {
        k.backdrop("skyDome", { p: [0, 0, 0] }, { variant: "day" });
        hillRing(k, 14215406);
        k.terrain({ size: S + 34, res: 40, amp: 0.7, palette: "grass", flatRadius: S / 2 + 2, edgeDip: 0.5, seed: k.seed + 11 });
      }
      const { pots, riser } = pottingBench(k, 0, bz);
      k.spot("work", [0, TOP, bz + 0.05]);
      k.spotList("pots", pots);
      k.spotList("seedlings", riser);
      k.spot("player", [0, 0, bz + 1.2], Math.PI);
      [14700602, 15773744, 8015792, 3840602].forEach((c, i) => seedPacket(k, [-0.72 + i % 2 * 0.09, TOP, bz + 0.12 + Math.floor(i / 2) * 0.1], 0.2 - i * 0.15, c));
      k.spot("seeds", [-0.68, TOP + 0.05, bz + 0.15]);
      wateringCanGeo(k, [0.66, TOP, bz - 0.02], Math.PI - 0.35);
      k.spot("wateringCan", [0.66, TOP, bz + 0.02]);
      k.asset("spade", { p: [-0.5, TOP + 0.012, bz + 0.22], rx: -Math.PI / 2, ry: 1.25 }, { variant: "trowel" });
      const hx = 1.25;
      k.asset("crate", { p: [hx, 0, bz + 0.15], ry: 0.2 }, { variant: "wood" });
      k.spot("harvest", [hx, 0.08, bz + 0.15]);
      if (k.mr) {
        const bx = -1.3;
        const bzz = bz - 1;
        const bed = k.asset("raisedBed", { p: [bx, 0, bzz], ry: Math.PI / 2 });
        bed?.updateMatrixWorld(true);
        const holes = [];
        for (let i = 0; i < 6; i++) {
          const h = bed && anchorPosition(bed, "hole" + i);
          if (h) holes.push([h.x, h.y, h.z]);
        }
        const btop = bed && anchorPosition(bed, "top");
        k.spotList("holes", holes);
        k.spotList("beds", [btop ? [btop.x, btop.y, btop.z] : [bx, 0.3, bzz]]);
        k.spotList("rows", holes);
        const sx = 1.45;
        const sz = bz - 0.95;
        for (const lx of [-0.32, 0.32]) for (const lz of [-0.18, 0.18]) k.geo(box(0.045, 0.8, 0.045), "wood.mid", { p: [sx + lx, 0.4, sz + lz] });
        k.geo(rbox(0.8, 0.04, 0.46, 8e-3), "wood.light", { p: [sx, 0.8, sz] });
        k.geo(box(0.7, 0.025, 0.38), "wood.raw", { p: [sx, 0.25, sz] });
        lettuceHead(k, [sx - 0.22, 0.82, sz + 0.02], 1.1, 3);
        lettuceHead(k, [sx - 0.02, 0.82, sz - 0.05], 1, 8);
        k.asset("priceTag", { p: [sx + 0.25, 0.82, sz + 0.12], ry: 0.2 }, { variant: "chalkCard" });
        k.spot("counter", [sx + 0.1, 0.82, sz + 0.05]);
        k.spot("customer", [sx, 0, sz - 0.7], 0);
        k.spotList("queue", [[sx + 0.4, 0, sz - 1.35], [sx + 0.7, 0, sz - 2]]);
        k.spot("ui", [-0.9, 1.45, bz + 0.3]);
        rainBarrel(k, [-0.45, 0, bz - 1.05]);
        k.spot("tap", [-0.45, 0, bz - 0.6]);
        coldFrame(k, [0.55, 0, bz - 1.05]);
        k.spot("greenhouse", [0.55, 0.3, bz - 0.7]);
        k.geo(rbox(0.08, 1.3, 0.08, 0.01), "wood.dark", { p: [-2.2, 0.65, bz - 1.2] });
        k.asset("rake", { p: [-2.1, 0, bz - 1.1], rx: 0.15, ry: 0.4 }, { variant: "garden" });
        k.spot("shed", [-2, 0, bz - 0.9]);
        picketRun(k, [1.2, 0, bz - 1.9], [2.3, 0, bz - 1.9]);
        k.spot("gate", [1.75, 0, bz - 1.7]);
        const cp = [2.15, 0, bz - 0.2];
        k.geo(lathe([[0, 0], [0.26, 0], [0.24, 0.5], [0.27, 0.52], [0.27, 0.55], [0.22, 0.55], [0, 0.5]], 14), 3099184, { p: cp });
        k.geo(xf(new IcosahedronGeometry(0.22, 1), { s: [1, 0.35, 1] }), "soil", { p: [cp[0], 0.52, cp[2]] });
        k.spot("compost", [cp[0], 0.58, cp[2]]);
        k.hemi(15398143, 8022602, 1);
        k.sun(16773334, 1.7, [0.5, 0.9, 0.5], { span: 3 });
        return;
      }
      k.asset("pottedPlant", { p: [-1.02, 0, bz + 0.2], ry: 0.4 }, { variant: "tomato", state: { growth: 4 } });
      wheelbarrow(k, -1.75, bz + 1.35, -2.2);
      k.spot("ui", [-1.25, 1.6, bz + 0.15]);
      const pathZ0 = gh ? -3.7 : -5.4;
      const pathLen = bz - 0.4 - pathZ0;
      if (!gh) k.bgGeo(tileFloor(1.2, pathLen, { tile: [0.4, 0.4], colors: [12168600, 10984584, 12892578, 10392189], grout: 7035456, gap: 0.03, jitter: 0.02, seed: k.seed + 4, h: 0.04 }), "vc.matte", { p: [0, 0, pathZ0 + pathLen / 2] });
      const gateX = 3.4;
      k.bgGeo(tileFloor(1, fz - 2.6, { tile: [0.5, 0.4], colors: [12168600, 10984584, 12892578], grout: 7035456, gap: 0.04, seed: k.seed + 5, h: 0.04 }), "vc.matte", { p: [gateX, 0, 2.6 + (fz - 2.6) / 2] });
      const cols = [-1.35, 1.35, -2.55, 2.55];
      const rowsZ = gh ? [-1.2, -2.7] : [-0.75, -2.2, -3.65];
      const beds = [];
      for (const z of rowsZ) for (const x of cols) beds.push(raisedBed(k, x, z, { holes: beds.length < 2 }));
      k.spotList("beds", beds.map((b) => b.top));
      k.spotList("holes", [...beds[0].holes, ...beds[1].holes]);
      for (const b of beds.slice(0, 2)) {
        const [x, y, z] = b.top;
        for (let j = 0; j < 4; j++) sprout(k, [x, y - 0.01, z - 0.5 + j * 0.333], 1.3, j * 2.3 + x);
        k.geo(rbox(0.035, 0.12, 6e-3, 2e-3), "paper.white", { p: [x - 0.18, y + 0.04, z + 0.52], r: [-0.15, 0, 0] });
      }
      for (const b of beds) k.bgGeo(rbox(1, 0.024, 1.6, 0.01), 6178098, { p: [b.top[0], 0, b.top[2]] });
      const kinds = ["lettuce", "tomato", "carrot", "onion", "strawberry", "cabbage", "lettuce", "carrot", "tomato", "onion"];
      beds.slice(2).forEach((b, i) => {
        const [x, y, z] = b.top;
        const kind = kinds[i % kinds.length];
        const thin = kind === "carrot" || kind === "onion";
        const n = kind === "tomato" ? 3 : thin ? 6 : 4;
        for (let j = 0; j < n; j++) {
          const pz = z - 0.44 + j * 0.88 / (n - 1);
          for (const dx of thin ? [-0.16, 0, 0.16] : [-0.13, 0.13]) {
            const sd = i * 13 + j * 3 + (dx > 0 ? 1 : 0);
            const q = [x + dx, y - 0.01, pz + (dx > 0 ? 0.05 : -0.05)];
            if (kind === "lettuce") lettuceHead(k, q, 1.15, sd);
            else if (kind === "cabbage") lettuceHead(k, q, 1.3, sd, 7314058);
            else if (kind === "carrot") leafyTops(k, q, 1.5, sd);
            else if (kind === "onion") onion(k, q, 1.5, sd);
            else if (kind === "strawberry") strawberry(k, q, 1.2, sd);
            else tomatoPlant(k, q, 1 + 0.15 * hash(sd), sd);
          }
        }
      });
      const rowXs = [-6, -5.3, -4.6, -3.9];
      const rz0 = -4.2;
      const rz1 = 2.2;
      k.bgGeo(rbox(2.9, 0.04, rz1 - rz0 + 0.5, 0.02), 5914672, { p: [-4.95, 0, (rz0 + rz1) / 2] });
      const rowPts = [];
      rowXs.forEach((x, i) => {
        k.geo(rbox(0.42, 0.14, rz1 - rz0, 0.06), "soil", { p: [x, 0.03, (rz0 + rz1) / 2] });
        let j = 0;
        for (let z = rz0 + 0.3; z < rz1 - 0.2; z += 0.4, j++) {
          rowPts.push([x, 0.1, z]);
          if (z > rz1 - 1.5) {
            if ((j + i) % 2 === 0) sprout(k, [x, 0.1, z], 1.6, j * 2 + i);
            continue;
          }
          if (i === 3) {
            if (j % 2 === 0) sunflower(k, [x, 0.04, z], 0.82 + 0.18 * hash(j), j);
            else leafyTops(k, [x, 0.1, z], 1.4, j * 11);
          } else if (i === 0) lettuceHead(k, [x, 0.1, z], 1.6, j * 5);
          else if (i === 1) leafyTops(k, [x, 0.1, z], 1.6, j * 3);
          else lettuceHead(k, [x, 0.1, z], 1.9, j * 7 + 2, 6197114);
        }
      });
      k.spotList("rows", rowPts);
      scarecrow(k, [-4.95, 0, -2.6], 0.35);
      wigwam(k, [-3.2, 0, 2.8], 0.3);
      wigwam(k, [-6, 0, 3.4], 1.1);
      const shed = [-3.6, 0, -fz + 1.7];
      k.asset("barn", { p: shed, ry: 0.15 }, { variant: "shed" });
      k.spot("shed", [shed[0] + 0.15, 0, shed[2] + 1.35]);
      rainBarrel(k, [shed[0] + 1.75, 0, shed[2] + 0.4]);
      for (let i = 0; i < 4; i++) k.geo(new TorusGeometry(0.22 - i * 0.025, 0.018, 4, 18), 3971656, { p: [shed[0] + 2.45, 0.02 + i * 0.03, shed[2] + 0.75], r: [Math.PI / 2, 0, 0] });
      if (!gh) {
        const ba = [-2.45, 2.3, -3.95];
        const bb = [1.95, 2.45, -2.95];
        for (const q of [ba, bb]) {
          k.geo(rod([q[0], 0, q[2]], [q[0], q[1] + 0.12, q[2]], 0.04, 0.035, 6), "wood.mid");
          k.geo(new SphereGeometry(0.05, 8, 6), "wood.mid", { p: [q[0], q[1] + 0.14, q[2]] });
        }
        bunting(k, ba, bb, 14);
      }
      k.spot("tap", [shed[0] + 1.75, 0, shed[2] + 0.85]);
      k.asset("rake", { p: [shed[0] - 1.45, 0, shed[2] + 0.75], rx: 0.18, ry: 0.15 }, { variant: "garden" });
      const cmp = [1.5, 0, -fz + 1.45];
      compostBin(k, cmp[0], cmp[2], -0.25);
      k.spot("compost", [cmp[0], 0.47, cmp[2]]);
      k.geo(lathe([[0, 0], [0.11, 0], [0.14, 0.28], [0.145, 0.29], [0, 0.26]], 12), "metal.steel", { p: [cmp[0] - 0.75, 0, cmp[2] + 0.45] });
      k.geo(new CylinderGeometry(0.13, 0.13, 0.01, 12), "soil", { p: [cmp[0] - 0.75, 0.24, cmp[2] + 0.45] });
      if (!gh) {
        const ghp = [3.7, 0, -fz + 2.4];
        const g = k.asset("greenhouse", { p: ghp }, { state: { door: 0.7 } });
        g?.updateMatrixWorld(true);
        const door = g && anchorPosition(g, "door");
        k.spot("greenhouse", door ? [door.x, 0, door.z + 0.4] : [ghp[0], 0, ghp[2] + 2.4]);
      } else {
        glassHouse(k, -3.3, 3.3, -3.9, 2.9, [1, 2.2]);
        k.bgGeo(tileFloor(6.5, 6.7, { tile: [0.45, 0.3], colors: [10769210, 10111538, 11558208, 9324080], grout: 7233360, gap: 0.012, stagger: true, seed: k.seed, h: 0.03 }), "vc.matte", { p: [0, 0.02, -0.5] });
        stagingBench(k, -2.85, -3.6, 0.2, 1);
        stagingBench(k, 2.85, -3.6, -0.4, 5);
        k.asset("pottedPlant", { p: [-2.85, 0.03, 1.2], ry: 1 }, { variant: "monstera", state: { growth: 4 } });
        k.spot("greenhouse", [0, 0, -0.2]);
      }
      const cx = gh ? 1.85 : 3.45;
      const cz = gh ? bz + 0.55 : 0.45;
      const counter = k.asset("shopCounter", { p: [cx, 0, cz], ry: Math.PI / 2 }, { variant: "short" });
      counter?.updateMatrixWorld(true);
      const ctop = counter && anchorPosition(counter, "top");
      const cy = ctop ? ctop.y : 0.95;
      k.spot("counter", [cx, cy, cz + 0.15]);
      k.asset("cashRegister", { p: [cx - 0.05, cy, cz - 0.35], ry: -Math.PI / 2 }, { variant: "retro" });
      k.asset("priceTag", { p: [cx + 0.05, cy, cz + 0.35], ry: Math.PI / 2 }, { variant: "chalkCard" });
      k.spot("customer", [cx + 0.8, 0, cz], -Math.PI / 2);
      k.spotList("queue", gh ? [[2.7, 0, 2.5], [1.6, 0, 3.4], [1.6, 0, 4.4]] : [[cx + 1.2, 0, cz + 1], [cx + 1.25, 0, cz + 1.95], [cx + 1.15, 0, cz + 2.9]]);
      if (!gh) {
        plantStand(k, fx - 1.1, 2.1, -Math.PI / 2);
        bucketStand(k, fx - 0.9, -0.4);
        fruitTree(k, [5.2, 0, 4.4], 0.8, 5);
        k.asset("signboard", { p: [gateX + 1, 0, fz - 1.1], ry: -0.4 }, { variant: "aFrame", params: { text: "SEEDS & PLANTS" } });
      } else {
        plantStand(k, 1.4, -0.2, -Math.PI / 2);
        k.asset("signboard", { p: [gateX - 0.9, 0, 3.6], ry: 0.2 }, { variant: "aFrame", params: { text: "GREENHOUSE" } });
      }
      picketRun(k, [-fx, 0, -fz], [fx, 0, -fz]);
      picketRun(k, [-fx, 0, -fz], [-fx, 0, fz]);
      picketRun(k, [fx, 0, -fz], [fx, 0, fz]);
      picketRun(k, [-fx, 0, fz], [gateX - 0.6, 0, fz]);
      picketRun(k, [gateX + 0.6, 0, fz], [fx, 0, fz]);
      k.geo(rbox(0.06, 0.9, 1.1, 0.01), "wood.painted", { p: [gateX + 0.6 - 0.06, 0.5, fz - 0.55], r: [0, 0, 0] });
      k.spot("gate", [gateX, 0, fz]);
      k.solid([k.w, 1.1, 0.2], [0, 0.55, -fz]);
      k.solid([0.2, 1.1, k.d], [-fx, 0.55, 0]);
      k.solid([0.2, 1.1, k.d], [fx, 0.55, 0]);
      const seg = (x, z, x0, x1, z0, z1, r) => Math.max(0, 1 - Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1)) / r);
      if (!gh) lawn(k, k.w, k.d, (x, z) => Math.max(seg(x, z, -0.6, 0.6, pathZ0, bz + 0.6, 0.9), seg(x, z, -1, 1, bz - 0.4, bz + 1.6, 1), seg(x, z, gateX - 0.5, gateX + 0.5, 2.6, fz, 0.7) * 0.8, seg(x, z, cx - 0.4, cx + 1.4, cz - 0.5, cz + 3, 0.6) * 0.7));
      herbBed(k, [-2.5, 0, 4.4], 0.6, 31);
      shrub(k, [-1.2, 0, 5.6], 0.75, 3);
      shrub(k, [5.95, 0, -2], 0.65, 6);
      for (let i = 0; i < 4; i++) flowerClump(k, [-1.6 + i * 0.32, 0, 5.05 + 0.1 * Math.sin(i * 2)], 1.1, 40 + i);
      for (let i = 0, n = k.n(300); i < n; i++) {
        const x = k.range(-fx + 0.3, fx - 0.3);
        const z = k.range(-fz + 0.3, fz - 0.3);
        if (Math.abs(x) < 3.1 && z < bz + 2 && z > pathZ0) continue;
        if (x < -3.4 && z > rz0 - 0.4 && z < rz1 + 0.4) continue;
        if (Math.abs(x - gateX) < 0.7 && z > 2.4) continue;
        if (Math.abs(x) < 0.7) continue;
        if (Math.hypot(x - 1.5, z + fz - 1.45) < 0.9 || Math.hypot(x + 2.5, z - 4.4) < 0.75) continue;
        if (x > cx - 0.5 && x < cx + 0.5 && Math.abs(z - cz) < 0.7) continue;
        grassTuft(k, [x, 0, z], 0.8 + k.rnd() * 0.7, i);
      }
      let fi = 0;
      for (let x = -fx + 0.4; x < fx - 0.3; x += 0.45) if (Math.abs(x - gateX) > 1) flowerClump(k, [x, 0, fz - 0.35 + 0.08 * Math.sin(x * 3)], 1 + 0.25 * hash(fi), fi++);
      for (let z = -fz + 0.5; z < fz - 3.4; z += 0.45) flowerClump(k, [fx - 0.35, 0, z], 1 + 0.25 * hash(fi), fi++);
      for (let x = -fx + 0.4; x < fx - 0.3; x += 0.55) if (x > -2.2 && x < 1.6) flowerClump(k, [x, 0, -fz + 0.35], 1.1, fi++);
      if (!gh) [-0.45, -0.15, 0.15, 0.45].forEach((dx, i) => sunflower(k, [dx, 0, pathZ0 - 0.3 - i % 2 * 0.12], 0.75 + 0.1 * i, i + 20));
      const nt = k.n(22);
      for (let i = 0; i < nt; i++) {
        const a = i / nt * Math.PI * 2 + k.rnd() * 0.2;
        const r = S / 2 + 3.5 + k.rnd() * 8;
        lowTree(k, k.onGround(Math.cos(a) * r, Math.sin(a) * r), 0.9 + k.rnd() * 0.7, i);
      }
      k.instances("tree", [{ p: k.onGround(-1.5, -fz - 3), ry: 0.3, s: 1.2 }], { variant: "oak", seed: 6 });
      lowTree(k, k.onGround(-fx - 2.2, -2.5), 1.3, 7);
      k.instances("tree", [{ p: k.onGround(fx + 2.4, -3.5), ry: 2, s: 1 }], { variant: "round", seed: 2 });
      for (let i = 0; i < k.n(16); i++) {
        const a = i / k.n(16) * Math.PI * 2 + k.rnd() * 0.3;
        const r = S / 2 + 1 + k.rnd() * 1.2;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        if (z > fz && Math.abs(x - gateX) < 2) continue;
        shrub(k, k.onGround(x, z, -0.05), 0.8 + k.rnd() * 0.6, i);
      }
      const bfp = [-2.4, 0, bz + 0.5];
      k.geo(rod([bfp[0], 0, bfp[2]], [bfp[0], 1.75, bfp[2]], 0.025, 0.02, 6), "metal.dark");
      k.geo(rod([bfp[0], 1.72, bfp[2]], [bfp[0] + 0.3, 1.72, bfp[2]], 0.012, 0.012, 5), "metal.dark");
      k.asset("birdFeeder", { p: [bfp[0] + 0.3, 1.36, bfp[2]] }, { state: { fill: 0.7 } });
      [[-1.4, 0.9, -1.4], [1.6, 1.1, -2.6], [-4.6, 1, 0.5], [0.6, 1.25, -0.4], [2.9, 0.9, -0.2]].forEach((p, i) => butterfly(k, p, i * 1.7, i % 2 ? 16052454 : 15764e3));
      k.asset("bench", { p: [fx - 0.7, 0, -4.2], ry: -Math.PI / 2 }, { variant: "plain" });
      k.env({ sky: 9421804, horizon: 14675701, ground: 7309896, background: 13624562, fog: { color: 14215406, near: 30, far: 110 }, ibl: 0.75 });
      k.hemi(15004159, 7109188, 0.85);
      k.sun(16773330, 2.3, [0.55, 0.85, 0.45], { span: 11 });
    }
  }
};
export {
  gardenPlots
};
