/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CircleGeometry, CylinderGeometry, DoubleSide, PlaneGeometry, SphereGeometry, TorusGeometry, Vector3 } from "@iwsdk/core";
import { lathe, noise3, rbox, rod } from "../core.js";
import { surface } from "../geo.js";
import { tileFloor } from "../kit-ctx.js";
import { colorMat } from "../look.js";
import { railing, windowFrame } from "../parts/arch.js";
const C = {
  wall: 4536138,
  stripe: 5719385,
  wainscot: 3810841,
  panel: 4862242,
  trim: 2759186,
  ceiling: 2827049,
  gilt: 9071148,
  brass: 10123838,
  wax: 15260864,
  sheet: 9409176,
  web: 14277606
};
const NO_VC = /* @__PURE__ */ new Set(["glow", "lit", "gem", "ghost", "gold", "screen", "glass", "tinted", "water"]);
const MAT_RE = /^look:#([0-9a-f]+)\|(\w+)(\|2)?$/;
function vcl(g, look) {
  if (typeof look !== "object" || look.transparent || look.map || !look.vertexColors) return look;
  const m = MAT_RE.exec(look.name);
  if (!m || NO_VC.has(m[2])) return look;
  const n = g.getAttribute("position").count;
  const c = look.color;
  const old = g.getAttribute("color");
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = c.r * (old ? old.getX(i) : 1);
    arr[i * 3 + 1] = c.g * (old ? old.getY(i) : 1);
    arr[i * 3 + 2] = c.b * (old ? old.getZ(i) : 1);
  }
  g.setAttribute("color", new BufferAttribute(arr, 3));
  return colorMat(16777215, m[2], look.side === DoubleSide);
}
function at(k, tf) {
  return wrapB(k.b.at(tf));
}
function wrapB(b) {
  const add0 = b.add.bind(b);
  const at0 = b.at.bind(b);
  b.add = (g, look, t) => {
    add0(g, vcl(g, look), t);
    return b;
  };
  b.at = (t) => wrapB(at0(t));
  return b;
}
let _webMat;
let _webFill;
function webMats() {
  if (!_webMat || !_webFill) {
    _webMat = colorMat(C.web, "matte", true).clone();
    _webMat.transparent = true;
    _webMat.opacity = 0.75;
    _webMat.emissive.setHex(10134720);
    _webMat.emissiveIntensity = 0.22;
    _webMat.depthWrite = false;
    _webFill = colorMat(C.web, "matte", true).clone();
    _webFill.transparent = true;
    _webFill.opacity = 0.03;
    _webFill.emissive.setHex(10134720);
    _webFill.emissiveIntensity = 0.2;
    _webFill.depthWrite = false;
  }
  return [_webMat, _webFill];
}
const sm = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const add3 = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
function ribbons(segs, n, w) {
  const pos = [];
  const idx = [];
  const nn = new Vector3(...n).normalize();
  const d = new Vector3();
  const o = new Vector3();
  for (const [p, q] of segs) {
    d.set(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
    o.crossVectors(d, nn).normalize().multiplyScalar(w / 2);
    const i = pos.length / 3;
    pos.push(p[0] - o.x, p[1] - o.y, p[2] - o.z, p[0] + o.x, p[1] + o.y, p[2] + o.z, q[0] + o.x, q[1] + o.y, q[2] + o.z, q[0] - o.x, q[1] - o.y, q[2] - o.z);
    idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  const nor = new Float32Array(pos.length);
  for (let i = 0; i < nor.length; i += 3) nor.set([nn.x, nn.y, nn.z], i);
  g.setAttribute("normal", new BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}
function cobweb(k, c, e1, e2, e3, r) {
  const A = add3(c, e1, r);
  const Bp = add3(c, e2, r);
  const V = add3(c, e3, r);
  const hub = lerp3(c, [(A[0] + Bp[0] + V[0]) / 3, (A[1] + Bp[1] + V[1]) / 3, (A[2] + Bp[2] + V[2]) / 3], 0.8);
  const n = new Vector3(Bp[0] - A[0], Bp[1] - A[1], Bp[2] - A[2]).cross(new Vector3(V[0] - A[0], V[1] - A[1], V[2] - A[2])).normalize();
  const rim = [];
  const edge = (p, q, m) => {
    for (let i = 0; i < m; i++) rim.push(lerp3(p, q, i / m));
  };
  edge(A, Bp, 4);
  edge(Bp, V, 4);
  edge(V, A, 4);
  const segs = [];
  const sag = (p, t) => [p[0] - n.x * 0.04 * t, p[1] - 0.05 * r * Math.sin(t * Math.PI) - 0.02, p[2] - n.z * 0.04 * t];
  for (const p of rim) segs.push([hub, sag(p, 0.2)]);
  for (const f of [0.18, 0.34, 0.5, 0.66, 0.82, 0.95]) {
    for (let i = 0; i < rim.length; i++) {
      const a = lerp3(hub, rim[i], f);
      const b = lerp3(hub, rim[(i + 1) % rim.length], f);
      const mid = lerp3(a, b, 0.5);
      segs.push([a, [mid[0], mid[1] - 0.012 * f, mid[2]]], [[mid[0], mid[1] - 0.012 * f, mid[2]], b]);
    }
  }
  const [thread, film] = webMats();
  k.bgGeo(ribbons(segs, [n.x, n.y, n.z], 0.01 + r * 0.012), thread);
  const fg = new BufferGeometry();
  fg.setAttribute("position", new BufferAttribute(new Float32Array([...A, ...Bp, ...V, ...A, ...V, ...Bp]), 3));
  fg.computeVertexNormals();
  k.bgGeo(fg, film);
}
function strands(k, top, n, len) {
  const segs = [];
  for (let i = 0; i < n; i++) {
    const a = k.rnd() * Math.PI * 2;
    const l = len * (0.5 + k.rnd() * 0.6);
    const mid = [top[0] + Math.cos(a) * 0.05, top[1] - l * 0.55, top[2] + Math.sin(a) * 0.05];
    segs.push([top, mid], [mid, [top[0] + Math.cos(a) * 0.03, top[1] - l, top[2] + Math.sin(a) * 0.03]]);
  }
  k.bgGeo(ribbons(segs, [0, 0, 1], 0.01), webMats()[0]);
  k.bgGeo(ribbons(segs, [1, 0, 0], 0.01), webMats()[0]);
}
function dustSheet(k, p, ry, o) {
  const { w, d, h } = o;
  const height = (xn, zn) => {
    if (o.shape === "chair") {
      const seat = 0.5 * h;
      const arm = 0.68 * h * sm(0.45, 0.8, Math.abs(xn));
      const back = h * sm(-0.25, -0.7, zn);
      return Math.max(seat, arm, back);
    }
    if (o.shape === "piano") return Math.max(0.6 * h, h * sm(0.25, -0.05, zn));
    return h;
  };
  const vt = 0.42;
  const sx = (a) => Math.sign(a) * Math.pow(Math.abs(a), 0.35);
  const g = surface(
    44,
    18,
    (u, v) => {
      const th = u * Math.PI * 2;
      const cx = sx(Math.cos(th));
      const cz = sx(Math.sin(th));
      const fold = noise3(Math.cos(th) * 2.2, Math.sin(th) * 2.2, o.seed, 7);
      if (v <= vt) {
        const s = Math.pow(v / vt, 0.8);
        const xn = cx * s;
        const zn = cz * s;
        const droop = 0.03 * Math.pow(s, 6);
        return [xn * w / 2, height(xn, zn) + 0.012 - droop + 0.01 * fold * s, zn * d / 2];
      }
      const t = (v - vt) / (1 - vt);
      const he = height(cx, cz) + 0.012 - 0.03;
      const flare = 1 + 0.07 * t + (0.05 + 0.05 * Math.sin(th * 9 + o.seed)) * t * t + 0.03 * fold * t;
      const y = Math.max(6e-3, he * (1 - Math.pow(t, 0.92)) - 0.02 * t + 0.015 * (1 + Math.sin(th * 7 + o.seed * 3)) * t);
      return [cx * w * flare / 2, y, cz * d * flare / 2];
    },
    { closedU: true }
  );
  k.geo(g, colorMat(C.sheet, "matte", true), { p, r: [0, ry, 0] });
}
function yawPt(o, ry, l, s = 1) {
  const c = Math.cos(ry);
  const si = Math.sin(ry);
  return [o[0] + (l[0] * c + l[2] * si) * s, o[1] + l[1] * s, o[2] + (-l[0] * si + l[2] * c) * s];
}
function flameGeo(b, at2, s) {
  const drop = (r, hh) => lathe([[0, 0], [r * 0.55, hh * 0.08], [r, hh * 0.3], [r * 0.7, hh * 0.62], [0, hh]], 8, 70);
  b.add(drop(s * 0.38, s), colorMat(16754250, "glow"), { p: at2 });
  b.add(drop(s * 0.2, s * 0.6), colorMat(16773576, "glow"), { p: [at2[0], at2[1] + s * 0.05, at2[2]] });
}
function candelabra(k, p, ry, o = {}) {
  const s = o.s ?? 1;
  const arms = o.arms ?? 4;
  const b = at(k, { p, r: [0, ry, 0], s });
  const brass = colorMat(C.brass, "metal");
  const wax = colorMat(C.wax, "satin");
  b.add(lathe([[0, 0], [0.075, 0], [0.078, 0.012], [0.055, 0.026], [0.024, 0.045], [0.016, 0.07]], 16), brass);
  b.add(rod([0, 0.06, 0], [0, 0.4, 0], 0.011, 9e-3, 8), brass);
  for (const y of [0.12, 0.27]) b.add(new SphereGeometry(0.022, 10, 6), brass, { p: [0, y, 0], s: [1, 0.7, 1] });
  const cups = [[0, 0.4, 0]];
  const R = 0.14;
  for (let i = 0; i < arms; i++) {
    const a = i / arms * Math.PI * 2 + 0.4;
    const ex = [Math.cos(a) * R, 0.33, Math.sin(a) * R];
    const mid = [Math.cos(a) * R * 0.7, 0.25, Math.sin(a) * R * 0.7];
    b.add(rod([0, 0.28, 0], mid, 6e-3, 6e-3, 6), brass);
    b.add(rod(mid, ex, 6e-3, 6e-3, 6), brass);
    cups.push(ex);
  }
  const flames = [];
  const r = (i) => 0.5 + 0.5 * Math.sin(i * 12.9898 + (o.seed ?? 1) * 78.233);
  cups.forEach((c, i) => {
    b.add(lathe([[0, 0], [0.02, 0], [0.026, 0.02], [0.018, 0.022]], 10), brass, { p: c });
    const hh = 0.05 + r(i) * 0.11;
    b.add(new CylinderGeometry(0.0105, 0.012, hh, 8), wax, { p: [c[0], c[1] + 0.02 + hh / 2, c[2]] });
    b.add(new SphereGeometry(0.014, 6, 4), wax, { p: [c[0] + 8e-3, c[1] + 0.02 + hh * 0.75, c[2]], s: [0.6, 1.6, 0.6] });
    const top = [c[0], c[1] + 0.02 + hh, c[2]];
    if (o.lit !== false) {
      flameGeo(b, [top[0], top[1] + 4e-3, top[2]], 0.032);
      flames.push(yawPt(p, ry, [top[0], top[1] + 0.02, top[2]], s));
    }
  });
  return flames;
}
function chandelier(k, x, z, ceil, drop) {
  const iron = colorMat(2893346, "iron");
  const y = ceil - drop;
  k.geo(new CylinderGeometry(0.22, 0.26, 0.05, 20), colorMat(3813430, "satin"), { p: [x, ceil - 0.025, z] });
  k.geo(rod([x, ceil - 0.04, z], [x, y + 0.2, z], 8e-3, 8e-3, 5), iron);
  k.geo(new TorusGeometry(0.42, 0.016, 6, 28), iron, { p: [x, y, z], r: [Math.PI / 2, 0, 0] });
  k.geo(new TorusGeometry(0.2, 0.012, 6, 20), iron, { p: [x, y - 0.12, z], r: [Math.PI / 2, 0, 0] });
  k.geo(lathe([[0, 0], [0.05, 0.02], [0.03, 0.12], [0.05, 0.24], [0, 0.32]], 10), iron, { p: [x, y - 0.18, z] });
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2;
    const ex = [x + Math.cos(a) * 0.42, y, z + Math.sin(a) * 0.42];
    k.geo(rod([x, y + 0.2, z], ex, 5e-3, 5e-3, 4), iron);
    k.geo(rod([x, y - 0.12, z], ex, 6e-3, 6e-3, 4), iron);
    k.geo(new CylinderGeometry(0.03, 0.022, 0.03, 8), iron, { p: [ex[0], y + 0.015, ex[2]] });
    const hh = 0.03 + i % 3 * 0.03;
    k.geo(new CylinderGeometry(0.011, 0.012, hh, 6), colorMat(12103320, "satin"), { p: [ex[0], y + 0.03 + hh / 2, ex[2]] });
    if (i % 2 === 0) strands(k, [ex[0], y - 5e-3, ex[2]], 2, 0.35);
  }
}
function portrait(k, p, ry, o) {
  const b = at(k, { p, r: [0, ry, 0] }).at({ r: [-(o.tilt ?? 0), 0, 0] });
  const gilt = colorMat(C.gilt, "gold");
  const { w, h } = o;
  const f = Math.min(0.1, w * 0.13);
  for (const [bw, bh, x, y] of [[w, f, 0, h / 2 - f / 2], [w, f, 0, -h / 2 + f / 2], [f, h, -w / 2 + f / 2, 0], [f, h, w / 2 - f / 2, 0]]) {
    b.add(rbox(bw, bh, 0.05, 0.012), gilt, { p: [x, y, 0.025] });
  }
  b.add(rbox(w - f * 1.6, h - f * 1.6, 0.02, 4e-3), colorMat(5915680, "gold"), { p: [0, 0, 0.022] });
  for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.add(new SphereGeometry(f * 0.32, 8, 6), gilt, { p: [x * (w - f) / 2, y * (h - f) / 2, 0.05] });
  const iw = w - f * 2;
  const ih = h - f * 2;
  b.add(new BoxGeometry(iw, ih, 0.01), colorMat(o.bg ?? 2234900, "matte"), { p: [0, 0, 0.03] });
  b.add(new CircleGeometry(0.5, 20), colorMat(4009762, "matte"), { p: [0, ih * 0.12, 0.036], s: [iw * 0.85, ih * 0.75, 1] });
  const z = 0.038;
  b.add(new SphereGeometry(0.5, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), colorMat(o.coat, "matte"), { p: [0, -ih / 2, z], s: [iw * 0.86, ih * 0.62, 0.01] });
  b.add(new SphereGeometry(0.5, 10, 6), colorMat(14209212, "matte"), { p: [0, -ih * 0.14, z + 4e-3], s: [iw * 0.16, ih * 0.12, 6e-3] });
  b.add(new SphereGeometry(0.5, 14, 10), colorMat(o.skin ?? 11768436, "matte"), { p: [0, ih * 0.12, z + 6e-3], s: [iw * 0.3, ih * 0.3, 0.01] });
  b.add(new SphereGeometry(0.5, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), colorMat(o.hair ?? 2760472, "matte"), { p: [0, ih * 0.15, z + 9e-3], s: [iw * 0.33, ih * 0.33, 0.012] });
  const eye = o.haunt ? colorMat(11075450, "glow") : colorMat(1709072, "matte");
  for (const ex of [-1, 1]) b.add(new SphereGeometry(o.haunt ? 0.011 : 8e-3, 8, 6), eye, { p: [ex * iw * 0.065, ih * 0.13, z + 0.016], s: [1, 0.8, 0.4] });
  if (o.oval) b.add(new TorusGeometry(0.5, 0.012, 4, 28), gilt, { p: [0, 0, 0.04], s: [iw * 0.98, ih * 0.98, 1] });
}
function grandfatherClock(k, p, ry) {
  const b = at(k, { p, r: [0, ry, 0] });
  const wood = colorMat(3810328, "satin");
  const dark = colorMat(2233614, "satin");
  const brass = colorMat(C.brass, "metal");
  b.add(rbox(0.56, 0.5, 0.34, 0.01), wood, { p: [0, 0.25, 0] });
  b.add(rbox(0.6, 0.06, 0.38, 0.01), dark, { p: [0, 0.53, 0] });
  b.add(rbox(0.44, 1.02, 0.28, 0.01), wood, { p: [0, 1.07, 0] });
  b.add(rbox(0.3, 0.8, 0.02, 6e-3), colorMat(1182730, "gloss"), { p: [0, 1.07, 0.14] });
  b.add(rod([0, 1.45, 0.12], [0, 0.85, 0.12], 5e-3, 5e-3, 5), brass);
  b.add(new CylinderGeometry(0.07, 0.07, 0.012, 16), brass, { p: [0, 0.82, 0.125], r: [Math.PI / 2, 0, 0] });
  b.add(rbox(0.6, 0.06, 0.38, 0.01), dark, { p: [0, 1.6, 0] });
  b.add(rbox(0.54, 0.62, 0.34, 0.01), wood, { p: [0, 1.94, 0] });
  b.add(rbox(0.62, 0.08, 0.4, 0.01), dark, { p: [0, 2.29, 0] });
  b.add(rbox(0.36, 0.14, 0.3, 0.02), wood, { p: [0, 2.4, 0] });
  for (const sx of [-1, 1]) {
    b.add(rod([sx * 0.24, 1.65, 0.16], [sx * 0.24, 2.25, 0.16], 0.016, 0.016, 8), dark);
    b.add(new SphereGeometry(0.03, 8, 6), brass, { p: [sx * 0.2, 2.5, 0.05] });
  }
  b.add(new SphereGeometry(0.035, 8, 6), brass, { p: [0, 2.52, 0.05] });
  const face = yawPt(p, ry, [0, 1.76, 0.17]);
  k.asset("wallClock", { p: face, ry }, { variant: "kitchen", state: { time: 11.75 }, slots: { rim: 6965794, face: 13615776 } });
}
function landingBlock(k, x0, x1, z0, z1, top) {
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  k.geo(new BoxGeometry(x1 - x0, top, z1 - z0), colorMat(C.wainscot, "satin"), { p: [cx, top / 2, cz] });
  k.geo(rbox(x1 - x0 + 0.06, 0.08, z1 - z0 + 0.06, 0.01), colorMat(C.trim, "satin"), { p: [cx, top - 0.04, cz] });
  const panel = colorMat(C.panel, "satin");
  for (let z = z0 + 0.35; z < z1 - 0.2; z += 0.55) {
    if (Math.abs(z - cz) < 0.4) continue;
    k.geo(rbox(0.02, 0.6, 0.4, 6e-3), panel, { p: [x1 + 0.01, 0.55, z] });
    k.geo(rbox(0.02, 0.5, 0.4, 6e-3), panel, { p: [x1 + 0.01, 1.3, z] });
  }
  k.geo(new BoxGeometry(0.02, 1.32, 0.66), colorMat(657158, "matte"), { p: [x1 + 5e-3, 0.68, cz] });
  k.geo(rbox(0.04, 1.3, 0.62, 8e-3), panel, { p: [x1 + 0.06, 0.67, cz + 0.06], r: [0, 0.35, 0] });
  k.geo(new SphereGeometry(0.02, 8, 6), colorMat(C.brass, "metal"), { p: [x1 + 0.13, 0.7, cz - 0.14] });
  return [x1 + 0.45, 0, cz];
}
function frontDoor(k, p, ry) {
  const b = at(k, { p, r: [0, ry, 0] });
  const frame = colorMat(2233614, "satin");
  const leaf = colorMat(3810328, "satin");
  b.add(rbox(0.12, 2.5, 0.08, 0.01), frame, { p: [-0.58, 1.25, 0.04] });
  b.add(rbox(0.12, 2.5, 0.08, 0.01), frame, { p: [0.58, 1.25, 0.04] });
  b.add(rbox(1.28, 0.12, 0.08, 0.01), frame, { p: [0, 2.56, 0.04] });
  b.add(rbox(1.04, 0.08, 0.06, 0.01), frame, { p: [0, 2.12, 0.03] });
  b.add(new BoxGeometry(1, 0.36, 0.01), colorMat(1713216, "glow"), { p: [0, 2.32, 0.01] });
  b.add(rbox(1, 2.08, 0.05, 8e-3), leaf, { p: [0, 1.04, 0.03] });
  for (const [x, y, hh] of [[-0.24, 1.55, 0.7], [0.24, 1.55, 0.7], [-0.24, 0.5, 0.6], [0.24, 0.5, 0.6]]) b.add(rbox(0.36, hh, 0.02, 6e-3), frame, { p: [x, y, 0.06] });
  b.add(new SphereGeometry(0.035, 10, 8), colorMat(C.brass, "metal"), { p: [0.4, 1, 0.09] });
}
function rug(k, c, w, d, ry) {
  const b = at(k, { p: c, r: [0, ry, 0] });
  const cloth = (col) => colorMat(col, "cloth");
  const flat = (geo, y, col, x = 0, z = 0, rot = 0) => b.add(geo, cloth(col), { p: [x, y, z], r: [-Math.PI / 2, 0, rot] });
  b.add(new BoxGeometry(w, 8e-3, d), cloth(1971224), { p: [0, 4e-3, 0] });
  const bw = 0.22;
  const fw = w - bw * 2;
  const fd = d - bw * 2;
  flat(new PlaneGeometry(fw, fd), 85e-4, 3806232);
  for (const [lw, ld, y] of [[fw + 0.04, fd + 0.04, 83e-4], [w - 0.06, d - 0.06, 82e-4]]) {
    for (const s of [-1, 1]) {
      flat(new PlaneGeometry(lw, 0.025), y + 5e-4, 5915168, 0, s * ld / 2);
      flat(new PlaneGeometry(0.025, ld), y + 5e-4, 5915168, s * lw / 2, 0);
    }
  }
  flat(new CircleGeometry(Math.min(fw, fd) * 0.42, 4), 9e-3, 5915168, 0, 0, 0);
  flat(new CircleGeometry(Math.min(fw, fd) * 0.34, 4), 94e-4, 1971224);
  flat(new CircleGeometry(Math.min(fw, fd) * 0.2, 8), 98e-4, 6961706);
  flat(new CircleGeometry(Math.min(fw, fd) * 0.08, 4), 0.0102, 6970960);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) flat(new CircleGeometry(0.28, 3), 9e-3, 4861984, sx * fw / 2, sz * fd / 2, Math.atan2(-sz, -sx));
  for (let x = -w / 2 + bw; x <= w / 2 - bw + 0.01; x += 0.24) for (const s of [-1, 1]) flat(new CircleGeometry(0.06, 4), 88e-4, 6970960, x, s * (d - bw) / 2);
  for (let z = -d / 2 + bw + 0.24; z <= d / 2 - bw - 0.23; z += 0.24) for (const s of [-1, 1]) flat(new CircleGeometry(0.06, 4), 88e-4, 6970960, s * (w - bw) / 2, z);
  for (const s of [-1, 1]) flat(new PlaneGeometry(0.07, d - 0.04), 3e-3, 6971992, s * (w / 2 + 0.035), 0);
}
function lowCandle(k, p, h, r = 0.032, lit = true) {
  const wax = colorMat(C.wax, "satin");
  k.geo(new CylinderGeometry(r, r * 1.06, h, 8), wax, { p: [p[0], p[1] + h / 2, p[2]] });
  k.geo(new CylinderGeometry(r * 1.5, r * 1.8, 8e-3, 8), wax, { p: [p[0] + r * 0.4, p[1] + 4e-3, p[2]] });
  k.geo(new SphereGeometry(r * 0.45, 5, 3), wax, { p: [p[0] + r * 0.8, p[1] + h * 0.7, p[2]], s: [0.6, 2, 0.6] });
  const top = [p[0], p[1] + h, p[2]];
  if (lit) flameGeo(k.b, [top[0], top[1] + 6e-3, top[2]], 0.04);
  return [top[0], top[1] + 0.03, top[2]];
}
function sconce(k, p, ry) {
  const b = at(k, { p, r: [0, ry, 0] });
  const brass = colorMat(C.brass, "metal");
  b.add(rbox(0.09, 0.2, 0.016, 6e-3), brass, { p: [0, 0, 8e-3] });
  b.add(rod([0, -0.04, 0.012], [0, -0.03, 0.13], 8e-3, 7e-3, 6), brass);
  b.add(lathe([[0, 0], [0.05, 0], [0.055, 0.012], [0.02, 0.016]], 10), brass, { p: [0, -0.035, 0.14] });
  b.add(new CylinderGeometry(0.012, 0.013, 0.13, 8), colorMat(C.wax, "satin"), { p: [0, 0.045, 0.14] });
  flameGeo(b, [0, 0.112, 0.14], 0.036);
  return yawPt(p, ry, [0, 0.14, 0.14]);
}
function moonbeam(k, win, dir) {
  const beam = colorMat(7239896, "glow").clone();
  beam.transparent = true;
  beam.opacity = 0.014;
  beam.depthWrite = false;
  beam.side = DoubleSide;
  beam.blending = AdditiveBlending;
  const patch = beam.clone();
  patch.opacity = 0.11;
  const floor = win.map((q) => {
    const t = q[1] / -dir[1];
    return [q[0] + dir[0] * t, 0.012, q[2] + dir[2] * t];
  });
  const pos = [];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    pos.push(...win[i], ...win[j], ...floor[j], ...win[i], ...floor[j], ...floor[i]);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.computeVertexNormals();
  k.bgGeo(g, beam);
  const f = new BufferGeometry();
  f.setAttribute("position", new BufferAttribute(new Float32Array([...floor[0], ...floor[1], ...floor[2], ...floor[0], ...floor[2], ...floor[3]]), 3));
  f.computeVertexNormals();
  k.bgGeo(f, patch);
}
const hauntedHouse = {
  hauntedHouse: {
    desc: "Haunted Victorian hall at night: dark striped wallpaper over wood panelling, a creaky staircase with a broken tread up to a landing with a half-open door, dust sheets over the furniture, gilt portraits (one with glowing eyes), candelabras on the table, mantel and newel post, big cobwebs in every corner, an iron chandelier, a cold fireplace, a stopped grandfather clock, a moonlit window with a moonbeam, a dusty chest, a faint ghost and a flashlight on the table",
    tags: ["haunted", "ghost", "spooky", "halloween", "horror", "mansion", "victorian", "flashlight", "dark", "escape room", "indoor"],
    theme: "haunted",
    size: [8, 10],
    spots: {
      player: "standing at the round table in the hall, facing the staircase end",
      work: "round table top (0.75 m) where the flashlight and the grimoire lie",
      flashlight: "flashlight standing on the table (pick-up point)",
      customer: "ghost hovering in front of the grandfather clock (float point, 0.45 m above the floor)",
      queue: "ghost haunt / spawn points around the hall (feet level: landing, doorway, fireplace, window, under the chandelier)",
      ui: "wall space beside the staircase, eye height",
      stairs: "bottom of the creaky staircase",
      landing: "stair landing (1.8 m) in front of the upstairs door",
      door: "half-open doorway to the dark corridor (back wall)",
      upDoor: "upstairs door on the landing",
      fireplace: "cold fireplace hearth (right wall)",
      window: "moonlit window (right wall), standing point in front of it",
      portraits: "portrait centres on the walls (flashlight targets)",
      candles: "candle flame points (light / snuff them)",
      hide: "in front of the cupboard under the landing (hiding spot)",
      clock: "grandfather clock face",
      chest: "lid of the dusty chest by the landing (search / open point)"
    },
    build(k) {
      const geo0 = k.geo.bind(k);
      const bg0 = k.bgGeo.bind(k);
      k.geo = (g2, look, tf) => geo0(g2, vcl(g2, look), tf);
      k.bgGeo = (g2, look, tf) => bg0(g2, vcl(g2, look), tf);
      const { w, d } = k;
      const H = 4.2;
      const back = -d / 2;
      const front = d / 2;
      const L = -w / 2;
      const R = w / 2;
      const tz = k.mr ? 0 : front - 3.3;
      k.shell({
        h: H,
        wall: C.wall,
        floor: "vc.satin",
        floorGeo: tileFloor(w, d, { tile: [1.6, 0.18], colors: [4863015, 4074271, 5521455, 3811100, 4666921], grout: 1314057, stagger: true, gap: 5e-3, seed: k.seed }),
        ceiling: C.ceiling,
        skirting: colorMat(C.trim, "satin"),
        wainscot: { look: colorMat(C.wainscot, "satin"), h: 1.05 }
      });
      k.asset("table", { p: [0, 0, tz], ry: 0.3 }, { variant: "round", color: 3810842 });
      const ty = 0.75;
      k.spot("work", [0, ty, tz]);
      k.asset("flashlight", { p: [0.12, ty, tz + 0.12], ry: 0.4 }, { variant: "flashlight" });
      k.spot("flashlight", [0.12, ty + 0.1, tz + 0.12]);
      k.asset("recipeBook", { p: [-0.18, ty, tz + 0.05], ry: 0.5 }, { variant: "open" });
      k.asset("keys", { p: [0.3, ty + 5e-3, tz - 0.1], rx: -Math.PI / 2, ry: 1.1 }, { variant: "iron" });
      const candles = [];
      candles.push(...candelabra(k, [-0.05, ty, tz - 0.28], 0.2, { arms: 4, seed: 2 }));
      k.lamp([-0.05, ty + 0.6, tz - 0.25], 16752714, k.mr ? 2.5 : 3.2, k.mr ? 5 : 3.6, 2);
      dustSheet(k, k.mr ? [0.85, 0, -0.55] : [1.75, 0, tz - 1.35], k.mr ? -0.7 : -1, { w: 0.85, d: 0.8, h: 0.98, shape: "chair", seed: 3 });
      k.spot("player", [0, 0, tz + 1.4], Math.PI);
      const ghostAt = k.mr ? [-0.75, 0.3, -0.45] : [-1.3, 0.45, back + 1.8];
      const g = k.asset("ghost", { p: ghostAt, ry: k.yawTo(ghostAt, [0, 0, tz + 1.4]), s: k.mr ? 0.85 : 1 }, { variant: "faint", state: { expression: "spooky" } });
      if (g) k.animate((t) => g.position.y = ghostAt[1] + Math.sin(t * 1.3) * 0.06);
      k.spot("customer", ghostAt, k.yawTo(ghostAt, [0, 0, tz + 1.4]));
      if (k.mr) {
        k.asset("spider", { p: [0.3, ty, tz - 0.25], ry: 2 }, { variant: "scary" });
        const st = [1.25, 0, 0.25];
        dustSheet(k, st, -0.6, { w: 0.55, d: 0.45, h: 0.72, shape: "box", seed: 31 });
        k.asset("wallClock", { p: [st[0] + 0.1, 0.735, st[2] + 0.06], ry: -0.75, rx: -0.15 }, { variant: "kitchen", state: { time: 11.75 }, slots: { rim: 6965794, face: 13615776 } });
        portrait(k, [st[0] - 0.1, 0.735 + 0.17, st[2] - 0.1], -0.9, { w: 0.26, h: 0.34, coat: 1316380, skin: 11049610, haunt: true, tilt: 0.15 });
        candles.push(lowCandle(k, [st[0] - 0.08, 0.735, st[2] + 0.12], 0.09));
        k.spotList("candles", candles);
        k.spot("ui", [-0.7, 1.4, 0.4]);
        k.spotList("queue", [[-0.75, 0, -0.45], [0.9, 0, -0.9], [-1, 0, 0.6]]);
        k.spot("stairs", [-1, 0, -1]);
        k.spot("landing", [-1, 0, -1.2]);
        k.spot("door", [0, 0, -1.4]);
        k.spot("upDoor", [-1, 0, -1.4]);
        k.spot("fireplace", [1.2, 0, -0.6]);
        k.spot("window", [1.2, 0, 0.4]);
        k.spotList("portraits", [yawPt([st[0] - 0.1, 0.905, st[2] - 0.1], -0.9, [0, 0, 0.04])]);
        k.spot("hide", [0.85, 0, 0]);
        k.spot("clock", yawPt([st[0] + 0.1, 0.735, st[2] + 0.06], -0.75, [0, 0.16, 0.05]));
        k.spot("chest", [st[0], 0.73, st[2]]);
        k.hemi(12103896, 4207676, 0.9);
        k.sun(13161727, 1.2, [0.5, 0.9, 0.4], { span: 3 });
        k.lamp([ghostAt[0], ghostAt[1] + 0.6, ghostAt[2]], 10158032, 1.5, 3);
        return;
      }
      rug(k, [0, 0, tz - 0.2], 3, 2.2, Math.PI / 2);
      chandelier(k, 0, tz - 0.2, H, 1.25);
      cobweb(k, [0.04, H - 0.05, tz - 0.2], [1, 0, 0], [0, -1, 0], [0, 0, 0], 0.85);
      cobweb(k, [-0.04, H - 0.05, tz - 0.22], [0, 0, -1], [0, -1, 0], [0, 0, 0], 0.7);
      const stripe = colorMat(C.stripe, "matte");
      const y0 = 1.09;
      const y1 = H - 0.55;
      const sh = y1 - y0;
      for (let x = L + 0.16; x < R - 0.05; x += 0.32) {
        k.bgGeo(new BoxGeometry(0.09, sh, 4e-3), stripe, { p: [x, y0 + sh / 2, back + 2e-3] });
        k.bgGeo(new BoxGeometry(0.09, sh, 4e-3), stripe, { p: [x, y0 + sh / 2, front - 2e-3] });
      }
      for (let z = back + 0.16; z < front - 0.05; z += 0.32) {
        k.bgGeo(new BoxGeometry(4e-3, sh, 0.09), stripe, { p: [L + 2e-3, y0 + sh / 2, z] });
        k.bgGeo(new BoxGeometry(4e-3, sh, 0.09), stripe, { p: [R - 2e-3, y0 + sh / 2, z] });
      }
      const trim = colorMat(C.trim, "satin");
      const ring = (y, hh, dd) => {
        k.bgGeo(new BoxGeometry(w, hh, dd), trim, { p: [0, y, back + dd / 2] });
        k.bgGeo(new BoxGeometry(w, hh, dd), trim, { p: [0, y, front - dd / 2] });
        k.bgGeo(new BoxGeometry(dd, hh, d), trim, { p: [L + dd / 2, y, 0] });
        k.bgGeo(new BoxGeometry(dd, hh, d), trim, { p: [R - dd / 2, y, 0] });
      };
      ring(y1 + 0.02, 0.05, 0.04);
      ring(H - 0.12, 0.24, 0.07);
      ring(H - 0.27, 0.06, 0.1);
      const panel = colorMat(C.panel, "satin");
      for (let x = L + 0.45; x < R - 0.3; x += 0.7) {
        k.bgGeo(new BoxGeometry(0.52, 0.62, 0.02), panel, { p: [x, 0.55, back + 0.03] });
        k.bgGeo(new BoxGeometry(0.52, 0.62, 0.02), panel, { p: [x, 0.55, front - 0.03] });
      }
      for (let z = back + 0.45; z < front - 0.3; z += 0.7) {
        k.bgGeo(new BoxGeometry(0.02, 0.62, 0.52), panel, { p: [R - 0.03, 0.55, z] });
        if (z > back + 2.3) k.bgGeo(new BoxGeometry(0.02, 0.62, 0.52), panel, { p: [L + 0.03, 0.55, z] });
      }
      for (const [x, y, z, ax] of [[R - 0.01, 2.9, 2.6, "x"], [L + 0.01, 3.1, 1.5, "x"], [1.2, 3, back + 0.01, "z"]]) {
        const flap = new BoxGeometry(ax === "x" ? 4e-3 : 0.32, 0.5, ax === "x" ? 0.32 : 4e-3);
        const sgn = ax === "x" ? x > 0 ? -1 : 1 : 1;
        k.bgGeo(flap, colorMat(5917266, "matte"), { p: [x + (ax === "x" ? sgn * 0.06 : 0), y, z + (ax === "z" ? 0.06 : 0)], r: ax === "x" ? [0, 0, sgn * 0.35] : [0.35, 0, 0] });
        k.bgGeo(new BoxGeometry(ax === "x" ? 3e-3 : 0.34, 0.52, ax === "x" ? 0.34 : 3e-3), colorMat(7233102, "matte"), { p: [x, y + 0.02, z] });
      }
      const sx = L + 0.55;
      const sz = back + 2 + 1.4;
      k.asset("stairsRailing", { p: [sx, 0, sz] }, { variant: "straight", slots: { riser: 4074014, tread: 8018496, rail: 3022100, metal: 2762276 } });
      k.spot("stairs", [sx, 0, sz + 1.55]);
      const tread = (i) => [sx, 0.18 * (i + 1), sz + 1.43 - 0.27 * (i + 0.5)];
      const t3 = tread(3);
      k.geo(new BoxGeometry(0.46, 0.012, 0.2), colorMat(394244, "matte"), { p: [t3[0] + 0.2, t3[1] + 4e-3, t3[2] + 0.01] });
      k.geo(rbox(0.36, 0.025, 0.12, 4e-3), colorMat(9071180, "satin"), { p: [t3[0] + 0.12, t3[1] + 0.03, t3[2] + 0.05], r: [0.25, 0.15, -0.3] });
      for (let j = 0; j < 4; j++) k.geo(new BoxGeometry(0.012, 0.012, 0.05 + j * 0.01), colorMat(10123866, "satin"), { p: [t3[0] - 0.03 + j * 0.02, t3[1] + 0.012, t3[2] + 0.07], r: [0.5 + j * 0.2, j * 0.4, 0] });
      const t6 = tread(6);
      k.geo(rbox(1.02, 0.03, 0.26, 4e-3), colorMat(9071180, "satin"), { p: [t6[0] + 0.02, t6[1] + 0.02, t6[2]], r: [0, 0.08, 0.035] });
      const hide = landingBlock(k, L, L + 1.6, back, back + 2, 1.8);
      k.solid([1.6, 1.8, 2], [L + 0.8, 0.9, back + 1]);
      k.spot("hide", hide);
      k.geo(tileFloor(1.6, 2, { tile: [1, 0.16], colors: [5125670, 4534303, 5651755], grout: 1314057, stagger: true, seed: 4 }), "vc.satin", { p: [L + 0.8, 1.81, back + 1] });
      const rail = colorMat(3022100, "satin");
      railing(at(k, { p: [L + 1.57, 1.82, back + 1], r: [0, Math.PI / 2, 0] }), { len: 1.96, h: 0.95, look: rail, balusters: true });
      railing(at(k, { p: [L + 1.32, 1.82, back + 1.98] }), { len: 0.5, h: 0.95, look: rail, balusters: true });
      k.geo(rbox(0.12, 1.25, 0.12, 0.01), rail, { p: [L + 1.57, 1.82 + 0.62, back + 1.98] });
      k.geo(new SphereGeometry(0.07, 10, 8), rail, { p: [L + 1.57, 3.12, back + 1.98] });
      k.geo(rbox(0.14, 1.15, 0.14, 0.01), rail, { p: [sx + 0.55, 0.575, sz + 1.38] });
      k.geo(rbox(0.2, 0.04, 0.2, 0.01), rail, { p: [sx + 0.55, 1.17, sz + 1.38] });
      candles.push(...candelabra(k, [sx + 0.55, 1.19, sz + 1.38], 0.6, { arms: 3, s: 1.05, seed: 9 }));
      k.lamp([sx + 0.75, 1.75, sz + 1.2], 16751688, 3.2, 2.8, 2);
      candles.push(sconce(k, [L + 5e-3, 1.75, sz + 0.3], Math.PI / 2));
      candles.push(sconce(k, [L + 0.85, 2.95, back + 5e-3], 0));
      k.spot("landing", [L + 0.8, 1.8, back + 1]);
      k.geo(new BoxGeometry(0.02, 2.05, 0.95), colorMat(328709, "matte"), { p: [L + 5e-3, 1.8 + 1.03, back + 1] });
      k.asset("door", { p: [L + 0.02, 1.8, back + 1], ry: Math.PI / 2 }, { variant: "wood", state: { open: 0.22 }, slots: { leaf: 3810328, frame: 2233614, handle: C.brass, accent: 3810328 } });
      k.spot("upDoor", [L + 0.5, 1.8, back + 1]);
      cobweb(k, [L, H - 0.24, back], [1, 0, 0], [0, 0, 1], [0, -1, 0], 1.1);
      cobweb(k, [L + 1.57, 2.82, back + 1.98], [0, -0.85, 0], [0, 0, -1], [0, 0, 0], 0.9);
      cobweb(k, [sx + 0.55, 1.12, sz + 1.38], [0, 0, -1], [0, -1, 0], [0, 0, 0], 0.6);
      k.spot("ui", [sx + 1.15, 1.7, sz - 0.4]);
      grandfatherClock(k, [0.2, 0, back + 0.2], 0);
      k.spot("clock", [0.2, 1.93, back + 0.38]);
      cobweb(k, [0.5, 2.3, back], [0, 0, 0.55], [1, 0, 0], [0, 1, 0], 0.75);
      cobweb(k, [-0.1, 2.3, back], [0, 0, 0.55], [-1, 0, 0], [0, 1, 0], 0.6);
      const portraits = [];
      portrait(k, [-0.95, 2.25, back + 0.01], 0, { w: 0.62, h: 0.82, coat: 1841698, oval: true });
      portraits.push([-0.95, 2.25, back + 0.05]);
      portrait(k, [1.25, 2.3, back + 0.01], 0, { w: 0.56, h: 0.74, coat: 3807776, skin: 12099720, hair: 6972512 });
      portraits.push([1.25, 2.3, back + 0.05]);
      const chestAt = [-1.55, 0, back + 0.36];
      k.asset("treasureChest", { p: chestAt, ry: 0.12 }, { state: { open: 0 } });
      k.geo(new BoxGeometry(0.78, 4e-3, 0.42), colorMat(6973024, "cloth"), { p: [chestAt[0], 0.522, chestAt[2] - 0.02], r: [0, 0.12, 0] });
      candles.push(lowCandle(k, [chestAt[0] + 0.24, 0.52, chestAt[2] - 0.05], 0.06, 0.03));
      k.spot("chest", [chestAt[0], 0.52, chestAt[2]]);
      cobweb(k, [chestAt[0] - 0.4, 0.5, back], [0, 0, 0.5], [0, 0.8, 0], [0, 0, 0], 0.5);
      const dx = R - 1.25;
      k.geo(new BoxGeometry(1, 2.1, 0.02), colorMat(262916, "matte"), { p: [dx, 1.05, back + 5e-3] });
      k.asset("door", { p: [dx, 0, back + 0.02] }, { variant: "wood", state: { open: 0.3 }, slots: { leaf: 3810328, frame: 2233614, handle: C.brass, accent: 3810328 } });
      for (const ex of [-0.04, 0.04]) k.geo(new SphereGeometry(0.012, 8, 6), colorMat(16734778, "glow"), { p: [dx - 0.15 + ex, 1.52, back + 0.03], s: [1.3, 0.7, 0.5] });
      k.spot("door", [dx, 0, back + 0.5]);
      cobweb(k, [dx + 0.62, 2.2, back], [0, 0, 0.6], [1, 0, 0], [0, 1, 0], 0.6);
      cobweb(k, [R, H - 0.24, back], [-1, 0, 0], [0, 0, 1], [0, -1, 0], 1.1);
      const fz = -0.9;
      k.asset("fireplace", { p: [R, 0, fz], ry: -Math.PI / 2 }, { variant: "stone", state: { lit: false }, slots: { surround: 6183008, mantel: 3022100, hearth: 3420218 } });
      k.spot("fireplace", [R - 0.75, 0, fz]);
      cobweb(k, [R - 0.45, 1.25, fz - 0.8], [0, 0.9, 0], [0, 0, 0.7], [0.5, 0, 0], 0.5);
      candles.push(...candelabra(k, [R - 0.2, 1.24, fz + 0.42], -Math.PI / 2, { arms: 4, s: 1.25, seed: 5 }));
      candles.push(lowCandle(k, [R - 0.2, 1.24, fz - 0.15], 0.07, 0.03));
      k.lamp([R - 0.55, 1.85, fz + 0.3], 16751688, 3.2, 2.6, 2);
      k.asset("vase", { p: [R - 0.2, 1.24, fz - 0.5] }, { variant: "bud", slots: { glaze: 2767412 } });
      portrait(k, [R - 0.01, 2.5, fz], -Math.PI / 2, { w: 0.8, h: 1.05, coat: 1316380, skin: 11049610, hair: 1577486, haunt: true });
      portraits.push([R - 0.05, 2.5, fz]);
      cobweb(k, [R, 3.1, fz + 0.4], [0, 0, 1], [0, -1, 0], [-0.3, 0, 0], 0.4);
      dustSheet(k, [R - 1.9, 0, fz + 0.85], Math.PI / 2 + 0.5, { w: 0.85, d: 0.85, h: 1, shape: "chair", seed: 7 });
      dustSheet(k, [R - 1.85, 0, fz - 1.05], Math.PI / 2 - 0.45, { w: 0.85, d: 0.85, h: 1, shape: "chair", seed: 11 });
      dustSheet(k, [R - 0.32, 0, 0.42], 0.1, { w: 0.5, d: 0.45, h: 0.74, shape: "box", seed: 37 });
      k.geo(rod([R - 0.42, 0.765, 0.32], [R - 0.2, 0.765, 0.5], 0.012, 0.012, 6), colorMat(C.brass, "metal"));
      k.geo(new CylinderGeometry(0.04, 0.045, 0.012, 10), colorMat(C.brass, "metal"), { p: [R - 0.43, 0.755, 0.31], r: [0, 0, 0.4] });
      const wz = 1.6;
      const wb = at(k, { p: [R - 0.01, 0.8, wz], r: [0, -Math.PI / 2, 0] });
      windowFrame(wb, { w: 1.2, h: 1.75, look: colorMat(2759958, "satin"), glass: colorMat(2241626, "glow"), sill: colorMat(2759958, "satin"), arch: true });
      k.geo(new CircleGeometry(0.13, 20), colorMat(15265535, "glow"), { p: [R - 0.035, 2.25, wz - 0.27], r: [0, -Math.PI / 2, 0] });
      const branch = colorMat(789006, "matte");
      k.geo(rod([R - 0.03, 1.2, wz + 0.6], [R - 0.03, 1.9, wz - 0.1], 0.02, 8e-3, 5), branch);
      k.geo(rod([R - 0.03, 1.65, wz + 0.2], [R - 0.03, 2.1, wz + 0.35], 0.01, 4e-3, 4), branch);
      k.geo(rod([R - 0.03, 1.9, wz - 0.1], [R - 0.03, 2.3, wz - 0.4], 8e-3, 3e-3, 4), branch);
      k.asset("curtains", { p: [R - 0.06, 0, wz], ry: -Math.PI / 2 }, { variant: "window", state: { open: 0.75 }, slots: { cloth: 3808294, rod: 2762276 } });
      k.spot("window", [R - 0.9, 0, wz]);
      const moonDir = [-1, -0.8, -0.22];
      moonbeam(k, [[R - 0.05, 2.35, wz - 0.5], [R - 0.05, 2.35, wz + 0.5], [R - 0.05, 0.9, wz + 0.5], [R - 0.05, 0.9, wz - 0.5]], moonDir);
      cobweb(k, [R - 0.06, 2.62, wz - 0.65], [0, 0, 1], [0, -1, 0], [-1, 0, 0.3], 0.6);
      cobweb(k, [R - 0.06, 2.62, wz + 0.65], [0, 0, -1], [0, -1, 0], [-1, 0, -0.3], 0.5);
      cobweb(k, [R, H - 0.24, front], [-1, 0, 0], [0, 0, -1], [0, -1, 0], 1);
      dustSheet(k, [R - 0.6, 0, front - 1.5], -Math.PI / 2, { w: 1.9, d: 0.9, h: 0.92, shape: "chair", seed: 13 });
      k.asset("bookshelf", { p: [L + 0.2, 0, 0.75], ry: Math.PI / 2 }, { variant: "classics", slots: { wood: 3810328, trim: 2233614, labels: 9076848 }, params: { title: " " } });
      cobweb(k, [L, 2.1, 0.3], [0, 0, -1], [0, 1, 0], [0, 0, 0], 0.6);
      dustSheet(k, [L + 0.42, 0, 2.55], Math.PI / 2, { w: 1.5, d: 0.65, h: 1.28, shape: "piano", seed: 17 });
      portrait(k, [L + 0.01, 2.35, 2.55], Math.PI / 2, { w: 0.5, h: 0.66, coat: 2763292, skin: 12361864, hair: 4861984, oval: true });
      portraits.push([L + 0.05, 2.35, 2.55]);
      cobweb(k, [L, H - 0.24, front], [1, 0, 0], [0, 0, -1], [0, -1, 0], 1);
      dustSheet(k, [-2.15, 0, 0.35], 0.4, { w: 0.62, d: 0.5, h: 0.76, shape: "box", seed: 23 });
      candles.push(lowCandle(k, [-2.08, 0.77, 0.3], 0.11));
      k.asset("chair", { p: [-1.45, 0.268, 0.95], rx: -Math.PI / 2, ry: 2.6 }, { variant: "wood", color: 3810328 });
      frontDoor(k, [-0.6, 0, front], Math.PI);
      dustSheet(k, [1.4, 0, front - 0.4], Math.PI, { w: 1.05, d: 0.6, h: 2, shape: "box", seed: 19 });
      portrait(k, [-2.2, 2.2, front - 0.01], Math.PI, { w: 0.6, h: 0.8, coat: 2235434 });
      candles.push(lowCandle(k, [R - 0.55, 0.02, fz - 0.55], 0.12), lowCandle(k, [R - 0.65, 0.02, fz + 0.45], 0.09));
      candles.push(lowCandle(k, [sx + 0.68, 0, sz + 1.7], 0.13), lowCandle(k, [sx + 0.82, 0, sz + 1.6], 0.08, 0.028));
      k.spotList("candles", candles);
      k.spotList("portraits", portraits);
      const bt = 0.053;
      const books = [
        { p: [L + 0.75, 0.026, 0.95], rx: -Math.PI / 2, ry: 0.3 },
        { p: [L + 0.77, 0.026 + bt, 0.94], rx: -Math.PI / 2, ry: 0.75 },
        { p: [L + 0.74, 0.026 + bt * 2, 0.96], rx: -Math.PI / 2, ry: 0.1 },
        { p: [L + 0.98, 0.026, 0.62], rx: -Math.PI / 2, ry: 1.9 },
        { p: [L + 0.62, 0.026, 1.3], rx: -Math.PI / 2, ry: 2.6 }
      ].slice(0, k.n(5, 3));
      k.instances("book", books, { variant: "old" });
      k.instances(
        "spider",
        [
          { p: [0.32, ty, tz - 0.05], ry: 2.1 },
          { p: [-1.6, 2.8, back + 0.01], rx: Math.PI / 2 },
          { p: [R - 0.6, 0, fz + 0.1], ry: 0.6 }
        ],
        { variant: "scary" }
      );
      if (k.density > 0.5) dustSheet(k, [R - 0.5, 0, back + 0.45], 0.3, { w: 0.6, d: 0.45, h: 0.75, shape: "box", seed: 29 });
      k.spotList("queue", [
        [L + 0.85, 1.8, back + 1],
        [dx, 0, back + 0.55],
        [R - 0.9, 0, fz],
        [R - 0.9, 0, wz],
        [0, 0, tz - 1.4]
      ]);
      k.env({ sky: 6973080, horizon: 2761792, ground: 1840152, background: 460298, fog: { color: 920340, near: 5, far: 20 }, ibl: 1.45 });
      k.sun(10263807, 1, [-moonDir[0], -moonDir[1], -moonDir[2]], { span: 7 });
      k.lamp([-2, 1.9, back + 2.3], 8060872, 4, 6.5, 1.4);
    }
  }
};
export {
  hauntedHouse
};
