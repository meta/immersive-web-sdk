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
  Color,
  CircleGeometry,
  CylinderGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  PlaneGeometry,
  SphereGeometry
} from "@iwsdk/core";
import { lathe, merge, noise3, paint, rbox, rod, xf } from "../core.js";
import { blob, catenary } from "../geo.js";
import { tileFloor } from "../kit-ctx.js";
import { labelPlate } from "../parts/controls.js";
const _c = new Color();
function ink(cx, g, i, tf) {
  if (typeof i === "object" && "glow" in i) {
    _c.set(i.glow);
    const c2 = _c.clone();
    paint(g, () => c2);
    cx.glows.push(xf(g, tf));
    return;
  }
  const add = (geo, look) => cx.bg ? cx.k.bgGeo(geo, look, tf) : cx.k.geo(geo, look, tf);
  if (typeof i === "string") {
    add(g, i);
    return;
  }
  const col = typeof i === "number" ? i : i.c;
  const f = typeof i === "number" ? "satin" : i.f;
  const c = new Color(col);
  paint(g, () => c);
  add(g, f === "gloss" ? "vc.gloss" : f === "satin" ? "vc.satin" : "vc.matte");
}
const G = (c) => ({ glow: c });
const MAT = (c) => ({ c, f: "matte" });
const CLOTH = (c) => ({ c, f: "cloth" });
const GLOSS = (c) => ({ c, f: "gloss" });
function dim(c, s) {
  return new Color(c).multiplyScalar(s).getHex();
}
function wp(f, lx, ly, lz) {
  const c = Math.cos(f.ry);
  const s = Math.sin(f.ry);
  return [f.x + lx * c + lz * s, ly, f.z - lx * s + lz * c];
}
function put(cx, f, g, i, lx, ly, lz) {
  ink(cx, g, i, { p: wp(f, lx, ly, lz), r: [0, f.ry, 0] });
}
function bx(cx, f, i, w, h, d, lx, ly, lz) {
  put(cx, f, new BoxGeometry(w, h, d), i, lx, ly, lz);
}
function xz(p) {
  return { x: p[0], z: p[2] };
}
function qd(cx, f, i, w, h, lx, ly, lz) {
  put(cx, f, new PlaneGeometry(w, h), i, lx, ly, lz);
}
const JP = 'bold %spx "Noto Sans CJK JP", "Hiragino Sans", "Yu Gothic", "Noto Sans JP", sans-serif';
const ALT = {
  "\u30E9\u30FC\u30E1\u30F3": "RAMEN",
  "\u713C\u304D\u9CE5": "YAKITORI",
  "\u9903\u5B50": "GYOZA",
  "\u30BF\u30D4\u30AA\u30AB": "BUBBLE TEA",
  "\u308A\u3093\u3054\u98F4": "CANDY APPLES",
  "\u30D5\u30EB\u30FC\u30C4": "FRUIT",
  "\u304A\u9762": "MASKS",
  "\u305F\u3053\u713C\u304D": "TAKOYAKI",
  "\u8089\u307E\u3093": "BUNS",
  "\u55B6\u696D\u4E2D": "OPEN",
  "\u540D\u7269": "SPECIAL",
  "\u65B0\u9BAE": "FRESH",
  "\u5927\u76DB": "LARGE",
  "\u5143\u7956": "ORIGINAL",
  "\u624B\u4F5C\u308A": "HANDMADE",
  "\u5C45\u9152\u5C4B": "IZAKAYA",
  "\u30AB\u30E9\u30AA\u30B1": "KARAOKE",
  "\u713C\u8089": "BBQ",
  "\u5BFF\u53F8": "SUSHI",
  "\u55AB\u8336": "CAFE",
  "\u30DB\u30C6\u30EB": "HOTEL",
  "\u9152\u5834": "BAR",
  "\u9EBB\u96C0": "MAHJONG",
  "\u3046\u3069\u3093": "UDON",
  "\u5360\u3044": "FORTUNE",
  "\u85AC\u5C40": "PHARMACY",
  "\u66F8\u5E97": "BOOKS",
  "\u796D": "FAIR",
  "\u91A4\u6CB9": "SHOYU",
  "\u5473\u564C": "MISO",
  "\u30CA\u30A4\u30C8\u30DE\u30FC\u30B1\u30C3\u30C8": "NIGHT MARKET",
  "\u591C\u5E02": "NIGHT MARKET"
};
/** v96: Latin text for a kana / kanji sign, shown where the device has no CJK font (stacked like the sign). */
function altFor(text) {
  const vertical = text.includes("\n");
  const a = ALT[text.replace(/\n/g, "")];
  if (!a) return void 0;
  return vertical ? (a.length <= 6 ? a.split("").join("\n") : a.split(" ").join("\n")) : a;
}
const JP_HEAVY = '900 %spx "Noto Sans CJK JP", "Hiragino Sans", "Yu Gothic", "Noto Sans JP", sans-serif';
function sign(cx, f, text, w, h, lx, ly, lz, bg, fg, o = {}) {
  const p = wp(f, lx, ly, lz);
  const m = labelPlate(cx.k.b.at({ p, r: [0, f.ry, 0] }), { w, h, text, bg, fg, plate: false, font: o.font ?? JP, border: o.border, alt: o.alt ?? altFor(text) });
  const plate = o.plate ?? 1314840;
  if (plate !== false) put(cx, f, new BoxGeometry(w + 0.05, h + 0.05, 0.02), plate, lx, ly, lz - 0.011);
  const mat = m.material;
  if (mat.map) {
    mat.emissive.set(16777215);
    mat.emissiveMap = mat.map;
  } else {
    mat.emissive.set(bg);
  }
  mat.emissiveIntensity = o.glow ?? 0.85;
  mat.roughness = 0.6;
  m.castShadow = false;
}
function steamColumns(k, pts, perColumn = 7) {
  if (!pts.length) return;
  const unit = new SphereGeometry(1, 6, 4);
  const up = unit.getAttribute("position");
  const ui = unit.getIndex();
  const nv = up.count;
  const puffs = pts.length * perColumn;
  const pos = new Float32Array(puffs * nv * 3);
  const col = new Float32Array(puffs * nv * 4);
  const idx = [];
  for (let p = 0; p < puffs; p++) for (let i = 0; i < ui.count; i++) idx.push(ui.getX(i) + p * nv);
  const g = new BufferGeometry();
  const pa = new BufferAttribute(pos, 3);
  const ca = new BufferAttribute(col, 4);
  g.setAttribute("position", pa);
  g.setAttribute("color", ca);
  g.setIndex(idx);
  const m = new Mesh(g, new MeshBasicMaterial({ color: 15265528, vertexColors: true, transparent: true, depthWrite: false }));
  m.name = "steam";
  m.frustumCulled = false;
  m.castShadow = false;
  m.renderOrder = 2;
  const update = (t) => {
    for (let c = 0; c < pts.length; c++) {
      const [bx0, by0, bz0] = pts[c];
      for (let j = 0; j < perColumn; j++) {
        const p = c * perColumn + j;
        const u = (t * 0.2 + j / perColumn + c * 0.37) % 1;
        const cx = bx0 + Math.sin(u * 4 + c) * 0.07 * u;
        const cy = by0 + u * 0.85;
        const cz = bz0 + Math.cos(u * 3 + c * 2) * 0.05 * u;
        const r = 0.05 + 0.15 * u;
        const a = 0.42 * Math.sin(Math.PI * Math.min(1, u * 1.15));
        for (let i = 0; i < nv; i++) {
          const o = p * nv + i;
          pos[o * 3] = cx + up.getX(i) * r;
          pos[o * 3 + 1] = cy + up.getY(i) * r * 0.85;
          pos[o * 3 + 2] = cz + up.getZ(i) * r;
          col[o * 4] = 1;
          col[o * 4 + 1] = 1;
          col[o * 4 + 2] = 1;
          col[o * 4 + 3] = Math.max(0, a);
        }
      }
    }
    pa.needsUpdate = true;
    ca.needsUpdate = true;
  };
  update(0);
  g.computeBoundingSphere();
  k.add(m);
  k.animate(update);
}
function wetReflections(k, srcs, viewer, puddles = []) {
  if (!srcs.length) return;
  const pos = [];
  const col = [];
  const idx = [];
  for (const s of srcs) {
    let dx = viewer[0] - s.x;
    let dz = viewer[1] - s.z;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    const len = Math.min(s.len, l * 0.8);
    const sx = -dz;
    const sz = dx;
    const c = new Color(s.c);
    const kk = (s.k ?? 0.25) * 2.1 * Math.max(0.3, 1 - l / 26) * Math.min(1, Math.max(0, (l - 1.2) / 2.5));
    const base = pos.length / 3;
    const rows = 5;
    for (let i = 0; i <= rows; i++) {
      const t = i / rows;
      const f = Math.pow(1 - t, 1.3) * kk * (0.6 + 0.4 * Math.sin(t * 9 + s.x));
      const ww = s.w * (0.7 + 0.6 * t);
      for (const e of [-1, 0, 1]) {
        pos.push(s.x + dx * len * t + sx * e * ww * 0.5, 8e-3, s.z + dz * len * t + sz * e * ww * 0.5);
        const a = e === 0 ? f : 0;
        col.push(c.r * a, c.g * a, c.b * a);
      }
      if (i < rows) {
        const a = base + i * 3;
        for (let j = 0; j < 2; j++) idx.push(a + j, a + j + 1, a + j + 4, a + j, a + j + 4, a + j + 3);
      }
    }
  }
  const seg = 14;
  for (const p of puddles) {
    const near = [...srcs].sort((a2, b) => Math.hypot(a2.x - p.x, a2.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z)).slice(0, 2);
    const c = new Color(near[0].c).lerp(new Color(near[1]?.c ?? near[0].c), 0.35);
    const dist = Math.hypot(near[0].x - p.x, near[0].z - p.z);
    const a = 0.55 * Math.max(0.4, 1 - dist / 7);
    const base = pos.length / 3;
    pos.push(p.x, 7e-3, p.z);
    col.push(c.r * a, c.g * a, c.b * a);
    const cr = Math.cos(p.rot);
    const sr = Math.sin(p.rot);
    for (let i = 0; i < seg; i++) {
      const t = i / seg * Math.PI * 2;
      const wob = 1 + 0.28 * noise3(Math.cos(t) * 1.3, Math.sin(t) * 1.3, p.seed, 5);
      const lx = Math.cos(t) * p.rx * wob;
      const lz = Math.sin(t) * p.rz * wob;
      pos.push(p.x + lx * cr - lz * sr, 7e-3, p.z + lx * sr + lz * cr);
      const e = a * 0.18;
      col.push(c.r * e, c.g * e, c.b * e);
      idx.push(base, base + 1 + i, base + 1 + (i + 1) % seg);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  g.setIndex(idx);
  const m = new Mesh(g, new MeshBasicMaterial({ vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false }));
  m.name = "wet-reflections";
  m.castShadow = false;
  m.renderOrder = 1;
  k.add(m);
}
function varyCrowd(k, g) {
  if (!g) return;
  const ims = g.children.filter((o) => o.isInstancedMesh);
  if (!ims.length) return;
  const n = ims[0].count;
  const m = new Matrix4();
  const s = new Matrix4();
  const white = new Color(1, 1, 1);
  const shapes = Array.from({ length: n }, () => ({ w: k.range(0.9, 1.1), h: k.range(0.93, 1.06), c: new Color().setHSL(k.rnd(), 0.55, 0.55).lerp(white, k.range(0.45, 0.75)) }));
  for (const im of ims) {
    for (let i = 0; i < n; i++) {
      im.getMatrixAt(i, m);
      m.multiply(s.makeScale(shapes[i].w, shapes[i].h, shapes[i].w));
      im.setMatrixAt(i, m);
      im.setColorAt(i, shapes[i].c);
    }
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
  }
}
function bottle(cx, f, lx, y, lz, c) {
  put(cx, f, new CylinderGeometry(0.032, 0.032, 0.17, 6, 1, true), GLOSS(c), lx, y + 0.085, lz);
  put(cx, f, new CylinderGeometry(0.012, 0.032, 0.07, 6), GLOSS(c), lx, y + 0.205, lz);
}
function cup(cx, f, lx, y, lz, c) {
  put(cx, f, new CylinderGeometry(0.045, 0.035, 0.13, 8), 15920612, lx, y + 0.065, lz);
  put(cx, f, new CylinderGeometry(0.047, 0.047, 0.012, 8), c, lx, y + 0.135, lz);
  put(cx, f, rod([0, 0, 0], [0.01, 0.08, 0.01], 5e-3, 5e-3, 4), c, lx, y + 0.13, lz);
}
function miniLantern(cx, x, y, z, c, s = 1) {
  ink(cx, new SphereGeometry(0.17 * s, 6, 4).scale(1, 0.85, 1), G(c), { p: [x, y - 0.2 * s, z] });
  ink(cx, new CylinderGeometry(0.172 * s, 0.172 * s, 0.014 * s, 6, 1, true), G(dim(c, 0.55)), { p: [x, y - 0.2 * s, z] });
  ink(cx, new CylinderGeometry(0.07 * s, 0.07 * s, 0.04 * s, 5, 1, true), 1708560, { p: [x, y - 0.04 * s, z] });
  ink(cx, new CylinderGeometry(0.07 * s, 0.07 * s, 0.04 * s, 5, 1, true), 1708560, { p: [x, y - 0.36 * s, z] });
  ink(cx, new BoxGeometry(0.014 * s, 0.14 * s, 0.014 * s), G(16761402), { p: [x, y - 0.45 * s, z] });
}
function cartWheel(cx, f, lx, lz, r) {
  put(cx, f, new CylinderGeometry(r, r, 0.05, 16, 1, true).rotateZ(Math.PI / 2), 3810840, lx, r, lz);
  put(cx, f, new CylinderGeometry(r * 0.94, r * 0.94, 0.055, 16, 1, true).rotateZ(Math.PI / 2), 2759184, lx, r, lz);
  put(cx, f, new CylinderGeometry(0.06, 0.06, 0.1, 8).rotateZ(Math.PI / 2), "metal.dark", lx, r, lz);
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI;
    put(cx, f, new BoxGeometry(0.025, 2 * r * 0.94, 0.03).rotateX(a), 5913124, lx, r, lz);
  }
}
const SKIN = [15845540, 14724228, 13011554, 10118208, 7226928, 16177340];
const HAIR = [1446158, 2759700, 4861984, 1118742, 8018490, 12103848, 3807762];
const TOPS = [3120790, 16107594, 4161494, 9265362, 15895985, 6990918, 15896890, 15262940, 2764086, 13122122, 5943520];
const PANTS = [4612492, 3816516, 2500396, 2965352, 7043653, 12165758, 5912613];
function lowPerson(cx, p, ry, seed, half = false) {
  const r = (() => {
    let s = (seed * 7919 + 13) % 233280;
    return () => (s = (s * 9301 + 49297) % 233280) / 233280;
  })();
  const pk = (a) => a[Math.floor(r() * a.length)];
  const k = 0.92 + r() * 0.16;
  const wd = 0.9 + r() * 0.2;
  const f = { x: p[0], z: p[2], ry };
  const skin = pk(SKIN);
  const hair = pk(HAIR);
  const top = pk(TOPS);
  const pants = pk(PANTS);
  const L = (g, i, x, y, z) => put(cx, f, g, i, x * k * wd, y * k, z * k);
  if (!half) {
    for (const sx of [-1, 1]) {
      L(new CylinderGeometry(0.068 * wd, 0.055, 0.8, 5), pants, sx * 0.09, 0.44, 0);
      L(new BoxGeometry(0.1, 0.07, 0.22), pick3(r, [16053488, 2763567, 8014380]), sx * 0.09, 0.035, 0.03);
    }
    if (r() < 0.4) L(new BoxGeometry(0.18, 0.22, 0.1), 14203016, 0.27, 0.78, 0.04);
  }
  L(new CylinderGeometry(0.175 * wd, 0.15 * wd, 0.62, 7).scale(1, 1, 0.62), top, 0, 1.16, 0);
  L(new CylinderGeometry(0.05, 0.05, 0.08, 5), skin, 0, 1.49, 0);
  const fwd = half ? -0.75 : -0.08;
  for (const sx of [-1, 1]) {
    L(new CylinderGeometry(0.05, 0.043, 0.56, 5).translate(0, -0.28, 0).rotateX(fwd).rotateZ(sx * 0.1), top, sx * 0.21, 1.42, 0);
    const hy = 1.42 - 0.56 * Math.cos(fwd);
    const hz = -0.56 * Math.sin(fwd);
    L(new SphereGeometry(0.045, 5, 3), skin, sx * (0.21 + 0.05), hy, hz);
  }
  L(new SphereGeometry(0.108, 8, 6).scale(0.92, 1.05, 1), skin, 0, 1.6, 0);
  const style = r();
  L(new SphereGeometry(0.116, 8, 4, 0, Math.PI * 2, 0, Math.PI * (style < 0.5 ? 0.5 : 0.62)).rotateX(style < 0.5 ? -0.25 : -0.45), hair, 0, 1.615, -0.012);
  if (style > 0.8 && !half) L(new SphereGeometry(0.08, 6, 4).scale(1, 1.4, 0.7), hair, 0, 1.5, -0.08);
  for (const sx of [-1, 1]) L(new BoxGeometry(0.022, 0.026, 0.01), 1052690, sx * 0.038, 1.61, 0.098);
  L(new BoxGeometry(0.04, 8e-3, 8e-3), dim(skin, 0.7), 0, 1.545, 0.1);
  if (half) {
    L(new PlaneGeometry(0.3, 0.5), pk([15920612, 2764086, 2047850, 12071978]), 0, 1.03, 0.112);
    if (r() < 0.6) L(new CylinderGeometry(0.113, 0.113, 0.035, 8, 1, true), pk([15920612, 13116958, 2047850]), 0, 1.66, 0);
  } else if (r() < 0.25) {
    L(new CylinderGeometry(0.12, 0.12, 0.04, 8), pk([2764086, 13122122, 4161494]), 0, 1.7, 0);
    L(new BoxGeometry(0.16, 0.012, 0.1), pk([2764086, 13122122]), 0, 1.685, 0.11);
  }
}
function pick3(r, a) {
  return a[Math.floor(r() * a.length)];
}
const STYLES = [
  { canopy: [11740718, 15392719], body: 4862502 },
  { canopy: [2055308, 15392719], body: 2896960 },
  { canopy: [3111500, 15786688], body: 4076326 },
  { canopy: [7089292, 15915244], body: 3287098 },
  { canopy: [13662750, 2760216], body: 3811872 },
  { canopy: [9183034, 1842212], body: 2761256 }
];
const SIGNS = {
  ramen: { text: "\u30E9\u30FC\u30E1\u30F3", paper: true, bg: 16181448, fg: 11017758, c: 16756848 },
  skewers: { text: "\u713C\u304D\u9CE5", paper: false, bg: 1380890, fg: 16757818, c: 16752688 },
  dumplings: { text: "\u9903\u5B50", paper: true, bg: 16765498, fg: 2759184, c: 16765498 },
  boba: { text: "\u30BF\u30D4\u30AA\u30AB", paper: false, bg: 1053728, fg: 3465471, c: 3465471 },
  sweets: { text: "\u308A\u3093\u3054\u98F4", paper: true, bg: 16751300, fg: 5900842, c: 16743088 },
  fruit: { text: "\u30D5\u30EB\u30FC\u30C4", paper: true, bg: 11069542, fg: 1456658, c: 10149978 },
  masks: { text: "\u304A\u9762", paper: false, bg: 1576988, fg: 16732112, c: 16732112 },
  takoyaki: { text: "\u305F\u3053\u713C\u304D", paper: true, bg: 14826026, fg: 16774368, c: 16730682 },
  buns: { text: "\u8089\u307E\u3093", paper: true, bg: 16774888, fg: 12593182, c: 16773336 }
};
const BANNERS = ["\u55B6\u696D\u4E2D", "\u540D\u7269", "\u65B0\u9BAE", "\u5927\u76DB", "\u5143\u7956", "\u624B\u4F5C\u308A"];
function foodStall(cx, f, W, st, kind, seed, dr, o = {}) {
  const D = 0.62;
  const TOP = 0.94;
  const yF = o.yF ?? 2.48;
  const yB = yF - 0.24;
  const zF = 0.5;
  const zB = -1.65;
  bx(cx, f, st.body, W, 0.9, D, 0, 0.45, -D / 2);
  put(cx, f, new BoxGeometry(W + 0.06, 0.04, D + 0.1), kind === "ramen" || kind === "skewers" || kind === "takoyaki" ? "metal.brushed" : 7031348, 0, TOP - 0.02, -D / 2 + 0.02);
  qd(cx, f, CLOTH(st.canopy[0]), W - 0.08, 0.62, 0, 0.5, 8e-3);
  qd(cx, f, CLOTH(st.canopy[1]), W - 0.08, 0.06, 0, 0.78, 0.012);
  for (const sx of [-1, 1]) {
    put(cx, f, rod([0, 0, 0], [0, yF - 0.02, 0], 0.03, 0.03, 6), "metal.dark", sx * (W / 2 - 0.03), 0, zF - 0.05);
    put(cx, f, rod([0, 0, 0], [0, yB - 0.02, 0], 0.03, 0.03, 6), "metal.dark", sx * (W / 2 - 0.02), 0, -1.55);
  }
  const L = Math.hypot(zF - zB, yF - yB);
  const tilt = -Math.atan2(yF - yB, zF - zB);
  const ns = Math.max(4, Math.round(W / 0.38));
  for (let i = 0; i < ns; i++) {
    const g = new BoxGeometry(W / ns + 2e-3, 0.02, L).rotateX(tilt);
    put(cx, f, g, CLOTH(st.canopy[i % 2]), -W / 2 + W / ns * (i + 0.5), (yF + yB) / 2, (zF + zB) / 2);
  }
  bx(cx, f, CLOTH(st.canopy[0]), W + 0.02, 0.16, 0.014, 0, yF - 0.08, zF + 0.01);
  const nsc = Math.max(6, Math.round(W / 0.2));
  for (let i = 0; i < nsc; i++) {
    const g = new CircleGeometry(W / nsc / 2, 6, Math.PI, Math.PI);
    put(cx, f, g, CLOTH(st.canopy[i % 2]), -W / 2 + W / nsc * (i + 0.5), yF - 0.16, zF + 0.012);
  }
  const xa = -(W / 2 - 0.03);
  const nb = Math.round(W / 0.24);
  const wire = catenary([xa, yF - 0.2, zF - 0.05], [-xa, yF - 0.2, zF - 0.05], 0.09, nb);
  for (let i = 0; i < wire.length - 1; i++) put(cx, f, rod(wire[i], wire[i + 1], 4e-3, 4e-3, 3), 1118481, 0, 0, 0);
  for (let i = 1; i < wire.length - 1; i++) put(cx, f, new OctahedronGeometry(0.03), G(16765066), wire[i][0], wire[i][1] - 0.035, wire[i][2]);
  const sp = SIGNS[kind];
  const sw = o.hero ? W * 0.78 : W * (0.5 + seed * 37 % 7 * 0.05);
  const sh = o.hero ? 0.5 : 0.34 + seed * 13 % 4 * 0.06;
  const sy = yF + 0.12 + sh / 2;
  const sxo = o.hero ? 0 : (seed * 17 % 3 - 1) * (W - sw) * 0.4;
  for (const sx of [-1, 1]) put(cx, f, rod([0, 0, 0], [0, sy - yF + 0.02, 0], 0.012, 0.012, 5), "metal.dark", sxo + sx * sw * 0.35, yF - 0.04, zF - 0.04);
  sign(cx, f, sp.text, sw, sh, sxo, sy, zF + 0, sp.bg, sp.fg, { font: seed % 3 === 0 ? JP_HEAVY : JP, glow: sp.paper ? 0.95 : 1.1, plate: sp.paper ? 2759188 : 789008 });
  if (!sp.paper) for (const yy of [sy - sh / 2 - 0.035, sy + sh / 2 + 0.035]) qd(cx, f, G(sp.fg), sw + 0.02, 0.016, sxo, yy, zF + 0.012);
  dr.refl.push({ ...xz(wp(f, sxo, 0, zF + 0.9)), c: sp.c, w: sw * 0.3, len: 2.6, k: 0.16 });
  if (!o.far) for (const sx of [-1, 1]) {
    const lx = sx * (W / 2 - 0.08);
    put(cx, f, rod([0, 0, 0], [0, -0.08, 0], 5e-3, 5e-3, 3), 1118481, lx, yF - 0.16, zF + 0.03);
    const p = wp(f, lx, yF - 0.22, zF + 0.03);
    miniLantern(cx, p[0], p[1], p[2], kind === "ramen" ? 16726570 : sx > 0 ? 16726570 : 16752688, 1);
  }
  if (o.far) {
    dr.tops.push(wp(f, 0, TOP, -0.22));
    return wp(f, 0, TOP, -0.22);
  }
  if (!o.hero && seed % 2 === 1) {
    const bxp = -(W / 2 - 0.03) * (seed % 4 === 1 ? 1 : -1);
    sign(cx, f, BANNERS[seed % BANNERS.length].split("").join("\n"), 0.2, 0.74, bxp, 1.55, zF - 0.01, seed % 4 === 1 ? 16050898 : 13116958, seed % 4 === 1 ? 1708048 : 16773856, { plate: false, glow: 0.7 });
  }
  if (o.back !== false) {
    bx(cx, f, CLOTH(3812400), W, 2.2, 0.03, 0, 1.1, -1.6);
    bx(cx, f, G(16769712), W * 0.7, 0.035, 0.035, 0, yB - 0.12, -1.45);
    put(cx, f, new BoxGeometry(W - 0.2, 0.03, 0.3), 5914156, 0, 1.32, -1.42);
    const bc = [3832378, 9058848, 14205040, 2771594];
    if (kind !== "masks") for (let i = 0; i < Math.round(W / 0.5); i++) bottle(cx, f, -W / 2 + 0.3 + i * 0.48, 1.335, -1.42 + i * 7 % 3 * 0.04, bc[(i + seed) % bc.length]);
  }
  if (o.sides !== false) {
    for (const sx of [-1, 1]) bx(cx, f, CLOTH(st.canopy[0]), 0.02, 1.25, 1.55, sx * (W / 2 - 0.01), 1.55, -0.8);
  }
  if (!o.hero) dr.vendors.push({ p: wp(f, seed % 3 * 0.3 - 0.3, 0, -1.05), ry: f.ry });
  if (seed % 3 === 0) {
    for (let j = 0; j < 2; j++) put(cx, f, new BoxGeometry(0.5, 0.3, 0.36), j ? 2779816 : 3836490, W / 2 - 0.35, 0.15 + j * 0.31, -1.25);
  }
  if (kind === "skewers") {
    put(cx, f, new BoxGeometry(W * 0.62, 0.12, 0.26), "metal.dark", 0, TOP + 0.06, -0.3);
    qd(cx, f, G(16734740), W * 0.58, 0.2, 0, TOP + 0.121, -0.3);
    const n = Math.round(W * 0.56 / 0.09);
    for (let i = 0; i < n; i++) {
      const x = -W * 0.28 + i * 0.09;
      put(cx, f, rod([0, 0, -0.16], [0, 0, 0.18], 3e-3, 3e-3, 3), 14993820, x, TOP + 0.15, -0.3);
      for (let j = 0; j < 3; j++) put(cx, f, new BoxGeometry(0.035, 0.03, 0.04), j === 1 ? 6986298 : 8008730, x, TOP + 0.15, -0.38 + j * 0.06);
    }
    dr.steam.push(wp(f, -0.2, TOP + 0.25, -0.3), wp(f, 0.35, TOP + 0.25, -0.3));
  } else if (kind === "dumplings") {
    for (const x of [-W * 0.22, W * 0.22]) {
      put(cx, f, new CylinderGeometry(0.22, 0.2, 0.05, 14), "metal.dark", x, TOP + 0.025, -0.32);
      for (let i = 0; i < 9; i++) {
        const a = i / 9 * Math.PI * 2;
        put(cx, f, new SphereGeometry(0.04, 6, 3).scale(1.3, 0.55, 0.7).rotateY(-a), 15255690, x + Math.cos(a) * 0.13, TOP + 0.06, -0.32 + Math.sin(a) * 0.13);
      }
      dr.steam.push(wp(f, x, TOP + 0.15, -0.32));
    }
  } else if (kind === "buns") {
    for (let s = 0; s < 2; s++) {
      const x = -W * 0.2 + s * W * 0.4;
      const tiers = 2 + s;
      for (let t = 0; t < tiers; t++) put(cx, f, new CylinderGeometry(0.19, 0.19, 0.08, 12, 1, true), t % 2 ? 13213786 : 12095050, x, TOP + 0.04 + t * 0.082, -0.32);
      put(cx, f, new CylinderGeometry(0.185, 0.185, 0.01, 12), 14203e3, x, TOP + tiers * 0.082 - 0.03, -0.32);
      for (let i = 0; i < 4; i++) put(cx, f, new SphereGeometry(0.06, 7, 4).scale(1, 0.7, 1), 16446698, x + (i % 2 ? 0.07 : -0.07), TOP + tiers * 0.082 - 5e-3, -0.32 + (i < 2 ? -0.06 : 0.06));
      dr.steam.push(wp(f, x, TOP + tiers * 0.08 + 0.12, -0.32));
    }
  } else if (kind === "takoyaki") {
    put(cx, f, new BoxGeometry(0.66, 0.08, 0.36), 1710620, -0.15, TOP + 0.04, -0.32);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 6; c++) put(cx, f, new SphereGeometry(0.026, 6, 3, 0, Math.PI * 2, 0, Math.PI / 2), 12088366, -0.4 + c * 0.1, TOP + 0.08, -0.43 + r * 0.11);
    for (let i = 0; i < 2; i++) {
      put(cx, f, new BoxGeometry(0.16, 0.03, 0.1), 15260864, 0.5 + i * 0.22, TOP + 0.015, -0.18);
      for (let j = 0; j < 3; j++) put(cx, f, new SphereGeometry(0.026, 6, 4), 11035690, 0.45 + j * 0.05 + i * 0.22, TOP + 0.05, -0.18);
    }
    dr.steam.push(wp(f, -0.15, TOP + 0.2, -0.32));
  } else if (kind === "boba") {
    const tints = [14195290, 13134504, 9095258];
    for (let i = 0; i < 3; i++) {
      const x = -W * 0.3 + i * W * 0.3;
      put(cx, f, new CylinderGeometry(0.11, 0.11, 0.32, 12), GLOSS(tints[i]), x, TOP + 0.17, -0.42);
      put(cx, f, new CylinderGeometry(0.115, 0.115, 0.04, 12), "metal.chrome", x, TOP + 0.35, -0.42);
    }
    for (let i = 0; i < 6; i++) cup(cx, f, -W * 0.35 + i * W * 0.14, TOP, -0.12, tints[i % 3]);
  } else if (kind === "sweets") {
    put(cx, f, new BoxGeometry(0.7, 0.06, 0.3), 15920352, -0.25, TOP + 0.03, -0.3);
    for (let i = 0; i < 8; i++) {
      const x = -0.52 + i % 4 * 0.18;
      const z = -0.38 + Math.floor(i / 4) * 0.15;
      put(cx, f, rod([0, 0, 0], [0, 0.14, 0], 4e-3, 4e-3, 3), 14993820, x, TOP + 0.06, z);
      put(cx, f, new SphereGeometry(0.045, 8, 6), GLOSS(i % 3 ? 13111322 : 15245344), x, TOP + 0.1, z);
    }
    put(cx, f, rod([-W / 2 + 0.1, 0, 0], [W / 2 - 0.1, 0, 0], 0.01, 0.01, 4), 2763306, 0, 1.95, zF - 0.25);
    const bag = [16759008, 12117247, 16773288, 14205183];
    for (let i = 0; i < 5; i++) put(cx, f, new SphereGeometry(0.12, 7, 5).scale(0.85, 1.25, 0.7), GLOSS(bag[i % 4]), -W * 0.36 + i * W * 0.18, 1.75, zF - 0.25);
  } else if (kind === "fruit") {
    const fr = [14169130, 15895070, 9225790, 15979066];
    for (let i = 0; i < 3; i++) {
      const x = -W * 0.32 + i * W * 0.26;
      put(cx, f, new BoxGeometry(0.46, 0.12, 0.36).rotateX(0.25), 11567184, x, TOP + 0.08, -0.32);
      for (let j = 0; j < 6; j++) put(cx, f, new SphereGeometry(0.05, 6, 4), GLOSS(fr[(i + seed) % 4]), x - 0.13 + j % 3 * 0.13, TOP + 0.14 + Math.floor(j / 3) * 0.05, -0.38 + Math.floor(j / 3) * 0.11);
    }
    put(cx, f, new SphereGeometry(0.16, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), GLOSS(2779690), W * 0.4, TOP, -0.3);
    put(cx, f, new CircleGeometry(0.15, 10).rotateX(-Math.PI / 2), 15217722, W * 0.4, TOP + 2e-3, -0.3);
  } else if (kind === "masks") {
    put(cx, f, rod([-W / 2 + 0.1, 0, 0], [W / 2 - 0.1, 0, 0], 0.01, 0.01, 4), 2763306, 0, 2, zF - 0.22);
    const face = [16183526, 14165534, 2775768, 15910442, 1710618, 8046650];
    const nm = Math.round(W / 0.3);
    for (let i = 0; i < nm; i++) {
      const x = -W / 2 + 0.22 + i * ((W - 0.44) / (nm - 1));
      const fc = face[(i + seed) % face.length];
      const ey = fc === 1710618 || fc === 2775768 ? 16183526 : 1314834;
      put(cx, f, new SphereGeometry(0.1, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.6).rotateX(Math.PI / 2).scale(0.85, 1.05, 0.5), GLOSS(fc), x, 1.8, zF - 0.24);
      for (const ex of [-0.032, 0.032]) put(cx, f, new BoxGeometry(0.035, 0.014, 0.01).rotateZ(ex > 0 ? -0.3 : 0.3), ey, x + ex, 1.83, zF - 0.19);
      put(cx, f, new BoxGeometry(0.04, 0.01, 0.01), fc === 14165534 ? 1314834 : 13116958, x, 1.75, zF - 0.19);
      put(cx, f, rod([0, 0, 0], [0, 0.1, 0], 3e-3, 3e-3, 3), 1710618, x, 1.9, zF - 0.24);
    }
    for (let i = 0; i < 3; i++) put(cx, f, new SphereGeometry(0.1, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.85, 0.4, 1.05), GLOSS(face[(i + seed + 2) % face.length]), -0.5 + i * 0.4, TOP, -0.3);
  } else if (kind === "ramen" && !o.hero) {
    for (const x of [-W * 0.25, W * 0.25]) {
      put(cx, f, lathe([[0.16, 0], [0.17, 0.3], [0.165, 0.3], [0.15, 0.02], [0, 0.02]], 12), "metal.brushed", x, TOP, -0.36);
      dr.steam.push(wp(f, x, TOP + 0.36, -0.36));
    }
  }
  dr.tops.push(wp(f, 0, TOP, -0.22));
  return wp(f, 0, TOP, -0.22);
}
function facadeBlock(cx, o, blades) {
  let s = (o.seed * 7 + 3) % 233280;
  const r = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  const len = o.x1 - o.x0;
  const mid = (o.x0 + o.x1) / 2;
  const P = (a, y, out) => o.axis === "z" ? [o.front + out * o.dir, y, a] : [a, y, o.front + out * o.dir];
  const bxw = (i, a, h, t, pa, y, out) => {
    const g = o.axis === "z" ? new BoxGeometry(t, h, a) : new BoxGeometry(a, h, t);
    ink(cx, g, i, { p: P(pa, y, out) });
  };
  const qw = (i, a, h, pa, y, out) => {
    const g = new PlaneGeometry(a, h).rotateY(o.axis === "z" ? o.dir * Math.PI / 2 : o.dir > 0 ? 0 : Math.PI);
    ink(cx, g, i, { p: P(pa, y, out) });
  };
  bxw(MAT(o.color), len, o.h, o.depth, mid, o.h / 2, -o.depth / 2);
  bxw(MAT(1578524), len + 0.1, 0.25, 0.25, mid, o.h + 0.12, 0.02);
  bxw(MAT(dim(o.color, 1.35)), len, 0.12, 0.08, mid, 3, 0.03);
  bxw(3816516, len - 0.4, 2.6, 0.04, mid, 1.3, 0.02);
  for (let y = 0.2; y < 2.6; y += 0.16) qw(2368811, len - 0.42, 0.025, mid, y, 0.041);
  const cols = Math.max(1, Math.floor((len - 0.6) / 1.5));
  for (let y = 4.4; y < o.h - 1; y += 2.9) {
    for (let c = 0; c < cols; c++) {
      const a = o.x0 + len / cols * (c + 0.5);
      const v = r();
      bxw(920850, 1.06, 1.46, 0.05, a, y, 0.02);
      const pane = v < 0.3 ? G(dim(16757850, 0.5 + r() * 0.25)) : v < 0.38 ? G(3828368) : v < 0.46 ? G(9058906) : GLOSS(1316382);
      qw(pane, 0.92, 1.32, a, y, 0.046);
      if (v < 0.3) qw(920850, 0.04, 1.32, a, y, 0.048);
      if (v < 0.3 && r() < 0.5) qw(CLOTH(6957610), 0.92, 0.45, a, y + 0.42, 0.049);
      if (r() < 0.25) {
        bxw(9080470, 0.7, 0.45, 0.4, a + 0.1, y - 1, 0.22);
        bxw(2763569, 0.4, 0.3, 0.02, a + 0.1, y - 1, 0.43);
      }
      if (r() < 0.18) bxw(2894896, 1.2, 0.04, 0.5, a, y - 0.75, 0.25);
    }
  }
  if (r() < 0.7) {
    const p = P(o.x0 + len * (0.25 + r() * 0.5), o.h, -o.depth * 0.5);
    ink(cx, new CylinderGeometry(0.7, 0.7, 1.4, 10), 2763312, { p: [p[0], o.h + 1.3, p[2]] });
    ink(cx, rod([p[0] - 0.4, o.h, p[2]], [p[0] - 0.4, o.h + 0.6, p[2]], 0.04, 0.04, 4), 2763312);
    ink(cx, rod([p[0] + 0.4, o.h, p[2]], [p[0] + 0.4, o.h + 0.6, p[2]], 0.04, 0.04, 4), 2763312);
  }
  if (r() < 0.5) {
    const p = P(o.x0 + len * r(), o.h, -1);
    ink(cx, rod([p[0], o.h, p[2]], [p[0], o.h + 3, p[2]], 0.03, 0.02, 4), 2763312);
    ink(cx, new SphereGeometry(0.07, 6, 4), G(16724016), { p: [p[0], o.h + 3, p[2]] });
  }
  if (r() < 0.85 && o.h > 6) {
    const a = o.x0 + 0.6 + r() * (len - 1.2);
    const ry = o.axis === "z" ? o.dir > 0 ? Math.PI / 2 : -Math.PI / 2 : o.dir > 0 ? 0 : Math.PI;
    blades.push({ p: P(a, 4.2 + r() * 1.4, 0), ry, c: [16727178, 3597055, 16756768, 16730682, 10119935][Math.floor(r() * 5)] });
  }
}
const BLADES = ["\u5C45\u9152\u5C4B", "\u30AB\u30E9\u30AA\u30B1", "\u713C\u8089", "\u5BFF\u53F8", "\u55AB\u8336", "\u30DB\u30C6\u30EB", "\u9152\u5834", "\u9EBB\u96C0", "\u3046\u3069\u3093", "\u5360\u3044", "\u85AC\u5C40", "\u66F8\u5E97"];
function bladeSign(cx, p, ry, c, seed) {
  const f = { x: p[0], z: p[2], ry };
  const text = BLADES[seed % BLADES.length];
  const h = Math.min(2.6, 0.75 + text.length * 0.55);
  bx(cx, f, 1315352, 0.1, h + 0.1, 0.62, 0, p[1], 0.45);
  for (const side of [-1, 1]) {
    const c0 = wp(f, side * 0.051, 0, 0.45);
    const fs = { x: c0[0], z: c0[2], ry: ry + side * Math.PI / 2 };
    qd(cx, fs, G(c), 0.54, 0.024, 0, p[1] + h / 2 - 0.04, 4e-3);
    qd(cx, fs, G(c), 0.54, 0.024, 0, p[1] - h / 2 + 0.04, 4e-3);
    sign(cx, fs, text.split("").join("\n"), 0.46, h - 0.16, 0, p[1], 2e-3, 920594, c, { plate: false, glow: 1.25, font: JP_HEAVY });
  }
  put(cx, f, rod([0, 0, 0], [0, 0, 0.15], 0.02, 0.02, 4), 2763312, 0, p[1] + h / 2 - 0.2, 0);
  put(cx, f, rod([0, 0, 0], [0, 0, 0.15], 0.02, 0.02, 4), 2763312, 0, p[1] - h / 2 + 0.2, 0);
}
function marketGate(cx, z, gx, face, text, dr) {
  const gc = GLOSS(12067868);
  const roof = 2240556;
  for (const sx of [-1, 1]) {
    ink(cx, new CylinderGeometry(0.17, 0.19, 5.2, 12), gc, { p: [sx * gx, 2.6, z] });
    ink(cx, rbox(0.52, 0.42, 0.52, 0.03), 3815998, { p: [sx * gx, 0.21, z] });
    const af = { x: sx * (gx - 0.6), z: z + face * 0.3, ry: face > 0 ? 0 : Math.PI };
    bx(cx, af, 1708560, 0.42, 0.08, 0.42, 0, 1.36, 0);
    bx(cx, af, 1708560, 0.06, 1.3, 0.06, 0, 0.65, 0);
    bx(cx, af, G(16767136), 0.36, 0.9, 0.36, 0, 1.85, 0);
    bx(cx, af, 1708560, 0.42, 0.06, 0.42, 0, 2.33, 0);
    sign(cx, af, "\u796D", 0.3, 0.42, 0, 1.9, 0.185, 16767136, 10099218, { plate: false, glow: 1, font: JP_HEAVY });
  }
  ink(cx, rbox(2 * gx + 0.4, 0.24, 0.3, 0.03), gc, { p: [0, 4.5, z] });
  ink(cx, rbox(2 * gx + 1, 0.28, 0.34, 0.03), gc, { p: [0, 5.25, z] });
  ink(cx, rbox(2 * gx + 1.6, 0.18, 1, 0.05), roof, { p: [0, 5.48, z] });
  ink(cx, rbox(2 * gx + 0.6, 0.16, 0.6, 0.05), roof, { p: [0, 5.64, z] });
  for (const sx of [-1, 1]) ink(cx, new BoxGeometry(0.5, 0.12, 1).rotateZ(sx * 0.35), roof, { p: [sx * (gx + 1), 5.6, z] });
  const gf = { x: 0, z: z + face * 0.16, ry: face > 0 ? 0 : Math.PI };
  qd(cx, gf, G(16756832), 2 * gx + 0.2, 0.03, 0, 4.36, 1e-3);
  bx(cx, gf, "metal.gold", 2.3, 0.72, 0.05, 0, 4.88, 0);
  sign(cx, gf, text, 2.1, 0.58, 0, 4.88, 0.03, 16764010, 6950410, { plate: false, glow: 1.1, font: JP_HEAVY });
  for (let i = 0; i < 5; i++) {
    const x = -gx * 0.8 + i * gx * 1.6 / 4;
    ink(cx, rod([x, 4.38, z], [x, 4.24, z], 6e-3, 6e-3, 3), 1118481);
    miniLantern(cx, x, 4.24, z, i % 2 ? 16752688 : 16726570, i === 2 ? 1.9 : 1.45);
  }
  dr.refl.push({ x: 0, z: z + face * 0.6, c: 16760906, w: 1, len: 6, k: 0.32 });
  dr.refl.push({ x: -gx + 0.6, z: z + face * 0.4, c: 16767136, w: 0.4, len: 3, k: 0.25 });
  dr.refl.push({ x: gx - 0.6, z: z + face * 0.4, c: 16767136, w: 0.4, len: 3, k: 0.25 });
}
function flushGlow(cx) {
  if (!cx.glows.length) return;
  const g = merge(cx.glows, true);
  const m = cx.k.mesh("neon-glow", g, new MeshBasicMaterial({ vertexColors: true }));
  m.castShadow = false;
  m.receiveShadow = false;
  cx.glows.length = 0;
}
const nightMarket = {
  nightMarket: {
    desc: "Asian night market street after rain: a lane of food stalls (striped canopies, lit signs with real kana / kanji lettering, bulb strings) selling ramen, yakitori, gyoza, steamed buns, takoyaki, bubble tea, candy apples, fruit and festival masks with rising steam; strings of red paper lanterns and fairy lights across the lane, neon blade signs and lit windows on dark buildings, lit red torii gates with lanterns at both ends, a crowd of shoppers, street tables, a wet asphalt street with puddles and light reflections under a starry night sky",
    tags: ["night", "market", "street food", "food stall", "lantern", "neon", "asian", "festival", "photography", "crowd", "city", "rain", "outdoor"],
    theme: "neonNight",
    size: [12, 16],
    spots: {
      player: 'in the lane, 2 m in front of the hero ramen cart (photographer / visitor view); params.role "vendor" puts it behind the counter',
      work: "hero ramen cart counter top (front middle, clear of the pots)",
      customer: "shopper at the hero stall counter, facing the vendor",
      queue: "shoppers queueing along the stall fronts",
      ui: "in the lane left of the player, eye height, clear of the stalls",
      vendor: "cook behind the hero cart counter (feet)",
      steam: "steam rising over the hero stall pots",
      sign: "centre of the hero stall sign",
      stalls: "counter tops of the other food stalls (list)",
      lanterns: "paper lanterns across the lane (list, photo subjects)",
      crowd: "shopper positions along the lane (list, feet)",
      subjects: "photo subjects: hero sign, steam, gate sign, lantern string, neon blade sign, cat (list)",
      gate: "far market gate sign centre (a second lit gate closes the near end behind the player)",
      seats: "low stools at the street tables (seat points)",
      cat: "cat sitting by the hero stall"
    },
    params: { role: '"visitor" (default: player stands in the lane) or "vendor" (player behind the hero stall counter)' },
    build(k) {
      const { w, d } = k;
      const vendorRole = k.param("role", "visitor") === "vendor";
      const cx = { k, glows: [], bg: false };
      const dr = { vendors: [], steam: [], refl: [], tops: [], lanterns: [] };
      const LANE = 3;
      const FAC = LANE + 2;
      const zNear = d / 2 + 1;
      const zGate = -d / 2 - 2.5;
      const zFar = -d / 2 - 9;
      const hero = { x: 0, z: 0, ry: 0 };
      const HW = 2.4;
      const HY = 2.25;
      const work = foodStall(cx, hero, HW, STYLES[0], "ramen", 1, dr, { hero: true, sides: false, back: false, yF: HY });
      dr.tops.pop();
      const TOP = work[1];
      for (const sx of [-1, 1]) cartWheel(cx, hero, sx * (HW / 2 + 0.05), -0.32, 0.36);
      for (const sx of [-1, 1]) put(cx, hero, rod([0, 0, 0], [0, 0.12, -0.75], 0.025, 0.025, 6), 5913124, sx * 0.9, 0.8, -0.62);
      put(cx, hero, rod([-0.95, 0, 0], [0.95, 0, 0], 0.025, 0.025, 6), 5913124, 0, 0.92, -1.37);
      put(cx, hero, rbox(0.62, 0.1, 0.36, 0.01), "metal.dark", -0.72, TOP + 0.05, -0.4);
      bx(cx, hero, G(3836671), 0.5, 0.012, 0.02, -0.72, TOP + 0.05, -0.215);
      const pot = lathe([[0.15, 0], [0.155, 0.26], [0.165, 0.27], [0.165, 0.285], [0.145, 0.285], [0.14, 0.02], [0, 0.02]], 14);
      for (const x of [-0.86, -0.56]) {
        put(cx, hero, pot.clone(), "metal.brushed", x, TOP + 0.1, -0.4);
        put(cx, hero, new CylinderGeometry(0.142, 0.142, 0.01, 14), GLOSS(x < -0.7 ? 14200944 : 13141050), x, TOP + 0.33, -0.4);
        for (const sx of [-1, 1]) put(cx, hero, new BoxGeometry(0.05, 0.02, 0.03), "metal.dark", x + sx * 0.17, TOP + 0.33, -0.4);
        dr.steam.push(wp(hero, x, TOP + 0.42, -0.4));
      }
      k.spot("steam", [dr.steam[0][0], dr.steam[0][1] + 0.3, dr.steam[0][2]]);
      const bowl = lathe([[0.075, 0], [0.085, 0.01], [0.11, 0.075], [0.105, 0.078], [0.08, 0.02], [0, 0.02]], 12);
      for (let i = 0; i < 4; i++) put(cx, hero, bowl.clone(), GLOSS(15920352), 0.8, TOP + i * 0.03, -0.42);
      for (const [x, z] of [[0.42, -0.2], [0.6, -0.4]]) {
        put(cx, hero, bowl.clone(), GLOSS(12071978), x, TOP, z);
        put(cx, hero, new CylinderGeometry(0.098, 0.098, 0.01, 12), GLOSS(13141050), x, TOP + 0.06, z);
        put(cx, hero, new CylinderGeometry(0.03, 0.03, 0.012, 8), 16183264, x + 0.03, TOP + 0.068, z);
        put(cx, hero, new BoxGeometry(0.05, 4e-3, 0.07), 3828266, x - 0.03, TOP + 0.068, z + 0.02);
      }
      bottle(cx, hero, 1, TOP, -0.16, 3807760);
      bottle(cx, hero, 1.08, TOP, -0.28, 13122074);
      put(cx, hero, new CylinderGeometry(0.035, 0.03, 0.1, 8), 2763306, 0.92, TOP + 0.05, -0.45);
      for (let i = 0; i < 6; i++) put(cx, hero, rod([0, 0, 0], [(i - 3) * 6e-3, 0.22, i % 2 * 8e-3], 3e-3, 2e-3, 3), 14463100, 0.92, TOP + 0.02, -0.45);
      for (const sx of [-1, 1]) sign(cx, hero, sx < 0 ? "\u91A4\u6CB9" : "\u5473\u564C", 0.34, 0.3, sx * 0.85, HY - 0.33, 0.47, 15918800, 1714778, { plate: false, glow: 0.45 });
      k.spot("work", work);
      k.spot("sign", wp(hero, 0, HY + 0.37, 0.52));
      const vendorP = wp(hero, 0.25, 0, -1);
      if (!vendorRole) k.asset("guideCoach", { p: vendorP, ry: Math.PI }, { variant: "chefInstructor", seed: k.seed + 4 });
      k.spot("vendor", vendorP, Math.PI);
      const player = vendorRole ? vendorP : [-0.3, 0, 3.2];
      k.spot("player", player, vendorRole ? 0 : k.yawTo(player, work));
      const custP = [1.45, 0, 0.5];
      k.spot("customer", custP, k.yawTo(custP, [0.7, 0, -0.4]));
      k.spotList("queue", [[2.05, 0, 1.15], [2.35, 0, 1.85], [2.55, 0, 2.55]]);
      k.spot("ui", [-1.35, 1.65, 1.5]);
      const catP = [-1.8, 0.32, -0.2];
      const crateF = { x: catP[0], z: catP[2], ry: 0.3 };
      put(cx, crateF, rbox(0.5, 0.32, 0.36, 0.02), 9071172, 0, 0.16, 0);
      put(cx, crateF, rbox(0.46, 0.3, 0.34, 0.02), 3832394, 0.05, 0.16, -0.4);
      k.asset("cat", { p: catP, ry: 0.6 }, { variant: "calico", state: { pose: "sit" } });
      k.spot("cat", catP);
      if (k.mr) {
        if (!vendorRole) k.spot("player", [-0.2, 0, 1.75], k.yawTo([-0.2, 0, 1.75], work));
        k.spot("gate", wp(hero, 0, HY + 0.37, 0.52));
        k.spotList("stalls", []);
        k.spotList("lanterns", [wp(hero, -HW / 2 + 0.08, HY - 0.42, 0.53), wp(hero, HW / 2 - 0.08, HY - 0.42, 0.53)]);
        k.spotList("crowd", [[1.2, 0, 1], [-1.2, 0, 1.2]]);
        k.spotList("seats", []);
        k.spotList("subjects", [wp(hero, 0, HY + 0.37, 0.52), dr.steam[0], catP]);
        flushGlow(cx);
        steamColumns(k, dr.steam);
        k.hemi(16773344, 6969936, 0.9);
        k.sun(16773340, 1.6, [0.4, 1, 0.6], { span: 3 });
        k.lamp([0, 2, 0.1], 16756848, 3, 4, 1.6);
        return;
      }
      k.solid([HW + 0.3, 1, 1.7], [0, 0.5, -0.75]);
      const kinds = ["skewers", "fruit", "masks", "dumplings", "takoyaki", "boba", "sweets", "buns", "ramen", "takoyaki", "masks", "skewers", "fruit", "buns", "boba", "sweets", "dumplings"];
      const W = 2.4;
      const step = W + 0.3;
      const frames = [];
      for (let z = zNear - 1.3; z > zGate + 1.5; z -= step) frames.push([{ x: -LANE, z, ry: Math.PI / 2 }, false]);
      for (let z = zNear - 2.6; z > zGate + 1.5; z -= step) frames.push([{ x: LANE, z, ry: -Math.PI / 2 }, false]);
      for (let z = zGate - 1.8; z > zFar + 1.5; z -= step) {
        frames.push([{ x: -LANE, z, ry: Math.PI / 2 }, true]);
        frames.push([{ x: LANE, z: z - 0.9, ry: -Math.PI / 2 }, true]);
      }
      frames.forEach(([f, far], si) => foodStall(cx, f, W, STYLES[1 + si % (STYLES.length - 1)], kinds[si % kinds.length], si + 2, dr, { far }));
      k.spotList("stalls", dr.tops);
      for (const side of [-1, 1]) k.solid([1.8, 1, zNear - zFar], [side * (LANE + 0.85), 0.5, (zNear + zFar) / 2]);
      const blades = [];
      const fac = [2762288, 3156010, 2305078, 2894372, 2499126];
      cx.bg = true;
      for (const side of [-1, 1]) {
        let z = zNear + 0.5;
        let i = 0;
        while (z > zFar - 1) {
          const len = 4 + k.rnd() * 3;
          facadeBlock(cx, { x0: z - len, x1: z, front: side * FAC, dir: side > 0 ? -1 : 1, axis: "z", h: 7 + k.rnd() * 7, depth: 6, color: fac[(i + (side > 0 ? 2 : 0)) % fac.length], seed: k.seed * 13 + i * 7 + (side > 0 ? 100 : 0) }, blades);
          z -= len + 0.05;
          i++;
        }
      }
      facadeBlock(cx, { x0: -12, x1: 12, front: zFar - 0.5, dir: 1, axis: "x", h: 12, depth: 6, color: 2761778, seed: k.seed + 51 }, blades);
      facadeBlock(cx, { x0: -12, x1: 12, front: zNear + 0.6, dir: -1, axis: "x", h: 10, depth: 6, color: 2893360, seed: k.seed + 61 }, blades);
      cx.bg = false;
      blades.forEach((b, i) => {
        bladeSign(cx, b.p, b.ry, b.c, i + 3);
        dr.refl.push({ x: b.p[0] * 0.6, z: b.p[2], c: b.c, w: 0.35, len: 4, k: 0.2 });
      });
      const endF = { x: 0, z: zNear + 0.53, ry: Math.PI };
      qd(cx, endF, G(14718540), 5.2, 1.9, 0, 1.25, 1e-3);
      for (let i = 0; i < 3; i++) qd(cx, endF, G(i === 1 ? 16734904 : 16765066), 1.2, 0.9, -2.2 + i * 2.2, 4.4, 1e-3);
      for (let i = 0; i < 4; i++) qd(cx, endF, 1708560, 0.06, 1.9, -1.95 + i * 1.3, 1.25, 4e-3);
      sign(cx, endF, "\u30CA\u30A4\u30C8\u30DE\u30FC\u30B1\u30C3\u30C8", 4, 0.62, 0, 2.75, 0.01, 1183256, 16734904, { glow: 1.25, font: JP_HEAVY });
      dr.refl.push({ x: 0, z: zNear, c: 16734904, w: 1.2, len: 4, k: 0.25 });
      k.solid([1, 6, zNear - zFar + 2], [-FAC - 0.5, 3, (zNear + zFar) / 2]);
      k.solid([1, 6, zNear - zFar + 2], [FAC + 0.5, 3, (zNear + zFar) / 2]);
      const LEN = zNear - zFar + 2;
      const zMid = (zNear + zFar) / 2;
      const asphalt = new PlaneGeometry(2 * LANE + 0.6, LEN, 12, 40).rotateX(-Math.PI / 2);
      const wet = new Color(1381917);
      const dry = new Color(3421759);
      const ac = new Color();
      paint(asphalt, (x, _y, z) => {
        const n = noise3(x * 0.55, 0, (z + zMid) * 0.55, k.seed + 7) * 0.7 + noise3(x * 2.1, 1, (z + zMid) * 2.1, k.seed + 9) * 0.3;
        return ac.copy(wet).lerp(dry, Math.max(0, Math.min(1, (n - 0.3) * 1.6)));
      });
      const wetMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.26, metalness: 0.25, envMapIntensity: 1.6 });
      k.flatGround(wetMat, 2 * LANE + 0.6, LEN, asphalt, [0, zMid]);
      k.floor(w, d);
      cx.bg = true;
      for (const side of [-1, 1]) {
        const pw = FAC - LANE - 0.3;
        const g = tileFloor(pw, LEN, { tile: 0.5, colors: [3816e3, 3421242, 4210244], grout: 1579036, gap: 0.01, seed: k.seed + side });
        k.bgGeo(g, "vc.gloss", { p: [side * (LANE + 0.3 + pw / 2), 0.012, zMid] });
        ink(cx, new BoxGeometry(0.16, 0.06, LEN), 5592412, { p: [side * (LANE + 0.38), 0.02, zMid] });
      }
      const puddles = [];
      for (let i = 0; i < k.n(24) && puddles.length < 30; i++) {
        const x = k.range(-2.6, 2.6);
        const z = i < 4 ? k.range(0.8, 2.6) : k.range(zGate + 1, zNear - 1);
        if (Math.abs(x) < 1.5 && z > -1.9 && z < 0.6) continue;
        const rx = k.range(0.4, 1);
        const rz = k.range(0.3, 0.7);
        const rot = k.rnd() * 3;
        puddles.push({ x, z, rx, rz, rot, seed: i + 3 });
        ink(cx, blob([rx, 4e-3, rz], { seed: i + 3, amp: 0.3, detail: 1 }), GLOSS(395276), { p: [x, 4e-3, z], r: [0, -rot, 0] });
      }
      ink(cx, new CylinderGeometry(0.32, 0.32, 0.012, 16), 2763310, { p: [-1.9, 5e-3, 3.4] });
      cx.bg = false;
      marketGate(cx, zGate, LANE + 0.55, 1, "\u591C\u5E02", dr);
      marketGate(cx, zNear + 0.1, LANE + 0.55, -1, "\u591C\u5E02", dr);
      k.spot("gate", [0, 4.88, zGate + 0.2]);
      const reds = [16726570, 16726570, 16734762, 16752688];
      let li = 0;
      for (let z = zNear - 1.4; z > zFar + 1; z -= 2.8) {
        if (Math.abs(z - zGate) < 0.8) continue;
        const pts = catenary([-FAC, 5, z + 0.4], [FAC, 5, z - 0.4], 0.8, 12);
        for (let i = 0; i < pts.length - 1; i++) ink(cx, rod(pts[i], pts[i + 1], 8e-3, 8e-3, 3), 1118484);
        for (let i = 2; i < pts.length - 1; i++) {
          const p = pts[i];
          miniLantern(cx, p[0], p[1] - 0.05, p[2], reds[(i + li) % reds.length], 1.05);
          if (i === 6) dr.lanterns.push([p[0], p[1] - 0.26, p[2]]);
        }
        dr.refl.push({ x: -0.8, z, c: 16730666, w: 0.5, len: 3, k: 0.2 });
        dr.refl.push({ x: 0.9, z: z - 0.2, c: 16738858, w: 0.5, len: 3, k: 0.2 });
        li++;
      }
      for (let z = zNear - 0.2; z > zFar + 1; z -= 2.8) {
        const pts = catenary([FAC, 6.6, z], [-FAC, 6.4, z - 1.4], 0.5, 20);
        for (let i = 0; i < pts.length - 1; i++) ink(cx, rod(pts[i], pts[i + 1], 5e-3, 5e-3, 3), 1118484);
        for (let i = 1; i < pts.length; i++) ink(cx, new OctahedronGeometry(0.05), G(16773312), { p: [pts[i][0], pts[i][1] - 0.03, pts[i][2]] });
      }
      k.asset("signboard", { p: [-2.25, 0, 1.55], ry: 0.45 }, { variant: "aFrame", params: { text: "RAMEN\nSHOYU 8\nMISO 9" } });
      k.asset("signboard", { p: [LANE - 0.05, 2.05, 3.4], ry: -Math.PI / 2 }, { variant: "neon", params: { text: "OPEN" } });
      const seats = [];
      const stools = [];
      for (const [tx, tz] of [[-0.7, -3.6], [0.8, -6]]) {
        k.asset("table", { p: [tx, 0, tz], ry: 0.2 }, { variant: "square" });
        for (const [dx, dz] of [[0.65, 0.1], [-0.6, -0.1], [0.05, 0.62]]) {
          stools.push({ p: [tx + dx, 0, tz + dz], ry: k.rnd() * 3 });
          seats.push([tx + dx, 0.45, tz + dz]);
        }
        const tf = { x: tx, z: tz, ry: 0 };
        cup(cx, tf, 0.15, 0.75, 0, 13134504);
        cup(cx, tf, -0.2, 0.75, 0.1, 14195290);
        put(cx, tf, bowl.clone(), GLOSS(15920352), 0, 0.75, -0.15);
      }
      k.instances("stool", stools, { variant: "low" });
      k.spotList("seats", seats);
      k.asset("bin", { p: [LANE - 0.3, 0, 5.2] }, { variant: "trash" });
      dr.vendors.forEach((v, i) => lowPerson(cx, v.p, v.ry ?? 0, k.seed * 31 + i * 7 + 3, true));
      const crowd = [];
      const nearP = [];
      const want = k.n(18);
      const [ax, , az] = player;
      const [wx, , wz] = work;
      const blocked = (x, z) => {
        if (Math.hypot(x - ax, z - az) < 2) return true;
        if (z < az && z > wz - 1.2) {
          const t = (az - z) / (az - wz);
          if (Math.abs(x - (ax + (wx - ax) * t)) < 0.9) return true;
        }
        if (Math.abs(x) < 1.75 && z > -2.2 && z < 0.9) return true;
        if (x > 0.8 && x < 2.9 && z > -0.1 && z < 4.3) return true;
        if (x < -1.3 && x > -2.7 && z > -0.8 && z < 2.1) return true;
        if (seats.some((s) => Math.hypot(s[0] - x, s[2] - z) < 0.75)) return true;
        return crowd.some((c) => Math.hypot(c[0] - x, c[2] - z) < 0.7);
      };
      let ci = 0;
      for (let tries = 0; crowd.length < want && tries < 1500; tries++) {
        const band = crowd.length < want * 0.5 ? 0 : crowd.length < want * 0.67 ? 1 : 2;
        const x = band === 1 ? k.pick([-1, 1]) * k.range(1.9, 2.5) : k.range(-2.45, 2.45);
        const z = band === 0 ? k.range(-9.3, -2.3) : band === 1 ? k.range(-2.2, 3.4) : k.range(3.4, 7.8);
        if (blocked(x, z)) continue;
        crowd.push([x, 0, z]);
        const facing = Math.abs(x) > 1.5 ? x < 0 ? -Math.PI / 2 : Math.PI / 2 : k.chance(0.5) ? 0 : Math.PI;
        const ry = facing + k.range(-0.5, 0.5);
        if (Math.hypot(x - ax, z - az) > 7.5 && z < -4.3) lowPerson(cx, [x, 0, z], ry, k.seed * 17 + ci * 13 + 1);
        else nearP.push({ p: [x, 0, z], ry });
        ci++;
      }
      const NG = 6;
      for (let gi = 0; gi < NG; gi++) {
        const g = nearP.filter((_, i) => i % NG === gi);
        varyCrowd(k, k.instances("crowdMember", g, { variant: gi % 3 === 2 ? "spectator" : "marketGoer", seed: k.seed * 3 + gi * 17 + 5 }));
      }
      k.spotList("crowd", crowd);
      k.asset("customer", { p: custP, ry: k.yawTo(custP, [0.7, 0, -0.4]) }, { seed: k.seed + 8 });
      k.spotList("lanterns", dr.lanterns);
      k.spotList("subjects", [wp(hero, 0, HY + 0.37, 0.52), dr.steam[0], [0, 4.88, zGate + 0.2], dr.lanterns[1] ?? dr.lanterns[0], blades[0]?.p ?? [0, 4, -6], catP]);
      flushGlow(cx);
      steamColumns(k, dr.steam);
      wetReflections(k, dr.refl, [player[0], player[2]], puddles);
      k.sky(395806, 2366010, 1183258, 120);
      k.stars(k.n(500), 110, { size: 2, minY: 0.15 });
      k.env({ sky: 791088, horizon: 2826047, ground: 1709080, background: 724512, fog: { color: 1381418, near: 14, far: 50 }, ibl: 0.45 });
      k.hemi(6975408, 3809320, 0.8);
      k.sun(10135807, 0.45, [0.4, 1, 0.25], { span: 12, target: [0, 0, -2] });
      k.lamp([0, 2, 0.15], 16758904, 6, 6, 1.6);
      k.lamp([0.3, 4, -6], 16748648, 7, 12, 1.4);
      k.lamp([0.2, 4.2, 4], 16762010, 4.5, 10, 1.5);
    }
  }
};
export {
  nightMarket
};
