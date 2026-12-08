/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BackSide, BufferAttribute, BufferGeometry, Color, DoubleSide, PlaneGeometry } from "@iwsdk/core";
import { aim, basis } from "../builder.js";
import { box, ext, lathe, noise3, paint, petal, polyShape, rbox, rng, rod } from "../core.js";
import { blob, cyl, ellipsoid, faceted, rboxN, sphere, surface, sweep, torus } from "../geo.js";
import { doubleSided, M, tint, tokenColor } from "../look.js";
import { insectBody } from "../parts/creature.js";
import { foliage, rockBlob } from "../parts/nature.js";
const TAU = Math.PI * 2;
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const sstep = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const ICE = () => M(13625588, "gloss");
const HONEY = () => M(14256668, "gloss");
const WAX = () => M(15320163, "matte");
const DRIFT = () => M(13484718, "flat");
const ASH = () => M(5920338, "flat");
const ALPHA = /* @__PURE__ */ new Map();
function alphaMat(look, opacity, emissive = 0) {
  const base = M(look);
  const key = `${base.uuid}|${opacity}|${emissive}`;
  let m = ALPHA.get(key);
  if (!m) {
    m = base.clone();
    delete m.userData.token;
    m.transparent = true;
    m.opacity = opacity;
    m.depthWrite = false;
    m.side = DoubleSide;
    m.shadowSide = BackSide;
    if (emissive > 0) {
      m.emissive.copy(m.color);
      m.emissiveIntensity = emissive;
    }
    ALPHA.set(key, m);
  }
  return m;
}
function glowMat(hex, finish, e) {
  const key = `glow|${hex}|${finish}|${e}`;
  let m = ALPHA.get(key);
  if (!m) {
    m = M(hex, finish).clone();
    m.emissive.setHex(hex);
    m.emissiveIntensity = e;
    ALPHA.set(key, m);
  }
  return m;
}
function sink(g, d) {
  g.translate(0, -d, 0);
  return g;
}
function orient(g, dir) {
  g.computeVertexNormals();
  const n = g.getAttribute("normal");
  let s = 0;
  for (let i = 0; i < n.count; i++) s += n.getX(i) * dir[0] + n.getY(i) * dir[1] + n.getZ(i) * dir[2];
  if (s < 0) {
    const idx = g.index;
    if (idx) {
      for (let i = 0; i < idx.count; i += 3) {
        const t = idx.getX(i + 1);
        idx.setX(i + 1, idx.getX(i + 2));
        idx.setX(i + 2, t);
      }
      idx.needsUpdate = true;
    }
    g.computeVertexNormals();
  }
  return g;
}
function solidFromTris(pos, tri, centre) {
  const P = (i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
  for (let t = 0; t < tri.length; t += 3) {
    const a = P(tri[t]);
    const b = P(tri[t + 1]);
    const c = P(tri[t + 2]);
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const m = [(a[0] + b[0] + c[0]) / 3 - centre[0], (a[1] + b[1] + c[1]) / 3 - centre[1], (a[2] + b[2] + c[2]) / 3 - centre[2]];
    if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0) {
      const k = tri[t + 1];
      tri[t + 1] = tri[t + 2];
      tri[t + 2] = k;
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(tri);
  g.computeVertexNormals();
  return g;
}
function panel(p00, p10, p01, p11, nu, nv, out) {
  const g = surface(nu, nv, (u, v) => {
    const a = (k) => (1 - u) * (1 - v) * p00[k] + u * (1 - v) * p10[k] + (1 - u) * v * p01[k] + u * v * p11[k];
    return [a(0), a(1), a(2)];
  });
  return orient(g, out);
}
function mound(nu, nv, R, h) {
  const g = surface(
    nu,
    nv,
    (u, v) => {
      const a = u * TAU;
      const r = R(a) * v;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      return [x, v >= 1 ? 0 : Math.max(0, h(x, z, v)), z];
    },
    { closedU: true }
  );
  return faceted(orient(g, [0, 1, 0]));
}
function moundBase(nu, R, y = 0) {
  const pos = [0, y, 0];
  const idx = [];
  for (let i = 0; i < nu; i++) {
    const a = i / nu * TAU;
    pos.push(Math.cos(a) * R(a), y, Math.sin(a) * R(a));
    idx.push(0, 1 + i, 1 + (i + 1) % nu);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  return faceted(orient(g, [0, -1, 0]));
}
function field(W, D, res, h) {
  const nx = W >= D ? res : Math.max(2, Math.round(res * W / D));
  const nz = D >= W ? res : Math.max(2, Math.round(res * D / W));
  const g = new PlaneGeometry(W, D, nx, nz);
  g.deleteAttribute("uv");
  g.rotateX(-Math.PI / 2);
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) p.setY(i, h(p.getX(i), p.getZ(i)));
  return faceted(g);
}
function along(b, a, to) {
  const d = [to[0] - a[0], to[1] - a[1], to[2] - a[2]];
  const up = Math.abs(d[1]) > 0.95 * Math.hypot(d[0], d[1], d[2]) ? [0, 0, 1] : [0, 1, 0];
  return b.at({ p: a, r: aim(d, up) }).at({ r: [Math.PI / 2, 0, 0] });
}
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
function blades(b, o) {
  const rnd = rng(o.seed);
  const mat = doubleSided(o.look);
  for (let i = 0; i < o.n; i++) {
    const a = rnd() * TAU;
    const d = o.r * Math.sqrt(rnd());
    const len = o.h * (0.55 + 0.45 * rnd());
    const g = petal(len, o.w * (0.8 + rnd() * 0.4), { cup: 0.35, curl: (o.curl ?? 0.6) * (0.4 + rnd()), segU: o.segU ?? 4, segV: 1, base: o.base ?? 7371360, tip: o.tip ?? 16777215 });
    g.rotateX(-(o.spread ?? 0.25) * rnd());
    g.rotateY(Math.PI / 2 - a);
    g.translate(Math.cos(a) * d, -4e-3, Math.sin(a) * d);
    b.add(faceted(g), mat);
  }
}
const furrowCount = (o) => Math.max(6, Math.round((o.seg ?? 13) * 0.75));
function furrow(o, a, y) {
  const w = noise3(Math.cos(a) * 2 + 9, y / o.len * 3, Math.sin(a) * 2, o.seed + 5) - 0.5;
  return Math.pow(Math.max(0, Math.sin(a * furrowCount(o) + w * 2.5 + o.seed)), 3);
}
function logRadius(o) {
  const fd = Math.min(5e-3, o.r * 0.12);
  return (a, y) => {
    const n = noise3(Math.cos(a) * 1.6 + 5, y / o.len * 2.5, Math.sin(a) * 1.6 + 5, o.seed) - 0.5;
    return o.r * (1 + 0.07 * n) * (1 - 0.04 * (y / o.len)) - fd * furrow(o, a, y);
  };
}
function grainShade(t, a, seed) {
  const ring = 0.85 + 0.17 * Math.sin(t * TAU * 4.5 + 0.4 * Math.sin(a * 3 + seed));
  const hw = sstep(0.46, 0.32, t);
  const sap = t > 0.88 ? 1.08 : 1;
  const k = ring * (1 - 0.42 * hw) * sap;
  return [k, k * (1 - 0.12 * hw), k * (1 - 0.25 * hw)];
}
function logPiece(b, o) {
  const arc = o.arc ?? TAU;
  const a0 = o.a0 ?? 0;
  const full = arc >= TAU - 1e-6;
  const rr = logRadius(o);
  const nFull = furrowCount(o) * 3;
  const nu = full ? nFull : Math.max(4, Math.round(nFull * arc / TAU));
  const nv = Math.max(3, Math.min(6, Math.round(o.len / (o.r * 1.6))));
  const bark = surface(
    nu,
    nv,
    (u, v) => {
      const a = a0 + u * arc;
      const r = rr(a, v * o.len);
      return [Math.cos(a) * r, v * o.len, Math.sin(a) * r];
    },
    { closedU: full }
  );
  {
    bark.computeVertexNormals();
    const n = bark.getAttribute("normal");
    const p = bark.getAttribute("position");
    const k = Math.floor(nu / 2);
    if (n.getX(k) * p.getX(k) + n.getZ(k) * p.getZ(k) < 0) {
      const idx = bark.index;
      for (let i = 0; i < idx.count; i += 3) {
        const t = idx.getX(i + 1);
        idx.setX(i + 1, idx.getX(i + 2));
        idx.setX(i + 2, t);
      }
      bark.computeVertexNormals();
    }
  }
  const bf = faceted(bark);
  tint(bf, (x, y, z) => {
    const a = Math.atan2(z, x);
    const f = furrow(o, a, y);
    const n = noise3(x * 30, y * 9, z * 30, o.seed) - 0.5;
    const n2 = noise3(x * 90, y * 25, z * 90, o.seed + 1) - 0.5;
    const base = o.baseAO ? 0.62 + 0.38 * sstep(0, o.len * 0.15, y) : 1;
    let k = (0.95 + 0.35 * n + 0.15 * n2) * (1 - 0.45 * f) * base;
    if (o.ash) {
      const an = noise3(x * 45, y * 14, z * 45, o.seed + 9);
      const up = clamp01(0.4 + 0.8 * y / o.len);
      if (an * (1 - 0.6 * f) > 0.6 - 0.32 * o.ash * up) return [2.9 * (0.9 + 0.2 * n), 2.85 * (0.9 + 0.2 * n), 2.8 * (0.9 + 0.2 * n)];
    }
    if (o.char) {
      const t = y / o.len + 0.12 * (noise3(x * 25, y * 6, z * 25, o.seed + 7) - 0.5);
      k *= 1 - 0.86 * sstep(o.char[0], o.char[1], t);
    }
    return [k * 1.02, k, k * (0.96 + 0.1 * f)];
  });
  b.add(bf, o.bark);
  const nr = 7;
  const nuC = Math.max(3, Math.round(nu / 2));
  for (const end of [0, 1]) {
    const y = end * o.len;
    const cap = surface(
      nuC,
      nr,
      (u, v) => {
        const a = a0 + u * arc;
        const r = rr(a, y) * v;
        return [Math.cos(a) * r, y, Math.sin(a) * r];
      },
      { closedU: full }
    );
    orient(cap, [0, end ? 1 : -1, 0]);
    const cf = faceted(cap);
    tint(cf, (x, _y, z) => {
      const a = Math.atan2(z, x);
      return grainShade(Math.hypot(x, z) / Math.max(1e-6, rr(a, y)), a, o.seed);
    });
    b.add(cf, o.wood);
  }
  if (!full) {
    for (const [a, sgn] of [
      [a0, -1],
      [a0 + arc, 1]
    ]) {
      const r0 = rr(a, 0);
      const r1 = rr(a, o.len);
      const out = [-Math.sin(a) * sgn, 0, Math.cos(a) * sgn];
      const f = faceted(panel([0, 0, 0], [Math.cos(a) * r0, 0, Math.sin(a) * r0], [0, o.len, 0], [Math.cos(a) * r1, o.len, Math.sin(a) * r1], 9, Math.max(3, nv), out));
      tint(f, (x, y, z) => {
        const t = Math.hypot(x, z) / Math.max(1e-6, o.r);
        const [r, g, bb] = grainShade(t, a, o.seed);
        const fib = 0.94 + 0.1 * noise3(t * 40, y * 3, 0, o.seed + 2);
        return [r * fib, g * fib, bb * fib];
      });
      b.add(f, o.wood);
    }
  }
}
function stuckAxe(b, handle, head, lift) {
  const f = b.at({ r: [Math.PI / 2 - lift, 0, 0] });
  f.add(ext(polyShape([[0, -0.075], [0.15, -0.032], [0.15, 0.032], [0, 0.07]]), 0.012, 5e-3, 1).rotateY(Math.PI / 2), head);
  f.add(box(0.021, 0.14, 0.014), M("metal.steel"), { p: [0, -2e-3, -0.01] });
  f.add(rbox(0.042, 0.07, 0.05, 8e-3), head, { p: [0, 0, -0.165] });
  f.add(rod([0, -0.08, -0.165], [0, 0.7, -0.168], 0.017, 0.015, 8), handle);
  f.add(sphere(0.02, 8, 6), handle, { p: [0, 0.7, -0.168], s: [1, 0.7, 1.2] });
}
function logX(b, o, p, spin = 0) {
  const f = b.at({ p, r: [spin, 0, 0] }).at({ r: [0, 0, -Math.PI / 2] }).at({ p: [0, -o.len / 2, 0] });
  logPiece(f, o);
  return f;
}
function fanShell(b, o) {
  const prof = (a) => 1 - (1 - o.round) * Math.pow(Math.abs(a) / o.th, 2) * 0.35;
  const rib = (a) => o.ribs ? 2 * Math.abs(Math.cos(a / o.th * o.ribs * Math.PI * 0.5)) - 1 : 0;
  const rim = (a, v) => o.R * v * prof(a) * (1 + o.ribAmp * 0.14 * (0.5 + 0.5 * rib(a)) * v);
  const nu = o.ribs ? o.ribs * 8 : 36;
  const top = surface(nu, 8, (u, v) => {
    const a = (u - 0.5) * 2 * o.th;
    const r = rim(a, v);
    const edge = Math.abs(u - 0.5) > 0.499 || v >= 1;
    const y = edge ? 5e-4 : o.H * Math.pow(4 * v * (1 - v) * 0.75 + 0.25 * (1 - v), 1) * Math.sqrt(Math.max(0, 1 - Math.pow(a / o.th, 2))) * (1 + o.ribAmp * rib(a) * v) + 15e-4;
    return [Math.sin(a) * r, Math.max(0, y), Math.cos(a) * r];
  });
  orient(top, [0, 1, 0]);
  tint(top, (x, _y, z) => {
    const a = Math.atan2(x, z);
    const v = Math.hypot(x, z) / o.R;
    const ribK = 0.86 + 0.14 * (0.5 + 0.5 * rib(a));
    if (o.rings) {
      const t = o.ringTone ?? [0.72, 0.6, 0.5];
      return Math.floor(v * o.rings + 0.15 * Math.sin(a * 3)) % 2 ? t : [1, 1, 1];
    }
    return ribK * (1 - o.bands * (0.5 + 0.5 * Math.sin(v * 34 + o.seed)));
  });
  const under = surface(nu, 2, (u, v) => {
    const a = (u - 0.5) * 2 * o.th;
    const r = rim(a, v);
    return [Math.sin(a) * r, 5e-4, Math.cos(a) * r];
  });
  orient(under, [0, -1, 0]);
  const sh = b.at({ p: [0, 0, -o.R * 0.5] });
  sh.add(faceted(top), o.look);
  sh.add(faceted(under), o.look);
  if (o.ears) {
    const yA = o.H * 0.25 + 15e-4;
    const rim2 = 16e-4;
    for (const s of [-1, 1]) {
      const w = o.R * (s > 0 ? 0.28 : 0.23);
      const fl = (d) => [s * Math.sin(o.th) * d, Math.cos(o.th) * d];
      const C = fl(w * 0.95);
      const pts = [
        [0, -o.R * 0.02],
        [s * w * 0.5, -o.R * 0.03],
        [s * w, -o.R * 0.02],
        [s * w * 1.02, o.R * 0.05],
        [(s * w + C[0]) / 2 + s * o.R * 0.02, (C[1] + o.R * 0.05) / 2],
        C,
        fl(w * 0.3)
      ];
      const yTop = (x, z) => {
        const k = clamp01(Math.hypot(x, z) / (w * 1.05));
        return yA + (rim2 - yA) * Math.pow(k, 0.8);
      };
      const n = pts.length;
      const tri = [];
      const pos = [];
      const cx = pts.reduce((acc, p) => acc + p[0], 0) / n;
      const cz = pts.reduce((acc, p) => acc + p[1], 0) / n;
      pos.push(cx, yTop(cx, cz), cz, cx, 5e-4, cz);
      for (const [x, z] of pts) pos.push(x, yTop(x, z), z, x, 5e-4, z);
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const ti = 2 + i * 2;
        const tj = 2 + j * 2;
        tri.push(0, ti, tj, 1, tj + 1, ti + 1, ti, ti + 1, tj + 1, ti, tj + 1, tj);
      }
      const g = solidFromTris(pos, tri, [cx, 1e-3, cz]);
      const eg = faceted(g);
      tint(eg, (_x, _y, z) => 0.9 + 0.1 * Math.sin(z * 900));
      sh.add(eg, o.look);
    }
  }
}
function shroom(b, o) {
  const { stemR: sr, stemH: sh, capR: cr, capH: ch } = o;
  const bulb = o.bulb ?? 1.2;
  const k = o.seg ?? 1;
  const n = (x) => Math.max(8, Math.round(x * k));
  b.add(
    lathe(
      [
        [0, 0],
        [sr * bulb, 0],
        [sr * bulb * 1.12, sh * 0.12],
        [sr * 1.02, sh * 0.32],
        [sr * 0.9, sh * 0.7],
        [sr * 0.8, sh],
        [0, sh]
      ],
      n(18),
      60
    ),
    o.stem
  );
  if (o.ring) {
    b.add(
      lathe(
        [
          [sr * 0.86, sh * 0.86],
          [sr * 1.18, sh * 0.83],
          [sr * 1.6, sh * 0.74],
          [sr * 1.95, sh * 0.63],
          [sr * 1.85, sh * 0.61],
          [sr * 1.45, sh * 0.69],
          [sr * 1.05, sh * 0.77],
          [sr * 0.86, sh * 0.79]
        ].reverse(),
        n(24),
        60
      ),
      o.stem
    );
  }
  const y0 = sh - ch * 0.12;
  const flat = o.flat ?? 0.15;
  const capAt = (ph) => [cr * Math.cos(ph) * (1 - flat * Math.sin(ph) * 0.2), y0 + ch * Math.pow(Math.sin(ph), 1 - flat)];
  const capPts = [[cr * 0.96, y0 - ch * 0.04]];
  for (let i = 0; i <= 10; i++) capPts.push(capAt(i / 10 * Math.PI * 0.5));
  b.add(lathe(capPts, n(28), 70), o.cap);
  if (o.pores) {
    const pl = lathe([[cr * 0.97, y0 - ch * 0.03], [cr * 0.9, y0 - ch * 0.16], [cr * 0.55, y0 - ch * 0.2], [sr * 0.95, y0 - ch * 0.08], [sr * 0.85, y0 + ch * 0.05]], n(28), 0);
    orient(pl, [0, -1, 0]);
    tint(pl, (x, y, z) => 0.9 + 0.1 * noise3(x * 300, y * 300, z * 300, o.seed));
    b.add(faceted(pl), o.gill);
  } else {
    const gills = lathe([[sr * 0.8, y0 + ch * 0.05], [cr * 0.96, y0 - ch * 0.04]], n(28), 0);
    orient(gills, [0, -1, 0]);
    tint(gills, (x, _y, z) => 0.8 + 0.2 * Math.abs(Math.sin(Math.atan2(z, x) * 24)));
    b.add(faceted(gills), o.gill);
  }
  if (o.spots) {
    const rnd = rng(o.seed);
    for (let i = 0; i < 14; i++) {
      const ph = 0.2 + rnd() * 1.1;
      const a = rnd() * TAU;
      const [rx, y] = capAt(ph);
      const nrm = [Math.cos(a) * Math.cos(ph) * ch, Math.sin(ph) * cr, Math.sin(a) * Math.cos(ph) * ch];
      const s = cr * (0.07 + rnd() * 0.06);
      const nl = Math.hypot(...nrm);
      const off = -s * 0.15;
      b.add(blob([s, s * 0.9, s], { seed: o.seed + i, amp: 0.25, detail: 1 }), o.spots, { p: [Math.cos(a) * rx + nrm[0] / nl * off, y + nrm[1] / nl * off, Math.sin(a) * rx + nrm[2] / nl * off], r: aim(nrm), s: [1, 1, 0.4] });
    }
  }
}
const lib310b = {
  // ================================================================ P0
  woodLog: {
    desc: "Logs and stumps: chopping-block stump with a firewood round and an axe stuck in it (split state: round split in two, axe in the block), single log, stacked firewood pile between bark stakes, trunk on braced sawbucks, heap of split quarters. Anchors top (place point) and chop (invisible cut line: on the log/round top, local X along the line)",
    category: "nature",
    tags: ["log", "stump", "firewood", "chopping block", "lumberjack", "wood", "timber", "sawhorse", "sawbuck", "campfire"],
    variants: ["stump", "log", "pile", "sawbuck", "split"],
    slots: { bark: "bark", wood: "wood.raw", frame: "wood.mid", handle: "wood.light", head: "metal.dark" },
    anchors: ["top", "chop"],
    budget: "medium",
    heroScale: 1,
    states: {
      split: {
        desc: "stump: the firewood round on top is split into two halves (true) or whole (false)",
        default: false,
        apply: (obj, v) => {
          const w = obj.getObjectByName("round");
          if (w) w.visible = !v;
          for (const n of ["halves", "halves2"]) {
            const h = obj.getObjectByName(n);
            if (h) h.visible = !!v;
          }
        }
      }
    },
    gallery: {
      split: { state: { split: true } },
      log: { variant: "log" },
      pile: { variant: "pile" },
      sawbuck: { variant: "sawbuck" },
      firewood: { variant: "split" }
    },
    build(c) {
      const b = c.b;
      const bark = c.m("bark");
      const wood = c.m("wood");
      const rnd = c.rnd;
      const L = (r, len, seed, extra = {}) => ({ r, len, seed, bark, wood, ...extra });
      if (c.variant === "stump") {
        const H = 0.42;
        const so = L(0.24, H, c.seed, { seg: 16, baseAO: true });
        logPiece(b, so);
        const flare = lathe(
          [
            [0, -0.02],
            [0.37, -0.02],
            [0.36, 0],
            [0.31, 0.018],
            [0.27, 0.038],
            [0.248, 0.056],
            [0.236, 0.075]
          ],
          40,
          0
        );
        tint(flare, (x, y, z) => {
          const a = Math.atan2(z, x);
          return (0.6 + 0.25 * sstep(-0.02, 0.07, y)) * (0.9 + 0.2 * noise3(x * 30, y * 10, z * 30, c.seed)) * (1 - 0.35 * furrow(so, a, 0.03));
        });
        b.add(faceted(flare), bark);
        for (let i = 0; i < 5; i++) {
          const a = i / 5 * TAU + rnd() * 0.5;
          const ca = Math.cos(a);
          const sa = Math.sin(a);
          const reach = 0.36 + rnd() * 0.06;
          const P = (r, y) => [ca * r, y, sa * r];
          const g = sweep(
            [P(0.13, 0.17), P(0.24, 0.085), P(0.31, 0.03), P(reach, -0.012), P(reach + 0.04, -0.03)],
            (t) => [0.135 * (1 - 0.6 * Math.min(1, t / 0.6)) + 8e-3, 0.1 * (1 - 0.6 * Math.min(1, t / 0.6)) + 8e-3],
            { seg: 8, radial: 8, caps: [false, "round"], up: [0, 1, 0] }
          );
          tint(g, (x, y, z) => (0.62 + 0.3 * sstep(-0.02, 0.15, y)) * (0.9 + 0.2 * noise3(x * 30, y * 30, z * 30, c.seed + i)));
          b.add(faceted(g), bark);
        }
        for (let i = 0; i < 3; i++) b.add(rbox(0.1, 4e-3, 6e-3, 2e-3), M(9070660, "flat"), { p: [(rnd() - 0.5) * 0.16, H + 1e-3, (rnd() - 0.5) * 0.2], r: [0, rnd() * 3, 0] });
        b.mark("top", [0, H, 0]);
        const ro = L(0.13, 0.26, c.seed + 7, { seg: 14 });
        const whole = b.part("round", { p: [0, H, 0] });
        logPiece(whole, ro);
        whole.mark("chop", [0, 0.26, 0]);
        stuckAxe(whole.at({ p: [0.02, 0.26 - 0.035, 0] }), c.m("handle"), c.m("head"), 0.6);
        const halves = b.part("halves", { p: [0, H, 0] });
        stuckAxe(halves.at({ p: [0.02, -0.035, -0.02], r: [0, 0.4, 0] }), c.m("handle"), c.m("head"), 0.7);
        const h2 = b.part("halves2");
        logX(h2.at({ p: [0.66, 0, 0.12], r: [0, 0.35, 0] }), { ...ro, a0: Math.PI / 2, arc: Math.PI }, [0, 0, 0]);
        logX(h2.at({ p: [0.12, 0, 0.66], r: [0, 1.35, 0] }), { ...ro, a0: -Math.PI / 2, arc: Math.PI }, [0, ro.r * 0.96, 0], 0.45);
      } else if (c.variant === "log") {
        const lo = L(0.16, 1.3, c.seed, { seg: 15 });
        logX(b, lo, [0, 0.155, 0], 0.4);
        for (const [t, a] of [
          [0.3, 1.1],
          [0.75, -0.6]
        ]) {
          const x = -0.65 + 1.3 * t;
          const s = Math.sin(a);
          b.add(
            faceted(sweep([[x, 0.2, s * 0.06], [x + 0.05, 0.26, s * 0.16], [x + 0.09, 0.3, s * 0.2]], (u) => 0.035 * (1 - u * 0.5), { seg: 4, radial: 6, caps: [false, true] })),
            bark
          );
        }
        b.mark("top", [0, 0.31, 0]);
        b.mark("chop", [0.02, 0.31, 0]);
      } else if (c.variant === "pile") {
        const r = 0.085;
        let k = 0;
        for (let row = 0; row < 4; row++) {
          const n = 4 - row;
          for (let i = 0; i < n; i++) {
            const z = (i - (n - 1) / 2) * 2 * r;
            const y = r + row * r * Math.sqrt(3);
            const len = 0.86 + rnd() * 0.12;
            logX(b, L(r * 0.985, len, c.seed + k * 13, { seg: 11 }), [(rnd() - 0.5) * 0.08, y, z], rnd() * TAU);
            k++;
          }
        }
        for (const x of [-0.3, 0.3])
          for (const s of [-1, 1]) {
            b.add(faceted(cyl(0.026, 0.62, 8, 0.024)), bark, { p: [x, 0, s * (4 * r + 0.028)] });
            b.add(cyl(0.0225, 6e-3, 8), wood, { p: [x, 0.618, s * (4 * r + 0.028)] });
          }
        const top = r * 2 + 3 * r * Math.sqrt(3);
        b.mark("top", [0, top, 0]);
        b.mark("chop", [0, top, 0]);
      } else if (c.variant === "sawbuck") {
        const R = 0.17;
        const th = 0.55;
        const yc = 0.55;
        const legT = 0.035;
        const legW = 0.07;
        const Yc = yc + (R + legT) / Math.sin(th);
        const lower = yc / Math.cos(th) + 0.01;
        const upper = 0.42;
        const frame = c.m("frame");
        for (const sx of [-0.68, 0.68]) {
          for (const dx of [-0.13, 0.13]) {
            for (const s of [-1, 1]) {
              const sc = (-lower + upper) / 2;
              b.add(rbox(legW, lower + upper, legT * 2, 0.01), frame, { p: [sx + dx, yc + Math.cos(th) * sc, s * Math.sin(th) * sc], r: [s * th, 0, 0] });
            }
            b.add(cyl(0.014, 0.012, 8).rotateZ(-Math.sign(dx) * Math.PI / 2), M("metal.dark"), { p: [sx + dx + Math.sign(dx) * legW * 0.5, yc, 0] });
          }
          b.add(rbox(0.34, 0.06, 0.06, 0.01), frame, { p: [sx, yc, 0] });
        }
        const yb = 0.22;
        const zb = (yc - yb) * Math.tan(th);
        for (const s of [-1, 1]) b.add(rbox(1.66, 0.06, 0.04, 0.01), frame, { p: [0, yb, s * (zb + 0.055)] });
        const lo = L(R, 2.2, c.seed, { seg: 16 });
        logX(b, lo, [0, Yc, 0], 0.3);
        b.mark("top", [-0.35, Yc + R, 0]);
        b.mark("chop", [0, Yc + R, 0]);
      } else {
        const r = 0.085;
        const q = (p, yaw, seed) => {
          const f = b.at({ p, r: [0, yaw, 0] });
          logX(f, L(r, 0.38 + seed % 3 * 0.02, seed, { a0: Math.PI / 2, arc: Math.PI / 2, seg: 24 }), [0, 0, 0]);
        };
        for (let i = 0; i < 5; i++) q([(rnd() - 0.5) * 0.04, 0, (i - 2) * 0.095 - 0.04], (rnd() - 0.5) * 0.1, c.seed + i * 5);
        q([0.05, 0.07, -0.08], 0.9, c.seed + 41);
        q([-0.06, 0.07, 0.04], -0.7, c.seed + 43);
        b.mark("top", [0, 0.16, 0]);
        b.mark("chop", [0, 0.16, 0]);
      }
    }
  },
  beehive: {
    desc: "Beehive: Langstroth (stand, brood box, honey super with 9 pull-up frames frame0..8, metal-topped lid that comes off) or straw skep on a bench. Anchors entrance (+Z out), frameN (pull frame N up along +Y), top; states honey 0..1 and open",
    category: "nature",
    tags: ["beehive", "hive", "bees", "honey", "apiary", "beekeeping", "langstroth", "skep", "frame", "farm"],
    variants: ["langstroth", "skep"],
    slots: { body: "paint.white", super: "paint.accent", lid: "metal.brushed", stand: "wood.mid", trim: "wood.light", straw: "straw" },
    anchors: ["entrance", "top", "frame0", "frame1", "frame2"],
    heroScale: 1,
    states: {
      honey: {
        desc: "how far the comb frames are capped with honey 0..1",
        default: 0.6,
        range: [0, 1],
        apply: (obj, v) => {
          const k = clamp01(Number(v));
          obj.traverse((o) => {
            if (!o.name.startsWith("honey")) return;
            o.scale.y = Math.max(1e-3, k);
            o.visible = k > 0.01;
          });
        }
      },
      open: {
        desc: "Langstroth: lid taken off and leaned against the side of the hive (frames exposed)",
        default: false,
        apply: (obj, v) => {
          const lid = obj.getObjectByName("lid");
          if (!lid) return;
          if (v) {
            lid.position.set(0.31, 0.226, 0.03);
            lid.rotation.set(0, 0, -1.25);
          } else {
            lid.position.set(0, 0.755, 0);
            lid.rotation.set(0, 0, 0);
          }
        }
      }
    },
    gallery: { open: { state: { open: true, honey: 1 } }, skep: { variant: "skep" } },
    build(c) {
      const b = c.b;
      if (c.variant === "skep") {
        const stand2 = c.m("stand");
        const y0 = 0.44;
        b.add(rbox(0.56, 0.04, 0.46, 0.01), stand2, { p: [0, y0 - 0.02, 0] });
        for (const sx of [-1, 1])
          for (const sz of [-1, 1]) b.add(rod([sx * 0.2, y0 - 0.03, sz * 0.15], [sx * 0.24, 0, sz * 0.18], 0.022, 0.02, 8), stand2);
        for (const sx of [-1, 1]) b.add(rod([sx * 0.225, 0.14, -0.168], [sx * 0.225, 0.14, 0.168], 0.013, 0.013, 6), stand2);
        b.add(rod([-0.225, 0.14, 0], [0.225, 0.14, 0], 0.013, 0.013, 6), stand2);
        const pts = [[0, 0]];
        const n = 44;
        for (let i = 0; i <= n; i++) {
          const t = i / n;
          const coil = 9e-3 * Math.pow(Math.abs(Math.sin(Math.PI * t * 10)), 0.6);
          const r = 0.21 * Math.pow(Math.max(0, 1 - Math.pow(t, 2.2)), 0.5) + (t < 1 ? coil : 0);
          pts.push([r, 0.42 * t]);
        }
        const dome = lathe(pts, 22, 0);
        tint(dome, (x, y, z) => (0.86 + 0.14 * Math.abs(Math.sin(y * Math.PI * 10 / 0.42))) * (Math.abs(Math.sin(Math.atan2(z, x) * 5)) < 0.12 ? 0.75 : 1));
        b.add(faceted(dome), c.m("straw"), { p: [0, y0 - 6e-3, 0] });
        b.add(faceted(lathe([[0.135, 0.3], [0.09, 0.39], [0.04, 0.445], [0, 0.46]], 14, 0)), "foliage.dry", { p: [0, y0, 0] });
        const fr = doubleSided("foliage.dry");
        for (let i = 0; i < 16; i++) {
          const a = i / 16 * TAU;
          const g = petal(0.06, 0.035, { cup: 0.3, curl: 0.3, segU: 3, segV: 1 });
          g.deleteAttribute("color");
          g.rotateX(Math.PI - 0.55);
          g.rotateY(Math.PI / 2 - a);
          b.add(faceted(g), fr, { p: [Math.cos(a) * 0.13, y0 + 0.305, Math.sin(a) * 0.13] });
        }
        const s = polyShape([
          [-0.04, 0],
          [0.04, 0],
          [0.04, 0.02],
          [0.028, 0.034],
          [0, 0.04],
          [-0.028, 0.034],
          [-0.04, 0.02]
        ]);
        b.add(ext(s, 0.05, 2e-3, 1), "paint.dark", { p: [0, y0 + 2e-3, 0.2] });
        b.add(rbox(0.12, 0.012, 0.05, 4e-3), c.m("trim"), { p: [0, y0 + 6e-3, 0.235] });
        b.mark("entrance", [0, y0 + 0.012, 0.235]);
        for (let i = 0; i < 3; i++) b.mark(`frame${i}`, [(i - 1) * 0.06, y0 + 0.3, 0]);
        b.mark("top", [0, y0 + 0.46, 0]);
        insectBody(b.at({ p: [0.03, y0 + 0.014, 0.25], r: [0, 0.6, 0] }), { type: "bee", size: 0.024 });
        return;
      }
      const stand = c.m("stand");
      const body = c.m("body");
      const sup = c.m("super");
      const trim = c.m("trim");
      const W = 0.41;
      const D = 0.51;
      for (const sx of [-1, 1])
        for (const sz of [-1, 1]) b.add(rbox(0.05, 0.27, 0.05, 8e-3), stand, { p: [sx * 0.2, 0.135, sz * 0.25] });
      for (const sz of [-1, 1]) b.add(rbox(0.46, 0.05, 0.05, 8e-3), stand, { p: [0, 0.275, sz * 0.25] });
      for (const sx of [-1, 1]) b.add(rbox(0.05, 0.05, 0.56, 8e-3), stand, { p: [sx * 0.2, 0.275, 0] });
      b.add(rbox(W, 0.025, 0.6, 6e-3), stand, { p: [0, 0.3125, 0.045] });
      for (const sx of [-1, 1]) b.add(rbox(0.02, 0.02, D, 4e-3), body, { p: [sx * (W / 2 - 0.01), 0.335, 0] });
      b.add(rbox(W - 0.04, 0.02, 0.02, 4e-3), body, { p: [0, 0.335, -D / 2 + 0.01] });
      b.add(rbox(W - 0.04, 0.02, 0.06, 3e-3), "paint.dark", { p: [0, 0.335, D / 2 - 0.05] });
      b.mark("entrance", [0, 0.335, D / 2]);
      b.add(rbox(W, 0.24, D, 6e-3), body, { p: [0, 0.345 + 0.12, 0] });
      const cleats = (y) => {
        for (const sx of [-1, 1]) b.add(rbox(0.024, 0.026, 0.15, 6e-3), trim, { p: [sx * (W / 2 + 0.011), y, 0] });
        for (const sz of [-1, 1]) {
          b.add(box(0.12, 0.02, 4e-3), "paint.dark", { p: [0, y - 4e-3, sz * (D / 2 + 5e-4)] });
          b.add(box(0.13, 6e-3, 8e-3), trim, { p: [0, y + 9e-3, sz * (D / 2 + 3e-3)] });
        }
      };
      cleats(0.5);
      const y1 = 0.585;
      const hS = 0.17;
      for (const sz of [-1, 1]) b.add(rbox(W, hS, 0.02, 5e-3), sup, { p: [0, y1 + hS / 2, sz * (D / 2 - 0.01)] });
      for (const sx of [-1, 1]) b.add(rbox(0.02, hS, D - 0.04, 5e-3), sup, { p: [sx * (W / 2 - 0.01), y1 + hS / 2, 0] });
      cleats(y1 + 0.1);
      b.add(box(W - 0.04, 4e-3, D - 0.04), M(2760726, "matte"), { p: [0, y1 + 4e-3, 0] });
      for (let i = 0; i < 9; i++) {
        const x = (i - 4) * 0.039;
        const f = b.part(`frame${i}`, { p: [x, y1 + hS - 2e-3, 0] });
        f.add(rbox(0.025, 0.018, 0.462, 4e-3), trim, { p: [0, -9e-3, 0] });
        for (const sz of [-1, 1]) f.add(box(0.022, 0.13, 0.01), trim, { p: [0, -0.083, sz * 0.212] });
        f.add(box(0.012, 0.01, 0.43), trim, { p: [0, -0.153, 0] });
        f.add(box(0.018, 0.13, 0.414), WAX(), { p: [0, -0.083, 0] });
        const h = f.part(`honey${i}`, { p: [0, -0.019, 0] });
        h.add(box(0.023, 0.128, 0.405), HONEY(), { p: [0, -0.064, 0] });
      }
      const lid = b.part("lid", { p: [0, y1 + hS, 0] });
      const lw = W + 0.04;
      const ld = D + 0.04;
      for (const sz of [-1, 1]) lid.add(rbox(lw, 0.07, 0.015, 4e-3), body, { p: [0, 0.01, sz * (ld / 2 - 75e-4)] });
      for (const sx of [-1, 1]) lid.add(rbox(0.015, 0.07, ld - 0.03, 4e-3), body, { p: [sx * (lw / 2 - 75e-4), 0.01, 0] });
      lid.add(rbox(lw + 0.05, 0.012, ld + 0.05, 4e-3), c.m("lid"), { p: [0, 0.055, 0] });
      for (const sz of [-1, 1]) lid.add(box(lw + 0.054, 0.03, 4e-3), c.m("lid"), { p: [0, 0.046, sz * (ld / 2 + 0.025)] });
      for (const sx of [-1, 1]) lid.add(box(4e-3, 0.03, ld + 0.054), c.m("lid"), { p: [sx * (lw / 2 + 0.025), 0.046, 0] });
      lid.add(rbox(lw - 0.03, 0.01, ld - 0.03, 3e-3), body, { p: [0, 0.04, 0] });
      b.mark("top", [0, y1 + hS + 0.061, 0]);
      insectBody(b.at({ p: [0.06, 0.325, D / 2 + 0.03], r: [0, 0.5, 0] }), { type: "bee", size: 0.018 });
      insectBody(b.at({ p: [-0.08, 0.325, D / 2 + 0.05], r: [0, -2.4, 0] }), { type: "bee", size: 0.018 });
    }
  },
  // ================================================================ P1
  hayBale: {
    desc: "Hay bale: small square bale (0.9 m, two twine bands, straw tufts) or a 1.2 m round bale lying on its side with net bands. Anchor top",
    category: "nature",
    tags: ["hay", "bale", "straw", "farm", "archery", "barn", "seat"],
    variants: ["square", "round"],
    slots: { straw: "straw", twine: "fabric.primary" },
    anchors: ["top"],
    heroScale: 1,
    gallery: { round: { variant: "round" } },
    build(c) {
      const b = c.b;
      const seed = c.seed;
      const straw = c.m("straw");
      const twine = c.m("twine");
      const rnd0 = c.rnd;
      const streak = (x, y, z) => 0.7 + 0.36 * noise3(x * 3, y * 90, z * 90, seed) + 0.1 * (noise3(x * 30, y * 30, z * 30, seed + 1) - 0.5);
      if (c.variant === "round") {
        const R = 0.6;
        const W2 = 1.15;
        const cy = R * 0.97;
        const rr = (a, x) => R * (1 + 0.025 * (noise3(Math.cos(a) * 2, x * 3, Math.sin(a) * 2, seed) - 0.5) + 0.045 * (1 - Math.pow(2 * x / W2, 2)));
        const side = surface(
          28,
          6,
          (u, v) => {
            const a = u * TAU;
            const x = (v - 0.5) * W2;
            const r = rr(a, x);
            return [x, Math.max(0, cy + Math.sin(a) * r), Math.cos(a) * r];
          },
          { closedU: true }
        );
        orient(side, [0, 0, 1]);
        {
          const n = side.getAttribute("normal");
          const p2 = side.getAttribute("position");
          if (n.getZ(0) * p2.getZ(0) + n.getY(0) * (p2.getY(0) - cy) < 0) {
            const idx = side.index;
            for (let i = 0; i < idx.count; i += 3) {
              const t = idx.getX(i + 1);
              idx.setX(i + 1, idx.getX(i + 2));
              idx.setX(i + 2, t);
            }
          }
        }
        tint(side, (x, y, z) => 0.82 + 0.18 * noise3(Math.atan2(y - cy, z) * 9, x * 2, 0, seed));
        b.add(faceted(side), straw);
        for (const s of [-1, 1]) {
          const x = s * W2 / 2;
          const cap = surface(
            40,
            16,
            (u, v) => {
              const a = u * TAU;
              const r = rr(a, x) * v;
              return [x + s * 0.02 * (1 - v * v), Math.max(0, cy + Math.sin(a) * r), Math.cos(a) * r];
            },
            { closedU: true }
          );
          orient(cap, [s, 0, 0]);
          tint(cap, (_x, y, z) => {
            const a = Math.atan2(y - cy, z);
            const r = Math.hypot(y - cy, z);
            const sp = 0.5 + 0.5 * Math.sin(r / R * 9 * TAU - a);
            const n = noise3(y * 30, z * 30, s, seed + 4);
            return (0.62 + 0.4 * Math.pow(sp, 0.7)) * (0.92 + 0.12 * n) * (r > R * 0.9 ? 1.08 : 1);
          });
          b.add(faceted(cap), straw);
          const rfr = doubleSided("foliage.dry");
          for (let i = 0; i < 26; i++) {
            const a = i / 26 * TAU + rnd0() * 0.2;
            const r = rr(a, x);
            const pt = petal(0.05 + rnd0() * 0.05, 0.014, { cup: 0.2, curl: 0.4, segU: 2, segV: 1 });
            pt.deleteAttribute("color");
            pt.rotateX(Math.PI / 2 - 0.3 - rnd0() * 0.6);
            pt.rotateY(s > 0 ? Math.PI / 2 : -Math.PI / 2);
            const yy = cy + Math.sin(a) * r;
            if (yy < 0.05) continue;
            b.add(faceted(pt), rfr, { p: [x - s * 0.01, yy, Math.cos(a) * r], r: [-(a - Math.PI / 2) * s * 0 + a * -1 + Math.PI / 2, 0, 0] });
          }
        }
        for (const x of [-0.38, -0.13, 0.13, 0.38]) {
          const pts = [];
          for (let i = 0; i < 28; i++) {
            const a = i / 28 * TAU;
            const r = rr(a, x) + 6e-3;
            pts.push([x, Math.max(4e-3, cy + Math.sin(a) * r), Math.cos(a) * r]);
          }
          b.add(sweep(pts, 6e-3, { closed: true, curve: "linear", seg: 56, radial: 5 }), twine);
        }
        b.mark("top", [0, cy + R, 0]);
        return;
      }
      const W = 0.9;
      const H = 0.36;
      const D = 0.46;
      const g = rboxN(W, H, D, 0.05, 8, 4, 5);
      const p = g.getAttribute("position");
      const bulge = (x, y, z) => 1 + 0.03 * (noise3(x * 8, y * 8, z * 8, seed) - 0.5);
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const y = p.getY(i);
        const z = p.getZ(i);
        const k = bulge(x, y, z);
        p.setXYZ(i, x * k, y * k, z * k);
      }
      const gg = faceted(g);
      tint(gg, streak);
      tint(gg, (x, y, z) => {
        const yy = y + H / 2;
        const ao = 0.68 + 0.32 * sstep(0, H * 0.15, yy);
        const st = noise3(x * 1.5, y * 45, z * 45, seed + 7) > 0.66 ? 1.16 : 1;
        return ao * st;
      });
      b.add(gg, straw, { p: [0, H / 2, 0] });
      for (let i = 0; i < 6; i++) {
        const x = -W / 2 + 0.075 + i * 0.15;
        b.add(rbox(6e-3, H * 0.96, D * 1.006, 3e-3), M("foliage.dry"), { p: [x, H / 2, 0] });
      }
      for (const x of [-0.24, 0.24]) {
        const rc = 0.05;
        const pts = [];
        const cs = [
          [H / 2 - rc, D / 2 - rc, 0],
          [-(H / 2 - rc), D / 2 - rc, Math.PI / 2],
          [-(H / 2 - rc), -(D / 2 - rc), Math.PI],
          [H / 2 - rc, -(D / 2 - rc), Math.PI * 1.5]
        ];
        for (const [cy0, cz0, a0] of cs) {
          for (let i = 0; i <= 5; i++) {
            const a = a0 + i / 5 * (Math.PI / 2);
            const ny = Math.cos(a);
            const nz = Math.sin(a);
            const y = cy0 + ny * rc;
            const z = cz0 + nz * rc;
            const k = bulge(x, y, z);
            pts.push([x, H / 2 + y * k + ny * 15e-4, z * k + nz * 15e-4]);
          }
        }
        b.add(sweep(pts.map((q) => [q[0], Math.max(4e-3, q[1]), q[2]]), 45e-4, { closed: true, curve: "linear", seg: 48, radial: 5 }), twine);
      }
      const rnd = c.rnd;
      const fr = doubleSided("foliage.dry");
      for (let i = 0; i < 14; i++) {
        const s = i % 2 ? 1 : -1;
        const pt = petal(0.05 + rnd() * 0.04, 0.012, { cup: 0.2, curl: 0.3, segU: 2, segV: 1 });
        pt.deleteAttribute("color");
        pt.rotateZ(-s * (1.2 + rnd() * 0.6));
        pt.rotateX((rnd() - 0.5) * 1.2);
        b.add(faceted(pt), fr, { p: [s * (W / 2 - 0.01), 0.05 + rnd() * (H - 0.1), (rnd() - 0.5) * (D - 0.1)] });
      }
      for (let i = 0; i < 26; i++) {
        const face = i % 3;
        const len = 0.06 + rnd() * 0.08;
        const x = (rnd() - 0.5) * (W - 0.16);
        const a = (rnd() - 0.5) * 0.5;
        if (face === 2) {
          b.add(rod([x - Math.cos(a) * len * 0.5, H + 2e-3, (rnd() - 0.5) * (D - 0.12)], [x + Math.cos(a) * len * 0.5, H + 4e-3, (rnd() - 0.5) * (D - 0.12)], 18e-4, 14e-4, 3), M("foliage.dry"));
        } else {
          const z = (face ? 1 : -1) * (D / 2 + 3e-3);
          const y = 0.05 + rnd() * (H - 0.1);
          b.add(rod([x - Math.cos(a) * len * 0.5, y - Math.sin(a) * len * 0.5, z], [x + Math.cos(a) * len * 0.5, y + Math.sin(a) * len * 0.5, z], 18e-4, 14e-4, 3), M("foliage.dry"));
        }
      }
      b.mark("top", [0, H, 0]);
    }
  },
  sandFeature: {
    desc: "Sand dressing: crescent dune (4 m) with dry grass, sand pile with bucket and spade, or a timber-framed archaeology dig box (1.6 m) with a 3x3 string grid, dug cells and a pottery shard. Dig box anchors site0..8 (cell centres on the sand)",
    category: "nature",
    tags: ["sand", "dune", "beach", "sandcastle", "pile", "archaeology", "dig", "excavation", "grid", "desert"],
    variants: ["dune", "pile", "pit"],
    slots: { sand: "sand", toy: "plastic.primary", toy2: "plastic.accent", frame: "wood.mid", string: "paint.accent" },
    heroScale: 1,
    gallery: { pile: { variant: "pile" }, pit: { variant: "pit" } },
    build(c) {
      const b = c.b;
      const seed = c.seed;
      const sand = c.m("sand");
      const rnd = c.rnd;
      if (c.variant === "dune") {
        const W = 5.2;
        const Hd = 1.5;
        const Lw = 3.3;
        const slip = 1 / Math.tan(33 * Math.PI / 180);
        const env = (x) => Math.pow(Math.max(0, 1 - Math.pow(x / (W / 2), 2)), 0.75);
        const zc = (x) => 0.55 + 0.28 * x * x;
        const Hc = (x) => Hd * env(x) * (1 + 0.04 * Math.sin(x * 2.3 + seed));
        const Ls = (x) => Math.max(0.04, Hc(x) * slip);
        const ripple = (x, z) => Math.sin((z + 0.08 * Math.sin(x * 1.7)) * 21 + noise3(x * 0.8, 0, z * 0.8, seed) * 3);
        const nvW = 36;
        const nvS = 10;
        const nv = nvW + nvS + 2;
        const g2 = surface(64, nv, (u, v) => {
          const x = (u - 0.5) * W;
          const j = Math.round(v * nv);
          const H = Hc(x);
          const z0 = zc(x);
          if (j <= nvW) {
            const s = 1 - j / nvW;
            const z2 = z0 - s * Lw * (0.35 + 0.65 * env(x));
            const prof = Math.pow(1 - s, 1.25) * (1 + 0.25 * s * (1 - s));
            const rip = 0.015 * ripple(x, z2) * sstep(0.95, 0.6, s) * sstep(0.02, 0.15, s) * env(x);
            return [x, H * prof + rip, z2];
          }
          const t = (j - nvW) / (nvS + 2);
          const z = z0 + t * (Ls(x) + 0.35 * env(x));
          const d = z - z0;
          const y = d < Ls(x) * 0.85 ? H - d / slip : H * 0.15 * Math.pow(Math.max(0, 1 - (d - Ls(x) * 0.85) / (0.35 * env(x) + Ls(x) * 0.15 + 1e-4)), 2);
          return [x, Math.max(0, y), z];
        });
        orient(g2, [0, 1, 0]);
        const dg = sink(faceted(g2), 0.012);
        tint(dg, (x, y, z) => {
          const H = Math.max(0.05, Hc(x));
          const lee = z > zc(x) ? 0.9 : 1;
          const rip = z < zc(x) ? 0.07 * ripple(x, z) * sstep(0.05, 0.3, y / H) : 0;
          return (0.84 + 0.18 * clamp01(y / H) + rip + 0.04 * (noise3(x * 2, 0, z * 2, seed) - 0.5)) * lee;
        });
        b.add(dg, sand);
        const hAt = (x, z) => {
          const s = (zc(x) - z) / (Lw * (0.35 + 0.65 * env(x)));
          return s < 0 || s > 1 ? 0 : Hc(x) * Math.pow(1 - s, 1.25) * (1 + 0.25 * s * (1 - s));
        };
        for (const [x, z] of [
          [-1.6, -0.9],
          [-0.9, -1.8],
          [0.8, -1.5],
          [1.7, -0.6],
          [0.15, -2.3],
          [-2, 0.2],
          [2.1, 0.5],
          [-0.3, -1.1]
        ]) {
          blades(b.at({ p: [x, hAt(x, z) - 0.025, z] }), { n: 20, h: 0.5, r: 0.09, w: 0.032, look: "foliage.dry", seed: seed + x * 10, curl: 0.8, spread: 0.5 });
        }
        b.add(faceted(sweep([[-0.5, 0.028, 3.02], [-0.15, 0.033, 3.1], [0.25, 0.028, 3.06]], (t) => 0.03 * (1 - t * 0.5), { seg: 6, radial: 6 })), DRIFT());
        b.mark("top", [0, Hd, zc(0)]);
        return;
      }
      if (c.variant === "pile") {
        const R = 0.5;
        const H = 0.36;
        const h = (x, z, v) => H * Math.pow(1 - v, 1.25) * (1 + 0.12 * (noise3(x * 5, 0, z * 5, seed) - 0.5)) + 0.01 * (1 - v);
        const g2 = mound(28, 9, (a) => R * (1 + 0.08 * Math.sin(a * 3 + 1)), h);
        tint(g2, (x, y, z) => 0.88 + 0.12 * noise3(x * 20, y * 20, z * 20, seed) - (y < 0.04 ? 0.05 : 0));
        b.add(g2, sand);
        const bx = 0.52;
        const bz = 0.25;
        b.add(lathe([[0, 0], [0.065, 0], [0.085, 0.13], [0.09, 0.13], [0.09, 0.136], [0.08, 0.136], [0.06, 0.01], [0, 0.01]], 18, 40), c.m("toy"), { p: [bx, 0, bz] });
        b.add(torus(0.085, 4e-3, 5, 18, Math.PI), c.m("toy2"), { p: [bx, 0.13, bz], r: [0, 0.4, 0] });
        b.add(cyl(0.083, 4e-3, 18), sand, { p: [bx, 0.12, bz] });
        const sx = -0.12;
        const sz = 0.12;
        const sy = h(sx, sz, Math.hypot(sx, sz) / R);
        const sp = b.at({ p: [sx, sy, sz], r: [0.3, 0.5, 0.25] });
        sp.add(rbox(0.11, 0.12, 0.012, 5e-3), c.m("toy2"), { p: [0, 0, 0] });
        sp.add(cyl(0.0125, 0.26, 10), c.m("toy"), { p: [0, 0.05, 0] });
        sp.add(rbox(0.09, 0.032, 0.032, 0.012), c.m("toy"), { p: [0, 0.31, 0] });
        return;
      }
      const S = 1.6;
      const T = 0.05;
      const Hf = 0.3;
      const frame = c.m("frame");
      for (const s of [-1, 1]) {
        b.add(rbox(S, Hf, T, 8e-3), frame, { p: [0, Hf / 2, s * (S / 2 - T / 2)] });
        b.add(rbox(T, Hf, S - 2 * T, 8e-3), frame, { p: [s * (S / 2 - T / 2), Hf / 2, 0] });
      }
      const cell = (S - 2 * T) / 3;
      const dug = [
        [0, 0, 0.22],
        [1, 1, 0.16],
        [-1, 0, 0.12]
      ];
      const inBox = (x, z, i, j) => {
        const cx = i * cell;
        const cz = j * cell;
        const e = 0.035;
        return sstep(-cell / 2, -cell / 2 + e, x - cx) * sstep(-cell / 2, -cell / 2 + e, cz - z + 0) * sstep(-cell / 2, -cell / 2 + e, cx - x) * sstep(-cell / 2, -cell / 2 + e, z - cz);
      };
      const hf = (x, z) => {
        let y = 0.245 + 8e-3 * (noise3(x * 6, 0, z * 6, seed) - 0.5);
        for (const [i, j, d] of dug) y -= d * inBox(x, z, i, j);
        return y;
      };
      const g = field(S - 0.04, S - 0.04, 44, hf);
      const sc = tokenColor("sand");
      const so = tokenColor("soil");
      paint(g, (x, y, z) => {
        const n = noise3(x * 12, y * 30, z * 12, seed);
        if (y > 0.23) return sc.clone().multiplyScalar(0.94 + 0.08 * n);
        if (y > 0.17) return sc.clone().lerp(so, 0.35).multiplyScalar(0.76 + 0.08 * n);
        if (y > 0.1) return sc.clone().lerp(new Color(11887930), 0.5).multiplyScalar(0.74 + 0.08 * n);
        return sc.clone().lerp(so, 0.65).multiplyScalar(0.7 + 0.08 * n);
      });
      b.add(g, "vc.flat");
      const yS = Hf + 0.012;
      const strg = c.overridden("string") ? c.m("string") : M(16734746, "satin");
      for (const k of [-0.5, 0.5]) {
        b.add(rod([-S / 2 + T / 2, yS, k * cell], [S / 2 - T / 2, yS, k * cell], 3e-3, 3e-3, 5), strg);
        b.add(rod([k * cell, yS + 5e-3, -S / 2 + T / 2], [k * cell, yS + 5e-3, S / 2 - T / 2], 3e-3, 3e-3, 5), strg);
        for (const s of [-1, 1]) {
          b.add(cyl(8e-3, 0.03, 6), M("metal.dark"), { p: [s * (S / 2 - T / 2), Hf, k * cell] });
          b.add(cyl(8e-3, 0.03, 6), M("metal.dark"), { p: [k * cell, Hf, s * (S / 2 - T / 2)] });
        }
      }
      b.add(faceted(lathe([[0.07, 0], [0.085, 0.05], [0.08, 0.08], [0.074, 0.08], [0.079, 0.05], [0.064, 0]], 8, 0, 0, 1.6)), "ceramic.terracotta", { p: [0, hf(0, 0) - 0.02, 0.02], r: [0.4, 0.3, 0] });
      b.add(rbox(0.06, 6e-3, 0.1, 3e-3), M("metal.steel"), { p: [cell, hf(cell, cell) + 4e-3, cell - 0.02], r: [0, 0.5, 0] });
      b.add(cyl(0.012, 0.09, 8).rotateX(Math.PI / 2), frame, { p: [cell + 0.035, hf(cell, cell) + 0.014, cell + 0.06], r: [0, 0.5, 0] });
      for (let j = -1, k = 0; j <= 1; j++) for (let i = -1; i <= 1; i++, k++) b.mark(`site${k}`, [i * cell, hf(i * cell, j * cell), j * cell]);
      void rnd;
    }
  },
  seashell: {
    desc: "Seashell lying on the sand: scallop (9 cm, scalloped ribbed fan with hinge ears), conch (18 cm, spired spiral with shoulder spikes and a big flared pink lip), cowrie (9 cm glossy ovoid with crisp raised spots, toothed slit underneath), clam (banded growth rings), or a 10 cm spiral auger shell. heroScale 2 for beach pickups",
    category: "nature",
    tags: ["shell", "seashell", "beach", "scallop", "conch", "cowrie", "clam", "sandcastle", "ocean"],
    variants: ["scallop", "conch", "cowrie", "clam", "spiral"],
    slots: { shell: "ceramic.white", lip: "food.strawberry" },
    heroScale: 2,
    gallery: { conch: { variant: "conch" }, cowrie: { variant: "cowrie" }, clam: { variant: "clam" }, spiral: { variant: "spiral" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      if (v === "scallop") {
        fanShell(b, { R: 0.085, H: 0.02, th: 0.9, ribs: 11, ribAmp: 0.16, round: 0.7, look: c.m("shell", 15768178), seed: c.seed, bands: 0.08, ears: true });
      } else if (v === "clam") {
        fanShell(b, { R: 0.07, H: 0.028, th: 1.15, ribs: 0, ribAmp: 0, round: 0.05, look: c.m("shell", 15128255), seed: c.seed, bands: 0, rings: 9, ringTone: [0.7, 0.55, 0.45] });
      } else if (v === "conch") {
        const L = 0.18;
        const shell = c.m("shell", 15848110);
        const prof = [
          [0, 0],
          [0.03, 0.02],
          [0.06, 0.12],
          [0.17, 0.3],
          [0.29, 0.46],
          [0.33, 0.55],
          [0.29, 0.6],
          [0.2, 0.63],
          [0.21, 0.68],
          [0.14, 0.72],
          [0.145, 0.77],
          [0.09, 0.81],
          [0.09, 0.86],
          [0.045, 0.9],
          [0.04, 0.94],
          [0, 0.99]
        ];
        const profAt = (v2) => {
          const t = v2 * (prof.length - 1);
          const i = Math.min(prof.length - 2, Math.floor(t));
          const f = t - i;
          return [L * (prof[i][0] + (prof[i + 1][0] - prof[i][0]) * f), L * (prof[i][1] + (prof[i + 1][1] - prof[i][1]) * f)];
        };
        const rAt = (y) => {
          const t = y / L;
          for (let i = 1; i < prof.length; i++)
            if (prof[i][1] >= t) {
              const [r0, y0] = prof[i - 1];
              const [r1, y1] = prof[i];
              return L * (r0 + (r1 - r0) * (t - y0) / Math.max(1e-6, y1 - y0));
            }
          return 0;
        };
        const yc = 0.32 * L;
        const Hy = 0.25 * L;
        const Dp = 0.8;
        const inAp = (phi, y, k) => {
          const pw = Math.atan2(Math.sin(phi), Math.cos(phi));
          return Math.pow(pw / (Dp * k), 2) + Math.pow((y - yc) / (Hy * k), 2) < 1;
        };
        const NU = 28;
        const NV = 36;
        const body = surface(
          NU,
          NV,
          (u, v2) => {
            const [r, y] = profAt(v2);
            const a = u * TAU;
            return [Math.cos(a) * r, y, Math.sin(a) * r];
          },
          { closedU: true, keep: (i, j) => !inAp((i + 0.5) / NU * TAU, profAt((j + 0.5) / NV)[1], 1) }
        );
        {
          const n = body.getAttribute("normal");
          const p = body.getAttribute("position");
          const k = NU * Math.round(NV * 0.33) + 16;
          if (n.getX(k) * p.getX(k) + n.getZ(k) * p.getZ(k) < 0) {
            const idx = body.index;
            for (let i = 0; i < idx.count; i += 3) {
              const t = idx.getX(i + 1);
              idx.setX(i + 1, idx.getX(i + 2));
              idx.setX(i + 2, t);
            }
            body.computeVertexNormals();
          }
        }
        const bg = faceted(body);
        tint(bg, (x, y, z) => {
          const a = Math.atan2(z, x);
          return 0.82 + 0.18 * Math.sin(y / L * 60 + a * 1) * (y > 0.6 * L ? 1 : 0.6);
        });
        const X = [0, 0.349, 0.937];
        const lie = b.at({ p: [-L * 0.5, 0.33 * L * 0.97, 0], r: basis(X, [1, 0, 0], [0, 0.937, -0.349]) });
        lie.add(bg, shell);
        for (let i = 0; i < 7; i++) {
          const a = (70 + i / 6 * 135) * Math.PI / 180;
          const rr = 0.31 * L;
          const hh = 0.03 + i % 2 * 8e-3;
          const sp = faceted(lathe([[0, 0], [0.011, 2e-3], [7e-3, hh * 0.5], [25e-4, hh * 0.92], [0, hh]], 6, 0));
          lie.add(sp, shell, { p: [Math.cos(a) * rr, 0.555 * L, Math.sin(a) * rr], r: aim([Math.cos(a), 0.45, Math.sin(a)]) });
        }
        const dish = surface(30, 7, (u, w) => {
          const th = u * TAU;
          const k = 1.22 * w;
          const phi = Dp * k * Math.cos(th);
          const y = yc + Hy * k * Math.sin(th);
          const outer = Math.max(0, Math.cos(th));
          const r = rAt(Math.min(L * 0.62, Math.max(0.01, y))) * (0.72 + 0.31 * Math.min(1, w * 1.15)) + L * 0.035 * Math.pow(w, 4) * Math.pow(outer, 0.8);
          return [Math.cos(phi) * r, y, Math.sin(phi) * r];
        }, { closedU: true });
        orient(dish, [1, 0, 0]);
        const dg = faceted(dish);
        tint(dg, (x, y, z) => {
          const phi = Math.atan2(z, x);
          const e = Math.hypot(phi / Dp, (y - yc) / Hy);
          return e > 1.12 ? [1.08, 1, 0.94] : 0.8 + 0.25 * Math.min(1, e);
        });
        const lipM = c.overridden("lip") ? doubleSided(c.slot("lip")) : M(16368828, "gloss", true);
        lie.add(dg, lipM);
      } else if (v === "cowrie") {
        const RX = 0.03;
        const RY = 0.024;
        const RZ = 0.045;
        const g = ellipsoid(RX, RY, RZ, 28, 16);
        const p = g.getAttribute("position");
        for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) p.setY(i, p.getY(i) * 0.22);
        g.computeVertexNormals();
        paint(g, (x, y, z) => {
          if (y < 1e-3) return new Color(15786700);
          if (Math.abs(x) > RX * 0.8 && y < 9e-3) return new Color(15257774);
          const band = Math.abs(Math.sin(z / RZ * 4.4)) > 0.9 ? 1.12 : 1;
          return new Color(13208146).multiplyScalar((0.94 + 0.08 * noise3(x * 50, y * 50, z * 50, c.seed + 2)) * band);
        });
        b.add(g, c.overridden("shell") ? c.m("shell") : "vc.gloss", { p: [0, 5e-3, 0] });
        const spotM = M(5911584, "gloss");
        const sr = rng(c.seed + 77);
        for (let i = 0; i < 24; i++) {
          const th = sr() * TAU;
          const cy = 0.3 + sr() * 0.7;
          const sy = Math.sqrt(1 - cy * cy);
          const d = [Math.cos(th) * sy, cy, Math.sin(th) * sy * 1.4];
          const k = 1 / Math.sqrt(Math.pow(d[0] / RX, 2) + Math.pow(d[1] / RY, 2) + Math.pow(d[2] / RZ, 2));
          const q = [d[0] * k, d[1] * k, d[2] * k];
          if (Math.abs(q[2]) > RZ * 0.9) continue;
          const nrm = [q[0] / (RX * RX), q[1] / (RY * RY), q[2] / (RZ * RZ)];
          const nl = Math.hypot(...nrm);
          const s0 = 28e-4 + sr() * 22e-4;
          b.add(sphere(s0, 9, 3), spotM, {
            p: [q[0] - nrm[0] / nl * s0 * 0.15, q[1] + 5e-3 - nrm[1] / nl * s0 * 0.15, q[2] - nrm[2] / nl * s0 * 0.15],
            r: aim([nrm[0] / nl, nrm[1] / nl, nrm[2] / nl]),
            s: [1, 1 + sr() * 0.3, 0.35]
          });
        }
        b.add(rbox(45e-4, 3e-3, 0.074, 15e-4), M(3810328, "satin"), { p: [0, 18e-4, 0] });
        for (let i = 0; i < 12; i++) {
          const z = -0.031 + i / 11 * 0.062;
          for (const s2 of [-1, 1]) b.add(box(55e-4, 22e-4, 2e-3), M(16182492, "gloss"), { p: [s2 * 47e-4, 13e-4, z] });
        }
      } else {
        const turns = 7;
        const tr0 = 0.0145;
        const Y0 = 1.9 * tr0 * turns / 2.3;
        const pts = [];
        const n = 90;
        for (let i = 0; i <= n; i++) {
          const s2 = i / n;
          const k = Math.exp(-2.3 * s2);
          const th = s2 * turns * TAU;
          pts.push([Math.cos(th) * tr0 * k, Y0 * (1 - k), Math.sin(th) * tr0 * k]);
        }
        const g = sweep(pts, (t) => tr0 * Math.exp(-2.3 * t) * 1.12, { seg: 110, radial: 8, caps: [true, "round"] });
        tint(g, (x, y, z) => 0.85 + 0.15 * Math.sin(y * 700 + Math.atan2(z, x)));
        tint(g, (x, y, z) => {
          const d = Math.hypot(x - pts[0][0], y - pts[0][1], z - pts[0][2]) / tr0;
          return d < 0.05 ? [0.35, 0.25, 0.22] : 1;
        });
        b.add(faceted(g), c.m("shell", 13805955), { p: [0, tr0 * 1.9, -Y0 * 0.5], r: [Math.PI / 2, 0, 0] });
      }
    }
  },
  starfish: {
    desc: "Starfish, 18 cm: five tapering arms with tubercle bumps, 3.5 cm raised central disc and up-curled arm tips; purple variant is a fat-armed cushion star (15 cm). Lighter underside and rim",
    category: "nature",
    tags: ["starfish", "sea star", "beach", "ocean", "aquarium", "sandcastle"],
    variants: ["orange", "purple"],
    slots: { body: "food.orange", bumps: "paint.white" },
    heroScale: 2,
    gallery: { purple: { variant: "purple" } },
    build(c) {
      const cushion = c.variant === "purple";
      const R = cushion ? 0.075 : 0.09;
      const T = cushion ? 0.03 : 0.035;
      const core = cushion ? 0.5 : 0.26;
      const pw = cushion ? 1.1 : 1.8;
      const hex = cushion ? 9064368 : 15234107;
      const body = c.m("body", hex);
      const under = c.overridden("body") ? c.m("body") : M(new Color(hex).lerp(new Color(16773856), 0.45).getHex(), "matte");
      const Rs = (a) => R * (core + (1 - core) * Math.pow(0.5 + 0.5 * Math.cos(5 * a), pw));
      const curl = (r) => R * 0.22 * Math.pow(r / R, 3);
      const hTop = (a, v) => T * (1 - Math.pow(v, 1.5)) * (0.35 + 0.65 * Math.pow(Rs(a) / R, 0.7) * (1 - 0.55 * v));
      const top = surface(70, 6, (u, v) => {
        const a = u * TAU;
        const r = Rs(a) * v;
        const y = hTop(a, v) + curl(r) + 15e-4;
        return [Math.cos(a) * r, y, Math.sin(a) * r];
      }, { closedU: true });
      orient(top, [0, 1, 0]);
      const und = surface(70, 2, (u, v) => {
        const a = u * TAU;
        const r = Rs(a) * v;
        return [Math.cos(a) * r, 15e-4 + curl(r), Math.sin(a) * r];
      }, { closedU: true });
      orient(und, [0, -1, 0]);
      const t = faceted(top);
      tint(t, (x, y, z) => {
        const a = Math.atan2(z, x);
        const v = Math.hypot(x, z) / Math.max(1e-6, Rs(a));
        return (0.82 + 0.18 * Math.min(1, (y - curl(Math.hypot(x, z))) / T)) * (v > 0.9 ? 1.18 : 1);
      });
      c.b.add(t, body);
      c.b.add(faceted(und), under);
      const bumps = c.m("bumps", cushion ? 15123696 : 16175784);
      for (let arm = 0; arm < 5; arm++) {
        const a = arm / 5 * TAU;
        for (let k = 0; k <= 5; k++) {
          const v = k / 6.2;
          const r = Rs(a) * v;
          const y = hTop(a, v) + curl(r) + 1e-3;
          c.b.add(sphere(48e-4 * (1.2 - v * 0.5), 6, 3), bumps, { p: [Math.cos(a) * r, y, Math.sin(a) * r] });
          if (cushion && k > 0 && k < 5) for (const s of [-1, 1]) {
            const aa = a + s * 0.22 * (1 - v * 0.5);
            const rr = Rs(aa) * v;
            c.b.add(sphere(35e-4, 5, 3), bumps, { p: [Math.cos(aa) * rr, hTop(aa, v) + curl(rr) + 5e-4, Math.sin(aa) * rr] });
          }
        }
      }
    }
  },
  driftwood: {
    desc: "Driftwood log, 1.3 m: bleached, silver-grey weathered ends, grain streaks, a clear bow and taper (9 cm root end, 4.5 cm tip), a gnarled root flare, two long forks, barnacles and a few loose kelp strands draped over it to the sand",
    category: "nature",
    tags: ["driftwood", "beach", "branch", "wood", "shore", "ocean", "log"],
    slots: { weed: "foliage.leaf", barnacle: "stone.light" },
    heroScale: 1,
    build(c) {
      const b = c.b;
      const seed = c.seed;
      const rnd = c.rnd;
      const wood = DRIFT();
      const x0 = -0.52;
      const Lt = 1.2;
      const rad = (t) => 0.09 * (1 - 0.5 * t) + 4e-3 * Math.sin(t * 13) + 0.03 * Math.exp(-t * 12);
      const path = (t) => [x0 + Lt * t, rad(t) * 0.92 + 0.07 * t * t, 0.2 * Math.sin(Math.PI * t * 0.95) - 0.08 * t];
      const pts = [];
      for (let i = 0; i <= 10; i++) pts.push(path(i / 10));
      const grainC = (x, y, z) => {
        const t = clamp01((x - x0) / Lt);
        const [, py, pz] = path(t);
        const ang = Math.atan2(y - py, z - pz);
        const g2 = Math.sin(ang * 9 + t * 5 + noise3(t * 6, y * 9, z * 9, seed) * 3);
        const streak = g2 > 0.7 ? 0.74 : g2 < -0.85 ? 1.08 : 0.94 + 0.06 * g2;
        const fine = 0.95 + 0.08 * noise3(x * 4, y * 60, z * 60, seed + 4);
        const ends = Math.max(sstep(0.16, 0, t), sstep(0.86, 1, t));
        const k = streak * fine;
        return [k * (1 - 0.2 * ends), k * (1 - 0.15 * ends), k * (1 - 0.06 * ends)];
      };
      const g = sweep(pts, (t) => [rad(t), rad(t) * 0.86], { seg: 40, radial: 12, caps: ["round", "round"] });
      tint(g, grainC);
      b.add(faceted(g), wood);
      for (let i = 0; i < 4; i++) {
        const a = -0.2 + i * 1 + rnd() * 0.3;
        const p0 = path(0.04);
        const base = [p0[0], p0[1] + Math.sin(a) * 0.04, p0[2] + Math.cos(a) * 0.05];
        const dir = [-0.55, Math.sin(a) * 0.7, Math.cos(a) * 0.8];
        const len = 0.18 + rnd() * 0.1;
        const tip = [base[0] + dir[0] * len, Math.max(0.04, base[1] + dir[1] * len), base[2] + dir[2] * len];
        const mid = [(base[0] + tip[0]) / 2 + 0.02, Math.max(0.045, (base[1] + tip[1]) / 2 + 0.02), (base[2] + tip[2]) / 2];
        const rg = sweep([base, mid, tip], (u) => 0.05 * (1 - u * 0.5), { seg: 6, radial: 8, caps: [false, "round"] });
        tint(rg, (x, y, z) => {
          const k = 0.86 + 0.12 * Math.sin(Math.atan2(y, z) * 7 + x * 30);
          return [k * 0.82, k * 0.85, k * 0.92];
        });
        b.add(faceted(rg), wood);
      }
      const fork = (t, dir, len, r) => {
        const base = path(t);
        const l = Math.hypot(...dir);
        const d = [dir[0] / l, dir[1] / l, dir[2] / l];
        const tip = [base[0] + d[0] * len, base[1] + d[1] * len, base[2] + d[2] * len];
        const mid = [base[0] + d[0] * len * 0.5, base[1] + d[1] * len * 0.5 + 0.03, base[2] + d[2] * len * 0.5];
        const sg = sweep([base, mid, tip], (u) => r * (1 - u * 0.55), { seg: 10, radial: 8, caps: [false, "round"] });
        tint(sg, (x, y, z) => {
          const u = Math.hypot(x - base[0], y - base[1], z - base[2]) / len;
          const k = 0.88 + 0.1 * Math.sin(Math.atan2(y - base[1], z - base[2]) * 6 + u * 9);
          const e = sstep(0.75, 1, u);
          return [k * (1 - 0.18 * e), k * (1 - 0.14 * e), k * (1 - 0.05 * e)];
        });
        b.add(faceted(sg), wood);
        b.add(blob([r * 0.55, r * 0.4, r * 0.55], { seed: Math.round(t * 100), amp: 0.5, detail: 0 }), wood, { p: tip, r: aim(d) });
      };
      fork(0.42, [0.55, 0.45, 0.7], 0.38, 0.034);
      fork(0.78, [0.7, 0.25, -0.65], 0.32, 0.026);
      const kb = blob([0.045, 0.032, 0.045], { seed: seed + 9, amp: 0.3, detail: 1 });
      tint(kb, grainC);
      const kp = path(0.62);
      b.add(kb, wood, { p: [kp[0], kp[1] + rad(0.62) * 0.55, kp[2] - rad(0.62) * 0.5] });
      for (let i = 0; i < 9; i++) {
        const t = 0.1 + rnd() * 0.15;
        const a = 0.4 + rnd() * 1.8;
        const [x, y, z] = path(t);
        const r = rad(t);
        b.add(faceted(lathe([[0.01, 0], [8e-3, 8e-3], [4e-3, 0.01], [0, 7e-3]], 6, 0)), c.m("barnacle"), {
          p: [x, y + Math.sin(a) * r * 0.82, z + Math.cos(a) * r * 0.95],
          r: [a - Math.PI / 2, 0, 0]
        });
      }
      const weed = c.overridden("weed") ? c.m("weed") : M(7044398, "satin");
      for (const [t, dx, w, sw, reach] of [
        [0.5, 0, 0.02, 1, 1],
        [0.53, 0.035, 0.016, -1, 0.7],
        [0.47, -0.03, 0.014, 0.6, 0.85],
        [0.33, -0.02, 0.017, -0.5, 0.6],
        [0.36, 0.025, 0.012, 1, 0.5]
      ]) {
        const [wx, wy, wz] = path(t);
        const wr = rad(t) * 1.02;
        const top = wy + wr * 0.88 + 2e-3;
        const wig = (k) => dx + 0.012 * sw * Math.sin(k * 2.1 + t * 9);
        const strand = [
          [wx + wig(0), 3e-3, wz - wr - 0.07 * reach],
          [wx + wig(1), 4e-3, wz - wr - 0.025 * reach],
          [wx + wig(2), wy * 0.4, wz - wr * 0.98],
          [wx + wig(3), wy + wr * 0.62, wz - wr * 0.8],
          [wx + wig(4), top, wz],
          [wx + wig(5), wy + wr * 0.62, wz + wr * 0.8],
          [wx + wig(6), wy * 0.4, wz + wr * 0.98],
          [wx + wig(7), 4e-3, wz + wr + 0.03 * reach],
          [wx + wig(8) + 0.02 * sw, 3e-3, wz + wr + 0.08 * reach]
        ];
        const sg = sweep(strand, (u) => [w * (0.75 + 0.25 * Math.sin(u * 40 + t * 7)), 22e-4], { seg: 34, radial: 6, up: [1, 0, 0], caps: true });
        tint(sg, (_x, y) => 0.62 + 0.42 * Math.min(1, y / 0.15));
        b.add(sg, weed);
        b.add(ellipsoid(8e-3, 6e-3, 0.01, 6, 4), weed, { p: [strand[7][0], 6e-3, strand[7][2]] });
      }
    }
  },
  snowPile: {
    desc: "Snow pile (1.3 m lumpy mound with clumps, snowballs and a stuck-in shovel) or a 3.3 m wind drift: long windward taper up to a sharp lip against a snow fence; blue-tinted hollows and base, bright tops",
    category: "nature",
    tags: ["snow", "pile", "drift", "winter", "snowball", "shovel", "ski"],
    variants: ["pile", "drift"],
    slots: { snow: "snow", handle: "wood.light", blade: "plastic.primary", fence: "wood.mid", tip: "paint.primary" },
    heroScale: 1,
    gallery: { drift: { variant: "drift" } },
    build(c) {
      const b = c.b;
      const seed = c.seed;
      const snow = c.m("snow");
      const shade = (Hs) => (x, y, z) => {
        const base = 1 - sstep(0, Hs * 0.15, y);
        const rec = sstep(0.42, 0.3, noise3(x * 4, y * 4, z * 4, seed + 3)) * 0.7;
        const top = sstep(Hs * 0.55, Hs * 0.95, y);
        const k = Math.max(base, rec);
        const n = 0.03 * (noise3(x * 9, y * 9, z * 9, seed) - 0.5);
        return [0.97 - 0.2 * k + 0.03 * top + n, 0.98 - 0.12 * k + 0.02 * top + n, 1];
      };
      if (c.variant === "drift") {
        const H2 = 0.7;
        const W = 3.3;
        const zc = -0.05;
        const env = (x) => Math.pow(Math.max(0, 1 - Math.pow(x / (W / 2), 2)), 0.6);
        const Hc = (x) => H2 * env(x) * (1 + 0.06 * Math.sin(x * 2.1 + seed));
        const Lw = (x) => 0.6 + 1.9 * env(x);
        const nW = 26;
        const nL = 8;
        const nv = nW + nL;
        const g2 = surface(52, nv, (u, v) => {
          const x = (u - 0.5) * W;
          const j = Math.round(v * nv);
          const Hx = Hc(x);
          if (j <= nW) {
            const s2 = 1 - j / nW;
            const z2 = zc - s2 * Lw(x);
            const y2 = Hx * (Math.pow(1 - s2, 1.7) + 0.06 * Math.exp(-Math.pow(s2 / 0.05, 2))) + 0.03 * (noise3(x * 2, 0, z2 * 2, seed) - 0.5) * s2 * (1 - s2) * 4;
            return [x, y2, z2];
          }
          const t = (j - nW) / nL;
          const z = zc + t * (0.22 + 0.25 * env(x));
          const y = Hx * 1.06 * Math.pow(Math.max(0, 1 - t), 0.35) * (1 - 0.88 * sstep(0.1, 0.75, t));
          return [x, Math.max(0, y), z];
        });
        orient(g2, [0, 1, 0]);
        const dg = sink(faceted(g2), 0.015);
        tint(dg, shade(H2));
        b.add(dg, snow);
        const hz = (x) => Hc(x) * 1.06;
        const fence = c.m("fence");
        const zf = 0.04;
        for (const x of [-0.9, 0, 0.9]) {
          b.add(rbox(0.045, 0.95, 0.03, 8e-3), fence, { p: [x, 0.475, zf] });
          b.add(rbox(0.05, 0.08, 0.034, 0.01), c.m("tip"), { p: [x, 0.92, zf] });
          const col = blob([0.08, 0.06, 0.06], { seed: Math.round(x * 10) + 20, amp: 0.15, detail: 1 });
          tint(col, () => [0.9, 0.94, 1]);
          b.add(col, snow, { p: [x, 0.03, zf + 0.06] });
          void hz;
        }
        for (const y of [0.55, 0.78]) b.add(rbox(1.9, 0.06, 0.016, 5e-3), fence, { p: [0, y, zf - 0.022] });
        b.mark("top", [0, H2, zc]);
        return;
      }
      const R = 0.65;
      const H = 0.55;
      const lump = (x, z) => noise3(x * 2.6 + 3, 0, z * 2.6, seed) - 0.5 + 0.5 * (noise3(x * 6, 1, z * 6, seed + 2) - 0.5);
      const h = (x, z, v) => Math.max(0, H * Math.pow(1 - v * v, 0.9) + 0.19 * lump(x, z) * Math.sin(Math.PI * Math.min(1, v * 1.1)));
      const Rp = (a) => R * (1 + 0.12 * Math.sin(a * 3 + 2) + 0.06 * Math.sin(a * 7));
      const g = sink(mound(48, 14, Rp, h), 0.01);
      const pileShade = (x, y, z) => {
        const base = 1 - sstep(0, H * 0.2, y);
        const hollow = sstep(0, -0.18, lump(x, z));
        const k = Math.max(base * 0.9, hollow * 0.8);
        const top = sstep(H * 0.6, H, y);
        const n = 0.025 * (noise3(x * 9, y * 9, z * 9, seed) - 0.5);
        return [0.98 - 0.2 * k + 0.02 * top + n, 0.99 - 0.11 * k + 0.01 * top + n, 1];
      };
      tint(g, pileShade);
      b.add(g, snow);
      const hp = (x, z) => {
        const a = Math.atan2(z, x);
        return h(x, z, Math.min(1, Math.hypot(x, z) / Rp(a))) - 0.01;
      };
      const cr = rng(seed + 31);
      for (let i = 0; i < 7; i++) {
        const a = i / 7 * TAU + cr() * 0.6;
        const d = R * (0.25 + cr() * 0.5);
        const x = Math.cos(a) * d;
        const z = Math.sin(a) * d;
        const r = 0.07 + cr() * 0.07;
        const cg = blob([r, r * 0.7, r], { seed: seed + i * 7, amp: 0.25, detail: 1 });
        tint(cg, (_x, y) => y < -r * 0.2 ? [0.84, 0.9, 1] : [1, 1, 1]);
        b.add(cg, snow, { p: [x, hp(x, z) - r * 0.25, z], r: [0, cr() * 3, 0] });
      }
      for (const [x, z, r] of [
        [0.78, 0.3, 0.07],
        [0.88, 0.17, 0.065],
        [0.83, 0.25, 0.06]
      ]) {
        const sb = blob(r, { seed: seed + x * 10, amp: 0.1, detail: 1 });
        tint(sb, (_x, y) => y < -r * 0.3 ? [0.86, 0.91, 1] : 1);
        b.add(sb, snow, { p: [x, x === 0.83 ? 0.17 : r * 0.95, z] });
      }
      const sx = 0.16;
      const sz = 0.1;
      const sh = b.at({ p: [sx, hp(sx, sz) - 0.16, sz], r: [0.2, 0.5, -0.35] });
      sh.add(rbox(0.26, 0.32, 0.012, 0.01), c.m("blade"), { p: [0, 0.08, 0] });
      sh.add(rbox(0.07, 0.08, 0.03, 0.01), c.m("blade"), { p: [0, 0.25, 0] });
      sh.add(cyl(0.016, 0.62, 8), c.m("handle"), { p: [0, 0.27, 0] });
      sh.add(rbox(0.13, 0.03, 0.03, 0.01), "plastic.dark", { p: [0, 0.9, 0] });
      for (const s2 of [-1, 1]) sh.add(rbox(0.022, 0.07, 0.028, 8e-3), "plastic.dark", { p: [s2 * 0.055, 0.87, 0], r: [0, 0, s2 * 0.35] });
    }
  },
  snowFort: {
    desc: "Snow fort: curved 2.6 m wall of packed, rounded snow blocks (four staggered courses of rounded, hand-cut blocks with blue mortar joints, crenellated top with two end towers, 1.2 m cover height) with a snowball stockpile on the inner side and a pennant; anchor cover = crouch spot behind the wall (+Z faces the enemy), top",
    category: "nature",
    tags: ["snow", "fort", "snowball", "fight", "winter", "cover", "wall", "igloo"],
    slots: { snow: "snow", pole: "wood.dark", flag: "fabric.primary" },
    anchors: ["cover", "top"],
    heroScale: 1,
    build(c) {
      const b = c.b;
      const rnd = c.rnd;
      const snow = c.m("snow");
      const Rc = 2.2;
      const bl = 0.42;
      const bh = 0.3;
      const bd = 0.34;
      const step = bl + 6e-3;
      const blueAo = (yw, edge) => {
        const low = 1 - sstep(0, 0.18, yw);
        const k = Math.max(low, edge);
        return [1 - 0.2 * k, 1 - 0.12 * k, 1];
      };
      const MORTAR = M(12768232, "flat");
      const block = (s, k, hScale = 1, exact = false, mortar = 1.04) => {
        const phi = s / Rc;
        const sx = 0.9 + rnd() * 0.1;
        const sz = 0.92 + rnd() * 0.1;
        const sy = exact ? hScale : (0.9 + rnd() * 0.1) * hScale;
        const h = bh * sy;
        const g = rbox(bl * sx, h, bd * sz, 0.05);
        const yc = k * bh + h / 2;
        const sh = 0.95 + rnd() * 0.05;
        tint(g, (_x, y) => {
          const [r2, gg, bb] = blueAo(y + yc, 0);
          return [r2 * sh, gg * sh, bb];
        });
        b.add(g, snow, { p: [Rc * Math.sin(phi), yc, Rc * Math.cos(phi) - Rc], r: [(rnd() - 0.5) * 0.04, phi + (rnd() - 0.5) * 0.08, (rnd() - 0.5) * 0.04] });
        if (mortar > 0) b.add(box(step * mortar, bh * 0.82, bd * 0.6), MORTAR, { p: [Rc * Math.sin(phi), k * bh + bh * 0.41, Rc * Math.cos(phi) - Rc], r: [0, phi, 0] });
      };
      for (let k = 0; k < 4; k++) {
        const odd = k % 2 === 1;
        const n2 = odd ? 5 : 6;
        for (let i = 0; i < n2; i++) {
          if (k === 3 && i % 2 === 1) continue;
          const m = k === 3 ? 0 : i === 0 || i === n2 - 1 ? 0.7 : 1.04;
          if (k === 3) block((i - (n2 - 1) / 2) * step, k, i === 2 ? 1.08 : 1, i !== 2, m);
          else block((i - (n2 - 1) / 2) * step, k, 1, false, m);
        }
      }
      for (const i of [0, 4]) block((i - 2) * step, 4, 0.9, false, 0);
      for (let i = 0; i < 7; i++) {
        const phi = (i / 6 - 0.5) * 2.3 / Rc;
        for (const side of [1, -1]) {
          const rr = Rc + side * (bd / 2 + 0.02);
          const g = blob([0.34, 0.16, 0.2], { seed: i * 2 + (side > 0 ? 0 : 1), amp: 0.12, detail: 1 });
          tint(g, (_x, y) => blueAo(y - 0.04, 0));
          b.add(g, snow, { p: [rr * Math.sin(phi), -0.04, rr * Math.cos(phi) - Rc], r: [0, phi, 0] });
        }
      }
      let n = 0;
      const r = 0.07;
      for (let row = 0; row < 4; row++)
        for (let i = 0; i < 4 - row; i++)
          for (let j = 0; j < 4 - row; j++) {
            const g = blob(r, { seed: n++, amp: 0.08, detail: 1 });
            tint(g, (_x, y) => blueAo(y + r + row * r * 1.41, 0));
            b.add(g, snow, { p: [0.7 + (i - (3 - row) / 2) * 2 * r, r + row * r * 1.41, -0.72 + (j - (3 - row) / 2) * 2 * r] });
          }
      const phiP = -2 * step / Rc;
      const px = Rc * Math.sin(phiP);
      const pz = Rc * Math.cos(phiP) - Rc;
      b.add(cyl(0.018, 0.62, 8), c.m("pole"), { p: [px, 1.22, pz] });
      b.add(sphere(0.024, 8, 6), c.m("pole"), { p: [px, 1.84, pz] });
      b.add(ext(polyShape([[0, 0], [0.34, -0.09], [0, -0.18]]), 6e-3, 0), doubleSided(c.slot("flag")), { p: [px + 0.018, 1.82, pz] });
      b.mark("cover", [-0.3, 0, -0.6]);
      b.mark("top", [0, 4 * bh * 1.02, 0]);
    }
  },
  frozenPond: {
    desc: "Frozen pond: 3.2 m irregular glossy ice with a dark deep-ice centre, dark cracks, frost patches and a lumpy snow bank (rocks, dry reeds) that blends into the ground; sheet = a plain natural 2.6 m ice sheet with a ragged edge; rink = 12 x 6 m round-cornered hockey rink with boards, lines, circles, creases and nets. Anchors surface, standOn",
    category: "nature",
    tags: ["ice", "frozen", "pond", "lake", "winter", "skate", "rink", "curling", "hockey"],
    variants: ["pond", "sheet", "rink"],
    slots: { snow: "snow", rock: "stone.dark", reed: "foliage.dry", line: "paint.primary", line2: "paint.secondary", board: "paint.white" },
    anchors: ["surface", "standOn"],
    heroScale: 1,
    gallery: { sheet: { variant: "sheet" }, rink: { variant: "rink" } },
    build(c) {
      const b = c.b;
      const seed = c.seed;
      const rnd = c.rnd;
      if (c.variant === "rink") {
        const Hs = 0.05;
        const X = 6;
        const Z = 3;
        const Rc = 1.4;
        const outline = [];
        const corner = (cx, cz, a0) => {
          for (let i = 0; i <= 8; i++) {
            const a = a0 + i / 8 * (Math.PI / 2);
            outline.push([cx + Math.cos(a) * Rc, cz + Math.sin(a) * Rc]);
          }
        };
        corner(X - Rc, Z - Rc, 0);
        corner(-(X - Rc), Z - Rc, Math.PI / 2);
        corner(-(X - Rc), -(Z - Rc), Math.PI);
        corner(X - Rc, -(Z - Rc), Math.PI * 1.5);
        const nO = outline.length;
        const slab = ext(polyShape(outline.map(([x, z]) => [x, -z])), Hs - 0.012, 6e-3, 1, 10, 30).rotateX(-Math.PI / 2);
        tint(slab, (x, _y, z) => 0.94 + 0.06 * noise3(x * 0.8, 0, z * 0.8, seed));
        b.add(slab, ICE(), { p: [0, Hs / 2, 0] });
        const outN = (i) => {
          const [ax2, az2] = outline[(i - 1 + nO) % nO];
          const [bx, bz] = outline[(i + 1) % nO];
          const dx = bx - ax2;
          const dz = bz - az2;
          const l = Math.hypot(dx, dz);
          return [dz / l, -dx / l];
        };
        const wall = (y0, y1, t0, t1) => {
          const sec = [
            [t0, y0],
            [t0, y1],
            [t1, y1],
            [t1, y0]
          ];
          const g = surface(nO, 3, (u, v) => {
            const i = Math.round(u * nO) % nO;
            const [ox, oz] = outline[i];
            const [nx, nz] = outN(i);
            const [t, y] = sec[Math.round(v * 3)];
            return [ox + nx * t, y, oz + nz * t];
          }, { closedU: true });
          g.computeVertexNormals();
          const n = g.getAttribute("normal");
          const [n0x, n0z] = outN(0);
          if (n.getX(nO) * n0x + n.getZ(nO) * n0z > 0) {
            const idx = g.index;
            for (let k = 0; k < idx.count; k += 3) {
              const tmp = idx.getX(k + 1);
              idx.setX(k + 1, idx.getX(k + 2));
              idx.setX(k + 2, tmp);
            }
          }
          return faceted(g);
        };
        b.add(wall(0, 0.5, 0, 0.05), c.m("board"));
        b.add(wall(0.02, 0.2, -4e-3, 0.054), M(15909424, "satin"));
        b.add(wall(0.48, 0.54, -0.012, 0.062), c.m("line2", M(2052031, "satin")));
        const ly = Hs + 15e-4;
        const red = c.m("line", M(14165546, "satin"));
        const blue = c.m("line2", M(2052031, "satin"));
        const ring = (r, w, look, x, z) => b.add(torus(r, w, 4, 48).rotateX(Math.PI / 2).scale(1, 0.06, 1), look, { p: [x, ly, z] });
        b.add(box(0.3, 3e-3, 2 * Z - 0.04), red, { p: [0, ly, 0] });
        b.add(cyl(0.12, 3e-3, 16), blue, { p: [0, Hs + 5e-4, 0] });
        ring(1.4, 0.03, blue, 0, 0);
        for (const s of [-1, 1]) {
          b.add(box(0.3, 3e-3, 2 * Z - 0.04), blue, { p: [s * 1.5, ly, 0] });
          const gx = s * (X - 1);
          const gz = Z - Rc + Math.sqrt(Math.max(0, Rc * Rc - (Math.abs(gx) - (X - Rc)) ** 2)) - 0.05;
          b.add(box(0.05, 3e-3, 2 * gz), red, { p: [gx, ly, 0] });
          for (const sz of [-1, 1]) {
            ring(0.9, 0.025, red, s * 4, sz * 1.6);
            b.add(cyl(0.12, 3e-3, 16), red, { p: [s * 4, Hs + 5e-4, sz * 1.6] });
          }
          b.add(cyl(0.55, 2e-3, 24, 0.55).scale(1, 1, 1), M(9226480, "satin"), { p: [gx, Hs + 3e-4, 0] });
          b.add(box(0.6, 4e-3, 1.2), ICE(), { p: [gx + s * 0.3, Hs - 5e-4, 0] });
          const nx = gx + s * 0.02;
          const frame = [
            [nx, Hs, -0.6],
            [nx, Hs + 0.6, -0.6],
            [nx, Hs + 0.6, 0.6],
            [nx, Hs, 0.6]
          ];
          b.add(sweep(frame, 0.022, { curve: "linear", seg: 3, radial: 8, caps: true }), M(14165546, "gloss"));
          const base = [
            [nx, Hs + 0.02, -0.6],
            [nx + s * 0.35, Hs + 0.02, -0.5],
            [nx + s * 0.45, Hs + 0.02, 0],
            [nx + s * 0.35, Hs + 0.02, 0.5],
            [nx, Hs + 0.02, 0.6]
          ];
          b.add(sweep(base, 0.014, { seg: 16, radial: 6, caps: true }), "paint.white");
          const mesh = surface(10, 6, (u, v) => {
            const z = (u - 0.5) * 1.2;
            const depth = 0.45 * Math.sqrt(Math.max(0, 1 - (2 * u - 1) ** 2)) * (0.35 + 0.65 * (1 - v)) + 0.05 * v;
            return [nx + s * depth, Hs + 0.02 + v * 0.58, z * (1 - 0.1 * (1 - v))];
          });
          b.add(mesh, alphaMat(16053492, 0.55));
        }
        b.mark("surface", [0, Hs, 0]);
        b.mark("standOn", [0, Hs, 0]);
        return;
      }
      const sheet = c.variant === "sheet";
      const Hi = sheet ? 0.05 : 0.04;
      const ax = sheet ? 1.3 : 1.6;
      const az = sheet ? 0.95 : 1.15;
      const rough = sheet ? 0.22 : 0.08;
      const R = (a) => 1 / Math.hypot(Math.cos(a) / ax, Math.sin(a) / az) * (1 + rough * (noise3(Math.cos(a) * 1.5 + 4, 0, Math.sin(a) * 1.5 + 4, seed) - 0.5) * 2 + (sheet ? 0.05 * Math.sin(a * 9 + seed) : 0));
      const top = surface(56, 8, (u, v) => {
        const a = u * TAU;
        const r = R(a) * v * 0.99;
        return [Math.cos(a) * r, Hi, Math.sin(a) * r];
      }, { closedU: true });
      orient(top, [0, 1, 0]);
      tint(top, (x, _y, z) => {
        const v = Math.hypot(x / ax, z / az);
        const n = noise3(x * 2, 0, z * 2, seed + 5);
        const k = sstep(0.12, 0.75, v + (n - 0.5) * 0.25);
        return sheet ? [0.7 + 0.3 * k, 0.82 + 0.18 * k, 0.92 + 0.08 * k] : [0.38 + 0.62 * k, 0.55 + 0.45 * k, 0.72 + 0.28 * k];
      });
      b.add(faceted(top), ICE());
      const side = surface(56, 1, (u, v) => {
        const a = u * TAU;
        const r = R(a) * 0.99 * (sheet ? 1 + 0.02 * (1 - v) : 1);
        return [Math.cos(a) * r, Hi * v, Math.sin(a) * r];
      }, { closedU: true });
      tint(side, (_x, y) => 0.75 + 0.25 * (y / Hi));
      {
        side.computeVertexNormals();
        const n = side.getAttribute("normal");
        const p = side.getAttribute("position");
        if (n.getX(0) * p.getX(0) + n.getZ(0) * p.getZ(0) < 0) {
          const idx = side.index;
          for (let k = 0; k < idx.count; k += 3) {
            const tmp = idx.getX(k + 1);
            idx.setX(k + 1, idx.getX(k + 2));
            idx.setX(k + 2, tmp);
          }
        }
      }
      b.add(faceted(side), ICE());
      const crackM = sheet ? M(15135480, "satin") : M(4020848, "satin");
      const nCr = sheet ? 4 : 3;
      for (let i = 0; i < nCr; i++) {
        let x = (rnd() - 0.5) * ax * 0.9;
        let z = (rnd() - 0.5) * az * 0.8;
        const a0 = rnd() * TAU;
        const pts = [];
        for (let k = 0; k < 7; k++) {
          pts.push([x, Hi + 15e-4, z]);
          const a = a0 + (rnd() - 0.5) * 1;
          x += Math.cos(a) * 0.14;
          z += Math.sin(a) * 0.14;
          if (k === 3) {
            const bp = [[x, Hi + 15e-4, z]];
            let bx = x;
            let bz = z;
            for (let j = 0; j < 3; j++) {
              bx += Math.cos(a + 0.9) * 0.1;
              bz += Math.sin(a + 0.9) * 0.1;
              bp.push([bx, Hi + 15e-4, bz]);
            }
            b.add(sweep(bp, (t) => [4e-3 * (1 - t * 0.7), 1e-3], { curve: "linear", seg: 6, radial: 4, up: [0, 1, 0] }), crackM);
          }
        }
        b.add(sweep(pts, (t) => [7e-3 * (1 - t * 0.6), 12e-4], { curve: "linear", seg: 14, radial: 4, up: [0, 1, 0] }), crackM);
      }
      const frost = sheet ? [
        [-0.6, 0.25, 0.22],
        [0.55, -0.3, 0.18]
      ] : [
        [-0.8, 0.3, 0.3],
        [0.7, -0.4, 0.22],
        [0.2, 0.6, 0.18]
      ];
      for (const [x, z, r] of frost) {
        b.add(mound(14, 2, (a) => r * (1 + 0.25 * Math.sin(a * 3 + x)), (_x, _z, v) => 8e-3 * (1 - v)), c.m("snow"), { p: [x, Hi, z] });
      }
      if (sheet) {
        b.mark("surface", [0, Hi, 0]);
        b.mark("standOn", [0, Hi, 0]);
        return;
      }
      const kH = (a) => 0.5 + clamp01((noise3(Math.cos(a) * 2 + 9, 0, Math.sin(a) * 2 + 9, seed + 11) - 0.5) * 3 + 0.5);
      const kW = (a) => 0.5 + clamp01((noise3(Math.cos(a) * 1.7 + 2, 3, Math.sin(a) * 1.7 + 2, seed + 12) - 0.5) * 3 + 0.5);
      const bank = surface(80, 8, (u, v) => {
        const a = u * TAU;
        const r0 = R(a) * 0.97;
        const w = 0.42 * kW(a);
        const r = r0 + w * v;
        const hgt = 0.15 * kH(a);
        const y = v >= 1 ? 0 : Hi * (1 - v) * 0.6 + hgt * Math.pow(Math.sin(Math.PI * Math.min(1, v * 1.3)), 0.8) * (1 - v * 0.6) + 0.01 * noise3(Math.cos(a) * 8, v * 3, Math.sin(a) * 8, seed);
        return [Math.cos(a) * r, Math.max(v >= 1 ? 0 : 2e-3, y), Math.sin(a) * r];
      }, { closedU: true });
      orient(bank, [0, 1, 0]);
      {
        const n = bank.getAttribute("normal");
        let s = 0;
        for (let i = 0; i < n.count; i++) s += n.getY(i);
        if (s < 0) {
          const idx = bank.index;
          for (let i = 0; i < idx.count; i += 3) {
            const t = idx.getX(i + 1);
            idx.setX(i + 1, idx.getX(i + 2));
            idx.setX(i + 2, t);
          }
        }
      }
      const bg = faceted(bank);
      tint(bg, (_x, y) => {
        const k = 1 - sstep(0.01, 0.12, y);
        return [1 - 0.16 * k, 1 - 0.09 * k, 1];
      });
      b.add(bg, c.m("snow"));
      for (const [a, r] of [
        [0.5, 0.16],
        [0.75, 0.1],
        [2.7, 0.13],
        [4.3, 0.18]
      ]) {
        const rr = R(a) * 1 + 0.15 * kW(a);
        rockBlob(b.at({ p: [Math.cos(a) * rr, 0.02, Math.sin(a) * rr], r: [0, a * 3, 0] }), { r, look: c.m("rock"), seed: Math.round(a * 10) });
      }
      for (const a of [3.4, 3.6, 5.6]) {
        const rr = R(a) * 1 + 0.12 * kW(a);
        blades(b.at({ p: [Math.cos(a) * rr, 0.05, Math.sin(a) * rr] }), { n: 12, h: 0.55, r: 0.05, w: 0.014, look: c.slot("reed"), seed: seed + a * 7, curl: 0.4, spread: 0.3 });
      }
      b.mark("surface", [0, Hi, 0]);
      b.mark("standOn", [0, Hi, 0]);
    }
  },
  mountain: {
    desc: "Mid-distance mountain range backdrop, 40 x 24 m with foothills skirting out to the ground: snowy (17 m sharp horns, snow caps, pines), desert (terraced red mesas, boulders) or green (10 m rounded summits, meadows, forest, bare rock). Anchors peak0..3 at the summits",
    category: "nature",
    tags: ["mountain", "range", "backdrop", "peak", "hills", "ski", "desert", "mesa", "landscape", "horizon"],
    variants: ["snowy", "desert", "green"],
    anchors: ["peak0", "peak1", "peak2", "peak3"],
    budget: "large",
    ao: false,
    gallery: { desert: { variant: "desert" }, green: { variant: "green" } },
    build(c) {
      const b = c.b;
      const seed = c.seed;
      const v = c.variant;
      const W = 40;
      const D = 24;
      const peaks = v === "desert" ? [
        [-7, -2, 9, 8],
        [6, -4, 11, 7],
        [-15, 3, 6, 5],
        [15, 2, 7, 6]
      ] : v === "snowy" ? [
        [-6, -2, 17, 8],
        [7, -4, 13.5, 7],
        [-14, 2, 9, 5.5],
        [14, 3, 8.5, 6]
      ] : [
        [-6, -2, 10, 10],
        [7, -4, 8.5, 9],
        [-14, 2, 6, 7],
        [14, 3, 5.5, 7.5]
      ];
      const Rx = W / 2;
      const Rz = D / 2;
      const rimR = (a) => 1 / Math.hypot(Math.cos(a) / Rx, Math.sin(a) / Rz) * (1 + 0.16 * (noise3(Math.cos(a) * 1.3 + 2, 0, Math.sin(a) * 1.3 + 2, seed + 9) - 0.5) * 2 + 0.05 * Math.sin(a * 9 + seed) + 0.03 * Math.sin(a * 17 + seed * 3));
      const rid = (x, z, f, s2) => 1 - Math.abs(2 * noise3(x * f, 0, z * f, s2) - 1);
      const raw = (x, z) => {
        let y = 0;
        const wx = x + 3.2 * (noise3(x * 0.09, 7, z * 0.09, seed + 13) - 0.5);
        const wz = z + 3.2 * (noise3(x * 0.09, 9, z * 0.09, seed + 14) - 0.5);
        for (const [px, pz, ph, pr] of peaks) {
          const d = Math.hypot(wx - px, (wz - pz) * 1.2) / pr;
          const cone = v === "desert" ? 1 - sstep(0.42, 1.15, d) : v === "snowy" ? Math.pow(Math.max(0, 1 - d), 1.7) : Math.pow(Math.max(0, 1 - d * d), 1.4);
          y = Math.max(y, ph * cone);
        }
        const ridge = rid(x, z, 0.16, seed) + (v === "desert" ? 0.12 : 0.5) * rid(x, z, 0.38, seed + 5) + (v === "desert" ? 0 : 0.22) * rid(x, z, 0.8, seed + 6);
        y += ridge * (v === "snowy" ? 2.2 : v === "green" ? 0.8 : 1.2) * Math.min(1, y / 4) + (noise3(x * 0.5, 1, z * 0.5, seed + 1) - 0.5) * 0.8 * Math.min(1, y / 2);
        const e = Math.hypot(x, z) / rimR(Math.atan2(z, x));
        const skirt = 1.4 * Math.pow(Math.max(0, 1 - e * e), 1.5) * (0.7 + 0.6 * noise3(x * 0.25, 4, z * 0.25, seed + 2));
        y = (y + skirt) * sstep(1, 0.7, e);
        if (v === "desert") {
          y += 0.35 * Math.max(0, Math.sin(x * 0.7 + z * 0.25 + 2 * noise3(x * 0.2, 2, z * 0.2, seed + 3))) * sstep(1, 0.75, e) * sstep(2.5, 0.5, y);
          const step = 1.8;
          const f = y / step;
          y -= 0.2 * step * Math.sin(TAU * f) * sstep(0.5, 2, y);
        }
        return Math.max(0, y);
      };
      const g = surface(150, 50, (u, vv) => {
        const a = u * TAU;
        const r = rimR(a) * vv;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        return [x, vv >= 1 ? 0 : raw(x, z), z];
      }, { closedU: true });
      orient(g, [0, 1, 0]);
      {
        const q = g.getAttribute("position");
        const nrm = g.getAttribute("normal");
        const h = 0.25;
        for (let i = 0; i < q.count; i++) {
          const x = q.getX(i);
          const z = q.getZ(i);
          if (q.getY(i) <= 0) continue;
          const dx = (raw(x + h, z) - raw(x - h, z)) / (2 * h);
          const dz = (raw(x, z + h) - raw(x, z - h)) / (2 * h);
          const l = Math.hypot(dx, 1, dz);
          nrm.setXYZ(i, -dx / l, 1 / l, -dz / l);
        }
        nrm.needsUpdate = true;
      }
      const Hm = Math.max(...peaks.map((p) => p[2]));
      const snowC = tokenColor("snow");
      const rockD = tokenColor("stone.dark");
      const rockL = tokenColor("stone.light");
      const grass = tokenColor("grass");
      const forest = tokenColor("foliage.dark");
      paint(
        g,
        (x, y, z) => {
          const n = noise3(x * 0.6, y * 0.6, z * 0.6, seed + 7);
          const sl = Math.hypot(raw(x + 0.4, z) - raw(x - 0.4, z), raw(x, z + 0.4) - raw(x, z - 0.4)) / 0.8;
          const t = y / Hm;
          let col;
          if (v === "snowy") {
            col = rockD.clone().lerp(rockL, clamp01(t * 1.2 + n * 0.3 - 0.15));
            if (t + n * 0.15 - sl * 0.06 > 0.42) col = snowC.clone().multiplyScalar(0.97 + 0.03 * n);
            else if (t < 0.12) col = forest.clone().lerp(rockD, 0.3).multiplyScalar(0.85 + 0.2 * n);
          } else if (v === "green") {
            col = grass.clone().multiplyScalar(0.85 + 0.25 * n);
            if (t > 0.18) col = forest.clone().multiplyScalar(0.85 + 0.2 * n);
            if (t + n * 0.1 > 0.72 || sl > 2.6) col = rockL.clone().lerp(rockD, n);
            else if (t > 0.5 && n > 0.55) col = grass.clone().lerp(rockL, 0.3).multiplyScalar(0.9 + 0.2 * n);
            if (t > 0.88 && noise3(x * 1.4, y * 1.4, z * 1.4, seed + 15) > 0.58) col = snowC.clone().multiplyScalar(0.95);
          } else {
            const band = Math.floor(y / 1.26 + n * 0.3) % 3;
            col = new Color([13136958, 11818287, 14457436][band]).multiplyScalar(0.9 + 0.15 * n);
            if (y < 0.5) col = tokenColor("sand").multiplyScalar(0.92 + 0.1 * n);
          }
          const e = Math.hypot(x, z) / rimR(Math.atan2(z, x));
          const dull = (v === "desert" ? tokenColor("sand") : grass.clone().lerp(tokenColor("soil"), 0.5)).multiplyScalar(0.8 + 0.15 * n);
          return col.lerp(dull, sstep(0.82, 1, e) * (y < 0.6 ? 1 : 0));
        }
      );
      b.add(g, "vc.matte");
      const rnd = c.rnd;
      if (v === "desert") {
        for (let i = 0; i < 22; i++) {
          const [px, pz, , pr] = peaks[i % peaks.length];
          const a = rnd() * TAU;
          const d = pr * (0.85 + rnd() * 0.5);
          const x = px + Math.cos(a) * d;
          const z = pz + Math.sin(a) * d * 0.8;
          const r = 0.2 + Math.pow(rnd(), 2) * 1.1;
          if (Math.hypot(x, z) > rimR(Math.atan2(z, x)) * 0.85) continue;
          const yb = Math.min(raw(x, z), raw(x + r, z), raw(x - r, z), raw(x, z + r), raw(x, z - r));
          rockBlob(b.at({ p: [x, yb - r * 0.2, z], r: [0, rnd() * 3, 0] }), { r, look: M(i % 3 ? 11558970 : 9194028, "flat"), seed: i, flat: 0.45 + rnd() * 0.5 });
        }
      } else {
        const tMax = v === "green" ? 0.6 : 0.34;
        let nTree = 0;
        for (let gi = 0; gi < 40 && nTree < 380; gi++)
          for (let gj = 0; gj < 22 && nTree < 380; gj++) {
            const x = -W * 0.47 + (gi + rnd()) / 40 * W * 0.94;
            const z = -D * 0.45 + (gj + rnd()) / 22 * D * 0.9;
            const y = raw(x, z);
            const t = y / Hm;
            const patch = noise3(x * 0.22, 3, z * 0.22, seed + 17);
            if (y < 0.4 || t > tMax || patch < (v === "green" ? 0.5 : 0.48) || rnd() < 0.25) continue;
            const s = 0.35 + rnd() * 0.35;
            b.add(cyl(0.55 * s, 1.9 * s, 5, 0), "foliage.dark", { p: [x, y - 0.05, z] });
            nTree++;
          }
      }
      peaks.forEach(([px, pz], i) => {
        let best = [px, raw(px, pz), pz];
        for (let dx = -2; dx <= 2; dx += 0.5)
          for (let dz = -2; dz <= 2; dz += 0.5) {
            const y = raw(px + dx, pz + dz);
            if (y > best[1]) best = [px + dx, y, pz + dz];
          }
        b.mark(`peak${i}`, best);
      });
    }
  },
  marsCrater: {
    desc: "Mars crater terrain, about 10 m across (round, feathered edge): 1.5 m raised-rim impact crater with a flat floor, steep inner wall and central uplift, dark ejecta rays, basalt patches and pale dust bands, boulders and four glowing 25-40 cm cyan / ice-blue crystal clusters at sample sites site0..3 (site0 on the central peak)",
    category: "nature",
    tags: ["mars", "crater", "terrain", "planet", "rover", "crystal", "space", "red planet", "gem"],
    slots: { rock: "stone.dark", crystal: "glass.tinted" },
    anchors: ["site0", "site1", "site2", "site3", "surface"],
    budget: "large",
    heroScale: 1,
    build(c) {
      const b = c.b;
      const seed = c.seed;
      const Rc = 2.5;
      const cx = 0.4;
      const cz = -0.3;
      const Ro = (a) => 4.85 * (1 + 0.035 * (noise3(Math.cos(a) * 1.3 + 2, 0, Math.sin(a) * 1.3 + 2, seed + 21) - 0.5) * 2);
      const hfn = (x, z) => {
        const d = Math.hypot(x - cx, z - cz);
        const a = Math.atan2(z - cz, x - cx);
        const rimH = 1.45 + 0.15 * Math.sin(a * 3 + 1) + 0.08 * Math.sin(a * 7);
        let y;
        if (d < Rc) {
          const t = d / Rc;
          y = 0.05 + rimH * Math.pow(sstep(0.5, 1, t), 1.4) + 0.6 * Math.exp(-Math.pow(d / 0.5, 2));
        } else y = 0.06 + rimH * Math.exp(-Math.pow((d - Rc) / 0.95, 1.15));
        y += (noise3(x * 0.9, 0, z * 0.9, seed) - 0.5) * 0.14 + (noise3(x * 3, 2, z * 3, seed + 1) - 0.5) * 0.05;
        const win = sstep(0, 0.7, Ro(a) - d);
        return Math.max(0.015, y * win);
      };
      const nu = 120;
      const nv = 56;
      const g = surface(nu, nv, (u, v) => {
        const a = u * TAU;
        const d = Ro(a) * v;
        const x = cx + Math.cos(a) * d;
        const z = cz + Math.sin(a) * d;
        return [x, v >= 1 ? 0 : hfn(x, z), z];
      }, { closedU: true });
      orient(g, [0, 1, 0]);
      const rust = new Color(11883308);
      const dust = new Color(14916190);
      const dark = new Color(8008992);
      const basalt = new Color(4139556);
      paint(
        g,
        (x, y, z) => {
          const big = noise3(x * 0.32 + 7, 0, z * 0.32, seed + 3);
          const fine = noise3(x * 2.2, y, z * 2.2, seed + 4);
          const d = Math.hypot(x - cx, z - cz);
          const a = Math.atan2(z - cz, x - cx);
          const sl = Math.hypot(hfn(x + 0.2, z) - hfn(x - 0.2, z), hfn(x, z + 0.2) - hfn(x, z - 0.2)) / 0.4;
          const col = rust.clone().lerp(dust, sstep(0.45, 0.7, big));
          const band = sstep(0.6, 0.95, Math.sin(z * 1.3 + x * 0.45 + 2 * noise3(x * 0.5, 1, z * 0.5, seed + 8)));
          col.lerp(dust.clone().multiplyScalar(1.1), 0.45 * band * sstep(Rc, Rc + 1.2, d));
          col.lerp(dark, 0.5 * clamp01((sl - 0.8) * 0.6));
          const ray = Math.pow(Math.max(0, Math.sin(a * 9 + 1.3 * noise3(Math.cos(a) * 2, 0, Math.sin(a) * 2, seed + 9) * 3)), 6);
          col.lerp(dark, 0.35 * ray * sstep(Rc * 0.95, Rc * 1.1, d) * sstep(Rc * 2.4, Rc * 1.3, d));
          const bas = sstep(0.74, 0.86, noise3(x * 0.9 + 3, 5, z * 0.9, seed + 11));
          col.lerp(basalt.clone().lerp(rust, 0.35), 0.5 * bas);
          if (d < Rc * 0.55) col.lerp(dark, 0.25);
          col.lerp(dust, 0.5 * sstep(0.3, 0, Math.abs(d - Rc * 1.02)));
          return col.multiplyScalar(0.92 + 0.12 * fine);
        }
      );
      b.add(g, "vc.matte");
      const rnd = c.rnd;
      const rockLook = M(7221790, "flat");
      const basaltRock = M(3811106, "flat");
      for (let i = 0; i < 16; i++) {
        const a = rnd() * TAU;
        const d = 1 + rnd() * 3.6;
        const x = cx + Math.cos(a) * d;
        const z = cz + Math.sin(a) * d;
        if (d > 4.2) continue;
        rockBlob(b.at({ p: [x, hfn(x, z) - 0.04, z], r: [0, rnd() * 3, 0] }), { r: 0.08 + rnd() * 0.2, look: i % 3 ? rockLook : basaltRock, seed: i + 2 });
      }
      for (const [x, z, r] of [
        [-2.6, -0.8, 0.45],
        [3.1, -1.6, 0.36],
        [1.2, 2.6, 0.5],
        [-1, -3.2, 0.34],
        [3.7, 0.9, 0.4],
        [-3.5, 0.6, 0.32]
      ]) {
        rockBlob(b.at({ p: [x, hfn(x, z) - r * 0.25, z], r: [0, x * 2, 0] }), { r, look: x > 0 ? basaltRock : rockLook, seed: Math.round(x * 10 + z), flat: 0.6 });
      }
      const sites = [
        [cx, cz],
        [-3.2, 2.6],
        [3.4, 3],
        [-2.8, -3.4]
      ];
      const hexes = [5236479, 10476799, 6287584, 8374527];
      sites.forEach(([x, z], i) => {
        const y = hfn(x, z);
        const cl = b.at({ p: [x, y - 0.03, z] });
        rockBlob(cl, { r: 0.2, look: basaltRock, seed: 30 + i, flat: 0.4 });
        const gem = glowMat(hexes[i], "gem", 0.9);
        const edge = glowMat(hexes[(i + 1) % 4], "glow", 1.6);
        const n = 3 + i % 3;
        for (let k = 0; k < n; k++) {
          const a = k / n * TAU + rnd() * 0.6;
          const tilt = k === 0 ? 0.06 : 0.35 + rnd() * 0.25;
          const h = k === 0 ? 0.4 : 0.25 + rnd() * 0.1;
          const r = h * 0.2;
          const off = k ? 0.06 : 0;
          const tf = { p: [Math.cos(a) * off, 0.04, Math.sin(a) * off], r: [Math.sin(a) * tilt, 0, -Math.cos(a) * tilt] };
          cl.add(faceted(lathe([[0, 0], [r, 0.02], [r, h * 0.72], [0, h]], 6, 0)), k % 2 ? edge : gem, tf);
        }
        b.mark(`site${i}`, [x, y + 0.1, z]);
      });
      b.mark("surface", [cx, hfn(cx, cz), cz]);
    }
  },
  // ================================================================ P2
  campfire: {
    desc: "Campfire (0.9 m ring of mixed stones, glowing ember bed, half-charred log teepee with the flame inside it: nested yellow core / orange / translucent red-tipped outer layers, a plume through the open top and tongues between the logs) or a 2 m bonfire; lit state toggles the parts fire, embers, ashLit / ashOut; flicker state (time in s) animates the flame parts. Anchor top = flame top (cooking / fx point)",
    category: "nature",
    tags: ["campfire", "fire", "bonfire", "camp", "flame", "logs", "firepit", "cook", "marshmallow"],
    variants: ["campfire", "bonfire"],
    slots: { stone: "stone.light", stone2: "stone.dark", bark: "bark", wood: "wood.raw", flame: "glow.hot" },
    anchors: ["top"],
    heroScale: 1,
    states: {
      lit: {
        desc: "fire burning (flames + glowing ember bed) or out (grey ash, charred logs)",
        default: true,
        apply: (obj, v) => {
          const show = (n, on) => {
            const o = obj.getObjectByName(n);
            if (!o) return;
            o.visible = on;
            o.scale.setScalar(on ? 1 : 1e-4);
          };
          for (const n of ["fire", "embers", "ashLit", "logsLit"]) show(n, !!v);
          for (const n of ["ashOut", "logsOut"]) show(n, !v);
        }
      },
      flicker: {
        desc: "animation time in seconds: drive it every frame to make the flame layers and tongues flicker (scale + sway)",
        default: 0,
        range: [0, 1e6],
        apply: (obj, v) => {
          const t = Number(v);
          const fire = obj.getObjectByName("fire");
          if (!fire) return;
          fire.children.forEach((o, i) => {
            if (!o.name.startsWith("flame") && !o.name.startsWith("tongue")) return;
            const ph = i * 1.7;
            const s = 1 + 0.07 * Math.sin(t * 9.3 + ph) + 0.04 * Math.sin(t * 17.1 + ph * 2);
            o.scale.set(1 + 0.04 * Math.sin(t * 7.7 + ph), s, 1 + 0.04 * Math.cos(t * 8.3 + ph));
            o.rotation.y = 0.25 * Math.sin(t * 3.1 + ph);
          });
        }
      }
    },
    gallery: { out: { state: { lit: false } }, flicker: { state: { flicker: 0.35 } }, bonfire: { variant: "bonfire" }, "bonfire-out": { variant: "bonfire", state: { lit: false } } },
    build(c) {
      const b = c.b;
      const rnd = c.rnd;
      const big = c.variant === "bonfire";
      const k = big ? 2.3 : 1;
      const ringR = 0.42 * k;
      const nStones = big ? 30 : 11;
      const rS = big ? 0.13 : 0.1;
      for (let i = 0; i < nStones; i++) {
        const a = i / nStones * TAU + rnd() * 0.12;
        const r = rS * (0.6 + 0.7 * rnd());
        const rr = Math.min(ringR + (r - rS) * 0.4, ringR * 0.9 + r * 0.6);
        rockBlob(b.at({ p: [Math.cos(a) * rr, 0, Math.sin(a) * rr], r: [0, -a + rnd(), 0] }), {
          r,
          look: c.m(i % 3 ? "stone" : "stone2"),
          seed: i + 1,
          flat: 0.62 + rnd() * 0.2
        });
      }
      const ashH = (x, z, v) => 0.03 * k * (1 - v * v) + 5e-3 * noise3(x * 20, 0, z * 20, 3);
      const ashR = (a) => ringR * 0.92 * (1 + 0.05 * Math.sin(a * 5));
      const ashLit = mound(24, 4, ashR, ashH);
      tint(ashLit, (x, y, z) => 0.55 + 0.3 * noise3(x * 15, y * 15, z * 15, 9));
      b.part("ashLit").add(ashLit, ASH());
      const ashOut = mound(28, 6, ashR, (x, z, v) => 0.06 * k * (1 - v * v) ** 1.5 + 0.018 * k * (noise3(x * 9 / k, 0, z * 9 / k, 5) - 0.35) * (1 - v));
      tint(ashOut, (x, y, z) => {
        const n = noise3(x * 18, y * 18, z * 18, 11);
        const r = Math.hypot(x, z) / ringR;
        return (n > 0.62 ? 1.2 : n < 0.3 ? 0.6 : 0.95) * (0.7 + 0.3 * clamp01(r * 1.6));
      });
      b.part("ashOut").add(ashOut, M(10130830, "flat"));
      const rings = big ? [
        { n: 9, A: 1.75, lr: 0.085, rb: ringR * 0.62, a0: 0.3 },
        { n: 6, A: 1.25, lr: 0.07, rb: ringR * 0.36, a0: 0.8 }
      ] : [{ n: 5, A: 0.44, lr: 0.035, rb: ringR * 0.6, a0: 0.3 }];
      const { A, lr, rb } = rings[0];
      const nLogs = rings[0].n;
      const CHAR = M(1906708, "flat");
      const BURNT = M(3813417, "flat");
      const lit = b.part("logsLit");
      const out = b.part("logsOut");
      const em = b.part("embers");
      const coal = M(16730642, "glow");
      const hot = c.m("flame");
      for (const ring of rings) {
        const rTip = ring.lr * 2.1;
        for (let i = 0; i < ring.n; i++) {
          const a = i / ring.n * TAU + ring.a0;
          const base = [Math.cos(a) * ring.rb, ring.lr, Math.sin(a) * ring.rb];
          const tip = [Math.cos(a) * rTip, ring.A, Math.sin(a) * rTip];
          const len = dist(base, tip);
          const lo = { r: ring.lr, len, seed: c.seed + i * 3 + ring.n, bark: c.m("bark"), wood: CHAR, seg: 8 };
          logPiece(along(lit, base, tip), { ...lo, char: [0.38, 0.72] });
          logPiece(along(out, base, tip), { ...lo, seg: 7, bark: BURNT, wood: CHAR, char: [0.2, 0.6], ash: 0.6 });
          for (let j = 0; j < 3; j++) {
            const t = 0.42 + j * 0.11 + rnd() * 0.05;
            const sa = a + (rnd() - 0.5) * 1.4;
            const p = [base[0] + (tip[0] - base[0]) * t + Math.cos(sa) * ring.lr * 0.92, base[1] + (tip[1] - base[1]) * t, base[2] + (tip[2] - base[2]) * t + Math.sin(sa) * ring.lr * 0.92];
            em.add(ellipsoid(ring.lr * 0.32, ring.lr * 0.1, ring.lr * 0.16, 5, 3), j % 2 ? coal : hot, { p, r: [0, -sa, 0.3] });
          }
        }
      }
      const nCoal = big ? 46 : 20;
      for (let i = 0; i < nCoal; i++) {
        const a = rnd() * TAU;
        const v = Math.sqrt(rnd()) * 0.75;
        const d = v * ringR * 0.88;
        const x = Math.cos(a) * d;
        const z = Math.sin(a) * d;
        const sc = 0.034 * (big ? 1.6 : 1) * (0.6 + rnd() * 0.7);
        em.add(blob([sc, sc * 0.45, sc * 0.8], { seed: i + 4, amp: 0.25, detail: 0 }), i % 3 ? hot : coal, { p: [x, ashH(x, z, v) + sc * 0.1, z], r: [0, rnd() * 3, 0] });
      }
      const fire = b.part("fire", { p: [0, 0.02 * k, 0] });
      const fh = A * 1.85;
      const outerM = alphaMat(16738846, 0.82, 1.3);
      const tipM = alphaMat(14233626, 0.8, 1.2);
      const MID = M(16751134, "glow");
      const CORE = M(16769098, "glow");
      const RAD = big ? 9 : 10;
      const lobe = (x, z, h, r, bend, dir, seed) => {
        const N = 11;
        const pts = [];
        for (let j = 0; j <= N; j++) {
          const t = j / N;
          pts.push([j === N ? 0 : r * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.5)), 0.85) * (1 - 0.15 * t), t * h]);
        }
        const deform = (g) => {
          const q = g.getAttribute("position");
          for (let i = 0; i < q.count; i++) {
            const px = q.getX(i);
            const py = q.getY(i);
            const pz = q.getZ(i);
            const t = py / h;
            const ang = Math.atan2(pz, px);
            const m = 1 + sstep(0.3, 0.75, t) * 0.3 * Math.sin(ang * 3 + t * 6 + seed);
            const sw = bend * t * t;
            const wig = 0.18 * r * Math.sin(t * 7 + seed) * t;
            q.setXYZ(i, x + px * m + Math.cos(dir) * sw + wig, py, z + pz * m + Math.sin(dir) * sw);
          }
          g.computeVertexNormals();
          return g;
        };
        const cut = 7;
        return [deform(lathe(pts.slice(0, cut + 1), RAD, 0)), deform(lathe(pts.slice(cut), RAD, 0))];
      };
      const layer = (name, body, tip, list) => {
        const f = fire.part(name);
        list.forEach(([d, a, h, r, bend, dir], i) => {
          const [lo, hi] = lobe(Math.cos(a) * d, Math.sin(a) * d, h, r, bend, dir, i * 2.3 + h * 10);
          f.add(lo, body);
          f.add(hi, tip);
        });
      };
      const ga = (i) => (i + 0.5) / nLogs * TAU + rings[0].a0;
      const outerList = [
        [rb * 0.05, 0, fh * 0.9, rb * 0.55, rb * 0.14, 0.7],
        [rb * 0.16, 2.3, fh * 0.74, rb * 0.42, rb * 0.42, 2.3],
        [rb * 0.16, 4.4, fh * 0.68, rb * 0.42, rb * 0.42, 4.4]
      ];
      const nAround = big ? 6 : 4;
      for (let i = 0; i < nAround; i++) {
        const a = i / nAround * TAU + 0.4;
        outerList.push([rb * 0.42, a, A * (0.95 + 0.3 * (i * 5 % 3) / 2), rb * 0.32, rb * 0.25, a + 2.6]);
      }
      layer("flameOuter", outerM, tipM, outerList);
      const midList = [[0, 0, fh * 0.78, rb * 0.36, rb * 0.1, 2]];
      for (let i = 0; i < 3; i++) midList.push([rb * 0.3, i / 3 * TAU + 1.1, A * (0.75 + 0.15 * i), rb * 0.24, rb * 0.18, i / 3 * TAU + 4]);
      layer("flameMid", MID, outerM, midList);
      layer("flameCore", CORE, MID, [
        [0, 0, fh * 0.55, rb * 0.26, rb * 0.08, 3.5],
        [rb * 0.2, 2.2, A * 0.6, rb * 0.17, rb * 0.1, 5],
        [rb * 0.2, 4.6, A * 0.5, rb * 0.16, rb * 0.1, 1]
      ]);
      for (let i = 0; i < nLogs; i += big ? 1 : 2) {
        const a = ga(i);
        const d = rb * 0.62;
        const h = A * (0.42 + 0.18 * (i * 7 % 3) / 2);
        const r = Math.min(lr * 1.5, rb * 0.62 * Math.sin(Math.PI / nLogs));
        const t = fire.part(`tongue${i}`, { p: [Math.cos(a) * d, 0, Math.sin(a) * d] });
        const [lo, hi] = lobe(0, 0, h, r, h * 0.25, a, i * 1.9);
        t.add(lo, MID);
        t.add(hi, tipM);
      }
      b.mark("top", [0, 0.02 * k + fh, 0]);
    }
  },
  grass: {
    desc: "Grass: 1.2 m patch (thin turf feathered into the ground, three blade tones shading from dark roots to sunlit tips, denser short tufts fraying the edge, a few wildflowers) or a single 30 cm tuft with grass seed spikes and two daisies",
    category: "nature",
    tags: ["grass", "tuft", "lawn", "meadow", "turf", "weeds", "park", "garden"],
    variants: ["patch", "tuft"],
    slots: { blade: "foliage.leaf", ground: "grass", flower: "foliage.flower", centre: "paint.accent", seed: "foliage.dry" },
    heroScale: 1,
    gallery: { tuft: { variant: "tuft" } },
    build(c) {
      const b = c.b;
      const seed = c.seed;
      const rnd = c.rnd;
      const own = c.overridden("blade");
      const bladeLook = own ? c.slot("blade") : "vc.leaf";
      const base = own ? 7371360 : 2904608;
      const tip = own ? 16777215 : 13227114;
      if (c.variant === "tuft") {
        const sc = tokenColor("soil");
        const smR = (a) => 0.075 * (1 + 0.2 * Math.sin(a * 3) + 0.1 * Math.sin(a * 7));
        const sm = mound(12, 2, smR, (_x, _z, v) => 0.022 * (1 - v * v));
        paint(sm, (x, y, z) => sc.clone().multiplyScalar(0.8 + 0.3 * noise3(x * 40, y * 40, z * 40, seed)));
        b.add(sm, "vc.flat");
        const smBase = moundBase(12, smR);
        paint(smBase, () => sc.clone().multiplyScalar(0.7));
        b.add(smBase, "vc.flat");
        blades(b, { n: 40, h: 0.3, r: 0.05, w: 0.016, look: bladeLook, seed, curl: 0.7, spread: 0.45, base, tip, segU: 5 });
        const sd = c.m("seed");
        for (let i = 0; i < 4; i++) {
          const a = i / 4 * TAU + rnd() * 0.8;
          const lean = 0.12 + rnd() * 0.12;
          const h = 0.34 + rnd() * 0.08;
          const top = [Math.cos(a) * h * lean, h, Math.sin(a) * h * lean];
          b.add(rod([0, 0.01, 0], top, 22e-4, 16e-4, 4), sd);
          const dir = [top[0] / h, 1, top[2] / h];
          for (let k = 0; k < 7; k++) {
            const t = k * 0.011;
            const s = k % 2 ? 1 : -1;
            b.add(ellipsoid(45e-4, 0.011, 35e-4, 5, 4), sd, {
              p: [top[0] + dir[0] * t + s * 3e-3 * Math.sin(a), top[1] + t, top[2] + dir[2] * t - s * 3e-3 * Math.cos(a)],
              r: [s * 0.35 * Math.cos(a), 0, s * 0.35 * Math.sin(a)]
            });
          }
        }
        for (const [a, h] of [
          [1, 0.24],
          [3.9, 0.2]
        ]) {
          const top = [Math.cos(a) * 0.05, h, Math.sin(a) * 0.05];
          b.add(rod([Math.cos(a) * 0.01, 0.01, Math.sin(a) * 0.01], top, 2e-3, 18e-4, 4), M(4880940, "leaf"));
          foliage(b.at({ p: top }), { type: "petalRing", r: 0.016, look: doubleSided("paint.white"), count: 10, anchor: false });
          b.add(sphere(6e-3, 6, 4), c.m("centre", 15909424), { p: [top[0], top[1] + 4e-3, top[2]] });
        }
        return;
      }
      const R = 0.6;
      const Ra = (a) => R * (1 + 0.2 * (noise3(Math.cos(a) * 1.5 + 3, 0, Math.sin(a) * 1.5 + 3, seed) - 0.5) * 2 + 0.06 * Math.sin(a * 11 + seed) + 0.04 * Math.sin(a * 23 + seed * 2));
      const hb = (x, z, v) => 0.022 * Math.pow(1 - v * v, 2) + 5e-3 * (noise3(x * 8, 0, z * 8, seed) - 0.5) * (1 - v);
      const ground = sink(mound(64, 6, Ra, hb), 4e-3);
      const gc = c.overridden("ground") ? new Color(c.m("ground").color) : tokenColor("grass");
      const soil = tokenColor("soil");
      paint(ground, (x, y, z) => {
        const a = Math.atan2(z, x);
        const v = Math.hypot(x, z) / Ra(a);
        const n = noise3(x * 6, y, z * 6, seed + 2);
        const centre = gc.clone().lerp(soil, 0.25).multiplyScalar(0.6 + 0.18 * n);
        const rim = gc.clone().lerp(soil, 0.45).multiplyScalar(0.8 + 0.12 * n);
        return centre.lerp(gc.clone().multiplyScalar(0.92 + 0.1 * n), sstep(0.45, 0.8, v)).lerp(rim, sstep(0.82, 1, v));
      });
      b.add(ground, "vc.flat");
      const tones = own ? [[base, tip]] : [
        [2904608, 13227114],
        [4020760, 14209120],
        [2050608, 9421930]
      ];
      const tuft = (x, z, i, h, n) => {
        const a = Math.atan2(z, x);
        const v = Math.min(1, Math.hypot(x, z) / Ra(a));
        const [tb, tt] = tones[i % tones.length];
        blades(b.at({ p: [x, hb(x, z, v) - 4e-3, z] }), { n, h, r: 0.045, w: 0.014, look: bladeLook, seed: seed + i * 17, curl: 0.6, spread: 0.45, base: tb, tip: tt });
      };
      let ti = 0;
      for (let i = 0; i < 36; i++) {
        const a = rnd() * TAU;
        const d = Math.sqrt(rnd()) * R * 0.7;
        tuft(Math.cos(a) * d, Math.sin(a) * d, ti++, 0.13 + rnd() * 0.1, 12);
      }
      for (let i = 0; i < 30; i++) {
        const a = i / 30 * TAU + rnd() * 0.2;
        const d = Ra(a) * (0.72 + rnd() * 0.34);
        tuft(Math.cos(a) * d, Math.sin(a) * d, ti++, 0.06 + rnd() * 0.08, 7);
      }
      for (let i = 0; i < 7; i++) {
        const a = rnd() * TAU;
        const d = Math.sqrt(rnd()) * R * 0.75;
        const x = Math.cos(a) * d;
        const z = Math.sin(a) * d;
        const y0 = hb(x, z, d / R) - 4e-3;
        const h = 0.25 + rnd() * 0.08;
        b.add(rod([x, y0, z], [x, y0 + h, z], 3e-3, 24e-4, 4), M(4880940, "leaf"));
        foliage(b.at({ p: [x, y0 + h, z] }), { type: "petalRing", r: 0.042, look: doubleSided(c.slot("flower")), count: 7, anchor: false });
        b.add(sphere(0.01, 8, 5), c.m("centre"), { p: [x, y0 + h + 5e-3, z] });
      }
    }
  },
  pondPlants: {
    desc: "Pond plants: reed / rush clump (1.3 m) of flat sword blades on a low mud mound, floating lily pads (edges curl up, reddish rims) with a water-lily flower and bud, or a cattail clump with fat brown seed heads",
    category: "nature",
    tags: ["reeds", "rushes", "lily pad", "water lily", "cattail", "bulrush", "pond", "marsh", "wetland"],
    variants: ["reeds", "lily", "cattail"],
    slots: { leaf: "foliage.leaf", pad: "foliage.dark", flower: "foliage.flower", centre: "paint.accent", head: "leather", mud: "soil" },
    heroScale: 1,
    gallery: { lily: { variant: "lily" }, cattail: { variant: "cattail" } },
    build(c) {
      const b = c.b;
      const seed = c.seed;
      const rnd = c.rnd;
      const v = c.variant;
      if (v === "lily") {
        const pads = [
          [0, 0, 0.15],
          [0.245, 0.093, 0.11],
          [-0.22, 0.18, 0.12],
          [-0.08, -0.26, 0.13],
          [0.2, -0.22, 0.09]
        ];
        const padM = doubleSided(c.slot("pad"));
        pads.forEach(([x, z, r], i) => {
          const notch = 0.18;
          const g = surface(22, 4, (u, vv) => {
            const a = notch + u * (TAU - 2 * notch);
            const rr = r * vv * (1 + 0.03 * Math.sin(a * 5));
            return [Math.cos(a) * rr, 15e-4 + 0.022 * Math.pow(vv, 5), Math.sin(a) * rr];
          });
          orient(g, [0, 1, 0]);
          tint(g, (px, py, pz) => {
            const k = 0.8 + 0.2 * Math.abs(Math.sin(Math.atan2(pz, px) * 7));
            return py > 95e-4 ? [k * 0.7, k * 0.5, k * 0.45] : k;
          });
          b.add(faceted(g), padM, { p: [x, 0, z], r: [0, i * 1.7 + rnd(), 0] });
        });
        const fl = b.at({ p: [0.02, 6e-3, 0] });
        const pm = doubleSided(c.slot("flower"));
        for (let ring = 0; ring < 2; ring++) {
          const n = ring ? 7 : 9;
          for (let i = 0; i < n; i++) {
            const g = petal(0.06 - ring * 0.012, 0.028, { cup: 0.6, curl: 0.2, segU: 4, segV: 2 });
            g.deleteAttribute("color");
            g.rotateX(-Math.PI / 2 + 0.5 + ring * 0.45);
            g.rotateY(i / n * TAU + ring * 0.3);
            fl.add(faceted(g), pm, { p: [0, ring * 8e-3, 0] });
          }
        }
        fl.add(sphere(0.013, 8, 6), c.m("centre"), { p: [0, 0.018, 0] });
        b.add(faceted(lathe([[0, 0], [0.018, 0.012], [0.016, 0.04], [0, 0.06]], 7, 0)), c.m("flower"), { p: [-0.16, 0, -0.05] });
        return;
      }
      const mudG = mound(24, 4, (a) => 0.26 * (1 + 0.14 * Math.sin(a * 3) + 0.06 * Math.sin(a * 8 + 1)), (x, z, vv) => 0.032 * (1 - vv * vv) + 6e-3 * noise3(x * 20, 0, z * 20, seed));
      const mc = c.overridden("mud") ? new Color(c.m("mud").color) : tokenColor("soil");
      paint(mudG, (x, y, z) => {
        const n = noise3(x * 9, y * 9, z * 9, seed + 5);
        return mc.clone().lerp(new Color(9073752), 0.3).multiplyScalar(n < 0.4 ? 0.85 : n > 0.66 ? 1.45 : 1.15 + 0.1 * n);
      });
      b.add(mudG, "vc.flat");
      if (v === "reeds") {
        for (let i = 0; i < 21; i++) {
          const a = rnd() * TAU;
          const d = Math.sqrt(rnd()) * 0.12;
          const h = 0.9 + rnd() * 0.45;
          const lean = 0.05 + rnd() * 0.12;
          const p0 = [Math.cos(a) * d, 0.015, Math.sin(a) * d];
          const p2 = [p0[0] + Math.cos(a) * h * lean * 2, h, p0[2] + Math.sin(a) * h * lean * 2];
          const p1 = [p0[0] + Math.cos(a) * h * lean * 0.6, h * 0.5, p0[2] + Math.sin(a) * h * lean * 0.6];
          const g = sweep([p0, p1, p2], (t) => [0.011 * (1 - t * 0.92), 2e-3 * (1 - t * 0.6)], { seg: 6, radial: 4, caps: false, roll: rnd() * TAU });
          tint(g, (_x, y) => 0.7 + 0.4 * Math.min(1, y / 0.9));
          b.add(faceted(g), c.m("leaf"));
        }
        return;
      }
      blades(b.at({ p: [0, 0.03, 0] }), { n: 22, h: 1, r: 0.1, w: 0.03, look: c.slot("leaf"), seed, curl: 0.35, spread: 0.2 });
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * TAU + rnd();
        const d = 0.04 + rnd() * 0.07;
        const h = 1 + rnd() * 0.35;
        const x = Math.cos(a) * d;
        const z = Math.sin(a) * d;
        const tx = x * 1.6;
        const tz = z * 1.6;
        b.add(rod([x, 0.03, z], [tx, h, tz], 6e-3, 4e-3, 5), c.m("leaf"));
        const hb = along(b, [tx, h - 0.2, tz], [tx * 1.02, h, tz * 1.02]);
        hb.add(faceted(lathe([[0, -6e-3], [0.014, 0], [0.02, 0.02], [0.021, 0.08], [0.019, 0.145], [0.01, 0.162], [0, 0.166]], 9, 0)), c.m("head"), { p: [0, 0, 0] });
        b.add(rod([tx, h, tz], [tx * 1.03, h + 0.12, tz * 1.03], 3e-3, 15e-4, 4), c.m("leaf"));
      }
    }
  },
  coral: {
    desc: "Coral on a reef rock, 30-50 cm: branching staghorn, brain coral dome with meandering grooves, lacy sea-fan lattice, or a cluster of tube sponges; colour variants pink (staghorn), orange (tube sponges), teal (sea fan) for aquarium breakup",
    category: "nature",
    tags: ["coral", "reef", "aquarium", "ocean", "underwater", "sea fan", "sponge", "brain coral"],
    variants: ["branching", "brain", "fan", "tube", "pink", "orange", "teal"],
    slots: { coral: "food.strawberry", rock: "stone.dark" },
    budget: "medium",
    heroScale: 1,
    gallery: { brain: { variant: "brain" }, fan: { variant: "fan" }, tube: { variant: "tube" }, pink: { variant: "pink" }, orange: { variant: "orange" }, teal: { variant: "teal" } },
    build(c) {
      const b = c.b;
      const seed = c.seed;
      const rnd = c.rnd;
      const v = c.variant === "pink" ? "branching" : c.variant === "orange" ? "tube" : c.variant === "teal" ? "fan" : c.variant;
      const hue = (def) => c.m("coral", c.variant === "pink" ? 15892404 : c.variant === "orange" ? 16091194 : c.variant === "teal" ? 3127462 : def);
      const rockR = v === "brain" ? 0.2 : v === "branching" ? 0.15 : v === "fan" ? 0.17 : 0.14;
      const flat = 0.4;
      rockBlob(b, { r: rockR, look: c.m("rock"), seed: seed % 50, flat });
      const top = rockR * flat * 1.45;
      if (v === "branching") {
        const col2 = hue(15894379);
        const grow = (p, d, len, r, depth) => {
          const tip = [p[0] + d[0] * len, p[1] + d[1] * len, p[2] + d[2] * len];
          const mid = [(p[0] + tip[0]) / 2 + (rnd() - 0.5) * len * 0.2, (p[1] + tip[1]) / 2, (p[2] + tip[2]) / 2 + (rnd() - 0.5) * len * 0.2];
          const end = depth <= 0 ? 0.42 : 0.78;
          const g = sweep([p, mid, tip], (t) => r * (1 - t * (1 - end)), { seg: 5, radial: 7, caps: [false, "round"] });
          const y0 = p[1];
          const y1 = tip[1];
          tint(g, (_x, y) => {
            const t = clamp01((y - y0) / Math.max(1e-4, y1 - y0));
            return depth <= 0 ? 0.8 + 0.5 * t * t : 0.72 + 0.18 * t;
          });
          b.add(g, col2);
          if (depth <= 0) return;
          const n = 2 + (rnd() < 0.35 ? 1 : 0);
          for (let i = 0; i < n; i++) {
            const a = i / n * TAU + rnd() * 1.4;
            const spread = 0.4 + rnd() * 0.35;
            const nd = [d[0] + Math.cos(a) * spread, d[1] + 0.1, d[2] + Math.sin(a) * spread];
            const l = Math.hypot(...nd);
            grow(tip, [nd[0] / l, nd[1] / l, nd[2] / l], len * (0.7 + rnd() * 0.2), r * 0.72, depth - 1);
          }
        };
        b.add(blob([rockR * 0.72, 0.03, rockR * 0.66], { seed: seed + 3, amp: 0.25, detail: 2, smoothDeg: 60 }), col2, { p: [0, top - 0.012, 0] });
        const nT = 6;
        for (let i = 0; i < nT; i++) {
          const a = i / nT * TAU + rnd() * 0.6;
          const d = i === 0 ? 0 : rockR * (0.25 + rnd() * 0.3);
          const lean = i === 0 ? 0.1 : 0.35 + rnd() * 0.35;
          const dir = [Math.cos(a) * lean, 1, Math.sin(a) * lean];
          const l = Math.hypot(...dir);
          grow([Math.cos(a) * d, top - 5e-3, Math.sin(a) * d], [dir[0] / l, dir[1] / l, dir[2] / l], i === 0 ? 0.13 : 0.08 + rnd() * 0.05, 0.022, i === 0 ? 2 : 1 + (rnd() < 0.5 ? 1 : 0));
        }
        return;
      }
      if (v === "brain") {
        const R = 0.17;
        const Ry = R * 0.72;
        const field3 = (x, y, z) => (x * 0.8 + z * 0.6 + y * 0.3) * 17 + noise3(x * 4 + 1, y * 4, z * 4, seed) * 6 + noise3(x * 9, y * 9 + 3, z * 9, seed + 4) * 1.2;
        const ridgeK = (x, y, z) => sstep(0.15, 0.85, 0.5 + 0.5 * Math.cos(field3(x, y, z) * TAU));
        const dome = surface(
          104,
          30,
          (u, vv) => {
            const th = u * TAU;
            const ph = vv * (Math.PI / 2 + 0.12) - 0.12;
            const x0 = Math.cos(th) * Math.cos(ph) * R;
            const y0 = Math.sin(ph) * Ry;
            const z0 = Math.cos(ph) * Math.sin(th) * R;
            if (vv >= 1) return [0, Ry + 4e-3, 0];
            const k = ridgeK(x0, y0, z0);
            const d = 0.011 * (k - 0.5) * sstep(-0.02, 0.03, y0);
            const nl = Math.hypot(x0 / (R * R), y0 / (Ry * Ry), z0 / (R * R));
            return [x0 + d * x0 / (R * R) / nl, y0 + d * y0 / (Ry * Ry) / nl, z0 + d * z0 / (R * R) / nl];
          },
          { closedU: true }
        );
        orient(dome, [0, 1, 0]);
        const f = dome;
        tint(f, (x, y, z) => {
          const k = ridgeK(x, y, z);
          const g = 0.5 + 0.56 * k + 0.25 * (1 - sstep(-0.01, 0.04, y)) * (1 - k);
          return [g * 1, g * 0.95, g * 0.82];
        });
        b.add(f, c.m("coral", 13998652), { p: [0, top - 0.014, 0] });
        const rU = R * Math.cos(0.12);
        const under = surface(104, 1, (u, vv) => [Math.cos(u * TAU) * rU * vv, Math.sin(-0.12) * Ry, Math.sin(u * TAU) * rU * vv], { closedU: true });
        b.add(orient(under, [0, -1, 0]), c.m("coral", 13998652), { p: [0, top - 0.014, 0] });
        return;
      }
      if (v === "fan") {
        const col2 = hue(10181065);
        const Hf = 0.4;
        const Wf = 0.2;
        const y0 = top + 0.035;
        const P = (x, y) => [x, y0 + y, 0.18 * (x * x) / Wf + 0.012 * Math.sin(x * 23 + y * 11)];
        const edge = (a) => (0.82 + 0.18 * noise3(a * 2.2, 0, 0, seed + 2)) * (1 - 0.12 * Math.cos(a * 2));
        const tips = [];
        const segs = [];
        const branch = (s) => {
          const L = 0.07 + rnd() * 0.04;
          let x1 = s.x + Math.sin(s.a) * L;
          let y1 = s.y + Math.cos(s.a) * L;
          const lim = edge(s.a);
          const q = Math.hypot(x1 / Wf, y1 / Hf);
          const done = q >= lim || s.d >= 4;
          if (q > lim) {
            x1 *= lim / q;
            y1 *= lim / q;
          }
          segs.push([s.x, s.y, x1, y1, s.r]);
          if (done) return;
          const forks = s.d < 3 ? 2 : 1;
          for (let i = 0; i < forks; i++) {
            const da = forks === 1 ? (rnd() - 0.5) * 0.2 : (i ? 1 : -1) * (0.22 + rnd() * 0.18);
            branch({ x: x1, y: y1, a: s.a * 1.05 + da, r: s.r * 0.78, d: s.d + 1 });
          }
        };
        for (const a of [-0.75, -0.25, 0.22, 0.7]) branch({ x: 0, y: 0.02, a: a + (rnd() - 0.5) * 0.15, r: 65e-4, d: 1 });
        for (const [xa, ya, xb, yb, r] of segs) {
          const mid = P((xa + xb) / 2 + (rnd() - 0.5) * 0.01, (ya + yb) / 2);
          b.add(sweep([P(xa, ya), mid, P(xb, yb)], (t) => Math.max(22e-4, r * (1 - 0.2 * t)), { seg: 2, radial: 5, caps: [false, true] }), col2);
        }
        const nodes = segs.map(([, , xb, yb]) => [xb, yb]);
        for (let tries = 0; tries < 1400 && nodes.length < 130; tries++) {
          const x = (rnd() * 2 - 1) * Wf;
          const y = 0.05 + rnd() * Hf;
          const q = Math.hypot(x / Wf, y / Hf);
          if (q > edge(Math.atan2(x, y)) * 0.98) continue;
          if (nodes.some(([nx, ny]) => Math.hypot(nx - x, ny - y) < 0.026)) continue;
          nodes.push([x, y]);
        }
        const seen = /* @__PURE__ */ new Set();
        for (let i = 0; i < nodes.length; i++) {
          const [xa, ya] = nodes[i];
          const near = nodes.map((p, j) => [j, Math.hypot(p[0] - xa, p[1] - ya)]).filter(([j, d]) => j !== i && d < 0.06).sort((m, n) => m[1] - n[1]).slice(0, 3);
          for (const [j] of near) {
            const key = i < j ? `${i}|${j}` : `${j}|${i}`;
            if (seen.has(key)) continue;
            seen.add(key);
            const [xb, yb] = nodes[j];
            const mx = (xa + xb) / 2 + (rnd() - 0.5) * 8e-3;
            const my = (ya + yb) / 2 + (rnd() - 0.5) * 8e-3;
            b.add(sweep([P(xa, ya), P(mx, my), P(xb, yb)], 21e-4, { seg: 2, radial: 3, caps: true }), col2);
          }
        }
        b.add(sweep([[0, top - 0.03, 0], [0, top + 0.01, 2e-3], P(0, 0.025)], (t) => 0.016 * (1 - t * 0.45), { seg: 4, radial: 8, caps: [false, "round"] }), col2);
        b.add(blob([0.04, 0.012, 0.034], { seed: seed + 5, amp: 0.3, detail: 1, smoothDeg: 50 }), col2, { p: [0, top - 4e-3, 0] });
        return;
      }
      const col = hue(9069270);
      for (let i = 0; i < 7; i++) {
        const a = i / 7 * TAU + rnd() * 0.4;
        const d = i === 0 ? 0 : 0.06 + rnd() * 0.03;
        const h = i === 0 ? 0.3 : 0.14 + rnd() * 0.14;
        const r = 0.024 + rnd() * 0.012;
        const lipA = r * (0.15 + rnd() * 0.25);
        const ph = rnd() * TAU;
        const bend = (rnd() - 0.5) * h * 0.25;
        const g = lathe([[0, 0], [r * 0.7, 0], [r * 0.95, h * 0.25], [r * 0.9, h * 0.6], [r * 1.12, h * 0.92], [r * 1.28, h], [r * 1.05, h * 1.01], [r * 0.78, h * 0.94], [r * 0.62, h * 0.55], [r * 0.5, h * 0.4], [0, h * 0.38]], 16, 70);
        const q = g.getAttribute("position");
        for (let j = 0; j < q.count; j++) {
          const x = q.getX(j);
          const y = q.getY(j);
          const z = q.getZ(j);
          const t = y / h;
          const an = Math.atan2(z, x);
          const wob = 1 + 0.08 * Math.sin(an * 3 + ph + t * 4);
          const lip = t > 0.85 ? lipA * Math.sin(an * 2 + ph) * sstep(0.85, 1, t) : 0;
          q.setXYZ(j, x * wob + bend * t * t, y + lip, z * wob);
        }
        g.computeVertexNormals();
        tint(g, (x, y, z) => Math.hypot(x - bend * (y / h) ** 2, z) < r * 0.8 && y > h * 0.3 && y < h * 0.97 ? 0.5 : 0.82 + 0.2 * (y / h));
        b.add(g, col, { p: [Math.cos(a) * d, top - 0.03, Math.sin(a) * d], r: [Math.sin(a) * d * 3, 0, -Math.cos(a) * d * 3] });
      }
    }
  },
  seaweed: {
    desc: "Kelp seaweed, 1.3 m: broad (8-9 cm) ruffle-edged ribbon fronds shading from olive at the base to bright yellow-green tips, clusters of 7 mm gas bulbs, layered tall and short strands rooted in a 25 cm holdfast rock",
    category: "nature",
    tags: ["seaweed", "kelp", "aquarium", "ocean", "underwater", "reef", "beach"],
    slots: { frond: "foliage.dark", bladder: "foliage.dry", rock: "stone.dark" },
    heroScale: 1,
    build(c) {
      const b = c.b;
      const rnd = c.rnd;
      rockBlob(b, { r: 0.25, look: c.m("rock"), seed: c.seed % 40, flat: 0.45 });
      const y0 = 0.25 * 0.45 * 1.45;
      const own = c.overridden("frond");
      const frond = own ? doubleSided(c.slot("frond")) : doubleSided("vc.leaf");
      const cBase = new Color(own ? 13684944 : 5926438);
      const cMid = new Color(own ? 16777215 : 9412658);
      const cTip = new Color(own ? 16777215 : 14213232);
      const bladder = c.m("bladder", 13218378);
      const strands = 10;
      for (let i = 0; i < strands; i++) {
        const short = i >= 7;
        const a = i / strands * TAU * 1.7 + rnd() * 0.5;
        const h = short ? 0.4 + rnd() * 0.2 : 0.85 + rnd() * 0.35;
        const ph = rnd() * TAU;
        const W = short ? 0.075 : 0.085 + rnd() * 0.015;
        const twist = (short ? 0.8 : 1.4) * (rnd() > 0.5 ? 1 : -1);
        const d0 = 0.02 + rnd() * 0.05;
        const yb = y0 - 0.06;
        const centre = (t) => {
          const sway = 0.07 * Math.sin(t * 4.5 + ph) + t * (short ? 0.18 : 0.14);
          return [Math.cos(a) * (d0 + sway), yb + (h + 0.06) * t, Math.sin(a) * (d0 + sway)];
        };
        const g = surface(4, 44, (u, v) => {
          const p = centre(v);
          const w = W * (0.18 + 0.82 * Math.pow(Math.sin(Math.PI * Math.min(1, v * 1.05 + 0.04)), 0.55)) * (0.95 + 0.05 * Math.sin(v * 40));
          const ang = a + Math.PI / 2 + twist * v;
          const s = (u - 0.5) * w;
          const e = Math.pow(Math.abs(u - 0.5) * 2, 2);
          const ruf = e * w * 0.22 * Math.sin(v * 70 + i + (u > 0.5 ? 1.3 : 0)) * sstep(0.05, 0.2, v);
          return [p[0] + Math.cos(ang) * s - Math.sin(ang) * ruf, p[1], p[2] + Math.sin(ang) * s + Math.cos(ang) * ruf];
        });
        paint(g, (_x, y) => {
          const t = clamp01((y - y0) / h);
          return t < 0.5 ? cBase.clone().lerp(cMid, t / 0.5) : cMid.clone().lerp(cTip, Math.pow((t - 0.5) / 0.5, 0.9));
        });
        b.add(faceted(g), frond);
        const nb = short ? 2 : 4;
        for (let k = 0; k < nb; k++) {
          const p = centre(0.12 + k * 0.09);
          const ang = a + Math.PI / 2 + twist * (0.12 + k * 0.09);
          for (const s of [-1, 1]) {
            const r = 6e-3 + (i + k) % 3 * 1e-3;
            b.add(sphere(r, 6, 4), bladder, { p: [p[0] + Math.cos(ang) * s * 0.012, p[1] + s * 0.012, p[2] + Math.sin(ang) * s * 0.012], s: [1, 1.25, 1] });
          }
        }
      }
    }
  },
  mushroom: {
    desc: "Mushrooms: red-and-white fly agaric toadstool (15 cm), a clump of four honey fungi on moss, or a fat brown bolete",
    category: "nature",
    tags: ["mushroom", "toadstool", "fungus", "forest", "fairy", "woodland", "forage"],
    variants: ["toadstool", "cluster", "bolete"],
    slots: { cap: "food.apple", stem: "food.vanilla", gill: "paper.white", spots: "paint.white", moss: "foliage.dark" },
    heroScale: 2,
    gallery: { cluster: { variant: "cluster" }, bolete: { variant: "bolete" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      if (v === "toadstool") {
        shroom(b, { stemR: 0.014, stemH: 0.12, capR: 0.062, capH: 0.042, cap: c.m("cap"), stem: c.m("stem"), gill: c.m("gill"), ring: true, spots: c.m("spots"), seed: c.seed, bulb: 1.5, flat: 0.3 });
        return;
      }
      if (v === "bolete") {
        shroom(b, { stemR: 0.026, stemH: 0.085, capR: 0.07, capH: 0.045, cap: c.m("cap", "food.chocolate"), stem: c.m("stem"), gill: M(15323772, "matte"), seed: c.seed, bulb: 1.45, flat: 0.1, pores: true });
        return;
      }
      const matR = (a) => 0.12 * (1 + 0.14 * Math.sin(a * 3) + 0.06 * Math.sin(a * 7));
      const mat = mound(18, 4, matR, (x, z, vv) => 0.022 * (1 - vv * vv) + 4e-3 * noise3(x * 40, 0, z * 40, 2));
      const moss = new Color(c.m("moss").color);
      const hsl = { h: 0, s: 0, l: 0 };
      moss.getHSL(hsl);
      moss.setHSL(hsl.h, hsl.s * 0.75, hsl.l * 1.1);
      const soilC = tokenColor("soil");
      paint(mat, (x, y, z) => {
        const n = noise3(x * 35, y * 35, z * 35, c.seed + 6);
        const v2 = Math.hypot(x, z) / 0.12;
        return moss.clone().lerp(soilC, sstep(0.55, 0.7, n) * 0.85 + sstep(0.75, 1, v2) * 0.5).multiplyScalar(0.85 + 0.25 * noise3(x * 90, 0, z * 90, 3));
      });
      b.add(mat, "vc.flat");
      const base = moundBase(18, matR);
      paint(base, () => soilC.clone().multiplyScalar(0.8));
      b.add(base, "vc.flat");
      const spec = [
        [0, 0, 0.1, 0.035, 0],
        [0.045, 0.02, 0.075, 0.028, -0.2],
        [-0.035, 0.035, 0.065, 0.025, 0.25],
        [0.015, -0.062, 0.05, 0.02, 0.2]
      ];
      for (const [x, z, h, r, tilt] of spec) {
        shroom(b.at({ p: [x, 0.015, z], r: [tilt * 0.5, 0, tilt] }), { stemR: r * 0.24, stemH: h, capR: r, capH: r * 0.9, cap: c.m("cap", M(12089922, "satin")), stem: c.m("stem"), gill: c.m("gill"), seed: c.seed, flat: 0.05, seg: 0.6 });
      }
    }
  }
};
export {
  lib310b
};
