/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
  InstancedMesh,
  Object3D,
  OctahedronGeometry,
  PlaneGeometry,
  SphereGeometry
} from "@iwsdk/core";
import { anchorPosition, makeAsset } from "../asset.js";
import { merge, noise3, rbox, rod } from "../core.js";
import { tileFloor } from "../kit-ctx.js";
import { colorMat, doubleSided, M } from "../look.js";
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const rgb = (c) => {
  const k = new Color(c);
  return [k.r, k.g, k.b];
};
const VC = { matte: "vc.matte", satin: "vc.satin", gloss: "vc.gloss", flat: "vc.flat" };
function tintGeo(g, c) {
  const p = g.getAttribute("position");
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const [r, gg, b] = rgb(typeof c === "number" ? c : c(p.getX(i), p.getY(i), p.getZ(i)));
    col.set([r, gg, b], i * 3);
  }
  g.setAttribute("color", new BufferAttribute(col, 3));
  return g;
}
function vcGeo(k, g, color, fin = "satin", tf, bg = false) {
  tintGeo(g, color);
  if (bg) k.bgGeo(g, VC[fin], tf);
  else k.geo(g, VC[fin], tf);
}
function bake(k, cache, id, pl, opts, onAnchors) {
  let a;
  try {
    a = makeAsset(id, { theme: k.theme, ...opts });
  } catch (error) {
    console.warn(`[kit ${k.id}] asset "${id}" failed:`, error.message);
    return;
  }
  a.position.set(pl.p[0], pl.p[1], pl.p[2]);
  a.rotation.set(pl.rx ?? 0, pl.ry ?? 0, 0, "YXZ");
  if (pl.s !== void 0) a.scale.setScalar(pl.s);
  a.updateMatrixWorld(true);
  onAnchors?.(a);
  const keep = [];
  a.traverse((o) => {
    const m = o;
    if (!m.isMesh || m.name === "hit") return;
    for (let p = m; p; p = p.parent) if (!p.visible) return;
    const mat = m.material;
    if (Array.isArray(mat) || m.isInstancedMesh || mat.map) {
      keep.push(m);
      return;
    }
    const sm = mat;
    const key = [sm.color?.getHexString(), sm.emissive?.getHexString(), sm.emissiveIntensity, sm.roughness, sm.metalness, sm.vertexColors, sm.transparent, sm.opacity, sm.side, sm.flatShading].join("|");
    let shared = cache.get(key);
    if (!shared) {
      shared = sm;
      cache.set(key, sm);
    }
    const g = m.geometry.clone().applyMatrix4(m.matrixWorld);
    if (shared.transparent) k.bgGeo(g, shared);
    else k.geo(g, shared);
  });
  for (const m of keep) {
    const c = m.clone();
    m.matrixWorld.decompose(c.position, c.quaternion, c.scale);
    k.add(c);
  }
}
function honeyFrame(k, p, ry, flat) {
  const W = 0.48;
  const H = 0.23;
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  const tf = (lx, ly, lz) => {
    const [x, y, z] = flat ? [lx, lz, -ly] : [lx, ly, lz];
    return { p: [p[0] + c * x + s * z, p[1] + y, p[2] - s * x + c * z], r: flat ? [-Math.PI / 2, ry, 0] : [0, ry, 0] };
  };
  const off = flat ? 0.014 : H / 2 + 0.012;
  const ly0 = flat ? 0 : off;
  const lz0 = flat ? off : 0;
  const at = (lx, ly, lz = 0) => tf(lx, ly0 + ly, lz0 + lz);
  const wood = "wood.light";
  k.geo(new BoxGeometry(W + 0.06, 0.022, 0.026), wood, at(0, H / 2));
  k.geo(new BoxGeometry(W - 0.02, 0.012, 0.022), wood, at(0, -H / 2));
  for (const sx of [-1, 1]) k.geo(new BoxGeometry(0.012, H, 0.024), wood, at(sx * (W - 0.02) / 2, 0));
  vcGeo(k, new BoxGeometry(W - 0.035, H - 0.02, 0.016), 9064208, "satin", at(0, 0));
  const R = 0.0105;
  for (let row = 0; row * R * 1.6 < H - 0.035; row++) {
    const ly = -H / 2 + 0.022 + row * R * 1.6;
    for (let q = 0; q * R * 1.85 < W - 0.05; q++) {
      const lx = -W / 2 + 0.03 + q * R * 1.85 + (row % 2 ? R * 0.92 : 0);
      if (lx > W / 2 - 0.03) continue;
      const arch = Math.hypot(lx / (W * 0.42), (ly - H * 0.18) / (H * 0.62)) < 1 && k.rnd() > 0.06;
      for (const side of flat ? [1] : [1, -1]) {
        const g = new CircleGeometry(R * 0.9, 6);
        if (side < 0) g.rotateY(Math.PI);
        if (arch) vcGeo(k, g, 16111242, "satin", at(lx, ly, side * 85e-4));
        else vcGeo(k, g, 14256662, "gloss", at(lx, ly, side * 85e-4));
      }
    }
  }
}
function lavender(k, x, y, z, s, bloom) {
  const g = new IcosahedronGeometry(0.28 * s, 0);
  g.scale(1, 0.6, 1);
  vcGeo(k, g, 9085818, "flat", { p: [x, y + 0.1 * s, z] });
  const n = 9;
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2 + k.rnd();
    const r = (0.08 + k.rnd() * 0.14) * s;
    const h = (0.32 + k.rnd() * 0.16) * s;
    vcGeo(k, new ConeGeometry(0.03 * s, 0.13 * s, 5, 1), bloom, "matte", { p: [x + Math.cos(a) * r, y + h, z + Math.sin(a) * r], r: [Math.sin(a) * 0.25, 0, -Math.cos(a) * 0.25] });
  }
}
function grassClumps(k, pts, color, tall = 1, blades = 4) {
  const pos = [];
  const nor = [];
  for (const [x, y, z] of pts) {
    const n = blades + Math.floor(k.rnd() * 3);
    for (let i = 0; i < n; i++) {
      const a = k.rnd() * Math.PI;
      const h = (0.14 + k.rnd() * 0.2) * tall;
      const w = 0.025;
      const cx = x + (k.rnd() - 0.5) * 0.2;
      const cz = z + (k.rnd() - 0.5) * 0.2;
      const lean = (k.rnd() - 0.5) * 0.14;
      const dx = Math.cos(a) * w;
      const dz = Math.sin(a) * w;
      pos.push(cx - dx, y - 0.01, cz - dz, cx + dx, y - 0.01, cz + dz, cx + lean * Math.sin(a), y + h, cz - lean * Math.cos(a));
      for (let j = 0; j < 3; j++) nor.push(0, 1, 0);
    }
  }
  if (!pos.length) return;
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("normal", new BufferAttribute(new Float32Array(nor), 3));
  k.bgGeo(g, doubleSided(colorMat(color, "matte")));
}
function flowerHeads(k, heads) {
  for (const h of heads) {
    const g = new OctahedronGeometry(h.s, 0);
    g.scale(1, 0.5, 1);
    vcGeo(k, g, h.c, "matte", { p: h.p, r: [0, k.rnd() * 6.28, 0] }, true);
  }
}
function lowTree(k, x, z, s, leaf, fruit = false) {
  const y = k.surfaceAt(x, z) - 0.05;
  const h = (1.6 + k.rnd() * 0.6) * s;
  k.geo(rod([x, y, z], [x, y + h, z], 0.13 * s, 0.08 * s, 6), "bark");
  for (let i = 0; i < 3; i++) {
    const r = (1.05 - i * 0.15) * s * (0.85 + k.rnd() * 0.3);
    const g = new IcosahedronGeometry(r, 0);
    const pa = g.getAttribute("position");
    const sd = k.seed + Math.floor(x * 13 + z * 7) + i;
    for (let v = 0; v < pa.count; v++) {
      const f = 0.85 + 0.3 * noise3(pa.getX(v) * 1.7 + 3, pa.getY(v) * 1.7, pa.getZ(v) * 1.7, sd);
      pa.setXYZ(v, pa.getX(v) * f, pa.getY(v) * f * 0.85, pa.getZ(v) * f);
    }
    g.computeVertexNormals();
    const a = k.rnd() * Math.PI * 2;
    const off = i === 0 ? 0 : 0.55 * s;
    const cx = x + Math.cos(a) * off;
    const cy = y + h + r * 0.5 + i * 0.3 * s;
    const cz = z + Math.sin(a) * off;
    vcGeo(k, g, leaf, "flat", { p: [cx, cy, cz] });
    if (fruit) {
      for (let j = 0; j < 5; j++) {
        const fa = k.rnd() * Math.PI * 2;
        const fb = (k.rnd() - 0.3) * 1.2;
        vcGeo(k, new IcosahedronGeometry(0.06 * s, 0), 14172204, "satin", { p: [cx + Math.cos(fa) * Math.cos(fb) * r * 0.9, cy + Math.sin(fb) * r * 0.75, cz + Math.sin(fa) * Math.cos(fb) * r * 0.9] });
      }
    }
  }
}
function hillRing(k) {
  const seg = 96;
  const layers = [
    { r: 80, hMin: 10, hMax: 24, top: 12044724, foot: 10928028, sd: 41 },
    { r: 58, hMin: 4, hMax: 12, top: 8824936, foot: 7313232, sd: 23 }
  ];
  const pos = [];
  const col = [];
  const idx = [];
  for (const L of layers) {
    const base = pos.length / 3;
    const ct = rgb(L.top);
    const cf = rgb(L.foot);
    for (let i = 0; i <= seg; i++) {
      const a = i / seg * Math.PI * 2;
      const cx = Math.cos(a);
      const sz = Math.sin(a);
      const h = L.hMin + (L.hMax - L.hMin) * (0.65 * noise3(cx * 1.6 + 5, 0, sz * 1.6, L.sd) + 0.35 * noise3(cx * 5 + 2, 1, sz * 5, L.sd + 1));
      pos.push(cx * L.r, -1.2, sz * L.r, cx * L.r, h, sz * L.r);
      col.push(...cf, ...ct);
    }
    for (let i = 0; i < seg; i++) {
      const a0 = base + i * 2;
      idx.push(a0, a0 + 1, a0 + 2, a0 + 1, a0 + 3, a0 + 2);
    }
  }
  const gb = pos.length / 3;
  const gIn = rgb(8365650);
  const gOut = rgb(10731398);
  for (let i = 0; i <= seg; i++) {
    const a = i / seg * Math.PI * 2;
    pos.push(Math.cos(a) * 24, -0.5, Math.sin(a) * 24, Math.cos(a) * 82, -0.7, Math.sin(a) * 82);
    col.push(...gIn, ...gOut);
  }
  for (let i = 0; i < seg; i++) {
    const a0 = gb + i * 2;
    idx.push(a0, a0 + 2, a0 + 1, a0 + 1, a0 + 2, a0 + 3);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const nr = g.getAttribute("normal");
  for (let i = 0; i < nr.count; i++) nr.setXYZ(i, 0, 1, 0);
  k.bgGeo(g, "vc.matte");
  const firs = [6063712, 6984040, 5602648];
  for (let i = 0; i < k.n(70); i++) {
    const a = k.rnd() * Math.PI * 2;
    const r = 44 + k.rnd() * 9;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const h = 5 + k.rnd() * 5;
    const ry = k.rnd() * 6;
    if (k.chance(0.35)) {
      const cr = h * 0.32;
      const og = new IcosahedronGeometry(cr, 0);
      og.scale(1, 0.8, 1);
      vcGeo(k, og, 8035682, "flat", { p: [x, h * 0.55 - 0.6, z], r: [0, ry, 0] }, true);
      continue;
    }
    const fc = firs[i % 3];
    for (let t = 0; t < 3; t++) {
      const th = h * (0.5 - t * 0.09);
      vcGeo(k, new ConeGeometry(h * (0.3 - t * 0.07), th, 6, 1), fc, "flat", { p: [x, -0.6 + h * (0.22 + t * 0.25) + th / 2 - h * 0.12, z], r: [0, ry + t, 0] }, true);
    }
  }
}
function beeSwarms(k, centres, scale) {
  const src = beeMesh();
  const bees = [];
  for (const s of centres) {
    for (let i = 0; i < s.n; i++) bees.push({ c: s.c, r: s.r * (0.3 + k.rnd() * 0.7), w: (0.6 + k.rnd() * 1.2) * (k.chance(0.5) ? 1 : -1), ph: k.rnd() * 6.28, sq: 0.5 + k.rnd() * 0.5, h: (k.rnd() - 0.4) * s.r * 0.7 });
  }
  if (!bees.length) return;
  const holder = new Object3D();
  holder.name = "bees";
  const im = new InstancedMesh(src.geo, src.mat, bees.length);
  im.name = "bees";
  im.castShadow = false;
  im.frustumCulled = false;
  holder.add(im);
  const dummy = new Object3D();
  const pose = (t) => {
    bees.forEach((b, i) => {
      const a = b.ph + t * b.w * 2.2;
      dummy.position.set(b.c[0] + Math.cos(a) * b.r, b.c[1] + b.h + Math.sin(a * 2.3 + b.ph) * 0.04, b.c[2] + Math.sin(a) * b.r * b.sq);
      dummy.rotation.set(0, -a + (b.w > 0 ? Math.PI : 0), 0);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
    });
    im.instanceMatrix.needsUpdate = true;
  };
  pose(0);
  k.add(holder);
  k.animate(pose);
}
function beeMesh() {
  const ab = new SphereGeometry(42e-4, 6, 4);
  ab.scale(1, 0.95, 1.6);
  ab.translate(0, 0, -4e-3);
  tintGeo(ab, (_x, _y, z) => Math.floor((z + 0.012) / 24e-4) % 2 ? 1708550 : 16103452);
  const th = tintGeo(new SphereGeometry(34e-4, 5, 3).translate(0, 4e-4, 26e-4), 9067558);
  const hd = tintGeo(new SphereGeometry(24e-4, 4, 3).translate(0, 0, 65e-4), 1446154);
  const wings = [];
  for (const sx of [-1, 1]) {
    const w = new CircleGeometry(55e-4, 5);
    w.rotateX(-Math.PI / 2);
    w.scale(1, 1, 0.45);
    w.rotateY(sx * 0.5);
    w.translate(sx * 5e-3, 35e-4, 5e-4);
    wings.push(tintGeo(w, 16054527));
  }
  for (const g of [ab, th, hd, ...wings]) g.deleteAttribute("uv");
  return { geo: merge([ab, th, hd, ...wings], true), mat: doubleSided("vc.satin") };
}
function honeyJar(k, p, s = 1, label = 16050898) {
  const [x, y, z] = p;
  vcGeo(k, new CylinderGeometry(0.04 * s, 0.038 * s, 0.088 * s, 14), 14256662, "gloss", { p: [x, y + 0.044 * s, z] });
  vcGeo(k, new CylinderGeometry(0.034 * s, 0.04 * s, 0.014 * s, 14), 13203984, "gloss", { p: [x, y + 0.095 * s, z] });
  vcGeo(k, new CylinderGeometry(0.0405 * s, 0.0405 * s, 0.042 * s, 14, 1, true), label, "matte", { p: [x, y + 0.046 * s, z] });
  k.geo(new CylinderGeometry(0.036 * s, 0.036 * s, 0.02 * s, 14), "metal.gold", { p: [x, y + 0.111 * s, z] });
}
function yardHive(k, p, ry, body, sup, supers) {
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  const at = (lx, ly, lz) => ({ p: [p[0] + c * lx + s * lz, p[1] + ly, p[2] - s * lx + c * lz], r: [0, ry, 0] });
  const dark = 2759954;
  k.geo(new BoxGeometry(0.52, 0.045, 0.56), "wood.mid", at(0, 0.022, 0.04));
  let y = 0.045;
  vcGeo(k, rbox(0.5, 0.24, 0.42, 6e-3), body, "satin", at(0, y + 0.12, 0));
  vcGeo(k, new BoxGeometry(0.3, 0.018, 0.01), dark, "matte", at(0, y + 0.012, 0.211));
  for (const sx of [-1, 1]) vcGeo(k, new BoxGeometry(0.01, 0.025, 0.11), dark, "matte", at(sx * 0.251, y + 0.17, 0));
  y += 0.24;
  for (let i = 0; i < supers; i++) {
    vcGeo(k, rbox(0.5, 0.165, 0.42, 6e-3), i % 2 ? body : sup, "satin", at(0, y + 0.0825, 0));
    for (const sx of [-1, 1]) vcGeo(k, new BoxGeometry(0.01, 0.02, 0.1), dark, "matte", at(sx * 0.251, y + 0.11, 0));
    vcGeo(k, new BoxGeometry(0.502, 6e-3, 0.422), dark, "matte", at(0, y + 3e-3, 0));
    y += 0.165;
  }
  k.geo(rbox(0.56, 0.07, 0.48, 8e-3), "metal.brushed", at(0, y + 0.03, 0));
  y += 0.065;
  vcGeo(k, rbox(0.2, 0.06, 0.1, 6e-3), 10833967, "matte", at(0.05, y + 0.03, -0.04));
  const e = at(0, 0.06, 0.24).p;
  return { top: at(0, y, 0).p, entrance: e };
}
function picketFence(k, pts) {
  const white = 16052712;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, z0] = pts[i];
    const [x1, z1] = pts[i + 1];
    const L = Math.hypot(x1 - x0, z1 - z0);
    const yaw = Math.atan2(x1 - x0, z1 - z0) - Math.PI / 2;
    const ux = (x1 - x0) / L;
    const uz = (z1 - z0) / L;
    const posts = Math.max(1, Math.round(L / 2));
    for (let j = 0; j <= posts; j++) {
      const t = j / posts * L;
      const x = x0 + ux * t;
      const z = z0 + uz * t;
      const y = k.surfaceAt(x, z);
      vcGeo(k, new BoxGeometry(0.09, 1.1, 0.09), white, "satin", { p: [x, y + 0.5, z], r: [0, yaw, 0] });
      vcGeo(k, new ConeGeometry(0.07, 0.08, 4, 1), white, "satin", { p: [x, y + 1.09, z], r: [0, yaw + Math.PI / 4, 0] });
      if (j < posts) {
        const seg = L / posts;
        const mx = x + ux * seg / 2;
        const mz = z + uz * seg / 2;
        const my = k.surfaceAt(mx, mz);
        for (const h of [0.3, 0.75]) vcGeo(k, new BoxGeometry(seg, 0.06, 0.025), white, "satin", { p: [mx - uz * 0.04, my + h, mz + ux * 0.04], r: [0, yaw, 0] });
        const n = Math.floor(seg / 0.14);
        for (let q = 1; q < n; q++) {
          const tt = t + q / n * seg;
          const px = x0 + ux * tt - uz * 0.065;
          const pz = z0 + uz * tt + ux * 0.065;
          const py = k.surfaceAt(px, pz);
          vcGeo(k, new BoxGeometry(0.075, 0.9, 0.018), white, "satin", { p: [px, py + 0.45, pz], r: [0, yaw, 0] });
          vcGeo(k, new ConeGeometry(0.053, 0.08, 4, 1), white, "satin", { p: [px, py + 0.94, pz], r: [0, yaw + Math.PI / 4, 0], s: [1, 1, 0.34] });
        }
      }
    }
  }
}
function slatCrate(k, p, ry) {
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  const at = (lx, ly, lz) => ({ p: [p[0] + c * lx + s * lz, p[1] + ly, p[2] - s * lx + c * lz], r: [0, ry, 0] });
  for (const sz of [-1, 1]) for (const y of [0.05, 0.16, 0.27]) k.geo(new BoxGeometry(0.5, 0.08, 0.015), "wood.light", at(0, y, sz * 0.155));
  for (const sx of [-1, 1]) k.geo(new BoxGeometry(0.02, 0.32, 0.3), "wood.mid", at(sx * 0.24, 0.16, 0));
  k.geo(new BoxGeometry(0.48, 0.015, 0.3), "wood.light", at(0, 8e-3, 0));
}
function honeyBench(k, p) {
  const H = 0.9;
  k.geo(rbox(1.6, 0.06, 0.7, 0.012), "wood.light", { p: [p[0], p[1] + H - 0.03, p[2]] });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) k.geo(rbox(0.07, H - 0.06, 0.07, 8e-3), "wood.mid", { p: [p[0] + sx * 0.72, p[1] + (H - 0.06) / 2, p[2] + sz * 0.29] });
    k.geo(new BoxGeometry(0.05, 0.1, 0.6), "wood.mid", { p: [p[0] + sx * 0.72, p[1] + H - 0.11, p[2]] });
    k.geo(new BoxGeometry(0.05, 0.05, 0.6), "wood.mid", { p: [p[0] + sx * 0.72, p[1] + 0.2, p[2]] });
  }
  for (const sz of [-1, 1]) k.geo(new BoxGeometry(1.4, 0.1, 0.04), "wood.mid", { p: [p[0], p[1] + H - 0.11, p[2] + sz * 0.3] });
  k.geo(new BoxGeometry(1.48, 0.03, 0.6), "wood.light", { p: [p[0], p[1] + 0.24, p[2]] });
  return p[1] + H;
}
function hiveStand(k, x0, x1, z, y) {
  const len = x1 - x0;
  for (const dz of [-0.18, 0.18]) vcGeo(k, rbox(len, 0.09, 0.09, 0.01), 7230006, "matte", { p: [(x0 + x1) / 2, y + 0.245, z + dz] });
  for (let x = x0 + 0.2; x <= x1 - 0.1; x += 1) vcGeo(k, rbox(0.2, 0.2, 0.48, 0.01), 10328722, "matte", { p: [x, y + 0.1, z] });
}
function hedgeRun(k, x0, x1, z, h) {
  for (let x = x0; x < x1; ) {
    const len = Math.min(x1 - x, 1.6 + k.rnd() * 0.8);
    const g = new BoxGeometry(len, h, 0.9, Math.max(2, Math.round(len * 2)), 2, 2);
    const pa = g.getAttribute("position");
    for (let v = 0; v < pa.count; v++) {
      const vx = pa.getX(v) + x;
      const f = 0.08 * (noise3(vx * 1.3, pa.getY(v) * 2, pa.getZ(v) * 2 + z, k.seed + 31) - 0.5);
      pa.setXYZ(v, pa.getX(v) * (1 + f * 0.2), pa.getY(v) + (pa.getY(v) > 0 ? f * 2 : 0), pa.getZ(v) * (1 + f));
    }
    g.computeVertexNormals();
    const cx = x + len / 2;
    vcGeo(k, g, k.chance(0.5) ? 5211702 : 5935424, "flat", { p: [cx, k.surfaceAt(cx, z) + h / 2 - 0.05, z] }, true);
    x += len + (k.chance(0.25) ? 0.6 : 0);
  }
}
function pail(k, p) {
  const [x, y, z] = p;
  k.geo(new CylinderGeometry(0.15, 0.12, 0.27, 16, 1, true), doubleSided("metal.brushed"), { p: [x, y + 0.135, z] });
  k.geo(new CircleGeometry(0.12, 16), "metal.brushed", { p: [x, y + 4e-3, z], r: [-Math.PI / 2, 0, 0] });
  k.geo(new CylinderGeometry(0.156, 0.156, 0.016, 16, 1, true), "metal.steel", { p: [x, y + 0.265, z] });
  k.geo(new CylinderGeometry(0.128, 0.128, 0.01, 16, 1, true), "metal.steel", { p: [x, y + 0.08, z] });
  k.geo(rod([x - 0.15, y + 0.25, z], [x, y + 0.42, z], 4e-3, 4e-3, 4), "metal.dark");
  k.geo(rod([x, y + 0.42, z], [x + 0.15, y + 0.25, z], 4e-3, 4e-3, 4), "metal.dark");
}
function timberBed(k, p, ry, w = 1.2, d = 0.6) {
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  const at = (lx, ly, lz) => ({ p: [p[0] + c * lx + s * lz, p[1] + ly, p[2] - s * lx + c * lz], r: [0, ry, 0] });
  for (const h of [0.08, 0.22]) {
    for (const sz of [-1, 1]) k.geo(new BoxGeometry(w, 0.13, 0.04), "wood.mid", at(0, h, sz * (d - 0.04) / 2));
    for (const sx of [-1, 1]) k.geo(new BoxGeometry(0.04, 0.13, d - 0.08), "wood.mid", at(sx * (w - 0.04) / 2, h, 0));
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.geo(new BoxGeometry(0.06, 0.32, 0.06), "wood.dark", at(sx * (w - 0.02) / 2, 0.16, sz * (d - 0.02) / 2));
  vcGeo(k, new BoxGeometry(w - 0.08, 0.04, d - 0.08), 4863012, "matte", at(0, 0.25, 0));
  return p[1] + 0.27;
}
function stump(k, p) {
  k.geo(new CylinderGeometry(0.22, 0.27, 0.42, 10), "bark", { p: [p[0], p[1] + 0.2, p[2]] });
  vcGeo(k, new CylinderGeometry(0.2, 0.2, 0.012, 10), 14268810, "matte", { p: [p[0], p[1] + 0.416, p[2]] });
}
const apiary = {
  apiary: {
    desc: "Golden-hour apiary: honey-house porch with a workbench of honey jars, a smoker and a capped comb frame, an open inspection hive at the porch edge, rows of painted Langstroth hives on stands with bees round the entrances, a straw skep, lavender rows, sunflower border and wildflower bed, picket fence with a garden gate, hedge and flowering meadow, apple orchard, honey sale table with a sign and buyers",
    tags: ["bee", "bees", "beekeeping", "apiary", "hive", "honey", "smoker", "flowers", "garden", "meadow", "farm", "pollination", "outdoor"],
    theme: "nature",
    size: [24, 24],
    spots: {
      player: "standing at the honey workbench under the porch, facing the hive yard",
      work: "honey workbench top centre (0.9 m above the deck)",
      customer: "honey buyer at the sale table on the right of the deck, facing the player",
      queue: "buyers waiting from the garden gate to the sale table (feet points, on the deck / path)",
      ui: "left of the workbench under the porch, eye height",
      hive: "top of the open inspection hive on the front-right corner of the deck (lid off, frames exposed)",
      frames: "frame lift points of the inspection hive (list, pull up along +Y)",
      hives: "tops of the hives in the yard (list)",
      entrances: "hive entrance points in the yard (list, bee swarms fly here)",
      smoker: "bee smoker on the bench (base point)",
      jars: "honey jars on the bench (list, base points)",
      frame: "capped honey frame lying in the uncapping tray on the bench (centre)",
      stand: "honey sale table top",
      flowers: "flower bed centres (list, ground): lavender rows, sunflower border, wildflower bed",
      meadow: "flowering meadow just beyond the back fence (ground; backdrop, ~10 m from the player)",
      gate: "garden gate in the right-hand picket fence by the sale table (ground)"
    },
    build(k) {
      const S = Math.max(k.w, k.d);
      const cache = /* @__PURE__ */ new Map();
      const mr = k.mr;
      const height = (x, z) => {
        const r = Math.hypot(x, z + 2);
        return smooth(9, 22, r) * (0.8 + 2.4 * noise3(x * 0.08, 0, z * 0.08, k.seed + 5)) + smooth(6, 12, r) * 0.25 * (noise3(x * 0.3, 1, z * 0.3, k.seed + 2) - 0.5);
      };
      const dx0 = -2.6;
      const dx1 = 5;
      const dz0 = -1.6;
      const dz1 = 2.65;
      const inDeck = (x, z) => x > dx0 - 0.3 && x < dx1 + 0.3 && z > dz0 - 0.3 && z < dz1 + 0.3;
      const gateZ = -1;
      const fenceX = 5.8;
      const trackD = (x, z) => x > dx1 - 0.2 ? Math.abs(z - gateZ) : 99;
      if (!mr) {
        k.sky(6988764, 16769716, 11780732);
        hillRing(k);
        const TS = S + 30;
        const ground = k.terrain({ size: TS, res: 48, height, palette: "grass", edgeDip: 0.8, seed: k.seed + 1 });
        if (ground) {
          const res = 64;
          const g = new PlaneGeometry(TS, TS, res, res);
          g.deleteAttribute("uv");
          g.rotateX(-Math.PI / 2);
          const p = g.getAttribute("position");
          const col = new Float32Array(p.count * 3);
          const mown = rgb(9683546);
          const grass = rgb(7908165);
          const rough = rgb(9349194);
          const dirt = rgb(10123858);
          const drifts = [rgb(12032992), rgb(15258458), rgb(15919832), rgb(15243898)];
          for (let i = 0; i < p.count; i++) {
            const x = p.getX(i);
            const z = p.getZ(i);
            p.setY(i, k.surfaceAt(x, z));
            const yard = 1 - smooth(-0.5, 1.2, Math.max(Math.abs(x) - 5.5, Math.abs(z + 2.5) - 5.2));
            const rr = smooth(0.4, 0.75, noise3(x * 0.1, 3, z * 0.1, k.seed + 21));
            const v = 0.93 + 0.1 * noise3(x * 0.45, 5, z * 0.45, k.seed + 23);
            const tr = (1 - smooth(0.3, 0.8, trackD(x, z))) * (0.65 + 0.35 * noise3(x * 2, 7, z * 2, 3));
            const dn = noise3(x * 0.16, 9, z * 0.16, k.seed + 41);
            const fl = (1 - yard) * smooth(0.55, 0.7, dn) * 0.7;
            const dc = drifts[Math.floor(noise3(x * 0.07, 11, z * 0.07, k.seed + 43) * 4) % 4];
            for (let c = 0; c < 3; c++) {
              const base = grass[c] + (rough[c] - grass[c]) * rr;
              let yc = base + (mown[c] - base) * yard;
              yc += (dc[c] - yc) * fl;
              col[i * 3 + c] = (yc + (dirt[c] - yc) * tr) * v;
            }
          }
          g.setAttribute("color", new BufferAttribute(col, 3));
          g.computeVertexNormals();
          ground.geometry = g;
          ground.material = M("vc.matte");
        }
      }
      const G = (x, z) => mr ? [x, 0, z] : k.onGround(x, z);
      const deckY = mr ? 0 : 0.08;
      const benchZ = 0;
      if (!mr) {
        const dw = dx1 - dx0;
        const dd = dz1 - dz0;
        const dcx = (dx0 + dx1) / 2;
        const dz = (dz0 + dz1) / 2;
        k.geo(tileFloor(dw, dd, { tile: [dw / 2, 0.16], colors: [11569756, 10517068, 12293738, 9859402], grout: 4863268, gap: 6e-3, stagger: true, seed: k.seed }), "vc.satin", { p: [dcx, deckY, dz] });
        k.geo(new BoxGeometry(dw, deckY, dd), "wood.dark", { p: [dcx, deckY / 2 - 5e-3, dz] });
        k.floor(dw, dd, [dcx, dz], { y: deckY });
        const hw = 5.2;
        const wz = dz1;
        const wallH = 2.9;
        vcGeo(k, new BoxGeometry(hw, wallH, 0.12), 15324846, "matte", { p: [0, deckY + wallH / 2, wz + 0.06] }, true);
        for (let x = -hw / 2 + 0.2; x < hw / 2; x += 0.3) vcGeo(k, new BoxGeometry(0.05, wallH, 0.02), 14139279, "matte", { p: [x, deckY + wallH / 2, wz - 0.01] }, true);
        k.solid([hw, wallH, 0.12], [0, deckY + wallH / 2, wz + 0.06]);
        vcGeo(k, rbox(0.9, 2.05, 0.05, 0.01), 4156234, "satin", { p: [1.55, deckY + 1.03, wz - 0.03] });
        k.geo(new SphereGeometry(0.03, 8, 6), "metal.brass", { p: [1.2, deckY + 1, wz - 0.07] });
        k.geo(rbox(1.05, 0.08, 0.07, 0.01), "wood.dark", { p: [1.55, deckY + 2.1, wz - 0.04] });
        k.geo(new BoxGeometry(0.9, 0.7, 0.03), colorMat(16767130, "glow"), { p: [-1.3, deckY + 1.55, wz - 0.02] });
        k.geo(rbox(1, 0.07, 0.08, 0.01), "wood.painted", { p: [-1.3, deckY + 1.92, wz - 0.05] });
        k.geo(rbox(1.05, 0.06, 0.16, 0.01), "wood.painted", { p: [-1.3, deckY + 1.18, wz - 0.08] });
        k.geo(new BoxGeometry(0.04, 0.7, 0.05), "wood.painted", { p: [-1.3, deckY + 1.55, wz - 0.05] });
        k.geo(rbox(1.4, 0.04, 0.24, 8e-3), "wood.mid", { p: [-0.95, deckY + 0.95, wz - 0.13] });
        vcGeo(k, new BoxGeometry(0.12, wallH, 1.2), 15324846, "matte", { p: [hw / 2 + 0.06, deckY + wallH / 2, wz - 0.48] }, true);
        const roofBack = deckY + 2.95;
        const roofFront = deckY + 2.35;
        const zf = -0.95;
        const zb = wz + 0.2;
        const len = Math.hypot(zb - zf, roofBack - roofFront);
        const ang = -Math.atan2(roofBack - roofFront, zb - zf);
        const ymid = (roofBack + roofFront) / 2;
        const zmid = (zb + zf) / 2;
        vcGeo(k, new BoxGeometry(hw + 0.5, 0.05, len), 10119750, "matte", { p: [0, ymid + 0.1, zmid], r: [ang, 0, 0] }, true);
        for (let i = 0; i < 9; i++) {
          const t = (i + 0.5) / 9;
          vcGeo(k, new BoxGeometry(hw + 0.52, 0.02, 0.08), 6962472, "matte", { p: [0, roofFront + (roofBack - roofFront) * t + 0.14, zf + (zb - zf) * t], r: [ang, 0, 0] }, true);
        }
        for (let x = -hw / 2 + 0.1; x <= hw / 2; x += 0.85) k.geo(rbox(0.07, 0.14, len, 0.01), "wood.mid", { p: [x, ymid, zmid], r: [ang, 0, 0] });
        k.geo(rbox(hw + 0.3, 0.16, 0.12, 0.01), "wood.mid", { p: [0, roofFront - 0.04, zf + 0.15] });
        for (const sx of [-1, 1]) {
          k.geo(rbox(0.12, roofFront - deckY, 0.12, 0.012), "wood.mid", { p: [sx * (hw / 2 - 0.12), deckY + (roofFront - deckY) / 2, zf + 0.15] });
          k.geo(rbox(0.06, 0.6, 0.06, 6e-3), "wood.mid", { p: [sx * (hw / 2 - 0.4), roofFront - 0.3, zf + 0.15], r: [0, 0, sx * 0.8] });
        }
        const flagCols = [15905076, 16773577, 14254635];
        const flagMat = doubleSided("vc.matte");
        for (let i = 0; i < 13; i++) {
          const x = -hw / 2 + 0.35 + i * ((hw - 0.7) / 12);
          const sag = 0.12 * Math.sin(i / 12 * Math.PI);
          const fg = new BufferGeometry();
          fg.setAttribute("position", new BufferAttribute(new Float32Array([-0.08, 0, 0, 0.08, 0, 0, 0, -0.17, 0]), 3));
          fg.computeVertexNormals();
          tintGeo(fg, flagCols[i % 3]);
          k.geo(fg, flagMat, { p: [x, roofFront - 0.13 - sag, zf + 0.08] });
        }
        vcGeo(k, new BoxGeometry(dx1 - hw / 2, 0.06, 0.06), 16052712, "satin", { p: [(hw / 2 + dx1) / 2, deckY + 0.9, dz1 - 0.05] });
        for (const x of [hw / 2 + 0.9, dx1 - 0.05]) vcGeo(k, new BoxGeometry(0.07, 0.93, 0.07), 16052712, "satin", { p: [x, deckY + 0.46, dz1 - 0.05] });
        k.geo(new CylinderGeometry(6e-3, 6e-3, 0.35, 5), "rubber.black", { p: [-0.9, roofFront + 0.05, 0.6] });
        k.geo(new SphereGeometry(0.06, 10, 8), "glow.warm", { p: [-0.9, roofFront - 0.18, 0.6] });
        k.lamp([-0.9, roofFront - 0.3, 0.6], 16761466, 3, 6, 1.6);
      }
      const topY = honeyBench(k, [0, deckY, benchZ]);
      k.spot("work", [0, topY, benchZ]);
      k.spot("player", [0, deckY, benchZ + (mr ? 0.9 : 1.05)], Math.PI);
      const jars = [];
      for (let i = 0; i < 7; i++) jars.push([-0.72 + i * 0.105, topY, benchZ - 0.2]);
      jars.push([-0.66, topY, benchZ - 0.08], [-0.56, topY, benchZ - 0.06]);
      jars.forEach((p, i) => honeyJar(k, p, 1, i % 4 === 3 ? 15909198 : 16050898));
      k.spotList("jars", jars);
      const smokerP = [0.55, topY, benchZ - 0.12];
      k.asset("beeSmoker", { p: smokerP, ry: -0.6 }, { state: { smoking: true } });
      k.spot("smoker", smokerP);
      const frameP = [0.05, topY, benchZ + 0.08];
      k.geo(rbox(0.56, 0.02, 0.32, 6e-3), "metal.brushed", { p: [frameP[0], topY + 0.01, frameP[2]] });
      honeyFrame(k, [frameP[0], topY + 0.02, frameP[2]], 0, true);
      k.geo(rod([frameP[0] + 0.3, topY + 0.03, frameP[2] + 0.14], [frameP[0] + 0.46, topY + 0.03, frameP[2] + 0.2], 6e-3, 6e-3, 6), "wood.light");
      vcGeo(k, new CylinderGeometry(0.016, 0.016, 0.04, 10), 14260778, "gloss", { p: [frameP[0] + 0.28, topY + 0.03, frameP[2] + 0.13], r: [0, 0, Math.PI / 2] });
      k.spot("frame", [frameP[0], topY + 0.05, frameP[2]]);
      k.asset("puttyKnife", { p: [0.66, topY + 0.01, benchZ + 0.12], rx: -Math.PI / 2, ry: 0.4 }, { variant: "scraper" });
      k.asset("waxPot", { p: [-0.42, topY, benchZ + 0.12], ry: 2.2 });
      pail(k, [0.45, deckY + 0.255, benchZ + 0.05]);
      for (let i = 0; i < 5; i++) honeyJar(k, [-0.6 + i * 0.1, deckY + 0.255, benchZ - 0.1]);
      if (!mr) {
        const ex = [-2.1, deckY, benchZ - 0.35];
        for (let i = 0; i < 3; i++) {
          const a = i / 3 * Math.PI * 2 + 0.3;
          k.geo(rod([ex[0] + Math.cos(a) * 0.22, ex[1], ex[2] + Math.sin(a) * 0.22], [ex[0] + Math.cos(a) * 0.2, ex[1] + 0.3, ex[2] + Math.sin(a) * 0.2], 0.018, 0.018, 6), "metal.dark");
        }
        k.geo(new CylinderGeometry(0.25, 0.24, 0.62, 18), "metal.brushed", { p: [ex[0], ex[1] + 0.58, ex[2]] });
        k.geo(new CylinderGeometry(0.255, 0.255, 0.03, 18), "metal.steel", { p: [ex[0], ex[1] + 0.89, ex[2]] });
        k.geo(new BoxGeometry(0.52, 0.04, 0.05), "metal.dark", { p: [ex[0], ex[1] + 0.93, ex[2]] });
        k.geo(new CylinderGeometry(0.07, 0.07, 0.02, 14), "metal.dark", { p: [ex[0], ex[1] + 0.97, ex[2]] });
        k.geo(new BoxGeometry(0.16, 0.02, 0.025), "metal.dark", { p: [ex[0] + 0.08, ex[1] + 0.99, ex[2]] });
        k.geo(rod([ex[0] + 0.16, ex[1] + 0.99, ex[2]], [ex[0] + 0.16, ex[1] + 1.08, ex[2]], 0.012, 0.012, 6), "wood.dark");
        k.geo(new CylinderGeometry(0.025, 0.025, 0.1, 8), "metal.brass", { p: [ex[0] + 0.12, ex[1] + 0.35, ex[2] + 0.24], r: [Math.PI / 2, 0, 0] });
      }
      const insP = mr ? [1.35, 0, -0.95] : [2.1, deckY, 0.05];
      const frames = [];
      let hiveTop = [insP[0], insP[1] + 0.82, insP[2]];
      bake(k, cache, "beehive", { p: insP, ry: -0.35 }, { variant: "langstroth", state: { open: true, honey: 1 }, slots: { body: 15986658, super: 15909198 } }, (h) => {
        const t = anchorPosition(h, "top");
        if (t) hiveTop = [t.x, t.y, t.z];
        for (let i = 0; i < 9; i++) {
          const f = anchorPosition(h, `frame${i}`);
          if (f) frames.push([f.x, f.y, f.z]);
        }
      });
      k.spot("hive", hiveTop);
      k.spotList("frames", frames.length ? frames : [hiveTop]);
      if (mr) {
        k.asset("raisedBed", { p: [-1.2, 0, -1.15] });
        for (const x of [-1.6, -1.2, -0.8]) lavender(k, x, 0.3, -1.15, 0.7, 9400273);
        k.spotList("flowers", [[-1.2, 0, -1.15]]);
        k.spotList("hives", [hiveTop]);
        const ent = [insP[0] + Math.sin(-0.35) * 0.3, 0.12, insP[2] + Math.cos(-0.35) * 0.3];
        k.spotList("entrances", [ent]);
        beeSwarms(k, [{ c: [ent[0], ent[1] + 0.1, ent[2] + 0.1], n: 8, r: 0.18 }, { c: [hiveTop[0], hiveTop[1] + 0.05, hiveTop[2]], n: 6, r: 0.22 }, { c: [-1.2, 0.6, -1.15], n: 5, r: 0.3 }], 2.8);
        k.spot("customer", [0.1, 0, -1.3], k.yawTo([0.1, 0, -1.3], [0, 0, 0.9]));
        k.spotList("queue", [[0.4, 0, -1.95], [0.7, 0, -2.55], [1, 0, -3.15]]);
        k.spot("ui", [-0.9, 1.4, 0.4]);
        k.spot("stand", [-0.62, topY, benchZ - 0.14]);
        k.spot("meadow", [-1.3, 0, -2]);
        k.spot("gate", [2.2, 0, -1.7]);
        k.hemi(16774368, 9075280, 1);
        k.sun(16769712, 1.8, [0.5, 0.8, 0.4], { span: 3 });
        return;
      }
      k.spot("ui", [-1.75, deckY + 1.6, benchZ + 0.2]);
      const hiveCols = [
        [16183776, 15909198],
        [10274777, 16183776],
        [15909198, 16183776],
        [12179368, 15986658],
        [15986658, 15043162],
        [15250628, 16183776]
      ];
      const rows = [
        { z: -3.2, xs: [-2.6, -1, 0.6, 2.2] },
        { z: -5.4, xs: [-3.4, -1.8, -0.2, 1.4, 3] }
      ];
      const hives = [];
      const entrances = [];
      let ci = 0;
      for (const row of rows) {
        const y = k.surfaceAt(0, row.z);
        hiveStand(k, row.xs[0] - 0.5, row.xs[row.xs.length - 1] + 0.5, row.z, y);
        for (const x of row.xs) {
          const [body, sup] = hiveCols[ci++ % hiveCols.length];
          const p = [x, y + 0.29, row.z];
          const hv = yardHive(k, p, k.range(-0.06, 0.06), body, sup, 1 + (ci % 3 === 0 ? 0 : 1));
          hives.push(hv.top);
          entrances.push(hv.entrance);
        }
      }
      {
        const p = G(-4, -2.3);
        bake(k, cache, "beehive", { p, ry: 0.3 }, { variant: "skep", seed: 20 }, (h) => {
          const t = anchorPosition(h, "top");
          const e = anchorPosition(h, "entrance");
          hives.push(t ? [t.x, t.y, t.z] : [p[0], p[1] + 0.9, p[2]]);
          entrances.push(e ? [e.x, e.y, e.z] : [p[0], p[1] + 0.5, p[2] + 0.2]);
        });
      }
      k.spotList("hives", hives);
      k.spotList("entrances", entrances);
      const flowers = [];
      const soil = 6177840;
      for (const [ri, x] of [-5.6, -4.7].entries()) {
        const z0 = -3.4;
        const z1 = -7.4;
        vcGeo(k, new BoxGeometry(0.7, 0.12, z0 - z1 + 0.6), soil, "matte", { p: [x, k.surfaceAt(x, (z0 + z1) / 2) + 0.02, (z0 + z1) / 2] });
        for (let z = z0; z >= z1; z -= 0.5) lavender(k, x + k.range(-0.06, 0.06), k.surfaceAt(x, z) + 0.06, z, 0.95 + k.rnd() * 0.2, ri ? 9071820 : 10848992);
        flowers.push(G(x, (z0 + z1) / 2));
      }
      k.geo(new CylinderGeometry(0.2, 0.15, 0.3, 12), colorMat(12609342, "matte"), { p: [3, deckY + 0.15, -0.95] });
      lavender(k, 3, deckY + 0.28, -0.95, 0.75, 9071820);
      k.geo(new CylinderGeometry(0.2, 0.15, 0.3, 12), colorMat(12609342, "matte"), { p: [2.25, deckY + 0.15, 2.2] });
      lavender(k, 2.25, deckY + 0.28, 2.2, 0.75, 10848992);
      const sun = [];
      for (let x = -4.2; x <= 4.8; x += 0.9) sun.push({ p: G(x + k.range(-0.12, 0.12), -7.6 + k.range(-0.15, 0.15)), ry: k.range(-0.5, 0.5), s: 1.4 + k.rnd() * 0.5 });
      k.instances("flower", sun, { variant: "sunflower", seed: 3 });
      flowers.push(G(0, -7.6));
      const wfC = [3.7, -2.6];
      const wfP = G(wfC[0], wfC[1]);
      for (const [sx, sz, lx, lz] of [[0, -1, 2, 0.08], [0, 1, 2, 0.08], [-1, 0, 0.08, 1.2], [1, 0, 0.08, 1.2]]) {
        k.geo(new BoxGeometry(lx, 0.18, lz), "wood.mid", { p: [wfC[0] + sx * 0.96, wfP[1] + 0.09, wfC[1] + sz * 0.56] });
      }
      vcGeo(k, new BoxGeometry(1.86, 0.14, 1.06), 6967862, "matte", { p: [wfC[0], wfP[1] + 0.08, wfC[1]] });
      const heads = [];
      const bedCols = [16774880, 16765503, 11832038, 16748385, 16230608, 14697018];
      const bedTufts = [];
      for (let i = 0; i < k.n(130); i++) {
        const x = wfC[0] + k.range(-0.85, 0.85);
        const z = wfC[1] + k.range(-0.47, 0.47);
        const band = Math.floor((x - wfC[0] + 0.9) / 1.8 * 3 + k.range(-0.4, 0.4));
        heads.push({ p: [x, wfP[1] + 0.3 + k.rnd() * 0.25, z], c: bedCols[(Math.max(0, band) * 2 + (k.chance(0.3) ? 1 : 0)) % 6], s: 0.035 + k.rnd() * 0.02 });
        if (i % 2 === 0) bedTufts.push([x, wfP[1] + 0.15, z]);
      }
      grassClumps(k, bedTufts, 6265402, 1.6, 5);
      flowers.push(wfP);
      k.spotList("flowers", flowers);
      const rbY = timberBed(k, G(-3.3, -1.2), 0.1);
      for (const dx of [-0.38, 0.02, 0.4]) lavender(k, -3.3 + dx, rbY - 0.02, -1.2 - dx * 0.1, 0.6, 10123992);
      k.asset("wateringCan", { p: G(-3.95, -1), ry: 1.9 }, { variant: "metal" });
      const inYard = (x, z) => x > -6.9 && x < fenceX + 0.3 && z < 2.8 && z > -8.6;
      const nearHive = (x, z) => rows.some((r) => Math.abs(z - r.z) < 0.7 && x > r.xs[0] - 0.7 && x < r.xs[r.xs.length - 1] + 0.7);
      const busy = (x, z) => inDeck(x, z) || trackD(x, z) < 0.8 || nearHive(x, z) || Math.abs(x - wfC[0]) < 1.2 && Math.abs(z - wfC[1]) < 0.8 || x < -4.2 && x > -6.1 && z < -3 && z > -8 || Math.abs(x + 3.3) < 0.9 && Math.abs(z + 1.2) < 0.5;
      const meadowCols = [
        [11832038, 10121944],
        [16765503, 16774880],
        [16774880, 16249040],
        [16748385, 14697018],
        [16230608, 16774880],
        [9419007, 11832038]
      ];
      const driftC = [];
      for (let i = 0; i < 16; i++) driftC.push({ x: -9 + i % 8 * 2.6 + k.range(-0.7, 0.7), z: -9.6 - Math.floor(i / 8) * 2.6 + k.range(-0.6, 0.6), r: 0.9 + k.rnd() * 0.7, n: 70 });
      for (const [x, z] of [[-7.8, -4], [-8.2, 0.5], [7.4, -4.5], [7.8, 0.5], [-3.2, -7], [1, -6.9], [4.8, -6.8]]) driftC.push({ x, z, r: 0.8, n: 45 });
      for (const d of driftC) {
        const cs = meadowCols[Math.floor(k.rnd() * meadowCols.length)];
        for (let i = 0; i < k.n(d.n); i++) {
          const a = k.rnd() * 6.28;
          const r = Math.sqrt(k.rnd()) * d.r;
          const x = d.x + Math.cos(a) * r * 1.4;
          const z = d.z + Math.sin(a) * r * 0.8;
          if (busy(x, z)) continue;
          heads.push({ p: [x, k.surfaceAt(x, z) + 0.22 + k.rnd() * 0.22, z], c: cs[k.chance(0.75) ? 0 : 1], s: 0.045 + k.rnd() * 0.025 });
        }
      }
      for (let i = 0; i < k.n(260); i++) {
        const x = k.range(-15, 15);
        const z = k.range(-17, 9);
        if (busy(x, z) || inYard(x, z) && k.chance(0.75)) continue;
        heads.push({ p: [x, k.surfaceAt(x, z) + 0.2 + k.rnd() * 0.2, z], c: meadowCols[Math.floor(k.rnd() * 6)][0], s: 0.045 + k.rnd() * 0.02 });
      }
      flowerHeads(k, heads);
      const clumps = [];
      for (let i = 0; i < k.n(900); i++) {
        const x = k.range(-16, 16);
        const z = k.range(-17, 10);
        if (inDeck(x, z) || trackD(x, z) < 0.7 || inYard(x, z) && k.chance(0.7)) continue;
        clumps.push([x, k.surfaceAt(x, z), z]);
      }
      grassClumps(k, clumps, 6987324, 1.3);
      k.spot("meadow", G(-2, -9.6));
      picketFence(k, [[-6.6, 1.2], [-6.6, -8.3], [fenceX, -8.3], [fenceX, gateZ - 0.6]]);
      picketFence(k, [[fenceX, gateZ + 0.6], [fenceX, 2.4]]);
      k.spot("gate", G(fenceX, gateZ));
      for (const z of [gateZ - 0.6, gateZ + 0.6]) {
        const p = G(fenceX, z);
        vcGeo(k, rbox(0.12, 1.25, 0.12, 0.01), 16052712, "satin", { p: [p[0], p[1] + 0.62, p[2]] });
      }
      {
        const p = G(fenceX, gateZ - 0.55);
        const yaw = -2.2;
        const c = Math.cos(yaw);
        const s = Math.sin(yaw);
        const at = (l, h) => ({ p: [p[0] + s * l, p[1] + h, p[2] + c * l], r: [0, yaw + Math.PI / 2, 0] });
        for (const h of [0.3, 0.75]) vcGeo(k, new BoxGeometry(1, 0.06, 0.025), 16052712, "satin", at(0.52, h));
        for (let q = 0; q < 7; q++) vcGeo(k, new BoxGeometry(0.075, 0.9, 0.018), 16052712, "satin", at(0.1 + q * 0.14, 0.47));
      }
      hedgeRun(k, -12, -7.4, -9.3, 0.85);
      hedgeRun(k, 6.8, 12, -9.3, 0.85);
      hedgeRun(k, -2.5, 2, -12.6, 0.7);
      const standP = [3.4, deckY, 0.6];
      const table = k.asset("table", { p: standP, ry: Math.PI / 2 - 0.2 }, { variant: "square" });
      table?.updateMatrixWorld(true);
      const tt = table && anchorPosition(table, "top");
      const standY = tt ? tt.y : standP[1] + 0.75;
      k.spot("stand", [standP[0], standY, standP[2]]);
      vcGeo(k, new BoxGeometry(1, 0.012, 1), 16050120, "matte", { p: [standP[0], standY + 4e-3, standP[2]], r: [0, -0.2, 0] });
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) honeyJar(k, [standP[0] - 0.2 + i * 0.13, standY + 0.01, standP[2] - 0.15 + j * 0.13], 1, j === 1 ? 15909198 : 16050898);
      for (let i = 0; i < 3; i++) honeyJar(k, [standP[0] - 0.14 + i * 0.13, standY + 0.12, standP[2] - 0.02], 0.9);
      for (let i = 0; i < 9; i++) honeyJar(k, [-1.55 + i * 0.12, deckY + 0.97, 2.52], i % 3 === 2 ? 1.3 : 1);
      vcGeo(k, rbox(0.2, 0.09, 0.13, 8e-3), 4156234, "satin", { p: [standP[0] + 0.25, standY + 0.055, standP[2] + 0.22], r: [0, -0.2, 0] });
      vcGeo(k, new BoxGeometry(0.06, 4e-3, 0.01), 1710618, "matte", { p: [standP[0] + 0.25, standY + 0.1, standP[2] + 0.22], r: [0, -0.2, 0] });
      slatCrate(k, [4.4, deckY, 1.9], 0.4);
      slatCrate(k, [3.2, deckY, 1.95], -0.1);
      const cust = [4.2, deckY, 0.3];
      const custYaw = k.yawTo(cust, standP);
      k.spot("customer", cust, custYaw);
      k.asset("crowdMember", { p: cust, ry: custYaw }, { variant: "marketGoer", seed: k.seed + 3 });
      const queue = [[4.5, deckY, -0.4], [4.65, deckY, -1.1], G(5.4, gateZ)];
      k.spotList("queue", queue);
      const signP = [3.45, deckY, -0.2];
      k.asset("signboard", { p: signP, ry: k.yawTo(signP, queue[1]) }, { variant: "aFrame", params: { text: "HONEY" } });
      stump(k, G(-3.6, 1.3));
      k.asset("hayBale", { p: G(-4.4, 1.6), ry: 0.3 }, { variant: "square" });
      for (let i = 0; i < 3; i++) vcGeo(k, rbox(0.5, 0.24, 0.42, 0.01), 15986658, "satin", { p: [-2.25, deckY + 0.12 + i * 0.245, 0.75], r: [0, i * 0.05, 0] });
      k.geo(rbox(0.54, 0.05, 0.46, 0.01), "metal.brushed", { p: [-2.25, deckY + 0.76, 0.75] });
      honeyFrame(k, [-1.85, deckY, 1.05], Math.PI / 2 + 0.2, false);
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 2; j++) {
          const x = -6 + i * 4 + (j ? 2 : 0) + k.range(-0.4, 0.4);
          const z = -11.5 - j * 3.5 + k.range(-0.4, 0.4);
          lowTree(k, x, z, 1 + k.rnd() * 0.25, i % 2 ? 6265916 : 5212726, true);
        }
      }
      for (let tries = 0, placed = 0; placed < k.n(36) && tries < 2e3; tries++) {
        const a = k.rnd() * Math.PI * 2;
        const r = 13 + Math.pow(k.rnd(), 0.8) * (S / 2 + 6);
        const x = Math.cos(a) * r;
        const z = -2 + Math.sin(a) * r;
        if (z > 6 && Math.abs(x) < 6) continue;
        lowTree(k, x, z, 1.1 + k.rnd() * 0.6, placed % 3 === 0 ? 6986302 : placed % 2 ? 6265916 : 5212726);
        placed++;
      }
      for (const [x, z, sc] of [[-8.2, -2, 1.1], [8, -3.5, 1], [-7.6, 3.4, 0.9], [8, 3.6, 1.2], [-7.4, -8.9, 1], [6.6, -9, 1.1]]) {
        const y = k.surfaceAt(x, z);
        for (let i = 0; i < 3; i++) {
          const r = (0.55 - i * 0.08) * sc;
          const bx = x + (i - 1) * 0.45 * sc;
          const bz = z + (k.rnd() - 0.5) * 0.4;
          vcGeo(k, new IcosahedronGeometry(r, 1), 5212730, "flat", { p: [bx, y + r * 0.75, bz], s: [1, 0.8, 1] });
          for (let j = 0; j < 7; j++) {
            const a = k.rnd() * Math.PI * 2;
            const e = k.rnd() * 1.2;
            vcGeo(k, new OctahedronGeometry(0.06, 0), j % 2 ? 16774384 : 16238296, "matte", { p: [bx + Math.cos(a) * Math.cos(e) * r, y + r * 0.75 + Math.sin(e) * r * 0.8, bz + Math.sin(a) * Math.cos(e) * r] });
          }
        }
      }
      beeSwarms(k, [
        ...entrances.map((e) => ({ c: [e[0], e[1] + 0.08, e[2] + 0.14], n: 7, r: 0.2 })),
        { c: [hiveTop[0], hiveTop[1] + 0.06, hiveTop[2]], n: 9, r: 0.24 },
        { c: [-5.1, k.surfaceAt(-5.1, -5) + 0.6, -5], n: 5, r: 0.6 },
        { c: [wfC[0], wfP[1] + 0.6, wfC[1]], n: 4, r: 0.5 },
        { c: [0.25, topY + 0.2, benchZ - 0.05], n: 3, r: 0.25 }
      ], 2.8);
      k.instances("butterfly", [
        { p: [-4.7, k.surfaceAt(-4.7, -4) + 0.7, -4], ry: 0.8, s: 1.3 },
        { p: [3.4, wfP[1] + 0.7, -2.4], ry: 2.2, s: 1.3 }
      ], { variant: "monarch" });
      k.env({ sky: 7908832, horizon: 16769200, ground: 8034888, background: 15916216, fog: { color: 15785148, near: 24, far: 90 }, ibl: 0.75 });
      k.hemi(16772300, 6257208, 0.85);
      k.sun(16767392, 2.5, [-0.55, 0.55, -0.6], { span: 14 });
    }
  }
};
export {
  apiary
};
