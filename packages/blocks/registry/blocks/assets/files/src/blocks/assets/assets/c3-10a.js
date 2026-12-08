/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BackSide, BoxGeometry, BufferAttribute, BufferGeometry, Color, FrontSide, MeshBasicMaterial, OctahedronGeometry, PlaneGeometry } from "@iwsdk/core";
import { crease, hash3, lathe, merge, noise3, paint, petal, PI, rbox, rng, TAU, tfMatrix } from "../core.js";
import { aim, B, gripRot } from "../builder.js";
import { blob, cyl, disc, ellipsoid, faceted, rboxN, sphere, surface, sweep, torus } from "../geo.js";
import { doubleSided, M, tint, tokenColor } from "../look.js";
import { animateWater, foliage, fruit, rockBlob, trunk } from "../parts/nature.js";
import { plank } from "../parts/structure.js";
import { vessel } from "../parts/vessel.js";
const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;
function leaf(len, wid, o = {}) {
  const g = petal(len, wid, { cup: o.cup ?? 0.4, curl: o.curl ?? 0, round: o.round ?? 0, segU: o.segU ?? 4, segV: o.segV ?? 2, tipPow: o.tipPow });
  g.deleteAttribute("color");
  return dropDegenerate(g);
}
function dropDegenerate(src) {
  const g = src.index ? src.toNonIndexed() : src;
  const p = g.getAttribute("position");
  const keep = [];
  for (let t = 0; t < p.count / 3; t++) {
    const ax = p.getX(t * 3), ay = p.getY(t * 3), az = p.getZ(t * 3);
    const ux = p.getX(t * 3 + 1) - ax, uy = p.getY(t * 3 + 1) - ay, uz = p.getZ(t * 3 + 1) - az;
    const vx = p.getX(t * 3 + 2) - ax, vy = p.getY(t * 3 + 2) - ay, vz = p.getZ(t * 3 + 2) - az;
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    const l2 = Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz);
    if (cx * cx + cy * cy + cz * cz > 1e-10 * l2 * l2 && l2 > 0) keep.push(t);
  }
  if (keep.length === p.count / 3) return g;
  const out = new BufferGeometry();
  for (const name of Object.keys(g.attributes)) {
    const a = g.getAttribute(name);
    const arr = new Float32Array(keep.length * 3 * a.itemSize);
    keep.forEach((t, i) => {
      for (let k = 0; k < 3 * a.itemSize; k++) arr[i * 3 * a.itemSize + k] = a.array[t * 3 * a.itemSize + k];
    });
    out.setAttribute(name, new BufferAttribute(arr, a.itemSize));
  }
  return out;
}
function leafSurf(len, wid, o = {}) {
  const nu = o.nu ?? 10;
  const nv = o.nv ?? 4;
  const curl = o.curl ?? 0;
  const cup = o.cup ?? 0.3;
  const tp = o.tipPow ?? 0.75;
  const g = surface(
    nu,
    nv,
    (u, v) => {
      const s = v * 2 - 1;
      let w = wid * Math.pow(Math.max(0, Math.sin(PI * Math.pow(u, tp))), 0.8);
      if (o.heart) w = wid * Math.max(Math.pow(Math.max(0, Math.sin(PI * Math.pow(u, tp))), 0.7), u < 0.2 ? o.heart * (1 - u * 2) : 0);
      const x = s * w / 2;
      const y0 = len * u;
      const z0 = -cup * s * s * (w / 2);
      const a = curl * u;
      return [x, y0 * Math.cos(a) - z0 * Math.sin(a), y0 * Math.sin(a) + z0 * Math.cos(a)];
    },
    { keep: o.slits ? (i, j) => !(nv > 2 && (j === 0 || j === nv - 1) && i % 2 === 1 && i > 0 && i < nu - 1) : void 0 }
  );
  return faceted(g);
}
function limb(pts, r0, r1, radial = 7, seg = 8) {
  return faceted(sweep(pts, (t) => lerp(r0, r1, t), { seg, radial, caps: [false, true] }));
}
function orient(g, tilt, spin, p = [0, 0, 0], roll = 0) {
  if (roll) g.rotateZ(roll);
  g.rotateX(tilt);
  g.rotateY(spin);
  g.translate(p[0], p[1], p[2]);
  return g;
}
function heightfield(W, D, nx, nz, h) {
  const g = new PlaneGeometry(W, D, nx, nz);
  g.deleteAttribute("uv");
  g.rotateX(-PI / 2);
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) p.setY(i, h(p.getX(i), p.getZ(i)));
  return faceted(g);
}
function skirt(W, D, n, h) {
  const pos = [];
  const side = (ax, az, bx, bz) => {
    for (let i = 0; i < n; i++) {
      const t0 = i / n;
      const t1 = (i + 1) / n;
      const x0 = lerp(ax, bx, t0);
      const z0 = lerp(az, bz, t0);
      const x1 = lerp(ax, bx, t1);
      const z1 = lerp(az, bz, t1);
      const y0 = h(x0, z0);
      const y1 = h(x1, z1);
      pos.push(x0, 0, z0, x1, 0, z1, x1, y1, z1, x0, 0, z0, x1, y1, z1, x0, y0, z0);
    }
  };
  side(-W / 2, D / 2, W / 2, D / 2);
  side(W / 2, D / 2, W / 2, -D / 2);
  side(W / 2, -D / 2, -W / 2, -D / 2);
  side(-W / 2, -D / 2, -W / 2, D / 2);
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.computeVertexNormals();
  return g;
}
function waterMesh(b, geo, look, amp, p, name = "water", shade) {
  const flat = faceted(geo);
  if (shade) tint(flat, (x, _y, z) => shade(x, z));
  const mesh = b.mesh(name, flat, look, { p });
  mesh.userData.water = { base: Float32Array.from(flat.getAttribute("position").array), amp };
  mesh.castShadow = false;
  animateWater(mesh, 0);
  return mesh;
}
function polarDisc(seg, rings, R, y = () => 0) {
  return surface(
    seg,
    rings,
    (u, v) => {
      const a = u * TAU;
      const r = R(a) * v;
      return [Math.cos(a) * r, y(v, a), Math.sin(a) * r];
    },
    { closedU: true }
  );
}
function showStage(obj, prefix, n, v) {
  for (let i = 0; i < n; i++) {
    const p = obj.getObjectByName(`${prefix}${i}`);
    if (!p) continue;
    p.visible = i === v;
    p.scale.setScalar(i === v ? 1 : 1e-4);
  }
}
function tuft(b, p, h, look, seed, n = 5) {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const g = leaf(h * (0.6 + r() * 0.5), h * 0.09, { cup: 0.3, curl: 0.5 + r() * 0.5, segU: 3, segV: 1 });
    b.add(orient(g, 0.1 + r() * 0.3, i / n * TAU + r(), [p[0] + (r() - 0.5) * h * 0.15, p[1], p[2] + (r() - 0.5) * h * 0.15]), look);
  }
}
function rowBed(b, L, W, h, cx, seed) {
  const base = tokenColor("soil");
  const prof = (x, z) => {
    const ez = Math.abs(z) / (W / 2);
    const ex = Math.abs(x - cx) / (L / 2);
    const k = (1 - sm(0.55, 1, ez)) * (1 - sm(0.8, 1, ex));
    const furrow = -4e-3 * (0.5 + 0.5 * Math.cos(z / 0.045 * TAU)) * (1 - sm(0.4, 0.6, ez));
    return 5e-3 + Math.max(0, h * k + (k > 0.95 ? furrow : 0) + 3e-3 * (noise3(x * 30, 0, z * 30, seed) - 0.5) * k);
  };
  const g = heightfield(L, W, Math.round(L / 0.025), Math.round(W / 0.02), (x, z) => prof(x + cx, z));
  g.translate(cx, 0, 0);
  b.add(paint(g, (x, y, z) => {
    const ez = Math.abs(z) / (W / 2);
    const edge = sm(0.4, 0.55, ez) * (1 - sm(0.62, 0.75, ez));
    const groove = 0.5 + 0.5 * Math.cos(z / 0.045 * TAU);
    return base.clone().multiplyScalar((0.62 + 0.4 * sm(0, h, y)) * (1 + 0.28 * edge) * (ez < 0.45 ? 1 - 0.18 * groove : 1) * (0.93 + 0.14 * noise3(x * 50, 0, z * 50, seed)));
  }, true), "vc.flat");
  const sk = skirt(L, W, Math.round(L / 0.025), (x, z) => prof(x + cx, z));
  sk.translate(cx, 0, 0);
  b.add(paint(sk, () => base.clone().multiplyScalar(0.55), true), "vc.flat");
  const bot = new PlaneGeometry(L, W).rotateX(PI / 2);
  bot.deleteAttribute("uv");
  bot.translate(cx, 0, 0);
  b.add(paint(bot, () => base.clone().multiplyScalar(0.5), true), "vc.flat");
  return (x, z) => prof(x, z);
}
const HEAD = {
  daisy: { petal: "cotton", centre: "food.lemon", r: 0.032 },
  tulip: { petal: "food.cherry", centre: "food.lemon", r: 0.022 },
  rose: { petal: "fabric.velvet", centre: "fabric.velvet", r: 0.03 },
  sunflower: { petal: "food.lemon", centre: "food.chocolate", r: 0.11 },
  poppy: { petal: "food.orange", centre: "ink", r: 0.04 },
  lily: { petal: "foliage.flower", centre: "food.orange", r: 0.06 },
  cornflower: { petal: 5208280, centre: 2899852, r: 0.022 }
};
const PETAL_CACHE = /* @__PURE__ */ new Map();
function brightPetal(look) {
  const key = typeof look === "object" ? look.uuid : String(look);
  let m = PETAL_CACHE.get(key);
  if (!m) {
    m = doubleSided(look).clone();
    const lum = m.color.r * 0.3 + m.color.g * 0.59 + m.color.b * 0.11;
    m.emissive = m.color.clone().multiplyScalar(lum > 0.6 ? 0.45 : 0.28);
    PETAL_CACHE.set(key, m);
  }
  return m;
}
function flowerHead(b, kind, s, petalLook, centreLook) {
  const h = HEAD[kind];
  const r = h.r * s;
  const pl = brightPetal(petalLook ?? h.petal);
  const cl = centreLook ?? h.centre;
  if (kind === "daisy" || kind === "cornflower" || kind === "sunflower") {
    const rings = kind === "sunflower" ? 2 : 1;
    const n = kind === "sunflower" ? 18 : kind === "daisy" ? 14 : 10;
    for (let k = 0; k < rings; k++)
      for (let i = 0; i < n; i++) {
        const g = leaf(r * (kind === "sunflower" ? 0.75 : 1), r * (kind === "cornflower" ? 0.4 : 0.3), { cup: 0.3, curl: 0.3, segU: 3, segV: 2 });
        b.add(orient(g, -PI / 2 + 0.38 + k * 0.25, (i + k * 0.5) / n * TAU, [0, k * r * 0.03, 0]), pl);
      }
    const cr = kind === "sunflower" ? r * 0.55 : r * 0.32;
    const cg = faceted(ellipsoid(cr, cr * (kind === "sunflower" ? 0.3 : 0.5), cr, 12, 6));
    b.add(cg, cl, { p: [0, cr * 0.12, 0] });
    if (kind === "sunflower") {
      b.add(faceted(torus(cr * 0.9, cr * 0.12, 4, 18)).rotateX(PI / 2), "food.chocolate", { p: [0, cr * 0.1, 0] });
      b.add(faceted(cyl(cr * 0.9, r * 0.12, 10, cr)), "foliage.dark", { p: [0, -r * 0.14, 0] });
      for (let i = 0; i < 14; i++) b.add(orient(leaf(r * 0.45, r * 0.16, { cup: 0.3, segU: 2, segV: 1 }), -PI / 2 - 0.25, (i + 0.25) / 14 * TAU, [0, -r * 0.06, 0]), "foliage.leaf");
    }
  } else if (kind === "tulip") {
    for (let i = 0; i < 6; i++) {
      const inner = i % 2;
      const g = leaf(r * 2.5, r * 1.9, { cup: 1, curl: -0.42, round: 1, segU: 5, segV: 3 });
      const a = i / 6 * TAU;
      b.add(orient(g, 0.42, a, [Math.sin(a) * r * (inner ? 0.12 : 0.22), 0, Math.cos(a) * r * (inner ? 0.12 : 0.22)]), pl);
    }
    b.add(faceted(ellipsoid(r * 0.45, r * 0.3, r * 0.45, 8, 4)), "foliage.light", { p: [0, r * 0.05, 0] });
  } else if (kind === "rose") {
    const ringsDef = [[3, 0.05, 0.75], [5, 0.22, 0.95], [6, 0.42, 1.1], [7, 0.72, 1.15]];
    ringsDef.forEach(([n, tilt, sc], k) => {
      for (let i = 0; i < n; i++) {
        const a = i / n * TAU + k * 0.6;
        const g = leaf(r * 1.25 * sc, r * 1.3 * sc, { cup: 0.9, curl: k === 3 ? -0.55 : k === 2 ? -0.2 : 0.25, round: 0.8, segU: 3, segV: 3 });
        b.add(orient(g, tilt, a, [Math.sin(a) * r * 0.1 * k, -k * r * 0.1, Math.cos(a) * r * 0.1 * k]), pl);
      }
    });
    b.add(faceted(ellipsoid(r * 0.42, r * 0.38, r * 0.42, 6, 4)), "foliage.dark", { p: [0, -r * 0.4, 0] });
    for (let i = 0; i < 5; i++) b.add(orient(leaf(r * 0.9, r * 0.28, { cup: 0.3, curl: -0.6, segU: 2, segV: 1 }), PI * 0.62, i / 5 * TAU + 0.3, [0, -r * 0.42, 0]), "foliage.dark");
  } else if (kind === "poppy") {
    for (let i = 0; i < 4; i++) {
      const g = leaf(r * 1.1, r * 1.5, { cup: 0.7, curl: 0.2, round: 0.9, segU: 4, segV: 3 });
      b.add(orient(g, 0.75, i / 4 * TAU, [0, 0, 0]), pl);
    }
    b.add(faceted(sphere(r * 0.25, 8, 6)), "foliage.light", { p: [0, r * 0.25, 0], s: [1, 0.8, 1] });
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * TAU;
      b.add(faceted(ellipsoid(r * 0.04, r * 0.12, r * 0.04, 4, 2)), cl, { p: [Math.sin(a) * r * 0.33, r * 0.22, Math.cos(a) * r * 0.33], r: [0.7 * Math.cos(a), 0, -0.7 * Math.sin(a)] });
    }
  } else if (kind === "lily") {
    for (let i = 0; i < 6; i++) {
      const g = leaf(r * 1.3, r * (i % 2 ? 0.52 : 0.44), { cup: 0.8, curl: -0.95, segU: 7, segV: 3, tipPow: 0.8 });
      b.add(orient(g, -0.62 - i % 2 * 0.12, i / 6 * TAU + i % 2 * 0.12), pl);
    }
    b.add(faceted(lathe([[0, -r * 0.1], [r * 0.16, 0], [r * 0.1, r * 0.18], [0, r * 0.12]], 6)), "foliage.light");
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * TAU + 0.26;
      const tip = [Math.sin(a) * r * 0.36, r * 0.72, Math.cos(a) * r * 0.36];
      b.add(sweep([[0, 0, 0], [tip[0] * 0.3, r * 0.45, tip[2] * 0.3], [tip[0] * 0.8, r * 0.68, tip[2] * 0.8], tip], (t) => r * (0.035 - 0.012 * t), { seg: 6, radial: 4 }), "foliage.light");
      b.add(faceted(ellipsoid(r * 0.06, r * 0.035, r * 0.12, 5, 3)), M(9058844, "matte"), { p: [tip[0], tip[1] + r * 0.02, tip[2]], r: [0, a + PI / 2, 0] });
    }
    b.add(sweep([[0, 0, 0], [0, r * 1.15, r * 0.06]], r * 0.035, { seg: 3, radial: 4 }), "foliage.light");
    b.add(faceted(sphere(r * 0.07, 5, 4)), "foliage.light", { p: [0, r * 1.15, r * 0.06] });
  }
}
function stem(b, base, top, r, look, rnd, leaves = 2) {
  const mid = [lerp(base[0], top[0], 0.5) + (rnd() - 0.5) * 0.02, lerp(base[1], top[1], 0.5), lerp(base[2], top[2], 0.5) + (rnd() - 0.5) * 0.02];
  b.add(sweep([base, mid, top], r, { seg: 6, radial: 5 }), look);
  const len = top[1] - base[1];
  for (let i = 0; i < leaves; i++) {
    const t = 0.25 + i * 0.25;
    const p = [lerp(base[0], top[0], t), lerp(base[1], top[1], t), lerp(base[2], top[2], t)];
    b.add(orient(leaf(len * 0.3, len * 0.07, { cup: 0.5, curl: 0.6, segU: 4, segV: 2 }), 0.7, rnd() * TAU, p), look);
  }
  return top;
}
function fbm(x, z, seed, oct = 3) {
  let s = 0;
  let a = 1;
  let f = 1;
  let t = 0;
  for (let i = 0; i < oct; i++) {
    s += a * noise3(x * f, i * 3.1, z * f, seed + i * 17);
    t += a;
    a *= 0.5;
    f *= 2.03;
  }
  return s / t;
}
function groundSheet(size, res, h, tones, seed, extra) {
  const g = new PlaneGeometry(size, size, res, res);
  g.deleteAttribute("uv");
  g.rotateX(-PI / 2);
  const p = g.getAttribute("position");
  const cell = size / res;
  const e = size / 2 - 1e-4;
  for (let i = 0; i < p.count; i++) {
    const x0 = p.getX(i);
    const z0 = p.getZ(i);
    const x = Math.abs(x0) < e ? x0 + (hash3(x0, 1, z0, seed) - 0.5) * 0.6 * cell : x0;
    const z = Math.abs(z0) < e ? z0 + (hash3(x0, 2, z0, seed) - 0.5) * 0.6 * cell : z0;
    p.setXYZ(i, x, h(x, z), z);
  }
  const f = faceted(g);
  const fp = f.getAttribute("position");
  const fnrm = f.getAttribute("normal");
  const col = new Float32Array(fp.count * 3);
  const c = new Color();
  for (let i = 0; i < fp.count; i++) {
    const x = fp.getX(i);
    const z = fp.getZ(i);
    const n = fbm(x * 0.25, z * 0.25, seed + 9);
    if (n < 0.5) c.copy(tones[2]).lerp(tones[0], sm(0.36, 0.5, n));
    else c.copy(tones[0]).lerp(tones[1], sm(0.5, 0.64, n));
    c.multiplyScalar((0.94 + 0.12 * noise3(x * 1.1, 0, z * 1.1, seed + 5)) * (0.82 + 0.18 * fnrm.getY(i)));
    extra?.(x, z, c);
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  f.setAttribute("color", new BufferAttribute(col, 3));
  return f;
}
function sheetSampler(g, fallback) {
  const p = g.getAttribute("position");
  const n = p.count / 3;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < p.count; i++) {
    x0 = Math.min(x0, p.getX(i));
    x1 = Math.max(x1, p.getX(i));
    z0 = Math.min(z0, p.getZ(i));
    z1 = Math.max(z1, p.getZ(i));
  }
  const G = Math.max(1, Math.round(Math.sqrt(n / 2)));
  const cw = (x1 - x0) / G + 1e-9;
  const cd = (z1 - z0) / G + 1e-9;
  const cells = Array.from({ length: G * G }, () => []);
  for (let t = 0; t < n; t++) {
    let ax = Infinity, az = Infinity, bx = -Infinity, bz = -Infinity;
    for (let k = 0; k < 3; k++) {
      ax = Math.min(ax, p.getX(t * 3 + k));
      bx = Math.max(bx, p.getX(t * 3 + k));
      az = Math.min(az, p.getZ(t * 3 + k));
      bz = Math.max(bz, p.getZ(t * 3 + k));
    }
    for (let j = Math.max(0, Math.floor((az - z0) / cd)); j <= Math.min(G - 1, Math.floor((bz - z0) / cd)); j++)
      for (let i = Math.max(0, Math.floor((ax - x0) / cw)); i <= Math.min(G - 1, Math.floor((bx - x0) / cw)); i++) cells[j * G + i].push(t);
  }
  return (x, z) => {
    const i = Math.floor((x - x0) / cw);
    const j = Math.floor((z - z0) / cd);
    if (i < 0 || j < 0 || i >= G || j >= G) return fallback(x, z);
    for (const t of cells[j * G + i]) {
      const ax = p.getX(t * 3), az = p.getZ(t * 3);
      const bx = p.getX(t * 3 + 1), bz = p.getZ(t * 3 + 1);
      const qx = p.getX(t * 3 + 2), qz = p.getZ(t * 3 + 2);
      const det = (bz - qz) * (ax - qx) + (qx - bx) * (az - qz);
      if (Math.abs(det) < 1e-12) continue;
      const l1 = ((bz - qz) * (x - qx) + (qx - bx) * (z - qz)) / det;
      const l2 = ((qz - az) * (x - qx) + (ax - qx) * (z - qz)) / det;
      const l3 = 1 - l1 - l2;
      if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
      return l1 * p.getY(t * 3) + l2 * p.getY(t * 3 + 1) + l3 * p.getY(t * 3 + 2);
    }
    return fallback(x, z);
  };
}
function earthSkirt(W, D, n, base, h, earth, top, seed) {
  const fr = [0, 0.2, 0.5, 0.84, 1];
  const pos = [];
  const col = [];
  const shade = (k, x, z) => {
    if (k === 4) return top.clone();
    if (k === 3) return top.clone().lerp(earth, 0.6);
    const c = earth.clone().multiplyScalar(k === 2 ? 0.9 + 0.14 * noise3(x * 0.7, k, z * 0.7, seed) : 1);
    return k === 0 ? c.multiplyScalar(0.42) : k === 1 ? c.multiplyScalar(0.74) : c;
  };
  const side = (ax, az, bx, bz) => {
    for (let i = 0; i < n; i++) {
      const xs = [lerp(ax, bx, i / n), lerp(ax, bx, (i + 1) / n)];
      const zs = [lerp(az, bz, i / n), lerp(az, bz, (i + 1) / n)];
      const ys = [h(xs[0], zs[0]), h(xs[1], zs[1])];
      const y = (s, f) => lerp(base, ys[s], f) + (f > 0 && f < 1 ? 0.05 * (noise3(xs[s] * 0.9, f * 5, zs[s] * 0.9, seed) - 0.5) : 0);
      for (let k = 0; k < fr.length - 1; k++) {
        const q = [
          [xs[0], y(0, fr[k]), zs[0], k],
          [xs[1], y(1, fr[k]), zs[1], k],
          [xs[1], y(1, fr[k + 1]), zs[1], k + 1],
          [xs[0], y(0, fr[k]), zs[0], k],
          [xs[1], y(1, fr[k + 1]), zs[1], k + 1],
          [xs[0], y(0, fr[k + 1]), zs[0], k + 1]
        ];
        for (const [x, yy, z, kk] of q) {
          pos.push(x, yy, z);
          const c = shade(kk, x, z);
          col.push(c.r, c.g, c.b);
        }
      }
    }
  };
  side(-W / 2, D / 2, W / 2, D / 2);
  side(W / 2, D / 2, W / 2, -D / 2);
  side(W / 2, -D / 2, -W / 2, -D / 2);
  side(-W / 2, -D / 2, -W / 2, D / 2);
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  g.computeVertexNormals();
  return g;
}
function cobbleSetts(half, inside, at, seed) {
  const r = rng(seed);
  const px = 0.175;
  const pz = 0.155;
  const gap = 0.022;
  const tones = [tokenColor("stone.light"), tokenColor("stone.dark").lerp(tokenColor("stone.light"), 0.45), tokenColor("stone.light").lerp(tokenColor("sand"), 0.35)];
  const pos = [];
  const col = [];
  const nz = Math.ceil(half / pz);
  const nx = Math.ceil(half / px) + 1;
  for (let j = -nz; j <= nz; j++) {
    for (let i = -nx; i <= nx; i++) {
      const cx = i * px + (j % 2 ? px / 2 : 0);
      const cz = j * pz;
      if (!inside(cx, cz)) continue;
      const hx = (px - gap) / 2;
      const hz = (pz - gap) / 2;
      const dc = Math.hypot(cx, cz);
      const ang = Math.atan2(cz, cx);
      const spoke = dc > 3.4 && Math.abs(Math.sin(ang * 4)) * dc < 0.2;
      const kerb = !inside(cx, cz) || !inside(cx + Math.sign(cx) * 0.35, cz) || !inside(cx, cz + Math.sign(cz) * 0.35);
      const dark = kerb || Math.abs(dc - 3.2) < 0.2 || spoke;
      const patch = 0.92 + 0.14 * noise3(cx * 0.25, 2, cz * 0.25, seed);
      const c = (dark ? tones[1].clone().multiplyScalar(0.62) : tones[Math.floor(r() * 3) === 1 ? 0 : 2].clone()).multiplyScalar(patch * (0.92 + r() * 0.12));
      const corner = (sx, sz) => {
        const x = cx + sx * hx * (0.85 + r() * 0.2);
        const z = cz + sz * hz * (0.85 + r() * 0.2);
        return [x, at(x, z) + 8e-3 + r() * 8e-3, z];
      };
      const a = corner(-1, -1);
      const b2 = corner(1, -1);
      const cc = corner(1, 1);
      const d = corner(-1, 1);
      pos.push(...a, ...d, ...cc, ...a, ...cc, ...b2);
      const c2 = c.clone().multiplyScalar(0.9);
      col.push(c.r, c.g, c.b, c.r, c.g, c.b, c.r, c.g, c.b, c2.r, c2.g, c2.b, c2.r, c2.g, c2.b, c2.r, c2.g, c2.b);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  g.computeVertexNormals();
  return g;
}
function groundTuft(b, p, h, look, seed, n = 9) {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const g = leaf(h * (0.65 + r() * 0.45), h * 0.17, { cup: 0.35, curl: 0.6 + r() * 0.6, segU: 3, segV: 1 });
    const a = i / n * TAU + r() * 0.5;
    b.add(orient(g, 0.25 + r() * 0.45, a, [p[0] + Math.sin(a) * h * 0.18, p[1], p[2] + Math.cos(a) * h * 0.18]), look);
  }
}
function fernClump(b, p, len, look, seed, n = 7) {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const g = leafSurf(len * (0.75 + r() * 0.35), len * 0.3, { curl: 1, cup: 0.15, nu: 8, nv: 3, slits: true });
    b.add(orient(g, 0.55 + r() * 0.3, i / n * TAU + r() * 0.4, p), look);
  }
}
function fallenLog(b, a, e, rad, seed) {
  const r = rng(seed);
  const mid = [lerp(a[0], e[0], 0.5) + (r() - 0.5) * 0.1, lerp(a[1], e[1], 0.5) + 0.02, lerp(a[2], e[2], 0.5)];
  b.add(faceted(sweep([a, mid, e], (t) => rad * (1 - 0.15 * t), { seg: 6, radial: 8, caps: [true, true] })), "bark");
  const dir = [e[0] - a[0], e[1] - a[1], e[2] - a[2]];
  const l = Math.hypot(...dir);
  const dn = [dir[0] / l, dir[1] / l, dir[2] / l];
  b.add(disc(rad * 0.86, 10).rotateX(PI / 2), "wood.light", { p: [e[0] + dn[0] * 4e-3, e[1] + dn[1] * 4e-3, e[2] + dn[2] * 4e-3], r: aim(dn) });
  b.add(disc(rad * 0.98, 10).rotateX(PI / 2), "wood.light", { p: [a[0] - dn[0] * 4e-3, a[1] - dn[1] * 4e-3, a[2] - dn[2] * 4e-3], r: aim([-dn[0], -dn[1], -dn[2]]) });
  b.add(blob([l * 0.22, rad * 0.25, rad * 0.55], { seed, amp: 0.25, detail: 1, squash: 0.4 }), M(7311178, "flat"), { p: [mid[0], mid[1] + rad * 0.85, mid[2]], r: [0, -Math.atan2(dn[2], dn[0]), 0] });
  const sb = [lerp(a[0], e[0], 0.3), lerp(a[1], e[1], 0.3) + rad * 0.6, lerp(a[2], e[2], 0.3)];
  b.add(limb([sb, [sb[0] + 0.05, sb[1] + 0.35, sb[2] + 0.12]], rad * 0.3, rad * 0.18, 6, 2), "bark");
}
function stump(b, p, rad, h, seed) {
  const g = lathe([[rad * 1.35, -0.08], [rad * 1.1, 0.06], [rad, h * 0.5], [rad * 0.97, h], [0, h]], 9, 0);
  const q = g.getAttribute("position");
  for (let k = 0; k < q.count; k++) if (q.getY(k) > h - 1e-4) q.setY(k, h + 0.03 * (noise3(q.getX(k) * 20, 0, q.getZ(k) * 20, seed) - 0.5));
  b.add(faceted(g), "bark", { p });
  b.add(disc(rad * 0.88, 12), "wood.light", { p: [p[0], p[1] + h + 6e-3, p[2]] });
  b.add(torus(rad * 0.5, 6e-3, 3, 12).rotateX(PI / 2), "wood.mid", { p: [p[0], p[1] + h + 0.01, p[2]] });
}
const terrainPatch = {
  desc: 'Ground terrain patch, 20 x 20 m low-poly diorama slab: 0.4-0.8 m rolling relief with one gentle hill around a flat 4 m play area, smooth three-tone colour breakup (no grid), an earth-cut skirt, rocks, 15-25 cm tufts and plants; snow has 3-5 m pines, forest has leaf litter, fallen logs and stumps, cobble is 70 % cobbled (individual 15 cm setts on mortar) with grass at the edges. Mesh "surfaceAt" carries userData.surfaceAt(x, z) and a height grid',
  category: "nature",
  tags: ["ground", "terrain", "floor", "grass", "sand", "snow", "mars", "cobble", "forest", "landscape", "plaza"],
  variants: ["grass", "sand", "snow", "soil", "mars", "cobble", "forest"],
  anchors: ["surfaceAt", "surface", "standOn"],
  budget: "large",
  ao: false,
  params: { size: "side length in metres (default 20)", flatRadius: "flat play radius (default 4)", amp: "relief amplitude (default 0.6)", skirt: "earth-cut skirt depth in metres (default 0.8, 0 = none)" },
  gallery: { sand: { variant: "sand" }, snow: { variant: "snow" }, soil: { variant: "soil" }, mars: { variant: "mars" }, cobble: { variant: "cobble" }, forest: { variant: "forest" } },
  build(c) {
    const v = c.variant;
    const size = c.param("size", 20);
    const flatRadius = c.param("flatRadius", 4);
    const amp = c.param("amp", v === "sand" ? 0.7 : v === "cobble" ? 0.3 : 0.6);
    const seed = c.seed;
    const tk = (t) => tokenColor(t);
    const hx = -size * 0.28;
    const hz = -size * 0.25;
    const hillR = size * 0.17;
    const base = (x, z) => amp * (fbm(x * 0.14, z * 0.14, seed, 3) - 0.5) * 4 + amp * 1.6 * Math.exp(-((x - hx) ** 2 + (z - hz) ** 2) / (2 * hillR * hillR));
    const height = (x, z) => {
      let y = base(x, z) * sm(flatRadius, flatRadius * 1.7, Math.hypot(x, z));
      const e = Math.max(Math.abs(x), Math.abs(z)) / (size / 2);
      if (e > 0.85) y -= 0.25 * ((e - 0.85) / 0.15) ** 2;
      return y;
    };
    const TONES = {
      grass: [tk("grass"), tk("foliage.leaf").lerp(tk("foliage.light"), 0.3), tk("grass").lerp(tk("foliage.dark"), 0.55)],
      cobble: [tk("grass"), tk("foliage.leaf").lerp(tk("foliage.light"), 0.3), tk("grass").lerp(tk("foliage.dark"), 0.55)],
      forest: [tk("foliage.dark").lerp(tk("grass"), 0.35), tk("grass").multiplyScalar(0.85), tk("soil").lerp(tk("bark"), 0.4)],
      sand: [tk("sand"), tk("sand").lerp(new Color(16777215), 0.25), tk("sand").multiplyScalar(0.82)],
      snow: [tk("snow"), new Color(16186111), new Color(12899042)],
      soil: [tk("soil"), tk("soil").multiplyScalar(1.35), tk("soil").multiplyScalar(0.72)],
      mars: [new Color(11883310), new Color(13662789), new Color(9059106)]
    };
    const tones = TONES[v] ?? TONES.grass;
    const ca = size * 0.4375;
    const inCobble = (x, z, m = 0) => {
      const w = ca * (1 + 0.05 * (noise3(x * 0.3, 0, z * 0.3, seed + 4) - 0.5)) - m;
      return (Math.abs(x) / w) ** 4 + (Math.abs(z) / w) ** 4 < 1;
    };
    const mortar = new Color(6972506);
    const litter = [new Color(11887150), new Color(13212218), new Color(8014378)];
    const extra = v === "cobble" ? (x, z, col) => {
      if (inCobble(x, z, -0.25)) col.copy(mortar).multiplyScalar(0.9 + 0.15 * noise3(x * 2, 0, z * 2, seed));
    } : v === "forest" ? (x, z, col) => {
      const n2 = noise3(x * 1.6, 5, z * 1.6, seed + 21);
      if (n2 > 0.6) col.lerp(litter[Math.floor(hash3(Math.floor(x * 2), 0, Math.floor(z * 2), seed) * 3)], sm(0.6, 0.75, n2) * 0.7);
    } : void 0;
    const sheet = groundSheet(size, v === "cobble" ? 24 : 48, height, tones, seed, extra);
    c.b.add(sheet, "vc.flat");
    const onSheet = sheetSampler(sheet, height);
    const at = v === "cobble" ? (x, z) => onSheet(x, z) + (inCobble(x, z) ? 0.016 : 0) : onSheet;
    if (v === "cobble") c.b.add(cobbleSetts(ca * 1.05, (x, z) => inCobble(x, z, 0.12), onSheet, seed + 2), "vc.flat");
    const depth = c.param("skirt", 0.8);
    if (depth > 0) {
      const earth = v === "mars" ? new Color(9059618) : v === "sand" ? tk("sand").multiplyScalar(0.78) : v === "snow" ? tk("soil").lerp(tk("stone.dark"), 0.4) : tk("soil");
      const topC = v === "snow" ? tk("snow") : v === "sand" ? tk("sand") : v === "mars" ? new Color(11883310) : v === "soil" ? tk("soil").multiplyScalar(1.2) : tk("grass").multiplyScalar(0.85);
      c.b.add(earthSkirt(size, size, 20, -0.25 - depth, height, earth, topC, seed), "vc.flat");
    }
    const g = new BufferGeometry();
    const y0 = at(0, 0);
    g.setAttribute("position", new BufferAttribute(new Float32Array([0, y0, 0, 0, y0, 0, 0, y0, 0]), 3));
    const probe = c.b.mesh("surfaceAt", g, "vc.flat");
    probe.visible = false;
    probe.userData.surfaceAt = at;
    const n = 20;
    const hs = [];
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) hs.push(+at((i / n - 0.5) * size, (j / n - 0.5) * size).toFixed(3));
    probe.userData.heightGrid = { size, n, h: hs };
    c.b.mark("surface", [0, y0, 0]);
    c.b.mark("standOn", [0, y0, 0]);
    const r = c.rnd;
    const spots = (k, fn, inner = flatRadius * 0.9, ok) => {
      let placed = 0;
      for (let tries = 0; tries < k * 40 && placed < k; tries++) {
        const a = r() * TAU;
        const d = inner + r() * (size * 0.44 - inner);
        const x = ok ? (r() - 0.5) * size * 0.94 : Math.cos(a) * d;
        const z = ok ? (r() - 0.5) * size * 0.94 : Math.sin(a) * d;
        if (ok && !ok(x, z)) continue;
        fn(x, at(x, z), z, placed++);
      }
    };
    const rockLook = v === "mars" ? M(8010534, "flat") : v === "sand" ? "stone.light" : "stone.dark";
    if (v === "cobble") {
      const edge = (x, z) => !inCobble(x, z, -0.3);
      spots(36, (x, y, z, i) => groundTuft(c.b, [x, y - 0.01, z], 0.17 + r() * 0.08, i % 3 ? "foliage.light" : "foliage.leaf", seed + i * 3, 7), ca * 0.9, edge);
      spots(4, (x, y, z, i) => rockBlob(c.b.at({ p: [x, y - 0.06, z], r: [0, r() * TAU, 0] }), { r: 0.2 + r() * 0.12, look: rockLook, seed: seed + 40 + i, flat: 0.75 }), ca * 0.9, edge);
      return;
    }
    spots(v === "mars" ? 10 : 9, (x, y, z, i) => rockBlob(c.b.at({ p: [x, y - 0.08, z], r: [0, r() * TAU, 0] }), { r: 0.26 + r() * 0.26, look: rockLook, seed: seed + 40 + i, flat: 0.75 }), flatRadius + 1);
    spots(22, (x, y, z, i) => rockBlob(c.b.at({ p: [x, y - 0.03, z], r: [0, r() * TAU, 0] }), { r: 0.08 + r() * 0.08, look: i % 3 ? rockLook : "stone.light", seed: seed + i }));
    if (v === "grass" || v === "forest") spots(68, (x, y, z, i) => groundTuft(c.b, [x, y - 0.01, z], 0.15 + r() * 0.1, v === "forest" ? i % 2 ? "foliage.dark" : "foliage.leaf" : i % 3 ? "foliage.light" : "foliage.leaf", seed + i * 3, 9));
    if (v === "grass") {
      spots(16, (x, y, z) => {
        const hh = 0.3 + r() * 0.12;
        c.b.add(sweep([[x, y - 0.01, z], [x, y + hh, z]], 7e-3, { seg: 2, radial: 4 }), "foliage.dark");
        flowerHead(c.b.at({ p: [x, y + hh, z] }), r() > 0.5 ? "daisy" : "cornflower", 1.8);
      });
      spots(9, (x, y, z, i) => {
        const s = 0.42 + r() * 0.25;
        for (let k = 0; k < 3; k++) {
          const ss = s * (k ? 0.7 : 1);
          c.b.add(blob([ss, ss * 0.8, ss], { seed: seed + i * 5 + k, amp: 0.25, detail: 1, squash: 0.5 }), (i + k) % 2 ? "foliage.leaf" : "foliage.dark", { p: [x + (k ? (r() - 0.5) * s * 1.4 : 0), y + ss * 0.55, z + (k ? (r() - 0.5) * s * 1.4 : 0)] });
        }
      }, flatRadius + 1.5);
    }
    if (v === "snow") {
      spots(10, (x, y, z, i) => c.b.add(blob([0.6 + r() * 0.6, 0.28, 0.5 + r() * 0.4], { seed: i + 3, amp: 0.15, detail: 1, squash: 0.2 }), "snow", { p: [x, y - 0.02, z] }));
      spots(4, (x, y, z) => {
        const s = 0.6 + r() * 0.3;
        c.b.add(limb([[x, y - 0.05, z], [x, y + 0.6 * s + 0.2, z]], 0.12 * s, 0.09 * s, 6, 1), "bark");
        pineTiers(c.b.at({ p: [x, y + 0.5 * s, z], s }), 1.7, 5.2, 4, "foliage.dark", "snow", false);
      }, flatRadius + 2.5);
    }
    if (v === "forest") {
      spots(150, (x, y, z) => c.b.add(orient(leaf(0.09 + r() * 0.05, 0.06, { cup: 0.3, segU: 2, segV: 1 }), -PI / 2 + 0.12, r() * TAU, [x, y + 5e-3, z]), r() > 0.66 ? "foliage.dry" : r() > 0.5 ? M(11887150, "leaf") : M(9067054, "leaf")), flatRadius * 0.6);
      spots(3, (x, _y, z, i) => {
        const ang = r() * PI;
        const L = 1.8 + r() * 0.8;
        const dx = Math.cos(ang) * L * 0.5;
        const dz = Math.sin(ang) * L * 0.5;
        const rad = 0.16 + r() * 0.06;
        fallenLog(c.b, [x - dx, at(x - dx, z - dz) + rad * 0.75, z - dz], [x + dx, at(x + dx, z + dz) + rad * 0.75, z + dz], rad, seed + 60 + i);
      }, flatRadius + 1.5);
      spots(3, (x, y, z, i) => stump(c.b, [x, y, z], 0.24 + r() * 0.08, 0.35 + r() * 0.2, seed + 80 + i), flatRadius + 1);
      spots(8, (x, y, z, i) => fernClump(c.b, [x, y - 0.02, z], 0.45 + r() * 0.2, "foliage.leaf", seed + i), flatRadius + 0.5);
      spots(4, (x, y, z, i) => {
        const s = 0.4 + r() * 0.2;
        c.b.add(blob([s, s * 0.85, s], { seed: seed + i * 9, amp: 0.25, detail: 1, squash: 0.5 }), "foliage.dark", { p: [x, y + s * 0.6, z] });
      }, flatRadius + 2);
      spots(12, (x, y, z) => {
        c.b.add(faceted(cyl(0.022, 0.09, 6)), "paint.white", { p: [x, y - 0.01, z] });
        c.b.add(faceted(lathe([[0, 0], [0.075, 6e-3], [0.065, 0.035], [0, 0.06]], 8)), "food.cherry", { p: [x, y + 0.07, z] });
      });
    }
    if (v === "sand") {
      spots(14, (x, y, z) => c.b.add(faceted(lathe([[0, 0], [0.07, 4e-3], [0.05, 0.035], [0, 0.05]], 7)), "paint.white", { p: [x, y - 5e-3, z], r: [0.4, r() * 3, 0] }));
      spots(24, (x, y, z, i) => groundTuft(c.b, [x, y - 0.02, z], 0.35 + r() * 0.2, "foliage.dry", seed + i * 7, 9), flatRadius + 1);
      spots(2, (x, y, z) => c.b.add(limb([[x - 0.9, y + 0.05, z], [x, y + 0.12, z + 0.2], [x + 0.8, y + 0.06, z - 0.1]], 0.08, 0.04, 6, 4), M(12166796, "flat")), flatRadius + 1);
    }
    if (v === "soil") {
      spots(32, (x, y, z, i) => c.b.add(blob(0.1, { seed: i, amp: 0.3, detail: 0 }), "soil", { p: [x, y, z] }));
      spots(20, (x, y, z, i) => groundTuft(c.b, [x, y - 0.01, z], 0.18 + r() * 0.08, "foliage.dry", seed + i, 8), flatRadius + 1);
    }
  }
};
function tri(a, b, c) {
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array([...a, ...b, ...c]), 3));
  g.computeVertexNormals();
  return g;
}
const SKY_HORIZON = 12572652;
const horizonRing = {
  desc: "Horizon backdrop ring, 60 m radius (about 170 m across), 20-45 m tall, fully opaque: 2-3 closed ridge layers that fade toward the sky colour with distance and height (hills, forest), snow-capped mountains over green foothills, city skyline (facade colours, a regular grid of lit windows on the inner faces, coloured roofs, spires, paved centre plaza), open sea closed by a far hazy coastline and a headland, with islands, a striped lighthouse and sailboats. Ground (annulus + centre disc) sits at y = -0.6..-0.1 so a terrain patch on top never z-fights. Anchor horizon (centre); mesh horizonInfo carries userData { radius, innerRadius, outerRadius, skyRadius } to align it with skyDome",
  category: "nature",
  tags: ["horizon", "backdrop", "skyline", "hills", "mountains", "sea", "forest", "distance", "panorama", "city"],
  variants: ["hills", "mountains", "city", "sea", "forest"],
  anchors: ["horizon"],
  budget: "large",
  ao: false,
  params: { radius: "ring radius in metres (default 60, keep under 0.65 x the skyDome radius)", ground: "add the ground annulus and centre disc (default true)", inner: "play-area radius left flat below a terrain patch (default 11)" },
  gallery: { mountains: { variant: "mountains" }, city: { variant: "city" }, sea: { variant: "sea" }, forest: { variant: "forest" } },
  build(c) {
    const R = c.param("radius", 60);
    const Rin = c.param("inner", 11);
    const v = c.variant;
    const seed = c.seed;
    const r = c.rnd;
    const fog = new Color(SKY_HORIZON);
    const hazeBlue = new Color(10467026);
    const ig = new BufferGeometry();
    ig.setAttribute("position", new BufferAttribute(new Float32Array(9), 3));
    const info = c.b.mesh("horizonInfo", ig, "vc.flat");
    info.visible = false;
    info.userData = { radius: R, innerRadius: Rin, outerRadius: R * 1.46, skyRadius: Math.ceil(R / 0.65) };
    c.b.mark("horizon", [0, 0, 0]);
    if (c.param("ground", true) && v !== "sea") {
      const gcol = tokenColor(v === "city" ? "stone.light" : "grass");
      const gcol2 = v === "city" ? tokenColor("stone.dark") : tokenColor("foliage.leaf").multiplyScalar(0.9);
      const ann = surface(96, 6, (u, w) => {
        const a = u * TAU;
        const rr = lerp(Rin, R * (v === "city" ? 1.42 : 1.02), w);
        return [Math.cos(a) * rr, -0.6 + 0.5 * sm(0, v === "city" ? 0.2 : 0.4, w), Math.sin(a) * rr];
      }, { closedU: true });
      const gpaint = (x, _y, z) => gcol.clone().lerp(gcol2, sm(0.45, 0.6, noise3(x * 0.1, 0, z * 0.1, seed)) * 0.6).multiplyScalar(0.92 + 0.1 * noise3(x * 0.4, 1, z * 0.4, seed));
      c.b.add(paint(faceted(ann), gpaint), "vc.flat");
      const cd = faceted(polarDisc(48, 8, () => Rin - 0.02));
      if (v === "city") {
        paint(cd, (x, _y, z) => {
          const d = Math.hypot(x, z);
          const ring = Math.floor(d / 1.4);
          const sec = Math.floor((Math.atan2(z, x) + PI) / TAU * 48);
          const k = ring % 3 === 0 ? 0.82 : (ring + sec) % 2 ? 0.97 : 0.9;
          return gcol.clone().multiplyScalar(k * (0.96 + 0.06 * hash3(ring, sec, 0, seed)));
        }, true);
      } else paint(cd, gpaint);
      c.b.add(cd, "vc.flat", { p: [0, -0.6, 0] });
    }
    const aerial = (col, k) => col.clone().lerp(hazeBlue, 0.18 * k).lerp(fog, 0.5 * k);
    const band = (r0, depth, H, col, k, nu = 180) => {
      const g = surface(nu, 6, (u, w) => {
        const a = u * TAU;
        const rr = r0 + w * depth;
        const hump = Math.pow(Math.sin(w * PI), 0.55) * (w < 0.5 ? 1 : 0.6 + 0.4 * Math.sin(w * PI));
        return [Math.cos(a) * rr, H(a) * hump - 0.3, Math.sin(a) * rr];
      }, { closedU: true });
      const f = faceted(g);
      paint(f, (x, y, z) => {
        const a = Math.atan2(z, x);
        const h = Math.max(1, H(a));
        if (Math.hypot(x, z) > r0 + depth * 0.55) return col(y, h, a).multiplyScalar(0.8).lerp(fog, k * 0.3);
        return col(y, h, a).lerp(fog, k * sm(0, 1, y / h));
      });
      c.b.add(f, "vc.flat");
    };
    const ridge = (a, rr, r0, depth, H) => Math.max(0, H(a) * Math.pow(Math.sin(Math.min(1, Math.max(0, (rr - r0) / depth)) * PI), 0.55));
    const hillsH = (s, amp, freq) => (a) => amp * (0.3 + 0.6 * noise3(Math.cos(a) * freq, Math.sin(a) * freq, 0, s) + 0.25 * noise3(Math.cos(a) * freq * 3, Math.sin(a) * freq * 3, 2, s) + 0.1 * noise3(Math.cos(a) * freq * 8, Math.sin(a) * freq * 8, 4, s));
    const green = tokenColor("foliage.leaf");
    const dark = tokenColor("foliage.dark");
    const treeLine = (n, r0, r1, hmin, hvar, yAt, k) => {
      for (let i = 0; i < n; i++) {
        const a = r() * TAU;
        const rr = lerp(r0, r1, r());
        const h = hmin + r() * hvar;
        const x = Math.cos(a) * rr;
        const z = Math.sin(a) * rr;
        const y = yAt(a, rr);
        const base = r() < 0.5 ? dark : new Color(3104314);
        if (r() < 0.6) c.b.add(paint(faceted(lathe([[0, 0], [h * 0.28, h * 0.15], [0, h]], 6)), (_x, yy) => aerial(base, k).lerp(fog, k * 0.4 * sm(0, h, yy)).multiplyScalar(0.85 + 0.25 * sm(0, h, yy))), "vc.flat", { p: [x, y - 0.5, z] });
        else c.b.add(paint(blob([h * 0.3, h * 0.35, h * 0.3], { seed: i, amp: 0.15, detail: 0 }), (_x, yy) => aerial(green.clone().lerp(dark, 0.3), k).multiplyScalar(0.8 + 0.3 * sm(-h * 0.3, h * 0.3, yy))), "vc.flat", { p: [x, y + h * 0.35, z] });
      }
    };
    if (v === "hills" || v === "forest") {
      const f = v === "forest" ? 0.8 : 1;
      band(R * 1.28, R * 0.18, hillsH(seed + 3, 32 * f, 1.6), (y, h) => aerial(green.clone().lerp(dark, 0.25), 0.85).multiplyScalar(0.94 + 0.08 * (y / h)), 0.5);
      band(R * 1.1, R * 0.16, hillsH(seed + 2, 21 * f, 2.3), (y, h) => aerial(green.clone().lerp(dark, 0.15), 0.5).multiplyScalar(0.88 + 0.14 * (y / h)), 0.35);
      const nearH = hillsH(seed + 1, v === "forest" ? 7 : 11, 3);
      band(R * 0.95, R * 0.16, nearH, (y, h) => aerial(green.clone().lerp(dark, 0.35), 0.08).multiplyScalar(0.8 + 0.25 * (y / h)), 0.12);
      const nearY = (a, rr) => ridge(a, rr, R * 0.95, R * 0.16, nearH);
      if (v === "forest") {
        treeLine(300, R * 0.9, R * 1.04, 7, 6, nearY, 0.05);
        treeLine(160, R * 1.12, R * 1.2, 8, 6, (a, rr) => ridge(a, rr, R * 1.1, R * 0.16, hillsH(seed + 2, 21 * f, 2.3)) * 0.9, 0.5);
      } else {
        treeLine(130, R * 0.92, R * 1.06, 6, 6, nearY, 0.05);
        treeLine(70, R * 1.13, R * 1.2, 7, 5, (a, rr) => ridge(a, rr, R * 1.1, R * 0.16, hillsH(seed + 2, 21, 2.3)) * 0.9, 0.5);
      }
    } else if (v === "mountains") {
      band(R * 1.34, R * 0.1, hillsH(seed + 5, 24, 2), (y) => aerial(tokenColor("stone.dark"), 0.9).multiplyScalar(0.95 + y * 4e-3), 0.4);
      const peaks = [];
      const np = 34;
      for (let i = 0; i < np; i++) peaks.push([i / np * TAU + (r() - 0.5) * 0.12, R * (1.2 + r() * 0.14), 22 + r() * 24 * (0.4 + 0.6 * noise3(i * 0.3, 0, 0, seed)), 12 + r() * 9]);
      const rock2 = tokenColor("stone.dark");
      const snowC = tokenColor("snow");
      const green2 = green.clone().lerp(dark, 0.5);
      peaks.forEach(([a, rr, h, w], i) => {
        const g = lathe([[w, 0], [w * 0.75, h * 0.3], [w * 0.45, h * 0.62], [w * 0.16, h * 0.9], [0, h]], 7, 0);
        const p = g.getAttribute("position");
        for (let k = 0; k < p.count; k++) {
          const ang = Math.atan2(p.getZ(k), p.getX(k));
          const f2 = 0.75 + 0.5 * noise3(Math.cos(ang) * 2, p.getY(k) * 0.08, Math.sin(ang) * 2, seed + i);
          p.setXYZ(k, p.getX(k) * f2, p.getY(k), p.getZ(k) * f2);
        }
        const snowLine = Math.max(20, h * 0.6);
        const f = faceted(g);
        paint(f, (x, y, z) => {
          const n = noise3(x * 0.3, y * 0.3, z * 0.3, seed + i);
          if (h > 26 && y > snowLine + (n - 0.5) * 6) return aerial(snowC, 0.25);
          const tl = 9 + 9 * n;
          return aerial(rock2.clone().lerp(green2, 1 - sm(tl - 6, tl + 4, y)).multiplyScalar(0.8 + 0.3 * n + 0.2 * (y / h)), 0.4).lerp(fog, 0.2 * (y / h));
        }, true);
        c.b.add(f, "vc.flat", { p: [Math.cos(a) * rr, -0.5, Math.sin(a) * rr], r: [0, r() * TAU, 0] });
      });
      const fh = hillsH(seed + 1, 9, 3);
      band(R * 0.96, R * 0.2, fh, (y, hh) => aerial(green.clone().lerp(dark, 0.45), 0.1).lerp(aerial(green2, 0.4), 0.5 * sm(0.4, 1, y / hh)).multiplyScalar(0.8 + 0.25 * (y / hh)), 0.1);
      treeLine(110, R * 0.95, R * 1.1, 4, 5, (a, rr2) => ridge(a, rr2, R * 0.96, R * 0.2, fh), 0.1);
    } else if (v === "city") {
      const facades = [new Color(11822154), new Color(14207920), new Color(8361128), new Color(15262940), new Color(9080726)];
      const roofs = [new Color(5593182), new Color(7106420), new Color(9079950)];
      const roofAccent = [new Color(10769722), new Color(6265994), new Color(4020864)];
      const glass = new Color(6124166);
      const lit = new Color(16767370);
      for (let layer = 0; layer < 3; layer++) {
        const n = [48, 40, 34][layer];
        const k = [0.06, 0.35, 0.65][layer];
        for (let i = 0; i < n; i++) {
          const a = i / n * TAU + r() * 0.06;
          const rr = R * [0.94, 1.1, 1.28][layer] + r() * 3;
          const w = 5 + r() * 6;
          const d = 6 + r() * 3;
          const tall = r() < 0.18;
          const floors = Math.round(([3, 5, 7][layer] + r() * [5, 6, 7][layer]) * (tall ? 1.5 : 1));
          const fh = 3.2;
          const h = floors * fh;
          const g = new BoxGeometry(w, h, d, 1, 1, 1);
          g.deleteAttribute("uv");
          g.translate(0, h / 2, 0);
          const base = facades[Math.floor(r() * facades.length)];
          const accentRoof = r() < 0.18;
          const roofC = accentRoof ? roofAccent[Math.floor(r() * 3)] : roofs[Math.floor(r() * 3)];
          const litShare = 0.25 + r() * 0.3;
          const pos = [Math.cos(a) * rr, -0.3, Math.sin(a) * rr];
          const rot = [0, -a + PI / 2, 0];
          c.b.add(paint(g, (_x, y) => aerial(Math.abs(y - h) < 0.01 ? roofC : base.clone().multiplyScalar(0.72 + 0.28 * sm(0, 9, y)), k), true), "vc.flat", { p: pos, r: rot });
          const wp = [];
          const wc = [];
          const pane = (face, nb, span) => {
            for (let fl = 1; fl < floors; fl++) {
              const y0 = fl * fh + 0.8;
              const y1 = y0 + 1.6;
              for (let j = 0; j < nb; j++) {
                const u0 = -span / 2 + (j + 0.18) / nb * span;
                const u1 = -span / 2 + (j + 0.82) / nb * span;
                const col = aerial(hash3(j + face * 50, fl, 0, i + layer * 100) < litShare ? lit : glass.clone().lerp(base, 0.25), k);
                const q = [[u0, y0], [u1, y1], [u1, y0], [u0, y0], [u0, y1], [u1, y1]];
                for (const [u, yy] of q) {
                  if (face === 0) wp.push(u, yy, -d / 2 - 8e-3);
                  else if (face === 1) wp.push(w / 2 + 8e-3, yy, u);
                  else wp.push(-w / 2 - 8e-3, yy, -u);
                  wc.push(col.r, col.g, col.b);
                }
              }
            }
          };
          pane(0, Math.max(2, Math.round(w / 1.8)), w);
          const wg = new BufferGeometry();
          wg.setAttribute("position", new BufferAttribute(new Float32Array(wp), 3));
          wg.setAttribute("color", new BufferAttribute(new Float32Array(wc), 3));
          wg.computeVertexNormals();
          c.b.add(wg, "vc.flat", { p: pos, r: rot });
          const rt = [pos[0], h - 0.3, pos[2]];
          if (tall && r() < 0.7) c.b.add(paint(faceted(lathe([[w * 0.3, 0], [w * 0.22, 3], [0.2, 10], [0, 12]], 6)), () => aerial(new Color(10135218), k), true), "vc.flat", { p: rt });
          else if (accentRoof && floors < 9) c.b.add(paint(faceted(lathe([[w * 0.62, 0], [0, 3.2]], 4, 0, PI / 4)), () => aerial(roofC, k), true), "vc.flat", { p: rt, r: [0, -a + PI / 2, 0], s: [1, 1, d / w] });
          else if (r() < 0.3) c.b.add(paint(faceted(cyl(1.2, 2.2, 8)), () => aerial(new Color(7031347), k), true), "vc.flat", { p: [pos[0] + 1, h - 0.3, pos[2]] });
          else if (r() < 0.3) c.b.add(paint(faceted(cyl(0.15, 6, 4)), () => aerial(new Color(3816770), k), true), "vc.flat", { p: rt });
        }
      }
      treeLine(70, R * 0.88, R * 0.92, 4, 3, () => 0, 0.05);
    } else if (v === "sea") {
      const Rs = R * 1.46;
      const sea = tokenColor("water.sea");
      const deep = sea.clone().multiplyScalar(0.75);
      c.b.add(paint(faceted(polarDisc(48, 3, (a) => Rin + 3 + 1.2 * Math.sin(a * 3), (w) => -0.3 - 0.3 * (1 - w))), (x, _y, z) => tokenColor("sand").multiplyScalar(0.92 + 0.12 * noise3(x * 0.3, 0, z * 0.3, seed))), "vc.flat");
      const wg = surface(96, 8, (u, w) => {
        const a = u * TAU;
        const rr = lerp(Rin, Rs, w);
        return [Math.cos(a) * rr, -0.36, Math.sin(a) * rr];
      }, { closedU: true });
      c.b.add(paint(faceted(wg), (x, _y, z) => {
        const d = Math.hypot(x, z);
        return deep.clone().lerp(sea, sm(Rin, R * 0.7, d)).multiplyScalar(0.95 + 0.08 * noise3(x * 0.2, 0, z * 0.2, seed)).lerp(fog, 0.35 * sm(R * 0.9, Rs, d));
      }), M("vc.satin"));
      const coastH = (a) => {
        const n = noise3(Math.cos(a) * 2.2, Math.sin(a) * 2.2, 7, seed);
        return 1.2 + 16 * sm(0.42, 0.75, n) + 4 * noise3(Math.cos(a) * 7, Math.sin(a) * 7, 9, seed);
      };
      band(R * 1.26, R * 0.18, coastH, (y, h) => aerial(green.clone().lerp(dark, 0.2), 0.75).lerp(sea, 0.35 * (1 - sm(0, 3, y))).multiplyScalar(0.92 + 0.1 * (y / h)), 0.55);
      const headH = (a) => Math.max(0, 11 * Math.cos((a - 2.6) * 2.2)) * (0.7 + 0.6 * noise3(Math.cos(a) * 5, Math.sin(a) * 5, 3, seed)) + 0.4;
      band(R * 1.08, R * 0.14, headH, (y, h) => aerial(green.clone().lerp(dark, 0.35), 0.35).multiplyScalar(0.85 + 0.2 * (y / h)), 0.25);
      for (let k = 0; k < 5; k++) {
        const a = k * 1.3 + r() * 0.5;
        const rr = R * (0.85 + r() * 0.25);
        const kk = sm(R * 0.8, Rs, rr) * 0.6;
        const ip = [Math.cos(a) * rr, -0.4, Math.sin(a) * rr];
        const s = 12 + r() * 10;
        const ih = 6 + r() * 5;
        c.b.add(paint(blob([s, ih, s * 0.7], { seed: k + 2, amp: 0.2, detail: 1, squash: 0.1 }), (_x, y) => aerial(y < 0.8 ? tokenColor("sand") : green.clone().lerp(dark, 0.3), kk), true), "vc.flat", { p: ip });
        for (let t = 0; t < 6; t++) {
          const tx = (r() - 0.5) * 0.9;
          const tz = (r() - 0.5) * 0.9;
          const ty = ih * Math.sqrt(Math.max(0, 1 - tx * tx - tz * tz)) * 0.8 - 0.6;
          const th = 5 + r() * 3;
          c.b.add(paint(faceted(lathe([[0, 0], [th * 0.28, th * 0.18], [0, th]], 6)), () => aerial(dark, kk), true), "vc.flat", { p: [ip[0] + tx * s, ip[1] + ty, ip[2] + tz * s * 0.7] });
        }
      }
      const la = 0.9;
      const lp = [Math.cos(la) * R * 0.8, -0.36, Math.sin(la) * R * 0.8];
      c.b.add(blob([7, 2.6, 6], { seed: 9, amp: 0.25, detail: 1, squash: 0.1 }), "stone.dark", { p: [lp[0], lp[1], lp[2]] });
      c.b.add(faceted(lathe([[0, 0], [2.2, 0], [1.5, 12], [0, 12]], 12)), "paint.white", { p: [lp[0], 1.2, lp[2]] });
      for (const [y0, y1] of [[3.4, 5.6], [7.8, 10]]) {
        const ra = lerp(2.2, 1.5, y0 / 12) + 0.06;
        const rb = lerp(2.2, 1.5, y1 / 12) + 0.06;
        c.b.add(faceted(cyl(ra, y1 - y0, 12, rb)), "paint.primary", { p: [lp[0], 1.2 + y0, lp[2]] });
      }
      c.b.add(faceted(cyl(2.3, 0.4, 12)), "metal.dark", { p: [lp[0], 13.2, lp[2]] });
      c.b.add(faceted(cyl(1.1, 1.8, 8)), "glow.warm", { p: [lp[0], 13.6, lp[2]] });
      c.b.add(faceted(lathe([[0, 0], [1.5, 0], [0, 1.6]], 8)), "paint.primary", { p: [lp[0], 15.4, lp[2]] });
      for (let k = 0; k < 7; k++) {
        const a = r() * TAU;
        const rr = R * (0.4 + r() * 0.5);
        const bb = c.b.at({ p: [Math.cos(a) * rr, -0.36, Math.sin(a) * rr], r: [0, r() * TAU, 0], s: 1.6 });
        bb.add(faceted(lathe([[0, -0.6], [1, -0.4], [1.2, 0.6], [0, 0.7]], 8)), k % 2 ? "paint.white" : "paint.primary", { s: [1, 1, 3] });
        bb.add(cyl(0.1, 8, 5), "wood.dark", { p: [0, 0.6, 0.4] });
        bb.add(tri([0, 1.1, 0.42], [0, 8.4, 0.42], [0, 1.1, -2.8]), doubleSided("cotton"));
        bb.add(tri([0, 1, 0.45], [0, 7.6, 0.42], [0, 1, 3.2]), doubleSided(k % 3 === 0 ? "fabric.accent" : "cotton"));
      }
    }
  }
};
const SKY = {
  day: { hor: SKY_HORIZON, zen: 4887256, sun: 16774864, elev: 0.62, top: 16777215, under: 11845840, clouds: 14 },
  sunset: { hor: 16756848, zen: 4609434, sun: 16757575, elev: 0.12, top: 16765624, under: 10975642, clouds: 11 },
  night: { hor: 2372442, zen: 461596, sun: 15659775, elev: 0.75, top: 6978208, under: 3818854, clouds: 5 },
  storm: { hor: 6975865, zen: 2567219, sun: 14212580, elev: 0.8, top: 7370884, under: 3159358, clouds: 22 }
};
function cloudGeo(w, seed, top, under) {
  const r = rng(seed);
  const n = 3 + Math.floor(r() * 3);
  const out = [];
  const base = -w * 0.04;
  const H = w * 0.42;
  const add = (rr, cx, cy, cz, k) => {
    const g = blob([rr, rr * 0.9, rr * 0.85], { seed: seed * 7 + k, amp: 0.14, detail: 1, smoothDeg: 85 });
    g.translate(cx, cy, cz);
    const p = g.getAttribute("position");
    for (let i = 0; i < p.count; i++) if (p.getY(i) < base) p.setY(i, base);
    const pg = paint(g, (_x, y) => under.clone().lerp(top, sm(base, base + H * 0.75, y)));
    const nn = pg.getAttribute("normal");
    for (let i = 0; i < nn.count; i++) {
      const x = nn.getX(i);
      const y = nn.getY(i) + 1.2;
      const z = nn.getZ(i);
      const l = Math.hypot(x, y, z);
      nn.setXYZ(i, x / l, y / l, z / l);
    }
    out.push(pg);
  };
  for (let k = 0; k < n; k++) {
    const t = n === 1 ? 0 : k / (n - 1) - 0.5;
    const rr = w * (0.2 + 0.12 * Math.cos(t * PI)) * (0.8 + r() * 0.4);
    add(rr, t * w * 0.62, rr * 0.3 + (1 - Math.abs(t) * 2) * w * 0.05, (r() - 0.5) * w * 0.25, k);
  }
  for (let k = 0; k < 1 + Math.floor(r() * 2); k++) add(w * (0.15 + r() * 0.06), (r() - 0.5) * w * 0.35, w * 0.24 + r() * w * 0.06, (r() - 0.5) * w * 0.15, 10 + k);
  return out;
}
const CLOUD_MATS = /* @__PURE__ */ new Map();
let SKY_MAT;
let SHEATH_MAT;
const skyDome = {
  desc: "Sky dome, 90 m radius, seen from inside: opaque BackSide gradient (depthWrite off, renderOrder -1) with a solid horizon colour down to y = 0 and a short skirt, soft 12-24 m cumulus (merged smooth puffs, lighter tops) spread over the whole dome up to the zenith at 60-80 % of the radius, one merged mesh that casts no shadows, an emissive sun lens with a soft halo; day, sunset (warm glow), night (crescent moon with craters, stars in three sizes), storm (an overcast deck of big flat slate clouds, two 20-30 m emissive zig-zag lightning bolts in part lightning). Day horizon matches horizonRing. Anchor sun (+Z = light direction, at the disc)",
  category: "nature",
  tags: ["sky", "skybox", "clouds", "sun", "moon", "stars", "night", "sunset", "storm", "weather"],
  variants: ["day", "sunset", "night", "storm"],
  anchors: ["sun"],
  budget: "large",
  ao: false,
  params: { radius: "dome radius in metres (default 90)" },
  states: {
    lightning: {
      desc: "lightning bolt visible (storm variant only)",
      default: true,
      apply: (obj, v) => {
        const l = obj.getObjectByName("lightning");
        if (l) l.visible = !!v;
      }
    }
  },
  gallery: { sunset: { variant: "sunset" }, night: { variant: "night" }, storm: { variant: "storm" } },
  build(c) {
    const R = c.param("radius", 90);
    const v = c.variant;
    const s = SKY[v] ?? SKY.day;
    const r = c.rnd;
    const sunAz = -2.1;
    const sunDir = [Math.cos(sunAz) * Math.cos(s.elev), Math.sin(s.elev), Math.sin(sunAz) * Math.cos(s.elev)];
    const eLow = -0.1;
    const g = surface(48, 16, (u, w) => {
      const a = u * TAU;
      const e = w < 1 / 16 ? lerp(eLow, 0, w * 16) : lerp(0, PI / 2 * 0.999, (w - 1 / 16) * (16 / 15));
      return [Math.cos(a) * Math.cos(e) * R, Math.sin(e) * R, Math.sin(a) * Math.cos(e) * R];
    }, { closedU: true });
    const hor = new Color(s.hor);
    const zen = new Color(s.zen);
    const glow = new Color(v === "sunset" ? 16747082 : s.hor);
    paint(g, (x, y, z) => {
      const e = Math.max(0, y / R);
      const col = hor.clone().lerp(zen, Math.pow(e, 0.6));
      const d = (x * sunDir[0] + y * sunDir[1] + z * sunDir[2]) / R;
      if (v === "sunset") col.lerp(glow, Math.max(0, d) ** 3 * (1 - e) * 0.9);
      if (v === "day") col.lerp(new Color(16054527), Math.max(0, d) ** 8 * 0.5);
      return col;
    });
    const nrm = g.getAttribute("normal");
    for (let i = 0; i < nrm.count; i++) nrm.setXYZ(i, 0, -1, 0);
    SKY_MAT ?? (SKY_MAT = new MeshBasicMaterial({ vertexColors: true, side: BackSide, transparent: false, depthWrite: false, fog: false }));
    const skyMat = SKY_MAT;
    const dome = c.b.mesh("sky", g, "vc.flat");
    dome.material = skyMat;
    dome.renderOrder = -1;
    dome.castShadow = false;
    dome.receiveShadow = false;
    const sp = [sunDir[0] * R * 0.9, sunDir[1] * R * 0.9, sunDir[2] * R * 0.9];
    const toO = aim([-sunDir[0], -sunDir[1], -sunDir[2]]);
    const sb = c.b.at({ p: sp, r: toO });
    const skyAtSun = hor.clone().lerp(zen, Math.pow(Math.sin(s.elev), 0.6));
    const glowDisc = (rad, col, z) => sb.add(ellipsoid(rad, rad, rad * 0.3, 24, 10), M(new Color(col).getHex(), "glow"), { p: [0, 0, z - rad * 0.3] });
    if (v === "day" || v === "sunset") {
      const sr = v === "sunset" ? 6.5 : 5;
      const sun = new Color(s.sun);
      glowDisc(sr, sun, 0.6);
      (v === "sunset" ? [[1.3, 0.3], [1.75, 0.6], [2.3, 0.85]] : [[1.35, 0.25], [1.8, 0.5], [2.5, 0.72], [3.4, 0.88]]).forEach(([k, t], i) => glowDisc(sr * k, sun.clone().lerp(skyAtSun, t), 0.45 - i * 0.12));
    } else if (v === "night") {
      const mr = 6.5;
      const halo = new Color(3425390);
      glowDisc(mr * 2.2, skyAtSun.clone().lerp(halo, 0.5), 0);
      glowDisc(mr * 1.5, halo, 0.1);
      glowDisc(mr, 15921898, 0.2);
      const craters = [[-0.35, 0.25, 0.24], [-0.5, -0.15, 0.18], [-0.1, -0.5, 0.14], [-0.2, 0.5, 0.11]];
      for (const [cx, cy, cr] of craters) sb.add(ellipsoid(mr * cr, mr * cr, mr * cr * 0.2, 12, 6), M(13028052, "glow"), { p: [cx * mr, cy * mr, 0.2] });
      glowDisc(mr * 0.98, halo, 0.5);
    }
    c.b.mark("sun", sp, toO);
    if (v === "night") {
      for (let i = 0; i < 420; i++) {
        const a = r() * TAU;
        const e = 0.1 + Math.asin(r()) * 0.95;
        const big = i < 16 ? 2 : i < 90 ? 1 : 0;
        const st = new OctahedronGeometry([0.32 + r() * 0.18, 0.75, 1.3][big], 0);
        st.deleteAttribute("uv");
        if (big === 2) st.scale(1, 1.7, 1);
        c.b.add(st, M(r() < 0.18 ? 16770736 : big ? 16777215 : 14673663, "glow"), { p: [Math.cos(a) * Math.cos(e) * R * 0.95, Math.sin(e) * R * 0.95, Math.sin(a) * Math.cos(e) * R * 0.95], r: [0, a, 0] });
      }
    }
    const top = new Color(s.top);
    const under = new Color(s.under);
    let cloudMat = CLOUD_MATS.get(v);
    if (!cloudMat) {
      cloudMat = M("vc.matte").clone();
      cloudMat.emissive = under.clone().multiplyScalar(v === "night" ? 0.6 : v === "storm" ? 0.3 : 0.55);
      CLOUD_MATS.set(v, cloudMat);
    }
    const cloudGeos = [];
    const s0 = Math.sin(18 * PI / 180);
    const s1 = Math.sin(84 * PI / 180);
    for (let i = 0; i < s.clouds; i++) {
      const a = i / s.clouds * TAU * 2.618 + r() * 0.5;
      const el = Math.asin(i < 2 ? lerp(Math.sin(62 * PI / 180), s1, r()) : lerp(s0, s1, (i + r()) / s.clouds));
      const D = R * (0.6 + r() * 0.2);
      const w = v === "storm" ? 22 + r() * 14 : 12 + r() * 12;
      const flat = v === "storm" ? 0.55 : v === "night" ? 0.45 : 1;
      const m = tfMatrix({ p: [Math.cos(a) * Math.cos(el) * D, Math.sin(el) * D, Math.sin(a) * Math.cos(el) * D], r: [0, -a + PI / 2, 0], s: [1, flat, 1] });
      for (const cg of cloudGeo(w, i + 3 + (v === "storm" ? 50 : 0), top, under)) cloudGeos.push(cg.applyMatrix4(m));
    }
    c.b.mesh("clouds", merge(cloudGeos, true), cloudMat).castShadow = false;
    if (v === "storm") {
      const lb = c.b.part("lightning");
      const core = M(16054271, "glow");
      if (!SHEATH_MAT) {
        SHEATH_MAT = M(11123199, "glow").clone();
        SHEATH_MAT.transparent = true;
        SHEATH_MAT.opacity = 0.35;
        SHEATH_MAT.depthWrite = false;
      }
      const sheath = SHEATH_MAT;
      const bolt = (from, steps, len, rad, depth) => {
        const pts = [from];
        let [x, y, z] = from;
        for (let k = 0; k < steps; k++) {
          x += (k % 2 ? -1 : 1) * (0.6 + r() * 0.8) * len * 0.45;
          y -= len * (0.85 + r() * 0.3);
          z += (r() - 0.5) * len * 0.2;
          pts.push([x, y, z]);
          if (depth > 0 && k === 2) bolt([x, y, z], 3, len * 0.6, rad * 0.55, depth - 1);
        }
        lb.add(sweep(pts, rad, { seg: steps * 3, radial: 5, curve: "linear" }), core);
        lb.add(sweep(pts, rad * 3, { seg: steps * 3, radial: 6, curve: "linear" }), sheath);
      };
      bolt([-26, 50, -52], 7, 5.2, 1.4, 1);
      bolt([30, 48, -40], 6, 4.4, 1.1, 0);
    }
  }
};
const FOAM = new Color(15660788);
const SHALLOW = new Color(6475714);
function waterShade(base, d, deep, foam = true) {
  const deepC = base.clone().multiplyScalar(0.5);
  let c;
  if (foam && d < 0.07) c = FOAM.clone();
  else if (foam && d < 0.16) c = FOAM.clone().lerp(SHALLOW, (d - 0.07) / 0.09);
  else if (d < 0.5) c = SHALLOW.clone().lerp(base, sm(0.12, 0.5, d));
  else c = base.clone().lerp(deepC, sm(0.5, Math.max(0.6, deep), d));
  const k = (a, b) => Math.min(40, a / Math.max(1e-3, b));
  return [k(c.r, base.r), k(c.g, base.g), k(c.b, base.b)];
}
function brickFace(L, H, colour, course = 0.075, brickLen = 0.22) {
  const pos = [];
  const col = [];
  const quad = (x0, x1, y0, y1, c) => {
    pos.push(x0, y0, 0, x1, y0, 0, x1, y1, 0, x0, y0, 0, x1, y1, 0, x0, y1, 0);
    for (let k = 0; k < 6; k++) col.push(c.r, c.g, c.b);
  };
  const joint = 0.012;
  let y = 0;
  let row = 0;
  while (y < H - 1e-4) {
    const yb = Math.min(H, y + course - joint);
    const off = row % 2 ? brickLen / 2 : 0;
    let x = -L / 2;
    let k = 0;
    while (x < L / 2 - 1e-4) {
      const xe = Math.min(L / 2, -L / 2 + off + (k + 1) * brickLen - (k === 0 && off === 0 ? 0 : 0));
      const xb = Math.max(x, xe - joint);
      if (xb > x) quad(x, xb, y, yb, colour((x + xb) / 2, (y + yb) / 2, false, row * 131 + k));
      if (xe > xb) quad(xb, xe, y, yb, colour((xb + xe) / 2, (y + yb) / 2, true, 0));
      x = xe;
      k++;
    }
    if (yb < H) quad(-L / 2, L / 2, yb, Math.min(H, y + course), colour(0, yb, true, 0));
    y += course;
    row++;
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  g.computeVertexNormals();
  return g;
}
const SEA_SAND = new Color(14929823);
function setTide(obj, v) {
  const w = obj.getObjectByName("water");
  const d = obj.userData.tide;
  if (!w || !d) return;
  const level = lerp(d.lo, d.hi, v);
  w.position.y = level;
  const zs = (level - d.slope[0]) / d.slope[1] - 12;
  const base = w.material.color;
  const wp = w.geometry.getAttribute("position");
  const wc = w.geometry.getAttribute("color");
  if (wc) {
    for (let i = 0; i < wp.count; i++) {
      const f = waterShade(base, zs - wp.getZ(i), 6);
      wc.setXYZ(i, f[0], f[1], f[2]);
    }
    wc.needsUpdate = true;
  }
  const beach = obj.getObjectByName("beach");
  if (beach) {
    const bp = beach.geometry.getAttribute("position");
    const bc = beach.geometry.getAttribute("color");
    if (bc) {
      const sand = SEA_SAND;
      const c = new Color();
      for (let t = 0; t < bp.count; t += 3) {
        const x = (bp.getX(t) + bp.getX(t + 1) + bp.getX(t + 2)) / 3;
        const y = (bp.getY(t) + bp.getY(t + 1) + bp.getY(t + 2)) / 3;
        const z = (bp.getZ(t) + bp.getZ(t + 1) + bp.getZ(t + 2)) / 3;
        const n = 0.94 + 0.08 * noise3(x * 2, 0, z * 2, 3);
        const above = y - level;
        c.copy(sand).multiplyScalar(n);
        if (above < -0.02) c.multiplyScalar(0.62).lerp(new Color(9083514), 0.15);
        else if (above < 0.09) c.multiplyScalar(0.68);
        else if (above < 0.14) c.multiplyScalar(0.84);
        for (let k = 0; k < 3; k++) bc.setXYZ(t + k, c.r, c.g, c.b);
      }
      bc.needsUpdate = true;
    }
  }
  const foam = obj.getObjectByName("foam");
  if (foam) foam.position.set(0, level + 0.012, zs);
  const shore = obj.getObjectByName("shore");
  if (shore) shore.position.set(0, level, zs);
  const sides = obj.getObjectByName("waterSides");
  if (sides) sides.scale.y = level;
  const surf = obj.getObjectByName("surface");
  if (surf) surf.position.y = level;
}
const waterBody = {
  desc: 'Water body with banks, ready to drop on flat ground: pond (7 m, reeds, lily pads), lake (18 m, rocks, jetty), sea with a tide-driven beach (24 m; foam line, wave ridges and wet sand follow the tide), meandering river channel (16 m), brick canal with stone coping (10 m, mooring poles), tiled pool with lane line (6 m, ladder). Water has a depth gradient (dark centre, turquoise shallows, foam ring). Mesh "water" animates with animateWater(mesh, t); anchors surface, shore',
  category: "nature",
  tags: ["water", "pond", "lake", "sea", "ocean", "beach", "river", "canal", "pool", "fishing", "shore"],
  variants: ["pond", "lake", "sea", "river", "canal", "pool"],
  anchors: ["surface", "shore"],
  budget: "large",
  states: {
    tide: { desc: "sea variant: tide level 0 (low) .. 1 (high); moves the water, foam line, wave ridges, wet sand and shore anchor", default: 0.5, range: [0, 1], apply: (obj, v) => setTide(obj, Number(v)) }
  },
  gallery: { lake: { variant: "lake" }, sea: { variant: "sea" }, lowTide: { variant: "sea", state: { tide: 0 } }, highTide: { variant: "sea", state: { tide: 1 } }, river: { variant: "river" }, canal: { variant: "canal" }, pool: { variant: "pool" } },
  build(c) {
    const v = c.variant;
    const seed = c.seed;
    const r = c.rnd;
    const b = c.b;
    const grass = tokenColor("grass");
    const sand = tokenColor("sand");
    const mud = tokenColor("soil").multiplyScalar(1.3);
    const bedCol = tokenColor("soil").lerp(tokenColor("sand"), 0.35);
    const bankPaint = (level, dry) => (x, y, z) => {
      const n = noise3(x * 1.3, 0, z * 1.3, seed);
      if (dry?.(x, z)) return grass.clone().lerp(tokenColor("foliage.dark"), n > 0.65 ? 0.5 : 0).multiplyScalar(0.92 + 0.1 * n);
      if (y < level - 0.03) return bedCol.clone().multiplyScalar(0.85 + 0.2 * n);
      if (y < level + 0.05) return (v === "lake" ? sand : mud).clone().multiplyScalar(0.92 + 0.1 * n);
      return grass.clone().lerp(tokenColor("foliage.dark"), n > 0.65 ? 0.5 : 0).multiplyScalar(0.92 + 0.1 * n);
    };
    if (v === "pond" || v === "lake") {
      const W = v === "pond" ? 7 : 18;
      const Rw = v === "pond" ? 1.9 : 6.2;
      const top = v === "pond" ? 0.3 : 0.42;
      const level = top - 0.08;
      const Rn = (a) => Rw * (1 + 0.32 * (noise3(Math.cos(a) * 1.4 + 3, Math.sin(a) * 1.4, 0, seed) - 0.5));
      const h = (x, z) => {
        const q = Math.hypot(x, z) / Rn(Math.atan2(z, x));
        const e = Math.max(Math.abs(x), Math.abs(z)) / (W / 2);
        const y = lerp(0.02, top, sm(0.25, 1.15, q)) + 0.03 * noise3(x * 1.5, 2, z * 1.5, seed) * sm(1, 1.3, q);
        return y * (1 - sm(0.8, 1, e));
      };
      const res = v === "pond" ? 36 : 48;
      const g = heightfield(W, W, res, res, h);
      paint(g, bankPaint(level, (x, z) => Math.hypot(x, z) > Rn(Math.atan2(z, x)) * 1.25), true);
      b.add(g, "vc.flat");
      const target = (level - 0.02) / (top - 0.02);
      let lo = 0.25;
      let hi = 1.15;
      for (let k = 0; k < 30; k++) {
        const mid = (lo + hi) / 2;
        if (sm(0.25, 1.15, mid) < target) lo = mid;
        else hi = mid;
      }
      const qs = lo;
      const ringsQ = [0, 0.3, 0.55, qs - 0.9 / Rw, qs - 0.5 / Rw, qs - 0.3 / Rw, qs - 0.15 / Rw, qs - 0.06 / Rw, qs + 0.04 / Rw, 1.18].filter((q, i, arr) => i === 0 || q > arr[i - 1] + 0.01).sort((a, b2) => a - b2);
      const wg = surface(40, ringsQ.length - 1, (u, w) => {
        const a = u * TAU;
        const q = ringsQ[Math.round(w * (ringsQ.length - 1))];
        const rr = Rn(a) * q;
        return [Math.cos(a) * rr, 0, Math.sin(a) * rr];
      }, { closedU: true });
      const wl = v === "pond" ? "water.canal" : "water.sea";
      const wb = tokenColor(wl);
      waterMesh(b, wg, wl, v === "pond" ? 8e-3 : 0.025, [0, level, 0], "water", (x, z) => waterShade(wb, (qs - Math.hypot(x, z) / Rn(Math.atan2(z, x))) * Rn(Math.atan2(z, x)), Rw * 0.6));
      b.mark("surface", [0, level, 0]);
      b.mark("shore", [0, h(0, Rn(PI / 2) * 1.05), Rn(PI / 2) * 1.05], [0, PI, 0]);
      for (let i = 0; i < (v === "pond" ? 7 : 12); i++) {
        const a = r() * TAU;
        const d = Rn(a) * (1.02 + r() * 0.12);
        const x = Math.cos(a) * d;
        const z = Math.sin(a) * d;
        rockBlob(b.at({ p: [x, h(x, z) - 0.06, z], r: [0, r() * 3, 0] }), { r: (v === "pond" ? 0.12 : 0.25) + r() * 0.2, look: r() < 0.5 ? "stone.light" : "stone.dark", seed: seed + i });
      }
      if (v === "pond") {
        for (let i = 0; i < 9; i++) {
          const a = -PI / 2 + (r() - 0.5) * 1.6;
          const d = Rn(a) * (0.92 + r() * 0.1);
          const x = Math.cos(a) * d;
          const z = Math.sin(a) * d;
          const y = h(x, z) - 0.02;
          const hh = 0.7 + r() * 0.4;
          b.add(sweep([[x, y, z], [x + 0.02, y + hh * 0.6, z], [x + 0.05, y + hh, z]], 7e-3, { seg: 5, radial: 4 }), "foliage.dark");
          b.add(faceted(cyl(0.02, 0.14, 6)), "food.chocolate", { p: [x + 0.04, y + hh * 0.78, z] });
          tuft(b, [x + 0.08, y, z + 0.05], 0.6, "foliage.leaf", seed + i, 4);
        }
        for (let i = 0; i < 6; i++) {
          const a = r() * TAU;
          const d = Rn(a) * (0.3 + r() * 0.4);
          const pad = new BufferGeometry().copy(disc(0.14 + r() * 0.06, 12));
          const p = pad.getAttribute("position");
          for (let k = 0; k < p.count; k++) if (Math.abs(Math.atan2(p.getZ(k), p.getX(k))) < 0.3) p.setXYZ(k, p.getX(k) * 0.1, 0, p.getZ(k) * 0.1);
          b.add(faceted(pad), "foliage.leaf", { p: [Math.cos(a) * d, level + 0.022, Math.sin(a) * d], r: [0, r() * TAU, 0] });
          if (i % 2 === 0) flowerHead(b.at({ p: [Math.cos(a) * d + 0.05, level + 0.03, Math.sin(a) * d] }), "lily", 0.7, "foliage.flower", "food.lemon");
        }
      } else {
        const z0 = Rn(PI / 2) * 1.12;
        const jb = b.at({ p: [0, 0, z0 - 1.6] });
        for (const sx of [-0.55, 0.55])
          for (const zz of [-1.4, 0, 1.4]) jb.add(faceted(cyl(0.07, top + 0.1, 7)), "wood.dark", { p: [sx, 0, zz] });
        for (const sx of [-0.55, 0.55]) jb.add(rbox(0.1, 0.1, 3.5, 0.01), "wood.dark", { p: [sx, top + 0.15, 0] });
        for (let i = 0; i < 9; i++) plank(jb.at({ p: [0, top + 0.2, -1.6 + i * 0.4] }), { len: 1.3, w: 0.36, t: 0.05, look: "wood.mid", axis: "x", seed: i, wear: 0.3 });
        b.mark("shore", [0, top + 0.25, z0 - 2.9], [0, PI, 0]);
      }
    } else if (v === "sea") {
      const slope = [0.05, 0.9 / 24];
      const h = (x, z) => slope[0] + slope[1] * (z + 12) + 0.04 * (noise3(x * 0.5, 0, z * 0.5, seed) - 0.5);
      const g = heightfield(24, 24, 40, 80, h);
      paint(g, () => SEA_SAND, true);
      b.mesh("beach", g, "vc.flat");
      b.add(skirt(24, 24, 24, h), M(tokenColor("sand").multiplyScalar(0.7).getHex(), "flat"));
      const wg = new PlaneGeometry(24, 24, 24, 96).rotateX(-PI / 2);
      wg.deleteAttribute("uv");
      waterMesh(b, wg, "water.sea", 0.05, [0, 0.5, 0], "water", () => [1, 1, 1]);
      const sides = b.part("waterSides");
      const sideG = (ax, az, bx, bz) => {
        const q = new BufferGeometry();
        q.setAttribute("position", new BufferAttribute(new Float32Array([ax, 0, az, bx, 0, bz, bx, 1, bz, ax, 0, az, bx, 1, bz, ax, 1, az]), 3));
        q.computeVertexNormals();
        return q;
      };
      sides.add(sideG(12.01, -12.01, -12.01, -12.01), doubleSided("water.sea"));
      sides.add(sideG(-12.01, -12.01, -12.01, 3), doubleSided("water.sea"));
      sides.add(sideG(12.01, 3, 12.01, -12.01), doubleSided("water.sea"));
      const fb = b.part("foam");
      fb.add(surface(48, 1, (u, w) => [lerp(-12, 12, u), 0, (w - 0.5) * 0.45 + 0.12 * Math.sin(u * 19)], { flip: true }), M("cotton"));
      for (const [dz, wd] of [[-1.5, 0.08], [-3.2, 0.06], [-5.4, 0.05]]) {
        let x = -12 + r() * 2;
        while (x < 11) {
          const len = 2 + r() * 4;
          const x1 = Math.min(12, x + len);
          const zz = dz + (r() - 0.5) * 0.4;
          fb.add(sweep([[x, 0.01, zz], [(x + x1) / 2, 0.03, zz + 0.15], [x1, 0.01, zz]], () => [wd * 2.2, wd], { seg: 8, radial: 4, caps: false }), M(14085872, "satin"));
          x = x1 + 0.8 + r() * 2;
        }
      }
      b.mark("shore", [0, 0.5, 0]);
      b.mark("surface", [0, 0.5, 0]);
      b.p.g.userData.tide = { lo: 0.3, hi: 0.68, slope };
      for (let i = 0; i < 5; i++) {
        const x = (r() - 0.5) * 18;
        const z = 4 + r() * 6;
        rockBlob(b.at({ p: [x, h(x, z) - 0.05, z] }), { r: 0.2 + r() * 0.3, look: "stone.dark", seed: i });
      }
      for (let i = 0; i < 6; i++) {
        const x = (r() - 0.5) * 18;
        const z = 5 + r() * 6;
        b.add(faceted(lathe([[0, 0], [0.07, 4e-3], [0.05, 0.03], [0, 0.05]], 7)), r() < 0.5 ? "paint.white" : "foliage.flower", { p: [x, h(x, z) - 5e-3, z], r: [0.3, r() * 3, 0] });
      }
    } else if (v === "river") {
      const cz = (x) => 1 * Math.sin(x * 0.4);
      const w = 3;
      const top = 0.6;
      const level = 0.4;
      const h = (x, z) => lerp(0.05, top, sm(w * 0.2, w * 0.5 + 0.9, Math.abs(z - cz(x)))) + 0.04 * noise3(x * 0.8, 1, z * 0.8, seed) * sm(1.5, 2.5, Math.abs(z - cz(x)));
      const g = heightfield(16, 10, 48, 30, h);
      paint(g, bankPaint(level), true);
      b.add(g, "vc.flat");
      b.add(skirt(16, 10, 30, h), M(tokenColor("soil").getHex(), "flat"));
      const target = (level - 0.05) / (top - 0.05);
      let lo = w * 0.2;
      let hi = w * 0.5 + 0.9;
      for (let k = 0; k < 30; k++) {
        const mid = (lo + hi) / 2;
        if (sm(w * 0.2, w * 0.5 + 0.9, mid) < target) lo = mid;
        else hi = mid;
      }
      const half = lo;
      const vs = [-(w + 0.6) / 2, -half, -half + 0.08, -half + 0.2, -half + 0.45, -half + 0.9, 0, half - 0.9, half - 0.45, half - 0.2, half - 0.08, half, (w + 0.6) / 2];
      const rib = surface(40, vs.length - 1, (u, s) => {
        const x = lerp(-8, 8, u);
        return [x, 0, cz(x) + vs[Math.round(s * (vs.length - 1))]];
      }, { flip: true });
      const wb = tokenColor("water.canal");
      waterMesh(b, rib, "water.canal", 0.02, [0, level, 0], "water", (x, z) => waterShade(wb, half - Math.abs(z - cz(x)), half));
      for (const sx of [-8.004, 8.004]) {
        const z0 = cz(sx) - (w + 0.6) / 2;
        const z1 = cz(sx) + (w + 0.6) / 2;
        const q = new BufferGeometry();
        q.setAttribute("position", new BufferAttribute(new Float32Array([sx, 0, z0, sx, 0, z1, sx, level, z1, sx, 0, z0, sx, level, z1, sx, level, z0]), 3));
        q.computeVertexNormals();
        b.add(q, doubleSided("water.canal"));
      }
      b.mark("surface", [0, level, cz(0)]);
      b.mark("shore", [0, h(0, cz(0) + 2.2), cz(0) + 2.2], [0, PI, 0]);
      b.mark("flow", [0, level, cz(0)], [0, PI / 2, 0]);
      for (let i = 0; i < 10; i++) {
        const x = (r() - 0.5) * 14;
        const z = cz(x) + (r() - 0.5) * w * 1.3;
        rockBlob(b.at({ p: [x, h(x, z) - 0.04, z] }), { r: 0.12 + r() * 0.25, look: "stone.light", seed: i + 4, flat: 0.5 });
      }
      for (let i = 0; i < 16; i++) {
        const x = (r() - 0.5) * 15;
        const z = cz(x) + (r() < 0.5 ? -1 : 1) * (2.2 + r() * 2);
        tuft(b, [x, h(x, z) - 0.01, z], 0.3, "foliage.leaf", i, 5);
      }
    } else if (v === "canal") {
      const L = 10;
      const level = 0.75;
      const WH = 1.2;
      b.add(rbox(L, 0.06, 3, 0.01), "soil", { p: [0, 0.03, 0] });
      const bricks = [new Color(10769723), new Color(9389618), new Color(12084810)];
      const mortar = new Color(12168860);
      const brickCol = (_x, y, m, k) => {
        const cc = m ? mortar.clone() : bricks[k % 3].clone().multiplyScalar(0.9 + 0.2 * (k * 0.618 % 1));
        if (y < level - 0.02) cc.multiplyScalar(0.5).lerp(new Color(3030314), 0.35);
        else if (y < level + 0.12) cc.multiplyScalar(0.6 + 0.35 * sm(level, level + 0.12, y));
        return cc;
      };
      for (const sz of [-1, 1]) {
        b.add(rbox(L, WH, 0.5, 0.03), M(9390646, "matte"), { p: [0, WH / 2, sz * 1.75] });
        b.add(brickFace(L - 0.02, WH - 0.01, brickCol), "vc.matte", { p: [0, 5e-3, sz * 1.496], r: [0, sz > 0 ? PI : 0, 0] });
        b.add(brickFace(L - 0.04, WH - 0.01, (_x, y, m, k) => (m ? mortar.clone() : bricks[k % 3].clone().multiplyScalar(0.9 + 0.2 * (k * 0.618 % 1))).multiplyScalar(0.7 + 0.3 * sm(0, 0.25, y))), "vc.matte", { p: [0, 5e-3, sz * 2.004], r: [0, sz > 0 ? 0 : PI, 0] });
        b.add(rbox(L + 0.04, 0.12, 0.66, 0.035), "stone.light", { p: [0, WH + 0.06, sz * 1.73] });
      }
      const wb = tokenColor("water.canal");
      waterMesh(b, new PlaneGeometry(L, 2.99, 20, 14).rotateX(-PI / 2), "water.canal", 0.02, [0, level, 0], "water", (_x, z) => waterShade(wb, 1.495 - Math.abs(z), 1.2, false));
      for (const sx of [-L / 2 - 5e-3, L / 2 + 5e-3]) {
        const q = new BufferGeometry();
        q.setAttribute("position", new BufferAttribute(new Float32Array([sx, 0, -1.5, sx, 0, 1.5, sx, level, 1.5, sx, 0, -1.5, sx, level, 1.5, sx, level, -1.5]), 3));
        q.computeVertexNormals();
        b.add(q, doubleSided("water.canal"));
      }
      for (const px of [-2.5, 2.8]) {
        const pb = b.at({ p: [px, 0.06, 1.1] });
        for (let k = 0; k < 6; k++) pb.add(faceted(cyl(0.11, 0.4, 10)), k % 2 ? "paint.white" : "paint.primary", { p: [0, 0.9 + k * 0.4, 0] });
        pb.add(cyl(0.11, 0.9, 10), "wood.dark");
        pb.add(lathe([[0, 0], [0.13, 0], [0.08, 0.1], [0, 0.12]], 10), "metal.brass", { p: [0, 3.3, 0] });
      }
      b.mark("surface", [0, level, 0]);
      b.mark("shore", [0, WH + 0.12, 1.75], [0, PI, 0]);
    } else {
      const W = 6;
      const D = 3.4;
      const H = 0.9;
      const t = 0.18;
      const level = H - 0.14;
      for (const sz of [-1, 1]) b.add(rbox(W, H, t, 0.02), "paint.white", { p: [0, H / 2, sz * (D / 2 - t / 2)] });
      for (const sx of [-1, 1]) b.add(rbox(t, H, D - 2 * t + 0.02, 0.02), "paint.white", { p: [sx * (W / 2 - t / 2), H / 2, 0] });
      const iw = W - 2 * t;
      const id = D - 2 * t;
      const tile = M(11133162, "ceramic");
      b.add(rbox(iw, 0.06, id, 0.01), tile, { p: [0, 0.03, 0] });
      for (const sz of [-1, 1]) b.add(rbox(iw, H - 0.08, 0.03, 8e-3), tile, { p: [0, (H - 0.08) / 2 + 0.02, sz * (id / 2 - 0.015)] });
      for (const sx of [-1, 1]) b.add(rbox(0.03, H - 0.08, id - 0.06, 8e-3), tile, { p: [sx * (iw / 2 - 0.015), (H - 0.08) / 2 + 0.02, 0] });
      const band = M(2056076, "ceramic");
      for (const sz of [-1, 1]) b.add(rbox(iw - 0.08, 0.12, 0.012, 4e-3), band, { p: [0, level + 0.02, sz * (id / 2 - 0.035)] });
      for (const sx of [-1, 1]) b.add(rbox(0.012, 0.12, id - 0.08, 4e-3), band, { p: [sx * (iw / 2 - 0.035), level + 0.02, 0] });
      b.add(rbox(iw - 0.9, 8e-3, 0.22, 3e-3), band, { p: [0, 0.064, 0] });
      for (const sx of [-1, 1]) {
        b.add(rbox(0.22, 8e-3, 0.7, 3e-3), band, { p: [sx * (iw / 2 - 0.45), 0.064, 0] });
        b.add(rbox(0.012, 0.5, 0.22, 3e-3), band, { p: [sx * (iw / 2 - 0.036), 0.32, 0] });
      }
      for (const sz of [-1, 1]) b.add(rbox(W + 0.16, 0.08, 0.34, 0.02), "stone.marble", { p: [0, H + 0.04, sz * (D / 2 - 0.09)] });
      for (const sx of [-1, 1]) b.add(rbox(0.34, 0.08, D - 0.5, 0.02), "stone.marble", { p: [sx * (W / 2 - 0.09), H + 0.04, 0] });
      const wb = tokenColor("liquid.water");
      waterMesh(b, new PlaneGeometry(iw - 0.06, id - 0.06, 24, 12).rotateX(-PI / 2), "liquid.water", 8e-3, [0, level, 0], "water", (x, z) => waterShade(wb, Math.min(iw / 2 - Math.abs(x), id / 2 - Math.abs(z)), 1.4, false));
      const oz = (y) => D / 2 + 0.12 + (H + 0.25 - y) / (H + 0.25 - 0.02) * 0.3;
      for (const sx of [-0.22, 0.22]) b.add(sweep([[1.6 + sx, 0.06, D / 2 - t - 0.12], [1.6 + sx, H + 0.25, D / 2 - t - 0.1], [1.6 + sx, H + 0.38, D / 2 - 0.1], [1.6 + sx, H + 0.25, D / 2 + 0.12], [1.6 + sx, 0.02, oz(0.02)]], 0.02, { seg: 20, radial: 8, caps: [true, true] }), "metal.chrome");
      for (let k = 0; k < 3; k++) b.add(rbox(0.44, 0.03, 0.08, 0.01), "metal.brushed", { p: [1.6, 0.3 + k * 0.22, D / 2 - t - 0.13] });
      for (let k = 0; k < 3; k++) b.add(rbox(0.44, 0.03, 0.08, 0.01), "metal.brushed", { p: [1.6, 0.25 + k * 0.25, oz(0.25 + k * 0.25)] });
      b.mark("surface", [0, level, 0]);
      b.mark("shore", [0, H + 0.08, D / 2 - 0.09], [0, PI, 0]);
    }
  }
};
function crown(b, p, r, look, seed, n = 6, sy = 1) {
  foliage(b.at({ p, s: [1, sy, 1] }), { type: "cluster", r, look, seed, count: n, anchor: false });
}
function pineTiers(b, r, h, tiers, look, snow, marks = true) {
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    const rr = r * (1 - t * 0.75);
    const y0 = h * t * 0.82;
    const th = h / tiers * 1.55;
    const prof = [[0, 0], [rr, 0], [rr * 0.9, th * 0.1], [0, th]];
    const g = lathe(prof, 10, 0);
    const p = g.getAttribute("position");
    for (let k = 0; k < p.count; k++) if (p.getY(k) < th * 0.12) p.setY(k, p.getY(k) - Math.abs(Math.sin(Math.atan2(p.getZ(k), p.getX(k)) * 5 + i)) * rr * 0.14);
    b.add(dropDegenerate(faceted(g)), look, { p: [0, y0, 0], r: [0, i * 0.7, 0] });
    if (snow) {
      const cone = (y) => rr * 0.9 * Math.max(0, 1 - (y - th * 0.1) / (th * 0.9));
      const y1 = th * 0.16;
      const cap = lathe([[0, y1], [cone(y1) + 0.07, y1 - 0.02], [cone(y1 + 0.06) + 0.06, y1 + 0.06], [cone(th * 0.6) + 0.04, th * 0.6], [0, th + 0.05]], 10, 0);
      b.add(dropDegenerate(faceted(cap)), snow, { p: [0, y0, 0], r: [0, i * 0.7, 0] });
    }
    if (marks) b.mark(`branch${i}`, [rr * 0.7, y0 + th * 0.12, 0]);
  }
}
const TREE_KINDS = ["round", "pine", "palm", "oak", "birch", "willow", "cherry", "snowyPine", "dead", "fruit", "climbable"];
const tree = {
  desc: "Tree, flat-shaded low-poly: round (4 m), pine (6 m), palm (6 m, coconuts), oak (7 m), birch, willow (hanging curtains), cherry blossom, snowy pine, dead tree, fruit tree (apples as parts fruit0..7) and a tall climbable tree with branch0..7 as holds. Anchors trunk (chop / hug point), canopy, branchN",
  category: "nature",
  tags: ["tree", "pine", "palm", "oak", "birch", "willow", "cherry", "sakura", "fruit", "apple", "climb", "forest", "park"],
  variants: TREE_KINDS,
  slots: { bark: "bark", leaves: "foliage.leaf" },
  anchors: ["trunk", "canopy", "branch0"],
  budget: "large",
  gallery: Object.fromEntries(TREE_KINDS.slice(1).map((k) => [k, { variant: k }])),
  build(c) {
    const b = c.b;
    const v = c.variant;
    const seed = c.seed;
    const r = c.rnd;
    const bark = c.m("bark");
    const lv = (fb) => c.m("leaves", fb);
    if (v === "round" || v === "oak" || v === "cherry" || v === "fruit") {
      const P = {
        round: { h: 2.6, r: 0.17, br: 4, cr: 1.35, sat: 0.85, look: "foliage.leaf" },
        oak: { h: 2.8, r: 0.32, br: 6, cr: 1.5, sat: 1.25, look: "foliage.dark" },
        cherry: { h: 2, r: 0.17, br: 5, cr: 1.1, sat: 0.95, look: "foliage.flower" },
        fruit: { h: 1.7, r: 0.14, br: 4, cr: 1.05, sat: 0.8, look: "foliage.leaf" }
      }[v];
      const tk = trunk(b, { h: P.h, r: P.r, look: v === "cherry" ? M(4861993, "flat") : bark, branches: P.br, seed, lean: P.h * 0.03 });
      const wide = v !== "oak";
      const top = [tk.top[0], tk.top[1] + P.cr * (wide ? 0.32 : 0.55), tk.top[2]];
      const spheres = [];
      crown(b, top, P.cr, lv(P.look), seed, 7, wide ? 0.72 : 1);
      spheres.push([top, P.cr * 0.88]);
      tk.tips.forEach((t, i) => {
        const out = wide ? 1.3 : 1;
        const cpos = [tk.top[0] + (t[0] - tk.top[0]) * out, wide ? Math.min(top[1] - P.cr * 0.1, Math.max(t[1], top[1] - P.cr * 0.45)) : t[1] + 0.15, tk.top[2] + (t[2] - tk.top[2]) * out];
        if (wide) b.add(limb([t, cpos], P.r * 0.3, P.r * 0.18, 5, 2), v === "cherry" ? M(4861993, "flat") : bark);
        const rr = P.cr * P.sat * (0.62 + r() * 0.2);
        crown(b, cpos, rr, lv(P.look), seed + i * 13, 5, wide ? 0.8 : 1);
        spheres.push([cpos, rr * 0.85]);
      });
      b.mark("canopy", top);
      b.mark("trunk", [0, Math.min(1.2, P.h * 0.5), 0]);
      if (v === "fruit") {
        const hit = (dir) => {
          const o = [top[0] + dir[0] * 4, top[1] + dir[1] * 4, top[2] + dir[2] * 4];
          for (let s = 0; s < 400; s++) {
            const t = s * 0.01;
            const q = [o[0] - dir[0] * t, o[1] - dir[1] * t, o[2] - dir[2] * t];
            for (const [cc, rad] of spheres) if (Math.hypot(q[0] - cc[0], (q[1] - cc[1]) / 0.78, q[2] - cc[2]) < rad) return q;
          }
          return top;
        };
        for (let i = 0; i < 8; i++) {
          const a = i / 8 * TAU + r() * 0.4;
          const el = -0.75 + r() * 0.6;
          const dir = [Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)];
          const p = hit(dir);
          const fb = b.part(`fruit${i}`, { p: [p[0] + dir[0] * 0.03, p[1] + 0.02, p[2] + dir[2] * 0.03] });
          const fh = fruit(fb.at({ p: [0, -0.15, 0] }), { kind: i % 3 === 2 ? "appleGreen" : "apple", r: 0.062, seed: i });
          fb.add(sweep([[0, -0.15 + fh, 0], [0, 0.03, 0]], 5e-3, { seg: 2, radial: 4 }), "wood.dark");
        }
      }
    } else if (v === "pine" || v === "snowyPine") {
      b.add(limb([[0, 0, 0], [0, 6, 0]], 0.2, 0.05, 8, 4), bark);
      b.add(dropDegenerate(faceted(lathe([[0.32, 0], [0.18, 0.25], [0, 0.26]], 8))), bark);
      pineTiers(b.at({ p: [0, 0.9, 0] }), 1.7, 5.2, 5, lv("foliage.dark"), v === "snowyPine" ? "snow" : void 0);
      b.mark("canopy", [0, 3.2, 0]);
      b.mark("trunk", [0, 0.6, 0]);
      if (v === "snowyPine") b.add(blob([1.4, 0.12, 1.4], { seed, amp: 0.2, detail: 1, squash: 0.2 }), "snow", { p: [0, 0, 0] });
    } else if (v === "palm") {
      const top = [0.9, 5.6, 0.2];
      const pts = [[0, 0, 0], [0.12, 2, 0.05], [0.45, 4, 0.12], top];
      const tg = sweep(pts, (t) => (0.19 - 0.07 * t) * (1 + 0.07 * Math.max(0, Math.sin(t * 30 * PI))), { seg: 60, radial: 8, caps: [false, true] });
      tint(tg, (_x, y) => 0.88 + 0.12 * (y * 5 % 1));
      b.add(faceted(tg), M(9071178, "flat"));
      b.add(faceted(lathe([[0.3, 0], [0.2, 0.2], [0, 0.22]], 8)), M(9071178, "flat"));
      for (let i = 0; i < 10; i++) {
        const young = i >= 7;
        const g = leafSurf(young ? 1.4 : 2.4, 0.6, { curl: young ? 0.3 : 1.25, cup: 0.15, nu: 18, nv: 4, slits: true });
        b.add(orient(g, PI / 2 - (young ? 1.1 : 0.25), i / 7 * TAU + (young ? 0.4 : 0), top), lv("foliage.leaf"));
        if (!young) b.mark(`branch${i}`, [top[0] + Math.sin(i / 7 * TAU) * 1.2, top[1] - 0.2, top[2] + Math.cos(i / 7 * TAU) * 1.2]);
      }
      for (let i = 0; i < 3; i++) b.add(faceted(sphere(0.11, 7, 5)), "food.chocolate", { p: [top[0] + Math.cos(i * 2.1) * 0.15, top[1] - 0.15, top[2] + Math.sin(i * 2.1) * 0.15] });
      b.mark("canopy", top);
      b.mark("trunk", [0.03, 1.2, 0.02]);
    } else if (v === "birch") {
      const bk = M(15525852, "flat");
      const pts = [[0, 0, 0], [0.05, 2, 0.02], [0.02, 4.2, 0.05], [0.08, 5.6, 0]];
      const tg = sweep(pts, (t) => 0.13 * (1 - 0.7 * t), { seg: 24, radial: 8, caps: [false, true] });
      tint(tg, (x, y, z) => noise3(x * 30, y * 7, z * 30, seed) > 0.72 ? 0.25 : 1);
      b.add(faceted(tg), bk);
      for (let i = 0; i < 5; i++) {
        const y = 2.4 + i * 0.6;
        const a = i * 2.4;
        const tip = [Math.cos(a) * 0.9, y + 0.7, Math.sin(a) * 0.9];
        b.add(limb([[0.04, y, 0.03], [tip[0] * 0.55, y + 0.45, tip[2] * 0.55], tip], 0.055, 0.03, 5, 4), bk);
        crown(b, tip, 0.55, lv("foliage.light"), seed + i, 4, 1.3);
        b.mark(`branch${i}`, tip);
      }
      crown(b, [0.08, 5.4, 0], 0.8, lv("foliage.light"), seed, 5, 1.4);
      b.mark("canopy", [0.05, 4.4, 0]);
      b.mark("trunk", [0, 1.2, 0]);
    } else if (v === "willow") {
      const tk = trunk(b, { h: 2.4, r: 0.32, look: bark, branches: 5, seed, lean: 0.1 });
      const top = [tk.top[0], 3.5, tk.top[2]];
      crown(b, top, 1.7, lv("foliage.light"), seed, 7, 0.7);
      tk.tips.forEach((t, i) => crown(b, [t[0], t[1] + 0.3, t[2]], 1, lv("foliage.light"), seed + i, 4, 0.7));
      const n = 44;
      for (let i = 0; i < n; i++) {
        const a = i / n * TAU + r() * 0.1;
        const d = 1.2 + r() * 0.5;
        const len = 2 + r() * 1;
        const g = leafSurf(len, 0.32, { curl: 0.12, cup: 0.25, nu: 6, nv: 2 });
        g.rotateZ(PI);
        b.add(orient(g, -0.18, a, [top[0] + Math.sin(a) * d, top[1] + 0.1, top[2] + Math.cos(a) * d]), lv("foliage.light"));
      }
      b.mark("canopy", top);
      b.mark("trunk", [0, 1.1, 0]);
    } else if (v === "dead") {
      const dk = M(7825757, "flat");
      const tk = trunk(b, { h: 3.6, r: 0.22, look: dk, branches: 6, seed: seed + 2, lean: 0.25 });
      tk.tips.forEach((t, i) => {
        for (let k = 0; k < 2; k++) {
          const a = r() * TAU;
          b.add(limb([t, [t[0] + Math.cos(a) * 0.5, t[1] + 0.45, t[2] + Math.sin(a) * 0.5]], 0.025, 8e-3, 5, 2), dk);
        }
        void i;
      });
      b.add(limb([tk.top, [tk.top[0] + 0.3, tk.top[1] + 0.8, tk.top[2]]], 0.06, 0.015, 6, 3), dk);
      b.mark("canopy", [tk.top[0], tk.top[1], tk.top[2]]);
      b.mark("trunk", [0, 1.2, 0]);
    } else {
      b.add(limb([[0, 0, 0], [0.05, 4, 0.03], [0.1, 8.2, 0]], 0.3, 0.08, 9, 10), bark);
      b.add(faceted(lathe([[0.55, 0], [0.32, 0.4], [0, 0.42]], 9)), bark);
      for (let i = 0; i < 8; i++) {
        const y = 1.1 + i * 0.75;
        const a = i * 2.2;
        const len = 1.2 - i * 0.05;
        const tip = [Math.cos(a) * len, y + 0.25, Math.sin(a) * len];
        b.add(limb([[0, y - 0.05, 0], [Math.cos(a) * len * 0.5, y + 0.05, Math.sin(a) * len * 0.5], tip], 0.09, 0.04, 7, 5), bark);
        b.mark(`branch${i}`, [Math.cos(a) * len * 0.45, y + 0.13, Math.sin(a) * len * 0.45]);
        const dir = [Math.cos(a) * len * 0.5, 0.1, Math.sin(a) * len * 0.5];
        const dl = Math.hypot(...dir);
        for (let k = 0; k < 4; k++) {
          const t = 0.5 + k * 0.09;
          b.add(torus(0.1 - k * 6e-3, 0.026, 5, 14), "paint.accent", { p: [dir[0] * t, y - 0.05 + dir[1] * t, dir[2] * t], r: aim([dir[0] / dl, dir[1] / dl, dir[2] / dl]) });
        }
        if (i >= 4) {
          b.add(limb([tip, [tip[0] * 1.1, tip[1] + 0.3, tip[2] * 1.1]], 0.04, 0.025, 5, 2), bark);
          crown(b, [tip[0] * 1.05, tip[1] + 0.2, tip[2] * 1.05], 0.7, lv("foliage.dark"), seed + i, 4, 0.8);
        }
      }
      crown(b, [0.1, 8.4, 0], 1.3, lv("foliage.dark"), seed, 6);
      b.mark("canopy", [0.1, 8, 0]);
      b.mark("trunk", [0, 1.2, 0]);
    }
  }
};
const bush = {
  desc: "Bush, flat-shaded with baked AO: green shrub (1.2 m wide, ~30 crinkly leaf clumps on a dome raised on six woody stems, dark gaps between clumps), flowering shrub (about 30 five-petal 8-10 cm blossoms with contrasting centres on the clump surfaces), clipped hedge block (2 x 1.2 m, for mazes, 22 cm rounded edges) with a soft leafy wobble, growth lumps, lighter new-growth patches and a dark woody base, and a two-ball topiary (crinkly clipped balls on a 4-5 cm trunk) in a terracotta planter with a rim frame",
  category: "nature",
  tags: ["bush", "shrub", "hedge", "maze", "topiary", "garden", "park"],
  variants: ["green", "flowering", "hedge", "topiary"],
  slots: { leaves: "foliage.leaf", flowers: "foliage.flower", planter: "ceramic.terracotta" },
  gallery: { flowering: { variant: "flowering" }, hedge: { variant: "hedge" }, topiary: { variant: "topiary" } },
  build(c) {
    const b = c.b;
    const r = c.rnd;
    const v = c.variant;
    if (v === "hedge") {
      const W = c.param("length", 2);
      const H2 = 1.2;
      const D = 0.7;
      const g = rboxN(W, H2, D, 0.22, 30, 18, 12);
      g.deleteAttribute("uv");
      const p = g.getAttribute("position");
      const hw = W / 2;
      const hh = H2 / 2;
      const hd = D / 2;
      const lumps = [];
      for (let i = 0; i < 9; i++) lumps.push([[-hw + 0.2 + r() * (W - 0.4), hh - r() * 0.5, (r() < 0.5 ? -1 : 1) * hd], 0.12 + r() * 0.08]);
      for (let i = 0; i < 4; i++) lumps.push([[-hw + 0.2 + r() * (W - 0.4), hh, (r() - 0.5) * D * 0.6], 0.14 + r() * 0.06]);
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const y = p.getY(i);
        const z = p.getZ(i);
        const dx = (x / hw) ** 5;
        const dy = (y / hh) ** 5;
        const dz = (z / hd) ** 5;
        const l = Math.hypot(dx, dy, dz) || 1;
        let lump = 0;
        for (const [q, lr] of lumps) lump = Math.max(lump, Math.exp(-((x - q[0]) ** 2 + (y - q[1]) ** 2 + (z - q[2]) ** 2) / (lr * lr)));
        const d = (0.08 * (noise3(x * 3.5, y * 3.5, z * 3.5, c.seed) - 0.5) + 0.025 * (noise3(x * 9, y * 9, z * 9, c.seed + 2) - 0.5) + 0.07 * lump) * (y < -hh + 0.05 ? 0 : 1);
        p.setXYZ(i, x + dx / l * d, y + dy / l * d, z + dz / l * d);
      }
      const f = crease(g, 55);
      tint(f, (x, y, z) => (0.86 + 0.22 * sm(0.45, 0.7, noise3(x * 2.2, y * 2.2, z * 2.2, c.seed + 1)) + 0.18 * (noise3(x * 31, y * 31, z * 31, c.seed + 5) - 0.5)) * (0.45 + 0.55 * sm(-hh, -hh + H2 * 0.25, y)) * (1 + 0.12 * sm(hh - 0.15, hh, y)));
      b.add(f, c.m("leaves", "foliage.dark"), { p: [0, hh + 0.06, 0] });
      for (const sx of [-0.6, 0, 0.6]) b.add(limb([[sx, 0, 0], [sx, 0.12, 0]], 0.05, 0.04, 6, 1), "bark");
      b.mark("top", [0, H2 + 0.08, 0]);
      return;
    }
    if (v === "topiary") {
      const pl = c.m("planter");
      b.add(rbox(0.46, 0.4, 0.46, 0.035), pl, { p: [0, 0.23, 0] });
      b.add(rbox(0.48, 0.035, 0.48, 0.012), pl, { p: [0, 0.13, 0] });
      for (const s of [-1, 1]) {
        b.add(rbox(0.54, 0.06, 0.06, 0.02), pl, { p: [0, 0.44, s * 0.24] });
        b.add(rbox(0.06, 0.06, 0.42, 0.02), pl, { p: [s * 0.24, 0.44, 0] });
      }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(rbox(0.08, 0.035, 0.08, 0.01), "stone.light", { p: [sx * 0.17, 0.0175, sz * 0.17] });
      b.add(heightfield(0.43, 0.43, 4, 4, (x, z) => 6e-3 * noise3(x * 30, 0, z * 30, 2)), "soil", { p: [0, 0.448, 0] });
      b.add(limb([[0, 0.44, 0], [8e-3, 0.8, 4e-3], [0, 1.3, 0]], 0.045, 0.03, 8, 4), c.m("bark", "wood.mid"));
      b.add(limb([[0, 0.44, 0], [0, 0.5, 0]], 0.07, 0.045, 8, 1), c.m("bark", "wood.mid"));
      leafMass(b, [0, 1, 0], [0.33, 0.31, 0.33], [c.m("leaves", "foliage.dark"), "foliage.leaf"], c.seed, 22);
      leafMass(b, [0, 1.52, 0], [0.24, 0.23, 0.24], [c.m("leaves", "foliage.dark"), "foliage.leaf"], c.seed + 1, 16);
      b.mark("top", [0, 1.78, 0]);
      return;
    }
    const lv = c.m("leaves");
    const H = 0.92;
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * TAU + r() * 0.5;
      const tip = [Math.cos(a) * (0.26 + r() * 0.12), 0.3 + r() * 0.12, Math.sin(a) * (0.24 + r() * 0.1)];
      b.add(limb([[Math.cos(a) * 0.03, 0, Math.sin(a) * 0.03], [tip[0] * 0.5, 0.1, tip[2] * 0.5], tip], 0.022, 9e-3, 6, 4), "bark");
    }
    const clumps = [];
    const nc = 30;
    for (let i = 0; i < nc; i++) {
      const t = (i + 0.5) / nc;
      const el = Math.asin(-0.45 + 1.4 * t);
      const a = i * 2.399 + r() * 0.4;
      const rr = 0.13 + r() * 0.08 + 0.05 * (1 - t);
      const ex = 0.52 - rr * 0.5;
      clumps.push([[Math.cos(a) * Math.cos(el) * ex, 0.46 + Math.sin(el) * (0.4 - rr * 0.3), Math.sin(a) * Math.cos(el) * ex * 0.92], rr]);
    }
    clumps.push([[0, 0.5, 0], 0.3]);
    const greens = [lv, "foliage.dark", "foliage.leaf", lv];
    const geos = [];
    clumps.forEach(([p, rr], i) => {
      const g = blob([rr, rr * 0.85, rr], { seed: c.seed + i, amp: 0.32, freq: 2.6, detail: 1 });
      g.translate(p[0], p[1], p[2]);
      tint(g, (x, y, z) => (0.55 + 0.45 * sm(0.12, H * 0.5, y)) * (1 + 0.14 * sm(H * 0.6, H, y)) * (0.9 + 0.16 * noise3(x * 9, y * 9, z * 9, c.seed)));
      geos.push(g);
      b.add(g, greens[i % greens.length]);
    });
    if (v === "flowering") {
      const pink = brightPetal(c.m("flowers"));
      const white = brightPetal("cotton");
      let placed = 0;
      const exposed = (pp, self) => clumps.every(([q, qr], j) => j === self || Math.hypot(pp[0] - q[0], (pp[1] - q[1]) / 0.85, pp[2] - q[2]) > qr * 1.15);
      for (let gi = 0; gi < geos.length - 1 && placed < 34; gi++) {
        const pts = surfacePoints(geos[gi], 2, r, (pp, nn) => nn[1] > -0.2 && nn[0] * pp[0] + nn[2] * pp[2] + nn[1] * (pp[1] - 0.4) > 0.05 && exposed(pp, gi));
        for (const [pp, nn] of pts) {
          const hb = b.at({ p: [pp[0] - nn[0] * 6e-3, pp[1] - nn[1] * 6e-3, pp[2] - nn[2] * 6e-3], r: aim(nn) }).at({ r: [PI / 2, 0, 0] });
          const s = 0.04 + r() * 0.01;
          const isWhite = placed % 4 === 3;
          for (let k = 0; k < 5; k++) hb.add(orient(leaf(s, s * 0.85, { round: 0.85, cup: 0.35, segU: 3, segV: 2 }), -PI / 2 + 0.3, k / 5 * TAU), isWhite ? white : pink);
          hb.add(faceted(sphere(s * 0.32, 6, 4)), isWhite ? "food.orange" : "food.lemon", { p: [0, s * 0.12, 0] });
          placed++;
        }
      }
    }
    b.mark("top", [0, H, 0]);
  }
};
function leafMass(b, c, rad, looks, seed, n) {
  const r = rng(seed);
  b.add(blob([rad[0] * 0.9, rad[1] * 0.9, rad[2] * 0.9], { seed, amp: 0.1, detail: 2 }), looks[0], { p: c });
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const el = Math.asin(-0.85 + 1.75 * t);
    const a = i * 2.399 + r() * 0.3;
    const cr = Math.min(rad[0], rad[1]) * (0.36 + r() * 0.12);
    const q = [c[0] + Math.cos(a) * Math.cos(el) * (rad[0] - cr * 1.05), c[1] + Math.sin(el) * (rad[1] - cr * 1.05), c[2] + Math.sin(a) * Math.cos(el) * (rad[2] - cr * 1.05)];
    const g = blob([cr, cr * 0.9, cr], { seed: seed + i * 3, amp: 0.22, freq: 2.6, detail: 1 });
    tint(g, (x, y, z) => (0.78 + 0.22 * (0.5 + 0.5 * Math.sin(el))) * (0.92 + 0.14 * noise3(x * 20, y * 20, z * 20, seed)));
    b.add(g, looks[i % looks.length], { p: q });
  }
}
const MOSS = new Color(7311178);
function shadeRock(g, o) {
  g.computeBoundingBox();
  const H = g.boundingBox.max.y;
  const pos = g.getAttribute("position");
  const nrm = g.getAttribute("normal");
  const col = new Float32Array(pos.count * 3);
  const a = new Color();
  const mossC = o.mossColor ?? MOSS;
  const algae = new Color(5204778);
  const white = new Color(15262936);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ny = nrm.getY(i);
    const n = noise3(x * 4, y * 4, z * 4, o.seed);
    a.copy(o.stone).multiplyScalar(0.84 + 0.3 * n);
    if (o.strata) a.multiplyScalar(0.9 + 0.18 * sm(0.3, 0.7, 0.5 + 0.5 * Math.sin(y / o.strata * PI + 2 * noise3(x * 0.8, 0, z * 0.8, o.seed + 1))));
    if (o.face && nrm.getZ(i) > 0.8) a.lerp(o.stone.clone().lerp(new Color(14209732), 0.35), o.face);
    if (o.moss) a.lerp(mossC.clone().multiplyScalar(0.85 + 0.25 * n), o.moss * sm(0.6, 0.85, ny) * sm(0.48, 0.62, 0.65 * noise3(x * 3.5, y * 3.5, z * 3.5, o.seed + 7) + 0.35 * noise3(x * 9, y * 9, z * 9, o.seed + 8)));
    if (o.algae && y < H * 0.4) a.lerp(algae, o.algae * sm(0.4, 0.55, noise3(x * 6, y * 6, z * 6, o.seed + 9)) * (1 - sm(H * 0.28, H * 0.42, y)));
    if (o.flecks && y > H * 0.08 && y < H * 0.55 && hash3(Math.round(x * 30), Math.round(y * 30), Math.round(z * 30), o.seed) > 1 - o.flecks) a.lerp(white, 0.75);
    if (o.wet && y < H * o.wet) a.multiplyScalar(0.55 + 0.25 * sm(0, H * o.wet, y)).lerp(new Color(2764844), 0.15);
    a.multiplyScalar(0.6 + 0.4 * sm(0, Math.min(0.3, H * 0.15), y));
    col[i * 3] = a.r;
    col[i * 3 + 1] = a.g;
    col[i * 3 + 2] = a.b;
  }
  g.setAttribute("color", new BufferAttribute(col, 3));
  return g;
}
function rockGeo(rad, o) {
  const g = blob(rad, { seed: o.seed, amp: o.amp ?? 0.24, detail: o.detail ?? 1, squash: o.squash });
  g.computeBoundingBox();
  g.translate(0, -g.boundingBox.min.y - rad[1] * 0.04, 0);
  return shadeRock(g, o);
}
function surfacePoints(g, n, rnd, ok) {
  const pos = g.getAttribute("position");
  const out = [];
  const tris = pos.count / 3;
  for (let tries = 0; tries < n * 40 && out.length < n; tries++) {
    const t = Math.floor(rnd() * tris) * 3;
    const A = [pos.getX(t), pos.getY(t), pos.getZ(t)];
    const Bv = [pos.getX(t + 1), pos.getY(t + 1), pos.getZ(t + 1)];
    const Cv = [pos.getX(t + 2), pos.getY(t + 2), pos.getZ(t + 2)];
    const u = [Bv[0] - A[0], Bv[1] - A[1], Bv[2] - A[2]];
    const w = [Cv[0] - A[0], Cv[1] - A[1], Cv[2] - A[2]];
    const nn = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const l = Math.hypot(nn[0], nn[1], nn[2]) || 1;
    const p = [(A[0] + Bv[0] + Cv[0]) / 3, (A[1] + Bv[1] + Cv[1]) / 3, (A[2] + Bv[2] + Cv[2]) / 3];
    const nrm = [nn[0] / l, nn[1] / l, nn[2] / l];
    if (ok(p, nrm)) out.push([p, nrm]);
  }
  return out;
}
function cliffGeo(W, D, H, seed) {
  const N = 40;
  const rows = [[0, 1], [0.1, 0.99], [0.2, 0.975], [0.29, 0.96], [0.38, 0.95], [0.38, 0.8], [0.5, 0.79], [0.62, 0.77], [0.66, 0.66], [0.76, 0.645], [0.86, 0.62], [0.92, 0.5]];
  const LEDGE = 4;
  const front = D / 2 * 0.42;
  const ring = (u, j) => {
    const a = u * TAU;
    const [t, s0] = rows[j];
    const n = noise3(Math.cos(a) * 1.6, j * 0.21, Math.sin(a) * 1.6, seed);
    const s = s0 * (0.8 + 0.4 * n) * (1 + 0.035 * (noise3(Math.cos(a) * 5, j * 1.3, Math.sin(a) * 5, seed + 4) - 0.5));
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    let x = Math.sign(ca) * Math.pow(Math.abs(ca), 0.55) * (W / 2) * s;
    let z = Math.sign(sa) * Math.pow(Math.abs(sa), 0.55) * (D / 2) * s;
    if (z > front) {
      const xs = Math.sign(ca) * Math.pow(Math.abs(ca), 0.55) * (W / 2);
      const k = sm(0, 0.35, z - front);
      const crack = Math.max(...[-0.9, 0.15, 1.1].map((xc) => Math.exp(-((xs - xc - 0.15 * Math.sin(t * 7)) ** 2) / 0.012)));
      z = front + k * (0.1 * (noise3(xs * 1.4, t * 4, 1, seed + 6) - 0.5) + 0.04 * Math.sin(t * 34 + noise3(xs, 0, 0, seed) * 3) - 0.12 * crack);
      x *= 0.98;
    }
    const jl = j > 0 && rows[j][0] === rows[j - 1][0] ? j - 1 : j;
    const nl = jl === j ? n : noise3(Math.cos(a) * 1.6, jl * 0.21, Math.sin(a) * 1.6, seed);
    const y = H * t + (jl > 0 && jl < rows.length - 1 && rows[jl][0] !== rows[jl - 1]?.[0] ? 0.22 * (nl - 0.5) : 0);
    return [x, y, z];
  };
  const g = surface(N, rows.length + 2, (u, v) => {
    const j = Math.round(v * (rows.length + 2)) - 1;
    if (j < 0) return [0, 0, 0];
    if (j < rows.length) return ring(u, j);
    if (j === rows.length) {
      const p = ring(u, rows.length - 1);
      return [p[0] * 0.55, H * 0.92 + 0.25 * noise3(Math.cos(u * TAU) * 2, 5, Math.sin(u * TAU) * 2, seed + 3), p[2] * 0.55];
    }
    return [0, H * 1, 0];
  }, { closedU: true, flip: true });
  const ledge = (u) => {
    const p = ring(u, LEDGE);
    const q = ring(u, LEDGE + 1);
    return [(p[0] + q[0]) / 2, Math.min(p[1], q[1]), (p[2] + q[2]) / 2];
  };
  return { g: dropDegenerate(faceted(g)), ledge };
}
const rock = {
  desc: "Rock, flat-shaded with baked AO: boulder with noise-broken moss on its up-facing faces (1.3 m), pebble scatter (0.5 m), flat stepping stone, a group of five smooth, lopsided river stones (wet bases, a pale vein), a 4 x 4 x 2.5 m cliff slab (irregular stepped ledges, a sheer front face with bedding steps and vertical cracks, broken top, moss patches, scree) and a dark-grey coastal rock with a wet band, barnacle clusters, algae and clinging seaweed mats",
  category: "nature",
  tags: ["rock", "stone", "boulder", "pebble", "cliff", "coast", "river", "stepping stone"],
  variants: ["boulder", "pebbles", "flat", "river", "cliff", "coastal"],
  slots: { stone: "stone.dark", moss: "foliage.dark" },
  ao: 0.55,
  gallery: { pebbles: { variant: "pebbles" }, flat: { variant: "flat" }, river: { variant: "river" }, cliff: { variant: "cliff" }, coastal: { variant: "coastal" } },
  build(c) {
    const b = c.b;
    const r = c.rnd;
    const st = c.m("stone");
    const stoneC = st.color?.clone() ?? tokenColor("stone.dark");
    const mossColor = c.overridden("moss") ? c.m("moss").color?.clone() ?? MOSS : MOSS;
    const v = c.variant;
    if (v === "boulder") {
      b.add(rockGeo([0.65, 0.5, 0.56], { seed: c.seed, amp: 0.25, stone: stoneC, moss: 1, mossColor, detail: 2 }), "vc.flat");
      for (let i = 0; i < 4; i++) {
        const a = r() * TAU;
        b.add(rockGeo([0.1 + r() * 0.08, 0.08, 0.1], { seed: i + 3, stone: tokenColor("stone.light") }), "vc.flat", { p: [Math.cos(a) * 0.78, 0, Math.sin(a) * 0.72], r: [0, r() * TAU, 0] });
      }
      groundTuft(b, [0.5, 0, 0.36], 0.28, "foliage.leaf", c.seed, 9);
      groundTuft(b, [-0.5, 0, -0.3], 0.24, "foliage.leaf", c.seed + 2, 8);
      groundTuft(b, [-0.22, 0, 0.4], 0.2, "foliage.light", c.seed + 4, 7);
      b.mark("top", [0, 0.95, 0]);
    } else if (v === "pebbles") {
      const placed = [];
      const looks = ["stone.light", st, M(10719096, "flat")];
      for (let i = 0; i < 14; i++) {
        const shape = i % 3;
        const sy = shape === 1 ? 0.38 : 0.58;
        const sz = shape === 2 ? 0.55 : 0.85;
        const r0 = 0.025 + r() * 0.04;
        const g = blob([r0, r0 * sy, r0 * sz], { seed: i, amp: 0.16, detail: 1 });
        g.rotateY(r() * 3);
        g.computeBoundingBox();
        const bb = g.boundingBox;
        const rr = Math.min(bb.max.x - bb.min.x, bb.max.z - bb.min.z) / 2;
        let x = 0;
        let z = 0;
        for (let tries = 0; tries < 60 && placed.length; tries++) {
          const [px, pz, pr] = placed[Math.floor(r() * placed.length)];
          const a = r() * TAU;
          x = px + Math.cos(a) * (pr + rr) * 0.95;
          z = pz + Math.sin(a) * (pr + rr) * 0.95;
          if (Math.hypot(x, z) < 0.3 && placed.every(([qx, qz, qr]) => Math.hypot(x - qx, z - qz) > (qr + rr) * 0.9)) break;
        }
        placed.push([x, z, rr]);
        b.add(g, looks[i * 7 % 3], { p: [x - (bb.max.x + bb.min.x) / 2, -bb.min.y - 2e-3, z - (bb.max.z + bb.min.z) / 2] });
      }
    } else if (v === "flat") {
      b.add(rockGeo([0.42, 0.06, 0.34], { seed: c.seed, amp: 0.12, stone: tokenColor("stone.light"), moss: 0.8, squash: 0.5, mossColor, detail: 2 }), "vc.flat");
      b.mark("standOn", [0, 0.11, 0]);
    } else if (v === "river") {
      const stones = [[0, 0, 0.32, 0.13, 0.23, 0], [0.34, 0.12, 0.12, 0.055, 0.09, 0.6], [-0.3, 0.16, 0.1, 0.06, 0.075, 2.1], [0.16, -0.24, 0.085, 0.04, 0.06, 1.2], [-0.2, -0.2, 0.06, 0.035, 0.05, 0.3]];
      stones.forEach(([x, z, rx, ry, rz, rot], i) => {
        const g = ellipsoid(rx, ry, rz, 18, 10);
        const p = g.getAttribute("position");
        for (let k = 0; k < p.count; k++) {
          const px = p.getX(k);
          const py = p.getY(k);
          const pz = p.getZ(k);
          const f = 1 + 0.14 * (noise3(px * 3 / rx, py * 3 / rx, pz * 3 / rx, c.seed + i) - 0.5);
          const lop = 1 + 0.25 * (px / rx);
          p.setXYZ(k, px * f, (py < 0 ? py * 0.45 : py * lop) * f, pz * f * (1 + 0.1 * (px / rx)));
        }
        const sg = crease(g, 60);
        sg.computeBoundingBox();
        sg.translate(0, -sg.boundingBox.min.y - 3e-3, 0);
        shadeRock(sg, { seed: c.seed + i, stone: i % 2 ? stoneC.clone().lerp(tokenColor("stone.light"), 0.35) : tokenColor("stone.light"), wet: 0.35 });
        if (i === 0) tint(sg, (px, py, pz) => Math.abs(px * 0.8 + pz * 0.6 - 0.04 + 0.02 * Math.sin(py * 40)) < 0.012 ? 1.35 : 1);
        b.add(sg, "vc.flat", { p: [x, 0, z], r: [0, rot, 0] });
      });
    } else if (v === "cliff") {
      const W = 4;
      const D = 4;
      const H = 2.5;
      const { g, ledge } = cliffGeo(W, D, H, c.seed);
      const light = tokenColor("stone.light").lerp(stoneC, 0.35);
      shadeRock(g, { seed: c.seed, stone: light, strata: 0.32, moss: 0.6, mossColor: mossColor.clone().lerp(tokenColor("grass"), 0.25), face: 0.4 });
      b.add(g, "vc.flat");
      for (let i = 0; i < 16; i++) {
        const x = (r() - 0.5) * W * 0.8;
        const rr = 0.07 + r() * 0.16;
        b.add(rockGeo([rr, rr * 0.6, rr * 0.85], { seed: i + 20, stone: (i % 2 ? light : stoneC).clone(), amp: 0.25 }), "vc.flat", { p: [x, -rr * 0.05, D * 0.21 + 0.15 + r() * 0.5], r: [0, r() * TAU, 0] });
      }
      tuft(b, ledge(0.72), 0.3, "foliage.leaf", 3);
      tuft(b, ledge(0.5), 0.3, "foliage.leaf", 4);
      tuft(b, [0.1, H * 0.96, -0.2], 0.3, "foliage.dark", 5);
      b.mark("top", [0, H, 0]);
    } else {
      const g = rockGeo([0.8, 0.55, 0.6], { seed: c.seed, amp: 0.28, stone: new Color(7763582), wet: 0.2, flecks: 0.22, algae: 0.9, detail: 2 });
      b.add(g, "vc.flat");
      g.computeBoundingBox();
      const H = g.boundingBox.max.y;
      const spots = surfacePoints(g, 14, r, (p, n) => p[1] > H * 0.08 && p[1] < H * 0.5 && n[1] > -0.3 && n[1] < 0.7);
      spots.forEach(([p, n]) => {
        const cb = b.at({ p, r: aim(n) });
        for (let k = 0; k < 9; k++) {
          const s = 0.016 + r() * 0.014;
          cb.add(faceted(lathe([[0, 0], [s, 0], [s * 0.55, s * 1.1], [s * 0.3, s * 1.05], [0, s * 0.8]], 6)).rotateX(PI / 2), "paint.white", { p: [(r() - 0.5) * 0.08, (r() - 0.5) * 0.08, -4e-3] });
        }
      });
      const weed = M(5984800, "leaf");
      const weed2 = M(4151846, "leaf");
      surfacePoints(g, 12, r, (p, n) => p[1] > H * 0.04 && p[1] < H * 0.42 && n[1] > -0.45 && n[1] < 0.85).forEach(([p, n], i) => {
        const s = 0.12 + r() * 0.07;
        const mb = b.at({ p: [p[0] - n[0] * 0.012, p[1] - n[1] * 0.012, p[2] - n[2] * 0.012], r: aim(n) });
        mb.add(blob([s, s * 0.7, 0.025], { seed: c.seed + 30 + i, amp: 0.35, freq: 3, detail: 1 }), i % 3 ? weed : weed2);
        for (let k = 0; k < 3; k++) mb.add(faceted(sphere(0.011, 5, 4)), weed, { p: [(r() - 0.5) * s, (r() - 0.5) * s * 0.6, 0.022] });
      });
      for (let i = 0; i < 5; i++) {
        const a = i / 5 * TAU + r() * 0.6;
        const rr = 0.72 + r() * 0.1;
        const fg = leaf(0.22 + r() * 0.08, 0.06, { curl: 0.15, cup: 0.15, segU: 5, segV: 1 });
        const q = fg.getAttribute("position");
        for (let k = 0; k < q.count; k++) q.setX(k, q.getX(k) + 0.012 * Math.sin(q.getY(k) * 35));
        fg.computeVertexNormals();
        b.add(orient(fg, -PI / 2 + 0.06, a + PI / 2 + (r() - 0.5), [Math.cos(a) * rr, 6e-3, Math.sin(a) * rr * 0.8]), i % 2 ? weed : weed2);
      }
      b.mark("top", [0, H, 0]);
    }
  }
};
const SINGLE = ["daisy", "tulip", "rose", "sunflower", "poppy", "lily"];
const flower = {
  desc: "Flower on a stem with leaves: daisy, tulip, rose, sunflower (1 m), poppy, lily; plus meadow patch (0.6 m), wildflower clump and a hand-tied bunch. Part head (sway / pick), anchor stem (grip point)",
  category: "nature",
  tags: ["flower", "daisy", "tulip", "rose", "sunflower", "poppy", "lily", "meadow", "wildflowers", "florist", "garden"],
  variants: [...SINGLE, "meadow", "wildflowers", "bunch"],
  slots: { petals: "cotton", stem: "foliage.dark" },
  anchors: ["head", "stem"],
  heroScale: 1.5,
  gallery: Object.fromEntries([...SINGLE.slice(1), "meadow", "wildflowers", "bunch"].map((k) => [k, { variant: k }])),
  build(c) {
    const b = c.b;
    const r = c.rnd;
    const v = c.variant;
    const sl = c.m("stem");
    if (SINGLE.includes(v)) {
      const kind = v;
      const H = kind === "sunflower" ? 1 : kind === "lily" ? 0.55 : 0.4;
      const top = [0.01, H, 0.02];
      stem(b, [0, 0, 0], top, kind === "sunflower" ? 0.012 : 48e-4, sl, r, kind === "sunflower" ? 3 : kind === "tulip" || kind === "poppy" ? 0 : 2);
      if (kind === "sunflower") for (let i = 0; i < 3; i++) b.add(orient(leafSurf(0.2, 0.16, { curl: 0.6, cup: 0.3, nu: 5, nv: 2, heart: 0.5 }), 1, i * 2.3, [0, 0.25 + i * 0.22, 0]), sl);
      if (kind === "tulip") for (let i = 0; i < 2; i++) b.add(orient(leafSurf(0.25, 0.075, { curl: 0.55, cup: 0.6, nu: 7, nv: 3, tipPow: 1.1 }), 0.32, i * PI + 0.4, [0, 5e-3, 0]), sl);
      if (kind === "poppy") for (let i = 0; i < 3; i++) b.add(orient(leafSurf(0.13, 0.055, { curl: 0.9, cup: 0.25, nu: 9, nv: 3, slits: true }), 0.75, i * 2.1 + 0.3, [0, 5e-3 + i * 0.01, 0]), sl);
      if (kind === "rose") {
        for (let i = 0; i < 7; i++) {
          const t = 0.12 + i * 0.11;
          const a = i * 2.4;
          b.add(faceted(lathe([[0, 0], [32e-4, 0], [0, 7e-3]], 4)), sl, { p: [top[0] * t + Math.cos(a) * 4e-3, H * t, top[2] * t + Math.sin(a) * 4e-3], r: aim([Math.cos(a), 0.45, Math.sin(a)]) });
        }
      }
      const tilt = kind === "sunflower" ? [1, 0, 0] : kind === "lily" ? [0.6, 0, 0] : kind === "tulip" ? [0.1, 0, 0] : [0.45, 0, 0];
      const hb = b.part("head", { p: top, r: tilt });
      if (kind !== "tulip" && kind !== "rose") hb.add(faceted(sphere(HEAD[kind].r * 0.3, 6, 4)), sl, { p: [0, -HEAD[kind].r * 0.12, 0] });
      flowerHead(hb, kind, kind === "sunflower" ? 1.6 : kind === "lily" ? 1.5 : kind === "daisy" ? 2.6 : kind === "tulip" ? 1.8 : kind === "rose" ? 1.5 : 1.3, c.overridden("petals") || kind === "daisy" ? c.m("petals") : void 0);
      b.mark("stem", [5e-3, H * 0.45, 0.01], gripRot([0, 1, 0], [0, 0, 1]));
      return;
    }
    const kinds = v === "meadow" ? ["daisy", "poppy", "cornflower", "daisy"] : v === "wildflowers" ? ["cornflower", "poppy", "daisy"] : ["rose", "tulip", "daisy", "lily"];
    const n = v === "meadow" ? 20 : v === "wildflowers" ? 9 : 7;
    let best = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      const a = r() * TAU;
      const d = v === "meadow" ? Math.sqrt(r()) * 0.3 : v === "wildflowers" ? r() * 0.08 : 0.012 + r() * 0.014;
      const base = [Math.cos(a) * d, 0, Math.sin(a) * d];
      const spread = v === "bunch" ? 0.1 : 0.06;
      const ha = v === "bunch" ? a + PI + (r() - 0.5) * 0.8 : r() * TAU;
      const hd = v === "bunch" ? i === 0 ? 0 : 0.06 + r() * 0.05 : spread * (0.4 + r() * 0.6);
      const H = (v === "meadow" ? 0.2 : 0.3) + r() * 0.14 + (v === "bunch" && i === 0 ? 0.06 : 0);
      const top = [base[0] + Math.cos(ha) * hd, H, base[2] + Math.sin(ha) * hd];
      if (v === "bunch") {
        const tie = [base[0] * 0.3, 0.08, base[2] * 0.3];
        b.add(sweep([base, tie, [lerp(tie[0], top[0], 0.5), lerp(0.08, H, 0.5), lerp(tie[2], top[2], 0.5)], top], 4e-3, { seg: 6, radial: 4 }), sl);
      } else {
        const mid = [lerp(base[0], top[0], 0.4) + (r() - 0.5) * 0.05, H * 0.55, lerp(base[2], top[2], 0.4) + (r() - 0.5) * 0.05];
        b.add(sweep([base, mid, top], (t) => 45e-4 - 15e-4 * t, { seg: 5, radial: 4 }), sl);
        b.add(orient(leaf(H * 0.3, H * 0.07, { cup: 0.5, curl: 0.6, segU: 3, segV: 2 }), 0.7, r() * TAU, [lerp(base[0], mid[0], 0.6), H * 0.3, lerp(base[2], mid[2], 0.6)]), sl);
      }
      const kind = kinds[i % kinds.length];
      flowerHead(b.at({ p: top, r: [Math.cos(ha) * hd * 4, 0, -Math.sin(ha) * hd * 4] }), kind, (v === "meadow" ? 1.3 : v === "wildflowers" ? 1.4 : 1.35) * (kind === "daisy" ? 1.4 : kind === "lily" ? 0.75 : 1));
      if (top[1] > best[1]) best = top;
    }
    if (v === "meadow") {
      const turf = faceted(polarDisc(28, 4, (a2) => 0.36 + 0.03 * Math.sin(a2 * 5), (w) => 0.025 * (1 - w * w)));
      paint(turf, (x, _y, z) => tokenColor("grass").multiplyScalar((0.8 + 0.2 * (1 - Math.hypot(x, z) / 0.4)) * (0.92 + 0.12 * noise3(x * 20, 0, z * 20, c.seed))), true);
      b.add(turf, "vc.flat", { p: [0, -4e-3, 0] });
      for (let i = 0; i < 11; i++) tuft(b, [(r() - 0.5) * 0.6, 0.012, (r() - 0.5) * 0.6], 0.2, i % 2 ? "foliage.leaf" : "foliage.light", i, 5);
    }
    if (v === "bunch") b.add(torus(0.013, 5e-3, 5, 12).rotateX(PI / 2), "straw", { p: [0, 0.08, 0] });
    b.part("head", { p: best });
    b.mark("stem", [0, 0.08, 0], gripRot([0, 1, 0], [0, 0, 1]));
  }
};
const WRAP = { kraft: "paper.kraft", linen: M(16512488, "cloth"), cellophane: "glass.clear" };
const RIBBON = { kraft: "fabric.primary", linen: "fabric.secondary", cellophane: "fabric.accent" };
const bouquet = {
  desc: "Assembled bouquet, 52 cm: dome of roses, daisies, lilies and greenery in a scalloped cone wrap (kraft, linen or cellophane) tied with a ribbon bow; colour slots wrap / ribbon / bloom; anchors grip, wrap (card / sticker spot), ribbon (bow front)",
  category: "nature",
  tags: ["bouquet", "flowers", "florist", "gift", "wrap", "ribbon", "roses", "wedding"],
  variants: ["kraft", "linen", "cellophane"],
  slots: { wrap: "paper.kraft", ribbon: "fabric.primary", bloom: "fabric.velvet", bloom2: "foliage.flower", greens: "foliage.dark" },
  anchors: ["grip", "wrap", "ribbon"],
  tool: { shape: "stick", forward: [0, 1, 0] },
  heroScale: 1.2,
  gallery: { linen: { variant: "linen" }, cellophane: { variant: "cellophane", slots: { bloom: "food.orange" } }, whiteRibbon: { variant: "kraft", slots: { ribbon: "paint.white", bloom: "foliage.flower", bloom2: "food.lemon" } } },
  build(c) {
    const b = c.b;
    const r = c.rnd;
    const wrapLook = c.m("wrap", WRAP[c.variant] ?? "paper.kraft");
    const greens = c.m("greens");
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * TAU + i % 2 * 0.2;
      const p0 = [Math.cos(a) * 0.013, -4e-3 * (i % 3), Math.sin(a) * 0.013];
      b.add(sweep([p0, [Math.cos(a) * 8e-3, 0.09, Math.sin(a) * 8e-3], [Math.cos(a) * 0.03 + Math.cos(a * 3) * 8e-3, 0.24, Math.sin(a) * 0.03], [Math.cos(a) * 0.055, 0.36, Math.sin(a) * 0.055]], 42e-4 + 8e-4 * (i % 2), { seg: 8, radial: 5 }), i % 3 === 1 ? "foliage.leaf" : i % 3 === 2 ? "foliage.light" : greens);
      b.add(disc(45e-4, 6).rotateX(PI), "foliage.light", { p: [p0[0], p0[1] - 5e-4, p0[2]] });
    }
    if (c.variant === "cellophane") for (let i = 0; i < 4; i++) b.add(orient(leafSurf(0.11, 0.035, { curl: 0.3, cup: 0.4, nu: 5, nv: 2 }), 0.25, i / 4 * TAU + 0.4, [Math.cos(i / 4 * TAU) * 0.02, 0.17, Math.sin(i / 4 * TAU) * 0.02]), greens);
    const y0 = 0.07;
    const y1 = 0.36;
    const wr = (y) => lerp(0.026, 0.155, (y - y0) / (y1 - y0));
    const triW = (x) => Math.abs((x % 1 + 1) % 1 * 2 - 1);
    const wg = surface(81, 9, (u, w) => {
      const a = u * TAU * 1.12 - 0.3;
      const zig = triW(a / TAU * 9);
      const peak = 0.05 * zig;
      const y = lerp(y0, y1 + peak, w);
      const pleat = 1 + 0.07 * w * Math.cos(a * 9);
      const rr = wr(Math.min(y, y1)) * (1 + 0.04 * u) * pleat * (1 + 0.04 * (noise3(Math.cos(a) * 3, y * 20, Math.sin(a) * 3, c.seed) - 0.5)) + w * peak * 0.5;
      return [Math.cos(a) * rr, y, Math.sin(a) * rr];
    });
    if (c.variant === "linen") {
      tint(wg, (x, y, z) => {
        const a = Math.atan2(z, x);
        const weave = 0.95 + 0.05 * Math.sign(Math.sin(a * 60) * Math.sin(y * 380));
        return weave * (y > y1 - 0.02 ? 0.88 : 1);
      });
    } else if (c.variant === "kraft") tint(wg, (_x, y) => y > y1 - 0.015 ? 0.82 : 1);
    b.add(wg, c.variant === "cellophane" ? wrapLook : c.variant === "linen" && !c.overridden("wrap") ? brightPetal(wrapLook) : doubleSided(wrapLook));
    const rib = c.m("ribbon", RIBBON[c.variant] ?? "fabric.primary");
    const ry = 0.082;
    const rr0 = wr(ry + 0.014) * 1.08 + 2e-3;
    b.add(sweep([[0, ry, 0], [0, ry + 0.028, 0]], (t) => lerp(wr(ry), wr(ry + 0.028), t) * 1.08 + 2e-3, { seg: 2, radial: 28, caps: false }), doubleSided(rib));
    const bz = rr0 + 3e-3;
    const ky = ry + 0.014;
    const flat = () => [0.011, 18e-4];
    for (const s of [-1, 1]) {
      b.add(sweep([[0, ky, bz], [s * 0.03, ky + 0.03, bz + 0.012], [s * 0.064, ky + 0.02, bz + 0.012], [s * 0.06, ky - 8e-3, bz + 8e-3], [s * 0.026, ky - 6e-3, bz + 4e-3], [0, ky, bz]], flat, { seg: 16, radial: 4, caps: false }), doubleSided(rib));
      b.add(sweep([[s * 4e-3, ky - 4e-3, bz + 4e-3], [s * 0.012, ry - 0.012, 0.03], [s * 0.012, 0.05, 0.02], [s * 0.016, 0, 0.019], [s * 0.022, -0.03, 0.018]], flat, { seg: 12, radial: 4, caps: false }), doubleSided(rib));
    }
    b.add(faceted(sphere(0.013, 8, 6)), rib, { p: [0, ky, bz + 6e-3], s: [1, 1, 0.7] });
    b.mark("ribbon", [0, ky, bz + 0.016]);
    b.mark("wrap", [0, 0.25, wr(0.25) + 8e-3]);
    const bloom = c.m("bloom");
    const bloom2 = c.m("bloom2");
    const heads = [["rose", bloom, 1.5], ["rose", bloom2, 1.4], ["daisy", "cotton", 1.25], ["rose", bloom, 1.45], ["lily", "cotton", 0.75], ["rose", bloom2, 1.4], ["daisy", "cotton", 1.2], ["rose", bloom, 1.45]];
    flowerHead(b.at({ p: [0, 0.47, 0] }), "rose", 1.6, bloom);
    heads.forEach(([k, look, s], i) => {
      const a = i / heads.length * TAU + 0.2;
      const d = 0.085;
      flowerHead(b.at({ p: [Math.cos(a) * d, 0.43, Math.sin(a) * d], r: [Math.sin(a) * 0.45, 0, -Math.cos(a) * 0.45] }), k, s, look, k === "daisy" ? "food.lemon" : void 0);
    });
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * TAU + 0.5;
      b.add(orient(leafSurf(0.13, 0.05, { curl: 0.7, cup: 0.4, nu: 5, nv: 2 }), 0.95, a, [Math.sin(a) * 0.12, 0.36, Math.cos(a) * 0.12]), greens);
    }
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * TAU + r();
      const p = [Math.sin(a) * 0.135, 0.42, Math.cos(a) * 0.135];
      b.add(sweep([[Math.sin(a) * 0.06, 0.33, Math.cos(a) * 0.06], [Math.sin(a) * 0.11, 0.39, Math.cos(a) * 0.11], p], 18e-4, { seg: 4, radial: 3 }), greens);
      for (let k = 0; k < 4; k++) {
        const q = [p[0] + (r() - 0.5) * 0.03, p[1] + (r() - 0.5) * 0.03, p[2] + (r() - 0.5) * 0.03];
        b.add(sweep([p, q], 12e-4, { seg: 1, radial: 3 }), greens);
        b.add(faceted(sphere(7e-3, 5, 4)), "cotton", { p: q });
      }
    }
    b.mark("grip", [0, 0.05, 0], gripRot([0, 1, 0], [0, 0, 1]));
  }
};
function orientPt(q, tilt, spin, p) {
  const y1 = q[1] * Math.cos(tilt) - q[2] * Math.sin(tilt);
  const z1 = q[1] * Math.sin(tilt) + q[2] * Math.cos(tilt);
  return [q[0] * Math.cos(spin) + z1 * Math.sin(spin) + p[0], y1 + p[1], -q[0] * Math.sin(spin) + z1 * Math.cos(spin) + p[2]];
}
function monsteraLeaf(len, wid) {
  const nu = 16;
  const nv = 10;
  const slitRows = /* @__PURE__ */ new Set([9, 12]);
  const g = surface(nu, nv, (u, v) => {
    const s = v * 2 - 1;
    const w = wid * (0.55 + 0.45 * Math.sin(PI * u * 0.9)) * Math.sqrt(Math.max(0, 1 - u ** 2.5));
    const x = s * w / 2;
    const y0 = len * (u - 0.24 * Math.abs(s) ** 1.6 * (1 - u) ** 3);
    const z0 = -0.12 * s * s * (w / 2);
    const a = 0.45 * u * u;
    return [x, y0 * Math.cos(a) - z0 * Math.sin(a), y0 * Math.sin(a) + z0 * Math.cos(a)];
  }, {
    keep: (i, j) => {
      const outer = j === 0 || j === nv - 1;
      const hole = (j === 2 || j === nv - 3) && (i === 5 || i === 8 || i === 11) || (j === 3 || j === nv - 4) && (i === 4 || i === 7 || i === 10 || i === 13);
      return !(slitRows.has(i) && outer || hole);
    }
  });
  return faceted(g);
}
function plantBody(pb, bloom, kind, r, pts, leafLook, sick = pb) {
  const dark = "foliage.dark";
  if (kind === "leafy") {
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * TAU + r() * 0.3;
      const out = 0.08 + r() * 0.1;
      const h = 0.18 + r() * 0.16;
      const tip = [Math.sin(a) * out, h, Math.cos(a) * out];
      pb.add(sweep([[0, 0, 0], [tip[0] * 0.3, h * 0.6, tip[2] * 0.3], tip], 4e-3, { seg: 5, radial: 4 }), dark);
      const tl = 0.7 + r() * 0.3;
      (i % 3 === 1 ? sick : pb).add(orient(leafSurf(0.16, 0.08, { curl: 0.7, cup: 0.35, nu: 6, nv: 2 }), tl, a, tip), leafLook);
      pts.push(orientPt([0, 0.07, 0.012], tl, a, tip));
    }
    for (let i = 0; i < 2; i++) {
      const a = i * 2.8 + 0.6;
      const tip = [Math.sin(a) * 0.06, 0.42, Math.cos(a) * 0.06];
      bloom.add(sweep([[0, 0, 0], tip], 35e-4, { seg: 3, radial: 4 }), dark);
      bloom.add(orient(leaf(0.105, 0.068, { cup: 0.8, segU: 5, segV: 3 }), 0.25, a, tip), brightPetal("cotton"));
      bloom.add(faceted(cyl(9e-3, 0.052, 6, 6e-3)), "food.lemon", { p: tip });
    }
    const buds = pb.part("buds");
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1 + 1.2;
      const tip = [Math.sin(a) * 0.05, 0.33 + i * 0.02, Math.cos(a) * 0.05];
      buds.add(sweep([[0, 0, 0], tip], 35e-4, { seg: 3, radial: 4 }), dark);
      buds.add(faceted(lathe([[0, 0], [0.013, 0.02], [0.012, 0.045], [0, 0.065]], 7)), M(14215368, "satin"), { p: tip });
    }
  } else if (kind === "cactus") {
    const rib = (prof) => {
      const g = lathe(prof, 20, 0);
      const p = g.getAttribute("position");
      for (let k = 0; k < p.count; k++) {
        const a = Math.atan2(p.getZ(k), p.getX(k));
        const f = 0.86 + 0.14 * Math.abs(Math.cos(a * 5));
        p.setXYZ(k, p.getX(k) * f, p.getY(k), p.getZ(k) * f);
      }
      return faceted(g);
    };
    pb.add(rib([[0, 0], [0.05, 0.01], [0.056, 0.15], [0.048, 0.26], [0.025, 0.3], [0, 0.31]]), leafLook);
    for (const s of [-1, 1]) {
      const arm = faceted(sweep([[s * 0.04, 0.12 + (s > 0 ? 0.03 : 0), 0], [s * 0.1, 0.13 + (s > 0 ? 0.03 : 0), 0], [s * 0.11, 0.22 + (s > 0 ? 0.03 : 0), 0]], (t) => 0.026 - t * 4e-3, { seg: 8, radial: 8, caps: [false, "round"] }));
      pb.add(arm, leafLook);
    }
    for (let i = 0; i < 50; i++) {
      const a = Math.floor(r() * 10) / 10 * TAU;
      const y = 0.03 + r() * 0.25;
      const rr = 0.056 * (y > 0.22 ? 1 - (y - 0.22) * 6 : 1) + 2e-3;
      pb.add(faceted(cyl(25e-4, 8e-3, 3, 5e-4)).rotateX(PI / 2), "cotton", { p: [Math.cos(a) * rr, y, Math.sin(a) * rr], r: aim([Math.cos(a), 0.3, Math.sin(a)]) });
      if (i % 5 === 0) pts.push([Math.cos(a) * (rr + 4e-3), y, Math.sin(a) * (rr + 4e-3)]);
    }
    flowerHead(bloom.at({ p: [0, 0.305, 0] }), "daisy", 0.8, "foliage.flower", "food.lemon");
  } else if (kind === "snake") {
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * TAU + r() * 0.4;
      const g = leafSurf(0.32 + r() * 0.18, 0.065, { curl: 0.05, cup: 0.45, nu: 8, nv: 4, tipPow: 0.45 });
      const gold = new Color(14205514);
      const deep = new Color(3107386);
      const pale = new Color(9418872);
      paint(g, (x, y) => {
        if (Math.abs(x) > 0.024 * Math.pow(Math.max(0, Math.sin(PI * Math.pow(Math.min(1, y / 0.45), 0.45))), 0.8)) return gold.clone();
        return deep.clone().lerp(pale, 0.55 * sm(0.55, 0.9, Math.abs(Math.sin(y * 48 + Math.sin(x * 90) * 0.8))));
      }, true);
      pb.add(orient(g, 0.08 + r() * 0.12, a, [Math.sin(a) * 0.02, 0, Math.cos(a) * 0.02]), M("vc.matte", void 0, true));
      pts.push([Math.sin(a) * 0.04, 0.2, Math.cos(a) * 0.04]);
    }
    bloom.add(sweep([[0.01, 0, 0], [0.012, 0.3, 0.01]], 3e-3, { seg: 3, radial: 4 }), dark);
    for (let k = 0; k < 8; k++) bloom.add(faceted(ellipsoid(4e-3, 0.01, 4e-3, 5, 3)), "fabric.light", { p: [0.012, 0.2 + k * 0.012, 0.016] });
  } else if (kind === "fern") {
    for (let i = 0; i < 18; i++) {
      const a = i / 18 * TAU + r() * 0.3;
      const len = (i % 2 ? 0.24 : 0.32) + r() * 0.1;
      const tl = (i % 2 ? 0.35 : 0.6) + r() * 0.25;
      const g = leafSurf(len, len * 0.36, { curl: 1.3, cup: 0.12, nu: 14, nv: 4, slits: true, tipPow: 0.9 });
      (i % 3 === 1 ? sick : pb).add(orient(g, tl, a, [Math.sin(a) * 0.01, 0, Math.cos(a) * 0.01]), leafLook);
      pts.push(orientPt([0, len * 0.45, 0.01], tl, a, [0, 0, 0]));
    }
  } else if (kind === "monstera") {
    for (let i = 0; i < 7; i++) {
      const a = i / 7 * TAU + r() * 0.4;
      const th = 0.4 + r() * 0.45;
      const L = 0.32 + r() * 0.14;
      const tip = [Math.sin(a) * Math.sin(th) * L, Math.cos(th) * L, Math.cos(a) * Math.sin(th) * L];
      pb.add(sweep([[0, 0, 0], [tip[0] * 0.35, tip[1] * 0.7, tip[2] * 0.35], tip], (t) => 55e-4 - t * 15e-4, { seg: 6, radial: 5 }), dark);
      const ll = 0.22 + r() * 0.12;
      const tl = th * 0.55 + 0.25 + r() * 0.2;
      (i % 3 === 1 ? sick : pb).add(orient(monsteraLeaf(ll, ll * 1).rotateY((i % 2 ? 1 : -1) * (0.4 + r() * 0.25)), tl, a, tip), leafLook);
      pb.add(sweep([orientPt([0, 0, 2e-3], tl, a, tip), orientPt([0, ll * 0.5, 6e-3], tl, a, tip), orientPt([0, ll * 0.85, 3e-3], tl, a, tip)], 25e-4, { seg: 5, radial: 3 }), "foliage.light");
      pts.push(orientPt([ll * 0.12, ll * 0.4, 8e-3], tl, a, tip));
    }
    pb.add(limb([[0, 0.02, 0], [0.05, 0.1, 0.03], [0.07, 0, 0.05]], 5e-3, 4e-3, 4, 4), "food.chocolate");
  } else if (kind === "herb") {
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * TAU + r() * 0.5;
      const lean = 0.03 + r() * 0.06;
      const h = 0.15 + r() * 0.09;
      const tip = [Math.sin(a) * lean, h, Math.cos(a) * lean];
      pb.add(sweep([[0, 0, 0], tip], 32e-4, { seg: 3, radial: 4 }), dark);
      for (let k = 1; k <= 5; k++) {
        const t = k / 5;
        const p = [tip[0] * t, h * t, tip[2] * t];
        const ls = 0.062 - k * 7e-3;
        for (const s of [0, PI]) (k === 2 ? sick : pb).add(orient(leaf(ls, ls * 0.72, { cup: 0.75, curl: 0.5, round: 0.7, segU: 3, segV: 2 }), 1.05 - k * 0.08, a + s + k * (PI / 2), p), leafLook);
      }
      pts.push([tip[0], h - 0.02, tip[2]]);
      if (i % 2 === 0) for (let k = 0; k < 4; k++) bloom.add(faceted(cyl(7e-3 - k * 12e-4, 0.012, 6, 4e-3 - k * 8e-4)), "foliage.flower", { p: [tip[0], tip[1] + k * 0.011, tip[2]] });
    }
  } else {
    pb.add(rbox(0.014, 0.5, 0.014, 4e-3), "wood.light", { p: [0.03, 0.25, -0.02] });
    pb.add(torus(0.016, 25e-4, 4, 10).rotateX(PI / 2), "straw", { p: [0.022, 0.3, -0.015] });
    const sp = [[0, 0, 0], [0.015, 0.12, 0.01], [5e-3, 0.24, -5e-3], [0.02, 0.36, 0], [0.01, 0.45, 0]];
    pb.add(sweep(sp, (t) => 6e-3 - t * 3e-3, { seg: 10, radial: 5 }), leafLook);
    for (let i = 1; i < 5; i++) {
      const p = sp[i];
      const a = i * 2.3;
      const lb = pb.at({ p, r: [0, a, 0] });
      lb.add(sweep([[0, 0, 0], [0, 0.025, 0.045], [0, 0, 0.09]], 25e-4, { seg: 4, radial: 3 }), leafLook);
      for (let k = 0; k < 3; k++) for (const s of [-1, 1]) lb.add(orient(leaf(0.042, 0.026, { cup: 0.4, segU: 3, segV: 1 }), 0.4, s * 1.2, [0, 0.025 - k * 0.01, 0.03 + k * 0.027]), leafLook);
      pts.push(lb.point([0, 0.02, 0.06]));
      if (i > 3) continue;
      const ta = PI * 1.25 + (i - 2) * 0.9;
      const out = [p[0] + Math.cos(ta) * 0.05, p[1] - 0.012, p[2] + Math.sin(ta) * 0.05];
      bloom.add(sweep([p, [lerp(p[0], out[0], 0.5), p[1] + 8e-3, lerp(p[2], out[2], 0.5)], out], 22e-4, { seg: 4, radial: 3 }), leafLook);
      for (let k = 0; k < 3 - i % 2; k++) {
        const fp = [out[0] + (k - 1) * 0.022 * Math.sin(ta), out[1] - 0.034 - k % 2 * 0.01, out[2] - (k - 1) * 0.022 * Math.cos(ta)];
        bloom.add(sweep([[out[0], out[1], out[2]], [fp[0], fp[1] + 0.016, fp[2]]], 15e-4, { seg: 1, radial: 3 }), leafLook);
        fruit(bloom.at({ p: fp }), { kind: "tomato", r: 0.017, seed: i * 3 + k });
      }
    }
  }
}
function applyGrowthHealth(obj, growth, health) {
  const g = Math.round(Math.min(4, Math.max(0, growth)));
  const seed = obj.getObjectByName("seed");
  const sprout = obj.getObjectByName("sprout");
  const plant = obj.getObjectByName("plant");
  const bloom = obj.getObjectByName("bloom");
  const pests = obj.getObjectByName("pests");
  if (seed) seed.visible = g === 0;
  if (sprout) sprout.visible = g === 1;
  if (plant) {
    plant.visible = g >= 2;
    const s = [0.3, 0.35, 0.5, 0.78, 1][g];
    plant.scale.setScalar(s);
    const rimR = potRadius(String(obj.userData.variant ?? "")) / s;
    plant.traverse((o) => {
      var _a;
      const m = o;
      if (!m.isMesh) return;
      if (health === "wilt") {
        const g0 = (_a = m.userData).geo0 ?? (_a.geo0 = m.geometry);
        if (m.geometry === g0) m.geometry = g0.clone();
        const src = g0.getAttribute("position");
        const dst = m.geometry.getAttribute("position");
        for (let i = 0; i < src.count; i++) {
          const x = src.getX(i);
          const y = src.getY(i);
          const z = src.getZ(i);
          const d = Math.hypot(x, z);
          const bend = sm(0.015, 0.22, d);
          const out = 1 + 0.25 * bend;
          let ny = y * (1 - 0.45 * bend) - 2.2 * d * d;
          ny = Math.max(ny, d * out < rimR ? 0.01 : -0.12);
          dst.setXYZ(i, x * out, ny, z * out);
        }
        dst.needsUpdate = true;
        m.geometry.computeVertexNormals();
        m.geometry.computeBoundingSphere();
      } else if (m.userData.geo0 && m.geometry !== m.userData.geo0) {
        m.geometry.dispose();
        m.geometry = m.userData.geo0;
      }
    });
  }
  if (bloom) bloom.visible = g >= 4 && health !== "wilt";
  const buds = obj.getObjectByName("buds");
  if (buds) buds.visible = g === 3 && health !== "wilt";
  if (pests) pests.visible = health === "pest";
  for (const part of [plant, sprout]) {
    part?.traverse((o) => {
      var _a;
      const m = o;
      if (!m.isMesh) return;
      const base = (_a = m.userData).mat0 ?? (_a.mat0 = m.material);
      const tok = String(base.userData?.token ?? "");
      const leafy = tok.startsWith("foliage.") || tok.startsWith("vc.") || base.name.includes("leaf");
      m.material = health === "wilt" && leafy ? M("foliage.dry") : base;
    });
  }
  obj.getObjectByName("sick")?.traverse((o) => {
    var _a;
    const m = o;
    if (!m.isMesh) return;
    const base = (_a = m.userData).mat0 ?? (_a.mat0 = m.material);
    m.material = health === "pest" ? SICK_LEAF : health === "wilt" ? M("foliage.dry") : base;
  });
}
const SICK_LEAF = M(11770428, "leaf");
function potRadius(variant) {
  return variant === "monstera" ? 0.19 : variant === "tomato" ? 0.14 : 0.115;
}
const POTTED = ["leafy", "cactus", "snake", "fern", "monstera", "herb", "tomato"];
const pottedPlant = {
  desc: "Potted house plant, 45-70 cm: leafy (peace lily), cactus, snake plant, fern, monstera, herb (basil) or tomato on a stake; pot style param terracotta (with saucer) / ceramic / basket. States growth 0-4 (seed, sprout, small, medium, full + flowers / fruit) and health (healthy, wilt = yellow and slumped, pest = white / black bug clusters and a third of the leaves yellowed). Monstera: heart-shaped split leaves on long petioles in a larger pot. Anchors pot (rim centre), foliage (canopy, scales with growth)",
  category: "nature",
  tags: ["plant", "pot", "houseplant", "cactus", "fern", "monstera", "herb", "basil", "tomato", "garden", "grow", "care"],
  variants: POTTED,
  slots: { pot: "ceramic.terracotta", leaves: "foliage.leaf" },
  anchors: ["pot", "foliage"],
  budget: "medium",
  params: { pot: "pot style: 'terracotta' (default), 'ceramic', 'basket'" },
  states: {
    growth: { desc: "growth stage 0 seed .. 4 fully grown (flowers / fruit)", default: 4, range: [0, 4], apply: (obj, v) => applyGrowthHealth(obj, Number(v), String(obj.userData.states?.health ?? "healthy")) },
    health: { desc: "healthy, wilt (dry yellow, slumped) or pest (bugs on leaves)", default: "healthy", values: ["healthy", "wilt", "pest"], apply: (obj, v) => applyGrowthHealth(obj, Number(obj.userData.states?.growth ?? 4), String(v)) }
  },
  gallery: {
    cactus: { variant: "cactus", params: { pot: "ceramic" } },
    snake: { variant: "snake", params: { pot: "basket" } },
    fern: { variant: "fern", params: { pot: "basket" } },
    monstera: { variant: "monstera", params: { pot: "ceramic" } },
    herb: { variant: "herb" },
    tomato: { variant: "tomato" },
    sprout: { variant: "tomato", state: { growth: 1 } },
    medium: { variant: "leafy", state: { growth: 3 } },
    wilt: { variant: "leafy", state: { health: "wilt" } },
    pest: { variant: "monstera", state: { health: "pest" } }
  },
  build(c) {
    const b = c.b;
    const r = c.rnd;
    const style = c.param("pot", "terracotta");
    const big = c.variant === "monstera" || c.variant === "tomato";
    const R = potRadius(c.variant);
    const H = c.variant === "monstera" ? 0.3 : big ? 0.24 : 0.2;
    let y0 = 0;
    let v;
    if (style === "ceramic") {
      v = vessel(b, { profile: [[0.72, 0], [0.92, 0.2], [1, 0.55], [0.9, 0.9, 1], [0.93, 1]], h: H, r: R, look: c.m("pot", "ceramic.glaze"), footLook: "ceramic.white", footHeight: 0.03, lip: "round", anchors: false });
    } else if (style === "basket") {
      v = vessel(b, { profile: "tub", h: H, r: R, look: "straw", inner: "plastic.dark", anchors: false, tint: (x, y, z) => (Math.floor(Math.atan2(z, x) / TAU * 36) + Math.floor(y * 55)) % 2 ? 0.78 : 1 });
      b.add(torus(R * 1, 7e-3, 5, 32).rotateX(PI / 2), "straw", { p: [0, H, 0] });
    } else {
      b.add(lathe([[0, 0], [R * 0.95, 0], [R * 1, 0.018], [R * 0.9, 0.02], [0, 0.012]], 28), c.m("pot"), {});
      y0 = 0.012;
      v = vessel(b.at({ p: [0, y0, 0] }), { profile: "planter", h: H, r: R, look: c.m("pot"), lip: "roll", anchors: false });
    }
    const top = y0 + H;
    const ys = top - 0.03;
    const sr = v.innerR(ys - y0) - 1e-3;
    const soil = polarDisc(16, 2, () => sr, (w, a) => 6e-3 * noise3(Math.cos(a) * 3 * w, 0, Math.sin(a) * 3 * w, 3) * w);
    b.add(faceted(soil), "soil", { p: [0, ys, 0] });
    b.mark("pot", [0, top, 0]);
    b.add(rbox(0.016, 0.055, 3e-3, 1e-3), "paint.white", { p: [sr * 0.65, ys + 0.022, sr * 0.3], r: [0, 0.5, 0.08] });
    b.add(rbox(0.012, 9e-3, 35e-4, 1e-3), "paint.secondary", { p: [sr * 0.65, ys + 0.038, sr * 0.3], r: [0, 0.5, 0.08] });
    const sb = b.part("seed", { p: [0, ys, 0] });
    for (let i = 0; i < 3; i++) sb.add(faceted(ellipsoid(5e-3, 3e-3, 4e-3, 5, 3)), "wood.light", { p: [(r() - 0.5) * 0.04, 4e-3, (r() - 0.5) * 0.04] });
    const sp = b.part("sprout", { p: [0, ys, 0] });
    [[0, 0, 1], [sr * 0.45, -sr * 0.2, 0.78], [-sr * 0.35, sr * 0.35, 0.68]].forEach(([x, z, k], i) => {
      const h = 0.09 * k;
      sp.add(sweep([[x, 0, z], [x + 6e-3, h * 0.55, z], [x, h, z]], 3e-3, { seg: 5, radial: 5 }), "foliage.light");
      for (const s of [0, PI]) sp.add(orient(leaf(0.04 * k, 0.027 * k, { round: 0.7, cup: 0.4, segU: 3, segV: 2 }), 1.1, s + 0.3 + i, [x, h, z]), "foliage.light");
      for (const s of [PI / 2, -PI / 2]) sp.add(orient(leaf(0.026 * k, 0.016 * k, { round: 0.4, cup: 0.5, curl: 0.4, segU: 3, segV: 2 }), 0.5, s + 0.3 + i, [x, h + 2e-3, z]), "foliage.leaf");
    });
    const pb = b.part("plant", { p: [0, ys, 0] });
    const bloom = pb.part("bloom");
    const sick = pb.part("sick");
    const pts = [];
    const kind = POTTED.includes(c.variant) ? c.variant : "leafy";
    plantBody(pb, bloom, kind, r, pts, c.m("leaves", kind === "cactus" ? "foliage.dark" : "foliage.leaf"), sick);
    pb.mark("foliage", [0, kind === "cactus" ? 0.18 : 0.22, 0]);
    const pests = pb.part("pests");
    pts.forEach((p, i) => {
      for (let k = 0; k < 11; k++) {
        const s = 42e-4 + r() * 18e-4;
        const q = [p[0] + (r() - 0.5) * 0.034, p[1] + s * 0.8 + (r() - 0.5) * 6e-3, p[2] + (r() - 0.5) * 0.034];
        pests.add(faceted(ellipsoid(s * 1.4, s, s, 5, 3)), i % 2 ? "cotton" : "ink", { p: q, r: [0, r() * TAU, 0] });
        if (i % 2 && k % 4 === 0) pests.add(blob(s * 1.5, { seed: k, amp: 0.4, detail: 0 }), "cotton", { p: [q[0], q[1] + s * 0.5, q[2]] });
      }
    });
  }
};
const bonsai = {
  desc: "Bonsai, 40 cm: twisting trunk with flared roots, five domed cloud pads crowned with crinkly leaf clumps (parts pad0..4, anchors branch0..4 for trimming) in a glazed rectangular tray with a moss cushion and a mossy accent stone. State overgrown shows leafy stray shoots (leaf pairs and a tip tuft) to trim",
  category: "nature",
  tags: ["bonsai", "tree", "miniature", "japanese", "trim", "zen", "plant"],
  slots: { tray: "ceramic.glaze", leaves: "foliage.dark", bark: "bark" },
  anchors: ["branch0", "branch1", "branch2", "top"],
  budget: "medium",
  states: {
    overgrown: { desc: "stray light-green shoots poke out of the pads (trim them)", default: false, apply: (obj, v) => {
      const s = obj.getObjectByName("sprigs");
      if (s) s.visible = !!v;
    } }
  },
  gallery: { overgrown: { state: { overgrown: true } } },
  build(c) {
    const b = c.b;
    const r = c.rnd;
    const tray = c.m("tray", M(3956602, "ceramic"));
    b.add(rbox(0.36, 0.05, 0.24, 0.012), tray, { p: [0, 0.035, 0] });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(rbox(0.04, 0.014, 0.03, 4e-3), tray, { p: [sx * 0.14, 7e-3, sz * 0.09] });
    for (const sz of [-1, 1]) b.add(rbox(0.36, 0.022, 0.016, 6e-3), tray, { p: [0, 0.07, sz * 0.112] });
    for (const sx of [-1, 1]) b.add(rbox(0.016, 0.022, 0.21, 6e-3), tray, { p: [sx * 0.172, 0.07, 0] });
    b.add(heightfield(0.33, 0.21, 10, 6, (x, z) => 0.012 * Math.exp(-(x * x + z * z) * 40) + 3e-3 * noise3(x * 40, 0, z * 40, 2)), "soil", { p: [0, 0.062, 0] });
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4;
      const d = Math.sqrt((i + 0.5) / 9) * 0.05;
      const mr = 0.024 + i % 3 * 6e-3;
      b.add(blob([mr, mr * 0.62, mr], { seed: 4 + i, amp: 0.3, freq: 3, detail: 1, squash: 0.3 }), i % 3 === 0 ? "foliage.leaf" : "foliage.dark", { p: [-0.03 + Math.cos(a) * d * 1.3, 0.066, 0.02 + Math.sin(a) * d] });
    }
    b.add(rockGeo([0.034, 0.03, 0.026], { seed: 2, amp: 0.22, stone: tokenColor("stone.light"), moss: 0.8, detail: 1 }), "vc.flat", { p: [0.1, 0.062, 0.045], r: [0, 0.5, 0] });
    b.add(rockGeo([0.014, 0.01, 0.012], { seed: 7, amp: 0.2, stone: tokenColor("stone.dark").lerp(tokenColor("stone.light"), 0.5) }), "vc.flat", { p: [0.135, 0.062, 0.02] });
    const bark = c.m("bark");
    const tp = [[0, 0.065, 0], [0.04, 0.12, 0.01], [-0.02, 0.2, -0.01], [0.03, 0.27, 0], [0, 0.32, 0.01]];
    b.add(faceted(sweep(tp, (t) => 0.03 * (1 - t * 0.7) * (1 + 0.6 * Math.exp(-t * 14)), { seg: 16, radial: 8, caps: [false, true] })), bark);
    for (let i = 0; i < 4; i++) {
      const a = i * 1.6 + 0.4;
      b.add(limb([[0, 0.07, 0], [Math.cos(a) * 0.055, 0.064, Math.sin(a) * 0.04]], 0.012, 4e-3, 5, 2), bark);
    }
    const pads = [[[0.11, 0.17, 0.02], 0.075], [[-0.1, 0.22, 0], 0.07], [[0.07, 0.28, -0.03], 0.06], [[-0.05, 0.33, 0.03], 0.055], [[0.01, 0.37, 0], 0.06]];
    const sprigs = b.part("sprigs");
    pads.forEach(([p, s], i) => {
      const from = tp[Math.min(4, 1 + Math.floor(i * 0.8))];
      b.add(limb([from, [lerp(from[0], p[0], 0.5), lerp(from[1], p[1], 0.3), lerp(from[2], p[2], 0.5)], p], 9e-3, 4e-3, 5, 4), bark);
      const pb = b.part(`pad${i}`, { p });
      pb.add(blob([s * 0.72, s * 0.38, s * 0.6], { seed: i * 5, amp: 0.18, detail: 1, squash: 0.45 }), c.m("leaves"), { p: [0, s * 0.1, 0] });
      for (let k = 0; k < 7; k++) {
        const a = k * 2.4 + i;
        const d = Math.sqrt((k + 0.5) / 7) * s * 0.52;
        const cr = s * (0.24 + r() * 0.08);
        pb.add(blob([cr, cr * 0.72, cr], { seed: i * 11 + k, amp: 0.3, freq: 2.6, detail: 1 }), k % 3 === 0 ? "foliage.leaf" : c.m("leaves"), { p: [Math.cos(a) * d, s * 0.2 + s * 0.12 * (1 - d / (s * 0.52)), Math.sin(a) * d * 0.85] });
      }
      b.mark(`branch${i}`, [p[0], p[1] + s * 0.25, p[2]]);
      for (let k = 0; k < 2; k++) {
        const a = r() * TAU;
        const s0 = [p[0] + Math.cos(a) * s * 0.3, p[1] + s * 0.25, p[2] + Math.sin(a) * s * 0.3];
        const s1 = [s0[0] + Math.cos(a) * 0.02, s0[1] + 0.05, s0[2] + Math.sin(a) * 0.02];
        const s2 = [s0[0] + Math.cos(a) * 0.045, s0[1] + 0.085 + r() * 0.02, s0[2] + Math.sin(a) * 0.045];
        sprigs.add(sweep([s0, s1, s2], (t) => 24e-4 - 1e-3 * t, { seg: 5, radial: 4 }), "foliage.light");
        for (const t of [0.4, 0.7]) {
          const q = [lerp(s0[0], s2[0], t), lerp(s0[1], s2[1], t), lerp(s0[2], s2[2], t)];
          for (const sd of [-1, 1]) sprigs.add(blob([0.013, 4e-3, 7e-3], { seed: k * 7 + t * 10 + sd, amp: 0.15, detail: 0 }), "foliage.light", { p: [q[0] - Math.sin(a) * sd * 0.01, q[1] + 2e-3, q[2] + Math.cos(a) * sd * 0.01], r: [0, -a + (sd > 0 ? 0 : PI), 0] });
        }
        sprigs.add(blob([0.014, 0.011, 0.014], { seed: k + i * 3, amp: 0.25, detail: 0 }), "foliage.light", { p: s2 });
      }
    });
    b.mark("top", [0, 0.4, 0]);
  }
};
let FRESNEL_GLASS;
function fresnelGlass() {
  if (FRESNEL_GLASS) return FRESNEL_GLASS;
  const gm = M("glass.clear").clone();
  gm.side = FrontSide;
  gm.roughness = 0.2;
  gm.opacity = 0.2;
  gm.depthWrite = false;
  gm.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      "#include <dithering_fragment>",
      "float frs = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.5);\n gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.42, 0.62, 0.52), frs * 0.7);\n gl_FragColor.a = mix(gl_FragColor.a, 0.9, frs);\n#include <dithering_fragment>"
    );
  };
  gm.customProgramCacheKey = () => "c310a-fresnel-glass";
  FRESNEL_GLASS = gm;
  return gm;
}
const terrarium = {
  desc: "Terrarium, 24 cm open glass globe (4 mm glass shell with a base and a fresnel-tinted outline, 5 mm tinted lip ring on the glass lip) showing grey pebble, charcoal, sand and soil layers, moss mounds, mini rocks, three 8-10 cm succulent rosettes, an upright fern sprig and a driftwood twig. Param glass=false for the contents alone. Anchor inside (soil surface)",
  category: "nature",
  tags: ["terrarium", "succulent", "moss", "glass", "miniature", "plant", "desk"],
  anchors: ["inside", "top"],
  budget: "medium",
  ao: 0.12,
  params: { glass: "include the glass globe (default true)" },
  gallery: { contents: { params: { glass: false } } },
  build(c) {
    const b = c.b;
    const r = c.rnd;
    const H = 0.24;
    const R = 0.13;
    const prof = [[0.55, 0], [0.9, 0.18], [1, 0.45], [0.88, 0.8], [0.62, 0.98], [0.64, 1]];
    const wall = 4e-3;
    const profR = (y) => {
      const t = Math.min(1, Math.max(0, y / H));
      for (let k = 1; k < prof.length; k++)
        if (t <= prof[k][1]) {
          const f = (t - prof[k - 1][1]) / (prof[k][1] - prof[k - 1][1]);
          return R * lerp(prof[k - 1][0], prof[k][0], f);
        }
      return R * prof[prof.length - 1][0];
    };
    const inR = (y) => (profR(y) - wall) * 0.9;
    const lip = M(6265472, "gloss");
    if (c.param("glass", true)) {
      const pts = [[0, 0]];
      for (let k = 0; k <= 24; k++) {
        const y = k / 24 * H;
        pts.push([profR(y), y]);
      }
      for (let k = 12; k >= 0; k--) {
        const y = wall + k / 12 * (H - wall);
        pts.push([profR(y) - wall, y]);
      }
      pts.push([0, wall]);
      const glass = dropDegenerate(lathe(pts, 40, 60));
      tint(glass, (_x, y) => y < 0.014 || y > H - 0.035 ? [0.7, 0.9, 0.78] : [0.9, 0.98, 0.93]);
      b.add(glass, fresnelGlass());
      b.add(torus(profR(H) - 8e-4, 28e-4, 6, 44).rotateX(PI / 2), lip, { p: [0, H - 22e-4, 0] });
      b.add(torus(profR(2e-3) - 12e-4, 24e-4, 6, 32).rotateX(PI / 2), lip, { p: [0, 24e-4, 0] });
    }
    const layer = (ya, yb, col, rough = 0, bumps = 0) => {
      const ra = inR(ya) - 5e-4;
      const rb = inR(yb) - 5e-4;
      const g = lathe([[0, ya], [ra, ya], [lerp(ra, rb, 0.5) + (rough ? 1e-3 : 0), (ya + yb) / 2], [rb, yb], [0, yb]], 32, 0);
      const p = g.getAttribute("position");
      for (let k = 0; k < p.count; k++) {
        const x = p.getX(k);
        const z = p.getZ(k);
        const rr = Math.hypot(x, z);
        if (rough && p.getY(k) > yb - 1e-4) p.setY(k, yb + rough * noise3(x * 60, 0, z * 60, 1) * (rr < rb * 0.9 ? 1 : 0));
        if (bumps && rr > 0.01) {
          const f2 = 1 + bumps * (noise3(x * 140, p.getY(k) * 140, z * 140, 3) - 0.5);
          p.setXYZ(k, x * f2, p.getY(k), z * f2);
        }
      }
      const f = paint(faceted(g), (x, y, z) => col(noise3(x * 260, y * 260, z * 260, 2)), true);
      b.add(f, "vc.flat");
    };
    const grav = new Color(10132120);
    layer(4e-3, 0.032, (n) => grav.clone().multiplyScalar(0.55 + 0.75 * n).lerp(new Color(13154464), n > 0.65 ? 0.45 : 0), 0, 0.12);
    layer(0.032, 0.047, (n) => new Color(1381396).multiplyScalar(0.7 + 0.8 * n));
    layer(0.047, 0.053, (n) => new Color(13218942).multiplyScalar(0.85 + 0.3 * n));
    layer(0.053, 0.078, (n) => tokenColor("soil").multiplyScalar(0.8 + 0.4 * n), 7e-3);
    const ys = 0.081;
    b.mark("inside", [0, ys, 0]);
    const sc = 0.9;
    for (let i = 0; i < 4; i++) {
      const a = i / 4 * TAU + 0.3;
      b.add(blob([0.03, 0.013, 0.026], { seed: i, amp: 0.25, detail: 1 }), i % 2 ? "foliage.leaf" : M(8364106, "flat"), { p: [Math.cos(a) * 0.07 * sc, ys - 2e-3, Math.sin(a) * 0.065 * sc] });
    }
    rockBlob(b.at({ p: [-0.03, ys - 4e-3, -0.04] }), { r: 0.022, look: "stone.dark", seed: 3 });
    rockBlob(b.at({ p: [0.05, ys - 4e-3, -0.02] }), { r: 0.014, look: "stone.light", seed: 4 });
    const ros = (p, s, look) => {
      for (let k = 0; k < 3; k++) {
        const n = 8 - k * 2;
        for (let i = 0; i < n; i++) {
          const g = leafSurf(s * (1 - k * 0.25), s * 0.55, { cup: 0.6, curl: 0.4 + k * 0.3, nu: 4, nv: 2 });
          tint(g, (_x, y) => y > s * 0.75 ? [1.2, 0.85, 0.9] : 1);
          b.add(orient(g, 1.15 - k * 0.4, i / n * TAU + k * 0.4, p), look);
        }
      }
    };
    ros([5e-3, ys, 0.025], 0.052, M(9418916, "leaf"));
    ros([-0.05, ys, 0.03], 0.04, M(11781230, "leaf"));
    ros([0.05, ys + 6e-3, 0.035], 0.036, M(10135658, "leaf"));
    const fp = [-0.022, ys, -0.055];
    for (let i = 0; i < 6; i++) b.add(orient(leafSurf(0.1 + r() * 0.03, 0.03, { curl: 0.5, cup: 0.3, nu: 9, nv: 3, slits: true }), 0.18 + i % 3 * 0.12, i / 6 * TAU + r() * 0.3, fp), "foliage.dark");
    b.add(limb([[0.035, ys - 4e-3, -0.03], [0.04, ys + 0.06, -0.035], [0.03, ys + 0.115, -0.03]], 4e-3, 22e-4, 5, 4), M(10126438, "flat"));
    b.add(limb([[0.04, ys + 0.06, -0.035], [0.058, ys + 0.09, -0.028]], 22e-4, 15e-4, 4, 2), M(10126438, "flat"));
    b.mark("top", [0, H, 0]);
  }
};
const CROPS = ["carrot", "lettuce", "tomato", "pumpkin", "sunflower", "wheat"];
function featherFrond(b, a, len, look, lean = 0.3) {
  const fb = b.at({ r: [0, a, 0] });
  const path = [];
  for (let k = 0; k <= 5; k++) {
    const t = k / 5;
    path.push([0, t * len * (1 - 0.15 * t), len * (lean * t + 0.25 * t * t)]);
  }
  fb.add(sweep(path, (t) => 3e-3 * (1 - 0.5 * t), { seg: 6, radial: 3 }), look);
  for (let k = 1; k <= 5; k++) {
    const p = path[k];
    const s = 1 - (k - 1) * 0.14;
    for (const sd of [-1, 1]) fb.add(orient(leafSurf(len * 0.26 * s, len * 0.14 * s, { curl: 0.4, cup: 0.2, nu: 5, nv: 2, slits: true }), -0.3, 0, p, sd * 1.05), look);
  }
  fb.add(orient(leafSurf(len * 0.2, len * 0.12, { curl: 0.4, cup: 0.2, nu: 5, nv: 2, slits: true }), 0.2, 0, path[5]), look);
}
function pumpkinGeo(R, H) {
  const g = lathe([[0, 0.05 * H], [R * 0.6, 0], [R * 0.95, 0.25 * H], [R, 0.5 * H], [R * 0.85, 0.85 * H], [R * 0.3, H], [0, 0.92 * H]], 24, 0);
  const p = g.getAttribute("position");
  for (let k = 0; k < p.count; k++) {
    const a = Math.atan2(p.getZ(k), p.getX(k));
    const f = 0.9 + 0.1 * Math.abs(Math.cos(a * 5));
    p.setXYZ(k, p.getX(k) * f, p.getY(k), p.getZ(k) * f);
  }
  return faceted(g);
}
function rowSpots(kind) {
  if (kind === "pumpkin") return [[0, 0, 0], [0.3, 0, 0.02], [0.6, 0, -0.01]];
  if (kind === "sunflower") return [[-0.16, 0, 0.06], [0, 0, -0.04], [0.16, 0, 0.05]];
  return [[-0.16, 0, 0.05], [-0.08, 0, -0.06], [0, 0, 0.04], [0.08, 0, -0.05], [0.16, 0, 0.05]];
}
function cropStage(b, kind, st, r) {
  const leafL = "foliage.leaf";
  const y0 = 0.05;
  if (st === 0) {
    const spots = rowSpots(kind).filter((_, i, a) => a.length < 4 || i % 2 === 0);
    const xs0 = Math.min(...spots.map((q) => q[0])) - 0.05;
    const xs1 = Math.max(...spots.map((q) => q[0])) + 0.05;
    b.add(rbox(xs1 - xs0, 4e-3, 0.05, 15e-4), M(3877405, "matte"), { p: [(xs0 + xs1) / 2, y0 - 4e-3, 0] });
    for (const [x, , zz] of spots) {
      const z = zz * 0.3;
      b.add(faceted(torus(0.04, 0.012, 4, 14)).rotateX(PI / 2), M(9071180, "matte"), { p: [x, y0 - 1e-3, z] });
      b.add(disc(0.034, 14), M(1971213, "matte"), { p: [x, y0 - 15e-4, z] });
      for (let i = 0; i < 3; i++) b.add(faceted(ellipsoid(8e-3, 5e-3, 7e-3, 5, 3)), kind === "pumpkin" || kind === "sunflower" ? "cotton" : "wood.light", { p: [x + (i - 1) * 0.013, y0 + 5e-4, z + 4e-3 * i] });
    }
    const sx = kind === "pumpkin" ? -0.14 : -0.18;
    b.add(rbox(0.012, 0.12, 6e-3, 2e-3), "wood.light", { p: [sx, y0 + 0.04, -0.12] });
    b.add(rbox(0.06, 0.07, 4e-3, 15e-4), "paper.white", { p: [sx, y0 + 0.1, -0.116] });
    b.add(rbox(0.045, 0.03, 2e-3, 1e-3), kind === "carrot" || kind === "pumpkin" ? "food.orange" : kind === "lettuce" ? "foliage.light" : kind === "tomato" ? "food.cherry" : "food.lemon", { p: [sx, y0 + 0.105, -0.1135] });
    return;
  }
  if (st === 1) {
    const narrow = kind === "wheat" || kind === "carrot";
    rowSpots(kind).forEach(([x, , z], i) => {
      const k2 = 1.1 + 0.35 * r();
      const h = 0.055 * k2;
      b.add(sweep([[x, y0 - 5e-3, z], [x + 3e-3, y0 + h * 0.6, z], [x, y0 + h, z]], 25e-4, { seg: 3, radial: 4 }), "foliage.light");
      for (const sd of [0, PI]) b.add(orient(leaf(narrow ? 0.045 * k2 : 0.034 * k2, narrow ? 7e-3 : 0.024 * k2, { round: narrow ? 0 : 0.6, cup: 0.4, segU: 3, segV: 1 }), 1, sd + i, [x, y0 + h, z]), "foliage.light");
      if (!narrow) for (const sd of [PI / 2, -PI / 2]) b.add(orient(leaf(0.02 * k2, 0.014 * k2, { round: 0.4, cup: 0.5, curl: 0.4, segU: 2, segV: 1 }), 0.45, sd + i, [x, y0 + h + 2e-3, z]), leafL);
    });
    return;
  }
  const k = st === 2 ? 0.45 : st === 3 ? 0.8 : 1;
  if (kind === "carrot") {
    const xs = [[-0.13, 0.03, 0.85], [0, -0.02, 1], [0.13, 0.03, 0.9]];
    xs.forEach(([x, z, sc], ci) => {
      const n = st === 2 ? 4 : 6;
      for (let i = 0; i < n; i++) featherFrond(b.at({ p: [x, y0, z] }), i / n * TAU + r() * 0.4 + ci, (0.22 + r() * 0.07) * k * sc, leafL, 0.18 + r() * 0.15);
      if (st >= 3) b.add(faceted(lathe([[0, -0.03], [0.014, -0.02], [0.02, 0], [0.02, 0.014], [0.014, 0.024], [5e-3, 0.027], [0, 0.027]], 12)), "food.orange", { p: [x, y0 - 6e-3, z], s: (st === 3 ? 0.75 : 1) * sc });
    });
  } else if (kind === "lettuce") {
    const rings = st === 2 ? 1 : st === 3 ? 2 : 3;
    for (let ring = 0; ring < rings; ring++) {
      const n = 6 + ring * 2;
      for (let i = 0; i < n; i++) {
        const g = leafSurf((0.09 + ring * 0.035) * k, (0.09 + ring * 0.035) * k, { curl: ring === 0 ? -0.35 : 0.25, cup: 0.75, nu: 6, nv: 4, tipPow: 1.9 });
        const p = g.getAttribute("position");
        for (let q = 0; q < p.count; q++) p.setZ(q, p.getZ(q) + 7e-3 * Math.sin(p.getX(q) * 160) * (p.getY(q) / 0.1));
        g.computeVertexNormals();
        b.add(orient(g, ring === 0 ? 0.3 : 0.55 + ring * 0.16, i / n * TAU + ring * 0.4, [0, y0 - 8e-3, 0]), ring === 0 ? "foliage.light" : leafL);
      }
    }
    if (st === 4) b.add(blob([0.05, 0.045, 0.05], { seed: 3, amp: 0.15, detail: 1 }), "foliage.light", { p: [0, y0 + 0.045, 0] });
  } else if (kind === "tomato") {
    const pb = b.at({ p: [0, y0 - 8e-3, 0], s: (st === 2 ? 0.6 : k) * 1.3 });
    plantBody(pb, st === 4 ? pb : new B(), "tomato", r, [], leafL);
    if (st === 3) for (let i = 0; i < 5; i++) flowerHead(pb.at({ p: [0.05 * Math.cos(i * 2), 0.15 + i * 0.06, 0.05 * Math.sin(i * 2)] }), "daisy", 0.25, "food.lemon", "food.lemon");
    if (st === 3) for (let i = 0; i < 3; i++) pb.add(faceted(sphere(0.012, 7, 5)), "food.appleGreen", { p: [0.05 * Math.cos(i * 2 + 1), 0.2 + i * 0.07, 0.05 * Math.sin(i * 2 + 1)] });
    for (let i = 0; i < 36; i++) {
      const a = r() * TAU;
      const d = 0.04 + Math.sqrt(r()) * 0.13;
      const L = 0.03 + r() * 0.025;
      const ang = r() * TAU;
      const p0 = [Math.cos(a) * d * 1.25, y0 - 2e-3, Math.sin(a) * d];
      b.add(sweep([p0, [p0[0] + Math.cos(ang) * L, y0 - 2e-3 + 3e-3, p0[2] + Math.sin(ang) * L]], 16e-4, { seg: 1, radial: 3 }), "straw");
    }
  } else if (kind === "pumpkin") {
    const n = st === 2 ? 4 : 8;
    const vl = st === 2 ? 0.25 : 0.45;
    const ve = [vl, 0.028, 0];
    b.add(sweep([[0, 0.045, 0], [0.12, 0.05, 0.05], [vl * 0.6, 0.034, -0.03], ve], 9e-3, { seg: 12, radial: 6 }), "foliage.dark");
    if (st >= 3) b.add(sweep([[0, 0.045, 0], [-0.08, 0.045, -0.06], [-0.14, 0.035, -0.04]], 7e-3, { seg: 6, radial: 5 }), "foliage.dark");
    const leafAt = [];
    for (let i = 0; i < n; i++) leafAt.push(i < n - 2 || st === 2 ? [vl * ((i + 0.5) / (st === 2 ? n : n - 2)), 0.045, 0.06 * Math.sin(i * 2.3)] : [-0.06 - (i - n + 2) * 0.06, 0.045, -0.05]);
    leafAt.forEach((p, i) => {
      const lk = st === 2 ? 0.6 : 1;
      const top = [p[0], p[1] + 0.11 * lk, p[2] + 0.02];
      b.add(sweep([p, top], 5e-3, { seg: 2, radial: 4 }), "foliage.dark");
      b.add(orient(leafSurf(0.17 * lk, 0.19 * lk, { heart: 0.6, curl: 0.5, cup: 0.3, nu: 6, nv: 4, tipPow: 0.6 }), 1.2, i * 2.1, top), leafL);
    });
    if (st >= 3) {
      const R = st === 3 ? 0.07 : 0.17;
      const H = st === 3 ? 0.09 : 0.22;
      const cpos = [ve[0] + R * 0.95, 0.042, 0];
      b.add(pumpkinGeo(R, H), st === 3 ? "food.appleGreen" : "food.orange", { p: cpos });
      const top = [cpos[0], cpos[1] + H * 0.93, cpos[2]];
      b.add(sweep([ve, [ve[0] + R * 0.25, H * 0.6, ve[2] + 0.01], [top[0] - R * 0.15, H * 0.98, top[2]]], 6e-3, { seg: 8, radial: 5 }), "foliage.dark");
      b.add(limb([top, [top[0] + 5e-3, top[1] + H * 0.18, top[2] + 4e-3], [top[0] + 0.03, top[1] + H * 0.26, top[2] + 6e-3]], R * 0.08, R * 0.055, 6, 3), "foliage.dry");
      if (st === 3) {
        flowerHead(b.at({ p: [0.2, 0.08, 0.1] }), "tulip", 1.4, "food.lemon");
        flowerHead(b.at({ p: [0.32, 0.075, -0.09] }), "tulip", 1.2, "food.lemon");
      }
    }
  } else if (kind === "sunflower") {
    const H = st === 2 ? 0.35 : st === 3 ? 1.1 : 1.7;
    b.add(limb([[0, 0.03, 0], [0.01, H * 0.5, 0], [0, H * 0.94, 0.03], [0, H, 0.08]], 0.015 * k + 2e-3, 0.011 * k, 7, 8), "foliage.dark");
    const nl = st === 2 ? 4 : 9;
    for (let i = 0; i < nl; i++) b.add(orient(leafSurf(0.2 * k + 0.05, 0.17 * k + 0.04, { heart: 0.5, curl: 0.7, cup: 0.3, nu: 5, nv: 3 }), 1, i * 2.4, [0, 0.1 + i / nl * H * 0.8, 0]), leafL);
    if (st === 3) b.add(faceted(sphere(0.06, 8, 6)), "foliage.dark", { p: [0, H + 0.02, 0.09] });
    if (st === 4) {
      const hb = b.at({ p: [0, H, 0.1], r: [PI / 2 - 0.3, 0, 0] });
      hb.add(faceted(ellipsoid(0.085, 0.034, 0.085, 16, 6)), M(4860950, "matte"), { p: [0, 0.016, 0] });
      hb.add(faceted(torus(0.072, 0.012, 4, 18)).rotateX(PI / 2), M(7029280, "matte"), { p: [0, 0.024, 0] });
      const pl = brightPetal("food.lemon");
      for (let ring = 0; ring < 2; ring++)
        for (let i = 0; i < 22; i++) {
          const a = (i + ring * 0.5) / 22 * TAU;
          hb.add(orient(leaf(0.065 - ring * 8e-3, 0.024, { cup: 0.3, curl: 0.25, segU: 3, segV: 2 }), PI / 2 - 0.12 - ring * 0.18, a, [Math.sin(a) * 0.075, 0.01 - ring * 4e-3, Math.cos(a) * 0.075]), pl);
        }
      hb.add(faceted(lathe([[0, -0.05], [0.04, -0.045], [0.08, -0.025], [0.095, 0], [0, 0]], 14)), "foliage.dark");
      for (let i = 0; i < 12; i++) hb.add(orient(leaf(0.04, 0.02, { cup: 0.3, segU: 2, segV: 1 }), PI / 2 + 0.5, (i + 0.25) / 12 * TAU, [Math.sin(i / 12 * TAU) * 0.08, -6e-3, Math.cos(i / 12 * TAU) * 0.08]), leafL);
    }
  } else {
    const n = st === 2 ? 22 : 36;
    const H = st === 2 ? 0.2 : st === 3 ? 0.6 : 0.85;
    const look = doubleSided(st === 4 ? "straw" : "foliage.leaf");
    for (let i = 0; i < n; i++) {
      const a = r() * TAU;
      const d = Math.sqrt(r());
      const base = [Math.cos(a) * d * 0.15, 0.045, Math.sin(a) * d * 0.11];
      const top = [base[0] * 1.6 + (r() - 0.5) * 0.06, H * (0.85 + r() * 0.15), base[2] * 1.6 + (r() - 0.5) * 0.06];
      if (st === 2) {
        b.add(orient(leaf(H, 0.012, { curl: 0.3, segU: 4, segV: 1 }), 0.12 + r() * 0.22, a, base), look);
        continue;
      }
      const mid = [lerp(base[0], top[0], 0.5), H * 0.5, lerp(base[2], top[2], 0.5)];
      b.add(sweep([base, mid, top], 25e-4, { seg: 5, radial: 3 }), look);
      b.add(orient(leaf(H * 0.38, 0.01, { curl: 0.35, segU: 3, segV: 1 }), 0.22, a + 1, [lerp(base[0], top[0], 0.2), base[1] + H * 0.18, lerp(base[2], top[2], 0.2)]), look);
      const dl = Math.hypot(top[0] - mid[0], top[1] - mid[1], top[2] - mid[2]);
      const dir = [(top[0] - mid[0]) / dl, (top[1] - mid[1]) / dl, (top[2] - mid[2]) / dl];
      const ear = faceted(ellipsoid(8e-3, 7e-3, 0.035, 6, 5));
      b.add(ear, st === 4 ? M(14264650, "matte") : "foliage.light", { p: [top[0] + dir[0] * 0.03, top[1] + dir[1] * 0.03, top[2] + dir[2] * 0.03], r: aim(dir) });
      const tip = [top[0] + dir[0] * 0.058, top[1] + dir[1] * 0.058, top[2] + dir[2] * 0.058];
      if (st === 4) for (let q = 0; q < 3; q++) b.add(sweep([tip, [tip[0] + dir[0] * 0.05 + (q - 1) * 0.012, tip[1] + dir[1] * 0.05, tip[2] + dir[2] * 0.05 + (r() - 0.5) * 0.01]], 8e-4, { seg: 1, radial: 3 }), look);
    }
  }
}
const HARVEST = { carrot: [0, 0.07, -0.02], lettuce: [0, 0.1, 0], tomato: [0.02, 0.3, 0.05], pumpkin: [0.61, 0.16, 0], sunflower: [0, 1.7, 0.12], wheat: [0, 0.85, 0] };
const cropPlant = {
  desc: "Crop plant on a tilled row bed (50 x 36 cm, 4.5 cm high, furrows, lighter dry edges), five growth stages (0 = a sown row of seed holes with a marker stick, 1 = a row of seedlings): carrot (three carrots, orange shoulders proud at harvest), lettuce head, staked tomato in straw mulch (red trusses on the vine), pumpkin vine (small green fruit at stage 3, 35 cm orange pumpkin at 4, on a 1 x 0.5 m bed), sunflower (1.8 m on a 62 x 50 cm bed, 28 cm head facing slightly up), dense wheat clump (36 golden ears). State stage 0 seed .. 4 ripe; anchor harvest at the produce",
  category: "nature",
  tags: ["crop", "farm", "garden", "grow", "vegetable", "carrot", "lettuce", "tomato", "pumpkin", "sunflower", "wheat", "harvest"],
  variants: CROPS,
  anchors: ["harvest", "top"],
  states: {
    stage: { desc: "growth stage 0 seed (hole + marker stick), 1 sprout, 2 young plant, 3 flowering / small green fruit, 4 mature, ripe and harvestable (large orange pumpkin)", default: 4, range: [0, 4], apply: (obj, v) => showStage(obj, "stage", 5, Math.round(Math.min(4, Math.max(0, Number(v))))) }
  },
  gallery: {
    ...Object.fromEntries(CROPS.slice(1).map((k) => [k, { variant: k }])),
    carrotSeed: { variant: "carrot", state: { stage: 0 } },
    sproutStage: { variant: "lettuce", state: { stage: 1 } },
    tomatoYoung: { variant: "tomato", state: { stage: 2 } },
    pumpkinYoung: { variant: "pumpkin", state: { stage: 3 } },
    wheatGreen: { variant: "wheat", state: { stage: 3 } }
  },
  build(c) {
    const b = c.b;
    const kind = CROPS.includes(c.variant) ? c.variant : "carrot";
    if (kind === "pumpkin") rowBed(b, 1, 0.5, 0.04, 0.32, c.seed);
    else if (kind === "sunflower") rowBed(b, 0.62, 0.5, 0.045, 0, c.seed);
    else if (kind === "wheat") rowBed(b, 0.5, 0.4, 0.045, 0, c.seed);
    else rowBed(b, 0.5, 0.36, 0.045, 0, c.seed);
    for (let st = 0; st < 5; st++) cropStage(b.part(`stage${st}`), kind, st, rng(c.seed + st));
    b.mark("harvest", HARVEST[kind]);
    b.mark("top", [0, 0.05, 0]);
  }
};
const raisedBed = {
  desc: "Raised garden bed, 1.2 x 0.6 x 0.3 m: two courses of grained planks, dark corner posts with steel brackets, raked soil with six planting holes (anchors hole0..5) and a seed-packet label stake",
  category: "nature",
  tags: ["garden", "raised bed", "planter", "soil", "farm", "grow", "vegetable", "plot"],
  slots: { wood: "wood.mid", soil: "soil" },
  anchors: ["hole0", "hole1", "hole2", "hole3", "hole4", "hole5", "top"],
  build(c) {
    const b = c.b;
    const W = 1.2;
    const D = 0.6;
    const t = 0.035;
    const bh = 0.14;
    const wood = c.m("wood");
    for (let row = 0; row < 2; row++) {
      const y = 0.01 + row * (bh + 5e-3);
      for (const sz of [-1, 1]) plank(b.at({ p: [0, y + bh / 2, sz * (D / 2 - t / 2)], r: [PI / 2, 0, 0] }).at({ p: [0, -t / 2, 0] }), { len: W - 2e-3, w: bh, t, look: wood, axis: "x", seed: row * 2 + sz + 3 });
      for (const sx of [-1, 1]) plank(b.at({ p: [sx * (W / 2 - t / 2), y + bh / 2, 0], r: [0, PI / 2, 0] }).at({ r: [PI / 2, 0, 0] }).at({ p: [0, -t / 2, 0] }), { len: D - 2 * t - 4e-3, w: bh, t, look: wood, axis: "x", seed: row + sx + 9 });
    }
    const top = 0.01 + 2 * bh + 5e-3;
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        const px = sx * (W / 2 - 0.04);
        const pz = sz * (D / 2 - 0.04);
        b.add(rbox(0.055, top + 0.01, 0.055, 8e-3), "wood.mid", { p: [px, (top + 0.01) / 2, pz] });
        b.add(faceted(lathe([[0.042, 0], [0.042, 8e-3], [0, 0.03]], 4, 0, PI / 4)), wood, { p: [px, top + 8e-3, pz] });
        b.add(rbox(4e-3, 0.08, 0.07, 15e-4), "metal.steel", { p: [sx * (W / 2 + 2e-3), top - 0.06, sz * (D / 2 - 0.05)] });
        b.add(rbox(0.07, 0.08, 4e-3, 15e-4), "metal.steel", { p: [sx * (W / 2 - 0.05), top - 0.06, sz * (D / 2 + 2e-3)] });
        for (const dy of [-0.022, 0.022]) {
          b.add(faceted(cyl(6e-3, 4e-3, 6)).rotateZ(-sx * PI / 2), "metal.dark", { p: [sx * (W / 2 + 3e-3), top - 0.06 + dy, sz * (D / 2 - 0.05)] });
          b.add(faceted(cyl(6e-3, 4e-3, 6)).rotateX(sz * PI / 2), "metal.dark", { p: [sx * (W / 2 - 0.05), top - 0.06 + dy, sz * (D / 2 + 3e-3)] });
        }
      }
    const holes = [];
    for (const z of [-0.12, 0.12]) for (const x of [-0.36, 0, 0.36]) holes.push([x, 0, z]);
    const sy = top - 0.04;
    const h = (x, z) => {
      let y = 0.012 * Math.sin(z * 60) * 0.5 + 6e-3 * noise3(x * 30, 0, z * 30, c.seed);
      for (const p of holes) {
        const d = Math.hypot(x - p[0], z - p[2]);
        y -= 0.03 * Math.exp(-(d * d) / 12e-4);
        y += 0.012 * Math.exp(-((d - 0.06) ** 2) / 4e-4);
      }
      return y;
    };
    const g = heightfield(W - 2 * t - 4e-3, D - 2 * t - 4e-3, 52, 24, h);
    const soilC = (c.overridden("soil") ? c.m("soil").color?.clone() : void 0) ?? tokenColor("soil");
    paint(g, (_x, y) => soilC.clone().multiplyScalar(y < -0.012 ? 0.55 : 0.95 + y * 6), true);
    b.add(g, M("vc.flat"), { p: [0, sy, 0] });
    holes.forEach((p, i) => b.mark(`hole${i}`, [p[0], sy + h(p[0], p[2]), p[2]]));
    b.add(rbox(0.014, 0.24, 8e-3, 2e-3), "wood.light", { p: [0.5, sy + 0.08, 0.2] });
    b.add(rbox(0.08, 0.11, 8e-3, 2e-3), "paper.white", { p: [0.5, sy + 0.17, 0.208] });
    b.add(rbox(0.08, 0.018, 0.01, 2e-3), "paper.kraft", { p: [0.5, sy + 0.226, 0.209] });
    b.add(rbox(0.062, 0.05, 2e-3, 1e-3), "paint.primary", { p: [0.5, sy + 0.18, 0.2128] });
    b.add(rbox(0.05, 0.012, 2e-3, 1e-3), "ink", { p: [0.5, sy + 0.135, 0.2128] });
    b.mark("top", [0, sy, 0]);
  }
};
const lib310a = {
  terrainPatch,
  horizonRing,
  skyDome,
  waterBody,
  tree,
  rock,
  flower,
  bouquet,
  pottedPlant,
  cropPlant,
  bush,
  bonsai,
  terrarium,
  raisedBed
};
export {
  lib310a
};
