/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BufferAttribute, BufferGeometry, Color, Quaternion, Vector3 } from "@iwsdk/core";
import { aim, B, gripRot } from "../builder.js";
import { lathe, merge, noise3, paint, rng, TAU } from "../core.js";
import { deform, disc, ellipsoid, sphere, surface, sweep, torus } from "../geo.js";
import { isToken, M, tint, tokenColor } from "../look.js";
import { bristles } from "../parts/bristles.js";
import { handle } from "../parts/handle.js";
import { spout } from "../parts/nozzle.js";
import { liquid, setLiquidLevel, vessel } from "../parts/vessel.js";
const KETTLE_BODY = { tetsubin: "metal.iron", stovetop: "paint.primary", teapot: "ceramic.white" };
function colorOf(l) {
  if (typeof l === "object") return l.color.clone();
  if (isToken(l)) return tokenColor(l);
  return new Color(l);
}
function pour(obj, v) {
  var _a;
  const body = obj.getObjectByName("body");
  if (body) {
    body.rotation.x = 0.85 * v;
    body.position.y = ((_a = body.userData).y0 ?? (_a.y0 = body.position.y)) + 0.16 * v;
  }
  const bail = obj.getObjectByName("bail");
  if (bail) bail.rotation.x = -0.85 * v;
  const s = obj.getObjectByName("stream");
  const sp = obj.getObjectByName("spout");
  if (!s || !sp) return;
  if (v < 0.45) {
    s.visible = false;
    return;
  }
  obj.updateMatrixWorld(true);
  const inv = obj.matrixWorld.clone().invert();
  const p = sp.getWorldPosition(new Vector3()).applyMatrix4(inv);
  const q = obj.getWorldQuaternion(new Quaternion()).invert().multiply(sp.getWorldQuaternion(new Quaternion()));
  const d = new Vector3(0, 0, 1).applyQuaternion(q);
  const pts = [];
  const speed = 0.9;
  const tEnd = (d.y * speed + Math.sqrt(Math.max(0, d.y * speed * d.y * speed + 2 * 9.8 * Math.max(0.01, p.y - 2e-3)))) / 9.8;
  for (let i = 0; i <= 14; i++) {
    const t = i / 14 * tEnd;
    pts.push([p.x + d.x * speed * t, p.y + d.y * speed * t - 4.9 * t * t, p.z + d.z * speed * t]);
  }
  s.geometry.dispose();
  const e = pts[pts.length - 1];
  const white = () => 1;
  const tube = tint(sweep(pts, (t) => 62e-4 * (1 - 0.55 * Math.sqrt(t)) * (1 + 0.06 * Math.sin(t * 40)), { seg: 20, radial: 8, caps: ["round", true] }), white);
  const pool = tint(ellipsoid(0.022, 12e-4, 0.018, 14, 4), white).translate(e[0], 12e-4, e[2]);
  const crown = tint(torus(65e-4, 13e-4, 4, 12).rotateX(Math.PI / 2), white).translate(e[0], 26e-4, e[2]);
  s.geometry = merge([tube, pool, crown], true);
  s.visible = true;
}
function waffleCone(h, r, light) {
  const g = surface(
    36,
    12,
    (u, v) => {
      const a = u * Math.PI * 2;
      const rr = r * (0.05 + 0.95 * v);
      return [Math.cos(a) * rr, v * h, Math.sin(a) * rr];
    },
    { closedU: true, flip: true }
  );
  const base = colorOf(light);
  const dark = base.clone().multiplyScalar(0.68);
  const mid = base.clone().multiplyScalar(0.86);
  return paint(
    g,
    (x, y, z) => {
      const a = (Math.atan2(z, x) / (Math.PI * 2) + 1) % 1;
      const s1 = a * 18 + y / h * 7;
      const s2 = a * 18 - y / h * 7;
      const f1 = s1 - Math.floor(s1);
      const f2 = s2 - Math.floor(s2);
      return f1 < 0.2 && f2 < 0.2 ? dark : f1 < 0.2 || f2 < 0.2 ? mid : base;
    },
    true
  );
}
function cakeCone(h, r, look) {
  const yw = h * 0.74;
  const rOf = (y) => r * (0.8 + 0.2 * (y / yw));
  const cells = 12;
  const rows = 5;
  const gw = 0.24;
  const walls = surface(
    cells * 2,
    rows * 2,
    (u, v) => {
      const i = Math.round(u * cells * 2);
      const j = Math.round(v * rows * 2);
      const a = (Math.floor(i / 2) + (i % 2 ? 1 - gw : 0)) / cells * TAU;
      const y = (Math.floor(j / 2) + (j % 2 ? 1 - gw : 0)) / rows * yw;
      return [Math.cos(a) * rOf(y), y, Math.sin(a) * rOf(y)];
    },
    { closedU: true, flip: true }
  );
  const base = colorOf(look);
  const groove = base.clone().multiplyScalar(0.74);
  const cell = base.clone().multiplyScalar(1.04);
  const wallsP = paint(
    walls,
    (x, y, z) => {
      const a = (Math.atan2(z, x) / TAU + 1) % 1 * cells % 1;
      const f = y / yw * rows % 1;
      return a > 1 - gw || f > 1 - gw ? groove : cell;
    },
    true
  );
  const rim = lathe(
    [
      [r, yw],
      [r * 1.1, yw + (h - yw) * 0.35],
      [r * 1.22, yw + (h - yw) * 0.7],
      [r * 1.23, h - 2e-3],
      [r * 1.19, h],
      [r * 1.12, h - 1e-3],
      [r * 1.02, yw + (h - yw) * 0.45],
      [0, yw + (h - yw) * 0.4]
    ],
    24,
    50
  );
  paint(rim, (_x, y) => base.clone().multiplyScalar(y > h - 3e-3 ? 1.08 : y > yw + 2e-3 ? 1 : 0.9));
  const bottom = paint(disc(r * 0.8, 24).rotateX(Math.PI), () => base.clone().multiplyScalar(0.85));
  return merge([wallsP, rim, bottom], true);
}
function scoopBall(r, seed, o = {}) {
  const collar = o.collar ?? 0.12;
  const tuck = o.tuck ?? 0.55;
  const sq = o.squash ?? 0.9;
  const lump = o.lump ?? 0.09;
  const g = sphere(1, o.w ?? 20, o.h ?? 12);
  deform(g, (v) => {
    const a = Math.atan2(v.z, v.x);
    const yy = v.y;
    const n = noise3(v.x * 1.7 + 7.3, v.y * 1.7 + seed, v.z * 1.7, seed) - 0.5;
    let rr = 1 + lump * n * Math.min(1, 1.6 + yy);
    const ridge = Math.exp(-(((yy + 0.4) / 0.14) ** 2));
    rr += ridge * collar * (1 + 0.5 * Math.sin(a * 7 + seed) + 0.3 * Math.sin(a * 13 + seed * 2.3));
    if (yy < -0.52) rr *= 1 - tuck * ((-0.52 - yy) / 0.48);
    v.set(v.x * rr * r, yy * sq * r, v.z * rr * r);
  });
  return g;
}
function rAt(pts, y) {
  if (!pts.length) return 0;
  if (y <= pts[0][1]) return pts[0][0];
  for (let i = 1; i < pts.length; i++) {
    if (y <= pts[i][1]) {
      const [r0, y0] = pts[i - 1];
      const [r1, y1] = pts[i];
      return r0 + (r1 - r0) * (y - y0) / Math.max(1e-9, y1 - y0);
    }
  }
  return pts[pts.length - 1][0];
}
function bowlSurface(obj) {
  const m = obj.getObjectByName("liquid");
  const d = m?.userData.liquid;
  if (!m || !d) return;
  const level = Number(m.userData.level ?? 0);
  if (level <= 1e-3) {
    m.visible = false;
    return;
  }
  const whisk = m.userData.whisked !== false;
  const seed = Number(m.userData.seed ?? 1);
  const y = d.floorY + (d.maxY - d.floorY) * level;
  const R = Math.max(2e-3, rAt(d.pts, y) * 0.975 - d.inset);
  const S = 28;
  const NR = 5;
  const pos = [];
  const col = [];
  const idx = [];
  const bump = (x, z) => whisk ? (noise3(x * 950, 3.1, z * 950, seed) - 0.5) * 9e-4 : 0;
  const shade = (x, z, edge) => whisk ? 0.88 + 0.2 * noise3(x * 600, 7.7, z * 600, seed + 3) - 0.1 * edge : 0.98 - 0.14 * edge;
  pos.push(0, y + bump(0, 0) - 3e-4, 0);
  const c0 = shade(0, 0, 0);
  col.push(c0, c0, c0);
  for (let j = 1; j <= NR; j++) {
    const rr = R * Math.pow(j / NR, 0.75);
    const edge = Math.pow(j / NR, 5);
    for (let i = 0; i < S; i++) {
      const a = (i + j % 2 * 0.5) / S * TAU;
      const x = Math.cos(a) * rr;
      const z = Math.sin(a) * rr;
      pos.push(x, y + edge * 14e-4 + (j < NR ? bump(x, z) : 0), z);
      const f = shade(x, z, edge);
      col.push(f, f, f);
    }
  }
  for (let i = 0; i < S; i++) idx.push(0, 1 + (i + 1) % S, 1 + i);
  for (let j = 1; j < NR; j++) {
    const a0 = 1 + (j - 1) * S;
    const b0 = 1 + j * S;
    for (let i = 0; i < S; i++) {
      const i1 = (i + 1) % S;
      if (j % 2) {
        idx.push(a0 + i, b0 + i1, b0 + i, a0 + i, a0 + i1, b0 + i1);
      } else {
        idx.push(a0 + i, a0 + i1, b0 + i, a0 + i1, b0 + i1, b0 + i);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.addGroup(0, idx.length, 1);
  m.geometry.dispose();
  m.geometry = g;
  m.visible = true;
}
function hobnails(rOf, y0, y1, pitch, size, skip) {
  const pos = [];
  const nor = [];
  const idx = [];
  const N = new Vector3();
  const Tg = new Vector3();
  const Bt = new Vector3();
  const c = new Vector3();
  const p = new Vector3();
  const dv = new Vector3();
  let row = 0;
  for (let y = y0; y <= y1 + 1e-6; y += pitch * 0.86, row++) {
    const r = rOf(y);
    const slope = (rOf(y + 1e-3) - rOf(y - 1e-3)) / 2e-3;
    const n = Math.max(8, Math.round(TAU * r / pitch));
    const nl = Math.hypot(1, slope);
    for (let i = 0; i < n; i++) {
      const a = (i + row % 2 * 0.5) / n * TAU;
      if (skip(a, y)) continue;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      N.set(ca / nl, -slope / nl, sa / nl);
      Tg.set(-sa, 0, ca);
      Bt.crossVectors(N, Tg).normalize();
      c.set(ca * r, y, sa * r);
      const base = pos.length / 3;
      p.copy(c).addScaledVector(N, size * 0.7);
      pos.push(p.x, p.y, p.z);
      nor.push(N.x, N.y, N.z);
      for (let k = 0; k < 4; k++) {
        const ang = k / 4 * TAU + Math.PI / 4;
        dv.copy(Tg).multiplyScalar(Math.cos(ang)).addScaledVector(Bt, Math.sin(ang));
        p.copy(c).addScaledVector(dv, size).addScaledVector(N, -size * 0.3);
        const nn = N.clone().multiplyScalar(0.55).addScaledVector(dv, 0.8).normalize();
        pos.push(p.x, p.y, p.z);
        nor.push(nn.x, nn.y, nn.z);
      }
      for (let k = 0; k < 4; k++) idx.push(base, base + 1 + k, base + 1 + (k + 1) % 4);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("normal", new BufferAttribute(new Float32Array(nor), 3));
  g.setIndex(idx);
  return g;
}
function steamWisps(b, dir, seed) {
  const p = b.part("steam");
  const rs = rng(seed);
  for (let w = 0; w < 3; w++) {
    const ph = w * 2.1 + rs() * 0.6;
    const rise = 0.09 + w * 0.02;
    const pts = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const out = 0.016 * Math.min(1, t * 4);
      pts.push([dir[0] * out + Math.sin(t * 4.5 + ph) * 0.016 * t + (w - 1) * 0.02 * t, dir[1] * out + t * rise, dir[2] * out + Math.cos(t * 3.5 + ph) * 0.012 * t]);
    }
    p.add(sweep(pts, (t) => 3e-3 + 0.015 * Math.pow(t, 0.65) * (0.85 + 0.1 * w), { seg: 14, radial: 8, caps: "round" }), "steam");
  }
  p.p.g.visible = false;
  return p;
}
const FLAVOURS = ["food.strawberry", "food.vanilla", "food.chocolate", "food.mint"];
const GLAZE = { raku: "ceramic.dark", celadon: "ceramic.celadon", white: "ceramic.white", ember: "ceramic.terracotta" };
const CHAWAN = [[0.38, 0], [0.4, 0.1, 1], [0.36, 0.125, 1], [0.6, 0.2], [0.88, 0.42], [1, 0.72], [0.975, 1]];
const kitchen = {
  teaBowl: {
    desc: "Chawan matcha tea bowl, 12 cm, hand-thrown: uneven in-turned rim, glaze variation (raku drips, celadon pooling), unglazed foot ring, matcha with a frothy foam and meniscus",
    category: "kitchen",
    tags: ["tea", "matcha", "chawan", "bowl", "japanese", "ceremony"],
    variants: ["raku", "celadon", "white", "ember"],
    slots: { glaze: "ceramic.dark", clay: "ceramic.clay", tea: "liquid.tea", foam: "food.matcha" },
    anchors: ["inside", "surface", "rim", "grip"],
    tool: { shape: "compact", forward: [0, 1, 0] },
    heroScale: 1.3,
    states: {
      fill: {
        desc: "matcha level 0..1",
        default: 0.55,
        range: [0, 1],
        apply: (obj, v) => {
          setLiquidLevel(obj, Number(v));
          bowlSurface(obj);
        }
      },
      whisked: {
        desc: "frothy pale-green foam on top (true) or flat tea (false)",
        default: true,
        apply: (obj, v) => {
          const m = obj.getObjectByName("liquid");
          if (!m) return;
          const mats = m.material;
          mats[1] = M(v ? m.userData.foam : m.userData.tea);
          m.userData.whisked = !!v;
          bowlSurface(obj);
        }
      }
    },
    gallery: { celadon: { variant: "celadon", state: { whisked: false, fill: 0.8 } }, empty: { variant: "white", state: { fill: 0 } } },
    build(c) {
      const variant = c.variant;
      const glaze = c.m("glaze", GLAZE[variant] ?? GLAZE.raku);
      const h = 0.078;
      const r = 0.06;
      const seed = c.seed;
      const glazeTint = (x, y, z) => {
        const a = Math.atan2(z, x);
        const n = noise3(x * 70 + 3, y * 70, z * 70, seed);
        const rr = Math.hypot(x, z);
        if (variant === "white") {
          if (y > h * 0.955) return [0.62, 0.46, 0.34];
          const n2 = noise3(x * 45 + 9, y * 45, z * 45, seed + 5);
          const well = rr < 0.03 && y > 0.012 ? 0.9 + 0.1 * (rr / 0.03) : 1;
          const m = (0.95 + 0.06 * n) * well * (y < 0.02 ? 0.92 : 1);
          return [m, m * (0.985 - 0.02 * n2), m * (0.97 - 0.07 * n2)];
        }
        if (variant === "celadon") {
          const well = rr < 0.03 && y > 0.012 ? 0.86 + 0.14 * (rr / 0.03) : 1;
          const foot = y < 0.02 ? 0.9 : 1;
          const rim = y > h * 0.94 ? 1.12 : 1;
          return well * foot * rim * (0.92 + 0.14 * n);
        }
        const run = Math.max(0, Math.sin(a * 7 + 1.3) * Math.sin(a * 3)) * 0.014;
        const edge = y < 0.018 + run ? 0.74 : 1;
        return edge * (0.84 + 0.24 * n) * (y > h * 0.95 ? 1.1 : 1);
      };
      const tmp = new B();
      const v = vessel(tmp, {
        profile: CHAWAN,
        h,
        r,
        wall: 58e-4,
        foot: "ring",
        look: glaze,
        inner: glaze,
        footLook: c.m("clay", variant === "white" ? "#d6c6a9" : "ceramic.clay"),
        footHeight: 0.011,
        wobble: 0.03,
        seed,
        seg: 30,
        anchors: false,
        tint: glazeTint
      });
      const ph = c.rnd() * TAU;
      for (const it of tmp.p.items) {
        deform(
          it.geo,
          (p) => {
            const a = Math.atan2(p.z, p.x);
            const k = Math.pow(Math.max(0, p.y / h), 3);
            p.y += k * (19e-4 * Math.sin(2 * a + ph) + 9e-4 * Math.sin(5 * a + 2 * ph));
            const sq = 1 + 0.02 * k * Math.cos(2 * a - ph);
            p.x *= sq;
            p.z *= sq;
          },
          true
        );
        c.b.add(it.geo, it.m);
      }
      c.b.mark("inside", [0, v.floorY, 0]);
      c.b.mark("rim", [0, v.rimY, 0]);
      c.b.mark("base", [0, 0, 0]);
      const tea = liquid(c.b, v, { look: c.m("tea"), surface: c.m("foam"), level: 0.55, margin: 0.18 });
      tea.userData.tea = c.slot("tea");
      tea.userData.foam = c.slot("foam");
      tea.userData.whisked = true;
      tea.userData.seed = seed;
      bowlSurface(tea);
      c.b.mark("grip", [r * 0.95, h * 0.45, 0], gripRot([0, 1, 0], [-1, 0, 0]));
    }
  },
  kettle: {
    desc: "Kettle: cast-iron tetsubin with arare hobnails and a wrapped bail handle, enamel stovetop kettle with a whistle spout, or a ceramic teapot; lid, steam and pour states",
    category: "kitchen",
    tags: ["kettle", "tea", "teapot", "tetsubin", "boil", "water", "pour", "japanese", "ceremony"],
    variants: ["tetsubin", "stovetop", "teapot"],
    slots: { body: "metal.iron", handle: "straw", knob: "metal.brass", trim: "plastic.dark", water: "liquid.water" },
    anchors: ["grip", "spout", "inside"],
    tool: { shape: "compact", forward: [0, 0, 1] },
    heroScale: 1.2,
    budget: "medium",
    states: {
      lid: {
        desc: "lid tipped open 0..1 (it pivots on its back edge, which stays on the rim)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const l = obj.getObjectByName("lid");
          if (l) l.rotation.x = -1.1 * Number(v);
        }
      },
      steam: {
        desc: "steam rising from the spout",
        default: false,
        apply: (obj, v) => {
          const s = obj.getObjectByName("steam");
          if (s) s.visible = !!v;
        }
      },
      pour: { desc: "lift and tilt 0..1; above 0.45 a stream falls from the spout to y = 0 (the table) and splashes", default: 0, range: [0, 1], apply: (obj, v) => pour(obj, Number(v)) }
    },
    gallery: {
      pouring: { state: { pour: 1 } },
      stovetop: { variant: "stovetop", state: { steam: true } },
      teapot: { variant: "teapot", state: { lid: 0.6 } }
    },
    build(c) {
      const v = c.variant;
      const R = v === "stovetop" ? 0.105 : v === "teapot" ? 0.078 : 0.082;
      const pivotZ = R * 0.8;
      const k = c.b.part("body", { p: [0, 0, pivotZ] }).at({ p: [0, 0, -pivotZ] });
      const body = c.m("body", KETTLE_BODY[v]);
      let spoutTip = [0, 0, 0];
      let spoutDir = [0, 0, 1];
      let lidY = 0;
      let lidR = 0;
      let H = 0.112;
      let info;
      if (v === "tetsubin") {
        info = vessel(k, {
          profile: "kettleBody",
          h: H,
          r: R,
          wall: 4e-3,
          look: body,
          tint: (x, y, z) => (0.9 + 0.1 * noise3(x * 90, y * 90, z * 90, 4)) * (y < 0.012 ? 0.8 : 1)
        });
        k.add(torus(R * 0.97, 25e-4, 6, 40).rotateX(Math.PI / 2), body, { p: [0, H * 0.42, 0] });
        k.add(
          hobnails((y) => info.outerR(y), H * 0.5, H * 0.86, 0.0102, 26e-4, (a, y) => Math.abs(a - Math.PI / 2) < 0.32 && y < H * 0.72 || y > H * 0.78 && Math.abs(Math.cos(a)) > 0.9),
          body
        );
        let lugY = H;
        while (lugY > H * 0.6 && info.outerR(lugY) < 0.05 + 4e-3) lugY -= 1e-3;
        const lugTop = H + 6e-3;
        for (const s of [-1, 1]) {
          k.add(lathe([[62e-4, lugY - 4e-3], [58e-4, lugTop - 4e-3], [45e-4, lugTop], [0, lugTop + 5e-4]], 10, 50), body, { p: [s * 0.05, 0, 0] });
        }
        const bail = k.part("bail", { p: [0, H + 4e-3, 0] });
        handle(bail, { type: "bail", span: 0.1, rise: 0.085, r: 42e-4, look: body, accent: c.m("handle") });
        spoutTip = [0, 0.1, 0.128];
        spoutDir = spout(k, { from: [0, 0.05, 0.07], to: spoutTip, r0: 0.0118, r1: 56e-4, look: body, bend: [0, -4e-3, 6e-3] });
        lidY = H;
        lidR = R * 0.5;
      } else if (v === "stovetop") {
        H = 0.15;
        info = vessel(k, {
          profile: [[0.93, 0], [1, 0.05], [0.99, 0.3], [0.86, 0.56], [0.56, 0.86], [0.42, 0.97], [0.4, 1]],
          h: H,
          r: R,
          wall: 3e-3,
          look: body
        });
        k.add(lathe([[R * 0.9, 0], [R * 1.02, 3e-3], [R * 1.02, 0.015], [R * 0.985, 0.019]], 40, 40), "metal.steel");
        const postY = H * 0.8;
        const hd = k.at({ p: [0, postY - 3e-3, 0], r: [0, Math.PI / 2, 0] });
        handle(hd, { type: "arch", span: 2 * (info.outerR(postY) - 5e-3), rise: 0.09 + H * 0.04, r: 0.011, look: c.m("trim"), accent: "metal.steel" });
        spoutTip = [0, 0.15, 0.172];
        const sd = spout(k, { from: [0, 0.05, 0.094], to: spoutTip, r0: 0.017, r1: 85e-4, look: body, bend: [0, -8e-3, 0.026] });
        spoutDir = sd;
        const wr = 85e-4;
        const wh = 0.016;
        const whistle = lathe(
          [
            [wr * 1.02, 0],
            [wr * 1.55, 2e-3],
            [wr * 1.55, wh * 0.8],
            [wr * 1.38, wh],
            [wr * 0.8, wh],
            [wr * 0.8, 95e-4],
            [wr * 1, 94e-4]
          ],
          16,
          40
        ).rotateX(Math.PI / 2);
        k.add(whistle, c.m("trim"), { p: [spoutTip[0] - sd[0] * 8e-3, spoutTip[1] - sd[1] * 8e-3, spoutTip[2] - sd[2] * 8e-3], r: aim(sd) });
        spoutTip = [spoutTip[0] + sd[0] * 8e-3, spoutTip[1] + sd[1] * 8e-3, spoutTip[2] + sd[2] * 8e-3];
        lidY = H;
        lidR = R * 0.42;
      } else {
        info = vessel(k, { profile: "kettleBody", h: H, r: R, wall: 4e-3, look: body });
        const band = [[info.outerR(H * 0.355) * 0.99, H * 0.355]];
        for (let i = 0; i <= 6; i++) {
          const y = H * 0.36 + i / 6 * H * 0.14;
          band.push([info.outerR(y) * 1.008 + 4e-4, y]);
        }
        band.push([info.outerR(H * 0.505) * 0.99, H * 0.505]);
        k.add(lathe(band, 32, 0), "ceramic.glaze");
        handle(k, { type: "loop", a: [0, 0.095, -R * 0.82], b: [0, 0.03, -R * 0.92], out: [0, 0, -1], reach: 0.045, r: 65e-4, look: body });
        spoutTip = [0, 0.112, 0.15];
        spoutDir = spout(k, { from: [0, 0.035, 0.074], to: spoutTip, r0: 0.014, r1: 68e-4, look: body, bend: [0, -0.022, 4e-3] });
        lidY = H;
        lidR = R * 0.49;
      }
      const wy = H * 0.62;
      k.add(disc(Math.max(5e-3, info.innerR(wy) - 8e-4), 24), c.m("water"), { p: [0, wy, 0] });
      const lid = k.part("lid", { p: [0, lidY - 2e-3, -lidR] });
      const domed = v === "stovetop" ? 0.018 : 0.012;
      const lidLook = v === "stovetop" ? "metal.steel" : body;
      lid.add(
        lathe(
          [
            [0, 0],
            [lidR * 1.05, 0],
            [lidR * 1.08, 4e-3],
            [lidR * 0.9, domed * 0.6],
            [lidR * 0.4, domed],
            [0, domed * 1.05]
          ],
          28,
          40
        ),
        lidLook,
        { p: [0, 0, lidR] }
      );
      const fr = Math.min(lidR * 0.84, info.innerR(lidY - 4e-3) - 15e-4);
      lid.add(lathe([[fr * 0.9, 5e-4], [fr * 0.9, -9e-3], [fr, -9e-3], [fr, 5e-4]], 24, 40), lidLook, { p: [0, 0, lidR] });
      handle(lid.at({ p: [0, domed, lidR] }), {
        type: "knob",
        r: v === "tetsubin" ? 0.011 : 0.011,
        len: v === "tetsubin" ? 0.016 : void 0,
        look: v === "stovetop" ? c.m("trim") : c.m("knob", v === "teapot" ? "ceramic.glaze" : "metal.brass")
      });
      k.mark("inside", [0, 6e-3, 0]);
      steamWisps(c.b.at({ p: spoutTip }), spoutDir, c.seed + 2);
      const st = c.b.mesh("stream", sphere(1e-3, 4, 3), c.m("water"));
      st.visible = false;
      st.castShadow = false;
    }
  },
  chasen: {
    desc: "Chasen bamboo matcha whisk, 11.5 cm: about 50 fine tines curling into a bulb over a straight core, a continuous woven thread, tapered bamboo handle with a node",
    category: "kitchen",
    tags: ["whisk", "matcha", "tea", "bamboo", "japanese", "ceremony", "chasen"],
    slots: { handle: "bamboo", tines: "wood.raw", thread: "ink" },
    anchors: ["grip", "tip"],
    tool: { shape: "stick", forward: [0, 1, 0] },
    heroScale: 1.4,
    build(c) {
      const b = c.b;
      const hl = 0.052;
      const r = 0.0105;
      const yn = 0.017;
      const h = lathe(
        [
          [0, 0],
          [r * 0.93, 0],
          [r * 0.99, 18e-4],
          [r * 1.02, yn - 28e-4],
          [r * 1.06, yn],
          [r * 1.02, yn + 28e-4],
          [r * 0.99, hl * 0.62],
          [r * 0.94, hl - 3e-3],
          [r * 0.9, hl],
          [0, hl]
        ],
        20,
        40
      );
      tint(h, (x, y, z) => {
        const a = Math.atan2(z, x);
        const fibre = 0.95 + 0.05 * Math.sin(a * 23 + y * 40);
        const mott = 0.9 + 0.14 * noise3(x * 260, y * 90, z * 260, 3);
        const node = 1 - 0.28 * Math.exp(-(((y - yn) / 22e-4) ** 2));
        return fibre * mott * node * (y < 1e-3 ? 0.82 : 1);
      });
      b.add(h, c.m("handle"));
      const tines = c.m("tines");
      const len = 0.062;
      bristles(b.at({ p: [0, hl - 2e-3, 0] }), { type: "chasen", look: tines, count: 50, len, w: r * 2, seed: c.seed });
      const bulge = 0.031;
      const yt = 45e-4;
      const tineR = r * 0.92 + (r + bulge * 0.35 - r * 0.92) * (yt / (len * 0.28));
      const ring = [];
      for (let i = 0; i < 56; i++) {
        const a = i / 56 * TAU;
        const rr = tineR + 19e-4 + 4e-4 * Math.sin(a * 25);
        ring.push([Math.cos(a) * rr, hl - 2e-3 + yt + 5e-4 * Math.cos(a * 25), Math.sin(a) * rr]);
      }
      b.add(sweep(ring, 1e-3, { seg: 56, radial: 4, closed: true }), c.m("thread"));
      b.mark("grip", [0, hl * 0.5, 0], gripRot([0, 1, 0], [0, 0, 1]));
    }
  },
  iceCreamScoop: {
    desc: "Ice cream scoop, 19 cm: steel bowl with a rolled rim, spring sweep band and thumb tab, steel ferrule over a coloured grip; loaded state carries a scooped ball seated in the bowl",
    category: "kitchen",
    tags: ["ice cream", "scoop", "dessert", "truck", "parlour", "serve"],
    slots: { metal: "metal.brushed", grip: "rubber.accent", cream: "food.vanilla" },
    anchors: ["grip", "inside", "tip"],
    tool: { shape: "stick", forward: [0, 1, 0] },
    heroScale: 1.3,
    states: {
      loaded: {
        desc: "a ball of ice cream in the bowl",
        default: true,
        apply: (obj, v) => {
          const s = obj.getObjectByName("scoop");
          if (s) s.visible = !!v;
        }
      }
    },
    gallery: { empty: { state: { loaded: false } } },
    build(c) {
      const b = c.b;
      const metal = c.m("metal");
      handle(b, { type: "straight", len: 0.118, r: 0.0125, oval: 0.72, look: c.m("grip"), knob: true, at: 0.4 });
      b.add(lathe([[0.0104, 0.099], [0.0123, 0.1005], [0.0123, 0.1145], [0.0102, 0.1195], [72e-4, 0.1218], [0, 0.1225]], 18, 50).scale(1, 1, 0.82), metal);
      const R = 0.028;
      const yc = 0.158;
      const zb = -0.012;
      const bowl = vessel(b.at({ p: [0, yc, zb], r: [Math.PI / 2, 0, 0] }), {
        profile: [[0.05, 0], [0.55, 0.12], [0.88, 0.45], [1, 1]],
        h: 0.026,
        r: R,
        wall: 18e-4,
        lip: "roll",
        look: metal,
        anchors: false
      });
      const neckR = (t) => [72e-4 - 18e-4 * t, 58e-4 - 24e-4 * t];
      const nk = [[0, 0.114, 0], [0, 0.127, -65e-4], [0, 0.144, -0.0148], [0, yc - 3e-3, zb - 22e-4]];
      b.add(sweep(nk, neckR, { seg: 12, radial: 10, caps: [true, "round"], up: [1, 0, 0] }), metal);
      const arc = [];
      const lift = 8e-4 + 13e-4;
      for (let i = 0; i <= 14; i++) {
        const phi = -1.35 + i / 14 * 2.7;
        const yl = bowl.h - (bowl.h - bowl.floorY) * Math.cos(phi);
        const rr = Math.max(0, bowl.innerR(yl) - lift);
        arc.push([0, yc + Math.sign(phi) * rr, zb + Math.max(yl, bowl.floorY + lift)]);
      }
      b.add(sweep(arc, () => [26e-4, 12e-4], { seg: 18, radial: 6, caps: "round", up: [1, 0, 0] }), "metal.chrome");
      b.add(lathe([[0, 0], [46e-4, 0], [42e-4, 2e-3], [0, 26e-4]], 12, 50).rotateX(-Math.PI / 2), "metal.chrome", { p: [0, yc, zb + bowl.floorY + 6e-4] });
      b.add(sweep([[0, 0.131, -4e-3], [0, 0.1325, 4e-3], [0, 0.129, 0.0115], [0, 0.1235, 0.0155]], (t) => [42e-4 + 22e-4 * t, 12e-4], { seg: 8, radial: 6, caps: "round", up: [1, 0, 0] }), "metal.chrome");
      const scoop = b.part("scoop", { p: [0, yc, 0.013] });
      const ball = scoopBall(0.0252, 5, { collar: 0, tuck: 0.12, squash: 1, lump: 0.05, w: 18, h: 12 });
      tint(ball, (x, y, z) => 0.93 + 0.07 * Math.sin(x * 260 + y * 190 + z * 90));
      scoop.add(ball.rotateX(Math.PI / 2), c.m("cream"));
      b.mark("inside", [0, yc, 0]);
      b.mark("tip", [0, yc + R, 0.014]);
    }
  },
  iceCreamCone: {
    desc: "Ice cream cone, 12 cm cone + scoops: waffle (cross-hatched) or flat-bottomed cake cone with a grid and rim lip, 1-3 flavoured scoops with ragged scooped collars, sprinkles and a cherry",
    category: "kitchen",
    tags: ["ice cream", "cone", "gelato", "dessert", "truck", "parlour", "scoop"],
    variants: ["waffle", "cake"],
    slots: { cone: "food.waffle", cherry: "food.cherry" },
    anchors: ["grip", "top"],
    params: { flavours: `up to 3 tokens, bottom first (default seeded from ${FLAVOURS.join(", ")})`, sprinkles: "boolean, default true" },
    tool: { shape: "stick", forward: [0, 1, 0] },
    heroScale: 1.5,
    states: {
      scoops: {
        desc: "number of scoops 0..3 (the cherry and `top` move to the highest one)",
        default: 2,
        range: [0, 3],
        apply: (obj, v) => {
          const n = Math.max(0, Math.min(3, Math.round(Number(v))));
          let topY = obj.getObjectByName("scoop0")?.userData.base ?? 0.12;
          for (let i = 0; i < 3; i++) {
            const s = obj.getObjectByName(`scoop${i}`);
            if (!s) continue;
            s.visible = i < n;
            if (i < n) topY = s.position.y + (s.userData.top ?? 0.034);
          }
          for (let i = 0; i < 3; i++) {
            const sp = obj.getObjectByName(`sprinkles${i}`);
            if (sp) sp.visible = i === n - 1;
          }
          const ch = obj.getObjectByName("cherry");
          if (ch) {
            ch.visible = n > 0;
            ch.position.y = topY - 4e-3;
          }
          const t = obj.getObjectByName("top");
          if (t) t.position.y = topY;
        }
      }
    },
    gallery: { triple: { seed: 7, state: { scoops: 3 } }, cake: { variant: "cake", state: { scoops: 1 } } },
    build(c) {
      const b = c.b;
      const cake = c.variant === "cake";
      const H = cake ? 0.07 : 0.118;
      const R = 0.028;
      if (cake) {
        b.add(cakeCone(H, R, c.overridden("cone") ? c.slot("cone") : "#e4bf84"), "vc.matte");
      } else {
        b.add(waffleCone(H, R, c.slot("cone")), "vc.matte");
        b.add(torus(R * 0.98, 32e-4, 5, 26).rotateX(Math.PI / 2), c.m("cone"), { p: [0, H, 0] });
      }
      const rnd = c.rnd;
      const fl = c.param("flavours", [0, 1, 2].map(() => FLAVOURS[Math.floor(rnd() * FLAVOURS.length)]));
      const base = cake ? H - 4e-3 : H + 4e-3;
      const withSprinkles = c.param("sprinkles", true);
      const sprinkleCols = ["paint.white", "food.cherry", "food.lemon", "food.appleGreen", "food.orange", "food.strawberry"].map((t) => tokenColor(t));
      const sr = 0.029;
      const cy = 0.011;
      for (let i = 0; i < 3; i++) {
        const y = base + i * 0.038;
        const rs = rng(c.seed * 13 + i * 5 + 2);
        const k = 0.94 + rs() * 0.1 - i * 0.03;
        const s = b.part(`scoop${i}`, { p: [0, y, 0] });
        s.p.g.userData.base = base;
        s.p.g.userData.top = cy + sr * k * 0.9 - 2e-3;
        const look = fl[i] ?? FLAVOURS[i];
        const ball = scoopBall(sr * k, c.seed * 3 + i * 7 + 1, { collar: 0.09 + rs() * 0.06, tuck: i === 0 ? 0.55 : 0.4 });
        ball.rotateY(rs() * TAU);
        ball.rotateX((rs() - 0.5) * 0.14);
        ball.rotateZ((rs() - 0.5) * 0.14);
        ball.translate(0, cy, 0);
        if (withSprinkles) {
          const bp = ball.getAttribute("position");
          const bn = ball.getAttribute("normal");
          const bits = [];
          const n = new Vector3();
          const tg = new Vector3();
          for (let tries = 0; tries < 400 && bits.length < 14; tries++) {
            const q = Math.floor(rs() * bp.count);
            const px = bp.getX(q);
            const py = bp.getY(q);
            const pz = bp.getZ(q);
            if (py < cy + 6e-3 || Math.hypot(px, pz) < 0.012) continue;
            n.set(bn.getX(q), bn.getY(q), bn.getZ(q)).normalize();
            tg.set(rs() - 0.5, rs() - 0.5, rs() - 0.5).cross(n).normalize().multiplyScalar(21e-4);
            const cx = px + n.x * 1e-4;
            const cy2 = py + n.y * 1e-4;
            const cz = pz + n.z * 1e-4;
            const col = sprinkleCols[Math.floor(rs() * sprinkleCols.length)];
            bits.push(tint(sweep([[cx - tg.x, cy2 - tg.y, cz - tg.z], [cx + tg.x, cy2 + tg.y, cz + tg.z]], 78e-5, { seg: 1, radial: 4, caps: true }), () => [col.r, col.g, col.b]));
          }
          const sp = s.part(`sprinkles${i}`);
          sp.add(merge(bits, true), "vc.satin");
          sp.p.g.visible = i === 1;
        }
        s.add(ball, look);
      }
      const top0 = base + 0.038 + cy + sr * 0.9;
      const cherry = b.part("cherry", { p: [0, top0 - 4e-3, 0] });
      cherry.add(sphere(92e-4, 12, 9), c.m("cherry"), { p: [0, 8e-3, 0] });
      cherry.add(sweep([[0, 0.016, 0], [15e-4, 0.021, 0], [5e-3, 0.0255, 1e-3], [95e-4, 0.0275, 2e-3]], (t) => 9e-4 * (1 - 0.3 * t), { seg: 8, radial: 4, caps: true }), "foliage.dark");
      b.mark("top", [0, top0, 0]);
      b.mark("grip", [0, H * 0.45, 0], gripRot([0, 1, 0], [0, 0, 1]));
    }
  }
};
export {
  kitchen
};
