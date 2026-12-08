/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BackSide, BoxGeometry, Color, CylinderGeometry, DoubleSide, PlaneGeometry, Quaternion, Shape, ShapeGeometry, Vector3 } from "@iwsdk/core";
import { box, crease, lathe, merge, noise3, paint, petal, PI, rbox, rng, rod, TAU } from "../core.js";
import { aim, gripRot } from "../builder.js";
import { blob, cyl, deform, disc, ellipsoid, extrude, faceted, rboxN, sphere, surface, sweep, torus } from "../geo.js";
import { doubleSided, M, tint } from "../look.js";
import { button, labelPlate } from "../parts/controls.js";
import { flame } from "../parts/fx.js";
import { handle } from "../parts/handle.js";
import { nozzleTip } from "../parts/nozzle.js";
import { rope } from "../parts/rope.js";
import { liquid, setLiquidLevel, vessel } from "../parts/vessel.js";
const clamp01 = (t) => Math.min(1, Math.max(0, t));
function mixHex(a, b, t) {
  const k = clamp01(t);
  const ch = (s) => Math.round((a >> s & 255) * (1 - k) + (b >> s & 255) * k);
  return ch(16) << 16 | ch(8) << 8 | ch(0);
}
function ramp(t, stops) {
  const n = stops.length - 1;
  const x = clamp01(t) * n;
  const i = Math.min(n - 1, Math.floor(x));
  return mixHex(stops[i], stops[i + 1], x - i);
}
const C = (hex, f = "satin") => M(hex, f);
const TUNED = /* @__PURE__ */ new Map();
function tuned(look, o) {
  const base = M(look);
  const key = `${base.uuid}|${o.rough ?? ""}|${o.metal ?? ""}|${o.opacity ?? ""}|${o.color ?? ""}|${o.double ? 1 : 0}`;
  let m = TUNED.get(key);
  if (m) return m;
  m = base.clone();
  if (o.rough !== void 0) m.roughness = o.rough;
  if (o.metal !== void 0) m.metalness = o.metal;
  if (o.color !== void 0) m.color = new Color(o.color);
  if (o.opacity !== void 0) {
    m.transparent = true;
    m.opacity = o.opacity;
    m.depthWrite = false;
  }
  if (o.double) {
    m.side = DoubleSide;
    m.shadowSide = BackSide;
  }
  TUNED.set(key, m);
  return m;
}
function lit(hex, f, glow, opacity) {
  const key = `lit|${hex}|${f}|${glow}|${opacity ?? ""}`;
  let m = TUNED.get(key);
  if (m) return m;
  m = M(hex, f).clone();
  m.emissive = new Color(hex).multiplyScalar(glow);
  if (opacity !== void 0) {
    m.transparent = true;
    m.opacity = opacity;
    m.depthWrite = false;
  }
  TUNED.set(key, m);
  return m;
}
const STAINLESS = () => tuned(14541544, { rough: 0.25, metal: 0.25 });
function interpR(pts, y) {
  const s = [...pts].sort((a, b) => a[1] - b[1]);
  if (y <= s[0][1]) return s[0][0];
  for (let i = 1; i < s.length; i++) {
    if (y <= s[i][1]) {
      const [r0, y0] = s[i - 1];
      const [r1, y1] = s[i];
      return r0 + (r1 - r0) * (y - y0) / Math.max(1e-9, y1 - y0);
    }
  }
  return s[s.length - 1][0];
}
function thicken(src, t) {
  const a = src.clone();
  if (a.index) {
    const p0 = a.getAttribute("position");
    const first = /* @__PURE__ */ new Map();
    const remap = [];
    for (let i = 0; i < p0.count; i++) {
      const k = `${Math.round(p0.getX(i) * 1e6)},${Math.round(p0.getY(i) * 1e6)},${Math.round(p0.getZ(i) * 1e6)}`;
      const f = first.get(k);
      if (f === void 0) first.set(k, i);
      remap.push(f ?? i);
    }
    const ix = a.index;
    for (let i = 0; i < ix.count; i++) ix.setX(i, remap[ix.getX(i)]);
  }
  a.computeVertexNormals();
  const bk = a.clone();
  const p = bk.getAttribute("position");
  const n = bk.getAttribute("normal");
  const edge = /* @__PURE__ */ new Set();
  if (bk.index) {
    const ix = bk.index;
    const cnt = /* @__PURE__ */ new Map();
    const key = (u, v) => u < v ? `${u},${v}` : `${v},${u}`;
    for (let i = 0; i < ix.count; i += 3)
      for (let k = 0; k < 3; k++) {
        const kk = key(ix.getX(i + k), ix.getX(i + (k + 1) % 3));
        cnt.set(kk, (cnt.get(kk) ?? 0) + 1);
      }
    for (const [kk, c] of cnt) if (c === 1) for (const v of kk.split(",")) edge.add(Number(v));
    if (edge.size >= p.count) edge.clear();
  }
  for (let i = 0; i < p.count; i++) {
    const d = edge.has(i) ? 0 : t;
    p.setXYZ(i, p.getX(i) - n.getX(i) * d, p.getY(i) - n.getY(i) * d, p.getZ(i) - n.getZ(i) * d);
    n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
  }
  if (bk.index) {
    const ix = bk.index;
    for (let i = 0; i < ix.count; i += 3) {
      const k = ix.getX(i + 1);
      ix.setX(i + 1, ix.getX(i + 2));
      ix.setX(i + 2, k);
    }
  } else {
    for (const key of Object.keys(bk.attributes)) {
      const at = bk.getAttribute(key);
      for (let i = 0; i < at.count; i += 3)
        for (let c = 0; c < at.itemSize; c++) {
          const k = at.getComponent(i + 1, c);
          at.setComponent(i + 1, c, at.getComponent(i + 2, c));
          at.setComponent(i + 2, c, k);
        }
    }
  }
  return merge([a, bk], !!a.getAttribute("color"));
}
const sc = (pts, R, H) => pts.map(([r, y]) => [r * R, y * H]);
function recolor(root, name, look) {
  root.getObjectByName(name)?.traverse((o) => {
    const m = o;
    if (m.isMesh) m.material = M(look);
  });
}
function vis(root, name, v) {
  const p = root.getObjectByName(name);
  if (p) p.visible = v;
}
function rest(o) {
  const ud = o.userData;
  ud.rest ?? (ud.rest = { p: [o.position.x, o.position.y, o.position.z], r: [o.rotation.x, o.rotation.y, o.rotation.z] });
  return ud.rest;
}
const radial = (g, f) => deform(
  g,
  (v) => {
    const k = f(Math.atan2(v.z, v.x), v.y);
    v.x *= k;
    v.z *= k;
  },
  true
);
function organic(pts, seg, f, phi0 = 0, phiLen = TAU) {
  const g = lathe(pts, seg, 0, phi0, phiLen);
  if (f) radial(g, f);
  return crease(g, 75);
}
function smooth(pts, seg, f, deg = 55) {
  const g = lathe(pts, seg, 0);
  if (f) radial(g, f);
  return crease(g, deg);
}
function squarify(g, rx, rz, p = 6) {
  return deform(
    g,
    (v) => {
      const a = Math.atan2(v.z, v.x);
      const rr = Math.hypot(v.x, v.z);
      const k = 1 / Math.pow(Math.pow(Math.abs(Math.cos(a)), p) + Math.pow(Math.abs(Math.sin(a)), p), 1 / p);
      v.x = Math.cos(a) * rr * k * rx;
      v.z = Math.sin(a) * rr * k * rz;
    },
    true
  );
}
function scatterDisc(rnd, n, R, minD, rz = R) {
  const out = [];
  for (let t = 0; out.length < n && t < n * 60; t++) {
    const a = rnd() * TAU;
    const d = Math.sqrt(rnd());
    const x = Math.cos(a) * d * R;
    const z = Math.sin(a) * d * rz;
    if (out.every(([px, pz]) => Math.hypot(px - x, pz - z) >= minD)) out.push([x, z]);
  }
  return out;
}
function shell(b, o) {
  const { outer, wall } = o;
  const floorY = o.floor ?? wall * 1.5;
  const [rimR, rimY] = outer[outer.length - 1];
  const inner = [[Math.max(0, interpR(outer, floorY) - wall), floorY]];
  for (const [r, y] of outer) if (y > floorY + 1e-4 && y < rimY - 1e-4) inner.push([Math.max(0, r - wall), y]);
  inner.push([rimR - wall, rimY]);
  const lip = [];
  for (let k = 1; k < 6; k++) {
    const a = k / 6 * PI;
    lip.push([rimR - wall / 2 + Math.cos(a) * wall / 2, rimY + Math.sin(a) * wall / 2]);
  }
  const seg = o.seg ?? 32;
  const mk = (p) => {
    const g = lathe(p, seg, 0);
    if (o.warp) deform(g, (v) => o.warp(v), true);
    const out = crease(g, o.creaseDeg ?? 50);
    if (o.shade) tint(out, o.shade);
    return out;
  };
  const innerDown = [...[...inner].reverse(), [0, floorY]];
  if (o.inner && o.inner !== o.look) {
    b.add(mk([...outer, ...lip.slice(0, 3)]), o.look);
    b.add(mk([...lip.slice(2), ...innerDown]), o.inner);
  } else b.add(mk([...outer, ...lip, ...innerDown]), o.look);
  return {
    h: rimY,
    r: Math.max(...outer.map((p) => p[0])),
    floorY,
    rimY,
    inner,
    outer,
    innerR: (y) => y < floorY ? 0 : interpR(inner, y),
    outerR: (y) => interpR(outer, y)
  };
}
function shrinkIn(v, d) {
  const inner = v.inner.map(([r, y]) => [Math.max(0, r - d), y]);
  return { ...v, inner, innerR: (y) => Math.max(0, v.innerR(y) - d) };
}
function wrapLabel(b, o) {
  const m = labelPlate(b, { w: o.r * o.arc, h: o.h, text: o.text, bg: o.bg, fg: o.fg, plate: false, name: o.name });
  m.geometry.dispose();
  m.geometry = new CylinderGeometry(o.r, o.r, o.h, 28, 1, true, -o.arc / 2, o.arc);
  m.position.y += o.y;
  m.position.z -= 7e-4;
  return m;
}
function flatLabel(b, o) {
  const m = labelPlate(b.at({ p: o.p, r: o.r }), { w: o.w, h: o.h, text: o.text, bg: o.bg, fg: o.fg, plate: o.plate ?? false, name: o.name, t: 2e-3 });
  const g = new BoxGeometry(o.w, o.h, 5e-4);
  g.translate(0, 0, -25e-5);
  m.geometry.dispose();
  m.geometry = g;
  return m;
}
function barcode(b, p, r = [0, 0, 0]) {
  const f = b.at({ p, r });
  f.add(box(0.036, 0.024, 6e-4), "paper.white", { p: [0, 0, 3e-4] });
  let x = -0.015;
  let i = 0;
  while (x < 0.015) {
    const w = [8e-4, 16e-4, 11e-4, 24e-4][i++ % 4];
    f.add(box(w, 0.016, 4e-4), "ink", { p: [x + w / 2, 2e-3, 7e-4] });
    x += w + 12e-4;
  }
  f.mark("barcode", [0, 0, 1e-3]);
}
function arcBand(r0, r1, y0, y1, a, seg) {
  const g = lathe([[r0, y0], [r1, y0], [r1, y1], [r0, y1], [r0, y0]], seg, 0, -a / 2, a);
  const cap = (phi, end) => {
    const c = new PlaneGeometry(r1 - r0, y1 - y0);
    c.deleteAttribute("uv");
    c.translate((end ? -1 : 1) * (r0 + r1) / 2, (y0 + y1) / 2, 0);
    c.rotateY(phi + (end ? PI / 2 : -PI / 2));
    return c;
  };
  return merge([g, cap(-a / 2, false), cap(a / 2, true)], false);
}
function wrappedBarcode(b, r, y) {
  b.add(arcBand(r - 4e-4, r + 4e-4, y - 0.012, y + 0.012, 0.036 / r, 8), "paper.white");
  let x = -0.015;
  let i = 0;
  while (x < 0.015) {
    const w = [8e-4, 16e-4, 11e-4, 24e-4][i++ % 4];
    const bar = arcBand(r + 3e-4, r + 7e-4, y - 6e-3, y + 0.01, w / r, 1);
    bar.rotateY((x + w / 2) / r);
    b.add(bar, "ink");
    x += w + 12e-4;
  }
  b.mark("barcode", [0, y, r + 11e-4]);
}
function mound(b, o) {
  const s = o.size ?? 8e-3;
  const rnd = o.rnd;
  if (o.base !== false) {
    const prof = o.full ? [[0, 0], [1, 0], [1, 0.72], [0.82, 0.86], [0.45, 0.97], [0, 1]] : [[0, 0], [1, 0], [0.95, 0.35], [0.7, 0.72], [0.35, 0.94], [0, 1]];
    const g = lathe(prof, o.rect ? 24 : 14, 0);
    if (o.rect) squarify(g, o.rx * 0.97, o.rz * 0.97);
    else g.scale(o.rx, 1, o.rz);
    g.scale(1, o.h * 0.8, 1);
    deform(g, (v) => {
      v.y += (noise3(v.x * 90, v.z * 90, 3) - 0.5) * s * 0.6 * Math.min(1, v.y / (o.h * 0.2 + 1e-6));
    });
    b.add(faceted(g), o.look);
  }
  const look2 = o.look2 ?? o.look;
  const mats = [o.look, look2];
  for (let i = 0; i < o.n; i++) {
    const a = rnd() * TAU;
    const d = Math.sqrt(rnd()) * (o.spread ?? 0.92);
    const x = Math.cos(a) * d * o.rx;
    const z = Math.sin(a) * d * o.rz;
    const dn = o.rect ? Math.pow(Math.pow(Math.abs(x / o.rx), 4) + Math.pow(Math.abs(z / o.rz), 4), 0.25) : d;
    const y = o.h * 0.8 * (o.full ? 0.72 + 0.28 * Math.max(0, 1 - dn * dn) : Math.max(0, 1 - dn * dn) ** 0.8) + s * 0.25;
    const rot = [rnd() * TAU, rnd() * TAU, rnd() * TAU];
    const k = 0.7 + rnd() * 0.6;
    const m = rnd() < 0.5 ? 0 : 1;
    let g;
    if (o.kind === "diced") g = box(s * k, s * k * 0.9, s * k);
    else if (o.kind === "shred") {
      g = rod([-s * 1.1 * k, 0, 0], [s * 1.1 * k, 0, 0], s * 0.2, s * 0.16, 4);
      g.scale(1, 0.55, 1);
      deform(g, (v) => {
        v.y += Math.abs(v.x) * 0.35 * (i % 2 ? 1 : -1);
      });
    } else if (o.kind === "leaf") g = petal(s * 2.2 * k, s * 1.6 * k, { cup: 0.5, curl: 0.7, segU: 3, segV: 2 });
    else if (o.kind === "round") g = cyl(s * 0.9 * k, s * 0.28, 10);
    else g = blob(s * 0.6 * k, { seed: i + 3, amp: 0.35, detail: 0 });
    if (o.kind === "leaf") {
      g.deleteAttribute("color");
      g = thicken(g, s * 0.06);
    }
    const r2 = o.kind === "round" || o.kind === "shred" ? [(rnd() - 0.5) * 0.6, rot[1], (rnd() - 0.5) * 0.6] : rot;
    b.add(o.kind === "kernel" || o.kind === "leaf" ? g : faceted(g), mats[m], { p: [x, y, z], r: r2 });
  }
}
const skinHex = (p) => p.vc ? 16777215 : p.skin;
function capGeo(prof, f, side, s, cy, off) {
  const fPos = (y) => f(side > 0 ? PI / 2 : -PI / 2, y);
  const fNeg = (y) => f(side > 0 ? -PI / 2 : PI / 2, y);
  const pts = [];
  for (const [r, y] of prof) pts.push([r * fPos(y) * s, cy + (y - cy) * s]);
  for (let i = prof.length - 1; i >= 0; i--) {
    const [r, y] = prof[i];
    if (r < 1e-5) continue;
    pts.push([-r * fNeg(y) * s, cy + (y - cy) * s]);
  }
  const sh = new Shape();
  sh.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i][0], pts[i][1]);
  sh.closePath();
  const g = new ShapeGeometry(sh, 1);
  g.deleteAttribute("uv");
  g.rotateY(side > 0 ? -PI / 2 : PI / 2);
  g.translate(-side * off, 0, 0);
  return g;
}
function produce(b, p, rnd) {
  const raw = sc(p.prof, p.R, p.H);
  const y0 = Math.min(...raw.map((q) => q[1]));
  const prof = raw.map(([r, y]) => [r, y - y0]);
  const H = Math.max(...prof.map((q) => q[1]));
  const cy = H / 2;
  const f = p.f ?? (() => 1);
  let rMax = 0;
  for (const [r, y] of prof) for (let a = -PI; a < PI; a += PI / 8) rMax = Math.max(rMax, r * f(a, y));
  const frame = p.lie ? b.at({ p: [0, rMax, -H / 2], r: [PI / 2, 0, 0] }) : b;
  const seg = p.seg ?? 16;
  const skin = C(skinHex(p), p.fin ?? "satin");
  const rotLook = C(16777215, "matte");
  const rc = interpR(prof, cy);
  const top = prof[prof.length - 1][1];
  const ph = rnd() * 100;
  const skinGeo = (phi0, phiLen, segs) => {
    const g = lathe(prof, segs, 0, phi0, phiLen);
    radial(g, f);
    if (p.warp) deform(g, (v) => p.warp(v), true);
    const out = crease(g, 75);
    if (p.vc) paint(out, p.vc);
    if (p.shade) tint(out, p.shade);
    return out;
  };
  const rotGeo = (g0) => {
    const rg = g0.clone();
    deform(
      rg,
      (v) => {
        const n = noise3(v.x * 55 + ph, v.y * 55, v.z * 55, 17);
        const w = noise3(v.x * 260, v.y * 260, v.z * 260, 23);
        const rr = Math.hypot(v.x, v.z);
        const k = 1 - (n > 0.55 ? (n - 0.55) * 0.3 : 0) - (w - 0.5) * 0.02;
        if (rr > 1e-6) {
          v.x *= k;
          v.z *= k;
        }
      },
      true
    );
    const out = crease(rg, 75);
    paint(out, (x, y, z) => mixHex(p.vc ? p.vc(x, y, z) : p.skin, 6177318, 0.72));
    if (p.shade) tint(out, p.shade);
    tint(out, (x, y, z) => {
      const n = noise3(x * 55 + ph, y * 55, z * 55, 17);
      return n > 0.6 ? 0.3 : n > 0.53 ? 0.55 : 1;
    });
    return out;
  };
  const whole = frame.part("whole");
  const wg = skinGeo(0, TAU, seg);
  whole.part("skinW").add(wg, skin);
  whole.part("rotW").add(rotGeo(wg), rotLook);
  for (const side of [1, -1]) {
    const part = frame.part(side > 0 ? "halfA" : "halfB", { p: [side * rMax, 0, 0] });
    part.p.g.userData.cut = side * (p.cutOff ?? rMax * 0.7);
    part.p.g.userData.tilt = PI / 2;
    if (p.lie) part.p.g.userData.roll = rMax;
    if (p.cutTilt !== void 0) part.p.g.userData.tilt = p.cutTilt;
    const q = part.at({ p: [-side * rMax, 0, 0] });
    const g = skinGeo(side > 0 ? 0 : PI, PI, Math.ceil(seg / 2));
    q.part(side > 0 ? "skinA" : "skinB").add(g, skin);
    const rotP = part.part(side > 0 ? "rotA" : "rotB", { p: [-side * rMax, 0, 0] });
    rotP.add(rotGeo(g), rotLook);
    const ins = part.part(side > 0 ? "insideA" : "insideB", { p: [-side * rMax, 0, 0] });
    const layers = [[p.skin, 1], ...p.flesh];
    layers.forEach(([hex, s], i) => {
      const cg = capGeo(prof, f, side, s, cy, i * 4e-4);
      if (p.warp) deform(cg, (v) => p.warp(v), true);
      ins.add(cg, C(hex, i === 0 ? "satin" : "gloss"));
    });
    const off = layers.length * 4e-4;
    if (p.rays) {
      const L = rc * (p.flesh[p.flesh.length - 2]?.[1] ?? 0.9) * 0.95;
      for (let k = 0; k < p.rays.n; k++) {
        const t = k / p.rays.n * TAU;
        const g2 = box(4e-4, L, 16e-4);
        g2.translate(0, L / 2, 0);
        ins.add(g2, C(p.rays.hex), { p: [-side * (off + 1e-4), cy, 0], r: [PI / 2 - t, 0, 0] });
      }
    }
    if (p.seeds) {
      const sd = p.seeds;
      const sy = sd.y !== void 0 ? sd.y * H : cy;
      const put = (n, ring) => {
        for (let k = 0; k < n; k++) {
          const t = k / n * TAU + 0.3;
          const u = Math.cos(t) * ring * rc;
          const v = sy + Math.sin(t) * ring * (H / 2) * 0.85;
          ins.add(ellipsoid(sd.size * 0.35, sd.size, sd.size * 0.6, 6, 4), C(sd.hex, "gloss"), { p: [-side * off, v, side * u], r: [Math.sin(t) * 0.6, 0, 0] });
        }
      };
      put(sd.n, sd.ring);
      if (sd.n2) put(sd.n2, sd.ring2 ?? sd.ring * 0.5);
    }
    if (p.dents) {
      for (let k = 0; k < p.dents.n; k++) {
        const a = k / p.dents.n * PI + 0.35 + rnd() * 0.5 + (side > 0 ? -PI / 2 : PI / 2);
        const y = H * (0.18 + (k * 0.37 + rnd() * 0.3) % 1 * 0.64);
        const r = interpR(prof, y) * f(a, y);
        const sz = p.dents.size * (0.8 + rnd() * 0.4);
        q.add(faceted(ellipsoid(sz, sz * 0.8, sz * 0.3, 7, 4)), C(p.dents.hex, "matte"), { p: [Math.cos(a) * (r - sz * 0.3 + 5e-4), y, Math.sin(a) * (r - sz * 0.3 + 5e-4)], r: aim([Math.cos(a), 0, Math.sin(a)]) });
      }
    }
    if (side > 0 && p.extra) p.extra(q, top, rnd);
    if (p.both) p.both(q, side, rnd);
  }
  frame.mark("cut", [0, cy, 0], aim([1, 0, 0]));
  b.mark("grip", [0, p.lie ? rMax : H * 0.5, 0], gripRot([0, 1, 0], [0, 0, 1]));
  b.mark("top", [0, p.lie ? rMax * 2 : H, 0]);
}
function syncSkins(root) {
  const cut = !!root.userData.cutV;
  const rot = !!root.userData.rotV;
  vis(root, "spotA", rot);
  vis(root, "spotB", rot);
  vis(root, "insideA", cut);
  vis(root, "insideB", cut);
  const healthy = !rot || !root.getObjectByName("rotW");
  vis(root, "skinW", !cut && healthy);
  vis(root, "rotW", !cut && rot);
  for (const n of ["skinA", "skinB"]) vis(root, n, cut && healthy);
  for (const n of ["rotA", "rotB"]) vis(root, n, cut && rot);
}
function applyCut(root, v) {
  root.userData.cutV = v;
  syncSkins(root);
  for (const n of ["halfA", "halfB"]) {
    const p = root.getObjectByName(n);
    if (!p) continue;
    const r = rest(p);
    const off = p.userData.cut ?? 0;
    const tilt = p.userData.tilt ?? 0.5;
    p.position.x = r.p[0] + (v ? off : 0);
    const roll = p.userData.roll;
    if (roll !== void 0) {
      p.rotation.y = r.r[1] + (v ? -Math.sign(off) * tilt : 0);
      p.position.y = r.p[1] - (v ? roll * Math.sin(tilt) : 0);
    } else p.rotation.z = r.r[2] + (v ? -Math.sign(off) * tilt : 0);
  }
}
function applyRotten(root, v, skin, fin = "satin") {
  const base = C(skin, fin);
  const rot = C(mixHex(skin, 4864032, 0.84), "matte");
  for (const n of ["halfA", "halfB", "whole"]) {
    const h = root.getObjectByName(n);
    if (h) h.scale.y = v ? 0.9 : 1;
    h?.traverse((o) => {
      const m = o;
      if (!m.isMesh) return;
      if (m.userData.skin === void 0) m.userData.skin = m.material === base;
      if (m.userData.skin) m.material = v ? rot : base;
    });
  }
  root.userData.rotV = v;
  syncSkins(root);
}
const stem = (b, y, len, r, look, bend = 0.3) => b.add(
  sweep(
    [
      [0, y - len * 0.2, 0],
      [len * bend * 0.3, y + len * 0.5, 0],
      [len * bend, y + len, 0]
    ],
    (t) => r * (1 - 0.3 * t),
    { seg: 5, radial: 6 }
  ),
  look
);
function sepals(b, at, n, len, wid, look, tilt, curl = 0.3, rnd) {
  for (let i = 0; i < n; i++) {
    const g = petal(len * (rnd ? 0.8 + rnd() * 0.4 : 1), wid, { cup: 0.35, curl, segU: 4, segV: 2 });
    g.deleteAttribute("color");
    g.rotateX(tilt + (rnd ? (rnd() - 0.5) * 0.3 : 0));
    g.rotateY(i / n * TAU + (rnd ? rnd() * 0.3 : 0));
    b.add(thicken(g, Math.max(4e-4, wid * 0.05)), look, { p: at });
  }
}
function banana(b) {
  const L = 0.1;
  const rr = (t) => 0.018 * Math.pow(Math.sin(PI * (0.06 + 0.88 * t)), 0.55);
  const path = (t) => {
    const x = -L + 2 * L * t;
    return [x, 0.0185 + 0.04 * (x / L) ** 2, 0];
  };
  const section = (a) => {
    const k = 1 + 0.07 * Math.cos(5 * a);
    return [Math.cos(a) * k, Math.sin(a) * k];
  };
  const shadeB = (x) => x < -L * 0.9 ? [0.32, 0.2, 0.1] : x < -L * 0.82 ? [0.7, 0.55, 0.32] : x > L * 0.88 ? [0.62, 0.7, 0.38] : 0.92 + 0.08 * Math.cos(x * 40);
  const skinMat = C(15979066);
  const sweepGeo = (ta, tb, caps, n) => {
    const pts = [];
    for (let i = 0; i <= n; i++) pts.push(path(ta + i / n * (tb - ta)));
    const g = sweep(pts, (s) => rr(ta + s * (tb - ta)), { seg: n * 2, radial: 10, section, up: [0, 1, 0], caps });
    tint(g, (x) => shadeB(x));
    return crease(g, 70);
  };
  b.part("whole").part("skinW").add(sweepGeo(0, 1, ["round", "round"], 12), skinMat);
  for (const side of [1, -1]) {
    const part = b.part(side > 0 ? "halfA" : "halfB");
    part.p.g.userData.cut = side * 0.012;
    part.p.g.userData.tilt = 0;
    const t0 = side > 0 ? 0.5 : 0;
    part.part(side > 0 ? "skinA" : "skinB").add(sweepGeo(t0, t0 + 0.5, side > 0 ? [true, "round"] : ["round", true], 6), skinMat);
    const cx = -side * 6e-4;
    const cyb = path(0.5)[1];
    const fl = disc(rr(0.5) * 0.86, 14);
    fl.rotateZ(side > 0 ? PI / 2 : -PI / 2);
    part.add(fl, C(15985360, "satin"), { p: [cx, cyb, 0] });
    const core = disc(rr(0.5) * 0.34, 10);
    core.rotateZ(side > 0 ? PI / 2 : -PI / 2);
    part.add(core, C(14864282, "satin"), { p: [cx - side * 3e-4, cyb, 0] });
    for (let k = 0; k < 3; k++) {
      const a = k / 3 * TAU + 0.5;
      const sd = disc(11e-4, 6);
      sd.rotateZ(side > 0 ? PI / 2 : -PI / 2);
      part.add(sd, C(6965802, "matte"), { p: [cx - side * 6e-4, cyb + Math.sin(a) * 28e-4, Math.cos(a) * 28e-4] });
    }
    const tip = path(side > 0 ? 1 : 0);
    if (side > 0) part.add(rod([tip[0] - 4e-3, tip[1], 0], [tip[0] + 0.014, tip[1] + 0.012, 0], 45e-4, 35e-4, 6), C(6969898, "matte"));
    else part.add(sphere(42e-4, 8, 6), C(3022868, "matte"), { p: [tip[0] - 55e-4, tip[1] + 15e-4, 0] });
    const rotP = part.part(side > 0 ? "spotA" : "spotB");
    for (let k = 0; k < 4; k++) {
      const t = t0 + 0.1 + k * 0.1;
      const p = path(t);
      const a = 0.8 + k * 0.5;
      rotP.add(faceted(ellipsoid(5e-3, 4e-3, 15e-4, 6, 4)), C(3811860, "matte"), { p: [p[0], p[1] + Math.sin(a) * rr(t), Math.cos(a) * rr(t)], r: aim([0, Math.sin(a), Math.cos(a)]) });
    }
  }
  b.mark("cut", [0, path(0.5)[1], 0], aim([1, 0, 0]));
  b.mark("grip", [0, 0.02, 0], gripRot([0, 1, 0], [0, 0, 1]));
  b.mark("top", [0, 0.04, 0]);
}
function grapes(b, rnd) {
  const BR = 0.0105;
  const rings = [
    [0.09, 0.028, 9],
    [0.071, 0.022, 7],
    [0.053, 0.015, 5],
    [0.034, 8e-3, 3],
    [0.0105, 0, 1]
  ];
  const pos = [];
  rings.forEach(([y, r, n], j) => {
    for (let k = 0; k < n; k++) {
      const a = k / n * TAU + j * 0.7 + (rnd() - 0.5) * 0.2;
      const d = r * (0.94 + rnd() * 0.12);
      pos.push([Math.cos(a) * d, y + (rnd() - 0.5) * 3e-3, Math.sin(a) * d]);
    }
  });
  const stalk = C(8022586, "matte");
  for (const side of [1, -1]) {
    const part = b.part(side > 0 ? "halfA" : "halfB");
    part.p.g.userData.cut = side * 0.02;
    part.p.g.userData.tilt = 0;
    const berries = [];
    const stems = [];
    for (const p of pos) {
      if ((p[0] > 1e-6 ? 1 : p[0] < -1e-6 ? -1 : 1) !== side) continue;
      const k = 0.94 + rnd() * 0.12;
      berries.push(ellipsoid(BR * k, BR * 1.1 * k, BR * k, 9, 6).translate(p[0], p[1], p[2]));
      const hub = [p[0] * 0.25, p[1] + BR * 1.3, p[2] * 0.25];
      stems.push(rod(hub, [p[0] * 0.8, p[1] + BR * 0.7, p[2] * 0.8], 11e-4, 13e-4, 4));
    }
    part.add(merge(berries, false), C(6957658, "gloss"));
    if (side > 0) {
      stems.push(
        sweep(
          [
            [0, 0.03, 0],
            [0, 0.07, 0],
            [1e-3, 0.1, 0],
            [3e-3, 0.122, 0],
            [0.012, 0.138, 0]
          ],
          (t) => 18e-4 + 1e-3 * t,
          { seg: 8, radial: 5 }
        )
      );
      const lg = petal(0.034, 0.028, { cup: 0.3, curl: 0.25, segU: 4, segV: 2, round: 0.4 });
      lg.deleteAttribute("color");
      lg.rotateX(-0.35);
      lg.rotateZ(-0.5);
      part.add(thicken(lg, 6e-4), "foliage.leaf", { p: [6e-3, 0.126, -2e-3] });
    }
    part.add(merge(stems, false), stalk);
    const rotP = part.part(side > 0 ? "spotA" : "spotB");
    for (let k = 0; k < 3; k++) {
      const p = pos.filter((q) => (q[0] >= 0 ? 1 : -1) === side)[k * 2 + 1];
      if (p) rotP.add(ellipsoid(BR * 1.03, BR * 1.13, BR * 1.03, 9, 6), C(4074016, "matte"), { p });
    }
  }
  b.mark("cut", [0, 0.06, 0], aim([1, 0, 0]));
  b.mark("grip", [0, 0.12, 0], gripRot([0, 1, 0], [0, 0, 1]));
  b.mark("top", [0, 0.14, 0]);
}
function pineEye(a, y) {
  const u = a / TAU * 12;
  const v = y / 0.17 * 8;
  const p = u + v;
  const q = u - v;
  const fp = Math.abs(p - Math.round(p));
  const fq = Math.abs(q - Math.round(q));
  return clamp01(Math.min(fp, fq) * 2.2) ** 0.6;
}
const FRUITS = {
  apple: {
    R: 0.04,
    H: 0.087,
    seg: 22,
    // taller than wide, widest at mid height, 7 mm stem well and a small dimple underneath
    prof: [[0, 0.07], [0.3, 0.02], [0.55, 0], [0.78, 0.07], [0.93, 0.2], [0.99, 0.37], [1, 0.5], [0.97, 0.64], [0.9, 0.78], [0.76, 0.9], [0.56, 0.98], [0.36, 1], [0.2, 0.96], [0.08, 0.925], [0, 0.92]],
    skin: 13116970,
    fin: "gloss",
    // deep red with a yellow-green blush on the -X side and faint streaks
    vc: (x, y, z) => {
      const a = Math.atan2(z, x);
      const streak = noise3(Math.cos(a) * 6, y * 14, Math.sin(a) * 6, 1);
      const blush = 0.85 * clamp01((-Math.cos(a - 0.4) - 0.5) * 2.4 + (streak - 0.5) * 0.9);
      return mixHex(mixHex(13116970, 11017250, clamp01(streak * 1.4 - 0.4)), 13156938, blush * clamp01(0.4 + y / 0.06));
    },
    shade: (_x, y) => 0.82 + 0.18 * clamp01(y / 0.05),
    flesh: [[16183250, 0.95], [15391920, 0.3]],
    seeds: { hex: 4860440, n: 5, ring: 0.17, size: 45e-4 },
    extra: (b, top) => {
      stem(b, top, 0.02, 18e-4, "wood.dark", 0.3);
      const lg = petal(0.03, 0.016, { cup: 0.4, curl: 0.5, segU: 4, segV: 2 });
      lg.deleteAttribute("color");
      lg.rotateZ(-1);
      b.add(thicken(lg, 6e-4), "foliage.leaf", { p: [2e-3, top + 9e-3, 0] });
    }
  },
  orange: {
    R: 0.042,
    H: 0.078,
    // slightly oblate sphere (height 0.93 x width), round shoulders, small dimple at the stem and the navel
    prof: [[0, 0.012], [0.14, 6e-3], [0.33, 0.022], [0.55, 0.07], [0.74, 0.15], [0.88, 0.25], [0.97, 0.37], [1, 0.5], [0.97, 0.63], [0.88, 0.75], [0.74, 0.85], [0.55, 0.93], [0.33, 0.978], [0.14, 0.994], [0, 0.985]],
    seg: 30,
    skin: 15895070,
    // pitted peel: fine dimples (tiny radial dents) + speckled shading
    f: (a, y) => 1 - 0.012 * noise3(Math.cos(a) * 40, y * 520, Math.sin(a) * 40, 2),
    shade: (x, y, z) => (0.86 + 0.14 * noise3(x * 420, y * 420, z * 420, 2)) * (0.84 + 0.16 * clamp01(y / 0.035)),
    flesh: [[16643042, 0.95], [16229178, 0.84], [16643042, 0.1]],
    rays: { hex: 16508616, n: 10 },
    extra: (b, top) => {
      b.add(cyl(45e-4, 3e-3, 8), "foliage.dark", { p: [0, top - 15e-4, 0] });
      sepals(b, [0, top + 2e-3, 0], 5, 6e-3, 4e-3, "foliage.dark", 1.4, 0.2);
    }
  },
  banana: "banana",
  watermelon: {
    R: 0.12,
    H: 0.3,
    seg: 24,
    lie: true,
    prof: [[0, 0], [0.4, 0.03], [0.8, 0.14], [0.97, 0.32], [1, 0.5], [0.97, 0.68], [0.8, 0.86], [0.4, 0.97], [0, 1]],
    skin: 8831578,
    shade: (x, y, z) => Math.sin(Math.atan2(z, x) * 9 + noise3(x * 20, y * 12, z * 20, 4) * 2.4) > 0.05 ? 0.4 : 1,
    flesh: [[4160044, 0.985], [15660239, 0.95], [15218762, 0.87]],
    seeds: { hex: 1972760, n: 12, ring: 0.55, size: 6e-3, n2: 7, ring2: 0.3 },
    extra: (b, top) => {
      b.add(cyl(0.012, 4e-3, 12, 9e-3), C(6978106, "matte"), { p: [0, top - 3e-3, 0] });
      stem(b, top, 0.026, 55e-4, "foliage.dry", 0.6);
    }
  },
  pineapple: {
    R: 0.058,
    H: 0.17,
    seg: 36,
    // barrel tapered at both ends, 18 rings so the diamond eyes resolve
    prof: [[0, 0], [0.45, 5e-3], [0.72, 0.04], [0.86, 0.1], [0.94, 0.17], [0.98, 0.25], [1, 0.33], [1, 0.42], [0.99, 0.5], [0.97, 0.58], [0.94, 0.65], [0.89, 0.72], [0.83, 0.79], [0.75, 0.85], [0.64, 0.9], [0.5, 0.95], [0.32, 0.985], [0, 1]],
    skin: 13144110,
    f: (a, y) => 1 + 0.045 * pineEye(a, y),
    vc: (x, y, z) => {
      const e = pineEye(Math.atan2(z, x), y);
      return mixHex(5921316, e > 0.55 ? 14197306 : 11565610, clamp01(e * 1.6 - 0.1));
    },
    flesh: [[16445632, 0.93], [16109374, 0.86], [16181160, 0.24]],
    // crown split with the fruit: each half carries the leaves on its own side
    both: (b, side, rnd) => {
      const top = 0.17;
      const crown = (n, len, wid, tilt, curl, a0) => {
        for (let i = 0; i < n; i++) {
          const g = petal(len * (0.8 + rnd() * 0.4), wid, { cup: 0.35, curl, segU: 4, segV: 2 });
          g.deleteAttribute("color");
          g.rotateX(tilt + (rnd() - 0.5) * 0.3);
          g.rotateY(a0 + (i + 0.5) / n * PI + (side > 0 ? 0 : PI));
          b.add(thicken(g, 9e-4), 5212730, { p: [0, top - 4e-3, 0] });
        }
      };
      crown(4, 0.085, 0.022, 0.7, -0.25, 0);
      crown(3, 0.11, 0.02, 0.25, -0.2, 0.3);
    }
  },
  pear: {
    R: 0.037,
    H: 0.1,
    seg: 22,
    prof: [[0, 0.03], [0.35, 4e-3], [0.66, 0.012], [0.88, 0.06], [0.99, 0.15], [0.98, 0.25], [0.9, 0.36], [0.76, 0.47], [0.62, 0.58], [0.53, 0.7], [0.46, 0.82], [0.36, 0.92], [0.2, 0.985], [0, 0.97]],
    skin: 12174922,
    shade: (x, y, z) => 0.9 + 0.1 * noise3(x * 120, y * 120, z * 120, 5),
    flesh: [[16118230, 0.94]],
    seeds: { hex: 4860440, n: 4, ring: 0.14, size: 4e-3, y: 0.32 },
    extra: (b, top) => stem(b, top, 0.02, 18e-4, "wood.dark", 0.4)
  },
  lemon: {
    R: 0.03,
    H: 0.1,
    seg: 18,
    lie: true,
    prof: [[0, 0], [0.12, 5e-3], [0.17, 0.035], [0.3, 0.075], [0.62, 0.17], [0.88, 0.3], [1, 0.5], [0.88, 0.7], [0.62, 0.83], [0.3, 0.925], [0.17, 0.965], [0.12, 0.995], [0, 1]],
    skin: 15979066,
    shade: (x, y, z) => 0.92 + 0.08 * noise3(x * 300, y * 300, z * 300, 6),
    flesh: [[16643804, 0.93], [16180346, 0.84], [16643804, 0.1]],
    rays: { hex: 16643024, n: 8 }
  },
  strawberry: {
    R: 0.022,
    H: 0.042,
    // rounded heart: blunt tip, full body, soft shoulders curving in to the calyx
    prof: [[0, 0], [0.16, 0.03], [0.38, 0.13], [0.6, 0.29], [0.8, 0.48], [0.95, 0.66], [1, 0.8], [0.92, 0.91], [0.7, 0.975], [0.36, 1], [0, 0.99]],
    seg: 20,
    skin: 13639726,
    fin: "gloss",
    shade: (_x, y) => 0.8 + 0.2 * clamp01(y / 0.02),
    // achenes: small yellow seeds set in shallow pits over the surface (on both halves)
    both: (b, side, rnd) => {
      const prof = [[0, 0], [0.16, 0.03], [0.38, 0.13], [0.6, 0.29], [0.8, 0.48], [0.95, 0.66], [1, 0.8], [0.92, 0.91], [0.7, 0.975], [0.36, 1], [0, 0.99]];
      const pr = sc(prof, 0.022, 0.042);
      const seeds = [];
      for (let row = 0; row < 7; row++) {
        const y = 4e-3 + row * 47e-4;
        const r = interpR(pr.slice(0, 8), y);
        const n = Math.max(3, Math.round(PI * r / 6e-3));
        for (let k = 0; k < n; k++) {
          const a = (side > 0 ? 0 : PI) + (k + 0.5 + row % 2 * 0.5) / n * PI * 0.96 + (rnd() - 0.5) * 0.08;
          const nx = Math.sin(a);
          const nz = Math.cos(a);
          const g = ellipsoid(8e-4, 12e-4, 5e-4, 4, 3);
          g.lookAt(new Vector3(nx, 0.25, nz));
          g.translate(nx * (r + 1e-4), y, nz * (r + 1e-4));
          seeds.push(g);
        }
      }
      b.add(merge(seeds, false), C(15913834, "satin"));
    },
    flesh: [[15886962, 0.86], [16507104, 0.4]],
    extra: (b, top) => {
      sepals(b, [0, top - 1e-3, 0], 7, 0.019, 8e-3, "foliage.leaf", 1.2, 0.6);
      stem(b, top, 0.01, 15e-4, "foliage.dark", 0.2);
    }
  },
  grapes: "grapes",
  coconut: {
    R: 0.055,
    H: 0.11,
    seg: 44,
    // slightly ovoid with three faint ridges, rounded crown carrying the eyes
    prof: [[0, 0.03], [0.4, 5e-3], [0.66, 0.04], [0.86, 0.13], [0.97, 0.28], [1, 0.45], [0.98, 0.58], [0.9, 0.73], [0.74, 0.86], [0.5, 0.95], [0.3, 0.985], [0.15, 0.99], [0, 0.985]],
    skin: 7031342,
    fin: "matte",
    // three faint ridges plus shaggy fibre bundles: fine raised strands running pole to pole
    f: (a, y) => 1 + 0.035 * Math.max(0, Math.cos(a * 3)) * Math.sin(PI * clamp01(y / 0.11)) + 0.035 * (noise3(Math.cos(a) * 30, y * 7, Math.sin(a) * 30, 8) - 0.5) * Math.sin(PI * clamp01(y / 0.11)),
    // hairy husk: thin light and dark fibre streaks along the meridians, bald darker crown
    vc: (x, y, z) => {
      const a = Math.atan2(z, x);
      const n = noise3(Math.cos(a) * 30, y * 7, Math.sin(a) * 30, 8);
      const m = noise3(Math.cos(a) * 60, y * 14, Math.sin(a) * 60, 9);
      const fib = n > 0.6 ? 11569752 : n < 0.36 ? 3811094 : mixHex(6176808, 9069632, m);
      return mixHex(fib, 4862496, clamp01((y - 0.09) / 0.02));
    },
    flesh: [[16513263, 0.9], [15261894, 0.72]],
    extra: (b, top) => {
      for (let i = 0; i < 3; i++) {
        const a = i / 3 * TAU + PI / 2;
        b.add(faceted(ellipsoid(55e-4, 28e-4, 45e-4, 7, 4)), C(1971212, "matte"), { p: [Math.cos(a) * 85e-4, top - 16e-4, Math.sin(a) * 85e-4], r: [0, -a, 0] });
      }
    }
  }
};
const FRUIT_SKIN = { banana: [15979066, "satin"], grapes: [6957658, "gloss"] };
const VEGGIES = {
  carrot: {
    R: 0.0165,
    H: 0.135,
    lie: true,
    prof: [[0, 0], [0.22, 0.08], [0.6, 0.45], [0.88, 0.8], [1, 0.95], [0.75, 1], [0, 1]],
    skin: 15694366,
    shade: (x, y) => Math.sin(y * 300) > 0.85 ? 0.82 : 1,
    flesh: [[16095802, 0.9], [16233818, 0.45]],
    extra: (b, top, rnd) => sepals(b, [0, top - 4e-3, 0], 6, 0.065, 0.016, "foliage.leaf", 0.35, -0.2, rnd)
  },
  tomato: {
    R: 0.038,
    H: 0.057,
    seg: 24,
    // oblate (h / w about 0.75) with shallow ribbing, lighter orange-red than the apple
    prof: [[0, 0.05], [0.35, 0.01], [0.62, 0.02], [0.85, 0.12], [0.98, 0.32], [1, 0.48], [0.95, 0.68], [0.82, 0.85], [0.6, 0.97], [0.36, 1], [0.15, 0.97], [0, 0.94]],
    skin: 15222058,
    fin: "gloss",
    f: (a, y) => 1 + 0.035 * Math.cos(a * 6) * clamp01(y / 0.03),
    shade: (_x, y) => 0.88 + 0.12 * clamp01(y / 0.04),
    flesh: [[15226954, 0.92], [15759970, 0.35]],
    seeds: { hex: 15781984, n: 6, ring: 0.52, size: 4e-3 },
    extra: (b, top) => {
      sepals(b, [0, top + 1e-3, 0], 5, 0.02, 8e-3, "foliage.leaf", 1.35, 0.3);
      stem(b, top, 0.01, 18e-4, "foliage.dark", 0.2);
    }
  },
  cucumber: {
    R: 0.02,
    H: 0.21,
    seg: 12,
    lie: true,
    prof: [[0, 0], [0.5, 0.02], [0.9, 0.08], [1, 0.2], [1.02, 0.35], [1, 0.5], [1.02, 0.65], [1, 0.8], [0.9, 0.92], [0.5, 0.98], [0, 1]],
    skin: 3103266,
    fin: "matte",
    f: (a, y) => 1 + (noise3(Math.cos(a) * 3, y * 90, Math.sin(a) * 3, 14) > 0.68 ? 0.09 : 0),
    shade: (x, y, z) => (Math.abs(Math.sin(Math.atan2(z, x) * 2 + 0.4)) > 0.86 ? 1.75 : 1) * (0.92 + 0.08 * noise3(x * 200, y * 60, z * 200, 9)),
    flesh: [[13624224, 0.92]],
    seeds: { hex: 15791320, n: 8, ring: 0.45, size: 3e-3 }
  },
  onion: {
    R: 0.042,
    H: 0.085,
    prof: [[0, 0], [0.5, 0.04], [0.9, 0.22], [1, 0.45], [0.85, 0.7], [0.4, 0.88], [0.12, 0.97], [0.05, 1.08], [0, 1.1]],
    skin: 13208138,
    shade: (x, y, z) => 0.84 + 0.16 * Math.abs(Math.sin(Math.atan2(z, x) * 6 + y * 20)),
    flesh: [[16248564, 0.94], [12094126, 0.86], [16248564, 0.81], [12094126, 0.68], [16248564, 0.63], [12094126, 0.5], [16248564, 0.45], [13147328, 0.3], [16248564, 0.25]],
    both: (b, side) => {
      for (let k = 0; k < 5; k++) {
        const a = k / 5 * PI + (side > 0 ? -PI / 2 : PI / 2) + 0.3;
        const d = [Math.cos(a), 0, Math.sin(a)];
        b.add(
          sweep([[d[0] * 3e-3, 4e-3, d[2] * 3e-3], [d[0] * 0.01, 15e-4, d[2] * 0.01], [d[0] * (0.016 + k * 2e-3), 8e-4, d[2] * (0.016 + k * 2e-3)]], (t) => 9e-4 * (1 - 0.6 * t), { seg: 4, radial: 4 }),
          C(14206106, "matte")
        );
      }
    }
  },
  lettuce: {
    R: 0.045,
    H: 0.105,
    seg: 18,
    // rounded pale heart, cupped ruffled outer leaves curling up around it
    prof: [[0, 0], [0.5, 0.03], [0.85, 0.15], [1, 0.4], [0.96, 0.64], [0.78, 0.86], [0.42, 0.98], [0, 1]],
    skin: 11850856,
    fin: "leaf",
    f: (a, y) => 1 + 0.05 * Math.sin(a * 5 + y * 40),
    flesh: [[15134904, 0.93], [16054492, 0.6]],
    both: (b, side, rnd) => {
      const leaf = (len, wid, base, tip, ruffle, curl, bulge) => {
        const g = petal(len, wid, { cup: 0.9, curl, round: 1, segU: 6, segV: 6, base, tip });
        deform(g, (v) => {
          const e = Math.min(1, Math.abs(v.x) / (wid * 0.5)) ** 2;
          v.z += bulge * Math.sin(PI * clamp01(v.y / len)) ** 0.8;
          v.z += e * ruffle * Math.sin(v.y * 160 + v.x * 90);
          v.y += e * ruffle * 0.5 * Math.cos(v.x * 140);
        });
        return faceted(g);
      };
      const mat = doubleSided("vc.leaf");
      for (let i = 0; i < 7; i++) {
        const t = i / 7 * TAU + 0.2;
        if ((Math.cos(t) >= 0 ? 1 : -1) !== side) continue;
        const g = leaf(0.13 + rnd() * 0.025, 0.12, 13690010, 6200880, 6e-3, 0.12, 0.026);
        g.rotateX(0.18 + rnd() * 0.1);
        g.rotateY(Math.atan2(Math.cos(t), Math.sin(t)));
        b.add(g, mat, { p: [Math.cos(t) * 0.03, 4e-3, Math.sin(t) * 0.03] });
      }
      for (let i = 0; i < 5; i++) {
        const t = i / 5 * TAU + 0.8;
        if ((Math.cos(t) >= 0 ? 1 : -1) !== side) continue;
        const g = leaf(0.11 + rnd() * 0.02, 0.1, 14478512, 9225284, 4e-3, -0.1, 0.016);
        g.rotateX(0.12 + rnd() * 0.08);
        g.rotateY(Math.atan2(Math.cos(t), Math.sin(t)));
        b.add(g, mat, { p: [Math.cos(t) * 0.03, 0.014, Math.sin(t) * 0.03] });
      }
    }
  },
  pepper: {
    R: 0.042,
    H: 0.095,
    seg: 32,
    // four lobes, pinched bottom with four bumps (warp), sunken stem cup
    prof: [[0, 0.1], [0.3, 0.07], [0.6, 0.03], [0.84, 0.1], [0.97, 0.3], [1, 0.5], [0.98, 0.7], [0.92, 0.86], [0.72, 0.97], [0.45, 1], [0.3, 0.97], [0.18, 0.9], [0, 0.88]],
    skin: 13642270,
    fin: "gloss",
    f: (a) => 1 + 0.12 * Math.cos(a * 4),
    warp: (v) => {
      const a = Math.atan2(v.z, v.x);
      const k = clamp01(1 - v.y / 0.03);
      v.y -= 65e-4 * k * Math.max(0, Math.cos(a * 4)) ** 2 - 65e-4 * k;
    },
    shade: (x, y, z) => 0.8 + 0.2 * (0.5 + 0.5 * Math.cos(Math.atan2(z, x) * 4)) * clamp01(y / 0.02 + 0.3),
    flesh: [[15222842, 0.94], [16511976, 0.86]],
    seeds: { hex: 16314584, n: 6, ring: 0.14, size: 4e-3, y: 0.7 },
    extra: (b, top) => {
      b.add(cyl(9e-3, 7e-3, 8), "foliage.dark", { p: [0, top - 3e-3, 0] });
      stem(b, top + 3e-3, 0.024, 35e-4, "foliage.dark", 0.45);
    }
  },
  potato: {
    R: 0.033,
    H: 0.1,
    lie: true,
    prof: [[0, 0], [0.55, 0.06], [0.9, 0.25], [1, 0.5], [0.9, 0.75], [0.55, 0.94], [0, 1]],
    skin: 12093274,
    fin: "matte",
    f: (a, y) => 1 + 0.16 * (noise3(Math.cos(a) * 2, y * 30, Math.sin(a) * 2, 10) - 0.5),
    shade: (x, y, z) => noise3(x * 260, y * 260, z * 260, 11) > 0.8 ? 0.7 : 0.92 + 0.08 * noise3(x * 90, y * 90, z * 90, 12),
    flesh: [[15983272, 0.95]],
    dents: { n: 3, size: 35e-4, hex: 5913120 }
  },
  broccoli: {
    R: 0.016,
    H: 0.05,
    seg: 12,
    // tapered stalk that flares into four sub-stalks under a dense floret crown (~60 % of the height)
    prof: [[0, 0], [0.9, 0], [0.84, 0.08], [0.7, 0.5], [0.76, 0.8], [1, 0.97], [0, 1]],
    skin: 10274922,
    fin: "leaf",
    flesh: [[13952678, 0.9]],
    both: (b, side, rnd) => {
      const stalk = C(10274922, "leaf");
      for (let k = 0; k < 4; k++) {
        const a = k / 4 * TAU + PI / 4;
        if ((Math.cos(a) >= 0 ? 1 : -1) !== side) continue;
        b.add(sweep([[0, 0.044, 0], [Math.cos(a) * 0.012, 0.06, Math.sin(a) * 0.012], [Math.cos(a) * 0.026, 0.076, Math.sin(a) * 0.026]], (t) => 62e-4 * (1 - 0.4 * t), { seg: 5, radial: 6 }), stalk);
      }
      const n = 28;
      for (let i = 0; i < n; i++) {
        const u = (i + 0.5) / n;
        const phi = Math.acos(1 - u * 1.34);
        const th = i * 2.39996;
        const x = Math.cos(th) * Math.sin(phi) * 0.044;
        const z = Math.sin(th) * Math.sin(phi) * 0.044;
        if ((x >= 0 ? 1 : -1) !== side) continue;
        const y = 0.08 + Math.cos(phi) * 0.036;
        const r = 0.0185 - 4e-3 * u;
        const g = blob(r, { seed: 30 + i, amp: 0.28, detail: 1 });
        tint(g, (px, py, pz) => 0.78 + 0.28 * noise3(px * 300, py * 300, pz * 300, i));
        b.add(faceted(g), C(i % 3 ? 5147186 : 4160042, "leaf"), { p: [x, y, z], r: [rnd() * 0.4, rnd() * 3, 0] });
      }
    }
  },
  eggplant: {
    R: 0.036,
    H: 0.2,
    lie: true,
    prof: [[0, 0], [0.5, 0.03], [0.9, 0.12], [1, 0.3], [0.88, 0.55], [0.62, 0.78], [0.45, 0.92], [0.3, 1], [0, 1]],
    skin: 4859216,
    fin: "gloss",
    flesh: [[15787712, 0.92]],
    seeds: { hex: 12098154, n: 10, ring: 0.45, size: 28e-4 },
    extra: (b, top) => {
      sepals(b, [0, top - 2e-3, 0], 5, 0.035, 0.024, 5208626, 2.15, 0.3);
      stem(b, top, 0.03, 4e-3, C(5208626), 0.3);
    }
  },
  pumpkin: {
    R: 0.15,
    H: 0.2,
    seg: 30,
    prof: [[0, 0.04], [0.5, 0], [0.85, 0.1], [1, 0.4], [0.92, 0.75], [0.55, 0.95], [0.1, 0.9], [0, 0.88]],
    skin: 15237674,
    f: (a) => 0.92 + 0.08 * Math.abs(Math.cos(a * 5)),
    shade: (x, y, z) => 0.82 + 0.18 * Math.abs(Math.cos(Math.atan2(z, x) * 5)),
    flesh: [[15900736, 0.93], [15253616, 0.7]],
    seeds: { hex: 16050896, n: 10, ring: 0.42, size: 8e-3 },
    cutOff: 0.015,
    cutTilt: 0.12,
    extra: (b, top) => {
      b.add(
        sweep(
          [
            [0, top - 0.01, 0],
            [4e-3, top + 0.03, 0],
            [0.018, top + 0.05, 0]
          ],
          (t) => 0.013 * (1 - 0.35 * t) * (t < 0.15 ? 1.4 : 1),
          { seg: 6, radial: 7 }
        ),
        C(6973998, "matte")
      );
    }
  }
};
const BUN = 14260031;
const PATTY = [13660282, 10507834, 7028262, 3021844];
function ringDisc(R, seg, rings, down = false) {
  return surface(seg, rings, (u, v) => [Math.cos(u * TAU) * v * R, 0, Math.sin(u * TAU) * v * R], { closedU: true, flip: down });
}
const crumb = (R) => (x, _y, z) => {
  const n = noise3(x * 420, z * 420, 1);
  const pore = n > 0.66 ? 0.72 : n < 0.3 ? 1.04 : 0.95;
  const rim = clamp01((Math.hypot(x, z) / R - 0.86) / 0.14);
  return [pore * (1 - rim * 0.22), pore * (1 - rim * 0.32), pore * (1 - rim * 0.5)];
};
function bunBottom(b, y) {
  const f = b.at({ p: [0, y, 0] });
  const g = smooth([[0, 0], [0.05, 0], [0.0545, 4e-3], [0.056, 0.012], [0.0555, 0.02], [0.053, 0.024], [0, 0.024]], 32);
  tint(g, (_x, yy) => 0.86 + 0.14 * clamp01(yy / 0.02));
  f.add(g, C(BUN));
  f.add(tint(ringDisc(0.0515, 36, 7), crumb(0.0515)), C(15916206, "matte"), { p: [0, 0.0243, 0] });
  return 0.025;
}
function bunTop(b, y, rnd) {
  const f = b.at({ p: [0, y + 5e-4, 0] });
  const prof = [[0, 0], [0.052, 0], [0.0555, 4e-3], [0.057, 0.012], [0.054, 0.026], [0.044, 0.04], [0.026, 0.05], [0, 0.053]];
  const g = smooth(prof, 32);
  tint(g, (_x, yy) => yy < 0.012 ? 1.06 - 0.02 : 0.95 - 0.12 * clamp01((yy - 0.012) / 0.04));
  f.add(g, C(BUN, "gloss"));
  f.add(tint(ringDisc(0.05, 32, 6, true), crumb(0.05)), C(15123598, "matte"), { p: [0, 2e-4, 0] });
  const dome = prof.slice(3);
  const hAt = (d) => interpR(dome.map(([r, h]) => [h, r]), d);
  const seeds = [];
  for (let i = 0; i < 24; i++) {
    const a = i * 2.39996 + rnd() * 0.3;
    const d = Math.sqrt((i + 0.5) / 24) * 0.04;
    const yy = hAt(d);
    const slope = (hAt(d - 2e-3) - hAt(d + 2e-3)) / 4e-3;
    const nrm = new Vector3(Math.cos(a) * slope, 1, Math.sin(a) * slope).normalize();
    const sg = ellipsoid(32e-4, 11e-4, 18e-4, 5, 3);
    sg.rotateY(-a - 1 + rnd() * 0.6);
    sg.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), nrm));
    sg.translate(Math.cos(a) * d - nrm.x * 3e-4, yy - nrm.y * 3e-4, Math.sin(a) * d - nrm.z * 3e-4);
    seeds.push(sg);
  }
  f.add(merge(seeds, false), C(16115392));
  return 0.054;
}
const pattyTop = (r) => 0.0155 + 6e-4 * (1 - Math.min(1, r / 0.046));
function pattyGeo() {
  const prof = [[0, 0], [0.051, 0], [0.0555, 3e-3], [0.0575, 8e-3], [0.055, 0.013], [0.046, pattyTop(0.046)]];
  for (const r of [0.038, 0.03, 0.022, 0.014, 7e-3, 0]) prof.push([r, pattyTop(r)]);
  const g = lathe(prof, 40, 0);
  deform(g, (v) => {
    const a = Math.atan2(v.z, v.x);
    const side = v.y < 0.0145 ? 1 : 0.3;
    const k = 1 + side * 0.035 * (noise3(Math.cos(a) * 3, v.y * 80, Math.sin(a) * 3, 21) - 0.5) * 2 + side * 0.012 * (noise3(Math.cos(a) * 14, v.y * 300, Math.sin(a) * 14, 24) - 0.5);
    v.x *= k;
    v.z *= k;
  });
  const out = crease(g, 70);
  tint(out, (x, yy, z) => {
    const n = noise3(x * 650, yy * 650, z * 650, 25);
    const m = noise3(x * 160, yy * 160, z * 160, 26);
    return (n > 0.68 ? 1.28 : n < 0.3 ? 0.7 : 1) * (0.88 + 0.24 * m);
  });
  return out;
}
function patty(b, y) {
  const p = b.part("patty", { p: [0, y, 0] });
  p.add(pattyGeo(), C(PATTY[2]));
  const gr = b.part("grill", { p: [0, y, 0] });
  const th = 0.5;
  const strips = [];
  for (const z0 of [-0.027, -9e-3, 9e-3, 0.027]) {
    const half = Math.sqrt(Math.max(0, 0.043 ** 2 - z0 * z0));
    strips.push(
      surface(12, 1, (u, v) => {
        const lx = -half + 2 * half * u;
        const lz = z0 + (v - 0.5) * 42e-4;
        const x = lx * Math.cos(th) - lz * Math.sin(th);
        const z = lx * Math.sin(th) + lz * Math.cos(th);
        return [x, pattyTop(Math.hypot(x, z)) + 35e-5, z];
      }, { flip: true })
    );
  }
  gr.add(merge(strips, false), C(2758672, "matte"));
  return 0.0165;
}
function cheese(b, y, drape = true) {
  const g = rboxN(0.088, 3e-3, 0.088, 12e-4, 9, 1, 9);
  deform(g, (v) => {
    const m = Math.max(Math.abs(v.x), Math.abs(v.z));
    const se = Math.pow(Math.abs(v.x) ** 6 + Math.abs(v.z) ** 6, 1 / 6);
    if (se > 1e-6) {
      v.x *= m / se;
      v.z *= m / se;
    }
  });
  g.rotateY(PI / 4);
  deform(g, (v) => {
    const d = Math.hypot(v.x, v.z);
    if (drape) {
      if (d > 0.044) v.y -= ((d - 0.044) / 0.018) ** 2 * 0.014;
    } else {
      v.y += 12e-4 * (1 - Math.min(1, d / 0.05)) - (d > 0.045 ? (d - 0.045) / 0.02 * 14e-4 : 0);
    }
    v.y += (noise3(v.x * 70, 0, v.z * 70, 27) - 0.5) * 16e-4;
  });
  b.add(crease(g, 60), C(16169259), { p: [0, y + 15e-4 + (drape ? 0 : 14e-4), 0] });
  return 3e-3;
}
function lettuceLeaf(b, y) {
  const g = surface(
    60,
    4,
    (u, v) => {
      const a = u * TAU;
      const R = 0.062 * (1 + 0.07 * Math.sin(a * 9) + 0.03 * Math.sin(a * 23));
      const r = v * R;
      const ruffle = 5e-3 * Math.sin(a * 11 + 2 * Math.sin(a * 3)) * v ** 2.5;
      return [Math.cos(a) * r, 45e-4 + 4e-3 * Math.sin(a * 7) * v * v - 25e-4 * v + ruffle, Math.sin(a) * r];
    },
    { closedU: true }
  );
  paint(g, (x, _yy, z) => {
    const a = Math.atan2(z, x);
    const v = Math.hypot(x, z) / 0.062;
    const rib = Math.abs(Math.sin(a * 3.5)) > 0.97 ? clamp01(1 - v * 0.9) : 0;
    return mixHex(mixHex(7320626, 10934362, clamp01(1 - v)), 14873268, rib);
  });
  b.add(thicken(g, 12e-4), "vc.leaf", { p: [0, y, 0] });
  return 7e-3;
}
function tomatoSlices(b, y) {
  const R = 0.032;
  const T = 6e-3;
  for (const x of [-0.025, 0.025]) {
    const f = x < 0 ? b.at({ p: [x, y, x * 0.4] }) : b.at({ p: [x, y + 39e-4, x * 0.4], r: [0, 0, -0.12] });
    f.add(cyl(R, T, 24), C(14169130, "gloss"));
    f.add(disc(R - 12e-4, 24), C(15222330, "gloss"), { p: [0, T + 1e-4, 0] });
    f.add(disc(75e-4, 12), C(15891042, "satin"), { p: [0, T + 2e-4, 0] });
    for (let k = 0; k < 5; k++) {
      const a = k / 5 * TAU + 0.3;
      f.add(ellipsoid(68e-4, 5e-4, 48e-4, 8, 3), C(15894090, "gloss"), { p: [Math.cos(a) * 0.0175, T + 1e-4, Math.sin(a) * 0.0175], r: [0, -a, 0] });
      for (let j = 0; j < 3; j++) {
        const sa = a + (j - 1) * 0.22;
        const sr = 0.0175 + (j === 1 ? 2e-3 : -1e-3);
        f.add(ellipsoid(13e-4, 4e-4, 9e-4, 4, 2), C(16179880, "satin"), { p: [Math.cos(sa) * sr, T + 5e-4, Math.sin(sa) * sr], r: [0, -sa, 0] });
      }
    }
  }
  return 94e-4;
}
function onionRings(b, y) {
  const mat = lit(16777215, "gloss", 0.12);
  for (const [R, r, x, n] of [[0.03, 34e-4, 4e-3, 32], [0.0215, 26e-4, 2e-3, 26], [0.0135, 22e-4, 0, 20]]) {
    const g = torus(R, r, 6, n);
    g.rotateX(PI / 2);
    g.scale(1, 0.42, 1);
    deform(g, (v) => {
      const a = Math.atan2(v.z, v.x);
      const k = 1 + 0.25 * (noise3(Math.cos(a) * 2 + R * 50, 0, Math.sin(a) * 2, 28) - 0.5);
      const rr = Math.hypot(v.x, v.z);
      const d = (rr - R) * k;
      v.x = Math.cos(a) * (R + d);
      v.z = Math.sin(a) * (R + d);
      v.y *= k;
    });
    paint(g, (px, _py, pz) => Math.hypot(px, pz) > R + r * 0.55 ? 12880576 : 16051440);
    b.add(crease(g, 80), mat, { p: [x, y + r * 0.42, 0] });
  }
  return 45e-4;
}
function pickles(b, y) {
  const T = 32e-4;
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * TAU + 0.4;
    const f = b.at({ p: [Math.cos(a) * 0.022, y, Math.sin(a) * 0.022], r: [0, i * 0.7, 0] });
    f.add(smooth([[0, 0], [0.0145, 0], [0.015, T * 0.5], [0.0145, T], [0, T]], 32, (aa) => 1 + 0.05 * Math.cos(aa * 14), 50), C(4876834));
    f.add(disc(0.0128, 20), C(11715162, "gloss"), { p: [0, T + 1e-4, 0] });
    f.add(disc(62e-4, 14), C(13949070, "gloss"), { p: [0, T + 2e-4, 0] });
    for (let k = 0; k < 7; k++) {
      const sa = k / 7 * TAU;
      f.add(ellipsoid(16e-4, 4e-4, 1e-3, 4, 2), C(15657664, "satin"), { p: [Math.cos(sa) * 48e-4, T + 3e-4, Math.sin(sa) * 48e-4], r: [0, -sa, 0] });
    }
  }
  return 36e-4;
}
const BURGER_PARTS = ["burger", "bunBottom", "patty", "cheese", "lettuce", "tomato", "onion", "pickle", "bunTop"];
const CRUST = [15520672, 14462570, 13208130];
const PCHEESE = [16313536, 16175736, 15251536];
const PIZZAS = ["pepperoni", "dough", "sauced", "cheese", "mushroom", "olive", "pepper", "supreme"];
function mushroomSlice() {
  const pts = [[-35e-4, -8e-3], [35e-4, -8e-3], [4e-3, 3e-3], [0.012, 4e-3]];
  for (let k = 0; k <= 8; k++) {
    const a = k / 8 * PI;
    pts.push([Math.cos(a) * 0.012, 4e-3 + Math.sin(a) * 9e-3]);
  }
  pts.push([-4e-3, 3e-3]);
  const sh = new Shape();
  sh.moveTo(pts[0][0], pts[0][1]);
  for (const p of pts.slice(1)) sh.lineTo(p[0], p[1]);
  sh.closePath();
  const g = extrude(sh, 25e-4, { bevel: 6e-4, bevelSegs: 1, curveSegs: 3 });
  g.rotateX(-PI / 2);
  g.scale(1.3, 1, 1.3);
  return g;
}
const RICE = 16513264;
const SALMON = 15894618;
const TUNA = 12593210;
const NORI = 2044960;
const SUSHI = ["nigiri", "nigiriTuna", "maki", "makiSlices", "riceTub", "nori", "salmon", "tuna", "bambooMat"];
function salmonPaint(g, k = 220) {
  return paint(g, (x, _y, z) => Math.sin((x + z * 0.5) * k) > 0.6 ? 16503480 : SALMON, true);
}
function riceBlob(rx, ry, rz, seed) {
  const g = blob([rx, ry, rz], { seed, amp: 0.07, detail: 2, squash: 0.4 });
  return tint(g, (x, y, z) => 0.9 + 0.1 * noise3(x * 700, y * 700, z * 700, seed));
}
const MAT_N = 26;
const MAT_PITCH = 95e-4;
const MAT_R = 34e-4;
const MAT_WRAP = 0.0265;
function matGeo(roll) {
  const L = MAT_N * MAT_PITCH;
  const r = MAT_R;
  const th = clamp01(roll) * (300 / 180 * PI);
  const sFlat = L - MAT_WRAP * th;
  const z0 = -L / 2 + sFlat;
  const at = (s) => {
    if (s <= sFlat) return [r, s - L / 2, 1, 0];
    const ph = (s - sFlat) / MAT_WRAP;
    return [r + MAT_WRAP - MAT_WRAP * Math.cos(ph), z0 + MAT_WRAP * Math.sin(ph), Math.cos(ph), -Math.sin(ph)];
  };
  const slats = [];
  const cord = [[], []];
  for (let i = 0; i < MAT_N; i++) {
    const s = (i + 0.5) * MAT_PITCH;
    const [y, z, ny, nz] = at(s);
    const g = rod([-0.12, 0, 0], [0.12, 0, 0], r, r, 6);
    tint(g, (x) => 0.85 + 0.15 * noise3(x * 40, i, 3));
    g.translate(0, y, z);
    slats.push(g);
    for (const [ci, x] of [[0, -0.085], [1, 0.085]]) cord[ci].push([x, y - ny * r * 1.05, z - nz * r * 1.05]);
  }
  const cords = cord.map((pts) => sweep(pts, 11e-4, { seg: MAT_N * 2, radial: 5, curve: "linear" }));
  return [merge(slats, true), merge(cords, false), [r + MAT_WRAP, z0]];
}
function makiRoll(b, len) {
  const g = cyl(0.022, len, 18);
  g.rotateZ(PI / 2);
  g.translate(len / 2, 0, 0);
  b.add(g, C(NORI, "satin"));
  for (const s of [-1, 1]) {
    const f = b.at({ p: [s * (len / 2 + 5e-4), 0, 0], r: [0, 0, -s * PI / 2] });
    f.add(faceted(disc(0.0195, 14)), C(RICE, "flat"));
    f.add(disc(6e-3, 10), C(SALMON, "gloss"), { p: [3e-3, 4e-4, 0] });
    f.add(disc(4e-3, 8), C(6990918, "gloss"), { p: [-6e-3, 4e-4, 2e-3] });
  }
}
function tunaPaint(g) {
  return paint(g, (x, y, z) => {
    const d = Math.hypot(x + 0.09, z * 1.4 + 0.03) + 4e-3 * noise3(x * 80, y * 80, z * 80, 5);
    return Math.abs(Math.sin(d * 120)) > 0.965 ? 12992078 : TUNA;
  }, true);
}
const TORTILLA = [15654058, 14860156, 12158530];
const TACO_SEAT = 8e-3;
function tacoShell() {
  const R = 0.085;
  const Rf = 0.022;
  const q0 = TACO_SEAT;
  return surface(
    24,
    16,
    (u, v) => {
      const x = (u - 0.5) * 2 * R * 0.985;
      const hw = Math.sqrt(Math.max(1e-6, R * R - x * x));
      const s = (v - 0.5) * 2 * hw;
      const q = Rf * (PI / 2);
      const a0 = Math.abs(s);
      let y;
      let z;
      if (a0 <= q0) {
        y = 0;
        z = a0;
      } else if (a0 - q0 <= q) {
        const a = a0 - q0;
        y = Rf * (1 - Math.cos(a / Rf));
        z = q0 + Rf * Math.sin(a / Rf);
      } else {
        const a = a0 - q0;
        y = Rf + (a - q);
        z = q0 + Rf + (a - q) * 0.3;
      }
      return [x, y + 1e-3, Math.sign(s) * z];
    },
    {}
  );
}
const PANCAKE = [16180404, 15782554, 14985054, 5910552];
const PAN_T = 0.012;
const PAN_STEP = 0.0128;
const PAN_SIDE = [[0.066, 0], [0.0688, 7e-4], [0.0703, 28e-4], [0.0707, 6e-3], [0.0707, 0.0115], [0.0702, 0.0148], [0.0687, 0.0166], [0.066, 0.0172]].map(([r, y]) => [r, y * PAN_T / 0.0172]);
const pancakeTop = (r) => PAN_T + 14e-4 * Math.max(0, 1 - (r / 0.066) ** 2);
function pancakeDisc(b, y, look) {
  const prof = [[0, 0], ...PAN_SIDE];
  for (let k = 1; k <= 4; k++) {
    const r = 0.066 * (1 - k / 4);
    prof.push([r, pancakeTop(r)]);
  }
  const g = smooth(prof, 24, (a) => 1 + 0.012 * Math.sin(a * 5) + 6e-3 * Math.sin(a * 11), 50);
  tint(g, (x, yy, z) => {
    const d = Math.hypot(x, z) / 0.066;
    const n = noise3(x * 140, z * 140, 4);
    if (yy < PAN_T - 3e-3) return 1.14 - 0.06 * clamp01(yy / 4e-3);
    if (d > 1) return 0.78 + 0.12 * n;
    const ring = Math.exp(-(((d - 0.9) / 0.08) ** 2));
    return 0.84 + 0.12 * (1 - d) - 0.16 * ring + 0.14 * (n - 0.5);
  });
  b.add(g, look, { p: [0, y, 0] });
}
function pitcherWarp(rimY, start, pull, lift, pow = 8) {
  return (v) => {
    if (v.y < start) return;
    const a = Math.atan2(v.x, v.z);
    const w = Math.pow(Math.max(0, Math.cos(a)), pow);
    const t = ((v.y - start) / (rimY - start)) ** 2;
    v.z += w * t * pull;
    v.y += w * t * lift;
  };
}
const FLAVOURS = {
  vanilla: "food.vanilla",
  chocolate: "food.chocolate",
  strawberry: "food.strawberry",
  mint: "food.mint",
  pistachio: 12113546,
  mango: 16234570
};
const SPRINKLES = ["paint.primary", "paint.secondary", "paint.accent", "paint.white", 9265362];
function scoop(r, seed) {
  const g = blob([r, r * 0.85, r], { seed, amp: 0.12, detail: 2, smoothDeg: 70, squash: 0.55 });
  return deform(g, (v) => {
    if (v.y < -r * 0.2) {
      const a = Math.atan2(v.z, v.x);
      const k = 1.08 + 0.06 * Math.sin(a * 9);
      v.x *= k;
      v.z *= k;
    }
  });
}
function sprinkle(b, rnd, p, i) {
  const a = rnd() * TAU;
  b.add(rod([-28e-4, 0, 0], [28e-4, 0, 0], 11e-4, 11e-4, 5), SPRINKLES[i % SPRINKLES.length], { p, r: [rnd() * 0.6, a, rnd() * 0.6] });
}
const PASTRIES = ["croissant", "donut", "cupcake", "muffin", "cinnamonRoll", "eclair", "macaron", "loaf"];
function liner(b, look, h, r0, r1) {
  shell(b, { outer: [[0, 0], [r0, 0], [r0 + 1e-3, 2e-3], [r1, h]], wall: 12e-4, look, seg: 36, warp: (v) => {
    const a = Math.atan2(v.z, v.x);
    const k = 1 + 0.03 * Math.abs(Math.cos(a * 12)) * clamp01(v.y / 6e-3);
    v.x *= k;
    v.z *= k;
  } });
}
function buildPastry(c) {
  const b = c.b;
  const rnd = c.rnd;
  switch (c.variant) {
    case "croissant": {
      const env = (t) => 0.027 * (0.28 + 0.72 * Math.pow(Math.sin(PI * t), 0.8));
      const crimp = (t, k) => 1 - k * Math.sin(t * PI * 7) ** 2;
      const hr = (t) => env(t) * 0.72 * crimp(t, 0.04);
      const pts = [];
      for (let i = 0; i <= 28; i++) {
        const t = i / 28;
        const ang = -1.25 + 2.5 * t;
        pts.push([0.062 * Math.sin(ang), hr(t), -0.035 + 0.062 * Math.cos(ang)]);
      }
      const g = sweep(pts, (t) => [hr(t), env(t) * crimp(t, 0.15)], { seg: 56, radial: 12, up: [0, 1, 0], caps: "round" });
      tint(g, (_x, y) => 1.08 - 0.3 * clamp01(y / 0.035));
      b.add(g, c.m("dough", 14721104));
      return 0.04;
    }
    case "donut": {
      const R = 0.038;
      const r = 0.017;
      const cy = r * 0.85;
      const g = torus(R, r, 12, 32);
      g.rotateX(PI / 2);
      g.scale(1, 0.85, 1);
      b.add(g, c.m("dough", 14260814), { p: [0, cy, 0] });
      const ri = r * 1.07;
      const prof = [];
      for (let k = 0; k <= 12; k++) {
        const ph = -0.15 + k / 12 * (PI + 0.3);
        prof.push([R + Math.cos(ph) * ri, cy + Math.sin(ph) * ri * 0.85]);
      }
      const ig = lathe(prof, 40, 0);
      radial(ig, (a, y) => y < cy + 3e-3 ? 1 + 0.03 * Math.sin(a * 9) : 1);
      b.add(crease(ig, 60), doubleSided(c.m("icing")));
      for (let i = 0; i < 40; i++) {
        const a = rnd() * TAU;
        const ph = 0.35 + rnd() * (PI - 0.7);
        const rad = R + Math.cos(ph) * ri * 1.02;
        sprinkle(b, rnd, [Math.cos(a) * rad, cy + Math.sin(ph) * ri * 0.87, Math.sin(a) * rad], i);
      }
      return cy * 2 + 4e-3;
    }
    case "cupcake":
    case "muffin": {
      const muffin = c.variant === "muffin";
      liner(b, muffin ? c.m("liner", "paper.kraft") : c.m("liner", "paint.secondary"), 0.034, 0.024, 0.032);
      if (muffin) {
        const g = lathe([[0, 0.03], [0.031, 0.03], [0.038, 0.034], [0.043, 0.042], [0.042, 0.052], [0.033, 0.064], [0.016, 0.07], [0, 0.071]], 36, 0);
        deform(g, (v) => {
          if (v.y > 0.036) {
            const k = 1 + 0.06 * (noise3(v.x * 120, v.y * 120, v.z * 120, 5) - 0.5);
            v.x *= k;
            v.z *= k;
            v.y += (noise3(v.x * 90, v.z * 90, 6) - 0.5) * 4e-3;
          }
        });
        const mg = crease(g, 75);
        tint(mg, (_x, y) => y < 0.041 ? 1.25 : 1.08 - 0.28 * clamp01((y - 0.044) / 0.026));
        b.add(mg, c.m("dough", 12614202));
        for (let i = 0; i < 9; i++) {
          const a = i * 2.4;
          const y = 0.045 + i % 3 * 8e-3;
          const r = interpR([[0.043, 0.042], [0.042, 0.052], [0.033, 0.064], [0.016, 0.07]], y);
          b.add(sphere(45e-4, 8, 6), C(3816042, "gloss"), { p: [Math.cos(a) * (r - 15e-4), y, Math.sin(a) * (r - 15e-4)] });
        }
        return 0.072;
      }
      b.add(smooth([[0, 0.031], [0.032, 0.031], [0.035, 0.036], [0.033, 0.042], [0, 0.044]], 24), C(13208138), {});
      const sp = [];
      for (let i = 0; i <= 48; i++) {
        const t = i / 48;
        const a = t * TAU * 2.6;
        const r = 0.026 * (1 - t * 0.85);
        sp.push([Math.cos(a) * r, 0.045 + t * 0.034, Math.sin(a) * r]);
      }
      b.add(sweep(sp, (t) => 0.011 * (1 - t * 0.45), { seg: 54, radial: 7, caps: "round" }), c.m("icing"));
      b.add(sphere(75e-4, 12, 8), "food.cherry", { p: [0, 0.088, 0] });
      b.add(sweep([[0, 0.094, 0], [3e-3, 0.104, 0], [8e-3, 0.11, 0]], 8e-4, { seg: 5, radial: 4 }), "wood.dark");
      for (let i = 0; i < 14; i++) {
        const t = 0.04 + rnd() * 0.84;
        const a = t * TAU * 2.6;
        const r = 0.026 * (1 - t * 0.85);
        const tr = 0.011 * (1 - t * 0.45) * 0.97;
        const ph = 0.25 + rnd() * 1;
        sprinkle(b, rnd, [Math.cos(a) * (r + Math.cos(ph) * tr), 0.045 + t * 0.034 + Math.sin(ph) * tr, Math.sin(a) * (r + Math.cos(ph) * tr)], i);
      }
      return 0.11;
    }
    case "cinnamonRoll": {
      const pts = [];
      const turns = 3.2;
      for (let i = 0; i <= 64; i++) {
        const th = i / 64 * turns * TAU;
        const tail = clamp01((th - (turns - 0.4) * TAU) / (0.4 * TAU));
        const r = 7e-3 + 0.0115 * th / TAU - 0.0105 * tail * tail * (3 - 2 * tail);
        pts.push([Math.cos(th) * r, 0.019, Math.sin(th) * r]);
      }
      const g = sweep(pts, (t) => [0.019 * (0.85 + 0.15 * t) * (t > 0.9 ? 1 - (t - 0.9) / 0.1 * 0.12 : 1), 58e-4 * (t > 0.75 ? 1 - (t - 0.75) / 0.25 * 0.9 : 1)], {
        seg: 84,
        radial: 8,
        up: [0, 1, 0],
        caps: "round",
        section: (a) => [Math.sign(Math.cos(a)) * Math.pow(Math.abs(Math.cos(a)), 0.5), Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), 0.5)]
      });
      tint(g, (x, y, z) => Math.abs(y - 0.019) < 0.012 ? 0.62 + 0.1 * noise3(x * 300, z * 300, 2) : 1);
      b.add(g, c.m("dough", 14262876));
      const zz = [];
      for (let i = 0; i <= 10; i++) zz.push([-0.034 + i * 68e-4, 0.039, (i % 2 ? 1 : -1) * 0.027 * Math.sqrt(Math.max(0, 1 - ((-0.034 + i * 68e-4) / 0.04) ** 2))]);
      b.add(sweep(zz, 22e-4, { seg: 60, radial: 6, curve: "linear", caps: "round" }), c.m("icing", "food.vanilla"));
      return 0.042;
    }
    case "eclair": {
      const g = sweep([[-0.06, 0.013, 0], [0.06, 0.013, 0]], () => [0.0125, 0.016], { seg: 16, radial: 16, up: [0, 1, 0], caps: "round" });
      deform(g, (v) => {
        v.y = Math.max(8e-4, v.y);
      });
      b.add(g, c.m("dough", 13933141));
      const gl = sweep([[-0.06, 0.013, 0], [0.06, 0.013, 0]], () => [0.0135, 0.0168], { seg: 16, radial: 16, up: [0, 1, 0], caps: "round" });
      deform(gl, (v) => {
        if (v.y < 0.0175) {
          v.y = 0.0175;
          v.z *= 0.8;
        }
        v.y += 2e-4 * Math.sin(v.x * 300);
      });
      b.add(gl, c.m("icing", "food.chocolate"));
      const glazeTop = (z) => 0.013 + 0.0135 * Math.sqrt(Math.max(0, 1 - (z / 0.0168) ** 2));
      for (let i = 0; i < 5; i++) {
        const line = [];
        for (let k = 0; k <= 6; k++) {
          const s = k / 6 - 0.5;
          const z = s * 0.024;
          line.push([-0.045 + i * 0.025 + s * 0.01, glazeTop(z) + 2e-4, z]);
        }
        b.add(sweep(line, 1e-3, { seg: 10, radial: 4, caps: "round" }), "paint.white");
      }
      return 0.028;
    }
    case "macaron": {
      const shells = [c.m("icing"), C(11069129), C(9067066)];
      const pos = [[0, 0, 5e-3], [0.05, 0, -0.01], [-0.048, 0, -0.012]];
      shells.forEach((m, i) => {
        const f = b.at({ p: pos[i], r: [0, i * 1.3, 0] });
        f.add(smooth([[0, 0], [0.014, 8e-4], [0.02, 4e-3], [0.0215, 7e-3], [0.021, 9e-3], [0.019, 0.0105], [0, 0.0108]], 28), m);
        f.add(cyl(0.0185, 6e-3, 24), C(16182488), { p: [0, 0.0103, 0] });
        f.add(smooth([[0, 0.0158], [0.019, 0.0158], [0.0215, 0.0175], [0.022, 0.021], [0.019, 0.025], [0.011, 0.0275], [0, 0.028]], 28, (a, y) => y < 0.018 ? 1 + 0.04 * Math.sin(a * 14) : 1), m);
      });
      return 0.028;
    }
    default: {
      const g = rboxN(0.24, 0.07, 0.11, 0.028, 10, 2, 6);
      deform(g, (v) => {
        if (v.y > 0) v.y += 0.03 * Math.max(0, 1 - (v.z / 0.056) ** 2) * Math.max(0, 1 - (v.x / 0.122) ** 4);
      });
      g.translate(0, 0.035, 0);
      const lg = crease(g, 60);
      tint(lg, (x, y, z) => y < 0.025 ? 1.12 : 0.74 + 0.06 * noise3(x * 60, z * 60, 7) + 0.18 * clamp01((0.05 - y) / 0.025));
      b.add(lg, c.m("dough", 14260816));
      const topAt = (x, z) => 0.07 + 0.03 * Math.max(0, 1 - (z / 0.056) ** 2) * Math.max(0, 1 - (x / 0.122) ** 4);
      for (const x of [-0.06, 0, 0.06]) {
        const y = topAt(x, 0);
        const sg = ellipsoid(0.03, 6e-3, 68e-4, 12, 4);
        b.add(sg, C(16311996, "matte"), { p: [x, y - 42e-4, 0], r: [0, 0.75, 0] });
        b.add(ellipsoid(0.032, 5e-3, 95e-4, 12, 3), C(9063966, "matte"), { p: [x, y - 46e-4, 0], r: [0, 0.75, 0] });
      }
      return 0.096;
    }
  }
}
const CAKE_TIERS = {
  two: [[0.12, 0.09], [0.08, 0.075]],
  one: [[0.11, 0.085]],
  three: [[0.13, 0.09], [0.095, 0.085], [0.066, 0.08]]
};
function beadRing(R, n, r) {
  const pts = [];
  for (let i = 0; i < 64; i++) pts.push([Math.cos(i / 64 * TAU) * R, 0, Math.sin(i / 64 * TAU) * R]);
  return sweep(pts, (t) => r * (0.55 + 0.45 * Math.abs(Math.sin(t * n * PI))), { seg: n * 4, radial: 5, closed: true });
}
const GROCERY = ["cereal", "milk", "eggs", "bread", "juice", "can", "chips"];
const JARS = {
  honey: { fill: 14260779, lid: "metal.gold", text: "HONEY", finish: "gloss" },
  jam: { fill: 9181746, lid: "fabric.primary", text: "JAM", finish: "gloss" },
  powder: { fill: 16643814, lid: "plastic.white", text: "SUGAR", finish: "matte" },
  herbs: { fill: 6191666, lid: "wood.raw", text: "HERBS", finish: "matte" },
  cookie: { fill: 13142346, lid: "wood.mid", text: "COOKIES", finish: "matte" }
};
const HERB_BANDS = 8;
function herbFlakes(b, vi, rnd) {
  const maxY = vi.floorY + (vi.rimY - vi.floorY) * 0.88;
  const cols = [3031576, 4086306, 9079370, 6969904, 10135640];
  const flake = (p, out, s) => {
    const g = disc(s, 5);
    g.rotateX(PI / 2);
    g.scale(1, 0.7, 1);
    g.rotateZ(rnd() * TAU);
    g.lookAt(new Vector3(out[0], out[1], out[2]));
    g.translate(p[0], p[1], p[2]);
    return paint(g, () => cols[Math.floor(rnd() * cols.length)]);
  };
  for (let i = 0; i < HERB_BANDS; i++) {
    const geos = [];
    for (let k = 0; k < 12; k++) {
      const y = vi.floorY + 2e-3 + (i + rnd()) / HERB_BANDS * (maxY - vi.floorY - 4e-3);
      const a = rnd() * TAU;
      const r = vi.innerR(y) - 6e-4;
      geos.push(flake([Math.cos(a) * r, y, Math.sin(a) * r], [Math.cos(a), 0, Math.sin(a)], 16e-4 + rnd() * 14e-4));
    }
    b.part(`herbBand${i}`).add(merge(geos, true), "vc.matte");
  }
  const top = [];
  const rr = vi.innerR(maxY) - 4e-3;
  for (const [x, z] of scatterDisc(rnd, 24, rr, 5e-3)) top.push(flake([x, 6e-4, z], [0, 1, 0], 18e-4 + rnd() * 14e-4));
  b.part("herbTop").add(merge(top, true), "vc.matte");
}
const TICKETS = ["ticket", "rail", "spike", "recipeCard", "menuBoard"];
function ticketSlip(b, o) {
  const f = b.at({ p: o.p, r: o.r });
  const h = o.h ?? 0.13;
  const curl = o.curl ?? 3e-3;
  const g = rboxN(0.075, h, 8e-4, 3e-4, 2, 6, 1);
  const bow = (y) => (y / (h / 2)) ** 2 * curl;
  deform(g, (v) => {
    v.z += bow(v.y);
  });
  f.add(g, "paper.white");
  const sy = h / 2 - 0.01;
  f.add(box(0.072, 0.012, 4e-4), "paint.primary", { p: [0, sy, bow(sy) + 6e-4] });
  for (let k = 0; k < 12; k++) f.add(box(35e-4, 7e-4, 3e-4), "ink", { p: [-0.0325 + k * 59e-4, sy - 85e-4, bow(sy - 85e-4) + 55e-5] });
  const ly = o.labelY ?? 5e-3;
  flatLabel(f, { w: 0.068, h: Math.min(0.075, h - 0.04), text: o.text, p: [0, ly, bow(ly) + 9e-4], name: o.name ?? "label", bg: "#f4f1ea" });
}
const FRUIT_IDS = Object.keys(FRUITS);
const VEG_IDS = Object.keys(VEGGIES);
const lib32b = {
  fruit: {
    desc: "Whole fruit that splits into two halves (cut state, for slicing games) and can go rotten: apple, orange, banana, watermelon, pineapple, pear, lemon, strawberry, grapes, coconut",
    category: "kitchen",
    tags: ["fruit", "food", "produce", "apple", "orange", "banana", "watermelon", "pineapple", "pear", "lemon", "strawberry", "grapes", "coconut", "slice", "ninja", "market"],
    variants: FRUIT_IDS,
    anchors: ["halfA", "halfB", "cut", "grip", "top"],
    tool: { shape: "compact", forward: [0, 1, 0] },
    heroScale: 1.5,
    states: {
      cut: { desc: "sliced in two: halfA / halfB swing apart showing the flesh", default: false, apply: (o, v) => applyCut(o, !!v) },
      rotten: {
        desc: "skin turns brown with rot spots",
        default: false,
        apply: (o, v, api) => {
          const s = FRUITS[api.variant];
          const [hex, fin] = typeof s === "string" ? FRUIT_SKIN[s] : [skinHex(s), s.fin ?? "satin"];
          applyRotten(o, !!v, hex, fin);
        }
      }
    },
    gallery: {
      ...Object.fromEntries(FRUIT_IDS.slice(1).map((v) => [v, { variant: v }])),
      appleCut: { variant: "apple", state: { cut: true } },
      orangeCut: { variant: "orange", state: { cut: true } },
      watermelonCut: { variant: "watermelon", state: { cut: true } },
      bananaCut: { variant: "banana", state: { cut: true } },
      pineappleCut: { variant: "pineapple", state: { cut: true } },
      appleRotten: { variant: "apple", state: { rotten: true } }
    },
    build(c) {
      const s = FRUITS[c.variant];
      if (s === "banana") banana(c.b);
      else if (s === "grapes") grapes(c.b, c.rnd);
      else produce(c.b, s, c.rnd);
    }
  },
  vegetable: {
    desc: "Vegetable that splits into two halves (cut state) and can go rotten: carrot, tomato, cucumber, onion, lettuce, bell pepper, potato, broccoli, eggplant, pumpkin",
    category: "kitchen",
    tags: ["vegetable", "veg", "food", "produce", "carrot", "tomato", "cucumber", "onion", "lettuce", "pepper", "potato", "broccoli", "eggplant", "pumpkin", "harvest", "market", "cooking"],
    variants: VEG_IDS,
    anchors: ["halfA", "halfB", "cut", "grip", "top"],
    tool: { shape: "compact", forward: [0, 1, 0] },
    heroScale: 1.5,
    states: {
      cut: { desc: "cut in half: halfA / halfB swing apart showing the inside", default: false, apply: (o, v) => applyCut(o, !!v) },
      rotten: {
        desc: "skin turns brown with rot spots",
        default: false,
        apply: (o, v, api) => {
          const s = VEGGIES[api.variant] ?? VEGGIES.carrot;
          applyRotten(o, !!v, skinHex(s), s.fin ?? "satin");
        }
      }
    },
    gallery: {
      ...Object.fromEntries(VEG_IDS.slice(1).map((v) => [v, { variant: v }])),
      tomatoCut: { variant: "tomato", state: { cut: true } },
      onionCut: { variant: "onion", state: { cut: true } },
      pepperCut: { variant: "pepper", state: { cut: true } },
      pumpkinCut: { variant: "pumpkin", state: { cut: true } },
      carrotCut: { variant: "carrot", state: { cut: true } }
    },
    build(c) {
      produce(c.b, VEGGIES[c.variant] ?? VEGGIES.carrot, c.rnd);
    }
  },
  burgerPart: {
    budget: "medium",
    desc: "Burger and its stackable ingredients (11 cm): assembled burger, bun bottom / top with sesame, patty (cooked state), cheese slice, lettuce, tomato slices, onion rings, pickles; every piece marks `top` for stacking",
    category: "kitchen",
    tags: ["burger", "hamburger", "bun", "patty", "cheese", "lettuce", "tomato", "onion", "pickle", "ingredient", "stack", "fast food", "grill"],
    variants: BURGER_PARTS,
    anchors: ["top"],
    heroScale: 1.4,
    states: {
      cooked: {
        desc: "patty doneness 0 raw pink .. 0.66 cooked brown .. 1 burnt; grill marks appear above 0.45",
        default: 0.7,
        range: [0, 1],
        apply: (o, v) => {
          const t = Number(v);
          recolor(o, "patty", C(ramp(t, PATTY), t > 0.9 ? "matte" : "satin"));
          vis(o, "grill", t > 0.45);
        }
      }
    },
    gallery: {
      ...Object.fromEntries(BURGER_PARTS.slice(1).map((v) => [v, { variant: v }])),
      rawPatty: { variant: "patty", state: { cooked: 0 } }
    },
    build(c) {
      const b = c.b;
      const v = c.variant;
      let y = 0;
      if (v === "burger") {
        y += bunBottom(b, y);
        y += patty(b, y) - 15e-4;
        y += cheese(b, y);
        y += lettuceLeaf(b, y) - 2e-3;
        y += tomatoSlices(b, y);
        y += onionRings(b, y) - 1e-3;
        y += pickles(b, y) - 1e-3;
        y += bunTop(b, y - 15e-4, c.rnd);
      } else if (v === "bunBottom") y = bunBottom(b, 0);
      else if (v === "patty") y = patty(b, 0);
      else if (v === "cheese") y = cheese(b, 0, false);
      else if (v === "lettuce") y = lettuceLeaf(b, 0);
      else if (v === "tomato") y = tomatoSlices(b, 0);
      else if (v === "onion") y = onionRings(b, 0);
      else if (v === "pickle") y = pickles(b, 0);
      else y = bunTop(b, 0, c.rnd);
      b.mark("top", [0, y, 0]);
    }
  },
  pizza: {
    desc: "Pizza, 30 cm: raw dough, sauced, cheese, pepperoni, mushroom, olive, green pepper or supreme; baked state browns the crust and melts the cheese",
    category: "kitchen",
    tags: ["pizza", "dough", "pepperoni", "mushroom", "olive", "cheese", "oven", "italian", "pizzeria", "slice"],
    variants: PIZZAS,
    anchors: ["top"],
    heroScale: 1.2,
    states: {
      baked: {
        desc: "0 raw .. 1 baked: crust goes golden, cheese melts and browns",
        default: 0.85,
        range: [0, 1],
        apply: (o, v) => {
          const t = Number(v);
          recolor(o, "crust", C(ramp(t, CRUST), "matte"));
          recolor(o, "cheese", C(ramp(t, PCHEESE), t > 0.4 ? "gloss" : "satin"));
          vis(o, "spots", t > 0.55);
        }
      }
    },
    gallery: { ...Object.fromEntries(PIZZAS.slice(1).map((v) => [v, { variant: v }])), raw: { variant: "supreme", state: { baked: 0 } } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const rnd = c.rnd;
      const crust = b.part("crust");
      const g = lathe([[0, 0], [0.142, 0], [0.149, 4e-3], [0.152, 0.011], [0.147, 0.019], [0.138, 0.02], [0.131, 0.014], [0.128, 95e-4], [0, 95e-4]], 40, 0);
      radial(g, (a) => 1 + 0.012 * Math.sin(a * 5 + 1) + 8e-3 * Math.sin(a * 13));
      tint(g, (_x, y) => y < 4e-3 ? 0.82 : 1);
      crust.add(crease(g, 60), C(CRUST[2], "matte"));
      let top = 95e-4;
      if (v !== "dough") {
        b.add(smooth([[0, 94e-4], [0.126, 94e-4], [0.127, 0.0104], [0.125, 0.0112], [0, 0.0113]], 32, (a) => 1 + 0.02 * Math.sin(a * 7)), tuned(12595230, { rough: 0.7 }));
        top = 0.0113;
      }
      if (v !== "dough" && v !== "sauced") {
        const ch = b.part("cheese");
        const rings = [[0, 0.0111], [0.119, 0.0111], [0.12, 0.0124], [0.116, 0.0134]];
        for (let k = 1; k <= 5; k++) rings.push([0.116 * (1 - k / 5), 0.0137]);
        const cg = lathe(rings, 32, 0);
        radial(cg, (a) => 1 + 0.05 * (noise3(Math.cos(a) * 2.5, 0, Math.sin(a) * 2.5, 31) - 0.5) * 2);
        deform(cg, (p) => {
          if (p.y > 0.013) p.y += noise3(p.x * 70, p.z * 70, 33) * 26e-4;
        });
        ch.add(crease(cg, 60), C(PCHEESE[1], "gloss"));
        const sp = b.part("spots");
        for (const [x, z] of scatterDisc(rnd, 11, 0.105, 0.028)) sp.add(faceted(ellipsoid(8e-3 + rnd() * 6e-3, 8e-4, 7e-3, 6, 2)), C(12089906, "matte"), { p: [x, 0.0137 + noise3(x * 70, z * 70, 33) * 26e-4, z], r: [0, rnd() * 3, 0] });
        top = 0.0145;
      }
      const kinds = ["pepperoni", "mushroom", "olive", "pepper"].filter((k) => v === k || v === "supreme");
      const n = v === "supreme" ? 20 : kinds[0] === "pepperoni" ? 12 : kinds[0] === "olive" ? 14 : 11;
      const pepperoni = C(12072234);
      const olive = C(2762272, "gloss");
      const greenPepper = C(4099886, "gloss");
      const mush = C(15260872);
      const ph = rnd() * TAU;
      for (let i = 0; i < n && kinds.length; i++) {
        const rr = 0.104 * Math.sqrt((i + 0.6) / n);
        const a = ph + i * 2.39996 + (rnd() - 0.5) * 0.3;
        const x = Math.cos(a) * rr;
        const z = Math.sin(a) * rr;
        const k = kinds[i % kinds.length];
        const yy = top + 2e-3;
        if (k === "pepperoni") {
          const pg = cyl(0.017, 28e-4, 12);
          tint(pg, (px, _y, pz) => noise3(px * 600, pz * 600, i) > 0.75 ? 0.75 : 1);
          b.add(pg, pepperoni, { p: [x, top - 4e-4, z], r: [(rnd() - 0.5) * 0.08, 0, (rnd() - 0.5) * 0.08] });
        } else if (k === "mushroom") b.add(mushroomSlice(), mush, { p: [x, yy, z], r: [0, rnd() * TAU, 0] });
        else if (k === "olive") {
          const og = torus(75e-4, 3e-3, 4, 8);
          og.rotateX(PI / 2);
          b.add(og, olive, { p: [x, yy, z] });
        } else {
          const pg = torus(0.0135, 28e-4, 4, 9, PI * 0.8);
          pg.rotateX(PI / 2);
          pg.scale(1, 0.75, 1);
          b.add(pg, greenPepper, { p: [x, yy, z], r: [0, rnd() * TAU, 0] });
        }
      }
      b.mark("top", [0, top + 4e-3, 0]);
    }
  },
  saladBowl: {
    budget: "medium",
    desc: "Salad bowl, 25 cm: glazed ceramic bowl heaped with leaves, cherry tomatoes, cucumber slices and croutons",
    category: "kitchen",
    tags: ["salad", "bowl", "greens", "lettuce", "healthy", "restaurant", "side"],
    slots: { bowl: "ceramic.glaze", inner: "ceramic.white" },
    anchors: ["inside", "top"],
    heroScale: 1.2,
    build(c) {
      const b = c.b;
      const rnd = c.rnd;
      const vi = vessel(b, { profile: "bowl", h: 0.085, r: 0.125, look: c.m("bowl"), inner: c.m("inner"), foot: "ring" });
      const edgeY = 0.074;
      const edgeR = vi.innerR(edgeY) - 3e-3;
      const domeY = (d) => 0.096 - (0.096 - edgeY) * (d / edgeR) ** 2;
      const dp = [];
      for (let k = 0; k <= 6; k++) dp.push([edgeR * (k / 6), domeY(edgeR * (k / 6))]);
      dp.push([edgeR * 0.9, edgeY - 0.012]);
      dp.reverse();
      const dg = lathe(dp, 24, 0);
      deform(dg, (v) => {
        v.y += (noise3(v.x * 60, v.z * 60, 5) - 0.5) * 6e-3 * clamp01((v.y - edgeY + 4e-3) / 0.01);
      });
      b.add(faceted(dg), C(6200880, "leaf"));
      const leafMat = doubleSided("vc.leaf");
      for (let i = 0; i < 24; i++) {
        const a = i * 2.39996 + rnd() * 0.3;
        const d = Math.min(edgeR - 0.02, 0.012 + Math.sqrt((i + 0.5) / 24) * (edgeR - 0.028));
        const len = 0.036 + rnd() * 0.01;
        const wid = 0.05 + rnd() * 0.012;
        const g = petal(len, wid, { cup: 0.7, curl: 0.5, round: 1, segU: 5, segV: 6, base: i % 3 ? 11588712 : 13164680, tip: i % 3 ? 5148202 : 7910456 });
        deform(g, (v) => {
          const e = Math.min(1, Math.abs(v.x) / (wid * 0.5)) ** 2;
          v.z += e * 4e-3 * Math.sin(v.y * 220 + v.x * 120);
        });
        g.rotateX(1.25 + rnd() * 0.2);
        g.rotateY(Math.atan2(Math.cos(a), Math.sin(a)));
        b.add(faceted(g), leafMat, { p: [Math.cos(a) * d, domeY(d) - 2e-3, Math.sin(a) * d] });
      }
      const onTop = (x, z) => domeY(Math.hypot(x, z)) + 8e-3;
      const spots = scatterDisc(rnd, 13, edgeR * 0.72, 0.026);
      const tomSkin = C(14169130, "gloss");
      const tomCut = C(15755858, "gloss");
      const tomGel = C(16162944, "gloss");
      spots.slice(0, 4).forEach(([x, z], i) => {
        const f = b.at({ p: [x, onTop(x, z) - 2e-3, z], r: [(rnd() - 0.5) * 0.5, rnd() * TAU, (rnd() - 0.5) * 0.5] });
        f.add(organic([[0, -95e-4], [5e-3, -82e-4], [85e-4, -48e-4], [0.01, 0]], 12), tomSkin);
        f.add(disc(99e-4, 12), tomCut, { p: [0, 2e-4, 0] });
        f.add(disc(62e-4, 10), tomGel, { p: [0, 5e-4, 0] });
        for (let k = 0; k < 3; k++) {
          const t = k / 3 * TAU + i;
          f.add(ellipsoid(16e-4, 6e-4, 1e-3, 6, 3), C(15781984, "gloss"), { p: [Math.cos(t) * 35e-4, 8e-4, Math.sin(t) * 35e-4], r: [0, -t, 0] });
        }
      });
      spots.slice(4, 8).forEach(([x, z]) => {
        const f = b.at({ p: [x, onTop(x, z) - 3e-3, z], r: [(rnd() - 0.5) * 0.6, rnd() * 3, (rnd() - 0.5) * 0.6] });
        f.add(cyl(0.0125, 45e-4, 14), C(3103266, "satin"));
        f.add(disc(0.011, 14), C(14478256, "gloss"), { p: [0, 47e-4, 0] });
        f.add(disc(55e-4, 10), C(12901514, "gloss"), { p: [0, 49e-4, 0] });
      });
      spots.slice(8).forEach(([x, z]) => {
        const g = rbox(0.013, 0.012, 0.013, 28e-4);
        tint(g, (px, py, pz) => 0.85 + 0.25 * noise3(px * 500, py * 500, pz * 500, 6));
        b.add(g, C(13208130, "matte"), { p: [x, onTop(x, z) + 1e-3, z], r: [rnd() * 0.6, rnd() * 3, rnd() * 0.6] });
      });
      b.mark("top", [0, 0.118, 0]);
    }
  },
  ingredientBin: {
    desc: "Topping bowl or bin for build-your-own food stations: round steel bowl, 1/6 gastronorm pan, or a rail of three pans (tomato, lettuce, cheese); fill state",
    category: "kitchen",
    tags: ["topping", "ingredient", "bin", "gastronorm", "pan", "bowl", "prep", "station", "pizza", "burger", "taco", "salsa"],
    variants: ["round", "gastronorm", "rail"],
    slots: { food: "food.apple", pan: "metal.steel" },
    anchors: ["inside", "slot0"],
    params: { contents: "'diced' | 'shred' | 'leaf' | 'round' (default diced for round, shred for gastronorm)" },
    heroScale: 1.2,
    states: {
      fill: {
        desc: "contents level 0..1 (1 = heaped to about 80-90 % of the pan depth)",
        default: 1,
        range: [0, 1],
        apply: (o, v) => {
          const t = Number(v);
          o.traverse((p) => {
            if (!p.name.startsWith("food")) return;
            p.scale.y = Math.max(0.05, t);
            p.visible = t > 0.02;
          });
        }
      }
    },
    gallery: { gastronorm: { variant: "gastronorm" }, rail: { variant: "rail" }, empty: { variant: "round", state: { fill: 0 } } },
    build(c) {
      const b = c.b;
      const pan = c.overridden("pan") ? c.m("pan") : STAINLESS();
      const gnPan = (f, i, look, kind) => {
        const W = 0.176;
        const D = 0.162;
        const H = 0.1;
        const warp = (v) => {
          const a = Math.atan2(v.z, v.x);
          const rr = Math.hypot(v.x, v.z);
          const k = 1 / Math.pow(Math.pow(Math.abs(Math.cos(a)), 7) + Math.pow(Math.abs(Math.sin(a)), 7), 1 / 7);
          v.x = Math.cos(a) * rr * k * W * 0.98;
          v.z = Math.sin(a) * rr * k * D * 0.98;
        };
        shell(f, { outer: [[0, 0], [0.47, 0], [0.48, 6e-3], [0.5, H - 6e-3], [0.515, H]], wall: 4e-3, look: pan, seg: 40, warp });
        const fl = lathe([[0.506, H - 3e-3], [0.576, H - 3e-3], [0.576, H], [0.513, H], [0.506, H - 3e-3]], 40, 0);
        deform(fl, (v) => warp(v), true);
        f.add(crease(fl, 50), pan);
        const fp = f.part(`food${i || ""}`, { p: [0, 6e-3, 0] });
        mound(fp, { kind, look, rx: W * 0.45, rz: D * 0.45, h: 0.11, n: kind === "leaf" ? 42 : kind === "shred" ? 72 : 60, rnd: c.rnd, rect: true, full: true, size: kind === "leaf" ? 0.012 : 0.01 });
        f.mark(`slot${i}`, [0, 6e-3, 0]);
        return W + 6e-3;
      };
      if (c.variant === "round") {
        vessel(b, { profile: "mixingBowl", h: 0.06, r: 0.08, look: pan, wall: 2e-3, lip: "roll" });
        const fp = b.part("food", { p: [0, 0.02, 0] });
        mound(fp, { kind: c.param("contents", "diced"), look: c.m("food"), rx: 0.058, rz: 0.058, h: 0.056, n: 45, rnd: c.rnd, size: 9e-3 });
        b.mark("slot0", [0, 4e-3, 0]);
      } else if (c.variant === "gastronorm") {
        gnPan(b, 0, c.m("food", "food.lemon"), c.param("contents", "shred"));
        b.mark("inside", [0, 6e-3, 0]);
      } else {
        const looks = [[c.m("food"), "diced"], [C(8176186, "leaf"), "leaf"], [C(16173130), "shred"]];
        looks.forEach(([l, k], i) => gnPan(b.at({ p: [(i - 1) * 0.2, 0.02, 0] }), i, l, k));
        b.add(rbox(0.63, 0.02, 0.2, 6e-3), STAINLESS(), { p: [0, 0.01, 0] });
        b.add(rbox(0.63, 0.012, 0.01, 4e-3), "paint.primary", { p: [0, 0.01, 0.1] });
        b.mark("inside", [-0.2, 0.026, 0]);
      }
    }
  },
  sushi: {
    desc: "Sushi set: salmon / tuna nigiri, maki roll and slices, hangiri rice tub, nori sheet, salmon and tuna blocks, bamboo rolling mat (roll state)",
    category: "kitchen",
    tags: ["sushi", "nigiri", "maki", "roll", "nori", "salmon", "tuna", "rice", "japanese", "makisu", "conveyor"],
    variants: SUSHI,
    anchors: ["top"],
    heroScale: 1.5,
    states: {
      roll: {
        desc: "bamboo mat curl 0 flat .. 1 rolled (bambooMat only)",
        default: 0,
        range: [0, 1],
        apply: (o, v) => {
          const m = o.getObjectByName("mat");
          const cd = o.getObjectByName("matCord");
          if (!m || !cd) return;
          const [g1, g2, [cy, cz]] = matGeo(Number(v));
          m.geometry.dispose();
          cd.geometry.dispose();
          m.geometry = g1;
          cd.geometry = g2;
          const mk = o.getObjectByName("matMaki");
          if (mk) {
            mk.position.set(0, cy, cz);
            mk.visible = Number(v) > 0.35;
          }
        }
      }
    },
    gallery: { ...Object.fromEntries(SUSHI.slice(1).map((v) => [v, { variant: v }])), matRolled: { variant: "bambooMat", state: { roll: 1 } } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      let top = 0.03;
      if (v === "nigiri" || v === "nigiriTuna") {
        b.add(faceted(riceBlob(0.024, 0.011, 0.012, c.seed)), C(RICE, "flat"), { p: [0, 0.011, 0] });
        const g = rboxN(0.062, 7e-3, 0.028, 3e-3, 16, 1, 4);
        deform(g, (p) => {
          p.y -= (p.x / 0.031) ** 2 * 8e-3;
        });
        if (v === "nigiri") b.add(salmonPaint(g), "vc.gloss", { p: [0, 0.024, 0], r: [0, 0.15, 0] });
        else b.add(tunaPaint(g), "vc.gloss", { p: [0, 0.024, 0], r: [0, 0.15, 0] });
        top = 0.028;
      } else if (v === "maki") {
        makiRoll(b.at({ p: [0, 0.022, 0] }), 0.2);
        top = 0.044;
      } else if (v === "makiSlices") {
        for (let i = 0; i < 6; i++) {
          const f = b.at({ p: [(i - 2.5) * 0.047, 0, 0], r: [0, i * 0.7, 0] });
          f.add(cyl(0.022, 0.022, 18), C(NORI));
          f.add(faceted(riceBlob(0.02, 3e-3, 0.02, i + 4)), C(RICE, "flat"), { p: [0, 0.022, 0] });
          f.add(cyl(7e-3, 45e-4, 10), C(SALMON, "gloss"), { p: [3e-3, 0.021, 0] });
          f.add(cyl(4e-3, 45e-4, 8), C(6990918, "gloss"), { p: [-6e-3, 0.021, 3e-3] });
        }
        top = 0.026;
      } else if (v === "riceTub") {
        const R = 0.2;
        const vi = shell(b, { outer: [[0, 0], [R * 0.96, 0], [R * 0.98, 6e-3], [R, 0.075]], wall: 0.012, look: "wood.light", seg: 48 });
        void vi;
        for (const y of [0.018, 0.058]) {
          const g = torus(R * 0.985 + (y - 6e-3) * 0.03, 4e-3, 6, 48);
          g.rotateX(PI / 2);
          b.add(g, "metal.copper", { p: [0, y, 0] });
        }
        const rp = [[0, 0], [0.186, 0], [0.186, 0.03]];
        for (let k = 1; k <= 7; k++) {
          const t = k / 7;
          rp.push([0.186 * (1 - t), 0.03 + 0.03 * Math.sin(t * PI / 2)]);
        }
        const rg = lathe(rp, 30, 0);
        deform(rg, (p) => {
          if (p.y > 0.025) p.y += (noise3(p.x * 90, p.z * 90, 3) - 0.35) * 0.012 + (noise3(p.x * 300, p.z * 300, 4) - 0.5) * 4e-3;
        });
        tint(rg, (x, y, z) => 0.92 + 0.08 * noise3(x * 500, y * 500, z * 500, 6));
        b.add(faceted(rg), C(16052194, "flat"), { p: [0, 0.012, 0] });
        const sh = b.at({ p: [0.03, 0.082, 0.05], r: [0, 0.5, -0.22] });
        const blade = ellipsoid(0.042, 5e-3, 0.034, 14, 6);
        deform(blade, (p) => {
          p.y += (p.x / 0.042) ** 2 * 4e-3;
        });
        sh.add(blade, C(15786684, "satin"), { p: [-0.04, 0, 0] });
        sh.add(rbox(0.13, 8e-3, 0.022, 4e-3), C(15786684, "satin"), { p: [0.06, 3e-3, 0] });
        b.mark("inside", [0, 0.018, 0]);
        top = 0.08;
      } else if (v === "nori") {
        const g = rboxN(0.21, 22e-4, 0.19, 9e-4, 6, 1, 6);
        tint(g, (x, _y, z) => 0.85 + 0.25 * noise3(x * 120, z * 120, 5));
        b.add(g, C(2242591), { p: [0, 11e-4, 0] });
        top = 23e-4;
      } else if (v === "salmon" || v === "tuna") {
        const g = rboxN(0.15, 0.032, 0.065, 5e-3, 24, 3, 8);
        if (v === "salmon") b.add(salmonPaint(g, 120), "vc.gloss", { p: [0, 0.016, 0] });
        else b.add(tunaPaint(g), "vc.gloss", { p: [0, 0.016, 0] });
        top = 0.032;
      } else {
        const [g1, g2] = matGeo(0);
        b.mesh("mat", g1, "bamboo");
        b.mesh("matCord", g2, "cotton");
        makiRoll(b.part("matMaki"), 0.2);
        top = 8e-3;
      }
      b.mark("top", [0, top, 0]);
    }
  },
  taco: {
    desc: "Street-food taco set: filled taco, flat tortilla (cooked state with char spots), fillings bowl of salsa, squeeze sauce bottle",
    category: "kitchen",
    tags: ["taco", "tortilla", "mexican", "street food", "salsa", "sauce", "bottle", "filling"],
    variants: ["taco", "tortilla", "fillingsBowl", "sauceBottle"],
    slots: { sauce: "plastic.primary" },
    anchors: ["top"],
    heroScale: 1.4,
    states: {
      cooked: {
        desc: "tortilla 0 raw .. 1 toasted with char spots",
        default: 0.6,
        range: [0, 1],
        apply: (o, v) => {
          const t = Number(v);
          recolor(o, "tortilla", doubleSided(C(ramp(t, TORTILLA), "matte")));
          vis(o, "char", t > 0.35);
        }
      }
    },
    gallery: { tortilla: { variant: "tortilla" }, fillingsBowl: { variant: "fillingsBowl" }, sauceBottle: { variant: "sauceBottle" } },
    build(c) {
      const b = c.b;
      const rnd = c.rnd;
      if (c.variant === "taco") {
        const t = b.part("tortilla");
        t.add(faceted(tacoShell()), doubleSided(C(TORTILLA[1], "matte")));
        const ch = b.part("char");
        for (let i = 0, n = 0; n < 12 && i < 200; i++) {
          const x = (rnd() - 0.5) * 0.12;
          const s = rnd() < 0.5 ? 1 : -1;
          const wallTop = 1e-3 + 0.022 + Math.sqrt(0.085 ** 2 - x * x) - TACO_SEAT - 0.022 * (PI / 2) - 5e-3;
          const yy = 0.028 + rnd() * (wallTop - 0.028);
          if (wallTop < 0.031) continue;
          n++;
          ch.add(faceted(ellipsoid(26e-4, 36e-4, 6e-4, 6, 3)), C(11036206, "matte"), { p: [x, yy, s * (TACO_SEAT + 0.022 + 4e-4 + 0.3 * (yy - 0.023))], r: [s * 0.29, 0, 0] });
        }
        const fill = b.at({ p: [0, 0.012, 0] });
        mound(fill, { kind: "kernel", look: C(8014378, "matte"), look2: C(6174752, "matte"), rx: 0.065, rz: 0.022, h: 0.04, n: 40, rnd, size: 0.011, base: false });
        mound(fill.at({ p: [0, 0.02, 0] }), { kind: "leaf", look: C(9225790, "leaf"), rx: 0.06, rz: 0.025, h: 0.03, n: 18, rnd, size: 9e-3, base: false });
        mound(fill.at({ p: [0, 0.032, 0] }), { kind: "diced", look: C(14169130, "gloss"), rx: 0.055, rz: 0.023, h: 0.015, n: 12, rnd, size: 7e-3, base: false });
        mound(fill.at({ p: [0, 0.038, 0] }), { kind: "shred", look: C(16173130), rx: 0.055, rz: 0.021, h: 0.012, n: 16, rnd, size: 7e-3, base: false });
        b.mark("top", [0, 0.06, 0]);
      } else if (c.variant === "tortilla") {
        const t = b.part("tortilla");
        const curl = (r, a) => r > 0.075 ? ((r - 0.075) / 0.025) ** 2 * (4e-3 + 2e-3 * Math.sin(a * 3)) : 0;
        const tp = [[0, 0]];
        for (let k = 1; k <= 8; k++) tp.push([0.097 * (k / 8), 0]);
        tp.push([0.1, 15e-4], [0.097, 3e-3]);
        for (let k = 7; k >= 0; k--) tp.push([0.097 * (k / 8), 32e-4]);
        const g = lathe(tp, 40, 0);
        deform(g, (v) => {
          const a = Math.atan2(v.z, v.x);
          const k = 1 + 0.015 * Math.sin(a * 5);
          v.x *= k;
          v.z *= k;
          v.y += curl(Math.hypot(v.x, v.z), a);
        });
        tint(g, (x, y, z) => noise3(x * 120, z * 120, 41) > 0.62 ? 1.12 : 0.97 + 0.04 * noise3(x * 300, y, z * 300, 42));
        t.add(crease(g, 60), doubleSided(C(TORTILLA[1], "matte")));
        const ch = b.part("char");
        for (const [x, z] of scatterDisc(rnd, 14, 0.07, 0.014)) ch.add(faceted(ellipsoid(35e-4 + rnd() * 3e-3, 4e-4, 3e-3, 6, 3)), C(11036206, "matte"), { p: [x, 33e-4, z], r: [0, rnd() * 3, 0] });
        b.mark("top", [0, 4e-3, 0]);
      } else if (c.variant === "fillingsBowl") {
        vessel(b, { profile: "bowl", h: 0.055, r: 0.065, look: "ceramic.terracotta", inner: "ceramic.white", foot: "ring" });
        mound(b.at({ p: [0, 0.03, 0] }), { kind: "diced", look: C(13119518, "gloss"), look2: C(15226954, "gloss"), rx: 0.05, rz: 0.05, h: 0.03, n: 40, rnd, size: 8e-3 });
        mound(b.at({ p: [0, 0.05, 0] }), { kind: "diced", look: C(6268986, "leaf"), look2: C(16050928), rx: 0.04, rz: 0.04, h: 0.012, n: 22, rnd, size: 5e-3, base: false });
        b.mark("inside", [0, 6e-3, 0]);
        b.mark("top", [0, 0.068, 0]);
      } else {
        b.add(smooth([[0, 0], [0.026, 0], [0.029, 5e-3], [0.029, 0.14], [0.025, 0.158], [0.016, 0.166], [0, 0.167]], 28, (a, y) => y > 0.03 && y < 0.12 ? 1 - 0.04 * Math.max(0, Math.cos(a)) : 1), c.m("sauce"));
        b.add(smooth([[0, 0.163], [0.019, 0.163], [0.019, 0.182], [0.012, 0.188], [0, 0.188]], 20), "plastic.white");
        nozzleTip(b.at({ p: [0, 0.188, 0] }), { type: "glue", look: "plastic.white", size: 1.3 });
        wrapLabel(b, { r: 0.0298, y: 0.08, h: 0.06, arc: 1.8, text: "HOT", bg: "#f5c84a", fg: "#9c2a20" });
        b.mark("grip", [0, 0.08, 0], gripRot([0, 1, 0], [0, 0, 1]));
        b.mark("spout", [0, 0.23, 0], aim([0, 1, 0]));
        b.mark("top", [0, 0.23, 0]);
      }
    }
  },
  pancake: {
    desc: "Pancake, 14 cm (cooked state: batter, bubbles ready to flip around 0.3-0.6, golden, burnt) or a syrup-and-butter stack of three",
    category: "kitchen",
    tags: ["pancake", "flapjack", "breakfast", "griddle", "flip", "syrup", "butter"],
    variants: ["single", "stack"],
    anchors: ["top"],
    heroScale: 1.4,
    states: {
      cooked: {
        desc: "0 wet batter .. 0.6 golden .. 1 burnt; bubbles show while 0.2..0.6 (time to flip)",
        default: 0.6,
        range: [0, 1],
        apply: (o, v) => {
          const t = Number(v);
          recolor(o, "cake", t < 0.15 ? tuned(ramp(t, PANCAKE), { rough: 0.12 }) : C(ramp(t, PANCAKE), t < 0.3 ? "satin" : "matte"));
          const cake = o.getObjectByName("cake");
          if (cake) cake.scale.set(t < 0.15 ? 1.05 : 1, t < 0.15 ? 0.32 : 1, t < 0.15 ? 1.05 : 1);
          vis(o, "bubbles", t > 0.2 && t < 0.6);
          vis(o, "char", t > 0.85);
        }
      }
    },
    gallery: { batter: { state: { cooked: 0.05 } }, bubbles: { state: { cooked: 0.4 } }, burnt: { state: { cooked: 1 } }, stack: { variant: "stack" } },
    build(c) {
      const b = c.b;
      const rnd = c.rnd;
      if (c.variant === "stack") {
        let off = [0, 0];
        for (let i = 0; i < 3; i++) {
          off = [(rnd() - 0.5) * 4e-3, (rnd() - 0.5) * 4e-3];
          pancakeDisc(b.at({ r: [0, i * 1.1, 0], p: [off[0], 0, off[1]] }), i * PAN_STEP, C(PANCAKE[2] - 394758 * i, "matte"));
        }
        const ty = 2 * PAN_STEP + pancakeTop(0.04);
        const lobe = (a) => 1 + 0.07 * Math.sin(a * 3 + 1) + 0.05 * Math.sin(a * 5 + 2) + 0.03 * Math.sin(a * 9);
        b.add(smooth([[0, ty - 12e-4], [0.058, ty - 12e-4], [0.061, ty - 2e-4], [0.056, ty + 14e-4], [0.03, ty + 2e-3], [0, ty + 22e-4]], 32, (a) => lobe(a)), C(10246682, "gloss"));
        const side = PAN_SIDE.slice(2);
        const y2 = 2 * PAN_STEP;
        const lobes = [0.3, 1.25, 2.4, 3.3, 4.4, 5.5];
        for (let i = 0; i < lobes.length; i++) {
          const a = lobes[i] + (rnd() - 0.5) * 0.2;
          const wob = 1 + 0.012 * Math.sin((a + 2.2) * 5) + 6e-3 * Math.sin((a + 2.2) * 11);
          const hEnd = PAN_T * (0.55 - rnd() * 0.3);
          const at = (h, out) => {
            const r = interpR(side, h) * wob + out;
            return [off[0] + Math.cos(a) * r, y2 + h, off[1] + Math.sin(a) * r];
          };
          const w = 24e-4 + rnd() * 8e-4;
          b.add(sweep([at(PAN_T, -7e-3), at(PAN_T + 4e-4, -2e-3), at(PAN_T * 0.86, 6e-4), at(PAN_T * 0.7, 8e-4), at(hEnd, 7e-4)], (t) => w * (1 - 0.25 * t) * (t < 0.2 ? 0.75 + 1.25 * t : 1) * (t > 0.85 ? 1 + (t - 0.85) * 2 : 1), { seg: 7, radial: 6, caps: [true, "round"] }), C(10246682, "gloss"));
        }
        b.add(rbox(0.024, 9e-3, 0.02, 3e-3), C(16310410), { p: [4e-3, ty + 55e-4, 0], r: [0, 0.4, 0] });
        b.mark("top", [0, ty + 0.01, 0]);
        return;
      }
      pancakeDisc(b.part("cake"), 0, C(PANCAKE[2], "matte"));
      const bub = b.part("bubbles");
      const pores = [];
      for (const [x, z] of scatterDisc(rnd, 18, 0.054, 0.012)) {
        const r = 19e-4 + rnd() * 1e-3;
        const yy = pancakeTop(Math.hypot(x, z));
        const g = lathe([[r + 12e-4, -4e-4], [r + 5e-4, 35e-5], [r, 1e-4], [r * 0.7, -5e-4], [0, -6e-4]], 10, 0);
        paint(g, (_px, py) => py < -2e-4 ? 10121792 : py < 0 ? 13148262 : 16443060);
        g.translate(x, yy, z);
        pores.push(g);
      }
      bub.add(merge(pores, true), "vc.satin");
      const ch = b.part("char");
      const blots = [];
      for (const [x, z] of scatterDisc(rnd, 9, 0.058, 0.016)) {
        const g = disc(4e-3 + rnd() * 5e-3, 9);
        deform(g, (v) => {
          const k = 0.7 + 0.6 * noise3(v.x * 400 + x * 50, 0, v.z * 400, 50);
          v.x *= k;
          v.z *= k;
        });
        g.translate(x, pancakeTop(Math.hypot(x, z)) + 25e-5, z);
        blots.push(g);
      }
      const rim = lathe([[0.0705, PAN_T * 0.62], [0.0707, PAN_T * 0.7], [0.0697, PAN_T * 0.88], [0.0675, PAN_T * 1.005], [0.06, pancakeTop(0.06) + 2e-4]], 24, 0);
      radial(rim, (a) => 1.004 + 0.012 * Math.sin(a * 5) + 6e-3 * Math.sin(a * 11));
      blots.push(rim);
      ch.add(merge(blots, false), C(2364426, "matte"));
      b.mark("top", [0, pancakeTop(0) + 1e-3, 0]);
    }
  },
  batterJug: {
    desc: "Batter jug, 18 cm: clear plastic pitcher with a red handle and rim band, dark measuring marks, pulled pouring lip and yellow pancake batter (fill state)",
    category: "kitchen",
    tags: ["batter", "jug", "pitcher", "pancake", "pour", "measuring"],
    slots: { body: "plastic.white", batter: "food.vanilla", accent: "paint.primary", marks: "paint.dark" },
    anchors: ["grip", "spout", "inside", "surface"],
    tool: { shape: "compact", forward: [0, 0, 1] },
    heroScale: 1.2,
    states: { fill: { desc: "batter level 0..1", default: 0.75, range: [0, 1], apply: (o, v) => setLiquidLevel(o, Number(v)) } },
    gallery: { empty: { state: { fill: 0 } } },
    build(c) {
      const b = c.b;
      const warp = pitcherWarp(0.165, 0.115, 0.032, 9e-3, 5);
      const body = c.overridden("body") ? c.m("body") : tuned("vc.gloss", { opacity: 0.5, rough: 0.15 });
      const v = shell(b, {
        outer: [[0, 0], [0.052, 0], [0.056, 5e-3], [0.058, 0.05], [0.056, 0.12], [0.06, 0.165]],
        wall: 3e-3,
        look: body,
        seg: 44,
        creaseDeg: 75,
        warp,
        shade: (x, _y, z) => {
          const e = Math.abs(Math.sin(Math.atan2(x, z) - 0.6));
          return [0.9 - 0.16 * e, 0.94 - 0.1 * e, 0.98 - 0.04 * e];
        }
      });
      const batter = c.overridden("batter") ? c.m("batter") : lit(15260072, "satin", 0.22);
      liquid(b, shrinkIn(v, 2e-3), { look: batter, surface: lit(16182472, "gloss", 0.15), level: 0.75, margin: 0.08 });
      b.mark("inside", [0, v.floorY, 0]);
      b.add(smooth([[0.0525, -1e-4], [0.0555, 2e-4], [0.0574, 4e-3], [0.0578, 75e-4], [0.0552, 75e-4], [0.0525, 2e-3]], 32), c.overridden("body") ? c.m("body") : tuned(13227230, { opacity: 0.75, rough: 0.2 }));
      const rim = lathe([[0.0585, 0.152], [0.0612, 0.153], [0.0618, 0.16], [0.0604, 0.161], [0.058, 0.16], [0.0585, 0.152]], 44, 0);
      deform(rim, (p) => warp(p), true);
      b.add(crease(rim, 75), c.m("accent"));
      for (let i = 0; i < 4; i++) {
        const y = 0.04 + i * 0.026;
        const r = interpR([[0.058, 0.05], [0.056, 0.12]], y);
        const w = (i % 2 ? 0.012 : 0.022) / r;
        const a = 0.75;
        const mg = lathe([[r - 3e-4, y - 2e-3], [r + 6e-4, y - 2e-3], [r + 6e-4, y + 2e-3], [r - 3e-4, y + 2e-3]], 6, 0, a - w / 2, w);
        b.add(crease(mg, 40), c.m("marks"));
      }
      handle(b, { type: "loop", a: [0, 0.145, -0.056], b: [0, 0.045, -0.057], out: [0, 0, -1], reach: 0.035, r: 75e-4, look: c.m("accent") });
      b.mark("spout", [0, 0.176, 0.094], aim([0, -0.35, 1]));
    }
  },
  iceCreamTub: {
    desc: "Ice cream dipping tub, 5 L (20 cm wide, 18 cm tall): printed cardboard tub with a flavour-coloured rim band, a wide front label and scooped ice cream in 6 flavours; fill state lowers the surface",
    category: "kitchen",
    tags: ["ice cream", "tub", "gelato", "scoop", "dessert", "freezer", "parlour", "flavour", "vanilla", "chocolate"],
    variants: Object.keys(FLAVOURS),
    slots: { flavour: "food.vanilla", band: "paint.primary", tub: "paper.white" },
    anchors: ["inside", "surface", "label"],
    heroScale: 1,
    states: {
      fill: {
        desc: "ice cream level 0..1",
        default: 0.9,
        range: [0, 1],
        apply: (o, v) => {
          const p = o.getObjectByName("cream");
          const s = o.getObjectByName("surface");
          const t = clamp01(Number(v));
          if (p) {
            p.scale.y = Math.max(0.04, t);
            p.visible = t > 0.02;
          }
          if (s) s.position.y = 5e-3 + 0.168 * t;
        }
      }
    },
    gallery: Object.fromEntries(Object.keys(FLAVOURS).slice(1).map((v) => [v, { variant: v }])),
    build(c) {
      const b = c.b;
      const H = 0.18;
      const R0 = 0.092;
      const R1 = 0.1;
      const rAt = (y) => R0 + (R1 - R0) * y / H;
      shell(b, { outer: [[0, 0], [R0 - 3e-3, 0], [R0, 4e-3], [R1, H]], wall: 3e-3, look: c.m("tub"), seg: 40 });
      const fl = c.m("flavour", FLAVOURS[c.variant]);
      const print = (y0, y1, look) => b.add(smooth([[rAt(y0) - 4e-4, y0], [rAt(y0) + 7e-4, y0], [rAt(y1) + 7e-4, y1], [rAt(y1) - 4e-4, y1]], 40, void 0, 40), look);
      print(0.02, 0.13, c.m("band"));
      print(0.155, 0.163, c.m("band"));
      wrapLabel(b, { r: rAt(0.075) + 26e-4, y: 0.075, h: 0.062, arc: 1.2, text: c.variant.toUpperCase(), bg: "#f4f1ea", fg: "#2e3038" });
      const cr = b.part("cream", { p: [0, 5e-3, 0] });
      const dents = [[0.04, 0.02, 0.028], [-0.035, 0.03, 0.026], [5e-3, -0.045, 0.027]];
      const prof = [[0, 0], [R0 - 4e-3, 0], [rAt(0.16) - 35e-4, 0.16]];
      const rIn = rAt(0.16) - 35e-4;
      for (let k = 1; k <= 9; k++) {
        const t = k / 9;
        const r = rIn * (1 - t);
        const lip = Math.exp(-((1 - t - 0.93) ** 2) / 3e-3) * 8e-3;
        prof.push([r, 0.164 + 6e-3 * Math.sin(t * PI * 0.5) + lip]);
      }
      const g = lathe(prof, 36, 0);
      deform(g, (p) => {
        if (p.y < 0.158) return;
        let d = 0;
        for (const [x, z, rr] of dents) d += Math.max(0, 1 - ((p.x - x) ** 2 + (p.z - z) ** 2) / (rr * rr)) ** 1.5 * 0.014;
        p.y += (noise3(p.x * 40, p.z * 40, 3) - 0.5) * 4e-3 - d;
      });
      cr.add(crease(g, 70), fl);
      dents.forEach(([x, z, rr], i) => {
        const a = Math.atan2(z, x) + 0.4 * i;
        const pts = [];
        for (let k = 0; k <= 8; k++) {
          const t = k / 8;
          const ang = a - 1.1 + 2.2 * t;
          pts.push([x + Math.cos(ang) * rr, 0.168 + Math.sin(t * PI) * 3e-3, z + Math.sin(ang) * rr]);
        }
        cr.add(sweep(pts, (t) => 55e-4 * Math.sin(PI * (0.1 + 0.8 * t)), { seg: 10, radial: 7, caps: "round" }), fl);
      });
      b.mark("inside", [0, 5e-3, 0]);
      b.mark("surface", [0, 0.155, 0]);
    }
  },
  sundae: {
    budget: "medium",
    desc: "Ice cream sundae: tulip glass (or paper cup) with three scoops, whipped cream, sprinkles, wafer and a cherry (toppings state); `top` marks the cherry",
    category: "kitchen",
    tags: ["sundae", "ice cream", "dessert", "scoop", "cherry", "sprinkles", "whipped cream", "parlour", "truck"],
    variants: ["glass", "cup"],
    slots: { scoop1: "food.vanilla", scoop2: "food.strawberry", scoop3: "food.chocolate", cup: "paint.primary" },
    anchors: ["inside", "top"],
    heroScale: 1.4,
    states: {
      toppings: {
        desc: "none | sprinkles | cherry | full",
        default: "full",
        values: ["none", "sprinkles", "cherry", "full"],
        apply: (o, v) => {
          vis(o, "sprinkles", v === "sprinkles" || v === "full");
          vis(o, "cherry", v === "cherry" || v === "full");
          vis(o, "cream", v === "full");
        }
      }
    },
    gallery: { cup: { variant: "cup", state: { toppings: "sprinkles" } } },
    build(c) {
      const b = c.b;
      const rnd = c.rnd;
      const glass = c.variant === "glass";
      let y0;
      let rTop;
      if (glass) {
        b.add(smooth([[0, 0], [0.038, 0], [0.038, 4e-3], [0.02, 8e-3], [6e-3, 0.014], [55e-4, 0.05], [0, 0.06]], 32), "glass.clear");
        vessel(b.at({ p: [0, 0.052, 0] }), { profile: [[0.3, 0], [0.75, 0.25], [0.95, 0.6], [1, 1]], h: 0.09, r: 0.055, look: "glass.clear", wall: 25e-4 });
        b.add(smooth([[0, 0.058], [0.02, 0.058], [0.04, 0.075], [0.05, 0.11], [0, 0.11]], 28), c.m("scoop2"));
        y0 = 0.13;
        rTop = 0.055;
      } else {
        shell(b, { outer: [[0, 0], [0.035, 0], [0.036, 3e-3], [0.048, 0.065]], wall: 15e-4, look: c.m("cup"), seg: 32 });
        b.add(smooth([[0.0388, 0.02], [0.0399, 0.02], [0.0467, 0.055], [0.0456, 0.055], [0.0388, 0.02]], 32), "paint.white");
        y0 = 0.07;
        rTop = 0.048;
      }
      b.mark("inside", [0, glass ? 0.058 : 3e-3, 0]);
      const sc1 = glass ? [[-0.022, 0, 4e-3, "scoop1"], [0.022, 0, -4e-3, "scoop3"], [0, 0.034, 0, "scoop2"]] : [[-0.018, 0, 0, "scoop1"], [0.018, 0, 0, "scoop3"]];
      let topY = y0;
      sc1.forEach(([x, dy, z, s], i) => {
        const r = glass ? 0.03 : 0.028;
        b.add(scoop(r, c.seed + i), c.m(s), { p: [x, y0 + dy, z] });
        topY = Math.max(topY, y0 + dy + r * 0.85);
      });
      void rTop;
      const cream = b.part("cream");
      const sp = [];
      for (let i = 0; i <= 36; i++) {
        const t = i / 36;
        const a = t * TAU * 2.2;
        const r = 0.018 * (1 - t * 0.85);
        sp.push([Math.cos(a) * r, topY - 6e-3 + t * 0.03, Math.sin(a) * r]);
      }
      cream.add(sweep(sp, (t) => 9e-3 * (1 - t * 0.5), { seg: 60, radial: 9, caps: [true, "round"] }), "cotton");
      const ch = b.part("cherry");
      const cy = topY + 0.028;
      ch.add(sphere(9e-3, 14, 10), "food.cherry", { p: [0, cy + 8e-3, 0] });
      ch.add(sweep([[0, cy + 0.012, 0], [3e-3, cy + 0.028, 0], [0.012, cy + 0.036, 0]], 1e-3, { seg: 6, radial: 4, caps: [true, true] }), "wood.dark");
      const spr = b.part("sprinkles");
      for (let i = 0; i < 36; i++) {
        const a = rnd() * TAU;
        const el = 0.25 + rnd() * 1.1;
        const [x, dy, z] = sc1[i % sc1.length];
        const r = (glass ? 0.03 : 0.028) * 0.98;
        sprinkle(spr, rnd, [x + Math.cos(a) * Math.cos(el) * r, y0 + dy + Math.sin(el) * r * 0.85, z + Math.sin(a) * Math.cos(el) * r], i);
      }
      if (glass) b.add(rbox(0.012, 0.06, 4e-3, 2e-3), "food.waffle", { p: [0.035, topY + 5e-3, -0.012], r: [0, 0.3, -0.35] });
      b.mark("top", [0, cy + 0.017, 0]);
    }
  },
  pastry: {
    desc: "Bakery pastries: croissant, iced donut with sprinkles, frosted cupcake, blueberry muffin, iced cinnamon roll, chocolate eclair, macarons (3), scored bread loaf",
    category: "kitchen",
    tags: ["pastry", "bakery", "croissant", "donut", "doughnut", "cupcake", "muffin", "cinnamon roll", "eclair", "macaron", "bread", "loaf", "cake"],
    variants: PASTRIES,
    slots: { icing: "food.strawberry", dough: "food.bread", liner: "paint.secondary" },
    anchors: ["grip", "top"],
    tool: { shape: "compact", forward: [0, 1, 0] },
    heroScale: 1.5,
    gallery: Object.fromEntries(PASTRIES.slice(1).map((v) => [v, { variant: v }])),
    build(c) {
      const h = buildPastry(c);
      c.b.mark("grip", [0, h * 0.5, 0], gripRot([0, 1, 0], [0, 0, 1]));
      c.b.mark("top", [0, h, 0]);
    }
  },
  cake: {
    budget: "medium",
    desc: "Tiered decoratable cake on a silver board (1-3 tiers, 25 cm wide): icing, bead piping, chocolate drips; toppings state berries / candles / sprinkles / none, lit candles; tierN anchors on each tier top",
    category: "kitchen",
    tags: ["cake", "birthday", "wedding", "tier", "bakery", "icing", "candles", "decorate", "dessert"],
    variants: ["two", "one", "three"],
    slots: { icing: "food.vanilla", piping: "food.strawberry", drip: "food.chocolate", board: "metal.brushed" },
    anchors: ["tier0", "top", "surface"],
    heroScale: 1.3,
    states: {
      topping: {
        desc: "decoration on the top tier",
        default: "berries",
        values: ["berries", "candles", "sprinkles", "none"],
        apply: (o, v) => {
          vis(o, "berries", v === "berries");
          vis(o, "candles", v === "candles");
          vis(o, "sprinkles", v === "sprinkles");
        }
      },
      lit: { desc: "candle flames on / off", default: true, apply: (o, v) => vis(o, "flames", !!v) }
    },
    gallery: {
      one: { variant: "one", state: { topping: "candles" }, slots: { icing: "food.strawberry", piping: "paint.white" } },
      three: { variant: "three", state: { topping: "sprinkles" }, slots: { icing: "food.mint", piping: "paint.white", drip: "food.strawberry" } }
    },
    build(c) {
      const b = c.b;
      const rnd = c.rnd;
      const tiers = CAKE_TIERS[c.variant] ?? CAKE_TIERS.two;
      const R0 = tiers[0][0] + 0.025;
      b.add(smooth([[0, 0], [R0, 0], [R0 + 2e-3, 4e-3], [R0, 8e-3], [0, 8e-3]], 48), c.m("board"));
      let y = 8e-3;
      tiers.forEach(([R, H], i) => {
        const y0 = i ? y - 2e-3 : y;
        b.add(smooth([[0, y0], [R, y0], [R, y + H - 7e-3], [R - 25e-4, y + H - 2e-3], [R - 8e-3, y + H], [0, y + H]], 48), c.m("icing"));
        b.add(beadRing(R + 2e-3, Math.round(R * 130), 72e-4), c.m("piping"), { p: [0, y + 5e-3, 0] });
        b.add(beadRing(R - 5e-3, Math.round(R * 125), 58e-4), c.m("piping"), { p: [0, y + H + 25e-4, 0] });
        if (i === tiers.length - 1) {
          const n = 16;
          for (let k = 0; k < n; k++) {
            const a = k / n * TAU + (rnd() - 0.5) * 0.25;
            const len = k % 3 === 0 ? 0.03 + rnd() * 0.012 : 9e-3 + rnd() * 0.016;
            const w = 34e-4 + rnd() * 18e-4;
            const ca = Math.cos(a);
            const sa = Math.sin(a);
            b.add(
              sweep(
                [[ca * (R - 0.012), y + H - 45e-4, sa * (R - 0.012)], [ca * (R - 4e-3), y + H - 5e-4, sa * (R - 4e-3)], [ca * (R + 12e-4), y + H - 6e-3, sa * (R + 12e-4)], [ca * (R + 16e-4), y + H - len * 0.6, sa * (R + 16e-4)], [ca * (R + 18e-4), y + H - len, sa * (R + 18e-4)]],
                (t) => w * (t < 0.2 ? 0.75 + 1.25 * t : 1 - 0.25 * Math.sin(PI * clamp01((t - 0.2) / 0.65))) * (t > 0.85 ? 1 + (t - 0.85) * 2.5 : 1),
                { seg: 7, radial: 6, caps: [true, "round"] }
              ),
              c.m("drip")
            );
          }
        }
        y += H;
        b.mark(`tier${i}`, [0, y, 0]);
      });
      const [Rt] = tiers[tiers.length - 1];
      const be = b.part("berries");
      for (let k = 0; k < 9; k++) {
        const a = k / 9 * TAU;
        be.add(faceted(sphere(9e-3, 10, 8)), "food.cherry", { p: [Math.cos(a) * Rt * 0.62, y + 8e-3, Math.sin(a) * Rt * 0.62] });
        be.add(sphere(6e-3, 8, 6), C(3816058, "gloss"), { p: [Math.cos(a + 0.35) * Rt * 0.4, y + 5e-3, Math.sin(a + 0.35) * Rt * 0.4] });
      }
      be.add(sphere(0.011, 10, 8), "food.cherry", { p: [0, y + 0.01, 0] });
      const cn = b.part("candles");
      const fl = cn.part("flames");
      for (let k = 0; k < 5; k++) {
        const a = k / 5 * TAU + 0.3;
        const p = [Math.cos(a) * Rt * 0.55, y, Math.sin(a) * Rt * 0.55];
        const g = cyl(35e-4, 0.05, 10);
        tint(g, (_x, yy) => Math.sin(yy * 260 + _x * 600) > 0 ? 1 : 0.55);
        cn.add(g, k % 2 ? "paint.secondary" : "paint.accent", { p });
        cn.add(rod([0, 0.049, 0], [0, 0.058, 0], 7e-4, 6e-4, 4), "ink", { p });
        flame(fl.at({ p: [p[0], y + 0.0535, p[2]] }), { size: 0.024, name: `flame${k}` });
      }
      const sp = b.part("sprinkles");
      for (let k = 0; k < 44; k++) {
        const a = rnd() * TAU;
        const d = Math.sqrt(rnd()) * (Rt - 0.012);
        sprinkle(sp, rnd, [Math.cos(a) * d, y + 12e-4, Math.sin(a) * d], k);
      }
      b.mark("top", [0, y, 0]);
      b.mark("surface", [0, y, 0]);
    }
  },
  pipingBag: {
    desc: "Piping bag, 30 cm: squeezable bag tinted by the frosting inside (lower 60 %), twisted tail with a coloured tie, 2 cm steel star nozzle; rests tip-down (tip at y = 0, tilted ~25 degrees); 4 frosting colours",
    category: "kitchen",
    tags: ["piping", "icing", "frosting", "bag", "decorate", "cake", "bakery", "nozzle"],
    variants: ["white", "pink", "chocolate", "blue"],
    slots: { nozzle: "metal.steel", clip: "plastic.primary" },
    anchors: ["grip", "tip"],
    tool: { shape: "nozzle", forward: [0, -1, 0] },
    heroScale: 1.2,
    gallery: { pink: { variant: "pink" }, chocolate: { variant: "chocolate" }, blue: { variant: "blue" } },
    build(c) {
      const fr = { white: 16512748, pink: 15764132, chocolate: 7028262, blue: 7320290 }[c.variant] ?? 16512748;
      const tilt = 0.44;
      const b = c.b.at({ p: [0, 4e-3, 0], r: [tilt, 0, 0] });
      const nz = 0.044;
      const ng = lathe([[62e-4, 0], [72e-4, 12e-4], [78e-4, 8e-3], [85e-4, 0.018], [0.0105, 0.028], [0.0128, nz - 3e-3], [0.0136, nz], [0, nz]], 32, 0);
      radial(ng, (a, y) => 1 + 0.42 * Math.max(0, Math.cos(a * 8)) ** 2 * clamp01(1 - y / 0.022));
      b.add(crease(ng, 40), c.overridden("nozzle") ? c.m("nozzle") : STAINLESS());
      const sg = lathe([[0, -35e-4], [3e-3, -3e-3], [48e-4, -8e-4], [52e-4, 1e-3]], 16, 0);
      radial(sg, (a) => 1 + 0.3 * Math.max(0, Math.cos(a * 8)) ** 2);
      b.add(faceted(sg), C(fr), { p: [0, 5e-4, 0] });
      b.add(smooth([[0.0136, nz - 3e-3], [0.0175, nz - 2e-3], [0.0182, nz + 6e-3], [0.016, nz + 85e-4], [0.0133, nz + 85e-4]], 24), "plastic.white");
      const y0 = nz + 6e-3;
      const yT = 0.262;
      const L = yT - y0;
      const bagProf = [[0.0146, y0], [0.021, y0 + 0.03], [0.029, y0 + 0.07], [0.038, y0 + 0.11], [0.0445, yT - 0.09], [0.047, yT - 0.074], [0.0455, yT - 0.052], [0.038, yT - 0.032], [0.025, yT - 0.016], [0.012, yT - 4e-3], [88e-4, yT]];
      const bag = lathe(bagProf, 32, 0);
      radial(bag, (a, y) => 1 + (y > yT - 0.045 ? 0.1 * Math.sin(a * 7) * clamp01((y - yT + 0.045) / 0.03) : 0.015 * Math.sin(a * 5 + y * 40)));
      const fillTop = y0 + 0.6 * L;
      paint(bag, (_x, y) => mixHex(mixHex(fr, 16777215, 0.08), 15922680, clamp01((y - fillTop) / 0.016)));
      tint(bag, (x, y, z) => 0.9 + 0.1 * noise3(x * 120, y * 60, z * 120, 3));
      b.add(crease(bag, 60), tuned("vc.gloss", { opacity: 0.86, rough: 0.25 }));
      const tw = lathe([[88e-4, yT - 2e-3], [68e-4, yT + 6e-3], [6e-3, yT + 0.016], [62e-4, yT + 0.024], [75e-4, yT + 0.029], [55e-4, yT + 0.0315], [0, yT + 0.032]], 20, 0);
      deform(tw, (v) => {
        const a = (v.y - yT) * 220;
        const x = v.x * Math.cos(a) - v.z * Math.sin(a);
        const z = v.x * Math.sin(a) + v.z * Math.cos(a);
        const k = 1 + 0.3 * Math.max(0, Math.cos(Math.atan2(z, x) * 3));
        v.x = x * k;
        v.z = z * k;
      });
      b.add(crease(tw, 50), tuned(15922680, { opacity: 0.86, rough: 0.25 }));
      const tie = torus(78e-4, 22e-4, 6, 20);
      tie.rotateX(PI / 2);
      b.add(tie, c.m("clip"), { p: [0, yT + 3e-3, 0] });
      b.mark("grip", [0, 0.17, 0], gripRot([0, -1, 0], [0, 0, 1]));
      b.mark("tip", [0, 0, 0], aim([0, -1, 0]));
    }
  },
  cartoonBomb: {
    desc: "Cartoon bomb, 18 cm black sphere with a brass cap, twisted fuse and a fizzing spark (lit state); `fuseTip` marks the burning end",
    category: "kitchen",
    tags: ["bomb", "cartoon", "fuse", "explosive", "hazard", "fruit ninja", "game"],
    slots: { body: "paint.dark", cap: "metal.brass", fuse: "straw" },
    anchors: ["fuseTip", "tip", "grip"],
    tool: { shape: "compact", forward: [0, 1, 0] },
    heroScale: 1.3,
    states: { lit: { desc: "spark at the fuse tip on / off", default: true, apply: (o, v) => vis(o, "spark", !!v) } },
    gallery: { unlit: { state: { lit: false } } },
    build(c) {
      const b = c.b;
      const n = [-0.42, 0.62, 0.66];
      const l = Math.hypot(...n);
      const nn = [n[0] / l, n[1] / l, n[2] / l];
      const body = sphere(0.09, 28, 18);
      paint(body, (x, y, z) => {
        const d = (x * nn[0] + y * nn[1] + z * nn[2]) / 0.09;
        return mixHex(2368812, 12106955, clamp01((d - 0.86) / 0.11) ** 1.5);
      });
      b.add(body, "vc.gloss", { p: [0, 0.09, 0] });
      b.add(smooth([[0, 0.17], [0.026, 0.17], [0.026, 0.19], [0.03, 0.193], [0.03, 0.2], [0.02, 0.204], [0, 0.204]], 24), c.m("cap"));
      const pts = rope(b, { pts: [[0, 0.2, 0], [4e-3, 0.225, 0], [0.018, 0.245, 6e-3], [0.036, 0.25, 0.014], [0.046, 0.262, 0.016]], r: 45e-4, look: c.m("fuse"), twist: 40 });
      const tip = pts[pts.length - 1];
      b.mark("fuseTip", tip, aim([0.5, 0.8, 0.2]));
      b.mark("tip", tip);
      const sp = b.part("spark", { p: tip });
      flame(sp, { size: 0.03 });
      for (let i = 0; i < 9; i++) {
        const a = i / 9 * TAU;
        const el = 0.2 + i % 3 * 0.4;
        const d = [Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)];
        sp.add(rod([d[0] * 0.01, 0.012 + d[1] * 0.01, d[2] * 0.01], [d[0] * 0.03, 0.012 + d[1] * 0.03, d[2] * 0.03], 12e-4, 4e-4, 4), "glow.warm");
      }
      b.mark("grip", [0, 0.09, 0], gripRot([0, 1, 0], [0, 0, 1]));
    }
  },
  candy: {
    desc: "Sweets: twist-wrapped candy, swirl lollipop on a stick, pile of sugared gumdrops, half-unwrapped chocolate bar",
    category: "kitchen",
    tags: ["candy", "sweets", "lollipop", "gumdrop", "chocolate", "bar", "pinata", "treat", "wrapper"],
    variants: ["wrapped", "lollipop", "gumdrop", "chocolateBar"],
    slots: { candy: "paint.primary", accent: "paint.white" },
    anchors: ["grip"],
    tool: { shape: "compact", forward: [0, 1, 0] },
    heroScale: 2,
    gallery: { lollipop: { variant: "lollipop" }, gumdrop: { variant: "gumdrop" }, chocolateBar: { variant: "chocolateBar" } },
    build(c) {
      const b = c.b;
      const rnd = c.rnd;
      const v = c.variant;
      if (v === "wrapped") {
        const body = ellipsoid(0.024, 0.016, 0.016, 24, 14);
        b.add(body, c.m("candy"), { p: [0, 0.016, 0] });
        for (let k = 0; k < 3; k++) {
          const x0 = (k - 1) * 0.011;
          const band = surface(24, 2, (u, v2) => {
            const x = x0 + (v2 - 0.5) * 26e-4;
            const q = Math.sqrt(Math.max(0, 1 - (x / 0.024) ** 2)) * 1.012;
            const t = u * TAU;
            return [x, Math.cos(t) * 0.016 * q, Math.sin(t) * 0.016 * q];
          }, { closedU: true });
          b.add(band, c.m("accent"), { p: [0, 0.016, 0] });
        }
        for (const s of [-1, 1]) {
          const g = lathe([[75e-4, -4e-3], [42e-4, 1e-3], [35e-4, 4e-3], [45e-4, 8e-3], [8e-3, 0.014], [0.0115, 0.019], [0.0135, 0.022]], 40, 0);
          radial(g, (a, y) => {
            const k = clamp01((y - 3e-3) / 0.01);
            return 1 + k * (0.07 * Math.cos(a * 13 + y * 60) + 0.05 * (noise3(Math.cos(a) * 5, y * 300, Math.sin(a) * 5, 31 + s) - 0.5) * 2);
          });
          deform(g, (v2) => {
            v2.y += (noise3(v2.x * 400, v2.z * 400, 0, 33) - 0.5) * 18e-4 * clamp01((v2.y - 0.01) / 0.012);
          }, true);
          b.add(thicken(g, 4e-4), c.m("candy"), { p: [s * 0.021, 0.016, 0], r: [0, 0, -s * PI / 2] });
        }
        b.mark("grip", [0, 0.016, 0], gripRot([1, 0, 0], [0, 0, 1]));
      } else if (v === "lollipop") {
        b.add(cyl(28e-4, 0.115, 8), "paper.white");
        const turns = 3.2;
        for (const [k, look] of [[0, 14832191], [1, 16512748]]) {
          const pts = [];
          const n = 64;
          for (let i = 0; i <= n; i++) {
            const t = i / n;
            const th = t * turns * TAU + k * PI;
            const r = 4e-3 + 0.0275 * t;
            pts.push([Math.cos(th) * r, Math.sin(th) * r, 0]);
          }
          b.add(sweep(pts, (t) => [26e-4, 66e-4 * (1 - 0.25 * (1 - t) ** 4)], { seg: 88, radial: 7, up: [0, 0, 1], caps: ["round", "round"] }), C(look, "gloss"), { p: [0, 0.14, 0] });
        }
        b.add(sphere(52e-4, 10, 8).scale(1, 1, 1.2), C(14832191, "gloss"), { p: [0, 0.14, 0] });
        b.mark("grip", [0, 0.04, 0], gripRot([0, 1, 0], [0, 0, 1]));
      } else if (v === "gumdrop") {
        const cols = [c.m("candy"), "food.lemon", "food.appleGreen", 15895070, 9265362];
        const pos = [[0, 0, 0], [0.034, 0, 0.01], [-0.032, 0, 0.012], [4e-3, 0, -0.033], [-4e-3, 0, 0.035]];
        const sugar = tuned(16777215, { opacity: 0.4, rough: 0.15 });
        pos.forEach((p, i) => {
          const prof = [[0, 0], [0.0155, 0], [0.0163, 15e-4], [0.0165, 4e-3], [0.0155, 9e-3], [0.013, 0.014], [0.01, 0.018], [6e-3, 0.0215], [0, 0.023]];
          const g = organic(prof, 16);
          tint(g, (x, y, z) => noise3(x * 900, y * 900, z * 900, i) > 0.7 ? 1.3 : 0.82 + 0.3 * clamp01(y / 0.022));
          const r = [0, i, 0];
          b.add(g, typeof cols[i] === "number" ? C(cols[i], "satin") : cols[i], { p, r });
          const sg = lathe(sc(prof, 1.06, 1.045), 16, 0);
          deform(sg, (v2) => {
            const k = 1 + (noise3(v2.x * 1400, v2.y * 1400, v2.z * 1400, 40 + i) - 0.5) * 0.08;
            v2.x *= k;
            v2.z *= k;
          });
          b.add(faceted(sg), sugar, { p, r });
        });
        b.mark("grip", [0, 0.012, 0], gripRot([0, 1, 0], [0, 0, 1]));
      } else {
        b.add(rbox(0.15, 6e-3, 0.07, 2e-3), "food.chocolate", { p: [0, 3e-3, 0] });
        for (let i = 0; i < 3; i++)
          for (let j = 0; j < 3; j++) b.add(rbox(0.021, 6e-3, 0.019, 3e-3), "food.chocolate", { p: [-0.064 + i * 0.0235, 85e-4, -0.023 + j * 0.023] });
        b.add(rbox(0.012, 0.0145, 0.075, 12e-4), "metal.chrome", { p: [-15e-4, 72e-4, 0] });
        b.add(rbox(0.082, 0.016, 0.076, 4e-3), c.m("candy"), { p: [0.035, 8e-3, 0] });
        flatLabel(b, { w: 0.06, h: 0.03, text: "CHOCO", p: [0.035, 0.0162, 0], r: [-PI / 2, 0, 0], bg: "#f5c84a", fg: "#5a1f24" });
        b.mark("grip", [0.03, 8e-3, 0], gripRot([1, 0, 0], [0, 1, 0]));
        void rnd;
      }
    }
  },
  labelJar: {
    desc: "Glass storage jar, 14 cm, with a curved paper label and contents: honey, jam (gingham topper), sugar powder, dried herbs, cookies; fill and open states",
    category: "kitchen",
    tags: ["jar", "honey", "jam", "preserve", "pantry", "label", "cookie", "herbs", "spice", "ingredient", "potion"],
    variants: Object.keys(JARS),
    anchors: ["inside", "label", "grip", "surface"],
    tool: { shape: "compact", forward: [0, 1, 0] },
    heroScale: 1.4,
    states: {
      fill: {
        desc: "contents level 0..1",
        default: 0.8,
        range: [0, 1],
        apply: (o, v) => {
          setLiquidLevel(o, Number(v));
          for (let i = 0; i < 7; i++) vis(o, `cookie${i}`, Number(v) > i / 7 + 0.02);
          for (let i = 0; i < HERB_BANDS; i++) vis(o, `herbBand${i}`, Number(v) >= (i + 1) / HERB_BANDS - 0.01);
          const ht = o.getObjectByName("herbTop");
          const sf = o.getObjectByName("surface");
          if (ht && sf) {
            ht.position.y = sf.position.y;
            ht.visible = Number(v) > 0.02;
          }
        }
      },
      open: {
        desc: "lid lifted off",
        default: false,
        apply: (o, v) => {
          const l = o.getObjectByName("lid");
          if (!l) return;
          const r = rest(l);
          const drop = l.userData.bottom ?? 0;
          l.position.set(r.p[0] + (v ? 0.088 : 0), v ? -drop : r.p[1], r.p[2] + (v ? 0.012 : 0));
          l.rotation.set(0, v ? 0.4 : 0, 0);
        }
      }
    },
    gallery: { ...Object.fromEntries(Object.keys(JARS).slice(1).map((v) => [v, { variant: v }])), open: { variant: "honey", state: { open: true, fill: 0.4 } } },
    build(c) {
      const b = c.b;
      const j = JARS[c.variant] ?? JARS.honey;
      const H = 0.12;
      const R = 0.044;
      const vi = vessel(b, { profile: "jar", h: H, r: R, look: tuned("glass.clear", { opacity: 0.13, rough: 0.05 }), wall: 3e-3 });
      const fillLook = typeof j.fill === "number" ? C(j.fill, j.finish) : j.fill;
      if (c.variant === "cookie") {
        let y = vi.floorY + 5e-4;
        for (let i = 0; i < 7; i++) {
          const g = organic([[0, 0], [0.027, 0], [0.0285, 45e-4], [0, 95e-4]], 9);
          tint(g, (x, yy, z) => noise3(x * 500, yy * 500, z * 500, i) > 0.72 ? 0.35 : 1);
          const tilt = (i % 3 === 0 ? 0.06 : i % 3 === 1 ? -0.08 : 0.1) * (i ? 1 : 0.3);
          const off = (i % 2 ? 1 : -1) * 3e-3;
          b.part(`cookie${i}`, { p: [off, y + Math.abs(tilt) * 0.03, off * 0.5], r: [tilt, i * 1.3, tilt * 0.6] }).add(g, fillLook);
          y += 95e-4 + Math.abs(tilt) * 0.03 + 4e-4;
        }
        b.mark("surface", [0, y, 0]);
      } else {
        const hex = typeof j.fill === "number" ? j.fill : 14260779;
        const glow = c.variant === "honey" ? 0.22 : c.variant === "powder" ? 0.28 : 0.1;
        const lf = c.variant === "honey" ? lit(13664282, "gloss", glow, 0.92) : typeof j.fill === "number" ? lit(hex, j.finish === "gloss" ? "gloss" : "satin", glow) : fillLook;
        const top = typeof j.fill === "number" ? lit(mixHex(hex, 16777215, c.variant === "honey" ? 0.4 : 0.28), j.finish, glow) : fillLook;
        liquid(b, shrinkIn(vi, 15e-4), { look: lf, surface: top, level: 0.8, margin: 0.12 });
        if (c.variant === "herbs") herbFlakes(b, shrinkIn(vi, 15e-4), c.rnd);
      }
      const lid = b.part("lid", { p: [0, H, 0] });
      lid.p.g.userData.bottom = c.variant === "jam" ? -0.0225 : c.variant === "herbs" || c.variant === "powder" ? -0.012 : 0;
      if (c.variant === "jam") {
        lid.add(smooth([[0.034, 0], [0.037, 0], [0.037, 4e-3], [0.034, 4e-3]], 16), "metal.steel");
        const SEC = 12;
        const prof = [[0, 0.0158], [0.03, 0.0147], [0.0388, 0.011], [0.0389, 5e-3], [0.0445, -85e-4], [0.0505, -0.0225]];
        const cl = lathe([...prof].reverse(), SEC * 2, 0);
        radial(cl, (a, y) => y < -4e-3 ? 1 + 0.035 * ((-4e-3 - y) / 0.018) * Math.cos(a * 12) : 1);
        const ring = (r, y) => y > 0.011 ? Math.floor(r / 0.015) : 2 + Math.floor((0.011 - y) / 0.012);
        const cloth = thicken(cl, 6e-4);
        const pc = paint(cloth, (x, y, z) => {
          const sct = Math.floor((Math.atan2(z, x) + PI) / TAU * SEC);
          const rg = ring(Math.hypot(x, z), y);
          const a = sct % 2;
          const b2 = rg % 2;
          return a && b2 ? 11545130 : a || b2 ? 14842482 : 16183526;
        }, true);
        lid.add(pc, "vc.matte");
        const rb = torus(0.0392, 16e-4, 4, 24);
        rb.rotateX(PI / 2);
        lid.add(rb, "paint.accent", { p: [0, 5e-3, 0] });
      } else if (c.variant === "herbs" || c.variant === "powder") {
        lid.add(smooth([[0, -0.012], [0.034, -0.012], [0.0375, 0], [0.039, 0.016], [0, 0.017]], 24), j.lid);
      } else {
        const g = smooth([[0, 0], [0.0372, 0], [0.0378, 15e-4], [0.0378, 95e-4], [0.0362, 0.0122], [0.03, 0.0132], [0, 0.0136]], 28, (a, y) => y > 1e-3 && y < 98e-4 ? 1 + 0.01 * Math.abs(Math.cos(a * 30)) : 1);
        lid.add(g, j.lid);
        if (c.variant === "cookie") lid.add(sphere(9e-3, 12, 8), "wood.dark", { p: [0, 0.0185, 0] });
      }
      const ly = H * 0.47;
      const lh = H * 0.55;
      b.add(lathe([[R + 2e-4, ly - lh / 2], [R + 8e-4, ly - lh / 2], [R + 8e-4, ly + lh / 2], [R + 2e-4, ly + lh / 2], [R + 2e-4, ly - lh / 2]], 24, 30), C(16050898, "matte"));
      wrapLabel(b, { r: R + 11e-4, y: ly, h: lh - 4e-3, arc: 1.55, text: j.text, bg: "#f4ead2", fg: "#5a3825" });
      b.mark("grip", [0, H * 0.5, 0], gripRot([0, 1, 0], [0, 0, 1]));
    }
  },
  orderTicket: {
    desc: "Order tickets and recipe cards: printed ticket, wall ticket rail with 3 orders, desk spike with orders, recipe card in a wooden stand, A-frame chalk menu board (90 cm); all carry a `label`",
    category: "kitchen",
    tags: ["order", "ticket", "recipe", "card", "menu", "board", "chalkboard", "rail", "spike", "kitchen", "restaurant", "diner"],
    variants: TICKETS,
    anchors: ["label"],
    heroScale: 1.3,
    gallery: Object.fromEntries(TICKETS.slice(1).map((v) => [v, { variant: v }])),
    build(c) {
      const b = c.b;
      const rnd = c.rnd;
      const v = c.variant;
      if (v === "ticket") {
        ticketSlip(b.at({ p: [0, 12e-4, 0], r: [-PI / 2, 0, 0] }), { p: [0, 0, 0], text: "ORDER #12\n1 Burger\n1 Fries", curl: 4e-3 });
        b.mark("top", [0, 4e-3, 0]);
      } else if (v === "rail") {
        const y0 = 0.115;
        b.add(rbox(0.6, 0.05, 0.012, 4e-3), "metal.brushed", { p: [0, y0 + 0.025, 6e-3] });
        b.add(rbox(0.6, 8e-3, 0.03, 3e-3), "metal.brushed", { p: [0, y0 + 0.046, 0.015] });
        b.add(rbox(0.6, 0.03, 6e-3, 25e-4), "metal.brushed", { p: [0, y0 + 0.03, 0.027] });
        b.add(rbox(0.58, 4e-3, 15e-4, 7e-4), "metal.dark", { p: [0, y0 + 0.017, 0.0305] });
        for (const s of [-1, 1]) b.add(rbox(0.014, 0.054, 0.034, 6e-3), "plastic.dark", { p: [s * 0.3, y0 + 0.027, 0.016] });
        ["ORDER #12\n2 Tacos", "ORDER #13\n1 Pizza", "ORDER #14\nSalad"].forEach((t, i) => {
          const x = (i - 1) * 0.17;
          const h = 0.12;
          ticketSlip(b, { p: [x, y0 + 0.035 - h / 2, 0.0185], r: [0, 0, (i - 1) * 0.03], h, curl: 15e-4, labelY: -0.012, text: t, name: i ? `label${i}` : "label" });
          b.mark(`slot${i}`, [x, y0 + 0.02, 0.019]);
        });
      } else if (v === "spike") {
        b.add(smooth([[0, 0], [0.045, 0], [0.047, 4e-3], [0.044, 0.012], [0, 0.013]], 32), "metal.dark");
        b.add(cyl(28e-4, 0.13, 8, 6e-4), "metal.steel", { p: [0, 0.012, 0] });
        for (let i = 0; i < 4; i++) {
          const y = 0.0145 + i * 32e-4;
          const yaw = (rnd() - 0.5) * 0.5;
          const f = b.at({ p: [0, y, 0], r: [0, yaw, 0] }).at({ r: [-PI / 2 + (rnd() - 0.5) * 0.06, 0, 0] });
          ticketSlip(f, { p: [0, 0.02, 0], text: `ORDER #${20 + i}`, curl: 2e-3, labelY: -0.012, name: i === 3 ? "label" : `label${i + 1}` });
        }
      } else if (v === "recipeCard") {
        const g = rboxN(0.11, 0.03, 0.05, 6e-3, 2, 1, 2);
        b.add(g, "wood.mid", { p: [0, 0.015, 0] });
        b.add(box(0.1, 6e-4, 34e-4), "wood.dark", { p: [0, 0.0302, 4e-3] });
        for (const zs of [1, -1]) b.add(rbox(0.1, 4e-3, 26e-4, 1e-3), "wood.dark", { p: [0, 0.032, 4e-3 + zs * 3e-3] });
        const f = b.at({ p: [0, 0.0265, 4e-3], r: [-0.1, 0, 0] });
        f.add(rbox(0.15, 0.1, 12e-4, 5e-4), C(16050898, "paper"), { p: [0, 0.05, 0] });
        for (const zs of [1, -1]) f.add(box(0.146, 6e-3, 4e-4), "paint.primary", { p: [0, 0.092, zs * 8e-4] });
        flatLabel(f, { w: 0.14, h: 0.075, text: "PANCAKES\n2 eggs  1 cup milk\n1 cup flour", p: [0, 0.047, 11e-4], bg: "#f4ead2" });
      } else {
        const H = 0.9;
        const W = 0.55;
        const tilt = 0.2;
        for (const s of [1, -1]) {
          const f = b.at({ p: [0, 0, s * Math.sin(tilt) * H * 0.98], r: [-s * tilt, s > 0 ? 0 : PI, 0] });
          for (const x of [-1, 1]) f.add(rbox(0.035, H, 0.025, 6e-3), "wood.mid", { p: [x * (W - 0.035) / 2, H / 2, 0] });
          f.add(rbox(W, 0.04, 0.025, 6e-3), "wood.mid", { p: [0, H - 0.02, 0] });
          f.add(rbox(W, 0.035, 0.025, 6e-3), "wood.mid", { p: [0, 0.2, 0] });
          f.add(rbox(W - 0.06, H - 0.27, 0.012, 4e-3), C(2765616, "matte"), { p: [0, 0.2 + (H - 0.24) / 2, -2e-3] });
          if (s > 0) {
            flatLabel(f, { w: 0.4, h: 0.09, text: "MENU", p: [0, H - 0.1, 0.012], bg: "#e2523f", fg: "#f4f1ea", plate: "paint.primary", name: "label2" });
            flatLabel(f, { w: 0.42, h: 0.42, text: "Burger  6\nTacos  5\nPizza  8\nShake  3", p: [0, 0.48, 5e-3], bg: "#2a3330", fg: "#f4f1ea" });
          }
        }
        b.add(rod([-0.2, 0.25, -0.17], [-0.2, 0.25, 0.17], 4e-3, 4e-3, 6), "metal.dark");
        b.add(rod([0.2, 0.25, -0.17], [0.2, 0.25, 0.17], 4e-3, 4e-3, 6), "metal.dark");
      }
    }
  },
  groceryItems: {
    desc: "Supermarket grocery items for checkout / shelf games: cereal box (28 cm), gable-top milk carton, 6-egg carton, bagged sliced bread, screw-cap juice carton, food can, bag of chips; each has a front `label` and a `barcode` sticker",
    category: "shop",
    tags: ["grocery", "groceries", "supermarket", "checkout", "shelf", "cereal", "milk", "carton", "eggs", "bread", "juice", "can", "tin", "chips", "crisps", "barcode", "shopping"],
    variants: GROCERY,
    slots: { brand: "paint.primary", accent: "paint.accent" },
    anchors: ["grip", "label", "barcode", "top"],
    tool: { shape: "compact", forward: [0, 1, 0] },
    heroScale: 1.4,
    gallery: Object.fromEntries(GROCERY.slice(1).map((v) => [v, { variant: v }])),
    build(c) {
      const b = c.b;
      const v = c.variant;
      let H = 0.1;
      if (v === "cereal") {
        const W = 0.19;
        const D = 0.07;
        H = 0.28;
        b.add(rbox(W, H, D, 4e-3), c.m("brand"), { p: [0, H / 2, 0] });
        b.add(rbox(W + 1e-3, 0.012, D + 1e-3, 3e-3), c.m("accent"), { p: [0, H - 0.024, 0] });
        b.add(rbox(W + 1e-3, 0.035, D + 1e-3, 4e-3), c.m("accent"), { p: [0, 0.03, 0] });
        b.add(box(W - 0.014, 8e-4, 16e-4), "ink", { p: [0, H + 2e-4, 6e-3] });
        b.add(box(W - 6e-3, 12e-4, 8e-4), C(8002068, "matte"), { p: [0, H - 9e-3, D / 2 + 2e-4] });
        flatLabel(b, { w: 0.16, h: 0.07, text: "CORN\nFLAKES", p: [0, H * 0.7, D / 2 + 4e-4], bg: "#f5c84a", fg: "#9c2a20", name: "label" });
        const art = b.at({ p: [0, 0.085, D / 2 + 4e-4] });
        const bs = new Shape();
        bs.moveTo(-0.05, 0.012);
        bs.lineTo(0.05, 0.012);
        bs.quadraticCurveTo(0.046, -0.026, 0, -0.03);
        bs.quadraticCurveTo(-0.046, -0.026, -0.05, 0.012);
        const bowlG = new ShapeGeometry(bs, 8);
        bowlG.deleteAttribute("uv");
        art.add(thicken(bowlG, 8e-4), C(16184558, "satin"), { p: [0, 0, 8e-4] });
        art.add(box(0.1, 4e-3, 12e-4), C(14212324, "satin"), { p: [0, 0.012, 12e-4] });
        const flakes = [];
        const fr = rng(17);
        for (let k = 0; k < 22; k++) {
          const fx = (fr() - 0.5) * 0.088;
          const fy = 0.014 + fr() * 0.018 * (1 - Math.abs(fx) / 0.05);
          const fg = disc(65e-4 + fr() * 3e-3, 6);
          fg.rotateX(PI / 2);
          fg.scale(1, 0.75, 1);
          fg.rotateZ(fr() * TAU);
          fg.translate(fx, fy, 14e-4 + k * 3e-5);
          paint(fg, () => [15904842, 15243824, 16173162][k % 3]);
          flakes.push(fg);
        }
        art.add(thicken(merge(flakes, true), 4e-4), "vc.matte");
        art.add(box(8e-3, 0.06, 1e-3), C(13159636, "gloss"), { p: [0.034, 0.03, 16e-4], r: [0, 0, -0.5] });
        barcode(b, [W / 2 + 4e-4, 0.05, 0], [0, PI / 2, 0]);
      } else if (v === "milk") {
        const W = 0.072;
        const hb = 0.19;
        H = 0.25;
        b.add(rbox(W, hb, W, 4e-3), "paper.white", { p: [0, hb / 2, 0] });
        const sh = new Shape();
        sh.moveTo(-W / 2, 0);
        sh.lineTo(W / 2, 0);
        sh.lineTo(0, 0.04);
        sh.closePath();
        const roof = extrude(sh, W - 2e-3, { bevel: 1e-3, bevelSegs: 1, curveSegs: 1 });
        roof.rotateY(PI / 2);
        roof.computeBoundingBox();
        const rb = roof.boundingBox;
        b.add(roof, "paper.white", { p: [-(rb.min.x + rb.max.x) / 2, hb - 5e-4, -(rb.min.z + rb.max.z) / 2] });
        b.add(rbox(W - 4e-3, 0.016, 4e-3, 15e-4), "paper.white", { p: [0, hb + 0.047, 0] });
        const crz = C(13223612, "matte");
        for (const zs of [-1, 1]) {
          for (const xs of [-1, 1]) {
            const a = [0, hb + 0.039, zs * (W / 2 - 12e-4)];
            const e = [xs * (W / 2 - 3e-3), hb + 1e-3, zs * (W / 2 - 12e-4)];
            const m = [(a[0] + e[0]) / 2, (a[1] + e[1]) / 2, a[2]];
            b.add(rod(a, e, 7e-4, 7e-4, 4), crz);
            b.add(rod([0, hb + 0.012, a[2]], [m[0] * 1.6, m[1] - 6e-3, a[2]], 5e-4, 5e-4, 4), crz);
          }
          b.add(rod([-(W / 2 - 3e-3), hb + 1e-3, zs * (W / 2 - 12e-4)], [W / 2 - 3e-3, hb + 1e-3, zs * (W / 2 - 12e-4)], 6e-4, 6e-4, 4), crz);
        }
        b.add(box(W - 6e-3, 12e-4, 48e-4), crz, { p: [0, hb + 0.044, 0] });
        b.add(rbox(W + 1e-3, 0.05, W + 1e-3, 4e-3), c.m("brand", "paint.secondary"), { p: [0, 0.03, 0] });
        flatLabel(b, { w: 0.062, h: 0.06, text: "MILK", p: [0, 0.115, W / 2 + 4e-4], bg: "#f3efe6", fg: "#2f6ab0", name: "label" });
        barcode(b, [W / 2 + 4e-4, 0.12, 0], [0, PI / 2, 0]);
      } else if (v === "eggs") {
        const L = 0.165;
        const D = 0.105;
        H = 0.07;
        const box6 = M("cardboard");
        for (let i = 0; i < 3; i++)
          for (let j = 0; j < 2; j++) b.add(smooth([[0, 0], [0.016, 0], [0.022, 0.012], [0.025, 0.022], [0, 0.022]], 12), box6, { p: [(i - 1) * 0.052, 0, (j - 0.5) * 0.05] });
        b.add(rbox(L, 0.016, D, 5e-3), box6, { p: [0, 0.028, 0] });
        b.add(box(L - 6e-3, 12e-4, D - 6e-3), C(9071170, "matte"), { p: [0, 0.0365, 0] });
        b.add(rbox(L, 0.02, D, 7e-3), box6, { p: [0, 0.047, 0] });
        for (let i = 0; i < 3; i++)
          for (let j = 0; j < 2; j++) b.add(smooth([[0.023, 0], [0.02, 7e-3], [0.012, 0.0125], [0, 0.014]], 12), box6, { p: [(i - 1) * 0.052, 0.0565, (j - 0.5) * 0.05] });
        b.add(rbox(0.024, 0.014, 6e-3, 2e-3), box6, { p: [0, 0.03, D / 2 + 2e-3] });
        flatLabel(b, { w: 0.11, h: 0.014, text: "FREE RANGE EGGS", p: [0, 0.047, D / 2 + 4e-4], bg: "#f3efe6", fg: "#3a6a2a", name: "label" });
        barcode(b, [0.045, 0.028, -D / 2 - 4e-4], [0, PI, PI / 2]);
      } else if (v === "bread") {
        const L = 0.26;
        H = 0.12;
        const g = rboxN(L - 0.02, 0.1, 0.11, 0.02, 6, 2, 4);
        deform(g, (p) => {
          if (p.y > 0) p.y += 0.012 * Math.max(0, 1 - (p.z / 0.055) ** 2);
        });
        tint(g, (_x, y) => y > 0.03 ? 0.78 : 1.05);
        b.add(crease(g, 60), C(14262362), { p: [5e-3, 0.05, 0] });
        const bg = rboxN(L - 0.012, 0.118, 0.118, 0.025, 4, 2, 3);
        b.add(bg, tuned(16054008, { opacity: 0.35, rough: 0.15 }), { p: [5e-3, 0.059, 0] });
        b.add(lathe([[0, -0.012], [0.034, -0.012], [0.03, 0], [0.012, 0.015], [6e-3, 0.022], [0.012, 0.035], [0, 0.036]], 14, 50), tuned(16054008, { opacity: 0.6, rough: 0.15 }), { p: [-L / 2 + 2e-3, 0.055, 0], r: [0, 0, PI / 2] });
        b.add(rbox(6e-3, 0.026, 0.03, 2e-3), c.m("brand"), { p: [-L / 2 - 0.02, 0.055, 0] });
        flatLabel(b, { w: 0.12, h: 0.05, text: "SANDWICH\nBREAD", p: [0.01, 0.065, 0.0596], bg: "#f5c84a", fg: "#7a3a1a", name: "label" });
        barcode(b, [0.09, 0.03, 0.0596]);
      } else if (v === "juice") {
        const W = 0.095;
        const D = 0.065;
        H = 0.25;
        b.add(rbox(W, 0.235, D, 5e-3), C(15895070), { p: [0, 0.1175, 0] });
        b.add(rbox(W - 4e-3, 6e-3, 6e-3, 2e-3), C(15895070), { p: [0, 0.236, -D / 2 + 6e-3] });
        const sx = 0;
        const sz = 8e-3;
        b.add(smooth([[0, 0.2345], [0.021, 0.2345], [0.021, 0.2365], [0.019, 0.2375], [0, 0.2375]], 24), C(14211804, "satin"), { p: [sx, 0, sz] });
        b.add(smooth([[0, 0.2372], [0.016, 0.2372], [0.0165, 0.248], [0.015, 0.2495], [0, 0.2495]], 24, (a, y) => y > 0.238 && y < 0.247 ? 1 + 0.03 * Math.abs(Math.cos(a * 12)) : 1), c.m("accent", "plastic.primary"), { p: [sx, 0, sz] });
        const disc0 = b.at({ p: [0, 0.07, D / 2 + 6e-4], r: [PI / 2, 0, 0] });
        disc0.add(cyl(0.026, 12e-4, 20), C(16163640));
        disc0.add(cyl(0.02, 14e-4, 20), C(16568954));
        disc0.add(cyl(4e-3, 16e-4, 8), "foliage.leaf", { p: [0.012, 0, -0.02] });
        flatLabel(b, { w: 0.084, h: 0.05, text: "ORANGE\nJUICE", p: [0, 0.16, D / 2 + 4e-4], bg: "#fbf3e0", fg: "#d0601a", name: "label" });
        barcode(b, [W / 2 + 4e-4, 0.12, 0], [0, PI / 2, 0]);
      } else if (v === "can") {
        const R = 0.0375;
        H = 0.11;
        b.add(
          smooth(
            [[0, 25e-4], [R - 4e-3, 25e-4], [R - 32e-4, 2e-4], [R + 9e-4, 4e-4], [R + 12e-4, 35e-4], [R + 2e-4, 55e-4], [R, 7e-3], [R, H - 7e-3], [R + 2e-4, H - 55e-4], [R + 12e-4, H - 35e-4], [R + 9e-4, H - 4e-4], [R - 32e-4, H - 2e-4], [R - 4e-3, H - 28e-4], [R - 8e-3, H - 28e-4], [R - 95e-4, H - 19e-4], [R - 0.011, H - 28e-4], [R - 0.017, H - 28e-4], [R - 0.0185, H - 19e-4], [R - 0.02, H - 28e-4], [0, H - 28e-4]],
            40,
            void 0,
            40
          ),
          "metal.steel"
        );
        b.add(smooth([[R - 2e-4, 85e-4], [R + 6e-4, 85e-4], [R + 6e-4, H - 85e-4], [R - 2e-4, H - 85e-4], [R - 2e-4, 85e-4]], 40, void 0, 40), c.m("brand"));
        wrapLabel(b, { r: R + 9e-4, y: H / 2, h: 0.05, arc: 1.15, text: "BEANS", bg: "#f5c84a", fg: "#9c2a20", name: "label" });
        wrappedBarcode(b.at({ r: [0, PI, 0] }), R + 9e-4, H / 2);
      } else {
        const W = 0.2;
        H = 0.28;
        const hh = (H - 0.03) / 2;
        const puff = (x, y) => Math.sqrt(clamp01(1 - (Math.abs(x) / (W / 2)) ** 2) * clamp01(1 - (Math.abs(y) / hh) ** 2));
        const zAt = (x, y) => 5e-3 * (1 + 3 * puff(x, y)) + 0.02 * puff(x, y);
        const g = rboxN(W, H - 0.03, 0.01, 4e-3, 10, 12, 1);
        deform(g, (p) => {
          const k = puff(p.x, p.y);
          p.z = p.z * (1 + 3 * k) + Math.sign(p.z) * 0.02 * k;
        });
        b.add(crease(g, 50), c.m("brand"), { p: [0, H / 2, 0] });
        for (const y of [0.012, H - 0.012]) {
          const cg = rboxN(W, 0.024, 4e-3, 15e-4, 20, 1, 1);
          deform(cg, (p) => {
            p.z += Math.sin(p.x * 400) * 12e-4;
          });
          b.add(cg, c.m("accent"), { p: [0, y, 0] });
        }
        const ly = H * 0.62;
        const lab = flatLabel(b, { w: 0.14, h: 0.06, text: "CHIPS", p: [0, ly, 0], bg: "#f5c84a", fg: "#9c2a20", name: "label" });
        lab.geometry.dispose();
        lab.geometry = new PlaneGeometry(0.14, 0.06, 10, 4);
        deform(lab.geometry, (p) => {
          p.z = zAt(p.x, p.y + ly - H / 2) + 6e-4;
        });
        const ch = faceted(blob([0.03, 0.024, 4e-3], { seed: 5, amp: 0.15, detail: 1 }));
        b.add(ch, C(15909466, "matte"), { p: [0, H * 0.36, zAt(0, H * 0.36 - H / 2) - 1e-3], r: [0, 0, 0.3] });
        barcode(b, [0.055, 0.05, zAt(0.055, 0.05 - H / 2) - 3e-4], [-0.35, 0.3, 0]);
      }
      b.mark("grip", [0, H * 0.5, 0], gripRot([0, 1, 0], [0, 0, 1]));
      b.mark("top", [0, H, 0]);
    }
  },
  popcornBox: {
    desc: "Striped popcorn box, 22 cm, overflowing with buttery popcorn and a POPCORN badge",
    category: "kitchen",
    tags: ["popcorn", "snack", "cinema", "movie", "box", "carnival", "fair"],
    slots: { stripe: "paint.primary", badge: "paint.accent" },
    anchors: ["inside", "top", "grip", "label"],
    tool: { shape: "compact", forward: [0, 1, 0] },
    heroScale: 1.3,
    build(c) {
      const b = c.b;
      const rnd = c.rnd;
      const outer = [[0, 0], [0.044, 0], [0.045, 3e-3], [0.06, 0.17]];
      const sq = (v) => {
        const a = Math.atan2(v.z, v.x);
        const k = 1 / Math.pow(Math.pow(Math.abs(Math.cos(a)), 8) + Math.pow(Math.abs(Math.sin(a)), 8), 1 / 8);
        v.x *= k;
        v.z *= k;
      };
      const mk = (keepRed) => {
        const g = lathe([...outer, [0.0592, 0.1705], [0.0582, 0.17], [0.043, 3e-3], [0, 3e-3]], 64, 0);
        deform(g, (v) => sq(v), true);
        const n = g.index;
        const p = g.getAttribute("position");
        const keep = [];
        for (let i = 0; i < n.count; i += 3) {
          let ax = 0;
          let az = 0;
          for (let k = 0; k < 3; k++) {
            ax += p.getX(n.getX(i + k));
            az += p.getZ(n.getX(i + k));
          }
          const a = Math.atan2(az, ax);
          const red = Math.floor((a + PI) / TAU * 16) % 2 === 0;
          if (red === keepRed) keep.push(n.getX(i), n.getX(i + 1), n.getX(i + 2));
        }
        g.setIndex(keep);
        return crease(g, 40);
      };
      b.add(mk(true), c.m("stripe"));
      b.add(mk(false), "paint.white");
      const top = b.at({ p: [0, 0.12, 0] });
      mound(top, { kind: "kernel", look: C(16511958, "matte"), look2: C(16177018, "matte"), rx: 0.055, rz: 0.055, h: 0.09, n: 70, rnd, size: 0.022, rect: true, spread: 0.72 });
      for (let i = 0; i < 6; i++) b.add(blob(0.012, { seed: 40 + i, amp: 0.35, detail: 0 }), C(16511958, "matte"), { p: [(rnd() - 0.5) * 0.16, 0.01, 0.07 + rnd() * 0.04] });
      const ang = Math.atan(0.015 / 0.17);
      flatLabel(b, { w: 0.07, h: 0.03, text: "POPCORN", p: [0, 0.09, 0.0548], r: [ang, 0, 0], bg: "#f5c84a", fg: "#9c2a20", plate: c.m("badge") });
      b.mark("inside", [0, 3e-3, 0]);
      b.mark("top", [0, 0.22, 0]);
      b.mark("grip", [0, 0.08, 0], gripRot([0, 1, 0], [0, 0, 1]));
    }
  },
  coffeeGrinder: {
    budget: "medium",
    desc: "Burr coffee grinder, 38 cm: brushed body, tinted bean hopper full of beans, grind-start button, chute and smoked grounds bin",
    category: "kitchen",
    tags: ["coffee", "grinder", "barista", "beans", "espresso", "cafe", "mill"],
    slots: { body: "metal.brushed", trim: "paint.dark", button: "paint.primary" },
    anchors: ["spout", "button", "inside"],
    heroScale: 1,
    build(c) {
      const b = c.b;
      const rnd = c.rnd;
      b.add(rbox(0.15, 0.03, 0.2, 8e-3), c.m("trim"), { p: [0, 0.015, 0.01] });
      b.add(rboxN(0.13, 0.21, 0.14, 0.018, 1, 3, 1), c.m("body"), { p: [0, 0.135, -0.01] });
      b.add(rbox(0.134, 0.012, 0.144, 5e-3), c.m("trim"), { p: [0, 0.24, -0.01] });
      const smoke = tuned(4867136, { opacity: 0.78, rough: 0.45 });
      const bin = b.at({ p: [0, 0.034, 0.085] });
      bin.add(rbox(0.1, 6e-3, 0.062, 3e-3), c.m("trim"));
      for (const s of [-1, 1]) {
        bin.add(rbox(4e-3, 0.064, 0.062, 15e-4), smoke, { p: [s * 0.048, 0.035, 0] });
        bin.add(rbox(0.092, 0.064, 4e-3, 15e-4), smoke, { p: [0, 0.035, s * 0.029] });
      }
      const gr = rboxN(0.09, 0.03, 0.052, 6e-3, 8, 1, 5);
      deform(gr, (v) => {
        if (v.y > 0) v.y += 0.012 * Math.max(0, 1 - (v.x / 0.045) ** 2 - (v.z / 0.026) ** 2) + (noise3(v.x * 200, v.z * 200, 8) - 0.5) * 3e-3;
      });
      bin.add(faceted(gr), C(4861468, "matte"), { p: [0, 0.021, 0] });
      bin.add(rbox(0.05, 7e-3, 0.012, 3e-3), c.m("trim"), { p: [0, 0.064, 0.034] });
      bin.add(rbox(0.07, 0.03, 12e-4, 5e-4), tuned(3025448, { rough: 0.8 }), { p: [0, 0.03, 0.0312] });
      b.add(rbox(0.136, 8e-3, 0.146, 0.02), "metal.chrome", { p: [0, 0.1, -0.01] });
      for (const s of [-1, 1]) for (let k = 0; k < 5; k++) b.add(rbox(3e-3, 5e-3, 0.07, 2e-3), C(2368812, "matte"), { p: [s * 0.065, 0.15 + k * 0.012, -0.01] });
      flatLabel(b, { w: 0.07, h: 0.024, text: "BARISTA", p: [0, 0.17, -0.0815], r: [0, PI, 0], bg: "#2e3038", fg: "#f5c84a", plate: "metal.chrome" });
      b.add(rod([0, 0.15, 0.06], [0, 0.125, 0.085], 0.012, 9e-3, 12), "metal.dark");
      b.mark("spout", [0, 0.12, 0.088], aim([0, -1, 0], [0, 0, 1]));
      b.add(smooth([[0, 0.246], [0.045, 0.246], [0.045, 0.262], [0.04, 0.268], [0, 0.268]], 32), c.m("trim"));
      const kr = torus(0.046, 4e-3, 6, 32);
      kr.rotateX(PI / 2);
      b.add(kr, "metal.chrome", { p: [0, 0.256, 0] });
      vessel(b.at({ p: [0, 0.266, 0] }), { profile: [[0.5, 0], [0.55, 0.04], [1, 1]], h: 0.1, r: 0.068, look: "glass.tinted", wall: 3e-3 });
      const beans = b.at({ p: [0, 0.272, 0] });
      for (let i = 0; i < 46; i++) {
        const y = Math.pow(rnd(), 0.7) * 0.065;
        const rmax = 0.068 * (0.55 + 0.45 * clamp01((y + 2e-3) / 0.096)) - 3e-3 - 75e-4;
        const a = rnd() * TAU;
        const d = Math.sqrt(rnd()) * rmax;
        beans.add(faceted(ellipsoid(65e-4, 42e-4, 5e-3, 6, 4)), C(i % 3 ? 4860954 : 6175266, "gloss"), { p: [Math.cos(a) * d, y, Math.sin(a) * d], r: [rnd() * 3, rnd() * 3, rnd() * 3] });
      }
      b.mark("inside", [0, 0.272, 0]);
      b.add(smooth([[0, 0.358], [0.062, 0.358], [0.0635, 0.364], [0.0688, 0.3645], [0.0692, 0.371], [0.05, 0.379], [0, 0.381]], 32), c.m("trim"));
      const lr = torus(0.056, 18e-4, 5, 32);
      lr.rotateX(PI / 2);
      b.add(lr, "metal.chrome", { p: [0, 0.3745, 0] });
      b.add(smooth([[0, 0.379], [0.013, 0.379], [0.013, 0.385], [0.011, 0.389], [0, 0.39]], 16), "metal.chrome");
      button(b.at({ p: [0.035, 0.2, 0.06] }), { r: 0.011, look: c.m("button"), name: "buttonCap" });
      b.mark("button", [0.035, 0.2, 0.072], aim([0, 0, 1]));
      flatLabel(b, { w: 0.05, h: 0.016, text: "GRIND", p: [-0.025, 0.2, 0.0602], bg: "#2e3038", fg: "#f4f1ea" });
    }
  },
  milkJug: {
    desc: "Stainless milk frothing jug, 10 cm: pointed pouring lip, loop handle, steamed milk with foam (fill state)",
    category: "kitchen",
    tags: ["milk", "jug", "pitcher", "frothing", "barista", "latte", "coffee", "steam"],
    slots: { body: "metal.brushed", milk: "liquid.milk", foam: "food.vanilla" },
    anchors: ["spout", "inside", "grip", "surface"],
    tool: { shape: "compact", forward: [0, 0, 1] },
    heroScale: 1.4,
    states: { fill: { desc: "milk level 0..1", default: 0.66, range: [0, 1], apply: (o, v) => setLiquidLevel(o, Number(v)) } },
    gallery: { empty: { state: { fill: 0 } } },
    build(c) {
      const b = c.b;
      const body = c.overridden("body") ? c.m("body") : tuned(15659509, { rough: 0.3, metal: 0.5 });
      const shade = (x, y, z) => (0.5 + 0.5 * clamp01((y - 3e-3) / 0.014)) * (0.86 + 0.3 * Math.abs(Math.cos(Math.atan2(z, x) + 0.6)) ** 3);
      const mw = pitcherWarp(0.105, 0.07, 0.028, 0.011, 5);
      const v = shell(b, { outer: [[0, 0], [0.042, 0], [0.045, 4e-3], [0.046, 0.012], [0.046, 0.03], [0.044, 0.07], [0.039, 0.093], [0.041, 0.105]], wall: 2e-3, look: body, seg: 44, creaseDeg: 75, warp: mw, shade });
      const milk = c.overridden("milk") ? c.m("milk") : C(16446434, "satin");
      const foam = c.overridden("foam") ? c.m("foam") : C(16775658, "matte");
      liquid(b, v, { look: milk, surface: foam, level: 0.66, margin: 0.06 });
      b.mark("inside", [0, v.floorY, 0]);
      const bead = [];
      for (let k = 0; k <= 8; k++) {
        const t = k / 8 * TAU;
        bead.push([0.0412 + Math.cos(t) * 15e-4, 0.1045 + Math.sin(t) * 15e-4]);
      }
      const bg = lathe(bead, 40, 0);
      deform(bg, (p) => mw(p), true);
      b.add(crease(bg, 70), c.overridden("body") ? c.m("body") : tuned(16777215, { rough: 0.18, metal: 0.4 }));
      handle(b, { type: "loop", a: [0, 0.09, -0.0378], b: [0, 0.028, -0.044], out: [0, 0, -1], reach: 0.032, r: 5e-3, look: body });
      b.mark("spout", [0, 0.117, 0.072], aim([0, -0.5, 1]));
    }
  }
};
export {
  lib32b
};
